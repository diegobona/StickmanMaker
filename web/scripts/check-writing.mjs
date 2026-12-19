// All text in this test is synthetic. Only the loopback renderer receives it.
import assert from 'node:assert/strict'
import { writeDraft } from '../src/stickman/writing.ts'
import { parseScript } from '../src/stickman/script.ts'
import { validateText } from '../src/stickman/create.ts'
import { chineseClauses } from '../src/stickman/director.ts'

const phrases = [
  ['早上我推开店门，', 'I open my shop in the morning'],
  ['发现柜台上放着一封没有名字的信。', 'I find an unsigned letter on my counter'],
  ['信里只有一句话，', 'The letter has only one sentence'],
  ['谢谢你在雨天借给我那把伞。', 'Thank you for lending me that umbrella in the rain'],
  ['我抬头看向窗外', 'I look out the window'],
  ['雨还在下，', 'It is still raining'],
  ['门口站着一个陌生人。', 'A stranger stands at the door'],
  ['他把一把蓝色的伞放在门边，', 'He places a blue umbrella at the door'],
  ['笑着走了。', 'He smiles and leaves'],
  ['那天晚上，', 'That evening'],
  ['我在门口放了一把新伞，', 'I put a new umbrella at the door'],
  ['留给下一个需要它的人。', 'I leave it for the next person who needs it'],
]
export async function checkWriting({ f, context, request, submit, balance }) {
  const parts = phrases.map((row) => row[0])
  const text = [
    '场景一',
    parts.slice(0, 5).join(''),
    '',
    '场景二：' + parts.slice(5, 9).join(''),
    '',
    'Scene 3:',
    parts.slice(9).join(''),
  ].join('\n')
  const prose =
    'Scene 1\nI close my shop at six and turn the little sign over each night, but tonight someone left a note\n\non the front step under a red stone. I pick it up and read the words twice before I look up.\nScene 3: Across the street a boy waves at me. He has found my old cat, asleep on the seat of his bike.'
  const zh = parseScript(text)
  assert.equal(validateText(text), parts.join(''))
  assert.deepEqual(
    chineseClauses(zh.text, zh.breaks),
    parts.map((p) => p.replace(/[，。]/g, '')),
  )
  assert.equal(parseScript(prose).breaks.length, 2)
  assert.equal(parseScript('The scene 1 signal is green.').text, 'The scene 1 signal is green.')
  assert.throws(() => parseScript('Scene 1\nScene 2\nEnd'), /empty_scene/)
  assert.throws(() => parseScript('First\n场景二：'), /empty_scene/)
  const settings = {
    STICKMAN_LLM_ENABLED: 'true',
    STICKMAN_LLM_BASE_URL: 'https://api.deepseek.com',
    STICKMAN_LLM_MODEL: 'deepseek-flash',
    STICKMAN_LLM_API_KEY: 'offline-only',
  }
  let calls = 0
  const input = { mode: 'topic', language: 'auto', source: '雨天小店里的一封感谢信', delivery: 'auto' }
  const ask = (body, key, mock, env = settings) =>
    writeDraft(f.db, context, request(body, key), env, async (url, opts) => {
      calls++
      assert.equal(url, 'https://api.deepseek.com/chat/completions')
      const { messages } = JSON.parse(opts.body)
      assert.equal(JSON.parse(messages[1].content).source, body.source)
      assert(
        messages[0].content.includes(body.mode === 'topic' ? 'Develop the idea' : 'Adapt the supplied draft'),
      )
      return Response.json({ choices: [{ message: { content: JSON.stringify(mock) } }] })
    })
  const key = crypto.randomUUID()
  const draft = await ask(input, key, { script: text.replace('蓝色', '白色') })
  assert.equal(draft.language, 'zh')
  assert.deepEqual(await ask(input, key, {}), draft)
  await assert.rejects(ask({ ...input, source: 'other' }, key, {}), /idempotency_conflict/)
  assert.equal(calls, 1)
  const bad = crypto.randomUUID()
  await assert.rejects(ask(input, bad, { code: 1 }), /writing_invalid/)
  await assert.rejects(ask(input, bad, {}), /writing_invalid/)
  assert.equal(calls, 2)
  await assert.rejects(ask(input, crypto.randomUUID(), {}, {}), /writer_offline/)
  const adjusted = await ask({ mode: 'adjust', source: 'A short note on the porch.' }, crypto.randomUUID(), {
    script: prose,
  })
  assert.equal(adjusted.draft, prose)
  const translated = await ask({ ...input, language: 'en' }, crypto.randomUUID(), { script: prose })
  assert.equal(translated.language, 'en')
  const busy = crypto.randomUUID()
  const settled = await Promise.allSettled([
    ask(input, busy, { script: text }),
    ask(input, busy, { script: text }),
  ])
  assert.equal(calls, 5)
  assert(settled.some((r) => r.status === 'fulfilled'))
  assert(settled.every((r) => r.status === 'fulfilled' || r.reason.message === 'writing_pending'))
  await ask(input, crypto.randomUUID(), { script: text })
  await assert.rejects(ask(input, crypto.randomUUID(), { script: text }), /writing_limit/)
  assert.equal(calls, 6)
  await assert.rejects(submit({ text: prose, writingId: key }), /invalid_draft/)
  await assert.rejects(submit({ text, writingId: crypto.randomUUID() }), /invalid_draft/)
  assert.equal(await balance(), 900)
  assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM sm_jobs').get().n, 0)
  console.log(
    'PASS preview, draft replay, malformed response, disabled, adjustment, language, no hold, scene parsing',
  )
  return [
    ['new-topic', text, { lines: phrases.map((row) => row[1]), writingId: key }],
    ['new-script', prose, {}],
  ]
}
