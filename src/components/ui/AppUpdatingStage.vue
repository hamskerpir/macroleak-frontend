<script setup lang="ts">
withDefaults(
  defineProps<{
    loading: boolean
    label?: string
  }>(),
  {
    label: 'Updating…',
  },
)
</script>

<template>
  <div class="relative flex flex-col gap-4">
    <div
      v-if="loading"
      role="status"
      aria-live="polite"
      style="background-color: var(--bg-refresh-veil)"
      class="absolute inset-0 z-20 flex items-start justify-center pt-14 backdrop-blur-[1.5px]"
    >
      <div
        class="sticky top-14 inline-flex items-center gap-2.5 px-3.5 py-1.5 bg-elevated border border-strong shadow-md font-mono text-[11px] font-semibold text-ink-primary select-none"
      >
        <span
          aria-hidden="true"
          class="inline-block w-3 h-3 rounded-full border-2 border-accent border-t-transparent animate-spin"
        />
        <span>{{ label }}</span>
      </div>
    </div>

    <div
      :class="[
        'flex flex-col gap-4 transition-[filter,opacity] duration-150',
        loading ? 'blur-[2.5px] opacity-55 pointer-events-none select-none' : '',
      ]"
    >
      <slot />
    </div>
  </div>
</template>
