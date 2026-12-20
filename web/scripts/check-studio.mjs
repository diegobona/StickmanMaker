import assert from 'node:assert/strict'
import {readFile,readdir} from 'node:fs/promises'
import {fixture,seedIdentity,origin} from '../commerce/tests/fixture.ts'
import {buildLocalGrantSimulation} from '../commerce/local.mjs'
import {availableCredits} from '../src/commerce/tasks.ts'
import {library,listPersonal} from '../src/stickman/library.ts'
import {createStudio} from '../src/stickman/studio-create.ts'
import {processStickman,stickmanHttp} from '../src/stickman/service.ts'
import {forgetUpload,studioPrompt} from '../src/stickman/studio.ts'
const f=fixture()
for(const file of (await readdir('commerce/migrations')).filter(n=>n.endsWith('.sql')&&parseInt(n,10)>=9).sort())
 f.sqlite.exec(await readFile('commerce/migrations/'+file,'utf8'))
const {context,cookie}=await seedIdentity(f.sqlite,'studio')
for(const s of buildLocalGrantSimulation({units:900,loginHash:'hash-studio'}).statements)f.sqlite.prepare(s.sql).run(...s.params)
const files=new Map()
const bucket={
 put:async(k,data)=>files.set(k,Buffer.from(await new Response(data).arrayBuffer())),
 get:async (k,{range}={})=>{
  const data=files.get(k)
  if(!data)return null
  const part=range?data.subarray(range.offset,range.offset+range.length):data
  const response=new Response(part)
  return Object.assign(response,{size:part.length})
 },
 head:async k=>files.has(k)?{size:files.get(k).length}:null,
 delete:async keys=>keys.forEach(k=>{files.delete(k)})
}
const root=(a,id)=>'accounts/'+a+'/stickman/'+id+'/'
const env={...f.env,STICKMAN_QUEUE:{send:async()=>{}}, STICKMAN_BUCKET:bucket,STICKMAN_VIDEO_ENABLED:'true',STICKMAN_VIDEO_API_KEY:'mock',
 ASSETS:{fetch:async r=>new Response(await readFile('public'+new URL(r.url).pathname))}}
const png=await readFile('public/characters/v1/thumb/ajie.png')
const clip=Buffer.from('000000186674797069736f6d0000020069736f6d','hex')
const mp3=Buffer.from('ID3 mock soundtrack')
const create=async(mode,prompt,media=[],duration=5,key=crypto.randomUUID())=>{
 const data=new FormData()
 data.set('settings',JSON.stringify({mode,prompt,duration,ratio:'9:16',enhance:false}))
 for(const k of media)data.append(k,k==='video'?new File([clip],'v.mp4',{type:'video/mp4'}):k==='audio'?new File([mp3],'a.mp3',{type:'audio/mpeg'}):new File([png],'a.png',{type:'image/png'}))
 const req=new Request(origin+'/api/stickman/studio',{method:'POST',body:data,headers:{'Idempotency-Key':key}})
 req.headers.set('content-length',String((await req.clone().arrayBuffer()).byteLength))
 return createStudio(f.db,context,req,bucket,root,await listPersonal(f.db,context))
}
const balance=async()=>(await availableCredits(f.db,context)).units
let published=0,assets=0,removed=0,wrong=false,quote
globalThis.fetch=async (url,init)=>{
 const u=new URL(url)
 if(u.hostname==='uploads.example.test'){
   assert(!new Headers(init.headers).has('Authorization'))
   return new Response('ok')
 }
 if(u.hostname==='v.vgenv.com')return new Response(clip,{headers:{'content-length':String(clip.length)}})
 assert.equal(u.origin,'https://api.vgenv.com')
 if(u.pathname==='/v1/assets/uploads'){
   const id='asset_'+(++assets)
   return Response.json({asset:{id},upload:{url:'https://uploads.example.test/'+id}})
 }
 if(init.method==='DELETE'){removed++;return new Response(null,{status:204})}
 if(u.pathname.endsWith('/complete'))return Response.json({asset:{id:u.pathname.split('/')[3],status:'ready'}})
 const body=JSON.parse(init.body)
 const price={currency:'CNY',amount_micros:body.duration*20000+(wrong?1:0)}
 if(u.pathname.endsWith('/quote')){quote=body;return Response.json({price})}
 assert.equal(u.pathname,'/v4/videos')
 assert.deepEqual(body,quote)
 published++
 return Response.json({price,id:'job',status:'succeeded',output:{url:'https://v.vgenv.com/clip.mp4'}})
}
const state=id=>f.sqlite.prepare('SELECT state,error FROM sm_jobs WHERE id=?').get(id)
const consume=async({id},expected='ready')=>{
 await processStickman({messages:[{body:{id,version:1},ack(){},retry(){throw Error('unexpected retry')}}]},env)
 assert.equal(state(id).state,expected,JSON.stringify(state(id)))
 if(expected==='ready'){
  const key=f.sqlite.prepare('SELECT object_key FROM sm_artifacts WHERE job_id=?').get(id).object_key
  assert.deepEqual(files.get(key),clip)
 }
}
assert.equal(await balance(),900)
for(const [mode,prompt,items] of [['omni','缺少@音频2',['audio']],['frames','@小雨站在雨中',['first']],['start','orbit slowly',['first']],['omni','orbit slowly',['first']],['start','orbit slowly',['first','last','image']],['frames','orbit slowly',[]],['omni','orbit slowly',Array(10).fill('image')]])
 await assert.rejects(create(mode,prompt,items),/studio_invalid/)
