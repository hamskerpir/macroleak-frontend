<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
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
    `${p.title} ${p.title_ru} ${p.subtitle} ${p.theory_note} ${p.category}`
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
  <div class="min-h-full bg-white text-black font-sans">
    <main class="max-w-[1120px] mx-auto px-5 py-6 flex flex-col gap-5">
      <!-- Page Header & Underline Section Tabs -->
      <header class="border-b border-border-gray flex flex-wrap items-end justify-between gap-4">
        <div class="pb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 class="m-0 font-sans font-semibold text-[18px] tracking-tight leading-snug text-black">
            Dataset &amp; methodology reference
          </h1>
          <span v-if="catalog" class="text-[12px] text-stone-gray tabular-nums">
            {{ catalog.concept_count }} concepts, {{ catalog.playbook_count }} playbooks
          </span>
        </div>

        <div role="tablist" aria-label="Reference sections" class="flex items-center gap-5">
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'concepts'"
            @click="activeTab = 'concepts'"
            :class="[
              'relative pb-3 p-0 bg-transparent border-none font-sans text-[13px] transition-colors cursor-pointer',
              activeTab === 'concepts'
                ? 'text-black font-semibold'
                : 'text-stone-gray hover:text-black',
            ]"
          >
            Concepts
            <span
              v-if="activeTab === 'concepts'"
              class="absolute inset-x-0 -bottom-px h-[1.5px] bg-black"
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'playbooks'"
            @click="activeTab = 'playbooks'"
            :class="[
              'relative pb-3 p-0 bg-transparent border-none font-sans text-[13px] transition-colors cursor-pointer',
              activeTab === 'playbooks'
                ? 'text-black font-semibold'
                : 'text-stone-gray hover:text-black',
            ]"
          >
            Playbooks
            <span
              v-if="activeTab === 'playbooks'"
              class="absolute inset-x-0 -bottom-px h-[1.5px] bg-black"
              aria-hidden="true"
            />
          </button>
        </div>
      </header>

      <!-- Filter & Search Row -->
      <div class="flex flex-wrap items-center gap-2">
        <input
          v-model="search"
          type="text"
          :placeholder="
            activeTab === 'concepts'
              ? 'Filter concepts, dataset codes, or descriptions'
              : 'Filter playbooks or methodology notes'
          "
          class="flex-1 min-w-[240px] h-8 px-2.5 rounded-[3px] border border-border-gray bg-white font-sans text-[13px] text-black placeholder:text-stone-gray focus:outline-none focus:border-black"
        />

        <template v-if="activeTab === 'concepts' && catalog">
          <select
            v-model="selectedCategory"
            aria-label="Filter by category"
            class="h-8 px-2.5 rounded-[3px] border border-border-gray bg-white font-sans text-[12px] text-charcoal cursor-pointer focus:outline-none focus:border-black"
          >
            <option value="all">All categories</option>
            <option v-for="cat in catalog.categories" :key="cat" :value="cat">
              {{ formatLabel(cat) }}
            </option>
          </select>

          <select
            v-model="selectedSource"
            aria-label="Filter by source"
            class="h-8 px-2.5 rounded-[3px] border border-border-gray bg-white font-sans text-[12px] text-charcoal cursor-pointer focus:outline-none focus:border-black"
          >
            <option value="all">All sources</option>
            <option v-for="src in catalog.sources" :key="src" :value="src">
              {{ src }}
            </option>
          </select>
        </template>
      </div>

      <!-- Error / Loading -->
      <div
        v-if="error"
        role="alert"
        class="py-2.5 px-3 rounded-[3px] border border-border-gray bg-warm-white text-[12px] text-charcoal flex items-center justify-between gap-3"
      >
        <span>{{ error }}</span>
        <button
          type="button"
          @click="loadCatalog"
          class="px-2.5 py-1 rounded-[3px] border border-border-gray bg-white font-sans text-[12px] font-medium text-black hover:border-smoke cursor-pointer"
        >
          Retry
        </button>
      </div>
      <div v-else-if="loading && !catalog" class="text-[12px] text-stone-gray">
        Loading reference catalog…
      </div>

      <!-- Concepts Table -->
      <div v-else-if="activeTab === 'concepts'" class="overflow-x-auto">
        <table class="w-full border-collapse text-left">
          <thead>
            <tr class="border-b border-border-gray font-sans text-[11px] text-stone-gray">
              <th scope="col" class="pb-2 pr-5 font-medium">Concept</th>
              <th scope="col" class="pb-2 pr-5 font-medium">Unit &amp; form</th>
              <th scope="col" class="pb-2 pr-5 font-medium">Upstream bindings</th>
              <th scope="col" class="pb-2 font-medium">Economies</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-light-gray">
            <tr
              v-for="c in filteredConcepts"
              :key="c.concept_id"
              class="hover:bg-warm-white/60 transition-colors"
            >
              <td class="py-3 pr-5 align-top max-w-[340px]">
                <div class="text-[13px] font-medium text-black leading-snug">{{ c.title }}</div>
                <div class="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-[11px] text-stone-gray">
                  <span>{{ formatLabel(c.category) }}</span>
                  <span class="font-mono">{{ c.concept_id }}</span>
                </div>
                <p v-if="c.description" class="m-0 mt-1 text-[12px] text-graphite leading-relaxed">
                  {{ c.description }}
                </p>
              </td>

              <td class="py-3 pr-5 align-top whitespace-nowrap text-[12px]">
                <div class="text-charcoal">{{ c.unit }}</div>
                <div class="mt-0.5 text-[11px] text-stone-gray">
                  {{ formatLabel(c.preferred_transform)
                  }}<template v-if="c.nature_hint">, {{ formatLabel(c.nature_hint).toLowerCase() }}</template>
                </div>
              </td>

              <td class="py-3 pr-5 align-top">
                <div
                  v-for="(b, idx) in expandedConcepts[c.concept_id]
                    ? c.bindings
                    : c.bindings.slice(0, 4)"
                  :key="idx"
                  class="leading-relaxed flex flex-wrap items-baseline gap-x-1.5 text-[12px]"
                >
                  <span class="font-medium text-black">{{ b.source }}</span>
                  <span class="font-mono text-[11px] text-charcoal">{{ b.dataset }}</span>
                  <span v-if="b.freq_hint" class="text-[11px] text-stone-gray">
                    ({{ b.freq_hint }})
                  </span>
                </div>
                <button
                  v-if="c.bindings.length > 4"
                  type="button"
                  @click="toggleBindings(c.concept_id)"
                  class="mt-0.5 p-0 bg-transparent border-none font-sans text-[11px] text-chart-cobalt hover:underline cursor-pointer"
                >
                  {{
                    expandedConcepts[c.concept_id]
                      ? 'Show fewer'
                      : `+${c.bindings.length - 4} more`
                  }}
                </button>
              </td>

              <td class="py-3 align-top font-mono text-[11px] text-stone-gray leading-relaxed max-w-[190px]">
                {{ c.regions.join(', ') }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Playbooks Methodology List -->
      <div v-else class="divide-y divide-light-gray">
        <article
          v-for="pb in filteredPlaybooks"
          :key="pb.id"
          class="py-4 flex flex-col gap-1"
        >
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h2 class="m-0 font-sans font-semibold text-[15px] leading-snug">
              <RouterLink
                :to="`/?playbook=${pb.id}`"
                class="text-black hover:text-chart-cobalt transition-colors"
              >
                {{ pb.title }}
              </RouterLink>
            </h2>
            <span v-if="pb.category" class="text-[12px] text-stone-gray">
              {{ formatLabel(pb.category) }}
            </span>
          </div>
          <p class="m-0 text-[13px] text-charcoal max-w-[820px]">
            {{ pb.subtitle }}
          </p>
          <p v-if="pb.theory_note" class="m-0 mt-0.5 text-[12px] text-graphite leading-relaxed max-w-[820px]">
            {{ pb.theory_note }}
          </p>
        </article>
      </div>
    </main>
  </div>
</template>
