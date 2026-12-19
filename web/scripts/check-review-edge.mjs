import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { castScript } from '../src/stickman/casting.ts'
import { parseScript } from '../src/stickman/script.ts'
import catalog from '../renderer/story/cast.json' with { type: 'json' }

export async function reviewEdge({ page, responses, calls, errors }) {
  const folder = '../verification/review'
  await mkdir(folder, { recursive: true })
  const original = [
    '奶奶：你看见昨晚挂在院子里的那盏小纸灯了吗？',
    '女孩：看见了。我还以为有一颗星星忘了回家呢。',
    '奶奶：等到天黑以后我们可以再做一盏漂亮的灯。',
    '女孩：我想让它们手拉着手一起走到月亮旁边。',
  ].join('\n')
  const topic = [
    'Narrator: A rainy morning brings two old friends back to their favorite corner of town.',
    'Lead: I have kept your red umbrella in the shop for nearly twenty years.',
    'Guest: I remember that day. You promised me the rain would stop by noon.',
    'Lead: And did it stop?',
    'Guest: It did. I came back because I missed our long walks home.',
    'Narrator: They head out into the rain together.',
  ].join('\n')
  const hints = {
    lead: { hair: 'bun', color: 'plum', age: 'senior', voice: 'af_heart', outfit: 'apron' },
    guest: { hair: 'curls', hat: 'beanie', color: 'honey', age: 'senior', voice: 'am_echo' },
  }
  responses['/api/stickman/write'] = { draft: topic, id: 'preview', language: 'en', hints }
  const story = page.locator('#story')
  const panel = page.locator('.sm-review')
  const field = (name) => page.getByLabel(name, { exact: true })
  const button = (name) => page.getByRole('button', { name })
  const submit = page.locator('.sm-submit')
  const figures = () => panel.locator('canvas').evaluateAll((nodes) => nodes.map((n) => n.toDataURL()))
  const styles = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
  await page.locator('.sm-options summary').first().click()
  await story.fill('Two friends and an umbrella after twenty years')
  await submit.click()
  await panel.waitFor()
  assert.deepEqual(
    calls.map((c) => c.mode),
    ['topic'],
  )
  assert.equal(await story.inputValue(), topic)
  const portraits = await figures()
  assert.equal(portraits.length, 2)
  await field('更换主角形象').click()
  const second = await figures()
  assert.notEqual(second[0], portraits[0])
  assert.equal(second[1], portraits[1])
  await field('还原主角未锁定项').click()
  assert.deepEqual(await figures(), portraits)
  await field('编辑主角形象').click()
  await field('本片主角眼镜').check()
  await field('本片主角帽子').selectOption('toque')
  await field('本片主角发色').selectOption('silver')
  const revised = await figures()
  assert.notEqual(revised[0], portraits[0])
  assert.equal(revised[1], portraits[1])
  for (const width of [1280, 390, 340]) {
    await page.setViewportSize({ width, height: 1000 })
    assert(await styles())
    if (width === 390) await panel.screenshot({ path: folder + '/editor.png' })
  }
  await field('锁定本片主角形象').check()
  assert(await field('更换主角形象').isDisabled())
  await field('本片配角音色').selectOption('am_michael')
  await field('锁定本片配角音色').check()
  assert(await field('本片配角音色').isDisabled())
  await field('本片旁白音色').selectOption('am_echo')
  await field('更换配角形象').click()
  assert.equal((await figures())[0], revised[0])
  assert.notEqual((await figures())[1], portraits[1])
  await story.fill(topic.replace('rainy', 'stormy'))
  assert.equal((await figures())[0], revised[0])
  assert.equal(await field('本片配角音色').inputValue(), 'am_michael')
  await button('恢复 AI 初稿').click()
  assert.deepEqual(await figures(), revised)
  await button('用原输入重写').click()
  await submit.waitFor()
  await page.waitForFunction(() => !document.querySelector('.sm-submit').disabled)
  assert.deepEqual(await figures(), revised)
  assert.equal(calls.length, 2)
  const samples = []
  page.on('request', (req) => {
    if (req.url().includes('/stickman-voices/')) samples.push(req.url().split('/').at(-1))
  })
  await field('试听旁白音色').click()
  await field('停止旁白音色').waitFor()
  await field('试听配角音色').click()
  await field('停止配角音色').waitFor()
  assert.equal(await panel.locator('button[aria-pressed="true"]').count(), 1)
  await field('停止配角音色').click()
  assert.deepEqual(samples.slice(0, 2), ['en-am_echo.mp3', 'en-am_michael.mp3'])
  await page.setViewportSize({ width: 1280, height: 950 })
  await panel.screenshot({ path: folder + '/roles.png' })
  await button(/文案生成/).click()
  await story.fill(original)
  assert(!(await field('锁定本片主角形象').isChecked()))
  assert.equal(await panel.getByText(/主角 · 奶奶/).count(), 1)
  assert.equal(await field('本片配角音色').inputValue(), 'af_bella')
  assert.equal(await field('本片旁白音色').count(), 0)
  await field('试听配角音色').click()
  await field('停止配角音色').waitFor()
  await page.waitForFunction(() =>
    performance.getEntriesByType('resource').some((r) => r.name.endsWith('zh-af_bella.mp3')),
  )
  assert(samples.includes('zh-af_bella.mp3'))
  await page.locator('.sm-options summary').first().click()
  await field('配音方式').selectOption('action')
  assert.equal(await panel.locator('.sm-audition').count(), 0)
  await field('配音方式').selectOption('narration')
  assert.equal(await panel.locator('.sm-audition').count(), 1)
  await field('配音方式').selectOption('auto')
  await page.locator('.sm-options summary').first().click()
  await field('更换配角形象').click()
  const rawLooks = await figures()
  await page.setViewportSize({ width: 390, height: 844 })
  assert(await styles())
  await panel.screenshot({ path: folder + '/roles-cn.png' })
  await button(/主题生成/).click()
  assert.deepEqual(await figures(), revised)
  assert.equal(await field('本片旁白音色').inputValue(), 'am_echo')
  assert.equal(calls.length, 2)
  await submit.click()
  await page.getByText('实际剧本 · 旁白＋角色对白').waitFor()
  assert.equal(calls.length, 3)
  const sent = calls[2]
  assert.equal(sent.text, topic)
  assert.equal(sent.writingId, 'preview')
  assert(sent.edits.lead.glasses)
  assert.equal(sent.edits.lead.hat, 'toque')
  assert.equal(sent.edits.guestVoice, 'am_michael')
  assert.deepEqual(sent.casting, { lead: true, guestVoice: true })
  assert.equal(sent.narratorVoice, 'am_echo')
  assert.equal(sent.edits.guest, undefined)
  const actual = castScript(topic, catalog.defaults, sent.casting, hints, sent.narratorVoice, sent.edits)
  assert.equal(actual.spec.lead.hairColor, 'silver')
  assert.equal(actual.spec.guest.color, 'honey')
  await button(/文案生成/).click()
  assert.deepEqual(await figures(), rawLooks)
  await submit.click()
  await page.waitForFunction(() => !document.querySelector('.sm-submit').disabled)
  assert.equal(calls.length, 4)
  assert.equal(calls[3].text, original)
  assert.deepEqual(calls[3].casting, {})
  assert.deepEqual(Object.keys(calls[3].edits), ['guest'])
  await button(/主题生成/).click()
  await button('返回修改主题').click()
  await page.locator('.sm-instant').click()
  await page.waitForFunction(() => !document.querySelector('.sm-submit').disabled)
  assert.deepEqual(
    calls.slice(4).map((c) => c.mode ?? c.writingId),
    ['topic', 'preview'],
  )
  assert(calls[5].edits.lead.glasses)
  assert.equal(calls[5].edits.guestVoice, 'am_michael')
  assert.equal(parseScript(calls[5].text).units, parseScript(topic).units)
  await field('锁定本片配角音色').uncheck()
  await field('本片主角音色').selectOption('af_bella')
  await field('本片配角音色').selectOption('af_heart')
  await field('锁定本片配角音色').check()
  await button('返回修改主题').click()
  await page.locator('.sm-options summary').first().click()
  assert(await field('锁定主角音色').isDisabled())
  await field('锁定配角音色').uncheck()
  await field('锁定主角音色').check()
  assert.equal(calls.length, 6)
  const decode = await page.evaluate(async (keys) => {
    const ctx = new AudioContext()
    try {
      return await Promise.all(
        ['en', 'zh'].flatMap((lang) =>
          keys.map(async (key) => {
            const res = await fetch('/stickman-voices/' + lang + '-' + key + '.mp3')
            const sound = await ctx.decodeAudioData(await res.arrayBuffer())
            return [sound.duration, sound.getChannelData(0).some((x) => Math.abs(x) > 0.04)]
          }),
        ),
      )
    } finally {
      await ctx.close()
    }
  }, Object.keys(catalog.voices))
  assert.equal(decode.length, 8)
  assert(decode.every(([len, ok]) => len > 1 && len < 8 && ok))
  assert.deepEqual(errors, [])
  console.log(
    'PASS Edge topic, script, isolated role edits, locks, rewrite, audio switching, 8 decoded clips, responsive layout and one click',
  )
}
