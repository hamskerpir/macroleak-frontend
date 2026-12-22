<script setup lang="ts">
import { ref } from 'vue'

interface ColorToken {
  name: string
  hex: string
  tw: string
  description?: string
  isDark?: boolean
}

const copiedHex = ref<string | null>(null)

const copyToClipboard = (hex: string) => {
  navigator.clipboard?.writeText(hex)
  copiedHex.value = hex
  setTimeout(() => {
    copiedHex.value = null
  }, 1500)
}

const namedColors: ColorToken[] = [
  { name: '--white', hex: '#ffffff', tw: 'bg-white', description: 'Base canvas & card background' },
  {
    name: '--off-white',
    hex: '#fafafa',
    tw: 'bg-off-white',
    description: 'Hover background state',
  },
  {
    name: '--warm-white',
    hex: '#fafaf9',
    tw: 'bg-warm-white',
    description: 'Query help grid background',
  },
  { name: '--sand', hex: '#f5f5f4', tw: 'bg-sand', description: 'Sidebar & pill background' },
  { name: '--soft-gray', hex: '#f2f2f0', tw: 'bg-soft-gray', description: 'Chart area fill tone' },
  {
    name: '--light-gray',
    hex: '#efefed',
    tw: 'bg-light-gray',
    description: 'Chart border & cell divider',
  },
  {
    name: '--pebble',
    hex: '#e9e9e6',
    tw: 'bg-pebble',
    description: 'Active sidebar report indicator',
  },
  {
    name: '--border-gray',
    hex: '#e4e4e2',
    tw: 'bg-border-gray',
    description: 'Primary dividers & sidebar border',
  },
  {
    name: '--silver',
    hex: '#d9d9d6',
    tw: 'bg-silver',
    description: 'Button border & input stroke',
  },
  {
    name: '--smoke',
    hex: '#bdbdb9',
    tw: 'bg-smoke',
    description: 'Negative chart bar & hover border',
  },
  {
    name: '--stone-gray',
    hex: '#6b6b68',
    tw: 'bg-stone-gray',
    description: 'Muted text, kickers & timestamps',
    isDark: true,
  },
  {
    name: '--medium-gray',
    hex: '#555555',
    tw: 'bg-medium-gray',
    description: 'Link hover text color',
    isDark: true,
  },
  {
    name: '--graphite',
    hex: '#4a4a48',
    tw: 'bg-graphite',
    description: 'Subtitles, dek & positive chart bar',
    isDark: true,
  },
  {
    name: '--dark-charcoal',
    hex: '#3a3a38',
    tw: 'bg-dark-charcoal',
    description: 'Suggestion chip text',
    isDark: true,
  },
  {
    name: '--charcoal',
    hex: '#2a2a28',
    tw: 'bg-charcoal',
    description: 'Editorial prose & article body',
    isDark: true,
  },
  {
    name: '--black',
    hex: '#1c1c1c',
    tw: 'bg-black',
    description: 'Primary text, headings & buttons',
    isDark: true,
  },
]

const stoneScale: ColorToken[] = [
  { name: '--stone-50', hex: '#fafaf9', tw: 'bg-stone-50' },
  { name: '--stone-100', hex: '#f5f5f4', tw: 'bg-stone-100' },
  { name: '--stone-150', hex: '#f2f2f0', tw: 'bg-stone-150' },
  { name: '--stone-200', hex: '#efefed', tw: 'bg-stone-200' },
  { name: '--stone-250', hex: '#e9e9e6', tw: 'bg-stone-250' },
  { name: '--stone-300', hex: '#e4e4e2', tw: 'bg-stone-300' },
  { name: '--stone-400', hex: '#d9d9d6', tw: 'bg-stone-400' },
  { name: '--stone-500', hex: '#bdbdb9', tw: 'bg-stone-500' },
  { name: '--stone-600', hex: '#6b6b68', tw: 'bg-stone-600', isDark: true },
  { name: '--stone-700', hex: '#4a4a48', tw: 'bg-stone-700', isDark: true },
  { name: '--stone-800', hex: '#3a3a38', tw: 'bg-stone-800', isDark: true },
  { name: '--stone-900', hex: '#2a2a28', tw: 'bg-stone-900', isDark: true },
  { name: '--stone-950', hex: '#1c1c1c', tw: 'bg-stone-950', isDark: true },
]

