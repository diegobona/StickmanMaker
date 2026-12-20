// Edge only. Restrict all unmocked traffic to static, loopback GETs.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import catalog from '../renderer/story/cast.json' with { type: 'json' }
const personal = {
  id: 'p1234567890abcded',
  name: '雨天造型',
  en: 'Rain',
  origin: 'upload',
  design: '黄色背带裤',
  voice: '',
  archived: false,
}
const script = [
  '旁白：屋顶花园里种着一排小番茄。',
  '园丁：今天，我们要给它们搭个小棚子。',
  '动作：园丁换好雨具，拿起手边的木条。',
  '旁白：雨水顺着屋檐落在水桶里面，棚子却稳稳站住了。',
  '园丁：这样就能等到明天的太阳了。',
].join('\n')
const model = {
  background: '社区屋顶的种植园。',
  roles: [
    {
      name: '园丁',
      mentions: [
        [2, '园丁'],
        [3, '园丁'],
        [5, '园丁'],
      ],
    },
  ],
  uncertain: [],
}
let details = { source: 'vision', description: '双辫，黄色背带裤，白色短袖' }
import { readStoryRoles } from '../src/stickman/storyRoles.ts'

const origin = 'http://127.0.0.1:5248'
const out = '../verification/continuity/'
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
const tone = Buffer.alloc(480044)
tone.write('RIFF')
tone.writeUInt32LE(tone.length - 8, 4)
tone.write('WAVEfmt ', 8)
tone.writeUInt32LE(16, 16)
tone.writeUInt16LE(1, 20)
tone.writeUInt16LE(1, 22)
tone.writeUInt32LE(8000, 24)
tone.writeUInt32LE(16000, 28)
tone.writeUInt16LE(2, 32)
tone.writeUInt16LE(16, 34)
tone.write('data', 36)
tone.writeUInt32LE(tone.length - 44, 40)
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
    if (path.includes('/guide/audio/')) return route.fulfill({ body: tone, contentType: 'audio/wav' })
    if (path.includes('/guide/picture/')) {
      const item = frames.find((f) => f.asset === path.split('/').at(-1))
      const id = item.portraits?.[item.cast[0]] ?? item.cast[0]
      return route.fulfill({
        path: 'public/characters/v1/' + (id === personal.id ? 'xiaoyu' : id) + '.png',
        contentType: 'image/png',
      })
    }
    if (path.endsWith('/library/' + personal.id))
      return route.fulfill({ path: 'public/characters/v1/xiaoyu.png', contentType: 'image/png' })
    if (path.endsWith('/library/traits/' + personal.id)) return route.fulfill({ json: details })
    const data = req.postDataJSON()
    if (path.endsWith('/library/traits')) {
      details = { source: 'manual', description: data.description }
      return route.fulfill({ json: details })
    }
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
          custom: [personal],
          captions: [],
          shots: Array.from({ length: 6 }, (_, i) => script.split('\n')[Math.min(4, i)]).map((line, i) => ({
            line,
            at: i * 5,
            end: i * 5 + 5,
            cast: [i >= 2 && i <= 4 ? personal.id : 'xiaomei'],
            inherited: i === 3 || i === 4 ? [personal.id] : [],
            frame: '屋顶花园',
            motion: '雨水滑过棚顶，镜头缓慢推进',
          })),
        },
      })
    }
    if (path.endsWith('/guide/frame')) {
      const asset = crypto.randomUUID()
      frames.push({ ...data, asset })
      return route.fulfill({ json: { ...data, id: asset } })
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
  const snap = async (name) => compose.screenshot({ path: out + name + '.png' })
  const fit = async () =>
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.goto(origin, { waitUntil: 'domcontentloaded' })
  await story.fill('社区花园的故事')
  await button('先看剧本').click()
  await story.locator('.sr-tag').first().click()
  await button('小美').click()
  await story.locator('.sr-tag').nth(1).click()
  await button('雨天造型').click()
  await review.click()
  const ready = page.getByText(/已就绪 6 \/ 6/)
  await ready.waitFor()
  await button('镜头 4').click()
  await page.getByText('沿用上次').waitFor()
  await button('更换本镜参考图 雨天造型').click()
  await page.getByLabel('搜索本镜参考图').fill('阿杰')
  await page.locator('.shot-options button').filter({ hasText: '阿杰' }).click()
  await button('更换本镜参考图 阿杰').waitFor()
  assert.equal(frames.length, 6)
  assert(await button('确认分镜，生成 30 秒视频').isDisabled())
  await button('撤销画面修改').click()
  await ready.waitFor()
  await button('更换本镜参考图 雨天造型').click()
  await snap('desktop')
  await page.setViewportSize({ width: 375, height: 840 })
  await fit()
  await page.locator('.shot-options button').filter({ hasText: '小美' }).click()
  await fit()
  await snap('mobile')
  assert.equal(frames.length, 6)
  await page.getByRole('button', { name: /重画这一镜/ }).click()
  await ready.waitFor()
  assert.equal(frames.length, 7)
  assert.deepEqual(frames[6].portraits, { [personal.id]: 'xiaomei' })
  await button('镜头 5').click()
  await button('更换本镜参考图 雨天造型').waitFor()
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: /继续上次分镜/ }).click()
  await ready.waitFor()
  await button('镜头 4').click()
  await button('更换本镜参考图 小美').waitFor()
  assert.equal(frames.length, 7)
  await page.getByText('角色库', { exact: true }).first().click()
  await button('我的定制角色').click()
  await page.getByText(/已在本机识别/).waitFor()
  const traits = page.getByLabel('外观描述', { exact: true })
  assert.equal(await traits.inputValue(), details.description)
  await traits.fill('蓝色发带，短款外套，白色鞋子')
  await button('保存外观').click()
  await page.getByText(/已保存手动描述/).waitFor()
  assert.equal(details.description, '蓝色发带，短款外套，白色鞋子')
  await fit()
  assert.equal(plans.length, 1)
  assert.equal(writes.length, 1)
  assert.deepEqual([...quick, ...errors], [])
  console.log(
    'PASS Edge: active image, inherited look, preview change, undo, one redraw, restored board, independent neighbor, role notes, mobile.',
  )
} finally {
  await edge.close()
}
