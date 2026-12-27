<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import AppBadge, { type AppBadgeTone } from '@/components/AppBadge.vue'
import AppButton from '@/components/AppButton.vue'
import LabChartCard from '@/components/LabChartCard.vue'
import ResidualDiagnosticsQuad from '@/components/ResidualDiagnosticsQuad.vue'
import AppCard from '@/components/ui/AppCard.vue'
import AppLayerToggleRow from '@/components/ui/AppLayerToggleRow.vue'
import AppOptionGroup, { type AppOptionItem } from '@/components/ui/AppOptionGroup.vue'
import AppSelect, {
  type AppSelectGroup,
  type AppSelectOption,
} from '@/components/ui/AppSelect.vue'
import AppUpdatingStage from '@/components/ui/AppUpdatingStage.vue'
import {
  FALLBACK_MODEL_CATALOG,
  compareEconometricModels,
  estimateEconometricModel,
  fetchModelCatalog,
  type ModelCompareResponse,
  type ModelEstimateRequest,
  type ModelEstimateResponse,
  type ModelFamilyId,
  type ModelMetricStatus,
  type ModelSpecInfo,
} from '@/api/modelsLab'
import {
  SOVEREIGN_COUNTRY_GROUPS,
  isPlaybookHorizonCode,
  isSovereignCountryCode,
  type PlaybookHorizonCode,
  type SovereignCountryCode,
} from '@/api/playbooks'
import { fetchReferenceCatalog, type ReferenceConceptInfo } from '@/api/reference'
import { PEER_BASKET_PRESETS, type PeerBasketPreset } from '@/api/sovereigns'
import { buildConceptSelectGroups } from '@/constants/fallbackConcepts'
import {
  classifyStationarityShort,
  formatPValue,
  resolvePValueHeatmapClass,
} from '@/utils/diagnosticsFormat'

type ResultWorkspaceTab = 'charts' | 'coefficients' | 'residuals' | 'python'
type SignCellCode = 0 | 1 | -1

const catalogModels = ref<ModelSpecInfo[]>([...FALLBACK_MODEL_CATALOG])
const catalogConcepts = ref<ReferenceConceptInfo[]>([])

const selectedModelId = ref<ModelFamilyId>('svar')
const primaryCountry = ref<SovereignCountryCode>('CZ')
const panelCountries = ref<SovereignCountryCode[]>(['CZ', 'PL', 'HU', 'SK', 'DE', 'AT'])
const activePanelPresetId = ref<string>('custom')
const horizon = ref<PlaybookHorizonCode>('15y')

const variables = ref<string[]>([
  'industrial_production_yoy',
  'inflation_headline_yoy',
  'policy_rate',
])

// Dynamic specification parameters per model family
const svarIdentification = ref<string>('cholesky')
const lags = ref<number>(2)
const irfHorizon = ref<number>(12)
const signMatrix = ref<SignCellCode[][]>([
  [1, 1, -1],
  [0, 1, 1],
  [0, 0, 1],
])

const lpCumulative = ref<boolean>(false)
const lpStateDependent = ref<boolean>(false)

const bvarForecastSteps = ref<number>(8)
const bvarSumOfCoefficients = ref<boolean>(true)

const panelEstimator = ref<string>('twfe')
const panelSeType = ref<string>('driscoll_kraay')
const panelDidTreatmentCountry = ref<SovereignCountryCode>('CZ')
const panelDidTreatmentPeriod = ref<string>('2022-Q1')

const dfmFactors = ref<number>(1)
const dfmNewsCutoffSteps = ref<number>(2)

const taylorSmoothing = ref<boolean>(true)
const taylorHacLags = ref<number>(4)

// Execution & Compare A/B state
const activeResultTab = ref<ResultWorkspaceTab>('charts')
const estimating = ref(false)
const comparing = ref(false)
const execError = ref<string | null>(null)

const specARequestSnapshot = ref<ModelEstimateRequest | null>(null)
const specAResult = ref<ModelEstimateResponse | null>(null)
const compareResult = ref<ModelCompareResponse | null>(null)

const copiedPaneKey = ref<string | null>(null)
let copiedTimer: ReturnType<typeof setTimeout> | null = null
let activeAbortController: AbortController | null = null

const horizonOptions: ReadonlyArray<AppOptionItem> = [
  { value: '5y', label: '5Y' },
  { value: '10y', label: '10Y' },
  { value: '15y', label: '15Y' },
  { value: 'max', label: 'Max' },
]

const svarIdentOptions: ReadonlyArray<AppSelectOption> = [
  { value: 'cholesky', code: 'CHOL', label: 'Recursive Cholesky (Lower-Triangular B₀⁻¹)' },
  { value: 'long_run_bq', code: 'B-Q', label: 'Blanchard-Quah Zero Long-Run Cumulative' },
  { value: 'sign_restrictions', code: 'SIGN', label: 'Rubio-Ramírez Haar-QR Sign Restrictions' },
  { value: 'proxy_iv', code: 'IV', label: 'External Instrument Proxy-IV (Stock-Watson)' },
]

const panelEstimatorOptions: ReadonlyArray<AppSelectOption> = [
  { value: 'fe', code: 'FE', label: 'Entity Fixed Effects (Within)' },
  { value: 'twfe', code: 'TWFE', label: 'Two-Way Fixed Effects (Entity + Time)' },
  { value: 're', code: 'RE', label: 'Random Effects (GLS / Mundlak)' },
  { value: 'did', code: 'DiD', label: 'Difference-in-Differences Policy Treatment' },
  { value: 'pooled_ols', code: 'OLS', label: 'Pooled OLS Benchmark' },
]

const panelSeOptions: ReadonlyArray<AppSelectOption> = [
  { value: 'driscoll_kraay', code: 'D-K', label: 'Driscoll-Kraay Spatial-Autocorrelation HAC' },
  {
    value: 'wild_cluster_bootstrap',
    code: 'WCB',
    label: 'CGM Wild Cluster Bootstrap (Small-G Safe)',
  },
  { value: 'cluster_entity', code: 'CRVE', label: 'Cluster-Robust by Sovereign (Asymptotic)' },
]

const activeModelSpec = computed<ModelSpecInfo>(
  () =>
    catalogModels.value.find((m) => m.model_id === selectedModelId.value) ??
    FALLBACK_MODEL_CATALOG[0]!,
)

const isPanelModel = computed<boolean>(
  () => selectedModelId.value === 'panel' || Boolean(activeModelSpec.value.supports_panel),
)

const modelSelectOptions = computed<AppSelectOption[]>(() =>
  catalogModels.value.map((m) => ({
    value: m.model_id,
    code: m.code ?? m.model_id.slice(0, 5).toUpperCase(),
    label: m.title,
  })),
)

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

