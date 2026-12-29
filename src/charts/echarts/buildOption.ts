import * as echarts from '@/charts/echarts/echarts'
import { applyMacroleakThemeToOption } from '@/charts/echarts/themeOption'
import { applyVisualCuesToOption, canShowVisualCues } from '@/charts/echarts/visualCues'
import {
  canTrendRegimeChart,
  computeEnsembleTrendRegimes,
  type EnsembleTrendRegimeResult,
  type SlopeVote,
} from '@/charts/trendRegimes'
import { getActiveLanguage } from '@/composables/useLanguage'
import type { MacroleakThemeMode } from '@/composables/useTheme'
export { canShowVisualCues, canTrendRegimeChart }
import type {
  ChartAnnotation,
  ChartLayerMeta,
  ChartPayload,
  ChartSeries,
  ChartSeriesRole,
  SeriesDiagnosticSummary,
} from '@/api/reports'
import {
  buildBandRibbonCustomSeries,
  buildDifferenceRibbonCustomSeries,
  buildTrendRegimeCustomSeries,
  buildWaterfallCustomSeries,
  computeWaterfallBridgeSteps,
  resolveBandStyle,
  resolveFanBandStyle,
  resolveSpreadPolarityPalette,
  type FanQuantileLevel,
  type WaterfallBridgeStep,
} from '@/charts/echarts/customSeries'
import {
  buildContinuousTimeAxisMapping,
  formatTimeAxisTick,
  formatTooltipTimestamp,
  inferCategoryFrequencyTag,
  isCalendarCategoryAxis,
  matchCalendarCategoryIndex,
  parsePeriodYearFloat,
  resolveAnnotationXCoord,
  resolveNearestTimeIndex,
} from '@/charts/echarts/timeAxis'
import {
  buildFanConfidenceTooltipHtml,
  buildSmartAxisTooltipInsightHtml,
  buildSmartScatterInsightHtml,
  buildWaterfallStepTooltipHtml,
  formatForecastHeaderTag,
  formatSeriesPrevStepDeltaHtml,
  type FanTooltipQuantilePair,
  type ScatterStepPoint,
} from '@/charts/echarts/smartTooltip'

export type ChartHorizonPreset = '5Y' | '10Y' | '15Y' | 'MAX'

// High-contrast, colorblind-aware editorial data palette (FT / Economist / OWID / CZ inspired)
export const CHART_PALETTE = [
  '#1f5aa6', // 1. Editorial cobalt blue
  '#c84b31', // 2. Vermilion terracotta
  '#1f8a70', // 3. Viridian emerald
  '#d9822b', // 4. Warm ochre amber
  '#6d4c94', // 5. Royal plum
  '#2b8cbe', // 6. Cerulean cyan
  '#b03a5b', // 7. Burgundy berry
  '#5a7d32', // 8. Olive leaf green
  '#8c564b', // 9. Warm sienna
  '#334155', // 10. Deep slate ink
] as const

export const STACKED_CONTRIB_PALETTE = [
  '#1f5aa6', // cobalt
  '#1f8a70', // emerald
  '#c84b31', // vermilion
  '#d9822b', // amber
  '#6d4c94', // plum
  '#2b8cbe', // cerulean
  '#334155', // slate
  '#b03a5b', // berry
  '#5a7d32', // olive
] as const

export const NET_OVERLAY_LINE_COLORS = ['#1c1c1c', '#c84b31', '#6d4c94', '#1f5aa6'] as const
export const OVERLAY_PALETTE = ['#7c3aed', '#d97706', '#0f766e', '#be185d'] as const

const FAN_ROLE_SET = new Set<string>([
  'fan_95_upper',
  'fan_95_lower',
  'fan_80_upper',
  'fan_80_lower',
  'fan_50_upper',
  'fan_50_lower',
])

export function isFanRole(role?: ChartSeriesRole | string | null): boolean {
  return Boolean(role && FAN_ROLE_SET.has(role))
}

export function isFanChartPayload(chart: ChartPayload): boolean {
  return (
    chart.renderer_hint === 'fan_chart' || chart.series.some((s) => isFanRole(s.role))
  )
}

export function isWaterfallChartPayload(chart: ChartPayload): boolean {
  return (
    chart.renderer_hint === 'waterfall' || chart.series.some((s) => Boolean(s.waterfall_role))
  )
}

export function isPrimarySeries(s: ChartSeries): boolean {
  if (isFanRole(s.role)) return false
  return s.role === 'primary' || (!s.role && !s.layer_id)
}

export function isScatterChartPayload(chart: ChartPayload): boolean {
  return (
    chart.chart_type === 'scatter' ||
    chart.series.some((s) => s.type === 'scatter' && Boolean(s.x_data?.length))
  )
}

export function isHeatmapChartPayload(chart: ChartPayload): boolean {
  return (
    chart.chart_type === 'heatmap' ||
    (chart.series.length > 0 && chart.series.every((s) => s.type === 'heatmap'))
  )
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return `rgba(31, 90, 166, ${alpha})`
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

export function resolveOverlaySeriesColor(s: ChartSeries, fallbackIdx: number): string {
  const lid = (s.layer_id || '').toLowerCase()
  if (s.role === 'zscore' || lid.startsWith('zscore_')) return '#7c3aed'
  if (s.role === 'volatility' || lid === 'ewma_vol') return '#d97706'
  if (lid === 'drawdown') return '#c84b31'
  if (lid === 'trend_line') return '#0f766e'
  if (s.role === 'baseline') return '#64748b'
  return OVERLAY_PALETTE[fallbackIdx % OVERLAY_PALETTE.length] ?? '#7c3aed'
}

export function isMutedComponentRole(role?: ChartSeriesRole | string | null): boolean {
  return role === 'component' || role === 'muted'
}

export function isFacetChartPayload(chart: ChartPayload): boolean {
  if (chart.renderer_hint !== 'plot_facets') return false
  if (isScatterChartPayload(chart) || isHeatmapChartPayload(chart) || isWaterfallChartPayload(chart)) {
    return false
  }
  const primaries = chart.series.filter((s) => isPrimarySeries(s) && !isFanRole(s.role))
  return primaries.length >= 2
}

export function canSpreadFillChart(chart: ChartPayload): boolean {
  if (
    isScatterChartPayload(chart) ||
    isHeatmapChartPayload(chart) ||
    isWaterfallChartPayload(chart) ||
    isFacetChartPayload(chart)
  ) {
    return false
  }
  const primaries = chart.series.filter(isPrimarySeries)
  const hasStackedOrBar = primaries.some(
    (s) => (s.type || chart.chart_type) === 'bar' || Boolean(s.stack_group),
  )
  if (hasStackedOrBar) return false
  const primaryAxisLines = primaries.filter((s) => s.y_axis_index !== 1)
  return primaryAxisLines.length === 2
}

function resolveHorizonSliceBounds(
  rawChart: ChartPayload,
  horizon: ChartHorizonPreset,
): { startIdx: number; endIdx: number } {
  const totalLen = rawChart.categories.length
  let startIdx = 0
  let endIdx = totalLen

  if (isScatterChartPayload(rawChart) && !isCalendarCategoryAxis(rawChart.categories)) {
    return { startIdx, endIdx }
  }

  if (horizon !== 'MAX' && totalLen >= 3) {
    const yearsSpan = horizon === '5Y' ? 5 : horizon === '10Y' ? 10 : 15
    const parsedYears = rawChart.categories.map(parsePeriodYearFloat)
    let maxYear: number | null = null
    for (let i = parsedYears.length - 1; i >= 0; i -= 1) {
      const y = parsedYears[i]
      if (typeof y === 'number' && Number.isFinite(y)) {
        maxYear = y
        break
      }
    }

    const forecastStartYear = rawChart.forecast_start
      ? parsePeriodYearFloat(rawChart.forecast_start)
      : null
    const currentYear = new Date().getUTCFullYear()

    if (maxYear !== null) {
      if (forecastStartYear !== null || maxYear > currentYear + 3) {
        const anchorYear = forecastStartYear ?? currentYear
        const minCutoff = anchorYear - yearsSpan - 1e-6
        const maxCutoff = Math.min(maxYear, anchorYear + 5) + 1 - 1e-6
        const foundStart = parsedYears.findIndex((y) => y !== null && y >= minCutoff)
        if (foundStart > 0) {
          startIdx = foundStart
        }
        let lastMatchingIdx = -1
        for (let i = parsedYears.length - 1; i >= 0; i -= 1) {
          const y = parsedYears[i]
          if (typeof y === 'number' && y <= maxCutoff) {
            lastMatchingIdx = i
            break
          }
        }
        if (lastMatchingIdx >= 0) {
          endIdx = Math.min(totalLen, Math.max(startIdx + 2, lastMatchingIdx + 1))
        }
        if (startIdx > Math.max(0, endIdx - 2)) {
          startIdx = Math.max(0, endIdx - 2)
        }
      } else {
        const cutoff = maxYear - yearsSpan - 1e-6
        const found = parsedYears.findIndex((y) => y !== null && y >= cutoff)
        if (found > 0) {
          startIdx = Math.min(found, Math.max(0, totalLen - 2))
        }
      }
    } else {
      const fallbackCount = horizon === '5Y' ? 20 : horizon === '10Y' ? 40 : 60
      startIdx = Math.max(0, totalLen - fallbackCount)
    }
  }

  return { startIdx, endIdx }
}

function findCommonPositiveBaseIndex(
  primaries: ChartSeries[],
  startIdx: number,
  endIdx: number,
): number {
  if (primaries.length === 0 || endIdx <= startIdx) return -1
  for (let i = startIdx; i < endIdx; i += 1) {
    const allValid = primaries.every((s) => {
      const v = s.data[i]
      return typeof v === 'number' && Number.isFinite(v) && v > 1e-9
    })
    if (allValid) return i
  }
  return -1
}

export function canRebaseChart(
  chart: ChartPayload,
  diagnosticsSummary: SeriesDiagnosticSummary[] = [],
  horizon: ChartHorizonPreset = 'MAX',
): boolean {
  if (
    isScatterChartPayload(chart) ||
    isHeatmapChartPayload(chart) ||
    isFanChartPayload(chart) ||
    isWaterfallChartPayload(chart) ||
    isFacetChartPayload(chart)
  ) {
    return false
  }
  if (chart.transform !== 'level' && chart.transform !== 'index_100') return false

  const hasSecondaryAxis =
    Boolean((chart.secondary_unit ?? '').trim()) ||
    chart.series.some((s) => !s.layer_id && (s.y_axis_index ?? 0) === 1)
  if (hasSecondaryAxis) return false

  const u = (chart.unit || '').trim()
  if (/^(%|pp|bps?|σ|‰)$/i.test(u)) return false
  if (
    /%|percent|\bpp\b|p\.p\.|bps?\b|σ|share|ratio|probabilit|spread|wedge|yield|rate/i.test(u) &&
    !/\bindex\b/i.test(u)
  ) {
    return false
  }

  const hasBoundedDiag = diagnosticsSummary.some(
    (d) =>
      (d.filename === chart.dataset_filename ||
        Boolean(chart.dataset_filenames && chart.dataset_filenames.includes(d.filename))) &&
      /bounded_or_rate|rate_pct|signed_flow/i.test(d.nature),
  )
  if (hasBoundedDiag && !/\bindex\b/i.test(u)) {
    return false
  }

  const primaries = chart.series.filter(isPrimarySeries)
  if (primaries.length === 0) return false

  for (const s of primaries) {
    const effType = s.type || chart.chart_type
    if (effType === 'bar' || effType === 'scatter' || Boolean(s.stack_group)) return false
    let finiteCount = 0
    for (const v of s.data) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        if (v <= 1e-9) return false
        finiteCount += 1
      }
    }
    if (finiteCount < 2) return false
  }

  const { startIdx, endIdx } =
    chart.categories.length > 0
      ? resolveHorizonSliceBounds(chart, horizon)
      : { startIdx: 0, endIdx: Math.max(0, ...primaries.map((s) => s.data.length)) }
  if (endIdx - startIdx < 2) return false

  const commonBaseIdx = findCommonPositiveBaseIndex(primaries, startIdx, endIdx)
  if (commonBaseIdx === -1) return false

  return true
}

export function canHorizonZoomChart(chart: ChartPayload): boolean {
  if (isHeatmapChartPayload(chart)) {
    return chart.categories.length > 10 && isCalendarCategoryAxis(chart.categories)
  }
  return chart.categories.length >= 4 && isCalendarCategoryAxis(chart.categories)
}

export function isZoomable(chart: ChartPayload): boolean {
  return !isScatterChartPayload(chart) && !isHeatmapChartPayload(chart) && chart.categories.length > 6
}

export interface PreparedChartView {
  chart: ChartPayload
  rebaseBasePeriod: string | null
}

export function prepareChartForView(
  rawChart: ChartPayload,
  horizon: ChartHorizonPreset,
  rebased: boolean,
  diagnosticsSummary: SeriesDiagnosticSummary[] = [],
): PreparedChartView {
  const totalLen = rawChart.categories.length
  const { startIdx, endIdx } = resolveHorizonSliceBounds(rawChart, horizon)

  const needsSlice = startIdx > 0 || endIdx < totalLen
  const slicedCategories = needsSlice
    ? rawChart.categories.slice(startIdx, endIdx)
    : [...rawChart.categories]

  let projectedSeries: ChartSeries[] = rawChart.series.map((s) => ({
    ...s,
    data: needsSlice ? s.data.slice(startIdx, endIdx) : [...s.data],
    x_data:
      s.x_data && s.x_data.length > 0
        ? needsSlice
          ? s.x_data.slice(startIdx, endIdx)
          : [...s.x_data]
        : s.x_data,
    cell_labels:
      s.cell_labels && s.cell_labels.length > 0
        ? needsSlice
          ? s.cell_labels.slice(startIdx, endIdx)
          : [...s.cell_labels]
        : s.cell_labels,
  }))

  const isScatter = isScatterChartPayload(rawChart)
  const categorySet = new Set(slicedCategories)

  let projectedAnnotations: ChartAnnotation[] = (rawChart.annotations ?? [])
    .map((ann) => {
      if (isScatter || ann.axis !== 'x') return ann
      if (ann.kind === 'mark_line') {
        if (typeof ann.value === 'string' && !categorySet.has(ann.value)) {
          return null
        }
        return ann
      }
      if (ann.kind === 'mark_area') {
        const sVal = typeof ann.start === 'string' ? ann.start : null
        const eVal = typeof ann.end === 'string' ? ann.end : null
        if (sVal && eVal) {
          const firstCat = slicedCategories[0]
          const lastCat = slicedCategories[slicedCategories.length - 1]
          if (!firstCat || !lastCat) return null
          if (eVal < firstCat || sVal > lastCat) return null
          return {
            ...ann,
            start: categorySet.has(sVal) ? sVal : firstCat,
            end: categorySet.has(eVal) ? eVal : lastCat,
          }
        }
      }
      return ann
    })
    .filter((a): a is ChartAnnotation => a !== null)

  let rebaseBasePeriod: string | null = null
  let projectedUnit = rawChart.unit

  if (
    rebased &&
    canRebaseChart(rawChart, diagnosticsSummary, horizon) &&
    slicedCategories.length >= 2
  ) {
    const primaries = projectedSeries.filter(isPrimarySeries)
    const commonBaseIdx = findCommonPositiveBaseIndex(primaries, 0, slicedCategories.length)

    if (commonBaseIdx >= 0) {
      rebaseBasePeriod = slicedCategories[commonBaseIdx] ?? null
      projectedUnit = 'Index = 100'

      const resolvePrimaryBaseDenom = (s: ChartSeries): number | null => {
        const candidate = s.data[commonBaseIdx]
        return typeof candidate === 'number' && Number.isFinite(candidate) && candidate > 1e-9
          ? candidate
          : null
      }

      const singlePrimaryDenom =
        primaries.length === 1 && primaries[0] ? resolvePrimaryBaseDenom(primaries[0]) : null

      projectedSeries = projectedSeries
        .filter((s) => isPrimarySeries(s) || s.y_axis_index === 1 || singlePrimaryDenom !== null)
        .map((s) => {
          if (isPrimarySeries(s)) {
            const denom = resolvePrimaryBaseDenom(s)
            if (denom === null) return s
            return {
              ...s,
              data: s.data.map((v) =>
                typeof v === 'number' && Number.isFinite(v)
                  ? +((v / denom) * 100).toFixed(2)
                  : null,
              ),
            }
          }
          if (s.y_axis_index !== 1 && singlePrimaryDenom !== null) {
            return {
              ...s,
              data: s.data.map((v) =>
                typeof v === 'number' && Number.isFinite(v)
                  ? +((v / singlePrimaryDenom) * 100).toFixed(2)
                  : null,
              ),
            }
          }
          return s
        })

      projectedAnnotations = [
        ...projectedAnnotations.filter((a) => a.axis === 'x' || a.y_axis_index === 1),
        {
          kind: 'mark_line',
          axis: 'y',
          value: 100,
          label: rebaseBasePeriod ? `${rebaseBasePeriod} = 100` : '100',
          y_axis_index: 0,
          line_style: 'dotted',
        },
      ]
    }
  }

  return {
    chart: {
      ...rawChart,
      unit: projectedUnit,
      categories: slicedCategories,
      series: projectedSeries,
      annotations: projectedAnnotations,
    },
    rebaseBasePeriod,
  }
}

