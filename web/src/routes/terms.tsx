import { createFileRoute } from '@tanstack/react-router'
import { LegalPage } from '../legal/LegalPage'
import { routeHead } from '../route-head'
import { getLegalDocument } from '../legal/content'
import { officialDemo, siteSeo, testProtection } from '../studio/site'

export const Route = createFileRoute('/terms')({
  head: ({ match }) => routeHead({
    match,
    title: `Terms of Service · ${siteSeo.siteName || 'Launch Studio'}`,
    description: getLegalDocument('en', 'terms').subtitle,
    siteName: siteSeo.siteName,
    siteUrl: siteSeo.siteUrl,
    canonicalPath: '/terms',
    ogImage: siteSeo.ogImage,
    twitterCard: siteSeo.twitterCard,
    robots: { officialDemo, testProtection },
  }, locale => {
    const doc = getLegalDocument(locale, 'terms')
    return { title: doc.title + ' · ' + (siteSeo.siteName || 'Launch Studio'), description: doc.subtitle }
  }),
  component: () => <LegalPage kind="terms" />,
})
