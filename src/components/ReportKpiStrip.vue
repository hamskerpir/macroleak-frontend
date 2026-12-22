<script setup lang="ts">
import { computed } from 'vue'
import type {
  ChartPayload,
  ChartSeries,
  ReportDetail,
  SeriesDiagnosticSummary,
  SkillExecutionSummary,
} from '@/api/reports'

export type RegimeLevel = 'NORMAL' | 'ELEVATED' | 'EXTREME'

interface KpiCardItem {
  key: string
  chartIndex: number
  figureLabel: string
  label: string
  subLabel: string
  latestFormatted: string
  period: string
  deltaFormatted: string
  deltaTone: 'positive' | 'negative' | 'neutral'
  zScoreFormatted: string | null
  regime: RegimeLevel
  sparkPath: string
  sparkEndX: number
  sparkEndY: number
  accentColor: string
}

const props = defineProps<{
  report: ReportDetail
}>()

const emit = defineEmits<{
  (e: 'focus-chart', chartIndex: number): void
}>()

const PALETTE = [
  '#1f5aa6',
  '#1f8a70',
  '#c84b31',
  '#d9822b',
  '#6d4c94',
  '#2b8cbe',
  '#334155',
] as const

const isPrimarySeries = (s: ChartSeries): boolean =>
  s.role === 'primary' || (!s.role && !s.layer_id)

const formatCompactNumber = (val: number): string => {
  if (!Number.isFinite(val)) return '—'
  const abs = Math.abs(val)
  if (abs >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)}B`
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`
  if (abs >= 10_000) {
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(val)
  }
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: abs < 100 && !Number.isInteger(val) ? 1 : 0,
    maximumFractionDigits: 2,
  }).format(val)
}

const formatReadingWithUnit = (val: number, rawUnit: string): string => {
  const num = formatCompactNumber(val)
  const u = rawUnit.trim()
  if (!u) return num
  if (u === '%' || u === '‰' || u === 'σ') return `${num}${u}`
  if (u === 'pp' || u === 'bps') return `${num} ${u}`
  if (/^%\s*of\s*gdp$/i.test(u)) return `${num}% GDP`
  if (/\bpercent(age)?\b|%/i.test(u) && !/\bindex\b/i.test(u)) return `${num}%`
  if (u.length <= 10) return `${num} ${u}`
  return num
}

const inferYearLookbackSteps = (categories: string[]): number => {
  for (let i = categories.length - 1; i >= 0; i -= 1) {
    const p = categories[i]?.trim() ?? ''
    if (/^\d{4}-Q[1-4]$/i.test(p)) return 4
    if (/^\d{4}-\d{2}$/.test(p)) return 12
    if (/^\d{4}-W\d{1,2}$/i.test(p)) return 52
    if (/^\d{4}$/.test(p)) return 1
    if (/^\d{4}-\d{2}-\d{2}$/.test(p)) {
      if (i > 0) {
        const prev = Date.parse(categories[i - 1] ?? '')
        const cur = Date.parse(p)
        if (Number.isFinite(prev) && Number.isFinite(cur)) {
          const diffDays = Math.abs(cur - prev) / 86_400_000
          if (diffDays >= 25 && diffDays <= 35) return 12
          if (diffDays >= 80 && diffDays <= 100) return 4
          if (diffDays >= 5 && diffDays <= 9) return 52
        }
      }
      return 252
    }
  }
  return 1
}

const computeMedian = (sorted: number[]): number => {
  const n = sorted.length
  if (n === 0) return 0
  const mid = Math.floor(n / 2)
  if (n % 2 === 1) return sorted[mid] ?? 0
  return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2
}

