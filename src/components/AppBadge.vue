<script setup lang="ts">
import { computed } from 'vue'

export type AppBadgeTone = 'neutral' | 'positive' | 'info' | 'warning' | 'negative' | 'accent'

const props = withDefaults(
  defineProps<{
    tone?: AppBadgeTone
    variant?: 'stamp' | 'suggestion' | 'selected' | 'kicker' | 'subtle'
    clickable?: boolean
    disabled?: boolean
  }>(),
  {
    tone: 'neutral',
    variant: 'stamp',
    clickable: false,
    disabled: false,
  },
)

const emit = defineEmits<{
  (e: 'click', event: MouseEvent): void
}>()

const isInteractive = computed(
  () => props.clickable || props.variant === 'suggestion' || props.variant === 'selected',
)

const badgeClasses = computed(() => {
  if (props.variant === 'subtle') {
    return 'inline-flex items-center font-mono text-[10.5px] font-medium text-ink-muted select-none'
  }
  const toneClass =
    props.variant === 'selected'
      ? 'ml-badge--selected'
      : props.variant === 'suggestion'
        ? 'ml-badge--positive text-[11px] px-2 py-0.5'
        : `ml-badge--${props.tone}`

  return [
    'ml-badge',
    toneClass,
    isInteractive.value ? 'ml-badge--clickable' : '',
    props.disabled ? 'opacity-50 !cursor-not-allowed' : '',
  ].join(' ')
})
</script>

<template>
  <button
    v-if="isInteractive"
    type="button"
    :disabled="disabled"
    @click="!disabled && emit('click', $event)"
    :class="badgeClasses"
  >
    <slot />
  </button>
  <span v-else :class="badgeClasses">
    <slot />
  </span>
</template>
