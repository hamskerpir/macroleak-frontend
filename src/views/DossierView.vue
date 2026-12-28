<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import * as echarts from '@/charts/echarts/echarts'
import AppBadge, { type AppBadgeTone } from '@/components/AppBadge.vue'
import AppButton from '@/components/AppButton.vue'
import AppCard from '@/components/ui/AppCard.vue'
import AppOptionGroup from '@/components/ui/AppOptionGroup.vue'
import {
  buildChartOption,
  canHorizonZoomChart,
  canRebaseChart,
  canSpreadFillChart,
  isHeatmapChartPayload,
  isPrimarySeries,
  prepareChartForView,
  type ChartHorizonPreset,
} from '@/charts/echarts/buildOption'
import {
  useDossier,
  type DossierChartItem,
  type DossierFeedItem,
} from '@/composables/useDossier'
import { useTheme } from '@/composables/useTheme'
import {
  classifyStationarityShort,
  formatDiagAdf,
  formatDiagKpss,
} from '@/utils/diagnosticsFormat'
import { resolveFeedItemEnrichment } from '@/utils/feedPlaybookMapper'

const {
  items,
  chartCount,
  feedCount,
  dossierTitle,
  dossierSubtitle,
  updateItemNote,
  moveItem,
  removeItem,
  clearDossier,
  exportMarkdown,
  exportPythonScript,
} = useDossier()

const { theme } = useTheme()

const horizonByItemId = ref<Record<string, ChartHorizonPreset>>({})
const rebasedByItemId = ref<Record<string, boolean>>({})
const copiedSnippetId = ref<string | null>(null)
let copiedTimer: ReturnType<typeof setTimeout> | null = null

const confirmClearArmed = ref(false)
let confirmClearTimer: ReturnType<typeof setTimeout> | null = null

const horizonOptions = [
  { value: '5Y', label: '5Y' },
  { value: '10Y', label: '10Y' },
  { value: '15Y', label: '15Y' },
  { value: 'MAX', label: 'Max' },
] as const

const armOrExecuteClear = () => {
  if (!confirmClearArmed.value) {
    confirmClearArmed.value = true
    if (confirmClearTimer) clearTimeout(confirmClearTimer)
    confirmClearTimer = setTimeout(() => {
      confirmClearArmed.value = false
    }, 4500)
    return
  }
  if (confirmClearTimer) {
    clearTimeout(confirmClearTimer)
    confirmClearTimer = null
  }
  confirmClearArmed.value = false
  clearDossier()
}

const cancelClearConfirm = () => {
  if (confirmClearTimer) {
    clearTimeout(confirmClearTimer)
    confirmClearTimer = null
  }
  confirmClearArmed.value = false
}

const timestampRangeLabel = computed<string>(() => {
  const dates: number[] = []
  for (const item of items.value) {
    const raw = item.kind === 'feed' ? item.published_at || item.pinned_at : item.pinned_at
    if (!raw) continue
    const t = new Date(raw).getTime()
    if (Number.isFinite(t)) dates.push(t)
  }
  if (dates.length === 0) return ''
  const minTs = Math.min(...dates)
  const maxTs = Math.max(...dates)
  const fmt = (ms: number) =>
    new Date(ms).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
  const start = fmt(minTs)
  const end = fmt(maxTs)
  return start === end ? start : `${start} – ${end}`
})

