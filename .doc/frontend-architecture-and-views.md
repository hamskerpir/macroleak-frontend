# Архитектура фронтенда, вьюхи и графический стек (`/Users/pomo/proj/macro`)

## 1. Маршрутизация и оболочка (`src/router/index.ts`, `src/App.vue`)

| Путь | Имя | Компонент | Назначение |
| :--- | :--- | :--- | :--- |
| `/` (`/desk` redirect) | `desk` | `MacroDeskView.vue` | Мультиколоночный рабочий стол `0-LLM` плейбуков `M0`–`M13` (`?s=...` с сохранением `peers`/`params`, `Sync Crosshair`, `Sync Horizon & Rebase`, `Lock Y`, мульти-пиры, `Model Parameters` + `Spec Diff A/B`). |
| `/countries` | `countries` | `CountryDossierView.vue` | 360° суверенный профиль по 26 странам (`Scorecard & Corridors`, `Macro Phase Quadrants`, `Bilateral Trade & GVC`, `Cross-Country Panel Compare` + $\sigma/\beta$-конвергенция). |
| `/models` | `models` | `ModelLabView.vue` | `0-LLM` лаборатория эконометрических моделей (`SVAR`, `Jordà LP-IRF`, `State-Dependent LP`, `GLP Minnesota BVAR`, `Panel FE/RE/CRE/DiD`, `DFM Nowcast`, `Structural Counterfactual`) с синхронным `Compare Spec A vs B` и 4-панельной диагностикой остатков `ResidualDiagnosticsQuad.vue`. |
| `/lab` | `lab` | `HypothesisLabView.vue` | Конструктор формальных статистических тестов $H_0/H_1$ с pre-flight гардом, сессионным леджером множественного тестирования (`Holm FWER`, `BH FDR`, `Romano-Wolf`) и анализатором винтажных ревизий (`News vs. Noise` + треугольники ревизий). |
| `/dossier` | `dossier` | `DossierView.vue` | Broadsheet-сборка закреплённых графиков и цитат ЦБ (`useDossier.ts`), экспорт в Print / Markdown / единый `.py`-скрипт `MacroClient`. |
| `/feed` | `feed` | `FeedView.vue` | Лента 8 институциональных источников ЦБ (`ECB`, `Fed`, `BIS`, `CNB`, `OECD`, `BoE`, `SNB`, `NBP`) с бейджами стран, 1-click переходом в `M0`–`M13` и иконкой закрепления `AppPinButton`. |
| `/reference` | `reference` | `ReferenceView.vue` | 4-вкладочный справочник (`Concepts` с `Copy Python`, `Playbooks`, `Coverage Matrix 26×12`, `Models & Tests` с 20 паспортами моделей/тестов включая Wave 2–3 `SVAR`, `LP-IRF`, `GLP BVAR`, `Panel FE/RE/DiD`, `Pesaran CD/CIPS`, `DFM Nowcast`, `Vintages News-vs-Noise` + 8 анти-паттернов). |
| `/usage` | `usage` | `UsageView.vue` | Панель `Ops`: свежесть и лимиты 18 коннекторов (включая `nbp`), `FREQUENCY_TTLS`, S3-кэш + винтажи + надёжность навыков (`/api/ops/freshness`, `/api/cache/stats`) и вторичный бюджет токенов (`/api/usage`). |
| `/:pathMatch(.*)*` | `not-found` | `NotFoundView.vue` | Карточка 404. |

- **Верхняя панель (`App.vue`, `h-11` / `44px`):** компактная навигация — `<MacroleakBrand>` + основная вкладка `Workbench` и выпадающее меню `Others ▾` (`Countries`, `Models`, `Lab`, `Dossier [N]`, `Feed`, `Reference`); справа глобальная кнопка `f(x) Algebra` (`FormulaEvalModal.vue` через `useAlgebraModal.ts`), переключатель темы (`Light` / `Dark`) и `Ops` (`/usage`). Иконка сайта `public/favicon.svg` имеет прозрачный фон с адаптацией `prefers-color-scheme`, а во время фоновых обновлений все экраны используют вуаль размытия `AppUpdatingStage.vue`.

---

## 2. Существующие вкладки (`src/views/`)

### 2.1 `MacroDeskView.vue` + `WorkbenchSidebar.vue` + `ReportColumn.vue` + `ReportLineagePanel.vue`
- **Slide-deck:** горизонтальный ряд до 4 колонок `ReportColumn.vue`, разделённых `5px` штриховкой `.ml-column-hatch`, с drag-and-drop переупорядочиванием, кнопкой `+` справа, LRU-кэшем отчётов (`MAX_CACHED_REPORTS = 24`) и синхронизацией слайдов в `?s=`.
- **3 состояния `ReportColumn.vue`:** (1) Навигатор плейбуков `M0`–`M13` + 1-кликовая карточка сравнения; (2) Загрузка/ретрай сохранённого отчёта; (3) Chart-first стек (`FIG. 01..NN`, inline `AppBadge` диагностики `I(0)`/`I(1)`/`I(2)`/`N breaks`, поповер `[i]`, экспорт `[↓]`, лайтбокс `[⤢]`) + `<ReportLineagePanel>` внизу.
- **`M0` Drilldown (`handleDrilldownPlaybook`):** клик по ячейке теплокарты `M0` открывает целевой плейбук в соседней колонке.
- **`ReportLineagePanel.vue`:** сворачиваемые секции `Notes`, `Datasets` (`<QueryArgsTable>`, кнопка `Download CSV`), `Methodology & Lineage`, `Analytical Skills`, `Series Diagnostics`.

