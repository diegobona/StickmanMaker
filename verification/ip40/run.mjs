import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {setTimeout as wait} from 'node:timers/promises'
const root=new URL('../../.tools/ip40/',import.meta.url)
const file=k=>new URL(k,root)
const {IP40_TOKEN,OTHER_TOKEN}=JSON.parse(fs.readFileSync(path.join(process.env.LOCALAPPDATA,'StickmanStudio/production/ip40.secrets.json')))
const origin='https://stickman-ip40-5b04e1.zw83716.workers.dev'
const sha=b=>createHash('sha256').update(b).digest('hex')
const ids=['a439db20','b9b4b607']
async function access(route,method='GET',body,token=IP40_TOKEN,headers={}){
  return fetch(origin+'/'+route,{method,body,redirect:'error',signal:AbortSignal.timeout(120000),
    headers:{...(token?{Authorization:'Bearer '+token}:{}),...headers}})
}
async function run(id){
  const log=(...v)=>console.log(new Date().toISOString().slice(11,19),id,...v)
  const get=(p,...params)=>access(id+'/'+p,...params)
  const record=file(id+'.json')
  const rec=fs.existsSync(record)?JSON.parse(fs.readFileSync(record)):{began:new Date().toISOString()}
  const save=()=>fs.writeFileSync(record,JSON.stringify(rec,null,2))
  async function request(p,method='POST',body){
    const r=await get(p,method,body)
    if(!r.ok)throw Error(p+' '+r.status+' '+(await r.text()).slice(0,340))
    return r.json()
  }
  async function retry(fn,n=5){
    for(let i=1;;i++){
      try{return await fn()}catch(e){
        if(i>=n)throw e
        log(e.message.slice(0,280))
        await wait(4600)
      }
    }
  }
  const state=async()=>{
    const r=await get('state')
    if(r.status===404)return null
    assert(r.ok)
    return r.json()
  }
  const advance=async stage=>{
    let s=await retry(()=>request(stage+'/start'),28)
    if(s.saved)return s.saved
    log(stage,'instance',s.boot,s.state,s.offset)
    rec[stage+'Boot']=s.boot
    save()
    if(stage==='a'){
      const source=fs.readFileSync(file('../ip39/'+id+'.tgz'))
      while(s.state==='empty'&&s.offset<source.length){
        const before=s.offset
        s=await retry(async()=>{
          const cur=await request('a/status','GET')
          if(cur.offset!==before)return cur
          const result=await request('a/part/'+before,'PUT',source.subarray(before,before+8*1024*1024))
          return {...cur,...result}
        })
      }
    }else assert.notEqual(s.boot,rec.aBoot)
    const until=Date.now()+620000
    while(Date.now()<until){
      if(s.state==='failed'){save();throw Error(s.log?.slice(-950)||s.error||'run failed')}
      if(s.state==='finished'||s.saved)break
      if(s.state==='running') {
        await wait(4200)
        s=await retry(()=>request(stage+'/status','GET'))
      }else{
        s=await retry(()=>request(stage+'/advance'))
        log(stage,s.state??'restored',s.offset??'')
      }
    }
    if(s.saved)return s.saved
    assert.equal(s.state,'finished')
    rec[stage]=s
    save()
    log(stage,'ready',s.bytes,'bytes',s.elapsed,'seconds')
    const {saved}=await retry(async()=>{
      // A lost response may hide a successful write. Re-read before
      // retrying the transfer, and never rerun the SDK to retry storage.
      const status=await request(stage+'/status','GET')
      if(status.saved)return status
      assert.equal(status.boot,s.boot)
      assert.equal(status.state,'finished')
      return request(stage+'/commit')
    },12)
    rec[stage+'Saved']=saved
    save()
    return saved
  }
  const stop=async stage=>{
    const end=await retry(()=>request(stage+'/stop'))
    log(stage,'stop',end)
    if(end.running)rec[stage+'End']=end
    save()
  }
  if(process.argv.includes('--stop')){
    await stop('a')
    await stop('b')
    return
  }
  let p=await state()
  if(!p){
    p=await advance('a')
    assert.equal(p.phase,'paused')
  }
  if(p.phase==='paused'){
    await stop('a')
    assert.deepEqual(await state(),p)
    assert.equal((await get('movie')).status,404)
    assert.equal((await get('state','GET',undefined,OTHER_TOKEN)).status,404)
    assert.deepEqual((await request('a/start')).saved,p)
    rec.pausedAt=new Date().toISOString()
    save()
    if(process.argv.includes('--pause'))return
    const ready=await advance('b')
    assert.equal(p.job,ready.job)
    p=ready
  }
  assert.equal(p.phase,'delivered')
  await stop('b')
  for(const op of ['a/start','b/start','b/advance','b/commit'])assert.deepEqual((await request(op)).saved,p)
  assert.equal((await request('b/stop')).running,false)
  assert.deepEqual(await state(),p)
  log('complete, no repeat on retry')
  rec.end=new Date().toISOString()
  save()
}
if(process.argv.includes('--purge')){
  const res=await access('purge','DELETE')
  assert(res.ok)
  const record=await res.json()
  assert.equal(record.remaining,0)
  console.log(record)
}else if(process.argv.includes('--verify')){
  const {verify}=await import('./verify.mjs')
  for(const id of ids.filter(id=>!process.argv.includes('--one')||id===process.argv.at(-1)))
    await verify({id,file,access,sha,OTHER_TOKEN})
}else{
  for(const result of await Promise.allSettled(ids.filter(id=>!process.argv.includes('--one')||id===process.argv.at(-1)).map(run))){
    if(result.status==='rejected'){console.error(result.reason);process.exitCode=1}
  }
}
