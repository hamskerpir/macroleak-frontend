import { computed, ref, watch } from 'vue'
import type { FeedCategory, FeedSourceCode } from '@/api/feed'
import type { ChartPayload, DatasetInfo, ReportDetail, SeriesDiagnosticSummary } from '@/api/reports'
import { cleanSnippetBody, formatDiagAdf, formatDiagKpss } from '@/utils/diagnosticsFormat'

export const DOSSIER_STORAGE_KEY = 'macroleak:dossier:v1'

export interface DossierChartItem {
  kind: 'chart'
  id: string
  pinned_at: string
  report_id: string
  report_title: string
  report_created_at?: string
  country?: string
  playbook_id?: string | null
  chart: ChartPayload
  datasets: DatasetInfo[]
  diagnostics: SeriesDiagnosticSummary[]
  note: string
}

export interface DossierFeedItem {
  kind: 'feed'
  id: string
  feed_id: string
  pinned_at: string
  source: FeedSourceCode
  category: FeedCategory
  title: string
  title_ru?: string
  summary: string
  summary_ru?: string
  url: string
  published_at: string
  country_tags: string[]
  playbook_hints: string[]
  note: string
}

export type DossierItem = DossierChartItem | DossierFeedItem

interface PersistedDossierPayload {
  version: 1
  title: string
  subtitle: string
  items: DossierItem[]
}

export interface PinChartInput {
  report: Pick<ReportDetail, 'id' | 'title' | 'created_at' | 'date' | 'datasets' | 'diagnostics_summary'>
  chart: ChartPayload
  country?: string
  playbookId?: string | null
  matchedDiagnostics?: SeriesDiagnosticSummary[]
}

export interface PinFeedInput {
  id: string
  source: FeedSourceCode
  category: FeedCategory
  title: string
  title_ru?: string
  summary: string
  summary_ru?: string
  url: string
  published_at: string
  country_tags: string[]
  playbook_hints: string[]
}

const DEFAULT_TITLE = 'Macroeconomic Research Dossier'

function clonePlain<T>(obj: T): T {
  try {
    return JSON.parse(JSON.stringify(obj)) as T
  } catch {
    return obj
  }
}

function isValidDossierItem(raw: unknown): raw is DossierItem {
  if (!raw || typeof raw !== 'object') return false
  const candidate = raw as Record<string, unknown>
  if (typeof candidate.id !== 'string' || !candidate.id) return false
  if (candidate.kind === 'chart') {
    const ch = candidate.chart as Record<string, unknown> | undefined
    return Boolean(
      typeof candidate.report_id === 'string' &&
        ch &&
        typeof ch === 'object' &&
        typeof ch.title === 'string' &&
        Array.isArray(ch.categories) &&
        Array.isArray(ch.series),
    )
  }
  if (candidate.kind === 'feed') {
    return Boolean(
      typeof candidate.title === 'string' &&
        typeof candidate.source === 'string' &&
        typeof candidate.category === 'string',
    )
  }
  return false
}

function loadFromStorage(): PersistedDossierPayload {
  if (typeof window === 'undefined') {
    return { version: 1, title: DEFAULT_TITLE, subtitle: '', items: [] }
  }
  try {
    const raw = window.localStorage.getItem(DOSSIER_STORAGE_KEY)
    if (!raw) {
      return { version: 1, title: DEFAULT_TITLE, subtitle: '', items: [] }
    }
    const parsed = JSON.parse(raw) as Partial<PersistedDossierPayload>
    if (!parsed || typeof parsed !== 'object') {
      return { version: 1, title: DEFAULT_TITLE, subtitle: '', items: [] }
    }
    const validItems = Array.isArray(parsed.items)
      ? parsed.items.filter(isValidDossierItem).map((item) => ({
          ...item,
          note: typeof item.note === 'string' ? item.note : '',
        }))
      : []
    return {
      version: 1,
      title:
        typeof parsed.title === 'string' && parsed.title.trim()
          ? parsed.title
          : DEFAULT_TITLE,
      subtitle: typeof parsed.subtitle === 'string' ? parsed.subtitle : '',
      items: validItems,
    }
  } catch {
    return { version: 1, title: DEFAULT_TITLE, subtitle: '', items: [] }
  }
}

const initial = loadFromStorage()
const items = ref<DossierItem[]>(initial.items)
const dossierTitle = ref<string>(initial.title)
const dossierSubtitle = ref<string>(initial.subtitle)

