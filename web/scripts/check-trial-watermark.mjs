// Offline test through the website, signed service binding, Studio and archive.
// Only the container and Cloudflare storage are stand-ins. No API calls or charges.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fixture, origin, seedIdentity } from '../commerce/tests/fixture.ts'
import { digest } from '../src/commerce/db.ts'
import { animationArchive } from '../src/stickman/animationArchive.ts'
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
    let bytes = 0
    super({
      transform(chunk, controller) { bytes += chunk.byteLength; controller.enqueue(chunk) },
      flush() { assert.equal(bytes, expected) },
    })
  }
}

const { sqlite, db, env } = fixture()
const { context, cookie } = await seedIdentity(sqlite, 'trial')
const owner = context.accountId
function order(user, provider, environment = 'test', status = 'paid') {
  const id = crypto.randomUUID()
  const welcome = provider === 'admin'
  const [sku, units, amount] = welcome ? ['signup-welcome', 330, 0] : [pack.sku, pack.units, pack.amount]
  sqlite.prepare(`INSERT INTO starter_orders(id,account_id,buyer_id,request_key,provider,environment,sku,
    product_ref,kind,units,minor_amount,currency,status,created) VALUES(?,?,?,?,?,?,?,?,'pack',?,?,'USD',?,unixepoch())`)
    .run(id, user.accountId, user.userId, welcome ? sku : id, provider, environment, sku, sku, units, amount, status)
  if (status === 'paid' && environment === 'test') {
    sqlite.prepare(`INSERT INTO starter_charges(id,order_id,provider,environment,payment_ref,cycle_ref,
      minor_amount,currency,units) VALUES(?,?,?,?,?,'one',?,'USD',?)`).run(id,id,provider,environment,id,amount,units)
    sqlite.prepare('INSERT INTO starter_credit_batches(id,account_id,units,starts) VALUES(?,?,?,unixepoch())')
      .run(id,user.accountId,units)
  }
  return id
}
order(context, 'admin')
order(context, 'stripe', 'test', 'open')
order(context, 'stripe', 'live')
order((await seedIdentity(sqlite, 'other')).context, 'stripe')

const files = new Map()
const bucket = {
  async put(key, data) {
    const bytes = new Uint8Array(await new Response(data).arrayBuffer())
    const file = { bytes, size: bytes.length, etag: crypto.randomUUID() }
    files.set(key, file)
    return file
  },
  head: key => files.get(key),
  delete: async key => files.delete(key),
  get(key, { range } = {}) {
    const file = files.get(key)
    if (!file) return null
    const data = range ? file.bytes.slice(range.offset, range.offset + range.length) : file.bytes
    return Object.assign(new Response(data), { size: file.size, etag: file.etag })
  },
}
const records = new Map()
const storage = {
  get: key => structuredClone(records.get(key)),
  put: (key, value) => records.set(key, structuredClone(value)),
  delete: key => records.delete(key),
  list: ({prefix}) => structuredClone(new Map([...records].filter(([k]) => k.startsWith(prefix)))),
  transaction: fn => fn(storage),
  setAlarm() {},
}
const parts = {
  original: 'original movie', watermarked: 'marked', previous: 'previous take',
  checked: 'checked take', checkpoint: 'saved',
}
const artifact = async part => ({ sha: await digest(parts[part]), bytes: parts[part].length })
let begin, report
const box = {
  async fetch(url, init) {
    const part = new URL(url).pathname.slice(1)
    if (part === 'state') return Response.json({ boot: 'offline', ...report })
    if (part === 'begin') begin = JSON.parse(init.body)
    if (part in parts) return new Response(parts[part], { headers: { 'Content-Length': String(parts[part].length) } })
    return new Response()
  },
}
const studio = new Studio()
studio.ctx = { storage }
const binding = {
  COMMERCE_DB: db, ARCHIVE: bucket, SIGNING: crypto.randomUUID(), STUDIO_KEY: 'offline',
  BOX: { idFromName: key => key, get: () => box },
  STUDIO: { idFromName: key => key, get: key => {
    assert.equal(key, owner)
    return { fetch: (url, init) => studio.fetch(new Request(url, init)) }
  } },
}
studio.env = binding
env.STICKMAN_ANIMATION_SIGNING_KEY = binding.SIGNING
env.STICKMAN_ANIMATION_SERVICE = { fetch: req => worker.fetch(req, binding) }
const api = (path, { method = 'GET', headers, body } = {}) =>
  stickmanHttp(new Request(origin + '/api/stickman/animation/' + path, {
    method, body, headers: { Cookie: cookie, 'X-Account-Scope': owner + ':0', Origin: origin, ...headers },
  }), env)
