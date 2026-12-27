<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    pinned: boolean
    size?: 'sm' | 'md'
    bordered?: boolean
    pinTitle?: string
    unpinTitle?: string
    ariaLabel?: string
  }>(),
  {
    size: 'sm',
    bordered: false,
    pinTitle: 'Pin to Research Dossier (/dossier)',
    unpinTitle: 'Pinned to Research Dossier (click to unpin)',
  },
)

const emit = defineEmits<{
  (e: 'toggle'): void
}>()

const resolvedTitle = computed<string>(() => (props.pinned ? props.unpinTitle : props.pinTitle))
const resolvedAriaLabel = computed<string>(() => props.ariaLabel ?? resolvedTitle.value)
const iconPx = computed<number>(() => (props.size === 'md' ? 13 : 12))
</script>

<template>
  <button
    type="button"
    :aria-label="resolvedAriaLabel"
    :aria-pressed="pinned"
    :title="resolvedTitle"
    @click.stop="emit('toggle')"
    :class="[
      'ml-icon-btn shrink-0 select-none',
      size === 'md' ? 'w-7 h-7' : 'w-6 h-6',
      pinned ? 'ml-icon-btn--active' : bordered ? '!border-hairline hover:!border-strong' : '',
    ]"
  >
    <svg
      aria-hidden="true"
      :width="iconPx"
      :height="iconPx"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.45"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path
        d="M5.25 2.25h5.5l-.65 3.6 2.15 2.05v1.1H3.75V7.9l2.15-2.05-.65-3.6Z"
        :fill="pinned ? 'currentColor' : 'none'"
      />
      <path d="M8 9v4.75" />
    </svg>
  </button>
</template>
