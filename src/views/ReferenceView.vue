<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import AppBadge from '@/components/AppBadge.vue'
import AppButton from '@/components/AppButton.vue'
import AppCard from '@/components/ui/AppCard.vue'
import AppFilterInput from '@/components/ui/AppFilterInput.vue'
import AppSelect, { type AppSelectOption } from '@/components/ui/AppSelect.vue'
import {
  fetchReferenceCatalog,
  type ReferenceCatalogResponse,
  type ReferenceConceptInfo,
} from '@/api/reference'

const catalog = ref<ReferenceCatalogResponse | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)

const activeTab = ref<'concepts' | 'playbooks'>('concepts')
const search = ref('')
const selectedCategory = ref<string>('all')
const selectedSource = ref<string>('all')
const expandedConcepts = ref<Record<string, boolean>>({})

let abortController: AbortController | null = null

const TRANSFORM_LABELS: Record<string, string> = {
  level: 'Level',
  yoy_pct: 'YoY %',
  qoq_pct: 'QoQ %',
  mom_pct: 'MoM %',
  diff1: 'First difference',
  log_diff: 'Log difference',
  pct_gdp: '% of GDP',
  index: 'Index',
}

const formatLabel = (raw: string | null | undefined): string => {
  if (!raw) return ''
  const mapped = TRANSFORM_LABELS[raw.toLowerCase()]
  if (mapped) return mapped
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch, idx) => (idx === 0 ? ch.toUpperCase() : ch))
}

const categoryOptions = computed<AppSelectOption[]>(() => {
  const cats = catalog.value?.categories ?? []
  return [
    { value: 'all', label: 'All categories' },
    ...cats.map((cat) => ({ value: cat, label: formatLabel(cat) })),
  ]
})

const sourceOptions = computed<AppSelectOption[]>(() => {
  const srcs = catalog.value?.sources ?? []
  return [
    { value: 'all', label: 'All sources' },
    ...srcs.map((src) => ({ value: src, label: src })),
  ]
})

const toggleBindings = (conceptId: string) => {
  expandedConcepts.value = {
    ...expandedConcepts.value,
    [conceptId]: !expandedConcepts.value[conceptId],
  }
}

const loadCatalog = async () => {
  abortController?.abort()
  const ctrl = new AbortController()
  abortController = ctrl
  loading.value = true
  error.value = null
  try {
    catalog.value = await fetchReferenceCatalog(ctrl.signal)
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    error.value = err instanceof Error ? err.message : 'Unable to load reference catalog.'
  } finally {
    if (abortController === ctrl) abortController = null
    loading.value = false
  }
}

const filteredConcepts = computed<ReferenceConceptInfo[]>(() => {
  const list = catalog.value?.concepts ?? []
  const q = search.value.trim().toLowerCase()
  return list.filter((c) => {
    if (selectedCategory.value !== 'all' && c.category !== selectedCategory.value) return false
    if (selectedSource.value !== 'all' && !c.sources.includes(selectedSource.value)) return false
    if (!q) return true
    const hay = [
      c.concept_id,
      c.title,
      c.category,
      c.unit,
      c.description,
      ...c.sources,
      ...c.bindings.map((b) => b.dataset),
    ]
      .join(' ')
      .toLowerCase()
    return hay.includes(q)
  })
})

const filteredPlaybooks = computed(() => {
  const list = catalog.value?.playbooks ?? []
  const q = search.value.trim().toLowerCase()
  if (!q) return list
  return list.filter((p) =>
    `${p.module_code} ${p.title} ${p.title_ru} ${p.subtitle} ${p.theory_note} ${p.category}`
      .toLowerCase()
      .includes(q),
  )
})

onMounted(() => {
  void loadCatalog()
})

onBeforeUnmount(() => {
  abortController?.abort()
})
</script>

