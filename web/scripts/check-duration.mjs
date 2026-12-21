import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fixture, seedIdentity, origin } from '../commerce/tests/fixture.ts'
import { buildLocalGrantSimulation } from '../commerce/local.mjs'
import { create } from '../src/stickman/create.ts'
import { requestedSeconds, validDuration, frameBudget } from '../src/stickman/duration.ts'
import { guided, recordFast, guideRoot } from '../src/stickman/guided.ts'
import { endpoint, model as imageModel, size } from '../src/stickman/images.ts'

const custom = []
const f = fixture()
for (const name of [
  '0009_stickman',
  '0010_local_generation',
  '0011_stages',
  '0012_backdrops',
  '0013_scene_library',
  '0014_delivery',
  '0015_writing',
  '0016_speech_plan',
  '0017_studio',
  '0018_guided',
  '0019_character_library',
  '0020_fast_duration',
]) {
  f.sqlite.exec(await readFile('commerce/migrations/' + name + '.sql', 'utf8'))
}
const { context: scope } = await seedIdentity(f.sqlite, 'fast')
for (const s of buildLocalGrantSimulation({ units: 900, loginHash: 'hash-fast' }).statements)
  f.sqlite.prepare(s.sql).run(...s.params)
const request = (data, key = crypto.randomUUID()) =>
  new Request(origin, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify(data),
  })
const env = {
  STICKMAN_LLM_ENABLED: 'true',
  STICKMAN_LLM_MODEL: 'deepseek-flash',
  STICKMAN_LLM_BASE_URL: 'https://api.deepseek.com',
  STICKMAN_LLM_API_KEY: 'mock',
}

const loopback = globalThis.fetch
let recordings = 0
const stub = {
  async fetch(req) {
    const path = new URL(req.url).pathname
    if (path.endsWith('/speech')) recordings++
    const res = await loopback('http://127.0.0.1:53147' + path, {
      redirect: 'error',
      method: req.method,
      body: req.method === 'PUT' ? await req.arrayBuffer() : undefined,
    })
    if (!res.ok) console.error('Local renderer:', path, res.status)
    return res
  },
}
const testEnv = {
  ...env,
  ASSETS: { fetch: async (req) => new Response(await readFile('public' + new URL(req.url).pathname)) },
  STICKMAN_QUEUE: { send: async () => {} },
  STICKMAN_IMAGE_ENABLED: 'true',
  STICKMAN_IMAGE_API_KEY: 'mock',
  STICKMAN_IMAGE_MODEL: imageModel,
  STICKMAN_IMAGE_BASE_URL: endpoint,
  STICKMAN_IMAGE_SIZE: size,
  STICKMAN_VIDEO_ENABLED: 'true',
  STICKMAN_VIDEO_API_KEY: 'mock',
  STICKMAN_RENDERER: { get: () => stub, idFromName: (x) => x },
}
const cache = new Map()
const ctx = {
  db: f.db,
  scope,
  env: testEnv,
  custom,
  bucket: {
    put: async (k, v) => cache.set(k, v),
    get: async (k) =>
      cache.has(k) ? Object.assign(new Response(cache.get(k)), { size: cache.get(k).length }) : null,
    head: async (k) => cache.has(k),
  },
}

for (const [topic, n] of [
  ['做一个45秒的短片', 45],
  ['片长一分三十秒', 90],
  ['一分钟动画', 60],
  ['做一条一分钟半的动画', 90],
  ['做一个45秒的旅行介绍', 45],
  ['红灯持续了 30 秒，行人等候', undefined],
  ['a 75-second video', 75],
  ['车站里等了30秒，然后出发', undefined],
  ['花开', undefined],
])
  assert.equal(requestedSeconds(topic), n)
for (const n of [9, 181, 15.5, '30']) assert(!validDuration(n))

