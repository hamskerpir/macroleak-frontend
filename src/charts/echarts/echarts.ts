import * as echarts from 'echarts/core'
import {
  LineChart,
  BarChart,
  ScatterChart,
  HeatmapChart,
  CustomChart,
} from 'echarts/charts'
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
  TitleComponent,
  DataZoomComponent,
  ToolboxComponent,
  MarkLineComponent,
  MarkAreaComponent,
  MarkPointComponent,
  VisualMapComponent,
  AxisPointerComponent,
  GraphicComponent,
} from 'echarts/components'
import { CanvasRenderer, SVGRenderer } from 'echarts/renderers'

echarts.use([
  LineChart,
  BarChart,
  ScatterChart,
  HeatmapChart,
  CustomChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  TitleComponent,
  DataZoomComponent,
  ToolboxComponent,
  MarkLineComponent,
  MarkAreaComponent,
  MarkPointComponent,
  VisualMapComponent,
  AxisPointerComponent,
  GraphicComponent,
  CanvasRenderer,
  SVGRenderer,
])

export type * from 'echarts'
export type ECharts = echarts.ECharts

export const { init, connect, disconnect, registerCustomSeries, getInstanceByDom, graphic } =
  echarts
export default echarts
