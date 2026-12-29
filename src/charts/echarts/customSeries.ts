import type { ChartSeries, SpreadPolarity, WaterfallRole } from '@/api/reports'
import * as echarts from '@/charts/echarts/echarts'
import type { TrendRegimeSpan, TrendSemanticPolarity } from '@/charts/trendRegimes'

export interface SpreadPolarityPalette {
  positiveHex: string
  negativeHex: string
  positiveRibbonFill: string
  negativeRibbonFill: string
  positiveTextHex: string
  negativeTextHex: string
  positiveSwatchFill: string
  negativeSwatchFill: string
}

export function resolveSpreadPolarityPalette(
  polarity?: SpreadPolarity | null,
): SpreadPolarityPalette {
  if (polarity === 'lower_good') {
    return {
      positiveHex: '#c84b31',
      negativeHex: '#1f8a70',
      positiveRibbonFill: 'rgba(200, 75, 49, 0.18)',
      negativeRibbonFill: 'rgba(31, 138, 112, 0.17)',
      positiveTextHex: '#9e331c',
      negativeTextHex: '#156551',
      positiveSwatchFill: 'rgba(200, 75, 49, 0.55)',
      negativeSwatchFill: 'rgba(31, 138, 112, 0.55)',
    }
  }
  if (polarity === 'neutral') {
    return {
      positiveHex: '#1f5aa6',
      negativeHex: '#d9822b',
      positiveRibbonFill: 'rgba(31, 90, 166, 0.16)',
      negativeRibbonFill: 'rgba(217, 130, 43, 0.18)',
      positiveTextHex: '#1b4f94',
      negativeTextHex: '#945412',
      positiveSwatchFill: 'rgba(31, 90, 166, 0.55)',
      negativeSwatchFill: 'rgba(217, 130, 43, 0.55)',
    }
  }
  return {
    positiveHex: '#1f8a70',
    negativeHex: '#c84b31',
    positiveRibbonFill: 'rgba(31, 138, 112, 0.17)',
    negativeRibbonFill: 'rgba(200, 75, 49, 0.18)',
    positiveTextHex: '#156551',
    negativeTextHex: '#9e331c',
    positiveSwatchFill: 'rgba(31, 138, 112, 0.55)',
    negativeSwatchFill: 'rgba(200, 75, 49, 0.55)',
  }
}

export const CUSTOM_SERIES_BAND_RIBBON = 'macroBandRibbon'
export const CUSTOM_SERIES_DIFFERENCE_RIBBON = 'macroDifferenceRibbon'
export const CUSTOM_SERIES_WATERFALL = 'macroWaterfallBridge'
export const CUSTOM_SERIES_TREND_REGIME_BANDS = 'macroTrendRegimeBands'

export interface TrendRegimeStylePalette {
  favorableFill: string
  favorableTopBar: string
  adverseFill: string
  adverseTopBar: string
  contestedFill: string
  contestedHatchStroke: string
  contestedTopBar: string
}

export function resolveTrendRegimeStylePalette(
  polarity: TrendSemanticPolarity = 'higher_good',
  isDark = false,
): TrendRegimeStylePalette {
  if (polarity === 'neutral') {
    return isDark
      ? {
          favorableFill: 'rgba(110, 158, 207, 0.095)',
          favorableTopBar: 'rgba(110, 158, 207, 0.52)',
          adverseFill: 'rgba(218, 161, 65, 0.095)',
          adverseTopBar: 'rgba(218, 161, 65, 0.52)',
          contestedFill: 'rgba(148, 163, 184, 0.038)',
          contestedHatchStroke: 'rgba(148, 163, 184, 0.17)',
          contestedTopBar: 'rgba(148, 163, 184, 0.42)',
        }
      : {
          favorableFill: 'rgba(51, 80, 107, 0.072)',
          favorableTopBar: 'rgba(51, 80, 107, 0.44)',
          adverseFill: 'rgba(180, 105, 14, 0.072)',
          adverseTopBar: 'rgba(180, 105, 14, 0.44)',
          contestedFill: 'rgba(100, 116, 139, 0.035)',
          contestedHatchStroke: 'rgba(100, 116, 139, 0.17)',
          contestedTopBar: 'rgba(100, 116, 139, 0.38)',
        }
  }

  // Mint-sage for macroeconomic improvement, terracotta-crimson for deterioration,
  // and 45-deg architectural diagonal hatch for model disagreement / transition.
  return isDark
    ? {
        favorableFill: 'rgba(78, 184, 131, 0.11)',
        favorableTopBar: 'rgba(78, 184, 131, 0.56)',
        adverseFill: 'rgba(226, 108, 100, 0.105)',
        adverseTopBar: 'rgba(226, 108, 100, 0.54)',
        contestedFill: 'rgba(148, 163, 184, 0.038)',
        contestedHatchStroke: 'rgba(148, 163, 184, 0.17)',
        contestedTopBar: 'rgba(148, 163, 184, 0.42)',
      }
    : {
        favorableFill: 'rgba(18, 158, 122, 0.086)',
        favorableTopBar: 'rgba(13, 105, 95, 0.46)',
        adverseFill: 'rgba(185, 38, 62, 0.076)',
        adverseTopBar: 'rgba(173, 21, 56, 0.44)',
        contestedFill: 'rgba(100, 116, 139, 0.035)',
        contestedHatchStroke: 'rgba(100, 116, 139, 0.17)',
        contestedTopBar: 'rgba(100, 116, 139, 0.38)',
      }
}

