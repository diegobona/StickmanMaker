// Offline component test. Use real Edge, mock every request, including the page itself.
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import catalog from '../renderer/story/cast.json' with { type: 'json' }
const { build } = createRequire(import.meta.resolve('vite'))('esbuild')
const { outputFiles } = await build({
  stdin: {
    contents:
      "import {createRoot} from 'react-dom/client'; import {Creator} from './src/stickman/Creator.tsx'; createRoot(document.getElementById('root')).render(<Creator/>)",
    resolveDir: process.cwd(),
    loader: 'tsx',
  },
  bundle: true,
  jsx: 'automatic',
  write: false,
  outfile: 'app.js',
  define: { 'process.env.NODE_ENV': '"production"' },
})
const origin = 'http://127.0.0.1:5278'
const errors = [],
  calls = []
const draft = [
  '旁白：天刚亮的时候我们来到山顶。',
  '主角：你知道今天的第一缕阳光会落在哪里吗？',
  '配角：也许会照到我们脚下的这条小路吧。',
  '动作：男孩抬头看着天边。',
  '旁白：山脚下的村庄慢慢亮了起来。',
].join('\n')
const browser = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const page = await browser.newPage({ serviceWorkers: 'block' })
  page.setDefaultTimeout(5000)
  page.on('pageerror', (e) => errors.push(e.message))
  const responses = {
    '/api/commerce/status': { status: 'local' },
    '/api/commerce/account': { accountId: 'offline', scopeVersion: 1 },
    '/api/stickman/projects': [],
    '/api/stickman/balance': { seconds: 90, voice: 'af_heart', localPlanner: false },
    '/api/stickman/characters': { version: 1, spec: catalog.defaults },
    '/api/stickman/write': { draft, id: 'preview', language: 'zh' },
    '/api/stickman/create': { id: 'demo' },
    '/api/stickman/jobs/demo': {
      id: 'demo',
      state: 'queued',
      delivery: 'mixed',
      characterVersion: 1,
      shots: [],
      original: draft,
    },
  }
  await page.route('**/*', (route) => {
    const req = route.request()
    const { origin: host, pathname } = new URL(req.url())
    if (host !== origin) return route.abort()
    if (/^\/stickman-voices\/(zh|en)-(af_heart|af_bella|am_echo|am_michael)\.mp3$/.test(pathname))
      return route.fulfill({ path: 'public' + pathname, contentType: 'audio/mpeg' })
    if (pathname === '/')
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"><div id="root"></div><script src="/app.js"></script>',
      })
    const asset = outputFiles.find((f) => f.path.endsWith(pathname.slice(1)))
    if (asset)
      return route.fulfill({
        contentType: pathname.endsWith('css') ? 'text/css' : 'text/javascript',
        body: asset.text,
      })
    if (req.method() === 'POST') {
      calls.push(req.postDataJSON())
      if (pathname === '/api/stickman/characters') {
        const { version, spec } = req.postDataJSON()
        responses[pathname] = { version: version + 1, spec }
      }
    }
    if (!Object.hasOwn(responses, pathname)) return route.abort()
    return route.fulfill({ json: responses[pathname] })
  })
  await page.goto(origin)
  await page.locator('.sm-options summary').first().click()
  if (process.argv.includes('--pending-defaults')) {
    const advanced = page.locator('.sm-options summary').first()
    const submit = page.locator('.sm-submit')
    const instant = page.locator('.sm-instant')
    const topic = '一位钟表师为什么把自己的表拨慢五分钟？'
    const story = page.locator('#story')
    const notice = page.locator('.sm-pending-defaults')
    await story.fill(topic)
    await page.locator('.sm-cast summary').click()
    const hair = page.getByLabel('主角发型', { exact: true })
    const before = await hair.inputValue()
    await hair.selectOption('pony')
    await advanced.click()
    assert(await submit.isEnabled(), 'Unsaved default roles must not block script preview')
    assert(await instant.isEnabled())
    await notice.waitFor()
    await submit.click()
    await page.locator('.sm-review').waitFor()
    assert.equal(calls.length, 1)
    assert.equal(calls[0].source, topic)
    assert.equal(await hair.inputValue(), 'pony')
    assert(await submit.isEnabled())
    await submit.click()
    await page.waitForFunction(() => !document.querySelector('.sm-submit').disabled)
    assert.equal(calls[1].characterVersion, 1)
    assert.equal(calls[1].edits, undefined)
    await page.getByRole('button', { name: '返回修改主题' }).click()
    assert.equal(await story.inputValue(), topic)
    await instant.click()
    await page.waitForFunction(() => !document.querySelector('.sm-submit').disabled)
    assert.deepEqual(
      calls.map((c) => c.mode ?? c.characterVersion),
      ['topic', 1, 'topic', 1],
    )
    await notice.getByRole('button', { name: /撤销/ }).click()
    assert.equal(await notice.count(), 0)
    assert.equal(await hair.inputValue(), before)
    await advanced.click()
    await hair.selectOption('bob')
    await hair.selectOption(before)
    assert.equal(await notice.count(), 0)
    await hair.selectOption('curls')
    await advanced.click()
    await notice.getByRole('button', { name: /保存/ }).click()
    await page.locator('.sm-cast summary').filter({ hasText: /v2/ }).waitFor({ state: 'attached' })
    assert.equal(calls.length, 5)
    assert.equal(calls[4].spec.lead.hair, 'curls')
    assert.equal(await notice.count(), 0)
    assert.deepEqual(errors, [])
    console.log('PASS pending defaults, preview, isolated submission, one click, restore and explicit save')
  } else if (process.argv.includes('--review')) {
    await (await import('./check-review-edge.mjs')).reviewEdge({ page, responses, calls, errors })
  } else if (process.argv.includes('--casting')) {
    const body = [
      '医生：请问你今天带来了什么特别的礼物呀？',
      '爷爷：这是我年轻的时候用过的一本日记。',
      '医生：这些漂亮的画也是你自己画的吗？',
      '爷爷：是呀每一幅画都记着一个老朋友的故事。',
    ].join('\n')
    const input = page.locator('#story')
    const view = page.locator('.sm-review')
    const pixels = () => view.locator('canvas').evaluateAll((nodes) => nodes.map((n) => n.toDataURL()))
    const mode = page.getByLabel('角色选择')
    assert.equal(await mode.inputValue(), 'auto')
    await page.getByRole('button', { name: /文案生成/ }).click()
    await input.fill(body)
    await view.waitFor()
    const before = await pixels()
    assert.equal(before.length, 2)
    assert.equal(await page.getByLabel('本片配角音色', { exact: true }).inputValue(), 'am_echo')
    await mkdir('../verification/casting', { recursive: true })
    for (const width of [1280, 390, 340]) {
      await page.setViewportSize({ width, height: 930 })
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      if (width !== 340)
        await page
          .locator('.sm-review')
          .screenshot({ path: '../verification/casting/edge-' + width + '.png' })
    }
    await page.getByLabel('本片主角音色', { exact: true }).selectOption('af_bella')
    await page.getByLabel('更换主角形象').click()
    await page.getByLabel('锁定本片主角形象').check()
    const after = await pixels()
    assert.notEqual(after[0], before[0])
    assert.equal(after[1], before[1])
    await page.getByLabel('本片配角音色', { exact: true }).selectOption('am_michael')
    await page.getByLabel('锁定本片配角音色').check()
    await mode.selectOption('saved')
    assert(await page.getByLabel('更换主角形象').isDisabled())
    await mode.selectOption('auto')
    assert.deepEqual(await pixels(), before)
    await page.getByLabel('更换主角形象').click()
    await page.getByLabel('锁定本片主角形象').check()
    await page.getByLabel('本片配角音色', { exact: true }).selectOption('am_michael')
    await page.getByLabel('锁定本片配角音色').check()
    await page.getByRole('button', { name: /主题生成/ }).click()
    assert(!(await page.getByLabel('锁定主角形象').isChecked()))
    const written = body.replaceAll('医生', '主角').replaceAll('爷爷', '配角')
    responses['/api/stickman/write'] = {
      draft: written,
      id: 'mock',
      language: 'zh',
      hints: {
        lead: { hair: 'bun', outfit: 'coat', voice: 'af_bella' },
        guest: { age: 'senior', voice: 'am_echo' },
      },
    }
    await input.fill('一个关于日记和老朋友的故事')
    assert.equal(calls.length, 0)
    await page.locator('.sm-submit').click()
    await view.waitFor()
    assert.equal(await page.getByLabel('本片主角音色', { exact: true }).inputValue(), 'af_bella')
    await input.fill(written.replace('礼物', '东西'))
    assert.notEqual(await page.getByLabel('本片主角音色', { exact: true }).inputValue(), 'af_bella')
    await page.getByRole('button', { name: '恢复 AI 初稿' }).click()
    assert.equal(await page.getByLabel('本片主角音色', { exact: true }).inputValue(), 'af_bella')
    await page.getByRole('button', { name: /文案生成/ }).click()
    assert.deepEqual(await pixels(), after)
    await page.locator('.sm-submit').click()
    await page.getByText('实际剧本 · 旁白＋角色对白').waitFor()
    assert.equal(calls.length, 2)
    assert.equal(calls[1].edits.guestVoice, 'am_michael')
    assert(calls[1].edits.lead)
    assert.deepEqual(
      { ...calls[1], edits: undefined },
      {
        edits: undefined,
        text: body,
        characterVersion: 1,
        delivery: 'auto',
        narratorVoice: 'auto',
        casting: { lead: true, guestVoice: true },
      },
    )
    assert.deepEqual(errors, [])
    console.log('PASS Edge modes, previews, lock isolation, edits, restore, confirmation, mobile widths')
  } else if (process.argv.includes('--appearance')) {
    const panel = page.locator('.sm-cast')
    await panel.locator('summary').click()
    await page.getByLabel('主角帽子').waitFor()
    const pixels = () =>
      page.locator('canvas.sm-portrait').evaluateAll((nodes) => nodes.map((v) => v.toDataURL()))
    const original = await pixels()
    assert.equal(original.length, 2)
    assert.notEqual(original[0], original[1])
    const change = async (label, options) => {
      for (const [field, value] of Object.entries(options))
        await page.getByLabel(label + field, { exact: true }).selectOption(value)
    }
    await change('主角', {
      帽子: 'plain',
      发型: 'bun',
      年龄: 'senior',
      配色: 'lagoon',
      服装: 'coat',
      配饰: 'badge',
    })
    await page.getByLabel('主角眼镜').check()
    const updated = await pixels()
    assert.notEqual(updated[0], original[0])
    assert.equal(updated[1], original[1])
    await page.getByRole('button', { name: '撤销修改' }).click()
    assert.deepEqual(await pixels(), original)
    await change('配角', {
      帽子: 'helmet',
      发型: 'crop',
      发色: 'brown',
      胡须: 'short',
      服装: 'overalls',
      体型: 'athletic',
      配色: 'honey',
    })
    await page.getByLabel('配角眼镜').uncheck()
    await change('主角', { 年龄: 'child', 帽子: 'plain', 发型: 'pony', 发色: 'ginger', 服装: 'hoodie' })
    assert.equal(calls.length, 0)
    await page.getByRole('button', { name: '保存为默认角色' }).click()
    await panel.getByText(/我的默认角色 · v2/).waitFor()
    const after = await pixels()
    assert.equal(calls.length, 1)
    assert.equal(calls[0].spec.guest.outfit, 'overalls')
    assert.equal(calls[0].spec.lead.hair, 'pony')
    await page.reload()
    await page.locator('.sm-options summary').first().click()
    await panel.locator('summary').click()
    await panel.getByText(/我的默认角色 · v2/).waitFor()
    assert.deepEqual(await pixels(), after)
    await mkdir('../verification/appearance', { recursive: true })
    for (const width of [1280, 390, 340]) {
      await page.setViewportSize({ width, height: 910 })
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      if (width !== 340) await panel.screenshot({ path: '../verification/appearance/edge-' + width + '.png' })
    }
    assert.deepEqual(errors, [])
    console.log('PASS Edge: both previews, isolated edits, revert, save, reload and 3 layout widths')
  } else {
    const mode = page.getByLabel('配音方式')
    const narrator = page.getByLabel('旁白音色', { exact: true })
    assert.equal(await mode.inputValue(), 'auto')
    assert.deepEqual(await mode.locator('option').allTextContents(), [
      'AI 自动决定',
      '仅旁白',
      '仅角色对白',
      '旁白＋角色对白',
      '无人声',
    ])
    const input = page.locator('#story')
    await input.fill('清晨等日出')
    await narrator.selectOption('am_echo')
    await page.getByRole('button', { name: /文案生成/ }).click()
    await input.fill(draft)
    assert.equal(await narrator.inputValue(), 'auto')
    assert.match(await page.locator('#sm-guide').innerText(), /旁白＋角色对白/)
    await mode.selectOption('lines')
    assert(await narrator.isHidden())
    await mode.selectOption('action')
    assert.match(await page.locator('#sm-guide').innerText(), /保留音乐和音效/)
    await mode.selectOption('mixed')
    await input.fill('主角：小心。\n配角：知道了。')
    assert.match(await page.getByRole('alert').innerText(), /需要旁白/)
    assert(await page.locator('.sm-submit').isDisabled())
    await page.setViewportSize({ width: 390, height: 844 })
    await page.locator('.sm-cast summary').click()
    assert(await page.getByLabel('配角音色', { exact: true }).isVisible())
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.getByRole('button', { name: /主题生成/ }).click()
    assert.equal(await input.inputValue(), '清晨等日出')
    assert.equal(await mode.inputValue(), 'auto')
    assert.equal(await narrator.inputValue(), 'am_echo')
    assert.equal(calls.length, 0)
    await page.locator('.sm-instant').click()
    await page.getByText('实际剧本 · 旁白＋角色对白').waitFor()
    assert.deepEqual(calls, [
      { mode: 'topic', source: '清晨等日出', language: 'auto', delivery: 'auto' },
      {
        text: draft,
        characterVersion: 1,
        delivery: 'auto',
        writingId: 'preview',
        narratorVoice: 'am_echo',
        casting: {},
      },
    ])
    assert.deepEqual(errors, [])
    console.log(
      'PASS Microsoft Edge · five modes, responsive controls, isolated drafts, validation, one-click route',
    )
  }
} finally {
  await browser.close()
}
