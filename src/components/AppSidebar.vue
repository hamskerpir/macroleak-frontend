<script setup lang="ts">
import { ref, computed } from 'vue'
import { RouterLink } from 'vue-router'
import AppButton from '@/components/AppButton.vue'
import SidebarToggle from '@/components/SidebarToggle.vue'
import UsageSummaryCard from '@/components/UsageSummaryCard.vue'

export interface SidebarReport {
  id: string
  title: string
  date: string
  deletable?: boolean
}

const props = withDefaults(
  defineProps<{
    reports: SidebarReport[]
    activeId?: string | null
    showFooter?: boolean
    embedded?: boolean
    open?: boolean
  }>(),
  {
    activeId: null,
    showFooter: true,
    embedded: false,
    open: undefined,
  },
)

const emit = defineEmits<{
  (e: 'select', id: string): void
  (e: 'delete', id: string): void
  (e: 'new-report'): void
  (e: 'update:open', value: boolean): void
}>()

// Track desktop/mobile state separately when open prop is not controlled
const internalDesktopOpen = ref(true)
const internalMobileOpen = ref(false)

const isMobile = () => typeof window !== 'undefined' && window.innerWidth < 768

const isDesktopOpen = computed(() =>
  props.open !== undefined ? props.open : internalDesktopOpen.value,
)
const isMobileOpen = computed(() =>
  props.open !== undefined ? props.open : internalMobileOpen.value,
)

const setOpen = (val: boolean) => {
  if (isMobile()) {
    internalMobileOpen.value = val
  } else {
    internalDesktopOpen.value = val
  }
  emit('update:open', val)
}

const closeSidebar = () => {
  if (!props.embedded) {
    setOpen(false)
  }
}

const toggleSidebar = () => {
  if (!props.embedded) {
    const current = isMobile() ? isMobileOpen.value : isDesktopOpen.value
    setOpen(!current)
  }
}

const selectReport = (id: string) => {
  emit('select', id)
  if (!props.embedded && isMobile()) {
    setOpen(false)
  }
}

const onDeleteReport = (id: string) => {
  emit('delete', id)
}

const onNewReport = () => {
  emit('new-report')
  if (!props.embedded && isMobile()) {
    setOpen(false)
  }
}
</script>

<template>
  <aside
    aria-label="Reports sidebar"
    :class="[
      'bg-sand flex-col justify-between transition-all duration-200',
      embedded
        ? 'flex w-full border-border-gray'
        : [
            // Adaptive visibility via Tailwind display triggers
            isMobileOpen ? 'flex' : 'hidden',
            isDesktopOpen ? 'md:flex' : 'md:hidden',
            // Mobile (< md): render full width across screen
            'fixed inset-0 z-50 w-full h-full',
            // Desktop (md:): standard clamped width in normal document flow
            'md:static md:z-auto md:w-[clamp(200px,18vw,264px)] md:shrink-0 md:h-full md:border-r md:border-border-gray',
          ],
    ]"
  >
    <div class="flex flex-col min-h-0 flex-1">
      <!-- Sidebar Header with a single Burger toggle (closes the overlay on mobile) -->
      <div class="flex items-center justify-end px-4 pt-4 pb-3 border-b border-border-gray/70">
        <SidebarToggle :expanded="embedded ? undefined : true" @click="toggleSidebar" />
      </div>

      <!-- + New report button -->
      <div class="pt-4 px-3.5 pb-3.5">
        <AppButton variant="outline" @click="onNewReport" class="w-full justify-start text-left">
          + New report
        </AppButton>
      </div>

      <!-- Reports Header -->
      <div class="px-5 py-2 text-[11px] uppercase tracking-[0.08em] text-stone-gray font-medium">
        Reports
      </div>

      <!-- Reports List -->
      <ul
        role="list"
        class="m-0 p-0 list-none flex-1 overflow-y-auto px-2 pb-4 flex flex-col gap-0.5"
      >
        <li
          v-for="r in reports"
          :key="r.id"
          :class="[
            'group relative flex items-start rounded-lg transition',
            r.id === activeId ? 'bg-pebble' : 'hover:bg-pebble/60',
          ]"
        >
          <button
            type="button"
            @click="selectReport(r.id)"
            :aria-current="r.id === activeId ? 'true' : undefined"
            class="flex-1 min-w-0 text-left px-3 py-2.5 rounded-lg cursor-pointer bg-transparent border-none font-sans select-none focus-visible:outline-2 focus-visible:outline-charcoal focus-visible:-outline-offset-2"
          >
            <span class="block text-[13px] leading-[1.35] text-black">
              {{ r.title }}
            </span>
            <span class="block text-[11px] text-stone-gray mt-1">
              {{ r.date }}
            </span>
          </button>

          <button
            v-if="!embedded && r.deletable !== false"
            type="button"
            :aria-label="`Delete report: ${r.title}`"
            @click.stop="onDeleteReport(r.id)"
            :class="[
              'shrink-0 min-w-6 min-h-6 mr-1.5 mt-2 p-1 rounded-md text-stone-gray hover:text-black hover:bg-border-gray/80 transition cursor-pointer inline-flex items-center justify-center focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-charcoal focus-visible:outline-offset-1',
              r.id === activeId
                ? 'opacity-70 hover:opacity-100'
                : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(pointer:coarse)]:opacity-70',
            ]"
          >
            <svg
              aria-hidden="true"
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
            </svg>
          </button>
        </li>
      </ul>
    </div>

    <!-- Bottom: usage summary + link to Theme Guide -->
    <div :class="[showFooter ? 'flex' : 'hidden', 'flex-col gap-2 p-3 border-border-gray/70']">
      <UsageSummaryCard v-if="showFooter && !embedded" @click="closeSidebar" />
      <RouterLink
        to="/theme"
        @click="closeSidebar"
        class="flex items-center justify-between px-3 py-2 rounded-lg text-[12px] font-medium text-charcoal bg-white border border-silver hover:border-smoke transition shadow-xs"
      >
        <span>Theme & Components</span>
        <span aria-hidden="true" class="text-stone-gray">→</span>
      </RouterLink>
    </div>
  </aside>
</template>
