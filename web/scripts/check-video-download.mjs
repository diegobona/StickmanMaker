import assert from 'node:assert/strict'
import { openClip } from '../src/stickman/videoDownload.ts'
import { fastFilm } from '../src/stickman/fast.ts'
import { endpoint, model, size } from '../src/stickman/images.ts'

const cdn = 'https://v.vgenv.com/clip'
const store = 'https://vgenv-prod-gpu-hangzhou.oss-cn-hangzhou.aliyuncs.com'
const response = () => new Response('0000ftyp00000000')
const redirect = (location) => new Response(null, { status: 302, headers: { location } })
for (const url of [
  'https://untrusted.example/file',
  store + '.example/test',
  'http://v.vgenv.com/foo',
  'https://user@v.vgenv.com/example',
]) {
  let reads = 0
  await assert.rejects(
    openClip(async () => {
      reads++
      return redirect(url)
    }, cdn),
    /video_download/,
  )
  assert.equal(reads, 1)
}
let attempts = 0
await openClip(async (url, init) => {
  assert.equal(url, cdn)
  assert.equal(init.method, 'GET')
  if (++attempts === 1) return new Response(null, { status: 503 })
  return response()
}, cdn)
assert.equal(attempts, 2)
const blank = Buffer.alloc(64)
blank.write('89504e470d0a1a0a0000000d49484452', 0, 'hex')
blank.writeUInt32BE(941, 16)
blank.writeUInt32BE(1672, 20)
blank.write('IEND', 56)
const env = {
  STICKMAN_IMAGE_ENABLED: 'true',
  STICKMAN_IMAGE_MODEL: model,
  STICKMAN_IMAGE_SIZE: size,
  STICKMAN_IMAGE_BASE_URL: endpoint,
  STICKMAN_IMAGE_API_KEY: 'mock',
  STICKMAN_VIDEO_ENABLED: 'true',
  STICKMAN_VIDEO_API_KEY: 'mock',
  STICKMAN_LLM_ENABLED: 'true',
  STICKMAN_LLM_API_KEY: 'mock',
  STICKMAN_LLM_BASE_URL: 'https://api.deepseek.com',
  STICKMAN_LLM_MODEL: 'deepseek-flash',
}
for (const blocked of [false, true]) {
  const receipts = new Map(),
    files = new Set()
  let submits = 0,
    polled = 0
  const price = { currency: 'CNY', amount_micros: 100000 }
  const approved = {
    world: 'dusk',
    mood: 'bright',
    info: { ms: 0 },
    image: async () => blank,
    shots: [0, 1].map((i) => ({ frame: 'sea', motion: 'pan', at: i * 5, end: i * 5 + 5, cast: [] })),
  }
  const job = fastFilm(
    {
      id: 'mock',
      env,
      checkpoint: async () => {},
      rememberClip: async (i, ticket) => {
        receipts.set(i, ticket)
      },
      call: async (name) => {
        if (name === 'input.json') return Response.json({ words: [], deliveryTrack: { turns: [] } })
        files.add(name)
        return new Response()
      },
      send: async (url, options) => {
        if (url.startsWith('https://api.vgenv.com/v4/videos')) {
          if (url.endsWith('/quote')) return Response.json({ price })
          if (options.method === 'POST') {
            submits++
            const i = JSON.parse(options.body).seed - 283701
            return Response.json({
              price,
              id: 'id' + i,
              status: i ? 'queued' : 'succeeded',
              output: { url: cdn },
            })
          }
          assert(url.endsWith('/id1'))
          polled++
          return Response.json({ id: 'id1', price, status: 'succeeded', output: { url: cdn + '-other' } })
        }
        assert.equal(options.method, 'GET')
        assert.equal(options.credentials, 'omit')
        assert.equal(options.redirect, 'manual')
        assert(!options.headers)
        if (url === cdn)
          return redirect(blocked ? 'https://untrusted.example/file' : store + '/file?signature=mock')
        assert([cdn + '-other', store + '/file?signature=mock'].includes(url))
        return response()
      },
    },
    10,
    approved,
  )
  if (blocked) await assert.rejects(job, /video_download/)
  else {
    await job
    assert(files.has('clip-0.mp4'))
    assert(files.has('fast.json'))
  }
  assert.equal(polled, 1)
  assert.equal(submits, 2)
  assert.equal(receipts.get(0), 'id0')
  assert.equal(receipts.get(1), 'id1')
  assert(files.has('clip-1.mp4'))
}
console.log(
  'PASS video redirect, blocked targets, temporary failure, continued polling, private receipts and no resubmission',
)
