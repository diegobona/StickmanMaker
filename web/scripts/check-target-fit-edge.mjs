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
let paidDraftId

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
      if (output === null) return route.fulfill({ status: 422, json: { failedDraft: { reason: 'format' } } })
      assert.ok(output, 'unexpected extra rewrite')
      return route.fulfill({ json: { draftId: id, draftPoints: 0, script: output, background: '', roles: [], uncertain: [] } })
    }
    drafts.push(body)
    paidDraftId = id
    tasks.balance -= tasks.draftPrice
    return route.fulfill({ json: {
      draftId: id, draftPoints: tasks.draftPrice, script: draftOutput,
      background: '山顶', roles: ['小明'], uncertain: [],
    } })
  })
  await page.goto(origin, { waitUntil: 'domcontentloaded' })
  const length = page.locator('.an-length')
  const auto = length.getByRole('button', { name: '自动', exact: true })
  assert.equal(await auto.getAttribute('aria-pressed'), 'true')
  await length.getByRole('button', { name: '自定义', exact: true }).click()
  await length.getByRole('spinbutton').fill('180')
  await page.locator('#animation-input').fill('露西连续三周收到未来自己的短信')
  await page.getByRole('button', { name: '生成剧本', exact: true }).click()
  const actions = page.locator('.an-text .an-script-actions')
  const shorten = page.locator('.an-config .an-rewrite').getByRole('button', { name: '精简剧本', exact: true })
  const cost = page.locator('.an-cost span').first()
  const fittedCost = cost.filter({ hasText: '180 秒视频' })
  const duration = page.locator('.an-config .an-final-duration strong')
  const noLengthPicker = async () => {
    assert.equal(await page.locator('.an-config .an-duration-select, .an-config .an-length-options, .an-config .an-length input').count(), 0)
    assert.equal(await page.getByRole('combobox', { name: '视频时长' }).count(), 0)
  }
  await fittedCost.waitFor()
  assert.equal(await page.locator('.an-script-heading small').count(), 0)
  await noLengthPicker()
  assert.equal(await duration.textContent(), '180 秒')
  assert.equal(drafts.at(-1).targetSeconds, 180)
  assert.equal(revisions.length, 2)
  assert.equal(revisions[0].body.script, overlong)
  assert.equal(revisions[0].body.estimateSeconds, 422)
  assert.equal(revisions[0].body.targetSeconds, 180)
  assert.equal(revisions[1].body.script, shorter)
  assert.equal(revisions[1].body.estimateSeconds, 300)
  assert.equal(revisions[1].body.targetSeconds, 180)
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
  await shorten.waitFor()
  rewriteOutput = [shorter, fitted]
  const beforeManual = revisions.length
  assert.ok(await page.getByRole('button', { name: /^生成动画/ }).isDisabled())
  await shorten.click()
  await fittedCost.waitFor()
  assert.equal(revisions.length, beforeManual + 2)
  assert.equal(revisions[beforeManual].body.script, editedOverlong)
  assert.equal(revisions[beforeManual + 1].body.script, shorter)
  assert.doesNotMatch(await page.locator('body').innerText(), /exceeds the 180-second limit|kept the original|超过 180 秒上限|保留原稿/)
  assert.equal(tasks.balance, 6570)

  // Real production returned 201 seconds repeatedly when asked for 180.
  // A stalled target must become stricter instead of making the same request again.
  const nearOverlong = timed(201)
  await editor.focus()
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText(nearOverlong)
  await shorten.waitFor()
  rewriteByTarget = body => body.targetSeconds > 150 ? nearOverlong : fitted
  const beforeAdaptive = revisions.length
  await shorten.click()
  await fittedCost.waitFor()
  const adaptive = revisions.slice(beforeAdaptive)
  assert.ok(adaptive.length >= 2)
  assert.ok(adaptive[0].body.targetSeconds < 180)
  assert.ok(adaptive.at(-1).body.targetSeconds < adaptive[0].body.targetSeconds)
  assert.doesNotMatch(await page.locator('body').innerText(), /exceeds the 180-second limit|kept the original|超过 180 秒上限|保留原稿|saved.*resume/i)
  console.log('Edge: new and existing overlong drafts are automatically fitted to 180 seconds OK')

  // Only the first step accepts a target. Use real narration, character
  // references and a recognizable final action for the editing tests.
  const withEnding = n => story + '\n' + '旁白：他从口袋里掏出一枚钥匙，小心地打开了窗户。\n'.repeat(n)
    + '静默：4秒\n旁白：门开了，他终于回家了。\n动作：最后一盏灯熄灭。'
  const original = withEnding(11), edited = withEnding(10)
  assert.equal(animationSeconds(original, []), 68)
  assert.equal(animationSeconds(edited, []), 63)
  const showDraft = async (script, target, rewrites = [], blocked = false) => {
    draftOutput = script
    rewriteByTarget = undefined
    rewriteOutput = rewrites
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.locator('#animation-input').fill('深夜归家的故事')
    assert.equal(await auto.getAttribute('aria-pressed'), 'true')
    if (target === 75) {
      await length.getByRole('button', { name: '自定义', exact: true }).click()
      await length.getByRole('spinbutton').fill('75')
    } else if (target) {
      await length.getByRole('button', { name: `${target} 秒`, exact: true }).click()
    }
    const balance = tasks.balance, count = drafts.length
    await page.getByRole('button', { name: '生成剧本', exact: true }).click()
    await duration.waitFor()
    await noLengthPicker()
    assert.equal(drafts.length, count + 1)
    assert.equal(drafts.at(-1).targetSeconds, target ?? null)
    assert.equal(tasks.balance, balance - 30)
    assert.equal(await shorten.count(), blocked ? 1 : 0)
    assert.equal(await actions.getByRole('button', { name: /精简|扩写/ }).count(), 0)
  }
  const replaceText = async text => {
    await editor.focus()
    await page.keyboard.press('Control+a')
    await page.keyboard.insertText(text)
  }
  const generate = seconds => page.getByRole('button', { name: `生成动画 · ${seconds * 10} 积分`, exact: true })
  const verify = async seconds => {
    await duration.filter({ hasText: new RegExp('^' + seconds + ' 秒$') }).waitFor()
    assert.equal(await cost.textContent(), `${seconds} 秒视频 · 动画消耗 ${seconds * 10} 积分`)
    assert.ok(await generate(seconds).isEnabled())
  }
  const submit = async (seconds, script) => {
    await verify(seconds)
    const count = submissions.length
    await Promise.all([page.waitForResponse('**/api/stickman/animation/film'), generate(seconds).click()])
    assert.equal(submissions.length, count + 1)
    assert.equal(submissions.at(-1).seconds, seconds)
    assert.equal(submissions.at(-1).script, script)
    assert.equal(submissions.at(-1).draftId, paidDraftId)
  }
  const beforeOptional = revisions.length
  const close = original.replace('静默：4秒', '静默：25秒')
  assert.equal(animationSeconds(close, []), 89)
  await showDraft(close, 90)
  await submit(89, close)
  await showDraft(original, 60)
  await submit(60, original)
  await showDraft(original, 75)
  await submit(68, original)
  assert.equal(revisions.length, beforeOptional)

  // Auto follows edits. With a cap, removing content must not create padding,
  // trigger an expansion, or bill for the unused seconds.
  const long = withEnding(27).replace('静默：4秒', '静默：11秒')
  const brief = withEnding(4).replace('静默：4秒', '静默：5秒')
  assert.equal(animationSeconds(long, []), 150)
  assert.equal(animationSeconds(brief, []), 36)
  await showDraft(brief)
  await verify(36)
  await replaceText(long)
  await submit(150, long)
  await showDraft(original, 60)
  await replaceText(brief)
  await submit(36, brief)
  assert.equal(revisions.length, beforeOptional)

  // An overlong generated draft can be fitted once before review. A user edit
  // must stay intact until the user explicitly requests shortening.
  await showDraft(long, 60, [edited])
  assert.equal(revisions.length, beforeOptional + 1)
  assert.equal(revisions.at(-1).body.revision, 'shorten')
  assert.equal(revisions.at(-1).body.script, long)
  await submit(60, edited)
  await showDraft(original, 60, [edited])
  await replaceText(long)
  await shorten.waitFor()
  assert.ok(await page.getByRole('button', { name: /^生成动画/ }).isDisabled())
  assert.equal(revisions.length, beforeOptional + 1)
  await shorten.click()
  await actions.getByRole('button', {name: '撤销改写'}).waitFor()
  assert.equal(revisions.length, beforeOptional + 2)
  assert.equal(revisions.at(-1).body.targetSeconds, 60)
  assert.equal(revisions.at(-1).body.script, long)
  await submit(60, edited)

  // Even a small overrun cannot be absorbed when mandatory pauses fill the slot.
  const pause = '静默：60秒\n旁白：他终于回家了。\n动作：最后一盏灯熄灭。'
  const resolved = pause.replace('60秒', '48秒')
  await showDraft(original, 60, [resolved])
  await replaceText(pause)
  await shorten.waitFor()
  assert.ok(await page.getByRole('button', { name: /^生成动画/ }).isDisabled())
  await shorten.click()
  await actions.getByRole('button', {name: '撤销改写'}).waitFor()
  await submit(animationSeconds(resolved, []), resolved)
  assert.equal(revisions.length, beforeOptional + 3)

  // A literal prefix fits the time budget but loses the ending. Even if the
  // next two attempts fail, keep the editable original for a free manual retry.
  const cutoff = long.split('\n').slice(0, 9).join('\n')
  assert.ok(animationSeconds(cutoff, []) < 60)
  const balanceBefore = tasks.balance, draftsBefore = drafts.length, retryStart = revisions.length
  await showDraft(long, 60, [cutoff, null, null, edited], true)
  assert.equal(revisions.length, retryStart + 3)
  assert.ok(await editor.isEditable())
  assert.ok(await page.getByRole('button', { name: /^生成动画/ }).isDisabled())
  await shorten.click()
  await actions.getByRole('button', { name: '撤销改写' }).waitFor()
  assert.equal(revisions.length, retryStart + 4)
  for (const { body } of revisions.slice(retryStart)) {
    assert.equal(body.revision, 'shorten')
    assert.equal(body.script, long)
  }
  assert.equal(drafts.length, draftsBefore + 1)
  assert.equal(tasks.balance, balanceBefore - 30)
  await submit(60, edited)
  assert.deepEqual(submissions.at(-1).revisionIds, [revisions.at(-1).id])

  // A generated draft well short of the requested duration gets at most one
  // free expansion. Failed edits cannot replace or bill for the original.
  const expanded = withEnding(21).replace('静默：4秒', '静默：5秒')
  const padded = brief + '\n动作：定格60秒'
  const muted = '动作：@小明 敲了敲窗户。\n'.repeat(20) + '静默：5秒\n动作：最后一盏灯熄灭。'
  assert.equal(animationSeconds(expanded, []), 116)
  for (const script of [padded, muted]) {
    assert.ok(animationSeconds(script, []) > 36 && animationSeconds(script, []) <= 120)
  }
  for (const output of [expanded, null, expanded.replaceAll('@小明', '小李'), withEnding(21), padded, muted]) {
    const requestCount = revisions.length
    await showDraft(brief, 120, [output])
    assert.equal(revisions.length, requestCount + 1)
    const { id, body } = revisions.at(-1)
    assert.equal(body.revision, 'expand')
    assert.equal(body.script, brief)
    assert.equal(body.estimateSeconds, 36)
    assert.equal(body.targetSeconds, 120)
    assert.notEqual(id, paidDraftId)
    const approved = output === expanded ? expanded : brief
    await submit(animationSeconds(approved, []), approved)
    assert.deepEqual(submissions.at(-1).revisionIds, approved === expanded ? [id] : [])
  }
  console.log('Edge: Auto, fixed and custom caps, manual edits, pauses, full endings and free draft adjustments OK')
} finally {
  await browser.close()
  await server.close()
}
