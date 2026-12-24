import { createFileRoute } from '@tanstack/react-router'
import { routeHead, routeLanguage } from '../route-head'
import { brandName, officialDemo, siteSeo, testProtection } from '../studio/site'
import { Creator } from '../stickman/Creator'
import { StudioLanguage, titles, descriptions } from '../stickman/studioLocale'
import { initialLocale } from '../studio/locale'

const defaultTitle = officialDemo ? 'A7s Builder' : (siteSeo.title || 'Launch Studio')

export const Route = createFileRoute('/')({
  head: ({ match }) => ({
    scripts: [{type:'application/ld+json',children:JSON.stringify({
      '@context':'https://schema.org', '@graph': [
        {'@type':'WebSite',name:brandName,url:siteSeo.siteUrl,inLanguage:['en','zh']},
        {'@type':'WebApplication',name:brandName,url:siteSeo.siteUrl,
          applicationCategory:'MultimediaApplication',operatingSystem:'Web',
          image: String(siteSeo.siteUrl) + siteSeo.ogImage,
          description: descriptions[routeLanguage(match) === 'zh' ? 'zh' : 'en']},
      ],
    })}],
    ...routeHead({
      match,
      title: titles[(routeLanguage(match) ?? initialLocale()) === 'zh' ? 'zh' : 'en'],
      siteName: officialDemo ? 'A7s Builder' : (siteSeo.siteName || defaultTitle),
      description: descriptions[routeLanguage(match) === 'zh' ? 'zh' : 'en'],
      siteUrl: siteSeo.siteUrl,
      canonicalPath: '/',
      ogImage: siteSeo.ogImage,
      twitterCard: siteSeo.twitterCard,
      robots: { officialDemo, testProtection },
    }),
  }),
  component: () => <StudioLanguage initial={initialLocale()}><Creator /></StudioLanguage>,
  headers: () => ({ 'Cache-Control': 'private, no-store', Vary: 'Accept-Language' }),
})
