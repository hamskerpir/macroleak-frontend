import type { ChartPayload, ChartSeries } from '@/api/reports'
import {
  resolveSpreadPolarityPalette,
  type FanQuantileLevel,
  type WaterfallBridgeStep,
} from '@/charts/echarts/customSeries'

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function isRussianChart(chart: ChartPayload): boolean {
  return /[А-Яа-яЁё]/.test(`${chart.title || ''} ${chart.subtitle || ''}`)
}

function matchesModule(skill: string, pg: string, modNum: number): boolean {
  const re = new RegExp(`(?:^|[^a-z0-9])m${modNum}(?:$|[^0-9])`, 'i')
  return re.test(skill) || re.test(pg)
}

export function isForecastObservation(
  categories: string[],
  dataIdx: number,
  forecastStart?: string | null,
): boolean {
  if (!forecastStart || dataIdx < 0 || dataIdx >= categories.length) return false
  const fsIdx = categories.indexOf(forecastStart)
  if (fsIdx >= 0) {
    return dataIdx >= fsIdx
  }
  const cur = categories[dataIdx]
  return Boolean(cur && cur >= forecastStart)
}

export function formatForecastHeaderTag(
  chart: ChartPayload,
  dataIdx: number,
): string {
  if (!chart.forecast_start || dataIdx < 0) return ''
  const ru = isRussianChart(chart)
  const isProj = isForecastObservation(chart.categories, dataIdx, chart.forecast_start)
  const label = isProj ? (ru ? 'ПРОГНОЗ' : 'FORECAST') : ru ? 'ФАКТ' : 'FACT'
  const bg = isProj ? '#fdf8ef' : '#f2f2f0'
  const fg = isProj ? '#945412' : '#52524e'
  return `<span style="margin-left:6px;font-size:9.5px;font-weight:600;padding:1px 4px;border-radius:2px;background:${bg};color:${fg};vertical-align:middle">${label}</span>`
}

export function formatSeriesPrevStepDeltaHtml(
  seriesObj: ChartSeries | undefined,
  dataIdx: number,
  compactSuffix: string,
): string {
  if (!seriesObj || dataIdx <= 0) return ''
  const cur = seriesObj.data[dataIdx]
  if (typeof cur !== 'number' || !Number.isFinite(cur)) return ''

  let prev: number | null = null
  for (let i = dataIdx - 1; i >= 0; i -= 1) {
    const candidate = seriesObj.data[i]
    if (typeof candidate === 'number' && Number.isFinite(candidate)) {
      prev = candidate
      break
    }
  }
  if (prev === null) return ''

  const delta = cur - prev
  if (Math.abs(delta) < 1e-9) {
    return `<span style="margin-left:6px;font-size:10px;color:#8c8c88">=0</span>`
  }
  const arrow = delta > 0 ? '▲' : '▼'
  const sign = delta > 0 ? '+' : ''
  const formatted = `${sign}${Math.abs(delta) >= 100 ? delta.toFixed(1) : delta.toFixed(2)}${compactSuffix}`
  return `<span style="margin-left:6px;font-size:10px;color:#6b6b68">${arrow}${escapeHtml(formatted)}</span>`
}

