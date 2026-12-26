import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fixture, seedIdentity, origin } from '../commerce/tests/fixture.ts'
import { buildLocalGrantSimulation } from '../commerce/local.mjs'
import { parseScript } from '../src/stickman/script.ts'
import { readStoryRoles, withRoles, roleLinks, editRoles } from '../src/stickman/storyRoles.ts'
import { writeDraft } from '../src/stickman/writing.ts'
import { castScript } from '../src/stickman/casting.ts'
import { initial } from '../src/stickman/cast.ts'
import { create } from '../src/stickman/create.ts'
import { guided } from '../src/stickman/guided.ts'
import { endpoint, model as imageModel, size } from '../src/stickman/images.ts'
import { registry } from '../src/stickman/identities.ts'
import { names, ids, model, script, personal, english } from './multi-speaker-sample.mjs'
const custom = [personal]
const topic = {
  mode: 'topic',
  source: '五位陌生人在车站合奏一首老歌',
  identify: true,
  engine: 'fast',
  language: 'auto',
  delivery: 'auto',
}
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
let calls = 0
function ask(answer, key = crypto.randomUUID(), input = topic) {
  return writeDraft(
    f.db,
    scope,
    request(input, key),
    env,
    async (_, init) => {
      const prompt = JSON.parse(init.body).messages[0].content
      assert(!/two named speakers|at most two dialogue voices/.test(prompt))
      calls++
      if (typeof answer === 'function') return answer()
      if (answer instanceof Response) return answer
      return Response.json({ choices: [{ message: { content: JSON.stringify(answer) } }] })
    },
    custom,
  )
}
const draft = await ask(model)
assert.equal(draft.draft, script)
assert(!draft.warning)
assert(!draft.roles.incomplete)
assert.deepEqual(await ask(null, draft.id), draft)
assert.equal(calls, 1)
assert.equal(draft.roles.groups.length, 5)
for (const g of draft.roles.groups) g.pick = ids[names.indexOf(g.name)]
const links = roleLinks(draft.roles)
const bound = withRoles(script, links, custom)
const cn = parseScript(bound, true, undefined, custom, true)
const bySpeaker = cn.identities.spans.flatMap((s) => (s.speakerId ? [s.speakerId] : []))
assert.deepEqual(bySpeaker, [...ids, ids[4], ids[3]])
assert.deepEqual(
  cn.identities.spans.filter((s) => s.references.length).map((s) => s.references),
  [[ids[1]], [ids[2], ids[4]], [ids[4], ids[0]]],
)
assert.equal(
  cn.speechText,
  script
    .split('\n')
    .filter((l) => !l.startsWith('动作'))
    .map((l) => l.split('：')[1])
    .join(''),
)
assert.throws(() => parseScript(bound, true, undefined, custom), /too_many_speakers/)
const extra = script + '\n女孩：我还想再听一遍。'
const amended = editRoles(draft.roles, script, extra, custom)
assert.equal(roleLinks(amended).at(-1)[2], ids[4])
assert.equal(roleLinks(amended).length, links.length + 1)
const suffix = '红队（心声）：秘密。\n蓝队（画外音）：谁？'
const rolesWithMode = readStoryRoles(
  suffix,
  [
    { name: '红队', mentions: [[1, '红队（心声）']] },
    { name: '蓝队', mentions: [[2, '蓝队（画外音）']] },
  ],
  [],
)
rolesWithMode.groups[0].pick = 'ajie'
rolesWithMode.groups[1].pick = 'doctor'
assert.equal(withRoles(suffix, roleLinks(rolesWithMode)), '@阿杰（心声）：秘密。\n@医生（画外音）：谁？')
const fallback = readStoryRoles(script, [], [], custom)
assert.equal(fallback.groups.length, 5)
assert.equal(fallback.hits.length, 7)
const en = parseScript(english, true, undefined, custom, true)
assert.equal(en.identities.roster.length, 5)
assert(en.identities.spans.some((s) => s.references.includes(personal.id)))
assert(!en.identities.spans.some((s) => s.speakerId === personal.id))
assert.equal(
  en.speechText,
  english
    .split('\n')
    .filter((l) => !l.startsWith('Action'))
    .map((l) => l.split(': ')[1])
    .join(' '),
)
const allPrivate = Array.from({ length: 6 }, (_, i) => ({
  ...personal,
  name: '学员' + '甲乙丙丁戊己'[i],
  id: 'p' + String(i).padStart(16, '0'),
}))
const privatelyCast = castScript(
  allPrivate.map((p) => '@' + p.name + '：准备好了。').join('\n'),
  initial.spec,
  {},
  undefined,
  'auto',
  {},
  allPrivate,
  true,
).identities
assert(privatelyCast.roster.every((p) => p.voice))
assert.equal(new Set(privatelyCast.roster.map((p) => p.voice)).size, 4)
// The public library can grow independently of the 12-actor script limit.
const whole = [...registry.values()].slice(0, 12).map((p) => '@' + p.name + '：我们走吧。').join('\n')
const dozen = castScript(whole, initial.spec, {}, undefined, 'auto', {}, [], true).identities
assert.equal(new Set(dozen.spans.map((s) => s.speakerId)).size, 12)
assert.throws(
  () => parseScript(whole + '\n@' + personal.name + '：好。', true, undefined, custom, true),
  /role_limit/,
)
const bad = await ask({ ...model, script: script + '\n动作：', unknown: 'discard' })
assert.equal(bad.warning, 'empty_turn')
assert.equal(bad.draft, script + '\n动作：')
assert.deepEqual(await ask(null, bad.id), bad)
const data = {
  engine: 'fast',
  text: script,
  roleLinks: links,
  casting: {},
  characterVersion: 1,
  delivery: 'auto',
  writingId: bad.id,
}
await assert.rejects(
  create(f.db, scope, request({ ...data, text: bad.draft }), true, undefined, custom),
  /empty_turn/,
)
await create(
  f.db,
  scope,
  request(data),
  true,
  async (input) => {
    assert.equal(input.text, cn.text)
    assert.equal(input.speechPlan.casting.identities.roster.length, 5)
    return { id: crypto.randomUUID(), created: false, state: 'prepared' }
  },
  custom,
)
const missing = await ask({ ...model, background: {}, roles: 'incomplete' })
assert.equal(missing.warning, 'draft_background')
assert.equal(missing.background, undefined)
assert.equal(missing.roles.groups.length, 5)
assert(missing.roles.incomplete)
const cut = await ask(
  Response.json({
    choices: [
      { finish_reason: 'length', message: { content: '{"script":' + JSON.stringify(script) + ',"roles":[' } },
    ],
  }),
)
assert.equal(cut.warning, 'draft_partial')
assert.equal(cut.draft, script)
const automatic = await ask(model, crypto.randomUUID(), { ...topic, identify: false, recommend: true })
assert.equal(automatic.draft, script)
assert(!automatic.warning)
assert.equal(calls, 5)
for (const [code, mock] of [
  [
    'writing_refused',
    Response.json({ choices: [{ finish_reason: 'content_filter', message: { content: '' } }] }),
  ],
  ['writing_refused', Response.json({ choices: [{ message: { refusal: 'test' } }] })],
  [
    'writing_truncated',
    Response.json({ choices: [{ finish_reason: 'length', message: { content: '{"script":"...' } }] }),
  ],
  ['writing_busy', new Response('', { status: 429 })],
  [
    'writing_network',
    () => {
      throw Error('disconnected')
    },
  ],
  [
    'writing_timeout',
    () => {
      throw new DOMException('timeout', 'TimeoutError')
    },
  ],
  ['writing_format', { message: 'missing script' }],
  ['writing_service', new Response('', { status: 503 })],
  ['writing_empty', { script: '' }],
]) {
  // Move the isolated ledger outside its minute limit between independent failures.
  f.sqlite.exec('UPDATE sm_writing SET created=created-61')
  const key = crypto.randomUUID(),
    before = calls
  await assert.rejects(ask(mock, key), { code })
  await assert.rejects(ask(model, key), { code })
  assert.equal(calls, before + 1)
  assert.equal(
    JSON.parse(f.sqlite.prepare('select info from sm_writing where id=?').get(key).info).failure,
    code,
  )
}
console.log(
  'PASS: 5 speakers + narrator, manual, fallback, 12/13 boundary, Canvas guard, recoverable edits, errors and replay.',
)

