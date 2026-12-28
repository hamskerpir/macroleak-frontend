<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import AppBadge from '@/components/AppBadge.vue'
import AppButton from '@/components/AppButton.vue'
import AppCard from '@/components/ui/AppCard.vue'
import AppFilterInput from '@/components/ui/AppFilterInput.vue'
import AppSelect, { type AppSelectOption } from '@/components/ui/AppSelect.vue'
import AppUpdatingStage from '@/components/ui/AppUpdatingStage.vue'
import {
  DEFAULT_SOVEREIGNS,
  FALLBACK_PLAYBOOKS,
  SOVEREIGN_COUNTRIES,
} from '@/api/playbooks'
import {
  fetchReferenceCatalog,
  type ReferenceCatalogResponse,
  type ReferenceConceptInfo,
} from '@/api/reference'
import {
  ECONOMETRIC_ANTIPATTERN_GUARDS,
  ECONOMETRIC_MODEL_PASSPORTS,
} from '@/constants/econometricReference'

type ReferenceTab = 'concepts' | 'playbooks' | 'coverage' | 'models'

const catalog = ref<ReferenceCatalogResponse | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)

const activeTab = ref<ReferenceTab>('concepts')
const search = ref('')
const selectedCategory = ref<string>('all')
const selectedSource = ref<string>('all')
const selectedRegion = ref<string>('all')
const expandedConcepts = ref<Record<string, boolean>>({})

const copiedConceptId = ref<string | null>(null)
let copiedConceptTimer: ReturnType<typeof setTimeout> | null = null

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

const shortCategoryHeader = (raw: string): string => {
  const formatted = formatLabel(raw)
  return formatted.length > 14 ? `${formatted.slice(0, 13)}…` : formatted
}

const sovereignNameByCode = new Map<string, string>(
  SOVEREIGN_COUNTRIES.map((s) => [s.code, s.nameEn]),
)

const matrixSovereigns = computed<string[]>(() => [...DEFAULT_SOVEREIGNS])

const matrixCategories = computed<string[]>(() => {
  const cats = catalog.value?.categories ?? []
  if (cats.length > 0) return cats
  const set = new Set<string>()
  for (const c of catalog.value?.concepts ?? []) {
    if (c.category) set.add(c.category)
  }
  return Array.from(set)
})

const categoryOptions = computed<AppSelectOption[]>(() => [
  { value: 'all', label: 'All categories' },
  ...matrixCategories.value.map((cat) => ({ value: cat, label: formatLabel(cat) })),
])

const sourceOptions = computed<AppSelectOption[]>(() => {
  const srcs = catalog.value?.sources ?? []
  return [
    { value: 'all', label: 'All sources' },
    ...srcs.map((src) => ({ value: src, label: src })),
  ]
})

const regionOptions = computed<AppSelectOption[]>(() => [
  { value: 'all', label: 'All economies' },
  ...matrixSovereigns.value.map((code) => ({
    value: code,
    code,
    label: sovereignNameByCode.get(code) ?? code,
  })),
])

const toggleBindings = (conceptId: string) => {
  expandedConcepts.value = {
    ...expandedConcepts.value,
    [conceptId]: !expandedConcepts.value[conceptId],
  }
}

const resolveConceptFirstRegion = (c: ReferenceConceptInfo): string => {
  if (selectedRegion.value !== 'all' && c.regions.includes(selectedRegion.value)) {
    return selectedRegion.value
  }
  return c.regions[0] || 'CZ'
}

const buildConceptPythonSnippet = (c: ReferenceConceptInfo): string => {
  const region = resolveConceptFirstRegion(c)
  return `MacroClient().get_concept("${c.concept_id}", region="${region}")`
}

