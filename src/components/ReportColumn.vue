<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, nextTick, watch, defineAsyncComponent } from 'vue'
import * as echarts from '@/charts/echarts/echarts'
import AppBadge, { type AppBadgeTone } from '@/components/AppBadge.vue'
import AppButton from '@/components/AppButton.vue'
import ChartLayersControl from '@/components/ChartLayersControl.vue'
import AppCard from '@/components/ui/AppCard.vue'
import AppLayerToggleRow from '@/components/ui/AppLayerToggleRow.vue'
import AppOptionGroup from '@/components/ui/AppOptionGroup.vue'
import AppPinButton from '@/components/ui/AppPinButton.vue'
import AppSelect, {
  type AppSelectGroup,
  type AppSelectOption,
} from '@/components/ui/AppSelect.vue'
import { useTheme } from '@/composables/useTheme'
import { useDossier } from '@/composables/useDossier'
import {
  isObservablePlotCompatible,
  resolveDefaultRenderEngine,
  type ChartRenderEngine,
} from '@/charts/plotCompat'
import ReportLineagePanel from '@/components/ReportLineagePanel.vue'
import { buildHowToReadLines, type HowToReadLine } from '@/charts/howToRead'
import { formatDiagAdf, formatDiagKpss } from '@/utils/diagnosticsFormat'

const ChartLightboxModal = defineAsyncComponent(
  () => import('@/components/ChartLightboxModal.vue'),
)
const ObservablePlotChart = defineAsyncComponent(
  () => import('@/components/ObservablePlotChart.vue'),
)
import type {
  SovereignCountryCode,
  PlaybookHorizonCode,
  SidebarReportItem,
} from '@/components/WorkbenchSidebar.vue'
import type {
  ChartPayload,
  ReportDetail,
  ReportSummary,
  SeriesDiagnosticSummary,
} from '@/api/reports'
import {
  SOVEREIGN_COUNTRY_GROUPS,
  isSovereignCountryCode,
  type ParameterSpec,
  type PlaybookInfo,
  type PlaybookLanguage,
  type PlaybookParamValue,
} from '@/api/playbooks'
import {
  PLAYBOOK_DOMAINS,
  PLAYBOOK_HORIZONS,
  mergePlaybooksMap,
} from '@/constants/playbookDomains'
import { parseCacheHeader, type ParsedCacheBadge } from '@/api/cache'
import { computeWaterfallBridgeSteps } from '@/charts/echarts/customSeries'
import {
  GLOBAL_TIME_SYNC_GROUP,
  buildChartOption,
  canHorizonZoomChart,
  canRebaseChart as checkCanRebaseChart,
  canShowVisualCues,
  canSpreadFillChart,
  canTrendRegimeChart,
  isFanRole,
  isHeatmapChartPayload,
  isPrimarySeries,
  isScatterChartPayload,
  isTimeSeriesSyncEligible,
  isWaterfallChartPayload,
  prepareChartForView,
  registerCalendarCrosshairSync,
  resolveChartSyncGroupByIndex,
  resolveRightAxisUnit,
  unregisterCalendarCrosshairSync,
  type ChartHorizonPreset,
  type PreparedChartView,
  type YAxisDomainOverride,
} from '@/charts/echarts/buildOption'

const props = defineProps<{
  columnId: string
  columnIndex: number
  columnCount: number
  isActive: boolean
  report: ReportDetail | null
  summary: ReportSummary | null
  detailLoading: boolean
  detailError: string | null
  executingPlaybookId: string | null
  matchedPlaybook: PlaybookInfo | null
  columnCountry: SovereignCountryCode
  columnPeers?: SovereignCountryCode[]
  columnParams?: Record<string, PlaybookParamValue>
  initialParamsOpen?: boolean
  yAxisDomainsByChartIndex?: Record<number, YAxisDomainOverride>
  columnHorizon: PlaybookHorizonCode
  lang: PlaybookLanguage
  cacheHeader: string | null
  isPersisted: boolean
  playbooks: PlaybookInfo[]
  savedReports: SidebarReportItem[]
  /** Playbook from a neighbor column so a newly added slide offers 1-click country compare */
  compareSourcePlaybook: PlaybookInfo | null
  compareSourceCountry: SovereignCountryCode | null
  isStreaming: boolean
  syncCrosshair?: boolean
}>()

const emit = defineEmits<{
  (e: 'activate'): void
  (e: 'close'): void
  (e: 'duplicate-compare'): void
  (e: 'refresh-playbook'): void
  (e: 'retry-load'): void
  (
    e: 'launch-playbook',
    payload: {
      playbook: PlaybookInfo
      country?: SovereignCountryCode
      horizon?: PlaybookHorizonCode
      peers?: SovereignCountryCode[]
      params?: Record<string, PlaybookParamValue>
    },
  ): void
  (
    e: 'drilldown-playbook',
    payload: {
      playbook: PlaybookInfo
      country: SovereignCountryCode
      horizon?: PlaybookHorizonCode
      peers?: SovereignCountryCode[]
    },
  ): void
  (
    e: 'broadcast-chart-view',
    payload: {
      chartId: string
      chartIndex: number
      playbookId?: string | null
      reportId?: string | null
      panelGroup?: string | null
      horizon?: ChartHorizonPreset
      rebased?: boolean
    },
  ): void
  (e: 'report-updated', report: ReportDetail): void
  (e: 'update:columnCountry', country: SovereignCountryCode): void
  (e: 'update:columnHorizon', horizon: PlaybookHorizonCode): void
  (e: 'select-report', reportId: string): void
  (e: 'column-drag-start', event: DragEvent): void
  (e: 'column-drag-end'): void
}>()

const { theme, palette } = useTheme()
const { isChartPinned, togglePinChart } = useDossier()

const downloadingDataset = ref<string | null>(null)
const pickerCountry = ref<SovereignCountryCode>(props.columnCountry)
const savedReportsExpanded = ref(true)

watch(
  () => props.columnCountry,
  (next) => {
    pickerCountry.value = next
  },
)

const mergedPlaybooksById = computed(() => mergePlaybooksMap(props.playbooks))

const horizonGroupOptions = computed(() =>
  PLAYBOOK_HORIZONS.map((h) => ({
    value: h.code,
    label: h.label,
  })),
)

const horizonSelectOptions = computed<AppSelectOption[]>(() =>
  PLAYBOOK_HORIZONS.map((h) => ({
    value: h.code,
    label: h.label,
  })),
)

const countrySelectGroups = computed<AppSelectGroup[]>(() =>
  SOVEREIGN_COUNTRY_GROUPS.map((group) => ({
    id: group.id,
    label: props.lang === 'ru' ? group.labelRu : group.labelEn,
    options: group.countries.map((c) => ({
      value: c.code,
      code: c.code,
      label: props.lang === 'ru' ? c.nameRu : c.nameEn,
    })),
  })),
)

const moduleSelectGroups = computed<AppSelectGroup[]>(() =>
  PLAYBOOK_DOMAINS.map((domain) => ({
    id: domain.id,
    label: props.lang === 'ru' ? domain.labelRu : domain.labelEn,
    options: domain.items.map((item) => {
      const pb = mergedPlaybooksById.value.get(item.playbookId)
      return {
        value: item.playbookId,
        code: item.code,
        label:
          props.lang === 'ru'
            ? (pb?.title_ru ?? item.shortRu)
            : (pb?.title ?? item.shortEn),
      }
    }),
  })),
)

const handlePickerCountryChange = (next: SovereignCountryCode) => {
  pickerCountry.value = next
  emit('update:columnCountry', next)
}

const handleState3ModuleSelect = (nextId: string) => {
  const pb = mergedPlaybooksById.value.get(nextId)
  if (!pb || isRefreshingColumn.value || props.isStreaming) return
  emit('launch-playbook', {
    playbook: pb,
    country: props.columnCountry,
    horizon: props.columnHorizon,
  })
}

const handleState3CountrySelect = (rawCode: string) => {
  const nextCountry = rawCode as SovereignCountryCode
  emit('update:columnCountry', nextCountry)
  if (props.matchedPlaybook && !isRefreshingColumn.value && !props.isStreaming) {
    emit('launch-playbook', {
      playbook: props.matchedPlaybook,
      country: nextCountry,
      horizon: props.columnHorizon,
    })
  }
}

const handleState3HorizonSelect = (rawHorizon: string) => {
  const nextHorizon = rawHorizon as PlaybookHorizonCode
  emit('update:columnHorizon', nextHorizon)
  if (props.matchedPlaybook && !isRefreshingColumn.value && !props.isStreaming) {
    emit('launch-playbook', {
      playbook: props.matchedPlaybook,
      country: props.columnCountry,
      horizon: nextHorizon,
    })
  }
}

// =========================================================================
// Multi-Peer Basket Selector (`Peers [EA, DE ▾]`) & Model Parameters Strip
// =========================================================================
const enrichedMatchedPlaybook = computed<PlaybookInfo | null>(() => {
  if (!props.matchedPlaybook) return null
  return mergedPlaybooksById.value.get(props.matchedPlaybook.id) ?? props.matchedPlaybook
})

const maxPeersCount = computed<number>(() => {
  const pb = enrichedMatchedPlaybook.value
  if (!pb) return 1
  if (typeof pb.max_peers === 'number' && pb.max_peers >= 1) return pb.max_peers
  return pb.id === 'm0_regime_matrix' ? 6 : 1
})

const supportsMultiPeers = computed<boolean>(() => {
  const pb = enrichedMatchedPlaybook.value
  if (!pb) return false
  return Boolean(pb.requires_peers || maxPeersCount.value > 1)
})

const peersPopoverOpen = ref(false)
const peersPopoverWrapperEl = ref<HTMLElement | null>(null)
const draftPeers = ref<SovereignCountryCode[]>([])

const activeEffectivePeers = computed<SovereignCountryCode[]>(() => {
  const explicit = (props.columnPeers ?? []).filter((c) => c !== props.columnCountry)
  if (explicit.length > 0) {
    return explicit.slice(0, maxPeersCount.value)
  }
  const defaults = (enrichedMatchedPlaybook.value?.default_peers ?? [])
    .map((p) => p.trim().toUpperCase())
    .filter((p): p is SovereignCountryCode => isSovereignCountryCode(p) && p !== props.columnCountry)
  if (defaults.length > 0) {
    return defaults.slice(0, maxPeersCount.value)
  }
  return [props.columnCountry === 'EA' ? 'DE' : 'EA']
})

const peersButtonSummary = computed<string>(() => {
  const list = activeEffectivePeers.value
  if (list.length === 0) return '—'
  const maxShown = props.columnCount > 1 ? 2 : 3
  if (list.length <= maxShown) return list.join(', ')
  return `${list.slice(0, maxShown).join(', ')} +${list.length - maxShown}`
})

const peerSelectionGroups = computed(() =>
  SOVEREIGN_COUNTRY_GROUPS.map((group) => ({
    id: group.id,
    label: props.lang === 'ru' ? group.labelRu : group.labelEn,
    countries: group.countries.filter((c) => c.code !== props.columnCountry),
  })).filter((g) => g.countries.length > 0),
)

const togglePeersPopover = () => {
  if (isRefreshingColumn.value || props.isStreaming) return
  peersPopoverOpen.value = !peersPopoverOpen.value
  if (peersPopoverOpen.value) {
    draftPeers.value = [...activeEffectivePeers.value]
  }
}

const isPeerDraftChecked = (code: SovereignCountryCode): boolean =>
  draftPeers.value.includes(code)

const isPeerDraftDisabled = (code: SovereignCountryCode): boolean => {
  const checked = isPeerDraftChecked(code)
  if (checked) {
    return Boolean(enrichedMatchedPlaybook.value?.requires_peers && draftPeers.value.length <= 1)
  }
  return draftPeers.value.length >= maxPeersCount.value
}

const togglePeerInDraft = (code: SovereignCountryCode) => {
  if (code === props.columnCountry) return
  const exists = draftPeers.value.includes(code)
  if (exists) {
    if (enrichedMatchedPlaybook.value?.requires_peers && draftPeers.value.length <= 1) return
    draftPeers.value = draftPeers.value.filter((c) => c !== code)
  } else {
    if (draftPeers.value.length >= maxPeersCount.value) return
    draftPeers.value = [...draftPeers.value, code]
  }
}

type PeerRegionPresetId = 'cee' | 'core-ea' | 'nordics' | 'global' | 'default'

const applyPeerRegionPreset = (presetId: PeerRegionPresetId) => {
  const pb = enrichedMatchedPlaybook.value
  if (!pb) return
  let rawCodes: string[]
  if (presetId === 'cee') {
    rawCodes = ['CZ', 'PL', 'HU', 'SK', 'DE']
  } else if (presetId === 'core-ea') {
    rawCodes = ['EA', 'DE', 'FR', 'NL', 'AT', 'BE']
  } else if (presetId === 'nordics') {
    rawCodes = ['SE', 'DK', 'NO', 'FI', 'EA']
  } else if (presetId === 'global') {
    rawCodes = ['US', 'EA', 'DE', 'UK', 'JP', 'CA']
  } else {
    rawCodes = pb.default_peers.length > 0 ? [...pb.default_peers] : ['EA', 'DE']
  }
  const filtered = rawCodes
    .map((c) => c.trim().toUpperCase())
    .filter((c): c is SovereignCountryCode => isSovereignCountryCode(c) && c !== props.columnCountry)
    .slice(0, maxPeersCount.value)
  if (filtered.length === 0 && pb.requires_peers) {
    draftPeers.value = [props.columnCountry === 'EA' ? 'DE' : 'EA']
    return
  }
  draftPeers.value = filtered
}

const applyDraftPeers = () => {
  const pb = enrichedMatchedPlaybook.value
  if (!pb || isRefreshingColumn.value || props.isStreaming) return
  peersPopoverOpen.value = false
  emit('launch-playbook', {
    playbook: pb,
    country: props.columnCountry,
    horizon: props.columnHorizon,
    peers: [...draftPeers.value],
  })
}

// Interactive Model Parameters Strip & Spec Diff (A/B)
const parameterSpecs = computed<ParameterSpec[]>(
  () => enrichedMatchedPlaybook.value?.parameter_specs ?? [],
)

const paramsStripOpen = ref<boolean>(Boolean(props.initialParamsOpen))
const paramsPopoverWrapperEl = ref<HTMLElement | null>(null)
const draftParams = ref<Record<string, PlaybookParamValue>>({})

const isParamValueDifferent = (
  spec: ParameterSpec,
  candidate: PlaybookParamValue | undefined,
): boolean => {
  if (candidate === undefined) return false
  if (spec.kind === 'number') {
    const numA = Number(candidate)
    const numB = Number(spec.default)
    if (!Number.isFinite(numA) || !Number.isFinite(numB)) return false
    return Math.abs(numA - numB) > 1e-9
  }
  if (spec.kind === 'boolean') {
    return Boolean(candidate) !== Boolean(spec.default)
  }
  return String(candidate) !== String(spec.default)
}

const syncDraftParamsFromApplied = () => {
  const next: Record<string, PlaybookParamValue> = {}
  const applied = props.columnParams ?? {}
  for (const spec of parameterSpecs.value) {
    const raw = applied[spec.key]
    next[spec.key] = raw !== undefined ? raw : spec.default
  }
  draftParams.value = next
}

watch(
  [parameterSpecs, () => props.columnParams],
  () => {
    syncDraftParamsFromApplied()
  },
  { immediate: true, deep: true },
)

watch(
  () => props.initialParamsOpen,
  (shouldOpen) => {
    if (shouldOpen && parameterSpecs.value.length > 0) {
      paramsStripOpen.value = true
    }
  },
  { immediate: true },
)

watch(
  () => enrichedMatchedPlaybook.value?.id,
  () => {
    peersPopoverOpen.value = false
    if (parameterSpecs.value.length === 0) {
      paramsStripOpen.value = false
    }
  },
)

const modifiedAppliedParamCount = computed<number>(() => {
  const applied = props.columnParams ?? {}
  let count = 0
  for (const spec of parameterSpecs.value) {
    if (isParamValueDifferent(spec, applied[spec.key])) {
      count += 1
    }
  }
  return count
})

const modifiedDraftParamCount = computed<number>(() => {
  let count = 0
  for (const spec of parameterSpecs.value) {
    if (isParamValueDifferent(spec, draftParams.value[spec.key])) {
      count += 1
    }
  }
  return count
})

const buildSanitizedDraftOverrides = (): Record<string, PlaybookParamValue> => {
  const overrides: Record<string, PlaybookParamValue> = {}
  for (const spec of parameterSpecs.value) {
    let val = draftParams.value[spec.key]
    if (val === undefined) continue
    if (spec.kind === 'number') {
      let num = Number(val)
      if (!Number.isFinite(num)) {
        num = Number(spec.default)
      }
      if (typeof spec.min_val === 'number' && num < spec.min_val) num = spec.min_val
      if (typeof spec.max_val === 'number' && num > spec.max_val) num = spec.max_val
      val = num
    } else if (spec.kind === 'boolean') {
      val = Boolean(val)
    } else {
      val = String(val)
    }
    if (isParamValueDifferent(spec, val)) {
      overrides[spec.key] = val
    }
  }
  return overrides
}

