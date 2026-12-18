// Offline regression. Only sanitized fixtures from our own six deliveries, never live credentials.
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { backgroundPilot } from './image-pilot.mjs'

const root = '../verification/tuzi-scenes'
const load = async (file) => JSON.parse(await readFile(join(root, file), 'utf8'))
const { ids, model, size } = await load('batch.json')
const bill = await load('billing.json')
const cfg = { enabled:true, key:'offline', model, size, base:'https://api.tu-zi.com/v1' }
const digest = data=> createHash('sha256').update(data).digest('hex')
assert.equal(new Set(ids).size,6)
assert.equal(ids.length,6)
assert.equal((await load('run.json')).postCount,6)
assert.equal(bill.items.length,6)
assert.equal(bill.model,model)
let total=0
const folder = await mkdtemp(join(tmpdir(),'scene-batch-'))
try {
  const fixture=[]
  for (const id of ids) {
    assert.match(id,/^[a-z-]+$/)
    const receipt = await load(id+'/receipt.json')
    const download = await load(id+'/download.json')
    const request = await load(id+'/request.json')
    const image = await readFile(join(root,id,'first.png'))
    assert.equal(digest(image),download.sha256)
    assert.equal(receipt.status,200)
    assert.equal(receipt.attempts,1)
    assert.equal(download.getStatus,200)
    assert.equal(download.host,receipt.host)
    assert.deepEqual(receipt.returnedSize,[941,1672])
    const charge=bill.items.find(x=>x.id===id)
    assert(charge.matched && charge.charged==='charged' && charge.settled==='settled')
    assert.equal(charge.billed,1)
    total+=charge.quota
    fixture.push({request,image, url:'https://'+receipt.host+'/sample.png'})
  }
  assert.equal(total,bill.totalQuota)
  assert.equal(+((total/bill.rate.quota_per_unit)*bill.rate.usd_exchange_rate).toFixed(8),bill.totalCny)
  const plan=async (d,items)=>{
    await mkdir(d,{recursive:true})
    await writeFile(join(d,'background-plan.json'),JSON.stringify(items))
  }
  await plan(folder,ids)
  let calls=0
  const send=async (url,opts)=>{
    const f=fixture[Math.floor(calls/2)]
    assert.equal(opts.redirect,'error')
    if(calls++%2===0){
      assert.equal(opts.method,'POST')
      assert.equal(url,cfg.base+'/images/generations')
      assert.deepEqual(JSON.parse(opts.body),f.request)
      return Response.json({data:[{url:f.url}]})
    }
    assert.equal(url,f.url)
    assert.equal(opts.method,'GET')
    assert.equal(opts.credentials,'omit')
    assert(!opts.headers)
    return new Response(f.image)
  }
  const results=await backgroundPilot(folder,cfg,{send,budget:6})
  assert(results.every(x=>x.status==='received'))
  for(const [i,id] of ids.entries()){
    assert.equal(digest(await readFile(join(folder,'backgrounds',id+'.img'))),digest(fixture[i].image))
  }
  const repeat=await backgroundPilot(folder,cfg,{send,budget:6})
  assert(repeat.every(x=>x.status==='reused'))
  assert.equal(calls,12)
  const bad=['https://apioss99.sydney-ai.com','https://apioss3.sydney-ai.com.invalid','http://apioss3.sydney-ai.com','https://name@apioss3.sydney-ai.com','https://apioss3.sydney-ai.com:444']
  const dir=join(folder,'blocked')
  await plan(dir,ids.slice(0,bad.length))
  let count=0
  const block=async()=>Response.json({data:[{url:bad[count++]+'/file.png'}]})
  const denied=await backgroundPilot(dir,cfg,{send:block,budget:bad.length})
  assert(denied.every(x=>x.status==='unverified-host'))
  assert.equal(count,bad.length)
  console.log('PASS offline 6 first results, billing, 6 anonymous downloads, 6 reuses, 5 blocked origins')
}finally{
  assert.equal(dirname(resolve(folder)),resolve(tmpdir()))
  await rm(folder,{recursive:true,force:true})
}
