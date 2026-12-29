import type { FeedCategory, FeedItem, FeedSourceCode } from '@/api/feed'
import {
  FALLBACK_PLAYBOOKS,
  isSovereignCountryCode,
  type SovereignCountryCode,
} from '@/api/playbooks'

export interface FeedPlaybookAction {
  playbookId: string
  moduleCode: string
  playbookTitle: string
  country: SovereignCountryCode
  label: string
  to: string
}

export interface FeedItemEnrichment {
  countries: SovereignCountryCode[]
  playbookIds: string[]
  actions: FeedPlaybookAction[]
}

const SOURCE_DEFAULT_COUNTRY: Partial<Record<FeedSourceCode, SovereignCountryCode>> = {
  ECB: 'EA',
  Fed: 'US',
  CNB: 'CZ',
  BoE: 'UK',
  SNB: 'CH',
  NBP: 'PL',
}

const COUNTRY_KEYWORD_RULES: ReadonlyArray<{
  code: SovereignCountryCode
  pattern: RegExp
}> = [
  { code: 'EA', pattern: /\b(euro\s*area|eurozone|ecb|lagarde|schnabel|lane|guindos|hicp)\b/i },
  { code: 'US', pattern: /\b(u\.?s\.?|united\s+states|fed|fomc|powell|waller|treasury|pce)\b/i },
  { code: 'CZ', pattern: /\b(czech(?:ia)?|cnb|čnb|michl|koruna|czk|prague)\b/i },
  { code: 'PL', pattern: /\b(poland|polish|nbp|glapi[nń]ski|zloty|złoty|pln|warsaw)\b/i },
  { code: 'UK', pattern: /\b(u\.?k\.?|united\s+kingdom|britain|british|boe|bank\s+of\s+england|bailey|gilt|sterling|gbp)\b/i },
  { code: 'CH', pattern: /\b(swiss|switzerland|snb|schlegel|jordan|franc|chf|saron)\b/i },
  { code: 'DE', pattern: /\b(german(?:y)?|bundesbank|nagel|bunds?|destatis)\b/i },
  { code: 'FR', pattern: /\b(france|french|banque\s+de\s+france|villeroy|insee|oat)\b/i },
  { code: 'IT', pattern: /\b(ital(?:y|ian)|banca\s+d'italia|panetta|btp)\b/i },
  { code: 'ES', pattern: /\b(spain|spanish|banco\s+de\s+espa[nñ]a)\b/i },
  { code: 'JP', pattern: /\b(japan(?:ese)?|boj|bank\s+of\s+japan|ueda|yen|jgb)\b/i },
  { code: 'SE', pattern: /\b(swed(?:en|ish)|riksbank|thedeen|sek)\b/i },
  { code: 'NO', pattern: /\b(norw(?:ay|egian)|norges\s+bank|nok)\b/i },
  { code: 'DK', pattern: /\b(denmark|danish|nationalbanken|dkk)\b/i },
  { code: 'HU', pattern: /\b(hungar(?:y|ian)|mnb|forint|huf)\b/i },
  { code: 'SK', pattern: /\b(slovak(?:ia)?|nbs)\b/i },
  { code: 'CA', pattern: /\b(canad(?:a|ian)|bank\s+of\s+canada|macklem|cad)\b/i },
  { code: 'AU', pattern: /\b(australia(?:n)?|rba|bullock|aud)\b/i },
  { code: 'NL', pattern: /\b(netherlands|dutch|dnb|knot)\b/i },
  { code: 'AT', pattern: /\b(austria(?:n)?|oenb|holzmann)\b/i },
]

const PLAYBOOK_BY_ID = new Map(FALLBACK_PLAYBOOKS.map((p) => [p.id, p]))
const PLAYBOOK_BY_CODE = new Map(
  FALLBACK_PLAYBOOKS.map((p) => [p.module_code.toUpperCase(), p]),
)

function normalizePlaybookId(raw: string): string | null {
  const clean = raw.trim()
  if (!clean) return null
  const lower = clean.toLowerCase()
  if (PLAYBOOK_BY_ID.has(lower)) return lower
  const upper = clean.toUpperCase()
  if (upper === 'M0' || upper === 'MATRIX') return 'm0_regime_matrix'
  const byCode = PLAYBOOK_BY_CODE.get(upper)
  if (byCode) return byCode.id
  const prefixMatch = /^(m\d{1,2})\b/i.exec(clean)
  if (prefixMatch?.[1]) {
    const code = prefixMatch[1].toUpperCase()
    if (code === 'M0') return 'm0_regime_matrix'
    return PLAYBOOK_BY_CODE.get(code)?.id ?? null
  }
  return null
}

const PLAYBOOK_KEYWORD_RULES: ReadonlyArray<{
  playbookId: string
  pattern: RegExp
}> = [
  {
    playbookId: 'm6_yield_taylor',
    pattern:
      /\b(rate\s+decision|policy\s+rate|interest\s+rate|monetary\s+policy|repo\s+rate|bank\s+rate|deposit\s+facility|yield\s+curve|term\s+spread|taylor|tightening|easing|basis\s+points|\bbps\b|fomc|governing\s+council|saron)\b/i,
  },
  {
    playbookId: 'm2_conflict_inflation',
    pattern:
      /\b(inflation|disinflation|cpi|hicp|pce|ppi|deflator|price\s+stability|profit\s+margin|markup|cost[-\s]push|pass[-\s]through)\b/i,
  },
  {
    playbookId: 'm5_credit_housing',
    pattern:
      /\b(credit|lending|loan|mortgage|housing|house\s+price|real\s+estate|property|financial\s+stability|macroprudential|countercyclical\s+capital|bank\s+lending)\b/i,
  },
  {
    playbookId: 'm11_hidden_labor_slack',
    pattern:
      /\b(unemployment|labour\s+market|labor\s+market|vacanc(?:y|ies)|beveridge|employment|hours\s+worked|payroll|slack|hoarding|job)\b/i,
  },
  {
    playbookId: 'm4_godley_snowball',
    pattern:
      /\b(fiscal\s+deficit|public\s+debt|sovereign\s+debt|primary\s+balance|sectoral\s+balance|budget\s+deficit|bond\s+issuance|debt\s+sustainability)\b/i,
  },
  {
    playbookId: 'm8_competitiveness_bop',
    pattern:
      /\b(exchange\s+rate|fx|currency|reer|current\s+account|balance\s+of\s+payments|\bbop\b|fdi|competitiveness|capital\s+flow|depreciation|appreciation)\b/i,
  },
  {
    playbookId: 'm1_tot_rgdi',
    pattern:
      /\b(terms\s+of\s+trade|real\s+income|rgdi|purchasing\s+power|import\s+price|energy\s+shock|tariff|trade\s+shock)\b/i,
  },
  {
    playbookId: 'm7_cycle_markov',
    pattern:
      /\b(recession|business\s+cycle|industrial\s+production|retail\s+sales|pmi|contraction|nowcast|turning\s+point|economic\s+outlook|gdp\s+growth)\b/i,
  },
  {
    playbookId: 'm3_labor_share',
    pattern: /\b(wage\s+growth|real\s+wage|collective\s+bargaining|labor\s+share|labour\s+share|self[-\s]employ)\b/i,
  },
  {
    playbookId: 'm9_cofog_crowding',
    pattern: /\b(public\s+investment|government\s+spending|cofog|crowding\s+out|fiscal\s+impulse|defense\s+spending)\b/i,
  },
  {
    playbookId: 'm10_demographics_solow',
    pattern: /\b(demograph|ageing|aging|potential\s+growth|solow|tfp|total\s+factor\s+productivity|r&d|long[-\s]run\s+growth)\b/i,
  },
  {
    playbookId: 'm12_tax_scale_tfp',
    pattern: /\b(tax\s+wedge|corporate\s+tax|eatr|sme|firm\s+size|micro[-\s]firm|productivity\s+cliff|taxation)\b/i,
  },
  {
    playbookId: 'm13_income_inequality',
    pattern: /\b(inequality|gini|lorenz|palma|income\s+distribution|income\s+share|quintile|decile|income\s+gap|wealth\s+gap)\b/i,
  },
  {
    playbookId: 'm14_household_debt_fragility',
    pattern: /\b(household\s+debt|hand[-\s]to[-\s]mouth|mortgage\s+arrears|debt\s+burden|over[-\s]indebted|dwa|hfcs|wealth\s+distribution)\b/i,
  },
]

const CATEGORY_DEFAULT_PLAYBOOKS: Record<FeedCategory, string[]> = {
  Policy: ['m6_yield_taylor', 'm2_conflict_inflation'],
  Forecast: ['m7_cycle_markov', 'm2_conflict_inflation'],
  Speech: ['m6_yield_taylor', 'm0_regime_matrix'],
  Research: ['m0_regime_matrix', 'm7_cycle_markov'],
}

export function resolveFeedItemEnrichment(
  item: Pick<
    FeedItem,
    'source' | 'category' | 'title' | 'summary' | 'tags' | 'country_tags' | 'playbook_hints'
  >,
): FeedItemEnrichment {
  const countries: SovereignCountryCode[] = []
  const pushCountry = (raw: string | undefined | null) => {
    if (!raw) return
    const upper = raw.trim().toUpperCase()
    const normalized = upper === 'GB' ? 'UK' : upper === 'EZ' || upper === 'EUR' ? 'EA' : upper
    if (isSovereignCountryCode(normalized) && !countries.includes(normalized)) {
      countries.push(normalized)
    }
  }

  // 1. Honor explicit backend country_tags first
  if (Array.isArray(item.country_tags)) {
    for (const c of item.country_tags) {
      pushCountry(c)
    }
  }

  // 2. Source institution anchor sovereign
  pushCountry(SOURCE_DEFAULT_COUNTRY[item.source])

  // 3. Deterministic text inference from title, summary & tags
  const haystack = `${item.title} ${item.summary} ${(item.tags ?? []).join(' ')}`
  for (const rule of COUNTRY_KEYWORD_RULES) {
    if (rule.pattern.test(haystack)) {
      pushCountry(rule.code)
    }
    if (countries.length >= 4) break
  }

  // 4. Fallback for multi-country institutions (BIS / OECD) when no country keyword matched
  if (countries.length === 0) {
    if (item.source === 'BIS' || item.source === 'OECD') {
      pushCountry('EA')
      pushCountry('US')
    } else {
      pushCountry('EA')
    }
  }

  const playbookIds: string[] = []
  const pushPlaybook = (raw: string | undefined | null) => {
    if (!raw) return
    const norm = normalizePlaybookId(raw)
    if (norm && !playbookIds.includes(norm)) {
      playbookIds.push(norm)
    }
  }

  // 1. Honor explicit backend playbook_hints first
  if (Array.isArray(item.playbook_hints)) {
    for (const hint of item.playbook_hints) {
      pushPlaybook(hint)
    }
  }

  // 2. Deterministic keyword inference
  for (const rule of PLAYBOOK_KEYWORD_RULES) {
    if (rule.pattern.test(haystack)) {
      pushPlaybook(rule.playbookId)
    }
    if (playbookIds.length >= 3) break
  }

  // 3. Category fallback
  if (playbookIds.length === 0) {
    const defaults = CATEGORY_DEFAULT_PLAYBOOKS[item.category] ?? ['m0_regime_matrix']
    for (const pbId of defaults) {
      pushPlaybook(pbId)
    }
  }

  const primaryCountry = countries[0] ?? 'EA'
  const actions: FeedPlaybookAction[] = []
  for (const pbId of playbookIds.slice(0, 2)) {
    const pb = PLAYBOOK_BY_ID.get(pbId)
    if (!pb) continue
    const code = pb.module_code === 'MATRIX' ? 'M0' : pb.module_code
    actions.push({
      playbookId: pb.id,
      moduleCode: code,
      playbookTitle: pb.title,
      country: primaryCountry,
      label: `Analyze ${code} · ${primaryCountry} ↗`,
      to: `/?playbook=${encodeURIComponent(pb.id)}&country=${encodeURIComponent(primaryCountry)}`,
    })
  }

  // If multiple sovereigns detected and only 1 playbook matched, add second sovereign comparison link
  if (actions.length === 1 && countries.length >= 2 && actions[0]) {
    const secondCountry = countries[1]!
    const first = actions[0]
    actions.push({
      playbookId: first.playbookId,
      moduleCode: first.moduleCode,
      playbookTitle: first.playbookTitle,
      country: secondCountry,
      label: `Analyze ${first.moduleCode} · ${secondCountry} ↗`,
      to: `/?playbook=${encodeURIComponent(first.playbookId)}&country=${encodeURIComponent(secondCountry)}`,
    })
  }

  return {
    countries,
    playbookIds,
    actions,
  }
}