const formatDate = (iso?: string): string => {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const triggerTextDownload = (content: string, filename: string, mimeType: string) => {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

const slugifyTitle = (): string => {
  const raw = (dossierTitle.value || 'macroleak_dossier')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return raw || 'macroleak_dossier'
}

const handleExportMarkdown = () => {
  triggerTextDownload(exportMarkdown(), `${slugifyTitle()}.md`, 'text/markdown;charset=utf-8;')
}

const handleExportPython = () => {
  triggerTextDownload(exportPythonScript(), `${slugifyTitle()}.py`, 'text/x-python;charset=utf-8;')
}

const handlePrintBroadsheet = () => {
  if (typeof window !== 'undefined') {
    window.print()
  }
}

const copyItemPython = async (item: DossierChartItem) => {
  const code = item.chart.python_snippet?.trim()
  if (!code || typeof navigator === 'undefined' || !navigator.clipboard) return
  try {
    await navigator.clipboard.writeText(code)
    copiedSnippetId.value = item.id
    if (copiedTimer) clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => {
      if (copiedSnippetId.value === item.id) {
        copiedSnippetId.value = null
      }
    }, 1500)
  } catch {
    // Clipboard write denied
  }
}

// =========================================================================
// Interactive ECharts Management for Pinned Broadsheet Figures
// =========================================================================
const chartDomMap = new Map<string, HTMLDivElement>()
const chartInstances = new Map<string, echarts.ECharts>()
const keyByElement = new WeakMap<Element, string>()
let resizeObserver: ResizeObserver | null = null
let resizeRafId: number | null = null

const ensureResizeObserver = (): ResizeObserver | null => {
  if (typeof ResizeObserver === 'undefined') return null
  if (!resizeObserver) {
    resizeObserver = new ResizeObserver((entries) => {
      if (typeof window === 'undefined') {
        for (const entry of entries) {
          const k = keyByElement.get(entry.target)
          if (k) chartInstances.get(k)?.resize()
        }
        return
      }
      if (resizeRafId !== null) return
      resizeRafId = window.requestAnimationFrame(() => {
        resizeRafId = null
        for (const inst of chartInstances.values()) {
          inst.resize()
        }
      })
    })
  }
  return resizeObserver
}

const setChartContainerRef = (itemId: string, el: unknown) => {
  if (el instanceof HTMLDivElement) {
    chartDomMap.set(itemId, el)
    keyByElement.set(el, itemId)
  } else {
    chartDomMap.delete(itemId)
  }
}

const getItemHorizon = (item: DossierChartItem): ChartHorizonPreset =>
  horizonByItemId.value[item.id] ?? 'MAX'

const canItemRebase = (item: DossierChartItem): boolean =>
  canRebaseChart(item.chart, item.diagnostics, getItemHorizon(item))

const isItemRebased = (item: DossierChartItem): boolean =>
  canItemRebase(item) && Boolean(rebasedByItemId.value[item.id])

const getChartHeightStyle = (item: DossierChartItem): Record<string, string> => {
  if (isHeatmapChartPayload(item.chart)) {
    const rows = Math.max(
      1,
      item.chart.series.filter(isPrimarySeries).length || item.chart.series.length,
    )
    const px = Math.max(380, Math.min(540, rows * 40 + 130))
    return { height: `${px}px` }
  }
  return { height: '350px' }
}

const renderChartItem = (item: DossierChartItem) => {
  const el = chartDomMap.get(item.id)
  if (!el) return
  let inst = chartInstances.get(item.id)
  if (!inst || inst.isDisposed()) {
    inst = echarts.init(el)
    chartInstances.set(item.id, inst)
    ensureResizeObserver()?.observe(el)
  }
  const horizon = getItemHorizon(item)
  const rebased = isItemRebased(item)
  const prepared = prepareChartForView(item.chart, horizon, rebased, item.diagnostics)
  const defaultLayers = (item.chart.default_visible_layers ?? []).filter((lid) => {
    const meta = item.chart.available_layers?.find((l) => l.layer_id === lid)
    return !meta || meta.enabled !== false
  })
  const spreadFill =
    item.chart.renderer_hint === 'plot_difference' && canSpreadFillChart(item.chart)
  const option = buildChartOption(prepared.chart, defaultLayers, {
    spreadFill,
    showCues: false,
    isLightbox: false,
    themeMode: theme.value,
  })
  inst.setOption(option, { notMerge: true })
  inst.resize()
}

const syncAllCharts = async () => {
  await nextTick()
  const activeChartIds = new Set(
    items.value.filter((i): i is DossierChartItem => i.kind === 'chart').map((i) => i.id),
  )
  for (const [id, inst] of chartInstances.entries()) {
    if (!activeChartIds.has(id) || !chartDomMap.has(id)) {
      inst.dispose()
      chartInstances.delete(id)
    }
  }
  for (const item of items.value) {
    if (item.kind === 'chart') {
      renderChartItem(item)
    }
  }
}

const setItemHorizon = (item: DossierChartItem, next: ChartHorizonPreset) => {
  horizonByItemId.value = { ...horizonByItemId.value, [item.id]: next }
  renderChartItem(item)
}

const toggleItemRebase = (item: DossierChartItem) => {
  if (!canItemRebase(item)) return
  rebasedByItemId.value = {
    ...rebasedByItemId.value,
    [item.id]: !rebasedByItemId.value[item.id],
  }
  renderChartItem(item)
}

interface DossierDiagStamp {
  key: string
  label: string
  tone: AppBadgeTone
  title: string
}

const buildChartDiagnosticStamps = (item: DossierChartItem): DossierDiagStamp[] => {
  const out: DossierDiagStamp[] = []
  const seen = new Set<string>()

  for (const d of item.diagnostics.slice(0, 3)) {
    const cls = classifyStationarityShort(d.stationarity_verdict)
    if (cls && !seen.has(`v:${cls.short}`)) {
      seen.add(`v:${cls.short}`)
      out.push({
        key: `v-${cls.short}`,
        label: cls.short,
        tone: cls.tone,
        title: `${d.series_name || d.filename}: ${d.stationarity_verdict}`,
      })
    }
    const adfInfo = formatDiagAdf(d)
    if (adfInfo.valueText !== '—' && !seen.has('adf')) {
      seen.add('adf')
      out.push({
        key: 'adf',
        label: `ADF p=${adfInfo.text}`,
        tone: 'neutral',
        title: `${adfInfo.tooltip} (${d.series_name || d.filename})`,
      })
    }
    const kpssInfo = formatDiagKpss(d)
    if (kpssInfo.valueText !== '—' && !seen.has('kpss')) {
      seen.add('kpss')
      out.push({
        key: 'kpss',
        label: `KPSS p=${kpssInfo.text}`,
        tone: 'neutral',
        title: `${kpssInfo.tooltip} (${d.series_name || d.filename})`,
      })
    }
    if (d.flat_window && !seen.has('flat')) {
      seen.add('flat')
      out.push({
        key: 'flat',
        label: 'FLAT',
        tone: 'warning',
        title: 'Zero-dispersion flat window guard active',
      })
    }
    if (d.break_periods && d.break_periods.length > 0 && !seen.has('breaks')) {
      seen.add('breaks')
      out.push({
        key: 'breaks',
        label: `${d.break_periods.length} ${d.break_periods.length === 1 ? 'break' : 'breaks'}`,
        tone: 'negative',
        title: `Structural breaks: ${d.break_periods.join(', ')}`,
      })
    }
  }

  return out
}

const resolveWorkbenchLink = (item: DossierChartItem): string => {
  if (item.playbook_id) {
    const qs = new URLSearchParams({ playbook: item.playbook_id })
    if (item.country) qs.set('country', item.country)
    return `/?${qs.toString()}`
  }
  return `/?report=${encodeURIComponent(item.report_id)}`
}

const getFeedActions = (item: DossierFeedItem) =>
  resolveFeedItemEnrichment({
    source: item.source,
    category: item.category,
    title: item.title,
    summary: item.summary,
    tags: [],
    country_tags: item.country_tags,
    playbook_hints: item.playbook_hints,
  })

watch(
  () => items.value.map((i) => i.id).join('|'),
  () => {
    void syncAllCharts()
  },
)

watch(theme, () => {
  for (const item of items.value) {
    if (item.kind === 'chart') {
      renderChartItem(item)
    }
  }
})

onMounted(() => {
  void syncAllCharts()
})

onBeforeUnmount(() => {
  if (copiedTimer) clearTimeout(copiedTimer)
  if (confirmClearTimer) clearTimeout(confirmClearTimer)
  if (typeof window !== 'undefined' && resizeRafId !== null) {
    window.cancelAnimationFrame(resizeRafId)
    resizeRafId = null
  }
  resizeObserver?.disconnect()
  resizeObserver = null
  for (const inst of chartInstances.values()) {
    inst.dispose()
  }
  chartInstances.clear()
})
</script>

<template>
  <div class="min-h-full bg-canvas text-ink-primary font-sans">
    <main class="max-w-[1160px] mx-auto px-5 py-6 flex flex-col gap-4">
      <!-- Broadsheet Header Card -->
      <AppCard as="section" ticks="top" class="p-5 flex flex-col gap-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-2.5">
            <span
              class="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-accent-text"
            >
              Research Dossier · Broadsheet Brief
            </span>
            <span class="font-mono text-[11px] text-ink-muted tabular-nums">
              {{ chartCount }} {{ chartCount === 1 ? 'figure' : 'figures' }}, {{ feedCount }}
              central bank {{ feedCount === 1 ? 'citation' : 'citations'
              }}<template v-if="timestampRangeLabel"> · {{ timestampRangeLabel }}</template>
            </span>
          </div>

          <!-- Action Strip (Hidden on Print) -->
          <div v-if="items.length > 0" class="ml-no-print flex flex-wrap items-center gap-2">
            <AppButton variant="secondary" class="!px-2.5 !py-1 !text-[11.5px]" @click="handlePrintBroadsheet">
              Print Broadsheet
            </AppButton>
            <AppButton variant="secondary" class="!px-2.5 !py-1 !text-[11.5px]" @click="handleExportMarkdown">
              Export Markdown (.md)
            </AppButton>
            <AppButton variant="primary" class="!px-3 !py-1 !text-[11.5px]" @click="handleExportPython">
              Export Reproducible Python (.py)
            </AppButton>

            <template v-if="!confirmClearArmed">
              <AppButton
                variant="ghost"
                class="!px-2.5 !py-1 !text-[11.5px] font-mono text-ink-muted hover:text-negative"
                @click="armOrExecuteClear"
              >
                Clear Dossier
              </AppButton>
            </template>
            <div v-else class="ml-joined-strip">
              <button
                type="button"
                @click="armOrExecuteClear"
                class="ml-joined-btn !text-negative font-semibold"
              >
                Confirm Clear ({{ items.length }})
              </button>
              <button
                type="button"
                @click="cancelClearConfirm"
                class="ml-joined-btn text-ink-muted"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>

        <!-- Editable Title & Research Brief Thesis (Interactive Screen Inputs) -->
        <div class="ml-no-print flex flex-col gap-2.5">
          <div class="ml-control-well px-3 py-1.5">
            <label for="dossier-title-input" class="sr-only">Dossier title</label>
            <input
              id="dossier-title-input"
              v-model="dossierTitle"
              type="text"
              placeholder="Macroeconomic Research Dossier Title"
              class="w-full bg-transparent border-none font-display font-semibold text-[19px] tracking-[-0.024em] text-ink-primary placeholder:text-ink-muted focus:outline-none"
            />
          </div>

          <div class="ml-control-well px-3 py-2">
            <label for="dossier-thesis-input" class="sr-only">Research brief thesis</label>
            <textarea
              id="dossier-thesis-input"
              v-model="dossierSubtitle"
              rows="2"
              placeholder="Executive thesis & macro transmission hypothesis (e.g., Terms-of-trade income compression vs. domestic unit-profit stickiness across CEE and Euro Area)…"
              class="w-full bg-transparent border-none resize-y font-serif text-[14px] leading-relaxed text-ink-primary placeholder:text-ink-muted focus:outline-none"
            />
          </div>
        </div>

        <!-- Print-Only Clean Broadsheet Masthead -->
        <div class="ml-print-only">
          <h1 class="m-0 font-display text-[22px] font-semibold text-ink-primary">
            {{ dossierTitle || 'Macroeconomic Research Dossier' }}
          </h1>
          <p
            v-if="dossierSubtitle.trim()"
            class="m-0 mt-2 font-serif text-[14px] leading-relaxed text-ink-secondary"
          >
            {{ dossierSubtitle }}
          </p>
        </div>
      </AppCard>

      <!-- Empty State Card -->
      <AppCard
        v-if="items.length === 0"
        ticks="all"
        class="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div class="flex flex-col gap-1.5 max-w-[640px]">
          <span class="font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink-muted">
            Empty Broadsheet Ledger
          </span>
          <h2 class="m-0 font-display text-[16px] font-semibold text-ink-primary">
            No econometric figures or central bank releases pinned yet
          </h2>
          <p class="m-0 text-[13px] leading-relaxed text-ink-secondary">
            Pin diagnostic figures from any <strong class="font-semibold">M0–M13</strong> sovereign
            playbook in the Workbench or central bank policy communications from the Feed to assemble
            a reproducible broadsheet brief with stitched <code class="font-mono text-[11.5px]">MacroClient</code> Python code.
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <RouterLink to="/" class="ml-btn ml-btn--primary px-3.5 py-1.5 text-[12px]">
            Open Workbench →
          </RouterLink>
          <RouterLink to="/feed" class="ml-btn ml-btn--secondary px-3 py-1.5 text-[12px]">
            Browse Central Bank Feed →
          </RouterLink>
        </div>
      </AppCard>

      <!-- Ordered Broadsheet Items (FIG. 01, CIT. 02, ...) -->
      <div v-else class="flex flex-col gap-4">
        <AppCard
          v-for="(item, idx) in items"
          :key="item.id"
          as="article"
          ticks="all"
          class="p-4 sm:p-5 flex flex-col gap-3.5"
        >
          <!-- =============================================================== -->
          <!-- KIND 1: Pinned Econometric Chart Card                           -->
          <!-- =============================================================== -->
          <template v-if="item.kind === 'chart'">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="flex flex-col gap-1 min-w-0">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span
                    class="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-accent-text tabular-nums"
                  >
                    FIG. {{ String(idx + 1).padStart(2, '0') }}
                  </span>
                  <AppBadge v-if="item.country" tone="accent">
                    {{ item.country }}
                  </AppBadge>
                  <AppBadge
                    v-for="stamp in buildChartDiagnosticStamps(item)"
                    :key="`${item.id}-${stamp.key}`"
                    :tone="stamp.tone"
                    :title="stamp.title"
                  >
                    {{ stamp.label }}
                  </AppBadge>
                </div>

                <h2
                  class="m-0 font-display text-[17px] font-semibold leading-snug tracking-[-0.02em] text-ink-primary"
                >
                  {{ item.chart.title }}
                </h2>

                <div class="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-ink-muted">
                  <span v-if="item.chart.unit">
                    {{ isItemRebased(item) ? 'Index = 100' : item.chart.unit }}
                  </span>
                  <span v-if="item.chart.source">{{ item.chart.source }}</span>
                  <RouterLink
                    :to="resolveWorkbenchLink(item)"
                    class="ml-no-print text-accent-text hover:text-ink-primary underline decoration-accent underline-offset-3"
                  >
                    Open in Workbench ({{ item.report_title || item.report_id }}) ↗
                  </RouterLink>
                </div>
              </div>

              <!-- Card Controls: Horizon | Rebase | Copy Python | ↑ ↓ | Remove -->
              <div class="ml-no-print flex flex-wrap items-center gap-2 shrink-0">
                <AppOptionGroup
                  v-if="canHorizonZoomChart(item.chart)"
                  :model-value="getItemHorizon(item)"
                  :options="horizonOptions"
                  size="xs"
                  aria-label="Figure time horizon"
                  @update:model-value="(val) => setItemHorizon(item, val as ChartHorizonPreset)"
                />

                <AppButton
                  v-if="canItemRebase(item)"
                  variant="compact"
                  :active="isItemRebased(item)"
                  class="!px-2 !py-0.5 !text-[10.5px] font-mono"
                  @click="toggleItemRebase(item)"
                >
                  Rebase 100
                </AppButton>

                <AppButton
                  v-if="item.chart.python_snippet?.trim()"
                  variant="compact"
                  class="!px-2 !py-0.5 !text-[10.5px] font-mono"
                  @click="copyItemPython(item)"
                >
                  {{ copiedSnippetId === item.id ? '✓ Python' : 'Copy Python' }}
                </AppButton>

                <div class="ml-joined-strip">
                  <button
                    type="button"
                    :disabled="idx === 0"
                    aria-label="Move item up"
                    title="Move item up"
                    @click="moveItem(item.id, -1)"
                    class="ml-joined-btn"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    :disabled="idx === items.length - 1"
                    aria-label="Move item down"
                    title="Move item down"
                    @click="moveItem(item.id, 1)"
                    class="ml-joined-btn"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    aria-label="Remove item from dossier"
                    title="Remove from dossier"
                    @click="removeItem(item.id)"
                    class="ml-joined-btn hover:!text-negative"
                  >
                    Remove
                  </button>
                </div>
              </div>
            </div>

            <!-- ECharts Stage -->
            <div
              :ref="(el) => setChartContainerRef(item.id, el)"
              :style="getChartHeightStyle(item)"
              class="ml-plot-stage w-full"
            />

            <!-- Dataset Provenance Strip -->
            <div
              v-if="item.datasets.length > 0"
              class="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10.5px] text-ink-muted"
            >
              <span class="uppercase tracking-[0.06em] font-semibold text-ink-secondary">
                Datasets:
              </span>
              <span
                v-for="(ds, dIdx) in item.datasets"
                :key="`${item.id}-ds-${dIdx}`"
                class="text-ink-muted"
              >
                {{ ds.source }}<template v-if="ds.dataset"> :: {{ ds.dataset }}</template>
              </span>
            </div>

            <!-- Editorial Note -->
            <div class="ml-no-print ml-control-well px-3 py-2">
              <label :for="`note-${item.id}`" class="sr-only">Editorial note</label>
              <textarea
                :id="`note-${item.id}`"
                :value="item.note"
                rows="2"
                placeholder="Add institutional commentary, structural break interpretation, or policy implication…"
                @input="updateItemNote(item.id, ($event.target as HTMLTextAreaElement).value)"
                class="w-full bg-transparent border-none resize-y font-serif text-[13.5px] leading-relaxed text-ink-primary placeholder:text-ink-muted focus:outline-none"
              />
            </div>
            <p
              v-if="item.note.trim()"
              class="ml-print-only m-0 font-serif text-[13.5px] leading-relaxed text-ink-primary"
            >
              {{ item.note }}
            </p>
          </template>

          <!-- =============================================================== -->
          <!-- KIND 2: Pinned Central Bank Citation Card                       -->
          <!-- =============================================================== -->
          <template v-else>
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="flex flex-col gap-1.5 min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-1.5 tabular-nums">
                  <span
                    class="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-accent-text"
                  >
                    CIT. {{ String(idx + 1).padStart(2, '0') }}
                  </span>
                  <AppBadge :tone="item.category === 'Policy' ? 'accent' : 'neutral'">
                    {{ item.source }}
                  </AppBadge>
                  <span class="font-mono text-[10.5px] uppercase tracking-[0.04em] text-ink-muted">
                    {{ item.category }}
                  </span>
                  <AppBadge
                    v-for="cc in getFeedActions(item).countries"
                    :key="`${item.id}-cc-${cc}`"
                    tone="neutral"
                  >
                    {{ cc }}
                  </AppBadge>
                  <time v-if="item.published_at" class="font-mono text-[11px] text-ink-muted">
                    {{ formatDate(item.published_at) }}
                  </time>
                </div>

                <h2 class="m-0 font-display text-[16px] font-semibold leading-snug text-ink-primary">
                  <a
                    v-if="item.url"
                    :href="item.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="text-ink-primary hover:text-accent-text transition-colors"
                  >
                    {{ item.title }} <span aria-hidden="true" class="font-mono text-[12px]">↗</span>
                  </a>
                  <span v-else>{{ item.title }}</span>
                </h2>

                <div
                  v-if="item.title_ru && item.title_ru !== item.title"
                  class="text-[13px] font-medium text-ink-secondary"
                >
                  {{ item.title_ru }}
                </div>

                <p
                  v-if="item.summary"
                  class="m-0 text-[13px] leading-relaxed text-ink-secondary max-w-[840px]"
                >
                  {{ item.summary }}
                </p>

                <!-- Playbook Launch Actions -->
                <div
                  v-if="getFeedActions(item).actions.length > 0"
                  class="ml-no-print pt-1 flex flex-wrap items-center gap-1.5"
                >
                  <RouterLink
                    v-for="act in getFeedActions(item).actions"
                    :key="`${item.id}-${act.playbookId}-${act.country}`"
                    :to="act.to"
                    class="ml-btn ml-btn--compact px-2 py-0.5 font-mono text-[10.5px]"
                  >
                    {{ act.label }}
                  </RouterLink>
                </div>
              </div>

              <!-- Reorder & Remove Controls -->
              <div class="ml-no-print ml-joined-strip shrink-0">
                <button
                  type="button"
                  :disabled="idx === 0"
                  aria-label="Move citation up"
                  title="Move item up"
                  @click="moveItem(item.id, -1)"
                  class="ml-joined-btn"
                >
                  ↑
                </button>
                <button
                  type="button"
                  :disabled="idx === items.length - 1"
                  aria-label="Move citation down"
                  title="Move item down"
                  @click="moveItem(item.id, 1)"
                  class="ml-joined-btn"
                >
                  ↓
                </button>
                <button
                  type="button"
                  aria-label="Remove citation from dossier"
                  title="Remove from dossier"
                  @click="removeItem(item.id)"
                  class="ml-joined-btn hover:!text-negative"
                >
                  Remove
                </button>
              </div>
            </div>

            <!-- Editorial Note -->
            <div class="ml-no-print ml-control-well px-3 py-2">
              <label :for="`note-${item.id}`" class="sr-only">Citation editorial note</label>
              <textarea
                :id="`note-${item.id}`"
                :value="item.note"
                rows="2"
                placeholder="Annotate central bank communication, rate guidance, or empirical cross-check…"
                @input="updateItemNote(item.id, ($event.target as HTMLTextAreaElement).value)"
                class="w-full bg-transparent border-none resize-y font-serif text-[13.5px] leading-relaxed text-ink-primary placeholder:text-ink-muted focus:outline-none"
              />
            </div>
            <p
              v-if="item.note.trim()"
              class="ml-print-only m-0 font-serif text-[13.5px] leading-relaxed text-ink-primary"
            >
              {{ item.note }}
            </p>
          </template>
        </AppCard>
      </div>
    </main>
  </div>
</template>
