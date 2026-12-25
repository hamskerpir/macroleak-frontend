<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

export interface AppSelectOption {
  value: string
  label: string
  code?: string
  disabled?: boolean
}

export interface AppSelectGroup {
  id?: string
  label: string
  options: ReadonlyArray<AppSelectOption>
}

const props = withDefaults(
  defineProps<{
    modelValue: string
    options?: ReadonlyArray<AppSelectOption>
    groups?: ReadonlyArray<AppSelectGroup>
    placeholder?: string
    ariaLabel?: string
    disabled?: boolean
    size?: 'sm' | 'md'
    mono?: boolean
    panelAlign?: 'left' | 'right'
    panelMinWidth?: string
    codeWidthClass?: string
  }>(),
  {
    options: () => [],
    groups: () => [],
    placeholder: 'Select…',
    disabled: false,
    size: 'md',
    mono: false,
    panelAlign: 'left',
    codeWidthClass: 'w-11',
  },
)

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
}>()

const isOpen = ref(false)
const rootEl = ref<HTMLElement | null>(null)
const panelEl = ref<HTMLElement | null>(null)

const allFlatOptions = computed<AppSelectOption[]>(() => {
  if (props.groups.length > 0) {
    return props.groups.flatMap((g) => [...g.options])
  }
  return [...props.options]
})

const selectedOption = computed<AppSelectOption | null>(
  () => allFlatOptions.value.find((o) => o.value === props.modelValue) ?? null,
)

const toggleOpen = () => {
  if (props.disabled) return
  isOpen.value = !isOpen.value
  if (isOpen.value) {
    void nextTick(() => {
      const selectedEl = panelEl.value?.querySelector('[data-selected="true"]') as HTMLElement | null
      selectedEl?.scrollIntoView({ block: 'nearest' })
    })
  }
}

const selectOption = (opt: AppSelectOption) => {
  if (opt.disabled) return
  isOpen.value = false
  if (opt.value !== props.modelValue) {
    emit('update:modelValue', opt.value)
  }
}

const handleDocumentClick = (e: MouseEvent) => {
  if (!isOpen.value) return
  const target = e.target as Node | null
  if (!target || !rootEl.value?.contains(target)) {
    isOpen.value = false
  }
}

const handleKeyDown = (e: KeyboardEvent) => {
  if (!isOpen.value) return
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    isOpen.value = false
  }
}

onMounted(() => {
  if (typeof window !== 'undefined') {
    window.addEventListener('click', handleDocumentClick, true)
    window.addEventListener('keydown', handleKeyDown, true)
  }
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('click', handleDocumentClick, true)
    window.removeEventListener('keydown', handleKeyDown, true)
  }
})
</script>

<template>
  <div ref="rootEl" class="relative inline-flex flex-col min-w-0">
    <button
      type="button"
      :disabled="disabled"
      :aria-label="ariaLabel"
      aria-haspopup="listbox"
      :aria-expanded="isOpen"
      @click.stop="toggleOpen"
      :class="[
        'ml-control-well w-full flex items-center justify-between gap-2 text-left cursor-pointer select-none disabled:opacity-50 disabled:cursor-not-allowed',
        isOpen ? 'ml-control-well--active' : '',
        size === 'sm' ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-[11.5px]',
        mono ? 'font-mono' : 'font-sans',
      ]"
    >
      <span class="truncate min-w-0">
        <template v-if="selectedOption">
          <strong
            v-if="selectedOption.code"
            class="font-mono font-semibold text-accent-text mr-1.5 text-[11px]"
          >{{ selectedOption.code }}</strong><span class="text-ink-primary">{{ selectedOption.label }}</span>
        </template>
        <span v-else class="text-ink-muted">{{ placeholder }}</span>
      </span>

      <span aria-hidden="true" class="font-mono text-[10px] text-ink-muted shrink-0 leading-none">
        {{ isOpen ? '▴' : '▾' }}
      </span>
    </button>

    <div
      v-if="isOpen"
      ref="panelEl"
      role="listbox"
      :aria-label="ariaLabel"
      @click.stop
      :style="panelMinWidth ? { minWidth: panelMinWidth } : undefined"
      :class="[
        'ml-dropdown-panel absolute top-full mt-1 z-50 max-h-[280px] overflow-y-auto',
        panelAlign === 'right' ? 'right-0' : 'left-0',
        panelMinWidth ? '' : 'w-full min-w-[180px]',
      ]"
    >
      <template v-if="groups.length > 0">
        <div v-for="(grp, gIdx) in groups" :key="grp.id ?? `${grp.label}-${gIdx}`">
          <div class="ml-dropdown-group-label">
            {{ grp.label }}
          </div>
          <button
            v-for="opt in grp.options"
            :key="opt.value"
            type="button"
            role="option"
            :disabled="opt.disabled"
            :aria-selected="opt.value === modelValue"
            :data-selected="opt.value === modelValue ? 'true' : undefined"
            @click="selectOption(opt)"
            :class="[
              'ml-dropdown-option',
              opt.value === modelValue ? 'ml-dropdown-option--selected' : '',
              opt.disabled ? 'opacity-45 cursor-not-allowed' : '',
            ]"
          >
            <span
              v-if="opt.code"
              :class="['font-mono text-[10.5px] font-semibold text-accent-text shrink-0', codeWidthClass]"
            >
              {{ opt.code }}
            </span>
            <span class="truncate">{{ opt.label }}</span>
          </button>
        </div>
      </template>

      <template v-else>
        <button
          v-for="opt in options"
          :key="opt.value"
          type="button"
          role="option"
          :disabled="opt.disabled"
          :aria-selected="opt.value === modelValue"
          :data-selected="opt.value === modelValue ? 'true' : undefined"
          @click="selectOption(opt)"
          :class="[
            'ml-dropdown-option',
            opt.value === modelValue ? 'ml-dropdown-option--selected' : '',
            opt.disabled ? 'opacity-45 cursor-not-allowed' : '',
          ]"
        >
          <span
            v-if="opt.code"
            :class="['font-mono text-[10.5px] font-semibold text-accent-text shrink-0', codeWidthClass]"
          >
            {{ opt.code }}
          </span>
          <span class="truncate">{{ opt.label }}</span>
        </button>
      </template>
    </div>
  </div>
</template>
