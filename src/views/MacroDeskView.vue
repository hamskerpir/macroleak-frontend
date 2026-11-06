<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, nextTick, watch } from 'vue'
import * as echarts from 'echarts'
import AppSidebar from '@/components/AppSidebar.vue'
import PromptBox from '@/components/PromptBox.vue'
import QueryArgsTable from '@/components/QueryArgsTable.vue'
import ReportHeader from '@/components/ReportHeader.vue'

interface QueryArg {
  key: string
  value: string
  help: string
}

interface Report {
  id: string
  date: string
  kicker: string
  title: string
  dek: string
  dataset: string
  source: string
  unit: string
  years: string[]
  values: number[]
  chartATitle: string
  chartBTitle: string
  args: QueryArg[]
  about: string[]
  analysis: string[]
}

const H: Record<string, string> = {
  source: 'Data provider the request is routed to.',
  series_id: 'Unique identifier of the time series within the provider.',
  geo: 'Geographic area code (country or currency union).',
  frequency: 'Sampling interval of observations: A annual, Q quarterly, M monthly.',
  units:
    'Transformation applied: lin = level, pc1 = % change from a year ago, pch = % change from previous period.',
  aggregation:
    'How higher-frequency values are combined into the chosen frequency (avg, eop, sum).',
  start: 'First observation date included in the query.',
  end: 'Last observation date included in the query.',
  seasonal_adj: 'Whether seasonal patterns have been removed from the series (SA) or not (NSA).',
}

const makeArgs = (o: Record<string, string>): QueryArg[] =>
  Object.entries(o).map(([key, value]) => ({ key, value, help: H[key] || '' }))

const years = [
  '2014',
  '2015',
  '2016',
  '2017',
  '2018',
  '2019',
  '2020',
  '2021',
  '2022',
  '2023',
  '2024',
  '2025',
]

