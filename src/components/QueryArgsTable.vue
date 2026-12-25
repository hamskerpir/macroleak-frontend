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
        class="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted font-semibold"
      >
        {{ title }}
      </div>
      <AppButton
        v-if="hasHelp"
        variant="compact"
        :active="showHelp"
        class="!px-2 !py-0.5 !text-[10.5px]"
        @click="showHelp = !showHelp"
      >
        {{ showHelp ? 'Hide explanations' : 'Explain args' }}
      </AppButton>
    </div>

    <!-- Compact horizontal inline key=value strip -->
    <div
      class="w-full overflow-x-auto border border-hairline bg-subtle px-2.5 py-2 select-text"
      style="user-select: text"
    >
      <div class="flex flex-nowrap items-center gap-1.5 min-w-max">
        <span
          v-for="(a, idx) in args"
          :key="`${a.key}-${a.value}-${idx}`"
          :title="a.help ? `${a.key}=${a.value} — ${a.help}` : `${a.key}=${a.value}`"
          class="inline-flex items-baseline gap-0.5 px-2 py-1 border border-hairline bg-elevated font-mono text-[11px] leading-none whitespace-nowrap select-text"
        >
          <span class="text-ink-muted">{{ a.key }}</span
          ><span class="text-accent-text">=</span
          ><span class="text-ink-primary font-medium">{{ a.value }}</span>
        </span>
      </div>
    </div>

    <!-- Optional expanded explanations -->
    <div
      v-if="showHelp && hasHelp"
      class="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-x-5 gap-y-2.5 p-3 bg-subtle border border-hairline select-text"
      style="user-select: text"
    >
      <div
        v-for="(a, idx) in args.filter((item) => item.help && item.help.trim().length > 0)"
        :key="`${a.key}-help-${idx}`"
        class="flex flex-col gap-0.5"
      >
        <span class="font-mono text-[11px] font-semibold text-accent-text">{{ a.key }}</span>
        <span class="text-[12px] leading-snug text-ink-secondary">{{ a.help }}</span>
      </div>
    </div>
  </div>
</template>
