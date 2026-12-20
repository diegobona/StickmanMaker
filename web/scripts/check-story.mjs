// Boundary and identity tests independent of the paid providers and rendering queue.
import assert from 'node:assert/strict'
import { parseScript } from '../src/stickman/script.ts'
import { validateText } from '../src/stickman/create.ts'
import { deliveryFor } from '../src/stickman/delivery.ts'
import { directFast } from '../src/stickman/fast.ts'
import { castScript } from '../src/stickman/casting.ts'
import { initial } from '../src/stickman/cast.ts'
import { storySample, explainerSample } from './story-samples.mjs'

const privateCast = [
  { id: 'p0000000000000001', name: '岚岚', en: '岚岚', design: 'a violet cap', voice: 'af_heart' },
  { id: 'p0000000000000002', name: 'Quill', en: 'Quill', design: 'a green vest', voice: 'am_echo' },
]
const read = (text) => parseScript(text, true, undefined, privateCast)
const marked = read(
  '旁白：调音师（@Quill）听了很久。\n出场：@岚岚\n动作：@岚岚关上钢琴盖。\n@老师：明天再来吧。',
)
assert.equal(marked.speechText, '调音师听了很久。明天再来吧。')
assert.deepEqual(
  marked.identities.spans.map((s) => s.speakerId),
  [undefined, undefined, undefined, 'teacher'],
)
assert.deepEqual(marked.identities.spans[0].references, [privateCast[1].id])
assert.equal(marked.identities.spans[1].entrance, true)
assert.equal(read('Narrator: The guest (@岚岚) points to the exit.').text, 'The guest points to the exit.')
const plain = read('旁白：木匠@岚岚给学徒＠Quill递了一把尺。')
assert.equal(plain.speechText, '木匠给学徒递了一把尺。')
assert.equal(plain.units, 10)
assert.deepEqual(
  plain.identities.spans.map((s) => [s.i, s.references[0]]),
  [
    [1, privateCast[0].id],
    [4, privateCast[1].id],
  ],
)
assert.equal(read('木匠@岚岚走进来。').text, '木匠走进来。')
assert.equal(read('旁白：学徒阿杰@阿杰拉开窗帘。').text, '学徒阿杰拉开窗帘。')
assert.equal(read('旁白：@阿杰').speechText, '')
assert.equal(
  read('Narrator: The visitor @岚岚, a new student @小雨, smiles.').text,
  'The visitor, a new student, smiles.',
)
assert.equal(read('旁白：一名学徒（@Quill）挥手。').text, read('旁白：一名学徒@Quill挥手。').text)
assert.equal(read('@小明：请找@阿杰。').speechText, '请找阿杰。')
assert.equal(read('＠岚岚\n＠Quill').speechText, '')
assert.equal(deliveryFor('动作：@小明敲门。\n出场：@小雨'), 'action')
assert.throws(() => read('出场：@没有建档'), /unknown_speaker/)
for (const [sample, seconds] of [
  [storySample, 30],
  [explainerSample, 60],
]) {
  const source = sample.lines.join('\n')
  assert.doesNotThrow(() => validateText(source, 'auto', seconds, [], true))
  assert.throws(() => validateText(source, 'auto', seconds, [], false), /length/)
}
for (const n of [1, 2]) {
  const check = (s) => validateText(s, 'auto', 30 * n, [], true)
  const zh = (v, a) => '旁白：' + '风'.repeat(v) + '\n动作：' + '动'.repeat(a)
  const en = (v, a) => 'Narrator: ' + 'run '.repeat(v) + '\nAction: ' + 'jump '.repeat(a)
  for (const [make, v, a] of [
    [zh, 148 * n, 180 * n],
    [en, 85 * n, 100 * n],
  ]) {
    assert.doesNotThrow(() => check(make(v, a)))
    assert.throws(() => check(make(v + 1, a)), /speech_long/)
    assert.throws(() => check(make(v, a + 1)), /action_long/)
  }
}
const script = [
  '@小美',
  '动作：@小美抬起琴盖。',
  '旁白：他听过大夫@医生的建议。',
  '@小明：试试这个调。',
  '动作：@小美轻轻按键。',
  '旁白：琴声响起来了。',
].join('\n')
const { text, cues } = parseScript(script)
const casting = castScript(script, initial.spec, {})
const words = cues.flatMap(({ i, j }, n) =>
  Array.from({ length: j - i }, (_, k) => ({
    word: '音',
    a: n * 5 + (k * 5) / (j - i),
    b: n * 5 + ((k + 0.97) * 5) / (j - i),
  })),
)
const take = {
  text,
  words,
  cast: { spec: casting.spec },
  speechPlan: { casting },
  deliveryTrack: { unit: 'glyph', turns: cues },
}
const env = {
  STICKMAN_LLM_ENABLED: 'true',
  STICKMAN_LLM_BASE_URL: 'https://api.deepseek.com',
  STICKMAN_LLM_MODEL: 'deepseek-flash',
  STICKMAN_LLM_API_KEY: 'offline',
}
const plan = await directFast(take, env, 30, undefined, async (_, init) => {
  const { windows } = JSON.parse(JSON.parse(init.body).messages[1].content)
  assert.equal(windows[0].beats[0].entrance, true)
  assert.equal(windows[0].beats[0].speakerId, null)
  assert.deepEqual(windows[2].beats[0].visualTags, [{ id: 'doctor', afterUnits: 5 }])
  assert.deepEqual(windows[2].beats[0].references, ['doctor'])
  assert.equal(windows[3].beats[0].speakerId, 'xiaoming')
  const shots = windows.map(({windowId}) => ({ windowId, cast: [], frame: 'hall', motion: 'pan' }))
  return Response.json({ choices: [{ message: { content: JSON.stringify({ world: 'stage', shots }) } }] })
})
assert.deepEqual(plan.shots[0].cast, ['xiaomei'])
assert(plan.shots.slice(1).every((s) => s.cast.length === 0))
console.log('OK speech and motion limits, private references, explicit entrance, silent actors and mentions')