<template>
  <div class="min-h-full bg-canvas text-ink-primary font-sans">
    <main class="max-w-[1120px] mx-auto px-5 py-6 flex flex-col gap-4">
      <!-- Page Header & Top-Overline (N-03) Section Tabs -->
      <AppCard
        as="section"
        ticks="top"
        class="px-4 py-0 flex flex-wrap items-center justify-between gap-4"
      >
        <div class="py-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1
            class="m-0 font-display font-semibold text-[19px] tracking-[-0.024em] leading-snug text-ink-primary"
          >
            Dataset &amp; methodology reference
          </h1>
          <span v-if="catalog" class="font-mono text-[11.5px] text-ink-muted tabular-nums">
            {{ catalog.concept_count }} concepts, {{ catalog.playbook_count }} playbooks
          </span>
        </div>

        <div role="tablist" aria-label="Reference sections" class="flex items-center gap-2">
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'concepts'"
            @click="activeTab = 'concepts'"
            :class="[
              'ml-nav-tab h-11 px-2.5 text-[13px]',
              activeTab === 'concepts' ? 'ml-nav-tab--active' : '',
            ]"
          >
            Concepts
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'playbooks'"
            @click="activeTab = 'playbooks'"
            :class="[
              'ml-nav-tab h-11 px-2.5 text-[13px]',
              activeTab === 'playbooks' ? 'ml-nav-tab--active' : '',
            ]"
          >
            Playbooks
          </button>
        </div>
      </AppCard>

      <!-- Filter & Search Row (D-03 Recessed Wells) -->
      <div class="flex flex-wrap items-center gap-2">
        <AppFilterInput
          v-model="search"
          class="flex-1 min-w-[240px]"
          :placeholder="
            activeTab === 'concepts'
              ? 'Filter concepts, dataset codes, or descriptions'
              : 'Filter playbooks or methodology notes'
          "
        />

        <template v-if="activeTab === 'concepts' && catalog">
          <AppSelect
            v-model="selectedCategory"
            :options="categoryOptions"
            aria-label="Filter by category"
            class="min-w-[180px]"
            panel-min-width="210px"
          />

          <AppSelect
            v-model="selectedSource"
            :options="sourceOptions"
            aria-label="Filter by source"
            class="min-w-[150px]"
            panel-min-width="170px"
          />
        </template>
      </div>

      <!-- Error / Loading -->
      <div
        v-if="error"
        role="alert"
        class="ml-alert flex items-center justify-between gap-3"
      >
        <span>{{ error }}</span>
        <AppButton variant="compact" @click="loadCatalog">
          Retry
        </AppButton>
      </div>
      <div v-else-if="loading && !catalog" class="font-mono text-[12px] text-ink-muted">
        Loading reference catalog…
      </div>

      <!-- Concepts Table (T-03 Statistical Matrix Grid) -->
      <AppCard v-else-if="activeTab === 'concepts'" class="p-3.5 overflow-x-auto">
        <table class="ml-table text-left">
          <thead>
            <tr>
              <th scope="col">Concept</th>
              <th scope="col">Unit &amp; form</th>
              <th scope="col">Upstream bindings</th>
              <th scope="col">Economies</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="c in filteredConcepts" :key="c.concept_id">
              <td class="align-top max-w-[340px]">
                <div class="text-[13px] font-semibold text-ink-primary leading-snug">
                  {{ c.title }}
                </div>
                <div class="mt-1 flex flex-wrap items-center gap-1.5">
                  <AppBadge tone="neutral">{{ formatLabel(c.category) }}</AppBadge>
                  <span class="font-mono text-[11px] text-accent-text">{{ c.concept_id }}</span>
                </div>
                <p
                  v-if="c.description"
                  class="m-0 mt-1.5 text-[12px] text-ink-secondary leading-relaxed"
                >
                  {{ c.description }}
                </p>
              </td>

              <td class="align-top whitespace-nowrap text-[12px]">
                <div class="font-mono text-[11.5px] text-ink-primary">{{ c.unit }}</div>
                <div class="mt-0.5 text-[11px] text-ink-muted">
                  {{ formatLabel(c.preferred_transform)
                  }}<template v-if="c.nature_hint"
                    >, {{ formatLabel(c.nature_hint).toLowerCase() }}</template
                  >
                </div>
              </td>

              <td class="align-top">
                <div
                  v-for="(b, idx) in expandedConcepts[c.concept_id]
                    ? c.bindings
                    : c.bindings.slice(0, 4)"
                  :key="idx"
                  class="leading-relaxed flex flex-wrap items-baseline gap-x-1.5 text-[12px]"
                >
                  <span class="font-mono font-semibold text-[11px] text-ink-primary">{{
                    b.source
                  }}</span>
                  <span class="font-mono text-[11px] text-ink-secondary">{{ b.dataset }}</span>
                  <span v-if="b.freq_hint" class="font-mono text-[10.5px] text-ink-muted">
                    ({{ b.freq_hint }})
                  </span>
                </div>
                <button
                  v-if="c.bindings.length > 4"
                  type="button"
                  @click="toggleBindings(c.concept_id)"
                  class="mt-1 p-0 bg-transparent border-none font-mono text-[11px] text-accent-text underline decoration-accent hover:text-ink-primary cursor-pointer"
                >
                  {{
                    expandedConcepts[c.concept_id]
                      ? 'Show fewer'
                      : `+${c.bindings.length - 4} more`
                  }}
                </button>
              </td>

              <td class="align-top font-mono text-[11px] text-ink-muted leading-relaxed max-w-[190px]">
                {{ c.regions.join(', ') }}
              </td>
            </tr>
          </tbody>
        </table>
      </AppCard>

      <!-- Playbooks Methodology List -->
      <AppCard v-else class="px-4 py-1 divide-y divide-hairline">
        <article
          v-for="pb in filteredPlaybooks"
          :key="pb.id"
          class="py-4 flex flex-col gap-1.5"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2.5">
              <AppBadge :tone="pb.module_code === 'MATRIX' ? 'accent' : 'neutral'">
                {{ pb.module_code }}
              </AppBadge>
              <h2 class="m-0 font-sans font-semibold text-[15px] leading-snug">
                <RouterLink
                  :to="`/?playbook=${pb.id}`"
                  class="text-ink-primary hover:text-accent-text transition-colors"
                >
                  {{ pb.title }}
                </RouterLink>
              </h2>
            </div>
            <AppBadge v-if="pb.category" variant="subtle">
              {{ formatLabel(pb.category) }}
            </AppBadge>
          </div>
          <p class="m-0 text-[13px] text-ink-secondary max-w-[840px]">
            {{ pb.subtitle }}
          </p>
          <p
            v-if="pb.theory_note"
            class="m-0 text-[12px] text-ink-muted leading-relaxed max-w-[840px]"
          >
            {{ pb.theory_note }}
          </p>
        </article>
      </AppCard>
    </main>
  </div>
</template>
