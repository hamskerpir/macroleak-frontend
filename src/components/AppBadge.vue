<script setup lang="ts">
withDefaults(
  defineProps<{
    variant?: 'suggestion' | 'selected' | 'kicker' | 'subtle'
    clickable?: boolean
  }>(),
  {
    variant: 'suggestion',
    clickable: false,
  },
)

const emit = defineEmits<{
  (e: 'click', event: MouseEvent): void
}>()
</script>

<template>
  <button
    v-if="clickable || variant === 'suggestion' || variant === 'selected'"
    type="button"
    @click="emit('click', $event)"
    :class="[
      'font-sans inline-flex items-center transition-colors select-none cursor-pointer rounded-[2px]',
      variant === 'suggestion' &&
        'px-2 py-0.5 border border-border-gray bg-sand text-[11.5px] text-dark-charcoal hover:border-smoke',
      variant === 'selected' &&
        'px-2 py-0.5 border border-black bg-black text-white text-[11.5px]',
      variant === 'kicker' &&
        'font-mono text-[10.5px] uppercase tracking-[0.06em] text-stone-gray font-medium px-1.5 py-0.5 bg-sand border border-border-gray',
      variant === 'subtle' &&
        'font-mono text-[10.5px] uppercase tracking-[0.06em] text-stone-gray font-medium',
    ]"
  >
    <slot />
  </button>
  <span
    v-else
    :class="[
      'font-sans inline-flex items-center select-none rounded-[2px]',
      variant === 'kicker' &&
        'font-mono text-[10.5px] uppercase tracking-[0.06em] text-stone-gray font-medium px-1.5 py-0.5 bg-sand border border-border-gray',
      variant === 'subtle' &&
        'font-mono text-[10.5px] uppercase tracking-[0.06em] text-stone-gray font-medium',
    ]"
  >
    <slot />
  </span>
</template>