const baseReports: Record<'cpi' | 'gdp' | 'unemp', Report> = {
  cpi: {
    id: 'cpi',
    date: 'Today',
    kicker: 'Prices · United States',
    title: 'US consumer price inflation, 2014–2025',
    dek: 'Annual inflation stayed below 2.5% for most of the decade before peaking at 8.0% in 2022.',
    dataset: 'Consumer Price Index for All Urban Consumers',
    source: 'U.S. Bureau of Labor Statistics via FRED',
    unit: '%',
    years,
    values: [1.6, 0.1, 1.3, 2.1, 2.4, 1.8, 1.2, 4.7, 8.0, 4.1, 2.9, 2.7],
    chartATitle: 'CPI inflation, % change from a year earlier',
    chartBTitle: 'Change in the inflation rate, percentage points',
    args: makeArgs({
      source: 'FRED',
      series_id: 'CPIAUCSL',
      geo: 'US',
      frequency: 'A',
      units: 'pc1',
      aggregation: 'avg',
      seasonal_adj: 'SA',
      start: '2014-01-01',
      end: '2025-12-31',
    }),
    about: [
      'The Consumer Price Index measures the average change over time in prices paid by urban consumers for a market basket of goods and services. It covers roughly 93% of the US population.',
      'Values shown are annual averages of the monthly index, expressed as the percentage change from the previous year.',
    ],
    analysis: [
      'Inflation averaged 1.6% between 2014 and 2020, close to or below the Federal Reserve’s 2% target. Energy price declines pulled the 2015 rate to 0.1%.',
      'Rates rose sharply in 2021 and 2022 as demand recovered and supply constraints persisted. The rate has eased each year since, reaching an estimated 2.7% in 2025.',
    ],
  },
  gdp: {
    id: 'gdp',
    date: 'Yesterday',
    kicker: 'Output · Euro area',
    title: 'Euro area real GDP growth, 2014–2025',
    dek: 'Growth recovered quickly after the 2020 contraction, then slowed to below 1% in 2023 and 2024.',
    dataset: 'GDP and main components, chain-linked volumes',
    source: 'Eurostat',
    unit: '%',
    years,
    values: [1.4, 2.0, 1.9, 2.6, 1.8, 1.6, -6.1, 5.9, 3.5, 0.4, 0.9, 1.3],
    chartATitle: 'Real GDP, % change from previous year',
    chartBTitle: 'Change in growth rate, percentage points',
    args: makeArgs({
      source: 'Eurostat',
      series_id: 'nama_10_gdp',
      geo: 'EA20',
      frequency: 'A',
      units: 'pch',
      seasonal_adj: 'NSA',
      start: '2014',
      end: '2025',
    }),
    about: [
      'Real gross domestic product measures the value of final goods and services produced in the euro area, adjusted for price changes using chain-linked volumes.',
      'The EA20 aggregate includes all 20 member states using the euro as of 2023, applied to the full period.',
    ],
    analysis: [
      'Output grew between 1.4% and 2.6% per year from 2014 to 2019. The 2020 contraction of 6.1% was followed by a 5.9% rebound in 2021.',
      'Growth slowed to 0.4% in 2023 amid higher energy prices and tighter monetary policy, with a modest recovery since.',
    ],
  },
  unemp: {
    id: 'unemp',
    date: 'Nov 2',
    kicker: 'Labour · United States',
    title: 'US unemployment rate, 2014–2025',
    dek: 'Unemployment fell steadily to 3.7% by 2019, spiked in 2020 and returned to pre-pandemic lows by 2022.',
    dataset: 'Civilian Unemployment Rate',
    source: 'U.S. Bureau of Labor Statistics via FRED',
    unit: '%',
    years,
    values: [6.2, 5.3, 4.9, 4.4, 3.9, 3.7, 8.1, 5.3, 3.6, 3.6, 4.0, 4.2],
    chartATitle: 'Unemployment rate, % of labour force',
    chartBTitle: 'Annual change, percentage points',
    args: makeArgs({
      source: 'FRED',
      series_id: 'UNRATE',
      geo: 'US',
      frequency: 'A',
      units: 'lin',
      aggregation: 'avg',
      seasonal_adj: 'SA',
      start: '2014-01-01',
      end: '2025-12-31',
    }),
    about: [
      'The unemployment rate is the number of unemployed people as a share of the labour force, based on the monthly Current Population Survey.',
      'Annual figures are averages of seasonally adjusted monthly rates.',
    ],
    analysis: [
      'The rate declined every year from 2014 to 2019. The 2020 average of 8.1% reflects a peak of 14.8% in April of that year.',
      'The labour market tightened rapidly after 2021. A gradual rise since 2023 has brought the rate to an estimated 4.2%.',
    ],
  },
}

const extraReports = ref<Report[]>([])
const activeId = ref<string | null>('cpi')
const draft = ref('')
const loading = ref(false)

const allReports = computed<Report[]>(() => [
  ...extraReports.value,
  baseReports.cpi,
  baseReports.gdp,
  baseReports.unemp,
])

const currentReport = computed<Report | null>(() => {
  if (!activeId.value) return null
  return allReports.value.find((r: Report) => r.id === activeId.value) ?? null
})

const suggestions = ['US inflation since 2014', 'Euro area GDP growth', 'US unemployment rate']

const chartARef = ref<HTMLDivElement | null>(null)
const chartBRef = ref<HTMLDivElement | null>(null)
let chartAInstance: echarts.ECharts | null = null
let chartBInstance: echarts.ECharts | null = null
let resizeObserver: ResizeObserver | null = null

const selectReport = (id: string) => {
  activeId.value = id
}

const newReport = () => {
  disposeCharts()
  activeId.value = null
}

