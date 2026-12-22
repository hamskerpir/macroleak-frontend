<script setup lang="ts">
import { RouterLink, RouterView, useRoute } from 'vue-router'

const route = useRoute()

const navItems = [
  { label: 'Workbench', to: '/', name: 'desk' },
  { label: 'Feed', to: '/feed', name: 'feed' },
  { label: 'Reference', to: '/reference', name: 'reference' },
] as const

const isActive = (name: string) => route.name === name
</script>

<template>
  <div class="h-screen w-full flex flex-col overflow-hidden bg-white text-black font-sans">
    <header
      class="h-11 shrink-0 z-40 bg-white border-b border-border-gray px-4 sm:px-5 flex items-center justify-between gap-4"
    >
      <div class="flex items-center gap-6 min-w-0 h-full">
        <RouterLink
          to="/"
          class="inline-flex items-center gap-2 shrink-0 text-black hover:text-black focus:outline-none"
        >
          <span
            class="inline-block w-[7px] h-[7px] rounded-[1px] bg-chart-cobalt shrink-0"
            aria-hidden="true"
          />
          <span class="font-sans text-[15px] font-semibold tracking-[-0.02em] leading-none">
            Macroleak
          </span>
        </RouterLink>

        <nav aria-label="Primary navigation" class="flex items-center gap-1 h-full">
          <RouterLink
            v-for="item in navItems"
            :key="item.to"
            :to="item.to"
            class="relative h-full inline-flex items-center px-2.5 text-[13px] transition-colors whitespace-nowrap"
            :class="
              isActive(item.name)
                ? 'text-black font-semibold'
                : 'text-stone-gray font-normal hover:text-black'
            "
          >
            {{ item.label }}
            <span
              v-if="isActive(item.name)"
              class="absolute inset-x-2 bottom-0 h-[1.5px] bg-black"
              aria-hidden="true"
            />
          </RouterLink>
        </nav>
      </div>

      <div class="flex items-center gap-1.5 shrink-0">
        <!-- Subtle System & Cache Telemetry Icon (links to /usage) -->
        <RouterLink
          to="/usage"
          aria-label="System telemetry and cache stats"
          title="System telemetry, cache hit rate & API usage"
          :class="[
            'w-7 h-7 inline-flex items-center justify-center rounded-[3px] transition',
            isActive('usage')
              ? 'text-black bg-sand'
              : 'text-stone-gray opacity-65 hover:opacity-100 hover:text-black hover:bg-warm-white',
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

    <div class="flex-1 min-h-0 overflow-y-auto">
      <RouterView />
    </div>
  </div>
</template>
