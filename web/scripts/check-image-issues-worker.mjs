// Isolated Worker + D1 + R2. Nothing leaves the process except the loopback client.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
const viaVite = createRequire(import.meta.resolve('vite'))
const { Miniflare, convertV4MiniflareOptions } = viaVite('miniflare')
const { build } = viaVite('esbuild')
const worker = `
import {guided} from './src/stickman/guided.ts'
import {endpoint,model,size} from './src/stickman/images.ts'
import {ImageFailure} from './src/stickman/imageDiagnostics.ts'
let calls=0
export default {async fetch(req,b){
 const scope={accountId:'lab',userId:'tester'}
 const env={STICKMAN_LLM_ENABLED:'true',STICKMAN_LLM_MODEL:'deepseek-flash',STICKMAN_LLM_BASE_URL:'https://api.deepseek.com',STICKMAN_LLM_API_KEY:'offline',
 STICKMAN_IMAGE_ENABLED:'true',STICKMAN_IMAGE_BASE_URL:endpoint,STICKMAN_IMAGE_API_KEY:'offline',STICKMAN_IMAGE_MODEL:model,STICKMAN_IMAGE_SIZE:size,STICKMAN_VIDEO_ENABLED:'true',STICKMAN_VIDEO_API_KEY:'offline'}
 try {
   return await guided({scope,db:b.DB,bucket:b.BUCKET,env,send:async()=>{
    calls++
    return Response.json({error:{type:'invalid_request_error',code:'invalid_size',message:'PRIVATE_BODY',param:'size'}},{status:400,headers:{'x-oneapi-request-id':'req-local-812'}})
   }},'frame',req)
 }catch(e){
   return Response.json({known:e instanceof ImageFailure,code:e.code,request:e.evidence?.request,calls},{status:e.status||500})
 }
}}`
const result = await build({
  bundle: true,
  stdin: { contents: worker, resolveDir: process.cwd() },
  format: 'esm',
  write: false,
})
const mf = new Miniflare(
  await convertV4MiniflareOptions({
    workers: [
      {
        name: 'image-failure',
        modules: [{ type: 'ESModule', path: 'main.mjs', contents: result.outputFiles[0].text }],
        compatibilityDate: '2026-06-01',
        d1Databases: ['DB'],
        r2Buckets: ['BUCKET'],
      },
    ],
  }),
)
try {
  const db = await mf.getD1Database('DB')
  const bucket = await mf.getR2Bucket('BUCKET')
  const schema = await readFile('commerce/migrations/0018_guided.sql', 'utf8')
  await db.exec(
    "CREATE TABLE starter_accounts(id TEXT PRIMARY KEY); INSERT INTO starter_accounts VALUES ('lab')",
  )
  await db.prepare(schema.slice(schema.indexOf('CREATE TABLE IF NOT EXISTS sm_guided'))).run()
  const id = crypto.randomUUID(),
    key = crypto.randomUUID()
  await db
    .prepare(
      "INSERT INTO sm_guided(account_id,actor,id,kind,hash,status) VALUES ('lab','tester',?,'board','blank','ready')",
    )
    .bind(id)
    .run()
  await bucket.put(
    'accounts/lab/guided/' + id + '/data.json',
    JSON.stringify({ id, people: {}, shots: [{}], world: 'evening' }),
  )
  const url = await mf.ready
  for (let i = 0; i < 2; i++) {
    const response = await fetch(new URL('/frame', url), {
      method: 'POST',
      body: JSON.stringify({ id, index: 0, cast: [], frame: 'PRIVATE_SCENE' }),
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    })
    assert.deepEqual(await response.json(), {
      known: true,
      code: 'image_parameter',
      request: 'req-local-812',
      calls: 1,
    })
    assert.equal(response.status, 422)
  }
  const report = await (await bucket.get('accounts/lab/guided/' + key + '/image-report.json')).json()
  assert.equal(report.field, 'size')
  assert.equal(report.providerCode, 'invalid_size')
  assert.equal(report.shot, 1)
  assert(!JSON.stringify(report).includes('PRIVATE_'))
  console.log(
    'PASS isolated workerd: provider 400 to local 422, D1 replay, readable R2 diagnostics, one mock generation.',
  )
} finally {
  await mf.dispose()
}