const INTL_TICK_INT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const INTL_TICK_DEC = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })

export function formatTickNumber(val: number): string {
  if (!Number.isFinite(val)) return ''
  const abs = Math.abs(val)
  if (abs >= 1_000_000) {
    return `${+(val / 1_000_000).toFixed(2)}M`
  }
  if (abs >= 10_000) {
    return INTL_TICK_INT.format(val)
  }
  return INTL_TICK_DEC.format(val)
}

export function extractCompactTickSuffix(rawUnit: string): string {
  const u = rawUnit.trim()
  if (!u || u === 'Index = 100' || /^index\b/i.test(u) || /^probabilit/i.test(u)) {
    return ''
  }
  if (u === '%' || u === '‰' || u === 'σ') {
    return u
  }
  if (
    /^(?:pp|p\.p\.|п\.п\.)(?:\b|\s|$)/i.test(u) ||
    /\bpp\s+of\b|\bpercentage\s+points?\b|п\.п\./i.test(u)
  ) {
    return ' pp'
  }
  if (/^(?:bps?|б\.п\.)(?:\b|\s|$)/i.test(u) || /\bbasis\s+points?\b/i.test(u)) {
    return ' bp'
  }
  if (u.includes('σ') || /\bz-?score\b/i.test(u)) {
    return 'σ'
  }
  if ((u.startsWith('%') || /\bpercent(?:age)?\b/i.test(u)) && !/\bindex\b/i.test(u)) {
    return '%'
  }
  if (u.length <= 5) {
    return ` ${u}`
  }
  return ''
}

export function formatAxisTickWithUnit(val: number, rawUnit: string): string {
  const num = formatTickNumber(val)
  if (!num) return ''
  return `${num}${extractCompactTickSuffix(rawUnit)}`
}

export function formatAxisValueWithUnit(val: number, rawUnit: string): string {
  const num = formatTickNumber(val)
  const u = rawUnit.trim()
  if (!u || u === 'Index = 100' || /^index\b/i.test(u) || /^probabilit/i.test(u)) {
    return num
  }
  if (u.startsWith('%') || u.startsWith('‰') || u.startsWith('σ')) {
    return `${num}${u}`
  }
  return `${num} ${u}`
}

export function formatAxisNameLabel(rawUnit: string, maxLen = 30): string {
  const u = rawUnit.trim()
  if (!u) return ''
  return u.length > maxLen ? `${u.slice(0, maxLen - 1)}…` : u
}

export interface ForecastBoundarySpan {
  startIdx: number
  startCategory: string
  endCategory: string
}

export function resolveForecastBoundarySpan(
  categories: string[],
  forecastStart?: string | null,
): ForecastBoundarySpan | null {
  const raw = (forecastStart ?? '').trim()
  if (!raw || categories.length < 2) return null

  let startIdx = categories.findIndex((c) => c.trim() === raw)
  if (startIdx === -1) {
    const fsYear = parsePeriodYearFloat(raw)
    if (fsYear !== null) {
      startIdx = categories.findIndex((c) => {
        const y = parsePeriodYearFloat(c)
        return y !== null && y >= fsYear - 1e-6
      })
    }
  }

  if (startIdx < 0 || startIdx >= categories.length) return null
  const startCategory = categories[startIdx]
  const endCategory = categories[categories.length - 1]
  if (!startCategory || !endCategory) return null
  return { startIdx, startCategory, endCategory }
}

export function shortSeriesTag(name: string): string {
  const clean = name.trim()
  const parenMatch = /\(([A-Z0-9]{2,6})\)/.exec(clean)
  if (parenMatch?.[1]) return parenMatch[1]
  if (clean.length <= 10) return clean
  const words = clean.split(/[\s—–-]+/).filter(Boolean)
  if (words.length >= 2 && (words[0]?.length ?? 0) <= 6) {
    return words[0]!
  }
  return `${clean.slice(0, 9)}…`
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function resolveRightAxisUnit(chart: ChartPayload, activeLayerIds: string[]): string {
  const activeSet = new Set(activeLayerIds)
  const fallback = (chart.secondary_unit ?? '').trim()

  const activeRightLayerId =
    chart.available_layers?.find(
      (l) => l.y_axis_index === 1 && l.enabled !== false && activeSet.has(l.layer_id),
    )?.layer_id ??
    chart.series.find(
      (s) => Boolean(s.layer_id) && activeSet.has(s.layer_id!) && s.y_axis_index === 1,
    )?.layer_id ??
    (chart.annotations ?? []).find(
      (a) => Boolean(a.layer_id) && activeSet.has(a.layer_id!) && a.y_axis_index === 1,
    )?.layer_id

  if (!activeRightLayerId) {
    return fallback
  }

  if (activeRightLayerId.startsWith('zscore_')) {
    return 'σ'
  }
  if (activeRightLayerId === 'drawdown') {
    return '%'
  }
  if (activeRightLayerId === 'ewma_vol') {
    return fallback === '%' || fallback === 'pp' ? fallback : '%'
  }
  return fallback
}

export interface SmartYAxisBounds {
  min: number
  max: number
  step?: number
}

function resolveNiceTickStep(rawStep: number): number {
  if (!Number.isFinite(rawStep) || rawStep <= 0) return 1
  const exp = Math.floor(Math.log10(rawStep))
  const pow = 10 ** exp
  const frac = rawStep / pow
  let mult = 10
  if (frac <= 1.2) mult = 1
  else if (frac <= 2.4) mult = 2
  else if (frac <= 5.5) mult = 5
  return mult * pow
}

function resolveNiceDualTickStep(rawStep: number): number {
  if (!Number.isFinite(rawStep) || rawStep <= 0) return 1
  const exp = Math.floor(Math.log10(rawStep))
  const pow = 10 ** exp
  const frac = rawStep / pow
  const candidates = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]
  for (const c of candidates) {
    if (frac <= c + 1e-9) {
      return cleanAxisFloat(c * pow)
    }
  }
  return cleanAxisFloat(10 * pow)
}

function alignDualZeroCrossingBounds(
  b0: SmartYAxisBounds,
  b1: SmartYAxisBounds,
): { left: Required<SmartYAxisBounds>; right: Required<SmartYAxisBounds> } {
  const absMin0 = Math.abs(b0.min)
  const max0 = b0.max
  const span0 = Math.max(1e-9, max0 + absMin0)
  const absMin1 = Math.abs(b1.min)
  const max1 = b1.max
  const span1 = Math.max(1e-9, max1 + absMin1)

  let bestNeg = 2
  let bestPos = 3
  let bestStep0 = resolveNiceDualTickStep(Math.max(absMin0 / 2, max0 / 3))
  let bestStep1 = resolveNiceDualTickStep(Math.max(absMin1 / 2, max1 / 3))
  let bestCost = Infinity

  for (let nNeg = 1; nNeg <= 5; nNeg += 1) {
    for (let nPos = 1; nPos <= 5; nPos += 1) {
      const totalSplits = nNeg + nPos
      if (totalSplits < 4 || totalSplits > 8) continue
      const s0 = resolveNiceDualTickStep(Math.max(absMin0 / nNeg, max0 / nPos))
      const s1 = resolveNiceDualTickStep(Math.max(absMin1 / nNeg, max1 / nPos))
      const cost = (totalSplits * s0) / span0 + (totalSplits * s1) / span1
      if (cost < bestCost - 1e-9) {
        bestCost = cost
        bestNeg = nNeg
        bestPos = nPos
        bestStep0 = s0
        bestStep1 = s1
      }
    }
  }

  return {
    left: {
      min: cleanAxisFloat(-bestNeg * bestStep0),
      max: cleanAxisFloat(bestPos * bestStep0),
      step: bestStep0,
    },
    right: {
      min: cleanAxisFloat(-bestNeg * bestStep1),
      max: cleanAxisFloat(bestPos * bestStep1),
      step: bestStep1,
    },
  }
}

function cleanAxisFloat(val: number): number {
  if (Object.is(val, -0) || Math.abs(val) < 1e-12) return 0
  return Number(val.toPrecision(12))
}

/**
 * Computes clean Y-axis bounds with symmetric top/bottom breathing room:
 * - Trims dead space down to 0 for line/area series clustered away from 0
 *   (e.g. indices around 100, FX rates, GDP levels, labor shares).
 * - Preserves 0 baseline when data crosses 0 or approaches within 12% of 0.
 * - Adds 15% top/bottom padding and snaps to human-readable tick increments.
 */
export function computeSmartYAxisBounds(
  dataMin: number,
  dataMax: number,
  referenceValues: number[] = [],
): SmartYAxisBounds | null {
  if (!Number.isFinite(dataMin) || !Number.isFinite(dataMax)) return null

  let effMin = Math.min(dataMin, dataMax)
  let effMax = Math.max(dataMin, dataMax)
  const baseSpan = effMax - effMin

  for (const refVal of referenceValues) {
    if (!Number.isFinite(refVal)) continue
    const refGap = Math.max(effMin - refVal, refVal - effMax, 0)
    const maxAllowedGap = Math.max(baseSpan * 1.5, Math.abs(effMax) * 0.05, 1)
    if (refGap <= maxAllowedGap) {
      if (refVal < effMin) effMin = refVal
      if (refVal > effMax) effMax = refVal
    }
  }

  const span = effMax - effMin
  const pad = span < 1e-9 ? Math.max(Math.abs(effMax) * 0.05, 1) : span * 0.15

  let rawMin = effMin - pad
  const rawMax = effMax + pad

  const anchorZero = effMin >= 0 && effMax > 0 && (rawMin <= 0 || effMin <= effMax * 0.12)
  if (anchorZero) {
    rawMin = 0
  }

  const step = resolveNiceTickStep((rawMax - rawMin) / 5)
  let niceMin = anchorZero ? 0 : Math.floor(rawMin / step) * step
  const niceMax = Math.ceil(rawMax / step) * step

  if (effMin >= 0 && niceMin < 0) {
    niceMin = 0
  }

  return {
    min: cleanAxisFloat(niceMin),
    max: cleanAxisFloat(niceMax <= niceMin ? niceMin + step : niceMax),
  }
}

export interface YAxisDomainOverride {
  min: number
  max: number
}

export interface BuildChartOptionParams {
  spreadFill?: boolean
  trendRegime?: boolean
  isLightbox?: boolean
  showCues?: boolean
  themeMode?: MacroleakThemeMode
  yAxisDomainOverride?: YAxisDomainOverride | null
}

function unwrapTooltipYValue(raw: unknown, useTimeAxis: boolean): number | null {
  const inner =
    typeof raw === 'object' && raw !== null && !Array.isArray(raw) && 'value' in raw
      ? (raw as { value: unknown }).value
      : raw
  if (Array.isArray(inner)) {
    const candidate = useTimeAxis ? inner[1] : inner[0]
    return typeof candidate === 'number' && Number.isFinite(candidate) ? candidate : null
  }
  return typeof inner === 'number' && Number.isFinite(inner) ? inner : null
}

function unwrapTooltipXTimestamp(raw: unknown, fallbackAxisValue: unknown): number | null {
  const inner =
    typeof raw === 'object' && raw !== null && !Array.isArray(raw) && 'value' in raw
      ? (raw as { value: unknown }).value
      : raw
  if (Array.isArray(inner) && typeof inner[0] === 'number' && Number.isFinite(inner[0])) {
    return inner[0]
  }
  if (typeof fallbackAxisValue === 'number' && Number.isFinite(fallbackAxisValue)) {
    return fallbackAxisValue
  }
  return null
}

export function buildChartOption(
  chart: ChartPayload,
  activeLayerIds: string[],
  opts: BuildChartOptionParams = {},
): echarts.EChartsOption {
  const coreOption = buildCoreChartOption(chart, activeLayerIds, opts)
  const withCues = applyVisualCuesToOption(coreOption, chart, opts)
  return applyMacroleakThemeToOption(withCues, chart, opts.themeMode)
}

