import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'
import catalog from '../renderer/story/cast.json' with { type: 'json' }
import { animationSeconds } from '../src/stickman/animation.ts'

const server = await createServer({
  configFile: false, envDir: false, appType: 'custom',
  server: { host: '127.0.0.1', port: 0, hmr: false, open: false },
  plugins: [{
    name: 'target-fit-fixture', configureServer(s) {
      s.middlewares.use((req, res, next) => {
        if (req.url?.split('?')[0] !== '/') return next()
        res.setHeader('content-type', 'text/html; charset=utf-8')
        res.end('<meta name="viewport" content="width=device-width"><div id="root"></div><script type="module" src="/@id/target-fit"></script>')
      })
    },
    resolveId(id) { if (id === 'target-fit') return id },
    load(id) {
      if (id !== 'target-fit') return
      return `import {createRoot} from 'react-dom/client'
        import {createElement} from 'react'
        import {Creator} from '/src/stickman/Creator.tsx'
        import {StudioLanguage} from '/src/stickman/studioLocale.tsx'
        createRoot(document.getElementById('root')).render(createElement(StudioLanguage,{initial:'zh'},createElement(Creator)))`
    },
  }],
})
await server.listen()
const origin = new URL(server.resolvedUrls.local[0]).origin
const tasks = { enabled: true, draftPrice: 30, balance: 6600, jobs: [] }
const reads = {
  '/api/commerce/entitlements': { units: 900 },
  '/api/commerce/billing': { products: [] },
  '/api/commerce/status': { status: 'local' },
  '/api/commerce/account': { accountId: 'lab', scopeVersion: '1' },
  '/api/stickman/balance': { voice: 'af_heart', seconds: 900, fast: true, localPlanner: false },
  '/api/stickman/projects': [],
  '/api/stickman/characters': { version: 1, spec: catalog.defaults },
  '/api/stickman/library': { profiles: [], ai: false },
  '/api/stickman/animation/jobs': tasks,
}
const story = '旁白：风停了，街灯刚刚亮起。\n动作：@小明 敲了敲窗户。\n@小明：你听到声音了吗？'
const timed = seconds => story + '\n静默：' + (seconds - animationSeconds(story + '\n静默：10秒', []) + 10) + '秒'
const overlong = timed(422), shorter = timed(300), fitted = timed(180)
let draftOutput = overlong
let rewriteOutput = [shorter, fitted]
let rewriteByTarget
const drafts = [], revisions = [], submissions = []

