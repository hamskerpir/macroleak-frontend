<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import AppBadge, { type AppBadgeTone } from '@/components/AppBadge.vue'
import AppButton from '@/components/AppButton.vue'
import LabChartCard from '@/components/LabChartCard.vue'
import AppCard from '@/components/ui/AppCard.vue'
import AppFilterInput from '@/components/ui/AppFilterInput.vue'
import AppOptionGroup, { type AppOptionItem } from '@/components/ui/AppOptionGroup.vue'
import AppSelect, { type AppSelectGroup } from '@/components/ui/AppSelect.vue'
import AppUpdatingStage from '@/components/ui/AppUpdatingStage.vue'
import {
  SOVEREIGN_COUNTRIES,
  SOVEREIGN_COUNTRY_GROUPS,
  isPlaybookHorizonCode,
  isSovereignCountryCode,
  type PlaybookHorizonCode,
  type PlaybookLanguage,
  type SovereignCountryCode,
} from '@/api/playbooks'
import { fetchReferenceCatalog, type ReferenceConceptInfo } from '@/api/reference'
import {
  PEER_BASKET_PRESETS,
  fetchSovereignDossier,
  runPanelCompare,
  type PanelCompareResponse,
  type PeerBasketPreset,
  type SovereignDossierResponse,
  type SovereignPillarScore,
  type TradePartnerShare,
} from '@/api/sovereigns'
import { buildConceptSelectGroups } from '@/constants/fallbackConcepts'
import { formatPValue, resolvePValueHeatmapClass } from '@/utils/diagnosticsFormat'

type CountrySubTab = 'scorecard' | 'quadrants' | 'trade' | 'compare'

const route = useRoute()
const router = useRouter()

const parseQueryCountry = (): SovereignCountryCode => {
  const raw = typeof route.query.country === 'string' ? route.query.country.trim().toUpperCase() : ''
  return isSovereignCountryCode(raw) ? raw : 'CZ'
}

const parseQueryHorizon = (): PlaybookHorizonCode => {
  const raw = typeof route.query.horizon === 'string' ? route.query.horizon.trim().toLowerCase() : ''
  return isPlaybookHorizonCode(raw) ? raw : '15y'
}

const focusCountry = ref<SovereignCountryCode>(parseQueryCountry())
const activePresetId = ref<string>('cee')
const peers = ref<SovereignCountryCode[]>(
  ['PL', 'HU', 'SK', 'DE', 'EA'].filter((c): c is SovereignCountryCode => c !== focusCountry.value),
)
const horizon = ref<PlaybookHorizonCode>(parseQueryHorizon())
const lang = ref<PlaybookLanguage>('en')
const activeTab = ref<CountrySubTab>('scorecard')

const peerPopoverOpen = ref(false)
const peerPopoverEl = ref<HTMLElement | null>(null)

const dossier = ref<SovereignDossierResponse | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)
let dossierAbortController: AbortController | null = null

const pythonCopied = ref(false)
let pythonTimer: ReturnType<typeof setTimeout> | null = null

// Block D: Custom Concept Compare state
const catalogConcepts = ref<ReferenceConceptInfo[]>([])
const conceptFilter = ref('')
const compareConceptId = ref<string>('real_gdp_yoy')
const compareTransform = ref<string>('level')
const compareLoading = ref(false)
const compareError = ref<string | null>(null)
const compareResult = ref<PanelCompareResponse | null>(null)
let compareAbortController: AbortController | null = null
const comparePythonCopied = ref(false)
let comparePythonTimer: ReturnType<typeof setTimeout> | null = null

const isRu = computed(() => lang.value === 'ru')

const horizonOptions: ReadonlyArray<AppOptionItem> = [
  { value: '5y', label: '5Y' },
  { value: '10y', label: '10Y' },
  { value: '15y', label: '15Y' },
  { value: 'max', label: 'Max' },
]

const langOptions: ReadonlyArray<AppOptionItem> = [
  { value: 'en', label: 'EN' },
  { value: 'ru', label: 'RU' },
]

const compareTransformOptions: ReadonlyArray<AppOptionItem> = [
  { value: 'level', label: 'Level' },
  { value: 'pct_yoy', label: 'YoY %' },
  { value: 'diff', label: 'Δ Diff' },
  { value: 'log_diff', label: 'Log Δ' },
]

const countryNameByCode = computed(() => {
  const map = new Map<string, string>()
  for (const s of SOVEREIGN_COUNTRIES) {
    map.set(s.code, isRu.value ? s.nameRu : s.nameEn)
  }
  return map
})

const focusCountryName = computed<string>(
  () =>
    dossier.value?.country_name ||
    countryNameByCode.value.get(focusCountry.value) ||
    focusCountry.value,
)

const countrySelectGroups = computed<AppSelectGroup[]>(() =>
  SOVEREIGN_COUNTRY_GROUPS.map((grp) => ({
    id: grp.id,
    label: isRu.value ? grp.labelRu : grp.labelEn,
    options: grp.countries.map((c) => ({
      value: c.code,
      code: c.code,
      label: isRu.value ? c.nameRu : c.nameEn,
    })),
  })),
)

const conceptSelectGroups = computed<AppSelectGroup[]>(() =>
  buildConceptSelectGroups(catalogConcepts.value, conceptFilter.value),
)

const syncRouteQuery = (nextCountry: SovereignCountryCode, nextHorizon: PlaybookHorizonCode) => {
  const nextQuery = {
    ...route.query,
    country: nextCountry,
    horizon: nextHorizon,
  }
  void router.replace({ query: nextQuery })
}

