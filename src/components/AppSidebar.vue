<script setup lang="ts">
import { RouterLink } from 'vue-router'
import AppButton from '@/components/AppButton.vue'

interface SidebarReport {
  id: string
  title: string
  date: string
}

withDefaults(
  defineProps<{
    reports: SidebarReport[]
    activeId?: string | null
    title?: string
    showFooter?: boolean
  }>(),
  {
    activeId: null,
    title: 'The Macro Desk',
    showFooter: true,
  },
)

const emit = defineEmits<{
  (e: 'select', id: string): void
  (e: 'new-report'): void
}>()
</script>

<template>
  <aside
    class="w-[clamp(200px,18vw,264px)] shrink-0 bg-sand border-r border-border-gray flex flex-col justify-between"
  >
    <div class="flex flex-col min-h-0">
      <div class="px-5 pt-[22px] pb-4 font-serif text-[20px] font-bold tracking-tight">
        {{ title }}
      </div>

      <div class="px-3.5 pb-3.5">
        <AppButton
          variant="outline"
          @click="emit('new-report')"
          class="w-full !justify-start !text-left"
        >
          + New report
        </AppButton>
      </div>

      <div class="px-5 py-2 text-[11px] uppercase tracking-[0.08em] text-stone-gray font-medium">
        Reports
      </div>

      <div class="flex-1 overflow-y-auto px-2 pb-4 flex flex-col gap-0.5">
        <div
          v-for="r in reports"
          :key="r.id"
          @click="emit('select', r.id)"
          :class="[
            'px-3 py-2.5 rounded-lg cursor-pointer transition select-none',
            r.id === activeId ? 'bg-pebble' : 'hover:bg-pebble/60',
          ]"
        >
          <div class="text-[13px] leading-[1.35] text-black">
            {{ r.title }}
          </div>
          <div class="text-[11px] text-stone-gray mt-1">
            {{ r.date }}
          </div>
        </div>
      </div>
    </div>

    <!-- Bottom link to Theme Guide -->
    <div v-if="showFooter" class="p-3 border-t border-border-gray/70">
      <RouterLink
        to="/theme"
        class="flex items-center justify-between px-3 py-2 rounded-lg text-[12px] font-medium text-charcoal bg-white border border-silver hover:border-smoke transition shadow-xs"
      >
        <span>Theme & Components</span>
        <span class="text-stone-gray">→</span>
      </RouterLink>
    </div>
  </aside>
</template>
