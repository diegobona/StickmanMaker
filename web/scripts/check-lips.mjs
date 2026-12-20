// No API credentials or network. Exercise the confirmed-frame and one-click transports.
import assert from 'node:assert/strict'
import { fastFilm, fastRequest } from '../src/stickman/fast.ts'
import { guideWav, mouthCues, voiceSamples } from '../src/stickman/lipSync.ts'
import { endpoint, model, size } from '../src/stickman/images.ts'

const roles = [
  'narrator',
  'lead',
  'guest',
  'actor',
  'actorThought',
  'off',
  'device',
  'silent',
  'actor',
  'guestThought',
  'thought',
]
const people = ['', 'a', 'b', 'c', 'c', 'a', '', '', 'a', 'b', 'a']
const take = {
  words: roles.map((word, i) => ({ word, a: i + 0.1, b: i + 0.9 })),
  deliveryTrack: { turns: roles.map((role, i) => ({ role, speakerId: people[i], i, j: i + 1 })) },
  speechPlan: {
    casting: {
      identities: {
        roster: ['a', 'b', 'c'].map((id, i) => ({ id, name: 'player' + i, design: 'hat' + i })),
        appearances: {
          marks: [{ actor: 'a', image: 'blue' }],
          profiles: [{ id: 'blue', design: 'blue coat' }],
        },
      },
    },
  },
}
const shots = [
  {
    at: 0,
    end: 4,
    cast: ['c', 'blue', 'b'],
    faceHints: ['scarf', 'raincoat', 'glasses'],
    frame: 'player0 in center',
    motion: 'hold',
  },
  { at: 4, end: 8, cast: ['a', 'b', 'c'], frame: 'all three', motion: 'look up' },
  { at: 8, end: 11, cast: ['b', 'c'], frame: 'two listeners', motion: 'pan' },
]
const cues = mouthCues(take, shots[0])
assert.deepEqual(
  cues.map((c) => c.index),
  [1, 2, 0],
)
assert.deepEqual(mouthCues(take, shots[1]), [])
assert.deepEqual(mouthCues(take, shots[2]), [])
const overlap = {
  ...take,
  words: [{ word: 'abc', a: 1.8, b: 2.7 }],
  deliveryTrack: { turns: [{ role: 'lead', speakerId: 'a', i: 0, j: 1 }] },
}
assert.equal(mouthCues(overlap, { at: 0, end: 2, cast: ['a'] })[0].to, 2)
assert.equal(mouthCues(overlap, { at: 2, end: 5, cast: ['a'] })[0].from, 0)
const samples = new Uint8Array(11 * 96000).fill(9)
const voice = guideWav(samples, { at: 0, end: 11 }, [{ from: 0, to: 11 }])
assert.throws(() => voiceSamples(voice, 10), /video_guide/)
const img = Buffer.alloc(64)
img.write('89504e470d0a1a0a0000000d49484452', 0, 'hex')
img.writeUInt32BE(941, 16)
img.writeUInt32BE(1672, 20)
img.write('IEND', 56)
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
const req = JSON.parse(
  await fastRequest(img, 'rest', 4, 0, ['x'], new Map([['x', new Blob(['id'])]]), new Map([['x', 'hat']]), {
    audio: { asset_id: 'example' },
    direction: 'sync',
  }),
)
assert(!req.reference_images && req.audio_guide.asset_id === 'example')
const approved = { world: 'day', mood: 'bright', info: { ms: 1 }, image: async () => img, shots }
for (const mode of ['success', 'bad-upload', 'bad-price']) {
  const quoted = new Map()
  let puts = 0,
    deletes = 0,
    paid = 0,
    final
  const price = (n) => ({ currency: 'CNY', amount_micros: n * 20000 })
  const send = async (url, init) => {
    if (url.endsWith('/assets/uploads')) {
      assert.equal(JSON.parse(init.body).contentType, 'audio/wav')
      return Response.json({ asset: { id: 'a1' }, upload: { url: 'https://upload.invalid/temp' } })
    }
    if (url === 'https://upload.invalid/temp') {
      puts++
      assert.equal(init.method, 'PUT')
      assert(!init.headers?.Authorization)
      const pcm = voiceSamples(init.body, 4)
      assert(pcm.slice(0, 1.1 * 96000).every((v) => !v))
      assert.equal(pcm[1.5 * 96000], 9)
      assert.equal(pcm[2 * 96000], 0)
      assert.equal(pcm[3.5 * 96000], 9)
      return new Response(null, { status: mode === 'bad-upload' ? 403 : 200 })
    }
    if (url.endsWith('/assets/a1/complete')) return Response.json({ asset: { id: 'a1', status: 'ready' } })
    if (url.endsWith('/assets/a1') && init.method === 'DELETE') {
      deletes++
      return new Response(null, { status: 204 })
    }
    if (url.startsWith('https://v.vgenv.com/')) return new Response('mock video')
    const body = JSON.parse(init.body)
    const i = body.seed - 283701
    assert(body.prompt.length <= 2000)
    if (!i) {
      assert.deepEqual(body.audio_guide, { asset_id: 'a1' })
      assert(!body.reference_images)
      assert.match(body.prompt, /B=blue player0 raincoat/)
      assert.match(body.prompt, /B 1.10-1.90, C 2.10-2.90, A 3.10-3.90/)
      assert(!body.prompt.includes('No voice'))
    } else {
      assert(!body.audio_guide)
      assert.match(body.prompt, /mouths closed/)
    }
    if (url.endsWith('/quote')) {
      quoted.set(i, init.body)
      return Response.json({ price: price(mode === 'bad-price' ? 99 : body.duration) })
    }
    assert.equal(quoted.get(i), init.body)
    assert.equal(quoted.size, 3)
    paid++
    return Response.json({
      id: 'clip' + i,
      status: 'succeeded',
      price: price(body.duration),
      output: { url: 'https://v.vgenv.com/' + i },
    })
  }
  const run = fastFilm(
    {
      env,
      send,
      id: 'offline',
      checkpoint: async () => {},
      call: async (name, _method, bytes) => {
        if (name === 'input.json') return Response.json(take)
        if (name === 'voice.wav') return new Response(voice)
        if (name === 'fast.json') final = JSON.parse(new TextDecoder().decode(bytes))
        return new Response()
      },
    },
    11,
    approved,
  )
  if (mode === 'success') {
    await run
    assert.deepEqual(
      final.shots.map((s) => s.audioGuided),
      [true, false, false],
    )
    assert.equal(paid, 3)
  } else {
    await assert.rejects(run, mode === 'bad-upload' ? /video_guide/ : /video_price/)
    assert.equal(paid, 0)
  }
  assert.equal(puts, 1)
  assert.equal(deletes, 1)
}
console.log(
  'PASS three voices, costume and local portrait, hidden speaker, non-dialogue, cuts, guide exclusivity, upload, quote, submit and cleanup',
)
