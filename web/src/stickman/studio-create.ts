import { scopeGuard, type AccountContext } from '../commerce/accounts.ts'
import { sql, digest, now, hex, CommerceError, type Database } from '../commerce/db.ts'
import { references } from './identities.ts'
import { inspectStudio, limit, type Kind, type Options, type StudioPlan } from './studio.ts'
import type { Bucket } from './service.ts'

function signature(b:Uint8Array, type:string) {
  const tag=(at:number,n:number)=>String.fromCharCode(...b.slice(at,at+n))
  if(b.length<16)return false
  switch(type){
    case 'image/png':return tag(0,8)==='\x89PNG\r\n\x1a\n' && tag(12,4)==='IHDR'
    case 'image/jpeg':return b[0]===255 && b[1]===216 && b[2]===255
    case 'image/webp':return tag(0,4)==='RIFF' && tag(8,4)==='WEBP'
    case 'video/mp4':return tag(4,4)==='ftyp'
    case 'audio/wav':
    case 'audio/x-wav':return tag(0,4)==='RIFF' && tag(8,4)==='WAVE'
    case 'audio/mpeg':return tag(0,3)==='ID3' || (b[0]===255 && (b[1]&224)===224)
    default:return false
  }
}

export async function createStudio(db:Database,scope:AccountContext,req:Request,bucket:Bucket,root:(a:string,id:string)=>string,custom:import('./identities.ts').Catalog=[]) {
  const key=req.headers.get('Idempotency-Key') ?? ''
  const length=Number(req.headers.get('content-length'))
  if(!/^[a-f0-9-]{36}$/.test(key) || !req.headers.get('content-type')?.startsWith('multipart/form-data;') ||
    !(length>0 && length<=limit+65536))throw new CommerceError('studio_invalid')
  const form=await req.formData().catch(()=>{throw new CommerceError('studio_invalid')})
  const spec=form.get('settings')
  if(typeof spec!=='string'||spec.length>4000)throw new CommerceError('studio_invalid')
  let parsed:Partial<Options>
  try{parsed=JSON.parse(spec)}catch{throw new CommerceError('studio_invalid')}
  const {mode,prompt,duration,ratio,enhance}=parsed ?? {}
  if(typeof prompt!=='string'||typeof duration!=='number')throw new CommerceError('studio_invalid')
  const files:File[]=[]
  const uploads:StudioPlan['uploads']=[]
  for(const [kind,file] of form.entries()){
    if(kind==='settings')continue
    if(typeof file==='string'||files.length>=13)throw new CommerceError('studio_invalid')
    const bytes=await file.arrayBuffer()
    if(!signature(new Uint8Array(bytes),file.type))throw new CommerceError('studio_invalid')
    files.push(file)
    uploads.push({kind:kind as Kind,type:file.type,size:file.size,hash:hex(await crypto.subtle.digest('SHA-256',bytes))})
  }
  const options={mode,prompt,duration,ratio,enhance} as Options
  if(inspectStudio(options,uploads,custom))throw new CommerceError('studio_invalid')
  const ids=references(options.prompt,custom).map(p=>p.id)
  const profiles=custom.filter(p=>ids.includes(p.id))
  const plan:StudioPlan={...options,version:1,engine:'studio',uploads,ids,...(profiles.length?{profiles}:{})}
  const body=JSON.stringify(plan)
  const hash=await digest(body)
  const owner=scope.accountId, actor=scope.userId, taskKey='studio-'+key
  async function existing(){
    const row=await sql(db,`SELECT j.id,j.state,t.input_hash hash,t.actor FROM starter_tasks t
      JOIN sm_jobs j ON j.charge_id=t.id AND j.account_id=t.account_id
      WHERE t.account_id=? AND t.task_key=?`,owner,taskKey).first<{id:string;state:string;hash:string;actor:string}>()
    if(!row)return
    if(row.hash!==hash||row.actor!==actor)throw new CommerceError('idempotency_conflict',409)
    return {id:row.id,state:row.state,created:false}
  }
  const prior=await existing()
  if(prior)return prior
  const id=crypto.randomUUID(), rev=crypto.randomUUID(), project=crypto.randomUUID()
  const guard=scopeGuard(scope)
  const keys=files.map((_,i)=>root(owner,id)+'input/'+i)
  try{
    for(const [i,file] of files.entries())await bucket.put(keys[i],await file.arrayBuffer())
    await db.batch([
      sql(db,`INSERT INTO starter_tasks (id,account_id,actor,task_key,input_hash,units,created,task_kind)
        SELECT ?,?,?,?,?,?,?,'usage' WHERE ${guard.condition}`,id,owner,actor,taskKey,hash,duration,now(),...guard.values),
      sql(db,"INSERT OR IGNORE INTO sm_characters VALUES (?, 'default', 1, ?)",owner,JSON.stringify({preset:'red-cap'})),
      sql(db,'INSERT INTO sm_projects (id,account_id,title) VALUES (?,?,?)',project,owner,'自由创作 · '+prompt.slice(0,60)),
      sql(db,`INSERT INTO sm_revisions (id,account_id,project_id,version,script,character_id,character_version,delivery,speech_plan)
        VALUES (?,?,?,1,?,'default',1,'action',?)`,rev,owner,project,prompt,body),
      sql(db,"INSERT INTO sm_jobs (id,account_id,revision_id,kind,version,state,charge_id) VALUES (?,?,?,'stickman',1,'queued',?)",id,owner,rev,id)
    ])
  }catch(e){
    let found:Awaited<ReturnType<typeof existing>>
    try{found=await existing()}
    finally{if(found?.id!==id && keys.length)await bucket.delete(keys)}
    if(found)return found
    if(e instanceof Error && e.message.includes('starter_insufficient_credits'))throw new CommerceError('insufficient_credits',402)
    throw e
  }
  return {id,state:'queued',created:true}
}
