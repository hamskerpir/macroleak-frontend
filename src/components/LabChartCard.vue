<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from '@/charts/echarts/echarts'
import AppBadge from '@/components/AppBadge.vue'
import AppButton from '@/components/AppButton.vue'
import AppCard from '@/components/ui/AppCard.vue'
import AppPinButton from '@/components/ui/AppPinButton.vue'
import type { ChartPayload, DatasetInfo, SeriesDiagnosticSummary } from '@/api/reports'
import {
  buildChartOption,
  canSpreadFillChart,
  canTrendRegimeChart,
  isHeatmapChartPayload,
  isPrimarySeries,
  isScatterChartPayload,
  prepareChartForView,
} from '@/charts/echarts/buildOption'
import { useDossier } from '@/composables/useDossier'
import { useLanguage } from '@/composables/useLanguage'
import { useTheme } from '@/composables/useTheme'

const props = withDefaults(
  defineProps<{
    chart: ChartPayload
    figureIndex?: number | string
    reportId?: string
    reportTitle?: string
    country?: string
    playbookId?: string | null
    datasets?: DatasetInfo[]
    diagnostics?: SeriesDiagnosticSummary[]
    fallbackPythonSnippet?: string
    heightClass?: string
    compact?: boolean
    ticks?: 'all' | 'top' | 'none'
  }>(),
  {
    figureIndex: 1,
    reportId: 'lab',
    reportTitle: 'Macroleak Analytical Figure',
    playbookId: null,
    datasets: () => [],
    diagnostics: () => [],
    fallbackPythonSnippet: '',
    heightClass: '',
    compact: false,
    ticks: 'all',
  },
)

const { theme } = useTheme()
const { isChartPinned, togglePinChart } = useDossier()

const stageEl = ref<HTMLDivElement | null>(null)
let chartInstance: echarts.ECharts | null = null
let resizeObserver: ResizeObserver | null = null

const pythonCopied = ref(false)
let pythonTimer: ReturnType<typeof setTimeout> | null = null

const csvFeedback = ref(false)
let csvTimer: ReturnType<typeof setTimeout> | null = null
const trendRegimeActive = ref(false)
const { isRu } = useLanguage()
const canTrendRegime = computed(() => canTrendRegimeChart(props.chart))

const figureTag = computed<string>(() => {
  if (typeof props.figureIndex === 'string') {
    return props.figureIndex
  }
  return `FIG. ${String(props.figureIndex).padStart(2, '0')}`
})

const resolvedPythonSnippet = computed<string>(() => {
  const fromChart = (props.chart.python_snippet ?? '').trim()
  if (fromChart) return fromChart
  return (props.fallbackPythonSnippet ?? '').trim()
})

const resolvedReportId = computed<string>(() => {
  const base = (props.reportId || 'lab').trim()
  return base || 'lab'
})

const chartIdentityKey = computed<string>(
  () => props.chart.id || props.chart.title || 'figure',
)

const pinned = computed<boolean>(() =>
  isChartPinned(resolvedReportId.value, chartIdentityKey.value),
)

const resolvedStageStyle = computed<Record<string, string> | undefined>(() => {
  if (props.heightClass) return undefined
  if (isHeatmapChartPayload(props.chart)) {
    const rows = Math.max(
      1,
      props.chart.series.filter(isPrimarySeries).length || props.chart.series.length,
    )
    const px = Math.max(320, Math.min(520, rows * 38 + 120))
    return { height: `${px}px` }
  }
  return { height: props.compact ? '255px' : '320px' }
})

const renderChart = () => {
  const el = stageEl.value
  if (!el) return
  if (!chartInstance || chartInstance.isDisposed()) {
    chartInstance = echarts.init(el)
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver?.disconnect()
      resizeObserver = new ResizeObserver(() => {
        chartInstance?.resize()
      })
      resizeObserver.observe(el)
    }
  }

  const prepared = prepareChartForView(props.chart, 'MAX', false, props.diagnostics)
  const visibleLayers = (props.chart.default_visible_layers ?? []).filter((lid) => {
    const meta = props.chart.available_layers?.find((l) => l.layer_id === lid)
    return !meta || meta.enabled !== false
  })
  const spreadFill =
    props.chart.renderer_hint === 'plot_difference' && canSpreadFillChart(props.chart)

  const option = buildChartOption(prepared.chart, visibleLayers, {
    spreadFill,
    trendRegime: canTrendRegime.value && trendRegimeActive.value,
    showCues: false,
    isLightbox: false,
    themeMode: theme.value,
  })

  chartInstance.setOption(option, { notMerge: true })
  chartInstance.resize()
}

