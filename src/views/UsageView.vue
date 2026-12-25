<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from '@/charts/echarts/echarts'
import AppBadge from '@/components/AppBadge.vue'
import AppButton from '@/components/AppButton.vue'
import AppCard from '@/components/ui/AppCard.vue'
import UsageMeter from '@/components/UsageMeter.vue'
import { useTheme } from '@/composables/useTheme'
import {
  useUsage,
  formatCompact,
  formatFull,
  formatUsd,
  formatDay,
  formatDateTime,
  usageRatio,
} from '@/composables/useUsage'
import { fetchCacheStats, type CacheStats } from '@/api/cache'

const { data, loading, error, refresh } = useUsage()
const { theme, palette, typography } = useTheme()

const cacheStats = ref<CacheStats | null>(null)
const cacheLoading = ref(false)
const cacheError = ref<string | null>(null)
let cacheAbortController: AbortController | null = null

const loadCacheStats = async () => {
  cacheAbortController?.abort()
  const controller = new AbortController()
  cacheAbortController = controller
  cacheLoading.value = true
  cacheError.value = null
  try {
    cacheStats.value = await fetchCacheStats(controller.signal)
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    cacheError.value =
      err instanceof Error && err.message ? err.message : 'Unable to reach /api/cache/stats.'
  } finally {
    if (cacheAbortController === controller) {
      cacheAbortController = null
    }
    cacheLoading.value = false
  }
}

const refreshAll = () => {
  void refresh()
  void loadCacheStats()
}

const safeNumber = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

const cacheTotals = computed(() => {
  const t = cacheStats.value?.totals
  return {
    hits: safeNumber(t?.hits),
    misses: safeNumber(t?.misses),
    revalidated_304: safeNumber(t?.revalidated_304),
    stale_rescues: safeNumber(t?.stale_rescues),
    bypasses: safeNumber(t?.bypasses),
    s3_errors: safeNumber(t?.s3_errors),
    hit_rate_pct: safeNumber(t?.hit_rate_pct),
  }
})

const cacheS3Ops = computed(() => {
  const ops = cacheStats.value?.s3_ops
  return {
    class_a: safeNumber(ops?.class_a),
    class_b: safeNumber(ops?.class_b),
    errors: safeNumber(ops?.errors),
  }
})

const cacheSummaryMetrics = computed(() => {
  const t = cacheTotals.value
  const ops = cacheS3Ops.value
  const errCount = Math.max(ops.errors, t.s3_errors)
  return [
    {
      label: 'Hit rate',
      display: `${t.hit_rate_pct.toFixed(1)}%`,
      title: `${t.hit_rate_pct.toFixed(2)}% cache hit rate`,
      alert: false,
    },
    {
      label: 'Hits',
      display: formatCompact(t.hits),
      title: formatFull(t.hits),
      alert: false,
    },
    {
      label: 'Misses',
      display: formatCompact(t.misses),
      title: formatFull(t.misses),
      alert: false,
    },
    {
      label: '304 revalidated',
      display: formatCompact(t.revalidated_304),
      title: formatFull(t.revalidated_304),
      alert: false,
    },
    {
      label: 'Stale rescues',
      display: formatCompact(t.stale_rescues),
      title: formatFull(t.stale_rescues),
      alert: false,
    },
    {
      label: 'Write / read ops',
      display: `${formatCompact(ops.class_a)} / ${formatCompact(ops.class_b)}`,
      title: `Class A (PUT/LIST/DEL): ${formatFull(ops.class_a)}, Class B (GET/HEAD): ${formatFull(ops.class_b)}`,
      alert: false,
    },
    {
      label: 'Storage errors',
      display: formatFull(errCount),
      title: `${formatFull(errCount)} object storage errors`,
      alert: errCount > 0,
    },
  ]
})

const cacheTierRows = computed(() => {
  const byTier = cacheStats.value?.by_tier
  if (!byTier || typeof byTier !== 'object') return []
  return Object.entries(byTier).map(([tier, metrics]) => {
    const hits = safeNumber(metrics?.hits)
    const misses = safeNumber(metrics?.misses)
    const revalidated304 = safeNumber(metrics?.revalidated_304)
    const staleRescues = safeNumber(metrics?.stale_rescues)
    const total = hits + misses + revalidated304
    const hitRatePct = total > 0 ? ((hits + revalidated304) / total) * 100 : 0
    return {
      tier,
      hits,
      misses,
      revalidated_304: revalidated304,
      stale_rescues: staleRescues,
      hit_rate_pct: hitRatePct,
    }
  })
})

