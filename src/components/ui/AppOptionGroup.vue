<script setup lang="ts">
export interface AppOptionItem {
  value: string
  label: string
  title?: string
  disabled?: boolean
}

const props = withDefaults(
  defineProps<{
    modelValue: string
    options: ReadonlyArray<AppOptionItem>
    ariaLabel?: string
    size?: 'xs' | 'sm' | 'md'
    fullWidth?: boolean
    disabled?: boolean
  }>(),
  {
    size: 'sm',
    fullWidth: false,
    disabled: false,
  },
)

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
}>()

const sizeClass = () => {
  if (props.size === 'xs') return 'px-1.5 py-0.5 text-[10px]'
  if (props.size === 'md') return 'px-3 py-1.5 text-[11.5px]'
  return 'px-2.5 py-1 text-[11px]'
}
</script>

<template>
  <div
    role="group"
    :aria-label="ariaLabel"
    :class="['ml-option-group', fullWidth ? 'w-full grid' : '']"
    :style="fullWidth ? { gridTemplateColumns: `repeat(${Math.max(1, options.length)}, minmax(0, 1fr))` } : undefined"
  >
    <button
      v-for="opt in options"
      :key="opt.value"
      type="button"
      :disabled="disabled || opt.disabled"
      :aria-pressed="modelValue === opt.value"
      :title="opt.title"
      @click="emit('update:modelValue', opt.value)"
      :class="[
        'ml-option-item text-center',
        sizeClass(),
        modelValue === opt.value ? 'ml-option-item--active' : '',
      ]"
    >
      {{ opt.label }}
    </button>
  </div>
</template>