let isApplyingStorageEvent = false

function persistToStorage(): void {
  if (typeof window === 'undefined' || isApplyingStorageEvent) return
  try {
    const payload: PersistedDossierPayload = {
      version: 1,
      title: dossierTitle.value || DEFAULT_TITLE,
      subtitle: dossierSubtitle.value,
      items: items.value,
    }
    window.localStorage.setItem(DOSSIER_STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // Ignore localStorage quota restrictions
  }
}

watch([items, dossierTitle, dossierSubtitle], persistToStorage, { deep: true })

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e: StorageEvent) => {
    if (e.key !== DOSSIER_STORAGE_KEY) return
    isApplyingStorageEvent = true
    try {
      const reloaded = loadFromStorage()
      items.value = reloaded.items
      dossierTitle.value = reloaded.title
      dossierSubtitle.value = reloaded.subtitle
    } finally {
      isApplyingStorageEvent = false
    }
  })
}

export function buildChartDossierId(reportId: string, chartId: string): string {
  return `chart:${reportId}:${chartId}`
}

export function buildFeedDossierId(feedId: string): string {
  return `feed:${feedId}`
}

function resolveRelevantDatasets(
  chart: ChartPayload,
  allDatasets: DatasetInfo[] | undefined,
): DatasetInfo[] {
  if (!allDatasets || allDatasets.length === 0) return []
  const fileSet = new Set<string>(
    [chart.dataset_filename, ...(chart.dataset_filenames ?? [])]
      .filter(Boolean)
      .map((f) => f.toLowerCase()),
  )
  if (fileSet.size === 0) return clonePlain(allDatasets.slice(0, 4))
  const matched = allDatasets.filter(
    (d) => Boolean(d.filename && fileSet.has(d.filename.toLowerCase())),
  )
  return clonePlain(matched.length > 0 ? matched : allDatasets.slice(0, 3))
}

const dossierCount = computed(() => items.value.length)
const chartCount = computed(() => items.value.filter((i) => i.kind === 'chart').length)
const feedCount = computed(() => items.value.filter((i) => i.kind === 'feed').length)

function isChartPinned(reportId: string, chartId: string): boolean {
  const target = buildChartDossierId(reportId, chartId)
  return items.value.some((i) => i.id === target)
}

function isFeedPinned(feedId: string): boolean {
  const target = buildFeedDossierId(feedId)
  return items.value.some((i) => i.id === target || (i.kind === 'feed' && i.feed_id === feedId))
}

function togglePinChart(input: PinChartInput): boolean {
  const chartKey = input.chart.id || input.chart.title
  const id = buildChartDossierId(input.report.id, chartKey)
  const existingIdx = items.value.findIndex((i) => i.id === id)
  if (existingIdx >= 0) {
    const next = [...items.value]
    next.splice(existingIdx, 1)
    items.value = next
    return false
  }

  const relevantDatasets = resolveRelevantDatasets(input.chart, input.report.datasets)
  const diagnostics = clonePlain(
    input.matchedDiagnostics ?? input.report.diagnostics_summary ?? [],
  )

  const newItem: DossierChartItem = {
    kind: 'chart',
    id,
    pinned_at: new Date().toISOString(),
    report_id: input.report.id,
    report_title: input.report.title,
    report_created_at: input.report.created_at || input.report.date,
    country: input.country,
    playbook_id: input.playbookId ?? null,
    chart: clonePlain(input.chart),
    datasets: relevantDatasets,
    diagnostics,
    note: '',
  }
  items.value = [...items.value, newItem]
  return true
}

function togglePinFeed(input: PinFeedInput): boolean {
  const id = buildFeedDossierId(input.id)
  const existingIdx = items.value.findIndex(
    (i) => i.id === id || (i.kind === 'feed' && i.feed_id === input.id),
  )
  if (existingIdx >= 0) {
    const next = [...items.value]
    next.splice(existingIdx, 1)
    items.value = next
    return false
  }

  const newItem: DossierFeedItem = {
    kind: 'feed',
    id,
    feed_id: input.id,
    pinned_at: new Date().toISOString(),
    source: input.source,
    category: input.category,
    title: input.title,
    title_ru: input.title_ru,
    summary: input.summary,
    summary_ru: input.summary_ru,
    url: input.url,
    published_at: input.published_at,
    country_tags: [...input.country_tags],
    playbook_hints: [...input.playbook_hints],
    note: '',
  }
  items.value = [...items.value, newItem]
  return true
}

