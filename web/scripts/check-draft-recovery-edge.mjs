// Only load local static assets in Edge. Real server handler on an isolated
// SQLite fixture, fake provider replies, block every other API and every render.
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import catalog from '../renderer/story/cast.json' with { type: 'json' }
import { harness } from './check-draft-recovery.mjs'

const origin = 'http://127.0.0.1:5248'
const reads = {
  '/api/commerce/entitlements': { units: 900 },
  '/api/commerce/status': { status: 'local' },
  '/api/commerce/account': { accountId: 'fixture', scopeVersion: '1' },
  '/api/stickman/balance': { voice: 'af_heart', seconds: 900, fast: true, localPlanner: false },
  '/api/stickman/projects': [],
  '/api/stickman/characters': { version: 1, spec: catalog.defaults },
  '/api/stickman/library': { profiles: [], ai: true },
}
const background = '清晨的河湾，水面下是一片鹅卵石。'
const topic = '水面上的石头怎么会弹起来'
const lines = [
  '旁白：你试过让一颗石子贴着水面跳舞吗？先挑一块又薄又平的石头。',
  '旁白：压低手腕，贴着水面扔出去，让石头在指尖打着转离开。',
  '旁白：石头往下推水，水也会把它往上推。它就这样跳过一圈又一圈涟漪。',
  '旁白：等它慢下来，再也跳不动了，就轻轻沉进了水底。岸边的波纹还在向外散开。',
]
const unusual = { background, script: { start: lines[0], rest: lines.slice(1) } }
const { ask, calls, sqlite } = await harness()
const browser = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1260, height: 900 }, serviceWorkers: 'block' })
  const errors = []
  let replies = []
  page.setDefaultTimeout(6500)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin !== origin) return route.abort()
    const path = url.pathname
    if (!path.startsWith('/api/') && req.method() === 'GET') return route.continue()
    if (reads[path] && req.method() === 'GET') return route.fulfill({ json: reads[path] })
    if (path === '/api/stickman/write' && req.method() === 'POST') {
      try {
        const json = await ask(replies, req.postDataJSON(), req.headers()['idempotency-key'])
        return route.fulfill({ json })
      } catch (e) {
        if (!e.code) errors.push(e.message)
        return route.fulfill({ status: 422, json: { error: e.code } })
      }
    }
    errors.push(path)
    return route.abort()
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const story = page.locator('#story')
  const fit = async () =>
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const open = async () => {
    await page.goto(origin, { waitUntil: 'domcontentloaded' })
    await story.fill(topic)
    await page.getByText(/额外调用 1 次 DeepSeek/).waitFor()
  }
  replies = [{ background, script: lines, roles: [], uncertain: [] }]
  await open()
  await button('先看剧本').click()
  await page.getByText(/已在本地恢复剧本/).waitFor()
  assert((await story.innerText()).includes('石头'))
  assert.equal(await page.locator('#story-background').inputValue(), background)
  await story.press('Control+End')
  await page.keyboard.insertText('静静地。')
  await button('恢复 AI 初稿').waitFor()
  await fit()
  assert.equal(calls.length, 1)
  await button('返回修改主题').click()
  await button('先看剧本').click()
  await button('恢复 AI 初稿').waitFor()
  assert.equal(calls.length, 1)
  await page.setViewportSize({ width: 375, height: 820 })
  replies = [unusual, { script: lines.join('\n') }]
  await open()
  await button('跳过确认，一键生成 30 秒视频').click()
  await page.getByText(/已调用一次 AI 修复格式/).waitFor()
  assert(await button('确认剧本，生成分镜').isEnabled(), await page.locator('.sm-compose').innerText())
  assert.equal(calls.length, 3)
  await fit()
  replies = [unusual, { script: '旁白：被修改的台词。' }]
  await open()
  await button('先看剧本').click()
  await page.getByText(/修复后的台词与原回复对不上/).waitFor()
  assert.equal(await story.inputValue(), topic)
  assert.equal(calls.length, 5)
  await fit()
  assert.deepEqual(errors, [])
  console.log(
    'PASS Edge desktop and 375px: recovery, editing, draft reuse, one-click pauses for review, repair rejected with input kept, no render or live API calls.',
  )
} finally {
  await browser.close()
  sqlite.close()
}
