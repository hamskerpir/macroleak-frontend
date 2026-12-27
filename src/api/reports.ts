import {
  attachPayloadCacheHeader,
  getCacheHeaders,
  getLastCacheHeader,
  recordCacheHeader,
  type CacheMode,
} from '@/api/cache'
import { apiUrl, extractErrorMessage } from '@/api/client'
export { extractErrorMessage }

export interface QueryArg {
  key: string
  value: string
  help: string
}

export interface DatasetInfo {
  filename: string
  dataset: string
  title: string
  source: string
  source_url: string
  unit: string
  csv_url: string
  row_count: number
  args: QueryArg[]
  origin?: 'source' | 'derived_skill'
  derived_from_skill_id?: string | null
  parent_datasets?: string[]
  frequency?: string | null
  period_coverage?: string | null
}

export type TransformType =
  | 'level'
  | 'yoy_pct'
  | 'pop_diff'
  | 'pop_pct'
  | 'index_100'
  | 'log_diff'
  | 'rolling_zscore'
  | 'expanding_zscore'
  | 'robust_zscore'
  | 'detrended_cycle'
  | 'ewma_vol'
  | 'drawdown'

export interface ChartAnnotation {
  kind: 'mark_line' | 'mark_area'
  axis: 'x' | 'y'
  layer_id?: string | null
  label?: string
  value?: number | string | null
  start?: number | string | null
  end?: number | string | null
  y_axis_index?: number
  line_style?: 'solid' | 'dashed' | 'dotted'
  cue_only?: boolean
}

export interface ChartReadingCue {
  y_pole_high?: string | null
  y_pole_low?: string | null
  x_pole_high?: string | null
  x_pole_low?: string | null
  quadrant_labels?: string[]
  threshold_label?: string | null
}

export interface ChartLayerMeta {
  layer_id: string
  label: string
  kind: 'bands' | 'trend' | 'reference' | 'oscillator' | 'breaks'
  y_axis_index?: number
  enabled?: boolean
  disabled_reason?: string | null
  preset_tags?: string[]
}

export interface SeriesDiagnosticSummary {
  filename: string
  series_name: string
  nature: string
  stationarity_verdict: string
  seasonality_strength?: number | null
  break_periods?: string[]
  flat_window?: boolean
  sample_size?: number | null
  adf_c_pvalue?: number | null
  kpss_c_pvalue?: number | null
  kpss_c_bounded?: 'lte_0.01' | 'gte_0.10' | null
  adf_ct_pvalue?: number | null
  kpss_ct_pvalue?: number | null
  kpss_ct_bounded?: 'lte_0.01' | 'gte_0.10' | null
  zivot_andrews_pvalue?: number | null
  levene_pvalue?: number | null
  ljung_box_pvalue?: number | null
  arch_lm_pvalue?: number | null
  cusum_pvalue?: number | null
}

export interface SkillExecutionSummary {
  skill_id: string
  version: string
  status: 'executed' | 'skipped' | 'failed'
  reason?: string | null
  inputs?: Record<string, string>
  params?: Record<string, unknown>
  produced_datasets?: string[]
  duration_ms?: number
}

export type ChartType = 'line' | 'bar' | 'area' | 'scatter' | 'heatmap'

export type SpreadPolarity = 'higher_good' | 'lower_good' | 'neutral'

export type ChartSeriesRole =
  | 'primary'
  | 'band_upper'
  | 'band_lower'
  | 'baseline'
  | 'zscore'
  | 'volatility'
  | 'fan_95_upper'
  | 'fan_95_lower'
  | 'fan_80_upper'
  | 'fan_80_lower'
  | 'fan_50_upper'
  | 'fan_50_lower'

export type WaterfallRole = 'start' | 'delta' | 'subtotal' | 'total'

export interface ChartSeries {
  name: string
  type: ChartType
  data: Array<number | null>
  role?: ChartSeriesRole | null
  layer_id?: string | null
  y_axis_index?: number
  line_style?: 'solid' | 'dashed' | 'dotted' | null
  stack_band?: string | null
  stack_group?: string | null
  x_data?: Array<number | null>
  cell_labels?: Array<string | null>
  waterfall_role?: WaterfallRole | null
}

export interface ChartPayload {
  id: string
  title: string
  subtitle?: string
  chart_type: ChartType
  transform: TransformType
  unit: string
  source: string
  dataset_filename: string
  categories: string[]
  series: ChartSeries[]
  dataset_filenames?: string[]
  annotations?: ChartAnnotation[]
  available_layers?: ChartLayerMeta[]
  default_visible_layers?: string[]
  panel_group?: string | null
  secondary_unit?: string | null
  generated_by_skill?: string | null
  python_snippet?: string | null
  renderer_hint?: string | null
  spread_polarity?: SpreadPolarity
  forecast_start?: string | null
  reading_cue?: ChartReadingCue | null
}

