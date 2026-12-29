import type * as echarts from '@/charts/echarts/echarts'
import type { ChartPayload, ChartReadingCue } from '@/api/reports'

export interface ResolvedVisualCue {
  yPoleHigh?: string
  yPoleLow?: string
  xPoleHigh?: string
  xPoleLow?: string
  /** [topLeft, topRight, bottomLeft, bottomRight] for XY quadrant scatter charts */
  quadrantLabels?: [string, string, string, string]
  forecastSplitLabel?: string
}

function isRussianChart(chart: ChartPayload): boolean {
  return /[А-Яа-яЁё]/.test(`${chart.title || ''} ${chart.subtitle || ''}`)
}

function matchesModule(skill: string, pg: string, modNum: number): boolean {
  const re = new RegExp(`(?:^|[^a-z0-9])m${modNum}(?:$|[^0-9])`, 'i')
  return re.test(skill) || re.test(pg)
}

function detectDeterministicReadingCue(chart: ChartPayload): ResolvedVisualCue | null {
  const explicit: ChartReadingCue | null | undefined = chart.reading_cue
  if (explicit) {
    const q = explicit.quadrant_labels
    const quadTuple: [string, string, string, string] | undefined =
      Array.isArray(q) && q.length >= 4
        ? [q[0] ?? '', q[1] ?? '', q[2] ?? '', q[3] ?? '']
        : undefined
    const hasAny =
      Boolean(explicit.y_pole_high) ||
      Boolean(explicit.y_pole_low) ||
      Boolean(explicit.x_pole_high) ||
      Boolean(explicit.x_pole_low) ||
      Boolean(quadTuple)
    if (hasAny) {
      return {
        yPoleHigh: explicit.y_pole_high || undefined,
        yPoleLow: explicit.y_pole_low || undefined,
        xPoleHigh: explicit.x_pole_high || undefined,
        xPoleLow: explicit.x_pole_low || undefined,
        quadrantLabels: quadTuple,
        forecastSplitLabel: chart.forecast_start
          ? isRussianChart(chart)
            ? '◀ Факт | Прогноз ▶'
            : '◀ Fact | Forecast ▶'
          : undefined,
      }
    }
  }

  const ru = isRussianChart(chart)
  const skill = (chart.generated_by_skill || '').toLowerCase()
  const pg = (chart.panel_group || '').toLowerCase()
  const title = (chart.title || '').toLowerCase()
  const unit = (chart.unit || '').trim().toLowerCase()
  const isScatter =
    chart.chart_type === 'scatter' ||
    chart.series.some((s) => s.type === 'scatter' && Boolean(s.x_data?.length))
  const isHeatmap =
    chart.chart_type === 'heatmap' ||
    (chart.series.length > 0 && chart.series.every((s) => s.type === 'heatmap'))

  if (isHeatmap) {
    return null
  }

  // Scatter XY Phase-Space Quadrants (M9.2 Fiscal Cyclicality, M11.2 Beveridge Curve & M13.1 Lorenz Curve)
  if (isScatter) {
    if (chart.renderer_hint === 'lorenz_curve') {
      return {
        yPoleHigh: ru
          ? '↗ Ближе к линии 45° = более равное распределение'
          : '↗ Closer to 45° line = more equal income distribution',
        yPoleLow: ru
          ? '↘ Глубже прогиб вниз = сильнее расслоение доходов'
          : '↘ Deeper bow below 45° = higher income concentration',
      }
    }
    if (
      matchesModule(skill, pg, 9) ||
      skill.includes('cofog') ||
      title.includes('cyclicality') ||
      title.includes('цикличн') ||
      title.includes('impulse') ||
      title.includes('импульс')
    ) {
      return {
        quadrantLabels: ru
          ? [
              '↖ Антициклический стимул (спад + стимул)',
              '↗ Проциклический разгон (бум + стимул)',
              '↙ Проциклическое сжатие (спад + экономия)',
              '↘ Антициклическая консолидация (бум + экономия)',
            ]
          : [
              '↖ Counter-cyclical stimulus (slump + easing)',
              '↗ Pro-cyclical overheating (boom + easing)',
              '↙ Pro-cyclical austerity (slump + consolidation)',
              '↘ Counter-cyclical consolidation (boom + saving)',
            ],
      }
    }

    if (
      matchesModule(skill, pg, 11) ||
      title.includes('beveridge') ||
      title.includes('беверидж') ||
      title.includes('vacanc') ||
      title.includes('ваканс')
    ) {
      return {
        quadrantLabels: ru
          ? [
              '↖ Дефицит кадров / перегрев (мало U, много V)',
              '↗ Структурный сдвиг кривой (высокие U и V)',
              '↙ Застойный рынок труда',
              '↘ Циклический спад спроса (много U, мало V)',
            ]
          : [
              '↖ Tight labor market / overheating (low U, high V)',
              '↗ Structural mismatch shift (high U & high V)',
              '↙ Subdued turnover',
              '↘ Cyclical demand slack (high U, low V)',
            ],
      }
    }

    return {
      yPoleHigh: ru ? '↑ Выше по оси Y' : '↑ Higher Y regime',
      yPoleLow: ru ? '↓ Ниже по оси Y' : '↓ Lower Y regime',
    }
  }

  const forecastSplitLabel = chart.forecast_start
    ? ru
      ? '◀ Факт | Прогноз ▶'
      : '◀ Fact | Forecast ▶'
    : undefined

  // M1: RGDI vs Real GDP & Terms of Trade
  if (matchesModule(skill, pg, 1) || skill === 'rgdi') {
    if (title.includes('rgdi') || title.includes('ввд') || chart.renderer_hint === 'plot_difference') {
      return {
        yPoleHigh: ru
          ? '↑ RGDI > ВВП: выигрыш покупательной способности от внешней торговли'
          : '↑ RGDI > GDP: Terms-of-trade purchasing power windfall',
        yPoleLow: ru
          ? '↓ RGDI < ВВП: утечка реального дохода через удорожание импорта'
          : '↓ RGDI < GDP: Real income drain via import price squeeze',
        forecastSplitLabel,
      }
    }
    if (title.includes('terms of trade') || title.includes('tot') || title.includes('условия торгов')) {
      return {
        yPoleHigh: ru ? '↑ Выше 100: экспорт дорожает быстрее импорта' : '↑ Above 100: Export prices outpace imports',
        yPoleLow: ru ? '↓ Ниже 100: импорт дорожает быстрее экспорта' : '↓ Below 100: Import cost shock erodes ToT',
        forecastSplitLabel,
      }
    }
  }

  // M2: Conflict Inflation & Pass-Through IRF
  if (matchesModule(skill, pg, 2)) {
    if (title.includes('irf') || title.includes('импульс') || title.includes('pass-through') || title.includes('перенос')) {
      return {
        yPoleHigh: ru ? '↑ > 0: инфляционный перенос шока PPI в потребительские цены' : '↑ > 0: Positive PPI cost pass-through into CPI',
        yPoleLow: ru ? '↓ ≈ 0: затухание импульса (доверительный коридор пересекает 0)' : '↓ ≈ 0: Shock dissipation (CI spans zero)',
      }
    }
    return {
      yPoleHigh: ru ? '↑ Разгон внутренней инфляции издержек / маржи' : '↑ Domestic cost / profit-margin inflation pressure',
      yPoleLow: ru ? '↓ Дезинфляционное сжатие вкладов' : '↓ Disinflationary compression',
      forecastSplitLabel,
    }
  }

  // M3: Adjusted Labor Share (ALS vs NWS)
  if (matchesModule(skill, pg, 3)) {
    if (title.includes('wedge') || title.includes('клин') || title.includes('самозанят')) {
      return {
        yPoleHigh: ru ? '↑ Высокая доля самозанятых расширяет разрыв ALS − NWS' : '↑ Larger self-employment widens ALS − NWS wedge',
        yPoleLow: ru ? '↓ Преобладание наёмного штата (ALS близка к NWS)' : '↓ Salaried workforce dominates (narrow wedge)',
      }
    }
    return {
      yPoleHigh: ru ? '↑ Сдвиг распределения дохода в пользу труда (сжатие маржи)' : '↑ Income share shifting toward labor (margin squeeze)',
      yPoleLow: ru ? '↓ Сдвиг дохода в пользу капитала и прибыли' : '↓ Income share shifting toward capital / profits',
    }
  }

  // M4: Wynn Godley Sectoral Balances & Debt Snowball
  if (matchesModule(skill, pg, 4)) {
    if (title.includes('snowball') || title.includes('снежн') || title.includes('долг') || title.includes('debt')) {
      return {
        yPoleHigh: ru ? '↑ > 0: рост долговой нагрузки к ВВП (дефицит или r > g)' : '↑ > 0: Rising debt-to-GDP ratio (deficit or r > g)',
        yPoleLow: ru ? '↓ < 0: размывание госдолга ростом номинального ВВП (g > r)' : '↓ < 0: Nominal growth eroding debt ratio (g > r)',
        forecastSplitLabel,
      }
    }
    return {
      yPoleHigh: ru ? '↑ > 0: чистое кредитование (сектор накапливает фин. активы)' : '↑ > 0: Net lending surplus (sector accumulates assets)',
      yPoleLow: ru ? '↓ < 0: чистое заимствование (сектор наращивает обязательства)' : '↓ < 0: Net borrowing deficit (Gov + Priv + RoW ≡ 0)',
      forecastSplitLabel,
    }
  }

  // M5: Biggs Credit Impulse & Minsky Housing Valuation
  if (matchesModule(skill, pg, 5)) {
    if (unit === 'σ' || title.includes('engle') || title.includes('энгл') || title.includes('коинтегр')) {
      return {
        yPoleHigh: ru ? '↑ > +1.5σ: перегрев цен на жильё относительно фундаментальных зарплат' : '↑ > +1.5σ: Housing overvaluation stretch vs wages',
        yPoleLow: ru ? '↓ < −1.5σ: недооценка жилья относительно доходов' : '↓ < −1.5σ: Housing undervaluation vs wage anchor',
      }
    }
    if (title.includes('pti') || title.includes('ptr') || title.includes('minsky') || title.includes('жиль')) {
      return {
        yPoleHigh: ru ? '↑ Выше 100: рост PTI / аннуитетной ипотечной нагрузки (Annuity-PTI)' : '↑ Above 100: Rising PTI & annuity mortgage burden (Annuity-PTI)',
        yPoleLow: ru ? '↓ Ниже 100: улучшение ценовой / кредитной доступности жилья' : '↓ Below 100: Improving housing & debt-service affordability',
      }
    }
    return {
      yPoleHigh: ru ? '↑ > 0: положительный кредитный импульс (ускорение нового кредита)' : '↑ > 0: Positive credit impulse (flow accelerating)',
      yPoleLow: ru ? '↓ < 0: кредитное торможение (делевериджинг частного сектора)' : '↓ < 0: Credit drag / private-sector deleveraging',
    }
  }

  // M6: Yield Curve Slope, Taylor Rule & Fisher Real Rate
  if (matchesModule(skill, pg, 6) || skill === 'yield_curve_spread' || skill === 'real_rates_fisher') {
    if (title.includes('10y') || title.includes('slope') || title.includes('наклон') || skill === 'yield_curve_spread') {
      return {
        yPoleHigh: ru ? '↑ > 0: нормальный наклон кривой (премия за срок, стимул кредитования)' : '↑ > 0: Normal upward-sloping curve (positive term premium)',
        yPoleLow: ru ? '↓ < 0: инверсия кривой (10Y < 3M — рестрикция и риск рецессии)' : '↓ < 0: Yield curve inversion (10Y < 3M recession warning)',
      }
    }
    if (title.includes('taylor') || title.includes('тейлор')) {
      return {
        yPoleHigh: ru ? '↑ Ставка выше Тейлора: жёсткая (рестриктивная) позиция ЦБ' : '↑ Policy > Taylor: Restrictive / hawkish monetary stance',
        yPoleLow: ru ? '↓ Ставка ниже Тейлора: мягкая (стимулирующая) позиция ЦБ' : '↓ Policy < Taylor: Accommodative monetary stance',
      }
    }
    return {
      yPoleHigh: ru ? '↑ > 0%: положительная Ex-Post реальная ставка Фишера (сдерживание спроса)' : '↑ > 0%: Positive ex-post Fisher real rate (restrictive)',
      yPoleLow: ru ? '↓ < 0%: отрицательная Ex-Post реальная ставка (эрозия сбережений инфляцией)' : '↓ < 0%: Negative ex-post real rate (financial repression / stimulus)',
    }
  }

  // M7: Cycle Activity Index (CAI) & Markov Contraction Probability
  if (matchesModule(skill, pg, 7)) {
    if (title.includes('markov') || title.includes('марков') || title.includes('probabilit') || title.includes('вероятност')) {
      return {
        yPoleHigh: ru ? '↑ ≥ 0.50: режим макроэкономического сжатия / рецессии' : '↑ ≥ 0.50: Markov contraction / recession regime active',
        yPoleLow: ru ? '↓ < 0.50: режим устойчивого расширения деловой активности' : '↓ < 0.50: Expansion regime (low contraction odds)',
      }
    }
    return {
      yPoleHigh: ru ? '↑ > 0σ: деловая активность выше тренда (фаза подъёма)' : '↑ > 0σ: Above-trend real activity pulse (expansion)',
      yPoleLow: ru ? '↓ < 0σ: синхронное охлаждение промпроизводства, розницы и труда' : '↓ < 0σ: Below-trend activity slowdown / contraction',
    }
  }

  // M8: REER-ULC Competitiveness & BoP Primary Income
  if (matchesModule(skill, pg, 8) || skill.includes('competitiveness')) {
    if (chart.spread_polarity === 'lower_good' || title.includes('ulc') || title.includes('reer')) {
      return {
        yPoleHigh: ru ? '↑ Выше ориентира: удорожание издержек труда (потеря ценовой конкуренции)' : '↑ Above peer: Domestic unit labor costs rising faster (erosion)',
        yPoleLow: ru ? '↓ Ниже ориентира: выигрыш в конкурентоспособности по издержкам' : '↓ Below peer: Cost-competitiveness advantage vs benchmark',
      }
    }
    return {
      yPoleHigh: ru ? '↑ > 0: приток доходов от национальных активов за рубежом / профицит' : '↑ > 0: Foreign asset income inflow / external surplus',
      yPoleLow: ru ? '↓ < 0: первичный отток дивидендов и доходов нерезидентов (IN1)' : '↓ < 0: Primary income / FDI dividend outflow debit (IN1)',
    }
  }

  // M9: 3-Basket COFOG Fiscal Structure
  if (matchesModule(skill, pg, 9) || skill.includes('cofog')) {
    return {
      yPoleHigh: ru ? '↑ Рост доли госрасходов в ВВП (проверьте долю потенциала vs трансфертов)' : '↑ Higher public spending share of GDP (check growth vs overhead)',
      yPoleLow: ru ? '↓ Более компактный бюджет относительно ВВП' : '↓ Smaller general government footprint (% GDP)',
    }
  }

  // M10: Solow Growth Accounting & Old-Age Dependency Ceiling
  if (matchesModule(skill, pg, 10) || skill.includes('solow')) {
    if (chart.forecast_start || title.includes('dependenc') || title.includes('демограф') || title.includes('нагрузк')) {
      return {
        yPoleHigh: ru ? '↑ Выше коэффициент: больше пенсионеров на 100 трудоспособных (демограф. тормоз)' : '↑ Higher ratio: More retirees per 100 workers (fiscal & labor drag)',
        yPoleLow: ru ? '↓ Ниже коэффициент: благоприятное демографическое окно' : '↓ Lower ratio: Favorable working-age demographic support',
        forecastSplitLabel,
      }
    }
    return {
      yPoleHigh: ru ? '↑ > 0 п.п.: вклад капитала, труда и TFP в рост реального ВВП' : '↑ > 0 pp: Capital, labor & TFP contributions lifting real GDP',
      yPoleLow: ru ? '↓ < 0 п.п.: фактор тормозит потенциальный выпуск (отток труда / падение TFP)' : '↓ < 0 pp: Factor dragging potential growth (shrinking labor / TFP)',
      forecastSplitLabel,
    }
  }

  // M11: Hidden Labor Slack (Hours vs Headcount & Extended Slack)
  if (matchesModule(skill, pg, 11)) {
    if (chart.renderer_hint === 'plot_difference' || title.includes('hours') || title.includes('часы')) {
      return {
        yPoleHigh: ru ? '↑ Часы > Занятость: сверхурочная загрузка (предвестник найма)' : '↑ Hours > Headcount: Overtime utilization (hiring lead signal)',
        yPoleLow: ru ? '↓ Часы < Занятость: скрытое придерживание кадров (урезание смен до увольнений)' : '↓ Hours < Headcount: Labor hoarding (hours cut ahead of layoffs)',
      }
    }
    return {
      yPoleHigh: ru ? '↑ Высокий скрытый резерв труда (неполная занятость + отчаявшиеся)' : '↑ Elevated broader labor underutilization slack',
      yPoleLow: ru ? '↓ Исчерпание свободного резерва рабочей силы' : '↓ Depleted labor reserve / tight employment',
    }
  }

  // M12: Tax Wedge, Firm-Size Productivity Cliff & Corporate EATR
  if (matchesModule(skill, pg, 12)) {
    if (title.includes('size') || title.includes('размер') || title.includes('масштаб') || title.includes('карлик')) {
      return {
        yPoleHigh: ru ? '↑ Выше 250+=100: высокая выработка / концентрация штата в крупных фирмах' : '↑ Closer to 250+=100: Strong scale productivity & large-firm share',
        yPoleLow: ru ? '↓ Разрыв у 1–9 чел.: штраф за мелкотоварность («ловушка микрофирм»)' : '↓ Micro-firm gap (1–9): Scale productivity penalty dragging TFP',
      }
    }
    if (title.includes('eatr') || title.includes('emtr') || title.includes('корпоратив')) {
      return {
        yPoleHigh: ru ? '↑ Высокое налоговое трение на новый инвестиционный капитал' : '↑ Higher effective tax burden on new capital investment',
        yPoleLow: ru ? '↓ Конкурентный налоговый режим для реинвестирования прибыли' : '↓ Competitive capital tax regime attracting capex',
      }
    }
    return {
      yPoleHigh: ru ? '↑ Высокий налоговый клин (>42–45% стимулирует уход в B2B / ИП)' : '↑ Heavy labor tax wedge (>42–45% incentivizes B2B contractor shift)',
      yPoleLow: ru ? '↓ Умеренная нагрузка на фонд оплаты штатного труда' : '↓ Moderate payroll tax wedge on salaried employment',
    }
  }

  // M13: Household Income Inequality, Deciles, Palma Strata & Gini
  if (matchesModule(skill, pg, 13)) {
    if (pg === 'm13_redistribution') {
      return {
        yPoleHigh: ru
          ? '↑ Верхняя линия: первичное рыночное неравенство до пенсий и пособий'
          : '↑ Top line: primary market inequality before pensions & transfers',
        yPoleLow: ru
          ? '↓ Нижний столбец: располагаемый Джини после бюджетного выравнивания'
          : '↓ Base bar: post-transfer disposable Gini after fiscal compression',
      }
    }
    if (pg === 'm13_housing_burden' || pg === 'm13_blindspots') {
      return {
        yPoleHigh: ru
          ? '↑ Выше: острая жилищная перегрузка (>40% дохода уходит на жильё)'
          : '↑ Higher: acute housing overburden (>40% of income spent on housing)',
        yPoleLow: ru
          ? '↓ Ниже: защищённость собственников жилья без долговой нагрузки'
          : '↓ Lower: sheltered housing cost burden for debt-free owners',
      }
    }
    if (pg === 'm13_strata') {
      return {
        yPoleHigh: ru
          ? '↑ Top 10% выше Bottom 40%: поляризация Палмы > 1.0× в пользу верхушки'
          : '↑ Top 10% above Bottom 40%: Palma > 1.0× top-heavy polarization',
        yPoleLow: ru
          ? '↓ Bottom 40% выше Top 10%: Палма < 1.0× (широкая доля нижних 40%)'
          : '↓ Bottom 40% above Top 10%: Palma < 1.0× (broader lower-tail share)',
      }
    }
    if (
      pg === 'm13_deciles' ||
      title.includes('decile') ||
      title.includes('bracket') ||
      title.includes('децил') ||
      title.includes('квинтил') ||
      title.includes('доходным групп') ||
      title.includes('доли доходов')
    ) {
      return {
        yPoleHigh: ru
          ? '↑ Выше 10%: группа концентрирует непропорционально высокую долю дохода'
          : '↑ Above 10%: bracket captures outsized share of aggregate income',
        yPoleLow: ru
          ? '↓ Ниже 10%: сжатая доля дохода нижних групп домохозяйств'
          : '↓ Below 10%: compressed income share in lower household brackets',
      }
    }
    return {
      yPoleHigh: ru
        ? '↑ Выше Джини: сильнее концентрация располагаемых доходов'
        : '↑ Higher Gini: steeper disposable income concentration',
      yPoleLow: ru
        ? '↓ Ниже Джини: более равномерное распределение располагаемых доходов'
        : '↓ Lower Gini: more even post-transfer income distribution',
    }
  }

  // M14: Household Debt, Liquidity Buffers & Hand-to-Mouth Fragility
  if (matchesModule(skill, pg, 14)) {
    if (pg === 'm14_htm_decomposition') {
      return {
        yPoleHigh: ru
          ? '↑ Выше: больше доля людей без ликвидного кэш-буфера (HtM)'
          : '↑ Higher: larger share lacking a liquid cash buffer (HtM)',
        yPoleLow: ru
          ? '↓ Нижний сегмент: бедные по чистому богатству (SH_NW_B)'
          : '↓ Base segment: net-wealth poor (SH_NW_B)',
      }
    }
    if (pg === 'm14_liquid_coverage') {
      return {
        yPoleHigh: ru
          ? '↑ Выше 100%: депозиты перекрывают накопленный долг'
          : '↑ Above 100%: liquid cash deposits exceed total debt',
        yPoleLow: ru
          ? '↓ Ниже 100%: кэша не хватает для погашения долга'
          : '↓ Below 100%: cash deposits fall short of total debt',
      }
    }
    if (pg === 'm14_debt_stress_silc' || pg === 'm14_arrears_tenure') {
      return {
        yPoleHigh: ru
          ? '↑ Выше: острее долговое давление / неликвидность баланса'
          : '↑ Higher: sharper repayment stress / asset illiquidity',
        yPoleLow: ru
          ? '↓ Ниже: устойчивый буфер и низкие просрочки'
          : '↓ Lower: stronger buffer & muted arrears',
      }
    }
    return {
      yPoleHigh: ru
        ? '↑ >75% / >100%: высокое плечо / отрицательный капитал'
        : '↑ >75% / >100%: high leverage / negative net equity',
      yPoleLow: ru
        ? '↓ Ниже: консервативное долговое плечо'
        : '↓ Lower: conservative balance-sheet leverage',
    }
  }

  // Generic Fallback Cues for Custom Reports (Spread Polarity, Z-Score, Zero-Crossing)
  if (chart.renderer_hint === 'plot_difference') {
    if (chart.spread_polarity === 'lower_good') {
      return {
        yPoleHigh: ru ? '↑ Серия A выше B (неблагоприятное отклонение)' : '↑ Series A above B (adverse cost / risk spread)',
        yPoleLow: ru ? '↓ Серия A ниже B (благоприятное отклонение)' : '↓ Series A below B (favorable spread)',
        forecastSplitLabel,
      }
    }
    if (chart.spread_polarity === 'higher_good') {
      return {
        yPoleHigh: ru ? '↑ Серия A превышает ориентир B (положительный спред)' : '↑ Series A exceeds benchmark B (positive spread)',
        yPoleLow: ru ? '↓ Серия A отстаёт от ориентира B (отрицательный спред)' : '↓ Series A trails benchmark B (negative spread)',
        forecastSplitLabel,
      }
    }
  }

  if (unit === 'σ' || chart.transform.includes('zscore')) {
    return {
      yPoleHigh: ru ? '↑ > +1.5σ: статистически повышенный режим относительно истории' : '↑ > +1.5σ: Statistically elevated regime vs historical norm',
      yPoleLow: ru ? '↓ < −1.5σ: статистически подавленный режим относительно истории' : '↓ < −1.5σ: Statistically depressed regime vs historical norm',
      forecastSplitLabel,
    }
  }

  if (forecastSplitLabel) {
    return { forecastSplitLabel }
  }

  return null
}

