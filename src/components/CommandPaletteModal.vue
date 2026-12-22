<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import {
  SOVEREIGN_COUNTRY_GROUPS,
  type PlaybookInfo,
  type PlaybookLanguage,
  type SovereignCountryCode,
} from '@/api/playbooks'
import type { SidebarReportItem } from '@/components/WorkbenchSidebar.vue'

interface PaletteItem {
  key: string
  kind: 'playbook' | 'country' | 'report' | 'custom_query'
  title: string
  meta: string
  playbook?: PlaybookInfo
  country?: SovereignCountryCode
  reportId?: string
  query?: string
}

const props = defineProps<{
  open: boolean
  playbooks: PlaybookInfo[]
  savedReports: SidebarReportItem[]
  selectedCountry: SovereignCountryCode
  lang: PlaybookLanguage
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'launch-playbook', payload: { playbook: PlaybookInfo; newColumn: boolean }): void
  (e: 'select-country', code: SovereignCountryCode): void
  (e: 'select-report', reportId: string): void
  (e: 'run-query', query: string): void
}>()

const inputEl = ref<HTMLInputElement | null>(null)
const query = ref('')
const activeIndex = ref(0)

const allCountries = computed(() =>
  SOVEREIGN_COUNTRY_GROUPS.flatMap((g) =>
    g.countries.map((c) => ({
      code: c.code,
      nameEn: c.nameEn,
      nameRu: c.nameRu,
      group: props.lang === 'ru' ? g.labelRu : g.labelEn,
    })),
  ),
)

const items = computed<PaletteItem[]>(() => {
  const q = query.value.trim().toLowerCase()
  const out: PaletteItem[] = []

  // 1. Playbooks
  for (const pb of props.playbooks) {
    const title = props.lang === 'ru' && pb.title_ru ? pb.title_ru : pb.title
    const sub = props.lang === 'ru' && pb.subtitle_ru ? pb.subtitle_ru : pb.subtitle
    const hay = `${pb.id} ${pb.title} ${pb.title_ru} ${pb.subtitle} ${pb.category}`.toLowerCase()
    if (!q || hay.includes(q)) {
      out.push({
        key: `pb:${pb.id}`,
        kind: 'playbook',
        title,
        meta: `${props.selectedCountry}  ${sub || pb.category}`,
        playbook: pb,
      })
    }
  }

  // 2. Countries (show when searching or top 6 when empty)
  const matchedCountries = allCountries.value.filter((c) => {
    if (!q) return false
    const hay = `${c.code} ${c.nameEn} ${c.nameRu} ${c.group}`.toLowerCase()
    return hay.includes(q)
  })
  for (const c of matchedCountries.slice(0, 8)) {
    out.push({
      key: `country:${c.code}`,
      kind: 'country',
      title: `${c.code}  ${props.lang === 'ru' ? c.nameRu : c.nameEn}`,
      meta: c.group,
      country: c.code,
    })
  }

  // 3. Saved Reports
  const matchedReports = props.savedReports.filter((r) => {
    if (!q) return true
    return r.title.toLowerCase().includes(q)
  })
  for (const r of matchedReports.slice(0, q ? 6 : 4)) {
    out.push({
      key: `rep:${r.id}`,
      kind: 'report',
      title: r.title,
      meta: r.date,
      reportId: r.id,
    })
  }

  // 4. Custom LLM Query (when user enters 4+ chars)
  if (query.value.trim().length >= 4) {
    out.push({
      key: `query:${query.value.trim()}`,
      kind: 'custom_query',
      title: `Run custom analysis: “${query.value.trim()}”`,
      meta: 'Custom query',
      query: query.value.trim(),
    })
  }

  return out
})

watch(
  () => props.open,
  async (isOpen) => {
    if (isOpen) {
      query.value = ''
      activeIndex.value = 0
      await nextTick()
      inputEl.value?.focus()
    }
  },
)

watch(items, (next) => {
  if (activeIndex.value >= next.length) {
    activeIndex.value = Math.max(0, next.length - 1)
  }
})