const submit = () => {
  const q = draft.value.trim()
  if (!q) return
  const l = q.toLowerCase()
  const src: Report = /gdp|growth|output/.test(l)
    ? baseReports.gdp
    : /unemploy|job|labou?r/.test(l)
      ? baseReports.unemp
      : baseReports.cpi

  const id = 'r' + Date.now()
  loading.value = true

  setTimeout(() => {
    const created: Report = {
      ...src,
      id,
      date: 'Just now',
      title: q.charAt(0).toUpperCase() + q.slice(1),
    }
    extraReports.value.unshift(created)
    activeId.value = id
    draft.value = ''
    loading.value = false
  }, 1200)
}

const onKeyDown = (e: KeyboardEvent) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    submit()
  }
}

const disposeCharts = () => {
  if (chartAInstance) {
    chartAInstance.dispose()
    chartAInstance = null
  }
  if (chartBInstance) {
    chartBInstance.dispose()
    chartBInstance = null
  }
}

const drawCharts = () => {
  const r = currentReport.value
  if (!r || !chartARef.value || !chartBRef.value) return

  disposeCharts()

  const font = { fontFamily: 'IBM Plex Sans', color: '#6b6b68', fontSize: 11 }
  const axis = {
    axisLine: { lineStyle: { color: '#d9d9d6' } },
    axisTick: { show: false },
    axisLabel: font,
    splitLine: { lineStyle: { color: '#efefed' } },
  }
  const tip = {
    trigger: 'axis' as const,
    backgroundColor: '#fff',
    borderColor: '#d9d9d6',
    textStyle: { ...font, color: '#1c1c1c', fontSize: 12 },
  }

  chartAInstance = echarts.init(chartARef.value)
  chartAInstance.setOption({
    grid: { left: 44, right: 16, top: 20, bottom: 28 },
    tooltip: tip,
    xAxis: {
      type: 'category',
      data: r.years,
      boundaryGap: false,
      ...axis,
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      ...axis,
      axisLine: { show: false },
      axisLabel: { ...font, formatter: '{value}' + r.unit },
    },
    series: [
      {
        type: 'line',
        data: r.values,
        smooth: false,
        symbol: 'circle',
        symbolSize: 6,
        lineStyle: { color: '#1c1c1c', width: 2 },
        itemStyle: { color: '#1c1c1c' },
        areaStyle: { color: '#f2f2f0' },
      },
    ],
  })

  const changes = r.values.map((v, i) => (i ? +(v - (r.values[i - 1] ?? 0)).toFixed(1) : null))

  chartBInstance = echarts.init(chartBRef.value)
  chartBInstance.setOption({
    grid: { left: 40, right: 16, top: 12, bottom: 28 },
    tooltip: tip,
    xAxis: {
      type: 'category',
      data: r.years,
      ...axis,
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      ...axis,
      axisLine: { show: false },
    },
    series: [
      {
        type: 'bar',
        data: changes.map((v) => ({
          value: v,
          itemStyle: { color: v !== null && v < 0 ? '#bdbdb9' : '#4a4a48' },
        })),
        barWidth: '50%',
      },
    ],
  })
}

watch(
  () => activeId.value,
  async () => {
    await nextTick()
    drawCharts()
  },
)

onMounted(() => {
  nextTick(() => {
    drawCharts()
    resizeObserver = new ResizeObserver(() => {
      chartAInstance?.resize()
      chartBInstance?.resize()
    })
    if (chartARef.value) resizeObserver.observe(chartARef.value)
    if (chartBRef.value) resizeObserver.observe(chartBRef.value)
  })
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  disposeCharts()
})
</script>