const computeRobustZScore = (
  chart: ChartPayload,
  series: ChartSeries,
  lastIdx: number,
  primaryCountOnChart: number,
): number | null => {
  // Prefer backend-computed z-score overlay series when chart is univariate
  if (primaryCountOnChart === 1) {
    const backendZ = chart.series.find(
      (s) => s.role === 'zscore' || (s.layer_id && s.layer_id.startsWith('zscore_')),
    )
    const zv = backendZ?.data[lastIdx]
    if (typeof zv === 'number' && Number.isFinite(zv)) {
      return zv
    }
  }

  const finiteVals: number[] = []
  for (let i = 0; i <= lastIdx; i += 1) {
    const v = series.data[i]
    if (typeof v === 'number' && Number.isFinite(v)) {
      finiteVals.push(v)
    }
  }
  if (finiteVals.length < 6) return null
  const windowVals = finiteVals.slice(-40)
  const latest = windowVals[windowVals.length - 1]
  if (latest === undefined) return null

  const sorted = [...windowVals].sort((a, b) => a - b)
  const med = computeMedian(sorted)
  const absDevs = windowVals.map((v) => Math.abs(v - med)).sort((a, b) => a - b)
  const mad = computeMedian(absDevs)
  const robustSigma = 1.4826 * mad
  // Strict §1.9 invariant: never divide by zero or fallback to std on flat windows
  if (robustSigma < 1e-9) return null
  return (latest - med) / robustSigma
}

const classifyRegime = (z: number | null): RegimeLevel => {
  if (z === null || !Number.isFinite(z)) return 'NORMAL'
  const absZ = Math.abs(z)
  if (absZ >= 2.25) return 'EXTREME'
  if (absZ >= 1.5) return 'ELEVATED'
  return 'NORMAL'
}

const buildSparkline = (
  data: Array<number | null>,
  width = 68,
  height = 22,
): { path: string; endX: number; endY: number } => {
  const finite: number[] = []
  for (const v of data) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      finite.push(v)
    }
  }
  const pts = finite.slice(-20)
  if (pts.length === 0) {
    return { path: '', endX: width - 3, endY: height / 2 }
  }
  if (pts.length === 1) {
    const y = height / 2
    return { path: `M 3 ${y} L ${width - 3} ${y}`, endX: width - 3, endY: y }
  }
  let min = Infinity
  let max = -Infinity
  for (const v of pts) {
    if (v < min) min = v
    if (v > max) max = v
  }
  const span = max - min
  const padX = 3
  const padY = 3.5
  const innerW = width - padX * 2
  const innerH = height - padY * 2

  const coords = pts.map((v, idx) => {
    const x = +(padX + (idx / (pts.length - 1)) * innerW).toFixed(1)
    const norm = span < 1e-9 ? 0.5 : (v - min) / span
    const y = +(padY + (1 - norm) * innerH).toFixed(1)
    return { x, y }
  })
  const d = coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ')
  const last = coords[coords.length - 1]!
  return { path: d, endX: last.x, endY: last.y }
}

const isRateOrDiffContext = (chart: ChartPayload): boolean => {
  const u = (chart.unit || '').trim()
  if (/^(%|pp|σ|bps)$/i.test(u) || /%|percent|pp|gdp/i.test(u)) return true
  return (
    chart.transform === 'yoy_pct' ||
    chart.transform === 'pop_diff' ||
    chart.transform === 'pop_pct' ||
    chart.transform === 'log_diff' ||
    chart.transform === 'rolling_zscore' ||
    chart.transform === 'expanding_zscore' ||
    chart.transform === 'robust_zscore' ||
    chart.transform === 'detrended_cycle' ||
    chart.transform === 'drawdown'
  )
}

