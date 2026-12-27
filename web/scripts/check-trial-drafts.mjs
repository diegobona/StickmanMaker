// Offline contract test: website -> signed service -> Studio -> SQLite ledger.
// Only Cloudflare storage and the writer / renderer are simulated.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fixture, origin, seedIdentity } from '../commerce/tests/fixture.ts'
import { digest } from '../src/commerce/db.ts'
import { pack } from '../src/stickman/creditPack.ts'
import { stickmanHttp } from '../src/stickman/service.ts'

const hooks = registerHooks({
  resolve(specifier, context, next) {
    return specifier === 'cloudflare:workers'
      ? { shortCircuit: true, url: 'data:text/javascript,export class DurableObject {}' }
      : next(specifier, context)
  },
})
const { default: worker, Studio } = await import('./animation-live/worker.ts')
hooks.deregister()
globalThis.FixedLengthStream = class extends TransformStream {
  constructor(expected) {
    let length = 0
    super({
      transform(chunk, controller) { length += chunk.byteLength; controller.enqueue(chunk) },
      flush() { assert.equal(length, expected) },
    })
  }
}
const { sqlite, db, env } = fixture()
const { context, cookie } = await seedIdentity(sqlite, 'trial-drafts')
const owner = context.accountId
function grant(trial) {
  const id = crypto.randomUUID()
  const [provider, sku, amount, units] = trial
    ? ['admin', 'signup-welcome', 0, 330] : ['stripe', pack.sku, pack.amount, pack.units]
  sqlite.prepare(`INSERT INTO starter_orders(id,account_id,buyer_id,request_key,provider,environment,sku,
    product_ref,kind,units,minor_amount,currency,status,created) VALUES(?,?,?,?,?,'test',?,?,'pack',?,?,'USD','paid',unixepoch())`)
    .run(id, owner, context.userId, sku, provider, sku, sku, units, amount)
  sqlite.prepare(`INSERT INTO starter_charges(id,order_id,provider,environment,payment_ref,cycle_ref,
    minor_amount,currency,units) VALUES(?,?,?,'test',?,'one',?,'USD',?)`).run(id,id,provider,id,amount,units)
  sqlite.prepare('INSERT INTO starter_credit_batches(id,account_id,units,starts) VALUES(?,?,?,unixepoch())')
    .run(id, owner, units)
}
grant(true)
const files = new Map()
const bucket = {
  async put(key, data) {
    const bytes = new Uint8Array(await new Response(data).arrayBuffer())
    const file = { size: bytes.length, etag: crypto.randomUUID(), bytes }
    files.set(key, file)
    return file
  },
  head: key => files.get(key),
  delete: async key => files.delete(key),
  get(key) {
    const file = files.get(key)
    return file && Object.assign(new Response(file.bytes), { size: file.size, etag: file.etag })
  },
}
const records = new Map()
const storage = {
  get: key => structuredClone(records.get(key)),
  put: (key, value) => records.set(key, structuredClone(value)),
  delete: key => records.delete(key),
  list: ({ prefix }) => structuredClone(new Map([...records].filter(([key]) => key.startsWith(prefix)))),
  transaction: fn => fn(storage),
  setAlarm() {},
}
let report, receipt, begin
const transferred = []
const box = {
  async fetch(url, init) {
    const part = new URL(url).pathname.slice(1)
    if (part === 'state') return Response.json({ boot: 'test', ...report })
    if (part === 'begin') begin = JSON.parse(init.body)
    if (part.startsWith('draft/')) transferred.push(JSON.parse(new TextDecoder().decode(init.body))['draft.json'])
    const bytes = part === 'receipt' ? JSON.stringify({ 'draft.json': receipt }) : part
    return new Response(bytes, { headers: { 'Content-Length': Buffer.byteLength(bytes).toString() } })
  },
}
const studio = new Studio()
studio.ctx = { storage }
const binding = {
  COMMERCE_DB: db, ARCHIVE: bucket, SIGNING: crypto.randomUUID(), STUDIO_KEY: 'test',
  BOX: { idFromName: key => key, get: () => box },
  STUDIO: { idFromName: key => key, get: key => {
    assert.equal(key, owner)
    return { fetch: (url, init) => studio.fetch(new Request(url, init)) }
  } },
}
studio.env = binding
env.STICKMAN_ANIMATION_SIGNING_KEY = binding.SIGNING
env.STICKMAN_ANIMATION_SERVICE = { fetch: req => worker.fetch(req, binding) }
const api = (path, body, id = crypto.randomUUID(), trial = true) =>
  stickmanHttp(new Request(origin + '/api/stickman/animation/' + path, {
    method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
    headers: {
      Origin: origin, Cookie: cookie, 'X-Account-Scope': owner + ':0',
      ...(body && { 'Content-Type': 'application/json', 'Idempotency-Key': id }),
      ...(path === 'draft' && trial && { 'X-Trial-Draft': '1' }),
    },
  }), env)
const view = async () => (await api('jobs')).json()
const task = id => sqlite.prepare('SELECT units,state FROM starter_tasks WHERE account_id=? AND task_key=?')
  .get(owner, 'stickman-animation-' + id)
