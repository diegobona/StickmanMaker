import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import catalog from '../renderer/story/cast.json' with { type: 'json' }
import { animationRequest, animationSeconds, animationTiming, estimateAnimationCost, revisionGoals, revisionCast } from '../src/stickman/animation.ts'
assert.equal(revisionGoals(200).shorten,180)
assert.equal(revisionGoals(10).shorten,undefined)
assert.equal(revisionGoals(25,45).expand,45)
assert.deepEqual(revisionGoals(50,181),{})
const before = {groups:[{name:'A',pick:'p'}],hits:[{start:2,end:3,group:0,look:'other'}]}
const moved = revisionCast('x\nA: hi',before,'long\nA: hi',{groups:[{name:'A'}],hits:[]})
assert.equal(moved.roles.hits[0].start,5)
assert.equal(moved.roles.hits[0].look,'other')
assert.equal(moved.roles.groups[0].pick,'p')
assert.ok(revisionCast('x\nA: hi',before,'A: hey',{groups:[],hits:[]}).checkLooks)
assert.equal(estimateAnimationCost(36).total.toFixed(2), '2.29')
assert.equal(estimateAnimationCost(36, true).total.toFixed(2), '4.06')
assert.equal(estimateAnimationCost(60).extra.toFixed(2), '2.95')
for (const [idea, seconds] of [
  ['讲讲小摊的故事，控制在 30 秒内', 30], ['做一条一分钟半的短片', 90],
  ['制作一条60秒的科普视频',60], ['A 45-second animation',45],
  ['路人等了 60 秒才上车',undefined], ['30秒后灯亮了',undefined],
  ['10秒倒计时，做成90秒短片',90],['片长 4 分钟',240],
]) assert.equal(animationRequest(idea),seconds,idea)
const estimate = s => animationSeconds(s, [])
const spoken = '旁白：'+'让我们一起去远方。'.repeat(9)
const baseline = estimate(spoken)
assert.ok(baseline>10)
assert.equal(estimate(spoken+'\n画面：风吹过窗帘。'), baseline)
assert.equal(estimate(spoken+'\n动作：同时推门。'), baseline)
assert.equal(estimate('画面：她推门。\n'+spoken), baseline)
assert.equal(estimate(spoken+'\n动作：风吹过窗帘。'), baseline+2)
assert.equal(estimate(spoken+'\n静默：3秒'), baseline+3)
assert.equal(estimate(spoken+'\n停顿：两秒'), baseline+2)
assert.equal(estimate(spoken.replace('让我们','让我们@小美')),baseline)
assert.ok(estimate(spoken+' Welcome to the station!')>baseline)
assert.equal(estimate(''),0)
assert.equal(estimate('嗨'),10)
assert.ok(estimate('旁白：'+'来'.repeat(900))>180)
assert.equal(animationTiming(83,60).overrun,23)
assert.equal(animationTiming(83,60).seconds,60)
for(const n of [0,9,181,30.5,NaN])assert.equal(animationTiming(30,n).seconds,0)
for(const n of [10,30,60,90,120,180])assert.equal(animationTiming(30,n).seconds,n)
assert.equal(animationTiming(190,120).seconds,0)
console.log('Timing: requests, speech, parallel and independent actions, pauses and limits OK')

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
  '/api/stickman/animation/jobs': { enabled: true, pipeline: 7, defaultEngine:'antigravity', antigravity:true, imageTools: true, jobs: [] },
}
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const payloads = [],
  errors = []
