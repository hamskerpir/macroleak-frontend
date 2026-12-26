# Macroleak Frontend — База знаний (`.doc/`)

> Обобщённая техническая и UX-карта фронтенда `/Users/pomo/proj/macro` (Vue `^3.5`, TypeScript `~6.0`, Vite `^8.2`, Tailwind CSS v4, ECharts `^6.1`, Observable Plot `^0.6.19`, Three.js).
> Подготовлена для быстрого онбординга будущих сессий без повторного полного сканирования кода.

---

## Индекс документов

- [`frontend-architecture-and-views.md`](./frontend-architecture-and-views.md) — роутер, `App.vue`, 4 вьюхи (`MacroDeskView.vue`, `FeedView.vue`, `ReferenceView.vue`, `UsageView.vue`), `ReportColumn`, `ReportLineagePanel`, графики, слои, экспорт и нераскрытые возможности API.
- [`design-system-constitution.md`](./design-system-constitution.md) — цветовые токены `ECB Alabaster` / `Macrobond Graphite` + `Sakura Kasumi`, `0px`-геометрия, типографика, UI-примитивы и жёсткие UX-запреты (`⌘K`, LLM-селекторы, generic AI/SaaS).
- [`product-ideation-roadmap.md`](./product-ideation-roadmap.md) — консолидированные предложения по развитию текущих 4 вкладок и добавлению новых вкладок (`Countries`, `Models`, `Lab`, `Dossier`).

Связанная документация бэкенда: `/Users/pomo/proj/macroleak/.doc/README.md`.

---

## Кросс-репозиторные инварианты и проверки

1. **Контракт с бэкендом (`src/api/reports.ts`):**
   - Интерфейсы `QueryArgSpec`, `DatasetInfo`, `SeriesDiagnosticSummary`, `SkillExecutionSummary`, `ChartSeries`, `ChartPayload`, `ReportSummary`, `ReportDetail` проверяются бэкенд-тестом `test_cross_repo_frontend_contract_alignment` (`/Users/pomo/proj/macroleak/tests/test_pipeline.py`).
   - Все эти интерфейсы обязаны оставаться **строго плоскими** (`export interface Foo { ... }` без вложенных объектных литералов `{ ... }`).
2. **State Management:** Pinia/Vuex **не используются** — состояние хранится в `ref`/`reactive` и модульных синглтонах (`src/composables/useTheme.ts`, `src/composables/useUsage.ts`, `src/api/cache.ts`).
3. **Команды проверки фронтенда:**
   - Dev-прокси `/api` $\to$ `http://127.0.0.1:8000` (`vite.config.ts`).
   - Типизация и сборка: `bun run type-check` / `bun run build` (или `vue-tsc --noEmit` / `npm run build`).
