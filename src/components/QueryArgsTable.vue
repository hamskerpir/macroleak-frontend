<script setup lang="ts">
import { computed, ref } from 'vue'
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

const hasHelp = computed(() =>
  props.args.some((arg) => typeof arg.help === 'string' && arg.help.trim().length > 0),
)
</script>

<template>
  <div v-if="args.length > 0" class="flex flex-col gap-2 select-text">
    <div v-if="title || hasHelp" class="flex flex-wrap justify-between items-center gap-2">
      <div
        v-if="title"
        class="text-[11px] uppercase tracking-[0.08em] text-stone-gray font-medium"
      >
        {{ title }}
      </div>
      <AppButton
        v-if="hasHelp"
        variant="compact"
        class="!px-2 !py-0.5 !text-[11px]"
        @click="showHelp = !showHelp"
      >
        {{ showHelp ? 'Hide explanations' : 'Explain args' }}
      </AppButton>
    </div>

    <!-- Compact horizontal inline key=value strip -->
    <div
      class="w-full overflow-x-auto rounded-lg border border-border-gray bg-warm-white px-2.5 py-2 select-text"
      style="user-select: text"
    >
      <div class="flex flex-nowrap items-center gap-1.5 min-w-max">
        <span
          v-for="(a, idx) in args"
          :key="`${a.key}-${a.value}-${idx}`"
          :title="a.help ? `${a.key}=${a.value} — ${a.help}` : `${a.key}=${a.value}`"
          class="inline-flex items-baseline gap-0.5 px-2 py-1 rounded-md border border-border-gray bg-white font-mono text-[11.5px] leading-none whitespace-nowrap select-text"
        >
          <span class="text-stone-gray">{{ a.key }}</span
          ><span class="text-smoke">=</span
          ><span class="text-black font-medium">{{ a.value }}</span>
        </span>
      </div>
    </div>

    <!-- Optional expanded explanations -->
    <div
      v-if="showHelp && hasHelp"
      class="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-x-5 gap-y-2.5 p-3 bg-warm-white border border-border-gray rounded-lg select-text"
      style="user-select: text"
    >
      <div
        v-for="(a, idx) in args.filter((item) => item.help && item.help.trim().length > 0)"
        :key="`${a.key}-help-${idx}`"
        class="flex flex-col gap-0.5"
      >
        <span class="font-mono text-[11.5px] font-semibold text-black">{{ a.key }}</span>
        <span class="text-[12.5px] leading-snug text-graphite">{{ a.help }}</span>
      </div>
    </div>
  </div>
</template>
