<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from '@/charts/echarts/echarts'
import AppBadge from '@/components/AppBadge.vue'
import AppButton from '@/components/AppButton.vue'
import AppCard from '@/components/ui/AppCard.vue'
import AppLayerToggleRow from '@/components/ui/AppLayerToggleRow.vue'
import AppOptionGroup from '@/components/ui/AppOptionGroup.vue'
import AppPinButton from '@/components/ui/AppPinButton.vue'
import AppSelect, {
  type AppSelectGroup,
  type AppSelectOption,
} from '@/components/ui/AppSelect.vue'
import {
  SOVEREIGN_COUNTRY_GROUPS,
  isSovereignCountryCode,
  type PlaybookHorizonCode,
  type PlaybookLanguage,
  type SovereignCountryCode,
} from '@/api/playbooks'
import { fetchReferenceCatalog, type ReferenceConceptInfo } from '@/api/reference'
import type { ChartPayload } from '@/api/reports'
import {
  WORKBENCH_FORMULA_PRESETS,
  evaluateWorkbenchFormula,
  type WorkbenchChartType,
  type WorkbenchEvaluateResponse,
  type WorkbenchVariableSpec,
} from '@/api/workbench'
import {
  buildChartOption,
  isPrimarySeries,
  prepareChartForView,
} from '@/charts/echarts/buildOption'
import { useDossier } from '@/composables/useDossier'
import { useTheme } from '@/composables/useTheme'
import {
  classifyStationarityShort,
  formatDiagAdf,
  formatDiagKpss,
  formatPValue,
  resolveDiagAdfHeatmapClass,
  resolveDiagKpssHeatmapClass,
  resolvePValueHeatmapClass,
} from '@/utils/diagnosticsFormat'

const props = withDefaults(
  defineProps<{
    open: boolean
    defaultCountry?: SovereignCountryCode
    lang?: PlaybookLanguage
  }>(),
  {
    defaultCountry: 'CZ',
    lang: 'en',
  },
)

const emit = defineEmits<{
  (e: 'close'): void
}>()

const { theme } = useTheme()
const { isChartPinned, togglePinChart } = useDossier()

const VAR_IDENTIFIERS = ['a', 'b', 'c', 'd', 'e', 'f'] as const

const FALLBACK_CONCEPTS: ReadonlyArray<
  Pick<ReferenceConceptInfo, 'concept_id' | 'title' | 'category' | 'unit'>
> = [
  {
    concept_id: 'sovereign_yield_10y',
    title: '10-Year Sovereign Bond Yield',
    category: 'Rates & Monetary',
    unit: '%',
  },
  {
    concept_id: 'sovereign_yield_2y',
    title: '2-Year Sovereign Bond Yield',
    category: 'Rates & Monetary',
    unit: '%',
  },
  {
    concept_id: 'money_market_3m',
    title: '3-Month Money Market Interbank Rate',
    category: 'Rates & Monetary',
    unit: '%',
  },
  {
    concept_id: 'policy_rate',
    title: 'Central Bank Policy Interest Rate',
    category: 'Rates & Monetary',
    unit: '%',
  },
  {
    concept_id: 'inflation_headline_yoy',
    title: 'Headline CPI / HICP Inflation (YoY)',
    category: 'Inflation & Prices',
    unit: '%',
  },
  {
    concept_id: 'inflation_core_yoy',
    title: 'Core Inflation excl. Energy & Food (YoY)',
    category: 'Inflation & Prices',
    unit: '%',
  },
  {
    concept_id: 'hicp_index',
    title: 'Harmonised Consumer Price Index (HICP)',
    category: 'Inflation & Prices',
    unit: 'Index',
  },
  {
    concept_id: 'gdp_deflator_yoy',
    title: 'GDP Implicit Price Deflator (YoY)',
    category: 'Inflation & Prices',
    unit: '%',
  },
  {
    concept_id: 'real_gdp_yoy',
    title: 'Real GDP Growth (YoY)',
    category: 'Output & Activity',
    unit: '%',
  },
  {
    concept_id: 'real_gdp_level',
    title: 'Real GDP Volume Level',
    category: 'Output & Activity',
    unit: 'Level',
  },
  {
    concept_id: 'industrial_production_yoy',
    title: 'Industrial Production (YoY)',
    category: 'Output & Activity',
    unit: '%',
  },
  {
    concept_id: 'output_gap_pct_gdp',
    title: 'Output Gap (% of Potential GDP)',
    category: 'Output & Activity',
    unit: '%',
  },
  {
    concept_id: 'unemployment_rate',
    title: 'Harmonised Unemployment Rate',
    category: 'Labor Market',
    unit: '%',
  },
  {
    concept_id: 'total_employment_persons',
    title: 'Total Employment (Domestic Concept)',
    category: 'Labor Market',
    unit: 'Persons',
  },
  {
    concept_id: 'total_hours_worked',
    title: 'Total Hours Worked',
    category: 'Labor Market',
    unit: 'Hours',
  },
  {
    concept_id: 'unit_labor_cost_index',
    title: 'Nominal Unit Labor Cost Index',
    category: 'Labor Market',
    unit: 'Index',
  },
  {
    concept_id: 'gov_debt_pct_gdp',
    title: 'General Government Gross Debt (% GDP)',
    category: 'Fiscal & Public Debt',
    unit: '% GDP',
  },
  {
    concept_id: 'fiscal_balance_pct_gdp',
    title: 'General Government Net Lending / Borrowing (% GDP)',
    category: 'Fiscal & Public Debt',
    unit: '% GDP',
  },
  {
    concept_id: 'current_account_pct_gdp',
    title: 'Current Account Balance (% GDP)',
    category: 'External & FX',
    unit: '% GDP',
  },
  {
    concept_id: 'reer_broad',
    title: 'Real Effective Exchange Rate (Broad)',
    category: 'External & FX',
    unit: 'Index',
  },
  {
    concept_id: 'private_credit_pct_gdp',
    title: 'Private Non-Financial Credit (% GDP)',
    category: 'Credit & Housing',
    unit: '% GDP',
  },
  {
    concept_id: 'property_prices_index',
    title: 'Residential Property Price Index',
    category: 'Credit & Housing',
    unit: 'Index',
  },
]

