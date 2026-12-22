import { ref, readonly } from 'vue'
import { getUsage, type UsageReport } from '@/api/usage'

// Module-level state so the sidebar summary and the /usage page share one cache.
const data = ref<UsageReport | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)

let inflight: Promise<void> | null = null
let activeController: AbortController | null = null

const refresh = (): Promise<void> => {
  if (inflight) return inflight
  const ctrl = new AbortController()
  activeController = ctrl
  loading.value = true
  const task = (async () => {
    try {
      data.value = await getUsage(ctrl.signal)
      error.value = null
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      error.value = err instanceof Error && err.message ? err.message : 'Unable to load usage.'
    } finally {
      if (activeController === ctrl) {
        activeController = null
        loading.value = false
        inflight = null
      }
    }
  })()
  inflight = task
  return task
}

const abortRefresh = (): void => {
  activeController?.abort()
}

export function useUsage() {
  return {
    data: readonly(data),
    loading: readonly(loading),
    error: readonly(error),
    refresh,
    abortRefresh,
  }
}

const compactFmt = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 2,
})
const fullFmt = new Intl.NumberFormat('en-US')
const usdFmt = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
})

/** 1234567 → "1.23M" */
export const formatCompact = (n: number | null | undefined): string =>
  typeof n === 'number' && Number.isFinite(n) ? compactFmt.format(n) : '—'

/** 1234567 → "1,234,567" */
export const formatFull = (n: number | null | undefined): string =>
  typeof n === 'number' && Number.isFinite(n) ? fullFmt.format(n) : '—'

export const formatUsd = (n: number | null | undefined): string =>
  typeof n === 'number' && Number.isFinite(n) ? usdFmt.format(n) : '—'

/** ISO date/time → "Dec 1" (same year) or "Dec 1, 2027". Date-only strings are treated as UTC days. */
export const formatDay = (iso: string | null | undefined): string => {
  if (!iso) return ''
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(iso)
  const d = new Date(dateOnly ? `${iso}T00:00:00Z` : iso)
  if (Number.isNaN(d.getTime())) return ''
  const sameYear = d.getFullYear() === new Date().getFullYear()
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
    ...(dateOnly ? { timeZone: 'UTC' } : {}),
  }).format(d)
}

/** ISO date/time → "Nov 11, 10:52 PM" */
export const formatDateTime = (iso: string | null | undefined): string => {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(d)
}

/** Share of a limit in [0, 1]; `null` when no limit is known. */
export const usageRatio = (used: number, limit: number | null | undefined): number | null =>
  typeof limit === 'number' && limit > 0 ? Math.min(Math.max(used / limit, 0), 1) : null
