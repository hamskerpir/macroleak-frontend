/**
 * S3 / Object Cache controls & telemetry client (`GET /api/cache/stats`).
 *
 * Cache bypass state is intentionally persisted in `sessionStorage` (NOT
 * `localStorage`) so that every new browser session defaults back to Cache ON.
 */

import { apiUrl, extractErrorMessage } from '@/api/client'

export type CacheMode = 'default' | 'revalidate' | 'refresh' | 'bypass'

export interface CacheStatsTotals {
  hits: number
  misses: number
  revalidated_304: number
  stale_rescues: number
  bypasses: number
  s3_errors: number
  hit_rate_pct: number
}

export interface CacheStatsS3Ops {
  class_a: number
  class_b: number
  errors: number
}

export interface CacheStatsTier {
  hits: number
  misses: number
  revalidated_304: number
  stale_rescues: number
}

export interface CacheStats {
  enabled: boolean
  backend: string
  bucket: string | null
  prefix: string
  circuit_breaker_state: string
  totals: CacheStatsTotals
  s3_ops: CacheStatsS3Ops
  by_tier: Record<string, CacheStatsTier>
}

export interface ParsedCacheBadge {
  label: string
  raw: string
  tone: 'emerald' | 'cobalt' | 'amber' | 'neutral'
  tooltip: string
}

const CACHE_BYPASS_STORAGE_KEY = 'macro:cache_bypass'

let lastCacheHeaderValue: string | null = null
const responseCacheHeaderByPayload = new WeakMap<object, string | null>()

export function isCacheBypassed(): boolean {
  if (typeof window === 'undefined') return false
  try {
    const raw = window.sessionStorage.getItem(CACHE_BYPASS_STORAGE_KEY)
    return raw === '1' || raw === 'true'
  } catch {
    return false
  }
}

export function setCacheBypassed(val: boolean): void {
  if (typeof window === 'undefined') return
  try {
    if (val) {
      window.sessionStorage.setItem(CACHE_BYPASS_STORAGE_KEY, '1')
    } else {
      window.sessionStorage.removeItem(CACHE_BYPASS_STORAGE_KEY)
    }
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function resolveCacheMode(overrideMode?: CacheMode): CacheMode {
  if (overrideMode) return overrideMode
  return isCacheBypassed() ? 'bypass' : 'default'
}

export function getCacheHeaders(overrideMode?: CacheMode): Record<string, string> {
  return {
    'X-Macro-Cache-Mode': resolveCacheMode(overrideMode),
  }
}

export function recordCacheHeader(res: Response, preserveExistingIfMissing = false): string | null {
  const header = res.headers.get('X-Macro-Cache')?.trim() || null
  if (header !== null || !preserveExistingIfMissing) {
    lastCacheHeaderValue = header
  }
  return header
}

export function attachPayloadCacheHeader<T extends object>(payload: T, header: string | null): T {
  responseCacheHeaderByPayload.set(payload, header)
  return payload
}

export function getPayloadCacheHeader(payload: object | null | undefined): string | null {
  if (!payload) return null
  if (responseCacheHeaderByPayload.has(payload)) {
    return responseCacheHeaderByPayload.get(payload) ?? null
  }
  return lastCacheHeaderValue
}

export function getLastCacheHeader(): string | null {
  return lastCacheHeaderValue
}

export function clearLastCacheHeader(): void {
  lastCacheHeaderValue = null
}

function parseDirectiveInt(raw: string, key: string): number | null {
  const match = new RegExp(`(?:^|;\\s*)${key}=(\\d+)`, 'i').exec(raw)
  if (!match || !match[1]) return null
  const parsed = Number.parseInt(match[1], 10)
  return Number.isFinite(parsed) ? parsed : null
}

export function parseCacheHeader(header: string | null | undefined): ParsedCacheBadge | null {
  const raw = header?.trim()
  if (!raw) return null

  const primaryToken = (raw.split(';')[0] ?? '').trim().toUpperCase()
  const raw304 = parseDirectiveInt(raw, 'raw_304')
  const rawMiss = parseDirectiveInt(raw, 'raw_miss')
  const s3Ms = parseDirectiveInt(raw, 's3_ms')

  if (primaryToken === 'BYPASS') {
    return {
      label: 'Cache: BYPASS',
      raw,
      tone: 'amber',
      tooltip: `X-Macro-Cache: ${raw}`,
    }
  }

  if (primaryToken === 'HIT') {
    return {
      label: s3Ms !== null ? `Cache: HIT (${s3Ms}ms)` : 'Cache: HIT',
      raw,
      tone: 'emerald',
      tooltip: `X-Macro-Cache: ${raw}`,
    }
  }

  if (
    primaryToken === '304' ||
    primaryToken === 'REVALIDATED' ||
    (primaryToken === 'MISS' && raw304 !== null && raw304 > 0 && (rawMiss === null || rawMiss === 0))
  ) {
    return {
      label: 'Cache: 304',
      raw,
      tone: 'cobalt',
      tooltip: `X-Macro-Cache: ${raw}`,
    }
  }

  if (primaryToken.startsWith('STALE')) {
    return {
      label: 'Cache: STALE',
      raw,
      tone: 'amber',
      tooltip: `X-Macro-Cache: ${raw}`,
    }
  }

  if (primaryToken === 'MISS' || primaryToken === 'REFRESH' || primaryToken === 'LIVE') {
    return {
      label: 'Cache: LIVE',
      raw,
      tone: 'neutral',
      tooltip: `X-Macro-Cache: ${raw}`,
    }
  }

  return {
    label: `Cache: ${primaryToken || raw}`,
    raw,
    tone: 'neutral',
    tooltip: `X-Macro-Cache: ${raw}`,
  }
}

export async function fetchCacheStats(signal?: AbortSignal): Promise<CacheStats> {
  const res = await fetch(apiUrl('/api/cache/stats'), {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  })
  if (!res.ok) {
    throw new Error(
      await extractErrorMessage(res, `Failed to load cache telemetry (HTTP ${res.status})`),
    )
  }
  return (await res.json()) as CacheStats
}
