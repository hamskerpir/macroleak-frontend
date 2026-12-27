<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from '@/charts/echarts/echarts'
import AppBadge from '@/components/AppBadge.vue'
import AppButton from '@/components/AppButton.vue'
import AppCard from '@/components/ui/AppCard.vue'
import AppUpdatingStage from '@/components/ui/AppUpdatingStage.vue'
import UsageMeter from '@/components/UsageMeter.vue'
import { fetchCacheStats, type CacheStats } from '@/api/cache'
import {
  FALLBACK_OPS_FRESHNESS,
  fetchOpsFreshness,
  formatTtlDuration,
  type OpsFreshnessResponse,
} from '@/api/ops'
import { useTheme } from '@/composables/useTheme'
import {
  formatCompact,
  formatDateTime,
  formatDay,
  formatFull,
  formatUsd,
  usageRatio,
  useUsage,
} from '@/composables/useUsage'

const { data, loading, error, refresh } = useUsage()
const { theme, palette, typography } = useTheme()

const opsFreshness = ref<OpsFreshnessResponse>(FALLBACK_OPS_FRESHNESS)
const opsUsingFallback = ref(false)
const opsLoading = ref(false)
let opsAbortController: AbortController | null = null

const cacheStats = ref<CacheStats | null>(null)
const cacheLoading = ref(false)
const cacheError = ref<string | null>(null)
let cacheAbortController: AbortController | null = null

const loadOpsFreshness = async () => {
  opsAbortController?.abort()
  const controller = new AbortController()
  opsAbortController = controller
  opsLoading.value = true
  try {
    const res = await fetchOpsFreshness(controller.signal)
    if (controller.signal.aborted) return
    opsFreshness.value = res.data
    opsUsingFallback.value = res.fallback
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
  } finally {
    if (opsAbortController === controller) {
      opsAbortController = null
    }
    opsLoading.value = false
  }
}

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
  void loadOpsFreshness()
  void loadCacheStats()
  void refresh()
}

const connectorCounts = computed(() => {
  const list = opsFreshness.value.connectors ?? []
  const live = list.filter((c) => c.status === 'live').length
  const keyMissing = list.filter((c) => c.status === 'key_missing').length
  return { total: list.length, live, keyMissing }
})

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
      label: 'Lineage datasets',
      display: formatFull(opsFreshness.value.lineage_datasets_total ?? 0),
      title: 'Total tracked lineage datasets across reports',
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
  void loadOpsFreshness()
  void loadCacheStats()
  void refresh()
  if (data.value) void nextTick(drawChart)
})

onBeforeUnmount(() => {
  opsAbortController?.abort()
  cacheAbortController?.abort()
  disposeChart()
})
</script>

