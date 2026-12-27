<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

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
    searchPlaceholder?: string
    searchable?: boolean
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
    searchPlaceholder: 'Search…',
    searchable: true,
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
const searchQuery = ref('')
const highlightedValue = ref<string | null>(null)
const rootEl = ref<HTMLElement | null>(null)
const listEl = ref<HTMLElement | null>(null)
const searchInputEl = ref<HTMLInputElement | null>(null)

const allFlatOptions = computed<AppSelectOption[]>(() => {
  if (props.groups.length > 0) {
    return props.groups.flatMap((g) => [...g.options])
  }
  return [...props.options]
})

const selectedOption = computed<AppSelectOption | null>(
  () => allFlatOptions.value.find((o) => o.value === props.modelValue) ?? null,
)

const normalizedQuery = computed<string>(() => searchQuery.value.trim().toLowerCase())

const matchesOption = (opt: AppSelectOption, q: string, groupLabel = ''): boolean => {
  if (!q) return true
  const haystack = `${opt.code ?? ''} ${opt.label} ${opt.value} ${groupLabel}`.toLowerCase()
  const tokens = q.split(/\s+/).filter(Boolean)
  return tokens.every((tok) => haystack.includes(tok))
}

const filteredGroups = computed<AppSelectGroup[]>(() => {
  if (props.groups.length === 0) return []
  const q = normalizedQuery.value
  if (!q) return [...props.groups]
  const out: AppSelectGroup[] = []
  for (const grp of props.groups) {
    const matched = grp.options.filter((opt) => matchesOption(opt, q, grp.label))
    if (matched.length > 0) {
      out.push({
        id: grp.id,
        label: grp.label,
        options: matched,
      })
    }
  }
  return out
})

const filteredOptions = computed<AppSelectOption[]>(() => {
  if (props.groups.length > 0) return []
  const q = normalizedQuery.value
  if (!q) return [...props.options]
  return props.options.filter((opt) => matchesOption(opt, q))
})

const navigableOptions = computed<AppSelectOption[]>(() => {
  const flat =
    props.groups.length > 0
      ? filteredGroups.value.flatMap((g) => [...g.options])
      : filteredOptions.value
  return flat.filter((o) => !o.disabled)
})

const hasAnyMatches = computed<boolean>(() =>
  props.groups.length > 0 ? filteredGroups.value.length > 0 : filteredOptions.value.length > 0,
)

watch(normalizedQuery, () => {
  if (!isOpen.value) return
  const nav = navigableOptions.value
  if (nav.length === 0) {
    highlightedValue.value = null
    return
  }
  if (!highlightedValue.value || !nav.some((o) => o.value === highlightedValue.value)) {
    const currentMatch = nav.find((o) => o.value === props.modelValue)
    highlightedValue.value = currentMatch ? currentMatch.value : nav[0]!.value
  }
})

const scrollOptionIntoView = (attrSelector: string) => {
  const el = listEl.value?.querySelector(attrSelector) as HTMLElement | null
  el?.scrollIntoView({ block: 'nearest' })
}

const closePanel = () => {
  isOpen.value = false
  searchQuery.value = ''
  highlightedValue.value = null
}

const toggleOpen = () => {
  if (props.disabled) return
  if (isOpen.value) {
    closePanel()
    return
  }
  searchQuery.value = ''
  highlightedValue.value = props.modelValue || null
  isOpen.value = true
  void nextTick(() => {
    if (props.searchable) {
      searchInputEl.value?.focus({ preventScroll: true })
    }
    scrollOptionIntoView('[data-selected="true"]')
  })
}

const selectOption = (opt: AppSelectOption) => {
  if (opt.disabled) return
  const nextVal = opt.value
  closePanel()
  if (nextVal !== props.modelValue) {
    emit('update:modelValue', nextVal)
  }
}

const clearSearch = () => {
  searchQuery.value = ''
  void nextTick(() => {
    searchInputEl.value?.focus({ preventScroll: true })
  })
}

const moveHighlight = (delta: 1 | -1) => {
  const nav = navigableOptions.value
  if (nav.length === 0) return
  const curIdx = nav.findIndex((o) => o.value === highlightedValue.value)
  let nextIdx = 0
  if (curIdx === -1) {
    nextIdx = delta === 1 ? 0 : nav.length - 1
  } else {
    nextIdx = (curIdx + delta + nav.length) % nav.length
  }
  highlightedValue.value = nav[nextIdx]!.value
  void nextTick(() => {
    scrollOptionIntoView('[data-highlighted="true"]')
  })
}

const handleSearchKeyDown = (e: KeyboardEvent) => {
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    moveHighlight(1)
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    moveHighlight(-1)
  } else if (e.key === 'Enter') {
    e.preventDefault()
    const nav = navigableOptions.value
    if (nav.length === 0) return
    const target = nav.find((o) => o.value === highlightedValue.value) ?? nav[0]
    if (target) {
      selectOption(target)
    }
  } else if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    closePanel()
  }
}

