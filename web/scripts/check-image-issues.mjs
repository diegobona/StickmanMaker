import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fixture, seedIdentity, origin } from '../commerce/tests/fixture.ts'
import { guided, guideRoot } from '../src/stickman/guided.ts'
import { library } from '../src/stickman/library.ts'
import { keyframe } from '../src/stickman/keyframes.ts'
import { endpoint, model, size } from '../src/stickman/images.ts'
import { imageMessages } from '../src/stickman/imageMessages.ts'

// All requests stay in this process. Fixture headers exercise our format and dimension checks.
function png(w = 941, h = 1672, length = 64) {
  const b = Buffer.alloc(length)
  b.write('89504e470d0a1a0a0000000d49484452', 0, 'hex')
  b.writeUInt32BE(w, 16)
  b.writeUInt32BE(h, 20)
  b.write('IEND', length - 8)
  return b
}
const picture = (data = png()) => Response.json({ data: [{ b64_json: data.toString('base64') }] })
const cdn = (url = 'https://apioss15.sydney-ai.com/a?signature=FAKE_SIG') =>
  Response.json({ data: [{ url }] })
const denial = (status, code, message = 'failed', headers = {}) =>
  Response.json({ error: { code, type: 'invalid_request_error', message } }, { status, headers })
const frame = { references: [], prompt: 'independent test' }
const failures = [
  ['image_rejected', () => denial(400, 'bad_request')],
  [
    'image_policy',
    () => denial(400, 'invalid_request_error', 'Request rejected as a result of our safety system.'),
  ],
  ['image_service', () => denial(503, null, 'Content filter currently unavailable')],
  ['image_response', () => Response.json({ data: [{}] })],
  ['image_policy', () => denial(400, 'content_policy_violation')],
  ['image_policy', () => denial(400, null, 'Your request was rejected by our safety system.')],
  ['image_policy', () => denial(200, 'moderation_blocked')],
  ['image_policy', () => denial(400, null, '未通过内容审核')],
  ['image_parameter', () => denial(422, 'invalid_size')],
  ['image_request_size', () => denial(413)],
  ['image_access', () => denial(401)],
  ['image_balance', () => denial(403, 'insufficient_quota')],
  ['image_busy', () => denial(429)],
  ['image_service', () => new Response('upstream', { status: 503 })],
  [
    'image_timeout',
    () => {
      throw new DOMException('test', 'TimeoutError')
    },
  ],
  [
    'image_network',
    () => {
      throw Error('test')
    },
  ],
  ['image_response', () => Response.json({ data: [] })],
  ['image_response', () => Response.json({ data: [{ b64_json: '!' }] })],
  ['image_response', () => new Response('no json')],
  ['image_origin', () => cdn('https://other.example.invalid/img?sig=FAKE_SIG')],
  ['image_dimensions', () => picture(png(1672, 941))],
  ['image_format', () => picture(Buffer.from('PNG'))],
  ['image_size', () => picture(png(941, 1672, 5242881))],
]
for (const [code, response] of failures) {
  const evidence = {}
  let posts = 0
  await assert.rejects(
    keyframe(
      'mock',
      frame,
      async (_, opts) => {
        assert.equal(opts.method, 'POST')
        posts++
        return response()
      },
      evidence,
    ),
    { code },
  )
  assert.equal(posts, 1)
  assert(imageMessages[code])
  if (code === 'image_dimensions') assert.equal(evidence.width, 1672)
}
for (const [first, last, want] of [
  [503, 200, 2],
  [503, 503, 2],
  [0, 200, 2],
  [403, 403, 1],
  [429, 429, 1],
]) {
  const evidence = {},
    verbs = []
  const run = keyframe(
    'offline',
    frame,
    async (_url, req) => {
      verbs.push(req.method)
      if (req.method === 'POST') return cdn()
      assert.equal(req.credentials, 'omit')
      assert(!req.headers)
      const status = verbs.length === 2 ? first : last
      if (!status) throw Error('network')
      return new Response(png(942), { status, headers: status === 429 ? { 'Retry-After': '30' } : {} })
    },
    evidence,
  )
  if (last === 200) assert.equal((await run).length, 64)
  else await assert.rejects(run, { code: 'image_download' })
  assert.deepEqual(verbs, ['POST', ...Array(want).fill('GET')])
  assert.equal(evidence.downloads, want)
  assert(!JSON.stringify(evidence).includes('FAKE_SIG'))
}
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
const { context: scope } = await seedIdentity(f.sqlite, 'image-test')
const request = (data, id) =>
  new Request(origin, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': id },
    body: JSON.stringify(data),
  })