function buildCoreChartOption(
  chart: ChartPayload,
  activeLayerIds: string[],
  opts: BuildChartOptionParams = {},
): echarts.EChartsOption {
  const isLightbox = Boolean(opts.isLightbox)
  const font = {
    fontFamily: 'IBM Plex Sans',
    color: '#6b6b68',
    fontSize: isLightbox ? 12 : 11,
  }
  const finePointer =
    typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches

  const activeSet = new Set(activeLayerIds)
  const isScatterChart = isScatterChartPayload(chart)
  const isHeatmapChart = isHeatmapChartPayload(chart)

  let primaryCounter = 0
  const primaryIndexBySeries = new Map<ChartSeries, number>()
  for (const s of chart.series) {
    if (isPrimarySeries(s)) {
      primaryIndexBySeries.set(s, primaryCounter++)
    }
  }

  const visibleSeries = chart.series.filter(
    (s) =>
      isPrimarySeries(s) ||
      (s.role === 'baseline' && (!s.layer_id || activeSet.has(s.layer_id))) ||
      (isMutedComponentRole(s.role) && (!s.layer_id || activeSet.has(s.layer_id))) ||
      (isFanRole(s.role) && (!s.layer_id || activeSet.has(s.layer_id))) ||
      (Boolean(s.waterfall_role) && (!s.layer_id || activeSet.has(s.layer_id))) ||
      (Boolean(s.layer_id) && activeSet.has(s.layer_id!)),
  )
  const visibleAnnotations: ChartAnnotation[] = (chart.annotations ?? []).filter(
    (a) => (!a.cue_only || Boolean(opts.showCues)) && (!a.layer_id || activeSet.has(a.layer_id)),
  )

  const legendEligibleSeries = visibleSeries.filter(
    (s) =>
      s.role !== 'band_upper' &&
      s.role !== 'band_lower' &&
      s.role !== 'baseline' &&
      !isFanRole(s.role),
  )
  const legendData = legendEligibleSeries.map((s) => s.name)
  const isMultiSeries = legendEligibleSeries.length > 1
  const unitTrimmed = (chart.unit || '').trim()

  // =========================================================================
  // ARCHETYPE 0B: Multi-Grid Small Multiples (renderer_hint === 'plot_facets')
  // =========================================================================
  if (isFacetChartPayload(chart)) {
    const facetSeries = visibleSeries.filter(
      (s) => isPrimarySeries(s) && !isFanRole(s.role),
    )
    const count = facetSeries.length
    const cols = count <= 2 ? count : count === 4 ? 2 : 3
    const rows = Math.ceil(count / cols)

    const outerLeft = isLightbox ? 6 : 7
    const outerRight = 3
    const outerTop = isLightbox ? 8 : 9
    const outerBottom = rows >= 3 ? 8 : 10
    const colGap = isLightbox ? 4 : 4.5
    const rowGap = rows >= 3 ? 11 : 13

    const cellW = (100 - outerLeft - outerRight - colGap * (cols - 1)) / cols
    const cellH = (100 - outerTop - outerBottom - rowGap * (rows - 1)) / rows

    const timeMappingFacet = buildContinuousTimeAxisMapping(chart.categories)
    const useFacetTimeAxis = timeMappingFacet.enabled

    let globalMin = Infinity
    let globalMax = -Infinity
    for (const s of facetSeries) {
      for (const v of s.data) {
        if (typeof v === 'number' && Number.isFinite(v)) {
          if (v < globalMin) globalMin = v
          if (v > globalMax) globalMax = v
        }
      }
    }
    const facetBounds = computeSmartYAxisBounds(
      globalMin,
      globalMax,
      globalMin < 0 && globalMax > 0 ? [0] : [],
    )
    const yMin = facetBounds?.min ?? undefined
    const yMax = facetBounds?.max ?? undefined
    const crossesZero = Number.isFinite(globalMin) && Number.isFinite(globalMax) && globalMin < 0 && globalMax > 0

    const mapFacetData = (arr: Array<number | null>) =>
      useFacetTimeAxis
        ? timeMappingFacet.timestamps.map((ts, idx) => [ts, arr[idx] ?? null])
        : arr

    const grids: echarts.GridComponentOption[] = []
    const xAxes: echarts.XAXisComponentOption[] = []
    const yAxes: echarts.YAXisComponentOption[] = []
    const titles: echarts.TitleComponentOption[] = []
    const builtFacetSeries: echarts.SeriesOption[] = []

    facetSeries.forEach((s, i) => {
      const col = i % cols
      const row = Math.floor(i / cols)
      const leftPct = outerLeft + col * (cellW + colGap)
      const topPct = outerTop + row * (cellH + rowGap)
      const isLeftCol = col === 0
      const isBottomCell = row === rows - 1 || i + cols >= count
      const isFocus = i === 0
      const seriesColor = CHART_PALETTE[i % CHART_PALETTE.length] ?? '#1f5aa6'

      grids.push({
        left: `${leftPct.toFixed(2)}%`,
        top: `${topPct.toFixed(2)}%`,
        width: `${cellW.toFixed(2)}%`,
        height: `${cellH.toFixed(2)}%`,
        containLabel: false,
      })

      titles.push({
        text: s.name,
        left: `${leftPct.toFixed(2)}%`,
        top: `${Math.max(1, topPct - 4.8).toFixed(2)}%`,
        padding: 0,
        textStyle: {
          fontFamily: 'Instrument Sans, IBM Plex Sans, sans-serif',
          fontSize: isLightbox ? 11.5 : 10.5,
          fontWeight: isFocus ? 700 : 600,
          color: isFocus ? '#1c1c1c' : '#52524e',
          width: Math.max(90, Math.round((isLightbox ? 900 : 560) * (cellW / 100))),
          overflow: 'truncate',
        },
      })

      xAxes.push(
        useFacetTimeAxis
          ? {
              type: 'time',
              gridIndex: i,
              axisLine: { lineStyle: { color: '#d9d9d6' } },
              axisTick: { show: false },
              splitLine: { show: false },
              axisLabel: {
                show: isBottomCell,
                ...font,
                fontFamily: 'JetBrains Mono, IBM Plex Mono, monospace',
                fontSize: isLightbox ? 10 : 9,
                hideOverlap: true,
                formatter: (val: number) =>
                  formatTimeAxisTick(val, timeMappingFacet.frequency, timeMappingFacet.spanYears),
              },
            }
          : {
              type: 'category',
              gridIndex: i,
              data: chart.categories,
              boundaryGap: false,
              axisLine: { lineStyle: { color: '#d9d9d6' } },
              axisTick: { show: false },
              splitLine: { show: false },
              axisLabel: {
                show: isBottomCell,
                ...font,
                fontSize: isLightbox ? 10 : 9,
                hideOverlap: true,
              },
            },
      )

      yAxes.push({
        type: 'value',
        gridIndex: i,
        min: yMin,
        max: yMax,
        splitNumber: rows >= 3 ? 2 : 3,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: '#efefed' } },
        axisLabel: {
          show: isLeftCol,
          ...font,
          fontFamily: 'JetBrains Mono, IBM Plex Mono, monospace',
          fontSize: isLightbox ? 10 : 9,
          formatter: (val: number) => formatAxisTickWithUnit(val, unitTrimmed),
        },
      })

      // Subtle Tufte peer ghost lines behind the active facet series
      if (count <= 10) {
        facetSeries.forEach((peer, peerIdx) => {
          if (peerIdx === i) return
          builtFacetSeries.push({
            name: `__facet_ghost__${i}_${peerIdx}`,
            type: 'line',
            xAxisIndex: i,
            yAxisIndex: i,
            z: 1,
            silent: true,
            tooltip: { show: false },
            showSymbol: false,
            smooth: false,
            connectNulls: true,
            data: mapFacetData(peer.data),
            lineStyle: {
              color: '#9ca3af',
              width: 1,
              opacity: 0.16,
            },
          })
        })
      }

      builtFacetSeries.push({
        name: s.name,
        type: 'line',
        xAxisIndex: i,
        yAxisIndex: i,
        z: 3,
        showSymbol: false,
        smooth: false,
        connectNulls: true,
        data: mapFacetData(s.data),
        lineStyle: {
          color: seriesColor,
          width: isFocus ? (isLightbox ? 2.5 : 2.3) : isLightbox ? 2.0 : 1.8,
          type: s.line_style ?? 'solid',
        },
        itemStyle: { color: seriesColor },
        markLine: crossesZero
          ? {
              silent: true,
              symbol: ['none', 'none'],
              lineStyle: { color: '#64748b', width: 1, type: 'dashed' },
              label: { show: false },
              data: [{ yAxis: 0 }],
            }
          : undefined,
      })
    })

    return {
      color: [...CHART_PALETTE],
      title: titles,
      grid: grids,
      xAxis: xAxes,
      yAxis: yAxes,
      axisPointer: {
        link: [{ xAxisIndex: 'all' }],
        lineStyle: { color: '#8c8c88', width: 1, type: 'dashed' },
      },
      tooltip: {
        trigger: 'axis',
        confine: true,
        backgroundColor: '#fff',
        borderColor: '#d9d9d6',
        textStyle: { ...font, color: '#1c1c1c', fontSize: 12 },
        formatter: (rawParams: unknown) => {
          const items = Array.isArray(rawParams) ? rawParams : [rawParams]
          if (items.length === 0) return ''
          const first = items[0] as {
            axisValue?: unknown
            axisValueLabel?: string
            name?: string
            dataIndex?: number
            value?: unknown
          }
          let dataIdx = typeof first.dataIndex === 'number' ? first.dataIndex : -1
          let headerRaw = String(first.axisValueLabel ?? first.name ?? '')
          if (useFacetTimeAxis) {
            const ts = unwrapTooltipXTimestamp(first.value, first.axisValue)
            if (ts !== null) {
              headerRaw = formatTooltipTimestamp(ts, timeMappingFacet, chart.categories)
              const resolvedIdx = resolveNearestTimeIndex(ts, timeMappingFacet)
              if (resolvedIdx >= 0) dataIdx = resolvedIdx
            }
          }
          const lines: string[] = [
            `<div style="font-weight:600;margin-bottom:4px;color:#1c1c1c;font-family:'JetBrains Mono',monospace">${escapeHtml(headerRaw)}</div>`,
          ]
          const seen = new Set<string>()
          for (const rawItem of items) {
            const item = rawItem as { seriesName?: string; marker?: string; value?: unknown }
            const sName = item.seriesName ?? ''
            if (!sName || sName.startsWith('__facet_ghost__') || seen.has(sName)) continue
            seen.add(sName)
            const yVal = unwrapTooltipYValue(item.value, useFacetTimeAxis)
            const formatted = yVal !== null ? formatAxisValueWithUnit(yVal, unitTrimmed) : '—'
            const sObj = facetSeries.find((fs) => fs.name === sName)
            const deltaHtml =
              sObj && dataIdx >= 0
                ? formatSeriesPrevStepDeltaHtml(
                    sObj,
                    dataIdx,
                    extractCompactTickSuffix(unitTrimmed),
                  )
                : ''
            lines.push(
              `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;line-height:1.45">` +
                `<span>${item.marker ?? ''}${escapeHtml(sName)}</span>` +
                `<span style="font-family:'JetBrains Mono',monospace;font-weight:500">${escapeHtml(formatted)}${deltaHtml}</span>` +
                `</div>`,
            )
          }
          return lines.join('')
        },
      },
      series: builtFacetSeries,
    }
  }

  // =========================================================================
  // ARCHETYPE 0: Diverging Z-Score Regime Matrix (chart_type === 'heatmap')
  // =========================================================================
  if (isHeatmapChart) {
    const primaryRows = visibleSeries.filter(isPrimarySeries)
    const heatmapRows = primaryRows.length > 0 ? primaryRows : visibleSeries
    const rowLabels = heatmapRows.map((s) => s.name)
    const colLabels = chart.categories
    const isCalendarCols = isCalendarCategoryAxis(colLabels)
    const placeXAxisBottom = isCalendarCols && colLabels.length > 10

    type HeatmapCellItem = NonNullable<echarts.HeatmapSeriesOption['data']>[number]
    const heatmapCells: HeatmapCellItem[] = []

    const formatCellZLabel = (z: number, compact: boolean): string => {
      if (Math.abs(z) < 0.05) return compact ? '0.0' : '0.0σ'
      const sign = z > 0 ? '+' : ''
      return `${sign}${z.toFixed(1)}${compact ? '' : 'σ'}`
    }

    const compactCellText = !isLightbox && colLabels.length > 12

    for (let rowIdx = 0; rowIdx < heatmapRows.length; rowIdx += 1) {
      const rowSeries = heatmapRows[rowIdx]
      if (!rowSeries) continue
      for (let colIdx = 0; colIdx < colLabels.length; colIdx += 1) {
        const rawZ = rowSeries.data[colIdx]
        if (typeof rawZ === 'number' && Number.isFinite(rawZ)) {
          const clampedVisualZ = Math.max(-3.0, Math.min(3.0, rawZ))
          const highContrast = Math.abs(rawZ) >= 1.7
          heatmapCells.push({
            value: [colIdx, rowIdx, clampedVisualZ, rawZ],
            label: {
              show: true,
              formatter: formatCellZLabel(rawZ, compactCellText),
              color: highContrast ? '#ffffff' : '#1c1c1c',
            },
          })
        } else {
          heatmapCells.push({
            value: [colIdx, rowIdx, '-'],
            itemStyle: {
              color: '#f2f2f0',
              borderColor: '#faf9f6',
              borderWidth: 2,
              borderRadius: 4,
            },
            label: {
              show: true,
              formatter: '—',
              color: '#8c8c88',
              fontWeight: 400,
            },
          })
        }
      }
    }

    const classifyHeatmapRegime = (z: number): { tag: string; color: string; bg: string } => {
      const abs = Math.abs(z)
      if (abs >= 2.25) {
        return { tag: 'EXTREME', color: '#9e331c', bg: '#fff5f3' }
      }
      if (abs >= 1.5) {
        return { tag: 'ELEVATED', color: '#945412', bg: '#fdf8ef' }
      }
      return { tag: 'NORMAL', color: '#156551', bg: '#f2faf7' }
    }

    return {
      grid: {
        left: 16,
        right: 20,
        top: 14,
        bottom: 46,
        containLabel: true,
      },
      tooltip: {
        trigger: 'item',
        confine: true,
        backgroundColor: '#fff',
        borderColor: '#d9d9d6',
        textStyle: { ...font, color: '#1c1c1c', fontSize: 12 },
        formatter: (rawParam: unknown) => {
          const item = rawParam as { value?: unknown }
          const tuple = Array.isArray(item.value) ? item.value : []
          const colIdx = typeof tuple[0] === 'number' ? tuple[0] : -1
          const rowIdx = typeof tuple[1] === 'number' ? tuple[1] : -1
          const rawZ =
            typeof tuple[3] === 'number'
              ? tuple[3]
              : typeof tuple[2] === 'number'
                ? tuple[2]
                : NaN

          const indicatorName = heatmapRows[rowIdx]?.name ?? 'Indicator'
          const colName = colLabels[colIdx] ?? ''
          const rawCellNote = heatmapRows[rowIdx]?.cell_labels?.[colIdx]?.trim() ?? ''
          const cleanedNote = rawCellNote.includes('|')
            ? rawCellNote.split('|').slice(1).join('|').trim()
            : rawCellNote

          const headerHtml = `<div style="display:flex;align-items:baseline;justify-content:space-between;gap:10px;font-weight:600;margin-bottom:5px;color:#1c1c1c"><span>${escapeHtml(indicatorName)}</span><span style="font-family:'IBM Plex Mono',monospace">${escapeHtml(colName)}</span></div>`

          if (!Number.isFinite(rawZ)) {
            return (
              headerHtml +
              `<div style="font-size:11.5px;color:#6b6b68">No observation available${cleanedNote ? ` (${escapeHtml(cleanedNote)})` : ''}</div>`
            )
          }

          const sign = rawZ > 0 ? '+' : ''
          const zText = `${sign}${rawZ.toFixed(2)}σ`
          const reg = classifyHeatmapRegime(rawZ)

          let html =
            headerHtml +
            `<div style="display:flex;align-items:center;justify-content:space-between;gap:14px;line-height:1.5">` +
            `<span style="color:#6b6b68">Regime Z-Score</span>` +
            `<span style="display:inline-flex;align-items:center;gap:6px;font-family:'IBM Plex Mono',monospace;font-weight:600;color:#1c1c1c">${escapeHtml(zText)}` +
            `<span style="font-size:10px;padding:1px 5px;border-radius:4px;background:${reg.bg};color:${reg.color}">${reg.tag}</span>` +
            `</span>` +
            `</div>`

          if (cleanedNote) {
            html +=
              `<div style="display:flex;align-items:center;justify-content:space-between;gap:14px;line-height:1.5;margin-top:2px;padding-top:3px;border-top:1px solid #efefed">` +
              `<span style="color:#6b6b68">Latest reading</span>` +
              `<span style="font-family:'IBM Plex Mono',monospace;font-weight:500;color:#2a2a28">${escapeHtml(cleanedNote)}</span>` +
              `</div>`
          }

          return html
        },
      },
      xAxis: {
        type: 'category',
        data: colLabels,
        position: placeXAxisBottom ? 'bottom' : 'top',
        axisLine: { lineStyle: { color: '#d9d9d6' } },
        axisTick: { show: false },
        splitArea: { show: false },
        axisLabel: {
          fontFamily: isCalendarCols ? 'IBM Plex Mono' : 'IBM Plex Sans',
          fontSize: isLightbox ? 12.5 : 11.5,
          fontWeight: 600,
          color: '#1c1c1c',
          hideOverlap: true,
          margin: 10,
        },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: rowLabels,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: {
          fontFamily: 'IBM Plex Sans',
          fontSize: isLightbox ? 12.5 : 11.5,
          fontWeight: 500,
          color: '#2a2a28',
          margin: 12,
          width: isLightbox ? 320 : 230,
          overflow: 'break',
        },
      },
      visualMap: {
        type: 'continuous',
        min: -3.0,
        max: 3.0,
        dimension: 2,
        calculable: false,
        orient: 'horizontal',
        left: 'center',
        bottom: 6,
        itemWidth: 11,
        itemHeight: isLightbox ? 240 : 180,
        text: ['+3.0σ', '−3.0σ'],
        textGap: 8,
        textStyle: {
          fontFamily: 'IBM Plex Mono',
          fontSize: isLightbox ? 11 : 10,
          color: '#4a4a48',
        },
        inRange: {
          color: ['#1f5aa6', '#6baed6', '#f5f3ef', '#e59866', '#c84b31'],
        },
        outOfRange: {
          color: '#f2f2f0',
        },
      },
      series: [
        {
          name: chart.title || 'Z-Score Regime Matrix',
          type: 'heatmap',
          data: heatmapCells,
          itemStyle: {
            borderColor: '#faf9f6',
            borderWidth: 2,
            borderRadius: 4,
          },
          label: {
            show: true,
            position: 'inside',
            fontFamily: 'IBM Plex Mono',
            fontSize: isLightbox ? 11.5 : colLabels.length > 8 ? 9.5 : 10.5,
            fontWeight: 600,
          },
          labelLayout: {
            hideOverlap: true,
          },
          emphasis: {
            itemStyle: {
              borderColor: '#1c1c1c',
              borderWidth: 2,
              shadowBlur: 6,
              shadowColor: 'rgba(28, 28, 28, 0.22)',
            },
          },
        },
      ],
    }
  }

  // =========================================================================
  // ARCHETYPE A: XY Scatter Quadrant (Temporal Trajectory OR Cross-Sectional / Q-Q)
  // =========================================================================
  if (isScatterChart) {
    const isLorenzChart = chart.renderer_hint === 'lorenz_curve'
    const xUnitTrimmed = (chart.secondary_unit || '').trim()
    const isTemporalTrajectory = !isLorenzChart && isCalendarCategoryAxis(chart.categories)
    const scatterSeriesList = visibleSeries.filter(
      (s) =>
        (isPrimarySeries(s) || s.role === 'baseline' || s.type === 'line') &&
        Boolean(s.x_data?.length),
    )
    const showScatterLegend = scatterSeriesList.length > 1

    const builtScatterSeries: echarts.SeriesOption[] = []
    const scatterPtsBySeriesName = new Map<string, ScatterStepPoint[]>()
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity

    scatterSeriesList.forEach((s, sIdx) => {
      const pIdx = primaryIndexBySeries.get(s) ?? sIdx
      const isReferenceLineSeries = s.type === 'line' || s.role === 'baseline'
      const color =
        s.role === 'baseline'
          ? '#64748b'
          : (CHART_PALETTE[pIdx % CHART_PALETTE.length] ?? '#1f5aa6')
      const xArr = s.x_data ?? []

      interface ScatterNode {
        x: number
        y: number
        period: string
        displayLabel: string
        origIdx: number
      }
      const pts: ScatterNode[] = []
      const ptCount =
        isLorenzChart || isReferenceLineSeries
          ? Math.min(xArr.length, s.data.length)
          : chart.categories.length
      for (let i = 0; i < ptCount; i += 1) {
        const xv = xArr[i]
        const yv = s.data[i]
        if (
          typeof xv === 'number' &&
          Number.isFinite(xv) &&
          typeof yv === 'number' &&
          Number.isFinite(yv)
        ) {
          const catLabel = isLorenzChart
            ? chart.categories.length === ptCount
              ? (chart.categories[i] ?? `${xv}%`)
              : `${xv}%`
            : (chart.categories[i] ?? `${i + 1}`)
          const cellLbl = s.cell_labels?.[i]?.trim()
          pts.push({
            x: xv,
            y: yv,
            period: catLabel,
            displayLabel: cellLbl || catLabel,
            origIdx: i,
          })
          if (xv < minX) minX = xv
          if (xv > maxX) maxX = xv
          if (yv < minY) minY = yv
          if (yv > maxY) maxY = yv
        }
      }

      if (pts.length === 0) return

      // 1. Reference / OLS Fit / Lorenz Curve XY Line Overlay
      if (isReferenceLineSeries) {
        const isFocusLatestLorenz =
          isLorenzChart && s.role !== 'baseline' && (!s.line_style || s.line_style === 'solid')
        builtScatterSeries.push({
          name: s.name,
          type: 'line',
          z: s.role === 'baseline' ? 2 : isFocusLatestLorenz ? 4 : 3,
          showSymbol: isFocusLatestLorenz,
          ...(isFocusLatestLorenz
            ? {
                symbol: 'circle',
                symbolSize: isLightbox ? 6.5 : 5,
              }
            : {}),
          smooth: false,
          data: pts.map((p) => [p.x, p.y, p.displayLabel, 'line']),
          lineStyle: {
            color,
            width: isFocusLatestLorenz ? (isLightbox ? 2.6 : 2.3) : isLightbox ? 1.7 : 1.45,
            type: s.line_style || (s.role === 'baseline' ? 'dashed' : 'solid'),
            opacity: s.role === 'baseline' ? 0.72 : isFocusLatestLorenz ? 0.98 : 0.85,
          },
          itemStyle: isFocusLatestLorenz
            ? {
                color,
                borderColor: '#ffffff',
                borderWidth: 1.2,
              }
            : { color },
        })
        return
      }

      if (isTemporalTrajectory) {
        scatterPtsBySeriesName.set(
          s.name,
          pts.map((p) => ({ x: p.x, y: p.y, period: p.period })),
        )
      }

      // 2. Cross-Sectional Peer Scatter OR Quantile Cloud (no time-trajectory arrows)
      if (!isTemporalTrajectory) {
        const isFocusSingleton = pts.length === 1 && scatterSeriesList.length > 1
        const showPointLabels = pts.length <= 20
        const pointColor = sIdx === 0 && scatterSeriesList.length > 1 ? '#c84b31' : color

        const crossSectionData = pts.map((p) => ({
          value: [p.x, p.y, p.displayLabel, 'cross_section'],
          symbolSize: isFocusSingleton
            ? isLightbox
              ? 14
              : 12
            : isLightbox
              ? 9.5
              : 8,
          itemStyle: {
            color: isFocusSingleton ? pointColor : hexToRgba(pointColor, 0.86),
            borderColor: '#ffffff',
            borderWidth: isFocusSingleton ? 2.0 : 1.2,
          },
          label: showPointLabels
            ? {
                show: true,
                formatter: p.period,
                position: 'top' as const,
                distance: 5,
                fontFamily: 'JetBrains Mono, ui-monospace, monospace',
                fontSize: isFocusSingleton
                  ? isLightbox
                    ? 11
                    : 10
                  : isLightbox
                    ? 10
                    : 9.5,
                fontWeight: isFocusSingleton ? 600 : 500,
              }
            : { show: false },
        }))

        builtScatterSeries.push({
          name: s.name,
          type: 'scatter',
          z: isFocusSingleton ? 5 : 4,
          data: crossSectionData,
          itemStyle: { color: pointColor },
          labelLayout: {
            hideOverlap: true,
            moveOverlap: 'shiftY',
          },
        })
        return
      }

      // 3. Temporal Phase-Space Trajectory Scatter (connected chronological path + arrows)
      const lastIdx = pts.length - 1
      const recentWindow = Math.min(8, Math.max(4, Math.round(pts.length * 0.3)))
      const recentStartIdx = Math.max(0, lastIdx - recentWindow)
      const recentColor = sIdx === 0 ? '#1f5aa6' : color
      const latestColor = scatterSeriesList.length === 1 ? '#c84b31' : color

      if (pts.length >= 2 && recentStartIdx >= 1) {
        builtScatterSeries.push({
          name: `__traj_old__${s.name}`,
          type: 'line',
          z: 2,
          silent: true,
          tooltip: { show: false },
          showSymbol: false,
          smooth: 0.1,
          data: pts.slice(0, recentStartIdx + 1).map((p) => [p.x, p.y, p.period]),
          lineStyle: {
            color: '#9ca3af',
            width: isLightbox ? 1.55 : 1.3,
            type: 'solid',
            opacity: 0.7,
          },
        })
      }

      if (pts.length >= 2) {
        const recentPts = pts.slice(recentStartIdx)
        type TrajectoryArrowPair = [Record<string, unknown>, Record<string, unknown>]
        const arrowPairs: TrajectoryArrowPair[] = []
        const recentStepsCount = recentPts.length - 1
        const arrowStride = Math.max(1, Math.ceil(recentStepsCount / 4))
        for (let r = recentStepsCount; r >= 1; r -= arrowStride) {
          const p0 = recentPts[r - 1]
          const p1 = recentPts[r]
          if (!p0 || !p1) continue
          if (Math.hypot(p1.x - p0.x, p1.y - p0.y) <= 1e-12) continue
          arrowPairs.push([
            { coord: [p0.x, p0.y] },
            { coord: [(p0.x + p1.x) * 0.5, (p0.y + p1.y) * 0.5] },
          ])
        }

        builtScatterSeries.push({
          name: `__traj__${s.name}`,
          type: 'line',
          z: 3,
          silent: true,
          tooltip: { show: false },
          showSymbol: false,
          smooth: 0.1,
          data: recentPts.map((p) => [p.x, p.y, p.period]),
          lineStyle: {
            color: recentColor,
            width: isLightbox ? 2.35 : 2.0,
            type: 'solid',
          },
          markLine:
            arrowPairs.length > 0
              ? {
                  silent: true,
                  symbol: ['none', 'arrow'],
                  symbolSize: isLightbox ? 7.5 : 6,
                  lineStyle: {
                    color: recentColor,
                    width: isLightbox ? 2.1 : 1.8,
                    type: 'solid',
                    opacity: 0.9,
                  },
                  label: { show: false },
                  data: arrowPairs as NonNullable<echarts.MarkLineComponentOption['data']>,
                }
              : undefined,
        })
      }

      const scatterData = pts.map((p, k) => {
        const isStart = k === 0 && pts.length >= 2
        const isLatest = k === lastIdx
        const isRecent = k >= recentStartIdx && k < lastIdx

        if (isLatest) {
          return {
            value: [p.x, p.y, p.period, 'latest'],
            symbolSize: isLightbox ? 15 : 13,
            itemStyle: {
              color: latestColor,
              borderColor: '#ffffff',
              borderWidth: 2.2,
              shadowBlur: 6,
              shadowColor: hexToRgba(latestColor, 0.38),
            },
            label: {
              show: true,
              formatter: p.period,
              position: 'top' as const,
              distance: 6,
              fontFamily: 'JetBrains Mono, ui-monospace, monospace',
              fontSize: isLightbox ? 11.5 : 10.5,
              fontWeight: 600,
              color: '#1c1c1c',
              backgroundColor: 'rgba(250, 250, 249, 0.95)',
              borderColor: latestColor,
              borderWidth: 1.1,
              padding: [2, 5],
              borderRadius: 0,
            },
          }
        }

        if (isStart) {
          return {
            value: [p.x, p.y, p.period, 'start'],
            symbolSize: isLightbox ? 10 : 8.5,
            itemStyle: {
              color: '#ffffff',
              borderColor: recentStartIdx === 0 ? recentColor : '#9ca3af',
              borderWidth: 2.1,
            },
            label: {
              show: true,
              formatter: p.period,
              position: 'bottom' as const,
              distance: 5,
              fontFamily: 'JetBrains Mono, ui-monospace, monospace',
              fontSize: isLightbox ? 10.5 : 9.5,
              color: '#6b6b68',
              backgroundColor: 'rgba(255, 255, 255, 0.88)',
              padding: [1, 4],
              borderRadius: 0,
            },
          }
        }

        if (isRecent) {
          const progress = (k - recentStartIdx) / Math.max(1, lastIdx - recentStartIdx)
          return {
            value: [p.x, p.y, p.period, 'recent'],
            symbolSize: isLightbox ? 9.5 : 8,
            itemStyle: {
              color: hexToRgba(recentColor, 0.78 + 0.18 * progress),
              borderColor: '#ffffff',
              borderWidth: 1.2,
            },
          }
        }

        return {
          value: [p.x, p.y, p.period, 'point'],
          symbolSize: isLightbox ? 7.5 : 6,
          itemStyle: {
            color: hexToRgba('#9ca3af', 0.72),
            borderColor: '#ffffff',
            borderWidth: 1,
          },
        }
      })

      builtScatterSeries.push({
        name: s.name,
        type: 'scatter',
        z: 4,
        data: scatterData,
        itemStyle: { color: recentColor },
        labelLayout: {
          hideOverlap: true,
          moveOverlap: 'shiftY',
        },
      })
    })

    const scatterHostIdx = builtScatterSeries.findIndex((bs) => bs.type === 'scatter')
    const lorenzLineHostIdx = isLorenzChart
      ? builtScatterSeries.findIndex((bs) => {
          if (bs.type !== 'line') return false
          const meta = scatterSeriesList.find((ss) => ss.name === bs.name)
          return meta ? meta.role !== 'baseline' : false
        })
      : -1
    const firstHostIdx =
      scatterHostIdx !== -1
        ? scatterHostIdx
        : isLorenzChart && builtScatterSeries.length > 0
          ? lorenzLineHostIdx !== -1
            ? lorenzLineHostIdx
            : 0
          : -1
    if (firstHostIdx !== -1) {
      type MarkLineItem = Record<string, unknown>
      const crosshairLines: MarkLineItem[] = []
      const hasExplicitX0 = visibleAnnotations.some(
        (a) => a.kind === 'mark_line' && a.axis === 'x' && Number(a.value) === 0,
      )
      const hasExplicitY0 = visibleAnnotations.some(
        (a) => a.kind === 'mark_line' && a.axis === 'y' && Number(a.value) === 0,
      )

      if (!isLorenzChart && !hasExplicitX0 && Number.isFinite(minX) && minX <= 0 && maxX >= 0) {
        crosshairLines.push({
          xAxis: 0,
          lineStyle: { color: '#64748b', width: 1.2, type: 'dashed' },
          label: { show: false },
        })
      }
      if (!isLorenzChart && !hasExplicitY0 && Number.isFinite(minY) && minY <= 0 && maxY >= 0) {
        crosshairLines.push({
          yAxis: 0,
          lineStyle: { color: '#64748b', width: 1.2, type: 'dashed' },
          label: { show: false },
        })
      }

      for (const ann of visibleAnnotations) {
        if (
          ann.kind === 'mark_line' &&
          typeof ann.value === 'number' &&
          Number.isFinite(ann.value)
        ) {
          const isX = ann.axis === 'x'
          crosshairLines.push({
            ...(isX ? { xAxis: ann.value } : { yAxis: ann.value }),
            name: ann.label || '',
            lineStyle: {
              color: '#475569',
              width: 1.2,
              type: ann.line_style || 'dashed',
            },
            label: {
              show: Boolean(ann.label),
              formatter: ann.label || '',
              fontFamily: 'IBM Plex Sans',
              fontSize: 10,
              color: '#475569',
              position: 'insideEndTop',
            },
          })
        }
      }

      if (crosshairLines.length > 0) {
        const target = builtScatterSeries[firstHostIdx] as
          | echarts.ScatterSeriesOption
          | echarts.LineSeriesOption
        target.markLine = {
          silent: true,
          symbol: ['none', 'none'],
          data: crosshairLines as NonNullable<echarts.MarkLineComponentOption['data']>,
        }
      }
    }

    const yAxisName = formatAxisNameLabel(unitTrimmed, 34)
    const xAxisName = formatAxisNameLabel(xUnitTrimmed, 40)

    return {
      color: [...CHART_PALETTE],
      grid: {
        left: 14,
        right: 24,
        top: showScatterLegend ? (yAxisName ? 46 : 38) : yAxisName ? 30 : 22,
        bottom: xAxisName ? 32 : 18,
        containLabel: true,
      },
      legend: showScatterLegend
        ? {
            show: true,
            data: scatterSeriesList.map((s) => s.name),
            type: 'scroll',
            top: 6,
            left: 8,
            right: 8,
            icon: 'circle',
            itemWidth: 10,
            itemHeight: 10,
            textStyle: { ...font, color: '#4a4a48', width: 180, overflow: 'truncate' },
          }
        : { show: false },
      tooltip: {
        trigger: 'item',
        confine: true,
        backgroundColor: '#fff',
        borderColor: '#d9d9d6',
        textStyle: { ...font, color: '#1c1c1c', fontSize: 12 },
        formatter: (rawParam: unknown) => {
          const item = rawParam as {
            seriesName?: string
            marker?: string
            value?: unknown
            dataIndex?: number
          }
          const sName = item.seriesName ?? ''
          if (!sName || sName.startsWith('__traj')) return ''
          const tuple = Array.isArray(item.value) ? item.value : []
          const xv = typeof tuple[0] === 'number' ? tuple[0] : NaN
          const yv = typeof tuple[1] === 'number' ? tuple[1] : NaN
          const period = typeof tuple[2] === 'string' ? tuple[2] : ''
          const role = typeof tuple[3] === 'string' ? tuple[3] : ''
          const roleTag =
            role === 'latest' ? ' (Latest)' : role === 'start' ? ' (Start)' : ''

          if (isLorenzChart) {
            const isRu = /[А-Яа-яЁё]/.test(`${chart.title || ''} ${chart.subtitle || ''}`)
            const fmtPop = (v: number): string =>
              Math.abs(v - Math.round(v)) < 0.05 ? `${Math.round(v)}` : v.toFixed(1)
            const topPop = Math.max(0, 100 - xv)
            const topInc = Math.max(0, 100 - yv)
            const botText =
              Number.isFinite(xv) && Number.isFinite(yv)
                ? isRu
                  ? `Нижние ${fmtPop(xv)}% населения → ${yv.toFixed(1)}% дохода`
                  : `Bottom ${fmtPop(xv)}% of population → ${yv.toFixed(1)}% of income`
                : '—'
            const topText =
              Number.isFinite(xv) && Number.isFinite(yv)
                ? isRu
                  ? `Верхние ${fmtPop(topPop)}% населения → ${topInc.toFixed(1)}% дохода`
                  : `Top ${fmtPop(topPop)}% → ${topInc.toFixed(1)}% of income`
                : '—'
            return (
              `<div style="font-weight:600;margin-bottom:4px;color:#1c1c1c;font-family:'IBM Plex Mono',monospace">${escapeHtml(period)}</div>` +
              `<div style="font-size:11px;color:#4a4a48;margin-bottom:4px">${item.marker ?? ''}${escapeHtml(sName)}</div>` +
              `<div style="font-family:'IBM Plex Mono',monospace;font-size:11.5px;font-weight:500;color:#1c1c1c;line-height:1.45">${escapeHtml(botText)}</div>` +
              `<div style="font-family:'IBM Plex Mono',monospace;font-size:11px;color:#6b6b68;line-height:1.45;margin-top:2px;padding-top:3px;border-top:1px solid #efefed">${escapeHtml(topText)}</div>`
            )
          }

          const xText = Number.isFinite(xv) ? formatAxisValueWithUnit(xv, xUnitTrimmed) : '—'
          const yText = Number.isFinite(yv) ? formatAxisValueWithUnit(yv, unitTrimmed) : '—'
          const ptsForSeries = scatterPtsBySeriesName.get(sName) ?? []
          const ptIdx =
            typeof item.dataIndex === 'number' && item.dataIndex >= 0
              ? item.dataIndex
              : ptsForSeries.findIndex((p) => p.period === period)
          const smartScatterHtml = buildSmartScatterInsightHtml(
            chart,
            ptsForSeries,
            ptIdx,
            xv,
            yv,
          )

          return (
            `<div style="font-weight:600;margin-bottom:4px;color:#1c1c1c;font-family:'IBM Plex Mono',monospace">${escapeHtml(period)}${escapeHtml(roleTag)}</div>` +
            `<div style="font-size:11px;color:#4a4a48;margin-bottom:4px">${item.marker ?? ''}${escapeHtml(sName)}</div>` +
            `<div style="display:flex;justify-content:space-between;gap:14px;line-height:1.45">` +
            `<span style="color:#6b6b68">X${xUnitTrimmed ? ` (${escapeHtml(xUnitTrimmed)})` : ''}</span>` +
            `<span style="font-family:'IBM Plex Mono',monospace;font-weight:500">${escapeHtml(xText)}</span>` +
            `</div>` +
            `<div style="display:flex;justify-content:space-between;gap:14px;line-height:1.45">` +
            `<span style="color:#6b6b68">Y${unitTrimmed ? ` (${escapeHtml(unitTrimmed)})` : ''}</span>` +
            `<span style="font-family:'IBM Plex Mono',monospace;font-weight:500">${escapeHtml(yText)}</span>` +
            `</div>` +
            smartScatterHtml
          )
        },
      },
      xAxis: {
        type: 'value',
        ...(isLorenzChart ? { min: 0, max: 100 } : { scale: true }),
        name: xAxisName || undefined,
        nameLocation: 'middle',
        nameGap: 25,
        nameTextStyle: {
          fontFamily: 'IBM Plex Mono',
          fontSize: 10.5,
          fontWeight: 500,
          color: '#6b6b68',
        },
        axisLine: { lineStyle: { color: '#d9d9d6' } },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: '#efefed', type: 'dashed' } },
        axisLabel: {
          ...font,
          formatter: (val: number) => formatAxisTickWithUnit(val, xUnitTrimmed),
        },
      },
      yAxis: [
        {
          type: 'value',
          ...(isLorenzChart ? { min: 0, max: 100 } : { scale: true }),
          name: yAxisName || undefined,
          nameLocation: 'end',
          nameGap: 7,
          nameTextStyle: {
            fontFamily: 'IBM Plex Mono',
            fontSize: 10.5,
            fontWeight: 500,
            color: '#6b6b68',
            align: 'left',
            padding: [0, 0, 0, 2],
          },
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: { lineStyle: { color: '#efefed', type: 'dashed' } },
          axisLabel: {
            ...font,
            formatter: (val: number) => formatAxisTickWithUnit(val, unitTrimmed),
          },
        },
      ],
      series: builtScatterSeries,
    }
  }

  // =========================================================================
  // ARCHETYPES B/C/D: Continuous `xAxis: { type: 'time' }` for Calendar ISO
  // Periods & `type: 'category'` for Discrete / IRF (`h=0..12`) / Waterfall
  // =========================================================================
  const isWaterfallChart = isWaterfallChartPayload(chart)
  const hasExplicitWaterfallRoles = visibleSeries.some((s) => Boolean(s.waterfall_role))
  const waterfallInputSeries = isWaterfallChart
    ? hasExplicitWaterfallRoles
      ? visibleSeries.filter((s) => Boolean(s.waterfall_role))
      : visibleSeries.filter(isPrimarySeries)
    : []
  const waterfallPlan =
    isWaterfallChart && waterfallInputSeries.length > 0
      ? computeWaterfallBridgeSteps(chart.categories, waterfallInputSeries)
      : null
  const effectiveCategories = waterfallPlan ? waterfallPlan.categories : chart.categories

  const timeMapping = buildContinuousTimeAxisMapping(effectiveCategories)
  const useTimeAxis = !isWaterfallChart && timeMapping.enabled
  const xCoords: number[] = useTimeAxis
    ? timeMapping.timestamps
    : effectiveCategories.map((_, i) => i)

  const hasBar =
    Boolean(waterfallPlan) ||
    (chart.chart_type === 'bar' && visibleSeries.some((s) => !s.type || s.type === 'bar')) ||
    visibleSeries.some(
      (s) =>
        s.type === 'bar' &&
        s.role !== 'band_upper' &&
        s.role !== 'band_lower' &&
        !isFanRole(s.role),
    )
  const secondaryUnitTrimmed = resolveRightAxisUnit(chart, activeLayerIds)
  const zoomable = !isWaterfallChart && isZoomable(chart)

  const hasRightAxis =
    visibleSeries.some((s) => s.y_axis_index === 1) ||
    visibleAnnotations.some((a) => a.y_axis_index === 1)

  const waterfallConsumedSet = new Set<ChartSeries>(waterfallPlan ? waterfallInputSeries : [])
  const nonBandSeries = visibleSeries.filter(
    (s) =>
      s.role !== 'band_lower' &&
      s.role !== 'band_upper' &&
      !isFanRole(s.role) &&
      !waterfallConsumedSet.has(s),
  )

  // Detect Concentric Predictive Fan Quantile Pairs: (95%, 80%, 50%)
  const fanLevelsOrdered: readonly FanQuantileLevel[] = [95, 80, 50]
  const fanQuantilePairs: FanTooltipQuantilePair[] = []
  for (const lvl of fanLevelsOrdered) {
    const lowerRole = `fan_${lvl}_lower` as ChartSeriesRole
    const upperRole = `fan_${lvl}_upper` as ChartSeriesRole
    const loSeries = visibleSeries.find((s) => s.role === lowerRole)
    const hiSeries = visibleSeries.find((s) => s.role === upperRole)
    if (loSeries && hiSeries) {
      fanQuantilePairs.push({ level: lvl, lower: loSeries, upper: hiSeries })
    }
  }
  const hasFanBands = fanQuantilePairs.length > 0
  const isDarkTheme = opts.themeMode === 'dark'
  const fanLegendNames = [...fanQuantilePairs]
    .sort((a, b) => a.level - b.level)
    .map((p) => resolveFanBandStyle(p.level, isDarkTheme).label)
  const fanLegendNameSet = new Set<string>(fanLegendNames)
  for (const fanName of fanLegendNames) {
    if (!legendData.includes(fanName)) {
      legendData.push(fanName)
    }
  }
  const showCartesianLegend = !waterfallPlan && (isMultiSeries || hasFanBands)

  const hasStackedBars = nonBandSeries.some(
    (s) => (s.type || chart.chart_type) === 'bar' && Boolean(s.stack_group),
  )

  const unstackedPrimaryBars = nonBandSeries.filter(
    (s) => isPrimarySeries(s) && (s.type || chart.chart_type) === 'bar' && !s.stack_group,
  )
  const otherPrimaryNonBars = nonBandSeries.filter(
    (s) => isPrimarySeries(s) && (s.type || chart.chart_type) !== 'bar',
  )
  const isSingleUnstackedPrimaryBar =
    unstackedPrimaryBars.length === 1 && otherPrimaryNonBars.length === 0

  const primaryAxis0Lines = nonBandSeries.filter(
    (s) =>
      isPrimarySeries(s) &&
      s.y_axis_index !== 1 &&
      ((s.type || chart.chart_type) === 'line' || (s.type || chart.chart_type) === 'area'),
  )

  const showDirectEndLabels =
    !hasRightAxis &&
    !hasBar &&
    primaryAxis0Lines.length >= 2 &&
    primaryAxis0Lines.length <= 4

  const spreadFillEnabled =
    Boolean(opts.spreadFill) &&
    !hasStackedBars &&
    !hasBar &&
    primaryAxis0Lines.length === 2

  const hasAxisName = Boolean(unitTrimmed || (hasRightAxis && secondaryUnitTrimmed))
  const topPadding =
    showCartesianLegend || zoomable ? (hasAxisName ? 46 : 38) : hasAxisName ? 28 : 18
  const bottomPadding = 12
  const rightPadding = showDirectEndLabels
    ? isLightbox
      ? 104
      : 82
    : hasRightAxis
      ? 14
      : 16

  interface BandGroup {
    key: string
    layerId: string | null
    label: string
    yAxisIndex: number
    lower?: ChartSeries
    upper?: ChartSeries
  }
  const bandGroupsMap = new Map<string, BandGroup>()
  const layerMetaMap = new Map<string, ChartLayerMeta>()
  for (const lm of chart.available_layers ?? []) {
    layerMetaMap.set(lm.layer_id, lm)
  }

  for (const s of visibleSeries) {
    if (s.role === 'band_lower' || s.role === 'band_upper') {
      const bandKey = s.stack_band || s.layer_id || '__default_band__'
      const existing = bandGroupsMap.get(bandKey)
      const meta = s.layer_id ? layerMetaMap.get(s.layer_id) : undefined
      const group: BandGroup = existing ?? {
        key: bandKey,
        layerId: s.layer_id ?? null,
        label: meta?.label || bandKey.replace(/_/g, ' '),
        yAxisIndex: s.y_axis_index === 1 ? 1 : 0,
      }
      if (s.role === 'band_lower') group.lower = s
      if (s.role === 'band_upper') group.upper = s
      bandGroupsMap.set(bandKey, group)
    }
  }

  const completeBandGroups = Array.from(bandGroupsMap.values()).filter(
    (g): g is BandGroup & { lower: ChartSeries; upper: ChartSeries } =>
      Boolean(g.lower && g.upper),
  )

  const builtSeries: echarts.SeriesOption[] = []
  const seriesYAxisByName = new Map<string, number>()

  // 1. Negative-safe dispersion / IRF confidence bands via ECharts 6 registered custom series
  const bandSwatchByKey = new Map<string, string>()
  completeBandGroups.forEach((band, bandIdx) => {
    const bandColors = resolveBandStyle(band.layerId, band.key, bandIdx)
    bandSwatchByKey.set(band.key, bandColors.swatch)
    builtSeries.push(
      buildBandRibbonCustomSeries({
        key: band.key,
        yAxisIndex: band.yAxisIndex,
        xCoords,
        lower: band.lower.data,
        upper: band.upper.data,
        fill: bandColors.fill,
      }),
    )
  })

  // 1a. Concentric Predictive Fan Bands (95% -> 80% -> 50% outer-to-inner, z: 2, 3, 4)
  for (const fanPair of fanQuantilePairs) {
    const fanStyle = resolveFanBandStyle(fanPair.level, isDarkTheme)
    seriesYAxisByName.set(fanStyle.label, 0)
    builtSeries.push(
      buildBandRibbonCustomSeries({
        key: `fan_${fanPair.level}`,
        name: fanStyle.label,
        yAxisIndex: 0,
        xCoords,
        lower: fanPair.lower.data,
        upper: fanPair.upper.data,
        fill: fanStyle.fill,
        swatch: fanStyle.swatch,
        z: fanStyle.z,
        fanLevel: fanPair.level,
      }),
    )
  }

  // 1b. Conditional 2-Line Spread Shading via ECharts 6 registered custom series
  const spreadSeriesA = spreadFillEnabled ? primaryAxis0Lines[0] : undefined
  const spreadSeriesB = spreadFillEnabled ? primaryAxis0Lines[1] : undefined
  const spreadPalette = resolveSpreadPolarityPalette(chart.spread_polarity)

  if (spreadSeriesA && spreadSeriesB) {
    builtSeries.push(
      buildDifferenceRibbonCustomSeries({
        yAxisIndex: 0,
        xCoords,
        seriesA: spreadSeriesA.data,
        seriesB: spreadSeriesB.data,
        spreadPolarity: chart.spread_polarity,
      }),
    )
  }

  // 1c. Dual-Model Ensemble Trend & Background Regimes (Robust LOWESS + Rolling Theil-Sen)
  const ensembleTrend: EnsembleTrendRegimeResult | null =
    opts.trendRegime && !waterfallPlan ? computeEnsembleTrendRegimes(chart, xCoords) : null

  if (ensembleTrend && ensembleTrend.spans.length > 0) {
    builtSeries.push(
      buildTrendRegimeCustomSeries({
        xCoords,
        spans: ensembleTrend.spans,
        polarity: ensembleTrend.polarity,
        isDark: isDarkTheme,
      }),
    )
  }

  // 2. Build primary & overlay line/bar/area/waterfall series
  let overlayColorCounter = 0
  let stackedBarColorCounter = 0
  let netOverlayLineCounter = 0

  const hostIndexByAxis = new Map<number, number>()
  let minAxis0Primary = Infinity
  let maxAxis0Primary = -Infinity

  const WATERFALL_SERIES_NAME = '__waterfall_bridge__'
  const waterfallStepByIndex = new Map<number, WaterfallBridgeStep>()
  if (waterfallPlan && waterfallPlan.steps.length > 0) {
    for (const st of waterfallPlan.steps) {
      waterfallStepByIndex.set(st.index, st)
      if (st.valid) {
        if (st.y0 < minAxis0Primary) minAxis0Primary = st.y0
        if (st.y1 < minAxis0Primary) minAxis0Primary = st.y1
        if (st.y0 > maxAxis0Primary) maxAxis0Primary = st.y0
        if (st.y1 > maxAxis0Primary) maxAxis0Primary = st.y1
      }
    }
    seriesYAxisByName.set(WATERFALL_SERIES_NAME, 0)
    hostIndexByAxis.set(0, builtSeries.length)
    builtSeries.push(
      buildWaterfallCustomSeries({
        name: WATERFALL_SERIES_NAME,
        steps: waterfallPlan.steps,
        spreadPolarity: chart.spread_polarity,
        isDark: isDarkTheme,
        isLightbox,
        compactSuffix: extractCompactTickSuffix(unitTrimmed),
      }),
    )
  }

  const mapSeriesScalarData = (arr: Array<number | null>) =>
    useTimeAxis
      ? timeMapping.timestamps.map((ts, i) => [ts, arr[i] ?? null])
      : arr

  if (ensembleTrend) {
    seriesYAxisByName.set('__lowess_trend__', 0)
    builtSeries.push({
      name: '__lowess_trend__',
      type: 'line',
      yAxisIndex: 0,
      data: mapSeriesScalarData(ensembleTrend.trendValues),
      showSymbol: false,
      smooth: false,
      silent: true,
      z: 7,
      lineStyle: {
        color: '#1c1c1c',
        width: isLightbox ? 1.85 : 1.55,
        type: [5, 4],
        opacity: 0.76,
      },
      itemStyle: {
        color: '#1c1c1c',
      },
    })
  }

  nonBandSeries.forEach((s) => {
    const effectiveType = s.type || chart.chart_type
    const yAxisIndex = s.y_axis_index === 1 ? 1 : 0
    seriesYAxisByName.set(s.name, yAxisIndex)

    if (isPrimarySeries(s) && yAxisIndex === 0) {
      for (const v of s.data) {
        if (typeof v === 'number' && Number.isFinite(v)) {
          if (v < minAxis0Primary) minAxis0Primary = v
          if (v > maxAxis0Primary) maxAxis0Primary = v
        }
      }
    }

    const isStackedBarSeries = effectiveType === 'bar' && Boolean(s.stack_group)
    const isOverlaidNetLine =
      hasStackedBars && effectiveType === 'line' && isPrimarySeries(s)

    let color: string
    if (isStackedBarSeries) {
      color =
        STACKED_CONTRIB_PALETTE[stackedBarColorCounter % STACKED_CONTRIB_PALETTE.length] ??
        '#1f5aa6'
      stackedBarColorCounter += 1
    } else if (isOverlaidNetLine) {
      color =
        NET_OVERLAY_LINE_COLORS[netOverlayLineCounter % NET_OVERLAY_LINE_COLORS.length] ??
        '#1c1c1c'
      netOverlayLineCounter += 1
    } else if (isPrimarySeries(s)) {
      const pIdx = primaryIndexBySeries.get(s) ?? 0
      color = CHART_PALETTE[pIdx % CHART_PALETTE.length] ?? '#1f5aa6'
    } else if (s.role === 'baseline') {
      color = '#64748b'
    } else {
      color = resolveOverlaySeriesColor(s, overlayColorCounter)
      overlayColorCounter += 1
    }

    const seriesIdxInBuilt = builtSeries.length
    if (!hostIndexByAxis.has(yAxisIndex)) {
      hostIndexByAxis.set(yAxisIndex, seriesIdxInBuilt)
    }

    if (effectiveType === 'bar') {
      if (s.stack_group) {
        builtSeries.push({
          name: s.name,
          type: 'bar',
          stack: s.stack_group,
          yAxisIndex,
          z: 2,
          data: mapSeriesScalarData(s.data),
          itemStyle: {
            color,
            borderColor: 'rgba(255,255,255,0.75)',
            borderWidth: 1,
          },
          barMaxWidth: isLightbox ? 42 : 34,
        })
        return
      }

      if (isSingleUnstackedPrimaryBar && isPrimarySeries(s)) {
        const hasNegative = s.data.some((v) => typeof v === 'number' && v < 0)
        const posColor = hasNegative ? '#1f8a70' : '#1f5aa6'
        builtSeries.push({
          name: s.name,
          type: 'bar',
          yAxisIndex,
          z: 2,
          itemStyle: { color: posColor },
          data: s.data.map((v, i) => ({
            value: useTimeAxis ? [timeMapping.timestamps[i] ?? 0, v] : v,
            itemStyle: {
              color: v !== null && v < 0 ? '#c84b31' : posColor,
              borderRadius: 0,
            },
          })),
          barMaxWidth: isLightbox ? 44 : 36,
        })
        return
      }

      builtSeries.push({
        name: s.name,
        type: 'bar',
        yAxisIndex,
        z: 2,
        barGap: '16%',
        itemStyle: { color },
        data: s.data.map((v, i) => ({
          value: useTimeAxis ? [timeMapping.timestamps[i] ?? 0, v] : v,
          itemStyle: {
            color,
            borderColor: 'rgba(255,255,255,0.8)',
            borderWidth: 1,
            borderRadius: 0,
          },
        })),
        barMaxWidth: isLightbox ? 32 : 26,
      })
      return
    }

    const showPoints =
      isOverlaidNetLine
        ? effectiveCategories.length <= 48
        : isPrimarySeries(s) && effectiveCategories.length <= 24
    const isMutedComp = isMutedComponentRole(s.role)
    const lineType =
      s.line_style ??
      (s.role === 'baseline' || isMutedComp
        ? 'dashed'
        : isOverlaidNetLine && netOverlayLineCounter > 1
          ? 'dashed'
          : 'solid')
    const lineWidth = isOverlaidNetLine
      ? isLightbox
        ? 3.1
        : 2.75
      : s.role === 'baseline' || isMutedComp
        ? 1.25
        : isPrimarySeries(s)
          ? isLightbox
            ? 2.5
            : 2.2
          : 1.7

    let latestFiniteVal: number | null = null
    for (let i = s.data.length - 1; i >= 0; i -= 1) {
      const v = s.data[i]
      if (typeof v === 'number' && Number.isFinite(v)) {
        latestFiniteVal = v
        break
      }
    }

    const useEndLabel =
      showDirectEndLabels &&
      isPrimarySeries(s) &&
      yAxisIndex === 0 &&
      latestFiniteVal !== null

    const endLabelText =
      latestFiniteVal !== null
        ? `${shortSeriesTag(s.name)} ${formatAxisTickWithUnit(latestFiniteVal, unitTrimmed)}`
        : ''

    builtSeries.push({
      name: s.name,
      type: 'line',
      yAxisIndex,
      z: isOverlaidNetLine ? 6 : isPrimarySeries(s) ? (hasFanBands ? 6 : 3) : 2,
      data: mapSeriesScalarData(s.data),
      smooth: false,
      connectNulls: true,
      symbol: showPoints ? 'circle' : 'none',
      symbolSize: isOverlaidNetLine ? (isLightbox ? 7 : 6) : 5,
      lineStyle: {
        color,
        width: lineWidth,
        type: lineType,
        ...(isMutedComp ? { opacity: 0.45 } : {}),
      },
      itemStyle: isOverlaidNetLine
        ? { color, borderColor: '#ffffff', borderWidth: 1.5 }
        : { color },
      silent: s.role === 'baseline',
      tooltip: s.role === 'baseline' ? { show: false } : undefined,
      endLabel: useEndLabel
        ? {
            show: true,
            distance: 6,
            formatter: () => endLabelText,
            fontFamily: 'IBM Plex Mono',
            fontSize: isLightbox ? 11 : 10,
            fontWeight: 600,
            color,
          }
        : undefined,
      labelLayout: useEndLabel
        ? {
            moveOverlap: 'shiftY',
          }
        : undefined,
      areaStyle:
        effectiveType === 'area' && isPrimarySeries(s) && !spreadFillEnabled && !hasFanBands
          ? isMultiSeries
            ? { color, opacity: 0.16 }
            : {
                color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: hexToRgba(color, 0.22) },
                  { offset: 1, color: hexToRgba(color, 0.02) },
                ]),
              }
          : undefined,
    })
  })

  // 3. Crisp y = 0 Reference Baseline + Visible Annotations (timestamp-aware on type='time')
  const crossesZeroOnAxis0 =
    Number.isFinite(minAxis0Primary) &&
    Number.isFinite(maxAxis0Primary) &&
    ((minAxis0Primary < 0 && maxAxis0Primary > 0) || (hasBar && minAxis0Primary < 0) || Boolean(waterfallPlan))

  const hasExplicitZeroLine = visibleAnnotations.some(
    (a) =>
      a.kind === 'mark_line' &&
      a.axis === 'y' &&
      (a.y_axis_index ?? 0) === 0 &&
      Number(a.value) === 0,
  )

  const effectiveAnnotations: ChartAnnotation[] =
    crossesZeroOnAxis0 && !hasExplicitZeroLine
      ? [
          {
            kind: 'mark_line',
            axis: 'y',
            value: 0,
            label: '',
            y_axis_index: 0,
            line_style: 'solid',
          },
          ...visibleAnnotations,
        ]
      : visibleAnnotations

  const forecastSpan = resolveForecastBoundarySpan(effectiveCategories, chart.forecast_start)

  if ((effectiveAnnotations.length > 0 || forecastSpan !== null) && hostIndexByAxis.size > 0) {
    const fallbackHostIdx =
      hostIndexByAxis.get(0) ?? Array.from(hostIndexByAxis.values())[0]!

    type MarkLineItem = Record<string, unknown>
    type MarkAreaPair = [Record<string, unknown>, Record<string, unknown>]
    const markLinesByHost = new Map<number, MarkLineItem[]>()
    const markAreasByHost = new Map<number, MarkAreaPair[]>()

    if (forecastSpan !== null) {
      const fsHostIdx = hostIndexByAxis.get(0) ?? fallbackHostIdx
      const resolvedFsStart = resolveAnnotationXCoord(forecastSpan.startCategory, timeMapping)
      const resolvedFsEnd = resolveAnnotationXCoord(forecastSpan.endCategory, timeMapping)
      const fsPair: MarkAreaPair = [
        {
          xAxis: resolvedFsStart,
          name: '',
          itemStyle: {
            color: 'rgba(107, 107, 104, 0.045)',
          },
          label: { show: false },
        },
        { xAxis: resolvedFsEnd },
      ]
      const areaList = markAreasByHost.get(fsHostIdx) ?? []
      areaList.push(fsPair)
      markAreasByHost.set(fsHostIdx, areaList)

      if (forecastSpan.startIdx > 0) {
        const lineList = markLinesByHost.get(fsHostIdx) ?? []
        lineList.push({
          xAxis: resolvedFsStart,
          name: 'Forecast',
          lineStyle: {
            color: '#8c8c88',
            width: 1.1,
            type: 'dashed',
          },
          label: {
            show: true,
            formatter: 'Forecast',
            fontFamily: 'IBM Plex Mono',
            fontSize: 9.5,
            color: '#6b6b68',
            position: 'insideEndTop',
          },
        })
        markLinesByHost.set(fsHostIdx, lineList)
      }
    }

    for (const ann of effectiveAnnotations) {
      const targetAxis = ann.y_axis_index === 1 ? 1 : 0
      const hostIdx = hostIndexByAxis.get(targetAxis) ?? fallbackHostIdx

      if (ann.kind === 'mark_line' && ann.value !== null && ann.value !== undefined) {
        const isX = ann.axis === 'x'
        const resolvedVal = isX ? resolveAnnotationXCoord(ann.value, timeMapping) : ann.value
        const isZeroBaseline = !isX && Number(ann.value) === 0 && !ann.label
        const item: MarkLineItem = {
          ...(isX ? { xAxis: resolvedVal } : { yAxis: resolvedVal }),
          name: ann.label || '',
          lineStyle: {
            color: isX ? '#c84b31' : isZeroBaseline ? '#334155' : '#475569',
            width: isZeroBaseline ? 1.15 : 1.2,
            type: ann.line_style || 'dashed',
          },
          label: {
            show: Boolean(ann.label),
            formatter: ann.label || '',
            fontFamily: 'IBM Plex Sans',
            fontSize: 10,
            color: isX ? '#9a3412' : '#475569',
            position: 'insideEndTop',
          },
        }
        const list = markLinesByHost.get(hostIdx) ?? []
        list.push(item)
        markLinesByHost.set(hostIdx, list)
      } else if (
        ann.kind === 'mark_area' &&
        ann.start !== null &&
        ann.start !== undefined &&
        ann.end !== null &&
        ann.end !== undefined
      ) {
        const isX = ann.axis === 'x'
        const resolvedStart = isX ? resolveAnnotationXCoord(ann.start, timeMapping) : ann.start
        const resolvedEnd = isX ? resolveAnnotationXCoord(ann.end, timeMapping) : ann.end
        const pair: MarkAreaPair = [
          {
            ...(isX ? { xAxis: resolvedStart } : { yAxis: resolvedStart }),
            name: ann.label || '',
            itemStyle: {
              color: isX ? 'rgba(200, 75, 49, 0.09)' : 'rgba(31, 90, 166, 0.07)',
            },
            label: {
              show: Boolean(ann.label),
              fontFamily: 'IBM Plex Sans',
              fontSize: 10,
              color: '#6b6b68',
              position: 'insideTopLeft',
            },
          },
          isX ? { xAxis: resolvedEnd } : { yAxis: resolvedEnd },
        ]
        const list = markAreasByHost.get(hostIdx) ?? []
        list.push(pair)
        markAreasByHost.set(hostIdx, list)
      }
    }

    for (const [hostIdx, data] of markLinesByHost.entries()) {
      const target = builtSeries[hostIdx] as
        | echarts.LineSeriesOption
        | echarts.BarSeriesOption
        | echarts.CustomSeriesOption
        | undefined
      if (target) {
        target.markLine = {
          silent: true,
          symbol: ['none', 'none'],
          data: data as NonNullable<echarts.MarkLineComponentOption['data']>,
        }
      }
    }
    for (const [hostIdx, data] of markAreasByHost.entries()) {
      const target = builtSeries[hostIdx] as
        | echarts.LineSeriesOption
        | echarts.BarSeriesOption
        | echarts.CustomSeriesOption
        | undefined
      if (target) {
        target.markArea = {
          silent: true,
          data: data as NonNullable<echarts.MarkAreaComponentOption['data']>,
        }
      }
    }
  }

  // 4. Dynamic yAxis[0] + optional yAxis[1] with smart bounds & dual-axis y=0 pixel alignment
  const collectAxisExtent = (axisIdx: 0 | 1) => {
    let minVal = Infinity
    let maxVal = -Infinity
    let axisHasBar = false
    const stackedByGroup = new Map<string, ChartSeries[]>()

    if (axisIdx === 0 && waterfallPlan && waterfallPlan.steps.length > 0) {
      axisHasBar = true
      minVal = 0
      maxVal = 0
      for (const st of waterfallPlan.steps) {
        if (!st.valid) continue
        if (st.y0 < minVal) minVal = st.y0
        if (st.y1 < minVal) minVal = st.y1
        if (st.y0 > maxVal) maxVal = st.y0
        if (st.y1 > maxVal) maxVal = st.y1
      }
      const wfSpan = Math.max(Math.abs(maxVal - minVal), Math.abs(maxVal), 1)
      if (maxVal > 0) maxVal += wfSpan * 0.08
      if (minVal < 0) minVal -= wfSpan * 0.08
    }

    for (const s of visibleSeries) {
      if (waterfallConsumedSet.has(s)) continue
      const sAxis = s.y_axis_index === 1 ? 1 : 0
      if (sAxis !== axisIdx) continue
      const effType = s.type || chart.chart_type
      const isBar =
        effType === 'bar' &&
        s.role !== 'band_lower' &&
        s.role !== 'band_upper' &&
        !isFanRole(s.role)
      if (isBar) {
        axisHasBar = true
        if (0 < minVal) minVal = 0
        if (0 > maxVal) maxVal = 0
        if (s.stack_group) {
          const list = stackedByGroup.get(s.stack_group) ?? []
          list.push(s)
          stackedByGroup.set(s.stack_group, list)
          continue
        }
      }
      for (const v of s.data) {
        if (typeof v === 'number' && Number.isFinite(v)) {
          if (v < minVal) minVal = v
          if (v > maxVal) maxVal = v
        }
      }
    }

    for (const groupSeries of stackedByGroup.values()) {
      for (let i = 0; i < effectiveCategories.length; i += 1) {
        let posSum = 0
        let negSum = 0
        for (const s of groupSeries) {
          const v = s.data[i]
          if (typeof v === 'number' && Number.isFinite(v)) {
            if (v >= 0) posSum += v
            else negSum += v
          }
        }
        if (posSum > maxVal) maxVal = posSum
        if (negSum < minVal) minVal = negSum
      }
    }

    if (axisIdx === 0 && ensembleTrend) {
      for (const tv of ensembleTrend.trendValues) {
        if (typeof tv === 'number' && Number.isFinite(tv)) {
          if (tv < minVal) minVal = tv
          if (tv > maxVal) maxVal = tv
        }
      }
    }

    return { min: minVal, max: maxVal, hasBar: axisHasBar }
  }

  const explicitY0RefValues = effectiveAnnotations
    .filter(
      (a) =>
        a.kind === 'mark_line' &&
        a.axis === 'y' &&
        (a.y_axis_index ?? 0) === 0 &&
        a.value !== null &&
        a.value !== undefined &&
        Number.isFinite(Number(a.value)),
    )
    .map((a) => Number(a.value))

  const explicitY1RefValues = effectiveAnnotations
    .filter(
      (a) =>
        a.kind === 'mark_line' &&
        a.axis === 'y' &&
        a.y_axis_index === 1 &&
        a.value !== null &&
        a.value !== undefined &&
        Number.isFinite(Number(a.value)),
    )
    .map((a) => Number(a.value))

  const ext0 = collectAxisExtent(0)
  const ext1 = hasRightAxis ? collectAxisExtent(1) : { min: Infinity, max: -Infinity, hasBar: false }
  const isCompositional100Stack =
    hasStackedBars &&
    ext0.min >= 0 &&
    Math.abs(ext0.max - 100) < 0.25 &&
    unitTrimmed.includes('%')
  const smartBounds0 = isCompositional100Stack
    ? { min: 0, max: 100 }
    : computeSmartYAxisBounds(
        ext0.min,
        ext0.max,
        ext0.hasBar ? [...explicitY0RefValues, 0] : explicitY0RefValues,
      )
  const smartBounds1 = hasRightAxis
    ? computeSmartYAxisBounds(
        ext1.min,
        ext1.max,
        ext1.hasBar ? [...explicitY1RefValues, 0] : explicitY1RefValues,
      )
    : null

  const yOverride =
    opts.yAxisDomainOverride &&
    Number.isFinite(opts.yAxisDomainOverride.min) &&
    Number.isFinite(opts.yAxisDomainOverride.max) &&
    opts.yAxisDomainOverride.max > opts.yAxisDomainOverride.min
      ? opts.yAxisDomainOverride
      : null

  const dualZeroAligned =
    !yOverride &&
    hasRightAxis &&
    smartBounds0 !== null &&
    smartBounds1 !== null &&
    smartBounds0.min < 0 &&
    smartBounds0.max > 0 &&
    smartBounds1.min < 0 &&
    smartBounds1.max > 0
      ? alignDualZeroCrossingBounds(smartBounds0, smartBounds1)
      : null

  const leftAxisName = formatAxisNameLabel(unitTrimmed, hasRightAxis ? 26 : 34)
  const rightAxisName = hasRightAxis ? formatAxisNameLabel(secondaryUnitTrimmed, 26) : ''

  const yAxes: echarts.YAXisComponentOption[] = [
    {
      type: 'value',
      name: leftAxisName || undefined,
      nameLocation: 'end',
      nameGap: 7,
      nameTextStyle: {
        fontFamily: 'IBM Plex Mono',
        fontSize: 10.5,
        fontWeight: 500,
        color: '#6b6b68',
        align: 'left',
        padding: [0, 0, 0, 2],
      },
      ...(yOverride
        ? {
            min: yOverride.min,
            max: yOverride.max,
          }
        : dualZeroAligned
          ? {
              min: dualZeroAligned.left.min,
              max: dualZeroAligned.left.max,
              interval: dualZeroAligned.left.step,
            }
          : {
              scale: !ext0.hasBar,
              min: (extent: { min: number; max: number }) =>
                computeSmartYAxisBounds(
                  ext0.hasBar ? Math.min(0, extent.min) : extent.min,
                  ext0.hasBar ? Math.max(0, extent.max) : extent.max,
                  explicitY0RefValues,
                )?.min ?? extent.min,
              max: (extent: { min: number; max: number }) =>
                computeSmartYAxisBounds(
                  ext0.hasBar ? Math.min(0, extent.min) : extent.min,
                  ext0.hasBar ? Math.max(0, extent.max) : extent.max,
                  explicitY0RefValues,
                )?.max ?? extent.max,
            }),
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: '#efefed' } },
      axisLabel: {
        ...font,
        formatter: (val: number) => formatAxisTickWithUnit(val, unitTrimmed),
      },
    },
  ]

  if (hasRightAxis) {
    yAxes.push({
      type: 'value',
      position: 'right',
      name: rightAxisName || undefined,
      nameLocation: 'end',
      nameGap: 7,
      nameTextStyle: {
        fontFamily: 'IBM Plex Mono',
        fontSize: 10.5,
        fontWeight: 500,
        color: '#6b6b68',
        align: 'right',
        padding: [0, 2, 0, 0],
      },
      ...(dualZeroAligned
        ? {
            min: dualZeroAligned.right.min,
            max: dualZeroAligned.right.max,
            interval: dualZeroAligned.right.step,
          }
        : {
            scale: !ext1.hasBar,
            min: (extent: { min: number; max: number }) =>
              computeSmartYAxisBounds(
                ext1.hasBar ? Math.min(0, extent.min) : extent.min,
                ext1.hasBar ? Math.max(0, extent.max) : extent.max,
                explicitY1RefValues,
              )?.min ?? extent.min,
            max: (extent: { min: number; max: number }) =>
              computeSmartYAxisBounds(
                ext1.hasBar ? Math.min(0, extent.min) : extent.min,
                ext1.hasBar ? Math.max(0, extent.max) : extent.max,
                explicitY1RefValues,
              )?.max ?? extent.max,
          }),
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: {
        ...font,
        color: '#6b6b68',
        formatter: (val: number) => formatAxisTickWithUnit(val, secondaryUnitTrimmed),
      },
    })
  }

  const xAxisOption: echarts.XAXisComponentOption = useTimeAxis
    ? {
        type: 'time',
        boundaryGap: hasBar ? ['5%', '5%'] : undefined,
        axisLine: { lineStyle: { color: '#d9d9d6' } },
        axisTick: { show: false },
        axisLabel: {
          ...font,
          fontFamily: 'IBM Plex Mono',
          hideOverlap: true,
          formatter: (val: number) =>
            formatTimeAxisTick(val, timeMapping.frequency, timeMapping.spanYears),
        },
        splitLine: { show: false },
      }
    : {
        type: 'category',
        data: effectiveCategories,
        boundaryGap: hasBar,
        axisLine: { lineStyle: { color: '#d9d9d6' } },
        axisTick: { show: false },
        axisLabel: { ...font, hideOverlap: true, width: 108, overflow: 'truncate' },
        splitLine: { show: false },
      }

  const formatSeriesAxisLabel = (name: string): string => {
    if (
      !hasRightAxis ||
      fanLegendNameSet.has(name) ||
      /\([LR]\)\s*$/i.test(name) ||
      /^\[[LR]\]\s/i.test(name)
    ) {
      return name
    }
    const axisSide = (seriesYAxisByName.get(name) ?? 0) === 1 ? 'R' : 'L'
    return `[${axisSide}] ${name}`
  }

  return {
    color: [...CHART_PALETTE],
    grid: {
      left: 12,
      right: rightPadding,
      top: topPadding,
      bottom: bottomPadding,
      containLabel: true,
    },
    legend: showCartesianLegend
      ? {
          show: true,
          data: legendData,
          type: 'scroll',
          top: 6,
          left: 8,
          right: zoomable ? 72 : 8,
          icon: 'rect',
          itemWidth: 12,
          itemHeight: 8,
          formatter: hasRightAxis ? (name: string) => formatSeriesAxisLabel(name) : undefined,
          textStyle: {
            ...font,
            color: '#4a4a48',
            width: isLightbox ? 280 : 215,
            overflow: 'truncate',
          },
          tooltip: { show: true },
          pageIconSize: 10,
          pageIconColor: '#4a4a48',
          pageIconInactiveColor: '#d9d9d6',
          pageTextStyle: font,
        }
      : { show: false },
    toolbox: zoomable
      ? ({
          right: 10,
          top: 6,
          itemSize: 14,
          itemGap: 10,
          iconStyle: { borderColor: '#8c8c88' },
          emphasis: {
            iconStyle: {
              borderColor: '#1c1c1c',
              textPosition: 'bottom',
              textAlign: 'right',
              textFill: '#4a4a48',
            },
          },
          feature: {
            dataZoom: {
              yAxisIndex: 'none',
              title: { zoom: 'Select area to zoom', back: 'Undo zoom' },
            },
            restore: { title: 'Reset zoom' },
          },
        } as echarts.ToolboxComponentOption)
      : undefined,
    dataZoom: zoomable
      ? [
          {
            type: 'inside',
            xAxisIndex: 0,
            zoomOnMouseWheel: 'ctrl',
            moveOnMouseWheel: false,
            moveOnMouseMove: finePointer,
            preventDefaultMouseMove: finePointer,
          },
        ]
      : [],
    tooltip: {
      trigger: 'axis',
      confine: true,
      axisPointer: {
        type: waterfallPlan ? 'shadow' : 'line',
        lineStyle: {
          color: '#8c8c88',
          width: 1,
          type: 'dashed',
        },
      },
      backgroundColor: '#fff',
      borderColor: '#d9d9d6',
      textStyle: { ...font, color: '#1c1c1c', fontSize: 12 },
      formatter: (rawParams: unknown) => {
        const items = Array.isArray(rawParams) ? rawParams : [rawParams]
        if (items.length === 0) return ''
        const first = items[0] as {
          axisValue?: unknown
          axisValueLabel?: string
          name?: string
          dataIndex?: number
          value?: unknown
        }

        let dataIdx = typeof first.dataIndex === 'number' ? first.dataIndex : -1
        let headerRaw = String(first.axisValueLabel ?? first.name ?? '')

        if (useTimeAxis) {
          const ts = unwrapTooltipXTimestamp(first.value, first.axisValue)
          if (ts !== null) {
            headerRaw = formatTooltipTimestamp(ts, timeMapping, effectiveCategories)
            const resolvedIdx = resolveNearestTimeIndex(ts, timeMapping)
            if (resolvedIdx >= 0) {
              dataIdx = resolvedIdx
            }
          }
        } else if (dataIdx < 0 && headerRaw) {
          dataIdx = effectiveCategories.indexOf(headerRaw)
        }

        if (waterfallPlan && dataIdx >= 0) {
          const wfStep = waterfallStepByIndex.get(dataIdx)
          if (wfStep && wfStep.valid) {
            return buildWaterfallStepTooltipHtml(
              chart,
              wfStep,
              unitTrimmed,
              formatAxisValueWithUnit,
            )
          }
        }

        const header = escapeHtml(headerRaw)
        const forecastBadgeHtml = formatForecastHeaderTag(chart, dataIdx)
        const seriesObjByName = new Map<string, ChartSeries>()
        for (const s of nonBandSeries) {
          seriesObjByName.set(s.name, s)
        }
        const lines: string[] = [
          `<div style="font-weight:600;margin-bottom:4px;color:#1c1c1c;font-family:'IBM Plex Mono',monospace">${header}${forecastBadgeHtml}</div>`,
        ]

        for (const rawItem of items) {
          const item = rawItem as {
            seriesName?: string
            marker?: string
            value?: unknown
          }
          const sName = item.seriesName ?? ''
          if (
            !sName ||
            sName.startsWith('__band__') ||
            sName === '__spread_fill__' ||
            sName === '__trend_regime_bg__' ||
            sName === '__lowess_trend__' ||
            sName === WATERFALL_SERIES_NAME ||
            fanLegendNameSet.has(sName)
          ) {
            continue
          }

          const yVal = unwrapTooltipYValue(item.value, useTimeAxis)
          const yAxisIdx = seriesYAxisByName.get(sName) ?? 0
          const rowUnit = yAxisIdx === 1 ? secondaryUnitTrimmed : unitTrimmed
          const formatted =
            yVal !== null ? formatAxisValueWithUnit(yVal, rowUnit) : '—'
          const displaySeriesName = formatSeriesAxisLabel(sName)
          const sObj = seriesObjByName.get(sName)
          const deltaHtml =
            sObj && isPrimarySeries(sObj)
              ? formatSeriesPrevStepDeltaHtml(
                  sObj,
                  dataIdx,
                  extractCompactTickSuffix(rowUnit),
                )
              : ''

          lines.push(
            `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;line-height:1.45">` +
              `<span>${item.marker ?? ''}${escapeHtml(displaySeriesName)}</span>` +
              `<span style="font-family:'IBM Plex Mono',monospace;font-weight:500">${escapeHtml(formatted)}${deltaHtml}</span>` +
              `</div>`,
          )
        }

        if (dataIdx >= 0 && fanQuantilePairs.length > 0) {
          const fanSummaryHtml = buildFanConfidenceTooltipHtml(
            fanQuantilePairs,
            dataIdx,
            extractCompactTickSuffix(unitTrimmed),
          )
          if (fanSummaryHtml) {
            lines.push(fanSummaryHtml)
          }
        }

        if (dataIdx >= 0 && ensembleTrend) {
          const pt = ensembleTrend.points[dataIdx]
          if (pt && pt.trendValue !== null) {
            const ru = getActiveLanguage() === 'ru'
            const voteArrow = (v: SlopeVote) => (v > 0 ? '↑' : v < 0 ? '↓' : '→')
            const slopeVal = pt.lowessSlopePerYear ?? 0
            const absSlope = Math.abs(slopeVal)
            const compactUnit = extractCompactTickSuffix(unitTrimmed)
            let formattedMag: string
            if (absSlope < 1e-6) {
              formattedMag = '0'
            } else if (absSlope < 0.01) {
              formattedMag = absSlope.toFixed(4).replace(/0+$/, '').replace(/\.$/, '')
            } else if (absSlope < 0.1) {
              formattedMag = absSlope.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')
            } else {
              formattedMag = absSlope.toFixed(2).replace(/\.?0+$/, '')
            }
            const slopeSign = absSlope < 1e-6 ? '' : slopeVal > 0 ? '+' : '−'
            const slopeUnitSuffix = compactUnit
              ? compactUnit.startsWith(' ')
                ? compactUnit
                : `${compactUnit === '%' || compactUnit === 'pp' ? '' : ' '}${compactUnit}`
              : ''
            const slopeText = `${slopeSign}${formattedMag}${slopeUnitSuffix}/${ru ? 'год' : 'yr'}`
            const trendFormatted = formatAxisValueWithUnit(pt.trendValue, unitTrimmed)

            let regimeLabel: string
            let regimeHex: string
            let swatchHtml: string
            if (pt.regime === 'favorable') {
              regimeHex = ensembleTrend.polarity === 'neutral' ? '#1b4f94' : '#156551'
              swatchHtml = `<span style="display:inline-block;width:8px;height:8px;background:${regimeHex};margin-right:6px"></span>`
              regimeLabel =
                ensembleTrend.polarity === 'neutral'
                  ? ru
                    ? 'Рост подтверждён'
                    : 'Confirmed uptrend'
                  : ru
                    ? 'Улучшение'
                    : 'Improvement'
            } else if (pt.regime === 'adverse') {
              regimeHex = ensembleTrend.polarity === 'neutral' ? '#945412' : '#9e331c'
              swatchHtml = `<span style="display:inline-block;width:8px;height:8px;background:${regimeHex};margin-right:6px"></span>`
              regimeLabel =
                ensembleTrend.polarity === 'neutral'
                  ? ru
                    ? 'Снижение подтверждено'
                    : 'Confirmed downtrend'
                  : ru
                    ? 'Ухудшение'
                    : 'Deterioration'
            } else if (pt.regime === 'contested') {
              regimeHex = '#6b6b68'
              swatchHtml = `<span style="display:inline-block;width:8px;height:8px;border:1px solid #6b6b68;background:repeating-linear-gradient(-45deg,transparent,transparent 2px,#8c8c88 2px,#8c8c88 3px);margin-right:6px"></span>`
              regimeLabel = ru ? 'Сомнение / разворот' : 'Contested / turning'
            } else {
              regimeHex = '#6b6b68'
              swatchHtml = `<span style="display:inline-block;width:8px;height:2px;background:#8c8c88;vertical-align:middle;margin-right:6px"></span>`
              regimeLabel = ru ? 'Плато' : 'Plateau'
            }

            if (pt.censored) {
              regimeLabel += ru ? ' (сглаж.)' : ' (smoothed)'
            } else if (pt.interpolated) {
              regimeLabel += ru ? ' (интерп.)' : ' (interp.)'
            }

            const shortTarget =
              primaryAxis0Lines.length > 1
                ? ` (${escapeHtml(formatSeriesAxisLabel(ensembleTrend.targetSeriesName))})`
                : ''
            lines.push(
              `<div style="margin-top:3px;padding-top:3px;border-top:1px solid #efefed;display:flex;flex-direction:column;gap:1px">` +
                `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;line-height:1.4;color:#4a4a48">` +
                `<span>LOWESS${shortTarget}</span>` +
                `<span style="font-family:'IBM Plex Mono',monospace;font-weight:500">${escapeHtml(trendFormatted)} <span style="color:#6b6b68;font-size:11px">(${escapeHtml(slopeText)})</span></span>` +
                `</div>` +
                `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;line-height:1.4;color:${regimeHex}">` +
                `<span>${swatchHtml}${regimeLabel}${shortTarget}</span>` +
                `<span style="font-family:'IBM Plex Mono',monospace;font-size:11px">LOWESS ${voteArrow(pt.lowessVote)} / TS ${voteArrow(pt.theilSenVote)}</span>` +
                `</div>` +
                `</div>`,
            )
          }
        }

        if (dataIdx >= 0 && spreadSeriesA && spreadSeriesB) {
          const va = spreadSeriesA.data[dataIdx]
          const vb = spreadSeriesB.data[dataIdx]
          if (
            typeof va === 'number' &&
            Number.isFinite(va) &&
            typeof vb === 'number' &&
            Number.isFinite(vb)
          ) {
            const diff = va - vb
            const diffSign = diff > 0 ? '+' : ''
            const diffColor =
              diff >= 0 ? spreadPalette.positiveTextHex : spreadPalette.negativeTextHex
            const diffSwatch =
              diff >= 0 ? spreadPalette.positiveSwatchFill : spreadPalette.negativeSwatchFill
            const spreadText = `${diffSign}${formatAxisValueWithUnit(diff, unitTrimmed)}`
            lines.push(
              `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;line-height:1.45;margin-top:2px;padding-top:2px;border-top:1px solid #efefed;color:${diffColor}">` +
                `<span><span style="display:inline-block;width:8px;height:8px;border-radius:0;background:${diffSwatch};margin-right:6px"></span>Spread (A − B)</span>` +
                `<span style="font-family:'IBM Plex Mono',monospace;font-weight:600">${escapeHtml(spreadText)}</span>` +
                `</div>`,
            )
          }
        }

        const smartInsightHtml = buildSmartAxisTooltipInsightHtml({
          chart,
          dataIdx,
          primaryAxis0Lines,
          nonBandSeries,
          hasStackedBars,
          spreadAlreadyRendered: Boolean(spreadSeriesA && spreadSeriesB),
          unitTrimmed,
          formatValue: formatAxisValueWithUnit,
        })
        if (smartInsightHtml) {
          lines.push(smartInsightHtml)
        }

        if (dataIdx >= 0 && completeBandGroups.length > 0) {
          for (const band of completeBandGroups) {
            const lo = band.lower.data[dataIdx]
            const hi = band.upper.data[dataIdx]
            if (
              typeof lo === 'number' &&
              Number.isFinite(lo) &&
              typeof hi === 'number' &&
              Number.isFinite(hi)
            ) {
              const bandUnit = band.yAxisIndex === 1 ? secondaryUnitTrimmed : unitTrimmed
              const rangeText = `[${formatAxisValueWithUnit(lo, bandUnit)}, ${formatAxisValueWithUnit(hi, bandUnit)}]`
              const swatchColor = bandSwatchByKey.get(band.key) ?? 'rgba(31,90,166,0.45)'
              lines.push(
                `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;line-height:1.45;color:#4a4a48">` +
                  `<span><span style="display:inline-block;width:8px;height:8px;border-radius:0;background:${swatchColor};margin-right:6px"></span>${escapeHtml(band.label)}</span>` +
                  `<span style="font-family:'IBM Plex Mono',monospace;font-weight:500">${escapeHtml(rangeText)}</span>` +
                  `</div>`,
              )
            }
          }
        }

        return lines.join('')
      },
    },
    xAxis: xAxisOption,
    yAxis: yAxes,
    series: builtSeries,
  }
}

