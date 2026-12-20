// Edge only. Restrict all unmocked traffic to static, loopback GETs.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import catalog from '../renderer/story/cast.json' with { type: 'json' }
import { script, personal, model } from './inline-story-sample.mjs'
import { readStoryRoles } from '../src/stickman/storyRoles.ts'

const origin = 'http://127.0.0.1:5248'
const out = '../verification/inline-story/'
await mkdir(out, { recursive: true })
const reads = {
  '/api/commerce/entitlements': { units: 900 },
  '/api/commerce/status': { status: 'local' },
  '/api/commerce/account': { accountId: 'fixture', scopeVersion: '1' },
  '/api/stickman/balance': { voice: 'af_heart', seconds: 900, fast: true, localPlanner: false },
  '/api/stickman/projects': [],
  '/api/stickman/characters': { version: 1, spec: catalog.defaults },
  '/api/stickman/library': { profiles: [personal], ai: true },
}
const edge = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const page = await edge.newPage({ viewport: { width: 1280, height: 1040 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(7500)
  const errors = [],
    writes = [],
    plans = [],
    quick = [],
    frames = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  let fail,
    broken = false
  await page.route('**/*', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname
    if (url.origin !== origin) return route.abort()
    if (!path.startsWith('/api/') && req.method() === 'GET') return route.continue()
    if (reads[path]) return route.fulfill({ json: reads[path] })
    if (path.includes('/guide/audio/'))
      return route.fulfill({ body: Buffer.alloc(16), contentType: 'audio/mpeg' })
    if (path.includes('/guide/picture/') || path.endsWith('/library/' + personal.id))
      return route.fulfill({ path: 'public/characters/v1/teacher.png', contentType: 'image/png' })
    const data = req.postDataJSON()
    if (path.endsWith('/write')) {
      writes.push(data)
      if (fail) return route.fulfill({ status: 422, json: { error: fail } })
      const draft = data.mode === 'analyze' ? data.source : broken ? script + '\n动作：' : script
      const roles = readStoryRoles(draft, model.roles, model.uncertain, [personal])
      return route.fulfill({
        json: {
          id: crypto.randomUUID(),
          language: 'zh',
          warning: broken ? 'empty_turn' : undefined,
          draft,
          roles,
          background: model.background,
        },
      })
    }
    if (path.endsWith('/guide/plan')) {
      plans.push(data)
      return route.fulfill({
        json: {
          id: crypto.randomUUID(),
          duration: 30,
          people: data.people,
          aliases: { [personal.id]: 'xiaomei' },
          captions: [],
          shots: Array.from({ length: 6 }, (_, i) => 'line' + i).map((line, i) => ({
            line,
            at: i * 5,
            end: i * 5 + 5,
            cast: [i === 2 ? personal.id : 'xiaomei'],
            frame: '室外舞台',
            motion: '演奏',
          })),
        },
      })
    }
    if (path.endsWith('/guide/frame')) {
      frames.push(data)
      return route.fulfill({ json: { ...data, id: crypto.randomUUID() } })
    }
    if (path.endsWith('/create')) {
      quick.push(data)
      return route.fulfill({ status: 402, json: { error: 'insufficient_credits' } })
    }
    errors.push(path)
    return route.abort()
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const review = button('确认剧本，生成分镜')
  const story = page.locator('#story')
  const compose = page.locator('.sm-compose')
  const tag = (style) => page.locator('.sr-' + style)
  const snap = async (name) => compose.screenshot({ path: out + name + '.png' })
  const fit = async () =>
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.goto(origin, { waitUntil: 'domcontentloaded' })
  await story.fill('露天剧团的最后一首歌')
  await button('先看剧本').click()
  await page.locator('#story.cm-content').waitFor()
  assert.equal(await page.getByText(/^(编辑正文|完成编辑)$/).count(), 0)
  const lines = story.locator('.cm-line')
  const plain = async () => (await lines.allTextContents()).join('\n')
  const pick = async (name) => page.locator('.sr-grid button').filter({ hasText: name }).first().click()
  const chips = story.locator('.sr-tag')
  await tag('pending').first().click()
  await pick('小美')
  await tag('picked').nth(2).waitFor()
  await chips.nth(1).click()
  await page.getByText('只换这处参考图，声音不变。').waitFor()
  await pick(personal.name)
  assert.equal(await chips.count(), 3)
  assert.equal(await tag('variant').count(), 1)
  assert.equal(await plain(), script)
  for (const i of [0, 1, 2])
    assert.match(await chips.nth(i).getAttribute('aria-label'), i === 1 ? /夜场造型/ : /小美/)
  const move = async (n) => {
    await story.press('Control+Home')
    for (let i = 0; i < n; i++) await page.keyboard.press('ArrowRight')
  }
  await move(script.indexOf('场务'))
  await page.keyboard.press('Shift+ArrowRight')
  await page.keyboard.press('Shift+ArrowRight')
  await button('@ 标记选中文字').click()
  await pick('阿杰')
  assert.equal(await plain(), script)
  assert.equal(await chips.count(), 4)
  await move(script.indexOf('幕布'))
  await page.keyboard.press('Shift+Digit2')
  await pick('医生')
  await chips.nth(4).waitFor()
  const inserted = script.replace('幕布', '@医生幕布')
  assert.equal(await plain(), inserted)
  await story.press('Control+z')
  assert.equal(await plain(), script)
  await story.press('Control+y')
  assert.equal(await plain(), inserted)
  await move(3)
  await page.keyboard.insertText('终于，')
  const updated = inserted.replace('剧团', '终于，剧团')
  assert.equal(await plain(), updated)
  assert.equal(await chips.count(), 5)
  await snap('review')
  await page.setViewportSize({ width: 375, height: 830 })
  await fit()
  await snap('mobile')
  assert.equal(writes.length, 1)
  assert.equal(plans.length, 0)
  await review.click()
  await page.getByText(/已就绪 6 \/ 6/).waitFor()
  assert.equal(plans.length, 1)
  const payload = plans[0]
  assert.equal(payload.text, updated)
  const links = payload.roleLinks
  assert.deepEqual(
    links.map(([a, b, ...ids]) => [updated.slice(a, b), ...ids]),
    [
      ['鼓手', 'xiaomei'],
      ['场务', 'ajie'],
      ['鼓手', 'xiaomei', personal.id],
      ['鼓手', 'xiaomei'],
      ['@医生', 'doctor'],
    ],
  )
  assert.equal(payload.people[personal.id], personal.id)
  assert.deepEqual([...errors, ...quick], [])
  assert.deepEqual(
    frames.sort((a, b) => a.index - b.index).map((f) => f.cast[0]),
    ['xiaomei', 'xiaomei', personal.id, 'xiaomei', 'xiaomei', 'xiaomei'],
  )
  await button('返回改稿').click()
  await tag('variant').waitFor()
  assert.equal(await plain(), updated)
  assert.equal(await chips.count(), 5)
  await chips.first().click()
  await pick('小明')
  assert.equal(await tag('variant').count(), 2)
  assert.match(await chips.nth(2).getAttribute('aria-label'), /夜场造型/)
  assert.match(await chips.nth(3).getAttribute('aria-label'), /小美/)
  await chips.first().click()
  await button('改为全文替换').click()
  await pick('小雨')
  assert.equal(await tag('variant').count(), 0)
  for (const i of [0, 2, 3]) assert.match(await chips.nth(i).getAttribute('aria-label'), /小雨/)
  await story.press('Control+a')
  await page.keyboard.insertText('旁白：剧院的管理员轻轻关上了门。')
  assert.equal(await chips.count(), 0)
  await move(6)
  await button('@ 添加角色').click()
  await pick('陈叔')
  assert.equal(await plain(), '旁白：剧院的@陈叔管理员轻轻关上了门。')
  assert.equal(await chips.count(), 1)
  await story.press('Control+End')
  await page.keyboard.insertText('＠')
  await pick('阿杰')
  assert.equal(await chips.count(), 2)
  assert.equal(writes.length, 1)
  assert.equal(plans.length, 1)
  assert.deepEqual(errors, [])
  console.log(
    'PASS Edge: group pick, local override, select to add, @ at caret, plain text edits, mobile and plan payload.',
  )
} finally {
  await edge.close()
}