const isRu = computed(() => props.lang === 'ru')

const catalogConcepts = ref<ReferenceConceptInfo[]>([])
const catalogLoaded = ref(false)
const catalogLoading = ref(false)

const selectedPresetId = ref<string>(WORKBENCH_FORMULA_PRESETS[0]?.id ?? 'custom')
const horizon = ref<PlaybookHorizonCode>('10y')
const chartType = ref<WorkbenchChartType>('area')
const includeInputs = ref<boolean>(false)
const customTitle = ref<string>('')
const customUnit = ref<string>('bps')
const formula = ref<string>('spread_bps(a, b)')

const variables = ref<WorkbenchVariableSpec[]>([
  { var: 'a', concept_id: 'sovereign_yield_10y', country: props.defaultCountry },
  { var: 'b', concept_id: 'money_market_3m', country: props.defaultCountry },
])

const evaluating = ref(false)
const evalError = ref<string | null>(null)
const evalResult = ref<WorkbenchEvaluateResponse | null>(null)
const pythonCopied = ref(false)
let pythonCopiedTimer: ReturnType<typeof setTimeout> | null = null
let evalAbortController: AbortController | null = null

const formulaInputEl = ref<HTMLInputElement | null>(null)
const chartStageEl = ref<HTMLDivElement | null>(null)
let chartInstance: echarts.ECharts | null = null
let chartResizeObserver: ResizeObserver | null = null
let previousBodyOverflow = ''

const horizonOptions = [
  { value: '5y', label: '5Y' },
  { value: '10y', label: '10Y' },
  { value: '15y', label: '15Y' },
  { value: 'max', label: 'Max' },
] as const

const chartTypeOptions = [
  { value: 'line', label: 'Line' },
  { value: 'bar', label: 'Bar' },
  { value: 'area', label: 'Area' },
] as const

const presetSelectOptions = computed<AppSelectOption[]>(() => [
  ...WORKBENCH_FORMULA_PRESETS.map((p) => ({
    value: p.id,
    label: isRu.value ? p.label_ru : p.label,
  })),
  {
    value: 'custom',
    label: isRu.value ? 'Произвольная формула f(x)' : 'Custom Formula Expression',
  },
])

const countrySelectGroups = computed<AppSelectGroup[]>(() =>
  SOVEREIGN_COUNTRY_GROUPS.map((group) => ({
    id: group.id,
    label: isRu.value ? group.labelRu : group.labelEn,
    options: group.countries.map((c) => ({
      value: c.code,
      code: c.code,
      label: isRu.value ? c.nameRu : c.nameEn,
    })),
  })),
)

const conceptSelectGroups = computed<AppSelectGroup[]>(() => {
  const sourceList: ReadonlyArray<
    Pick<ReferenceConceptInfo, 'concept_id' | 'title' | 'category' | 'unit'>
  > = catalogConcepts.value.length > 0 ? catalogConcepts.value : FALLBACK_CONCEPTS

  const byCat = new Map<string, AppSelectOption[]>()
  for (const c of sourceList) {
    const cat = c.category || 'Macro'
    const list = byCat.get(cat) ?? []
    list.push({
      value: c.concept_id,
      label: `${c.title}${c.unit ? ` (${c.unit})` : ''} · ${c.concept_id}`,
    })
    byCat.set(cat, list)
  }

  return Array.from(byCat.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([cat, options]) => ({
      id: cat,
      label: cat,
      options,
    }))
})

