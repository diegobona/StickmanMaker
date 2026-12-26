// Public offer only. Stripe's Price ID is bound server-side in A7S COMMERCE_CATALOG.
export const pack = {
  sku: 'stickman-6600', kind: 'pack', amount: 990, currency: 'USD', units: 6600,
} as const
export const pointsPerSecond = 10
export const newScriptPoints = 30
export const trialRegenerations = 2
export const welcomePoints = 330
export const defaultSeconds = 30
export const packMinutes = Math.floor(pack.units / (newScriptPoints + defaultSeconds * pointsPerSecond)) * defaultSeconds / 60
export const packPrice = '$' + (pack.amount / 100).toFixed(2)
export const packLink = (locale: string) => '/account?sku=' + pack.sku + '&lang=' + locale

export function matchesPack(product: { sku: string; kind: string; amount: number; currency: string; units: number }) {
  return product.sku === pack.sku && product.kind === pack.kind && product.units === pack.units &&
    product.amount === pack.amount && product.currency === pack.currency
}

export function packCatalog(priceId?: string) {
  if (priceId && !/^price_[a-zA-Z0-9_]+$/.test(priceId)) throw Error('Expected a Stripe Price ID')
  return JSON.stringify({ defaultProvider: 'stripe', products: [{
    ...pack,
    refs: priceId ? { stripe: priceId } : {},
    display: {
      zh: { name: '6,600 积分包', description: '一次性购买，积分永久有效，可重复购买。' },
      en: { name: '6,600 credits', description: 'One-time purchase. Credits never expire. Buy again anytime.' },
    },
  }] })
}
