<script setup lang="ts">
import { ref } from 'vue'
import ThemeHeader from '@/components/ThemeHeader.vue'
import ColorPalette from '@/components/ColorPalette.vue'
import TypographySection from '@/components/TypographySection.vue'
import AppButton from '@/components/AppButton.vue'
import AppBadge from '@/components/AppBadge.vue'
import PromptBox from '@/components/PromptBox.vue'
import QueryArgsTable from '@/components/QueryArgsTable.vue'
import AppSidebar from '@/components/AppSidebar.vue'
import ReportHeader from '@/components/ReportHeader.vue'

const demoDraft = ref('US core PCE price index, quarterly 2018-2025')

const demoArgs = [
  { key: 'source', value: 'FRED', help: 'Data provider the request is routed to.' },
  {
    key: 'series_id',
    value: 'CPIAUCSL',
    help: 'Unique identifier of the time series within the provider.',
  },
  { key: 'geo', value: 'US', help: 'Geographic area code (country or currency union).' },
  { key: 'frequency', value: 'A', help: 'Sampling interval: A annual, Q quarterly, M monthly.' },
  { key: 'units', value: 'pc1', help: 'Transformation: pc1 = % change from year ago.' },
]

const demoReports = [
  { id: 'cpi', title: 'US consumer price inflation, 2014–2025', date: 'Today · Active State' },
  { id: 'gdp', title: 'Euro area real GDP growth, 2014–2025', date: 'Yesterday · Default Inactive' },
]
const demoActiveId = ref('cpi')
</script>

