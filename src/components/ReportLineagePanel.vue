<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppBadge, { type AppBadgeTone } from '@/components/AppBadge.vue'
import AppButton from '@/components/AppButton.vue'
import QueryArgsTable from '@/components/QueryArgsTable.vue'
import AppCard from '@/components/ui/AppCard.vue'
import type {
  DatasetInfo,
  ReportDetail,
  SeriesDiagnosticSummary,
  SkillExecutionSummary,
} from '@/api/reports'

const props = defineProps<{
  report: ReportDetail
  downloadingDataset?: string | null
}>()

const emit = defineEmits<{
  (e: 'download-csv', filename: string): void
}>()

const notesExpanded = ref(false)
const datasetsExpanded = ref(false)
const skillsExpanded = ref(false)
const diagnosticsExpanded = ref(false)

watch(
  () => props.report.id,
  () => {
    notesExpanded.value = false
    datasetsExpanded.value = false
    skillsExpanded.value = false
    diagnosticsExpanded.value = false
  },
)

const hasNotes = computed<boolean>(() => Boolean(props.report.analysis?.length))
const notesCount = computed<number>(() => props.report.analysis?.length ?? 0)

const normalizedDatasets = computed<DatasetInfo[]>(() => {
  const r = props.report
  if (r.datasets && r.datasets.length > 0) return r.datasets
  if (!r.dataset && (!r.args || r.args.length === 0)) return []
  return [
    {
      filename: '',
      dataset: r.dataset,
      title: r.dataset,
      source: r.source,
      source_url: '',
      unit: r.unit,
      csv_url: '',
      row_count: 0,
      args: r.args ?? [],
    },
  ]
})

const datasetOriginCounts = computed(() => {
  const list = normalizedDatasets.value
  const derived = list.filter((d) => d.origin === 'derived_skill').length
  return {
    total: list.length,
    source: list.length - derived,
    derived,
  }
})

const usedSkills = computed<SkillExecutionSummary[]>(() => props.report.used_skills ?? [])
const diagnosticsSummary = computed<SeriesDiagnosticSummary[]>(
  () => props.report.diagnostics_summary ?? [],
)

const totalSkillDurationMs = computed<number | null>(() => {
  const durations = usedSkills.value
    .map((s) => s.duration_ms)
    .filter((d): d is number => typeof d === 'number' && Number.isFinite(d))
  if (durations.length === 0) return null
  return durations.reduce((sum, v) => sum + v, 0)
})

const formattedTimestamp = computed<string>(() => {
  const raw = props.report.created_at
  if (raw) {
    const parsed = new Date(raw)
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    }
    return raw
  }
  return props.report.date || '—'
})

interface CitationEntry {
  source: string
  url: string
}

const citations = computed<CitationEntry[]>(() => {
  const map = new Map<string, CitationEntry>()
  for (const ds of normalizedDatasets.value) {
    const name = (ds.source || '').trim()
    if (!name) continue
    const existing = map.get(name)
    if (!existing) {
      map.set(name, { source: name, url: ds.source_url || '' })
    } else if (!existing.url && ds.source_url) {
      existing.url = ds.source_url
    }
  }
  if (map.size === 0 && props.report.source?.trim()) {
    map.set(props.report.source.trim(), { source: props.report.source.trim(), url: '' })
  }
  return Array.from(map.values())
})

const datasetDownloadKey = (ds: DatasetInfo): string => ds.filename || ds.dataset

const isDownloading = (ds: DatasetInfo): boolean => {
  const key = datasetDownloadKey(ds)
  return Boolean(key && props.downloadingDataset === key)
}

const datasetOriginLabel = (ds: DatasetInfo): string => {
  if (ds.origin === 'derived_skill') {
    return ds.derived_from_skill_id ? `Derived (${ds.derived_from_skill_id})` : 'Derived'
  }
  return 'Source'
}

interface MetricRow {
  label: string
  value: string
}

interface ParsedSkillCard {
  skill: SkillExecutionSummary
  displayName: string
  metrics: MetricRow[]
  findings: string[]
  warnings: string[]
}

const formatMetricValue = (val: unknown): string => {
  if (val === null || val === undefined) return '—'
  if (typeof val === 'boolean') return val ? 'true' : 'false'
  if (typeof val === 'number') {
    return Number.isInteger(val) ? String(val) : Number(val.toFixed(4)).toString()
  }
  if (typeof val === 'string') return val.trim()
  if (Array.isArray(val)) return val.map((item) => formatMetricValue(item)).join(', ')
  return JSON.stringify(val)
}

