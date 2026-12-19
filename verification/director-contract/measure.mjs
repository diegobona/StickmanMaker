// Opt-in, one-shot run on the frozen C12 sample. No model input from argv.
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {parseEnv} from 'node:util'
import assert from 'node:assert/strict'
import {requestPlan} from '../../web/src/stickman/director.ts'

const file=s=>new URL(s,import.meta.url)
const hash=s=>createHash('sha256').update(s).digest('hex')
const raw=await readFile(file('../first-pass/stories.json'))
assert.equal(hash(raw),'c85137872f3d04520e9a21a0f8e6fd382da1e85423887aa4e0388a13499c0fc4')
const scripts=Object.entries(JSON.parse(raw)).filter(([id])=>/^[A-G][12]$/.test(id))
assert.equal(scripts.length,14)
if(process.argv.slice(2).join(' ')!=='--live') {
  console.log('Offline. Frozen inputs verified.',scripts.map(([k])=>k).join(' '))
  process.exit(0)
}
const vars=parseEnv((await readFile(file('../../web/.dev.vars'),'utf8')).replace(/^\uFEFF/,''))
assert(vars.STICKMAN_LLM_API_KEY?.trim())
assert(vars.STICKMAN_LLM_MODEL==='deepseek-flash' && vars.STICKMAN_LLM_BASE_URL==='https://api.deepseek.com')
const env={...vars,STICKMAN_LLM_ENABLED:'true'}
await mkdir(file('./runs/'),{recursive:true})
let total=0
for(const [id,[,text]] of scripts) {
  const target=file('./runs/'+id+'.json')
  const header={id,hash:hash(text)}
  try {
    await writeFile(target,JSON.stringify({...header,state:'started'}),{flag:'wx'})
  } catch(err) {
    if(err.code==='EEXIST') continue
    throw err
  }
  let attempted=false, plan
  try {
    plan=await requestPlan(env,text,(url,options)=>{
      assert(!attempted && total<14 && url==='https://api.deepseek.com/chat/completions')
      const {messages,model}=JSON.parse(options.body)
      assert(model==='deepseek-flash' && options.redirect==='error')
      assert.deepEqual(JSON.parse(messages[1].content),{words:text.split(/\s+/).map((w,i)=>[i,w])})
      attempted=true
      total++
      return fetch(url,options)
    })
  } catch(err) {
    plan={error:/^(network|timeout|provider_\d+)$/.test(err.message)?err.message:'failed'}
  }
  await writeFile(target,JSON.stringify({...header,attempted,plan},null,2))
  console.log(id,plan.validation?.strategy,plan.error||'',plan.ms,plan.usage,plan.validation?.issues)
  if(!plan.validation) break
}
console.log('Requests sent this run',total)
