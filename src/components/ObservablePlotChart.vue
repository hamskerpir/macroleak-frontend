<script lang="ts">
import * as Plot from '@observablehq/plot'
import type { ChartPayload, ChartSeries, SpreadPolarity } from '@/api/reports'
import {
  computeSmartYAxisBounds,
  formatAxisTickWithUnit,
  formatAxisValueWithUnit,
  formatTickNumber,
  isPrimarySeries,
  resolveForecastBoundarySpan,
  shortSeriesTag,
} from '@/charts/echarts/buildOption'
import {
  isIrfHorizonCategories,
  isObservablePlotCompatible,
  resolveDefaultRenderEngine,
  type ChartRenderEngine,
} from '@/charts/plotCompat'
import { parseIsoPeriodToDate } from '@/charts/echarts/timeAxis'
import {
  MACROLEAK_TYPOGRAPHY,
  getActiveThemeMode,
  getActiveThemePalette,
  type MacroleakThemePalette,
} from '@/composables/useTheme'

export {
  isIrfHorizonCategories,
  isObservablePlotCompatible,
  resolveDefaultRenderEngine,
  type ChartRenderEngine,
}
export type ObservablePlotMode = 'plot_difference' | 'plot_facets' | 'plot_irf' | 'plot_standard'

export function resolveObservablePlotMode(
  chart: ChartPayload,
  spreadFill = false,
  modeOverride?: ObservablePlotMode | null,
): ObservablePlotMode {
  if (modeOverride) return modeOverride
  const hint = (chart.renderer_hint ?? '').trim().toLowerCase()
  if (hint === 'plot_irf') return 'plot_irf'
  if (hint === 'plot_facets') return 'plot_facets'
  if (hint === 'plot_difference') return 'plot_difference'

  if (
    isIrfHorizonCategories(chart.categories) &&
    parseIsoPeriodToDate(chart.categories[0] ?? '') === null
  ) {
    return 'plot_irf'
  }

  const primaries = chart.series.filter(isPrimarySeries)
  const hasBar = primaries.some(
    (s) => (s.type || chart.chart_type) === 'bar' || Boolean(s.stack_group),
  )
  const axis0PrimaryLines = primaries.filter((s) => s.y_axis_index !== 1)

  if (!hasBar && axis0PrimaryLines.length === 2 && spreadFill) {
    return 'plot_difference'
  }
  return 'plot_standard'
}

export interface BuildObservablePlotOptions {
  width: number
  height: number
  activeLayerIds?: string[]
  spreadFill?: boolean
  isLightbox?: boolean
  modeOverride?: ObservablePlotMode | null
}

function parseHorizonStep(raw: string, fallbackIdx: number): number {
  const m = /^(?:h\s*=\s*)?(-?\d+)/i.exec(raw.trim())
  return m ? Number(m[1]) : fallbackIdx
}

function collectBandPairs(
  chart: ChartPayload,
  activeSet: Set<string>,
  includeAllForIrf: boolean,
): Array<{ key: string; lower: ChartSeries; upper: ChartSeries }> {
  const map = new Map<string, { key: string; lower?: ChartSeries; upper?: ChartSeries }>()
  for (const s of chart.series) {
    if (s.role !== 'band_lower' && s.role !== 'band_upper') continue
    if (!includeAllForIrf && s.layer_id && !activeSet.has(s.layer_id)) continue
    const key = s.stack_band || s.layer_id || '__band__'
    const group = map.get(key) ?? { key }
    if (s.role === 'band_lower') group.lower = s
    if (s.role === 'band_upper') group.upper = s
    map.set(key, group)
  }
  return Array.from(map.values()).filter(
    (g): g is { key: string; lower: ChartSeries; upper: ChartSeries } =>
      Boolean(g.lower && g.upper),
  )
}

function resolvePlotOverlayColor(
  s: ChartSeries,
  fallbackIdx: number,
  palette: MacroleakThemePalette,
): string {
  const lid = (s.layer_id || '').toLowerCase()
  if (s.role === 'zscore' || lid.startsWith('zscore_')) return palette.overlayColors.zscore
  if (s.role === 'volatility' || lid === 'ewma_vol') return palette.overlayColors.volatility
  if (lid === 'drawdown') return palette.overlayColors.drawdown
  if (lid === 'trend_line') return palette.overlayColors.trendLine
  if (s.role === 'baseline') return palette.overlayColors.baseline
  const list = [
    palette.overlayColors.zscore,
    palette.overlayColors.volatility,
    palette.overlayColors.trendLine,
    palette.overlayColors.drawdown,
  ]
  return list[fallbackIdx % list.length] ?? palette.overlayColors.zscore
}

function resolvePlotSpreadHexes(
  polarity: SpreadPolarity | null | undefined,
  palette: MacroleakThemePalette,
): { positiveHex: string; negativeHex: string } {
  const sp = palette.spreadPolarityColors
  if (polarity === 'lower_good') {
    return { positiveHex: sp.higherGoodNeg, negativeHex: sp.higherGoodPos }
  }
  if (polarity === 'neutral') {
    return { positiveHex: sp.neutralPos, negativeHex: sp.neutralNeg }
  }
  return { positiveHex: sp.higherGoodPos, negativeHex: sp.higherGoodNeg }
}

