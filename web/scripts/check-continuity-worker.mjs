// Isolated workerd storage. No credentials or external services.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
const viaVite = createRequire(import.meta.resolve('vite'))
const { Miniflare, convertV4MiniflareOptions } = viaVite('miniflare')
const { build } = viaVite('esbuild')
const worker = `
import {library} from './src/stickman/library.ts'
import {localPortrait} from './src/stickman/portraitVision.ts'
export default {async fetch(req,b){
 const scope={accountId:"fixture",userId:"reader"}
 try{
  return await library({scope,db:b.DB,bucket:b.BUCKET,env:{},vision:async image=>{try{return await localPortrait(image)}catch(e){console.error('vision',e.message);throw e}}},new URL(req.url).pathname.slice(1),req)
 }catch(e){return Response.json({error:e.code??e.message},{status:500})}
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
        name: 'vision',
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
  await db.exec(
    "CREATE TABLE starter_accounts(id TEXT PRIMARY KEY);INSERT INTO starter_accounts VALUES ('fixture')",
  )
  const schema = await readFile('commerce/migrations/0019_character_library.sql', 'utf8')
  for (const sql of schema
    .replace(/^--.*$/gm, '')
    .split(';')
    .filter((s) => s.trim()))
    await db.prepare(sql).run()
  const url = await mf.ready
  const form = new FormData()
  form.set('name', '试穿样图')
  form.set('origin', 'upload')
  form.set(
    'image',
    new Blob([await readFile('public/characters/v1/boss.png')], { type: 'image/png' }),
    'look.png',
  )
  const now = Date.now()
  const saved = await (
    await fetch(new URL('/save', url), {
      method: 'POST',
      body: form,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    })
  ).json()
  if (!saved.traits) console.log('save returned', saved.error ?? 'unavailable')
  assert.equal(saved.traits, 'vision')
  const notes = await (await fetch(new URL('/traits/' + saved.id, url))).json()
  assert.equal(notes.description, saved.design)
  console.log('PASS workerd + D1 + R2 + loopback model', Date.now() - now, notes.description)
} finally {
  await mf.dispose()
}
