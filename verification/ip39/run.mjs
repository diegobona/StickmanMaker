import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
const root=new URL('../../.tools/ip39/',import.meta.url)
const file=name=>new URL(name,root)
const {IP39_TOKEN}=JSON.parse(fs.readFileSync(path.join(process.env.LOCALAPPDATA,'StickmanStudio/production/ip39.secrets.json')))
const site='https://stickman-ip39-service.zw83716.workers.dev'
async function one(tier,id) {
 const name=id+'-s3'
 const rec={name,id,tier:3,began:new Date().toISOString()}
 const log=(...msg)=>console.log(new Date().toISOString().slice(11,19),name,...msg)
 const save=()=>fs.writeFileSync(file(name+'.json'),JSON.stringify(rec,null,2))
 async function request(target,method='GET',body){
   const res=await fetch(site+'/'+tier+'/'+target,{method,body,redirect:'error',headers:{Authorization:'Bearer '+IP39_TOKEN},signal:AbortSignal.timeout(150000)})
   if(!res.ok)throw Error(target+' '+res.status+' '+(await res.text()).slice(0,300))
   if(target.startsWith('movie/'))return Buffer.from(await res.arrayBuffer())
   return res.json()
 }
 if(!['a439db20','b9b4b607','probe'].includes(id))throw Error('unknown case')
 const data=id==='probe'?Buffer.alloc(0):fs.readFileSync(file(id+'.tgz'))

 try{
   let connection
   for(let attempt=0;attempt<4;attempt++){
     try{connection=await request('start','POST');break}
     catch(e){log('cold start',e.message.slice(0,165));if(attempt===3)throw e;await wait(4000*(attempt+1))}
   }
   const {born,ready,info}=connection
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
   const start=await request(id==='probe'?'probe':'render/'+id,'POST')
   log(start.state)
   save()
   for(let i=0;i<140;i++){
     await wait(3500)
     let s
     try{s=await request('status')}catch(e){if(++retries<=5){log(e.message);continue}throw e}
     if(s.state==='running'){if(i%4===0)log('running',s.log?.slice(-110));continue}
     if(id==='probe'&&s.state==='passed'){rec.result=s;log(s);return}
     rec.result=s
     save()
     log('result',s)
     if(s.state!=='finished')throw Error(s.state)
     let video=Buffer.alloc(0)
     for(let i=0;i<4;i++){
       try{
         while(video.length<s.bytes){
           const b=await request('movie/'+video.length)
           if(b.length!==Math.min(2097152,s.bytes-video.length))throw Error('chunk length')
           video=Buffer.concat([video,b])
           log('download',video.length,s.bytes)
         }
         if(video.length!==s.bytes||createHash('sha256').update(video).digest('hex')!==s.mp4)throw Error('download integrity')
         rec.downloadAttempts=i+1
         break
       }catch(error){
         log('download error',error.message)
         if(i===3)throw error
         const current=await request('status')
         if(current.mp4!==s.mp4)throw Error('output changed')
       }
     }
     fs.writeFileSync(file(name+'.mp4'),video)
     rec.identical=JSON.parse(fs.readFileSync(new URL('../a05/'+id+'.json',root))).original===s.mp4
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
const ids=process.argv.slice(2)
const runs=await Promise.allSettled(ids.map(id=>one(id==='probe'?(process.env.IP39_PROBE_SLOT||id):id,id)))
for(const r of runs)if(r.status==='rejected'){console.log(r.reason.message,r.reason.cause?.code);process.exitCode=1}
