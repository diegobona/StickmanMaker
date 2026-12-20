import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fixture, seedIdentity, origin } from '../commerce/tests/fixture.ts'
import { buildLocalGrantSimulation } from '../commerce/local.mjs'
import { roleLinks } from '../src/stickman/storyRoles.ts'
import { splitTake } from '../src/stickman/fast.ts'
import { previewLines } from '../src/stickman/shotTiming.ts'
import { looksAt } from '../src/stickman/appearances.ts'
import { guided } from '../src/stickman/guided.ts'
import { endpoint, model as imageModel, size } from '../src/stickman/images.ts'

const script = [
  '旁白：海风吹进灯塔，远处的航标灯忽然熄灭了。',
  '安然：我去外面检查电路，你留在这里看看备用电源。',
  '动作：安然换上防水工作服，拎起工具箱。',
  '林冬：等一下，记得带上门边的手电筒。',
  '动作：安然接过手电筒，沿着楼梯慢慢往下走。',
  '安然：知道了，灯亮起来的时候记得告诉我。',
].join('\n')
const roles = {
  groups: [
    { name: '安然', pick: 'xiaomei' },
    { name: '林冬', pick: 'ajie' },
  ],
  hits: [...script.matchAll(/安然|林冬/g)].map(({ 0: name, index: start }, n) => ({
    start,
    end: start + 2,
    group: name === '安然' ? 0 : 1,
    ...(n > 0 && name === '安然' ? { look: 'doctor' } : {}),
  })),
}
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

const links = roleLinks(roles, true)
const data = {
  text: script,
  roleLinks: links,
  characterVersion: 1,
  casting: {},
  delivery: 'auto',
  duration: 30,
  engine: 'fast',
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
  custom,
  bucket: {
    put: async (k, v) => cache.set(k, v),
    get: async (k) =>
      cache.has(k) ? Object.assign(new Response(cache.get(k)), { size: cache.get(k).length }) : null,
    head: async (k) => cache.has(k),
  },
}

const people = { 'role-1': 'xiaomei', 'role-2': 'ajie', 'role-1-look-1': 'doctor' }
globalThis.fetch = async (url, init) => {
  assert.equal(url, 'https://api.deepseek.com/chat/completions')
  windows = JSON.parse(JSON.parse(init.body).messages[1].content).windows
  const shots = windows.map(({ windowId }) => ({
    windowId,
    cast: ['role-1', 'role-2'],
    frame: '安然在左，林冬在右',
    motion: '缓慢推近',
  }))
  return Response.json({
    choices: [{ message: { content: JSON.stringify({ world: 'lighthouse', shots }) } }],
  })
}
const board = await (await guided(ctx, 'plan', request({ ...data, people }))).json()
const saved = JSON.parse([...cache].find(([k]) => k.endsWith('/input.json'))[1])
const bytes = [...cache].find(([k]) => k.endsWith('/voice.wav'))[1]
const pcm = new Int16Array(bytes, bytes.byteLength - 30 * 48000 * 2)
const turns = saved.deliveryTrack.turns
const tail = []
for (const t of turns.filter((t) => t.role !== 'silent')) {
  const cap = board.captions.find((c) => c.j === t.j)
  assert(cap)
  const next = saved.words[t.j]?.a ?? 30
  let sample = Math.floor((next - Math.min(0.09, (next - t.b) / 2)) * 48000) - 1
  while (sample > 0 && Math.abs(pcm[sample]) < 240) sample--
  console.log(t.role, t.a.toFixed(2), t.b.toFixed(2), next.toFixed(2), (sample / 48000).toFixed(2))
  tail.push(+(cap.b - sample / 48000).toFixed(3))
}
console.log(
  'tail seconds',
  tail,
  'shots',
  board.shots.map((x) => [x.at, x.end, x.cast[0]]),
  'captions',
  board.captions.map((c) => c.text),
)
assert(tail.every((t) => t < 0.32 && t > -0.1))
const change = turns.find((t) => t.role === 'silent')
const opening = board.shots.find((s) => s.i <= change.i && change.i < s.j)
assert.equal(opening.cast[0], 'role-1')
assert.equal(board.shots.find((s) => s.i >= change.j).cast[0], 'role-1-look-1')
assert.equal(board.shots.at(-1).end, 30)
assert(board.shots.length <= 6)
const speech = turns
  .filter((t) => t.role !== 'silent')
  .flatMap((t) => saved.words.slice(t.i, t.j).map((w) => w.word))
  .join('')
assert.equal(board.captions.map((c) => c.text).join(''), speech)
assert(board.captions.every((c) => c.j - c.i > 1 && !saved.words[c.i].joined))
assert.deepEqual(
  [...new Set(board.shots.flatMap((s) => s.dialogue.map((d) => d.speaker)))],
  ['旁白', '安然', '林冬'],
)
const take = {
  words: Array.from({ length: 60 }, (_, i) => ({ a: i, b: i + 0.9, word: 'unit' + i })),
  deliveryTrack: {
    unit: 'word',
    turns: [0, 8, 15, 23, 32, 39, 47, 54].map((i, n, arr) => ({
      role: n % 2 ? 'silent' : 'narrator',
      i,
      j: arr[n + 1] ?? 60,
    })),
  },
}
const plan = splitTake(take, 60)
assert.deepEqual(
  plan.map((s) => s.i),
  take.deliveryTrack.turns.map((t) => t.i),
)
assert.equal(plan.at(-1).end, 60)
const continued = previewLines(take, { at: 1, end: 4 })[0]
assert.equal(continued.before, 'unit0 ')
assert.equal(continued.spoken, 'unit1 unit2 unit3')
assert.equal(continued.after, ' unit4 unit5 unit6 unit7')
const looks = {
  appearances: {
    marks: [
      { actor: 'a', i: 0, j: 2, image: 'a' },
      { actor: 'a', i: 7, j: 9, image: 'b' },
    ],
  },
}
assert.equal(looksAt(looks, 4, 8).looks.a, 'a')
assert.equal(looksAt(looks, 7, 12).looks.a, 'b')
console.log('PASS local speech, captions, transformation, dialogue, dynamic 60s:', plan.length, 'shots')
