// Offline, single-field fault at every possible position of each complete plan.
// Feed stdout to stress.py. The original provider records are never modified.
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {readBeats,version,ContractError} from '../../web/src/stickman/storyboard.ts'
const read=async name=>JSON.parse(await readFile(new URL(name,import.meta.url)))
const scripts=await read('../first-pass/stories.json')
for(const id of Object.keys(scripts).filter(k=>/^[A-G][12]$/.test(k))) {
  const {plan}=await read('./runs/'+id+'.json')
  if(!plan.beats || plan.validation.strategy!=='structured') continue
  const n=scripts[id][1].split(/\s+/).length
  const {beats}=plan
  for(const [i,b] of beats.entries()) {
    const linked=beats.some((other,j)=>{
      if(other.ref<0 || other.ref>=other.start) return false
      return j===i || (other.ref>=b.start && other.ref<(beats[i+1]?.start??n))
    })
    const changed=structuredClone(beats)
    changed[i].action='unavailable'
    if(linked) {
      assert.throws(()=>readBeats({beats:changed},n,'live'),
        e=>e instanceof ContractError && e.issues.at(-1).reason==='linked_fallback')
      console.log(JSON.stringify({id,i,linked}))
    } else {
      const result=readBeats({beats:changed},n,'live')
      assert.deepEqual(result.validation.local,[i])
      assert.deepEqual(result.beats.filter((_,j)=>j!==i),beats.filter((_,j)=>j!==i))
      console.log(JSON.stringify({id,i,linked,story:{version,...result}}))
    }
  }
}
