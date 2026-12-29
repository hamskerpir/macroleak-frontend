import type { ChartPayload, ChartSeries, SpreadPolarity } from '@/api/reports'
import {
  resolveFanBandStyle,
  resolveTrendRegimeStylePalette,
  resolveWaterfallStylePalette,
  type FanQuantileLevel,
} from '@/charts/echarts/customSeries'
import type { TrendSemanticPolarity } from '@/charts/trendRegimes'
import * as echarts from '@/charts/echarts/echarts'
import {
  DARK_THEME_PALETTE,
  LIGHT_THEME_PALETTE,
  MACROLEAK_TYPOGRAPHY,
  getActiveThemeMode,
  type MacroleakThemeMode,
  type MacroleakThemePalette,
} from '@/composables/useTheme'

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false
  const proto = Object.getPrototypeOf(value) as unknown
  return proto === Object.prototype || proto === null
}

function isPrimaryChartSeries(s: ChartSeries): boolean {
  if (s.role && s.role.startsWith('fan_')) return false
  return s.role === 'primary' || (!s.role && !s.layer_id)
}

function isMutedComponentSeries(s: ChartSeries | undefined): boolean {
  const role = s?.role as string | null | undefined
  return role === 'component' || role === 'muted'
}

function isScatterPayload(chart: ChartPayload): boolean {
  return (
    chart.chart_type === 'scatter' ||
    chart.series.some((s) => s.type === 'scatter' && Boolean(s.x_data?.length))
  )
}

function isHeatmapPayload(chart: ChartPayload): boolean {
  return (
    chart.chart_type === 'heatmap' ||
    (chart.series.length > 0 && chart.series.every((s) => s.type === 'heatmap'))
  )
}

function rgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return `rgba(194, 107, 134, ${alpha})`
  const r = Number.parseInt(clean.slice(0, 2), 16)
  const g = Number.parseInt(clean.slice(2, 4), 16)
  const b = Number.parseInt(clean.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

export function cloneEChartsOptionValue<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value
  }
  if (Array.isArray(value)) {
    return value.map((item) => cloneEChartsOptionValue(item)) as unknown as T
  }
  if (!isPlainObject(value)) {
    return value
  }
  const cloned: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value)) {
    cloned[k] = cloneEChartsOptionValue(v)
  }
  return cloned as T
}

function asArray<T>(val: T | T[] | undefined | null): T[] {
  if (val === undefined || val === null) return []
  return Array.isArray(val) ? val : [val]
}

function resolveAxisFont(currentFont: unknown): string {
  if (typeof currentFont === 'string' && currentFont.toLowerCase().includes('mono')) {
    return MACROLEAK_TYPOGRAPHY.mono
  }
  return MACROLEAK_TYPOGRAPHY.sans
}

function resolveThemedSpreadFills(
  polarity: SpreadPolarity | null | undefined,
  palette: MacroleakThemePalette,
  isDark: boolean,
): { positiveFill: string; negativeFill: string } {
  const { spreadPolarityColors } = palette
  const alpha = isDark ? 0.22 : 0.17
  if (polarity === 'lower_good') {
    return {
      positiveFill: rgba(spreadPolarityColors.higherGoodNeg, alpha),
      negativeFill: rgba(spreadPolarityColors.higherGoodPos, alpha),
    }
  }
  if (polarity === 'neutral') {
    return {
      positiveFill: rgba(spreadPolarityColors.neutralPos, alpha),
      negativeFill: rgba(spreadPolarityColors.neutralNeg, alpha),
    }
  }
  return {
    positiveFill: rgba(spreadPolarityColors.higherGoodPos, alpha),
    negativeFill: rgba(spreadPolarityColors.higherGoodNeg, alpha),
  }
}

