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
  '旁白：列车驶进隧道，车窗变成了一面镜子。乘客们突然发现，镜子里映出的车厢竟然比现实中多出一排座位。有人起身走向车厢尽头，抬手轻轻推开那扇从来没有人注意过的小门，里面传来熟悉的报站声。他们抬头看了看站名，才发现列车已经提前到达了下一站。'
const shots = Array.from({ length: 5 }, (_, i) => ({
  at: i * 6,
  end: (i + 1) * 6,
  line: '',
  frame: '车厢',
  motion: '推镜头',
  cast: [],
  dialogue: [],
}))
shots[0].dialogue = [
  { start: 0, speaker: '旁白', before: '', spoken: '列车驶进隧道。', after: '' },
  { start: 4, speaker: '乘客', before: '', spoken: '你注意到了吗，', after: '最后一排是空的。' },
]
shots[1].dialogue = [
  { start: 6, speaker: '乘客', before: '你注意到了吗，', spoken: '最后一排是空的。', after: '' },
  { start: 9, speaker: '站长（画外音）', before: '', spoken: '下一站，海岸。', after: '' },
]
const board = { id: crypto.randomUUID(), duration: 30, people: {}, shots, captions: [] }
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

  await page.goto(origin, { waitUntil: 'domcontentloaded' })
  await page.locator('#story').fill('隧道尽头的车厢')
  await button(/先看剧本/).click()
  await button(/确认剧本，生成分镜/).click()
  await page.getByText(/已就绪 5 . 5/).waitFor()
  const summary = page.getByText('查看本镜台词')
  const lines = page.locator('.shot-lines')
  assert(!(await lines.isVisible()))
  await summary.click()
  assert.deepEqual(await lines.locator('b').allTextContents(), ['旁白', '乘客'])
  assert.equal(await lines.locator('mark').last().textContent(), '你注意到了吗，')
  await page.setViewportSize({ width: 375, height: 800 })
  await button('镜头 2').click()
  await summary.click()
  assert.deepEqual(await lines.locator('b').allTextContents(), ['乘客', '站长（画外音）'])
  assert.equal(await lines.locator('mark').first().textContent(), '最后一排是空的。')
  assert.equal(await lines.locator('span').first().textContent(), '你注意到了吗，最后一排是空的。')
  assert(await lines.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await button('镜头 3').click()
  assert.equal(await summary.count(), 0)
  assert.equal(paid.length, 5)
  assert.deepEqual(errors, [])
  console.log(
    'PASS Edge desktop + 375px, dynamic board, full context, speaking roles, excerpt and silent shot',
  )
} finally {
  await edge.close()
}
