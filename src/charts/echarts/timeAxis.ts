export type PeriodFrequencyTag = 'A' | 'Q' | 'S' | 'M' | 'W' | 'D' | 'CAT'

export function parsePeriodYearFloat(raw: string): number | null {
  const s = raw.trim()
  const mYear = /^(\d{4})$/.exec(s)
  if (mYear) return Number(mYear[1])

  const mQuarter = /^(\d{4})-Q([1-4])$/i.exec(s)
  if (mQuarter) {
    return Number(mQuarter[1]) + (Number(mQuarter[2]) - 1) / 4
  }

  const mHalf = /^(\d{4})-[SH]([12])$/i.exec(s)
  if (mHalf) {
    return Number(mHalf[1]) + (Number(mHalf[2]) - 1) / 2
  }

  const mMonthOrDay = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(s)
  if (mMonthOrDay) {
    const y = Number(mMonthOrDay[1])
    const m = Number(mMonthOrDay[2])
    const d = mMonthOrDay[3] ? Number(mMonthOrDay[3]) : 1
    if (m < 1 || m > 12 || d < 1 || d > 31) return null
    return y + (m - 1) / 12 + (d - 1) / 365.25
  }

  const mWeek = /^(\d{4})-W(\d{1,2})$/i.exec(s)
  if (mWeek) {
    const w = Number(mWeek[2])
    if (w < 1 || w > 53) return null
    return Number(mWeek[1]) + (w - 1) / 52.1775
  }

  return null
}

function isoWeekToUtcMs(year: number, week: number): number {
  const jan4 = Date.UTC(year, 0, 4)
  const jan4Day = new Date(jan4).getUTCDay() || 7
  const week1Monday = jan4 - (jan4Day - 1) * 86_400_000
  return week1Monday + (week - 1) * 7 * 86_400_000
}

export function parseIsoPeriodToUtcMs(raw: string): number | null {
  const s = raw.trim()
  if (!s) return null

  const mYear = /^(\d{4})$/.exec(s)
  if (mYear) {
    return Date.UTC(Number(mYear[1]), 0, 1)
  }

  const mQuarter = /^(\d{4})-Q([1-4])$/i.exec(s)
  if (mQuarter) {
    const y = Number(mQuarter[1])
    const q = Number(mQuarter[2])
    return Date.UTC(y, (q - 1) * 3, 1)
  }

  const mHalf = /^(\d{4})-[SH]([12])$/i.exec(s)
  if (mHalf) {
    const y = Number(mHalf[1])
    const h = Number(mHalf[2])
    return Date.UTC(y, (h - 1) * 6, 1)
  }

  const mMonthOrDay = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(s)
  if (mMonthOrDay) {
    const y = Number(mMonthOrDay[1])
    const m = Number(mMonthOrDay[2])
    const d = mMonthOrDay[3] ? Number(mMonthOrDay[3]) : 1
    if (m < 1 || m > 12 || d < 1 || d > 31) return null
    return Date.UTC(y, m - 1, d)
  }

  const mWeek = /^(\d{4})-W(\d{1,2})$/i.exec(s)
  if (mWeek) {
    const y = Number(mWeek[1])
    const w = Number(mWeek[2])
    if (w < 1 || w > 53) return null
    return isoWeekToUtcMs(y, w)
  }

  return null
}

export function parseIsoPeriodToDate(raw: string): Date | null {
  const ms = parseIsoPeriodToUtcMs(raw)
  return ms !== null ? new Date(ms) : null
}

export function isCalendarCategoryAxis(categories: string[]): boolean {
  if (categories.length === 0) return false
  let calendarCount = 0
  for (const cat of categories) {
    if (parsePeriodYearFloat(cat) !== null) {
      calendarCount += 1
    }
  }
  return calendarCount >= Math.ceil(categories.length * 0.8)
}

export function inferCategoryFrequencyTag(categories: string[]): PeriodFrequencyTag {
  for (let i = categories.length - 1; i >= 0; i -= 1) {
    const p = categories[i]?.trim() ?? ''
    if (!p) continue
    if (/^\d{4}$/.test(p)) return 'A'
    if (/^\d{4}-Q[1-4]$/i.test(p)) return 'Q'
    if (/^\d{4}-[SH][12]$/i.test(p)) return 'S'
    if (/^\d{4}-\d{2}$/.test(p)) return 'M'
    if (/^\d{4}-W\d{1,2}$/i.test(p)) return 'W'
    if (/^\d{4}-\d{2}-\d{2}$/.test(p)) return 'D'
  }
  return 'CAT'
}

export interface ContinuousTimeAxisMapping {
  enabled: boolean
  timestamps: number[]
  frequency: PeriodFrequencyTag
  spanYears: number
  medianStepMs: number
  timestampToCategory: Map<number, string>
  timestampToIndex: Map<number, number>
  categoryToTimestamp: Map<string, number>
}

