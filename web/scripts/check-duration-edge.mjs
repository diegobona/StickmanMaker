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
const draft = '旁白：院子里的小猫伸出爪子，把一片落叶投进信箱。\n动作：风吹开信箱的小门。'
const shots = [
  { at: 0, end: 11, line: '', frame: '树下的信箱', motion: '风吹起落叶', cast: [], dialogue: [] },
]
const board = { id: crypto.randomUUID(), duration: 11, people: {}, shots, captions: [] }
const payloads = []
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
    if (path.endsWith('/write') || path.endsWith('/guide/plan')) payloads.push(req.postDataJSON())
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

  const story = page.locator('#story')
  await story.fill('树下的信箱')
  await page.getByText('自动时长 · 根据剧本安排').waitFor()
  await story.fill('做一条45秒的动画，介绍信箱')
  await page.getByText('按主题要求 · 45 秒').waitFor()
  await button('自定义时长').click()
  const custom = page.getByRole('spinbutton', { name: '视频时长' })
  await custom.fill('181')
  assert(await button('先看剧本').isDisabled())
  await custom.fill('37')
  assert(await button('先看剧本').isEnabled())
  await button('改为自动').click()
  await story.fill('信箱里的一片落叶')
  await button('先看剧本').click()
  await page.getByText(/自动时长 · 预计/).waitFor()
  await button('确认剧本，生成分镜').click()
  await page.getByText('分镜预览 · 11 秒').waitFor()
  await button(/确认分镜，生成 11 秒视频/).waitFor()
  assert.equal(payloads.length, 2)
  assert(payloads.every((p) => p.autoDuration))
  assert.deepEqual(errors, [])
  console.log('PASS Edge auto, topic time, custom validation, measured preview. No external requests.')
} finally {
  await edge.close()
}
