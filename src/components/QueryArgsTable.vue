<script setup lang="ts">
import { ref } from 'vue'
import AppButton from '@/components/AppButton.vue'

interface QueryArgItem {
  key: string
  value: string
  help?: string
}

const props = withDefaults(
  defineProps<{
    args: QueryArgItem[]
    title?: string
    initialShowHelp?: boolean
  }>(),
  {
    title: 'Query arguments',
    initialShowHelp: false,
  },
)

const showHelp = ref(props.initialShowHelp)
</script>

<template>
  <div class="flex flex-col gap-2.5">
    <div class="flex justify-between items-center gap-3">
      <div class="text-[11px] uppercase tracking-[0.08em] text-stone-gray font-medium">
        {{ title }}
      </div>
      <AppButton
        variant="compact"
        @click="showHelp = !showHelp"
      >
        {{ showHelp ? 'Hide argument explanations' : 'What do these arguments mean?' }}
      </AppButton>
    </div>

    <!-- Compact scroll table -->
    <div class="border border-border-gray rounded-lg bg-white overflow-x-auto">
      <div class="flex min-w-max">
        <div
          v-for="a in args"
          :key="a.key"
          class="flex-1 shrink-0 flex flex-col border-l first:border-l-0 border-light-gray font-mono text-[12px]"
        >
          <span
            class="px-3 py-2 bg-sand border-b border-light-gray text-stone-gray whitespace-nowrap"
          >
            {{ a.key }}
          </span>
          <span class="px-3 py-2 text-black whitespace-nowrap font-medium">
            {{ a.value }}
          </span>
        </div>
      </div>
    </div>

    <!-- Expanded explanations -->
    <div
      v-if="showHelp"
      class="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-x-6 gap-y-3.5 p-4 bg-warm-white border border-border-gray rounded-lg"
    >
      <div v-for="a in args" :key="a.key" class="flex flex-col gap-1">
        <span class="font-mono text-[12px] font-semibold text-black">{{ a.key }}</span>
        <span class="text-[13px] leading-relaxed text-graphite">{{ a.help }}</span>
      </div>
    </div>
  </div>
</template>