export type FanQuantileLevel = 95 | 80 | 50

export function resolveFanBandStyle(
  level: FanQuantileLevel,
  isDark = false,
): { fill: string; swatch: string; z: number; label: string } {
  if (level === 95) {
    return {
      fill: isDark ? 'rgba(96, 152, 230, 0.12)' : 'rgba(31, 90, 166, 0.10)',
      swatch: isDark ? 'rgba(96, 152, 230, 0.32)' : 'rgba(31, 90, 166, 0.28)',
      z: 2,
      label: '95% CI',
    }
  }
  if (level === 80) {
    return {
      fill: isDark ? 'rgba(96, 152, 230, 0.22)' : 'rgba(31, 90, 166, 0.19)',
      swatch: isDark ? 'rgba(96, 152, 230, 0.54)' : 'rgba(31, 90, 166, 0.48)',
      z: 3,
      label: '80% CI',
    }
  }
  return {
    fill: isDark ? 'rgba(96, 152, 230, 0.34)' : 'rgba(31, 90, 166, 0.30)',
    swatch: isDark ? 'rgba(96, 152, 230, 0.78)' : 'rgba(31, 90, 166, 0.72)',
    z: 4,
    label: '50% CI',
  }
}

export const BAND_STYLES = [
  { fill: 'rgba(31, 90, 166, 0.14)', swatch: 'rgba(31, 90, 166, 0.45)' },
  { fill: 'rgba(31, 138, 112, 0.16)', swatch: 'rgba(31, 138, 112, 0.48)' },
  { fill: 'rgba(109, 76, 148, 0.14)', swatch: 'rgba(109, 76, 148, 0.45)' },
  { fill: 'rgba(217, 130, 43, 0.15)', swatch: 'rgba(217, 130, 43, 0.45)' },
] as const

export function resolveBandStyle(
  layerId: string | null,
  bandKey: string,
  bandIdx: number,
): { fill: string; swatch: string } {
  const id = (layerId || bandKey).toLowerCase()
  if (id.includes('iqr')) {
    return BAND_STYLES[1]
  }
  if (id.includes('rolling') || id.includes('bollinger') || id.includes('ci') || id.includes('irf')) {
    return BAND_STYLES[0]
  }
  return BAND_STYLES[bandIdx % BAND_STYLES.length] ?? BAND_STYLES[0]
}

interface CartesianCoordRect {
  x: number
  y: number
  width: number
  height: number
}

interface BandRibbonPayload {
  xCoords?: number[]
  lower?: Array<number | null>
  upper?: Array<number | null>
  fill?: string
  fanLevel?: FanQuantileLevel
}

interface DifferenceRibbonPayload {
  xCoords?: number[]
  seriesA?: Array<number | null>
  seriesB?: Array<number | null>
  positiveFill?: string
  negativeFill?: string
}

export interface WaterfallBridgeStep {
  index: number
  category: string
  seriesName: string
  role: WaterfallRole
  rawValue: number | null
  y0: number
  y1: number
  runningTotal: number
  prevRunningTotal: number
  valid: boolean
  labelText: string
}

export interface WaterfallStylePalette {
  startFill: string
  startStroke: string
  positiveFill: string
  positiveStroke: string
  negativeFill: string
  negativeStroke: string
  subtotalFill: string
  subtotalStroke: string
  totalFill: string
  totalStroke: string
  connectorColor: string
  anchorLabelColor: string
  positiveLabelColor: string
  negativeLabelColor: string
}

export function resolveWaterfallStylePalette(
  polarity?: SpreadPolarity | null,
  isDark = false,
): WaterfallStylePalette {
  const invertDelta = polarity === 'lower_good'
  const emeraldFill = isDark ? '#4eb883' : '#1f8a70'
  const emeraldStroke = isDark ? '#6ee7b7' : '#156551'
  const emeraldText = isDark ? '#6ee7b7' : '#156551'
  const rustFill = isDark ? '#e26c64' : '#c84b31'
  const rustStroke = isDark ? '#fca5a5' : '#9e331c'
  const rustText = isDark ? '#f88b84' : '#9e331c'

  return {
    startFill: isDark ? '#64748b' : '#475569',
    startStroke: isDark ? '#94a3b8' : '#1e293b',
    positiveFill: invertDelta ? rustFill : emeraldFill,
    positiveStroke: invertDelta ? rustStroke : emeraldStroke,
    negativeFill: invertDelta ? emeraldFill : rustFill,
    negativeStroke: invertDelta ? emeraldStroke : rustStroke,
    subtotalFill: isDark ? '#7c8ba1' : '#475569',
    subtotalStroke: isDark ? '#cbd5e1' : '#1e293b',
    totalFill: isDark ? '#94a3b8' : '#334155',
    totalStroke: isDark ? '#e2e8f0' : '#0f172a',
    connectorColor: isDark ? '#6b7280' : '#64748b',
    anchorLabelColor: isDark ? '#ececec' : '#101b27',
    positiveLabelColor: invertDelta ? rustText : emeraldText,
    negativeLabelColor: invertDelta ? emeraldText : rustText,
  }
}

