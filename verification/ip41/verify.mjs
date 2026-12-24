import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {root,users,api,samples,data,sha,read,observe,watch,save} from './site.mjs'

async function check(sample){
  const failed=sample==='failure'
  // Never poll the customer route while the job is running. The management
  // read has no settle, enqueue, advance, restore or alarm scheduling path.
  const {job,tasks}=await watch(sample)
  const {draftId,filmId}=users[sample]
  const {film}=data(sample)
  const item=read(sample+'-submission.json')
  assert.equal(item.before,2400)
  assert.equal(item.draft,2370)
  assert.deepEqual(item.film.map(t=>[t.state,t.units]).sort(),[['held',570],['spent',30]])
  assert.equal(job.id,filmId)
  assert.equal(job.draftId,draftId)
  assert.equal(tasks.filter(t=>t.state!=='released'||t.task_key.endsWith(filmId)).length,2)
  assert(tasks.some(t=>t.state==='spent'&&t.units===30))
  assert(tasks.some(t=>t.state===(failed?'released':'spent')&&t.units===570))
  const jobs=async()=> (await api(sample,'jobs')).json()
  const view=await jobs()
  assert.equal(view.balance,failed?2370:1800)
  assert.equal(view.jobs.length,1)
  const [row]=view.jobs
  assert.equal(row.id,filmId)
  assert(row.finished)
  assert.equal(row.created,job.created/1000)
  assert.equal(row.elapsed,Math.round((job.done-job.created)/1000))
  assert.equal(row.movie,!failed)
  assert.equal(row.points,failed?0:570)
  for(const k of ['outcomes','charges','totalCalls','budget','model','references','mp4','last','errors','requestCount','review'])
    assert(!(k in view)&&!(k in row))
  assert.equal((await jobs()).balance,view.balance)
  const original=filmId+'/original'
  await api(null,original,{status:401})
  await api('empty',original,{status:404})
  await api(sample,original,{headers:{'X-Account-Scope':users.empty.account+':0'},status:409})
  if(failed){
    await api(sample,original,{status:404})
    console.log(sample,'release confirmed')
    return
  }
  assert(job.stopA&&job.stopB&&job.first&&job.second&&job.first!==job.second)
  assert.equal(job.attempt,1)
  assert.equal(row.draftCredit,30)
  const prior=read('../ip39/'+sample+'-s3.json').result
  assert.deepEqual(job.references,prior.references)
  assert.deepEqual(job.review,prior.review)
  assert.equal(job.mp4,prior.mp4)
  const body={...film,draftId,draftCredit:30}
  const again=await api(sample,'film',{json:body,key:filmId})
  assert.equal((await again.json()).id,filmId)
  await api(sample,'film',{json:body,key:randomUUID(),status:409})
  const after=await observe(sample)
  assert.equal(after.job.done,job.done)
  assert.equal(after.job.ticks,job.ticks)
  assert.equal(after.tasks.filter(t=>t.state==='spent').length,2)
  assert.equal(after.tasks.filter(t=>t.state==='held').length,0)
  assert.equal((await jobs()).balance,1800)
  const story=await (await api(sample,filmId+'/story')).json()
  assert.equal(story.script,film.script)
  assert.equal(story.background,film.background)
  const cover=await api(sample,filmId+'/cover')
  assert.equal(cover.headers.get('content-type'),'image/jpeg')
  const jpeg=Buffer.from(await cover.arrayBuffer())
  assert(jpeg[0]===255&&jpeg[1]===216)
  const head=await api(sample,original,{method:'HEAD'})
  assert.equal(Number(head.headers.get('content-length')),prior.bytes)
  const tag=head.headers.get('etag')
  assert.equal(tag,'"'+prior.mp4+'"')
  assert.equal(head.headers.get('accept-ranges'),'bytes')
  const bad=await api(sample,original,{headers:{Range:'bytes='+prior.bytes+'-'},status:416})
  assert.equal(bad.headers.get('content-range'),'bytes */'+prior.bytes)
  const readPart=async(start,end)=>{
    const r=await api(sample,original,{headers:{Range:'bytes='+start+'-'+end,'If-Range':tag},status:206})
    assert.equal(r.headers.get('content-range'),'bytes '+start+'-'+end+'/'+prior.bytes)
    assert.match(r.headers.get('cache-control'),/private/)
    const piece=Buffer.from(await r.arrayBuffer())
    assert.equal(piece.length,end-start+1)
    return piece
  }
  const partial=async(start,end)=>{
    for(let n=1;;n++)try{return await readPart(start,end)}catch(error){
      if(n>=4||error.name==='AssertionError')throw error
      console.log(sample,'retry download',start,error.cause?.code??error.message)
    }
  }
  const pieces=[await partial(0,65535)]
  const size=2097152
  for(let base=65536;base<prior.bytes;base+=2*size){
    const offsets=[base,base+size].filter(n=>n<prior.bytes)
    pieces.push(...await Promise.all(offsets.map(n=>partial(n,Math.min(n+size-1,prior.bytes-1)))))
  }
  const mp4=Buffer.concat(pieces)
  assert.equal(sha(mp4),prior.mp4)
  assert(mp4.equals(readFileSync(new URL('../ip39/'+sample+'-s3.mp4',root))))
  writeFileSync(new URL(sample+'-site.mp4',root),mp4)
  const evidence={sample,balance:view.balance,checkpoint:job.checkpoint,first:job.first,second:job.second,
    errors:job.errors,referenceCount:job.references.length,review:job.review.length,bytes:mp4.length,sha:sha(mp4),
    elapsed:(job.done-job.created)/1000,parts:pieces.length,cover:jpeg.length}
  console.log(evidence)
  save(sample+'-verified.json',evidence)
}
const results=await Promise.allSettled((process.argv.length>2?process.argv.slice(2):[...samples,'failure']).map(check))
for(const r of results)if(r.status==='rejected'){
  console.error(r.reason.stack?.slice(0,500), r.reason.cause?.code)
  process.exitCode=1
}
