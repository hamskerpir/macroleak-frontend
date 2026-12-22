<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import QueryArgsTable from '@/components/QueryArgsTable.vue'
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

// Collapsible sections (all collapsed by default)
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

const hasNotes = computed<boolean>(() => {
  const r = props.report
  return Boolean((r.analysis && r.analysis.length > 0) || (r.about && r.about.length > 0))
})

const notesCount = computed<number>(
  () => (props.report.analysis?.length ?? 0) + (props.report.about?.length ?? 0),
)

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

const executionModeBadge = computed<{ label: string; tone: 'emerald' | 'cobalt' | 'neutral' }>(
  () => {
    const haystack = [
      props.report.kicker,
      props.report.prompt ?? '',
      ...(props.report.about ?? []),
      ...(props.report.analysis ?? []),
    ]
      .join(' ')
      .toLowerCase()

    if (
      haystack.includes('ai econometric audit') ||
      haystack.includes('llm audit') ||
      haystack.includes('audited by')
    ) {
      return { label: 'Zero-LLM + AI Audit', tone: 'cobalt' }
    }
    if (
      haystack.includes('zero-llm') ||
      haystack.includes('0-llm') ||
      haystack.includes('deterministic playbook') ||
      /\[m\d+\]|\[matrix\]/i.test(`${props.report.kicker} ${props.report.title}`)
    ) {
      return { label: 'Zero-LLM Deterministic', tone: 'emerald' }
    }
    if (usedSkills.value.length > 0) {
      return { label: 'Analytical Pipeline', tone: 'cobalt' }
    }
    return { label: 'Standard Report', tone: 'neutral' }
  },
)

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
    return ds.derived_from_skill_id ? `Derived · ${ds.derived_from_skill_id}` : 'Derived'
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

  // Split by newlines, semicolons, or pipe delimiters into discrete scannable fragments
  const rawFragments = reason
    .split(/\r?\n|(?:\s*[;|]\s+)/)
    .map((frag) => frag.replace(/^[-•*]\s*/, '').trim())
    .filter(Boolean)

  for (const frag of rawFragments) {
    // Check if fragment is a comma-separated list of compact key=value tokens
    const kvTokens = frag.split(/,\s+/).filter(Boolean)
    if (kvTokens.length > 0 && kvTokens.every((tok) => /^[A-Za-z0-9_.\- /]{1,36}=[^=]{1,64}$/.test(tok))) {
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

    // Check if fragment is a single concise "Metric: Value" line (e.g. "ADF p-value: 0.012")
    const colonMatch = /^([A-Za-z0-9_.\- ()/]{2,36}):\s+(.{1,48})$/.exec(frag)
    if (colonMatch && !/[.?!]$/.test(colonMatch[2]!) && colonMatch[2]!.split(/\s+/).length <= 6) {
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
        pushMetric(`input · ${humanizeKey(k)}`, formatMetricValue(v))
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

const skillStatusClasses = (status: SkillExecutionSummary['status']): string => {
  if (status === 'executed') {
    return 'bg-chart-emerald/10 border-chart-emerald/30 text-chart-emerald'
  }
  if (status === 'failed') {
    return 'bg-chart-vermilion/10 border-chart-vermilion/30 text-chart-vermilion'
  }
  return 'bg-sand border-border-gray text-stone-gray'
}

const diagnosticMetrics = (diag: SeriesDiagnosticSummary): MetricRow[] => {
  const rows: MetricRow[] = [
    { label: 'Nature', value: diag.nature || '—' },
    { label: 'Stationarity', value: diag.stationarity_verdict || '—' },
  ]
  if (typeof diag.seasonality_strength === 'number' && Number.isFinite(diag.seasonality_strength)) {
    rows.push({
      label: 'Seasonality',
      value: `${(diag.seasonality_strength * 100).toFixed(0)}%`,
    })
  }
  if (diag.break_periods && diag.break_periods.length > 0) {
    rows.push({
      label: 'Structural breaks',
      value: diag.break_periods.join(', '),
    })
  }
  if (diag.flat_window) {
    rows.push({ label: 'Flat window', value: 'Detected' })
  }
  return rows
}
</script>

<template>
  <div class="flex flex-col gap-4 select-text" style="user-select: text">
    <!-- Collapsible Notes Section (collapsed by default) -->
    <section
      v-if="hasNotes"
      aria-label="Report notes"
      class="rounded-xl border border-border-gray bg-warm-white overflow-hidden"
    >
      <div class="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          :aria-expanded="notesExpanded"
          @click="notesExpanded = !notesExpanded"
          class="inline-flex items-center gap-2 bg-transparent border-none p-0 text-left cursor-pointer group"
        >
          <span
            aria-hidden="true"
            :class="[
              'inline-block font-mono text-[11px] text-stone-gray transition-transform duration-150',
              notesExpanded ? 'rotate-90' : '',
            ]"
          >
            ▸
          </span>
          <span
            class="text-[11.5px] uppercase tracking-[0.08em] font-semibold text-charcoal group-hover:text-black transition"
          >
            Notes ({{ notesCount }})
          </span>
        </button>

        <button
          type="button"
          :aria-expanded="notesExpanded"
          @click="notesExpanded = !notesExpanded"
          class="px-2.5 py-1 rounded-md border border-border-gray bg-white hover:border-smoke text-[11.5px] font-medium text-charcoal transition cursor-pointer"
        >
          {{ notesExpanded ? 'Hide' : 'Show' }}
        </button>
      </div>

      <div
        v-if="notesExpanded"
        class="px-3.5 pb-3.5 pt-2.5 border-t border-light-gray flex flex-col gap-3 select-text"
        style="user-select: text"
      >
        <div
          v-if="report.analysis && report.analysis.length"
          class="flex flex-col gap-2 text-[13px] leading-[1.6] text-charcoal"
        >
          <p
            v-for="(p, i) in report.analysis"
            :key="`${report.id}-note-analysis-${i}`"
            class="m-0 text-pretty"
          >
            {{ p }}
          </p>
        </div>

        <div
          v-if="report.about && report.about.length"
          :class="[
            'flex flex-col gap-1.5 text-[12px] leading-[1.55] text-stone-gray',
            report.analysis && report.analysis.length ? 'pt-2.5 border-t border-light-gray' : '',
          ]"
        >
          <p
            v-for="(p, i) in report.about"
            :key="`${report.id}-note-about-${i}`"
            class="m-0 text-pretty"
          >
            {{ p }}
          </p>
        </div>
      </div>
    </section>

    <!-- (a) Collapsible Datasets Section (collapsed by default) -->
    <section
      v-if="normalizedDatasets.length > 0"
      aria-label="Report datasets"
      class="rounded-xl border border-border-gray bg-warm-white overflow-hidden"
    >
      <div class="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          :aria-expanded="datasetsExpanded"
          @click="datasetsExpanded = !datasetsExpanded"
          class="inline-flex items-center gap-2 bg-transparent border-none p-0 text-left cursor-pointer group"
        >
          <span
            aria-hidden="true"
            :class="[
              'inline-block font-mono text-[11px] text-stone-gray transition-transform duration-150',
              datasetsExpanded ? 'rotate-90' : '',
            ]"
          >
            ▸
          </span>
          <span
            class="text-[11.5px] uppercase tracking-[0.08em] font-semibold text-charcoal group-hover:text-black transition"
          >
            Datasets ({{ normalizedDatasets.length }})
          </span>
          <span
            v-if="datasetOriginCounts.derived > 0"
            class="font-mono text-[11px] text-stone-gray"
          >
            {{ datasetOriginCounts.source }} source · {{ datasetOriginCounts.derived }} derived
          </span>
        </button>

        <button
          type="button"
          :aria-expanded="datasetsExpanded"
          @click="datasetsExpanded = !datasetsExpanded"
          class="px-2.5 py-1 rounded-md border border-border-gray bg-white hover:border-smoke text-[11.5px] font-medium text-charcoal transition cursor-pointer"
        >
          {{ datasetsExpanded ? 'Hide' : 'Show' }}
        </button>
      </div>

      <div
        v-if="datasetsExpanded"
        class="px-3.5 pb-3.5 pt-2.5 border-t border-light-gray flex flex-col gap-2.5 select-text"
        style="user-select: text"
      >
        <article
          v-for="(ds, idx) in normalizedDatasets"
          :key="`${report.id}-ds-${ds.filename || ds.dataset || idx}`"
          class="rounded-lg border border-border-gray bg-white p-3 flex flex-col gap-2.5"
        >
          <div class="flex flex-wrap items-start justify-between gap-2.5">
            <div class="flex flex-col gap-1 min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-1.5">
                <h4 class="m-0 font-sans text-[13.5px] font-semibold leading-snug text-black">
                  {{ ds.title || ds.dataset || ds.filename }}
                </h4>
                <span
                  v-if="ds.dataset"
                  class="font-mono text-[10.5px] px-1.5 py-0.5 rounded bg-sand border border-border-gray text-charcoal"
                >
                  {{ ds.dataset }}
                </span>
                <span
                  :class="[
                    'font-mono text-[10.5px] px-1.5 py-0.5 rounded border',
                    ds.origin === 'derived_skill'
                      ? 'bg-chart-cobalt/10 border-chart-cobalt/30 text-chart-cobalt'
                      : 'bg-warm-white border-border-gray text-stone-gray',
                  ]"
                >
                  {{ datasetOriginLabel(ds) }}
                </span>
              </div>

              <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-stone-gray">
                <a
                  v-if="ds.source_url"
                  :href="ds.source_url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-graphite underline decoration-silver underline-offset-3 hover:text-black hover:decoration-black transition"
                >
                  {{ ds.source }} <span aria-hidden="true">↗</span>
                </a>
                <span v-else-if="ds.source">{{ ds.source }}</span>

                <span
                  v-if="ds.unit"
                  class="inline-flex items-center px-1.5 py-0.5 rounded bg-sand border border-border-gray font-mono text-[10.5px] text-charcoal leading-none"
                >
                  {{ ds.unit }}
                </span>
                <span v-if="ds.frequency" class="font-mono text-[11px]">
                  · {{ ds.frequency }}
                </span>
                <span v-if="ds.period_coverage" class="font-mono text-[11px]">
                  · {{ ds.period_coverage }}
                </span>
                <span v-if="ds.row_count > 0" class="font-mono text-[11px]">
                  · {{ ds.row_count.toLocaleString() }} rows
                </span>
              </div>

              <div
                v-if="ds.parent_datasets && ds.parent_datasets.length > 0"
                class="font-mono text-[11px] text-stone-gray"
              >
                <span class="text-graphite">Parents:</span>
                {{ ds.parent_datasets.join(', ') }}
              </div>
            </div>

            <div class="flex items-center gap-1.5 shrink-0">
              <button
                v-if="ds.filename || ds.csv_url"
                type="button"
                :disabled="isDownloading(ds)"
                @click="emit('download-csv', datasetDownloadKey(ds))"
                :class="[
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-mono text-[11.5px] font-medium transition',
                  isDownloading(ds)
                    ? 'bg-sand border-border-gray text-stone-gray cursor-wait'
                    : 'bg-white border-silver text-charcoal hover:bg-sand hover:border-smoke cursor-pointer',
                ]"
              >
                {{ isDownloading(ds) ? 'Downloading…' : 'Download CSV' }}
              </button>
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

    <!-- (b) Methodology & Lineage (full text selection & copyability) -->
    <section
      aria-label="Methodology and lineage"
      class="rounded-xl border border-border-gray bg-warm-white p-3.5 flex flex-col gap-3 select-text"
      style="user-select: text"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="m-0 text-[11.5px] uppercase tracking-[0.08em] font-semibold text-charcoal">
          Methodology &amp; Lineage
        </h3>
        <span
          :class="[
            'font-mono text-[10.5px] font-medium px-2 py-0.5 rounded-full border',
            executionModeBadge.tone === 'emerald'
              ? 'bg-chart-emerald/10 border-chart-emerald/30 text-chart-emerald'
              : executionModeBadge.tone === 'cobalt'
                ? 'bg-chart-cobalt/10 border-chart-cobalt/30 text-chart-cobalt'
                : 'bg-sand border-border-gray text-graphite',
          ]"
        >
          {{ executionModeBadge.label }}
        </span>
      </div>

      <!-- Process Metadata Grid -->
      <dl
        class="m-0 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-light-gray bg-white p-3 text-[12px]"
      >
        <div class="flex flex-col gap-0.5 min-w-0">
          <dt class="text-[10.5px] uppercase tracking-[0.06em] text-stone-gray font-medium">
            Report ID
          </dt>
          <dd class="m-0 font-mono text-[11.5px] text-black break-all">
            {{ report.id }}
          </dd>
        </div>

        <div class="flex flex-col gap-0.5 min-w-0">
          <dt class="text-[10.5px] uppercase tracking-[0.06em] text-stone-gray font-medium">
            Generated / Timing
          </dt>
          <dd class="m-0 font-mono text-[11.5px] text-charcoal">
            {{ formattedTimestamp }}
            <span v-if="totalSkillDurationMs !== null" class="text-stone-gray">
              · {{ totalSkillDurationMs }} ms skills
            </span>
          </dd>
        </div>

        <div v-if="report.prompt || report.kicker" class="flex flex-col gap-0.5 min-w-0 sm:col-span-2">
          <dt class="text-[10.5px] uppercase tracking-[0.06em] text-stone-gray font-medium">
            Playbook / Query
          </dt>
          <dd class="m-0 text-[12.5px] text-charcoal leading-snug">
            {{ report.prompt || report.kicker }}
          </dd>
        </div>

        <div v-if="citations.length > 0" class="flex flex-col gap-1 min-w-0 sm:col-span-2">
          <dt class="text-[10.5px] uppercase tracking-[0.06em] text-stone-gray font-medium">
            Citations &amp; Sources
          </dt>
          <dd class="m-0 flex flex-wrap items-center gap-1.5">
            <template v-for="(cit, cIdx) in citations" :key="`${cit.source}-${cIdx}`">
              <a
                v-if="cit.url"
                :href="cit.url"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sand border border-border-gray text-[11.5px] text-charcoal hover:border-smoke hover:text-black transition no-underline"
              >
                {{ cit.source }} <span aria-hidden="true">↗</span>
              </a>
              <span
                v-else
                class="inline-flex items-center px-2 py-0.5 rounded bg-sand border border-border-gray text-[11.5px] text-charcoal"
              >
                {{ cit.source }}
              </span>
            </template>
          </dd>
        </div>
      </dl>

      <!-- Methodology Notes (report.about) -->
      <div
        v-if="report.about && report.about.length > 0"
        class="flex flex-col gap-1.5 text-[12.5px] leading-relaxed text-graphite"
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

    <!-- (c) Collapsible Analytical Skills (collapsed by default) -->
    <section
      v-if="parsedSkills.length > 0"
      aria-label="Analytical skills"
      class="rounded-xl border border-border-gray bg-warm-white overflow-hidden select-text"
      style="user-select: text"
    >
      <div class="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          :aria-expanded="skillsExpanded"
          @click="skillsExpanded = !skillsExpanded"
          class="inline-flex items-center gap-2 bg-transparent border-none p-0 text-left cursor-pointer group"
        >
          <span
            aria-hidden="true"
            :class="[
              'inline-block font-mono text-[11px] text-stone-gray transition-transform duration-150',
              skillsExpanded ? 'rotate-90' : '',
            ]"
          >
            ▸
          </span>
          <span
            class="text-[11.5px] uppercase tracking-[0.08em] font-semibold text-charcoal group-hover:text-black transition"
          >
            Analytical Skills ({{ parsedSkills.length }})
          </span>
          <span class="font-mono text-[11px] text-stone-gray">
            {{ parsedSkills.filter((p) => p.skill.status === 'executed').length }} executed
          </span>
        </button>

        <button
          type="button"
          :aria-expanded="skillsExpanded"
          @click="skillsExpanded = !skillsExpanded"
          class="px-2.5 py-1 rounded-md border border-border-gray bg-white hover:border-smoke text-[11.5px] font-medium text-charcoal transition cursor-pointer"
        >
          {{ skillsExpanded ? 'Hide' : 'Show' }}
        </button>
      </div>

      <div
        v-if="skillsExpanded"
        class="px-3.5 pb-3.5 pt-2.5 border-t border-light-gray flex flex-col gap-2.5 select-text"
        style="user-select: text"
      >
        <article
          v-for="(card, sIdx) in parsedSkills"
          :key="`${card.skill.skill_id}-${sIdx}`"
          class="rounded-lg border border-border-gray bg-white p-3 flex flex-col gap-2.5"
        >
          <!-- Skill Card Header -->
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-baseline gap-2 min-w-0">
              <span class="font-mono text-[12.5px] font-semibold text-black">
                {{ card.skill.skill_id }}
              </span>
              <span v-if="card.skill.version" class="font-mono text-[11px] text-stone-gray">
                v{{ card.skill.version }}
              </span>
            </div>

            <div class="flex items-center gap-2 shrink-0">
              <span
                v-if="typeof card.skill.duration_ms === 'number'"
                class="font-mono text-[11px] text-stone-gray"
              >
                {{ card.skill.duration_ms }} ms
              </span>
              <span
                :class="[
                  'font-mono text-[10.5px] font-semibold uppercase tracking-[0.04em] px-2 py-0.5 rounded-full border',
                  skillStatusClasses(card.skill.status),
                ]"
              >
                {{ card.skill.status }}
              </span>
            </div>
          </div>

          <!-- Compact Metric | Value Grid -->
          <div
            v-if="card.metrics.length > 0"
            class="rounded-md border border-light-gray overflow-hidden"
          >
            <table class="w-full border-collapse text-left">
              <thead>
                <tr class="bg-sand border-b border-light-gray">
                  <th
                    class="px-2.5 py-1 text-[10px] uppercase tracking-[0.07em] font-semibold text-stone-gray w-[42%]"
                  >
                    Metric
                  </th>
                  <th
                    class="px-2.5 py-1 text-[10px] uppercase tracking-[0.07em] font-semibold text-stone-gray"
                  >
                    Value
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(m, mIdx) in card.metrics"
                  :key="`${card.skill.skill_id}-m-${mIdx}`"
                  class="border-t first:border-t-0 border-light-gray"
                >
                  <td class="px-2.5 py-1.5 font-sans text-[11.5px] text-graphite align-top">
                    {{ m.label }}
                  </td>
                  <td class="px-2.5 py-1.5 font-mono text-[11.5px] text-black break-words align-top">
                    {{ m.value }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Structured Warnings -->
          <ul
            v-if="card.warnings.length > 0"
            class="m-0 pl-4 flex flex-col gap-1 text-[12px] leading-snug text-chart-vermilion list-disc"
          >
            <li v-for="(warn, wIdx) in card.warnings" :key="`${card.skill.skill_id}-w-${wIdx}`">
              {{ warn }}
            </li>
          </ul>

          <!-- Structured Findings / Notes -->
          <ul
            v-if="card.findings.length > 0"
            class="m-0 pl-4 flex flex-col gap-1 text-[12px] leading-snug text-graphite list-disc"
          >
            <li v-for="(note, fIdx) in card.findings" :key="`${card.skill.skill_id}-f-${fIdx}`">
              {{ note }}
            </li>
          </ul>

          <!-- Produced Datasets -->
          <div
            v-if="card.skill.produced_datasets && card.skill.produced_datasets.length > 0"
            class="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-light-gray"
          >
            <span class="text-[10.5px] uppercase tracking-[0.06em] text-stone-gray font-medium">
              Produced:
            </span>
            <span
              v-for="prod in card.skill.produced_datasets"
              :key="prod"
              class="font-mono text-[11px] px-1.5 py-0.5 rounded bg-sand border border-border-gray text-charcoal"
            >
              {{ prod }}
            </span>
          </div>
        </article>
      </div>
    </section>

    <!-- (d) Collapsible Series Diagnostics (collapsed by default) -->
    <section
      v-if="diagnosticsSummary.length > 0"
      aria-label="Series diagnostics"
      class="rounded-xl border border-border-gray bg-warm-white overflow-hidden select-text"
      style="user-select: text"
    >
      <div class="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          :aria-expanded="diagnosticsExpanded"
          @click="diagnosticsExpanded = !diagnosticsExpanded"
          class="inline-flex items-center gap-2 bg-transparent border-none p-0 text-left cursor-pointer group"
        >
          <span
            aria-hidden="true"
            :class="[
              'inline-block font-mono text-[11px] text-stone-gray transition-transform duration-150',
              diagnosticsExpanded ? 'rotate-90' : '',
            ]"
          >
            ▸
          </span>
          <span
            class="text-[11.5px] uppercase tracking-[0.08em] font-semibold text-charcoal group-hover:text-black transition"
          >
            Series Diagnostics ({{ diagnosticsSummary.length }})
          </span>
        </button>

        <button
          type="button"
          :aria-expanded="diagnosticsExpanded"
          @click="diagnosticsExpanded = !diagnosticsExpanded"
          class="px-2.5 py-1 rounded-md border border-border-gray bg-white hover:border-smoke text-[11.5px] font-medium text-charcoal transition cursor-pointer"
        >
          {{ diagnosticsExpanded ? 'Hide' : 'Show' }}
        </button>
      </div>

      <div
        v-if="diagnosticsExpanded"
        class="px-3.5 pb-3.5 pt-2.5 border-t border-light-gray grid grid-cols-1 sm:grid-cols-2 gap-2.5 select-text"
        style="user-select: text"
      >
        <article
          v-for="(diag, dIdx) in diagnosticsSummary"
          :key="`${diag.filename}-${diag.series_name}-${dIdx}`"
          class="rounded-lg border border-border-gray bg-white p-3 flex flex-col gap-2"
        >
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div class="flex flex-col gap-0.5 min-w-0">
              <span class="font-sans text-[12.5px] font-semibold text-black leading-snug">
                {{ diag.series_name }}
              </span>
              <span class="font-mono text-[10.5px] text-stone-gray truncate">
                {{ diag.filename }}
              </span>
            </div>
            <span
              class="font-mono text-[10.5px] px-2 py-0.5 rounded-full bg-sand border border-border-gray text-charcoal shrink-0"
            >
              {{ diag.stationarity_verdict }}
            </span>
          </div>

          <div class="rounded-md border border-light-gray overflow-hidden">
            <table class="w-full border-collapse text-left">
              <tbody>
                <tr
                  v-for="(row, rIdx) in diagnosticMetrics(diag)"
                  :key="`${diag.series_name}-dm-${rIdx}`"
                  class="border-t first:border-t-0 border-light-gray"
                >
                  <td class="px-2 py-1 text-[11px] text-graphite w-[45%]">
                    {{ row.label }}
                  </td>
                  <td class="px-2 py-1 font-mono text-[11px] text-black break-words">
                    {{ row.value }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>
