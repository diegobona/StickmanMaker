export function randomKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), number => number.toString(16).padStart(2, '0')).join('')
}

function readA7sVisitorId(): string | undefined {
  try {
    const w = globalThis as { a7s?: (cmd: string) => unknown }
    const id = typeof w.a7s === 'function' ? w.a7s('visitor') : undefined
    return typeof id === 'string' && /^[a-f0-9]{32}$/.test(id) ? id : undefined
  } catch {
    return undefined
  }
}

type StoredCheckoutAttempt = { key: string; order?: string; language: string; a7sVisitorId: string | null }

function readCheckoutAttempt(bucket: string, language: string): StoredCheckoutAttempt | null {
  const raw = sessionStorage.getItem(bucket)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<StoredCheckoutAttempt>
    if (parsed && typeof parsed.key === 'string' && typeof parsed.language === 'string') {
      const vid = typeof parsed.a7sVisitorId === 'string' && /^[a-f0-9]{32}$/.test(parsed.a7sVisitorId)
        ? parsed.a7sVisitorId : null
      return { key: parsed.key, order: typeof parsed.order === 'string' ? parsed.order : undefined, language: parsed.language, a7sVisitorId: vid }
    }
  } catch { /* legacy key:order format */ }
  const [priorKey, priorOrder] = raw.split(':')
  return priorKey ? { key: priorKey, order: priorOrder || undefined, language, a7sVisitorId: readA7sVisitorId() ?? null } : null
}

// Keep the same order key and attribution when a checkout request is retried.
export async function createCheckout(
  accountId: string, sku: string, language: string, orders: { id: string; status: string }[],
  send: (form: object) => Promise<{ order: string; url: string }>,
) {
  const bucket = 'starter-checkout:' + accountId + '/' + sku
  const prior = readCheckoutAttempt(bucket, language)
  const completed = Boolean(prior?.order && orders.some(order => order.id === prior.order && ['paid', 'refunded'].includes(order.status)))
  const attempt: StoredCheckoutAttempt = !completed && prior
    ? prior
    : { key: randomKey(), language, a7sVisitorId: readA7sVisitorId() ?? null }
  sessionStorage.setItem(bucket, JSON.stringify(attempt))
  try {
    const form = attempt.a7sVisitorId
      ? { sku, key: attempt.key, language: attempt.language, a7sVisitorId: attempt.a7sVisitorId }
      : { sku, key: attempt.key, language: attempt.language }
    const result = await send(form)
    sessionStorage.setItem(bucket, JSON.stringify({ ...attempt, order: result.order }))
    return result
  } catch (error) {
    if (error instanceof Error && ['checkout_expired', 'idempotency_conflict'].includes(error.message)) {
      sessionStorage.removeItem(bucket)
    }
    throw error
  }
}