assert.equal(files.size,0)
const k=crypto.randomUUID()
const first=await create('frames','orbit slowly',['first','last'],2,k)
assert.equal((await create('frames','orbit slowly',['first','last'],2,k)).id,first.id)
await assert.rejects(create('frames','orbit slowly',['first'],2,k),/idempotency_conflict/)
assert.equal(await balance(),898)
await consume(first)
await consume(first)
assert.equal(published,1)
assert.deepEqual(quote.frame_images.map(f=>f.frame_type),['first_frame','last_frame'])
assert(!quote.reference_images)
const http=(path,headers={})=>stickmanHttp(new Request(origin+path,{headers:{Cookie:cookie,'X-Account-Scope':context.accountId+':0',...headers}}),env)
const detail=await http('/api/stickman/jobs/'+first.id)
assert.equal(detail.status,200)
const job=await detail.json()
assert.equal(job.studioMode,'frames')
assert.equal(job.duration,2)
const link=job.links['film.mp4']
assert(link.includes('sig='))
assert.deepEqual(Buffer.from(await (await http(link)).arrayBuffer()),clip)
const part=await http(link,{Range:'bytes=4-7'})
assert.equal(part.status,206)
assert.equal(await part.text(),'ftyp')
assert.equal((await http(link+'0')).status,404)
const other=await seedIdentity(f.sqlite,'other')
assert.equal((await http(link,{Cookie:other.cookie})).status,404)
assert.equal(forgetUpload('看@图片1再看@图片2和@音频1','image',1),'看再看@图片1和@音频1')
assert.equal(studioPrompt({prompt:'@图片1中，@小雨听@音频2，看@视频1'}),'[Reference image 2]中，[Reference image 1 小雨]听[Audio 2]，看[Reference video]')
await consume(await create('start','@老师遇见@小雨，@老师微笑。',['first','image'],15))
assert.equal(quote.reference_images.length,3)
assert.equal(quote.prompt,'[Reference image 1 老师]遇见[Reference image 2 小雨]，[Reference image 1 老师]微笑。')
assert.equal(quote.frame_images.length,1)
await consume(await create('omni','orbit slowly',['video','audio','audio','image']))
assert(!quote.frame_images)
assert.equal(quote.reference_audios.length,2)
assert(quote.reference_video.asset_id)
assert.equal(removed,3)
await consume(await create('omni','orbit slowly'))
assert(!quote.frame_images&&!quote.reference_images)
assert.equal(await balance(),873)
wrong=true
await consume(await create('frames','orbit slowly',['first']),'failed')
assert.equal(published,4)
const cancelled=await create('omni','orbit slowly')
f.sqlite.prepare("UPDATE sm_jobs SET state='cancelled' WHERE id=?").run(cancelled.id)
await consume(cancelled,'cancelled')
assert.equal(await balance(),873)
wrong=false
const person=await readFile('public/characters/v1/grandma.png')
const form=new FormData()
form.set('name','周姨');form.set('origin','upload');form.set('image',new Blob([person],{type:'image/png'}),'role.png')
const ctx={db:f.db,scope:context,bucket,env}
const entry=await(await library(ctx,'save',new Request(origin,{method:'POST',headers:{'Idempotency-Key':crypto.randomUUID()},body:form}))).json()
await assert.rejects(create('frames','@周姨在桌旁整理书信',['first']),/studio_invalid/)
const roleTask=await create('start','@小明递给@周姨一张明信片，@周姨笑了。',['first'])
await library(ctx,'archive',new Request(origin,{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({id:entry.id,archived:true})}))
await assert.rejects(create('omni','@周姨在桌旁整理书信'),/studio_invalid/)
await consume(roleTask)
assert.equal(quote.reference_images.length,2)
assert.equal(quote.reference_images[1].image_url.url.split(',')[1],person.toString('base64'),'custom image did not match')
assert.equal(quote.prompt,'[Reference image 1 小明]递给[Reference image 2 周姨]一张明信片，[Reference image 2 周姨]笑了。')
console.log('OK studio modes, mixed assets, exact duration holds, ready, conflict, cancellation and price protection')
