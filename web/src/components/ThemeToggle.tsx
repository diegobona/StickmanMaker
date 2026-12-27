const preference = 'stickman.theme'

// Use the same document attribute for initial paint and subsequent navigation.
export const restoreTheme = `try{if(localStorage.getItem('${preference}')==='light')document.documentElement.dataset.theme='light'}catch{}`

const labels: Record<string, string> = {
  en: 'Switch light or dark mode',
  zh: '切换深色或浅色模式',
  de: 'Hellen oder dunklen Modus wechseln',
  es: 'Cambiar entre modo claro y oscuro',
  fr: 'Basculer entre les modes clair et sombre',
  ja: 'ライトモードとダークモードを切り替える',
  ko: '라이트 모드와 다크 모드 전환',
  pt: 'Alternar entre o modo claro e o escuro',
}

function switchTheme() {
  const root = document.documentElement
  const next = root.dataset.theme === 'light' ? 'dark' : 'light'
  root.dataset.theme = next
  try {
    localStorage.setItem(preference, next)
  } catch {
    // Browsers with storage disabled can still switch the current page.
  }
}

export function ThemeToggle({ lang }: { lang: string }) {
  const label = labels[lang] ?? labels.en
  return (
    <button type="button" className="sm-theme-toggle" aria-label={label} title={label} onClick={switchTheme}>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8">
        <g className="sm-sun">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
        </g>
        <path className="sm-moon" d="M20.8 14A9.15 9.15 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z" />
      </svg>
    </button>
  )
}
