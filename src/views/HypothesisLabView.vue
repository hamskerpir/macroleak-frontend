<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import AppBadge, { type AppBadgeTone } from '@/components/AppBadge.vue'
import AppButton from '@/components/AppButton.vue'
import LabChartCard from '@/components/LabChartCard.vue'
import ResidualDiagnosticsQuad from '@/components/ResidualDiagnosticsQuad.vue'
import AppCard from '@/components/ui/AppCard.vue'
import AppOptionGroup, { type AppOptionItem } from '@/components/ui/AppOptionGroup.vue'
import AppSelect, { type AppSelectGroup } from '@/components/ui/AppSelect.vue'
import AppUpdatingStage from '@/components/ui/AppUpdatingStage.vue'
import type { ModelMetricStatus } from '@/api/modelsLab'
import {
  SOVEREIGN_COUNTRY_GROUPS,
  isPlaybookHorizonCode,
  isSovereignCountryCode,
  type PlaybookHorizonCode,
  type SovereignCountryCode,
} from '@/api/playbooks'
import { fetchReferenceCatalog, type ReferenceConceptInfo } from '@/api/reference'
import { PEER_BASKET_PRESETS, type PeerBasketPreset } from '@/api/sovereigns'
import {
  FALLBACK_TEST_CATALOG,
  analyzeVintageRevisions,
  computeDeterministicMultipleTestingLedger,
  correctMultipleTestingLedger,
  fetchAvailableVintages,
  fetchTestCatalog,
  normalizeBackendLedgerOutput,
  runHypothesisTest,
  type HypothesisVerdictCode,
  type LedgerCorrectedRow,
  type LedgerPValueInput,
  type MultipleTestingLedgerOutput,
  type StatisticalTestSpec,
  type TestPreFlightTransform,
  type TestRunResponse,
  type VintageAnalyzeResponse,
  type VintageSeriesInventoryItem,
  type VintageTriangleRow,
  type VintagesAvailableResponse,
} from '@/api/testsLab'
import { buildConceptSelectGroups } from '@/constants/fallbackConcepts'
import {
  classifyStationarityShort,
  formatPValue,
  resolvePValueHeatmapClass,
  resolveTestIdHeatmapPolarity,
} from '@/utils/diagnosticsFormat'

type LabWorkspaceMode = 'runner' | 'vintages'

const LEDGER_STORAGE_KEY = 'macroleak:hypothesis-ledger:v1'

interface StoredLedgerState {
  version: 1
  alpha: number
  inputs: LedgerPValueInput[]
  romanoWolfById: Record<string, number | null>
}

const route = useRoute()

const workspaceMode = ref<LabWorkspaceMode>('runner')
const catalogTests = ref<StatisticalTestSpec[]>([...FALLBACK_TEST_CATALOG])
const catalogConcepts = ref<ReferenceConceptInfo[]>([])

// Mode 1: Formal Hypothesis Runner specification state
const selectedTestId = ref<string>('adf_kpss_za')
const focusCountry = ref<SovereignCountryCode>('CZ')
const panelCountries = ref<SovereignCountryCode[]>(['CZ', 'PL', 'HU', 'SK', 'DE', 'AT'])
const activePanelPresetId = ref<string>('custom')
const testVariables = ref<string[]>(['inflation_headline_yoy'])
const transform = ref<TestPreFlightTransform>('level')
const horizon = ref<PlaybookHorizonCode>('15y')
const alphaStr = ref<string>('0.05')

// Test-specific dynamic controls
const maxBreaks = ref<number>(3)
const breakPeriod = ref<string>('2022-Q1')
const ghModel = ref<string>('C')
const maxLags = ref<number>(4)
const lossFunction = ref<string>('squared')

const runningTest = ref(false)
const testError = ref<string | null>(null)
const testResult = ref<TestRunResponse | null>(null)
let testAbortController: AbortController | null = null

const testPythonCopied = ref(false)
let testPythonTimer: ReturnType<typeof setTimeout> | null = null

// Multiple Testing Ledger state (persisted in sessionStorage)
const ledgerInputs = ref<LedgerPValueInput[]>([])
const romanoWolfMap = ref<Record<string, number | null>>({})
const ledgerOutput = ref<MultipleTestingLedgerOutput>({
  alpha: 0.05,
  total_tests: 0,
  raw_significant: 0,
  holm_significant: 0,
  bh_significant: 0,
  entries: [],
})
const confirmClearLedgerArmed = ref(false)
let confirmClearLedgerTimer: ReturnType<typeof setTimeout> | null = null

// Mode 2: Vintage Revisions & News-vs-Noise state
const vintagesInventory = ref<VintagesAvailableResponse | null>(null)
const vintagesInventoryLoading = ref(false)
const vintageConceptId = ref<string>('real_gdp_yoy')
const vintageCountry = ref<SovereignCountryCode>('CZ')
const vintageHorizon = ref<PlaybookHorizonCode>('15y')
const vintageRunning = ref(false)
const vintageError = ref<string | null>(null)
const vintageResult = ref<VintageAnalyzeResponse | null>(null)
let vintageAbortController: AbortController | null = null
const vintagePythonCopied = ref(false)
let vintagePythonTimer: ReturnType<typeof setTimeout> | null = null

const modeOptions: ReadonlyArray<AppOptionItem> = [
  { value: 'runner', label: 'Formal Hypothesis Runner (H₀ / H₁)' },
  { value: 'vintages', label: 'Vintage Revisions & News-vs-Noise' },
]

const transformOptions: ReadonlyArray<AppOptionItem> = [
  { value: 'level', label: 'Level' },
  { value: 'diff', label: 'Δ Diff' },
  { value: 'pct_yoy', label: 'YoY %' },
  { value: 'log', label: 'Log' },
  { value: 'log_diff', label: 'Log Δ' },
]

const horizonOptions: ReadonlyArray<AppOptionItem> = [
  { value: '5y', label: '5Y' },
  { value: '10y', label: '10Y' },
  { value: '15y', label: '15Y' },
  { value: 'max', label: 'Max' },
]

const alphaOptions: ReadonlyArray<AppOptionItem> = [
  { value: '0.01', label: 'α = 0.01' },
  { value: '0.05', label: 'α = 0.05' },
  { value: '0.10', label: 'α = 0.10' },
]

const ghModelOptions: ReadonlyArray<AppOptionItem> = [
  { value: 'C', label: 'C (Level Shift)' },
  { value: 'C/T', label: 'C/T (Level + Trend)' },
  { value: 'C/S', label: 'C/S (Regime Slope)' },
]

const lossOptions: ReadonlyArray<AppOptionItem> = [
  { value: 'squared', label: 'Squared (MSE)' },
  { value: 'absolute', label: 'Absolute (MAE)' },
]

const alphaNum = computed<number>(() => {
  const parsed = Number.parseFloat(alphaStr.value)
  return Number.isFinite(parsed) ? parsed : 0.05
})

const activeTestSpec = computed<StatisticalTestSpec>(
  () =>
    catalogTests.value.find((t) => t.test_id === selectedTestId.value) ??
    FALLBACK_TEST_CATALOG[0]!,
)

const isPanelTest = computed<boolean>(() => Boolean(activeTestSpec.value.supports_panel))

const testSelectGroups = computed<AppSelectGroup[]>(() => {
  const byFamily = new Map<string, StatisticalTestSpec[]>()
  for (const t of catalogTests.value) {
    const fam = t.family || 'Econometric Tests'
    const list = byFamily.get(fam) ?? []
    list.push(t)
    byFamily.set(fam, list)
  }
  return Array.from(byFamily.entries()).map(([fam, items]) => ({
    id: fam,
    label: fam,
    options: items.map((t) => ({
      value: t.test_id,
      code: t.code ?? t.test_id.slice(0, 6).toUpperCase(),
      label: t.name,
    })),
  }))
})

