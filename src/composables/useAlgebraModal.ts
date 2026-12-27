import { readonly, ref } from 'vue'
import {
  isSovereignCountryCode,
  type PlaybookLanguage,
  type SovereignCountryCode,
} from '@/api/playbooks'

const isOpen = ref<boolean>(false)
const contextCountry = ref<SovereignCountryCode>('CZ')
const contextLang = ref<PlaybookLanguage>('en')

export function useAlgebraModal() {
  function syncAlgebraContext(opts: {
    country?: string | null
    lang?: PlaybookLanguage | null
  }) {
    if (opts.country && isSovereignCountryCode(opts.country)) {
      contextCountry.value = opts.country
    }
    if (opts.lang === 'en' || opts.lang === 'ru') {
      contextLang.value = opts.lang
    }
  }

  function openAlgebraModal(opts?: {
    country?: string | null
    lang?: PlaybookLanguage | null
  }) {
    if (opts) {
      syncAlgebraContext(opts)
    }
    isOpen.value = true
  }

  function closeAlgebraModal() {
    isOpen.value = false
  }

  function toggleAlgebraModal() {
    isOpen.value = !isOpen.value
  }

  return {
    algebraModalOpen: readonly(isOpen),
    algebraContextCountry: readonly(contextCountry),
    algebraContextLang: readonly(contextLang),
    syncAlgebraContext,
    openAlgebraModal,
    closeAlgebraModal,
    toggleAlgebraModal,
  }
}
