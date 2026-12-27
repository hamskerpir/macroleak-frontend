import { getCacheHeaders, recordCacheHeader } from '@/api/cache'
import { apiUrl, extractErrorMessage } from '@/api/client'
import type { ModelMetricItem, ResidualDiagnosticsSummary } from '@/api/modelsLab'
import type { PlaybookLanguage } from '@/api/playbooks'
import type { ChartPayload, DatasetInfo, SeriesDiagnosticSummary } from '@/api/reports'

export type TestPreFlightTransform = 'level' | 'diff' | 'pct_yoy' | 'log' | 'log_diff'

export type HypothesisVerdictCode =
  | 'reject_h0'
  | 'fail_to_reject_h0'
  | 'precondition_blocked'

export type TestIdCode =
  | 'adf_kpss_za'
  | 'bai_perron'
  | 'chow'
  | 'cusumsq'
  | 'spurious_guard'
  | 'gregory_hansen'
  | 'toda_yamamoto'
  | 'diebold_mariano'
  | 'mincer_zarnowitz'
  | 'giacomini_white'
  | 'pesaran_cd'
  | 'ips_unit_root'
  | 'cips_unit_root'
  | 'pedroni_kao_coint'

export interface StatisticalTestSpec {
  test_id: TestIdCode | string
  code?: string
  name: string
  name_ru?: string
  family: string
  h0: string
  h1: string
  min_vars: number
  max_vars: number
  supports_panel: boolean
  default_variables: string[]
  default_transform: TestPreFlightTransform
  description?: string
}

export interface TestCatalogResponse {
  tests: StatisticalTestSpec[]
}

export interface LedgerPValueInput {
  id: string
  test_id: string
  test_name?: string
  label: string
  statistic_name?: string
  statistic?: number | null
  p_value: number
}

export interface LedgerCorrectedRow {
  id: string
  test_id?: string
  test_name?: string
  label: string
  statistic_name?: string
  statistic?: number | null
  raw_p: number
  p_value?: number
  holm_p: number
  bh_q: number
  romano_wolf_p?: number | null
  stepdown_p?: number | null
  reject_raw: boolean
  reject_holm: boolean
  reject_bh: boolean
}

export interface MultipleTestingLedgerOutput {
  alpha: number
  total_tests: number
  raw_significant: number
  holm_significant: number
  bh_significant: number
  entries: LedgerCorrectedRow[]
}

export interface TestRunRequest {
  test_id: string
  country: string
  countries?: string[]
  variables: string[]
  transform?: TestPreFlightTransform
  horizon?: string
  alpha?: number
  params?: Record<string, unknown>
  ledger_entries?: LedgerPValueInput[]
  lang?: PlaybookLanguage
}

export interface TestRunResponse {
  test_id: string
  test_name: string
  family: string
  h0: string
  h1: string
  verdict: HypothesisVerdictCode
  verdict_label: string
  blocked_reason: string | null
  statistic_name: string
  statistic: number | null
  p_value: number | null
  alpha: number
  n_obs: number
  dof: number | null
  critical_values: Record<string, number>
  extra_metrics: ModelMetricItem[]
  pre_flight_diagnostics: SeriesDiagnosticSummary[]
  charts: ChartPayload[]
  residual_charts: ChartPayload[]
  residual_summary?: ResidualDiagnosticsSummary | null
  ledger: MultipleTestingLedgerOutput
  warnings: string[]
  datasets: DatasetInfo[]
  python_snippet: string
}

export interface VintageSeriesInventoryItem {
  concept_id: string
  country: string
  dataset_key?: string
  source?: string
  unit?: string
  vintage_count: number
  earliest_vintage?: string | null
  latest_vintage?: string | null
  vintage_timestamps?: string[]
}

export interface VintagesAvailableResponse {
  cache_save_vintages_enabled: boolean
  total_snapshots?: number
  series?: VintageSeriesInventoryItem[]
  available?: VintageSeriesInventoryItem[]
}

export interface VintageTriangleRow {
  period: string
  values?: Array<number | null>
  values_by_vintage?: Record<string, number | null>
  initial_value: number | null
  latest_value: number | null
  revision?: number | null
  total_revision?: number | null
}

export interface VintageAnalyzeRequest {
  concept_id: string
  country: string
  horizon?: string
  lang?: PlaybookLanguage
}