const loadDossier = async () => {
  dossierAbortController?.abort()
  const ctrl = new AbortController()
  dossierAbortController = ctrl
  loading.value = true
  error.value = null
  try {
    const cleanPeers = peers.value.filter((p) => p !== focusCountry.value)
    const resp = await fetchSovereignDossier(
      {
        country: focusCountry.value,
        peers: cleanPeers,
        horizon: horizon.value,
        lang: lang.value,
      },
      ctrl.signal,
    )
    if (ctrl.signal.aborted) return
    dossier.value = resp
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    error.value =
      err instanceof Error && err.message
        ? err.message
        : 'Unable to load sovereign dossier from backend.'
  } finally {
    if (dossierAbortController === ctrl) {
      dossierAbortController = null
      loading.value = false
    }
  }
}

const executeCustomCompare = async () => {
  if (!compareConceptId.value || compareLoading.value) return
  compareAbortController?.abort()
  const ctrl = new AbortController()
  compareAbortController = ctrl
  compareLoading.value = true
  compareError.value = null
  try {
    const cleanPeers = peers.value.filter((p) => p !== focusCountry.value)
    const resp = await runPanelCompare(
      {
        concept_id: compareConceptId.value,
        country: focusCountry.value,
        peers: cleanPeers,
        horizon: horizon.value,
        transform: compareTransform.value,
        lang: lang.value,
      },
      ctrl.signal,
    )
    if (ctrl.signal.aborted) return
    compareResult.value = resp
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    compareError.value =
      err instanceof Error && err.message
        ? err.message
        : 'Custom panel concept comparison failed.'
  } finally {
    if (compareAbortController === ctrl) {
      compareAbortController = null
      compareLoading.value = false
    }
  }
}

const handleCountryChange = (val: string) => {
  if (!isSovereignCountryCode(val)) return
  focusCountry.value = val
  if (peers.value.includes(val)) {
    const filtered = peers.value.filter((p) => p !== val)
    if (filtered.length === 0) {
      const fallback: SovereignCountryCode = val === 'EA' ? 'DE' : 'EA'
      peers.value = [fallback]
    } else {
      peers.value = filtered
    }
  }
  syncRouteQuery(focusCountry.value, horizon.value)
  void loadDossier()
}

const handleHorizonChange = (val: string) => {
  if (!isPlaybookHorizonCode(val)) return
  horizon.value = val
  syncRouteQuery(focusCountry.value, horizon.value)
  void loadDossier()
}

const handleLangChange = (val: string) => {
  if (val !== 'en' && val !== 'ru') return
  lang.value = val
  void loadDossier()
}

const applyPeerPreset = (preset: PeerBasketPreset) => {
  activePresetId.value = preset.id
  const nextPeers = preset.codes.filter((c) => c !== focusCountry.value)
  if (nextPeers.length < 3 && focusCountry.value !== 'EA' && !nextPeers.includes('EA')) {
    nextPeers.push('EA')
  }
  if (nextPeers.length < 4 && focusCountry.value !== 'DE' && !nextPeers.includes('DE')) {
    nextPeers.push('DE')
  }
  peers.value = nextPeers
  void loadDossier()
}

const toggleCustomPeer = (code: SovereignCountryCode) => {
  if (code === focusCountry.value) return
  activePresetId.value = 'custom'
  if (peers.value.includes(code)) {
    if (peers.value.length <= 1) return
    peers.value = peers.value.filter((c) => c !== code)
  } else {
    peers.value = [...peers.value, code]
  }
}

const applyCustomPeersAndReload = () => {
  peerPopoverOpen.value = false
  void loadDossier()
}

const handleDocumentClick = (e: MouseEvent) => {
  if (!peerPopoverOpen.value) return
  const target = e.target as Node | null
  if (target && peerPopoverEl.value && !peerPopoverEl.value.contains(target)) {
    peerPopoverOpen.value = false
  }
}

const handleEscapeKey = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && peerPopoverOpen.value) {
    peerPopoverOpen.value = false
  }
}

const formatNum = (val: number | null | undefined, digits = 2): string => {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—'
  return val.toFixed(digits)
}

const formatSignedZ = (val: number | null | undefined): string => {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—'
  const prefix = val > 0 ? '+' : ''
  return `${prefix}${val.toFixed(2)}σ`
}

const zScoreTone = (
  z: number | null | undefined,
  polarity: SovereignPillarScore['polarity'] = 'neutral',
): AppBadgeTone => {
  if (typeof z !== 'number' || !Number.isFinite(z)) return 'neutral'
  const abs = Math.abs(z)
  if (abs < 1.0) return 'neutral'
  if (polarity === 'higher_good') {
    return z >= 1.0 ? 'positive' : z <= -1.5 ? 'negative' : 'warning'
  }
  if (polarity === 'lower_good') {
    return z <= -1.0 ? 'positive' : z >= 1.5 ? 'negative' : 'warning'
  }
  return abs >= 2.0 ? 'negative' : 'warning'
}

const hhiRegimeTone = (regime: string | null | undefined, hhi: number | null): AppBadgeTone => {
  const r = (regime || '').toLowerCase()
  if (hhi === null || !Number.isFinite(hhi) || !r || r === 'unavailable' || r.includes('unavail')) {
    return 'neutral'
  }
  if (r.includes('high') || r.includes('concentrated') || hhi > 2500) {
    return 'negative'
  }
  if (r.includes('mod') || hhi >= 1500) {
    return 'warning'
  }
  return 'positive'
}

const resolvePartnerBalance = (p: TradePartnerShare): number | null => {
  if (typeof p.balance === 'number' && Number.isFinite(p.balance)) return p.balance
  if (typeof p.balance_usd_mn === 'number' && Number.isFinite(p.balance_usd_mn)) {
    return p.balance_usd_mn
  }
  return null
}

const copyDossierPython = async () => {
  const code = dossier.value?.python_snippet?.trim()
  if (!code || typeof navigator === 'undefined' || !navigator.clipboard) return
  try {
    await navigator.clipboard.writeText(code)
    pythonCopied.value = true
    if (pythonTimer) clearTimeout(pythonTimer)
    pythonTimer = setTimeout(() => {
      pythonCopied.value = false
    }, 1500)
  } catch {
    // Clipboard denied
  }
}