function describeSpreadMeaning(
  chart: ChartPayload,
  diff: number,
): string {
  const ru = isRussianChart(chart)
  const skill = (chart.generated_by_skill || '').toLowerCase()
  const pg = (chart.panel_group || '').toLowerCase()
  const title = (chart.title || '').toLowerCase()

  if (Math.abs(diff) < 0.05) {
    return ru ? 'паритет серий' : 'near parity'
  }

  if (matchesModule(skill, pg, 1) || skill === 'rgdi' || title.includes('rgdi')) {
    return diff > 0
      ? ru
        ? 'выигрыш реального дохода от условий торговли'
        : 'ToT purchasing-power gain'
      : ru
        ? 'утечка реального дохода через цены импорта'
        : 'ToT real income drain'
  }

  if (matchesModule(skill, pg, 3) || title.includes('als')) {
    return ru ? 'поправка на трудовой доход самозанятых' : 'self-employment labor income wedge'
  }

  if (matchesModule(skill, pg, 6) || title.includes('taylor') || title.includes('тейлор')) {
    return diff > 0
      ? ru
        ? 'жёстче правила Тейлора (рестрикция ЦБ)'
        : 'tighter than Taylor benchmark'
      : ru
        ? 'мягче правила Тейлора (стимул ЦБ)'
        : 'looser than Taylor benchmark'
  }

  if (matchesModule(skill, pg, 8) || skill.includes('competitiveness')) {
    return diff > 0
      ? ru
        ? 'удорожание издержек к ориентиру'
        : 'cost erosion vs peer'
      : ru
        ? 'ценовое преимущество по издержкам'
        : 'cost-competitiveness advantage'
  }

  if (matchesModule(skill, pg, 11)) {
    return diff > 0
      ? ru
        ? 'сверхурочная загрузка персонала'
        : 'overtime utilization'
      : ru
        ? 'скрытое придерживание кадров (урезаны часы)'
        : 'labor hoarding (hours cut first)'
  }

  if (chart.spread_polarity === 'lower_good') {
    return diff > 0
      ? ru
        ? 'выше ориентира (неблагоприятный спред)'
        : 'above benchmark (adverse)'
      : ru
        ? 'ниже ориентира (благоприятный спред)'
        : 'below benchmark (favorable)'
  }

  if (chart.spread_polarity === 'higher_good') {
    return diff > 0
      ? ru
        ? 'выше ориентира (положительный разрыв)'
        : 'above benchmark (favorable)'
      : ru
        ? 'ниже ориентира (отрицательный разрыв)'
        : 'below benchmark (shortfall)'
  }

  return diff > 0 ? (ru ? 'A выше B' : 'A above B') : ru ? 'A ниже B' : 'A below B'
}

export interface SmartAxisTooltipOptions {
  chart: ChartPayload
  dataIdx: number
  primaryAxis0Lines: ChartSeries[]
  nonBandSeries: ChartSeries[]
  hasStackedBars: boolean
  spreadAlreadyRendered: boolean
  unitTrimmed: string
  formatValue: (val: number, unit: string) => string
}

function isMeaningfulSpreadPair(
  chart: ChartPayload,
  primaryAxis0Lines: ChartSeries[],
  nonBandSeries: ChartSeries[],
  hasStackedBars: boolean,
): boolean {
  if (primaryAxis0Lines.length !== 2 || hasStackedBars) return false
  const sA = primaryAxis0Lines[0]
  const sB = primaryAxis0Lines[1]
  if (!sA || !sB) return false
  if ((sA.y_axis_index ?? 0) !== (sB.y_axis_index ?? 0)) return false

  // Guard against mixed bar + line charts sharing axis 0 (e.g., M6 Output Gap bar + Real Rate line)
  const hasAxis0Bar = nonBandSeries.some(
    (s) => (s.y_axis_index ?? 0) === 0 && (s.type || chart.chart_type) === 'bar',
  )
  if (hasAxis0Bar) return false

  // Explicit paired difference charts are always allowed
  if (chart.renderer_hint === 'plot_difference') return true

  // Guard against incompatible concepts/scales plotted on the same axis
  const u = (chart.unit || '').trim()
  if (/\s*\/\s*(?:pp|p\.p\.|%|п\.п\.)/i.test(u) || /(?:pp|p\.p\.|%|п\.п\.)\s*\/\s*/i.test(u)) {
    return false
  }
  const nA = (sA.name || '').toLowerCase()
  const nB = (sB.name || '').toLowerCase()
  const incompatiblePairs: Array<[RegExp, RegExp]> = [
    [/output\s*gap|разрыв\s*выпуска/, /real\s*rate|реальн\S*\s*ставк|fisher|фишер/],
    [/gini|джини/, /overburden|перегрузк/],
    [/\birf\b|impulse|импульс/, /\bcum\b|cumulat|накоплен/],
    [/heavy\s+debt|тяж\.\s*долг/, /unexpected|нет\s+резерва/],
  ]
  for (const [re1, re2] of incompatiblePairs) {
    if ((re1.test(nA) && re2.test(nB)) || (re2.test(nA) && re1.test(nB))) {
      return false
    }
  }
  return true
}

