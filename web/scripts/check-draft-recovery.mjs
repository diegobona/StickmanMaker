// Real writeDraft + isolated SQLite. All provider results are supplied by this test.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fixture, seedIdentity, origin } from '../commerce/tests/fixture.ts'
import { buildLocalGrantSimulation } from '../commerce/local.mjs'
import { writeDraft } from '../src/stickman/writing.ts'
import { copiedTurns, readDraftReply } from '../src/stickman/draftReply.ts'

const input = {
  mode: 'topic',
  engine: 'fast',
  source: '磁带里的声音从哪里来',
  delivery: 'auto',
  language: 'auto',
  identify: true,
}
const env = {
  STICKMAN_LLM_ENABLED: 'true',
  STICKMAN_LLM_BASE_URL: 'https://api.deepseek.com',
  STICKMAN_LLM_MODEL: 'deepseek-flash',
  STICKMAN_LLM_API_KEY: 'offline-only',
}
export async function harness() {
  const f = fixture()
  for (const file of [
    '0009_stickman',
    '0010_local_generation',
    '0011_stages',
    '0012_backdrops',
    '0013_scene_library',
    '0014_delivery',
    '0015_writing',
  ]) {
    f.sqlite.exec(await readFile('commerce/migrations/' + file + '.sql', 'utf8'))
  }
  const { context } = await seedIdentity(f.sqlite, 'recovery')
  for (const s of buildLocalGrantSimulation({ units: 900, loginHash: 'hash-recovery' }).statements)
    f.sqlite.prepare(s.sql).run(...s.params)
  const calls = []
  const lookup = (id) => JSON.parse(f.sqlite.prepare('select info from sm_writing where id=?').get(id).info)
  const ask = (replies, body = input, id = crypto.randomUUID()) => {
    let index = 0
    const req = new Request(origin, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': id },
      body: JSON.stringify(body),
    })
    return writeDraft(f.db, context, req, env, async (_url, init) => {
      const request = JSON.parse(init.body)
      calls.push(request)
      const value = replies[index++]
      if (typeof value === 'function') return value()
      if (value instanceof Response) return value
      assert(value !== undefined, 'Unexpected model call')
      return answer(value)
    })
  }
  return { ask, calls, lookup, sqlite: f.sqlite }
}
const answer = (content, finish_reason = 'stop') =>
  Response.json({
    choices: [
      {
        finish_reason,
        message: { content: typeof content === 'string' ? content : JSON.stringify(content) },
      },
    ],
    usage: { prompt_tokens: 11, completion_tokens: 7, prompt_cache_hit_tokens: 3 },
  })

