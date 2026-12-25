<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount, defineAsyncComponent } from 'vue'
import * as echarts from '@/charts/echarts/echarts'
import ChartLayersControl from '@/components/ChartLayersControl.vue'
import type { ChartRenderEngine } from '@/charts/plotCompat'
import type { ChartPayload } from '@/api/reports'
import type { ChartHorizonPreset } from '@/charts/echarts/buildOption'
import type { HowToReadLine } from '@/charts/howToRead'
import type { PlaybookLanguage } from '@/api/playbooks'

const ObservablePlotChart = defineAsyncComponent(
  () => import('@/components/ObservablePlotChart.vue'),
)

export type { ChartHorizonPreset }

export interface ChartDiagnosticBadgeLite {
  key: string
  label: string
  tone: 'emerald' | 'amber' | 'cobalt' | 'vermilion' | 'neutral'
  tooltip: string
}

const props = withDefaults(
  defineProps<{
    open: boolean
    chart: ChartPayload | null
    preparedChart?: ChartPayload | null
    chartIndex: number
    totalCharts?: number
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
    howToReadLines?: HowToReadLine[]
    diagnosticBadges?: ChartDiagnosticBadgeLite[]
    lang?: PlaybookLanguage
    copiedExportToken?: string | null
  }>(),
  {
    totalCharts: 1,
    howToReadLines: () => [],
    diagnosticBadges: () => [],
    lang: 'en',
    copiedExportToken: null,
  },
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'prev-chart'): void
  (e: 'next-chart'): void
  (e: 'update:engine', next: ChartRenderEngine): void
  (e: 'update:horizon', next: ChartHorizonPreset): void
  (e: 'update:rebased', next: boolean): void
  (e: 'update:spreadFill', next: boolean): void
  (e: 'update:cues', next: boolean): void
  (e: 'update:activeLayerIds', next: string[]): void
  (e: 'export-csv'): void
  (e: 'export-svg'): void
  (e: 'copy-svg'): void
  (e: 'copy-csv'): void
  (e: 'copy-python'): void
  (e: 'focus-panel-group', panelGroup: string): void
}>()

const canvasEl = ref<HTMLDivElement | null>(null)
const lightboxInfoWrapperEl = ref<HTMLElement | null>(null)
const infoPinned = ref(false)
const localCopiedPng = ref(false)
let localCopiedPngTimer: ReturnType<typeof setTimeout> | null = null
let instance: echarts.ECharts | null = null
let resizeObserver: ResizeObserver | null = null
let resizeRafId: number | null = null
let previousBodyOverflow = ''

const HORIZON_OPTIONS: ChartHorizonPreset[] = ['5Y', '10Y', 'MAX']

const activeEngine = computed<ChartRenderEngine>(() =>
  props.canUsePlot && props.engine === 'plot' ? 'plot' : 'echarts',
)

const isRu = computed(() => props.lang === 'ru')
const howToReadHeading = computed(() => (isRu.value ? 'Как читать' : 'How to read'))
const sourceHeading = computed(() => (isRu.value ? 'Источник' : 'Source'))
const diagnosticsHeading = computed(() => (isRu.value ? 'Диагностика' : 'Diagnostics'))

const hasInfoContent = computed(() =>
  Boolean(
    props.chart?.source ||
      props.howToReadLines.length > 0 ||
      props.diagnosticBadges.length > 0,
  ),
)

const canGoPrev = computed(() => props.totalCharts > 1 && props.chartIndex > 0)
const canGoNext = computed(
  () => props.totalCharts > 1 && props.chartIndex < props.totalCharts - 1,
)

const isCsvCopied = computed(
  () =>
    props.copiedExportToken === 'csv' || Boolean(props.copiedExportToken?.endsWith(':csv')),
)
const isSvgCopied = computed(
  () =>
    props.copiedExportToken === 'svg' || Boolean(props.copiedExportToken?.endsWith(':svg')),
)
const isPngCopied = computed(
  () =>
    localCopiedPng.value ||
    props.copiedExportToken === 'png' ||
    Boolean(props.copiedExportToken?.endsWith(':png')),
)

const diagnosticBadgeClass = (tone: ChartDiagnosticBadgeLite['tone']): string => {
  if (tone === 'emerald') return 'bg-[#f2faf7] border-[#b7dfd4] text-[#156551]'
  if (tone === 'amber') return 'bg-[#fdf8ef] border-[#ebd2a4] text-[#945412]'
  if (tone === 'vermilion') return 'bg-[#fff5f3] border-[#e8b4a8] text-[#9e331c]'
  if (tone === 'cobalt') return 'bg-[#f2f6fc] border-[#bdd0ee] text-[#1b4f94]'
  return 'bg-sand border-border-gray text-graphite'
}

const markLocalPngCopied = () => {
  localCopiedPng.value = true
  if (localCopiedPngTimer) clearTimeout(localCopiedPngTimer)
  localCopiedPngTimer = setTimeout(() => {
    localCopiedPng.value = false
  }, 1500)
}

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