export function createObservablePlotNode(
  chart: ChartPayload,
  opts: BuildObservablePlotOptions,
): HTMLElement | SVGSVGElement {
  const palette = getActiveThemePalette()
  const isDark = getActiveThemeMode() === 'dark'
  const primaryA = palette.chartPalette[0]
  const primaryB = palette.chartPalette[1]

  const width = Math.max(280, Math.round(opts.width))
  const height = Math.max(220, Math.round(opts.height))
  const isLightbox = Boolean(opts.isLightbox)
  const activeSet = new Set(opts.activeLayerIds ?? chart.default_visible_layers ?? [])
  const mode = resolveObservablePlotMode(chart, Boolean(opts.spreadFill), opts.modeOverride)
  const unitTrimmed = (chart.unit || '').trim()

  const baseStyle: Partial<CSSStyleDeclaration> = {
    background: palette.bgElevated,
    color: palette.inkPrimary,
    fontFamily: MACROLEAK_TYPOGRAPHY.sans,
    fontSize: isLightbox ? '12px' : '11px',
    overflow: 'visible',
  }

  const visibleSeries = chart.series.filter(
    (s) => isPrimarySeries(s) || (Boolean(s.layer_id) && activeSet.has(s.layer_id!)),
  )
  const visibleAnnotations = (chart.annotations ?? []).filter(
    (a) => (!a.layer_id || activeSet.has(a.layer_id)) && (a.y_axis_index ?? 0) === 0,
  )

  const dates = chart.categories.map(parseIsoPeriodToDate)
  const allDatesValid =
    dates.length >= 2 &&
    dates.every((d): d is Date => d instanceof Date && Number.isFinite(d.getTime())) &&
    dates.every((d, i) => i === 0 || d.getTime() > (dates[i - 1]?.getTime() ?? -Infinity))

  // =========================================================================
  // VIEW 1: `plot_irf` — Non-Calendar VAR Impulse Response (`h = 0..12` + 95% CI)
  // =========================================================================
  if (mode === 'plot_irf') {
    const steps = chart.categories.map((c, i) => parseHorizonStep(c, i))
    const bands = collectBandPairs(chart, activeSet, true)
    const responseLines = visibleSeries.filter(
      (s) => s.role !== 'band_lower' && s.role !== 'band_upper' && s.y_axis_index !== 1,
    )

    const marks: Plot.Markish[] = [
      Plot.gridY({ stroke: palette.borderHairline, strokeOpacity: 1 }),
      Plot.ruleY([0], {
        stroke: palette.borderStrong,
        strokeWidth: 1.25,
        strokeDasharray: '4,3',
      }),
    ]

    for (const band of bands) {
      interface IrfBandRow {
        h: number
        lo: number
        hi: number
      }
      const bandRows: IrfBandRow[] = []
      for (let i = 0; i < steps.length; i += 1) {
        const lo = band.lower.data[i]
        const hi = band.upper.data[i]
        const h = steps[i]
        if (
          typeof h === 'number' &&
          typeof lo === 'number' &&
          Number.isFinite(lo) &&
          typeof hi === 'number' &&
          Number.isFinite(hi)
        ) {
          bandRows.push({ h, lo, hi })
        }
      }
      if (bandRows.length >= 2) {
        marks.push(
          Plot.areaY(bandRows, {
            x: 'h',
            y1: 'lo',
            y2: 'hi',
            fill: primaryA,
            fillOpacity: isDark ? 0.2 : 0.16,
          }),
          Plot.lineY(bandRows, {
            x: 'h',
            y: 'hi',
            stroke: primaryA,
            strokeOpacity: 0.42,
            strokeWidth: 1,
            strokeDasharray: '3,3',
          }),
          Plot.lineY(bandRows, {
            x: 'h',
            y: 'lo',
            stroke: primaryA,
            strokeOpacity: 0.42,
            strokeWidth: 1,
            strokeDasharray: '3,3',
          }),
        )
      }
    }

    interface IrfPointRow {
      h: number
      horizon: string
      series: string
      y: number
      ciRange: string
    }
    const allLineRows: IrfPointRow[] = []
    const firstBand = bands[0]

    responseLines.forEach((s, sIdx) => {
      const color =
        s.role === 'baseline'
          ? palette.overlayColors.baseline
          : (palette.chartPalette[sIdx % palette.chartPalette.length] ?? primaryA)
      const rows: IrfPointRow[] = []
      for (let i = 0; i < steps.length; i += 1) {
        const h = steps[i]
        const v = s.data[i]
        if (typeof h === 'number' && typeof v === 'number' && Number.isFinite(v)) {
          let ciRange = ''
          if (firstBand) {
            const lo = firstBand.lower.data[i]
            const hi = firstBand.upper.data[i]
            if (
              typeof lo === 'number' &&
              Number.isFinite(lo) &&
              typeof hi === 'number' &&
              Number.isFinite(hi)
            ) {
              ciRange = `[${formatTickNumber(lo)}, ${formatTickNumber(hi)}]`
            }
          }
          const pt: IrfPointRow = {
            h,
            horizon: chart.categories[i] ?? `h=${h}`,
            series: s.name,
            y: v,
            ciRange,
          }
          rows.push(pt)
          if (s.role !== 'baseline') {
            allLineRows.push(pt)
          }
        }
      }
      if (rows.length > 0) {
        marks.push(
          Plot.lineY(rows, {
            x: 'h',
            y: 'y',
            stroke: color,
            strokeWidth: s.role === 'baseline' ? 1.3 : isLightbox ? 2.6 : 2.25,
            strokeDasharray:
              s.line_style === 'dashed' || s.role === 'baseline' ? '4,3' : undefined,
          }),
        )
        if (s.role !== 'baseline' && rows.length <= 36) {
          marks.push(
            Plot.dot(rows, {
              x: 'h',
              y: 'y',
              r: isLightbox ? 3.5 : 3,
              fill: palette.bgElevated,
              stroke: color,
              strokeWidth: 1.8,
            }),
          )
        }
      }
    })

    if (allLineRows.length > 0) {
      marks.push(
        Plot.tip(
          allLineRows,
          Plot.pointerX({
            x: 'h',
            y: 'y',
            fill: palette.bgElevated,
            stroke: palette.borderStrong,
            title: (d: IrfPointRow) =>
              `${d.horizon} (${d.series})\nResponse: ${formatAxisValueWithUnit(d.y, unitTrimmed)}${d.ciRange ? `\n95% CI: ${d.ciRange}` : ''}`,
          }),
        ),
      )
    }

    return Plot.plot({
      width,
      height,
      marginTop: 18,
      marginRight: 22,
      marginBottom: 36,
      marginLeft: 54,
      style: baseStyle,
      x: {
        label: 'Impulse Horizon (h)',
        tickFormat: (d: number) => (Number.isInteger(d) ? `h=${d}` : ''),
      },
      y: {
        label: unitTrimmed || null,
        tickFormat: (d: number) => formatAxisTickWithUnit(d, unitTrimmed),
      },
      marks,
    })
  }

  // =========================================================================
  // VIEW 2: `plot_facets` — Tufte Small-Multiple Facet Strip (`fx` / `fy`)
  // =========================================================================
  if (mode === 'plot_facets') {
    const facetSeries = visibleSeries.filter(
      (s) => s.role !== 'band_lower' && s.role !== 'band_upper' && s.role !== 'baseline',
    )
    const seriesToFacet = facetSeries.length > 0 ? facetSeries : chart.series

    if (allDatesValid) {
      interface FacetTimeRow {
        facet: string
        date: Date
        period: string
        y: number
        color: string
      }
      const rows: FacetTimeRow[] = []
      const lastPoints: FacetTimeRow[] = []
      const facetDomain: string[] = []
      const colorRange: string[] = []

      seriesToFacet.forEach((s, sIdx) => {
        const facetName = shortSeriesTag(s.name).length <= 4 ? s.name : s.name
        const color = palette.chartPalette[sIdx % palette.chartPalette.length] ?? primaryA
        facetDomain.push(facetName)
        colorRange.push(color)
        let latestPt: FacetTimeRow | null = null
        for (let i = 0; i < chart.categories.length; i += 1) {
          const dt = dates[i]
          const v = s.data[i]
          if (dt && typeof v === 'number' && Number.isFinite(v)) {
            const item: FacetTimeRow = {
              facet: facetName,
              date: dt,
              period: chart.categories[i] ?? '',
              y: v,
              color,
            }
            rows.push(item)
            latestPt = item
          }
        }
        if (latestPt) {
          lastPoints.push(latestPt)
        }
      })

      const yVals = rows.map((r) => r.y)
      const minY = Math.min(...yVals)
      const maxY = Math.max(...yVals)
      const refLine =
        unitTrimmed === 'Index = 100' || /\b100\b/.test(unitTrimmed)
          ? 100
          : minY <= 0 && maxY >= 0
            ? 0
            : null

      const horizontalStrip = width >= 540 && seriesToFacet.length <= 6
      const facetChannel = horizontalStrip ? { fx: 'facet' as const } : { fy: 'facet' as const }

      const marks: Plot.Markish[] = [
        Plot.frame({
          stroke: palette.borderHairline,
          fill: palette.bgSubtle,
          fillOpacity: isDark ? 0.35 : 0.5,
        }),
        Plot.gridY({ stroke: palette.borderHairline }),
      ]

      if (refLine !== null) {
        marks.push(
          Plot.ruleY([refLine], {
            stroke: palette.borderStrong,
            strokeWidth: 1.1,
            strokeDasharray: '3,3',
          }),
        )
      }

      marks.push(
        Plot.areaY(rows, {
          ...facetChannel,
          x: 'date',
          y1: refLine ?? minY,
          y2: 'y',
          fill: 'facet',
          fillOpacity: isDark ? 0.16 : 0.13,
        }),
        Plot.lineY(rows, {
          ...facetChannel,
          x: 'date',
          y: 'y',
          stroke: 'facet',
          strokeWidth: isLightbox ? 2.2 : 1.9,
        }),
        Plot.dot(lastPoints, {
          ...facetChannel,
          x: 'date',
          y: 'y',
          fill: 'facet',
          stroke: palette.bgElevated,
          strokeWidth: 1.4,
          r: isLightbox ? 3.8 : 3.2,
        }),
        Plot.text(lastPoints, {
          ...facetChannel,
          x: 'date',
          y: 'y',
          text: (d: FacetTimeRow) => formatAxisTickWithUnit(d.y, unitTrimmed),
          dy: -9,
          textAnchor: 'end',
          fontFamily: MACROLEAK_TYPOGRAPHY.mono,
          fontSize: isLightbox ? 10.5 : 9.5,
          fontWeight: '600',
          fill: palette.inkPrimary,
        }),
        Plot.tip(
          rows,
          Plot.pointerX({
            ...facetChannel,
            x: 'date',
            y: 'y',
            fill: palette.bgElevated,
            stroke: palette.borderStrong,
            title: (d: FacetTimeRow) =>
              `${d.facet}, ${d.period}\n${formatAxisValueWithUnit(d.y, unitTrimmed)}`,
          }),
        ),
      )

      return Plot.plot({
        width,
        height,
        marginTop: horizontalStrip ? 28 : 18,
        marginRight: horizontalStrip ? 16 : 96,
        marginBottom: 32,
        marginLeft: 50,
        style: baseStyle,
        color: {
          domain: facetDomain,
          range: colorRange,
        },
        fx: horizontalStrip ? { label: null, padding: 0.1 } : undefined,
        fy: !horizontalStrip ? { label: null, padding: 0.14 } : undefined,
        x: {
          type: 'utc',
          ticks: horizontalStrip ? 3 : 6,
          label: null,
        },
        y: {
          nice: true,
          label: unitTrimmed || null,
          tickFormat: (d: number) => formatAxisTickWithUnit(d, unitTrimmed),
        },
        marks,
      })
    }

    interface FacetCatRow {
      facet: string
      cat: string
      y: number
    }
    const catRows: FacetCatRow[] = []
    for (const s of seriesToFacet) {
      for (let i = 0; i < chart.categories.length; i += 1) {
        const v = s.data[i]
        if (typeof v === 'number' && Number.isFinite(v)) {
          catRows.push({
            facet: s.name,
            cat: chart.categories[i] ?? `${i + 1}`,
            y: v,
          })
        }
      }
    }

    const horizontalStrip = width >= 540 && seriesToFacet.length <= 6
    const facetChannel = horizontalStrip ? { fx: 'facet' as const } : { fy: 'facet' as const }

    return Plot.plot({
      width,
      height,
      marginTop: 28,
      marginRight: 18,
      marginBottom: 36,
      marginLeft: 50,
      style: baseStyle,
      fx: horizontalStrip ? { label: null, padding: 0.12 } : undefined,
      fy: !horizontalStrip ? { label: null, padding: 0.15 } : undefined,
      x: { label: null, domain: chart.categories },
      y: {
        nice: true,
        label: unitTrimmed || null,
        tickFormat: (d: number) => formatAxisTickWithUnit(d, unitTrimmed),
      },
      marks: [
        Plot.frame({
          stroke: palette.borderHairline,
          fill: palette.bgSubtle,
          fillOpacity: isDark ? 0.35 : 0.5,
        }),
        Plot.ruleY([0], { stroke: palette.borderStrong, strokeDasharray: '3,3' }),
        Plot.barY(catRows, {
          ...facetChannel,
          x: 'cat',
          y: 'y',
          fill: (d: FacetCatRow) => (d.y >= 0 ? palette.semanticPositive : palette.semanticNegative),
          fillOpacity: 0.88,
          tip: true,
        }),
      ],
    })
  }

  // =========================================================================
  // VIEW 3: `plot_difference` — 2-Series `Plot.differenceY` Wedge
  // =========================================================================
  const axis0PrimaryLines = visibleSeries.filter(
    (s) =>
      isPrimarySeries(s) &&
      s.y_axis_index !== 1 &&
      (s.type || chart.chart_type) !== 'bar' &&
      !s.stack_group,
  )

  if (mode === 'plot_difference' && axis0PrimaryLines.length >= 2) {
    const seriesA = axis0PrimaryLines[0]!
    const seriesB = axis0PrimaryLines[1]!

    interface DiffRow {
      x: Date | number
      period: string
      a: number
      b: number
      spread: number
    }
    const diffRows: DiffRow[] = []
    for (let i = 0; i < chart.categories.length; i += 1) {
      const va = seriesA.data[i]
      const vb = seriesB.data[i]
      if (
        typeof va === 'number' &&
        Number.isFinite(va) &&
        typeof vb === 'number' &&
        Number.isFinite(vb)
      ) {
        diffRows.push({
          x: allDatesValid ? dates[i]! : i,
          period: chart.categories[i] ?? `${i + 1}`,
          a: va,
          b: vb,
          spread: va - vb,
        })
      }
    }

    const marks: Plot.Markish[] = [Plot.gridY({ stroke: palette.borderHairline })]
    const spreadHexes = resolvePlotSpreadHexes(chart.spread_polarity, palette)
    const forecastSpanDiff = resolveForecastBoundarySpan(chart.categories, chart.forecast_start)

    if (forecastSpanDiff !== null) {
      if (allDatesValid) {
        const fsStartDt = dates[forecastSpanDiff.startIdx]
        const fsEndDt = dates[dates.length - 1]
        if (fsStartDt && fsEndDt) {
          marks.push(
            Plot.rectX([{ x1: fsStartDt, x2: fsEndDt }], {
              x1: 'x1',
              x2: 'x2',
              fill: palette.inkMuted,
              fillOpacity: isDark ? 0.08 : 0.05,
            }),
          )
          if (forecastSpanDiff.startIdx > 0) {
            marks.push(
              Plot.ruleX([fsStartDt], {
                stroke: palette.inkMuted,
                strokeWidth: 1.1,
                strokeDasharray: '4,3',
              }),
            )
          }
        }
      } else {
        marks.push(
          Plot.rectX(
            [{ x1: forecastSpanDiff.startIdx, x2: Math.max(0, chart.categories.length - 1) }],
            {
              x1: 'x1',
              x2: 'x2',
              fill: palette.inkMuted,
              fillOpacity: isDark ? 0.08 : 0.05,
            },
          ),
        )
      }
    }

    for (const ann of visibleAnnotations) {
      if (ann.kind === 'mark_area' && ann.start != null && ann.end != null) {
        if (ann.axis === 'y' && typeof ann.start === 'number' && typeof ann.end === 'number') {
          marks.push(
            Plot.rectY([{ y1: ann.start, y2: ann.end }], {
              y1: 'y1',
              y2: 'y2',
              fill: palette.accentSecondary,
              fillOpacity: isDark ? 0.12 : 0.07,
            }),
          )
        } else if (ann.axis === 'x') {
          if (allDatesValid) {
            const firstMs = dates[0]?.getTime() ?? -Infinity
            const lastMs = dates[dates.length - 1]?.getTime() ?? Infinity
            const sDt = parseIsoPeriodToDate(String(ann.start))
            const eDt = parseIsoPeriodToDate(String(ann.end))
            if (sDt && eDt && eDt.getTime() >= firstMs && sDt.getTime() <= lastMs) {
              const clampedStart = new Date(Math.max(firstMs, sDt.getTime()))
              const clampedEnd = new Date(Math.min(lastMs, eDt.getTime()))
              marks.push(
                Plot.rectX([{ x1: clampedStart, x2: clampedEnd }], {
                  x1: 'x1',
                  x2: 'x2',
                  fill: palette.semanticNegative,
                  fillOpacity: isDark ? 0.14 : 0.09,
                }),
              )
            }
          } else {
            const iStart = chart.categories.indexOf(String(ann.start))
            const iEnd = chart.categories.indexOf(String(ann.end))
            if (iStart >= 0 && iEnd >= 0) {
              marks.push(
                Plot.rectX([{ x1: iStart, x2: iEnd }], {
                  x1: 'x1',
                  x2: 'x2',
                  fill: palette.semanticNegative,
                  fillOpacity: isDark ? 0.14 : 0.09,
                }),
              )
            }
          }
        }
      }
    }

    const allVals = diffRows.flatMap((r) => [r.a, r.b])
    const minVal = Math.min(...allVals)
    const maxVal = Math.max(...allVals)
    if (minVal <= 0 && maxVal >= 0) {
      marks.push(
        Plot.ruleY([0], { stroke: palette.borderStrong, strokeWidth: 1.15, strokeDasharray: '4,3' }),
      )
    }

    for (const ann of visibleAnnotations) {
      if (ann.kind === 'mark_line' && ann.axis === 'y' && typeof ann.value === 'number') {
        marks.push(
          Plot.ruleY([ann.value], {
            stroke: palette.borderStrong,
            strokeWidth: 1.15,
            strokeDasharray: ann.line_style === 'solid' ? undefined : '4,3',
          }),
        )
      } else if (ann.kind === 'mark_line' && ann.axis === 'x' && typeof ann.value === 'string') {
        if (allDatesValid) {
          const dt = parseIsoPeriodToDate(ann.value)
          if (dt) {
            marks.push(
              Plot.ruleX([dt], {
                stroke: palette.semanticNegative,
                strokeWidth: 1.2,
                strokeDasharray: '4,3',
              }),
            )
          }
        }
      }
    }

    if (diffRows.length >= 2) {
      marks.push(
        Plot.differenceY(diffRows, {
          x: 'x',
          y1: 'b',
          y2: 'a',
          positiveFill: spreadHexes.positiveHex,
          negativeFill: spreadHexes.negativeHex,
          positiveFillOpacity: isDark ? 0.23 : 0.19,
          negativeFillOpacity: isDark ? 0.24 : 0.21,
          stroke: 'none',
        }),
        Plot.lineY(diffRows, {
          x: 'x',
          y: 'b',
          stroke: primaryB,
          strokeWidth: isLightbox ? 2.0 : 1.75,
          strokeDasharray: seriesB.line_style === 'dashed' ? '5,3' : undefined,
        }),
        Plot.lineY(diffRows, {
          x: 'x',
          y: 'a',
          stroke: primaryA,
          strokeWidth: isLightbox ? 2.6 : 2.3,
        }),
      )

      const last = diffRows[diffRows.length - 1]!
      const labelSep = Math.abs(last.a - last.b)
      const span = Math.max(1e-6, maxVal - minVal)
      const nudge = labelSep < span * 0.05 ? 7 : 0

      marks.push(
        Plot.dot([last], {
          x: 'x',
          y: 'a',
          r: 3.6,
          fill: primaryA,
          stroke: palette.bgElevated,
          strokeWidth: 1.4,
        }),
        Plot.dot([last], {
          x: 'x',
          y: 'b',
          r: 3.4,
          fill: primaryB,
          stroke: palette.bgElevated,
          strokeWidth: 1.4,
        }),
        Plot.text([last], {
          x: 'x',
          y: 'a',
          dx: 7,
          dy: last.a >= last.b ? -nudge : nudge,
          textAnchor: 'start',
          text: () =>
            `${shortSeriesTag(seriesA.name)} ${formatAxisTickWithUnit(last.a, unitTrimmed)}`,
          fontFamily: MACROLEAK_TYPOGRAPHY.mono,
          fontSize: isLightbox ? 11 : 10,
          fontWeight: '600',
          fill: primaryA,
        }),
        Plot.text([last], {
          x: 'x',
          y: 'b',
          dx: 7,
          dy: last.b > last.a ? -nudge : nudge,
          textAnchor: 'start',
          text: () =>
            `${shortSeriesTag(seriesB.name)} ${formatAxisTickWithUnit(last.b, unitTrimmed)}`,
          fontFamily: MACROLEAK_TYPOGRAPHY.mono,
          fontSize: isLightbox ? 11 : 10,
          fontWeight: '600',
          fill: primaryB,
        }),
        Plot.tip(
          diffRows,
          Plot.pointerX({
            x: 'x',
            y: 'a',
            fill: palette.bgElevated,
            stroke: palette.borderStrong,
            title: (d: DiffRow) => {
              const sign = d.spread > 0 ? '+' : ''
              return (
                `${d.period}\n` +
                `${seriesA.name}: ${formatAxisValueWithUnit(d.a, unitTrimmed)}\n` +
                `${seriesB.name}: ${formatAxisValueWithUnit(d.b, unitTrimmed)}\n` +
                `Wedge (A − B): ${sign}${formatAxisValueWithUnit(d.spread, unitTrimmed)}`
              )
            },
          }),
        ),
      )
    }

    return Plot.plot({
      width,
      height,
      marginTop: 20,
      marginRight: isLightbox ? 118 : 98,
      marginBottom: 34,
      marginLeft: 54,
      style: baseStyle,
      x: allDatesValid
        ? { type: 'utc', label: null }
        : {
            label: null,
            tickFormat: (i: number) => chart.categories[Math.round(i)] ?? '',
          },
      y: {
        nice: true,
        zero: false,
        label: unitTrimmed || null,
        tickFormat: (d: number) => formatAxisTickWithUnit(d, unitTrimmed),
      },
      marks,
    })
  }

  // =========================================================================
  // VIEW 4: `plot_standard` — Tufte Multi-Line / Area / Stacked & Impulse Bars SVG
  // =========================================================================
  const nonBandSeries = visibleSeries.filter(
    (s) => s.role !== 'band_lower' && s.role !== 'band_upper' && s.y_axis_index !== 1,
  )
  const bands = collectBandPairs(chart, activeSet, false)
  const barSeries = nonBandSeries.filter((s) => (s.type || chart.chart_type) === 'bar')
  const lineSeries = nonBandSeries.filter((s) => (s.type || chart.chart_type) !== 'bar')
  const hasStackedBars = barSeries.some((s) => Boolean(s.stack_group))

  const marks: Plot.Markish[] = [Plot.gridY({ stroke: palette.borderHairline })]

  const forecastSpanStd = resolveForecastBoundarySpan(chart.categories, chart.forecast_start)
  if (forecastSpanStd !== null && allDatesValid) {
    const fsStartDt = dates[forecastSpanStd.startIdx]
    const fsEndDt = dates[dates.length - 1]
    if (fsStartDt && fsEndDt) {
      marks.push(
        Plot.rectX([{ x1: fsStartDt, x2: fsEndDt }], {
          x1: 'x1',
          x2: 'x2',
          fill: palette.inkMuted,
          fillOpacity: isDark ? 0.08 : 0.05,
        }),
      )
      if (forecastSpanStd.startIdx > 0) {
        marks.push(
          Plot.ruleX([fsStartDt], {
            stroke: palette.inkMuted,
            strokeWidth: 1.1,
            strokeDasharray: '4,3',
          }),
        )
      }
    }
  }

  for (const ann of visibleAnnotations) {
    if (ann.kind === 'mark_area' && ann.start != null && ann.end != null) {
      if (ann.axis === 'y' && typeof ann.start === 'number' && typeof ann.end === 'number') {
        marks.push(
          Plot.rectY([{ y1: ann.start, y2: ann.end }], {
            y1: 'y1',
            y2: 'y2',
            fill: palette.accentSecondary,
            fillOpacity: isDark ? 0.12 : 0.07,
          }),
        )
      } else if (ann.axis === 'x') {
        if (allDatesValid) {
          const firstMs = dates[0]?.getTime() ?? -Infinity
          const lastMs = dates[dates.length - 1]?.getTime() ?? Infinity
          const sDt = parseIsoPeriodToDate(String(ann.start))
          const eDt = parseIsoPeriodToDate(String(ann.end))
          if (sDt && eDt && eDt.getTime() >= firstMs && sDt.getTime() <= lastMs) {
            const clampedStart = new Date(Math.max(firstMs, sDt.getTime()))
            const clampedEnd = new Date(Math.min(lastMs, eDt.getTime()))
            marks.push(
              Plot.rectX([{ x1: clampedStart, x2: clampedEnd }], {
                x1: 'x1',
                x2: 'x2',
                fill: palette.semanticNegative,
                fillOpacity: isDark ? 0.14 : 0.09,
              }),
            )
          }
        } else {
          const sCat = String(ann.start)
          const eCat = String(ann.end)
          if (chart.categories.includes(sCat) && chart.categories.includes(eCat)) {
            marks.push(
              Plot.rectX([{ x1: sCat, x2: eCat }], {
                x1: 'x1',
                x2: 'x2',
                fill: palette.semanticNegative,
                fillOpacity: isDark ? 0.14 : 0.09,
              }),
            )
          }
        }
      }
    }
  }

  let minY = Infinity
  let maxY = -Infinity
  for (const s of nonBandSeries) {
    for (const v of s.data) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        if (v < minY) minY = v
        if (v > maxY) maxY = v
      }
    }
  }
  if ((minY <= 0 && maxY >= 0) || barSeries.length > 0) {
    marks.push(Plot.ruleY([0], { stroke: palette.borderStrong, strokeWidth: 1.15 }))
  }

  for (const ann of visibleAnnotations) {
    if (ann.kind === 'mark_line' && ann.axis === 'y' && typeof ann.value === 'number') {
      marks.push(
        Plot.ruleY([ann.value], {
          stroke: palette.borderStrong,
          strokeWidth: 1.15,
          strokeDasharray: ann.line_style === 'solid' ? undefined : '4,3',
        }),
      )
    } else if (ann.kind === 'mark_line' && ann.axis === 'x' && typeof ann.value === 'string') {
      const dt = parseIsoPeriodToDate(ann.value)
      if (allDatesValid && dt) {
        marks.push(
          Plot.ruleX([dt], {
            stroke: palette.semanticNegative,
            strokeWidth: 1.2,
            strokeDasharray: '4,3',
          }),
        )
      }
    }
  }

  for (const band of bands) {
    interface BandRow {
      x: Date | string
      lo: number
      hi: number
    }
    const bandRows: BandRow[] = []
    for (let i = 0; i < chart.categories.length; i += 1) {
      const lo = band.lower.data[i]
      const hi = band.upper.data[i]
      if (
        typeof lo === 'number' &&
        Number.isFinite(lo) &&
        typeof hi === 'number' &&
        Number.isFinite(hi)
      ) {
        bandRows.push({
          x: allDatesValid ? dates[i]! : (chart.categories[i] ?? `${i}`),
          lo,
          hi,
        })
      }
    }
    if (bandRows.length >= 2 && allDatesValid) {
      marks.push(
        Plot.areaY(bandRows, {
          x: 'x',
          y1: 'lo',
          y2: 'hi',
          fill: primaryA,
          fillOpacity: isDark ? 0.18 : 0.14,
        }),
      )
    }
  }

  if (barSeries.length > 0) {
    const slotKeyBySeries = new Map<ChartSeries, string>()
    const slotOrder: string[] = []
    barSeries.forEach((s, bIdx) => {
      const slotKey = s.stack_group ? `stack:${s.stack_group}` : `single:${bIdx}`
      slotKeyBySeries.set(s, slotKey)
      if (!slotOrder.includes(slotKey)) {
        slotOrder.push(slotKey)
      }
    })
    const slotCount = Math.max(1, slotOrder.length)

    if (allDatesValid) {
      const msArr = dates.map((d) => d!.getTime())
      const stepDiffs: number[] = []
      for (let i = 1; i < msArr.length; i += 1) {
        const diff = (msArr[i] ?? 0) - (msArr[i - 1] ?? 0)
        if (diff > 0) stepDiffs.push(diff)
      }
      stepDiffs.sort((a, b) => a - b)
      const halfClusterMs = (stepDiffs[Math.floor(stepDiffs.length / 2)] ?? 86_400_000 * 30) * 0.36
      const clusterWidthMs = halfClusterMs * 2
      const slotWidthMs = clusterWidthMs / slotCount
      const slotInnerPadMs = slotCount > 1 ? slotWidthMs * 0.06 : 0

      interface StackedRectBarRow {
        x: Date
        x1: Date
        x2: Date
        y1: number
        y2: number
        y: number
        period: string
        series: string
        fill: string
      }
      const stackedBarPoints: StackedRectBarRow[] = []
      const isSingleImpulse = barSeries.length === 1 && !hasStackedBars && lineSeries.length <= 1
      const hasNegImpulse =
        isSingleImpulse &&
        (barSeries[0]?.data.some((v) => typeof v === 'number' && v < 0) ?? false)

      const baseColorBySeries = new Map<ChartSeries, string>()
      barSeries.forEach((s, bIdx) => {
        const baseColor = palette.chartPalette[bIdx % palette.chartPalette.length] ?? primaryA
        baseColorBySeries.set(s, baseColor)
      })

      for (let i = 0; i < chart.categories.length; i += 1) {
        const centerMs = msArr[i]
        if (centerMs === undefined) continue
        const posAccByGroup = new Map<string, number>()
        const negAccByGroup = new Map<string, number>()

        for (const s of barSeries) {
          const v = s.data[i]
          if (typeof v !== 'number' || !Number.isFinite(v)) continue

          const slotKey = slotKeyBySeries.get(s) ?? 'single:0'
          const slotIdx = Math.max(0, slotOrder.indexOf(slotKey))
          const clusterLeftMs = centerMs - halfClusterMs
          const x1Ms = clusterLeftMs + slotIdx * slotWidthMs + slotInnerPadMs
          const x2Ms = clusterLeftMs + (slotIdx + 1) * slotWidthMs - slotInnerPadMs

          let y1 = 0
          let y2 = v
          if (s.stack_group) {
            if (v >= 0) {
              const prev = posAccByGroup.get(s.stack_group) ?? 0
              y1 = prev
              y2 = prev + v
              posAccByGroup.set(s.stack_group, y2)
            } else {
              const prev = negAccByGroup.get(s.stack_group) ?? 0
              y1 = prev + v
              y2 = prev
              negAccByGroup.set(s.stack_group, y1)
            }
          } else {
            y1 = Math.min(0, v)
            y2 = Math.max(0, v)
          }

          if (y1 < minY) minY = y1
          if (y2 > maxY) maxY = y2

          const baseColor = baseColorBySeries.get(s) ?? primaryA
          const fill = isSingleImpulse
            ? v < 0
              ? palette.semanticNegative
              : hasNegImpulse
                ? palette.semanticPositive
                : primaryA
            : baseColor

          stackedBarPoints.push({
            x: new Date(centerMs),
            x1: new Date(x1Ms),
            x2: new Date(x2Ms),
            y1,
            y2,
            y: v,
            period: chart.categories[i] ?? '',
            series: s.name,
            fill,
          })
        }
      }

      if (stackedBarPoints.length > 0) {
        marks.push(
          Plot.rectY(stackedBarPoints, {
            x1: 'x1',
            x2: 'x2',
            y1: 'y1',
            y2: 'y2',
            fill: 'fill',
            fillOpacity: 0.9,
            stroke: hasStackedBars ? palette.bgElevated : undefined,
            strokeWidth: hasStackedBars ? 0.75 : undefined,
            title: (d: StackedRectBarRow) =>
              `${d.period} — ${d.series}: ${formatAxisValueWithUnit(d.y, unitTrimmed)}`,
          }),
        )
      }
    } else {
      interface StackedCatBarRow {
        cat: string
        series: string
        y1: number
        y2: number
        y: number
        fill: string
      }
      const catBarRows: StackedCatBarRow[] = []
      const isSingleImpulse = barSeries.length === 1 && !hasStackedBars
      const hasNegImpulse =
        isSingleImpulse &&
        (barSeries[0]?.data.some((v) => typeof v === 'number' && v < 0) ?? false)

      const baseColorBySeries = new Map<ChartSeries, string>()
      barSeries.forEach((s, bIdx) => {
        const baseColor = palette.chartPalette[bIdx % palette.chartPalette.length] ?? primaryA
        baseColorBySeries.set(s, baseColor)
      })

      for (let i = 0; i < chart.categories.length; i += 1) {
        const posAccByGroup = new Map<string, number>()
        const negAccByGroup = new Map<string, number>()

        for (const s of barSeries) {
          const v = s.data[i]
          if (typeof v !== 'number' || !Number.isFinite(v)) continue

          let y1 = 0
          let y2 = v
          if (s.stack_group) {
            if (v >= 0) {
              const prev = posAccByGroup.get(s.stack_group) ?? 0
              y1 = prev
              y2 = prev + v
              posAccByGroup.set(s.stack_group, y2)
            } else {
              const prev = negAccByGroup.get(s.stack_group) ?? 0
              y1 = prev + v
              y2 = prev
              negAccByGroup.set(s.stack_group, y1)
            }
          } else {
            y1 = Math.min(0, v)
            y2 = Math.max(0, v)
          }

          if (y1 < minY) minY = y1
          if (y2 > maxY) maxY = y2

          const baseColor = baseColorBySeries.get(s) ?? primaryA
          catBarRows.push({
            cat: chart.categories[i] ?? `${i + 1}`,
            series: s.name,
            y1,
            y2,
            y: v,
            fill: isSingleImpulse
              ? v < 0
                ? palette.semanticNegative
                : hasNegImpulse
                  ? palette.semanticPositive
                  : primaryA
              : baseColor,
          })
        }
      }

      if (catBarRows.length > 0) {
        marks.push(
          Plot.barY(catBarRows, {
            x: 'cat',
            y1: 'y1',
            y2: 'y2',
            fill: 'fill',
            stroke: hasStackedBars ? palette.bgElevated : undefined,
            strokeWidth: hasStackedBars ? 0.75 : undefined,
            title: (d: StackedCatBarRow) =>
              `${d.cat} — ${d.series}: ${formatAxisValueWithUnit(d.y, unitTrimmed)}`,
            tip: true,
          }),
        )
      }
    }
  }

  interface StdLineRow {
    x: Date | string
    period: string
    series: string
    y: number
    color: string
  }
  const allInteractiveLineRows: StdLineRow[] = []
  const endLabelRows: StdLineRow[] = []
  const showDirectLabels =
    barSeries.length === 0 && lineSeries.length >= 1 && lineSeries.length <= 4

  let primaryLineIdx = 0
  let overlayIdx = 0
  let netOverlayIdx = 0

  lineSeries.forEach((s) => {
    const isOverlaidNet = hasStackedBars && isPrimarySeries(s)
    let color: string
    if (isOverlaidNet) {
      color =
        palette.netOverlayColors[netOverlayIdx % palette.netOverlayColors.length] ??
        palette.inkPrimary
      netOverlayIdx += 1
    } else if (isPrimarySeries(s)) {
      color = palette.chartPalette[primaryLineIdx % palette.chartPalette.length] ?? primaryA
      primaryLineIdx += 1
    } else {
      color = resolvePlotOverlayColor(s, overlayIdx, palette)
      overlayIdx += 1
    }

    const sRows: StdLineRow[] = []
    for (let i = 0; i < chart.categories.length; i += 1) {
      const v = s.data[i]
      if (typeof v === 'number' && Number.isFinite(v)) {
        const pt: StdLineRow = {
          x: allDatesValid ? dates[i]! : (chart.categories[i] ?? `${i + 1}`),
          period: chart.categories[i] ?? `${i + 1}`,
          series: s.name,
          y: v,
          color,
        }
        sRows.push(pt)
        if (s.role !== 'baseline') {
          allInteractiveLineRows.push(pt)
        }
      }
    }

    if (sRows.length === 0) return

    const effType = s.type || chart.chart_type
    if (
      effType === 'area' &&
      isPrimarySeries(s) &&
      barSeries.length === 0 &&
      lineSeries.length === 1
    ) {
      marks.push(
        Plot.areaY(sRows, {
          x: 'x',
          y: 'y',
          fill: color,
          fillOpacity: isDark ? 0.19 : 0.15,
        }),
      )
    }

    marks.push(
      Plot.lineY(sRows, {
        x: 'x',
        y: 'y',
        stroke: color,
        strokeWidth: isOverlaidNet
          ? isLightbox
            ? 2.9
            : 2.6
          : s.role === 'baseline'
            ? 1.25
            : isLightbox
              ? 2.4
              : 2.15,
        strokeDasharray:
          s.line_style === 'dashed' || s.role === 'baseline'
            ? '4,3'
            : s.line_style === 'dotted'
              ? '2,2'
              : undefined,
      }),
    )

    const last = sRows[sRows.length - 1]
    if (last && s.role !== 'baseline') {
      marks.push(
        Plot.dot([last], {
          x: 'x',
          y: 'y',
          r: isOverlaidNet ? 4 : 3.2,
          fill: color,
          stroke: palette.bgElevated,
          strokeWidth: 1.4,
        }),
      )
      if (showDirectLabels && isPrimarySeries(s)) {
        endLabelRows.push(last)
      }
    }
  })

  if (endLabelRows.length > 0) {
    marks.push(
      Plot.text(endLabelRows, {
        x: 'x',
        y: 'y',
        dx: 7,
        textAnchor: 'start',
        text: (d: StdLineRow) =>
          `${endLabelRows.length > 1 ? `${shortSeriesTag(d.series)} ` : ''}${formatAxisTickWithUnit(d.y, unitTrimmed)}`,
        fontFamily: MACROLEAK_TYPOGRAPHY.mono,
        fontSize: isLightbox ? 11 : 10,
        fontWeight: '600',
        fill: (d: StdLineRow) => d.color,
      }),
    )
  }

  if (allInteractiveLineRows.length > 0) {
    marks.push(
      Plot.tip(
        allInteractiveLineRows,
        Plot.pointer({
          x: 'x',
          y: 'y',
          fill: palette.bgElevated,
          stroke: palette.borderStrong,
          title: (d: StdLineRow) =>
            `${d.period} — ${d.series}\n${formatAxisValueWithUnit(d.y, unitTrimmed)}`,
        }),
      ),
    )
  }

  const useBandScale = !allDatesValid && barSeries.length > 0
  const plotRefValues = visibleAnnotations
    .filter((a) => a.kind === 'mark_line' && a.axis === 'y' && typeof a.value === 'number')
    .map((a) => Number(a.value))
  const smartPlotBounds =
    barSeries.length === 0 && Number.isFinite(minY) && Number.isFinite(maxY)
      ? computeSmartYAxisBounds(minY, maxY, plotRefValues)
      : null

  return Plot.plot({
    width,
    height,
    marginTop: 20,
    marginRight: endLabelRows.length > 0 ? (isLightbox ? 116 : 92) : 24,
    marginBottom: 34,
    marginLeft: 54,
    style: baseStyle,
    x: allDatesValid
      ? { type: 'utc', label: null }
      : useBandScale
        ? { type: 'band', domain: chart.categories, label: null }
        : { label: null, domain: chart.categories },
    y: {
      nice: true,
      zero: barSeries.length > 0,
      ...(smartPlotBounds ? { domain: [smartPlotBounds.min, smartPlotBounds.max] } : {}),
      label: unitTrimmed || null,
      tickFormat: (d: number) => formatAxisTickWithUnit(d, unitTrimmed),
    },
    marks,
  })
}