const ensureSignMatrixDimension = (k: number) => {
  const next: SignCellCode[][] = []
  for (let r = 0; r < k; r += 1) {
    const row: SignCellCode[] = []
    for (let c = 0; c < k; c += 1) {
      const existing = signMatrix.value[r]?.[c]
      if (existing === 1 || existing === -1 || existing === 0) {
        row.push(existing)
      } else {
        row.push(r === c ? 1 : 0)
      }
    }
    next.push(row)
  }
  signMatrix.value = next
}

const cycleSignMatrixCell = (rowIdx: number, colIdx: number) => {
  const current = signMatrix.value[rowIdx]?.[colIdx] ?? 0
  const nextVal: SignCellCode = current === 0 ? 1 : current === 1 ? -1 : 0
  const copy = signMatrix.value.map((r) => [...r])
  const targetRow = copy[rowIdx]
  if (targetRow) {
    targetRow[colIdx] = nextVal
    signMatrix.value = copy
  }
}

const formatSignCell = (val: SignCellCode | undefined): string => {
  if (val === 1) return '+'
  if (val === -1) return '−'
  return '·'
}

const handleModelChange = (nextId: string) => {
  const spec =
    catalogModels.value.find((m) => m.model_id === nextId) ??
    FALLBACK_MODEL_CATALOG.find((m) => m.model_id === nextId)
  selectedModelId.value = nextId as ModelFamilyId
  if (spec && Array.isArray(spec.default_variables) && spec.default_variables.length > 0) {
    variables.value = [...spec.default_variables]
    ensureSignMatrixDimension(variables.value.length)
  }
  execError.value = null
}

const handleCountryChange = (val: string) => {
  if (isSovereignCountryCode(val)) {
    primaryCountry.value = val
  }
}

const handleHorizonChange = (val: string) => {
  if (isPlaybookHorizonCode(val)) {
    horizon.value = val
  }
}

const applyPanelPreset = (preset: PeerBasketPreset) => {
  activePanelPresetId.value = preset.id
  panelCountries.value = [...preset.codes]
  if (panelCountries.value.length < 10 && panelSeType.value === 'cluster_entity') {
    panelSeType.value = 'wild_cluster_bootstrap'
  }
}

const togglePanelCountry = (code: SovereignCountryCode) => {
  activePanelPresetId.value = 'custom'
  if (panelCountries.value.includes(code)) {
    if (panelCountries.value.length <= 2) return
    panelCountries.value = panelCountries.value.filter((c) => c !== code)
  } else {
    panelCountries.value = [...panelCountries.value, code]
  }
}

const addVariableRow = () => {
  const maxV = Math.min(6, activeModelSpec.value.max_vars || 6)
  if (variables.value.length >= maxV) return
  const candidates = [
    'real_gdp_yoy',
    'inflation_headline_yoy',
    'policy_rate',
    'sovereign_yield_10y',
    'unemployment_rate',
    'reer_broad',
  ]
  const pick = candidates.find((c) => !variables.value.includes(c)) ?? 'sovereign_yield_10y'
  variables.value = [...variables.value, pick]
  ensureSignMatrixDimension(variables.value.length)
}

const removeVariableRow = (idx: number) => {
  const minV = Math.max(1, activeModelSpec.value.min_vars || 2)
  if (variables.value.length <= minV) return
  const next = [...variables.value]
  next.splice(idx, 1)
  variables.value = next
  ensureSignMatrixDimension(variables.value.length)
}

const updateVariableAt = (idx: number, conceptId: string) => {
  const next = [...variables.value]
  next[idx] = conceptId
  variables.value = next
}

const variableRoleBadge = (idx: number): string => {
  if (selectedModelId.value === 'local_projections') {
    if (idx === 0) return 'SHOCK'
    if (idx === 1) return 'RESP'
    return `CTRL ${idx - 1}`
  }
  if (selectedModelId.value === 'panel') {
    return idx === 0 ? 'DEP Y' : `REG X${idx}`
  }
  if (selectedModelId.value === 'dfm_nowcast') {
    return idx === variables.value.length - 1 ? 'TARGET' : `IND ${idx + 1}`
  }
  if (selectedModelId.value === 'taylor_gmm') {
    if (idx === 0) return 'RATE i'
    if (idx === 1) return 'INFL π'
    if (idx === 2) return 'GAP ỹ'
  }
  return `Y${idx + 1}`
}

const clampInt = (raw: string, min: number, max: number, fallback: number): number => {
  const parsed = Number.parseInt(raw, 10)
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(min, Math.min(max, parsed))
}

const buildCurrentEstimatePayload = (specLabel: string): ModelEstimateRequest => {
  const params: Record<string, unknown> = {}

  if (selectedModelId.value === 'svar') {
    params.identification = svarIdentification.value
    params.lags = lags.value
    params.irf_horizon = irfHorizon.value
    if (svarIdentification.value === 'sign_restrictions') {
      params.sign_matrix = signMatrix.value
    }
  } else if (selectedModelId.value === 'local_projections') {
    params.lags = lags.value
    params.irf_horizon = irfHorizon.value
    params.cumulative = lpCumulative.value
    params.state_dependent = lpStateDependent.value
  } else if (selectedModelId.value === 'bvar') {
    params.lags = lags.value
    params.irf_horizon = irfHorizon.value
    params.forecast_steps = bvarForecastSteps.value
    params.sum_of_coefficients = bvarSumOfCoefficients.value
  } else if (selectedModelId.value === 'panel') {
    params.estimator = panelEstimator.value
    params.se_type = panelSeType.value
    if (panelEstimator.value === 'did') {
      params.treatment_country = panelDidTreatmentCountry.value
      params.treatment_period = panelDidTreatmentPeriod.value.trim() || '2022-Q1'
    }
  } else if (selectedModelId.value === 'dfm_nowcast') {
    params.n_factors = dfmFactors.value
    params.news_cutoff_steps = dfmNewsCutoffSteps.value
  } else if (selectedModelId.value === 'taylor_gmm') {
    params.smoothing = taylorSmoothing.value
    params.hac_lags = taylorHacLags.value
  }

  return {
    model_id: selectedModelId.value,
    spec_label: specLabel,
    country: isPanelModel.value ? (panelCountries.value[0] ?? primaryCountry.value) : primaryCountry.value,
    countries: isPanelModel.value ? [...panelCountries.value] : undefined,
    variables: [...variables.value],
    horizon: horizon.value,
    params,
    lang: 'en',
  }
}

const runEstimateSpecA = async () => {
  if (estimating.value || comparing.value) return
  activeAbortController?.abort()
  const ctrl = new AbortController()
  activeAbortController = ctrl

  estimating.value = true
  execError.value = null
  const reqPayload = buildCurrentEstimatePayload('Spec A')

  try {
    const res = await estimateEconometricModel(reqPayload, ctrl.signal)
    if (ctrl.signal.aborted) return
    specARequestSnapshot.value = reqPayload
    specAResult.value = res
    compareResult.value = null
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    execError.value =
      err instanceof Error && err.message ? err.message : 'Model estimation failed.'
  } finally {
    if (activeAbortController === ctrl) {
      activeAbortController = null
      estimating.value = false
    }
  }
}

