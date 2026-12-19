// Opt-in local integration check. Two durable slots, never auto-retry.
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {parseEnv} from 'node:util'
import assert from 'node:assert/strict'
import {generate,valid,endpoint,model,size,propPrompt} from '../../web/src/stickman/images.ts'

const name=process.argv[2]
assert.equal(process.argv[3],'--authorized-20261219')
assert(['metronome','ocarina'].includes(name))
const cfg=parseEnv(await readFile('web/.dev.vars','utf8'))
assert(cfg.STICKMAN_IMAGE_BASE_URL===endpoint && cfg.STICKMAN_IMAGE_MODEL===model && cfg.STICKMAN_IMAGE_SIZE===size && cfg.STICKMAN_IMAGE_API_KEY)
const dir='verification/props/images'
const locks='.tools/c14g-20261219'
for(const path of [dir,locks])await mkdir(path,{recursive:true})
const key='prop-'+name
const prompt=propPrompt(key)
const slot=process.argv[4]||'first'
assert(slot==='first'||slot==='second')
await writeFile(locks+'/'+(slot==='first'?'prop-metronome':'second')+'.lock',new Date().toISOString(),{flag:'wx'})
const start=performance.now(),meta={}
try{
 const data=await generate({key:cfg.STICKMAN_IMAGE_API_KEY,inline:true},prompt,fetch,meta)
 await writeFile(dir+'/'+key+'.img',data,{flag:'wx'})
 console.log(key,'background shape',valid(data),data.length,Buffer.from(data.subarray(0,25)).toString('hex'),Math.round(performance.now()-start),'ms')
}catch(error){
 console.log(key,'failed',error?.name, error?.message, error?.cause?.code)
 process.exitCode=1
}