const disposeChart = () => {
  resizeObserver?.disconnect()
  resizeObserver = null
  if (chartInstance) {
    chartInstance.dispose()
    chartInstance = null
  }
}

const handlePinToggle = () => {
  const chartToPin: ChartPayload =
    !props.chart.python_snippet?.trim() && resolvedPythonSnippet.value
      ? { ...props.chart, python_snippet: resolvedPythonSnippet.value }
      : props.chart

  togglePinChart({
    report: {
      id: resolvedReportId.value,
      title: props.reportTitle || props.chart.title,
      created_at: new Date().toISOString(),
      date: new Date().toISOString().slice(0, 10),
      datasets: props.datasets,
      diagnostics_summary: props.diagnostics,
    },
    chart: chartToPin,
    country: props.country,
    playbookId: props.playbookId ?? null,
    matchedDiagnostics: props.diagnostics,
  })
}

const handleCopyPython = async () => {
  const code = resolvedPythonSnippet.value
  if (!code || typeof navigator === 'undefined' || !navigator.clipboard) return
  try {
    await navigator.clipboard.writeText(code)
    pythonCopied.value = true
    if (pythonTimer) clearTimeout(pythonTimer)
    pythonTimer = setTimeout(() => {
      pythonCopied.value = false
    }, 1500)
  } catch {
    // Clipboard write denied
  }
}

const escapeCsvCell = (raw: string | number | null | undefined): string => {
  if (raw === null || raw === undefined) return ''
  const str = String(raw)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

const buildChartCsvContent = (): string => {
  const c = props.chart
  if (isScatterChartPayload(c)) {
    const lines: string[] = [['series', 'label', 'x', 'y'].join(',')]
    for (const s of c.series) {
      const len = Math.max(s.data.length, s.x_data?.length ?? 0, c.categories.length)
      for (let i = 0; i < len; i += 1) {
        const label = s.cell_labels?.[i] ?? c.categories[i] ?? ''
        const xVal = s.x_data?.[i] ?? null
        const yVal = s.data[i] ?? null
        if (xVal === null && yVal === null) continue
        lines.push(
          [
            escapeCsvCell(s.name),
            escapeCsvCell(label),
            escapeCsvCell(xVal),
            escapeCsvCell(yVal),
          ].join(','),
        )
      }
    }
    return `\uFEFF${lines.join('\n')}\n`
  }

  const headers = ['period', ...c.series.map((s) => escapeCsvCell(s.name))]
  const lines: string[] = [headers.join(',')]
  const rowCount = Math.max(
    c.categories.length,
    ...c.series.map((s) => s.data.length),
  )
  for (let i = 0; i < rowCount; i += 1) {
    const period = escapeCsvCell(c.categories[i] ?? String(i + 1))
    const vals = c.series.map((s) => escapeCsvCell(s.data[i] ?? null))
    lines.push([period, ...vals].join(','))
  }
  return `\uFEFF${lines.join('\n')}\n`
}

const handleDownloadCsv = async () => {
  const csv = buildChartCsvContent()
  const slug = (props.chart.id || props.chart.title || 'macroleak_chart')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64)

  if (typeof document !== 'undefined') {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${slug || 'macroleak_chart'}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
    await navigator.clipboard.writeText(csv)
  }

  csvFeedback.value = true
  if (csvTimer) clearTimeout(csvTimer)
  csvTimer = setTimeout(() => {
    csvFeedback.value = false
  }, 1300)
}

watch(
  () => [props.chart, theme.value, trendRegimeActive.value] as const,
  () => {
    void nextTick(() => {
      renderChart()
    })
  },
  { deep: true },
)

onMounted(() => {
  void nextTick(() => {
    renderChart()
  })
})

onBeforeUnmount(() => {
  disposeChart()
  if (pythonTimer) clearTimeout(pythonTimer)
  if (csvTimer) clearTimeout(csvTimer)
})
</script>

