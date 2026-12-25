<script setup lang="ts">
import { RouterLink, RouterView, useRoute } from 'vue-router'
import MacroleakBrand from '@/components/brand/MacroleakBrand.vue'
import { useTheme } from '@/composables/useTheme'

const route = useRoute()
const { isDark, toggleTheme } = useTheme()

const navItems = [
  { label: 'Workbench', to: '/', name: 'desk' },
  { label: 'Feed', to: '/feed', name: 'feed' },
  { label: 'Reference', to: '/reference', name: 'reference' },
] as const

const isActive = (name: string) => route.name === name
</script>

<template>
  <div class="h-screen w-full flex flex-col overflow-hidden bg-canvas text-ink-primary font-sans">
    <header
      class="h-11 shrink-0 z-40 bg-elevated border-b border-hairline px-4 sm:px-5 flex items-center justify-between gap-4"
    >
      <div class="flex items-center gap-6 min-w-0 h-full">
        <RouterLink
          to="/"
          aria-label="Macroleak Workbench"
          class="inline-flex items-center shrink-0 text-ink-primary hover:text-ink-primary focus:outline-none"
        >
          <MacroleakBrand :icon-size="21" wordmark-size="sm" />
        </RouterLink>

        <nav aria-label="Primary navigation" class="flex items-center gap-1 h-full">
          <RouterLink
            v-for="item in navItems"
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

      <div class="flex items-center gap-1.5 shrink-0">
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

        <!-- System & Cache Telemetry Icon (/usage) -->
        <RouterLink
          to="/usage"
          aria-label="System telemetry and cache stats"
          title="System telemetry, cache hit rate & API usage"
          :class="[
            'ml-icon-btn w-7 h-7',
            isActive('usage') ? 'bg-subtle !border-accent !text-ink-primary' : '',
          ]"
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
            <path d="M2 8.5h2.5l1.75-4.5 2.5 8 1.75-3.5H14" />
          </svg>
        </RouterLink>
      </div>
    </header>

    <div class="flex-1 min-h-0 overflow-y-auto no-scrollbar">
      <RouterView />
    </div>
  </div>
</template>