function inferWaterfallRoleFromIndex(
  idx: number,
  total: number,
  categoryLabel: string,
): WaterfallRole {
  if (total <= 1) return 'total'
  if (idx === 0) return 'start'
  if (idx === total - 1) return 'total'
  if (/\b(?:sub[-\s]?total|interim)\b|промежуточ/i.test(categoryLabel)) {
    return 'subtotal'
  }
  return 'delta'
}

function formatWaterfallStepLabel(val: number, role: WaterfallRole): string {
  const abs = Math.abs(val)
  const digits = abs >= 100 ? 1 : 2
  const formatted = val.toFixed(digits)
  if (role === 'delta' && val > 0) {
    return `+${formatted}`
  }
  return formatted
}

export function computeWaterfallBridgeSteps(
  categories: string[],
  waterfallSeries: ChartSeries[],
): { categories: string[]; steps: WaterfallBridgeStep[] } {
  if (waterfallSeries.length === 0) {
    return { categories, steps: [] }
  }

  // Case (b2): single-observation multi-series encoding where each series represents one bridge step
  if (
    categories.length <= 1 &&
    waterfallSeries.length > 1 &&
    waterfallSeries.every((s) => s.data.length <= 1)
  ) {
    const stepCats = waterfallSeries.map((s) => s.name)
    let running = 0
    const steps: WaterfallBridgeStep[] = waterfallSeries.map((s, idx) => {
      const role = s.waterfall_role ?? inferWaterfallRoleFromIndex(idx, waterfallSeries.length, s.name)
      const raw = s.data[0]
      const isFiniteVal = typeof raw === 'number' && Number.isFinite(raw)
      const prevRunning = running
      if (!isFiniteVal && role !== 'subtotal' && role !== 'total') {
        return {
          index: idx,
          category: s.name,
          seriesName: s.name,
          role,
          rawValue: null,
          y0: prevRunning,
          y1: prevRunning,
          runningTotal: prevRunning,
          prevRunningTotal: prevRunning,
          valid: false,
          labelText: '',
        }
      }
      let y0 = 0
      let y1 = 0
      let labelNum = 0
      if (role === 'start') {
        const v = isFiniteVal ? raw : 0
        y0 = 0
        y1 = v
        running = v
        labelNum = v
      } else if (role === 'delta') {
        const v = isFiniteVal ? raw : 0
        y0 = prevRunning
        y1 = prevRunning + v
        running = y1
        labelNum = v
      } else {
        const v = isFiniteVal ? raw : prevRunning
        y0 = 0
        y1 = v
        running = v
        labelNum = v
      }
      return {
        index: idx,
        category: s.name,
        seriesName: s.name,
        role,
        rawValue: isFiniteVal ? raw : y1,
        y0,
        y1,
        runningTotal: running,
        prevRunningTotal: prevRunning,
        valid: true,
        labelText: formatWaterfallStepLabel(labelNum, role),
      }
    })
    return { categories: stepCats, steps }
  }

  const totalCats = categories.length
  let running = 0
  const steps: WaterfallBridgeStep[] = []

  for (let i = 0; i < totalCats; i += 1) {
    const cat = categories[i] ?? `${i + 1}`
    const prevRunning = running

    if (waterfallSeries.length === 1) {
      const only = waterfallSeries[0]!
      const raw = only.data[i]
      const isFiniteVal = typeof raw === 'number' && Number.isFinite(raw)
      const role: WaterfallRole =
        totalCats === 1
          ? (only.waterfall_role ?? 'total')
          : inferWaterfallRoleFromIndex(i, totalCats, cat)

      if (!isFiniteVal) {
        steps.push({
          index: i,
          category: cat,
          seriesName: only.name,
          role,
          rawValue: null,
          y0: prevRunning,
          y1: prevRunning,
          runningTotal: prevRunning,
          prevRunningTotal: prevRunning,
          valid: false,
          labelText: '',
        })
        continue
      }

      let y0 = 0
      let y1 = 0
      if (role === 'start') {
        y0 = 0
        y1 = raw
        running = raw
      } else if (role === 'delta') {
        y0 = prevRunning
        y1 = prevRunning + raw
        running = y1
      } else {
        y0 = 0
        y1 = raw
        running = raw
      }

      steps.push({
        index: i,
        category: cat,
        seriesName: only.name,
        role,
        rawValue: raw,
        y0,
        y1,
        runningTotal: running,
        prevRunningTotal: prevRunning,
        valid: true,
        labelText: formatWaterfallStepLabel(raw, role),
      })
      continue
    }

    // Multi-series waterfall across categories
    const finiteEntries = waterfallSeries
      .map((s) => ({ series: s, val: s.data[i] }))
      .filter((e): e is { series: ChartSeries; val: number } => typeof e.val === 'number' && Number.isFinite(e.val))

    if (finiteEntries.length === 0) {
      const fallbackRole = inferWaterfallRoleFromIndex(i, totalCats, cat)
      steps.push({
        index: i,
        category: cat,
        seriesName: waterfallSeries[0]?.name ?? '',
        role: fallbackRole,
        rawValue: null,
        y0: prevRunning,
        y1: prevRunning,
        runningTotal: prevRunning,
        prevRunningTotal: prevRunning,
        valid: false,
        labelText: '',
      })
      continue
    }

    let chosenRole: WaterfallRole
    let chosenVal: number
    let chosenName: string

    if (finiteEntries.length === 1) {
      const entry = finiteEntries[0]!
      chosenRole = entry.series.waterfall_role ?? inferWaterfallRoleFromIndex(i, totalCats, cat)
      chosenVal = entry.val
      chosenName = entry.series.name
    } else {
      const nonZero = finiteEntries.filter((e) => Math.abs(e.val) > 1e-12)
      if (nonZero.length === 1) {
        const entry = nonZero[0]!
        chosenRole = entry.series.waterfall_role ?? inferWaterfallRoleFromIndex(i, totalCats, cat)
        chosenVal = entry.val
        chosenName = entry.series.name
      } else if (
        nonZero.length > 1 &&
        nonZero.every((e) => (e.series.waterfall_role ?? 'delta') === 'delta')
      ) {
        chosenRole = 'delta'
        chosenVal = nonZero.reduce((acc, e) => acc + e.val, 0)
        chosenName = nonZero.map((e) => e.series.name).join(' + ')
      } else {
        const expectedRole = inferWaterfallRoleFromIndex(i, totalCats, cat)
        const byExpected =
          nonZero.find((e) => e.series.waterfall_role === expectedRole) ??
          finiteEntries.find((e) => e.series.waterfall_role === expectedRole) ??
          nonZero[0] ??
          finiteEntries[0]!
        chosenRole = byExpected.series.waterfall_role ?? expectedRole
        chosenVal = byExpected.val
        chosenName = byExpected.series.name
      }
    }

    let y0 = 0
    let y1 = 0
    if (chosenRole === 'start') {
      y0 = 0
      y1 = chosenVal
      running = chosenVal
    } else if (chosenRole === 'delta') {
      y0 = prevRunning
      y1 = prevRunning + chosenVal
      running = y1
    } else {
      y0 = 0
      y1 = chosenVal
      running = chosenVal
    }

    steps.push({
      index: i,
      category: cat,
      seriesName: chosenName,
      role: chosenRole,
      rawValue: chosenVal,
      y0,
      y1,
      runningTotal: running,
      prevRunningTotal: prevRunning,
      valid: true,
      labelText: formatWaterfallStepLabel(chosenVal, chosenRole),
    })
  }

  return { categories, steps }
}

