import { getCacheHeaders, recordCacheHeader } from '@/api/cache'
import { apiUrl, extractErrorMessage } from '@/api/client'
import type { PlaybookHorizonCode, PlaybookLanguage, SovereignCountryCode } from '@/api/playbooks'
import type { ChartPayload, DatasetInfo } from '@/api/reports'

export interface PeerBasketPreset {
  id: string
  label: string
  labelRu: string
  shortLabel: string
  codes: readonly SovereignCountryCode[]
}

export const PEER_BASKET_PRESETS: readonly PeerBasketPreset[] = [
  {
    id: 'cee',
    label: 'CEE: CZ·PL·HU·SK',
    labelRu: 'CEE: CZ·PL·HU·SK',
    shortLabel: 'CEE',
    codes: ['CZ', 'PL', 'HU', 'SK'],
  },
  {
    id: 'ea_core',
    label: 'EA Core: DE·FR·NL·AT·BE·FI',
    labelRu: 'Ядро ЕЗ: DE·FR·NL·AT·BE·FI',
    shortLabel: 'EA Core',
    codes: ['DE', 'FR', 'NL', 'AT', 'BE', 'FI'],
  },
  {
    id: 'ea_periphery',
    label: 'EA Periphery: IT·ES·PT·GR·IE',
    labelRu: 'Периферия ЕЗ: IT·ES·PT·GR·IE',
    shortLabel: 'EA Periphery',
    codes: ['IT', 'ES', 'PT', 'GR', 'IE'],
  },
  {
    id: 'nordics',
    label: 'Nordics: SE·DK·NO·FI',
    labelRu: 'Скандинавия: SE·DK·NO·FI',
    shortLabel: 'Nordics',
    codes: ['SE', 'DK', 'NO', 'FI'],
  },
  {
    id: 'global',
    label: 'Global: US·EA·UK·JP·CN',
    labelRu: 'Глобальные: US·EA·UK·JP·CN',
    shortLabel: 'Global',
    codes: ['US', 'EA', 'UK', 'JP', 'CN'],
  },
] as const

export interface SovereignPillarScore {
  pillar_id: string
  label: string
  concept_id: string
  playbook_id: string
  unit: string
  latest_period: string | null
  latest_value: number | null
  peer_median: number | null
  peer_p25: number | null
  peer_p75: number | null
  temporal_mad_z: number | null
  temporal_is_flat: boolean
  cross_sectional_mad_z: number | null
  peer_rank: number | null
  peer_count: number
  polarity: 'higher_good' | 'lower_good' | 'neutral' | string
}

export interface SovereignQuadrantPoint {
  country: string
  country_name?: string
  x: number | null
  y: number | null
  period?: string | null
  is_focus?: boolean
}

export interface SovereignQuadrantSpec {
  quadrant_id: string
  title: string
  x_label: string
  y_label: string
  x_concept_id: string
  y_concept_id: string
  points: SovereignQuadrantPoint[]
  chart: ChartPayload
}

export interface SovereignConvergenceSummary {
  concept_id: string
  sigma_slope: number | null
  sigma_hac_t: number | null
  sigma_p_value: number | null
  sigma_converging: boolean | null
  beta_coef: number | null
  beta_hc3_se: number | null
  beta_p_value: number | null
  half_life_years: number | null
  n_countries: number
  sample_warning: string | null
  chart: ChartPayload | null
}

export interface TradePartnerShare {
  partner: string
  partner_name?: string
  export_share_pct: number | null
  import_share_pct: number | null
  trade_share_pct?: number | null
  balance?: number | null
  balance_usd_mn?: number | null
  hub_elasticity?: number | null
}

export interface SovereignTradeSummary {
  source: string
  period: string | null
  hhi_index: number | null
  concentration_regime: string
  trade_openness_pct_gdp: number | null
  top_partners: TradePartnerShare[]
  chart: ChartPayload | null
  notes: string[]
}

export interface SovereignDossierResponse {
  country: string
  country_name: string
  peers: string[]
  horizon: string
  generated_at: string
  pillars: SovereignPillarScore[]
  quadrants: SovereignQuadrantSpec[]
  convergence: SovereignConvergenceSummary
  trade_gvc: SovereignTradeSummary
  peer_corridor_charts: ChartPayload[]
  datasets: DatasetInfo[]
  python_snippet: string
}

export interface SovereignDossierQuery {
  country: string
  peers?: string[]
  horizon?: PlaybookHorizonCode | string
  lang?: PlaybookLanguage
}

export interface PanelCompareRequest {
  concept_id: string
  country: string
  peers: string[]
  horizon?: PlaybookHorizonCode | string
  transform?: string
  lang?: PlaybookLanguage
}

export interface PanelCompareResponse {
  concept_id: string
  unit: string
  frequency: string
  corridor_chart: ChartPayload
  convergence: SovereignConvergenceSummary | null
  cross_section_table: SovereignPillarScore[]
  datasets: DatasetInfo[]
  python_snippet: string
}

export async function fetchSovereignDossier(
  query: SovereignDossierQuery,
  signal?: AbortSignal,
): Promise<SovereignDossierResponse> {
  const params = new URLSearchParams()
  if (query.peers && query.peers.length > 0) {
    params.set('peers', query.peers.join(','))
  }
  if (query.horizon) {
    params.set('horizon', query.horizon)
  }
  if (query.lang) {
    params.set('lang', query.lang)
  }
  const qs = params.toString()
  const path = `/api/sovereigns/${encodeURIComponent(query.country)}/dossier${qs ? `?${qs}` : ''}`
  const res = await fetch(apiUrl(path), {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      ...getCacheHeaders(),
    },
    signal,
  })
  recordCacheHeader(res)
  if (!res.ok) {
    throw new Error(
      await extractErrorMessage(res, `Sovereign dossier request failed (HTTP ${res.status}).`),
    )
  }
  return (await res.json()) as SovereignDossierResponse
}

export async function runPanelCompare(
  payload: PanelCompareRequest,
  signal?: AbortSignal,
): Promise<PanelCompareResponse> {
  const res = await fetch(apiUrl('/api/analytics/panel-compare'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...getCacheHeaders(),
    },
    body: JSON.stringify(payload),
    signal,
  })
  recordCacheHeader(res)
  if (!res.ok) {
    throw new Error(
      await extractErrorMessage(res, `Panel concept comparison failed (HTTP ${res.status}).`),
    )
  }
  return (await res.json()) as PanelCompareResponse
}
