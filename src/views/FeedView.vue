<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AppBadge from '@/components/AppBadge.vue'
import AppButton from '@/components/AppButton.vue'
import AppCard from '@/components/ui/AppCard.vue'
import AppOptionGroup, { type AppOptionItem } from '@/components/ui/AppOptionGroup.vue'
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
const languageOptions: ReadonlyArray<AppOptionItem> = [
  { value: 'EN', label: 'EN', title: 'Original English wire' },
  { value: 'RU', label: 'RU', title: 'Russian headline translation' },
]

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
  <div class="min-h-full bg-canvas text-ink-primary font-sans">
    <main class="max-w-[1120px] mx-auto px-5 py-6 flex flex-col gap-4">
      <!-- Page Header -->
      <header class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1
            id="feed-heading"
            class="m-0 font-display text-[19px] font-semibold tracking-[-0.024em] leading-snug text-ink-primary"
          >
            Central bank feed
          </h1>
          <span class="font-mono text-[11.5px] text-ink-muted tabular-nums">
            {{ filteredFeed.length }} items<template v-if="feedData?.updated_at"
              >, updated {{ formatDate(feedData.updated_at) }}</template
            ><template v-if="feedData?.sources_failed?.length"
              >, unavailable: {{ feedData.sources_failed.join(', ') }}</template
            >
          </span>
        </div>

        <div class="flex items-center gap-2">
          <AppOptionGroup
            :model-value="language"
            :options="languageOptions"
            aria-label="Feed language"
            size="xs"
            @update:model-value="(val) => (language = val as FeedLanguage)"
          />

          <button
            type="button"
            :disabled="loading"
            aria-label="Refresh feed"
            title="Refresh central bank RSS feeds"
            @click="loadFeed(true)"
            class="ml-icon-btn w-7 h-7 disabled:opacity-40 disabled:cursor-not-allowed"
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

      <!-- Top-Overline (N-03) Filter Plate -->
      <AppCard
        ticks="top"
        class="px-4 py-0 flex flex-wrap items-center justify-between gap-x-6 gap-y-1"
      >
        <div class="flex flex-wrap items-center gap-1" role="group" aria-label="Source filter">
          <button
            v-for="src in sourceFilters"
            :key="src"
            type="button"
            @click="selectedSource = src"
            :class="[
              'ml-nav-tab h-9 px-2 text-[12px]',
              selectedSource === src ? 'ml-nav-tab--active' : '',
            ]"
          >
            {{ src === 'All' ? 'All institutions' : src }}
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-1" role="group" aria-label="Category filter">
          <button
            v-for="cat in categoryFilters"
            :key="cat"
            type="button"
            @click="selectedCategory = cat"
            :class="[
              'ml-nav-tab h-9 px-2 text-[12px]',
              selectedCategory === cat ? 'ml-nav-tab--active' : '',
            ]"
          >
            {{ cat === 'All' ? 'All types' : cat }}
          </button>
        </div>
      </AppCard>

      <!-- Status & Error Notices -->
      <div v-if="translating" class="font-mono text-[11.5px] text-ink-muted">
        Translating headlines to Russian…
      </div>
      <div v-if="translateError" class="text-[12px] text-negative">
        {{ translateError }}
      </div>
      <div
        v-if="error"
        role="alert"
        class="ml-alert flex items-center justify-between gap-3"
      >
        <span>{{ error }}</span>
        <AppButton variant="compact" @click="loadFeed(true)">
          Retry
        </AppButton>
      </div>

      <!-- Loading State -->
      <AppCard v-if="loading && !feedData" class="px-4 py-1 divide-y divide-hairline">
        <div
          v-for="i in 6"
          :key="i"
          class="py-3.5 grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] gap-2 sm:gap-6"
        >
          <div class="h-4 w-24 bg-subtle" />
          <div class="flex flex-col gap-2">
            <div class="h-4 w-2/3 bg-subtle" />
            <div class="h-3.5 w-1/2 bg-muted" />
          </div>
        </div>
      </AppCard>

      <!-- Chronological Wire List -->
      <AppCard
        v-else-if="filteredFeed.length > 0"
        as="section"
        aria-labelledby="feed-heading"
        class="px-4 py-1 divide-y divide-hairline"
      >
        <article
          v-for="item in filteredFeed"
          :key="item.id"
          class="py-3.5 grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] gap-1.5 sm:gap-6 items-baseline"
        >
          <div class="flex sm:flex-col items-baseline gap-2 sm:gap-1 tabular-nums">
            <div class="flex items-center gap-2">
              <AppBadge :tone="item.category === 'Policy' ? 'accent' : 'neutral'">
                {{ item.source }}
              </AppBadge>
              <span class="font-mono text-[10.5px] uppercase tracking-[0.04em] text-ink-muted">
                {{ item.category }}
              </span>
            </div>
            <time v-if="item.published_at" class="font-mono text-[11px] text-ink-muted">
              {{ formatDate(item.published_at) }}
            </time>
          </div>

          <div class="min-w-0 max-w-[760px]">
            <h2 class="m-0 font-sans text-[15px] font-semibold leading-snug text-ink-primary">
              <a
                v-if="item.url"
                :href="item.url"
                target="_blank"
                rel="noopener noreferrer"
                class="text-ink-primary hover:text-accent-text transition-colors"
              >
                {{ displayTitle(item) }}
              </a>
              <span v-else>{{ displayTitle(item) }}</span>
            </h2>

            <p
              v-if="displaySummary(item)"
              class="m-0 mt-1 font-sans text-[13px] leading-relaxed text-ink-secondary line-clamp-2"
            >
              {{ displaySummary(item) }}
            </p>
          </div>
        </article>
      </AppCard>

      <!-- Empty State -->
      <AppCard
        v-else-if="!loading"
        ticks="top"
        class="px-4 py-5 flex items-center justify-between gap-4"
      >
        <p class="m-0 text-[13px] text-ink-muted">No items match the selected filters.</p>
        <AppButton variant="compact" @click="resetFilters">
          Reset filters
        </AppButton>
      </AppCard>
    </main>
  </div>
</template>
