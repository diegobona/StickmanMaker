// Local-only integration. A local renderer must be listening on loopback.
// No credentials, uploads, paid API calls or prior film fixtures are used.
import assert from 'node:assert/strict'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { fixture, seedIdentity, origin } from '../commerce/tests/fixture.ts'
import { buildLocalGrantSimulation } from '../commerce/local.mjs'
import { create } from '../src/stickman/create.ts'
import { processStickman } from '../src/stickman/service.ts'
import { fastFilm, splitTake } from '../src/stickman/fast.ts'
import { availableCredits } from '../src/commerce/tasks.ts'
import { endpoint, model, size } from '../src/stickman/images.ts'

const f = fixture()
for (const file of [
  '0009_stickman',
  '0010_local_generation',
  '0011_stages',
  '0012_backdrops',
  '0013_scene_library',
  '0014_delivery',
  '0015_writing',
  '0016_speech_plan',
]) {
  f.sqlite.exec(await readFile('commerce/migrations/' + file + '.sql', 'utf8'))
}
const { context } = await seedIdentity(f.sqlite, 'fast')
for (const s of buildLocalGrantSimulation({ units: 900, loginHash: 'hash-fast' }).statements)
  f.sqlite.prepare(s.sql).run(...s.params)
const named = process.argv.includes('--identities')
const text = named ? [
  '旁白：傍晚，学校的广播突然响了起来，走廊里只剩下最后一个学生。',
  '@老师（画外音）：请把今天借走的东西送回来。',
  '动作：@小明打开书包，@小雨递来一把伞。',
  '@小明（心声）：原来是我拿错了。',
  '@小明：老师，我把伞放在门口了。',
  '@老师：别急，外面还在下雨，你先带回家吧。',
].join('\n') :
  '旁白：清晨，小巷里一家修钟店刚刚开门，一位客人抱着一只旧闹钟走了进来。\n主角：这只钟，总是慢五分钟，您能修好吗？\n动作：师傅轻轻拧动发条。\n配角：它走得很准，每天只是你按了两次贪睡按钮。\n旁白：客人愣了几秒，红着脸抱起闹钟，决定明天早点起床。'
const req = (key, engine = 'fast') =>
  new Request(origin + '/api/stickman/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify({ text, engine, casting: {}, delivery: 'mixed' }),
  })
const key = crypto.randomUUID()
await assert.rejects(create(f.db, context, req(key)), { code: 'video_disabled' })
const first = await create(f.db, context, req(key), true)
assert.equal(first.id, (await create(f.db, context, req(key), true)).id)
await assert.rejects(create(f.db, context, req(key, 'canvas'), true), { code: 'idempotency_conflict' })
const real = globalThis.fetch,
  cache = new Map()
let take
const stub = {
  async fetch(req) {
    const path = new URL(req.url).pathname
    const r = await real('http://127.0.0.1:' + Number(process.env.LOCAL_RENDER_PORT || 53149) + path, {
      method: req.method,
      headers: req.headers,
      body: req.method === 'PUT' ? await req.arrayBuffer() : undefined,
    })
    if (!r.ok) console.log('renderer status', path.split('/').at(-1), r.status)
    if (req.method === 'GET' && path.endsWith('input.json')) take = await r.clone().json()
    return r
  },
}
const env = {
  ...f.env,
  ASSETS: { fetch: async request => new Response(await readFile('public'+new URL(request.url).pathname)) },
  STICKMAN_VOICE: 'af_heart',
  STICKMAN_LLM_ENABLED: 'true',
  STICKMAN_LLM_API_KEY: 'fixture',
  STICKMAN_LLM_MODEL: 'deepseek-flash',
  STICKMAN_LLM_BASE_URL: 'https://api.deepseek.com',
  STICKMAN_IMAGE_ENABLED: 'true',
  STICKMAN_IMAGE_API_KEY: 'fixture',
  STICKMAN_IMAGE_MODEL: model,
  STICKMAN_IMAGE_BASE_URL: endpoint,
  STICKMAN_IMAGE_SIZE: size,
  STICKMAN_VIDEO_ENABLED: 'true',
  STICKMAN_VIDEO_API_KEY: 'fixture',
  STICKMAN_QUEUE: { send: async () => {} },
  STICKMAN_RENDERER: { get: () => stub, idFromName: (x) => x },
  STICKMAN_BUCKET: {
    put: async (k, v) => cache.set(k, new Uint8Array(await new Response(v).arrayBuffer())),
    async get(k) {
      const b = cache.get(k)
      return b ? new Response(b) : null
    },
    async delete(keys) {
      for (const k of keys) cache.delete(k)
    },
    async head(k) {
      return { size: cache.get(k)?.length }
    },
  },
}
const target = process.argv[2] || '../verification/fast-local'
await mkdir(target, { recursive: true })
execFileSync('ffmpeg', [
  '-v',
  'error',
  '-y',
  '-f',
  'lavfi',
  '-i',
  'testsrc2=size=384x672:rate=24',
  '-t',
  '7.16',
  '-c:v',
  'libx264',
  '-preset',
  'ultrafast',
  target + '/mock.mp4',
])
const jpeg = execFileSync('ffmpeg', [
  '-v',
  'error',
  '-f',
  'lavfi',
  '-i',
  'color=orange:size=942x1672',
  '-frames:v',
  '1',
  '-c:v',
  'png',
  '-f',
  'image2pipe',
  '-',
])
const clip = await readFile(target + '/mock.mp4')
const bills = new Map(),
  seen = new Set()