<template>
  <AppCard :as="'figure'" :ticks="ticks" class="m-0 flex flex-col">
    <!-- Broadsheet Figure Header -->
    <header
      :class="[
        'border-b border-hairline flex flex-wrap items-start justify-between gap-2.5',
        compact ? 'px-3 py-2' : 'px-4 py-2.5',
      ]"
    >
      <div class="min-w-0 flex-1 flex flex-col gap-0.5">
        <div class="flex flex-wrap items-center gap-1.5">
          <span
            class="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-accent-text tabular-nums"
          >
            {{ figureTag }}
          </span>
          <AppBadge v-if="chart.unit" tone="neutral">
            {{ chart.unit }}
          </AppBadge>
          <AppBadge v-if="chart.secondary_unit" tone="info">
            RHS: {{ chart.secondary_unit }}
          </AppBadge>
        </div>

        <h3
          :class="[
            'm-0 font-sans font-semibold tracking-[-0.02em] text-ink-primary leading-snug',
            compact ? 'text-[13px]' : 'text-[14.5px]',
          ]"
        >
          {{ chart.title }}
        </h3>

        <p
          v-if="chart.subtitle"
          class="m-0 text-[11.5px] leading-snug text-ink-secondary"
        >
          {{ chart.subtitle }}
        </p>
      </div>

      <!-- Figure Actions: Trend | Pin Icon | Copy Python | CSV -->
      <div class="flex flex-wrap items-center gap-1 shrink-0">
        <button
          v-if="canTrendRegime"
          type="button"
          :aria-pressed="trendRegimeActive"
          :title="
            isRu
              ? 'Тренд и фоновые режимы (LOWESS + Theil–Sen)'
              : 'Trend & regime shading (LOWESS + Theil–Sen)'
          "
          :class="[
            'ml-icon-btn w-6 h-6 border border-hairline',
            trendRegimeActive ? 'ml-icon-btn--active' : '',
          ]"
          @click="trendRegimeActive = !trendRegimeActive"
        >
          <svg
            aria-hidden="true"
            width="13"
            height="13"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M2 3v10M8 3v10M14 3v10" stroke-opacity="0.28" stroke-width="1.1" />
            <path d="M2 11.25C5 11 6.4 6.2 9.4 6c2-.15 3.1-1.6 4.6-2.75" />
          </svg>
        </button>

        <AppPinButton
          :pinned="pinned"
          size="sm"
          bordered
          pin-title="Pin figure to Research Dossier (/dossier)"
          unpin-title="Remove figure from Research Dossier"
          @toggle="handlePinToggle"
        />

        <AppButton
          v-if="resolvedPythonSnippet"
          variant="compact"
          :active="pythonCopied"
          class="!px-2 !py-0.5 font-mono !text-[10.5px]"
          title="Copy reproducible MacroClient Python snippet"
          @click="handleCopyPython"
        >
          {{ pythonCopied ? 'Copied ✓' : 'Copy Python' }}
        </AppButton>

        <AppButton
          variant="compact"
          :active="csvFeedback"
          class="!px-2 !py-0.5 font-mono !text-[10.5px]"
          title="Download UTF-8 CSV of chart series"
          @click="handleDownloadCsv"
        >
          {{ csvFeedback ? 'CSV ✓' : 'CSV' }}
        </AppButton>
      </div>
    </header>

    <!-- 0px Broadsheet Plot Stage -->
    <div
      ref="stageEl"
      :class="['w-full bg-elevated overflow-hidden', heightClass]"
      :style="resolvedStageStyle"
    />

    <!-- Source & Coverage Footer -->
    <figcaption
      v-if="chart.source || chart.categories.length > 0"
      :class="[
        'border-t border-hairline bg-subtle/55 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-ink-muted tabular-nums',
        compact ? 'px-3 py-1' : 'px-4 py-1.5',
      ]"
    >
      <span class="truncate">
        {{ chart.source ? `Source: ${chart.source}` : 'Macroleak 0-LLM Econometric Engine' }}
      </span>
      <span v-if="chart.categories.length > 0" class="shrink-0">
        {{ chart.categories[0] }} .. {{ chart.categories[chart.categories.length - 1] }}
        ({{ chart.categories.length }})
      </span>
    </figcaption>
  </AppCard>
</template>
