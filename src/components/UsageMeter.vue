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

// Above 90% of the allowance the bar switches to the warning tone
const isHigh = computed(() => props.limit > 0 && props.used / props.limit >= 0.9)
</script>

<template>
  <meter
    class="usage-meter"
    :class="size === 'md' ? 'h-2' : 'h-1.5'"
    :style="{ '--meter-fill': isHigh ? 'var(--color-chart-vermilion)' : 'var(--color-charcoal)' }"
    min="0"
    :max="limit"
    :value="Math.min(used, limit)"
    :aria-label="label"
  ></meter>
</template>

<style scoped>
/* Fully custom <meter> styling: reset UA appearance, style the track on the element itself */
.usage-meter {
  appearance: none;
  display: block;
  inline-size: 100%;
  border: 0 solid;
  border-radius: 2px;
  overflow: clip;
  background: var(--color-light-gray);
}

/* WebKit / Blink track: let the element background show through */
.usage-meter::-webkit-meter-bar {
  block-size: 100%;
  border: 0;
  border-radius: 2px;
  background: transparent;
}

/* WebKit / Blink fill (all value states share the same tone) */
.usage-meter::-webkit-meter-optimum-value,
.usage-meter::-webkit-meter-suboptimum-value,
.usage-meter::-webkit-meter-even-less-good-value {
  border-radius: 2px;
  background: var(--meter-fill);
  transition: inline-size 0.3s;
}

/* Firefox fill — kept in its own rule; mixing vendor pseudo-elements invalidates the selector */
.usage-meter::-moz-meter-bar {
  border-radius: 2px;
  background: var(--meter-fill);
}
</style>
