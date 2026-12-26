import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fixture, seedIdentity, origin } from '../commerce/tests/fixture.ts'
import { buildLocalGrantSimulation } from '../commerce/local.mjs'
import { compileRoles } from '../src/stickman/roleBindings.ts'
import { editRoles, roleLinks, rolesFromLinks, retainPicks } from '../src/stickman/storyRoles.ts'
import { guided } from '../src/stickman/guided.ts'
import { endpoint, model as imageModel, size } from '../src/stickman/images.ts'
const script = [
  '阿禾：你听见了吗，天台的风铃今晚怎么一直响个不停？',
  '阿青：我把风铃收进盒子了，声音好像是从窗户外面传来的。',
  '阿禾：我换上值班服出去看看，你把门口那盏灯打开。',
  '阿青：原来窗外还有个小铃铛，是谁把它挂在树枝上的？',
  '阿禾：是邮递员留下的礼物，信封里还有一张很漂亮的卡片。',
].join('\n')
const roles = {
  groups: [
    { name: '阿禾', pick: 'ajie' },
    { name: '阿青', pick: 'teacher' },
  ],
  hits: [...script.matchAll(/阿禾|阿青/g)].map(({ 0: name, index: start }) => ({
    start,
    end: start + 2,
    group: name === '阿禾' ? 0 : 1,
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

const annotated = editRoles(roles, script, script + '\n动作：阿禾@老师朝远处挥手。', [])
assert.equal(annotated.hits.at(-1).group, 0)
assert.equal(annotated.hits.at(-1).look, 'teacher')
const twins = structuredClone(roles)
twins.groups[0].pick = 'teacher'
const twinLinks = roleLinks(twins, true)
assert.deepEqual(roleLinks(rolesFromLinks(script, twinLinks), true), twinLinks)
const fresh = structuredClone(roles)
for (const g of fresh.groups) delete g.pick
assert.deepEqual(roleLinks(retainPicks(fresh, twins), true), twinLinks)
const shared = compileRoles(script, twinLinks)
assert.deepEqual(
  shared.catalog.map((p) => p.portraitId),
  ['teacher', 'teacher'],
)
assert.throws(() => compileRoles(script, [[0, 2, 'ajie', 'unowned', 0]]), /invalid_roles/)
assert.throws(
  () =>
    compileRoles(script, [
      [0, 2, 'ajie', '', 0],
      [5, 7, 'teacher', '', 0],
    ]),
  /invalid_roles/,
)
roles.hits[2].look = 'teacher'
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

const people = { 'role-1': 'ajie', 'role-2': 'teacher', 'role-1-look-1': 'teacher' }
globalThis.fetch = async (url, init) => {
  assert.equal(url, 'https://api.deepseek.com/chat/completions')
  windows = JSON.parse(JSON.parse(init.body).messages[1].content).windows
  const shots = windows.map(({ windowId }) => ({
    windowId,
    cast: ['role-1', 'role-2'],
    frame: '阿禾靠窗，阿青倚门',
    motion: 'wind',
  }))
  return Response.json({ choices: [{ message: { content: JSON.stringify({ world: 'roof', shots }) } }] })
}
const board = await (await guided(ctx, 'plan', request({ ...data, people }))).json()
const saved = JSON.parse([...cache].find(([k]) => k.endsWith('/input.json'))[1])
const turns = saved.deliveryTrack.turns.filter((t) => t.speakerId)
assert.deepEqual(
  turns.map((t) => t.speakerId),
  ['role-1', 'role-2', 'role-1', 'role-2', 'role-1'],
)
assert.equal(new Set(turns.filter((t) => t.speakerId === 'role-1').map((t) => t.voice)).size, 1)
assert.equal(new Set(turns.map((t) => t.voice)).size, 2)
// The editor can cut at the five speaker turns instead of using all six slots.
assert.ok(windows.length >= turns.length && windows.length <= 6)
assert.equal(board.shots.length, windows.length)
assert(board.shots.some((s) => s.cast.includes('role-1-look-1')))
assert.equal(board.shots.at(-1).cast[0], 'role-1')
const bytes = await readFile('public/characters/v1/teacher.png')
const blank = Buffer.alloc(64)
blank.write('89504e470d0a1a0a0000000d49484452', 0, 'hex')
blank.writeUInt32BE(942, 16)
blank.writeUInt32BE(1672, 20)
blank.write('IEND', 56)
let sent = 0
for (const [index, { cast, frame }] of board.shots.entries()) {
  assert.equal(cast.length, 2)
  const portraits = index === 0 ? { [cast[0]]: 'teacher' } : undefined
  ctx.send = async (url, init) => {
    assert.equal(url, endpoint + '/images/edits')
    const prompt = init.body.get('prompt')
    assert(prompt.includes('Figure 1靠窗，Figure 2倚门'))
    const refs = init.body.getAll('image')
    assert.equal(refs.length, 2)
    assert(bytes.equals(Buffer.from(await refs[1].arrayBuffer())))
    assert.equal(
      bytes.equals(Buffer.from(await refs[0].arrayBuffer())),
      index === 0 || cast[0] === 'role-1-look-1',
    )
    sent++
    return Response.json({ data: [{ b64_json: blank.toString('base64') }] })
  }
  await guided(ctx, 'frame', request({ id: board.id, index, cast, frame, portraits }))
}
assert.equal(sent, windows.length)
console.log(
  'PASS shared defaults, reanalysis, five turns, two stable voices, all dual-actor frames, local override and restored look, verified attachment bytes.',
)