const kpiCards = computed<KpiCardItem[]>(() => {
  const charts = props.report.charts ?? []
  if (charts.length === 0) return []

  interface Candidate {
    chart: ChartPayload
    chartIdx: number
    series: ChartSeries
    colorIdx: number
    primaryCount: number
  }

  const picked: Candidate[] = []
  const usedPairs = new Set<string>()

  // Pass 1: feature the headline series of each chart (prefer overlaid net-total line on stacked-bar charts,
  // or most-stretched indicator row on heatmap matrices)
  charts.forEach((chart, chartIdx) => {
    if (picked.length >= 4) return
    const primaries = chart.series.filter(isPrimarySeries)
    if (primaries.length === 0) return

    if (chart.chart_type === 'heatmap') {
      let bestRow: ChartSeries | undefined
      let bestAbsZ = -1
      for (const row of primaries) {
        for (const v of row.data) {
          if (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) > bestAbsZ) {
            bestAbsZ = Math.abs(v)
            bestRow = row
          }
        }
      }
      const chosen = bestRow ?? primaries[0]
      if (!chosen) return
      const sIdx = primaries.indexOf(chosen)
      const pairKey = `${chartIdx}:${sIdx}`
      usedPairs.add(pairKey)
      picked.push({
        chart,
        chartIdx,
        series: chosen,
        colorIdx: picked.length,
        primaryCount: primaries.length,
      })
      return
    }

    const hasStacked = primaries.some((s) => s.type === 'bar' && Boolean(s.stack_group))
    const headline =
      (hasStacked ? primaries.find((s) => s.type === 'line') : undefined) ?? primaries[0]
    if (!headline) return
    const sIdx = primaries.indexOf(headline)
    const pairKey = `${chartIdx}:${sIdx}`
    usedPairs.add(pairKey)
    picked.push({
      chart,
      chartIdx,
      series: headline,
      colorIdx: picked.length,
      primaryCount: primaries.length,
    })
  })

  // Pass 2: fill up to 4 KPI cards from remaining primary series on multi-series / heatmap charts
  if (picked.length < 4) {
    charts.forEach((chart, chartIdx) => {
      const primaries = chart.series.filter(isPrimarySeries)
      const orderedIndices = primaries.map((_, idx) => idx)
      if (chart.chart_type === 'heatmap') {
        orderedIndices.sort((a, b) => {
          const maxA = Math.max(
            0,
            ...(primaries[a]?.data ?? []).map((v) =>
              typeof v === 'number' && Number.isFinite(v) ? Math.abs(v) : 0,
            ),
          )
          const maxB = Math.max(
            0,
            ...(primaries[b]?.data ?? []).map((v) =>
              typeof v === 'number' && Number.isFinite(v) ? Math.abs(v) : 0,
            ),
          )
          return maxB - maxA
        })
      }
      for (const sIdx of orderedIndices) {
        if (picked.length >= 4) break
        const series = primaries[sIdx]
        if (!series) continue
        const pairKey = `${chartIdx}:${sIdx}`
        if (usedPairs.has(pairKey)) continue
        usedPairs.add(pairKey)
        picked.push({
          chart,
          chartIdx,
          series,
          colorIdx: picked.length,
          primaryCount: primaries.length,
        })
      }
    })
  }

  const items: KpiCardItem[] = []

  for (const cand of picked) {
    const { chart, chartIdx, series, colorIdx, primaryCount } = cand

    if (chart.chart_type === 'heatmap') {
      let bestColIdx = -1
      let bestZ = 0
      for (let i = 0; i < series.data.length; i += 1) {
        const v = series.data[i]
        if (typeof v === 'number' && Number.isFinite(v)) {
          if (bestColIdx === -1 || Math.abs(v) > Math.abs(bestZ)) {
            bestColIdx = i
            bestZ = v
          }
        }
      }
      if (bestColIdx === -1) continue

      const colLabel = chart.categories[bestColIdx] ?? 'Matrix'
      const rawCellLabel = series.cell_labels?.[bestColIdx]?.trim() ?? ''
      const parsedDetail = rawCellLabel.includes('|')
        ? rawCellLabel.split('|').slice(1).join('|').trim()
        : rawCellLabel
      const regime = classifyRegime(bestZ)
      const zFormatted = `${bestZ >= 0 ? '+' : ''}${bestZ.toFixed(2)}σ`
      const zBadge = `${bestZ >= 0 ? '+' : ''}${bestZ.toFixed(1)}σ`

      items.push({
        key: `${chart.id}-${chartIdx}-${series.name}`,
        chartIndex: chartIdx,
        figureLabel: `Fig. ${chartIdx + 1}`,
        label: series.name,
        subLabel: chart.title,
        latestFormatted: zFormatted,
        period: colLabel,
        deltaFormatted: parsedDetail || `Peak across ${chart.categories.length} regimes`,
        deltaTone: 'neutral',
        zScoreFormatted: zBadge,
        regime,
        sparkPath: '',
        sparkEndX: 0,
        sparkEndY: 0,
        accentColor: PALETTE[colorIdx % PALETTE.length] ?? '#1f5aa6',
      })
      continue
    }

    let lastIdx = -1
    let lastVal = 0
    for (let i = series.data.length - 1; i >= 0; i -= 1) {
      const v = series.data[i]
      if (typeof v === 'number' && Number.isFinite(v)) {
        lastIdx = i
        lastVal = v
        break
      }
    }
    if (lastIdx === -1) continue

    const period = chart.categories[lastIdx] ?? 'Latest'
    const isScatter =
      (chart.chart_type === 'scatter' || series.type === 'scatter') && Boolean(series.x_data?.length)
    const xLatest = isScatter ? series.x_data?.[lastIdx] : null

    const step1Y = inferYearLookbackSteps(chart.categories)
    let refVal: number | null = null
    let refLabel = 'vs 1Y'

    const idx1Y = lastIdx - step1Y
    if (idx1Y >= 0 && typeof series.data[idx1Y] === 'number' && Number.isFinite(series.data[idx1Y])) {
      refVal = series.data[idx1Y] ?? null
      refLabel = step1Y === 1 ? 'vs prior' : 'vs 1Y'
    } else {
      for (let j = lastIdx - 1; j >= 0; j -= 1) {
        const pv = series.data[j]
        if (typeof pv === 'number' && Number.isFinite(pv)) {
          refVal = pv
          refLabel = 'vs prior'
          break
        }
      }
    }

    let deltaFormatted = '—'
    let deltaTone: 'positive' | 'negative' | 'neutral' = 'neutral'

    if (isScatter && typeof xLatest === 'number' && Number.isFinite(xLatest)) {
      const xUnit = (chart.secondary_unit || '').trim()
      deltaFormatted = `X: ${formatReadingWithUnit(xLatest, xUnit)}`
      deltaTone = lastVal > 0 ? 'positive' : lastVal < 0 ? 'negative' : 'neutral'
    } else if (refVal !== null) {
      const rawDiff = lastVal - refVal
      if (Math.abs(rawDiff) < 1e-9) {
        deltaFormatted = `0.0 ${refLabel}`
        deltaTone = 'neutral'
      } else {
        const sign = rawDiff > 0 ? '+' : ''
        deltaTone = rawDiff > 0 ? 'positive' : 'negative'
        if ((chart.unit || '').trim() === 'σ') {
          deltaFormatted = `${sign}${rawDiff.toFixed(2)}σ ${refLabel}`
        } else if (isRateOrDiffContext(chart)) {
          deltaFormatted = `${sign}${rawDiff.toFixed(2)} pp ${refLabel}`
        } else if (refVal > 0 && lastVal > 0) {
          const pct = (rawDiff / refVal) * 100
          deltaFormatted = `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}% ${refLabel}`
        } else {
          deltaFormatted = `${sign}${formatCompactNumber(rawDiff)} ${refLabel}`
        }
      }
    }

    const z = computeRobustZScore(chart, series, lastIdx, primaryCount)
    const regime = classifyRegime(z)
    const zScoreFormatted =
      z !== null && Number.isFinite(z) ? `${z >= 0 ? '+' : ''}${z.toFixed(1)}σ` : null

    const genericName = /^(value|series|annual change|change)$/i.test(series.name.trim())
    const label = genericName ? chart.title : series.name
    const subLabel = primaryCount > 1 || genericName ? chart.title : chart.unit || chart.source
    const spark = buildSparkline(series.data)

    items.push({
      key: `${chart.id}-${chartIdx}-${series.name}`,
      chartIndex: chartIdx,
      figureLabel: `Fig. ${chartIdx + 1}`,
      label,
      subLabel,
      latestFormatted: formatReadingWithUnit(lastVal, chart.unit || ''),
      period,
      deltaFormatted,
      deltaTone,
      zScoreFormatted,
      regime,
      sparkPath: spark.path,
      sparkEndX: spark.endX,
      sparkEndY: spark.endY,
      accentColor: PALETTE[colorIdx % PALETTE.length] ?? '#1f5aa6',
    })
  }

  return items
})

