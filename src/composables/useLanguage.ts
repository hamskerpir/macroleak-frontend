import { computed, ref } from 'vue'
import type { PlaybookLanguage } from '@/api/playbooks'

export type MacroleakLanguage = PlaybookLanguage

const LANG_STORAGE_KEY = 'macroleak:lang'
const LEGACY_GUIDE_LANG_KEY = 'macroleak:lightbox-guide-lang'

function readInitialLanguage(): MacroleakLanguage {
  if (typeof localStorage !== 'undefined') {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY)
      if (saved === 'en' || saved === 'ru') return saved
      const legacy = localStorage.getItem(LEGACY_GUIDE_LANG_KEY)
      if (legacy === 'en' || legacy === 'ru') return legacy
    } catch {
      // Ignore storage access errors
    }
  }
  return 'en'
}

function applyLanguageToDom(mode: MacroleakLanguage): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('lang', mode)
  }
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LANG_STORAGE_KEY, mode)
    } catch {
      // Ignore storage quota / privacy errors
    }
  }
}

const langRef = ref<MacroleakLanguage>(readInitialLanguage())
applyLanguageToDom(langRef.value)

export function getActiveLanguage(): MacroleakLanguage {
  return langRef.value
}

export function useLanguage() {
  const isRu = computed(() => langRef.value === 'ru')

  const setLang = (next: MacroleakLanguage) => {
    if (langRef.value === next) return
    langRef.value = next
    applyLanguageToDom(next)
  }

  const toggleLang = () => {
    setLang(langRef.value === 'en' ? 'ru' : 'en')
  }

  return {
    lang: langRef,
    isRu,
    setLang,
    toggleLang,
  }
}
