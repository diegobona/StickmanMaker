// Generate a local viewer using only the sanitized results and adjacent videos.
const fs=require('fs'),{rows,totals}=require('./results.json');
const tiers=['swift','fast','standard'],names=['Swift','Fast','Standard'];
const sum=tiers.map((t,i)=>'<tr><th>'+names[i]+'</th><td>'+totals[t].batch+' 秒</td><td>¥'+totals[t].cost.toFixed(3)+'</td></tr>').join('');
const durations=[1,2,3].map(i=>Math.max(...rows.filter(x=>x.i===i).map(x=>x.duration)));
fs.writeFileSync('watch.html',`<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>纸飞机 · VGenV 三档同镜对照</title>
<style>
*{box-sizing:border-box}body{background:#0b111c;color:#ecf0f6;margin:0;font:15px/1.5 "Microsoft YaHei",sans-serif}
main{max-width:1480px;margin:auto;display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:28px;align-items:center;padding:24px;min-height:100vh}
video{display:block;width:100%;height:calc(100vh - 48px);object-fit:contain;background:#080e16;border-radius:12px}
small{color:#78e0cb;letter-spacing:.14em;font-weight:bold}h1{font-size:31px;margin:6px 0}p{font-size:14px;color:#a6b7cf}
nav{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:16px}button{font:inherit;font-size:14px;border:1px solid #304258;color:#e7ecf4;background:#162234;padding:9px 10px;border-radius:8px;cursor:pointer;flex:auto}
button.active,button:hover{background:#86ead3;color:#0b2227}h2{font-size:14px;color:#9caec5;font-weight:400;margin:22px 0 7px}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}td,th{text-align:right;padding:9px 0;border-bottom:1px solid #263245}th:first-child{text-align:left}thead{font-size:13px;color:#b5c2d4}
a{color:#83e3d0;text-underline-offset:3px}a+a{margin-left:16px}
@media(max-width:890px){main{display:block;padding:12px}video{height:55vh;margin-bottom:15px}h1{font-size:24px}}
</style><main><video id="movie" src="compare.mp4" playsinline controls loop preload="auto"></video>
<section><small>VGENV &nbsp; / &nbsp; 768P &nbsp; · &nbsp; 24 FPS</small><h1>纸飞机 · 首次生成对照</h1>
<p>并排版静音，单档保留原声。切换档位可在同一时刻查看。按左右方向键逐帧查看。</p>
<nav id="source"><button class="active">并排</button><button>Swift</button><button>Fast</button><button>Standard</button></nav>
<h2>跳到镜头</h2><nav id="shot"><button>01 投出</button><button>02 接住</button><button>03 击掌</button></nav>
<nav id="speed"><button>0.25×</button><button>0.5×</button><button class="active">1×</button><button>2×</button></nav>
<h2>三个镜头并行生成</h2><table><thead><tr><th>档位</th><th>含排队</th><th>三镜费用</th></tr></thead>${sum}</table>
<p>相同首帧、提示词和种子。每镜按 5 秒计费，保留实际输出长度。表中时间从首个任务创建算至该档全部完成。</p>
<a href="measurements.csv">下载逐镜数据</a><a href="frames.jpg" download>查看首帧</a>
</section></main><script>
const v=document.querySelector('video'),offsets=[0,${durations[0]},${durations[0]+durations[1]}];
function bind(id,fn){const group=[...document.querySelectorAll('#'+id+' button')];group.forEach((b,i)=>b.onclick=()=>{if(id!=='shot')group.forEach(x=>x.classList.toggle('active',x===b));fn(i)})}
let speed=1;
bind('source',i=>{const pos=v.currentTime,running=!v.paused;v.src=['compare','swift','fast','standard'][i]+'.mp4';v.onloadedmetadata=()=>{v.currentTime=pos;v.playbackRate=speed;if(running)v.play()}});
bind('shot',i=>{v.currentTime=offsets[i]+.025;v.play()});
bind('speed',i=>{speed=[.25,.5,1,2][i];v.playbackRate=speed});
v.ontimeupdate=()=>document.querySelectorAll('#shot button').forEach((b,i)=>b.classList.toggle('active',v.currentTime>=offsets[i]&&v.currentTime<(offsets[i+1]||Infinity)));
document.addEventListener('keydown',e=>{if(['ArrowRight','ArrowLeft'].includes(e.key)){e.preventDefault();v.pause();v.currentTime=Math.max(0,v.currentTime+(e.key==='ArrowRight'?1:-1)/24)}},true)
</script></html>`)
