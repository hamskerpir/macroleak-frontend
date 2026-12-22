<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import {
  fetchLiveFeed,
  translateFeedItems,
  type FeedCategory,
  type FeedItem,
  type FeedResponse,
  type FeedSourceCode,
  type TranslatedFeedItem,
} from '@/api/feed'

type SourceFilter = 'All' | FeedSourceCode
type FeedLanguage = 'EN' | 'RU'

const sourceFilters: SourceFilter[] = ['All', 'ECB', 'Fed', 'BIS', 'CNB', 'OECD']
const categories: FeedCategory[] = ['Policy', 'Forecast', 'Speech', 'Research']

const selectedSource = ref<SourceFilter>('All')
const selectedCategory = ref<FeedCategory | null>(null)
const language = ref<FeedLanguage>('EN')

const feedData = ref<FeedResponse | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)

const translations = ref<Record<string, TranslatedFeedItem>>({})
const translating = ref(false)
const translateError = ref<string | null>(null)

let abortController: AbortController | null = null
let translateAbortController: AbortController | null = null

const loadFeed = async (refresh = false) => {
  abortController?.abort()
  const ctrl = new AbortController()
  abortController = ctrl
  loading.value = true
  error.value = null
  try {
    feedData.value = await fetchLiveFeed({ refresh, signal: ctrl.signal })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    error.value = err instanceof Error ? err.message : 'Unable to load central bank RSS feeds.'
  } finally {
    if (abortController === ctrl) abortController = null
    loading.value = false
  }
}

const filteredFeed = computed<FeedItem[]>(() => {
  const list = feedData.value?.items ?? []
  return list.filter((item) => {
    const matchesSource = selectedSource.value === 'All' || item.source === selectedSource.value
    const matchesCategory = !selectedCategory.value || item.category === selectedCategory.value
    return matchesSource && matchesCategory
  })
})

const ensureRussianTranslations = async () => {
  if (language.value !== 'RU') return
  const missing = filteredFeed.value
    .slice(0, 20)
    .filter((item) => !translations.value[item.id])
    .map((item) => ({ id: item.id, title: item.title, summary: item.summary }))

  if (missing.length === 0) return

  translateAbortController?.abort()
  const ctrl = new AbortController()
  translateAbortController = ctrl
  translating.value = true
  translateError.value = null
  try {
    const res = await translateFeedItems(missing, ctrl.signal)
    if (ctrl.signal.aborted) return
    const next = { ...translations.value }
    for (const tr of res.translations) {
      next[tr.id] = tr
    }
    translations.value = next
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    translateError.value =
      err instanceof Error ? err.message : 'Translation unavailable (check API key).'
  } finally {
    if (translateAbortController === ctrl) {
      translateAbortController = null
      translating.value = false
    }
  }
}

watch([language, filteredFeed], () => {
  if (language.value === 'RU') {
    void ensureRussianTranslations()
  }
})

const displayTitle = (item: FeedItem): string =>
  language.value === 'RU' ? translations.value[item.id]?.title_ru || item.title : item.title

const displaySummary = (item: FeedItem): string =>
  language.value === 'RU' ? translations.value[item.id]?.summary_ru || item.summary : item.summary

