// Exercises the real local Worker, D1, R2, queue, Durable Object and Linux renderer.
import assert from 'node:assert/strict'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
const origin = 'http://127.0.0.1:5194'
const directory = process.argv[4] ?? '../verification/queue'
const req = (url, headers = {}, init = {}) =>
  fetch(origin + '/api/' + url, {
    redirect: 'error',
    headers: { origin, connection: 'close', ...headers },
    ...init,
  })
const post = (url, data) =>
  req(
    'commerce/' + url,
    { 'content-type': 'application/json' },
    { method: 'POST', body: JSON.stringify(data) },
  )
async function login(profile) {
  const response = await post('local-sign-in', { profile })
  assert.equal(response.status, 200)
  const cookie = response.headers.get('set-cookie').split(';')[0]
  const account = await (await req('commerce/account', { cookie })).json()
  assert(account.accountId)
  return { cookie, 'X-Account-Scope': account.accountId + ':' + account.scopeVersion }
}
const status = await (await req('commerce/status')).json()
assert.equal(status.status, 'local')
assert(!status.canPassword && !status.canEmail && !status.canGoogle)
for (const path of ['login', 'redeem', 'auth/password/login', 'auth/password/register', 'google']) {
  assert.equal((await post(path, {})).status, 404)
}
const first = await login('primary')
const other = await login('secondary')
assert.notEqual(first['X-Account-Scope'], other['X-Account-Scope'])
const voice = await readFile(process.argv[2])
assert(voice.length > (process.argv.includes('--short-voice') ? 1024 * 1024 : 17 * 1024 * 1024))
const input = await readFile(process.argv[3], 'utf8')
const form = new FormData()
form.append('input', input)
form.append('voice', new Blob([voice], { type: 'audio/wav' }), 'voice.wav')
const start = performance.now()
const result = await req('stickman/replay', first, { method: 'POST', body: form })
const body = await result.json()
assert.equal(result.status, 202, JSON.stringify(body))
const route = 'stickman/jobs/' + body.id
console.log('Accepted', voice.length, 'bytes', body.id)
assert.equal((await req(route)).status, 401)
assert.equal((await req(route, other)).status, 404)
assert.equal((await req(route, { ...other, 'X-Account-Scope': first['X-Account-Scope'] })).status, 409)
const list = await (await req('stickman/projects', other)).json()
assert(!list.some((j) => j.id === body.id))
assert((await (await req('stickman/projects', first)).json()).some((j) => j.id === body.id))
console.log('Project isolation OK')
let prev = ''
for (;;) {
  const job = await (await req(route, first)).json()
  if (job.state !== prev) {
    console.log(job.state, job.error, Math.round((performance.now() - start) / 1000) + 's')
    prev = job.state
  }
  assert(job.state && job.state !== 'failed' && performance.now() - start < 240000)
  if (job.state === 'ready') {
    assert(job.shots.length > 0)
    assert.equal(job.shots[0].begin_ms, 0)
    assert.equal(job.shots.at(-1).end_ms, 30000)
    for (const [idx, shot] of job.shots.entries()) {
      assert(shot.end_ms > shot.begin_ms)
      if (idx) assert.equal(shot.begin_ms, job.shots[idx - 1].end_ms)
    }
    assert.equal(job.script, JSON.parse(input).text)
    break
  }
  await sleep(1500)
}
await mkdir(directory, { recursive: true })
for (const name of ['report.json', 'film.mp4', 'timeline.json', 'captions.srt', 'cover.jpg']) {
  const path = route + '/' + name
  assert.equal((await req(path, other)).status, 404)
  assert.equal((await req(path)).status, 401)
  const file = await req(path, first)
  assert.equal(file.status, 200)
  const buf = Buffer.from(await file.arrayBuffer())
  assert.equal(buf.length, Number(file.headers.get('content-length')))
  await writeFile(directory + '/' + name, buf)
}
const stats = JSON.parse(await readFile(directory + '/report.json', 'utf8'))
assert.equal(
  stats.sha256,
  createHash('sha256')
    .update(await readFile(directory + '/film.mp4'))
    .digest('hex'),
)
assert.equal(stats.frames, 900)
const timeline = JSON.parse(await readFile(directory + '/timeline.json', 'utf8'))
assert.equal(stats.shots, timeline.shots.length)
assert.equal(timeline.shots.map((s) => s.text).join(' '), JSON.parse(input).text.trim().split(/\s+/).join(' '))
if (JSON.parse(input).storyboard?.beats) assert.equal(stats.planner, 'structured')
const proof = {
  inputBytes: voice.length,
  frames: stats.frames,
  shots: stats.shots,
  renderSeconds: stats.elapsedSeconds.qc,
  statuses: { signedOut: 401, foreignAccount: 404, forgedScope: 409, owner: 200 },
  outputsVerified: 5,
  sha256: stats.sha256,
}
await writeFile(directory + '/check.json', JSON.stringify(proof, null, 2))
console.log('PASS', proof)