export function buildSmartAxisTooltipInsightHtml(opts: SmartAxisTooltipOptions): string {
  const {
    chart,
    dataIdx,
    primaryAxis0Lines,
    nonBandSeries,
    hasStackedBars,
    spreadAlreadyRendered,
    unitTrimmed,
    formatValue,
  } = opts
  if (dataIdx < 0) return ''

  const ru = isRussianChart(chart)
  const skill = (chart.generated_by_skill || '').toLowerCase()
  const pg = (chart.panel_group || '').toLowerCase()
  const title = (chart.title || '').toLowerCase()
  const extraLines: string[] = []

  // 1. Automatic 2-line spread readout (even when spread shading is off) + economic meaning
  if (isMeaningfulSpreadPair(chart, primaryAxis0Lines, nonBandSeries, hasStackedBars)) {
    const sA = primaryAxis0Lines[0]
    const sB = primaryAxis0Lines[1]
    const va = sA?.data[dataIdx]
    const vb = sB?.data[dataIdx]
    if (
      typeof va === 'number' &&
      Number.isFinite(va) &&
      typeof vb === 'number' &&
      Number.isFinite(vb)
    ) {
      const diff = va - vb
      const palette = resolveSpreadPolarityPalette(chart.spread_polarity)
      const diffColor = diff >= 0 ? palette.positiveTextHex : palette.negativeTextHex
      const diffSwatch = diff >= 0 ? palette.positiveSwatchFill : palette.negativeSwatchFill
      const meaning = describeSpreadMeaning(chart, diff)

      if (!spreadAlreadyRendered) {
        const diffSign = diff > 0 ? '+' : ''
        const spreadText = `${diffSign}${formatValue(diff, unitTrimmed)}`
        extraLines.push(
          `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;line-height:1.45;margin-top:3px;padding-top:3px;border-top:1px solid #efefed;color:${diffColor}">` +
            `<span><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${diffSwatch};margin-right:6px"></span>${ru ? 'Разрыв (A − B)' : 'Spread (A − B)'}</span>` +
            `<span style="font-family:'IBM Plex Mono',monospace;font-weight:600">${escapeHtml(spreadText)}</span>` +
            `</div>`,
        )
      }
      extraLines.push(
        `<div style="font-size:10.5px;color:${diffColor};line-height:1.35;margin-top:1px">${escapeHtml(meaning)}</div>`,
      )
    }
  }

  // 2. Stacked decomposition summary: dominant contributor share (%)
  if (hasStackedBars) {
    const stackedBars = nonBandSeries.filter(
      (s) => (s.type || chart.chart_type) === 'bar' && Boolean(s.stack_group),
    )
    let netSum = 0
    let absSum = 0
    let topName = ''
    let topVal = 0
    for (const s of stackedBars) {
      const v = s.data[dataIdx]
      if (typeof v === 'number' && Number.isFinite(v)) {
        netSum += v
        absSum += Math.abs(v)
        if (Math.abs(v) > Math.abs(topVal)) {
          topVal = v
          topName = s.name
        }
      }
    }
    const isTautological100Stack =
      unitTrimmed.includes('%') && Math.abs(netSum - 100) < 0.2 && Math.abs(absSum - 100) < 0.2
    if (absSum > 1e-9 && topName && !isTautological100Stack) {
      const sharePct = Math.round((Math.abs(topVal) / absSum) * 100)
      const shortDriver = topName.length > 28 ? `${topName.slice(0, 27).trimEnd()}…` : topName
      const netSign = netSum > 0 ? '+' : ''
      extraLines.push(
        `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:10.5px;color:#4a4a48;line-height:1.4;margin-top:3px;padding-top:3px;border-top:1px solid #efefed">` +
          `<span>${ru ? 'Сумма вкладов (Σ)' : 'Net stacked sum (Σ)'}</span>` +
          `<span style="font-family:'IBM Plex Mono',monospace;font-weight:600">${escapeHtml(`${netSign}${formatValue(netSum, unitTrimmed)}`)}</span>` +
          `</div>` +
          `<div style="font-size:10.5px;color:#6b6b68;line-height:1.35">${ru ? 'Главный вклад' : 'Dominant driver'}: ${escapeHtml(shortDriver)} (${sharePct}%)</div>`,
      )
    }
  }

  // 3. M10.2 Demographic Old-Age Dependency Ratio -> Workers per 1 Retiree translation
  const isDemographicRatio =
    (matchesModule(skill, pg, 10) || skill.includes('solow')) &&
    (Boolean(chart.forecast_start) ||
      title.includes('dependenc') ||
      title.includes('коэффициент демограф') ||
      title.includes('нагрузк') ||
      title.includes('65+'))
  if (isDemographicRatio && primaryAxis0Lines.length >= 1) {
    const depVal = primaryAxis0Lines[0]?.data[dataIdx]
    if (typeof depVal === 'number' && Number.isFinite(depVal) && depVal > 4 && depVal < 250) {
      const workersPerRetiree = (100 / depVal).toFixed(1)
      extraLines.push(
        `<div style="font-size:10.5px;color:#4a4a48;line-height:1.35;margin-top:3px;padding-top:3px;border-top:1px solid #efefed;font-family:'IBM Plex Mono',monospace">` +
          `${ru ? `≈ ${workersPerRetiree} трудоспособных на 1 пенсионера (65+)` : `≈ ${workersPerRetiree} working-age adults per 1 retiree (65+)`}` +
          `</div>`,
      )
    }
  }

  // 4. Single-series threshold translation (Yield Curve Inversion, Markov 0.50, Engle-Granger ±1.5σ)
  if (primaryAxis0Lines.length === 1 && !hasStackedBars && !isDemographicRatio) {
    const v = primaryAxis0Lines[0]?.data[dataIdx]
    if (typeof v === 'number' && Number.isFinite(v)) {
      if (
        skill === 'yield_curve_spread' ||
        (matchesModule(skill, pg, 6) &&
          (title.includes('10y') || title.includes('slope') || title.includes('наклон')))
      ) {
        const inv = v < 0
        const msg = inv
          ? ru
            ? 'Инверсия кривой (10Y < 3M — сигнал рестрикции)'
            : 'Yield curve inverted (10Y < 3M recession signal)'
          : ru
            ? 'Положительный наклон кривой (нормальная премия за срок)'
            : 'Positive term slope (normal curve)'
        extraLines.push(
          `<div style="font-size:10.5px;color:${inv ? '#9e331c' : '#156551'};margin-top:3px;padding-top:3px;border-top:1px solid #efefed">${escapeHtml(msg)}</div>`,
        )
      } else if (
        matchesModule(skill, pg, 7) &&
        (title.includes('markov') || title.includes('марков') || title.includes('probabilit') || title.includes('вероятност'))
      ) {
        const isRec = v >= 0.5
        const msg = isRec
          ? ru
            ? `Режим сжатия активен (${(v * 100).toFixed(0)}% ≥ порога 50%)`
            : `Contraction regime active (${(v * 100).toFixed(0)}% ≥ 50% threshold)`
          : ru
            ? `Режим расширения (${(v * 100).toFixed(0)}% < порога 50%)`
            : `Expansion regime (${(v * 100).toFixed(0)}% < 50% threshold)`
        extraLines.push(
          `<div style="font-size:10.5px;color:${isRec ? '#9e331c' : '#156551'};margin-top:3px;padding-top:3px;border-top:1px solid #efefed">${escapeHtml(msg)}</div>`,
        )
      } else if (
        matchesModule(skill, pg, 5) &&
        unitTrimmed === 'σ'
      ) {
        if (Math.abs(v) >= 1.5) {
          const msg =
            v >= 1.5
              ? ru
                ? 'Выше +1.5σ: зона переоценки жилья относительно зарплат'
                : 'Above +1.5σ: housing overvaluation stretch vs wages'
              : ru
                ? 'Ниже −1.5σ: зона недооценки жилья относительно доходов'
                : 'Below −1.5σ: housing undervaluation vs wage anchor'
          extraLines.push(
            `<div style="font-size:10.5px;color:${v >= 1.5 ? '#9e331c' : '#156551'};margin-top:3px;padding-top:3px;border-top:1px solid #efefed">${escapeHtml(msg)}</div>`,
          )
        }
      }
    }
  }

  return extraLines.join('')
}

