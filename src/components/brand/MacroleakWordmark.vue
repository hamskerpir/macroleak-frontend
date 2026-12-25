<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    size?: 'sm' | 'md' | 'lg'
  }>(),
  {
    size: 'sm',
  },
)

const fontSizePx = computed(() => {
  if (props.size === 'lg') return '18px'
  if (props.size === 'md') return '15px'
  return '13.5px'
})
</script>

<template>
  <span
    class="inline-flex items-baseline leading-none select-none whitespace-nowrap font-mono"
    :style="{ fontSize: fontSizePx }"
  >
    <span class="font-medium tracking-[-0.025em] text-ink-primary">macro</span>
    <span class="font-semibold tracking-[-0.06em] text-accent-text px-[1.5px]">//</span>
    <span class="font-semibold tracking-[-0.03em] text-ink-primary">leak</span>
  </span>
</template>
