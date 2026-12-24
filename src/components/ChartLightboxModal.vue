<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount, defineAsyncComponent } from 'vue'
import * as echarts from '@/charts/echarts/echarts'
import ChartLayersControl from '@/components/ChartLayersControl.vue'
import type { ChartRenderEngine } from '@/charts/plotCompat'
import type { ChartPayload } from '@/api/reports'
import type { ChartHorizonPreset } from '@/charts/echarts/buildOption'

const ObservablePlotChart = defineAsyncComponent(
  () => import('@/components/ObservablePlotChart.vue'),
)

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
  canCues?: boolean
  cues?: boolean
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
  (e: 'update:cues', next: boolean): void
  (e: 'update:activeLayerIds', next: string[]): void
  (e: 'export-csv'): void
  (e: 'export-svg'): void
  (e: 'copy-python'): void
  (e: 'focus-panel-group', panelGroup: string): void
}>()

const canvasEl = ref<HTMLDivElement | null>(null)
let instance: echarts.ECharts | null = null
let resizeObserver: ResizeObserver | null = null
let resizeRafId: number | null = null
let previousBodyOverflow = ''

const HORIZON_OPTIONS: ChartHorizonPreset[] = ['5Y', '10Y', 'MAX']

const activeEngine = computed<ChartRenderEngine>(() =>
  props.canUsePlot && props.engine === 'plot' ? 'plot' : 'echarts',
)

const disposeLightboxChart = () => {
  if (typeof window !== 'undefined' && resizeRafId !== null) {
    window.cancelAnimationFrame(resizeRafId)
    resizeRafId = null
  }
  resizeObserver?.disconnect()
  resizeObserver = null
  if (instance) {
    instance.dispose()
    instance = null
  }
}

