import assert from 'node:assert/strict'
import { alternateLook, castScript, readEdits, keepLocked } from '../src/stickman/casting.ts'
import { latestCast } from '../src/stickman/cast.ts'
import { writeDraft } from '../src/stickman/writing.ts'
import { parseScript } from '../src/stickman/script.ts'
import catalog from '../renderer/story/cast.json' with { type: 'json' }

const lines = [
  ['奶奶', '今天你能帮我选一张最漂亮的明信片吗？', 'Can you help me choose a postcard today'],
  ['男孩', '我喜欢这张蓝色的。上面的海好像在动。', 'I like this blue one.', 'The sea looks alive.'],
  ['奶奶', '那就选这张吧。你想在后面写些什么？', 'Then let us take it.', 'What shall we write on the back'],
  ['男孩', '我想请你下个星期再和我一起去海边散步。', 'Please walk along the beach with me again next week'],
  ['奶奶', '好呀。这一次我们早点出门去看日出。', 'Yes.', 'We can leave early to watch the sunrise'],
  ['男孩', '那我现在就把闹钟放在我的枕头旁边。', 'I will put my clock beside my pillow now'],
]
const draft = [
  'Narrator: A mechanic and his daughter are closing their shop when they hear a tiny bell.',
  'Lead: I thought you put all the tools away. Did you leave something on the floor?',
  'Guest: I left a little gift on your desk. Look inside the small brown box.',
  'Lead: Is this the bell from my first bike?',
  'Guest: Yes. Now you can ride to work with me.',
].join('\n')
const cn = lines.map(([tag, text]) => tag + '：' + text).join('\n')