interface WaterfallBridgePayload {
  waterfallSteps?: WaterfallBridgeStep[]
  stylePalette?: WaterfallStylePalette
  isLightbox?: boolean
  compactSuffix?: string
}

const renderBandRibbonItem: echarts.CustomSeriesRenderItem = (params, api) => {
  if (params.context.drawn) return null
  params.context.drawn = true

  const payload = (params.itemPayload ?? {}) as BandRibbonPayload
  const xCoords = payload.xCoords ?? []
  const lowerArr = payload.lower ?? []
  const upperArr = payload.upper ?? []
  const fill = payload.fill ?? 'rgba(31, 90, 166, 0.14)'
  if (xCoords.length === 0) return null

  const coordSys = params.coordSys as unknown as CartesianCoordRect
  const children: Array<{
    type: 'polygon'
    shape: { points: number[][] }
    style: { fill: string }
    silent: boolean
  }> = []

  const pushSegment = (startIdx: number, endIdx: number) => {
    if (endIdx < startIdx) return
    const upperPts: number[][] = []
    const lowerPts: number[][] = []
    for (let k = startIdx; k <= endIdx; k += 1) {
      const xv = xCoords[k]
      const lo = lowerArr[k]
      const hi = upperArr[k]
      if (
        typeof xv !== 'number' ||
        !Number.isFinite(xv) ||
        typeof lo !== 'number' ||
        !Number.isFinite(lo) ||
        typeof hi !== 'number' ||
        !Number.isFinite(hi)
      ) {
        continue
      }
      upperPts.push(api.coord([xv, hi]))
      lowerPts.push(api.coord([xv, lo]))
    }
    if (upperPts.length === 0) return

    const firstUpper = upperPts[0]
    const firstLower = lowerPts[0]
    const rawPts =
      upperPts.length === 1 && firstUpper && firstLower
        ? [
            [firstUpper[0]! - 2, firstUpper[1]!],
            [firstUpper[0]! + 2, firstUpper[1]!],
            [firstLower[0]! + 2, firstLower[1]!],
            [firstLower[0]! - 2, firstLower[1]!],
          ]
        : [...upperPts, ...lowerPts.reverse()]

    const clipped = echarts.graphic.clipPointsByRect(rawPts, coordSys)
    if (clipped && clipped.length >= 3) {
      children.push({
        type: 'polygon',
        shape: { points: clipped },
        style: { fill },
        silent: true,
      })
    }
  }

  let segStart = -1
  for (let i = 0; i < xCoords.length; i += 1) {
    const lo = lowerArr[i]
    const hi = upperArr[i]
    const valid =
      typeof lo === 'number' &&
      Number.isFinite(lo) &&
      typeof hi === 'number' &&
      Number.isFinite(hi)
    if (valid && segStart === -1) {
      segStart = i
    } else if (!valid && segStart !== -1) {
      pushSegment(segStart, i - 1)
      segStart = -1
    }
  }
  if (segStart !== -1) {
    pushSegment(segStart, xCoords.length - 1)
  }

  if (children.length === 0) return null
  return {
    type: 'group',
    children,
  }
}

