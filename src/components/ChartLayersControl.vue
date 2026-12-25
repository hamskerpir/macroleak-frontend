<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import AppBadge from '@/components/AppBadge.vue'
import AppButton from '@/components/AppButton.vue'
import type { ChartLayerMeta } from '@/api/reports'
import type { ChartHorizonPreset } from '@/charts/echarts/buildOption'
import type { ChartRenderEngine } from '@/charts/plotCompat'

const props = withDefaults(
  defineProps<{
    availableLayers: ChartLayerMeta[]
    activeLayerIds: string[]
    hasPanelGroupSibling?: boolean
    panelGroup?: string | null
    canSpreadFill?: boolean
    spreadFillActive?: boolean
    spreadFillLabel?: string
    canRebase?: boolean
    rebased?: boolean
    rebaseBasePeriod?: string | null
    canUsePlot?: boolean
    renderEngine?: ChartRenderEngine
    canHorizonZoom?: boolean
    horizon?: ChartHorizonPreset
    horizonPresets?: ChartHorizonPreset[]
    canCues?: boolean
    cuesActive?: boolean
    layout?: 'horizontal' | 'rail'
  }>(),
  {
    hasPanelGroupSibling: false,
    panelGroup: null,
    canSpreadFill: false,
    spreadFillActive: false,
    spreadFillLabel: '2-Line Spread Shading (A ≥ B emerald / A < B vermilion)',
    canRebase: false,
    rebased: false,
    rebaseBasePeriod: null,
    canUsePlot: false,
    renderEngine: 'echarts',
    canHorizonZoom: false,
    horizon: 'MAX',
    horizonPresets: () => ['5Y', '10Y', 'MAX'],
    canCues: false,
    cuesActive: false,
    layout: 'horizontal',
  },
)

const emit = defineEmits<{
  (e: 'update:activeLayerIds', next: string[]): void
  (e: 'update:spreadFillActive', next: boolean): void
  (e: 'update:rebased', next: boolean): void
  (e: 'update:renderEngine', next: ChartRenderEngine): void
  (e: 'update:horizon', next: ChartHorizonPreset): void
  (e: 'update:cuesActive', next: boolean): void
  (e: 'focus-panel-group', panelGroup: string): void
}>()

const isOpen = ref(false)
const controlRootEl = ref<HTMLElement | null>(null)

const handleGlobalClick = (e: MouseEvent) => {
  if (!isOpen.value) return
  const target = e.target as Node | null
  if (!target || !controlRootEl.value?.contains(target)) {
    isOpen.value = false
  }
}

const handleGlobalKeyDown = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && isOpen.value) {
    e.preventDefault()
    e.stopPropagation()
    e.stopImmediatePropagation()
    isOpen.value = false
  }
}

onMounted(() => {
  window.addEventListener('click', handleGlobalClick, true)
  window.addEventListener('keydown', handleGlobalKeyDown, true)
})

onBeforeUnmount(() => {
  window.removeEventListener('click', handleGlobalClick, true)
  window.removeEventListener('keydown', handleGlobalKeyDown, true)
})

const isLayerEnabled = (layer: ChartLayerMeta): boolean => layer.enabled !== false

const activeSet = computed(() => new Set(props.activeLayerIds))

const activeDiagnosticCount = computed(() =>
  props.availableLayers.filter((l) => isLayerEnabled(l) && activeSet.value.has(l.layer_id)).length,
)

const activeCount = computed(
  () =>
    activeDiagnosticCount.value +
    (props.canSpreadFill && props.spreadFillActive ? 1 : 0) +
    (props.canRebase && props.rebased ? 1 : 0),
)

const hasAnyLayerToggle = computed(
  () => props.availableLayers.length > 0 || props.canSpreadFill || props.canRebase,
)

const formatDisabledReason = (reason?: string | null): string => {
  if (!reason) return 'Unavailable for this series'
  const map: Record<string, string> = {
    insufficient_sample: 'Insufficient sample size',
    flat_window: 'Flat window (zero/low variance)',
    non_stationary_trend: 'Blocked on non-stationary trend',
    overlapping_yoy_transform: 'Blocked on overlapping YoY series',
    invalid_for_signed_or_rate: 'Not valid for rate or signed flow',
    constant_series: 'Constant series',
    multi_series_guard: 'Disabled for >2 primary series',
    multi_series_limit: 'Disabled for >2 primary series',
  }
  return map[reason] ?? reason.replace(/_/g, ' ')
}