const runCompareAsSpecB = async () => {
  if (estimating.value || comparing.value) return
  activeAbortController?.abort()
  const ctrl = new AbortController()
  activeAbortController = ctrl

  comparing.value = true
  execError.value = null

  const specBReq = buildCurrentEstimatePayload('Spec B')
  const specAReq: ModelEstimateRequest = specARequestSnapshot.value
    ? { ...specARequestSnapshot.value, spec_label: 'Spec A' }
    : {
        ...specBReq,
        spec_label: 'Spec A (Baseline)',
        params: {
          ...specBReq.params,
          lags: Math.max(1, lags.value === 1 ? 2 : 1),
        },
      }

  try {
    const res = await compareEconometricModels(
      {
        spec_a: specAReq,
        spec_b: specBReq,
        common_sample: true,
        lang: 'en',
      },
      ctrl.signal,
    )
    if (ctrl.signal.aborted) return
    compareResult.value = res
    specAResult.value = res.spec_a
    if (!specARequestSnapshot.value) {
      specARequestSnapshot.value = specAReq
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    execError.value =
      err instanceof Error && err.message
        ? err.message
        : 'Common-sample Spec A/B comparison failed.'
  } finally {
    if (activeAbortController === ctrl) {
      activeAbortController = null
      comparing.value = false
    }
  }
}

const exitCompareMode = () => {
  compareResult.value = null
}

const metricStatusTone = (status: ModelMetricStatus): AppBadgeTone => {
  if (status === 'positive') return 'positive'
  if (status === 'warning') return 'warning'
  if (status === 'negative') return 'negative'
  return 'neutral'
}

const formatNum = (val: number | null | undefined, digits = 4): string => {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—'
  return val.toFixed(digits)
}

interface FitComparisonRow {
  key: string
  label: string
  specA: string
  specB: string
  delta: string
}

const fitComparisonRows = computed<FitComparisonRow[]>(() => {
  const cmp = compareResult.value
  if (!cmp) return []

  if (Array.isArray(cmp.comparison_metrics) && cmp.comparison_metrics.length > 0) {
    return cmp.comparison_metrics.map((raw, idx) => {
      const label =
        (typeof raw.label === 'string' && raw.label) ||
        (typeof raw.metric === 'string' && raw.metric) ||
        (typeof raw.key === 'string' && raw.key) ||
        `Metric ${idx + 1}`
      const aVal = raw.spec_a ?? raw.a ?? raw.value_a
      const bVal = raw.spec_b ?? raw.b ?? raw.value_b
      const dVal = raw.delta ?? raw.diff

      const fmtAny = (v: unknown): string => {
        if (v === null || v === undefined) return '—'
        if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(3)
        return String(v)
      }

      let deltaText = fmtAny(dVal)
      if (deltaText === '—' && typeof aVal === 'number' && typeof bVal === 'number') {
        const diff = bVal - aVal
        deltaText = `${diff > 0 ? '+' : ''}${diff.toFixed(3)}`
      }

      return {
        key: `cmp-${idx}-${label}`,
        label,
        specA: fmtAny(aVal),
        specB: fmtAny(bVal),
        delta: deltaText,
      }
    })
  }

  // Fallback extraction across Spec A & Spec B summary metrics + residual summary
  const rows: FitComparisonRow[] = []
  const findMetric = (res: ModelEstimateResponse, pattern: RegExp) =>
    res.metrics.find((m) => pattern.test(m.key) || pattern.test(m.label))

  const targets: ReadonlyArray<{ key: string; label: string; pattern: RegExp }> = [
    { key: 'aic', label: 'AIC Information Criterion', pattern: /\baic\b/i },
    { key: 'bic', label: 'BIC / Schwarz Criterion', pattern: /\bbic\b/i },
    { key: 'loglik', label: 'Log-Marginal / Log-Likelihood', pattern: /log|marginal|ll/i },
    { key: 'root', label: 'Max Companion Root |λ|', pattern: /root|lambda|eigen|stab/i },
    { key: 'r2', label: 'R² / Within Fit', pattern: /r2|r_sq|within/i },
  ]

  for (const t of targets) {
    const mA = findMetric(cmp.spec_a, t.pattern)
    const mB = findMetric(cmp.spec_b, t.pattern)
    if (!mA && !mB) continue
    let delta = '—'
    if (typeof mA?.value === 'number' && typeof mB?.value === 'number') {
      const diff = mB.value - mA.value
      delta = `${diff > 0 ? '+' : ''}${diff.toFixed(3)}`
    }
    rows.push({
      key: t.key,
      label: t.label,
      specA: mA?.formatted ?? '—',
      specB: mB?.formatted ?? '—',
      delta,
    })
  }

  rows.push({
    key: 'dof',
    label: 'Effective N / DoF',
    specA: `${cmp.spec_a.n_obs}${cmp.spec_a.dof !== null ? ` (DoF ${cmp.spec_a.dof})` : ''}`,
    specB: `${cmp.spec_b.n_obs}${cmp.spec_b.dof !== null ? ` (DoF ${cmp.spec_b.dof})` : ''}`,
    delta: `${cmp.spec_b.n_obs - cmp.spec_a.n_obs}`,
  })

  if (cmp.spec_a.residual_summary || cmp.spec_b.residual_summary) {
    rows.push({
      key: 'lb_p',
      label: 'Ljung-Box Autocorrelation p',
      specA: formatPValue(cmp.spec_a.residual_summary?.ljung_box_pvalue),
      specB: formatPValue(cmp.spec_b.residual_summary?.ljung_box_pvalue),
      delta: '—',
    })
  }

  return rows
})

const renderedPanes = computed<Array<{ paneId: string; res: ModelEstimateResponse }>>(() => {
  if (compareResult.value) {
    return [
      { paneId: 'spec_a', res: compareResult.value.spec_a },
      { paneId: 'spec_b', res: compareResult.value.spec_b },
    ]
  }
  if (specAResult.value) {
    return [{ paneId: 'spec_a', res: specAResult.value }]
  }
  return []
})

const copyModelPython = async (paneId: string, code: string) => {
  const clean = code.trim()
  if (!clean || typeof navigator === 'undefined' || !navigator.clipboard) return
  try {
    await navigator.clipboard.writeText(clean)
    copiedPaneKey.value = paneId
    if (copiedTimer) clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => {
      if (copiedPaneKey.value === paneId) copiedPaneKey.value = null
    }, 1500)
  } catch {
    // Clipboard denied
  }
}

