<script setup lang="ts">
withDefaults(
  defineProps<{
    variant?: 'primary' | 'outline' | 'compact'
    disabled?: boolean
    type?: 'button' | 'submit' | 'reset'
  }>(),
  {
    variant: 'primary',
    disabled: false,
    type: 'button',
  },
)

const emit = defineEmits<{
  (e: 'click', event: MouseEvent): void
}>()
</script>

<template>
  <button
    :type="type"
    :disabled="disabled"
    @click="emit('click', $event)"
    :class="[
      'font-sans transition-colors select-none inline-flex items-center justify-center rounded-[3px]',
      disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
      variant === 'primary' &&
        'px-3.5 py-1.5 bg-black text-white border border-black text-[12.5px] font-medium hover:bg-charcoal',
      variant === 'outline' &&
        'px-3 py-1.5 bg-white border border-border-gray text-[12.5px] font-medium text-black hover:bg-warm-white hover:border-smoke',
      variant === 'compact' &&
        'px-2.5 py-1 bg-white border border-border-gray text-[11.5px] font-medium text-black hover:bg-warm-white hover:border-smoke',
    ]"
  >
    <slot />
  </button>
</template>