const getSelectParamOptions = (spec: ParameterSpec): AppSelectOption[] => {
  const opts = spec.options ?? []
  const labels = props.lang === 'ru' ? (spec.option_labels_ru ?? spec.option_labels) : spec.option_labels
  return opts.map((optVal) => ({
    value: optVal,
    label: labels?.[optVal] ?? optVal,
  }))
}

const setDraftParamValue = (key: string, val: PlaybookParamValue) => {
  draftParams.value = {
    ...draftParams.value,
    [key]: val,
  }
}

const onNumberParamInput = (spec: ParameterSpec, event: Event) => {
  const rawStr = (event.target as HTMLInputElement).value
  if (rawStr.trim() === '' || rawStr === '-') return
  const parsed = Number(rawStr)
  if (Number.isFinite(parsed)) {
    setDraftParamValue(spec.key, parsed)
  }
}

const runDraftModelSpec = () => {
  const pb = enrichedMatchedPlaybook.value
  if (!pb || isRefreshingColumn.value || props.isStreaming) return
  const overrides = buildSanitizedDraftOverrides()
  paramsStripOpen.value = false
  emit('launch-playbook', {
    playbook: pb,
    country: props.columnCountry,
    horizon: props.columnHorizon,
    params: overrides,
  })
}

const resetModelParams = () => {
  const pb = enrichedMatchedPlaybook.value
  const defaults: Record<string, PlaybookParamValue> = {}
  for (const spec of parameterSpecs.value) {
    defaults[spec.key] = spec.default
  }
  draftParams.value = defaults
  if (pb && modifiedAppliedParamCount.value > 0 && !isRefreshingColumn.value && !props.isStreaming) {
    emit('launch-playbook', {
      playbook: pb,
      country: props.columnCountry,
      horizon: props.columnHorizon,
      params: {},
    })
  }
}

const cacheBadge = computed<ParsedCacheBadge | null>(() => parseCacheHeader(props.cacheHeader))

const cacheDotClass = (tone: ParsedCacheBadge['tone'] | null): string => {
  if (tone === 'emerald') return 'bg-positive'
  if (tone === 'amber') return 'bg-warning'
  if (tone === 'cobalt') return 'bg-accent-secondary'
  return 'bg-ink-muted'
}

const stripModulePrefix = (raw: string | null | undefined): string => {
  if (!raw) return ''
  return raw.replace(/^\s*(?:\[?(?:M\d+|MATRIX)\]?\s*[·:\-–—]?\s*)+/i, '').trim()
}

const displayReportTitle = computed<string>(() =>
  stripModulePrefix(props.report?.title || props.summary?.title || ''),
)

const isRefreshingColumn = computed<boolean>(() => Boolean(props.executingPlaybookId))

const CHART_GRID_STORAGE_KEY = 'macroleak:chart-grid-mode'
const readStoredDualChartGrid = (): boolean => {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(CHART_GRID_STORAGE_KEY) === 'dual'
  } catch {
    return false
  }
}

const dualChartGrid = ref<boolean>(readStoredDualChartGrid())
const toggleDualChartGrid = () => {
  dualChartGrid.value = !dualChartGrid.value
  try {
    window.localStorage.setItem(CHART_GRID_STORAGE_KEY, dualChartGrid.value ? 'dual' : 'single')
  } catch {
    // Ignore storage quota/privacy errors
  }
  void nextTick(() => {
    scheduleChartResizeKeys()
  })
}

const openExportMenuKey = ref<string | null>(null)
const pinnedInfoKey = ref<string | null>(null)
const infoWrapperRefs = new Map<string, HTMLElement>()
const exportWrapperRefs = new Map<string, HTMLElement>()
const copiedExportKey = ref<string | null>(null)
let copiedExportTimer: ReturnType<typeof setTimeout> | null = null

const setInfoWrapperRef = (key: string, el: unknown) => {
  if (el instanceof HTMLElement) {
    infoWrapperRefs.set(key, el)
  } else {
    infoWrapperRefs.delete(key)
  }
}

const setExportWrapperRef = (key: string, el: unknown) => {
  if (el instanceof HTMLElement) {
    exportWrapperRefs.set(key, el)
  } else {
    exportWrapperRefs.delete(key)
  }
}

const togglePinnedInfo = (key: string) => {
  pinnedInfoKey.value = pinnedInfoKey.value === key ? null : key
}

const handleDocumentClick = (event: MouseEvent) => {
  const target = event.target as Node | null
  if (pinnedInfoKey.value) {
    const activeInfoWrapper = infoWrapperRefs.get(pinnedInfoKey.value)
    if (!target || !activeInfoWrapper?.contains(target)) {
      pinnedInfoKey.value = null
    }
  }
  if (openExportMenuKey.value) {
    const activeExportWrapper = exportWrapperRefs.get(openExportMenuKey.value)
    if (!target || !activeExportWrapper?.contains(target)) {
      openExportMenuKey.value = null
    }
  }
  if (peersPopoverOpen.value) {
    if (!target || !peersPopoverWrapperEl.value?.contains(target)) {
      peersPopoverOpen.value = false
    }
  }
  if (paramsStripOpen.value) {
    if (!target || !paramsPopoverWrapperEl.value?.contains(target)) {
      paramsStripOpen.value = false
    }
  }
}

const handleWindowKeyDown = (event: KeyboardEvent) => {
  if (event.key === 'Escape' && lightboxChartIndex.value === null) {
    if (
      pinnedInfoKey.value ||
      openExportMenuKey.value ||
      peersPopoverOpen.value ||
      paramsStripOpen.value
    ) {
      pinnedInfoKey.value = null
      openExportMenuKey.value = null
      peersPopoverOpen.value = false
      paramsStripOpen.value = false
    }
  }
}

const markExportCopied = (token: string) => {
  copiedExportKey.value = token
  if (copiedExportTimer) clearTimeout(copiedExportTimer)
  copiedExportTimer = setTimeout(() => {
    if (copiedExportKey.value === token) {
      copiedExportKey.value = null
    }
  }, 1500)
}

const toggleExportMenu = (key: string) => {
  openExportMenuKey.value = openExportMenuKey.value === key ? null : key
}
const closeExportMenu = () => {
  openExportMenuKey.value = null
}

const launchDomainPlaybook = (playbookId: string) => {
  const pb = mergedPlaybooksById.value.get(playbookId)
  if (!pb || Boolean(props.executingPlaybookId)) return
  emit('launch-playbook', { playbook: pb, country: pickerCountry.value })
}

const QUICK_COMPARE_COUNTRIES: SovereignCountryCode[] = ['DE', 'EA', 'CZ', 'PL', 'FR', 'US', 'UK']

const quickCompareCandidates = computed<SovereignCountryCode[]>(() =>
  QUICK_COMPARE_COUNTRIES.filter((c) => c !== props.compareSourceCountry).slice(0, 6),
)

// =========================================================================
// Per-Chart Stationarity & Structural Break Badges
// =========================================================================
interface ChartDiagnosticBadge {
  key: string
  kind: 'stationarity' | 'breaks'
  label: string
  tone: 'emerald' | 'amber' | 'cobalt' | 'vermilion' | 'neutral'
  tooltip: string
}