const ensureReferenceCatalogLoaded = async () => {
  if (catalogLoaded.value || catalogLoading.value) return
  catalogLoading.value = true
  try {
    const resp = await fetchReferenceCatalog()
    if (Array.isArray(resp.concepts) && resp.concepts.length > 0) {
      catalogConcepts.value = resp.concepts
      catalogLoaded.value = true
    }
  } catch {
    // Fallback concepts remain available when backend is offline
  } finally {
    catalogLoading.value = false
  }
}

const applyPreset = (presetId: string) => {
  selectedPresetId.value = presetId
  const preset = WORKBENCH_FORMULA_PRESETS.find((p) => p.id === presetId)
  if (!preset) return

  const anchorCountry = props.defaultCountry || 'CZ'
  variables.value = preset.variables.map((v, idx) => {
    let resolvedCountry = v.default_country
    if (!preset.cross_country) {
      resolvedCountry = anchorCountry
    } else if (idx === 0) {
      resolvedCountry = anchorCountry
    } else if (idx === 1 && anchorCountry === v.default_country) {
      resolvedCountry = anchorCountry === 'DE' ? 'EA' : 'DE'
    }
    return {
      var: v.var,
      concept_id: v.concept_id,
      country: resolvedCountry,
    }
  })
  formula.value = preset.formula
  customUnit.value = preset.unit
  customTitle.value = isRu.value ? preset.label_ru : preset.label
  chartType.value = preset.chart_type
  includeInputs.value = Boolean(preset.include_inputs)
  evalError.value = null
}

const nextAvailableVarId = computed<string | null>(() => {
  const used = new Set(variables.value.map((v) => v.var))
  return VAR_IDENTIFIERS.find((id) => !used.has(id)) ?? null
})

const addVariableRow = () => {
  const nextVar = nextAvailableVarId.value
  if (!nextVar || variables.value.length >= 6) return
  const defaultConcept =
    FALLBACK_CONCEPTS[variables.value.length % FALLBACK_CONCEPTS.length]?.concept_id ??
    'real_gdp_yoy'
  variables.value = [
    ...variables.value,
    {
      var: nextVar,
      concept_id: defaultConcept,
      country: props.defaultCountry || 'CZ',
    },
  ]
  selectedPresetId.value = 'custom'
}

const removeVariableRow = (idx: number) => {
  if (variables.value.length <= 1) return
  const copy = [...variables.value]
  copy.splice(idx, 1)
  variables.value = copy
  selectedPresetId.value = 'custom'
}

const updateVariableConcept = (idx: number, conceptId: string) => {
  const target = variables.value[idx]
  if (!target) return
  const next = [...variables.value]
  next[idx] = { ...target, concept_id: conceptId }
  variables.value = next
  selectedPresetId.value = 'custom'
}

const updateVariableCountry = (idx: number, countryCode: string) => {
  if (!isSovereignCountryCode(countryCode)) return
  const target = variables.value[idx]
  if (!target) return
  const next = [...variables.value]
  next[idx] = { ...target, country: countryCode }
  variables.value = next
}

interface QuickFunctionChip {
  label: string
  buildSnippet: (vars: WorkbenchVariableSpec[]) => string
}

const FUNCTION_CHIPS: readonly QuickFunctionChip[] = [
  {
    label: 'diff()',
    buildSnippet: (vars) => `diff(${vars[0]?.var ?? 'a'}, 1)`,
  },
  {
    label: 'spread_bps()',
    buildSnippet: (vars) => `spread_bps(${vars[0]?.var ?? 'a'}, ${vars[1]?.var ?? vars[0]?.var ?? 'b'})`,
  },
  {
    label: 'real_fisher()',
    buildSnippet: (vars) => `real_fisher(${vars[0]?.var ?? 'a'}, ${vars[1]?.var ?? vars[0]?.var ?? 'b'})`,
  },
  {
    label: 'mad_zscore()',
    buildSnippet: (vars) => `mad_zscore(${vars[0]?.var ?? 'a'}, 16)`,
  },
  {
    label: 'rebase()',
    buildSnippet: (vars) => `rebase(${vars[0]?.var ?? 'a'}, 100)`,
  },
  {
    label: 'ma()',
    buildSnippet: (vars) => `ma(${vars[0]?.var ?? 'a'}, 4)`,
  },
]

const insertFunctionChip = (chip: QuickFunctionChip) => {
  const snippet = chip.buildSnippet(variables.value)
  const el = formulaInputEl.value
  if (!el) {
    formula.value = formula.value.trim() ? `${formula.value.trim()} + ${snippet}` : snippet
    selectedPresetId.value = 'custom'
    return
  }

  const start = el.selectionStart ?? formula.value.length
  const end = el.selectionEnd ?? formula.value.length
  if (start === 0 && end === formula.value.length) {
    formula.value = snippet
  } else if (!formula.value.trim()) {
    formula.value = snippet
  } else {
    formula.value = `${formula.value.slice(0, start)}${snippet}${formula.value.slice(end)}`
  }
  selectedPresetId.value = 'custom'
  void nextTick(() => {
    el.focus()
  })
}

