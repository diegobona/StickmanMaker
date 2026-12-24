import { createFileRoute } from '@tanstack/react-router'
import { routeHead, routeLanguage } from '../route-head'
import { officialDemo, siteSeo, testProtection } from '../studio/site'
import { Creator } from '../stickman/Creator'
import { StudioLanguage, titles } from '../stickman/studioLocale'
import { initialLocale } from '../studio/locale'

const defaultTitle = officialDemo ? 'A7s Builder' : (siteSeo.title || 'Launch Studio')

export const Route = createFileRoute('/')({
  head: ({ match }) => routeHead({
    match,
    title: titles[(routeLanguage(match) ?? initialLocale()) === 'zh' ? 'zh' : 'en'],
    siteName: officialDemo ? 'A7s Builder' : (siteSeo.siteName || defaultTitle),
    description: (routeLanguage(match) ?? initialLocale()) === 'zh' ? siteSeo.description :
      'Turn an idea into a stick figure animation with a custom cast, visual style and video length.',
    siteUrl: siteSeo.siteUrl,
    canonicalPath: '/',
    ogImage: siteSeo.ogImage,
    twitterCard: siteSeo.twitterCard,
    robots: { officialDemo, testProtection },
  }),
  component: () => <StudioLanguage initial={initialLocale()}><Creator /></StudioLanguage>,
  headers: () => ({ 'Cache-Control': 'private, no-store', Vary: 'Accept-Language' }),
})
