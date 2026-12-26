import { DurableObject } from 'cloudflare:workers'
import { bytes, digest, hex, mac, same, type Database } from '../../src/commerce/db.ts'
import { settleTask, releaseTask } from '../../src/commerce/tasks.ts'
import { animationArchive, type ArchiveBucket } from '../../src/stickman/animationArchive.ts'

import { backgroundLimit, ideaLimit, fastScriptLimit, withinLimit, draftFailure, type DraftFailure } from '../../src/stickman/draftLimits.ts'

interface Env {
  BOX: DurableObjectNamespace
  STUDIO: DurableObjectNamespace
  SIGNING: string
  STUDIO_KEY: string
  DEEPSEEK_API_KEY: string
  ARCHIVE: R2Bucket & ArchiveBucket
  COMMERCE_DB: D1Database & Database
}
type Row = {
  id: string; title: string; created: number; elapsed: number; duration: number
  watermark?: true
  points: number; draftCredit?: number; finished: boolean; movie: boolean; stage: string; incompleteStory?: boolean
  attempt?: number; recoverable?: boolean; previous?: boolean; checked?: boolean; inspected?: boolean; reusable?: boolean
}
type Artifact = { sha: string; bytes: number }
type Report = {
  phase: string; boot: string; failure?: DraftFailure; status?: number; row: Row; checkpoint?: Artifact; movie?: Artifact
  checked?: Artifact; previous?: Artifact; watermarked?: Artifact
}
type Ticket = {
  hash: string; job: string; units: number; created: number; kind: 'draft'|'film'|'resume'
  result?: 'spent'|'released'; used?: string; failure?: DraftFailure; freeDraft?: true
}
type Operation = {
  owner: string; token: string; job: string; route: string; root: string; drafts: string[]
  boot?: string; sent?: boolean; start: number; failures: number; draftId?: string
  restore?: number; offset?: number; old?: Row; abort?: boolean; watermark?: true
}
const id = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const missing = () => new Response(null,{status:404})
const json = (obj:unknown,status=200) => Response.json(obj,{status,headers:{'Cache-Control':'private, no-store'}})
const stub = (ns:DurableObjectNamespace,key:string) => ns.get(ns.idFromName(key))
const boxFor = (env:Env,op:Operation) => stub(env.BOX,op.root+op.token)
const sleep = (ms:number) => new Promise(r=>setTimeout(r,ms))
const file = (root:string,key:string,part:string) => root+key+'/'+part
const ticket = (key:string) => 'ticket:'+key
const jobKey = (key:string) => 'job:'+key
const active = (key:string) => 'active:'+key
const check = async (r:Response) => {
  if(!r.ok) throw Error('private transport '+r.status)
  return r
}

// The credential exists only in the private worker and the trusted process.
// Generated code continues to run in the studio's isolated network namespace.
export class Render extends DurableObject<Env> {
  async fetch(r: Request) {
    const box = this.ctx.container!
    const path = new URL(r.url).pathname
    if (path === '/stop') {
      if (box.running) await box.destroy()
      return json({off:!box.running})
    }
    if (!box.running) {
      if (path !== '/state' && path !== '/health') return missing()
      const env: Record<string,string> = {STUDIO_KEY:this.env.STUDIO_KEY}
      // Each job has a separate box. Only the trusted writer receives this credential.
      if (r.headers.get('X-Writer') === '1' || path === '/health') {
        if (!this.env.DEEPSEEK_API_KEY) return json({ready:false},503)
        env.DEEPSEEK_API_KEY = this.env.DEEPSEEK_API_KEY
      }
      box.start({enableInternet:true, env})
    }
    await box.setInactivityTimeout(120000)
    const body=r.method==='PUT'?await r.arrayBuffer():undefined
    if (body && body.byteLength>8388608) return missing()
    const headers=new Headers({Connection:'close'})
    for(const name of ['X-Owner','X-Boot']) if(r.headers.has(name))headers.set(name,r.headers.get(name)!)
    return box.getTcpPort(8080).fetch('http://container'+path,{method:r.method,body,headers})
  }
}

