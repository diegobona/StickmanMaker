// Isolated C14i tests. No previous videos, network provider, or real accounts.
import assert from 'node:assert/strict'
import { writeDraft } from '../src/stickman/writing.ts'
import { parseScript } from '../src/stickman/script.ts'
import { validateText } from '../src/stickman/create.ts'
import { deliveryFor } from '../src/stickman/delivery.ts'
import { chineseClauses } from '../src/stickman/director.ts'

const rows = [
  ['旁白', '最后一班地铁快要进站了。', 'The last train is about to arrive'],
  ['主角', '你每天这么晚还在这里等谁', 'Who are you waiting for this late every day'],
  ['配角', '我在等一个从来没有见过面的人。', 'I am waiting for someone I have never met'],
  ['动作', '她从口袋里拿出一只旧手套。', 'She takes an old glove from her pocket'],
  ['心声', '这不是我上个星期丢的那只吗？', 'Is that the one I lost last week'],
  ['画外音', '请乘客站在黄线后面。', 'Please stand behind the yellow line'],
  ['主角', '原来你一直在等我啊。', 'So you were waiting for me'],
  ['旁白', '她笑着把手套递给了他。', 'She smiles and hands him the glove'],
]
const exchange = [
  'Lead: Can I borrow your ruler for a minute? I need to measure this small box before I wrap it.',
  'Guest: I thought you finished that gift last night. Who is the box for this time?',
  'Action: She slides the long ruler across the desk.',
  'Lead: You will find out in the morning. Just make sure you get here before the shop opens.',
  'Guest: Then I will be here first.',
].join('\n')
const prose =
  'The boy keeps a jar of buttons on the shelf above his bed. Every time a friend comes to visit, he asks, "Which one would you like to take home?" At first the jar seems almost full. By the end of the summer there is only one left. He sews it on his coat and goes out to meet his friends.'
const story =
  'The wind blows through the open window. I ask, "Did you leave that window open all night?" She replies, "I wanted to hear the birds when the sun came up." I look at the clock and laugh. It is already noon. Two small birds sit on the wall outside our room. They have been waiting for us to wake up.'
const silent =
  'He sets the bowl on a tall shelf. He picks up the spoon. He turns around and slowly puts it down again. He waves.'
const verifyRoles =
  (roles, voiceCount) =>
  ({ source, timeline, report }) => {
    const turns = timeline.deliveryTrack.turns
    assert.deepEqual(
      turns.map((t) => t.role),
      roles,
    )
    assert.equal(report.delivery.voices.length, voiceCount)
    for (const who of ['lead', 'guest'])
      assert.equal(report.delivery.mouthFrames[who] > 0, roles.includes(who), who)
    if (roles.includes('guest')) assert(report.motion.guestFrames > 0)
    const mapping = new Map()
    for (const r of turns) {
      const caps = timeline.captions.filter((c) => c.i < r.j && c.j > r.i)
      assert.equal(caps.length === 0, r.role === 'silent')
      assert(caps.every((c) => c.role === r.role && c.i >= r.i && c.j <= r.j))
      assert(r.b > r.a)
      if (mapping.has(r.role)) assert.equal(mapping.get(r.role), r.voice)
      mapping.set(r.role, r.voice)
    }
    if (mapping.has('thought')) assert.equal(mapping.get('thought'), mapping.get('lead'))
    if (source.speechPlan.narrator === 'am_echo') assert.equal(mapping.get('narrator'), 'am_echo')
    if (source.cast.version === 1) assert.equal(source.cast.spec.dialogue, false)
  }
