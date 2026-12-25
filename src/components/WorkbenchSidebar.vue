<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  SOVEREIGN_COUNTRY_GROUPS,
  type PlaybookInfo,
  type PlaybookLanguage,
  type SovereignCountryCode,
} from '@/api/playbooks'
import AppOptionGroup from '@/components/ui/AppOptionGroup.vue'
import AppSelect, { type AppSelectGroup } from '@/components/ui/AppSelect.vue'
import {
  PLAYBOOK_DOMAINS,
  PLAYBOOK_HORIZONS,
  mergePlaybooksMap,
} from '@/constants/playbookDomains'

export type { SovereignCountryCode }
export type PlaybookHorizonCode = '5y' | '10y' | '15y' | 'max'

export interface SidebarReportItem {
  id: string
  title: string
  date: string
  deletable?: boolean
}

const props = defineProps<{
  open: boolean
  playbooks: PlaybookInfo[]
  selectedCountry: SovereignCountryCode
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
  (e: 'update:selectedHorizon', value: PlaybookHorizonCode): void
  (e: 'update:lang', value: PlaybookLanguage): void
  (e: 'launch-playbook', playbook: PlaybookInfo): void
  (e: 'select-report', id: string): void
  (e: 'delete-report', id: string): void
}>()

const savedReportsOpen = ref(false)

const playbooksById = computed(() => mergePlaybooksMap(props.playbooks))

const resolvePlaybook = (id: string): PlaybookInfo | undefined => playbooksById.value.get(id)

const countrySelectGroups = computed<AppSelectGroup[]>(() =>
  SOVEREIGN_COUNTRY_GROUPS.map((group) => ({
    id: group.id,
    label: props.lang === 'ru' ? group.labelRu : group.labelEn,
    options: group.countries.map((c) => ({
      value: c.code,
      code: c.code,
      label: props.lang === 'ru' ? c.nameRu : c.nameEn,
    })),
  })),
)

const langOptions = [
  { value: 'en', label: 'EN' },
  { value: 'ru', label: 'RU' },
] as const