export interface ScatterStepPoint {
  x: number
  y: number
  period: string
}

export function buildSmartScatterInsightHtml(
  chart: ChartPayload,
  pts: ScatterStepPoint[],
  pointIdx: number,
  xv: number,
  yv: number,
): string {
  if (!Number.isFinite(xv) || !Number.isFinite(yv)) return ''
  const ru = isRussianChart(chart)
  const skill = (chart.generated_by_skill || '').toLowerCase()
  const pg = (chart.panel_group || '').toLowerCase()
  const title = (chart.title || '').toLowerCase()
  const lines: string[] = []

  const prev = pointIdx > 0 ? pts[pointIdx - 1] : undefined
  const dx = prev ? xv - prev.x : null
  const dy = prev ? yv - prev.y : null

  if (dx !== null && dy !== null) {
    const sx = dx > 0 ? '+' : ''
    const sy = dy > 0 ? '+' : ''
    lines.push(
      `<div style="display:flex;justify-content:space-between;gap:14px;font-size:10.5px;color:#6b6b68;line-height:1.4;margin-top:3px;padding-top:3px;border-top:1px solid #efefed">` +
        `<span>${ru ? `Шаг к ${prev?.period ?? 't−1'}` : `Step vs ${prev?.period ?? 't−1'}`}</span>` +
        `<span style="font-family:'IBM Plex Mono',monospace">ΔX ${sx}${dx.toFixed(2)}, ΔY ${sy}${dy.toFixed(2)}</span>` +
        `</div>`,
    )
  }

  const isBeveridge =
    matchesModule(skill, pg, 11) ||
    title.includes('beveridge') ||
    title.includes('беверидж') ||
    title.includes('vacanc') ||
    title.includes('ваканс')

  if (isBeveridge && xv > 0.05 && yv >= 0) {
    const vu = yv / xv
    lines.push(
      `<div style="display:flex;justify-content:space-between;gap:14px;font-size:10.5px;color:#1c1c1c;line-height:1.4;margin-top:2px">` +
        `<span style="color:#6b6b68">${ru ? 'Напряжённость V/U' : 'Tightness V/U'}</span>` +
        `<span style="font-family:'IBM Plex Mono',monospace;font-weight:600">${vu.toFixed(2)}x</span>` +
        `</div>`,
    )
    if (dx !== null && dy !== null && (Math.abs(dx) > 0.03 || Math.abs(dy) > 0.03)) {
      let shiftMsg = ''
      if (dx > 0 && dy < 0) {
        shiftMsg = ru
          ? '↘ Циклическое охлаждение вдоль кривой (вакансии вниз, безработица вверх)'
          : '↘ Cyclical cooling along curve (vacancies down, unemployment up)'
      } else if (dx < 0 && dy > 0) {
        shiftMsg = ru
          ? '↖ Циклический разогрев спроса на труд'
          : '↖ Cyclical labor tightening along curve'
      } else if (dx > 0 && dy > 0) {
        shiftMsg = ru
          ? '↗ Сдвиг кривой наружу (структурный мисматч квалификаций)'
          : '↗ Outward shift (structural skill/matching friction)'
      } else if (dx < 0 && dy < 0) {
        shiftMsg = ru
          ? '↙ Безубыточная нормализация («мягкая посадка»: вакансии сдуваются без скачка U)'
          : '↙ Immaculate normalization (vacancies cool without unemployment spike)'
      }
      if (shiftMsg) {
        lines.push(
          `<div style="font-size:10.5px;color:#4a4a48;line-height:1.35;margin-top:1px">${escapeHtml(shiftMsg)}</div>`,
        )
      }
    }
    return lines.join('')
  }

  const isFiscalQuadrant =
    matchesModule(skill, pg, 9) ||
    skill.includes('cofog') ||
    title.includes('cyclicality') ||
    title.includes('цикличн')

  if (isFiscalQuadrant) {
    let quadText = ''
    let quadColor = '#4a4a48'
    if (xv >= 0 && yv >= 0) {
      quadText = ru
        ? '↗ Проциклический разгон (фискальный стимул поверх бума)'
        : '↗ Pro-cyclical overheating (fiscal stimulus in expansion)'
      quadColor = '#9e331c'
    } else if (xv < 0 && yv >= 0) {
      quadText = ru
        ? '↖ Антициклический стимул (поддержка спроса в спаде)'
        : '↖ Counter-cyclical stabilization (stimulus during slack)'
      quadColor = '#1f5aa6'
    } else if (xv < 0 && yv < 0) {
      quadText = ru
        ? '↙ Проциклическое сжатие (урезание бюджета на фоне спада)'
        : '↙ Pro-cyclical austerity (consolidation into downturn)'
      quadColor = '#945412'
    } else {
      quadText = ru
        ? '↘ Антициклическая консолидация (сбережение доходов в фазе бума)'
        : '↘ Counter-cyclical consolidation (rebuilding buffers in boom)'
      quadColor = '#156551'
    }
    lines.push(
      `<div style="font-size:10.5px;color:${quadColor};line-height:1.35;margin-top:3px;padding-top:3px;border-top:1px solid #efefed">${escapeHtml(quadText)}</div>`,
    )
  }

  return lines.join('')
}

