<script setup lang="ts">
import { RouterLink } from 'vue-router'
</script>

<template>
  <div class="min-h-full bg-white text-black font-sans">
    <main class="max-w-[1120px] mx-auto px-5 py-6 flex flex-col gap-3">
      <div class="pb-3 border-b border-border-gray">
        <h1 class="m-0 font-sans text-[18px] font-semibold tracking-tight leading-snug text-black">
          Page not found
        </h1>
      </div>
      <p class="m-0 text-[13px] text-graphite leading-relaxed">
        No view matches this address. Return to the
        <RouterLink to="/" class="text-chart-cobalt hover:underline">Workbench</RouterLink>.
      </p>
    </main>
  </div>
</template>