const renderDifferenceRibbonItem: echarts.CustomSeriesRenderItem = (params, api) => {
  if (params.context.drawn) return null
  params.context.drawn = true

  const payload = (params.itemPayload ?? {}) as DifferenceRibbonPayload
  const xCoords = payload.xCoords ?? []
  const aArr = payload.seriesA ?? []
  const bArr = payload.seriesB ?? []
  const positiveFill = payload.positiveFill ?? 'rgba(31, 138, 112, 0.17)'
  const negativeFill = payload.negativeFill ?? 'rgba(200, 75, 49, 0.18)'
  if (xCoords.length < 2) return null

  const coordSys = params.coordSys as unknown as CartesianCoordRect
  const children: Array<{
    type: 'polygon'
    shape: { points: number[][] }
    style: { fill: string }
    silent: boolean
  }> = []

  const emitPolygon = (dataCoords: Array<[number, number]>, fill: string) => {
    const pxPts = dataCoords.map((pt) => api.coord(pt))
    const clipped = echarts.graphic.clipPointsByRect(pxPts, coordSys)
    if (clipped && clipped.length >= 3) {
      children.push({
        type: 'polygon',
        shape: { points: clipped },
        style: { fill },
        silent: true,
      })
    }
  }

  for (let k = 0; k < xCoords.length - 1; k += 1) {
    const x0 = xCoords[k]
    const x1 = xCoords[k + 1]
    const a0 = aArr[k]
    const b0 = bArr[k]
    const a1 = aArr[k + 1]
    const b1 = bArr[k + 1]
    if (
      typeof x0 !== 'number' ||
      !Number.isFinite(x0) ||
      typeof x1 !== 'number' ||
      !Number.isFinite(x1) ||
      typeof a0 !== 'number' ||
      !Number.isFinite(a0) ||
      typeof b0 !== 'number' ||
      !Number.isFinite(b0) ||
      typeof a1 !== 'number' ||
      !Number.isFinite(a1) ||
      typeof b1 !== 'number' ||
      !Number.isFinite(b1)
    ) {
      continue
    }

    const d0 = a0 - b0
    const d1 = a1 - b1

    if ((d0 >= 0 && d1 >= 0) || (d0 <= 0 && d1 <= 0)) {
      const fill = d0 + d1 >= 0 ? positiveFill : negativeFill
      emitPolygon(
        [
          [x0, a0],
          [x1, a1],
          [x1, b1],
          [x0, b0],
        ],
        fill,
      )
    } else {
      // Exact linear zero-crossing intersection where A(x) === B(x) on continuous time or category X
      const t = d0 / (d0 - d1)
      const xCross = x0 + t * (x1 - x0)
      const yCross = a0 + t * (a1 - a0)
      emitPolygon(
        [
          [x0, a0],
          [xCross, yCross],
          [x0, b0],
        ],
        d0 > 0 ? positiveFill : negativeFill,
      )
      emitPolygon(
        [
          [xCross, yCross],
          [x1, a1],
          [x1, b1],
        ],
        d1 > 0 ? positiveFill : negativeFill,
      )
    }
  }

  if (children.length === 0) return null
  return {
    type: 'group',
    children,
  }
}

