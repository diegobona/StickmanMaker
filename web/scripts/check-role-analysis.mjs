import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fixture, seedIdentity, origin } from '../commerce/tests/fixture.ts'
import { buildLocalGrantSimulation } from '../commerce/local.mjs'
import { guided } from '../src/stickman/guided.ts'
import { endpoint, model as imageModel, size } from '../src/stickman/images.ts'
import { create } from '../src/stickman/create.ts'
import { parseScript } from '../src/stickman/script.ts'
import { writeDraft } from '../src/stickman/writing.ts'
import {
  editRoles,
  readStoryRoles,
  retainPicks,
  rolesFromLinks,
  roleLinks,
  withRoles,
} from '../src/stickman/storyRoles.ts'
import { model, script, personal } from './role-analysis-sample.mjs'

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
const calls = []
function write(data, reply, key) {
  return writeDraft(
    f.db,
    context,
    request({ engine: 'fast', delivery: 'auto', language: 'auto', ...data }, key),
    env,
    async (_, opts) => {
      calls.push(JSON.parse(opts.body).messages)
      return Response.json({ choices: [{ message: { content: JSON.stringify(reply) } }] })
    },
  )
}
const topic = { mode: 'topic', source: '写一个发现秘密水道的故事', identify: true }
const first = await write(topic, model)
assert.equal(first.draft, script)
assert.equal(first.background, model.background)
assert.equal(first.roles.hits.length, 9)
assert.equal(first.roles.hits.filter((h) => h.group < 0).length, 1)
assert.match(calls[0][0].content, /uncertain/)
assert.deepEqual(await write(topic, {}, first.id), first)
assert.equal(calls.length, 1)
const raw = { mode: 'analyze', source: '  ' + script + '\n' }
const second = await write(raw, { ...model, script: 'tampered!', background: 'tampered!' })
assert.equal(second.draft, raw.source)
assert.equal(second.background, undefined)
assert.equal(second.roles.hits.length, 9)
assert.deepEqual(JSON.parse(calls[1][1].content), { source: raw.source })
assert.deepEqual(await write(raw, {}, second.id), second)
assert.equal(calls.length, 2)
await assert.rejects(write({ ...raw, mode: 'adjust' }, model, second.id), /idempotency_conflict/)
const map = structuredClone(first.roles)
map.groups[0].pick = 'teacher'
map.groups[1].pick = personal.id
map.hits.find((h) => h.group < 0).group = 1
const links = roleLinks(map)
const custom = [personal]
assert.deepEqual(roleLinks(rolesFromLinks(script, links)), links)
const compiled = withRoles(script, links, custom)
assert.match(compiled, /馆长@老师和学徒@青竹/)
assert.match(compiled, /动作：@青竹顺着水声/)
assert.match(compiled, /@老师：你看/)
const parsed = parseScript(compiled, true, undefined, custom)
assert.equal(
  parsed.speechText,
  '开馆前，馆长和学徒在陶器室里听见了水声。我查了整晚，屋顶没有漏雨，水到底从哪里来呢？你看，地底下那条老水渠，还在给花园送水。',
)
assert.deepEqual(
  parsed.identities.roster.map((p) => p.id),
  ['teacher', personal.id],
)
assert.throws(() => withRoles(script, links, []), /invalid_roles/)
for (const bad of [
  [[0, 2, 'teacher']],
  [[2, 100, 'teacher']],
  [
    [4, 6, 'teacher'],
    [5, 6, 'teacher'],
  ],
  [[1.2, 5, 'teacher']],
  [[0, 6, 'unowned']],
])
  assert.throws(() => withRoles(script, bad), /invalid_roles/)
const replace = script.replace('馆长', '新同事')
const after = editRoles(map, script, replace, custom)
assert.equal(after.hits.length, 8)
assert.equal(withRoles(replace, roleLinks(after), custom), compiled.replace('馆长@老师', '新同事'))
assert.deepEqual(retainPicks(first.roles, after).groups, map.groups)
const manual = '旁白：男孩@小胖朝门口招手。\n动作：他坐下。\n@小胖：进来坐一会吧。'
const pre = readStoryRoles(
  manual,
  [
    {
      name: '男孩',
      token: '@小胖',
      mentions: [
        [1, '男孩'],
        [2, '他'],
      ],
    },
  ],
  [],
)
assert.equal(pre.hits.length, 3)
assert.equal(pre.groups[0].pick, 'xiaopang')
pre.groups[0].pick = 'ajie'
assert.equal(
  withRoles(manual + ' ', roleLinks(editRoles(pre, manual, manual + ' ', []))),
  '旁白：男孩@阿杰朝门口招手。\n动作：@阿杰坐下。\n@阿杰：进来坐一会吧。 ',
)
const en =
  'Narrator: Lee spots Lee in the reflection.\n\nAction: She steps back.\nLee: Have you seen Lee?\nLee: I mean my twin.'
