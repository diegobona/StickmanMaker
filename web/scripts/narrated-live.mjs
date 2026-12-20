// Local paid pilot. One immutable brief per run. Resume reads existing receipts.
import {mkdir, readFile, writeFile, access} from 'node:fs/promises'
import {resolve} from 'node:path'
import {parseEnv} from 'node:util'
import {randomUUID,createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {setTimeout as sleep} from 'node:timers/promises'
import {narrate,validateNarration,reviewLength,rewriteNarration} from '../src/stickman/narrated.ts'
import {registry} from '../src/stickman/identities.ts'
import {frameRequest,keyframe,loadReferences} from '../src/stickman/keyframes.ts'
import {style,fastRequest,fastAvailable,videoApi,clipTarget} from '../src/stickman/fast.ts'

const [flag,name,sec,brief]=process.argv.slice(2)
if(!['--paid','--resume'].includes(flag)||!/^[a-z0-9-]{2,50}$/.test(name))throw Error('explicit paid run required')
const env={...parseEnv(await readFile('.dev.vars','utf8')),STICKMAN_VIDEO_API_KEY:process.env.STICKMAN_VIDEO_API_KEY,
 STICKMAN_LLM_ENABLED:'true',STICKMAN_IMAGE_ENABLED:'true',STICKMAN_VIDEO_ENABLED:'true'}
delete process.env.STICKMAN_VIDEO_API_KEY
if(!fastAvailable(env))throw Error('configuration')
const out=resolve('../verification',name)
const vault=resolve('../.tools/narrated',name)
const has=path=>access(path).then(()=>true,()=>false)
const read=async path=>JSON.parse(await readFile(path,'utf8'))
const save=(path,data)=>writeFile(path,JSON.stringify(data,null,2),{flag:'wx'})
const file=s=>out+'/'+s
const render=stage=>execFileSync('python',[resolve('renderer/story/narrated.py'),stage],
 {cwd:out,stdio:'inherit',timeout:600000})
await mkdir(out,{recursive:true})
await mkdir(vault,{recursive:true,mode:0o700})
if(flag==='--paid')await save(file('run.json'),{brief,seconds:Number(sec),started:Date.now(),id:randomUUID()})
const run=await read(file('run.json'))
const log=(...s)=>console.log(((Date.now()-run.started)/1000).toFixed(1),...s)
const stamp=(event,data={})=>save(file(event+'.json'),{time:Date.now(),...data})
const price=(j,t)=>{if(j.price?.currency!=='CNY'||j.price.amount_micros!==20000*t)throw Error('price change')}
async function limited(items,n,fn){
 let index=0
 const results=await Promise.allSettled(Array.from({length:n},async()=>{
   while(index<items.length){const i=index++;await fn(items[i],i)}
 }))
 for(const x of results)if(x.status==='rejected')throw x.reason
}
if(!await has(file('writer.json'))){
 await stamp('writer-start')
 const result=await narrate(env,run.brief,run.seconds)
 await stamp('writer',{info:result.info,content:result.content})
}
const writer=await read(file('writer.json'))
const draft=JSON.parse(writer.content)
let story
for(let step=0;step<=3;step++){
 try{
   story=validateNarration(draft,run.seconds,Math.round(run.seconds/7))
   break
 }catch(error){
   if(step===3||!['narration length','invalid spoken line'].includes(error.message))throw error
   const key='review-'+step
   if(!await has(file(key+'.json'))){
     if(!await has(file(key+'-start.json')))await stamp(key+'-start',{reason:error.message})
     const result=await (step>=2?rewriteNarration:reviewLength)(env,run.brief,draft,run.seconds)
     await stamp(key,result)
   }
   const edit=JSON.parse((await read(file(key+'.json'))).content)
   const lines=edit.lines??edit.scenes.map(s=>s.a+s.b)
   if(lines.length!==draft.shots.length)throw Error('invalid edit count')
   lines.forEach((line,i)=>{draft.shots[i].line=line})
 }
}
if(!await has(file('board.json')))await save(file('board.json'),story)
log('story',story.shots.length,writer.info)
if(!await has(file('recorded.json'))){
 render('record')
 await stamp('recorded')
}
const board=await read(file('fast.json'))
const {shots}=board
const designs=new Map([...registry].map(([id,c])=>[id,c.design]))
const files=await loadReferences(shots.map(s=>s.cast),{fetch:async r=>new Response(await readFile('public'+new URL(r.url).pathname))})
const bodies=[]
await limited(shots,4,async(s,i)=>{
 const img=file('frame-'+i+'.png')
 const req=frameRequest(s.cast,files,designs,[style,board.world,s.frame,
   s.cast.length?'Keep the reference character clearly recognizable.':'Subject only, no characters, humans, text or hands.'].join('\n'))
 if(!await has(img)){
   const evidence={}
   const start=Date.now()
   await stamp('image-start-'+i,{prompt:req.prompt})
   const pixels=await keyframe(env.STICKMAN_IMAGE_API_KEY,req,fetch,evidence)
   await writeFile(img,pixels,{flag:'wx'})
   await save(vault+'/image-'+i+'.json',evidence)
   await stamp('image-'+i,{ms:Date.now()-start,receipt:!!evidence.request,bytes:pixels.length})
   log('image ready',i)
 }
 // A narrated cut already contains every visible subject in its opening painting.
 bodies[i]=await fastRequest(await readFile(img),s.motion,s.end-s.at,i,[],files,designs)
})
if(!await has(file('quoted.json'))){
 await limited(bodies,3,async(body,i)=>{
   const q=await videoApi(env,fetch,'quote','/quote',body)
   price(q,shots[i].end-shots[i].at)
 })
 await stamp('quoted')
}
log('verified quotes',run.seconds*.02)
async function generate(body,i){
 const path=vault+'/clip-'+i+'.json'
 const digest=createHash('sha256').update(body).digest('hex')
 const seconds=shots[i].end-shots[i].at
 if(await has(file('video-'+i+'.json')))return
 if(!await has(path)){
   const start=Date.now()
   const key='film-'+run.id+'-'+i
   const job=await videoApi(env,fetch,'submit '+i,'',body,key)
   if(!job.id)throw Error('ticket')
   await save(path,{start,id:job.id,digest})
   log('accepted',i,seconds)
   price(job,seconds)
 }
 const ticket=await read(path)
 if(ticket.digest!==digest)throw Error('input changed')
 let status
 for(let n=0;n<360;n++){
   const job=await videoApi(env,fetch,'poll','/'+encodeURIComponent(ticket.id))
   if(job.id!==ticket.id)throw Error('ticket mismatch')
   if(status!==job.status||n%18===0)log(i,job.status,job.queue_position??'')
   status=job.status
   if(['failed','cancelled'].includes(status))throw Error('clip '+i+' '+status)
   if(status==='succeeded'){
     price(job,seconds)
     const res=await fetch(clipTarget(job.output.url),{redirect:'error',signal:AbortSignal.timeout(120000)})
     if(!res.ok)throw Error('download '+res.status)
     const buf=Buffer.from(await res.arrayBuffer())
     if(buf.toString('ascii',4,8)!=='ftyp')throw Error('invalid MP4')
     await writeFile(file('clip-'+i+'.mp4'),buf)
     const {price:cost,created_at,queued_at,started_at,completed_at}=job
     await stamp('video-'+i,{cost,created_at,queued_at,started_at,completed_at,submitted:ticket.start,bytes:buf.length})
     log('saved',i)
     return
   }
   await sleep(5000)
 }
 throw Error('timeout')
}
await limited(bodies,shots.length,generate)
if(!await has(file('finished.json'))){
 log('composing')
 render('compose')
 await stamp('finished',{elapsedMs:Date.now()-run.started})
}
log('verified',out)
