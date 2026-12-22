<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import * as echarts from 'echarts'
import AppButton from '@/components/AppButton.vue'
import ChartLayersControl from '@/components/ChartLayersControl.vue'
import ObservablePlotChart, {
  type ChartRenderEngine,
} from '@/components/ObservablePlotChart.vue'
import type { ChartPayload } from '@/api/reports'
import type { ChartHorizonPreset } from '@/charts/echarts/buildOption'

export type { ChartHorizonPreset }

const props = defineProps<{
  open: boolean
  chart: ChartPayload | null
  preparedChart?: ChartPayload | null
  chartIndex: number
  option: echarts.EChartsOption | null
  engine?: ChartRenderEngine
  canUsePlot?: boolean
  horizon: ChartHorizonPreset
  canHorizonZoom: boolean
  canRebase: boolean
  rebased: boolean
  rebaseBasePeriod: string | null
  canSpreadFill: boolean
  spreadFill: boolean
  activeLayerIds: string[]
  hasPanelGroupSibling: boolean
  pythonCopied?: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'update:engine', next: ChartRenderEngine): void
  (e: 'update:horizon', next: ChartHorizonPreset): void
  (e: 'update:rebased', next: boolean): void
  (e: 'update:spreadFill', next: boolean): void
  (e: 'update:activeLayerIds', next: string[]): void
  (e: 'export-csv'): void
  (e: 'export-svg'): void
  (e: 'copy-python'): void
  (e: 'focus-panel-group', panelGroup: string): void
}>()

const canvasEl = ref<HTMLDivElement | null>(null)
let instance: echarts.ECharts | null = null
let resizeObserver: ResizeObserver | null = null
let previousBodyOverflow = ''

const HORIZON_OPTIONS: ChartHorizonPreset[] = ['5Y', '10Y', 'MAX']

const activeEngine = computed<ChartRenderEngine>(() =>
  props.canUsePlot && props.engine === 'plot' ? 'plot' : 'echarts',
)

const disposeLightboxChart = () => {
  resizeObserver?.disconnect()
  resizeObserver = null
  if (instance) {
    instance.dispose()
    instance = null
  }
}

const syncLightboxChart = async () => {
  if (!props.open || !props.chart || !props.option || activeEngine.value !== 'echarts') {
    disposeLightboxChart()
    return
  }
  await nextTick()
  const el = canvasEl.value
  if (!el) return

  if (!instance) {
    instance = echarts.init(el)
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        instance?.resize()
      })
      resizeObserver.observe(el)
    }
  }
  instance.setOption(props.option, { notMerge: true })
  instance.resize()
}

const downloadHighResPng = () => {
  if (!instance || !props.chart) return
  const dataUrl = instance.getDataURL({
    type: 'png',
    pixelRatio: 2,
    backgroundColor: '#ffffff',
  })
  const slug = (props.chart.id || props.chart.title || 'chart')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
  const link = document.createElement('a')
  link.href = dataUrl
  link.download = `${slug || 'chart'}_16x9.png`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
}

const handleKeyDown = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && props.open) {
    e.preventDefault()
    emit('close')
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (typeof document !== 'undefined') {
      if (isOpen) {
        previousBodyOverflow = document.body.style.overflow
        document.body.style.overflow = 'hidden'
      } else {
        document.body.style.overflow = previousBodyOverflow
      }
    }
    if (isOpen) {
      void syncLightboxChart()
    } else {
      disposeLightboxChart()
    }
  },
)

watch(
  () => [props.option, activeEngine.value],
  () => {
    if (props.open) {
      void syncLightboxChart()
    }
  },
)