const copyComparePython = async () => {
  const code = compareResult.value?.python_snippet?.trim()
  if (!code || typeof navigator === 'undefined' || !navigator.clipboard) return
  try {
    await navigator.clipboard.writeText(code)
    comparePythonCopied.value = true
    if (comparePythonTimer) clearTimeout(comparePythonTimer)
    comparePythonTimer = setTimeout(() => {
      comparePythonCopied.value = false
    }, 1500)
  } catch {
    // Clipboard denied
  }
}

watch(
  () => route.query.country,
  (qCountry) => {
    if (typeof qCountry === 'string') {
      const upper = qCountry.trim().toUpperCase()
      if (isSovereignCountryCode(upper) && upper !== focusCountry.value) {
        focusCountry.value = upper
        peers.value = peers.value.filter((p) => p !== upper)
        void loadDossier()
      }
    }
  },
)

onMounted(() => {
  if (typeof window !== 'undefined') {
    window.addEventListener('click', handleDocumentClick, true)
    window.addEventListener('keydown', handleEscapeKey, true)
  }
  void loadDossier()
  void fetchReferenceCatalog()
    .then((resp) => {
      if (Array.isArray(resp.concepts) && resp.concepts.length > 0) {
        catalogConcepts.value = resp.concepts
      }
    })
    .catch(() => {
      // Fallback concepts remain active
    })
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('click', handleDocumentClick, true)
    window.removeEventListener('keydown', handleEscapeKey, true)
  }
  dossierAbortController?.abort()
  compareAbortController?.abort()
  if (pythonTimer) clearTimeout(pythonTimer)
  if (comparePythonTimer) clearTimeout(comparePythonTimer)
})
</script>