export type HydratedChart = ChartPayload

export interface ReportSummary {
  id: string
  date: string
  created_at?: string
  kicker: string
  title: string
  dek: string
}

export interface ReportDetail extends ReportSummary {
  prompt?: string
  dataset: string
  source: string
  unit: string
  args: QueryArg[]
  datasets: DatasetInfo[]
  charts: ChartPayload[]
  about: string[]
  analysis: string[]
  diagnostics_summary?: SeriesDiagnosticSummary[]
  used_skills?: SkillExecutionSummary[]
}

export type StreamStage = 'lookup' | 'retrieve' | 'analyze' | 'compose'

export interface StreamProgress {
  stage: StreamStage
  message: string
}

export type StreamEvent =
  | { stage: StreamStage; message: string; seq?: number }
  | { stage: 'done'; report: ReportDetail; seq?: number }
  | { stage: 'error'; message: string; seq?: number }

export type RunStatus = 'running' | 'done' | 'error'

export interface ReportRunCreated {
  run_id: string
  report_id: string
  status: RunStatus
}

export interface ReportRunSnapshot {
  run_id: string
  report_id: string
  status: RunStatus
  last_seq: number
  stage?: StreamStage | null
  message?: string | null
  error?: string | null
  report?: ReportDetail | null
}

class BackendApplicationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BackendApplicationError'
  }
}

function createAbortError(): DOMException {
  return new DOMException('The operation was aborted.', 'AbortError')
}

function isAbortError(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true
  if (err instanceof DOMException && err.name === 'AbortError') return true
  if (err instanceof Error && err.name === 'AbortError') return true
  return false
}

function isStreamStage(stage: unknown): stage is StreamStage {
  return (
    stage === 'lookup' ||
    stage === 'retrieve' ||
    stage === 'analyze' ||
    stage === 'compose'
  )
}

function sleepWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(createAbortError())
  }
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer)
      reject(createAbortError())
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

function cancelRunFireAndForget(runId: string): void {
  void fetch(apiUrl(`/api/reports/runs/${encodeURIComponent(runId)}/cancel`), {
    method: 'POST',
  }).catch(() => {})
}

export async function listReports(signal?: AbortSignal): Promise<ReportSummary[]> {
  const res = await fetch(apiUrl('/api/reports'), {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  })
  if (!res.ok) {
    throw new Error(await extractErrorMessage(res, `Failed to list reports (HTTP ${res.status})`))
  }
  return (await res.json()) as ReportSummary[]
}

export async function getReport(id: string, signal?: AbortSignal): Promise<ReportDetail> {
  const res = await fetch(apiUrl(`/api/reports/${encodeURIComponent(id)}`), {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  })
  const cacheHdr = recordCacheHeader(res)
  if (!res.ok) {
    throw new Error(await extractErrorMessage(res, `Failed to load report (HTTP ${res.status})`))
  }
  const detail = (await res.json()) as ReportDetail
  return attachPayloadCacheHeader(detail, cacheHdr)
}

export async function deleteReport(
  id: string,
  signal?: AbortSignal,
): Promise<{ deleted: boolean; id: string }> {
  const res = await fetch(apiUrl(`/api/reports/${encodeURIComponent(id)}`), {
    method: 'DELETE',
    headers: { Accept: 'application/json' },
    signal,
  })
  if (!res.ok) {
    throw new Error(await extractErrorMessage(res, `Failed to delete report (HTTP ${res.status})`))
  }
  return (await res.json()) as { deleted: boolean; id: string }
}