async function testVoice(payload, parsed, expected, sequence) {
  // The only live requests permitted by this test go to the local speech renderer.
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
    bucket: { put: async (k, v) => cache.set(k, v) },
  }

  const people = Object.fromEntries(expected.map((id) => [id, id]))
  globalThis.fetch = async (url, init) => {
    assert.equal(url, 'https://api.deepseek.com/chat/completions')
    const message = JSON.parse(JSON.parse(init.body).messages[1].content)
    windows = message.windows
    const shots = windows.map(({windowId}, i) => ({
      windowId,
      cast: expected,
      frame: 'studio ' + i,
      motion: 'follow the speaker',
    }))
    return Response.json({ choices: [{ message: { content: JSON.stringify({ world: 'hall', shots }) } }] })
  }
  try {
    const board = await (await guided(ctx, 'plan', request({ ...payload, people }))).json()
    const clean = (t) => t.replace(/[^a-zA-Z\u4e00-\u9fff]/g, '')
    assert.equal(clean(board.captions.map((c) => c.text).join('')), clean(parsed.speechText))
    assert.equal(windows.length, 6)
    const beats = windows.flatMap((w) => w.beats)
    const saved = JSON.parse([...cache].find(([k]) => k.endsWith('/input.json'))[1])
    const turns = saved.deliveryTrack.turns.filter((t) => t.speakerId)
    assert.deepEqual(
      turns.map((t) => t.speakerId),
      sequence,
    )
    const voices = new Map()
    for (const { speakerId, voice } of turns) {
      assert(voice)
      if (voices.has(speakerId)) assert.equal(voice, voices.get(speakerId))
      voices.set(speakerId, voice)
      assert(beats.some((b) => b.speakerId === speakerId))
    }
    assert.equal(new Set(voices.values()).size, 4)
    assert(beats.some((b) => b.role === 'off' && b.speakerId))
    assert(beats.some((b) => ['thought', 'guestThought', 'actorThought'].includes(b.role) && b.speakerId))
    const savedBoard = JSON.parse([...cache].find(([k]) => k.endsWith('/data.json'))[1])
    assert.equal(savedBoard.source.text, payload.text)
    assert.deepEqual(savedBoard.source.roleLinks, payload.roleLinks)
    console.log(
      'PASS guided local voice',
      parsed.zh ? 'zh' : 'en',
      turns.length,
      'turns',
      voices.size,
      'speakers',
      board.captions.length,
      'captions',
      windows.length,
      'windows',
    )
  } finally {
    globalThis.fetch = loopback
  }
}
if (process.argv.includes('--speech')) {
  await testVoice(data, cn, ids, bySpeaker)
  await testVoice(
    { engine: 'fast', text: english, casting: {}, characterVersion: 1, delivery: 'auto' },
    en,
    en.identities.roster.map((p) => p.id),
    en.identities.spans.flatMap((s) => (s.speakerId ? [s.speakerId] : [])),
  )
}
f.sqlite.close()
