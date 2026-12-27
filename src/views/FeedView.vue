<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import AppBadge from '@/components/AppBadge.vue'
import AppButton from '@/components/AppButton.vue'
import AppCard from '@/components/ui/AppCard.vue'
import AppOptionGroup, { type AppOptionItem } from '@/components/ui/AppOptionGroup.vue'
import AppPinButton from '@/components/ui/AppPinButton.vue'
import AppUpdatingStage from '@/components/ui/AppUpdatingStage.vue'
import {
  fetchLiveFeed,
  translateFeedItems,
  type FeedCategory,
  type FeedItem,
  type FeedResponse,
  type FeedSourceCode,
  type TranslatedFeedItem,
} from '@/api/feed'
import { useDossier } from '@/composables/useDossier'
import {
  resolveFeedItemEnrichment,
  type FeedItemEnrichment,
} from '@/utils/feedPlaybookMapper'

type SourceFilter = 'All' | FeedSourceCode
type CategoryFilter = 'All' | FeedCategory
type SovereignFilter = 'All' | 'EA' | 'US' | 'CZ' | 'PL' | 'UK' | 'CH' | 'DE' | 'JP'
type FeedLanguage = 'EN' | 'RU'

const sourceFilters: SourceFilter[] = [
  'All',
  'ECB',
  'Fed',
  'BIS',
  'CNB',
  'OECD',
  'BoE',
  'SNB',
  'NBP',
]
const categoryFilters: CategoryFilter[] = ['All', 'Policy', 'Forecast', 'Speech', 'Research']
const sovereignFilters: SovereignFilter[] = [
  'All',
  'EA',
  'US',
  'CZ',
  'PL',
  'UK',
  'CH',
  'DE',
  'JP',
]

const languageOptions: ReadonlyArray<AppOptionItem> = [
  { value: 'EN', label: 'EN', title: 'Original English wire' },
  { value: 'RU', label: 'RU', title: 'Russian headline translation' },
]

const selectedSource = ref<SourceFilter>('All')
const selectedCategory = ref<CategoryFilter>('All')
const selectedSovereign = ref<SovereignFilter>('All')
const language = ref<FeedLanguage>('EN')

const feedData = ref<FeedResponse | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)

const translations = ref<Record<string, TranslatedFeedItem>>({})
const translating = ref(false)
const translateError = ref<string | null>(null)

const { isFeedPinned, togglePinFeed } = useDossier()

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

const enrichmentByItemId = computed<Record<string, FeedItemEnrichment>>(() => {
  const out: Record<string, FeedItemEnrichment> = {}
  for (const item of feedData.value?.items ?? []) {
    out[item.id] = resolveFeedItemEnrichment(item)
  }
  return out
})

const getEnrichment = (item: FeedItem): FeedItemEnrichment =>
  enrichmentByItemId.value[item.id] ?? resolveFeedItemEnrichment(item)

