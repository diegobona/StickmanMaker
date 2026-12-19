// Deterministic wire fixtures. Pipe --fixture to verification/director-contract/check.py.
import assert from 'node:assert/strict'
import {choices,contract,readBeats,validateBeats} from '../src/stickman/storyboard.ts'
import {requestPlan} from '../src/stickman/director.ts'

const text='I hold my guitar. I open a box. I read a book.'
const baseline=['guitar','box','book'].map((object,i)=>({...contract.example,start:4*i,cue:4*i+1,
  ref:4*i+3,object,action:['hold','open','read'][i],camera:['wide','medium','close'][i]}))
const env={STICKMAN_LLM_ENABLED:'true',STICKMAN_LLM_MODEL:'deepseek-flash',
  STICKMAN_LLM_BASE_URL:'https://api.deepseek.com',STICKMAN_LLM_API_KEY:'offline'}
let calls=0
async function invoke(value,script=text) {
  const before=calls
  const plan=await requestPlan(env,script,async(_,opts)=>{
    calls++
    const system=JSON.parse(opts.body).messages[0].content
    if(script===text) for (const key of ['example','recipients','catalogEnums']) {
      assert(system.includes(JSON.stringify(key==='catalogEnums'?choices:contract[key])))
    }
    return Response.json({choices:[{message:{content:JSON.stringify(value)}}]})
  })
  assert.equal(calls,before+1)
  return plan
}
const ok=await invoke({beats:baseline})
assert.deepEqual(ok.beats,baseline)
const mutate=(index,patch)=>baseline.map((v,i)=>i===index?{...v,...patch}:v)
const partial=await invoke({beats:mutate(1,{actor:'both',recipient:'guest',action:'invented'})})
assert.deepEqual(partial.validation.local,[1])
assert.deepEqual(partial.validation.issues.map(x=>x.field),['action','recipient'])
assert.equal(partial.validation.strategy,'partial')
assert.deepEqual(partial.beats[0],baseline[0])
assert.deepEqual(partial.beats[2],baseline[2])
assert.equal(partial.beats[1].local,true)
assert(!JSON.stringify(partial).includes('invented'))
assert.throws(()=>validateBeats({beats:partial.beats},12))
for (const k of Object.keys(choices)) {
  const r=await invoke({beats:mutate(2,{[k]:'other'})})
  assert.deepEqual(r.validation.issues,[{field:k,reason:'unknown_choice',index:2}])
  assert.deepEqual(r.validation.local,[2])
}
for(const patch of [{start:'4'},{start:0},{start:4.5},{start:8},{cue:3},{cue:8},{ref:-2},{ref:9},
  {ref:-1},{ref:true},{object:''},{object:'URL://bad'},{object:'a'.repeat(41)},{action:null},
  {actor:['lead']},{recipient:undefined},{untrustedKey:true},{local:true}]) {
  const r=await invoke({beats:mutate(1,patch)})
  assert.equal(r.validation.strategy,'local')
  // A repeated boundary is detected at the second occurrence.
  assert.equal(r.validation.issues[0].index,patch.start===8?2:1)
  assert(!r.beats && !JSON.stringify(r).includes('untrustedKey'))
}
for(const index of [1,2]) {
  const beats=mutate(index,{mode:'other'})
  beats[2]={...beats[2],object:'box',ref:7}
  const r=await invoke({beats})
  assert(!r.beats && r.validation.issues.at(-1).reason==='linked_fallback')
}
const independent=mutate(1,{expression:'other'})
independent[2]={...independent[2],object:'guitar',ref:3}
assert.deepEqual((await invoke({beats:independent})).validation.local,[1])
for(const input of [null,[],{beats:baseline,extra:false},{beats:[]},{beats:Array(25).fill({})},
  {beats:baseline.map(b=>({...b,mode:'other'}))},{beats:baseline.map(({actor,recipient,mode,...rest})=>rest)}]){
  assert.equal((await invoke(input)).validation.strategy,'local')
}
assert.throws(()=>readBeats({beats:baseline},NaN))
for(const lines of [['Stop','Go'],{0:'Stop',2:'Go'},{0:'Stop',1:42},{0:'Stop',1:'$bad'},
  {0:'Stop',1:'Go',2:'Extra'},{0:'Go '.repeat(90),1:'Go '.repeat(71)}]) {
  const r=await invoke({lines},'停下来。出发。')
  assert(!r.lines && r.validation.strategy==='rejected')
}
const zh=await invoke({lines:{1:'Go!',0:'Wait.'}},'等一等。出发。')
assert.deepEqual(zh.lines,['Wait.','Go!'])
if(process.argv.includes('--fixture')) console.log(JSON.stringify({text,ok,partial,zh}))
else console.log('PASS',calls,'offline responses, one call each. Contract, typed offsets, isolated fallback, linked refs, Mandarin indices.')
