import type { ChartPayload, DatasetInfo, SeriesDiagnosticSummary } from '@/api/reports'
import type { AppBadgeTone } from '@/components/AppBadge.vue'

export function formatPValue(val: number | null | undefined): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—'
  if (val < 0.001) return '<0.001'
  if (val < 0.01) return val.toFixed(3)
  return val.toFixed(3)
}

function formatBoundedKpssValue(
  pval: number | null | undefined,
  bounded: 'lte_0.01' | 'gte_0.10' | null | undefined,
): string {
  if (bounded === 'lte_0.01') return '≤0.01'
  if (bounded === 'gte_0.10') return '≥0.10'
  if (typeof pval === 'number' && Number.isFinite(pval)) {
    return formatPValue(pval)
  }
  return '—'
}

export function isTrendStationaryVerdict(verdict: string | null | undefined): boolean {
  const v = (verdict || '').toLowerCase()
  return v === 'trend_stationary_tsp' || v.includes('trend_stationary')
}

export interface FormattedUnitRootDisplay {
  valueText: string
  isCt: boolean
  text: string
  tooltip: string
}

export function formatDiagAdf(
  diag: Partial<
    Pick<SeriesDiagnosticSummary, 'stationarity_verdict' | 'adf_c_pvalue' | 'adf_ct_pvalue'>
  >,
): FormattedUnitRootDisplay {
  const cVal = formatPValue(diag.adf_c_pvalue)
  const ctVal = formatPValue(diag.adf_ct_pvalue)
  const hasCt = ctVal !== '—'
  const useCt = isTrendStationaryVerdict(diag.stationarity_verdict) && hasCt

  const valueText = useCt ? ctVal : cVal
  const text = useCt ? `${ctVal} (ct)` : cVal

  let tooltip = 'Augmented Dickey-Fuller unit-root test (H₀: unit root)'
  if (hasCt && cVal !== '—') {
    tooltip = `ADF constant+trend (ct): p=${ctVal} · constant-only (c): p=${cVal}`
  } else if (hasCt) {
    tooltip = `ADF constant+trend (ct): p=${ctVal}`
  } else if (cVal !== '—') {
    tooltip = `ADF constant-only (c): p=${cVal}`
  }

  return { valueText, isCt: useCt, text, tooltip }
}

export function formatDiagKpss(
  diag: Partial<
    Pick<
      SeriesDiagnosticSummary,
      | 'stationarity_verdict'
      | 'kpss_c_pvalue'
      | 'kpss_c_bounded'
      | 'kpss_ct_pvalue'
      | 'kpss_ct_bounded'
    >
  >,
): FormattedUnitRootDisplay {
  const cVal = formatBoundedKpssValue(diag.kpss_c_pvalue, diag.kpss_c_bounded)
  const ctVal = formatBoundedKpssValue(diag.kpss_ct_pvalue, diag.kpss_ct_bounded)
  const hasCt = ctVal !== '—'
  const useCt = isTrendStationaryVerdict(diag.stationarity_verdict) && hasCt

  const valueText = useCt ? ctVal : cVal
  const text = useCt ? `${ctVal} (ct)` : cVal

  let tooltip = 'KPSS stationarity test (H₀: stationary, bounded [0.01, 0.10])'
  if (hasCt && cVal !== '—') {
    tooltip = `KPSS trend-stationary (ct): p=${ctVal} · level-stationary (c): p=${cVal}`
  } else if (hasCt) {
    tooltip = `KPSS trend-stationary (ct): p=${ctVal}`
  } else if (cVal !== '—') {
    tooltip = `KPSS level-stationary (c): p=${cVal}`
  }

  return { valueText, isCt: useCt, text, tooltip }
}

export function formatKpssPValue(
  diag: Partial<
    Pick<
      SeriesDiagnosticSummary,
      | 'stationarity_verdict'
      | 'kpss_c_pvalue'
      | 'kpss_c_bounded'
      | 'kpss_ct_pvalue'
      | 'kpss_ct_bounded'
    >
  >,
): string {
  return formatDiagKpss(diag).text
}

export function classifyStationarityShort(
  verdict: string | null | undefined,
): { short: string; tone: AppBadgeTone } | null {
  const v = (verdict || '').toLowerCase()
  if (!v || v.includes('inconclusive') || v.includes('regime')) return null
  if (v.includes('i2')) return { short: 'I(2)', tone: 'negative' }
  if (v.includes('i1') || v.includes('difference_stationary') || v.includes('unit_root')) {
    return { short: 'I(1)', tone: 'warning' }
  }
  if (v.includes('trend_stationary')) return { short: 'Trend I(0)', tone: 'info' }
  if (v.includes('stationary') || v.includes('i0')) return { short: 'I(0)', tone: 'positive' }
  return null
}

