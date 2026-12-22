<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, nextTick, watch } from 'vue'
import { useRoute } from 'vue-router'
import ReportColumn from '@/components/ReportColumn.vue'
import WorkbenchSidebar, {
  type SovereignCountryCode,
  type PeerComparatorCode,
  type PlaybookHorizonCode,
  type SidebarReportItem,
} from '@/components/WorkbenchSidebar.vue'
import {
  listReports,
  getReport,
  deleteReport,
  streamReport,
  type QueryArg,
  type ReportSummary,
  type ReportDetail,
  type StreamStage,
} from '@/api/reports'
import {
  FALLBACK_PLAYBOOKS,
  isSovereignCountryCode,
  listPlaybooks,
  executePlaybook,
  auditPlaybookReport,
  type PlaybookInfo,
  type PlaybookLanguage,
} from '@/api/playbooks'
import {
  getLastCacheHeader,
  setCacheBypassed,
  type CacheMode,
} from '@/api/cache'
import { useUsage } from '@/composables/useUsage'

const route = useRoute()
const { refresh: refreshUsage } = useUsage()

const H: Record<string, string> = {
  source: 'Data provider the request is routed to.',
  series_id: 'Unique identifier of the time series within the provider.',
  geo: 'Geographic area code (country or currency union).',
  frequency: 'Sampling interval of observations: A annual, Q quarterly, M monthly.',
  units:
    'Transformation applied: lin = level, pc1 = % change from a year ago, pch = % change from previous period.',
  aggregation:
    'How higher-frequency values are combined into the chosen frequency (avg, eop, sum).',
  start: 'First observation date included in the query.',
  end: 'Last observation date included in the query.',
  seasonal_adj: 'Whether seasonal patterns have been removed from the series (SA) or not (NSA).',
}

const makeArgs = (o: Record<string, string>): QueryArg[] =>
  Object.entries(o).map(([key, value]) => ({ key, value, help: H[key] || '' }))

const computeDiffs = (vals: number[]): Array<number | null> =>
  vals.map((v, i) => (i > 0 ? +(v - (vals[i - 1] ?? 0)).toFixed(1) : null))

const years = [
  '2014',
  '2015',
  '2016',
  '2017',
  '2018',
  '2019',
  '2020',
  '2021',
  '2022',
  '2023',
  '2024',
  '2025',
]

const cpiValues = [1.6, 0.1, 1.3, 2.1, 2.4, 1.8, 1.2, 4.7, 8.0, 4.1, 2.9, 2.7]
const cpiArgs = makeArgs({
  source: 'FRED',
  series_id: 'CPIAUCSL',
  geo: 'US',
  frequency: 'A',
  units: 'pc1',
  aggregation: 'avg',
  seasonal_adj: 'SA',
  start: '2014-01-01',
  end: '2025-12-31',
})

const gdpValues = [1.4, 2.0, 1.9, 2.6, 1.8, 1.6, -6.1, 5.9, 3.5, 0.4, 0.9, 1.3]
const gdpArgs = makeArgs({
  source: 'Eurostat',
  series_id: 'nama_10_gdp',
  geo: 'EA20',
  frequency: 'A',
  units: 'pch',
  seasonal_adj: 'NSA',
  start: '2014',
  end: '2025',
})

const unempValues = [6.2, 5.3, 4.9, 4.4, 3.9, 3.7, 8.1, 5.3, 3.6, 3.6, 4.0, 4.2]
const unempArgs = makeArgs({
  source: 'FRED',
  series_id: 'UNRATE',
  geo: 'US',
  frequency: 'A',
  units: 'lin',
  aggregation: 'avg',
  seasonal_adj: 'SA',
  start: '2014-01-01',
  end: '2025-12-31',
})

