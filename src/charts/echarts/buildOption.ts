import * as echarts from '@/charts/echarts/echarts'
import type {
  ChartAnnotation,
  ChartLayerMeta,
  ChartPayload,
  ChartSeries,
  SeriesDiagnosticSummary,
} from '@/api/reports'
import {
  buildBandRibbonCustomSeries,
  buildDifferenceRibbonCustomSeries,
  resolveBandStyle,
} from '@/charts/echarts/customSeries'
import {
  buildContinuousTimeAxisMapping,
  formatTimeAxisTick,
  formatTooltipTimestamp,
  inferCategoryFrequencyTag,
  isCalendarCategoryAxis,
  parsePeriodYearFloat,
  resolveAnnotationXCoord,
  resolveNearestTimeIndex,
} from '@/charts/echarts/timeAxis'

export type ChartHorizonPreset = '5Y' | '10Y' | 'MAX'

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

export function isPrimarySeries(s: ChartSeries): boolean {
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

export function canSpreadFillChart(chart: ChartPayload): boolean {
  if (isScatterChartPayload(chart) || isHeatmapChartPayload(chart)) return false
  const primaries = chart.series.filter(isPrimarySeries)
  const hasStackedOrBar = primaries.some(
    (s) => (s.type || chart.chart_type) === 'bar' || Boolean(s.stack_group),
  )
  if (hasStackedOrBar) return false
  const primaryAxisLines = primaries.filter((s) => s.y_axis_index !== 1)
  return primaryAxisLines.length === 2
}

export function canRebaseChart(
  chart: ChartPayload,
  diagnosticsSummary: SeriesDiagnosticSummary[] = [],
): boolean {
  if (isScatterChartPayload(chart) || isHeatmapChartPayload(chart)) return false
  if (chart.transform !== 'level' && chart.transform !== 'index_100') return false

  const u = (chart.unit || '').trim()
  if (/^(%|pp|bps|σ)$/i.test(u)) return false
  if (/percent|%\s*of\s*gdp|share|ratio/i.test(u) && !/index/i.test(u)) return false

  const matchingDiag = diagnosticsSummary.find(
    (d) =>
      d.filename === chart.dataset_filename ||
      (chart.dataset_filenames && chart.dataset_filenames.includes(d.filename)),
  )
  if (
    matchingDiag &&
    /bounded_or_rate|rate_pct|signed_flow/i.test(matchingDiag.nature) &&
    !/index/i.test(u)
  ) {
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
  let startIdx = 0

  if (horizon !== 'MAX' && totalLen >= 3) {
    const yearsSpan = horizon === '5Y' ? 5 : 10
    const parsedYears = rawChart.categories.map(parsePeriodYearFloat)
    let maxYear: number | null = null
    for (let i = parsedYears.length - 1; i >= 0; i -= 1) {
      const y = parsedYears[i]
      if (typeof y === 'number' && Number.isFinite(y)) {
        maxYear = y
        break
      }
    }

    if (maxYear !== null) {
      const cutoff = maxYear - yearsSpan - 1e-6
      const found = parsedYears.findIndex((y) => y !== null && y >= cutoff)
      if (found > 0) {
        startIdx = Math.min(found, Math.max(0, totalLen - 2))
      }
    } else {
      const fallbackCount = horizon === '5Y' ? 20 : 40
      startIdx = Math.max(0, totalLen - fallbackCount)
    }
  }

  const slicedCategories =
    startIdx > 0 ? rawChart.categories.slice(startIdx) : [...rawChart.categories]

  let projectedSeries: ChartSeries[] = rawChart.series.map((s) => ({
    ...s,
    data: startIdx > 0 ? s.data.slice(startIdx) : [...s.data],
    x_data:
      s.x_data && s.x_data.length > 0
        ? startIdx > 0
          ? s.x_data.slice(startIdx)
          : [...s.x_data]
        : s.x_data,
    cell_labels:
      s.cell_labels && s.cell_labels.length > 0
        ? startIdx > 0
          ? s.cell_labels.slice(startIdx)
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

  if (rebased && canRebaseChart(rawChart, diagnosticsSummary) && slicedCategories.length >= 2) {
    const primaries = projectedSeries.filter(isPrimarySeries)
    let commonBaseIdx = -1
    for (let i = 0; i < slicedCategories.length; i += 1) {
      const allValid = primaries.every((s) => {
        const v = s.data[i]
        return typeof v === 'number' && Number.isFinite(v) && v > 1e-9
      })
      if (allValid) {
        commonBaseIdx = i
        break
      }
    }

    const baseIdxUsed = commonBaseIdx >= 0 ? commonBaseIdx : 0
    rebaseBasePeriod = slicedCategories[baseIdxUsed] ?? slicedCategories[0] ?? null
    projectedUnit = 'Index = 100'

    projectedSeries = projectedSeries
      .filter((s) => isPrimarySeries(s) || s.y_axis_index === 1)
      .map((s) => {
        if (!isPrimarySeries(s)) return s
        let baseVal: number | null = null
        if (commonBaseIdx >= 0) {
          const candidate = s.data[commonBaseIdx]
          if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate > 1e-9) {
            baseVal = candidate
          }
        }
        if (baseVal === null) {
          for (let i = 0; i < s.data.length; i += 1) {
            const v = s.data[i]
            if (typeof v === 'number' && Number.isFinite(v) && v > 1e-9) {
              baseVal = v
              if (!rebaseBasePeriod) {
                rebaseBasePeriod = slicedCategories[i] ?? null
              }
              break
            }
          }
        }
        if (baseVal === null) return s
        const denom = baseVal
        return {
          ...s,
          data: s.data.map((v) =>
            typeof v === 'number' && Number.isFinite(v) ? +((v / denom) * 100).toFixed(2) : null,
          ),
        }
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

export function formatAxisValueWithUnit(val: number, rawUnit: string): string {
  const num = formatTickNumber(val)
  const u = rawUnit.trim()
  if (!u) return num
  if (u === '%' || u === '‰' || u === 'σ') return `${num}${u}`
  if (u === 'Index = 100') return num
  if (u.length <= 8) return `${num} ${u}`
  if (/\bpercent(age)?\b|%/i.test(u) && !/\bindex\b/i.test(u)) return `${num}%`
  return num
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

export interface BuildChartOptionParams {
  spreadFill?: boolean
  isLightbox?: boolean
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
    (s) => isPrimarySeries(s) || (Boolean(s.layer_id) && activeSet.has(s.layer_id!)),
  )
  const visibleAnnotations: ChartAnnotation[] = (chart.annotations ?? []).filter(
    (a) => !a.layer_id || activeSet.has(a.layer_id),
  )

  const legendEligibleSeries = visibleSeries.filter(
    (s) => s.role !== 'band_upper' && s.role !== 'band_lower' && s.role !== 'baseline',
  )
  const legendData = legendEligibleSeries.map((s) => s.name)
  const isMultiSeries = legendEligibleSeries.length > 1
  const unitTrimmed = (chart.unit || '').trim()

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
  // ARCHETYPE A: Connected XY Phase-Space Scatter Quadrant
  // =========================================================================
  if (isScatterChart) {
    const xUnitTrimmed = (chart.secondary_unit || '').trim()
    const scatterSeriesList = visibleSeries.filter(
      (s) => isPrimarySeries(s) && Boolean(s.x_data?.length),
    )

    const builtScatterSeries: echarts.SeriesOption[] = []
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity

    scatterSeriesList.forEach((s, sIdx) => {
      const pIdx = primaryIndexBySeries.get(s) ?? sIdx
      const color = CHART_PALETTE[pIdx % CHART_PALETTE.length] ?? '#1f5aa6'
      const xArr = s.x_data ?? []

      interface ScatterNode {
        x: number
        y: number
        period: string
        origIdx: number
      }
      const pts: ScatterNode[] = []
      for (let i = 0; i < chart.categories.length; i += 1) {
        const xv = xArr[i]
        const yv = s.data[i]
        if (
          typeof xv === 'number' &&
          Number.isFinite(xv) &&
          typeof yv === 'number' &&
          Number.isFinite(yv)
        ) {
          pts.push({
            x: xv,
            y: yv,
            period: chart.categories[i] ?? `${i + 1}`,
            origIdx: i,
          })
          if (xv < minX) minX = xv
          if (xv > maxX) maxX = xv
          if (yv < minY) minY = yv
          if (yv > maxY) maxY = yv
        }
      }

      if (pts.length === 0) return

      if (pts.length >= 2) {
        builtScatterSeries.push({
          name: `__traj__${s.name}`,
          type: 'line',
          z: 2,
          silent: true,
          tooltip: { show: false },
          showSymbol: false,
          smooth: 0.12,
          data: pts.map((p) => [p.x, p.y, p.period]),
          lineStyle: {
            color: hexToRgba(color, 0.4),
            width: isLightbox ? 2.1 : 1.75,
            type: 'solid',
          },
        })
      }

      const lastIdx = pts.length - 1
      let peakIdx = -1
      if (pts.length >= 4) {
        let bestScore = -1
        for (let k = 1; k < lastIdx; k += 1) {
          const p = pts[k]!
          const score = Math.hypot(p.x, p.y)
          if (score > bestScore) {
            bestScore = score
            peakIdx = k
          }
        }
      }

      const scatterData = pts.map((p, k) => {
        const isStart = k === 0 && pts.length >= 2
        const isLatest = k === lastIdx
        const isPeak = k === peakIdx && !isStart && !isLatest

        if (isLatest) {
          return {
            value: [p.x, p.y, p.period, 'latest'],
            symbolSize: isLightbox ? 15 : 13,
            itemStyle: {
              color,
              borderColor: '#1c1c1c',
              borderWidth: 2.2,
              shadowBlur: 6,
              shadowColor: hexToRgba(color, 0.35),
            },
            label: {
              show: true,
              formatter: p.period,
              position: 'top' as const,
              distance: 6,
              fontFamily: 'IBM Plex Mono',
              fontSize: isLightbox ? 11.5 : 10.5,
              fontWeight: 600,
              color: '#1c1c1c',
              backgroundColor: 'rgba(250, 250, 249, 0.94)',
              borderColor: color,
              borderWidth: 1,
              padding: [2, 5],
              borderRadius: 3,
            },
          }
        }

        if (isStart) {
          return {
            value: [p.x, p.y, p.period, 'start'],
            symbolSize: isLightbox ? 10.5 : 9,
            itemStyle: {
              color: '#ffffff',
              borderColor: color,
              borderWidth: 2.2,
            },
            label: {
              show: true,
              formatter: p.period,
              position: 'bottom' as const,
              distance: 5,
              fontFamily: 'IBM Plex Mono',
              fontSize: isLightbox ? 10.5 : 9.5,
              color: '#4a4a48',
              backgroundColor: 'rgba(255, 255, 255, 0.85)',
              padding: [1, 4],
              borderRadius: 2,
            },
          }
        }

        if (isPeak) {
          return {
            value: [p.x, p.y, p.period, 'peak'],
            symbolSize: isLightbox ? 11 : 9.5,
            itemStyle: {
              color,
              borderColor: '#ffffff',
              borderWidth: 1.8,
            },
            label: {
              show: true,
              formatter: p.period,
              position: 'top' as const,
              distance: 4,
              fontFamily: 'IBM Plex Mono',
              fontSize: isLightbox ? 10.5 : 9.5,
              color: '#334155',
              backgroundColor: 'rgba(255, 255, 255, 0.85)',
              padding: [1, 4],
              borderRadius: 2,
            },
          }
        }

        return {
          value: [p.x, p.y, p.period, 'point'],
          symbolSize: isLightbox ? 8.5 : 7,
          itemStyle: {
            color: hexToRgba(color, 0.8),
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
        itemStyle: { color },
        labelLayout: {
          hideOverlap: true,
          moveOverlap: 'shiftY',
        },
      })
    })

    const firstHostIdx = builtScatterSeries.findIndex((bs) => bs.type === 'scatter')
    if (firstHostIdx !== -1) {
      type MarkLineItem = Record<string, unknown>
      const crosshairLines: MarkLineItem[] = []
      const hasExplicitX0 = visibleAnnotations.some(
        (a) => a.kind === 'mark_line' && a.axis === 'x' && Number(a.value) === 0,
      )
      const hasExplicitY0 = visibleAnnotations.some(
        (a) => a.kind === 'mark_line' && a.axis === 'y' && Number(a.value) === 0,
      )

      if (!hasExplicitX0 && Number.isFinite(minX) && minX <= 0 && maxX >= 0) {
        crosshairLines.push({
          xAxis: 0,
          lineStyle: { color: '#64748b', width: 1.2, type: 'dashed' },
          label: { show: false },
        })
      }
      if (!hasExplicitY0 && Number.isFinite(minY) && minY <= 0 && maxY >= 0) {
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
        const target = builtScatterSeries[firstHostIdx] as echarts.ScatterSeriesOption
        target.markLine = {
          silent: true,
          symbol: ['none', 'none'],
          data: crosshairLines as NonNullable<echarts.MarkLineComponentOption['data']>,
        }
      }
    }

    return {
      color: [...CHART_PALETTE],
      grid: {
        left: 14,
        right: 24,
        top: isMultiSeries ? 38 : 22,
        bottom: 18,
        containLabel: true,
      },
      legend: isMultiSeries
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
          }
          const sName = item.seriesName ?? ''
          if (!sName || sName.startsWith('__traj__')) return ''
          const tuple = Array.isArray(item.value) ? item.value : []
          const xv = typeof tuple[0] === 'number' ? tuple[0] : NaN
          const yv = typeof tuple[1] === 'number' ? tuple[1] : NaN
          const period = typeof tuple[2] === 'string' ? tuple[2] : ''
          const role = typeof tuple[3] === 'string' ? tuple[3] : ''
          const roleTag =
            role === 'latest'
              ? ' (Latest)'
              : role === 'start'
                ? ' (Start)'
                : role === 'peak'
                  ? ' (Peak)'
                  : ''

          const xText = Number.isFinite(xv) ? formatAxisValueWithUnit(xv, xUnitTrimmed) : '—'
          const yText = Number.isFinite(yv) ? formatAxisValueWithUnit(yv, unitTrimmed) : '—'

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
            `</div>`
          )
        },
      },
      xAxis: {
        type: 'value',
        scale: true,
        axisLine: { lineStyle: { color: '#d9d9d6' } },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: '#efefed', type: 'dashed' } },
        axisLabel: {
          ...font,
          formatter: (val: number) => formatAxisValueWithUnit(val, xUnitTrimmed),
        },
      },
      yAxis: [
        {
          type: 'value',
          scale: true,
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: { lineStyle: { color: '#efefed', type: 'dashed' } },
          axisLabel: {
            ...font,
            formatter: (val: number) => formatAxisValueWithUnit(val, unitTrimmed),
          },
        },
      ],
      series: builtScatterSeries,
    }
  }

  // =========================================================================
  // ARCHETYPES B/C/D: Continuous `xAxis: { type: 'time' }` for Calendar ISO
  // Periods & `type: 'category'` for Discrete / IRF (`h=0..12`) Horizons
  // =========================================================================
  const timeMapping = buildContinuousTimeAxisMapping(chart.categories)
  const useTimeAxis = timeMapping.enabled
  const xCoords: number[] = useTimeAxis
    ? timeMapping.timestamps
    : chart.categories.map((_, i) => i)

  const hasBar =
    (chart.chart_type === 'bar' && visibleSeries.some((s) => !s.type || s.type === 'bar')) ||
    visibleSeries.some(
      (s) => s.type === 'bar' && s.role !== 'band_upper' && s.role !== 'band_lower',
    )
  const secondaryUnitTrimmed = resolveRightAxisUnit(chart, activeLayerIds)
  const zoomable = isZoomable(chart)

  const hasRightAxis =
    visibleSeries.some((s) => s.y_axis_index === 1) ||
    visibleAnnotations.some((a) => a.y_axis_index === 1)

  const nonBandSeries = visibleSeries.filter(
    (s) => s.role !== 'band_lower' && s.role !== 'band_upper',
  )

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

  const topPadding = isMultiSeries || zoomable ? 38 : 18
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

  // 1b. Conditional 2-Line Spread Shading via ECharts 6 registered custom series
  const spreadSeriesA = spreadFillEnabled ? primaryAxis0Lines[0] : undefined
  const spreadSeriesB = spreadFillEnabled ? primaryAxis0Lines[1] : undefined

  if (spreadSeriesA && spreadSeriesB) {
    builtSeries.push(
      buildDifferenceRibbonCustomSeries({
        yAxisIndex: 0,
        xCoords,
        seriesA: spreadSeriesA.data,
        seriesB: spreadSeriesB.data,
      }),
    )
  }

  // 2. Build primary & overlay line/bar/area series
  let overlayColorCounter = 0
  let stackedBarColorCounter = 0
  let netOverlayLineCounter = 0

  const hostIndexByAxis = new Map<number, number>()
  let minAxis0Primary = Infinity
  let maxAxis0Primary = -Infinity

  const mapSeriesScalarData = (arr: Array<number | null>) =>
    useTimeAxis
      ? timeMapping.timestamps.map((ts, i) => [ts, arr[i] ?? null])
      : arr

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
              borderRadius: v !== null && v < 0 ? [0, 0, 2, 2] : [2, 2, 0, 0],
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
            borderRadius: v !== null && v < 0 ? [0, 0, 2, 2] : [2, 2, 0, 0],
          },
        })),
        barMaxWidth: isLightbox ? 32 : 26,
      })
      return
    }

    const showPoints =
      isOverlaidNetLine
        ? chart.categories.length <= 48
        : isPrimarySeries(s) && chart.categories.length <= 24
    const lineType =
      s.line_style ??
      (s.role === 'baseline'
        ? 'dashed'
        : isOverlaidNetLine && netOverlayLineCounter > 1
          ? 'dashed'
          : 'solid')
    const lineWidth = isOverlaidNetLine
      ? isLightbox
        ? 3.1
        : 2.75
      : s.role === 'baseline'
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
        ? `${shortSeriesTag(s.name)} ${formatAxisValueWithUnit(latestFiniteVal, unitTrimmed)}`
        : ''

    builtSeries.push({
      name: s.name,
      type: 'line',
      yAxisIndex,
      z: isOverlaidNetLine ? 5 : isPrimarySeries(s) ? 3 : 2,
      data: mapSeriesScalarData(s.data),
      smooth: false,
      connectNulls: true,
      symbol: showPoints ? 'circle' : 'none',
      symbolSize: isOverlaidNetLine ? (isLightbox ? 7 : 6) : 5,
      lineStyle: { color, width: lineWidth, type: lineType },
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
        effectiveType === 'area' && isPrimarySeries(s) && !spreadFillEnabled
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
    ((minAxis0Primary < 0 && maxAxis0Primary > 0) || (hasBar && minAxis0Primary < 0))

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

  if (effectiveAnnotations.length > 0 && hostIndexByAxis.size > 0) {
    const fallbackHostIdx =
      hostIndexByAxis.get(0) ?? Array.from(hostIndexByAxis.values())[0]!

    type MarkLineItem = Record<string, unknown>
    type MarkAreaPair = [Record<string, unknown>, Record<string, unknown>]
    const markLinesByHost = new Map<number, MarkLineItem[]>()
    const markAreasByHost = new Map<number, MarkAreaPair[]>()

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
        | undefined
      if (target) {
        target.markArea = {
          silent: true,
          data: data as NonNullable<echarts.MarkAreaComponentOption['data']>,
        }
      }
    }
  }

  // 4. Dynamic yAxis[0] + optional yAxis[1]
  // Collect explicit y-axis reference lines (e.g. 100 baseline) so smart bounds keep them visible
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

  const yAxes: echarts.YAXisComponentOption[] = [
    {
      type: 'value',
      scale: !hasBar,
      ...(!hasBar
        ? {
            min: (extent: { min: number; max: number }) =>
              computeSmartYAxisBounds(extent.min, extent.max, explicitY0RefValues)?.min ??
              extent.min,
            max: (extent: { min: number; max: number }) =>
              computeSmartYAxisBounds(extent.min, extent.max, explicitY0RefValues)?.max ??
              extent.max,
          }
        : {}),
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: '#efefed' } },
      axisLabel: {
        ...font,
        formatter: (val: number) => formatAxisValueWithUnit(val, unitTrimmed),
      },
    },
  ]

  if (hasRightAxis) {
    yAxes.push({
      type: 'value',
      position: 'right',
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: {
        ...font,
        color: '#6b6b68',
        formatter: (val: number) => formatAxisValueWithUnit(val, secondaryUnitTrimmed),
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
        data: chart.categories,
        boundaryGap: hasBar,
        axisLine: { lineStyle: { color: '#d9d9d6' } },
        axisTick: { show: false },
        axisLabel: { ...font, hideOverlap: true, width: 96, overflow: 'truncate' },
        splitLine: { show: false },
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
    legend: isMultiSeries
      ? {
          show: true,
          data: legendData,
          type: 'scroll',
          top: 6,
          left: 8,
          right: zoomable ? 72 : 8,
          icon: 'roundRect',
          itemWidth: 12,
          itemHeight: 8,
          textStyle: {
            ...font,
            color: '#4a4a48',
            width: isLightbox ? 240 : 165,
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
        type: 'line',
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
            headerRaw = formatTooltipTimestamp(ts, timeMapping, chart.categories)
            const resolvedIdx = resolveNearestTimeIndex(ts, timeMapping)
            if (resolvedIdx >= 0) {
              dataIdx = resolvedIdx
            }
          }
        }

        const header = escapeHtml(headerRaw)
        const lines: string[] = [
          `<div style="font-weight:600;margin-bottom:4px;color:#1c1c1c;font-family:'IBM Plex Mono',monospace">${header}</div>`,
        ]

        for (const rawItem of items) {
          const item = rawItem as {
            seriesName?: string
            marker?: string
            value?: unknown
          }
          const sName = item.seriesName ?? ''
          if (!sName || sName.startsWith('__band__') || sName === '__spread_fill__') continue

          const yVal = unwrapTooltipYValue(item.value, useTimeAxis)
          const yAxisIdx = seriesYAxisByName.get(sName) ?? 0
          const rowUnit = yAxisIdx === 1 ? secondaryUnitTrimmed : unitTrimmed
          const formatted =
            yVal !== null ? formatAxisValueWithUnit(yVal, rowUnit) : '—'

          lines.push(
            `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;line-height:1.45">` +
              `<span>${item.marker ?? ''}${escapeHtml(sName)}</span>` +
              `<span style="font-family:'IBM Plex Mono',monospace;font-weight:500">${escapeHtml(formatted)}</span>` +
              `</div>`,
          )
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
            const diffColor = diff >= 0 ? '#156551' : '#9e331c'
            const diffSwatch = diff >= 0 ? 'rgba(31,138,112,0.55)' : 'rgba(200,75,49,0.55)'
            const spreadText = `${diffSign}${formatTickNumber(diff)}${unitTrimmed && unitTrimmed !== 'Index = 100' && unitTrimmed.length <= 6 ? ` ${unitTrimmed}` : ''}`
            lines.push(
              `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;line-height:1.45;margin-top:2px;padding-top:2px;border-top:1px solid #efefed;color:${diffColor}">` +
                `<span><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${diffSwatch};margin-right:6px"></span>Spread (A − B)</span>` +
                `<span style="font-family:'IBM Plex Mono',monospace;font-weight:600">${escapeHtml(spreadText)}</span>` +
                `</div>`,
            )
          }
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
                  `<span><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${swatchColor};margin-right:6px"></span>${escapeHtml(band.label)}</span>` +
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

export function isTimeSeriesSyncEligible(chart: ChartPayload): boolean {
  return (
    !isScatterChartPayload(chart) &&
    !isHeatmapChartPayload(chart) &&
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

// Shared global sync group for all continuous `type: 'time'` ECharts instances
// across every open workbench column (enables cross-panel AND cross-column crosshair + tooltip sync).
export const GLOBAL_TIME_SYNC_GROUP = 'macroleak_global_time_sync'

// Timestamp-aware cross-frequency sync group resolver:
// - Connects all continuous `type: 'time'` panels into GLOBAL_TIME_SYNC_GROUP across M/Q/A frequencies and across comparison columns.
// - Keeps non-calendar `type: 'category'` charts (e.g. `h=0..h=12` VAR IRF) isolated from timestamp axes so pointers never jump out-of-range.
export function resolveChartSyncGroupByIndex(
  reportId: string,
  items: SyncCandidateInput[],
): Map<number, string> {
  const finalGroups = new Map<number, string>()
  const catCandidateByIdx = new Map<number, string>()
  const catCounts = new Map<string, number>()

  items.forEach((item, idx) => {
    if (!item.isEChartsActive || !isTimeSeriesSyncEligible(item.chart)) return
    const slicedCats =
      item.slicedCategories ?? prepareChartForView(item.chart, item.horizon, false).chart.categories
    if (slicedCats.length < 2) return

    const mapping = buildContinuousTimeAxisMapping(slicedCats)
    if (mapping.enabled) {
      finalGroups.set(idx, GLOBAL_TIME_SYNC_GROUP)
    } else {
      const startCat = slicedCats[0] ?? ''
      const endCat = slicedCats[slicedCats.length - 1] ?? ''
      const freqTag = inferCategoryFrequencyTag(slicedCats)
      const pgPart = item.chart.panel_group
        ? `pg_${item.chart.panel_group}`
        : `${freqTag}_${startCat}_${endCat}`
      const catGroup = `sync_cat_${reportId}_${pgPart}_${item.horizon}`
      catCandidateByIdx.set(idx, catGroup)
      catCounts.set(catGroup, (catCounts.get(catGroup) ?? 0) + 1)
    }
  })

  for (const [idx, groupId] of catCandidateByIdx.entries()) {
    if ((catCounts.get(groupId) ?? 0) >= 2) {
      finalGroups.set(idx, groupId)
    }
  }
  return finalGroups
}
