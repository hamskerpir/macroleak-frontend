<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    used: number
    limit: number
    label: string
    size?: 'sm' | 'md'
  }>(),
  {
    size: 'sm',
  },
)

// Above 90% of the allowance the bar switches to semantic negative tone
const isHigh = computed(() => props.limit > 0 && props.used / props.limit >= 0.9)
</script>

<template>
  <meter
    class="usage-meter"
    :class="size === 'md' ? 'h-2' : 'h-1.5'"
    :style="{
      '--meter-fill': isHigh ? 'var(--semantic-negative)' : 'var(--accent-primary)',
    }"
    min="0"
    :max="limit"
    :value="Math.min(used, limit)"
    :aria-label="label"
  ></meter>
</template>

<style scoped>
.usage-meter {
  appearance: none;
  display: block;
  inline-size: 100%;
  border: 0 solid;
  border-radius: 0;
  overflow: clip;
  background: var(--border-hairline);
}

.usage-meter::-webkit-meter-bar {
  block-size: 100%;
  border: 0;
  border-radius: 0;
  background: transparent;
}

.usage-meter::-webkit-meter-optimum-value,
.usage-meter::-webkit-meter-suboptimum-value,
.usage-meter::-webkit-meter-even-less-good-value {
  border-radius: 0;
  background: var(--meter-fill);
  transition: inline-size 0.3s;
}

.usage-meter::-moz-meter-bar {
  border-radius: 0;
  background: var(--meter-fill);
}
</style>
