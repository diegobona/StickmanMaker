import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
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
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    function dismiss(e: PointerEvent) {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [open])
  function close() {
    setOpen(false)
    toggle.current?.focus()
  }
  const label = lang === 'en' ? 'Language' : '切换语言'
  return <div className="sm-locale" ref={root}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}
    onKeyDown={e => { if (open && e.key === 'Escape') close() }}>
    <button type="button" ref={toggle} className="sm-language" aria-label={label} title={label}
      aria-expanded={open} onClick={() => setOpen(!open)}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" aria-hidden="true">
        <path d="M2 5h12M8 2v3m4 0c-1 5-4.5 9-9 11M5 8c1 2.5 3 5 6 6.5M12 21l5-12 5 12m-8-4h6"/>
      </svg>
    </button>
    {open && <div className="sm-locales">
      {(['en','zh'] as const).map(code => <button type="button" key={code} lang={code}
        aria-pressed={code === lang} onClick={() => { chooseLanguage(code); close() }}>
        <small aria-hidden="true">{code === 'en' ? 'US' : 'CN'}</small>{code === 'en' ? 'English' : '中文'}
      </button>)}
    </div>}
  </div>
}
