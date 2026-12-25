import { computed, ref } from 'vue'

export type MacroleakThemeMode = 'light' | 'dark'

export interface MacroleakThemePalette {
  bgCanvas: string
  bgElevated: string
  bgSubtle: string
  bgMuted: string
  borderHairline: string
  borderStrong: string
  inkPrimary: string
  inkSecondary: string
  inkMuted: string
  accentPrimary: string
  accentInk: string
  accentText: string
  accentSecondary: string
  semanticPositive: string
  semanticNegative: string
  semanticWarning: string
  semanticNeutral: string
  chartPalette: readonly [string, string, string, string, string, string, string, string]
  netOverlayColors: readonly [string, string, string, string]
  overlayColors: {
    zscore: string
    volatility: string
    drawdown: string
    trendLine: string
    baseline: string
  }
  spreadPolarityColors: {
    higherGoodPos: string
    higherGoodNeg: string
    neutralPos: string
    neutralNeg: string
  }
  heatmapScale: readonly [string, string, string, string, string]
}

export const MACROLEAK_TYPOGRAPHY = {
  sans: "'Instrument Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  display: "'Instrument Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
} as const

// Light: ECB Alabaster (L-01) + Sakura Kasumi
export const LIGHT_THEME_PALETTE: MacroleakThemePalette = {
  bgCanvas: '#F3F5F7',
  bgElevated: '#FFFFFF',
  bgSubtle: '#E9EEF2',
  bgMuted: '#DCE3EA',
  borderHairline: '#CED7E0',
  borderStrong: '#A4B2C0',
  inkPrimary: '#101B27',
  inkSecondary: '#2D3D4E',
  inkMuted: '#4B5B6D',
  accentPrimary: '#DFA1B3',
  accentInk: '#121820',
  accentText: '#A4516B',
  accentSecondary: '#33506B',
  semanticPositive: '#0D695F',
  semanticNegative: '#AD1538',
  semanticWarning: '#96460B',
  semanticNeutral: '#465668',
  chartPalette: [
    '#C26B86',
    '#1F3A56',
    '#0D695F',
    '#96460B',
    '#3E3699',
    '#0369A1',
    '#8F1639',
    '#465668',
  ],
  netOverlayColors: ['#101B27', '#B33B0A', '#3E3699', '#003399'],
  overlayColors: {
    zscore: '#3E3699',
    volatility: '#96460B',
    drawdown: '#AD1538',
    trendLine: '#0D695F',
    baseline: '#4B5B6D',
  },
  spreadPolarityColors: {
    higherGoodPos: '#0D695F',
    higherGoodNeg: '#AD1538',
    neutralPos: '#33506B',
    neutralNeg: '#96460B',
  },
  heatmapScale: ['#003399', '#5A87C5', '#E9EEF2', '#D46848', '#AD1538'],
}

// Dark: Macrobond Graphite (D-03) + Sakura Kasumi
export const DARK_THEME_PALETTE: MacroleakThemePalette = {
  bgCanvas: '#151618',
  bgElevated: '#1C1E21',
  bgSubtle: '#25272B',
  bgMuted: '#2E3136',
  borderHairline: '#34383E',
  borderStrong: '#4D525B',
  inkPrimary: '#ECECEC',
  inkSecondary: '#BABBBE',
  inkMuted: '#92959B',
  accentPrimary: '#E6A1B5',
  accentInk: '#141215',
  accentText: '#E6A1B5',
  accentSecondary: '#6E9ECF',
  semanticPositive: '#4EB883',
  semanticNegative: '#E26C64',
  semanticWarning: '#DAA141',
  semanticNeutral: '#9699A0',
  chartPalette: [
    '#E6A1B5',
    '#DA8850',
    '#4EB883',
    '#E26C64',
    '#5DB0A8',
    '#AD8EC9',
    '#D9AF4B',
    '#9FA3AA',
  ],
  netOverlayColors: ['#ECECEC', '#E26C64', '#DA8850', '#649FD8'],
  overlayColors: {
    zscore: '#AD8EC9',
    volatility: '#DAA141',
    drawdown: '#E26C64',
    trendLine: '#4EB883',
    baseline: '#92959B',
  },
  spreadPolarityColors: {
    higherGoodPos: '#4EB883',
    higherGoodNeg: '#E26C64',
    neutralPos: '#6E9ECF',
    neutralNeg: '#DA8850',
  },
  heatmapScale: ['#4982BA', '#2F465E', '#27292D', '#7D4542', '#E26C64'],
}

const THEME_STORAGE_KEY = 'macroleak:theme'

function readInitialTheme(): MacroleakThemeMode {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.getAttribute('data-theme')
    if (attr === 'dark' || attr === 'light') return attr
  }
  if (typeof localStorage !== 'undefined') {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY)
      if (saved === 'dark' || saved === 'light') return saved
    } catch {
      // Ignore storage access errors
    }
  }
  return 'light'
}

function applyThemeToDom(mode: MacroleakThemeMode): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', mode)
    document.documentElement.style.colorScheme = mode
  }
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, mode)
    } catch {
      // Ignore storage quota / privacy errors
    }
  }
}

const themeRef = ref<MacroleakThemeMode>(readInitialTheme())
applyThemeToDom(themeRef.value)

export function getActiveThemeMode(): MacroleakThemeMode {
  return themeRef.value
}

export function getActiveThemePalette(): MacroleakThemePalette {
  return themeRef.value === 'dark' ? DARK_THEME_PALETTE : LIGHT_THEME_PALETTE
}

export function useTheme() {
  const isDark = computed(() => themeRef.value === 'dark')
  const palette = computed<MacroleakThemePalette>(() =>
    themeRef.value === 'dark' ? DARK_THEME_PALETTE : LIGHT_THEME_PALETTE,
  )

  const setTheme = (next: MacroleakThemeMode) => {
    themeRef.value = next
    applyThemeToDom(next)
  }

  const toggleTheme = () => {
    setTheme(themeRef.value === 'dark' ? 'light' : 'dark')
  }

  return {
    theme: themeRef,
    isDark,
    palette,
    typography: MACROLEAK_TYPOGRAPHY,
    setTheme,
    toggleTheme,
  }
}