const humanizeKey = (raw: string): string =>
  raw
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const WARNING_PATTERN =
  /\b(warn(?:ing)?|skip(?:ped)?|fail(?:ed|ure)?|missing|fallback|insufficient|non-stationary|error|unavailable|omitted)\b/i

const parseSkillReason = (
  reason?: string | null,
): { metrics: MetricRow[]; findings: string[]; warnings: string[] } => {
  const metrics: MetricRow[] = []
  const findings: string[] = []
  const warnings: string[] = []

  if (!reason || !reason.trim()) {
    return { metrics, findings, warnings }
  }

  const rawFragments = reason
    .split(/\r?\n|(?:\s*[;|]\s+)/)
    .map((frag) => frag.replace(/^[-•*]\s*/, '').trim())
    .filter(Boolean)

  for (const frag of rawFragments) {
    const kvTokens = frag.split(/,\s+/).filter(Boolean)
    if (
      kvTokens.length > 0 &&
      kvTokens.every((tok) => /^[A-Za-z0-9_.\- /]{1,36}=[^=]{1,64}$/.test(tok))
    ) {
      for (const tok of kvTokens) {
        const eqIdx = tok.indexOf('=')
        const k = tok.slice(0, eqIdx).trim()
        const v = tok.slice(eqIdx + 1).trim()
        if (k && v) {
          metrics.push({ label: humanizeKey(k), value: v })
        }
      }
      continue
    }

    const colonMatch = /^([A-Za-z0-9_.\- ()/]{2,36}):\s+(.{1,48})$/.exec(frag)
    if (
      colonMatch &&
      !/[.?!]$/.test(colonMatch[2]!) &&
      colonMatch[2]!.split(/\s+/).length <= 6
    ) {
      metrics.push({
        label: humanizeKey(colonMatch[1]!),
        value: colonMatch[2]!.trim(),
      })
      continue
    }

    if (WARNING_PATTERN.test(frag)) {
      warnings.push(frag)
    } else {
      findings.push(frag)
    }
  }

  return { metrics, findings, warnings }
}

const parsedSkills = computed<ParsedSkillCard[]>(() =>
  usedSkills.value.map((skill) => {
    const metrics: MetricRow[] = []
    const seenKeys = new Set<string>()

    const pushMetric = (label: string, value: string) => {
      const normalizedKey = label.toLowerCase()
      if (!label || !value || seenKeys.has(normalizedKey)) return
      seenKeys.add(normalizedKey)
      metrics.push({ label, value })
    }

    if (skill.params) {
      for (const [k, v] of Object.entries(skill.params)) {
        pushMetric(humanizeKey(k), formatMetricValue(v))
      }
    }

    if (skill.inputs) {
      for (const [k, v] of Object.entries(skill.inputs)) {
        pushMetric(`input: ${humanizeKey(k)}`, formatMetricValue(v))
      }
    }

    const parsedReason = parseSkillReason(skill.reason)
    for (const m of parsedReason.metrics) {
      pushMetric(m.label, m.value)
    }

    return {
      skill,
      displayName: humanizeKey(skill.skill_id),
      metrics,
      findings: parsedReason.findings,
      warnings: parsedReason.warnings,
    }
  }),
)

const skillStatusTone = (status: SkillExecutionSummary['status']): AppBadgeTone => {
  if (status === 'executed') return 'positive'
  if (status === 'failed') return 'negative'
  return 'neutral'
}
</script>