export async function checkSpeech({ f, context, request, submit, balance }) {
  const text = rows.map(([who, line]) => who + '：' + line).join('\n')
  const p = parseScript(text)
  assert.deepEqual(
    chineseClauses(
      p.text,
      p.cues.flatMap((c) => [c.i, c.j]),
    ),
    rows.map(([, line]) => line.replace(/[。？]/g, '')),
  )
  assert.equal(deliveryFor(text), 'mixed')
  assert.equal(parseScript('【配角】：马上来。').text, '马上来。')
  assert.deepEqual(
    parseScript('Dana: Try one.\nDana: Good.').cues.map((c) => c.role),
    ['lead', 'lead'],
  )
  assert.equal(deliveryFor(exchange), 'lines')
  assert.throws(() => validateText(exchange, 'mixed'), /no_narration/)
  assert.deepEqual(parseScript('问题：开门吗？\n答案：等一等。').cues, [])
  assert.equal(parseScript('Lead: Can I go?', false).text, 'Lead: Can I go?')
  assert.throws(() => parseScript('Alice: Call me.\nBob: Yes!\nChris: Wait.'), /too_many_speakers/)
  assert.deepEqual(parseScript('主角：出发。\n\n场景二：配角：好。').breaks, [2])
  assert.equal(deliveryFor('动作：她坐下。'), 'action')
  assert.equal(deliveryFor('旁白：这是关于夏天的故事。'), 'narration')
  assert.equal(deliveryFor(prose), 'mixed')
  assert.equal(deliveryFor(prose, 'narration'), 'narration')
  assert.equal(deliveryFor(exchange, 'action'), 'action')
  assert.equal(deliveryFor('小明：你有时间吗？\n小雨：有。\n小明：谢谢。'), 'lines')
  assert.deepEqual(
    parseScript('[Guest thought] Wait.\nDevice: Test.\nOffscreen: Go.').cues.map((c) => c.role),
    ['guestThought', 'device', 'off'],
  )
  assert.throws(() => parseScript('主角：'), /empty_turn/)
  assert.throws(() => validateText('动作：她走到门口。', 'narration'), /no_voice/)
  assert.throws(() => validateText('他是我的朋友。', 'lines'), /no_lines/)
  assert.throws(() => validateText('他是我的朋友。', 'mixed'), /no_lines/)
  assert.throws(() => deliveryFor(text, 'other'), /invalid_delivery/)
  await assert.rejects(submit({ text, narratorVoice: 'unknown' }), /invalid_character/)
  const env = {
    STICKMAN_LLM_ENABLED: 'true',
    STICKMAN_LLM_BASE_URL: 'https://api.deepseek.com',
    STICKMAN_LLM_MODEL: 'deepseek-flash',
    STICKMAN_LLM_API_KEY: 'offline-only',
  }
  const query = { source: '地铁站里等失主', mode: 'topic', language: 'auto', delivery: 'auto' }
  let calls = 0
  const id = crypto.randomUUID()
  const ask = () =>
    writeDraft(f.db, context, request(query, id), env, async (_, opts) => {
      calls++
      const [prompt] = JSON.parse(opts.body).messages
      assert.match(prompt.content, /Choose narration/)
      assert.match(prompt.content, /配角心声/)
      return Response.json({ choices: [{ message: { content: JSON.stringify({ script: text }) } }] })
    })
  const draft = await ask()
  assert.equal(draft.draft, text)
  assert.deepEqual(await ask(), draft)
  assert.equal(calls, 1)
  assert.equal(await balance(), 900)
  return [
    [
      'zh-auto',
      draft.draft,
      {
        version: 1,
        writingId: id,
        lines: rows.map((r) => r[2]),
        verify: verifyRoles(
          p.cues.map((c) => c.role),
          4,
        ),
      },
    ],
    [
      'en-lines',
      exchange,
      { mode: 'lines', verify: verifyRoles(['lead', 'guest', 'silent', 'lead', 'guest'], 2) },
    ],
    [
      'en-narration',
      prose,
      { mode: 'narration', narratorVoice: 'am_echo', verify: verifyRoles(['narrator'], 1) },
    ],
    [
      'en-mixed',
      story,
      {
        mode: 'mixed',
        version: 1,
        verify: verifyRoles(['narrator', 'lead', 'narrator', 'guest', 'narrator'], 3),
      },
    ],
    [
      'en-scenes',
      [
        'Scene 1',
        'Narrator: At the front desk a woman turns the old radio on and waits for the weather report.',
        'Device: Heavy rain is expected in the next hour.',
        'Guest thought: How will I get home without a coat?',
        '',
        'Scene 2',
        'Action: A man holds out his coat.',
        'Guest: But what about you? You still have a long way to go.',
        'Lead: My bus stops right at the door. Take it with you.',
      ].join('\n'),
      {
        version: 1,
        verify(out) {
          verifyRoles(['narrator', 'device', 'guestThought', 'silent', 'guest', 'lead'], 4)(out)
          const { source, timeline } = out
          assert.equal(timeline.sceneBreaks.length, 1)
          assert.deepEqual(source.speechPlan.breaks, source.sceneBreaks)
          const turns = source.deliveryTrack.turns
          assert.equal(turns[2].voice, turns[4].voice)
          assert.equal(timeline.sceneBreaks[0], turns[3].a)
        },
      },
    ],
    ['en-action', silent, { mode: 'action', verify: verifyRoles(['silent'], 0) }],
  ]
}
