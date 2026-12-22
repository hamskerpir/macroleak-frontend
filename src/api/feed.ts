const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')
const apiUrl = (path: string) => `${API_BASE}${path}`

export type FeedSourceCode = 'ECB' | 'Fed' | 'BIS' | 'CNB' | 'OECD'
export type FeedCategory = 'Policy' | 'Forecast' | 'Speech' | 'Research'

export interface FeedItem {
  id: string
  source: FeedSourceCode
  category: FeedCategory
  title: string
  summary: string
  url: string
  published_at: string
  tags: string[]
}

export interface FeedResponse {
  items: FeedItem[]
  sources_ok: string[]
  sources_failed: string[]
  updated_at: string
  cached: boolean
}

export interface TranslatedFeedItem {
  id: string
  title_ru: string
  summary_ru: string
}

export interface FeedTranslationBatch {
  translations: TranslatedFeedItem[]
}

export async function fetchLiveFeed(
  options: { refresh?: boolean; signal?: AbortSignal } = {},
): Promise<FeedResponse> {
  const qs = options.refresh ? '?refresh=true' : ''
  const res = await fetch(apiUrl(`/api/feed${qs}`), {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal: options.signal,
  })
  if (!res.ok) {
    throw new Error(`Feed request failed (HTTP ${res.status}).`)
  }
  return (await res.json()) as FeedResponse
}

export async function translateFeedItems(
  items: Array<{ id: string; title: string; summary: string }>,
  signal?: AbortSignal,
): Promise<FeedTranslationBatch> {
  const res = await fetch(apiUrl('/api/feed/translate'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ items }),
    signal,
  })
  if (!res.ok) {
    throw new Error(`Translation request failed (HTTP ${res.status}).`)
  }
  return (await res.json()) as FeedTranslationBatch
}