const normalizeMatchText = (raw: string): string =>
  raw
    .toLowerCase()
    .replace(/\.csv$/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

const formatCompactStationarity = (
  verdict: string,
): { short: string; long: string; tone: ChartDiagnosticBadge['tone'] } | null => {
  const v = (verdict || '').toLowerCase()
  if (v.includes('regime') || v.includes('inconclusive')) {
    return null
  }
  if (v.includes('i2')) {
    return { short: 'I(2)', long: 'I(2) non-stationary (ADF/KPSS)', tone: 'vermilion' }
  }
  if (v.includes('i1') || v.includes('difference_stationary') || v.includes('unit_root')) {
    return { short: 'I(1)', long: 'I(1) difference-stationary (ADF/KPSS)', tone: 'amber' }
  }
  if (v.includes('trend_stationary')) {
    return { short: 'Trend I(0)', long: 'Trend-stationary (ADF/KPSS)', tone: 'cobalt' }
  }
  if (v.includes('stationary') || v.includes('i0')) {
    return { short: 'I(0)', long: 'I(0) stationary (ADF/KPSS)', tone: 'emerald' }
  }
  return null
}

const matchDiagnosticsToChart = (
  chart: ChartPayload,
  diagnostics: SeriesDiagnosticSummary[],
): SeriesDiagnosticSummary[] => {
  if (!diagnostics.length) return []

  const chartFiles = new Set<string>(
    [chart.dataset_filename, ...(chart.dataset_filenames ?? [])]
      .filter(Boolean)
      .map((f) => f.toLowerCase()),
  )
  const primaryNames = chart.series
    .filter(isPrimarySeries)
    .map((s) => normalizeMatchText(s.name))
    .filter(Boolean)
  const chartTitleNorm = normalizeMatchText(chart.title)

  const matched: SeriesDiagnosticSummary[] = []
  const seen = new Set<string>()

  for (const d of diagnostics) {
    const key = `${d.filename}::${d.series_name}`
    if (seen.has(key)) continue

    const fileMatch = Boolean(d.filename && chartFiles.has(d.filename.toLowerCase()))
    const diagNameNorm = normalizeMatchText(d.series_name || d.filename)
    const seriesMatch =
      Boolean(diagNameNorm) &&
      primaryNames.some(
        (sn) => sn === diagNameNorm || sn.includes(diagNameNorm) || diagNameNorm.includes(sn),
      )
    const titleMatch =
      Boolean(diagNameNorm) &&
      diagNameNorm.length >= 4 &&
      (chartTitleNorm.includes(diagNameNorm) || diagNameNorm.includes(chartTitleNorm))

    if (fileMatch || seriesMatch || titleMatch) {
      seen.add(key)
      matched.push(d)
    }
  }

  return matched
}

const buildDiagnosticTooltipLine = (d: SeriesDiagnosticSummary): string => {
  const fmt = formatCompactStationarity(d.stationarity_verdict)
  const label = fmt?.long || d.stationarity_verdict.replace(/_/g, ' ').trim() || 'Diagnostic'
  const parts = [`${d.series_name || d.filename}: ${label}`]
  const adfInfo = formatDiagAdf(d)
  if (adfInfo.valueText !== '—') parts.push(`ADF p=${adfInfo.text}`)
  const kpssInfo = formatDiagKpss(d)
  if (kpssInfo.valueText !== '—') parts.push(`KPSS p=${kpssInfo.text}`)
  if (d.nature) parts.push(`nature=${d.nature}`)
  if (typeof d.seasonality_strength === 'number' && Number.isFinite(d.seasonality_strength)) {
    parts.push(`seasonality=${Math.round(d.seasonality_strength * 100)}%`)
  }
  if (d.break_periods && d.break_periods.length > 0) {
    parts.push(`breaks: ${d.break_periods.join(', ')}`)
  }
  if (d.flat_window) {
    parts.push('flat window')
  }
  return parts.join('; ')
}

const computeChartDiagnosticBadges = (
  chart: ChartPayload,
  diagnostics: SeriesDiagnosticSummary[],
): ChartDiagnosticBadge[] => {
  const matched = matchDiagnosticsToChart(chart, diagnostics)
  if (matched.length === 0) return []

  const badges: ChartDiagnosticBadge[] = []

  const byVerdict = new Map<
    string,
    { short: string; tone: ChartDiagnosticBadge['tone']; items: SeriesDiagnosticSummary[] }
  >()
  for (const d of matched) {
    const fmt = formatCompactStationarity(d.stationarity_verdict)
    if (!fmt) continue
    const existing = byVerdict.get(fmt.short)
    if (existing) {
      existing.items.push(d)
    } else {
      byVerdict.set(fmt.short, { short: fmt.short, tone: fmt.tone, items: [d] })
    }
  }

  for (const [short, group] of byVerdict.entries()) {
    const tooltip = group.items.map(buildDiagnosticTooltipLine).join('\n')
    badges.push({
      key: `stat-${short}`,
      kind: 'stationarity',
      label: short,
      tone: group.tone,
      tooltip,
    })
  }

  const breakSet = new Set<string>()
  const breakTooltipLines: string[] = []
  for (const d of matched) {
    if (d.break_periods && d.break_periods.length > 0) {
      for (const bp of d.break_periods) breakSet.add(bp)
      breakTooltipLines.push(
        `${d.series_name || d.filename}: structural break at ${d.break_periods.join(', ')}`,
      )
    }
  }
  if (breakSet.size > 0) {
    const count = breakSet.size
    badges.push({
      key: 'breaks',
      kind: 'breaks',
      label: `${count} ${count === 1 ? 'break' : 'breaks'}`,
      tone: 'vermilion',
      tooltip: breakTooltipLines.join('\n'),
    })
  }

  return badges
}

const mapDiagnosticTone = (tone: ChartDiagnosticBadge['tone']): AppBadgeTone => {
  if (tone === 'vermilion') return 'negative'
  if (tone === 'amber') return 'warning'
  if (tone === 'emerald') return 'positive'
  if (tone === 'cobalt') return 'info'
  return 'neutral'
}

// =========================================================================
// Modular Dual-Engine Chart Management (ECharts 6 + Observable Plot SVG)
// =========================================================================
const chartElements = new Map<string, HTMLDivElement>()
const chartKeyByElement = new WeakMap<Element, string>()
const figureElements = new Map<string, HTMLElement>()
const chartInstancesByKey = new Map<string, echarts.ECharts>()
const connectedPanelGroups = new Set<string>()
const pendingResizeKeys = new Set<string>()
let resizeObserver: ResizeObserver | null = null
let resizeRafId: number | null = null
let resizeAllPending = false

const flushPendingChartResizes = () => {
  resizeRafId = null
  if (resizeAllPending) {
    resizeAllPending = false
    pendingResizeKeys.clear()
    for (const inst of chartInstancesByKey.values()) {
      inst.resize()
    }
    return
  }
  const keys = Array.from(pendingResizeKeys)
  pendingResizeKeys.clear()
  for (const key of keys) {
    chartInstancesByKey.get(key)?.resize()
  }
}

const scheduleChartResizeKeys = (keys?: Iterable<string>) => {
  if (!keys) {
    resizeAllPending = true
  } else {
    for (const k of keys) pendingResizeKeys.add(k)
  }
  if (typeof window === 'undefined') {
    flushPendingChartResizes()
    return
  }
  if (resizeRafId !== null) return
  resizeRafId = window.requestAnimationFrame(flushPendingChartResizes)
}

const ensureResizeObserver = (): ResizeObserver | null => {
  if (typeof ResizeObserver === 'undefined') return null
  if (!resizeObserver) {
    resizeObserver = new ResizeObserver((entries) => {
      const targetKeys: string[] = []
      for (const entry of entries) {
        const key = chartKeyByElement.get(entry.target)
        if (key) targetKeys.push(key)
      }
      if (targetKeys.length > 0) {
        scheduleChartResizeKeys(targetKeys)
      } else {
        scheduleChartResizeKeys()
      }
    })
  }
  return resizeObserver
}

const activeLayersByChart = ref<Record<string, string[]>>({})
const horizonByChart = ref<Record<string, ChartHorizonPreset>>({})
const rebasedByChart = ref<Record<string, boolean>>({})
const spreadFillByChart = ref<Record<string, boolean>>({})
const trendRegimeByChart = ref<Record<string, boolean>>({})
const cuesByChart = ref<Record<string, boolean>>({})
const engineByChart = ref<Record<string, ChartRenderEngine>>({})
const lightboxChartIndex = ref<number | null>(null)

const highlightedChartKey = ref<string | null>(null)
let highlightTimer: ReturnType<typeof setTimeout> | null = null

const HORIZON_PRESETS: ChartHorizonPreset[] = ['5Y', '10Y', '15Y', 'MAX']

const chartDomKey = (chart: ChartPayload, origIdx: number) =>
  `${props.columnId}-${chart.id || 'chart'}-${origIdx}`

const setChartRef = (key: string, el: unknown) => {
  if (el instanceof HTMLDivElement) {
    chartElements.set(key, el)
    chartKeyByElement.set(el, key)
  } else {
    chartElements.delete(key)
  }
}

const setFigureRef = (key: string, el: unknown) => {
  if (el instanceof HTMLElement) {
    figureElements.set(key, el)
  } else {
    figureElements.delete(key)
  }
}

const resizeAllCharts = () => {
  scheduleChartResizeKeys()
}

const applySyncedChartView = (payload: {
  chartId?: string
  chartIndex?: number
  playbookId?: string | null
  reportId?: string | null
  panelGroup?: string | null
  horizon?: ChartHorizonPreset
  rebased?: boolean
}) => {
  const r = props.report
  if (!r?.charts?.length) return

  const targetPlaybookId = props.matchedPlaybook?.id ?? null
  const hasSourcePlaybookField = payload.playbookId !== undefined
  const sourcePlaybookId = payload.playbookId ?? null

  let isSamePlaybookOrReport = false
  if (hasSourcePlaybookField) {
    if (sourcePlaybookId !== null && targetPlaybookId !== null) {
      isSamePlaybookOrReport = sourcePlaybookId === targetPlaybookId
    } else if (sourcePlaybookId === null && targetPlaybookId === null) {
      isSamePlaybookOrReport = Boolean(
        (payload.reportId && payload.reportId === r.id) ||
          (payload.chartId && !/^(?:chart|fig)[-_]?\d+$/i.test(payload.chartId)),
      )
    } else {
      isSamePlaybookOrReport = false
    }
  } else {
    isSamePlaybookOrReport = true
  }

  const exactIdx =
    isSamePlaybookOrReport && payload.chartId
      ? r.charts.findIndex((c) => c.id === payload.chartId)
      : -1

  const allIndices = r.charts.map((_, i) => i)
  let horizonIndices: number[] = allIndices
  let rebaseIndices: number[] = allIndices

  if (exactIdx >= 0) {
    rebaseIndices = [exactIdx]
    const exactChart = r.charts[exactIdx]
    if (exactChart?.panel_group) {
      horizonIndices = allIndices.filter(
        (i) => i === exactIdx || r.charts[i]?.panel_group === exactChart.panel_group,
      )
    } else {
      horizonIndices = [exactIdx]
    }
  }

  const dirtyIndices = new Set<number>()
  let changedHorizon = false

  if (payload.horizon !== undefined) {
    const nextHorizons = { ...horizonByChart.value }
    for (const idx of horizonIndices) {
      const chart = r.charts[idx]
      if (!chart || !canHorizonZoomChart(chart)) continue
      const key = chartDomKey(chart, idx)
      if (nextHorizons[key] !== payload.horizon) {
        nextHorizons[key] = payload.horizon
        changedHorizon = true
        dirtyIndices.add(idx)
      }
    }
    if (changedHorizon) {
      horizonByChart.value = nextHorizons
    }
  }

  if (payload.rebased !== undefined) {
    const nextRebased = { ...rebasedByChart.value }
    let changedRebased = false
    for (const idx of rebaseIndices) {
      const chart = r.charts[idx]
      if (!chart) continue
      const key = chartDomKey(chart, idx)
      const effHorizon = horizonByChart.value[key] ?? 'MAX'
      if (!canRebaseChart(chart, idx, effHorizon)) continue
      if (Boolean(nextRebased[key]) !== payload.rebased) {
        nextRebased[key] = payload.rebased
        changedRebased = true
        dirtyIndices.add(idx)
      }
    }
    if (changedRebased) {
      rebasedByChart.value = nextRebased
    }
  }

  for (const idx of dirtyIndices) {
    const chart = r.charts[idx]
    if (chart) {
      renderSingleChart(chart, idx)
    }
  }

  if (changedHorizon) {
    syncConnectedChartGroups()
  }
}

defineExpose({ resizeAllCharts, applySyncedChartView })

const disposeCharts = () => {
  if (typeof window !== 'undefined' && resizeRafId !== null) {
    window.cancelAnimationFrame(resizeRafId)
    resizeRafId = null
  }
  pendingResizeKeys.clear()
  resizeAllPending = false
  for (const group of connectedPanelGroups) {
    if (group !== GLOBAL_TIME_SYNC_GROUP) {
      echarts.disconnect(group)
    }
  }
  connectedPanelGroups.clear()
  resizeObserver?.disconnect()
  for (const [key, inst] of chartInstancesByKey.entries()) {
    unregisterCalendarCrosshairSync(key)
    inst.group = ''
    inst.dispose()
  }
  chartInstancesByKey.clear()
}

const diagnosticBadgesByKey = computed<Record<string, ChartDiagnosticBadge[]>>(() => {
  const out: Record<string, ChartDiagnosticBadge[]> = {}
  const r = props.report
  if (!r?.charts?.length) return out
  const diagnostics = r.diagnostics_summary ?? []
  r.charts.forEach((chart, idx) => {
    out[chartDomKey(chart, idx)] = computeChartDiagnosticBadges(chart, diagnostics)
  })
  return out
})

const getChartDiagnosticBadges = (chart: ChartPayload, idx: number): ChartDiagnosticBadge[] =>
  diagnosticBadgesByKey.value[chartDomKey(chart, idx)] ?? []

const howToReadByKey = computed<Record<string, HowToReadLine[]>>(() => {
  const out: Record<string, HowToReadLine[]> = {}
  const r = props.report
  if (!r?.charts?.length) return out
  const diagnostics = r.diagnostics_summary ?? []
  r.charts.forEach((chart, idx) => {
    const matched = matchDiagnosticsToChart(chart, diagnostics)
    out[chartDomKey(chart, idx)] = buildHowToReadLines(chart, matched)
  })
  return out
})

const getChartHowToReadLines = (chart: ChartPayload, idx: number): HowToReadLine[] =>
  howToReadByKey.value[chartDomKey(chart, idx)] ?? []

const canRebaseByKey = computed<Record<string, boolean>>(() => {
  const out: Record<string, boolean> = {}
  const r = props.report
  if (!r?.charts?.length) return out
  const diagnostics = r.diagnostics_summary ?? []
  r.charts.forEach((chart, idx) => {
    const key = chartDomKey(chart, idx)
    const horizon = horizonByChart.value[key] ?? 'MAX'
    out[key] = checkCanRebaseChart(chart, diagnostics, horizon)
  })
  return out
})

const canRebaseChart = (
  chart: ChartPayload,
  idx?: number,
  horizonOverride?: ChartHorizonPreset,
): boolean => {
  if (typeof idx === 'number' && horizonOverride === undefined) {
    const cached = canRebaseByKey.value[chartDomKey(chart, idx)]
    if (typeof cached === 'boolean') return cached
  }
  const effHorizon =
    horizonOverride ?? (typeof idx === 'number' ? getChartHorizon(chart, idx) : 'MAX')
  return checkCanRebaseChart(chart, props.report?.diagnostics_summary ?? [], effHorizon)
}

const getChartCanvasStyle = (chart: ChartPayload): Record<string, string> | undefined => {
  if (!isHeatmapChartPayload(chart)) return undefined
  const rowCount = Math.max(1, chart.series.filter(isPrimarySeries).length || chart.series.length)
  const px = Math.max(390, Math.min(560, rowCount * 40 + 130))
  return { height: `${px}px` }
}

const isFirstInPanelGroup = (charts: ChartPayload[], idx: number): boolean => {
  const group = charts[idx]?.panel_group
  if (!group) return true
  for (let i = 0; i < idx; i += 1) {
    if (charts[i]?.panel_group === group) return false
  }
  return true
}

const hasPanelGroupSibling = (
  charts: ChartPayload[],
  chart: ChartPayload,
  idx: number,
): boolean => {
  if (!chart.panel_group) return false
  return charts.some((c, j) => j !== idx && c.panel_group === chart.panel_group)
}

const getChartHorizon = (chart: ChartPayload, idx: number): ChartHorizonPreset =>
  horizonByChart.value[chartDomKey(chart, idx)] ?? 'MAX'

const isChartRebased = (chart: ChartPayload, idx: number): boolean =>
  canRebaseChart(chart, idx) && Boolean(rebasedByChart.value[chartDomKey(chart, idx)])

const isChartSpreadFill = (chart: ChartPayload, idx: number): boolean =>
  canSpreadFillChart(chart) && Boolean(spreadFillByChart.value[chartDomKey(chart, idx)])

const isChartTrendRegime = (chart: ChartPayload, idx: number): boolean =>
  canTrendRegimeChart(getPreparedChart(chart, idx)) &&
  Boolean(trendRegimeByChart.value[chartDomKey(chart, idx)])

const isChartCuesActive = (chart: ChartPayload, idx: number): boolean =>
  canShowVisualCues(chart) && Boolean(cuesByChart.value[chartDomKey(chart, idx)])

const getChartEngine = (chart: ChartPayload, idx: number): ChartRenderEngine => {
  if (!isObservablePlotCompatible(chart)) return 'echarts'
  return engineByChart.value[chartDomKey(chart, idx)] ?? resolveDefaultRenderEngine(chart)
}

const getActiveLayerIds = (chart: ChartPayload, idx: number): string[] => {
  const key = chartDomKey(chart, idx)
  return activeLayersByChart.value[key] ?? chart.default_visible_layers ?? []
}

const shouldShowLayerControls = (chart: ChartPayload, idx: number): boolean => {
  const hasLayers = Boolean(chart.available_layers?.length)
  return (
    hasLayers ||
    canSpreadFillChart(chart) ||
    canTrendRegimeChart(getPreparedChart(chart, idx)) ||
    canRebaseChart(chart, idx) ||
    canShowVisualCues(chart) ||
    isObservablePlotCompatible(chart) ||
    canHorizonZoomChart(chart)
  )
}

const preparedChartViewsByKey = computed<Record<string, PreparedChartView>>(() => {
  const out: Record<string, PreparedChartView> = {}
  const r = props.report
  if (!r?.charts?.length) return out
  const diagnostics = r.diagnostics_summary ?? []
  r.charts.forEach((rawChart, idx) => {
    const key = chartDomKey(rawChart, idx)
    const horizon = horizonByChart.value[key] ?? 'MAX'
    const rebased = canRebaseChart(rawChart, idx) && Boolean(rebasedByChart.value[key])
    out[key] = prepareChartForView(rawChart, horizon, rebased, diagnostics)
  })
  return out
})

const getPreparedChart = (rawChart: ChartPayload, idx: number): ChartPayload => {
  const key = chartDomKey(rawChart, idx)
  return (
    preparedChartViewsByKey.value[key]?.chart ??
    prepareChartForView(
      rawChart,
      getChartHorizon(rawChart, idx),
      isChartRebased(rawChart, idx),
      props.report?.diagnostics_summary ?? [],
    ).chart
  )
}

const getRebaseBasePeriod = (chart: ChartPayload, idx: number): string | null => {
  if (!isChartRebased(chart, idx)) return null
  const key = chartDomKey(chart, idx)
  const cached = preparedChartViewsByKey.value[key]
  if (cached) return cached.rebaseBasePeriod
  return prepareChartForView(
    chart,
    getChartHorizon(chart, idx),
    true,
    props.report?.diagnostics_summary ?? [],
  ).rebaseBasePeriod
}

const initActiveLayersForReport = (report: ReportDetail | null) => {
  const nextLayers: Record<string, string[]> = {}
  const nextHorizons: Record<string, ChartHorizonPreset> = {}
  const nextRebased: Record<string, boolean> = {}
  const nextSpread: Record<string, boolean> = {}
  const nextTrendRegime: Record<string, boolean> = {}
  const nextCues: Record<string, boolean> = {}
  const nextEngines: Record<string, ChartRenderEngine> = {}

  if (report?.charts) {
    report.charts.forEach((chart, idx) => {
      const key = chartDomKey(chart, idx)
      const available = chart.available_layers ?? []
      const defaults = chart.default_visible_layers ?? []
      const validIds: string[] = []
      let hasRightAxis = false
      for (const id of defaults) {
        const meta = available.find((l) => l.layer_id === id)
        if (meta && meta.enabled === false) continue
        if (meta?.y_axis_index === 1) {
          if (hasRightAxis) continue
          hasRightAxis = true
        }
        if (!validIds.includes(id)) {
          validIds.push(id)
        }
      }
      nextLayers[key] = validIds
      nextHorizons[key] = 'MAX'
      nextRebased[key] = false
      nextSpread[key] = chart.renderer_hint === 'plot_difference' && canSpreadFillChart(chart)
      nextTrendRegime[key] = false
      nextCues[key] = false
      nextEngines[key] = resolveDefaultRenderEngine(chart)
    })
  }

  activeLayersByChart.value = nextLayers
  horizonByChart.value = nextHorizons
  rebasedByChart.value = nextRebased
  spreadFillByChart.value = nextSpread
  trendRegimeByChart.value = nextTrendRegime
  cuesByChart.value = nextCues
  engineByChart.value = nextEngines
}

const focusChartByIndex = (targetIdx: number) => {
  const r = props.report
  const targetChart = r?.charts?.[targetIdx]
  if (!r || !targetChart) return
  const targetKey = chartDomKey(targetChart, targetIdx)
  const fig = figureElements.get(targetKey)
  fig?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  highlightedChartKey.value = targetKey
  if (highlightTimer) clearTimeout(highlightTimer)
  highlightTimer = setTimeout(() => {
    if (highlightedChartKey.value === targetKey) {
      highlightedChartKey.value = null
    }
  }, 1800)
}

const focusPanelGroup = (panelGroup: string, sourceIdx?: number) => {
  const r = props.report
  if (!r?.charts) return
  const targetIdx = r.charts.findIndex(
    (c, i) =>
      c.panel_group === panelGroup &&
      (sourceIdx !== undefined ? i !== sourceIdx : !isFirstInPanelGroup(r.charts, i)),
  )
  if (targetIdx === -1) return
  focusChartByIndex(targetIdx)
}

const SHORT_UNIT_MAX = 8
const longUnitLabel = (chart: ChartPayload, idx: number): string => {
  if (isChartRebased(chart, idx)) {
    const bp = getRebaseBasePeriod(chart, idx)
    return bp ? `Index (${bp} = 100)` : 'Index (start = 100)'
  }
  const u = (chart.unit || '').trim()
  return u.length > SHORT_UNIT_MAX ? u : ''
}

const hasActiveRightAxis = (chart: ChartPayload, idx: number): boolean => {
  if (isScatterChartPayload(chart) || isHeatmapChartPayload(chart)) return false
  const activeSet = new Set(getActiveLayerIds(chart, idx))
  const seriesUsesRight = chart.series.some(
    (s) =>
      (isPrimarySeries(s) || (Boolean(s.layer_id) && activeSet.has(s.layer_id!))) &&
      s.y_axis_index === 1,
  )
  const annUsesRight = (chart.annotations ?? []).some(
    (a) => (!a.layer_id || activeSet.has(a.layer_id)) && a.y_axis_index === 1,
  )
  return seriesUsesRight || annUsesRight
}

const longSecondaryUnitLabel = (chart: ChartPayload, idx: number): string => {
  if (isScatterChartPayload(chart)) {
    const xu = (chart.secondary_unit ?? '').trim()
    return xu ? `X-axis: ${xu}` : ''
  }
  if (!hasActiveRightAxis(chart, idx)) return ''
  const u = resolveRightAxisUnit(chart, getActiveLayerIds(chart, idx))
  return u.length > SHORT_UNIT_MAX ? u : ''
}

const buildChartOptionForIndex = (
  rawChart: ChartPayload,
  idx: number,
  isLightbox = false,
): echarts.EChartsOption => {
  const preparedChart = getPreparedChart(rawChart, idx)
  const yOverride =
    !isLightbox && !isChartRebased(rawChart, idx)
      ? (props.yAxisDomainsByChartIndex?.[idx] ?? null)
      : null
  return buildChartOption(preparedChart, getActiveLayerIds(rawChart, idx), {
    spreadFill: isChartSpreadFill(rawChart, idx),
    trendRegime: isChartTrendRegime(rawChart, idx),
    showCues: isChartCuesActive(rawChart, idx),
    isLightbox,
    themeMode: theme.value,
    yAxisDomainOverride: yOverride,
  })
}

const syncConnectedChartGroups = () => {
  for (const group of connectedPanelGroups) {
    if (group !== GLOBAL_TIME_SYNC_GROUP) {
      echarts.disconnect(group)
    }
  }
  connectedPanelGroups.clear()

  const r = props.report
  if (!r || !r.charts || r.charts.length === 0) {
    for (const inst of chartInstancesByKey.values()) {
      inst.group = ''
    }
    return
  }

  const syncScopeId = props.syncCrosshair
    ? GLOBAL_TIME_SYNC_GROUP
    : `${props.columnId}:${r.id}`

  const groupMap = resolveChartSyncGroupByIndex(
    `${props.columnId}:${r.id}`,
    r.charts.map((chart, idx) => ({
      chart,
      horizon: getChartHorizon(chart, idx),
      isEChartsActive: getChartEngine(chart, idx) === 'echarts',
      slicedCategories: getPreparedChart(chart, idx).categories,
    })),
    Boolean(props.syncCrosshair),
  )

  const groupsToConnect = new Set<string>()
  r.charts.forEach((chart, idx) => {
    const key = chartDomKey(chart, idx)
    const instance = chartInstancesByKey.get(key)
    if (!instance) return
    if (getChartEngine(chart, idx) === 'echarts' && isTimeSeriesSyncEligible(chart)) {
      registerCalendarCrosshairSync(
        key,
        instance,
        getPreparedChart(chart, idx).categories,
        syncScopeId,
      )
    } else {
      unregisterCalendarCrosshairSync(key)
    }
    const groupId = groupMap.get(idx)
    if (groupId) {
      instance.group = groupId
      groupsToConnect.add(groupId)
    } else {
      instance.group = ''
    }
  })

  for (const group of groupsToConnect) {
    echarts.connect(group)
    connectedPanelGroups.add(group)
  }
}

const renderSingleChart = (chart: ChartPayload, idx: number) => {
  if (getChartEngine(chart, idx) !== 'echarts') return
  const key = chartDomKey(chart, idx)
  const instance = chartInstancesByKey.get(key)
  if (!instance) return
  const option = buildChartOptionForIndex(chart, idx, false)
  instance.setOption(option, { notMerge: true })
  if (isTimeSeriesSyncEligible(chart)) {
    const syncScopeId = props.syncCrosshair
      ? GLOBAL_TIME_SYNC_GROUP
      : `${props.columnId}:${props.report?.id ?? 'rep'}`
    registerCalendarCrosshairSync(
      key,
      instance,
      getPreparedChart(chart, idx).categories,
      syncScopeId,
    )
  } else {
    unregisterCalendarCrosshairSync(key)
  }
}

const resolveDrilldownPlaybookId = (rowName: string): string | null => {
  const norm = rowName.toLowerCase()
  if (norm.includes('inflation') || norm.includes('hicp') || norm.includes('cpi')) {
    return 'm2_conflict_inflation'
  }
  if (norm.includes('gdp') || norm.includes('output gap')) {
    return 'm1_tot_rgdi'
  }
  if (
    norm.includes('reer') ||
    norm.includes('ulc') ||
    norm.includes('bop') ||
    norm.includes('primary income') ||
    norm.includes('current account')
  ) {
    return 'm8_competitiveness_bop'
  }
  if (norm.includes('fiscal') || norm.includes('balance') || norm.includes('debt')) {
    return 'm4_godley_snowball'
  }
  if (
    norm.includes('dependency') ||
    norm.includes('old-age') ||
    norm.includes('old age')
  ) {
    return 'm10_demographics_solow'
  }
  if (norm.includes('unemployment')) {
    return 'm11_hidden_labor_slack'
  }
  if (norm.includes('policy rate') || norm.includes('yield')) {
    return 'm6_yield_taylor'
  }
  return null
}

const attachChartClickHandlers = (instance: echarts.ECharts, chart: ChartPayload) => {
  instance.off('click')
  if (chart.chart_type !== 'heatmap' || chart.panel_group !== 'm0_regime_matrix') {
    return
  }
  instance.on('click', (params: unknown) => {
    if (isRefreshingColumn.value || props.isStreaming) return
    const tuple =
      params && typeof params === 'object' && 'value' in params
        ? (params as { value?: unknown }).value
        : null
    if (!Array.isArray(tuple) || tuple.length < 2) return
    const colIdx = typeof tuple[0] === 'number' ? tuple[0] : -1
    const rowIdx = typeof tuple[1] === 'number' ? tuple[1] : -1
    if (colIdx < 0 || rowIdx < 0) return

    const rawCountry = (chart.categories[colIdx] ?? '').trim().toUpperCase()
    if (!isSovereignCountryCode(rawCountry)) return

    const primaryRows = chart.series.filter(isPrimarySeries)
    const heatmapRows = primaryRows.length > 0 ? primaryRows : chart.series
    const rowName = heatmapRows[rowIdx]?.name ?? ''
    const targetPbId = resolveDrilldownPlaybookId(rowName)
    if (!targetPbId) return

    const targetPb = mergedPlaybooksById.value.get(targetPbId)
    if (!targetPb) return

    const peers = chart.categories
      .map((c) => c.trim().toUpperCase())
      .filter((c): c is SovereignCountryCode => isSovereignCountryCode(c) && c !== rawCountry)

    emit('drilldown-playbook', {
      playbook: targetPb,
      country: rawCountry,
      horizon: props.columnHorizon,
      peers,
    })
  })
}

const updateChartEngine = async (
  chart: ChartPayload,
  idx: number,
  nextEngine: ChartRenderEngine,
) => {
  if (nextEngine === 'plot' && !isObservablePlotCompatible(chart)) return
  const key = chartDomKey(chart, idx)
  engineByChart.value = {
    ...engineByChart.value,
    [key]: nextEngine,
  }

  if (nextEngine === 'plot') {
    unregisterCalendarCrosshairSync(key)
    const existing = chartInstancesByKey.get(key)
    if (existing) {
      existing.group = ''
      existing.dispose()
      chartInstancesByKey.delete(key)
    }
    syncConnectedChartGroups()
    return
  }

  await nextTick()
  const el = chartElements.get(key)
  if (el) {
    let inst = chartInstancesByKey.get(key)
    if (!inst) {
      inst = echarts.init(el)
      chartInstancesByKey.set(key, inst)
      ensureResizeObserver()?.observe(el)
    }
    renderSingleChart(chart, idx)
    attachChartClickHandlers(inst, chart)
    inst.resize()
  }
  syncConnectedChartGroups()
}

const updateChartLayers = (chart: ChartPayload, idx: number, nextIds: string[]) => {
  const key = chartDomKey(chart, idx)
  activeLayersByChart.value = {
    ...activeLayersByChart.value,
    [key]: nextIds,
  }
  renderSingleChart(chart, idx)
}

const updateChartHorizon = (chart: ChartPayload, idx: number, next: ChartHorizonPreset) => {
  const r = props.report
  const targetIndices: number[] = [idx]
  if (chart.panel_group && r?.charts?.length) {
    r.charts.forEach((sib, sibIdx) => {
      if (sibIdx !== idx && sib.panel_group === chart.panel_group && canHorizonZoomChart(sib)) {
        targetIndices.push(sibIdx)
      }
    })
  }

  const nextHorizons = { ...horizonByChart.value }
  for (const targetIdx of targetIndices) {
    const targetChart = r?.charts?.[targetIdx] ?? (targetIdx === idx ? chart : null)
    if (!targetChart) continue
    nextHorizons[chartDomKey(targetChart, targetIdx)] = next
  }
  horizonByChart.value = nextHorizons

  for (const targetIdx of targetIndices) {
    const targetChart = r?.charts?.[targetIdx] ?? (targetIdx === idx ? chart : null)
    if (!targetChart) continue
    renderSingleChart(targetChart, targetIdx)
  }
  syncConnectedChartGroups()
  emit('broadcast-chart-view', {
    chartId: chart.id || `fig_${idx + 1}`,
    chartIndex: idx,
    playbookId: props.matchedPlaybook?.id ?? null,
    reportId: r?.id ?? null,
    panelGroup: chart.panel_group ?? null,
    horizon: next,
  })
}

const updateChartRebased = (chart: ChartPayload, idx: number, next: boolean) => {
  if (!canRebaseChart(chart, idx)) return
  const key = chartDomKey(chart, idx)
  rebasedByChart.value = {
    ...rebasedByChart.value,
    [key]: next,
  }
  renderSingleChart(chart, idx)
  emit('broadcast-chart-view', {
    chartId: chart.id || `fig_${idx + 1}`,
    chartIndex: idx,
    playbookId: props.matchedPlaybook?.id ?? null,
    reportId: props.report?.id ?? null,
    panelGroup: chart.panel_group ?? null,
    rebased: next,
  })
}

const updateChartSpreadFill = (chart: ChartPayload, idx: number, next: boolean) => {
  if (!canSpreadFillChart(chart)) return
  const key = chartDomKey(chart, idx)
  spreadFillByChart.value = {
    ...spreadFillByChart.value,
    [key]: next,
  }
  renderSingleChart(chart, idx)
}

const updateChartTrendRegime = (chart: ChartPayload, idx: number, next: boolean) => {
  if (!canTrendRegimeChart(getPreparedChart(chart, idx))) return
  const key = chartDomKey(chart, idx)
  trendRegimeByChart.value = {
    ...trendRegimeByChart.value,
    [key]: next,
  }
  renderSingleChart(chart, idx)
}

const updateChartCues = (chart: ChartPayload, idx: number, next: boolean) => {
  if (!canShowVisualCues(chart)) return
  const key = chartDomKey(chart, idx)
  cuesByChart.value = {
    ...cuesByChart.value,
    [key]: next,
  }
  renderSingleChart(chart, idx)
}

const exportChartPng = (chart: ChartPayload, idx: number) => {
  const key = chartDomKey(chart, idx)
  const inst = chartInstancesByKey.get(key)
  if (!inst) return
  const dataUrl = inst.getDataURL({
    type: 'png',
    pixelRatio: 2,
    backgroundColor: palette.value.bgElevated,
  })
  const slug = (chart.id || chart.title || `fig_${idx + 1}`)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = `${slug || `chart_${idx + 1}`}.png`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}

const exportChartSvg = async (rawChart: ChartPayload, idx: number) => {
  if (!isObservablePlotCompatible(rawChart)) return
  const horizon = getChartHorizon(rawChart, idx)
  const rebased = isChartRebased(rawChart, idx)
  const prepared = getPreparedChart(rawChart, idx)
  const suffix = `${horizon !== 'MAX' ? `_${horizon.toLowerCase()}` : ''}${rebased ? '_rebased100' : ''}`
  const { downloadObservablePlotSvg } = await import('@/components/ObservablePlotChart.vue')
  downloadObservablePlotSvg(prepared, {
    activeLayerIds: getActiveLayerIds(rawChart, idx),
    spreadFill: isChartSpreadFill(rawChart, idx),
    filenameSuffix: suffix,
  })
}

const escapeCsvCell = (raw: string): string => {
  if (/[",\n\r]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`
  }
  return raw
}

const buildChartCsvText = (rawChart: ChartPayload, idx: number): string => {
  const activeSet = new Set(getActiveLayerIds(rawChart, idx))
  const chart = getPreparedChart(rawChart, idx)

  const exportedSeries = chart.series.filter(
    (s) =>
      (isPrimarySeries(s) ||
        (isFanRole(s.role) && (!s.layer_id || activeSet.has(s.layer_id))) ||
        (Boolean(s.waterfall_role) && (!s.layer_id || activeSet.has(s.layer_id))) ||
        (Boolean(s.layer_id) && activeSet.has(s.layer_id!))) &&
      s.role !== 'baseline',
  )
  const isScatter = isScatterChartPayload(chart)
  const isHeatmap = isHeatmapChartPayload(chart)
  const isWaterfall = isWaterfallChartPayload(chart)

  const rows: string[] = []
  if (isHeatmap) {
    const headers: string[] = ['indicator', ...chart.categories]
    rows.push(headers.map(escapeCsvCell).join(','))
    for (const s of exportedSeries) {
      const cols: string[] = [escapeCsvCell(s.name)]
      for (let i = 0; i < chart.categories.length; i += 1) {
        const v = s.data[i]
        cols.push(typeof v === 'number' && Number.isFinite(v) ? String(v) : '')
      }
      rows.push(cols.join(','))
    }
  } else if (isWaterfall) {
    const hasRoles = exportedSeries.some((s) => Boolean(s.waterfall_role))
    const wfInputs = hasRoles
      ? exportedSeries.filter((s) => Boolean(s.waterfall_role))
      : exportedSeries.filter(isPrimarySeries)
    const wf = computeWaterfallBridgeSteps(chart.categories, wfInputs)
    const headers: string[] = [
      'step',
      'waterfall_role',
      'value',
      'bridge_start',
      'bridge_end',
      ...exportedSeries.map((s) => s.name),
    ]
    rows.push(headers.map(escapeCsvCell).join(','))
    for (let i = 0; i < wf.categories.length; i += 1) {
      const st = wf.steps[i]
      const cols: string[] = [
        escapeCsvCell(wf.categories[i] ?? ''),
        escapeCsvCell(st?.role ?? ''),
        st?.valid && typeof st.rawValue === 'number' && Number.isFinite(st.rawValue)
          ? String(st.rawValue)
          : '',
        st?.valid ? String(st.y0) : '',
        st?.valid ? String(st.y1) : '',
      ]
      for (const s of exportedSeries) {
        const v = s.data[i]
        cols.push(typeof v === 'number' && Number.isFinite(v) ? String(v) : '')
      }
      rows.push(cols.join(','))
    }
  } else {
    const headers: string[] = ['period']
    for (const s of exportedSeries) {
      if (isScatter && s.x_data && s.x_data.length > 0) {
        headers.push(`${s.name} (X)`)
        headers.push(`${s.name} (Y)`)
      } else {
        headers.push(s.name)
      }
    }

    rows.push(headers.map(escapeCsvCell).join(','))
    for (let i = 0; i < chart.categories.length; i += 1) {
      const period = chart.categories[i] ?? ''
      const cols: string[] = [escapeCsvCell(period)]
      for (const s of exportedSeries) {
        if (isScatter && s.x_data && s.x_data.length > 0) {
          const xv = s.x_data[i]
          const yv = s.data[i]
          cols.push(typeof xv === 'number' && Number.isFinite(xv) ? String(xv) : '')
          cols.push(typeof yv === 'number' && Number.isFinite(yv) ? String(yv) : '')
        } else {
          const v = s.data[i]
          cols.push(typeof v === 'number' && Number.isFinite(v) ? String(v) : '')
        }
      }
      rows.push(cols.join(','))
    }
  }

  return `${rows.join('\n')}\n`
}

const exportChartCsv = (rawChart: ChartPayload, idx: number) => {
  const horizon = getChartHorizon(rawChart, idx)
  const rebased = isChartRebased(rawChart, idx)
  const csvBody = `\uFEFF${buildChartCsvText(rawChart, idx)}`
  const blob = new Blob([csvBody], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const slug = (rawChart.id || rawChart.title || `fig_${idx + 1}`)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
  const suffix = `${horizon !== 'MAX' ? `_${horizon.toLowerCase()}` : ''}${rebased ? '_rebased100' : ''}`
  const a = document.createElement('a')
  a.href = url
  a.download = `${slug || `chart_${idx + 1}`}${suffix}.csv`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

const copyChartPng = async (chart: ChartPayload, idx: number) => {
  const key = chartDomKey(chart, idx)
  const inst = chartInstancesByKey.get(key)
  if (!inst || typeof navigator === 'undefined' || !navigator.clipboard) return
  try {
    const dataUrl = inst.getDataURL({
      type: 'png',
      pixelRatio: 2,
      backgroundColor: palette.value.bgElevated,
    })
    const res = await fetch(dataUrl)
    const blob = await res.blob()
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      markExportCopied(`${key}:png`)
    }
  } catch {
    // Clipboard image write denied or unsupported by browser
  }
}

const copyChartSvg = async (rawChart: ChartPayload, idx: number) => {
  if (!isObservablePlotCompatible(rawChart) || typeof navigator === 'undefined' || !navigator.clipboard) {
    return
  }
  try {
    const prepared = getPreparedChart(rawChart, idx)
    const { buildObservablePlotSvgMarkup } = await import('@/components/ObservablePlotChart.vue')
    const svgMarkup = buildObservablePlotSvgMarkup(prepared, {
      activeLayerIds: getActiveLayerIds(rawChart, idx),
      spreadFill: isChartSpreadFill(rawChart, idx),
    })
    if (!svgMarkup) return
    await navigator.clipboard.writeText(svgMarkup)
    markExportCopied(`${chartDomKey(rawChart, idx)}:svg`)
  } catch {
    // Clipboard write denied
  }
}

const copyChartCsv = async (rawChart: ChartPayload, idx: number) => {
  if (typeof navigator === 'undefined' || !navigator.clipboard) return
  try {
    const csvText = buildChartCsvText(rawChart, idx)
    await navigator.clipboard.writeText(csvText)
    markExportCopied(`${chartDomKey(rawChart, idx)}:csv`)
  } catch {
    // Clipboard write denied
  }
}

const exportChartPython = (rawChart: ChartPayload, idx: number) => {
  const code = rawChart.python_snippet?.trim()
  if (!code) return
  const slug = (rawChart.id || rawChart.title || `fig_${idx + 1}`)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
  const body = code.includes('MacroClient')
    ? `${code}\n`
    : `from macroleak import MacroClient\n\nclient = MacroClient()\n\n${code}\n`
  const blob = new Blob([body], { type: 'text/x-python;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${slug || `chart_${idx + 1}`}.py`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

const copyChartPython = async (rawChart: ChartPayload, idx: number) => {
  const code = rawChart.python_snippet?.trim()
  if (!code || typeof navigator === 'undefined' || !navigator.clipboard) return
  try {
    await navigator.clipboard.writeText(code)
    markExportCopied(`${chartDomKey(rawChart, idx)}:py`)
  } catch {
    // Clipboard write denied
  }
}

const isFigurePinned = (rawChart: ChartPayload): boolean => {
  const r = props.report
  if (!r) return false
  return isChartPinned(r.id, rawChart.id || rawChart.title)
}

const togglePinFigure = (rawChart: ChartPayload) => {
  const r = props.report
  if (!r) return
  togglePinChart({
    report: r,
    chart: rawChart,
    country: props.columnCountry,
    playbookId: props.matchedPlaybook?.id ?? null,
    matchedDiagnostics: matchDiagnosticsToChart(rawChart, r.diagnostics_summary ?? []),
  })
}

const handleDownloadCsv = async (filename: string) => {
  const r = props.report
  if (!r || !filename) return

  const ds = r.datasets?.find((d) => d.filename === filename || d.dataset === filename)
  downloadingDataset.value = filename
  try {
    if (ds?.csv_url) {
      try {
        const res = await fetch(ds.csv_url)
        if (res.ok) {
          const blob = await res.blob()
          const url = URL.createObjectURL(blob)
          const a = document.createElement('a')
          a.href = url
          a.download = ds.filename || filename
          document.body.appendChild(a)
          a.click()
          document.body.removeChild(a)
          URL.revokeObjectURL(url)
          return
        }
      } catch {
        // Fallback to direct link download
      }
      const a = document.createElement('a')
      a.href = ds.csv_url
      a.download = ds.filename || filename
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      return
    }

    const chartIdx = r.charts.findIndex(
      (c) => c.dataset_filename === filename || c.dataset_filenames?.includes(filename),
    )
    const targetIdx = chartIdx >= 0 ? chartIdx : 0
    const targetChart = r.charts[targetIdx]
    if (targetChart) {
      exportChartCsv(targetChart, targetIdx)
    }
  } finally {
    downloadingDataset.value = null
  }
}

// Lightbox Modal Computed Bindings
const lightboxChart = computed<ChartPayload | null>(() => {
  const idx = lightboxChartIndex.value
  if (idx === null) return null
  return props.report?.charts?.[idx] ?? null
})

const lightboxPreparedChart = computed<ChartPayload | null>(() => {
  const idx = lightboxChartIndex.value
  const chart = lightboxChart.value
  if (idx === null || !chart) return null
  return getPreparedChart(chart, idx)
})

const lightboxOption = computed<echarts.EChartsOption | null>(() => {
  const idx = lightboxChartIndex.value
  const chart = lightboxChart.value
  if (idx === null || !chart) return null
  return buildChartOptionForIndex(chart, idx, true)
})

const lightboxMatchedDiagnostics = computed<SeriesDiagnosticSummary[]>(() => {
  const chart = lightboxChart.value
  if (!chart) return []
  return matchDiagnosticsToChart(chart, props.report?.diagnostics_summary ?? [])
})

const openChartLightbox = (idx: number) => {
  lightboxChartIndex.value = idx
}

const closeChartLightbox = () => {
  lightboxChartIndex.value = null
}

const goToPrevLightboxChart = () => {
  if (lightboxChartIndex.value === null || lightboxChartIndex.value <= 0) return
  lightboxChartIndex.value -= 1
}

const goToNextLightboxChart = () => {
  const total = props.report?.charts?.length ?? 0
  if (lightboxChartIndex.value === null || lightboxChartIndex.value >= total - 1) return
  lightboxChartIndex.value += 1
}

const selectLightboxChart = (idx: number) => {
  const total = props.report?.charts?.length ?? 0
  if (idx < 0 || idx >= total) return
  lightboxChartIndex.value = idx
}

const drawCharts = () => {
  disposeCharts()

  const r = props.report
  if (!r || !r.charts || r.charts.length === 0) return

  const observer = ensureResizeObserver()

  r.charts.forEach((chart, idx) => {
    if (getChartEngine(chart, idx) !== 'echarts') return
    const key = chartDomKey(chart, idx)
    const el = chartElements.get(key)
    if (!el) return

    const instance = echarts.init(el)
    chartInstancesByKey.set(key, instance)
    observer?.observe(el)

    renderSingleChart(chart, idx)
    attachChartClickHandlers(instance, chart)
  })

  syncConnectedChartGroups()
}

watch(theme, () => {
  const r = props.report
  if (!r?.charts?.length) return
  r.charts.forEach((chart, idx) => {
    renderSingleChart(chart, idx)
  })
})

watch(
  () => props.syncCrosshair,
  () => {
    syncConnectedChartGroups()
  },
)

watch(
  () => props.yAxisDomainsByChartIndex,
  () => {
    const r = props.report
    if (!r?.charts?.length) return
    r.charts.forEach((chart, idx) => {
      renderSingleChart(chart, idx)
    })
  },
  { deep: true },
)

watch(
  () => props.report,
  async (report, prevReport) => {
    const isInPlaceAuditUpdate =
      Boolean(prevReport && report && prevReport.id === report.id) &&
      (prevReport?.charts?.length ?? 0) === (report?.charts?.length ?? 0)

    if (isInPlaceAuditUpdate) {
      return
    }

    pinnedInfoKey.value = null
    openExportMenuKey.value = null
    lightboxChartIndex.value = null
    initActiveLayersForReport(report)
    await nextTick()
    drawCharts()
  },
  { flush: 'post' },
)

onMounted(() => {
  if (typeof document !== 'undefined') {
    document.addEventListener('click', handleDocumentClick, true)
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', handleWindowKeyDown)
  }
  initActiveLayersForReport(props.report)
  void nextTick(() => {
    drawCharts()
  })
})

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') {
    document.removeEventListener('click', handleDocumentClick, true)
  }
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', handleWindowKeyDown)
  }
  if (highlightTimer) {
    clearTimeout(highlightTimer)
    highlightTimer = null
  }
  if (copiedExportTimer) {
    clearTimeout(copiedExportTimer)
    copiedExportTimer = null
  }
  disposeCharts()
})
</script>

<template>
  <article
    @mousedown="emit('activate')"
    :class="[
      'h-full flex flex-col min-w-0 overflow-hidden border-r border-hairline transition-shadow',
      !report && !summary ? 'bg-transparent' : 'bg-canvas',
      isActive && columnCount > 1 ? 'ring-inset ring-1 ring-accent/35' : '',
    ]"
  >
    <!-- Top Active Sakura Accent Bar (visible when comparing multiple columns) -->
    <div
      v-if="columnCount > 1"
      :class="[
        'h-[2.5px] w-full shrink-0 transition-colors',
        isActive ? 'bg-accent' : 'bg-transparent',
      ]"
    ></div>

    <!-- Column Drag & Close Strip (only for empty/loading slides when comparing multiple columns) -->
    <div
      v-if="columnCount > 1 && !report"
      draggable="true"
      @dragstart="emit('column-drag-start', $event)"
      @dragend="emit('column-drag-end')"
      class="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 border-b border-hairline bg-elevated select-none cursor-grab active:cursor-grabbing"
    >
      <div class="flex items-center gap-2 min-w-0">
        <span
          aria-hidden="true"
          title="Drag column left or right to reorder slides"
          class="font-mono text-[12px] text-ink-muted hover:text-ink-primary leading-none shrink-0"
        >
          ⋮⋮
        </span>
        <span
          v-if="!report && !summary"
          class="text-[11px] font-mono text-ink-muted truncate"
        >
          Select playbook or report
        </span>
      </div>

      <button
        type="button"
        aria-label="Close slide column"
        title="Close this slide column"
        @click.stop="emit('close')"
        class="ml-icon-btn w-6 h-6 shrink-0"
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
          <path d="M4 4l8 8M12 4l-8 8" />
        </svg>
      </button>
    </div>

    <!-- State 1: Unified Playbook Navigator / Comparison Picker -->
    <div
      v-if="!report && !summary"
      class="flex-1 min-h-0 overflow-y-auto overflow-x-hidden no-scrollbar px-5 py-6 sm:px-8"
    >
      <div class="w-full max-w-[760px] mx-auto flex flex-col gap-4">
        <!-- State 1 Header & Inline Context Controls (Country | Horizon) -->
        <AppCard ticks="top" class="p-4 flex flex-col gap-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h1 class="m-0 font-display font-semibold text-[18px] tracking-[-0.024em] text-ink-primary">
              {{
                lang === 'ru'
                  ? columnCount > 1
                    ? 'Сравнение'
                    : 'Модули'
                  : columnCount > 1
                    ? 'Compare'
                    : 'Playbooks'
              }}
            </h1>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-hairline">
            <!-- Country Select (all 25 sovereigns grouped) -->
            <div class="flex items-center gap-2 min-w-0">
              <span class="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-muted shrink-0">
                {{ lang === 'ru' ? 'Страна' : 'Country' }}
              </span>
              <AppSelect
                :model-value="pickerCountry"
                :groups="countrySelectGroups"
                :aria-label="lang === 'ru' ? 'Выбрать страну' : 'Target sovereign economy'"
                code-width-class="w-7"
                class="w-[210px] sm:w-[230px]"
                @update:model-value="(val) => handlePickerCountryChange(val as SovereignCountryCode)"
              />
            </div>

            <!-- Segmented Horizon Control (5Y / 10Y / 15Y / Max) -->
            <div class="flex items-center gap-2">
              <span class="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-muted shrink-0">
                {{ lang === 'ru' ? 'Горизонт' : 'Horizon' }}
              </span>
              <AppOptionGroup
                :model-value="columnHorizon"
                :options="horizonGroupOptions"
                size="sm"
                aria-label="Playbook historical horizon"
                @update:model-value="(val) => emit('update:columnHorizon', val as PlaybookHorizonCode)"
              />
            </div>
          </div>
        </AppCard>

        <!-- 1-Click Country Comparison (when comparing against a sibling column's playbook) -->
        <AppCard
          v-if="columnCount > 1 && compareSourcePlaybook"
          ticks="top"
          class="p-4 flex flex-col gap-3"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <AppBadge tone="accent">{{ compareSourcePlaybook.module_code }}</AppBadge>
              <span class="text-[13.5px] font-semibold text-ink-primary truncate">
                {{ lang === 'ru' ? compareSourcePlaybook.title_ru : compareSourcePlaybook.title }}
              </span>
            </div>
            <AppSelect
              size="sm"
              :model-value="pickerCountry"
              :groups="countrySelectGroups"
              aria-label="Choose country for comparison slide"
              code-width-class="w-7"
              class="w-[185px]"
              @update:model-value="(val) => handlePickerCountryChange(val as SovereignCountryCode)"
            />
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="ml-option-group">
              <button
                v-for="code in quickCompareCandidates"
                :key="`qcmp-${code}`"
                type="button"
                :disabled="Boolean(executingPlaybookId)"
                @click="emit('launch-playbook', { playbook: compareSourcePlaybook, country: code })"
                :class="[
                  'ml-option-item px-2.5 py-1 text-[11px]',
                  pickerCountry === code ? 'ml-option-item--active' : '',
                ]"
              >
                {{ code }}
              </button>
            </div>

            <AppButton
              variant="primary"
              :disabled="Boolean(executingPlaybookId)"
              class="!px-3 !py-1 font-mono !text-[11px]"
              @click="emit('launch-playbook', { playbook: compareSourcePlaybook, country: pickerCountry })"
            >
              Open {{ pickerCountry }} →
            </AppButton>
          </div>
        </AppCard>

        <!-- Unified 5-Domain Sovereign Playbook Menu (M0–M13) -->
        <AppCard class="p-4">
          <nav aria-label="Playbooks by macro domain" class="flex flex-col gap-4">
            <div
              v-for="domain in PLAYBOOK_DOMAINS"
              :key="`s1-dom-${domain.id}`"
              class="flex flex-col gap-1"
            >
              <div class="px-1 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
                {{ lang === 'ru' ? domain.labelRu : domain.labelEn }}
              </div>

              <div class="flex flex-col divide-y divide-hairline border-t border-hairline">
                <button
                  v-for="item in domain.items"
                  :key="`col-pb-${item.playbookId}`"
                  type="button"
                  :disabled="Boolean(executingPlaybookId) || !mergedPlaybooksById.get(item.playbookId)"
                  @click="launchDomainPlaybook(item.playbookId)"
                  class="group w-full py-2 px-1.5 flex items-baseline justify-between gap-4 text-left bg-transparent border-none hover:bg-subtle/75 transition cursor-pointer disabled:opacity-55"
                >
                  <div class="min-w-0 flex items-baseline gap-2.5">
                    <AppBadge
                      :tone="item.code === 'MATRIX' ? 'accent' : 'neutral'"
                      class="shrink-0"
                    >
                      {{ item.code }}
                    </AppBadge>
                    <div class="min-w-0 flex flex-col gap-0.5">
                      <span class="text-[13px] font-semibold text-ink-primary group-hover:text-accent-text transition-colors">
                        {{
                          lang === 'ru'
                            ? (mergedPlaybooksById.get(item.playbookId)?.title_ru ?? item.shortRu)
                            : (mergedPlaybooksById.get(item.playbookId)?.title ?? item.shortEn)
                        }}
                      </span>
                      <span
                        v-if="mergedPlaybooksById.get(item.playbookId)"
                        class="text-[12px] text-ink-muted line-clamp-1"
                      >
                        {{
                          lang === 'ru'
                            ? mergedPlaybooksById.get(item.playbookId)?.subtitle_ru
                            : mergedPlaybooksById.get(item.playbookId)?.subtitle
                        }}
                      </span>
                    </div>
                  </div>

                  <span class="font-mono text-[11px] text-ink-muted shrink-0 group-hover:text-accent-text transition-colors">
                    {{
                      executingPlaybookId === item.playbookId
                        ? lang === 'ru'
                          ? 'Запуск…'
                          : 'Running…'
                        : `${pickerCountry} →`
                    }}
                  </span>
                </button>
              </div>
            </div>
          </nav>
        </AppCard>

        <!-- Full Saved Reports List -->
        <AppCard
          v-if="savedReports.length > 0"
          ticks="none"
          class="px-3.5 py-2.5 flex flex-col gap-1.5"
        >
          <button
            type="button"
            :aria-expanded="savedReportsExpanded"
            @click="savedReportsExpanded = !savedReportsExpanded"
            class="w-full flex items-center justify-between gap-2 px-1 py-0.5 bg-transparent border-none font-mono text-[10.5px] font-semibold uppercase tracking-[0.06em] text-ink-muted hover:text-ink-primary transition cursor-pointer"
          >
            <span>
              {{ lang === 'ru' ? 'Сохранённые отчёты' : 'Saved reports' }} ({{ savedReports.length }})
            </span>
            <span class="font-mono text-[11px] text-accent-text">
              {{ savedReportsExpanded ? '▾' : '▸' }}
            </span>
          </button>

          <div
            v-if="savedReportsExpanded"
            class="flex flex-col divide-y divide-hairline max-h-[260px] overflow-y-auto no-scrollbar border-t border-hairline"
          >
            <button
              v-for="item in savedReports"
              :key="`col-rep-${item.id}`"
              type="button"
              @click="emit('select-report', item.id)"
              class="flex items-center justify-between gap-2 px-1.5 py-2 bg-transparent border-none hover:bg-subtle/70 text-left transition cursor-pointer"
            >
              <span class="text-[12.5px] text-ink-primary truncate">{{ item.title }}</span>
              <span class="font-mono text-[10.5px] text-ink-muted shrink-0 tabular-nums">{{ item.date }}</span>
            </button>
          </div>
        </AppCard>
      </div>
    </div>

    <!-- State 2: Loading or Error for an uncached persisted report -->
    <div
      v-else-if="!report"
      class="flex-1 min-h-0 overflow-y-auto overflow-x-hidden no-scrollbar px-5 py-6"
    >
      <div class="max-w-[680px] flex flex-col gap-4">
        <div v-if="summary" class="flex flex-col gap-1">
          <span class="font-mono text-[10px] uppercase tracking-[0.08em] text-accent-text font-semibold">
            {{ summary.kicker }}
          </span>
          <h1 class="m-0 font-display font-semibold text-[20px] leading-snug tracking-[-0.024em] text-ink-primary">
            {{ stripModulePrefix(summary.title) }}
          </h1>
        </div>

        <div
          v-if="detailLoading"
          aria-live="polite"
          role="status"
          class="text-[13px] text-ink-muted animate-pulse"
        >
          Loading saved report…
        </div>

        <div
          v-else-if="detailError"
          role="alert"
          class="ml-alert flex items-center justify-between gap-4 p-3.5 text-[13px]"
        >
          <span>{{ detailError }}</span>
          <AppButton variant="compact" @click="emit('retry-load')" class="shrink-0">
            Retry
          </AppButton>
        </div>
      </div>
    </div>

    <!-- State 3: Clean Chart-First Report Column (Vertical Chart Stack) -->
    <div v-else class="relative flex-1 min-h-0 flex flex-col overflow-hidden">
      <!-- Refreshing Blur Loading Overlay -->
      <div
        v-if="isRefreshingColumn"
        role="status"
        aria-live="polite"
        style="background-color: var(--bg-refresh-veil)"
        class="absolute inset-0 z-20 flex items-center justify-center backdrop-blur-[1.5px]"
      >
        <div
          class="inline-flex items-center gap-2.5 px-4 py-2 bg-elevated border border-strong shadow-md font-mono text-[11px] font-semibold text-ink-primary"
        >
          <span
            aria-hidden="true"
            class="inline-block w-3 h-3 rounded-full border-2 border-accent border-t-transparent animate-spin"
          ></span>
          <span>Refreshing…</span>
        </div>
      </div>

      <div
        :class="[
          'flex-1 min-h-0 overflow-y-auto overflow-x-hidden no-scrollbar flex flex-col transition-all duration-200',
          isRefreshingColumn ? 'blur-[2px] opacity-60 pointer-events-none select-none' : '',
        ]"
      >
        <!-- Unified Column Header: Draggable Title/Handle + Inline Module/Country/Horizon Selectors + Action Icons -->
        <header
          :class="[
            'shrink-0 w-full min-w-0 flex flex-col gap-2.5 border-b border-hairline bg-elevated',
            columnCount > 1 ? 'px-3.5 py-2.5' : 'px-4 py-3',
          ]"
        >
          <div class="flex items-start justify-between gap-2.5">
            <div
              :draggable="columnCount > 1"
              @dragstart="columnCount > 1 && emit('column-drag-start', $event)"
              @dragend="columnCount > 1 && emit('column-drag-end')"
              :class="[
                'flex items-start gap-2 min-w-0',
                columnCount > 1 ? 'cursor-grab active:cursor-grabbing' : '',
              ]"
            >
              <span
                v-if="columnCount > 1"
                aria-hidden="true"
                title="Drag column left or right to reorder slides"
                class="font-mono text-[12px] text-ink-muted hover:text-ink-primary leading-none shrink-0 pt-1.5 select-none"
              >
                ⋮⋮
              </span>
              <h1
                class="m-0 font-display font-semibold text-[17px] sm:text-[18px] tracking-[-0.024em] leading-snug text-ink-primary select-text min-w-0"
              >
                {{ displayReportTitle }}
              </h1>
            </div>

            <div class="flex items-center gap-0.5 shrink-0 pt-0.5">
              <!-- Split / Add Comparison Column Icon Button -->
              <button
                type="button"
                aria-label="Compare side-by-side"
                title="Open a side-by-side comparison column"
                @click.stop="emit('duplicate-compare')"
                class="ml-icon-btn w-6 h-6"
              >
                <svg
                  aria-hidden="true"
                  width="13"
                  height="13"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <rect x="2" y="2.5" width="12" height="11" rx="0.5" />
                  <path d="M8 2.5v11" />
                </svg>
              </button>

              <!-- Refresh Icon Button -->
              <button
                v-if="matchedPlaybook"
                type="button"
                :disabled="isRefreshingColumn || isStreaming"
                aria-label="Refresh upstream data"
                title="Force-fetch fresh upstream data (bypass cache)"
                @click.stop="emit('refresh-playbook')"
                class="ml-icon-btn w-6 h-6"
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
                  :class="isRefreshingColumn ? 'animate-spin' : ''"
                >
                  <path d="M13.5 8a5.5 5.5 0 1 1-1.4-3.65" />
                  <path d="M13.5 2.75v2.75h-2.75" />
                </svg>
              </button>

              <!-- Tech Info Icon with Hover & Click-to-Pin Popover -->
              <div
                :ref="(el) => setInfoWrapperRef('tech-info', el)"
                class="relative group"
              >
                <button
                  type="button"
                  aria-label="Technical metadata"
                  :aria-expanded="pinnedInfoKey === 'tech-info'"
                  :title="
                    lang === 'ru'
                      ? 'Техническая информация (клик — закрепить)'
                      : 'Technical metadata (click to pin)'
                  "
                  @click.stop="togglePinnedInfo('tech-info')"
                  :class="[
                    'ml-icon-btn relative w-6 h-6',
                    pinnedInfoKey === 'tech-info' ? 'ml-icon-btn--active' : '',
                  ]"
                >
                  <svg
                    aria-hidden="true"
                    width="13"
                    height="13"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  >
                    <circle cx="8" cy="8" r="6" />
                    <path d="M8 7.25v3.5" />
                    <circle cx="8" cy="5" r="0.5" fill="currentColor" stroke="none" />
                  </svg>
                  <span
                    v-if="cacheBadge"
                    aria-hidden="true"
                    :class="[
                      'absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full',
                      cacheDotClass(cacheBadge.tone),
                    ]"
                  ></span>
                </button>

                <div
                  role="tooltip"
                  @click.stop
                  :class="[
                    'transition-opacity duration-150 absolute right-0 top-full pt-1.5',
                    pinnedInfoKey === 'tech-info'
                      ? 'visible opacity-100 pointer-events-auto z-40'
                      : 'invisible opacity-0 pointer-events-none z-30 group-hover:visible group-hover:opacity-100 group-hover:pointer-events-auto group-hover:z-40 group-focus-within:visible group-focus-within:opacity-100 group-focus-within:pointer-events-auto group-focus-within:z-40',
                  ]"
                >
                  <div
                    class="ml-popover w-[240px] p-3 font-mono text-[10.5px] select-text flex flex-col gap-1.5"
                  >
                    <div class="flex items-center justify-between gap-2 pb-1 border-b border-hairline">
                      <span class="uppercase tracking-[0.06em] text-ink-muted text-[9.5px] font-semibold">
                        {{ lang === 'ru' ? 'Техническая информация' : 'Technical Info' }}
                      </span>
                      <span class="text-ink-muted text-[9.5px]">
                        {{ report.charts.length }}
                        {{ report.charts.length === 1 ? 'panel' : 'panels' }}
                      </span>
                    </div>
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-ink-muted">Cache</span>
                      <AppBadge :tone="cacheBadge?.tone === 'emerald' ? 'accent' : 'neutral'">
                        {{ cacheBadge ? cacheBadge.label : 'Saved / Local' }}
                      </AppBadge>
                    </div>
                    <div v-if="cacheBadge?.tooltip" class="text-[9.5px] leading-snug text-ink-muted">
                      {{ cacheBadge.tooltip }}
                    </div>
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-ink-muted">Engine</span>
                      <span class="text-ink-primary">{{ matchedPlaybook ? '0-LLM Playbook' : 'LLM Pipeline' }}</span>
                    </div>
                    <div v-if="matchedPlaybook" class="flex items-center justify-between gap-2">
                      <span class="text-ink-muted">Context</span>
                      <span class="text-ink-primary">{{ columnCountry }} / {{ columnHorizon.toUpperCase() }}</span>
                    </div>
                    <div v-if="report.date" class="flex items-center justify-between gap-2">
                      <span class="text-ink-muted">Date</span>
                      <span class="text-ink-primary">{{ report.date }}</span>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Close Slide Button (visible when comparing multiple columns) -->
              <button
                v-if="columnCount > 1"
                type="button"
                aria-label="Close slide column"
                title="Close this slide column"
                @click.stop="emit('close')"
                class="ml-icon-btn w-6 h-6"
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
                  <path d="M4 4l8 8M12 4l-8 8" />
                </svg>
              </button>
            </div>
          </div>

          <!-- Single-Line Inline Context Selectors (D-03 Recessed Matte Wells) -->
          <div
            :class="[
              'flex items-center flex-nowrap min-w-0',
              columnCount > 1 ? 'gap-1' : 'gap-1.5',
            ]"
            @click.stop
            @mousedown.stop="emit('activate')"
          >
            <AppSelect
              size="sm"
              :model-value="matchedPlaybook?.id ?? ''"
              :groups="moduleSelectGroups"
              :placeholder="lang === 'ru' ? 'Модуль…' : 'Module…'"
              :disabled="isRefreshingColumn || isStreaming"
              :aria-label="lang === 'ru' ? 'Выбрать модуль' : 'Select playbook module'"
              panel-min-width="315px"
              code-width-class="w-12"
              :class="
                columnCount > 1
                  ? 'flex-1 min-w-[82px] max-w-[235px]'
                  : 'flex-1 min-w-[105px] max-w-[235px]'
              "
              @update:model-value="handleState3ModuleSelect"
            />

            <AppSelect
              size="sm"
              :model-value="columnCountry"
              :groups="countrySelectGroups"
              :disabled="isRefreshingColumn || isStreaming"
              :aria-label="lang === 'ru' ? 'Выбрать страну' : 'Select sovereign country'"
              panel-min-width="225px"
              code-width-class="w-7"
              :class="
                columnCount > 1
                  ? 'w-[86px] xl:w-[108px] shrink-0'
                  : 'w-[145px] sm:w-[165px] shrink-0'
              "
              @update:model-value="handleState3CountrySelect"
            />

            <AppSelect
              size="sm"
              mono
              :model-value="columnHorizon"
              :options="horizonSelectOptions"
              :disabled="isRefreshingColumn || isStreaming"
              :aria-label="lang === 'ru' ? 'Выбрать горизонт' : 'Select time horizon'"
              panel-min-width="92px"
              :class="columnCount > 1 ? 'w-[60px] shrink-0' : 'w-[68px] shrink-0'"
              @update:model-value="handleState3HorizonSelect"
            />

            <!-- Multi-Peer Comparator Selector (`Peers [EA, DE ▾]`) -->
            <div
              v-if="supportsMultiPeers"
              ref="peersPopoverWrapperEl"
              class="relative inline-flex shrink-0"
            >
              <button
                type="button"
                :disabled="isRefreshingColumn || isStreaming"
                :aria-expanded="peersPopoverOpen"
                :title="
                  lang === 'ru'
                    ? `Корзина сравнения (макс. ${maxPeersCount})`
                    : `Comparator peer basket (max ${maxPeersCount})`
                "
                @click.stop="togglePeersPopover"
                :class="[
                  'ml-control-well text-[11px] font-mono inline-flex items-center gap-1 cursor-pointer select-none whitespace-nowrap disabled:opacity-50',
                  columnCount > 1 ? 'px-1.5 py-1' : 'px-2 py-1',
                  peersPopoverOpen ? 'ml-control-well--active' : '',
                ]"
              >
                <span class="text-ink-muted">{{ lang === 'ru' ? 'Peers' : 'Peers' }}</span>
                <span class="text-ink-primary font-semibold">[{{ peersButtonSummary }}]</span>
                <span aria-hidden="true" class="text-[10px] text-ink-muted leading-none">
                  {{ peersPopoverOpen ? '▴' : '▾' }}
                </span>
              </button>

              <!-- 0px-Corner Sovereign Basket Popover -->
              <div
                v-if="peersPopoverOpen"
                role="dialog"
                :aria-label="lang === 'ru' ? 'Выбор стран сравнения' : 'Select comparator peers'"
                @click.stop
                class="ml-popover absolute right-0 top-full mt-1 z-40 w-[284px] sm:w-[312px] flex flex-col"
              >
                <div
                  class="px-3 py-2 border-b border-hairline bg-subtle flex items-center justify-between gap-2"
                >
                  <span class="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                    {{ lang === 'ru' ? 'Ориентиры (Peers)' : 'Comparator Basket' }}
                  </span>
                  <AppBadge :tone="draftPeers.length >= maxPeersCount ? 'accent' : 'neutral'">
                    {{ draftPeers.length }} / {{ maxPeersCount }}
                  </AppBadge>
                </div>

                <!-- Quick Region Presets -->
                <div
                  class="px-2.5 py-1.5 border-b border-hairline flex flex-wrap items-center gap-1 bg-elevated"
                >
                  <button
                    type="button"
                    @click="applyPeerRegionPreset('cee')"
                    class="px-1.5 py-0.5 border border-hairline hover:border-strong bg-subtle font-mono text-[9.5px] text-ink-primary cursor-pointer"
                  >
                    CEE
                  </button>
                  <button
                    type="button"
                    @click="applyPeerRegionPreset('core-ea')"
                    class="px-1.5 py-0.5 border border-hairline hover:border-strong bg-subtle font-mono text-[9.5px] text-ink-primary cursor-pointer"
                  >
                    Core EA
                  </button>
                  <button
                    type="button"
                    @click="applyPeerRegionPreset('nordics')"
                    class="px-1.5 py-0.5 border border-hairline hover:border-strong bg-subtle font-mono text-[9.5px] text-ink-primary cursor-pointer"
                  >
                    Nordics
                  </button>
                  <button
                    type="button"
                    @click="applyPeerRegionPreset('global')"
                    class="px-1.5 py-0.5 border border-hairline hover:border-strong bg-subtle font-mono text-[9.5px] text-ink-primary cursor-pointer"
                  >
                    Global
                  </button>
                  <button
                    type="button"
                    @click="applyPeerRegionPreset('default')"
                    class="px-1.5 py-0.5 border border-hairline hover:border-strong bg-subtle font-mono text-[9.5px] text-accent-text font-semibold cursor-pointer"
                  >
                    Default
                  </button>
                </div>

                <!-- Grouped Sovereigns via AppLayerToggleRow -->
                <div class="max-h-[250px] overflow-y-auto p-2 flex flex-col gap-2">
                  <div
                    v-for="grp in peerSelectionGroups"
                    :key="`pgrp-${grp.id}`"
                    class="flex flex-col gap-1"
                  >
                    <div class="px-1 font-mono text-[9.5px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                      {{ grp.label }}
                    </div>
                    <AppLayerToggleRow
                      v-for="c in grp.countries"
                      :key="`peer-opt-${c.code}`"
                      :checked="isPeerDraftChecked(c.code)"
                      :disabled="isPeerDraftDisabled(c.code)"
                      :label="`${c.code} — ${lang === 'ru' ? c.nameRu : c.nameEn}`"
                      class="!py-1 !px-2 !text-[11.5px]"
                      @update:checked="() => togglePeerInDraft(c.code)"
                    />
                  </div>
                </div>

                <div
                  class="px-3 py-2 border-t border-hairline bg-subtle flex items-center justify-between gap-2"
                >
                  <span class="font-mono text-[10px] text-ink-muted truncate">
                    {{ draftPeers.join(', ') || '—' }}
                  </span>
                  <div class="flex items-center gap-1.5 shrink-0">
                    <AppButton
                      variant="compact"
                      class="!px-2 !py-0.5 font-mono !text-[10.5px]"
                      @click="peersPopoverOpen = false"
                    >
                      {{ lang === 'ru' ? 'Отмена' : 'Cancel' }}
                    </AppButton>
                    <AppButton
                      variant="primary"
                      :disabled="Boolean(enrichedMatchedPlaybook?.requires_peers && draftPeers.length === 0)"
                      class="!px-2.5 !py-0.5 font-mono !text-[10.5px]"
                      @click="applyDraftPeers"
                    >
                      {{ lang === 'ru' ? 'Применить' : 'Apply' }}
                    </AppButton>
                  </div>
                </div>
              </div>
            </div>

            <!-- Interactive Model Parameters Popover (Single-Line Trigger + Z-Index Popover) -->
            <div
              v-if="parameterSpecs.length > 0"
              ref="paramsPopoverWrapperEl"
              class="relative inline-flex shrink-0"
            >
              <button
                type="button"
                :disabled="isRefreshingColumn || isStreaming"
                :aria-expanded="paramsStripOpen"
                :title="
                  lang === 'ru'
                    ? 'Открыть параметры эконометрической модели'
                    : 'Toggle econometric model parameters'
                "
                @click.stop="
                  () => {
                    peersPopoverOpen = false
                    paramsStripOpen = !paramsStripOpen
                  }
                "
                :class="[
                  'ml-control-well text-[11px] font-mono inline-flex items-center gap-1 cursor-pointer select-none whitespace-nowrap disabled:opacity-50',
                  columnCount > 1 ? 'px-1.5 py-1' : 'px-2 py-1',
                  paramsStripOpen ? 'ml-control-well--active' : '',
                ]"
              >
                <span class="text-ink-primary font-medium">
                  {{ lang === 'ru' ? 'Парам.' : 'Params' }}
                </span>
                <AppBadge
                  v-if="modifiedAppliedParamCount > 0"
                  tone="accent"
                  class="!px-1.5 !py-0 !text-[9.5px]"
                >
                  {{ modifiedAppliedParamCount }}
                </AppBadge>
                <span aria-hidden="true" class="text-[10px] text-ink-muted leading-none">
                  {{ paramsStripOpen ? '▴' : '▾' }}
                </span>
              </button>

              <!-- Anchored 0px-Corner Model Parameters Popover -->
              <div
                v-if="paramsStripOpen"
                role="dialog"
                :aria-label="lang === 'ru' ? 'Параметры модели' : 'Model parameters'"
                @click.stop
                class="ml-popover absolute right-0 top-full mt-1 z-40 w-[290px] sm:w-[325px] flex flex-col"
              >
                <div
                  class="px-3 py-2 border-b border-hairline bg-subtle flex items-center justify-between gap-2"
                >
                  <span
                    class="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-muted"
                  >
                    {{ lang === 'ru' ? 'Параметры модели' : 'Model Parameters' }}
                  </span>
                  <AppBadge v-if="modifiedDraftParamCount > 0" tone="accent">
                    {{ modifiedDraftParamCount }} modified
                  </AppBadge>
                </div>

                <div class="p-3 flex flex-col gap-2.5">
                  <div
                    v-for="spec in parameterSpecs"
                    :key="`param-${spec.key}`"
                    class="flex items-center justify-between gap-2"
                  >
                    <!-- Number Parameter -->
                    <template v-if="spec.kind === 'number'">
                      <label
                        :for="`${columnId}-p-${spec.key}`"
                        class="font-mono text-[11px] text-ink-secondary min-w-0 truncate"
                      >
                        {{ lang === 'ru' ? spec.label_ru : spec.label }}
                      </label>
                      <div class="inline-flex items-center gap-1.5 shrink-0">
                        <input
                          :id="`${columnId}-p-${spec.key}`"
                          type="number"
                          :min="spec.min_val ?? undefined"
                          :max="spec.max_val ?? undefined"
                          :step="spec.step ?? 'any'"
                          :disabled="isRefreshingColumn || isStreaming"
                          :value="draftParams[spec.key] ?? spec.default"
                          @input="onNumberParamInput(spec, $event)"
                          @keydown.enter.prevent="runDraftModelSpec"
                          class="ml-control-well font-mono text-xs tabular-nums w-[76px] px-2 py-1 text-right text-ink-primary focus:outline-none"
                        />
                        <span
                          v-if="spec.unit"
                          class="font-mono text-[10px] text-ink-muted w-6 text-right"
                        >
                          {{ spec.unit }}
                        </span>
                      </div>
                    </template>

                    <!-- Select Parameter -->
                    <template v-else-if="spec.kind === 'select'">
                      <div class="w-full flex flex-col gap-1">
                        <span class="font-mono text-[10.5px] text-ink-secondary">
                          {{ lang === 'ru' ? spec.label_ru : spec.label }}
                        </span>
                        <AppSelect
                          size="sm"
                          mono
                          :searchable="false"
                          :model-value="String(draftParams[spec.key] ?? spec.default)"
                          :options="getSelectParamOptions(spec)"
                          :disabled="isRefreshingColumn || isStreaming"
                          :aria-label="lang === 'ru' ? spec.label_ru : spec.label"
                          panel-align="right"
                          panel-min-width="240px"
                          @update:model-value="(val) => setDraftParamValue(spec.key, val)"
                        />
                      </div>
                    </template>

                    <!-- Boolean Parameter -->
                    <template v-else-if="spec.kind === 'boolean'">
                      <AppLayerToggleRow
                        :checked="Boolean(draftParams[spec.key] ?? spec.default)"
                        :disabled="isRefreshingColumn || isStreaming"
                        :label="lang === 'ru' ? spec.label_ru : spec.label"
                        class="w-full !py-1.5 !px-2.5 !text-[11px]"
                        @update:checked="(val) => setDraftParamValue(spec.key, val)"
                      />
                    </template>
                  </div>
                </div>

                <div
                  class="px-3 py-2 border-t border-hairline bg-subtle flex items-center justify-between gap-2"
                >
                  <AppButton
                    variant="compact"
                    :disabled="
                      isRefreshingColumn ||
                      isStreaming ||
                      (modifiedDraftParamCount === 0 && modifiedAppliedParamCount === 0)
                    "
                    class="!px-2 !py-0.5 font-mono !text-[10.5px]"
                    @click="resetModelParams"
                  >
                    {{ lang === 'ru' ? 'Сброс' : 'Reset' }}
                  </AppButton>

                  <div class="flex items-center gap-1.5">
                    <AppButton
                      variant="compact"
                      class="!px-2 !py-0.5 font-mono !text-[10.5px]"
                      @click="paramsStripOpen = false"
                    >
                      {{ lang === 'ru' ? 'Закрыть' : 'Close' }}
                    </AppButton>
                    <AppButton
                      variant="primary"
                      :disabled="isRefreshingColumn || isStreaming"
                      class="!px-2.5 !py-0.5 font-mono !text-[10.5px]"
                      @click="runDraftModelSpec"
                    >
                      {{ lang === 'ru' ? 'Расчёт' : 'Run Spec' }}
                    </AppButton>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </header>

        <!-- Vertical Chart Stack / Dual-Column Grid + ReportLineagePanel Below (S-01 Elevated Sheets on Canvas) -->
        <div class="@container flex-1 w-full min-w-0 px-3.5 py-3.5 pb-10 flex flex-col gap-3.5 bg-canvas">
          <div
            v-if="detailError"
            role="alert"
            class="ml-alert px-4 py-2.5 text-[13px]"
          >
            {{ detailError }}
          </div>

          <!-- Architectural Corner-Tick Figure Cards (1-Column Stack or Dual-Column Grid) -->
          <section
            aria-label="Report charts"
            :class="[
              dualChartGrid
                ? 'grid grid-cols-1 @[860px]:grid-cols-2 gap-3.5 items-stretch'
                : 'flex flex-col gap-3.5',
            ]"
          >
            <AppCard
              v-for="(chart, origIdx) in report.charts"
              :key="chartDomKey(chart, origIdx)"
              as="figure"
              :ref="(el) => setFigureRef(chartDomKey(chart, origIdx), (el as { $el?: unknown })?.$el ?? el)"
              :class="[
                'group/fig m-0 flex flex-col min-w-0 transition-shadow',
                dualChartGrid && isHeatmapChartPayload(chart) ? '@[860px]:col-span-2' : '',
                highlightedChartKey === chartDomKey(chart, origIdx)
                  ? 'ring-1 ring-accent'
                  : '',
              ]"
            >
              <!-- Figure Header -->
              <figcaption class="px-3.5 pt-3 pb-1.5 flex flex-col gap-1 min-w-0">
                <div class="flex items-start justify-between gap-2 min-w-0">
                  <div class="flex flex-col gap-0.5 min-w-0">
                    <!-- Figure Index + Monochrome/Sakura Diagnostic Badges -->
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-accent-text">
                        FIG. {{ String(origIdx + 1).padStart(2, '0') }}
                      </span>
                      <AppBadge
                        v-for="badge in getChartDiagnosticBadges(chart, origIdx)"
                        :key="`inline-${badge.key}`"
                        :tone="mapDiagnosticTone(badge.tone)"
                        :title="badge.tooltip"
                      >
                        {{ badge.label }}
                      </AppBadge>
                    </div>

                    <h3 class="m-0 font-display text-[15px] font-semibold leading-snug tracking-[-0.02em] text-ink-primary select-text">
                      {{ chart.title }}
                    </h3>

                    <div
                      v-if="longUnitLabel(chart, origIdx) || longSecondaryUnitLabel(chart, origIdx)"
                      class="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-ink-muted"
                    >
                      <span v-if="longUnitLabel(chart, origIdx)">
                        {{ longUnitLabel(chart, origIdx) }}
                      </span>
                      <span v-if="longSecondaryUnitLabel(chart, origIdx)">
                        {{
                          isScatterChartPayload(chart)
                            ? longSecondaryUnitLabel(chart, origIdx)
                            : `Right: ${longSecondaryUnitLabel(chart, origIdx)}`
                        }}
                      </span>
                    </div>
                  </div>

                  <!-- Quiet Top-Right Icon Actions: [⊞] Grid, Pin, [i] Info, [↓] Export/Copy, [⤢] Expand -->
                  <div class="flex items-center gap-0.5 shrink-0">
                    <!-- Toggle Dual-Column Chart Grid (visible when column is wide enough and has 2+ charts) -->
                    <span
                      v-if="report.charts.length >= 2"
                      class="hidden @[860px]:inline-flex"
                    >
                      <button
                        type="button"
                        :aria-label="
                          dualChartGrid
                            ? lang === 'ru'
                              ? 'Переключить в 1 колонку'
                              : 'Switch to single-column chart layout'
                            : lang === 'ru'
                              ? 'Переключить в 2 колонки'
                              : 'Switch to dual-column chart grid'
                        "
                        :aria-pressed="dualChartGrid"
                        :title="
                          dualChartGrid
                            ? lang === 'ru'
                              ? 'Режим 1 колонки'
                              : 'Single-column layout'
                            : lang === 'ru'
                              ? 'Режим 2 колонок (2–4 графика на экране)'
                              : 'Dual-column grid (2–4 charts on screen)'
                        "
                        @click.stop="toggleDualChartGrid"
                        :class="[
                          'ml-icon-btn w-6 h-6',
                          dualChartGrid ? 'ml-icon-btn--active' : '',
                        ]"
                      >
                        <svg
                          aria-hidden="true"
                          width="12"
                          height="12"
                          viewBox="0 0 16 16"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="1.5"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                        >
                          <rect x="2" y="2" width="4.75" height="4.75" rx="0.5" />
                          <rect x="9.25" y="2" width="4.75" height="4.75" rx="0.5" />
                          <rect x="2" y="9.25" width="4.75" height="4.75" rx="0.5" />
                          <rect x="9.25" y="9.25" width="4.75" height="4.75" rx="0.5" />
                        </svg>
                      </button>
                    </span>

                    <!-- Pin to Research Dossier -->
                    <AppPinButton
                      :pinned="isFigurePinned(chart)"
                      size="sm"
                      pin-title="Pin figure to Research Dossier (/dossier)"
                      unpin-title="Pinned to Research Dossier (click to unpin)"
                      @toggle="togglePinFigure(chart)"
                    />
                    <!-- Chart Source, Reading Guide & Diagnostics Info Popover -->
                    <div
                      v-if="
                        chart.source ||
                        getChartDiagnosticBadges(chart, origIdx).length > 0 ||
                        getChartHowToReadLines(chart, origIdx).length > 0
                      "
                      :ref="(el) => setInfoWrapperRef(`chart-info:${chartDomKey(chart, origIdx)}`, el)"
                      class="relative group"
                    >
                      <button
                        type="button"
                        aria-label="Chart info"
                        :aria-expanded="pinnedInfoKey === `chart-info:${chartDomKey(chart, origIdx)}`"
                        :title="
                          lang === 'ru'
                            ? 'Как читать, источник и диагностика (клик — закрепить)'
                            : 'How to read, source & diagnostics (click to pin)'
                        "
                        @click.stop="togglePinnedInfo(`chart-info:${chartDomKey(chart, origIdx)}`)"
                        :class="[
                          'ml-icon-btn w-6 h-6',
                          pinnedInfoKey === `chart-info:${chartDomKey(chart, origIdx)}`
                            ? 'ml-icon-btn--active'
                            : '',
                        ]"
                      >
                        <svg
                          aria-hidden="true"
                          width="13"
                          height="13"
                          viewBox="0 0 16 16"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="1.5"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                        >
                          <circle cx="8" cy="8" r="6" />
                          <path d="M8 7.25v3.5" />
                          <circle cx="8" cy="5" r="0.5" fill="currentColor" stroke="none" />
                        </svg>
                      </button>

                      <div
                        role="tooltip"
                        @click.stop
                        :class="[
                          'transition-opacity duration-150 absolute right-0 top-full pt-1.5',
                          pinnedInfoKey === `chart-info:${chartDomKey(chart, origIdx)}`
                            ? 'visible opacity-100 pointer-events-auto z-40'
                            : 'invisible opacity-0 pointer-events-none z-30 group-hover:visible group-hover:opacity-100 group-hover:pointer-events-auto group-hover:z-40 group-focus-within:visible group-focus-within:opacity-100 group-focus-within:pointer-events-auto group-focus-within:z-40',
                        ]"
                      >
                        <div
                          class="ml-popover w-[300px] sm:w-[332px] p-3 font-mono text-[10.5px] select-text flex flex-col gap-2"
                        >
                          <div
                            v-if="getChartHowToReadLines(chart, origIdx).length > 0"
                            class="flex flex-col gap-1.5"
                          >
                            <span
                              class="uppercase tracking-[0.06em] text-ink-muted text-[9.5px] font-semibold"
                            >
                              {{ lang === 'ru' ? 'Как читать' : 'How to read' }}
                            </span>
                            <div class="flex flex-col gap-1 font-sans text-[11.5px] leading-[1.4] text-ink-secondary">
                              <div
                                v-for="item in getChartHowToReadLines(chart, origIdx)"
                                :key="item.key"
                              >
                                <strong class="font-mono text-[9.5px] uppercase tracking-[0.04em] text-ink-primary font-semibold mr-1.5">{{ item.label }}:</strong>{{ item.text }}
                              </div>
                            </div>
                          </div>

                          <div
                            v-if="chart.source"
                            :class="[
                              'flex flex-col gap-1',
                              getChartHowToReadLines(chart, origIdx).length > 0
                                ? 'pt-2 border-t border-hairline'
                                : '',
                            ]"
                          >
                            <span
                              class="uppercase tracking-[0.06em] text-ink-muted text-[9.5px] font-semibold"
                            >
                              {{ lang === 'ru' ? 'Источник' : 'Source' }}
                            </span>
                            <span class="leading-snug text-ink-primary break-words">
                              {{ chart.source }}
                            </span>
                          </div>

                          <div
                            v-if="getChartDiagnosticBadges(chart, origIdx).length > 0"
                            :class="[
                              'flex flex-col gap-1.5',
                              chart.source || getChartHowToReadLines(chart, origIdx).length > 0
                                ? 'pt-2 border-t border-hairline'
                                : '',
                            ]"
                          >
                            <span
                              class="uppercase tracking-[0.06em] text-ink-muted text-[9.5px] font-semibold"
                            >
                              {{ lang === 'ru' ? 'Диагностика' : 'Diagnostics' }}
                            </span>
                            <div class="flex flex-wrap items-center gap-1">
                              <AppBadge
                                v-for="badge in getChartDiagnosticBadges(chart, origIdx)"
                                :key="badge.key"
                                :tone="mapDiagnosticTone(badge.tone)"
                                :title="badge.tooltip"
                              >
                                {{ badge.label }}
                              </AppBadge>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    <!-- Unified Split Export & Copy Dropdown (PNG / SVG / CSV) -->
                    <div
                      :ref="(el) => setExportWrapperRef(chartDomKey(chart, origIdx), el)"
                      class="relative"
                      @click.stop
                    >
                      <button
                        type="button"
                        aria-label="Export chart"
                        :aria-expanded="openExportMenuKey === chartDomKey(chart, origIdx)"
                        title="Export chart as PNG, SVG, or CSV"
                        @click="toggleExportMenu(chartDomKey(chart, origIdx))"
                        :class="[
                          'ml-icon-btn w-6 h-6',
                          openExportMenuKey === chartDomKey(chart, origIdx)
                            ? 'bg-subtle text-ink-primary'
                            : '',
                        ]"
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
                        >
                          <path d="M8 2.5v8" />
                          <path d="M4.75 7.5 8 10.75l3.25-3.25" />
                          <path d="M3 13.25h10" />
                        </svg>
                      </button>

                      <div
                        v-if="openExportMenuKey === chartDomKey(chart, origIdx)"
                        role="menu"
                        class="ml-popover absolute right-0 top-full mt-1.5 z-40 min-w-[168px] py-1 flex flex-col font-mono text-[11px]"
                      >
                        <!-- PNG Row -->
                        <div
                          v-if="getChartEngine(chart, origIdx) === 'echarts'"
                          class="flex items-center justify-between px-2 py-1 hover:bg-subtle/70 transition"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            @click="
                              () => {
                                exportChartPng(chart, origIdx)
                                closeExportMenu()
                              }
                            "
                            class="flex-1 text-left bg-transparent border-none text-ink-primary cursor-pointer flex items-center justify-between pr-2"
                          >
                            <span>PNG</span>
                            <span class="text-[9.5px] text-ink-muted">2×</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            aria-label="Copy PNG to clipboard"
                            title="Copy PNG to clipboard"
                            @click.stop="copyChartPng(chart, origIdx)"
                            :class="[
                              'w-6 h-6 shrink-0 inline-flex items-center justify-center bg-subtle border-none transition cursor-pointer',
                              copiedExportKey === `${chartDomKey(chart, origIdx)}:png`
                                ? 'text-positive'
                                : 'text-ink-muted hover:text-ink-primary',
                            ]"
                          >
                            <svg
                              v-if="copiedExportKey === `${chartDomKey(chart, origIdx)}:png`"
                              aria-hidden="true"
                              width="12"
                              height="12"
                              viewBox="0 0 16 16"
                              fill="none"
                              stroke="currentColor"
                              stroke-width="2"
                              stroke-linecap="round"
                              stroke-linejoin="round"
                            >
                              <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
                            </svg>
                            <svg
                              v-else
                              aria-hidden="true"
                              width="12"
                              height="12"
                              viewBox="0 0 16 16"
                              fill="none"
                              stroke="currentColor"
                              stroke-width="1.5"
                              stroke-linecap="round"
                              stroke-linejoin="round"
                            >
                              <rect x="5.5" y="5.5" width="8" height="8" rx="0.8" />
                              <path d="M10.5 5.5V3.7a1.2 1.2 0 0 0-1.2-1.2H3.7a1.2 1.2 0 0 0-1.2 1.2v5.6a1.2 1.2 0 0 0 1.2 1.2h1.8" />
                            </svg>
                          </button>
                        </div>

                        <!-- SVG Row -->
                        <div
                          v-if="isObservablePlotCompatible(chart)"
                          class="flex items-center justify-between px-2 py-1 hover:bg-subtle/70 transition"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            @click="
                              () => {
                                exportChartSvg(chart, origIdx)
                                closeExportMenu()
                              }
                            "
                            class="flex-1 text-left bg-transparent border-none text-ink-primary cursor-pointer flex items-center justify-between pr-2"
                          >
                            <span>SVG</span>
                            <span class="text-[9.5px] text-ink-muted">Vector</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            aria-label="Copy SVG to clipboard"
                            title="Copy SVG markup to clipboard"
                            @click.stop="copyChartSvg(chart, origIdx)"
                            :class="[
                              'w-6 h-6 shrink-0 inline-flex items-center justify-center bg-subtle border-none transition cursor-pointer',
                              copiedExportKey === `${chartDomKey(chart, origIdx)}:svg`
                                ? 'text-positive'
                                : 'text-ink-muted hover:text-ink-primary',
                            ]"
                          >
                            <svg
                              v-if="copiedExportKey === `${chartDomKey(chart, origIdx)}:svg`"
                              aria-hidden="true"
                              width="12"
                              height="12"
                              viewBox="0 0 16 16"
                              fill="none"
                              stroke="currentColor"
                              stroke-width="2"
                              stroke-linecap="round"
                              stroke-linejoin="round"
                            >
                              <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
                            </svg>
                            <svg
                              v-else
                              aria-hidden="true"
                              width="12"
                              height="12"
                              viewBox="0 0 16 16"
                              fill="none"
                              stroke="currentColor"
                              stroke-width="1.5"
                              stroke-linecap="round"
                              stroke-linejoin="round"
                            >
                              <rect x="5.5" y="5.5" width="8" height="8" rx="0.8" />
                              <path d="M10.5 5.5V3.7a1.2 1.2 0 0 0-1.2-1.2H3.7a1.2 1.2 0 0 0-1.2 1.2v5.6a1.2 1.2 0 0 0 1.2 1.2h1.8" />
                            </svg>
                          </button>
                        </div>

                        <!-- CSV Row -->
                        <div class="flex items-center justify-between px-2 py-1 hover:bg-subtle/70 transition">
                          <button
                            type="button"
                            role="menuitem"
                            @click="
                              () => {
                                exportChartCsv(chart, origIdx)
                                closeExportMenu()
                              }
                            "
                            class="flex-1 text-left bg-transparent border-none text-ink-primary cursor-pointer flex items-center justify-between pr-2"
                          >
                            <span>CSV</span>
                            <span class="text-[9.5px] text-ink-muted">Data</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            aria-label="Copy CSV to clipboard"
                            title="Copy CSV data to clipboard"
                            @click.stop="copyChartCsv(chart, origIdx)"
                            :class="[
                              'w-6 h-6 shrink-0 inline-flex items-center justify-center bg-subtle border-none transition cursor-pointer',
                              copiedExportKey === `${chartDomKey(chart, origIdx)}:csv`
                                ? 'text-positive'
                                : 'text-ink-muted hover:text-ink-primary',
                            ]"
                          >
                            <svg
                              v-if="copiedExportKey === `${chartDomKey(chart, origIdx)}:csv`"
                              aria-hidden="true"
                              width="12"
                              height="12"
                              viewBox="0 0 16 16"
                              fill="none"
                              stroke="currentColor"
                              stroke-width="2"
                              stroke-linecap="round"
                              stroke-linejoin="round"
                            >
                              <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
                            </svg>
                            <svg
                              v-else
                              aria-hidden="true"
                              width="12"
                              height="12"
                              viewBox="0 0 16 16"
                              fill="none"
                              stroke="currentColor"
                              stroke-width="1.5"
                              stroke-linecap="round"
                              stroke-linejoin="round"
                            >
                              <rect x="5.5" y="5.5" width="8" height="8" rx="0.8" />
                              <path d="M10.5 5.5V3.7a1.2 1.2 0 0 0-1.2-1.2H3.7a1.2 1.2 0 0 0-1.2 1.2v5.6a1.2 1.2 0 0 0 1.2 1.2h1.8" />
                            </svg>
                          </button>
                        </div>

                        <!-- Python (.py) Row -->
                        <div
                          v-if="chart.python_snippet?.trim()"
                          class="flex items-center justify-between px-2 py-1 hover:bg-subtle/70 transition border-t border-hairline"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            @click="
                              () => {
                                exportChartPython(chart, origIdx)
                                closeExportMenu()
                              }
                            "
                            class="flex-1 text-left bg-transparent border-none text-ink-primary cursor-pointer flex items-center justify-between pr-2"
                          >
                            <span>Python (.py)</span>
                            <span class="text-[9.5px] text-ink-muted">Code</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            aria-label="Copy Python snippet to clipboard"
                            title="Copy MacroClient Python snippet to clipboard"
                            @click.stop="copyChartPython(chart, origIdx)"
                            :class="[
                              'w-6 h-6 shrink-0 inline-flex items-center justify-center bg-subtle border-none transition cursor-pointer',
                              copiedExportKey === `${chartDomKey(chart, origIdx)}:py`
                                ? 'text-positive'
                                : 'text-ink-muted hover:text-ink-primary',
                            ]"
                          >
                            <svg
                              v-if="copiedExportKey === `${chartDomKey(chart, origIdx)}:py`"
                              aria-hidden="true"
                              width="12"
                              height="12"
                              viewBox="0 0 16 16"
                              fill="none"
                              stroke="currentColor"
                              stroke-width="2"
                              stroke-linecap="round"
                              stroke-linejoin="round"
                            >
                              <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
                            </svg>
                            <svg
                              v-else
                              aria-hidden="true"
                              width="12"
                              height="12"
                              viewBox="0 0 16 16"
                              fill="none"
                              stroke="currentColor"
                              stroke-width="1.5"
                              stroke-linecap="round"
                              stroke-linejoin="round"
                            >
                              <rect x="5.5" y="5.5" width="8" height="8" rx="0.8" />
                              <path d="M10.5 5.5V3.7a1.2 1.2 0 0 0-1.2-1.2H3.7a1.2 1.2 0 0 0-1.2 1.2v5.6a1.2 1.2 0 0 0 1.2 1.2h1.8" />
                            </svg>
                          </button>
                        </div>
                      </div>
                    </div>

                    <!-- Expand to 16:9 Presentation Lightbox -->
                    <button
                      type="button"
                      aria-label="Expand chart"
                      title="Open widescreen 16:9 interactive lightbox"
                      @click="openChartLightbox(origIdx)"
                      class="ml-icon-btn w-6 h-6"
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
                      >
                        <path d="M9.5 2.5h4v4" />
                        <path d="M13.5 2.5 8.75 7.25" />
                        <path d="M6.5 13.5h-4v-4" />
                        <path d="M2.5 13.5 7.25 8.75" />
                      </svg>
                    </button>
                  </div>
                </div>
              </figcaption>

              <!-- Chart Canvas + Compact Right-Side Controls Rail -->
              <div class="mt-auto px-3.5 pb-3 pt-1 flex items-stretch gap-2 min-w-0">
                <div
                  v-if="getChartEngine(chart, origIdx) === 'plot'"
                  :class="[
                    'ml-plot-stage flex-1 min-w-0 overflow-hidden',
                    dualChartGrid ? 'h-[360px] @[860px]:h-[290px]' : 'h-[360px]',
                  ]"
                >
                  <ObservablePlotChart
                    :chart="getPreparedChart(chart, origIdx)"
                    :active-layer-ids="getActiveLayerIds(chart, origIdx)"
                    :spread-fill="isChartSpreadFill(chart, origIdx)"
                  />
                </div>

                <div
                  v-else
                  :ref="(el) => setChartRef(chartDomKey(chart, origIdx), el)"
                  :style="getChartCanvasStyle(chart)"
                  :class="[
                    'ml-plot-stage flex-1 min-w-0',
                    isHeatmapChartPayload(chart)
                      ? ''
                      : dualChartGrid
                        ? 'h-[360px] @[860px]:h-[290px]'
                        : 'h-[360px]',
                  ]"
                ></div>

                <ChartLayersControl
                  v-if="shouldShowLayerControls(chart, origIdx)"
                  layout="rail"
                  :available-layers="chart.available_layers ?? []"
                  :active-layer-ids="getActiveLayerIds(chart, origIdx)"
                  :has-panel-group-sibling="hasPanelGroupSibling(report.charts, chart, origIdx)"
                  :panel-group="chart.panel_group"
                  :can-spread-fill="canSpreadFillChart(chart)"
                  :spread-fill-active="isChartSpreadFill(chart, origIdx)"
                  :can-trend-regime="canTrendRegimeChart(getPreparedChart(chart, origIdx))"
                  :trend-regime-active="isChartTrendRegime(chart, origIdx)"
                  :can-rebase="canRebaseChart(chart, origIdx)"
                  :rebased="isChartRebased(chart, origIdx)"
                  :rebase-base-period="getRebaseBasePeriod(chart, origIdx)"
                  :can-use-plot="isObservablePlotCompatible(chart)"
                  :render-engine="getChartEngine(chart, origIdx)"
                  :can-horizon-zoom="canHorizonZoomChart(chart)"
                  :horizon="getChartHorizon(chart, origIdx)"
                  :horizon-presets="HORIZON_PRESETS"
                  :can-cues="canShowVisualCues(chart)"
                  :cues-active="isChartCuesActive(chart, origIdx)"
                  @update:active-layer-ids="(next) => updateChartLayers(chart, origIdx, next)"
                  @update:spread-fill-active="(next) => updateChartSpreadFill(chart, origIdx, next)"
                  @update:trend-regime-active="(next) => updateChartTrendRegime(chart, origIdx, next)"
                  @update:rebased="(next) => updateChartRebased(chart, origIdx, next)"
                  @update:render-engine="(next) => updateChartEngine(chart, origIdx, next)"
                  @update:horizon="(next) => updateChartHorizon(chart, origIdx, next)"
                  @update:cues-active="(next) => updateChartCues(chart, origIdx, next)"
                  @focus-panel-group="(pg) => focusPanelGroup(pg, origIdx)"
                />
              </div>

              <div
                v-if="
                  getChartEngine(chart, origIdx) === 'echarts' &&
                  (isScatterChartPayload(chart) || isHeatmapChartPayload(chart))
                "
                class="px-3.5 pb-2.5 -mt-1 flex flex-wrap items-baseline justify-end gap-x-3 gap-y-1 text-[11px] text-ink-muted"
              >
                <span v-if="isHeatmapChartPayload(chart)" class="font-mono text-[10.5px]">
                  Robust Z-score matrix
                </span>
                <span v-else-if="isScatterChartPayload(chart)" class="font-mono text-[10.5px]">
                  Hollow: start, bold: latest
                </span>
              </div>
            </AppCard>
          </section>

          <!-- Below Charts: Collapsible Datasets, Methodology & Lineage, Analytical Skills, Series Diagnostics -->
          <ReportLineagePanel
            :report="report"
            :lang="lang"
            :downloading-dataset="downloadingDataset"
            @download-csv="handleDownloadCsv"
            @report-updated="(updated) => emit('report-updated', updated)"
          />
        </div>
      </div>
    </div>

    <!-- Per-Column Widescreen 16:9 Interactive Chart Lightbox Modal -->
    <ChartLightboxModal
      v-if="lightboxChartIndex !== null && lightboxChart !== null"
      :open="lightboxChartIndex !== null && lightboxChart !== null"
      :chart="lightboxChart"
      :prepared-chart="lightboxPreparedChart"
      :chart-index="lightboxChartIndex ?? 0"
      :total-charts="report?.charts?.length ?? 1"
      :option="lightboxOption"
      :engine="
        lightboxChart && lightboxChartIndex !== null
          ? getChartEngine(lightboxChart, lightboxChartIndex)
          : 'echarts'
      "
      :can-use-plot="lightboxChart ? isObservablePlotCompatible(lightboxChart) : false"
      :horizon="
        lightboxChart && lightboxChartIndex !== null
          ? getChartHorizon(lightboxChart, lightboxChartIndex)
          : 'MAX'
      "
      :can-horizon-zoom="lightboxChart ? canHorizonZoomChart(lightboxChart) : false"
      :can-rebase="
        lightboxChart && lightboxChartIndex !== null
          ? canRebaseChart(lightboxChart, lightboxChartIndex)
          : false
      "
      :rebased="
        lightboxChart && lightboxChartIndex !== null
          ? isChartRebased(lightboxChart, lightboxChartIndex)
          : false
      "
      :rebase-base-period="
        lightboxChart && lightboxChartIndex !== null
          ? getRebaseBasePeriod(lightboxChart, lightboxChartIndex)
          : null
      "
      :can-spread-fill="lightboxChart ? canSpreadFillChart(lightboxChart) : false"
      :spread-fill="
        lightboxChart && lightboxChartIndex !== null
          ? isChartSpreadFill(lightboxChart, lightboxChartIndex)
          : false
      "
      :can-trend-regime="
        lightboxPreparedChart ? canTrendRegimeChart(lightboxPreparedChart) : false
      "
      :trend-regime="
        lightboxChart && lightboxChartIndex !== null
          ? isChartTrendRegime(lightboxChart, lightboxChartIndex)
          : false
      "
      :can-cues="lightboxChart ? canShowVisualCues(lightboxChart) : false"
      :cues="
        lightboxChart && lightboxChartIndex !== null
          ? isChartCuesActive(lightboxChart, lightboxChartIndex)
          : false
      "
      :active-layer-ids="
        lightboxChart && lightboxChartIndex !== null
          ? getActiveLayerIds(lightboxChart, lightboxChartIndex)
          : []
      "
      :has-panel-group-sibling="
        lightboxChart && lightboxChartIndex !== null && report
          ? hasPanelGroupSibling(report.charts, lightboxChart, lightboxChartIndex)
          : false
      "
      :how-to-read-lines="
        lightboxChart && lightboxChartIndex !== null
          ? getChartHowToReadLines(lightboxChart, lightboxChartIndex)
          : []
      "
      :diagnostic-badges="
        lightboxChart && lightboxChartIndex !== null
          ? getChartDiagnosticBadges(lightboxChart, lightboxChartIndex)
          : []
      "
      :report-datasets="report?.datasets ?? []"
      :sibling-charts="report?.charts ?? []"
      :matched-diagnostics="lightboxMatchedDiagnostics"
      :lang="lang"
      :copied-export-token="copiedExportKey"
      :python-copied="
        lightboxChart && lightboxChartIndex !== null
          ? copiedExportKey === `${chartDomKey(lightboxChart, lightboxChartIndex)}:py`
          : false
      "
      :pinned-to-dossier="lightboxChart ? isFigurePinned(lightboxChart) : false"
      @close="closeChartLightbox"
      @prev-chart="goToPrevLightboxChart"
      @next-chart="goToNextLightboxChart"
      @select-chart="selectLightboxChart"
      @update:engine="
        (next) =>
          lightboxChart &&
          lightboxChartIndex !== null &&
          updateChartEngine(lightboxChart, lightboxChartIndex, next)
      "
      @update:horizon="
        (next) =>
          lightboxChart &&
          lightboxChartIndex !== null &&
          updateChartHorizon(lightboxChart, lightboxChartIndex, next)
      "
      @update:rebased="
        (next) =>
          lightboxChart &&
          lightboxChartIndex !== null &&
          updateChartRebased(lightboxChart, lightboxChartIndex, next)
      "
      @update:spread-fill="
        (next) =>
          lightboxChart &&
          lightboxChartIndex !== null &&
          updateChartSpreadFill(lightboxChart, lightboxChartIndex, next)
      "
      @update:trend-regime="
        (next) =>
          lightboxChart &&
          lightboxChartIndex !== null &&
          updateChartTrendRegime(lightboxChart, lightboxChartIndex, next)
      "
      @update:cues="
        (next) =>
          lightboxChart &&
          lightboxChartIndex !== null &&
          updateChartCues(lightboxChart, lightboxChartIndex, next)
      "
      @update:active-layer-ids="
        (next) =>
          lightboxChart &&
          lightboxChartIndex !== null &&
          updateChartLayers(lightboxChart, lightboxChartIndex, next)
      "
      @export-csv="
        () =>
          lightboxChart &&
          lightboxChartIndex !== null &&
          exportChartCsv(lightboxChart, lightboxChartIndex)
      "
      @export-svg="
        () =>
          lightboxChart &&
          lightboxChartIndex !== null &&
          exportChartSvg(lightboxChart, lightboxChartIndex)
      "
      @copy-svg="
        () =>
          lightboxChart &&
          lightboxChartIndex !== null &&
          copyChartSvg(lightboxChart, lightboxChartIndex)
      "
      @copy-csv="
        () =>
          lightboxChart &&
          lightboxChartIndex !== null &&
          copyChartCsv(lightboxChart, lightboxChartIndex)
      "
      @copy-python="
        () =>
          lightboxChart &&
          lightboxChartIndex !== null &&
          copyChartPython(lightboxChart, lightboxChartIndex)
      "
      @toggle-pin-dossier="() => lightboxChart && togglePinFigure(lightboxChart)"
      @focus-panel-group="
        (pg) => {
          const srcIdx = lightboxChartIndex ?? undefined
          closeChartLightbox()
          focusPanelGroup(pg, srcIdx)
        }
      "
    />
  </article>
</template>
