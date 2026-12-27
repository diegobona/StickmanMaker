import { castNames } from '../src/stickman/castNames.ts'
import { examples, drawExamples } from '../src/stickman/examples.ts'
import { films } from '../src/stickman/films.ts'
import manifest from '../public/characters/v1/manifest.json' with { type: 'json' }
import assert from 'node:assert/strict'
import { affordableSeconds, animationCast } from '../src/stickman/animation.ts'
import { editRoles, readAnimationRoles, readStoryRoles } from '../src/stickman/storyRoles.ts'
for (const [balance, expected] of [[300,30],[270,27],[479,47],[99,0],[100,10],[2000,180]])
  assert.equal(affordableSeconds(balance),expected)
import { chromium } from '@playwright/test'
import catalog from '../renderer/story/cast.json' with { type: 'json' }
import { animationRequest, animationSeconds, animationTiming, estimateAnimationCost, revisionCast, scriptDuration } from '../src/stickman/animation.ts'
// Recover unambiguous names in stage directions only. Preserve the source
// text, explicit assignments and the existing portrait on subsequent edits.
{
  const text = [
    'Bob: Hi.', 'Visual: Bob’s cat sits near Bob.',
    'Action: Bobby, McBob, Bob2, O’Bob, @Bob and Bob-Joe walk by.',
    'Narration: Bob went home.', 'Amy: Where is Bob?', '【画面】小明拿起小明的书。',
  ].join('\n')
  const roles = readAnimationRoles(text,[
    {name:'Bob, a student',mentions:[[1,'Bob']]}, {name:'Amy',mentions:[[5,'Amy']]},
    {name:'小明',mentions:[[6,'小明']]}, {name:'Bob',mentions:[]},
  ],[])
  assert.deepEqual(roles.hits.map(h=>[text.slice(h.start,h.end),h.group]),
    [['Bob',0],['Bob',0],['Bob',0],['Amy',1],['小明',2],['小明',2]])
  roles.groups[0].pick='classic'
  Object.assign(roles.hits[2],{group:1,added:true})
  const next=text+'\nAction: Bob'
  const edited=editRoles(roles,text,next,[],true)
  assert.equal(edited.hits[2].group,1)
  assert.equal(animationCast(next,edited)[0].mentions.at(-1).portrait,'classic')
  assert.equal(edited.hits.at(-1).start,next.lastIndexOf('Bob'))
  const longer=editRoles(edited,next,next+'by',[],true)
  assert.equal(longer.hits.length,roles.hits.length)
  assert.equal(editRoles(longer,next+'by',next,[],true).hits.at(-1).start,next.lastIndexOf('Bob'))
  assert.equal(editRoles(roles,text,next,[]).hits.length,roles.hits.length)
}
{
  const text='Sam: Hi.\nSam: Hello.\nVisual: Sam smiles.'
  const roles=readAnimationRoles(text,[{name:'Sam',mentions:[[1,'Sam']]},{name:'Sam',mentions:[[2,'Sam']]}],[])
  assert.deepEqual(roles.hits.map(h=>h.group),[0,1])
  assert.deepEqual(castNames(text,roles,'Character').map(c=>[c.name,c.mention]),[['Sam 1','Sam'],['Sam 2','Sam']])
  assert.equal(editRoles(roles,text,text+'\nAction: Sam waves.',[],true).hits.length,2)
}
// Only a clear continuation of a single actor's movement can supply a missing pronoun.
for (const [script, name, pronoun] of [
  ["Action: Alex's shoulders hunch as he looks around frantically.", "Alex's", 'he'],
  ['Visual: Alex stumbles as he backs away.', 'Alex', 'he'],
  ['动作：小美的双手颤抖，她低下了头。', '小美', '她'],
]) {
  const roles = readAnimationRoles(script, [{name,mentions:[[1,name]]}], [[1,pronoun]])
  const cast = animationCast(script,roles)
  assert.equal(cast.length,1)
  assert.deepEqual(cast[0].mentions.map(m=>m.word),[name,pronoun])
  assert.equal(cast[0].mentions[1].column,script.indexOf(pronoun)+1)
}
for (const [script, name, pronoun] of [
  ['Action: Alex waits. He waves.', 'Alex', 'He'],
  ['Visual: Alice sees her.', 'Alice', 'her'],
  ['Visual: Alex joins Sam as he walks in.', 'Alex', 'he'],
  ['Visual: Alex watches as he walks in.', 'Alex', 'he'],
  ["Action: Alex's friend laughs as he turns.", 'Alex', 'he'],
  ['动作：小明看见小李，他笑了。', '小明', '他'],
  ['动作：小明跑开，他们跟了上去。', '小明', '他们'],
]) {
  const roles = readAnimationRoles(script,[{name,mentions:[[1,name]]}],[[1,pronoun]])
  assert.deepEqual(roles.hits.map(h=>script.slice(h.start,h.end)),[name])
}
{
  const script = "Action: Alex's shoulders hunch as he turns.\nBob: Wait."
  const actors = [{name:'Alex',mentions:[[1,'Alex']]},{name:'Bob',mentions:[[2,'Bob']]}]
  const unresolved = readAnimationRoles(script,actors,[[1,'he']])
  assert.deepEqual(unresolved.hits.map(h=>script.slice(h.start,h.end)),['Alex','Bob'])
  actors[0].mentions.push([1,'he'])
  const confirmed = readAnimationRoles(script,actors,[[1,'he']])
  assert.deepEqual(confirmed.hits.map(h=>h.group),[0,0,1])
}
// Removing an earlier @ must also drop its reference from the film request
// without shifting another character's portrait or deleting untagged cast.
{
  const script = 'Action: @classic walks past @xiaoyu.'
  const roles = readStoryRoles(script, [{name:'Silent extra', mentions:[]}], [], [])
  roles.groups[0].pick = 'teacher'
  const edited = editRoles(roles,script,script+'!',[])
  assert.equal(edited.groups.length,3)
  const next = script.replace('@classic ','')+'!'
  const clean = editRoles(edited,script+'!',next,[])
  assert.deepEqual(clean.groups.map(g=>g.name),['小雨','Silent extra'])
  assert.equal(castNames(next,clean,'Character')[0].name,'xiaoyu')
  const cast = animationCast(next,clean)
  assert.deepEqual(cast.map(g=>g.portrait),['xiaoyu'])
  assert.equal(cast[0].mentions[0].word,'@xiaoyu')
}
// Cast labels are derived for display only, without editing the production payload.
for (const [description, name, pronoun] of [
  ['Overconfident gym newbie','Newbie','his'], ['Strong elderly grandma','Grandma','she'],
  ['戴军帽的指挥官','指挥官','他'], ['迷子の少女ユキ','ユキ','彼女'],
  ['La médecin Élodie','Élodie','elle'], ['المعلّمة ليلى','ليلى','هي'],
  ['Опытная врач Анна','Анна','она'], ['वैज्ञानिक मीरा','मीरा','वह'],
]) {
  const script = '动作：'+pronoun+' '+name
  const map = readStoryRoles(script,[{name:description,mentions:[[1,pronoun],[1,name]]}],[])
  const before = animationCast(script,map)
  assert.deepEqual(castNames(script,map,'Character'),[{name}])
  assert.deepEqual(animationCast(script,map),before)
  assert.equal(before[0].name,description)
}
{
  const text = 'Sam: Hi.\nSam: Hello.\n动作：his'
  const map = readStoryRoles(text,[
    {name:'Pilot',mentions:[[1,'Sam']]},{name:'Mechanic',mentions:[[2,'Sam']]},
    {name:'Visitor',mentions:[[3,'his']]}
  ],[])
  assert.deepEqual(castNames(text,map,'Character'),[
    {name:'Sam',detail:'Pilot'},{name:'Sam',detail:'Mechanic'},{name:'Visitor'}
  ])
}
// The requested duration is a ceiling. Do not pad shorter drafts or bill for silence.
for (const [estimate,target,expected] of [
  [36,undefined,36], [36,120,36], [36,180,36], [89,90,89], [68,60,60], [181,180,0],
]) assert.equal(animationTiming(estimate,target).seconds,expected)
assert.equal(animationTiming(27,30,true).seconds,27)
for (const [seconds,target,trial,shortenTo] of [
  [10], [180], [181,undefined,false,180], [181,180,false,180],
  [89,90], [25,45], [68,60], [72,60], [73,60,false,60],
  [150,60,false,60], [86,47,false,47], [68,181],
  [40,30,true], [41,30,true,30],
]) {
  assert.equal(animationTiming(seconds,target,trial).shortenTo,shortenTo,
    'draft '+seconds+', target '+target+', trial '+!!trial)
}
for (const text of ['Silence: 30 sec\nNarration: End.', '静默：20秒\n停顿：10秒\n旁白：结束。']) {
  const {estimate,pauseSeconds}=scriptDuration(text,[])
  assert.equal(pauseSeconds,30)
  assert.equal(animationTiming(estimate,30).shortenTo,undefined)
  assert.equal(animationTiming(estimate,30,false,pauseSeconds).shortenTo,30)
  assert.equal(animationTiming(estimate,30,true,pauseSeconds).shortenTo,30)
}
const before = {groups:[{name:'A',pick:'p'}],hits:[{start:2,end:3,group:0,look:'other'}]}
const moved = revisionCast('x\nA: hi',before,'long\nA: hi',{groups:[{name:'A'}],hits:[]})
assert.equal(moved.roles.hits[0].start,5)
assert.equal(moved.roles.hits[0].look,'other')
assert.equal(moved.roles.groups[0].pick,'p')
assert.ok(revisionCast('x\nA: hi',before,'A: hey',{groups:[],hits:[]}).checkLooks)
// A rewrite can return stale or empty groups alongside valid references.
// A saved look is not evidence that an actor still appears.
{
  const short = '画面：Alice pays Bob.\nBob: Thanks!\n动作：She waves.'
  const long = short + '\nTeller: Hello.\n画面：Miners arrive.'
  const old = readStoryRoles(long,[
    {name:'Teller',mentions:[[4,'Teller']]},
    {name:'Alice',mentions:[[1,'Alice'],[3,'She']]},
    {name:'Bob the barista',mentions:[[1,'Bob'],[2,'Bob']]},
    {name:'Miners',mentions:[[5,'Miners']]},
  ],[])
  old.groups[0].pick='teacher'
  old.groups[1].pick='xiaomei'
  old.hits.find(h=>long.slice(h.start,h.end)==='She').look='xiaoyu'
  const saved=structuredClone(old)
  const fresh=readStoryRoles(short,[
    {name:'Teller',mentions:[]},
    {name:'Alice',mentions:[[1,'Alice'],[3,'She']]},
    {name:'Miners',mentions:[[5,'Miners']]},
    {name:'Bob the barista',mentions:[[1,'Bob']]},
    {name:'Bob',mentions:[]},
  ],[])
  const {roles}=revisionCast(long,old,short,fresh)
  assert.deepEqual(castNames(short,roles,'Character'),[{name:'Alice'},{name:'Bob'}])
  assert.deepEqual(roles.hits.map(h=>h.group),[0,1,1,0])
  const cast=animationCast(short,roles)
  assert.deepEqual(cast.map(g=>g.name),['Alice','Bob the barista'])
  assert.deepEqual(cast[0].mentions.map(m=>m.portrait),['xiaomei','xiaoyu'])
  assert.deepEqual(old,saved)
  assert.deepEqual(revisionCast(long,old,'旁白：The end.',{groups:[],hits:[]}).roles.groups,[])
  assert.deepEqual(animationCast('旁白：The end.',{groups:old.groups,hits:[]}),[])
}
{
  // Only a visual reference, no dialogue. Keep uncertain tags unassigned.
  const text='Visual: Alice sees her.\nBob: I remember the Teller.\nSilence: 1 sec'
  const fresh=readStoryRoles(text,[
    {name:'Teller',mentions:[[2,'Teller']]},
    {name:'Alice',mentions:[[1,'Alice']]},
  ],[[1,'her']])
  const {roles}=revisionCast('',{groups:[],hits:[]},text,fresh)
  assert.deepEqual(roles.groups.map(g=>g.name),['Alice','Bob'])
  assert.deepEqual(roles.hits.map(h=>h.group),[0,-1,1])
}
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
for (const line of ['كان يا ما كان في قديم الزمان', 'Привет, как твои дела?', 'あしたもいっしょにあそぼう']) {
  assert.ok(estimate('旁白：' + line.repeat(12)) > 10)
}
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
for(const n of [10,30,60,90,120,180])assert.equal(animationTiming(30,n).seconds,Math.min(30,n))
assert.equal(animationTiming(190,120).seconds,0)
console.log('Timing: requests, speech, parallel and independent actions, pauses and limits OK')

