import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import catalog from '../renderer/story/cast.json' with { type: 'json' }
import { estimateAnimationCost } from '../src/stickman/animation.ts'
assert.equal(estimateAnimationCost(36).total.toFixed(2), '2.29')
assert.equal(estimateAnimationCost(36, true).total.toFixed(2), '4.06')
assert.equal(estimateAnimationCost(60).extra.toFixed(2), '2.95')

const isolated = process.argv.includes('--offline')
const server = isolated && await (await import('vite')).createServer({
  configFile:false, envDir:false, appType:'custom',
  server:{host:'127.0.0.1',port:0,hmr:false,open:false},
  plugins:[{name:'isolated-creator',configureServer(s) {
    s.middlewares.use((req,res,next)=>{
      if(req.url!=='/')return next()
      res.setHeader('content-type','text/html; charset=utf-8')
      res.end('<meta name="viewport" content="width=device-width"><div id="root"></div><script type="module" src="/@id/preview-creator"></script>')
    })
  },resolveId(id){if(id==='preview-creator')return id},
  load(id){if(id==='preview-creator')return `import {createRoot} from 'react-dom/client'
    import {createElement} from 'react'
    import {Creator} from '/src/stickman/Creator.tsx'
    createRoot(document.getElementById('root')).render(createElement(Creator))`}}],
})
if(server)await server.listen()
const origin = server ? new URL(server.resolvedUrls.local[0]).origin : 'http://127.0.0.1:5251'
const reads = {
  '/api/commerce/entitlements': { units: 900 },
  '/api/commerce/status': { status: 'local' },
  '/api/commerce/account': { accountId: 'lab', scopeVersion: '1' },
  '/api/stickman/balance': { voice: 'af_heart', seconds: 900, fast: true, localPlanner: false },
  '/api/stickman/projects': [],
  '/api/stickman/characters': { version: 1, spec: catalog.defaults },
  '/api/stickman/library': { profiles: [], ai: false },
  '/api/stickman/animation/jobs': { enabled: true, pipeline: 6, imageTools: true, jobs: [] },
}
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const payloads = [],
  errors = []
