// New stand-alone casting checks. With a folder, replay a single local
// checkpoint using the same automatic selection as preview and submission.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { castScript, readHints } from '../src/stickman/casting.ts'
import { initial } from '../src/stickman/cast.ts'

const select = (script, locks = {}, hints = {}) => castScript(script, initial.spec, locks, hints).spec
const line =
  'Narrator: A queen walks along the old road.\nAction: A boy in the stands cheers.\nGuest: What a wonderful day.\nLead: I am so glad you came.'
const pair = select(line)
assert.equal(pair.lead.hat, 'crown')
assert.equal(pair.lead.age, 'adult')
assert.equal(pair.guest.age, 'adult')
assert(!pair.lead.beard)
assert.equal(pair.guest.outfit, 'blazer')
assert.equal(select(line, { lead: true }).lead.hat, 'cap')
assert.equal(select(line, { guest: true }).guest.hat, 'beanie')
assert.equal(select('一位女王走进了花园。前排的小男孩挥挥手。').lead.hat, 'crown')
assert.equal(select('一位女王走进了花园。前排的小男孩挥挥手。').lead.age, 'adult')
assert.equal(select('A little boy rides his bike.').lead.age, 'child')
assert.equal(select('The boy wears a crown and a blue shirt.').lead.hat, 'crown')
assert.equal(select('A woman holds a box in her bare hands.').lead.outfit, 'tee')
assert.equal(select('The lead is wearing shorts and waves.').lead.outfit, 'shorts')
assert.equal(select('A rider wears a helmet.').lead.hat, 'helmet')
assert.equal(select('A doctor arrives. A spectator in the crowd laughs.').lead.outfit, 'coat')
assert.equal(select('A woman thinks of the word “king”.').lead.hat, 'plain')
assert.equal(select('A teacher arrives.\nLead: I am a queen in a story.').lead.hat, 'plain')
console.log('PASS automatic wardrobe, two languages, audience isolation, independent locks and explicit cues')
if (process.argv[2]) {
  const base = resolve(process.argv[2])
  const read = (key) => JSON.parse(readFileSync(resolve(base, 'original', key + '.json')))
  const src = read('source'),
    input = read('input')
  assert.equal(src.text, src.draft)
  assert.equal(input.cast.version, initial.version)
  const { speechPlan } = input
  assert.deepEqual(speechPlan.casting.locks, {})
  const result = castScript(
    src.text,
    initial.spec,
    speechPlan.casting.locks,
    readHints(src.info.cast),
    speechPlan.narrator,
  )
  for (const key of ['voice', 'guestVoice']) assert.equal(result.spec[key], input.cast.spec[key])
  speechPlan.casting = result
  input.cast.spec = result.spec
  const out = resolve(base, 'test')
  mkdirSync(out, { recursive: true })
  writeFileSync(resolve(out, 'input.json'), JSON.stringify(input))
  copyFileSync(resolve(base, 'original', 'voice.wav'), resolve(out, 'voice.wav'))
  console.log('PASS local recast, original voice pair retained')
}