const copyConceptPython = async (c: ReferenceConceptInfo) => {
  if (typeof navigator === 'undefined' || !navigator.clipboard) return
  try {
    await navigator.clipboard.writeText(buildConceptPythonSnippet(c))
    copiedConceptId.value = c.concept_id
    if (copiedConceptTimer) clearTimeout(copiedConceptTimer)
    copiedConceptTimer = setTimeout(() => {
      if (copiedConceptId.value === c.concept_id) {
        copiedConceptId.value = null
      }
    }, 1500)
  } catch {
    // Clipboard write denied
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

const conceptCoversRegion = (c: ReferenceConceptInfo, region: string): boolean => {
  if (c.regions.includes(region)) return true
  return c.bindings.some(
    (b) => b.regions.includes(region) || b.regions.includes('*') || b.regions.includes('ALL'),
  )
}

const filteredConcepts = computed<ReferenceConceptInfo[]>(() => {
  const list = catalog.value?.concepts ?? []
  const q = search.value.trim().toLowerCase()
  return list.filter((c) => {
    if (selectedCategory.value !== 'all' && c.category !== selectedCategory.value) return false
    if (selectedSource.value !== 'all' && !c.sources.includes(selectedSource.value)) return false
    if (selectedRegion.value !== 'all' && !conceptCoversRegion(c, selectedRegion.value)) {
      return false
    }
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
  const list = catalog.value?.playbooks?.length ? catalog.value.playbooks : FALLBACK_PLAYBOOKS
  const q = search.value.trim().toLowerCase()
  if (!q) return list
  return list.filter((p) =>
    `${p.module_code} ${p.title} ${p.title_ru} ${p.subtitle} ${p.theory_note} ${p.category}`
      .toLowerCase()
      .includes(q),
  )
})

// =========================================================================
// Live 26 Sovereigns × 12 Categories Coverage Matrix
// =========================================================================
interface CoverageRow {
  region: string
  regionName: string
  countsByCategory: Record<string, number>
  rowTotal: number
}

const coverageRows = computed<CoverageRow[]>(() => {
  const concepts = catalog.value?.concepts ?? []
  const cats = matrixCategories.value
  return matrixSovereigns.value.map((region) => {
    const countsByCategory: Record<string, number> = {}
    let rowTotal = 0
    for (const cat of cats) {
      countsByCategory[cat] = 0
    }
    for (const c of concepts) {
      if (conceptCoversRegion(c, region)) {
        countsByCategory[c.category] = (countsByCategory[c.category] ?? 0) + 1
        rowTotal += 1
      }
    }
    return {
      region,
      regionName: sovereignNameByCode.get(region) ?? region,
      countsByCategory,
      rowTotal,
    }
  })
})

const coverageColumnTotals = computed<Record<string, number>>(() => {
  const totals: Record<string, number> = {}
  for (const cat of matrixCategories.value) {
    totals[cat] = 0
  }
  for (const row of coverageRows.value) {
    for (const cat of matrixCategories.value) {
      totals[cat] = (totals[cat] ?? 0) + (row.countsByCategory[cat] ?? 0)
    }
  }
  return totals
})

const coverageGrandTotal = computed<number>(() =>
  coverageRows.value.reduce((acc, r) => acc + r.rowTotal, 0),
)

const coverageCellClass = (count: number): string => {
  if (count >= 3) {
    return 'bg-accent/15 text-ink-primary font-semibold hover:bg-accent/25'
  }
  if (count >= 1) {
    return 'bg-subtle/75 text-ink-secondary hover:bg-subtle'
  }
  return 'bg-elevated text-ink-muted/60 hover:bg-subtle/40'
}

const drillIntoCoverageCell = (region: string, category: string) => {
  selectedRegion.value = region
  selectedCategory.value = category
  selectedSource.value = 'all'
  search.value = ''
  activeTab.value = 'concepts'
}

const drillIntoCoverageRow = (region: string) => {
  selectedRegion.value = region
  selectedCategory.value = 'all'
  selectedSource.value = 'all'
  search.value = ''
  activeTab.value = 'concepts'
}

const resetConceptFilters = () => {
  selectedCategory.value = 'all'
  selectedSource.value = 'all'
  selectedRegion.value = 'all'
  search.value = ''
}

// =========================================================================
// Filtered Econometric Models & Anti-Pattern Guards
// =========================================================================
const filteredModels = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return ECONOMETRIC_MODEL_PASSPORTS
  return ECONOMETRIC_MODEL_PASSPORTS.filter((m) =>
    `${m.code} ${m.name} ${m.family} ${m.h0} ${m.h1} ${m.boundsAndSpec} ${m.interpretationRule} ${m.playbooks.join(' ')}`
      .toLowerCase()
      .includes(q),
  )
})

const filteredGuards = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return ECONOMETRIC_ANTIPATTERN_GUARDS
  return ECONOMETRIC_ANTIPATTERN_GUARDS.filter((g) =>
    `${g.code} ${g.title} ${g.statisticalFailure} ${g.macroleakGuard}`
      .toLowerCase()
      .includes(q),
  )
})

const searchPlaceholder = computed<string>(() => {
  if (activeTab.value === 'concepts') {
    return 'Filter concepts, dataset codes, or descriptions'
  }
  if (activeTab.value === 'playbooks') {
    return 'Filter playbooks or methodology notes'
  }
  return 'Filter econometric tests, H₀/H₁ hypotheses, or anti-pattern guards'
})

onMounted(() => {
  void loadCatalog()
})