<template>
  <div class="min-h-full bg-canvas text-ink-primary font-sans select-text">
    <main class="max-w-[1360px] mx-auto px-4 sm:px-6 py-5 flex flex-col gap-4">
      <!-- Top Control Bar -->
      <AppCard as="section" ticks="top" class="px-4 py-3 flex flex-col gap-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-2.5">
            <AppBadge tone="accent">
              {{ focusCountry }}
            </AppBadge>
            <h1
              class="m-0 font-display font-semibold text-[18px] tracking-[-0.024em] text-ink-primary"
            >
              {{ focusCountryName }} · 360° Sovereign Dossier
            </h1>
            <span
              v-if="dossier?.generated_at"
              class="font-mono text-[10.5px] text-ink-muted tabular-nums"
            >
              N_peers={{ peers.length }} · {{ horizon.toUpperCase() }}
            </span>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <AppButton
              v-if="dossier?.python_snippet"
              variant="compact"
              :active="pythonCopied"
              class="!px-2.5 !py-1 font-mono !text-[11px]"
              @click="copyDossierPython"
            >
              {{ pythonCopied ? 'Copied ✓' : 'Copy Python' }}
            </AppButton>

            <RouterLink
              :to="{
                path: '/',
                query: { playbook: 'm0_regime_matrix', country: focusCountry },
              }"
              class="ml-btn ml-btn--secondary px-2.5 py-1 font-mono text-[11px] no-underline"
            >
              <span>Open M0 Matrix</span>
              <span aria-hidden="true">↗</span>
            </RouterLink>
          </div>
        </div>

        <!-- Selectors Row: Focus Sovereign | Peer Basket Presets + Popover | Horizon | Lang -->
        <div class="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-hairline">
          <div class="flex flex-wrap items-center gap-2.5">
            <div class="w-[215px]">
              <AppSelect
                :model-value="focusCountry"
                :groups="countrySelectGroups"
                aria-label="Focus sovereign economy"
                size="sm"
                panel-min-width="240px"
                @update:model-value="handleCountryChange"
              />
            </div>

            <!-- Regional Peer Basket Presets -->
            <div class="flex flex-wrap items-center gap-1">
              <AppButton
                v-for="preset in PEER_BASKET_PRESETS"
                :key="preset.id"
                variant="compact"
                :active="activePresetId === preset.id"
                class="!px-2 !py-1 font-mono !text-[10.5px]"
                :title="isRu ? preset.labelRu : preset.label"
                @click="applyPeerPreset(preset)"
              >
                {{ isRu ? preset.labelRu : preset.label }}
              </AppButton>

              <!-- Custom Multi-Peer Popover Trigger -->
              <div ref="peerPopoverEl" class="relative inline-flex">
                <AppButton
                  variant="compact"
                  :active="peerPopoverOpen || activePresetId === 'custom'"
                  class="!px-2.5 !py-1 font-mono !text-[10.5px]"
                  @click.stop="peerPopoverOpen = !peerPopoverOpen"
                >
                  Peers [{{ peers.length }}] ▾
                </AppButton>

                <div
                  v-if="peerPopoverOpen"
                  class="ml-popover absolute left-0 top-full mt-1 z-50 w-[330px] p-3 flex flex-col gap-2.5"
                  @click.stop
                >
                  <div class="flex items-center justify-between gap-2 border-b border-hairline pb-1.5">
                    <span
                      class="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-secondary"
                    >
                      Custom Peer Comparator Basket ({{ peers.length }})
                    </span>
                    <AppButton
                      variant="primary"
                      class="!px-2 !py-0.5 font-mono !text-[10.5px]"
                      @click="applyCustomPeersAndReload"
                    >
                      Apply
                    </AppButton>
                  </div>

                  <div
                    v-for="grp in SOVEREIGN_COUNTRY_GROUPS"
                    :key="grp.id"
                    class="flex flex-col gap-1"
                  >
                    <span class="font-mono text-[9.5px] uppercase tracking-[0.06em] text-ink-muted">
                      {{ isRu ? grp.labelRu : grp.labelEn }}
                    </span>
                    <div class="flex flex-wrap gap-1">
                      <AppBadge
                        v-for="c in grp.countries"
                        :key="c.code"
                        :variant="peers.includes(c.code) ? 'selected' : 'stamp'"
                        :tone="c.code === focusCountry ? 'accent' : 'neutral'"
                        :disabled="c.code === focusCountry"
                        clickable
                        :title="`${c.code} · ${isRu ? c.nameRu : c.nameEn}`"
                        @click="toggleCustomPeer(c.code)"
                      >
                        {{ c.code }}
                      </AppBadge>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Horizon & Language Option Groups -->
          <div class="flex flex-wrap items-center gap-3">
            <AppOptionGroup
              :model-value="horizon"
              :options="horizonOptions"
              aria-label="Sample horizon"
              size="sm"
              @update:model-value="handleHorizonChange"
            />
            <AppOptionGroup
              :model-value="lang"
              :options="langOptions"
              aria-label="Report language"
              size="sm"
              @update:model-value="handleLangChange"
            />
            <AppButton
              variant="secondary"
              :disabled="loading"
              class="!px-2.5 !py-1 font-mono !text-[11px]"
              @click="loadDossier"
            >
              {{ loading ? 'Loading…' : 'Refresh' }}
            </AppButton>
          </div>
        </div>

        <!-- Active Peer Strip -->
        <div class="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px] text-ink-muted">
          <span class="uppercase tracking-[0.06em] text-ink-secondary font-semibold">Focus:</span>
          <AppBadge tone="accent">{{ focusCountry }}</AppBadge>
          <span class="mx-1 text-hairline">│</span>
          <span class="uppercase tracking-[0.06em] text-ink-secondary font-semibold">
            Comparator Peers:
          </span>
          <AppBadge v-for="p in peers" :key="p" tone="neutral">
            {{ p }}
          </AppBadge>
        </div>
      </AppCard>

      <!-- Internal Broadsheet Sub-Navigation Tabs -->
      <AppCard ticks="none" class="px-4 py-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        <button
          type="button"
          :class="[
            'ml-nav-tab h-10 px-3 text-[13px]',
            activeTab === 'scorecard' ? 'ml-nav-tab--active' : '',
          ]"
          @click="activeTab = 'scorecard'"
        >
          360° Scorecard &amp; Corridors
        </button>
        <button
          type="button"
          :class="[
            'ml-nav-tab h-10 px-3 text-[13px]',
            activeTab === 'quadrants' ? 'ml-nav-tab--active' : '',
          ]"
          @click="activeTab = 'quadrants'"
        >
          Phase Quadrants &amp; Convergence
        </button>
        <button
          type="button"
          :class="[
            'ml-nav-tab h-10 px-3 text-[13px]',
            activeTab === 'trade' ? 'ml-nav-tab--active' : '',
          ]"
          @click="activeTab = 'trade'"
        >
          Bilateral Trade &amp; GVC
        </button>
        <button
          type="button"
          :class="[
            'ml-nav-tab h-10 px-3 text-[13px]',
            activeTab === 'compare' ? 'ml-nav-tab--active' : '',
          ]"
          @click="activeTab = 'compare'"
        >
          Custom Concept Compare
        </button>
      </AppCard>

      <!-- Error Banner -->
      <div v-if="error && activeTab !== 'compare'" role="alert" class="ml-alert px-4 py-2.5 text-[12.5px]">
        {{ error }}
      </div>

      <!-- Loading Skeleton Notice -->
      <AppCard
        v-if="loading && !dossier && activeTab !== 'compare'"
        ticks="top"
        class="px-5 py-10 text-center font-mono text-[12px] text-ink-muted"
      >
        Computing 0-LLM 360° Sovereign Dossier, IQR peer corridors, and convergence diagnostics for
        {{ focusCountry }}…
      </AppCard>

      <AppUpdatingStage
        v-if="activeTab !== 'compare' && dossier"
        :loading="loading"
        :label="`Updating ${focusCountry} sovereign dossier…`"
      >
      <!-- =================================================================
           BLOCK A: 360° Scorecard & Peer Corridors
           ================================================================= -->
      <template v-if="activeTab === 'scorecard' && dossier">
        <AppCard as="section" ticks="all" class="p-4 flex flex-col gap-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                class="m-0 font-sans text-[15px] font-semibold tracking-[-0.02em] text-ink-primary"
              >
                6-Pillar Macro Regime Scorecard —
                <span class="font-mono text-accent-text">{{ dossier.country }}</span>
                vs. Peer Basket
              </h2>
              <p class="m-0 text-[12px] text-ink-secondary">
                10Y trailing robust Median/MAD temporal standardization paired with cross-sectional
                peer IQR quantiles [P25..P75].
              </p>
            </div>
            <AppBadge tone="accent">
              FOCUS: {{ dossier.country }}
            </AppBadge>
          </div>

          <div class="overflow-x-auto">
            <table class="ml-table tabular-nums">
              <thead>
                <tr>
                  <th>Pillar</th>
                  <th class="text-right">Latest (Period)</th>
                  <th class="text-right">Peer Median [P25..P75]</th>
                  <th class="text-right">Temporal MAD Z</th>
                  <th class="text-right">Cross-Sect MAD Z</th>
                  <th class="text-center">Rank k/N</th>
                  <th class="text-right">Drilldown</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="pillar in dossier.pillars" :key="pillar.pillar_id">
                  <td>
                    <div class="font-semibold text-ink-primary">{{ pillar.label }}</div>
                    <div class="font-mono text-[10.5px] text-ink-muted">
                      {{ pillar.concept_id }} · {{ pillar.unit }}
                    </div>
                  </td>

                  <td class="text-right font-mono text-[12px] text-ink-primary whitespace-nowrap">
                    <span class="font-semibold">{{ formatNum(pillar.latest_value) }}</span>
                    <span class="text-ink-muted text-[10.5px] ml-1">{{ pillar.unit }}</span>
                    <div v-if="pillar.latest_period" class="text-[10px] text-ink-muted">
                      {{ pillar.latest_period }}
                    </div>
                  </td>

                  <td class="text-right font-mono text-[11.5px] text-ink-secondary whitespace-nowrap">
                    <span class="text-ink-primary font-medium">
                      {{ formatNum(pillar.peer_median) }}
                    </span>
                    <span class="text-ink-muted ml-1">
                      [{{ formatNum(pillar.peer_p25) }} .. {{ formatNum(pillar.peer_p75) }}]
                    </span>
                  </td>

                  <td class="text-right font-mono text-[11.5px] whitespace-nowrap">
                    <div class="inline-flex items-center justify-end gap-1.5">
                      <AppBadge
                        v-if="pillar.temporal_is_flat"
                        tone="warning"
                        title="Zero-MAD flat window detected (ZIRP / peg scale guard active)"
                      >
                        FLAT
                      </AppBadge>
                      <AppBadge :tone="zScoreTone(pillar.temporal_mad_z, pillar.polarity)">
                        {{ formatSignedZ(pillar.temporal_mad_z) }}
                      </AppBadge>
                    </div>
                  </td>

                  <td class="text-right font-mono text-[11.5px] whitespace-nowrap">
                    <AppBadge
                      v-if="pillar.cross_sectional_mad_z !== null"
                      :tone="zScoreTone(pillar.cross_sectional_mad_z, pillar.polarity)"
                    >
                      {{ formatSignedZ(pillar.cross_sectional_mad_z) }}
                    </AppBadge>
                    <span
                      v-else
                      class="text-[10.5px] text-ink-muted"
                      title="Cross-sectional MAD Z-score suppressed when effective peer sample N < 5"
                    >
                      N&lt;5 guard
                    </span>
                  </td>

                  <td class="text-center font-mono text-[11.5px] whitespace-nowrap">
                    <AppBadge v-if="pillar.peer_rank !== null" tone="accent">
                      {{ dossier.country }} #{{ pillar.peer_rank }}/{{ pillar.peer_count }}
                    </AppBadge>
                    <span v-else class="text-ink-muted">—</span>
                  </td>

                  <td class="text-right whitespace-nowrap">
                    <RouterLink
                      :to="{
                        path: '/',
                        query: { playbook: pillar.playbook_id, country: dossier.country },
                      }"
                      class="inline-flex items-center gap-1 px-2 py-0.5 border border-hairline bg-subtle hover:border-accent hover:text-accent-text font-mono text-[10.5px] font-semibold text-ink-primary no-underline transition-colors"
                    >
                      <span>Drilldown</span>
                      <span aria-hidden="true">↗</span>
                    </RouterLink>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </AppCard>

        <!-- Peer Corridor Charts Grid -->
        <div
          v-if="dossier.peer_corridor_charts.length > 0"
          class="grid grid-cols-1 lg:grid-cols-2 gap-4"
        >
          <LabChartCard
            v-for="(ch, idx) in dossier.peer_corridor_charts"
            :key="ch.id || `corridor-${idx}`"
            :chart="ch"
            :figure-index="idx + 1"
            :report-id="`sovereign_${dossier.country}_${dossier.horizon}`"
            :report-title="`${dossier.country_name} Sovereign Dossier`"
            :country="dossier.country"
            :datasets="dossier.datasets"
            :fallback-python-snippet="dossier.python_snippet"
          />
        </div>
      </template>

      <!-- =================================================================
           BLOCK B: Phase Quadrants & Convergence
           ================================================================= -->
      <template v-if="activeTab === 'quadrants' && dossier">
        <div
          v-if="dossier.quadrants.length > 0"
          class="grid grid-cols-1 lg:grid-cols-3 gap-4"
        >
          <div
            v-for="(quad, qIdx) in dossier.quadrants"
            :key="quad.quadrant_id"
            class="flex flex-col gap-2"
          >
            <LabChartCard
              :chart="quad.chart"
              :figure-index="qIdx + 1"
              :report-id="`sovereign_quad_${dossier.country}`"
              :report-title="`${dossier.country_name} Phase Quadrant: ${quad.title}`"
              :country="dossier.country"
              :datasets="dossier.datasets"
              :fallback-python-snippet="dossier.python_snippet"
            />
          </div>
        </div>

        <!-- σ- and β-Convergence Diagnostics Card -->
        <AppCard as="section" ticks="all" class="p-4 flex flex-col gap-3.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                class="m-0 font-sans text-[15px] font-semibold tracking-[-0.02em] text-ink-primary"
              >
                Cross-Country σ- &amp; β-Convergence Diagnostics
              </h2>
              <p class="m-0 text-[12px] text-ink-secondary">
                Newey-West HAC cross-sectional dispersion trend (σ) and Barro–Sala-i-Martin HC3
                catch-up slope (β) across N={{ dossier.convergence.n_countries }} economies ({{
                  dossier.convergence.concept_id
                }}).
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-1.5">
              <AppBadge
                v-if="dossier.convergence.sigma_converging !== null"
                :tone="dossier.convergence.sigma_converging ? 'positive' : 'warning'"
              >
                {{
                  dossier.convergence.sigma_converging
                    ? 'σ-CONVERGING ✓'
                    : 'σ-DIVERGING / FLAT'
                }}
              </AppBadge>
              <AppBadge
                v-if="
                  dossier.convergence.sample_warning || dossier.convergence.n_countries < 6
                "
                tone="warning"
              >
                N={{ dossier.convergence.n_countries }} SMALL-SAMPLE GUARD
              </AppBadge>
            </div>
          </div>

          <div
            v-if="dossier.convergence.sample_warning"
            class="px-3 py-2 bg-subtle border-l-2 border-strong font-mono text-[11.5px] text-ink-secondary"
          >
            {{ dossier.convergence.sample_warning }}
          </div>

          <div class="overflow-x-auto">
            <table class="ml-table tabular-nums">
              <thead>
                <tr>
                  <th>Diagnostic</th>
                  <th class="text-right">Slope / Coef</th>
                  <th class="text-right">SE / HAC t</th>
                  <th class="text-right">p-Value</th>
                  <th class="text-right">Implied Half-Life</th>
                  <th>Econometric Reading</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td class="font-semibold text-ink-primary">
                    σ-Convergence (NW-HAC Dispersion Trend)
                  </td>
                  <td class="text-right font-mono text-[12px] text-ink-primary">
                    {{ formatNum(dossier.convergence.sigma_slope, 4) }}
                  </td>
                  <td class="text-right font-mono text-[11.5px] text-ink-secondary">
                    t = {{ formatNum(dossier.convergence.sigma_hac_t, 2) }}
                  </td>
                  <td
                    :class="[
                      'text-right text-[11.5px]',
                      resolvePValueHeatmapClass(dossier.convergence.sigma_p_value, 'significance'),
                    ]"
                  >
                    {{ formatPValue(dossier.convergence.sigma_p_value) }}
                  </td>
                  <td class="text-right font-mono text-[11.5px] text-ink-muted">—</td>
                  <td class="text-[12px] text-ink-secondary">
                    Negative slope (p &lt; 0.05) indicates narrowing cross-country dispersion over
                    time.
                  </td>
                </tr>
                <tr>
                  <td class="font-semibold text-ink-primary">
                    β-Convergence (Barro–Sala-i-Martin HC3)
                  </td>
                  <td class="text-right font-mono text-[12px] text-ink-primary">
                    {{
                      dossier.convergence.beta_coef !== null
                        ? formatNum(dossier.convergence.beta_coef, 4)
                        : 'Blocked (N<6)'
                    }}
                  </td>
                  <td class="text-right font-mono text-[11.5px] text-ink-secondary">
                    {{
                      dossier.convergence.beta_hc3_se !== null
                        ? `SE = ${formatNum(dossier.convergence.beta_hc3_se, 4)}`
                        : '—'
                    }}
                  </td>
                  <td
                    :class="[
                      'text-right text-[11.5px]',
                      dossier.convergence.beta_p_value !== null
                        ? resolvePValueHeatmapClass(
                            dossier.convergence.beta_p_value,
                            'significance',
                          )
                        : 'font-mono text-ink-muted',
                    ]"
                  >
                    {{
                      dossier.convergence.beta_p_value !== null
                        ? formatPValue(dossier.convergence.beta_p_value)
                        : 'N<6 guard'
                    }}
                  </td>
                  <td class="text-right font-mono text-[12px] text-ink-primary">
                    {{
                      dossier.convergence.half_life_years !== null
                        ? `${formatNum(dossier.convergence.half_life_years, 1)} yrs`
                        : '—'
                    }}
                  </td>
                  <td class="text-[12px] text-ink-secondary">
                    <template v-if="dossier.convergence.n_countries < 6">
                      Cross-sectional OLS HC3 blocked for N &lt; 6 sovereigns to prevent
                      over-fitted catch-up lines.
                    </template>
                    <template v-else>
                      β &lt; 0 (p &lt; 0.05) confirms faster growth among initially lower-level
                      peers.
                    </template>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <LabChartCard
            v-if="dossier.convergence.chart"
            :chart="dossier.convergence.chart"
            :figure-index="dossier.quadrants.length + 1"
            :report-id="`sovereign_conv_${dossier.country}`"
            :report-title="`${dossier.country_name} β-Convergence`"
            :country="dossier.country"
            :datasets="dossier.datasets"
            :fallback-python-snippet="dossier.python_snippet"
          />
        </AppCard>
      </template>

      <!-- =================================================================
           BLOCK C: Bilateral Trade & GVC
           ================================================================= -->
      <template v-if="activeTab === 'trade' && dossier">
        <!-- Summary Telemetry Strip -->
        <div class="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <AppCard ticks="top" class="p-3.5 flex flex-col gap-1.5">
            <span class="font-mono text-[10px] uppercase tracking-[0.07em] text-ink-muted">
              HHI Partner Concentration (0..10,000)
            </span>
            <div class="flex items-center justify-between gap-2">
              <span class="font-mono text-[20px] font-semibold text-ink-primary tabular-nums">
                {{
                  dossier.trade_gvc.hhi_index !== null
                    ? Math.round(dossier.trade_gvc.hhi_index).toLocaleString()
                    : '—'
                }}
              </span>
              <AppBadge
                :tone="
                  hhiRegimeTone(
                    dossier.trade_gvc.concentration_regime,
                    dossier.trade_gvc.hhi_index,
                  )
                "
              >
                {{ dossier.trade_gvc.concentration_regime || 'UNCLASSIFIED' }}
              </AppBadge>
            </div>
            <span class="font-mono text-[10.5px] text-ink-muted">
              Herfindahl-Hirschman bilateral export/trade concentration index
            </span>
          </AppCard>

          <AppCard ticks="top" class="p-3.5 flex flex-col gap-1.5">
            <span class="font-mono text-[10px] uppercase tracking-[0.07em] text-ink-muted">
              Trade Openness (% of GDP)
            </span>
            <div class="flex items-baseline gap-2">
              <span class="font-mono text-[20px] font-semibold text-ink-primary tabular-nums">
                {{
                  dossier.trade_gvc.trade_openness_pct_gdp !== null
                    ? `${formatNum(dossier.trade_gvc.trade_openness_pct_gdp, 1)}%`
                    : '—'
                }}
              </span>
              <span class="font-mono text-[11px] text-ink-muted">(Exports + Imports) / GDP</span>
            </div>
            <span class="font-mono text-[10.5px] text-ink-muted">
              Gross goods &amp; services GVC integration intensity
            </span>
          </AppCard>

          <AppCard ticks="top" class="p-3.5 flex flex-col gap-1.5">
            <span class="font-mono text-[10px] uppercase tracking-[0.07em] text-ink-muted">
              Upstream Bilateral Connector
            </span>
            <div class="flex items-center justify-between gap-2">
              <span class="font-mono text-[14px] font-semibold text-accent-text">
                {{ dossier.trade_gvc.source || 'imf:DOT / eurostat:ext_lt_intratrd' }}
              </span>
              <AppBadge v-if="dossier.trade_gvc.period" tone="neutral">
                {{ dossier.trade_gvc.period }}
              </AppBadge>
            </div>
            <span class="font-mono text-[10.5px] text-ink-muted">
              Direction of Trade Statistics / Intra- &amp; Extra-EU Trade
            </span>
          </AppCard>
        </div>

        <!-- Top Trading Partners Table -->
        <AppCard as="section" ticks="all" class="p-4 flex flex-col gap-3">
          <h2 class="m-0 font-sans text-[15px] font-semibold tracking-[-0.02em] text-ink-primary">
            Top Bilateral Trading Partners &amp; GVC Hub Exposure
          </h2>

          <div v-if="dossier.trade_gvc.top_partners.length > 0" class="overflow-x-auto">
            <table class="ml-table tabular-nums">
              <thead>
                <tr>
                  <th>Partner</th>
                  <th class="text-right">Export Share %</th>
                  <th class="text-right">Import Share %</th>
                  <th class="text-right">Bilateral Balance</th>
                  <th class="text-right">Hub Elasticity</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(partner, pIdx) in dossier.trade_gvc.top_partners"
                  :key="`${partner.partner}-${pIdx}`"
                >
                  <td class="whitespace-nowrap">
                    <span class="font-mono font-semibold text-accent-text mr-2">
                      {{ partner.partner }}
                    </span>
                    <span class="text-ink-primary">
                      {{
                        partner.partner_name ||
                        countryNameByCode.get(partner.partner) ||
                        partner.partner
                      }}
                    </span>
                  </td>
                  <td class="text-right font-mono text-[12px] text-ink-primary">
                    {{
                      partner.export_share_pct !== null
                        ? `${formatNum(partner.export_share_pct, 1)}%`
                        : '—'
                    }}
                  </td>
                  <td class="text-right font-mono text-[12px] text-ink-primary">
                    {{
                      partner.import_share_pct !== null
                        ? `${formatNum(partner.import_share_pct, 1)}%`
                        : '—'
                    }}
                  </td>
                  <td
                    :class="[
                      'text-right font-mono text-[12px]',
                      (resolvePartnerBalance(partner) ?? 0) > 0
                        ? 'text-positive'
                        : (resolvePartnerBalance(partner) ?? 0) < 0
                          ? 'text-negative'
                          : 'text-ink-secondary',
                    ]"
                  >
                    {{
                      resolvePartnerBalance(partner) !== null
                        ? formatNum(resolvePartnerBalance(partner), 1)
                        : '—'
                    }}
                  </td>
                  <td class="text-right font-mono text-[12px] text-ink-secondary">
                    {{
                      partner.hub_elasticity !== null && partner.hub_elasticity !== undefined
                        ? formatNum(partner.hub_elasticity, 2)
                        : '—'
                    }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="m-0 font-mono text-[11.5px] text-ink-muted">
            No bilateral partner rows returned for {{ dossier.country }}.
          </p>
        </AppCard>

        <LabChartCard
          v-if="dossier.trade_gvc.chart"
          :chart="dossier.trade_gvc.chart"
          :figure-index="1"
          :report-id="`sovereign_trade_${dossier.country}`"
          :report-title="`${dossier.country_name} Bilateral Trade Structure`"
          :country="dossier.country"
          :datasets="dossier.datasets"
          :fallback-python-snippet="dossier.python_snippet"
        />

        <!-- CIF/FOB & Valuation Methodology Notes (Source Serif 4) -->
        <AppCard ticks="top" class="px-4 py-3 flex flex-col gap-1.5">
          <span
            class="font-mono text-[10px] font-semibold uppercase tracking-[0.07em] text-ink-secondary"
          >
            Bilateral Accounting &amp; CIF/FOB Valuation Notes
          </span>
          <div class="font-serif text-[13px] leading-relaxed text-ink-secondary flex flex-col gap-1">
            <template v-if="dossier.trade_gvc.notes.length > 0">
              <p
                v-for="(note, nIdx) in dossier.trade_gvc.notes"
                :key="`trade-note-${nIdx}`"
                class="m-0"
              >
                {{ note }}
              </p>
            </template>
            <p v-else class="m-0">
              Merchandise exports are valued FOB (Free on Board) while imports are recorded CIF
              (Cost, Insurance, and Freight) in IMF Direction of Trade (`imf:DOT`) and Eurostat
              (`eurostat:ext_lt_intratrd`), creating normal bilateral mirror asymmetries and
              Rotterdam/Antwerp re-export hub effects.
            </p>
          </div>
        </AppCard>
      </template>
      </AppUpdatingStage>

      <!-- =================================================================
           BLOCK D: Custom Concept Compare
           ================================================================= -->
      <template v-if="activeTab === 'compare'">
        <AppCard as="section" ticks="top" class="p-4 flex flex-col gap-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                class="m-0 font-sans text-[15px] font-semibold tracking-[-0.02em] text-ink-primary"
              >
                On-Demand Canonical Concept Panel Comparator
              </h2>
              <p class="m-0 text-[12px] text-ink-secondary">
                Project any canonical macro series across
                <span class="font-mono font-semibold text-accent-text">{{ focusCountry }}</span> and
                active comparator basket ({{ peers.join(' · ') }}) with IQR corridor &amp;
                cross-sectional MAD Z-scores.
              </p>
            </div>

            <AppButton
              v-if="compareResult?.python_snippet"
              variant="compact"
              :active="comparePythonCopied"
              class="!px-2.5 !py-1 font-mono !text-[11px]"
              @click="copyComparePython"
            >
              {{ comparePythonCopied ? 'Copied ✓' : 'Copy Python' }}
            </AppButton>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
            <div class="md:col-span-3">
              <label
                class="block font-mono text-[10px] uppercase tracking-[0.06em] text-ink-muted mb-1"
              >
                Filter Catalog
              </label>
              <AppFilterInput
                v-model="conceptFilter"
                placeholder="Filter concepts…"
                aria-label="Filter canonical concepts"
              />
            </div>

            <div class="md:col-span-5">
              <label
                class="block font-mono text-[10px] uppercase tracking-[0.06em] text-ink-muted mb-1"
              >
                Canonical Concept ({{ catalogConcepts.length || '24+' }} available)
              </label>
              <AppSelect
                v-model="compareConceptId"
                :groups="conceptSelectGroups"
                aria-label="Canonical concept to compare"
                panel-min-width="340px"
              />
            </div>

            <div class="md:col-span-2">
              <label
                class="block font-mono text-[10px] uppercase tracking-[0.06em] text-ink-muted mb-1"
              >
                Transform
              </label>
              <AppOptionGroup
                :model-value="compareTransform"
                :options="compareTransformOptions"
                size="xs"
                full-width
                aria-label="Series transform"
                @update:model-value="(v) => (compareTransform = v)"
              />
            </div>

            <div class="md:col-span-2 flex justify-end">
              <AppButton
                variant="primary"
                :disabled="compareLoading || !compareConceptId"
                class="w-full font-mono !text-[11.5px]"
                @click="executeCustomCompare"
              >
                {{ compareLoading ? 'Running…' : 'Compare Panel' }}
              </AppButton>
            </div>
          </div>

          <div v-if="compareError" role="alert" class="ml-alert px-3.5 py-2 text-[12px]">
            {{ compareError }}
          </div>
        </AppCard>

        <AppUpdatingStage
          v-if="compareResult"
          :loading="compareLoading"
          label="Updating cross-country panel comparison…"
        >
          <LabChartCard
            :chart="compareResult.corridor_chart"
            :figure-index="1"
            :report-id="`panel_compare_${compareResult.concept_id}_${focusCountry}`"
            :report-title="`Panel Compare: ${compareResult.concept_id}`"
            :country="focusCountry"
            :datasets="compareResult.datasets"
            :fallback-python-snippet="compareResult.python_snippet"
          />

          <AppCard
            v-if="compareResult.cross_section_table.length > 0"
            ticks="all"
            class="p-4 flex flex-col gap-2.5"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="m-0 font-sans text-[14px] font-semibold text-ink-primary">
                Cross-Sectional Distribution —
                <span class="font-mono text-accent-text">{{ compareResult.concept_id }}</span>
              </h3>
              <div class="flex items-center gap-1.5">
                <AppBadge v-if="compareResult.unit" tone="neutral">
                  {{ compareResult.unit }}
                </AppBadge>
                <AppBadge v-if="compareResult.frequency" tone="info">
                  {{ compareResult.frequency }}
                </AppBadge>
              </div>
            </div>

            <div class="overflow-x-auto">
              <table class="ml-table tabular-nums">
                <thead>
                  <tr>
                    <th>Sovereign / Label</th>
                    <th class="text-right">Latest (Period)</th>
                    <th class="text-right">Peer Median [P25..P75]</th>
                    <th class="text-right">Temporal MAD Z</th>
                    <th class="text-right">Cross-Sect MAD Z</th>
                    <th class="text-center">Rank</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="(row, rIdx) in compareResult.cross_section_table"
                    :key="`${row.pillar_id}-${rIdx}`"
                  >
                    <td class="font-semibold text-ink-primary">
                      <AppBadge
                        v-if="row.pillar_id === focusCountry || row.label.startsWith(focusCountry)"
                        tone="accent"
                        class="mr-1.5"
                      >
                        {{ focusCountry }}
                      </AppBadge>
                      <span>{{ row.label }}</span>
                    </td>
                    <td class="text-right font-mono text-[12px] text-ink-primary">
                      {{ formatNum(row.latest_value) }}
                      <span v-if="row.latest_period" class="text-[10.5px] text-ink-muted ml-1">
                        ({{ row.latest_period }})
                      </span>
                    </td>
                    <td class="text-right font-mono text-[11.5px] text-ink-secondary">
                      {{ formatNum(row.peer_median) }}
                      [{{ formatNum(row.peer_p25) }} .. {{ formatNum(row.peer_p75) }}]
                    </td>
                    <td class="text-right font-mono text-[11.5px]">
                      <AppBadge v-if="row.temporal_is_flat" tone="warning" class="mr-1">
                        FLAT
                      </AppBadge>
                      <span>{{ formatSignedZ(row.temporal_mad_z) }}</span>
                    </td>
                    <td class="text-right font-mono text-[11.5px]">
                      {{
                        row.cross_sectional_mad_z !== null
                          ? formatSignedZ(row.cross_sectional_mad_z)
                          : 'N<5 guard'
                      }}
                    </td>
                    <td class="text-center font-mono text-[11.5px]">
                      {{
                        row.peer_rank !== null ? `#${row.peer_rank}/${row.peer_count}` : '—'
                      }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </AppCard>

          <LabChartCard
            v-if="compareResult.convergence?.chart"
            :chart="compareResult.convergence.chart"
            :figure-index="2"
            :report-id="`panel_compare_conv_${compareResult.concept_id}_${focusCountry}`"
            :report-title="`Convergence: ${compareResult.concept_id}`"
            :country="focusCountry"
            :datasets="compareResult.datasets"
            :fallback-python-snippet="compareResult.python_snippet"
          />
        </AppUpdatingStage>

        <AppCard
          v-else-if="compareLoading"
          ticks="top"
          class="px-5 py-10 text-center font-mono text-[12px] text-ink-muted"
        >
          Computing cross-country IQR corridors and convergence diagnostics…
        </AppCard>

        <AppCard
          v-else-if="!compareLoading"
          ticks="none"
          class="px-5 py-10 text-center font-mono text-[12px] text-ink-muted"
        >
          Select any canonical macro concept above and click Compare Panel to compute cross-country
          IQR corridors and convergence diagnostics on demand.
        </AppCard>
      </template>
    </main>
  </div>
</template>