<template>
  <AppCard ticks="top" class="px-4 py-1 flex flex-col select-text" style="user-select: text">
    <!-- Collapsible Notes Section -->
    <section
      v-if="hasNotes"
      aria-label="Report notes"
      class="border-b border-hairline"
    >
      <button
        type="button"
        :aria-expanded="notesExpanded"
        @click="notesExpanded = !notesExpanded"
        class="w-full py-2.5 flex items-center justify-between gap-2 bg-transparent border-none text-left cursor-pointer group"
      >
        <span class="inline-flex items-center gap-2">
          <span aria-hidden="true" class="font-mono text-[11px] text-accent-text">
            {{ notesExpanded ? '▾' : '▸' }}
          </span>
          <span
            class="font-mono text-[11px] uppercase tracking-[0.06em] font-semibold text-ink-secondary group-hover:text-ink-primary transition"
          >
            Notes ({{ notesCount }})
          </span>
        </span>
      </button>

      <div
        v-if="notesExpanded"
        class="pb-3.5 pl-4 flex flex-col gap-3 select-text"
        style="user-select: text"
      >
        <div
          v-if="report.analysis && report.analysis.length"
          class="flex flex-col gap-2 text-[13px] leading-[1.6] text-ink-secondary"
        >
          <p
            v-for="(p, i) in report.analysis"
            :key="`${report.id}-note-analysis-${i}`"
            class="m-0 text-pretty"
          >
            {{ p }}
          </p>
        </div>
      </div>
    </section>

    <!-- Collapsible Datasets Section -->
    <section
      v-if="normalizedDatasets.length > 0"
      aria-label="Report datasets"
      class="border-b border-hairline"
    >
      <button
        type="button"
        :aria-expanded="datasetsExpanded"
        @click="datasetsExpanded = !datasetsExpanded"
        class="w-full py-2.5 flex items-center justify-between gap-2 bg-transparent border-none text-left cursor-pointer group"
      >
        <span class="inline-flex items-center gap-2">
          <span aria-hidden="true" class="font-mono text-[11px] text-accent-text">
            {{ datasetsExpanded ? '▾' : '▸' }}
          </span>
          <span
            class="font-mono text-[11px] uppercase tracking-[0.06em] font-semibold text-ink-secondary group-hover:text-ink-primary transition"
          >
            Datasets ({{ normalizedDatasets.length }})
          </span>
          <span
            v-if="datasetOriginCounts.derived > 0"
            class="font-mono text-[10.5px] text-ink-muted"
          >
            {{ datasetOriginCounts.source }} source, {{ datasetOriginCounts.derived }} derived
          </span>
        </span>
      </button>

      <div
        v-if="datasetsExpanded"
        class="pb-3.5 pl-4 flex flex-col divide-y divide-hairline select-text"
        style="user-select: text"
      >
        <article
          v-for="(ds, idx) in normalizedDatasets"
          :key="`${report.id}-ds-${ds.filename || ds.dataset || idx}`"
          class="py-3 first:pt-0.5 flex flex-col gap-2"
        >
          <div class="flex flex-wrap items-start justify-between gap-2.5">
            <div class="flex flex-col gap-1 min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-1.5">
                <h4 class="m-0 font-sans text-[13.5px] font-semibold leading-snug text-ink-primary">
                  {{ ds.title || ds.dataset || ds.filename }}
                </h4>
                <AppBadge v-if="ds.dataset" tone="neutral">
                  {{ ds.dataset }}
                </AppBadge>
                <AppBadge :tone="ds.origin === 'derived_skill' ? 'info' : 'neutral'">
                  {{ datasetOriginLabel(ds) }}
                </AppBadge>
              </div>

              <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-muted">
                <a
                  v-if="ds.source_url"
                  :href="ds.source_url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-ink-secondary underline decoration-accent underline-offset-3 hover:text-ink-primary transition"
                >
                  {{ ds.source }} <span aria-hidden="true">↗</span>
                </a>
                <span v-else-if="ds.source">{{ ds.source }}</span>

                <AppBadge v-if="ds.unit" tone="positive">
                  {{ ds.unit }}
                </AppBadge>
                <span v-if="ds.frequency" class="font-mono text-[11px]">
                  {{ ds.frequency }}
                </span>
                <span v-if="ds.period_coverage" class="font-mono text-[11px]">
                  {{ ds.period_coverage }}
                </span>
                <span v-if="ds.row_count > 0" class="font-mono text-[11px]">
                  {{ ds.row_count.toLocaleString() }} rows
                </span>
              </div>

              <div
                v-if="ds.parent_datasets && ds.parent_datasets.length > 0"
                class="font-mono text-[11px] text-ink-muted"
              >
                <span class="text-ink-secondary">Parents:</span>
                {{ ds.parent_datasets.join(', ') }}
              </div>
            </div>

            <div class="flex items-center gap-1.5 shrink-0">
              <AppButton
                v-if="ds.filename || ds.csv_url"
                variant="secondary"
                :disabled="isDownloading(ds)"
                class="!px-2.5 !py-1 !text-[11px] font-mono"
                @click="emit('download-csv', datasetDownloadKey(ds))"
              >
                {{ isDownloading(ds) ? 'Downloading…' : 'Download CSV' }}
              </AppButton>
            </div>
          </div>

          <QueryArgsTable
            v-if="ds.args && ds.args.length > 0"
            :args="ds.args"
            title="Query args"
          />
        </article>
      </div>
    </section>

    <!-- Methodology & Lineage -->
    <section
      aria-label="Methodology and lineage"
      class="py-3 border-b border-hairline flex flex-col gap-2.5 select-text"
      style="user-select: text"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="m-0 font-mono text-[11px] uppercase tracking-[0.06em] font-semibold text-ink-secondary">
          Methodology &amp; Lineage
        </h3>
        <span class="font-mono text-[11px] text-ink-muted tabular-nums">
          {{ formattedTimestamp }}
          <span v-if="totalSkillDurationMs !== null" class="ml-2">{{ totalSkillDurationMs }} ms</span>
        </span>
      </div>

      <dl class="m-0 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-[12px]">
        <div class="flex flex-col gap-0.5 min-w-0">
          <dt class="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-muted">
            Report ID
          </dt>
          <dd class="m-0 font-mono text-[11px] text-ink-primary break-all">
            {{ report.id }}
          </dd>
        </div>

        <div v-if="report.prompt || report.kicker" class="flex flex-col gap-0.5 min-w-0">
          <dt class="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-muted">
            Context
          </dt>
          <dd class="m-0 text-[12px] text-ink-secondary leading-snug">
            {{ report.prompt || report.kicker }}
          </dd>
        </div>

        <div v-if="citations.length > 0" class="flex flex-col gap-1 min-w-0 sm:col-span-2">
          <dt class="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-muted">
            Sources
          </dt>
          <dd class="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
            <template v-for="(cit, cIdx) in citations" :key="`${cit.source}-${cIdx}`">
              <a
                v-if="cit.url"
                :href="cit.url"
                target="_blank"
                rel="noopener noreferrer"
                class="text-ink-primary underline decoration-accent underline-offset-3 hover:text-accent-text transition"
              >
                {{ cit.source }} ↗
              </a>
              <span v-else class="text-ink-secondary">
                {{ cit.source }}
              </span>
            </template>
          </dd>
        </div>
      </dl>

      <div
        v-if="report.about && report.about.length > 0"
        class="flex flex-col gap-1.5 text-[12.5px] leading-relaxed text-ink-secondary pt-1"
      >
        <p
          v-for="(note, nIdx) in report.about"
          :key="`lineage-about-${nIdx}`"
          class="m-0 text-pretty"
        >
          {{ note }}
        </p>
      </div>
    </section>

    <!-- Collapsible Analytical Skills -->
    <section
      v-if="parsedSkills.length > 0"
      aria-label="Analytical skills"
      :class="['select-text', diagnosticsSummary.length > 0 ? 'border-b border-hairline' : '']"
      style="user-select: text"
    >
      <button
        type="button"
        :aria-expanded="skillsExpanded"
        @click="skillsExpanded = !skillsExpanded"
        class="w-full py-2.5 flex items-center justify-between gap-2 bg-transparent border-none text-left cursor-pointer group"
      >
        <span class="inline-flex items-center gap-2">
          <span aria-hidden="true" class="font-mono text-[11px] text-accent-text">
            {{ skillsExpanded ? '▾' : '▸' }}
          </span>
          <span
            class="font-mono text-[11px] uppercase tracking-[0.06em] font-semibold text-ink-secondary group-hover:text-ink-primary transition"
          >
            Analytical Skills ({{ parsedSkills.length }})
          </span>
          <span class="font-mono text-[10.5px] text-ink-muted">
            {{ parsedSkills.filter((p) => p.skill.status === 'executed').length }} executed
          </span>
        </span>
      </button>

      <div
        v-if="skillsExpanded"
        class="pb-3.5 pl-4 flex flex-col divide-y divide-hairline select-text"
        style="user-select: text"
      >
        <article
          v-for="(card, sIdx) in parsedSkills"
          :key="`${card.skill.skill_id}-${sIdx}`"
          class="py-3 first:pt-0.5 flex flex-col gap-2"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-baseline gap-2 min-w-0">
              <span class="font-mono text-[12px] font-semibold text-ink-primary">
                {{ card.skill.skill_id }}
              </span>
              <span v-if="card.skill.version" class="font-mono text-[10.5px] text-ink-muted">
                v{{ card.skill.version }}
              </span>
            </div>

            <div class="flex items-center gap-2 shrink-0">
              <span
                v-if="typeof card.skill.duration_ms === 'number'"
                class="font-mono text-[10.5px] text-ink-muted"
              >
                {{ card.skill.duration_ms }} ms
              </span>
              <AppBadge :tone="skillStatusTone(card.skill.status)" class="uppercase">
                {{ card.skill.status }}
              </AppBadge>
            </div>
          </div>

          <!-- Statistical Matrix Grid Table (T-03) -->
          <div v-if="card.metrics.length > 0" class="overflow-x-auto">
            <table class="ml-table">
              <thead>
                <tr>
                  <th class="w-[42%]">Metric</th>
                  <th>Value</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(m, mIdx) in card.metrics"
                  :key="`${card.skill.skill_id}-m-${mIdx}`"
                >
                  <td class="text-ink-secondary align-top">{{ m.label }}</td>
                  <td class="font-mono text-[11.5px] text-ink-primary break-words align-top">
                    {{ m.value }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <ul
            v-if="card.warnings.length > 0"
            class="m-0 pl-4 flex flex-col gap-1 text-[12px] leading-snug text-negative list-disc"
          >
            <li v-for="(warn, wIdx) in card.warnings" :key="`${card.skill.skill_id}-w-${wIdx}`">
              {{ warn }}
            </li>
          </ul>

          <ul
            v-if="card.findings.length > 0"
            class="m-0 pl-4 flex flex-col gap-1 text-[12px] leading-snug text-ink-secondary list-disc"
          >
            <li v-for="(note, fIdx) in card.findings" :key="`${card.skill.skill_id}-f-${fIdx}`">
              {{ note }}
            </li>
          </ul>

          <div
            v-if="card.skill.produced_datasets && card.skill.produced_datasets.length > 0"
            class="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-hairline"
          >
            <span class="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-muted font-semibold">
              Produced:
            </span>
            <AppBadge
              v-for="prod in card.skill.produced_datasets"
              :key="prod"
              tone="neutral"
            >
              {{ prod }}
            </AppBadge>
          </div>
        </article>
      </div>
    </section>

    <!-- Collapsible Series Diagnostics -->
    <section
      v-if="diagnosticsSummary.length > 0"
      aria-label="Series diagnostics"
      class="select-text"
      style="user-select: text"
    >
      <button
        type="button"
        :aria-expanded="diagnosticsExpanded"
        @click="diagnosticsExpanded = !diagnosticsExpanded"
        class="w-full py-2.5 flex items-center justify-between gap-2 bg-transparent border-none text-left cursor-pointer group"
      >
        <span class="inline-flex items-center gap-2">
          <span aria-hidden="true" class="font-mono text-[11px] text-accent-text">
            {{ diagnosticsExpanded ? '▾' : '▸' }}
          </span>
          <span
            class="font-mono text-[11px] uppercase tracking-[0.06em] font-semibold text-ink-secondary group-hover:text-ink-primary transition"
          >
            Series Diagnostics ({{ diagnosticsSummary.length }})
          </span>
        </span>
      </button>

      <div
        v-if="diagnosticsExpanded"
        class="pb-3.5 pl-4 overflow-x-auto select-text"
        style="user-select: text"
      >
        <table class="ml-table">
          <thead>
            <tr>
              <th>Series</th>
              <th>Stationarity</th>
              <th>Nature</th>
              <th>Breaks / Seasonality</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(diag, dIdx) in diagnosticsSummary"
              :key="`${diag.filename}-${diag.series_name}-${dIdx}`"
            >
              <td class="align-top">
                <div class="font-medium text-ink-primary leading-snug">{{ diag.series_name }}</div>
                <div class="font-mono text-[10.5px] text-ink-muted">{{ diag.filename }}</div>
              </td>
              <td class="font-mono text-[11px] text-ink-secondary align-top whitespace-nowrap">
                {{ diag.stationarity_verdict }}
              </td>
              <td class="font-mono text-[11px] text-ink-muted align-top whitespace-nowrap">
                {{ diag.nature }}
              </td>
              <td class="font-mono text-[11px] text-ink-secondary align-top">
                <div v-if="diag.break_periods && diag.break_periods.length > 0">
                  Breaks: {{ diag.break_periods.join(', ') }}
                </div>
                <div
                  v-if="
                    typeof diag.seasonality_strength === 'number' &&
                    Number.isFinite(diag.seasonality_strength)
                  "
                  class="text-ink-muted"
                >
                  Seasonality: {{ (diag.seasonality_strength * 100).toFixed(0) }}%
                </div>
                <span
                  v-if="
                    (!diag.break_periods || diag.break_periods.length === 0) &&
                    typeof diag.seasonality_strength !== 'number'
                  "
                  class="text-ink-muted"
                >
                  —
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </AppCard>
</template>