export interface FanTooltipQuantilePair {
  level: FanQuantileLevel
  lower: ChartSeries
  upper: ChartSeries
}

function formatFanBoundNumber(val: number): string {
  const abs = Math.abs(val)
  if (abs >= 1000) return val.toFixed(0)
  if (abs >= 100) return val.toFixed(1)
  return val.toFixed(2)
}

export function buildFanConfidenceTooltipHtml(
  pairs: FanTooltipQuantilePair[],
  dataIdx: number,
  compactSuffix = '',
): string {
  if (dataIdx < 0 || pairs.length === 0) return ''
  const ordered = [...pairs].sort((a, b) => a.level - b.level)
  const segments: string[] = []

  for (const pair of ordered) {
    const lo = pair.lower.data[dataIdx]
    const hi = pair.upper.data[dataIdx]
    if (
      typeof lo === 'number' &&
      Number.isFinite(lo) &&
      typeof hi === 'number' &&
      Number.isFinite(hi)
    ) {
      const loMin = Math.min(lo, hi)
      const hiMax = Math.max(lo, hi)
      segments.push(
        `${pair.level}%: [${formatFanBoundNumber(loMin)}${compactSuffix} .. ${formatFanBoundNumber(hiMax)}${compactSuffix}]`,
      )
    }
  }

  if (segments.length === 0) return ''
  return (
    `<div style="font-family:'IBM Plex Mono',monospace;font-size:10.5px;font-variant-numeric:tabular-nums;color:#4a4a48;line-height:1.45;margin-top:4px;padding-top:4px;border-top:1px solid #efefed">` +
    `${escapeHtml(segments.join(' · '))}` +
    `</div>`
  )
}

