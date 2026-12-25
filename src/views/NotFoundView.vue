<script setup lang="ts">
import { RouterLink } from 'vue-router'
import AppBadge from '@/components/AppBadge.vue'
import AppCard from '@/components/ui/AppCard.vue'
</script>

<template>
  <div class="min-h-full bg-canvas text-ink-primary font-sans">
    <main class="max-w-[720px] mx-auto px-5 py-10">
      <AppCard ticks="top" class="p-5 flex flex-col gap-3">
        <div class="flex items-center gap-2.5">
          <AppBadge tone="accent">404</AppBadge>
          <h1
            class="m-0 font-display text-[19px] font-semibold tracking-[-0.024em] leading-snug text-ink-primary"
          >
            Page not found
          </h1>
        </div>
        <p class="m-0 text-[13px] text-ink-secondary leading-relaxed">
          No view matches this address. Return to the
          <RouterLink
            to="/"
            class="text-accent-text underline decoration-accent hover:text-ink-primary transition-colors"
            >Workbench</RouterLink
          >.
        </p>
      </AppCard>
    </main>
  </div>
</template>
