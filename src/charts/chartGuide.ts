import type {
  ChartPayload,
  ChartSeries,
  DatasetInfo,
  SeriesDiagnosticSummary,
  TransformType,
} from '@/api/reports'
import { buildHowToReadLines, type HowToReadLine } from '@/charts/howToRead'

export type ChartGuideLang = 'en' | 'ru'

interface LocalizedText {
  en: string
  ru: string
}

interface DatasetPrimerRule {
  id: string
  match: RegExp
  name: LocalizedText
  what: LocalizedText
  cadence: LocalizedText
  limitation: LocalizedText
}

interface ModuleGuideRule {
  modNum: number
  combine: LocalizedText
  beginnerTip: LocalizedText
}

interface GlossaryRule {
  id: string
  term: string
  match: RegExp
  def: LocalizedText
}

export interface ChartSeriesBreakdownItem {
  key: string
  name: string
  typeLabel: string
  axisLabel: string
  roleLabel: string
  isPrimary: boolean
  formula?: string | null
  explain?: string | null
}

export interface ChartSiblingLink {
  index: number
  figLabel: string
  title: string
  samePanelGroup: boolean
}

export interface MatchedDatasetCard {
  key: string
  title: string
  code: string
  source: string
  sourceUrl: string | null
  frequency: string | null
  coverage: string | null
  rowCount: number | null
  unit: string | null
  origin: string | null
  argsSummary: Array<{ key: string; value: string }>
}

export interface MatchedPrimer {
  id: string
  name: string
  what: string
  cadence: string
  limitation: string
}

export interface MatchedGlossaryItem {
  id: string
  term: string
  def: string
}

export interface ChartGuideData {
  howToRead: HowToReadLine[]
  primers: MatchedPrimer[]
  datasets: MatchedDatasetCard[]
  transformLabel: string
  transformDesc: string
  periodSpan: string | null
  periodCount: number
  seriesGroups: {
    primaryLeft: ChartSeriesBreakdownItem[]
    primaryRight: ChartSeriesBreakdownItem[]
    overlaysAndBands: ChartSeriesBreakdownItem[]
  }
  moduleCombine: string | null
  moduleBeginnerTip: string | null
  siblings: ChartSiblingLink[]
  watchOuts: string[]
  glossary: MatchedGlossaryItem[]
}

interface SeriesExplainerRule {
  match: RegExp
  context?: RegExp
  formula?: LocalizedText
  explain: LocalizedText
}

