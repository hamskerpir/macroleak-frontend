<script setup lang="ts">
import { ref, computed, defineAsyncComponent, onMounted, onBeforeUnmount, nextTick, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAlgebraModal } from '@/composables/useAlgebraModal'
import { useLanguage } from '@/composables/useLanguage'
import ReportColumn from '@/components/ReportColumn.vue'

const GossamerVeilBackground = defineAsyncComponent(
  () => import('@/components/background/GossamerVeilBackground.vue'),
)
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
  enrichPlaybookWithFallbacks,
  isPlaybookHorizonCode,
  isSovereignCountryCode,
  listPlaybooks,
  executePlaybook,
  resolvePlaybookDefaultHorizon,
  type ParameterSpec,
  type PlaybookInfo,
  type PlaybookParamValue,
} from '@/api/playbooks'
import {
  getPayloadCacheHeader,
  setCacheBypassed,
  type CacheMode,
} from '@/api/cache'
import {
  canHorizonZoomChart,
  computeCartesianAxis0RawExtent,
  prepareChartForView,
  type ChartHorizonPreset,
  type YAxisDomainOverride,
} from '@/charts/echarts/buildOption'

const route = useRoute()
const router = useRouter()
const { syncAlgebraContext } = useAlgebraModal()

// =========================================================================
// Multi-Column Slide-View & Sync Lock State
// =========================================================================
interface WorkspaceColumn {
  id: string
  reportId: string | null
  country: SovereignCountryCode
  peers: SovereignCountryCode[] | null
  params: Record<string, PlaybookParamValue>
  initialParamsOpen: boolean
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
      | 'country'
      | 'peers'
      | 'params'
      | 'initialParamsOpen'
      | 'horizon'
      | 'horizonCustomized'
      | 'reportId'
      | 'lastPlaybookId'
    >
  >,
): WorkspaceColumn => ({
  id: `slide-${columnSeq++}`,
  reportId: init?.reportId ?? null,
  country: init?.country ?? 'CZ',
  peers: init?.peers ? [...init.peers] : null,
  params: init?.params ? { ...init.params } : {},
  initialParamsOpen: init?.initialParamsOpen ?? false,
  horizon: init?.horizon ?? '15y',
  horizonCustomized: init?.horizonCustomized ?? false,
  lastPlaybookId: init?.lastPlaybookId ?? null,
  detailLoading: false,
  detailError: null,
  executingPlaybookId: null,
})

const LAST_COUNTRY_STORAGE_KEY = 'macroleak:last-country'
const readStoredLastCountry = (): SovereignCountryCode => {
  if (typeof window === 'undefined') return 'CZ'
  try {
    const raw = window.localStorage.getItem(LAST_COUNTRY_STORAGE_KEY)?.toUpperCase()
    return raw && isSovereignCountryCode(raw) ? raw : 'CZ'
  } catch {
    return 'CZ'
  }
}
const initialLastCountry = readStoredLastCountry()

const columns = ref<WorkspaceColumn[]>([makeColumn({ country: initialLastCountry, horizon: '15y' })])
const activeColumnId = ref<string>(columns.value[0]!.id)

const syncCrosshair = ref<boolean>(true)
const syncHorizonRebase = ref<boolean>(false)
const lockYScale = ref<boolean>(false)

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

const chartHorizonOverridesByCol = ref<Record<string, Record<number, ChartHorizonPreset>>>({})

const clearColumnChartHorizonOverrides = (colId: string) => {
  if (!(colId in chartHorizonOverridesByCol.value)) return
  const next = { ...chartHorizonOverridesByCol.value }
  delete next[colId]
  chartHorizonOverridesByCol.value = next
}

