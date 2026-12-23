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
        'px-2 py-0.5 border border-border-gray bg-sand text-[12px] text-dark-charcoal hover:border-smoke',
      variant === 'selected' &&
        'px-2 py-0.5 border border-black bg-black text-white text-[12px]',
      variant === 'kicker' &&
        'text-[11px] text-stone-gray font-medium px-1.5 py-0.5 bg-sand border border-border-gray',
      variant === 'subtle' &&
        'text-[11px] text-stone-gray font-medium',
    ]"
  >
    <slot />
  </button>
  <span
    v-else
    :class="[
      'font-sans inline-flex items-center select-none rounded-[2px]',
      variant === 'kicker' &&
        'text-[11px] text-stone-gray font-medium px-1.5 py-0.5 bg-sand border border-border-gray',
      variant === 'subtle' &&
        'text-[11px] text-stone-gray font-medium',
    ]"
  >
    <slot />
  </span>
</template>
