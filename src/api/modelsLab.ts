import { getCacheHeaders, recordCacheHeader } from '@/api/cache'
import { apiUrl, extractErrorMessage } from '@/api/client'
import type { ParameterSpec, PlaybookLanguage } from '@/api/playbooks'
import type { ChartPayload, DatasetInfo, SeriesDiagnosticSummary } from '@/api/reports'

export type ModelFamilyId =
  | 'svar'
  | 'local_projections'
  | 'bvar'
  | 'panel'
  | 'dfm_nowcast'
  | 'taylor_gmm'

export type ModelMetricStatus = 'neutral' | 'positive' | 'warning' | 'negative'

export interface ModelMetricItem {
  key: string
  label: string
  value: number | string | boolean | null
  formatted: string
  status: ModelMetricStatus
}

export interface ModelCoefficientRow {
  variable: string
  equation: string
  estimate: number | null
  std_error: number | null
  t_stat: number | null
  p_value: number | null
  ci_lower: number | null
  ci_upper: number | null
}

export interface ResidualDiagnosticsSummary {
  ljung_box_stat?: number | null
  ljung_box_pvalue: number | null
  ljung_box_lags?: number | null
  arch_lm_stat?: number | null
  arch_lm_pvalue: number | null
  jarque_bera_stat?: number | null
  jarque_bera_pvalue: number | null
  cusum_pvalue?: number | null
  cusumsq_stat?: number | null
  cusumsq_pvalue: number | null
  durbin_watson?: number | null
  outlier_count?: number
  outlier_periods?: string[]
  is_white_noise?: boolean
  notes?: string[]
}

export interface ModelSpecInfo {
  model_id: ModelFamilyId | string
  code?: string
  title: string
  title_ru?: string
  subtitle: string
  subtitle_ru?: string
  family: string
  min_vars: number
  max_vars: number
  supports_panel: boolean
  default_variables: string[]
  variable_roles_hint?: string
  parameter_specs?: ParameterSpec[]
  theory_note?: string
}

export interface ModelCatalogResponse {
  models: ModelSpecInfo[]
}

export interface ModelEstimateRequest {
  model_id: string
  spec_label?: string
  country: string
  countries?: string[]
  variables: string[]
  horizon?: string
  params?: Record<string, unknown>
  lang?: PlaybookLanguage
}

export interface ModelEstimateResponse {
  model_id: string
  spec_label: string
  title: string
  subtitle: string
  n_obs: number
  dof: number | null
  frequency: string
  sample_range: string
  metrics: ModelMetricItem[]
  coefficients: ModelCoefficientRow[]
  charts: ChartPayload[]
  residual_charts: ChartPayload[]
  residual_summary: ResidualDiagnosticsSummary | null
  stationarity_checks: SeriesDiagnosticSummary[]
  warnings: string[]
  datasets: DatasetInfo[]
  python_snippet: string
}

export interface ModelCompareRequest {
  spec_a: ModelEstimateRequest
  spec_b: ModelEstimateRequest
  common_sample?: boolean
  lang?: PlaybookLanguage
}

export interface ModelCompareResponse {
  common_sample_enforced: boolean
  shared_sample_range: string
  spec_a: ModelEstimateResponse
  spec_b: ModelEstimateResponse
  comparison_metrics: Array<Record<string, unknown>>
}