const enforceAxisExclusivity = (candidateIds: string[]): string[] => {
  const seenRightAxis = new Set<string>()
  const result: string[] = []
  for (let i = candidateIds.length - 1; i >= 0; i -= 1) {
    const id = candidateIds[i]
    if (!id) continue
    const meta = props.availableLayers.find((l) => l.layer_id === id)
    if (!meta || !isLayerEnabled(meta)) continue
    if (meta.y_axis_index === 1) {
      if (seenRightAxis.size > 0) continue
      seenRightAxis.add(id)
    }
    if (!result.includes(id)) {
      result.unshift(id)
    }
  }
  return result
}

const toggleLayer = (layer: ChartLayerMeta) => {
  if (!isLayerEnabled(layer)) return
  const current = [...props.activeLayerIds]
  const exists = current.includes(layer.layer_id)
  if (exists) {
    emit(
      'update:activeLayerIds',
      current.filter((id) => id !== layer.layer_id),
    )
    return
  }

  let next = current
  if (layer.y_axis_index === 1) {
    next = next.filter((id) => {
      const m = props.availableLayers.find((l) => l.layer_id === id)
      return m?.y_axis_index !== 1
    })
  }
  next.push(layer.layer_id)
  emit('update:activeLayerIds', enforceAxisExclusivity(next))
}

const toggleSpreadFill = () => {
  if (!props.canSpreadFill) return
  emit('update:spreadFillActive', !props.spreadFillActive)
}

const toggleRebase = () => {
  if (!props.canRebase) return
  emit('update:rebased', !props.rebased)
}

const dispersionLayerIds = computed<string[]>(() => {
  const enabled = props.availableLayers.filter(isLayerEnabled)
  const tagged = enabled.filter((l) => l.preset_tags?.includes('dispersion'))
  if (tagged.length > 0) {
    return enforceAxisExclusivity(tagged.map((l) => l.layer_id))
  }
  const picked: string[] = []
  const firstBand = enabled.find((l) => l.kind === 'bands')
  if (firstBand) picked.push(firstBand.layer_id)
  for (const l of enabled) {
    if (
      (l.kind === 'reference' ||
        l.kind === 'trend' ||
        l.layer_id === 'mean_std_lines' ||
        l.layer_id === 'trend_line') &&
      l.y_axis_index !== 1
    ) {
      picked.push(l.layer_id)
    }
  }
  return enforceAxisExclusivity(picked)
})

const volDrawdownLayerIds = computed<string[]>(() => {
  const enabled = props.availableLayers.filter(isLayerEnabled)
  const tagged = enabled.filter((l) => l.preset_tags?.includes('vol_drawdown'))
  const candidates =
    tagged.length > 0
      ? tagged
      : enabled.filter(
          (l) =>
            l.layer_id === 'ewma_vol' || l.layer_id === 'drawdown' || l.kind === 'oscillator',
        )
  if (candidates.length === 0) return []
  const preferred =
    candidates.find((l) => l.layer_id === 'ewma_vol') ??
    candidates.find((l) => l.layer_id === 'drawdown') ??
    candidates[0]
  return preferred ? [preferred.layer_id] : []
})

const stationarityDualViewLayerIds = computed<string[]>(() => {
  const enabled = props.availableLayers.filter(isLayerEnabled)
  const breaks = enabled.find((l) => l.layer_id === 'structural_breaks' || l.kind === 'breaks')
  return breaks ? [breaks.layer_id] : []
})

const fullDiagnosticsLayerIds = computed<string[]>(() => {
  const enabled = props.availableLayers.filter(isLayerEnabled)
  const left = enabled.filter((l) => l.y_axis_index !== 1).map((l) => l.layer_id)
  const rightCandidates = enabled.filter((l) => l.y_axis_index === 1)
  const activeRight = rightCandidates.find((l) => activeSet.value.has(l.layer_id))
  const chosenRight =
    activeRight ??
    rightCandidates.find((l) => l.layer_id === 'zscore_rolling') ??
    rightCandidates.find((l) => l.layer_id === 'zscore_robust') ??
    rightCandidates[0]
  if (chosenRight) {
    left.push(chosenRight.layer_id)
  }
  return enforceAxisExclusivity(left)
})

const setsEqual = (a: string[], b: string[]): boolean => {
  if (a.length !== b.length) return false
  const sb = new Set(b)
  return a.every((x) => sb.has(x))
}

const activePreset = computed<
  'clean' | 'dispersion' | 'dual_view' | 'vol_drawdown' | 'full' | null