const SKILL_DISPLAY_LABELS: Record<string, string> = {
  regime_zscore_heatmap: 'M1–10 · Z-Score Regime Matrix',
  competitiveness_bop_leak: 'M8 · REER-ULC & BoP Leak',
  cofog_fiscal_crowding: 'M9 · COFOG & Fiscal Crowding',
  demographics_solow_ceiling: 'M10 · Demographics & Solow Ceiling',
  terms_of_trade_rgdi: 'M1 · Terms of Trade & RGDI',
  yield_curve_spread: 'M6 · Yield Curve Spread',
  taylor_rule_gap: 'M6 · Taylor Rule Stance',
  cointegration_ecm: 'Engle-Granger / ECM',
  rolling_beta_hac: 'Rolling HAC Beta',
  debt_sustainability_r_g: 'M4 · Debt Snowball (r − g)',
  sectoral_balances_godley: 'M4 · Godley Sectoral Balances',
  credit_impulse: 'M5 · Biggs Credit Impulse',
  phillips_okun_regime: 'Phillips / Okun Phase Loop',
}

const formatSkillLabel = (s: SkillExecutionSummary): string =>
  SKILL_DISPLAY_LABELS[s.skill_id] ?? s.skill_id.replace(/_/g, ' ')

const executedSkills = computed<SkillExecutionSummary[]>(() =>
  (props.report.used_skills ?? []).filter((s) => s.status === 'executed'),
)

