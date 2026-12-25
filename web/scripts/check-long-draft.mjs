// Offline test of the container -> ticket -> receipt path. No provider or live database.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { draftFailure, withinLimit } from '../src/stickman/draftLimits.ts'
const hooks=registerHooks({
  resolve(specifier,context,next){
    return specifier==='cloudflare:workers'
      ? {shortCircuit:true,url:'data:text/javascript,export class DurableObject {}'}
      : next(specifier,context)
  }
})
const {Studio}=await import('./animation-live/worker.ts')
hooks.deregister()
const studio=new Studio()
const records=new Map()
const token=crypto.randomUUID()
const job={kind:'draft',job:token,units:0,hash:'example'}
const op={job:token,token,root:'offline/',sent:true,boot:'test',failures:0}
const failure={reason:'script_too_long',actual:8001}
const box={fetch:async path=>{
  if(path==='https://render/stop')return Response.json({})
  assert.equal(path,'https://render/state')
  return Response.json({boot:'test',phase:'failed',failure:{...failure,private:'redacted'}})
}}
studio.env={BOX:{idFromName:n=>n,get:()=>box},ARCHIVE:{async delete(){}}}
studio.ctx={storage:{
  get:k=>records.get(k),
  transaction:fn=>fn({put:(k,v)=>records.set(k,v),delete:k=>records.delete(k)})
}}
await studio.advance(op,job)
const stored=records.get('ticket:'+token)
assert.equal(stored.result,'released')
assert.deepEqual(stored.failure,failure)
const read=await studio.fetch(new Request('https://animation.internal/commerce/'+token+'/draft',{headers:{'x-owner':'offline'}}))
assert.equal(read.status,422)
assert.deepEqual(await read.json(),{failedDraft:failure})
const replay=await studio.admit('offline',op.root,'commerce/0/draft',token,'{}',job.hash)
assert.equal(replay.status,422)
assert.deepEqual(await replay.json(),{failedDraft:failure})
assert.deepEqual(draftFailure({reason:'arbitrary provider text',actual:123}),{reason:'unknown'})
assert.ok(withinLimit('🌍'.repeat(8000),8000))
assert.ok(!withinLimit('🌍'.repeat(8001),8000))
console.log('Offline receipt, replay, redaction and Unicode limits OK')