const chartPaletteTokens: ColorToken[] = [
  { name: '--chart-cobalt', hex: '#1f5aa6', tw: 'bg-chart-cobalt', description: 'Series 1 · Primary & positive bars', isDark: true },
  { name: '--chart-vermilion', hex: '#c84b31', tw: 'bg-chart-vermilion', description: 'Series 2 · Contrast & negative bars', isDark: true },
  { name: '--chart-emerald', hex: '#1f8a70', tw: 'bg-chart-emerald', description: 'Series 3 · Viridian & IQR bands', isDark: true },
  { name: '--chart-amber', hex: '#d9822b', tw: 'bg-chart-amber', description: 'Series 4 · Ochre & volatility', isDark: true },
  { name: '--chart-plum', hex: '#6d4c94', tw: 'bg-chart-plum', description: 'Series 5 · Royal plum & Z-score', isDark: true },
  { name: '--chart-cerulean', hex: '#2b8cbe', tw: 'bg-chart-cerulean', description: 'Series 6 · Cerulean cyan', isDark: true },
  { name: '--chart-berry', hex: '#b03a5b', tw: 'bg-chart-berry', description: 'Series 7 · Burgundy berry', isDark: true },
  { name: '--chart-olive', hex: '#5a7d32', tw: 'bg-chart-olive', description: 'Series 8 · Leaf green', isDark: true },
]
</script>

<template>
  <section class="flex flex-col gap-6">
    <div class="flex items-baseline justify-between border-b border-border-gray pb-3">
      <h2 class="m-0 font-serif text-[24px] font-normal text-black">Colors by Name</h2>
      <span class="text-[12px] text-stone-gray">Click any swatch to copy HEX</span>
    </div>

    <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
      <div
        v-for="color in namedColors"
        :key="color.name"
        @click="copyToClipboard(color.hex)"
        class="group p-3 rounded-xl border border-border-gray hover:border-smoke bg-white transition cursor-pointer shadow-xs hover:shadow-sm flex flex-col gap-2.5"
      >
        <div
          :class="[
            'w-full h-20 rounded-lg border border-border-gray flex items-end justify-between p-2.5 transition group-hover:scale-[1.01]',
            color.tw,
          ]"
        >
          <span
            :class="[
              'text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded',
              color.isDark ? 'text-white/80 bg-black/30' : 'text-black/80 bg-white/70',
            ]"
          >
            {{ color.hex }}
          </span>
          <span
            v-if="copiedHex === color.hex"
            class="text-[10px] font-medium bg-black text-white px-1.5 py-0.5 rounded animate-fade-in"
          >
            Copied!
          </span>
        </div>

        <div class="flex flex-col gap-0.5">
          <div class="font-mono text-[13px] font-semibold text-black">{{ color.name }}</div>
          <div class="font-mono text-[11px] text-stone-gray">{{ color.tw }}</div>
          <div v-if="color.description" class="text-[11px] text-graphite line-clamp-1 mt-0.5">
            {{ color.description }}
          </div>
        </div>
      </div>
    </div>

    <!-- Stone Scale -->
    <div class="mt-4 flex flex-col gap-3">
      <h3 class="m-0 text-[14px] font-semibold text-black">Monochrome Stone Scale</h3>
      <div class="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 lg:grid-cols-13 gap-2">
        <div
          v-for="s in stoneScale"
          :key="s.name"
          @click="copyToClipboard(s.hex)"
          class="flex flex-col gap-1.5 cursor-pointer group"
        >
          <div
            :class="[
              'w-full h-14 rounded-lg border border-border-gray transition group-hover:scale-105',
              s.tw,
            ]"
          ></div>
          <div class="flex flex-col">
            <span class="font-mono text-[10px] font-medium text-black">{{
              s.name.replace('--color-', '')
            }}</span>
            <span class="font-mono text-[9px] text-stone-gray">{{ s.hex }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- Data Visualization Palette -->
    <div class="mt-4 flex flex-col gap-3">
      <h3 class="m-0 text-[14px] font-semibold text-black">Editorial Data Visualization Palette</h3>
      <div class="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-8 gap-2.5">
        <div
          v-for="c in chartPaletteTokens"
          :key="c.name"
          @click="copyToClipboard(c.hex)"
          class="flex flex-col gap-1.5 cursor-pointer group"
        >
          <div
            :class="[
              'w-full h-14 rounded-lg border border-border-gray transition group-hover:scale-105',
              c.tw,
            ]"
          ></div>
          <div class="flex flex-col">
            <span class="font-mono text-[10px] font-medium text-black">{{ c.name }}</span>
            <span class="font-mono text-[9px] text-stone-gray">{{ c.hex }}</span>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
