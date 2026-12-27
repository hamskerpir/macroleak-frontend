<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import AppBadge, { type AppBadgeTone } from '@/components/AppBadge.vue'
import AppButton from '@/components/AppButton.vue'
import QueryArgsTable from '@/components/QueryArgsTable.vue'
import AppCard from '@/components/ui/AppCard.vue'
import AppOptionGroup, { type AppOptionItem } from '@/components/ui/AppOptionGroup.vue'
import {
  auditPlaybookReport,
  isSovereignCountryCode,
  type PlaybookAuditMode,
  type PlaybookLanguage,
} from '@/api/playbooks'
import type {
  DatasetInfo,
  ReportDetail,
  SeriesDiagnosticSummary,
  SkillExecutionSummary,
} from '@/api/reports'
import {
  buildConsolidatedReportPythonScript,
  classifyStationarityShort,
  formatDiagAdf,
  formatDiagKpss,
  formatPValue,
  resolveDiagAdfHeatmapClass,
  resolveDiagKpssHeatmapClass,
  resolvePValueHeatmapClass,
  summarizeDiagnosticsBadges,
} from '@/utils/diagnosticsFormat'

const props = withDefaults(
  defineProps<{
    report: ReportDetail
    downloadingDataset?: string | null
    lang?: PlaybookLanguage
  }>(),
  {
    lang: 'en',
  },
)

const emit = defineEmits<{
  (e: 'download-csv', filename: string): void
  (e: 'report-updated', report: ReportDetail): void
}>()

const notesExpanded = ref(false)
const pythonExpanded = ref(false)
const datasetsExpanded = ref(false)
const skillsExpanded = ref(false)
const diagnosticsExpanded = ref(false)

const auditMode = ref<PlaybookAuditMode>('deterministic')
const auditRunning = ref(false)
const auditError = ref<string | null>(null)
const localAuditedAnalysis = ref<string[] | null>(null)
let auditAbortController: AbortController | null = null

const pythonCopied = ref(false)
let pythonCopiedTimer: ReturnType<typeof setTimeout> | null = null

const auditModeOptions: ReadonlyArray<AppOptionItem> = [
  {
    value: 'deterministic',
    label: 'Deterministic 0-LLM',
    title: 'Rule-based econometric specification & diagnostic peer review (0 LLM tokens)',
  },
  {
    value: 'editorial',
    label: 'Editorial Synthesis',
    title: 'Auxiliary editorial synthesis grounded strictly in computed diagnostics',
  },
]

watch(
  () => props.report.id,
  () => {
    notesExpanded.value = false
    pythonExpanded.value = false
    datasetsExpanded.value = false
    skillsExpanded.value = false
    diagnosticsExpanded.value = false
    auditError.value = null
    localAuditedAnalysis.value = null
    auditAbortController?.abort()
    auditAbortController = null
    auditRunning.value = false
  },
)

watch(
  () => props.report.analysis,
  () => {
    localAuditedAnalysis.value = null
  },
)

const displayedAnalysis = computed<string[]>(
  () => localAuditedAnalysis.value ?? props.report.analysis ?? [],
)
const notesCount = computed<number>(() => displayedAnalysis.value.length)

const runPeerReviewAudit = async () => {
  if (auditRunning.value) return
  auditAbortController?.abort()
  const ctrl = new AbortController()
  auditAbortController = ctrl
  auditRunning.value = true
  auditError.value = null
  notesExpanded.value = true
  try {
    const updated = await auditPlaybookReport(
      props.report.id,
      props.lang,
      auditMode.value,
      ctrl.signal,
    )
    if (ctrl.signal.aborted) return
    localAuditedAnalysis.value = updated.analysis ?? []
    emit('report-updated', updated)
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    auditError.value =
      err instanceof Error && err.message
        ? err.message
        : 'Peer-review econometric audit failed.'
  } finally {
    if (auditAbortController === ctrl) {
      auditAbortController = null
      auditRunning.value = false
    }
  }
}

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

const consolidatedPythonScript = computed<string>(() =>
  buildConsolidatedReportPythonScript(
    props.report.title,
    props.report.id,
    props.report.charts ?? [],
    normalizedDatasets.value,
  ),
)

const pythonSnippetChartCount = computed<number>(
  () => (props.report.charts ?? []).filter((c) => Boolean(c.python_snippet?.trim())).length,
)

