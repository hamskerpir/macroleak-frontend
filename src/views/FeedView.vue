<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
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
type CategoryFilter = 'All' | FeedCategory
type FeedLanguage = 'EN' | 'RU'

const sourceFilters: SourceFilter[] = ['All', 'ECB', 'Fed', 'BIS', 'CNB', 'OECD']
const categoryFilters: CategoryFilter[] = ['All', 'Policy', 'Forecast', 'Speech', 'Research']

const selectedSource = ref<SourceFilter>('All')
const selectedCategory = ref<CategoryFilter>('All')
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
    const matchesCategory =
      selectedCategory.value === 'All' || item.category === selectedCategory.value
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
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const resetFilters = () => {
  selectedSource.value = 'All'
  selectedCategory.value = 'All'
}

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
    <main class="max-w-[1120px] mx-auto px-5 py-6 flex flex-col gap-5">
      <!-- Page Header -->
      <header class="flex flex-wrap items-baseline justify-between gap-3">
        <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1
            id="feed-heading"
            class="m-0 font-sans text-[18px] font-semibold tracking-tight leading-snug text-black"
          >
            Central bank feed
          </h1>
          <span class="text-[12px] text-stone-gray tabular-nums">
            {{ filteredFeed.length }} items<template v-if="feedData?.updated_at"
              >, updated {{ formatDate(feedData.updated_at) }}</template
            ><template v-if="feedData?.sources_failed?.length"
              >, unavailable: {{ feedData.sources_failed.join(', ') }}</template
            >
          </span>
        </div>

        <div class="flex items-center gap-2.5">
          <div role="group" aria-label="Feed language" class="inline-flex items-center gap-1.5">
            <button
              type="button"
              @click="language = 'EN'"
              :class="[
                'p-0 bg-transparent border-none font-sans text-[12px] transition-colors cursor-pointer',
                language === 'EN'
                  ? 'text-black font-semibold'
                  : 'text-stone-gray hover:text-black',
              ]"
            >
              EN
            </button>
            <span class="h-3 w-px bg-border-gray" aria-hidden="true" />
            <button
              type="button"
              @click="language = 'RU'"
              :class="[
                'p-0 bg-transparent border-none font-sans text-[12px] transition-colors cursor-pointer',
                language === 'RU'
                  ? 'text-black font-semibold'
                  : 'text-stone-gray hover:text-black',
              ]"
            >
              RU
            </button>
          </div>

          <button
            type="button"
            :disabled="loading"
            aria-label="Refresh feed"
            title="Refresh central bank RSS feeds"
            @click="loadFeed(true)"
            class="w-7 h-7 inline-flex items-center justify-center rounded-[3px] bg-transparent border-none text-stone-gray opacity-60 hover:opacity-100 hover:text-black transition cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <svg
              aria-hidden="true"
              width="13"
              height="13"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
              :class="loading ? 'animate-spin' : ''"
            >
              <path d="M13.5 8a5.5 5.5 0 1 1-1.4-3.65" />
              <path d="M13.5 2.75v2.75h-2.75" />
            </svg>
          </button>
        </div>
      </header>

      <!-- Unified Underline Filter Bar -->
      <div
        class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-border-gray"
      >
        <div class="flex flex-wrap items-center gap-4" role="group" aria-label="Source filter">
          <button
            v-for="src in sourceFilters"
            :key="src"
            type="button"
            @click="selectedSource = src"
            :class="[
              'relative pb-2.5 p-0 bg-transparent border-none font-sans text-[12px] transition-colors cursor-pointer',
              selectedSource === src
                ? 'text-black font-semibold'
                : 'text-stone-gray hover:text-black',
            ]"
          >
            {{ src === 'All' ? 'All institutions' : src }}
            <span
              v-if="selectedSource === src"
              class="absolute inset-x-0 -bottom-px h-[1.5px] bg-black"
              aria-hidden="true"
            />
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-4" role="group" aria-label="Category filter">
          <button
            v-for="cat in categoryFilters"
            :key="cat"
            type="button"
            @click="selectedCategory = cat"
            :class="[
              'relative pb-2.5 p-0 bg-transparent border-none font-sans text-[12px] transition-colors cursor-pointer',
              selectedCategory === cat
                ? 'text-black font-semibold'
                : 'text-stone-gray hover:text-black',
            ]"
          >
            {{ cat === 'All' ? 'All types' : cat }}
            <span
              v-if="selectedCategory === cat"
              class="absolute inset-x-0 -bottom-px h-[1.5px] bg-black"
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      <!-- Status & Error Notices -->
      <div v-if="translating" class="text-[12px] text-stone-gray">
        Translating headlines to Russian…
      </div>
      <div v-if="translateError" class="text-[12px] text-chart-vermilion">
        {{ translateError }}
      </div>
      <div
        v-if="error"
        role="alert"
        class="py-2.5 px-3 rounded-[3px] border border-border-gray bg-warm-white text-[12px] text-charcoal flex items-center justify-between gap-3"
      >
        <span>{{ error }}</span>
        <button
          type="button"
          @click="loadFeed(true)"
          class="px-2.5 py-1 rounded-[3px] border border-border-gray bg-white font-sans text-[12px] font-medium text-black hover:border-smoke cursor-pointer"
        >
          Retry
        </button>
      </div>

      <!-- Loading State -->
      <div v-if="loading && !feedData" class="divide-y divide-light-gray">
        <div
          v-for="i in 6"
          :key="i"
          class="py-3.5 grid grid-cols-1 sm:grid-cols-[150px_minmax(0,1fr)] gap-2 sm:gap-6"
        >
          <div class="h-3.5 w-24 bg-sand rounded-[2px]" />
          <div class="flex flex-col gap-2">
            <div class="h-4 w-2/3 bg-sand rounded-[2px]" />
            <div class="h-3.5 w-1/2 bg-light-gray rounded-[2px]" />
          </div>
        </div>
      </div>

      <!-- Chronological Wire List -->
      <section
        v-else-if="filteredFeed.length > 0"
        aria-labelledby="feed-heading"
        class="divide-y divide-light-gray"
      >
        <article
          v-for="item in filteredFeed"
          :key="item.id"
          class="py-3.5 grid grid-cols-1 sm:grid-cols-[150px_minmax(0,1fr)] gap-1.5 sm:gap-6 items-baseline"
        >
          <div class="flex sm:flex-col items-baseline gap-2 sm:gap-0.5 text-[11px] tabular-nums">
            <div class="flex items-baseline gap-2">
              <span class="font-mono font-semibold text-black">{{ item.source }}</span>
              <span class="font-sans text-stone-gray">{{ item.category }}</span>
            </div>
            <time v-if="item.published_at" class="font-mono text-stone-gray">
              {{ formatDate(item.published_at) }}
            </time>
          </div>

          <div class="min-w-0 max-w-[760px]">
            <h2 class="m-0 font-sans text-[15px] font-semibold leading-snug text-black">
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
              class="m-0 mt-1 font-sans text-[13px] leading-relaxed text-graphite line-clamp-2"
            >
              {{ displaySummary(item) }}
            </p>
          </div>
        </article>
      </section>

      <!-- Empty State -->
      <div
        v-else-if="!loading"
        class="py-8 flex items-center justify-between gap-4 border-b border-light-gray"
      >
        <p class="m-0 text-[13px] text-stone-gray">No items match the selected filters.</p>
        <button
          type="button"
          @click="resetFilters"
          class="p-0 bg-transparent border-none font-sans text-[12px] text-chart-cobalt hover:underline cursor-pointer"
        >
          Reset filters
        </button>
      </div>
    </main>
  </div>
</template>
