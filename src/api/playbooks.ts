import { apiUrl, extractErrorMessage } from '@/api/client'
import type { ReportDetail } from '@/api/reports'
import {
  attachPayloadCacheHeader,
  getCacheHeaders,
  getLastCacheHeader,
  recordCacheHeader,
  resolveCacheMode,
  type CacheMode,
} from '@/api/cache'

export type PlaybookLanguage = 'en' | 'ru'
export type PlaybookLang = PlaybookLanguage
export type PlaybookAuditMode = 'deterministic' | 'editorial'
export type PlaybookHorizonCode = '5y' | '10y' | '15y' | 'max'

const PLAYBOOK_HORIZON_SET = new Set<string>(['5y', '10y', '15y', 'max'])

export function isPlaybookHorizonCode(value: string): value is PlaybookHorizonCode {
  return PLAYBOOK_HORIZON_SET.has(value.trim().toLowerCase())
}

export function resolvePlaybookDefaultHorizon(
  playbook: Pick<PlaybookInfo, 'default_horizon'> | null | undefined,
  fallback: PlaybookHorizonCode = '15y',
): PlaybookHorizonCode {
  const raw = (playbook?.default_horizon ?? '').trim().toLowerCase()
  return isPlaybookHorizonCode(raw) ? raw : fallback
}

export type PlaybookParamValue = number | string | boolean

export interface ParameterSpec {
  key: string
  label: string
  label_ru: string
  kind: 'number' | 'select' | 'boolean'
  default: PlaybookParamValue
  min_val?: number | null
  max_val?: number | null
  step?: number | null
  unit?: string
  options?: string[]
  option_labels?: Record<string, string>
  option_labels_ru?: Record<string, string>
}

export interface PlaybookInfo {
  id: string
  module_code: string
  title: string
  title_ru: string
  subtitle: string
  subtitle_ru: string
  category: string
  supported_countries: string[]
  default_country: string
  default_peers: string[]
  default_horizon: string
  requires_peers: boolean
  max_peers?: number
  parameter_specs?: ParameterSpec[]
  theory_note: string
  theory_note_ru: string
}

export interface PlaybookExecuteRequest {
  country: string
  peers: string[]
  horizon: string
  lang: PlaybookLanguage
  params?: Record<string, PlaybookParamValue>
  persist?: boolean
  cache_mode?: CacheMode
}

export interface PlaybookAuditRequest {
  lang: PlaybookLang
  mode?: PlaybookAuditMode
}

export interface SovereignCountryMeta {
  code: SovereignCountryCode
  nameEn: string
  nameRu: string
}

export interface SovereignCountryGroup {
  id: string
  labelEn: string
  labelRu: string
  countries: readonly SovereignCountryMeta[]
}

export const DEFAULT_SOVEREIGNS = [
  'CZ',
  'PL',
  'HU',
  'SK',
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
  'UK',
  'SE',
  'DK',
  'NO',
  'CH',
  'US',
  'JP',
  'CN',
  'CA',
  'AU',
] as const

export type SovereignCountryCode = (typeof DEFAULT_SOVEREIGNS)[number]
export type PeerComparatorCode = SovereignCountryCode

