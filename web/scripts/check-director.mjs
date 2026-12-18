// Offline fixtures only. No API keys or network access needed.
import assert from 'node:assert/strict'
import {readFile,readdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {requestPlan,validateBeats} from '../src/stickman/director.ts'

const config={STICKMAN_LLM_ENABLED:'true',STICKMAN_LLM_API_KEY:'test-placeholder-only',
  STICKMAN_LLM_MODEL:'deepseek-flash',STICKMAN_LLM_BASE_URL:'https://api.deepseek.com'}
const dir='../verification/semantic/requests/'
let calls=0
for(const filename of (await readdir(dir)).filter(f=>f.endsWith('.json'))){
  const r=JSON.parse(await readFile(dir+filename,'utf8'))
  const text=(await readFile('../verification/scripts/'+filename.slice(0,-5)+'.txt','utf8')).trim()
  assert.equal(createHash('sha256').update(text).digest('hex'),r.hash)
  const fake=async (url,args)=>{
    calls++
    assert.equal(url,config.STICKMAN_LLM_BASE_URL+'/chat/completions')
    assert.equal(args.redirect,'error')
    const data=JSON.parse(args.body)
    const {words}=JSON.parse(data.messages[1].content)
    assert.deepEqual(words,text.split(/\s+/).map((x,i)=>[i,x]))
    assert(!args.body.includes('test-placeholder-only'))
    return Response.json({choices:[{message:{content:JSON.stringify({beats:r.beats})}}]})
  }
  const plan=await requestPlan(config,text,fake)
  assert.deepEqual(plan.beats,r.beats)
  assert(!JSON.stringify(plan).includes('test-placeholder-only'))
  for(const change of [{ref:3000},{object:'evil.js'},{start:3},{action:'eval'},{cue:-1},{camera:[]},{url:'https://example.invalid'}]){
    const beats=structuredClone(r.beats)
    Object.assign(beats[0],change)
    assert.throws(()=>validateBeats({beats},text.split(/\s+/).length))
  }
}
assert.equal(calls,6)
const forbidden=async()=>{throw new Error('unexpected invocation')}
await assert.rejects(requestPlan({...config,STICKMAN_LLM_ENABLED:'false'},'a',forbidden),/not_enabled/)
await assert.rejects(requestPlan({...config,STICKMAN_LLM_BASE_URL:'http://localhost'},'a',forbidden),/invalid_provider/)
const bad=await requestPlan(config,'one',async()=>Response.json({choices:[{message:{content:'not JSON'}}]}))
assert.equal(bad.error,'invalid_json')
await assert.rejects(requestPlan(config,'a',async()=>new Response('',{status:429})),/provider_429/)
console.log('PASS: six recorded plans, word hashes, 42 mutations, disabled mode, origin guard, invalid JSON and rate limit. No outbound requests.')