const view = async () => (await api('jobs')).json()
const row = async id => (await view()).jobs.find(job => job.id === id)
async function render({ trial, derivative = 'watermarked', resume = false }) {
  const job = crypto.randomUUID()
  let token = job
  const advance = () => studio.advance(storage.get('active:' + token), storage.get('ticket:' + token))
  async function start(path, input) {
    const submit = () => api(path, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': token },
      body: JSON.stringify({ ...input, watermark: !trial, paid: trial }),
    })
    assert.equal((await submit()).status, 202)
    assert.deepEqual(await (await submit()).json(), { id: job })
    report = { phase: 'ready' }
    await advance()
    assert.equal(begin.job, job)
    assert.equal(begin.token, token)
    assert.equal(Boolean(begin.watermark), trial)
  }
  await start('film', { script: 'Test', background: '', seconds: 30 })
  if (resume) {
    report = {
      phase: 'complete', checkpoint: await artifact('checkpoint'),
      row: { id: job, movie: false, finished: true, recoverable: true, attempt: 1, quote: 300 },
    }
    await advance()
    assert.equal(records.get('ticket:' + token).result, 'released')
    token = crypto.randomUUID()
    await start('resume', { id: job, attempt: 1, quote: 300 })
  }
  report = {
    phase: 'complete', movie: await artifact('original'), checked: await artifact('checked'),
    previous: await artifact('previous'),
    row: { id: job, movie: true, finished: true, checked: true, previous: true, duration: 30 },
  }
  if (trial && derivative) report.watermarked = await artifact(derivative)
  await advance()
  const delivered = !trial || derivative === 'watermarked'
  assert.equal((await row(job)).movie, delivered)
  assert.equal(records.get('ticket:' + token).result, delivered ? 'spent' : 'released')
  return job
}

// A missing derivative or one identical to the original releases the reservation.
for (const invalid of [null, 'original']) {
  const failed = await render({ trial: true, derivative: invalid })
  assert.equal((await api(failed + '/original')).status, 404)
  assert.equal((await view()).balance, 330)
}
const job = await render({ trial: true, resume: true })
const play = (part = 'original', options) => api(job + '/' + part, options)
const download = () => play('original?download=1')
assert.equal((await view()).balance, 30)
assert.equal((await row(job)).watermarked, true)
assert.equal((await row(job)).previous, false)
assert.equal((await row(job)).checked, false)
const preview = await play('original?clean=1')
assert.equal(preview.headers.get('X-Video-Watermarked'), '1')
assert.match(preview.headers.get('Cache-Control'), /no-store/)
assert.equal(await preview.text(), parts.watermarked)
assert.equal(await (await download()).text(), parts.watermarked)
assert.equal((await play('original', { method: 'HEAD' })).headers.get('content-length'), '6')
const range = await play('original', { headers: { Range: 'bytes=1-3' } })
assert.equal(range.status, 206)
assert.equal(range.headers.get('content-range'), 'bytes 1-3/6')
assert.equal(await range.text(), 'ark')
assert.equal((await play('original', { headers: { Range: 'bytes=7-' } })).status, 416)
for (const part of ['checked', 'previous', 'watermarked']) assert.equal((await play(part)).status, 404)
const forged = await play('original?paid=true&watermark=0', { headers: { 'X-Owner': 'other', 'X-Download': '1' } })
assert.equal(await forged.text(), parts.watermarked)
async function missingMovie(key, request) {
  const pointer = [...files.keys()].find(name => name.endsWith('/' + key + '/state.json'))
  const file = files.get(pointer)
  assert.ok(file)
  files.delete(pointer)
  assert.equal((await request()).status, 404)
  files.set(pointer, file)
}
await missingMovie(job + '-watermarked', play)

// Legacy works have neither a watermark flag nor a second archive.
const old = crypto.randomUUID()
records.set('job:' + old, { id: old, finished: true, movie: true })
await (await animationArchive(bucket, owner, old)).commit(null, {
  job: old, phase: 'delivered', attempt: 0, ...await artifact('original'),
}, new Response(parts.original).body)
assert.equal((await row(old)).watermarked, undefined)
assert.equal(await (await api(old + '/original')).text(), parts.original)

// The same request URL switches to the clean file only after a confirmed purchase.
const purchase = order(context, 'stripe')
const receipt = 'download:' + purchase + ':' + job
assert.equal((await row(job)).watermarked, false)
assert.equal((await row(job)).previous, true)
assert.equal((await row(job)).checked, true)
const stale = await play('original', { headers: { Range: 'bytes=1-3', 'If-Range': range.headers.get('ETag') } })
assert.equal(stale.status, 200)
assert.equal(await stale.text(), parts.original)
assert.equal((await play('original', { headers: { 'X-Download': '1' } })).headers.has('X-Video-Watermarked'), false)
for (const part of ['original','checked','previous']) assert.equal(await (await play(part)).text(), parts[part])
await play('original?download=1', { method: 'HEAD' })
await play('original?download=1', { headers: { Range: 'bytes=90-' } })
await missingMovie(job, download)
assert.equal(storage.list({prefix:'download:'}).size, 0)
assert.equal(await (await download()).text(), parts.original)
assert.ok(records.has(receipt))
const first = records.get(receipt)
await download()
assert.deepEqual(records.get(receipt), first)
assert.equal((await view()).balance, 30 + pack.units)
const paid = await render({ trial: false })
assert.equal((await row(paid)).watermarked, undefined)
assert.equal(await (await api(paid + '/original')).text(), parts.original)
sqlite.prepare("UPDATE starter_orders SET status='refunded' WHERE id=?").run(purchase)
assert.equal((await row(job)).watermarked, true)
assert.equal(await (await download()).text(), parts.watermarked)
assert.equal(await (await api(old + '/original')).text(), parts.original)
console.log('Trial watermark admission, delivery, playback, downloads, legacy works, payment and refund OK')
