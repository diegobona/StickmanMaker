// Offline accounts + simulated providers. --vision runs one real local CPU analysis on a public preset.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { looksAt } from '../src/stickman/appearances.ts'
import { alignShots } from '../src/stickman/shotTiming.ts'
import { localPortrait } from '../src/stickman/portraitVision.ts'
import { library, listPersonal, hydratePortrait } from '../src/stickman/library.ts'
import { guided } from '../src/stickman/guided.ts'
import { endpoint, model as imageModel, size } from '../src/stickman/images.ts'
import { readFile } from 'node:fs/promises'
import { fixture, seedIdentity, origin } from '../commerce/tests/fixture.ts'
import { buildLocalGrantSimulation } from '../commerce/local.mjs'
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
let windows
const stub = {
  async fetch(req) {
    const path = new URL(req.url).pathname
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
  custom: [],
  bucket: {
    put: async (k, v) => cache.set(k, v),
    get: async (k) =>
      cache.has(k) ? Object.assign(new Response(cache.get(k)), { size: cache.get(k).length }) : null,
    head: async (k) => cache.has(k),
  },
}

const active = process.argv.includes('--vision')
let scans = 0
ctx.vision = async (img) => {
  scans++
  if (!active) return '黑色短发，蓝色外套，白色领口，细线四肢'
  return localPortrait(img, loopback)
}
const upload = async (name, asset, scopeCtx = ctx) => {
  const form = new FormData()
  form.set('name', name)
  form.set('origin', 'upload')
  form.set(
    'image',
    new Blob([await readFile('public/characters/v1/' + asset + '.png')], { type: 'image/png' }),
    'sheet.png',
  )
  return (
    await library(
      scopeCtx,
      'save',
      new Request(origin, {
        method: 'POST',
        body: form,
        headers: { 'Idempotency-Key': crypto.randomUUID() },
      }),
    )
  ).json()
}
const person = await upload('巡查员甲', 'ajie')
assert.equal(person.traits, 'vision')
assert.equal(scans, 1)
console.log('Scan', person.design)
const custom = await upload('雨天造型', 'xiaoyu', { ...ctx, vision: undefined })
const id = custom.id
assert(!custom.traits)
ctx.vision = async () => {
  scans++
  return '双辫，黄色背带裤，白色上衣'
}
const updated = await hydratePortrait(ctx, custom)
assert.equal(updated.traits, 'vision')
assert.equal((await hydratePortrait(ctx, custom)).design, updated.design)
assert.equal(scans, 2)
const notes = '双辫、黄色背带裤、白色短袖、细线腿，黄色蝴蝶结'
await library(ctx, 'traits', request({ id, description: notes }))
const read = async (who) => (await library(who, 'traits/' + id, new Request(origin))).json()
assert.equal((await read(ctx)).source, 'manual')
await assert.rejects(read({ ...ctx, scope: { ...ctx.scope, userId: 'another' } }), /role_missing/)
const extra = await upload('银发邻居', 'grandma', {
  ...ctx,
  vision: async () => {
    throw Error('offline')
  },
})
assert(!extra.traits)
ctx.custom = await listPersonal(ctx.db, scope)
const actor = person.id
const text = [
  '旁白：晚饭刚过，社区里的路灯一盏接着一盏亮起来。',
  '队员：今晚我们要替花园里的小住户找个家。',
  '动作：队员走进花园，把木盒轻轻放在树下。',
  '旁白：一阵风吹来，树叶动了动。枝头传来两声清脆的鸟鸣。',
  '旁白：不远处，原来有一只小刺猬正在慢慢地向树下靠近。',
  '队员：快看，原来你一直在等我呀。',
].join('\n')
const links = [...text.matchAll(/队员/g)].map(({ index }, i) => [
  index,
  index + 2,
  actor,
  ...(i === 1 ? [id] : []),
])
const payload = {
  text,
  engine: 'fast',
  roleLinks: links,
  casting: {},
  characterVersion: 1,
  delivery: 'auto',
  people: { [actor]: actor, [id]: id },
}
const blank = execFileSync('ffmpeg', [
  '-v',
  'error',
  '-f',
  'lavfi',
  '-i',
  'color=white:size=942x1672',
  '-frames:v',
  '1',
  '-c:v',
  'png',
  '-f',
  'image2pipe',
  '-',
])
const photos = { [actor]: 'ajie', [id]: 'xiaoyu', [extra.id]: 'grandma' }
let requests = 0
const sent = []
globalThis.fetch = async (url, init) => {
  if (url === endpoint + '/images/edits') {
    const files = init.body.getAll('image')
    assert.equal(files.length, 1)
    const img = Buffer.from(await files[0].arrayBuffer())
    const prompt = init.body.get('prompt')
    const match = Object.keys(photos).find((k) => prompt.includes('Reference image 1 = ' + k))
    assert(match)
    assert(img.equals(await readFile('public/characters/v1/' + photos[match] + '.png')))
    assert(!prompt.includes('巡查员甲'))
    if (match === id) assert(prompt.includes(notes))
    sent.push(match)
    return Response.json({ data: [{ b64_json: blank.toString('base64') }] })
  }
  assert.equal(url, 'https://api.deepseek.com/chat/completions')
  requests++
  const data = JSON.parse(JSON.parse(init.body).messages[1].content)
  windows = data.windows
  assert.equal(data.characters[id], notes)
  assert.equal(data.characters[actor], person.design)
  const shots = windows
    .map(({ windowId }, n) => ({
      windowId,
      cast: [actor],
      frame: '巡查员甲 · 位置' + n,
      motion: '镜头缓缓推进',
    }))
    .reverse()
  return Response.json({ choices: [{ message: { content: JSON.stringify({ world: '花园', shots }) } }] })
}
try {
  const board = await (await guided(ctx, 'plan', request(payload))).json()
  assert.equal(requests, 1)
  assert.equal(scans, 2)
  assert.equal(windows.length, 6)
  const action = windows.findIndex((w) => w.beats.some((b) => b.role === 'silent'))
  assert(action > 0 && action < 4)
  assert(board.shots[action].motion.includes('花园'))
  assert(board.shots.every((s, n) => s.frame.includes('位置' + n)))
  const gap = board.shots.findIndex((s) => s.inherited?.includes(id))
  assert(gap > action)
  assert.equal(board.shots[gap].cast[0], id)
  assert.equal(board.shots.at(-1).cast[0], actor)
  const input = JSON.parse([...cache].find(([k]) => k.endsWith('input.json'))[1])
  const voices = input.deliveryTrack.turns.filter((t) => t.speakerId)
  assert.deepEqual(
    voices.map((t) => t.speakerId),
    [actor, actor],
  )
  assert.equal(voices[0].voice, voices[1].voice)
  const draw = async (index, replace) => {
    const s = board.shots[index]
    return (
      await guided(
        ctx,
        'frame',
        request({
          id: board.id,
          index,
          cast: s.cast,
          frame: s.frame,
          portraits: replace ? { [s.cast[0]]: replace } : undefined,
        }),
      )
    ).json()
  }
  await assert.rejects(draw(gap, 'p0000000000000000'), /role_missing/)
  const choices = []
  for (const [i, s] of board.shots.entries()) {
    const frame = await draw(i)
    choices.push({ id: frame.id, motion: s.motion })
  }
  assert.deepEqual(
    sent,
    board.shots.map((s) => s.cast[0]),
  )
  const edit = await draw(gap, extra.id)
  assert.equal(sent.at(-1), extra.id)
  assert.equal(edit.portraits[id], extra.id)
  choices[gap].id = edit.id
  await guided(ctx, 'confirm', request({ id: board.id, choices }))
  const saved = [...cache]
    .filter(([k]) => k.endsWith('data.json'))
    .map(([, v]) => JSON.parse(v))
    .find((doc) => doc.shots?.[0].asset)
  assert.equal(saved.shots[gap].referenceImages[0], extra.id)
  assert.equal(saved.shots[action].referenceImages[0], id)
  assert.equal(saved.shots.at(-1).referenceImages[0], actor)
  assert.throws(
    () =>
      alignShots(
        windows.map(() => ({ windowId: 'duplicate' })),
        windows,
      ),
    /video_alignment/,
  )
  const states = {
    appearances: {
      marks: [
        { i: 3, j: 8, actor: 'a', image: 'one' },
        { i: 15, j: 18, actor: 'b', image: 'two' },
        { i: 41, j: 48, actor: 'a', image: 'a' },
      ],
    },
  }
  assert.deepEqual(looksAt(states, 0, 3).looks, {})
  assert.deepEqual(looksAt(states, 18, 26).looks, { a: 'one', b: 'two' })
  assert.deepEqual(looksAt(states, 48, 60).looks, { a: 'a', b: 'two' })
  console.log(
    'PASS saved and manual traits, access control, sorted windows, timed movement, stable speech, attachments, one replacement and approved references',
    board.shots.map((s) => (s.cast[0] === actor ? 'base' : s.inherited?.length ? 'inherited' : 'local')),
  )
} finally {
  globalThis.fetch = loopback
  f.sqlite.close()
}
