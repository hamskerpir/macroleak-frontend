import type { ChartPayload, ChartSeries } from '@/api/reports'
import {
  inferCategoryFrequencyTag,
  isCalendarCategoryAxis,
  parseIsoPeriodToUtcMs,
  parsePeriodYearFloat,
  type PeriodFrequencyTag,
} from '@/charts/echarts/timeAxis'

export type TrendSemanticPolarity = 'higher_good' | 'lower_good' | 'neutral'

export type SlopeVote = -1 | 0 | 1

/**
 * Ensemble regime state at each observation:
 * - `favorable`: Both Robust LOWESS & Rolling Theil–Sen agree on improvement direction
 *   (or both agree UP when polarity === 'neutral').
 * - `adverse`: Both models agree on deterioration direction
 *   (or both agree DOWN when polarity === 'neutral').
 * - `contested`: Disagreement / transition zone (models have opposite signs, or one turns
 *   while the structural verifier remains flat/unconfirmed) — rendered with 45° diagonal hatch.
 * - `flat`: Both models are within their HAC-adjusted noise deadbands (unshaded plateau).
 */
export type EnsembleRegimeKind = 'favorable' | 'adverse' | 'contested' | 'flat'

export interface TrendRegimeSpan {
  kind: Exclude<EnsembleRegimeKind, 'flat'>
  startIdx: number
  endIdx: number
  /** Left boundary in continuous X coordinate space (midpoint between startIdx-1 and startIdx) */
  xStart: number
  /** Right boundary in continuous X coordinate space (midpoint between endIdx and endIdx+1) */
  xEnd: number
}

export interface EnsemblePointDiagnostics {
  trendValue: number | null
  lowessSlopePerYear: number | null
  theilSenSlopePerYear: number | null
  lowessVote: SlopeVote
  theilSenVote: SlopeVote
  rawRegime: EnsembleRegimeKind
  regime: EnsembleRegimeKind
  censored: boolean
  interpolated: boolean
}

export interface EnsembleTrendRegimeResult {
  targetSeriesName: string
  polarity: TrendSemanticPolarity
  frequency: PeriodFrequencyTag
  econDeadbandPerYear: number
  trendValues: Array<number | null>
  points: EnsemblePointDiagnostics[]
  spans: TrendRegimeSpan[]
}

const FAN_ROLES = new Set<string>([
  'fan_95_upper',
  'fan_95_lower',
  'fan_80_upper',
  'fan_80_lower',
  'fan_50_upper',
  'fan_50_lower',
])

const MIN_VALID_OBSERVATIONS = 8
const MS_PER_JULIAN_YEAR = 365.25 * 86_400_000

function parseExactYearFloat(cat: string): number | null {
  const utcMs = parseIsoPeriodToUtcMs(cat)
  if (utcMs !== null && Number.isFinite(utcMs)) {
    return 1970 + utcMs / MS_PER_JULIAN_YEAR
  }
  return parsePeriodYearFloat(cat)
}

function isPrimaryAxis0Line(s: ChartSeries, chartType?: string | null): boolean {
  if (s.role && FAN_ROLES.has(s.role)) return false
  if (s.waterfall_role) return false
  const isPrim = s.role === 'primary' || (!s.role && !s.layer_id)
  if (!isPrim || s.y_axis_index === 1) return false
  const effType = s.type || chartType || 'line'
  return effType === 'line' || effType === 'area'
}

export function pickTrendTargetSeries(chart: ChartPayload): ChartSeries | null {
  if (
    chart.chart_type === 'scatter' ||
    chart.chart_type === 'heatmap' ||
    chart.renderer_hint === 'waterfall' ||
    chart.renderer_hint === 'lorenz_curve' ||
    chart.renderer_hint === 'plot_facets'
  ) {
    return null
  }
  if (
    chart.series.some((s) => Boolean(s.waterfall_role)) ||
    chart.series.some((s) => s.type === 'scatter' && Boolean(s.x_data?.length)) ||
    (chart.series.length > 0 && chart.series.every((s) => s.type === 'heatmap'))
  ) {
    return null
  }
  if (!isCalendarCategoryAxis(chart.categories)) {
    return null
  }

  const hasStackedBar = chart.series.some(
    (s) => (s.type || chart.chart_type) === 'bar' && Boolean(s.stack_group),
  )
  if (hasStackedBar) return null

  const candidates = chart.series.filter((s) => isPrimaryAxis0Line(s, chart.chart_type))
  if (candidates.length === 0) return null

  for (const s of candidates) {
    let finiteCount = 0
    for (const v of s.data) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        finiteCount += 1
        if (finiteCount >= MIN_VALID_OBSERVATIONS) return s
      }
    }
  }
  return null
}

export function canTrendRegimeChart(chart: ChartPayload): boolean {
  return pickTrendTargetSeries(chart) !== null
}

