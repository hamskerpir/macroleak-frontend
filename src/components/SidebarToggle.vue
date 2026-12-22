<script setup lang="ts">
import Burger from '@/components/icons/Burger.vue'

withDefaults(
  defineProps<{
    label?: string
    expanded?: boolean
  }>(),
  {
    label: 'Toggle sidebar',
    expanded: undefined,
  },
)
</script>

<template>
  <button
    type="button"
    :aria-label="label"
    :aria-expanded="expanded"
    class="p-1.5 rounded-lg text-black border border-transparent hover:bg-pebble hover:border-border-gray transition cursor-pointer inline-flex items-center justify-center shrink-0"
  >
    <Burger />
  </button>
</template>