export interface VintageAnalyzeResponse {
  status: 'analyzed' | 'insufficient_vintages'
  cache_save_vintages_enabled: boolean
  vintage_count: number
  vintage_timestamps: string[]
  concept_id: string
  country: string
  unit: string
  classification?: string | null
  summary_metrics: ModelMetricItem[]
  triangle_rows: VintageTriangleRow[]
  charts: ChartPayload[]
  notes: string[]
  python_snippet: string
}

export const FALLBACK_TEST_CATALOG: readonly StatisticalTestSpec[] = [
  // Family 1: Unit Root & Integration Order (1)
  {
    test_id: 'adf_kpss_za',
    code: 'UR-01',
    name: 'Joint ADF + KPSS + Zivot-Andrews Integration Battery',
    family: 'Unit Root & Integration',
    h0: 'ADF H₀: unit root I(1) (γ = 0)  ∧  KPSS H₀: stationary I(0) (σ²_u = 0)  ∧  ZA H₀: unit root without break',
    h1: 'Joint classification into I(0), Trend-Stationary TSP, Break-Stationary (ZA τ̂), I(1), or I(2)',
    min_vars: 1,
    max_vars: 1,
    supports_panel: false,
    default_variables: ['inflation_headline_yoy'],
    default_transform: 'level',
    description:
      'Confirmatory inverted-null unit-root battery with bounded KPSS interpolation [0.01, 0.10] and Zivot-Andrews endogenous break cross-check.',
  },
  // Family 2: Structural Breaks & Parameter Stability (3)
  {
    test_id: 'bai_perron',
    code: 'BRK-01',
    name: 'Bai-Perron Global Multiple Structural Breaks',
    family: 'Structural Breaks & Stability',
    h0: 'H₀: constant mean / regression parameters across full sample (m = 0 breaks)',
    h1: 'H₁: m ∈ [1, M_max] structural regime shifts minimizing global dynamic-programming SSR (BIC / LWZ)',
    min_vars: 1,
    max_vars: 3,
    supports_panel: false,
    default_variables: ['inflation_headline_yoy'],
    default_transform: 'level',
    description:
      'Bai & Perron (1998, 2003) dynamic-programming global break locator with 15% endpoint trimming.',
  },
  {
    test_id: 'chow',
    code: 'BRK-02',
    name: 'HAC-Robust Chow Known-Date Regime Break Test',
    family: 'Structural Breaks & Stability',
    h0: 'H₀: β_{pre(τ₀)} = β_{post(τ₀)} across candidate policy/crisis break date τ₀',
    h1: 'H₁: structural parameter shift at specified break period τ₀ under Newey-West HAC covariance',
    min_vars: 1,
    max_vars: 3,
    supports_panel: false,
    default_variables: ['policy_rate', 'inflation_headline_yoy'],
    default_transform: 'level',
    description:
      'Tests structural stability around a known institutional event (e.g. 2020-Q1 COVID or 2022-Q1 energy shock).',
  },
  {
    test_id: 'cusumsq',
    code: 'BRK-03',
    name: 'Brown-Durbin-Evans Recursive CUSUM & CUSUMSQ',
    family: 'Structural Breaks & Stability',
    h0: 'H₀: recursive residual mean & innovation variance σ²_t remain constant ∀t ∈ [k+1, T]',
    h1: 'H₁: cumulative sum of squared recursive residuals S_t breaches ±c_α Kolmogorov-Smirnov 5% corridor',
    min_vars: 1,
    max_vars: 3,
    supports_panel: false,
    default_variables: ['real_gdp_yoy'],
    default_transform: 'level',
    description:
      'Detects gradual parameter drift and conditional variance shifts without pre-specifying break dates.',
  },
  // Family 3: Cointegration, Spurious Guard & Causality (3)
  {
    test_id: 'spurious_guard',
    code: 'COI-01',
    name: 'Granger-Newbold Spurious Regression & Engle-Granger ECM Gate',
    family: 'Cointegration & Causality',
    h0: 'H₀: equilibrium residual ê_t = y_t − β̂x_t contains a unit root I(1) (no cointegration / spurious levels regression)',
    h1: 'H₁: ê_t ~ I(0) under MacKinnon surface critical values with significant error-correction speed α < 0',
    min_vars: 2,
    max_vars: 4,
    supports_panel: false,
    default_variables: ['sovereign_yield_10y', 'policy_rate'],
    default_transform: 'level',
    description:
      'Audits R² > DW Granger-Newbold pathology and tests whether non-stationary I(1) levels share a genuine cointegrating attractor.',
  },
  {
    test_id: 'gregory_hansen',
    code: 'COI-02',
    name: 'Gregory-Hansen Regime-Shift Cointegration (C / C/T / C/S)',
    family: 'Cointegration & Causality',
    h0: 'H₀: no cointegration between I(1) variables (residual unit root across all candidate break points)',
    h1: 'H₁: cointegrated equilibrium subject to a single endogenous intercept (C), trend (C/T), or slope regime shift (C/S)',
    min_vars: 2,
    max_vars: 4,
    supports_panel: false,
    default_variables: ['property_prices_index', 'unit_labor_cost_index'],
    default_transform: 'level',
    description:
      'Gregory & Hansen (1996) inf-ADF* test rescuing cointegration when a structural break causes static Engle-Granger to under-reject.',
  },
  {
    test_id: 'toda_yamamoto',
    code: 'COI-03',
    name: 'Toda-Yamamoto Lag-Augmented VAR(p + d_max) Causality',
    family: 'Cointegration & Causality',
    h0: 'H₀: lags 1…p of X have zero joint predictive effect on Y (β₁ = … = β_p = 0) in VAR(p + d_max)',
    h1: 'H₁: MWALD χ²(p) rejects non-causality validly across mixed I(0)/I(1)/I(2) integration orders',
    min_vars: 2,
    max_vars: 3,
    supports_panel: false,
    default_variables: ['policy_rate', 'inflation_headline_yoy'],
    default_transform: 'level',
    description:
      'Eliminates unit-root and cointegration pre-test size distortion by augmenting VAR lag order with maximum integration order d_max.',
  },
  // Family 4: Forecast Evaluation (3)
  {
    test_id: 'diebold_mariano',
    code: 'FCST-01',
    name: 'Diebold-Mariano (HLN Small-Sample Adjusted) Equal Predictive Accuracy',
    family: 'Forecast Evaluation',
    h0: 'H₀: E[L(e_{1,t}) − L(e_{2,t})] = 0 (equal predictive loss between competing forecasts / benchmark)',
    h1: 'H₁: E[d_t] ≠ 0 under Harvey-Leybourne-Newbold finite-sample Student-t HAC adjustment',
    min_vars: 2,
    max_vars: 3,
    supports_panel: false,
    default_variables: ['real_gdp_yoy', 'industrial_production_yoy'],
    default_transform: 'level',
    description:
      'Compares out-of-sample forecast accuracy under squared or absolute loss with HLN small-sample correction.',
  },
  {
    test_id: 'mincer_zarnowitz',
    code: 'FCST-02',
    name: 'Mincer-Zarnowitz Forecast Unbiasedness & Efficiency Joint Wald',
    family: 'Forecast Evaluation',
    h0: 'H₀: α = 0 ∧ β = 1 in realized y_t = α + β ŷ_{t|t−h} + u_t (unbiased & efficient forecast)',
    h1: 'H₁: systematic forecast bias (α ≠ 0) or inefficient scaling / over-reaction (β ≠ 1) under HAC Wald F-test',
    min_vars: 2,
    max_vars: 2,
    supports_panel: false,
    default_variables: ['inflation_headline_yoy', 'inflation_core_yoy'],
    default_transform: 'level',
    description:
      'Jointly tests zero intercept bias and unit slope efficiency of point forecasts or leading proxies.',
  },
  {
    test_id: 'giacomini_white',
    code: 'FCST-03',
    name: 'Giacomini-White Conditional Predictive Ability Test',
    family: 'Forecast Evaluation',
    h0: 'H₀: E[h_{t−1} · ΔL_t] = 0 (loss differential unpredictable given lagged conditioning information Ω_{t−1})',
    h1: 'H₁: state-conditional predictive superiority varies predictably with macro regime instrument h_{t−1}',
    min_vars: 2,
    max_vars: 3,
    supports_panel: false,
    default_variables: ['real_gdp_yoy', 'industrial_production_yoy'],
    default_transform: 'level',
    description:
      'Evaluates conditional predictive ability on rolling windows, valid for both nested and non-nested forecasting models.',
  },
  // Family 5: Panel Dependence, Unit Roots & Cointegration (4)
  {
    test_id: 'pesaran_cd',
    code: 'PNL-01',
    name: 'Pesaran (2004, 2015) Cross-Sectional Dependence (CD) Test',
    family: 'Panel Diagnostics & Unit Roots',
    h0: 'H₀: E[u_{it} u_{jt}] = 0 ∀i ≠ j (weak / zero cross-sectional residual correlation across sovereigns)',
    h1: 'H₁: pervasive cross-sectional dependence ρ̄ ≠ 0 requiring 2nd-generation CIPS & Driscoll-Kraay inference',
    min_vars: 1,
    max_vars: 2,
    supports_panel: true,
    default_variables: ['inflation_headline_yoy'],
    default_transform: 'level',
    description:
      'Mandatory diagnostic gate before panel unit-root testing; rejection routes inference from 1st-gen IPS to 2nd-gen CIPS.',
  },
  {
    test_id: 'ips_unit_root',
    code: 'PNL-02',
    name: 'Im-Pesaran-Shin (2003) 1st-Generation Heterogeneous Panel Unit Root',
    family: 'Panel Diagnostics & Unit Roots',
    h0: 'H₀: ρ_i = 0 ∀i ∈ {1…N} (all sovereign series in panel follow unit-root processes)',
    h1: 'H₁: ρ_i < 0 for a non-zero fraction N₁/N > 0 of stationary sovereigns (standardized W_{t-bar})',
    min_vars: 1,
    max_vars: 1,
    supports_panel: true,
    default_variables: ['real_gdp_yoy'],
    default_transform: 'level',
    description:
      'First-generation heterogeneous ADF t-bar panel unit-root test assuming cross-sectional independence.',
  },
  {
    test_id: 'cips_unit_root',
    code: 'PNL-03',
    name: 'Pesaran (2007) 2nd-Generation CIPS Common-Factor Panel Unit Root',
    family: 'Panel Diagnostics & Unit Roots',
    h0: 'H₀: homogeneous unit root across all N sovereigns in presence of unobserved common global factor f_t',
    h1: 'H₁: heterogeneous stationarity after filtering common factor via cross-sectional averages ȳ_t and Δȳ_t',
    min_vars: 1,
    max_vars: 1,
    supports_panel: true,
    default_variables: ['inflation_headline_yoy'],
    default_transform: 'level',
    description:
      'Second-generation CADF/CIPS test robust to global Euro Area / commodity shocks and cross-sectional correlation.',
  },
  {
    test_id: 'pedroni_kao_coint',
    code: 'PNL-04',
    name: 'Pedroni & Kao Heterogeneous Panel Cointegration Battery',
    family: 'Panel Diagnostics & Unit Roots',
    h0: 'H₀: no cointegration in sovereign panel (ê_{it} ~ I(1) with ρ_i = 1 ∀i)',
    h1: 'H₁: panel cointegrating equilibrium across sovereigns (within-dimension Kao/Pedroni ADF-t < critical bound)',
    min_vars: 2,
    max_vars: 4,
    supports_panel: true,
    default_variables: ['sovereign_yield_10y', 'gov_debt_pct_gdp'],
    default_transform: 'level',
    description:
      'Tests long-run equilibrium relationships across multi-country sovereign panels allowing country-specific intercepts and slopes.',
  },
] as const