export interface DiagnosticHeaderBadge {
  key: string
  label: string
  tone: AppBadgeTone
  title: string
}

export function summarizeDiagnosticsBadges(
  diagnostics: SeriesDiagnosticSummary[],
): DiagnosticHeaderBadge[] {
  if (!diagnostics.length) return []

  const counts = new Map<string, { count: number; tone: AppBadgeTone }>()
  const order = ['I(2)', 'I(1)', 'Trend I(0)', 'I(0)']
  let flatCount = 0
  let totalBreaks = 0

  for (const d of diagnostics) {
    const cls = classifyStationarityShort(d.stationarity_verdict)
    if (cls) {
      const cur = counts.get(cls.short)
      if (cur) {
        cur.count += 1
      } else {
        counts.set(cls.short, { count: 1, tone: cls.tone })
      }
    }
    if (d.flat_window) {
      flatCount += 1
    }
    if (Array.isArray(d.break_periods) && d.break_periods.length > 0) {
      totalBreaks += d.break_periods.length
    }
  }

  const out: DiagnosticHeaderBadge[] = []
  for (const label of order) {
    const item = counts.get(label)
    if (item && item.count > 0) {
      out.push({
        key: `verdict-${label}`,
        label: `${item.count}× ${label}`,
        tone: item.tone,
        title: `${item.count} series classified as ${label} by joint ADF/KPSS diagnostics`,
      })
    }
  }

  if (flatCount > 0) {
    out.push({
      key: 'flat-window',
      label: `${flatCount}× FLAT`,
      tone: 'warning',
      title: `${flatCount} series contain a zero-dispersion flat window (ZIRP / peg scale guard active)`,
    })
  }

  if (totalBreaks > 0) {
    out.push({
      key: 'breaks-total',
      label: `${totalBreaks} ${totalBreaks === 1 ? 'break' : 'breaks'}`,
      tone: 'negative',
      title: `${totalBreaks} structural break points detected across series`,
    })
  }

  return out
}

export function cleanSnippetBody(
  rawSnippet: string,
): { imports: string[]; body: string; initializesClient: boolean } {
  const lines = rawSnippet.replace(/\r\n/g, '\n').split('\n')
  const imports: string[] = []
  const bodyLines: string[] = []
  let initializesClient = false

  for (const line of lines) {
    const trimmed = line.trim()
    if (/^(?:from\s+[\w.]+\s+import\s+.+|import\s+[\w.,\s]+)$/.test(trimmed)) {
      imports.push(trimmed)
      continue
    }
    if (/^client\s*=\s*MacroClient\s*\(\s*\)\s*$/.test(trimmed)) {
      initializesClient = true
      continue
    }
    bodyLines.push(line)
  }

  return {
    imports,
    body: bodyLines.join('\n').trim(),
    initializesClient,
  }
}

export function buildConsolidatedReportPythonScript(
  reportTitle: string,
  reportId: string,
  charts: ChartPayload[],
  datasets: DatasetInfo[] = [],
): string {
  const chartsWithSnippets = charts
    .map((chart, idx) => ({ chart, idx, snippet: (chart.python_snippet ?? '').trim() }))
    .filter((entry) => entry.snippet.length > 0)

  if (chartsWithSnippets.length === 0) return ''

  const importSet = new Set<string>(['from macroleak import MacroClient'])
  const sections: string[] = []

  for (const { chart, idx, snippet } of chartsWithSnippets) {
    const parsed = cleanSnippetBody(snippet)
    for (const imp of parsed.imports) {
      importSet.add(imp)
    }
    const figNum = String(idx + 1).padStart(2, '0')
    const sectionLines: string[] = [
      `# === FIG. ${figNum}: ${chart.title} ===`,
    ]
    if (chart.unit || chart.source) {
      sectionLines.push(
        `# Unit: ${chart.unit || '—'} | Source: ${chart.source || '—'}`,
      )
    }
    const ds = datasets.find((d) => d.filename === chart.dataset_filename)
    if (ds?.dataset) {
      sectionLines.push(`# Dataset: ${ds.source} :: ${ds.dataset}`)
    }
    sectionLines.push(parsed.body || snippet)
    sections.push(sectionLines.join('\n'))
  }

  const orderedImports = [
    'from macroleak import MacroClient',
    ...Array.from(importSet).filter((i) => i !== 'from macroleak import MacroClient').sort(),
  ]

  return [
    `"""`,
    `Macroleak Reproducible Python Script`,
    `Report: ${reportTitle}`,
    `Report ID: ${reportId}`,
    `"""`,
    '',
    ...orderedImports,
    '',
    'client = MacroClient()',
    '',
    sections.join('\n\n'),
    '',
  ].join('\n')
}