const baseReports: Record<'cpi' | 'gdp' | 'unemp', ReportDetail> = {
  cpi: {
    id: 'cpi',
    date: 'Today',
    kicker: 'Prices · United States',
    title: 'US consumer price inflation, 2014–2025',
    dek: 'Annual inflation stayed below 2.5% for most of the decade before peaking at 8.0% in 2022.',
    dataset: 'Consumer Price Index for All Urban Consumers',
    source: 'U.S. Bureau of Labor Statistics via FRED',
    unit: '%',
    args: cpiArgs,
    datasets: [
      {
        filename: 'us_cpi_inflation.csv',
        dataset: 'CPIAUCSL',
        title: 'Consumer Price Index for All Urban Consumers',
        source: 'U.S. Bureau of Labor Statistics via FRED',
        source_url: 'https://fred.stlouisfed.org/series/CPIAUCSL',
        unit: '%',
        csv_url: '',
        row_count: years.length,
        args: cpiArgs,
      },
    ],
    charts: [
      {
        id: 'cpi-level',
        title: 'CPI inflation, % change from a year earlier',
        chart_type: 'area',
        transform: 'yoy_pct',
        unit: '%',
        source: 'U.S. Bureau of Labor Statistics via FRED',
        dataset_filename: 'us_cpi_inflation.csv',
        categories: years,
        series: [{ name: 'US CPI inflation', type: 'area', data: cpiValues }],
      },
      {
        id: 'cpi-diff',
        title: 'Change in the inflation rate, percentage points',
        chart_type: 'bar',
        transform: 'pop_diff',
        unit: 'pp',
        source: 'U.S. Bureau of Labor Statistics via FRED',
        dataset_filename: 'us_cpi_inflation.csv',
        categories: years,
        series: [{ name: 'Annual change', type: 'bar', data: computeDiffs(cpiValues) }],
      },
    ],
    about: [
      'The Consumer Price Index measures the average change over time in prices paid by urban consumers for a market basket of goods and services.',
    ],
    analysis: [
      'Inflation averaged 1.6% between 2014 and 2020 before peaking at 8.0% in 2022 and easing toward 2.7% in 2025.',
    ],
  },
  gdp: {
    id: 'gdp',
    date: 'Yesterday',
    kicker: 'Output · Euro area',
    title: 'Euro area real GDP growth, 2014–2025',
    dek: 'Growth recovered quickly after the 2020 contraction, then slowed to below 1% in 2023 and 2024.',
    dataset: 'GDP and main components, chain-linked volumes',
    source: 'Eurostat',
    unit: '%',
    args: gdpArgs,
    datasets: [
      {
        filename: 'ea20_real_gdp.csv',
        dataset: 'nama_10_gdp',
        title: 'GDP and main components, chain-linked volumes',
        source: 'Eurostat',
        source_url: 'https://ec.europa.eu/eurostat/databrowser/view/nama_10_gdp/default/table',
        unit: '%',
        csv_url: '',
        row_count: years.length,
        args: gdpArgs,
      },
    ],
    charts: [
      {
        id: 'gdp-growth',
        title: 'Real GDP, % change from previous year',
        chart_type: 'area',
        transform: 'yoy_pct',
        unit: '%',
        source: 'Eurostat',
        dataset_filename: 'ea20_real_gdp.csv',
        categories: years,
        series: [{ name: 'Euro area (EA20)', type: 'area', data: gdpValues }],
      },
      {
        id: 'gdp-diff',
        title: 'Change in growth rate, percentage points',
        chart_type: 'bar',
        transform: 'pop_diff',
        unit: 'pp',
        source: 'Eurostat',
        dataset_filename: 'ea20_real_gdp.csv',
        categories: years,
        series: [{ name: 'Annual change', type: 'bar', data: computeDiffs(gdpValues) }],
      },
    ],
    about: [
      'Real gross domestic product measures the value of final goods and services produced in the euro area, adjusted for price changes using chain-linked volumes.',
    ],
    analysis: [
      'The 2020 contraction of 6.1% was followed by a 5.9% rebound in 2021, before growth slowed to 0.4% in 2023.',
    ],
  },
  unemp: {
    id: 'unemp',
    date: 'Nov 2',
    kicker: 'Labour · United States',
    title: 'US unemployment rate, 2014–2025',
    dek: 'Unemployment fell steadily to 3.7% by 2019, spiked in 2020 and returned to pre-pandemic lows by 2022.',
    dataset: 'Civilian Unemployment Rate',
    source: 'U.S. Bureau of Labor Statistics via FRED',
    unit: '%',
    args: unempArgs,
    datasets: [
      {
        filename: 'us_unemployment.csv',
        dataset: 'UNRATE',
        title: 'Civilian Unemployment Rate',
        source: 'U.S. Bureau of Labor Statistics via FRED',
        source_url: 'https://fred.stlouisfed.org/series/UNRATE',
        unit: '%',
        csv_url: '',
        row_count: years.length,
        args: unempArgs,
      },
    ],
    charts: [
      {
        id: 'unemp-level',
        title: 'Unemployment rate, % of labour force',
        chart_type: 'area',
        transform: 'level',
        unit: '%',
        source: 'U.S. Bureau of Labor Statistics via FRED',
        dataset_filename: 'us_unemployment.csv',
        categories: years,
        series: [{ name: 'US unemployment rate', type: 'area', data: unempValues }],
      },
      {
        id: 'unemp-diff',
        title: 'Annual change, percentage points',
        chart_type: 'bar',
        transform: 'pop_diff',
        unit: 'pp',
        source: 'U.S. Bureau of Labor Statistics via FRED',
        dataset_filename: 'us_unemployment.csv',
        categories: years,
        series: [{ name: 'Annual change', type: 'bar', data: computeDiffs(unempValues) }],
      },
    ],
    about: [
      'The unemployment rate is the number of unemployed people as a share of the labour force, based on the monthly Current Population Survey.',
    ],
    analysis: [
      'The labour market tightened rapidly after 2021, with a gradual rise since 2023 bringing the rate to 4.2%.',
    ],
  },
}

// =========================================================================
// Multi-Column Slide-View State
// =========================================================================
interface WorkspaceColumn {
  id: string
  reportId: string | null
  country: SovereignCountryCode
  peer: PeerComparatorCode
  horizon: PlaybookHorizonCode
  lastPlaybookId: string | null
  detailLoading: boolean
  detailError: string | null
  executingPlaybookId: string | null
  auditing: boolean
  auditError: string | null
}

let columnSeq = 1
const makeColumn = (
  init?: Partial<Pick<WorkspaceColumn, 'country' | 'peer' | 'horizon' | 'reportId' | 'lastPlaybookId'>>,
): WorkspaceColumn => ({
  id: `slide-${columnSeq++}`,
  reportId: init?.reportId ?? null,
  country: init?.country ?? 'CZ',
  peer: init?.peer ?? 'EA',
  horizon: init?.horizon ?? '10y',
  lastPlaybookId: init?.lastPlaybookId ?? null,
  detailLoading: false,
  detailError: null,
  executingPlaybookId: null,
  auditing: false,
  auditError: null,
})

const columns = ref<WorkspaceColumn[]>([makeColumn({ country: 'CZ', peer: 'EA', horizon: '10y' })])
const activeColumnId = ref<string>(columns.value[0]!.id)

