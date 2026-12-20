// Run against the local preview. All API traffic is mocked, including the account.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import catalog from '../renderer/story/cast.json' with { type: 'json' }

const origin = 'http://127.0.0.1:5248'
import { storySample } from './story-samples.mjs'
const storyMode = process.argv.includes('--story')
const out = storyMode ? '../verification/story/' : '../verification/background/'
await mkdir(out, { recursive: true })
const background = storyMode ? storySample.background : '傍晚的海边邮局，蓝白相间的木柜台旁靠着一把船桨。'
const changed = '清晨的岛上邮局，石墙外有薄雾，绿色的邮筒上还挂着露珠。'
const lines = [
  '旁白：邮差走到门口，发现今天有一封很特别的信。',
  '动作：他把信封翻过来，又翻回去。',
  '@小明：这上面没有地址，只画了一座灯塔。',
  '旁白：他顺着海岸向前走，远处亮起了一束光。',
  '动作：他在灯塔门前敲了三下，门开了。',
  '@小明：请问，这里有人在等一封信吗？',
]
const text = (storyMode ? storySample.lines : lines).join('\n')
const reads = {
  '/api/commerce/entitlements': { units: 900 },
  '/api/commerce/status': { status: 'local' },
  '/api/commerce/account': { accountId: 'fixture', scopeVersion: '1' },
  '/api/stickman/balance': { voice: 'af_heart', seconds: 900, fast: true, localPlanner: false },
  '/api/stickman/projects': [{ id: 'prev', title: '已存的创作', state: 'failed' }],
  '/api/stickman/jobs/prev': {
    id: 'prev',
    state: 'failed',
    shots: [],
    engine: 'fast',
    original: text,
    delivery: 'mixed',
    characterVersion: 1,
    duration: 30,
    automaticCast: 'object',
    background: changed,
  },
  '/api/stickman/characters': { version: 1, spec: catalog.defaults },
  '/api/stickman/library': { profiles: [], ai: true },
}
const edge = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const p = await edge.newPage({ viewport: { width: 1220, height: 1040 }, serviceWorkers: 'block' })
  p.setDefaultTimeout(8000)
  const errors = [],
    plans = [],
    quick = [],
    frames = [],
    writes = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.route('**/*', async (route) => {
    const req = route.request(),
      u = new URL(req.url()),
      path = u.pathname
    if (u.origin !== origin) return route.abort()
    if (!path.startsWith('/api/') && req.method() === 'GET') return route.continue()
    if (reads[path]) return route.fulfill({ json: reads[path] })
    if (path.includes('/guide/audio/'))
      return route.fulfill({ body: Buffer.alloc(16), contentType: 'audio/mpeg' })
    if (path.includes('/guide/picture/'))
      return route.fulfill({ path: 'public/characters/v1/xiaoming.png', contentType: 'image/png' })
    const data = req.postDataJSON()
    if (path.endsWith('/write')) {
      if (data.mode === 'analyze')
        return route.fulfill({
          json: {
            id: crypto.randomUUID(),
            language: 'zh',
            draft: data.source,
            roles: { hits: [], groups: [] },
          },
        })
      writes.push(data)
      return route.fulfill({ json: { id: crypto.randomUUID(), language: 'zh', draft: text, background } })
    }
    if (path.endsWith('/create')) {
      quick.push(data)
      return route.fulfill({ status: 402, json: { error: 'insufficient_credits' } })
    }
    if (path.endsWith('/guide/plan')) {
      plans.push(data)
      return route.fulfill({
        json: {
          id: crypto.randomUUID(),
          duration: 30,
          people: data.people,
          captions: [],
          shots: lines.map((line, i) => ({
            line,
            at: i * 5,
            end: i * 5 + 5,
            cast: ['xiaoming'],
            frame: '海边',
            motion: '抬头',
          })),
        },
      })
    }
    if (path.endsWith('/guide/frame')) {
      frames.push(data)
      return route.fulfill({ json: { ...data, id: crypto.randomUUID() } })
    }
    errors.push(path)
    return route.abort()
  })
  const button = (name) => p.getByRole('button', { name, exact: true })
  const story = p.locator('#story'),
    setting = p.getByLabel('故事背景', { exact: true })
  const review = button('确认剧本，生成分镜'),
    ready = p.getByText(/已就绪 6 \/ 6/)
  await p.goto(origin, { waitUntil: 'domcontentloaded' })
  await story.fill(storyMode ? storySample.source : '一封只有灯塔图案的信。')
  assert.equal(await setting.count(), 0)
  await button('先看剧本').click()
  await review.waitFor()
  assert.equal(await setting.inputValue(), background)
  assert.equal((await story.locator('.cm-line').allTextContents()).join('\n'), text)
  const summary = await p.locator('#sm-guide').innerText()
  if (storyMode) {
    assert.equal(writes[0].engine, 'fast')
    assert.match(summary, /配音 83 字.*动作 82 字/)
    await p
      .getByText(/选中文字或输入 @ 补角色/)
      .first()
      .waitFor()
    await p.locator('.sm-compose').screenshot({ path: out + 'draft.png' })
    await story.press('Control+End')
    await p.keyboard.insertText('\n动作：' + '春'.repeat(100))
    assert(await review.isDisabled())
    await p.getByText(/动作描述请控制/).waitFor()
    await story.press('Control+z')
    assert(await review.isEnabled())
  }
  await setting.fill('春'.repeat(400))
  assert.equal(await p.locator('#sm-guide').innerText(), summary)
  assert(await review.isEnabled())
  await button('恢复 AI 初稿').click()
  assert.equal(await setting.inputValue(), background)
  await setting.fill(changed)
  await p.locator('.sm-compose').screenshot({ path: out + 'editor.png' })
  assert.equal(plans.length + frames.length + quick.length, 0)
  await review.click()
  await ready.waitFor()
  assert.equal(plans[0].background, changed)
  assert.equal(plans[0].text, text)
  assert.equal(plans[0].people.xiaoming, 'xiaoming')
  if (storyMode) assert.equal(plans[0].people.xiaomei, 'xiaomei')
  await p.reload({ waitUntil: 'domcontentloaded' })
  await p.getByRole('button', { name: /继续上次分镜/ }).click()
  await ready.waitFor()
  await button('返回改稿').click()
  await button('回到已生成的分镜').waitFor()
  assert.equal(await setting.inputValue(), changed)
  assert.equal(frames.length, 6)
  await setting.fill('')
  await review.click()
  await ready.waitFor()
  assert.equal(plans.length, 2)
  assert(!('background' in plans[1]))
  assert.equal(plans[1].text, text)
  await button('返回改稿').click()
  assert.equal(await setting.inputValue(), '')
  await p.getByRole('button', { name: /文案生成/ }).click()
  await story.fill(text)
  await button('先看剧本').click()
  await review.waitFor()
  assert.equal(await setting.inputValue(), '')
  await setting.fill('堤坝上的蓝色小屋，夕阳照着玻璃窗。')
  await p.setViewportSize({ width: 375, height: 812 })
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await p.locator('.sm-compose').screenshot({ path: out + 'mobile.png' })
  await review.click()
  await ready.waitFor()
  assert.equal(writes.length, 1)
  assert.equal(plans[2].background, '堤坝上的蓝色小屋，夕阳照着玻璃窗。')
  assert.equal(plans[2].text, text)
  await button('返回改稿').click()
  await p.getByRole('button', { name: /主题生成/ }).click()
  await button('返回修改主题').click()
  await button('跳过确认，一键生成 30 秒视频').click()
  await p.getByRole('alert').first().waitFor()
  assert.equal(quick[0].background, background)
  assert.equal(quick[0].text, text)
  assert.equal(writes.length, 2)
  await button('用此文案再创作').click()
  assert.equal(await setting.inputValue(), changed)
  assert.equal(await story.inputValue(), text)
  await button('跳过确认，一键生成 30 秒视频').click()
  await p.getByRole('alert').first().waitFor()
  assert.equal(quick[1].background, changed)
  assert.equal(quick[1].text, text)
  await p.getByRole('button', { name: /重新生成全片/ }).click()
  await p.getByRole('alert').first().waitFor()
  assert.equal(quick[2].background, changed)
  assert.equal(quick[2].reuseCast, 'prev')
  assert.equal(writes.length, 2)
  assert.deepEqual(errors, [])
  console.log('Edge OK: edit, restore, 400 chars, clear, refresh, manual, instant, mobile, reuse, retry')
} finally {
  await edge.close()
}
