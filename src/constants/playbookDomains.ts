import {
  FALLBACK_PLAYBOOKS,
  enrichPlaybookWithFallbacks,
  type PlaybookHorizonCode,
  type PlaybookInfo,
} from '@/api/playbooks'

export interface PlaybookHorizonOption {
  code: PlaybookHorizonCode
  label: string
}

export interface PlaybookDomainItem {
  playbookId: string
  code: string
  shortEn: string
  shortRu: string
}

export interface PlaybookDomainGroup {
  id: string
  labelEn: string
  labelRu: string
  items: readonly PlaybookDomainItem[]
}

export const PLAYBOOK_HORIZONS: readonly PlaybookHorizonOption[] = [
  { code: '5y', label: '5Y' },
  { code: '10y', label: '10Y' },
  { code: '15y', label: '15Y' },
  { code: 'max', label: 'Max' },
]

export const PLAYBOOK_DOMAINS: readonly PlaybookDomainGroup[] = [
  {
    id: 'overview',
    labelEn: 'Overview',
    labelRu: 'Обзор',
    items: [
      {
        playbookId: 'm0_regime_matrix',
        code: 'M0',
        shortEn: 'Regime Matrix',
        shortRu: 'Матрица режимов',
      },
    ],
  },
  {
    id: 'prices-real',
    labelEn: 'Prices & Real Economy',
    labelRu: 'Цены и реальный сектор',
    items: [
      {
        playbookId: 'm1_tot_rgdi',
        code: 'M1',
        shortEn: 'ToT & RGDI',
        shortRu: 'ToT и RGDI',
      },
      {
        playbookId: 'm2_conflict_inflation',
        code: 'M2',
        shortEn: 'Conflict Inflation',
        shortRu: 'Конфликтная инфляция',
      },
      {
        playbookId: 'm3_labor_share',
        code: 'M3',
        shortEn: 'Labor Share',
        shortRu: 'Доля труда',
      },
    ],
  },
  {
    id: 'balances-money',
    labelEn: 'Balances & Money',
    labelRu: 'Балансы и деньги',
    items: [
      {
        playbookId: 'm4_godley_snowball',
        code: 'M4',
        shortEn: 'Godley & Debt',
        shortRu: 'Годли и госдолг',
      },
      {
        playbookId: 'm5_credit_housing',
        code: 'M5',
        shortEn: 'Credit & Housing',
        shortRu: 'Кредит и жильё',
      },
      {
        playbookId: 'm6_yield_taylor',
        code: 'M6',
        shortEn: 'Yield & Taylor',
        shortRu: 'Кривая и Тейлор',
      },
    ],
  },
  {
    id: 'cycle-long-run',
    labelEn: 'Cycle & Long-Run',
    labelRu: 'Цикл и долгий рост',
    items: [
      {
        playbookId: 'm7_cycle_markov',
        code: 'M7',
        shortEn: 'Cycle & Markov',
        shortRu: 'Цикл и Марков',
      },
      {
        playbookId: 'm8_competitiveness_bop',
        code: 'M8',
        shortEn: 'REER & BoP',
        shortRu: 'REER и BoP',
      },
      {
        playbookId: 'm9_cofog_crowding',
        code: 'M9',
        shortEn: 'COFOG & Crowding',
        shortRu: 'COFOG и вытеснение',
      },
      {
        playbookId: 'm10_demographics_solow',
        code: 'M10',
        shortEn: 'Solow & Demo',
        shortRu: 'Солоу и демография',
      },
    ],
  },
  {
    id: 'labor-tax-structure',
    labelEn: 'Labor, Tax & Distribution',
    labelRu: 'Рынок труда, налоги и доходы',
    items: [
      {
        playbookId: 'm11_hidden_labor_slack',
        code: 'M11',
        shortEn: 'Beveridge & Slack',
        shortRu: 'Беверидж и резерв труда',
      },
      {
        playbookId: 'm12_tax_scale_tfp',
        code: 'M12',
        shortEn: 'Tax Wedge & Firm Scale',
        shortRu: 'Налоги, ИП и масштаб фирм',
      },
      {
        playbookId: 'm13_income_inequality',
        code: 'M13',
        shortEn: 'Income Inequality',
        shortRu: 'Расслоение доходов',
      },
      {
        playbookId: 'm14_household_debt_fragility',
        code: 'M14',
        shortEn: 'Household Debt & HtM',
        shortRu: 'Долг и Wealthy HtM',
      },
    ],
  },
]

export function mergePlaybooksMap(playbooks: readonly PlaybookInfo[]): Map<string, PlaybookInfo> {
  const map = new Map<string, PlaybookInfo>()
  for (const pb of FALLBACK_PLAYBOOKS) {
    map.set(pb.id, pb)
  }
  for (const pb of playbooks) {
    map.set(pb.id, enrichPlaybookWithFallbacks(pb))
  }
  return map
}