export const SOVEREIGN_COUNTRY_GROUPS: readonly SovereignCountryGroup[] = [
  {
    id: 'cee',
    labelEn: 'CEE',
    labelRu: 'Центральная Европа (CEE)',
    countries: [
      { code: 'CZ', nameEn: 'Czechia', nameRu: 'Чехия' },
      { code: 'PL', nameEn: 'Poland', nameRu: 'Польша' },
      { code: 'HU', nameEn: 'Hungary', nameRu: 'Венгрия' },
      { code: 'SK', nameEn: 'Slovakia', nameRu: 'Словакия' },
    ],
  },
  {
    id: 'euro-area',
    labelEn: 'Euro Area',
    labelRu: 'Еврозона',
    countries: [
      { code: 'EA', nameEn: 'Euro Area', nameRu: 'Еврозона' },
      { code: 'DE', nameEn: 'Germany', nameRu: 'Германия' },
      { code: 'FR', nameEn: 'France', nameRu: 'Франция' },
      { code: 'IT', nameEn: 'Italy', nameRu: 'Италия' },
      { code: 'ES', nameEn: 'Spain', nameRu: 'Испания' },
      { code: 'NL', nameEn: 'Netherlands', nameRu: 'Нидерланды' },
      { code: 'AT', nameEn: 'Austria', nameRu: 'Австрия' },
      { code: 'BE', nameEn: 'Belgium', nameRu: 'Бельгия' },
      { code: 'FI', nameEn: 'Finland', nameRu: 'Финляндия' },
      { code: 'IE', nameEn: 'Ireland', nameRu: 'Ирландия' },
      { code: 'PT', nameEn: 'Portugal', nameRu: 'Португалия' },
      { code: 'GR', nameEn: 'Greece', nameRu: 'Греция' },
    ],
  },
  {
    id: 'europe-non-ea',
    labelEn: 'Europe (Non-EA)',
    labelRu: 'Европа (вне Еврозоны)',
    countries: [
      { code: 'UK', nameEn: 'United Kingdom', nameRu: 'Великобритания' },
      { code: 'SE', nameEn: 'Sweden', nameRu: 'Швеция' },
      { code: 'DK', nameEn: 'Denmark', nameRu: 'Дания' },
      { code: 'NO', nameEn: 'Norway', nameRu: 'Норвегия' },
      { code: 'CH', nameEn: 'Switzerland', nameRu: 'Швейцария' },
    ],
  },
  {
    id: 'global',
    labelEn: 'Global Benchmarks',
    labelRu: 'Глобальные бенчмарки',
    countries: [
      { code: 'US', nameEn: 'United States', nameRu: 'США' },
      { code: 'JP', nameEn: 'Japan', nameRu: 'Япония' },
      { code: 'CN', nameEn: 'China', nameRu: 'Китай' },
      { code: 'CA', nameEn: 'Canada', nameRu: 'Канада' },
      { code: 'AU', nameEn: 'Australia', nameRu: 'Австралия' },
    ],
  },
]

export const SOVEREIGN_COUNTRIES: readonly SovereignCountryMeta[] =
  SOVEREIGN_COUNTRY_GROUPS.flatMap((g) => g.countries)

const SOVEREIGN_CODE_SET = new Set<string>(DEFAULT_SOVEREIGNS)

export function isSovereignCountryCode(value: string): value is SovereignCountryCode {
  return SOVEREIGN_CODE_SET.has(value)
}

const DEFAULT_SOVEREIGN_LIST: string[] = [...DEFAULT_SOVEREIGNS]

