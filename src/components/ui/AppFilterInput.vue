<script setup lang="ts">
import { ref } from 'vue'

withDefaults(
  defineProps<{
    modelValue: string
    placeholder?: string
    ariaLabel?: string
    mono?: boolean
  }>(),
  {
    placeholder: 'Filter…',
    mono: false,
  },
)

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
}>()

const focused = ref(false)
</script>

<template>
  <div
    :class="[
      'ml-control-well flex items-center gap-1.5 px-2.5 py-1.5',
      focused ? 'ml-control-well--active' : '',
    ]"
  >
    <input
      :value="modelValue"
      type="text"
      :placeholder="placeholder"
      :aria-label="ariaLabel ?? placeholder"
      @focus="focused = true"
      @blur="focused = false"
      @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
      :class="[
        'flex-1 min-w-0 bg-transparent border-none text-[12px] text-ink-primary placeholder:text-ink-muted focus:outline-none',
        mono ? 'font-mono' : 'font-sans',
      ]"
    />
    <button
      v-if="modelValue"
      type="button"
      aria-label="Clear filter"
      @click="emit('update:modelValue', '')"
      class="bg-transparent border-none p-0 text-[11px] font-mono text-ink-muted hover:text-ink-primary cursor-pointer leading-none shrink-0"
    >
      ✕
    </button>
  </div>
</template>