// Strip ratio denominator phrases (e.g. "% of GDP", "% ВВП", "% of disposable income")
// so denominators like GDP or disposable income never trigger false `higher_good` matches.
const DENOMINATOR_STRIP_RE =
  /(?:%\s*(?:of\s+|от\s+)?|\/\s*|\bto\s+|\bк\s+)(?:nominal\s+|real\s+)?(?:gdp|gni|ввп|внд|disposable\s+income|располагаем\S*\s+доход\S*)/gi

function classifyIndicatorTextPolarity(rawText: string): TrendSemanticPolarity | 'unknown' {
  const raw = rawText.trim().toLowerCase()
  if (!raw) return 'unknown'
  const cleaned = raw.replace(DENOMINATOR_STRIP_RE, ' ')

  // 1. Favorable liquid cushion / coverage & yield-curve slope & signed macro balances
  if (
    /deposits[- ]to[- ]loans|deposits\s*\/\s*loans|f2\s*\/\s*f4|f2m\s*\/\s*(?:debt|долг)|liquid.*coverage|cash\s+coverage|покрытие\s+(?:долга|кредитов)|макропокрытие|cushion/i.test(
      raw,
    )
  ) {
    return 'higher_good'
  }
  if (
    /10y\s*[-–−]\s*(?:3m|2y)|yield\s+curve\s+slope|term\s+spread|наклон\S*\s+кривой\s+доходност/i.test(
      raw,
    )
  ) {
    return 'higher_good'
  }
  if (
    /(?:fiscal|budget|primary|current\s+account|trade|external)\s+balance|(?:бюджетн|первичн|торгов|внешн)\S*\s+баланс|сальдо\s+(?:текущ|торгов|бюджет)|net\s+lending|чистое\s+кредитован/i.test(
      cleaned,
    )
  ) {
    return 'higher_good'
  }

  // 2. Strictly neutral policy/market rates, functional shares, price levels, credit/spending stocks
  if (
    /(?:policy|deposit|key|refi|fed\s+funds|taylor|real|fisher|interbank|money\s+market|effective)\s+(?:interest\s+)?rate|\bi_eff\b|ключев\S*\s+ставк|ставк\S*\s+цб|реальн\S*\s+ставк|эффективн\S*\s+ставк|правил\S*\s+тейлор|exchange\s+rate|курс\s+валют|\breer\b|\bneer\b|(?:\b2y|\b3y|\b5y|\b10y|\b30y)\s+(?:sovereign|treasury|bund|gilt|yield)|доходност\S*\s+(?:10|гособлигац|облигац)|labor\s+share|wage\s+share|\bals\b|\bnws\b|доля\s+труда|функциональн\S*\s+распределен|self[- ]employment\s+(?:income\s+)?wedge|клин\s+самозанят|saving[s]?\s+rate|норма\s+сбережен|\bimports?\b|(?<![а-яё])импорт|\bproperty\s+price|\bhouse\s+price|\bhpi\b|private[^,;]*credit|кредит\S*\s+частн|\bcofog\b|госрасход|public\s+spending|government\s+expenditure/i.test(
      cleaned,
    ) &&
    !/(?<![a-z])spread(?![a-z])|(?<![а-яё])спред(?![а-яё])|premia|преми/i.test(cleaned)
  ) {
    return 'neutral'
  }

  // 3. Adverse / stress / cost / debt / tax-burden / inequality indicators (rising = deterioration)
  if (
    /unemploy|безработ|jobless|(?<![a-z])neet(?![a-z])|\bslack\b|underemploy|недозанят|резерв\S*\s+(?:рабочей\s+силы|труд)|inflat|инфляц|(?<![a-z])(?:hicp|cpi|ppi|pce|ulc)(?![a-z])|unit\s+labor\s+cost|издержк\S*\s+на\s+труд|price[- ]to[- ]income|\bpti\b|price[- ]to[- ]rent|\bptr\b|overvaluat|valuation\s+stretch|перегрев\s+цен|engle[- ]granger|arrears|просроч|repayment\s+burden|тяжест\S*\s+выплат|debt\s+service|обслуживан\S*\s+долг|unexpected\s+expense|внезапн\S*\s+расход|poverty|бедност|sh_lfa_b|sh_nw_b|hand[- ]to[- ]mouth|\bhtm\b|\bgini\b|джини|\bpalma\b|пальма|s80\/s20|d10\/d1|inequal|неравенств|расслоен|\bdebt\b|(?<![а-яё])(?:госдолг|долг|задолженност)|\bdta\b|\bdti\b|leverage|долговое\s+плечо|fragilit|хрупкост|tax\s+wedge|labor\s+tax|налогов\S*\s+клин|\beatr\b|\bemtr\b|(?<![a-z])deficit(?![a-z])|(?<![а-яё])дефицит|drawdown|просадк|volatilit|волатильн|contraction\s+prob|вероятност\S*\s+(?:фазы\s+)?сжати|фаз\S*\s+сжати|recession|рецесс|stress|стресс|\bvix\b|(?<![a-z])spread(?![a-z])|(?<![а-яё])спред(?![а-яё])|old[- ]age\s+dependency|демографическ\S*\s+нагрузк/i.test(
      cleaned,
    )
  ) {
    return 'lower_good'
  }

  // 4. Welfare / output / income / employment / productivity indicators (rising = improvement)
  if (
    /\bgdp\b|(?<![а-яё])ввп(?![а-яё])|\brgdi\b|(?<![а-яё])ввд(?![а-яё])|\bgni\b|(?<![а-яё])внд(?![а-яё])|cycle\s+activity|\bcai\b|деловой\s+активност|output\s+gap|разрыв\s+выпуска|productivit|производительн|real\s+wage|реальн\S*\s+зарплат|disposable\s+income|располагаем\S*\s+доход|median\s+income|медианн\S*\s+доход|purchasing\s+power|покупательн|(?<!self[- ])(?<!under)\bemploy(?:ment|ed)\b|(?<!недо)(?<!само)(?<![а-яё])занятост|participat|участие\s+в\s+раб|working[- ]age|трудоспособн|skilled\s+workforce|tertiary\s+educat|высш\S*\s+образован|\br&d\b|\bgerd\b|ниокр|industrial\s+prod|промпроизводств|retail\s+sales|розничн|current\s+account|текущ\S*\s+счет|terms\s+of\s+trade|условия\s+торгов|\btfp\b|(?<![а-яё])сфп(?![а-яё])|capital\s+deepening|net\s+worth|чист\S*\s+богатств/i.test(
      cleaned,
    )
  ) {
    return 'higher_good'
  }

  return 'unknown'
}