async function consumeSseBody(
  body: ReadableStream<Uint8Array>,
  options: {
    onProgress?: (progress: StreamProgress) => void
    onSeq?: (seq: number) => void
  },
): Promise<ReportDetail | null> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let dataLines: string[] = []
  let frameId: number | null = null
  let completedReport: ReportDetail | null = null
  let reachedStreamEnd = false

  const dispatchPayload = (rawPayload: string, parsedFrameId: number | null) => {
    const trimmed = rawPayload.trim()
    if (!trimmed) return

    let event: StreamEvent
    try {
      event = JSON.parse(trimmed) as StreamEvent
    } catch {
      return
    }

    if (parsedFrameId !== null) {
      options.onSeq?.(parsedFrameId)
    }
    if (typeof event.seq === 'number' && Number.isFinite(event.seq)) {
      options.onSeq?.(event.seq)
    }

    if (event.stage === 'error') {
      throw new BackendApplicationError(event.message || 'Report generation failed.')
    }
    if (event.stage === 'done') {
      completedReport = event.report
      return
    }
    if (isStreamStage(event.stage)) {
      options.onProgress?.({ stage: event.stage, message: event.message })
    }
  }

  const processLine = (rawLine: string) => {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine
    if (line === '') {
      const currentFrameId = frameId
      frameId = null
      if (dataLines.length > 0) {
        const payload = dataLines.join('\n')
        dataLines = []
        dispatchPayload(payload, currentFrameId)
      } else if (currentFrameId !== null) {
        options.onSeq?.(currentFrameId)
      }
      return
    }
    if (line.startsWith(':')) {
      return
    }
    if (line.startsWith('id:')) {
      const parsedId = Number.parseInt(line.slice(3).trim(), 10)
      if (Number.isFinite(parsedId)) {
        frameId = parsedId
      }
      return
    }
    if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart())
    }
  }

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) {
        reachedStreamEnd = true
        buffer += decoder.decode()
        break
      }
      buffer += decoder.decode(value, { stream: true })

      let newlineIdx = buffer.indexOf('\n')
      while (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx)
        buffer = buffer.slice(newlineIdx + 1)
        processLine(line)
        if (completedReport) {
          return completedReport
        }
        newlineIdx = buffer.indexOf('\n')
      }
    }

    if (buffer.length > 0) {
      for (const remLine of buffer.split('\n')) {
        processLine(remLine)
        if (completedReport) {
          return completedReport
        }
      }
    }
    if (dataLines.length > 0) {
      const payload = dataLines.join('\n')
      const currentFrameId = frameId
      dataLines = []
      frameId = null
      dispatchPayload(payload, currentFrameId)
    }
  } finally {
    if (!reachedStreamEnd) {
      void reader.cancel().catch(() => {})
    }
    reader.releaseLock()
  }

  return completedReport
}

async function streamReportLegacy(
  prompt: string,
  onProgress?: (progress: StreamProgress) => void,
  signal?: AbortSignal,
  overrideMode?: CacheMode,
): Promise<ReportDetail> {
  const res = await fetch(apiUrl('/api/reports/stream'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      ...getCacheHeaders(overrideMode),
    },
    body: JSON.stringify({ prompt }),
    signal,
  })
  const cacheHdr = recordCacheHeader(res)

  if (!res.ok) {
    throw new Error(
      await extractErrorMessage(res, `Failed to generate report (HTTP ${res.status})`),
    )
  }

  if (!res.body) {
    throw new Error('Streaming response body is unavailable.')
  }

  let completedReport: ReportDetail | null = null
  try {
    completedReport = await consumeSseBody(res.body, { onProgress })
  } catch (err) {
    if (err instanceof BackendApplicationError) {
      throw new Error(err.message)
    }
    throw err
  }

  if (!completedReport) {
    throw new Error('Report stream ended before returning a completed report.')
  }

  return attachPayloadCacheHeader(completedReport, cacheHdr)
}

async function fetchRunSnapshot(
  runId: string,
  signal?: AbortSignal,
): Promise<ReportRunSnapshot | null> {
  try {
    const res = await fetch(apiUrl(`/api/reports/runs/${encodeURIComponent(runId)}`), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    })
    if (res.status === 404) {
      throw new BackendApplicationError(
        await extractErrorMessage(res, 'Report run was not found on the server.'),
      )
    }
    if (!res.ok) {
      return null
    }
    return (await res.json()) as ReportRunSnapshot
  } catch (err) {
    if (isAbortError(err, signal) || err instanceof BackendApplicationError) {
      throw err
    }
    return null
  }
}

async function resolveSnapshotOutcome(
  snapshot: ReportRunSnapshot,
  onProgress?: (progress: StreamProgress) => void,
  signal?: AbortSignal,
): Promise<ReportDetail | null> {
  if (snapshot.status === 'done') {
    if (snapshot.report) {
      return snapshot.report
    }
    if (snapshot.report_id) {
      return await getReport(snapshot.report_id, signal)
    }
  }
  if (snapshot.status === 'error') {
    throw new BackendApplicationError(
      snapshot.error || snapshot.message || 'Report generation failed.',
    )
  }
  if (snapshot.stage && isStreamStage(snapshot.stage) && snapshot.message) {
    onProgress?.({ stage: snapshot.stage, message: snapshot.message })
  }
  return null
}

export function getLastReportCacheHeader(): string | null {
  return getLastCacheHeader()
}