const isNatureGuardError = computed<boolean>(() => {
  const msg = (evalError.value || '').toLowerCase()
  return (
    msg.includes('nature') ||
    msg.includes('log(') ||
    msg.includes('guard') ||
    msg.includes('rate') ||
    msg.includes('classifier') ||
    msg.includes('signed_flow') ||
    msg.includes('bounded')
  )
})

const disposeResultChart = () => {
  chartResizeObserver?.disconnect()
  chartResizeObserver = null
  if (chartInstance) {
    chartInstance.dispose()
    chartInstance = null
  }
}

const projectChartWithActiveType = (rawChart: ChartPayload): ChartPayload => ({
  ...rawChart,
  chart_type: chartType.value,
  series: rawChart.series.map((s) =>
    isPrimarySeries(s) ? { ...s, type: chartType.value } : s,
  ),
})

const renderResultChart = async () => {
  if (!props.open || !evalResult.value?.chart) {
    disposeResultChart()
    return
  }
  await nextTick()
  const el = chartStageEl.value
  if (!el) return
  if (!chartInstance) {
    chartInstance = echarts.init(el)
    if (typeof ResizeObserver !== 'undefined') {
      chartResizeObserver = new ResizeObserver(() => {
        chartInstance?.resize()
      })
      chartResizeObserver.observe(el)
    }
  }
  const projectedChart = projectChartWithActiveType(evalResult.value.chart)
  const { chart: preparedChart } = prepareChartForView(
    projectedChart,
    'MAX',
    false,
    evalResult.value.diagnostic ? [evalResult.value.diagnostic] : [],
  )
  const option = buildChartOption(preparedChart, preparedChart.default_visible_layers ?? [], {
    themeMode: theme.value,
    isLightbox: true,
  })
  chartInstance.setOption(option, { notMerge: true })
  chartInstance.resize()
}

const runEvaluation = async () => {
  const cleanFormula = formula.value.trim()
  if (!cleanFormula || variables.value.length === 0 || evaluating.value) return

  evalAbortController?.abort()
  const controller = new AbortController()
  evalAbortController = controller

  evaluating.value = true
  evalError.value = null

  try {
    const resp = await evaluateWorkbenchFormula(
      {
        variables: variables.value.map((v) => ({
          var: v.var,
          concept_id: v.concept_id,
          country: v.country,
        })),
        formula: cleanFormula,
        horizon: horizon.value,
        title: customTitle.value.trim() || undefined,
        unit: customUnit.value.trim() || undefined,
        chart_type: chartType.value,
        include_inputs: includeInputs.value,
        lang: props.lang,
      },
      controller.signal,
    )
    evalResult.value = resp
    await renderResultChart()
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    evalError.value =
      err instanceof Error && err.message
        ? err.message
        : 'Unable to evaluate formula expression. Check backend connectivity.'
  } finally {
    if (evalAbortController === controller) {
      evalAbortController = null
    }
    evaluating.value = false
  }
}

const buildSyntheticReportId = (res: WorkbenchEvaluateResponse): string => {
  const slug = `${res.formula}_${variables.value.map((v) => `${v.var}_${v.concept_id}_${v.country}`).join('_')}`
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .slice(0, 72)
  return `wb_${slug || 'formula'}`
}

const resolvedPythonSnippet = computed<string>(() => {
  const res = evalResult.value
  if (!res) return ''
  const fromChart = res.chart.python_snippet?.trim()
  if (fromChart) return fromChart

  const varLines = variables.value.map(
    (v) =>
      `    {"var": ${JSON.stringify(v.var)}, "concept_id": ${JSON.stringify(v.concept_id)}, "country": ${JSON.stringify(v.country)}},`,
  )
  return [
    'from macroleak import MacroClient',
    '',
    'client = MacroClient()',
    'result = client.evaluate_workbench(',
    '    variables=[',
    ...varLines,
    '    ],',
    `    formula=${JSON.stringify(res.formula)},`,
    `    horizon=${JSON.stringify(horizon.value)},`,
    ')',
    `# Compiled pandas expression: ${res.pandas_expr}`,
    'print(result["diagnostic"])',
  ].join('\n')
})

const isResultPinned = computed<boolean>(() => {
  const res = evalResult.value
  if (!res) return false
  const repId = buildSyntheticReportId(res)
  return isChartPinned(repId, res.chart.id || res.chart.title)
})

