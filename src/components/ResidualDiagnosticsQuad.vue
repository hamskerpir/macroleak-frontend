<script setup lang="ts">
import { computed } from 'vue'
import AppBadge from '@/components/AppBadge.vue'
import LabChartCard from '@/components/LabChartCard.vue'
import AppCard from '@/components/ui/AppCard.vue'
import type { ResidualDiagnosticsSummary } from '@/api/modelsLab'
import type { ChartPayload, DatasetInfo } from '@/api/reports'
import { formatPValue, resolvePValueHeatmapClass } from '@/utils/diagnosticsFormat'

const props = withDefaults(
  defineProps<{
    residualCharts: ChartPayload[]
    residualSummary: ResidualDiagnosticsSummary | null
    reportId?: string
    reportTitle?: string
    country?: string
    datasets?: DatasetInfo[]
    fallbackPythonSnippet?: string
  }>(),
  {
    reportId: 'residuals_quad',
    reportTitle: '4-Panel Residual Diagnostics Quad',
    datasets: () => [],
    fallbackPythonSnippet: '',
  },
)

const DEFAULT_PANEL_TITLES = [
  'PANEL 01 · Standardized Residuals (±2.5σ)',
  'PANEL 02 · Sample ACF / PACF (±1.96/√T)',
  'PANEL 03 · Normal Q-Q Quantile Plot',
  'PANEL 04 · Recursive CUSUM / CUSUMSQ (5% Bounds)',
] as const

const isWhiteNoisePass = computed<boolean>(() => {
  const s = props.residualSummary
  if (!s) return true
  if (typeof s.is_white_noise === 'boolean') return s.is_white_noise
  const lbOk = s.ljung_box_pvalue == null || s.ljung_box_pvalue >= 0.05
  const archOk = s.arch_lm_pvalue == null || s.arch_lm_pvalue >= 0.05
  const cusumsqOk = s.cusumsq_pvalue == null || s.cusumsq_pvalue >= 0.05
  return lbOk && archOk && cusumsqOk
})

const resolvedOutlierCount = computed<number>(() => {
  const s = props.residualSummary
  if (!s) return 0
  if (typeof s.outlier_count === 'number' && Number.isFinite(s.outlier_count)) {
    return s.outlier_count
  }
  return s.outlier_periods?.length ?? 0
})

const outlierPeriodsTooltip = computed<string>(() => {
  const periods = props.residualSummary?.outlier_periods ?? []
  if (periods.length === 0) return 'Standardized residual |z_t| > 2.5σ outlier count'
  return `|z_t| > 2.5σ outlier periods: ${periods.join(', ')}`
})

const panelTagForIndex = (idx: number): string => {
  return DEFAULT_PANEL_TITLES[idx] ?? `PANEL ${String(idx + 1).padStart(2, '0')}`
}
</script>

<template>
  <section aria-label="4-panel residual diagnostics quad" class="flex flex-col gap-3">
    <!-- Top Residual Telemetry Strip -->
    <AppCard ticks="top" class="px-3.5 py-2.5 flex flex-col gap-2">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <span
            class="font-mono text-[10.5px] font-semibold uppercase tracking-[0.07em] text-ink-secondary"
          >
            Residual Specification Battery
          </span>
          <AppBadge v-if="residualSummary" :tone="isWhiteNoisePass ? 'positive' : 'warning'">
            {{ isWhiteNoisePass ? 'WHITE NOISE ✓' : 'DIAGNOSTIC ALERT ⚠' }}
          </AppBadge>
        </div>

        <div v-if="residualSummary" class="flex flex-wrap items-center gap-1.5 tabular-nums">
          <AppBadge
            :tone="resolvedOutlierCount > 0 ? 'warning' : 'neutral'"
            :title="outlierPeriodsTooltip"
          >
            Outliers (&gt;2.5σ): {{ resolvedOutlierCount }}
          </AppBadge>
        </div>
      </div>

      <!-- Residual Battery P-Value Heatmap Matrix -->
      <div v-if="residualSummary" class="overflow-x-auto">
        <table class="ml-table font-mono text-[11px] tabular-nums">
          <thead>
            <tr>
              <th
                class="text-right"
                title="Ljung-Box H₀: zero residual autocorrelation up to lag m"
              >
                Ljung-Box p
              </th>
              <th
                class="text-right"
                title="Engle ARCH-LM H₀: homoskedastic conditional innovation variance"
              >
                ARCH-LM p
              </th>
              <th
                class="text-right"
                title="Jarque-Bera H₀: Gaussian skewness (S=0) & kurtosis (K=3)"
              >
                Jarque-Bera p
              </th>
              <th
                class="text-right"
                title="Brown-Durbin-Evans CUSUMSQ H₀: recursive variance stability within 5% bounds"
              >
                CUSUMSQ p
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td
                :class="[
                  'text-right',
                  resolvePValueHeatmapClass(residualSummary.ljung_box_pvalue, 'misspecification'),
                ]"
              >
                {{ formatPValue(residualSummary.ljung_box_pvalue) }}
              </td>
              <td
                :class="[
                  'text-right',
                  resolvePValueHeatmapClass(residualSummary.arch_lm_pvalue, 'misspecification'),
                ]"
              >
                {{ formatPValue(residualSummary.arch_lm_pvalue) }}
              </td>
              <td
                :class="[
                  'text-right',
                  resolvePValueHeatmapClass(residualSummary.jarque_bera_pvalue, 'misspecification'),
                ]"
              >
                {{ formatPValue(residualSummary.jarque_bera_pvalue) }}
              </td>
              <td
                :class="[
                  'text-right',
                  resolvePValueHeatmapClass(residualSummary.cusumsq_pvalue, 'misspecification'),
                ]"
              >
                {{ formatPValue(residualSummary.cusumsq_pvalue) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div
        v-if="residualSummary?.outlier_periods && residualSummary.outlier_periods.length > 0"
        class="font-mono text-[10.5px] text-ink-muted tabular-nums"
      >
        <span class="text-ink-secondary font-semibold">Outlier periods (|ε̂_t| &gt; 2.5σ):</span>
        {{ residualSummary.outlier_periods.join(', ') }}
      </div>

      <ul
        v-if="residualSummary?.notes && residualSummary.notes.length > 0"
        class="m-0 pl-4 flex flex-col gap-0.5 text-[11.5px] text-ink-secondary list-disc"
      >
        <li v-for="(note, nIdx) in residualSummary.notes" :key="`res-note-${nIdx}`">
          {{ note }}
        </li>
      </ul>
    </AppCard>

    <!-- 2×2 Residual Diagnostics Quad Grid -->
    <div
      v-if="residualCharts.length > 0"
      class="grid grid-cols-1 lg:grid-cols-2 gap-3"
    >
      <LabChartCard
        v-for="(ch, idx) in residualCharts"
        :key="ch.id || `res-quad-${idx}`"
        :chart="ch"
        :figure-index="panelTagForIndex(idx)"
        :report-id="reportId"
        :report-title="reportTitle"
        :country="country"
        :datasets="datasets"
        :fallback-python-snippet="fallbackPythonSnippet"
        compact
      />
    </div>

    <AppCard
      v-else
      ticks="none"
      class="px-4 py-6 text-center font-mono text-[11.5px] text-ink-muted"
    >
      No 4-panel residual diagnostic charts returned for this specification.
    </AppCard>
  </section>
</template>
