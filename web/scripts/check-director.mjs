// Offline fixtures only. No API keys or network access needed.
import assert from 'node:assert/strict'
import {readFile,readdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {requestPlan,validateBeats,validateGloss} from '../src/stickman/director.ts'

assert.deepEqual(validateGloss({lines:{1:'she left',0:'This morning'}},2),['This morning','she left'])
for(const lines of [{0:'One',2:'Three'},{0:'One'},{0:'One',1:'Two',2:'Extra'}]){
 assert.throws(()=>validateGloss({lines},2),/invalid_gloss/)
}
assert.deepEqual(validateGloss({lines:['She said:', 'It’s $18.35', 'Wait…', '£12!']},4),
 ['She said', "It's 18.35 dollars", 'Wait...', '12 pounds!'])
for(const lines of [['bad:code'],['https://example.org'],['$foo'],['<div>'],['one','two'],['-'],[''],[42]]){
 assert.throws(()=>validateGloss({lines},1),/invalid_gloss/)
}

const config={STICKMAN_LLM_ENABLED:'true',STICKMAN_LLM_API_KEY:'test-placeholder-only',
  STICKMAN_LLM_MODEL:'deepseek-flash',STICKMAN_LLM_BASE_URL:'https://api.deepseek.com'}
const dir='../verification/semantic/requests/'
let calls=0
for(const filename of (await readdir(dir)).filter(f=>f.endsWith('.json'))){
  const r=JSON.parse(await readFile(dir+filename,'utf8'))
  const text=(await readFile('../verification/scripts/'+filename.slice(0,-5)+'.txt','utf8')).trim()
  // Ten-key archived responses still load. Live requests require all roles.
  assert.deepEqual(validateBeats({beats:r.beats},text.split(/\s+/).length),r.beats)
  const modern=r.beats.map(b=>({...b,actor:'lead',recipient:'none',mode:'narration'}))
  assert.equal(createHash('sha256').update(text).digest('hex'),r.hash)
  const fake=async (url,args)=>{
    calls++
    assert.equal(url,config.STICKMAN_LLM_BASE_URL+'/chat/completions')
    assert.equal(args.redirect,'error')
    const data=JSON.parse(args.body)
    const {words}=JSON.parse(data.messages[1].content)
    assert.deepEqual(words,text.split(/\s+/).map((x,i)=>[i,x]))
    assert(!args.body.includes('test-placeholder-only'))
    return Response.json({choices:[{message:{content:JSON.stringify({beats:modern})}}]})
  }
  const plan=await requestPlan(config,text,fake)
  assert.deepEqual(plan.beats,modern)
  const cast=r.beats.map(b=>({...b,actor:'guest',recipient:'lead',mode:'dialogue'}))
  assert.deepEqual(validateBeats({beats:cast},text.split(/\s+/).length),cast)
  for(const change of [{actor:'other'},{recipient:'guest'},{actor:'both'},{mode:'unknown'},{role:'speaker'}]){
    const beats=structuredClone(cast)
    Object.assign(beats[0],change)
    assert.throws(()=>validateBeats({beats},text.split(/\s+/).length))
  }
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