const renderWaterfallBridgeItem: echarts.CustomSeriesRenderItem = (params, api) => {
  const payload = (params.itemPayload ?? {}) as WaterfallBridgePayload
  const steps = payload.waterfallSteps ?? []
  const idx = params.dataIndex
  const step = steps[idx]
  if (!step || !step.valid) return null

  const pal = payload.stylePalette ?? resolveWaterfallStylePalette('neutral', false)
  const isLightbox = Boolean(payload.isLightbox)
  const coordSys = params.coordSys as unknown as CartesianCoordRect

  const ptLow = api.coord([idx, step.y0])
  const ptHigh = api.coord([idx, step.y1])
  const cx = ptLow[0]
  const y0Px = ptLow[1]
  const y1Px = ptHigh[1]
  if (
    typeof cx !== 'number' ||
    typeof y0Px !== 'number' ||
    typeof y1Px !== 'number' ||
    !Number.isFinite(cx) ||
    !Number.isFinite(y0Px) ||
    !Number.isFinite(y1Px)
  ) {
    return null
  }

  const categoryBandPx =
    steps.length > 1
      ? Math.abs((api.coord([Math.min(idx + 1, steps.length - 1), 0])[0] ?? cx) -
          (api.coord([Math.max(0, idx - 1), 0])[0] ?? cx)) /
        (idx > 0 && idx < steps.length - 1 ? 2 : 1)
      : coordSys.width * 0.4
  const maxBarW = isLightbox ? 54 : 42
  const barWidth = Math.max(12, Math.min(maxBarW, categoryBandPx * 0.56))
  const halfBarW = barWidth / 2

  let fill = pal.startFill
  let stroke = pal.startStroke
  let labelColor = pal.anchorLabelColor

  if (step.role === 'delta') {
    const delta = step.rawValue ?? 0
    if (delta >= 0) {
      fill = pal.positiveFill
      stroke = pal.positiveStroke
      labelColor = pal.positiveLabelColor
    } else {
      fill = pal.negativeFill
      stroke = pal.negativeStroke
      labelColor = pal.negativeLabelColor
    }
  } else if (step.role === 'subtotal') {
    fill = pal.subtotalFill
    stroke = pal.subtotalStroke
    labelColor = pal.anchorLabelColor
  } else if (step.role === 'total') {
    fill = pal.totalFill
    stroke = pal.totalStroke
    labelColor = pal.anchorLabelColor
  }

  const topPx = Math.min(y0Px, y1Px)
  const botPx = Math.max(y0Px, y1Px)
  const rawHeight = Math.max(1.5, botPx - topPx)

  const clippedRect = echarts.graphic.clipRectByRect(
    {
      x: cx - halfBarW,
      y: topPx,
      width: barWidth,
      height: rawHeight,
    },
    coordSys,
  )

  type WaterfallGraphicChild =
    | {
        type: 'rect'
        shape: { x: number; y: number; width: number; height: number }
        style: { fill: string; stroke: string; lineWidth: number }
        z2?: number
      }
    | {
        type: 'line'
        shape: { x1: number; y1: number; x2: number; y2: number }
        style: { stroke: string; lineWidth: number; lineDash: number[] }
        silent: boolean
        z2?: number
      }
    | {
        type: 'text'
        style: {
          text: string
          x: number
          y: number
          fill: string
          font: string
          textAlign: 'center'
          textVerticalAlign: 'top' | 'bottom'
        }
        silent: boolean
        z2?: number
      }

  const children: WaterfallGraphicChild[] = []

  if (clippedRect && clippedRect.width > 0 && clippedRect.height > 0) {
    children.push({
      type: 'rect',
      shape: {
        x: clippedRect.x,
        y: clippedRect.y,
        width: clippedRect.width,
        height: clippedRect.height,
      },
      style: {
        fill,
        stroke,
        lineWidth: 1,
      },
      z2: 3,
    })
  }

  // Direct crisp value label (+0.45, -0.80, 2.15) above/below bar
  const isDownward =
    step.role === 'delta' ? (step.rawValue ?? 0) < 0 : step.y1 < 0
  const labelY = isDownward ? botPx + 5 : topPx - 5
  if (
    step.labelText &&
    cx >= coordSys.x - 4 &&
    cx <= coordSys.x + coordSys.width + 4 &&
    labelY >= coordSys.y - 18 &&
    labelY <= coordSys.y + coordSys.height + 18
  ) {
    const suffix = payload.compactSuffix ?? ''
    children.push({
      type: 'text',
      style: {
        text: `${step.labelText}${suffix}`,
        x: cx,
        y: labelY,
        fill: labelColor,
        font: `600 ${isLightbox ? 11 : 10}px "JetBrains Mono", monospace`,
        textAlign: 'center',
        textVerticalAlign: isDownward ? 'top' : 'bottom',
      },
      silent: true,
      z2: 5,
    })
  }

  // 1px dashed horizontal step-connector hairline from (x_i + halfBarW, R_i) to (x_{i+1} - halfBarW, R_i)
  let nextValidStep: WaterfallBridgeStep | undefined
  for (let nextIdx = idx + 1; nextIdx < steps.length; nextIdx += 1) {
    if (steps[nextIdx]?.valid) {
      nextValidStep = steps[nextIdx]
      break
    }
  }
  if (nextValidStep) {
    const nextPt = api.coord([nextValidStep.index, step.runningTotal])
    const nextCx = nextPt[0]
    const connY = nextPt[1]
    if (
      typeof nextCx === 'number' &&
      typeof connY === 'number' &&
      Number.isFinite(nextCx) &&
      Number.isFinite(connY)
    ) {
      const x1 = Math.max(coordSys.x, cx + halfBarW)
      const x2 = Math.min(coordSys.x + coordSys.width, nextCx - halfBarW)
      if (
        x2 > x1 + 1 &&
        connY >= coordSys.y &&
        connY <= coordSys.y + coordSys.height
      ) {
        children.push({
          type: 'line',
          shape: {
            x1,
            y1: connY,
            x2,
            y2: connY,
          },
          style: {
            stroke: pal.connectorColor,
            lineWidth: 1,
            lineDash: [3, 3],
          },
          silent: true,
          z2: 2,
        })
      }
    }
  }

  if (children.length === 0) return null
  return {
    type: 'group',
    children,
  }
}