export interface CartesianAxis0Extent {
  min: number
  max: number
  includesZeroAnchor: boolean
}

export function computeCartesianAxis0RawExtent(
  chart: ChartPayload,
  activeLayerIds: string[] = [],
): CartesianAxis0Extent | null {
  if (isScatterChartPayload(chart) || isHeatmapChartPayload(chart)) {
    return null
  }
  const activeSet = new Set(activeLayerIds.length > 0 ? activeLayerIds : (chart.default_visible_layers ?? []))
  const visible = chart.series.filter(
    (s) =>
      (s.y_axis_index ?? 0) === 0 &&
      (isPrimarySeries(s) ||
        (isFanRole(s.role) && (!s.layer_id || activeSet.has(s.layer_id))) ||
        (Boolean(s.waterfall_role) && (!s.layer_id || activeSet.has(s.layer_id))) ||
        ((s.role === 'band_lower' || s.role === 'band_upper') &&
          (!s.layer_id || activeSet.has(s.layer_id))) ||
        (Boolean(s.layer_id) && activeSet.has(s.layer_id!))),
  )
  if (visible.length === 0) return null

  let minVal = Infinity
  let maxVal = -Infinity
  let includesZeroAnchor = false

  if (isWaterfallChartPayload(chart)) {
    const hasRoles = visible.some((s) => Boolean(s.waterfall_role))
    const wfInputs = hasRoles ? visible.filter((s) => Boolean(s.waterfall_role)) : visible.filter(isPrimarySeries)
    const wf = computeWaterfallBridgeSteps(chart.categories, wfInputs)
    if (wf.steps.some((st) => st.valid)) {
      includesZeroAnchor = true
      minVal = 0
      maxVal = 0
      for (const st of wf.steps) {
        if (!st.valid) continue
        if (st.y0 < minVal) minVal = st.y0
        if (st.y1 < minVal) minVal = st.y1
        if (st.y0 > maxVal) maxVal = st.y0
        if (st.y1 > maxVal) maxVal = st.y1
      }
      const wfSpan = Math.max(Math.abs(maxVal - minVal), Math.abs(maxVal), 1)
      if (maxVal > 0) maxVal += wfSpan * 0.08
      if (minVal < 0) minVal -= wfSpan * 0.08
      return { min: minVal, max: maxVal, includesZeroAnchor }
    }
  }

  const stackedByGroup = new Map<string, ChartSeries[]>()
  for (const s of visible) {
    const effType = s.type || chart.chart_type
    const isBar =
      effType === 'bar' &&
      s.role !== 'band_lower' &&
      s.role !== 'band_upper' &&
      !isFanRole(s.role)
    if (isBar) {
      includesZeroAnchor = true
      if (0 < minVal) minVal = 0
      if (0 > maxVal) maxVal = 0
      if (s.stack_group) {
        const list = stackedByGroup.get(s.stack_group) ?? []
        list.push(s)
        stackedByGroup.set(s.stack_group, list)
        continue
      }
    }
    for (const v of s.data) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        if (v < minVal) minVal = v
        if (v > maxVal) maxVal = v
      }
    }
  }

  for (const groupSeries of stackedByGroup.values()) {
    for (let i = 0; i < chart.categories.length; i += 1) {
      let posSum = 0
      let negSum = 0
      for (const s of groupSeries) {
        const v = s.data[i]
        if (typeof v === 'number' && Number.isFinite(v)) {
          if (v >= 0) posSum += v
          else negSum += v
        }
      }
      if (posSum > maxVal) maxVal = posSum
      if (negSum < minVal) minVal = negSum
    }
  }

  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) return null
  return { min: minVal, max: maxVal, includesZeroAnchor }
}