const map = new Map()
const env = {
  STICKMAN_LLM_ENABLED: 'true',
  STICKMAN_LLM_BASE_URL: 'https://api.deepseek.com',
  STICKMAN_LLM_MODEL: 'deepseek-flash',
  STICKMAN_LLM_API_KEY: 'mock',
  STICKMAN_IMAGE_ENABLED: 'true',
  STICKMAN_IMAGE_BASE_URL: endpoint,
  STICKMAN_IMAGE_MODEL: model,
  STICKMAN_IMAGE_SIZE: size,
  STICKMAN_IMAGE_API_KEY: 'mock',
  STICKMAN_VIDEO_ENABLED: 'true',
  STICKMAN_VIDEO_API_KEY: 'mock',
  ASSETS: { fetch: async () => new Response(png(1024, 1536)) },
}
const board = {
  id: crypto.randomUUID(),
  people: { doctor: 'doctor' },
  world: 'indoor stage',
  shots: [{}, {}],
}
const root = (id) => guideRoot(scope.accountId, id)
map.set(root(board.id) + 'data.json', JSON.stringify(board))
f.sqlite
  .prepare("insert into sm_guided(account_id,actor,id,kind,hash,status) values(?,?,?,'board','hash','ready')")
  .run(scope.accountId, scope.userId, board.id)
let posts = 0
const denied = () =>
  denial(
    400,
    'invalid_request_error',
    'Your request was rejected by our safety system. sk-FAKE_SECRET https://bad.example/FAKE_SIG PRIVATE_TEXT',
    { 'x-request-id': 'req-trial-47' },
  )
const ctx = {
  db: f.db,
  scope,
  env,
  bucket: {
    put: async (k, v) => map.set(k, v),
    get: async (k) => (map.has(k) ? new Response(map.get(k)) : null),
    head: async (k) => map.has(k),
  },
  send: async (url, init) => {
    assert.equal(url, endpoint + '/images/edits')
    assert.equal(init.body.getAll('image').length, 1)
    posts++
    return posts === 1 ? picture() : denied()
  },
}
const data = { id: board.id, index: 1, cast: ['doctor'], frame: 'PRIVATE_TEXT' }
const draw = (key, obj = data, c = ctx) => guided(c, 'frame', request(obj, key))
const old = crypto.randomUUID()
await draw(old)
await draw(old)
assert.equal(posts, 1)
const key = crypto.randomUUID()
for (let n = 0; n < 2; n++) {
  await assert.rejects(draw(key), (e) => e.code === 'image_policy' && e.evidence.request === 'req-trial-47')
}
assert.equal(posts, 2)
const report = JSON.parse(await ctx.bucket.get(root(key) + 'image-report.json').then((r) => r.text()))
assert.deepEqual(
  [report.shot, report.http, report.providerCode, report.reason, report.code],
  [2, 400, 'invalid_request_error', 'explicit_moderation', 'image_policy'],
)
assert(!/FAKE_|PRIVATE_TEXT|https:/.test(JSON.stringify(report)))
assert(map.has(root(old) + 'frame'))
assert(!map.has(root(key) + 'frame'))
assert.equal(f.sqlite.prepare('select status from sm_guided where id=?').get(key).status, 'image_policy')
await assert.rejects(draw(key, { ...data, index: 0 }), { code: 'idempotency_conflict' })
await assert.rejects(draw(old, data, { ...ctx, scope: { ...scope, userId: 'different' } }), {
  code: 'guide_missing',
})
await assert.rejects(draw(crypto.randomUUID(), data, { ...ctx, env: { ...env, ASSETS: undefined } }), {
  code: 'image_reference',
})
assert.equal(posts, 2)
const storage = crypto.randomUUID()
await assert.rejects(
  draw(storage, data, {
    ...ctx,
    send: async () => picture(),
    bucket: {
      ...ctx.bucket,
      put: async (k, v) => {
        if (k.endsWith('/frame')) throw Error('write')
        return ctx.bucket.put(k, v)
      },
    },
  }),
  { code: 'image_storage' },
)
const role = crypto.randomUUID()
for (let i = 0; i < 2; i++) {
  await assert.rejects(
    library(ctx, 'generate', request({ description: 'a pianist' }, role), async () => {
      posts++
      return denial(400, 'invalid_parameter')
    }),
    { code: 'image_parameter' },
  )
}
assert.equal(posts, 3)
assert.equal(f.sqlite.prepare('select count(*) as n from sm_jobs').get().n, 0)
f.sqlite.close()
console.log(
  'PASS',
  failures.length,
  'image failures, 5 CDN scenarios, redacted private diagnostics, stale/repeated requests, reference and storage errors, old frame, role creation, zero video jobs.',
)
