// Edge only. Restrict all unmocked traffic to static, loopback GETs.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import catalog from '../renderer/story/cast.json' with { type: 'json' }
import { lines, script, personal, model } from './role-analysis-sample.mjs'
import { readStoryRoles } from '../src/stickman/storyRoles.ts'

const origin = 'http://127.0.0.1:5248'
const out = '../verification/role-analysis/'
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
  let fail = false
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
      return route.fulfill({ path: 'public/characters/v1/xiaomei.png', contentType: 'image/png' })
    const data = req.postDataJSON()
    if (path.endsWith('/write')) {
      writes.push(data)
      if (fail) return route.fulfill({ status: 422, json: { error: 'writing_failed' } })
      const draft = data.mode === 'analyze' ? data.source : script
      const roles = readStoryRoles(draft, model.roles, model.uncertain, [personal])
      return route.fulfill({
        json: { id: crypto.randomUUID(), language: 'zh', draft, roles, background: model.background },
      })
    }
    if (path.endsWith('/guide/plan')) {
      plans.push(data)
      return route.fulfill({
        json: {
          id: crypto.randomUUID(),
          duration: 30,
          people: data.people,
          captions: [],
          shots: lines.map((line, i) => ({
            line,
            at: i * 5,
            end: i * 5 + 5,
            cast: ['teacher'],
            frame: '展室',
            motion: '提灯',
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
  await story.fill('写一个发现秘密水道的故事')
  await button('先看剧本').click()
  await tag('unsure').waitFor()
  assert.equal(writes.length, 1)
  assert.equal(writes[0].identify, true)
  assert.equal(await tag('pending').count(), 8)
  assert(await review.isDisabled())
  await snap('review')
  await tag('pending').first().click()
  await button('公共角色').click()
  await button('老师').click()
  assert.equal(await tag('picked').count(), 4)
  await tag('pending').first().click()
  await button('我的定制角色').click()
  await button('＋ 创建角色').click()
  await page.locator('dialog input[type=file]').waitFor({ state: 'attached' })
  await page.keyboard.press('Escape')
  await button('青竹').click()
  assert.equal(await tag('picked').count(), 8)
  assert(await review.isDisabled())
  await tag('unsure').click()
  await button('指向学徒').click()
  assert(await review.isEnabled())
  await tag('picked').first().click()
  await button('指向学徒').click()
  await tag('picked').first().click()
  await button('指向馆长').click()
  assert.equal((await story.locator('.cm-line').allTextContents()).join('\n'), script)
  const updated = script.replace('开馆前', '清晨开馆前')
  await story.press('Control+a')
  await page.keyboard.insertText(updated)
  assert.equal(await tag('picked').count(), 9)
  assert.equal(writes.length, 1)
  await snap('bound')
  await review.click()
  await page.getByText(/已就绪 6 \/ 6/).waitFor()
  assert.equal(plans.length, 1)
  assert.equal(plans[0].text, updated)
  assert.equal(plans[0].roleLinks.length, 9)
  assert.equal(plans[0].people[personal.id], personal.id)
  assert.equal(plans[0].people.teacher, 'teacher')
  assert.equal(plans[0].roleLinks[5][2], personal.id)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: /继续上次分镜/ }).click()
  await button('返回改稿').click()
  await button('回到已生成的分镜').waitFor()
  assert.equal(await tag('picked').count(), 9)
  assert.equal(frames.length, 6)
  await page.getByRole('button', { name: /文案生成/ }).click()
  await story.fill(script)
  assert.equal(writes.length, 1)
  await button('先看剧本').click()
  await tag('unsure').waitFor()
  assert.equal(writes.length, 2)
  assert.equal(writes[1].mode, 'analyze')
  assert.equal(writes[1].source, script)
  assert.equal(await page.locator('#story-background').inputValue(), '')
  await page.setViewportSize({ width: 375, height: 812 })
  await fit()
  await tag('pending').first().click()
  await button('老师').click()
  await snap('mobile')
  await tag('pending').first().click()
  await button('公共角色').click()
  await fit()
  await page.locator('dialog.sr-dialog').screenshot({ path: out + 'picker.png' })
  await button('小美').click()
  await tag('unsure').click()
  await button('忽略这处').click()
  assert(await review.isEnabled())
  await button('撤销忽略').click()
  assert(await review.isDisabled())
  await tag('unsure').click()
  await button('忽略这处').click()
  assert(await review.isEnabled())
  assert.equal((await story.locator('.cm-line').allTextContents()).join('\n'), script)
  await story.press('Control+a')
  await page.keyboard.insertText(updated)
  assert.equal(writes.length, 2)
  await button('重新识别角色（1 次 DeepSeek）').click()
  await tag('unsure').waitFor()
  assert.equal(await tag('picked').count(), 8)
  assert.equal(writes.length, 3)
  fail = true
  await story.press('Control+a')
  await page.keyboard.insertText(script)
  await button('重新识别角色（1 次 DeepSeek）').click()
  await page.getByRole('alert').first().waitFor()
  assert.equal(writes.length, 4)
  assert.equal(await tag('picked').count(), 8)
  await page.getByRole('button', { name: /主题生成/ }).click()
  await button('返回修改主题').click()
  fail = false
  await button('跳过确认，一键生成 30 秒视频').click()
  await page.getByRole('alert').first().waitFor()
  assert.equal(writes.length, 5)
  assert.equal(writes.at(-1).identify, false)
  assert.equal(quick.length, 1)
  assert.equal(plans.length, 1)
  assert.deepEqual(errors, [])
  console.log(
    'PASS Edge: topic, binding, library + create, pronoun, corrections, edits, guided payload, resume, original, mobile, ignore, explicit reanalysis, failure and one-click.',
  )
} finally {
  await edge.close()
}