export function canShowVisualCues(chart: ChartPayload): boolean {
  if (detectDeterministicReadingCue(chart) !== null) return true
  return Boolean(chart.annotations?.some((a) => a.cue_only))
}

export function applyVisualCuesToOption(
  option: echarts.EChartsOption,
  chart: ChartPayload,
  opts: { showCues?: boolean; isLightbox?: boolean } = {},
): echarts.EChartsOption {
  if (!opts.showCues) {
    return option
  }

  const cue = detectDeterministicReadingCue(chart)
  if (!cue) {
    return option
  }

  const isLightbox = Boolean(opts.isLightbox)
  const fontSize = isLightbox ? 10.5 : 9.5
  const maxTextLen = isLightbox ? 68 : 52
  const clip = (s: string): string =>
    s.length > maxTextLen ? `${s.slice(0, maxTextLen - 1).trimEnd()}…` : s

  const rawGrid = Array.isArray(option.grid) ? option.grid[0] : option.grid
  const topPx =
    typeof rawGrid?.top === 'number' ? rawGrid.top + 6 : isLightbox ? 52 : 44
  const bottomPx =
    typeof rawGrid?.bottom === 'number' ? rawGrid.bottom + 24 : isLightbox ? 42 : 36
  const leftPx = isLightbox ? 62 : 52
  const rightPx = isLightbox ? 34 : 24

  const pillStyle = (text: string, color = '#52524e') => ({
    text: clip(text),
    fontFamily: 'IBM Plex Mono',
    fontSize,
    fontWeight: 500,
    fill: color,
    backgroundColor: 'rgba(255, 255, 255, 0.86)',
    borderColor: 'rgba(217, 217, 214, 0.65)',
    borderWidth: 0.75,
    borderRadius: 2,
    padding: [2, 5],
  })

  const graphics: Record<string, unknown>[] = []

  if (cue.quadrantLabels) {
    const [tl, tr, bl, br] = cue.quadrantLabels
    if (tl) {
      graphics.push({
        type: 'text',
        left: leftPx,
        top: topPx,
        z: 15,
        silent: true,
        style: pillStyle(tl, '#1f5aa6'),
      })
    }
    if (tr) {
      graphics.push({
        type: 'text',
        right: rightPx,
        top: topPx,
        z: 15,
        silent: true,
        style: pillStyle(tr, '#9e331c'),
      })
    }
    if (bl) {
      graphics.push({
        type: 'text',
        left: leftPx,
        bottom: bottomPx + 8,
        z: 15,
        silent: true,
        style: pillStyle(bl, '#6b6b68'),
      })
    }
    if (br) {
      graphics.push({
        type: 'text',
        right: rightPx,
        bottom: bottomPx + 8,
        z: 15,
        silent: true,
        style: pillStyle(br, '#156551'),
      })
    }
  } else {
    if (cue.yPoleHigh) {
      graphics.push({
        type: 'text',
        left: leftPx,
        top: topPx,
        z: 15,
        silent: true,
        style: pillStyle(cue.yPoleHigh),
      })
    }
    if (cue.yPoleLow) {
      graphics.push({
        type: 'text',
        left: leftPx,
        bottom: bottomPx,
        z: 15,
        silent: true,
        style: pillStyle(cue.yPoleLow),
      })
    }
  }

  if (cue.forecastSplitLabel) {
    graphics.push({
      type: 'text',
      right: rightPx,
      top: topPx,
      z: 15,
      silent: true,
      style: pillStyle(cue.forecastSplitLabel, '#4a4a48'),
    })
  }

  if (graphics.length === 0) {
    return option
  }

  const existingGraphic = Array.isArray(option.graphic)
    ? option.graphic
    : option.graphic
      ? [option.graphic]
      : []

  return {
    ...option,
    graphic: [...existingGraphic, ...graphics] as echarts.EChartsOption['graphic'],
  }
}
