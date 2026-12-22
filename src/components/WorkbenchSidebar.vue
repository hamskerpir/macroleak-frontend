<script setup lang="ts">
import { ref, computed } from 'vue'
import {
  FALLBACK_PLAYBOOKS,
  SOVEREIGN_COUNTRY_GROUPS,
  type PlaybookInfo,
  type PlaybookLanguage,
  type SovereignCountryCode,
  type PeerComparatorCode,
} from '@/api/playbooks'

export type { SovereignCountryCode, PeerComparatorCode }
export type PlaybookHorizonCode = '5y' | '10y' | '15y' | 'max'

export interface SidebarReportItem {
  id: string
  title: string
  date: string
  deletable?: boolean
}

interface PlaybookDomainItem {
  playbookId: string
  code: string
  shortEn: string
  shortRu: string
}

interface PlaybookDomainGroup {
  id: string
  labelEn: string
  labelRu: string
  items: PlaybookDomainItem[]
}

const PLAYBOOK_HORIZONS: Array<{ code: PlaybookHorizonCode; label: string }> = [
  { code: '5y', label: '5Y' },
  { code: '10y', label: '10Y' },
  { code: '15y', label: '15Y' },
  { code: 'max', label: 'Max' },
]

const PLAYBOOK_DOMAINS: PlaybookDomainGroup[] = [
  {
    id: 'overview',
    labelEn: 'Overview',
    labelRu: 'Обзор',
    items: [
      {
        playbookId: 'm0_regime_matrix',
        code: 'M0',
        shortEn: 'Regime Matrix',
        shortRu: 'Матрица режимов',
      },
    ],
  },
  {
    id: 'prices-real',
    labelEn: 'Prices & Real Economy',
    labelRu: 'Цены и реальный сектор',
    items: [
      {
        playbookId: 'm1_tot_rgdi',
        code: 'M1',
        shortEn: 'ToT & RGDI',
        shortRu: 'ToT и RGDI',
      },
      {
        playbookId: 'm2_conflict_inflation',
        code: 'M2',
        shortEn: 'Conflict Inflation',
        shortRu: 'Конфликтная инфляция',
      },
      {
        playbookId: 'm3_labor_share',
        code: 'M3',
        shortEn: 'Labor Share',
        shortRu: 'Доля труда',
      },
    ],
  },
  {
    id: 'balances-money',
    labelEn: 'Balances & Money',
    labelRu: 'Балансы и деньги',
    items: [
      {
        playbookId: 'm4_godley_snowball',
        code: 'M4',
        shortEn: 'Godley & Debt',
        shortRu: 'Годли и госдолг',
      },
      {
        playbookId: 'm5_credit_housing',
        code: 'M5',
        shortEn: 'Credit & Housing',
        shortRu: 'Кредит и жильё',
      },
      {
        playbookId: 'm6_yield_taylor',
        code: 'M6',
        shortEn: 'Yield & Taylor',
        shortRu: 'Кривая и Тейлор',
      },
    ],
  },
  {
    id: 'cycle-long-run',
    labelEn: 'Cycle & Long-Run',
    labelRu: 'Цикл и долгий рост',
    items: [
      {
        playbookId: 'm7_cycle_markov',
        code: 'M7',
        shortEn: 'Cycle & Markov',
        shortRu: 'Цикл и Марков',
      },
      {
        playbookId: 'm8_competitiveness_bop',
        code: 'M8',
        shortEn: 'REER & BoP',
        shortRu: 'REER и BoP',
      },
      {
        playbookId: 'm9_cofog_crowding',
        code: 'M9',
        shortEn: 'COFOG & Crowding',
        shortRu: 'COFOG и вытеснение',
      },
      {
        playbookId: 'm10_demographics_solow',
        code: 'M10',
        shortEn: 'Solow & Demo',
        shortRu: 'Солоу и демография',
      },
    ],
  },
]