const copyConsolidatedPython = async () => {
  const code = consolidatedPythonScript.value
  if (!code || typeof navigator === 'undefined' || !navigator.clipboard) return
  try {
    await navigator.clipboard.writeText(code)
    pythonCopied.value = true
    if (pythonCopiedTimer) clearTimeout(pythonCopiedTimer)
    pythonCopiedTimer = setTimeout(() => {
      pythonCopied.value = false
    }, 1500)
  } catch {
    // Clipboard write denied
  }
}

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
const diagnosticHeaderBadges = computed(() =>
  summarizeDiagnosticsBadges(diagnosticsSummary.value),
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

const verdictDisplay = (verdict: string): { text: string; tone: AppBadgeTone | null } => {
  const cls = classifyStationarityShort(verdict)
  if (cls) return { text: cls.short, tone: cls.tone }
  return { text: verdict || '—', tone: null }
}

const resolveLabDeepLink = (diag: SeriesDiagnosticSummary): RouteLocationRaw => {
  const rawFilename = (diag.filename || '').trim()
  const match = /^([a-z0-9_]+)_([a-z]{2})\.csv$/i.exec(rawFilename)
  if (match && match[1] && match[2]) {
    const candidateConcept = match[1].toLowerCase()
    const candidateCountry = match[2].toUpperCase()
    if (isSovereignCountryCode(candidateCountry)) {
      return {
        path: '/lab',
        query: {
          concept: candidateConcept,
          country: candidateCountry,
        },
      }
    }
  }
  return '/lab'
}

onBeforeUnmount(() => {
  auditAbortController?.abort()
  if (pythonCopiedTimer) clearTimeout(pythonCopiedTimer)
})
</script>

<template>
  <AppCard ticks="top" class="px-4 py-1 flex flex-col select-text" style="user-select: text">
    <!-- Collapsible Notes & Peer-Review Econometric Audit Section -->
    <section aria-label="Report notes and econometric audit" class="border-b border-hairline">
      <div class="py-2 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          :aria-expanded="notesExpanded"
          @click="notesExpanded = !notesExpanded"
          class="py-0.5 inline-flex items-center gap-2 bg-transparent border-none text-left cursor-pointer group"
        >
          <span aria-hidden="true" class="font-mono text-[11px] text-accent-text">
            {{ notesExpanded ? '▾' : '▸' }}
          </span>
          <span
            class="font-mono text-[11px] uppercase tracking-[0.06em] font-semibold text-ink-secondary group-hover:text-ink-primary transition"
          >
            Notes &amp; Econometric Audit ({{ notesCount }})
          </span>
        </button>

        <!-- Peer-Review Econometric Audit Action Bar -->
        <div class="flex flex-wrap items-center gap-2" @click.stop>
          <AppOptionGroup
            :model-value="auditMode"
            :options="auditModeOptions"
            size="xs"
            aria-label="Econometric audit mode"
            :disabled="auditRunning"
            @update:model-value="(val) => (auditMode = val as PlaybookAuditMode)"
          />
          <AppButton
            variant="compact"
            :disabled="auditRunning"
            class="!px-2.5 !py-0.5 font-mono !text-[10.5px]"
            @click="runPeerReviewAudit"
          >
            {{ auditRunning ? 'Auditing…' : 'Run Audit' }}
          </AppButton>
        </div>
      </div>

      <div
        v-if="notesExpanded"
        class="pb-3.5 pl-4 flex flex-col gap-2.5 select-text"
        style="user-select: text"
      >
        <div v-if="auditError" role="alert" class="ml-alert px-3 py-2 text-[12px]">
          {{ auditError }}
        </div>

        <div
          v-if="displayedAnalysis.length > 0"
          class="flex flex-col gap-2 text-[13px] leading-[1.6] text-ink-secondary"
        >
          <p
            v-for="(p, i) in displayedAnalysis"
            :key="`${report.id}-note-analysis-${i}`"
            class="m-0 text-pretty"
          >
            {{ p }}
          </p>
        </div>
        <p v-else class="m-0 font-mono text-[11.5px] text-ink-muted">
          No audit notes generated yet. Select Deterministic 0-LLM or Editorial Synthesis and click
          Run Audit.
        </p>
      </div>
    </section>

    <!-- Collapsible Reproduce in Python (MacroClient) Section -->
    <section
      v-if="consolidatedPythonScript"
      aria-label="Reproduce in Python"
      class="border-b border-hairline"
    >
      <div class="py-2 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          :aria-expanded="pythonExpanded"
          @click="pythonExpanded = !pythonExpanded"
          class="py-0.5 inline-flex items-center gap-2 bg-transparent border-none text-left cursor-pointer group"
        >
          <span aria-hidden="true" class="font-mono text-[11px] text-accent-text">
            {{ pythonExpanded ? '▾' : '▸' }}
          </span>
          <span
            class="font-mono text-[11px] uppercase tracking-[0.06em] font-semibold text-ink-secondary group-hover:text-ink-primary transition"
          >
            Reproduce in Python (MacroClient)
          </span>
          <span class="font-mono text-[10.5px] text-ink-muted">
            {{ pythonSnippetChartCount }}
            {{ pythonSnippetChartCount === 1 ? 'figure' : 'figures' }}
          </span>
        </button>

        <AppButton
          variant="compact"
          :active="pythonCopied"
          class="!px-2.5 !py-0.5 font-mono !text-[10.5px]"
          @click.stop="copyConsolidatedPython"
        >
          {{ pythonCopied ? 'Copied ✓' : 'Copy Script' }}
        </AppButton>
      </div>

      <div v-if="pythonExpanded" class="pb-3.5 pl-4">
        <pre
          class="m-0 p-3 bg-subtle border border-hairline overflow-x-auto font-mono text-[11px] leading-relaxed text-ink-primary"
        ><code>{{ consolidatedPythonScript }}</code></pre>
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
        <h3
          class="m-0 font-mono text-[11px] uppercase tracking-[0.06em] font-semibold text-ink-secondary"
        >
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
            <span
              class="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-muted font-semibold"
            >
              Produced:
            </span>
            <AppBadge v-for="prod in card.skill.produced_datasets" :key="prod" tone="neutral">
              {{ prod }}
            </AppBadge>
          </div>
        </article>
      </div>
    </section>

    <!-- Collapsible Series Diagnostics with Inline Telemetry Strip & Full Econometric Table -->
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
        class="w-full py-2.5 flex flex-wrap items-center justify-between gap-2 bg-transparent border-none text-left cursor-pointer group"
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

        <!-- Inline AppBadge Summary Counts (visible even while collapsed) -->
        <span
          v-if="diagnosticHeaderBadges.length > 0"
          class="inline-flex flex-wrap items-center gap-1"
        >
          <AppBadge
            v-for="b in diagnosticHeaderBadges"
            :key="b.key"
            :tone="b.tone"
            :title="b.title"
          >
            {{ b.label }}
          </AppBadge>
        </span>
      </button>

      <div
        v-if="diagnosticsExpanded"
        class="pb-3.5 pl-4 overflow-x-auto select-text flex flex-col gap-1.5"
        style="user-select: text"
      >
        <div
          class="font-mono text-[10px] text-ink-muted flex flex-wrap items-center gap-x-3 gap-y-0.5 select-none"
        >
          <span class="uppercase tracking-[0.06em] font-semibold text-ink-secondary">
            p-Value Heatmap:
          </span>
          <span class="inline-flex items-center gap-1">
            <span
              aria-hidden="true"
              class="inline-block w-2.5 h-2.5 border border-hairline"
              style="background-color: var(--pval-error-strong-bg); box-shadow: inset 2px 0 0 var(--pval-error-strong-bar)"
            />
            <span>Violation / Unit-Root Hazard</span>
          </span>
          <span class="inline-flex items-center gap-1">
            <span
              aria-hidden="true"
              class="inline-block w-2.5 h-2.5 border border-hairline"
              style="background-color: var(--pval-warn-bg); box-shadow: inset 2px 0 0 var(--pval-warn-bar)"
            />
            <span>Borderline (0.05–0.10)</span>
          </span>
          <span class="inline-flex items-center gap-1">
            <span
              aria-hidden="true"
              class="inline-block w-2.5 h-2.5 border border-hairline"
              style="background-color: var(--pval-ok-bg)"
            />
            <span>Pass / Clean</span>
          </span>
        </div>

        <table class="ml-table tabular-nums">
          <thead>
            <tr>
              <th>Series</th>
              <th class="text-right">N</th>
              <th>Nature</th>
              <th>Verdict</th>
              <th
                class="text-right"
                title="Augmented Dickey-Fuller p-value (H₀: unit root; shows ct constant+trend specification for Trend I(0) series)"
              >
                ADF p
              </th>
              <th
                class="text-right"
                title="KPSS stationarity p-value (H₀: stationary, bounded [0.01, 0.10]; shows ct trend-stationary specification for Trend I(0) series)"
              >
                KPSS p
              </th>
              <th
                class="text-right"
                title="Zivot-Andrews endogenous structural-break unit-root p-value (regression='c')"
              >
                ZA p
              </th>
              <th
                class="text-right"
                title="Brown-Forsythe / median Levene variance-stability p-value across k=2 halves of Δy_t"
              >
                Levene p
              </th>
              <th class="text-right" title="Ljung-Box residual autocorrelation p-value">
                Ljung-Box p
              </th>
              <th class="text-right" title="Engle ARCH-LM conditional heteroscedasticity p-value">
                ARCH p
              </th>
              <th
                class="text-right"
                title="OLS CUSUM parameter-constancy p-value on regime-stationary series"
              >
                CUSUM p
              </th>
              <th>Seasonality</th>
              <th>Breaks</th>
              <th class="text-right">Lab</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(diag, dIdx) in diagnosticsSummary"
              :key="`${diag.filename}-${diag.series_name}-${dIdx}`"
            >
              <td class="align-top min-w-[165px]">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="font-medium text-ink-primary leading-snug">{{
                    diag.series_name || diag.filename
                  }}</span>
                  <AppBadge
                    v-if="diag.flat_window"
                    tone="warning"
                    title="Zero-dispersion flat window detected (ZIRP / peg scale guard active)"
                  >
                    FLAT
                  </AppBadge>
                </div>
                <div class="font-mono text-[10.5px] text-ink-muted">{{ diag.filename }}</div>
              </td>
              <td class="text-right font-mono text-[11px] text-ink-secondary align-top whitespace-nowrap">
                {{ typeof diag.sample_size === 'number' ? diag.sample_size : '—' }}
              </td>
              <td class="font-mono text-[11px] text-ink-muted align-top whitespace-nowrap">
                {{ diag.nature || '—' }}
              </td>
              <td class="font-mono text-[11px] align-top whitespace-nowrap">
                <AppBadge
                  v-if="verdictDisplay(diag.stationarity_verdict).tone"
                  :tone="verdictDisplay(diag.stationarity_verdict).tone!"
                >
                  {{ verdictDisplay(diag.stationarity_verdict).text }}
                </AppBadge>
                <span v-else class="text-ink-secondary">{{
                  diag.stationarity_verdict || '—'
                }}</span>
              </td>
              <td
                :class="[
                  'text-right text-[11px] align-top whitespace-nowrap',
                  resolveDiagAdfHeatmapClass(diag),
                ]"
                :title="formatDiagAdf(diag).tooltip"
              >
                <span>{{ formatDiagAdf(diag).valueText }}</span>
                <span
                  v-if="formatDiagAdf(diag).isCt"
                  class="ml-1 text-[10px] text-accent-text font-normal"
                >
                  (ct)
                </span>
              </td>
              <td
                :class="[
                  'text-right text-[11px] align-top whitespace-nowrap',
                  resolveDiagKpssHeatmapClass(diag),
                ]"
                :title="formatDiagKpss(diag).tooltip"
              >
                <span>{{ formatDiagKpss(diag).valueText }}</span>
                <span
                  v-if="formatDiagKpss(diag).isCt"
                  class="ml-1 text-[10px] text-accent-text font-normal"
                >
                  (ct)
                </span>
              </td>
              <td
                :class="[
                  'text-right text-[11px] align-top whitespace-nowrap',
                  resolvePValueHeatmapClass(diag.zivot_andrews_pvalue, 'structural_break'),
                ]"
              >
                {{ formatPValue(diag.zivot_andrews_pvalue) }}
              </td>
              <td
                :class="[
                  'text-right text-[11px] align-top whitespace-nowrap',
                  resolvePValueHeatmapClass(diag.levene_pvalue, 'misspecification'),
                ]"
              >
                {{ formatPValue(diag.levene_pvalue) }}
              </td>
              <td
                :class="[
                  'text-right text-[11px] align-top whitespace-nowrap',
                  resolvePValueHeatmapClass(diag.ljung_box_pvalue, 'misspecification'),
                ]"
              >
                {{ formatPValue(diag.ljung_box_pvalue) }}
              </td>
              <td
                :class="[
                  'text-right text-[11px] align-top whitespace-nowrap',
                  resolvePValueHeatmapClass(diag.arch_lm_pvalue, 'misspecification'),
                ]"
              >
                {{ formatPValue(diag.arch_lm_pvalue) }}
              </td>
              <td
                :class="[
                  'text-right text-[11px] align-top whitespace-nowrap',
                  resolvePValueHeatmapClass(diag.cusum_pvalue, 'misspecification'),
                ]"
              >
                {{ formatPValue(diag.cusum_pvalue) }}
              </td>
              <td class="font-mono text-[11px] text-ink-muted align-top whitespace-nowrap">
                {{
                  typeof diag.seasonality_strength === 'number' &&
                  Number.isFinite(diag.seasonality_strength)
                    ? `${(diag.seasonality_strength * 100).toFixed(0)}%`
                    : '—'
                }}
              </td>
              <td class="font-mono text-[11px] text-ink-secondary align-top">
                <span v-if="diag.break_periods && diag.break_periods.length > 0">
                  {{ diag.break_periods.join(', ') }}
                </span>
                <span v-else class="text-ink-muted">—</span>
              </td>
              <td class="text-right align-top whitespace-nowrap">
                <RouterLink
                  :to="resolveLabDeepLink(diag)"
                  title="Inspect formal hypotheses & stationarity diagnostics in Hypothesis Lab"
                  class="inline-flex items-center gap-1 px-1.5 py-0.5 border border-hairline bg-subtle hover:border-accent hover:text-accent-text font-mono text-[10px] font-semibold text-ink-secondary no-underline transition-colors"
                >
                  <span>Lab</span>
                  <span aria-hidden="true">↗</span>
                </RouterLink>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </AppCard>
</template>
