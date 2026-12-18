import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const origin = 'http://127.0.0.1:5194'
const headers = { origin, 'content-type': 'application/json' }
async function request(path, options = {}) {
  const r = await fetch(origin + '/api/' + path, { headers, redirect: 'error', ...options })
  assert(r.ok, path + ' ' + r.status)
  return r
}
const json = async (path) => (await request(path)).json()
assert.equal((await json('commerce/status')).status, 'local')
const login = await request('commerce/local-sign-in', { method: 'POST', body: '{}' })
headers.cookie = login.headers.get('set-cookie').split(';')[0]
const user = await json('commerce/account')
headers['X-Account-Scope'] = user.accountId + ':' + user.scopeVersion
const balance = async () => (await json('stickman/balance')).seconds
const before = await balance()
const projects = await json('stickman/projects')
for (const topic of ['phone', 'bike']) {
  const base = '../verification/' + topic
  const script = (await readFile('../verification/scripts/' + topic + '.txt', 'utf8')).trim()
  const item = projects.find((j) => j.title === script.slice(0, 70) && j.state === 'ready')
  assert(item, 'Missing ' + topic)
  const route = 'stickman/jobs/' + item.id
  const job = await json(route)
  assert.equal(job.script, script)
  await mkdir(base, { recursive: true })
  for (const file of ['film.mp4', 'cover.jpg', 'report.json', 'timeline.json', 'captions.srt']) {
    const response = await request(route + '/' + file)
    await writeFile(base + '/' + file, new Uint8Array(await response.arrayBuffer()))
  }
  const report = JSON.parse(await readFile(base + '/report.json', 'utf8'))
  const plan = JSON.parse(await readFile(base + '/timeline.json', 'utf8'))
  assert.equal(
    report.sha256,
    createHash('sha256')
      .update(await readFile(base + '/film.mp4'))
      .digest('hex'),
  )
  assert.equal(report.frames, 900)
  assert.equal(plan.words.map((w) => w.w).join(' '), script)
  assert(plan.words.every((w, i) => w.a < w.b && w.b <= 30 && (!i || w.a > plan.words[i - 1].a)))
  assert.equal(plan.captions.map((c) => c.text).join(' '), script)
  assert.equal(report.shots, job.shots.length)
  console.log(
    topic,
    report.shots,
    report.captions,
    report.elapsedSeconds.qc,
    plan.shots.map((s) => s.scene).join(' '),
  )
}
assert.equal(await balance(), before)
console.log('Remaining seconds after re-download', before)
