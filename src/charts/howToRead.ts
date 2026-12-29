import type { ChartPayload, SeriesDiagnosticSummary } from '@/api/reports'

export interface HowToReadLine {
  key: string
  label: string
  text: string
}

function isRussianChart(chart: ChartPayload): boolean {
  return /[А-Яа-яЁё]/.test(`${chart.title || ''} ${chart.subtitle || ''}`)
}

function matchesModule(skill: string, pg: string, modNum: number): boolean {
  const re = new RegExp(`(?:^|[^a-z0-9])m${modNum}(?:$|[^0-9])`, 'i')
  return re.test(skill) || re.test(pg)
}

function buildStationarityMemoryHint(
  matchedDiagnostics: SeriesDiagnosticSummary[],
  ru: boolean,
): string | null {
  if (!matchedDiagnostics.length) return null

  const verdicts = matchedDiagnostics.map((d) => (d.stationarity_verdict || '').toLowerCase())
  const breaks = new Set<string>()
  for (const d of matchedDiagnostics) {
    for (const bp of d.break_periods ?? []) {
      if (bp) breaks.add(bp)
    }
  }
  const breakSuffix =
    breaks.size > 0
      ? ru
        ? ` Структурный сдвиг: ${Array.from(breaks).slice(0, 3).join(', ')}.`
        : ` Structural break at ${Array.from(breaks).slice(0, 3).join(', ')}.`
      : ''

  if (verdicts.some((v) => v.includes('i2'))) {
    return (
      (ru
        ? 'I(2): ускоряющийся номинальный уровень — анализируйте годовые темпы или вторые разности.'
        : 'I(2): accelerating level series — focus on growth rates or changes in pace.') + breakSuffix
    )
  }
  if (
    verdicts.some(
      (v) => v.includes('i1') || v.includes('difference_stationary') || v.includes('unit_root'),
    )
  ) {
    return (
      (ru
        ? 'I(1): ряд с памятью (единичный корень) — шоки сдвигают уровень надолго; читайте наклон и расхождение линий, а не «среднее за всё время».'
        : 'I(1) unit-root memory: shocks shift levels permanently; read slope & divergence rather than full-sample mean.') +
      breakSuffix
    )
  }
  if (verdicts.some((v) => v.includes('trend_stationary'))) {
    return (
      (ru
        ? 'Trend I(0): колебания возвращаются к устойчивой траектории тренда.'
        : 'Trend I(0): fluctuations revert around a deterministic trend path.') + breakSuffix
    )
  }
  if (verdicts.some((v) => v.includes('stationary') || v.includes('i0'))) {
    return (
      (ru
        ? 'I(0): стационарный ряд — стремится вернуться к норме; выбросы за ±1.5σ сигнализируют перегрев или стресс.'
        : 'I(0) mean-reverting: tends to return to baseline; excursions beyond ±1.5σ flag regime extremes.') +
      breakSuffix
    )
  }
  return breakSuffix ? breakSuffix.trim() : null
}

