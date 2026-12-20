import {digest,hex,sql,type Database} from '../commerce/db.ts'
import {ImageFailure,saveImageReport} from './imageDiagnostics.ts'
import {descriptions,endpoint,generate,model,propPrompt,size,valid,checkImage,type Evidence} from './images.ts'

export type ImageEnv = {
 STICKMAN_IMAGE_ENABLED?:string
 STICKMAN_PROP_ENABLED?:string
 STICKMAN_IMAGE_BASE_URL?:string
 STICKMAN_IMAGE_MODEL?:string
 STICKMAN_IMAGE_SIZE?:string
 STICKMAN_IMAGE_API_KEY?:string
}
type Store={
 get(name:string):Promise<{size:number;arrayBuffer():Promise<ArrayBuffer>}|null>
 put(name:string,body:ArrayBuffer):Promise<unknown>
}
type Run={
 db:Database;bucket:Store;env:ImageEnv;owner:string;id:string;attempt:string
 call:(name:string,method:string,body?:ArrayBuffer,offset?:number)=>Promise<Response>
 send?:typeof fetch
}
type Entry={plate:string;source:string;hash?:string}
const checksum=async(data:ArrayBuffer)=>hex(await crypto.subtle.digest('SHA-256',data))
const cachePath=(owner:string,prompt:string,sha:string)=>'accounts/'+owner+'/backgrounds/'+prompt+'/'+sha+'.img'
const live="state='rendering' AND lease_until>unixepoch()"
async function reserve(ctx:Run,plate:string,hash:string){
 // One atomic statement fences stale leases, repeat deliveries and concurrent attempts.
 const {db,id,attempt,owner}=ctx
 const row=await sql(db,`INSERT OR IGNORE INTO sm_image_attempts(account_id,job_id,slot,plate,prompt_hash,lease)
   SELECT account_id,id,(SELECT count(*)+1 FROM sm_image_attempts WHERE job_id=j.id),?,?,attempt
   FROM sm_jobs j WHERE account_id=? AND id=? AND attempt=? AND ${live}
   AND (SELECT count(*) FROM sm_image_attempts WHERE job_id=j.id)<6 RETURNING slot`,
   plate,hash,owner,id,attempt).first()
 return !!row
}

const sharedPath=(hash:string,sha:string)=>'library/scenes/'+hash+'/'+sha+'.img'
async function verified(ctx:Run,path:string,sha:string,prop=false){
 const obj=await ctx.bucket.get(path)
 if(!obj||obj.size>8388608)return null
 const data=await obj.arrayBuffer()
 if(await checksum(data)!==sha||!valid(new Uint8Array(data),prop))return null
 return data
}
// Publish only template-derived plates that decoded and appeared in an actual render.
// A job can never upload its own file into this namespace or name the object to read.
export async function publishScenes(ctx:Run,entries:Entry[],used:string[]){
 for(const entry of entries){
  if(!entry.hash||!['generated','cache'].includes(entry.source)||!used.includes(entry.plate))continue
  const prompt=descriptions.get(entry.plate)
  if(!prompt||entry.hash!==await digest(JSON.stringify([model,size,prompt])))continue
  const hash=entry.hash
  const row=await sql(ctx.db,`SELECT c.content_hash AS sha FROM sm_image_cache c
   WHERE c.account_id=? AND c.prompt_hash=?
   AND EXISTS(SELECT 1 FROM sm_image_attempts a WHERE a.account_id=c.account_id AND a.prompt_hash=c.prompt_hash
   AND a.plate=? AND a.state='stored')`,ctx.owner,hash,entry.plate).first<{sha:string}>()
  if(!row)continue
  const data=await verified(ctx,cachePath(ctx.owner,hash,row.sha),row.sha)
  if(!data)continue
  await ctx.bucket.put(sharedPath(hash,row.sha),data)
  await sql(ctx.db,`INSERT OR IGNORE INTO sm_scene_library(prompt_hash,content_hash)
    SELECT ?,? FROM sm_jobs WHERE account_id=? AND id=? AND attempt=? AND ${live}`,hash,row.sha,ctx.owner,ctx.id,ctx.attempt).run()
 }
}

