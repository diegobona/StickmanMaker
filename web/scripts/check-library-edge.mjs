// Temporary workerd/D1/R2 for writes. Only read-only requests and local sign-in reach the preview.
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFile, mkdir } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
const requireFromVite = createRequire(import.meta.resolve('vite'))
const { Miniflare, convertV4MiniflareOptions } = requireFromVite('miniflare')
const { build } = requireFromVite('esbuild')
const worker = `
import {library} from './src/stickman/library.ts'
import {model,size,endpoint} from './src/stickman/images.ts'
export default {async fetch(req,bindings){
 const scope={accountId:req.headers.get('test-owner')??'a',userId:'test'}
 const env={STICKMAN_IMAGE_API_KEY:'test',STICKMAN_IMAGE_ENABLED:'true',STICKMAN_IMAGE_BASE_URL:endpoint,STICKMAN_IMAGE_MODEL:model,STICKMAN_IMAGE_SIZE:size}
 const mock=async(url,init)=>{
   if(url!==endpoint+'/images/generations'||!JSON.parse(init.body).prompt.includes('stick figure'))throw Error('unexpected call')
   await bindings.DB.prepare('INSERT INTO calls VALUES(1)').run()
   return Response.json({data:[{b64_json:bindings.PNG}]})
 }
 try{return await library({scope,db:bindings.DB,bucket:bindings.BUCKET,env},new URL(req.url).pathname.slice(1),req,mock)}
 catch(e){return Response.json({error:e.code??e.message},{status:e.status??500})}
}}`
const result = await build({
  bundle: true,
  stdin: { contents: worker, resolveDir: process.cwd() },
  format: 'esm',
  write: false,
})
const png = execFileSync('ffmpeg', [
  '-v',
  'error',
  '-f',
  'lavfi',
  '-i',
  'color=olive:size=942x1672',
  '-frames:v',
  '1',
  '-c:v',
  'png',
  '-f',
  'image2pipe',
  '-',
])
const mf = new Miniflare(
  await convertV4MiniflareOptions({
    workers: [
      {
        name: 'local',
        modules: [{ type: 'ESModule', path: 'main.mjs', contents: result.outputFiles[0].text }],
        compatibilityDate: '2026-06-01',
        d1Databases: ['DB'],
        r2Buckets: ['BUCKET'],
        bindings: { PNG: png.toString('base64') },
        outboundService: () => {
          throw Error('unexpected upstream')
        },
      },
    ],
  }),
)
const out = '../verification/library/'
await mkdir(out, { recursive: true })
const edge = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const db = await mf.getD1Database('DB')
  await db.exec(
    "CREATE TABLE starter_accounts(id TEXT PRIMARY KEY);INSERT INTO starter_accounts VALUES ('a'),('b');CREATE TABLE calls(x INTEGER)",
  )
  const schema = await readFile('commerce/migrations/0019_character_library.sql', 'utf8')
  for (const stmt of schema
    .replace(/^--.*$/gm, '')
    .split(';')
    .filter((s) => s.trim()))
    await db.prepare(stmt).run()
  const sandbox = await mf.ready
  const errors = [],
    actions = []
  const origin = 'http://127.0.0.1:5248'
  const page = await edge.newPage({ viewport: { width: 1360, height: 980 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(8500)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', async (route) => {
    const r = route.request(),
      u = new URL(r.url())
    if (u.origin !== origin) return route.abort()
    if (u.pathname.startsWith('/api/stickman/library')) {
      const url = new URL(u.pathname.slice('/api/stickman/library'.length) || '/', sandbox)
      const data = await fetch(url, {
        method: r.method(),
        body: r.postDataBuffer() ?? undefined,
        headers: {
          'content-type': r.headers()['content-type'] ?? '',
          'idempotency-key': r.headers()['idempotency-key'] ?? '',
        },
      })
      const body = Buffer.from(await data.arrayBuffer())
      if (!data.ok) console.log('role API', data.status, body.toString().slice(0, 120))
      return route.fulfill({ status: data.status, contentType: data.headers.get('content-type'), body })
    }
    if (r.method() === 'GET' || u.pathname === '/api/commerce/local-sign-in') return route.continue()
    actions.push(u.pathname)
    return route.abort()
  })
  const btn = (name) => page.getByRole('button', { name, exact: true })
  const option = (name) => page.getByRole('option', { name, exact: true })
  const story = page.locator('#story')
  const role = '木禾'
  const callCount = async () => Number((await db.prepare('SELECT count(*) AS n FROM calls').first()).n)
  try {
    await page.goto(origin, { waitUntil: 'domcontentloaded' })
    await btn('使用本地测试账户').click()
    await btn('角色库').click()
    await page.locator('.rl-list img').last().waitFor()
    assert.equal(await page.locator('.rl-list img').count(), 12)
    await page.locator('.rl-page').screenshot({ path: out + 'library.png' })
    await btn('我的定制角色').click()
    await btn('＋ 创建角色').click()
    const name = page.getByLabel('角色名称', { exact: true })
    await name.fill('小明')
    assert(await btn('保存角色').isDisabled())
    await name.fill(role)
    await page.getByLabel('选择角色图').setInputFiles('public/characters/v1/teacher.png')
    await page.getByAltText('待保存的角色预览').waitFor()
    await btn('保存角色').click()
    await page.getByAltText(role + ' 标准形象').waitFor()
    assert.equal(await callCount(), 0)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await btn('角色库').click()
    await btn('我的定制角色').click()
    await page.getByAltText(role + ' 标准形象').waitFor()
    await page.locator('.rl-page').screenshot({ path: out + 'mine.png' })
    await btn('分步创作').click()
    await story.fill('@')
    await btn('我的定制角色').click()
    await option(role).click()
    assert.equal(await story.inputValue(), '@木禾')
    await story.fill('@木禾和@木禾在收拾桌子。')
    await btn('替换角色木禾').click()
    await option('小美').click()
    assert.equal(await story.inputValue(), '@小美和@小美在收拾桌子。')
    await story.fill('请来帮忙')
    await story.press('Home')
    await story.press('ArrowRight')
    await btn('＋ 角色库').click()
    await btn('＋ 创建角色').click()
    await name.fill('林影')
    await btn('AI 生成').click()
    await page.getByLabel('描述外形').fill('黑发，短外套，白色围巾。')
    assert.equal(await callCount(), 0)
    await page.locator('.rl-dialog').screenshot({ path: out + 'ai.png' })
    await page.getByRole('button', { name: /生成形象/ }).click()
    await page.getByAltText('待保存的角色预览').waitFor()
    assert.equal(await callCount(), 1)
    await page.getByRole('button', { name: /重新生成 ·/ }).click()
    await btn('保存角色').click()
    await btn('替换角色林影').waitFor()
    assert.equal(await story.inputValue(), '请@林影来帮忙')
    assert.equal(await callCount(), 2)
    await btn('自由创作').click()
    const prompt = page.locator('#studio-prompt')
    await prompt.fill('@木')
    await option(role).click()
    assert.equal(await prompt.inputValue(), '@木禾')
    await btn('移除木禾').waitFor()
    await btn('分步创作').click()
    assert.equal(await story.inputValue(), '请@林影来帮忙')
    await page.setViewportSize({ width: 375, height: 812 })
    await btn('＋ 角色库').click()
    await btn('我的定制角色').click()
    await option(role).waitFor()
    await page.locator('.sm-mentions:visible').screenshot({ path: out + 'picker.png' })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await btn('角色库').click()
    await btn('我的定制角色').click()
    await page.getByLabel('搜索角色').fill(role)
    await btn('收起角色').click()
    await page.getByLabel('已收起').check()
    await btn('恢复角色').click()
    await page.getByLabel('已收起').uncheck()
    await page.getByAltText(role + ' 标准形象').waitFor()
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await btn('我的作品').click()
    await page.getByRole('heading', { name: '我的作品' }).waitFor()
    assert.deepEqual(errors, [])
    assert.deepEqual(actions, [])
  } catch (e) {
    console.log((await page.locator('body').innerText()).slice(0, 380))
    throw e
  }
  const other = { 'test-owner': 'b' }
  const list = async (headers) => (await (await fetch(sandbox, { headers })).json()).profiles
  assert.equal((await list(other)).length, 0)
  const first = (await list({})).find((p) => p.name === role)
  assert.equal((await fetch(new URL('/' + first.id, sandbox), { headers: other })).status, 404)
  const form = new FormData()
  form.set('name', role)
  form.set('origin', 'upload')
  form.set(
    'image',
    new File([await readFile('public/characters/v1/ajie.png')], 'test.png', { type: 'image/png' }),
  )
  const headers = { ...other, 'Idempotency-Key': crypto.randomUUID() }
  const save = () => fetch(new URL('/save', sandbox), { method: 'POST', headers, body: form })
  const second = await (await save()).json()
  assert(second.id && second.id !== first.id)
  assert.equal((await (await save()).json()).id, second.id)
  headers['Idempotency-Key'] = crypto.randomUUID()
  assert.equal((await save()).status, 409)
  assert.equal((await list(other)).length, 1)
  const key = crypto.randomUUID()
  const preview = () =>
    fetch(new URL('/generate', sandbox), {
      method: 'POST',
      headers: { 'Idempotency-Key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ description: '深色圆帽' }),
    })
  assert.equal((await preview()).status, 200)
  assert.equal((await preview()).status, 200)
  assert.equal(await callCount(), 3)
  console.log(
    'OK Edge library: upload, AI preview, redo, both pickers, inline insert, replacement, account isolation, archive and idempotency',
  )
} finally {
  await edge.close()
  await mf.dispose()
}