interface TrendRegimeBandsPayload {
  regimeSpans?: TrendRegimeSpan[]
  polarity?: TrendSemanticPolarity
  regimeStylePalette?: TrendRegimeStylePalette
}

const renderTrendRegimeBandsItem: echarts.CustomSeriesRenderItem = (params, api) => {
  if (params.context.drawn) return null
  params.context.drawn = true

  const payload = (params.itemPayload ?? {}) as TrendRegimeBandsPayload
  const spans = payload.regimeSpans ?? []
  if (spans.length === 0) return null

  const pal =
    payload.regimeStylePalette ??
    resolveTrendRegimeStylePalette(payload.polarity ?? 'higher_good', false)
  const coordSys = params.coordSys as unknown as CartesianCoordRect
  if (!coordSys || coordSys.width <= 1 || coordSys.height <= 1) return null

  const gridLeft = coordSys.x
  const gridRight = coordSys.x + coordSys.width
  const gridTop = coordSys.y
  const gridBottom = coordSys.y + coordSys.height

  const children: Array<Record<string, unknown>> = []
  const hatchStep = 8.5
  const globalPhaseAnchor = gridLeft + gridTop

  for (const sp of spans) {
    const px0 = api.coord([sp.xStart, 0])[0] ?? gridLeft
    const px1 = api.coord([sp.xEnd, 0])[0] ?? gridRight
    const x0 = Math.max(gridLeft, Math.min(px0, px1))
    const x1 = Math.min(gridRight, Math.max(px0, px1))
    const w = x1 - x0
    if (w < 0.75) continue

    const bgFill =
      sp.kind === 'favorable'
        ? pal.favorableFill
        : sp.kind === 'adverse'
          ? pal.adverseFill
          : pal.contestedFill
    const topBarFill =
      sp.kind === 'favorable'
        ? pal.favorableTopBar
        : sp.kind === 'adverse'
          ? pal.adverseTopBar
          : pal.contestedTopBar

    children.push({
      type: 'rect',
      shape: {
        x: x0,
        y: gridTop,
        width: w,
        height: coordSys.height,
      },
      style: { fill: bgFill },
      silent: true,
      z2: 0,
    })

    if (sp.kind === 'contested') {
      // Exact vector +45-deg diagonal hatch (x + y = c) clipped analytically to [x0, x1] x [gridTop, gridBottom]
      const cMin = x0 + gridTop
      const cMax = x1 + gridBottom
      const firstK = Math.ceil((cMin - globalPhaseAnchor) / hatchStep)
      for (let c = globalPhaseAnchor + firstK * hatchStep; c <= cMax; c += hatchStep) {
        const segX0 = Math.max(x0, c - gridBottom)
        const segX1 = Math.min(x1, c - gridTop)
        if (segX1 > segX0 + 0.5) {
          children.push({
            type: 'line',
            shape: {
              x1: segX0,
              y1: c - segX0,
              x2: segX1,
              y2: c - segX1,
            },
            style: {
              stroke: pal.contestedHatchStroke,
              lineWidth: 1,
            },
            silent: true,
            z2: 1,
          })
        }
      }
    }

    // Crisp 2px top regime rule along upper plot border
    children.push({
      type: 'rect',
      shape: {
        x: x0,
        y: gridTop,
        width: w,
        height: 2,
      },
      style: { fill: topBarFill },
      silent: true,
      z2: 2,
    })
  }

  if (children.length === 0) return null
  return {
    type: 'group',
    children: children as unknown as echarts.CustomSeriesRenderItemReturn extends {
      children?: infer C
    }
      ? C
      : never,
  }
}

let customSeriesRegistered = false

export function registerMacroCustomSeries(): void {
  if (customSeriesRegistered) return
  echarts.registerCustomSeries(CUSTOM_SERIES_BAND_RIBBON, renderBandRibbonItem)
  echarts.registerCustomSeries(CUSTOM_SERIES_DIFFERENCE_RIBBON, renderDifferenceRibbonItem)
  echarts.registerCustomSeries(CUSTOM_SERIES_WATERFALL, renderWaterfallBridgeItem)
  echarts.registerCustomSeries(CUSTOM_SERIES_TREND_REGIME_BANDS, renderTrendRegimeBandsItem)
  customSeriesRegistered = true
}

export function ensureEconometricCustomSeriesRegistered(): void {
  registerMacroCustomSeries()
}

export interface BuildBandRibbonOptions {
  key: string
  name?: string
  yAxisIndex: number
  xCoords: number[]
  lower: Array<number | null>
  upper: Array<number | null>
  fill: string
  swatch?: string
  z?: number
  fanLevel?: FanQuantileLevel
}