export function buildHowToReadLines(
  chart: ChartPayload,
  matchedDiagnostics: SeriesDiagnosticSummary[] = [],
  langOverride?: 'en' | 'ru',
): HowToReadLine[] {
  const ru = langOverride ? langOverride === 'ru' : isRussianChart(chart)
  const skill = (chart.generated_by_skill || '').toLowerCase()
  const pg = (chart.panel_group || '').toLowerCase()
  const title = (chart.title || '').toLowerCase()
  const unit = (chart.unit || '').trim()

  const lblWhat = ru ? 'Суть' : 'Essence'
  const lblAnchor = ru ? 'Ориентир' : 'Baseline'
  const lblSignal = ru ? 'Чтение' : 'Signal'
  const lblMemory = ru ? 'Память ряда' : 'Series memory'

  let essence = ''
  let anchor = ''
  let signal = ''

  // Heatmap (M0 Regime Matrix)
  if (chart.chart_type === 'heatmap') {
    essence = ru
      ? 'Тепловая матрица отклонений макроиндикаторов от их собственной 10-летней медианной нормы (MAD Z-score).'
      : 'Robust MAD Z-score matrix showing how far each pillar sits from its own trailing 10-year norm.'
    anchor = ru
      ? '0.0σ (светлый фон) — типичный режим; ±1.5σ — повышенное напряжение; ±2.25σ — экстремум.'
      : '0.0σ (neutral) = historical median norm; ±1.5σ = elevated regime; ±2.25σ = tail extreme.'
    signal = ru
      ? 'Тёплый терракотовый (>0σ) — повышенный уровень/перегрев; холодный кобальт (<0σ) — ниже исторической нормы.'
      : 'Warm terracotta (>0σ) = above trailing median; cool cobalt (<0σ) = below trailing norm.'
  } else if (matchesModule(skill, pg, 1) || skill === 'rgdi') {
    if (title.includes('rgdi') || chart.renderer_hint === 'plot_difference') {
      essence = ru
        ? 'Сравнивает физический объём производства (реальный ВВП) с реальной покупательной способностью экономики с учётом цен внешней торговли (RGDI).'
        : 'Compares domestic physical output (Real GDP) against real purchasing power adjusted for import/export prices (RGDI).'
      anchor = ru
        ? 'Базовый период = 100 (обе линии нормированы к одному знаменателю реального ВВП).'
        : 'Base period = 100 (both curves scaled to the identical base-period real GDP).'
      signal = ru
        ? 'Зелёный зазор (RGDI > ВВП) — страна богатеет на улучшении условий торговли; красный (RGDI < ВВП) — дорогой импорт «съедает» реальный доход.'
        : 'Emerald gap (RGDI > GDP) = terms-of-trade income windfall; vermilion (RGDI < GDP) = import price squeeze.'
    } else {
      essence = ru
        ? 'Индекс условий торговли (ToT = цены экспорта / цены импорта): сколько единиц импорта страна покупает на единицу своего экспорта.'
        : 'Terms of Trade index (P_X / P_M): import purchasing power earned per unit of exports.'
      anchor = ru ? 'Линия 100 — паритет экспортных и импортных цен базового периода.' : '100 = base-period export-to-import price parity.'
      signal = ru ? 'Рост выше 100 — внешний ценовой бонус; уход ниже 100 — внешний ценовой шок издержек.' : 'Above 100 = external price tailwind; below 100 = external cost headwind.'
    }
  } else if (matchesModule(skill, pg, 2)) {
    if (title.includes('irf') || title.includes('импульс') || title.includes('pass-through') || title.includes('перенос')) {
      essence = ru
        ? 'Импульсный отклик (VAR IRF): как скачок цен производителей (PPI) в момент h=0 передаётся в потребительскую инфляцию через h периодов.'
        : 'Orthogonalized VAR impulse response: how a 1σ producer-price shock at h=0 passes into consumer inflation over h steps.'
      anchor = ru ? 'Линия 0 — отсутствие переноса; полупрозрачный коридор — 95% доверительный интервал.' : '0 = zero pass-through; shaded ribbon = 95% confidence band.'
      signal = ru ? 'Пока доверительный коридор целиком выше 0, ценовой шок статистически значимо разгоняет инфляцию.' : 'Pass-through is statistically active where the 95% band stays strictly above 0.'
    } else {
      essence = ru
        ? 'Разложение внутренней инфляции (дефлятора ВВП) на вклад зарплат (оплата труда), прибыли бизнеса (маржа) и чистых налогов.'
        : 'Income-side decomposition of domestic GDP deflator inflation into unit labor costs, unit profits, and net taxes.'
      anchor = ru ? 'Чёрная линия — итоговый дефлятор ВВП; сумма цветных столбиков равна ей в каждом квартале.' : 'Solid line = headline GDP deflator YoY%; stacked bars sum algebraically to it.'
      signal = ru ? 'Доминирование прибыли на взлёте цен — маржинальная инфляция (sellers’ inflation); доминирование труда — догоняющая индексация зарплат.' : 'Profit bars leading = margin-led inflation; labor bars leading = wage-catchup phase.'
    }
  } else if (matchesModule(skill, pg, 3)) {
    essence = ru
      ? 'Доля национального дохода, достающаяся труду: зарплатная доля штатных работников (NWS) против полной доли с учётом самозанятых (ALS).'
      : 'Share of national value added accruing to labor: payroll-only (NWS) vs self-employment-adjusted (ALS).'
    anchor = ru ? 'Зазор ALS − NWS показывает масштаб вменённого трудового дохода ИП и самозанятых.' : 'The ALS − NWS gap measures imputed labor income of self-employed workers.'
    signal = ru ? 'Снижение ALS означает переток добавленной стоимости от труда к капиталу; рост — давление зарплат на корпоративную маржу.' : 'Falling ALS = income shifting toward capital; rising ALS = wage share compressing margins.'
  } else if (matchesModule(skill, pg, 4)) {
    if (title.includes('snowball') || title.includes('снежн') || title.includes('долг') || title.includes('debt')) {
      essence = ru
        ? 'Бухгалтерия прироста госдолга к ВВП (Δd): первичный дефицит бюджета, эффект «снежного кома» (ставка по долгу минус рост ВВП) и прочие корректировки SFA.'
        : 'Annual change in public debt-to-GDP (Δd) split into primary deficit, (i_eff − g) interest-growth snowball, and stock-flow adjustments.'
      anchor = ru ? '0 п.п. ВВП — стабильная долговая нагрузка; столбики выше 0 увеличивают долг, ниже 0 — размывают его.' : '0 pp = stable debt ratio; bars > 0 add debt, bars < 0 erode debt-to-GDP.'
      signal = ru ? 'Отрицательный «снежный ком» (g > i_eff) позволяет экономике «вырастать» из долга; положительный (i_eff > g) требует первичного профицита.' : 'Negative snowball (g > i_eff) erodes debt passively; positive snowball (i_eff > g) compounds debt.'
    } else {
      essence = ru
        ? 'Макробухгалтерское тождество Уинна Годли: сумма финансовых балансов госсектора, частного сектора и внешнего мира строго равна нулю.'
        : 'Wynn Godley stock-flow identity: Government + Domestic Private + Rest-of-World net lending sum to 0% of GDP.'
      anchor = ru ? 'Линия 0% ВВП: выше 0 — сектор сберегает (чистый кредитор), ниже 0 — занимает (чистый заёмщик).' : '0% GDP: above 0 = net saver/lender; below 0 = net borrower (External S2 ≈ −Current Account).'
      signal = ru ? 'Бюджетный дефицит госсектора (<0) зеркально финансируется либо чистыми сбережениями бизнеса/домохозяйств, либо притоком внешнего капитала.' : 'A public deficit (<0) must be mirrored by private domestic net saving (>0) or foreign capital inflow (RoW > 0).'
    }
  } else if (matchesModule(skill, pg, 5)) {
    if (unit === 'σ') {
      essence = ru
        ? 'Отклонение цен на жильё от долгосрочного равновесия с зарплатами (остаток регрессии Энгла–Грейнджера в стандартных отклонениях σ).'
        : 'Housing valuation stretch relative to fundamental wages (standardized log-equilibrium residual in σ).'
      anchor = ru ? '0σ — историческое соответствие цен доходам; пунктиры ±1.5σ — границы перегрева и недооценки.' : '0σ = wage-implied equilibrium; ±1.5σ = overvaluation / undervaluation warning bands.'
      signal = ru ? 'Выход выше +1.5σ предупреждает о риске коррекции или затяжной стагнации реальных цен на жильё.' : 'Readings above +1.5σ indicate stretched affordability vulnerable to rate shocks.'
    } else if (title.includes('pti') || title.includes('ptr') || title.includes('жиль')) {
      essence = ru
        ? 'Мультипликаторы доступности жилья: цена к годовому доходу (PTI), цена к аренде (PTR) и индекс аннуитетной ипотечной нагрузки (Annuity-PTI) с учётом ставок.'
        : 'Housing valuation ratios: Price-to-Income (PTI), Price-to-Rent (PTR), and Annuity-PTI mortgage service burden index reflecting funding rates.'
      anchor = ru
        ? 'Индекс 100 — структурная база оценки (по умолчанию докризисная норма 2015 = 100 или среднее за выборку = 100, не зависящее от старта окна).'
        : 'Index 100 = structural valuation benchmark (2015 = 100 post-GFC norm or sample mean = 100, invariant to window start).'
      signal = ru ? 'Расхождение («ножницы») между Annuity-PTI и обычным PTI показывает вклад процентного шока в реальную недоступность ипотеки.' : 'The wedge between Annuity-PTI and plain PTI isolates the interest-rate shock squeezing real mortgage affordability.'
    } else {
      essence = ru
        ? 'Кредитный импульс Майкла Биггса — ускорение потока нового частного кредита (% годового ВВП), опережающее внутренний спрос на 2–3 квартала.'
        : 'Michael Biggs private credit impulse: acceleration of new credit flow (% of 4Q GDP), leading domestic demand.'
      anchor = ru ? '0% ВВП — кредит растёт прежним темпом (нейтральный вклад в темп роста ВВП).' : '0% of GDP = steady credit flow (neutral impulse to GDP growth).'
      signal = ru ? 'Зелёные столбики (>0) дают кредитный толчок росту ВВП; красные (<0) — кредитное торможение даже при растущем остатке долга.' : 'Positive bars (>0) fuel domestic demand acceleration; negative bars (<0) exert credit drag.'
    }
  } else if (matchesModule(skill, pg, 6) || skill === 'yield_curve_spread' || skill === 'real_rates_fisher') {
    if (title.includes('taylor') || title.includes('тейлор')) {
      essence = ru
        ? 'Сопоставление фактической короткой ставки денежного рынка с расчётным ориентиром правила Тейлора (по инфляции и разрыву выпуска Гамильтона).'
        : 'Compares actual short-term money-market rate against the Hamilton output-gap Taylor rule benchmark.'
      anchor = ru ? 'Совпадение линий — нейтральное соответствие ставки текущему инфляционному и циклическому давлению.' : 'Lines coinciding = policy aligned with Taylor reaction benchmark.'
      signal = ru ? 'Кобальт (ставка > Тейлора) — жёсткая сдерживающая политика; янтарь (ставка < Тейлора) — мягкая стимулирующая политика.' : 'Cobalt (rate > Taylor) = restrictive hawkish stance; amber (rate < Taylor) = accommodative stance.'
    } else if (title.includes('10y') || title.includes('slope') || title.includes('наклон') || skill === 'yield_curve_spread') {
      essence = ru
        ? 'Наклон суверенной кривой доходности (10-летние гособлигации минус 3-месячная ставка): классический индикатор жёсткости ДКП и ожиданий цикла.'
        : 'Sovereign term spread (10Y bond yield minus 3M rate): market pricing of monetary tightness and growth expectations.'
      anchor = ru ? 'Линия 0 п.п.: переход ниже нуля означает инверсию кривой (короткие деньги дороже длинных).' : '0 pp threshold: below zero = inverted yield curve (short rates exceed 10Y yields).'
      signal = ru ? 'Устойчивая инверсия (<0) сжимает процентную маржу банков и исторически предшествует охлаждению экономики через 3–6 кварталов.' : 'Sustained inversion (<0) compresses bank intermediation margins and precedes cyclical slowdowns.'
    } else {
      essence = ru
        ? 'Реальная процентная ставка Фишера (Ex-Post): сколько доходности остаётся после вычета фактической годовой инфляции, рядом с разрывом выпуска.'
        : 'Exact ex-post Fisher real interest rate: purchasing-power return of short-term money after realized inflation, alongside the output gap.'
      anchor = ru ? '0% — граница между сберегательным стимулом (>0%) и инфляционным размыванием ставок (<0%).' : '0% separates real monetary restriction (>0%) from negative real-rate stimulus (<0%).'
      signal = ru ? 'Положительная Ex-Post реальная ставка охлаждает кредит и потребление; отрицательная — облегчает обслуживание долгов.' : 'Positive ex-post real rates restrain leverage; negative real rates subsidize borrowers.'
    }
  } else if (matchesModule(skill, pg, 7)) {
    if (title.includes('markov') || title.includes('марков') || title.includes('probabilit') || title.includes('вероятност')) {
      essence = ru
        ? 'Сглаженная вероятность фазы макроэкономического сжатия из двухрежимной модели переключения Маркова.'
        : 'Smoothed probability of the low-activity contraction state from a 2-regime Markov-switching filter.'
      anchor = ru ? 'Горизонталь 0.50 (50%) — статистический порог классификации рецессионного режима.' : '0.50 (50%) decision line classifies active contraction episodes.'
      signal = ru ? 'Выброс выше 0.50 фиксирует синхронный спад реального сектора; значения близкие к 0 — устойчивый подъём.' : 'Spikes ≥ 0.50 mark synchronized downturns; readings near 0.05–0.20 reflect steady expansion.'
    } else {
      essence = ru
        ? 'Сводный высокочастотный индекс деловой активности (CAI): общая Z-оценка промпроизводства, реальной розницы и рынка труда.'
        : 'Composite Cycle Activity Index (CAI): standardized real-activity pulse across IP, real retail, and unemployment.'
      anchor = ru ? '0.0σ — исторический трендовый темп роста; розовые полосы — выявленные фазы сжатия Маркова.' : '0.0σ = trend growth pace; shaded vertical bands = Markov contraction episodes.'
      signal = ru ? 'Уход ниже −1.0σ сигнализирует широкое охлаждение конъюнктуры раньше публикации квартального ВВП.' : 'Drops below −1.0σ signal broad real-economy cooling ahead of quarterly GDP releases.'
    }
  } else if (matchesModule(skill, pg, 8) || skill.includes('competitiveness')) {
    if (chart.spread_polarity === 'lower_good' || title.includes('ulc') || title.includes('reer')) {
      essence = ru
        ? 'Динамика удельных трудовых издержек / реального эффективного курса (REER-ULC) страны относительно ключевого торгового партнёра.'
        : 'Unit labor cost / REER competitiveness trajectory benchmarked against the primary trading peer.'
      anchor = ru ? 'Базовый год = 100; обратная полярность цвета (рост издержек быстрее соседа окрашен в красный).' : 'Common base = 100; inverse polarity (rising faster than peer is shaded vermilion).'
      signal = ru ? 'Красный разрыв (выше партнёра) означает потерю ценовой конкурентоспособности экспортёров; зелёный — выигрыш по издержкам.' : 'Vermilion gap (above peer) = cost-competitiveness erosion; emerald (below peer) = cost advantage.'
    } else {
      essence = ru
        ? 'Внешний баланс первичных доходов (IN1) и прямых инвестиций (FDI): сколько доходов уходит иностранным владельцам против заработка резидентов за рубежом.'
        : 'BoP primary income (IN1) & FDI earnings bridge: foreign-owned dividend/reinvested debits vs residents’ income abroad.'
      anchor = ru ? '0% ВВП / 0 млн: выше нуля — приток доходов в страну, ниже нуля — чистый инвестиционный отток.' : '0 baseline: positive = income inflow to residents; negative = primary income debit to non-residents.'
      signal = ru ? 'Реинвестированная прибыль остаётся работать внутри экономики, тогда как репатриированные дивиденды создают прямой валютный отток.' : 'Reinvested earnings stay deployed in domestic capital, whereas repatriated dividends represent cash outflow.'
    }
  } else if (matchesModule(skill, pg, 9) || skill.includes('cofog')) {
    if (chart.chart_type === 'scatter') {
      essence = ru
        ? 'Фазовый квадрант фискальной политики: сопоставляет фазу делового цикла (ось X: разрыв выпуска) с фискальным импульсом бюджета (ось Y).'
        : 'Fiscal cyclicality phase space: plots business-cycle output gap (X) against discretionary fiscal impulse (Y).'
      anchor = ru ? 'Перекрестие (0, 0) делит плоскость на 4 режима бюджетной реакции; стрелки ведут к последнему году.' : 'Origin (0, 0) splits 4 fiscal regimes; trajectory arrows point toward the latest year.'
      signal = ru ? 'Левый верх и правый низ — здоровая антициклическая стабилизация; правый верх (бум + стимул) и левый низ (спад + секвестр) — проциклическая ошибка.' : 'Top-left & bottom-right = stabilizing counter-cyclical policy; top-right & bottom-left = pro-cyclical amplification.'
    } else {
      essence = ru
        ? 'Структура госрасходов COFOG в трёх корзинах роста: Инвестиции в потенциал (образование, ИКТ/транспорт, медицина), Социальный амортизатор (пенсии) и Госаппарат/долг.'
        : '3-basket COFOG fiscal mix (% GDP): Investment in Potential (GF04+07+09), Social Stabilizer (GF10), and Sovereign Overhead & Debt (GF01–03).'
      anchor = ru ? 'Чёрная линия — суммарный охват трёх корзин (% ВВП); столбики показывают пропорцию между будущим ростом и прошлыми обязательствами.' : 'Top line = tracked general government spending (% GDP) across the three functional baskets.'
      signal = ru ? 'Вытеснение «Инвестиций в потенциал» растущими процентами по долгу и пенсиями снижает долгосрочный потолок роста ВВП.' : 'Rising debt-service & pension shares crowding out Investment in Potential constrain long-run TFP growth.'
    }
  } else if (matchesModule(skill, pg, 10) || skill.includes('solow')) {
    if (chart.forecast_start || title.includes('dependenc') || title.includes('демограф') || title.includes('нагрузк')) {
      essence = ru
        ? 'Демографическая нагрузка пожилыми (число людей 65+ на 100 человек трудоспособного возраста 15–64): исторический факт и долгосрочный прогноз.'
        : 'Old-age dependency trajectory (population 65+ per 100 working-age adults 15–64): historical record and demographic projection.'
      anchor = ru ? 'Пунктирный рубеж «Forecast» отделяет фактическую статистику от демографического прогноза; тултип переводит % в число работников на 1 пенсионера.' : 'Dashed Forecast line separates historical data from projections; tooltip translates % into workers per retiree.'
      signal = ru ? 'Крутой подъём кривой вверх означает сжатие трудового ресурса и рост пенсионно-медицинской нагрузки на каждого работающего.' : 'Steep upward slope signals shrinking labor supply and rising pay-as-you-go fiscal burden per worker.'
    } else {
      essence = ru
        ? 'Декомпозиция экономического роста по Солоу: сколько п.п. роста ВВП дали накопление капитала, численность/часы труда и совокупная производительность (TFP).'
        : 'Solow growth accounting: real GDP growth decomposed into capital deepening, labor input, and total factor productivity (TFP).'
      anchor = ru ? '0 п.п. — нулевой вклад фактора; линия поверх столбиков — фактический темп роста реального ВВП.' : '0 pp = neutral factor contribution; overlaid line = realized real GDP growth.'
      signal = ru ? 'При старении населения вклад труда уходит в минус (<0), поэтому устойчивый рост возможен только за счёт TFP и инвестиций в капитал.' : 'As demographics turn labor contribution negative, sustained growth relies on TFP and capital deepening.'
    }
  } else if (matchesModule(skill, pg, 11)) {
    if (chart.chart_type === 'scatter') {
      essence = ru
        ? 'Кривая Бевериджа (ось X — безработица, ось Y — уровень открытых вакансий): главный радар центробанков для разделения спада спроса и структурного дефицита кадров.'
        : 'Beveridge Curve (X = unemployment rate, Y = job vacancy rate): separates cyclical demand slack from structural matching friction.'
      anchor = ru ? 'Серые точки — ранняя история, синие со стрелками — последние кварталы, красная точка — текущее положение.' : 'Muted trail = earlier quarters, cobalt arrows = recent trajectory, vermilion dot = latest quarter.'
      signal = ru ? 'Движение вниз-вправо — обычный циклический спад; сдвиг всей петли вправо-вверх — структурный перекос рынка труда (высокие вакансии при растущей безработице).' : 'Moving down-right = cyclical cooling; outward shift up-right = structural skill/geographic mismatch.'
    } else if (chart.renderer_hint === 'plot_difference' || title.includes('hours') || title.includes('часы')) {
      essence = ru
        ? 'Опережающий срез «часы против голов»: суммарно отработанные человеко-часы на фоне численности занятых и средних часов на работника.'
        : 'Hours Worked vs. Headcount lead indicator: total hours and hours-per-worker compared against headline employment.'
      anchor = ru ? 'Общая база = 100 на старте окна.' : 'Common index base = 100 at window start.'
      signal = ru ? 'Красный зазор (часы падают, пока штат держится на месте) — ранний сигнал охлаждения: бизнес режет смены и сверхурочные за 2 квартала до увольнений.' : 'Vermilion gap (hours falling below flat headcount) flags labor hoarding 1–2 quarters ahead of layoffs.'
    } else {
      essence = ru
        ? 'Расширенный резерв рынка труда (Labor Slack): официальная безработица плюс вынужденная неполная занятость и отчаявшиеся соискатели вне рабочей силы.'
        : 'Extended labor market slack: ILO unemployment stacked with underemployed part-timers and marginally attached workers.'
      anchor = ru ? 'Нижний слой — заголовочная безработица; верхние слои — скрытый резерв людей, готовых работать больше.' : 'Bottom layer = headline ILO unemployment; upper layers = hidden underutilization reserve.'
      signal = ru ? 'Широкий верхний слой при низкой официальной безработице объясняет, почему зарплатная инфляция остаётся сдержанной.' : 'Wide upper layers explain muted wage pressure despite seemingly low headline unemployment.'
    }
  } else if (matchesModule(skill, pg, 12)) {
    if (title.includes('size') || title.includes('размер') || title.includes('масштаб') || title.includes('карлик')) {
      essence = ru
        ? 'Профиль производительности по размеру предприятий (столбцы, 250+ = 100) и распределение занятости по этим ступеням (линии на правой оси %).'
        : 'Labor productivity by firm-size class (bars, indexed to 250+ = 100, left axis) paired with workforce employment share (lines, right axis %).'
      anchor = ru ? 'Крупный бизнес (250+ чел.) принят за 100% выработки на одного занятого.' : 'Large enterprises (250+ employees) = 100 productivity benchmark.'
      signal = ru ? 'Низкая выработка у микрофирм (1–9) в сочетании с высокой долей занятых в них диагностирует «ловушку мелкотоварности», тормозящую страновой TFP.' : 'Deep micro-firm productivity discount paired with heavy 1–9 employment share flags a scale cliff dragging TFP.'
    } else if (title.includes('eatr') || title.includes('emtr') || title.includes('корпоратив')) {
      essence = ru
        ? 'Налоговая нагрузка на корпоративный капитал: номинальная ставка налога на прибыль против эффективной средней ставки на новый инвестпроект (EATR).'
        : 'Corporate capital taxation: statutory CIT rate vs forward-looking Effective Average Tax Rate (EATR) on new investment.'
      anchor = ru ? 'Сравнение с ориентиром соседней экономики показывает стимул к переносу реинвестиций за рубеж.' : 'Comparison against peer benchmark gauges cross-border capex tax competitiveness.'
      signal = ru ? 'Высокая EATR (>25–28%) повышает порог окупаемости заводов и R&D, выталкивая реинвестирование прибыли в юрисдикции с меньшим трением.' : 'Elevated EATR raises pre-tax hurdle rates on domestic capex and incentivizes foreign profit reinvestment.'
    } else {
      essence = ru
        ? 'Налоговый клин на штатный труд (доля подоходного налога и соцвзносов в полных затратах работодателя) на фоне доли самозанятых.'
        : 'Total labor tax wedge (% of employer labor cost absorbed by income tax & social contributions) alongside self-employment share.'
      anchor = ru ? 'Левая ось — налоговый клин (%); правая ось — доля самозанятых в общей занятости (%).' : 'Left axis = labor tax wedge (%); right axis = self-employment share (% of total employment).'
      signal = ru ? 'Клин выше 42–45% при мягком режиме ИП вызывает массовый уход специалистов в B2B-контракты; при жёстком запрете — давит на фонд зарплат.' : 'Wedge >42–45% fuels B2B contractor arbitrage where permitted, or inflates domestic ULC where blocked.'
    }
  } else if (matchesModule(skill, pg, 13) || chart.renderer_hint === 'lorenz_curve') {
    if (pg === 'm13_redistribution') {
      essence = ru
        ? 'Декомпозиция перераспределения (одна ось Джини 0–100): верхняя линия — рыночный Джини ДО пенсий и пособий (ilc_di12b), нижний столбец — располагаемый Джини после трансфертов (ilc_di12), между ними — вклад пенсий и соцпособий.'
        : 'Single-axis Gini redistribution waterfall (0–100): top line = pre-transfer market Gini (ilc_di12b), bottom bar = post-transfer disposable Gini (ilc_di12), stacked segments = pension & social transfer compression.'
      anchor = ru
        ? 'Пенсионное сжатие (di12b → di12c) отражает замещение зарплат госпенсиями у пожилых, а сжатие соцпособиями (di12c → di12) — адресную социальную политику.'
        : 'Pension compression (di12b → di12c) reflects PAYG retirement replacement, while social transfer compression (di12c → di12) measures targeted welfare.'
      signal = ru
        ? 'Широкий пенсионно-бюджетный клин при низком итоговом Джини показывает, что равенство держится на трансфертах, а не на равенстве первичных рыночных доходов.'
        : 'A wide fiscal/pension wedge paired with low post-transfer Gini shows equality driven by state transfers rather than primary market wages.'
    } else if (pg === 'm13_housing_burden' || pg === 'm13_blindspots' || title.includes('жилищный раскол') || title.includes('housing stratification')) {
      essence = ru
        ? 'Имущественный раскол по жилью (ilc_lvho07c): доля домохозяйств каждой группы (рыночные арендаторы RENT_MKT, ипотечники OWN_L, собственники без долга OWN_NL), отдающих за жильё свыше 40% располагаемого дохода.'
        : 'Housing-tenure stratification (ilc_lvho07c): share of households in each tenure group (market tenants RENT_MKT, mortgaged owners OWN_L, outright owners OWN_NL) spending >40% of disposable income on housing.'
      anchor = ru
        ? 'Методология EU-SILC учитывает аренду, ЖКХ и проценты по ипотеке, но НЕ включает погашение основного долга (тела ипотеки) и вменённую ренту.'
        : 'EU-SILC housing costs include rent, utilities, and mortgage interest, but exclude mortgage principal amortization and imputed rent.'
      signal = ru
        ? 'Многократный отрыв перегрузки арендаторов (и скачок у ипотечников при росте ставок ЦБ) разоблачает скрытое имущественное расслоение при «плоском» анкетном Джини.'
        : 'A steep tenant overburden gap (and rising mortgaged-owner stress under high policy rates) exposes wealth/housing stratification hidden by flat survey Gini.'
    } else if (
      chart.renderer_hint === 'lorenz_curve' ||
      title.includes('lorenz') ||
      title.includes('лоренц')
    ) {
      essence = ru
        ? 'Кривая Лоренца показывает, какую накопленную долю всех доходов (ось Y) получают беднейшие X% домохозяйств (ось X), сравнивая базовый год t₀ с текущим t₁ и ориентирами (в EU-SILC волна T измеряет доходы за год T−1).'
        : 'Lorenz curve maps cumulative household income share (Y) earned by the poorest X% of households (X), comparing baseline t₀ against latest t₁ and peers (EU-SILC wave T reflects T−1 calendar incomes).'
      anchor = ru
        ? 'Пунктирная диагональ 45° — абсолютное равенство (X% людей = X% дохода). Пунктирные отметки фиксируют выбранный порог X% населения и его долю дохода.'
        : 'Dashed 45° diagonal = perfect equality (X% of people earn X% of income). Reference lines pin the chosen X% threshold and its income share.'
      signal = ru
        ? 'Чем глубже кривая прогибается вниз от диагонали 45°, тем сильнее расслоение доходов; сдвиг от t₀ к t₁ вниз означает рост концентрации у верхушки.'
        : 'A deeper bow below the 45° diagonal signals steeper inequality; a downward shift from t₀ to t₁ indicates rising top-end concentration.'
    } else if (
      pg === 'm13_deciles' ||
      title.includes('decile') ||
      title.includes('bracket') ||
      title.includes('децил') ||
      title.includes('квинтил') ||
      title.includes('доходным групп') ||
      title.includes('доли доходов')
    ) {
      essence = ru
        ? 'Доля национального располагаемого дохода по доходным группам (децилям D1–D10 или квинтильно-децильной сетке WDI): приглушённый столбец — базовый год t₀, акцентный — текущий год t₁.'
        : 'Share of aggregate household income captured by each income bracket (D1–D10 deciles or WDI intervals): muted baseline bar = t₀, primary bar = latest t₁.'
      anchor = ru
        ? 'В равном распределении каждый дециль получал бы ровно 10% дохода (ориентир 10%); при наведении виден точный сдвиг каждого дециля в п.п. к t₀.'
        : 'Under equal distribution each decile would capture 10% of income (10% benchmark); hover any bar for the exact pp shift vs. t₀.'
      signal = ru
        ? 'Рост столбика D10 при сжатии D1–D4 подтверждает перераспределение доходов в пользу верхних 10% домохозяйств.'
        : 'A rising D10 bar paired with shrinking D1–D4 bars confirms income shifting toward the top 10%.'
    } else if (
      pg === 'm13_strata' ||
      title.includes('полярные хвосты') ||
      title.includes('polar income tails') ||
      title.includes('strata') ||
      title.includes('страт')
    ) {
      essence = ru
        ? 'Полярные хвосты Палмы на единой шкале (% всех доходов): доля верхних 10% (Top 10%) против нижних 40% (Bottom 40%) плюс анкетная доля топ-1% (P100) при стабильном среднем классе P40–P90 (~50–54%).'
        : 'Single-axis Palma polar tails (% of total income): Top 10% share vs. Bottom 40% share alongside survey Top 1% (P100), while Middle 50% (P40–P90) holds steady (~50–54%).'
      anchor = ru
        ? 'Пересечение линий Top 10% и Bottom 40% — точный порог коэффициента Палмы = 1.0× (равенство суммарных доходов богатейших 10% и беднейших 40%).'
        : 'Crossover between Top 10% and Bottom 40% marks Palma = 1.0× parity (richest 10% capturing as much income as poorest 40% combined).'
      signal = ru
        ? 'Когда Top 10% уходит выше Bottom 40% (Палма > 1.0×), поляризация усиливается за счёт верхушки; обратный зазор (Bottom 40% > Top 10%) типичен для уравнительного распределения.'
        : 'Top 10% climbing above Bottom 40% (Palma > 1.0×) signals top-heavy polarization; Bottom 40% > Top 10% reflects compressed disposable income dispersion.'
    } else {
      essence = ru
        ? 'Траектория индекса Джини располагаемого дохода (единая шкала 0–100) в сравнении со странами-ориентирами.'
        : 'Disposable income Gini coefficient trajectory (single 0–100 scale) benchmarked against peer economies.'
      anchor = ru
        ? 'Джини ~23–26 характерен для Чехии/Словакии/Скандинавии, ~29–33 — для Германии/Еврозоны, >38–41 — для США и экономик с высокой поляризацией.'
        : 'Gini ~23–26 reflects low-dispersion CEE/Nordics, ~29–33 core Euro Area, and >38–41 high-dispersion economies such as the US.'
      signal = ru
        ? 'Снижение располагаемого Джини требует перекрёстной проверки с двумя следующими панелями — рыночным Джини до трансфертов и жилищной перегрузкой арендаторов.'
        : 'A falling disposable Gini should always be cross-checked against pre-transfer market Gini and tenant housing overburden in the panels below.'
    }
  } else if (matchesModule(skill, pg, 14)) {
    if (pg === 'm14_htm_decomposition') {
      essence = ru
        ? 'Декомпозиция Hand-to-Mouth по OECD WDD (порог 3 или 6 мес. черты бедности): нижний столбец — бедные по чистому богатству (SH_NW_B), верхний — разрыв max(0, SH_LFA_B − SH_NW_B), дающий строгую нижнюю границу доли Wealthy Hand-to-Mouth.'
        : 'OECD WDD Hand-to-Mouth decomposition (3- or 6-month poverty-line buffer): base bar = net-wealth poor (SH_NW_B); top segment = max(0, SH_LFA_B − SH_NW_B), a rigorous lower bound on asset-rich, liquid-poor (Wealthy HtM) households.'
      anchor = ru
        ? 'Полная высота столбца равна SH_LFA_B — общей доле населения без достаточной ликвидной подушки (депозиты/кэш).'
        : 'Combined stack height equals SH_LFA_B — total share of population lacking the liquid financial buffer.'
      signal = ru
        ? 'Высокий верхний сегмент при низком нижнем характерен для стран с дорогим жильём в собственности и малым кэшем на руках: такие семьи чувствительны к ставкам и инфляции, как бедные.'
        : 'A tall upper segment above a modest base indicates house-rich, cash-poor households with high MPC and acute sensitivity to rate or price shocks.'
    } else if (pg === 'm14_liquid_coverage') {
      essence = ru
        ? 'Покрытие накопленного долга ликвидными активами (депозиты / долг, %): в ECB DWA и Fed DFA разбито по группам богатства; для Чехии и неевровых стран ЕС показан квартальный макроориентир nasq_10_f_bs (F2/F4, S14_S15).'
        : 'Liquid cash coverage of total debt (Deposits / Debt, %): split by wealth tier in ECB DWA & Fed DFA; non-DWA EU sovereigns (e.g. CZ) show quarterly nasq_10_f_bs (F2/F4, S14_S15).'
      anchor = ru
        ? 'Пунктирная линия 100% — паритет 1:1 (кэш покрывает весь долг группы).'
        : 'Dashed 100% line marks 1:1 parity where liquid cash covers total group debt.'
      signal = ru
        ? 'Падение ниже 100% у Bottom 50% и среднего класса (D6–D9 / 50–90%) показывает зависимость от текущего дохода при любом шоке занятости. Макроагрегат F2/F4 всегда оптимистичнее из-за концентрации депозитов в Top 10%.'
        : 'Readings below 100% for Bottom 50% or middle wealth tiers expose cash-flow vulnerability; aggregate F2/F4 masks Top-10% deposit concentration.'
    } else if (pg === 'm14_debt_stress_silc') {
      essence = ru
        ? 'Для ЕС — ежегодный EU-SILC: тяжёлая нагрузка выплат по долгу (ilc_mded05, условно среди заёмщиков) и неспособность оплатить внезапный расход (ilc_mdes04, все семьи) отдельно для не бедных (A_60) и бедных (B_60). Для США — доля дорогого потребкредита в долге (Fed DFA).'
        : 'For EU sovereigns: annual EU-SILC heavy debt burden (ilc_mded05, conditional on indebted HHs) and unexpected expense vulnerability (ilc_mdes04, all HHs) split by A_60 vs. B_60. For US: high-rate consumer credit share of debt (Fed DFA).'
      anchor = ru
        ? 'A_60 (>60% медианы дохода) изолирует финансовый стресс именно среднего класса и работающих домохозяйств вне черты бедности.'
        : 'A_60 (>60% of median income) isolates balance-sheet squeeze among non-poor working households.'
      signal = ru
        ? 'Рост тяжёлой нагрузки в A_60 или скачок неспособности покрыть внезапный расход подтверждают скрытое сжатие ликвидного буфера даже при стабильном Джини.'
        : 'Elevated A_60 heavy repayment burden or unexpected-expense stress confirms hidden liquidity compression even when income Gini looks flat.'
    } else if (pg === 'm14_arrears_tenure') {
      essence = ru
        ? 'Для ЕС — хвост реальных просрочек EU-SILC (любые ilc_mdes05, ипотека/аренда ilc_mdes06, потребкредиты ilc_mdes08) для B_60 и A_60. Для США — структура активов (неликвидное жильё против кэша и MMF).'
        : 'For EU sovereigns: EU-SILC payment arrears tail (total, mortgage/rent, consumer loans) across B_60 vs. A_60. For US: asset liquidity mix (illiquid real estate vs. deposits+MMF).'
      anchor = ru
        ? 'Сопоставление A_60 и B_60 выявляет бимодальную природу дефолтного стресса.'
        : 'Comparing A_60 vs. B_60 reveals bimodal repayment distress across income strata.'
      signal = ru
        ? 'Отрыв просрочек в B_60 по жилью и кредитам (в разы выше A_60) сигнализирует о кредитной ловушке и истощении сбережений в нижнем хвосте.'
        : 'Sharp divergence of B_60 arrears above A_60 signals acute distress and liquidity exhaustion at the bottom of the distribution.'
    } else {
      essence = ru
        ? 'Долговое плечо домохозяйств (долг / активы, %) по децилям богатства (ECB DWA: t₀ против t₁), группам Fed DFA для США либо волновой срез хвостов перекредитованности OECD WDD (DTA > 75%, DTI > 3×) для Чехии и неевровых стран.'
        : 'Household debt-to-assets leverage (%) by wealth decile (ECB DWA: t₀ vs. t₁), Fed DFA tiers (US), or OECD WDD tail-risk benchmarks (% indebted, DTA > 75%, DTI > 3×) for non-DWA sovereigns.'
      anchor = ru
        ? '75% — порог высокого плеча OECD; 100% — граница отрицательного чистого капитала (долги превышают активы).'
        : '75% marks the OECD high-leverage threshold; 100% marks negative net equity (liabilities exceed assets).'
      signal = ru
        ? 'Классическая асимметрия: у D1 плечо >100% из-за потребдолга без активов, у среднего класса пик ипотеки, а у D10 плечо минимально (~5%).'
        : 'Classic asymmetry: D1 exceeds 100% (uncollateralized debt), middle tiers carry mortgage peaks, and D10 sits near ~5%.'
    }
  } else {
    // Generic deterministic fallback for custom / ad-hoc charts
    essence = ru
      ? `Динамика показателя (${unit || chart.transform}) на календарной шкале.`
      : `Time-series trajectory (${unit || chart.transform}) across the selected horizon.`
    if (chart.renderer_hint === 'plot_difference') {
      anchor = ru ? 'Пересечение двух серий (A = B) — смена знака спреда.' : 'Crossover (A = B) marks regime sign change between the two series.'
      signal = ru ? 'Цветная заливка подчёркивает знак и ширину расхождения между первой и второй серией.' : 'Shaded ribbon highlights the magnitude and polarity of Series A minus Series B.'
    } else {
      anchor = ru
        ? 'Включите иконку Cues или слои Layers справа от графика для отображения порогов, полос ±1σ и структурных сдвигов.'
        : 'Use the right-side Layers / Cues controls to overlay historical bands, baselines, and structural breaks.'
      signal = ru
        ? 'Наведите курсор на график для просмотра точного значения, шага к предыдущему периоду (▲/▼) и синхронизации по времени.'
        : 'Hover any point to inspect exact values, period-over-period step change (▲/▼), and time-synced panels.'
    }
  }

  const lines: HowToReadLine[] = [
    { key: 'essence', label: lblWhat, text: essence },
    { key: 'anchor', label: lblAnchor, text: anchor },
    { key: 'signal', label: lblSignal, text: signal },
  ]

  const memoryHint = buildStationarityMemoryHint(matchedDiagnostics, ru)
  if (memoryHint) {
    lines.push({ key: 'memory', label: lblMemory, text: memoryHint })
  }

  return lines
}
