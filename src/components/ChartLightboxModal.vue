<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from '@/charts/echarts/echarts'
import AppBadge, { type AppBadgeTone } from '@/components/AppBadge.vue'
import AppButton from '@/components/AppButton.vue'
import ChartLayersControl from '@/components/ChartLayersControl.vue'
import AppCard from '@/components/ui/AppCard.vue'
import AppOptionGroup from '@/components/ui/AppOptionGroup.vue'
import { useTheme } from '@/composables/useTheme'
import type { ChartPayload } from '@/api/reports'
import type { PlaybookLanguage } from '@/api/playbooks'
import type { ChartHorizonPreset } from '@/charts/echarts/buildOption'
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
        class="w-[min(96vw,1480px)] max-h-[94vh] shadow-2xl flex flex-col overflow-visible"
      >
        <!-- Header -->
        <header
          class="relative z-40 px-5 py-3 border-b border-hairline bg-elevated flex flex-wrap items-start justify-between gap-3 shrink-0"
        >
          <div class="flex flex-col gap-0.5 min-w-0">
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
            <AppButton
              variant="compact"
              :active="Boolean(pinnedToDossier)"
              :aria-pressed="Boolean(pinnedToDossier)"
              title="Pin figure to Research Dossier (/dossier)"
              class="!px-2.5 !py-1 font-mono !text-[11px]"
              @click="emit('toggle-pin-dossier')"
            >
              {{ pinnedToDossier ? 'Pinned ✓' : 'Pin to Dossier' }}
            </AppButton>

            <!-- Chart Info (How to read, Diagnostics, Source) -->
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

        <!-- 16:9 High-Resolution ECharts / Observable Plot Stage -->
        <div class="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 bg-canvas flex flex-col gap-2">
          <div
            v-if="activeEngine === 'plot'"
            class="ml-plot-stage w-full aspect-video max-h-[68vh] min-h-[360px] overflow-hidden"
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
            class="ml-plot-stage w-full aspect-video max-h-[68vh] min-h-[360px]"
          ></div>

          <footer
            class="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-ink-muted px-0.5"
          >
            <span v-if="chart.source" class="font-mono text-[11px] select-text">
              {{ chart.source }}
            </span>
            <span class="font-mono text-[10.5px] ml-auto">
              {{ totalCharts > 1 ? '← / → · Esc' : 'Esc' }}
            </span>
          </footer>
        </div>
      </AppCard>
    </div>
  </Teleport>
</template>
