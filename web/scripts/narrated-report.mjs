// Read only public diagnostics. Never include signed links, credentials, or upstream IDs.
import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
const [root,inputRate,outputRate,perImage]=process.argv.slice(2)
if(!root||![inputRate,outputRate,perImage].every(v=>Number(v)>0))throw Error('folder, CNY per million input, output, and per image required')
const read=n=>JSON.parse(readFileSync(join(root,n+'.json'),'utf8'))
const run=read('run'), board=read('fast'), finish=read('finished')
const text=['writer',...readdirSync(root).filter(n=>/^review-\d+\.json$/.test(n)).map(n=>n.slice(0,-5))].map(n=>read(n).info)
const total=(arr,get)=>arr.reduce((a,v)=>a+get(v),0)
const seconds=ms=>+(ms/1000).toFixed(2)
const metrics=board.shots.map((shot,i)=>{
  const v=read('video-'+i), img=read('image-'+i)
  if(v.cost.currency!=='CNY')throw Error('currency mismatch')
  return {start:shot.at,end:shot.end,line:shot.line,cast:shot.cast.join('/'),
    imageSeconds:seconds(img.ms),imageReceipt:img.receipt,
    queue:seconds(Date.parse(v.started_at)-Date.parse(v.queued_at)),
    running:seconds(Date.parse(v.completed_at)-Date.parse(v.started_at)),
    retrieve:seconds(v.time-Date.parse(v.completed_at)),wall:seconds(v.time-v.submitted),videoCNY:v.cost.amount_micros/1e6}
})
const latest=(type)=>Math.max(...metrics.map((_,i)=>read(type+'-'+i).time))
const usage={input:total(text,x=>x.usage.input),output:total(text,x=>x.usage.output),hits:total(text,x=>x.usage.hit)}
if(usage.hits)throw Error('specify cache tier before calculating')
const costs={text:(usage.input*inputRate+usage.output*outputRate)/1e6,images:metrics.length*perImage,
 video:total(metrics,m=>Math.round(m.videoCNY*1e6))/1e6}
costs.estimated=+total(Object.values(costs),v=>v).toFixed(6)
const t0=run.started,t1=read('recorded').time,t2=latest('image'),t3=read('quoted').time,t4=latest('video'),t5=finish.time
const timing={scriptAndAudio:seconds(t1-t0),images:seconds(t2-t1),quotes:seconds(t3-t2),
 video:seconds(t4-t3),compositionAndDecode:seconds(t5-t4),elapsed:seconds(t5-t0)}
const info={brief:run.brief,seconds:run.seconds,timing,usage,costs,metrics}
writeFileSync(join(root,'measurements.json'),JSON.stringify(info,null,2))
const csv=[['镜号','起始秒','结束秒','旁白','角色ID','生图秒','视频排队秒','视频执行秒','完成至落盘秒（含轮询）','视频提交到落盘秒','视频费用元'],
 ...metrics.map((m,i)=>[i+1,m.start,m.end,m.line,m.cast,m.imageSeconds,m.queue,m.running,m.retrieve,m.wall,m.videoCNY])]
writeFileSync(join(root,'metrics.csv'),'\ufeff'+csv.map(row=>row.map(x=>'"'+String(x).replaceAll('"','""')+'"').join(',')).join('\r\n'))
console.log(info)