const formatStationarityBadge = (verdict: string): string => {
  const v = verdict.toLowerCase()
  if (v.includes('i2')) return 'I(2)'
  if (v.includes('i1') || v.includes('difference_stationary')) return 'I(1) Diff-Stationary'
  if (v.includes('trend_stationary')) return 'Trend-Stationary'
  if (v.includes('stationary')) return 'I(0) Stationary'
  return verdict.replace(/_/g, ' ')
}

const diagnosticPills = computed(() => {
  const list = props.report.diagnostics_summary ?? []
  return list.slice(0, 4).map((d: SeriesDiagnosticSummary) => ({
    key: `${d.filename}-${d.series_name}`,
    name: d.series_name || d.filename.replace(/\.csv$/i, ''),
    verdict: formatStationarityBadge(d.stationarity_verdict),
    breaks: d.break_periods ?? [],
  }))
})

const regimeBadgeClass = (regime: RegimeLevel): string => {
  if (regime === 'EXTREME') {
    return 'bg-[#fff5f3] border-[#e8b4a8] text-[#9e331c]'
  }
  if (regime === 'ELEVATED') {
    return 'bg-[#fdf8ef] border-[#ebd2a4] text-[#945412]'
  }
  return 'bg-[#f2faf7] border-[#b7dfd4] text-[#156551]'
}

const regimeDotClass = (regime: RegimeLevel): string => {
  if (regime === 'EXTREME') return 'bg-chart-vermilion'
  if (regime === 'ELEVATED') return 'bg-chart-amber'
  return 'bg-chart-emerald'
}
</script>