const handleTogglePinDossier = () => {
  const res = evalResult.value
  if (!res) return
  const repId = buildSyntheticReportId(res)
  const projected = projectChartWithActiveType(res.chart)
  const chartWithPython = projected.python_snippet?.trim()
    ? projected
    : { ...projected, python_snippet: resolvedPythonSnippet.value }

  togglePinChart({
    report: {
      id: repId,
      title: res.chart.title || `Series Algebra: ${res.formula}`,
      created_at: new Date().toISOString(),
      date: 'Workbench f(x)',
      datasets: res.datasets ?? [],
      diagnostics_summary: res.diagnostic ? [res.diagnostic] : [],
    },
    chart: chartWithPython,
    country: variables.value[0]?.country,
    playbookId: null,
    matchedDiagnostics: res.diagnostic ? [res.diagnostic] : [],
  })
}

const handleCopyPython = async () => {
  const code = resolvedPythonSnippet.value
  if (!code || typeof navigator === 'undefined' || !navigator.clipboard) return
  try {
    await navigator.clipboard.writeText(code)
    pythonCopied.value = true
    if (pythonCopiedTimer) clearTimeout(pythonCopiedTimer)
    pythonCopiedTimer = setTimeout(() => {
      pythonCopied.value = false
    }, 1600)
  } catch {
    // Clipboard denied
  }
}

const verdictInfo = computed(() =>
  evalResult.value?.diagnostic
    ? classifyStationarityShort(evalResult.value.diagnostic.stationarity_verdict)
    : null,
)

const adfDisplay = computed(() =>
  evalResult.value?.diagnostic ? formatDiagAdf(evalResult.value.diagnostic) : null,
)

const kpssDisplay = computed(() =>
  evalResult.value?.diagnostic ? formatDiagKpss(evalResult.value.diagnostic) : null,
)

const handleKeyDown = (e: KeyboardEvent) => {
  if (!props.open) return
  if (e.key === 'Escape') {
    e.preventDefault()
    emit('close')
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (typeof document !== 'undefined') {
      if (isOpen) {
        previousBodyOverflow = document.body.style.overflow
        document.body.style.overflow = 'hidden'
      } else {
        document.body.style.overflow = previousBodyOverflow
      }
    }
    if (isOpen) {
      void ensureReferenceCatalogLoaded()
      if (!customTitle.value && selectedPresetId.value !== 'custom') {
        applyPreset(selectedPresetId.value)
      }
      if (evalResult.value) {
        void renderResultChart()
      }
    } else {
      evalAbortController?.abort()
      disposeResultChart()
    }
  },
)

watch([theme, chartType], () => {
  if (props.open && evalResult.value) {
    void renderResultChart()
  }
})

