const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')
const apiUrl = (path: string) => `${API_BASE}${path}`
import type { PlaybookInfo } from '@/api/playbooks'

export interface ReferenceBindingInfo {
  source: string
  dataset: string
  freq_hint: string
  regions: string[]
  notes: string
}

export interface ReferenceConceptInfo {
  concept_id: string
  title: string
  category: string
  unit: string
  nature_hint: string
  preferred_transform: string
  description: string
  regions: string[]
  sources: string[]
  bindings: ReferenceBindingInfo[]
}

export interface ReferenceCatalogResponse {
  concept_count: number
  playbook_count: number
  categories: string[]
  sources: string[]
  concepts: ReferenceConceptInfo[]
  playbooks: PlaybookInfo[]
}

export async function fetchReferenceCatalog(
  signal?: AbortSignal,
): Promise<ReferenceCatalogResponse> {
  const res = await fetch(apiUrl('/api/reference'), {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  })
  if (!res.ok) {
    throw new Error(`Reference catalog request failed (HTTP ${res.status}).`)
  }
  return (await res.json()) as ReferenceCatalogResponse
}