export function buildWaterfallStepTooltipHtml(
  chart: ChartPayload,
  step: WaterfallBridgeStep,
  unitTrimmed: string,
  formatValue: (val: number, unit: string) => string,
): string {
  if (!step.valid) return ''
  const ru = isRussianChart(chart)
  const roleLabel =
    step.role === 'start'
      ? ru
        ? 'БАЗА'
        : 'START'
      : step.role === 'delta'
        ? ru
          ? 'ВКЛАД (Δ)'
          : 'DELTA (Δ)'
        : step.role === 'subtotal'
          ? ru
            ? 'ПРОМЕЖУТОЧНЫЙ'
            : 'SUBTOTAL'
          : ru
            ? 'ИТОГ'
            : 'TOTAL'

  const raw = step.rawValue ?? step.y1
  const valSign = step.role === 'delta' && raw > 0 ? '+' : ''
  const stepText = `${valSign}${formatValue(raw, unitTrimmed)}`
  const bridgeText =
    step.role === 'delta'
      ? `${formatValue(step.prevRunningTotal, unitTrimmed)} → ${formatValue(step.runningTotal, unitTrimmed)}`
      : formatValue(step.runningTotal, unitTrimmed)

  return (
    `<div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px;font-weight:600;margin-bottom:4px;color:#1c1c1c">` +
    `<span>${escapeHtml(step.category)}</span>` +
    `<span style="font-family:'IBM Plex Mono',monospace;font-size:9.5px;padding:1px 4px;background:#f2f2f0;color:#52524e">${escapeHtml(roleLabel)}</span>` +
    `</div>` +
    `<div style="display:flex;align-items:center;justify-content:space-between;gap:14px;line-height:1.5">` +
    `<span style="color:#6b6b68">${step.role === 'delta' ? (ru ? 'Изменение' : 'Step contribution') : ru ? 'Уровень' : 'Anchored level'}</span>` +
    `<span style="font-family:'IBM Plex Mono',monospace;font-weight:600;color:${step.role === 'delta' ? (raw >= 0 ? '#156551' : '#9e331c') : '#1c1c1c'}">${escapeHtml(stepText)}</span>` +
    `</div>` +
    `<div style="display:flex;align-items:center;justify-content:space-between;gap:14px;line-height:1.45;margin-top:2px;padding-top:2px;border-top:1px solid #efefed;font-size:11px">` +
    `<span style="color:#6b6b68">${ru ? 'Накопленный баланс' : 'Running bridge'}</span>` +
    `<span style="font-family:'IBM Plex Mono',monospace;color:#4a4a48">${escapeHtml(bridgeText)}</span>` +
    `</div>`
  )
}
