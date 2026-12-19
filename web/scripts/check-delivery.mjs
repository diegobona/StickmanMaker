// Offline Worker -> actual loopback renderer -> Commerce triggers. No credentials.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { fixture, seedIdentity, origin } from '../commerce/tests/fixture.ts'
import { buildLocalGrantSimulation } from '../commerce/local.mjs'
import { create, validateText } from '../src/stickman/create.ts'
import { deliveryFor } from '../src/stickman/delivery.ts'
import { saveCast } from '../src/stickman/cast.ts'
import { processStickman } from '../src/stickman/service.ts'
import { availableCredits } from '../src/commerce/tasks.ts'
import catalog from '../renderer/story/cast.json' with { type: 'json' }
import { endpoint, model, propPrompt, size } from '../src/stickman/images.ts'

const root = resolve(process.argv[2] ?? '../verification')
const camera = process.argv.includes('--camera')
const props = process.argv.includes('--props')
const writing = process.argv.includes('--writing')
const speech = process.argv.includes('--speech')
const appearance = process.argv.includes('--appearance')
const casting = process.argv.includes('--casting')
const review = process.argv.includes('--review')
const fresh = writing || speech || appearance || casting || review
const stories = fresh ? {} : JSON.parse(await readFile(root + '/first-pass/stories.json', 'utf8'))
const archive = Object.entries(stories)
  .filter(([id]) => /^[A-G][12]$/.test(id))
  .map(([id, [, script]]) => ({ id, script }))
const get = (id) => archive.find((r) => r.id === id).script
if (!fresh) {
  assert.equal(archive.length, 14)
  for (const { id, script } of archive) {
    assert.equal(deliveryFor(validateText(script)) === 'action', id.startsWith('G'))
  }
  assert.equal(deliveryFor(get('G1'), 'spoken'), 'spoken')
  assert.equal(deliveryFor(get('G2') + ' She asks, "Where is it?"'), 'mixed')
  assert.equal(deliveryFor('她站起来。她打开窗户。她拿起书。她放下书。她跑出房间。'), 'action')
  assert.equal(deliveryFor('她站起来。她打开窗户。她拿起书。她放下书。她想起昨天。她跑出房间。'), 'narration')
  assert.throws(() => validateText(get('C1'), 'random'), /invalid_delivery/)
  assert.throws(() => validateText(get('G1'), 'lines'), /no_lines/)
  assert.throws(() => validateText('hi', 'action'), /action_length/)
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
])
  f.sqlite.exec(await readFile('commerce/migrations/' + file + '.sql', 'utf8'))
const { context } = await seedIdentity(f.sqlite, 'delivery')
for (const s of buildLocalGrantSimulation({ units: 900, loginHash: 'hash-delivery' }).statements)
  f.sqlite.prepare(s.sql).run(...s.params)
const balance = async () => (await availableCredits(f.db, context)).units
const request = (body, key = crypto.randomUUID()) =>
  new Request(origin + '/api/stickman/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify(body),
  })
const submit = (body, key) => create(f.db, context, request(body, key))
// This SQLite fixture normally drops rows returned by batch(). Preserve
// RETURNING for the cast writer, just as D1 does.
const castDb = { ...f.db, batch: (statements) => f.db.batch(statements.map((s) => ({ run: () => s.all() }))) }
const save = (version, spec) => saveCast(castDb, context, request({ version, spec }))
const duo = { ...catalog.defaults, dialogue: true, guestVoice: 'am_michael' }
await assert.rejects(save(1, { ...duo, guestVoice: duo.voice }), /invalid_character/)
await assert.rejects(save(1, { ...duo, guestVoice: 'invalid' }), /invalid_character/)
await save(1, duo)
const newInputs = review
  ? await (await import('./check-review.mjs')).checkReview({ f, context, request, submit, balance, duo })
  : casting
    ? await (await import('./check-casting.mjs')).checkCasting({
        f,
        context,
        request,
        submit,
        balance,
        save,
        duo,
      })
    : appearance
      ? await (await import('./check-cast-queue.mjs')).checkLooks({ save, duo, f, context })
      : speech
        ? await (await import('./check-speech.mjs')).checkSpeech({ f, context, request, submit, balance })
        : writing
          ? await (await import('./check-writing.mjs')).checkWriting({ f, context, request, submit, balance })
          : []
