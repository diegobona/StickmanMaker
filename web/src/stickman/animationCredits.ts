import { CommerceError, digest, sql, type Database } from '../commerce/db.ts'
import { availableCredits, releaseTask, reserveTask, settleTask, type AccountContext } from '../commerce/tasks.ts'
import type { BillingEnv } from '../commerce/billing.ts'
import { pack, pointsPerSecond, newScriptPoints } from './creditPack.ts'

const prefix = 'stickman-animation-'

// Only the existing, unconfigured loopback preview keeps its separate demo wallet.
// A purchased pack always uses the account's A7S balance, even after a refund.
export async function usesCommerce(db: Database, scope: AccountContext, env: BillingEnv) {
  if (env.COMMERCE_LOCAL_PREVIEW !== 'true' || env.COMMERCE_MODE !== 'test' ||
      env.STRIPE_ENABLED === 'true' || env.STRIPE_KEEP_EXISTING === 'true') return true
  return Boolean(await sql(db, 'SELECT 1 FROM starter_orders WHERE account_id=? AND sku=? LIMIT 1',
    scope.accountId, pack.sku).first())
}

function quote(path: string, body: Record<string, unknown>) {
  if (path === 'draft') return body.revision === 'shorten' || body.revision === 'expand' ? 0 : newScriptPoints
  if (path === 'resume' && Number.isSafeInteger(body.quote) && Number(body.quote) > 0 && Number(body.quote) <= 180 * pointsPerSecond)
    return Number(body.quote)
  const seconds = body.seconds
  const credit = body.draftCredit ?? 0
  if (path !== 'film' || typeof seconds !== 'number' || !Number.isInteger(seconds) || seconds < 10 || seconds > 180 ||
      (credit !== 0 && credit !== newScriptPoints)) throw new CommerceError('invalid_input')
  // The signed companion independently checks the exact quote against the
  // original paid draft, or the failed job on resume, before starting work.
  return seconds * pointsPerSecond - credit
}

type Send = (signedPath: string) => Promise<Response>

export async function animationCommerce(db: Database, scope: AccountContext, path: string, id: string,
  body: string, send: Send): Promise<Response> {
  if (!body) {
    const response = await send('commerce/' + path)
    if (!response.ok || path !== 'jobs') return response
    // Reconcile only this account's held animation tasks. Never infer delivery
    // from client-side state, a network error, or the checkout return URL.
    const { outcomes, ...view } = await response.json() as { outcomes: Record<string, string> }
    if (!outcomes || typeof outcomes !== 'object') throw new CommerceError('unavailable', 503)
    const held = await sql(db, `SELECT id, task_key FROM starter_tasks
      WHERE account_id=? AND state='held' AND task_key GLOB ?`, scope.accountId, prefix + '*')
      .all<{ id: string; task_key: string }>()
    for (const task of held.results) {
      const state = outcomes[task.task_key.slice(prefix.length)]
      if (state === 'spent') await settleTask(db, task.id)
      if (state === 'released') await releaseTask(db, task.id)
    }
    return Response.json({ ...view, balance: (await availableCredits(db, scope))?.units ?? 0 })
  }

  const units = quote(path, JSON.parse(body))
  const route = 'commerce/' + units + '/' + path
  if (!units) return send(route)
  const { task } = await reserveTask(db, scope, {
    taskKey: prefix + id, inputHash: await digest(path + '\n' + body), units,
  })
  if (task.state === 'released') return Response.json({}, { status: path === 'draft' ? 422 : 400 })
  const response = await send(route)
  if (task.state === 'held') {
    if (path === 'draft' && response.ok && response.status !== 202) await settleTask(db, task.id)
    else if ([400, 403, 422].includes(response.status) ||
      (response.status === 409 && path === 'film' &&
        (await response.clone().json() as {error?:string}).error === 'draft_credit_changed')) {
      await releaseTask(db, task.id)
    }
  }
  return response
}
