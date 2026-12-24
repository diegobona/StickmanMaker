import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
const root=new URL('../../.tools/a05/',import.meta.url)
const file=name=>new URL(name,root)
const {A05_TOKEN}=JSON.parse(fs.readFileSync(path.join(process.env.LOCALAPPDATA,'StickmanStudio/production/a05.secrets.json')))
const site='https://stickman-a05-bench.zw83716.workers.dev'
async function one(tier,id) {
 const name=id+'-s'+tier
 const rec={name,id,tier,began:new Date().toISOString()}
 const log=(...msg)=>console.log(new Date().toISOString().slice(11,19),name,...msg)
 const save=()=>fs.writeFileSync(file(name+'.json'),JSON.stringify(rec,null,2))
 async function request(target,method='GET',body){
   const res=await fetch(site+'/'+tier+'/'+target,{method,body,redirect:'error',headers:{Authorization:'Bearer '+A05_TOKEN},signal:AbortSignal.timeout(75000)})
   if(!res.ok)throw Error(target+' '+res.status+' '+(await res.text()).slice(0,300))
   if(target==='movie')return Buffer.from(await res.arrayBuffer())
   return res.json()
 }
 if(id==='stop'||id==='status'){log(await request(id,id==='stop'?'POST':'GET'));return}
 const data=fs.readFileSync(file(id+'.tgz'))
 const meta=JSON.parse(fs.readFileSync(file(id+'.json')))
 try{
   const {born,ready,info}=await request('start','POST')
   Object.assign(rec,{born,ready,info,cold:(ready-born)/1000})
   log('start',rec.cold,info);save()
   if(info.state!=='empty')throw Error('busy')
   let pos=info.offset,retries=0
   const sent=Date.now()
   while(pos<data.length){
     try{
       pos=(await request('part/'+pos,'PUT',data.subarray(pos,pos+8*1024**2))).offset
       log('upload',pos,data.length)
     }catch(e){
       log(e.message)
       if(++retries>3)throw e
       pos=(await request('status')).offset
     }
   }
   rec.upload=(Date.now()-sent)/1000
   rec.renderStart=Date.now()
   const start=await request('render/'+id,'POST')
   log(start.state)
   save()
   for(let i=0;i<140;i++){
     await wait(3500)
     let s
     try{s=await request('status')}catch(e){if(i>0 && i%8!==0){log(e.message);continue}throw e}
     if(s.state==='rendering')continue
     rec.result=s
     save()
     log('result',s)
     if(s.state!=='finished')throw Error(s.state)
     const video=await request('movie')
     if(createHash('sha256').update(video).digest('hex')!==s.mp4)throw Error('download integrity')
     fs.writeFileSync(file(name+'.mp4'),video)
     rec.identical=meta.original===s.mp4
     log('bit identical',rec.identical)
     rec.last=await request('status')
     return
   }
   throw Error('timeout')
 }catch(e){rec.error=String(e);throw e}
 finally{
   for(let i=0;i<3;i++){
     try{
       rec.end=await request('stop','POST')
       if(rec.born)rec.duration=(rec.end.stop-rec.born)/1000
       log('stop',rec.end,rec.duration)
       break
     }catch(e){log('stop error',e.message);await wait(1200)}
   }
   save()
   if(!rec.end)throw Error('stop unconfirmed')
 }
}
const tiers=(process.env.A05_TIERS||'34').split('').map(Number)
for(const id of process.argv.slice(2)){
 const ok=await Promise.allSettled(tiers.map(t=>one(t,id)))
 for(const r of ok)if(r.status==='rejected'){console.log(r.reason.message,r.reason.cause?.code);process.exitCode=1}
 if(process.exitCode)break
 await wait(1500)
}
