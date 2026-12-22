<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'

type SourceCode = 'ECB' | 'CNB' | 'Fed' | 'NBP' | 'BIS' | 'OECD'
type SourceFilter = 'All' | SourceCode
type Category = 'Policy' | 'Forecast' | 'Speech' | 'Research'
type FeedLanguage = 'EN' | 'RU'

interface FeedItem {
  id: string
  source: SourceCode
  category: Category
  publishedAgo: string
  publishedTime: string
  titleEn: string
  summaryEn: string
  titleRu: string
  summaryRu: string
  tags: string[]
}

interface WatchlistRow {
  label: string
  sublabel: string
  value: string
  change: string
  direction: 'up' | 'down' | 'flat'
}

interface PlaybookLink {
  code: string
  title: string
  description: string
  to: string
}

const sourceFilters: SourceFilter[] = ['All', 'ECB', 'CNB', 'Fed', 'NBP', 'BIS', 'OECD']
const categories: Category[] = ['Policy', 'Forecast', 'Speech', 'Research']

const selectedSource = ref<SourceFilter>('All')
const selectedCategory = ref<Category | null>(null)
const language = ref<FeedLanguage>('EN')

const sourceBadgeClass: Record<SourceCode, string> = {
  ECB: 'text-chart-cobalt bg-chart-cobalt/10 border-chart-cobalt/25',
  CNB: 'text-chart-vermilion bg-chart-vermilion/10 border-chart-vermilion/25',
  Fed: 'text-chart-slate bg-chart-slate/10 border-chart-slate/25',
  NBP: 'text-chart-berry bg-chart-berry/10 border-chart-berry/25',
  BIS: 'text-chart-plum bg-chart-plum/10 border-chart-plum/25',
  OECD: 'text-chart-emerald bg-chart-emerald/10 border-chart-emerald/25',
}

