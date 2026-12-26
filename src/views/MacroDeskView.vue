<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, nextTick, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ReportColumn from '@/components/ReportColumn.vue'
import WorkbenchSidebar, {
  type SovereignCountryCode,
  type PlaybookHorizonCode,
  type SidebarReportItem,
} from '@/components/WorkbenchSidebar.vue'
import {
  listReports,
  getReport,
  deleteReport,
  type ReportSummary,
  type ReportDetail,
} from '@/api/reports'
import {
  FALLBACK_PLAYBOOKS,
  isPlaybookHorizonCode,
  isSovereignCountryCode,
  listPlaybooks,
  executePlaybook,
  resolvePlaybookDefaultHorizon,
  type PlaybookInfo,
  type PlaybookLanguage,
} from '@/api/playbooks'
import {
  getPayloadCacheHeader,
  setCacheBypassed,
  type CacheMode,
} from '@/api/cache'
import type { ChartHorizonPreset } from '@/charts/echarts/buildOption'

const route = useRoute()
const router = useRouter()

// =========================================================================
// Multi-Column Slide-View & Sync Lock State
// =========================================================================
interface WorkspaceColumn {
  id: string
  reportId: string | null
  country: SovereignCountryCode
  peers: SovereignCountryCode[] | null
  horizon: PlaybookHorizonCode
  horizonCustomized: boolean
  lastPlaybookId: string | null
  detailLoading: boolean
  detailError: string | null
  executingPlaybookId: string | null
}

let columnSeq = 1
const makeColumn = (
  init?: Partial<
    Pick<
      WorkspaceColumn,
      'country' | 'peers' | 'horizon' | 'horizonCustomized' | 'reportId' | 'lastPlaybookId'
    >
  >,
): WorkspaceColumn => ({
  id: `slide-${columnSeq++}`,
  reportId: init?.reportId ?? null,
  country: init?.country ?? 'CZ',
  peers: init?.peers ?? null,
  horizon: init?.horizon ?? '10y',
  horizonCustomized: init?.horizonCustomized ?? false,
  lastPlaybookId: init?.lastPlaybookId ?? null,
  detailLoading: false,
  detailError: null,
  executingPlaybookId: null,
})

const columns = ref<WorkspaceColumn[]>([makeColumn({ country: 'CZ', horizon: '10y' })])
const activeColumnId = ref<string>(columns.value[0]!.id)

const syncCrosshair = ref<boolean>(true)
const syncHorizonRebase = ref<boolean>(false)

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