export async function streamReport(
  prompt: string,
  onProgress?: (progress: StreamProgress) => void,
  signal?: AbortSignal,
  overrideMode?: CacheMode,
): Promise<ReportDetail> {
  const startRes = await fetch(apiUrl('/api/reports/runs'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...getCacheHeaders(overrideMode),
    },
    body: JSON.stringify({ prompt }),
    signal,
  })
  let latestCacheHdr = recordCacheHeader(startRes)

  if (startRes.status === 404 || startRes.status === 405) {
    return await streamReportLegacy(prompt, onProgress, signal, overrideMode)
  }

  if (!startRes.ok) {
    throw new Error(
      await extractErrorMessage(startRes, `Failed to generate report (HTTP ${startRes.status})`),
    )
  }

  const created = (await startRes.json()) as ReportRunCreated
  const runId = created.run_id
  if (!runId) {
    throw new Error('Server did not return a valid report run ID.')
  }

  let cancelSent = false
  const sendCancelOnce = () => {
    if (!cancelSent) {
      cancelSent = true
      cancelRunFireAndForget(runId)
    }
  }

  if (signal?.aborted) {
    sendCancelOnce()
    throw createAbortError()
  }

  const onAbort = () => {
    sendCancelOnce()
  }
  signal?.addEventListener('abort', onAbort, { once: true })

  let lastSeq = 0
  const maxReconnects = 6

  try {
    for (let attempt = 0; attempt <= maxReconnects; attempt += 1) {
      if (signal?.aborted) {
        sendCancelOnce()
        throw createAbortError()
      }

      try {
        const streamRes = await fetch(
          apiUrl(`/api/reports/runs/${encodeURIComponent(runId)}/stream?after=${lastSeq}`),
          {
            method: 'GET',
            headers: {
              Accept: 'text/event-stream',
              ...getCacheHeaders(overrideMode),
            },
            signal,
          },
        )
        const streamHdr = recordCacheHeader(streamRes, true)
        if (streamHdr !== null) {
          latestCacheHdr = streamHdr
        }

        if (streamRes.status === 404) {
          throw new BackendApplicationError(
            await extractErrorMessage(streamRes, 'Report run was not found on the server.'),
          )
        }

        if (!streamRes.ok) {
          throw new Error(
            await extractErrorMessage(
              streamRes,
              `Report stream interrupted (HTTP ${streamRes.status})`,
            ),
          )
        }

        if (!streamRes.body) {
          throw new Error('Streaming response body is unavailable.')
        }

        const completedReport = await consumeSseBody(streamRes.body, {
          onProgress,
          onSeq: (seq) => {
            if (seq > lastSeq) {
              lastSeq = seq
            }
          },
        })

        if (completedReport) {
          return attachPayloadCacheHeader(completedReport, latestCacheHdr)
        }
      } catch (err) {
        if (isAbortError(err, signal)) {
          sendCancelOnce()
          throw err instanceof Error ? err : createAbortError()
        }
        if (err instanceof BackendApplicationError) {
          throw new Error(err.message)
        }
        // Stream dropped (e.g. TypeError: Error in input stream / premature EOF) — recover below
      }

      // Auto-recovery Step 1: check current run snapshot once before reconnecting
      const snapshot = await fetchRunSnapshot(runId, signal)
      if (snapshot) {
        const finished = await resolveSnapshotOutcome(snapshot, onProgress, signal)
        if (finished) {
          return attachPayloadCacheHeader(finished, latestCacheHdr)
        }
      }

      if (attempt < maxReconnects) {
        const backoffMs = Math.min(1000 * Math.pow(1.5, attempt), 4000)
        await sleepWithSignal(backoffMs, signal)
      }
    }

    // Auto-recovery Step 3: lightweight 2s fallback poll loop (up to 180s matching watchdog) if SSE streaming is blocked
    const pollIntervalMs = 2000
    const maxPollAttempts = 90
    for (let pollIdx = 0; pollIdx < maxPollAttempts; pollIdx += 1) {
      await sleepWithSignal(pollIntervalMs, signal)
      const snapshot = await fetchRunSnapshot(runId, signal)
      if (!snapshot) continue
      const finished = await resolveSnapshotOutcome(snapshot, onProgress, signal)
      if (finished) {
        return attachPayloadCacheHeader(finished, latestCacheHdr)
      }
    }

    throw new Error('Report stream ended before returning a completed report.')
  } catch (err) {
    if (isAbortError(err, signal)) {
      sendCancelOnce()
      throw err instanceof Error ? err : createAbortError()
    }
    if (err instanceof BackendApplicationError) {
      throw new Error(err.message)
    }
    throw err
  } finally {
    signal?.removeEventListener('abort', onAbort)
  }
}