export const FALLBACK_PLAYBOOKS: PlaybookInfo[] = [
  {
    id: 'm0_regime_matrix',
    module_code: 'MATRIX',
    title: 'Cross-Country Z-Score Regime Matrix',
    title_ru: 'Межстрановая матрица макрорежимов (Z-Score)',
    subtitle: '10Y rolling robust MAD Z-score scorecard & 5-sovereign small-multiple comparison',
    subtitle_ru: 'Робастная Z-матрица режимов (10 лет, MAD) и фасетное сравнение 5 экономик',
    category: 'Regime Overview',
    supported_countries: DEFAULT_SOVEREIGN_LIST,
    default_country: 'CZ',
    default_peers: ['PL', 'DE', 'EA', 'US'],
    default_horizon: '15y',
    requires_peers: true,
    max_peers: 6,
    parameter_specs: [],
    theory_note: 'Robust median/MAD standardization across inflation, growth, competitiveness, fiscal, and external balances.',
    theory_note_ru: 'Робастная стандартизация (медиана/MAD) по инфляции, росту, REER-ULC, бюджету и внешнему балансу.',
  },
  {
    id: 'm1_tot_rgdi',
    module_code: 'M1',
    title: 'Command-Basis RGDI & Terms-of-Trade Scissors',
    title_ru: 'Реальный валовой внутренний доход (RGDI) и условия торговли',
    subtitle: 'Real GDP vs import-deflated command RGDI purchasing-power wedge & ToT index',
    subtitle_ru: 'Ножницы реального ВВП и покупательной способности RGDI (дефлятор импорта P_M)',
    category: 'Real Income & Trade',
    supported_countries: DEFAULT_SOVEREIGN_LIST,
    default_country: 'CZ',
    default_peers: ['EA'],
    default_horizon: '15y',
    requires_peers: false,
    max_peers: 1,
    parameter_specs: [],
    theory_note: 'SNA 2008 command-basis RGDI deflates nominal net exports strictly by import price deflator P_M.',
    theory_note_ru: 'По СНС-2008 торговый выигрыш рассчитывается дефлированием чистого экспорта индексом цен импорта P_M.',
  },
  {
    id: 'm2_conflict_inflation',
    module_code: 'M2',
    title: 'Conflict Inflation, Margin Scissors & Price-Shock VAR IRF',
    title_ru: 'Конфликтная инфляция, ножницы маржи и VAR-отклик цен (IRF)',
    subtitle: 'Exact YoY GDP deflator identity (ULC + Unit Profits + Unit Taxes), HICP − PPI spread, and 12-period VAR IRF',
    subtitle_ru: 'Факторная декомпозиция дефлятора ВВП (ULC + прибыль + налоги), спред HICP − PPI и ортогональный IRF VAR(p)',
    category: 'Prices & Margins',
    supported_countries: DEFAULT_SOVEREIGN_LIST,
    default_country: 'CZ',
    default_peers: ['EA'],
    default_horizon: '15y',
    requires_peers: false,
    max_peers: 1,
    parameter_specs: [
      {
        key: 'var_max_lags',
        label: 'Max VAR Lags',
        label_ru: 'Макс. лаги VAR',
        kind: 'number',
        default: 6,
        min_val: 1,
        max_val: 8,
        step: 1,
      },
      {
        key: 'irf_horizon',
        label: 'IRF Horizon',
        label_ru: 'Горизонт IRF',
        kind: 'number',
        default: 12,
        min_val: 6,
        max_val: 24,
        step: 2,
        unit: 'periods',
      },
      {
        key: 'identification',
        label: 'Identification',
        label_ru: 'Идентификация шока',
        kind: 'select',
        default: 'cholesky_ppi_first',
        options: ['cholesky_ppi_first', 'cholesky_hicp_first', 'local_projections'],
        option_labels: {
          cholesky_ppi_first: 'VAR Cholesky (PPI → HICP)',
          cholesky_hicp_first: 'VAR Cholesky (HICP → PPI)',
          local_projections: 'Jordà LP-IRF (NW-HAC)',
        },
        option_labels_ru: {
          cholesky_ppi_first: 'VAR Холецкого (PPI → HICP)',
          cholesky_hicp_first: 'VAR Холецкого (HICP → PPI)',
          local_projections: 'Jordà LP-IRF (NW-HAC)',
        },
      },
    ],
    theory_note: 'Exact national-accounts GDP deflator identity paired with ADF-verified bivariate VAR / Jordà LP-IRF pass-through.',
    theory_note_ru: 'Точное тождество дефлятора ВВП и импульсный отклик стационарной VAR-модели или локальных проекций Жорда.',
  },
  {
    id: 'm3_labor_share',
    module_code: 'M3',
    title: 'Functional Labor Share & Self-Employment Wedge',
    title_ru: 'Функциональная доля труда и поправка на самозанятость (OSVČ)',
    subtitle: 'Adjusted labor share (ALS) vs naive employee compensation share (NWS) at factor cost',
    subtitle_ru: 'Скорректированная доля труда (ALS) против наивной доли оплаты наёмных работников (NWS)',
    category: 'Labor & Distribution',
    supported_countries: DEFAULT_SOVEREIGN_LIST,
    default_country: 'CZ',
    default_peers: ['EA'],
    default_horizon: '15y',
    requires_peers: false,
    max_peers: 1,
    parameter_specs: [],
    theory_note: 'Scales employee compensation over factor-cost GVA by total employment / employees (EMP_DC / SAL_DC).',
    theory_note_ru: 'Масштабирует оплату труда в ВДС по факторной стоимости отношением всех занятых к наёмным работникам.',
  },
  {
    id: 'm4_godley_snowball',
    module_code: 'M4',
    title: 'Wynn Godley Sectoral Balances & Debt Snowball',
    title_ru: 'Секторальные балансы Годли и долговой снежный ком (r − g)',
    subtitle: '3-sector net lending identity (Gov + Private + RoW ≡ 0) & (i_eff − g) debt dynamics',
    subtitle_ru: 'Тождество чистых кредитов трёх секторов и декомпозиция прироста госдолга (r − g)',
    category: 'Fiscal & Sectoral',
    supported_countries: DEFAULT_SOVEREIGN_LIST,
    default_country: 'CZ',
    default_peers: ['EA'],
    default_horizon: '15y',
    requires_peers: false,
    max_peers: 1,
    parameter_specs: [],
    theory_note: 'Wynn Godley stock-flow accounting identity paired with sovereign primary balance, snowball, and SFA.',
    theory_note_ru: 'Секторальный баланс Годли в % ВВП и разложение ΔDebt на первичный баланс, эффект (r−g) и SFA.',
  },
  {
    id: 'm5_credit_housing',
    module_code: 'M5',
    title: 'Biggs Credit Impulse & Minsky Housing Valuation',
    title_ru: 'Кредитный импульс Биггса и оценка рынка жилья (Мински)',
    subtitle: 'Private credit flow acceleration (% GDP), HPI vs wage/rent & Engle-Granger cointegration Z',
    subtitle_ru: 'Ускорение кредитного потока (% ВВП), PTI/PTR и остаток коинтеграции Энгла–Грейнджера',
    category: 'Financial Cycle',
    supported_countries: DEFAULT_SOVEREIGN_LIST,
    default_country: 'CZ',
    default_peers: ['EA'],
    default_horizon: '15y',
    requires_peers: false,
    max_peers: 1,
    parameter_specs: [
      {
        key: 'valuation_base',
        label: 'PTI / PTR Anchor',
        label_ru: 'База PTI / PTR',
        kind: 'select',
        default: 'ref_2015',
        options: ['ref_2015', 'long_run_mean', 'window_start'],
        option_labels: {
          ref_2015: '2015 = 100 (Post-GFC Benchmark)',
          long_run_mean: 'Sample Mean = 100 (OECD Standard)',
          window_start: 'Window Start (t₀ = 100)',
        },
        option_labels_ru: {
          ref_2015: '2015 = 100 (Докризисная норма ЕС)',
          long_run_mean: 'Среднее за выборку = 100 (ОЭСР)',
          window_start: 'Начало окна (t₀ = 100)',
        },
      },
    ],
    theory_note: 'Second difference of private non-financial credit stock over GDP plus ln(HPI) ~ ln(Wage) cointegration.',
    theory_note_ru: 'Вторая разность кредита частному нефинансовому сектору к ВВП и коинтеграция цен на жильё с доходами.',
  },
  {
    id: 'm6_yield_taylor',
    module_code: 'M6',
    title: 'Yield Curve Slope & Hamilton-Gap Taylor Rule',
    title_ru: 'Кривая доходности (10Y−3M) и правило Тейлора (фильтр Гамильтона)',
    subtitle: '10Y−3M sovereign term spread inversion & short rate vs Hamilton output-gap Taylor benchmark',
    subtitle_ru: 'Наклон кривой 10Y−3M и ставка денежного рынка против правила Тейлора с разрывом выпуска',
    category: 'Monetary Stance',
    supported_countries: DEFAULT_SOVEREIGN_LIST,
    default_country: 'CZ',
    default_peers: ['EA'],
    default_horizon: '15y',
    requires_peers: false,
    max_peers: 1,
    parameter_specs: [
      {
        key: 'r_star',
        label: 'Neutral r*',
        label_ru: 'Нейтральная r*',
        kind: 'number',
        default: 1.0,
        min_val: -1.0,
        max_val: 4.0,
        step: 0.25,
        unit: '%',
      },
      {
        key: 'pi_star',
        label: 'Target π*',
        label_ru: 'Цель π*',
        kind: 'number',
        default: 2.0,
        min_val: 1.0,
        max_val: 5.0,
        step: 0.25,
        unit: '%',
      },
      {
        key: 'phi_pi',
        label: 'π Gap Weight φ_π',
        label_ru: 'Вес инфляции φ_π',
        kind: 'number',
        default: 0.5,
        min_val: 0.0,
        max_val: 2.0,
        step: 0.1,
      },
      {
        key: 'phi_y',
        label: 'Output Gap Weight φ_y',
        label_ru: 'Вес разрыва ВВП φ_y',
        kind: 'number',
        default: 0.5,
        min_val: 0.0,
        max_val: 2.0,
        step: 0.1,
      },
      {
        key: 'rho_smooth',
        label: 'Smoothing ρ',
        label_ru: 'Сглаживание ρ',
        kind: 'number',
        default: 0.0,
        min_val: 0.0,
        max_val: 0.9,
        step: 0.05,
      },
    ],
    theory_note: 'Hamilton (2018) h=8, p=4 regression output gap avoids HP-filter endpoint distortion in Taylor stance.',
    theory_note_ru: 'Фильтр Гамильтона (h=8, p=4) устраняет краевое смещение HP-фильтра в оценке правила Тейлора.',
  },
  {
    id: 'm7_cycle_markov',
    module_code: 'M7',
    title: 'Cycle Activity Index & Markov Regime Switching',
    title_ru: 'Индекс деловой активности (CAI) и режимы Маркова',
    subtitle: 'Composite high-frequency Z-score (IP, retail, −Δunemployment) & 2-regime contraction probability',
    subtitle_ru: 'Сводный высокочастотный индекс цикла и вероятность фазы сжатия (Markov-Switching)',
    category: 'Business Cycle',
    supported_countries: DEFAULT_SOVEREIGN_LIST,
    default_country: 'CZ',
    default_peers: ['EA'],
    default_horizon: '15y',
    requires_peers: false,
    max_peers: 1,
    parameter_specs: [
      {
        key: 'z_window_years',
        label: 'MAD Z-Window',
        label_ru: 'Окно MAD Z',
        kind: 'number',
        default: 5,
        min_val: 3,
        max_val: 10,
        step: 1,
        unit: 'Y',
      },
      {
        key: 'ar_order',
        label: 'Markov AR(p)',
        label_ru: 'Порядок AR(p)',
        kind: 'number',
        default: 1,
        min_val: 0,
        max_val: 2,
        step: 1,
      },
      {
        key: 'switching_variance',
        label: 'Switching Variance',
        label_ru: 'Смена дисперсии σ²',
        kind: 'boolean',
        default: false,
      },
    ],
    theory_note: '2-state switching-variance Markov regime filter over standardized real-activity pulse.',
    theory_note_ru: 'Двухрежимная модель Маркова с переключаемой дисперсией по композитному индексу реальной активности.',
  },
  {
    id: 'm8_competitiveness_bop',
    module_code: 'M8',
    title: 'Factory REER-ULC & BoP Primary Income Leak',
    title_ru: 'Конкурентоспособность REER-ULC и утечка доходов в BoP',
    subtitle: 'Unit-labor-cost real effective exchange rate vs peer & FDI dividend outflow vs reinvestment',
    subtitle_ru: 'Реальный эффективный курс по ULC против ориентира и вывод дивидендов ПИИ в счёте первичных доходов',
    category: 'External & Competitiveness',
    supported_countries: DEFAULT_SOVEREIGN_LIST,
    default_country: 'CZ',
    default_peers: ['EA'],
    default_horizon: '15y',
    requires_peers: true,
    max_peers: 4,
    parameter_specs: [],
    theory_note: 'Separates cost-push currency appreciation from foreign-owned profit repatriation vs domestic reinvestment.',
    theory_note_ru: 'Сопоставляет издержки REER-ULC с балансом репатриированных дивидендов и реинвестированной прибыли.',
  },
  {
    id: 'm9_cofog_crowding',
    module_code: 'M9',
    title: 'COFOG 3-Basket Spending Quality & Fiscal Crowding-Out',
    title_ru: 'Три корзины госрасходов COFOG и фискальное вытеснение',
    subtitle: 'Potential (GF04/07/09), Social Stabilizer (GF10) & Overhead/Debt (GF01–03) + Output Gap × Impulse quadrant',
    subtitle_ru: 'Инвестиции в потенциал, социальный амортизатор и накладные/долг (COFOG) + квадрант процикличности',
    category: 'Fiscal Quality',
    supported_countries: DEFAULT_SOVEREIGN_LIST,
    default_country: 'CZ',
    default_peers: ['EA'],
    default_horizon: '15y',
    requires_peers: false,
    max_peers: 1,
    parameter_specs: [],
    theory_note: 'Groups COFOG into Potential (GF04/07/09), Social Stabilizer (GF10), and Sovereign Overhead & Debt (GF01–03) alongside HAC crowding-out.',
    theory_note_ru: 'Делит COFOG на инвестиции в потенциал, социальный амортизатор и накладные расходы с долгом (Эспинг-Андерсен) + HAC-вытеснение.',
  },
  {
    id: 'm10_demographics_solow',
    module_code: 'M10',
    title: 'Demographic Drag & Solow Growth Ceiling',
    title_ru: 'Демографический навес и потолок роста по Солоу',
    subtitle: 'Solow labor + capital + TFP decomposition & long-horizon old-age dependency / R&D trajectory',
    subtitle_ru: 'Декомпозиция роста по Солоу (труд + капитал + СФП) и демографическая нагрузка до 2100 г.',
    category: 'Long-Run Supply',
    supported_countries: DEFAULT_SOVEREIGN_LIST,
    default_country: 'CZ',
    default_peers: ['EA'],
    default_horizon: '15y',
    requires_peers: false,
    max_peers: 1,
    parameter_specs: [
      {
        key: 'alpha_labor',
        label: 'Labor Share α',
        label_ru: 'Доля труда α',
        kind: 'number',
        default: 0.6,
        min_val: 0.4,
        max_val: 0.8,
        step: 0.05,
      },
      {
        key: 'tfp_shock_pp',
        label: 'TFP Scenario Δ',
        label_ru: 'Сценарий СФП Δ',
        kind: 'number',
        default: 0.0,
        min_val: -1.0,
        max_val: 2.0,
        step: 0.25,
        unit: 'pp',
      },
      {
        key: 'projection_years',
        label: 'Projection',
        label_ru: 'Горизонт прогноза',
        kind: 'number',
        default: 15,
        min_val: 10,
        max_val: 30,
        step: 5,
        unit: 'Y',
      },
    ],
    theory_note: 'Combines Solow physical factor accounting with demographic dependency projections and R&D density.',
    theory_note_ru: 'Объединяет производственную декомпозицию Солоу с демографическим прогнозом и плотностью НИОКР.',
  },
  {
    id: 'm11_hidden_labor_slack',
    module_code: 'M11',
    title: 'Hidden Labor Cooling, Beveridge Curve & Extended Slack',
    title_ru: 'Скрытое охлаждение труда, кривая Бевериджа и расширенный резерв',
    subtitle: 'Hours worked vs. headcount labor hoarding, Beveridge curve (vacancies × unemployment) & extended slack',
    subtitle_ru: 'Часы против численности занятых (labor hoarding), кривая Бевериджа и расширенный резерв труда',
    category: 'Labor & Distribution',
    supported_countries: DEFAULT_SOVEREIGN_LIST,
    default_country: 'DE',
    default_peers: ['EA'],
    default_horizon: '15y',
    requires_peers: false,
    max_peers: 3,
    parameter_specs: [],
    theory_note: 'Lead-tracks labor demand via hours vs. headcount hoarding scissors, Beveridge curve shifts, and extended slack.',
    theory_note_ru: 'Опережающая диагностика ЦБ: ножницы часов и штата (Kurzarbeit), кривая Бевериджа и скрытый резерв труда.',
  },
  {
    id: 'm12_tax_scale_tfp',
    module_code: 'M12',
    title: 'Tax Wedge Arbitrage, Firm-Size Cliffs & Corporate EATR',
    title_ru: 'Налоговый клин, арбитраж ИП, размер фирм и ставка на капитал (EATR)',
    subtitle: 'Employee tax wedge vs. self-employment arbitrage, firm-size productivity cliff (0–9 to 250+) & corporate EATR',
    subtitle_ru: 'Налоговый клин против самозанятости (OSVČ), провал выработки микрофирм и эффективная ставка на капитал (EATR)',
    category: 'Structural & Tax',
    supported_countries: DEFAULT_SOVEREIGN_LIST,
    default_country: 'CZ',
    default_peers: ['DE'],
    default_horizon: '15y',
    requires_peers: false,
    max_peers: 4,
    parameter_specs: [],
    theory_note: 'Bridges payroll tax wedges & B2B arbitrage, small-firm productivity cliffs (sbs_sc_ovw), and corporate capital EATR.',
    theory_note_ru: 'Связывает налоговый клин и B2B-арбитраж ИП, ловушку выработки микрофирм и эффективную ставку на капитал (EATR).',
  },
  {
    id: 'm13_income_inequality',
    module_code: 'M13',
    title: 'Household Income Inequality, Lorenz Curve & Palma Stratification',
    title_ru: 'Расслоение доходов домохозяйств, кривая Лоренца и коэффициент Палмы',
    subtitle: 'Lorenz quantile shift (t₀ vs. t₁), decile/quintile shares, Palma ratio (Top 10% / Bottom 40%) & Gini',
    subtitle_ru: 'Сдвиг кривой Лоренца (t₀ против t₁), доли децилей/квинтилей, Палма (Top 10% / Bottom 40%) и Джини',
    category: 'Labor & Distribution',
    supported_countries: DEFAULT_SOVEREIGN_LIST,
    default_country: 'CZ',
    default_peers: ['EA'],
    default_horizon: '15y',
    requires_peers: false,
    max_peers: 4,
    parameter_specs: [
      {
        key: 'pop_threshold_pct',
        label: 'Bottom Population X%',
        label_ru: 'Нижние X% населения',
        kind: 'number',
        default: 40,
        min_val: 10,
        max_val: 90,
        step: 5,
        unit: '%',
      },
      {
        key: 'income_target_pct',
        label: 'Target Income Share Y%',
        label_ru: 'Целевая доля дохода Y%',
        kind: 'number',
        default: 50,
        min_val: 10,
        max_val: 90,
        step: 5,
        unit: '%',
      },
      {
        key: 'baseline_mode',
        label: 'Baseline Year (t₀)',
        label_ru: 'Базовый год (t₀)',
        kind: 'select',
        default: 'window_start',
        options: ['window_start', 'earliest', 'pre_covid_2019'],
        option_labels: {
          window_start: 'Window Start (t₀)',
          earliest: 'Earliest Available',
          pre_covid_2019: 'Pre-COVID (2019)',
        },
        option_labels_ru: {
          window_start: 'Начало окна (t₀)',
          earliest: 'Ранний доступный год',
          pre_covid_2019: 'Доковидный (2019)',
        },
      },
    ],
    theory_note:
      'Evaluates empirical Lorenz curves (Eurostat EU-SILC equivalised disposable income deciles/P100; World Bank WDI/PIP household income or consumption quantiles), forward L(X) and inverse L⁻¹(Y) quantile queries, Palma ratio (Top 10% / Bottom 40% exploiting Middle 50% stability), S80/S20, and Gini.',
    theory_note_ru:
      'Строит эмпирические кривые Лоренца (децили и P100 эквивалентного располагаемого дохода Eurostat EU-SILC; квантили World Bank WDI/PIP), прямые L(X) и обратные L⁻¹(Y) квантильные запросы, коэффициент Палмы (Top 10% / Bottom 40% при устойчивой середине P40–P90), S80/S20 и Джини.',
  },
  {
    id: 'm14_household_debt_fragility',
    module_code: 'M14',
    title: 'Household Debt, Liquidity Buffers & Hand-to-Mouth Fragility',
    title_ru: 'Задолженность населения, ликвидность и хрупкость «богатых от зарплаты до зарплаты»',
    subtitle:
      'Debt-to-assets leverage by wealth decile (DWA/DFA), OECD Wealthy Hand-to-Mouth bound, liquid-to-debt cushion & EU-SILC repayment stress',
    subtitle_ru:
      'Долговое плечо по децилям богатства (DWA/DFA), оценка Wealthy Hand-to-Mouth (OECD), покрытие долга кэшем и долговой стресс EU-SILC',
    category: 'Labor & Distribution',
    supported_countries: DEFAULT_SOVEREIGN_LIST,
    default_country: 'CZ',
    default_peers: ['DE'],
    default_horizon: '15y',
    requires_peers: false,
    max_peers: 4,
    parameter_specs: [
      {
        key: 'buffer_months',
        label: 'Liquid Buffer Threshold',
        label_ru: 'Порог ликвидного буфера',
        kind: 'select',
        default: '3',
        options: ['3', '6'],
        option_labels: {
          '3': '3 months (PL_25)',
          '6': '6 months (PL_50)',
        },
        option_labels_ru: {
          '3': '3 мес. черты бедности (PL_25)',
          '6': '6 мес. черты бедности (PL_50)',
        },
      },
      {
        key: 'income_group',
        label: 'EU-SILC Income Group',
        label_ru: 'Группа дохода EU-SILC',
        kind: 'select',
        default: 'both',
        options: ['both', 'A_60', 'B_60'],
        option_labels: {
          both: 'Both (Non-poor & Poor)',
          A_60: 'Above 60% Median (A_60)',
          B_60: 'Below 60% Median (B_60)',
        },
        option_labels_ru: {
          both: 'Обе (>60% и <60% медианы)',
          A_60: 'Выше 60% медианы (A_60)',
          B_60: 'Ниже 60% медианы (B_60)',
        },
      },
      {
        key: 'baseline_mode',
        label: 'Baseline Period t₀ (DWA)',
        label_ru: 'Базовый период t₀ (DWA)',
        kind: 'select',
        default: 'window_start',
        options: ['window_start', 'pre_covid_2019', 'earliest'],
        option_labels: {
          window_start: 'Window Start (t₀)',
          pre_covid_2019: 'Pre-COVID (2019)',
          earliest: 'Earliest Available',
        },
        option_labels_ru: {
          window_start: 'Начало окна (t₀)',
          pre_covid_2019: 'Доковидный (2019)',
          earliest: 'Ранний доступный период',
        },
      },
    ],
    theory_note:
      'Combines ECB DWA (EA/HU/SK deciles), Fed DFA (US wealth tiers), OECD WDD/HFCS liquid- vs. net-wealth poverty (lower bound on Wealthy Hand-to-Mouth), Eurostat EU-SILC debt burden & arrears, and quarterly nasq_10_f_bs household Deposits/Loans (F2/F4, S14_S15).',
    theory_note_ru:
      'Объединяет ECB DWA (децили еврозоны/HU/SK), Fed DFA (группы богатства США), OECD WDD/HFCS (нижняя граница Wealthy Hand-to-Mouth), EU-SILC (нагрузка выплат и просрочки) и квартальный nasq_10_f_bs (депозиты/кредиты, F2/F4, S14_S15).',
  },
]

