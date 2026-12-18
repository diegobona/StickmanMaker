// Exact request IDs only. Does not generate content or retrieve unrelated usage.
import {readFile,writeFile,readdir} from 'node:fs/promises'
import {settings} from './image-pilot.mjs'
const {key,model}=await settings()
const vault='../.tools/private-hybrid-20261218'
const root='../verification/hybrid'
const get=async(url,headers={})=>{
 const res=await fetch(url,{headers,redirect:'error',signal:AbortSignal.timeout(15000)})
 if(!res.ok)throw Error('usage offline')
 return (await res.json()).data
}
const {quota_per_unit,usd_exchange_rate}=await get('https://api.tu-zi.com/api/status')
if(!(quota_per_unit>0&&usd_exchange_rate>0))throw Error('missing rate')
const items=[],seen=new Set()
for(const file of await readdir(vault)){
 if(!/^[a-z0-9-]+\.json$/.test(file))continue
 for(const entry of JSON.parse(await readFile(vault+'/'+file))){
  const {provider_id:id,plate,state}=entry
  const item={job:file.slice(0,-5),plate,state,matched:false}
  items.push(item)
  if(!id)continue
  if(seen.has(id))throw Error('duplicate')
  seen.add(id)
  const url=new URL('https://api.tu-zi.com/api/log/token')
  url.search=new URLSearchParams({p:'1',page_size:'1',request_id:id,model_name:model,type:'2'})
  const row=(await get(url,{Authorization:'Bearer '+key}))?.items?.[0]
  if(row?.request_id!==id||row.model_name!==model)continue
  const more=JSON.parse(row.other||'{}')
  Object.assign(item,{matched:true,quota:row.quota,billed:more.billed_image_count,charged:more.billing_status,settled:more.billing_log_status,cny:+(row.quota/quota_per_unit*usd_exchange_rate).toFixed(8)})
 }
}
const total=items.reduce((s,x)=>s+(x.quota||0),0)
const summary={model,rate:{quota_per_unit,usd_exchange_rate},checkedAt:new Date().toISOString(),items,totalQuota:total,totalCny:+(total/quota_per_unit*usd_exchange_rate).toFixed(8)}
await writeFile(root+'/billing.json',JSON.stringify(summary,null,2))
console.log(items.map(x=>[x.job,x.plate,x.billed,x.settled,x.cny]),summary.totalCny)