onMounted(() => {
  void fetchModelCatalog()
    .then((resp) => {
      if (Array.isArray(resp.models) && resp.models.length > 0) {
        catalogModels.value = resp.models
      }
    })
    .catch(() => {
      // Static FALLBACK_MODEL_CATALOG remains active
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
  activeAbortController?.abort()
  if (copiedTimer) clearTimeout(copiedTimer)
})
</script>

<template>
  <div class="min-h-full bg-canvas text-ink-primary font-sans select-text">
    <main class="max-w-[1520px] mx-auto px-4 sm:px-5 py-5 flex flex-col lg:flex-row gap-4 items-start">
      <!-- ===================================================================
           LEFT SPECIFICATION RAIL (330px)
           =================================================================== -->
      <AppCard
        as="section"
        ticks="top"
        aria-label="Econometric model specification rail"
        class="w-full lg:w-[330px] min-w-0 shrink-0 p-3.5 flex flex-col gap-3.5"
      >
        <div class="border-b border-hairline pb-2.5 flex items-center justify-between gap-2">
          <div>
            <span
              class="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-accent-text"
            >
              0-LLM ECONOMETRIC ENGINE
            </span>
            <h1
              class="m-0 font-display text-[16.5px] font-semibold tracking-[-0.024em] text-ink-primary"
            >
              Econometric Model Lab
            </h1>
          </div>
          <AppBadge tone="accent">
            {{ activeModelSpec.code || selectedModelId.toUpperCase() }}
          </AppBadge>
        </div>

        <!-- 1. Model Family Selector -->
        <div class="flex flex-col gap-1">
          <label class="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
            Model Family (6 Estimators)
          </label>
          <AppSelect
            :model-value="selectedModelId"
            :options="modelSelectOptions"
            aria-label="Econometric model family"
            panel-min-width="310px"
            code-width-class="w-14"
            @update:model-value="handleModelChange"
          />
          <p class="m-0 text-[11.5px] leading-snug text-ink-secondary">
            {{ activeModelSpec.subtitle }}
          </p>
        </div>

        <!-- 2. Sample Horizon -->
        <div class="flex flex-col gap-1">
          <label class="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
            Sample Horizon
          </label>
          <AppOptionGroup
            :model-value="horizon"
            :options="horizonOptions"
            full-width
            size="sm"
            aria-label="Sample horizon"
            @update:model-value="handleHorizonChange"
          />
        </div>

        <!-- 3. Primary Sovereign OR Multi-Country Panel Basket -->
        <div v-if="!isPanelModel" class="flex flex-col gap-1">
          <label class="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
            Primary Sovereign Economy
          </label>
          <AppSelect
            :model-value="primaryCountry"
            :groups="countrySelectGroups"
            aria-label="Primary sovereign economy"
            @update:model-value="handleCountryChange"
          />
        </div>

        <div v-else class="flex flex-col gap-2 border-t border-b border-hairline py-2.5">
          <div class="flex items-center justify-between gap-2">
            <span class="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
              Panel Sovereign Basket (G={{ panelCountries.length }})
            </span>
            <AppBadge v-if="panelCountries.length < 10" tone="warning">
              SMALL-G &lt; 10
            </AppBadge>
          </div>

          <div class="flex flex-wrap gap-1">
            <AppButton
              v-for="preset in PEER_BASKET_PRESETS"
              :key="preset.id"
              variant="compact"
              :active="activePanelPresetId === preset.id"
              class="!px-1.5 !py-0.5 font-mono !text-[10px]"
              @click="applyPanelPreset(preset)"
            >
              {{ preset.shortLabel }}
            </AppButton>
          </div>

          <div class="flex flex-wrap gap-1 pt-0.5">
            <template v-for="grp in SOVEREIGN_COUNTRY_GROUPS" :key="grp.id">
              <AppBadge
                v-for="c in grp.countries"
                :key="c.code"
                :variant="panelCountries.includes(c.code) ? 'selected' : 'stamp'"
                clickable
                :title="`${c.code} · ${c.nameEn}`"
                @click="togglePanelCountry(c.code)"
              >
                {{ c.code }}
              </AppBadge>
            </template>
          </div>
        </div>

        <!-- 4. Endogenous / Regressor Variable Builder (1..6) -->
        <div class="flex flex-col gap-1.5">
          <div class="flex items-center justify-between gap-2">
            <span class="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
              System Variables ({{ variables.length }}/{{ activeModelSpec.max_vars || 6 }})
            </span>
            <AppButton
              variant="compact"
              :disabled="variables.length >= (activeModelSpec.max_vars || 6)"
              class="!px-2 !py-0.5 font-mono !text-[10px]"
              @click="addVariableRow"
            >
              + Add Variable
            </AppButton>
          </div>

          <span
            v-if="activeModelSpec.variable_roles_hint"
            class="font-mono text-[10px] text-ink-muted leading-snug"
          >
            {{ activeModelSpec.variable_roles_hint }}
          </span>

          <div class="flex flex-col gap-1.5 min-w-0 w-full">
            <div
              v-for="(vConcept, vIdx) in variables"
              :key="`var-row-${vIdx}`"
              class="flex items-center gap-1.5 min-w-0 w-full"
            >
              <span
                class="w-12 shrink-0 px-1 py-1 bg-subtle border border-hairline font-mono text-[9.5px] font-semibold text-accent-text text-center tabular-nums"
              >
                {{ variableRoleBadge(vIdx) }}
              </span>
              <div class="flex-1 min-w-0 overflow-visible">
                <AppSelect
                  :model-value="vConcept"
                  :groups="conceptSelectGroups"
                  size="sm"
                  panel-min-width="260px"
                  :aria-label="`Variable ${vIdx + 1}`"
                  @update:model-value="(val) => updateVariableAt(vIdx, val)"
                />
              </div>
              <button
                type="button"
                :disabled="variables.length <= (activeModelSpec.min_vars || 2)"
                :aria-label="`Remove variable ${vIdx + 1}`"
                class="ml-icon-btn w-6 h-6 font-mono text-[11px] shrink-0"
                @click="removeVariableRow(vIdx)"
              >
                ✕
              </button>
            </div>
          </div>
        </div>

        <!-- 5. Dynamic Model Family Parameters -->
        <div class="border-t border-hairline pt-2.5 flex flex-col gap-2.5">
          <span
            class="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-secondary"
          >
            Identification &amp; Hyperparameters
          </span>

          <!-- SVAR Controls -->
          <template v-if="selectedModelId === 'svar'">
            <div class="flex flex-col gap-1">
              <label class="font-mono text-[10px] text-ink-muted">Identification Scheme</label>
              <AppSelect
                v-model="svarIdentification"
                :options="svarIdentOptions"
                size="sm"
                panel-min-width="300px"
                aria-label="SVAR identification scheme"
              />
            </div>

            <!-- Interactive + / − / · Sign Restriction Matrix -->
            <div
              v-if="svarIdentification === 'sign_restrictions'"
              class="flex flex-col gap-1"
            >
              <span class="font-mono text-[10px] text-ink-muted">
                Impact Sign Matrix (click cell: · → + → −)
              </span>
              <div class="overflow-x-auto">
                <table class="ml-table tabular-nums">
                  <thead>
                    <tr>
                      <th>Var \ Shock</th>
                      <th
                        v-for="(_, sIdx) in variables"
                        :key="`sh-col-${sIdx}`"
                        class="text-center"
                      >
                        ε{{ sIdx + 1 }}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(vId, rIdx) in variables" :key="`sign-row-${rIdx}`">
                      <td class="font-mono text-[10px] text-ink-secondary truncate max-w-[110px]">
                        {{ vId }}
                      </td>
                      <td
                        v-for="(_, cIdx) in variables"
                        :key="`sign-cell-${rIdx}-${cIdx}`"
                        class="text-center !p-1"
                      >
                        <button
                          type="button"
                          class="w-7 h-6 border border-hairline bg-subtle hover:border-accent font-mono text-[12px] font-semibold cursor-pointer"
                          :class="[
                            signMatrix[rIdx]?.[cIdx] === 1
                              ? 'text-positive'
                              : signMatrix[rIdx]?.[cIdx] === -1
                                ? 'text-negative'
                                : 'text-ink-muted',
                          ]"
                          @click="cycleSignMatrixCell(rIdx, cIdx)"
                        >
                          {{ formatSignCell(signMatrix[rIdx]?.[cIdx]) }}
                        </button>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2">
              <div class="flex flex-col gap-1">
                <label class="font-mono text-[10px] text-ink-muted">VAR Lags (p)</label>
                <div class="ml-control-well px-2.5 py-1">
                  <input
                    :value="lags"
                    type="number"
                    min="1"
                    max="8"
                    aria-label="VAR lag order"
                    class="w-full bg-transparent border-none font-mono text-[12px] text-ink-primary tabular-nums focus:outline-none"
                    @change="
                      lags = clampInt(($event.target as HTMLInputElement).value, 1, 8, 2)
                    "
                  />
                </div>
              </div>
              <div class="flex flex-col gap-1">
                <label class="font-mono text-[10px] text-ink-muted">IRF Horizon (H)</label>
                <div class="ml-control-well px-2.5 py-1">
                  <input
                    :value="irfHorizon"
                    type="number"
                    min="4"
                    max="24"
                    aria-label="IRF horizon"
                    class="w-full bg-transparent border-none font-mono text-[12px] text-ink-primary tabular-nums focus:outline-none"
                    @change="
                      irfHorizon = clampInt(($event.target as HTMLInputElement).value, 4, 24, 12)
                    "
                  />
                </div>
              </div>
            </div>
          </template>

          <!-- Jordà Local Projections Controls -->
          <template v-else-if="selectedModelId === 'local_projections'">
            <div class="grid grid-cols-2 gap-2">
              <div class="flex flex-col gap-1">
                <label class="font-mono text-[10px] text-ink-muted">Control Lags (p)</label>
                <div class="ml-control-well px-2.5 py-1">
                  <input
                    :value="lags"
                    type="number"
                    min="1"
                    max="8"
                    aria-label="LP control lags"
                    class="w-full bg-transparent border-none font-mono text-[12px] text-ink-primary tabular-nums focus:outline-none"
                    @change="
                      lags = clampInt(($event.target as HTMLInputElement).value, 1, 8, 2)
                    "
                  />
                </div>
              </div>
              <div class="flex flex-col gap-1">
                <label class="font-mono text-[10px] text-ink-muted">Horizon (H)</label>
                <div class="ml-control-well px-2.5 py-1">
                  <input
                    :value="irfHorizon"
                    type="number"
                    min="4"
                    max="24"
                    aria-label="LP projection horizon"
                    class="w-full bg-transparent border-none font-mono text-[12px] text-ink-primary tabular-nums focus:outline-none"
                    @change="
                      irfHorizon = clampInt(($event.target as HTMLInputElement).value, 4, 24, 12)
                    "
                  />
                </div>
              </div>
            </div>
            <AppLayerToggleRow
              :checked="lpCumulative"
              label="Cumulative Multiplier (Σ y_{t+h})"
              @update:checked="(v) => (lpCumulative = v)"
            />
            <AppLayerToggleRow
              :checked="lpStateDependent"
              label="State-Dependent Regime F(z_{t−1})"
              @update:checked="(v) => (lpStateDependent = v)"
            />
          </template>

          <!-- GLP Minnesota BVAR Controls -->
          <template v-else-if="selectedModelId === 'bvar'">
            <div class="grid grid-cols-3 gap-2">
              <div class="flex flex-col gap-1">
                <label class="font-mono text-[10px] text-ink-muted">Lags (p)</label>
                <div class="ml-control-well px-2 py-1">
                  <input
                    :value="lags"
                    type="number"
                    min="1"
                    max="8"
                    aria-label="BVAR lags"
                    class="w-full bg-transparent border-none font-mono text-[12px] text-ink-primary tabular-nums focus:outline-none"
                    @change="
                      lags = clampInt(($event.target as HTMLInputElement).value, 1, 8, 2)
                    "
                  />
                </div>
              </div>
              <div class="flex flex-col gap-1">
                <label class="font-mono text-[10px] text-ink-muted">Fan Steps</label>
                <div class="ml-control-well px-2 py-1">
                  <input
                    :value="bvarForecastSteps"
                    type="number"
                    min="4"
                    max="16"
                    aria-label="BVAR forecast steps"
                    class="w-full bg-transparent border-none font-mono text-[12px] text-ink-primary tabular-nums focus:outline-none"
                    @change="
                      bvarForecastSteps = clampInt(
                        ($event.target as HTMLInputElement).value,
                        4,
                        16,
                        8,
                      )
                    "
                  />
                </div>
              </div>
              <div class="flex flex-col gap-1">
                <label class="font-mono text-[10px] text-ink-muted">IRF H</label>
                <div class="ml-control-well px-2 py-1">
                  <input
                    :value="irfHorizon"
                    type="number"
                    min="4"
                    max="24"
                    aria-label="BVAR IRF horizon"
                    class="w-full bg-transparent border-none font-mono text-[12px] text-ink-primary tabular-nums focus:outline-none"
                    @change="
                      irfHorizon = clampInt(($event.target as HTMLInputElement).value, 4, 24, 12)
                    "
                  />
                </div>
              </div>
            </div>
            <AppLayerToggleRow
              :checked="bvarSumOfCoefficients"
              label="Sum-of-Coefficients Prior Dummy (μ)"
              @update:checked="(v) => (bvarSumOfCoefficients = v)"
            />
          </template>

          <!-- Cross-Country Panel Controls -->
          <template v-else-if="selectedModelId === 'panel'">
            <div class="flex flex-col gap-1">
              <label class="font-mono text-[10px] text-ink-muted">Panel Estimator</label>
              <AppSelect
                v-model="panelEstimator"
                :options="panelEstimatorOptions"
                size="sm"
                panel-min-width="290px"
                aria-label="Panel estimator"
              />
            </div>
            <div class="flex flex-col gap-1">
              <label class="font-mono text-[10px] text-ink-muted">
                Covariance &amp; Standard Errors
              </label>
              <AppSelect
                v-model="panelSeType"
                :options="panelSeOptions"
                size="sm"
                panel-min-width="300px"
                aria-label="Panel standard error estimator"
              />
            </div>
            <div v-if="panelEstimator === 'did'" class="grid grid-cols-2 gap-2">
              <div class="flex flex-col gap-1">
                <label class="font-mono text-[10px] text-ink-muted">Treated Sovereign</label>
                <AppSelect
                  :model-value="panelDidTreatmentCountry"
                  :groups="countrySelectGroups"
                  size="sm"
                  aria-label="Treated country"
                  @update:model-value="
                    (v) => {
                      if (isSovereignCountryCode(v)) panelDidTreatmentCountry = v
                    }
                  "
                />
              </div>
              <div class="flex flex-col gap-1">
                <label class="font-mono text-[10px] text-ink-muted">Treatment Period</label>
                <div class="ml-control-well px-2 py-1">
                  <input
                    v-model="panelDidTreatmentPeriod"
                    type="text"
                    placeholder="2022-Q1"
                    aria-label="Treatment start period"
                    class="w-full bg-transparent border-none font-mono text-[11.5px] text-ink-primary focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </template>

          <!-- Kalman Mixed-Frequency DFM Controls -->
          <template v-else-if="selectedModelId === 'dfm_nowcast'">
            <div class="grid grid-cols-2 gap-2">
              <div class="flex flex-col gap-1">
                <label class="font-mono text-[10px] text-ink-muted">Latent Factors (r)</label>
                <div class="ml-control-well px-2.5 py-1">
                  <input
                    :value="dfmFactors"
                    type="number"
                    min="1"
                    max="3"
                    aria-label="Number of latent DFM factors"
                    class="w-full bg-transparent border-none font-mono text-[12px] text-ink-primary tabular-nums focus:outline-none"
                    @change="
                      dfmFactors = clampInt(($event.target as HTMLInputElement).value, 1, 3, 1)
                    "
                  />
                </div>
              </div>
              <div class="flex flex-col gap-1">
                <label class="font-mono text-[10px] text-ink-muted">News Cutoff Steps</label>
                <div class="ml-control-well px-2.5 py-1">
                  <input
                    :value="dfmNewsCutoffSteps"
                    type="number"
                    min="1"
                    max="6"
                    aria-label="Kalman news waterfall cutoff steps"
                    class="w-full bg-transparent border-none font-mono text-[12px] text-ink-primary tabular-nums focus:outline-none"
                    @change="
                      dfmNewsCutoffSteps = clampInt(
                        ($event.target as HTMLInputElement).value,
                        1,
                        6,
                        2,
                      )
                    "
                  />
                </div>
              </div>
            </div>
          </template>

          <!-- Empirical Taylor Rule Controls -->
          <template v-else-if="selectedModelId === 'taylor_gmm'">
            <AppLayerToggleRow
              :checked="taylorSmoothing"
              label="Inertial Smoothing Lag (ρ · i_{t−1})"
              @update:checked="(v) => (taylorSmoothing = v)"
            />
            <div class="flex flex-col gap-1">
              <label class="font-mono text-[10px] text-ink-muted">Newey-West HAC Lags (L)</label>
              <div class="ml-control-well px-2.5 py-1">
                <input
                  :value="taylorHacLags"
                  type="number"
                  min="1"
                  max="8"
                  aria-label="Newey-West HAC truncation lag"
                  class="w-full bg-transparent border-none font-mono text-[12px] text-ink-primary tabular-nums focus:outline-none"
                  @change="
                    taylorHacLags = clampInt(($event.target as HTMLInputElement).value, 1, 8, 4)
                  "
                />
              </div>
            </div>
          </template>
        </div>

        <!-- 6. Action Buttons: Estimate Spec A | Compare as Spec B -->
        <div class="border-t border-hairline pt-3 flex flex-col gap-2">
          <AppButton
            variant="primary"
            :disabled="estimating || comparing"
            class="w-full font-mono !text-[12px]"
            @click="runEstimateSpecA"
          >
            {{ estimating ? 'Estimating Spec A…' : 'Estimate Spec A' }}
          </AppButton>

          <div class="flex items-center gap-1.5">
            <AppButton
              variant="secondary"
              :disabled="estimating || comparing"
              class="flex-1 font-mono !text-[11px]"
              title="Run common-sample (common_sample: true) comparison between Spec A and current rail settings as Spec B"
              @click="runCompareAsSpecB"
            >
              {{ comparing ? 'Comparing A/B…' : 'Compare as Spec B' }}
            </AppButton>

            <AppButton
              v-if="compareResult"
              variant="compact"
              class="!px-2 font-mono !text-[10.5px]"
              title="Exit side-by-side Spec A/B comparison"
              @click="exitCompareMode"
            >
              Exit A/B
            </AppButton>
          </div>
        </div>
      </AppCard>

      <!-- ===================================================================
           RIGHT RESULTS WORKSPACE
           =================================================================== -->
      <section aria-label="Econometric estimation results" class="flex-1 min-w-0 flex flex-col gap-4">
        <div v-if="execError" role="alert" class="ml-alert px-4 py-2.5 text-[12.5px]">
          {{ execError }}
        </div>

        <!-- Empty Initial Prompt -->
        <AppCard
          v-if="renderedPanes.length === 0 && !estimating && !comparing"
          ticks="all"
          class="px-6 py-12 flex flex-col items-center text-center gap-2.5"
        >
          <AppBadge tone="accent">{{ activeModelSpec.code || selectedModelId }}</AppBadge>
          <h2 class="m-0 font-display text-[18px] font-semibold tracking-[-0.024em] text-ink-primary">
            {{ activeModelSpec.title }}
          </h2>
          <p class="m-0 max-w-[620px] font-serif text-[13.5px] leading-relaxed text-ink-secondary">
            {{ activeModelSpec.theory_note || activeModelSpec.subtitle }}
          </p>
          <p class="m-0 font-mono text-[11px] text-ink-muted pt-1">
            Configure variables and identification parameters on the left rail, then click
            <strong class="text-ink-primary">Estimate Spec A</strong> or
            <strong class="text-ink-primary">Compare as Spec B</strong>.
          </p>
        </AppCard>

        <AppCard
          v-else-if="(estimating || comparing) && renderedPanes.length === 0"
          ticks="top"
          class="px-6 py-12 text-center font-mono text-[12px] text-ink-muted"
        >
          Running 0-LLM econometric estimation, bootstrap bands, and 4-panel residual diagnostics…
        </AppCard>

        <AppUpdatingStage
          v-if="renderedPanes.length > 0"
          :loading="estimating || comparing"
          :label="comparing ? 'Comparing Spec A vs B…' : 'Estimating econometric specification…'"
        >
          <!-- Top Common-Sample Fit Comparison Matrix (Active in Spec A/B Mode) -->
          <AppCard
            v-if="compareResult"
            ticks="all"
            class="p-4 flex flex-col gap-3"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-2">
                <span
                  class="font-mono text-[11px] font-semibold uppercase tracking-[0.07em] text-accent-text"
                >
                  SPEC DIFF (A vs. B)
                </span>
                <h2 class="m-0 font-sans text-[15px] font-semibold text-ink-primary">
                  Common-Sample Fit &amp; Stability Comparison
                </h2>
              </div>

              <div class="flex flex-wrap items-center gap-1.5 tabular-nums">
                <AppBadge :tone="compareResult.common_sample_enforced ? 'positive' : 'warning'">
                  {{
                    compareResult.common_sample_enforced
                      ? 'COMMON SAMPLE ENFORCED ✓'
                      : 'UNALIGNED SAMPLES'
                  }}
                </AppBadge>
                <AppBadge v-if="compareResult.shared_sample_range" tone="neutral">
                  {{ compareResult.shared_sample_range }}
                </AppBadge>
              </div>
            </div>

            <div class="overflow-x-auto">
              <table class="ml-table tabular-nums">
                <thead>
                  <tr>
                    <th>Fit / Diagnostic Metric</th>
                    <th class="text-right">
                      {{ compareResult.spec_a.spec_label || 'Spec A' }}
                    </th>
                    <th class="text-right">
                      {{ compareResult.spec_b.spec_label || 'Spec B' }}
                    </th>
                    <th class="text-right">Δ (Spec B − Spec A)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in fitComparisonRows" :key="row.key">
                    <td class="font-medium text-ink-primary">{{ row.label }}</td>
                    <td class="text-right font-mono text-[12px] text-ink-primary">
                      {{ row.specA }}
                    </td>
                    <td class="text-right font-mono text-[12px] text-ink-primary">
                      {{ row.specB }}
                    </td>
                    <td class="text-right font-mono text-[11.5px] text-accent-text">
                      {{ row.delta }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </AppCard>

          <!-- Sub-Navigation Tabs Across Result Workspace -->
          <AppCard
            ticks="none"
            class="px-4 py-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar"
          >
            <button
              type="button"
              :class="[
                'ml-nav-tab h-10 px-3 text-[13px]',
                activeResultTab === 'charts' ? 'ml-nav-tab--active' : '',
              ]"
              @click="activeResultTab = 'charts'"
            >
              Charts (IRF / Fan / Waterfall)
            </button>
            <button
              type="button"
              :class="[
                'ml-nav-tab h-10 px-3 text-[13px]',
                activeResultTab === 'coefficients' ? 'ml-nav-tab--active' : '',
              ]"
              @click="activeResultTab = 'coefficients'"
            >
              Coefficients &amp; Inference
            </button>
            <button
              type="button"
              :class="[
                'ml-nav-tab h-10 px-3 text-[13px]',
                activeResultTab === 'residuals' ? 'ml-nav-tab--active' : '',
              ]"
              @click="activeResultTab = 'residuals'"
            >
              4-Panel Residual Diagnostics
            </button>
            <button
              type="button"
              :class="[
                'ml-nav-tab h-10 px-3 text-[13px]',
                activeResultTab === 'python' ? 'ml-nav-tab--active' : '',
              ]"
              @click="activeResultTab = 'python'"
            >
              Reproducible Python
            </button>
          </AppCard>

          <!-- Single Pane OR Side-by-Side Split with 5px .ml-column-hatch -->
          <div class="flex flex-col xl:flex-row items-stretch gap-4 xl:gap-0">
            <template v-for="(pane, pIdx) in renderedPanes" :key="pane.paneId">
              <div
                v-if="pIdx === 1"
                aria-hidden="true"
                class="hidden xl:block w-[5px] shrink-0 mx-3.5 ml-column-hatch"
              />

              <div class="flex-1 min-w-0 flex flex-col gap-3.5">
                <!-- Summary Header & Metrics Strip -->
                <AppCard ticks="top" class="p-3.5 flex flex-col gap-2.5">
                  <div class="flex flex-wrap items-start justify-between gap-2">
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-1.5">
                        <AppBadge tone="accent">
                          {{ pane.res.spec_label || (pIdx === 0 ? 'SPEC A' : 'SPEC B') }}
                        </AppBadge>
                        <AppBadge tone="neutral">
                          N={{ pane.res.n_obs }}{{ pane.res.dof !== null ? ` · DoF=${pane.res.dof}` : '' }}
                        </AppBadge>
                        <AppBadge v-if="pane.res.frequency" tone="info">
                          {{ pane.res.frequency }}
                        </AppBadge>
                        <span
                          v-if="pane.res.sample_range"
                          class="font-mono text-[10.5px] text-ink-muted tabular-nums"
                        >
                          {{ pane.res.sample_range }}
                        </span>
                      </div>
                      <h3
                        class="m-0 mt-1 font-sans text-[15px] font-semibold tracking-[-0.02em] text-ink-primary"
                      >
                        {{ pane.res.title }}
                      </h3>
                      <p v-if="pane.res.subtitle" class="m-0 text-[12px] text-ink-secondary">
                        {{ pane.res.subtitle }}
                      </p>
                    </div>
                  </div>

                  <!-- Key Model Metrics Grid -->
                  <div
                    v-if="pane.res.metrics.length > 0"
                    class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 pt-1"
                  >
                    <div
                      v-for="m in pane.res.metrics"
                      :key="`${pane.paneId}-m-${m.key}`"
                      class="px-2.5 py-1.5 bg-subtle border border-hairline flex flex-col gap-0.5"
                    >
                      <span
                        class="font-mono text-[9.5px] uppercase tracking-[0.06em] text-ink-muted truncate"
                      >
                        {{ m.label }}
                      </span>
                      <div class="flex items-center justify-between gap-1.5">
                        <span
                          class="font-mono text-[12.5px] font-semibold text-ink-primary tabular-nums truncate"
                        >
                          {{ m.formatted }}
                        </span>
                        <AppBadge
                          v-if="m.status !== 'neutral'"
                          :tone="metricStatusTone(m.status)"
                        >
                          {{ m.status.toUpperCase() }}
                        </AppBadge>
                      </div>
                    </div>
                  </div>

                  <!-- Pre-Flight Stationarity Strip -->
                  <div
                    v-if="pane.res.stationarity_checks.length > 0"
                    class="flex flex-wrap items-center gap-1.5 pt-1 border-t border-hairline"
                  >
                    <span
                      class="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-muted"
                    >
                      Pre-Flight Integration:
                    </span>
                    <AppBadge
                      v-for="(diag, dIdx) in pane.res.stationarity_checks"
                      :key="`${pane.paneId}-st-${dIdx}`"
                      :tone="classifyStationarityShort(diag.stationarity_verdict)?.tone ?? 'neutral'"
                    >
                      {{ diag.series_name || diag.filename }}:
                      {{
                        classifyStationarityShort(diag.stationarity_verdict)?.short ??
                        diag.stationarity_verdict
                      }}
                    </AppBadge>
                  </div>

                  <!-- Econometric Warnings -->
                  <ul
                    v-if="pane.res.warnings.length > 0"
                    class="m-0 pl-4 pt-1 border-t border-hairline flex flex-col gap-0.5 font-mono text-[11px] text-warning list-disc"
                  >
                    <li v-for="(w, wIdx) in pane.res.warnings" :key="`${pane.paneId}-w-${wIdx}`">
                      {{ w }}
                    </li>
                  </ul>
                </AppCard>

                <!-- SUB-TAB 1: Charts -->
                <div
                  v-if="activeResultTab === 'charts'"
                  :class="[
                    'grid gap-3.5',
                    compareResult || pane.res.charts.length === 1
                      ? 'grid-cols-1'
                      : 'grid-cols-1 lg:grid-cols-2',
                  ]"
                >
                  <LabChartCard
                    v-for="(ch, cIdx) in pane.res.charts"
                    :key="ch.id || `${pane.paneId}-chart-${cIdx}`"
                    :chart="ch"
                    :figure-index="cIdx + 1"
                    :report-id="`model_${pane.res.model_id}_${pane.paneId}`"
                    :report-title="pane.res.title"
                    :country="primaryCountry"
                    :datasets="pane.res.datasets"
                    :diagnostics="pane.res.stationarity_checks"
                    :fallback-python-snippet="pane.res.python_snippet"
                  />
                  <AppCard
                    v-if="pane.res.charts.length === 0"
                    ticks="none"
                    class="px-4 py-8 text-center font-mono text-[11.5px] text-ink-muted"
                  >
                    No primary figures emitted for this model specification.
                  </AppCard>
                </div>

                <!-- SUB-TAB 2: Coefficients & Inference -->
                <AppCard
                  v-else-if="activeResultTab === 'coefficients'"
                  ticks="all"
                  class="p-4 flex flex-col gap-2.5"
                >
                  <h4 class="m-0 font-sans text-[14px] font-semibold text-ink-primary">
                    Parameter Estimates &amp; Robust Inference
                  </h4>
                  <div v-if="pane.res.coefficients.length > 0" class="overflow-x-auto">
                    <table class="ml-table tabular-nums">
                      <thead>
                        <tr>
                          <th>Equation</th>
                          <th>Variable</th>
                          <th class="text-right">Estimate</th>
                          <th class="text-right">Std. Error</th>
                          <th class="text-right">t / z Stat</th>
                          <th class="text-right">p-Value</th>
                          <th class="text-right">95% Confidence Interval</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr
                          v-for="(coef, kIdx) in pane.res.coefficients"
                          :key="`${pane.paneId}-coef-${kIdx}`"
                        >
                          <td class="font-mono text-[11px] text-ink-muted">
                            {{ coef.equation || 'main' }}
                          </td>
                          <td class="font-mono text-[11.5px] font-semibold text-ink-primary">
                            {{ coef.variable }}
                          </td>
                          <td class="text-right font-mono text-[12px] text-ink-primary">
                            {{ formatNum(coef.estimate, 4) }}
                          </td>
                          <td class="text-right font-mono text-[11.5px] text-ink-secondary">
                            {{ formatNum(coef.std_error, 4) }}
                          </td>
                          <td class="text-right font-mono text-[11.5px] text-ink-secondary">
                            {{ formatNum(coef.t_stat, 2) }}
                          </td>
                          <td
                            :class="[
                              'text-right text-[11.5px]',
                              resolvePValueHeatmapClass(coef.p_value, 'significance'),
                            ]"
                          >
                            {{ formatPValue(coef.p_value) }}
                          </td>
                          <td class="text-right font-mono text-[11px] text-ink-muted whitespace-nowrap">
                            [{{ formatNum(coef.ci_lower, 3) }}, {{ formatNum(coef.ci_upper, 3) }}]
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <p v-else class="m-0 font-mono text-[11.5px] text-ink-muted">
                    Non-parametric / state-space specification — see IRF / Factor charts for horizon
                    point estimates and confidence intervals.
                  </p>
                </AppCard>

                <!-- SUB-TAB 3: 4-Panel Residual Diagnostics -->
                <ResidualDiagnosticsQuad
                  v-else-if="activeResultTab === 'residuals'"
                  :residual-charts="pane.res.residual_charts"
                  :residual-summary="pane.res.residual_summary"
                  :report-id="`model_resid_${pane.res.model_id}_${pane.paneId}`"
                  :report-title="`${pane.res.title} — Residual Diagnostics`"
                  :country="primaryCountry"
                  :datasets="pane.res.datasets"
                  :fallback-python-snippet="pane.res.python_snippet"
                />

                <!-- SUB-TAB 4: Reproducible Python -->
                <AppCard
                  v-else-if="activeResultTab === 'python'"
                  ticks="all"
                  class="p-4 flex flex-col gap-2.5"
                >
                  <div class="flex items-center justify-between gap-2">
                    <span
                      class="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-secondary"
                    >
                      Reproducible MacroClient Python Script
                    </span>
                    <AppButton
                      variant="compact"
                      :active="copiedPaneKey === pane.paneId"
                      class="!px-2.5 !py-0.5 font-mono !text-[10.5px]"
                      @click="copyModelPython(pane.paneId, pane.res.python_snippet)"
                    >
                      {{ copiedPaneKey === pane.paneId ? 'Copied ✓' : 'Copy Python' }}
                    </AppButton>
                  </div>
                  <pre
                    class="m-0 p-3 bg-subtle border border-hairline overflow-x-auto font-mono text-[11px] leading-relaxed text-ink-primary select-text"
                  ><code>{{ pane.res.python_snippet || '# No Python snippet emitted.' }}</code></pre>
                </AppCard>
              </div>
            </template>
          </div>
        </AppUpdatingStage>
      </section>
    </main>
  </div>
</template>
