// Local test account #2 only. Removes only the single project created for the deletion test.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
const origin = 'http://127.0.0.1:5194'
const headers = { origin, 'Content-Type': 'application/json' }
async function raw(path, body, key) {
  return fetch(origin + (path.startsWith('/') ? path : '/api/stickman/' + path), {
    method: body ? 'POST' : 'GET',
    headers: { ...headers, ...(key ? { 'Idempotency-Key': key } : {}) },
    redirect: 'error',
    body: body ? JSON.stringify(body) : undefined,
  })
}
async function load(...args) {
  const response = await raw(...args)
  const payload = await response.json()
  assert(response.ok, JSON.stringify(payload))
  return payload
}
assert.equal((await load('/api/commerce/status')).status, 'local')
const login = await raw('/api/commerce/local-sign-in', { profile: 'secondary' })
headers.cookie = login.headers.get('set-cookie').split(';')[0]
const user = await load('/api/commerce/account')
headers['X-Account-Scope'] = user.accountId + ':' + user.scopeVersion
const balance = async () => (await load('balance')).seconds
const initial = await balance()
assert(initial >= 90)
console.log('Initial', initial)
const text = (await readFile('../verification/scripts/phone.txt', 'utf8')).trim()
const idKey = crypto.randomUUID()
const a = await load('create', { text }, idKey)
assert(a.created)
const b = await load('create', { text }, idKey)
assert.equal(a.id, b.id)
assert(!b.created)
assert.equal((await raw('create', { text: text + ' Today.' }, idKey)).status, 409)
assert.equal(await balance(), initial - 30)
await load('cancel/' + a.id, {})
assert.equal((await load('jobs/' + a.id)).state, 'cancelled')
assert.equal(await balance(), initial)
console.log('Duplicate submit, conflict, cancel and refund OK')
async function wait(id) {
  let last = '',
    start = Date.now()
  while (Date.now() - start < 200000) {
    const row = await load('jobs/' + id)
    const stage = row.state === 'rendering' ? row.stage : row.state
    if (stage !== last) {
      console.log(stage, row.error ?? '')
      last = stage
    }
    if (['ready', 'failed', 'cancelled'].includes(stage)) return row
    await delay(800)
  }
  throw Error('test timeout')
}
const bad = await load('create', { text: 'Go '.repeat(63).trim() }, crypto.randomUUID())
const failure = await wait(bad.id)
assert.equal(failure.state, 'failed')
assert.equal(await balance(), initial)
console.log('Unfit script refunded')
const test = await load('create', { text }, crypto.randomUUID())
assert.equal(test.created, true)
const job = await wait(test.id)
assert.equal(job.state, 'ready')
assert.equal(await balance(), initial - 30)
assert(job.links['shots.jpg'])
for (const key of ['film.mp4', 'cover.jpg', 'captions.srt', 'shots.jpg']) {
  const response = await raw(job.links[key])
  assert.equal(response.status, 200)
  assert((await response.arrayBuffer()).byteLength > 100)
}
const path = job.links['film.mp4']
const expired = path.replace(/until=\d+/, 'until=1')
assert.equal((await raw(expired)).status, 404)
const signed = await raw(path)
assert.equal(signed.status, 200)
await signed.body.cancel()
const after = await balance()
assert.equal(after, initial - 30)
await load('delete/' + test.id, {})
assert.equal((await raw(path)).status, 404)
assert.equal((await raw('jobs/' + test.id)).status, 404)
assert.equal(await balance(), after)
console.log('PASS: all links, no download charges, expired link and deletion. Remaining', after)