/**
 * Deterministic client-side Holm-Bonferroni (FWER) & Benjamini-Hochberg (FDR)
 * step-down / step-up multiple-testing correction fallback.
 */
export function computeDeterministicMultipleTestingLedger(
  entries: ReadonlyArray<LedgerPValueInput>,
  alpha: number,
  existingRomanoWolf?: ReadonlyMap<string, number | null>,
): MultipleTestingLedgerOutput {
  const m = entries.length
  if (m === 0) {
    return {
      alpha,
      total_tests: 0,
      raw_significant: 0,
      holm_significant: 0,
      bh_significant: 0,
      entries: [],
    }
  }

  const indexed = entries.map((e, idx) => ({
    idx,
    entry: e,
    p: Math.max(0, Math.min(1, Number.isFinite(e.p_value) ? e.p_value : 1)),
  }))

  // 1. Holm-Bonferroni step-down FWER adjusted p-values:
  // Sort ascending by raw p; p_holm_(k) = max_{j <= k} min(1, (m - j) * p_(j))
  const asc = [...indexed].sort((a, b) => a.p - b.p)
  const holmByIdx = Array.from({ length: m }, () => 1)
  let runningMax = 0
  for (let rank = 0; rank < m; rank += 1) {
    const item = asc[rank]
    if (!item) continue
    const candidate = Math.min(1, (m - rank) * item.p)
    runningMax = Math.max(runningMax, candidate)
    holmByIdx[item.idx] = runningMax
  }

  // 2. Benjamini-Hochberg step-up FDR q-values:
  // Traverse descending from rank m..1; q_(k) = min_{j >= k} min(1, (m / j) * p_(j))
  const bhByIdx = Array.from({ length: m }, () => 1)
  let runningMin = 1
  for (let rank = m - 1; rank >= 0; rank -= 1) {
    const item = asc[rank]
    if (!item) continue
    const candidate = Math.min(1, (m / (rank + 1)) * item.p)
    runningMin = Math.min(runningMin, candidate)
    bhByIdx[item.idx] = runningMin
  }

  const correctedRows: LedgerCorrectedRow[] = indexed.map(({ idx, entry, p }) => {
    const holmP = holmByIdx[idx] ?? 1
    const bhQ = bhByIdx[idx] ?? 1
    const rw = existingRomanoWolf?.get(entry.id) ?? null
    return {
      id: entry.id,
      test_id: entry.test_id,
      test_name: entry.test_name,
      label: entry.label,
      statistic_name: entry.statistic_name,
      statistic: entry.statistic ?? null,
      raw_p: p,
      p_value: p,
      holm_p: holmP,
      bh_q: bhQ,
      romano_wolf_p: rw,
      stepdown_p: rw ?? holmP,
      reject_raw: p < alpha,
      reject_holm: holmP < alpha,
      reject_bh: bhQ < alpha,
    }
  })

  return {
    alpha,
    total_tests: m,
    raw_significant: correctedRows.filter((r) => r.reject_raw).length,
    holm_significant: correctedRows.filter((r) => r.reject_holm).length,
    bh_significant: correctedRows.filter((r) => r.reject_bh).length,
    entries: correctedRows,
  }
}

