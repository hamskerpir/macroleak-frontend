<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from '@/charts/echarts/echarts'
import AppBadge, { type AppBadgeTone } from '@/components/AppBadge.vue'
import AppButton from '@/components/AppButton.vue'
import ChartLayersControl from '@/components/ChartLayersControl.vue'
import AppCard from '@/components/ui/AppCard.vue'
import AppOptionGroup from '@/components/ui/AppOptionGroup.vue'
import AppPinButton from '@/components/ui/AppPinButton.vue'
import { useTheme } from '@/composables/useTheme'
import type { ChartPayload, DatasetInfo, SeriesDiagnosticSummary } from '@/api/reports'
import type { PlaybookLanguage } from '@/api/playbooks'
import type { ChartHorizonPreset } from '@/charts/echarts/buildOption'
import { buildChartGuide, type ChartGuideLang } from '@/charts/chartGuide'
import type { HowToReadLine } from '@/charts/howToRead'
import type { ChartRenderEngine } from '@/charts/plotCompat'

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
    pinnedToDossier?: boolean
    howToReadLines?: HowToReadLine[]
    diagnosticBadges?: ChartDiagnosticBadgeLite[]
    reportDatasets?: DatasetInfo[]
    siblingCharts?: ChartPayload[]
    matchedDiagnostics?: SeriesDiagnosticSummary[]
    lang?: PlaybookLanguage
    copiedExportToken?: string | null
  }>(),
  {
    totalCharts: 1,
    howToReadLines: () => [],
    diagnosticBadges: () => [],
    reportDatasets: () => [],
    siblingCharts: () => [],
    matchedDiagnostics: () => [],
    lang: 'en',
    copiedExportToken: null,
  },
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'prev-chart'): void
  (e: 'next-chart'): void
  (e: 'select-chart', index: number): void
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
  (e: 'toggle-pin-dossier'): void
  (e: 'focus-panel-group', panelGroup: string): void
}>()

const { palette } = useTheme()

const canvasEl = ref<HTMLDivElement | null>(null)
const lightboxInfoWrapperEl = ref<HTMLElement | null>(null)
const infoPinned = ref(false)
const localCopiedPng = ref(false)
let localCopiedPngTimer: ReturnType<typeof setTimeout> | null = null
let instance: echarts.ECharts | null = null
let resizeObserver: ResizeObserver | null = null
let resizeRafId: number | null = null
let previousBodyOverflow = ''

const horizonGroupOptions = [
  { value: '5Y', label: '5Y' },
  { value: '10Y', label: '10Y' },
  { value: '15Y', label: '15Y' },
  { value: 'MAX', label: 'Max' },
] as const

const engineOptions = [
  { value: 'echarts', label: 'ECharts' },
  { value: 'plot', label: 'Plot SVG' },
] as const

const activeEngine = computed<ChartRenderEngine>(() =>
  props.canUsePlot && props.engine === 'plot' ? 'plot' : 'echarts',
)

const isRu = computed(() => props.lang === 'ru')
const howToReadHeading = computed(() => (isRu.value ? 'Как читать' : 'How to read'))
const sourceHeading = computed(() => (isRu.value ? 'Источник' : 'Source'))
const diagnosticsHeading = computed(() => (isRu.value ? 'Диагностика' : 'Diagnostics'))

const GUIDE_OPEN_STORAGE_KEY = 'macroleak:lightbox-guide-open'
const GUIDE_LANG_STORAGE_KEY = 'macroleak:lightbox-guide-lang'

const readStoredGuideOpen = (): boolean => {
  if (typeof window === 'undefined') return true
  try {
    const raw = window.localStorage.getItem(GUIDE_OPEN_STORAGE_KEY)
    if (raw === null) return true
    return raw === '1'
  } catch {
    return true
  }
}

const readStoredGuideLang = (): ChartGuideLang | null => {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(GUIDE_LANG_STORAGE_KEY)
    return raw === 'ru' || raw === 'en' ? raw : null
  } catch {
    return null
  }
}

const guideOpen = ref<boolean>(readStoredGuideOpen())
const guideLang = ref<ChartGuideLang>(readStoredGuideLang() ?? props.lang)