const executeItem = (item: PaletteItem | undefined, shiftKey = false) => {
  if (!item) return
  if (item.kind === 'playbook' && item.playbook) {
    emit('launch-playbook', { playbook: item.playbook, newColumn: shiftKey })
  } else if (item.kind === 'country' && item.country) {
    emit('select-country', item.country)
  } else if (item.kind === 'report' && item.reportId) {
    emit('select-report', item.reportId)
  } else if (item.kind === 'custom_query' && item.query) {
    emit('run-query', item.query)
  }
  emit('close')
}

const onKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Escape') {
    e.preventDefault()
    emit('close')
    return
  }
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    if (items.value.length > 0) {
      activeIndex.value = (activeIndex.value + 1) % items.value.length
    }
    return
  }
  if (e.key === 'ArrowUp') {
    e.preventDefault()
    if (items.value.length > 0) {
      activeIndex.value = (activeIndex.value - 1 + items.value.length) % items.value.length
    }
    return
  }
  if (e.key === 'Enter') {
    e.preventDefault()
    executeItem(items.value[activeIndex.value], e.shiftKey)
  }
}

const kindLabel = (kind: PaletteItem['kind']): string => {
  if (kind === 'playbook') return 'Playbook'
  if (kind === 'country') return 'Country'
  if (kind === 'report') return 'Saved'
  return 'Query'
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      class="fixed inset-0 z-50 flex items-start justify-center bg-black/25 pt-[12vh] px-4"
      @mousedown.self="emit('close')"
    >
      <div
        class="w-full max-w-[580px] bg-white border border-silver rounded-[3px] shadow-xl overflow-hidden flex flex-col"
        @keydown="onKeydown"
      >
        <!-- Input Bar -->
        <div class="flex items-center gap-2.5 px-3.5 py-2.5 border-b border-border-gray">
          <svg
            aria-hidden="true"
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            class="text-stone-gray shrink-0"
          >
            <circle cx="7" cy="7" r="4.75" />
            <path d="M10.75 10.75L14 14" stroke-linecap="round" />
          </svg>
          <input
            ref="inputEl"
            v-model="query"
            type="text"
            placeholder="Search playbooks, countries, or ask…"
            class="flex-1 min-w-0 bg-transparent border-none outline-none text-[13px] text-black placeholder:text-stone-gray"
          />
          <kbd
            class="font-mono text-[10px] text-stone-gray border border-border-gray rounded-[2px] px-1.5 py-0.5 leading-none"
          >
            ESC
          </kbd>
        </div>

        <!-- Results List -->
        <div class="max-h-[360px] overflow-y-auto divide-y divide-light-gray">
          <button
            v-for="(item, idx) in items"
            :key="item.key"
            type="button"
            @mouseenter="activeIndex = idx"
            @click="executeItem(item, $event.shiftKey)"
            :class="[
              'w-full flex items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors cursor-pointer border-none',
              idx === activeIndex ? 'bg-sand text-black' : 'bg-white text-charcoal hover:bg-warm-white',
            ]"
          >
            <div class="min-w-0 flex items-center gap-2.5">
              <span
                class="font-mono text-[10px] tracking-[0.04em] text-stone-gray w-[58px] shrink-0"
              >
                {{ kindLabel(item.kind) }}
              </span>
              <span class="text-[13px] font-medium text-black truncate">
                {{ item.title }}
              </span>
            </div>
            <span class="font-mono text-[11px] text-stone-gray truncate max-w-[180px] shrink-0">
              {{ item.meta }}
            </span>
          </button>

          <div
            v-if="items.length === 0"
            class="px-4 py-6 text-center text-[13px] text-stone-gray"
          >
            No matching playbooks, countries, or saved reports.
          </div>
        </div>

        <!-- Footer Hints -->
        <div
          class="px-3.5 py-1.5 border-t border-border-gray bg-warm-white flex items-center justify-between font-mono text-[10px] text-stone-gray"
        >
          <div class="flex items-center gap-3">
            <span>↑↓ navigate</span>
            <span>↵ open</span>
            <span>⇧↵ new slide</span>
          </div>
          <span>⌘K</span>
        </div>
      </div>
    </div>
  </Teleport>
</template>
