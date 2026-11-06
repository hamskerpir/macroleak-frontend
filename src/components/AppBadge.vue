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
      'font-sans inline-flex items-center transition select-none cursor-pointer',
      variant === 'suggestion' &&
        'px-2.5 py-1 border border-border-gray bg-sand rounded-full text-[12px] text-dark-charcoal hover:border-smoke',
      variant === 'selected' &&
        'px-3 py-1 border border-black bg-black text-white rounded-full text-[12px]',
      variant === 'kicker' &&
        'text-[11px] uppercase tracking-[0.08em] text-stone-gray font-medium px-2 py-0.5 rounded bg-sand border border-border-gray',
      variant === 'subtle' &&
        'text-[11px] uppercase tracking-[0.08em] text-stone-gray font-medium',
    ]"
  >
    <slot />
  </button>
  <span
    v-else
    :class="[
      'font-sans inline-flex items-center transition select-none',
      variant === 'kicker' &&
        'text-[11px] uppercase tracking-[0.08em] text-stone-gray font-medium px-2 py-0.5 rounded bg-sand border border-border-gray',
      variant === 'subtle' &&
        'text-[11px] uppercase tracking-[0.08em] text-stone-gray font-medium',
    ]"
  >
    <slot />
  </span>
</template>
