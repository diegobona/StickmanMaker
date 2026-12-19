// Deterministic fault injection. Same job runner and Commerce SQL triggers as the local Worker.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fixture, seedIdentity, origin } from '../commerce/tests/fixture.ts'
import { buildLocalGrantSimulation } from '../commerce/local.mjs'
import { create } from '../src/stickman/create.ts'
import { processStickman, stickmanHttp, sweepJobs } from '../src/stickman/service.ts'
import { availableCredits } from '../src/commerce/tasks.ts'
const f = fixture()
for (const file of ['0009_stickman', '0010_local_generation', '0011_stages','0012_backdrops','0013_scene_library','0014_delivery', '0015_writing', '0016_speech_plan']) {
  f.sqlite.exec(await readFile('commerce/migrations/' + file + '.sql', 'utf8'))
}
const { context, cookie } = await seedIdentity(f.sqlite, 'recovery')
for (const s of buildLocalGrantSimulation({ units: 900, loginHash: 'hash-recovery' }).statements) {
  f.sqlite.prepare(s.sql).run(...s.params)
}
const text = (await readFile('../verification/scripts/phone.txt', 'utf8')).trim()
const key = crypto.randomUUID()
const accountRequest = () =>
  new Request(origin + '/api/stickman/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify({ text }),
  })
const [first, again] = await Promise.all([
  create(f.db, context, accountRequest()),
  create(f.db, context, accountRequest()),
])
assert.equal(first.id, again.id)
const ticket = { id: first.id, version: 1 }
const cache = new Map()
const put = async (key, v) => cache.set(key, new Uint8Array(await new Response(v).arrayBuffer()))
const stats = { speech: 0, render: 0, acks: 0, retries: 0, planner: 0 }
const recorded = JSON.parse(await readFile('../verification/semantic/requests/phone.json', 'utf8'))
recorded.beats = recorded.beats.map(beat => ({ ...beat, actor:'lead', recipient:'none', mode:'narration' }))
const realFetch = globalThis.fetch
globalThis.fetch = async (url, init) => {
  assert.equal(url, 'https://api.deepseek.com/chat/completions')
  assert.equal(init.headers.Authorization, 'Bearer offline-only')
  stats.planner++
  return Response.json({choices:[{message:{content:JSON.stringify({beats:recorded.beats})}}]})
}
let speechInput
let breakAfterSpeech = true,
  breakAfterFilm = true
const stub = {
  async fetch(req) {
    const name = new URL(req.url).pathname.split('/').pop()
    if (name === 'input.json' && req.method === 'PUT' && !speechInput) {
      const source = await req.text()
      assert(!source.includes('offline-only'))
      speechInput = JSON.parse(source)
      assert.equal(speechInput.storyboard, undefined)
      assert.equal(stats.planner, 0)
    }
    if (name === 'storyboard.json' && req.method === 'PUT') {
      assert.equal(stats.speech, 1)
      assert.deepEqual((await req.json()).beats, recorded.beats)
    }
    if (name === 'backdrops') return Response.json({requested:[],missing:[]})
    if (name === 'report.json') {
      const body=JSON.stringify({frames:900,seconds:30})
      return new Response(body,{headers:{'content-length':String(body.length)}})
    }
    if (name === 'speech') stats.speech++
    if (name === 'render') {
      if (breakAfterSpeech) {
        breakAfterSpeech = false
        throw Error('lost container after speech')
      }
      stats.render++
      return Response.json({ frames: 900, seconds: 30 })
    }
    const body = name === 'timeline.json' ? '{"shots":[{"scene":"clock","at":0,"end":30}]}' : 'test data'
    return new Response(body, { headers: { 'content-length': String(body.length) } })
  },
}
const sent = []
const env = {
  ...f.env,
  STICKMAN_VOICE: 'af_heart',
  STICKMAN_LLM_ENABLED: 'true',
  STICKMAN_LLM_API_KEY: 'offline-only',
  STICKMAN_LLM_MODEL: 'deepseek-flash',
  STICKMAN_LLM_BASE_URL: 'https://api.deepseek.com',
  STICKMAN_QUEUE: { send: async (msg) => sent.push(msg) },
  STICKMAN_RENDERER: { get: () => stub, idFromName: (s) => s },
  STICKMAN_BUCKET: {
    put,
    async delete(keys) {
      for (const key of keys) cache.delete(key)
    },
    async head(key) {
      if (breakAfterFilm) {
        breakAfterFilm = false
        throw Error('lost worker after film')
      }
      return { size: cache.get(key)?.length }
    },
    async get(key) {
      if (!cache.has(key)) return null
      return {
        size: cache.get(key).length,
        body: new Response(cache.get(key)).body,
        arrayBuffer: async () => cache.get(key).buffer,
        text: async () => new TextDecoder().decode(cache.get(key)),
      }
    },
  },
}
const consume = async (body, attempts) =>
  processStickman(
    {
      messages: [
        {
          body,
          attempts,
          ack() {
            stats.acks++
          },
          retry() {
            stats.retries++
          },
        },
      ],
    },
    env,
  )
