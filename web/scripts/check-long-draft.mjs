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
const {Studio,Render}=await import('./animation-live/worker.ts')
hooks.deregister()
const studio=new Studio()
const records=new Map()
const token=crypto.randomUUID()
const job={kind:'draft',job:token,units:0,hash:'example'}
const op={job:token,token,root:'offline/',sent:true,boot:'test',failures:0}
const failure={reason:'script_too_long',actual:8001}
const box={fetch:async (path,init)=>{
  if(path==='https://render/state')assert.equal(init.headers['X-Writer'],'1')
  if(path==='https://render/stop')return Response.json({})
  assert.equal(path,'https://render/state')
  return Response.json({boot:'test',phase:'failed',failure:{...failure,private:'redacted'}})
}}
const inputs = []
studio.env={BOX:{idFromName:n=>n,get:()=>box},ARCHIVE:{async delete(){},put:(_,raw)=>inputs.push(JSON.parse(raw))}}
studio.ctx={storage:{
  get:k=>records.get(k),
  transaction:fn=>fn({get:k=>records.get(k),put:(k,v)=>records.set(k,v),delete:k=>records.delete(k),setAlarm(){}})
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
const submitIdea = idea => studio.admit('offline',op.root,'commerce/30/draft',crypto.randomUUID(),JSON.stringify({idea}),job.hash)
const fullIdea = '历史'.repeat(1000)
assert.equal((await submitIdea(fullIdea + '!')).status,400)
assert.equal((await submitIdea('   ')).status,400)
assert.equal((await submitIdea(fullIdea)).status,202)
assert.deepEqual(inputs,[{idea:fullIdea}])
assert.deepEqual(draftFailure({reason:'arbitrary provider text',actual:123}),{reason:'unknown'})
assert.ok(withinLimit('🌍'.repeat(8000),8000))
assert.ok(!withinLimit('🌍'.repeat(8001),8000))
for (const writing of [true,false]) {
  const render=new Render()
  render.env={STUDIO_KEY:'film-only',DEEPSEEK_API_KEY:'writer-only'}
  let boot
  render.ctx={container:{
    running:false, start:opts=>{boot=opts.env}, setInactivityTimeout:async()=>{},
    getTcpPort:()=>({fetch:async()=>Response.json({phase:'ready'})})
  }}
  await render.fetch(new Request('https://render/state',{headers:writing?{'X-Writer':'1'}:{}}))
  assert.equal(boot.DEEPSEEK_API_KEY,writing?'writer-only':undefined)
  assert.equal(boot.STUDIO_KEY,'film-only')
}
console.log('Offline receipt, replay, redaction, Unicode limits and writer isolation OK')
