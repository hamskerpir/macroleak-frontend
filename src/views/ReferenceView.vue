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

let abortController: AbortController | null = null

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
    `${p.id} ${p.title} ${p.title_ru} ${p.subtitle} ${p.theory_note} ${p.category}`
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
    <main class="max-w-[1180px] mx-auto px-4 sm:px-6 py-6 flex flex-col gap-5">
      <!-- Header -->
      <div class="pb-3 border-b border-border-gray flex flex-wrap items-baseline justify-between gap-3">
        <div class="flex items-baseline gap-3">
          <h1 class="m-0 font-sans font-semibold text-[19px] tracking-tight text-black">
            Dataset &amp; methodology reference
          </h1>
          <span v-if="catalog" class="font-mono text-[11px] text-stone-gray tabular-nums">
            {{ catalog.concept_count }} concepts, {{ catalog.playbook_count }} playbooks
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Reference sections"
          class="inline-flex items-center p-0.5 rounded-[3px] bg-sand border border-border-gray"
        >
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'concepts'"
            @click="activeTab = 'concepts'"
            :class="[
              'px-2.5 py-1 rounded-[2px] font-mono text-[11px] transition cursor-pointer border-none',
              activeTab === 'concepts'
                ? 'bg-white text-black font-semibold'
                : 'bg-transparent text-stone-gray hover:text-black',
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
              'px-2.5 py-1 rounded-[2px] font-mono text-[11px] transition cursor-pointer border-none',
              activeTab === 'playbooks'
                ? 'bg-white text-black font-semibold'
                : 'bg-transparent text-stone-gray hover:text-black',
            ]"
          >
            Playbooks
          </button>
        </div>
      </div>

      <!-- Filter & Search Row -->
      <div class="flex flex-wrap items-center gap-2">
        <input
          v-model="search"
          type="text"
          placeholder="Filter concepts or dataset codes"
          class="flex-1 min-w-[240px] h-8 px-2.5 rounded-[3px] border border-border-gray bg-white text-[13px] text-black placeholder:text-stone-gray focus:outline-none focus:border-black"
        />

        <template v-if="activeTab === 'concepts' && catalog">
          <select
            v-model="selectedCategory"
            aria-label="Filter by category"
            class="h-8 px-2 rounded-[3px] border border-border-gray bg-white font-mono text-[11px] text-charcoal cursor-pointer"
          >
            <option value="all">All categories</option>
            <option v-for="cat in catalog.categories" :key="cat" :value="cat">
              {{ cat }}
            </option>
          </select>

          <select
            v-model="selectedSource"
            aria-label="Filter by source"
            class="h-8 px-2 rounded-[3px] border border-border-gray bg-white font-mono text-[11px] text-charcoal cursor-pointer"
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
        class="p-3 rounded-[3px] border border-silver bg-warm-white text-[13px] text-charcoal flex items-center justify-between"
      >
        <span>{{ error }}</span>
        <button
          type="button"
          @click="loadCatalog"
          class="px-2.5 py-1 rounded-[3px] border border-silver bg-white font-mono text-[11px] cursor-pointer"
        >
          Retry
        </button>
      </div>
      <div v-else-if="loading && !catalog" class="font-mono text-[12px] text-stone-gray animate-pulse">
        Loading canonical catalog…
      </div>

      <!-- Concepts Table -->
      <div v-else-if="activeTab === 'concepts'" class="overflow-x-auto border-t border-border-gray">
        <table class="w-full border-collapse text-left">
          <thead>
            <tr class="border-b border-border-gray font-mono text-[10px] uppercase tracking-[0.06em] text-stone-gray">
              <th class="py-2 pr-4 font-medium">Concept</th>
              <th class="py-2 pr-4 font-medium">Unit / Transform</th>
              <th class="py-2 pr-4 font-medium">Datasets &amp; Sources</th>
              <th class="py-2 font-medium">Coverage</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-light-gray text-[13px]">
            <tr v-for="c in filteredConcepts" :key="c.concept_id" class="hover:bg-warm-white/70">
              <td class="py-2.5 pr-4 align-top max-w-[320px]">
                <div class="font-medium text-black leading-snug">{{ c.title }}</div>
                <div class="font-mono text-[11px] mt-0.5 flex flex-wrap items-center gap-x-2">
                  <span class="text-charcoal">{{ c.concept_id }}</span>
                  <span class="text-stone-gray">{{ c.category }}</span>
                </div>
                <p v-if="c.description" class="m-0 mt-1 text-[12px] text-graphite leading-snug">
                  {{ c.description }}
                </p>
              </td>
              <td class="py-2.5 pr-4 align-top font-mono text-[11px] text-charcoal whitespace-nowrap">
                <div>{{ c.unit }}</div>
                <div class="text-stone-gray mt-0.5 flex items-center gap-x-2">
                  <span>{{ c.preferred_transform }}</span>
                  <span class="text-stone-gray/70">{{ c.nature_hint }}</span>
                </div>
              </td>
              <td class="py-2.5 pr-4 align-top font-mono text-[11px] text-charcoal">
                <div v-for="(b, idx) in c.bindings.slice(0, 4)" :key="idx" class="leading-relaxed">
                  <span class="font-semibold text-black">{{ b.source }}</span>
                  <span class="text-stone-gray">:</span>
                  <span>{{ b.dataset }}</span>
                  <span class="text-stone-gray"> ({{ b.freq_hint }})</span>
                </div>
                <div v-if="c.bindings.length > 4" class="text-[10.5px] text-stone-gray">
                  +{{ c.bindings.length - 4 }} more bindings
                </div>
              </td>
              <td class="py-2.5 align-top font-mono text-[11px] text-stone-gray max-w-[180px]">
                {{ c.regions.join(', ') }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Playbooks Methodology Table -->
      <div v-else class="divide-y divide-border-gray border-t border-border-gray">
        <article
          v-for="pb in filteredPlaybooks"
          :key="pb.id"
          class="py-3.5 flex flex-col gap-1.5"
        >
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <div class="flex items-baseline gap-2.5">
              <h2 class="m-0 font-sans font-semibold text-[15px] text-black">
                {{ pb.title }}
              </h2>
              <span class="font-mono text-[11px] text-stone-gray">
                {{ pb.id }}
              </span>
            </div>
            <RouterLink
              :to="`/?playbook=${pb.id}`"
              class="font-mono text-[11px] text-chart-cobalt hover:underline"
            >
              Open in Workbench →
            </RouterLink>
          </div>
          <p class="m-0 text-[13px] text-charcoal">
            {{ pb.subtitle }}
          </p>
          <p v-if="pb.theory_note" class="m-0 text-[12px] text-graphite leading-relaxed">
            {{ pb.theory_note }}
          </p>
        </article>
      </div>
    </main>
  </div>
</template>
