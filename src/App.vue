<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'
import { isSovereignCountryCode, type SovereignCountryCode } from '@/api/playbooks'
import MacroleakBrand from '@/components/brand/MacroleakBrand.vue'
import { useAlgebraModal } from '@/composables/useAlgebraModal'
import { useDossier } from '@/composables/useDossier'
import { useLanguage } from '@/composables/useLanguage'
import { useTheme } from '@/composables/useTheme'

const FormulaEvalModal = defineAsyncComponent(
  () => import('@/components/FormulaEvalModal.vue'),
)

const route = useRoute()
const { isDark, toggleTheme } = useTheme()
const { lang: globalLang, isRu: isGlobalRu, toggleLang } = useLanguage()
const { dossierCount } = useDossier()
const {
  algebraModalOpen,
  algebraContextCountry,
  toggleAlgebraModal,
  closeAlgebraModal,
} = useAlgebraModal()

const resolvedAlgebraCountry = computed<SovereignCountryCode>(() => {
  const q = typeof route.query.country === 'string' ? route.query.country.trim().toUpperCase() : ''
  if (isSovereignCountryCode(q)) return q
  return algebraContextCountry.value
})

interface OtherNavItem {
  label: string
  to: string
  name: string
  subtitle: string
}

const otherNavGroups: ReadonlyArray<{
  id: string
  label: string
  items: ReadonlyArray<OtherNavItem>
}> = [
  {
    id: 'labs',
    label: 'Analytical Surfaces',
    items: [
      {
        label: 'Countries',
        to: '/countries',
        name: 'countries',
        subtitle: '360° Sovereign Dossier & Peer Matrix',
      },
      {
        label: 'Models',
        to: '/models',
        name: 'models',
        subtitle: 'SVAR · LP-IRF · BVAR · Panel · DFM',
      },
      {
        label: 'Lab',
        to: '/lab',
        name: 'lab',
        subtitle: 'Formal Hypothesis Tests & Vintages',
      },
      {
        label: 'Dossier',
        to: '/dossier',
        name: 'dossier',
        subtitle: 'Pinned Figures & Broadsheet Brief',
      },
    ],
  },
  {
    id: 'streams',
    label: 'Streams & Catalog',
    items: [
      {
        label: 'Feed',
        to: '/feed',
        name: 'feed',
        subtitle: 'Central Bank Releases & Research Wire',
      },
      {
        label: 'Reference',
        to: '/reference',
        name: 'reference',
        subtitle: 'Concepts · Coverage · Model Passports',
      },
    ],
  },
]

const allOtherItems = computed<OtherNavItem[]>(() =>
  otherNavGroups.flatMap((grp) => [...grp.items]),
)

const isActive = (name: string) => route.name === name

const activeOtherItem = computed<OtherNavItem | null>(
  () => allOtherItems.value.find((item) => item.name === route.name) ?? null,
)

const othersOpen = ref(false)
const othersMenuEl = ref<HTMLElement | null>(null)

watch(
  () => route.fullPath,
  () => {
    othersOpen.value = false
  },
)

const handleDocumentClick = (e: MouseEvent) => {
  if (!othersOpen.value) return
  const target = e.target as Node | null
  if (!target || !othersMenuEl.value?.contains(target)) {
    othersOpen.value = false
  }
}

const handleWindowKeyDown = (e: KeyboardEvent) => {
  if (othersOpen.value && e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    othersOpen.value = false
  }
}

onMounted(() => {
  if (typeof window !== 'undefined') {
    window.addEventListener('click', handleDocumentClick, true)
    window.addEventListener('keydown', handleWindowKeyDown, true)
  }
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('click', handleDocumentClick, true)
    window.removeEventListener('keydown', handleWindowKeyDown, true)
  }
})
</script>

