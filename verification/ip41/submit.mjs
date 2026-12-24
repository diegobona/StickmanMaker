import {api,users,samples,data,observe,save} from './site.mjs'
import assert from 'node:assert/strict'
async function submit(sample){
  const {draft,film}=data(sample)
  const {draftId,filmId}=users[sample]
  const first=await (await api(sample,'jobs')).json()
  console.log(sample,'start',first.balance)
  if(sample==='empty'){
    assert.equal(first.balance,0)
    await api(sample,'draft',{key:draftId,json:draft,status:402})
    assert.equal((await observe(sample)).tasks.length,0)
    return
  }
  const args={key:draftId,json:draft}
  const reply=await (await api(sample,'draft',args)).json()
  assert.equal(reply.script,film.script)
  assert.equal(reply.draftId,draftId)
  assert.equal(reply.draftPoints,30)
  assert.deepEqual(await (await api(sample,'draft',args)).json(),reply)
  const current=await (await api(sample,'jobs')).json()
  if(!first.jobs.length)assert.equal(current.balance,2370)
  const post={key:filmId,json:{...film,script:reply.script,background:reply.background,draftId,draftCredit:30}}
  const result=await (await api(sample,'film',{...post,status:first.jobs.length?200:202})).json()
  assert.deepEqual(result,{id:filmId})
  const pending=await observe(sample)
  save(sample+'-submission.json',{at:Date.now(),before:first.balance,draft:current.balance,film:pending.tasks})
  console.log(sample,'submitted',pending.tasks.map(t=>[t.units,t.state]))
  if(sample!=='failure'){
    assert.deepEqual(await (await api(sample,'film',{...post,status:200})).json(),result)
    assert(pending.tasks.some(t=>t.units===570&&['held','spent'].includes(t.state)))
  }
}
const jobs=process.argv.length>2?process.argv.slice(2):[...samples,'failure','empty']
for(const result of await Promise.allSettled(jobs.map(submit))){
 if(result.status==='rejected'){console.error(result.reason.message);process.exitCode=1}
}
