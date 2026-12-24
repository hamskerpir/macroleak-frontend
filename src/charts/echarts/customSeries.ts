import type { SpreadPolarity } from '@/api/reports'
import * as echarts from '@/charts/echarts/echarts'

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
}

interface DifferenceRibbonPayload {
  xCoords?: number[]
  seriesA?: Array<number | null>
  seriesB?: Array<number | null>
  positiveFill?: string
  negativeFill?: string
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

let customSeriesRegistered = false

export function ensureEconometricCustomSeriesRegistered(): void {
  if (customSeriesRegistered) return
  echarts.registerCustomSeries(CUSTOM_SERIES_BAND_RIBBON, renderBandRibbonItem)
  echarts.registerCustomSeries(CUSTOM_SERIES_DIFFERENCE_RIBBON, renderDifferenceRibbonItem)
  customSeriesRegistered = true
}

export interface BuildBandRibbonOptions {
  key: string
  yAxisIndex: number
  xCoords: number[]
  lower: Array<number | null>
  upper: Array<number | null>
  fill: string
}

export function buildBandRibbonCustomSeries(
  opts: BuildBandRibbonOptions,
): echarts.CustomSeriesOption {
  ensureEconometricCustomSeriesRegistered()
  const customData = opts.xCoords.map((xv, i) => [
    xv,
    typeof opts.lower[i] === 'number' && Number.isFinite(opts.lower[i]) ? opts.lower[i] : null,
    typeof opts.upper[i] === 'number' && Number.isFinite(opts.upper[i]) ? opts.upper[i] : null,
  ])

  return {
    name: `__band__${opts.key}`,
    type: 'custom',
    yAxisIndex: opts.yAxisIndex,
    coordinateSystem: 'cartesian2d',
    silent: true,
    z: 1,
    tooltip: { show: false },
    encode: { x: 0, y: [1, 2] },
    data: customData,
    renderItem: CUSTOM_SERIES_BAND_RIBBON as unknown as echarts.CustomSeriesRenderItem,
    itemPayload: {
      xCoords: opts.xCoords,
      lower: opts.lower,
      upper: opts.upper,
      fill: opts.fill,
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
  ensureEconometricCustomSeriesRegistered()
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