const FALLBACK_BY_ID = new Map<string, PlaybookInfo>(
  FALLBACK_PLAYBOOKS.map((pb) => [pb.id, pb]),
)

export function enrichPlaybookWithFallbacks(pb: PlaybookInfo): PlaybookInfo {
  const fb = FALLBACK_BY_ID.get(pb.id)
  if (!fb) return pb
  return {
    ...fb,
    ...pb,
    max_peers: typeof pb.max_peers === 'number' ? pb.max_peers : fb.max_peers,
    parameter_specs:
      Array.isArray(pb.parameter_specs) && pb.parameter_specs.length > 0
        ? pb.parameter_specs
        : fb.parameter_specs,
  }
}

export async function listPlaybooks(signal?: AbortSignal): Promise<PlaybookInfo[]> {
  const res = await fetch(apiUrl('/api/playbooks'), {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  })
  if (!res.ok) {
    throw new Error(await extractErrorMessage(res, `Failed to list playbooks (HTTP ${res.status})`))
  }
  const data = (await res.json()) as PlaybookInfo[]
  return Array.isArray(data) && data.length > 0
    ? data.map(enrichPlaybookWithFallbacks)
    : FALLBACK_PLAYBOOKS
}

export function getLastPlaybookCacheHeader(): string | null {
  return getLastCacheHeader()
}