export function serializePlotNodeToStandaloneSvg(
  node: HTMLElement | SVGSVGElement,
  chart: ChartPayload,
): string {
  const palette = getActiveThemePalette()
  const rawSvg =
    node instanceof SVGSVGElement ? node : (node.querySelector('svg') as SVGSVGElement | null)
  if (!rawSvg) return ''

  const clone = rawSvg.cloneNode(true) as SVGSVGElement
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink')

  clone.querySelectorAll('[aria-label="tip"]').forEach((el) => el.remove())

  const w = Number(clone.getAttribute('width')) || 960
  const h = Number(clone.getAttribute('height')) || 520
  const headerPad = 52
  const footerPad = chart.source ? 24 : 10
  const totalH = h + headerPad + footerPad

  const wrapper = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  wrapper.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  wrapper.setAttribute('width', String(w))
  wrapper.setAttribute('height', String(totalH))
  wrapper.setAttribute('viewBox', `0 0 ${w} ${totalH}`)
  wrapper.setAttribute(
    'style',
    `background:${palette.bgElevated};font-family:${MACROLEAK_TYPOGRAPHY.sans};color:${palette.inkPrimary};`,
  )

  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  bg.setAttribute('width', String(w))
  bg.setAttribute('height', String(totalH))
  bg.setAttribute('fill', palette.bgElevated)
  wrapper.appendChild(bg)

  const titleEl = document.createElementNS('http://www.w3.org/2000/svg', 'text')
  titleEl.setAttribute('x', '20')
  titleEl.setAttribute('y', '26')
  titleEl.setAttribute('fill', palette.inkPrimary)
  titleEl.setAttribute('font-size', '16')
  titleEl.setAttribute('font-weight', '600')
  titleEl.textContent = chart.title
  wrapper.appendChild(titleEl)

  const subParts = [chart.subtitle, chart.unit ? `Unit: ${chart.unit}` : ''].filter(Boolean)
  if (subParts.length > 0) {
    const subEl = document.createElementNS('http://www.w3.org/2000/svg', 'text')
    subEl.setAttribute('x', '20')
    subEl.setAttribute('y', '44')
    subEl.setAttribute('fill', palette.inkMuted)
    subEl.setAttribute('font-size', '11.5')
    subEl.textContent = subParts.join(' — ')
    wrapper.appendChild(subEl)
  }

  const plotGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g')
  plotGroup.setAttribute('transform', `translate(0, ${headerPad})`)
  while (clone.firstChild) {
    plotGroup.appendChild(clone.firstChild)
  }
  wrapper.appendChild(plotGroup)

  if (chart.source) {
    const srcEl = document.createElementNS('http://www.w3.org/2000/svg', 'text')
    srcEl.setAttribute('x', '20')
    srcEl.setAttribute('y', String(h + headerPad + 16))
    srcEl.setAttribute('fill', palette.inkMuted)
    srcEl.setAttribute('font-size', '10.5')
    srcEl.setAttribute('font-family', MACROLEAK_TYPOGRAPHY.mono)
    srcEl.textContent = `Source: ${chart.source}`
    wrapper.appendChild(srcEl)
  }

  const xml = new XMLSerializer().serializeToString(wrapper)
  return `<?xml version="1.0" encoding="UTF-8"?>\n${xml}`
}

