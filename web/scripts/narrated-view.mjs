import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
const dir=process.argv[2]
const {metrics,brief,seconds,timing,costs}=JSON.parse(readFileSync(join(dir,'measurements.json'),'utf8'))
const encodeText=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const stamp=s=>Math.floor(s/60)+':'+String(Math.floor(s)%60).padStart(2,'0')
const doc=`<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>一句话成片 · 首版审片</title>
<style>
*{box-sizing:border-box}body{color:#202b3d;background:#f3f4f7;font:15px/1.6 system-ui,"Microsoft YaHei",sans-serif;margin:0}
main{max-width:1080px;margin:32px auto;display:grid;grid-template-columns: minmax(260px,38%) 1fr;gap:36px;padding:0 20px}
aside{position:sticky;top:18px;align-self:start;text-align:center}video{max-width:100%;max-height:86vh;border-radius:16px;background:#141e31;aspect-ratio:9/16;box-shadow:0 8px 24px #1223391c}
a{color:#315c91;text-decoration:none}h1{font-size:24px;line-height:1.5;margin:8px 0 16px}h2{margin:25px 0 5px;font-size:17px}
small,footer{font-size:13px;color:#5c687a}footer{margin:16px 0 35px}b{font-size:20px;color:#172e54}
dl{display:flex;gap:24px;padding:14px 0;margin:0;border:solid #d7dce5;border-width:1px 0}dt{color:#58657a;font-size:13px}dd{margin:0}
button{width:100%;font:inherit;color:inherit;cursor:pointer;border:1px solid #dce1ea;border-radius:10px;background:white;display:grid;grid-template-columns:49px 1fr;gap:15px;text-align:left;margin:9px 0;padding:10px 14px;align-items:center}
button:hover,button[aria-current=true]{border-color:#3262b0;background:#eaf1ff}button small{display:block;font-variant-numeric:tabular-nums}img{width:49px;height:85px;border-radius:5px;object-fit:cover}
strong{font-size:13px;color:#235699;display:block}p{margin:3px 0 12px}button span{font-size:15px}
@media(max-width:760px){main{display:block;margin:0 auto;padding:0 12px}aside{top:0;background:#f3f4f7;padding:8px 0}video{max-height:44vh}dl{gap:14px}b{font-size:17px}h1{font-size:20px}}
</style>
<main>
<aside><video controls playsinline preload="metadata" src="film.mp4" poster="frame-0.png"></video><div><a href="film.mp4" download>下载成片</a>　<a href="captions.srt" download>字幕</a>　<a href="metrics.csv" download>耗时与费用</a></div></aside>
<section><small>Stickman Animation Maker　/　中文科普 · 首次成片</small><h1>${encodeText(brief)}</h1>
<dl><div><dt>成片</dt><dd><b>${stamp(seconds)}</b> · ${metrics.length} 镜</dd></div>
<div><dt>总耗时含排错</dt><dd><b>${stamp(timing.elapsed)}</b></dd></div>
<div><dt>模型费估算</dt><dd><b>¥${costs.estimated.toFixed(3)}</b></dd></div></dl>
<h2>逐镜查看</h2><small>点击跳到对应片段。缩略图为 AI 首帧，右侧费用只计视频。</small>
${metrics.map((m,i)=>`<button data-at="${m.start}"><img alt="" src="frame-${i}.png"><span>
<strong>镜头 ${i+1}　${stamp(m.start)} – ${stamp(m.end)}　¥${m.videoCNY.toFixed(2)}</strong>${encodeText(m.line)}
<small>生图 ${m.imageSeconds}s　排队 ${m.queue}s　执行 ${m.running}s　视频提交至保存 ${m.wall}s</small>
</span></button>`).join('')}
<footer>并行任务耗时不能直接相加。视频 ¥${costs.video.toFixed(2)}，生图约 ¥${costs.images.toFixed(2)}，文本约 ¥${costs.text.toFixed(4)}。本地配音和合成未计算机器成本。<br>这是未经手动剪辑或科普修订的测试样片，发布前需要核对科学表述。</footer>
</section></main>
<script>
const video=document.querySelector('video'),list=Array.from(document.querySelectorAll('button'))
function mark(){const current=list.filter(b=>Number(b.dataset.at)<=video.currentTime).pop()
for(const b of list)b.setAttribute('aria-current',String(current===b))}
for(const b of list)b.onclick=()=>{video.currentTime=Number(b.dataset.at);mark();video.play().catch(()=>{})}
video.ontimeupdate=mark;mark()
</script></html>`
writeFileSync(join(dir,'watch.html'),doc)