<template>
  <div
    class="ml-app-shell h-screen w-full flex flex-col overflow-hidden bg-canvas text-ink-primary font-sans"
  >
    <header
      class="ml-no-print h-11 shrink-0 z-40 bg-elevated border-b border-hairline px-4 sm:px-5 flex items-center justify-between gap-3"
    >
      <div class="flex items-center gap-4 sm:gap-6 min-w-0 h-full">
        <RouterLink
          to="/"
          aria-label="Macroleak Workbench"
          class="inline-flex items-center shrink-0 text-ink-primary hover:text-ink-primary focus:outline-none"
        >
          <MacroleakBrand :icon-size="21" wordmark-size="sm" />
        </RouterLink>

        <nav aria-label="Primary navigation" class="flex items-center gap-1 h-full">
          <!-- Primary Analytical Surface: Workbench -->
          <RouterLink
            to="/"
            :class="[
              'ml-nav-tab h-full px-2.5 text-[13px]',
              isActive('desk') ? 'ml-nav-tab--active' : '',
            ]"
          >
            <span>Workbench</span>
          </RouterLink>

          <!-- Consolidated Secondary Surfaces Dropdown: Others -->
          <div ref="othersMenuEl" class="relative h-full inline-flex items-center">
            <button
              type="button"
              aria-haspopup="menu"
              :aria-expanded="othersOpen"
              @click.stop="othersOpen = !othersOpen"
              :class="[
                'ml-nav-tab h-full px-2.5 text-[13px] select-none',
                activeOtherItem || othersOpen ? 'ml-nav-tab--active' : '',
              ]"
            >
              <span>{{ activeOtherItem ? `Others · ${activeOtherItem.label}` : 'Others' }}</span>
              <span
                v-if="dossierCount > 0"
                class="font-mono text-[11px] font-semibold text-accent-text tabular-nums"
              >
                [{{ dossierCount }}]
              </span>
              <span aria-hidden="true" class="font-mono text-[10px] text-ink-muted leading-none">
                {{ othersOpen ? '▴' : '▾' }}
              </span>
            </button>

            <div
              v-if="othersOpen"
              role="menu"
              aria-label="Other Macroleak workspaces"
              @click.stop
              class="ml-dropdown-panel absolute left-0 top-full mt-px z-50 w-[268px] py-0.5 flex flex-col"
            >
              <div v-for="grp in otherNavGroups" :key="grp.id">
                <div class="ml-dropdown-group-label">
                  {{ grp.label }}
                </div>
                <RouterLink
                  v-for="item in grp.items"
                  :key="item.to"
                  :to="item.to"
                  role="menuitem"
                  @click="othersOpen = false"
                  :class="[
                    'ml-dropdown-option !items-start !flex-col !gap-0.5 !py-2 no-underline',
                    isActive(item.name) ? 'ml-dropdown-option--selected' : '',
                  ]"
                >
                  <div class="w-full flex items-center justify-between gap-2">
                    <span class="font-sans text-[12.5px] font-semibold text-ink-primary">
                      {{ item.label }}
                    </span>
                    <span
                      v-if="item.name === 'dossier' && dossierCount > 0"
                      class="font-mono text-[10.5px] font-semibold text-accent-text tabular-nums"
                    >
                      [{{ dossierCount }}]
                    </span>
                  </div>
                  <span class="font-mono text-[10px] text-ink-muted leading-snug">
                    {{ item.subtitle }}
                  </span>
                </RouterLink>
              </div>
            </div>
          </div>
        </nav>
      </div>

      <div class="flex items-center gap-1.5 shrink-0 h-full">
        <!-- Series Algebra f(x) Global Workbench Modal Trigger -->
        <button
          type="button"
          :aria-expanded="algebraModalOpen"
          aria-label="Open Series Algebra f(x) workbench"
          title="Open deterministic 0-LLM Series Algebra f(x) workbench"
          @click="toggleAlgebraModal"
          :class="[
            'h-7 px-2 border font-mono text-[10.5px] inline-flex items-center gap-1.5 transition-colors cursor-pointer select-none',
            algebraModalOpen
              ? 'bg-subtle border-accent text-ink-primary font-semibold'
              : 'bg-subtle border-hairline hover:border-strong text-ink-secondary hover:text-ink-primary',
          ]"
        >
          <span class="font-semibold text-accent-text">f(x)</span>
          <span class="hidden sm:inline">Algebra</span>
        </button>

        <!-- Global EN / RU Language Toggle -->
        <button
          type="button"
          :aria-label="
            isGlobalRu ? 'Переключить язык на английский (EN)' : 'Switch language to Russian (RU)'
          "
          :title="isGlobalRu ? 'Язык интерфейса: RU (нажмите для EN)' : 'Interface language: EN (click for RU)'"
          @click="toggleLang"
          class="h-7 px-2 border border-hairline bg-subtle hover:border-strong text-ink-secondary hover:text-ink-primary font-mono text-[10.5px] inline-flex items-center gap-1 transition-colors cursor-pointer select-none"
        >
          <span :class="!isGlobalRu ? 'text-accent-text font-semibold' : 'text-ink-muted'">EN</span>
          <span aria-hidden="true" class="text-border-strong">/</span>
          <span :class="isGlobalRu ? 'text-accent-text font-semibold' : 'text-ink-muted'">RU</span>
        </button>

        <!-- Light / Dark Theme Toggle -->
        <button
          type="button"
          :aria-label="isDark ? 'Switch to Light theme' : 'Switch to Dark theme'"
          :title="
            isDark
              ? 'Switch to Light theme (ECB Alabaster)'
              : 'Switch to Dark theme (Macrobond Graphite)'
          "
          @click="toggleTheme"
          class="h-7 px-2 border border-hairline bg-subtle hover:border-strong text-ink-secondary hover:text-ink-primary font-mono text-[10.5px] inline-flex items-center gap-1.5 transition-colors cursor-pointer select-none"
        >
          <svg
            v-if="isDark"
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
            <path d="M13.2 9.8A5.5 5.5 0 0 1 6.2 2.8a5.5 5.5 0 1 0 7 7Z" />
          </svg>
          <svg
            v-else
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
            <circle cx="8" cy="8" r="3" />
            <path
              d="M8 1.75v1.5M8 12.75v1.5M1.75 8h1.5M12.75 8h1.5M3.58 3.58l1.06 1.06M11.36 11.36l1.06 1.06M12.42 3.58l-1.06 1.06M4.64 11.36 3.58 12.42"
            />
          </svg>
          <span class="hidden sm:inline">{{ isDark ? 'Dark' : 'Light' }}</span>
        </button>

        <!-- Ops (/usage) with active top-overline state -->
        <RouterLink
          to="/usage"
          aria-label="Ops: Data freshness, cache & reproducibility"
          title="Ops: Data freshness, cache & reproducibility"
          :class="[
            'ml-nav-tab h-full px-2.5 font-mono text-[11.5px]',
            isActive('usage') ? 'ml-nav-tab--active' : '',
          ]"
        >
          <svg
            aria-hidden="true"
            width="13"
            height="13"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M2 8.5h2.5l1.75-4.5 2.5 8 1.75-3.5H14" />
          </svg>
          <span>Ops</span>
        </RouterLink>
      </div>
    </header>

    <div class="ml-app-viewport flex-1 min-h-0 overflow-y-auto overflow-x-hidden no-scrollbar">
      <RouterView />
    </div>

    <!-- Global 0-LLM Series Algebra f(x) Modal -->
    <FormulaEvalModal
      v-if="algebraModalOpen"
      :open="algebraModalOpen"
      :default-country="resolvedAlgebraCountry"
      :lang="globalLang"
      @close="closeAlgebraModal"
    />
  </div>
</template>
