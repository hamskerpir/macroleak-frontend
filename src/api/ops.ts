import { apiUrl, extractErrorMessage } from '@/api/client'

export interface FrequencyTtlItem {
  frequency: string
  soft_seconds: number
  stale_seconds: number
}

export interface ConnectorHealthItem {
  source_id: string
  enabled: boolean
  requires_env: string | null
  status: 'live' | 'key_missing'
  rate_limit_rps: number | null
  notes: string
}

export interface SkillTelemetryItem {
  skill_id: string
  total_runs: number
  executed: number
  skipped: number
  failed: number
  median_duration_ms: number | null
  p95_duration_ms: number | null
  last_run_at: string | null
}

export interface OpsFreshnessResponse {
  generated_at: string
  vintages_enabled: boolean
  frequency_ttls: FrequencyTtlItem[]
  connectors: ConnectorHealthItem[]
  skills: SkillTelemetryItem[]
  lineage_datasets_total: number
}

export const FALLBACK_OPS_FRESHNESS: OpsFreshnessResponse = {
  generated_at: new Date().toISOString(),
  vintages_enabled: false,
  frequency_ttls: [
    { frequency: 'D', soft_seconds: 14_400, stale_seconds: 1_209_600 },
    { frequency: 'M', soft_seconds: 86_400, stale_seconds: 3_888_000 },
    { frequency: 'Q', soft_seconds: 172_800, stale_seconds: 7_776_000 },
    { frequency: 'A', soft_seconds: 604_800, stale_seconds: 15_552_000 },
  ],
  connectors: [
    {
      source_id: 'eurostat',
      enabled: true,
      requires_env: null,
      status: 'live',
      rate_limit_rps: 4,
      notes: 'SDMX 2.1 / JSON-stat2 primary European national accounts, HICP, COFOG &SBS',
    },
    {
      source_id: 'ecb',
      enabled: true,
      requires_env: null,
      status: 'live',
      rate_limit_rps: 5,
      notes: 'ECB Data Portal SDMX (MIR,FM, BSI, EXR, YC, CISS)',
    },
    {
      source_id: 'fred',
      enabled: true,
      requires_env: 'FRED_API_KEY',
      status: 'live',
      rate_limit_rps: 2,
      notes: 'Federal Reserve Bank of St. Louis (US & global benchmark rates, NIPA, yields)',
    },
    {
      source_id: 'oecd',
      enabled: true,
      requires_env: null,
      status: 'live',
      rate_limit_rps: 1.5,
      notes: 'OECD Data Explorer SDMX v3 (Taxing Wages, Corporate EATR, MEI, EoP)',
    },
    {
      source_id: 'bis',
      enabled: true,
      requires_env: null,
      status: 'live',
      rate_limit_rps: 3,
      notes: 'BIS Statistical Warehouse (Total credit to non-financial sector, DSR, HPI, REER)',
    },
    {
      source_id: 'worldbank',
      enabled: true,
      requires_env: null,
      status: 'live',
      rate_limit_rps: 5,
      notes: 'World Bank WDI v2 long-horizon structural, demographic & R&D indicators',
    },
    {
      source_id: 'imf',
      enabled: true,
      requires_env: null,
      status: 'live',
      rate_limit_rps: 2,
      notes: 'IMF DataMapper / WEO & IFS sovereign fiscal and external balances',
    },
    {
      source_id: 'dbnomics',
      enabled: true,
      requires_env: null,
      status: 'live',
      rate_limit_rps: 4,
      notes: 'DBnomics v22 mirror fallback for multi-country statistical agencies',
    },
    {
      source_id: 'cnb',
      enabled: true,
      requires_env: null,
      status: 'live',
      rate_limit_rps: 3,
      notes: 'Czech National Bank ARAD & FX fixing / 2W repo monetary series',
    },
    {
      source_id: 'czso',
      enabled: true,
      requires_env: null,
      status: 'live',
      rate_limit_rps: 3,
      notes: 'Czech Statistical Office open-data catalog (domestic wages, CPI, labor)',
    },
    {
      source_id: 'nbp',
      enabled: true,
      requires_env: null,
      status: 'live',
      rate_limit_rps: 4,
      notes: 'Narodowy Bank Polski Web API (PLN FX, reference rates, monetary aggregates)',
    },
    {
      source_id: 'gus',
      enabled: true,
      requires_env: 'GUS_BDL_API_KEY',
      status: 'live',
      rate_limit_rps: 2,
      notes: 'Statistics Poland BDL / DBW (Polish regional & macro series; optional higher quota key)',
    },
    {
      source_id: 'bundesbank',
      enabled: true,
      requires_env: null,
      status: 'live',
      rate_limit_rps: 3,
      notes: 'Deutsche Bundesbank SDMX time-series API (Bund yields, German real sector)',
    },
    {
      source_id: 'boe',
      enabled: true,
      requires_env: null,
      status: 'live',
      rate_limit_rps: 2,
      notes: 'Bank of England IADB statistical series (Bank Rate, Gilt curve, sterling credit)',
    },
    {
      source_id: 'ons',
      enabled: true,
      requires_env: null,
      status: 'live',
      rate_limit_rps: 3,
      notes: 'UK Office for National Statistics time-series API (UK GDP, CPIH, LMS)',
    },
    {
      source_id: 'snb',
      enabled: true,
      requires_env: null,
      status: 'live',
      rate_limit_rps: 3,
      notes: 'Swiss National Bank data portal (SARON, CHF sight deposits, Swiss BoP)',
    },
    {
      source_id: 'insee',
      enabled: true,
      requires_env: null,
      status: 'live',
      rate_limit_rps: 2,
      notes: 'INSEE BDM SDMX connector (French quarterly accounts, CPI & business climate)',
    },
  ],
  skills: [],
  lineage_datasets_total: 0,
}

export async function fetchOpsFreshness(
  signal?: AbortSignal,
): Promise<{ data: OpsFreshnessResponse; fallback: boolean }> {
  try {
    const res = await fetch(apiUrl('/api/ops/freshness'), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    })
    if (res.status === 404 || res.status === 405 || res.status === 501) {
      return {
        data: { ...FALLBACK_OPS_FRESHNESS, generated_at: new Date().toISOString() },
        fallback: true,
      }
    }
    if (!res.ok) {
      throw new Error(
        await extractErrorMessage(res, `Failed to load ops freshness (HTTP ${res.status})`),
      )
    }
    const payload = (await res.json()) as OpsFreshnessResponse
    return { data: payload, fallback: false }
  } catch (err) {
    if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      throw err
    }
    return {
      data: { ...FALLBACK_OPS_FRESHNESS, generated_at: new Date().toISOString() },
      fallback: true,
    }
  }
}

export function formatTtlDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0s'
  if (seconds < 3600) {
    return `${Math.round(seconds / 60)}m`
  }
  if (seconds < 259_200) {
    const hrs = seconds / 3600
    return `${Number.isInteger(hrs) ? hrs : hrs.toFixed(1)}h`
  }
  const days = seconds / 86_400
  return `${Number.isInteger(days) ? days : days.toFixed(1)}d`
}
