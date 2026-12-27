import type { ReferenceConceptInfo } from '@/api/reference'
import type { AppSelectGroup, AppSelectOption } from '@/components/ui/AppSelect.vue'

export type MinimalConceptMeta = Pick<
  ReferenceConceptInfo,
  'concept_id' | 'title' | 'category' | 'unit'
>

export const FALLBACK_CANONICAL_CONCEPTS: readonly MinimalConceptMeta[] = [
  {
    concept_id: 'real_gdp_yoy',
    title: 'Real GDP Growth (YoY)',
    category: 'Output & Activity',
    unit: '%',
  },
  {
    concept_id: 'real_gdp_level',
    title: 'Real GDP Volume Level',
    category: 'Output & Activity',
    unit: 'Level',
  },
  {
    concept_id: 'output_gap_pct_gdp',
    title: 'Output Gap (% of Potential GDP)',
    category: 'Output & Activity',
    unit: '% GDP',
  },
  {
    concept_id: 'industrial_production_yoy',
    title: 'Industrial Production (YoY)',
    category: 'Output & Activity',
    unit: '%',
  },
  {
    concept_id: 'retail_sales_volume_index',
    title: 'Retail Trade Volume Index',
    category: 'Output & Activity',
    unit: 'Index',
  },
  {
    concept_id: 'inflation_headline_yoy',
    title: 'Headline CPI / HICP Inflation (YoY)',
    category: 'Inflation & Prices',
    unit: '%',
  },
  {
    concept_id: 'inflation_core_yoy',
    title: 'Core Inflation excl. Energy & Food (YoY)',
    category: 'Inflation & Prices',
    unit: '%',
  },
  {
    concept_id: 'hicp_index',
    title: 'Harmonised Consumer Price Index (HICP)',
    category: 'Inflation & Prices',
    unit: 'Index',
  },
  {
    concept_id: 'gdp_deflator_yoy',
    title: 'GDP Implicit Price Deflator (YoY)',
    category: 'Inflation & Prices',
    unit: '%',
  },
  {
    concept_id: 'policy_rate',
    title: 'Central Bank Policy Interest Rate',
    category: 'Rates & Monetary',
    unit: '%',
  },
  {
    concept_id: 'money_market_3m',
    title: '3-Month Money Market Interbank Rate',
    category: 'Rates & Monetary',
    unit: '%',
  },
  {
    concept_id: 'sovereign_yield_2y',
    title: '2-Year Sovereign Bond Yield',
    category: 'Rates & Monetary',
    unit: '%',
  },
  {
    concept_id: 'sovereign_yield_10y',
    title: '10-Year Sovereign Bond Yield',
    category: 'Rates & Monetary',
    unit: '%',
  },
  {
    concept_id: 'unemployment_rate',
    title: 'Harmonised Unemployment Rate',
    category: 'Labor Market',
    unit: '%',
  },
  {
    concept_id: 'total_employment_persons',
    title: 'Total Employment (Domestic Concept)',
    category: 'Labor Market',
    unit: 'Persons',
  },
  {
    concept_id: 'unit_labor_cost_index',
    title: 'Nominal Unit Labor Cost Index',
    category: 'Labor Market',
    unit: 'Index',
  },
  {
    concept_id: 'gov_debt_pct_gdp',
    title: 'General Government Gross Debt (% GDP)',
    category: 'Fiscal & Public Debt',
    unit: '% GDP',
  },
  {
    concept_id: 'fiscal_balance_pct_gdp',
    title: 'General Government Net Lending / Borrowing (% GDP)',
    category: 'Fiscal & Public Debt',
    unit: '% GDP',
  },
  {
    concept_id: 'gov_investment_pct_gdp',
    title: 'Government Gross Fixed Capital Formation (% GDP)',
    category: 'Fiscal & Public Debt',
    unit: '% GDP',
  },
  {
    concept_id: 'current_account_pct_gdp',
    title: 'Current Account Balance (% GDP)',
    category: 'External & FX',
    unit: '% GDP',
  },
  {
    concept_id: 'reer_broad',
    title: 'Real Effective Exchange Rate (Broad)',
    category: 'External & FX',
    unit: 'Index',
  },
  {
    concept_id: 'reer_ulc',
    title: 'ULC-Deflated Real Effective Exchange Rate',
    category: 'External & FX',
    unit: 'Index',
  },
  {
    concept_id: 'private_credit_pct_gdp',
    title: 'Private Non-Financial Credit (% GDP)',
    category: 'Credit & Housing',
    unit: '% GDP',
  },
  {
    concept_id: 'property_prices_index',
    title: 'Residential Property Price Index',
    category: 'Credit & Housing',
    unit: 'Index',
  },
] as const

export function buildConceptSelectGroups(
  catalogConcepts: ReadonlyArray<MinimalConceptMeta>,
  filterQuery = '',
): AppSelectGroup[] {
  const mergedMap = new Map<string, MinimalConceptMeta>()
  for (const c of catalogConcepts) {
    mergedMap.set(c.concept_id, c)
  }
  for (const fb of FALLBACK_CANONICAL_CONCEPTS) {
    if (!mergedMap.has(fb.concept_id)) {
      mergedMap.set(fb.concept_id, fb)
    }
  }

  const q = filterQuery.trim().toLowerCase()
  const byCategory = new Map<string, AppSelectOption[]>()

  for (const c of mergedMap.values()) {
    if (q) {
      const hay = `${c.concept_id} ${c.title} ${c.category} ${c.unit}`.toLowerCase()
      if (!hay.includes(q)) continue
    }
    const cat = c.category || 'Macro'
    const list = byCategory.get(cat) ?? []
    list.push({
      value: c.concept_id,
      label: `${c.title}${c.unit ? ` (${c.unit})` : ''} · ${c.concept_id}`,
    })
    byCategory.set(cat, list)
  }

  return Array.from(byCategory.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([cat, options]) => ({
      id: cat,
      label: cat,
      options,
    }))
}
