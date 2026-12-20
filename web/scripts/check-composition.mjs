// Entirely offline. Capture both TuZi request shapes and the director's instructions.
import assert from 'node:assert/strict'
import { composition, openingView } from '../src/stickman/composition.ts'
import { directFast, fastRequest, style } from '../src/stickman/fast.ts'
import { imageCast } from '../src/stickman/imageCast.ts'
import { keyframe, frameRequest } from '../src/stickman/keyframes.ts'
import { endpoint, model, size } from '../src/stickman/images.ts'
import { registry } from '../src/stickman/identities.ts'

assert.equal(model, 'gpt-image-2.6-1k')
const env = {
  STICKMAN_LLM_ENABLED: 'true',
  STICKMAN_LLM_BASE_URL: 'https://api.deepseek.com',
  STICKMAN_LLM_API_KEY: 'offline',
  STICKMAN_LLM_MODEL: 'deepseek-flash',
}
const take = {
  words: Array.from({ length: 30 }, (_, i) => ({ a: i, b: i + 0.75, word: 'x' })),
  cast: { spec: {} },
  deliveryTrack: { unit: 'word', turns: [{ i: 0, j: 30, role: 'narrator' }] },
  speechPlan: { casting: { identities: { roster: [registry.get('ajie')], spans: [] } } },
}
const directed = await directFast(take, env, 30, undefined, async (_, init) => {
  const [system, data] = JSON.parse(init.body).messages
  assert.match(system.content, /single camera exposure/)
  const shots = JSON.parse(data.content).windows.map(({ windowId }) => ({
    windowId,
    cast: ['ajie', 'ajie'],
    frame: '上下分屏：上半屏：阿杰在码头；下半屏：阿杰在花园',
    motion: 'Walk to the boat.',
  }))
  return Response.json({ choices: [{ message: { content: JSON.stringify({ world: 'dusk', shots }) } }] })
})
for (const shot of directed.shots) {
  assert.equal(shot.frame, '阿杰在码头')
  assert.deepEqual(shot.cast, ['ajie'])
}
assert.equal(openingView('Split-screen: left panel: bus stop; right panel: café'), 'bus stop')
assert.equal(
  openingView('Two dancers on the left and right of a blue piano.'),
  'Two dancers on the left and right of a blue piano.',
)
assert.match(composition('', '人群围观', 1), /anonymous distant silhouettes/)
const cast = ['role-1-look-1', 'role-2']
const portraits = ['teacher', 'teacher']
const { designs, neutral } = imageCast(
  cast,
  portraits,
  { 'role-1': 'ajie', 'role-1-look-1': 'teacher', 'role-2': 'teacher' },
  { 'role-1-look-1': 'role-1' },
  [],
  undefined,
  { 'role-1': '船长', 'role-2': '水手' },
)
assert.equal(neutral('船长@阿杰与水手'), 'Figure 1与Figure 2')
function png(w, h, n) {
  const bytes = Buffer.alloc(64)
  bytes.write('89504e470d0a1a0a0000000d49484452', 0, 'hex')
  bytes.writeUInt32BE(w, 16)
  bytes.writeUInt32BE(h, 20)
  bytes[32] = n
  bytes.write('IEND', 56)
  return bytes
}
const input = png(1080, 1920, 1)
const result = png(1008, 1792, 2)
const image = (bytes) => ({ b64_json: bytes.toString('base64') })
const request = frameRequest(
  cast,
  new Map([['teacher', new Blob([input])]]),
  designs,
  {
    style,
    world: neutral('青色晨雾。船长在别处。'),
    frame: neutral('船长与水手在甲板，切到阳台'),
  },
  portraits,
)
let posts = 0
const bytes = await keyframe('mock', request, async (url, { body }) => {
  posts++
  assert.equal(url, endpoint + '/images/edits')
  assert.equal(body.get('model'), model)
  assert.equal(body.get('n'), '1')
  assert.equal(body.get('size'), size)
  assert.equal(body.getAll('image').length, 2)
  assert.match(body.get('prompt'), /Exactly 2 featured people/)
  assert.match(body.get('prompt'), /Figure 1与Figure 2在甲板/)
  assert.doesNotMatch(body.get('prompt'), /阳台|别处/)
  return Response.json({ data: [image(input), image(png(1920, 1080, 3)), image(result)] })
})
assert.equal(posts, 1)
assert(result.equals(bytes))
await fastRequest(bytes, 'A slow tilt.', 5, 0, [], new Map(), new Map())
await assert.rejects(
  keyframe('mock', request, async () => Response.json({ data: [image(input)] })),
  { code: 'image_response' },
)
const empty = frameRequest([], new Map(), new Map(), { style, world: '', frame: 'A compass on a table.' })
await keyframe('mock', empty, async (url, { body }) => {
  const json = JSON.parse(body)
  assert.equal(url, endpoint + '/images/generations')
  assert.equal(json.model, model)
  assert.equal(json.n, 1)
  assert.match(json.prompt, /No people/)
  return Response.json({ data: [image(result)] })
})
console.log(
  'PASS director, single view, cast identity, shared portrait, inserts, 2.6 requests, multiple results and video input',
)