export function buildContinuousTimeAxisMapping(categories: string[]): ContinuousTimeAxisMapping {
  const timestampToCategory = new Map<number, string>()
  const timestampToIndex = new Map<number, number>()
  const categoryToTimestamp = new Map<string, number>()

  if (categories.length < 2) {
    return {
      enabled: false,
      timestamps: [],
      frequency: inferCategoryFrequencyTag(categories),
      spanYears: 0,
      medianStepMs: 0,
      timestampToCategory,
      timestampToIndex,
      categoryToTimestamp,
    }
  }

  const timestamps: number[] = []
  for (let i = 0; i < categories.length; i += 1) {
    const raw = categories[i] ?? ''
    const ms = parseIsoPeriodToUtcMs(raw)
    if (ms === null || !Number.isFinite(ms)) {
      return {
        enabled: false,
        timestamps: [],
        frequency: 'CAT',
        spanYears: 0,
        medianStepMs: 0,
        timestampToCategory: new Map(),
        timestampToIndex: new Map(),
        categoryToTimestamp: new Map(),
      }
    }
    const prev = i > 0 ? timestamps[i - 1] : undefined
    if (prev !== undefined && ms <= prev) {
      return {
        enabled: false,
        timestamps: [],
        frequency: 'CAT',
        spanYears: 0,
        medianStepMs: 0,
        timestampToCategory: new Map(),
        timestampToIndex: new Map(),
        categoryToTimestamp: new Map(),
      }
    }
    timestamps.push(ms)
    timestampToCategory.set(ms, raw)
    timestampToIndex.set(ms, i)
    categoryToTimestamp.set(raw.trim(), ms)
  }

  const firstMs = timestamps[0] ?? 0
  const lastMs = timestamps[timestamps.length - 1] ?? firstMs
  const spanYears = Math.max(0, (lastMs - firstMs) / (365.25 * 86_400_000))

  const diffs: number[] = []
  for (let i = 1; i < timestamps.length; i += 1) {
    const d = (timestamps[i] ?? 0) - (timestamps[i - 1] ?? 0)
    if (d > 0) diffs.push(d)
  }
  diffs.sort((a, b) => a - b)
  const medianStepMs = diffs[Math.floor(diffs.length / 2)] ?? 86_400_000 * 30

  return {
    enabled: true,
    timestamps,
    frequency: inferCategoryFrequencyTag(categories),
    spanYears,
    medianStepMs,
    timestampToCategory,
    timestampToIndex,
    categoryToTimestamp,
  }
}

export function formatTimeAxisTick(
  timestampMs: number,
  frequency: PeriodFrequencyTag,
  spanYears: number,
): string {
  if (!Number.isFinite(timestampMs)) return ''
  const dt = new Date(timestampMs)
  const y = dt.getUTCFullYear()
  const m = dt.getUTCMonth() + 1
  const d = dt.getUTCDate()
  const mm = String(m).padStart(2, '0')
  const dd = String(d).padStart(2, '0')

  if (frequency === 'A') {
    return String(y)
  }
  if (frequency === 'Q') {
    if (spanYears >= 5 && m === 1) return String(y)
    return `${y}-Q${Math.floor((m - 1) / 3) + 1}`
  }
  if (frequency === 'S') {
    if (spanYears >= 5 && m === 1) return String(y)
    return `${y}-S${m <= 6 ? 1 : 2}`
  }
  if (frequency === 'M') {
    if (spanYears >= 6 && m === 1) return String(y)
    return `${y}-${mm}`
  }
  if (frequency === 'D' || frequency === 'W') {
    if (spanYears >= 4 && m === 1 && d <= 7) return String(y)
    return `${y}-${mm}-${dd}`
  }
  return `${y}-${mm}`
}

export function resolveNearestTimeIndex(
  timestampMs: number,
  mapping: ContinuousTimeAxisMapping,
): number {
  const exact = mapping.timestampToIndex.get(timestampMs)
  if (exact !== undefined) return exact
  const arr = mapping.timestamps
  if (arr.length === 0) return -1

  let lo = 0
  let hi = arr.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if ((arr[mid] ?? 0) < timestampMs) {
      lo = mid + 1
    } else {
      hi = mid
    }
  }

  let bestIdx = lo
  if (lo > 0) {
    const prevDist = Math.abs((arr[lo - 1] ?? 0) - timestampMs)
    const curDist = Math.abs((arr[lo] ?? 0) - timestampMs)
    if (prevDist <= curDist) {
      bestIdx = lo - 1
    }
  }
  const tolerance = Math.max(mapping.medianStepMs * 0.65, 86_400_000 * 5)
  return Math.abs((arr[bestIdx] ?? 0) - timestampMs) <= tolerance ? bestIdx : -1
}

export function formatTooltipTimestamp(
  timestampMs: number,
  mapping: ContinuousTimeAxisMapping,
  categories: string[],
): string {
  const exact = mapping.timestampToCategory.get(timestampMs)
  if (exact) return exact
  const nearestIdx = resolveNearestTimeIndex(timestampMs, mapping)
  if (nearestIdx >= 0 && categories[nearestIdx]) {
    return categories[nearestIdx]!
  }
  return formatTimeAxisTick(timestampMs, mapping.frequency, 0)
}

