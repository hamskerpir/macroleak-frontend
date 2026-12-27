import { getCacheHeaders, recordCacheHeader } from '@/api/cache'
import { apiUrl, extractErrorMessage } from '@/api/client'
import type { PlaybookLanguage } from '@/api/playbooks'
import type { ChartPayload, DatasetInfo, SeriesDiagnosticSummary } from '@/api/reports'

export interface WorkbenchVariableSpec {
  var: string
  concept_id: string
  country: string
}

export type WorkbenchChartType = 'line' | 'bar' | 'area'

export interface WorkbenchEvaluateRequest {
  variables: WorkbenchVariableSpec[]
  formula: string
  horizon?: string
  title?: string
  unit?: string
  chart_type?: WorkbenchChartType
  include_inputs?: boolean
  lang?: PlaybookLanguage
}

export interface WorkbenchEvaluateResponse {
  formula: string
  pandas_expr: string
  frequency: string
  output_nature: string
  variable_natures: Record<string, string>
  warnings: string[]
  chart: ChartPayload
  diagnostic: SeriesDiagnosticSummary
  datasets: DatasetInfo[]
}

export interface WorkbenchFormulaPreset {
  id: string
  label: string
  label_ru: string
  formula: string
  unit: string
  chart_type: WorkbenchChartType
  include_inputs?: boolean
  cross_country?: boolean
  variables: ReadonlyArray<{
    var: string
    concept_id: string
    default_country: string
  }>
}

export const WORKBENCH_FORMULA_PRESETS: readonly WorkbenchFormulaPreset[] = [
  {
    id: 'term_spread_10y_3m',
    label: '10Y-3M Sovereign Term Spread (bps)',
    label_ru: 'Спред кривой доходности 10Y−3M (б.п.)',
    formula: 'spread_bps(a, b)',
    unit: 'bps',
    chart_type: 'area',
    include_inputs: false,
    variables: [
      { var: 'a', concept_id: 'sovereign_yield_10y', default_country: 'CZ' },
      { var: 'b', concept_id: 'money_market_3m', default_country: 'CZ' },
    ],
  },
  {
    id: 'exact_fisher_real_policy_rate',
    label: 'Exact Fisher Real Policy Rate (%)',
    label_ru: 'Точная реальная ставка ЦБ по Фишеру (%)',
    formula: 'real_fisher(a, b)',
    unit: '%',
    chart_type: 'line',
    include_inputs: true,
    variables: [
      { var: 'a', concept_id: 'policy_rate', default_country: 'CZ' },
      { var: 'b', concept_id: 'inflation_headline_yoy', default_country: 'CZ' },
    ],
  },
  {
    id: 'cross_country_growth_diff',
    label: 'Cross-Country Growth Differential (pp)',
    label_ru: 'Межстрановой дифференциал роста ВВП (п.п.)',
    formula: 'a - b',
    unit: 'pp',
    chart_type: 'bar',
    include_inputs: true,
    cross_country: true,
    variables: [
      { var: 'a', concept_id: 'real_gdp_yoy', default_country: 'CZ' },
      { var: 'b', concept_id: 'real_gdp_yoy', default_country: 'DE' },
    ],
  },
  {
    id: 'inflation_momentum_mad_z',
    label: 'Inflation Momentum Rolling MAD Z-Score',
    label_ru: 'Импульс инфляции (скользящий MAD Z-Score)',
    formula: 'mad_zscore(diff(a, 1), 16)',
    unit: 'σ',
    chart_type: 'line',
    include_inputs: false,
    variables: [{ var: 'a', concept_id: 'inflation_headline_yoy', default_country: 'CZ' }],
  },
  {
    id: 'labor_productivity_proxy_index',
    label: 'Labor Productivity Proxy Index',
    label_ru: 'Индекс производительности труда (ВВП / занятость)',
    formula: 'rebase(a / b, 100)',
    unit: 'Index = 100',
    chart_type: 'line',
    include_inputs: false,
    variables: [
      { var: 'a', concept_id: 'real_gdp_level', default_country: 'CZ' },
      { var: 'b', concept_id: 'total_employment_persons', default_country: 'CZ' },
    ],
  },
]

export async function evaluateWorkbenchFormula(
  payload: WorkbenchEvaluateRequest,
  signal?: AbortSignal,
): Promise<WorkbenchEvaluateResponse> {
  const res = await fetch(apiUrl('/api/workbench/evaluate'), {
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
      await extractErrorMessage(res, `Formula evaluation failed (HTTP ${res.status}).`),
    )
  }
  return (await res.json()) as WorkbenchEvaluateResponse
}
