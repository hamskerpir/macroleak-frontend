<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'
import { isSovereignCountryCode, type SovereignCountryCode } from '@/api/playbooks'
import MacroleakBrand from '@/components/brand/MacroleakBrand.vue'
import { useAlgebraModal } from '@/composables/useAlgebraModal'
import { useDossier } from '@/composables/useDossier'
import { useTheme } from '@/composables/useTheme'

const FormulaEvalModal = defineAsyncComponent(
  () => import('@/components/FormulaEvalModal.vue'),
)

const route = useRoute()
const { isDark, toggleTheme } = useTheme()
const { dossierCount } = useDossier()
const {
  algebraModalOpen,
  algebraContextCountry,
  algebraContextLang,
  toggleAlgebraModal,
  closeAlgebraModal,
} = useAlgebraModal()

const resolvedAlgebraCountry = computed<SovereignCountryCode>(() => {
  const q = typeof route.query.country === 'string' ? route.query.country.trim().toUpperCase() : ''
  if (isSovereignCountryCode(q)) return q
  return algebraContextCountry.value
})

const analyticalNavItems = [
  { label: 'Workbench', to: '/', name: 'desk' },
  { label: 'Countries', to: '/countries', name: 'countries' },
  { label: 'Models', to: '/models', name: 'models' },
  { label: 'Lab', to: '/lab', name: 'lab' },
  { label: 'Dossier', to: '/dossier', name: 'dossier' },
] as const

const streamNavItems = [
  { label: 'Feed', to: '/feed', name: 'feed' },
  { label: 'Reference', to: '/reference', name: 'reference' },
] as const

const isActive = (name: string) => route.name === name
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

        <nav
          aria-label="Primary navigation"
          class="flex items-center gap-1 h-full overflow-x-auto no-scrollbar"
        >
          <!-- Zone 1: Analytical Surfaces -->
          <RouterLink
            v-for="item in analyticalNavItems"
            :key="item.to"
            :to="item.to"
            :class="[
              'ml-nav-tab h-full px-2.5 text-[13px]',
              isActive(item.name) ? 'ml-nav-tab--active' : '',
            ]"
          >
            <span>{{ item.label }}</span>
            <span
              v-if="item.name === 'dossier' && dossierCount > 0"
              class="font-mono text-[11px] font-semibold text-accent-text tabular-nums"
            >
              [{{ dossierCount }}]
            </span>
          </RouterLink>

          <!-- Vertical 1px Hairline Zone Divider -->
          <span
            aria-hidden="true"
            class="h-4 w-px bg-hairline mx-1.5 shrink-0"
          />

          <!-- Zone 2: Streams & Catalog -->
          <RouterLink
            v-for="item in streamNavItems"
            :key="item.to"
            :to="item.to"
            :class="[
              'ml-nav-tab h-full px-2.5 text-[13px]',
              isActive(item.name) ? 'ml-nav-tab--active' : '',
            ]"
          >
            {{ item.label }}
          </RouterLink>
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

    <div class="ml-app-viewport flex-1 min-h-0 overflow-y-auto no-scrollbar">
      <RouterView />
    </div>

    <!-- Global 0-LLM Series Algebra f(x) Modal -->
    <FormulaEvalModal
      v-if="algebraModalOpen"
      :open="algebraModalOpen"
      :default-country="resolvedAlgebraCountry"
      :lang="algebraContextLang"
      @close="closeAlgebraModal"
    />
  </div>
</template>
