// Two independent fixtures exercise the actual writer contract and a user edit.
// The existing guided test intercepts the director, image and video providers.
import assert from 'node:assert/strict'
import { writeDraft } from '../src/stickman/writing.ts'
import { parseScript, readBackground, backgroundLimit } from '../src/stickman/script.ts'
import { references } from '../src/stickman/identities.ts'
import { validateText } from '../src/stickman/create.ts'
import { origin } from '../commerce/tests/fixture.ts'

export async function backgroundFixture({ db, sqlite, context, env, instant, duration, sample }) {
  assert.equal(duration, instant ? 60 : 30)
  const source =
    sample?.source ??
    (instant ? 'How can I find the center of a paper circle?' : '写一段两个朋友修理旧钟的对话。')
  const script =
    sample?.lines.join('\n') ??
    (instant
      ? [
          'Narrator: Imagine you cut a circle out of a piece of paper. Now you want to draw a tiny dot in the middle. You could try to guess where it goes. But what if you want to find the center with just your hands?',
          'Narrator: Fold the circle so that one half fits right over the other. Run a finger along the fold and open the paper. That line passes through the center, but we still need to find the exact spot.',
          'Narrator: Turn the paper and fold it in half again, this time in a different direction. Open it up and look where the two lines cross. Both lines go through the center, so their crossing tells you where to put the dot.',
        ].join('\n')
      : [
          '旁白：墙上的老钟已经停了好几年，今天两个朋友打算把它修好。',
          '主角：你听，明明还有声音，为什么指针不动呢？',
          '配角：你看，长针和短针碰在了一块儿，谁也走不动了。',
          '旁白：他们小心地把两根针分开，又把钟挂了回去。',
          '主角：走了，真的走了！',
          '配角：走是走了，可现在到底是几点呀？',
        ].join('\n'))
  const original =
    sample?.background ??
    (instant ? 'A quiet craft room at noon with a cobalt cutting mat.' : '白天，修理铺里有一张木桌。')
  const background = sample?.background ?? (instant ? original : '夜晚的旧阁楼，斜窗下有一盏琥珀色的台灯。')
  const delivery = sample?.delivery ?? (instant ? 'narration' : 'mixed')
  const key = crypto.randomUUID()
  let writes = 0
  const ask = () =>
    writeDraft(
      db,
      context,
      new Request(origin, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
        body: JSON.stringify({
          mode: 'topic',
          engine: 'fast',
          source,
          duration,
          language: 'auto',
          delivery,
          recommend: true,
        }),
      }),
      env,
      async (_, init) => {
        writes++
        const { messages } = JSON.parse(init.body)
        assert.match(messages[0].content, /"background"/)
        assert.match(messages[0].content, /SEPARATELY/)
        assert.match(messages[0].content, /consequence/)
        assert.match(messages[0].content, /causal mechanism/)
        assert.match(messages[0].content, /"script" alone is timed/)
        assert.equal(JSON.parse(messages[1].content).source, source)
        return Response.json({
          choices: [
            {
              message: {
                content: JSON.stringify({ background: original, script, cast: { lead: { glasses: true } } }),
              },
            },
          ],
        })
      },
    )
  const draft = await ask()
  assert.deepEqual(draft, await ask())
  assert.equal(writes, 1)
  assert.equal(draft.background, original)
  assert.equal(draft.hints.lead.glasses, true)
  assert.equal(readBackground('  '), undefined)
  assert.equal(readBackground('x'.repeat(backgroundLimit)).length, backgroundLimit)
  for (const v of [false, {}, null, 'x'.repeat(backgroundLimit + 1), 'bad\x00']) {
    assert.throws(() => readBackground(v), /invalid_background/)
  }
  const text = validateText(draft.draft, delivery, duration, [], true)
  const parsed = parseScript(draft.draft)
  if (sample) {
    assert(parsed.units > (instant ? 170 : 160))
    assert.equal(parsed.cues.filter((c) => c.role === 'silent').length, 5)
    console.log({ spoken: parsed.units - parsed.actionUnits, actions: parsed.actionUnits })
  }
  const marker = sample?.marker ?? (instant ? 'cobalt' : '琥珀色')
  const checked = {
    source: { text: draft.draft, background, writingId: draft.id, delivery },
    people: Object.fromEntries(references(draft.draft).map((p) => [p.id, p.id])),
    marker,
    voice(input) {
      assert.equal(input.text, text)
      assert(!JSON.stringify(input).includes(marker))
      assert(!('background' in input || 'background' in input.speechPlan))
    },
    direction(messages) {
      const data = JSON.parse(messages[1].content)
      assert.equal(data.background, background)
      assert.equal(data.script, text)
      assert(!JSON.stringify(data.windows).includes(marker))
      assert.match(messages[0].content, /approved visual context/)
      if (sample) {
        const beats = data.windows.flatMap((w) => w.beats)
        assert(beats.every((b) => b.until >= b.offset))
        const silent = beats.filter((b) => b.role === 'silent')
        assert(silent.length >= 5)
        assert(silent.every((b) => !b.speakerId))
        if (!instant) {
          assert(silent[0].entrance && silent[0].references.includes('xiaomei'))
          assert(beats.some((b) => b.speakerId === 'xiaoming'))
          assert(!beats.some((b) => b.speakerId === 'xiaomei'))
          assert(!parsed.speechText.includes('小明'))
        }
        console.log('silent seconds', silent.reduce((t, b) => t + b.until - b.offset, 0).toFixed(1))
      }
    },
    revision() {
      const saved = sqlite
        .prepare('SELECT script,original_script,speech_plan FROM sm_revisions WHERE writing_id=?')
        .get(key)
      assert.equal(saved.original_script, draft.draft)
      assert.equal(saved.script, text)
      assert.equal(JSON.parse(saved.speech_plan).background, background)
      console.log('OK background: writer replay, direction, voice isolation, saved revision')
    },
  }
  return checked
}
