// Edge only. Restrict all unmocked traffic to static, loopback GETs.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import catalog from '../renderer/story/cast.json' with { type: 'json' }
import { names, ids, script, personal, model } from './multi-speaker-sample.mjs'
import { readStoryRoles } from '../src/stickman/storyRoles.ts'

const origin = 'http://127.0.0.1:5248'
const out = '../verification/multi-speaker/'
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
    broken = true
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
          captions: [],
          shots: Array.from({ length: 6 }, (_, i) => 'line' + i).map((line, i) => ({
            line,
            at: i * 5,
            end: i * 5 + 5,
            cast: ['teacher'],
            frame: '车站',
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
  const topic = '写一个围绕钢琴的小故事'
  await story.fill(topic)
  await button('先看剧本').click()
  await page.locator('#story.cm-content').waitFor()
  assert(await review.isDisabled())
  assert.equal(writes.length, 1)
  await page.getByText(/每个角色标签后都需要有正文/).waitFor()
  await button('返回修改主题').click()
  await button('先看剧本').click()
  await page.locator('#story.cm-content').waitFor()
  assert.equal(writes.length, 1)
  const cast = ['老王', personal.name, '老师', '阿杰', '小雨']
  for (const [i, name] of names.entries()) {
    await page
      .getByRole('button', { name: new RegExp('为' + name + '选择角色') })
      .first()
      .click()
    await button(cast[i]).click()
  }
  assert.equal(await tag('pending').count(), 0)
  assert(await review.isDisabled())
  assert.equal((await story.locator('.cm-line').allTextContents()).join('\n'), script + '\n动作：')
  await story.press('Control+a')
  await page.keyboard.insertText(script)
  assert(await review.isEnabled())
  await button('返回修改主题').click()
  await button('先看剧本').click()
  await page.locator('#story.cm-content').waitFor()
  assert.equal(writes.length, 1)
  assert.equal(await tag('picked').count(), 12)
  assert(await review.isEnabled())
  await snap('review')
  await page.setViewportSize({ width: 375, height: 812 })
  await fit()
  await snap('mobile')
  await review.click()
  await page.getByText(/已就绪 6 \/ 6/).waitFor()
  assert.equal(plans[0].text, script)
  assert.equal(plans[0].roleLinks.length, 12)
  assert.deepEqual(Object.keys(plans[0].people).sort(), [...ids].sort())
  assert.equal(writes.length, 1)
  assert.equal(quick.length, 0)
  await button('返回改稿').click()
  await button('回到已生成的分镜').waitFor()
  await button('返回修改主题').click()
  await story.fill('用日常对话讲一场即兴演奏')
  for (const [error, pattern] of [
    ['writing_refused', /明确拒绝/],
    ['writing_service', /服务请求失败/],
    ['writing_format', /模型返回格式有误/],
  ]) {
    fail = error
    await button('先看剧本').click()
    await page.getByRole('alert').filter({ hasText: pattern }).waitFor()
    assert.equal(await story.inputValue(), '用日常对话讲一场即兴演奏')
  }
  fail = undefined
  broken = false
  await button('先看剧本').click()
  await page.locator('#story.cm-content').waitFor()
  assert.equal(writes.length, 5)
  await Promise.all([page.waitForResponse((r) => r.url().endsWith('/write')), button('用原输入重写').click()])
  assert.equal(writes.length, 6)
  assert.equal(plans.length, 1)
  assert.equal(frames.length, 6)
  assert.deepEqual(errors, [])
  console.log(
    'PASS Edge: five bindings, warnings, local correction, desktop + mobile, preview reuse, plan, errors and explicit rewrite.',
  )
} finally {
  await edge.close()
}
