import assert from 'node:assert/strict'
import { fromRow } from '../src/stickman/cast.ts'
import catalog from '../renderer/story/cast.json' with { type: 'json' }

export async function checkLooks({ save, duo, f, context }) {
  const first = {
    ...duo,
    lead: {
      age: 'senior',
      build: 'regular',
      hair: 'bun',
      hairColor: 'silver',
      beard: 'none',
      outfit: 'coat',
      accessory: 'badge',
      color: 'lagoon',
      hat: 'plain',
      glasses: true,
    },
    guest: {
      age: 'adult',
      build: 'athletic',
      hair: 'crop',
      hairColor: 'brown',
      beard: 'short',
      outfit: 'overalls',
      accessory: 'none',
      color: 'honey',
      hat: 'helmet',
      glasses: false,
    },
  }
  const second = {
    ...duo,
    lead: {
      age: 'adult',
      build: 'slender',
      hair: 'pony',
      hairColor: 'ginger',
      beard: 'none',
      outfit: 'tee',
      accessory: 'scarf',
      color: 'denim',
      hat: 'plain',
      glasses: false,
    },
    guest: {
      age: 'child',
      build: 'round',
      hair: 'bob',
      hairColor: 'brown',
      beard: 'none',
      outfit: 'hoodie',
      accessory: 'none',
      color: 'rose',
      hat: 'beanie',
      glasses: true,
    },
  }
  const read = (version) =>
    fromRow(
      f.sqlite
        .prepare("SELECT version,spec FROM sm_characters WHERE account_id=? AND id='default' AND version=?")
        .get(context.accountId, version),
    )
  assert.deepEqual(read(2).spec, duo)
  for (const key of [...Object.keys(catalog.features), 'hat', 'glasses', 'color', 'alien']) {
    await assert.rejects(
      save(2, { ...first, lead: { ...first.lead, [key]: '__proto__' } }),
      /invalid_character/,
    )
  }
  for (const [key, values] of Object.entries(catalog.features)) {
    for (const value of Object.keys(values)) {
      const spec = { ...duo, guest: { ...duo.guest, [key]: value } }
      assert.deepEqual(fromRow({ version: 2, spec: JSON.stringify(spec) }).spec, spec)
    }
  }
  assert.deepEqual((await save(2, first)).spec, first)
  await assert.rejects(save(2, second), /character_conflict/)
  assert.deepEqual((await save(3, second)).spec, second)
  assert.deepEqual(read(3).spec, first)
  assert.deepEqual(read(4).spec, second)
  const third = {
    ...duo,
    lead: { ...second.guest, hat: 'helmet', accessory: 'badge' },
    guest: first.lead,
    dialogue: false,
  }
  assert.deepEqual((await save(4, third)).spec, third)
  function verify(expected, roles) {
    return ({ source, report, timeline }) => {
      assert.deepEqual(source.cast.spec, expected)
      assert.deepEqual(report.cast.spec, expected)
      assert(report.looks.length >= 3)
      for (const key of roles) {
        const p = expected[key]
        const seen = report.looks.filter((v) => v.roles[key])
        assert(seen.length >= 2)
        for (const { roles } of seen) {
          assert.deepEqual(roles[key].worn, [p.hat + '/' + p.color + '/' + (p.glasses ? 'glasses' : 'clear')])
        }
        if (!report.actionOnly) assert(report.delivery.mouthFrames[key] > 0)
      }
      assert.equal(report.motion.maxGripError, 0)
      assert.equal(report.motion.maxFloorError, 0)
      assert(timeline.shots.length >= 4)
      if (report.actionOnly) assert(report.motion.handSamples > 0)
    }
  }
  return [
    [
      'wear-and-hold',
      'A girl takes off her glasses. She puts the glasses on again. She picks up a key from the desk. She holds the key. She waves to the teacher.',
      {
        version: 5,
        mode: 'action',
        verify({ report, timeline }) {
          const wear = report.looks.flatMap((s) => s.roles.lead?.worn ?? [])
          assert(!report.warnings.some((w) => w.code === 'guest_unavailable'))
          assert.equal(timeline.shots[0].handling.events[0].kind, 'remove')
          assert.equal(report.looks[0].roles.lead.worn.at(-1), 'helmet/rose/clear')
          assert(wear.includes('helmet/rose/clear'))
          assert(timeline.shots.at(-1).features.includes('wave'))
          assert(report.looks.at(-1).freeWaves > 0)
          for (const s of report.looks.slice(2)) assert.deepEqual(s.roles.lead.worn, ['helmet/rose/glasses'])
          assert.equal(report.motion.maxGripError, 0)
          assert(report.motion.handSamples > 0)
        },
      },
    ],
    [
      'glasses',
      'The girl walks across the room. She removes her glasses. She sets the glasses on the table. She picks up the glasses. She puts on the glasses. She waves goodbye.',
      {
        version: 5,
        mode: 'action',
        verify({ report, timeline }) {
          const wear = report.looks.flatMap((s) => s.roles.lead?.worn ?? [])
          assert(wear.includes('helmet/rose/clear'))
          assert.equal(wear.at(-1), 'helmet/rose/glasses')
          assert.deepEqual(report.looks.at(-1).roles.lead.worn, ['helmet/rose/glasses'])
          assert(report.looks.at(-1).freeWaves > 0)
          assert(!report.warnings.some((w) => w.code === 'guest_unavailable'))
          assert(timeline.shots.at(-1).features.includes('wave'))
          assert.equal(report.motion.maxGripError, 0)
          assert.equal(report.motion.maxFloorError, 0)
          assert(report.motion.handSamples > 0)
        },
      },
    ],
    [
      'greet',
      '小女孩走到房间中央。她停下脚步。她向我们挥手。她转过身。她走到门边。她再次挥手。',
      {
        version: 5,
        mode: 'action',
        lines: [
          'The girl walks to the center of the room',
          'She stops',
          'She waves to us',
          'She turns around',
          'She walks to the door',
          'She waves again',
        ],
        verify({ source, report, timeline }) {
          assert.deepEqual(source.cast.spec, third)
          assert(report.looks.length >= 3)
          assert.equal(timeline.shots.filter((s) => s.features?.includes('wave')).length, 2)
          assert(timeline.shots.every((s) => s.item !== 'water-wave'))
          assert.equal(report.motion.maxFloorError, 0)
        },
      },
    ],
    [
      'seated',
      'The girl sits on the chair. She removes her hat. She places the hat on the desk. She stands up from the chair. She picks up the hat. She puts on the hat. She waves.',
      {
        version: 5,
        mode: 'action',
        verify({ source, report, timeline }) {
          assert.deepEqual(source.cast.spec, third)
          const states = report.looks.flatMap((s) => s.roles.lead?.worn ?? [])
          assert(states.includes('helmet/rose/glasses'))
          assert(states.includes('none/rose/glasses'))
          assert.equal(report.motion.maxGripError, 0)
          assert.equal(report.motion.maxFloorError, 0)
          assert.equal(report.motion.props.maxSupportError, 0)
          assert(report.motion.handSamples > 0)
          const actions = timeline.shots.flatMap((shot) => shot.handling?.events.map((e) => e.kind) ?? [])
          assert(actions.includes('sit') && actions.includes('stand'))
        },
      },
    ],
    [
      'shift',
      [
        'Lead: What do you think is making that noise? I can hear it all the way from my desk.',
        'Guest: It started when I turned the lights on this morning.',
        'Lead: Please turn them off for a second. Now listen to the room.',
        'Guest: I can still hear it behind me.',
        'Lead: Wait a minute. Is that your phone in your pocket?',
        'Guest: Oh. I forgot to stop the alarm.',
      ].join('\n'),
      { version: 3, verify: verify(first, ['lead', 'guest']) },
    ],
    [
      'hands',
      'She picks up a sheet of paper from the desk. She folds the paper in half. She opens the box. She puts the paper inside the box. She closes the lid. She lifts the box and hands it to the girl. The girl places the box on the table.',
      { version: 4, mode: 'action', verify: verify(second, ['lead']) },
    ],
  ]
}