const activeColumn = computed<WorkspaceColumn>(
  () => columns.value.find((c) => c.id === activeColumnId.value) ?? columns.value[0]!,
)

const slideTrackEl = ref<HTMLDivElement | null>(null)
const columnElMap = new Map<string, HTMLElement>()
const columnCompMap = new Map<string, InstanceType<typeof ReportColumn>>()

const setColumnElRef = (colId: string, el: unknown) => {
  if (el instanceof HTMLElement) {
    columnElMap.set(colId, el)
  } else {
    columnElMap.delete(colId)
  }
}

const setColumnCompRef = (colId: string, comp: unknown) => {
  if (comp && typeof comp === 'object' && 'resizeAllCharts' in comp) {
    columnCompMap.set(colId, comp as InstanceType<typeof ReportColumn>)
  } else {
    columnCompMap.delete(colId)
  }
}

const resizeAllColumnCharts = () => {
  for (const comp of columnCompMap.values()) {
    comp.resizeAllCharts()
  }
}

const scrollToColumn = (colId: string) => {
  const el = columnElMap.get(colId)
  el?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' })
}

const activateColumn = (colId: string, scrollIntoView = false) => {
  const col = columns.value.find((c) => c.id === colId)
  if (!col) return
  activeColumnId.value = col.id
  selectedCountry.value = col.country
  selectedPeer.value = col.peer
  selectedPlaybookHorizon.value = col.horizon
  if (scrollIntoView) {
    void nextTick(() => scrollToColumn(col.id))
  }
}

const pickCompareCountry = (sourceCountry: SovereignCountryCode): SovereignCountryCode => {
  if (sourceCountry === 'CZ') return 'DE'
  if (sourceCountry === 'DE') return 'EA'
  return 'DE'
}

const addComparisonColumn = (opts?: {
  afterColumnId?: string
  country?: SovereignCountryCode
  horizon?: PlaybookHorizonCode
}) => {
  const refCol = opts?.afterColumnId
    ? columns.value.find((c) => c.id === opts.afterColumnId) ?? activeColumn.value
    : activeColumn.value
  const nextCountry = opts?.country ?? pickCompareCountry(refCol.country)
  const nextPeer: PeerComparatorCode = nextCountry === 'EA' ? 'DE' : 'EA'
  const nextCol = makeColumn({
    country: nextCountry,
    peer: nextPeer,
    horizon: opts?.horizon ?? refCol.horizon,
  })

  if (opts?.afterColumnId) {
    const idx = columns.value.findIndex((c) => c.id === opts.afterColumnId)
    if (idx >= 0) {
      const copy = [...columns.value]
      copy.splice(idx + 1, 0, nextCol)
      columns.value = copy
    } else {
      columns.value = [...columns.value, nextCol]
    }
  } else {
    columns.value = [...columns.value, nextCol]
  }

  activateColumn(nextCol.id, false)
  void nextTick(() => {
    scrollToColumn(nextCol.id)
    resizeAllColumnCharts()
  })
}

const closeColumn = (colId: string) => {
  if (columns.value.length <= 1) return
  const idx = columns.value.findIndex((c) => c.id === colId)
  if (idx === -1) return

  const controller = playbookControllersByCol.get(colId)
  controller?.abort()
  playbookControllersByCol.delete(colId)

  const nextCols = columns.value.filter((c) => c.id !== colId)
  columns.value = nextCols
  if (activeColumnId.value === colId) {
    const fallback = nextCols[Math.min(idx, nextCols.length - 1)] ?? nextCols[0]!
    activateColumn(fallback.id, false)
  }
  void nextTick(() => resizeAllColumnCharts())
}

// Drag-and-Drop Column Reordering
const draggingColumnId = ref<string | null>(null)
const dragOverColumnId = ref<string | null>(null)

const onColumnDragStart = (colId: string, e: DragEvent) => {
  draggingColumnId.value = colId
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', `column:${colId}`)
  }
}

const onColumnDragOver = (targetColId: string, e: DragEvent) => {
  if (!draggingColumnId.value || draggingColumnId.value === targetColId) return
  e.preventDefault()
  if (e.dataTransfer) {
    e.dataTransfer.dropEffect = 'move'
  }
  dragOverColumnId.value = targetColId
}

const onColumnDrop = (targetColId: string, e: DragEvent) => {
  const fromId = draggingColumnId.value
  draggingColumnId.value = null
  dragOverColumnId.value = null
  if (!fromId || fromId === targetColId) return
  e.preventDefault()

  const fromIdx = columns.value.findIndex((c) => c.id === fromId)
  const toIdx = columns.value.findIndex((c) => c.id === targetColId)
  if (fromIdx === -1 || toIdx === -1) return

  const next = [...columns.value]
  const [moved] = next.splice(fromIdx, 1)
  if (moved) {
    next.splice(toIdx, 0, moved)
    columns.value = next
    void nextTick(() => resizeAllColumnCharts())
  }
}

const onColumnDragEnd = () => {
  draggingColumnId.value = null
  dragOverColumnId.value = null
}

// =========================================================================
// Sovereign Playbook Context (`M0` + `M1`..`M10`)
// =========================================================================
const DEFAULT_MATRIX_PEERS: SovereignCountryCode[] = ['CZ', 'PL', 'DE', 'EA', 'US']

const playbooks = ref<PlaybookInfo[]>(FALLBACK_PLAYBOOKS)
const selectedCountry = ref<SovereignCountryCode>('CZ')
const selectedPeer = ref<PeerComparatorCode>('EA')
const selectedPlaybookHorizon = ref<PlaybookHorizonCode>('10y')
const playbookLang = ref<PlaybookLanguage>('en')