const isolated = process.argv.includes('--offline')
const server = isolated && await (await import('vite')).createServer({
  configFile:false, envDir:false, appType:'custom',
  server:{host:'127.0.0.1',port:0,hmr:false,open:false},
  plugins:[{name:'isolated-creator',configureServer(s) {
    s.middlewares.use((req,res,next)=>{
      if(req.url?.split('?')[0]!=='/')return next()
      res.setHeader('content-type','text/html; charset=utf-8')
      res.end('<meta name="viewport" content="width=device-width"><div id="root"></div><script type="module" src="/@id/preview-creator"></script>')
    })
  },resolveId(id){if(id==='preview-creator')return id},
  load(id){if(id==='preview-creator')return `import {createRoot} from 'react-dom/client'
    import {createElement} from 'react'
    import {Creator} from '/src/stickman/Creator.tsx'
    import {StudioLanguage} from '/src/stickman/studioLocale.tsx'
    createRoot(document.getElementById('root')).render(createElement(StudioLanguage,{initial:'zh'},createElement(Creator)))`}}],
})
if(server)await server.listen()
const origin = server ? new URL(server.resolvedUrls.local[0]).origin : 'http://127.0.0.1:5251'
const reads = {
  '/api/commerce/entitlements': { units: 900 },
  '/api/commerce/billing': { orders: [], products: [{ sku:'stickman-6600',kind:'pack',currency:'USD',amount:990,units:6600,available:false }] },
  '/api/commerce/status': { status: 'local' },
  '/api/commerce/account': { accountId: 'lab', scopeVersion: 1, role: 'owner', session: 'offline-session' },
  '/api/stickman/balance': { voice: 'af_heart', seconds: 900, fast: true, localPlanner: false },
  '/api/stickman/projects': [],
  '/api/stickman/characters': { version: 1, spec: catalog.defaults },
  '/api/stickman/library': { profiles: [], ai: false },
  '/api/stickman/animation/jobs': { enabled: true, draftPrice: 30, balance: 10000, jobs: [] },
}
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const payloads = [],
  errors = []