export async function executePlaybook(
  playbookId: string,
  payload: PlaybookExecuteRequest,
  signal?: AbortSignal,
): Promise<ReportDetail> {
  const effectiveCacheMode = resolveCacheMode(payload.cache_mode)
  const hasParams = Boolean(payload.params && Object.keys(payload.params).length > 0)
  const res = await fetch(apiUrl(`/api/playbooks/${encodeURIComponent(playbookId)}/execute`), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...getCacheHeaders(effectiveCacheMode),
    },
    body: JSON.stringify({
      country: payload.country,
      peers: payload.peers,
      horizon: payload.horizon,
      lang: payload.lang,
      ...(hasParams ? { params: payload.params } : {}),
      persist: payload.persist ?? true,
      cache_mode: effectiveCacheMode,
    }),
    signal,
  })
  const cacheHdr = recordCacheHeader(res)
  if (!res.ok) {
    throw new Error(
      await extractErrorMessage(res, `Failed to execute playbook ${playbookId} (HTTP ${res.status})`),
    )
  }
  const detail = (await res.json()) as ReportDetail
  return attachPayloadCacheHeader(detail, cacheHdr)
}

export async function auditPlaybookReport(
  reportId: string,
  lang: PlaybookLang = 'ru',
  mode: 'deterministic' | 'editorial' = 'deterministic',
  signal?: AbortSignal,
): Promise<ReportDetail> {
  const res = await fetch(apiUrl(`/api/reports/${encodeURIComponent(reportId)}/audit`), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ lang, mode }),
    signal,
  })
  if (!res.ok) {
    throw new Error(
      await extractErrorMessage(
        res,
        `Failed to run peer-review econometric audit (HTTP ${res.status})`,
      ),
    )
  }
  return (await res.json()) as ReportDetail
}
