import { createFileRoute } from '@tanstack/react-router'
import { useMarketingLocale } from '../marketing/MarketingLayout'
import { derivePricingView, publicPricingConfig } from '../marketing/pricing-config'
import { routeHead } from '../route-head'
import { marketingCopy } from '../marketing/i18n'
import { publicHref } from '../locale-paths'
import { Wordmark } from '../stickman/Wordmark'
import { pack, packLink, packPrice, pointsPerSecond, welcomePoints } from '../stickman/creditPack'
import { officialDemo, siteSeo, testProtection } from '../studio/site'
import '../studio-theme.css'
import '../marketing/pricing.css'

export const Route = createFileRoute('/pricing')({
  head: ({ match }) => routeHead({
    match,
    title: `Pricing · ${siteSeo.siteName || 'Launch Studio'}`,
    description: 'Buy 6,000 credits for $9.90. Make about ten minutes of stick figure animation with a one-time purchase. No subscription or expiration.',
    siteName: siteSeo.siteName,
    siteUrl: siteSeo.siteUrl,
    canonicalPath: '/pricing',
    ogImage: siteSeo.ogImage,
    twitterCard: siteSeo.twitterCard,
    robots: { officialDemo, testProtection },
  }, locale => {
    const copy = marketingCopy(locale)
    return { title: copy.nav.pricing + ' · ' + (siteSeo.siteName || 'Launch Studio'), description: '一次性购买 6,000 积分，售价 9.90 美元，可制作约 10 分钟火柴人动画。积分永久有效，无需订阅。' }
  }),
  component: PricingPage,
})

const minutes = pack.units / pointsPerSecond / 60
const perMinute = (pack.amount / 100 / minutes).toFixed(2)
// Same-duration, one-time, non-expiring offer. See internal pricing notes for source.
const referenceCents = 1899
const saving = Math.round(100 * (1 - pack.amount / referenceCents))
const referencePrice = '$' + (referenceCents / 100).toFixed(2)

function PricingPage() {
  const { locale, copy } = useMarketingLocale()
  const { creditsName, creditsFeatures } = derivePricingView(publicPricingConfig, copy.pricing, locale)

  const zh = locale === 'zh'
  const home = publicHref('/', locale)
  return (
    <main className="sm-pricing" lang={locale}>
      <nav>
        <a href={home}><Wordmark /></a>
      </nav>
      <section>
        <h1>{zh ? '定价' : 'Pricing'}</h1>
        <p>{zh ? `首次登录赠送 ${welcomePoints} 积分，够制作一条 30 秒动画。`
          : `Get ${welcomePoints} free credits on your first sign-in, enough for a 30-second animation.`}</p>
        <article aria-labelledby="pack-title">
          <h2 id="pack-title">
            <svg aria-hidden="true" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="8.5" cy="8.5" r="6.5" />
              <path d="M8 6h1v5m8.6-2A6.5 6.5 0 1 1 9 17.6m8-4-2 2 2 2" />
            </svg>
            {creditsName}
          </h2>
          <strong>{packPrice}</strong>
          <div className="price-runtime">
            {zh ? `约 ${minutes} 分钟动画 · 每分钟 $${perMinute}` : `~${minutes} minutes of animation · $${perMinute}/min`}
          </div>
          {minutes === 10 && saving > 0 && <details className="price-saving">
            <summary>
              {zh ? <>比竞争对手 <b>约省 {saving}%</b></> : <><b>Save ~{saving}%</b> vs competitors</>}
              <span aria-hidden="true">i</span>
            </summary>
            <p>{zh
              ? `按 2026 年 12 月 24 日一家竞争对手公布的 10 分钟一次性永久积分包价格 ${referencePrice} 与本包 ${packPrice} 比较。各平台的动画效果与配音计费方式可能不同。`
              : `Based on one competitor’s advertised 10-minute, non-expiring credit pack on Dec 24, 2026 (${referencePrice} vs our ${packPrice}). Animation styles and voiceover charges may differ.`}</p>
          </details>}
          <p>{copy.pricing.creditsDesc}</p>
          <ul>
            {creditsFeatures.map(item => <li key={item}>{item}</li>)}
          </ul>
          <a href={packLink(locale)}>{copy.pricing.creditsCta}</a>
        </article>
        <a className="sm-refunds" href={publicHref('/refund',locale)}>{zh ? '退款政策' : 'Refund policy'}</a>
      </section>
    </main>
  )
}