onBeforeUnmount(() => {
  abortController?.abort()
  if (copiedConceptTimer) clearTimeout(copiedConceptTimer)
})
</script>

<template>
  <div class="min-h-full bg-canvas text-ink-primary font-sans">
    <main class="max-w-[1160px] mx-auto px-5 py-6 flex flex-col gap-4">
      <!-- Page Header & Top-Overline (N-03) 4 Section Tabs -->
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
            {{ catalog.concept_count }} concepts · {{ catalog.playbook_count }} playbooks ·
            {{ matrixSovereigns.length }} sovereigns
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Reference sections"
          class="flex items-center gap-1.5 overflow-x-auto no-scrollbar"
        >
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
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'coverage'"
            @click="activeTab = 'coverage'"
            :class="[
              'ml-nav-tab h-11 px-2.5 text-[13px]',
              activeTab === 'coverage' ? 'ml-nav-tab--active' : '',
            ]"
          >
            Coverage Matrix
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'models'"
            @click="activeTab = 'models'"
            :class="[
              'ml-nav-tab h-11 px-2.5 text-[13px]',
              activeTab === 'models' ? 'ml-nav-tab--active' : '',
            ]"
          >
            Models &amp; Tests
          </button>
        </div>
      </AppCard>

      <!-- Filter & Search Row (D-03 Recessed Wells) -->
      <div v-if="activeTab !== 'coverage'" class="flex flex-wrap items-center gap-2">
        <AppFilterInput
          v-model="search"
          class="flex-1 min-w-[240px]"
          :placeholder="searchPlaceholder"
        />

        <template v-if="activeTab === 'concepts' && catalog">
          <AppSelect
            v-model="selectedRegion"
            :options="regionOptions"
            aria-label="Filter by sovereign economy"
            code-width-class="w-7"
            class="min-w-[165px]"
            panel-min-width="195px"
          />

          <AppSelect
            v-model="selectedCategory"
            :options="categoryOptions"
            aria-label="Filter by category"
            class="min-w-[175px]"
            panel-min-width="210px"
          />

          <AppSelect
            v-model="selectedSource"
            :options="sourceOptions"
            aria-label="Filter by source"
            class="min-w-[145px]"
            panel-min-width="170px"
          />

          <AppButton
            v-if="
              selectedRegion !== 'all' ||
              selectedCategory !== 'all' ||
              selectedSource !== 'all' ||
              search.trim()
            "
            variant="compact"
            class="font-mono !text-[11px]"
            @click="resetConceptFilters"
          >
            Reset
          </AppButton>
        </template>
      </div>

      <!-- Error / Loading (for network-backed tabs) -->
      <div
        v-if="error && activeTab !== 'models'"
        role="alert"
        class="ml-alert px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12.5px]"
      >
        <span>{{ error }}</span>
        <AppButton variant="compact" @click="loadCatalog">
          Retry
        </AppButton>
      </div>
      <div
        v-else-if="loading && !catalog && activeTab !== 'models'"
        class="font-mono text-[12px] text-ink-muted"
      >
        Loading reference catalog…
      </div>

      <!-- ================================================================= -->
      <!-- TAB 1: Concepts Table (T-03 Statistical Matrix Grid)              -->
      <!-- ================================================================= -->
      <AppUpdatingStage
        v-else-if="activeTab === 'concepts'"
        :loading="loading && Boolean(catalog)"
        label="Refreshing reference catalog…"
      >
      <AppCard class="p-3.5 overflow-x-auto">
        <div
          v-if="filteredConcepts.length === 0"
          class="py-4 flex items-center justify-between gap-4 text-[13px] text-ink-muted"
        >
          <span>No concepts match the active economy / category filters.</span>
          <AppButton variant="compact" @click="resetConceptFilters">Reset filters</AppButton>
        </div>

        <table v-else class="ml-table text-left">
          <thead>
            <tr>
              <th scope="col">Concept</th>
              <th scope="col">Unit &amp; form</th>
              <th scope="col">Upstream bindings</th>
              <th scope="col">Economies &amp; SDK</th>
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

              <td class="align-top max-w-[220px]">
                <div class="font-mono text-[11px] text-ink-muted leading-relaxed">
                  {{ c.regions.join(', ') }}
                </div>
                <div class="mt-2">
                  <AppButton
                    variant="compact"
                    :active="copiedConceptId === c.concept_id"
                    :title="buildConceptPythonSnippet(c)"
                    class="!px-2 !py-0.5 font-mono !text-[10.5px]"
                    @click="copyConceptPython(c)"
                  >
                    {{ copiedConceptId === c.concept_id ? '✓ Python' : 'Copy Python' }}
                  </AppButton>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </AppCard>
      </AppUpdatingStage>

      <!-- ================================================================= -->
      <!-- TAB 2: Playbooks Methodology List                                 -->
      <!-- ================================================================= -->
      <AppCard v-else-if="activeTab === 'playbooks'" class="px-4 py-1 divide-y divide-hairline">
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

      <!-- ================================================================= -->
      <!-- TAB 3: Live 26 Sovereigns × 12 Categories Coverage Matrix         -->
      <!-- ================================================================= -->
      <AppCard v-else-if="activeTab === 'coverage'" class="p-4 flex flex-col gap-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-col gap-0.5">
            <h2 class="m-0 font-sans text-[14px] font-semibold text-ink-primary">
              Sovereign × Macro Category Bound Concept Matrix ({{ matrixSovereigns.length }} ×
              {{ matrixCategories.length }})
            </h2>
            <span class="font-mono text-[11px] text-ink-muted">
              Click any cell to filter the Concepts catalog for that sovereign economy and category.
            </span>
          </div>

          <!-- Density Legend -->
          <div class="flex flex-wrap items-center gap-3 font-mono text-[10.5px]">
            <span class="inline-flex items-center gap-1.5">
              <span class="inline-block w-3 h-3 border border-hairline bg-accent/15" />
              <span class="text-ink-primary font-semibold">Dense (≥3)</span>
            </span>
            <span class="inline-flex items-center gap-1.5">
              <span class="inline-block w-3 h-3 border border-hairline bg-subtle/75" />
              <span class="text-ink-secondary">Partial (1–2)</span>
            </span>
            <span class="inline-flex items-center gap-1.5">
              <span class="inline-block w-3 h-3 border border-hairline bg-elevated" />
              <span class="text-ink-muted">Fallback-only (0)</span>
            </span>
          </div>
        </div>

        <div class="overflow-x-auto">
          <table class="ml-table tabular-nums text-[11px]">
            <thead>
              <tr>
                <th scope="col" class="whitespace-nowrap">Sovereign</th>
                <th
                  v-for="cat in matrixCategories"
                  :key="`hdr-${cat}`"
                  scope="col"
                  class="text-right whitespace-nowrap"
                  :title="formatLabel(cat)"
                >
                  {{ shortCategoryHeader(cat) }}
                </th>
                <th scope="col" class="text-right whitespace-nowrap">Total</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in coverageRows" :key="row.region">
                <th scope="row" class="whitespace-nowrap font-normal">
                  <button
                    type="button"
                    :title="`View all ${row.rowTotal} bound concepts for ${row.regionName}`"
                    @click="drillIntoCoverageRow(row.region)"
                    class="p-0 bg-transparent border-none text-left inline-flex items-baseline gap-1.5 cursor-pointer group"
                  >
                    <span class="font-mono font-semibold text-accent-text group-hover:underline">{{
                      row.region
                    }}</span>
                    <span class="text-ink-secondary text-[11.5px] group-hover:text-ink-primary">{{
                      row.regionName
                    }}</span>
                  </button>
                </th>

                <td
                  v-for="cat in matrixCategories"
                  :key="`${row.region}-${cat}`"
                  :class="[
                    '!p-0 text-right font-mono transition-colors',
                    coverageCellClass(row.countsByCategory[cat] ?? 0),
                  ]"
                >
                  <button
                    type="button"
                    :title="`${row.regionName} · ${formatLabel(cat)}: ${row.countsByCategory[cat] ?? 0} bound concepts`"
                    @click="drillIntoCoverageCell(row.region, cat)"
                    class="w-full h-full px-2 py-1.5 bg-transparent border-none text-right font-mono text-[11px] text-inherit cursor-pointer"
                  >
                    {{ row.countsByCategory[cat] ?? 0 }}
                  </button>
                </td>

                <td class="text-right font-mono font-semibold text-ink-primary bg-subtle/50">
                  {{ row.rowTotal }}
                </td>
              </tr>

              <!-- Summary Column Totals Row -->
              <tr class="bg-subtle border-t-2 border-strong font-mono font-semibold">
                <th scope="row" class="text-ink-primary uppercase text-[10px] tracking-[0.06em]">
                  Category Total
                </th>
                <td
                  v-for="cat in matrixCategories"
                  :key="`tot-${cat}`"
                  class="text-right text-ink-primary"
                >
                  {{ coverageColumnTotals[cat] ?? 0 }}
                </td>
                <td class="text-right text-accent-text">
                  {{ coverageGrandTotal }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </AppCard>

      <!-- ================================================================= -->
      <!-- TAB 4: Institutional Econometric Models, Tests & Anti-Patterns    -->
      <!-- ================================================================= -->
      <div v-else class="flex flex-col gap-5">
        <!-- Part A: Econometric Models & Statistical Test Passports -->
        <AppCard as="section" ticks="top" class="p-4 flex flex-col gap-3">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h2 class="m-0 font-sans text-[14.5px] font-semibold text-ink-primary">
              Active Econometric Models &amp; Statistical Test Passports ({{
                filteredModels.length
              }})
            </h2>
            <span class="font-mono text-[11px] text-ink-muted">
              0-LLM deterministic statistical engine specifications, hypotheses &amp; sample gates
            </span>
          </div>

          <div class="overflow-x-auto">
            <table class="ml-table text-left tabular-nums">
              <thead>
                <tr>
                  <th scope="col" class="min-w-[200px]">Model / Test</th>
                  <th scope="col" class="min-w-[240px]">Hypotheses (H₀ / H₁)</th>
                  <th scope="col" class="whitespace-nowrap">Min Sample</th>
                  <th scope="col" class="min-w-[210px]">Bounds &amp; Parameters</th>
                  <th scope="col" class="min-w-[250px]">Decision &amp; Interpretation Rule</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="m in filteredModels" :key="m.id">
                  <td class="align-top">
                    <div class="flex flex-wrap items-center gap-1.5 mb-1">
                      <AppBadge tone="accent">{{ m.code }}</AppBadge>
                      <AppBadge
                        v-for="pb in m.playbooks"
                        :key="`${m.id}-${pb}`"
                        tone="neutral"
                      >
                        {{ pb }}
                      </AppBadge>
                    </div>
                    <div class="font-semibold text-[12.5px] text-ink-primary leading-snug">
                      {{ m.name }}
                    </div>
                    <div class="mt-0.5 font-mono text-[10.5px] text-ink-muted">
                      {{ m.family }}
                    </div>
                  </td>

                  <td class="align-top font-mono text-[11px] leading-relaxed">
                    <div class="text-ink-primary">{{ m.h0 }}</div>
                    <div class="mt-1 text-ink-secondary">{{ m.h1 }}</div>
                  </td>

                  <td class="align-top font-mono text-[11px] font-semibold text-ink-primary whitespace-nowrap">
                    {{ m.nMin }}
                  </td>

                  <td class="align-top text-[11.5px] leading-relaxed text-ink-secondary">
                    {{ m.boundsAndSpec }}
                  </td>

                  <td class="align-top text-[12px] leading-relaxed text-ink-primary">
                    {{ m.interpretationRule }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </AppCard>

        <!-- Part B: 8 Econometric Anti-Patterns & Macroleak Guards -->
        <section aria-labelledby="antipatterns-heading" class="flex flex-col gap-3">
          <div class="flex flex-wrap items-baseline justify-between gap-2 px-0.5">
            <h2
              id="antipatterns-heading"
              class="m-0 font-display text-[16px] font-semibold text-ink-primary"
            >
              Econometric Anti-Patterns &amp; Deterministic Guards ({{ filteredGuards.length }})
            </h2>
            <span class="font-mono text-[11px] text-ink-muted">
              Hard statistical failure modes automatically blocked in pipeline &amp; UI
            </span>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <AppCard
              v-for="guard in filteredGuards"
              :key="guard.id"
              as="article"
              ticks="all"
              class="p-4 flex flex-col gap-2.5"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-accent-text">
                  {{ guard.code }}
                </span>
                <AppBadge tone="positive">GUARD ACTIVE</AppBadge>
              </div>

              <h3 class="m-0 font-sans text-[14px] font-semibold leading-snug text-ink-primary">
                {{ guard.title }}
              </h3>

              <div class="flex flex-col gap-1 text-[12px] leading-relaxed">
                <div>
                  <span class="font-mono text-[10px] uppercase tracking-[0.05em] text-negative font-semibold mr-1.5">
                    Failure Mode:
                  </span>
                  <span class="text-ink-secondary">{{ guard.statisticalFailure }}</span>
                </div>

                <div class="pt-1.5 border-t border-hairline">
                  <span class="font-mono text-[10px] uppercase tracking-[0.05em] text-positive font-semibold mr-1.5">
                    Macroleak Guard:
                  </span>
                  <span class="text-ink-primary">{{ guard.macroleakGuard }}</span>
                </div>
              </div>
            </AppCard>
          </div>
        </section>
      </div>
    </main>
  </div>
</template>