watch(
  () => props.lang,
  (next) => {
    if (readStoredGuideLang() === null) {
      guideLang.value = next
    }
  },
)

const toggleGuidePanel = () => {
  guideOpen.value = !guideOpen.value
  try {
    window.localStorage.setItem(GUIDE_OPEN_STORAGE_KEY, guideOpen.value ? '1' : '0')
  } catch {
    // Ignore storage errors
  }
  void nextTick(() => {
    scheduleLightboxResize()
  })
}

const setGuideLang = (next: ChartGuideLang) => {
  guideLang.value = next
  try {
    window.localStorage.setItem(GUIDE_LANG_STORAGE_KEY, next)
  } catch {
    // Ignore storage errors
  }
}

const guideLangOptions = [
  { value: 'en', label: 'EN' },
  { value: 'ru', label: 'RU' },
] as const

const guideIsRu = computed(() => guideLang.value === 'ru')

const guideData = computed(() => {
  if (!props.chart) return null
  return buildChartGuide({
    chart: props.chart,
    chartIndex: props.chartIndex,
    lang: guideLang.value,
    reportDatasets: props.reportDatasets,
    siblingCharts: props.siblingCharts,
    matchedDiagnostics: props.matchedDiagnostics,
    canRebase: props.canRebase,
  })
})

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
const isPythonCopied = computed(
  () =>
    Boolean(props.pythonCopied) ||
    props.copiedExportToken === 'py' ||
    Boolean(props.copiedExportToken?.endsWith(':py')),
)

