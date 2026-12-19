// Offline fault injection against the same D1 schema and scene stage as the queue.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {fixture,seedIdentity} from '../commerce/tests/fixture.ts'
import {prepareScenes,publishScenes} from '../src/stickman/backdrops.ts'
import {endpoint,model,size,descriptions,propPrompt,valid} from '../src/stickman/images.ts'
const f=fixture(),db=f.db,run=(s,...a)=>f.sqlite.prepare(s).run(...a)
for(const file of ['0009_stickman','0010_local_generation','0011_stages','0012_backdrops','0013_scene_library','0014_delivery', '0015_writing', '0016_speech_plan']){
 f.sqlite.exec(await readFile('commerce/migrations/'+file+'.sql','utf8'))
}
const off={STICKMAN_IMAGE_ENABLED:'false'}
const env={STICKMAN_IMAGE_ENABLED:'true',STICKMAN_IMAGE_MODEL:model,STICKMAN_IMAGE_SIZE:size,STICKMAN_IMAGE_BASE_URL:endpoint,STICKMAN_IMAGE_API_KEY:'dummy'}
const store=new Map(),bucket={
 async get(k){const b=store.get(k);return b&&{size:b.byteLength,arrayBuffer:async()=>b}},
 async put(k,b){store.set(k,b)}
}
const image=await readFile('../verification/tuzi-scenes/classroom-day/first.png')
const one='classroom-day'
const keys=[...descriptions.keys()].filter(k=>k!==one)
const rows=id=>f.sqlite.prepare('SELECT * FROM sm_image_attempts WHERE job_id=? ORDER BY slot').all(id)
const seed=async user=>{
 const {context:{accountId:owner}}=await seedIdentity(f.sqlite,user)
 run('INSERT INTO sm_projects(id,account_id,title) VALUES(?,?,?)',owner,owner,'test')
 run("INSERT INTO sm_characters VALUES(?, 'test',1,'{}')",owner)
 run("INSERT INTO sm_revisions (id,account_id,project_id,version,script,character_id,character_version) VALUES (?,?,?,1,'test','test',1)",owner,owner,owner)
 return owner
}
let sends=0
function job(owner,requested,missing=requested.slice(0,6)){
 const id=crypto.randomUUID(),attempt=crypto.randomUUID()
 run("INSERT INTO sm_jobs(id,account_id,revision_id,kind,version,state,attempt,lease_until) VALUES(?,?,?,'stickman',1,'rendering',?,unixepoch()+900)",id,owner,owner,attempt)
 return {db,env,bucket,owner,id,attempt,
  async call(name,method,data){
    if(name==='backdrops')return Response.json({requested,missing})
    assert.equal(method,'PUT');assert(missing.includes(name.slice(0,-4)));assert.deepEqual(Buffer.from(data),image)
    return new Response('ok')
  },
  async send(url,opt){
    sends++
    assert.equal(url,endpoint+'/images/generations')
    assert.equal(opt.redirect,'error')
    assert.equal(JSON.parse(opt.body).response_format,'b64_json')
    return Response.json({data:[{b64_json:image.toString('base64')}]},{headers:{'x-request-id':'test-receipt'}})
  }
 }
}
const a=await seed('alpha'),b=await seed('beta')
const j=job(a,[one])
assert.equal((await prepareScenes(job(a,[one],[])))[0].source,'library')
assert.equal((await prepareScenes({...j,env:off}))[0].source,'disabled')
await assert.rejects(prepareScenes(job(a,['../../raw'])))
assert.equal(sends,0)
const batch=await Promise.all([prepareScenes(j),prepareScenes(j)])
assert.equal(sends,1)
assert(batch.flat().some(x=>x.source==='generated'))
assert.equal(rows(j.id)[0].provider_id,'test-receipt')
assert.equal((await prepareScenes(j))[0].source,'cache')
assert.equal((await prepareScenes({...job(a,[one]),env:off}))[0].source,'cache')
assert.equal((await prepareScenes({...job(b,[one]),env:off}))[0].source,'disabled')
assert.equal(sends,1)
const [entry]=batch.flat().filter(s=>s.source==='generated')
await publishScenes(j,[entry],[])
await publishScenes(j,[{...entry,plate:'../uploads'}],['../uploads'])
assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM sm_scene_library').get().n,0)
const first=[...store.keys()][0]
await publishScenes(j,[entry],[one])
const shared=[...store.keys()].find(k=>k.startsWith('library/scenes/'))
assert(shared&&!shared.includes(a))
const privateBefore=store.get(first)
store.delete(first)
const second=job(b,[one])
assert.equal((await prepareScenes(second))[0].source,'shared')
assert.equal(rows(second.id).length,0)
assert.equal(sends,1)
assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM sm_image_cache WHERE account_id=?").get(b).n,0)
store.set(first,privateBefore)
store.set(shared,new Uint8Array(60).buffer)
assert.equal((await prepareScenes(second))[0].source,'corrupt')
assert.equal((await prepareScenes(j))[0].source,'cache')
store.set(first,new Uint8Array(60).buffer)
assert.equal((await prepareScenes(j))[0].source,'corrupt')
assert.equal(sends,1)
const fault=job(a,keys.slice(0,7))
// Workers resolve cache lookups concurrently. Bind each fault to its
// requested plate, not to the order in which fetch happens to run.
const faultByPrompt=new Map(keys.slice(0,6).map((key,i)=>[descriptions.get(key),i+1]))
let count=0
fault.send=async(_url,options)=>{
 assert.equal(options.method,'POST')
 count++
 switch(faultByPrompt.get(JSON.parse(options.body).prompt)){
 case 1:throw new DOMException('test','TimeoutError')
 case 2:return Response.json({data:[{url:'https://other.sydney-ai.com/x?secret=abc'}]})
 case 3:return Response.json({data:[{b64_json:'YQ=='}]})
 case 4:return new Response(null,{status:429})
 case 5:throw Error('network')
 case 6:return Response.json({data:[]})
 default:throw Error('unexpected background prompt')
 }
}
const results=await prepareScenes(fault)
assert.deepEqual(results.map(x=>x.plate),keys.slice(0,7))
assert.deepEqual(results.map(x=>x.source),['timeout','download_blocked','invalid','rejected','unavailable','invalid','limit'])
assert.equal(rows(fault.id).length,6)
assert.equal(rows(fault.id).reduce((n,x)=>n+x.estimated_micro_cny,0),120000)
assert(!JSON.stringify(rows(fault.id)).includes('secret'))
run("UPDATE sm_image_attempts SET state='reserved' WHERE job_id=? AND slot=1",fault.id)
run("UPDATE sm_jobs SET attempt='next' WHERE id=?",fault.id)
const retry={...fault,attempt:'next'}
await prepareScenes(retry)
await prepareScenes({...retry,call:job(a,keys.slice(7,9)).call})
assert.equal(rows(fault.id)[0].state,'interrupted')
assert.equal(count,6)
for(const state of ["state='cancelled'","lease_until=unixepoch()-1","attempt='other'"]){
 const stale=job(b,[one])
 run('UPDATE sm_jobs SET '+state+' WHERE id=?',stale.id)
 await prepareScenes(stale)
 assert.equal(rows(stale.id).length,0)
}
assert.equal(sends,1)
console.log('PASS library, disabled, duplicate leases, same-account reuse, published public plates, protected private data, checksum, invalid plan, timeout, unknown host, invalid image, 429, I/O failure, six slots on restart, cancellation and stale leases.')