export default {
  async fetch(r:Request,env:Env) {
    const url=new URL(r.url)
    const route=url.pathname.slice(1)
    const owner=r.headers.get('x-owner')
    const stamp=r.headers.get('x-stamp')
    const token=r.headers.get('idempotency-key')
    if(url.hostname!=='animation.internal'||!owner||!stamp||!token||!/^\d{13}$/.test(stamp)||
        Math.abs(Date.now()-Number(stamp))>60000||!env.SIGNING||!env.STUDIO_KEY) return missing()
    const post=r.method==='POST'
    const raw=post?await r.text():''
    const signed=['animation-v1',stamp,owner,route,token,raw].join('\n')
    if(!same(hex(await mac(bytes(env.SIGNING),signed)),r.headers.get('x-signature')??'')) return missing()
    if(route==='health'&&owner==='operations'&&!post){
      const box=stub(env.BOX,'readiness')
      try{
        for(let n=0;n<38;n++){
          try {const response=await box.fetch('https://render/health')
            if(response.status===200||response.status===503)return response
          }catch{}
          await sleep(1800)
        }
        return json({ready:false},503)
      }finally{await box.fetch('https://render/stop',{method:'POST'}).catch(()=>{})}
    }
    if(post?!id.test(token)||!/^commerce\/\d+\/(film|draft|resume)$/.test(route):
      !['GET','HEAD'].includes(r.method)||!(/^(commerce|customer)\/(jobs|[a-f0-9-]{36}\/(draft|story|cover|original|checked|previous))$/.test(route)))return missing()
    return stub(env.STUDIO,owner).fetch(r.url,{method:r.method,headers:r.headers,body:post?raw:undefined})
  },
}

export class Studio extends DurableObject<Env> {
  private get store(){return this.ctx.storage}
  private get bucket(){return this.env.ARCHIVE}

  // A welcome grant identifies trial accounts. A confirmed purchase in that
  // same environment unlocks their originals, even with a zero balance.
  private async trialAccess(owner:string){
    return this.env.COMMERCE_DB.prepare(`SELECT p.id AS orderId FROM starter_orders w
      LEFT JOIN starter_orders p ON p.account_id=w.account_id AND p.environment=w.environment
        AND p.provider<>'admin' AND p.kind='pack' AND p.status='paid' AND p.units>0 AND p.minor_amount>0
      WHERE w.account_id=? AND w.request_key='signup-welcome' AND w.provider='admin' AND w.status='paid'
      ORDER BY p.created, p.id LIMIT 1`).bind(owner).first<{orderId:string|null}>()
  }

