import assert from 'node:assert/strict'
import { castScript, readHints, readLocks } from '../src/stickman/casting.ts'
import { parseScript } from '../src/stickman/script.ts'
import { fromRow, latestCast } from '../src/stickman/cast.ts'
import { writeDraft } from '../src/stickman/writing.ts'

const scene = [
  'Lead: I kept this seed in my pocket all winter. I nearly forgot what it was for.',
  'Guest: Can something that small really turn into a tree as tall as the house?',
  'Action: She looks down at the seed.',
  'Lead: We can plant it by the gate and find out together.',
  'Guest: Then let me get some water before we start.',
].join('\n')
const raw = {
  lead: { age: 'senior', hair: 'sweep', color: 'pine', beard: 'short', outfit: 'overalls', voice: 'am_echo' },
  guest: { age: 'child', hair: 'pony', color: 'honey', outfit: 'hoodie', voice: 'af_bella', note: 'discard' },
}
const solo =
  'A retired teacher in a blue blazer walks into the studio. She looks at us. She raises her hand. She waves. She smiles at us. She takes a seat on the chair.'
const cn = [
  ['奶奶', '你猜这张小小的纸船票能带我们去哪里呀？', 'Guess where this little paper ticket can take us'],
  ['男孩', '我猜是去很远很远的海岛上看海鸥。', 'I think we will see gulls on a distant island'],
  ['奶奶', '今天的船长刚刚决定要先绕过沙发。', 'The captain wants to sail around the sofa'],
  ['男孩', '那我现在就把客厅里的大枕头搬走。', 'I will move the big pillow right away'],
]
const textZh = cn.map(([tag, body]) => tag + '：' + body).join('\n')
const en = [
  'Nurse: What did you find in the pocket of that old jacket this morning?',
  'Grandfather: A tiny paper star. My daughter made it on her first day at school.',
  'Nurse: How long have you kept it with you?',
  'Grandfather: Nearly forty years. Now she teaches in the same room where she made it.',
].join('\n')
export async function checkCasting({ f, context, request, submit, balance, save, duo }) {
  const saved = {
    ...duo,
    lead: { ...duo.lead, hair: 'bun', outfit: 'knit', color: 'slate' },
    voice: 'af_bella',
    guestVoice: 'am_echo',
  }
  await save(2, saved)
  const cast = (text, locks = {}, hints) => castScript(text, saved, locks, hints)
  assert.deepEqual(
    readHints({ lead: { glasses: 'yes', hair: 'path/to/file', voice: 'other' }, guest: 3 }),
    undefined,
  )
  assert.deepEqual(readHints({ lead: { age: 'child', color: [], extra: 'no' }, guest: {} }), {
    lead: { age: 'child' },
  })
  for (const input of [null, [], false, { hat: 'black' }, { lead: 1 }, { voice: 'lead' }, { guest: null }])
    assert.throws(() => readLocks(input), /invalid_character/)
  const hints = readHints(raw)
  for (let mask = 0; mask < 16; mask++) {
    const keys = ['lead', 'guest', 'voice', 'guestVoice']
    const locks = readLocks(Object.fromEntries(keys.map((key, i) => [key, !!(mask & (1 << i))])))
    for (const narrator of ['auto', 'am_michael', 'af_heart', 'af_bella', 'am_echo']) {
      const snapshot = structuredClone(saved)
      const a = castScript(scene, saved, locks, hints, narrator)
      for (const k of keys) if (locks[k]) assert.deepEqual(a.spec[k], saved[k])
      assert.notEqual(a.spec.voice, a.spec.guestVoice)
      if (!locks.voice) assert.notEqual(a.spec.voice, narrator)
      if (!locks.guestVoice) assert.notEqual(a.spec.guestVoice, narrator)
      assert.deepEqual(saved, snapshot)
      assert.deepEqual(a, castScript(scene, saved, locks, hints, narrator))
      assert.deepEqual(fromRow({ version: 3, spec: JSON.stringify(a.spec) }).spec, a.spec)
    }
  }
  for (const [input, traits] of [
    ['一位戴眼镜的女医生正在写字。', { glasses: true, outfit: 'coat' }],
    ['An elderly carpenter in a green shirt walks in.', { age: 'senior', color: 'pine' }],
    ['一个短发小学生戴着黄色安全帽走进房间。', { age: 'child', hat: 'helmet', hair: 'crop', color: 'honey' }],
    ['The baker is waiting by the window.', { hat: 'toque', outfit: 'apron' }],
    ['The gardener has a red apron.', { color: 'coral', outfit: 'apron' }],
    ['女孩扎着马尾走进教室。', { hair: 'pony', age: 'child' }],
    ['The runner is wearing a blue cap.', { build: 'athletic', hat: 'cap', color: 'denim' }],
    ['一名带着耳麦的客服开始工作。', { accessory: 'headset' }],
  ])
    for (const [k, v] of Object.entries(traits)) assert.equal(cast(input).spec.lead[k], v, input + ' ' + k)
  assert.equal(cast(solo).spec.dialogue, false)
  assert.equal(cast('A little girl picks up an old photo.').spec.lead.age, 'child')
  assert.equal(cast('七十二岁的医生停下脚步。').spec.lead.age, 'senior')
  assert.equal(cast('The 12-year-old student watches the clock.').spec.lead.age, 'child')
  assert.equal(cast('护士姐姐穿上白大褂。她对我们笑。').spec.dialogue, false)
  assert.equal(cast('A woman says, "I am ready. I want to be a pilot." She gets up.').spec.dialogue, false)
  assert.deepEqual(
    cast('小林穿着黄色卫衣。阿周戴眼镜。小林招手。').bindings.map((a) => a.role),
    ['lead', 'guest', 'lead'],
  )
  assert.deepEqual(
    cast('Mara walks in. Fred waves. Mara sits down.').bindings.map((a) => a.role),
    ['lead', 'guest', 'lead'],
  )
  assert.equal(cast('一位老人向我们点头。我们看着他走进院子。').spec.dialogue, false)
  assert.equal(cast('A woman turns to the camera. We hear her voice.').spec.dialogue, false)
  assert.equal(cast('旁白：欢迎来到这里。\n设备：请往前走。\n画外音：等等。').spec.dialogue, false)
  assert.equal(cast('他把钥匙递给她。').spec.dialogue, true)
  assert.equal(cast('I meet an old friend. She waves at me.').spec.dialogue, true)
  assert.equal(cast(scene, {}, hints).bindings[0].role, 'guest')
  assert.deepEqual(
    cast('男孩把球递给爷爷。爷爷笑了。男孩也笑了。').bindings.map((v) => v.role),
    ['lead', 'guest', 'lead'],
  )
  assert.equal(cast('The boy helps a girl with a ponytail. She opens a book.').spec.guest.hair, 'pony')
  assert.deepEqual(
    parseScript(textZh).cues.map((v) => v.role),
    ['lead', 'guest', 'lead', 'guest'],
  )
  assert.deepEqual(parseScript('时间：傍晚。\n地点：海边。').cues, [])
  const id = crypto.randomUUID()
  const env = {
    STICKMAN_LLM_ENABLED: 'true',
    STICKMAN_LLM_BASE_URL: 'https://api.deepseek.com',
    STICKMAN_LLM_MODEL: 'deepseek-flash',
    STICKMAN_LLM_API_KEY: 'offline-only',
  }
  let calls = 0
  const ask = () =>
    writeDraft(
      f.db,
      context,
      request(
        {
          source: 'An old gardener plants a tree with his young niece',
          mode: 'topic',
          language: 'auto',
          delivery: 'auto',
        },
        id,
      ),
      env,
      async (_, opts) => {
        calls++
        const prompt = JSON.parse(opts.body).messages[0].content
        assert.match(prompt, /visible guest/)
        return Response.json({
          choices: [{ message: { content: JSON.stringify({ script: scene, cast: raw }) } }],
        })
      },
    )
  const draft = await ask()
  assert.deepEqual(draft.hints, hints)
  assert.deepEqual(await ask(), draft)
  assert.equal(calls, 1)
  assert.equal(await balance(), 900)
  const pinned = (job) =>
    JSON.parse(
      f.sqlite
        .prepare('SELECT r.speech_plan FROM sm_revisions r JOIN sm_jobs j ON j.revision_id=r.id WHERE j.id=?')
        .get(job).speech_plan,
    ).casting
  const payload = { text: scene, writingId: id, characterVersion: 3, casting: {} }
  await assert.rejects(submit({ ...payload, casting: { lead: 'yes' } }), /invalid_character/)
  const key = crypto.randomUUID(),
    job = await submit(payload, key)
  assert.deepEqual(pinned(job.id), cast(scene, {}, hints))
  await assert.rejects(submit({ ...payload, casting: { guest: true } }, key), /idempotency_conflict/)
  const retry = { ...payload, casting: undefined, reuseCast: job.id }
  await assert.rejects(submit(retry), /invalid_character/)
  // Isolated fixture. Simulate a terminal failure and a change to saved defaults.
  f.sqlite.prepare("UPDATE sm_jobs SET state='failed' WHERE id=?").run(job.id)
  assert.equal(await balance(), 900)
  await save(3, { ...duo, voice: 'af_bella' })
  assert.equal((await submit(payload, key)).id, job.id)
  await assert.rejects(submit({ ...retry, text: en }), /invalid_character/)
  await assert.rejects(submit({ ...retry, characterVersion: 4 }), /invalid_character/)
  const again = await submit(retry)
  assert.deepEqual(pinned(again.id), pinned(job.id))
  const edited = await submit({ ...payload, text: en })
  assert.deepEqual(pinned(edited.id), cast(en))
  assert.equal((await latestCast(f.db, context.accountId)).version, 4)
  assert.equal(await balance(), 840)
  console.log(
    'PASS 80 lock and voice combinations, bilingual traits, turn labels, writer hints, retry, edit and isolation',
  )
  function probe(input, args = {}) {
    return ({ source, timeline, report }) => {
      const selection = castScript(input, saved, args.locks ?? {}, args.hints, args.narratorVoice)
      assert.deepEqual(source.speechPlan.casting, selection)
      assert.deepEqual(source.cast.spec, selection.spec)
      assert.deepEqual(report.cast.spec, selection.spec)
      assert(!report.warnings.some((w) => w.code === 'guest_unavailable'), JSON.stringify(report.warnings))
      const turns = timeline.deliveryTrack.turns
      assert.equal(source.text, parseScript(input).text)
      if (!selection.spec.dialogue) {
        assert(timeline.shots.every((s) => s.actor === 'lead' && s.performer === 'lead'))
        assert(!report.looks.some((s) => s.roles.guest))
        if (selection.spec.lead.glasses) {
          for (const shot of report.looks) assert(shot.roles.lead.worn.every((v) => v.endsWith('/glasses')))
          assert(
            !timeline.shots.some(
              (s) => s.item === 'tumbler-glass' || s.handling?.events.some((e) => e.kind === 'wear'),
            ),
          )
        }
        assert(report.looks.length >= 3)
      } else {
        for (const role of ['lead', 'guest']) {
          const points = turns.filter((t) => t.role === role)
          assert(points.length >= 2)
          assert.equal(new Set(points.map((t) => t.voice)).size, 1)
          const expected = role === 'lead' ? selection.spec.voice : selection.spec.guestVoice
          const cnVoices = {
            af_heart: 'zf_xiaoxiao',
            af_bella: 'zf_xiaobei',
            am_michael: 'zm_yunxi',
            am_echo: 'zm_yunjian',
          }
          assert.equal(points[0].voice, source.deliveryTrack.unit === 'glyph' ? cnVoices[expected] : expected)
          assert(report.delivery.mouthFrames[role] > 0)
        }
        assert.equal(report.delivery.voices.length, args.narratorVoice ? 3 : 2)
        if (args.narratorVoice)
          assert(turns.some((t) => t.role === 'narrator' && t.voice === args.narratorVoice))
        assert(report.looks.some((s) => s.roles.lead))
        assert(report.looks.some((s) => s.roles.guest))
      }
    }
  }
  const test = (name, input, opts = {}) => [
    name,
    input,
    { version: 3, locks: {}, ...opts, verify: probe(input, opts) },
  ]
  const dialogue = [
    ...cn,
    ['奶奶', '等一下我们还少了一件出门最重要的东西呢。', 'Wait we still need one important thing'],
    ['男孩', '我知道了是给船长和水手准备的午饭。', 'I know we need lunch for the captain and the sailor'],
  ]
  const interview =
    en +
    '\nNurse: Has she ever seen that little star again?\nGrandfather: Every time she visits I give it back to her for a minute.'
  return [
    test(
      'audience',
      '一位戴眼镜的老医生走进房间。她朝我们点了点头。她拿起桌上的书。她打开书。她抬头朝我们微笑。',
      {
        mode: 'action',
        lines: [
          'An elderly doctor wearing glasses enters the room',
          'She nods at us',
          'She picks up a book from the desk',
          'She opens the book',
          'She smiles at us',
        ],
      },
    ),
    test(
      'mixed',
      [
        'Narrator: A chef and a girl meet in a quiet kitchen before sunrise.',
        'Chef: This morning you can choose the shape of every loaf we bake.',
        'Girl: Can we make a round one for the sun and a long one for the moon?',
        'Chef: Of course. And what will we do with all these little pieces?',
        'Girl: We can turn them into stars.',
        'Narrator: Soon the whole sky is on the table.',
      ].join('\n'),
      { narratorVoice: 'am_echo' },
    ),
    test('observer', solo, { mode: 'action' }),
    test('suggested', scene, { writingId: id, hints }),
    test('short-cn', textZh, { fail: 'container_409', lines: cn.map((r) => r[2]) }),
    test('short-en', en, { fail: 'container_409', locks: { lead: true, guestVoice: true } }),
    test('named', dialogue.map(([tag, body]) => tag + '：' + body).join('\n'), {
      lines: dialogue.map((r) => r[2]),
    }),
    test('locked', interview, { locks: { lead: true, guestVoice: true } }),
  ]
}
