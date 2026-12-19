// Only against the local preview. Block all mutations except signing in to the
// simulated account. In particular neither writing nor creation reaches a model.
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const origin = 'http://127.0.0.1:' + Number(process.argv[2] || 5248)
const folder = '../verification/writing/ui'
await mkdir(folder, { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 960 }, serviceWorkers: 'block' })
  const errors = []
  const calls = []
  let wallet
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('response', async (response) => {
    if (response.url() === origin + '/api/stickman/balance' && response.ok())
      wallet = await response.json().catch(() => null)
  })
  const sample =
    '今天我去图书馆还书，却发现借书卡夹在一本旧日记里。我翻开日记，看见小时候画的一座城堡。那时候，我总想着有一天要住进去。我轻轻合上日记，把它放回原来的位置。窗外的阳光落在书架上，我忽然发现，这间摆满故事的小屋，就是我当年想去的那座城堡。'
  await page.route('**/*', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin !== origin) return route.abort()
    if (req.method() === 'GET' || url.pathname === '/api/commerce/local-sign-in') return route.continue()
    calls.push([url.pathname, req.postDataJSON()])
    if (url.pathname === '/api/stickman/write')
      return route.fulfill({ json: { draft: sample, id: 'offline', language: 'zh' } })
    if (url.pathname === '/api/stickman/create')
      return route.fulfill({ status: 402, json: { error: 'insufficient_credits' } })
    return route.abort()
  })
  const button = (name) => page.getByRole('button', { name })
  const input = page.locator('#story')
  await page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 45000 })
  await button('使用本地测试账户').click({ timeout: 20000 })
  await input.waitFor({ timeout: 15000 })
  await page
    .getByText(/可用 [1-9]/)
    .first()
    .waitFor({ timeout: 8000 })
  console.log('Connected', wallet)
  await page.screenshot({ path: folder + '/topic.png', fullPage: true })
  assert.equal(await button('主题生成').getAttribute('aria-pressed'), 'true')
  const idea = '一本日记里的秘密，温暖的小故事'
  await input.fill(idea)
  await page.getByRole('checkbox', { name: '生成视频前先让我确认剧本' }).check()
  await button('文案生成').click()
  const original = 'Scene 1\n' + sample.slice(0, 30) + '\n\n' + sample.slice(30)
  await input.fill(original)
  await page
    .getByText(/指定 2 场/)
    .first()
    .waitFor({ timeout: 2000 })
  await page.screenshot({ path: folder + '/script.png', fullPage: true })
  assert.equal(calls.length, 0)
  await button('主题生成').click()
  assert.equal(await input.inputValue(), idea)
  await button('生成剧本，先看看').click({ timeout: 3000 })
  await button('确认剧本并生成视频').waitFor({ timeout: 3000 })
  assert.equal(await input.inputValue(), sample)
  assert.equal(calls.length, 1)
  assert.equal(calls[0][1].source, idea)
  const edited = sample.replace('日记', '相册')
  await input.fill('我把书放回去。')
  assert(await button('确认剧本并生成视频').isDisabled())
  assert.equal(calls.length, 1)
  await input.fill(edited)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: folder + '/mobile.png', fullPage: true })
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  await button('确认剧本并生成视频').click({ timeout: 3000 })
  await page.getByRole('alert').first().waitFor({ timeout: 3000 })
  assert.equal(calls.length, 2)
  assert.equal(calls[1][1].text, edited)
  await button('文案生成').click()
  assert.equal(await input.inputValue(), original)
  await button('生成 30 秒视频').click({ timeout: 3000 })
  await page.getByRole('alert').first().waitFor({ timeout: 3000 })
  assert.equal(calls[2][1].text, original)
  await button('AI 调整').click({ timeout: 3000 })
  await button('返回原稿').click({ timeout: 3000 })
  assert.equal(calls[3][1].mode, 'adjust')
  assert.equal(await input.inputValue(), original)
  await button('主题生成').click()
  await button('返回修改主题').click()
  await page.getByRole('checkbox', { name: '生成视频前先让我确认剧本' }).uncheck()
  await button('生成 30 秒视频').click({ timeout: 3000 })
  await page.getByRole('alert').first().waitFor({ timeout: 3000 })
  assert.equal(calls[4][1].mode, 'topic')
  assert.equal(calls[5][1].text, sample)
  assert.equal(calls.length, 6)
  assert.deepEqual(errors, [])
  console.log(
    'PASS Edge desktop and mobile, independent input, preview/edit, script, adjustment and one click',
  )
} finally {
  await browser.close()
}