const copyHighResPng = async () => {
  if (!instance || typeof navigator === 'undefined' || !navigator.clipboard) return
  try {
    const dataUrl = instance.getDataURL({
      type: 'png',
      pixelRatio: 2,
      backgroundColor: '#ffffff',
    })
    const res = await fetch(dataUrl)
    const blob = await res.blob()
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      markLocalPngCopied()
    }
  } catch {
    // Clipboard image write denied or unsupported by browser
  }
}

const handleGlobalClick = (e: MouseEvent) => {
  if (!props.open || !infoPinned.value) return
  const target = e.target as Node | null
  if (!target || !lightboxInfoWrapperEl.value?.contains(target)) {
    infoPinned.value = false
  }
}

const handleKeyDown = (e: KeyboardEvent) => {
  if (!props.open) return
  if (e.key === 'Escape') {
    e.preventDefault()
    if (infoPinned.value) {
      infoPinned.value = false
      return
    }
    emit('close')
    return
  }

  if (e.metaKey || e.ctrlKey || e.altKey) return
  const target = e.target as HTMLElement | null
  const tag = target?.tagName
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || target?.isContentEditable) {
    return
  }

  if (e.key === 'ArrowLeft' && canGoPrev.value) {
    e.preventDefault()
    emit('prev-chart')
  } else if (e.key === 'ArrowRight' && canGoNext.value) {
    e.preventDefault()
    emit('next-chart')
  }
}