const horizonOptions = computed(() =>
  PLAYBOOK_HORIZONS.map((h) => ({
    value: h.code,
    label: h.label,
  })),
)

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
      'bg-subtle flex-col border-hairline transition-all duration-150 select-none',
      open ? 'flex' : 'hidden',
      'fixed inset-0 z-40 w-full h-full',
      'md:static md:z-auto md:w-[258px] md:shrink-0 md:h-full md:border-r',
    ]"
  >
    <!-- Top Header + Collapse Button -->
    <div
      class="flex items-center justify-between gap-2 px-3 py-2 border-b border-hairline bg-elevated/55 shrink-0"
    >
      <span class="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
        Navigator
      </span>

      <button
        type="button"
        aria-label="Collapse workbench sidebar"
        title="Collapse sidebar so charts take full width"
        @click="emit('update:open', false)"
        class="ml-icon-btn w-6 h-6"
      >
        <svg
          aria-hidden="true"
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <rect x="2" y="2.5" width="12" height="11" rx="0.5" />
          <path d="M6 2.5v11" />
          <path d="M10.5 6.25L8.75 8l1.75 1.75" />
        </svg>
      </button>
    </div>

    <!-- Scrollable Navigator Body -->
    <div class="flex-1 min-h-0 overflow-y-auto flex flex-col">
      <!-- 1. Global Context Switcher: Country | Horizon | Lang -->
      <section
        aria-label="Global macro context"
        class="px-3 py-2.5 border-b border-hairline bg-elevated/70 flex flex-col gap-2.5 shrink-0"
      >
        <!-- Country + Language Row -->
        <div class="flex flex-col gap-1.5">
          <div class="flex items-center justify-between gap-2">
            <span class="font-mono text-[9.5px] uppercase tracking-[0.08em] text-ink-muted">
              {{ lang === 'ru' ? 'Страна' : 'Country' }}
            </span>

            <AppOptionGroup
              :model-value="lang"
              :options="langOptions"
              size="xs"
              aria-label="Briefing language"
              @update:model-value="(val) => emit('update:lang', val as PlaybookLanguage)"
            />
          </div>

          <AppSelect
            :model-value="selectedCountry"
            :groups="countrySelectGroups"
            aria-label="Target sovereign economy"
            code-width-class="w-7"
            @update:model-value="(val) => emit('update:selectedCountry', val as SovereignCountryCode)"
          />
        </div>

        <!-- Horizon Row -->
        <div class="flex flex-col gap-1 min-w-0">
          <span class="font-mono text-[9.5px] uppercase tracking-[0.08em] text-ink-muted">
            {{ lang === 'ru' ? 'Горизонт' : 'Horizon' }}
          </span>
          <AppOptionGroup
            :model-value="selectedHorizon"
            :options="horizonOptions"
            size="sm"
            full-width
            aria-label="Playbook historical horizon"
            @update:model-value="(val) => emit('update:selectedHorizon', val as PlaybookHorizonCode)"
          />
        </div>
      </section>

      <!-- 2. 13 Sovereign Playbooks Grouped into 5 Macro Domains -->
      <nav aria-label="Sovereign playbooks by domain" class="px-2 py-2.5 flex flex-col gap-3">
        <div v-for="domain in PLAYBOOK_DOMAINS" :key="domain.id" class="flex flex-col gap-0.5">
          <div
            class="px-2 pb-1 font-mono text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted"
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
              'w-full flex items-center justify-between gap-2 pl-2.5 pr-2 py-1.5 text-left transition cursor-pointer border-y-0 border-r-0 border-l-[2.5px] disabled:opacity-65',
              executingPlaybookId === item.playbookId || activePlaybookId === item.playbookId
                ? 'bg-elevated border-l-accent text-ink-primary font-medium'
                : 'bg-transparent border-l-transparent text-ink-secondary hover:bg-elevated/55 hover:text-ink-primary',
            ]"
          >
            <div class="min-w-0 flex items-baseline gap-1.5">
              <span
                :class="[
                  'font-mono text-[9.5px] font-semibold shrink-0',
                  executingPlaybookId === item.playbookId || activePlaybookId === item.playbookId
                    ? 'text-accent-text'
                    : 'text-ink-muted',
                ]"
              >
                {{ item.code }}
              </span>
              <span class="text-[12.5px] leading-snug truncate">
                {{ lang === 'ru' ? item.shortRu : item.shortEn }}
              </span>
            </div>

            <span
              v-if="executingPlaybookId === item.playbookId"
              aria-label="Running playbook"
              class="shrink-0 inline-block w-2.5 h-2.5 rounded-full border-2 border-accent border-t-transparent animate-spin"
            ></span>
          </button>
        </div>
      </nav>

      <!-- 3. Collapsible Saved Reports History -->
      <section
        aria-label="Saved reports history"
        class="mt-auto border-t border-hairline px-2 py-2 flex flex-col gap-1"
      >
        <button
          type="button"
          :aria-expanded="savedReportsOpen"
          @click="savedReportsOpen = !savedReportsOpen"
          class="w-full flex items-center justify-between gap-2 px-2 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted hover:text-ink-primary hover:bg-elevated/45 transition cursor-pointer bg-transparent border-none"
        >
          <span>Saved reports ({{ reports.length }})</span>
          <span class="font-mono text-[10.5px] text-accent-text">
            {{ savedReportsOpen ? '▾' : '▸' }}
          </span>
        </button>

        <ul
          v-if="savedReportsOpen"
          role="list"
          class="m-0 p-0 list-none flex flex-col gap-0.5 max-h-[240px] overflow-y-auto"
        >
          <li
            v-if="reports.length === 0"
            class="px-2.5 py-2 text-[11.5px] text-ink-muted italic"
          >
            No saved reports yet.
          </li>
          <li
            v-for="r in reports"
            :key="r.id"
            :class="[
              'group relative flex items-start border-l-[2.5px] transition',
              r.id === activeReportId
                ? 'bg-elevated border-l-accent'
                : 'border-l-transparent hover:bg-elevated/55',
            ]"
          >
            <button
              type="button"
              @click="handleSelectReport(r.id)"
              :aria-current="r.id === activeReportId ? 'true' : undefined"
              class="flex-1 min-w-0 text-left px-2.5 py-1.5 cursor-pointer bg-transparent border-none font-sans"
            >
              <span class="block text-[12px] leading-snug text-ink-primary line-clamp-2">
                {{ r.title }}
              </span>
              <span class="block font-mono text-[10px] text-ink-muted mt-0.5">
                {{ r.date }}
              </span>
            </button>

            <button
              v-if="r.deletable !== false"
              type="button"
              :aria-label="`Delete report: ${r.title}`"
              @click.stop="emit('delete-report', r.id)"
              :class="[
                'ml-icon-btn shrink-0 w-6 h-6 mr-1 mt-1',
                r.id === activeReportId
                  ? 'opacity-75 hover:opacity-100'
                  : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(pointer:coarse)]:opacity-70',
              ]"
            >
              <svg
                aria-hidden="true"
                width="11"
                height="11"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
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