const scheduleLightboxResize = () => {
  if (typeof window === 'undefined') {
    instance?.resize()
    return
  }
  if (resizeRafId !== null) return
  resizeRafId = window.requestAnimationFrame(() => {
    resizeRafId = null
    instance?.resize()
  })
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
        scheduleLightboxResize()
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
      class="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-6"
    >
      <div
        class="w-[min(96vw,1480px)] max-h-[94vh] bg-white rounded-[3px] border border-silver shadow-xl flex flex-col overflow-hidden"
      >
        <!-- Header -->
        <header
          class="px-5 py-3 border-b border-border-gray bg-white flex flex-wrap items-start justify-between gap-3 shrink-0"
        >
          <div class="flex flex-col gap-0.5 min-w-0">
            <h2 class="m-0 font-sans font-semibold text-[17px] sm:text-[19px] leading-snug tracking-[-0.01em] text-black">
              {{ chart.title }}
            </h2>
            <span
              v-if="chart.unit"
              class="font-mono text-[11px] text-stone-gray"
            >
              {{ rebased ? `Index (${rebaseBasePeriod || 'start'} = 100)` : chart.unit }}
            </span>
          </div>

          <div class="flex flex-wrap items-center gap-1.5 shrink-0">
            <!-- Dual-Engine Switcher: ECharts | Plot SVG -->
            <div
              v-if="canUsePlot"
              role="group"
              aria-label="Chart visualization engine"
              class="inline-flex items-center rounded-[3px] border border-border-gray bg-warm-white p-0.5"
            >
              <button
                type="button"
                :aria-pressed="activeEngine === 'echarts'"
                @click="emit('update:engine', 'echarts')"
                :class="[
                  'px-2 py-0.5 rounded-[2px] font-mono text-[11px] font-medium transition-colors cursor-pointer border-none',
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
                  'px-2 py-0.5 rounded-[2px] font-mono text-[11px] font-medium transition-colors cursor-pointer border-none',
                  activeEngine === 'plot'
                    ? 'bg-white text-black shadow-2xs'
                    : 'bg-transparent text-stone-gray hover:text-black',
                ]"
              >
                Plot SVG
              </button>
            </div>

            <div class="inline-flex items-center rounded-[3px] border border-border-gray divide-x divide-border-gray bg-white">
              <button
                type="button"
                @click="emit('export-csv')"
                title="Export aligned CSV panel"
                class="px-2 py-1 font-mono text-[11px] text-charcoal hover:bg-warm-white hover:text-black transition-colors cursor-pointer"
              >
                CSV
              </button>
              <button
                v-if="canUsePlot"
                type="button"
                @click="emit('export-svg')"
                title="Download vector SVG"
                class="px-2 py-1 font-mono text-[11px] text-charcoal hover:bg-warm-white hover:text-black transition-colors cursor-pointer"
              >
                SVG
              </button>
              <button
                v-if="activeEngine === 'echarts'"
                type="button"
                @click="downloadHighResPng"
                title="Save 2x PNG snapshot"
                class="px-2 py-1 font-mono text-[11px] text-charcoal hover:bg-warm-white hover:text-black transition-colors cursor-pointer"
              >
                PNG
              </button>
            </div>

            <button
              type="button"
              aria-label="Close fullscreen chart"
              title="Close (Esc)"
              @click="emit('close')"
              class="w-7 h-7 inline-flex items-center justify-center rounded-[3px] text-stone-gray hover:text-black hover:bg-warm-white transition-colors cursor-pointer"
            >
              <svg
                aria-hidden="true"
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
              >
                <path d="M4 4l8 8M12 4l-8 8" />
              </svg>
            </button>
          </div>
        </header>

        <!-- Interactive Action & Diagnostic Layer Toolbar -->
        <div
          v-if="
            canHorizonZoom ||
            canRebase ||
            canSpreadFill ||
            canCues ||
            (chart.available_layers && chart.available_layers.length > 0)
          "
          class="px-5 py-2 border-b border-light-gray bg-warm-white/60 flex flex-wrap items-center justify-between gap-2 shrink-0"
        >
          <div class="flex flex-wrap items-center gap-2">
            <!-- Horizon Quick-Zoom Pills -->
            <div
              v-if="canHorizonZoom"
              role="group"
              aria-label="Chart time horizon"
              class="inline-flex items-center rounded-[3px] border border-border-gray bg-white p-0.5"
            >
              <button
                v-for="h in HORIZON_OPTIONS"
                :key="h"
                type="button"
                @click="emit('update:horizon', h)"
                :class="[
                  'px-2 py-0.5 rounded-[2px] font-mono text-[11px] font-medium transition-colors cursor-pointer border-none',
                  horizon === h
                    ? 'bg-sand text-black'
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
                'px-2 py-1 rounded-[3px] border font-mono text-[11px] font-medium transition-colors cursor-pointer',
                rebased
                  ? 'bg-black border-black text-white'
                  : 'bg-white border-border-gray text-charcoal hover:border-smoke',
              ]"
            >
              Rebase 100{{ rebased && rebaseBasePeriod ? ` (${rebaseBasePeriod})` : '' }}
            </button>
          </div>

          <ChartLayersControl
            v-if="
              (chart.available_layers && chart.available_layers.length > 0) ||
              canSpreadFill ||
              canCues
            "
            :available-layers="chart.available_layers ?? []"
            :active-layer-ids="activeLayerIds"
            :has-panel-group-sibling="hasPanelGroupSibling"
            :panel-group="chart.panel_group"
            :can-spread-fill="canSpreadFill"
            :spread-fill-active="spreadFill"
            :render-engine="activeEngine"
            :can-cues="canCues"
            :cues-active="cues"
            @update:active-layer-ids="(next) => emit('update:activeLayerIds', next)"
            @update:spread-fill-active="(next) => emit('update:spreadFill', next)"
            @update:cues-active="(next) => emit('update:cues', next)"
            @focus-panel-group="(pg) => emit('focus-panel-group', pg)"
          />
        </div>

        <!-- 16:9 High-Resolution ECharts / Observable Plot Stage -->
        <div class="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 bg-white flex flex-col gap-2">
          <div
            v-if="activeEngine === 'plot'"
            class="w-full aspect-video max-h-[68vh] min-h-[360px] bg-white border border-light-gray rounded-[3px] overflow-hidden"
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
            class="w-full aspect-video max-h-[68vh] min-h-[360px] bg-white border border-light-gray rounded-[3px]"
          ></div>

          <footer
            class="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-stone-gray px-0.5"
          >
            <span v-if="chart.source" class="font-mono text-[11px] select-text">
              {{ chart.source }}
            </span>
            <span class="font-mono text-[10.5px] ml-auto text-stone-gray/80">Esc</span>
          </footer>
        </div>
      </div>
    </div>
  </Teleport>
</template>
