// Offline. No provider requests. Needs ffmpeg/ffprobe, @napi-rs/canvas, Windows fonts.
const fs=require('node:fs'),{execFileSync}=require('node:child_process'),{createCanvas,GlobalFonts}=require('@napi-rs/canvas');
const ff=(...args)=>execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y',...args],{stdio:'inherit'});
const tiers=['swift','fast','standard'], labels=['Swift','Fast','Standard'];
const titles=['投出纸飞机','双手接住','两人击掌'];
const rt=(m)=>Math.round(m*10)/10;
const rows=[];
for(let i=1;i<=3;i++)for(let t of tiers){
const name=i+'-'+t,file=name+'.mp4';
if(!fs.existsSync(file))continue;
const j=require('./'+name+'.job.json'),q=require('./'+name+'.quote.json');
const [a,b,c,d]=[j.created_at,j.queued_at,j.started_at,j.completed_at].map(Date.parse);
const meta=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries','stream=codec_type,codec_name,width,height,r_frame_rate,duration,nb_frames','-of','json',file]));
const v=meta.streams.find(s=>s.codec_type==='video');
if(j.sig!==q.sig||j.price.currency!=='CNY'||j.price.amount_micros!==q.price.amount_micros||j.status!=='succeeded')throw Error('Check '+name);
rows.push({name,t,i,prep:(b-a)/1000,queue:(c-b)/1000,render:(d-c)/1000,total:(d-a)/1000,local:(j.saved-j.sent)/1000,cost:j.price.amount_micros/1e6,start:a,end:d,sent:j.sent,saved:j.saved,frames:v.nb_frames,duration:+v.duration,fps:v.r_frame_rate,format:v.width+'x'+v.height,audio:meta.streams.find(s=>s.codec_type==='audio')?.codec_name||'none'});
if(!fs.existsSync(name+'-strip.jpg'))ff('-i',file,'-vf','fps=2,scale=178:-2,tile=10x1:padding=2:color=white','-frames:v','1','-q:v','2',name+'-strip.jpg')
}
console.table(rows.map(({name,prep,queue,render,total,local,cost,frames,duration,format,fps,audio})=>({name,prep,queue,render,total,local,cost,frames,duration,format,fps,audio})));
if(rows.length!==9)process.exit(0);
function stats(x){
 const elapsed=(a,b)=>rt((Math.max(...x.map(y=>y[b]))-Math.min(...x.map(y=>y[a])))/1000);
 const mean=k=>rt(x.reduce((s,y)=>s+y[k],0)/x.length);
 return {cost:Math.round(x.reduce((s,y)=>s+y.cost,0)*1e3)/1e3,avgQueue:mean('queue'),avgRender:mean('render'),avgTotal:mean('total'),batch:elapsed('start','end'),saved:elapsed('sent','saved')}
}
const totals=Object.fromEntries(tiers.map(t=>[t,stats(rows.filter(r=>r.t===t))]));totals.all=stats(rows);
console.log(totals);
fs.writeFileSync('results.json',JSON.stringify({rows,totals},null,2));
const csv=['镜头,档位,准备秒,排队秒,执行秒,服务端总秒,本地含轮询下载秒,结算人民币,时长,帧数,分辨率,帧率,音频',...rows.map(r=>[titles[r.i-1],r.t,r.prep,r.queue,r.render,r.total,r.local,r.cost,r.duration,r.frames,r.format,r.fps,r.audio].join(','))];
fs.writeFileSync('measurements.csv','\ufeff'+csv.join('\r\n'));
if(process.argv[2]!=='build')process.exit(0);
GlobalFonts.registerFromPath('C:/Windows/Fonts/msyhbd.ttc','Ya');
GlobalFonts.registerFromPath('C:/Windows/Fonts/segoeuib.ttf','Seg');
GlobalFonts.registerFromPath('C:/Windows/Fonts/msyh.ttc','YaR');
const accents=['#79e1ce','#ffc363','#ff9787'],white='#f4f8fb',muted='#b2c0d1';
function card(i){
 const can=createCanvas(1920,1440),ctx=can.getContext('2d');
 const rect=(x,y,w,h,f)=>{ctx.fillStyle=f;ctx.fillRect(x,y,w,h)};
 const tx=(s,x,y,n,col=white,font='Ya',align='left')=>{ctx.textAlign=align;ctx.fillStyle=col;ctx.font=n+'px "'+font+'"';ctx.fillText(s,x,y)};
 rect(0,0,1920,1440,'#101925');
 tx('纸飞机',44,72,46);tx(' /  '+titles[i-1],190,70,36,muted);
 tx('0'+i+'   /   03',1870,70,36,white,'Seg','right');
 rect(45,102,1830,2,'#324151');
 tiers.forEach((t,z)=>{
 const x=42+620*z,r=rows.find(s=>s.i===i&&s.t===t);
 rect(x,139,12,41,accents[z]);tx(labels[z],x+28,178,51,white,'Seg');tx('¥'+r.cost.toFixed(3),x+596,176,40,accents[z],'Seg','right');
 rect(x,208,596,1056,'#080e16');
 tx('耗时 '+rt(r.total).toFixed(1)+' 秒',x,1322,36);
 tx('含排队 '+rt(r.queue).toFixed(1)+' 秒',x+596,1320,29,muted,'YaR','right');
 });
 rect(45,1351,1830,2,'#324151');
 tx('VGenV    /    BASE     •     768p     •     5 s',44,1406,30,muted,'Seg');
 tx('同首帧   ·   同提示词   ·   同种子      /      首次结果',1876,1405,29,muted,'YaR','right');
 fs.writeFileSync('card'+i+'.png',can.toBuffer('image/png'))
}
for(let i=1;i<=3;i++){
 card(i);
 const filters=tiers.map((t,z)=>'['+(z+1)+':v]setpts=PTS-STARTPTS,fps=24,scale=596:1056:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,pad=596:1056:(ow-iw)/2:(oh-ih)/2,setsar=1,tpad=stop_mode=clone:stop_duration=0.4[v'+z+']').join(';');
 ff('-loop','1','-framerate','24','-i','card'+i+'.png',...tiers.flatMap(t=>['-i',i+'-'+t+'.mp4']),'-filter_complex',filters+';[0:v][v0]overlay=42:208[a];[a][v1]overlay=662:208[b];[b][v2]overlay=1282:208[out]','-map','[out]','-frames:v',String(Math.max(...rows.filter(x=>x.i===i).map(x=>Number(x.frames)))),'-an','-c:v','libx264','-preset','veryfast','-crf','16','-pix_fmt','yuv420p','panel'+i+'.mp4')
}
for(const t of [...tiers,'compare']){
 const files=[1,2,3].map(i=>t==='compare'?'panel'+i+'.mp4':i+'-'+t+'.mp4');
 fs.writeFileSync(t+'.txt',files.map(x=>"file '"+x+"'").join('\n'));
 ff('-f','concat','-safe','0','-i',t+'.txt','-c','copy','-movflags','+faststart',t+'.mp4')
}
ff('-ss','11.5','-i','compare.mp4','-frames:v','1','-vf','scale=1280:-2','-q:v','2','preview.jpg')