const advance = id => studio.advance(storage.get('active:' + id), storage.get('ticket:' + id))
const idea = { idea: 'A trip', targetSeconds: 30, roleInstructions: '' }
async function draft(name, points, remaining, { trial = true, failure = false, revision } = {}) {
  const id = crypto.randomUUID()
  const input = revision
    ? { revision, estimateSeconds: revision === 'shorten' ? 55 : 15, targetSeconds: 30, script: name, background: '' }
    : { ...idea, idea: name }
  const submit = () => api('draft', input, id, trial && !revision)
  assert.equal((await submit()).status, 202)
  assert.equal((await submit()).status, 202)
  // Even a zero-unit reservation would count as a manual trial regeneration.
  if (revision) assert.equal(task(id), undefined)
  else assert.deepEqual({ ...task(id) }, { units: points, state: 'held' })
  if (trial && !revision && (points === 30 || remaining === 0)) {
    // A shorter idea would still fit in the unreserved balance.
    const extra = await api('draft', { ...idea, targetSeconds: 20 })
    assert.equal(extra.status, 409)
    assert.equal((await extra.json()).error, points ? 'trial_changed' : 'trial_regeneration_limit')
  }
  if (!revision && points === 0) {
    const op = storage.get('active:' + id)
    const ticket = storage.get('ticket:' + id)
    await assert.rejects(studio.complete({ ...op, owner: 'other' }, ticket, true), /missing reservation/)
    await assert.rejects(studio.complete({ ...op, route: 'commerce/30/film' }, ticket, true), /missing reservation/)
    assert.equal(task(id).state, 'held')
  }
  report = { phase: 'ready' }
  await advance(id)
  assert.equal(begin.route, revision ? 'commerce/0/draft' : 'commerce/30/draft')
  assert.equal(begin.token, id)
  receipt = { script: name, background: '', draftId: id, draftPoints: revision ? 0 : 30, targetSeconds: 30 }
  report = failure ? { phase: 'failed', failure: { reason: 'format' } } : { phase: 'written' }
  await advance(id)
  if (!revision) assert.equal(task(id).state, failure ? 'released' : 'spent')
  const response = await submit()
  assert.equal(response.status, failure ? 422 : 200)
  if (!failure) {
    const result = await response.json()
    assert.equal(result.draftId, id)
    assert.equal(result.draftPoints, points)
    if (!revision) {
      assert.equal(result.freeRegenerationsRemaining, remaining)
      const restored = await (await api(id + '/draft')).json()
      assert.equal(restored.draftPoints, points)
      assert.equal(restored.script, name)
    }
  }
  const jobs = await view()
  assert.equal(jobs.freeRegenerationsRemaining, remaining)
  if (revision) assert.equal(task(id), undefined)
  if (!revision && !failure) assert.equal(jobs.latestDraftId, id)
  return id
}

async function fitDraft(draftId, trial, remaining) {
  const { balance } = await view()
  const shortened = await draft('Shorter', 0, remaining, { trial, revision: 'shorten' })
  await draft('Expansion failed', 0, remaining, { trial, revision: 'expand', failure: true })
  const expanded = await draft('Complete ending', 0, remaining, { trial, revision: 'expand' })
  const jobs = await view()
  assert.equal(jobs.latestDraftId, draftId)
  assert.equal(jobs.balance, balance)
  return [shortened, expanded]
}

async function renderFittedDraft(draftId, trial) {
  const { balance, freeRegenerationsRemaining } = await view()
  const revisionIds = await fitDraft(draftId, trial, freeRegenerationsRemaining)
  const film = crypto.randomUUID()
  const input = { draftId, revisionIds, seconds: 30, script: 'Complete ending', background: '' }
  assert.equal((await api('film', input, film)).status, 202)
  assert.ok((await api('film', input, film)).ok)
  assert.deepEqual({ ...task(film) }, { units: 300, state: 'held' })
  report = { phase: 'ready' }
  await advance(film)
  assert.deepEqual(transferred.splice(0).map(d => [d.draftId, d.draftPoints]),
    [[draftId, 30], ...revisionIds.map(id => [id, 0])])
  assert.equal(Boolean(begin.watermark), trial)
  const asset = async name => ({ bytes: name.length, sha: await digest(name) })
  report = {
    phase: 'complete', movie: await asset('original'), watermarked: trial ? await asset('watermarked') : undefined,
    row: { id: film, finished: true, movie: true, duration: 30 },
  }
  await advance(film)
  assert.deepEqual({ ...task(film) }, { units: 300, state: 'spent' })
  const jobs = await view()
  assert.equal(jobs.balance, balance - 300)
  assert.equal(jobs.freeRegenerationsRemaining, freeRegenerationsRemaining)
  assert.equal((await api(draftId + '/draft')).ok, false)
}

assert.equal((await view()).freeRegenerationsRemaining, undefined)
await draft('First failure', 30, undefined, { failure: true })
assert.equal((await view()).balance, 330)
const first = await draft('First', 30, 2)
await fitDraft(first, true, 2)
const firstFree = await draft('New idea', 0, 1)
await draft('Failure', 0, 1, { failure: true })
assert.equal((await view()).latestDraftId, firstFree)
const lastFree = await draft('Another new idea', 0, 0)
for (const trial of [true, false]) {
  const rejected = await api('draft', idea, crypto.randomUUID(), trial)
  assert.equal(rejected.status, 409)
  assert.equal((await rejected.json()).error, 'trial_regeneration_limit')
}
assert.equal((await view()).balance, 300)
await renderFittedDraft(lastFree, true)
assert.equal((await view()).balance, 0)
assert.equal((await view()).jobs[0].watermarked, true)

grant(false)
assert.equal((await view()).freeRegenerationsRemaining, undefined)
const outdated = await api('draft', idea)
assert.equal(outdated.status, 409)
assert.equal((await outdated.json()).error, 'trial_changed')
const paid = await draft('Paid script', 30, undefined, { trial: false })
await renderFittedDraft(paid, false)
assert.equal((await view()).balance, pack.units - 330)
await draft('Paid again', 30, undefined, { trial: false })
assert.equal((await view()).balance, pack.units - 360)
console.log('Trial and paid drafts, free shorten/expand retries, regeneration quotas, restore and 30s rendering OK')