const props = defineProps<{
  open: boolean
  playbooks: PlaybookInfo[]
  selectedCountry: SovereignCountryCode
  selectedPeer: PeerComparatorCode
  selectedHorizon: PlaybookHorizonCode
  lang: PlaybookLanguage
  executingPlaybookId: string | null
  activePlaybookId: string | null
  reports: SidebarReportItem[]
  activeReportId: string | null
}>()

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'update:selectedCountry', value: SovereignCountryCode): void
  (e: 'update:selectedPeer', value: PeerComparatorCode): void
  (e: 'update:selectedHorizon', value: PlaybookHorizonCode): void
  (e: 'update:lang', value: PlaybookLanguage): void
  (e: 'launch-playbook', playbook: PlaybookInfo): void
  (e: 'select-report', id: string): void
  (e: 'delete-report', id: string): void
}>()

const savedReportsOpen = ref(true)

const playbooksById = computed(() => {
  const map = new Map<string, PlaybookInfo>()
  for (const pb of FALLBACK_PLAYBOOKS) {
    map.set(pb.id, pb)
  }
  for (const pb of props.playbooks) {
    map.set(pb.id, pb)
  }
  return map
})

const resolvePlaybook = (id: string): PlaybookInfo | undefined => playbooksById.value.get(id)

const isMobileViewport = () => typeof window !== 'undefined' && window.innerWidth < 768

const handleLaunch = (id: string) => {
  const pb = resolvePlaybook(id)
  if (!pb || props.executingPlaybookId) return
  emit('launch-playbook', pb)
  if (isMobileViewport()) {
    emit('update:open', false)
  }
}

const handleSelectReport = (id: string) => {
  emit('select-report', id)
  if (isMobileViewport()) {
    emit('update:open', false)
  }
}

const onCountryChange = (event: Event) => {
  const value = (event.target as HTMLSelectElement).value as SovereignCountryCode
  emit('update:selectedCountry', value)
}

const onPeerChange = (event: Event) => {
  const value = (event.target as HTMLSelectElement).value as PeerComparatorCode
  emit('update:selectedPeer', value)
}

const playbookTooltip = (id: string): string => {
  const pb = resolvePlaybook(id)
  if (!pb) return id
  const title = props.lang === 'ru' && pb.title_ru ? pb.title_ru : pb.title
  const note = props.lang === 'ru' && pb.theory_note_ru ? pb.theory_note_ru : pb.theory_note
  return note ? `${title} — ${note}` : title
}
</script>