>(() => {
  const cur = props.activeLayerIds.filter((id) =>
    props.availableLayers.some((l) => l.layer_id === id && isLayerEnabled(l)),
  )
  if (
    cur.length === 0 &&
    !(props.canSpreadFill && props.spreadFillActive) &&
    !(props.canRebase && props.rebased)
  ) {
    return 'clean'
  }
  if (fullDiagnosticsLayerIds.value.length > 0 && setsEqual(cur, fullDiagnosticsLayerIds.value)) {
    return 'full'
  }
  if (dispersionLayerIds.value.length > 0 && setsEqual(cur, dispersionLayerIds.value)) {
    return 'dispersion'
  }
  if (volDrawdownLayerIds.value.length > 0 && setsEqual(cur, volDrawdownLayerIds.value)) {
    return 'vol_drawdown'
  }
  if (
    props.hasPanelGroupSibling &&
    stationarityDualViewLayerIds.value.length > 0 &&
    setsEqual(cur, stationarityDualViewLayerIds.value)
  ) {
    return 'dual_view'
  }
  return null
})

const applyClean = () => {
  emit('update:activeLayerIds', [])
  if (props.canSpreadFill && props.spreadFillActive) {
    emit('update:spreadFillActive', false)
  }
  if (props.canRebase && props.rebased) {
    emit('update:rebased', false)
  }
}

const applyDispersion = () => {
  if (dispersionLayerIds.value.length === 0) return
  emit('update:activeLayerIds', [...dispersionLayerIds.value])
}

const applyStationarityDualView = () => {
  if (!props.hasPanelGroupSibling) return
  emit(
    'update:activeLayerIds',
    stationarityDualViewLayerIds.value.length > 0 ? [...stationarityDualViewLayerIds.value] : [],
  )
  if (props.panelGroup) {
    emit('focus-panel-group', props.panelGroup)
  }
}

const applyVolDrawdown = () => {
  if (volDrawdownLayerIds.value.length === 0) return
  emit('update:activeLayerIds', [...volDrawdownLayerIds.value])
}

const applyFullDiagnostics = () => {
  if (fullDiagnosticsLayerIds.value.length === 0) return
  emit('update:activeLayerIds', [...fullDiagnosticsLayerIds.value])
}
</script>