const people = { lead: 'xiaomei', guest: 'laowang' }
globalThis.fetch = async (url, init) => {
  assert.equal(url, 'https://api.deepseek.com/chat/completions')
  const windows = JSON.parse(JSON.parse(init.body).messages[1].content).windows
  const shots = windows.map(({ windowId }) => ({
    windowId,
    cast: [],
    frame: '大门边的信箱',
    motion: '轻轻摇动',
  }))
  return Response.json({ choices: [{ message: { content: JSON.stringify({ world: '院子', shots }) } }] })
}
const data = {
  characterVersion: 1,
  casting: {},
  delivery: 'auto',
  duration: 30,
  autoDuration: true,
  engine: 'fast',
}
const measured = async (text, duration) => {
  const payload = { ...data, text, people, ...(duration ? { duration, autoDuration: false } : {}) }
  const board = await (await guided(ctx, 'plan', request(payload))).json()
  const root = guideRoot(scope.accountId, board.id)
  const saved = JSON.parse(cache.get(root + 'input.json'))
  const n = board.duration
  assert(validDuration(n))
  assert.equal(saved.speechPlan.duration, n)
  assert.equal(board.source.duration, n)
  if (duration) assert.equal(n, duration)
  assert.equal(board.shots.at(-1).end, n)
  assert.equal(board.shots.at(-1).j, saved.words.length)
  assert(board.shots.length <= frameBudget(n))
  assert(
    board.shots.every((shot, i) => shot.at === (i ? board.shots[i - 1].end : 0) && shot.end - shot.at <= 15),
  )
  const wav = Buffer.from(cache.get(root + 'voice.wav'))
  assert.equal(wav.readUInt32LE(wav.indexOf('data') + 4), n * 96000)
  assert(saved.words.at(-1).b <= n)
  console.log(duration ? 'manual' : 'auto', n, 'seconds,', board.shots.length, 'shots')
  return board
}
const text = [
  '旁白：院子里有个旧信箱，每天都能收到一片不同的树叶。',
  '动作：小猫探头看向窗外，轻轻推开窗户。',
  '旁白：一阵风吹过，树叶打着旋落下来。原来那棵大树一直在给它写信。',
].join('\n')
const board = await measured(text)
assert.notEqual(board.duration, 30)
if (process.argv.includes('--render')) {
  const dir = await mkdtemp(join(tmpdir(), 'timing-'))
  const root = guideRoot(scope.accountId, board.id)
  const base = 'http://renderer/v1/' + crypto.randomUUID().replaceAll('-', '') + '/'
  async function call(name, method, body) {
    const response = await stub.fetch(new Request(base + name, { method, body }))
    assert(response.ok, name + ' failed')
    return response
  }
  try {
    for (const file of ['input.json', 'voice.wav']) await call(file, 'PUT', cache.get(root + file))
    const clip = join(dir, 'clip.mp4')
    execFileSync('ffmpeg', [
      '-nostdin',
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=gray:size=180x320:rate=30',
      '-t',
      '15',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      clip,
    ])
    for (const i of board.shots.keys()) await call('clip-' + i + '.mp4', 'PUT', await readFile(clip))
    await call(
      'fast.json',
      'PUT',
      JSON.stringify({
        shots: board.shots,
        duration: board.duration,
        world: board.world,
        info: board.info,
        mood: board.mood,
        video: {},
      }),
    )
    const report = await (await call('render', 'POST')).json()
    assert.equal(report.seconds, board.duration)
    assert.equal(report.frames, board.duration * 30)
    console.log('PASS local composition', report.frames, 'frames', report.captions, 'captions')
  } finally {
    await call('job', 'DELETE')
    await rm(dir, { recursive: true, force: true })
  }
}
assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS total FROM starter_tasks').get().total, 0)
const choices = []
for (const [index, shot] of board.shots.entries()) {
  const id = crypto.randomUUID()
  const root = guideRoot(scope.accountId, id)
  f.sqlite
    .prepare("insert into sm_guided(account_id,actor,id,kind,hash,status) values(?,?,?,?,?,'ready')")
    .run(scope.accountId, scope.userId, id, 'frame-' + board.id, 'test')
  cache.set(root + 'data.json', JSON.stringify({ index, frame: shot.frame, cast: [] }))
  cache.set(root + 'frame', new Uint8Array([1]))
  choices.push({ id, motion: shot.motion })
}
const key = crypto.randomUUID()
const confirm = async () =>
  (await (await guided(ctx, 'confirm', request({ id: board.id, choices }, key))).json()).id
const job = await confirm()
assert.equal(await confirm(), job)
const units = (id) => f.sqlite.prepare('SELECT units FROM starter_tasks WHERE id=?').get(id).units
assert.equal(units(job), board.duration)
const onceKey = crypto.randomUUID()
const instant = () =>
  create(f.db, scope, request({ ...data, text }, onceKey), true, undefined, [], undefined, (...args) =>
    recordFast(ctx, ...args),
  )
const one = await instant()
assert.equal((await instant()).id, one.id)
assert.equal(units(one.id), board.duration)
assert.equal(recordings, 2)
assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS total FROM starter_tasks').get().total, 2)
console.log('PASS exact reservations, idempotent confirm & one-click')
assert.equal((await measured('动作：门铃响起。')).duration, 10)
await measured('动作：小猫扑向纸袋，纸袋翻滚了几圈，停在门边。', 17)
await measured('动作：树叶在半空中打着旋，轻轻落到门口的木板上。\n'.repeat(11).trim(), 180)