function updateItemNote(id: string, note: string): void {
  const target = items.value.find((i) => i.id === id)
  if (!target) return
  target.note = note
}

function moveItem(id: string, delta: -1 | 1): void {
  const idx = items.value.findIndex((i) => i.id === id)
  if (idx < 0) return
  const targetIdx = idx + delta
  if (targetIdx < 0 || targetIdx >= items.value.length) return
  const next = [...items.value]
  const [moved] = next.splice(idx, 1)
  if (!moved) return
  next.splice(targetIdx, 0, moved)
  items.value = next
}

function removeItem(id: string): void {
  items.value = items.value.filter((i) => i.id !== id)
}

function clearDossier(): void {
  items.value = []
}

function exportMarkdown(): string {
  const title = dossierTitle.value.trim() || DEFAULT_TITLE
  const thesis = dossierSubtitle.value.trim()
  const lines: string[] = [
    `# ${title}`,
    '',
    `> Generated from Macroleak Research Dossier on ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC · ${chartCount.value} ${chartCount.value === 1 ? 'figure' : 'figures'}, ${feedCount.value} central bank ${feedCount.value === 1 ? 'citation' : 'citations'}`,
    '',
  ]

  if (thesis) {
    lines.push('## Research Thesis', '', thesis, '')
  }

  items.value.forEach((item, idx) => {
    const num = String(idx + 1).padStart(2, '0')
    if (item.kind === 'chart') {
      lines.push(`## FIG. ${num} — ${item.chart.title}`)
      const metaParts: string[] = []
      if (item.country) metaParts.push(`Sovereign: \`${item.country}\``)
      if (item.playbook_id) metaParts.push(`Playbook: \`${item.playbook_id}\``)
      if (item.chart.unit) metaParts.push(`Unit: \`${item.chart.unit}\``)
      if (item.chart.source) metaParts.push(`Source: ${item.chart.source}`)
      if (metaParts.length > 0) {
        lines.push(`- ${metaParts.join(' · ')}`)
      }
      if (item.chart.categories.length > 0) {
        const first = item.chart.categories[0]
        const last = item.chart.categories[item.chart.categories.length - 1]
        lines.push(`- Coverage: \`${first} .. ${last}\` (${item.chart.categories.length} periods)`)
      }
      if (item.diagnostics.length > 0) {
        const diagNotes = item.diagnostics.map((d) => {
          const adf = formatDiagAdf(d).text
          const kpss = formatDiagKpss(d).text
          return `${d.series_name || d.filename}: \`${d.stationarity_verdict}\` (ADF p=${adf}, KPSS p=${kpss})`
        })
        lines.push(`- Diagnostics: ${diagNotes.join('; ')}`)
      }
      if (item.note.trim()) {
        lines.push('', item.note.trim())
      }
      if (item.chart.python_snippet?.trim()) {
        lines.push('', '```python', item.chart.python_snippet.trim(), '```')
      }
      lines.push('')
    } else {
      lines.push(`## CIT. ${num} — [${item.source}] ${item.title}`)
      const meta: string[] = [`Category: \`${item.category}\``]
      if (item.published_at) meta.push(`Published: \`${item.published_at}\``)
      if (item.country_tags.length > 0) meta.push(`Sovereigns: \`${item.country_tags.join(', ')}\``)
      lines.push(`- ${meta.join(' · ')}`)
      if (item.url) {
        lines.push(`- Source URL: ${item.url}`)
      }
      if (item.summary.trim()) {
        lines.push('', `> ${item.summary.trim()}`)
      }
      if (item.note.trim()) {
        lines.push('', item.note.trim())
      }
      lines.push('')
    }
  })

  return `${lines.join('\n').trim()}\n`
}