<template>
  <section
    v-if="kpiCards.length > 0 || executedSkills.length > 0 || diagnosticPills.length > 0"
    aria-label="Key macroeconomic indicators and regime telemetry"
    class="border-b border-border-gray bg-warm-white/80 px-[clamp(16px,2.5vw,36px)] py-3 flex flex-col gap-2.5"
  >
    <!-- Deterministic KPI & Z-Score Traffic-Light Strip -->
    <div
      v-if="kpiCards.length > 0"
      :class="[
        'grid gap-2.5 grid-cols-1 @xl:grid-cols-2',
        kpiCards.length >= 4
          ? '@5xl:grid-cols-4'
          : kpiCards.length === 3
            ? '@4xl:grid-cols-3'
            : '@4xl:grid-cols-2',
      ]"
    >
      <button
        v-for="card in kpiCards"
        :key="card.key"
        type="button"
        @click="emit('focus-chart', card.chartIndex)"
        class="group text-left rounded-xl bg-white border border-border-gray hover:border-smoke px-3.5 py-2.5 flex flex-col justify-between gap-1.5 transition cursor-pointer shadow-2xs focus-visible:outline-2 focus-visible:outline-charcoal"
      >
        <!-- Top row: Series label + Traffic-Light Regime Badge -->
        <div class="flex items-center justify-between gap-2 min-w-0">
          <div class="flex items-center gap-1.5 min-w-0">
            <span
              class="shrink-0 font-mono text-[10px] px-1.5 py-0.5 rounded bg-sand border border-border-gray text-stone-gray group-hover:text-black transition"
            >
              {{ card.figureLabel }}
            </span>
            <span
              class="text-[12px] font-medium text-graphite truncate"
              :title="`${card.label} — ${card.subLabel}`"
            >
              {{ card.label }}
            </span>
          </div>

          <span
            :class="[
              'shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border font-mono text-[10px] font-semibold tracking-[0.03em]',
              regimeBadgeClass(card.regime),
            ]"
            :title="
              card.zScoreFormatted
                ? `Trailing robust Z-score: ${card.zScoreFormatted} (${card.regime})`
                : `Regime status: ${card.regime}`
            "
          >
            <span
              aria-hidden="true"
              :class="['inline-block w-1.5 h-1.5 rounded-full', regimeDotClass(card.regime)]"
            ></span>
            <span>{{ card.regime }}</span>
            <span v-if="card.zScoreFormatted" class="opacity-85">{{ card.zScoreFormatted }}</span>
          </span>
        </div>

        <!-- Bottom row: Latest value + period + delta + SVG sparkline -->
        <div class="flex items-end justify-between gap-2 pt-0.5">
          <div class="flex flex-col gap-0.5 min-w-0">
            <div class="flex items-baseline gap-2 flex-wrap">
              <span class="font-mono text-[19px] font-semibold leading-none text-black tracking-tight">
                {{ card.latestFormatted }}
              </span>
              <span class="font-mono text-[11px] text-stone-gray">
                {{ card.period }}
              </span>
            </div>
            <span
              :class="[
                'font-mono text-[11px] truncate',
                card.deltaTone === 'positive'
                  ? 'text-chart-emerald'
                  : card.deltaTone === 'negative'
                    ? 'text-chart-vermilion'
                    : 'text-stone-gray',
              ]"
            >
              <template v-if="card.deltaTone === 'positive'">▲ </template>
              <template v-else-if="card.deltaTone === 'negative'">▼ </template>
              {{ card.deltaFormatted }}
            </span>
          </div>

          <svg
            v-if="card.sparkPath"
            width="68"
            height="22"
            viewBox="0 0 68 22"
            aria-hidden="true"
            class="shrink-0 overflow-visible"
          >
            <path
              :d="card.sparkPath"
              fill="none"
              :stroke="card.accentColor"
              stroke-width="1.65"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
            <circle
              :cx="card.sparkEndX"
              :cy="card.sparkEndY"
              r="2.4"
              :fill="card.accentColor"
            />
          </svg>
        </div>
      </button>
    </div>

    <!-- Active Econometric Skills & Stationarity Telemetry Sub-Strip -->
    <div
      v-if="executedSkills.length > 0 || diagnosticPills.length > 0"
      class="flex flex-wrap items-center gap-1.5 text-[11px]"
    >
      <template v-if="executedSkills.length > 0">
        <span class="text-[10px] uppercase tracking-[0.08em] text-stone-gray font-semibold mr-0.5">
          Modules
        </span>
        <span
          v-for="sk in executedSkills"
          :key="sk.skill_id"
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-silver font-mono text-[11px] text-black"
        >
          <span aria-hidden="true" class="inline-block w-1.5 h-1.5 rounded-full bg-chart-cobalt"></span>
          {{ formatSkillLabel(sk) }}
        </span>
      </template>

      <template v-if="diagnosticPills.length > 0">
        <span
          v-if="executedSkills.length > 0"
          aria-hidden="true"
          class="text-silver mx-0.5"
        >
          |
        </span>
        <span class="text-[10px] uppercase tracking-[0.08em] text-stone-gray font-semibold mr-0.5">
          Diagnostics
        </span>
        <span
          v-for="diag in diagnosticPills"
          :key="diag.key"
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sand border border-border-gray font-mono text-[11px] text-graphite"
        >
          <span class="truncate max-w-[140px]">{{ diag.name }}:</span>
          <span class="font-medium text-charcoal">{{ diag.verdict }}</span>
          <span
            v-if="diag.breaks.length > 0"
            class="text-chart-vermilion"
            :title="`Structural breaks: ${diag.breaks.join(', ')}`"
          >
            · {{ diag.breaks.length }} {{ diag.breaks.length === 1 ? 'break' : 'breaks' }}
          </span>
        </span>
      </template>
    </div>
  </section>
</template>