export function isTimeSeriesSyncEligible(chart: ChartPayload): boolean {
  return (
    !isScatterChartPayload(chart) &&
    !isHeatmapChartPayload(chart) &&
    !isWaterfallChartPayload(chart) &&
    !isFacetChartPayload(chart) &&
    (chart.chart_type === 'line' || chart.chart_type === 'bar' || chart.chart_type === 'area') &&
    chart.categories.length >= 2
  )
}

export interface SyncCandidateInput {
  chart: ChartPayload
  horizon: ChartHorizonPreset
  isEChartsActive: boolean
  slicedCategories?: string[]
}

// Shared global sync group identifier (retained for discrete non-calendar panels).
export const GLOBAL_TIME_SYNC_GROUP = 'macroleak_global_time_sync'

interface CalendarSyncEntry {
  key: string
  scopeId: string
  instance: echarts.ECharts
  categories: string[]
  timeMapping: ReturnType<typeof buildContinuousTimeAxisMapping>
  primarySeriesIndex: number
  lastSyncedIndex: number
  onPointer: (rawEvt: unknown) => void
  onOut: () => void
}

const calendarSyncRegistry = new Map<string, CalendarSyncEntry>()
let isDispatchingCalendarSync = false

function detectPrimaryBuiltSeriesIndex(instance: echarts.ECharts): number {
  const opt = instance.getOption() as { series?: Array<{ type?: string; silent?: boolean }> }
  const seriesArr = Array.isArray(opt?.series) ? opt.series : []
  const foundIdx = seriesArr.findIndex(
    (s) => (s?.type === 'line' || s?.type === 'bar') && !s?.silent,
  )
  return foundIdx >= 0 ? foundIdx : 0
}