if (!fresh) {
  await assert.rejects(submit({ text: 'internationalization '.repeat(60) }), /script_length/)
  await assert.rejects(submit({ text: 'organization '.repeat(65) }), /speech_long/)
}
assert.equal(await balance(), casting ? 840 : 900)
console.log('PASS script modes, preflight, cast validation')
if ((casting || review) && process.argv.includes('--check-output')) {
  let frames = 0,
    shots = 0
  for (const [name, , opts] of newInputs) {
    if (opts.fail) continue
    const read = async (file) =>
      JSON.parse(
        await readFile(
          resolve(root, review ? 'review/queue' : 'casting/queue', name, file + '.json'),
          'utf8',
        ),
      )
    const source = await read('input'),
      timeline = await read('timeline'),
      report = await read('report')
    assert.deepEqual(source.speechPlan, timeline.speechPolicy)
    assert.deepEqual(source.deliveryTrack, timeline.deliveryTrack)
    opts.verify({ source, timeline, report })
    frames += report.frames
    shots += report.shots
  }
  console.log('PASS saved local outputs match current cast, speaker and timing rules', frames, shots)
}
if (!process.argv.includes('--render')) process.exit(0)

const child = spawn(
  'python',
  [
    '-u',
    '-c',
    `import tempfile, pathlib, server
with tempfile.TemporaryDirectory() as td:
    server.ROOT=pathlib.Path(td)
    http=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
    print(http.server_port)
    http.serve_forever()`,
  ],
  { cwd: resolve('renderer'), stdio: ['ignore', 'pipe', 'inherit'] },
)
const real = globalThis.fetch
try {
  const port = Number((await once(child.stdout, 'data'))[0].toString().trim())
  assert(Number.isInteger(port) && port > 0)
  let phases = [],
    board
  const renderer = {
    async fetch(req) {
      const path = new URL(req.url).pathname
      if (req.method === 'POST') phases.push(path.split('/').pop())
      const reply = await real('http://127.0.0.1:' + port + path, {
        method: req.method,
        headers: { 'X-Offset': req.headers.get('X-Offset') ?? '0' },
        body: req.body ? await req.arrayBuffer() : undefined,
      })
      if (!reply.ok) console.log('renderer', path.split('/').pop(), reply.status)
      return reply
    },
  }
  globalThis.fetch = async (url, options) => {
    if (props && url === endpoint + '/images/generations') {
      const { prompt } = JSON.parse(options.body)
      phases.push('image')
      if (prompt === propPrompt('prop-ocarina')) return new Response(null, { status: 429 })
      assert.equal(prompt, propPrompt('prop-metronome'))
      const raw = await readFile(root + '/props/images/prop-metronome.img')
      return Response.json({ data: [{ b64_json: raw.toString('base64') }] })
    }
    assert.equal(url, 'https://api.deepseek.com/chat/completions')
    assert(board && options.headers.Authorization === 'Bearer offline-only')
    phases.push('mock')
    return Response.json({ choices: [{ message: { content: JSON.stringify({ lines: { ...board } }) } }] })
  }
  const cache = new Map()
  const store = {
    async put(key, v) {
      cache.set(key, new Uint8Array(await new Response(v).arrayBuffer()))
    },
    async delete(keys) {
      for (const key of keys) cache.delete(key)
    },
    async head(k) {
      return cache.has(k) ? { size: cache.get(k).length } : null
    },
    async get(k, options) {
      const data = cache.get(k)
      if (!data) return null
      const r = options?.range
      const bytes = r ? data.slice(r.offset, r.offset + r.length) : data
      return {
        size: data.length,
        body: new Response(bytes).body,
        arrayBuffer: async () => bytes.buffer,
        text: async () => new TextDecoder().decode(bytes),
      }
    },
  }
  const env = {
    ...f.env,
    ...(props
      ? {
          STICKMAN_IMAGE_ENABLED: 'true',
          STICKMAN_PROP_ENABLED: 'true',
          STICKMAN_IMAGE_MODEL: model,
          STICKMAN_IMAGE_API_KEY: 'offline-only',
          STICKMAN_IMAGE_BASE_URL: endpoint,
          STICKMAN_IMAGE_SIZE: size,
        }
      : {}),
    STICKMAN_VOICE: 'af_heart',
    STICKMAN_LLM_API_KEY: 'offline-only',
    STICKMAN_LLM_MODEL: 'deepseek-flash',
    STICKMAN_LLM_BASE_URL: 'https://api.deepseek.com',
    STICKMAN_BUCKET: store,
    STICKMAN_RENDERER: { idFromName: (s) => s, get: () => renderer },
  }
  const consume = async (id) => {
    let ack = 0
    await processStickman(
      {
        messages: [
          {
            body: { id, version: 1 },
            attempts: 1,
            ack() {
              ack++
            },
            retry() {
              throw Error('retry')
            },
          },
        ],
      },
      env,
    )
    assert.equal(ack, 1)
  }
  const run = async (
    name,
    text,
    { mode = 'auto', version = 2, lines, fail, writingId, narratorVoice, verify, locks, edits } = {},
  ) => {
    phases = []
    board = lines
    env.STICKMAN_LLM_ENABLED = lines || fail ? 'true' : 'false'
    const before = await balance()
    const key = crypto.randomUUID()
    const input = {
      text,
      delivery: mode,
      characterVersion: version,
      writingId,
      narratorVoice,
      casting: locks,
      edits,
    }
    const { id } = await submit(input, key)
    assert.equal((await submit(input, key)).id, id)
    if (review) await assert.rejects(submit({ ...input, edits: {} }, key), /idempotency_conflict/)
    await assert.rejects(
      submit({ ...input, delivery: deliveryFor(text, mode) === 'action' ? 'spoken' : 'action' }, key),
      /idempotency_conflict|script_length|script_zh_length|no_voice|speech_long|turn_length/,
    )
    assert.equal(await balance(), before - 30)
    if (name === 'over') await save(2, { ...duo, voice: 'am_echo', guestVoice: 'af_bella' })
    const t = performance.now()
    await consume(id)
    await consume(id)
    const job = f.sqlite.prepare('SELECT state,error FROM sm_jobs WHERE id=?').get(id)
    const task = f.sqlite.prepare('SELECT state FROM starter_tasks WHERE id=?').get(id)
    const seconds = +((performance.now() - t) / 1000).toFixed(3)
    const after = await balance()
    console.log(name, seconds, phases, job.state, job.error, before, after)
    assert.equal(after, before - (fail ? 0 : 30))
    assert.equal(task.state, fail ? 'released' : 'spent')
    if (fail) {
      assert.equal(job.error, fail)
      assert.deepEqual(phases, ['speech'])
      return
    }
    assert.equal(job.state, 'ready')
    assert.equal(phases.filter((x) => x === 'speech').length, 1)
    if (lines) assert.deepEqual(phases.slice(0, 2), ['speech', 'mock'])
    const folder =
      root +
      (review
        ? '/review/queue/'
        : casting
          ? '/casting/queue/'
          : appearance
            ? '/appearance/queue/'
            : speech
              ? '/speech/queue/'
              : writing
                ? '/writing/queue/'
                : props
                  ? '/props/queue/'
                  : camera
                    ? '/camera/queue/'
                    : '/delivery/') +
      name
    await mkdir(folder, { recursive: true })
    const files = new Map()
    for (const [k, b] of cache)
      if (k.includes('/' + id + '/')) {
        const file = k.split('/').pop()
        files.set(file, b)
        await writeFile(folder + '/' + file, b)
      }
    const json = (k) => JSON.parse(new TextDecoder().decode(files.get(k + '.json')))
    const report = json('report'),
      timeline = json('timeline'),
      source = json('input')
    assert.equal(report.delivery.castVersion, version)
    assert.equal(report.delivery.mode, deliveryFor(text, mode))
    assert.equal(report.frames, 900)
    assert.equal(createHash('sha256').update(files.get('film.mp4')).digest('hex'), report.sha256)
    assert.deepEqual(timeline.deliveryTrack, source.deliveryTrack)
    const silent = report.actionOnly
    assert.equal(files.has('captions.srt'), !silent)
    assert.equal(report.levels.speech === 0, silent)
    assert(report.levels.foley > 0 && report.levels.music > 0)
    assert.equal(timeline.captions.length === 0, silent)
    if (silent) assert.equal(report.motion.speakingFrames, 0)
    if (speech || appearance || casting || review) {
      assert.deepEqual(source.speechPlan, timeline.speechPolicy)
      assert.equal(source.speechPlan.preference, mode)
      assert.equal(source.speechPlan.narrator, narratorVoice ?? 'auto')
      verify({ source, timeline, report })
    }
    if (writing) {
      const record = f.sqlite
        .prepare(
          'SELECT r.original_script AS raw,r.script,w.source,w.draft FROM sm_revisions r LEFT JOIN sm_writing w ON r.account_id=w.account_id AND r.writing_id=w.id WHERE r.id=(SELECT revision_id FROM sm_jobs WHERE id=?)',
        )
        .get(id)
      assert.equal(record.raw, text)
      assert.equal(record.script, validateText(text))
      assert.equal(source.text, record.script)
      assert.equal(source.sceneBreaks.length, 2)
      assert.equal(timeline.sceneBreaks.length, 2)
      assert.equal(timeline.captions.map((c) => c.text).join(lines ? '' : ' '), source.text)
      for (const cut of timeline.sceneBreaks) assert(timeline.shots.some((s) => Math.abs(s.at - cut) < 0.002))
      if (writingId) assert(record.source && record.draft && record.draft !== text)
      else assert.equal(record.source, null)
    }
    if (camera) {
      assert(report.camera?.length)
      assert(report.camera.every((event) => event.missing.length === 0))
      assert(!report.warnings.some((w) => w.code === 'camera_gap'))
    }
    if (props) {
      const first = name === 'first'
      const error = name === 'failure'
      const sprites = Object.values(report.sprites)
      assert.equal(sprites.length, 1)
      assert.equal(sprites[0].source, error ? 'rejected' : first ? 'generated' : 'cache')
      assert.equal(sprites[0].paintedSamples > 0, !error)
      assert.equal(phases.filter((p) => p === 'image').length, first || error ? 1 : 0)
      assert.equal(
        report.warnings.some((w) => w.code.startsWith('sprite_')),
        error,
      )
      if (error) {
        assert.equal(report.warnings.length, 1)
        assert.equal(report.warnings[0].code, 'sprite_rejected')
        const { affected, original } = report.warnings[0]
        assert(text.includes(original))
        assert(affected.some((n) => !timeline.shots[n - 1].handling?.events?.length))
        assert(!affected.includes(1) && !affected.includes(timeline.shots.length))
      }
      if (!error) assert.equal(report.motion.props.missing, 0)
      assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM sm_scene_library').get().n, 0)
    }
    if (
      !speech &&
      !casting &&
      !review &&
      version === 2 &&
      !silent &&
      (!(camera || props || writing) || timeline.attribution.events.some((e) => e.kind === 'speech'))
    ) {
      if (source.speechPlan && report.delivery.mode === 'mixed') {
        const roles = new Map(timeline.deliveryTrack.turns.map((r) => [r.role, r.voice]))
        const assigned = ['lead', 'guest', 'narrator'].map((role) => roles.get(role)).filter(Boolean)
        assert.equal(new Set(assigned).size, assigned.length)
        assert(report.delivery.voices.length >= 2)
      } else assert.equal(report.delivery.voices.length, 2)
      assert.equal(source.cast.spec.guestVoice, 'am_michael')
      assert(report.motion.speakingFrames > 0)
    }
    if (mode === 'lines') assert(timeline.captions.every((c) => ['lead', 'guest'].includes(c.role)))
    await writeFile(
      folder + '/job.json',
      JSON.stringify({ seconds, phases, before, after, delivery: report.delivery }),
    )
  }
  // Read the literal bilingual test inputs, never an earlier timeline or take.
  const readPairs = (file) =>
    JSON.parse(
      execFileSync(
        'python',
        [
          '-c',
          `import ast,json,sys
tree=ast.parse(open(sys.argv[1],encoding="utf8").read())
print(json.dumps(next(ast.literal_eval(n.value) for n in tree.body if isinstance(n,ast.Assign)
 and getattr(n.targets[0],"id","")=="pairs")))`,
          root + '/' + file,
        ],
        { encoding: 'utf8' },
      ),
    )
  const sample = (group) => {
    const pairs = readPairs(group + '/demo.py')
    return { text: pairs.map(([s]) => s).join(''), storyboard: { lines: pairs.map(([, s]) => s) } }
  }
  const take = async (name, ...args) => {
    if (!process.env.CASES || process.env.CASES.split(',').includes(name)) await run(name, ...args)
  }
  if (fresh) {
    for (const args of newInputs) await take(...args)
    console.log(
      review
        ? 'PASS reviewed cast, local TTS, locked roles, full render and single settlement'
        : casting
          ? 'PASS offline casting, identity, voice and settlement'
          : appearance
            ? 'PASS appearance snapshots, actions, voices and queue'
            : speech
              ? 'PASS offline roles, captions, motion, timing, queue and settlement'
              : 'PASS draft edits, raw script, required cuts, voice, captions, shared queue and settlement',
    )
  } else if (props) {
    for (const [name, pairs] of Object.entries(readPairs('props/fixtures.py'))) {
      await take(name, pairs.map(([s]) => s).join(''), { mode: 'spoken', lines: pairs.map(([, s]) => s) })
    }
    console.log('PASS offline private sprites, cache and fallback')
  } else if (camera) {
    for (const [name, pairs] of Object.entries(readPairs('camera/fixtures.py'))) {
      await take(name, pairs.map(([s]) => s).join(''), { mode: 'spoken', lines: pairs.map(([, s]) => s) })
    }
    await take('pov', get('E1'))
    console.log('PASS offline camera, delivery and settlement')
  } else {
    const old = sample('attribution')
    const magic = sample('prop-state')
    await run('over', 'clockwise '.repeat(85).trim(), { fail: 'container_409' })
    await run('under', 'I '.repeat(60).trim(), { fail: 'container_409' })
    await take('dual', old.text, { lines: old.storyboard.lines })
    await take('magic', magic.text, { version: 3, lines: magic.storyboard.lines, mode: 'lines' })
    await take(
      'paper',
      '女孩从桌上拿起一张白纸。她把纸对折。她打开桌上的盒子。她把纸放进盒子里。她盖上盖子。她打开盒子。她从盒子里取出白纸。她把纸展开。她把纸揉成一团。她把纸放在桌上。',
      {
        lines: [
          'A girl picks up a sheet of paper from the table',
          'She folds the paper in half',
          'She opens the box on the table',
          'She puts the paper into the box',
          'She closes the lid',
          'She opens the box',
          'She takes the paper out of the box',
          'She unfolds the paper',
          'She crumples the paper into a ball',
          'She places the paper on the table',
        ],
      },
    )
    await take('silent', get('G1'))
    await take('pov', get('E1'))
    await take('single', old.text, { lines: old.storyboard.lines, version: 1 })
    await take('lines', old.text, { lines: old.storyboard.lines, mode: 'lines' })
    await take('box', get('G2'))
    await take('english', get('C1'), { mode: 'lines' })
    console.log('PASS offline delivery and settlement')
  }
} finally {
  child.kill()
  globalThis.fetch = real
  f.sqlite.close()
}
