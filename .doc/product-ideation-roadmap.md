# План продуктово-UX эволюции Macroleak (`/Users/pomo/proj/macro`)

> Итоги экспертной сессии для фронтенд-контура. Все решения спроектированы строго в конституции дизайн-системы (`ECB Alabaster` / `Macrobond Graphite` + `Sakura Kasumi`, `0px` углы, `Instrument Sans` + `JetBrains Mono`, без `⌘K`, селекторов LLM и SaaS-шаблонов).

---

## 1. Единая навигационная модель (`App.vue`, `h-11`, `.ml-nav-tab`)

Двухзонная левая навигация в шапке `44px` с `1px` вертикальным разделителем `border-hairline` (и `overflow-x-auto no-scrollbar` на узких экранах):
```
[macro//leak]  Workbench  Countries  Models  Lab  Dossier  │  Feed  Reference     [f(x) Algebra] [Light/Dark] [Ops]
```
- **4 обновлённые существующие вкладки:** `Workbench` (`MacroDeskView.vue`), `Feed` (`FeedView.vue`), `Reference` (`ReferenceView.vue`), `Ops` (бывшая `UsageView.vue`).
- **4 новые специализированные вкладки:**
  1. **`Countries` (`/countries`):** *Country Sovereign Dossier & Cross-Country Peer Matrix* (Направление 1 — 360° профиль, суверенный спред, IQR-коридоры пиров, фазовые квадранты, $\sigma/\beta$-конвергенция, GVC-торговля).
  2. **`Models` (`/models`):** *Model Lab* (Направление 2 — 0-LLM конструктор и A/B Spec Diff для `SVAR`, `Jordà LP-IRF`, `GLP BVAR`, структурных контрфактуалов `Taylor/Phillips/Solow/Godley`, `Panel FE/RE/DiD`, `DFM Nowcast`).
  3. **`Lab` (`/lab`):** *Hypothesis, Diagnostics & Vintages Lab* (Направление 3 — $H_0/H_1$ конструктор с pre-flight гардом, Bai-Perron/Chow/CUSUMSQ, Spurious Guard, DM-HLN/GW/MZ, Pesaran CD/CIPS, винтажные треугольники ревизий + портфельная коррекция Holm/BH/Romano-Wolf).
  4. **`Dossier` (`/dossier`):** *Research Dossier & Vintage Brief* (Направление 4 — сборник закреплённых графиков, таблиц и цитат ЦБ, репро-проверка винтажей, экспорт Broadsheet Print / Markdown / единого Python-скрипта `MacroClient`).

---

## 2. Апдейты существующих вкладок

1. **`MacroDeskView.vue` / `ReportColumn.vue` / `ReportLineagePanel.vue` / `ChartLightboxModal.vue`:**
   - **Quick Wins (РЕАЛИЗОВАНО в Wave 1):** включение кнопки `Python (MacroClient)` (`python_snippet` + `copy-python`), `Column Sync Lock` (`Sync Horizon & Rebase` + глобальный `Sync Crosshair`), активация `Peer-Review Audit` (`POST /api/reports/:id/audit`), 19-польный `Series Diagnostics` с `p-values`, вкладка `/dossier`, 4-вкладочный `ReferenceView` (`Coverage Matrix`, `Models & Tests`), обогащённый `FeedView` и `Ops`-монитор.
   - **Углубление анализа и выделенные лаборатории (РЕАЛИЗОВАНО в Wave 2–3):** выбор `Peers`-корзины (`M0/M8/M11/M12`) и горизонто-зависимый `Lock Y`, параметризация `M2/M6/M7/M10` (`Model Parameters` strip + `Spec Diff A/B`), сохранение `peers` и `params` в URL `?s=...`, вложенные `fan_chart` (`50/80/95%`) и `waterfall`-мосты в `customSeries.ts`, глобальная модалка `FormulaEvalModal.vue` (`f(x) Algebra` в шапке `App.vue`), выделенные вкладки `/countries`, `/models`, `/lab`, 4-панельная диагностика остатков `ResidualDiagnosticsQuad.vue`, теплокарта `p-value` ячеек (`.ml-pval-cell`), поиск в `AppSelect.vue`, иконка `AppPinButton.vue` и 20 паспортов моделей/тестов в `ReferenceView`.
2. **`FeedView.vue`:** детерминированные бейджи стран (`EA`, `US`, `CZ`, `PL`...), быстрые ссылки `Analyze M6 · EA ↗` (`/?playbook=...&country=...`), кнопка `Pin to Dossier`, фильтры по странам/циклам и (с расширением API) RSS `NBP/BoE/SNB` + календарь релизов.
3. **`ReferenceView.vue`:** вкладки `Concepts` | `Playbooks` | **`Coverage Matrix`** (25 суверенов $\times$ 12 категорий, сразу работает на `GET /api/reference` с подсветкой пробелов `IE/PT/GR/SK`) | **`Models & Tests`** (паспорта моделей, критические значения и анти-паттерны) + 1-click `Copy Python`.
4. **`UsageView.vue` $\to$ *Ops*:** приоритет на свежесть 17 источников (`FREQUENCY_TTLS`), статус `CACHE_SAVE_VINTAGES`, надёжность/latency плейбуков из SQLite `skill_executions` (`GET /api/ops/freshness`), а LLM-токены перенесены во вторичный блок.
