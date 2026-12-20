import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { applyAppearances, looksAt, appearanceAliases } from '../src/stickman/appearances.ts'
import { readFile } from 'node:fs/promises'
import { fixture, seedIdentity, origin } from '../commerce/tests/fixture.ts'
import { buildLocalGrantSimulation } from '../commerce/local.mjs'
import { parseScript } from '../src/stickman/script.ts'
import {
  readStoryRoles,
  withRoles,
  roleLinks,
  editRoles,
  retainPicks,
  rolesFromLinks,
} from '../src/stickman/storyRoles.ts'
import { create } from '../src/stickman/create.ts'
import { guided } from '../src/stickman/guided.ts'
import { endpoint, model as imageModel, size } from '../src/stickman/images.ts'
import { model, script, personal } from './inline-story-sample.mjs'
const custom = [personal]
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
const fresh = () => readStoryRoles(script, model.roles, [], custom)
const map = fresh()
assert.equal(map.hits.length, 3)
map.groups[0].pick = 'xiaomei'
map.hits[1].look = personal.id
map.hits[1].added = true
const links = roleLinks(map)
assert.deepEqual(roleLinks(rolesFromLinks(script, links)), links)
assert.deepEqual(roleLinks(retainPicks(fresh(), map)), links)
assert.equal(roleLinks(editRoles(map, script, '\n' + script, custom))[1][3], personal.id)
assert.throws(() => withRoles(script, links, []), /invalid_roles/)
assert.throws(
  () =>
    appearanceAliases([
      [0, 1, 'ajie', 'teacher'],
      [3, 4, 'teacher'],
    ]),
  /guide_duplicate/,
)
const alternateText =
  '旁白：旅人来到渡口，雨越下越大。换上雨衣之后，旅人扛起了背包。\n动作：旅人朝对岸挥手。\n旅人：船长，我们还来得及吗？'
const refs = [...alternateText.matchAll(/旅人/g)].map(({ index }, n) => [
  index,
  index + 2,
  'ajie',
  ...(n === 1 || n === 2 ? ['teacher'] : []),
])
const other = alternateText.indexOf('船长')
refs.push([other, other + 2, 'boss'])
const alt = withRoles(alternateText, refs)
const parsedAlt = parseScript(alt, true, undefined, [], true)
assert.equal(
  parsedAlt.speechText,
  '旅人来到渡口，雨越下越大。换上雨衣之后，旅人扛起了背包。船长，我们还来得及吗？',
)
applyAppearances(parsedAlt.identities, alternateText, alt, refs, [])
const marks = parsedAlt.identities.appearances.marks
assert(marks[1].i > marks[0].i)
assert.deepEqual(
  marks.map((m) => looksAt(parsedAlt.identities, m.i, m.j).looks.ajie),
  ['ajie', 'teacher', 'teacher', 'ajie'],
)
assert.equal(looksAt(parsedAlt.identities, 0, marks[1].j).conflicts, 1)
const bound = withRoles(script, links, custom)
const cn = parseScript(bound, true, undefined, custom, true)
const sequence = cn.identities.spans.flatMap((s) => (s.speakerId ? [s.speakerId] : []))
assert.deepEqual(sequence, ['xiaomei', 'xiaomei', 'xiaomei'])
const data = {
  engine: 'fast',
  text: script,
  roleLinks: links,
  casting: {},
  characterVersion: 1,
  delivery: 'auto',
}
await create(
  f.db,
  scope,
  request(data),
  true,
  async (input) => {
    const ids = input.speechPlan.casting.identities
    assert.equal(ids.roster.length, 1)
    assert.deepEqual(
      ids.appearances.marks.map((m) => m.image),
      ['xiaomei', personal.id, 'xiaomei'],
    )
    assert.deepEqual(
      ids.appearances.marks.map((m) => [m.i, m.j]),
      ids.spans.filter((s) => s.speakerId).map((s) => [s.i, s.j]),
    )
    return { id: crypto.randomUUID(), created: false, state: 'prepared' }
  },
  custom,
)
console.log('PASS draft, private image scope, stable actor, edit, reanalysis and saved links.')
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

  const people = { xiaomei: 'xiaomei', [personal.id]: personal.id }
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
    assert.equal(voices.size, 1)
    assert.deepEqual(board.aliases, { [personal.id]: 'xiaomei' })
    const changed = windows.map((w) => w.looks.xiaomei === personal.id)
    assert(changed.includes(true) && !changed[0] && !changed[5])
    assert.deepEqual(
      board.shots.map((shot) => shot.cast),
      changed.map((local) => [local ? personal.id : 'xiaomei']),
    )
    console.log(
      'PASS six windows, stable voice and corrected cast',
      board.shots.map((shot) => shot.cast[0]),
    )
    const savedBoard = JSON.parse([...cache].find(([k]) => k.endsWith('/data.json'))[1])
    assert.equal(savedBoard.source.text, payload.text)
    assert.deepEqual(savedBoard.source.roleLinks, payload.roleLinks)
    // Distinct local PNG files stand in for the user's private and shared portraits.
    const normal = await readFile('public/characters/v1/xiaomei.png')
    const variant = await readFile('public/characters/v1/teacher.png')
    cache.set('accounts/' + scope.accountId + '/portraits/' + personal.id + '.png', variant)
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
    const attached = []
    globalThis.fetch = async (url, init) => {
      assert.equal(url, endpoint + '/images/edits')
      const files = init.body.getAll('image')
      assert.equal(files.length, 1)
      const bytes = Buffer.from(await files[0].arrayBuffer())
      const id = bytes.equals(normal) ? 'xiaomei' : bytes.equals(variant) ? personal.id : null
      assert(id)
      assert(init.body.get('prompt').includes('Reference image 1 = ' + id))
      attached.push(id)
      return Response.json({ data: [{ b64_json: blank.toString('base64') }] })
    }
    await assert.rejects(
      guided(
        ctx,
        'frame',
        request({ id: board.id, index: 0, cast: ['xiaomei', personal.id], frame: 'stage' }),
      ),
      /guide_invalid/,
    )
    const choices = []
    for (const [index, { cast, frame, motion }] of board.shots.entries()) {
      const item = await (await guided(ctx, 'frame', request({ id: board.id, index, cast, frame }))).json()
      choices.push({ id: item.id, motion })
    }
    assert.deepEqual(
      attached,
      changed.map((local) => (local ? personal.id : 'xiaomei')),
    )
    await guided(ctx, 'confirm', request({ id: board.id, choices }))
    const savedPlan = JSON.parse(
      f.sqlite.prepare('select speech_plan from sm_revisions where speech_plan is not null limit 1').get()
        .speech_plan,
    )
    assert.deepEqual(savedPlan.roleLinks, payload.roleLinks)
    console.log(
      'PASS private and shared portrait bytes for all six mocked image calls, approval and saved variants.',
    )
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
await testVoice(data, cn, ['xiaomei'], sequence)
f.sqlite.close()