const countrySelectGroups = computed<AppSelectGroup[]>(() =>
  SOVEREIGN_COUNTRY_GROUPS.map((grp) => ({
    id: grp.id,
    label: grp.labelEn,
    options: grp.countries.map((c) => ({
      value: c.code,
      code: c.code,
      label: c.nameEn,
    })),
  })),
)

const conceptSelectGroups = computed<AppSelectGroup[]>(() =>
  buildConceptSelectGroups(catalogConcepts.value),
)

// =========================================================================
// SessionStorage Multiple Testing Ledger Persistence & Re-Correction
// =========================================================================
const persistLedgerState = () => {
  if (typeof window === 'undefined') return
  try {
    const payload: StoredLedgerState = {
      version: 1,
      alpha: alphaNum.value,
      inputs: ledgerInputs.value,
      romanoWolfById: romanoWolfMap.value,
    }
    window.sessionStorage.setItem(LEDGER_STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // Ignore storage quota restrictions
  }
}

const recomputeLedger = async () => {
  const entries = ledgerInputs.value
  const currentAlpha = alphaNum.value
  const rwLookup = new Map<string, number | null>(Object.entries(romanoWolfMap.value))

  if (entries.length === 0) {
    ledgerOutput.value = computeDeterministicMultipleTestingLedger([], currentAlpha, rwLookup)
    persistLedgerState()
    return
  }

  // Immediate deterministic calculation so UI never lags or fails offline
  ledgerOutput.value = computeDeterministicMultipleTestingLedger(entries, currentAlpha, rwLookup)
  persistLedgerState()

  try {
    const remote = await correctMultipleTestingLedger(entries, currentAlpha)
    // Preserve any existing Romano-Wolf p-values when backend /correct-ledger returns analytical Holm/BH
    const mergedEntries: LedgerCorrectedRow[] = remote.entries.map((row) => {
      const savedRw = rwLookup.get(row.id)
      const rw = row.romano_wolf_p ?? savedRw ?? null
      return {
        ...row,
        romano_wolf_p: rw,
        stepdown_p: rw ?? row.stepdown_p ?? row.holm_p,
      }
    })
    ledgerOutput.value = {
      ...remote,
      entries: mergedEntries,
    }
  } catch {
    // Deterministic Holm-Bonferroni + BH-FDR fallback already applied
  }
}

const restoreLedgerFromSession = () => {
  if (typeof window === 'undefined') return
  try {
    const raw = window.sessionStorage.getItem(LEDGER_STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as Partial<StoredLedgerState>
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.inputs)) return
    if (typeof parsed.alpha === 'number' && [0.01, 0.05, 0.1].includes(parsed.alpha)) {
      alphaStr.value = parsed.alpha.toFixed(2)
    }
    ledgerInputs.value = parsed.inputs.filter(
      (item): item is LedgerPValueInput =>
        Boolean(item && typeof item.id === 'string' && typeof item.p_value === 'number'),
    )
    if (parsed.romanoWolfById && typeof parsed.romanoWolfById === 'object') {
      romanoWolfMap.value = parsed.romanoWolfById
    }
    void recomputeLedger()
  } catch {
    // Ignore malformed sessionStorage
  }
}

const removeLedgerRow = (id: string) => {
  ledgerInputs.value = ledgerInputs.value.filter((item) => item.id !== id)
  const nextRw = { ...romanoWolfMap.value }
  delete nextRw[id]
  romanoWolfMap.value = nextRw
  void recomputeLedger()
}

const armOrExecuteClearLedger = () => {
  if (!confirmClearLedgerArmed.value) {
    confirmClearLedgerArmed.value = true
    if (confirmClearLedgerTimer) clearTimeout(confirmClearLedgerTimer)
    confirmClearLedgerTimer = setTimeout(() => {
      confirmClearLedgerArmed.value = false
    }, 4500)
    return
  }
  if (confirmClearLedgerTimer) {
    clearTimeout(confirmClearLedgerTimer)
    confirmClearLedgerTimer = null
  }
  confirmClearLedgerArmed.value = false
  ledgerInputs.value = []
  romanoWolfMap.value = {}
  void recomputeLedger()
}

const cancelClearLedger = () => {
  if (confirmClearLedgerTimer) {
    clearTimeout(confirmClearLedgerTimer)
    confirmClearLedgerTimer = null
  }
  confirmClearLedgerArmed.value = false
}

// =========================================================================
// Test Specification Handlers
// =========================================================================
const handleTestChange = (nextId: string, preserveFirstVariable = false) => {
  const spec =
    catalogTests.value.find((t) => t.test_id === nextId) ??
    FALLBACK_TEST_CATALOG.find((t) => t.test_id === nextId)
  selectedTestId.value = nextId
  if (!spec) return

  const firstExisting = testVariables.value[0]
  if (preserveFirstVariable && firstExisting) {
    const defaults = spec.default_variables.filter((c) => c !== firstExisting)
    const needed = Math.max(spec.min_vars, 1)
    testVariables.value = [firstExisting, ...defaults].slice(0, needed)
  } else if (spec.default_variables.length > 0) {
    testVariables.value = [...spec.default_variables]
  }
  transform.value = spec.default_transform || 'level'
  testError.value = null
}

const addTestVariable = () => {
  const maxV = Math.min(4, activeTestSpec.value.max_vars || 4)
  if (testVariables.value.length >= maxV) return
  const candidates = [
    'inflation_headline_yoy',
    'policy_rate',
    'real_gdp_yoy',
    'sovereign_yield_10y',
    'unemployment_rate',
  ]
  const pick = candidates.find((c) => !testVariables.value.includes(c)) ?? 'real_gdp_yoy'
  testVariables.value = [...testVariables.value, pick]
}

const removeTestVariable = (idx: number) => {
  const minV = Math.max(1, activeTestSpec.value.min_vars || 1)
  if (testVariables.value.length <= minV) return
  const copy = [...testVariables.value]
  copy.splice(idx, 1)
  testVariables.value = copy
}

const updateTestVariable = (idx: number, val: string) => {
  const copy = [...testVariables.value]
  copy[idx] = val
  testVariables.value = copy
}

const applyPanelPreset = (preset: PeerBasketPreset) => {
  activePanelPresetId.value = preset.id
  panelCountries.value = [...preset.codes]
}

const togglePanelCountry = (code: SovereignCountryCode) => {
  activePanelPresetId.value = 'custom'
  if (panelCountries.value.includes(code)) {
    if (panelCountries.value.length <= 3) return
    panelCountries.value = panelCountries.value.filter((c) => c !== code)
  } else {
    panelCountries.value = [...panelCountries.value, code]
  }
}

const clampInt = (raw: string, min: number, max: number, fallback: number): number => {
  const parsed = Number.parseInt(raw, 10)
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(min, Math.min(max, parsed))
}

const buildTestParams = (): Record<string, unknown> => {
  const p: Record<string, unknown> = {}
  const id = selectedTestId.value
  if (id === 'bai_perron') {
    p.max_breaks = maxBreaks.value
  } else if (id === 'chow') {
    p.break_period = breakPeriod.value.trim() || '2022-Q1'
  } else if (id === 'gregory_hansen') {
    p.gh_model = ghModel.value
  } else if (id === 'diebold_mariano' || id === 'giacomini_white') {
    p.loss = lossFunction.value
  }
  if (
    id === 'adf_kpss_za' ||
    id === 'toda_yamamoto' ||
    id === 'ips_unit_root' ||
    id === 'cips_unit_root'
  ) {
    p.max_lags = maxLags.value
  }
  return p
}