  async fetch(r: Request) {
    const owner=r.headers.get('x-owner')!
    const root='private/'+await digest(owner)+'/'
    const route=new URL(r.url).pathname.slice(1)
    if(r.method==='POST'){
      const token=r.headers.get('idempotency-key')!
      const raw=await r.text()
      const hash=await digest(route+'\n'+raw)
      return this.admit(owner,root,route,token,raw,hash)
    }
    const [,job,part]=route.split('/')
    if(job==='jobs'){
      const history=await this.store.list<Ticket>({prefix:'ticket:'})
      const rows=await this.store.list<Row>({prefix:'job:'})
      const outcomes:Record<string,string>={}
      let latestDraftId:string|undefined, time=0
      for(const [k,t] of history) {
        const key=k.slice(7)
        if(t.units&&t.result)outcomes[key]=t.result
        if(t.kind==='draft'&&t.units&&t.result==='spent'&&!t.used&&t.created>time){
          latestDraftId=key;time=t.created
        }
      }
      const historyRows=Array.from(rows.values()).sort((a,b)=>b.created-a.created)
      const locked=historyRows.some(row=>row.watermark&&row.movie) && !(await this.trialAccess(owner))?.orderId
      const jobs=historyRows.map(({watermark,...row})=>{
        if(!row.finished)row.elapsed=Math.max(0,Math.round(Date.now()/1000-row.created))
        if(!watermark||!row.movie)return row
        return {...row,watermarked:locked,...(locked?{inspected:false,previous:false,checked:false}:{})}
      })
      return json({enabled:true,draftPrice:30,jobs,outcomes,latestDraftId})
    }
    if(!id.test(job))return missing()
    if(part==='draft'){
      const t=await this.store.get<Ticket>(ticket(job))
      if(t?.kind==='draft' && t.result==='released')return json({failedDraft:t.failure},422)
      if(!t||t.used||!t.units||t.kind!=='draft'||t.result!=='spent')return missing()
      return this.draft(root,job,t)
    }
    const row=await this.store.get<Row>(jobKey(job))
    if(!row||!row.finished)return missing()
    if(part==='original'||part==='previous'||part==='checked'){
      if(!row.movie || (part!=='original'&&!row[part]))return missing()
      const order=row.watermark ? (await this.trialAccess(owner))?.orderId : undefined
      if(row.watermark&&!order){
        // All variants are private. Never fall back to the master, even if the
        // trial copy is unavailable or the request is for a single byte range.
        if(part!=='original')return missing()
        const result=await (await animationArchive(this.bucket,owner,job+'-watermarked')).download(r)
        result.headers.set('X-Video-Watermarked','1')
        return result
      }
      const result=await (await animationArchive(this.bucket,owner,part==='original'?job:job+'-'+part)).download(r)
      if(order&&r.method==='GET'&&r.headers.get('X-Download')==='1'&&result.ok){
        // Record the first explicit export request for refund review. A preview
        // or a HEAD request is not a download. This never spends credits.
        const key='download:'+order+':'+job
        await this.store.transaction(async tx=>{
          if(!await tx.get(key))await tx.put(key,{requestedAt:Date.now(),part})
        })
      }
      return result
    }
    if((part==='cover'&&row.movie)||(part==='story'&&row.reusable)){
      const obj=await this.bucket.get(file(root,job,part))
      if(obj)return new Response(obj.body,{headers:{'Content-Type':part==='cover'?'image/jpeg':'application/json'}})
    }
    return missing()
  }

  async draft(root:string,token:string,t:Ticket){
    const obj=await this.bucket.get(file(root,token,'receipt'))
    if(!obj)return json({},503)
    const data=(await obj.json<Record<string,Record<string,unknown>>>())['draft.json']
    const {script,background,roles,uncertain,draftId,draftPoints,targetSeconds}=data
    return json({script,background,roles,uncertain,draftId,draftPoints:t.freeDraft?0:draftPoints,targetSeconds})
  }

