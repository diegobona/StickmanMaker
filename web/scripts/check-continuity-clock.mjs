// A synthetic 60 s clock with two independent costumes. No API calls.
import assert from 'node:assert/strict'
import { directFast } from '../src/stickman/fast.ts'
import { registry } from '../src/stickman/identities.ts'
const env = {
  STICKMAN_LLM_MODEL: 'deepseek-flash',
  STICKMAN_LLM_BASE_URL: 'https://api.deepseek.com',
  STICKMAN_LLM_API_KEY: 'mock',
  STICKMAN_LLM_ENABLED: 'true',
}
const people = { xiaoming: 'xiaoming', teacher: 'teacher', doctor: 'doctor', xiaomei: 'xiaomei' }
const actors = [
  ['xiaoming', 'doctor'],
  ['teacher', 'xiaomei'],
]
const edges = [0, 7, 14, 20, 27, 34, 40, 47, 54, 60]
const words =
  'At the community workshop a clock has stopped. Two volunteers arrive carrying tools. The first volunteer puts on gloves. All lights flicker inside the narrow room. Their partner changes uniforms before entering. Both carefully examine the clock and find the fault. A minute passes in silence. The first volunteer changes back. Both wave to the neighbors outside.'.split(
    ' ',
  )
while (words.length < 60) words.push('again')
const turns = edges
  .slice(1)
  .map((j, n) => ({ i: edges[n], j, role: [2, 4, 7].includes(n) ? 'silent' : 'narrator' }))
const marks = [
  [0, 0, false],
  [1, 1, false],
  [2, 0, true],
  [4, 1, true],
  [7, 0, false],
].map(([n, a, swapped]) => ({
  i: edges[n],
  j: edges[n + 1],
  actor: actors[a][0],
  image: actors[a][Number(swapped)],
}))
const ids = {
  roster: actors.map(([actor]) => registry.get(actor)),
  spans: marks.map(({ i, j, actor }) => ({ i, j, references: [actor] })),
  appearances: { marks, profiles: actors.map(([, image]) => registry.get(image)) },
}
const take = {
  text: words.join(' '),
  words: words.slice(0, 60).map((word, i) => ({ word, a: i, b: i + 0.98 })),
  deliveryTrack: { unit: 'word', turns },
  sceneBreaks: edges.slice(1, -1),
  speechPlan: { casting: { identities: ids } },
}
let calls = 0
async function mock(_, init) {
  calls++
  const { windows } = JSON.parse(JSON.parse(init.body).messages[1].content)
  assert.equal(windows.length, 9)
  assert.deepEqual(
    windows.map((w) => w.at),
    edges.slice(0, -1),
  )
  const shots = windows.map((w, n) => ({
    windowId: w.windowId,
    cast: n === 3 ? [] : ['xiaoming', 'teacher'],
    frame: 'location ' + n,
    motion: 'turn around',
  }))
  if (calls === 2) shots[4].windowId = shots[5].windowId
  if (calls === 3) delete shots[2].windowId
  return Response.json({
    choices: [{ message: { content: JSON.stringify({ world: 'workshop', shots: shots.reverse() }) } }],
  })
}
const result = await directFast(take, env, 60, people, mock)
assert.deepEqual(
  result.shots.map((s) => s.cast),
  [
    ['xiaoming', 'teacher'],
    ['xiaoming', 'teacher'],
    ['doctor', 'teacher'],
    [],
    ['doctor', 'xiaomei'],
    ['doctor', 'xiaomei'],
    ['doctor', 'xiaomei'],
    ['xiaoming', 'xiaomei'],
    ['xiaoming', 'xiaomei'],
  ],
)
for (const [n, s] of result.shots.entries()) {
  assert(s.frame.includes('location ' + n))
  if (turns[n].role === 'silent') assert(s.motion.includes(words.slice(s.i, s.j).join(' ')))
}
for (let i = 0; i < 2; i++) await assert.rejects(directFast(take, env, 60, people, mock), /video_alignment/)
assert.equal(calls, 3)
console.log(
  'PASS 60s, 9 windows, 2 actors, absence and reentry, reset, silent actions, reversed response and missing/duplicate range rejection.',
)
