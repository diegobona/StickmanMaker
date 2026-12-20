// Offline contract tests. No environment files and no real requests.
import assert from 'node:assert/strict'
import {narrate,validateNarration,reviewLength,rewriteNarration} from '../src/stickman/narrated.ts'
const env={STICKMAN_LLM_ENABLED:'true',STICKMAN_LLM_BASE_URL:'https://api.deepseek.com',
  STICKMAN_LLM_MODEL:'deepseek-flash',STICKMAN_LLM_API_KEY:'fake'}
const brief='测试输入'
const fake=(result,inspect=()=>{})=>async(url,options)=>{
  assert.equal(url,'https://api.deepseek.com/chat/completions')
  const payload=JSON.parse(options.body)
  assert.match(payload.messages[0].content,/json/i)
  inspect(JSON.parse(payload.messages[1].content))
  return Response.json({choices:[{message:{content:JSON.stringify(result)}}]})
}
globalThis.fetch=()=>{throw Error('network blocked')}
for(const duration of [15,30,45,60,75,90]){
  const n=Math.round(duration/7)
  const shots=Array.from({length:n},(_,i)=>({
    line:'字'.repeat(Math.round(duration*4/n))+'。',cast:i%2?[]:['ajie'],frame:'scene '+i,motion:'pan'}))
  const raw={mood:'bright',world:'test',shots}
  const request=await narrate(env,brief,duration,fake(raw,data=>assert.equal(data.brief,brief)))
  assert.deepEqual(request.parse(),{duration,...raw})
  const validate=items=>validateNarration({...raw,shots:items},duration,n)
  assert.throws(()=>validate(shots.slice(1)),/structure/)
  assert.throws(()=>validate(shots.map(s=>({...s,line:'字'.repeat(12)}))),/length/)
  assert.throws(()=>validate(shots.map(s=>({...s,cast:['missing']}))),/beat/)
  assert.throws(()=>validate(shots.map(s=>({...s,line:'not Mandarin'}))),/spoken/)
  await reviewLength(env,brief,raw,duration,fake({},data=>assert.equal(data.lines.length,n)))
  globalThis.fetch=fake({},data=>assert.deepEqual(data.frames,shots.map(s=>s.frame)))
  await rewriteNarration(env,brief,raw,duration)
}
console.log('OK narrated contracts, lengths, roles, review and rewrite')