const playbookError = ref<string | null>(null)
const slideTabsOpen = ref(false)
const reportCacheHeaders = ref<Record<string, string>>({})
const auditedReportIds = ref<Record<string, boolean>>({})

const recordReportCacheHeader = (reportId: string, header: string | null) => {
  if (header) {
    reportCacheHeaders.value = { ...reportCacheHeaders.value, [reportId]: header }
  } else if (reportId in reportCacheHeaders.value) {
    const next = { ...reportCacheHeaders.value }
    delete next[reportId]
    reportCacheHeaders.value = next
  }
}

const selectPlaybookCountry = (code: SovereignCountryCode) => {
  selectedCountry.value = code
  if (selectedPeer.value === code) {
    selectedPeer.value = code === 'EA' ? 'DE' : 'EA'
  }
  activeColumn.value.country = selectedCountry.value
  activeColumn.value.peer = selectedPeer.value
}

const selectPlaybookPeer = (peer: PeerComparatorCode) => {
  if (peer === selectedCountry.value) return
  selectedPeer.value = peer
  activeColumn.value.peer = peer
}

const selectPlaybookHorizon = (horizon: PlaybookHorizonCode) => {
  selectedPlaybookHorizon.value = horizon
  activeColumn.value.horizon = horizon
}

const effectivePeersForPlaybook = (
  pb: PlaybookInfo,
  country: SovereignCountryCode,
  peer: PeerComparatorCode,
): string[] => {
  if (pb.module_code === 'MATRIX' || pb.id === 'm0_regime_matrix') {
    const basePool = pb.default_peers?.length ? pb.default_peers : DEFAULT_MATRIX_PEERS
    const ordered: string[] = []
    if (peer && peer !== country) {
      ordered.push(peer)
    }
    for (const code of [...basePool, ...DEFAULT_MATRIX_PEERS]) {
      if (code !== country && !ordered.includes(code)) {
        ordered.push(code)
      }
      if (ordered.length >= 4) break
    }
    return ordered
  }
  const candidate = peer !== country ? peer : country === 'EA' ? 'DE' : 'EA'
  return [candidate]
}

const loadPlaybooks = async () => {
  try {
    const list = await listPlaybooks()
    if (list.length > 0) {
      playbooks.value = list
    }
  } catch {
    // Keep static FALLBACK_PLAYBOOKS when backend is offline
  }
}

// =========================================================================
// Reports, Command Bar & Streaming State
// =========================================================================
const savedSummaries = ref<ReportSummary[]>([])
const reportCache = ref<Record<string, ReportDetail>>({})
const localDemoReports = ref<ReportDetail[]>([baseReports.cpi, baseReports.gdp, baseReports.unemp])

const draft = ref('')
const loading = ref(false)
const streamStage = ref<StreamStage | null>(null)
const streamMessage = ref('')
const streamError = ref<string | null>(null)

let streamAbortController: AbortController | null = null
const playbookControllersByCol = new Map<string, AbortController>()
const selectSeqByCol = new Map<string, number>()

const stageLabels: Record<StreamStage, string> = {
  lookup: 'Source lookup',
  retrieve: 'Data retrieval',
  analyze: 'Analyzing',
  compose: 'Editorial composition',
}

const suggestions = [
  'German vs French real GDP growth since 2018',
  'US CPI inflation vs 10Y Treasury yield',
  'OECD unemployment rates: US, Euro area, Japan',
]

const isSidebarOpen = ref(typeof window !== 'undefined' ? window.innerWidth >= 768 : true)

const persistedIds = computed(() => new Set(savedSummaries.value.map((r) => r.id)))

const isPersistedReport = (id: string | null): boolean => {
  if (!id) return false
  if (persistedIds.value.has(id)) return true
  return !localDemoReports.value.some((d) => d.id === id)
}

const sidebarReports = computed<SidebarReportItem[]>(() => {
  const persisted: SidebarReportItem[] = savedSummaries.value.map((r) => ({
    id: r.id,
    title: r.title,
    date: r.date,
    deletable: true,
  }))
  const demos: SidebarReportItem[] = localDemoReports.value
    .filter((d) => !persistedIds.value.has(d.id))
    .map((d) => ({
      id: d.id,
      title: d.title,
      date: d.date,
      deletable: true,
    }))
  return [...persisted, ...demos]
})

const getColumnSummary = (col: WorkspaceColumn): ReportSummary | null => {
  if (!col.reportId) return null
  return (
    savedSummaries.value.find((r) => r.id === col.reportId) ??
    localDemoReports.value.find((r) => r.id === col.reportId) ??
    null
  )
}

const getColumnReport = (col: WorkspaceColumn): ReportDetail | null => {
  if (!col.reportId) return null
  const cached = reportCache.value[col.reportId]
  if (cached) return cached
  return localDemoReports.value.find((r) => r.id === col.reportId) ?? null
}

const getColumnMatchedPlaybook = (col: WorkspaceColumn): PlaybookInfo | null => {
  const r = getColumnReport(col)
  if (!r) return null
  if (col.lastPlaybookId) {
    const byLast = playbooks.value.find((p) => p.id === col.lastPlaybookId)
    if (byLast) return byLast
  }
  const hay = `${r.kicker} ${r.title} ${r.prompt ?? ''}`.toLowerCase()
  return (
    playbooks.value.find(
      (p) => hay.includes(p.id.toLowerCase()) || hay.includes(`[${p.module_code.toLowerCase()}]`),
    ) ?? null
  )
}

