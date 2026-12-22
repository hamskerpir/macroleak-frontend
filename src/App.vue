<script setup lang="ts">
import { RouterLink, RouterView, useRoute } from 'vue-router'

const route = useRoute()

const navItems = [
  { label: 'Feed', to: '/', name: 'feed' },
  { label: 'Workbench', to: '/desk', name: 'desk' },
  { label: 'Usage', to: '/usage', name: 'usage' },
] as const

const isActive = (name: string) => route.name === name
</script>

<template>
  <div class="h-screen w-full flex flex-col overflow-hidden bg-white text-black font-sans">
    <header
      class="h-12 shrink-0 z-40 bg-white border-b border-border-gray px-4 sm:px-6 flex items-center justify-between gap-4"
    >
      <div class="flex items-center gap-6 min-w-0 h-full">
        <RouterLink
          to="/"
          class="inline-flex items-center gap-2 shrink-0 text-black hover:text-black focus:outline-none"
        >
          <span
            class="inline-block w-2 h-2 rounded-[2px] bg-chart-cobalt shrink-0"
            aria-hidden="true"
          />
          <span class="font-serif text-[17px] font-bold tracking-tight leading-none">
            Macroleak
          </span>
        </RouterLink>

        <nav aria-label="Primary navigation" class="flex items-center gap-1 h-full">
          <RouterLink
            v-for="item in navItems"
            :key="item.to"
            :to="item.to"
            class="relative h-full inline-flex items-center px-3 text-[13px] transition-colors whitespace-nowrap"
            :class="
              isActive(item.name)
                ? 'text-black font-semibold'
                : 'text-stone-gray font-medium hover:text-black'
            "
          >
            {{ item.label }}
            <span
              v-if="isActive(item.name)"
              class="absolute inset-x-2 bottom-0 h-[2px] bg-black rounded-t-full"
              aria-hidden="true"
            />
          </RouterLink>
        </nav>
      </div>

      <div class="hidden sm:flex items-center gap-2 shrink-0">
        <span class="font-mono text-[11px] tracking-[0.04em] uppercase text-stone-gray">
          Sovereign Macro Terminal
        </span>
      </div>
    </header>

    <div class="flex-1 min-h-0 overflow-y-auto">
      <RouterView />
    </div>
  </div>
</template>