  async admit(owner:string,root:string,route:string,token:string,raw:string,hash:string):Promise<Response>{
    const [,price,action]=route.split('/')
    const units=Number(price),kind=action as Ticket['kind']
    const prev=await this.store.get<Ticket>(ticket(token))
    if(prev) {
      if(prev.hash!==hash)return json({},409)
      if(prev.result==='released')return json({failedDraft:prev.failure},kind==='draft'?422:400)
      if(kind==='draft')return prev.result==='spent'?this.draft(root,token,prev):json({pending:true},202)
      return json({id:prev.job})
    }
    const input=JSON.parse(raw)
    const job=kind==='resume'?input.id:token
    if(!id.test(job))return json({},400)
    const start=Date.now()
    const op:Operation={owner,token,root,route,job,drafts:[],start,failures:0}
    const t:Ticket={hash,units,job,kind,created:start}
    const stale=()=>json({error:'draft_credit_changed'},409)
    let row:Row|undefined
    if(kind==='film'||(kind==='draft'&&input.revision)){
      if(!withinLimit(input.script,fastScriptLimit)||!withinLimit(input.background,backgroundLimit))return json({},400)
    }
    if(kind==='draft'){
      if(!input.revision && (!withinLimit(input.idea,ideaLimit) || !input.idea.trim()))return json({},400)
      if(bytes(raw).length>(input.revision?96*1024:24000)||units!==(input.revision?0:30))return json({},400)
      // Free edits are available only to the account that already wrote a script.
      if(!units){
        const all=await this.store.list<Ticket>({prefix:'ticket:'})
        if(![...all.values()].some(d=>d.kind==='draft'&&d.units===30&&d.result==='spent'))return json({},422)
      }
    }else if(kind==='resume'){
      const old=await this.store.get<Row>(jobKey(job))
      if(!old?.finished||old.movie||!old.recoverable||old.attempt!==input.attempt||
        (old as Row&{quote:number}).quote!==units)return json({},400)
      // The new attempt can only get this flag from its own final report.
      delete old.incompleteStory
      op.old=old
      if(old.watermark)op.watermark=true
      op.restore=0
      row={...old,finished:false,stage:'正在排队',recoverable:false,points:units,created:start/1000}
    }else{
      const credit=input.draftCredit??0
      if(!Number.isInteger(input.seconds)||input.seconds<10||input.seconds>180||
        // During rollout only the previous signed site can send a discounted hold.
        (credit!==0 && !(credit===30 && input.draftId))||units!==input.seconds*10-credit||typeof input.script!=='string'||
        !Array.isArray(input.revisionIds??[]))return json({},400)
      if(input.draftId){
        if(!id.test(input.draftId))return stale()
        const original=await this.store.get<Ticket>(ticket(input.draftId))
        if(original?.kind!=='draft'||original.result!=='spent'||original.units!==30||original.used||
          (original.freeDraft&&credit))return stale()
        op.draftId=input.draftId
        op.drafts.push(input.draftId)
      }
      for(const revision of new Set<string>(input.revisionIds??[])){
        if(!id.test(revision))return json({},400)
        const entry=await this.store.get<Ticket>(ticket(revision))
        if(entry?.kind!=='draft'||entry.result!=='spent'||entry.units!==0)return json({},400)
        op.drafts.push(revision)
      }
      row={id:job,title:input.script.trim().split('\n')[0].slice(0,36),duration:input.seconds,
        created:start/1000,elapsed:0,stage:'正在排队',finished:false,movie:false,points:units,...(credit?{draftCredit:credit}:{})}
      // Stamp only newly admitted films. Existing work and idempotent replays
      // retain their original delivery rules; client payload fields are ignored.
      const access=await this.trialAccess(owner)
      if(access&&!access.orderId)op.watermark=row.watermark=true
    }
    const requestKey=file(root,token,'input-'+hash)
    await this.bucket.put(requestKey,raw,{onlyIf:{etagDoesNotMatch:'*'}})
    const result=await this.store.transaction(async tx=>{
      if(await tx.get(ticket(token)))return 'replay'
      if(op.old){
        const current=await tx.get<Row>(jobKey(job))
        if(!current?.finished||current.attempt!==op.old.attempt)return 'conflict'
      }
      if(op.draftId){
        const key=ticket(op.draftId)
        const original=await tx.get<Ticket>(key)
        if(!original||original.used)return 'stale'
        await tx.put(key,{...original,used:job})
      }
      if(row)await tx.put(jobKey(job),row)
      await tx.put(ticket(token),t)
      await tx.put(active(token),op)
      await tx.setAlarm(Date.now()+50)
      return 'accepted'
    })
    if(result==='replay')return this.admit(owner,root,route,token,raw,hash)
    if(result==='stale')return stale()
    if(result!=='accepted')return json({},400)
    return json(kind==='draft'?{pending:true}:{id:job},202)
  }

  async alarm(){
    // Set the next wake before IO, so a disconnected client or interrupted
    // delivery cannot cancel work. Idle accounts never start a container.
    await this.store.setAlarm(Date.now()+10000)
    const queue=await this.store.list<Operation>({prefix:'active:'})
    if(!queue.size){
      await this.store.transaction(async tx=>{
        if(!(await tx.list({prefix:'active:',limit:1})).size)await tx.deleteAlarm()
      })
      return
    }
    const ops=[...queue.values()].sort((a,b)=>a.start-b.start).slice(0,2)
    await Promise.all(ops.map(async op=>{
      const t=(await this.store.get<Ticket>(ticket(op.token)))!
      try{
        if(op.abort) return await this.complete(op,t,false)
        await this.advance(op,t)
      }catch{
        op.failures++
        if(op.failures>=60)op.abort=true
        await this.store.put(active(op.token),op)
      }
    }))
    await this.store.setAlarm(Date.now()+(ops.some(op=>op.route.endsWith('/draft')||!op.sent)?1600:5000))
  }

