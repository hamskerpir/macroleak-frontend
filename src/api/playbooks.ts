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
  fallback: PlaybookHorizonCode = '10y',
): PlaybookHorizonCode {
  const raw = (playbook?.default_horizon ?? '').trim().toLowerCase()
  return isPlaybookHorizonCode(raw) ? raw : fallback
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
  theory_note: string
  theory_note_ru: string
}

export interface PlaybookExecuteRequest {
  country: string
  peers: string[]
  horizon: string
  lang: PlaybookLanguage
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
    labelEn: 'Global',
    labelRu: 'Глобальные',
    countries: [
      { code: 'US', nameEn: 'United States', nameRu: 'США' },
      { code: 'JP', nameEn: 'Japan', nameRu: 'Япония' },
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
    default_horizon: '10y',
    requires_peers: true,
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
    default_horizon: '10y',
    requires_peers: false,
    theory_note: 'SNA 2008 command-basis RGDI deflates nominal net exports strictly by import price deflator P_M.',
    theory_note_ru: 'По СНС-2008 торговый выигрыш рассчитывается дефлированием чистого экспорта индексом цен импорта P_M.',
  },
  {
    id: 'm2_conflict_inflation',
    module_code: 'M2',
    title: 'Conflict Inflation & VAR Pass-Through IRF',
    title_ru: 'Конфликтная инфляция и импульсный отклик VAR (PPI → HICP)',
    subtitle: 'GDP deflator decomposition (ULC + unit profits + taxes), HICP−PPI scissors & 12-step VAR IRF',
    subtitle_ru: 'Декомпозиция дефлятора ВВП (ULC, прибыль, налоги), ножницы HICP−PPI и VAR IRF',
    category: 'Prices & Margins',
    supported_countries: DEFAULT_SOVEREIGN_LIST,
    default_country: 'CZ',
    default_peers: ['EA'],
    default_horizon: '10y',
    requires_peers: false,
    theory_note: 'Exact national-accounts GDP deflator identity paired with ADF-verified bivariate VAR orthogonalized IRF.',
    theory_note_ru: 'Точное тождество дефлятора ВВП и ортогонализованный импульсный отклик стационарной VAR-модели.',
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
    default_horizon: '10y',
    requires_peers: false,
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
    default_horizon: '10y',
    requires_peers: false,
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
    default_horizon: '10y',
    requires_peers: false,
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
    default_horizon: '10y',
    requires_peers: false,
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
    default_horizon: '10y',
    requires_peers: false,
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
    default_horizon: '10y',
    requires_peers: true,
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
    default_horizon: '10y',
    requires_peers: false,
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
    default_horizon: '10y',
    requires_peers: false,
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
    default_horizon: '10y',
    requires_peers: false,
    theory_note: 'Bridges payroll tax wedges & B2B arbitrage, small-firm productivity cliffs (sbs_sc_ovw), and corporate capital EATR.',
    theory_note_ru: 'Связывает налоговый клин и B2B-арбитраж ИП, ловушку выработки микрофирм и эффективную ставку на капитал (EATR).',
  },
]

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
  return Array.isArray(data) && data.length > 0 ? data : FALLBACK_PLAYBOOKS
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