const resumes = []
const draftKeys = []
const drafts = []
const revisions = []
let rewriteOutput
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
      const body = req.postDataJSON()
      if (body.revision) {
        revisions.push({id,body})
        if (!rewriteOutput) return route.fulfill({status:422,json:{failedDraft:{
          id,model:body.model,started:Date.now()/1000,reason:'format',billing:'pending',
        }}})
        return route.fulfill({json:{draftId:id,script:rewriteOutput,background:'ignored',roles:[],uncertain:[]}})
      }
      draftKeys.push(id)
      drafts.push(req.postDataJSON())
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
  const selector=page.getByLabel('制作模型')
  await page.getByText(/已启用付费接口/).waitFor()
  assert.equal(await selector.inputValue(),'antigravity')
  await button('文案生成').click()
  const story = '旁白：风停了，街灯刚刚亮起。\n动作：@小明 敲了敲窗户。\n@小明：你听到声音了吗？'
  const length = page.locator('.an-length')
  const info = length.locator('.an-length-info')
  const timing = name => length.getByRole('button',{name,exact:true})
  const custom = length.getByRole('spinbutton')
  await page.locator('#animation-input').fill(story)
  assert.match(await info.innerText(),/预计成片 10 秒 · 预计 10 积分/)
  await timing('自定义').click()
  for(const s of ['','9','181','13.5']) {
    await custom.fill(s)
    assert.ok(await button('确认剧本与角色').isDisabled())
  }
  await custom.fill('46')
  assert.match(await info.innerText(),/46 秒 · 预计 46 积分/)
  await timing('自动').click()
  const check = page.locator('.an-quote input')
  for (const enabled of [true, false]) {
    const model = enabled ? 'gemini-helium' : 'claude-opus-5-5'
    await page.getByLabel('制作模型').selectOption(model)
    await page.locator('#animation-input').fill(story)
    await button('确认剧本与角色').click()
    if (enabled) {
      rewriteOutput = story + '\n静默：5秒'
      await button('AI 扩充至约 13 秒').click()
      await button('撤销改写').waitFor()
      assert.equal(revisions[0].body.script,story)
      assert.equal(revisions[0].body.revision,'expand')
      assert.equal(revisions[0].body.targetSeconds,13)
      assert.deepEqual(revisions[0].body.roles,['小明'])
      await button('生成视频 · '+estimate(rewriteOutput)+' 积分').waitFor()
      await button('撤销改写').click()
      await button('生成视频 · 10 积分').waitFor()
    }
    await page.getByText('本地测试 · 接口预算',{exact:true}).click()
    assert.equal(await check.isChecked(), false)
    assert.match(await page.locator('.an-quote').innerText(), /预留 ¥\d+\.\d\d/)
    const initial = await page.locator('.an-quote [aria-live]').innerText()
    assert.equal((await page.locator('.an-quote').innerText()).includes('按需分批制作'), model === 'gemini-helium')
    if (enabled) {
      const seconds = Number(initial.match(/成片 (\d+) 秒/)[1])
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
    await button(enabled ? '生成视频并自检 · 10 积分' : '生成视频 · 10 积分').click()
    await page.locator('#animation-input').waitFor()
    assert.equal(payloads.at(-1).inspect, enabled)
    assert.equal(payloads.at(-1).model, model)
    assert.equal(payloads.at(-1).imageTools, model === 'gemini-helium')
    assert.equal(payloads.at(-1).images[0].id, 'xiaoming')
    assert.equal(payloads.at(-1).script, story)
    assert.equal(payloads.at(-1).seconds,10)
    assert.deepEqual(payloads.at(-1).revisionIds,enabled ? [revisions[0].id] : [])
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
    elapsed:576, draftSeconds:87, extraSeconds:110,
    cost:{cny:1.3303514,pending:0,draft:0.1,base:1.2303514,extra:.2},resumeMode:'workshop'}]
  await button('AI 动画').click()
  await page.getByText('91 秒视频 · 累计用时 11 分 3 秒').waitFor()
  await page.getByText('编剧及改稿 1 分 27 秒 · 提交后制作 9 分 36 秒').waitFor()
  await page.getByText(/其中恢复新增 1 分 50 秒/).waitFor()
  await page.getByText(/继续使用已保存的文件.*剩余预算.*¥4\.55.*¥3\.2196/).waitFor()
  await button('恢复生成').click()
  await button('恢复生成').waitFor({state:'hidden'})
  assert.deepEqual(resumes.at(-1),{id:previous.id,attempt:1,workshop:true})
  await button('主题生成').click()
  await page.getByLabel('制作模型').selectOption('gemini-helium')
  const input = page.locator('#animation-input')
  await input.fill('倒计时 15 秒后开门，时长 90 秒')
  assert.equal(await timing('90 秒').getAttribute('aria-pressed'),'true')
  await timing('自动').click()
  assert.equal(await timing('自动').getAttribute('aria-pressed'),'true')
  await input.fill('离线编剧用例')
  const generate = button('生成剧本 · 1 次请求，另计费用')
  await generate.click()
  await page.getByText(/编剧结果暂未确认/).waitFor()
  assert.equal(draftKeys.length,1)
  assert.equal(drafts[0].targetSeconds,null)
  await generate.click()
  await page.getByText(/模型在推理时用完/).waitFor()
  await page.getByText(/耗时 12.3 秒 · 实际费用 ¥0.03815/).waitFor()
  assert.equal(await input.inputValue(),'离线编剧用例')
  assert.equal(draftKeys.length,2)
  assert.equal(draftKeys[0],draftKeys[1])
  await timing('60 秒').click()
  await button('重新生成剧本 · 1 次请求，另计费用').click()
  await page.getByRole('heading',{name:'剧本正文'}).waitFor()
  assert.equal(draftKeys.length,3)
  assert.notEqual(draftKeys[2],draftKeys[1])
  assert.equal(drafts[2].targetSeconds,60)
  assert.match(await info.innerText(),/目标 60 秒 · 预计 60 积分/)
  const editor = page.locator('#animation-story')
  async function edit(text) {
    await editor.click()
    await page.keyboard.press('Control+a')
    await page.keyboard.insertText(text)
  }
  await edit('旁白：'+'星'.repeat(900))
  await length.getByText(/超过 180 秒上限/).waitFor()
  assert.ok(await button('生成视频').isDisabled())
  await page.getByLabel('故事背景').fill('新背景')
  rewriteOutput = '旁白：日出。\n静默：58秒'
  await button('AI 精简至约 60 秒').click()
  await button('撤销改写').waitFor()
  assert.equal(revisions[1].body.revision,'shorten')
  assert.equal(revisions[1].body.targetSeconds,60)
  assert.equal(revisions[1].body.script,'旁白：'+'星'.repeat(900))
  assert.equal(revisions[1].body.background,'新背景')
  assert.equal(await page.getByLabel('故事背景').inputValue(),'新背景')
  await button('撤销改写').click()
  await length.getByText(/超过 180 秒上限/).waitFor()
  const longer = '旁白：'+'晴天适合出发。'.repeat(55)
  const natural = estimate(longer)
  await edit(longer)
  await timing('改用 '+natural+' 秒').waitFor()
  assert.match(await info.innerText(),/60 积分/)
  await timing('改用 '+natural+' 秒').click()
  assert.ok(await button('生成视频 · '+natural+' 积分').isEnabled())
  await timing('自动').click()
  await edit(spoken)
  await button('生成视频 · '+baseline+' 积分').waitFor()
  await timing('自定义').click()
  await custom.fill('46')
  rewriteOutput = undefined
  await button('AI 扩充至约 46 秒').click()
  await page.getByText('已保留当前剧本，未自动重试。').waitFor()
  assert.equal(revisions.length,3)
  assert.equal(revisions[2].body.script,spoken)
  rewriteOutput = '旁白：过短。'
  await button('AI 扩充至约 46 秒').click()
  await page.getByText(/改写结果未更接近目标时长/).waitFor()
  assert.equal(revisions.length,4)
  await button('生成视频 · 46 积分').click()
  await input.waitFor()
  assert.equal(payloads.at(-1).seconds,46)
  assert.equal(payloads.at(-1).script,spoken)
  assert.equal(payloads.at(-1).draftId,draftKeys[2])
  assert.deepEqual(payloads.at(-1).revisionIds,[revisions[1].id,revisions[3].id])
  console.log('Edge: revision targets, automatic and fixed, rollback, failure, attribution OK')
  assert.equal(drafts.length,3)
  assert.equal(await timing('自动').getAttribute('aria-pressed'),'true')
  console.log('Edge: auto detection, custom duration, real-time estimates, overrun and credit preview OK')
  console.log('Edge: lost reply reuses key, confirmed failure + bill, explicit retry OK')
  assert.ok(payloads.every(body=>body.engine==='classic'))
  await selector.selectOption('antigravity')
  await button('角色库').click()
  reads['/api/stickman/animation/jobs'].antigravity=false
  await button('AI 动画').click()
  await page.getByText(/Antigravity SDK 暂不可用/).waitFor()
  assert.equal(await selector.inputValue(),'antigravity')
  assert.equal(await selector.locator('option[value="antigravity"]').evaluate(option=>option.disabled),true)
  await button('主题生成').click()
  await page.locator('#animation-input').fill('离线检查')
  assert.equal(await page.getByRole('button',{name:/^生成剧本/}).isDisabled(),true)
  await button('角色库').click()
  reads['/api/stickman/animation/jobs'].antigravity=true
  reads['/api/stickman/animation/jobs'].jobs=[{id:crypto.randomUUID(),title:'已保存的试用任务',
    model:'gemini-helium',engine:'antigravity',pipeline:7,stage:'正在制作'}]
  await button('AI 动画').click()
  await page.getByText(/Antigravity SDK · 制作模型/).waitFor()
  await button('文案生成').click()
  await page.locator('#animation-input').fill(story)
  await timing('60 秒').click()
  await button('确认剧本与角色').click()
  await page.getByText('成片后额外自检',{exact:true}).waitFor()
  await page.getByText(/自动重试该请求一次/).waitFor()
  assert.equal(await check.isChecked(),false)
  await page.setViewportSize({width:390,height:880})
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  await button('生成视频 · 60 积分').click()
  await input.waitFor()
  assert.equal(payloads.at(-1).model,'gemini-helium')
  assert.equal(payloads.at(-1).engine,'antigravity')
  assert.equal(payloads.at(-1).seconds,60)
  assert.equal(payloads.at(-1).script,story)
  assert.equal(payloads.at(-1).images[0].id,'xiaoming')
  console.log('Edge: SDK default, explicit legacy, unavailable engine, mobile and confirmed script OK')
  await button('角色库').click()
  reads['/api/stickman/animation/jobs'].jobs = [{...previous, pipeline:7, duration:60, resumeMode:'sdk',
    draftIds:[crypto.randomUUID(),crypto.randomUUID()],requestCount:8,imageCount:3,elapsed:228,sdkRetries:1,
    engine:'antigravity',model:'gemini-helium',draftSeconds:20,cost:{cny:1.12,pending:0,base:.96,draft:.10,images:.06}}]
  await button('AI 动画').click()
  await page.getByText(/续接原会话和文件.*1\.8800/).waitFor()
  await page.getByText('耗时与费用明细',{exact:true}).click()
  await page.getByText('大模型共 10 次（编剧及改稿 2 次，制作 8 次）· 生图另计 3 次',{exact:true}).waitFor()
  await page.getByText(/其中空响应自动重试 1 次/).waitFor()
  await button('恢复生成').click()
  await button('恢复生成').waitFor({state:'hidden'})
  assert.deepEqual(resumes.at(-1),{id:previous.id,attempt:1,engine:'antigravity'})
  await button('角色库').click()
  reads['/api/stickman/animation/jobs'].jobs = [{
    ...previous, pipeline:7,engine:'antigravity',movie:true,finished:undefined,
    duration:60,elapsed:126,cost:{cny:.49,pending:1,base:.45,draft:.04,images:0},
    refining:true, recoverable:false, playableSeconds:121, stage:'检查中',
  }]
  await button('AI 动画').click()
  await page.getByText(/已通过音视频校验，可以先下载/).waitFor()
  await button('查看原片').waitFor()
  assert.equal(await button('恢复生成').count(),0)
  await page.getByText('耗时与费用明细',{exact:true}).click()
  await page.getByText(/提交后首次可下载 2 分 1 秒/).waitFor()
  await button('角色库').click()
  reads['/api/stickman/animation/jobs'].enabled=false
  reads['/api/stickman/animation/jobs'].jobs = [{...previous, pipeline:7, engine:'antigravity', inspect:true, resumeMode:'offline'}]
  await button('AI 动画').click()
  await button('本地恢复（免费）').click()
  await button('本地恢复（免费）').waitFor({state:'hidden'})
  assert.deepEqual(resumes.at(-1),{id:previous.id,attempt:1,offlineOnly:true})
  assert.deepEqual(errors, [])
  assert.equal(payloads.length, 4)
  console.log('Edge: five tabs, mobile, quote, opt-in + reset, scoped film payloads OK')
} finally {
  await browser.close()
  if(server)await server.close()
}