const cacheStatusSummary = computed(() => {
  const s = cacheStats.value
  if (!s) return ''
  const parts: string[] = []
  const backendName = s.backend ? s.backend.toUpperCase() : ''
  if (s.enabled) {
    parts.push(backendName ? `Active (${backendName})` : 'Active')
  } else {
    parts.push('Disabled')
  }
  const cb = (s.circuit_breaker_state ?? '').toLowerCase()
  if (cb === 'closed') parts.push('circuit normal')
  else if (cb === 'half_open') parts.push('circuit recovering')
  else if (cb === 'open') parts.push('circuit open')
  return parts.join(', ')
})

const isCircuitDegraded = computed(() => {
  const cb = (cacheStats.value?.circuit_breaker_state ?? '').toLowerCase()
  return cb === 'open' || cb === 'half_open'
})

const windowLabels: Record<'minute' | 'day' | 'month', string> = {
  minute: 'Per minute',
  day: 'Per day',
  month: 'Per month',
}

const totalsMetrics = computed(() => {
  const t = data.value?.totals
  if (!t) return []
  return [
    { label: 'Requests', value: t.requests },
    { label: 'Total tokens', value: t.total_tokens },
    { label: 'Input', value: t.input_tokens },
    { label: 'Output', value: t.output_tokens },
    { label: 'Cached', value: t.cached_tokens },
    { label: 'Thinking', value: t.thinking_tokens },
  ]
})

const budgetRatio = computed(() => {
  const b = data.value?.budget
  return b ? usageRatio(b.used_tokens, b.limit_tokens) : null
})

// Daily stacked bar chart
const chartEl = ref<HTMLDivElement | null>(null)
let chart: echarts.ECharts | null = null
let resizeObserver: ResizeObserver | null = null
let resizeRafId: number | null = null

const disposeChart = () => {
  if (typeof window !== 'undefined' && resizeRafId !== null) {
    window.cancelAnimationFrame(resizeRafId)
    resizeRafId = null
  }
  resizeObserver?.disconnect()
  resizeObserver = null
  chart?.dispose()
  chart = null
}

const drawChart = () => {
  disposeChart()
  const daily = data.value?.daily
  const el = chartEl.value
  if (!el || !daily || daily.length === 0) return

  chart = echarts.init(el)
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      if (typeof window === 'undefined') {
        chart?.resize()
        return
      }
      if (resizeRafId !== null) return
      resizeRafId = window.requestAnimationFrame(() => {
        resizeRafId = null
        chart?.resize()
      })
    })
    resizeObserver.observe(el)
  }

  const pal = palette.value
  const axisFont = { fontFamily: typography.mono, color: pal.inkMuted, fontSize: 11 }
  const labelFont = { fontFamily: typography.sans, color: pal.inkSecondary, fontSize: 11 }

  chart.setOption({
    color: [pal.chartPalette[0], pal.accentSecondary, pal.inkMuted],
    grid: { left: 4, right: 8, top: 32, bottom: 4, containLabel: true },
    legend: {
      top: 0,
      left: 0,
      icon: 'rect',
      itemWidth: 10,
      itemHeight: 6,
      itemGap: 14,
      textStyle: labelFont,
    },
    tooltip: {
      trigger: 'axis',
      backgroundColor: pal.bgElevated,
      borderColor: pal.borderStrong,
      borderWidth: 1,
      borderRadius: 0,
      textStyle: { fontFamily: typography.sans, color: pal.inkPrimary, fontSize: 12 },
      valueFormatter: (v: unknown) => (typeof v === 'number' ? `${formatFull(v)} tokens` : '—'),
    },
    xAxis: {
      type: 'category',
      data: daily.map((d) => formatDay(d.date)),
      axisLine: { lineStyle: { color: pal.borderStrong } },
      axisTick: { show: false },
      axisLabel: { ...axisFont, hideOverlap: true },
    },
    yAxis: {
      type: 'value',
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: pal.borderHairline, type: 'dashed' } },
      axisLabel: { ...axisFont, formatter: (v: number) => formatCompact(v) },
    },
    series: [
      {
        name: 'Input',
        type: 'bar',
        stack: 'tokens',
        barMaxWidth: 24,
        data: daily.map((d) => d.input_tokens),
      },
      {
        name: 'Output',
        type: 'bar',
        stack: 'tokens',
        barMaxWidth: 24,
        data: daily.map((d) => d.output_tokens),
      },
      {
        name: 'Thinking',
        type: 'bar',
        stack: 'tokens',
        barMaxWidth: 24,
        data: daily.map((d) => d.thinking_tokens),
      },
    ],
  })
}