function exportPythonScript(): string {
  const title = dossierTitle.value.trim() || DEFAULT_TITLE
  const thesis = dossierSubtitle.value.trim()
  const importSet = new Set<string>(['from macroleak import MacroClient'])
  const sections: string[] = []

  items.value.forEach((item, idx) => {
    const num = String(idx + 1).padStart(2, '0')
    if (item.kind === 'chart') {
      const header: string[] = [`# === FIG. ${num}: ${item.chart.title} ===`]
      const contextBits: string[] = []
      if (item.country) contextBits.push(`country=${item.country}`)
      if (item.playbook_id) contextBits.push(`playbook=${item.playbook_id}`)
      contextBits.push(`report_id=${item.report_id}`)
      header.push(`# Context: ${contextBits.join(' | ')}`)
      if (item.chart.unit || item.chart.source) {
        header.push(`# Unit: ${item.chart.unit || '—'} | Source: ${item.chart.source || '—'}`)
      }
      for (const ds of item.datasets) {
        const argPairs = (ds.args ?? []).map((a) => `${a.key}=${JSON.stringify(a.value)}`).join(', ')
        header.push(
          `# Dataset: source=${JSON.stringify(ds.source || '')}, dataset=${JSON.stringify(ds.dataset || ds.filename)}${argPairs ? `, args={${argPairs}}` : ''}`,
        )
      }
      if (item.diagnostics.length > 0) {
        for (const d of item.diagnostics) {
          header.push(
            `# Diagnostic [${d.series_name || d.filename}]: verdict=${d.stationarity_verdict}, ADF_p=${formatDiagAdf(d).text}, KPSS_p=${formatDiagKpss(d).text}`,
          )
        }
      }
      if (item.note.trim()) {
        for (const nl of item.note.trim().split(/\r?\n/)) {
          header.push(`# Note: ${nl}`)
        }
      }

      const rawSnippet = (item.chart.python_snippet ?? '').trim()
      if (rawSnippet) {
        const parsed = cleanSnippetBody(rawSnippet)
        for (const imp of parsed.imports) {
          importSet.add(imp)
        }
        header.push(parsed.body || rawSnippet)
      } else if (item.datasets.length > 0 && item.datasets[0]?.dataset) {
        const primaryDs = item.datasets[0]
        const argsObj = Object.fromEntries((primaryDs.args ?? []).map((a) => [a.key, a.value]))
        header.push(
          `df_fig_${num} = client.get_dataset(${JSON.stringify(primaryDs.source || 'eurostat')}, ${JSON.stringify(primaryDs.dataset)}, params=${JSON.stringify(argsObj)})`,
          `print(f"FIG. ${num}: loaded {len(df_fig_${num})} observations")`,
        )
      } else if (item.playbook_id) {
        header.push(
          `report_fig_${num} = client.run_playbook(${JSON.stringify(item.playbook_id)}, country=${JSON.stringify(item.country || 'CZ')})`,
          `print(f"FIG. ${num}: {report_fig_${num}['title']}")`,
        )
      } else {
        header.push(
          `report_fig_${num} = client.get_report(${JSON.stringify(item.report_id)})`,
          `print(f"FIG. ${num}: {report_fig_${num}['title']}")`,
        )
      }
      sections.push(header.join('\n'))
    } else {
      const citLines: string[] = [
        `# === CIT. ${num}: [${item.source}] ${item.title} ===`,
        `# Published: ${item.published_at || '—'} | Category: ${item.category}`,
      ]
      if (item.url) citLines.push(`# URL: ${item.url}`)
      if (item.note.trim()) {
        for (const nl of item.note.trim().split(/\r?\n/)) {
          citLines.push(`# Note: ${nl}`)
        }
      }
      sections.push(citLines.join('\n'))
    }
  })

  const orderedImports = [
    'from macroleak import MacroClient',
    ...Array.from(importSet).filter((i) => i !== 'from macroleak import MacroClient').sort(),
  ]

  const docLines = [
    '"""',
    `${title}`,
    ...(thesis ? ['', thesis] : []),
    '',
    `Generated by Macroleak Dossier (${chartCount.value} figures, ${feedCount.value} central bank citations)`,
    `Timestamp: ${new Date().toISOString()}`,
    '"""',
  ]

  return [
    ...docLines,
    '',
    ...orderedImports,
    '',
    'client = MacroClient()',
    '',
    sections.length > 0
      ? sections.join('\n\n')
      : '# Pin charts from Workbench to populate reproducible MacroClient sections.',
    '',
  ].join('\n')
}

export function useDossier() {
  return {
    items,
    dossierCount,
    chartCount,
    feedCount,
    dossierTitle,
    dossierSubtitle,
    isChartPinned,
    isFeedPinned,
    togglePinChart,
    togglePinFeed,
    updateItemNote,
    moveItem,
    removeItem,
    clearDossier,
    exportMarkdown,
    exportPythonScript,
  }
}