const feedItems: FeedItem[] = [
  {
    id: 'ecb-dfr-hold',
    source: 'ECB',
    category: 'Policy',
    publishedAgo: '18m ago',
    publishedTime: '14:15 CET',
    titleEn: 'Governing Council holds Deposit Facility Rate at 2.50% amid sticky services inflation',
    summaryEn:
      'Domestic price pressures remain elevated as negotiated wage growth cools only gradually; future rate decisions stay strictly data-dependent and meeting-by-meeting.',
    titleRu:
      'Совет управляющих ЕЦБ сохранил ставку по депозитам на уровне 2,50% на фоне устойчивой инфляции в услугах',
    summaryRu:
      'Внутреннее ценовое давление остаётся повышенным при постепенном замедлении роста зарплат; дальнейшие шаги будут зависеть от поступающих данных.',
    tags: ['EUR', 'DFR 2.50%', 'Services HICP'],
  },
  {
    id: 'cnb-mpr-q4',
    source: 'CNB',
    category: 'Forecast',
    publishedAgo: '52m ago',
    publishedTime: '13:40 CET',
    titleEn: 'Monetary Policy Report: Czech GDP seen expanding 2.3% as real household incomes recover',
    summaryEn:
      'The Bank Board flags pro-inflationary risks from services and housing imputed rent while external demand from Germany remains subdued through H1.',
    titleRu:
      'Доклад о ДКП ЧНБ: рост ВВП Чехии прогнозируется на уровне 2,3% по мере восстановления реальных доходов',
    summaryRu:
      'Правление отмечает проинфляционные риски в секторе услуг и жилье при сохранении слабого внешнего спроса со стороны Германии в первом полугодии.',
    tags: ['CZK', '2W Repo', 'GDP Outlook'],
  },
  {
    id: 'fed-bs-speech',
    source: 'Fed',
    category: 'Speech',
    publishedAgo: '2h ago',
    publishedTime: '12:10 CET',
    titleEn: 'FOMC remarks on balance sheet runoff pace and Treasury term premia repricing',
    summaryEn:
      'Officials emphasize monitoring reserve scarcity indicators and money-market repo spreads before tapering quantitative tightening further.',
    titleRu:
      'Выступление члена FOMC о темпах сокращения баланса и переоценке срочной премии по казначейским облигациям',
    summaryRu:
      'Регулятор подчёркивает необходимость отслеживать индикаторы достаточности резервов и спреды РЕПО перед замедлением QT.',
    tags: ['USD', 'QT', 'UST Term Premia'],
  },
  {
    id: 'nbp-mpc-rate',
    source: 'NBP',
    category: 'Policy',
    publishedAgo: '3h ago',
    publishedTime: '11:00 CET',
    titleEn: 'Monetary Policy Council keeps reference rate unchanged at 5.75% on fiscal and wage risks',
    summaryEn:
      'Tight labour market conditions and partial unfreezing of regulated energy tariffs keep core CPI above target band despite strong zloty appreciation.',
    titleRu:
      'Совет по ДКП НБП сохранил базовую ставку на уровне 5,75% из-за фискальных и зарплатных рисков',
    summaryRu:
      'Напряжённый рынок труда и корректировка энерготарифов удерживают базовую инфляцию выше целевого диапазона, несмотря на крепкий злотый.',
    tags: ['PLN', 'Reference Rate', 'Core CPI'],
  },
  {
    id: 'bis-nbfi-review',
    source: 'BIS',
    category: 'Research',
    publishedAgo: '5h ago',
    publishedTime: '09:30 CET',
    titleEn: 'Quarterly Review: Non-bank leverage, FX swap funding, and sovereign yield co-movement',
    summaryEn:
      'Cross-border bond funds and hedged institutional mandates increasingly transmit US duration shocks into Euro Area and CEE sovereign curves.',
    titleRu:
      'Квартальный обзор БМР: леверидж небанковских институтов, валютные свопы и синхронность суверенных кривых',
    summaryRu:
      'Трансграничные облигационные фонды и хеджируемые мандаты усиливают перенос шоков дюрации США на суверенные рынки еврозоны и ЦВЕ.',
    tags: ['NBFI', 'FX Swaps', 'Sovereign Curves'],
  },
  {
    id: 'oecd-interim-outlook',
    source: 'OECD',
    category: 'Forecast',
    publishedAgo: '7h ago',
    publishedTime: '07:45 CET',
    titleEn: 'Interim Economic Outlook: Divergent disinflation and fiscal consolidation paths across Europe',
    summaryEn:
      'Debt-service ratios are projected to edge higher through 2027 as low-coupon sovereign issuance rolls over at structurally higher yields.',
    titleRu:
      'Промежуточный прогноз ОЭСР: расхождение траекторий дезинфляции и фискальной консолидации в Европе',
    summaryRu:
      'Расходы на обслуживание долга продолжат расти до 2027 года по мере рефинансирования выпусков с низким купоном по более высоким доходностям.',
    tags: ['Fiscal', 'Debt Service', 'EA / CEE'],
  },
  {
    id: 'ecb-rstar-keynote',
    source: 'ECB',
    category: 'Speech',
    publishedAgo: '9h ago',
    publishedTime: '05:30 CET',
    titleEn: 'Executive Board keynote: Productivity, terms-of-trade shocks, and neutral rate uncertainty',
    summaryEn:
      'Model-based estimates of r* span a wide range, cautioning against over-reliance on point estimates when calibrating policy restrictiveness.',
    titleRu:
      'Доклад члена Правления ЕЦБ: производительность, шоки условий торговли и неопределённость нейтральной ставки',
    summaryRu:
      'Модельные оценки r* имеют широкий разброс, что требует осторожности при калибровке жёсткости ДКП на основе точечных оценок.',
    tags: ['r*', 'Terms of Trade', 'Productivity'],
  },
]