watch(
  [data, theme],
  async () => {
    await nextTick()
    drawChart()
  },
  { flush: 'post' },
)

onMounted(() => {
  void refresh()
  void loadCacheStats()
  if (data.value) void nextTick(drawChart)
})

onBeforeUnmount(() => {
  cacheAbortController?.abort()
  disposeChart()
})
</script>

<template>
  <div class="min-h-full bg-canvas text-ink-primary font-sans">
    <main class="max-w-[1120px] mx-auto px-5 py-6 flex flex-col gap-5">
      <!-- Page Header -->
      <header class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1
            class="m-0 font-display font-semibold text-[19px] tracking-[-0.024em] leading-snug text-ink-primary"
          >
            System telemetry
          </h1>
          <span class="font-mono text-[11.5px] text-ink-muted tabular-nums">
            <template v-if="data">
              {{ formatDay(data.period.start) }} – {{ formatDay(data.period.end) }}, updated
              {{ formatDateTime(data.updated_at)
              }}<template v-if="data.tier">, {{ data.tier }} tier</template>
            </template>
            <template v-else>API token accounting and object cache telemetry</template>
          </span>
        </div>

        <button
          type="button"
          :disabled="loading && cacheLoading"
          aria-label="Refresh telemetry"
          title="Refresh usage and cache metrics"
          @click="refreshAll"
          class="ml-icon-btn w-7 h-7 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <svg
            aria-hidden="true"
            width="13"
            height="13"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
            :class="loading || cacheLoading ? 'animate-spin' : ''"
          >
            <path d="M13.5 8a5.5 5.5 0 1 1-1.4-3.65" />
            <path d="M13.5 2.75v2.75h-2.75" />
          </svg>
        </button>
      </header>

      <!-- Loading / Error without data -->
      <div
        v-if="!data && loading"
        role="status"
        aria-live="polite"
        class="font-mono text-[12px] text-ink-muted"
      >
        Loading usage metrics…
      </div>

      <div
        v-else-if="!data && error"
        role="alert"
        class="ml-alert flex items-center justify-between gap-4"
      >
        <span>Unable to load usage: {{ error }}</span>
        <AppButton variant="compact" @click="refresh">
          Retry
        </AppButton>
      </div>

      <template v-if="data">
        <div v-if="error" role="alert" class="ml-alert">
          Showing last known figures. {{ error }}
        </div>

        <!-- Token Totals, Allowance & Daily Chart -->
        <AppCard as="section" aria-labelledby="usage-totals" class="p-4 flex flex-col gap-4">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="usage-totals" class="m-0 font-sans text-[13.5px] font-semibold text-ink-primary">
              Token usage
            </h2>
            <span
              v-if="data.totals.cost_usd != null"
              class="text-[12px] text-ink-muted tabular-nums"
            >
              Estimated cost:
              <span class="font-mono font-medium text-ink-primary">{{
                formatUsd(data.totals.cost_usd)
              }}</span>
            </span>
          </div>

          <dl class="m-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-x-6 gap-y-4">
            <div v-for="c in totalsMetrics" :key="c.label" class="flex flex-col gap-0.5">
              <dt class="font-mono text-[10.5px] uppercase tracking-[0.04em] text-ink-muted">
                {{ c.label }}
              </dt>
              <dd
                class="m-0 font-mono text-[15px] font-medium text-ink-primary tabular-nums"
                :title="formatFull(c.value)"
              >
                {{ formatCompact(c.value) }}
              </dd>
            </div>
          </dl>

          <!-- Compact Budget Bar (when configured) -->
          <div
            v-if="data.budget.limit_tokens !== null || data.budget.used_tokens > 0"
            class="pt-3 border-t border-hairline flex flex-col gap-1.5"
          >
            <div class="flex flex-wrap items-baseline justify-between gap-2 text-[12px]">
              <span class="text-ink-secondary">{{ data.budget.label }}</span>
              <span class="font-mono text-ink-primary tabular-nums">
                {{ formatCompact(data.budget.used_tokens) }}
                <template v-if="data.budget.limit_tokens !== null">
                  / {{ formatCompact(data.budget.limit_tokens) }} tokens<template
                    v-if="budgetRatio !== null"
                  >
                    ({{ Math.round(budgetRatio * 100) }}%)</template
                  >
                </template>
                <template v-else>tokens used</template>
              </span>
            </div>
            <UsageMeter
              v-if="data.budget.limit_tokens !== null"
              size="sm"
              :used="data.budget.used_tokens"
              :limit="data.budget.limit_tokens"
              :label="data.budget.label"
            />
            <div
              v-if="data.budget.remaining_tokens !== null || data.budget.resets_at"
              class="flex flex-wrap justify-between gap-4 font-mono text-[11px] text-ink-muted tabular-nums"
            >
              <span v-if="data.budget.remaining_tokens !== null">
                {{ formatFull(data.budget.remaining_tokens) }} remaining
              </span>
              <span v-if="data.budget.resets_at"
                >Resets {{ formatDay(data.budget.resets_at) }}</span
              >
            </div>
          </div>

          <!-- Daily Volume Chart -->
          <div
            v-if="data.daily.length"
            class="pt-4 border-t border-hairline flex flex-col gap-2"
          >
            <h3 id="usage-daily" class="m-0 font-sans text-[12.5px] font-semibold text-ink-primary">
              Daily token volume
            </h3>
            <figure class="m-0 ml-plot-stage p-2">
              <div
                ref="chartEl"
                role="img"
                :aria-label="`Daily token usage from ${formatDay(data.daily[0]?.date)} to ${formatDay(data.daily[data.daily.length - 1]?.date)}`"
                class="w-full h-[220px]"
              />
            </figure>
          </div>
        </AppCard>

        <!-- Rate Limits & Quotas Table (T-03 Bordered Grid) -->
        <AppCard
          v-if="data.quotas.length"
          as="section"
          aria-labelledby="usage-quotas"
          class="p-4 flex flex-col gap-3"
        >
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="usage-quotas" class="m-0 font-sans text-[13.5px] font-semibold text-ink-primary">
              Rate limits &amp; quotas
            </h2>
            <span class="font-mono text-[11px] text-ink-muted"
              >Upstream metrics may lag by a few minutes</span
            >
          </div>

          <div class="overflow-x-auto">
            <table class="ml-table text-left tabular-nums">
              <thead>
                <tr>
                  <th scope="col">Quota</th>
                  <th scope="col">Window</th>
                  <th scope="col" class="text-right">Usage</th>
                  <th scope="col" class="w-36">Utilization</th>
                  <th scope="col" class="text-right">Resets</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="q in data.quotas" :key="q.id">
                  <td class="text-ink-primary">
                    <span>{{ q.label }}</span>
                    <span v-if="q.model" class="ml-1.5 font-mono text-[11px] text-accent-text">
                      {{ q.model }}
                    </span>
                  </td>
                  <td class="text-ink-muted">
                    {{ windowLabels[q.window] }}, {{ q.unit }}
                  </td>
                  <td class="text-right font-mono text-ink-secondary whitespace-nowrap">
                    {{ formatCompact(q.used) }} /
                    {{ q.limit !== null ? formatCompact(q.limit) : '—' }}
                  </td>
                  <td class="align-middle">
                    <UsageMeter
                      v-if="q.limit !== null"
                      :used="q.used"
                      :limit="q.limit"
                      :label="`${q.label}${q.model ? `, ${q.model}` : ''}`"
                    />
                    <span v-else class="font-mono text-[11px] text-ink-muted">—</span>
                  </td>
                  <td class="text-right font-mono text-[11px] text-ink-muted whitespace-nowrap">
                    {{ q.resets_at ? formatDateTime(q.resets_at) : '—' }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </AppCard>

        <!-- By Model Table (T-03 Bordered Grid) -->
        <AppCard
          v-if="data.by_model.length"
          as="section"
          aria-labelledby="usage-models"
          class="p-4 flex flex-col gap-3"
        >
          <h2 id="usage-models" class="m-0 font-sans text-[13.5px] font-semibold text-ink-primary">
            Usage by model
          </h2>
          <div class="overflow-x-auto">
            <table class="ml-table tabular-nums">
              <thead>
                <tr>
                  <th scope="col" class="text-left">Model</th>
                  <th scope="col" class="text-right">Requests</th>
                  <th scope="col" class="text-right">Input</th>
                  <th scope="col" class="text-right">Output</th>
                  <th scope="col" class="text-right">Cached</th>
                  <th scope="col" class="text-right">Thinking</th>
                  <th scope="col" class="text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="m in data.by_model" :key="m.model">
                  <th
                    scope="row"
                    class="text-left font-mono font-medium text-accent-text whitespace-nowrap"
                  >
                    {{ m.model }}
                  </th>
                  <td class="text-right font-mono text-ink-secondary">
                    {{ formatFull(m.requests) }}
                  </td>
                  <td class="text-right font-mono text-ink-secondary">
                    {{ formatCompact(m.input_tokens) }}
                  </td>
                  <td class="text-right font-mono text-ink-secondary">
                    {{ formatCompact(m.output_tokens) }}
                  </td>
                  <td class="text-right font-mono text-ink-secondary">
                    {{ formatCompact(m.cached_tokens) }}
                  </td>
                  <td class="text-right font-mono text-ink-secondary">
                    {{ formatCompact(m.thinking_tokens) }}
                  </td>
                  <td class="text-right font-mono font-semibold text-ink-primary">
                    {{ formatCompact(m.total_tokens) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </AppCard>
      </template>

      <!-- Object Cache Telemetry -->
      <AppCard as="section" aria-labelledby="cache-telemetry" class="p-4 flex flex-col gap-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2.5">
            <h2
              id="cache-telemetry"
              class="m-0 font-sans text-[13.5px] font-semibold text-ink-primary"
            >
              Object cache
            </h2>
            <AppBadge
              v-if="cacheStats"
              :tone="isCircuitDegraded ? 'negative' : cacheStats.enabled ? 'positive' : 'neutral'"
            >
              {{ cacheStatusSummary }}
            </AppBadge>
          </div>
          <span v-if="cacheStats?.bucket" class="font-mono text-[11px] text-ink-muted">
            {{ cacheStats.bucket
            }}<template v-if="cacheStats.prefix">/{{ cacheStats.prefix }}</template>
          </span>
        </div>

        <div
          v-if="!cacheStats && cacheLoading"
          role="status"
          aria-live="polite"
          class="font-mono text-[12px] text-ink-muted"
        >
          Loading cache telemetry…
        </div>

        <div
          v-else-if="!cacheStats && cacheError"
          role="alert"
          class="ml-alert flex items-center justify-between gap-4"
        >
          <span>Cache telemetry unavailable: {{ cacheError }}</span>
          <AppButton variant="compact" @click="loadCacheStats">
            Retry
          </AppButton>
        </div>

        <template v-if="cacheStats">
          <div v-if="cacheError" role="alert" class="ml-alert">
            Showing last known cache telemetry. {{ cacheError }}
          </div>

          <!-- Open Cache Summary Ledger -->
          <dl class="m-0 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-x-6 gap-y-4">
            <div v-for="item in cacheSummaryMetrics" :key="item.label" class="flex flex-col gap-0.5">
              <dt class="font-mono text-[10.5px] uppercase tracking-[0.04em] text-ink-muted">
                {{ item.label }}
              </dt>
              <dd
                :title="item.title"
                :class="[
                  'm-0 font-mono text-[15px] font-medium tabular-nums',
                  item.alert ? 'text-negative' : 'text-ink-primary',
                ]"
              >
                {{ item.display }}
              </dd>
            </div>
          </dl>

          <!-- Per-Tier Table (T-03 Bordered Grid) -->
          <div v-if="cacheTierRows.length" class="overflow-x-auto pt-1">
            <table class="ml-table tabular-nums">
              <thead>
                <tr>
                  <th scope="col" class="text-left">Cache tier</th>
                  <th scope="col" class="text-right">Hits</th>
                  <th scope="col" class="text-right">Misses</th>
                  <th scope="col" class="text-right">304 revalidated</th>
                  <th scope="col" class="text-right">Stale rescues</th>
                  <th scope="col" class="text-right">Hit rate</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in cacheTierRows" :key="row.tier">
                  <th
                    scope="row"
                    class="text-left font-mono font-medium text-accent-text whitespace-nowrap"
                  >
                    {{ row.tier }}
                  </th>
                  <td class="text-right font-mono text-ink-secondary">
                    {{ formatFull(row.hits) }}
                  </td>
                  <td class="text-right font-mono text-ink-secondary">
                    {{ formatFull(row.misses) }}
                  </td>
                  <td class="text-right font-mono text-ink-secondary">
                    {{ formatFull(row.revalidated_304) }}
                  </td>
                  <td class="text-right font-mono text-ink-secondary">
                    {{ formatFull(row.stale_rescues) }}
                  </td>
                  <td class="text-right font-mono font-semibold text-ink-primary">
                    {{ row.hit_rate_pct.toFixed(1) }}%
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </AppCard>
    </main>
  </div>
</template>
