<script setup lang="ts">
import AppButton from '@/components/AppButton.vue'
import AppBadge from '@/components/AppBadge.vue'

withDefaults(
  defineProps<{
    modelValue?: string
    suggestions?: string[]
    loading?: boolean
    placeholder?: string
    submitLabel?: string
    rows?: number
  }>(),
  {
    modelValue: '',
    suggestions: () => [],
    loading: false,
    placeholder: 'Describe an indicator, region and period...',
    submitLabel: 'Create report',
    rows: 3,
  },
)

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
  (e: 'submit'): void
  (e: 'keydown', event: KeyboardEvent): void
}>()

const onInput = (event: Event) => {
  const target = event.target as HTMLTextAreaElement
  emit('update:modelValue', target.value)
}

const selectSuggestion = (suggestion: string) => {
  emit('update:modelValue', suggestion)
}
</script>

<template>
  <div class="border border-silver rounded-xl bg-white p-3.5 flex flex-col gap-2.5 shadow-xs">
    <textarea
      :value="modelValue"
      :rows="rows"
      :placeholder="placeholder"
      @input="onInput"
      @keydown="emit('keydown', $event)"
      class="w-full border-none outline-none resize-none text-[15px] leading-relaxed font-sans text-black bg-transparent placeholder:text-stone-gray/60"
    ></textarea>

    <div class="flex justify-between items-center gap-3">
      <div v-if="suggestions && suggestions.length" class="flex gap-1.5 flex-wrap">
        <AppBadge
          v-for="s in suggestions"
          :key="s"
          variant="suggestion"
          @click="selectSuggestion(s)"
        >
          {{ s }}
        </AppBadge>
      </div>
      <div v-else></div>

      <AppButton
        variant="primary"
        :disabled="loading || !modelValue.trim()"
        @click="emit('submit')"
        class="shrink-0"
      >
        {{ submitLabel }}
      </AppButton>
    </div>
  </div>
</template>