const resumes = []
const draftKeys = []
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 910 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(10000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', (route) => {
    const req = route.request()
    const u = new URL(req.url())
    if (u.origin !== origin) return route.abort()
    if (!u.pathname.startsWith('/api/')) return route.continue()
    if (reads[u.pathname]) return route.fulfill({ json: reads[u.pathname] })
    if (u.pathname === '/api/stickman/animation/draft') {
      const id = req.headers()['idempotency-key']
      draftKeys.push(id)
      if (draftKeys.length === 1) return route.abort()
      if (draftKeys.length === 2) {
        const failedDraft = {id, model:'gemini-helium', started:Date.now()/1000,
          seconds:12.34, limit:32768, reason:'reasoning', billing:'pending'}
        reads['/api/stickman/animation/jobs'].failedDrafts = [{...failedDraft,billing:'settled',cny:.03815}]
        return route.fulfill({status:422, json:{failedDraft}})
      }
      return route.fulfill({json:{draftId:id,script:'旁白：一阵风吹过。',background:'山顶',roles:[],uncertain:[]}})
    }
    if (u.pathname === '/api/stickman/animation/resume') {
      resumes.push(req.postDataJSON())
      reads['/api/stickman/animation/jobs'].jobs = []
      return route.fulfill({ json: { id: resumes.at(-1).id } })
    }
    if (u.pathname === '/api/stickman/animation/film') {
      payloads.push(req.postDataJSON())
      return route.fulfill({ json: { id: crypto.randomUUID() } })
    }
    errors.push(u.pathname)
    return route.abort()
  })
  await page.goto(origin, { waitUntil: 'domcontentloaded' })
  const button = (name) => page.getByRole('button', { name, exact: true })
  await button('分步创作').waitFor()
  assert.equal(await button('分步创作').getAttribute('aria-pressed'), 'true')
  for (const name of ['自由创作', '角色库', '我的作品', '分步创作', 'AI 动画']) await button(name).click()
  await button('文案生成').click()
  const story = '旁白：风停了，街灯刚刚亮起。\n动作：@小明 敲了敲窗户。\n@小明：你听到声音了吗？'
  const check = page.locator('.an-quote input')
  for (const enabled of [true, false]) {
    const model = enabled ? 'gemini-helium' : 'claude-opus-5-5'
    await page.getByLabel('制作模型').selectOption(model)
    await page.locator('#animation-input').fill(story)
    await button('确认剧本与角色').click()
    assert.equal(await check.isChecked(), false)
    assert.match(await page.locator('.an-quote').innerText(), /预留 ¥\d+\.\d\d/)
    const initial = await page.locator('.an-quote [aria-live]').innerText()
    assert.equal((await page.locator('.an-quote').innerText()).includes('按需分批制作'), model === 'gemini-helium')
    if (enabled) {
      const seconds = Number(initial.match(/约 (\d+) 秒/)[1])
      assert.ok(initial.includes('目标 ¥' + (seconds * .03).toFixed(2) + '，上限 ¥' + (seconds * .05).toFixed(2)))
      await check.check()
      assert.notEqual(await page.locator('.an-quote [aria-live]').innerText(), initial)
      await button('角色库').click()
      await button('AI 动画').click()
      assert.equal(await check.isChecked(), true)
      await page.setViewportSize({ width: 390, height: 880 })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      await page.setViewportSize({ width: 1280, height: 910 })
    }
    await button(enabled ? '生成视频并自检' : '生成视频').click()
    await page.locator('#animation-input').waitFor()
    assert.equal(payloads.at(-1).inspect, enabled)
    assert.equal(payloads.at(-1).model, model)
    assert.equal(payloads.at(-1).imageTools, model === 'gemini-helium')
    assert.equal(payloads.at(-1).images[0].id, 'xiaoming')
    assert.equal(payloads.at(-1).script, story)
  }
  const previous = {id: crypto.randomUUID(), title:'离线中断', attempt: 1,
    remaining:'场景', stage:'场景响应中断', recoverable:true}
  await button('角色库').click()
  reads['/api/stickman/animation/jobs'].jobs = [previous]
  await button('AI 动画').click()
  await button('恢复生成').click()
  await button('恢复生成').waitFor({state:'hidden'})
  assert.deepEqual(resumes,[{id:previous.id,attempt:1}])
  await button('角色库').click()
  reads['/api/stickman/animation/jobs'].jobs = [{...previous, pipeline:5, duration:91,
    cost:{cny:1.3303514,pending:0},resumeMode:'workshop'}]
  await button('AI 动画').click()
  await page.getByText(/继续使用已保存的文件.*剩余预算.*¥4\.55.*¥3\.2196/).waitFor()
  await button('恢复生成').click()
  await button('恢复生成').waitFor({state:'hidden'})
  assert.deepEqual(resumes.at(-1),{id:previous.id,attempt:1,workshop:true})
  await button('主题生成').click()
  await page.getByLabel('制作模型').selectOption('gemini-helium')
  const input = page.locator('#animation-input')
  await input.fill('离线编剧用例')
  const generate = button('生成剧本 · 1 次请求，另计费用')
  await generate.click()
  await page.getByText(/编剧结果暂未确认/).waitFor()
  assert.equal(draftKeys.length,1)
  await generate.click()
  await page.getByText(/模型在推理时用完/).waitFor()
  await page.getByText(/耗时 12.3 秒 · 实际费用 ¥0.03815/).waitFor()
  assert.equal(await input.inputValue(),'离线编剧用例')
  assert.equal(draftKeys.length,2)
  assert.equal(draftKeys[0],draftKeys[1])
  await button('重新生成剧本 · 1 次请求，另计费用').click()
  await page.getByRole('heading',{name:'剧本正文'}).waitFor()
  assert.equal(draftKeys.length,3)
  assert.notEqual(draftKeys[2],draftKeys[1])
  await button('返回').click()
  console.log('Edge: lost reply reuses key, confirmed failure + bill, explicit retry OK')
  await button('角色库').click()
  reads['/api/stickman/animation/jobs'].enabled=false
  reads['/api/stickman/animation/jobs'].jobs = [{...previous, pipeline:6, inspect:true, resumeMode:'offline'}]
  await button('AI 动画').click()
  await button('本地恢复（免费）').click()
  await button('本地恢复（免费）').waitFor({state:'hidden'})
  assert.deepEqual(resumes.at(-1),{id:previous.id,attempt:1,offlineOnly:true})
  assert.deepEqual(errors, [])
  assert.equal(payloads.length, 2)
  console.log('Edge: five tabs, mobile, quote, opt-in + reset, scoped film payloads OK')
} finally {
  await browser.close()
  if(server)await server.close()
}
