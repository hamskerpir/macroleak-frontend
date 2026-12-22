/**
 * Gemini API usage statistics served by the backend at `GET /api/usage`.
 *
 * Token counts are aggregated by the backend (from per-request `usage_metadata`
 * and/or Google Cloud Monitoring); limits come from the configured budget and
 * Google Cloud quota limits for `generativelanguage.googleapis.com`.
 */

export interface TokenBreakdown {
  input_tokens: number
  output_tokens: number
  cached_tokens: number
  thinking_tokens: number
  total_tokens: number
}

export interface UsageTotals extends TokenBreakdown {
  requests: number
  /** Optional estimated spend in USD for the period. */
  cost_usd?: number | null
}

/** Primary allowance shown in the sidebar summary. */
export interface UsageBudget {
  /** Human label, e.g. "Monthly token budget". */
  label: string
  used_tokens: number
  /** `null` when no budget is configured (unlimited / unknown). */
  limit_tokens: number | null
  /** `null` when `limit_tokens` is `null`. */
  remaining_tokens: number | null
  /** ISO 8601 timestamp of the next reset, if known. */
  resets_at?: string | null
}

/** A single Google Cloud rate limit / quota (RPM, TPM, RPD …). */
export interface UsageQuota {
  /** Stable id, e.g. "gemini-2.5-flash:input_tokens_per_minute". */
  id: string
  /** Human label, e.g. "Input tokens per minute". */
  label: string
  model?: string | null
  unit: 'tokens' | 'requests'
  window: 'minute' | 'day' | 'month'
  used: number
  /** `null` when the limit is unknown or unlimited. */
  limit: number | null
  resets_at?: string | null
}

export interface UsageByModel extends TokenBreakdown {
  model: string
  requests: number
  cost_usd?: number | null
}

export interface UsageDaily extends TokenBreakdown {
  /** Calendar day, `YYYY-MM-DD` (UTC). */
  date: string
  requests: number
}

export interface UsageReport {
  /** ISO 8601 timestamp of when the backend computed these statistics. */
  updated_at: string
  /** Inclusive reporting period (ISO 8601 dates). */
  period: { start: string; end: string }
  /** Billing tier reported by Google, e.g. "Free", "Tier 1". */
  tier?: string | null
  budget: UsageBudget
  totals: UsageTotals
  quotas: UsageQuota[]
  by_model: UsageByModel[]
  daily: UsageDaily[]
}

async function extractErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const text = await res.text()
    if (!text) return fallback
    try {
      const parsed = JSON.parse(text) as { detail?: unknown; message?: unknown }
      if (typeof parsed.detail === 'string' && parsed.detail.trim()) return parsed.detail
      if (typeof parsed.message === 'string' && parsed.message.trim()) return parsed.message
    } catch {
      // Plain text error body
    }
    return text.slice(0, 300)
  } catch {
    return fallback
  }
}

export async function getUsage(signal?: AbortSignal): Promise<UsageReport> {
  const res = await fetch('/api/usage', {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  })
  if (!res.ok) {
    throw new Error(await extractErrorMessage(res, `Failed to load usage (HTTP ${res.status})`))
  }
  return (await res.json()) as UsageReport
}
