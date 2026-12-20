// Local-only integration. A local renderer must be listening on loopback.
// No credentials, uploads, paid API calls or prior film fixtures are used.
import assert from 'node:assert/strict'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { fixture, seedIdentity, origin } from '../commerce/tests/fixture.ts'
import { buildLocalGrantSimulation } from '../commerce/local.mjs'
import { storySample, explainerSample } from './story-samples.mjs'
import { backgroundFixture } from './background-fixture.mjs'
import { create } from '../src/stickman/create.ts'
import { library, listPersonal } from '../src/stickman/library.ts'
import { guided } from '../src/stickman/guided.ts'
import { processStickman } from '../src/stickman/service.ts'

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
  '0017_studio',
  '0018_guided',
  '0019_character_library',
]) {
  f.sqlite.exec(await readFile('commerce/migrations/' + file + '.sql', 'utf8'))
}
const { context } = await seedIdentity(f.sqlite, 'fast')
for (const s of buildLocalGrantSimulation({ units: 900, loginHash: 'hash-fast' }).statements)
  f.sqlite.prepare(s.sql).run(...s.params)
const real = globalThis.fetch,
  cache = new Map()
const stub = {
  async fetch(req) {
    const path = new URL(req.url).pathname
    if (scenario && req.method === 'PUT' && path.endsWith('/input.json'))
      scenario.voice(await req.clone().json())
    const r = await real('http://127.0.0.1:' + Number(process.env.LOCAL_RENDER_PORT || 53147) + path, {
      method: req.method,
      headers: req.headers,
      body: req.method === 'PUT' ? await req.arrayBuffer() : undefined,
    })
    if (!r.ok) console.log('renderer status', path.split('/').at(-1), r.status)
    return r
  },
}
const env = {
  ...f.env,
  ASSETS: {
    fetch: async (request) => new Response(await readFile('public' + new URL(request.url).pathname)),
  },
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
    async get(k, { range } = {}) {
      const b = cache.get(k)
      return b
        ? Object.assign(new Response(range ? b.slice(range.offset, range.offset + range.length) : b), {
            size: b.length,
          })
        : null
    },
    async delete(keys) {
      for (const k of keys) cache.delete(k)
    },
    async head(k) {
      return { size: cache.get(k)?.length }
    },
  },
}
const withStory = process.argv.includes('--story')
const withBackground = withStory || process.argv.includes('--background')
const target = withStory
  ? '../.tools/story-check'
  : withBackground
    ? '../.tools/background-check'
    : '../.tools/guided-check'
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
  '10.16',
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
const replacement = execFileSync('ffmpeg', [
  '-v',
  'error',
  '-f',
  'lavfi',
  '-i',
  'color=purple:size=940x1672',
  '-frames:v',
  '1',
  '-c:v',
  'mjpeg',
  '-f',
  'image2pipe',
  '-',
])
const clip = await readFile(target + '/mock.mp4')
const duration = Number(process.argv[2] || 30)
const text = [
  '旁白：傍晚的街角，一家小花店正要关门。门口的长椅上放着一把浅蓝色的雨伞。',
  '主角：这是你的伞吗？我在这里等了好久。',
  '配角：是我留下的。走过这里的人，谁碰上大雨，谁就可以拿去用。',
  '旁白：雨停了，石板路上亮起一片灯光。小姑娘把伞轻轻放回了原来的位置。',
  ...(duration === 60
    ? [
        '旁白：第二天一早，花店老板推开门，发现长椅旁边多了一个小木架子，上面挂着几把不同颜色的伞。',
        '主角：昨晚我告诉了邻居，他们也有闲着的伞。',
        '配角：那我们得给它们找个遮雨的地方。',
        '旁白：两人把木架抬进屋檐下，路过的客人也停下来，帮忙系上了一根结实的绳子。',
      ]
    : []),
].join('\n')
const count = duration === 60 ? 9 : 6
const instant = process.argv.includes('--instant')
const scenario = withBackground
  ? await backgroundFixture({
      db: f.db,
      sqlite: f.sqlite,
      env,
      context,
      instant,
      duration,
      sample: withStory ? (instant ? explainerSample : storySample) : undefined,
    })
  : undefined
let sourceRole
const personal = process.argv.includes('--personal')
const portrait = await readFile('public/characters/v1/uncle-chen.png')
let images = 0,
  writing = 0,
  videos = 0,
  quotes = 0