const inspect = () =>
  f.sqlite.prepare('SELECT state,stage,audio_key,output_key FROM sm_jobs WHERE id=?').get(first.id)
const balance = async () => (await availableCredits(f.db, context)).units
assert.equal(await balance(), 870)
await consume({ ...ticket, url: 'untrusted' }, 1)
assert.equal(inspect().state, 'queued')
await consume(ticket, 1)
assert(inspect().audio_key)
assert.equal(inspect().state, 'queued')
// Simulate process death instead of the catch block: the previous worker still holds an expired lease.
f.sqlite.prepare("UPDATE sm_jobs SET state='rendering',lease_until=unixepoch()-1 WHERE id=?").run(first.id)
await sweepJobs(env)
assert.deepEqual(sent, [ticket])
await consume(sent[0], 2)
assert(inspect().output_key)
assert.equal(await balance(), 870)
await consume(ticket, 3)
await consume(ticket, 4)
assert.equal(inspect().state, 'ready')
assert.equal(stats.planner, 1)
assert(speechInput)
assert.equal(stats.speech, 1)
assert.equal(stats.render, 1)
assert.equal(stats.retries, 2)
assert.equal(await balance(), 870)
assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM starter_tasks WHERE state='spent'").get().n, 1)
const view = async (path) =>
  stickmanHttp(
    new Request(origin + path, { headers: { cookie, 'X-Account-Scope': context.accountId + ':0' } }),
    env,
  )
const detail = await (await view('/api/stickman/jobs/' + first.id)).json()
const signed = detail.links['film.mp4']
assert.equal((await view(signed)).status, 200)
const time = Date.now
try {
  Date.now = () => time() + 301000
  assert.equal((await view(signed)).status, 404)
} finally {
  Date.now = time
}
// Missing translation, unavailable provider or a lost initial lease must
// not trigger rendering, retry billing or a second model request.
for (const mode of ['missing','disabled','lease']) {
  const zh='我站在门口等朋友。她把书放在桌上。'.repeat(7)
  const job=await create(f.db,context,new Request(origin+'/api/stickman/create',{
    method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
    body:JSON.stringify({text:zh}),
  }))
  if(mode==='lease') f.sqlite.prepare('UPDATE sm_jobs SET tries=1 WHERE id=?').run(job.id)
  env.STICKMAN_LLM_ENABLED=mode==='disabled'?'false':'true'
  globalThis.fetch=async()=>{
    stats.planner++
    return Response.json({choices:[{message:{content:'{"lines":{"0":"Wait."}}'}}]})
  }
  const msg={id:job.id,version:1}
  await consume(msg,1)
  await consume(msg,2)
  const row=f.sqlite.prepare('SELECT state,error FROM sm_jobs WHERE id=?').get(job.id)
  assert.equal(row.state,'failed')
  assert.equal(row.error,mode==='missing'?'invalid_gloss':'gloss_unavailable')
  assert.equal(stats.planner,2)
  assert.equal(stats.speech,2)
  assert.equal(await balance(),870)
}
globalThis.fetch=realFetch
assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM starter_tasks WHERE state='released'").get().n,3)
console.log(
  'PASS: duplicate deliveries, interruptions, stale leases, one debit, signed URL expiry and three Mandarin releases before rendering',
  stats,
)
f.sqlite.close()