const watchlist: WatchlistRow[] = [
  {
    label: 'ECB DFR',
    sublabel: 'Euro Area Deposit',
    value: '2.50%',
    change: '0 bp',
    direction: 'flat',
  },
  {
    label: 'CNB 2W Repo',
    sublabel: 'Czech National Bank',
    value: '3.75%',
    change: '-25 bp',
    direction: 'down',
  },
  {
    label: 'Fed Funds',
    sublabel: 'US Target Range',
    value: '4.25–4.50%',
    change: '0 bp',
    direction: 'flat',
  },
  {
    label: 'EUR/CZK',
    sublabel: 'Spot FX',
    value: '25.14',
    change: '+0.12%',
    direction: 'up',
  },
  {
    label: 'EA 10Y-2Y',
    sublabel: 'Bund Curve Spread',
    value: '+34 bp',
    change: '+3 bp',
    direction: 'up',
  },
]

const playbooks: PlaybookLink[] = [
  {
    code: 'M0',
    title: 'Regime Matrix',
    description: 'Cross-country macro regime & cycle positioning',
    to: '/desk?playbook=m0_regime_matrix',
  },
  {
    code: 'M1',
    title: 'Terms of Trade & RGDI',
    description: 'External price shocks & real gross domestic income',
    to: '/desk?playbook=m1_tot_rgdi',
  },
  {
    code: 'M4',
    title: 'Godley Snowball',
    description: 'Sectoral balances & public debt r−g dynamics',
    to: '/desk?playbook=m4_godley_snowball',
  },
  {
    code: 'M8',
    title: 'Competitiveness & BoP',
    description: 'Unit labour costs, REER & external funding',
    to: '/desk?playbook=m8_competitiveness_bop',
  },
]

const filteredFeed = computed(() =>
  feedItems.filter((item) => {
    const matchesSource = selectedSource.value === 'All' || item.source === selectedSource.value
    const matchesCategory = !selectedCategory.value || item.category === selectedCategory.value
    return matchesSource && matchesCategory
  }),
)

const toggleCategory = (cat: Category) => {
  selectedCategory.value = selectedCategory.value === cat ? null : cat
}

const resetFilters = () => {
  selectedSource.value = 'All'
  selectedCategory.value = null
}
</script>