async function cached(ctx:Run,hash:string,prop=false){
 const row=await sql(ctx.db,'SELECT content_hash AS sha FROM sm_image_cache WHERE account_id=? AND prompt_hash=?',ctx.owner,hash).first<{sha:string}>()
 if(!row)return
 return verified(ctx,cachePath(ctx.owner,hash,row.sha),row.sha,prop)
}
async function upload(ctx:Run,plate:string,image:ArrayBuffer,prop:boolean){
 for(let start=0;start<image.byteLength;start+=4194304){
  await ctx.call(plate+'.img','PUT',image.slice(start,start+4194304),start)
 }
 // Validate the actual alpha mask before committing a new private cache entry.
 if(prop)try{await ctx.call(plate+'.check','POST')}catch{throw Error('invalid')}
}
async function acquire(ctx:Run,plate:string,hash:string,prompt:string,key:string,timeout:number){
 const {db,id,owner,attempt}=ctx
 const evidence:Evidence={}
 const started=Date.now()
 let failure:string|undefined
 let state='unavailable',image:ArrayBuffer|undefined
 try{
  const bytes=await generate({key,inline:true},prompt,ctx.send??fetch,evidence,timeout)
  const prop=plate.startsWith('prop-')
  checkImage(bytes,evidence,undefined,prop)
  const data=bytes.buffer
  if(prop)await upload(ctx,plate,data,true)
  const sha=await checksum(data)
  await ctx.bucket.put(cachePath(owner,hash,sha),data)
  const stored=await sql(db,`INSERT INTO sm_image_cache(account_id,prompt_hash,content_hash)
    SELECT account_id,?,? FROM sm_jobs WHERE account_id=? AND id=? AND attempt=? AND ${live}
    ON CONFLICT(account_id,prompt_hash) DO UPDATE SET content_hash=excluded.content_hash,created=unixepoch() RETURNING content_hash`,
    hash,sha,owner,id,attempt).first()
  if(stored){state='stored';image=data}
  else state='interrupted'
 }catch(error){
  if(error instanceof ImageFailure){
   failure=error.code
   if(error.code==='image_timeout')state='timeout'
   else if(error.code==='image_origin')state='download_blocked'
   else if(['image_dimensions','image_format','image_size','image_response'].includes(error.code))state='invalid'
   else if(!['image_network','image_download'].includes(error.code))state='rejected'
  }else if(error instanceof Error){
   if(error.name==='TimeoutError'||error.name==='AbortError')state='timeout'
   else if(error.message==='unverified_origin')state='download_blocked'
   else if(error.message==='invalid'||error instanceof SyntaxError)state='invalid'
   else if(error.message==='rejected')state='rejected'
  }
 }
 if(failure)await saveImageReport(ctx.bucket,'accounts/'+owner+'/stickman/'+id+'/'+attempt+'/plate-'+hash+'.json',evidence,started,failure)
 await sql(db,`UPDATE sm_image_attempts SET state=?,provider_id=?,delivery_host=?,finished=unixepoch()
  WHERE job_id=? AND account_id=? AND lease=? AND plate=? AND state='reserved'`,
  state,evidence.request??null,evidence.host??null,id,owner,attempt,plate).run()
 return {image,state}
}

export async function prepareScenes(ctx:Run){
 const {call,db,id,owner,attempt,env}=ctx
 const until=Date.now()+180000
 const result:Entry[]=[]
 const inventory=await (await call('backdrops','POST')).json() as {requested:string[];missing:string[];props?:string[]}
 const {requested,missing,props=[]}=inventory
 if(!Array.isArray(props)||props.length>6||new Set(props).size!==props.length||
    props.some(k=>typeof k!=='string'||!/^prop-[a-z]{3,24}(?:-[a-z]{3,24})?$/.test(k)))throw Error('prop_inventory')
 if(!Array.isArray(requested)||!Array.isArray(missing)||requested.length>descriptions.size||
    new Set(requested).size!==requested.length||requested.some(x=>!descriptions.has(x))||
    missing.some(x=>!requested.slice(0,6).includes(x)))throw Error('inventory')
 // Do not retry an ambiguous request even after a crash. A previously committed asset can be reused.
 await sql(db,`UPDATE sm_image_attempts SET state='interrupted',finished=unixepoch()
   WHERE job_id=? AND account_id=? AND state='reserved' AND lease<>?
   AND EXISTS(SELECT 1 FROM sm_jobs WHERE account_id=? AND id=? AND attempt=? AND ${live})`,id,owner,attempt,owner,id,attempt).run()
 const key=env.STICKMAN_IMAGE_API_KEY?.trim()
 const enabled=env.STICKMAN_IMAGE_ENABLED==='true'&&env.STICKMAN_IMAGE_MODEL===model&&
  env.STICKMAN_IMAGE_BASE_URL===endpoint&&env.STICKMAN_IMAGE_SIZE===size
 const queue=[...new Set(missing)]
 for(const [i,plate] of requested.entries()){
  if(!missing.includes(plate))result.push({plate,source:i<6?'library':'limit'})
 }
 async function fill(plate:string):Promise<Entry>{
  const prop=props.includes(plate)
  const prompt=prop?propPrompt(plate):descriptions.get(plate)!
  const hash=await digest(JSON.stringify([model,size,prompt]))
  const shared=prop?null:await sql(db,'SELECT content_hash AS sha FROM sm_scene_library WHERE prompt_hash=?',hash).first<{sha:string}>()
  let image=shared?await verified(ctx,sharedPath(hash,shared.sha),shared.sha):undefined
  let source=image?'shared':'cache'
  image??=await cached(ctx,hash,prop)
  if(image===null||(!image&&shared))return {plate,source:'corrupt'}
  if(!image){
   if(!enabled||!key||(prop&&env.STICKMAN_PROP_ENABLED!=='true'))return {plate,source:'disabled'}
   const remaining=until-Date.now()
   if(remaining<1000)return {plate,source:'deadline'}
   if(!await reserve(ctx,plate,hash)){
    const count=await sql(db,'SELECT count(*) AS n FROM sm_image_attempts WHERE job_id=? AND account_id=?',id,owner).first<{n:number}>()
    return {plate,source:count?.n===6?'limit':'already_attempted'}
   }
   const delivery=await acquire(ctx,plate,hash,prompt,key,Math.min(remaining,120000))
   if(!delivery.image)return {plate,source:delivery.state}
   image=delivery.image
   source='generated'
  }
  if(!prop||source!=='generated')await upload(ctx,plate,image,prop)
  return {plate,source,hash}
 }
 const work=async(batch:string[])=>{
  while(batch.length){
   const plate=batch.shift()!
   try{result.push(await fill(plate))}catch{result.push({plate,source:'fallback'})}
  }
 }
 if(props.length){
  const foreground=[...props]
  await Promise.all([work(foreground),work(foreground)])
  const status=Object.fromEntries(result.filter(e=>props.includes(e.plate)).map(e=>[e.plate,e.source]))
  await call('props.json','PUT',new TextEncoder().encode(JSON.stringify(status)).buffer)
 }
 await Promise.all([work(queue),work(queue)])
 const order=[...props,...requested]
 return result.sort((a,b)=>order.indexOf(a.plate)-order.indexOf(b.plate))
}