export function normalizeBackendLedgerOutput(
  raw: Partial<MultipleTestingLedgerOutput> | null | undefined,
  fallbackInputs: ReadonlyArray<LedgerPValueInput>,
  alpha: number,
): MultipleTestingLedgerOutput {
  if (!raw || !Array.isArray(raw.entries) || raw.entries.length === 0) {
    return computeDeterministicMultipleTestingLedger(fallbackInputs, alpha)
  }
  const effectiveAlpha = typeof raw.alpha === 'number' ? raw.alpha : alpha
  const normalizedEntries: LedgerCorrectedRow[] = raw.entries.map((row, idx) => {
    const rec = row as unknown as Record<string, unknown>
    const fallback = fallbackInputs[idx]
    const rawP =
      typeof rec.raw_p === 'number'
        ? rec.raw_p
        : typeof rec.p_value === 'number'
          ? rec.p_value
          : (fallback?.p_value ?? 1)
    const holmP =
      typeof rec.holm_p === 'number'
        ? rec.holm_p
        : typeof rec.holm_bonferroni_p === 'number'
          ? rec.holm_bonferroni_p
          : rawP
    const bhQ =
      typeof rec.bh_q === 'number'
        ? rec.bh_q
        : typeof rec.bh_fdr_q === 'number'
          ? rec.bh_fdr_q
          : rawP
    const rwP =
      typeof rec.romano_wolf_p === 'number'
        ? rec.romano_wolf_p
        : typeof rec.stepdown_p === 'number'
          ? rec.stepdown_p
          : null

    return {
      id:
        (typeof rec.id === 'string' && rec.id) ||
        (typeof rec.entry_id === 'string' && rec.entry_id) ||
        fallback?.id ||
        `row-${idx + 1}`,
      test_id:
        (typeof rec.test_id === 'string' && rec.test_id) || fallback?.test_id || undefined,
      test_name:
        (typeof rec.test_name === 'string' && rec.test_name) || fallback?.test_name || undefined,
      label:
        (typeof rec.label === 'string' && rec.label) || fallback?.label || `Hypothesis #${idx + 1}`,
      statistic_name:
        (typeof rec.statistic_name === 'string' && rec.statistic_name) ||
        fallback?.statistic_name ||
        undefined,
      statistic:
        typeof rec.statistic === 'number' ? rec.statistic : (fallback?.statistic ?? null),
      raw_p: rawP,
      p_value: rawP,
      holm_p: holmP,
      bh_q: bhQ,
      romano_wolf_p: rwP,
      stepdown_p: rwP ?? holmP,
      reject_raw: typeof rec.reject_raw === 'boolean' ? rec.reject_raw : rawP < effectiveAlpha,
      reject_holm: typeof rec.reject_holm === 'boolean' ? rec.reject_holm : holmP < effectiveAlpha,
      reject_bh: typeof rec.reject_bh === 'boolean' ? rec.reject_bh : bhQ < effectiveAlpha,
    }
  })

  return {
    alpha: effectiveAlpha,
    total_tests: normalizedEntries.length,
    raw_significant: normalizedEntries.filter((r) => r.reject_raw).length,
    holm_significant: normalizedEntries.filter((r) => r.reject_holm).length,
    bh_significant: normalizedEntries.filter((r) => r.reject_bh).length,
    entries: normalizedEntries,
  }
}

