// Edge UX integration. Only local sign-in and reads reach the app. No billable network.
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const out = '../verification/guided/'
await mkdir(out, { recursive: true })
const origin = 'http://127.0.0.1:5248'
const edge = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const p = await edge.newPage({ viewport: { width: 1300, height: 1024 }, serviceWorkers: 'block' })
  p.setDefaultTimeout(9500)
  const errors = [],
    plans = [],
    frames = [],
    confirms = [],
    quick = [],
    written = []
  const lines = [
    '旁白：夏天的午后，操场安安静静，教室里却传来一阵有节奏的敲击声。',
    '主角：你怎么还没走，坐在这里干什么呢？',
    '配角：我想把一场雨的声音录下来，送给远方的朋友。',
    '旁白：她把一把小豆子撒进纸盒，闭上眼睛，轻轻摇晃。',
    '主角：好像真的要下雨了。',
    '旁白：窗边的叶子也跟着沙沙作响。',
  ]
  const text = lines.join('\n')
  p.on('pageerror', (e) => errors.push(e.message))
  await p.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url())
    if (url.origin !== origin) return route.abort()
    const path = url.pathname.replace('/api/stickman/', '')
    if (path.startsWith('guide/audio/'))
      return route.fulfill({ path: '../.tools/guided-check/preview.mp3', contentType: 'audio/mpeg' })
    if (path.startsWith('guide/picture/'))
      return route.fulfill({
        path: 'public/characters/v1/' + (Number(path.split('/').pop()) % 2 ? 'xiaoming' : 'xiaomei') + '.png',
        contentType: 'image/png',
      })
    if (req.method() === 'GET' || url.pathname === '/api/commerce/local-sign-in') return route.continue()
    const data = req.postDataJSON()
    if (path === 'write') {
      written.push(data)
      return route.fulfill({ json: { id: 'example', language: 'zh', draft: text + '\n' + text } })
    }
    if (path === 'create') {
      quick.push(data)
      return route.fulfill({ status: 402, json: { error: 'insufficient_credits' } })
    }
    if (path === 'guide/plan') {
      plans.push(data)
      return route.fulfill({
        json: {
          id: 'board',
          duration: 30,
          people: data.people,
          captions: [{ a: 0, b: 4, text: '夏天的午后' }],
          shots: lines.map((line, n) => ({
            at: n * 5,
            end: n * 5 + 5,
            frame: '教室里，课桌上有一个纸盒。',
            motion: '镜头拉近。',
            cast: ['lead'],
            line,
          })),
        },
      })
    }
    if (path === 'guide/frame') {
      frames.push(data)
      return route.fulfill({
        json: {
          id: String(frames.length),
          frame: data.frame,
          cast: data.cast,
          index: data.index,
          uploaded: !!data.upload,
        },
      })
    }
    if (path === 'guide/confirm') {
      confirms.push([data, req.headers()['idempotency-key']])
      if (confirms.length === 1) return route.abort()
      return route.fulfill({ json: { id: 'offline' } })
    }
    return route.abort()
  })
  const button = (name) => p.getByRole('button', { name, exact: true })
  const story = p.locator('#story')
  await p.goto(origin, { waitUntil: 'domcontentloaded' })
  await button('使用本地测试账户').click()
  await p.getByLabel('视频时长').selectOption('60')
  const readOnly = await p.evaluate(async () => {
    const c = await (await fetch('/api/commerce/account')).json()
    const r = await fetch('/api/stickman/guide/board/' + crypto.randomUUID(), {
      headers: { 'X-Account-Scope': c.accountId + ':' + c.scopeVersion },
    })
    return [r.status, (await r.json()).error]
  })
  assert.deepEqual(readOnly, [422, 'guide_missing'])
  await story.fill('做一个有声音的小故事。')
  await button('先看剧本').click()
  await button('确认剧本，生成分镜').waitFor()
  assert.equal(written[0].duration, 60)
  assert.equal(plans.length + frames.length + confirms.length, 0)
  await p.getByRole('button', { name: /文案生成/ }).click()
  await p.getByLabel('视频时长').selectOption('30')
  await story.fill(text)
  await button('跳过确认，一键生成 30 秒视频').click()
  assert.equal(quick[0].text, text)
  assert.equal(quick[0].engine, 'fast')
  await button('先看剧本').click()
  await button('确认剧本，生成分镜').waitFor()
  assert.equal(await p.locator('.sm-review').count(), 0)
  const revised = text.replace('主角：', '@医生：').replace('主角：', '@医生：')
  await story.press('Control+a')
  await p.keyboard.insertText(revised)
  await p.locator('.sm-compose').screenshot({ path: out + 'cast.png' })
  assert.equal(plans.length, 0)
  await button('确认剧本，生成分镜').click()
  const confirm = button('确认分镜，生成 30 秒视频')
  await p.getByText(/已就绪 6 \/ 6/).waitFor()
  assert.equal(plans[0].people.doctor, 'doctor')
  assert.equal(frames.length, 6)
  assert.equal(confirms.length, 0)
  await p.locator('.guide audio').evaluate(async (el) => {
    await el.play()
    el.pause()
  })
  await p.locator('.guide').screenshot({ path: out + 'preview.png' })
  await button('镜头 2').click()
  await p.locator('.guide-edit summary').click()
  await p.getByLabel(/动作与运镜/).fill('手指在桌上敲出节拍。')
  assert(await confirm.isEnabled())
  await p.getByLabel('首帧画面').fill('桌上的纸盒旁有几颗豆子。')
  assert(await confirm.isDisabled())
  await p.getByRole('button', { name: /重画这一镜/ }).click()
  await p.getByText(/已就绪 6 \/ 6/).waitFor()
  assert.equal(frames.length, 7)
  await button('镜头 3').click()
  await Promise.all([
    p.waitForRequest((r) => r.url().endsWith('/guide/frame') && r.postDataJSON()?.upload !== undefined),
    p.getByLabel('上传替换首帧').setInputFiles('public/characters/v1/xiaoming.png'),
  ]).catch(async (e) => {
    console.log((await p.locator('.guide-edit').innerText()).slice(-170), errors)
    throw e
  })
  await p.getByText(/已就绪 6 \/ 6/).waitFor()
  assert(frames[7].upload.startsWith('/9j/'))
  await p.setViewportSize({ width: 375, height: 812 })
  await p.reload({ waitUntil: 'domcontentloaded' })
  await p.getByRole('button', { name: /继续上次分镜/ }).click()
  await p.getByText(/已就绪 6 \/ 6/).waitFor()
  assert.equal(frames.length, 8)
  assert.equal(plans.length, 1)
  assert.equal(confirms.length, 0)
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await p.locator('.guide').screenshot({ path: out + 'mobile.png' })
  await button('返回改稿').click()
  assert.equal((await story.locator('.cm-line').allTextContents()).join('\n'), revised)
  await story
    .getByRole('button', { name: /已选医生/ })
    .first()
    .waitFor()
  await button('回到已生成的分镜').click()
  await p.getByText(/已就绪 6 \/ 6/).waitFor()
  assert.equal(frames.length, 8)
  assert.equal(plans.length, 1)
  await confirm.click()
  await p.getByText(/提交结果未确认/).waitFor()
  await confirm.click()
  await p.getByText('已提交视频生成').waitFor()
  assert.equal(confirms[0][0].choices[1].motion, '手指在桌上敲出节拍。')
  assert.equal(confirms[0][0].choices[1].id, '7')
  assert.equal(confirms[0][0].choices[2].id, '8')
  assert.deepEqual(confirms[0], confirms[1])
  assert.deepEqual(errors, [])
  console.log('Edge OK: script, topic, instant, review, single replacement, upload, restore, mobile, retry')
} finally {
  await edge.close()
}