<template>
  <aside
    aria-label="Macro workbench navigator"
    :class="[
      'bg-sand flex-col border-border-gray transition-all duration-150 select-none',
      open ? 'flex' : 'hidden',
      'fixed inset-0 z-40 w-full h-full',
      'md:static md:z-auto md:w-[254px] md:shrink-0 md:h-full md:border-r',
    ]"
  >
    <!-- Top Header + Collapse Button -->
    <div
      class="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-border-gray/80 shrink-0"
    >
      <div class="flex items-center gap-1.5 min-w-0">
        <span class="font-mono text-[10.5px] font-bold uppercase tracking-[0.08em] text-black">
          Workbench
        </span>
        <span
          class="font-mono text-[9.5px] px-1.5 py-0.5 rounded bg-white border border-border-gray text-chart-emerald font-semibold"
        >
          0-LLM
        </span>
      </div>

      <button
        type="button"
        aria-label="Collapse workbench sidebar"
        title="Collapse sidebar so charts take full width"
        @click="emit('update:open', false)"
        class="inline-flex items-center justify-center w-7 h-7 rounded-md text-stone-gray hover:text-black hover:bg-pebble transition cursor-pointer bg-transparent border-none"
      >
        <svg
          aria-hidden="true"
          width="15"
          height="15"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <rect x="2" y="2.5" width="12" height="11" rx="1.5" />
          <path d="M6 2.5v11" />
          <path d="M10.5 6.25L8.75 8l1.75 1.75" />
        </svg>
      </button>
    </div>

    <!-- Scrollable Navigator Body -->
    <div class="flex-1 min-h-0 overflow-y-auto flex flex-col">
      <!-- 1. Global Context Switcher: Country | Peer | Horizon | Lang -->
      <section
        aria-label="Global macro context"
        class="px-3 py-2.5 border-b border-border-gray/80 bg-warm-white/70 flex flex-col gap-2 shrink-0"
      >
        <!-- Country Row -->
        <div class="flex flex-col gap-1">
          <div class="flex items-center justify-between">
            <label
              for="workbench-country-select"
              class="font-mono text-[9.5px] uppercase tracking-[0.08em] text-stone-gray"
            >
              {{ lang === 'ru' ? 'Страна' : 'Country' }}
            </label>
            <div
              role="group"
              aria-label="Briefing language"
              class="inline-flex items-center rounded border border-border-gray bg-white p-0.5"
            >
              <button
                v-for="lng in (['en', 'ru'] as PlaybookLanguage[])"
                :key="lng"
                type="button"
                :aria-pressed="lang === lng"
                @click="emit('update:lang', lng)"
                :class="[
                  'px-1.5 py-0.5 rounded-xs font-mono text-[9.5px] uppercase font-semibold transition cursor-pointer border-none leading-none',
                  lang === lng
                    ? 'bg-black text-white'
                    : 'bg-transparent text-stone-gray hover:text-black',
                ]"
              >
                {{ lng }}
              </button>
            </div>
          </div>

          <select
            id="workbench-country-select"
            aria-label="Target sovereign economy"
            :value="selectedCountry"
            @change="onCountryChange"
            class="w-full rounded-lg border border-border-gray bg-white px-2 py-1 font-mono text-[11px] font-medium text-black hover:border-black focus:outline-none focus:border-black transition cursor-pointer"
          >
            <optgroup
              v-for="group in SOVEREIGN_COUNTRY_GROUPS"
              :key="group.id"
              :label="lang === 'ru' ? group.labelRu : group.labelEn"
            >
              <option v-for="c in group.countries" :key="c.code" :value="c.code">
                {{ c.code }} · {{ lang === 'ru' ? c.nameRu : c.nameEn }}
              </option>
            </optgroup>
          </select>
        </div>

        <!-- Peer Row -->
        <div class="flex flex-col gap-1">
          <label
            for="workbench-peer-select"
            class="font-mono text-[9.5px] uppercase tracking-[0.08em] text-stone-gray"
          >
            {{ lang === 'ru' ? 'Ориентир' : 'Peer' }}
          </label>
          <select
            id="workbench-peer-select"
            aria-label="Peer comparator economy"
            :value="selectedPeer"
            @change="onPeerChange"
            class="w-full rounded-lg border border-border-gray bg-white px-2 py-1 font-mono text-[11px] font-medium text-black hover:border-black focus:outline-none focus:border-black transition cursor-pointer"
          >
            <optgroup
              v-for="group in SOVEREIGN_COUNTRY_GROUPS"
              :key="`peer-${group.id}`"
              :label="lang === 'ru' ? group.labelRu : group.labelEn"
            >
              <option
                v-for="c in group.countries"
                :key="`peer-${c.code}`"
                :value="c.code"
                :disabled="selectedCountry === c.code"
              >
                {{ c.code }} · {{ lang === 'ru' ? c.nameRu : c.nameEn }}
              </option>
            </optgroup>
          </select>
        </div>

        <!-- Horizon Row -->
        <div class="flex flex-col gap-1 min-w-0">
          <span class="font-mono text-[9.5px] uppercase tracking-[0.08em] text-stone-gray">
            {{ lang === 'ru' ? 'Горизонт' : 'Horizon' }}
          </span>
          <div
            role="group"
            aria-label="Playbook historical horizon"
            class="grid grid-cols-4 rounded-lg border border-border-gray bg-white p-0.5"
          >
            <button
              v-for="h in PLAYBOOK_HORIZONS"
              :key="h.code"
              type="button"
              :aria-pressed="selectedHorizon === h.code"
              @click="emit('update:selectedHorizon', h.code)"
              :class="[
                'py-0.5 rounded font-mono text-[10px] font-medium transition cursor-pointer border-none text-center',
                selectedHorizon === h.code
                  ? 'bg-black text-white'
                  : 'bg-transparent text-stone-gray hover:text-black',
              ]"
            >
              {{ h.label }}
            </button>
          </div>
        </div>
      </section>

      <!-- 2. 11 Sovereign Playbooks Grouped into 4 Macro Domains -->
      <nav aria-label="Sovereign playbooks by domain" class="px-2 py-2.5 flex flex-col gap-3">
        <div v-for="domain in PLAYBOOK_DOMAINS" :key="domain.id" class="flex flex-col gap-0.5">
          <div
            class="px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-stone-gray"
          >
            {{ lang === 'ru' ? domain.labelRu : domain.labelEn }}
          </div>

          <button
            v-for="item in domain.items"
            :key="item.playbookId"
            type="button"
            :disabled="Boolean(executingPlaybookId)"
            :title="playbookTooltip(item.playbookId)"
            :aria-current="activePlaybookId === item.playbookId ? 'page' : undefined"
            @click="handleLaunch(item.playbookId)"
            :class="[
              'w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left transition cursor-pointer border disabled:opacity-65',
              executingPlaybookId === item.playbookId
                ? 'bg-white border-black text-black shadow-2xs'
                : activePlaybookId === item.playbookId
                  ? 'bg-pebble border-silver/70 text-black font-medium'
                  : 'bg-transparent border-transparent text-charcoal hover:bg-pebble/60 hover:text-black',
            ]"
          >
            <span class="flex items-center gap-2 min-w-0">
              <span
                :class="[
                  'shrink-0 w-7 text-center font-mono text-[10px] font-bold py-0.5 rounded',
                  executingPlaybookId === item.playbookId || activePlaybookId === item.playbookId
                    ? 'bg-black text-white'
                    : 'bg-white border border-border-gray text-graphite',
                ]"
              >
                {{ item.code }}
              </span>
              <span class="text-[12.5px] leading-tight truncate">
                {{ lang === 'ru' ? item.shortRu : item.shortEn }}
              </span>
            </span>

            <span
              v-if="executingPlaybookId === item.playbookId"
              aria-label="Running playbook"
              class="shrink-0 inline-block w-2.5 h-2.5 rounded-full border-2 border-black border-t-transparent animate-spin"
            ></span>
          </button>
        </div>
      </nav>

      <!-- 3. Collapsible Saved Reports History -->
      <section
        aria-label="Saved reports history"
        class="mt-auto border-t border-border-gray/80 px-2 py-2 flex flex-col gap-1"
      >
        <button
          type="button"
          :aria-expanded="savedReportsOpen"
          @click="savedReportsOpen = !savedReportsOpen"
          class="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-[10.5px] font-semibold uppercase tracking-[0.08em] text-stone-gray hover:text-black hover:bg-pebble/50 transition cursor-pointer bg-transparent border-none"
        >
          <span>Saved Reports ({{ reports.length }})</span>
          <svg
            aria-hidden="true"
            width="12"
            height="12"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
            :class="['transition-transform duration-150', savedReportsOpen ? 'rotate-180' : '']"
          >
            <path d="M4 6l4 4 4-4" />
          </svg>
        </button>

        <ul
          v-if="savedReportsOpen"
          role="list"
          class="m-0 p-0 list-none flex flex-col gap-0.5 max-h-[240px] overflow-y-auto"
        >
          <li
            v-if="reports.length === 0"
            class="px-2.5 py-2 text-[11.5px] text-stone-gray italic"
          >
            No saved reports yet.
          </li>
          <li
            v-for="r in reports"
            :key="r.id"
            :class="[
              'group relative flex items-start rounded-lg transition',
              r.id === activeReportId ? 'bg-pebble' : 'hover:bg-pebble/60',
            ]"
          >
            <button
              type="button"
              @click="handleSelectReport(r.id)"
              :aria-current="r.id === activeReportId ? 'true' : undefined"
              class="flex-1 min-w-0 text-left px-2.5 py-1.5 rounded-lg cursor-pointer bg-transparent border-none font-sans"
            >
              <span class="block text-[12px] leading-snug text-black line-clamp-2">
                {{ r.title }}
              </span>
              <span class="block font-mono text-[10px] text-stone-gray mt-0.5">
                {{ r.date }}
              </span>
            </button>

            <button
              v-if="r.deletable !== false"
              type="button"
              :aria-label="`Delete report: ${r.title}`"
              @click.stop="emit('delete-report', r.id)"
              :class="[
                'shrink-0 w-6 h-6 mr-1 mt-1 rounded-md text-stone-gray hover:text-black hover:bg-border-gray/80 transition cursor-pointer inline-flex items-center justify-center bg-transparent border-none',
                r.id === activeReportId
                  ? 'opacity-70 hover:opacity-100'
                  : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(pointer:coarse)]:opacity-70',
              ]"
            >
              <svg
                aria-hidden="true"
                width="12"
                height="12"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
              </svg>
            </button>
          </li>
        </ul>
      </section>
    </div>
  </aside>
</template>
