<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { RouterLink } from 'vue-router'
import UsageMeter from '@/components/UsageMeter.vue'
import { useUsage, formatCompact, formatDay, usageRatio } from '@/composables/useUsage'

const { data, loading, error, refresh } = useUsage()

const budget = computed(() => data.value?.budget ?? null)
const ratio = computed(() =>
  budget.value ? usageRatio(budget.value.used_tokens, budget.value.limit_tokens) : null,
)

onMounted(() => {
  void refresh()
})
</script>

<template>
  <RouterLink
    to="/usage"
    class="block px-3 py-2.5 rounded-lg bg-white border border-silver hover:border-smoke transition shadow-xs text-charcoal no-underline"
  >
    <div
      class="flex items-center justify-between text-[11px] uppercase tracking-[0.08em] text-stone-gray font-medium"
    >
      <span>Token usage</span>
      <span aria-hidden="true">→</span>
    </div>

    <template v-if="budget">
      <div class="mt-1.5 flex items-baseline justify-between gap-2 text-[12px] tabular-nums">
        <span class="font-medium text-black">
          {{ formatCompact(budget.used_tokens) }}
          <span class="font-normal text-stone-gray">
            {{ budget.limit_tokens !== null ? `/ ${formatCompact(budget.limit_tokens)}` : 'used' }}
          </span>
        </span>
        <span v-if="ratio !== null" class="text-stone-gray">{{ Math.round(ratio * 100) }}%</span>
      </div>

      <UsageMeter
        v-if="budget.limit_tokens !== null"
        class="mt-2"
        :used="budget.used_tokens"
        :limit="budget.limit_tokens"
        :label="budget.label"
      />

      <div class="mt-1.5 text-[11px] text-stone-gray tabular-nums">
        <template v-if="budget.remaining_tokens !== null">
          {{ formatCompact(budget.remaining_tokens) }} left
        </template>
        <template v-else>No limit set</template>
        <template v-if="budget.resets_at"> · resets {{ formatDay(budget.resets_at) }}</template>
      </div>
    </template>

    <div v-else-if="loading" class="mt-1.5 text-[12px] text-stone-gray">Loading…</div>
    <div v-else-if="error" class="mt-1.5 text-[12px] text-stone-gray">Usage unavailable</div>
  </RouterLink>
</template>
