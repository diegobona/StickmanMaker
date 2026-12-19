// Smoke test for a running local preview. Only the local test sign-in can mutate data.
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'

const origin = 'http://127.0.0.1:' + Number(process.argv[2] || 5248)
const folder = '../verification/review'
await mkdir(folder, { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const pending = process.argv.includes('--pending-defaults')
  const page = await browser.newPage({
    viewport: { width: 1320, height: 990 },
    serviceWorkers: 'block',
    colorScheme: pending ? 'dark' : 'light',
  })
  const errors = []
  const calls = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/*', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin !== origin) return route.abort()
    if (
      ['GET', 'HEAD'].includes(req.method()) ||
      (req.method() === 'POST' && url.pathname === '/api/commerce/local-sign-in')
    )
      return route.continue()
    calls.push(url.pathname)
    return route.abort()
  })
  const button = (name) => page.getByRole('button', { name })
  await page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 45000 })
  const wallet = page.waitForResponse((resp) => resp.url() === origin + '/api/stickman/balance' && resp.ok())
  await button('使用本地测试账户').click({ timeout: 20000 })
  const { seconds, voice, localPlanner, images, propImages } = await (await wallet).json()
  console.log('Local preview', { seconds, voice, localPlanner, images, propImages })
  await button('先看剧本和角色').waitFor()
  if (process.argv.includes('--ensemble')) {
    await button(/文案生成/).click()
    const input = page.locator('#story')
    await input.fill(
      'Narrator: A princess arrives at the theater.\nAction: A young boy in the audience waves.\nGuest: Have you seen this play before?\nLead: I saw it here when I was little, and I remember every song.',
    )
    await button('编辑主角形象').click()
    const select = (label) => page.getByLabel('本片主角' + label, { exact: true })
    assert.equal(await select('帽子').inputValue(), 'crown')
    assert.equal(await select('年龄').inputValue(), 'adult')
    await select('服装').selectOption('shorts')
    await page.locator('.sm-review').screenshot({ path: '../verification/ensemble/preview.png' })
    await select('帽子').selectOption('helmet')
    await page.getByLabel('锁定本片主角形象', { exact: true }).check()
    await input.fill('一位女王穿过广场。前排的小男孩朝她挥挥手。')
    await page.getByLabel('锁定本片主角形象', { exact: true }).uncheck()
    await button('编辑主角形象').click()
    assert.equal(await select('帽子').inputValue(), 'helmet')
    assert.deepEqual(errors, [])
    assert.deepEqual(calls, [])
    console.log('PASS Edge live wardrobe, preview, age isolation, manual lock and zero generation requests')
  } else if (pending) {
    const topic = '为什么红绿灯总是在我快到路口时变红？'
    const input = page.locator('#story')
    const advanced = page.locator('.sm-options summary').first()
    const notice = page.locator('.sm-pending-defaults')
    await input.fill(topic)
    await advanced.click()
    await page.locator('.sm-cast summary').click()
    const glasses = page.getByLabel('主角眼镜', { exact: true })
    const original = await glasses.isChecked()
    await glasses.setChecked(!original)
    await advanced.click()
    await notice.waitFor({ timeout: 5000 })
    assert(await button('先看剧本和角色').isEnabled())
    assert(await page.locator('.sm-instant').isEnabled())
    await page.setViewportSize({ width: 390, height: 950 })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.locator('.sm-compose').screenshot({ path: folder + '/pending-site.png' })
    await notice.getByRole('button', { name: /撤销/ }).click()
    assert.equal(await input.inputValue(), topic)
    assert.equal(await glasses.isChecked(), original)
    assert.equal(await notice.count(), 0)
    assert.deepEqual(errors, [])
    assert.deepEqual(calls, [])
    console.log('PASS live Edge preview with pending defaults, no generation or save')
  } else {
    await page.locator('#story').fill('一场雨把两个陌生人留在车站。')
    assert.equal(await page.locator('.sm-instant').isEnabled(), !localPlanner && seconds >= 30)
    await page.locator('.sm-compose').screenshot({ path: folder + '/site-start.png' })
    await button(/文案生成/).click()
    await page
      .locator('#story')
      .fill(
        [
          '旁白：雨下了好久，车站只剩下两个陌生人。',
          '阿平：我看你在这里等了半天。你也坐最后一班车吗？',
          '小林：我在等雨停，过了这条街就是我家。',
          '阿平：这把伞给你吧，我的车马上就到了。',
          '小林：那我们一起撑一会儿，等你的车来了我再走。',
        ].join('\n'),
      )
    const panel = page.locator('.sm-review')
    await panel.waitFor({ timeout: 10000 })
    assert.equal(await panel.locator('article').count(), 2)
    await button('更换主角形象').click()
    await page.getByLabel('锁定本片主角形象', { exact: true }).check()
    await panel.screenshot({ path: folder + '/site-cn.png' })
    const audio = page.waitForResponse((resp) => resp.url().includes('/stickman-voices/zh-'), {
      timeout: 10000,
    })
    await button('试听主角音色').click()
    const clip = await audio
    assert(clip.ok() && clip.headers()['content-type']?.includes('audio/'), 'Preview needs static audio')
    await button('停止主角音色').click({ timeout: 2500 })
    await page.setViewportSize({ width: 390, height: 900 })
    await button('编辑配角形象').click()
    await panel.screenshot({ path: folder + '/site-mobile.png' })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Mobile overflow')
    assert.deepEqual(errors, [])
    assert.deepEqual(calls, [])
    console.log('PASS local Edge preview, editing, sample and zero generation requests')
  }
} finally {
  await browser.close()
}