const resumes = []
const draftKeys = []
const drafts = []
const revisions = []
let rewriteOutput, draftOutput, draftCast
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 910 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(10000)
  page.on('pageerror', (e) => errors.push(e.message))
  const job={id:crypto.randomUUID(),stage:'正在制作动画',duration:10,title:'本次动画',points:100,elapsed:20}
  const older={...job,id:crypto.randomUUID(),title:'历史动画',previous:true,elapsed:150,finished:true,movie:true,stage:'已完成',reusable:true}
  const tasks=reads['/api/stickman/animation/jobs']
  tasks.jobs=[older]
  // One second of solid blue VP8, independent of local project videos.
  const clip = Buffer.from('GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwH/////////EU2bdKtNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHLTbuMU6uEElTDZ1OsggER7AEAAAAAAABoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmpSrXsYMPQkBNgIxMYXZmNjEuMS4xMDBXQYxMYXZmNjEuMS4xMDAWVK5rwa4BAAAAAAAAONeBAXPFiLsv2wkDbECknIEAIrWcg3VuZIiBAIaFVl9WUDiDgQEj44OEE95DVeCJsIFAuoFAmoECElTDZ9Zzc59jwIBnyJlFo4dFTkNPREVSRIeMTGF2ZjYxLjEuMTAwc3OxY8CLY8WIuy/bCQNsQKRnyKBFo4dFTkNPREVSRIeTTGF2YzYxLjMuMTAwIGxpYnZweB9DtnX454EAo8OBAACAkAMAnQEqQABAAABHCIWFiIWEiAICAnWqA/gCBuhBXDHSEwBVWAD+/00S//xYV/FhX8WFf/FhX/z8zu3F/OYAo5aBAU0A0QEABRCsABgAGFgv9AAIjoAAo5aBApsA0QEABRCsABgAGFgv9AAIjoAA', 'base64')
  await page.route('**/*', (route) => {
    const req = route.request()
    const u = new URL(req.url())
    if (u.origin !== origin) return route.abort()
    if (!u.pathname.startsWith('/api/')) return route.continue()
    if (u.pathname.endsWith('/original')) return route.fulfill({contentType:'video/webm',body:clip})
    if (u.pathname.endsWith('/cover')) return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="120" height="90"/>'})
    if (u.pathname.endsWith('/story')) return route.fulfill({json:payloads[0]})
    if (reads[u.pathname]) return route.fulfill({ json: reads[u.pathname] })
    if (u.pathname === '/api/stickman/animation/draft') {
      const id = req.headers()['idempotency-key']
      const body = req.postDataJSON()
      assert.equal(req.headers()['x-trial-draft'],tasks.trial && !body.revision ? '1' : undefined)
      if (body.revision) {
        revisions.push({id,body})
        const output=Array.isArray(rewriteOutput) ? rewriteOutput.shift() : rewriteOutput
        if (!output) return route.fulfill({status:422,json:{failedDraft:{
          id,model:body.model,started:Date.now()/1000,reason:'format',billing:'pending',
        }}})
        const draft = typeof output === 'string' ? {script:output,roles:[]} : output
        return route.fulfill({json:{draftId:id,background:'ignored',uncertain:[],...draft}})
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
      const price = tasks.trial && tasks.freeRegenerationsRemaining !== undefined ? 0 : tasks.draftPrice
      if (tasks.trial) {
        assert.notEqual(tasks.freeRegenerationsRemaining,0)
        tasks.freeRegenerationsRemaining = price ? 2 : tasks.freeRegenerationsRemaining - 1
      }
      tasks.balance -= price
      tasks.latestDraftId=id
      const draft = {draftId:id,draftPoints:price,targetSeconds:body.targetSeconds ?? undefined,
        script:draftOutput ?? story,background:'山顶',...(draftCast ?? {roles:['小明'],uncertain:[]})}
      reads['/api/stickman/animation/'+id+'/draft']=draft
      return route.fulfill({json:{...draft,freeRegenerationsRemaining:tasks.freeRegenerationsRemaining}})
    }
    if (u.pathname === '/api/stickman/animation/resume') {
      resumes.push(req.postDataJSON())
      tasks.jobs=[job,older]
      return route.fulfill({ json: { id: resumes.at(-1).id } })
    }
    if (u.pathname === '/api/stickman/animation/film') {
      payloads.push(req.postDataJSON())
      delete tasks.latestDraftId
      job.points=job.duration*10
      tasks.balance-=job.points
      tasks.jobs=[older,job]
      return route.fulfill({ json: { id: job.id } })
    }
    errors.push(u.pathname)
    return route.abort()
  })
  if (isolated) {
    // Hold the SDK response until the dialog is open. The challenge must
    // already be in flight, and quick reopens must reuse the ready frame.
    let releaseSdk, starts=0
    const sdkGate=new Promise(resolve=>{releaseSdk=resolve})
    const client='https://accounts.google.com/gsi/client*'
    const startRoute='**/api/commerce/google/one-tap/start'
    const sdkRequest=page.waitForRequest(client)
    await page.route(client, async route=>{
      await sdkGate
      await route.fulfill({contentType:'application/javascript',body:`
        window.google={accounts:{id:{
          initialize(options){window.fakeGoogle=options},
          renderButton(host,options){
            const frame=document.createElement('iframe')
            frame.title=options.locale
            frame.srcdoc='<button>Google</button>'
            host.append(frame)
          },cancel(){},prompt(){throw Error('unexpected prompt')}
        }}}`})
    })
    await page.route(startRoute,route=>route.fulfill({json:{nonce:'test-'+(++starts)}}))
    await page.route('**/api/commerce/status',route=>route.fulfill({json:{status:'ready',googleOneTapClientId:'offline'}}),{times:1})
    await page.route('**/api/commerce/account',route=>route.fulfill({status:401,json:{}}),{times:1})
    await page.goto(origin,{waitUntil:'domcontentloaded'})
    await sdkRequest
    assert.equal(starts,0)
    const signIn=page.locator('.sm-sign-in')
    const challenge=page.waitForRequest(startRoute)
    await signIn.click()
    await challenge
    await page.locator('.sm-google-loading').waitFor()
    releaseSdk()
    const frame=page.locator('.sm-auth iframe')
    await frame.waitFor()
    assert.equal(await frame.getAttribute('title'),'zh-CN')
    await page.keyboard.press('Escape')
    await page.locator('.sm-auth[open]').waitFor({state:'hidden'})
    await page.evaluate(()=>window.fakeGoogle.callback({credential:'ignored-while-closed'}))
    await signIn.click()
    await frame.waitFor()
    assert.equal(starts,1)
    assert.equal(await page.locator('.sm-google-loading').count(),0)
    await page.keyboard.press('Escape')
    await page.unroute(client)
    await page.unroute(startRoute)
    let resume
    const waiting = new Promise(resolve => { resume = resolve })
    await page.route('**/api/commerce/status', async route => {
      await waiting
      await route.fallback()
    }, {times:1})
    await page.route('**/api/commerce/account', route => route.fulfill({status:401,json:{}}), {times:1})
    await page.route('**/api/commerce/local-sign-in', route => route.fulfill({json:{}}), {times:1})
    await page.goto(origin, {waitUntil:'domcontentloaded'})
    const initialLogo=page.locator('.sm-top a[href="#home"]:has(.sm-brand)')
    const logoSurface=await initialLogo.evaluate(el=>{
      const style=getComputedStyle(el)
      return {background:style.backgroundColor,padding:style.padding,borderRadius:style.borderRadius}
    })
    assert.deepEqual(logoSurface,{background:'rgba(0, 0, 0, 0)',padding:'0px',borderRadius:'0px'})
    await initialLogo.hover()
    assert.equal(await initialLogo.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)')
    const features=page.locator('.an-features .an-feature')
    assert.deepEqual(await features.allTextContents(),[
      '会打字，就会做动画','搞笑 / 科普 / 故事…都能做','内置多角色','可定制自己的角色','多种动画风格',
    ])
    const featureBoxes=await features.evaluateAll(items=>items.map(item=>{
      const box=item.getBoundingClientRect()
      return {top:box.top,bottom:box.bottom,width:box.width}
    }))
    const panelTop=await page.locator('.an-panel').evaluate(el=>el.getBoundingClientRect().top)
    assert.ok(featureBoxes.every(box=>box.width>0 && box.bottom<=panelTop+1))
    const input = page.locator('#animation-input')
    const promptLabel = page.locator('label[for="animation-input"]')
    assert.equal(await promptLabel.innerText(),'输入一个主题或故事创意')
    await promptLabel.click()
    assert.ok(await input.evaluate(el=>el===document.activeElement))
    await page.locator('.an-examples + .an-trial-offer').getByText('330 积分').waitFor()
    assert.equal(examples.length,14)
    const cards = page.locator('.film-cover')
    await cards.first().waitFor()
    assert.equal(await cards.count(),films.length)
    assert.equal(await page.locator('.film-row-wide article').count(),films.filter(film=>film.cover.width>film.cover.height).length)
    assert.equal(await page.locator('.film-row-tall article').count(),films.filter(film=>film.cover.width<film.cover.height).length)
    assert.ok((await cards.locator('time').allTextContents()).includes('3:00'))
    assert.equal(await page.locator('.film-origin').textContent(),'100%由本网站一次性生成')
    const boxes = async selector => page.locator(selector).evaluateAll(items=>items.map(item=>{
      const box=item.getBoundingClientRect()
      return {top:Math.round(box.top),left:Math.round(box.left),width:Math.round(box.width)}
    }))
    const wideDesktop=await boxes('.film-row-wide article'), tallDesktop=await boxes('.film-row-tall article')
    assert.ok(wideDesktop.every(item=>item.top===wideDesktop[0].top))
    const checkRows=(items,columns)=>{
      for(const [i,item] of items.entries()){
        assert.equal(item.left,items[i%columns].left)
        assert.equal(item.top,items[i-i%columns].top)
        if(i>=columns)assert.ok(item.top>items[i-columns].top)
      }
    }
    checkRows(tallDesktop,5)
    assert.ok(tallDesktop[0].top>wideDesktop[0].top)
    assert.ok(wideDesktop[0].width>tallDesktop[0].width)
    await page.setViewportSize({width:768,height:880})
    checkRows(await boxes('.film-row-wide article'),2)
    await page.setViewportSize({width:390,height:880})
    const wideMobile=await boxes('.film-row-wide article'), tallMobile=await boxes('.film-row-tall article')
    assert.ok(wideMobile.every((item,i)=>i===0||item.top>wideMobile[i-1].top))
    checkRows(tallMobile,2)
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await page.setViewportSize({width:1280,height:910})
    assert.equal(await page.locator('.inspire video').count(),0)
    for (let i=0;i<films.length;i++) {
      await cards.nth(i).click()
      await page.waitForFunction(()=>document.querySelector('.inspire video')?.currentTime>0,null,{timeout:8000})
      const ratio=await cards.nth(i).locator('xpath=..').getAttribute('data-ratio')
      assert.equal(await page.locator('.inspire video').evaluate(v=>v.videoWidth>v.videoHeight),ratio==='16:9')
      await page.keyboard.press('Escape')
      await page.locator('.inspire video').waitFor({state:'detached'})
    }
    await page.locator('.film-row-wide .film-use').first().click()
    assert.match(await input.inputValue(),/1914/)
    assert.match(await page.locator('.an-length-info').innerText(),/180/)
    await input.fill('')
    await page.locator('.film-row-wide .film-use').nth(1).click()
    assert.match(await input.inputValue(),/画画/)
    assert.match(await page.locator('.an-length-info').innerText(),/60/)
    await input.fill('')
    const carrier = page.locator('.film-row-wide article').last()
    assert.equal(await carrier.locator('time').innerText(),'1:30')
    await carrier.locator('.film-use').click()
    assert.equal(await input.inputValue(),films.find(f=>f.id==='carrier').prompt.zh)
    assert.match(await page.locator('.an-length-info').innerText(),/90/)
    await input.click()
    await input.press('Control+a')
    await input.press('Backspace')
    await page.waitForFunction(()=>document.querySelector('.an-prompt span')?.textContent?.startsWith('0 /'))
    await page.getByRole('button',{name:'30 秒',exact:true}).click()
    let previous=[]
    for(let n=0;n<1000;n++){
      const batch=drawExamples(previous)
      assert.equal(new Set(batch.map(x=>x.genre.en)).size,3)
      assert.ok(!previous.some(x=>batch.includes(x)))
      previous=batch
    }
    const ideas = page.locator('.an-example')
    const old=await ideas.allTextContents()
    assert.equal(old.length,3)
    await page.getByRole('button',{name:'换一批'}).click()
    const batch=(await ideas.allTextContents()).map(title=>examples.find(x=>x.zh===title))
    assert.ok(batch.every(x=>x && !old.includes(x.zh)))
    assert.equal(new Set(batch.map(x=>x.genre.zh)).size,3)
    await ideas.first().hover()
    assert.equal(await ideas.first().evaluate(el=>getComputedStyle(el,'::after').content),JSON.stringify(batch[0].genre.zh))
    await ideas.first().click()
    const first = await input.inputValue()
    assert.equal(first,batch[0].prompt.zh)
    await ideas.last().click()
    await page.getByRole('button',{name:'取消',exact:true}).click()
    assert.equal(await input.inputValue(), first)
    await ideas.last().click()
    await page.getByRole('button',{name:'使用示例',exact:true}).click()
    assert.equal(await input.inputValue(),batch[2].prompt.zh)
    const switchTo = async name => {
      await page.locator('.sm-language').click()
      await page.getByRole('button',{name,exact:true}).click()
    }
    await switchTo('English')
    assert.equal(await promptLabel.innerText(),'Enter a topic or story idea')
    assert.match(await input.getAttribute('placeholder'),/^e\.g\. A little stick figure/)
    assert.deepEqual(await page.locator('.an-trial-offer > span').allTextContents(),
      ['Free trial','·','330 free credits for new users','·','One 30-second video'])
    assert.deepEqual(await features.allTextContents(),[
      'Type it. Make an animation.','Comedy, explainers, stories & more','Many built-in characters',
      'Custom characters welcome','Multiple animation styles',
    ])
    assert.equal(await page.locator('.film-origin').textContent(),'100% generated in one go on this website')
    assert.deepEqual(await ideas.allTextContents(),batch.map(x=>x.en))
    assert.equal(await input.inputValue(),batch[2].prompt.en)
    assert.ok((await input.inputValue()).length <= 2000)
    await ideas.first().click()
    await page.getByRole('button',{name:'Use example',exact:true}).click()
    assert.equal(await input.inputValue(),batch[0].prompt.en)
    await page.locator('.film-cover').filter({has:page.locator('img[src="/inspiration/btc.webp"]')}).click()
    await page.locator('.inspire dialog .film-use').click()
    await page.getByRole('button',{name:'Use example',exact:true}).click()
    assert.match(await input.inputValue(),/Explain Bitcoin/)
    assert.equal(drafts.length,0)
    await input.click()
    await input.press('Control+a')
    await page.keyboard.insertText('登录前的故事')
    await page.waitForFunction(()=>document.querySelector('.an-prompt span')?.textContent?.startsWith('6 /'))
    await switchTo('中文')
    assert.equal(await input.inputValue(),'登录前的故事')
    assert.equal(await page.locator('.sm-login').count(),0)
    await page.getByRole('button',{name:'60 秒',exact:true}).click()
    resume()
    await page.locator('.sm-sign-in:enabled').waitFor()
    assert.equal(await page.locator('.an-summary .sm-inline-login').count(),0)
    await page.locator('.an-go').click()
    await page.getByText('使用本地测试账户').click()
    await page.locator('.sm-credits').waitFor()
    assert.equal(await input.inputValue(),'登录前的故事')
    assert.equal(await page.getByRole('button',{name:'60 秒',exact:true}).getAttribute('aria-pressed'),'true')
  }
  await page.goto(origin, { waitUntil: 'domcontentloaded' })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const menu = name => page.getByRole('link',{name,exact:true})
  const homeLogo = page.locator('.sm-top a[href="#home"]:has(.sm-brand)')
  await menu('角色库').waitFor()
  assert.equal(await homeLogo.getAttribute('aria-label'), '首页')
  if (isolated) {
    await button('切换语言').click()
    await button('English').click()
    await menu('Characters').waitFor()
    assert.deepEqual(await page.locator('.sm-top nav a').allTextContents(), ['Characters','My work','Pricing'])
    assert.equal(await page.evaluate(() => localStorage.getItem('starter.language')), 'en')
    assert.equal(new URL(page.url()).searchParams.get('lang'),'en')
    await page.reload()
    await menu('Characters').waitFor()
    assert.equal(await page.locator('html').getAttribute('lang'), 'en')
    assert.doesNotMatch(await page.locator('.sm').innerText(), /视频时长|生成剧本|生成动画|角色库|积分/)
    for (const width of [320,360,390,530,820,1024,1101,1141,1152,1251,1280]) {
      await page.setViewportSize({width,height:880})
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'English overflow at '+width)
      const mark=page.locator('.sm-top .sm-brand')
      assert.equal((await mark.innerText()).replace(/\s+/g,' ').trim(),'Stickman Animation Maker')
      assert.ok(await mark.evaluate(el=>el.getBoundingClientRect().right <= document.querySelector('.sm-account').getBoundingClientRect().left),'Account overlaps brand at '+width)
    }
    await menu('Characters').click()
    await page.getByRole('heading',{name:'Characters',exact:true}).waitFor()
    await page.getByPlaceholder('Search by name').fill('Grandma')
    await page.getByText('Grandma',{exact:true}).first().waitFor()
    await menu('My work').click()
    await page.getByRole('heading',{name:'My work',exact:true}).waitFor()
    await button('Completed').click()
    await button('All').click()
    assert.equal(await homeLogo.getAttribute('aria-label'), 'Home')
    await homeLogo.click()
    await page.locator('.an-steps').waitFor()
    await button('Language').click()
    await button('中文').click()
  }
  assert.equal(await homeLogo.getAttribute('aria-current'), 'page')
  assert.deepEqual(await page.locator('.sm-top nav a').allTextContents(),['角色库','我的作品','定价'])
  for (const name of ['角色库', '我的作品']) {
    await menu(name).click()
    assert.equal(await menu(name).getAttribute('aria-current'), 'page')
    await homeLogo.click()
    await page.locator('.an-steps').waitFor()
  }
  await page.locator('.sm-credits b').getByText('10,000').waitFor()
  assert.doesNotMatch(await page.locator('body').innerText(),/AI 动画|每秒.*积分|主题生成/)
  const step = page.locator('.an-steps [aria-current=step]')
  assert.match(await step.innerText(),/生成剧本/)
  for (const width of [360,390,820,1280]) {
    await page.setViewportSize({width,height:880})
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    const badge = await page.locator('.sm-credits').boundingBox()
    assert.ok(badge.x > width / 2 && badge.x + badge.width <= width)
  }
  await page.locator('.sm-credits').click()
  const offer=page.getByRole('dialog',{name:'购买积分'})
  await offer.getByText('本地预览，支付未开启').waitFor()
  assert.match(await offer.innerText(),/6,600 积分/)
  assert.match(await offer.innerText(),/\$9\.90/)
  assert.match(await offer.innerText(),/永久有效，可重复购买/)
  assert.equal(await offer.locator('a').count(),0)
  await button('关闭积分包').click()
  assert.equal(await button('文案生成').count(),0)
  const promptField = page.locator('#animation-input')
  await promptField.fill('a'.repeat(1999) + '中!')
  assert.equal(await promptField.inputValue(), 'a'.repeat(1999) + '中')
  assert.equal(await page.locator('.an-prompt span').textContent(), '2000 / 2000')
  await promptField.fill('@')
  assert.doesNotMatch(await page.locator('.an-grid').innerText(),/输入 @|角色库|更换形象/)
  const story = '旁白：风停了，街灯刚刚亮起。\n动作：@小明 敲了敲窗户。\n@小明：你听到声音了吗？'
  const length = page.locator('.an-length')
  const info = length.locator('.an-length-info')
  const timing = name => length.getByRole('button',{name,exact:true})
  const custom = length.getByRole('spinbutton')
  await page.locator('#animation-input').fill('小明听见敲窗声')
  assert.equal(await timing('自动').getAttribute('aria-pressed'),'true')
  await page.locator('#animation-input').fill('做一个60秒的短片')
  assert.equal(await timing('60 秒').getAttribute('aria-pressed'),'true')
  await page.locator('#animation-input').fill('小明听见敲窗声')
  assert.equal(await timing('自动').getAttribute('aria-pressed'),'true')
  await timing('30 秒').click()
  assert.match(await info.innerText(),/30 秒.*330 积分/)
  assert.equal(await page.locator('label:visible').filter({hasText:/视频语言|视频风格/}).count(),0)
  await timing('自定义').click()
  for(const s of ['','9','181','13.5']) {
    await custom.fill(s)
    assert.ok(await button('生成剧本').isDisabled())
  }
  await custom.fill('46')
  assert.match(await info.innerText(),/46 秒.*490 积分/)
  assert.match(await info.innerText(),/剧本 30 积分 \+ 动画.*460 积分/)
  await timing('自动').click()
  const firstDraft = Promise.withResolvers()
  await page.route('**/api/stickman/animation/draft',async route=>{
    await firstDraft.promise
    await route.fallback()
  },{times:1})
  const writingStatus = length.locator('.an-summary [role=status]')
  try {
    await button('生成剧本').click()
    await writingStatus.waitFor()
    assert.match(await writingStatus.innerText(), /正在编剧/)
    assert.equal(await length.locator('.an-summary button').count(),0)
    assert.equal(await page.locator('.an-grid > p[role=status]').count(),0)
    assert.equal(await writingStatus.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)')
  } finally {
    firstDraft.resolve()
  }
  await page.getByText(/编剧结果暂未确认/).waitFor()
  assert.equal(await writingStatus.count(),0)
  await button('生成剧本').click()
  await page.getByText(/推理额度/).waitFor()
  await button('重新生成剧本').click()
  assert.equal(draftKeys[0],draftKeys[1])
  assert.notEqual(draftKeys[1],draftKeys[2])
  await page.locator('.sm-credits b').getByText('9,970').waitFor()
  assert.equal(drafts.at(-1).targetSeconds,null)
  // The editor can already be at #home. Both parts of the brand must work again.
  for (const part of ['img', 'span']) {
    await homeLogo.locator(part).click()
    await promptField.waitFor()
    assert.equal(await promptField.inputValue(), '小明听见敲窗声')
    assert.equal(await page.evaluate(() => scrollY), 0)
    await button('返回已生成的剧本').click()
    await button('上一步').waitFor()
    assert.equal(draftKeys.length, 3)
  }
  await button('上一步').click()
  await button('返回已生成的剧本').click()
  await page.reload()
  if (isolated) {
    for (const [name, nextLanguage] of [['恢复上次剧本（免费）', 'English'], ['Restore last script · Free', '中文']]) {
      await button(name).waitFor()
      for (const width of [320, 390, 820, 1000, 1280]) {
        await page.setViewportSize({width, height:880})
        const field = await page.locator('#animation-input').boundingBox()
        const restore = await button(name).boundingBox()
        const label = await page.locator('.an-examples > span').boundingBox()
        assert.ok(Math.abs(restore.x + restore.width - field.x - field.width) < 1, name + ' right edge at ' + width)
        assert.ok(restore.y >= field.y + field.height && restore.y <= label.y + label.height, name + ' below input at ' + width)
        assert.ok(label.x + label.width < restore.x, name + ' overlaps label at ' + width)
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' overflow at ' + width)
      }
      await page.locator('.sm-language').click()
      await button(nextLanguage).click()
    }
  }
  await button('恢复上次剧本（免费）').click()
  await page.locator('.sm-credits b').getByText('9,970').waitFor()
  const scriptActions = page.locator('.an-text .an-script-actions')
  const editButton = name => scriptActions.getByRole('button',{name,exact:true})
  const regenerate = scriptActions.locator('.an-regenerate')
  const confirmation = page.locator('.an-regenerate-dialog')
  const replacement = confirmation.locator('textarea')
  await regenerate.click()
  assert.equal(await replacement.inputValue(), '山顶')
  await confirmation.getByText(/未找到原提示词/).waitFor()
  await button('取消').click()
  assert.equal(draftKeys.length,3)
  await page.getByText('可更换默认形象').waitFor()
  assert.equal(await page.locator('.an-text button').filter({hasText:'添加角色'}).count(),0)
  assert.equal(await page.locator('.an-role-heading button').count(),0)
  assert.equal(await page.getByText(/在「本片角色」更换默认形象/).count(),0)
  const changeLook=page.locator('.an-cast').getByRole('button',{name:/更换形象/}).first()
  const lookDialog=page.locator('dialog.sr-cast')
  const selectedLook=lookDialog.locator('.sr-grid [aria-pressed=true], .sr-ai[aria-pressed=true]')
  await changeLook.click()
  await lookDialog.getByText('我的定制角色',{exact:true}).click()
  await lookDialog.getByText('公共角色',{exact:true}).click()
  await lookDialog.locator('.sr-grid button').filter({hasText:'小美'}).first().click()
  await page.locator('.an-current-look').getByText('✓').first().waitFor()
  await changeLook.click()
  assert.equal(await selectedLook.count(),1)
  assert.match(await selectedLook.innerText(),/小美/)
  await lookDialog.locator('.sr-ai').click()
  await page.locator('.an-character').first().locator('.an-ai-tag').waitFor()
  await changeLook.click()
  assert.equal(await selectedLook.count(),1)
  assert.match(await selectedLook.innerText(),/AI 设计/)
  await page.keyboard.press('Escape')
  await lookDialog.waitFor({state:'hidden'})
  assert.match(await step.innerText(),/生成动画/)
  await page.locator('.an-config label').filter({hasText:'视频风格'}).locator('select').selectOption('粉笔黑板火柴人')
  assert.equal(await page.locator('.an-picks').count(),1)
  assert.equal(await page.locator('.an-form').getByText(/输入 @/).count(),1)
  assert.deepEqual(await page.locator('.sr-edit-tips li').allTextContents(),
    ['可直接编辑剧本，视频时长和所需积分会自动更新。', '输入 @ 添加角色，或选中人名、代词替换为角色'])
  const scriptTime = page.locator('.an-text .an-script-heading small')
  const rewrite = page.locator('.an-config .an-rewrite')
  const finalDuration = page.locator('.an-config .an-final-duration')
  const videoInfo = page.locator('.an-cost span').first()
  const duration = async (seconds, english=false) => {
    assert.equal(await scriptTime.count(),0)
    assert.equal(await page.locator('.an-config .an-duration-select, .an-config input[type=number]').count(),0)
    assert.equal(await page.locator('.an-config select').count(),2) // style and aspect ratio
    assert.doesNotMatch(await scriptActions.innerText(), /Shorten|Expand|扩写|精简/)
    assert.equal(await finalDuration.locator('strong').textContent(),english ? `${seconds} sec` : `${seconds} 秒`)
    assert.equal(await videoInfo.textContent(),english ? `${seconds} sec video · ${seconds*10} credits` : `${seconds} 秒视频 · 动画消耗 ${seconds*10} 积分`)
    assert.match(await page.locator('.an-cost span').nth(1).textContent(), english ? /Estimated time.*min/ : /预计制作约.*分钟/)
  }
  await duration(10)
  assert.equal(await rewrite.locator('button').count(),0)
  assert.equal(await page.getByText(/成片后额外检查画面/).count(),0)
  assert.doesNotMatch(await scriptActions.innerText(), /不扣积分|免费/)
  assert.doesNotMatch(await page.locator('.an-config').innerText(),/改用|自然表演|过多留白|节奏可能/)
  if (isolated) {
    const text = await page.locator('.cm-content').first().textContent()
    await button('切换语言').click()
    await button('English').click()
    await editButton('Regenerate script').waitFor()
    await duration(10,true)
    assert.deepEqual(await page.locator('.sr-edit-tips li').allTextContents(), [
      'Edit the script directly. Video duration and credit cost update automatically.',
      'Type @ to add a character, or select a name or pronoun to replace it with a character.',
    ])
    const style = page.getByRole('combobox',{name:'Visual style'})
    assert.equal(await style.inputValue(),'粉笔黑板火柴人')
    assert.equal(await style.locator('option:checked').innerText(),'Chalkboard')
    assert.equal(await page.locator('.cm-content').first().textContent(), text.replace('旁白：','Narration: ').replace('动作：','Action: '))
    await button('Language').click()
    await button('中文').click()
  }
  await duration(10)
  assert.ok(await button('生成动画 · 100 积分').isEnabled())
  assert.equal(tasks.balance,9970)
  await page.setViewportSize({ width: 390, height: 880 })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.setViewportSize({ width: 1280, height: 910 })
  await menu('角色库').click()
  await homeLogo.click()
  await promptField.waitFor()
  await button('返回已生成的剧本').click()
  assert.match(await step.innerText(),/生成动画/)
  await button('生成动画 · 100 积分').click()
  await page.locator('.sm-credits b').getByText('9,870').waitFor()
  await page.getByText(job.title,{exact:true}).waitFor()
  assert.equal(await page.getByText(older.title,{exact:true}).count(),0)
  assert.equal(await page.locator('#animation-input').isVisible(),false)
  await page.reload()
  await page.getByText(job.title,{exact:true}).waitFor()
  await page.locator('.an-count').getByText('1').waitFor()
  assert.equal(payloads.length,1)
  assert.equal(payloads[0].seconds,10)
  assert.equal(payloads[0].script,story)
  assert.equal(payloads[0].inspect,false)
  assert.equal(payloads[0].draftId,draftKeys[2])
  assert.equal(payloads[0].draftCredit,undefined)
  assert.ok(!('style' in drafts[0]) && !('language' in drafts[0]))
  assert.equal(payloads[0].style,'粉笔黑板火柴人')
  for(const field of ['engine','model','imageTools']) assert.ok(!(field in payloads[0]))
  const update=async (fields)=>{
    reads['/api/stickman/animation/jobs'].jobs=[older,{...job,...fields}]
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  }
  await update({})
  await page.getByText(/已用.*预计还需/).waitFor()
  await page.getByRole('progressbar').waitFor()
  assert.doesNotMatch(await page.locator('body').innerText(),/预算|¥|Helium|Token|模型请求|付费接口/i)
  const previousVersion = page.getByRole('button',{name:/查看上一版|Previous version/})
  await update({movie:true,previous:true,version:'1',stage:'正在检查画面'})
  await page.locator('.an-grid video').waitFor()
  await page.waitForFunction(()=>document.querySelector('.an-grid video')?.readyState>=1)
  const first = await page.locator('.an-grid video').getAttribute('src')
  assert.equal(await previousVersion.count(),0)
  await update({finished:true,movie:true,previous:true,stage:'已完成',version:'2'})
  await page.getByText('实际消耗 100 积分').waitFor()
  await menu('下载视频').waitFor()
  assert.notEqual(await page.locator('.an-grid video').getAttribute('src'),first)
  assert.equal(await previousVersion.count(),0)
  if (isolated) {
    await button('切换语言').click()
    await button('English').click()
    await page.getByRole('link',{name:'Download video'}).waitFor()
    assert.equal(await previousVersion.count(),0)
    await button('Language').click()
    await button('中文').click()
    await menu('下载视频').waitFor()
  }
  await update({finished:true,points:0,stage:'生成未完成',incompleteStory:true,recoverable:true,quote:70,attempt:1})
  await page.getByText(/实际消耗 0 积分.*动画预留积分已退回/).waitFor()
  const incomplete = page.getByText(/未能确认视频完整呈现了剧本/)
  await incomplete.waitFor()
  if (isolated) {
    await button('切换语言').click()
    await button('English').click()
    await page.getByText(/verify that the video covered the full script/).waitFor()
    await button('Language').click()
    await button('中文').click()
  }
  await button('恢复生成 · 70 积分').click()
  await button('恢复生成 · 70 积分').waitFor({state:'hidden'})
  await incomplete.waitFor({state:'hidden'})
  assert.deepEqual(resumes.at(-1),{id:job.id,attempt:1,quote:70})
  await button('继续创作').waitFor()
  await homeLogo.locator('img').click()
  await promptField.waitFor()
  assert.equal(await page.evaluate(() => sessionStorage.getItem('current-animation:lab:1')), null)
  await page.reload()
  await page.locator('.an-count').getByText('1').waitFor()
  await promptField.waitFor()
  assert.equal(await page.locator('.an-quote').count(),0)
  await menu('我的作品').click()
  await page.getByText(older.title,{exact:true}).waitFor()
  await button('生成中').click()
  await page.getByText(job.title,{exact:true}).waitFor()
  assert.equal(await page.locator('.an-quote').count(),1)
  await button('已完成').click()
  await button('播放视频 历史动画').waitFor()
  assert.equal(await previousVersion.count(),0)
  await button('播放视频 历史动画').click()
  await menu('下载视频').waitFor()
  assert.equal(await previousVersion.count(),0)
  const [download]=await Promise.all([page.waitForEvent('download'),menu('下载视频').click()])
  assert.equal(await download.failure(),null)
  await button('重新创作').click()
  await page.locator('.an-steps [aria-current=step]').filter({hasText:'生成动画'}).waitFor()
  await homeLogo.press('Enter')
  await promptField.waitFor()
  await button('返回已生成的剧本').click()
  await button('上一步').waitFor()
  await button('上一步').click()
  tasks.balance=29
  await update({finished:true,movie:true,stage:'已完成'})
  await page.locator('.sm-credits b').getByText('29').waitFor()
  await page.locator('#animation-input').fill('测试余额不足')
  assert.ok(await button('购买积分并继续').isEnabled())
  assert.equal(draftKeys.length,3)
  tasks.balance=99
  await update({finished:true,movie:true,stage:'已完成'})
  await page.locator('.sm-credits b').getByText('99').waitFor()
  await page.locator('#animation-input').fill('小明听见敲窗声')
  await timing('自动').click()
  await button('生成剧本').click()
  await page.getByText(/积分不足/).waitFor()
  assert.ok(await button('生成动画 · 100 积分').isDisabled())
  assert.equal(tasks.balance,69)
  await duration(10)
  assert.equal(await rewrite.locator('button').count(),1)
  await rewrite.getByText('购买积分').click()
  await offer.getByText('本地预览，支付未开启').waitFor()
  await page.keyboard.press('Escape')
  tasks.balance=300
  await update({finished:true,movie:true,stage:'已完成'})
  await page.locator('.sm-credits b').getByText('300',{exact:true}).waitFor()
  const editor = page.locator('.an-text .cm-content')
  await editor.focus()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.insertText('静默：70秒')
  await rewrite.getByText('AI 精简至约 30 秒').waitFor()
  assert.equal(await rewrite.getByRole('button',{name:'精简剧本',exact:true}).count(),0)
  await duration(estimate(story+'\n静默：70秒'))
  assert.equal(revisions.length,0)
  rewriteOutput=story+'\n静默：20秒'
  await rewrite.getByText('AI 精简至约 30 秒').click()
  await button('撤销改写').waitFor()
  assert.equal(revisions[0].body.targetSeconds,30)
  await duration(estimate(rewriteOutput))
  assert.equal(tasks.balance,300)
  assert.equal(payloads.length,1)
  await button('撤销改写').click()
  await duration(estimate(story+'\n静默：70秒'))
  await editor.press('Control+Home')
  for(let i=0;i<story.indexOf('街灯');i++) await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Shift+ArrowRight')
  await page.keyboard.press('Shift+ArrowRight')
  await button('替换为角色').click()
  await page.getByRole('dialog').getByText('标记「街灯」').waitFor()
  await button('关闭选角').click()
  await editor.press('Control+End')
  await page.keyboard.press('Shift+Digit2')
  await page.getByRole('dialog').getByText('在光标处添加角色').waitFor()
  await button('关闭选角').click()
  const castCards = page.locator('.an-cast .an-character')
  const originalCast = await castCards.allTextContents()
  await editor.focus()
  await page.keyboard.press('Shift+Digit2')
  const roleButtons=page.getByRole('dialog').locator('.sr-grid button')
  await roleButtons.first().waitFor()
  const roleNames=await roleButtons.evaluateAll(buttons=>buttons.map(button=>
    Array.from(button.children).find(child=>child.tagName==='SPAN')?.textContent))
  assert.deepEqual(roleNames,manifest.characters.map(character=>character.name))
  const roleImages=await roleButtons.locator('img').evaluateAll(images=>Promise.all(images.map(async image=>{
    await image.decode()
    return {src:image.getAttribute('src'),width:image.naturalWidth,height:image.naturalHeight}
  })))
  assert.ok(roleImages.every(image=>image.src?.startsWith('/characters/v1/thumb/') && image.width===160 && image.height===240))
  await button('关闭选角').click()
  const addClassic = async () => {
    await page.keyboard.press('Shift+Digit2')
    await page.getByRole('dialog').locator('.sr-grid button').filter({hasText:'经典火柴人'}).click()
    await editor.locator('.sr-tag').filter({hasText:'@经典火柴人'}).first().waitFor()
  }
  await editor.press('Control+End')
  await editor.press('Enter')
  await page.keyboard.insertText('动作：')
  const originalText = await editor.textContent()
  await addClassic()
  await addClassic()
  assert.equal(await castCards.count(),originalCast.length+1)
  await editor.press('Backspace')
  assert.equal(await castCards.count(),originalCast.length+1)
  await editor.press('Backspace')
  assert.deepEqual(await castCards.allTextContents(),originalCast)
  assert.equal(await editor.textContent(),originalText)
  await addClassic()
  await editor.press('Backspace')
  await editor.press('Control+z')
  await castCards.filter({hasText:'经典火柴人'}).waitFor()
  await editor.press('Control+End')
  await editor.press('ArrowLeft')
  await editor.press('Delete')
  assert.deepEqual(await castCards.allTextContents(),originalCast)
  assert.equal(await editor.textContent(),originalText)
  // An overlong new draft is fitted before review. Later manual changes require consent.
  const narratedStory = story+'\n旁白：窗外的风吹得树叶沙沙响，黑暗中一只迷路的小鸟正轻轻地敲着窗户。它终于找到家了。'
  const timedStory = seconds => narratedStory+'\n静默：'+(seconds-estimate(narratedStory))+'秒'
  const checkStory = async (seconds,english=false) => {
    const lastLine=timedStory(seconds).split('\n').at(-1)
    const expected=english ? lastLine.replace('静默：','Silence: ').replace('秒',' sec') : lastLine
    await editor.locator('.cm-line').last().filter({hasText:expected}).waitFor()
    assert.equal(await scriptTime.count(),0)
  }
  draftOutput=timedStory(45)
  assert.equal(estimate(draftOutput),45)
  const paidRevisions=revisions.length
  const createTestDraft=async()=>{
    await page.locator('#animation-input').fill('做一个60秒的短片')
    await button('生成剧本').click()
    await page.locator('.an-steps [aria-current=step]').filter({hasText:'生成动画'}).waitFor()
  }
  tasks.balance=6600
  await page.reload()
  await timing('30 秒').click()
  rewriteOutput=[timedStory(39),timedStory(32)]
  await createTestDraft()
  assert.equal(drafts.at(-1).targetSeconds,30)
  const shortenDraft=rewrite.getByRole('button',{name:'精简剧本',exact:true})
  const make30=button('生成动画 · 300 积分')
  assert.equal(revisions[paidRevisions].body.script,timedStory(45))
  assert.equal(revisions[paidRevisions].body.revision,'shorten')
  assert.equal(revisions[paidRevisions].body.targetSeconds,30)
  assert.deepEqual(revisions[paidRevisions].body.roles,['小明'])
  assert.equal(revisions.length,paidRevisions+2)
  assert.equal(revisions.at(-1).body.script,timedStory(39))
  await checkStory(32)
  assert.ok(await make30.isEnabled())
  assert.equal(await shortenDraft.count(),0)
  await duration(30)
  await editor.press('Control+End')
  await editor.press('Enter')
  await page.keyboard.insertText('静默：13秒')
  await shortenDraft.waitFor()
  assert.ok(await make30.isDisabled())
  assert.equal(await rewrite.getByRole('button').count(),1)
  assert.equal(revisions.length,paidRevisions+2)
  rewriteOutput=timedStory(31)
  await shortenDraft.click()
  await editButton('撤销改写').waitFor()
  await checkStory(31)
  await duration(30)
  assert.ok(await make30.isEnabled())
  await editButton('撤销改写').click()
  await editor.locator('.cm-line').last().filter({hasText:'静默：13秒'}).waitFor()
  assert.ok(await make30.isDisabled())
  assert.equal(tasks.balance,6570)
  rewriteOutput=[timedStory(43),timedStory(41),timedStory(40)]
  const initialRevisions=revisions.length
  tasks.trial=true
  tasks.balance=330
  await page.reload()
  const trial=page.locator('.an-trial-length')
  const newTrial=trial.getByText('可制作 1 条 30 秒视频')
  await newTrial.waitFor()
  assert.equal(await trial.locator('.an-trial-credits').innerText(),'新用户获赠 330 积分')
  assert.equal(await page.locator('#animation-trial-note').count(),1)
  assert.match(await info.innerText(), /剧本 30 积分 \+ 动画.*300 积分/)
  assert.equal(await page.locator('.an-welcome').count(),0)
  assert.equal(await timing('自动').count(),0)
  await createTestDraft()
  assert.equal(revisions.length,initialRevisions+3)
  assert.deepEqual(revisions.slice(initialRevisions).map(r=>r.body.estimateSeconds),[45,43,41])
  assert.equal(revisions.at(-1).body.script,timedStory(41))
  assert.deepEqual(revisions.slice(initialRevisions).map(r=>r.body.targetSeconds),[30,30,30])
  assert.equal(revisions.at(-1).body.revision,'shorten')
  assert.equal(revisions[initialRevisions].body.targetSeconds,30)
  assert.equal(revisions[initialRevisions].body.estimateSeconds,45)
  assert.equal(revisions.at(-1).body.background,'山顶')
  assert.deepEqual(revisions[initialRevisions].body.roles,['小明'])
  await checkStory(40)
  if (isolated) {
    await button('切换语言').click()
    await button('English').click()
    await page.getByText('You can change each character’s look.').waitFor()
    assert.match(await editor.textContent(),/Silence: \d+ sec/)
    assert.doesNotMatch(await editor.textContent(),/秒/)
    await button('Language').click()
    await button('中文').click()
  }
  assert.equal(await shortenDraft.count(),0)
  await duration(30)
  await button('生成动画 · 300 积分').waitFor()
  assert.equal(drafts.at(-1).targetSeconds,30)
  assert.equal(tasks.balance,300)
  await page.locator('.an-config').getByRole('button',{name:/解锁更长/}).waitFor()
  await scriptActions.getByText('还可免费重新生成 2 次').waitFor()
  await regenerate.click()
  await confirmation.getByText('还可免费重新生成 2 次').waitFor()
  await confirmation.getByRole('button',{name:'免费重新生成'}).waitFor()
  await page.keyboard.press('Escape')
  assert.equal(tasks.balance,300)
  await button('上一步').click()
  await trial.getByText('免费试用 · 30 秒').waitFor()
  await page.getByText('还可免费重新生成 2 次',{exact:true}).waitFor()
  // Provider failure and a non-improving draft must not leak through the gate.
  rewriteOutput=[undefined,timedStory(45),timedStory(27)]
  await createTestDraft()
  assert.deepEqual(revisions.slice(initialRevisions+3).map(r=>r.body.targetSeconds),[30,30,30])
  await checkStory(27)
  assert.equal(revisions.length,initialRevisions+6)
  assert.equal(tasks.balance,300)
  await scriptActions.getByText('还可免费重新生成 1 次').waitFor()
  // Another tab may have used the final free attempt while this dialog was open.
  await regenerate.click()
  await page.route('**/api/stickman/animation/draft',r=>{
    tasks.freeRegenerationsRemaining=0
    return r.fulfill({status:409,json:{error:'trial_regeneration_limit'}})
  },{times:1})
  await confirmation.getByRole('button',{name:'免费重新生成'}).click()
  await scriptActions.getByText('免费重新生成次数已用完。购买积分后可继续。').waitFor()
  await checkStory(27)
  await duration(27)
  delete tasks.freeRegenerationsRemaining
  tasks.balance=330
  await page.reload()
  await newTrial.waitFor()
  rewriteOutput=undefined
  await page.locator('#animation-input').fill('试用免费恢复')
  await button('生成剧本').click()
  const resumeShortening=button('继续精简（免费）')
  await resumeShortening.waitFor()
  assert.equal(await editor.count(),0)
  assert.equal(tasks.balance,300)
  const chargedDraftCount=drafts.length
  rewriteOutput=timedStory(29)
  await resumeShortening.click()
  await editor.waitFor()
  await checkStory(29)
  assert.equal(tasks.balance,300)
  assert.equal(drafts.length,chargedDraftCount)
  // Recovering the original after a reload also runs the free gate.
  await page.reload()
  await button('恢复上次剧本（免费）').click()
  await editor.waitFor()
  await checkStory(29)
  assert.equal(tasks.balance,300)
  assert.equal(drafts.length,chargedDraftCount)
  const beforeExact=revisions.length
  delete tasks.freeRegenerationsRemaining
  tasks.balance=330
  await page.reload()
  await newTrial.waitFor()
  draftOutput=timedStory(40)
  await createTestDraft()
  assert.equal(revisions.length,beforeExact)
  await checkStory(40)
  assert.equal(tasks.balance,300)
  assert.equal(await shortenDraft.count(),0)
  await duration(30)
  await button('生成动画 · 300 积分').waitFor()
  assert.equal(drafts.at(-1).targetSeconds,30)
  delete tasks.freeRegenerationsRemaining
  tasks.balance=330
  await page.reload()
  await newTrial.waitFor()
  draftOutput=timedStory(41)
  rewriteOutput=timedStory(30)
  await createTestDraft()
  assert.equal(revisions.length,beforeExact+1)
  await checkStory(30)
  await button('上一步').click()
  tasks.balance=0
  await update({finished:true,movie:true,stage:'已完成'})
  await button('购买积分并继续').waitFor()
  await timing('自动').waitFor()
  tasks.trial=false
  delete tasks.freeRegenerationsRemaining
  tasks.balance=6600
  reads['/api/commerce/status'].status='ready'
  const product=reads['/api/commerce/billing'].products[0]
  product.available=true
  await page.reload()
  await page.locator('.sm-credits').click()
  const pay=offer.getByRole('link',{name:'前往结账 · $9.90'})
  assert.equal(await pay.getAttribute('href'),'/account?sku=stickman-6600&lang=zh')
  await page.keyboard.press('Escape')
  product.units=100
  await page.locator('.sm-credits').click()
  await offer.getByText('暂时无法购买').waitFor()
  assert.equal(await offer.locator('a').count(),0)
  if (isolated) {
    await page.keyboard.press('Escape')
    draftOutput='Action: Mira waves at @classic while he waits. She smiles.'
    draftCast={roles:[{name:'Mira, a young musician',mentions:[[1,'Mira'],[1,'She']]}],uncertain:[[1,'he']]}
    await timing('自定义').click()
    await custom.fill('180')
    const beforeExpand = revisions.length
    // Padding an unchanged script with silence must never increase its cost.
    rewriteOutput={script:draftOutput+'\n静默：168秒',...draftCast}
    await createTestDraft()
    assert.equal(revisions.length,beforeExpand+1)
    assert.equal(revisions.at(-1).body.revision,'expand')
    assert.equal(revisions.at(-1).body.targetSeconds,180)
    await duration(10)
    assert.equal(tasks.balance,6570)
    const tag = name => editor.locator('.sr-tag').filter({hasText:new RegExp('^'+name+'$')})
    const color = item => item.evaluate(el=>getComputedStyle(el).color)
    const inline = page.locator('dialog[aria-labelledby="sr-title"]')
    const aiChoice = inline.locator('.sr-ai')
    const miraCard = castCards.filter({hasText:'Mira'})
    const originalStory = await editor.textContent()
    const miraName = miraCard.locator('strong')
    assert.equal(await miraName.innerText(),'Mira')
    // The Change look button's hit target covers the whole card, including the name.
    const bounds = await miraName.boundingBox()
    await page.mouse.move(bounds.x+2,bounds.y+2)
    assert.equal(await miraCard.evaluate(card =>
      card.querySelector('[title]:hover')?.title), 'Mira, a young musician')
    await tag('Mira').click()
    await aiChoice.getByText('AI 设计').waitFor()
    assert.equal(await aiChoice.getAttribute('aria-pressed'),'true')
    await inline.locator('.sr-grid button').filter({hasText:'阿杰'}).click()
    await miraCard.locator('.an-current-look').getByText('阿杰',{exact:false}).waitFor()
    await tag('Mira').click()
    assert.equal(await aiChoice.getAttribute('aria-pressed'),'false')
    await aiChoice.click()
    await miraCard.locator('.an-ai-tag').waitFor()
    assert.equal(await editor.textContent(),originalStory)
    const green = await color(tag('@classic'))
    assert.equal(await color(tag('Mira')),green)
    assert.equal(await tag('Mira').getAttribute('data-prefix'),'✦')
    assert.equal(await tag('Mira').getAttribute('data-label'),'')
    for (const word of ['Mira','She']) assert.match(await tag(word).getAttribute('title'),/^Mira · AI 设计/)
    assert.equal(await tag('he').count(),0)
    assert.equal(await editor.locator('.sr-unsure').count(),0)
    await button('切换语言').click()
    await button('English').click()
    await page.getByText('You can change each character’s look.').waitFor()
    assert.match(await tag('Mira').getAttribute('title'),/AI design/)
    assert.equal(await tag('he').count(),0)
    await tag('She').hover()
    assert.equal(await tag('She').getAttribute('title'),'Mira · AI design, click to change')
    for (const body of [...drafts, ...revisions.map(r=>r.body)]) {
      assert.match(body.roleInstructions,/In visual and action lines, prefer that name to pronouns/)
      assert.match(body.roleInstructions,/Keep narration and dialogue natural/)
      assert.match(body.roleInstructions,/Keep aliases, pronouns and speaker labels in the SAME group/)
    }
    assert.equal(await color(tag('Mira')),green)
    assert.equal(await color(tag('@classic')),green)
    // Cast changes replace prior overrides for the same character only.
    await tag('Mira').click()
    await inline.locator('.sr-grid button').filter({hasText:'Xiaomei'}).click()
    await tag('She').click()
    await inline.locator('.sr-grid button').filter({hasText:'Ajie'}).click()
    assert.match(await tag('Mira').getAttribute('title'),/Xiaomei/)
    assert.match(await tag('She').getAttribute('title'),/^Mira · .*Ajie/)
    await tag('She').click()
    await inline.locator('.sr-grid [aria-pressed=true]').filter({hasText:'Ajie'}).waitFor()
    await aiChoice.getByText('AI design').click()
    assert.equal(await tag('She').getAttribute('title'),'Mira · AI design, click to change')
    await tag('She').click()
    assert.equal(await aiChoice.getAttribute('aria-pressed'),'true')
    assert.equal(await inline.locator('.sr-grid [aria-pressed=true]').count(),0)
    await page.keyboard.press('Escape')
    assert.equal(await editor.textContent(),originalStory)
    assert.match(await tag('Mira').getAttribute('title'),/AI design/)
    await miraCard.getByRole('button').click()
    assert.equal(await lookDialog.locator('h2').innerText(),'Change look for Mira')
    await lookDialog.locator('.sr-grid button').filter({hasText:'Xiaomei'}).click()
    assert.equal(await miraName.innerText(),'Mira')
    await tag('She').click()
    await inline.locator('.sr-grid button').filter({hasText:'Ajie'}).click()
    await miraCard.getByRole('button').click()
    await lookDialog.locator('.sr-grid button').filter({hasText:'Xiaoyu'}).click()
    for (const name of ['Mira','She']) assert.match(await tag(name).getAttribute('title'),/Xiaoyu/)
    await miraCard.getByRole('button').click()
    await lookDialog.locator('.sr-ai').click()
    for (const name of ['Mira','She']) assert.match(await tag(name).getAttribute('title'),/AI design/)
    assert.match(await tag('@classic').getAttribute('title'),/Stickman/)
    assert.equal(await tag('he').count(),0)
    await tag('She').hover()
    assert.equal(await tag('She').getAttribute('title'),'Mira · AI design, click to change')
    assert.equal(await editor.textContent(),originalStory)
    // An ambiguous plain pronoun is selectable and can still be assigned.
    await editor.press('Control+End')
    for(let i=0;i<' waits. She smiles.'.length;i++) await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Shift+ArrowLeft')
    await page.keyboard.press('Shift+ArrowLeft')
    await button('Replace with character').click()
    await inline.getByRole('button',{name:/^Assign to Mira/}).click()
    assert.match(await tag('he').getAttribute('title'),/^Mira · AI design/)
    assert.equal(await editor.textContent(),originalStory)
    const longBackground = '星🌍'.repeat(600)
    const field = page.locator('.an-text textarea')
    await field.fill(longBackground)
    assert.equal(await field.inputValue(),longBackground)
    await field.fill(longBackground+'x')
    assert.equal(await field.inputValue(),longBackground)
    const longScript = 'Visual: '+'Mira星🌍'.repeat(1332)
    assert.equal(Array.from(longScript).length,8000)
    await editor.click()
    await page.keyboard.press('Control+a')
    await page.keyboard.insertText(longScript)
    assert.equal(await editor.textContent(),longScript)
    await page.keyboard.insertText('x')
    assert.equal(await editor.textContent(),longScript)
    const ratio = page.getByRole('combobox',{ name:'Aspect ratio' })
    await ratio.selectOption('16:9')
    const prior = drafts.at(-1).idea
    const before = tasks.balance
    const key = draftKeys.at(-1)
    const submit = confirmation.getByRole('button',{name:'Regenerate · 30 credits'})
    await scriptActions.getByText('30 credits per regeneration').waitFor()
    await regenerate.click()
    await confirmation.getByText('30 credits per regeneration').waitFor()
    assert.equal(await replacement.inputValue(),prior)
    await replacement.fill('  ')
    assert.ok(await submit.isDisabled())
    await replacement.fill('A second version')
    await page.route('**/api/stickman/animation/draft',r=>r.fulfill({status:422,json:{failedDraft:{reason:'format'}}}),{times:1})
    await submit.click()
    const failedRegeneration = page.locator('.an-text [role=alert]').filter({hasText:'No credits were charged.'})
    await failedRegeneration.waitFor()
    assert.doesNotMatch(await failedRegeneration.innerText(), /invalid script format/)
    assert.equal(await field.inputValue(),longBackground)
    assert.equal(await editor.textContent(),longScript)
    assert.equal(tasks.balance,before)
    draftOutput='旁白：A new story begins.\n画面：Kai waves.'
    draftCast={roles:[{name:'Kai',mentions:[[2,'Kai']]}],uncertain:[]}
    rewriteOutput={script:draftOutput+'\n旁白：On the road, each new bend reveals a city hidden in the rolling hills.'.repeat(28),...draftCast}
    assert.ok(estimate(rewriteOutput.script)>144 && estimate(rewriteOutput.script)<180)
    await regenerate.click()
    await replacement.fill('A second version')
    // The server recovers within this pending operation. Poll the original
    // reservation, even if the writer needs a second attempt.
    let heldKey
    await page.route('**/api/stickman/animation/draft', r => {
      heldKey = r.request().headers()['idempotency-key']
      return r.fulfill({status:202,json:{}})
    },{times:1})
    await submit.click()
    await editor.getByText(/A new story begins/).waitFor()
    assert.ok(heldKey)
    assert.equal(draftKeys.at(-1),heldKey)
    await castCards.filter({hasText:'Kai'}).first().waitFor()
    assert.equal(await field.inputValue(),'山顶')
    assert.equal(await ratio.inputValue(),'16:9')
    assert.equal(revisions.length,beforeExpand+2)
    assert.equal(revisions.at(-1).body.revision,'expand')
    assert.equal(revisions.at(-1).body.targetSeconds,180)
    assert.equal(drafts.at(-1).targetSeconds,180)
    assert.equal(drafts.at(-1).idea,'A second version')
    assert.notEqual(draftKeys.at(-1),key)
    assert.equal(tasks.balance,before-30)
    await duration(estimate(rewriteOutput.script),true)
    for (const width of [320,390,950,1280]) {
      await page.setViewportSize({width,height:860})
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      assert.ok((await field.boundingBox()).height >= 110)
      const box=await page.locator('.an-text .sr-story').boundingBox()
      assert.ok(box.height>=240)
      const action=await scriptActions.boundingBox()
      assert.ok(action.y>=box.y+box.height-1)
      const durationBox=await finalDuration.boundingBox()
      if(width>900){
        assert.ok(Math.abs(action.y+action.height-durationBox.y-durationBox.height)<3, 'action row and duration alignment at '+width)
      }
    }
    // A paid replacement with a stalled automatic trim must resume without another charge.
    draftOutput=timedStory(201)
    draftCast=undefined
    rewriteOutput=undefined
    await regenerate.click()
    assert.equal(await replacement.inputValue(),'A second version')
    await submit.click()
    await page.getByText(/You can resume shortening later/).waitFor()
    await regenerate.filter({hasText:'free'}).waitFor()
    assert.match(await editor.textContent(),/A new story begins/)
    const paidCount=drafts.length
    rewriteOutput=timedStory(160)
    await regenerate.click()
    await checkStory(160,true)
    assert.equal(drafts.length,paidCount)
    assert.equal(tasks.balance,before-60)
    tasks.trial=true
    tasks.balance=330
    await page.reload()
    await trial.getByText('One 30-second video').waitFor()
    await trial.getByRole('button',{name:/Unlock longer videos/}).waitFor()
    draftOutput=timedStory(23)
    const expandedTrial=draftOutput.replace('它终于找到家了。','它顺着灯光飞上枝头，扑进了妈妈暖暖的翅膀里，闭上了眼睛。它终于找到家了。')
    assert.equal(estimate(expandedTrial),30)
    rewriteOutput=expandedTrial
    const trialExpansion=revisions.length
    await page.locator('#animation-input').fill('An evening walk')
    await page.locator('.an-go').click()
    await page.locator('.sm-credits b').getByText('300',{exact:true}).waitFor()
    const freeSubmit=confirmation.getByRole('button',{name:'Regenerate for free'})
    await scriptActions.getByText('2 free regenerations remaining').waitFor()
    await editor.getByText(/顺着灯光飞上枝头/).waitFor()
    await duration(30,true)
    assert.equal(revisions.length,trialExpansion+1)
    assert.equal(revisions.at(-1).body.revision,'expand')
    assert.equal(revisions.at(-1).body.targetSeconds,30)
    assert.equal(tasks.freeRegenerationsRemaining,2)
    assert.equal(tasks.balance,300)
    await regenerate.click()
    await confirmation.getByText('2 free regenerations remaining').waitFor()
    await page.route('**/api/stickman/animation/draft',r=>r.fulfill({status:422,json:{failedDraft:{reason:'format'}}}),{times:1})
    await freeSubmit.click()
    await page.locator('.an-text [role=alert]').filter({hasText:'No credits or free regenerations were used.'}).waitFor()
    await scriptActions.getByText('2 free regenerations remaining').waitFor()
    await regenerate.click()
    await page.route('**/api/stickman/animation/draft',r=>r.fulfill({status:409,json:{error:'trial_changed'}}),{times:1})
    await freeSubmit.click()
    await page.getByText(/Your trial status changed/).waitFor()
    await editor.getByText(/顺着灯光飞上枝头/).waitFor()
    await duration(30,true)
    await regenerate.click()
    await replacement.fill('A morning walk')
    draftOutput=timedStory(23)
    rewriteOutput=undefined
    await freeSubmit.click()
    await checkStory(23,true)
    assert.equal(revisions.length,trialExpansion+2)
    assert.equal(revisions.at(-1).body.revision,'expand')
    assert.equal(drafts.at(-1).targetSeconds,30)
    assert.equal(tasks.freeRegenerationsRemaining,1)
    assert.equal(tasks.balance,300)
    await duration(23,true)
    // Restoring a short draft must not automatically expand it again.
    rewriteOutput=expandedTrial
    await page.reload()
    await page.getByText('1 free regeneration remaining').waitFor()
    await button('Restore last script · Free').click()
    await scriptActions.getByText('1 free regeneration remaining').waitFor()
    await checkStory(23,true)
    await duration(23,true)
    assert.equal(revisions.length,trialExpansion+2)
    await regenerate.click()
    await replacement.fill('One last story')
    draftOutput=timedStory(45)
    rewriteOutput=undefined
    const exhausted='No free regenerations left. Buy credits to regenerate.'
    const writing=Promise.withResolvers(), shortening=Promise.withResolvers()
    await page.route('**/api/stickman/animation/draft',async route=>{
      await (route.request().postDataJSON().revision ? shortening : writing).promise
      await route.fallback()
    },{times:2})
    const checkProgress=async label=>{
      await page.getByText(label).first().waitFor()
      const text=await scriptActions.innerText()
      assert.ok(!text.includes(exhausted),label)
      assert.doesNotMatch(text,/Continue shortening/,label)
    }
    try {
      await freeSubmit.click()
      // The last attempt is reserved before the writer has produced a script.
      const jobs='**/api/stickman/animation/jobs'
      await page.route(jobs,r=>r.fulfill({json:{...tasks,freeRegenerationsRemaining:0}}),{times:1})
      const poll=page.waitForResponse(jobs)
      await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
      await (await poll).finished()
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
      await checkProgress('Writing your script')
      writing.resolve()
      await checkProgress('Shortening your script')
    } finally {
      writing.resolve()
      shortening.resolve()
    }
    await page.getByText(/You can resume shortening later/).waitFor()
    await regenerate.filter({hasText:'free'}).waitFor()
    assert.ok(await regenerate.isEnabled())
    assert.ok(!(await scriptActions.innerText()).includes(exhausted))
    assert.equal(tasks.freeRegenerationsRemaining,0)
    const freeCount=drafts.length
    rewriteOutput=timedStory(29)
    await regenerate.click()
    await checkStory(29,true)
    await scriptActions.getByText(exhausted).waitFor()
    await duration(29,true)
    assert.ok(await button('Generate animation · 290 credits').isEnabled())
    await regenerate.click()
    await page.getByRole('dialog',{name:'Buy credits'}).waitFor()
    await page.keyboard.press('Escape')
    await page.reload()
    await page.getByText(exhausted).waitFor()
    await page.locator('#animation-input').fill('A different prompt')
    await button('Buy credits to continue').waitFor()
    await button('Restore last script · Free').click()
    await scriptActions.getByText(exhausted).waitFor()
    assert.equal(drafts.length,freeCount)
    assert.equal(tasks.balance,300)

    tasks.trial=false
    delete tasks.freeRegenerationsRemaining
    tasks.balance=6600
    await page.reload()
    // A script-local AI actor can be selected by name or inserted with @,
    // without creating a library character or changing the default look.
    draftOutput=[
      'Visual: Bob returns to the bedroom.',
      'Bob: Finally! The video plays perfectly.',
      "Visual: Bob's cat jumps onto the bed.",
      'Action: Bob waves to Bobby.',
      'Narration: Bob',
    ].join('\n')
    draftCast={roles:[{name:'Bob',mentions:[[1,'Bob'],[2,'Bob']]}],uncertain:[]}
    await page.locator('#animation-input').fill('Explain Wi-Fi with Bob and his cat.')
    await timing('Auto').click()
    await page.locator('.an-go').click()
    await editor.waitFor()
    assert.deepEqual(await editor.locator('.sr-tag').allTextContents(),['Bob','Bob','Bob','Bob'])
    const currentBob=inline.locator('.sr-current-cast button').filter({hasText:'Bob'})
    await editor.press('Control+End')
    for(let i=0;i<3;i++) await page.keyboard.press('Shift+ArrowLeft')
    await button('Replace with character').click()
    await currentBob.click()
    assert.equal(await tag('Bob').count(),5)
    await editor.press('Control+End')
    await editor.press('Enter')
    await page.keyboard.insertText('Visual: ')
    await page.keyboard.press('Shift+Digit2')
    await currentBob.click()
    assert.deepEqual(await castCards.locator('strong').allTextContents(),['Bob'])
    assert.match(await castCards.locator('.an-ai-tag').innerText(),/AI design/)
    assert.equal(await tag('Bob').count(),6)
    // Capture the final payload without creating a job for the next scenario.
    const filmRoute='**/api/stickman/animation/film'
    await page.route(filmRoute,r=>r.fulfill({status:422,json:{}}),{times:1})
    const [bobResult]=await Promise.all([
      page.waitForResponse(filmRoute), button(/^Generate animation ·/).click(),
    ])
    const bobFilm=bobResult.request().postDataJSON()
    assert.equal(bobFilm.script,draftOutput+'\nVisual: Bob')
    assert.deepEqual(bobFilm.images,[])
    assert.deepEqual(bobFilm.characters.map(c=>c.name),['Bob'])
    assert.deepEqual(bobFilm.characters[0].mentions.map(m=>[m.line,m.word]),
      [1,2,3,4,5,6].map(line=>[line,'Bob']))

    // Carry only the surviving actors through repeated shortening, undo and production.
    await page.reload()
    const cafe='画面：Alice pays Bob.\nBob: Thanks!'
    const alice={name:'Alice',mentions:[[1,'Alice']]}
    const bob={name:'Bob the barista',mentions:[[1,'Bob']]}
    draftOutput=cafe+'\nTeller: Next!\n静默：76秒\n画面：Miners arrive.'
    draftCast={roles:[alice,{name:'Teller',mentions:[[3,'Teller']]},bob,{name:'Miners',mentions:[[5,'Miners']]}],uncertain:[]}
    await page.locator('#animation-input').fill('Explain Bitcoin at a café.')
    await timing('90 sec').click()
    await page.locator('.an-go').click()
    await editor.waitFor()
    await duration(estimate(draftOutput),true)
    const names=()=>castCards.locator('strong').allTextContents()
    assert.deepEqual(await names(),['Alice','Teller','Bob','Miners'])
    for (const [name,look] of [['Teller','Xiaomei'],['Bob','Ajie']]) {
      await castCards.filter({hasText:name}).getByRole('button').click()
      await lookDialog.locator('.sr-grid button').filter({hasText:look}).click()
    }
    const cut=seconds=>({script:cafe+'\n静默：'+seconds+'秒',roles:[
      {name:'Teller',mentions:[]},alice,{name:'Miners',mentions:[[5,'Miners']]},bob,{name:'Bob',mentions:[]}
    ]})
    const editCount=revisions.length
    // Simulate an edit taking the draft past the initial 90-second ceiling.
    await editor.press('Control+Home')
    await page.keyboard.insertText('Silence: 40 sec')
    await editor.press('Enter')
    rewriteOutput=cut(87)
    const shorten=rewrite.getByRole('button',{name:'Shorten script',exact:true})
    assert.ok(await button('Generate animation · 900 credits').isDisabled())
    await shorten.click()
    await editButton('Undo rewrite').waitFor()
    assert.equal(revisions.length,editCount+1)
    assert.equal(revisions.at(-1).body.targetSeconds,90)
    await editor.filter({hasText:'Silence: 87 sec'}).waitFor()
    assert.equal(await shorten.count(),0)
    assert.ok(await button('Generate animation · 900 credits').isEnabled())
    await duration(90,true)
    assert.deepEqual(await names(),['Alice','Bob'])
    assert.deepEqual(await editor.locator('.sr-tag').allTextContents(),['Alice','Bob','Bob'])
    await editButton('Undo rewrite').click()
    assert.deepEqual(await names(),['Alice','Teller','Bob','Miners'])
    await castCards.filter({hasText:'Teller'}).getByText(/Xiaomei/).waitFor()
    await editor.press('Control+End')
    await editor.press('Shift+Home')
    await editor.press('Backspace')
    assert.deepEqual(await names(),['Alice','Teller','Bob'])
    rewriteOutput=cut(87)
    await shorten.click()
    await editButton('Undo rewrite').waitFor()
    assert.deepEqual(await names(),['Alice','Bob'])
    await editor.press('Control+End')
    await editor.press('Enter')
    await page.keyboard.insertText('Silence: 40 sec')
    rewriteOutput=cut(57)
    await shorten.click()
    await editor.filter({hasText:'Silence: 57 sec'}).waitFor()
    assert.deepEqual(revisions.at(-1).body.roles,['Alice','Bob the barista'])
    assert.equal(revisions.length,editCount+3)
    await duration(60,true)
    await button('Generate animation · 600 credits').click()
    await page.getByText(job.title,{exact:true}).waitFor()
    const submitted=payloads.at(-1)
    assert.equal(submitted.script,cut(57).script)
    assert.equal(submitted.seconds,60)
    assert.deepEqual(submitted.characters.map(c=>c.name),['Alice','Bob the barista'])
    assert.deepEqual(submitted.characters[1].mentions.map(m=>m.portrait),['ajie','ajie'])
    assert.deepEqual(submitted.images.map(i=>i.id),['ajie'])

    // Intercept the new tab's first navigation at context level. No request reaches Stripe.
    const stripeUrl='https://checkout.stripe.com/c/pay/cs_test_offline'
    const returnUrl=origin+'/account?lang=en'
    const navigations=[]
    await page.context().route('**/*',route=>{
      if (route.request().isNavigationRequest()) navigations.push(route.request().url())
      if (route.request().url()===stripeUrl) return route.fulfill({contentType:'text/html',body:'Offline checkout'})
      if (route.request().url()===returnUrl) return route.fulfill({contentType:'text/html',body:'Offline return'})
      return route.abort()
    })
    const finished = {finished:true,movie:true,stage:'已完成',duration:30,points:300}
    product.units=6600
    tasks.trial=true
    tasks.balance=0
    await update({...finished,watermarked:true})
    const unlockVideo=button('Download without watermark')
    await unlockVideo.waitFor()
    const markedSource=await page.locator('.an-grid video').getAttribute('src')
    const [trialFile]=await Promise.all([page.waitForEvent('download'),menu('Download with watermark').click()])
    assert.equal(trialFile.suggestedFilename(),'animation-watermarked.mp4')
    await unlockVideo.click()
    const checkout=button('Unlock & Download')
    const unlockDialog=page.locator('dialog.sm-unlock-pack[open]')
    const benefits=unlockDialog.locator('.sm-unlock-benefits li')
    const refund=unlockDialog.locator('details p')
    const checkUnlockLayout=async()=>{
      const viewport=page.viewportSize()
      for(const width of [320,390]){
        await page.setViewportSize({...viewport,width})
        assert.ok(await unlockDialog.evaluate(el=>el.scrollWidth<=el.clientWidth))
        const highlights=benefits.locator('strong')
        assert.equal(await highlights.count(),2)
        assert.ok(await highlights.evaluateAll(words=>words.every(word=>
          word.offsetHeight<=parseFloat(getComputedStyle(word).lineHeight)&&
          getComputedStyle(word).fontSize===getComputedStyle(word.parentElement).fontSize)))
      }
      await page.setViewportSize(viewport)
    }
    assert.deepEqual(await benefits.allTextContents(),[
      'This download uses 0 credits','Up to 20 more videos (30s each)','Pay once. Credits never expire.',
    ])
    assert.ok(await refund.isHidden())
    await checkUnlockLayout()
    await unlockDialog.getByText('Refund details',{exact:true}).click()
    await refund.waitFor()
    assert.match(await refund.innerText(),/future downloads of this video will include a watermark/)
    await page.keyboard.press('Escape')
    await unlockVideo.click()
    await checkout.waitFor()
    assert.ok(await refund.isHidden())
    assert.equal(await unlockDialog.locator('a').count(),0)
    const checkoutCalls=[]
    const failFirst=Promise.withResolvers()
    await page.evaluate(()=>{window.a7s=()=> 'a'.repeat(32)})
    await page.route('**/api/commerce/checkout', async route=>{
      const req=route.request()
      checkoutCalls.push({body:req.postDataJSON(),headers:req.headers(),method:req.method()})
      if(checkoutCalls.length===1){
        await failFirst.promise
        return route.fulfill({status:503,json:{error:'provider_unavailable'}})
      }
      return route.fulfill({json:{order:'offline-order',url:stripeUrl}})
    })
    const originals=[]
    page.on('request',req=>{if(req.url().endsWith('/original?download=1'))originals.push(req.url())})
    const studioUrl=page.url()
    const [pending]=await Promise.all([page.waitForEvent('popup'),checkout.click()])
    await button('Opening Stripe…').waitFor()
    assert.ok(await button('Opening Stripe…').isDisabled())
    const closed=pending.waitForEvent('close')
    failFirst.resolve()
    await closed
    await unlockDialog.getByRole('alert').waitFor()
    assert.equal(await page.evaluate(()=>localStorage.getItem('unlock-animation:lab:1')),null)
    assert.equal(checkoutCalls.length,1)
    assert.equal(checkoutCalls[0].method,'POST')
    assert.equal(checkoutCalls[0].headers['x-account-scope'],'lab:1')
    assert.equal(checkoutCalls[0].headers['x-account-session'],'offline-session')
    const {key:checkoutKey,...checkoutParams}=checkoutCalls[0].body
    assert.match(checkoutKey,/^[0-9a-f]{64}$/)
    assert.deepEqual(checkoutParams,{sku:'stickman-6600',language:'en',a7sVisitorId:'a'.repeat(32)})
    const [payTab]=await Promise.all([page.waitForEvent('popup'),checkout.click()])
    try {
      await payTab.waitForURL(stripeUrl)
      assert.equal(await payTab.evaluate(()=>window.opener===null),true)
      assert.deepEqual(navigations,[stripeUrl])
      assert.equal(page.url(),studioUrl)
      assert.equal(checkoutCalls.length,2)
      assert.deepEqual(checkoutCalls[1].body,checkoutCalls[0].body)
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('unlock-animation:lab:1')).id),job.id)
      assert.deepEqual(originals,[])
      await payTab.goto(returnUrl)
      const marker=await payTab.evaluate(()=>JSON.parse(sessionStorage.getItem('starter-checkout:return')))
      assert.equal(marker.order,'offline-order')
      assert.equal(marker.view,'offline-session:lab:1:owner')
    } finally {await payTab.close()}
    tasks.trial=false
    tasks.balance=6600
    await update({...finished,watermarked:true})
    await page.locator('.sm-credits b').getByText('6,600').waitFor()
    assert.deepEqual(originals,[])
    await unlockVideo.waitFor()
    const [cleanFile]=await Promise.all([page.waitForEvent('download'),update({...finished,watermarked:false})])
    assert.equal(cleanFile.suggestedFilename(),'animation-original.mp4')
    assert.equal(await cleanFile.failure(),null)
    assert.notEqual(await page.locator('.an-grid video').getAttribute('src'),markedSource)
    assert.equal(await unlockVideo.count(),0)
    assert.deepEqual(originals,[origin+'/api/stickman/animation/'+job.id+'/original?download=1'])
    await menu('My work').click()
    await page.locator('.an-quote').filter({hasText:job.title}).locator('.an-cover').click()
    await page.locator('.an-quote').filter({hasText:job.title}).getByText('Download video').waitFor()
    assert.equal(originals.length,1)
    await update({...finished,watermarked:true})
    await unlockVideo.waitFor()
    await button('Language').click()
    await button('中文').click()
    await button('下载无水印视频').click()
    await button('解锁并下载').waitFor()
    assert.deepEqual(await benefits.allTextContents(),[
      '直接下载原片，不扣积分','最多再做 20 条 30 秒动画','一次性购买，积分永久有效',
    ])
    await checkUnlockLayout()
    assert.ok(await refund.isHidden())
    await unlockDialog.getByText('退款说明',{exact:true}).click()
    await refund.waitFor()
    assert.match(await refund.innerText(),/再次下载这条视频时会带水印/)
    await page.keyboard.press('Escape')
    await menu('下载带水印视频').waitFor()

    // A refunded pack needs a fresh order. If pop-ups are blocked, still go straight to Stripe.
    reads['/api/commerce/billing'].orders=[{id:'offline-order',status:'refunded'}]
    await page.evaluate(()=>{window.open=()=>null})
    await page.route(stripeUrl,route=>route.fulfill({contentType:'text/html',body:'Offline checkout'}))
    await button('下载无水印视频').click()
    await Promise.all([page.waitForURL(stripeUrl),button('解锁并下载').click()])
    assert.equal(checkoutCalls.length,3)
    assert.equal(checkoutCalls[2].body.language,'zh')
    assert.notEqual(checkoutCalls[2].body.key,checkoutKey)
    assert.equal(originals.length,1)
  }
  assert.deepEqual(errors, [])
  console.log('Edge: creation, current job, refresh, versions, works, playback, download, reuse, credits and resume OK')
} finally {
  await browser.close()
  if(server)await server.close()
}