<template>
  <div class="min-h-screen bg-white text-black font-sans selection:bg-sand">
    <!-- Top Navigation Bar -->
    <ThemeHeader />

    <main class="max-w-6xl mx-auto px-6 py-10 flex flex-col gap-14">
      <!-- Intro Section -->
      <section class="flex flex-col gap-3">
        <div class="text-[11px] uppercase tracking-[0.08em] text-stone-gray font-medium">
          Design Tokens
        </div>
        <h1 class="m-0 font-serif text-[38px] leading-tight font-normal text-black">
          Color Palette & Component Library
        </h1>
        <p class="m-0 text-[15px] leading-relaxed text-graphite max-w-3xl">
          Derived from the editorial macroeconomics design canvas. All color tokens are named
          directly without functional abstraction (e.g.
          <code
            class="font-mono text-[13px] bg-sand px-1.5 py-0.5 rounded border border-border-gray"
            >--sand</code
          >,
          <code
            class="font-mono text-[13px] bg-sand px-1.5 py-0.5 rounded border border-border-gray"
            >--black</code
          >,
          <code
            class="font-mono text-[13px] bg-sand px-1.5 py-0.5 rounded border border-border-gray"
            >--graphite</code
          >), usable via Tailwind utility classes and CSS variables.
        </p>
      </section>

      <!-- 1. Color Palette Section -->
      <ColorPalette />

      <!-- 2. Typography Section -->
      <TypographySection />

      <!-- 3. Component Library Showcase -->
      <section class="flex flex-col gap-8">
        <div class="border-b border-border-gray pb-3">
          <h2 class="m-0 font-serif text-[24px] font-normal text-black">Components</h2>
        </div>

        <!-- Buttons & Controls -->
        <div class="flex flex-col gap-4">
          <div class="text-[12px] uppercase tracking-[0.08em] text-stone-gray font-semibold">
            1. Buttons & Controls (&lt;AppButton /&gt;)
          </div>
          <div
            class="p-6 border border-border-gray rounded-xl bg-white flex flex-wrap items-center gap-4"
          >
            <AppButton variant="primary">Primary Button</AppButton>
            <AppButton variant="outline">+ New Report Button</AppButton>
            <AppButton variant="compact">Toggle Details</AppButton>
            <AppButton variant="primary" :disabled="true">Disabled Action</AppButton>
          </div>
        </div>

        <!-- Suggestion Chips & Badges -->
        <div class="flex flex-col gap-4">
          <div class="text-[12px] uppercase tracking-[0.08em] text-stone-gray font-semibold">
            2. Chips, Tags & Badges (&lt;AppBadge /&gt;)
          </div>
          <div
            class="p-6 border border-border-gray rounded-xl bg-white flex flex-wrap items-center gap-4"
          >
            <AppBadge variant="suggestion">US inflation since 2014</AppBadge>
            <AppBadge variant="suggestion">Euro area GDP growth</AppBadge>
            <AppBadge variant="selected">Selected Tag</AppBadge>
            <AppBadge variant="kicker">Prices · United States</AppBadge>
            <AppBadge variant="subtle">Output · Euro Area</AppBadge>
          </div>
        </div>

        <!-- Prompt Card Component -->
        <div class="flex flex-col gap-4">
          <div class="text-[12px] uppercase tracking-[0.08em] text-stone-gray font-semibold">
            3. Prompt & Search Input Box (&lt;PromptBox /&gt;)
          </div>
          <div class="p-6 border border-border-gray rounded-xl bg-sand/30 flex justify-center">
            <div class="w-full max-w-[640px]">
              <PromptBox
                v-model="demoDraft"
                :rows="2"
                :suggestions="['Annual series', 'Seasonally adjusted']"
              />
            </div>
          </div>
        </div>

        <!-- Query Arguments Table & Cards -->
        <div class="flex flex-col gap-4">
          <div class="text-[12px] uppercase tracking-[0.08em] text-stone-gray font-semibold">
            4. Data Query Parameter Cells (&lt;QueryArgsTable /&gt;)
          </div>
          <QueryArgsTable :args="demoArgs" :initial-show-help="true" />
        </div>

        <!-- Sidebar Navigation Items -->
        <div class="flex flex-col gap-4">
          <div class="text-[12px] uppercase tracking-[0.08em] text-stone-gray font-semibold">
            5. Sidebar Navigation Component (&lt;AppSidebar /&gt;)
          </div>
          <div class="p-6 border border-border-gray rounded-xl bg-sand/30 flex justify-center">
            <div
              class="w-full max-w-sm rounded-lg overflow-hidden border border-border-gray shadow-xs"
            >
              <AppSidebar
                :reports="demoReports"
                :active-id="demoActiveId"
                :show-footer="false"
                :embedded="true"
                @select="(id) => (demoActiveId = id)"
                class="!w-full !border-r-0"
              />
            </div>
          </div>
        </div>

        <!-- Editorial Article & Visualizations Card -->
        <div class="flex flex-col gap-4">
          <div class="text-[12px] uppercase tracking-[0.08em] text-stone-gray font-semibold">
            6. Editorial Article & Figure Layout (&lt;ReportHeader /&gt;)
          </div>
          <div
            class="p-8 border border-border-gray rounded-xl bg-white grid grid-cols-1 md:grid-cols-2 gap-8"
          >
            <!-- Article Preview -->
            <div class="flex flex-col gap-4 font-serif text-charcoal">
              <ReportHeader
                kicker="Prices · United States"
                title="US consumer price inflation, 2014–2025"
                dek="Annual inflation stayed below 2.5% for most of the decade before peaking in 2022."
              />

              <h4 class="m-0 text-[18px] font-normal text-black">About the dataset</h4>
              <p class="m-0 text-[15px] leading-relaxed">
                The Consumer Price Index measures the average change over time in prices paid by
                urban consumers for a representative market basket of goods and services.
              </p>
            </div>

            <!-- Figure Preview -->
            <div class="flex flex-col gap-4">
              <figure class="m-0 flex flex-col gap-2">
                <figcaption class="text-[13px] font-medium text-black">
                  CPI inflation, % change from a year earlier
                </figcaption>
                <div
                  class="w-full h-44 bg-sand/30 border border-light-gray rounded-lg flex items-center justify-center p-4"
                >
                  <div
                    class="w-full h-full border border-dashed border-silver rounded flex items-center justify-center text-[12px] text-stone-gray font-mono"
                  >
                    [ Interactive ECharts Area Graphic ]
                  </div>
                </div>
                <div class="text-[11px] text-stone-gray">
                  Source: U.S. Bureau of Labor Statistics via FRED
                </div>
              </figure>
            </div>
          </div>
        </div>
      </section>
    </main>
  </div>
</template>