globalThis.fetch = async (url, init) => {
  if (url === 'https://api.deepseek.com/chat/completions') {
    const { messages } = JSON.parse(init.body)
    scenario?.direction(messages)
    const { windows } = JSON.parse(messages[1].content)
    assert.equal(windows.length, count)
    writing++
    return Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              world: 'soft light',
              shots: windows.map(({windowId}, i) => ({
                windowId,
                cast:
                  scenario && !instant
                    ? Object.keys(scenario.people)
                    : personal
                      ? [sourceRole, 'xiaoyu']
                      : ['lead'],
                frame: (scenario?.marker ?? 'street') + ' ' + i,
                motion: 'pan slowly',
              })),
            }),
          },
        },
      ],
    })
  }
  if (url === endpoint + (instant && !personal ? '/images/generations' : '/images/edits')) {
    if (scenario) {
      const prompt = instant ? JSON.parse(init.body).prompt : init.body.get('prompt')
      assert(prompt.includes(scenario.marker))
    }
    if (personal) {
      const files = init.body.getAll('image')
      assert.equal(files.length, 2)
      assert.equal(Buffer.from(await files[0].arrayBuffer()).compare(portrait), 0)
      assert.equal(
        Buffer.from(await files[1].arrayBuffer()).compare(await readFile('public/characters/v1/xiaoyu.png')),
        0,
      )
    }
    images++
    return Response.json({ data: [{ b64_json: jpeg.toString('base64') }] })
  }
  if (url === 'https://v.vgenv.com/film') return new Response(clip)
  assert(url.startsWith('https://api.vgenv.com/v4/videos'))
  const b = JSON.parse(init.body)
  const price = { currency: 'CNY', amount_micros: b.duration * 20000 }
  if (url.endsWith('/quote')) {
    quotes++
    return Response.json({ price })
  }
  if (personal && instant) {
    assert.equal(b.reference_images.length, 2)
    assert.equal(
      b.reference_images[0].image_url.url.split(',')[1],
      portrait.toString('base64'),
      'private reference',
    )
  } else assert(!b.reference_images)
  if (!instant && b.seed === 283701) assert(b.prompt.includes('edited camera'))
  assert.equal(
    b.frame_images[0].image_url.url.split(',')[1],
    (!instant && b.seed === 283701 ? replacement : jpeg).toString('base64'),
    'selected frame bytes',
  )
  videos++
  return Response.json({
    price,
    id: 'test',
    status: 'succeeded',
    output: { url: 'https://v.vgenv.com/film' },
  })
}
const c = { db: f.db, scope: context, env, bucket: env.STICKMAN_BUCKET }
const post = async (path, id, body) =>
  (
    await guided(
      c,
      path,
      new Request(origin, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': id },
        body: JSON.stringify(body),
      }),
    )
  ).json()