  async advance(op:Operation,t:Ticket){
    const box=boxFor(this.env,op)
    const get=(part:string)=>box.fetch('https://render/'+part,
      part==='state' && t.kind==='draft' ? {headers:{'X-Writer':'1'}} : undefined).then(check)
    const put=(part:string,body:ArrayBuffer|string)=>box.fetch('https://render/'+part,{
      method:'PUT',body,headers:{'X-Owner':op.owner,'X-Boot':op.boot!}
    }).then(check)
    const status=await (await get('state')).json<Report>()
    // Never replay a potentially billed model call in a replacement instance.
    if(op.sent&&op.boot!==status.boot){
      op.abort=true
      return this.complete(op,t,false)
    }
    if(!op.sent){
      op.boot=status.boot
      const transfer=async(key:string,part:string,offset=0)=>{
        const obj=await this.bucket.head(key)
        if(!obj)throw Error('input unavailable')
        const size=4194304
        for(let n=0;n<4&&offset<obj.size;n++){
          const length=Math.min(size,obj.size-offset)
          const piece=await this.bucket.get(key,{range:{offset,length}})
          if(!piece)throw Error('missing input')
          const data=await piece.arrayBuffer()
          if(data.byteLength!==length)throw Error('partial input')
          await put(part+'/'+offset,data)
          offset+=length
        }
        return {size:obj.size,offset}
      }
      if(op.restore!==undefined){
        const archive=await animationArchive(this.bucket,op.owner,op.job)
        const saved=await archive.read()
        if(!saved||saved.phase!=='paused')throw Error('missing checkpoint')
        for(let n=0;n<4&&op.restore<saved.bytes;n++){
          const part=await archive.restore(op.restore,4194304)
          const data=await new Response(part.body).arrayBuffer()
          if(data.byteLength!==part.length)throw Error('partial checkpoint')
          await put('restore/'+op.restore,data)
          op.restore+=data.byteLength
        }
        if(op.restore<saved.bytes)return this.store.put(active(op.token),op)
      }
      const input=await transfer(file(op.root,op.token,'input-'+t.hash),'input',op.offset)
      op.offset=input.offset
      if(input.offset<input.size)return this.store.put(active(op.token),op)
      for(const d of op.drafts){
        const receipt=await this.bucket.get(file(op.root,d,'receipt'))
        if(!receipt)throw Error('draft missing')
        await put('draft/'+d,await receipt.arrayBuffer())
      }
      op.sent=true
      op.failures=0
      await this.store.put(active(op.token),op)
      if(t.kind!=='draft'){
        const row=(await this.store.get<Row>(jobKey(op.job)))!
        await this.store.put(jobKey(op.job),{...row,stage:'正在制作动画'})
      }
    }
    if(status.phase==='ready'){
      const meta=await this.bucket.head(file(op.root,op.token,'input-'+t.hash))
      if(!meta)throw Error('input missing')
      await put('begin',JSON.stringify({token:op.token,job:op.job,route:op.route,bytes:meta.size,watermark:op.watermark}))
      return
    }
    if(status.phase==='running'||status.phase==='review'){
      if(op.failures){op.failures=0;await this.store.put(active(op.token),op)}
      if(status.phase==='review'){
        const row=(await this.store.get<Row>(jobKey(op.job)))!
        if(row.stage!=='正在检查画面')await this.store.put(jobKey(op.job),{...row,stage:'正在检查画面'})
      }
      return
    }
    if(status.phase==='failed'){
      if(t.kind==='draft') t.failure=draftFailure(status.failure ?? {reason:'service'})
      return this.complete(op,t,false)
    }
    const keep=async(part:string)=>{
      const r=await get(part)
      const data=await r.arrayBuffer()
      if(!data.byteLength||data.byteLength!==Number(r.headers.get('Content-Length')))throw Error('incomplete file')
      await this.bucket.put(file(op.root,op.job,part),data)
    }
    if(status.phase==='written'&&t.kind==='draft'){
      await keep('receipt')
      return this.complete(op,t,true)
    }
    if(status.phase!=='complete'||status.row?.id!==op.job||!status.row.finished)throw Error('missing result')
    const publish=async(part:string,artifact:Artifact)=>{
      const key=['original','checkpoint'].includes(part)?op.job:op.job+'-'+part
      const archive=await animationArchive(this.bucket,op.owner,key)
      const current=await archive.read()
      if(current?.sha===artifact.sha)return
      const r=await get(part)
      if(!r.body||Number(r.headers.get('Content-Length'))!==artifact.bytes)throw Error('incomplete')
      const pipe=new FixedLengthStream(artifact.bytes)
      await Promise.all([archive.commit(current,{...artifact,job:key,attempt:(current?.attempt??-1)+1,
        phase:part==='checkpoint'?'paused':'delivered'},pipe.readable),r.body.pipeTo(pipe.writable)])
    }
    if(status.row.reusable)await keep('story')
    if(status.row.movie){
      if(!status.movie)throw Error('missing movie')
      if(op.watermark){
        if(!status.watermarked||status.watermarked.sha===status.movie.sha)return this.complete(op,t,false)
        await publish('watermarked',status.watermarked)
      }
      await publish('original',status.movie)
      if(status.previous)await publish('previous',status.previous)
      if(status.checked)await publish('checked',status.checked)
      await keep('cover').catch(()=>{})
    }else if(status.checkpoint)await publish('checkpoint',status.checkpoint)
    return this.complete(op,t,status.row.movie,status.row)
  }