export async function checkReview({ f, context, request, submit, balance, duo }) {
  const old = structuredClone(duo)
  const same = { lead: { color: 'pine', voice: 'af_heart' }, guest: { color: 'pine', voice: 'af_heart' } }
  const base = castScript(draft, duo, {}, same).spec
  assert.notEqual(base.lead.color, base.guest.color)
  const selected = alternateLook(base.lead, base.guest)
  assert.notEqual(selected.hair, base.guest.hair)
  for (const lead of [true, false]) {
    const result = castScript(draft, duo, { lead }, same, 'auto', {
      lead: selected,
      voice: 'am_michael',
    }).spec
    assert.deepEqual(result.guest, base.guest)
    assert.equal(result.guestVoice, base.guestVoice)
  }
  const voices = Object.keys(catalog.voices)
  for (const narrator of ['auto', ...voices]) {
    for (const voice of voices) {
      for (const guestVoice of voices) {
        if (voice === guestVoice) continue
        const preset = { ...duo, voice, guestVoice }
        for (const key of ['voice', 'guestVoice']) {
          const out = castScript(draft, preset, { [key]: true }, same, narrator).spec
          assert.equal(out[key], preset[key])
          assert.notEqual(out.voice, out.guestVoice)
          assert.notEqual(out[key === 'voice' ? 'guestVoice' : 'voice'], narrator)
        }
      }
    }
  }
  for (const [key, values] of Object.entries(catalog.features)) {
    for (const value of Object.keys(values)) {
      const lead = { ...duo.lead, [key]: value }
      const varied = alternateLook(lead, duo.guest)
      assert.deepEqual(readEdits({ lead: varied }), { lead: varied })
      assert.notEqual(varied.color, lead.color)
      assert.notEqual(varied.color, duo.guest.color)
      assert.notEqual(varied.hair, lead.hair)
      for (const property of ['age', 'outfit', 'hat', 'glasses', 'accessory'])
        assert.equal(lead[property], varied[property])
    }
  }
  const bad = [
    null,
    [],
    true,
    { lead: {} },
    { guest: null },
    { bindings: [] },
    { dialogue: true },
    { voice: 'bogus' },
    { voice: 'af_bella', guestVoice: 'af_bella' },
    { lead: { ...duo.lead, age: 'unknown' } },
    { lead: { ...duo.lead, image: 'private' } },
    { lead: { ...duo.lead, glasses: 1 } },
  ]
  for (const edits of bad) await assert.rejects(submit({ text: cn, casting: {}, edits }), /invalid_character/)
  await assert.rejects(submit({ text: cn, edits: { lead: duo.lead } }), /invalid_character/)
  await assert.rejects(
    submit({ text: cn, characterVersion: 2, casting: { voice: true }, edits: { guestVoice: duo.voice } }),
    /invalid_character/,
  )
  assert.deepEqual(await latestCast(f.db, context.accountId), { version: 2, spec: duo })
  const hints = {
    lead: { outfit: 'overalls', color: 'honey', voice: 'am_michael' },
    guest: { hair: 'pony', voice: 'af_bella', age: 'child' },
  }
  const env = {
    STICKMAN_LLM_ENABLED: 'true',
    STICKMAN_LLM_BASE_URL: 'https://api.deepseek.com',
    STICKMAN_LLM_MODEL: 'deepseek-flash',
    STICKMAN_LLM_API_KEY: 'offline-only',
  }
  const writing = await writeDraft(
    f.db,
    context,
    request({ source: 'A gift in a repair shop', mode: 'topic', language: 'en', delivery: 'auto' }),
    env,
    async () =>
      Response.json({ choices: [{ message: { content: JSON.stringify({ script: draft, cast: hints }) } }] }),
  )
  const first = castScript(draft, duo, {}, hints)
  const changes = {
    lead: {
      ...alternateLook(first.spec.lead, first.spec.guest),
      hat: 'helmet',
      glasses: true,
      color: 'pine',
    },
    guest: { ...first.spec.guest, hair: 'bob' },
    guestVoice: 'af_heart',
    voice: 'am_michael',
  }
  const locks = { lead: true, guestVoice: true }
  const kept = keepLocked(changes, locks)
  assert.deepEqual(kept, { lead: changes.lead, guestVoice: 'af_heart' })
  const rewritten = castScript(cn, duo, locks, undefined, 'auto', kept)
  assert.deepEqual(rewritten.spec.lead, changes.lead)
  assert.equal(rewritten.spec.guestVoice, 'af_heart')
  assert.notEqual(rewritten.spec.guest.hair, 'bob')
  const child = castScript(cn, duo, {})
  const manual = {
    guest: {
      ...alternateLook(child.spec.guest, child.spec.lead),
      outfit: 'overalls',
      hat: 'cap',
      color: 'honey',
    },
    voice: 'af_bella',
    guestVoice: 'am_echo',
  }
  assert.deepEqual(duo, old)
  assert.equal(await balance(), 900)
  const verify =
    (sourceText, expected, voices) =>
    ({ source, timeline, report }) => {
      assert.equal(source.text, parseScript(sourceText).text)
      assert.deepEqual(source.cast.spec, expected.spec)
      assert.deepEqual(source.speechPlan.casting, expected)
      assert.deepEqual(report.cast.spec, expected.spec)
      for (const [role, voice] of Object.entries(voices)) {
        const turns = timeline.deliveryTrack.turns.filter((t) => t.role === role)
        assert(turns.length > 0 && turns.every((t) => t.voice === voice))
        if (role === 'narrator') continue
        assert(report.delivery.mouthFrames[role] > 0)
        const seen = report.looks.filter((s) => s.roles[role])
        assert(seen.length > 1)
        const p = expected.spec[role]
        for (const s of seen)
          assert.deepEqual(s.roles[role].worn, [
            p.hat + '/' + p.color + '/' + (p.glasses ? 'glasses' : 'clear'),
          ])
      }
      assert(!report.warnings.some((w) => w.code === 'guest_unavailable'))
    }
  const enCast = castScript(draft, duo, locks, hints, 'am_echo', changes)
  const cnCast = castScript(cn, duo, { guest: true, voice: true }, {}, 'auto', manual)
  console.log('PASS edited look options, independent locks, default isolation and malformed payloads')
  return [
    [
      'topic',
      draft,
      {
        locks,
        edits: changes,
        writingId: writing.id,
        narratorVoice: 'am_echo',
        verify: verify(draft, enCast, { lead: 'am_michael', guest: 'af_heart', narrator: 'am_echo' }),
      },
    ],
    [
      'script',
      cn,
      {
        locks: { guest: true, voice: true },
        edits: manual,
        lines: lines.flatMap((r) => r.slice(2)),
        verify: verify(cn, cnCast, { lead: 'zf_xiaobei', guest: 'zm_yunjian' }),
      },
    ],
  ]
}