function remapTooltipHtml(html: string, palette: MacroleakThemePalette): string {
  const hexMap: Record<string, string> = {
    '#1c1c1c': palette.inkPrimary,
    '#2a2a28': palette.inkPrimary,
    '#4a4a48': palette.inkSecondary,
    '#52524e': palette.inkMuted,
    '#6b6b68': palette.inkMuted,
    '#8c8c88': palette.inkMuted,
    '#efefed': palette.borderHairline,
    '#fff5f3': palette.bgSubtle,
    '#fdf8ef': palette.bgSubtle,
    '#f2faf7': palette.bgSubtle,
    '#f2f2f0': palette.bgSubtle,
    '#9e331c': palette.semanticNegative,
    '#945412': palette.semanticWarning,
    '#156551': palette.semanticPositive,
    '#1b4f94': palette.accentSecondary,
    '#1f5aa6': palette.chartPalette[0],
  }

  let out = html.replace(
    /#(?:1c1c1c|2a2a28|4a4a48|52524e|6b6b68|8c8c88|efefed|fff5f3|fdf8ef|f2faf7|f2f2f0|9e331c|945412|156551|1b4f94|1f5aa6)\b/gi,
    (match) => hexMap[match.toLowerCase()] ?? match,
  )
  out = out.replace(/'IBM Plex Mono',monospace/g, MACROLEAK_TYPOGRAPHY.mono)
  out = out.replace(/IBM Plex Mono/g, 'JetBrains Mono')
  out = out.replace(/IBM Plex Sans/g, 'Instrument Sans')
  return out
}

function styleAxisObject(
  axis: Record<string, unknown>,
  palette: MacroleakThemePalette,
  labelColor: string,
): void {
  if (isPlainObject(axis.axisLine)) {
    if (isPlainObject(axis.axisLine.lineStyle)) {
      axis.axisLine.lineStyle.color = palette.borderStrong
    } else {
      axis.axisLine.lineStyle = { color: palette.borderStrong }
    }
  }
  if (isPlainObject(axis.splitLine) && isPlainObject(axis.splitLine.lineStyle)) {
    axis.splitLine.lineStyle.color = palette.borderHairline
  }
  if (isPlainObject(axis.axisLabel)) {
    axis.axisLabel.color = labelColor
    axis.axisLabel.fontFamily = resolveAxisFont(axis.axisLabel.fontFamily)
  }
  if (isPlainObject(axis.nameTextStyle)) {
    axis.nameTextStyle.color = palette.inkMuted
    axis.nameTextStyle.fontFamily = MACROLEAK_TYPOGRAPHY.mono
  }
}

function pickChartColor(
  chartPalette: MacroleakThemePalette['chartPalette'],
  idx: number,
): string {
  return chartPalette[idx % chartPalette.length] ?? chartPalette[0]
}

function resolveLineSeriesColor(
  meta: ChartSeries | undefined,
  hasStackedBars: boolean,
  counters: { primary: number; net: number; overlay: number },
  palette: MacroleakThemePalette,
): string {
  if (!meta) {
    const c = pickChartColor(palette.chartPalette, counters.primary)
    counters.primary += 1
    return c
  }
  const lid = (meta.layer_id || '').toLowerCase()
  const isOverlaidNet = hasStackedBars && isPrimaryChartSeries(meta)
  if (isOverlaidNet) {
    const c =
      palette.netOverlayColors[counters.net % palette.netOverlayColors.length] ??
      palette.inkPrimary
    counters.net += 1
    return c
  }
  if (isPrimaryChartSeries(meta)) {
    const c = pickChartColor(palette.chartPalette, counters.primary)
    counters.primary += 1
    return c
  }
  if (meta.role === 'baseline') {
    return palette.overlayColors.baseline
  }
  if (meta.role === 'zscore' || lid.startsWith('zscore_')) {
    return palette.overlayColors.zscore
  }
  if (meta.role === 'volatility' || lid === 'ewma_vol') {
    return palette.overlayColors.volatility
  }
  if (lid === 'drawdown') {
    return palette.overlayColors.drawdown
  }
  if (lid === 'trend_line') {
    return palette.overlayColors.trendLine
  }
  const fallbackList = [
    palette.overlayColors.zscore,
    palette.overlayColors.volatility,
    palette.overlayColors.trendLine,
    palette.overlayColors.drawdown,
  ]
  const c = fallbackList[counters.overlay % fallbackList.length] ?? palette.overlayColors.zscore
  counters.overlay += 1
  return c
}

