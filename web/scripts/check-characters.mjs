// Local, model APIs disabled. Uses only the secondary test wallet for new jobs.
import { strict as assert } from 'node:assert'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { createHash, randomUUID } from 'node:crypto'

const origin = 'http://127.0.0.1:5194'
const root = '../verification/performance'
async function request(path, headers = {}, body, key, status) {
  const r = await fetch(origin + '/api/' + path, {
    redirect: 'error',
    method: body ? 'POST' : 'GET',
    headers: {
      origin,
      'Content-Type': 'application/json',
      ...headers,
      ...(key ? { 'Idempotency-Key': key } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (status) assert.equal(r.status, status, path)
  else assert.ok(r.ok, path + ' ' + r.status)
  return r
}
assert.equal((await (await request('commerce/status')).json()).status, 'local')
async function login(profile) {
  const r = await request('commerce/local-sign-in', {}, { profile })
  const cookie = r.headers.get('set-cookie').split(';')[0]
  const user = await (await request('commerce/account', { cookie })).json()
  return { cookie, 'X-Account-Scope': user.accountId + ':' + user.scopeVersion }
}
const primary = await login('primary'),
  secondary = await login('secondary')
assert.notEqual(primary['X-Account-Scope'], secondary['X-Account-Scope'])
const call = async (path, body, key, status, account = secondary) =>
  (await request('stickman/' + path, account, body, key, status)).json()
const getFirst = () => call('characters', null, null, 200, primary)
const first = await getFirst()
const current = await call('characters')
const initial = (await call('balance')).seconds
console.log('Local secondary account', initial, 'seconds, current version', current.version)
if (process.argv.includes('--status')) process.exit(0)
assert(process.argv.includes('--offline-server'), 'Start a local server with model APIs disabled first.')
assert.equal((await call('balance')).localPlanner, true)
assert(initial >= 60)
const text = (await readFile(root + '/story.txt', 'utf8')).trim()
const spec = {
  lead: { hat: 'beanie', color: 'denim', glasses: true },
  guest: { hat: 'cap', color: 'honey', glasses: false },
  voice: 'am_michael',
  dialogue: true,
}
const save = async (version, spec) => call('characters', { version, spec })
await call('characters', { version: current.version, spec: { ...spec, voice: 'invalid' } }, null, 400)
await call(
  'characters',
  { version: current.version, spec: { ...spec, lead: { ...spec.lead, color: 'unknown' } } },
  null,
  400,
)
await call('create', { text, characterVersion: current.version + 19 }, randomUUID(), 400)
assert.equal((await call('balance')).seconds, initial)
async function start(name, cast, explicit = false) {
  const key = randomUUID(),
    start = Date.now()
  const payload = explicit ? { text, characterVersion: cast.version } : { text }
  const job = await call('create', payload, key, 202)
  assert.equal((await call('create', payload, key, 200)).id, job.id)
  await call('create', { text, characterVersion: 1 }, key, 409)
  assert.equal((await call('jobs/' + job.id)).characterVersion, cast.version)
  await call('jobs/' + job.id, null, null, 404, primary)
  return { name, id: job.id, cast, start }
}
async function verify({ name, id, cast, start }) {
  const path = 'jobs/' + id
  let job
  do {
    assert(Date.now() - start < 300000, 'timeout')
    job = await call(path)
    if (job.state === 'ready') break
    assert(['rendering', 'queued'].includes(job.state), String(job.error))
    await sleep(900)
  } while (job.state !== 'ready')
  const seconds = (Date.now() - start) / 1000
  const dir = root + '/' + name
  await mkdir(dir, { recursive: true })
  for (const file of ['report.json', 'film.mp4', 'timeline.json', 'captions.srt', 'cover.jpg', 'shots.jpg']) {
    const asset = await request('stickman/' + path + '/' + file, secondary)
    await writeFile(dir + '/' + file, Buffer.from(await asset.arrayBuffer()))
  }
  const r = JSON.parse(await readFile(dir + '/report.json'))
  assert.equal(job.characterVersion, cast.version)
  assert.deepEqual(r.cast, cast)
  assert.deepEqual(r.warnings, [])
  assert.equal(r.frames, 900)
  assert.equal(r.planner, 'local-minilm')
  assert.equal(
    r.sha256,
    createHash('sha256')
      .update(await readFile(dir + '/film.mp4'))
      .digest('hex'),
  )
  assert.equal(r.motion.guestFrames > 0, cast.spec.dialogue)
  const evidence = {
    name,
    seconds,
    version: job.characterVersion,
    voice: cast.spec.voice,
    sha256: r.sha256,
    shots: r.shots,
    guestFrames: r.motion.guestFrames,
    warnings: r.warnings,
  }
  console.log(evidence)
  return evidence
}
const updated = await save(current.version, spec)
let next
try {
  assert.equal(updated.version, current.version + 1)
  assert.deepEqual(await call('characters'), updated)
  await call('characters', current, null, 409)
  assert.deepEqual(await getFirst(), first)
  const older = await start('duo', updated, true)
  next = await save(updated.version, current.spec)
  const pending = await call('jobs/' + older.id)
  assert(['queued', 'rendering'].includes(pending.state))
  const one = await verify(older)
  const newer = await start('solo', next)
  const two = await verify(newer)
  const pinned = await call('jobs/' + older.id + '/report.json')
  assert.equal(pinned.sha256, one.sha256)
  assert.deepEqual(pinned.cast, updated)
  assert.deepEqual(await getFirst(), first)
  assert.equal((await call('balance')).seconds, initial - 60)
  const result = {
    changedDuring: pending.state,
    primaryUnchanged: true,
    secondaryRestored: true,
    earlier: one,
    later: two,
  }
  await writeFile(root + '/characters.json', JSON.stringify(result, null, 2))
  console.log(
    'PASS immutable snapshots, tenant isolation, duplicate submits, stale version, default inheritance and two local jobs',
  )
} finally {
  if (!next && (await call('characters')).version === updated.version)
    await save(updated.version, current.spec)
}