const eng = readStoryRoles(
  en,
  [
    {
      name: 'Lee',
      mentions: [
        [1, 'Lee'],
        [1, 'Lee', 2],
        [2, 'She'],
        [3, 'Lee'],
        [3, 'Lee', 2],
      ],
    },
  ],
  [],
)
assert.equal(eng.hits.length, 5)
eng.groups[0].pick = 'xiaomei'
assert.equal(
  parseScript(withRoles(en, roleLinks(eng))).speechText,
  'Lee spots Lee in the reflection. Have you seen Lee? I mean my twin.',
)
assert.equal(readStoryRoles(en, [{ name: 'Lee', mentions: [[8, 'never']] }], []).incomplete, true)
assert.equal(readStoryRoles('水流进水池。', [], []).hits.length, 0)
const clash = readStoryRoles(
  '动作：他低头。',
  [
    { name: '一', mentions: [[1, '他']] },
    { name: '二', mentions: [[1, '他']] },
  ],
  [],
)
assert.equal(clash.hits[0].group, -1)
const labels = readStoryRoles('主角：听见了吗？\n配角：我听见了。\n主角：我们去看看。', undefined, [])
assert.deepEqual(
  labels.hits.map((h) => h.group),
  [0, 1, 0],
)
assert.equal(labels.incomplete, true)
assert.equal(
  readStoryRoles('旁白：他想起了那句话。\n主角：帮我给@小美捎个口信吧。', [], []).hits.some((h) => h.manual),
  false,
)
assert.equal(retainPicks(readStoryRoles(manual, [], []), pre).groups[0].pick, 'ajie')
const bracket = '【动作】领队停下脚步。\n【领队】我们原路返回。\n领队：快点。'
const alias = readStoryRoles(
  bracket,
  [
    {
      name: '导游',
      mentions: [
        [1, '领队'],
        [2, '领队'],
      ],
    },
  ],
  [],
)
assert.equal(alias.hits.length, 3)
alias.groups[0].pick = 'ajie'
assert.equal(parseScript(withRoles(bracket, roleLinks(alias))).speechText, '我们原路返回。快点。')
assert.equal(
  parseScript(withRoles("June's boots are wet.", [[0, 4, 'teacher']])).speechText,
  "June's boots are wet.",
)
const data = {
  engine: 'fast',
  text: script,
  roleLinks: links,
  casting: {},
  characterVersion: 1,
  delivery: 'auto',
  writingId: first.id,
}
let seen = false
await create(
  f.db,
  context,
  request(data),
  true,
  async (input) => {
    assert.equal(input.text, parsed.text)
    assert.deepEqual(
      input.speechPlan.casting.identities.roster.map((p) => p.id),
      ['teacher', personal.id],
    )
    assert.equal(input.speechPlan.roleLinks, undefined)
    seen = true
    return { id: crypto.randomUUID(), created: false, state: 'prepared' }
  },
  custom,
)
assert(seen)
await assert.rejects(create(f.db, context, request(data), true), /invalid_roles/)
const key = crypto.randomUUID()
const job = await create(f.db, context, request(data, key), true, undefined, custom)
assert.equal(job.created, true)
const row = f.sqlite.prepare('SELECT original_script,script,speech_plan FROM sm_revisions').get()
assert.equal(row.original_script, script)
assert.equal(row.script, parsed.text)
assert.deepEqual(JSON.parse(row.speech_plan).roleLinks, links)
assert.equal((await create(f.db, context, request(data, key), true, undefined, custom)).created, false)
await assert.rejects(
  create(f.db, context, request({ ...data, roleLinks: links.slice(1) }, key), true, undefined, custom),
  /idempotency_conflict/,
)
if (process.argv.includes('--speech')) {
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
    scope: context,
    env: testEnv,
    custom,
    bucket: { put: async (k, v) => cache.set(k, v) },
  }
  const people = { teacher: 'teacher', [personal.id]: personal.id }
  globalThis.fetch = async (url, init) => {
    assert.equal(url, 'https://api.deepseek.com/chat/completions')
    windows = JSON.parse(JSON.parse(init.body).messages[1].content).windows
    const shots = windows.map(({windowId}, i) => ({
      windowId,
      cast: Object.keys(people),
      frame: 'interior ' + i,
      motion: 'slow pan',
    }))
    const content = JSON.stringify({ world: 'museum', shots })
    return Response.json({ choices: [{ message: { content } }] })
  }
  try {
    const resp = await guided(ctx, 'plan', request({ ...data, people }))
    const board = await resp.json()
    const captions = board.captions
      .map((c) => c.text)
      .join('')
      .replace(/[^\u4e00-\u9fff]/g, '')
    assert.equal(captions, parsed.speechText.replace(/[^\u4e00-\u9fff]/g, ''))
    assert.equal(windows.length, 6)
    const beats = windows.flatMap((w) => w.beats)
    const visual = beats.flatMap((b) => b.visualTags ?? []).map((t) => t.id)
    assert.deepEqual(visual, ['teacher', personal.id])
    for (const id of Object.keys(people)) {
      assert(beats.some((b) => b.speakerId === id))
      assert(beats.some((b) => b.role === 'silent' && b.references.includes(id)))
    }
    const saved = JSON.parse([...cache].find(([k]) => k.endsWith('/data.json'))[1])
    assert.deepEqual(saved.source.roleLinks, links)
    console.log(
      'PASS guided: local voice, ' +
        captions.length +
        ' spoken characters, ' +
        board.captions.length +
        ' caption lines, ' +
        windows.length +
        ' windows, visual tags, silent actions, both speakers, stored links.',
    )
  } finally {
    globalThis.fetch = loopback
  }
}
f.sqlite.close()
console.log(
  'PASS: topic + original (2 mocked calls), deduplication, mentions, pronoun, edits, manual @, bilingual speech, ownership, guided input and stored revision.',
)