const handleBroadcastChartView = (
  sourceColId: string,
  payload: {
    chartId: string
    chartIndex: number
    playbookId?: string | null
    reportId?: string | null
    panelGroup?: string | null
    horizon?: ChartHorizonPreset
    rebased?: boolean
  },
) => {
  if (!syncHorizonRebase.value || columns.value.length < 2) return
  for (const col of columns.value) {
    if (col.id === sourceColId) continue
    const comp = columnCompMap.get(col.id)
    comp?.applySyncedChartView(payload)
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
  peers?: SovereignCountryCode[] | null
  horizon?: PlaybookHorizonCode
}): WorkspaceColumn => {
  const refCol = opts?.afterColumnId
    ? columns.value.find((c) => c.id === opts.afterColumnId) ?? activeColumn.value
    : activeColumn.value
  const nextCountry = opts?.country ?? pickCompareCountry(refCol.country)
  const nextCol = makeColumn({
    country: nextCountry,
    peers: opts?.peers ?? null,
    horizon: opts?.horizon ?? refCol.horizon,
    horizonCustomized: Boolean(opts?.horizon) || refCol.horizonCustomized,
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
  return columns.value.find((c) => c.id === nextCol.id) ?? nextCol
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
// Sovereign Playbook Context (`M0` + `M1`..`M12`)
// =========================================================================
const M0_CEE_CODES = new Set<string>(['CZ', 'PL', 'HU', 'SK'])
const M0_NORDIC_CODES = new Set<string>(['SE', 'DK', 'NO'])
const M0_EA_CODES = new Set<string>([
  'EA',
  'DE',
  'FR',
  'IT',
  'ES',
  'NL',
  'AT',
  'BE',
  'FI',
  'IE',
  'PT',
  'GR',
])

const playbooks = ref<PlaybookInfo[]>(FALLBACK_PLAYBOOKS)
const selectedCountry = ref<SovereignCountryCode>('CZ')
const selectedPlaybookHorizon = ref<PlaybookHorizonCode>('10y')
const playbookLang = ref<PlaybookLanguage>('en')

const playbookError = ref<string | null>(null)
const reportCacheHeaders = ref<Record<string, string>>({})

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
  if (activeColumn.value.country !== code) {
    activeColumn.value.country = code
    activeColumn.value.peers = null
  }
}

const applyColumnHorizonUpdate = (sourceCol: WorkspaceColumn, horizon: PlaybookHorizonCode) => {
  sourceCol.horizon = horizon
  sourceCol.horizonCustomized = true
  if (sourceCol.id === activeColumnId.value) {
    selectedPlaybookHorizon.value = horizon
  }
  if (syncHorizonRebase.value && columns.value.length >= 2) {
    for (const peerCol of columns.value) {
      if (peerCol.id === sourceCol.id) continue
      peerCol.horizon = horizon
      peerCol.horizonCustomized = true
      const matched = getColumnMatchedPlaybook(peerCol)
      if (matched && !peerCol.executingPlaybookId) {
        void launchPlaybookForColumn(peerCol, matched, { horizon })
      }
    }
  }
}

const selectPlaybookHorizon = (horizon: PlaybookHorizonCode) => {
  selectedPlaybookHorizon.value = horizon
  applyColumnHorizonUpdate(activeColumn.value, horizon)
}

const effectivePeersForPlaybook = (
  pb: PlaybookInfo,
  country: SovereignCountryCode,
  preservedPeers?: readonly SovereignCountryCode[] | null,
): string[] => {
  const cleanPreserved = (preservedPeers ?? []).filter((p) => p !== country)
  if (pb.module_code === 'MATRIX' || pb.id === 'm0_regime_matrix') {
    if (cleanPreserved.length > 0) {
      return cleanPreserved.slice(0, 4)
    }
    let basket: SovereignCountryCode[]
    if (M0_CEE_CODES.has(country)) {
      basket = ['PL', 'DE', 'EA', 'US', 'CZ']
    } else if (M0_NORDIC_CODES.has(country)) {
      basket = ['SE', 'DK', 'DE', 'EA', 'US']
    } else if (M0_EA_CODES.has(country)) {
      basket = ['DE', 'FR', 'EA', 'US', 'IT']
    } else {
      basket = ['US', 'EA', 'DE', 'UK', 'JP']
    }
    return basket.filter((c) => c !== country).slice(0, 4)
  }
  if (cleanPreserved.length > 0) {
    return cleanPreserved
  }
  if (pb.module_code === 'M8' || pb.id === 'm8_competitiveness_bop') {
    return country === 'EA' ? ['DE'] : ['EA']
  }
  if (pb.module_code === 'M12' || pb.id === 'm12_tax_scale_tfp') {
    return country === 'DE' ? ['EA'] : ['DE']
  }
  return [country === 'EA' ? 'DE' : 'EA']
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
// Saved Reports & LRU Cache State
// =========================================================================
const MAX_CACHED_REPORTS = 24
const savedSummaries = ref<ReportSummary[]>([])
const reportCache = ref<Record<string, ReportDetail>>({})
const reportCacheOrder: string[] = []
const selectAbortControllersByCol = new Map<string, AbortController>()
const playbookControllersByCol = new Map<string, AbortController>()
const selectSeqByCol = new Map<string, number>()

const putReportInCache = (report: ReportDetail) => {
  const id = report.id
  const existingIdx = reportCacheOrder.indexOf(id)
  if (existingIdx >= 0) {
    reportCacheOrder.splice(existingIdx, 1)
  }
  reportCacheOrder.push(id)

  const next: Record<string, ReportDetail> = { ...reportCache.value, [id]: report }
  const activeIds = new Set(
    columns.value.map((c) => c.reportId).filter((r): r is string => Boolean(r)),
  )
  while (reportCacheOrder.length > MAX_CACHED_REPORTS) {
    const victimIdx = reportCacheOrder.findIndex((cid) => cid !== id && !activeIds.has(cid))
    if (victimIdx < 0) break
    const [victim] = reportCacheOrder.splice(victimIdx, 1)
    if (victim) {
      delete next[victim]
    }
  }
  reportCache.value = next
}

const isSidebarOpen = ref(typeof window !== 'undefined' ? window.innerWidth >= 768 : true)

const persistedIds = computed(() => new Set(savedSummaries.value.map((r) => r.id)))

const isPersistedReport = (id: string | null): boolean => {
  if (!id) return false
  return persistedIds.value.has(id)
}

const sidebarReports = computed<SidebarReportItem[]>(() =>
  savedSummaries.value.map((r) => ({
    id: r.id,
    title: r.title,
    date: r.date,
    deletable: true,
  })),
)

const getColumnSummary = (col: WorkspaceColumn): ReportSummary | null => {
  if (!col.reportId) return null
  return savedSummaries.value.find((r) => r.id === col.reportId) ?? null
}

const getColumnReport = (col: WorkspaceColumn): ReportDetail | null => {
  if (!col.reportId) return null
  return reportCache.value[col.reportId] ?? null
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
    const code = pb.module_code === 'MATRIX' ? 'M0' : pb.module_code
    return `${col.country} · ${code}`
  }
  const r = getColumnReport(col)
  if (r) {
    const clean = stripModulePrefix(r.title)
    return clean.length > 18 ? `${clean.slice(0, 18)}…` : clean
  }
  return `${col.country} · Empty`
}

const activeMatchedPlaybook = computed<PlaybookInfo | null>(() =>
  getColumnMatchedPlaybook(activeColumn.value),
)

const upsertReportInWorkspace = (report: ReportDetail) => {
  putReportInCache(report)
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
  opts?: {
    country?: SovereignCountryCode
    peers?: SovereignCountryCode[] | null
    horizon?: PlaybookHorizonCode
    overrideCacheMode?: CacheMode
  },
) => {
  if (col.executingPlaybookId) return
  if (opts?.country) {
    if (opts.country !== col.country && opts.peers === undefined) {
      col.peers = null
    }
    col.country = opts.country
  }
  if (opts?.peers !== undefined) {
    col.peers = opts.peers && opts.peers.length > 0 ? [...opts.peers] : null
  }
  if (opts?.horizon) {
    col.horizon = opts.horizon
    col.horizonCustomized = true
  } else if (!col.horizonCustomized && opts?.overrideCacheMode !== 'refresh') {
    col.horizon = resolvePlaybookDefaultHorizon(playbook, '10y')
  }
  if (col.id === activeColumnId.value) {
    selectedCountry.value = col.country
    selectedPlaybookHorizon.value = col.horizon
  }

  playbookError.value = null
  col.detailError = null
  col.executingPlaybookId = playbook.id
  isSidebarOpen.value = false

  playbookControllersByCol.get(col.id)?.abort()
  const controller = new AbortController()
  playbookControllersByCol.set(col.id, controller)

  try {
    const report = await executePlaybook(
      playbook.id,
      {
        country: col.country,
        peers: effectivePeersForPlaybook(playbook, col.country, col.peers),
        horizon: col.horizon,
        lang: playbookLang.value,
        persist: true,
        cache_mode: opts?.overrideCacheMode,
      },
      controller.signal,
    )
    recordReportCacheHeader(report.id, getPayloadCacheHeader(report))
    col.lastPlaybookId = playbook.id
    upsertReportInWorkspace(report)
    col.reportId = report.id
    isSidebarOpen.value = false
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

const resolvePreservedM0Peers = (
  sourceCol: WorkspaceColumn,
  targetCountry: SovereignCountryCode,
  emittedPeers?: SovereignCountryCode[],
): SovereignCountryCode[] => {
  const seen = new Set<SovereignCountryCode>()
  const out: SovereignCountryCode[] = []
  const push = (code: string | undefined) => {
    if (!code) return
    const up = code.trim().toUpperCase()
    if (isSovereignCountryCode(up) && up !== targetCountry && !seen.has(up)) {
      seen.add(up)
      out.push(up)
    }
  }

  // Keep source M0 anchor country first if drilling into one of its peer columns
  if (sourceCol.country !== targetCountry) {
    push(sourceCol.country)
  }
  for (const p of emittedPeers ?? []) {
    push(p)
  }
  const sourcePb = getColumnMatchedPlaybook(sourceCol)
  const fallbackPeers =
    sourceCol.peers ??
    (sourcePb ? effectivePeersForPlaybook(sourcePb, sourceCol.country) : [])
  for (const p of fallbackPeers) {
    push(p)
  }
  return out
}

const handleDrilldownPlaybook = (
  col: WorkspaceColumn,
  playbook: PlaybookInfo,
  country: SovereignCountryCode,
  horizon?: PlaybookHorizonCode,
  emittedPeers?: SovereignCountryCode[],
) => {
  const effectiveHorizon = horizon ?? col.horizon
  const preservedPeers = resolvePreservedM0Peers(col, country, emittedPeers)

  if (columns.value.length < 4) {
    const targetCol = addComparisonColumn({
      afterColumnId: col.id,
      country,
      peers: preservedPeers,
      horizon: effectiveHorizon,
    })
    void launchPlaybookForColumn(targetCol, playbook, {
      country,
      peers: preservedPeers,
      horizon: effectiveHorizon,
    })
    return
  }
  const colIdx = columns.value.findIndex((c) => c.id === col.id)
  const adjacent = [columns.value[colIdx + 1], columns.value[colIdx - 1]].filter(
    (c): c is WorkspaceColumn => Boolean(c),
  )
  const targetCol =
    adjacent.find((c) => getColumnMatchedPlaybook(c)?.id !== 'm0_regime_matrix') ??
    columns.value[colIdx + 1] ??
    columns.value[colIdx - 1] ??
    col
  activateColumn(targetCol.id, true)
  void launchPlaybookForColumn(targetCol, playbook, {
    country,
    peers: preservedPeers,
    horizon: effectiveHorizon,
  })
}

const refreshColumnPlaybook = (col: WorkspaceColumn) => {
  const pb = getColumnMatchedPlaybook(col)
  if (!pb) return
  void launchPlaybookForColumn(col, pb, { overrideCacheMode: 'refresh' })
}

const selectReportForColumn = async (
  col: WorkspaceColumn,
  id: string,
  allowUnlistedFetch = false,
) => {
  const seq = (selectSeqByCol.get(col.id) ?? 0) + 1
  selectSeqByCol.set(col.id, seq)

  selectAbortControllersByCol.get(col.id)?.abort()
  selectAbortControllersByCol.delete(col.id)

  col.reportId = id
  col.detailError = null
  col.lastPlaybookId = null
  isSidebarOpen.value = false

  if (reportCache.value[id]) return
  if (!allowUnlistedFetch && !persistedIds.value.has(id)) return

  const controller = new AbortController()
  selectAbortControllersByCol.set(col.id, controller)
  col.detailLoading = true
  try {
    const detail = await getReport(id, controller.signal)
    if (controller.signal.aborted) return
    recordReportCacheHeader(id, getPayloadCacheHeader(detail))
    upsertReportInWorkspace(detail)
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    if (selectSeqByCol.get(col.id) === seq) {
      col.detailError = err instanceof Error ? err.message : 'Unable to load the selected report.'
    }
  } finally {
    if (selectAbortControllersByCol.get(col.id) === controller) {
      selectAbortControllersByCol.delete(col.id)
    }
    if (selectSeqByCol.get(col.id) === seq) {
      col.detailLoading = false
    }
  }
}

const selectReport = (id: string) => {
  void selectReportForColumn(activeColumn.value, id, true)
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
    if (autoSelectNewest && newest && !activeColumn.value.reportId) {
      await selectReportForColumn(activeColumn.value, newest.id)
    }
  } catch {
    // Backend unavailable on initial load
  }
}

// =========================================================================
// Deep-Link Route Query Handler (`?playbook=...&country=...` or `?report=...`)
// =========================================================================
const readQueryString = (val: unknown): string | null => {
  if (typeof val === 'string' && val.trim()) return val.trim()
  if (Array.isArray(val) && typeof val[0] === 'string' && val[0].trim()) return val[0].trim()
  return null
}

const handleRoutePlaybookOrReportQuery = () => {
  const qReport = readQueryString(route.query.report)
  if (qReport) {
    void selectReportForColumn(activeColumn.value, qReport, true)
    return
  }

  const qPlaybook = readQueryString(route.query.playbook)
  if (!qPlaybook) return

  const qCountry = readQueryString(route.query.country)?.toUpperCase()
  if (qCountry && isSovereignCountryCode(qCountry)) {
    selectPlaybookCountry(qCountry)
  }
  const qHorizon = readQueryString(route.query.horizon)?.toLowerCase()
  if (qHorizon && isPlaybookHorizonCode(qHorizon)) {
    selectPlaybookHorizon(qHorizon)
  } else {
    activeColumn.value.horizonCustomized = false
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
  () => [route.query.playbook, route.query.country, route.query.horizon, route.query.report],
  () => {
    handleRoutePlaybookOrReportQuery()
  },
)

// =========================================================================
// URL Slide State Sync (`?s=m1_tot_rgdi:CZ:10y[:PL+DE],m1_tot_rgdi:DE:10y`)
// =========================================================================
let isRestoringFromUrl = false

const encodeSlidesQuery = (): string => {
  const parts: string[] = []
  for (const col of columns.value) {
    if (col.lastPlaybookId) {
      const peerSuffix =
        col.peers && col.peers.length > 0 ? `:${col.peers.join('+')}` : ''
      parts.push(`${col.lastPlaybookId}:${col.country}:${col.horizon}${peerSuffix}`)
    } else if (col.reportId) {
      parts.push(`rep:${col.reportId}`)
    }
  }
  return parts.join(',')
}

const syncSlidesToUrl = () => {
  if (isRestoringFromUrl) return
  const encoded = encodeSlidesQuery()
  const current = readQueryString(route.query.s) ?? ''
  if (encoded === current) return
  const nextQuery = { ...route.query }
  delete nextQuery.playbook
  delete nextQuery.report
  if (encoded) {
    nextQuery.s = encoded
  } else {
    delete nextQuery.s
  }
  void router.replace({ query: nextQuery })
}

watch(
  () =>
    columns.value
      .map(
        (c) =>
          `${c.id}|${c.lastPlaybookId ?? ''}|${c.reportId ?? ''}|${c.country}|${c.horizon}|${(c.peers ?? []).join('+')}`,
      )
      .join(';'),
  () => {
    syncSlidesToUrl()
  },
)

const restoreSlidesFromUrl = async (): Promise<boolean> => {
  const raw = readQueryString(route.query.s)
  if (!raw) return false
  const tokens = raw
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 4)
  if (tokens.length === 0) return false

  isRestoringFromUrl = true
  let hasRestored = false
  try {
    const builtCols: WorkspaceColumn[] = []
    type PendingRestoreAction =
      | { kind: 'report'; colId: string; repId: string }
      | {
          kind: 'playbook'
          colId: string
          pb: PlaybookInfo
          country: SovereignCountryCode
          peers: SovereignCountryCode[] | null
          horizon?: PlaybookHorizonCode
        }
    const pendingActions: PendingRestoreAction[] = []

    for (const tok of tokens) {
      if (tok.startsWith('rep:')) {
        const repId = tok.slice(4).trim()
        if (!repId) continue
        const col = makeColumn({
          country: selectedCountry.value,
          horizon: selectedPlaybookHorizon.value,
        })
        builtCols.push(col)
        pendingActions.push({ kind: 'report', colId: col.id, repId })
        continue
      }
      const [pbIdRaw, countryRaw, horizonRaw, peersRaw] = tok.split(':')
      const pbId = (pbIdRaw || '').trim().toLowerCase()
      const pb = playbooks.value.find(
        (p) => p.id.toLowerCase() === pbId || p.module_code.toLowerCase() === pbId,
      )
      if (!pb) continue
      const cCode = countryRaw?.trim().toUpperCase()
      const effCountry: SovereignCountryCode =
        cCode && isSovereignCountryCode(cCode)
          ? cCode
          : isSovereignCountryCode(pb.default_country)
            ? pb.default_country
            : selectedCountry.value
      const hasExplicitHorizon = Boolean(horizonRaw && isPlaybookHorizonCode(horizonRaw))
      const effHorizon: PlaybookHorizonCode = hasExplicitHorizon
        ? (horizonRaw!.trim().toLowerCase() as PlaybookHorizonCode)
        : resolvePlaybookDefaultHorizon(pb, '10y')
      const parsedPeers = peersRaw
        ? peersRaw
            .split(/[+-]/)
            .map((p) => p.trim().toUpperCase())
            .filter((p): p is SovereignCountryCode => isSovereignCountryCode(p) && p !== effCountry)
        : []
      const effPeers = parsedPeers.length > 0 ? parsedPeers : null

      const col = makeColumn({
        country: effCountry,
        peers: effPeers,
        horizon: effHorizon,
        horizonCustomized: hasExplicitHorizon,
        lastPlaybookId: pb.id,
      })
      builtCols.push(col)
      pendingActions.push({
        kind: 'playbook',
        colId: col.id,
        pb,
        country: effCountry,
        peers: effPeers,
        horizon: hasExplicitHorizon ? effHorizon : undefined,
      })
    }

    if (builtCols.length > 0) {
      columns.value = builtCols
      activeColumnId.value = columns.value[0]!.id
      selectedCountry.value = columns.value[0]!.country
      selectedPlaybookHorizon.value = columns.value[0]!.horizon
      hasRestored = true

      const tasks: Array<Promise<void>> = []
      for (const act of pendingActions) {
        const reactiveCol = columns.value.find((c) => c.id === act.colId)
        if (!reactiveCol) continue
        if (act.kind === 'report') {
          tasks.push(selectReportForColumn(reactiveCol, act.repId, true))
        } else {
          tasks.push(
            launchPlaybookForColumn(reactiveCol, act.pb, {
              country: act.country,
              peers: act.peers,
              horizon: act.horizon,
            }),
          )
        }
      }
      await Promise.allSettled(tasks)
      return true
    }
    return false
  } finally {
    isRestoringFromUrl = false
    if (hasRestored) {
      syncSlidesToUrl()
    }
  }
}

onMounted(async () => {
  setCacheBypassed(false)
  if (typeof window !== 'undefined') {
    mediaQuery = window.matchMedia('(min-width: 768px)')
    mediaQuery.addEventListener('change', handleMediaChange)
  }

  void loadPlaybooks()
  void loadSavedReports(false)

  const restored = await restoreSlidesFromUrl()
  if (!restored) {
    handleRoutePlaybookOrReportQuery()
  }
})

onBeforeUnmount(() => {
  for (const ctrl of playbookControllersByCol.values()) {
    ctrl.abort()
  }
  playbookControllersByCol.clear()
  for (const ctrl of selectAbortControllersByCol.values()) {
    ctrl.abort()
  }
  selectAbortControllersByCol.clear()
  if (mediaQuery) {
    mediaQuery.removeEventListener('change', handleMediaChange)
  }
})
</script>

<template>
  <div class="flex h-full w-full overflow-hidden bg-canvas text-ink-primary font-sans">
    <!-- Left Collapsible Workbench Navigator -->
    <WorkbenchSidebar
      v-model:open="isSidebarOpen"
      :playbooks="playbooks"
      :selected-country="selectedCountry"
      :selected-horizon="selectedPlaybookHorizon"
      :lang="playbookLang"
      :executing-playbook-id="activeColumn.executingPlaybookId"
      :active-playbook-id="activeMatchedPlaybook?.id ?? null"
      :reports="sidebarReports"
      :active-report-id="activeColumn.reportId"
      @update:selected-country="selectPlaybookCountry"
      @update:selected-horizon="selectPlaybookHorizon"
      @update:lang="(l) => (playbookLang = l)"
      @launch-playbook="launchPlaybook"
      @select-report="selectReport"
      @delete-report="handleDeleteReport"
    />

    <!-- Right Main Slide-View Workspace -->
    <main class="relative flex-1 min-w-0 h-full flex flex-col overflow-hidden bg-canvas">
      <!-- Left-Edge Re-Open Handle when Navigator Sidebar is Collapsed -->
      <button
        v-if="!isSidebarOpen"
        type="button"
        aria-label="Expand workbench sidebar"
        title="Open workbench navigator"
        @click="isSidebarOpen = true"
        class="absolute left-0 top-3 z-20 w-5 h-8 inline-flex items-center justify-center border border-l-0 border-strong bg-elevated hover:bg-subtle hover:border-accent text-ink-secondary hover:text-ink-primary transition cursor-pointer"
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

      <!-- Multi-Column Workbench Deck Toolbar: Open Column Tabs + Column Sync Lock Toggles -->
      <div
        v-if="columns.length >= 2"
        role="toolbar"
        aria-label="Multi-column comparison toolbar"
        class="shrink-0 z-30 bg-elevated border-b border-hairline px-3 py-1 flex flex-wrap items-center justify-between gap-2"
      >
        <div class="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0">
          <button
            v-for="col in columns"
            :key="`tab-${col.id}`"
            type="button"
            @click="activateColumn(col.id, true)"
            :class="[
              'px-2 py-0.5 border font-mono text-[10px] font-semibold transition cursor-pointer whitespace-nowrap shrink-0',
              col.id === activeColumnId
                ? 'bg-accent border-accent text-accent-ink'
                : 'bg-subtle border-hairline text-ink-secondary hover:border-strong hover:text-ink-primary',
            ]"
          >
            {{ getColumnShortLabel(col) }}
          </button>
        </div>

        <div class="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            :aria-pressed="syncCrosshair"
            title="Connect ECharts crosshair across all open comparison columns (GLOBAL_TIME_SYNC_GROUP)"
            @click="syncCrosshair = !syncCrosshair"
            :class="[
              'px-2 py-0.5 border font-mono text-[10px] inline-flex items-center gap-1.5 transition cursor-pointer select-none',
              syncCrosshair
                ? 'bg-subtle border-accent text-ink-primary font-semibold'
                : 'bg-elevated border-hairline text-ink-muted hover:border-strong hover:text-ink-primary',
            ]"
          >
            <span
              :class="[
                'uppercase tracking-[0.04em] text-[9.5px]',
                syncCrosshair ? 'text-accent-text' : 'text-ink-muted',
              ]"
            >
              {{ syncCrosshair ? 'ON' : 'OFF' }}
            </span>
            <span>Sync Crosshair</span>
          </button>

          <button
            type="button"
            :aria-pressed="syncHorizonRebase"
            title="Broadcast 5Y/10Y/Max horizon and Rebase to 100 toggles across open comparison columns"
            @click="syncHorizonRebase = !syncHorizonRebase"
            :class="[
              'px-2 py-0.5 border font-mono text-[10px] inline-flex items-center gap-1.5 transition cursor-pointer select-none',
              syncHorizonRebase
                ? 'bg-subtle border-accent text-ink-primary font-semibold'
                : 'bg-elevated border-hairline text-ink-muted hover:border-strong hover:text-ink-primary',
            ]"
          >
            <span
              :class="[
                'uppercase tracking-[0.04em] text-[9.5px]',
                syncHorizonRebase ? 'text-accent-text' : 'text-ink-muted',
              ]"
            >
              {{ syncHorizonRebase ? 'ON' : 'OFF' }}
            </span>
            <span>Sync Horizon &amp; Rebase</span>
          </button>
        </div>
      </div>

      <!-- Inline Error Banner -->
      <div
        v-if="playbookError"
        role="alert"
        class="ml-alert shrink-0 px-4 py-2 flex items-center justify-between gap-3 text-[12.5px]"
      >
        <span class="min-w-0 truncate">{{ playbookError }}</span>
        <button
          type="button"
          @click="playbookError = null"
          class="font-mono text-[11px] text-ink-muted hover:text-ink-primary bg-transparent border-none cursor-pointer shrink-0"
        >
          Dismiss
        </button>
      </div>

      <!-- Horizontal Slide-View Deck: Vertical Report Columns + 28px `+` Add Slide Rail -->
      <div
        ref="slideTrackEl"
        class="flex-1 min-h-0 flex overflow-x-auto overflow-y-hidden scroll-smooth bg-canvas"
      >
        <template v-for="(col, idx) in columns" :key="col.id">
          <!-- 5px Theme-Aware Diagonal-Hatched Divider Between Columns -->
          <div
            v-if="idx > 0"
            aria-hidden="true"
            class="ml-column-hatch w-[5px] shrink-0 h-full"
          ></div>

          <div
            :ref="(el) => setColumnElRef(col.id, el)"
            @dragover="onColumnDragOver(col.id, $event)"
            @drop="onColumnDrop(col.id, $event)"
            :class="[
              'h-full transition-[width,opacity]',
              columns.length === 1 ? 'flex-1 min-w-[340px]' : 'w-1/2 min-w-[500px] shrink-0',
              draggingColumnId === col.id ? 'opacity-55' : '',
              dragOverColumnId === col.id && draggingColumnId !== col.id
                ? 'ring-2 ring-inset ring-accent'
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
              :playbooks="playbooks"
              :saved-reports="sidebarReports"
              :compare-source-playbook="getCompareSourceForColumn(col).playbook"
              :compare-source-country="getCompareSourceForColumn(col).country"
              :is-streaming="false"
              :sync-crosshair="columns.length >= 2 && syncCrosshair"
              @activate="activateColumn(col.id, false)"
              @close="closeColumn(col.id)"
              @duplicate-compare="addComparisonColumn({ afterColumnId: col.id })"
              @refresh-playbook="refreshColumnPlaybook(col)"
              @retry-load="col.reportId && selectReportForColumn(col, col.reportId, true)"
              @broadcast-chart-view="(payload) => handleBroadcastChartView(col.id, payload)"
              @report-updated="upsertReportInWorkspace"
              @update:column-country="
                (c: SovereignCountryCode) => {
                  if (col.country !== c) {
                    col.country = c
                    col.peers = null
                  }
                  if (col.id === activeColumnId) selectedCountry = c
                }
              "
              @update:column-horizon="(h: PlaybookHorizonCode) => applyColumnHorizonUpdate(col, h)"
              @update:lang="(l: PlaybookLanguage) => (playbookLang = l)"
              @launch-playbook="
                ({
                  playbook,
                  country,
                  horizon,
                }: {
                  playbook: PlaybookInfo
                  country?: SovereignCountryCode
                  horizon?: PlaybookHorizonCode
                }) => launchPlaybookForColumn(col, playbook, { country, horizon })
              "
              @drilldown-playbook="
                ({
                  playbook,
                  country,
                  horizon,
                  peers,
                }: {
                  playbook: PlaybookInfo
                  country: SovereignCountryCode
                  horizon?: PlaybookHorizonCode
                  peers?: SovereignCountryCode[]
                }) => handleDrilldownPlaybook(col, playbook, country, horizon, peers)
              "
              @select-report="(repId) => selectReportForColumn(col, repId, true)"
              @column-drag-start="(ev) => onColumnDragStart(col.id, ev)"
              @column-drag-end="onColumnDragEnd"
            />
          </div>
        </template>

        <!-- 28px Right-Edge `+` Add Comparison Slide Strip -->
        <button
          type="button"
          aria-label="Add comparison slide column"
          title="Add side-by-side comparison column"
          @click="addComparisonColumn()"
          class="w-7 shrink-0 h-full flex items-start justify-center pt-3 border-l border-hairline bg-subtle hover:bg-elevated text-ink-muted hover:text-ink-primary transition cursor-pointer select-none"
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
          >
            <path d="M8 3.5v9M3.5 8h9" />
          </svg>
        </button>
      </div>
    </main>
  </div>
</template>
