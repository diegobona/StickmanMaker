import { CommerceNavigation } from '../commerce/navigation.tsx'
import { restoreTheme, ThemeToggle } from '../components/ThemeToggle'
import { HeadContent, Scripts, createRootRoute } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { initialLocale } from '../studio/locale'
import { officialDemo, siteSeo } from '../studio/site'
import styles from '../style.css?url'

const defaultTitle = officialDemo ? 'A7s Builder' : (siteSeo.title || 'Launch Studio')

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: defaultTitle },
    ],
    links: [
      { rel: 'stylesheet', href: styles },
      { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
      { rel: 'apple-touch-icon', href: '/brand/apple-touch-icon.png' },
    ],
  }),
  shellComponent: Document,
  notFoundComponent: () => (
    <main className="main-content">
      <ThemeToggle lang={initialLocale()} />
      <h1>Page not found</h1>
      <a href="/">{defaultTitle}</a>
    </main>
  ),
})

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang={initialLocale()} suppressHydrationWarning>
      <head>
        <script>{restoreTheme}</script>
        <HeadContent />
        <script
          defer
          src="https://www.pvuv.ai/f.js"
          data-site="MkykEQ4U"
          data-api="https://in.pvuv.ai"
        ></script>
      </head>
      <body><CommerceNavigation monitorOnly />
        {children}
        <Scripts />
      </body>
    </html>
  )
}
