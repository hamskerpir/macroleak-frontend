<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary' | 'outline' | 'compact' | 'ghost'
    active?: boolean
    disabled?: boolean
    type?: 'button' | 'submit' | 'reset'
  }>(),
  {
    variant: 'primary',
    active: false,
    disabled: false,
    type: 'button',
  },
)

const emit = defineEmits<{
  (e: 'click', event: MouseEvent): void
}>()

const variantClasses = computed(() => {
  if (props.variant === 'primary') {
    return 'ml-btn--primary px-3.5 py-1.5 text-[12px]'
  }
  if (props.variant === 'ghost') {
    return [
      'ml-btn--ghost px-2.5 py-1 text-[12px]',
      props.active ? 'ml-btn--active' : '',
    ].join(' ')
  }
  if (props.variant === 'compact') {
    return [
      'ml-btn--compact px-2.5 py-1 text-[11.5px]',
      props.active ? 'ml-btn--active' : '',
    ].join(' ')
  }
  return [
    'ml-btn--secondary px-3 py-1.5 text-[12px]',
    props.active ? 'ml-btn--active' : '',
  ].join(' ')
})
</script>

<template>
  <button
    :type="type"
    :disabled="disabled"
    @click="emit('click', $event)"
    :class="['ml-btn', variantClasses]"
  >
    <slot />
  </button>
</template>