onMounted(() => {
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', handleKeyDown)
  }
  if (props.open) {
    void ensureReferenceCatalogLoaded()
    applyPreset(selectedPresetId.value)
  }
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', handleKeyDown)
  }
  if (pythonCopiedTimer) {
    clearTimeout(pythonCopiedTimer)
    pythonCopiedTimer = null
  }
  if (typeof document !== 'undefined' && props.open) {
    document.body.style.overflow = previousBodyOverflow
  }
  evalAbortController?.abort()
  disposeResultChart()
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      role="dialog"
      aria-modal="true"
      :aria-label="isRu ? 'Алгебра рядов f(x) (0-LLM)' : 'Series Algebra f(x) (0-LLM)'"
      @click.self="emit('close')"
      style="background-color: var(--bg-backdrop)"
      class="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
    >
      <AppCard class="w-[min(96vw,1220px)] max-h-[94vh] shadow-2xl flex flex-col overflow-hidden">
        <!-- Modal Header -->
        <header
          class="px-5 py-3 border-b border-hairline bg-elevated flex items-center justify-between gap-3 shrink-0"
        >
          <div class="flex items-center gap-2.5 min-w-0">
            <AppBadge tone="accent">f(x) · 0-LLM</AppBadge>
            <h2
              class="m-0 font-display font-semibold text-[17px] tracking-[-0.024em] text-ink-primary truncate"
            >
              {{
                isRu
                  ? 'Институциональная алгебра макрорядов и диагностика стационарности'
                  : 'Institutional Series Algebra & Econometric Guard Workbench'
              }}
            </h2>
          </div>

          <button
            type="button"
            aria-label="Close formula workbench"
            title="Close (Esc)"
            @click="emit('close')"
            class="ml-icon-btn w-7 h-7 shrink-0"
          >
            <svg
              aria-hidden="true"
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
            >
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </header>

        <!-- Modal Scrollable Body -->
        <div class="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 bg-canvas flex flex-col gap-4">
          <!-- 1. Preset, Horizon, Chart Type & Include Inputs Bar -->
          <div
            class="bg-elevated border border-hairline p-3.5 flex flex-wrap items-center justify-between gap-3"
          >
            <div class="flex flex-wrap items-center gap-2 min-w-0 flex-1">
              <span class="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-muted shrink-0">
                {{ isRu ? 'Пресет' : 'Preset' }}
              </span>
              <AppSelect
                size="sm"
                :model-value="selectedPresetId"
                :options="presetSelectOptions"
                :aria-label="isRu ? 'Выбрать формулу-пресет' : 'Select institutional formula preset'"
                panel-min-width="330px"
                class="w-full sm:w-[340px]"
                @update:model-value="applyPreset"
              />
            </div>

            <div class="flex flex-wrap items-center gap-3">
              <div class="flex items-center gap-1.5">
                <span class="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-muted">
                  {{ isRu ? 'Горизонт' : 'Horizon' }}
                </span>
                <AppOptionGroup
                  :model-value="horizon"
                  :options="horizonOptions"
                  size="xs"
                  aria-label="Evaluation horizon"
                  @update:model-value="(v) => (horizon = v as PlaybookHorizonCode)"
                />
              </div>

              <div class="flex items-center gap-1.5">
                <span class="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-muted">
                  {{ isRu ? 'Тип' : 'Chart' }}
                </span>
                <AppOptionGroup
                  :model-value="chartType"
                  :options="chartTypeOptions"
                  size="xs"
                  aria-label="Output chart type"
                  @update:model-value="(v) => (chartType = v as WorkbenchChartType)"
                />
              </div>

              <AppLayerToggleRow
                :checked="includeInputs"
                :label="isRu ? 'Входные ряды' : 'Include inputs'"
                class="!py-1 !px-2.5 !text-[11px]"
                @update:checked="(next) => (includeInputs = next)"
              />
            </div>
          </div>

          <!-- 2. Variable Bindings Matrix (a..f) -->
          <div class="bg-elevated border border-hairline flex flex-col">
            <div
              class="px-3.5 py-2 border-b border-hairline bg-subtle flex items-center justify-between gap-2"
            >
              <div class="flex items-center gap-2">
                <span class="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
                  {{ isRu ? 'Переменные (a..f)' : 'Variable Bindings (a..f)' }}
                </span>
                <span v-if="catalogLoading" class="font-mono text-[10px] text-ink-muted">
                  · {{ isRu ? 'загрузка каталога…' : 'loading catalog…' }}
                </span>
              </div>

              <AppButton
                variant="compact"
                :disabled="variables.length >= 6 || !nextAvailableVarId"
                class="!px-2.5 !py-0.5 font-mono !text-[10.5px]"
                @click="addVariableRow"
              >
                + {{ isRu ? 'Добавить переменную' : 'Add var' }}
              </AppButton>
            </div>

            <div class="overflow-visible">
              <table class="ml-table">
                <thead>
                  <tr>
                    <th class="w-16">Var</th>
                    <th>{{ isRu ? 'Канонический концепт (/api/reference)' : 'Canonical Concept (/api/reference)' }}</th>
                    <th class="w-[210px]">{{ isRu ? 'Суверен' : 'Country' }}</th>
                    <th class="w-10 text-center">×</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(row, rIdx) in variables" :key="row.var">
                    <td class="font-mono font-semibold text-accent-text">
                      <AppBadge tone="accent">{{ row.var }}</AppBadge>
                    </td>
                    <td>
                      <AppSelect
                        size="sm"
                        :model-value="row.concept_id"
                        :groups="conceptSelectGroups"
                        :aria-label="`Select concept for variable ${row.var}`"
                        panel-min-width="380px"
                        class="w-full"
                        @update:model-value="(val) => updateVariableConcept(rIdx, val)"
                      />
                    </td>
                    <td>
                      <AppSelect
                        size="sm"
                        :model-value="row.country"
                        :groups="countrySelectGroups"
                        :aria-label="`Select country for variable ${row.var}`"
                        panel-min-width="220px"
                        code-width-class="w-7"
                        class="w-full"
                        @update:model-value="(val) => updateVariableCountry(rIdx, val)"
                      />
                    </td>
                    <td class="text-center">
                      <button
                        type="button"
                        :disabled="variables.length <= 1"
                        :aria-label="`Remove variable ${row.var}`"
                        :title="`Remove variable ${row.var}`"
                        @click="removeVariableRow(rIdx)"
                        class="ml-icon-btn w-6 h-6 font-mono text-[12px]"
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- 3. Formula Expression Input + Quick Function Chips + Evaluate 0-LLM -->
          <div class="bg-elevated border border-hairline p-3.5 flex flex-col gap-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
                {{ isRu ? 'Формула f(x)' : 'Formula Expression f(x)' }}
              </span>

              <div class="flex flex-wrap items-center gap-1">
                <button
                  v-for="chip in FUNCTION_CHIPS"
                  :key="chip.label"
                  type="button"
                  @click="insertFunctionChip(chip)"
                  class="px-2 py-0.5 bg-subtle hover:bg-muted border border-hairline hover:border-strong font-mono text-[10.5px] text-ink-primary cursor-pointer transition"
                >
                  {{ chip.label }}
                </button>
              </div>
            </div>

            <div class="flex flex-wrap items-stretch gap-2">
              <div class="ml-control-well flex-1 min-w-[240px] flex items-center gap-2 px-3 py-1.5">
                <span class="font-mono text-[11px] font-semibold text-accent-text select-none">
                  f(x) =
                </span>
                <input
                  ref="formulaInputEl"
                  v-model="formula"
                  type="text"
                  spellcheck="false"
                  autocomplete="off"
                  :placeholder="isRu ? 'Напр. spread_bps(a, b)' : 'e.g. spread_bps(a, b)'"
                  aria-label="Formula expression"
                  @keydown.enter.prevent="runEvaluation"
                  class="flex-1 min-w-0 bg-transparent border-none font-mono text-[12.5px] text-ink-primary placeholder:text-ink-muted focus:outline-none tabular-nums"
                />
              </div>

              <div class="ml-control-well w-[180px] sm:w-[215px] flex items-center px-2.5 py-1.5">
                <input
                  v-model="customTitle"
                  type="text"
                  :placeholder="isRu ? 'Заголовок (опц.)' : 'Chart title (optional)'"
                  aria-label="Custom chart title"
                  class="w-full bg-transparent border-none font-sans text-[11.5px] text-ink-primary placeholder:text-ink-muted focus:outline-none"
                />
              </div>

              <div class="ml-control-well w-[88px] flex items-center px-2.5 py-1.5">
                <input
                  v-model="customUnit"
                  type="text"
                  :placeholder="isRu ? 'Ед. изм.' : 'Unit'"
                  aria-label="Custom unit"
                  class="w-full bg-transparent border-none font-mono text-[11.5px] text-ink-primary placeholder:text-ink-muted focus:outline-none"
                />
              </div>

              <AppButton
                variant="primary"
                :disabled="evaluating || !formula.trim()"
                class="!px-4 !py-1.5 font-mono !text-[11.5px] shrink-0"
                @click="runEvaluation"
              >
                {{
                  evaluating
                    ? isRu
                      ? 'Расчёт…'
                      : 'Evaluating…'
                    : isRu
                      ? 'Вычислить 0-LLM'
                      : 'Evaluate 0-LLM'
                }}
              </AppButton>
            </div>
          </div>

          <!-- 4. SeriesNatureClassifier / Guard Error Notice -->
          <div
            v-if="evalError"
            role="alert"
            class="ml-alert p-3.5 flex flex-col gap-1 text-[12.5px]"
          >
            <div class="flex items-center gap-2">
              <AppBadge tone="negative">
                {{
                  isNatureGuardError
                    ? 'SeriesNatureClassifier Guard'
                    : isRu
                      ? 'Ошибка расчёта'
                      : 'Evaluation Guard'
                }}
              </AppBadge>
              <span class="font-mono text-[11px] text-ink-muted">POST /api/workbench/evaluate</span>
            </div>
            <p class="m-0 font-mono text-[12px] text-ink-primary leading-relaxed select-text">
              {{ evalError }}
            </p>
          </div>

          <!-- 5. Evaluated Output Stage: ECharts + Variable Natures + 19-Field SeriesDiagnosticSummary -->
          <div v-if="evalResult" class="flex flex-col gap-3">
            <!-- Warnings Strip -->
            <div
              v-if="evalResult.warnings && evalResult.warnings.length > 0"
              class="bg-subtle border border-strong px-3.5 py-2 flex flex-col gap-1 font-mono text-[11px] text-ink-secondary"
            >
              <div v-for="(warn, wIdx) in evalResult.warnings" :key="`w-${wIdx}`">
                ⚠ {{ warn }}
              </div>
            </div>

            <AppCard class="p-4 flex flex-col gap-3">
              <!-- Result Header: Title + Variable Nature Stamps + Pin to Dossier + Copy Python -->
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div class="flex flex-col gap-1 min-w-0">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-accent-text">
                      RESULT · {{ evalResult.frequency || 'FREQ' }}
                    </span>
                    <AppBadge tone="accent">
                      out: {{ evalResult.output_nature }}
                    </AppBadge>
                    <AppBadge
                      v-for="(nat, varKey) in evalResult.variable_natures"
                      :key="`vn-${varKey}`"
                      tone="neutral"
                    >
                      {{ varKey }}: {{ nat }}
                    </AppBadge>
                  </div>

                  <h3 class="m-0 font-display font-semibold text-[16px] tracking-[-0.02em] text-ink-primary">
                    {{ evalResult.chart.title }}
                  </h3>
                  <div class="font-mono text-[11px] text-ink-muted select-text">
                    pandas: {{ evalResult.pandas_expr }}
                  </div>
                </div>

                <div class="flex flex-wrap items-center gap-2 shrink-0">
                  <AppPinButton
                    :pinned="isResultPinned"
                    size="md"
                    bordered
                    pin-title="Pin figure to Research Dossier (/dossier)"
                    unpin-title="Pinned to Research Dossier (click to unpin)"
                    @toggle="handleTogglePinDossier"
                  />

                  <AppButton
                    variant="compact"
                    :active="pythonCopied"
                    class="!px-2.5 !py-1 font-mono !text-[11px]"
                    @click="handleCopyPython"
                  >
                    {{ pythonCopied ? '✓ Python Copied' : 'Copy Python (MacroClient)' }}
                  </AppButton>
                </div>
              </div>

              <!-- ECharts Stage -->
              <div ref="chartStageEl" class="ml-plot-stage w-full h-[340px]"></div>

              <!-- 19-Field SeriesDiagnosticSummary Table -->
              <div v-if="evalResult.diagnostic" class="overflow-x-auto">
                <table class="ml-table font-mono text-[11px] tabular-nums">
                  <thead>
                    <tr>
                      <th>Nature</th>
                      <th>Verdict</th>
                      <th>N</th>
                      <th>ADF p</th>
                      <th>KPSS p</th>
                      <th>ZA p</th>
                      <th>CUSUM p</th>
                      <th>Ljung-Box p</th>
                      <th>ARCH-LM p</th>
                      <th>Levene p</th>
                      <th>Seasonality</th>
                      <th>Flags / Breaks</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>{{ evalResult.diagnostic.nature || '—' }}</td>
                      <td>
                        <div class="flex items-center gap-1.5">
                          <AppBadge v-if="verdictInfo" :tone="verdictInfo.tone">
                            {{ verdictInfo.short }}
                          </AppBadge>
                          <span class="text-ink-secondary">
                            {{ evalResult.diagnostic.stationarity_verdict }}
                          </span>
                        </div>
                      </td>
                      <td>{{ evalResult.diagnostic.sample_size ?? '—' }}</td>
                      <td
                        :class="['text-right', resolveDiagAdfHeatmapClass(evalResult.diagnostic)]"
                        :title="adfDisplay?.tooltip"
                      >
                        {{ adfDisplay?.text ?? '—' }}
                      </td>
                      <td
                        :class="['text-right', resolveDiagKpssHeatmapClass(evalResult.diagnostic)]"
                        :title="kpssDisplay?.tooltip"
                      >
                        {{ kpssDisplay?.text ?? '—' }}
                      </td>
                      <td
                        :class="[
                          'text-right',
                          resolvePValueHeatmapClass(
                            evalResult.diagnostic.zivot_andrews_pvalue,
                            'structural_break',
                          ),
                        ]"
                      >
                        {{ formatPValue(evalResult.diagnostic.zivot_andrews_pvalue) }}
                      </td>
                      <td
                        :class="[
                          'text-right',
                          resolvePValueHeatmapClass(
                            evalResult.diagnostic.cusum_pvalue,
                            'misspecification',
                          ),
                        ]"
                      >
                        {{ formatPValue(evalResult.diagnostic.cusum_pvalue) }}
                      </td>
                      <td
                        :class="[
                          'text-right',
                          resolvePValueHeatmapClass(
                            evalResult.diagnostic.ljung_box_pvalue,
                            'misspecification',
                          ),
                        ]"
                      >
                        {{ formatPValue(evalResult.diagnostic.ljung_box_pvalue) }}
                      </td>
                      <td
                        :class="[
                          'text-right',
                          resolvePValueHeatmapClass(
                            evalResult.diagnostic.arch_lm_pvalue,
                            'misspecification',
                          ),
                        ]"
                      >
                        {{ formatPValue(evalResult.diagnostic.arch_lm_pvalue) }}
                      </td>
                      <td
                        :class="[
                          'text-right',
                          resolvePValueHeatmapClass(
                            evalResult.diagnostic.levene_pvalue,
                            'misspecification',
                          ),
                        ]"
                      >
                        {{ formatPValue(evalResult.diagnostic.levene_pvalue) }}
                      </td>
                      <td>
                        {{
                          typeof evalResult.diagnostic.seasonality_strength === 'number'
                            ? `${Math.round(evalResult.diagnostic.seasonality_strength * 100)}%`
                            : '—'
                        }}
                      </td>
                      <td>
                        <div class="flex flex-wrap items-center gap-1">
                          <AppBadge v-if="evalResult.diagnostic.flat_window" tone="warning">
                            FLAT
                          </AppBadge>
                          <span
                            v-if="evalResult.diagnostic.break_periods?.length"
                            class="text-negative"
                          >
                            {{ evalResult.diagnostic.break_periods.join(', ') }}
                          </span>
                          <span
                            v-else-if="!evalResult.diagnostic.flat_window"
                            class="text-ink-muted"
                          >
                            —
                          </span>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </AppCard>
          </div>
        </div>
      </AppCard>
    </div>
  </Teleport>
</template>
