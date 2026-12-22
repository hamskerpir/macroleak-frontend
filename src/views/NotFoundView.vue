<script setup lang="ts">
import { RouterLink } from 'vue-router'
</script>

<template>
  <main class="max-w-xl mx-auto px-6 py-20 flex flex-col gap-3">
    <span class="font-mono text-[11px] uppercase tracking-[0.06em] text-stone-gray">404</span>
    <h1 class="m-0 text-[20px] font-semibold tracking-tight text-black">Page not found</h1>
    <p class="m-0 text-[13px] text-graphite leading-relaxed">
      The requested route does not exist. Return to the Workbench to inspect playbooks and series.
    </p>
    <div class="pt-2">
      <RouterLink
        to="/"
        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] border border-border-gray bg-white hover:border-smoke text-[12.5px] font-medium text-black transition"
      >
        ← Back to Workbench
      </RouterLink>
    </div>
  </main>
</template>
