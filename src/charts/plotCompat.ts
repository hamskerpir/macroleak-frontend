import type { ChartPayload } from '@/api/reports'
import {
  isFanChartPayload,
  isHeatmapChartPayload,
  isScatterChartPayload,
  isWaterfallChartPayload,
} from '@/charts/echarts/buildOption'

export type ChartRenderEngine = 'echarts' | 'plot'

export function isIrfHorizonCategories(categories: string[]): boolean {
  if (categories.length < 3) return false
  let irfMatches = 0
  for (const cat of categories) {
    if (/^(?:h\s*=\s*)?\d{1,3}$/i.test(cat.trim())) {
      irfMatches += 1
    }
  }
  return irfMatches >= Math.ceil(categories.length * 0.85)
}

export function isObservablePlotCompatible(chart: ChartPayload): boolean {
  if (
    isHeatmapChartPayload(chart) ||
    isScatterChartPayload(chart) ||
    isFanChartPayload(chart) ||
    isWaterfallChartPayload(chart)
  ) {
    return false
  }
  if (chart.series.some((s) => !s.layer_id && (s.y_axis_index ?? 0) === 1)) {
    return false
  }
  return chart.categories.length >= 2 && chart.series.length >= 1
}

export function resolveDefaultRenderEngine(_chart?: ChartPayload): ChartRenderEngine {
  return 'echarts'
}
