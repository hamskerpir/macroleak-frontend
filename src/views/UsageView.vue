<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from '@/charts/echarts/echarts'
import AppButton from '@/components/AppButton.vue'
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

const cacheKpiCards = computed(() => {
  const t = cacheTotals.value
  return [
    {
      label: 'Hit rate',
      display: `${t.hit_rate_pct.toFixed(1)}%`,
      title: `${t.hit_rate_pct.toFixed(2)}% cache hit rate`,
    },
    {
      label: 'Cache hits',
      display: formatCompact(t.hits),
      title: formatFull(t.hits),
    },
    {
      label: 'Cache misses',
      display: formatCompact(t.misses),
      title: formatFull(t.misses),
    },
    {
      label: '304 Not Modified',
      display: formatCompact(t.revalidated_304),
      title: formatFull(t.revalidated_304),
    },
    {
      label: 'Stale-If-Error',
      display: formatCompact(t.stale_rescues),
      title: formatFull(t.stale_rescues),
    },
    {
      label: 'Bypasses',
      display: formatCompact(t.bypasses),
      title: formatFull(t.bypasses),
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

const circuitBreakerBadgeClass = computed(() => {
  const state = (cacheStats.value?.circuit_breaker_state ?? '').toLowerCase()
  if (state === 'closed') return 'border-chart-emerald/35 text-chart-emerald bg-chart-emerald/5'
  if (state === 'half_open') return 'border-chart-amber/35 text-chart-amber bg-chart-amber/5'
  if (state === 'open') return 'border-chart-vermilion/35 text-chart-vermilion bg-chart-vermilion/5'
  return 'bg-sand border-border-gray text-graphite'
})

const windowLabels: Record<'minute' | 'day' | 'month', string> = {
  minute: 'per minute',
  day: 'per day',
  month: 'per month',
}

const totalsCards = computed(() => {
  const t = data.value?.totals
  if (!t) return []
  const cards = [
    { label: 'Requests', value: t.requests },
    { label: 'Total tokens', value: t.total_tokens },
    { label: 'Input', value: t.input_tokens },
    { label: 'Output', value: t.output_tokens },
    { label: 'Cached', value: t.cached_tokens },
    { label: 'Thinking', value: t.thinking_tokens },
  ]
  return cards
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

  const font = { fontFamily: 'IBM Plex Sans', color: '#6b6b68', fontSize: 11 }
  chart.setOption({
    color: ['#1c1c1c', '#8a5a44', '#8c8c88'],
    grid: { left: 12, right: 16, top: 36, bottom: 12, containLabel: true },
    legend: {
      top: 0,
      left: 0,
      icon: 'roundRect',
      itemWidth: 12,
      itemHeight: 8,
      textStyle: { ...font, color: '#4a4a48' },
    },
    tooltip: {
      trigger: 'axis',
      backgroundColor: '#fff',
      borderColor: '#d9d9d6',
      textStyle: { ...font, color: '#1c1c1c', fontSize: 12 },
      valueFormatter: (v: unknown) => (typeof v === 'number' ? `${formatFull(v)} tokens` : '—'),
    },
    xAxis: {
      type: 'category',
      data: daily.map((d) => formatDay(d.date)),
      axisLine: { lineStyle: { color: '#d9d9d6' } },
      axisTick: { show: false },
      axisLabel: { ...font, hideOverlap: true },
    },
    yAxis: {
      type: 'value',
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: '#efefed' } },
      axisLabel: { ...font, formatter: (v: number) => formatCompact(v) },
    },
    series: [
      {
        name: 'Input',
        type: 'bar',
        stack: 'tokens',
        barMaxWidth: 28,
        data: daily.map((d) => d.input_tokens),
      },
      {
        name: 'Output',
        type: 'bar',
        stack: 'tokens',
        barMaxWidth: 28,
        data: daily.map((d) => d.output_tokens),
      },
      {
        name: 'Thinking',
        type: 'bar',
        stack: 'tokens',
        barMaxWidth: 28,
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
    <main class="max-w-5xl mx-auto px-5 sm:px-8 py-6 sm:py-8 flex flex-col gap-8">
      <!-- Page Header -->
      <section class="flex flex-wrap items-end justify-between gap-4 border-b border-border-gray pb-4">
        <div class="flex flex-col gap-1 min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <h1 class="m-0 font-sans font-semibold text-[18px] sm:text-[20px] tracking-[-0.01em] text-black">
              System telemetry
            </h1>
            <span
              v-if="data?.tier"
              class="font-mono text-[10.5px] uppercase tracking-[0.06em] px-1.5 py-0.5 rounded-[2px] bg-sand border border-border-gray text-stone-gray"
            >
              {{ data.tier }}
            </span>
          </div>
          <p class="m-0 font-mono text-[11.5px] text-stone-gray">
            <template v-if="data">
              {{ formatDay(data.period.start) }} – {{ formatDay(data.period.end) }}, updated
              {{ formatDateTime(data.updated_at) }}
            </template>
            <template v-else>Gemini API token usage and S3/R2 object cache telemetry.</template>
          </p>
        </div>

        <AppButton variant="compact" :disabled="loading && cacheLoading" @click="refreshAll">
          {{ loading || cacheLoading ? 'Refreshing…' : 'Refresh' }}
        </AppButton>
      </section>

      <!-- Loading / error without data -->
      <div
        v-if="!data && loading"
        role="status"
        aria-live="polite"
        class="font-mono text-[12px] text-stone-gray animate-pulse"
      >
        Loading usage…
      </div>

      <div
        v-else-if="!data && error"
        role="alert"
        class="flex items-center justify-between gap-4 px-4 py-3 rounded-[3px] bg-warm-white border border-border-gray text-[12.5px] text-charcoal"
      >
        <div class="flex flex-col gap-0.5">
          <span class="font-mono text-[10.5px] uppercase tracking-[0.06em] font-semibold text-black">
            Unable to load usage
          </span>
          <span class="text-graphite">{{ error }}</span>
        </div>
        <AppButton variant="compact" class="shrink-0" @click="refresh">Retry</AppButton>
      </div>

      <template v-if="data">
        <!-- Stale-data warning -->
        <div
          v-if="error"
          role="alert"
          class="px-3.5 py-2 rounded-[3px] bg-warm-white border border-border-gray text-[12.5px] text-graphite"
        >
          Showing last known figures. {{ error }}
        </div>

        <!-- Budget -->
        <section
          aria-labelledby="usage-budget"
          class="p-4 rounded-[3px] bg-warm-white border border-border-gray flex flex-col gap-2.5"
        >
          <h2
            id="usage-budget"
            class="m-0 font-mono text-[10.5px] uppercase tracking-[0.06em] text-stone-gray font-medium"
          >
            {{ data.budget.label }}
          </h2>
          <div class="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <span class="font-mono text-[28px] sm:text-[32px] font-semibold leading-none tabular-nums">
              {{ formatCompact(data.budget.used_tokens) }}
            </span>
            <span class="text-[13px] text-stone-gray">
              <template v-if="data.budget.limit_tokens !== null">
                of {{ formatCompact(data.budget.limit_tokens) }} tokens used
                <template v-if="budgetRatio !== null">
                  ({{ Math.round(budgetRatio * 100) }}%)
                </template>
              </template>
              <template v-else>tokens used (no limit set)</template>
            </span>
          </div>
          <UsageMeter
            v-if="data.budget.limit_tokens !== null"
            size="md"
            :used="data.budget.used_tokens"
            :limit="data.budget.limit_tokens"
            :label="data.budget.label"
          />
          <div
            class="flex flex-wrap justify-between gap-x-4 gap-y-1 font-mono text-[11px] text-stone-gray tabular-nums"
          >
            <span v-if="data.budget.remaining_tokens !== null">
              {{ formatFull(data.budget.remaining_tokens) }} tokens remaining
            </span>
            <span v-if="data.budget.resets_at">Resets {{ formatDay(data.budget.resets_at) }}</span>
          </div>
        </section>

        <!-- Totals -->
        <section aria-labelledby="usage-totals" class="flex flex-col gap-2.5">
          <div class="flex items-baseline justify-between gap-2">
            <h2 id="usage-totals" class="m-0 font-sans text-[14px] font-semibold text-black">
              Token totals
            </h2>
            <span v-if="data.totals.cost_usd != null" class="font-mono text-[11.5px] text-stone-gray">
              Est. cost {{ formatUsd(data.totals.cost_usd) }}
            </span>
          </div>
          <dl
            class="m-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-border-gray border border-border-gray rounded-[3px] overflow-hidden"
          >
            <div v-for="c in totalsCards" :key="c.label" class="bg-white px-3.5 py-3 flex flex-col gap-1">
              <dt class="font-mono text-[10px] uppercase tracking-[0.06em] text-stone-gray font-medium">
                {{ c.label }}
              </dt>
              <dd class="m-0 font-mono text-[17px] font-medium tabular-nums" :title="formatFull(c.value)">
                {{ formatCompact(c.value) }}
              </dd>
            </div>
          </dl>
        </section>

        <!-- Daily chart -->
        <section v-if="data.daily.length" aria-labelledby="usage-daily" class="flex flex-col gap-2.5">
          <h2 id="usage-daily" class="m-0 font-sans text-[14px] font-semibold text-black">
            Daily tokens
          </h2>
          <figure class="m-0">
            <div
              ref="chartEl"
              role="img"
              :aria-label="`Daily token usage from ${formatDay(data.daily[0]?.date)} to ${formatDay(data.daily[data.daily.length - 1]?.date)}`"
              class="w-full h-[260px] bg-white border border-border-gray rounded-[3px]"
            ></div>
          </figure>
        </section>

        <!-- Quotas -->
        <section
          v-if="data.quotas.length"
          aria-labelledby="usage-quotas"
          class="flex flex-col gap-2.5"
        >
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="usage-quotas" class="m-0 font-sans text-[14px] font-semibold text-black">
              Rate limits &amp; quotas
            </h2>
            <span class="font-mono text-[11px] text-stone-gray">
              Google Cloud metrics (may lag a few minutes)
            </span>
          </div>
          <ul role="list" class="m-0 p-0 list-none grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <li
              v-for="q in data.quotas"
              :key="q.id"
              class="px-3.5 py-3 rounded-[3px] border border-border-gray bg-white flex flex-col gap-2"
            >
              <div class="flex items-start justify-between gap-3">
                <div class="flex flex-col gap-0.5 min-w-0">
                  <span class="text-[12.5px] font-medium text-black">{{ q.label }}</span>
                  <span class="font-mono text-[10.5px] text-stone-gray">
                    <template v-if="q.model">{{ q.model }}, </template>{{ q.unit }}
                    {{ windowLabels[q.window] }}
                  </span>
                </div>
                <span class="shrink-0 font-mono text-[11.5px] text-graphite tabular-nums">
                  {{ formatCompact(q.used) }}
                  <span class="text-stone-gray">
                    / {{ q.limit !== null ? formatCompact(q.limit) : '∞' }}
                  </span>
                </span>
              </div>
              <UsageMeter
                v-if="q.limit !== null"
                :used="q.used"
                :limit="q.limit"
                :label="`${q.label}${q.model ? `, ${q.model}` : ''}`"
              />
              <span v-if="q.resets_at" class="font-mono text-[10.5px] text-stone-gray">
                Resets {{ formatDateTime(q.resets_at) }}
              </span>
            </li>
          </ul>
        </section>

        <!-- By model -->
        <section
          v-if="data.by_model.length"
          aria-labelledby="usage-models"
          class="flex flex-col gap-2.5"
        >
          <h2 id="usage-models" class="m-0 font-sans text-[14px] font-semibold text-black">
            By model
          </h2>
          <div class="overflow-x-auto border border-border-gray rounded-[3px]">
            <table class="w-full border-collapse text-[12.5px] tabular-nums">
              <thead class="bg-warm-white font-mono text-[10px] uppercase tracking-[0.06em] text-stone-gray">
                <tr>
                  <th scope="col" class="text-left font-medium px-3.5 py-2">Model</th>
                  <th scope="col" class="text-right font-medium px-3.5 py-2">Requests</th>
                  <th scope="col" class="text-right font-medium px-3.5 py-2">Input</th>
                  <th scope="col" class="text-right font-medium px-3.5 py-2">Output</th>
                  <th scope="col" class="text-right font-medium px-3.5 py-2">Cached</th>
                  <th scope="col" class="text-right font-medium px-3.5 py-2">Thinking</th>
                  <th scope="col" class="text-right font-medium px-3.5 py-2">Total</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="m in data.by_model" :key="m.model" class="border-t border-border-gray">
                  <th
                    scope="row"
                    class="text-left font-mono text-[12px] font-medium text-black px-3.5 py-2 whitespace-nowrap"
                  >
                    {{ m.model }}
                  </th>
                  <td class="text-right font-mono px-3.5 py-2">{{ formatFull(m.requests) }}</td>
                  <td class="text-right font-mono px-3.5 py-2">{{ formatCompact(m.input_tokens) }}</td>
                  <td class="text-right font-mono px-3.5 py-2">{{ formatCompact(m.output_tokens) }}</td>
                  <td class="text-right font-mono px-3.5 py-2">{{ formatCompact(m.cached_tokens) }}</td>
                  <td class="text-right font-mono px-3.5 py-2">{{ formatCompact(m.thinking_tokens) }}</td>
                  <td class="text-right font-mono px-3.5 py-2 font-medium text-black">
                    {{ formatCompact(m.total_tokens) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </template>

      <!-- S3 Object Cache & Telemetry (independent of LLM usage availability) -->
      <section aria-labelledby="cache-telemetry" class="flex flex-col gap-3 pt-6 border-t border-border-gray">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <h2 id="cache-telemetry" class="m-0 font-sans text-[14px] font-semibold text-black">
              S3 object cache
            </h2>
            <span
              v-if="cacheStats"
              :class="[
                'font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-[2px] border',
                cacheStats.enabled
                  ? 'border-chart-emerald/35 text-chart-emerald bg-chart-emerald/5'
                  : 'bg-sand border-border-gray text-graphite',
              ]"
            >
              {{ cacheStats.enabled ? 'Enabled' : 'Disabled' }} ({{ cacheStats.backend || 'unknown' }})
            </span>
            <span
              v-if="cacheStats?.circuit_breaker_state"
              :class="[
                'font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-[2px] border',
                circuitBreakerBadgeClass,
              ]"
            >
              Circuit: {{ cacheStats.circuit_breaker_state }}
            </span>
          </div>
          <span v-if="cacheStats" class="font-mono text-[11px] text-stone-gray">
            <template v-if="cacheStats.bucket">
              s3://{{ cacheStats.bucket }}/{{ cacheStats.prefix || '' }}
            </template>
            <template v-else>
              {{ cacheStats.backend || 'null'
              }}<template v-if="cacheStats.prefix">/{{ cacheStats.prefix }}</template>
            </template>
          </span>
        </div>

        <div
          v-if="!cacheStats && cacheLoading"
          role="status"
          aria-live="polite"
          class="font-mono text-[12px] text-stone-gray animate-pulse"
        >
          Loading cache telemetry…
        </div>

        <div
          v-else-if="!cacheStats && cacheError"
          role="alert"
          class="flex items-center justify-between gap-4 px-4 py-3 rounded-[3px] bg-warm-white border border-border-gray text-[12.5px] text-charcoal"
        >
          <div class="flex flex-col gap-0.5">
            <span class="font-mono text-[10.5px] uppercase tracking-[0.06em] font-semibold text-black">
              Cache telemetry unavailable
            </span>
            <span class="text-graphite">{{ cacheError }}</span>
          </div>
          <AppButton variant="compact" class="shrink-0" @click="loadCacheStats">Retry</AppButton>
        </div>

        <template v-if="cacheStats">
          <div
            v-if="cacheError"
            role="alert"
            class="px-3.5 py-2 rounded-[3px] bg-warm-white border border-border-gray text-[12.5px] text-graphite"
          >
            Showing last known cache telemetry. {{ cacheError }}
          </div>

          <!-- Primary Cache KPI Strip -->
          <dl
            class="m-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-border-gray border border-border-gray rounded-[3px] overflow-hidden"
          >
            <div
              v-for="card in cacheKpiCards"
              :key="card.label"
              class="bg-white px-3.5 py-3 flex flex-col gap-1"
            >
              <dt class="font-mono text-[10px] uppercase tracking-[0.06em] text-stone-gray font-medium">
                {{ card.label }}
              </dt>
              <dd class="m-0 font-mono text-[17px] font-medium tabular-nums" :title="card.title">
                {{ card.display }}
              </dd>
            </div>
          </dl>

          <!-- R2 / GCS / S3 Operation Counters -->
          <div
            class="px-3.5 py-3 rounded-[3px] bg-warm-white border border-border-gray grid grid-cols-1 sm:grid-cols-3 gap-4 tabular-nums"
          >
            <div class="flex flex-col gap-0.5">
              <span class="font-mono text-[10px] uppercase tracking-[0.06em] text-stone-gray font-medium">
                Class A Ops (PUT / LIST / DEL)
              </span>
              <span class="font-mono text-[16px] font-medium text-black" :title="formatFull(cacheS3Ops.class_a)">
                {{ formatFull(cacheS3Ops.class_a) }}
              </span>
            </div>
            <div class="flex flex-col gap-0.5">
              <span class="font-mono text-[10px] uppercase tracking-[0.06em] text-stone-gray font-medium">
                Class B Ops (GET / HEAD)
              </span>
              <span class="font-mono text-[16px] font-medium text-black" :title="formatFull(cacheS3Ops.class_b)">
                {{ formatFull(cacheS3Ops.class_b) }}
              </span>
            </div>
            <div class="flex flex-col gap-0.5">
              <span class="font-mono text-[10px] uppercase tracking-[0.06em] text-stone-gray font-medium">
                S3 Errors
              </span>
              <span
                :class="[
                  'font-mono text-[16px] font-medium',
                  cacheS3Ops.errors > 0 || cacheTotals.s3_errors > 0
                    ? 'text-chart-vermilion'
                    : 'text-black',
                ]"
              >
                {{ formatFull(Math.max(cacheS3Ops.errors, cacheTotals.s3_errors)) }}
              </span>
            </div>
          </div>

          <!-- Per-Tier Breakdown -->
          <div v-if="cacheTierRows.length" class="flex flex-col gap-2">
            <h3 class="m-0 font-mono text-[10.5px] uppercase tracking-[0.06em] text-stone-gray font-medium">
              By cache tier
            </h3>
            <div class="overflow-x-auto border border-border-gray rounded-[3px]">
              <table class="w-full border-collapse text-[12.5px] tabular-nums">
                <thead class="bg-warm-white font-mono text-[10px] uppercase tracking-[0.06em] text-stone-gray">
                  <tr>
                    <th scope="col" class="text-left font-medium px-3.5 py-2">Tier</th>
                    <th scope="col" class="text-right font-medium px-3.5 py-2">Hits</th>
                    <th scope="col" class="text-right font-medium px-3.5 py-2">Misses</th>
                    <th scope="col" class="text-right font-medium px-3.5 py-2">304 Not Modified</th>
                    <th scope="col" class="text-right font-medium px-3.5 py-2">Stale rescues</th>
                    <th scope="col" class="text-right font-medium px-3.5 py-2">Hit rate</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="row in cacheTierRows"
                    :key="row.tier"
                    class="border-t border-border-gray"
                  >
                    <th
                      scope="row"
                      class="text-left font-mono text-[12px] font-medium text-black px-3.5 py-2 whitespace-nowrap"
                    >
                      {{ row.tier }}
                    </th>
                    <td class="text-right font-mono px-3.5 py-2">{{ formatFull(row.hits) }}</td>
                    <td class="text-right font-mono px-3.5 py-2">{{ formatFull(row.misses) }}</td>
                    <td class="text-right font-mono px-3.5 py-2">{{ formatFull(row.revalidated_304) }}</td>
                    <td class="text-right font-mono px-3.5 py-2">{{ formatFull(row.stale_rescues) }}</td>
                    <td class="text-right font-mono px-3.5 py-2 font-medium text-black">
                      {{ row.hit_rate_pct.toFixed(1) }}%
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </template>
      </section>
    </main>
  </div>
</template>