const browser = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 910 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(10000)
  await page.route('**/*', route => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin !== origin) return route.abort()
    if (!url.pathname.startsWith('/api/')) return route.continue()
    if (reads[url.pathname]) return route.fulfill({ json: reads[url.pathname] })
    if (url.pathname === '/api/stickman/animation/film') {
      submissions.push(req.postDataJSON())
      return route.fulfill({ json: { id: req.headers()['idempotency-key'] } })
    }
    if (url.pathname !== '/api/stickman/animation/draft') return route.abort()
    const id = req.headers()['idempotency-key']
    const body = req.postDataJSON()
    if (body.revision) {
      revisions.push({ id, body })
      const output = rewriteByTarget ? rewriteByTarget(body) : rewriteOutput.shift()
      assert.ok(output, 'unexpected extra rewrite')
      return route.fulfill({ json: { draftId: id, script: output, background: '', roles: [], uncertain: [] } })
    }
    drafts.push(body)
    tasks.balance -= tasks.draftPrice
    return route.fulfill({ json: {
      draftId: id, draftPoints: tasks.draftPrice, script: draftOutput,
      background: '山顶', roles: ['小明'], uncertain: [],
    } })
  })
  await page.goto(origin, { waitUntil: 'domcontentloaded' })
  const length = page.locator('.an-length')
  await length.getByRole('button', { name: '自定义', exact: true }).click()
  await length.getByRole('spinbutton').fill('180')
  await page.locator('#animation-input').fill('露西连续三周收到未来自己的短信')
  await page.getByRole('button', { name: '生成剧本', exact: true }).click()
  const scriptTime = page.locator('.an-text .an-script-heading small')
  const actions = page.locator('.an-text .an-script-actions')
  const shorten = actions.getByRole('button', { name: '精简', exact: true })
  const duration = page.locator('.an-config .an-length .an-final-duration')
  const selection = page.locator('.an-duration-select select')
  await scriptTime.waitFor()

  assert.equal(drafts.at(-1).targetSeconds, 180)
  assert.equal(revisions.length, 2)
  assert.equal(revisions[0].body.script, overlong)
  assert.equal(revisions[0].body.estimateSeconds, 422)
  assert.equal(revisions[0].body.targetSeconds, 180)
  assert.equal(revisions[1].body.script, shorter)
  assert.equal(revisions[1].body.estimateSeconds, 300)
  assert.equal(revisions[1].body.targetSeconds, 180)
  assert.equal(await scriptTime.textContent(), '当前剧本预计时长约 180 秒')
  assert.doesNotMatch(await page.locator('body').innerText(), /exceeds the 180-second limit|kept the original|超过 180 秒上限|保留原稿/)
  assert.equal(tasks.balance, 6570)
  assert.equal(drafts.length, 1)

  // The same one-click guarantee applies when shortening an existing draft.
  const editor = page.locator('.an-text .cm-content')
  await editor.focus()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.insertText('静默：242秒')
  const editedOverlong = fitted + '\n静默：242秒'
  await page.waitForFunction(()=>document.querySelector('.an-text .an-script-heading small')?.textContent?.includes('422 秒'))
  rewriteOutput = [shorter, fitted]
  const beforeManual = revisions.length
  assert.equal(await duration.count(), 0)
  await shorten.click()
  await scriptTime.filter({ hasText: '180 秒' }).waitFor()
  assert.equal(revisions.length, beforeManual + 2)
  assert.equal(revisions[beforeManual].body.script, editedOverlong)
  assert.equal(revisions[beforeManual + 1].body.script, shorter)
  assert.equal(await scriptTime.textContent(), '当前剧本预计时长约 180 秒')
  assert.doesNotMatch(await page.locator('body').innerText(), /exceeds the 180-second limit|kept the original|超过 180 秒上限|保留原稿/)
  assert.equal(tasks.balance, 6570)

  // Real production returned 201 seconds repeatedly when asked for 180.
  // A stalled target must become stricter instead of making the same request again.
  const nearOverlong = timed(201)
  await editor.focus()
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText(nearOverlong)
  await page.waitForFunction(()=>document.querySelector('.an-text .an-script-heading small')?.textContent?.includes('201 秒'))
  rewriteByTarget = body => body.targetSeconds > 150 ? nearOverlong : fitted
  const beforeAdaptive = revisions.length
  await shorten.click()
  await scriptTime.filter({ hasText: '180 秒' }).waitFor()
  const adaptive = revisions.slice(beforeAdaptive)
  assert.ok(adaptive.length >= 2)
  assert.ok(adaptive[0].body.targetSeconds < 180)
  assert.ok(adaptive.at(-1).body.targetSeconds < adaptive[0].body.targetSeconds)
  assert.equal(await scriptTime.textContent(), '当前剧本预计时长约 180 秒')
  assert.doesNotMatch(await page.locator('body').innerText(), /exceeds the 180-second limit|kept the original|超过 180 秒上限|保留原稿|saved.*resume/i)
  console.log('Edge: new and existing overlong drafts are automatically fitted to 180 seconds OK')

  // Choosing a film duration never implicitly edits the approved text or drops its ending.
  const withEnding = n => story + '\n' + '旁白：他从口袋里掏出一枚钥匙，小心地打开了窗户。\n'.repeat(n)
    + '静默：4秒\n旁白：门开了，他终于回家了。\n动作：最后一盏灯熄灭。'
  const original = withEnding(11), edited = withEnding(10)
  assert.equal(animationSeconds(original, []), 68)
  assert.equal(animationSeconds(edited, []), 63)
  const showDraft = async () => {
    draftOutput = original
    rewriteByTarget = undefined
    rewriteOutput = [edited]
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.locator('#animation-input').fill('深夜归家的故事')
    await length.getByRole('button', { name: '自动', exact: true }).click()
    await page.getByRole('button', { name: '生成剧本', exact: true }).click()
    await scriptTime.filter({ hasText: '68 秒' }).waitFor()
    assert.equal(await selection.inputValue(), 'auto')
    await shorten.waitFor()
    await actions.getByRole('button', { name: '扩写', exact: true }).waitFor()
  }
  const generate = seconds => page.getByRole('button', { name: `生成动画 · ${seconds * 10} 积分`, exact: true })
  const verify = async seconds => {
    assert.equal(await duration.textContent(), `成片时长 ${seconds} 秒`)
    assert.equal(await page.locator('.an-cost span').first().textContent(), `${seconds} 秒视频 · 动画消耗 ${seconds * 10} 积分`)
    assert.ok(await generate(seconds).isEnabled())
  }
  const submit = async (seconds, script) => {
    await verify(seconds)
    const count = submissions.length
    await Promise.all([page.waitForResponse('**/api/stickman/animation/film'), generate(seconds).click()])
    assert.equal(submissions.length, count + 1)
    assert.equal(submissions.at(-1).seconds, seconds)
    assert.equal(submissions.at(-1).script, script)
  }
  const beforeOptional = revisions.length
  await showDraft()
  await verify(68)
  await selection.selectOption('60')
  assert.equal(await scriptTime.textContent(), '当前剧本预计时长约 68 秒')
  await submit(60, original)
  assert.equal(revisions.length, beforeOptional)

  // One voluntary pass may leave a 63s estimate. The 60s submission remains immediately available.
  await showDraft()
  await selection.selectOption('60')
  await shorten.click()
  await scriptTime.filter({ hasText: '63 秒' }).waitFor()
  assert.equal(revisions.length, beforeOptional + 1)
  assert.equal(revisions.at(-1).body.targetSeconds, 60)
  assert.equal(revisions.at(-1).body.script, original)
  await submit(60, edited)
  assert.equal(revisions.length, beforeOptional + 1)

  await showDraft()
  await selection.selectOption('custom')
  await length.getByRole('spinbutton').fill('75')
  await submit(75, original)
  await showDraft()
  await shorten.click()
  await scriptTime.filter({ hasText: '63 秒' }).waitFor()
  assert.equal(await selection.inputValue(), 'auto')
  await submit(63, edited)
  assert.equal(revisions.length, beforeOptional + 2)
  console.log('Edge: Auto, custom and 68s script to 60s film preserve the approved ending, exact costs and single-pass edits OK')
} finally {
  await browser.close()
  await server.close()
}
