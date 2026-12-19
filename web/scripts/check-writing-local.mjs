// Isolated local Worker + D1 + R2 + queue. Refuse to submit if providers are enabled.
import assert from 'node:assert/strict'
import { setTimeout as pause } from 'node:timers/promises'
import { createHash } from 'node:crypto'
const origin = 'http://127.0.0.1:5249'
const headers = { origin, 'Content-Type': 'application/json' }
async function request(path, body, key) {
  const reply = await fetch(origin + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    redirect: 'error',
    headers: { ...headers, ...(key ? { 'Idempotency-Key': key } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!reply.ok) throw Error(path + ' ' + reply.status + ' ' + (await reply.json()).error)
  return reply
}
const get = async (path) => (await request(path)).json()
assert.equal((await get('commerce/status')).status, 'local')
headers.cookie = (await request('commerce/local-sign-in', {})).headers.get('set-cookie').split(';')[0]
const account = await get('commerce/account')
headers['X-Account-Scope'] = account.accountId + ':' + account.scopeVersion
const balance = await get('stickman/balance')
assert.equal(balance.localPlanner, true)
assert.equal(balance.images, false)
assert.equal(balance.propImages, false)
const key = crypto.randomUUID()
await assert.rejects(
  request('stickman/write', { mode: 'topic', source: 'A bird sings at dusk', language: 'auto' }, key),
  /writer_offline/,
)
const text =
  'Scene 1\nI sit down at the back of the bus and see a small green box under my seat. It feels light.\n\nI lift the lid and find a note in thick blue ink. The words tell me to look out of the window.\nScene 3: I look up just in time to see my sister on the street. She waves a red flag and smiles at me.'
const start = Date.now()
const create = async () =>
  (await request('stickman/create', { text, delivery: 'spoken', characterVersion: 1 }, key)).json()
const { id } = await create()
assert.equal((await create()).id, id)
const path = 'stickman/jobs/' + id
let job
do {
  await pause(2000)
  job = await get(path)
  if (Date.now() - start > 200000) throw Error('timeout ' + job.stage)
} while (['rendering', 'queued'].includes(job.state))
console.log(job.state, job.error, job.shots.length, (Date.now() - start) / 1000)
assert.equal(job.state, 'ready')
assert.equal(job.original, text)
assert.equal(job.writingId, null)
assert.equal(
  job.script,
  text
    .replace(/Scene [13]:?/g, '')
    .trim()
    .replace(/\s+/g, ' '),
)
const report = await get(path + '/report.json')
assert.equal(report.frames, 900)
assert.equal((await get(path + '/timeline.json')).sceneBreaks.length, 2)
const video = await (await request(path + '/film.mp4')).arrayBuffer()
assert.equal(createHash('sha256').update(new Uint8Array(video)).digest('hex'), report.sha256)
assert.equal((await get('stickman/balance')).seconds, balance.seconds - 30)
console.log(
  'PASS offline local Worker, D1, queue, renderer, R2, scene controls, checksum and single settlement',
)
