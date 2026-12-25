<script setup lang="ts">
import MacroleakCubeMark from '@/components/brand/MacroleakCubeMark.vue'
import MacroleakWordmark from '@/components/brand/MacroleakWordmark.vue'

withDefaults(
  defineProps<{
    iconSize?: number
    wordmarkSize?: 'sm' | 'md' | 'lg'
  }>(),
  {
    iconSize: 21,
    wordmarkSize: 'sm',
  },
)
</script>

<template>
  <span class="inline-flex items-center gap-2 shrink-0 select-none">
    <MacroleakCubeMark :size="iconSize" />
    <MacroleakWordmark :size="wordmarkSize" />
  </span>
</template>
