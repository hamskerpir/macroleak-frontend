<script setup lang="ts">
import { RouterLink } from 'vue-router'
</script>

<template>
  <header
    class="sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b border-border-gray px-6 py-4"
  >
    <div class="max-w-6xl mx-auto flex items-center justify-between">
      <div class="flex items-center gap-4">
        <RouterLink
          to="/"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium text-black bg-sand hover:bg-pebble border border-border-gray rounded-lg transition"
        >
          <span>←</span>
          <span>Back to Macro Desk</span>
        </RouterLink>
        <div class="h-4 w-px bg-border-gray"></div>
        <span class="font-serif text-[18px] font-bold tracking-tight">Design System & Theme</span>
      </div>

      <div class="flex items-center gap-2 text-[12px] text-stone-gray font-mono">
        <span>Tailwind v4</span>
        <span>·</span>
        <span>CSS Custom Properties</span>
      </div>
    </div>
  </header>
</template>
