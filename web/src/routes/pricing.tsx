import { createFileRoute } from '@tanstack/react-router'
import { useMarketingLocale } from '../marketing/MarketingLayout'
import { derivePricingView, publicPricingConfig } from '../marketing/pricing-config'
import { routeHead } from '../route-head'
import { marketingCopy } from '../marketing/i18n'
import { packLink, packPrice } from '../stickman/creditPack'
import { officialDemo, siteSeo, testProtection } from '../studio/site'
import '../marketing/pricing.css'

export const Route = createFileRoute('/pricing')({
  head: ({ match }) => routeHead({
    match,
    title: `Pricing · ${siteSeo.siteName || 'Launch Studio'}`,
    description: 'Buy 2,400 credits for $9.90. Make about four minutes of stick figure animation with a one-time purchase. No subscription or expiration.',
    siteName: siteSeo.siteName,
    siteUrl: siteSeo.siteUrl,
    canonicalPath: '/pricing',
    ogImage: siteSeo.ogImage,
    twitterCard: siteSeo.twitterCard,
    robots: { officialDemo, testProtection },
  }, locale => {
    const copy = marketingCopy(locale)
    return { title: copy.nav.pricing + ' · ' + (siteSeo.siteName || 'Launch Studio'), description: '一次性购买 2,400 积分，售价 9.90 美元，可制作约 4 分钟火柴人动画。积分永久有效，无需订阅。' }
  }),
  component: PricingPage,
})

function PricingPage() {
  const { locale, copy } = useMarketingLocale()
  const { creditsName, creditsFeatures } = derivePricingView(publicPricingConfig, copy.pricing, locale)

  return (
    <main className="sm-pricing">
      <article aria-labelledby="pack-title">
        <h1 id="pack-title">
          <svg aria-hidden="true" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="8.5" cy="8.5" r="6.5" />
            <path d="M8 6h1v5m8.6-2A6.5 6.5 0 1 1 9 17.6m8-4-2 2 2 2" />
          </svg>
          {creditsName}
        </h1>
        <strong>{packPrice}</strong>
        <p>{copy.pricing.creditsDesc}</p>
        <ul>
          {creditsFeatures.map(item => <li key={item}>{item}</li>)}
        </ul>
        <a href={packLink(locale)}>{copy.pricing.creditsCta}</a>
      </article>
    </main>
  )
}