const handleDocumentClick = (e: MouseEvent) => {
  if (!isOpen.value) return
  const target = e.target as Node | null
  if (!target || !rootEl.value?.contains(target)) {
    closePanel()
  }
}

const handleKeyDown = (e: KeyboardEvent) => {
  if (!isOpen.value) return
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    closePanel()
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
  <div ref="rootEl" class="relative flex flex-col min-w-0 max-w-full">
    <button
      type="button"
      :disabled="disabled"
      :aria-label="ariaLabel"
      aria-haspopup="listbox"
      :aria-expanded="isOpen"
      @click.stop="toggleOpen"
      :class="[
        'ml-control-well w-full min-w-0 overflow-hidden flex items-center justify-between gap-2 text-left cursor-pointer select-none disabled:opacity-50 disabled:cursor-not-allowed',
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
      role="listbox"
      :aria-label="ariaLabel"
      @click.stop
      :style="panelMinWidth ? { minWidth: panelMinWidth } : undefined"
      :class="[
        'ml-dropdown-panel absolute top-full mt-1 z-50 flex flex-col max-h-[320px] overflow-hidden',
        panelAlign === 'right' ? 'right-0' : 'left-0',
        panelMinWidth ? '' : 'w-full min-w-[200px]',
      ]"
    >
      <!-- Search Header -->
      <div
        v-if="searchable"
        class="shrink-0 px-2 py-1.5 bg-subtle border-b border-hairline flex items-center gap-1.5"
      >
        <svg
          aria-hidden="true"
          width="11"
          height="11"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
          class="text-ink-muted shrink-0"
        >
          <circle cx="7" cy="7" r="4.5" />
          <path d="m10.5 10.5 3.25 3.25" />
        </svg>
        <input
          ref="searchInputEl"
          v-model="searchQuery"
          type="text"
          :placeholder="searchPlaceholder"
          :aria-label="ariaLabel ? `Search ${ariaLabel}` : 'Search options'"
          autocomplete="off"
          spellcheck="false"
          @keydown="handleSearchKeyDown"
          class="flex-1 min-w-0 bg-transparent border-none p-0 font-sans text-[11.5px] text-ink-primary placeholder:text-ink-muted focus:outline-none"
        />
        <button
          v-if="searchQuery"
          type="button"
          aria-label="Clear search"
          @click.stop="clearSearch"
          class="bg-transparent border-none p-0 font-mono text-[10px] text-ink-muted hover:text-ink-primary cursor-pointer leading-none shrink-0"
        >
          ✕
        </button>
      </div>

      <!-- Scrollable Options List -->
      <div ref="listEl" class="overflow-y-auto flex-1 min-h-0 max-h-[268px]">
        <template v-if="!hasAnyMatches">
          <div class="px-2.5 py-3 font-mono text-[11px] text-ink-muted text-center select-none">
            No matching options
          </div>
        </template>

        <template v-else-if="groups.length > 0">
          <div v-for="(grp, gIdx) in filteredGroups" :key="grp.id ?? `${grp.label}-${gIdx}`">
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
              :data-highlighted="opt.value === highlightedValue ? 'true' : undefined"
              @mouseenter="highlightedValue = opt.disabled ? highlightedValue : opt.value"
              @click="selectOption(opt)"
              :class="[
                'ml-dropdown-option',
                opt.value === modelValue ? 'ml-dropdown-option--selected' : '',
                opt.value === highlightedValue && opt.value !== modelValue
                  ? 'bg-subtle'
                  : '',
                opt.disabled ? 'opacity-45 cursor-not-allowed' : '',
              ]"
            >
              <span
                v-if="opt.code"
                :class="[
                  'font-mono text-[10.5px] font-semibold text-accent-text shrink-0',
                  codeWidthClass,
                ]"
              >
                {{ opt.code }}
              </span>
              <span class="truncate">{{ opt.label }}</span>
            </button>
          </div>
        </template>

        <template v-else>
          <button
            v-for="opt in filteredOptions"
            :key="opt.value"
            type="button"
            role="option"
            :disabled="opt.disabled"
            :aria-selected="opt.value === modelValue"
            :data-selected="opt.value === modelValue ? 'true' : undefined"
            :data-highlighted="opt.value === highlightedValue ? 'true' : undefined"
            @mouseenter="highlightedValue = opt.disabled ? highlightedValue : opt.value"
            @click="selectOption(opt)"
            :class="[
              'ml-dropdown-option',
              opt.value === modelValue ? 'ml-dropdown-option--selected' : '',
              opt.value === highlightedValue && opt.value !== modelValue ? 'bg-subtle' : '',
              opt.disabled ? 'opacity-45 cursor-not-allowed' : '',
            ]"
          >
            <span
              v-if="opt.code"
              :class="[
                'font-mono text-[10.5px] font-semibold text-accent-text shrink-0',
                codeWidthClass,
              ]"
            >
              {{ opt.code }}
            </span>
            <span class="truncate">{{ opt.label }}</span>
          </button>
        </template>
      </div>
    </div>
  </div>
</template>