const SERIES_EXPLAINERS: SeriesExplainerRule[] = [
  // M14 — OECD WDD / HFCS Indebtedness & Tail Risk
  {
    match: /%\s*indebted|%\s*с\s*долгом/i,
    formula: {
      en: 'SH_D = (HHs with debt > 0 / All HHs) × 100%',
      ru: 'SH_D = (Семьи с долгом > 0 / Все семьи) × 100%',
    },
    explain: {
      en: 'Share of all households holding any mortgage, consumer loan, or other debt.',
      ru: 'Доля всех домохозяйств страны, у которых вообще есть какой-либо кредит или ипотека.',
    },
  },
  {
    match: /dta\s*>\s*75/i,
    formula: {
      en: 'DTA = (Total Debt / Total Assets) × 100% > 75%',
      ru: 'DTA = (Весь долг / Все активы) × 100% > 75%',
    },
    explain: {
      en: 'Share of indebted HHs whose total debt exceeds 75% of all assets (real estate + financial). High leverage leaves little equity cushion if prices fall.',
      ru: 'Доля среди должников, у которых долг превышает 75% всех активов (жильё + финансы). Малая подушка капитала при падении цен.',
    },
  },
  {
    match: /dti\s*>\s*3/i,
    formula: {
      en: 'DTI = Total Debt / Annual Disposable Income > 3',
      ru: 'DTI = Весь долг / Годовой располаг. доход > 3',
    },
    explain: {
      en: 'Share of indebted HHs owing more than 3× their annual income after taxes. Measures repayment stretch relative to cash flow.',
      ru: 'Доля среди должников, чей накопленный долг выше 3 годовых чистых доходов. Показывает нагрузку на текущий денежный поток.',
    },
  },
  // M14 — Wealthy HtM decomposition
  {
    match: /sh_nw_b|asset-?poor|бедные\s+по\s+активам/i,
    formula: {
      en: 'SH_NW_B = P(Net Worth < T)',
      ru: 'SH_NW_B = P(Чистое богатство < T)',
    },
    explain: {
      en: 'Share of population whose total net worth (assets minus debt) falls below the 3- or 6-month poverty-line buffer T.',
      ru: 'Доля населения, у которой даже чистое богатство (активы минус долги) меньше порога T (3 или 6 мес. черты бедности).',
    },
  },
  {
    match: /wealthy\s+htm|мин\.\s*граница\s+wealthy/i,
    formula: {
      en: 'Lower bound = max(0, SH_LFA_B − SH_NW_B)',
      ru: 'Нижн. граница = max(0, SH_LFA_B − SH_NW_B)',
    },
    explain: {
      en: 'Rigorous minimum share of households that are asset-rich (net worth ≥ T) yet liquid-cash poor (deposits/cash < T). Total bar height = SH_LFA_B.',
      ru: 'Строгая нижняя граница доли семей с активами ≥ T, но без ликвидного кэша (< T). Вся высота столбца равна SH_LFA_B.',
    },
  },
  // M14 — Liquid coverage (contextualized by panel_group)
  {
    match: /bottom\s*50%|50[–-]90%|middle\s*40%|средние\s*40%|90[–-]99%|top\s*10%|топ\s*10%|top\s*1%/i,
    context: /m14_liquid_coverage|liquid\s+coverage|покрыти[ея]\s+долга/i,
    formula: {
      en: 'Coverage = (Deposits + MMF) / Total Debt × 100%',
      ru: 'Покрытие = (Депозиты + MMF) / Весь долг × 100%',
    },
    explain: {
      en: 'Liquid cash available per 100 units of debt within this wealth tier. Below 100% means cash cannot pay off debt without selling assets or relying on income.',
      ru: 'Сколько ликвидного кэша приходится на 100 ед. долга в этой группе богатства. Ниже 100% — долг не закрыть без дохода или продажи активов.',
    },
  },
  // M14 — Consumer credit share (US DFA)
  {
    match: /bottom\s*50%|50[–-]90%|top\s*1%/i,
    context: /m14_debt_stress|consumer\s+credit|потребкредит/i,
    formula: {
      en: 'Share = Consumer Credit / Total Liabilities × 100%',
      ru: 'Доля = Потребкредиты / Все обязательства × 100%',
    },
    explain: {
      en: 'Share of high-interest unsecured debt (cards, auto, student loans) in total debt for this wealth group.',
      ru: 'Доля дорогого необеспеченного долга (карты, авто, потребзаймы) во всех обязательствах группы.',
    },
  },
  // M14 — Fed DFA leverage
  {
    match: /bottom\s*50%|50[–-]90%|90[–-]99%|top\s*1%/i,
    context: /m14_debt_leverage|debt-to-assets|долг.*актив|\bdfa\b/i,
    formula: {
      en: 'DTA = (Total Liabilities / Total Assets) × 100%',
      ru: 'DTA = (Все обязательства / Все активы) × 100%',
    },
    explain: {
      en: 'Leverage ratio inside this net-worth tier. Values near/above 100% indicate minimal or negative net equity buffer.',
      ru: 'Долговое плечо в этой группе богатства. Около/выше 100% означает отсутствие или отрицательный собственный капитал.',
    },
  },
  // M14 — EU-SILC debt burden & unexpected expenses
  {
    match: /heavy\s+debt|тяж\.\s*долг/i,
    formula: {
      en: 'ilc_mded05 (HVY): HHs reporting heavy burden / Indebted HHs',
      ru: 'ilc_mded05 (HVY): Тяжёлая нагрузка / Все заёмщики',
    },
    explain: {
      en: 'Conditional on households THAT HAVE debt (excluding debt-free HHs). A_60 = above 60% median income; B_60 = below 60%.',
      ru: 'Считается ТОЛЬКО среди семей с кредитами (без тех, у кого долга нет). A_60 — выше 60% медианы, B_60 — ниже 60%.',
    },
  },
  {
    match: /unexpected\s+exp|нет\s+резерва/i,
    formula: {
      en: 'ilc_mdes04: Unable to face unexpected expense / All HHs',
      ru: 'ilc_mdes04: Не могут оплатить внезапный расход / Все семьи',
    },
    explain: {
      en: 'Unconditional across ALL households in the income band (differs in denominator from ilc_mded05!). Tracks raw liquidity fragility.',
      ru: 'Считается от ВСЕХ семей группы (другой знаменатель, чем у ilc_mded05!). Отражает отсутствие базового денежного резерва.',
    },
  },
  // M14 — EU-SILC arrears
  {
    match: /any\s+arrears|любые\s+просрочки/i,
    formula: {
      en: 'ilc_mdes05: HHs with any payment arrears / All HHs',
      ru: 'ilc_mdes05: Просрочка по любым платежам / Все семьи',
    },
    explain: {
      en: 'Missed payments over the last 12 months across mortgage/rent, utility bills, or hire-purchase/consumer loans.',
      ru: 'Случаи просрочек за последние 12 мес. по ипотеке/аренде, ЖКХ или кредитам/рассрочке.',
    },
  },
  {
    match: /mortgage\/rent|ипотека\/аренда/i,
    formula: {
      en: 'ilc_mdes06: Housing payment arrears / All HHs',
      ru: 'ilc_mdes06: Просрочки по жилью / Все семьи',
    },
    explain: {
      en: 'Direct delinquency signal on mortgage installments or rent payments.',
      ru: 'Прямой сигнал проблем с оплатой ипотеки или аренды жилья.',
    },
  },
  {
    match: /loans\/hire-?pur|потребкредиты/i,
    formula: {
      en: 'ilc_mdes08: Consumer-loan arrears / All HHs',
      ru: 'ilc_mdes08: Просрочки по потребкредитам / Все семьи',
    },
    explain: {
      en: 'Missed payments on installment purchases, credit cards, or personal loans.',
      ru: 'Просрочки по кредитам наличными, рассрочкам и потребительским займам.',
    },
  },
  // M14 — Fed DFA asset mix
  {
    match: /real\s+estate\s*\(illiquid\)|недвижимость\s*\(неликв/i,
    formula: {
      en: 'Share = Real Estate / Total Assets × 100%',
      ru: 'Доля = Недвижимость / Все активы × 100%',
    },
    explain: {
      en: 'Illiquid housing wealth: builds net worth on paper, but cannot quickly pay bills during a job loss or rate jump.',
      ru: 'Неликвидный капитал: увеличивает богатство на бумаге, но не превращается быстро в кэш при шоке дохода.',
    },
  },
  {
    match: /deposits\s*\+\s*mmf|кэш\s+и\s+mmf/i,
    formula: {
      en: 'Share = (Checkable + Time Deposits + MMF) / Total Assets × 100%',
      ru: 'Доля = (Депозиты + фонды MMF) / Все активы × 100%',
    },
    explain: {
      en: 'Immediately spendable liquid financial buffer inside the asset mix.',
      ru: 'Быстро доступная денежная подушка в структуре активов группы.',
    },
  },
  // M14 — Eurostat nasq_10_f_bs macro liquid coverage fallback
  {
    match: /.+/,
    context: /m14_liquid_coverage.*nasq|f2\s*\/\s*f4|макропокрытие/i,
    formula: {
      en: 'F2 / F4 × 100% (sector S14_S15)',
      ru: 'F2 / F4 × 100% (сектор S14_S15)',
    },
    explain: {
      en: 'Aggregate household deposits (F2) divided by total loans (F4). Masks inequality because Top 10% holds most deposits.',
      ru: 'Все депозиты домохозяйств (F2) делённые на все кредиты (F4). Выглядит оптимистичнее медианы из-за концентрации кэша у Top 10%.',
    },
  },
  // M14 — ECB DWA ADA deciles (t0 vs t1)
  {
    match: /.+/,
    context: /m14_debt_leverage.*dwa|\bada\b/i,
    formula: {
      en: 'ADA = (|F4B| + |F4X|) / Total Assets × 100%',
      ru: 'ADA = (|F4B| + |F4X|) / Все активы × 100%',
    },
    explain: {
      en: 'Total debt (mortgages F4B + non-housing loans F4X) divided by gross assets in each wealth decile D1–D10.',
      ru: 'Весь долг (ипотека F4B + прочие займы F4X) к валовым активам внутри каждого дециля богатства D1–D10.',
    },
  },
  // M13 — Income Inequality
  {
    match: /45°|equality\s+line|линия\s+равенства/i,
    formula: { en: 'L(p) = p', ru: 'L(p) = p' },
    explain: {
      en: 'Theoretical benchmark where every X% of households earns exactly X% of total income (Gini = 0).',
      ru: 'Идеальное равенство: любые X% населения получают ровно X% всех доходов (Джини = 0).',
    },
  },
  {
    match: /top\s*10%|верхние\s*10%/i,
    context: /m13|palma|strata|полярн/i,
    formula: {
      en: 'S10 = Income of D10 / Total Income × 100%',
      ru: 'S10 = Доход дециля D10 / Весь доход × 100%',
    },
    explain: {
      en: 'Share of aggregate disposable income captured by the richest 10% of households.',
      ru: 'Доля всех располагаемых доходов, достающаяся самым богатым 10% семей.',
    },
  },
  {
    match: /bottom\s*40%|нижние\s*40%/i,
    context: /m13|palma|strata|полярн/i,
    formula: {
      en: 'B40 = (D1 + D2 + D3 + D4) / Total Income × 100%',
      ru: 'B40 = (D1 + D2 + D3 + D4) / Весь доход × 100%',
    },
    explain: {
      en: 'Combined income share of the poorest 40%. Ratio Top 10% / Bottom 40% is the Palma ratio.',
      ru: 'Суммарная доля доходов беднейших 40%. Отношение Top 10% / Bottom 40% равно коэффициенту Палмы.',
    },
  },
  {
    match: /top-?1%|топ-?1%|p100/i,
    formula: {
      en: 'P100 = Survey Top 1% share (%)',
      ru: 'P100 = Доля верхнего 1% в опросе (%)',
    },
    explain: {
      en: 'Usually under-estimates ultra-rich capital gains & dividends because surveys top-code or miss top tails.',
      ru: 'В опросах обычно занижает реальные доходы сверхбогатых (недоучёт дивидендов и прироста капитала).',
    },
  },
  {
    match: /disposable\s+gini|располагаемый\s+джини/i,
    formula: {
      en: 'Gini = Area(45° − Lorenz) / Area(45°) × 100',
      ru: 'Gini = Площадь(45° − Лоренц) / Площадь(45°) × 100',
    },
    explain: {
      en: 'Final inequality after taxes, pensions, and social transfers (ilc_di12).',
      ru: 'Итоговое неравенство ПОСЛЕ налогов, пенсий и социальных пособий (ilc_di12).',
    },
  },
  {
    match: /market\s+pre-?pension|рыночный\s+до\s+пенсий|di12b/i,
    formula: { en: 'ilc_di12b (pre-transfer market Gini)', ru: 'ilc_di12b (рыночный Джини до трансфертов)' },
    explain: {
      en: 'Inequality of primary earnings/capital BEFORE state pensions and welfare benefits.',
      ru: 'Неравенство рыночных доходов ДО выплаты госпенсий и социальных пособий.',
    },
  },
  {
    match: /pension\s+compression|сжатие\s+госпенсиями/i,
    formula: { en: 'ΔG_pension = di12b − di12c', ru: 'ΔG_пенс = di12b − di12c' },
    explain: {
      en: 'How many Gini points are shaved off by public pension replacement of retiree income.',
      ru: 'На сколько пунктов Джини снижается благодаря государственным пенсиям.',
    },
  },
  {
    match: /social\s+transfer\s+compression|сжатие\s+соцпособиями/i,
    formula: { en: 'ΔG_social = di12c − di12', ru: 'ΔG_соц = di12c − di12' },
    explain: {
      en: 'How many Gini points are reduced by non-pension welfare & family benefits.',
      ru: 'На сколько пунктов Джини снижается за счёт адресных пособий и соцвыплат.',
    },
  },
  {
    match: /rent_mkt|рыночная\s+аренда/i,
    formula: { en: 'Housing costs > 40% of disposable income', ru: 'Расходы на жильё > 40% располаг. дохода' },
    explain: {
      en: 'Overburden rate among households renting at market prices (excludes owners and subsidized housing).',
      ru: 'Доля рыночных арендаторов, отдающих за жильё и ЖКХ больше 40% чистого дохода.',
    },
  },
  {
    match: /own_l|с\s+ипотекой/i,
    formula: { en: 'Rent/interest/utilities > 40% of income (excl. principal)', ru: 'Проценты и ЖКХ > 40% дохода (без тела ипотеки)' },
    explain: {
      en: 'Overburden rate among mortgaged homeowners. Note: EU-SILC excludes principal amortization!',
      ru: 'Доля перегруженных ипотечников. Важно: EU-SILC НЕ включает погашение основного долга!',
    },
  },
  {
    match: /own_nl|без\s+ипотеки|outright/i,
    formula: { en: 'Utilities/taxes > 40% of disposable income', ru: 'ЖКХ и налоги > 40% располаг. дохода' },
    explain: {
      en: 'Debt-free homeowners — usually lowest housing burden, cushioning older cohorts.',
      ru: 'Собственники без ипотеки — обычно самая низкая нагрузка на бюджет.',
    },
  },
  // Core M1–M12 series helpers
  {
    match: /\brgdi\b/i,
    formula: { en: 'RGDI = Real GDP + ToT trading gain/loss', ru: 'RGDI = Реальный ВВП + выигрыш/потеря от ToT' },
    explain: {
      en: 'Physical output adjusted for changes in export vs. import prices.',
      ru: 'Реальный доход страны с поправкой на изменение экспортных и импортных цен.',
    },
  },
  {
    match: /terms\s+of\s+trade|\btot\b|условия\s+торговли/i,
    formula: { en: 'ToT = (P_export / P_import) × 100', ru: 'ToT = (P_экспорт / P_импорт) × 100' },
    explain: {
      en: 'Units of imports earned per unit of exports (>100 = price tailwind).',
      ru: 'Сколько импорта страна покупает на единицу экспорта (>100 = ценовой бонус).',
    },
  },
  {
    match: /\bannuity[- ]?pti\b|аннуитет.*pti/i,
    formula: { en: 'Annuity-PTI ∝ Price × r / (1 − (1+r)⁻ⁿ) ÷ Income', ru: 'Annuity-PTI ∝ Цена × r / (1 − (1+r)⁻ⁿ) ÷ Доход' },
    explain: {
      en: 'Monthly mortgage payment relative to income — captures BOTH house prices and interest rate shocks.',
      ru: 'Ежемесячный платёж по ипотеке к доходу — учитывает и цены, и рост процентных ставок.',
    },
  },
  {
    match: /\bpti\b|price-to-income/i,
    formula: { en: 'PTI = House Price Index / Nominal Income Index × 100', ru: 'PTI = Индекс цен на жильё / Индекс доходов × 100' },
    explain: {
      en: 'Price affordability relative to household earnings (independent of mortgage rates).',
      ru: 'Отношение цены жилья к доходу (без учёта ипотечной ставки).',
    },
  },
  {
    match: /\bptr\b|price-to-rent/i,
    formula: { en: 'PTR = House Price Index / Rent Index × 100', ru: 'PTR = Индекс цен на жильё / Индекс аренды × 100' },
    explain: {
      en: 'Valuation multiple of buying vs. renting (like a P/E ratio for real estate).',
      ru: 'Оценка дороговизны покупки относительно аренды (аналог мультипликатора P/E для жилья).',
    },
  },
  {
    match: /taylor|тейлор/i,
    formula: { en: 'i* = r* + π + 0.5(π − π*) + 0.5·gap', ru: 'i* = r* + π + 0.5(π − π*) + 0.5·разрыв' },
    explain: {
      en: 'Benchmark policy rate suggested by inflation deviation and output gap.',
      ru: 'Расчётный ориентир ставки ЦБ по отклонению инфляции от цели и разрыву выпуска.',
    },
  },
  {
    match: /\bals\b|adjusted\s+labor/i,
    formula: { en: 'ALS = Compensation / GDP × (Total Emp / Employees)', ru: 'ALS = Оплата труда / ВВП × (Все занятые / Наёмные)' },
    explain: {
      en: 'Labor income share adjusted to impute labor income of self-employed workers.',
      ru: 'Доля труда в ВВП с поправкой на вменённый трудовой доход самозанятых.',
    },
  },
  {
    match: /\bnws\b|payroll\s+wage/i,
    formula: { en: 'NWS = Compensation of Employees / GDP × 100%', ru: 'NWS = Оплата наёмного труда / ВВП × 100%' },
    explain: {
      en: 'Raw payroll share of employees only (excludes self-employed).',
      ru: 'Чистая зарплатная доля только штатных наёмных работников (без самозанятых).',
    },
  },
  {
    match: /snowball|снежн/i,
    formula: { en: 'Snowball ≈ (i_eff − g) / (1 + g) × Debtₜ₋₁', ru: 'Снежн. ком ≈ (i_eff − g) / (1 + g) × Долгₜ₋₁' },
    explain: {
      en: 'Automatic debt-ratio shift caused by gap between debt interest rate i and nominal GDP growth g.',
      ru: 'Автоматический сдвиг долга к ВВП из-за разницы между ставкой i и номинальным ростом ВВП g.',
    },
  },
  {
    match: /\btfp\b|совокупн.*производ/i,
    formula: { en: 'ΔTFP = ΔY − α·ΔK − (1−α)·ΔL', ru: 'ΔTFP = ΔY − α·ΔK − (1−α)·ΔL' },
    explain: {
      en: 'Solow residual: output growth not accounted for by capital or labor input growth.',
      ru: 'Остаток Солоу: часть роста ВВП, не объясняемая ростом капитала или труда (технологии, эффективность).',
    },
  },
  {
    match: /credit\s+impulse|кредитн.*импульс/i,
    formula: { en: 'CI = Δ(ΔCredit) / GDP₄Q × 100%', ru: 'CI = Δ(ΔКредит) / ВВП₄Q × 100%' },
    explain: {
      en: 'Acceleration of new credit flow relative to annual GDP (leads domestic demand by ~2–3 quarters).',
      ru: 'Ускорение потока нового кредита к годовому ВВП (опережает спрос примерно на 2–3 квартала).',
    },
  },
]

function explainSeries(
  seriesName: string,
  chart: ChartPayload,
  ru: boolean,
): { formula: string | null; explain: string | null } {
  const ctx = `${chart.panel_group || ''} ${chart.generated_by_skill || ''} ${chart.title || ''} ${chart.source || ''}`
  for (const rule of SERIES_EXPLAINERS) {
    if (rule.context && !rule.context.test(ctx)) continue
    if (rule.match.test(seriesName)) {
      return {
        formula: rule.formula ? (ru ? rule.formula.ru : rule.formula.en) : null,
        explain: ru ? rule.explain.ru : rule.explain.en,
      }
    }
  }
  return { formula: null, explain: null }
}

const TRANSFORM_INFO: Record<TransformType, { label: LocalizedText; desc: LocalizedText }> = {
  level: {
    label: { en: 'Level', ru: 'Уровень' },
    desc: {
      en: 'Raw reported values in their original units (rates, ratios, % shares, or index levels).',
      ru: 'Исходные значения в родных единицах измерения (ставки, доли в %, коэффициенты или индексы).',
    },
  },
  yoy_pct: {
    label: { en: 'YoY % change', ru: 'Темп г/г (%)' },
    desc: {
      en: 'Percentage change compared with the same period 1 year earlier. Cancels seasonality cleanly.',
      ru: 'Процентное изменение к тому же периоду год назад. Автоматически сглаживает сезонность.',
    },
  },
  pop_diff: {
    label: { en: 'Period diff (Δ)', ru: 'Шаг к пред. периоду (Δ)' },
    desc: {
      en: 'Absolute change versus the previous quarter/month (e.g., percentage points).',
      ru: 'Абсолютное изменение относительно прошлого периода (например, в процентных пунктах).',
    },
  },
  pop_pct: {
    label: { en: 'Period % change', ru: 'Шаг к пред. периоду (%)' },
    desc: {
      en: 'Short-run momentum versus the immediately preceding period. Sensitive to noise and seasonality.',
      ru: 'Краткосрочная динамика к предыдущему периоду. Чувствительна к шуму и сезонности.',
    },
  },
  index_100: {
    label: { en: 'Index (base = 100)', ru: 'Индекс (база = 100)' },
    desc: {
      en: 'Rescaled so the anchor period equals 100. Every +1 unit means +1% cumulative change since base.',
      ru: 'Шкала приведена к 100 в базовом периоде. Каждые +1 п. равны +1% накопленного роста.',
    },
  },
  log_diff: {
    label: { en: 'Log difference', ru: 'Лог-разность' },
    desc: {
      en: 'Continuous growth approximation (ln(xₜ) − ln(xₜ₋₁)). Symmetric for rises and falls.',
      ru: 'Непрерывная оценка темпа роста (ln(xₜ) − ln(xₜ₋₁)). Симметрична для роста и падения.',
    },
  },
  rolling_zscore: {
    label: { en: 'Rolling Z-score (σ)', ru: 'Скользящий Z-score (σ)' },
    desc: {
      en: 'How many standard deviations the value sits above/below its recent rolling average.',
      ru: 'На сколько стандартных отклонений текущее значение выше или ниже скользящего среднего.',
    },
  },
  expanding_zscore: {
    label: { en: 'Expanding Z-score (σ)', ru: 'Накопительный Z-score (σ)' },
    desc: {
      en: 'Standardized deviation relative to the entire history available up to that point in time.',
      ru: 'Отклонение в σ относительно всей накопленной истории на тот момент (без взгляда в будущее).',
    },
  },
  robust_zscore: {
    label: { en: 'Robust MAD Z-score (σ)', ru: 'Робастный MAD Z-score (σ)' },
    desc: {
      en: 'Uses median & MAD instead of mean/SD so crises like COVID do not distort normal ranges.',
      ru: 'Считается от медианы и MAD, чтобы экстремальные шоки (как COVID) не искажали «норму».',
    },
  },
  detrended_cycle: {
    label: { en: 'Detrended cycle', ru: 'Циклическая компонента' },
    desc: {
      en: 'Removes the long-run trend to isolate business-cycle booms (+) and downturns (−).',
      ru: 'Убирает долгосрочный тренд, оставляя только циклические подъёмы (+) и спады (−).',
    },
  },
  ewma_vol: {
    label: { en: 'EWMA volatility', ru: 'Волатильность EWMA' },
    desc: {
      en: 'Exponentially weighted measure of recent swings/turbulence (higher = more unstable).',
      ru: 'Экспоненциально взвешенный размах колебаний (чем выше, тем нестабильнее ряд).',
    },
  },
  drawdown: {
    label: { en: 'Drawdown', ru: 'Просадка от пика' },
    desc: {
      en: 'Distance below the previous historical peak (0 = at all-time high; negative = below peak).',
      ru: 'Отклонение вниз от предыдущего максимума (0 = на пике; минус = глубина спада).',
    },
  },
}

const DATASET_PRIMERS: DatasetPrimerRule[] = [
  {
    id: 'ecb_dwa',
    match: /dwa|distributional\s+wealth\s+accounts|ecb\/dwa/i,
    name: { en: 'ECB Distributional Wealth Accounts (DWA)', ru: 'ECB Distributional Wealth Accounts (DWA)' },
    what: {
      en: 'Quarterly household balance sheets broken down by wealth deciles (D1–D10) and tiers (Bottom 50%, Middle 40%, Top 10%), reconciling micro surveys (HFCS) with macro national accounts.',
      ru: 'Квартальные балансы домохозяйств по децилям богатства (D1–D10) и группам (Bottom 50%, Middle 40%, Top 10%). Стыкует опросы HFCS с национальными счетами.',
    },
    cadence: { en: 'Quarterly, Euro Area (~23 countries, excludes CZ/PL)', ru: 'Квартально, Еврозона (~23 страны, без CZ/PL)' },
    limitation: {
      en: 'Liabilities (F4B/F4X) are stored negative in raw ECB tables; normalized to positive here. Top wealth tails remain harder to observe precisely.',
      ru: 'В сырых таблицах ЕЦБ обязательства (F4B/F4X) имеют знак минус (здесь приведены к модулю). Самая верхушка богатства всё равно оценивается с погрешностью.',
    },
  },
  {
    id: 'fed_dfa',
    match: /\bdfa\b|distributional\s+financial\s+accounts|federal\s+reserve.*dfa/i,
    name: { en: 'Fed Distributional Financial Accounts (DFA)', ru: 'Fed Distributional Financial Accounts (DFA)' },
    what: {
      en: 'US household assets and liabilities by net-worth percentile (Bottom 50%, 50–90%, 90–99%, Top 1%) built from the Survey of Consumer Finances (SCF) and Flow of Funds.',
      ru: 'Активы и долги домохозяйств США по группам чистого богатства (Bottom 50%, 50–90%, 90–99%, Top 1%) на стыке опроса SCF и Flow of Funds.',
    },
    cadence: { en: 'Quarterly, United States', ru: 'Квартально, США' },
    limitation: {
      en: 'Top 1% holds massive deposits relative to debt, so plotting it on the same Y-axis compresses lower groups; check the subtitle for its separate value.',
      ru: 'У Top 1% депозиты в разы больше долгов, поэтому на одной шкале они «сплющивают» остальные группы — их значение вынесено отдельно в подпись.',
    },
  },
  {
    id: 'oecd_wdd',
    match: /oecd.*wdd|df_wealth|dsd_wealth|wealth\s+distribution\s+database/i,
    name: { en: 'OECD Wealth Distribution Database (WDD)', ru: 'OECD Wealth Distribution Database (WDD)' },
    what: {
      en: 'Cross-country household wealth & vulnerability survey data: liquid-asset poverty (SH_LFA_B), net-wealth poverty (SH_NW_B), and over-indebtedness tails (DTA > 75%, DTI > 3×).',
      ru: 'Межстрановая база богатства и уязвимости домохозяйств ОЭСР: нехватка ликвидных активов (SH_LFA_B), бедность по чистому богатству (SH_NW_B) и хвосты перекредитованности.',
    },
    cadence: { en: 'Survey waves (irregular, ~every 3–4 years)', ru: 'Волны опросов (нерегулярно, раз в ~3–4 года)' },
    limitation: {
      en: 'Latest available wave year differs across countries (2016–2023). Compare structural profiles carefully, not exact calendar quarters.',
      ru: 'Последний год волны различается между странами (2016–2023), поэтому сравнивайте именно структуру, а не точный квартал.',
    },
  },
  {
    id: 'eu_silc',
    match: /eu-?silc|ilc_di|ilc_md|ilc_lvho/i,
    name: { en: 'Eurostat EU-SILC (Income & Living Conditions)', ru: 'Eurostat EU-SILC (доходы и условия жизни)' },
    what: {
      en: 'Official harmonized EU household survey covering Gini, income deciles (D1–D10), redistribution before/after transfers, debt-repayment burden, arrears, and housing cost overburden.',
      ru: 'Официальный гармонизированный опрос домохозяйств ЕС: Джини, децили D1–D10, перераспределение, долговая нагрузка, просрочки и перегрузка расходами на жильё.',
    },
    cadence: { en: 'Annual, EU/EEA', ru: 'Ежегодно, ЕС/ЕЭЗ' },
    limitation: {
      en: 'Survey wave T measures calendar income from T−1. High-end capital gains & ultra-rich tails are under-reported; housing costs exclude mortgage principal repayment.',
      ru: 'Волна T отражает доходы за прошлый год (T−1). Доходы сверхбогатых и прирост капитала обычно занижены; в жильё не входит погашение тела ипотеки.',
    },
  },
  {
    id: 'nasq_f_bs',
    match: /nasq_10_f_bs|sector\s+balance\s+sheet/i,
    name: { en: 'Eurostat Quarterly Financial Balance Sheets (nasq_10_f_bs)', ru: 'Eurostat Квартальные финбалансы (nasq_10_f_bs)' },
    what: {
      en: 'Aggregate stock of household & NPISH (S14_S15) financial assets (F2 = currency & deposits) and loans (F4) from national accounts.',
      ru: 'Агрегированный баланс домохозяйств и НКО (S14_S15): ликвидные деньги и депозиты (F2) и все кредиты/займы (F4).',
    },
    cadence: { en: 'Quarterly, EU', ru: 'Квартально, ЕС' },
    limitation: {
      en: 'Macro average across ALL households: Top 10% holds most deposits, so aggregate F2/F4 looks much healthier than a typical indebted middle-class family.',
      ru: 'Среднее по всем семьям страны: большинство депозитов лежит у Top 10%, поэтому F2/F4 выглядит заметно оптимистичнее реального буфера среднего класса.',
    },
  },
  {
    id: 'eurostat_cofog',
    match: /cofog|gov_10a_exp|gov_10a_main/i,
    name: { en: 'Eurostat Government Finance / COFOG', ru: 'Eurostat Госфинансы / COFOG' },
    what: {
      en: 'General government spending and revenue classified by function (health, education, infrastructure, pensions, defense, interest on debt).',
      ru: 'Расходы и доходы расширенного правительства по функциям (медицина, образование, инфраструктура, пенсии, оборона, проценты по долгу).',
    },
    cadence: { en: 'Annual, EU', ru: 'Ежегодно, ЕС' },
    limitation: {
      en: 'Published with a ~1-year lag; mixes automatic cyclical spending (unemployment benefits) with discretionary political choices.',
      ru: 'Выходит с лагом около года; смешивает автоматические циклические траты (пособия) и осознанные решения бюджета.',
    },
  },
  {
    id: 'eurostat_hicp_ppi',
    match: /hicp|prc_hicp|sts_inpp|\bppi\b/i,
    name: { en: 'Eurostat HICP / Industrial Producer Prices (PPI)', ru: 'Eurostat Инфляция HICP / цены производителей PPI' },
    what: {
      en: 'Harmonized consumer price basket (HICP) and domestic factory-gate selling prices (PPI) across euro and EU economies.',
      ru: 'Гармонизированная потребительская корзина (HICP) и отпускные цены производителей (PPI) в странах ЕС.',
    },
    cadence: { en: 'Monthly, EU', ru: 'Ежемесячно, ЕС' },
    limitation: {
      en: 'PPI reacts quickly to energy/commodity shocks, while consumer pass-through to HICP arrives with lags and depends on corporate profit margins.',
      ru: 'PPI быстрее реагирует на сырьё и энергию, а перенос в HICP идёт с лагом и зависит от того, режет ли бизнес маржу или перекладывает цены.',
    },
  },
  {
    id: 'eurostat_namq',
    match: /namq_10|nama_10|gdp\s+deflator|national\s+accounts/i,
    name: { en: 'Eurostat National Accounts (GDP & Income)', ru: 'Eurostat Национальные счета (ВВП и доходы)' },
    what: {
      en: 'Core macroeconomic backbone: real GDP, GDP deflator, wages (compensation of employees), operating surplus (profits), taxes, and trade.',
      ru: 'Базовый макрофундамент: реальный ВВП, дефлятор ВВП, зарплаты, валовая прибыль бизнеса, налоги и внешняя торговля.',
    },
    cadence: { en: 'Quarterly / Annual, EU', ru: 'Квартально / ежегодно, ЕС' },
    limitation: {
      en: 'Early releases are routinely revised over subsequent quarters as tax and corporate filings arrive.',
      ru: 'Первые оценки регулярно пересматриваются в следующих кварталах по мере поступления налоговой и корпоративной отчётности.',
    },
  },
  {
    id: 'eurostat_lfs',
    match: /une_rt|lfsq|jvs_q|beveridge|job\s+vacanc/i,
    name: { en: 'Eurostat Labour Force Survey (LFS) & Vacancies', ru: 'Eurostat Опрос рабочей силы (LFS) и вакансии' },
    what: {
      en: 'ILO unemployment, hours worked, underemployment, marginally attached reserve, and open job vacancy rates.',
      ru: 'Безработица по МОТ, отработанные часы, скрытая неполная занятость, резерв вне рабочей силы и открытые вакансии.',
    },
    cadence: { en: 'Monthly / Quarterly, EU', ru: 'Ежемесячно / квартально, ЕС' },
    limitation: {
      en: 'Headline unemployment lags turning points; hours worked and vacancies usually signal cooling 1–2 quarters earlier.',
      ru: 'Официальная безработица запаздывает; часы работы и вакансии обычно показывают охлаждение на 1–2 квартала раньше.',
    },
  },
  {
    id: 'eurostat_bop',
    match: /bop_c6|bop_fdi|balance\s+of\s+payments|primary\s+income|ert_eff|reer/i,
    name: { en: 'Balance of Payments (BoP) & REER Competitiveness', ru: 'Платёжный баланс (BoP) и реальный курс REER' },
    what: {
      en: 'Cross-border trade, primary income flows (dividends, reinvested earnings), and inflation/wage-adjusted effective exchange rates.',
      ru: 'Внешняя торговля, первичные доходы (дивиденды, реинвестированная прибыль) и реальный эффективный курс с поправкой на цены/зарплаты.',
    },
    cadence: { en: 'Quarterly, EU / BIS', ru: 'Квартально, ЕС / BIS' },
    limitation: {
      en: 'Reinvested FDI earnings count as an income debit even though cash stays inside the country — check cash dividends separately.',
      ru: 'Реинвестированная прибыль считается оттоком дохода в счёте текущих операций, хотя деньги физически остаются в стране.',
    },
  },
  {
    id: 'wdi',
    match: /world\s+bank|\bwdi\b|si\.dst|si\.pov/i,
    name: { en: 'World Bank World Development Indicators (WDI)', ru: 'World Bank WDI (индикаторы развития)' },
    what: {
      en: 'Global harmonized annual macro, poverty, and income-distribution series — used for cross-regional peers (e.g., US) outside EU-SILC.',
      ru: 'Глобальная база годовых макро- и социальных индикаторов (используется для сопоставлений со странами вне EU-SILC, например США).',
    },
    cadence: { en: 'Annual, Global', ru: 'Ежегодно, весь мир' },
    limitation: {
      en: 'Uses different household definitions across countries (e.g., income vs consumption), so treat cross-country levels as approximate.',
      ru: 'В разных странах могут различаться методики (доходы против потребления), поэтому межстрановые уровни стоит читать осторожно.',
    },
  },
  {
    id: 'bis',
    match: /\bbis\b|credit\s+to\s+non-?financial|residential\s+property/i,
    name: { en: 'Bank for International Settlements (BIS)', ru: 'Банк международных расчётов (BIS)' },
    what: {
      en: 'Long-run harmonized credit-to-GDP, private-sector debt, residential property price indices, and policy rates across central banks.',
      ru: 'Длинные гармонизированные ряды частного кредита к ВВП, цен на жильё и ставок центральных банков.',
    },
    cadence: { en: 'Quarterly, Global', ru: 'Квартально, весь мир' },
    limitation: {
      en: 'Captures total credit across banks & non-banks, which may diverge from narrow domestic bank-loan stats during bond-issuance booms.',
      ru: 'Учитывает весь кредит (банки + небанковские займы), поэтому может расходиться с узкой статистикой банковского кредитования.',
    },
  },
  {
    id: 'fred',
    match: /\bfred\b|federal\s+reserve\s+economic\s+data/i,
    name: { en: 'FRED (Federal Reserve Bank of St. Louis)', ru: 'FRED (ФРБ Сент-Луиса)' },
    what: {
      en: 'Primary US & global macro data aggregator covering rates, sovereign yields, GDP, inflation, and labor statistics.',
      ru: 'Главный агрегатор макроданных США и мира: ставки, доходности облигаций, ВВП, инфляция и рынок труда.',
    },
    cadence: { en: 'Daily / Monthly / Quarterly', ru: 'Ежедневно / Ежемесячно / Квартально' },
    limitation: {
      en: 'Check whether a series is seasonally adjusted (SA) or nominal vs real before comparing across charts.',
      ru: 'Перед сравнением всегда проверяйте: есть ли сезонная корректировка (SA) и номинальный это ряд или реальный.',
    },
  },
  {
    id: 'eurostat_sbs',
    match: /sbs_sc|sbs_ovw|firm[- ]size|enterprise\s+statistics/i,
    name: { en: 'Eurostat Structural Business Statistics (SBS)', ru: 'Eurostat Структурная статистика бизнеса (SBS)' },
    what: {
      en: 'Value added, turnover, and employment broken down by enterprise headcount class (1–9 micro up to 250+ large firms).',
      ru: 'Добавленная стоимость, оборот и занятость в разбивке по размеру фирм (от микро 1–9 чел. до крупных 250+).',
    },
    cadence: { en: 'Annual, EU', ru: 'Ежегодно, ЕС' },
    limitation: {
      en: 'Methodology break around 2021 (EBS regulation transition); read jumps between 2020 and 2021 cautiously.',
      ru: 'Около 2021 года была смена методики (EBS) — резкие скачки между 2020 и 2021 стоит проверять отдельно.',
    },
  },
]

const MODULE_GUIDES: ModuleGuideRule[] = [
  {
    modNum: 0,
    combine: {
      en: 'Use this Regime Matrix as your compass first: spot the red/blue cells (±1.5σ or stronger), then open the matching module (M1–M14) to inspect the raw series behind that signal.',
      ru: 'Начинайте с этой матрицы как с карты: найдите яркие ячейки (±1.5σ и выше), а затем откройте профильный модуль (M1–M14), чтобы увидеть причины сигнала.',
    },
    beginnerTip: {
      en: 'A single red cell can be temporary noise; look for clusters across columns (e.g., inflation + rates + housing overheating together).',
      ru: 'Одна красная ячейка бывает случайным шумом — ищите связки по столбцам (например, перегрев инфляции, ставок и жилья одновременно).',
    },
  },
  {
    modNum: 1,
    combine: {
      en: 'Pair Terms of Trade with the RGDI vs Real GDP gap: ToT shows price changes, while RGDI tells you how much real purchasing power the nation actually gained or lost.',
      ru: 'Читаете в паре ToT и разрыв RGDI vs Реальный ВВП: ToT показывает движение цен, а RGDI — реальный выигрыш или потерю покупательной способности страны.',
    },
    beginnerTip: {
      en: 'GDP can grow while ordinary people feel poorer if import prices (energy/food) jump faster than export prices.',
      ru: 'ВВП может расти, но страна беднеет на ощупь, если импорт (энергия/еда) дорожает быстрее экспорта.',
    },
  },
  {
    modNum: 2,
    combine: {
      en: 'Read the GDP deflator decomposition next to the PPI→HICP impulse response (IRF): see whether rising prices start in raw input costs, corporate margins, or wage catch-up.',
      ru: 'Сочетайте декомпозицию дефлятора ВВП с откликом IRF (PPI→HICP): так видно, кто разгоняет цены — сырьё, маржа бизнеса или догоняющие зарплаты.',
    },
    beginnerTip: {
      en: 'Inflation driven by profits spikes fast when supply breaks; wage-driven inflation tends to be stickier.',
      ru: 'Инфляция маржи часто взлетает резко на шоке предложения, а зарплатная инфляция обычно держится дольше.',
    },
  },
  {
    modNum: 3,
    combine: {
      en: 'Pair Labor Share (ALS vs NWS) with M2 unit profits and M12 labor tax wedge to distinguish structural capital shift from temporary inflation margin spikes.',
      ru: 'Связывайте долю труда (ALS vs NWS) с прибылями из M2 и налоговым клином M12 — так отличите структурный сдвиг к капиталу от временного всплеска маржи.',
    },
    beginnerTip: {
      en: 'Self-employed workers confuse raw wage share stats: always check ALS (adjusted) alongside NWS (employees only).',
      ru: 'Самозанятые искажают «сырую» зарплатную долю — всегда сравнивайте скорректированный ALS с обычным NWS.',
    },
  },
  {
    modNum: 4,
    combine: {
      en: 'Check Godley sectoral balances alongside debt snowball (Δd): if the government runs a deficit, look immediately at whether private saving or foreign capital is absorbing it.',
      ru: 'Сверяйте секторальные балансы Годли с «снежным комом» долга (Δd): дефицит бюджета всегда зеркально закрывают либо частные сбережения, либо приток внешнего капитала.',
    },
    beginnerTip: {
      en: 'Debt-to-GDP does not grow just from deficits — if nominal GDP growth g exceeds interest rate i, the economy can outgrow its debt.',
      ru: 'Долг к ВВП растёт не только от дефицита: если рост экономики (g) выше средней ставки по долгу (i), долг сам «размывается».',
    },
  },
  {
    modNum: 5,
    combine: {
      en: 'Always cross-check plain PTI against Annuity-PTI (rates!), PTR (rent yield), housing valuation residual (σ), and Credit Impulse (leading demand).',
      ru: 'Всегда сверяйте обычный PTI с Annuity-PTI (учитывает ставку!), PTR (аренда), остатком оценки (σ) и кредитным импульсом (опережающий спрос).',
    },
    beginnerTip: {
      en: 'Flat home prices can still become unaffordable when mortgage rates double — that gap shows up between PTI and Annuity-PTI.',
      ru: 'Даже при неизменных ценах жильё становится недоступным, когда ипотечные ставки удваиваются — это видно по разрыву между PTI и Annuity-PTI.',
    },
  },
  {
    modNum: 6,
    combine: {
      en: 'Read Taylor Rule, ex-post Fisher real rate, and the 10Y−3M yield curve together: policy is truly tight only when both real rates are positive and the curve flattens/inverts.',
      ru: 'Читайте вместе правило Тейлора, реальную ставку Фишера и наклон кривой 10Y−3M: политика по-настоящему жёсткая, когда реальные ставки > 0 и кривая плоская/инвертированная.',
    },
    beginnerTip: {
      en: 'A 5% policy rate feels loose during 10% inflation (real rate −5%), and crushing during 1% inflation (real rate +4%).',
      ru: 'Ставка 5% кажется мягкой при инфляции 10% (реальная −5%) и жёсткой при инфляции 1% (реальная +4%).',
    },
  },
  {
    modNum: 7,
    combine: {
      en: 'Cross-check Markov contraction probability with the CAI activity index and M11 Hours Worked to separate a brief dip from a synchronized downturn.',
      ru: 'Сверяйте вероятность спада Маркова с индексом активности CAI и часами работы из M11, чтобы отличить паузу от настоящего спада.',
    },
    beginnerTip: {
      en: 'Probability near 0.50 is a genuine regime warning, not a forecast certainty — watch how many consecutive months stay elevated.',
      ru: 'Вероятность около 0.50 — это сигнал повышенного риска, а не гарантия рецессии; смотрите на длительность пребывания наверху.',
    },
  },
  {
    modNum: 8,
    combine: {
      en: 'Pair REER-ULC competitiveness against your trading peer with BoP primary income (IN1): rising wages only hurt exports if productivity does not keep up.',
      ru: 'Связывайте конкурентоспособность REER-ULC против торгового партнёра с первичными доходами (IN1): рост зарплат бьёт по экспорту лишь если отстаёт производительность.',
    },
    beginnerTip: {
      en: 'Higher REER-ULC means your country is getting more expensive relative to competitors — here upward moves are unfavorable.',
      ru: 'Рост REER-ULC означает, что производство в стране дорожает относительно конкурентов — здесь движение вверх неблагоприятно.',
    },
  },
  {
    modNum: 9,
    combine: {
      en: 'Pair the 3-basket COFOG spending mix with the fiscal cyclicality quadrant: check both WHERE money goes (investment vs debt/pensions) and WHEN it is spent (boom vs bust).',
      ru: 'Сочетайте структуру расходов COFOG с фазовым квадрантом: проверяйте одновременно КУДА идут деньги (рост vs пенсии/долг) и КОГДА (в бум или в спад).',
    },
    beginnerTip: {
      en: 'Stimulus during a boom (top-right quadrant) heats up inflation and leaves less fiscal room for the next recession.',
      ru: 'Стимул в фазе бума (правый верх квадранта) разгоняет инфляцию и съедает запас прочности на будущий спад.',
    },
  },
  {
    modNum: 10,
    combine: {
      en: 'Pair Solow growth accounting (capital, labor, TFP) with old-age dependency projections to see how much productivity growth is needed to offset shrinking workforce.',
      ru: 'Сверяйте разложение Солоу (капитал, труд, TFP) с демографической нагрузкой: сразу видно, сколько роста TFP нужно, чтобы компенсировать старение.',
    },
    beginnerTip: {
      en: 'TFP (Total Factor Productivity) is growth from better technology & organization — not just working more hours or adding machines.',
      ru: 'TFP — это рост за счёт технологий и организации работы, а не просто большего числа станков или рабочих часов.',
    },
  },
  {
    modNum: 11,
    combine: {
      en: 'Combine Beveridge Curve (matching friction) + Hours vs Headcount (early warning) + Labor Slack (hidden reserve) for a full 360° view of the job market.',
      ru: 'Смотрите три графика вместе: Кривая Бевериджа (структурные сдвиги) + Часы vs Люди (ранний сигнал) + Резерв труда (скрытые желающие работать).',
    },
    beginnerTip: {
      en: 'Companies usually cut overtime & shifts (hours) months before announcing layoffs (headcount).',
      ru: 'Бизнес обычно сначала режет сверхурочные и смены (часы), и лишь через пару кварталов начинает увольнения (люди).',
    },
  },
  {
    modNum: 12,
    combine: {
      en: 'Pair firm-size productivity cliff with labor tax wedge and corporate EATR: tax policy shapes whether small firms scale up and whether profits stay reinvested.',
      ru: 'Сверяйте разрыв производительности по размеру фирм с налоговым клином и EATR: налоги влияют на стимул бизнеса расти и реинвестировать прибыль.',
    },
    beginnerTip: {
      en: 'Statutory tax rate is the headline number on paper; EATR reflects what a real new investment project pays after deductions.',
      ru: 'Номинальная ставка — цифра в законе, а EATR показывает реальную нагрузку на новый инвестпроект с учётом льгот и амортизации.',
    },
  },
  {
    modNum: 13,
    combine: {
      en: 'NEVER stop at disposable Gini alone! Always pair it with: (1) pre-transfer Market Gini redistribution, (2) Lorenz / D1–D10 deciles, (3) Palma tails, and (4) tenant housing overburden.',
      ru: 'НИКОГДА не делайте вывод только по Джини! Всегда проверяйте связку: (1) рыночный Джини до трансфертов, (2) Лоренц / децили D1–D10, (3) хвосты Палмы и (4) жилищную перегрузку арендаторов.',
    },
    beginnerTip: {
      en: 'A flat Gini can hide surging inequality between homeowners (outright) and young renters, or rely heavily on pensions & welfare keeping market inequality hidden.',
      ru: 'Спокойный Джини может скрывать резкий раскол между собственниками жилья и арендаторами или держаться на трансфертах при высоком рыночном неравенстве.',
    },
  },
  {
    modNum: 14,
    combine: {
      en: 'Read leverage (Debt/Assets) → Wealthy HtM decomposition → Liquid Coverage (Deposits/Debt) → EU-SILC burden (A_60) → Payment Arrears (B_60 vs A_60) as one causal chain.',
      ru: 'Читайте по цепочке: Плечо (Долг/Активы) → Wealthy HtM → Покрытие кэшем (Депозиты/Долг) → Нагрузка EU-SILC (A_60) → Просрочки (B_60 vs A_60).',
    },
    beginnerTip: {
      en: 'A household can own an expensive apartment (high net worth) yet have almost no cash buffer — making it react to rate hikes like a poor household (Wealthy Hand-to-Mouth).',
      ru: 'Семья может владеть дорогой квартирой, но почти не иметь «живых» денег на счету — тогда на рост ставок и цен она реагирует так же болезненно, как бедная (Wealthy HtM).',
    },
  },
]

const GLOSSARY_RULES: GlossaryRule[] = [
  {
    id: 'gini',
    term: 'Gini',
    match: /gini|джини/i,
    def: {
      en: '0 = perfect equality (everyone earns the same); 100 = one person takes all income.',
      ru: '0 = абсолютное равенство (у всех одинаковый доход); 100 = весь доход у одного человека.',
    },
  },
  {
    id: 'palma',
    term: 'Palma ratio',
    match: /palma|палм/i,
    def: {
      en: 'Top 10% income share divided by Bottom 40% share. 1.0× means parity between both tails.',
      ru: 'Доля доходов верхних 10% делённая на долю нижних 40%. 1.0× — оба хвоста равны.',
    },
  },
  {
    id: 'deciles',
    term: 'D1–D10 / Deciles',
    match: /d1|d10|decile|децил/i,
    def: {
      en: 'Population sorted poorest to richest and split into 10 equal slices (10% of households each).',
      ru: 'Все семьи отсортированы от самых бедных к самым богатым и поделены на 10 равных частей по 10%.',
    },
  },
  {
    id: 'htm',
    term: 'Wealthy HtM',
    match: /hand-?to-?mouth|htm|sh_lfa_b|sh_nw_b/i,
    def: {
      en: 'Households with substantial illiquid assets (e.g., housing) but low liquid cash buffer — fragile to income or rate shocks.',
      ru: 'Семьи с крупными неликвидными активами (например, квартирой), но без денежной подушки — уязвимы к скачкам ставок и цен.',
    },
  },
  {
    id: 'a60_b60',
    term: 'A_60 / B_60',
    match: /a_60|b_60|rskpovth/i,
    def: {
      en: 'EU-SILC income threshold: A_60 = above 60% of median income (non-poor); B_60 = below 60% (at-risk-of-poverty).',
      ru: 'Порог EU-SILC: A_60 = выше 60% медианного дохода (не бедные); B_60 = ниже 60% (в зоне риска бедности).',
    },
  },
  {
    id: 'dta_dti',
    term: 'DTA / DTI',
    match: /\bdta\b|\bdti\b|debt-to-assets|debt-to-income|sh_da_75|sh_di_3/i,
    def: {
      en: 'DTA = Debt ÷ Assets (>75% high leverage, >100% negative equity). DTI = Debt ÷ Annual Income (>3× stretched).',
      ru: 'DTA = Долг ÷ Активы (>75% высокое плечо, >100% долг больше активов). DTI = Долг ÷ Годовой доход (>3× высокая нагрузка).',
    },
  },
  {
    id: 'f2_f4',
    term: 'F2 / F4 / S14_S15',
    match: /\bf2\b|\bf4\b|f2m|f4b|f4x|s14_s15/i,
    def: {
      en: 'National accounts codes: F2 = currency & deposits (cash), F4 = loans/debt, S14_S15 = households + non-profits.',
      ru: 'Коды нацсчетов: F2 = наличные и депозиты, F4 = кредиты/долг, S14_S15 = домохозяйства и НКО.',
    },
  },
  {
    id: 'pti_ptr',
    term: 'PTI / PTR',
    match: /\bpti\b|\bptr\b|price-to-income|price-to-rent/i,
    def: {
      en: 'Price-to-Income (affordability vs earnings) and Price-to-Rent (buying vs renting valuation multiple).',
      ru: 'Цена/Доход (доступность покупки к зарплате) и Цена/Аренда (дорого ли покупать относительно аренды).',
    },
  },
  {
    id: 'zscore',
    term: 'Z-score (σ)',
    match: /z-?score|σ|robust_zscore|rolling_zscore/i,
    def: {
      en: 'Distance from historical norm in standard deviations: ~0 = typical, ±1.5σ = elevated, ±2σ+ = extreme.',
      ru: 'Отклонение от исторической нормы в стандартных отклонениях: ~0 = обычно, ±1.5σ = заметно, ±2σ+ = экстремум.',
    },
  },
  {
    id: 'i1_i0',
    term: 'I(0) / I(1)',
    match: /i\(0\)|i\(1\)|unit_root|stationary|стационар/i,
    def: {
      en: 'I(0) reverts to a stable average; I(1) drifts permanently after shocks — compare slopes/gaps rather than long-run averages.',
      ru: 'I(0) возвращается к среднему; I(1) запоминает шоки навсегда — читайте наклоны и расхождения, а не среднее за всю историю.',
    },
  },
  {
    id: 'irf',
    term: 'IRF',
    match: /\birf\b|impulse\s+response|импульс/i,
    def: {
      en: 'Impulse Response Function: simulated reaction of one variable (e.g., HICP) over time after a surprise shock to another (e.g., PPI).',
      ru: 'Функция импульсного отклика: как меняется показатель (напр., HICP) по периодам после разового шока в другом (напр., PPI).',
    },
  },
  {
    id: 'ulc_reer',
    term: 'REER / ULC',
    match: /\breer\b|\bulc\b|unit\s+labor/i,
    def: {
      en: 'Unit Labor Cost = wage bill per unit of real output. REER compares your costs/prices to trade partners in real terms.',
      ru: 'ULC — затраты на труд на единицу выпуска. REER сравнивает ваши цены/издержки с торговыми партнёрами в реальном выражении.',
    },
  },
  {
    id: 'tfp',
    term: 'TFP',
    match: /\btfp\b|total\s+factor\s+productivity|solow/i,
    def: {
      en: 'Efficiency residual in Solow growth: GDP growth not explained by more labor or more capital (tech, skills, allocation).',
      ru: 'Совокупная производительность: часть роста ВВП, не объясняемая ростом труда или капитала (технологии, навыки, организация).',
    },
  },
  {
    id: 'own_rent',
    term: 'OWN_L / RENT_MKT',
    match: /own_l|own_nl|rent_mkt|ilc_lvho/i,
    def: {
      en: 'EU-SILC tenure groups: RENT_MKT = market-rate tenants, OWN_L = owners with mortgage, OWN_NL = outright owners (debt-free).',
      ru: 'Группы жилья EU-SILC: RENT_MKT = рыночные арендаторы, OWN_L = собственники с ипотекой, OWN_NL = без ипотеки.',
    },
  },
  {
    id: 'taylor',
    term: 'Taylor Rule',
    match: /taylor|тейлор/i,
    def: {
      en: 'Central bank rule-of-thumb linking target interest rate to inflation vs target and the business-cycle output gap.',
      ru: 'Ориентир ставки ЦБ на основе отклонения инфляции от цели и разрыва выпуска (нагрета ли экономика).',
    },
  },
  {
    id: 'snowball',
    term: 'Snowball (i − g)',
    match: /snowball|снежн/i,
    def: {
      en: 'Automatic debt-ratio drift: when effective interest rate i exceeds nominal GDP growth g, debt compounds without new deficits.',
      ru: 'Автоматический дрейф долга к ВВП: если ставка i выше номинального роста ВВП g, долг растёт сам по себе.',
    },
  },
]

function detectModuleNumber(chart: ChartPayload): number | null {
  const haystack = `${chart.generated_by_skill || ''} ${chart.panel_group || ''} ${chart.id || ''}`
  const m = /(?:^|[^a-z0-9])m(\d{1,2})(?:$|[^0-9])/i.exec(haystack)
  if (!m) return null
  const num = Number(m[1])
  return Number.isFinite(num) ? num : null
}

function formatSeriesRole(role: ChartSeries['role'], ru: boolean): string {
  if (!role || role === 'primary') return ru ? 'основной' : 'primary'
  if (role === 'baseline') return ru ? 'ориентир' : 'baseline'
  if (role.startsWith('fan_')) return ru ? 'веер' : 'fan'
  if (role === 'band_upper' || role === 'band_lower') return ru ? 'коридор' : 'band'
  if (role === 'zscore') return 'z-score'
  if (role === 'volatility') return ru ? 'волатильность' : 'volatility'
  return role
}

function formatSeriesType(type: ChartSeries['type'], chartType: ChartPayload['chart_type'], ru: boolean): string {
  const eff = type || chartType
  if (eff === 'line') return ru ? 'линия' : 'line'
  if (eff === 'bar') return ru ? 'столбцы' : 'bar'
  if (eff === 'area') return ru ? 'область' : 'area'
  if (eff === 'scatter') return ru ? 'точки' : 'scatter'
  if (eff === 'heatmap') return ru ? 'теплокарта' : 'heatmap'
  return eff
}

function matchReportDatasets(chart: ChartPayload, reportDatasets: DatasetInfo[]): MatchedDatasetCard[] {
  const wanted = new Set<string>()
  if (chart.dataset_filename) wanted.add(chart.dataset_filename)
  for (const fn of chart.dataset_filenames ?? []) {
    if (fn) wanted.add(fn)
  }
  const matched = wanted.size > 0 ? reportDatasets.filter((d) => wanted.has(d.filename)) : []
  return matched.map((d) => ({
    key: d.filename,
    title: d.title || d.dataset || d.filename,
    code: d.dataset || d.filename,
    source: d.source || chart.source,
    sourceUrl: d.source_url?.trim() || null,
    frequency: d.frequency || null,
    coverage: d.period_coverage || null,
    rowCount: typeof d.row_count === 'number' && d.row_count > 0 ? d.row_count : null,
    unit: d.unit || null,
    origin: d.origin || null,
    argsSummary: (d.args ?? [])
      .filter((a) => a.key && a.value)
      .slice(0, 6)
      .map((a) => ({ key: a.key, value: a.value })),
  }))
}

export function buildChartGuide(params: {
  chart: ChartPayload
  chartIndex: number
  lang: ChartGuideLang
  reportDatasets?: DatasetInfo[]
  siblingCharts?: ChartPayload[]
  matchedDiagnostics?: SeriesDiagnosticSummary[]
  canRebase?: boolean
}): ChartGuideData {
  const {
    chart,
    chartIndex,
    lang,
    reportDatasets = [],
    siblingCharts = [],
    matchedDiagnostics = [],
    canRebase = false,
  } = params
  const ru = lang === 'ru'
  const datasets = matchReportDatasets(chart, reportDatasets)

  const matchCorpus = [
    chart.title,
    chart.subtitle,
    chart.source,
    chart.dataset_filename,
    ...(chart.dataset_filenames ?? []),
    chart.panel_group,
    chart.generated_by_skill,
    ...datasets.map((d) => `${d.code} ${d.title} ${d.source}`),
    ...chart.series.map((s) => s.name),
  ]
    .filter(Boolean)
    .join(' ')

  const primers: MatchedPrimer[] = DATASET_PRIMERS.filter((p) => p.match.test(matchCorpus))
    .slice(0, 3)
    .map((p) => ({
      id: p.id,
      name: ru ? p.name.ru : p.name.en,
      what: ru ? p.what.ru : p.what.en,
      cadence: ru ? p.cadence.ru : p.cadence.en,
      limitation: ru ? p.limitation.ru : p.limitation.en,
    }))

  const tInfo = TRANSFORM_INFO[chart.transform] ?? {
    label: { en: chart.transform, ru: chart.transform },
    desc: {
      en: 'Mathematical transformation applied to the raw source series.',
      ru: 'Математическое преобразование, применённое к исходному ряду.',
    },
  }

  const primaryLeft: ChartSeriesBreakdownItem[] = []
  const primaryRight: ChartSeriesBreakdownItem[] = []
  const overlaysAndBands: ChartSeriesBreakdownItem[] = []

  chart.series.forEach((s, i) => {
    const role = s.role ?? 'primary'
    const isPrimary = role === 'primary' || role === 'baseline'
    const isRight = s.y_axis_index === 1
    const meta = isPrimary ? explainSeries(s.name, chart, ru) : { formula: null, explain: null }
    const item: ChartSeriesBreakdownItem = {
      key: `${s.name}-${i}`,
      name: s.name,
      typeLabel: formatSeriesType(s.type, chart.chart_type, ru),
      axisLabel:
        chart.chart_type === 'scatter'
          ? 'XY'
          : isRight
            ? ru
              ? 'Пр. ось'
              : 'RHS'
            : chart.secondary_unit
              ? ru
                ? 'Лев. ось'
                : 'LHS'
              : '',
      roleLabel: formatSeriesRole(s.role, ru),
      isPrimary,
      formula: meta.formula,
      explain: meta.explain,
    }
    if (isPrimary) {
      if (isRight) primaryRight.push(item)
      else primaryLeft.push(item)
    } else {
      overlaysAndBands.push(item)
    }
  })

  const cats = chart.categories ?? []
  const periodCount = cats.length
  const periodSpan =
    periodCount >= 2 ? `${cats[0]} → ${cats[periodCount - 1]}` : periodCount === 1 ? cats[0] ?? null : null

  const modNum = detectModuleNumber(chart)
  const modGuide = modNum !== null ? MODULE_GUIDES.find((g) => g.modNum === modNum) ?? null : null

  const siblings: ChartSiblingLink[] = siblingCharts
    .map((sc, idx) => ({
      index: idx,
      figLabel: `FIG. ${String(idx + 1).padStart(2, '0')}`,
      title: sc.title,
      samePanelGroup: Boolean(chart.panel_group && sc.panel_group === chart.panel_group),
    }))
    .filter((s) => s.index !== chartIndex)
    .sort((a, b) => Number(b.samePanelGroup) - Number(a.samePanelGroup) || a.index - b.index)

  const watchOuts: string[] = []
  if (chart.secondary_unit) {
    watchOuts.push(
      ru
        ? `Двойная шкала (левая: ${chart.unit || '—'}, правая: ${chart.secondary_unit}): не сравнивайте высоту линий напрямую — смотрите на направление и точки перелома.`
        : `Dual Y-axis (left: ${chart.unit || '—'}, right: ${chart.secondary_unit}): do not compare line heights visually — compare direction and turning points.`,
    )
  }
  if (chart.spread_polarity === 'lower_good') {
    watchOuts.push(
      ru
        ? 'Обратная полярность: здесь более НИЗКИЕ значения лучше (рост линии — ухудшение).'
        : 'Inverted polarity: lower values are better here (rising curve = deteriorating condition).',
    )
  }
  if (chart.forecast_start) {
    watchOuts.push(
      ru
        ? `После отметки ${chart.forecast_start} идёт прогноз, а не фактическая статистика.`
        : `Points after ${chart.forecast_start} are projections rather than realized historical data.`,
    )
  }
  if (canRebase) {
    watchOuts.push(
      ru
        ? 'Кнопка «Rebase 100» сверху переводит линии к общему старту = 100 — удобно, чтобы сравнивать темпы, а не уровни.'
        : 'Use "Rebase 100" above to align series at 100 and compare relative pace instead of raw levels.',
    )
  }
  if (matchedDiagnostics.some((d) => /i1|unit_root|difference_stationary/i.test(d.stationarity_verdict || ''))) {
    watchOuts.push(
      ru
        ? 'Нестационарный ряд I(1): две растущие линии могут выглядеть «связанными» случайно (ложная корреляция). Оценивайте изменения и экономическую логику.'
        : 'Non-stationary I(1) series: two trending lines can look correlated by chance (spurious correlation). Focus on changes and mechanism.',
    )
  }
  if (matchedDiagnostics.some((d) => (d.break_periods?.length ?? 0) > 0)) {
    const breaks = Array.from(
      new Set(matchedDiagnostics.flatMap((d) => d.break_periods ?? []).filter(Boolean)),
    ).slice(0, 3)
    watchOuts.push(
      ru
        ? `Найден структурный сдвиг (${breaks.join(', ')}): среднее до и после этой даты может сильно отличаться.`
        : `Structural break detected (${breaks.join(', ')}): pre- and post-break averages may belong to different regimes.`,
    )
  }
  for (const p of primers) {
    if (p.limitation && watchOuts.length < 5) {
      watchOuts.push(p.limitation)
    }
  }

  const glossary: MatchedGlossaryItem[] = GLOSSARY_RULES.filter((g) => g.match.test(matchCorpus))
    .slice(0, 6)
    .map((g) => ({
      id: g.id,
      term: g.term,
      def: ru ? g.def.ru : g.def.en,
    }))

  return {
    howToRead: buildHowToReadLines(chart, matchedDiagnostics, lang),
    primers,
    datasets,
    transformLabel: ru ? tInfo.label.ru : tInfo.label.en,
    transformDesc: ru ? tInfo.desc.ru : tInfo.desc.en,
    periodSpan,
    periodCount,
    seriesGroups: { primaryLeft, primaryRight, overlaysAndBands },
    moduleCombine: modGuide ? (ru ? modGuide.combine.ru : modGuide.combine.en) : null,
    moduleBeginnerTip: modGuide ? (ru ? modGuide.beginnerTip.ru : modGuide.beginnerTip.en) : null,
    siblings,
    watchOuts,
    glossary,
  }
}