export function applyMacroleakThemeToOption(
  baseOption: echarts.EChartsOption,
  chart: ChartPayload,
  mode?: MacroleakThemeMode,
): echarts.EChartsOption {
  const effectiveMode = mode ?? getActiveThemeMode()
  const isDark = effectiveMode === 'dark'
  const palette = isDark ? DARK_THEME_PALETTE : LIGHT_THEME_PALETTE
  const themed = cloneEChartsOptionValue(baseOption) as Record<string, unknown>

  // 1. Root palette & transparent surface
  themed.color = [...palette.chartPalette, palette.chartPalette[0], palette.chartPalette[1]]
  themed.backgroundColor = 'transparent'

  const isHeatmap = isHeatmapPayload(chart)
  const isScatter = isScatterPayload(chart)

  // 2. Axes
  for (const xAx of asArray(themed.xAxis)) {
    if (isPlainObject(xAx)) {
      styleAxisObject(xAx, palette, isHeatmap ? palette.inkPrimary : palette.inkMuted)
    }
  }
  for (const yAx of asArray(themed.yAxis)) {
    if (isPlainObject(yAx)) {
      styleAxisObject(yAx, palette, isHeatmap ? palette.inkSecondary : palette.inkMuted)
    }
  }

  // 2a. Facet Titles (Small Multiples)
  for (const t of asArray(themed.title)) {
    if (!isPlainObject(t) || !isPlainObject(t.textStyle)) continue
    const isBold = typeof t.textStyle.fontWeight === 'number' && t.textStyle.fontWeight >= 700
    t.textStyle.color = isBold ? palette.inkPrimary : palette.inkSecondary
    t.textStyle.fontFamily = MACROLEAK_TYPOGRAPHY.sans
  }

  // 3. Legend
  for (const leg of asArray(themed.legend)) {
    if (!isPlainObject(leg)) continue
    if (isPlainObject(leg.textStyle)) {
      leg.textStyle.color = palette.inkSecondary
      leg.textStyle.fontFamily = MACROLEAK_TYPOGRAPHY.sans
    }
    if (isPlainObject(leg.pageTextStyle)) {
      leg.pageTextStyle.color = palette.inkMuted
      leg.pageTextStyle.fontFamily = MACROLEAK_TYPOGRAPHY.sans
    }
    leg.pageIconColor = palette.inkSecondary
    leg.pageIconInactiveColor = palette.borderStrong
  }

  // 4. Toolbox
  if (isPlainObject(themed.toolbox)) {
    if (isPlainObject(themed.toolbox.iconStyle)) {
      themed.toolbox.iconStyle.borderColor = palette.inkMuted
    }
    if (
      isPlainObject(themed.toolbox.emphasis) &&
      isPlainObject(themed.toolbox.emphasis.iconStyle)
    ) {
      themed.toolbox.emphasis.iconStyle.borderColor = palette.inkPrimary
      themed.toolbox.emphasis.iconStyle.textFill = palette.inkSecondary
    }
  }

  // 5. Tooltip
  if (isPlainObject(themed.tooltip)) {
    themed.tooltip.backgroundColor = palette.bgElevated
    themed.tooltip.borderColor = palette.borderStrong
    if (isPlainObject(themed.tooltip.textStyle)) {
      themed.tooltip.textStyle.color = palette.inkPrimary
      themed.tooltip.textStyle.fontFamily = MACROLEAK_TYPOGRAPHY.sans
    }
    if (
      isPlainObject(themed.tooltip.axisPointer) &&
      isPlainObject(themed.tooltip.axisPointer.lineStyle)
    ) {
      themed.tooltip.axisPointer.lineStyle.color = palette.inkMuted
    }
    const origFormatter = themed.tooltip.formatter
    if (typeof origFormatter === 'function') {
      themed.tooltip.formatter = (...args: unknown[]) => {
        const res = (origFormatter as (...fnArgs: unknown[]) => unknown)(...args)
        if (typeof res === 'string') {
          return remapTooltipHtml(res, palette)
        }
        return res
      }
    }
  }

  // 6. VisualMap (Heatmap)
  for (const vm of asArray(themed.visualMap)) {
    if (!isPlainObject(vm)) continue
    if (isPlainObject(vm.inRange)) {
      vm.inRange.color = [...palette.heatmapScale]
    }
    if (isPlainObject(vm.outOfRange)) {
      vm.outOfRange.color = palette.bgSubtle
    }
    if (isPlainObject(vm.textStyle)) {
      vm.textStyle.color = palette.inkSecondary
      vm.textStyle.fontFamily = MACROLEAK_TYPOGRAPHY.mono
    }
  }

  // 7. Series & Custom Series
  const metaByName = new Map<string, ChartSeries>()
  for (const cs of chart.series) {
    metaByName.set(cs.name, cs)
  }

  const seriesList = asArray(themed.series)
  const hasStackedBars = seriesList.some(
    (s) => isPlainObject(s) && s.type === 'bar' && Boolean(s.stack),
  )

  const bandAlpha = isDark ? 0.2 : 0.14
  let bandIdx = 0
  let stackedBarIdx = 0
  let unstackedBarIdx = 0
  const lineCounters = { primary: 0, net: 0, overlay: 0 }

  const scatterSeriesNodes = seriesList.filter(
    (s) => isPlainObject(s) && s.type === 'scatter',
  )
  const scatterCount = scatterSeriesNodes.length
  const scatterColorByName = new Map<string, string>()
  let scatterIdx = 0
  for (const ss of scatterSeriesNodes) {
    if (isPlainObject(ss) && typeof ss.name === 'string') {
      scatterColorByName.set(ss.name, pickChartColor(palette.chartPalette, scatterIdx))
      scatterIdx += 1
    }
  }

  const rethemeMarkLinesAndAreas = (sObj: Record<string, unknown>) => {
    if (isPlainObject(sObj.markLine) && Array.isArray(sObj.markLine.data)) {
      for (const item of sObj.markLine.data) {
        if (!isPlainObject(item)) continue
        const isForecast = item.name === 'Forecast'
        const isX = 'xAxis' in item && item.xAxis !== undefined
        if (isPlainObject(item.lineStyle)) {
          if (isScatter) {
            item.lineStyle.color = palette.borderStrong
          } else if (isForecast) {
            item.lineStyle.color = palette.inkMuted
          } else if (isX) {
            item.lineStyle.color = palette.semanticNegative
          } else {
            item.lineStyle.color = palette.borderStrong
          }
        }
        if (isPlainObject(item.label)) {
          item.label.color = isForecast
            ? palette.inkMuted
            : isX && !isScatter
              ? palette.semanticNegative
              : palette.inkSecondary
          item.label.fontFamily = isForecast ? MACROLEAK_TYPOGRAPHY.mono : MACROLEAK_TYPOGRAPHY.sans
        }
      }
    }

    if (isPlainObject(sObj.markArea) && Array.isArray(sObj.markArea.data)) {
      for (const pair of sObj.markArea.data) {
        if (!Array.isArray(pair) || !isPlainObject(pair[0])) continue
        const head = pair[0]
        const isForecastArea = head.name === ''
        const isX = 'xAxis' in head && head.xAxis !== undefined
        if (isPlainObject(head.itemStyle)) {
          if (isForecastArea) {
            head.itemStyle.color = rgba(palette.inkMuted, isDark ? 0.08 : 0.05)
          } else if (isX) {
            head.itemStyle.color = rgba(palette.semanticNegative, isDark ? 0.14 : 0.09)
          } else {
            head.itemStyle.color = rgba(palette.accentSecondary, isDark ? 0.12 : 0.07)
          }
        }
        if (isPlainObject(head.label)) {
          head.label.color = palette.inkMuted
          head.label.fontFamily = MACROLEAK_TYPOGRAPHY.sans
        }
      }
    }
  }

  for (const rawSeries of seriesList) {
    if (!isPlainObject(rawSeries)) continue
    const sType = rawSeries.type
    const sName = typeof rawSeries.name === 'string' ? rawSeries.name : ''

    // 7a. Custom series ribbons & waterfall bridge
    if (sType === 'custom' && isPlainObject(rawSeries.itemPayload)) {
      const payload = rawSeries.itemPayload
      if (sName === '__spread_fill__' || 'positiveFill' in payload) {
        const fills = resolveThemedSpreadFills(chart.spread_polarity, palette, isDark)
        payload.positiveFill = fills.positiveFill
        payload.negativeFill = fills.negativeFill
      } else if ('fanLevel' in payload) {
        const level = payload.fanLevel as FanQuantileLevel
        const fanStyle = resolveFanBandStyle(level === 95 || level === 80 ? level : 50, isDark)
        payload.fill = fanStyle.fill
        if (isPlainObject(rawSeries.itemStyle)) {
          rawSeries.itemStyle.color = fanStyle.swatch
        } else {
          rawSeries.itemStyle = { color: fanStyle.swatch }
        }
      } else if (sName === '__trend_regime_bg__' || 'regimeSpans' in payload) {
        const pol = (payload.polarity as TrendSemanticPolarity | undefined) ?? 'higher_good'
        payload.regimeStylePalette = resolveTrendRegimeStylePalette(pol, isDark)
      } else if ('waterfallSteps' in payload) {
        const wfPalette = resolveWaterfallStylePalette(chart.spread_polarity, isDark)
        payload.stylePalette = wfPalette
        if (isPlainObject(rawSeries.itemStyle)) {
          rawSeries.itemStyle.color = wfPalette.totalFill
        }
        rethemeMarkLinesAndAreas(rawSeries)
      } else {
        const bandHex = sName.toLowerCase().includes('iqr')
          ? palette.chartPalette[2]
          : pickChartColor(palette.chartPalette, bandIdx % 4)
        payload.fill = rgba(bandHex, bandAlpha)
        bandIdx += 1
      }
      continue
    }

    // 7b. Heatmap series
    if (sType === 'heatmap') {
      if (isPlainObject(rawSeries.itemStyle)) {
        rawSeries.itemStyle.borderColor = palette.bgElevated
      }
      if (isPlainObject(rawSeries.label)) {
        rawSeries.label.fontFamily = MACROLEAK_TYPOGRAPHY.mono
      }
      if (
        isPlainObject(rawSeries.emphasis) &&
        isPlainObject(rawSeries.emphasis.itemStyle)
      ) {
        rawSeries.emphasis.itemStyle.borderColor = palette.inkPrimary
        rawSeries.emphasis.itemStyle.shadowColor = rgba(palette.inkPrimary, isDark ? 0.35 : 0.2)
      }
      if (Array.isArray(rawSeries.data)) {
        for (const cell of rawSeries.data) {
          if (!isPlainObject(cell)) continue
          const tuple = Array.isArray(cell.value) ? cell.value : []
          const rawZ =
            typeof tuple[3] === 'number'
              ? tuple[3]
              : typeof tuple[2] === 'number'
                ? tuple[2]
                : null
          if (rawZ === null) {
            if (isPlainObject(cell.itemStyle)) {
              cell.itemStyle.color = palette.bgSubtle
              cell.itemStyle.borderColor = palette.bgElevated
            }
            if (isPlainObject(cell.label)) {
              cell.label.color = palette.inkMuted
            }
          } else if (isPlainObject(cell.label)) {
            const highContrast = Math.abs(rawZ) >= 1.7
            cell.label.color = highContrast
              ? isDark
                ? '#151618'
                : '#FFFFFF'
              : palette.inkPrimary
          }
        }
      }
      continue
    }

    // 7c. Scatter trajectory lines & scatter dots
    if (isScatter) {
      if (sName.startsWith('__traj_old__')) {
        if (isPlainObject(rawSeries.lineStyle)) {
          rawSeries.lineStyle.color = palette.inkMuted
          rawSeries.lineStyle.opacity = isDark ? 0.55 : 0.65
        }
        continue
      }
      if (sName.startsWith('__traj__')) {
        const baseName = sName.slice('__traj__'.length)
        const c = scatterColorByName.get(baseName) ?? palette.chartPalette[0]
        if (isPlainObject(rawSeries.lineStyle)) {
          rawSeries.lineStyle.color = c
        }
        if (isPlainObject(rawSeries.markLine) && isPlainObject(rawSeries.markLine.lineStyle)) {
          rawSeries.markLine.lineStyle.color = c
        }
        continue
      }
      if (sType === 'scatter') {
        const c = scatterColorByName.get(sName) ?? palette.chartPalette[0]
        const latestColor = scatterCount === 1 ? palette.accentPrimary : c
        if (isPlainObject(rawSeries.itemStyle)) {
          rawSeries.itemStyle.color = c
        }
        if (Array.isArray(rawSeries.data)) {
          for (const pt of rawSeries.data) {
            if (!isPlainObject(pt)) continue
            const tuple = Array.isArray(pt.value) ? pt.value : []
            const role = typeof tuple[3] === 'string' ? tuple[3] : 'point'
            if (role === 'latest') {
              if (isPlainObject(pt.itemStyle)) {
                pt.itemStyle.color = latestColor
                pt.itemStyle.borderColor = palette.bgElevated
                pt.itemStyle.shadowColor = rgba(latestColor, 0.35)
              }
              if (isPlainObject(pt.label)) {
                pt.label.color = palette.inkPrimary
                pt.label.backgroundColor = rgba(palette.bgElevated, 0.94)
                pt.label.borderColor = latestColor
                pt.label.fontFamily = MACROLEAK_TYPOGRAPHY.mono
              }
            } else if (role === 'start') {
              if (isPlainObject(pt.itemStyle)) {
                pt.itemStyle.color = palette.bgElevated
                pt.itemStyle.borderColor = palette.inkMuted
              }
              if (isPlainObject(pt.label)) {
                pt.label.color = palette.inkMuted
                pt.label.backgroundColor = rgba(palette.bgElevated, 0.9)
                pt.label.fontFamily = MACROLEAK_TYPOGRAPHY.mono
              }
            } else if (role === 'recent') {
              if (isPlainObject(pt.itemStyle)) {
                pt.itemStyle.color = rgba(c, 0.85)
                pt.itemStyle.borderColor = palette.bgElevated
              }
            } else if (isPlainObject(pt.itemStyle)) {
              pt.itemStyle.color = rgba(palette.inkMuted, 0.65)
              pt.itemStyle.borderColor = palette.bgElevated
            }
          }
        }
        rethemeMarkLinesAndAreas(rawSeries)
        continue
      }
    }

    // 7d. Stacked & Unstacked Bar Series
    if (sType === 'bar') {
      if (rawSeries.stack) {
        const barColor = pickChartColor(palette.chartPalette, stackedBarIdx)
        stackedBarIdx += 1
        if (isPlainObject(rawSeries.itemStyle)) {
          rawSeries.itemStyle.color = barColor
          rawSeries.itemStyle.borderColor = rgba(palette.bgElevated, 0.8)
        }
      } else {
        const meta = metaByName.get(sName)
        const isSingleBar =
          seriesList.filter((s) => isPlainObject(s) && s.type === 'bar').length === 1
        if (isSingleBar && meta && isPrimaryChartSeries(meta)) {
          const hasNeg = meta.data.some((v) => typeof v === 'number' && v < 0)
          const posCol = hasNeg ? palette.semanticPositive : palette.chartPalette[0]
          if (isPlainObject(rawSeries.itemStyle)) {
            rawSeries.itemStyle.color = posCol
          }
          if (Array.isArray(rawSeries.data)) {
            for (const barItem of rawSeries.data) {
              if (!isPlainObject(barItem) || !isPlainObject(barItem.itemStyle)) continue
              const rawV = Array.isArray(barItem.value) ? barItem.value[1] : barItem.value
              const isNeg = typeof rawV === 'number' && rawV < 0
              barItem.itemStyle.color = isNeg ? palette.semanticNegative : posCol
            }
          }
        } else {
          const isBaselineBar = meta?.role === 'baseline'
          const barColor = isBaselineBar
            ? rgba(palette.overlayColors.baseline, 0.45)
            : pickChartColor(palette.chartPalette, unstackedBarIdx)
          if (!isBaselineBar) {
            unstackedBarIdx += 1
          }
          if (isPlainObject(rawSeries.itemStyle)) {
            rawSeries.itemStyle.color = barColor
          }
          if (Array.isArray(rawSeries.data)) {
            for (const barItem of rawSeries.data) {
              if (!isPlainObject(barItem) || !isPlainObject(barItem.itemStyle)) continue
              barItem.itemStyle.color = barColor
              barItem.itemStyle.borderColor = rgba(palette.bgElevated, 0.8)
            }
          }
        }
      }
      rethemeMarkLinesAndAreas(rawSeries)
      continue
    }

    // 7e. Line / Area Series
    if (sType === 'line') {
      if (sName === '__lowess_trend__') {
        if (isPlainObject(rawSeries.lineStyle)) {
          rawSeries.lineStyle.color = palette.inkPrimary
          rawSeries.lineStyle.opacity = isDark ? 0.82 : 0.76
        }
        if (isPlainObject(rawSeries.itemStyle)) {
          rawSeries.itemStyle.color = palette.inkPrimary
        }
        continue
      }
      if (sName.startsWith('__facet_ghost__')) {
        if (isPlainObject(rawSeries.lineStyle)) {
          rawSeries.lineStyle.color = palette.inkMuted
          rawSeries.lineStyle.opacity = isDark ? 0.2 : 0.16
        }
        continue
      }
      const meta = metaByName.get(sName)
      const isMutedComp = isMutedComponentSeries(meta)
      const lineColor = isMutedComp
        ? palette.overlayColors.baseline
        : resolveLineSeriesColor(meta, hasStackedBars, lineCounters, palette)
      if (isPlainObject(rawSeries.lineStyle)) {
        rawSeries.lineStyle.color = lineColor
        if (isMutedComp) {
          rawSeries.lineStyle.opacity = isDark ? 0.48 : 0.42
        }
      }
      if (isPlainObject(rawSeries.itemStyle)) {
        rawSeries.itemStyle.color = lineColor
        if ('borderColor' in rawSeries.itemStyle) {
          rawSeries.itemStyle.borderColor = palette.bgElevated
        }
      }
      if (isPlainObject(rawSeries.endLabel)) {
        rawSeries.endLabel.color = lineColor
        rawSeries.endLabel.fontFamily = MACROLEAK_TYPOGRAPHY.mono
      }
      if (isPlainObject(rawSeries.areaStyle)) {
        if (rawSeries.areaStyle.color instanceof echarts.graphic.LinearGradient) {
          rawSeries.areaStyle.color = new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: rgba(lineColor, 0.24) },
            { offset: 1, color: rgba(lineColor, 0.02) },
          ])
        } else {
          rawSeries.areaStyle.color = lineColor
        }
      }
      rethemeMarkLinesAndAreas(rawSeries)
    }
  }

  // 8. Visual cues graphic[]
  const graphicList = asArray(themed.graphic)
  if (graphicList.length > 0) {
    for (const g of graphicList) {
      if (!isPlainObject(g) || !isPlainObject(g.style)) continue
      const st = g.style
      st.backgroundColor = rgba(palette.bgElevated, 0.92)
      st.borderColor = palette.borderStrong
      st.fontFamily = MACROLEAK_TYPOGRAPHY.mono
      if (typeof st.fill === 'string') {
        const f = st.fill.toLowerCase()
        if (f === '#1f5aa6') st.fill = palette.chartPalette[0]
        else if (f === '#9e331c') st.fill = palette.semanticNegative
        else if (f === '#156551') st.fill = palette.semanticPositive
        else st.fill = palette.inkSecondary
      }
    }
    themed.graphic = graphicList
  }

  return themed as echarts.EChartsOption
}
