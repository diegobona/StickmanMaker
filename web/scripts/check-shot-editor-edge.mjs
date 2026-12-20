import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import catalog from '../renderer/story/cast.json' with { type: 'json' }

// Static loopback assets only. New mock project, no live API or existing browser profile.
const origin = 'http://127.0.0.1:5248'
const reads = {
  '/api/commerce/entitlements': { units: 900 },
  '/api/commerce/status': { status: 'local' },
  '/api/commerce/account': { accountId: 'lab', scopeVersion: '1' },
  '/api/stickman/balance': { voice: 'af_heart', seconds: 900, fast: true, localPlanner: false },
  '/api/stickman/projects': [],
  '/api/stickman/characters': { version: 1, spec: catalog.defaults },
  '/api/stickman/library': { profiles: [], ai: true },
}
const draft =
  '旁白：山顶的气象站收到了来自海边的明信片。值班员把它贴在地图上，连起了过去一年收到的所有卡片。那些看似零散的点，恰好标出了一群候鸟从海边飞回家乡的路线。窗外忽然传来一声清脆的鸣叫，他们推开窗，看见天空中熟悉的队伍。'
const shots = Array.from({ length: 6 }, (_, i) => ({
  at: 5 * i,
  end: 5 * i + 5,
  line: '测试不应显示的旧文本',
  frame: '山顶气象站',
  motion: '窗外的云层渐渐散开',
  cast: ['a', 'b'],
}))
const board = {
  id: crypto.randomUUID(),
  people: { a: 'teacher', alt: 'doctor', b: 'ajie', c: 'xiaoyu' },
  labels: { a: '站长', b: '助手', c: '访客' },
  aliases: { alt: 'a' },
  duration: 30,
  shots,
  captions: [{ a: 1, b: 3, text: '气象站收到一张明信片。' }],
}
const audio = Buffer.alloc(480044)
audio.write('RIFF')
audio.writeUInt32LE(audio.length - 8, 4)
audio.write('WAVEfmt ', 8)
audio.writeUInt32LE(16, 16)
audio.writeUInt16LE(1, 20)
audio.writeUInt16LE(1, 22)
audio.writeUInt32LE(8000, 24)
audio.writeUInt32LE(16000, 28)
audio.writeUInt16LE(2, 32)
audio.writeUInt16LE(16, 34)
audio.write('data', 36)
audio.writeUInt32LE(audio.length - 44, 40)
const edge = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const page = await edge.newPage({ viewport: { width: 1260, height: 900 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(7800)
  const paid = [],
    errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname
    if (url.origin !== origin) return route.abort()
    if (!path.startsWith('/api/') && req.method() === 'GET') return route.continue()
    if (reads[path] && req.method() === 'GET') return route.fulfill({ json: reads[path] })
    if (path.endsWith('/write'))
      return route.fulfill({
        json: { id: crypto.randomUUID(), language: 'zh', draft, roles: { groups: [], hits: [] } },
      })
    if (path.endsWith('/guide/plan')) return route.fulfill({ json: board })
    if (path.includes('/guide/audio/')) return route.fulfill({ body: audio, contentType: 'audio/wav' })
    if (path.endsWith('/guide/frame')) {
      const data = req.postDataJSON()
      paid.push(data)
      return route.fulfill({ json: { ...data, id: crypto.randomUUID() } })
    }
    if (path.includes('/guide/picture/'))
      return route.fulfill({ path: 'public/characters/v1/teacher.png', contentType: 'image/png' })
    errors.push(path)
    return route.abort()
  })
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const pick = (text) => page.locator('.shot-options .shot-faces button').filter({ hasText: text })
  const panel = page.locator('.guide-edit')
  const snap = async (name) => panel.screenshot({ path: process.env.TEMP + '/shot16-' + name + '.png' })
  await page.goto(origin, { waitUntil: 'domcontentloaded' })
  await page.locator('#story').fill('山顶气象站的明信片')
  await button(/先看剧本/).click()
  const ready = page.getByText(/已就绪 6 . 6/)
  const confirm = button(/确认分镜，生成/)
  await button(/确认剧本，生成分镜/).click()
  await ready.waitFor()
  assert.equal(await panel.locator('input[type=checkbox]').count(), 0)
  assert(!(await panel.innerText()).includes('测试不应显示'))
  await snap('desktop')
  await page.getByText('查看本镜台词').click()
  await page.getByText('气象站收到一张明信片。').waitFor()
  await page.getByText('编辑画面与动作').click()
  await panel.getByLabel(/动作与运镜/).fill('风吹动屋檐上的小旗')
  assert(await confirm.isEnabled())
  await panel.getByLabel(/画面描述/).fill('远山和薄雾')
  assert(await confirm.isDisabled())
  await button('撤销画面修改').click()
  assert.equal(await panel.getByLabel(/动作与运镜/).inputValue(), '风吹动屋檐上的小旗')
  await page.getByText('编辑画面与动作').click()
  await button(/站长.*换造型/).click()
  await pick('医生').click()
  assert(await confirm.isDisabled())
  await button('镜头 2').click()
  assert(await button(/站长.*老师.*换造型/).isVisible())
  assert.equal(await page.getByText('查看本镜台词').count(), 0)
  await button('镜头 1').click()
  await page.setViewportSize({ width: 375, height: 820 })
  await button(/助手.*换造型/).click()
  await button('移出这一镜').click()
  await button('添加角色').click()
  assert.equal(await pick('站长').count(), 0)
  await pick('访客').click()
  await snap('narrow')
  assert(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await button(/访客.*换造型/).click()
  await pick('医生').click()
  assert.equal(paid.length, 6)
  await button(/重画这一镜/).click()
  await ready.waitFor()
  assert.deepEqual(paid.at(-1).cast, ['a', 'c'])
  assert.deepEqual(paid.at(-1).portraits, { a: 'doctor', c: 'doctor' })
  assert.equal(paid.length, 7)
  for (const r of ['站长', '访客']) {
    await button(new RegExp(r + '.*换造型')).click()
    await button('移出这一镜').click()
  }
  await button('添加角色').click()
  assert.equal(await page.locator('.shot-options .shot-faces button').count(), 3)
  await pick('站长').click()
  await button('撤销画面修改').click()
  await ready.waitFor()
  assert.equal(paid.length, 7)
  assert.deepEqual(errors, [])
  console.log(
    'PASS Edge 375px + desktop, single character picker, add/remove/restore, no duplicate appearances, shared looks, captions, motion without redraw, undo, isolated frame request, no video calls',
  )
} finally {
  await edge.close()
}