<template>
  <!-- Quiet Right-Side Vertical Rail Layout -->
  <div
    v-if="layout === 'rail'"
    ref="controlRootEl"
    class="relative shrink-0 w-7 flex flex-col items-center gap-2 pt-0.5 select-none"
  >
    <div
      :class="[
        'w-7 flex flex-col items-center gap-2 transition-opacity duration-150',
        isOpen
          ? 'opacity-100'
          : 'opacity-45 group-hover/fig:opacity-100 focus-within:opacity-100',
      ]"
    >
      <!-- Layers Icon Button -->
    <button
      v-if="hasAnyLayerToggle"
      type="button"
      :aria-expanded="isOpen"
      aria-label="Chart layers"
      :title="`Layers (${activeCount} active)`"
      @click.stop="isOpen = !isOpen"
      :class="[
        'relative w-7 h-7 inline-flex items-center justify-center rounded-[3px] border-none transition cursor-pointer',
        isOpen || activeCount > 0
          ? 'bg-black text-white'
          : 'bg-transparent text-stone-gray hover:bg-sand hover:text-black',
      ]"
    >
      <svg
        aria-hidden="true"
        width="14"
        height="14"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M8 2.25 2 5.5 8 8.75 14 5.5 8 2.25Z" />
        <path d="M2 8.5 8 11.75 14 8.5" />
        <path d="M2 11.5 8 14.25 14 11.5" />
      </svg>
      <span
        v-if="activeCount > 0"
        class="absolute -top-1.5 -right-1.5 min-w-[15px] h-[15px] px-1 inline-flex items-center justify-center rounded-full bg-white text-black border border-black font-mono text-[9px] font-bold leading-none"
      >
        {{ activeCount }}
      </span>
    </button>

    <!-- Optional Visual Reading Cues Icon Button (OFF by default) -->
    <button
      v-if="canCues && renderEngine === 'echarts'"
      type="button"
      :aria-pressed="cuesActive"
      aria-label="Visual reading cues"
      :title="
        cuesActive
          ? 'Hide visual reading cues (axis poles & quadrants)'
          : 'Show visual reading cues (axis poles & quadrants)'
      "
      @click.stop="emit('update:cuesActive', !cuesActive)"
      :class="[
        'w-7 h-7 inline-flex items-center justify-center rounded-[3px] border-none transition cursor-pointer',
        cuesActive
          ? 'bg-black text-white'
          : 'bg-transparent text-stone-gray hover:bg-sand hover:text-black',
      ]"
    >
      <svg
        aria-hidden="true"
        width="14"
        height="14"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M4.5 2.5v11" />
        <path d="M2.75 4.25 4.5 2.5l1.75 1.75" />
        <path d="M2.75 11.75 4.5 13.5l1.75-1.75" />
        <path d="M8.5 4.5h5" />
        <path d="M8.5 11.5h5" />
      </svg>
    </button>

    <!-- Engine Switcher (Vertical): EC / SVG -->
    <div
      v-if="canUsePlot"
      role="group"
      aria-label="Chart render engine"
      class="w-7 flex flex-col items-stretch gap-0.5 pt-1 border-t border-light-gray"
    >
      <button
        type="button"
        :aria-pressed="renderEngine === 'echarts'"
        title="ECharts (interactive canvas)"
        @click="emit('update:renderEngine', 'echarts')"
        :class="[
          'w-full py-1 rounded font-mono text-[9.5px] font-semibold leading-none transition cursor-pointer border-none text-center',
          renderEngine === 'echarts'
            ? 'bg-white text-black shadow-2xs'
            : 'bg-transparent text-stone-gray hover:text-black',
        ]"
      >
        EC
      </button>
      <button
        type="button"
        :aria-pressed="renderEngine === 'plot'"
        title="Observable Plot (vector SVG)"
        @click="emit('update:renderEngine', 'plot')"
        :class="[
          'w-full py-1 rounded font-mono text-[9px] font-semibold leading-none transition cursor-pointer border-none text-center',
          renderEngine === 'plot'
            ? 'bg-white text-black shadow-2xs'
            : 'bg-transparent text-stone-gray hover:text-black',
        ]"
      >
        SVG
      </button>
    </div>

    <!-- Timeline Quick-Zoom (Vertical): 5Y / 10Y / Max -->
    <div
      v-if="canHorizonZoom"
      role="group"
      aria-label="Chart time horizon"
      class="w-7 flex flex-col items-stretch gap-0.5 pt-1 border-t border-light-gray"
    >
      <button
        v-for="h in horizonPresets"
        :key="h"
        type="button"
        :aria-pressed="horizon === h"
        :title="h === 'MAX' ? 'Full history' : `Last ${h}`"
        @click="emit('update:horizon', h)"
        :class="[
          'w-full py-1 rounded font-mono text-[9.5px] font-semibold leading-none transition cursor-pointer border-none text-center',
          horizon === h
            ? 'bg-white text-black shadow-2xs'
            : 'bg-transparent text-stone-gray hover:text-black',
        ]"
      >
        {{ h === 'MAX' ? 'Max' : h }}
      </button>
    </div>

    </div>

    <!-- Floating Layers Popover (anchored to the left of the rail) -->
    <div
      v-if="isOpen && hasAnyLayerToggle"
      @click.stop
      class="absolute right-full top-0 mr-2 z-50 w-[290px] sm:w-[320px] max-h-[360px] overflow-y-auto p-3 rounded-[3px] bg-white border border-silver shadow-lg flex flex-col gap-3"
    >
      <div class="flex items-center justify-between gap-2 pb-1.5 border-b border-light-gray">
        <span class="font-mono text-[10px] uppercase tracking-[0.08em] text-stone-gray font-semibold">
          Layers ({{ activeCount }})
        </span>
        <button
          type="button"
          aria-label="Close layers menu"
          @click="isOpen = false"
          class="w-5 h-5 inline-flex items-center justify-center rounded bg-transparent border-none text-stone-gray opacity-60 hover:opacity-100 hover:text-black transition cursor-pointer"
        >
          <svg
            aria-hidden="true"
            width="11"
            height="11"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
          >
            <path d="M4 4l8 8" />
            <path d="M12 4l-8 8" />
          </svg>
        </button>
      </div>

      <!-- 1-click Presets -->
      <div v-if="availableLayers.length > 0" class="flex flex-col gap-1.5">
        <span class="text-[10px] uppercase tracking-[0.08em] text-stone-gray font-medium">
          Presets
        </span>
        <div class="flex flex-wrap items-center gap-1.5">
          <AppBadge
            :variant="activePreset === 'clean' ? 'selected' : 'suggestion'"
            clickable
            @click="applyClean"
          >
            Clean
          </AppBadge>

          <AppBadge
            :variant="activePreset === 'dispersion' ? 'selected' : 'suggestion'"
            clickable
            :class="dispersionLayerIds.length === 0 ? 'opacity-50 !cursor-not-allowed' : ''"
            :title="
              dispersionLayerIds.length === 0
                ? 'No dispersion layers available for this chart'
                : 'Show primary series with dispersion bands and reference levels'
            "
            @click="applyDispersion"
          >
            Dispersion
          </AppBadge>

          <AppBadge
            :variant="activePreset === 'dual_view' ? 'selected' : 'suggestion'"
            clickable
            :class="!hasPanelGroupSibling ? 'opacity-50 !cursor-not-allowed' : ''"
            :title="
              !hasPanelGroupSibling
                ? 'Requires a linked Dual-View stationary panel'
                : 'Show structural breaks and highlight linked stationary panel'
            "
            @click="applyStationarityDualView"
          >
            Stationarity Dual-View
          </AppBadge>

          <AppBadge
            :variant="activePreset === 'vol_drawdown' ? 'selected' : 'suggestion'"
            clickable
            :class="volDrawdownLayerIds.length === 0 ? 'opacity-50 !cursor-not-allowed' : ''"
            :title="
              volDrawdownLayerIds.length === 0
                ? 'Volatility / drawdown unavailable for this chart'
                : 'Show volatility or drawdown on right axis'
            "
            @click="applyVolDrawdown"
          >
            Vol &amp; Drawdown
          </AppBadge>

          <AppBadge
            :variant="activePreset === 'full' ? 'selected' : 'suggestion'"
            clickable
            :class="fullDiagnosticsLayerIds.length === 0 ? 'opacity-50 !cursor-not-allowed' : ''"
            :title="
              fullDiagnosticsLayerIds.length === 0
                ? 'No compatible diagnostic layers available'
                : 'Enable all compatible diagnostic layers'
            "
            @click="applyFullDiagnostics"
          >
            Full Diagnostics
          </AppBadge>
        </div>
      </div>

      <!-- Individual Layer Toggles -->
      <div
        v-if="hasAnyLayerToggle"
        :class="[
          'flex flex-col gap-1.5',
          availableLayers.length > 0 ? 'border-t border-light-gray pt-2.5' : '',
        ]"
      >
        <span class="text-[10px] uppercase tracking-[0.08em] text-stone-gray font-medium">
          Visual &amp; diagnostic layers
        </span>
        <div class="flex flex-col gap-1.5">
          <!-- Opt-in Rebase to 100 at Window Start -->
          <label
            v-if="canRebase"
            title="Rebase positive level/index series to 100 at visible window start"
            :class="[
              'flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border text-[12px] transition select-none cursor-pointer bg-white',
              rebased
                ? 'border-black text-black'
                : 'border-border-gray text-charcoal hover:border-smoke',
            ]"
          >
            <div class="flex items-center gap-2 min-w-0">
              <input
                type="checkbox"
                :checked="rebased"
                @change="toggleRebase"
                class="accent-black shrink-0"
              />
              <span class="truncate font-medium">Rebase to 100 (window start)</span>
            </div>
            <span
              class="shrink-0 font-mono text-[10px] px-1.5 py-0.5 rounded bg-sand border border-border-gray text-graphite"
            >
              {{ rebased && rebaseBasePeriod ? `${rebaseBasePeriod} = 100` : '100' }}
            </span>
          </label>

          <!-- Opt-in 2-Line Conditional Spread Shading -->
          <label
            v-if="canSpreadFill"
            :title="spreadFillLabel"
            :class="[
              'flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border text-[12px] transition select-none cursor-pointer bg-white',
              spreadFillActive
                ? 'border-black text-black'
                : 'border-border-gray text-charcoal hover:border-smoke',
            ]"
          >
            <div class="flex items-center gap-2 min-w-0">
              <input
                type="checkbox"
                :checked="spreadFillActive"
                @change="toggleSpreadFill"
                class="accent-black shrink-0"
              />
              <span class="truncate font-medium">{{ spreadFillLabel }}</span>
            </div>
            <span
              class="shrink-0 inline-flex items-center gap-1 font-mono text-[10px] px-1.5 py-0.5 rounded bg-sand border border-border-gray text-graphite"
            >
              <span class="inline-block w-2 h-2 rounded-xs bg-chart-emerald/75"></span>
              <span class="inline-block w-2 h-2 rounded-xs bg-chart-vermilion/75"></span>
              A−B
            </span>
          </label>

          <label
            v-for="layer in availableLayers"
            :key="layer.layer_id"
            :title="
              !isLayerEnabled(layer)
                ? formatDisabledReason(layer.disabled_reason)
                : layer.y_axis_index === 1
                  ? 'Right axis (mutually exclusive with other right-axis layers)'
                  : layer.label
            "
            :class="[
              'flex items-start justify-between gap-2 px-2.5 py-1.5 rounded-md border text-[12px] transition select-none',
              !isLayerEnabled(layer)
                ? 'opacity-50 cursor-not-allowed bg-sand/60 border-border-gray text-stone-gray'
                : activeSet.has(layer.layer_id)
                  ? 'cursor-pointer bg-white border-black text-black'
                  : 'cursor-pointer bg-white border-border-gray text-charcoal hover:border-smoke',
            ]"
          >
            <div class="flex items-center gap-2 min-w-0">
              <input
                type="checkbox"
                :checked="isLayerEnabled(layer) && activeSet.has(layer.layer_id)"
                :disabled="!isLayerEnabled(layer)"
                @change="toggleLayer(layer)"
                class="accent-black shrink-0"
              />
              <span class="truncate font-medium">{{ layer.label }}</span>
              <span
                v-if="layer.y_axis_index === 1"
                class="shrink-0 font-mono text-[10px] px-1.5 py-0.25 rounded bg-sand border border-border-gray text-stone-gray"
              >
                R-axis
              </span>
            </div>

            <span
              v-if="!isLayerEnabled(layer)"
              class="shrink-0 text-[11px] text-stone-gray font-mono"
            >
              {{ formatDisabledReason(layer.disabled_reason) }}
            </span>
          </label>
        </div>
      </div>
    </div>
  </div>

  <!-- Default Horizontal Bar Layout (used in Lightbox Modal) -->
  <div v-else ref="controlRootEl" class="relative flex flex-col gap-2">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-1.5">
        <AppButton
          v-if="hasAnyLayerToggle"
          variant="compact"
          :aria-expanded="isOpen"
          @click.stop="isOpen = !isOpen"
          class="!px-2.5 !py-1 !text-[11px] gap-1.5"
        >
          <span>Layers ({{ activeCount }})</span>
          <span class="text-[10px] text-stone-gray" aria-hidden="true">
            {{ isOpen ? '▲' : '▼' }}
          </span>
        </AppButton>

        <button
          v-if="canCues && renderEngine === 'echarts'"
          type="button"
          :aria-pressed="cuesActive"
          @click="emit('update:cuesActive', !cuesActive)"
          :class="[
            'px-2 py-1 rounded-[3px] border font-mono text-[11px] font-medium transition-colors cursor-pointer',
            cuesActive
              ? 'bg-black border-black text-white'
              : 'bg-white border-border-gray text-charcoal hover:border-smoke',
          ]"
        >
          Cues
        </button>

        <div v-if="activeDiagnosticCount > 0" class="flex flex-wrap items-center gap-1">
          <span
            v-for="layer in availableLayers.filter(
              (l) => isLayerEnabled(l) && activeSet.has(l.layer_id),
            )"
            :key="layer.layer_id"
            class="px-2 py-0.5 rounded-full bg-sand border border-border-gray text-[11px] text-graphite"
          >
            {{ layer.label }}
          </span>
        </div>
      </div>

      <div v-if="canUsePlot || canHorizonZoom" class="ml-auto flex flex-wrap items-center gap-1.5">
        <!-- Engine Switcher Pill: ECharts | Plot SVG -->
        <div
          v-if="canUsePlot"
          role="group"
          aria-label="Chart render engine"
          class="inline-flex items-center rounded-md border border-border-gray bg-sand p-0.5"
        >
          <button
            type="button"
            :aria-pressed="renderEngine === 'echarts'"
            @click="emit('update:renderEngine', 'echarts')"
            :class="[
              'px-1.5 py-0.5 rounded font-mono text-[10px] font-medium transition cursor-pointer border-none',
              renderEngine === 'echarts'
                ? 'bg-white text-black shadow-2xs'
                : 'bg-transparent text-stone-gray hover:text-black',
            ]"
          >
            ECharts
          </button>
          <button
            type="button"
            :aria-pressed="renderEngine === 'plot'"
            @click="emit('update:renderEngine', 'plot')"
            :class="[
              'px-1.5 py-0.5 rounded font-mono text-[10px] font-medium transition cursor-pointer border-none',
              renderEngine === 'plot'
                ? 'bg-white text-black shadow-2xs'
                : 'bg-transparent text-stone-gray hover:text-black',
            ]"
          >
            Plot SVG
          </button>
        </div>

        <!-- Timeline Quick-Zoom Pills: 5Y | 10Y | Max -->
        <div
          v-if="canHorizonZoom"
          role="group"
          aria-label="Chart time horizon"
          class="inline-flex items-center rounded-md border border-border-gray bg-sand p-0.5"
        >
          <button
            v-for="h in horizonPresets"
            :key="h"
            type="button"
            :aria-pressed="horizon === h"
            @click="emit('update:horizon', h)"
            :class="[
              'px-1.5 py-0.5 rounded font-mono text-[10.5px] font-medium transition cursor-pointer border-none',
              horizon === h
                ? 'bg-white text-black shadow-2xs'
                : 'bg-transparent text-stone-gray hover:text-black',
            ]"
          >
            {{ h === 'MAX' ? 'Max' : h }}
          </button>
        </div>
      </div>
    </div>

    <div
      v-if="isOpen && hasAnyLayerToggle"
      @click.stop
      class="absolute left-0 sm:left-auto sm:right-0 top-full mt-1.5 z-50 w-[300px] sm:w-[330px] max-h-[65vh] overflow-y-auto p-3 rounded-[3px] bg-white border border-silver shadow-lg flex flex-col gap-3"
    >
      <div class="flex items-center justify-between gap-2 pb-1.5 border-b border-light-gray">
        <span class="font-mono text-[10px] uppercase tracking-[0.08em] text-stone-gray font-semibold">
          Layers ({{ activeCount }})
        </span>
        <button
          type="button"
          aria-label="Close layers menu"
          @click="isOpen = false"
          class="w-5 h-5 inline-flex items-center justify-center rounded bg-transparent border-none text-stone-gray opacity-60 hover:opacity-100 hover:text-black transition cursor-pointer"
        >
          <svg
            aria-hidden="true"
            width="11"
            height="11"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
          >
            <path d="M4 4l8 8" />
            <path d="M12 4l-8 8" />
          </svg>
        </button>
      </div>
      <!-- 1-click Presets -->
      <div v-if="availableLayers.length > 0" class="flex flex-col gap-1.5">
        <span class="text-[10px] uppercase tracking-[0.08em] text-stone-gray font-medium">
          Presets
        </span>
        <div class="flex flex-wrap items-center gap-1.5">
          <AppBadge
            :variant="activePreset === 'clean' ? 'selected' : 'suggestion'"
            clickable
            @click="applyClean"
          >
            Clean
          </AppBadge>

          <AppBadge
            :variant="activePreset === 'dispersion' ? 'selected' : 'suggestion'"
            clickable
            :class="dispersionLayerIds.length === 0 ? 'opacity-50 !cursor-not-allowed' : ''"
            :title="
              dispersionLayerIds.length === 0
                ? 'No dispersion layers available for this chart'
                : 'Show primary series with dispersion bands and reference levels'
            "
            @click="applyDispersion"
          >
            Dispersion
          </AppBadge>

          <AppBadge
            :variant="activePreset === 'dual_view' ? 'selected' : 'suggestion'"
            clickable
            :class="!hasPanelGroupSibling ? 'opacity-50 !cursor-not-allowed' : ''"
            :title="
              !hasPanelGroupSibling
                ? 'Requires a linked Dual-View stationary panel'
                : 'Show structural breaks and highlight linked stationary panel'
            "
            @click="applyStationarityDualView"
          >
            Stationarity Dual-View
          </AppBadge>

          <AppBadge
            :variant="activePreset === 'vol_drawdown' ? 'selected' : 'suggestion'"
            clickable
            :class="volDrawdownLayerIds.length === 0 ? 'opacity-50 !cursor-not-allowed' : ''"
            :title="
              volDrawdownLayerIds.length === 0
                ? 'Volatility / drawdown unavailable for this chart'
                : 'Show volatility or drawdown on right axis'
            "
            @click="applyVolDrawdown"
          >
            Vol &amp; Drawdown
          </AppBadge>

          <AppBadge
            :variant="activePreset === 'full' ? 'selected' : 'suggestion'"
            clickable
            :class="fullDiagnosticsLayerIds.length === 0 ? 'opacity-50 !cursor-not-allowed' : ''"
            :title="
              fullDiagnosticsLayerIds.length === 0
                ? 'No compatible diagnostic layers available'
                : 'Enable all compatible diagnostic layers'
            "
            @click="applyFullDiagnostics"
          >
            Full Diagnostics
          </AppBadge>
        </div>
      </div>

      <!-- Individual Layer Toggles -->
      <div
        v-if="hasAnyLayerToggle"
        :class="[
          'flex flex-col gap-1.5',
          availableLayers.length > 0 ? 'border-t border-light-gray pt-2.5' : '',
        ]"
      >
        <span class="text-[10px] uppercase tracking-[0.08em] text-stone-gray font-medium">
          Visual &amp; diagnostic layers
        </span>
        <div class="flex flex-col gap-1.5">
          <!-- Opt-in Rebase to 100 at Window Start -->
          <label
            v-if="canRebase"
            title="Rebase positive level/index series to 100 at visible window start"
            :class="[
              'flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border text-[12px] transition select-none cursor-pointer bg-white',
              rebased
                ? 'border-black text-black'
                : 'border-border-gray text-charcoal hover:border-smoke',
            ]"
          >
            <div class="flex items-center gap-2 min-w-0">
              <input
                type="checkbox"
                :checked="rebased"
                @change="toggleRebase"
                class="accent-black shrink-0"
              />
              <span class="truncate font-medium">Rebase to 100 (window start)</span>
            </div>
            <span
              class="shrink-0 font-mono text-[10px] px-1.5 py-0.5 rounded bg-sand border border-border-gray text-graphite"
            >
              {{ rebased && rebaseBasePeriod ? `${rebaseBasePeriod} = 100` : '100' }}
            </span>
          </label>

          <!-- Opt-in 2-Line Conditional Spread Shading -->
          <label
            v-if="canSpreadFill"
            :title="spreadFillLabel"
            :class="[
              'flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border text-[12px] transition select-none cursor-pointer bg-white',
              spreadFillActive
                ? 'border-black text-black'
                : 'border-border-gray text-charcoal hover:border-smoke',
            ]"
          >
            <div class="flex items-center gap-2 min-w-0">
              <input
                type="checkbox"
                :checked="spreadFillActive"
                @change="toggleSpreadFill"
                class="accent-black shrink-0"
              />
              <span class="truncate font-medium">{{ spreadFillLabel }}</span>
            </div>
            <span
              class="shrink-0 inline-flex items-center gap-1 font-mono text-[10px] px-1.5 py-0.5 rounded bg-sand border border-border-gray text-graphite"
            >
              <span class="inline-block w-2 h-2 rounded-xs bg-chart-emerald/75"></span>
              <span class="inline-block w-2 h-2 rounded-xs bg-chart-vermilion/75"></span>
              A−B
            </span>
          </label>

          <label
            v-for="layer in availableLayers"
            :key="layer.layer_id"
            :title="
              !isLayerEnabled(layer)
                ? formatDisabledReason(layer.disabled_reason)
                : layer.y_axis_index === 1
                  ? 'Right axis (mutually exclusive with other right-axis layers)'
                  : layer.label
            "
            :class="[
              'flex items-start justify-between gap-2 px-2.5 py-1.5 rounded-md border text-[12px] transition select-none',
              !isLayerEnabled(layer)
                ? 'opacity-50 cursor-not-allowed bg-sand/60 border-border-gray text-stone-gray'
                : activeSet.has(layer.layer_id)
                  ? 'cursor-pointer bg-white border-black text-black'
                  : 'cursor-pointer bg-white border-border-gray text-charcoal hover:border-smoke',
            ]"
          >
            <div class="flex items-center gap-2 min-w-0">
              <input
                type="checkbox"
                :checked="isLayerEnabled(layer) && activeSet.has(layer.layer_id)"
                :disabled="!isLayerEnabled(layer)"
                @change="toggleLayer(layer)"
                class="accent-black shrink-0"
              />
              <span class="truncate font-medium">{{ layer.label }}</span>
              <span
                v-if="layer.y_axis_index === 1"
                class="shrink-0 font-mono text-[10px] px-1.5 py-0.25 rounded bg-sand border border-border-gray text-stone-gray"
              >
                R-axis
              </span>
            </div>

            <span
              v-if="!isLayerEnabled(layer)"
              class="shrink-0 text-[11px] text-stone-gray font-mono"
            >
              {{ formatDisabledReason(layer.disabled_reason) }}
            </span>
          </label>
        </div>
      </div>
    </div>
  </div>
</template>