function broadcastCalendarPointerLeave(sourceKey: string, scopeId: string): void {
  if (isDispatchingCalendarSync) return
  isDispatchingCalendarSync = true
  try {
    for (const peer of calendarSyncRegistry.values()) {
      if (peer.key === sourceKey || peer.scopeId !== scopeId || peer.lastSyncedIndex === -1) {
        continue
      }
      peer.lastSyncedIndex = -1
      peer.instance.dispatchAction({ type: 'updateAxisPointer', currTrigger: 'leave' })
      peer.instance.dispatchAction({ type: 'hideTip' })
    }
  } finally {
    isDispatchingCalendarSync = false
  }
}

/**
 * Registers an ECharts calendar time-series instance in the cross-frequency
 * crosshair sync bus (`Q <-> A`, `M <-> Q`, `M <-> A`, and across comparison columns
 * when `scopeId === GLOBAL_TIME_SYNC_GROUP`).
 */
export function registerCalendarCrosshairSync(
  key: string,
  instance: echarts.ECharts,
  categories: string[],
  scopeId: string = GLOBAL_TIME_SYNC_GROUP,
): void {
  if (categories.length < 2 || !isCalendarCategoryAxis(categories)) {
    unregisterCalendarCrosshairSync(key)
    return
  }

  const timeMapping = buildContinuousTimeAxisMapping(categories)
  const primarySeriesIndex = detectPrimaryBuiltSeriesIndex(instance)
  const existing = calendarSyncRegistry.get(key)

  if (existing && existing.instance === instance) {
    existing.scopeId = scopeId
    existing.categories = categories
    existing.timeMapping = timeMapping
    existing.primarySeriesIndex = primarySeriesIndex
    existing.lastSyncedIndex = -1
    return
  }

  if (existing) {
    unregisterCalendarCrosshairSync(key)
  }

  const entry: CalendarSyncEntry = {
    key,
    scopeId,
    instance,
    categories,
    timeMapping,
    primarySeriesIndex,
    lastSyncedIndex: -1,
    onPointer: (rawEvt: unknown) => {
      if (isDispatchingCalendarSync) return
      const evt = rawEvt as {
        currTrigger?: string
        dataIndex?: number
        axesInfo?: Array<{ value?: unknown }>
      }
      if (evt?.currTrigger === 'leave') {
        broadcastCalendarPointerLeave(key, entry.scopeId)
        return
      }

      let dataIdx = typeof evt?.dataIndex === 'number' ? evt.dataIndex : -1
      const rawAxisVal = evt?.axesInfo?.[0]?.value
      const hintTs =
        typeof rawAxisVal === 'number' && Number.isFinite(rawAxisVal) ? rawAxisVal : null

      if ((dataIdx < 0 || dataIdx >= entry.categories.length) && hintTs !== null) {
        if (entry.timeMapping.enabled) {
          dataIdx = resolveNearestTimeIndex(hintTs, entry.timeMapping)
        }
      }

      if (dataIdx < 0 || dataIdx >= entry.categories.length) {
        broadcastCalendarPointerLeave(key, entry.scopeId)
        return
      }

      const sourcePeriod = entry.categories[dataIdx]
      if (!sourcePeriod) return

      isDispatchingCalendarSync = true
      try {
        for (const peer of calendarSyncRegistry.values()) {
          if (peer.key === key || peer.scopeId !== entry.scopeId) continue
          const targetIdx = matchCalendarCategoryIndex(sourcePeriod, peer.categories, hintTs)
          if (targetIdx === peer.lastSyncedIndex) continue
          peer.lastSyncedIndex = targetIdx
          if (targetIdx >= 0) {
            peer.instance.dispatchAction({
              type: 'updateAxisPointer',
              seriesIndex: peer.primarySeriesIndex,
              dataIndex: targetIdx,
            })
            peer.instance.dispatchAction({
              type: 'showTip',
              seriesIndex: peer.primarySeriesIndex,
              dataIndex: targetIdx,
            })
          } else {
            peer.instance.dispatchAction({ type: 'updateAxisPointer', currTrigger: 'leave' })
            peer.instance.dispatchAction({ type: 'hideTip' })
          }
        }
      } finally {
        isDispatchingCalendarSync = false
      }
    },
    onOut: () => {
      broadcastCalendarPointerLeave(key, entry.scopeId)
    },
  }

  instance.on('updateAxisPointer', entry.onPointer)
  instance.on('globalout', entry.onOut)
  calendarSyncRegistry.set(key, entry)
}

