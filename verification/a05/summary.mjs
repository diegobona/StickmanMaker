// Reconcile local timings and the application-filtered cf sql export.
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const root=new URL('../../.tools/a05/',import.meta.url)
const read=name=>fs.readFileSync(new URL(name,root))
const json=name=>JSON.parse(read(name+'.json').toString().trim())
const hash=name=>createHash('sha256').update(read(name+'.mp4')).digest('hex')
const metrics=json('meter').data
const money=(tier,t,cpu)=>Math.ceil(t*100)/100*(tier===3?8*2.5e-6+16*7e-8:12*2.5e-6+20*7e-8)+cpu*2e-5
const results=[]
for(const id of ['a439db20','b9b4b607']){
  for(const tier of [3,4]){
    const name=id+'-s'+tier
    const {cold,upload,born,duration,result,last,end}=json(name)
    assert.equal(result.state,'finished')
    assert.equal(result.cores,tier===3?2:4)
    assert.equal(result.mp4,hash(name))
    assert.deepEqual(result.refs,json(id).refs)
    const data=metrics.filter(m=>m.allocatedMemoryBytes===(tier===3?8:12)*2**30
      && Date.parse(m.timestamp.replace(' ','T')+'Z')>=born-2000 && Date.parse(m.timestamp.replace(' ','T')+'Z')<=end.stop+2000)
    assert.ok(data.length && data.every(m=>m.sampleInterval===1))
    const values=read(name+'.ssim').toString().trim().split('\n').map(line=>Number(line.match(/All:([0-9.]+)/)[1]))
    assert.equal(values.length,id==='a439db20'?1800:1440)
    const sum=arr=>arr.reduce((a,b)=>a+b,0)
    const row={name,location:data[0].location,cold,upload,render:result.elapsed,
       rssMiB:result.peakRssKiB/1024,platformMiB:Math.max(...data.map(m=>m.memoryBytes))/2**20,
       cpuRender:result.cpu,cpuTotal:last.cpuTotal,duration,platformCPU:sum(data.map(m=>m.cpuTimeSeconds)),
       platformTime:sum(data.map(m=>m.wallTimeSeconds)),renderUSD:money(tier,result.elapsed,result.cpu),
       totalUSD:money(tier,duration,last.cpuTotal),mp4:result.mp4,controlExact:result.mp4===hash('control-'+name),
       frames:values.length,ssim:sum(values)/values.length,min:Math.min(...values)}
    results.push(row)
    console.log(name,...Object.entries(row).slice(1).filter(([k])=>k!=='mp4').map(([k,v])=>k+'='+(typeof v==='number'?Number(v.toFixed(6)):v)))
  }
}
fs.writeFileSync(new URL('results.json',root),JSON.stringify(results,null,2))
for(const col of ['render','renderUSD','totalUSD']){
 const [a,b]=[3,4].map(t=>results.filter(r=>r.name.endsWith('s'+t)).reduce((v,r)=>v+r[col],0))
 console.log(col,'sum',a+b,'avg3',a/2,'avg4',b/2,'reduction',1-a/b)
}
