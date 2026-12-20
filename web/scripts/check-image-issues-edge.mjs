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
  '旁白：夜班广播员收到一张没有署名的点歌单，背面只写着一个早已停播的节目名字。她从柜子里找出最后一期节目的录音，推起音量，耳机里忽然响起她小时候的声音。窗外最后一班电车驶过，站台上有人跟着那段熟悉的旋律，轻轻哼起了歌。'
const shots = Array.from({ length: 6 }, (_, i) => ({
  at: i * 5,
  end: i * 5 + 5,
  line: '夜班广播员',
  frame: '播音室灯光微亮',
  motion: '镜头缓缓拉近',
  cast: [],
}))
const board = { id: crypto.randomUUID(), people: {}, duration: 30, captions: [], shots }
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
  const errors = [],
    keys = [],
    paid = new Map()
  let mode = 'initial',
    unavailable = '',
    readsOfNew = 0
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
      const key = req.headers()['idempotency-key']
      keys.push(key)
      const data = req.postDataJSON()
      const replay = paid.has(key)
      if (!replay) paid.set(key, { ...data, id: crypto.randomUUID() })
      if (mode === 'policy')
        return route.fulfill({
          status: 422,
          json: {
            error: 'image_policy',
            diagnostic: { http: 400, providerCode: 'content_policy_violation', request: 'test-id-708' },
          },
        })
      if (mode === 'interrupted' && !replay) return route.abort()
      if (mode === 'download') unavailable = paid.get(key).id
      return route.fulfill({ json: paid.get(key) })
    }
    if (path.includes('/guide/picture/')) {
      if (unavailable && path.endsWith(unavailable)) {
        readsOfNew++
        if (mode === 'download') return route.fulfill({ status: 503, body: '' })
        if (mode === 'invalid') return route.fulfill({ contentType: 'image/png', body: 'broken' })
      }
      return route.fulfill({ path: 'public/characters/v1/teacher.png', contentType: 'image/png' })
    }
    errors.push(path)
    return route.abort()
  })
  const button = (name) => page.getByRole('button', { name })
  const ready = page.getByText(/已就绪 6 . 6/)
  const redraw = button(/重画这一镜/)
  const pic = page.locator('.guide-stage img')
  const reload = button(/重新加载新图/)
  const confirm = button('确认分镜，生成 30 秒视频')
  await page.goto(origin, { waitUntil: 'domcontentloaded' })
  await page.locator('#story').fill('无人署名的点歌单')
  await button('先看剧本').click()
  await button('确认剧本，生成分镜').click()
  await ready.waitFor()
  assert.equal(keys.length, 6)
  const old = await pic.getAttribute('src')
  mode = 'policy'
  await redraw.click()
  await page.getByText(/未通过审核.*保留上次/).waitFor()
  await page.getByText('错误详情').click()
  await page.getByText(/HTTP 400.*test-id-708/).waitFor()
  assert.equal(await pic.getAttribute('src'), old)
  assert.equal(keys.length, 7)
  mode = 'interrupted'
  await redraw.click()
  await page.waitForFunction(
    (v) => document.querySelector('.guide-stage img')?.getAttribute('src') !== v,
    old,
  )
  await ready.waitFor()
  assert.equal(keys.length, 9)
  assert.equal(keys[7], keys[8])
  assert.equal(paid.size, 8)
  const current = await pic.getAttribute('src')
  mode = 'download'
  await redraw.click()
  await reload.waitFor()
  assert.equal(readsOfNew, 2)
  assert.equal(await pic.getAttribute('src'), current)
  assert(await confirm.isDisabled())
  assert.equal(keys.length, 10)
  mode = 'invalid'
  await reload.click()
  await page.getByText(/新图已生成.*预览加载失败/).waitFor()
  assert.equal(await pic.getAttribute('src'), current)
  await page.setViewportSize({ width: 375, height: 860 })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await button(/继续上次分镜/).click()
  await reload.waitFor()
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  mode = 'ok'
  await reload.click()
  await ready.waitFor()
  assert.equal(keys.length, 10)
  assert.equal(paid.size, 9)
  assert(await confirm.isEnabled())
  mode = 'download'
  await redraw.click()
  await reload.waitFor()
  await button('保留原图').click()
  await ready.waitFor()
  assert.equal(keys.length, 11)
  assert.deepEqual(errors, [])
  console.log(
    'PASS Edge desktop + 375px: explicit policy, old image preserved, one keyed replay, bounded GET retry, broken data, restore, free reload, keep old, no video submission.',
  )
} finally {
  await edge.close()
}