export function unregisterCalendarCrosshairSync(key: string): void {
  const existing = calendarSyncRegistry.get(key)
  if (!existing) return
  calendarSyncRegistry.delete(key)
  if (!existing.instance.isDisposed()) {
    existing.instance.off('updateAxisPointer', existing.onPointer)
    existing.instance.off('globalout', existing.onOut)
  }
}

// Discrete non-calendar category sync group resolver (e.g. multi-panel `h=0..h=12` VAR IRFs):
// Calendar time-series panels (`A`/`Q`/`M`/`W`/`D`) are synced via `registerCalendarCrosshairSync`
// so cross-frequency matching (`Q <-> A`, `M <-> Q`) maps exact calendar periods instead of raw `dataIndex`.
export function resolveChartSyncGroupByIndex(
  reportId: string,
  items: SyncCandidateInput[],
  crossColumnSync = false,
): Map<number, string> {
  const finalGroups = new Map<number, string>()
  const catCandidateByIdx = new Map<number, string>()
  const catCounts = new Map<string, number>()

  items.forEach((item, idx) => {
    if (!item.isEChartsActive || !isTimeSeriesSyncEligible(item.chart)) return
    const slicedCats =
      item.slicedCategories ?? prepareChartForView(item.chart, item.horizon, false).chart.categories
    if (slicedCats.length < 2) return

    if (isCalendarCategoryAxis(slicedCats)) {
      return
    }

    const startCat = slicedCats[0] ?? ''
    const endCat = slicedCats[slicedCats.length - 1] ?? ''
    const freqTag = inferCategoryFrequencyTag(slicedCats)
    const pgPart = item.chart.panel_group
      ? `pg_${item.chart.panel_group}`
      : `${freqTag}_${startCat}_${endCat}`
    const prefix = crossColumnSync ? GLOBAL_TIME_SYNC_GROUP : `sync_cat_${reportId}`
    const catGroup = `${prefix}_${pgPart}_${item.horizon}`
    catCandidateByIdx.set(idx, catGroup)
    catCounts.set(catGroup, (catCounts.get(catGroup) ?? 0) + 1)
  })

  for (const [idx, groupId] of catCandidateByIdx.entries()) {
    if (crossColumnSync || (catCounts.get(groupId) ?? 0) >= 2) {
      finalGroups.set(idx, groupId)
    }
  }
  return finalGroups
}
