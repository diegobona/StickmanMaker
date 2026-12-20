import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const names=JSON.parse(readFileSync('shots.json')).map(s=>s.frame)
const ff=(...args)=>execFileSync('ffmpeg',['-v','error','-xerror','-y',...args])
function check(file){
 const info=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_streams','-of','json',file])).streams[0]
 ff('-i',file,'-f','null','-')
 assert.equal(info.r_frame_rate,'24/1')
 return +info.nb_frames
}
const stats={}
const ticks=names.map(()=>0)
for (const [group,prefix] of [['A',''],['B','frame-only/']]){
 const times=names.map((id,i)=>{
   const f=prefix+id
   const frames=check(f+'.mp4')
   if(group==='A') ticks[i]=frames
   else assert.equal(ticks[i],frames)
   const j=JSON.parse(readFileSync(f+'.json'))
   const [start,q,run,end]=[j.created_at,j.queued_at,j.started_at,j.completed_at].map(Date.parse)
   assert.equal(j.cost.currency,'CNY')
   return {id,start,q,run,end,queue:(run-q)/1000,execution:(end-run)/1000,total:(end-start)/1000,cny:j.cost.amount_micros/1e6,sent:j.submitted,saved:j.saved}
 })
 const elapsed=(a,b)=>(Math.max(...times.map(t=>t[b]))-Math.min(...times.map(t=>t[a])))/1000
 stats[group]={times,server:elapsed('start','end'),local:elapsed('sent','saved')}
 console.table(times.map(({id,queue,execution,total,cny})=>({id,queue,execution,total,cny})))
 console.log(group,stats[group].server,stats[group].local)
 writeFileSync(prefix+'shots.txt',names.map(id=>"file '"+id+".mp4'").join('\n'))
 ff('-f','concat','-safe','0','-i',prefix+'shots.txt','-map','0:v','-an','-c','copy',prefix+'fast.mp4')
}
const filters=['[0:v]setpts=N/(24*TB),pad=776:1440:0:96:color=0x111C2B[a];[1:v]setpts=N/(24*TB),pad=768:1440:0:96:color=0x111C2B[b];[a][b]hstack']
for(const [i,text] of ['A    首帧 + 角色参考图','B    仅首帧'].entries()){
 const left=i*776
 const color=i?'0x71E7CF':'0xFFD18C'
 filters.push('drawbox=x='+left+':y=90:w=768:h=6:c='+color+':t=fill')
 filters.push("drawtext=fontfile='C\\:/Windows/Fonts/msyhbd.ttc':text='"+text+"':fontcolor="+color+":fontsize=39:x="+left+"+(768-text_w)/2:y=(90-text_h)/2")
}
ff('-i','fast.mp4','-i','frame-only/fast.mp4','-filter_complex',filters.join(','),'-an','-c:v','libx264','-preset','veryfast','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart','compare.mp4')
assert.equal(check('compare.mp4'),ticks.reduce((a,b)=>a+b))
ff('-i','compare.mp4','-vf','select=eq(n\\,18)+eq(n\\,83)+eq(n\\,188)+eq(n\\,243)+eq(n\\,260)+eq(n\\,354),scale=508:-2,tile=2x3:padding=4:color=white','-frames:v','1','-q:v','2','pairs.jpg')
writeFileSync('measurements.json',JSON.stringify(stats,null,2))