### 2.2 `FeedView.vue`, `ReferenceView.vue`, `UsageView.vue`
- **`FeedView.vue`:** фильтры по источнику и категории (`Policy`, `Forecast`, `Speech`, `Research`), ленивый перевод топ-20 записей на `RU` (`POST /api/feed/translate`).
- **`ReferenceView.vue`:** вкладки `Concepts` (`.ml-table` с фильтрами по категории/источнику и раскрытием `Upstream bindings`) и `Playbooks` (ссылки в `/?playbook=...`).
- **`UsageView.vue`:** 6-колоночная сводка токенов + `UsageMeter` + `220px` ECharts stacked bar chart + квоты + модели + S3 `ObjectStore` телеметрия (`hit rate`, `304`, `stale rescues`, `circuit breaker`).

---

## 3. Графический стек и экспорт

- **ECharts 6 (`src/charts/echarts/`):** `buildOption.ts` (`prepareChartForView`, `buildChartOption`, `computeCartesianAxis0RawExtent`, `yAxisDomainOverride`, зажим `max = 100` для 100%-ных композиционных стеков, префиксные метки осей `[L]`/`[R]` в легенде и режим `renderer_hint === 'lorenz_curve'` внутри XY-архетипа с точными осями `0..100%`, узлами только на фокусной кривой `t₁`, `markLine`-аннотациями и тултипом `Bottom X% → Y% / Top (100−X)% → (100−Y)%`), `themeOption.ts` (поддержка приглушённого `role === 'baseline'` для нестековых столбцов), кастомные серии `customSeries.ts` (`macroBandRibbon`, концентрические веера `fan_chart` `50/80/95%`, `macroDifferenceRibbon`, бухгалтерский мост `macroWaterfallBridge` со ступенчатыми коннекторами), календарный `timeAxis.ts` + кросс-частотная синхронизация курсора (`matchCalendarCategoryIndex`, `GLOBAL_TIME_SYNC_GROUP`), `smartTooltip.ts` (`FACT`/`FORECAST`, интервалы веера `50/80/95%`, `▲`/`▼`, спред, фильтрация тавтологии `Σ = 100%`), `visualCues.ts` и `howToRead.ts` (подсказки и `[i]`-гиды для всех 6 одноосевых панелей `M13`: `m13_lorenz`, `m13_deciles`, `m13_strata`, `m13_metrics`, `m13_redistribution`, `m13_housing_burden`).
- **Observable Plot SVG (`ObservablePlotChart.vue`):** режимы `plot_standard`, `plot_difference`, `plot_facets`, `plot_irf` (блокируется через `plotCompat.ts` для heatmap/scatter/незаслоённой правой оси).
- **`ChartLayersControl.vue`:** вертикальная `28px` рельса (`layout="rail"`) или горизонтальная панель в `ChartLightboxModal.vue`; пресеты (`Clean`, `Dispersion`, `Stationarity Dual-View`, `Vol & Drawdown`, `Full Diagnostics`), `Rebase to 100`, `2-Line Spread Shading`, взаимное исключение правой оси (`y_axis_index === 1`), `EC`/`SVG`, `5Y/10Y/Max`.
- **Экспорт:** `PNG 2×`, `SVG Vector` (с заголовком и источником), `CSV` (UTF-8 BOM `\uFEFF`, уважает zoom/rebase/видимые слои) — скачивание и копирование в буфер.

---

## 4. Реализованные в Wave 1 возможности и точки для Wave 2–3

1. **Закрыто в Wave 1:** вывод `ChartPayload.python_snippet` (`ChartLightboxModal`, меню `[↓]`, `ReportLineagePanel`, `DossierView`), подключение `auditPlaybookReport()` (`Deterministic 0-LLM` / `Editorial`), `Sync Crosshair` + `Sync Horizon & Rebase` (со строгой проверкой единой базовой даты `commonBaseIdx >= 0` для `Rebase 100` и синхронизацией `panel_group`), удаление мёртвого кода `draft`/`submit`, 19-польный `SeriesDiagnosticSummary` с `(ct)` `p-values` для `Trend I(0)` и границами KPSS (`≤0.01`/`≥0.10`), вкладка `/dossier`, 4-вкладочный `ReferenceView` (`Coverage Matrix`, `Models & Tests`), обогащённый `FeedView` и `Ops`-панель.
2. **Закрыто в Wave 2:** мульти-селектор корзины `Peers` (`M0/M8/M11/M12`) с региональными пресетами, полоса `Model Parameters` (`M2/M6/M7/M10`) + 1-кликовый `Spec Diff (A/B)`, горизонто-зависимый замок шкалы `Lock Y` между колонками, сохранение `peers` и `params` в `?s=`, кастомные ECharts-серии `fan_chart` (`50/80/95%`) и `waterfall`, модальное окно `FormulaEvalModal.vue` (`f(x) Series Algebra` поверх `POST /api/workbench/evaluate`) и расширение `econometricReference.ts` до 16 паспортов моделей/тестов.
3. **Закрыто в Wave 3 (+ финальная полировка UI):** выделенные аналитические вкладки `/countries` (`CountryDossierView.vue`), `/models` (`ModelLabView.vue`), `/lab` (`HypothesisLabView.vue` с леджером `Holm/BH/Romano-Wolf` и треугольниками винтажных ревизий), общие компоненты `LabChartCard.vue` и `ResidualDiagnosticsQuad.vue` (`Residuals / ACF / Q-Q / CUSUM`), 26 суверенов (включая `CN`), 20 паспортов в `econometricReference.ts`, deep-link `Lab ↗` из `ReportLineagePanel.vue`, мгновенный поиск с клавиатурной навигацией во всех `AppSelect.vue`, перенос `f(x) Algebra` в глобальный хедер `App.vue`, единая иконка закрепления `AppPinButton.vue` и эконометрическая теплокарта ячеек `p-value` (`.ml-pval-cell`) во всех таблицах статистических тестов.