export function buildBandRibbonCustomSeries(
  opts: BuildBandRibbonOptions,
): echarts.CustomSeriesOption {
  registerMacroCustomSeries()
  const customData = opts.xCoords.map((xv, i) => [
    xv,
    typeof opts.lower[i] === 'number' && Number.isFinite(opts.lower[i]) ? opts.lower[i] : null,
    typeof opts.upper[i] === 'number' && Number.isFinite(opts.upper[i]) ? opts.upper[i] : null,
  ])

  return {
    name: opts.name ?? `__band__${opts.key}`,
    type: 'custom',
    yAxisIndex: opts.yAxisIndex,
    coordinateSystem: 'cartesian2d',
    silent: true,
    z: opts.z ?? 1,
    tooltip: { show: false },
    itemStyle: opts.swatch ? { color: opts.swatch } : undefined,
    encode: { x: 0, y: [1, 2] },
    data: customData,
    renderItem: CUSTOM_SERIES_BAND_RIBBON as unknown as echarts.CustomSeriesRenderItem,
    itemPayload: {
      xCoords: opts.xCoords,
      lower: opts.lower,
      upper: opts.upper,
      fill: opts.fill,
      ...(opts.fanLevel ? { fanLevel: opts.fanLevel } : {}),
    },
  }
}

export interface BuildDifferenceRibbonOptions {
  yAxisIndex?: number
  xCoords: number[]
  seriesA: Array<number | null>
  seriesB: Array<number | null>
  spreadPolarity?: SpreadPolarity | null
  positiveFill?: string
  negativeFill?: string
}

export function buildDifferenceRibbonCustomSeries(
  opts: BuildDifferenceRibbonOptions,
): echarts.CustomSeriesOption {
  registerMacroCustomSeries()
  const palette = resolveSpreadPolarityPalette(opts.spreadPolarity)
  const customData = opts.xCoords.map((xv, i) => [
    xv,
    typeof opts.seriesA[i] === 'number' && Number.isFinite(opts.seriesA[i])
      ? opts.seriesA[i]
      : null,
    typeof opts.seriesB[i] === 'number' && Number.isFinite(opts.seriesB[i])
      ? opts.seriesB[i]
      : null,
  ])

  return {
    name: '__spread_fill__',
    type: 'custom',
    yAxisIndex: opts.yAxisIndex ?? 0,
    coordinateSystem: 'cartesian2d',
    silent: true,
    z: 1.5,
    tooltip: { show: false },
    encode: { x: 0, y: [1, 2] },
    data: customData,
    renderItem: CUSTOM_SERIES_DIFFERENCE_RIBBON as unknown as echarts.CustomSeriesRenderItem,
    itemPayload: {
      xCoords: opts.xCoords,
      seriesA: opts.seriesA,
      seriesB: opts.seriesB,
      positiveFill: opts.positiveFill ?? palette.positiveRibbonFill,
      negativeFill: opts.negativeFill ?? palette.negativeRibbonFill,
    },
  }
}

export interface BuildWaterfallCustomSeriesOptions {
  name: string
  steps: WaterfallBridgeStep[]
  spreadPolarity?: SpreadPolarity | null
  isDark?: boolean
  isLightbox?: boolean
  compactSuffix?: string
}

export function buildWaterfallCustomSeries(
  opts: BuildWaterfallCustomSeriesOptions,
): echarts.CustomSeriesOption {
  registerMacroCustomSeries()
  const stylePalette = resolveWaterfallStylePalette(opts.spreadPolarity, Boolean(opts.isDark))
  const customData = opts.steps.map((st) => [
    st.index,
    st.valid ? st.y0 : null,
    st.valid ? st.y1 : null,
    st.valid ? st.rawValue : null,
  ])

  return {
    name: opts.name,
    type: 'custom',
    yAxisIndex: 0,
    coordinateSystem: 'cartesian2d',
    silent: false,
    z: 3,
    itemStyle: { color: stylePalette.totalFill },
    encode: { x: 0, y: [1, 2] },
    data: customData,
    renderItem: CUSTOM_SERIES_WATERFALL as unknown as echarts.CustomSeriesRenderItem,
    itemPayload: {
      waterfallSteps: opts.steps,
      stylePalette,
      isLightbox: Boolean(opts.isLightbox),
      compactSuffix: opts.compactSuffix ?? '',
    },
  }
}

export interface BuildTrendRegimeCustomSeriesOptions {
  xCoords: number[]
  spans: TrendRegimeSpan[]
  polarity: TrendSemanticPolarity
  isDark?: boolean
}

export function buildTrendRegimeCustomSeries(
  opts: BuildTrendRegimeCustomSeriesOptions,
): echarts.CustomSeriesOption {
  registerMacroCustomSeries()
  const regimeStylePalette = resolveTrendRegimeStylePalette(opts.polarity, Boolean(opts.isDark))

  return {
    name: '__trend_regime_bg__',
    type: 'custom',
    yAxisIndex: 0,
    coordinateSystem: 'cartesian2d',
    silent: true,
    z: 0.4,
    tooltip: { show: false },
    encode: { x: 0, y: [] },
    data: opts.xCoords.map((xv) => [xv]),
    renderItem: CUSTOM_SERIES_TREND_REGIME_BANDS as unknown as echarts.CustomSeriesRenderItem,
    itemPayload: {
      regimeSpans: opts.spans,
      polarity: opts.polarity,
      regimeStylePalette,
    },
  }
}
