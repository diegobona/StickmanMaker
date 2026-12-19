// Local integration bench. Explicit opt-in, one immutable reservation per POST, no automatic retries.
import {fixture,seedIdentity,origin} from '../commerce/tests/fixture.ts'
import {buildLocalGrantSimulation} from '../commerce/local.mjs'
import {create,validateText} from '../src/stickman/create.ts'
import {processStickman} from '../src/stickman/service.ts'
import {availableCredits} from '../src/commerce/tasks.ts'
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises'
import {parseEnv} from 'node:util'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import cast from '../renderer/story/cast.json' with { type:'json' }
import {descriptions,model,size,endpoint} from '../src/stickman/images.ts'

const mode=process.argv[2]
assert(['probe','batch','offline'].includes(mode))
const live=process.argv[3]==='--authorized-20261218'&&mode!=='offline'
const root='../verification/hybrid'
const privateDir='../.tools/private-hybrid-20261218'
const docker=(args,input)=>{
 const x=spawnSync('docker',args,{input,timeout:240000,maxBuffer:105*1024*1024,windowsHide:true})
 if(x.status!==0)throw Error('local_renderer_offline')
 return x.stdout
}
const sha=b=>createHash('sha256').update(b).digest('hex')
const json=async(name,value)=>writeFile(name,JSON.stringify(value,null,2))
const vars=live?parseEnv(await readFile('.dev.vars','utf8')):{}
const batch=JSON.parse(await readFile(root+'/'+(mode==='batch'?'stories':'probe')+'.json'))
for(const text of Object.values(batch))validateText(text)
if(live){
 assert(vars.STICKMAN_IMAGE_MODEL===model&&vars.STICKMAN_IMAGE_API_KEY&&vars.STICKMAN_IMAGE_BASE_URL===endpoint&&vars.STICKMAN_IMAGE_SIZE===size)
 if(mode==='batch')assert(vars.STICKMAN_LLM_MODEL==='deepseek-flash'&&vars.STICKMAN_LLM_BASE_URL==='https://api.deepseek.com'&&vars.STICKMAN_LLM_API_KEY)
}
await mkdir(privateDir,{recursive:true})
const f=fixture()
for(const file of ['0009_stickman','0010_local_generation','0011_stages','0012_backdrops','0013_scene_library','0014_delivery', '0015_writing', '0016_speech_plan']){
 f.sqlite.exec(await readFile('commerce/migrations/'+file+'.sql','utf8'))
}
const {context}=await seedIdentity(f.sqlite,'hybrid')
const user=context.accountId
for(const q of buildLocalGrantSimulation({units:900,loginHash:'hash-hybrid'}).statements)f.sqlite.prepare(q.sql).run(...q.params)
const spec=JSON.stringify({...cast.defaults,dialogue:true})
f.sqlite.prepare("INSERT INTO sm_characters VALUES (?, 'default', 1, ?)").run(user,spec)
const cache=new Map()
const bucket={
 async put(k,v){cache.set(k,new Uint8Array(await new Response(v).arrayBuffer()))},
 async head(k){return cache.has(k)?{size:cache.get(k).length}:null},
 async get(k,options){
   const data=cache.get(k)
   if(!data)return null
   const r=options?.range
   const bytes=r?data.slice(r.offset,r.offset+r.length):data
   return {body:new Response(bytes).body,size:data.length,arrayBuffer:async()=>bytes.buffer,text:async()=>new TextDecoder().decode(bytes)}
 },
 async delete(keys){for(const k of keys)cache.delete(k)}
}
const real=globalThis.fetch
let jobName,providerCalls
async function reserve(type){
 const cap=type==='image'&&mode==='probe'?1:10
 for(let n=1;n<=cap;n++){
  try{
   await writeFile(privateDir+'/'+type+'-'+n+'.lock',jobName,{flag:'wx'})
   return
  }catch(e){if(e.code!=='EEXIST')throw e}
 }
 throw Error('test_cap')
}
globalThis.fetch=async(url,options)=>{
 if(!live)throw Error('network_disabled')
 const target=new URL(url)
 if(options.method==='GET'){
   assert(!options.headers&&options.redirect==='error'&&options.credentials==='omit')
   return real(url,options)
 }
 const data=JSON.parse(options.body)
 const type=target.href===endpoint+'/images/generations'?'image':'text'
 if(type==='image')assert(data.n===1&&data.model===model&&[...descriptions.values()].includes(data.prompt))
 else {
  assert(mode==='batch'&&target.href==='https://api.deepseek.com/chat/completions'&&data.model==='deepseek-flash')
  assert.equal(JSON.parse(data.messages[1].content).words.map(r=>r[1]).join(' '),batch[jobName])
 }
 await reserve(type)
 const log={type,started:new Date().toISOString()}
 providerCalls.push(log)
 const start=performance.now()
 try{
  const res=await real(url,options)
  log.status=res.status
  return res
 }finally{log.ms=Math.round(performance.now()-start)}
}
const ipc="import http.client,sys\nc=http.client.HTTPConnection('127.0.0.1',8080,timeout=205)\nc.request(sys.argv[1],sys.argv[2],sys.stdin.buffer.read(),{'X-Offset':sys.argv[3]})\nr=c.getresponse()\nsys.stdout.buffer.write(str(r.status).encode()+r.read())"
const image=docker(['image','inspect','--format','{{.Id}}','stickman-studio:performance']).toString().trim()
const container=docker(['run','--rm','--network','none','-d',image]).toString().trim()
assert(/^[a-f0-9]{64}$/.test(container))
const phases=[]
const stub={async fetch(req){
 const path=new URL(req.url).pathname
 const start=performance.now()
 const result=docker(['exec','-i',container,'python','-c',ipc,req.method,path,req.headers.get('x-offset')||'0'],Buffer.from(await req.arrayBuffer()))
 const bytes=result.subarray(3),status=Number(result.subarray(0,3))
 phases.push({method:req.method,name:path.split('/').at(-1),status,ms:Math.round(performance.now()-start)})
 return new Response(bytes,{status,headers:{'content-length':String(bytes.length)}})
}}
const env={...f.env,STICKMAN_VOICE:'af_heart',STICKMAN_BUCKET:bucket,STICKMAN_RENDERER:{idFromName:s=>s,get:()=>stub}}
for(const kind of ['IMAGE','LLM']){
 const prefix='STICKMAN_'+kind+'_'
 for(const k of ['API_KEY','BASE_URL','MODEL','SIZE'])env[prefix+k]=vars[prefix+k]
 env[prefix+'ENABLED']=String(live&&(kind==='IMAGE'||mode==='batch'))
}
const output=root+'/'+(live?'runs':'offline')
await mkdir(output,{recursive:true})
try{
 await new Promise(done=>setTimeout(done,650))
 for(const [name,text] of Object.entries(batch)){
  assert(/^[a-z0-9-]+$/.test(name))
  jobName=name;providerCalls=[];phases.length=0
  const dir=output+'/'+name
  if((await readdir(output)).includes(name)){console.log('Kept first attempt',name);continue}
  await mkdir(dir)
  await writeFile(dir+'/text.txt',text)
  const before=(await availableCredits(f.db,context)).units
  const start=performance.now()
  const {id}=await create(f.db,context,new Request(origin+'/api/stickman/create',{
   method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({text})
  }))
  await processStickman({messages:[{body:{id,version:1},attempts:1,ack(){},retry(){}}]},env)
  const elapsed=+((performance.now()-start)/1000).toFixed(3)
  const job=f.sqlite.prepare('select state,stage,error,output_key as output from sm_jobs where id=?').get(id)
  const costs=f.sqlite.prepare('select plate,state,estimated_micro_cny,provider_id,delivery_host from sm_image_attempts where job_id=? order by slot').all(id)
  if(live)await json(privateDir+'/'+name+'.json',costs)
  for(const item of costs)delete item.provider_id
  let report
  for(const [key,bytes] of cache){
   if(key.includes('/backgrounds/')){
    const folder=output+'/images'
    await mkdir(folder,{recursive:true})
    await writeFile(folder+'/'+sha(bytes)+'.img',bytes)
   }else if(key.includes('/'+id+'/')){
    const file=key.split('/').at(-1)
    await writeFile(dir+'/'+file,bytes)
    if(file==='report.json')report=JSON.parse(Buffer.from(bytes))
    cache.delete(key)
   }
  }
  const debit=before-(await availableCredits(f.db,context)).units
  const {state,stage,error}=job
  const info={state,stage,error,image,elapsed,debit,providerCalls,costs,phases}
  await json(dir+'/run.json',info)
  console.log(name,state,elapsed,debit,report?.planner,report?.sceneSources,report?.warnings?.length,costs.map(x=>x.state))
 }
}finally{
 globalThis.fetch=real
 docker(['stop','-t','1',container])
 f.sqlite.close()
}