const filteredFeed = computed<FeedItem[]>(() => {
  const list = feedData.value?.items ?? []
  return list.filter((item) => {
    const matchesSource = selectedSource.value === 'All' || item.source === selectedSource.value
    const matchesCategory =
      selectedCategory.value === 'All' || item.category === selectedCategory.value
    if (!matchesSource || !matchesCategory) return false
    if (selectedSovereign.value === 'All') return true
    const enrichment = getEnrichment(item)
    return enrichment.countries.includes(selectedSovereign.value)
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

const handleTogglePin = (item: FeedItem) => {
  const enrichment = getEnrichment(item)
  const tr = translations.value[item.id]
  togglePinFeed({
    id: item.id,
    source: item.source,
    category: item.category,
    title: item.title,
    title_ru: tr?.title_ru,
    summary: item.summary,
    summary_ru: tr?.summary_ru,
    url: item.url,
    published_at: item.published_at,
    country_tags: enrichment.countries,
    playbook_hints: enrichment.playbookIds,
  })
}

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
  selectedSovereign.value = 'All'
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

      <!-- Top-Overline (N-03) Multi-Axis Filter Plate: Institution | Type | Sovereign -->
      <AppCard ticks="top" class="px-4 py-0 flex flex-col divide-y divide-hairline">
        <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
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
        </div>

        <!-- Sovereign Filter Strip -->
        <div
          class="py-1.5 flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Sovereign economy filter"
        >
          <span class="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-muted mr-1">
            Sovereign:
          </span>
          <button
            v-for="sov in sovereignFilters"
            :key="sov"
            type="button"
            @click="selectedSovereign = sov"
            :class="[
              'px-2 py-0.5 font-mono text-[11px] border transition-colors cursor-pointer select-none',
              selectedSovereign === sov
                ? 'bg-accent border-accent text-accent-ink font-semibold'
                : 'bg-subtle border-hairline text-ink-secondary hover:border-strong hover:text-ink-primary',
            ]"
          >
            {{ sov === 'All' ? 'All' : sov }}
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
        class="ml-alert px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12.5px]"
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
          class="py-3.5 grid grid-cols-1 sm:grid-cols-[175px_minmax(0,1fr)] gap-2 sm:gap-6"
        >
          <div class="h-4 w-24 bg-subtle" />
          <div class="flex flex-col gap-2">
            <div class="h-4 w-2/3 bg-subtle" />
            <div class="h-3.5 w-1/2 bg-muted" />
          </div>
        </div>
      </AppCard>

      <!-- Chronological Wire List -->
      <AppUpdatingStage
        v-else-if="filteredFeed.length > 0"
        :loading="loading || translating"
        :label="translating ? 'Translating headlines…' : 'Refreshing central bank wire…'"
      >
      <AppCard
        as="section"
        aria-labelledby="feed-heading"
        class="px-4 py-1 divide-y divide-hairline"
      >
        <article
          v-for="item in filteredFeed"
          :key="item.id"
          class="py-3.5 grid grid-cols-1 sm:grid-cols-[180px_minmax(0,1fr)] gap-2 sm:gap-6 items-start"
        >
          <div class="flex sm:flex-col flex-wrap items-baseline sm:items-start gap-2 sm:gap-1.5 tabular-nums">
            <div class="flex flex-wrap items-center gap-1.5">
              <AppBadge :tone="item.category === 'Policy' ? 'accent' : 'neutral'">
                {{ item.source }}
              </AppBadge>
              <span class="font-mono text-[10.5px] uppercase tracking-[0.04em] text-ink-muted">
                {{ item.category }}
              </span>
            </div>

            <!-- Deterministic Sovereign Tags -->
            <div class="flex flex-wrap items-center gap-1">
              <AppBadge
                v-for="cc in getEnrichment(item).countries"
                :key="`${item.id}-cc-${cc}`"
                :tone="selectedSovereign === cc ? 'accent' : 'neutral'"
                clickable
                :title="`Filter feed by ${cc}`"
                @click="selectedSovereign = selectedSovereign === cc ? 'All' : (cc as SovereignFilter)"
              >
                {{ cc }}
              </AppBadge>
            </div>

            <time v-if="item.published_at" class="font-mono text-[11px] text-ink-muted">
              {{ formatDate(item.published_at) }}
            </time>
          </div>

          <div class="min-w-0 flex flex-col gap-2">
            <div class="flex items-start justify-between gap-3">
              <h2 class="m-0 font-sans text-[15px] font-semibold leading-snug text-ink-primary max-w-[740px]">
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

              <!-- Pin to Dossier -->
              <AppPinButton
                :pinned="isFeedPinned(item.id)"
                size="sm"
                bordered
                pin-title="Pin citation to Research Dossier (/dossier)"
                unpin-title="Pinned to Research Dossier (click to unpin)"
                @toggle="handleTogglePin(item)"
              />
            </div>

            <p
              v-if="displaySummary(item)"
              class="m-0 font-sans text-[13px] leading-relaxed text-ink-secondary line-clamp-2 max-w-[760px]"
            >
              {{ displaySummary(item) }}
            </p>

            <!-- Clickable Playbook Deep-Links into Workbench -->
            <div
              v-if="getEnrichment(item).actions.length > 0"
              class="flex flex-wrap items-center gap-1.5 pt-0.5"
            >
              <RouterLink
                v-for="action in getEnrichment(item).actions"
                :key="`${item.id}-${action.playbookId}-${action.country}`"
                :to="action.to"
                :title="`Launch ${action.playbookTitle} (${action.country}) in Workbench`"
                class="ml-btn ml-btn--compact px-2 py-0.5 font-mono text-[10.5px]"
              >
                {{ action.label }}
              </RouterLink>
            </div>
          </div>
        </article>
      </AppCard>
      </AppUpdatingStage>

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