async function test() {
  const { ask, calls, lookup, sqlite } = await harness()
  const lines = [
    '旁白：放进一盘旧磁带，就能听见很多年前的歌。',
    '动作：阿岚按下播放键，两只轮子慢慢转动。',
    '阿岚：我知道了，声音藏在这条带子里。',
  ]
  const script = lines.join('\n')
  const background = '周末的小型声音博物馆里，窗边放着一台旧录音机。'
  const good = {
    script,
    background,
    roles: [
      {
        name: '阿岚',
        mentions: [
          [2, '阿岚'],
          [3, '阿岚'],
        ],
      },
    ],
    uncertain: [],
  }
  const raw = JSON.stringify(good)
  const local = [
    [raw, 'standard'],
    ['```json\n' + raw + '\n```', 'standard'],
    [JSON.stringify(raw), 'encoded'],
    ['Here is the result.\n' + raw, 'json_cleanup'],
    [raw.replaceAll('\\n', '\n').replace(/}$/, ',}'), 'json_cleanup'],
    [{ ...good, script: lines }, 'turns'],
    [
      {
        script: [
          { narration: '放进一盘旧磁带，就能听见很多年前的歌。' },
          { action: '阿岚按下播放键，两只轮子慢慢转动。' },
          { 角色: '阿岚', 台词: '我知道了，声音藏在这条带子里。' },
        ],
        background,
      },
      'turns',
    ],
    [{ data: { 剧本正文: script, 故事背景: background } }, 'alternate_field'],
    [{ script: { lines }, background }, 'turns'],
    [lines, 'turns'],
    [script, 'labeled_text'],
    [
      '{"script":' +
        JSON.stringify(script) +
        ',"background":' +
        JSON.stringify(background) +
        ',"roles":[oops]}',
      'closed_field',
    ],
  ]
  function reset() {
    sqlite.exec('UPDATE sm_writing SET created=created-61')
    calls.length = 0
  }
  for (const [payload, method] of local) {
    reset()
    const result = await ask([payload])
    assert.equal(result.draft, script)
    assert.equal(result.warning, method === 'standard' ? undefined : 'draft_recovered')
    if (method !== 'labeled_text' && payload !== lines) assert.equal(result.background, background)
    assert.equal(result.roles.groups[0].name, '阿岚')
    assert.equal(lookup(result.id).format.reason, method)
    assert.deepEqual(await ask([], input, result.id), result)
    assert.equal(calls.length, 1)
  }
  reset()
  const original = await ask([{ roles: [], uncertain: [] }], { ...input, mode: 'analyze', source: script })
  assert.equal(original.draft, script)
  const en = await ask(
    [
      {
        script: [
          { speaker: 'Narrator', text: 'The ferry is leaving.' },
          { speaker: 'Elena', line: 'Wait for the mail!' },
        ],
      },
    ],
    { ...input, mode: 'adjust', source: 'Two people board a ferry.' },
  )
  assert.equal(en.draft, 'Narrator: The ferry is leaving.\nElena: Wait for the mail!')
  const partial = await ask([answer('{"script":' + JSON.stringify(script) + ',"roles":[', 'length')])
  assert.equal(partial.warning, 'draft_partial')
  assert.equal(partial.draft, script)
  const mixed = await ask([{ ...good, background: { broken: true } }])
  assert.equal(mixed.warning, 'draft_background')
  assert.equal(mixed.draft, script)
  assert.equal(calls.length, 4)
  const broken = {
    background,
    script: { partA: lines.slice(0, 2), partB: lines[2] },
    ignored: 'TEST_RAW_METADATA',
  }
  reset()
  const key = crypto.randomUUID()
  const restored = await ask([broken, { script }], input, key)
  assert.equal(restored.warning, 'draft_repaired')
  assert.equal(restored.draft, script)
  assert.equal(restored.background, background)
  assert.deepEqual(await ask([], input, key), restored)
  assert.equal(calls.length, 2)
  assert.deepEqual(JSON.parse(calls[1].messages[1].content), { reply: JSON.stringify(broken) })
  assert.equal(calls[1].model, calls[0].model)
  assert.equal(calls[1].temperature, 0)
  const info = lookup(key)
  assert.deepEqual(info.usage, { input: 22, output: 14, hit: 6 })
  assert.equal(info.format.reason, 'unsupported_script')
  assert.equal(info.repair.reason, 'standard')
  assert(!JSON.stringify(info).includes('TEST_RAW_METADATA'))

  const earlier = 'Narrator: Mara has a question.\nMara: Which way is north?'
  assert(copiedTurns(JSON.stringify({ story: earlier }), earlier))
  assert(!copiedTurns(JSON.stringify({ story: earlier }), earlier.replace('Which way is ', '')))
  const failures = [
    ['writing_refused', [answer(raw, 'content_filter')]],
    ['writing_refused', [Response.json({ choices: [{ message: { refusal: 'blocked', content: raw } }] })]],
    ['writing_empty', ['']],
    ['writing_empty', [{ script: '' }]],
    ['writing_busy', [new Response('', { status: 429 })]],
    [
      'writing_network',
      [
        () => {
          throw Error('network')
        },
      ],
    ],
    [
      'writing_timeout',
      [
        () => {
          throw new DOMException('timeout', 'TimeoutError')
        },
      ],
    ],
    ['writing_json', ['Cannot answer this request.']],
    ['writing_format', [{ message: 'missing script' }]],
    ['writing_structure', [{ script: 17 }]],
    ['writing_truncated', [answer('{"script":"旁白：我在半路', 'length')]],
    ['writing_truncated', ['旁白：' + '字'.repeat(24001)]],
    ['writing_repair', [broken, broken]],
    ['writing_repair', [broken, '']],
    ['writing_repair_changed', [broken, { script: [lines[0], lines[2]].join('\n') }]],
    ['writing_repair_changed', [broken, { script: script.replace('我知道了，', '') }]],
    [
      'writing_repair_changed',
      [broken, { script: script.replace('阿岚按下播放键，两只轮子慢慢转动。', '阿岚按下播放键') }],
    ],
    ['writing_repair_changed', [broken, { script: script.replace('轮子', '齿轮') }]],
    ['writing_repair_changed', [broken, { script: lines.toReversed().join('\n') }]],
    ['writing_refused', [broken, answer(raw, 'content_filter')]],
    ['writing_busy', [broken, new Response('', { status: 429 })]],
    ['writing_format', [broken], { ...input, mode: 'analyze', source: script }],
  ]
  for (const [code, replies, data = input] of failures) {
    reset()
    const key = crypto.randomUUID()
    await assert.rejects(ask(replies, data, key), { code })
    await assert.rejects(ask([], data, key), { code })
    assert.equal(calls.length, replies.length)
    const info = lookup(key)
    assert.equal(info.failure, code)
    if (replies.length === 2) assert.equal(info.repair.failure, code)
    assert(!JSON.stringify(info).includes('TEST_RAW_METADATA'))
  }
  reset()
  const id = crypto.randomUUID()
  const simultaneous = await Promise.allSettled([
    ask([broken, good], input, id),
    ask([broken, good], input, id),
  ])
  assert(simultaneous.some((s) => s.status === 'fulfilled'))
  assert(simultaneous.every((s) => s.status === 'fulfilled' || s.reason.code === 'writing_pending'))
  assert.equal(calls.length, 2)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM sm_jobs').get().n, 0)
  assert.equal(
    readDraftReply('{"script":"旁白：括号 ,] 和 ,} 保持原状。","other":[}', true, false).value.script,
    '旁白：括号 ,] 和 ,} 保持原状。',
  )
  console.log(
    'PASS',
    local.length,
    'reply shapes, original role scan, English adaptation, recovered truncation, background, repair + usage,',
    failures.length,
    'failure paths, replay, concurrent requests, no render.',
  )
  sqlite.close()
}
if (import.meta.main) await test()