let images = 0,
  quotes = 0,
  writes = 0,
  mode = 'normal'
globalThis.fetch = async (url, init) => {
  const b = init.body instanceof FormData ? init.body : init.body && JSON.parse(init.body)
  if (url === 'https://api.deepseek.com/chat/completions') {
    const { windows } = JSON.parse(b.messages[1].content)
    assert.equal(windows.length, 6)
    assert.equal(windows.flatMap((x) => x.beats.map((v) => v.text)).join(''), take.text)
    if (named) {
      const beats = windows.flatMap(w => w.beats)
      assert.equal(beats.find(b => b.role === 'off').speakerId, 'teacher')
      assert.equal(beats.find(b => b.role.endsWith('Thought') || b.role === 'thought').speakerId, 'xiaoming')
      assert(beats.some(b => b.role === 'silent' && b.references.includes('xiaoyu') && !b.speakerId))
    }
    writes++
    return Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              world: 'One continuous interior',
              shots: windows.map(({windowId}, n) => ({ windowId, cast: named ? ['xiaoyu'] : ['lead'], frame: 'Shot ' + n, motion: 'Move slowly.' })),
            }),
          },
        },
      ],
    })
  }
  if (url === endpoint + (named ? '/images/edits' : '/images/generations')) {
    if (named) {
      assert.equal(b.getAll('image').length,1)
      assert.deepEqual(Buffer.from(await b.get('image').arrayBuffer()), await readFile('public/characters/v1/xiaoyu.png'))
    }
    images++
    return Response.json({ data: [{ b64_json: jpeg.toString('base64') }] })
  }
  const base = 'https://api.vgenv.com/v4/videos'
  if (url === base || url === base + '/quote') {
    assert.equal(b.tier, 'fast')
    assert.equal(b.frame_images[0].frame_type, 'first_frame')
    const price = { currency: 'CNY', amount_micros: b.duration * 20000 + (mode === 'price' ? 1 : 0) }
    if (url !== base) {
      quotes++
      return Response.json({ price })
    }
    assert(!seen.has(init.headers['Idempotency-Key']))
    seen.add(init.headers['Idempotency-Key'])
    const id = String(b.seed)
    bills.set(id, price)
    return Response.json({ price, id, status: 'preparing' })
  }
  if (url.startsWith(base + '/')) {
    const id = url.split('/').at(-1)
    return Response.json({
      id,
      price: bills.get(id),
      status: 'succeeded',
      output: { url: 'https://vgenv-prod-gpu-shanghai.oss-cn-shanghai.aliyuncs.com/mock' },
    })
  }
  assert.equal(url, 'https://vgenv-prod-gpu-shanghai.oss-cn-shanghai.aliyuncs.com/mock')
  assert(!init.headers)
  return new Response(clip)
}
const consume = (id) =>
  processStickman(
    {
      messages: [
        {
          body: { id, version: 1 },
          ack() {},
          retry() {
            throw Error('retry')
          },
        },
      ],
    },
    env,
  )
const state = (id) => f.sqlite.prepare('SELECT state,error FROM sm_jobs WHERE id=?').get(id)
await consume(first.id)
console.log(state(first.id))
assert.equal(state(first.id).state, 'ready')
await consume(first.id)
assert.deepEqual([writes, images, quotes, bills.size, seen.size], [1, 6, 6, 6, 6])
assert.equal((await availableCredits(f.db, context)).units, 870)
for (const [k, v] of cache) await writeFile(target + '/' + k.split('/').at(-1), v)
const report = JSON.parse(await readFile(target + '/report.json', 'utf8'))
assert.equal(report.frames, 900)
assert.equal(report.video.cny, 0.6)
const srt = await readFile(target + '/captions.srt', 'utf8')
if (named) {
  const {turns} = take.deliveryTrack
  for (const id of ['teacher','xiaoming']) {
    const lines = turns.filter(t => t.speakerId === id)
    assert(lines.length >= 2)
    assert.equal(new Set(lines.map(l => l.voice)).size, 1)
  }
  assert.equal(new Set(turns.filter(t => t.speakerId).map(t => t.voice)).size, 2)
  assert(!srt.includes('@') && !srt.includes('书包'))
  const timeline = JSON.parse(await readFile(target + '/timeline.json','utf8'))
  assert(timeline.shots.some(s => s.speakerIds.includes('teacher') && !s.cast.includes('teacher')))
  assert(timeline.shots.every(s => s.cast[0] === 'xiaoyu'))
} else assert(!srt.includes('发条'))
assert.equal(
  srt
    .split('\n')
    .filter((l) => /[\u4e00-\u9fff]/.test(l))
    .join(''),
  take.text.replace(named ? '小明打开书包，小雨递来一把伞。' : '师傅轻轻拧动发条。', ''),
)
assert.equal(splitTake(take).at(-1).end, 30)
mode = 'price'
const failure = await create(f.db, context, req(crypto.randomUUID()), true)
await consume(failure.id)
assert.equal(state(failure.id).error, 'video_price')
assert.equal(seen.size, 6)
assert.equal((await availableCredits(f.db, context)).units, 870)
let count = 0
await assert.rejects(
  fastFilm({
    env,
    id: 'abort',
    call: async () => Response.json(take),
    checkpoint: async (stage) => {
      if (stage === 'keyframes' && ++count === 1) throw Error('inactive')
      if (count) throw Error('inactive')
    },
  }),
  /inactive/,
)
assert.equal(images, 12)
console.log(
  'OK: mock Fast + local speech and mux, idempotency, price stop, refund, cancellation',
  report.delivery.mode,
)