const executeHypothesisTest = async () => {
  if (runningTest.value) return
  testAbortController?.abort()
  const ctrl = new AbortController()
  testAbortController = ctrl

  runningTest.value = true
  testError.value = null

  try {
    const resp = await runHypothesisTest(
      {
        test_id: selectedTestId.value,
        country: isPanelTest.value
          ? (panelCountries.value[0] ?? focusCountry.value)
          : focusCountry.value,
        countries: isPanelTest.value ? [...panelCountries.value] : undefined,
        variables: [...testVariables.value],
        transform: transform.value,
        horizon: horizon.value,
        alpha: alphaNum.value,
        params: buildTestParams(),
        ledger_entries: ledgerInputs.value,
        lang: 'en',
      },
      ctrl.signal,
    )
    if (ctrl.signal.aborted) return
    testResult.value = resp

    // Log valid numeric p-value runs into Session Multiple Testing Ledger
    if (resp.verdict !== 'precondition_blocked' && typeof resp.p_value === 'number') {
      const scopeTag = isPanelTest.value
        ? `Panel[${panelCountries.value.join('·')}]`
        : focusCountry.value
      const seriesScope = `${scopeTag} · ${testVariables.value.join(' × ')} (${transform.value})`
      const entryId = `hyp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
      const newEntry: LedgerPValueInput = {
        id: entryId,
        test_id: resp.test_id,
        test_name: resp.test_name,
        label: seriesScope,
        statistic_name: resp.statistic_name,
        statistic: resp.statistic,
        p_value: resp.p_value,
      }
      ledgerInputs.value = [...ledgerInputs.value, newEntry]

      // Capture Romano-Wolf stepdown p-value if backend computed it on this batch
      if (resp.ledger && Array.isArray(resp.ledger.entries) && resp.ledger.entries.length > 0) {
        const normalized = normalizeBackendLedgerOutput(
          resp.ledger,
          ledgerInputs.value,
          alphaNum.value,
        )
        const nextRw = { ...romanoWolfMap.value }
        for (const row of normalized.entries) {
          if (typeof row.romano_wolf_p === 'number') {
            nextRw[row.id] = row.romano_wolf_p
          }
        }
        romanoWolfMap.value = nextRw
        ledgerOutput.value = normalized
        persistLedgerState()
      } else {
        await recomputeLedger()
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    testError.value =
      err instanceof Error && err.message ? err.message : 'Hypothesis test execution failed.'
  } finally {
    if (testAbortController === ctrl) {
      testAbortController = null
      runningTest.value = false
    }
  }
}

const verdictBadgeConfig = (
  verdict: HypothesisVerdictCode,
): { tone: AppBadgeTone; fallbackText: string } => {
  if (verdict === 'reject_h0') {
    return { tone: 'accent', fallbackText: 'REJECT H₀' }
  }
  if (verdict === 'precondition_blocked') {
    return { tone: 'warning', fallbackText: 'PRECONDITION BLOCKED' }
  }
  return { tone: 'positive', fallbackText: 'FAIL TO REJECT H₀' }
}

const metricStatusTone = (status: ModelMetricStatus): AppBadgeTone => {
  if (status === 'positive') return 'positive'
  if (status === 'warning') return 'warning'
  if (status === 'negative') return 'negative'
  return 'neutral'
}

const formatStat = (val: number | null | undefined, digits = 3): string => {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—'
  return val.toFixed(digits)
}

const copyTestPython = async () => {
  const code = testResult.value?.python_snippet?.trim()
  if (!code || typeof navigator === 'undefined' || !navigator.clipboard) return
  try {
    await navigator.clipboard.writeText(code)
    testPythonCopied.value = true
    if (testPythonTimer) clearTimeout(testPythonTimer)
    testPythonTimer = setTimeout(() => {
      testPythonCopied.value = false
    }, 1500)
  } catch {
    // Clipboard denied
  }
}

// =========================================================================
// Mode 2: Vintage Revisions & News-vs-Noise
// =========================================================================
const availableVintageItems = computed<VintageSeriesInventoryItem[]>(() => {
  const inv = vintagesInventory.value
  if (!inv) return []
  const rawList = inv.series ?? inv.available ?? []
  const multi = rawList.filter((item) => item.vintage_count >= 2)
  return multi.length > 0 ? multi : rawList
})

const loadVintagesInventory = async () => {
  if (vintagesInventoryLoading.value) return
  vintagesInventoryLoading.value = true
  try {
    vintagesInventory.value = await fetchAvailableVintages()
    const first = availableVintageItems.value[0]
    if (first && first.concept_id) {
      vintageConceptId.value = first.concept_id
      if (isSovereignCountryCode(first.country)) {
        vintageCountry.value = first.country
      }
    }
  } catch {
    // Keep clean diagnostic state if backend offline
  } finally {
    vintagesInventoryLoading.value = false
  }
}

const selectInventorySeries = (item: VintageSeriesInventoryItem) => {
  if (item.concept_id) vintageConceptId.value = item.concept_id
  if (isSovereignCountryCode(item.country)) vintageCountry.value = item.country
  void executeVintageAnalysis()
}

const executeVintageAnalysis = async () => {
  if (vintageRunning.value || !vintageConceptId.value) return
  vintageAbortController?.abort()
  const ctrl = new AbortController()
  vintageAbortController = ctrl

  vintageRunning.value = true
  vintageError.value = null
  try {
    const resp = await analyzeVintageRevisions(
      {
        concept_id: vintageConceptId.value,
        country: vintageCountry.value,
        horizon: vintageHorizon.value,
        lang: 'en',
      },
      ctrl.signal,
    )
    if (ctrl.signal.aborted) return
    vintageResult.value = resp
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    vintageError.value =
      err instanceof Error && err.message ? err.message : 'Vintage revision analysis failed.'
  } finally {
    if (vintageAbortController === ctrl) {
      vintageAbortController = null
      vintageRunning.value = false
    }
  }
}

const resolveVintageCell = (
  row: VintageTriangleRow,
  ts: string,
  colIdx: number,
): number | null => {
  if (row.values_by_vintage && ts in row.values_by_vintage) {
    return row.values_by_vintage[ts] ?? null
  }
  if (Array.isArray(row.values)) {
    return row.values[colIdx] ?? null
  }
  return null
}

const resolveRowRevision = (row: VintageTriangleRow): number | null => {
  if (typeof row.total_revision === 'number' && Number.isFinite(row.total_revision)) {
    return row.total_revision
  }
  if (typeof row.revision === 'number' && Number.isFinite(row.revision)) {
    return row.revision
  }
  if (typeof row.latest_value === 'number' && typeof row.initial_value === 'number') {
    return row.latest_value - row.initial_value
  }
  return null
}

const copyVintagePython = async () => {
  const code = vintageResult.value?.python_snippet?.trim()
  if (!code || typeof navigator === 'undefined' || !navigator.clipboard) return
  try {
    await navigator.clipboard.writeText(code)
    vintagePythonCopied.value = true
    if (vintagePythonTimer) clearTimeout(vintagePythonTimer)
    vintagePythonTimer = setTimeout(() => {
      vintagePythonCopied.value = false
    }, 1500)
  } catch {
    // Clipboard denied
  }
}

// Apply deep-link query parameters (?concept=...&country=...&test=...)
const applyRouteDeepLinks = () => {
  const qCountry =
    typeof route.query.country === 'string' ? route.query.country.trim().toUpperCase() : ''
  if (isSovereignCountryCode(qCountry)) {
    focusCountry.value = qCountry
    vintageCountry.value = qCountry
  }

  const qConcept =
    typeof route.query.concept === 'string' ? route.query.concept.trim().toLowerCase() : ''
  const qTest =
    typeof route.query.test === 'string' ? route.query.test.trim().toLowerCase() : ''

  if (qTest) {
    handleTestChange(qTest, false)
  }
  if (qConcept) {
    vintageConceptId.value = qConcept
    const copy = [...testVariables.value]
    copy[0] = qConcept
    testVariables.value = copy
  }
}

watch(alphaStr, () => {
  void recomputeLedger()
})

watch(
  () => [route.query.concept, route.query.country, route.query.test] as const,
  () => {
    applyRouteDeepLinks()
  },
)

watch(workspaceMode, async (nextMode) => {
  if (nextMode === 'vintages') {
    if (!vintagesInventory.value) {
      await loadVintagesInventory()
    }
    if (!vintageResult.value && !vintageRunning.value && vintageConceptId.value) {
      void executeVintageAnalysis()
    }
  }
})

onMounted(() => {
  restoreLedgerFromSession()
  applyRouteDeepLinks()
  void loadVintagesInventory()

  void fetchTestCatalog()
    .then((resp) => {
      if (Array.isArray(resp.tests) && resp.tests.length > 0) {
        catalogTests.value = resp.tests
        applyRouteDeepLinks()
      }
    })
    .catch(() => {
      // Static FALLBACK_TEST_CATALOG remains active
    })

  void fetchReferenceCatalog()
    .then((resp) => {
      if (Array.isArray(resp.concepts) && resp.concepts.length > 0) {
        catalogConcepts.value = resp.concepts
      }
    })
    .catch(() => {
      // Static FALLBACK_CANONICAL_CONCEPTS remains active
    })
})

onBeforeUnmount(() => {
  testAbortController?.abort()
  vintageAbortController?.abort()
  if (confirmClearLedgerTimer) clearTimeout(confirmClearLedgerTimer)
  if (testPythonTimer) clearTimeout(testPythonTimer)
  if (vintagePythonTimer) clearTimeout(vintagePythonTimer)
})
</script>

<template>
  <div class="min-h-full bg-canvas text-ink-primary font-sans select-text">
    <main class="max-w-[1380px] mx-auto px-4 sm:px-6 py-5 flex flex-col gap-4">
      <!-- Top Header & Mode Switcher -->
      <AppCard
        as="section"
        ticks="top"
        class="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
      >
        <div class="flex flex-col gap-0.5">
          <div class="flex items-center gap-2">
            <span
              class="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-accent-text"
            >
              FORMAL ECONOMETRIC VERIFICATION
            </span>
            <AppBadge tone="neutral">0-LLM</AppBadge>
          </div>
          <h1
            class="m-0 font-display text-[18px] font-semibold tracking-[-0.024em] text-ink-primary"
          >
            Hypothesis &amp; Real-Time Vintages Lab
          </h1>
        </div>

        <AppOptionGroup
          :model-value="workspaceMode"
          :options="modeOptions"
          size="md"
          aria-label="Hypothesis Lab mode"
          @update:model-value="(val) => (workspaceMode = val as LabWorkspaceMode)"
        />
      </AppCard>

      <!-- ===================================================================
           MODE 1: Formal Hypothesis Runner + Multiple Testing Ledger
           =================================================================== -->
      <template v-if="workspaceMode === 'runner'">
        <!-- Specification Card -->
        <AppCard as="section" ticks="top" class="p-4 flex flex-col gap-3.5">
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
            <!-- Test Selector (14 Tests across 5 Families) -->
            <div class="lg:col-span-5 flex flex-col gap-1">
              <label
                class="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-muted"
              >
                Statistical Protocol (14 Tests · 5 Families)
              </label>
              <AppSelect
                :model-value="selectedTestId"
                :groups="testSelectGroups"
                aria-label="Statistical hypothesis test"
                panel-min-width="380px"
                code-width-class="w-14"
                @update:model-value="(val) => handleTestChange(val, true)"
              />
              <p
                v-if="activeTestSpec.description"
                class="m-0 text-[11.5px] leading-snug text-ink-secondary"
              >
                {{ activeTestSpec.description }}
              </p>
            </div>

            <!-- Sovereign OR Panel Basket -->
            <div v-if="!isPanelTest" class="lg:col-span-3 flex flex-col gap-1">
              <label
                class="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-muted"
              >
                Sovereign Economy
              </label>
              <AppSelect
                :model-value="focusCountry"
                :groups="countrySelectGroups"
                aria-label="Sovereign economy"
                @update:model-value="
                  (v) => {
                    if (isSovereignCountryCode(v)) focusCountry = v
                  }
                "
              />
            </div>

            <div v-else class="lg:col-span-4 flex flex-col gap-1.5">
              <div class="flex items-center justify-between gap-1.5">
                <span
                  class="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-muted"
                >
                  Panel Basket (N={{ panelCountries.length }})
                </span>
                <div class="flex gap-1">
                  <AppButton
                    v-for="preset in PEER_BASKET_PRESETS"
                    :key="preset.id"
                    variant="compact"
                    :active="activePanelPresetId === preset.id"
                    class="!px-1.5 !py-0.5 font-mono !text-[9.5px]"
                    @click="applyPanelPreset(preset)"
                  >
                    {{ preset.shortLabel }}
                  </AppButton>
                </div>
              </div>
              <div class="flex flex-wrap gap-1">
                <template v-for="grp in SOVEREIGN_COUNTRY_GROUPS" :key="grp.id">
                  <AppBadge
                    v-for="c in grp.countries"
                    :key="c.code"
                    :variant="panelCountries.includes(c.code) ? 'selected' : 'stamp'"
                    clickable
                    @click="togglePanelCountry(c.code)"
                  >
                    {{ c.code }}
                  </AppBadge>
                </template>
              </div>
            </div>

            <!-- Horizon & Significance α -->
            <div
              :class="[
                'flex flex-wrap items-end justify-between gap-3',
                isPanelTest ? 'lg:col-span-3' : 'lg:col-span-4',
              ]"
            >
              <div class="flex flex-col gap-1">
                <label
                  class="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-muted"
                >
                  Horizon
                </label>
                <AppOptionGroup
                  :model-value="horizon"
                  :options="horizonOptions"
                  size="sm"
                  aria-label="Sample horizon"
                  @update:model-value="
                    (v) => {
                      if (isPlaybookHorizonCode(v)) horizon = v
                    }
                  "
                />
              </div>

              <div class="flex flex-col gap-1">
                <label
                  class="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-muted"
                >
                  Significance α
                </label>
                <AppOptionGroup
                  :model-value="alphaStr"
                  :options="alphaOptions"
                  size="sm"
                  aria-label="Significance level alpha"
                  @update:model-value="(v) => (alphaStr = v)"
                />
              </div>
            </div>
          </div>

          <!-- Series Variables (1..4) + Pre-Flight Transform + Test-Specific Parameters -->
          <div class="pt-3 border-t border-hairline grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
            <div class="lg:col-span-6 flex flex-col gap-1.5">
              <div class="flex items-center justify-between gap-2">
                <span
                  class="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-muted"
                >
                  Series Variables ({{ testVariables.length }}/{{ activeTestSpec.max_vars || 4 }})
                </span>
                <AppButton
                  v-if="(activeTestSpec.max_vars || 1) > 1"
                  variant="compact"
                  :disabled="testVariables.length >= Math.min(4, activeTestSpec.max_vars || 4)"
                  class="!px-2 !py-0.5 font-mono !text-[10px]"
                  @click="addTestVariable"
                >
                  + Add Series
                </AppButton>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div
                  v-for="(vId, idx) in testVariables"
                  :key="`test-var-${idx}`"
                  class="flex items-center gap-1"
                >
                  <span
                    class="px-1.5 py-1 bg-subtle border border-hairline font-mono text-[10px] font-semibold text-accent-text shrink-0"
                  >
                    X{{ idx + 1 }}
                  </span>
                  <div class="flex-1 min-w-0">
                    <AppSelect
                      :model-value="vId"
                      :groups="conceptSelectGroups"
                      size="sm"
                      panel-min-width="320px"
                      :aria-label="`Test series ${idx + 1}`"
                      @update:model-value="(val) => updateTestVariable(idx, val)"
                    />
                  </div>
                  <button
                    v-if="testVariables.length > (activeTestSpec.min_vars || 1)"
                    type="button"
                    class="ml-icon-btn w-6 h-6 font-mono text-[11px] shrink-0"
                    :aria-label="`Remove series ${idx + 1}`"
                    @click="removeTestVariable(idx)"
                  >
                    ✕
                  </button>
                </div>
              </div>
            </div>

            <!-- Pre-Flight Transform -->
            <div class="lg:col-span-3 flex flex-col gap-1">
              <label
                class="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-muted"
              >
                Pre-Flight Transform
              </label>
              <AppOptionGroup
                :model-value="transform"
                :options="transformOptions"
                size="xs"
                full-width
                aria-label="Pre-flight series transformation"
                @update:model-value="(v) => (transform = v as TestPreFlightTransform)"
              />
            </div>

            <!-- Dynamic Test-Specific Parameters & Execute Button -->
            <div class="lg:col-span-3 flex flex-wrap items-end justify-end gap-2">
              <div v-if="selectedTestId === 'bai_perron'" class="w-24 flex flex-col gap-1">
                <label class="font-mono text-[10px] text-ink-muted">Max Breaks</label>
                <div class="ml-control-well px-2 py-1">
                  <input
                    :value="maxBreaks"
                    type="number"
                    min="1"
                    max="5"
                    aria-label="Maximum structural breaks"
                    class="w-full bg-transparent border-none font-mono text-[12px] text-ink-primary tabular-nums focus:outline-none"
                    @change="
                      maxBreaks = clampInt(($event.target as HTMLInputElement).value, 1, 5, 3)
                    "
                  />
                </div>
              </div>

              <div v-else-if="selectedTestId === 'chow'" class="w-28 flex flex-col gap-1">
                <label class="font-mono text-[10px] text-ink-muted">Break Date τ₀</label>
                <div class="ml-control-well px-2 py-1">
                  <input
                    v-model="breakPeriod"
                    type="text"
                    placeholder="2022-Q1"
                    aria-label="Candidate break date"
                    class="w-full bg-transparent border-none font-mono text-[11.5px] text-ink-primary focus:outline-none"
                  />
                </div>
              </div>

              <div v-else-if="selectedTestId === 'gregory_hansen'" class="flex flex-col gap-1">
                <label class="font-mono text-[10px] text-ink-muted">Shift Regime</label>
                <AppOptionGroup
                  :model-value="ghModel"
                  :options="ghModelOptions"
                  size="xs"
                  aria-label="Gregory-Hansen shift specification"
                  @update:model-value="(v) => (ghModel = v)"
                />
              </div>

              <div
                v-else-if="
                  selectedTestId === 'diebold_mariano' || selectedTestId === 'giacomini_white'
                "
                class="flex flex-col gap-1"
              >
                <label class="font-mono text-[10px] text-ink-muted">Loss L(e)</label>
                <AppOptionGroup
                  :model-value="lossFunction"
                  :options="lossOptions"
                  size="xs"
                  aria-label="Forecast loss function"
                  @update:model-value="(v) => (lossFunction = v)"
                />
              </div>

              <div
                v-else-if="
                  selectedTestId === 'adf_kpss_za' ||
                  selectedTestId === 'toda_yamamoto' ||
                  selectedTestId === 'ips_unit_root' ||
                  selectedTestId === 'cips_unit_root'
                "
                class="w-20 flex flex-col gap-1"
              >
                <label class="font-mono text-[10px] text-ink-muted">Max Lags</label>
                <div class="ml-control-well px-2 py-1">
                  <input
                    :value="maxLags"
                    type="number"
                    min="1"
                    max="12"
                    aria-label="Maximum lag order"
                    class="w-full bg-transparent border-none font-mono text-[12px] text-ink-primary tabular-nums focus:outline-none"
                    @change="
                      maxLags = clampInt(($event.target as HTMLInputElement).value, 1, 12, 4)
                    "
                  />
                </div>
              </div>

              <AppButton
                variant="primary"
                :disabled="runningTest"
                class="font-mono !text-[11.5px]"
                @click="executeHypothesisTest"
              >
                {{ runningTest ? 'Running Test…' : 'Run Test & Log to Ledger' }}
              </AppButton>
            </div>
          </div>

          <div v-if="testError" role="alert" class="ml-alert px-3.5 py-2 text-[12px]">
            {{ testError }}
          </div>
        </AppCard>

        <!-- Formal H₀ / H₁ Preview Banner (when no run has completed yet) -->
        <AppCard
          v-if="!testResult && !runningTest"
          ticks="all"
          class="p-4 flex flex-col gap-2"
        >
          <div class="flex items-center justify-between gap-2">
            <span
              class="font-mono text-[10.5px] font-semibold uppercase tracking-[0.07em] text-accent-text"
            >
              ACTIVE PROTOCOL SPECIFICATION · {{ activeTestSpec.code || activeTestSpec.test_id }}
            </span>
            <AppBadge tone="neutral">{{ activeTestSpec.family }}</AppBadge>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
            <div class="p-2.5 bg-subtle border border-hairline font-mono text-[11.5px] text-ink-primary">
              <strong class="text-ink-muted mr-1.5">NULL (H₀):</strong>
              {{ activeTestSpec.h0 }}
            </div>
            <div class="p-2.5 bg-subtle border border-hairline font-mono text-[11.5px] text-ink-primary">
              <strong class="text-accent-text mr-1.5">ALT (H₁):</strong>
              {{ activeTestSpec.h1 }}
            </div>
          </div>
        </AppCard>

        <!-- Protocol Verdict Card -->
        <AppUpdatingStage
          v-if="testResult"
          :loading="runningTest"
          label="Running econometric hypothesis test…"
        >
        <AppCard
          as="section"
          ticks="all"
          class="p-4 flex flex-col gap-3.5"
        >
          <div class="flex flex-wrap items-start justify-between gap-3 border-b border-hairline pb-3">
            <div class="flex flex-col gap-1">
              <div class="flex flex-wrap items-center gap-2">
                <span
                  class="font-mono text-[10.5px] font-semibold uppercase tracking-[0.07em] text-ink-muted"
                >
                  {{ testResult.family }}
                </span>
                <AppBadge :tone="verdictBadgeConfig(testResult.verdict).tone">
                  {{
                    testResult.verdict_label ||
                    verdictBadgeConfig(testResult.verdict).fallbackText
                  }}
                </AppBadge>
              </div>
              <h2
                class="m-0 font-display text-[17px] font-semibold tracking-[-0.02em] text-ink-primary"
              >
                {{ testResult.test_name }}
              </h2>
            </div>

            <AppButton
              v-if="testResult.python_snippet"
              variant="compact"
              :active="testPythonCopied"
              class="!px-2.5 !py-1 font-mono !text-[11px]"
              @click="copyTestPython"
            >
              {{ testPythonCopied ? 'Copied ✓' : 'Copy Python' }}
            </AppButton>
          </div>

          <!-- Formal H₀ / H₁ Statements -->
          <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <div class="p-2.5 bg-subtle border border-hairline font-mono text-[11.5px] text-ink-primary">
              <strong class="text-ink-muted mr-1.5">H₀:</strong>{{ testResult.h0 }}
            </div>
            <div class="p-2.5 bg-subtle border border-hairline font-mono text-[11.5px] text-ink-primary">
              <strong class="text-accent-text mr-1.5">H₁:</strong>{{ testResult.h1 }}
            </div>
          </div>

          <!-- Precondition Blocked Explanation (SeriesNatureClassifier / Stationarity Gate) -->
          <div
            v-if="testResult.verdict === 'precondition_blocked' || testResult.blocked_reason"
            role="alert"
            class="px-3.5 py-2.5 bg-subtle border-l-3 border-warning font-mono text-[12px] text-ink-primary"
          >
            <strong class="text-warning uppercase mr-1.5">Econometric Guardrail Blocked Run:</strong>
            {{
              testResult.blocked_reason ||
              'Pre-flight SeriesNatureClassifier / integration-order requirement violated.'
            }}
          </div>

          <!-- Test Statistic, Exact p-Value, Critical Values, N_eff / DoF -->
          <div class="grid grid-cols-2 sm:grid-cols-5 gap-2.5 tabular-nums">
            <div class="p-2.5 bg-subtle border border-hairline flex flex-col gap-0.5">
              <span class="font-mono text-[9.5px] uppercase tracking-[0.06em] text-ink-muted">
                {{ testResult.statistic_name || 'Test Statistic' }}
              </span>
              <span class="font-mono text-[15px] font-semibold text-ink-primary">
                {{ formatStat(testResult.statistic, 4) }}
              </span>
            </div>

            <div class="p-2.5 bg-subtle border border-hairline flex flex-col gap-0.5">
              <span class="font-mono text-[9.5px] uppercase tracking-[0.06em] text-ink-muted">
                Exact p-Value
              </span>
              <span class="font-mono text-[15px] font-semibold text-accent-text">
                {{ formatPValue(testResult.p_value) }}
              </span>
            </div>

            <div class="p-2.5 bg-subtle border border-hairline flex flex-col gap-0.5 sm:col-span-2">
              <span class="font-mono text-[9.5px] uppercase tracking-[0.06em] text-ink-muted">
                Critical Values (1% / 5% / 10%)
              </span>
              <div class="font-mono text-[12px] text-ink-primary flex flex-wrap gap-x-3">
                <template v-if="Object.keys(testResult.critical_values || {}).length > 0">
                  <span
                    v-for="(cv, cvKey) in testResult.critical_values"
                    :key="String(cvKey)"
                  >
                    <strong class="text-ink-muted">{{ cvKey }}:</strong> {{ formatStat(cv, 3) }}
                  </span>
                </template>
                <span v-else class="text-ink-muted">Asymptotic / Bootstrap p-value</span>
              </div>
            </div>

            <div class="p-2.5 bg-subtle border border-hairline flex flex-col gap-0.5">
              <span class="font-mono text-[9.5px] uppercase tracking-[0.06em] text-ink-muted">
                Sample N_eff / DoF
              </span>
              <span class="font-mono text-[14px] font-semibold text-ink-primary">
                N={{ testResult.n_obs }}{{ testResult.dof !== null ? ` · DoF=${testResult.dof}` : '' }}
              </span>
            </div>
          </div>

          <!-- Extra Metrics (Bai-Perron break dates, Pesaran CD -> CIPS routing, etc.) -->
          <div
            v-if="testResult.extra_metrics.length > 0"
            class="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums"
          >
            <div
              v-for="em in testResult.extra_metrics"
              :key="`em-${em.key}`"
              class="px-2.5 py-1.5 bg-elevated border border-hairline flex items-center justify-between gap-2"
            >
              <div class="min-w-0">
                <div class="font-mono text-[9.5px] uppercase tracking-[0.06em] text-ink-muted truncate">
                  {{ em.label }}
                </div>
                <div class="font-mono text-[12px] font-semibold text-ink-primary truncate">
                  {{ em.formatted }}
                </div>
              </div>
              <AppBadge v-if="em.status !== 'neutral'" :tone="metricStatusTone(em.status)">
                {{ em.status.toUpperCase() }}
              </AppBadge>
            </div>
          </div>

          <!-- Pre-Flight Diagnostics Strip -->
          <div
            v-if="testResult.pre_flight_diagnostics.length > 0"
            class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-hairline"
          >
            <span
              class="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-muted"
            >
              Pre-Flight Nature &amp; Stationarity:
            </span>
            <AppBadge
              v-for="(d, dIdx) in testResult.pre_flight_diagnostics"
              :key="`pf-${dIdx}`"
              :tone="classifyStationarityShort(d.stationarity_verdict)?.tone ?? 'neutral'"
            >
              {{ d.series_name || d.filename }} ({{ d.nature }}):
              {{ classifyStationarityShort(d.stationarity_verdict)?.short ?? d.stationarity_verdict }}
            </AppBadge>
          </div>

          <!-- Warnings -->
          <ul
            v-if="testResult.warnings.length > 0"
            class="m-0 pl-4 font-mono text-[11px] text-warning list-disc flex flex-col gap-0.5"
          >
            <li v-for="(w, wIdx) in testResult.warnings" :key="`tw-${wIdx}`">
              {{ w }}
            </li>
          </ul>

          <!-- Diagnostic Charts -->
          <div
            v-if="testResult.charts.length > 0"
            :class="[
              'grid gap-3.5',
              testResult.charts.length === 1 ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-2',
            ]"
          >
            <LabChartCard
              v-for="(ch, cIdx) in testResult.charts"
              :key="ch.id || `test-ch-${cIdx}`"
              :chart="ch"
              :figure-index="cIdx + 1"
              :report-id="`lab_${testResult.test_id}_${focusCountry}`"
              :report-title="testResult.test_name"
              :country="focusCountry"
              :datasets="testResult.datasets"
              :diagnostics="testResult.pre_flight_diagnostics"
              :fallback-python-snippet="testResult.python_snippet"
            />
          </div>

          <!-- 4-Panel Residual Diagnostics Quad when residual_charts.length > 0 -->
          <ResidualDiagnosticsQuad
            v-if="testResult.residual_charts.length > 0"
            :residual-charts="testResult.residual_charts"
            :residual-summary="testResult.residual_summary ?? null"
            :report-id="`lab_resid_${testResult.test_id}_${focusCountry}`"
            :report-title="`${testResult.test_name} — Residual Diagnostics`"
            :country="focusCountry"
            :datasets="testResult.datasets"
            :fallback-python-snippet="testResult.python_snippet"
          />
        </AppCard>
        </AppUpdatingStage>

        <!-- =================================================================
             SESSION MULTIPLE TESTING LEDGER (Holm FWER / BH FDR / Stepdown)
             ================================================================= -->
        <AppCard as="section" ticks="top" class="p-4 flex flex-col gap-3">
          <div class="flex flex-wrap items-center justify-between gap-2.5">
            <div class="flex flex-col gap-0.5">
              <h2
                class="m-0 font-sans text-[15px] font-semibold tracking-[-0.02em] text-ink-primary"
              >
                Session Multiple Testing Ledger (Anti-p-Hacking Audit)
              </h2>
              <div
                class="font-mono text-[11px] text-ink-secondary tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5"
              >
                <span>Tested: <strong class="text-ink-primary">{{ ledgerOutput.total_tests }}</strong></span>
                <span class="text-hairline">│</span>
                <span>
                  Raw sig (p &lt; {{ alphaNum.toFixed(2) }}):
                  <strong class="text-ink-primary">{{ ledgerOutput.raw_significant }}</strong>
                </span>
                <span class="text-hairline">│</span>
                <span>
                  Holm-Bonferroni FWER sig:
                  <strong class="text-accent-text">{{ ledgerOutput.holm_significant }}</strong>
                </span>
                <span class="text-hairline">│</span>
                <span>
                  Benjamini-Hochberg FDR sig:
                  <strong class="text-positive">{{ ledgerOutput.bh_significant }}</strong>
                </span>
              </div>
            </div>

            <!-- Two-Step Inline Clear Confirmation -->
            <div v-if="ledgerOutput.entries.length > 0" class="flex items-center gap-1.5">
              <AppButton
                :variant="confirmClearLedgerArmed ? 'primary' : 'compact'"
                class="!px-2.5 !py-1 font-mono !text-[11px]"
                @click="armOrExecuteClearLedger"
              >
                {{ confirmClearLedgerArmed ? 'Confirm Clear Ledger?' : 'Clear Ledger' }}
              </AppButton>
              <AppButton
                v-if="confirmClearLedgerArmed"
                variant="ghost"
                class="!px-2 !py-1 font-mono !text-[11px]"
                @click="cancelClearLedger"
              >
                Cancel
              </AppButton>
            </div>
          </div>

          <div v-if="ledgerOutput.entries.length > 0" class="overflow-x-auto">
            <table class="ml-table tabular-nums">
              <thead>
                <tr>
                  <th class="w-9">#</th>
                  <th>Test</th>
                  <th>Series / Scope</th>
                  <th class="text-right">Stat</th>
                  <th class="text-right">Raw p</th>
                  <th class="text-right">Holm p (FWER)</th>
                  <th class="text-right">BH q (FDR)</th>
                  <th class="text-right">Romano-Wolf / Stepdown p</th>
                  <th>Decision @ α={{ alphaNum.toFixed(2) }}</th>
                  <th class="w-9 text-center">✕</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(row, idx) in ledgerOutput.entries" :key="row.id">
                  <td class="font-mono text-[11px] text-ink-muted">{{ idx + 1 }}</td>
                  <td class="font-mono text-[11.5px] font-semibold text-ink-primary">
                    {{ row.test_name || row.test_id || 'Test' }}
                  </td>
                  <td class="font-mono text-[11px] text-ink-secondary">{{ row.label }}</td>
                  <td class="text-right font-mono text-[11.5px] text-ink-primary whitespace-nowrap">
                    <span v-if="row.statistic_name" class="text-ink-muted mr-1">
                      {{ row.statistic_name }}=
                    </span>
                    <span>{{ formatStat(row.statistic, 3) }}</span>
                  </td>
                  <td
                    :class="[
                      'text-right text-[11.5px]',
                      resolvePValueHeatmapClass(
                        row.raw_p,
                        resolveTestIdHeatmapPolarity(row.test_id || row.test_name),
                      ),
                    ]"
                  >
                    {{ formatPValue(row.raw_p) }}
                  </td>
                  <td
                    :class="[
                      'text-right text-[11.5px]',
                      resolvePValueHeatmapClass(
                        row.holm_p,
                        resolveTestIdHeatmapPolarity(row.test_id || row.test_name),
                      ),
                    ]"
                  >
                    {{ formatPValue(row.holm_p) }}
                  </td>
                  <td
                    :class="[
                      'text-right text-[11.5px]',
                      resolvePValueHeatmapClass(
                        row.bh_q,
                        resolveTestIdHeatmapPolarity(row.test_id || row.test_name),
                      ),
                    ]"
                  >
                    {{ formatPValue(row.bh_q) }}
                  </td>
                  <td
                    :class="[
                      'text-right text-[11.5px]',
                      resolvePValueHeatmapClass(
                        row.romano_wolf_p ?? row.stepdown_p,
                        resolveTestIdHeatmapPolarity(row.test_id || row.test_name),
                      ),
                    ]"
                  >
                    {{ formatPValue(row.romano_wolf_p ?? row.stepdown_p) }}
                  </td>
                  <td class="whitespace-nowrap">
                    <AppBadge v-if="row.reject_holm" tone="accent">
                      FWER + FDR SIG ✓
                    </AppBadge>
                    <AppBadge v-else-if="row.reject_bh" tone="positive">
                      FDR SIG ONLY
                    </AppBadge>
                    <AppBadge v-else-if="row.reject_raw" tone="warning">
                      ATTENUATED (RAW ONLY)
                    </AppBadge>
                    <AppBadge v-else tone="neutral">
                      NULL RETAINED
                    </AppBadge>
                  </td>
                  <td class="text-center">
                    <button
                      type="button"
                      class="ml-icon-btn w-6 h-6 font-mono text-[11px]"
                      :aria-label="`Remove hypothesis ${idx + 1} from ledger`"
                      @click="removeLedgerRow(row.id)"
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <p v-else class="m-0 py-3 font-mono text-[11.5px] text-ink-muted">
            No hypotheses logged in this session yet. Every completed test run automatically appends
            its raw p-value here and recomputes family-wise Holm-Bonferroni (FWER) and
            Benjamini-Hochberg (FDR) thresholds across all K tested hypotheses.
          </p>
        </AppCard>
      </template>

      <!-- ===================================================================
           MODE 2: Vintage Revisions & Mankiw-Shapiro / Aruoba News-vs-Noise
           =================================================================== -->
      <template v-else>
        <!-- Inventory & Vintage Selector Card -->
        <AppCard as="section" ticks="top" class="p-4 flex flex-col gap-3.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <h2
                class="m-0 font-sans text-[15px] font-semibold tracking-[-0.02em] text-ink-primary"
              >
                S3 Parquet Vintage Snapshot Inventory &amp; Revision Analyzer
              </h2>
              <AppBadge
                :tone="vintagesInventory?.cache_save_vintages_enabled ? 'positive' : 'warning'"
              >
                CACHE_SAVE_VINTAGES:
                {{ vintagesInventory?.cache_save_vintages_enabled ? 'ENABLED' : 'DISABLED' }}
              </AppBadge>
              <AppBadge
                v-if="typeof vintagesInventory?.total_snapshots === 'number'"
                tone="neutral"
              >
                Snapshots: {{ vintagesInventory.total_snapshots }}
              </AppBadge>
            </div>

            <AppButton
              v-if="vintageResult?.python_snippet"
              variant="compact"
              :active="vintagePythonCopied"
              class="!px-2.5 !py-1 font-mono !text-[11px]"
              @click="copyVintagePython"
            >
              {{ vintagePythonCopied ? 'Copied ✓' : 'Copy Python' }}
            </AppButton>
          </div>

          <!-- Quick-Pick Multi-Vintage & Archival Release Chips -->
          <div v-if="availableVintageItems.length > 0" class="flex flex-col gap-1">
            <span class="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-muted">
              Real-Time &amp; Archival Release Vintages ({{ availableVintageItems.length }}):
            </span>
            <div class="flex flex-wrap gap-1.5">
              <AppBadge
                v-for="(item, idx) in availableVintageItems"
                :key="`${item.concept_id}-${item.country}-${idx}`"
                :variant="
                  item.concept_id === vintageConceptId && item.country === vintageCountry
                    ? 'selected'
                    : 'stamp'
                "
                clickable
                @click="selectInventorySeries(item)"
              >
                {{ item.country }} · {{ item.concept_id
                }}{{ item.vintage_count > 0 ? ` (${item.vintage_count}v)` : '' }}
              </AppBadge>
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-12 gap-3 items-end pt-1">
            <div class="md:col-span-5 flex flex-col gap-1">
              <label class="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-muted">
                Canonical Concept
              </label>
              <AppSelect
                v-model="vintageConceptId"
                :groups="conceptSelectGroups"
                aria-label="Concept for vintage revision analysis"
                panel-min-width="340px"
              />
            </div>

            <div class="md:col-span-3 flex flex-col gap-1">
              <label class="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-muted">
                Sovereign Economy
              </label>
              <AppSelect
                :model-value="vintageCountry"
                :groups="countrySelectGroups"
                aria-label="Sovereign economy for vintage analysis"
                @update:model-value="
                  (v) => {
                    if (isSovereignCountryCode(v)) vintageCountry = v
                  }
                "
              />
            </div>

            <div class="md:col-span-2 flex flex-col gap-1">
              <label class="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-muted">
                Horizon
              </label>
              <AppOptionGroup
                :model-value="vintageHorizon"
                :options="horizonOptions"
                size="xs"
                full-width
                aria-label="Vintage horizon"
                @update:model-value="
                  (v) => {
                    if (isPlaybookHorizonCode(v)) vintageHorizon = v
                  }
                "
              />
            </div>

            <div class="md:col-span-2 flex justify-end">
              <AppButton
                variant="primary"
                :disabled="vintageRunning"
                class="w-full font-mono !text-[11.5px]"
                @click="executeVintageAnalysis"
              >
                {{ vintageRunning ? 'Analyzing…' : 'Analyze Vintages' }}
              </AppButton>
            </div>
          </div>

          <div v-if="vintageError" role="alert" class="ml-alert px-3.5 py-2 text-[12px]">
            {{ vintageError }}
          </div>
        </AppCard>

        <!-- CASE A: Analyzed Multi-Vintage Revision Triangle & News-vs-Noise -->
        <AppUpdatingStage
          v-if="vintageResult && vintageResult.status === 'analyzed'"
          :loading="vintageRunning"
          label="Analyzing real-time release vintages…"
        >
          <AppCard ticks="all" class="p-4 flex flex-col gap-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="m-0 font-sans text-[15px] font-semibold text-ink-primary">
                  Mankiw–Shapiro / Aruoba News-vs-Noise Diagnostics —
                  <span class="font-mono text-accent-text">
                    {{ vintageResult.country }} · {{ vintageResult.concept_id }}
                  </span>
                </h3>
                <p class="m-0 text-[12px] text-ink-secondary">
                  Evaluated across {{ vintageResult.vintage_count }} archived S3 Parquet snapshots
                  ({{ vintageResult.unit || 'native units' }}).
                </p>
              </div>
              <AppBadge v-if="vintageResult.classification" tone="accent">
                {{ vintageResult.classification }}
              </AppBadge>
            </div>

            <!-- Summary Metrics (Mean Bias, MAR, RMSR, Noise β_init p, News β_final p) -->
            <div
              v-if="vintageResult.summary_metrics.length > 0"
              class="grid grid-cols-2 sm:grid-cols-5 gap-2.5 tabular-nums"
            >
              <div
                v-for="m in vintageResult.summary_metrics"
                :key="`vm-${m.key}`"
                class="p-2.5 bg-subtle border border-hairline flex flex-col gap-0.5"
              >
                <span class="font-mono text-[9.5px] uppercase tracking-[0.06em] text-ink-muted">
                  {{ m.label }}
                </span>
                <div class="flex items-center justify-between gap-1.5">
                  <span class="font-mono text-[14px] font-semibold text-ink-primary">
                    {{ m.formatted }}
                  </span>
                  <AppBadge v-if="m.status !== 'neutral'" :tone="metricStatusTone(m.status)">
                    {{ m.status.toUpperCase() }}
                  </AppBadge>
                </div>
              </div>
            </div>

            <!-- Revision Triangle Matrix (.ml-table) -->
            <div v-if="vintageResult.triangle_rows.length > 0" class="overflow-x-auto">
              <table class="ml-table tabular-nums">
                <thead>
                  <tr>
                    <th>Reference Period</th>
                    <th
                      v-for="ts in vintageResult.vintage_timestamps"
                      :key="ts"
                      class="text-right"
                    >
                      {{ ts }}
                    </th>
                    <th class="text-right">Initial</th>
                    <th class="text-right">Latest</th>
                    <th class="text-right">Δ Revision</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in vintageResult.triangle_rows" :key="row.period">
                    <td class="font-mono text-[11.5px] font-semibold text-ink-primary">
                      {{ row.period }}
                    </td>
                    <td
                      v-for="(ts, colIdx) in vintageResult.vintage_timestamps"
                      :key="`${row.period}-${ts}`"
                      class="text-right font-mono text-[11.5px] text-ink-secondary"
                    >
                      {{ formatStat(resolveVintageCell(row, ts, colIdx), 2) }}
                    </td>
                    <td class="text-right font-mono text-[11.5px] text-ink-primary">
                      {{ formatStat(row.initial_value, 2) }}
                    </td>
                    <td class="text-right font-mono text-[11.5px] text-ink-primary font-semibold">
                      {{ formatStat(row.latest_value, 2) }}
                    </td>
                    <td
                      :class="[
                        'text-right font-mono text-[11.5px] font-semibold',
                        (resolveRowRevision(row) ?? 0) > 0
                          ? 'text-positive'
                          : (resolveRowRevision(row) ?? 0) < 0
                            ? 'text-negative'
                            : 'text-ink-muted',
                      ]"
                    >
                      {{
                        resolveRowRevision(row) !== null
                          ? `${(resolveRowRevision(row) ?? 0) > 0 ? '+' : ''}${formatStat(resolveRowRevision(row), 2)}`
                          : '—'
                      }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </AppCard>

          <div
            v-if="vintageResult.charts.length > 0"
            class="grid grid-cols-1 lg:grid-cols-2 gap-4"
          >
            <LabChartCard
              v-for="(ch, idx) in vintageResult.charts"
              :key="ch.id || `vint-ch-${idx}`"
              :chart="ch"
              :figure-index="idx + 1"
              :report-id="`vintage_${vintageResult.concept_id}_${vintageResult.country}`"
              :report-title="`Vintage Revisions: ${vintageResult.concept_id}`"
              :country="vintageResult.country"
              :fallback-python-snippet="vintageResult.python_snippet"
            />
          </div>

          <AppCard
            v-if="vintageResult.notes.length > 0"
            ticks="top"
            class="px-4 py-3 flex flex-col gap-1"
          >
            <span class="font-mono text-[10px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
              Revision Methodology Notes
            </span>
            <p
              v-for="(n, nIdx) in vintageResult.notes"
              :key="`vn-${nIdx}`"
              class="m-0 font-serif text-[13px] leading-relaxed text-ink-secondary"
            >
              {{ n }}
            </p>
          </AppCard>
        </AppUpdatingStage>

        <!-- CASE B: Insufficient Vintages — Clean Institutional Diagnostic Card -->
        <AppUpdatingStage
          v-else-if="vintageResult && vintageResult.status === 'insufficient_vintages'"
          :loading="vintageRunning"
          label="Analyzing real-time release vintages…"
        >
        <AppCard
          as="section"
          ticks="all"
          class="p-5 flex flex-col gap-3"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <AppBadge tone="warning">INSUFFICIENT VINTAGES ({{ vintageResult.vintage_count }}/2)</AppBadge>
              <h3 class="m-0 font-sans text-[15px] font-semibold text-ink-primary">
                Real-Time Parquet Vintage Accumulation Status —
                <span class="font-mono text-accent-text">
                  {{ vintageResult.country }} · {{ vintageResult.concept_id }}
                </span>
              </h3>
            </div>
            <AppBadge :tone="vintageResult.cache_save_vintages_enabled ? 'positive' : 'warning'">
              CACHE_SAVE_VINTAGES={{ vintageResult.cache_save_vintages_enabled ? '1' : '0' }}
            </AppBadge>
          </div>

          <div class="font-serif text-[13.5px] leading-relaxed text-ink-secondary flex flex-col gap-1.5">
            <p class="m-0">
              Mankiw–Shapiro (1986) and Aruoba (2008) News-vs-Noise regressions require at least
              <span class="font-mono text-[12px] text-ink-primary">V ≥ 2</span> distinct historical
              release snapshots for the same series. Currently
              <span class="font-mono text-[12px] text-ink-primary tabular-nums">
                {{ vintageResult.vintage_count }}
              </span>
              distinct SHA-256 snapshot{{ vintageResult.vintage_count === 1 ? ' is' : 's are' }}
              stored in S3 for this series, so Macroleak refuses to synthesize mock revision
              numbers.
            </p>
            <p class="m-0">
              When
              <code class="font-mono text-[12px] text-ink-primary">CACHE_SAVE_VINTAGES=1</code> is
              enabled on the backend, <code class="font-mono text-[12px] text-ink-primary">CachedDataSource</code>
              automatically archives an immutable timestamped Parquet vintage in S3 whenever an
              upstream statistical release changes its payload
              <code class="font-mono text-[12px] text-ink-primary">data_sha256</code> digest.
            </p>
            <p
              v-for="(note, nIdx) in vintageResult.notes"
              :key="`insuff-note-${nIdx}`"
              class="m-0 font-mono text-[11.5px] text-ink-muted"
            >
              {{ note }}
            </p>
          </div>
        </AppCard>
        </AppUpdatingStage>

        <AppCard
          v-else-if="vintageRunning"
          ticks="top"
          class="px-5 py-10 text-center font-mono text-[12px] text-ink-muted"
        >
          Fetching point-in-time archival releases and computing Mankiw–Shapiro / Aruoba
          News-vs-Noise revision triangles…
        </AppCard>

        <AppCard
          v-else-if="!vintageRunning"
          ticks="none"
          class="px-5 py-10 text-center font-mono text-[12px] text-ink-muted"
        >
          Select a canonical macro concept and sovereign economy above, then click Analyze Vintages
          to inspect S3 Parquet revision triangles and Mankiw-Shapiro News-vs-Noise tests.
        </AppCard>
      </template>
    </main>
  </div>
</template>