export async function fetchTestCatalog(signal?: AbortSignal): Promise<TestCatalogResponse> {
  const res = await fetch(apiUrl('/api/tests/catalog'), {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      ...getCacheHeaders(),
    },
    signal,
  })
  recordCacheHeader(res)
  if (!res.ok) {
    throw new Error(
      await extractErrorMessage(res, `Test catalog request failed (HTTP ${res.status}).`),
    )
  }
  return (await res.json()) as TestCatalogResponse
}

export async function runHypothesisTest(
  payload: TestRunRequest,
  signal?: AbortSignal,
): Promise<TestRunResponse> {
  const res = await fetch(apiUrl('/api/tests/run'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...getCacheHeaders(),
    },
    body: JSON.stringify(payload),
    signal,
  })
  recordCacheHeader(res)
  if (!res.ok) {
    throw new Error(
      await extractErrorMessage(res, `Hypothesis test execution failed (HTTP ${res.status}).`),
    )
  }
  return (await res.json()) as TestRunResponse
}

export async function correctMultipleTestingLedger(
  entries: LedgerPValueInput[],
  alpha: number,
  signal?: AbortSignal,
): Promise<MultipleTestingLedgerOutput> {
  const res = await fetch(apiUrl('/api/tests/correct-ledger'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...getCacheHeaders(),
    },
    body: JSON.stringify({ entries, alpha }),
    signal,
  })
  recordCacheHeader(res)
  if (!res.ok) {
    throw new Error(
      await extractErrorMessage(res, `Ledger correction failed (HTTP ${res.status}).`),
    )
  }
  const raw = (await res.json()) as Partial<MultipleTestingLedgerOutput>
  return normalizeBackendLedgerOutput(raw, entries, alpha)
}

export async function fetchAvailableVintages(
  signal?: AbortSignal,
): Promise<VintagesAvailableResponse> {
  const res = await fetch(apiUrl('/api/vintages/available'), {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      ...getCacheHeaders(),
    },
    signal,
  })
  recordCacheHeader(res)
  if (!res.ok) {
    throw new Error(
      await extractErrorMessage(res, `Vintage inventory request failed (HTTP ${res.status}).`),
    )
  }
  return (await res.json()) as VintagesAvailableResponse
}

export async function analyzeVintageRevisions(
  payload: VintageAnalyzeRequest,
  signal?: AbortSignal,
): Promise<VintageAnalyzeResponse> {
  const res = await fetch(apiUrl('/api/vintages/analyze'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...getCacheHeaders(),
    },
    body: JSON.stringify(payload),
    signal,
  })
  recordCacheHeader(res)
  if (!res.ok) {
    throw new Error(
      await extractErrorMessage(res, `Vintage revision analysis failed (HTTP ${res.status}).`),
    )
  }
  return (await res.json()) as VintageAnalyzeResponse
}
