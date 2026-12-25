<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    checked: boolean
    label: string
    disabled?: boolean
    title?: string
  }>(),
  {
    disabled: false,
  },
)

const emit = defineEmits<{
  (e: 'update:checked', next: boolean): void
}>()

const onToggle = () => {
  if (props.disabled) return
  emit('update:checked', !props.checked)
}
</script>

<template>
  <label
    :title="title"
    :class="[
      'ml-layer-row',
      disabled ? 'ml-layer-row--disabled' : checked ? 'ml-layer-row--active' : '',
    ]"
  >
    <span class="flex items-center gap-2 min-w-0">
      <input
        type="checkbox"
        class="sr-only"
        :checked="checked"
        :disabled="disabled"
        @change="onToggle"
      />
      <span
        aria-hidden="true"
        :class="[
          'font-mono text-[9.5px] font-semibold uppercase tracking-[0.06em] w-6 shrink-0',
          disabled ? 'text-ink-muted' : checked ? 'text-accent-text' : 'text-ink-muted',
        ]"
      >
        {{ disabled ? '—' : checked ? 'ON' : 'OFF' }}
      </span>
      <span class="truncate font-medium">{{ label }}</span>
    </span>

    <slot name="trailing" />
  </label>
</template>