const balance = async () => (await availableCredits(f.db, context)).units
const id = crypto.randomUUID()
const source = {
  text,
  delivery: 'mixed',
  characterVersion: 1,
  people: { lead: 'xiaomei', guest: 'laowang' },
  duration,
  ...(scenario ? { ...scenario.source, people: scenario.people } : {}),
}
if (personal) {
  const form = new FormData()
  form.set('name', '松伯')
  form.set('origin', 'upload')
  form.set('image', new Blob([portrait], { type: 'image/png' }), 'photo.png')
  const role = await (
    await library(
      c,
      'save',
      new Request(origin, {
        method: 'POST',
        body: form,
        headers: { 'Idempotency-Key': crypto.randomUUID() },
      }),
    )
  ).json()
  c.custom = await listPersonal(c.db, c.scope)
  source.text = [
    '旁白：屋顶的风越吹越大，纸做的小风车却一动也不动。',
    '@小雨：松伯，刚才还是好好的呢。我换了好几个方向，叶片还是卡在一起。',
    '@松伯：你看，转轴上缠了一根细线。把线拿掉，试试看还有没有问题。',
    '旁白：他用指尖把细线慢慢解开，小雨把风车举到半空。',
    '@小雨：转起来啦，快看，像一朵蓝色的花。',
  ].join('\n')
  sourceRole = role.id
  source.people = { [role.id]: role.id, xiaoyu: 'xiaoyu' }
}
if (instant) {
  const narration =
    'Why do the stars look like tiny points of light when the sun looks so big? Hold a coin close to your eye and it can hide a tree. Take a few steps away from the tree and it looks smaller too. Light from a far away object arrives from a much smaller patch of the sky. Our eyes can only see so much detail.' +
    (duration === 60
      ? ' The sun is also a star, but it is much closer to us. The other stars are so far away that even a huge one can look like a single spot. We see the light, but we cannot see the shape of the star with our eyes alone. A telescope with a wide mirror can gather more light and show us finer detail.'
      : '')
  const task = await create(
    f.db,
    context,
    new Request(origin, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': id },
      body: JSON.stringify({
        text: personal ? source.text : narration,
        duration,
        engine: 'fast',
        delivery: personal ? 'mixed' : 'narration',
        ...scenario?.source,
        casting: {},
        characterVersion: 1,
      }),
    }),
    true,
    undefined,
    c.custom,
  )
  await processStickman(
    {
      messages: [
        {
          body: { id: task.id, version: 1 },
          ack() {},
          retry() {
            throw Error('unexpected retry')
          },
        },
      ],
    },
    env,
  )
  const state = f.sqlite.prepare('SELECT state,error FROM sm_jobs WHERE id=?').get(task.id)
  assert.equal(state.state, 'ready', JSON.stringify(state))
  assert.equal(images, count)
  assert.equal(writing, 1)
  assert.equal(videos, count)
  assert.equal(await balance(), 900 - duration)
  console.log('OK instant', personal ? 'private mix' : 'English', duration, videos)
} else {
  const board = await post('plan', id, source)
  if (scenario) {
    assert(!JSON.stringify(board.captions).includes(scenario.marker))
    if (withStory) assert(!/小美|小明|红手套|击了一下/.test(board.captions.map((c) => c.text).join('')))
    assert(board.shots.every((shot) => !shot.line.includes(scenario.marker)))
    await assert.rejects(post('plan', id, { ...source, background: '' }), /idempotency_conflict/)
  }
  assert.deepEqual(await post('plan', id, source), board)
  assert.equal(writing, 1)
  assert.equal(board.shots.length, count)
  assert.equal(board.shots.at(-1).end, duration)
  assert(board.captions.length)
  assert.equal(images + quotes + videos, 0)
  assert.equal(await balance(), 900)
  await assert.rejects(post('plan', id, { ...source, text: source.text + '。' }), /idempotency_conflict/)
  const audio = await guided(c, 'audio/' + id, new Request(origin))
  const mp3 = Buffer.from(await audio.arrayBuffer())
  assert(mp3.length > 50000)
  await writeFile(target + '/preview.mp3', mp3)
  const other = await seedIdentity(f.sqlite, 'other')
  await assert.rejects(
    guided({ ...c, scope: other.context }, 'audio/' + id, new Request(origin)),
    /guide_missing/,
  )
  if (personal) {
    assert.equal(board.custom.length, 1)
    assert(
      !board.captions
        .map((x) => x.text)
        .join('')
        .includes('@'),
    )
    await library(
      c,
      'archive',
      new Request(origin, {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: c.custom[0].id, archived: true }),
      }),
    )
    c.custom = await listPersonal(c.db, c.scope)
    assert.equal(c.custom.length, 0)
  }
  const choices = []
  await assert.rejects(
    post('frame', crypto.randomUUID(), { id, index: 0, frame: 'invalid', cast: ['unknown'] }),
    /guide_invalid/,
  )
  for (const [index, shot] of board.shots.entries()) {
    const key = crypto.randomUUID()
    const req = { id, index, frame: shot.frame, cast: shot.cast }
    const frame = await post('frame', key, req)
    assert.deepEqual(await post('frame', key, req), frame)
    choices.push({ id: frame.id, motion: shot.motion })
  }
  const swap = await post('frame', crypto.randomUUID(), {
    id,
    index: 0,
    frame: 'edit',
    cast: [],
    upload: replacement.toString('base64'),
  })
  choices[0] = { id: swap.id, motion: 'edited camera' }
  await assert.rejects(
    post('confirm', crypto.randomUUID(), { id, choices: [...choices].reverse() }),
    /guide_missing/,
  )
  assert.equal(images, count)
  assert.equal(videos + quotes, 0)
  assert.equal(await balance(), 900)
  const confirm = crypto.randomUUID()
  const approvedVoice = [...cache].find(([k]) => k.endsWith('/voice.wav'))[1]
  let handedVoice = Buffer.alloc(0)
  const originalCall = stub.fetch
  stub.fetch = async (req) => {
    if (req.method === 'PUT' && req.url.endsWith('/voice.wav'))
      handedVoice = Buffer.concat([handedVoice, Buffer.from(await req.clone().arrayBuffer())])
    if (req.method === 'POST' && req.url.endsWith('/speech')) throw Error('must not repeat speech')
    return originalCall(req)
  }
  const task = await post('confirm', confirm, { id, choices })
  assert.equal((await post('confirm', confirm, { id, choices })).id, task.id)
  assert.equal(await balance(), 900 - duration)
  console.log('approved', duration, 'captions', board.captions.length, 'images', images)
  await processStickman(
    {
      messages: [
        {
          body: { id: task.id, version: 1 },
          ack() {},
          retry() {
            throw Error('unexpected retry')
          },
        },
      ],
    },
    env,
  )
  const state = f.sqlite.prepare('SELECT state,error FROM sm_jobs WHERE id=?').get(task.id)
  assert.equal(state.state, 'ready', JSON.stringify(state))
  assert.equal(handedVoice.compare(Buffer.from(approvedVoice)), 0)
  assert.equal(images, count)
  assert.equal(writing, 1)
  assert.equal(videos, count)
  assert.equal(quotes, count)
  assert.equal(await balance(), 900 - duration)
  const report = JSON.parse(
    new TextDecoder().decode([...cache].find(([key]) => key.endsWith('report.json'))[1]),
  )
  assert.equal(report.frames, duration * 30)
  console.log('OK reviewed', duration, report.frames, report.video.cny)
}
scenario?.revision()