onMounted(() => {
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', handleKeyDown)
  }
  if (props.open) {
    void syncLightboxChart()
  }
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', handleKeyDown)
  }
  if (typeof document !== 'undefined' && props.open) {
    document.body.style.overflow = previousBodyOverflow
  }
  disposeLightboxChart()
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && chart"
      role="dialog"
      aria-modal="true"
      :aria-label="chart.title"
      @click.self="emit('close')"
      class="fixed inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6"
    >
      <div
        class="w-[min(96vw,1480px)] max-h-[94vh] bg-white rounded-2xl border border-silver shadow-2xl flex flex-col overflow-hidden"
      >
        <!-- Widescreen Presentation Header -->
        <header
          class="px-5 py-3.5 border-b border-border-gray bg-warm-white flex flex-wrap items-start justify-between gap-3 shrink-0"
        >
          <div class="flex flex-col gap-1 min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <span
                class="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] px-2 py-0.5 rounded bg-sand border border-border-gray text-charcoal"
              >
                Fig. {{ chartIndex + 1 }} · 16:9 Presentation View
              </span>
              <span
                v-if="chart.unit"
                class="font-mono text-[11px] px-2 py-0.5 rounded bg-white border border-border-gray text-graphite"
              >
                {{ rebased ? `Index (${rebaseBasePeriod || 'start'} = 100)` : chart.unit }}
              </span>
              <span
                v-if="chart.generated_by_skill"
                class="font-mono text-[11px] px-2 py-0.5 rounded bg-sand border border-border-gray text-chart-cobalt"
              >
                Skill: {{ chart.generated_by_skill }}
              </span>
              <span
                v-if="chart.renderer_hint"
                class="font-mono text-[10.5px] px-2 py-0.5 rounded bg-white border border-border-gray text-chart-emerald"
              >
                {{ chart.renderer_hint }}
              </span>
            </div>
            <h2 class="m-0 font-serif font-normal text-[20px] sm:text-[23px] leading-snug text-black">
              {{ chart.title }}
            </h2>
          </div>

          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <!-- Dual-Engine Switcher: ECharts | Plot SVG -->
            <div
              v-if="canUsePlot"
              role="group"
              aria-label="Chart visualization engine"
              class="inline-flex items-center rounded-lg border border-border-gray bg-sand p-0.5"
            >
              <button
                type="button"
                :aria-pressed="activeEngine === 'echarts'"
                @click="emit('update:engine', 'echarts')"
                :class="[
                  'px-2.5 py-1 rounded-md font-mono text-[11px] font-medium transition cursor-pointer border-none',
                  activeEngine === 'echarts'
                    ? 'bg-white text-black shadow-2xs'
                    : 'bg-transparent text-stone-gray hover:text-black',
                ]"
              >
                ECharts
              </button>
              <button
                type="button"
                :aria-pressed="activeEngine === 'plot'"
                @click="emit('update:engine', 'plot')"
                :class="[
                  'px-2.5 py-1 rounded-md font-mono text-[11px] font-medium transition cursor-pointer border-none',
                  activeEngine === 'plot'
                    ? 'bg-white text-black shadow-2xs'
                    : 'bg-transparent text-stone-gray hover:text-black',
                ]"
              >
                Plot SVG
              </button>
            </div>

            <AppButton variant="compact" @click="emit('export-csv')" title="Export aligned CSV panel">
              Export CSV
            </AppButton>
            <AppButton
              v-if="canUsePlot"
              variant="compact"
              @click="emit('export-svg')"
              title="Download pure publication-grade vector SVG"
            >
              Save SVG
            </AppButton>
            <AppButton
              v-if="activeEngine === 'echarts'"
              variant="compact"
              @click="downloadHighResPng"
              title="Save 2x PNG snapshot"
            >
              Save PNG
            </AppButton>
            <AppButton variant="outline" @click="emit('close')" class="!px-3 !py-1.5 !text-[12px]">
              Close (Esc)
            </AppButton>
          </div>
        </header>

        <!-- Interactive Action & Diagnostic Layer Toolbar -->
        <div
          v-if="
            canHorizonZoom ||
            canRebase ||
            canSpreadFill ||
            (chart.available_layers && chart.available_layers.length > 0)
          "
          class="px-5 py-2.5 border-b border-light-gray bg-white flex flex-wrap items-start justify-between gap-3 shrink-0"
        >
          <div class="flex flex-wrap items-center gap-2">
            <!-- Horizon Quick-Zoom Pills -->
            <div
              v-if="canHorizonZoom"
              role="group"
              aria-label="Chart time horizon"
              class="inline-flex items-center rounded-lg border border-border-gray bg-sand p-0.5"
            >
              <button
                v-for="h in HORIZON_OPTIONS"
                :key="h"
                type="button"
                @click="emit('update:horizon', h)"
                :class="[
                  'px-2.5 py-1 rounded-md font-mono text-[11px] font-medium transition cursor-pointer border-none',
                  horizon === h
                    ? 'bg-white text-black shadow-2xs'
                    : 'bg-transparent text-stone-gray hover:text-black',
                ]"
              >
                {{ h === 'MAX' ? 'Max' : h }}
              </button>
            </div>

            <!-- Rebase 100 Toggle -->
            <button
              v-if="canRebase"
              type="button"
              :aria-pressed="rebased"
              @click="emit('update:rebased', !rebased)"
              :class="[
                'px-2.5 py-1 rounded-lg border font-mono text-[11px] font-medium transition cursor-pointer',
                rebased
                  ? 'bg-black border-black text-white'
                  : 'bg-white border-border-gray text-charcoal hover:border-smoke',
              ]"
            >
              Rebase 100{{ rebased && rebaseBasePeriod ? ` (${rebaseBasePeriod})` : '' }}
            </button>

            <!-- 2-Line Spread Fill Toggle -->
            <button
              v-if="canSpreadFill"
              type="button"
              :aria-pressed="spreadFill"
              @click="emit('update:spreadFill', !spreadFill)"
              :class="[
                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition cursor-pointer',
                spreadFill
                  ? 'bg-black border-black text-white'
                  : 'bg-white border-border-gray text-charcoal hover:border-smoke',
              ]"
            >
              <span
                aria-hidden="true"
                class="inline-block w-2 h-2 rounded-full bg-gradient-to-r from-chart-emerald to-chart-vermilion"
              ></span>
              Spread Fill
            </button>
          </div>

          <ChartLayersControl
            v-if="(chart.available_layers && chart.available_layers.length > 0) || canSpreadFill"
            :available-layers="chart.available_layers ?? []"
            :active-layer-ids="activeLayerIds"
            :has-panel-group-sibling="hasPanelGroupSibling"
            :panel-group="chart.panel_group"
            :can-spread-fill="canSpreadFill"
            :spread-fill-active="spreadFill"
            @update:active-layer-ids="(next) => emit('update:activeLayerIds', next)"
            @update:spread-fill-active="(next) => emit('update:spreadFill', next)"
            @focus-panel-group="(pg) => emit('focus-panel-group', pg)"
          />
        </div>

        <!-- 16:9 High-Resolution ECharts / Observable Plot Stage -->
        <div class="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 bg-white flex flex-col gap-2.5">
          <div
            v-if="activeEngine === 'plot'"
            class="w-full aspect-video max-h-[68vh] min-h-[360px] bg-white border border-light-gray rounded-xl overflow-hidden"
          >
            <ObservablePlotChart
              :chart="preparedChart ?? chart"
              :active-layer-ids="activeLayerIds"
              :spread-fill="spreadFill"
              is-lightbox
            />
          </div>
          <div
            v-else
            ref="canvasEl"
            class="w-full aspect-video max-h-[68vh] min-h-[360px] bg-white border border-light-gray rounded-xl"
          ></div>

          <footer
            class="flex flex-wrap items-center justify-between gap-2 text-[12px] text-stone-gray px-1"
          >
            <span v-if="chart.source">Source: {{ chart.source }}</span>
            <span v-if="activeEngine === 'plot'" class="font-mono text-[11px] ml-auto">
              Esc to exit
            </span>
            <span v-else-if="chart.chart_type === 'heatmap'" class="font-mono text-[11px] ml-auto">
              Diverging robust Z-score scale (−3.0σ cold · 0σ neutral · +3.0σ hot) · Esc to exit fullscreen
            </span>
            <span v-else class="font-mono text-[11px] ml-auto">
              Ctrl + wheel to zoom · Esc to exit fullscreen
            </span>
          </footer>
        </div>
      </div>
    </div>
  </Teleport>
</template>