export const FALLBACK_MODEL_CATALOG: readonly ModelSpecInfo[] = [
  {
    model_id: 'svar',
    code: 'SVAR',
    title: 'Structural VAR (Cholesky / Blanchard-Quah / Sign / Proxy-IV)',
    title_ru: 'Структурный VAR (Холецкий / Бланшар-Куа / Знаковые / Proxy-IV)',
    subtitle:
      'Orthogonalized structural IRFs with Wild Bootstrap bands, FEVD & historical shock decomposition',
    subtitle_ru:
      'Структурные функции импульсного отклика (Wild Bootstrap), FEVD и историческая декомпозиция шоков',
    family: 'Dynamic Structural Systems',
    min_vars: 2,
    max_vars: 6,
    supports_panel: false,
    default_variables: ['industrial_production_yoy', 'inflation_headline_yoy', 'policy_rate'],
    variable_roles_hint: 'Ordered endogenous vector Y_t (slow → fast under recursive Cholesky)',
    theory_note:
      'Checks companion-matrix stability max|λ| < 1; supports recursive Cholesky, Blanchard-Quah long-run zero cumulative restrictions, Rubio-Ramírez Haar-QR sign restrictions, and external Proxy-IV.',
  },
  {
    model_id: 'local_projections',
    code: 'LP-IRF',
    title: 'Jordà Local Projections (Linear & State-Dependent)',
    title_ru: 'Локальные проекции Хорда (LP-IRF и режимно-зависимые)',
    subtitle:
      'Distribution-free multi-horizon impulse responses with Newey-West HAC & lagged state switching',
    subtitle_ru:
      'Прямые многошаговые проекции с Newey-West HAC и переключением режимов без заглядывания вперёд',
    family: 'Distribution-Free Impulse Responses',
    min_vars: 2,
    max_vars: 6,
    supports_panel: false,
    default_variables: ['policy_rate', 'real_gdp_yoy', 'inflation_headline_yoy'],
    variable_roles_hint: 'Var 1 = impulse shock; Var 2 = target response; Var 3..K = controls',
    theory_note:
      'Horizon-specific regressions y_{t+h} on shock_t with Bartlett HAC bandwidth L ≥ h + 1; optional Auerbach-Gorodnichenko lagged state transition F(z_{t−1}).',
  },
  {
    model_id: 'bvar',
    code: 'GLP-BVAR',
    title: 'GLP Minnesota Bayesian VAR & Predictive Density Fans',
    title_ru: 'Байесовский VAR (GLP Minnesota) и веерные прогнозы 50/80/95%',
    subtitle:
      'Empirical-Bayes marginal-likelihood hyperparameter shrinkage with conjugate NIW fan charts',
    subtitle_ru:
      'Оптимизация гиперпараметра сжатия λ₁ по маржинальному правдоподобию и веерные квантили 50/80/95%',
    family: 'Bayesian Multivariate Forecasting',
    min_vars: 2,
    max_vars: 6,
    supports_panel: false,
    default_variables: ['real_gdp_yoy', 'inflation_headline_yoy', 'policy_rate'],
    variable_roles_hint: 'Joint endogenous forecasting system Y_t (2..6 macro series)',
    theory_note:
      'Giannone-Lenza-Primiceri (2015) hierarchical NIW prior maximizing ln p(Y | λ₁) with stationarity-aware δ_i ∈ {0, 1} priors and stability-filtered posterior predictive draws.',
  },
  {
    model_id: 'panel',
    code: 'PANEL',
    title: 'Cross-Country Panel (FE / TWFE / RE / DiD)',
    title_ru: 'Межстрановая панель (FE / TWFE / RE / DiD)',
    subtitle:
      'Entity & two-way fixed effects with Driscoll-Kraay spatial HAC and CGM Wild Cluster Bootstrap',
    subtitle_ru:
      'Фиксированные эффекты стран и времени с оценками Дрисколла-Края и Wild Cluster Bootstrap',
    family: 'Panel Econometrics',
    min_vars: 2,
    max_vars: 6,
    supports_panel: true,
    default_variables: [
      'real_gdp_yoy',
      'gov_investment_pct_gdp',
      'inflation_headline_yoy',
    ],
    variable_roles_hint: 'Var 1 = dependent y_{it}; Var 2..K = regressors X_{it}',
    theory_note:
      'Controls unobserved sovereign heterogeneity α_i and global time shocks τ_t; guards small-G regional baskets via Wild Cluster Bootstrap and cross-sectional dependence via Driscoll-Kraay.',
  },
  {
    model_id: 'dfm_nowcast',
    code: 'DFM',
    title: 'Kalman Mixed-Frequency DFM Nowcast & News Waterfall',
    title_ru: 'Смешанно-частотный DFM-наукастинг (Калман) и водопад новостей',
    subtitle:
      'Ragged-edge monthly/quarterly state-space factor model with Mariano-Murasawa & Bańbura-Modugno news',
    subtitle_ru:
      'Факторная модель в пространстве состояний (M+Q) с декомпозицией сюрпризов релизов по весам Калмана',
    family: 'Mixed-Frequency Nowcasting',
    min_vars: 3,
    max_vars: 6,
    supports_panel: false,
    default_variables: [
      'industrial_production_yoy',
      'retail_sales_volume_index',
      'unemployment_rate',
      'real_gdp_yoy',
    ],
    variable_roles_hint: 'Monthly indicators + target quarterly aggregate (last variable = target)',
    theory_note:
      'EM / QML state-space estimation over ragged-edge monthly and quarterly series; attributes real-time nowcast revisions to individual data releases via Kalman gain weights.',
  },
  {
    model_id: 'taylor_gmm',
    code: 'TAYLOR',
    title: 'Empirical Taylor Rule (Inertial HAC / GMM Reaction Function)',
    title_ru: 'Эмпирическое правило Тейлора (инерционная функция реакции ЦБ, HAC / GMM)',
    subtitle:
      'Interest-rate smoothing ρ, long-run Taylor principle φ_π > 1 check & policy rate prescription gap',
    subtitle_ru:
      'Оценка сглаживания ставки ρ, проверка принципа Тейлора φ_π > 1 и спред фактической ставки к правилу',
    family: 'Monetary Policy Rules',
    min_vars: 3,
    max_vars: 5,
    supports_panel: false,
    default_variables: ['policy_rate', 'inflation_headline_yoy', 'output_gap_pct_gdp'],
    variable_roles_hint: 'Var 1 = policy rate i_t; Var 2 = inflation π_t; Var 3 = output gap ỹ_t',
    theory_note:
      'Estimates i_t = ρ i_{t−1} + (1 − ρ)(r* + π* + φ_π(π_t − π*) + φ_y ỹ_t) + ε_t with Newey-West HAC / IV-GMM and tests long-run determinacy H₀: φ_π ≤ 1.',
  },
] as const

export async function fetchModelCatalog(signal?: AbortSignal): Promise<ModelCatalogResponse> {
  const res = await fetch(apiUrl('/api/models/catalog'), {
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
      await extractErrorMessage(res, `Model catalog request failed (HTTP ${res.status}).`),
    )
  }
  return (await res.json()) as ModelCatalogResponse
}

export async function estimateEconometricModel(
  payload: ModelEstimateRequest,
  signal?: AbortSignal,
): Promise<ModelEstimateResponse> {
  const res = await fetch(apiUrl('/api/models/estimate'), {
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
      await extractErrorMessage(res, `Model estimation failed (HTTP ${res.status}).`),
    )
  }
  return (await res.json()) as ModelEstimateResponse
}

export async function compareEconometricModels(
  payload: ModelCompareRequest,
  signal?: AbortSignal,
): Promise<ModelCompareResponse> {
  const res = await fetch(apiUrl('/api/models/compare'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...getCacheHeaders(),
    },
    body: JSON.stringify({
      ...payload,
      common_sample: payload.common_sample ?? true,
    }),
    signal,
  })
  recordCacheHeader(res)
  if (!res.ok) {
    throw new Error(
      await extractErrorMessage(res, `Common-sample model comparison failed (HTTP ${res.status}).`),
    )
  }
  return (await res.json()) as ModelCompareResponse
}
