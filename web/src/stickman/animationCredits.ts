import { CommerceError, digest, sql, type Database } from '../commerce/db.ts'
import { availableCredits, releaseTask, reserveTask, settleTask, type AccountContext } from '../commerce/tasks.ts'
import type { BillingEnv } from '../commerce/billing.ts'
import { pack, pointsPerSecond, newScriptPoints, trialRegenerations } from './creditPack.ts'

const prefix = 'stickman-animation-'

// Only the existing, unconfigured loopback preview keeps its separate demo wallet.
// A purchased pack always uses the account's A7S balance, even after a refund.
export async function usesCommerce(db: Database, scope: AccountContext, env: BillingEnv) {
  if (env.COMMERCE_LOCAL_PREVIEW !== 'true' || env.COMMERCE_MODE !== 'test' ||
      env.STRIPE_ENABLED === 'true' || env.STRIPE_KEEP_EXISTING === 'true') return true
  return Boolean(await sql(db, 'SELECT 1 FROM starter_orders WHERE account_id=? AND sku IN (?, \'stickman-6000\', \'stickman-2400\') LIMIT 1',
    scope.accountId, pack.sku).first())
}

// Match the renderer's purchase check. Restoring trial credits via an admin
// adjustment must not unlock paid features or change a trial into paid usage.
async function trialOnly(db: Database, scope: AccountContext) {
  return !!await sql(db, `SELECT 1 FROM starter_orders w WHERE w.account_id=?
    AND w.request_key='signup-welcome' AND w.provider='admin' AND w.status='paid'
    AND NOT EXISTS (SELECT 1 FROM starter_orders p WHERE p.account_id=w.account_id
      AND p.environment=w.environment AND p.provider<>'admin' AND p.kind='pack'
      AND p.status='paid' AND p.units>0 AND p.minor_amount>0)`, scope.accountId).first()
}

// This ledger prefix contains full scripts (30 or 0) and animation holds
// (at least 10 seconds). Shortening and expanding never reserve a task.
async function trialDrafts(db: Database, scope: AccountContext) {
  const row = await sql(db, `SELECT
      COUNT(CASE WHEN units=? AND state='spent' THEN 1 END) AS delivered,
      COUNT(CASE WHEN units=0 THEN 1 END) AS used
    FROM starter_tasks WHERE account_id=? AND task_key GLOB ? AND state IN ('held','spent')`,
    newScriptPoints, scope.accountId, prefix + '*').first<{ delivered: number; used: number }>()
  if (!row) throw new CommerceError('unavailable', 503)
  return row.delivered ? { freeRegenerationsRemaining: Math.max(0, trialRegenerations - row.used) } : {}
}

function quote(path: string, body: Record<string, unknown>) {
  if (path === 'draft') return body.revision === 'shorten' || body.revision === 'expand' ? 0 : newScriptPoints
  if (path === 'resume' && Number.isSafeInteger(body.quote) && Number(body.quote) > 0 && Number(body.quote) <= 180 * pointsPerSecond)
    return Number(body.quote)
  const seconds = body.seconds
  const credit = body.draftCredit ?? 0
  if (path !== 'film' || typeof seconds !== 'number' || !Number.isInteger(seconds) || seconds < 10 || seconds > 180 ||
      credit !== 0) throw new CommerceError('invalid_input')
  return seconds * pointsPerSecond
}

type Send = (signedPath: string) => Promise<Response>

export async function animationCommerce(db: Database, scope: AccountContext, path: string, id: string,
  body: string, send: Send, expectsTrial = false): Promise<Response> {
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
    const trial = await trialOnly(db, scope)
    return Response.json({ ...view, ...(trial ? { trial: true, ...await trialDrafts(db, scope) } : {}), balance: (await availableCredits(db, scope))?.units ?? 0 })
  }

  const input = JSON.parse(body)
  const price = quote(path, input)
  const trial = path !== 'resume' && await trialOnly(db, scope)
  let units = price
  let cap
  if (trial) {
    const duration = path === 'film' ? input.seconds : input.targetSeconds
    if (!Number.isInteger(duration) || duration < 10 || duration > 30)
      return Response.json({error:'trial_limit'}, {status:400})
  }
  // The private writer still uses the full-script route for a free replacement.
  // Its reservation, not a client-supplied flag, determines the actual debit.
  const route = 'commerce/' + price + '/' + path
  if (!price) return send(route)
  if (path === 'draft') {
    const prior = await sql(db, 'SELECT units FROM starter_tasks WHERE account_id=? AND task_key=?',
      scope.accountId, prefix + id).first<{ units: number }>()
    // Polls retain the initial price, including when checkout completes mid-request.
    if (prior) units = prior.units
    else if (trial) {
      const { freeRegenerationsRemaining } = await trialDrafts(db, scope)
      if (freeRegenerationsRemaining !== undefined) units = 0
      if (((await availableCredits(db,scope))?.units ?? 0) < units + input.targetSeconds * pointsPerSecond)
        throw new CommerceError('insufficient_credits',402)
      cap = units === 0
        ? { prefix, maximum: trialRegenerations, code: 'trial_regeneration_limit' }
        : { prefix, maximum: 1, code: 'trial_changed' }
    } else if (expectsTrial) throw new CommerceError('trial_changed',409)
  }
  const { task } = await reserveTask(db, scope, {
    taskKey: prefix + id, inputHash: await digest(path + '\n' + body), units, cap,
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
  if (path === 'draft' && response.ok && response.status !== 202 && (trial || units === 0)) {
    const draft = await response.json() as Record<string, unknown>
    return Response.json({ ...draft, draftPoints: units, ...(trial ? await trialDrafts(db, scope) : {}) })
  }
  return response
}