  async complete(op:Operation,t:Ticket,ok:boolean,final?:Row){
    const result=ok?'spent':'released'
    if(!ok&&t.kind==='draft'&&!t.failure)t.failure={reason:op.failures>=60?'timeout':'interrupted'}
    if(t.units){
      const db=this.env.COMMERCE_DB
      const task=await db.prepare("SELECT id,units FROM starter_tasks WHERE account_id=? AND task_key=? AND task_kind='usage'")
        .bind(op.owner,'stickman-animation-'+op.token).first<{id:string;units:number}>()
      // The writer uses 30 to distinguish full scripts from edits. Only the
      // account's own zero-unit reservation can waive that full-script fee.
      if(t.kind==='draft'&&t.units===30&&op.route==='commerce/30/draft'&&task?.units===0)t.freeDraft=true
      else if(!task||task.units!==t.units)throw Error('missing reservation')
      const settled=await (ok?settleTask:releaseTask)(db,task.id)
      if(settled?.state!==result)throw Error('settlement')
    }
    await this.store.transaction(async tx=>{
      if(t.kind!=='draft'){
        const row=final??op.old??(await tx.get<Row>(jobKey(op.job)))!
        const elapsed=Math.round((Date.now()-op.start)/1000)+(op.old?.elapsed??0)
        await tx.put(jobKey(op.job),{...row,...(op.watermark?{watermark:true}:{}),created:op.old?.created??op.start/1000,elapsed,
          finished:true,movie:ok,stage:ok?'已完成':'生成未完成',points:ok?t.units:0})
        if(op.draftId&&!final){
          const old=await tx.get<Ticket>(ticket(op.draftId))
          if(old?.used===op.job)await tx.put(ticket(op.draftId),{...old,used:undefined})
        }
      }
      await tx.put(ticket(op.token),{...t,result})
      await tx.delete(active(op.token))
    })
    await boxFor(this.env,op).fetch('https://render/stop',{method:'POST'}).catch(()=>{})
    await this.bucket.delete(file(op.root,op.token,'input-'+t.hash)).catch(()=>{})
  }
}