const recordColumnChartHorizonOverride = (
  col: WorkspaceColumn,
  payload: {
    chartId: string
    chartIndex: number
    playbookId?: string | null
    reportId?: string | null
    panelGroup?: string | null
    horizon: ChartHorizonPreset
  },
  isSourceCol: boolean,
) => {
  const rep = getColumnReport(col)
  if (!rep?.charts?.length) return

  let targetIndices: number[] = []
  if (isSourceCol) {
    targetIndices = [payload.chartIndex]
    const srcChart = rep.charts[payload.chartIndex]
    if (srcChart?.panel_group) {
      rep.charts.forEach((sib, sibIdx) => {
        if (
          sibIdx !== payload.chartIndex &&
          sib.panel_group === srcChart.panel_group &&
          canHorizonZoomChart(sib)
        ) {
          targetIndices.push(sibIdx)
        }
      })
    }
  } else {
    const targetPlaybookId = getColumnMatchedPlaybook(col)?.id ?? null
    const sourcePlaybookId = payload.playbookId ?? null
    const isSamePlaybookOrReport =
      payload.playbookId !== undefined
        ? sourcePlaybookId !== null && targetPlaybookId !== null
          ? sourcePlaybookId === targetPlaybookId
          : sourcePlaybookId === null &&
            targetPlaybookId === null &&
            Boolean(
              (payload.reportId && payload.reportId === rep.id) ||
                (payload.chartId && !/^(?:chart|fig)[-_]?\d+$/i.test(payload.chartId)),
            )
        : true
    const exactIdx =
      isSamePlaybookOrReport && payload.chartId
        ? rep.charts.findIndex((c) => c.id === payload.chartId)
        : -1
    const allIndices = rep.charts.map((_, i) => i)
    if (exactIdx >= 0) {
      const exactChart = rep.charts[exactIdx]
      targetIndices = exactChart?.panel_group
        ? allIndices.filter(
            (i) => i === exactIdx || rep.charts[i]?.panel_group === exactChart.panel_group,
          )
        : [exactIdx]
    } else {
      targetIndices = allIndices
    }
  }

  const nextColMap: Record<number, ChartHorizonPreset> = {
    ...chartHorizonOverridesByCol.value[col.id],
  }
  let changed = false
  for (const idx of targetIndices) {
    const chart = rep.charts[idx]
    if (!chart || !canHorizonZoomChart(chart)) continue
    if (nextColMap[idx] !== payload.horizon) {
      nextColMap[idx] = payload.horizon
      changed = true
    }
  }
  if (changed) {
    chartHorizonOverridesByCol.value = {
      ...chartHorizonOverridesByCol.value,
      [col.id]: nextColMap,
    }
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
  if (payload.horizon !== undefined) {
    const sourceCol = columns.value.find((c) => c.id === sourceColId)
    if (sourceCol) {
      recordColumnChartHorizonOverride(
        sourceCol,
        { ...payload, horizon: payload.horizon },
        true,
      )
    }
  }
  if (!syncHorizonRebase.value || columns.value.length < 2) return
  for (const col of columns.value) {
    if (col.id === sourceColId) continue
    if (payload.horizon !== undefined) {
      recordColumnChartHorizonOverride(col, { ...payload, horizon: payload.horizon }, false)
    }
    const comp = columnCompMap.get(col.id)
    comp?.applySyncedChartView(payload)
  }
}

const scrollToColumn = (colId: string) => {
  const track = slideTrackEl.value
  const el = columnElMap.get(colId)
  if (!el) return
  const isLast =
    columns.value.length > 1 && columns.value[columns.value.length - 1]?.id === colId
  if (isLast && track) {
    track.scrollTo({ left: track.scrollWidth, behavior: 'smooth' })
    return
  }
  el.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' })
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
  params?: Record<string, PlaybookParamValue>
  initialParamsOpen?: boolean
  reportId?: string | null
  lastPlaybookId?: string | null
  horizon?: PlaybookHorizonCode
}): WorkspaceColumn => {
  const refCol = opts?.afterColumnId
    ? columns.value.find((c) => c.id === opts.afterColumnId) ?? activeColumn.value
    : activeColumn.value
  const nextCountry = opts?.country ?? pickCompareCountry(refCol.country)
  const nextCol = makeColumn({
    country: nextCountry,
    peers: opts?.peers ?? null,
    params: opts?.params,
    initialParamsOpen: opts?.initialParamsOpen ?? false,
    reportId: opts?.reportId ?? null,
    lastPlaybookId: opts?.lastPlaybookId ?? null,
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
  clearColumnChartHorizonOverrides(colId)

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
// Sovereign Playbook Context (`M0` + `M1`..`M13`)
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
const selectedCountry = ref<SovereignCountryCode>(initialLastCountry)
const selectedPlaybookHorizon = ref<PlaybookHorizonCode>('15y')
const { lang: playbookLang, setLang: setGlobalLang } = useLanguage()

watch(
  [selectedCountry, playbookLang],
  ([country, lang]) => {
    syncAlgebraContext({ country, lang })
    try {
      window.localStorage.setItem(LAST_COUNTRY_STORAGE_KEY, country)
    } catch {
      // Ignore storage errors
    }
  },
  { immediate: true },
)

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
  clearColumnChartHorizonOverrides(sourceCol.id)
  if (sourceCol.id === activeColumnId.value) {
    selectedPlaybookHorizon.value = horizon
  }
  if (syncHorizonRebase.value && columns.value.length >= 2) {
    for (const peerCol of columns.value) {
      if (peerCol.id === sourceCol.id) continue
      peerCol.horizon = horizon
      peerCol.horizonCustomized = true
      clearColumnChartHorizonOverrides(peerCol.id)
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
): SovereignCountryCode[] => {
  const maxPeers = Math.max(
    1,
    typeof pb.max_peers === 'number'
      ? pb.max_peers
      : pb.module_code === 'MATRIX' || pb.id === 'm0_regime_matrix'
        ? 6
        : 1,
  )
  const cleanPreserved = (preservedPeers ?? []).filter((p) => p !== country)
  if (pb.module_code === 'MATRIX' || pb.id === 'm0_regime_matrix') {
    if (cleanPreserved.length > 0) {
      return cleanPreserved.slice(0, maxPeers)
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
    return basket.filter((c) => c !== country).slice(0, Math.min(4, maxPeers))
  }
  if (cleanPreserved.length > 0) {
    return cleanPreserved.slice(0, maxPeers)
  }
  if (pb.module_code === 'M8' || pb.id === 'm8_competitiveness_bop') {
    return [country === 'EA' ? 'DE' : 'EA']
  }
  if (pb.module_code === 'M12' || pb.id === 'm12_tax_scale_tfp') {
    return [country === 'DE' ? 'EA' : 'DE']
  }
  if (pb.module_code === 'M13' || pb.id === 'm13_income_inequality') {
    return [country === 'EA' ? 'DE' : 'EA']
  }
  return [country === 'EA' ? 'DE' : 'EA']
}

const getEffectiveColumnPeers = (col: WorkspaceColumn): SovereignCountryCode[] => {
  const pb = getColumnMatchedPlaybook(col)
  if (pb) {
    return effectivePeersForPlaybook(pb, col.country, col.peers)
  }
  return col.peers ? col.peers.filter((p) => p !== col.country) : []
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

const hasEmptyColumn = computed(() =>
  columns.value.some((col) => !getColumnReport(col) && !getColumnSummary(col)),
)

const getColumnMatchedPlaybook = (col: WorkspaceColumn): PlaybookInfo | null => {
  const r = getColumnReport(col)
  if (!r) return null
  if (col.lastPlaybookId) {
    const byLast = playbooks.value.find((p) => p.id === col.lastPlaybookId)
    if (byLast) return enrichPlaybookWithFallbacks(byLast)
  }
  const hay = `${r.kicker} ${r.title} ${r.prompt ?? ''}`.toLowerCase()
  const found =
    playbooks.value.find(
      (p) => hay.includes(p.id.toLowerCase()) || hay.includes(`[${p.module_code.toLowerCase()}]`),
    ) ?? null
  return found ? enrichPlaybookWithFallbacks(found) : null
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
    const pCount = Object.keys(col.params).length
    return pCount > 0 ? `${col.country} · ${code} (P·${pCount})` : `${col.country} · ${code}`
  }
  const r = getColumnReport(col)
  if (r) {
    const clean = stripModulePrefix(r.title)
    return clean.length > 18 ? `${clean.slice(0, 18)}…` : clean
  }
  return `${col.country} · Empty`
}

// =========================================================================
// Shared Cross-Column `Lock Y` Domain Computation
// =========================================================================
const normalizeUnitForLockY = (rawUnit: string | undefined): string =>
  (rawUnit || '').trim().toLowerCase().replace(/\s+/g, ' ')

const mapPlaybookHorizonToChartPreset = (horizon: PlaybookHorizonCode): ChartHorizonPreset => {
  if (horizon === '5y') return '5Y'
  if (horizon === '10y') return '10Y'
  if (horizon === '15y') return '15Y'
  return 'MAX'
}

const sharedYDomainsByColId = computed<Record<string, Record<number, YAxisDomainOverride>>>(() => {
  const result: Record<string, Record<number, YAxisDomainOverride>> = {}
  if (!lockYScale.value || columns.value.length < 2) {
    return result
  }

  interface BucketItem {
    colId: string
    chartIndex: number
    min: number
    max: number
    includesZeroAnchor: boolean
  }
  const buckets = new Map<string, BucketItem[]>()

  for (const col of columns.value) {
    const rep = getColumnReport(col)
    if (!rep?.charts?.length) continue
    const colOverrides = chartHorizonOverridesByCol.value[col.id]
    const colDefaultPreset = mapPlaybookHorizonToChartPreset(col.horizon)
    const diagnostics = rep.diagnostics_summary ?? []

    rep.charts.forEach((chart, chartIndex) => {
      const effectiveHorizon: ChartHorizonPreset = canHorizonZoomChart(chart)
        ? (colOverrides?.[chartIndex] ?? colDefaultPreset)
        : 'MAX'
      const visibleLayers = chart.default_visible_layers ?? []
      const preparedChart = prepareChartForView(
        chart,
        effectiveHorizon,
        false,
        diagnostics,
      ).chart
      const ext = computeCartesianAxis0RawExtent(preparedChart, visibleLayers)
      if (!ext) return
      const unitKey = normalizeUnitForLockY(chart.unit)
      const bucketKey = `${chartIndex}::${unitKey}`
      const list = buckets.get(bucketKey) ?? []
      list.push({
        colId: col.id,
        chartIndex,
        min: ext.min,
        max: ext.max,
        includesZeroAnchor: ext.includesZeroAnchor,
      })
      buckets.set(bucketKey, list)
    })
  }

  for (const entries of buckets.values()) {
    if (entries.length < 2) continue
    let rawMin = Infinity
    let rawMax = -Infinity
    let anyZeroAnchor = false
    for (const item of entries) {
      if (item.min < rawMin) rawMin = item.min
      if (item.max > rawMax) rawMax = item.max
      if (item.includesZeroAnchor) anyZeroAnchor = true
    }
    if (!Number.isFinite(rawMin) || !Number.isFinite(rawMax)) continue
    const span = rawMax - rawMin
    const pad = span > 1e-9 ? span * 0.05 : Math.max(Math.abs(rawMax) * 0.05, 1)
    const domainMin =
      anyZeroAnchor && rawMin >= 0 ? 0 : Number((rawMin - pad).toPrecision(12))
    const rawPaddedMax =
      anyZeroAnchor && rawMax <= 0 ? 0 : Number((rawMax + pad).toPrecision(12))
    const domainMax = rawPaddedMax > domainMin ? rawPaddedMax : domainMin + 1

    for (const item of entries) {
      const colDomains = result[item.colId] ?? {}
      colDomains[item.chartIndex] = { min: domainMin, max: domainMax }
      result[item.colId] = colDomains
    }
  }

  return result
})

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
    params?: Record<string, PlaybookParamValue>
    horizon?: PlaybookHorizonCode
    overrideCacheMode?: CacheMode
  },
) => {
  if (col.executingPlaybookId) return
  const switchingPlaybook = Boolean(col.lastPlaybookId && col.lastPlaybookId !== playbook.id)
  if (switchingPlaybook && opts?.params === undefined) {
    col.params = {}
    col.initialParamsOpen = false
  }
  if (opts?.params !== undefined) {
    col.params = { ...opts.params }
  }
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
    col.horizon = resolvePlaybookDefaultHorizon(playbook, '15y')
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
    const activeParams = Object.keys(col.params).length > 0 ? col.params : undefined
    const report = await executePlaybook(
      playbook.id,
      {
        country: col.country,
        peers: effectivePeersForPlaybook(playbook, col.country, col.peers),
        horizon: col.horizon,
        lang: playbookLang.value,
        params: activeParams,
        persist: true,
        cache_mode: opts?.overrideCacheMode,
      },
      controller.signal,
    )
    recordReportCacheHeader(report.id, getPayloadCacheHeader(report))
    col.lastPlaybookId = playbook.id
    upsertReportInWorkspace(report)
    clearColumnChartHorizonOverrides(col.id)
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

  if (col.reportId !== id) {
    clearColumnChartHorizonOverrides(col.id)
  }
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
      clearColumnChartHorizonOverrides(col.id)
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
    setGlobalLang(qLang)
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
// URL Slide State Sync (`?s=m6_yield_taylor:CZ:10y[:PL+DE][:~r_star=1.5]`)
// Preserves 100% backward compatibility with `?s=m6_yield_taylor:CZ:10y:r_...`
// =========================================================================
let isRestoringFromUrl = false

const serializeColumnParamsSegment = (
  params: Record<string, PlaybookParamValue>,
  pb: PlaybookInfo | null,
): string => {
  const entries = Object.entries(params)
  if (entries.length === 0) return ''
  const specByKey = new Map<string, ParameterSpec>(
    (pb?.parameter_specs ?? []).map((s) => [s.key, s]),
  )
  const pairs: string[] = []
  for (const [k, v] of entries.sort(([a], [b]) => a.localeCompare(b))) {
    if (!/^[A-Za-z0-9_]+$/.test(k)) continue
    const spec = specByKey.get(k)
    if (spec) {
      if (spec.kind === 'number' && Math.abs(Number(v) - Number(spec.default)) <= 1e-9) continue
      if (spec.kind === 'boolean' && Boolean(v) === Boolean(spec.default)) continue
      if (spec.kind === 'select' && String(v) === String(spec.default)) continue
    }
    const valToken =
      typeof v === 'boolean' ? (v ? '1' : '0') : String(v).replace(/[,:~+]/g, '')
    pairs.push(`${k}=${valToken}`)
  }
  return pairs.length > 0 ? `~${pairs.join('~')}` : ''
}

const parseColumnParamsSegment = (
  rawSeg: string,
  pb: PlaybookInfo,
): Record<string, PlaybookParamValue> => {
  const out: Record<string, PlaybookParamValue> = {}
  const enriched = enrichPlaybookWithFallbacks(pb)
  const specByKey = new Map<string, ParameterSpec>(
    (enriched.parameter_specs ?? []).map((s) => [s.key, s]),
  )
  const body = rawSeg.startsWith('~') ? rawSeg.slice(1) : rawSeg
  for (const item of body.split(/[~+]/)) {
    const eqIdx = item.indexOf('=')
    if (eqIdx <= 0) continue
    const key = item.slice(0, eqIdx).trim()
    const rawVal = item.slice(eqIdx + 1).trim()
    if (!key || !rawVal) continue
    const spec = specByKey.get(key)
    if (spec) {
      if (spec.kind === 'number') {
        const parsed = Number(rawVal)
        if (Number.isFinite(parsed)) {
          let clamped = parsed
          if (typeof spec.min_val === 'number' && clamped < spec.min_val) clamped = spec.min_val
          if (typeof spec.max_val === 'number' && clamped > spec.max_val) clamped = spec.max_val
          if (Math.abs(clamped - Number(spec.default)) > 1e-9) {
            out[key] = clamped
          }
        }
      } else if (spec.kind === 'boolean') {
        const b = rawVal === '1' || rawVal.toLowerCase() === 'true'
        if (b !== Boolean(spec.default)) {
          out[key] = b
        }
      } else if (!spec.options || spec.options.includes(rawVal)) {
        if (rawVal !== String(spec.default)) {
          out[key] = rawVal
        }
      }
    } else if (rawVal === 'true' || rawVal === 'false') {
      out[key] = rawVal === 'true'
    } else {
      const maybeNum = Number(rawVal)
      out[key] = Number.isFinite(maybeNum) ? maybeNum : rawVal
    }
  }
  return out
}

const encodeSlidesQuery = (): string => {
  const parts: string[] = []
  for (const col of columns.value) {
    if (col.lastPlaybookId) {
      const pb = playbooks.value.find((p) => p.id === col.lastPlaybookId) ?? null
      const peerSuffix =
        col.peers && col.peers.length > 0 ? `:${col.peers.join('+')}` : ''
      const paramSeg = serializeColumnParamsSegment(
        col.params,
        pb ? enrichPlaybookWithFallbacks(pb) : null,
      )
      const paramSuffix = paramSeg ? `:${paramSeg}` : ''
      parts.push(`${col.lastPlaybookId}:${col.country}:${col.horizon}${peerSuffix}${paramSuffix}`)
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
          `${c.id}|${c.lastPlaybookId ?? ''}|${c.reportId ?? ''}|${c.country}|${c.horizon}|${(c.peers ?? []).join('+')}|${JSON.stringify(c.params)}`,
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
          params: Record<string, PlaybookParamValue>
          horizon?: PlaybookHorizonCode
          legacyReportId?: string | null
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
      const segments = tok.split(':')
      const pbIdRaw = segments[0]
      const countryRaw = segments[1]
      const horizonRaw = segments[2]
      const extraSegments = segments.slice(3)

      const pbId = (pbIdRaw || '').trim().toLowerCase()
      const matchedRaw = playbooks.value.find(
        (p) => p.id.toLowerCase() === pbId || p.module_code.toLowerCase() === pbId,
      )
      if (!matchedRaw) continue
      const pb = enrichPlaybookWithFallbacks(matchedRaw)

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
        : resolvePlaybookDefaultHorizon(pb, '15y')

      let parsedPeers: SovereignCountryCode[] = []
      let parsedParams: Record<string, PlaybookParamValue> = {}
      let legacyReportId: string | null = null

      for (const seg of extraSegments) {
        const trimmed = seg.trim()
        if (!trimmed) continue
        if (trimmed.startsWith('~') || trimmed.includes('=')) {
          parsedParams = { ...parsedParams, ...parseColumnParamsSegment(trimmed, pb) }
        } else if (/^r_[A-Za-z0-9_-]{3,}$/.test(trimmed)) {
          legacyReportId = trimmed
        } else {
          const candidatePeers = trimmed
            .split(/[+-]/)
            .map((p) => p.trim().toUpperCase())
            .filter((p): p is SovereignCountryCode => isSovereignCountryCode(p) && p !== effCountry)
          if (candidatePeers.length > 0) {
            parsedPeers = candidatePeers
          }
        }
      }
      const effPeers = parsedPeers.length > 0 ? parsedPeers : null

      const col = makeColumn({
        country: effCountry,
        peers: effPeers,
        params: parsedParams,
        initialParamsOpen: Object.keys(parsedParams).length > 0,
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
        params: parsedParams,
        horizon: hasExplicitHorizon ? effHorizon : undefined,
        legacyReportId,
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
        } else if (act.legacyReportId && Object.keys(act.params).length === 0) {
          tasks.push(
            (async () => {
              await selectReportForColumn(reactiveCol, act.legacyReportId!, true)
              reactiveCol.lastPlaybookId = act.pb.id
              if (reactiveCol.detailError && !reportCache.value[act.legacyReportId!]) {
                reactiveCol.detailError = null
                await launchPlaybookForColumn(reactiveCol, act.pb, {
                  country: act.country,
                  peers: act.peers,
                  params: act.params,
                  horizon: act.horizon,
                })
              }
            })(),
          )
        } else {
          tasks.push(
            launchPlaybookForColumn(reactiveCol, act.pb, {
              country: act.country,
              peers: act.peers,
              params: act.params,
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

  void loadSavedReports(false)
  await loadPlaybooks()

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
      @launch-playbook="launchPlaybook"
      @select-report="selectReport"
      @delete-report="handleDeleteReport"
    />

    <!-- Right Main Slide-View Workspace -->
    <main class="relative flex-1 min-w-0 h-full flex flex-col overflow-hidden bg-canvas">
      <!-- Top Workspace Deck Toolbar: Sidebar Expand Button + Open Column Tabs + Multi-Column Sync Toggles -->
      <div
        role="toolbar"
        aria-label="Workbench workspace toolbar"
        class="shrink-0 z-30 bg-elevated border-b border-hairline py-1 px-2.5 flex flex-wrap items-center justify-between gap-2"
      >
        <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0">
          <!-- Inline Re-Open Handle when Navigator Sidebar is Collapsed (never overlapped by toolbar) -->
          <button
            v-if="!isSidebarOpen"
            type="button"
            aria-label="Expand workbench sidebar"
            title="Open workbench navigator"
            @click="isSidebarOpen = true"
            class="w-6 h-6 shrink-0 inline-flex items-center justify-center border border-strong bg-subtle hover:bg-elevated hover:border-accent text-ink-secondary hover:text-ink-primary transition cursor-pointer"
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

        <div v-if="columns.length >= 2" class="flex flex-wrap items-center gap-1.5 shrink-0">
          <template v-if="columns.length >= 2">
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

            <button
              type="button"
              :aria-pressed="lockYScale"
              title="Lock primary Y-axis scale across columns for matching chart panels & units (with 5% headroom)"
              @click="lockYScale = !lockYScale"
              :class="[
                'px-2 py-0.5 border font-mono text-[10px] inline-flex items-center gap-1.5 transition cursor-pointer select-none',
                lockYScale
                  ? 'bg-subtle border-accent text-ink-primary font-semibold'
                  : 'bg-elevated border-hairline text-ink-muted hover:border-strong hover:text-ink-primary',
              ]"
            >
              <span
                :class="[
                  'uppercase tracking-[0.04em] text-[9.5px]',
                  lockYScale ? 'text-accent-text' : 'text-ink-muted',
                ]"
              >
                {{ lockYScale ? 'ON' : 'OFF' }}
              </span>
              <span>Lock Y</span>
            </button>
          </template>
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
      <div class="relative flex-1 min-h-0 flex overflow-hidden bg-canvas">
        <GossamerVeilBackground v-if="hasEmptyColumn" />

        <div
          ref="slideTrackEl"
          class="relative z-10 flex-1 min-h-0 flex overflow-x-auto overflow-y-hidden scroll-smooth bg-transparent"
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
              'h-full overflow-hidden transition-[width,opacity]',
              columns.length === 1
                ? 'flex-1 min-w-[340px]'
                : 'w-[calc((100%-33px)/2)] min-w-[500px] shrink-0',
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
              :column-peers="getEffectiveColumnPeers(col)"
              :column-params="col.params"
              :initial-params-open="col.initialParamsOpen"
              :y-axis-domains-by-chart-index="sharedYDomainsByColId[col.id]"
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
              @launch-playbook="
                ({
                  playbook,
                  country,
                  horizon,
                  peers,
                  params,
                }: {
                  playbook: PlaybookInfo
                  country?: SovereignCountryCode
                  horizon?: PlaybookHorizonCode
                  peers?: SovereignCountryCode[]
                  params?: Record<string, PlaybookParamValue>
                }) => launchPlaybookForColumn(col, playbook, { country, horizon, peers, params })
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

        <!-- 28px Right-Edge `+` Add New Tab Strip (uses last selected country, defaults to CZ) -->
        <button
          type="button"
          :aria-label="
            playbookLang === 'ru'
              ? `Открыть новую вкладку (${selectedCountry})`
              : `Open new tab (${selectedCountry})`
          "
          :title="
            playbookLang === 'ru'
              ? `Новая вкладка (${selectedCountry})`
              : `New tab (${selectedCountry})`
          "
          @click="addComparisonColumn({ country: selectedCountry })"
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
      </div>
    </main>
  </div>
</template>