/**
 * Classifies whether a rising trend represents macroeconomic improvement (`higher_good`),
 * deterioration/stress (`lower_good`), or a policy/price instrument (`neutral`).
 * Evaluates `targetSeriesName` before falling back to `chart.title` so multi-indicator
 * titles/subtitles never cross-contaminate the target series.
 */
export function resolveTrendSemanticPolarity(
  chart: ChartPayload,
  targetSeriesName = '',
): TrendSemanticPolarity {
  if (chart.spread_polarity === 'higher_good' || chart.spread_polarity === 'lower_good') {
    return chart.spread_polarity
  }

  const fromSeries = classifyIndicatorTextPolarity(targetSeriesName)
  if (fromSeries !== 'unknown') {
    return fromSeries
  }

  const fromTitle = classifyIndicatorTextPolarity(chart.title ?? '')
  if (fromTitle !== 'unknown') {
    return fromTitle
  }

  const fromGroup = classifyIndicatorTextPolarity(
    `${chart.panel_group ?? ''} ${chart.generated_by_skill ?? ''}`,
  )
  if (fromGroup !== 'unknown') {
    return fromGroup
  }

  return 'neutral'
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function quickselectInPlace(arr: number[], k: number): number {
  let left = 0
  let right = arr.length - 1
  while (left < right) {
    const mid = (left + right) >> 1
    const pivot = arr[mid]!
    let i = left
    let j = right
    while (i <= j) {
      while (arr[i]! < pivot) i += 1
      while (arr[j]! > pivot) j -= 1
      if (i <= j) {
        const tmp = arr[i]!
        arr[i] = arr[j]!
        arr[j] = tmp
        i += 1
        j -= 1
      }
    }
    if (k <= j) right = j
    else if (k >= i) left = i
    else break
  }
  return arr[k]!
}

function computeMedianInPlace(arr: number[]): number {
  const n = arr.length
  if (n === 0) return 0
  const mid = n >> 1
  const hi = quickselectInPlace(arr, mid)
  if ((n & 1) === 1) return hi
  let lo = -Infinity
  for (let i = 0; i < mid; i += 1) {
    if (arr[i]! > lo) lo = arr[i]!
  }
  return 0.5 * (lo + hi)
}

function computeMedian(values: readonly number[]): number {
  if (values.length === 0) return 0
  return computeMedianInPlace([...values])
}

function computeQuantileSorted(sorted: readonly number[], q: number): number {
  const n = sorted.length
  if (n === 0) return 0
  if (n === 1) return sorted[0]!
  const pos = clamp(q, 0, 1) * (n - 1)
  const lo = Math.floor(pos)
  const hi = Math.min(n - 1, lo + 1)
  const frac = pos - lo
  return sorted[lo]! * (1 - frac) + sorted[hi]! * frac
}

interface BandwidthSpec {
  lowessRadiusYears: number
  lowessMinNeighbors: number
  theilSenRadiusYears: number
  theilSenMinNeighbors: number
  minPhaseRun: number
}

/**
 * Calibrated dual-scale calendar radii:
 * - `lowessRadiusYears`: nimble local linear smoother (~1.1–1.25 yr half-span on M/Q).
 * - `theilSenRadiusYears`: wider structural median-slope verifier (~1.75–1.85 yr half-span on M/Q).
 * - `MinNeighbors` are ONE-SIDED floors so boundary windows [t_m - H, t_m] never double backward!
 */
function resolveBandwidthSpec(freq: PeriodFrequencyTag, m: number): BandwidthSpec {
  switch (freq) {
    case 'M':
      return {
        lowessRadiusYears: 1.15,
        lowessMinNeighbors: Math.min(m, 9),
        theilSenRadiusYears: 1.75,
        theilSenMinNeighbors: Math.min(m, 12),
        minPhaseRun: 3,
      }
    case 'Q':
      return {
        lowessRadiusYears: 1.25,
        lowessMinNeighbors: Math.min(m, 5),
        theilSenRadiusYears: 1.85,
        theilSenMinNeighbors: Math.min(m, 7),
        minPhaseRun: 2,
      }
    case 'S':
      return {
        lowessRadiusYears: 1.75,
        lowessMinNeighbors: Math.min(m, 4),
        theilSenRadiusYears: 2.5,
        theilSenMinNeighbors: Math.min(m, 5),
        minPhaseRun: 2,
      }
    case 'A':
      return {
        lowessRadiusYears: 2.5,
        lowessMinNeighbors: Math.min(m, 4),
        theilSenRadiusYears: 3.6,
        theilSenMinNeighbors: Math.min(m, 5),
        minPhaseRun: 2,
      }
    case 'W':
      return {
        lowessRadiusYears: 0.65,
        lowessMinNeighbors: Math.min(m, 14),
        theilSenRadiusYears: 1.0,
        theilSenMinNeighbors: Math.min(m, 18),
        minPhaseRun: 4,
      }
    case 'D':
      return {
        lowessRadiusYears: 0.35,
        lowessMinNeighbors: Math.min(m, 20),
        theilSenRadiusYears: 0.55,
        theilSenMinNeighbors: Math.min(m, 28),
        minPhaseRun: 5,
      }
    default:
      return {
        lowessRadiusYears: 1.35,
        lowessMinNeighbors: Math.min(m, 5),
        theilSenRadiusYears: 2.0,
        theilSenMinNeighbors: Math.min(m, 7),
        minPhaseRun: 2,
      }
  }
}

function buildRadiusWindowBounds(
  t: readonly number[],
  radiusYears: number,
  minNeighbors: number,
): { lefts: Int32Array; rights: Int32Array; spans: Float64Array; counts: Int32Array } {
  const m = t.length
  const lefts = new Int32Array(m)
  const rights = new Int32Array(m)
  const spans = new Float64Array(m)
  const counts = new Int32Array(m)
  const minQ = clamp(minNeighbors, 3, m)

  for (let k = 0; k < m; k += 1) {
    const tk = t[k]!
    let left = k
    let right = k

    while (left > 0 && tk - t[left - 1]! <= radiusYears + 1e-9) {
      left -= 1
    }
    while (right < m - 1 && t[right + 1]! - tk <= radiusYears + 1e-9) {
      right += 1
    }

    while (right - left + 1 < minQ) {
      const canLeft = left > 0
      const canRight = right < m - 1
      if (!canLeft && !canRight) break
      if (!canLeft) right += 1
      else if (!canRight) left -= 1
      else {
        const dL = tk - t[left - 1]!
        const dR = t[right + 1]! - tk
        if (dL <= dR) left -= 1
        else right += 1
      }
    }

    lefts[k] = left
    rights[k] = right
    counts[k] = right - left + 1
    spans[k] = Math.max(t[right]! - t[left]!, 0.25)
  }

  return { lefts, rights, spans, counts }
}

interface LowessFitOutput {
  fitted: number[]
  slopes: number[]
  windowSpans: Float64Array
  windowCounts: Int32Array
}

/**
 * Cleveland (1979) Robust LOWESS with local linear WLS (degree 1),
 * calendar-radius tricube kernel (preventing 2x boundary lag), and 3 bisquare MAD
 * outlier-suppression iterations floored by first-difference innovation scale.
 */
function fitRobustLowess(
  t: readonly number[],
  y: readonly number[],
  radiusYears: number,
  minNeighbors: number,
  sigmaDiff: number,
  yIqr: number,
  robustnessIters = 3,
): LowessFitOutput {
  const m = t.length
  const fitted = Array.from({ length: m }, () => 0)
  const slopes = Array.from({ length: m }, () => 0)
  const { lefts, rights, spans, counts } = buildRadiusWindowBounds(t, radiusYears, minNeighbors)
  if (m === 0) return { fitted, slopes, windowSpans: spans, windowCounts: counts }

  const robWeights = new Float64Array(m).fill(1)
  const absResiduals = Array.from({ length: m }, () => 0)
  const winMaxDist = new Float64Array(m)

  for (let k = 0; k < m; k += 1) {
    const tk = t[k]!
    const l = lefts[k]!
    const r = rights[k]!
    winMaxDist[k] = Math.max(Math.abs(tk - t[l]!), Math.abs(t[r]! - tk), 1e-6) * 1.0001
  }

  const solveAtPoint = (k: number, useRobustWeights: boolean): { yHat: number; beta1: number } => {
    const tk = t[k]!
    const left = lefts[k]!
    const right = rights[k]!
    const h = winMaxDist[k]!
    const winLen = right - left + 1
    // Stride-bound ultra-dense daily windows while always keeping k and endpoints
    const stride = winLen > 90 ? Math.ceil(winLen / 75) : 1

    let sw = 0
    let swx = 0
    let swy = 0
    let swxx = 0
    let swxy = 0
    let localMin = Infinity
    let localMax = -Infinity

    for (let j = left; j <= right; j += stride) {
      const dx = t[j]! - tk
      const u = Math.abs(dx) / h
      if (u >= 1) continue
      const oneMinusU3 = 1 - u * u * u
      const wKern = oneMinusU3 * oneMinusU3 * oneMinusU3
      const w = useRobustWeights ? wKern * robWeights[j]! : wKern
      const yj = y[j]!
      if (yj < localMin) localMin = yj
      if (yj > localMax) localMax = yj
      if (w <= 0) continue

      sw += w
      swx += w * dx
      swy += w * yj
      swxx += w * dx * dx
      swxy += w * dx * yj
    }

    if (stride > 1 && (k - left) % stride !== 0) {
      const w = useRobustWeights ? robWeights[k]! : 1
      const yk = y[k]!
      if (yk < localMin) localMin = yk
      if (yk > localMax) localMax = yk
      if (w > 0) {
        sw += w
        swy += w * yk
      }
    }

    if (sw <= 1e-12) {
      return useRobustWeights ? solveAtPoint(k, false) : { yHat: y[k]!, beta1: 0 }
    }

    const det = sw * swxx - swx * swx
    const minDet = 1e-10 * sw * sw * h * h
    if (det <= minDet) {
      if (useRobustWeights) {
        return solveAtPoint(k, false)
      }
      return { yHat: swy / sw, beta1: 0 }
    }

    let beta0 = (swxx * swy - swx * swxy) / det
    const beta1 = (sw * swxy - swx * swy) / det
    if (Number.isFinite(localMin) && Number.isFinite(localMax)) {
      const pad = Math.max((localMax - localMin) * 0.04, 1e-9)
      beta0 = clamp(beta0, localMin - pad, localMax + pad)
    }
    return { yHat: beta0, beta1 }
  }

  for (let iter = 0; iter <= robustnessIters; iter += 1) {
    const useRob = iter > 0
    for (let k = 0; k < m; k += 1) {
      const { yHat, beta1 } = solveAtPoint(k, useRob)
      fitted[k] = yHat
      slopes[k] = beta1
    }

    if (iter < robustnessIters) {
      for (let k = 0; k < m; k += 1) {
        absResiduals[k] = Math.abs(y[k]! - fitted[k]!)
      }
      const medAbsErr = computeMedian(absResiduals)
      // Innovation-floored 6*MAD prevents zero-collapse sawtooths on collinear segments
      // while crushing genuine 4-sigma shocks (e.g. COVID 2020-Q2).
      const sixMad = Math.max(6 * medAbsErr, 4.0 * sigmaDiff, yIqr * 0.06, 1e-9)
      for (let k = 0; k < m; k += 1) {
        const u = absResiduals[k]! / sixMad
        let w = 0
        if (u < 1) {
          const t2 = 1 - u * u
          w = t2 * t2
        }
        // Protect coherent live right-edge turns (last 2 points) from being mistaken for isolated spikes
        // unless the point itself is an abrupt 1-step jump (> 3.5 * sigmaDiff) from its neighbor.
        if (k >= m - 2 && k > 0) {
          const stepJump = Math.abs(y[k]! - y[k - 1]!)
          if (stepJump <= 3.5 * Math.max(sigmaDiff, yIqr * 0.02)) {
            w = Math.max(w, 0.35)
          }
        }
        robWeights[k] = w
      }
    }
  }

  return { fitted, slopes, windowSpans: spans, windowCounts: counts }
}

interface TheilSenFitOutput {
  slopes: number[]
  windowSpans: Float64Array
  windowCounts: Int32Array
}

/**
 * Structural Rolling Theil–Sen Median Slope Estimator (Theil 1950; Sen 1968).
 * Uses one-sided minNeighbors floor at boundaries and deterministic 41-point striding
 * on ultra-dense daily windows (<2ms even on 3,000 daily observations).
 */
function fitRollingTheilSenSlopes(
  t: readonly number[],
  y: readonly number[],
  radiusYears: number,
  minNeighbors: number,
): TheilSenFitOutput {
  const m = t.length
  const slopes = Array.from({ length: m }, () => 0)
  const { lefts, rights, spans, counts } = buildRadiusWindowBounds(t, radiusYears, minNeighbors)
  if (m < 2) return { slopes, windowSpans: spans, windowCounts: counts }

  const MAX_TS_SAMPLES = 31
  const sampledIdx: number[] = []
  const pairSlopes: number[] = []

  for (let k = 0; k < m; k += 1) {
    const left = lefts[k]!
    const right = rights[k]!
    const winLen = right - left + 1

    sampledIdx.length = 0
    if (winLen <= MAX_TS_SAMPLES) {
      for (let idx = left; idx <= right; idx += 1) {
        sampledIdx.push(idx)
      }
    } else {
      for (let s = 0; s < MAX_TS_SAMPLES; s += 1) {
        const idx = left + Math.round((s * (winLen - 1)) / (MAX_TS_SAMPLES - 1))
        if (sampledIdx.length === 0 || sampledIdx[sampledIdx.length - 1] !== idx) {
          sampledIdx.push(idx)
        }
      }
    }

    pairSlopes.length = 0
    const sCount = sampledIdx.length
    for (let a = 0; a < sCount - 1; a += 1) {
      const i = sampledIdx[a]!
      const ti = t[i]!
      const yi = y[i]!
      for (let b = a + 1; b < sCount; b += 1) {
        const j = sampledIdx[b]!
        const dt = t[j]! - ti
        if (dt > 1e-6) {
          pairSlopes.push((y[j]! - yi) / dt)
        }
      }
    }

    slopes[k] = pairSlopes.length > 0 ? computeMedianInPlace(pairSlopes) : 0
  }

  return { slopes, windowSpans: spans, windowCounts: counts }
}

function classifySlopeVote(slope: number, deadband: number): SlopeVote {
  if (slope > deadband) return 1
  if (slope < -deadband) return -1
  return 0
}

function combineEnsembleVote(
  v1: SlopeVote,
  v2: SlopeVote,
  polarity: TrendSemanticPolarity,
): EnsembleRegimeKind {
  if (v1 === 0 && v2 === 0) return 'flat'
  if (v1 === v2) {
    if (polarity === 'lower_good') {
      return v1 === -1 ? 'favorable' : 'adverse'
    }
    return v1 === 1 ? 'favorable' : 'adverse'
  }
  return 'contested'
}

/**
 * Snapshot-based Bry–Boschan / BBQ minimum-phase censoring within contiguous data segments.
 * Eliminates isolated 1-step interior flickers (and single-point oldest-edge slivers) without
 * cascading in-place mutations or censoring across multi-period data outages.
 */
function censorSegmentFlickers(
  segment: readonly EnsembleRegimeKind[],
  minRun: number,
  isLiveRightSegment: boolean,
): EnsembleRegimeKind[] {
  const n = segment.length
  let cur = [...segment]
  if (n < 4 || minRun <= 1) return cur

  const protectedTail = isLiveRightSegment ? 2 : 0

  for (let pass = 0; pass < 2; pass += 1) {
    const runs: Array<{ kind: EnsembleRegimeKind; start: number; end: number }> = []
    let i = 0
    while (i < n) {
      const kind = cur[i]!
      let j = i
      while (j + 1 < n && cur[j + 1] === kind) {
        j += 1
      }
      runs.push({ kind, start: i, end: j })
      i = j + 1
    }

    if (runs.length <= 1) break
    const next = [...cur]
    let changed = false

    for (let r = 0; r < runs.length; r += 1) {
      const run = runs[r]!
      const runLen = run.end - run.start + 1
      if (runLen >= minRun) continue
      if (run.end >= n - protectedTail) continue

      if (r === 0) {
        // Oldest historical edge 1-point sliver adopts coherent neighbor run
        const rightRun = runs[1]
        if (runLen === 1 && rightRun && rightRun.end - rightRun.start + 1 >= minRun) {
          next[0] = rightRun.kind
          changed = true
        }
        continue
      }

      if (r < runs.length - 1) {
        const leftRun = runs[r - 1]!
        const rightRun = runs[r + 1]!
        let replacement: EnsembleRegimeKind = cur[run.start]!
        if (leftRun.kind === rightRun.kind) {
          replacement = leftRun.kind
        } else if (
          leftRun.end - leftRun.start + 1 >= minRun &&
          rightRun.end - rightRun.start + 1 >= minRun
        ) {
          replacement = 'contested'
        }
        if (replacement !== run.kind) {
          for (let idx = run.start; idx <= run.end; idx += 1) {
            next[idx] = replacement
          }
          changed = true
        }
      }
    }

    cur = next
    if (!changed) break
  }

  return cur
}

function estimateLag1Autocorr(residuals: readonly number[]): number {
  const m = residuals.length
  if (m < 6) return 0
  let mean = 0
  for (let i = 0; i < m; i += 1) mean += residuals[i]!
  mean /= m

  let num = 0
  let den = 0
  for (let i = 0; i < m; i += 1) {
    const d = residuals[i]! - mean
    den += d * d
    if (i > 0) {
      num += d * (residuals[i - 1]! - mean)
    }
  }
  if (den <= 1e-12) return 0
  return clamp(num / den, 0, 0.75)
}

/**
 * Computes the dual-model ensemble trend (`Robust LOWESS` + `Rolling Theil–Sen`)
 * and background regime spans across `chart.categories` & `xCoords`.
 */
export function computeEnsembleTrendRegimes(
  chart: ChartPayload,
  xCoords: readonly number[],
): EnsembleTrendRegimeResult | null {
  const targetSeries = pickTrendTargetSeries(chart)
  if (!targetSeries) return null

  const n = Math.min(chart.categories.length, xCoords.length, targetSeries.data.length)
  if (n < MIN_VALID_OBSERVATIONS) return null

  const validIndices: number[] = []
  const validT: number[] = []
  const validY: number[] = []

  for (let i = 0; i < n; i += 1) {
    const rawVal = targetSeries.data[i]
    const cat = chart.categories[i]
    if (typeof rawVal !== 'number' || !Number.isFinite(rawVal) || !cat) continue
    const tYear = parseExactYearFloat(cat)
    if (tYear === null || !Number.isFinite(tYear)) continue
    // Enforce strictly increasing calendar order so window binary/two-pointer invariants hold
    if (validT.length > 0 && tYear <= validT[validT.length - 1]!) {
      return null
    }
    validIndices.push(i)
    validT.push(tYear)
    validY.push(rawVal)
  }

  const m = validIndices.length
  if (m < MIN_VALID_OBSERVATIONS) return null

  const frequency = inferCategoryFrequencyTag(chart.categories)
  const polarity = resolveTrendSemanticPolarity(chart, targetSeries.name)
  const bw = resolveBandwidthSpec(frequency, m)

  const yMed = computeMedian(validY)
  const yMad = computeMedian(validY.map((v) => Math.abs(v - yMed)))
  const ySorted = [...validY].sort((a, b) => a - b)
  const yIqr = Math.max(
    computeQuantileSorted(ySorted, 0.75) - computeQuantileSorted(ySorted, 0.25),
    Math.abs(ySorted[m - 1]! - ySorted[0]!) * 0.1,
    1e-9,
  )
  const stepDiffs: number[] = []
  for (let k = 1; k < m; k += 1) {
    stepDiffs.push(Math.abs(validY[k]! - validY[k - 1]!))
  }
  // For Gaussian innovations, median(|Delta y|) = 0.6745 * sqrt(2) * sigma = 0.9539 * sigma
  const sigmaDiff = stepDiffs.length > 0 ? computeMedian(stepDiffs) / 0.9539 : 0

  const lowess = fitRobustLowess(
    validT,
    validY,
    bw.lowessRadiusYears,
    bw.lowessMinNeighbors,
    sigmaDiff,
    yIqr,
    3,
  )
  const theilSen = fitRollingTheilSenSlopes(
    validT,
    validY,
    bw.theilSenRadiusYears,
    bw.theilSenMinNeighbors,
  )

  // Estimator-specific HAC-adjusted sampling-SE deadbands floored by economic magnitude threshold
  const sigmaRob = Math.max(1.4826 * yMad, 0.7413 * yIqr, Math.abs(yMed) * 1e-4, 1e-6)
  const residuals = validY.map((v, k) => v - lowess.fitted[k]!)
  const sigmaNoise = 1.4826 * computeMedian(residuals.map((r) => Math.abs(r)))
  const rho1 = estimateLag1Autocorr(residuals)
  const kappaHac = clamp(Math.sqrt((1 + rho1) / Math.max(1 - rho1, 0.15)), 1.0, 2.4)

  const spanYears = Math.max(1.5, validT[m - 1]! - validT[0]!)
  const effectiveSpan = clamp(spanYears, 2.5, 12.0)
  const econDeadbandPerYear = (0.16 * sigmaRob) / effectiveSpan
  const zCrit = 1.15

  const rawValidRegimes: EnsembleRegimeKind[] = Array.from({ length: m }, () => 'flat')
  const validVotes1: SlopeVote[] = Array.from({ length: m }, () => 0)
  const validVotes2: SlopeVote[] = Array.from({ length: m }, () => 0)

  for (let k = 0; k < m; k += 1) {
    const qLow = Math.max(3, lowess.windowCounts[k]!)
    const spanLow = Math.max(0.35, lowess.windowSpans[k]!)
    const seLow = (5.237 * sigmaNoise * kappaHac) / (Math.sqrt(qLow) * spanLow)
    const epsLow = Math.max(econDeadbandPerYear, zCrit * seLow)

    const qTs = Math.max(3, theilSen.windowCounts[k]!)
    const spanTs = Math.max(0.5, theilSen.windowSpans[k]!)
    const seTs = (3.545 * sigmaNoise * kappaHac) / (Math.sqrt(qTs) * spanTs)
    const epsTs = Math.max(econDeadbandPerYear, zCrit * seTs)

    const v1 = classifySlopeVote(lowess.slopes[k]!, epsLow)
    const v2 = classifySlopeVote(theilSen.slopes[k]!, epsTs)
    validVotes1[k] = v1
    validVotes2[k] = v2
    rawValidRegimes[k] = combineEnsembleVote(v1, v2, polarity)
  }

  // Split censoring across data outages (> 3 missing category slots)
  const censoredValidRegimes: EnsembleRegimeKind[] = [...rawValidRegimes]
  let segStart = 0
  while (segStart < m) {
    let segEnd = segStart
    while (segEnd + 1 < m && validIndices[segEnd + 1]! - validIndices[segEnd]! <= 3) {
      segEnd += 1
    }
    const sub = rawValidRegimes.slice(segStart, segEnd + 1)
    const censoredSub = censorSegmentFlickers(sub, bw.minPhaseRun, segEnd === m - 1)
    for (let idx = 0; idx < censoredSub.length; idx += 1) {
      censoredValidRegimes[segStart + idx] = censoredSub[idx]!
    }
    segStart = segEnd + 1
  }

  const trendValues = Array.from<number | null>({ length: n }).fill(null)
  const points: EnsemblePointDiagnostics[] = Array.from({ length: n }, () => ({
    trendValue: null,
    lowessSlopePerYear: null,
    theilSenSlopePerYear: null,
    lowessVote: 0,
    theilSenVote: 0,
    rawRegime: 'flat',
    regime: 'flat',
    censored: false,
    interpolated: false,
  }))

  for (let k = 0; k < m; k += 1) {
    const idx = validIndices[k]!
    const tv = lowess.fitted[k]!
    const rawR = rawValidRegimes[k]!
    const cenR = censoredValidRegimes[k]!
    trendValues[idx] = tv
    points[idx] = {
      trendValue: tv,
      lowessSlopePerYear: lowess.slopes[k]!,
      theilSenSlopePerYear: theilSen.slopes[k]!,
      lowessVote: validVotes1[k]!,
      theilSenVote: validVotes2[k]!,
      rawRegime: rawR,
      regime: cenR,
      censored: cenR !== rawR,
      interpolated: false,
    }
  }

  // Linearly bridge brief interior missing-value gaps (<= 2 missing slots)
  for (let k = 0; k < m - 1; k += 1) {
    const i0 = validIndices[k]!
    const i1 = validIndices[k + 1]!
    const gap = i1 - i0
    if (gap > 1 && gap <= 3) {
      const p0 = points[i0]!
      const p1 = points[i1]!
      const sharedRegime: EnsembleRegimeKind =
        p0.regime === p1.regime ? p0.regime : 'contested'
      for (let g = i0 + 1; g < i1; g += 1) {
        const alpha = (g - i0) / gap
        const interpVal = (p0.trendValue ?? 0) * (1 - alpha) + (p1.trendValue ?? 0) * alpha
        const interpLowSlope =
          (p0.lowessSlopePerYear ?? 0) * (1 - alpha) + (p1.lowessSlopePerYear ?? 0) * alpha
        const interpTsSlope =
          (p0.theilSenSlopePerYear ?? 0) * (1 - alpha) + (p1.theilSenSlopePerYear ?? 0) * alpha
        const v1 = classifySlopeVote(interpLowSlope, econDeadbandPerYear)
        const v2 = classifySlopeVote(interpTsSlope, econDeadbandPerYear)
        trendValues[g] = interpVal
        points[g] = {
          trendValue: interpVal,
          lowessSlopePerYear: interpLowSlope,
          theilSenSlopePerYear: interpTsSlope,
          lowessVote: v1,
          theilSenVote: v2,
          rawRegime: sharedRegime,
          regime: sharedRegime,
          censored: false,
          interpolated: true,
        }
      }
    }
  }

  const leftEdgeAt = (idx: number): number => {
    const cur = xCoords[idx]!
    if (idx <= 0) return cur
    return 0.5 * (xCoords[idx - 1]! + cur)
  }
  const rightEdgeAt = (idx: number): number => {
    const cur = xCoords[idx]!
    if (idx >= n - 1) return cur
    return 0.5 * (cur + xCoords[idx + 1]!)
  }

  const spans: TrendRegimeSpan[] = []
  let i = 0
  while (i < n) {
    const kind = points[i]!.regime
    if (kind === 'flat' || points[i]!.trendValue === null) {
      i += 1
      continue
    }
    let j = i
    while (j + 1 < n && points[j + 1]!.regime === kind && points[j + 1]!.trendValue !== null) {
      j += 1
    }
    const xStart = leftEdgeAt(i)
    const xEnd = rightEdgeAt(j)
    if (xEnd > xStart) {
      spans.push({
        kind,
        startIdx: i,
        endIdx: j,
        xStart,
        xEnd,
      })
    }
    i = j + 1
  }

  return {
    targetSeriesName: targetSeries.name,
    polarity,
    frequency,
    econDeadbandPerYear,
    trendValues,
    points,
    spans,
  }
}