export function buildObservablePlotSvgMarkup(
  chart: ChartPayload,
  opts: Partial<BuildObservablePlotOptions> = {},
): string {
  if (typeof document === 'undefined') return ''
  const node = createObservablePlotNode(chart, {
    width: opts.width ?? 1040,
    height: opts.height ?? 540,
    activeLayerIds: opts.activeLayerIds,
    spreadFill: opts.spreadFill,
    isLightbox: true,
    modeOverride: opts.modeOverride,
  })
  return serializePlotNodeToStandaloneSvg(node, chart)
}

export function downloadObservablePlotSvg(
  chart: ChartPayload,
  opts: Partial<BuildObservablePlotOptions> & { filenameSuffix?: string } = {},
): void {
  if (typeof document === 'undefined') return
  const svgMarkup = buildObservablePlotSvgMarkup(chart, opts)
  if (!svgMarkup) return

  const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const slug = (chart.id || chart.title || 'chart')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
  const link = document.createElement('a')
  link.href = url
  link.download = `${slug || 'chart'}${opts.filenameSuffix ?? ''}.svg`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
</script>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AppOptionGroup from '@/components/ui/AppOptionGroup.vue'
import { useTheme } from '@/composables/useTheme'

const props = defineProps<{
  chart: ChartPayload
  activeLayerIds?: string[]
  spreadFill?: boolean
  isLightbox?: boolean
}>()

const { theme } = useTheme()

const hostEl = ref<HTMLDivElement | null>(null)
const selectedSubMode = ref<ObservablePlotMode | null>(null)
let resizeObserver: ResizeObserver | null = null
let rafId: number | null = null

const canChooseDifference = computed<boolean>(() => {
  const primaries = props.chart.series.filter(isPrimarySeries)
  const hasBar = primaries.some(
    (s) => (s.type || props.chart.chart_type) === 'bar' || Boolean(s.stack_group),
  )
  const axis0Lines = primaries.filter((s) => s.y_axis_index !== 1)
  return !hasBar && axis0Lines.length >= 2
})

const canChooseFacets = computed<boolean>(() => {
  const nonBands = props.chart.series.filter(
    (s) => s.role !== 'band_lower' && s.role !== 'band_upper' && s.role !== 'baseline',
  )
  return nonBands.length >= 2 && !isIrfHorizonCategories(props.chart.categories)
})

const activePlotMode = computed<ObservablePlotMode>(() =>
  resolveObservablePlotMode(props.chart, Boolean(props.spreadFill), selectedSubMode.value),
)

const availableSubModes = computed<Array<{ value: ObservablePlotMode; label: string }>>(() => {
  if (
    props.chart.renderer_hint === 'plot_irf' ||
    (isIrfHorizonCategories(props.chart.categories) &&
      parseIsoPeriodToDate(props.chart.categories[0] ?? '') === null)
  ) {
    return [{ value: 'plot_irf', label: 'IRF 95% CI' }]
  }
  const list: Array<{ value: ObservablePlotMode; label: string }> = [
    { value: 'plot_standard', label: 'Combined SVG' },
  ]
  if (canChooseDifference.value) {
    list.push({ value: 'plot_difference', label: 'Difference Wedge' })
  }
  if (canChooseFacets.value) {
    list.push({ value: 'plot_facets', label: 'Small Multiples (fx)' })
  }
  return list
})

let lastRenderKey = ''
let lastRenderedWidth = -1
let lastRenderedHeight = -1
let lastChartRef: ChartPayload | null = null

const buildPlotInputKey = (width: number, height: number): string => {
  const layerKey = (props.activeLayerIds ?? []).join('|')
  const polarityKey = props.chart.spread_polarity ?? ''
  const forecastKey = props.chart.forecast_start ?? ''
  return `${theme.value}:${Math.round(width)}x${Math.round(height)}:${props.isLightbox ? 1 : 0}:${props.spreadFill ? 1 : 0}:${activePlotMode.value}:${polarityKey}:${forecastKey}:${layerKey}`
}

const renderPlot = (force = false) => {
  const el = hostEl.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  const width = Math.round(rect.width > 40 ? rect.width : el.clientWidth || 680)
  const height = Math.round(
    rect.height > 40 ? rect.height : el.clientHeight || (props.isLightbox ? 500 : 320),
  )

  const nextKey = buildPlotInputKey(width, height)
  if (
    !force &&
    lastChartRef === props.chart &&
    lastRenderKey === nextKey &&
    lastRenderedWidth === width &&
    lastRenderedHeight === height &&
    el.childElementCount > 0
  ) {
    return
  }

  lastChartRef = props.chart
  lastRenderKey = nextKey
  lastRenderedWidth = width
  lastRenderedHeight = height

  el.replaceChildren()
  const plotNode = createObservablePlotNode(props.chart, {
    width,
    height,
    activeLayerIds: props.activeLayerIds,
    spreadFill: props.spreadFill,
    isLightbox: props.isLightbox,
    modeOverride: activePlotMode.value,
  })
  el.appendChild(plotNode)
}

const scheduleRender = (force = false) => {
  if (typeof window === 'undefined') return
  if (rafId !== null) {
    window.cancelAnimationFrame(rafId)
  }
  rafId = window.requestAnimationFrame(() => {
    rafId = null
    renderPlot(force)
  })
}

watch(
  () => props.chart.id,
  () => {
    selectedSubMode.value = null
  },
)

watch(
  () => [
    theme.value,
    props.chart,
    (props.activeLayerIds ?? []).join('\u0000'),
    props.spreadFill,
    props.isLightbox,
    activePlotMode.value,
  ],
  () => {
    void nextTick(() => {
      scheduleRender()
    })
  },
)

onMounted(() => {
  renderPlot(true)
  if (typeof ResizeObserver !== 'undefined' && hostEl.value) {
    resizeObserver = new ResizeObserver(() => {
      scheduleRender()
    })
    resizeObserver.observe(hostEl.value)
  }
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined' && rafId !== null) {
    window.cancelAnimationFrame(rafId)
    rafId = null
  }
  resizeObserver?.disconnect()
  resizeObserver = null
})
</script>

<template>
  <div class="w-full h-full flex flex-col bg-elevated overflow-hidden">
    <div
      v-if="availableSubModes.length > 1"
      class="px-2.5 py-1 border-b border-hairline bg-subtle/65 flex flex-wrap items-center justify-end gap-2 shrink-0"
    >
      <AppOptionGroup
        :model-value="activePlotMode"
        :options="availableSubModes"
        size="xs"
        aria-label="Statistical Plot view mode"
        @update:model-value="(val) => (selectedSubMode = val as ObservablePlotMode)"
      />
    </div>

    <div ref="hostEl" class="flex-1 min-h-0 w-full relative"></div>
  </div>
</template>