export function resolveAnnotationXCoord(
  raw: number | string,
  mapping: ContinuousTimeAxisMapping,
): number | string {
  if (!mapping.enabled) return raw
  if (typeof raw === 'number') return raw
  const trimmed = raw.trim()
  const mapped = mapping.categoryToTimestamp.get(trimmed)
  if (mapped !== undefined) return mapped
  const parsed = parseIsoPeriodToUtcMs(trimmed)
  return parsed !== null ? parsed : raw
}

export interface CalendarPeriodBounds {
  year: number
  startMs: number
  endMs: number
}

export function parseIsoPeriodBoundsUtcMs(raw: string): CalendarPeriodBounds | null {
  const s = raw.trim()
  if (!s) return null

  const mYear = /^(\d{4})$/.exec(s)
  if (mYear) {
    const y = Number(mYear[1])
    return {
      year: y,
      startMs: Date.UTC(y, 0, 1),
      endMs: Date.UTC(y + 1, 0, 1) - 1,
    }
  }

  const mQuarter = /^(\d{4})-Q([1-4])$/i.exec(s)
  if (mQuarter) {
    const y = Number(mQuarter[1])
    const q = Number(mQuarter[2])
    return {
      year: y,
      startMs: Date.UTC(y, (q - 1) * 3, 1),
      endMs: Date.UTC(y, q * 3, 1) - 1,
    }
  }

  const mHalf = /^(\d{4})-[SH]([12])$/i.exec(s)
  if (mHalf) {
    const y = Number(mHalf[1])
    const h = Number(mHalf[2])
    return {
      year: y,
      startMs: Date.UTC(y, (h - 1) * 6, 1),
      endMs: Date.UTC(y, h * 6, 1) - 1,
    }
  }

  const mMonthOrDay = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(s)
  if (mMonthOrDay) {
    const y = Number(mMonthOrDay[1])
    const m = Number(mMonthOrDay[2])
    if (m < 1 || m > 12) return null
    if (mMonthOrDay[3]) {
      const d = Number(mMonthOrDay[3])
      if (d < 1 || d > 31) return null
      const startMs = Date.UTC(y, m - 1, d)
      return {
        year: y,
        startMs,
        endMs: startMs + 86_400_000 - 1,
      }
    }
    return {
      year: y,
      startMs: Date.UTC(y, m - 1, 1),
      endMs: Date.UTC(y, m, 1) - 1,
    }
  }

  const mWeek = /^(\d{4})-W(\d{1,2})$/i.exec(s)
  if (mWeek) {
    const y = Number(mWeek[1])
    const w = Number(mWeek[2])
    if (w < 1 || w > 53) return null
    const startMs = isoWeekToUtcMs(y, w)
    return {
      year: y,
      startMs,
      endMs: startMs + 7 * 86_400_000 - 1,
    }
  }

  return null
}

/**
 * Matches a calendar period across frequencies (`Q <-> A`, `M <-> Q`, `M <-> A`, etc.):
 * - `"2023-Q2"` -> `"2023"` on annual charts
 * - `"2023-05"` -> `"2023-Q2"` on quarterly charts
 * - `"2023"` -> latest available quarter/month within `2023` (or closest to `hintTimestampMs`)
 */
export function matchCalendarCategoryIndex(
  sourcePeriod: string,
  targetCategories: string[],
  hintTimestampMs?: number | null,
): number {
  const src = sourcePeriod.trim()
  if (!src || targetCategories.length === 0) return -1

  const srcLower = src.toLowerCase()
  for (let i = 0; i < targetCategories.length; i += 1) {
    if ((targetCategories[i]?.trim().toLowerCase() ?? '') === srcLower) {
      return i
    }
  }

  const srcBounds = parseIsoPeriodBoundsUtcMs(src)
  if (!srcBounds) return -1

  const overlapping: Array<{ idx: number; bounds: CalendarPeriodBounds }> = []
  for (let i = 0; i < targetCategories.length; i += 1) {
    const tarRaw = targetCategories[i]
    if (!tarRaw) continue
    const tarBounds = parseIsoPeriodBoundsUtcMs(tarRaw)
    if (!tarBounds) continue
    if (tarBounds.startMs <= srcBounds.endMs && tarBounds.endMs >= srcBounds.startMs) {
      overlapping.push({ idx: i, bounds: tarBounds })
    }
  }

  if (overlapping.length === 0) return -1
  if (overlapping.length === 1) return overlapping[0]!.idx

  if (typeof hintTimestampMs === 'number' && Number.isFinite(hintTimestampMs)) {
    let bestIdx = overlapping[overlapping.length - 1]!.idx
    let bestDist = Infinity
    for (const item of overlapping) {
      if (hintTimestampMs >= item.bounds.startMs && hintTimestampMs <= item.bounds.endMs) {
        return item.idx
      }
      const mid = (item.bounds.startMs + item.bounds.endMs) * 0.5
      const dist = Math.abs(mid - hintTimestampMs)
      if (dist < bestDist) {
        bestDist = dist
        bestIdx = item.idx
      }
    }
    return bestIdx
  }

  return overlapping[overlapping.length - 1]!.idx
}