const mapDiagnosticTone = (tone: ChartDiagnosticBadgeLite['tone']): AppBadgeTone => {
  if (tone === 'vermilion') return 'negative'
  if (tone === 'amber') return 'warning'
  if (tone === 'emerald') return 'positive'
  if (tone === 'cobalt') return 'info'
  return 'neutral'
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
    backgroundColor: palette.value.bgElevated,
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
      backgroundColor: palette.value.bgElevated,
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
      style="background-color: var(--bg-backdrop)"
      class="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
    >
      <AppCard
        class="w-[min(97vw,1600px)] max-h-[94vh] h-[92vh] shadow-2xl flex flex-col overflow-visible"
      >
        <!-- Header -->
        <header
          class="relative z-40 px-5 py-3 border-b border-hairline bg-elevated flex flex-wrap items-start justify-between gap-3 shrink-0"
        >
          <div class="flex flex-col gap-0.5 min-w-[220px] flex-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-accent-text">
                FIG. {{ String(chartIndex + 1).padStart(2, '0') }}
              </span>
              <AppBadge
                v-for="badge in diagnosticBadges"
                :key="`lb-b-${badge.key}`"
                :tone="mapDiagnosticTone(badge.tone)"
                :title="badge.tooltip"
              >
                {{ badge.label }}
              </AppBadge>
            </div>
            <h2 class="m-0 font-display font-semibold text-[17px] sm:text-[19px] leading-snug tracking-[-0.024em] text-ink-primary">
              {{ chart.title }}
            </h2>
            <span v-if="chart.unit" class="font-mono text-[11px] text-ink-muted">
              {{ rebased ? `Index (${rebaseBasePeriod || 'start'} = 100)` : chart.unit }}
            </span>
          </div>

          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <!-- Chart Navigation (← 1 / N →) -->
            <div
              v-if="totalCharts > 1"
              role="group"
              :aria-label="isRu ? 'Навигация по графикам' : 'Chart navigation'"
              class="ml-joined-strip"
            >
              <button
                type="button"
                :disabled="!canGoPrev"
                aria-label="Previous chart"
                title="Previous chart (←)"
                @click="emit('prev-chart')"
                class="ml-joined-btn"
              >
                ←
              </button>
              <span
                class="px-2.5 py-1 font-mono text-[11px] text-ink-muted border-l border-hairline tabular-nums select-none"
              >
                {{ chartIndex + 1 }} / {{ totalCharts }}
              </span>
              <button
                type="button"
                :disabled="!canGoNext"
                aria-label="Next chart"
                title="Next chart (→)"
                @click="emit('next-chart')"
                class="ml-joined-btn"
              >
                →
              </button>
            </div>

            <!-- Dual-Engine Switcher: ECharts | Plot SVG -->
            <AppOptionGroup
              v-if="canUsePlot"
              :model-value="activeEngine"
              :options="engineOptions"
              size="xs"
              aria-label="Chart visualization engine"
              @update:model-value="(val) => emit('update:engine', val as ChartRenderEngine)"
            />

            <!-- Download Strip: CSV | SVG | PNG -->
            <div class="ml-joined-strip">
              <button
                type="button"
                @click="emit('export-csv')"
                title="Export aligned CSV panel"
                class="ml-joined-btn"
              >
                CSV
              </button>
              <button
                v-if="canUsePlot"
                type="button"
                @click="emit('export-svg')"
                title="Download vector SVG"
                class="ml-joined-btn"
              >
                SVG
              </button>
              <button
                v-if="activeEngine === 'echarts'"
                type="button"
                @click="downloadHighResPng"
                title="Save 2x PNG snapshot"
                class="ml-joined-btn"
              >
                PNG
              </button>
            </div>

            <!-- Copy to Clipboard Strip: Copy CSV | Copy SVG | Copy PNG -->
            <div class="ml-joined-strip">
              <button
                type="button"
                @click="emit('copy-csv')"
                title="Copy CSV data to clipboard"
                :class="[
                  'ml-joined-btn',
                  isCsvCopied ? '!text-positive !bg-subtle' : '',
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
                  'ml-joined-btn',
                  isSvgCopied ? '!text-positive !bg-subtle' : '',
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
                  'ml-joined-btn',
                  isPngCopied ? '!text-positive !bg-subtle' : '',
                ]"
              >
                {{ isPngCopied ? '✓ PNG' : 'Copy PNG' }}
              </button>
              <button
                v-if="chart.python_snippet?.trim()"
                type="button"
                @click="emit('copy-python')"
                title="Copy reproducible MacroClient Python snippet"
                :class="[
                  'ml-joined-btn',
                  isPythonCopied ? '!text-positive !bg-subtle' : '',
                ]"
              >
                {{ isPythonCopied ? '✓ Python' : 'Copy Python' }}
              </button>
            </div>

            <!-- Pin to Research Dossier -->
            <AppPinButton
              :pinned="Boolean(pinnedToDossier)"
              size="md"
              bordered
              pin-title="Pin figure to Research Dossier (/dossier)"
              unpin-title="Pinned to Research Dossier (click to unpin)"
              @toggle="emit('toggle-pin-dossier')"
            />

            <!-- Toggle Right-Side Chart Guide Sidebar -->
            <button
              type="button"
              :aria-expanded="guideOpen"
              :aria-pressed="guideOpen"
              :aria-label="guideIsRu ? 'Справка по графику' : 'Toggle chart guide'"
              :title="
                guideOpen
                  ? guideIsRu
                    ? 'Скрыть справку справа'
                    : 'Hide guide sidebar'
                  : guideIsRu
                    ? 'Показать справку о датасете и чтении графика'
                    : 'Show dataset & reading guide sidebar'
              "
              @click.stop="toggleGuidePanel"
              :class="[
                'ml-icon-btn w-7 h-7 !border-hairline hover:!border-strong',
                guideOpen ? 'ml-icon-btn--active' : '',
              ]"
            >
              <svg
                aria-hidden="true"
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.45"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <rect x="2" y="2.5" width="12" height="11" rx="0.5" />
                <path d="M9.5 2.5v11" />
                <path d="M11 6h1.5M11 8.25h1.5" />
              </svg>
            </button>

            <!-- Chart Info Popover (compact fallback when guide sidebar is hidden) -->
            <div
              v-if="hasInfoContent && !guideOpen"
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
                  'ml-icon-btn w-7 h-7',
                  infoPinned ? 'ml-icon-btn--active' : '',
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
                  class="ml-popover w-[300px] sm:w-[344px] max-h-[65vh] overflow-y-auto p-3 font-mono text-[10.5px] select-text flex flex-col gap-2"
                >
                  <div v-if="howToReadLines.length > 0" class="flex flex-col gap-1.5">
                    <span class="uppercase tracking-[0.06em] text-ink-muted text-[9.5px] font-semibold">
                      {{ howToReadHeading }}
                    </span>
                    <div class="flex flex-col gap-1 font-sans text-[11.5px] leading-[1.4] text-ink-secondary">
                      <div v-for="item in howToReadLines" :key="item.key">
                        <strong
                          class="font-mono text-[9.5px] uppercase tracking-[0.04em] text-ink-primary font-semibold mr-1.5"
                        >{{ item.label }}:</strong>{{ item.text }}
                      </div>
                    </div>
                  </div>

                  <div
                    v-if="diagnosticBadges.length > 0"
                    :class="[
                      'flex flex-col gap-1.5',
                      howToReadLines.length > 0 ? 'pt-2 border-t border-hairline' : '',
                    ]"
                  >
                    <span class="uppercase tracking-[0.06em] text-ink-muted text-[9.5px] font-semibold">
                      {{ diagnosticsHeading }}
                    </span>
                    <div class="flex flex-wrap items-center gap-1">
                      <AppBadge
                        v-for="badge in diagnosticBadges"
                        :key="badge.key"
                        :tone="mapDiagnosticTone(badge.tone)"
                        :title="badge.tooltip"
                      >
                        {{ badge.label }}
                      </AppBadge>
                    </div>
                  </div>

                  <div
                    v-if="chart.source"
                    :class="[
                      'flex flex-col gap-1',
                      howToReadLines.length > 0 || diagnosticBadges.length > 0
                        ? 'pt-2 border-t border-hairline'
                        : '',
                    ]"
                  >
                    <span class="uppercase tracking-[0.06em] text-ink-muted text-[9.5px] font-semibold">
                      {{ sourceHeading }}
                    </span>
                    <span class="leading-snug text-ink-primary break-words">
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
              class="ml-icon-btn w-7 h-7"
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
          class="relative z-30 px-5 py-2 border-b border-hairline bg-subtle/75 flex flex-wrap items-center justify-between gap-2 shrink-0"
        >
          <div class="flex flex-wrap items-center gap-2.5">
            <AppOptionGroup
              v-if="canHorizonZoom"
              :model-value="horizon"
              :options="horizonGroupOptions"
              size="xs"
              aria-label="Chart time horizon"
              @update:model-value="(val) => emit('update:horizon', val as ChartHorizonPreset)"
            />

            <AppButton
              v-if="canRebase"
              variant="compact"
              :active="rebased"
              :aria-pressed="rebased"
              class="!px-2.5 !py-1 !text-[11px] font-mono"
              @click="emit('update:rebased', !rebased)"
            >
              Rebase 100{{ rebased && rebaseBasePeriod ? ` (${rebaseBasePeriod})` : '' }}
            </AppButton>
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

        <!-- Main Body: 16:9 Chart Stage + Collapsible Right-Side Beginner Guide -->
        <div class="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden bg-canvas">
          <!-- 16:9 High-Resolution ECharts / Observable Plot Stage -->
          <div class="flex-1 min-w-0 lg:min-h-0 lg:overflow-y-auto p-4 sm:p-5 flex flex-col gap-2">
            <div
              v-if="activeEngine === 'plot'"
              class="ml-plot-stage w-full flex-1 min-h-[360px] lg:min-h-[420px] max-h-[72vh] overflow-hidden"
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
              class="ml-plot-stage w-full flex-1 min-h-[360px] lg:min-h-[420px] max-h-[72vh]"
            ></div>

            <footer
              class="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-ink-muted px-0.5 shrink-0"
            >
              <span v-if="chart.source" class="font-mono text-[11px] select-text">
                {{ chart.source }}
              </span>
              <span class="font-mono text-[10.5px] ml-auto">
                {{ totalCharts > 1 ? '← / →   Esc' : 'Esc' }}
              </span>
            </footer>
          </div>

          <!-- Right-Side Dataset & Reading Guide Panel (EN / RU) -->
          <aside
            v-if="guideOpen && guideData"
            :aria-label="guideIsRu ? 'Справка по графику и датасету' : 'Chart and dataset guide'"
            class="w-full lg:w-[372px] xl:w-[404px] shrink-0 border-t lg:border-t-0 lg:border-l border-hairline bg-elevated flex flex-col lg:min-h-0"
          >
            <!-- Guide Panel Header with EN/RU Switch -->
            <div
              class="shrink-0 px-4 py-2.5 border-b border-hairline bg-subtle/50 flex items-center justify-between gap-3"
            >
              <div class="flex flex-col gap-0.5 min-w-0 flex-1">
                <div class="flex items-center gap-2 min-w-0">
                  <span
                    :class="[
                      'font-mono text-[10px] font-semibold uppercase text-accent-text whitespace-nowrap',
                      guideIsRu ? 'tracking-[0.03em]' : 'tracking-[0.06em]',
                    ]"
                  >
                    {{ guideIsRu ? 'Справка' : 'Chart Guide' }}
                  </span>
                  <span class="font-mono text-[9.5px] text-ink-muted tabular-nums shrink-0">
                    FIG. {{ String(chartIndex + 1).padStart(2, '0') }}
                  </span>
                </div>
                <span class="text-[11px] leading-snug text-ink-muted truncate">
                  {{ guideIsRu ? 'Датасет, состав и чтение' : 'Dataset, composition & notes' }}
                </span>
              </div>

              <AppOptionGroup
                class="shrink-0"
                :model-value="guideLang"
                :options="guideLangOptions"
                size="xs"
                :aria-label="guideIsRu ? 'Язык справки' : 'Guide language'"
                @update:model-value="(val) => setGuideLang(val as ChartGuideLang)"
              />
            </div>

            <!-- Scrollable Guide Sections -->
            <div class="flex-1 lg:overflow-y-auto px-4 py-3.5 flex flex-col gap-4 select-text text-[12px] leading-[1.48] text-ink-secondary">
              <!-- 1. How to read -->
              <section v-if="guideData.howToRead.length > 0" class="flex flex-col gap-2">
                <h3
                  :class="[
                    'm-0 font-mono text-[10px] font-semibold uppercase text-ink-primary',
                    guideIsRu ? 'tracking-[0.03em]' : 'tracking-[0.06em]',
                  ]"
                >
                  {{ guideIsRu ? '1. Как читать график' : '1. How to Read' }}
                </h3>
                <div class="flex flex-col gap-1.5">
                  <div
                    v-for="line in guideData.howToRead"
                    :key="`guide-htr-${line.key}`"
                    class="pl-2.5 border-l-2 border-hairline leading-[1.45]"
                  >
                    <span
                      :class="[
                        'font-mono text-[9.5px] uppercase font-semibold text-ink-primary mr-1.5',
                        guideIsRu ? 'tracking-[0.02em]' : 'tracking-[0.04em]',
                      ]"
                    >{{ line.label }}:</span><span>{{ line.text }}</span>
                  </div>
                </div>

                <div v-if="diagnosticBadges.length > 0" class="flex flex-wrap items-center gap-1 pt-0.5">
                  <AppBadge
                    v-for="badge in diagnosticBadges"
                    :key="`guide-diag-${badge.key}`"
                    :tone="mapDiagnosticTone(badge.tone)"
                    :title="badge.tooltip"
                  >
                    {{ badge.label }}
                  </AppBadge>
                </div>
              </section>

              <!-- 2. Beginner Quick Note -->
              <section
                v-if="guideData.moduleBeginnerTip"
                class="px-3 py-2.5 bg-subtle/65 border-l-2 border-accent flex flex-col gap-1"
              >
                <span
                  :class="[
                    'font-mono text-[9.5px] font-semibold uppercase text-accent-text',
                    guideIsRu ? 'tracking-[0.03em]' : 'tracking-[0.06em]',
                  ]"
                >
                  {{ guideIsRu ? 'Шпаргалка новичку' : 'Beginner Takeaway' }}
                </span>
                <p class="m-0 text-[11.5px] leading-[1.45] text-ink-primary">
                  {{ guideData.moduleBeginnerTip }}
                </p>
              </section>

              <!-- 3. Dataset & Source -->
              <section class="pt-3 border-t border-hairline flex flex-col gap-2.5">
                <h3
                  :class="[
                    'm-0 font-mono text-[10px] font-semibold uppercase text-ink-primary',
                    guideIsRu ? 'tracking-[0.03em]' : 'tracking-[0.06em]',
                  ]"
                >
                  {{ guideIsRu ? '2. Что это за датасет' : '2. Dataset & Source' }}
                </h3>

                <div
                  v-for="primer in guideData.primers"
                  :key="primer.id"
                  class="flex flex-col gap-1 pb-2 border-b border-hairline/70 last:border-b-0 last:pb-0"
                >
                  <div class="font-sans text-[12px] font-semibold text-ink-primary leading-snug">
                    {{ primer.name }}
                  </div>
                  <p class="m-0 text-[11.5px] leading-[1.45] text-ink-secondary">
                    {{ primer.what }}
                  </p>
                  <span class="font-mono text-[10px] text-ink-muted">
                    {{ primer.cadence }}
                  </span>
                </div>

                <!-- Live Dataset Metadata from Report -->
                <div
                  v-if="guideData.datasets.length > 0"
                  class="flex flex-col gap-2"
                >
                  <div
                    v-for="ds in guideData.datasets"
                    :key="ds.key"
                    class="p-2.5 bg-subtle/50 border border-hairline flex flex-col gap-1 font-mono text-[10px]"
                  >
                    <div class="flex items-start justify-between gap-2">
                      <span class="font-semibold text-ink-primary break-all">{{ ds.code }}</span>
                      <a
                        v-if="ds.sourceUrl"
                        :href="ds.sourceUrl"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="text-accent-text hover:underline shrink-0"
                      >
                        {{ guideIsRu ? 'источник' : 'source' }}
                      </a>
                    </div>
                    <span v-if="ds.title !== ds.code" class="font-sans text-[11px] text-ink-secondary leading-snug">
                      {{ ds.title }}
                    </span>
                    <div class="flex flex-wrap gap-x-3 gap-y-0.5 text-ink-muted pt-0.5">
                      <span v-if="ds.frequency">{{ ds.frequency }}</span>
                      <span v-if="ds.coverage">{{ ds.coverage }}</span>
                      <span v-if="ds.rowCount">{{ ds.rowCount }} {{ guideIsRu ? 'стр.' : 'rows' }}</span>
                    </div>
                    <div v-if="ds.argsSummary.length > 0" class="flex flex-wrap gap-1 pt-1">
                      <span
                        v-for="arg in ds.argsSummary"
                        :key="`${ds.key}-${arg.key}`"
                        class="px-1.5 py-0.5 bg-elevated border border-hairline text-[9.5px] text-ink-secondary"
                      >
                        {{ arg.key }}={{ arg.value }}
                      </span>
                    </div>
                  </div>
                </div>

                <div v-else-if="chart.source" class="font-mono text-[10.5px] text-ink-muted break-words">
                  {{ chart.source }}
                </div>
              </section>

              <!-- 4. Composition -->
              <section class="pt-3 border-t border-hairline flex flex-col gap-2">
                <h3
                  :class="[
                    'm-0 font-mono text-[10px] font-semibold uppercase text-ink-primary',
                    guideIsRu ? 'tracking-[0.03em]' : 'tracking-[0.06em]',
                  ]"
                >
                  {{ guideIsRu ? '3. Из чего состоит' : '3. Composition' }}
                </h3>

                <div class="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                  <AppBadge tone="neutral">{{ guideData.transformLabel }}</AppBadge>
                  <AppBadge v-if="guideData.periodSpan" tone="neutral">
                    {{ guideData.periodSpan }}
                  </AppBadge>
                  <span v-if="guideData.periodCount > 0" class="text-ink-muted">
                    ({{ guideData.periodCount }} {{ guideIsRu ? 'набл.' : 'obs' }})
                  </span>
                </div>
                <p class="m-0 text-[11.5px] text-ink-secondary leading-[1.42]">
                  {{ guideData.transformDesc }}
                </p>

                <!-- Primary Left Axis Series -->
                <div v-if="guideData.seriesGroups.primaryLeft.length > 0" class="flex flex-col gap-1 pt-0.5">
                  <span
                    v-if="chart.secondary_unit"
                    :class="[
                      'font-mono text-[9.5px] uppercase text-ink-muted',
                      guideIsRu ? 'tracking-[0.02em]' : 'tracking-[0.05em]',
                    ]"
                  >
                    {{ guideIsRu ? 'Левая ось' : 'Left Axis' }} ({{ chart.unit || '—' }})
                  </span>
                  <div
                    v-for="s in guideData.seriesGroups.primaryLeft"
                    :key="s.key"
                    class="flex flex-col gap-0.5 py-1.5 border-b border-hairline/55 last:border-b-0"
                  >
                    <div class="flex items-start justify-between gap-2 text-[11px]">
                      <span class="font-medium text-ink-primary leading-snug min-w-0 flex-1 break-words">{{ s.name }}</span>
                      <span class="font-mono text-[9.5px] text-ink-muted shrink-0 text-right leading-snug max-w-[44%]">
                        {{ s.typeLabel }}<template v-if="s.roleLabel !== 'primary' && s.roleLabel !== 'основной'">, {{ s.roleLabel }}</template>
                      </span>
                    </div>
                    <code
                      v-if="s.formula"
                      class="font-mono text-[9.5px] leading-snug text-accent-text bg-subtle/60 px-1.5 py-0.5 self-start break-words max-w-full"
                    >
                      {{ s.formula }}
                    </code>
                    <p v-if="s.explain" class="m-0 text-[10.5px] leading-[1.38] text-ink-secondary">
                      {{ s.explain }}
                    </p>
                  </div>
                </div>

                <!-- Primary Right Axis Series -->
                <div v-if="guideData.seriesGroups.primaryRight.length > 0" class="flex flex-col gap-1 pt-1">
                  <span
                    :class="[
                      'font-mono text-[9.5px] uppercase text-ink-muted',
                      guideIsRu ? 'tracking-[0.02em]' : 'tracking-[0.05em]',
                    ]"
                  >
                    {{ guideIsRu ? 'Правая ось' : 'Right Axis' }} ({{ chart.secondary_unit || '—' }})
                  </span>
                  <div
                    v-for="s in guideData.seriesGroups.primaryRight"
                    :key="s.key"
                    class="flex flex-col gap-0.5 py-1.5 border-b border-hairline/55 last:border-b-0"
                  >
                    <div class="flex items-start justify-between gap-2 text-[11px]">
                      <span class="font-medium text-ink-primary leading-snug min-w-0 flex-1 break-words">{{ s.name }}</span>
                      <span class="font-mono text-[9.5px] text-ink-muted shrink-0 text-right leading-snug max-w-[44%]">
                        {{ s.typeLabel }}
                      </span>
                    </div>
                    <code
                      v-if="s.formula"
                      class="font-mono text-[9.5px] leading-snug text-accent-text bg-subtle/60 px-1.5 py-0.5 self-start break-words max-w-full"
                    >
                      {{ s.formula }}
                    </code>
                    <p v-if="s.explain" class="m-0 text-[10.5px] leading-[1.38] text-ink-secondary">
                      {{ s.explain }}
                    </p>
                  </div>
                </div>

                <!-- Overlays / Bands -->
                <div v-if="guideData.seriesGroups.overlaysAndBands.length > 0" class="flex flex-col gap-1 pt-1">
                  <span
                    :class="[
                      'font-mono text-[9.5px] uppercase text-ink-muted',
                      guideIsRu ? 'tracking-[0.02em]' : 'tracking-[0.05em]',
                    ]"
                  >
                    {{ guideIsRu ? 'Слои и доверительные коридоры' : 'Bands & Diagnostic Overlays' }}
                  </span>
                  <div class="flex flex-wrap gap-1">
                    <span
                      v-for="s in guideData.seriesGroups.overlaysAndBands"
                      :key="s.key"
                      class="px-1.5 py-0.5 bg-subtle border border-hairline font-mono text-[9.5px] text-ink-secondary"
                    >
                      {{ s.name }}
                    </span>
                  </div>
                </div>
              </section>

              <!-- 5. Combine with Other Charts -->
              <section
                v-if="guideData.moduleCombine || guideData.siblings.length > 0"
                class="pt-3 border-t border-hairline flex flex-col gap-2"
              >
                <h3
                  :class="[
                    'm-0 font-mono text-[10px] font-semibold uppercase text-ink-primary',
                    guideIsRu ? 'tracking-[0.03em]' : 'tracking-[0.06em]',
                  ]"
                >
                  {{ guideIsRu ? '4. С чем комбинировать' : '4. Combine With' }}
                </h3>
                <p v-if="guideData.moduleCombine" class="m-0 text-[11.5px] leading-[1.45] text-ink-secondary">
                  {{ guideData.moduleCombine }}
                </p>
                <div v-if="guideData.siblings.length > 0" class="flex flex-col gap-1">
                  <button
                    v-for="sib in guideData.siblings"
                    :key="`guide-sib-${sib.index}`"
                    type="button"
                    @click="emit('select-chart', sib.index)"
                    class="w-full min-w-0 text-left px-2.5 py-1.5 bg-subtle/55 hover:bg-subtle border border-hairline hover:border-strong transition cursor-pointer flex items-center gap-2"
                  >
                    <span class="font-mono text-[9.5px] font-semibold text-accent-text shrink-0 tabular-nums">
                      {{ sib.figLabel }}
                    </span>
                    <span class="text-[11px] text-ink-primary leading-snug truncate min-w-0 flex-1">
                      {{ sib.title }}
                    </span>
                    <span v-if="sib.samePanelGroup" class="font-mono text-[9px] text-ink-muted shrink-0">
                      {{ guideIsRu ? 'пара' : 'pair' }}
                    </span>
                  </button>
                </div>
              </section>

              <!-- 6. Watch Out / Caveats -->
              <section
                v-if="guideData.watchOuts.length > 0"
                class="pt-3 border-t border-hairline flex flex-col gap-2"
              >
                <h3
                  :class="[
                    'm-0 font-mono text-[10px] font-semibold uppercase text-ink-primary',
                    guideIsRu ? 'tracking-[0.03em]' : 'tracking-[0.06em]',
                  ]"
                >
                  {{ guideIsRu ? '5. На что обратить внимание' : '5. Watch Out For' }}
                </h3>
                <div class="flex flex-col gap-1.5 text-[11.5px] leading-[1.42] text-ink-secondary">
                  <div
                    v-for="(caveat, cIdx) in guideData.watchOuts"
                    :key="`caveat-${cIdx}`"
                    class="pl-2.5 border-l-2 border-hairline"
                  >
                    {{ caveat }}
                  </div>
                </div>
              </section>

              <!-- 7. Key Terms Glossary -->
              <section
                v-if="guideData.glossary.length > 0"
                class="pt-3 border-t border-hairline flex flex-col gap-2"
              >
                <h3
                  :class="[
                    'm-0 font-mono text-[10px] font-semibold uppercase text-ink-primary',
                    guideIsRu ? 'tracking-[0.03em]' : 'tracking-[0.06em]',
                  ]"
                >
                  {{ guideIsRu ? '6. Термины простыми словами' : '6. Key Terms' }}
                </h3>
                <dl class="m-0 flex flex-col gap-2">
                  <div
                    v-for="item in guideData.glossary"
                    :key="item.id"
                    class="flex flex-col gap-0.5"
                  >
                    <dt class="font-mono text-[10.5px] font-semibold text-ink-primary">
                      {{ item.term }}
                    </dt>
                    <dd class="m-0 text-[11px] leading-[1.42] text-ink-secondary">
                      {{ item.def }}
                    </dd>
                  </div>
                </dl>
              </section>
            </div>
          </aside>
        </div>
      </AppCard>
    </div>
  </Teleport>
</template>