// Exercise the same atomic six slots across foreground and background.
const propEnv={...env,STICKMAN_PROP_ENABLED:'true'}
const propJob=(owner,props,scenes=[],reject=false)=>{
 const ctx=job(owner,scenes)
 const checked=new Set()
 const call=async(name,method,bytes)=>{
  if(name==='backdrops')return Response.json({requested:scenes,missing:scenes,props})
  if(name==='props.json'){
   const result=JSON.parse(new TextDecoder().decode(bytes))
   assert.deepEqual(Object.keys(result).sort(),[...props].sort())
   for(const [key,source] of Object.entries(result)){
    if(['generated','cache'].includes(source))assert(checked.has(key))
   }
  }else if(name.endsWith('.check')){
   assert.equal(method,'POST')
   if(reject)throw Error('container_422')
   checked.add(name.slice(0,-6))
  }else{
   assert([...props,...scenes].includes(name.slice(0,-4)))
   assert.deepEqual(Buffer.from(bytes),image)
  }
  return new Response('ok')
 }
 return {...ctx,env:propEnv,call}
}
const object='prop-sundial'
const smaller=Buffer.from(image)
smaller.writeUInt32BE(940,16)
assert(!valid(smaller)&&valid(smaller,true))
smaller.writeUInt32BE(939,16)
assert(!valid(smaller,true))
for(const invalid of ['../escape','prop-a','prop-red/box','prop-abc.png','prop-Ada','prop-a-b-c','prop-key\nwhite']){
 assert.throws(()=>propPrompt(invalid))
 await assert.rejects(prepareScenes(propJob(b,[invalid])),/prop_inventory/)
}
await assert.rejects(prepareScenes(propJob(b,[object,object])),/prop_inventory/)
const privateJob=propJob(a,[object])
assert.equal((await prepareScenes({...privateJob,env}))[0].source,'disabled')
const generated=await prepareScenes(privateJob)
assert.equal(generated[0].source,'generated')
assert.equal(rows(privateJob.id).length,1)
await publishScenes(privateJob,generated,[object])
assert(!f.sqlite.prepare('SELECT 1 FROM sm_scene_library WHERE prompt_hash=?').get(generated[0].hash))
assert.equal((await prepareScenes({...propJob(a,[object]),env:off}))[0].source,'cache')
assert.equal((await prepareScenes({...propJob(b,[object]),env:off}))[0].source,'disabled')
const broken=propJob(b,[object],[],true)
assert.equal((await prepareScenes(broken))[0].source,'invalid')
assert.equal((await prepareScenes(broken))[0].source,'already_attempted')
assert.equal(rows(broken.id).length,1)
assert.equal((await prepareScenes({...propJob(b,[object]),env:off}))[0].source,'disabled')
const other=await seed('mixed')
const mixed=propJob(other,[object,'prop-windmill'],keys.slice(0,6))
const resultsMixed=await prepareScenes(mixed)
assert.deepEqual(resultsMixed.map(x=>x.source),[...Array(6).fill('generated'),'limit','limit'])
assert.equal(rows(mixed.id).length,6)
assert.equal(rows(mixed.id).reduce((n,x)=>n+x.estimated_micro_cny,0),120000)
const limited=await prepareScenes({...mixed,call:propJob(other,['prop-kaleidoscope']).call})
assert.equal(limited[0].source,'limit')
assert.equal(rows(mixed.id).length,6)
console.log('PASS private object isolation, cutout rejection, input constraints, cache, mixed budget and retry cap')
f.sqlite.close()