watch(
  () => [props.open, props.chartIndex],
  () => {
    infoPinned.value = false
    localCopiedPng.value = false
    if (localCopiedPngTimer) {
      clearTimeout(localCopiedPngTimer)
      localCopiedPngTimer = null
    }
  },
)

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
    window.addEventListener('click', handleGlobalClick, true)
  }
  if (props.open) {
    void syncLightboxChart()
  }
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', handleKeyDown)
    window.removeEventListener('click', handleGlobalClick, true)
  }
  if (localCopiedPngTimer) {
    clearTimeout(localCopiedPngTimer)
    localCopiedPngTimer = null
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
        class="w-[min(96vw,1480px)] max-h-[94vh] bg-white rounded-[3px] border border-silver shadow-xl flex flex-col overflow-visible"
      >
        <!-- Header -->
        <header
          class="relative z-40 px-5 py-3 rounded-t-[3px] border-b border-border-gray bg-white flex flex-wrap items-start justify-between gap-3 shrink-0"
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
            <!-- Chart Navigation (← 1 / N →) -->
            <div
              v-if="totalCharts > 1"
              role="group"
              :aria-label="isRu ? 'Навигация по графикам' : 'Chart navigation'"
              class="inline-flex items-center rounded-[3px] border border-border-gray divide-x divide-border-gray bg-white"
            >
              <button
                type="button"
                :disabled="!canGoPrev"
                aria-label="Previous chart"
                title="Previous chart (←)"
                @click="emit('prev-chart')"
                class="px-2 py-1 font-mono text-[11px] text-charcoal hover:bg-warm-white hover:text-black transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-white"
              >
                ←
              </button>
              <span class="px-2 py-1 font-mono text-[11px] text-stone-gray tabular-nums select-none">
                {{ chartIndex + 1 }} / {{ totalCharts }}
              </span>
              <button
                type="button"
                :disabled="!canGoNext"
                aria-label="Next chart"
                title="Next chart (→)"
                @click="emit('next-chart')"
                class="px-2 py-1 font-mono text-[11px] text-charcoal hover:bg-warm-white hover:text-black transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-white"
              >
                →
              </button>
            </div>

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

            <!-- Copy to Clipboard Group (CSV / SVG / PNG) -->
            <div class="inline-flex items-center rounded-[3px] border border-border-gray divide-x divide-border-gray bg-white">
              <button
                type="button"
                @click="emit('copy-csv')"
                title="Copy CSV data to clipboard"
                :class="[
                  'px-2 py-1 font-mono text-[11px] transition-colors cursor-pointer',
                  isCsvCopied
                    ? 'text-chart-emerald bg-warm-white'
                    : 'text-charcoal hover:bg-warm-white hover:text-black',
                ]"
              >
                {{ isCsvCopied ? '✓ CSV' : 'Copy CSV' }}
              </button>
              <button
                v-if="canUsePlot"
                type="button"
                @click="emit('copy-svg')"
                title="Copy vector SVG markup to clipboard"
                :class="[
                  'px-2 py-1 font-mono text-[11px] transition-colors cursor-pointer',
                  isSvgCopied
                    ? 'text-chart-emerald bg-warm-white'
                    : 'text-charcoal hover:bg-warm-white hover:text-black',
                ]"
              >
                {{ isSvgCopied ? '✓ SVG' : 'Copy SVG' }}
              </button>
              <button
                v-if="activeEngine === 'echarts'"
                type="button"
                @click="copyHighResPng"
                title="Copy 2x PNG snapshot to clipboard"
                :class="[
                  'px-2 py-1 font-mono text-[11px] transition-colors cursor-pointer',
                  isPngCopied
                    ? 'text-chart-emerald bg-warm-white'
                    : 'text-charcoal hover:bg-warm-white hover:text-black',
                ]"
              >
                {{ isPngCopied ? '✓ PNG' : 'Copy PNG' }}
              </button>
            </div>

            <!-- Chart Info (How to read, Diagnostics, Source) with hover & click-to-pin -->
            <div
              v-if="hasInfoContent"
              ref="lightboxInfoWrapperEl"
              class="relative group"
              @click.stop
            >
              <button
                type="button"
                aria-label="Chart info"
                :aria-expanded="infoPinned"
                :title="
                  isRu
                    ? 'Как читать, источник и диагностика (клик — закрепить)'
                    : 'How to read, source & diagnostics (click to pin)'
                "
                @click.stop="infoPinned = !infoPinned"
                :class="[
                  'w-7 h-7 inline-flex items-center justify-center rounded-[3px] border-none transition-colors cursor-pointer',
                  infoPinned
                    ? 'bg-black text-white'
                    : 'bg-transparent text-stone-gray hover:text-black hover:bg-warm-white',
                ]"
              >
                <svg
                  aria-hidden="true"
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <circle cx="8" cy="8" r="6" />
                  <path d="M8 7.25v3.5" />
                  <circle cx="8" cy="5" r="0.5" fill="currentColor" stroke="none" />
                </svg>
              </button>

              <div
                role="tooltip"
                @click.stop
                :class="[
                  'transition-opacity duration-150 absolute right-0 top-full pt-1.5 z-50',
                  infoPinned
                    ? 'visible opacity-100 pointer-events-auto'
                    : 'invisible opacity-0 pointer-events-none group-hover:visible group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:visible group-focus-within:opacity-100 group-focus-within:pointer-events-auto',
                ]"
              >
                <div
                  class="w-[300px] sm:w-[340px] max-h-[65vh] overflow-y-auto rounded-[3px] border border-silver bg-white p-3 shadow-lg font-mono text-[10.5px] text-charcoal select-text flex flex-col gap-2"
                >
                  <div v-if="howToReadLines.length > 0" class="flex flex-col gap-1.5">
                    <span
                      class="uppercase tracking-[0.06em] text-stone-gray text-[9.5px] font-semibold"
                    >
                      {{ howToReadHeading }}
                    </span>
                    <div class="flex flex-col gap-1 font-sans text-[11px] leading-[1.38] text-charcoal">
                      <div
                        v-for="item in howToReadLines"
                        :key="item.key"
                        class="flex flex-col"
                      >
                        <span>
                          <strong
                            class="font-mono text-[9.5px] uppercase tracking-[0.04em] text-stone-gray font-semibold mr-1.5"
                          >{{ item.label }}:</strong>{{ item.text }}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div
                    v-if="diagnosticBadges.length > 0"
                    :class="[
                      'flex flex-col gap-1.5',
                      howToReadLines.length > 0 ? 'pt-2 border-t border-light-gray' : '',
                    ]"
                  >
                    <span
                      class="uppercase tracking-[0.06em] text-stone-gray text-[9.5px] font-semibold"
                    >
                      {{ diagnosticsHeading }}
                    </span>
                    <div class="flex flex-wrap items-center gap-1">
                      <span
                        v-for="badge in diagnosticBadges"
                        :key="badge.key"
                        :title="badge.tooltip"
                        :class="[
                          'font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-[2px] border whitespace-nowrap',
                          diagnosticBadgeClass(badge.tone),
                        ]"
                      >
                        {{ badge.label }}
                      </span>
                    </div>
                  </div>

                  <div
                    v-if="chart.source"
                    :class="[
                      'flex flex-col gap-1',
                      howToReadLines.length > 0 || diagnosticBadges.length > 0
                        ? 'pt-2 border-t border-light-gray'
                        : '',
                    ]"
                  >
                    <span
                      class="uppercase tracking-[0.06em] text-stone-gray text-[9.5px] font-semibold"
                    >
                      {{ sourceHeading }}
                    </span>
                    <span class="leading-snug text-black break-words">
                      {{ chart.source }}
                    </span>
                  </div>
                </div>
              </div>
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
          class="relative z-30 px-5 py-2 border-b border-light-gray bg-warm-white/60 flex flex-wrap items-center justify-between gap-2 shrink-0"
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
            :key="chart?.id ?? chartIndex"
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
        <div class="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 bg-white flex flex-col gap-2 rounded-b-[3px]">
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
            <span class="font-mono text-[10.5px] ml-auto text-stone-gray/80">
              {{ totalCharts > 1 ? '← / → · Esc' : 'Esc' }}
            </span>
          </footer>
        </div>
      </div>
    </div>
  </Teleport>
</template>
