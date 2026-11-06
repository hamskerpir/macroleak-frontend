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
      'font-sans transition select-none inline-flex items-center justify-center',
      disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
      variant === 'primary' &&
        'px-4 py-2 bg-black text-white rounded-lg text-[13px] font-medium hover:bg-black/90 active:scale-95',
      variant === 'outline' &&
        'px-3.5 py-2 bg-white border border-silver rounded-lg text-[13px] font-medium text-black hover:bg-off-white hover:border-smoke active:scale-95',
      variant === 'compact' &&
        'px-3 py-1.5 bg-white border border-silver rounded-lg text-[12px] font-medium text-black hover:border-smoke',
    ]"
  >
    <slot />
  </button>
</template>