const getCompareSourceForColumn = (
  col: WorkspaceColumn,
): { playbook: PlaybookInfo | null; country: SovereignCountryCode | null } => {
  for (const other of columns.value) {
    if (other.id === col.id) continue
    const pb = getColumnMatchedPlaybook(other)
    if (pb) {
      return { playbook: pb, country: other.country }
    }
  }
  return { playbook: null, country: null }
}

const stripModulePrefix = (raw: string): string =>
  raw.replace(/^\s*(?:\[?(?:M\d+|MATRIX)\]?\s*[·:\-–—]?\s*)+/i, '').trim()

const getColumnShortLabel = (col: WorkspaceColumn): string => {
  const pb = getColumnMatchedPlaybook(col)
  if (pb) {
    const title = playbookLang.value === 'ru' ? pb.title_ru : pb.title
    const shortTitle = title.length > 16 ? `${title.slice(0, 16)}…` : title
    return `${col.country} · ${shortTitle}`
  }
  const r = getColumnReport(col)
  if (r) {
    const clean = stripModulePrefix(r.title)
    return clean.length > 18 ? `${clean.slice(0, 18)}…` : clean
  }
  return 'Empty'
}

const activeMatchedPlaybook = computed<PlaybookInfo | null>(() =>
  getColumnMatchedPlaybook(activeColumn.value),
)

const upsertReportInWorkspace = (report: ReportDetail) => {
  reportCache.value = { ...reportCache.value, [report.id]: report }
  const summary: ReportSummary = {
    id: report.id,
    date: report.date || 'Just now',
    created_at: report.created_at,
    kicker: report.kicker,
    title: report.title,
    dek: report.dek,
  }
  savedSummaries.value = [summary, ...savedSummaries.value.filter((r) => r.id !== report.id)]
}

const launchPlaybookForColumn = async (
  col: WorkspaceColumn,
  playbook: PlaybookInfo,
  opts?: { country?: SovereignCountryCode; overrideCacheMode?: CacheMode },
) => {
  if (col.executingPlaybookId || loading.value) return
  if (opts?.country) {
    col.country = opts.country
    if (col.peer === opts.country) {
      col.peer = opts.country === 'EA' ? 'DE' : 'EA'
    }
    if (col.id === activeColumnId.value) {
      selectedCountry.value = col.country
      selectedPeer.value = col.peer
    }
  }

  playbookError.value = null
  col.auditError = null
  col.detailError = null
  col.executingPlaybookId = playbook.id

  playbookControllersByCol.get(col.id)?.abort()
  const controller = new AbortController()
  playbookControllersByCol.set(col.id, controller)

  try {
    const report = await executePlaybook(
      playbook.id,
      {
        country: col.country,
        peers: effectivePeersForPlaybook(playbook, col.country, col.peer),
        horizon: col.horizon,
        lang: playbookLang.value,
        persist: true,
        cache_mode: opts?.overrideCacheMode,
      },
      controller.signal,
    )
    recordReportCacheHeader(report.id, getLastCacheHeader())
    col.lastPlaybookId = playbook.id
    upsertReportInWorkspace(report)
    col.reportId = report.id
    void loadSavedReports(false)
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    playbookError.value =
      err instanceof Error && err.message
        ? err.message
        : `Failed to execute playbook ${playbook.module_code}. Check that the backend server is running.`
  } finally {
    if (playbookControllersByCol.get(col.id) === controller) {
      playbookControllersByCol.delete(col.id)
    }
    col.executingPlaybookId = null
  }
}

const launchPlaybook = (playbook: PlaybookInfo) => {
  void launchPlaybookForColumn(activeColumn.value, playbook)
}

const refreshColumnPlaybook = (col: WorkspaceColumn) => {
  const pb = getColumnMatchedPlaybook(col)
  if (!pb) return
  void launchPlaybookForColumn(col, pb, { overrideCacheMode: 'refresh' })
}

const onColumnQuickSwitchCountry = (col: WorkspaceColumn, code: SovereignCountryCode) => {
  col.country = code
  if (col.peer === code) {
    col.peer = code === 'EA' ? 'DE' : 'EA'
  }
  if (col.id === activeColumnId.value) {
    selectedCountry.value = col.country
    selectedPeer.value = col.peer
  }
  const pb = getColumnMatchedPlaybook(col)
  if (pb) {
    void launchPlaybookForColumn(col, pb, { country: code })
  }
}

const runColumnEconometricAudit = async (col: WorkspaceColumn) => {
  const report = getColumnReport(col)
  if (!report || !isPersistedReport(report.id) || col.auditing) return

  col.auditError = null
  col.auditing = true
  try {
    const enriched = await auditPlaybookReport(report.id, { lang: playbookLang.value })
    upsertReportInWorkspace(enriched)
    auditedReportIds.value = { ...auditedReportIds.value, [enriched.id]: true }
    void refreshUsage()
  } catch (err) {
    col.auditError =
      err instanceof Error && err.message
        ? err.message
        : 'AI Econometric Audit failed. Check backend LLM configuration and retry.'
  } finally {
    col.auditing = false
  }
}

watch(draft, () => {
  if (streamError.value) {
    streamError.value = null
  }
})

