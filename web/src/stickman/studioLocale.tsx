import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { english } from './studioEnglish'
import type { Profile } from './identities'

type Language = 'zh' | 'en'
const LocaleContext = createContext<{lang: Language; choose: (next: Language) => void}>({
  lang: 'zh', choose: () => {},
})
const supported = (value: string | null) => {
  const lang = value?.trim().toLowerCase().split('-')[0]
  return lang === 'zh' || lang === 'en' ? lang : undefined
}

export const titles = {
  en: 'Stickman Studio · AI Stick Figure Animation Maker',
  zh: 'Stickman Studio · AI 火柴人动画制作',
}

export function StudioLanguage({ children, initial }: { children: ReactNode; initial: string }) {
  const [lang, setLang] = useState<Language>(() => supported(initial) ?? 'en')
  useEffect(() => {
    function restore() {
      const requested = supported(new URL(location.href).searchParams.get('lang'))
      try {
        if (requested) localStorage.setItem('starter.language', requested)
        const preference = requested ?? supported(localStorage.getItem('starter.language'))
        if (preference) setLang(preference)
      } catch { if (requested) setLang(requested) }
    }
    restore()
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [])
  useEffect(() => {
    document.documentElement.lang = lang
    document.title = titles[lang]
  }, [lang])
  function choose(next: Language) {
    setLang(next)
    const url = new URL(location.href)
    url.searchParams.set('lang', next)
    history.replaceState(history.state, '', url)
    try { localStorage.setItem('starter.language', next) } catch { /* Storage is optional. */ }
  }
  return <LocaleContext.Provider value={{lang, choose}}>{children}</LocaleContext.Provider>
}

const copy = {
  en: (label: string) => Object.hasOwn(english, label) ? english[label] : label,
  zh: (label: string) => label,
}
export function useStudioLocale() {
  const { lang, choose } = useContext(LocaleContext)
  const roleName = (role: Profile) => lang === 'en' && !('origin' in role) && role.en ? role.en : role.name
  return { lang, chooseLanguage: choose, ui: copy[lang], roleName }
}

export function LanguageSwitch() {
  const { lang, chooseLanguage } = useStudioLocale()
  const next = lang === 'zh' ? 'en' : 'zh'
  const label = next === 'en' ? 'Switch to English' : '切换到简体中文'
  return <button type="button" lang={next} className="sm-language" aria-label={label} title={label}
    onClick={() => chooseLanguage(next)}>
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <circle cx="12" cy="12" r="10" /><ellipse cx="12" cy="12" rx="4.5" ry="10" /><path d="M2 12h20" />
    </svg>
    {next === 'en' ? 'EN' : '中文'}
  </button>
}
