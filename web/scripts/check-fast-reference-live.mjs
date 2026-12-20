// Explicit paid pilot, one idempotent submission per input, no automatic re-renders.
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {fastRequest,clipTarget} from '../src/stickman/fast.ts'
import {registry} from '../src/stickman/identities.ts'
import {loadReferences} from '../src/stickman/keyframes.ts'
const key=process.env.STICKMAN_VIDEO_API_KEY
const [flag,input,source,variant]=process.argv.slice(2)
if(variant && variant!=='--frame-only')throw Error('unknown variant')
const out=variant ? source+'/frame-only' : source
await mkdir(out,{recursive:true})
if(!key || !['--paid','--resume'].includes(flag))throw Error('explicit paid flag and video key required')
const shots=JSON.parse(await readFile(source+'/shots.json'))
const files=await loadReferences(shots.map(s=>s.cast),{fetch:async r=>new Response(await readFile('public'+new URL(r.url).pathname))})
const designs=new Map([...registry].map(([id,p])=>[id,p.design]))
const vault='../.tools/private-fast-reference/'
await mkdir(vault,{recursive:true})
const base='https://api.vgenv.com/v4/videos'
async function api(path,body,id){
 const res=await fetch(base+path,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(90000),
 headers:{Authorization:'Bearer '+key,'Content-Type':'application/json',...(id?{'Idempotency-Key':id}:{})},body})
 const j=await res.json()
 if(!res.ok)throw Error('HTTP '+res.status+' '+String(j.error?.code||j.code||'rejected').slice(0,70))
 return j
}
function price(j){
 if(j.price?.currency!=='CNY'||j.price.amount_micros!==100000)throw Error('price mismatch')
}
const bodies=await Promise.all(shots.map(async(s,i)=>fastRequest(await readFile(input+'/'+s.frame+'.png'),s.motion,5,i,s.cast,files,designs)))
if(variant){
 for(const [i,original] of bodies.entries()){
  const digest=createHash('sha256').update(original).digest('hex')
  const prior=JSON.parse(await readFile(vault+digest+'.json'))
  const stats=JSON.parse(await readFile(source+'/'+shots[i].frame+'.json'))
  const request=JSON.parse(original)
  if(!prior.id||prior.start!==stats.submitted||!request.reference_images?.length||request.frame_images.length!==1)
    throw Error('baseline mismatch')
  delete request.reference_images
  bodies[i]=JSON.stringify(request)
  console.log(i,'baseline SHA-256 matched; removed reference_images only')
 }
}
if(flag==='--paid') await Promise.all(bodies.map(async body=>price(await api('/quote',body))))
if(flag==='--paid') console.log('Quoted',bodies.length,'x CNY 0.10')
const results=await Promise.allSettled(bodies.map(async(body,i)=>{
 const hash=createHash('sha256').update(body).digest('hex')
 const receipt=vault+hash+'.json'
 let record=await readFile(receipt,'utf8').then(JSON.parse).catch(e=>{if(e.code!=='ENOENT')throw e})
 if(!record && flag==='--resume')throw Error('missing local receipt')
 if(!record){
  const start=Date.now()
  const j=await api('',body,'ref-'+hash.slice(0,40))
  if(!j.id)throw Error('missing ticket')
  record={start,id:j.id}
  await writeFile(receipt,JSON.stringify(record),{flag:'wx'})
  console.log(i,'accepted',j.status)
 }
 for(let t=0;t<300;t++){
  const j=await api('/'+encodeURIComponent(record.id))
  if(t%6===0)console.log(i,j.status,j.queue_position)
  if(j.status==='failed'||j.status==='cancelled')throw Error('status '+j.status)
  if(j.status==='succeeded'){
   price(j)
   const u=clipTarget(j.output.url)
   const r=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(90000)})
   if(!r.ok)throw Error('download '+r.status)
   const data=Buffer.from(await r.arrayBuffer())
   if(data.toString('ascii',4,8)!=='ftyp')throw Error('bad video')
   const name=out+'/'+shots[i].frame
   await writeFile(name+'.mp4',data)
   const {created_at,queued_at,started_at,completed_at,price:cost}=j
   const stats={created_at,queued_at,started_at,completed_at,cost,submitted:record.start,saved:Date.now(),bytes:data.length}
   await writeFile(name+'.json',JSON.stringify(stats,null,2))
   console.log(i,stats)
   return
  }
  await new Promise(r=>setTimeout(r,4000))
 }
 throw Error('poll timeout')
}))
for(const x of results)if(x.status==='rejected'){console.error(x.reason.message);process.exitCode=1}
