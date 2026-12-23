<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from '@/charts/echarts/echarts'
import UsageMeter from '@/components/UsageMeter.vue'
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

  const axisFont = { fontFamily: 'IBM Plex Mono', color: '#6b6b68', fontSize: 11 }
  const labelFont = { fontFamily: 'IBM Plex Sans', color: '#4a4a48', fontSize: 11 }
  chart.setOption({
    color: ['#1c1c1c', '#1f5aa6', '#bdbdb9'],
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
      backgroundColor: '#ffffff',
      borderColor: '#e4e4e2',
      textStyle: { fontFamily: 'IBM Plex Sans', color: '#1c1c1c', fontSize: 12 },
      valueFormatter: (v: unknown) => (typeof v === 'number' ? `${formatFull(v)} tokens` : '—'),
    },
    xAxis: {
      type: 'category',
      data: daily.map((d) => formatDay(d.date)),
      axisLine: { lineStyle: { color: '#e4e4e2' } },
      axisTick: { show: false },
      axisLabel: { ...axisFont, hideOverlap: true },
    },
    yAxis: {
      type: 'value',
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: '#f2f2f0' } },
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
  data,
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
  <div class="min-h-full bg-white text-black font-sans">
    <main class="max-w-[1120px] mx-auto px-5 py-6 flex flex-col gap-7">
      <!-- Page Header -->
      <header class="pb-3 border-b border-border-gray flex flex-wrap items-baseline justify-between gap-3">
        <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 class="m-0 font-sans font-semibold text-[18px] tracking-tight leading-snug text-black">
            System telemetry
          </h1>
          <span class="text-[12px] text-stone-gray tabular-nums">
            <template v-if="data">
              {{ formatDay(data.period.start) }} – {{ formatDay(data.period.end) }}, updated
              {{ formatDateTime(data.updated_at) }}<template v-if="data.tier">, {{ data.tier }} tier</template>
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
          class="w-7 h-7 inline-flex items-center justify-center rounded-[3px] bg-transparent border-none text-stone-gray opacity-60 hover:opacity-100 hover:text-black transition cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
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
      <div v-if="!data && loading" role="status" aria-live="polite" class="text-[12px] text-stone-gray">
        Loading usage metrics…
      </div>

      <div
        v-else-if="!data && error"
        role="alert"
        class="py-2.5 px-3 rounded-[3px] border border-border-gray bg-warm-white text-[12px] text-charcoal flex items-center justify-between gap-4"
      >
        <span>Unable to load usage: {{ error }}</span>
        <button
          type="button"
          @click="refresh"
          class="px-2.5 py-1 rounded-[3px] border border-border-gray bg-white font-sans text-[12px] font-medium text-black hover:border-smoke cursor-pointer shrink-0"
        >
          Retry
        </button>
      </div>

      <template v-if="data">
        <div
          v-if="error"
          role="alert"
          class="py-2 px-3 rounded-[3px] bg-warm-white border border-border-gray text-[12px] text-graphite"
        >
          Showing last known figures. {{ error }}
        </div>

        <!-- Token Totals & Allowance -->
        <section aria-labelledby="usage-totals" class="flex flex-col gap-4">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="usage-totals" class="m-0 font-sans text-[13px] font-semibold text-black">
              Token usage
            </h2>
            <span
              v-if="data.totals.cost_usd != null"
              class="text-[12px] text-stone-gray tabular-nums"
            >
              Estimated cost: <span class="font-mono text-charcoal">{{ formatUsd(data.totals.cost_usd) }}</span>
            </span>
          </div>

          <dl class="m-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-x-6 gap-y-4">
            <div v-for="c in totalsMetrics" :key="c.label" class="flex flex-col gap-0.5">
              <dt class="font-sans text-[11px] text-stone-gray">{{ c.label }}</dt>
              <dd
                class="m-0 font-mono text-[15px] font-medium text-black tabular-nums"
                :title="formatFull(c.value)"
              >
                {{ formatCompact(c.value) }}
              </dd>
            </div>
          </dl>

          <!-- Compact Budget Bar (when configured) -->
          <div
            v-if="data.budget.limit_tokens !== null || data.budget.used_tokens > 0"
            class="pt-3 border-t border-light-gray flex flex-col gap-1.5"
          >
            <div class="flex flex-wrap items-baseline justify-between gap-2 text-[12px]">
              <span class="text-charcoal">{{ data.budget.label }}</span>
              <span class="font-mono text-charcoal tabular-nums">
                {{ formatCompact(data.budget.used_tokens) }}
                <template v-if="data.budget.limit_tokens !== null">
                  / {{ formatCompact(data.budget.limit_tokens) }} tokens<template v-if="budgetRatio !== null">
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
              class="flex flex-wrap justify-between gap-4 text-[11px] text-stone-gray tabular-nums"
            >
              <span v-if="data.budget.remaining_tokens !== null">
                {{ formatFull(data.budget.remaining_tokens) }} remaining
              </span>
              <span v-if="data.budget.resets_at">Resets {{ formatDay(data.budget.resets_at) }}</span>
            </div>
          </div>
        </section>

        <!-- Daily Volume Chart -->
        <section
          v-if="data.daily.length"
          aria-labelledby="usage-daily"
          class="flex flex-col gap-2 pt-5 border-t border-border-gray"
        >
          <h2 id="usage-daily" class="m-0 font-sans text-[13px] font-semibold text-black">
            Daily token volume
          </h2>
          <figure class="m-0">
            <div
              ref="chartEl"
              role="img"
              :aria-label="`Daily token usage from ${formatDay(data.daily[0]?.date)} to ${formatDay(data.daily[data.daily.length - 1]?.date)}`"
              class="w-full h-[220px]"
            />
          </figure>
        </section>

        <!-- Rate Limits & Quotas Table -->
        <section
          v-if="data.quotas.length"
          aria-labelledby="usage-quotas"
          class="flex flex-col gap-3 pt-5 border-t border-border-gray"
        >
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="usage-quotas" class="m-0 font-sans text-[13px] font-semibold text-black">
              Rate limits &amp; quotas
            </h2>
            <span class="text-[11px] text-stone-gray">Upstream metrics may lag by a few minutes</span>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full border-collapse text-left tabular-nums">
              <thead>
                <tr class="border-b border-border-gray font-sans text-[11px] text-stone-gray">
                  <th scope="col" class="pb-2 pr-4 font-medium">Quota</th>
                  <th scope="col" class="pb-2 pr-4 font-medium">Window</th>
                  <th scope="col" class="pb-2 pr-4 font-medium text-right">Usage</th>
                  <th scope="col" class="pb-2 pr-4 font-medium w-32">Utilization</th>
                  <th scope="col" class="pb-2 font-medium text-right">Resets</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-light-gray text-[12px]">
                <tr v-for="q in data.quotas" :key="q.id">
                  <td class="py-2 pr-4 text-black">
                    <span>{{ q.label }}</span>
                    <span v-if="q.model" class="ml-1.5 font-mono text-[11px] text-stone-gray">
                      {{ q.model }}
                    </span>
                  </td>
                  <td class="py-2 pr-4 text-stone-gray">
                    {{ windowLabels[q.window] }}, {{ q.unit }}
                  </td>
                  <td class="py-2 pr-4 text-right font-mono text-charcoal whitespace-nowrap">
                    {{ formatCompact(q.used) }} / {{ q.limit !== null ? formatCompact(q.limit) : '—' }}
                  </td>
                  <td class="py-2 pr-4 align-middle">
                    <UsageMeter
                      v-if="q.limit !== null"
                      :used="q.used"
                      :limit="q.limit"
                      :label="`${q.label}${q.model ? `, ${q.model}` : ''}`"
                    />
                    <span v-else class="text-[11px] text-stone-gray">—</span>
                  </td>
                  <td class="py-2 text-right font-mono text-[11px] text-stone-gray whitespace-nowrap">
                    {{ q.resets_at ? formatDateTime(q.resets_at) : '—' }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- By Model Table -->
        <section
          v-if="data.by_model.length"
          aria-labelledby="usage-models"
          class="flex flex-col gap-3 pt-5 border-t border-border-gray"
        >
          <h2 id="usage-models" class="m-0 font-sans text-[13px] font-semibold text-black">
            Usage by model
          </h2>
          <div class="overflow-x-auto">
            <table class="w-full border-collapse text-[12px] tabular-nums">
              <thead>
                <tr class="border-b border-border-gray font-sans text-[11px] text-stone-gray">
                  <th scope="col" class="text-left font-medium pb-2 pr-4">Model</th>
                  <th scope="col" class="text-right font-medium pb-2 px-3">Requests</th>
                  <th scope="col" class="text-right font-medium pb-2 px-3">Input</th>
                  <th scope="col" class="text-right font-medium pb-2 px-3">Output</th>
                  <th scope="col" class="text-right font-medium pb-2 px-3">Cached</th>
                  <th scope="col" class="text-right font-medium pb-2 px-3">Thinking</th>
                  <th scope="col" class="text-right font-medium pb-2 pl-3">Total</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-light-gray">
                <tr v-for="m in data.by_model" :key="m.model">
                  <th
                    scope="row"
                    class="text-left font-mono font-medium text-black py-2 pr-4 whitespace-nowrap"
                  >
                    {{ m.model }}
                  </th>
                  <td class="text-right font-mono text-charcoal py-2 px-3">
                    {{ formatFull(m.requests) }}
                  </td>
                  <td class="text-right font-mono text-charcoal py-2 px-3">
                    {{ formatCompact(m.input_tokens) }}
                  </td>
                  <td class="text-right font-mono text-charcoal py-2 px-3">
                    {{ formatCompact(m.output_tokens) }}
                  </td>
                  <td class="text-right font-mono text-charcoal py-2 px-3">
                    {{ formatCompact(m.cached_tokens) }}
                  </td>
                  <td class="text-right font-mono text-charcoal py-2 px-3">
                    {{ formatCompact(m.thinking_tokens) }}
                  </td>
                  <td class="text-right font-mono font-medium text-black py-2 pl-3">
                    {{ formatCompact(m.total_tokens) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </template>

      <!-- Object Cache Telemetry -->
      <section
        aria-labelledby="cache-telemetry"
        class="flex flex-col gap-4 pt-5 border-t border-border-gray"
      >
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 id="cache-telemetry" class="m-0 font-sans text-[13px] font-semibold text-black">
              Object cache
            </h2>
            <span
              v-if="cacheStats"
              :class="[
                'text-[12px]',
                isCircuitDegraded ? 'text-chart-vermilion' : 'text-stone-gray',
              ]"
            >
              {{ cacheStatusSummary }}
            </span>
          </div>
          <span v-if="cacheStats?.bucket" class="font-mono text-[11px] text-stone-gray">
            {{ cacheStats.bucket }}<template v-if="cacheStats.prefix">/{{ cacheStats.prefix }}</template>
          </span>
        </div>

        <div
          v-if="!cacheStats && cacheLoading"
          role="status"
          aria-live="polite"
          class="text-[12px] text-stone-gray"
        >
          Loading cache telemetry…
        </div>

        <div
          v-else-if="!cacheStats && cacheError"
          role="alert"
          class="py-2.5 px-3 rounded-[3px] border border-border-gray bg-warm-white text-[12px] text-charcoal flex items-center justify-between gap-4"
        >
          <span>Cache telemetry unavailable: {{ cacheError }}</span>
          <button
            type="button"
            @click="loadCacheStats"
            class="px-2.5 py-1 rounded-[3px] border border-border-gray bg-white font-sans text-[12px] font-medium text-black hover:border-smoke cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>

        <template v-if="cacheStats">
          <div
            v-if="cacheError"
            role="alert"
            class="py-2 px-3 rounded-[3px] bg-warm-white border border-border-gray text-[12px] text-graphite"
          >
            Showing last known cache telemetry. {{ cacheError }}
          </div>

          <!-- Open Cache Summary Ledger -->
          <dl class="m-0 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-x-6 gap-y-4">
            <div v-for="item in cacheSummaryMetrics" :key="item.label" class="flex flex-col gap-0.5">
              <dt class="font-sans text-[11px] text-stone-gray">{{ item.label }}</dt>
              <dd
                :title="item.title"
                :class="[
                  'm-0 font-mono text-[15px] font-medium tabular-nums',
                  item.alert ? 'text-chart-vermilion' : 'text-black',
                ]"
              >
                {{ item.display }}
              </dd>
            </div>
          </dl>

          <!-- Per-Tier Table -->
          <div v-if="cacheTierRows.length" class="overflow-x-auto pt-2">
            <table class="w-full border-collapse text-[12px] tabular-nums">
              <thead>
                <tr class="border-b border-border-gray font-sans text-[11px] text-stone-gray">
                  <th scope="col" class="text-left font-medium pb-2 pr-4">Cache tier</th>
                  <th scope="col" class="text-right font-medium pb-2 px-3">Hits</th>
                  <th scope="col" class="text-right font-medium pb-2 px-3">Misses</th>
                  <th scope="col" class="text-right font-medium pb-2 px-3">304 revalidated</th>
                  <th scope="col" class="text-right font-medium pb-2 px-3">Stale rescues</th>
                  <th scope="col" class="text-right font-medium pb-2 pl-3">Hit rate</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-light-gray">
                <tr v-for="row in cacheTierRows" :key="row.tier">
                  <th
                    scope="row"
                    class="text-left font-mono font-medium text-black py-2 pr-4 whitespace-nowrap"
                  >
                    {{ row.tier }}
                  </th>
                  <td class="text-right font-mono text-charcoal py-2 px-3">
                    {{ formatFull(row.hits) }}
                  </td>
                  <td class="text-right font-mono text-charcoal py-2 px-3">
                    {{ formatFull(row.misses) }}
                  </td>
                  <td class="text-right font-mono text-charcoal py-2 px-3">
                    {{ formatFull(row.revalidated_304) }}
                  </td>
                  <td class="text-right font-mono text-charcoal py-2 px-3">
                    {{ formatFull(row.stale_rescues) }}
                  </td>
                  <td class="text-right font-mono font-medium text-black py-2 pl-3">
                    {{ row.hit_rate_pct.toFixed(1) }}%
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </section>
    </main>
  </div>
</template>