<template>
  <div class="flex h-screen w-full overflow-hidden bg-white text-black font-sans">
    <!-- Left Sidebar -->
    <AppSidebar
      :reports="allReports"
      :active-id="activeId"
      @select="selectReport"
      @new-report="newReport"
    />

    <!-- Main Content -->
    <main class="flex-1 min-w-0 flex flex-col overflow-hidden">
      <!-- State 1: Prompt & Search Form -->
      <div
        v-if="!currentReport"
        class="flex-1 flex flex-col items-center justify-center p-10 overflow-y-auto"
      >
        <div class="w-full max-w-[680px] flex flex-col gap-5">
          <h1
            class="m-0 font-serif font-normal text-[40px] leading-[1.15] tracking-tight text-center text-black"
          >
            What would you like to examine?
          </h1>
          <p class="m-0 text-center text-stone-gray text-[14px]">
            Describe an indicator, region and period. A report with charts and analysis will be
            prepared.
          </p>

          <PromptBox
            v-model="draft"
            :suggestions="suggestions"
            :loading="loading"
            placeholder="e.g. US consumer price inflation, annual, 2014 to 2025"
            @submit="submit"
            @keydown="onKeyDown"
          />

          <div v-if="loading" class="text-center text-[13px] text-stone-gray animate-pulse">
            Retrieving data and building charts…
          </div>
        </div>
      </div>

      <!-- State 2: Report View -->
      <div v-else class="flex-1 flex flex-col md:flex-row-reverse min-h-0 overflow-hidden">
        <!-- Report Content -->
        <section
          class="flex-[1.45] min-w-0 overflow-y-auto px-[clamp(20px,3vw,44px)] py-[clamp(20px,3vw,40px)] pb-16"
        >
          <div class="max-w-[820px] flex flex-col gap-7">
            <!-- Header -->
            <ReportHeader
              :kicker="currentReport.kicker"
              :title="currentReport.title"
              :dek="currentReport.dek"
            />

            <!-- Dataset info -->
            <div class="flex flex-col gap-1.5">
              <div class="text-[11px] uppercase tracking-[0.08em] text-stone-gray font-medium">
                Dataset
              </div>
              <div class="font-serif text-[20px] leading-snug text-black">
                {{ currentReport.dataset }}
              </div>
              <div class="text-[12px] text-stone-gray">
                {{ currentReport.source }}
              </div>
            </div>

            <!-- Query arguments -->
            <QueryArgsTable
              :key="currentReport.id"
              :args="currentReport.args"
            />

            <!-- Narrative / Article -->
            <article
              class="flex flex-col gap-4 font-serif text-[17px] leading-[1.7] text-charcoal border-t border-border-gray pt-6"
            >
              <h2 class="m-0 text-[22px] font-normal text-black">About the dataset</h2>
              <p v-for="(p, i) in currentReport.about" :key="i" class="m-0 text-pretty">
                {{ p }}
              </p>

              <h2 class="mt-3 mb-0 text-[22px] font-normal text-black">Analysis</h2>
              <p v-for="(p, i) in currentReport.analysis" :key="i" class="m-0 text-pretty">
                {{ p }}
              </p>
            </article>
          </div>
        </section>

        <!-- Right Side: Figures & Visualizations -->
        <aside
          class="flex-1 min-w-0 bg-white border-l border-border-gray overflow-y-auto px-[clamp(16px,2.5vw,32px)] py-[clamp(20px,3vw,40px)] flex flex-col gap-8"
        >
          <figure class="m-0 flex flex-col gap-2">
            <figcaption class="text-[13px] font-medium text-black">
              {{ currentReport.chartATitle }}
            </figcaption>
            <div
              ref="chartARef"
              class="w-full h-[340px] bg-white border border-light-gray rounded-lg"
            ></div>
            <div class="text-[11px] text-stone-gray">Source: {{ currentReport.source }}</div>
          </figure>

          <figure class="m-0 flex flex-col gap-2">
            <figcaption class="text-[13px] font-medium text-black">
              {{ currentReport.chartBTitle }}
            </figcaption>
            <div
              ref="chartBRef"
              class="w-full h-[260px] bg-white border border-light-gray rounded-lg"
            ></div>
          </figure>
        </aside>
      </div>
    </main>
  </div>
</template>
