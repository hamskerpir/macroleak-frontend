<script setup lang="ts">
import AppBadge from '@/components/AppBadge.vue'

defineProps<{
  kicker: string
  title: string
  dek: string
}>()
</script>

<template>
  <header class="border-b border-border-gray pb-5">
    <div class="mb-2.5 flex items-center gap-3">
      <slot name="leading" />
      <AppBadge variant="subtle">
        {{ kicker }}
      </AppBadge>
    </div>
    <h1
      class="m-0 font-serif font-normal text-[clamp(26px,2.8vw,38px)] leading-[1.15] tracking-tight text-balance text-black"
    >
      {{ title }}
    </h1>
    <p class="mt-3 mb-0 font-serif italic text-[17px] leading-relaxed text-graphite text-pretty">
      {{ dek }}
    </p>
  </header>
</template>