<template>
  <div class="min-h-full bg-warm-white text-black font-sans">
    <main class="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div
        class="grid grid-cols-1 lg:grid-cols-[minmax(0,68fr)_minmax(0,32fr)] gap-6 lg:gap-7 items-start"
      >
        <!-- Left Column (~68%): Central Bank & Macro Feed -->
        <section aria-labelledby="feed-heading" class="min-w-0 flex flex-col gap-4">
          <!-- Feed Header + Language Toggle -->
          <div
            class="flex flex-wrap items-end justify-between gap-3 pb-3 border-b border-border-gray"
          >
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <h1
                  id="feed-heading"
                  class="m-0 font-serif text-[22px] sm:text-[24px] font-bold tracking-tight leading-tight text-black"
                >
                  Central Bank &amp; Macro Feed
                </h1>
                <span
                  class="font-mono text-[11px] text-stone-gray bg-sand border border-border-gray px-1.5 py-0.5 rounded"
                >
                  {{ filteredFeed.length }}
                </span>
              </div>
              <p class="m-0 mt-1 text-[12.5px] text-stone-gray">
                Official monetary policy decisions, projections, speeches &amp; institutional
                research.
              </p>
            </div>

            <!-- Language Toggle: EN | RU (LLM) -->
            <div
              role="group"
              aria-label="Feed language"
              class="inline-flex items-center p-0.5 rounded-lg bg-sand border border-border-gray shrink-0"
            >
              <button
                type="button"
                @click="language = 'EN'"
                class="px-2.5 py-1 rounded-md text-[12px] font-medium transition cursor-pointer"
                :class="
                  language === 'EN'
                    ? 'bg-white text-black shadow-2xs border border-border-gray'
                    : 'text-stone-gray hover:text-black border border-transparent'
                "
              >
                EN
              </button>
              <button
                type="button"
                @click="language = 'RU'"
                class="px-2.5 py-1 rounded-md text-[12px] font-medium transition cursor-pointer inline-flex items-center gap-1.5"
                :class="
                  language === 'RU'
                    ? 'bg-white text-black shadow-2xs border border-border-gray'
                    : 'text-stone-gray hover:text-black border border-transparent'
                "
              >
                <span>RU</span>
                <span
                  class="font-mono text-[10px] uppercase tracking-[0.04em] px-1 py-px rounded bg-chart-cobalt/10 text-chart-cobalt"
                >
                  LLM
                </span>
              </button>
            </div>
          </div>

          <!-- Filter Bar: Source Pills + Category Chips -->
          <div class="flex flex-col gap-2.5">
            <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Source filter">
              <button
                v-for="src in sourceFilters"
                :key="src"
                type="button"
                @click="selectedSource = src"
                class="px-3 py-1 rounded-full text-[12px] font-medium border transition cursor-pointer"
                :class="
                  selectedSource === src
                    ? 'bg-black text-white border-black'
                    : 'bg-white text-dark-charcoal border-border-gray hover:border-smoke hover:bg-sand'
                "
              >
                {{ src }}
              </button>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Category filter">
                <span
                  class="text-[11px] uppercase tracking-[0.06em] text-stone-gray font-medium mr-1"
                >
                  Category
                </span>
                <button
                  v-for="cat in categories"
                  :key="cat"
                  type="button"
                  @click="toggleCategory(cat)"
                  class="px-2.5 py-0.5 rounded text-[11.5px] font-medium border transition cursor-pointer"
                  :class="
                    selectedCategory === cat
                      ? 'bg-charcoal text-white border-charcoal'
                      : 'bg-sand text-graphite border-border-gray hover:border-smoke hover:text-black'
                  "
                >
                  {{ cat }}
                </button>
              </div>

              <span
                v-if="language === 'RU'"
                class="inline-flex items-center gap-1.5 text-[11px] font-mono text-chart-cobalt bg-chart-cobalt/8 border border-chart-cobalt/20 px-2 py-0.5 rounded"
              >
                <span class="w-1.5 h-1.5 rounded-full bg-chart-cobalt" aria-hidden="true" />
                RU LLM translation preview
              </span>
            </div>
          </div>

          <!-- Feed List -->
          <div
            v-if="filteredFeed.length > 0"
            class="bg-white border border-border-gray rounded-xl divide-y divide-border-gray overflow-hidden"
          >
            <article
              v-for="item in filteredFeed"
              :key="item.id"
              class="group px-4 sm:px-5 py-4 hover:bg-warm-white transition-colors"
            >
              <div class="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <div class="flex flex-wrap items-center gap-2">
                  <span
                    class="inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-mono font-semibold tracking-[0.04em]"
                    :class="sourceBadgeClass[item.source]"
                  >
                    {{ item.source }}
                  </span>
                  <span
                    class="text-[11px] uppercase tracking-[0.06em] font-medium text-stone-gray"
                  >
                    {{ item.category }}
                  </span>
                  <span
                    v-if="language === 'RU'"
                    class="font-mono text-[10px] uppercase tracking-[0.04em] px-1.5 py-px rounded bg-sand border border-border-gray text-chart-cobalt"
                  >
                    RU · LLM
                  </span>
                </div>

                <time class="font-mono text-[11px] text-stone-gray tabular-nums">
                  {{ item.publishedAgo }} · {{ item.publishedTime }}
                </time>
              </div>

              <h2
                class="m-0 font-serif text-[16.5px] sm:text-[17.5px] font-bold leading-snug text-black group-hover:text-chart-cobalt transition-colors"
              >
                {{ language === 'EN' ? item.titleEn : item.titleRu }}
              </h2>

              <p class="m-0 mt-1.5 text-[13.5px] leading-relaxed text-graphite line-clamp-2">
                {{ language === 'EN' ? item.summaryEn : item.summaryRu }}
              </p>

              <div class="mt-2.5 flex flex-wrap items-center gap-1.5">
                <span
                  v-for="tag in item.tags"
                  :key="tag"
                  class="font-mono text-[11px] text-stone-gray bg-sand border border-border-gray px-2 py-0.5 rounded"
                >
                  {{ tag }}
                </span>
              </div>
            </article>
          </div>

          <!-- Empty State -->
          <div
            v-else
            class="bg-white border border-border-gray rounded-xl p-8 text-center flex flex-col items-center gap-2"
          >
            <p class="m-0 text-[13.5px] text-graphite">
              No feed items match the current source and category filters.
            </p>
            <button
              type="button"
              @click="resetFilters"
              class="mt-1 px-3 py-1.5 rounded-lg text-[12px] font-medium bg-sand hover:bg-pebble border border-border-gray text-black transition cursor-pointer"
            >
              Reset filters
            </button>
          </div>
        </section>

        <!-- Right Column (~32%): Watchlist & Sovereign Workbench -->
        <aside class="min-w-0 flex flex-col gap-5 lg:sticky lg:top-6">
          <!-- Macro Watchlist / Pulse Card -->
          <section
            aria-labelledby="watchlist-heading"
            class="bg-white border border-border-gray rounded-xl overflow-hidden"
          >
            <div
              class="px-4 py-3 border-b border-border-gray flex items-center justify-between gap-2 bg-warm-white"
            >
              <h2
                id="watchlist-heading"
                class="m-0 font-serif text-[15px] font-bold tracking-tight text-black"
              >
                Macro Watchlist
              </h2>
              <span class="font-mono text-[10.5px] uppercase tracking-[0.06em] text-stone-gray">
                Pulse · Mock
              </span>
            </div>

            <div class="divide-y divide-border-gray">
              <div
                v-for="row in watchlist"
                :key="row.label"
                class="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-warm-white transition-colors"
              >
                <div class="min-w-0">
                  <div class="text-[13px] font-semibold text-black leading-tight">
                    {{ row.label }}
                  </div>
                  <div class="text-[11px] text-stone-gray truncate">
                    {{ row.sublabel }}
                  </div>
                </div>

                <div class="text-right shrink-0 font-mono tabular-nums">
                  <div class="text-[13px] font-semibold text-black leading-tight">
                    {{ row.value }}
                  </div>
                  <div
                    class="text-[11px] font-medium"
                    :class="
                      row.direction === 'up'
                        ? 'text-chart-emerald'
                        : row.direction === 'down'
                          ? 'text-chart-vermilion'
                          : 'text-stone-gray'
                    "
                  >
                    {{ row.change }}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <!-- Sovereign Workbench Quick-Launch Card -->
          <section
            aria-labelledby="workbench-heading"
            class="bg-white border border-border-gray rounded-xl overflow-hidden"
          >
            <div
              class="px-4 py-3 border-b border-border-gray flex items-center justify-between gap-2 bg-warm-white"
            >
              <h2
                id="workbench-heading"
                class="m-0 font-serif text-[15px] font-bold tracking-tight text-black"
              >
                Sovereign Workbench
              </h2>
              <RouterLink
                to="/desk"
                class="font-mono text-[11px] font-medium text-chart-cobalt hover:underline"
              >
                All playbooks →
              </RouterLink>
            </div>

            <div class="divide-y divide-border-gray">
              <RouterLink
                v-for="pb in playbooks"
                :key="pb.code"
                :to="pb.to"
                class="group px-4 py-3 flex items-start justify-between gap-3 hover:bg-warm-white transition-colors"
              >
                <div class="flex items-start gap-2.5 min-w-0">
                  <span
                    class="mt-0.5 inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-sand border border-border-gray font-mono text-[11px] font-semibold text-charcoal shrink-0"
                  >
                    {{ pb.code }}
                  </span>
                  <div class="min-w-0">
                    <div
                      class="text-[13px] font-semibold text-black group-hover:text-chart-cobalt transition-colors leading-snug"
                    >
                      {{ pb.title }}
                    </div>
                    <div class="text-[11.5px] text-stone-gray leading-snug mt-0.5">
                      {{ pb.description }}
                    </div>
                  </div>
                </div>

                <span
                  class="text-[13px] text-smoke group-hover:text-black group-hover:translate-x-0.5 transition shrink-0 mt-0.5"
                  aria-hidden="true"
                >
                  →
                </span>
              </RouterLink>
            </div>
          </section>
        </aside>
      </div>
    </main>
  </div>
</template>
