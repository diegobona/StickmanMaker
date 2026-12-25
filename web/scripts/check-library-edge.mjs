// Temporary workerd/D1/R2 for writes. Only read-only requests and local sign-in reach the preview.
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFile, mkdir } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fixture } from '../commerce/tests/fixture.ts'
import catalog from '../renderer/story/cast.json' with { type: 'json' }
const requireFromVite = createRequire(import.meta.resolve('vite'))
const { Miniflare, convertV4MiniflareOptions } = requireFromVite('miniflare')
const { build } = requireFromVite('esbuild')
const worker = `
import {library} from './src/stickman/library.ts'
import {model,size,endpoint} from './src/stickman/images.ts'
export default {async fetch(req,bindings){
 const owner=req.headers.get('test-owner')??'a'
 const scope={accountId:owner,userId:'test-'+owner,credential:'credential-'+owner,scopeVersion:0,
   kind:'personal',role:'owner',source:'session'}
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
  'color=olive:size=941x1672',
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
  const local = fixture()
  local.sqlite.exec(await readFile('commerce/migrations/0019_character_library.sql', 'utf8'))
  const objects = local.sqlite
    .prepare(
      "SELECT type,sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%'",
    )
    .all()
  for (const type of ['table', 'index', 'view', 'trigger'])
    for (const object of objects.filter((row) => row.type === type)) await db.prepare(object.sql).run()
  local.sqlite.close()
  for (const statement of [
    'CREATE TABLE calls(x INTEGER)',
    "INSERT INTO starter_users(id,login_hash) VALUES ('test-a','local-a'),('test-b','local-b'),('test-c','local-c'),('test-d','local-d')",
    "INSERT INTO starter_accounts(id,kind,personal_user) VALUES ('a','personal','test-a'),('b','personal','test-b'),('c','personal','test-c'),('d','personal','test-d')",
    "INSERT INTO starter_members(account_id,user_id,role) VALUES ('a','test-a','owner'),('b','test-b','owner'),('c','test-c','owner'),('d','test-d','owner')",
    `INSERT INTO starter_sessions(token_hash,user_id,account_id,revision,expires) VALUES
      ('credential-a','test-a','a',0,unixepoch()+3600),
      ('credential-b','test-b','b',0,unixepoch()+3600),
      ('credential-c','test-c','c',0,unixepoch()+3600),
      ('credential-d','test-d','d',0,unixepoch()+3600)`,
    `INSERT INTO starter_orders(id,account_id,buyer_id,request_key,provider,environment,sku,
      product_ref,kind,units,minor_amount,currency,status,created)
      VALUES('order-d','d','test-d','paid-d','stripe','test','stickman-6600','price-d','pack',6600,990,'USD','paid',unixepoch())`,
    `INSERT INTO starter_charges(id,order_id,provider,environment,payment_ref,cycle_ref,
      minor_amount,currency,units) VALUES('charge-d','order-d','stripe','test','payment-d','one',990,'USD',6600)`,
    'INSERT INTO starter_credit_batches(id,account_id,units,starts) VALUES(\'charge-d\',\'d\',6600,unixepoch())',
  ]) await db.prepare(statement).run()
  const sandbox = await mf.ready
  const errors = [],
    actions = []
  let browserOwner = 'a'
  const reads = {
    '/api/commerce/entitlements': { units: 900 },
    '/api/commerce/billing': {
      products: [{ sku: 'stickman-6600', kind: 'pack', currency: 'USD', amount: 990, units: 6600, available: false }],
    },
    '/api/commerce/status': { status: 'local' },
    '/api/commerce/account': { accountId: 'lab', scopeVersion: '1' },
    '/api/stickman/balance': { voice: 'af_heart', seconds: 900, fast: true, localPlanner: false },
    '/api/stickman/projects': [],
    '/api/stickman/characters': { version: 1, spec: catalog.defaults },
  }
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
          'test-owner': browserOwner,
          'content-type': r.headers()['content-type'] ?? '',
          'idempotency-key': r.headers()['idempotency-key'] ?? '',
        },
      })
      const body = Buffer.from(await data.arrayBuffer())
      if (!data.ok) console.log('role API', data.status, body.toString().slice(0, 120))
      return route.fulfill({ status: data.status, contentType: data.headers.get('content-type'), body })
    }
    if (u.pathname === '/api/commerce/local-sign-in') return route.fulfill({ json: {} })
    if (reads[u.pathname]) return route.fulfill({ json: reads[u.pathname] })
    if (r.method() === 'GET') return route.continue()
    actions.push(u.pathname)
    return route.abort()
  })
  const btn = (name) => page.getByRole('button', { name, exact: true })
  const top = (name) => page.getByRole('link', { name, exact: true })
  const role = '木禾'
  const callCount = async () => Number((await db.prepare('SELECT count(*) AS n FROM calls').first()).n)
  try {
    await page.goto(origin + '/?lang=zh', { waitUntil: 'domcontentloaded' })
    const localAccount = btn('使用本地测试账户')
    if (await localAccount.count()) await localAccount.click()
    await top('角色库').click()
    await page.locator('.rl-list img').last().waitFor()
    assert.equal(await page.locator('.rl-list img').count(), 32)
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
    await top('角色库').click()
    await btn('我的定制角色').click()
    await page.getByAltText(role + ' 标准形象').waitFor()
    await page.locator('.rl-page').screenshot({ path: out + 'mine.png' })
    await btn('＋ 创建角色').click()
    await name.fill('林影')
    await btn('AI 生成').click()
    await page.getByLabel('描述外形').fill('黑发，短外套，白色围巾。')
    assert.equal(await callCount(), 0)
    await page.locator('.rl-dialog').screenshot({ path: out + 'ai.png' })
    await page.getByRole('button', { name: /免费生成/ }).click()
    await page.getByAltText('待保存的角色预览').waitFor()
    assert.equal(await callCount(), 1)
    await page.getByRole('button', { name: /重新生成 ·/ }).click()
    await page.getByRole('button', { name: '免费次数已用完', exact: true }).waitFor()
    await btn('保存角色').click()
    await page.getByAltText('林影 标准形象').waitFor()
    assert.equal(await callCount(), 2)
    assert.deepEqual(errors.filter((message) => !message.startsWith('Switched to client rendering')), [])
    assert.deepEqual(actions, [])

    // English unpaid UI: credit-only pricing, localized copy, live quota refresh.
    browserOwner = 'c'
    await page.goto(origin + '/?lang=en', { waitUntil: 'domcontentloaded' })
    const localLogin = page.getByRole('button', { name: 'Use local test account', exact: true })
    if (await localLogin.count()) await localLogin.click()
    await top('Characters').click()
    await btn('My characters').click()
    await btn('＋ New character').click()
    const englishDialog = page.locator('.rl-dialog')
    await englishDialog.getByRole('button', { name: 'Choose file', exact: true }).waitFor()
    await englishDialog.getByText('No file chosen', { exact: true }).waitFor()
    assert.equal(await englishDialog.locator('input[type=file]:visible').count(), 0)
    let copy = await englishDialog.innerText()
    assert.doesNotMatch(copy, /[\u3400-\u9fff]/)
    await englishDialog.screenshot({ path: out + 'upload-en.png' })
    await englishDialog.locator('input[type=file]').setInputFiles('public/characters/v1/teacher.png')
    await page.getByAltText('Character preview').waitFor()
    await englishDialog.getByText('teacher.png', { exact: true }).waitFor()
    await btn('AI-generated').click()
    await page.getByLabel('Appearance', { exact: true }).fill('A detective with a brown hat.')
    const firstFree = page.getByRole('button', { name: 'Generate free · 2 free uses left', exact: true })
    await firstFree.waitFor()
    assert.equal(await firstFree.isEnabled(), true)
    await firstFree.click()
    await page.getByAltText('Character preview').waitFor()
    await page.getByRole('button', { name: 'Regenerate · 1 free use left', exact: true }).waitFor()
    copy = await englishDialog.innerText()
    assert.doesNotMatch(copy, /[\u3400-\u9fff]/)
    assert.doesNotMatch(copy, /[¥￥$]|USD|RMB/)
    await page.getByRole('button', { name: 'Regenerate · 1 free use left', exact: true }).click()
    const usedUp = page.getByRole('button', { name: 'Free generations used up', exact: true })
    await usedUp.waitFor()
    assert.equal(await usedUp.isDisabled(), true)
    await englishDialog.getByRole('link', { name: 'Buy a credit pack', exact: true }).waitFor()
    copy = await englishDialog.innerText()
    assert.doesNotMatch(copy, /[\u3400-\u9fff]/)
    assert.doesNotMatch(copy, /[¥￥$]|USD|RMB/)
    await englishDialog.screenshot({ path: out + 'ai-en.png' })

    // A purchased pack always shows the paid credit price and no vendor cost.
    browserOwner = 'd'
    await page.goto(origin + '/?lang=en', { waitUntil: 'domcontentloaded' })
    await top('Characters').click()
    await btn('My characters').click()
    await btn('＋ New character').click()
    await btn('AI-generated').click()
    await page.getByLabel('Appearance', { exact: true }).fill('A paid character.')
    const paidButton = page.getByRole('button', { name: 'Create image · 7 credits', exact: true })
    await paidButton.waitFor()
    assert.equal(await paidButton.isEnabled(), true)
    const paidDialog = page.locator('.rl-dialog')
    await paidDialog.getByText('Each new character image costs 7 credits. Saving a character is free.', { exact: true }).waitFor()
    copy = await paidDialog.innerText()
    assert.doesNotMatch(copy, /[\u3400-\u9fff]/)
    assert.doesNotMatch(copy, /[¥￥$]|USD|RMB/)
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
  const beforePreview = await callCount()
  const preview = () =>
    fetch(new URL('/generate', sandbox), {
      method: 'POST',
      headers: { 'test-owner': 'b', 'Idempotency-Key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ description: '深色圆帽' }),
    })
  const firstPreview = await preview()
  assert.equal(firstPreview.status, 200, await firstPreview.clone().text())
  assert.equal((await preview()).status, 200)
  assert.equal(await callCount(), beforePreview + 1)
  console.log(
    'OK Edge library: upload, free AI previews, live quota labels, English copy, account isolation and idempotency',
  )
} finally {
  await edge.close()
  await mf.dispose()
}