const selectReportForColumn = async (col: WorkspaceColumn, id: string) => {
  const seq = (selectSeqByCol.get(col.id) ?? 0) + 1
  selectSeqByCol.set(col.id, seq)

  col.reportId = id
  col.detailError = null
  col.auditError = null
  col.lastPlaybookId = null

  if (reportCache.value[id]) return
  if (localDemoReports.value.some((r) => r.id === id)) return
  if (!persistedIds.value.has(id)) return

  col.detailLoading = true
  try {
    const detail = await getReport(id)
    reportCache.value = { ...reportCache.value, [id]: detail }
  } catch (err) {
    if (selectSeqByCol.get(col.id) === seq) {
      col.detailError = err instanceof Error ? err.message : 'Unable to load the selected report.'
    }
  } finally {
    if (selectSeqByCol.get(col.id) === seq) {
      col.detailLoading = false
    }
  }
}

const selectReport = (id: string) => {
  void selectReportForColumn(activeColumn.value, id)
}

const cancelStream = () => {
  streamAbortController?.abort()
  streamAbortController = null
  loading.value = false
  streamStage.value = null
  streamMessage.value = ''
}

const submit = async () => {
  const q = draft.value.trim()
  if (!q || loading.value) return

  const targetCol = activeColumn.value
  streamError.value = null
  playbookError.value = null
  loading.value = true
  streamStage.value = 'lookup'
  streamMessage.value = 'Searching macroeconomic datasets…'

  streamAbortController?.abort()
  const controller = new AbortController()
  streamAbortController = controller

  try {
    const report = await streamReport(
      q,
      ({ stage, message }) => {
        streamStage.value = stage
        streamMessage.value = message
      },
      controller.signal,
    )

    recordReportCacheHeader(report.id, getLastCacheHeader())
    targetCol.lastPlaybookId = null
    upsertReportInWorkspace(report)

    draft.value = ''
    streamStage.value = null
    streamMessage.value = ''
    targetCol.reportId = report.id
    void refreshUsage()
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return
    }
    streamError.value =
      err instanceof Error && err.message
        ? err.message
        : 'Unable to prepare report. Check that the backend service is running and try again.'
  } finally {
    if (streamAbortController === controller) {
      streamAbortController = null
    }
    loading.value = false
    streamStage.value = null
    streamMessage.value = ''
  }
}

const runSuggestionQuery = (query: string) => {
  draft.value = query
  void submit()
}

const handleDeleteReport = async (id: string) => {
  const beforeList = sidebarReports.value
  const deletedIdx = beforeList.findIndex((r) => r.id === id)

  if (persistedIds.value.has(id)) {
    try {
      await deleteReport(id)
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      if (!/404|not found/i.test(msg)) {
        activeColumn.value.detailError = msg || 'Failed to delete report from backend.'
        return
      }
    }
    savedSummaries.value = savedSummaries.value.filter((r) => r.id !== id)
    const nextCache = { ...reportCache.value }
    delete nextCache[id]
    reportCache.value = nextCache
  } else {
    localDemoReports.value = localDemoReports.value.filter((r) => r.id !== id)
  }

  for (const col of columns.value) {
    if (col.reportId === id) {
      const remaining = sidebarReports.value
      if (remaining.length > 0 && col.id === activeColumnId.value) {
        const nextIdx = Math.min(Math.max(deletedIdx, 0), remaining.length - 1)
        const nextItem = remaining[nextIdx]
        if (nextItem) {
          await selectReportForColumn(col, nextItem.id)
          continue
        }
      }
      col.reportId = null
      col.lastPlaybookId = null
    }
  }
}

watch(isSidebarOpen, () => {
  void nextTick(() => {
    resizeAllColumnCharts()
  })
})

let mediaQuery: MediaQueryList | null = null
const handleMediaChange = (e: MediaQueryListEvent | MediaQueryList) => {
  isSidebarOpen.value = e.matches
}

const loadSavedReports = async (autoSelectNewest = false) => {
  try {
    const list = await listReports()
    savedSummaries.value = list
    const newest = list[0]
    if (
      autoSelectNewest &&
      newest &&
      !activeColumn.value.reportId &&
      !loading.value &&
      !draft.value.trim()
    ) {
      await selectReportForColumn(activeColumn.value, newest.id)
    }
  } catch {
    // Backend unavailable on initial load
  }
}

// =========================================================================
// Deep-Link Route Query Handler (`?playbook=<id>&country=...&horizon=...`)
// =========================================================================
const readQueryString = (val: unknown): string | null => {
  if (typeof val === 'string' && val.trim()) return val.trim()
  if (Array.isArray(val) && typeof val[0] === 'string' && val[0].trim()) return val[0].trim()
  return null
}

const handleRoutePlaybookQuery = () => {
  const qPlaybook = readQueryString(route.query.playbook)
  if (!qPlaybook) return

  const qCountry = readQueryString(route.query.country)?.toUpperCase()
  if (qCountry && isSovereignCountryCode(qCountry)) {
    selectPlaybookCountry(qCountry)
  }
  const qPeer = readQueryString(route.query.peer)?.toUpperCase()
  if (qPeer && isSovereignCountryCode(qPeer)) {
    selectPlaybookPeer(qPeer)
  }
  const qHorizon = readQueryString(route.query.horizon)?.toLowerCase()
  if (qHorizon && ['5y', '10y', '15y', 'max'].includes(qHorizon)) {
    selectPlaybookHorizon(qHorizon as PlaybookHorizonCode)
  }
  const qLang = readQueryString(route.query.lang)?.toLowerCase()
  if (qLang === 'en' || qLang === 'ru') {
    playbookLang.value = qLang
  }

  const targetLower = qPlaybook.toLowerCase()
  const matched = playbooks.value.find(
    (p) => p.id.toLowerCase() === targetLower || p.module_code.toLowerCase() === targetLower,
  )
  if (matched) {
    void launchPlaybook(matched)
  }
}