<template>
  <div class="min-h-full bg-canvas text-ink-primary font-sans">
    <main class="max-w-[1160px] mx-auto px-5 py-6 flex flex-col gap-5">
      <!-- Page Header -->
      <header class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1
            class="m-0 font-display font-semibold text-[19px] tracking-[-0.024em] leading-snug text-ink-primary"
          >
            Data Freshness, Cache &amp; Reproducibility Ops
          </h1>
          <span class="font-mono text-[11.5px] text-ink-muted tabular-nums">
            {{ connectorCounts.total }} upstream connectors · snapshot
            {{ formatDateTime(opsFreshness.generated_at) }}
          </span>
        </div>

        <button
          type="button"
          :disabled="loading && cacheLoading && opsLoading"
          aria-label="Refresh ops telemetry"
          title="Refresh connector freshness, cache & token telemetry"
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
            :class="loading || cacheLoading || opsLoading ? 'animate-spin' : ''"
          >
            <path d="M13.5 8a5.5 5.5 0 1 1-1.4-3.65" />
            <path d="M13.5 2.75v2.75h-2.75" />
          </svg>
        </button>
      </header>

      <!-- ================================================================= -->
      <!-- SECTION 1: Connector Freshness, Rate Limits & TTL Policy          -->
      <!-- ================================================================= -->
      <AppUpdatingStage
        :loading="(loading || cacheLoading || opsLoading) && !opsUsingFallback"
        label="Refreshing ops telemetry…"
      >
      <AppCard
        as="section"
        ticks="top"
        aria-labelledby="ops-connectors-heading"
        class="p-4 flex flex-col gap-4"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <h2
              id="ops-connectors-heading"
              class="m-0 font-sans text-[14px] font-semibold text-ink-primary"
            >
              1. Connector Freshness, Rate Limits &amp; TTL Policy
            </h2>
            <AppBadge tone="positive">{{ connectorCounts.live }} LIVE</AppBadge>
            <AppBadge v-if="connectorCounts.keyMissing > 0" tone="warning">
              {{ connectorCounts.keyMissing }} KEY MISSING
            </AppBadge>
            <AppBadge v-if="opsUsingFallback" tone="neutral" title="Using static policy catalog (backend /api/ops/freshness offline)">
              POLICY SNAPSHOT
            </AppBadge>
          </div>
          <span class="font-mono text-[11px] text-ink-muted">
            Soft TTL triggers 304 revalidation; Stale TTL bounds rescue window
          </span>
        </div>

        <!-- FREQUENCY_TTLS Strip -->
        <div
          v-if="opsFreshness.frequency_ttls.length > 0"
          class="grid grid-cols-2 sm:grid-cols-4 gap-2"
        >
          <div
            v-for="ttl in opsFreshness.frequency_ttls"
            :key="ttl.frequency"
            class="ml-control-well px-3 py-2 flex items-baseline justify-between gap-2 tabular-nums"
          >
            <span class="font-mono text-[11px] font-semibold uppercase text-accent-text">
              Freq {{ ttl.frequency }}
            </span>
            <span class="font-mono text-[12px] font-medium text-ink-primary">
              {{ formatTtlDuration(ttl.soft_seconds) }} /
              {{ formatTtlDuration(ttl.stale_seconds) }}
            </span>
          </div>
        </div>

        <!-- 17 Data Connectors Table (T-03) -->
        <div class="overflow-x-auto">
          <table class="ml-table tabular-nums">
            <thead>
              <tr>
                <th scope="col">Connector</th>
                <th scope="col">Status</th>
                <th scope="col">Auth Env</th>
                <th scope="col" class="text-right">Rate Limit</th>
                <th scope="col">Coverage &amp; Protocol Notes</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="conn in opsFreshness.connectors" :key="conn.source_id">
                <th
                  scope="row"
                  class="font-mono text-[11.5px] font-semibold text-ink-primary uppercase whitespace-nowrap"
                >
                  {{ conn.source_id }}
                </th>
                <td class="whitespace-nowrap">
                  <AppBadge :tone="conn.status === 'live' ? 'positive' : 'warning'">
                    {{ conn.status === 'live' ? 'LIVE' : 'KEY MISSING' }}
                  </AppBadge>
                </td>
                <td class="font-mono text-[11px] whitespace-nowrap">
                  <span v-if="conn.requires_env" class="text-ink-primary">{{
                    conn.requires_env
                  }}</span>
                  <span v-else class="text-ink-muted">Public (0-Auth)</span>
                </td>
                <td class="text-right font-mono text-[11px] text-ink-secondary whitespace-nowrap">
                  {{
                    typeof conn.rate_limit_rps === 'number'
                      ? `${conn.rate_limit_rps} req/s`
                      : 'Polite pool'
                  }}
                </td>
                <td class="text-[12px] text-ink-secondary leading-snug">
                  {{ conn.notes }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </AppCard>

      <!-- ================================================================= -->
      <!-- SECTION 2: Object Store Cache, Vintages & Skill Telemetry         -->
      <!-- ================================================================= -->
      <AppCard
        as="section"
        ticks="top"
        aria-labelledby="cache-telemetry"
        class="p-4 flex flex-col gap-4"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <h2
              id="cache-telemetry"
              class="m-0 font-sans text-[14px] font-semibold text-ink-primary"
            >
              2. Object Store Cache, Vintages &amp; Skill Execution Telemetry
            </h2>
            <AppBadge
              v-if="cacheStats"
              :tone="isCircuitDegraded ? 'negative' : cacheStats.enabled ? 'positive' : 'neutral'"
            >
              {{ cacheStatusSummary }}
            </AppBadge>
            <AppBadge :tone="opsFreshness.vintages_enabled ? 'positive' : 'neutral'">
              {{ opsFreshness.vintages_enabled ? 'VINTAGES ARCHIVED' : 'VINTAGES DISABLED' }}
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
          class="ml-alert px-3.5 py-2.5 flex items-center justify-between gap-4 text-[12.5px]"
        >
          <span>Cache telemetry unavailable: {{ cacheError }}</span>
          <AppButton variant="compact" @click="loadCacheStats">
            Retry
          </AppButton>
        </div>

        <template v-if="cacheStats">
          <div v-if="cacheError" role="alert" class="ml-alert px-3 py-2 text-[12px]">
            Showing last known cache telemetry. {{ cacheError }}
          </div>

          <!-- Open Cache & Lineage Summary Ledger -->
          <dl class="m-0 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-x-5 gap-y-4">
            <div
              v-for="item in cacheSummaryMetrics"
              :key="item.label"
              class="flex flex-col gap-0.5"
            >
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

          <!-- Per-Tier Cache Table (T-03 Bordered Grid) -->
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

        <!-- Econometric Skills Execution Telemetry Table (T-03) -->
        <div class="pt-3 border-t border-hairline flex flex-col gap-2">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h3 class="m-0 font-sans text-[12.5px] font-semibold text-ink-primary">
              Econometric Skill Execution Reliability
            </h3>
            <span class="font-mono text-[11px] text-ink-muted tabular-nums">
              {{ opsFreshness.skills.length }} skills observed
            </span>
          </div>

          <div v-if="opsFreshness.skills.length > 0" class="overflow-x-auto">
            <table class="ml-table tabular-nums">
              <thead>
                <tr>
                  <th scope="col">Skill ID</th>
                  <th scope="col" class="text-right">Total runs</th>
                  <th scope="col" class="text-right">Executed</th>
                  <th scope="col" class="text-right">Skipped</th>
                  <th scope="col" class="text-right">Failed</th>
                  <th scope="col" class="text-right">Median (ms)</th>
                  <th scope="col" class="text-right">p95 (ms)</th>
                  <th scope="col" class="text-right">Last run</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="sk in opsFreshness.skills" :key="sk.skill_id">
                  <th
                    scope="row"
                    class="font-mono text-[11.5px] font-medium text-accent-text whitespace-nowrap"
                  >
                    {{ sk.skill_id }}
                  </th>
                  <td class="text-right font-mono text-ink-primary">
                    {{ formatFull(sk.total_runs) }}
                  </td>
                  <td class="text-right font-mono text-positive">
                    {{ formatFull(sk.executed) }}
                  </td>
                  <td class="text-right font-mono text-ink-muted">
                    {{ formatFull(sk.skipped) }}
                  </td>
                  <td
                    :class="[
                      'text-right font-mono',
                      sk.failed > 0 ? 'text-negative font-semibold' : 'text-ink-muted',
                    ]"
                  >
                    {{ formatFull(sk.failed) }}
                  </td>
                  <td class="text-right font-mono text-ink-secondary">
                    {{
                      typeof sk.median_duration_ms === 'number'
                        ? sk.median_duration_ms.toFixed(1)
                        : '—'
                    }}
                  </td>
                  <td class="text-right font-mono text-ink-secondary">
                    {{
                      typeof sk.p95_duration_ms === 'number'
                        ? sk.p95_duration_ms.toFixed(1)
                        : '—'
                    }}
                  </td>
                  <td class="text-right font-mono text-[11px] text-ink-muted whitespace-nowrap">
                    {{ sk.last_run_at ? formatDateTime(sk.last_run_at) : '—' }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="m-0 font-mono text-[11.5px] text-ink-muted">
            No skill executions recorded in the active telemetry window yet. Run any M0–M12
            playbook in Workbench to populate live skill latency &amp; skip/fail counters.
          </p>
        </div>
      </AppCard>

      <!-- ================================================================= -->
      <!-- SECTION 3: Secondary AI Audit & Feed Translation Budget           -->
      <!-- ================================================================= -->
      <section aria-labelledby="auxiliary-ai-budget-heading" class="flex flex-col gap-4">
        <div class="flex flex-wrap items-baseline justify-between gap-2 px-0.5">
          <h2
            id="auxiliary-ai-budget-heading"
            class="m-0 font-display text-[15.5px] font-semibold text-ink-primary"
          >
            3. Secondary AI Audit &amp; Feed Translation Budget
          </h2>
          <span class="font-mono text-[11px] text-ink-muted">
            Core M0–M12 playbooks run 0-LLM; tokens apply only to optional editorial synthesis &amp;
            RSS RU translation
          </span>
        </div>

        <div
          v-if="!data && loading"
          role="status"
          aria-live="polite"
          class="font-mono text-[12px] text-ink-muted"
        >
          Loading auxiliary token metrics…
        </div>

        <div
          v-else-if="!data && error"
          role="alert"
          class="ml-alert px-3.5 py-2.5 flex items-center justify-between gap-4 text-[12.5px]"
        >
          <span>Auxiliary token budget telemetry unavailable: {{ error }}</span>
          <AppButton variant="compact" @click="refresh">
            Retry
          </AppButton>
        </div>

        <template v-if="data">
          <div v-if="error" role="alert" class="ml-alert px-3 py-2 text-[12px]">
            Showing last known figures. {{ error }}
          </div>

          <!-- Token Totals, Allowance & Daily Chart -->
          <AppCard as="section" aria-labelledby="usage-totals" class="p-4 flex flex-col gap-4">
            <div class="flex flex-wrap items-baseline justify-between gap-2">
              <div class="flex flex-wrap items-baseline gap-2.5">
                <h3
                  id="usage-totals"
                  class="m-0 font-sans text-[13.5px] font-semibold text-ink-primary"
                >
                  Auxiliary Gemini token usage
                </h3>
                <span class="font-mono text-[11px] text-ink-muted tabular-nums">
                  {{ formatDay(data.period.start) }} – {{ formatDay(data.period.end)
                  }}<template v-if="data.tier"> · {{ data.tier }} tier</template>
                </span>
              </div>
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
              <h4
                id="usage-daily"
                class="m-0 font-sans text-[12.5px] font-semibold text-ink-primary"
              >
                Daily token volume
              </h4>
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
              <h3
                id="usage-quotas"
                class="m-0 font-sans text-[13.5px] font-semibold text-ink-primary"
              >
                GCP rate limits &amp; quotas
              </h3>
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
            <h3
              id="usage-models"
              class="m-0 font-sans text-[13.5px] font-semibold text-ink-primary"
            >
              Auxiliary usage by model
            </h3>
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
      </section>
      </AppUpdatingStage>
    </main>
  </div>
</template>