const formatDate = (iso: string): string => {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const toggleCategory = (cat: FeedCategory) => {
  selectedCategory.value = selectedCategory.value === cat ? null : cat
}

const resetFilters = () => {
  selectedSource.value = 'All'
  selectedCategory.value = null
}

const quickPlaybooks = [
  { title: 'Regime Matrix', to: '/?playbook=m0_regime_matrix' },
  { title: 'Terms of Trade & RGDI', to: '/?playbook=m1_tot_rgdi' },
  { title: 'Godley & Debt Snowball', to: '/?playbook=m4_godley_snowball' },
  { title: 'Competitiveness & BoP', to: '/?playbook=m8_competitiveness_bop' },
]

onMounted(() => {
  void loadFeed(false)
})

onBeforeUnmount(() => {
  abortController?.abort()
  translateAbortController?.abort()
})
</script>

<template>
  <div class="min-h-full bg-white text-black font-sans">
    <main class="max-w-[1180px] mx-auto px-4 sm:px-6 py-6">
      <div class="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px] gap-8 items-start">
        <!-- Main Column: Live Central Bank RSS Feed -->
        <section aria-labelledby="feed-heading" class="min-w-0 flex flex-col gap-4">
          <div
            class="flex flex-wrap items-baseline justify-between gap-3 pb-3 border-b border-border-gray"
          >
            <div class="flex items-baseline gap-2.5">
              <h1 id="feed-heading" class="m-0 font-serif text-[22px] font-bold tracking-tight text-black">
                Central Bank Feed
              </h1>
              <span class="font-mono text-[11px] text-stone-gray tabular-nums">
                {{ filteredFeed.length }} items
              </span>
            </div>

            <div class="flex items-center gap-2">
              <button
                type="button"
                :disabled="loading"
                @click="loadFeed(true)"
                class="px-2 py-1 rounded-[3px] border border-border-gray bg-white hover:border-smoke font-mono text-[11px] text-graphite hover:text-black transition cursor-pointer disabled:opacity-50"
              >
                {{ loading ? 'Loading…' : 'Refresh' }}
              </button>

              <div
                role="group"
                aria-label="Feed language"
                class="inline-flex items-center p-0.5 rounded-[3px] bg-sand border border-border-gray"
              >
                <button
                  type="button"
                  @click="language = 'EN'"
                  :class="[
                    'px-2 py-0.5 rounded-[2px] font-mono text-[11px] transition cursor-pointer border-none',
                    language === 'EN'
                      ? 'bg-white text-black font-semibold'
                      : 'bg-transparent text-stone-gray hover:text-black',
                  ]"
                >
                  EN
                </button>
                <button
                  type="button"
                  @click="language = 'RU'"
                  :class="[
                    'px-2 py-0.5 rounded-[2px] font-mono text-[11px] transition cursor-pointer border-none',
                    language === 'RU'
                      ? 'bg-white text-black font-semibold'
                      : 'bg-transparent text-stone-gray hover:text-black',
                  ]"
                >
                  RU
                </button>
              </div>
            </div>
          </div>

          <!-- Source & Category Filter Bar -->
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-1" role="group" aria-label="Source filter">
              <button
                v-for="src in sourceFilters"
                :key="src"
                type="button"
                @click="selectedSource = src"
                :class="[
                  'px-2.5 py-1 rounded-[3px] font-mono text-[11px] border transition cursor-pointer',
                  selectedSource === src
                    ? 'bg-black text-white border-black font-semibold'
                    : 'bg-white text-graphite border-border-gray hover:border-smoke hover:text-black',
                ]"
              >
                {{ src }}
              </button>
            </div>

            <div class="flex flex-wrap items-center gap-1" role="group" aria-label="Category filter">
              <button
                v-for="cat in categories"
                :key="cat"
                type="button"
                @click="toggleCategory(cat)"
                :class="[
                  'px-2 py-0.5 rounded-[3px] text-[11px] border transition cursor-pointer',
                  selectedCategory === cat
                    ? 'bg-charcoal text-white border-charcoal'
                    : 'bg-warm-white text-stone-gray border-border-gray hover:text-black',
                ]"
              >
                {{ cat }}
              </button>
            </div>
          </div>

          <!-- Status / Error Banners -->
          <div
            v-if="translating"
            class="font-mono text-[11px] text-stone-gray animate-pulse"
          >
            Translating visible headlines to Russian…
          </div>
          <div
            v-if="translateError"
            class="font-mono text-[11px] text-chart-vermilion"
          >
            {{ translateError }}
          </div>
          <div
            v-if="error"
            role="alert"
            class="p-3 rounded-[3px] border border-silver bg-warm-white text-[13px] text-charcoal flex items-center justify-between gap-3"
          >
            <span>{{ error }}</span>
            <button
              type="button"
              @click="loadFeed(true)"
              class="px-2.5 py-1 rounded-[3px] border border-silver bg-white font-mono text-[11px] cursor-pointer"
            >
              Retry
            </button>
          </div>

          <!-- Loading Skeleton -->
          <div v-if="loading && !feedData" class="divide-y divide-light-gray border-t border-border-gray">
            <div v-for="i in 6" :key="i" class="py-4 animate-pulse flex flex-col gap-2">
              <div class="h-3 w-36 bg-sand rounded-[2px]"></div>
              <div class="h-4 w-3/4 bg-sand rounded-[2px]"></div>
              <div class="h-3 w-1/2 bg-light-gray rounded-[2px]"></div>
            </div>
          </div>

          <!-- Live Feed List -->
          <div
            v-else-if="filteredFeed.length > 0"
            class="divide-y divide-border-gray border-t border-border-gray"
          >
            <article
              v-for="item in filteredFeed"
              :key="item.id"
              class="py-3.5 group"
            >
              <div class="flex items-center justify-between gap-2 mb-1 font-mono text-[11px] text-stone-gray">
                <div class="flex items-center gap-2.5">
                  <span class="font-semibold text-black">{{ item.source }}</span>
                  <span class="uppercase tracking-[0.04em]">{{ item.category }}</span>
                </div>
                <time v-if="item.published_at" class="tabular-nums">
                  {{ formatDate(item.published_at) }}
                </time>
              </div>

              <h2 class="m-0 font-serif text-[16px] font-bold leading-snug text-black">
                <a
                  v-if="item.url"
                  :href="item.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-black hover:text-chart-cobalt transition-colors"
                >
                  {{ displayTitle(item) }}
                </a>
                <span v-else>{{ displayTitle(item) }}</span>
              </h2>

              <p
                v-if="displaySummary(item)"
                class="m-0 mt-1 text-[13px] leading-relaxed text-graphite line-clamp-2"
              >
                {{ displaySummary(item) }}
              </p>
            </article>
          </div>

          <!-- Empty State -->
          <div
            v-else-if="!loading"
            class="py-10 text-center border-t border-border-gray flex flex-col items-center gap-2"
          >
            <p class="m-0 text-[13px] text-stone-gray">
              No feed items match the current filters.
            </p>
            <button
              type="button"
              @click="resetFilters"
              class="px-2.5 py-1 rounded-[3px] border border-border-gray bg-white font-mono text-[11px] text-charcoal hover:border-black cursor-pointer"
            >
              Reset filters
            </button>
          </div>
        </section>

        <!-- Right Rail: Source Status & Workbench Shortcuts -->
        <aside class="min-w-0 flex flex-col gap-6 lg:sticky lg:top-6 border-t lg:border-t-0 lg:border-l border-border-gray pt-5 lg:pt-0 lg:pl-6">
          <section class="flex flex-col gap-2">
            <h2 class="m-0 font-mono text-[11px] uppercase tracking-[0.06em] font-semibold text-graphite">
              Feed Sources
            </h2>
            <div v-if="feedData" class="flex flex-col gap-1 font-mono text-[11px]">
              <div
                v-for="src in feedData.sources_ok"
                :key="`ok-${src}`"
                class="flex items-center justify-between text-charcoal"
              >
                <span>{{ src }}</span>
                <span class="text-chart-emerald">LIVE</span>
              </div>
              <div
                v-for="src in feedData.sources_failed"
                :key="`fail-${src}`"
                class="flex items-center justify-between text-stone-gray"
              >
                <span>{{ src }}</span>
                <span>UNAVAILABLE</span>
              </div>
              <div v-if="feedData.updated_at" class="pt-1.5 mt-1 border-t border-light-gray text-[10px] text-stone-gray tabular-nums">
                Updated {{ formatDate(feedData.updated_at) }}
              </div>
            </div>
          </section>

          <section class="flex flex-col gap-2 pt-4 border-t border-border-gray">
            <div class="flex items-center justify-between">
              <h2 class="m-0 font-mono text-[11px] uppercase tracking-[0.06em] font-semibold text-graphite">
                Workbench
              </h2>
              <RouterLink
                to="/"
                class="font-mono text-[11px] text-chart-cobalt hover:underline"
              >
                Open →
              </RouterLink>
            </div>
            <div class="flex flex-col divide-y divide-light-gray">
              <RouterLink
                v-for="pb in quickPlaybooks"
                :key="pb.to"
                :to="pb.to"
                class="py-2 flex items-center justify-between text-[13px] text-charcoal hover:text-black transition"
              >
                <span>{{ pb.title }}</span>
                <span class="font-mono text-[11px] text-stone-gray">→</span>
              </RouterLink>
            </div>
          </section>
        </aside>
      </div>
    </main>
  </div>
</template>