watch(
  () => [route.query.playbook, route.query.country, route.query.horizon],
  () => {
    handleRoutePlaybookQuery()
  },
)

onMounted(() => {
  setCacheBypassed(false)
  if (typeof window !== 'undefined') {
    mediaQuery = window.matchMedia('(min-width: 768px)')
    mediaQuery.addEventListener('change', handleMediaChange)
  }

  void loadPlaybooks()
  void loadSavedReports(false)
  handleRoutePlaybookQuery()
})

onBeforeUnmount(() => {
  streamAbortController?.abort()
  for (const ctrl of playbookControllersByCol.values()) {
    ctrl.abort()
  }
  playbookControllersByCol.clear()
  if (mediaQuery) {
    mediaQuery.removeEventListener('change', handleMediaChange)
  }
})
</script>

<template>
  <div class="flex h-full w-full overflow-hidden bg-white text-black font-sans">
    <!-- Left Collapsible Workbench Navigator -->
    <WorkbenchSidebar
      v-model:open="isSidebarOpen"
      :playbooks="playbooks"
      :selected-country="selectedCountry"
      :selected-peer="selectedPeer"
      :selected-horizon="selectedPlaybookHorizon"
      :lang="playbookLang"
      :executing-playbook-id="activeColumn.executingPlaybookId"
      :active-playbook-id="activeMatchedPlaybook?.id ?? null"
      :reports="sidebarReports"
      :active-report-id="activeColumn.reportId"
      @update:selected-country="selectPlaybookCountry"
      @update:selected-peer="selectPlaybookPeer"
      @update:selected-horizon="selectPlaybookHorizon"
      @update:lang="(l) => (playbookLang = l)"
      @launch-playbook="launchPlaybook"
      @select-report="selectReport"
      @delete-report="handleDeleteReport"
    />

    <!-- Right Main Slide-View Workspace -->
    <main class="relative flex-1 min-w-0 h-full flex flex-col overflow-hidden bg-white">
      <!-- Subtle Left-Edge Re-Open Handle when Navigator Sidebar is Collapsed -->
      <button
        v-if="!isSidebarOpen"
        type="button"
        aria-label="Expand workbench sidebar"
        title="Open workbench navigator"
        @click="isSidebarOpen = true"
        class="absolute left-0 top-3 z-20 w-5 h-9 inline-flex items-center justify-center rounded-r-md border border-l-0 border-border-gray bg-white/95 hover:bg-warm-white hover:border-smoke text-stone-gray hover:text-black shadow-xs transition cursor-pointer"
      >
        <svg
          aria-hidden="true"
          width="11"
          height="11"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M6 3.5L10.5 8L6 12.5" />
        </svg>
      </button>

      <!-- Collapsed Hover-Reveal Slide Tabs Divider (sits directly under global navbar) -->
      <div
        v-if="columns.length > 1"
        class="relative shrink-0 z-30"
        @mouseenter="slideTabsOpen = true"
        @mouseleave="slideTabsOpen = false"
      >
        <!-- Resting 6px Divider Strip -->
        <div
          aria-label="Show open slide tabs"
          class="h-[6px] w-full bg-warm-white/90 hover:bg-sand border-b border-border-gray/70 flex items-center justify-center transition-colors cursor-default"
        >
          <span
            aria-hidden="true"
            class="w-10 h-[2px] rounded-full bg-silver/90"
          ></span>
        </div>

        <!-- Hover-Revealed Slide Tabs Drawer -->
        <div
          v-show="slideTabsOpen"
          class="absolute top-0 inset-x-0 bg-white/95 backdrop-blur-xs border-b border-border-gray shadow-sm px-3 py-1.5 flex items-center gap-1.5 overflow-x-auto"
        >
          <button
            v-for="col in columns"
            :key="`tab-${col.id}`"
            type="button"
            @click="
              () => {
                activateColumn(col.id, true)
                slideTabsOpen = false
              }
            "
            :class="[
              'px-2 py-1 rounded-md border font-mono text-[10px] font-semibold transition cursor-pointer whitespace-nowrap shrink-0',
              col.id === activeColumnId
                ? 'bg-black border-black text-white'
                : 'bg-white border-border-gray text-graphite hover:border-smoke hover:text-black',
            ]"
          >
            {{ getColumnShortLabel(col) }}
          </button>
        </div>
      </div>

      <!-- Inline Streaming Progress Bar -->
      <div
        v-if="loading"
        aria-live="polite"
        role="status"
        class="shrink-0 border-b border-border-gray bg-sand/70 px-4 py-1.5 flex items-center justify-between gap-3 text-[12px]"
      >
        <div class="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            class="inline-block w-2 h-2 rounded-full bg-chart-cobalt animate-pulse shrink-0"
          ></span>
          <span
            v-if="streamStage"
            class="font-mono text-[10.5px] uppercase tracking-[0.06em] text-graphite font-semibold shrink-0"
          >
            {{ stageLabels[streamStage] }}
          </span>
          <span class="text-charcoal truncate">
            {{ streamMessage || 'Preparing macroeconomic report…' }}
          </span>
        </div>
        <button
          type="button"
          @click="cancelStream"
          class="shrink-0 px-2 py-0.5 rounded border border-silver bg-white hover:bg-warm-white font-mono text-[10.5px] font-medium text-charcoal cursor-pointer transition"
        >
          Cancel
        </button>
      </div>

      <!-- Inline Error Banner -->
      <div
        v-if="playbookError || streamError"
        role="alert"
        class="shrink-0 border-b border-chart-vermilion/35 bg-[#fff5f3] px-4 py-2 flex items-center justify-between gap-3 text-[12.5px] text-charcoal"
      >
        <span class="min-w-0 truncate">{{ playbookError || streamError }}</span>
        <div class="flex items-center gap-2 shrink-0">
          <button
            v-if="streamError && draft.trim()"
            type="button"
            @click="submit"
            class="font-mono text-[11px] font-semibold underline text-black bg-transparent border-none cursor-pointer"
          >
            Retry
          </button>
          <button
            type="button"
            @click="
              () => {
                playbookError = null
                streamError = null
              }
            "
            class="font-mono text-[11px] text-stone-gray hover:text-black bg-transparent border-none cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      </div>

      <!-- Horizontal Slide-View Deck: Vertical Report Columns + 1/10-Width `+` Add Slide Rail -->
      <div
        ref="slideTrackEl"
        class="flex-1 min-h-0 flex overflow-x-auto overflow-y-hidden scroll-smooth bg-warm-white/40"
      >
        <template v-for="(col, idx) in columns" :key="col.id">
          <!-- 5px Gray Diagonal-Hatched Divider Between Columns (top-left to bottom-right stripes) -->
          <div
            v-if="idx > 0"
            aria-hidden="true"
            class="w-[5px] shrink-0 h-full"
            style="
              background-color: #e6e6e4;
              background-image: repeating-linear-gradient(
                45deg,
                #d2d2cf 0px,
                #d2d2cf 1.5px,
                transparent 1.5px,
                transparent 4.5px
              );
            "
          ></div>

          <div
            :ref="(el) => setColumnElRef(col.id, el)"
            @dragover="onColumnDragOver(col.id, $event)"
            @drop="onColumnDrop(col.id, $event)"
            :class="[
              'h-full shrink-0 transition-[width,opacity]',
              columns.length === 1 ? 'w-[90%] min-w-[340px]' : 'w-[45%] min-w-[520px]',
              draggingColumnId === col.id ? 'opacity-55' : '',
              dragOverColumnId === col.id && draggingColumnId !== col.id
                ? 'ring-2 ring-inset ring-black'
                : '',
            ]"
          >
            <ReportColumn
              :ref="(comp) => setColumnCompRef(col.id, comp)"
              :column-id="col.id"
              :column-index="idx"
              :column-count="columns.length"
              :is-active="col.id === activeColumnId"
              :report="getColumnReport(col)"
              :summary="getColumnSummary(col)"
              :detail-loading="col.detailLoading"
              :detail-error="col.detailError"
              :executing-playbook-id="col.executingPlaybookId"
              :matched-playbook="getColumnMatchedPlaybook(col)"
              :column-country="col.country"
              :column-horizon="col.horizon"
              :lang="playbookLang"
              :cache-header="col.reportId ? reportCacheHeaders[col.reportId] ?? null : null"
              :is-persisted="isPersistedReport(col.reportId)"
              :auditing="col.auditing"
              :audit-error="col.auditError"
              :is-audited="Boolean(col.reportId && auditedReportIds[col.reportId])"
              :playbooks="playbooks"
              :saved-reports="sidebarReports"
              :compare-source-playbook="getCompareSourceForColumn(col).playbook"
              :compare-source-country="getCompareSourceForColumn(col).country"
              :suggestions="suggestions"
              :is-streaming="loading"
              @activate="activateColumn(col.id, false)"
              @close="closeColumn(col.id)"
              @duplicate-compare="addComparisonColumn({ afterColumnId: col.id })"
              @quick-switch-country="(code) => onColumnQuickSwitchCountry(col, code)"
              @refresh-playbook="refreshColumnPlaybook(col)"
              @run-audit="runColumnEconometricAudit(col)"
              @retry-load="col.reportId && selectReportForColumn(col, col.reportId)"
              @launch-playbook="
                ({ playbook, country }) => launchPlaybookForColumn(col, playbook, { country })
              "
              @select-report="(repId) => selectReportForColumn(col, repId)"
              @run-suggestion="
                (q) => {
                  activateColumn(col.id, false)
                  runSuggestionQuery(q)
                }
              "
              @column-drag-start="(ev) => onColumnDragStart(col.id, ev)"
              @column-drag-end="onColumnDragEnd"
            />
          </div>
        </template>

        <!-- Right 1/10-Width `+` Add Comparison Slide Rail -->
        <button
          type="button"
          aria-label="Add comparison slide column"
          title="Add a new side-by-side comparison column"
          @click="addComparisonColumn()"
          class="w-[10%] min-w-[76px] max-w-[140px] shrink-0 h-full flex flex-col items-center justify-center gap-2 border-l border-dashed border-silver bg-warm-white/60 hover:bg-sand/80 hover:border-black text-stone-gray hover:text-black transition cursor-pointer group select-none"
        >
          <span
            aria-hidden="true"
            class="w-10 h-10 rounded-full border border-silver bg-white group-hover:border-black group-hover:bg-black group-hover:text-white flex items-center justify-center text-[22px] font-light leading-none transition shadow-2xs"
          >
            +
          </span>
          <span class="font-mono text-[10px] uppercase tracking-[0.08em] font-semibold">
            Compare
          </span>
        </button>
      </div>
    </main>
  </div>
</template>
