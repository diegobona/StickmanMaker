import { bytes, hex, mac, token } from '../commerce/db.ts'
import { localPreview } from '../commerce/worker.ts'
import type { BillingEnv } from '../commerce/billing.ts'
const page = String.raw`<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>动画制作监控 · Stickman Animation Maker</title>
<style nonce="__NONCE__">
:root {
  color-scheme: dark;
  --a7s-paper: #0c1f28;
  --a7s-vellum: #102630;
  --a7s-surface: #142b35;
  --a7s-ink: #edfaf7;
  --a7s-ink-muted: #adc4c8;
  --a7s-hairline: #2c4852;
  --a7s-hairline-strong: #48636e;
  --a7s-wash: #203b46;
  --a7s-seal: #66e1c3;
  --a7s-seal-text: #67e1c5;
  --a7s-seal-soft: #1c4444;
  --a7s-warning: #ffd185;
  --a7s-sans: "Segoe UI", -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
}
:root[data-theme="light"] {
  color-scheme: light;
  --a7s-paper: #fcfefb;
  --a7s-vellum: #f4f9f7;
  --a7s-surface: #fff;
  --a7s-ink: #102f37;
  --a7s-ink-muted: #506970;
  --a7s-hairline: #cddeda;
  --a7s-hairline-strong: #a2bdb9;
  --a7s-wash: #eaf4f1;
  --a7s-seal: #08796b;
  --a7s-seal-text: #057367;
  --a7s-seal-soft: #d9f5ed;
  --a7s-warning: #884e08;
}
*{box-sizing:border-box}body{margin:0;background:var(--a7s-paper);color:var(--a7s-ink);font:15px/1.6 var(--a7s-sans);font-variant-numeric:tabular-nums}
header{background:var(--a7s-vellum);color:var(--a7s-ink)}header div,main{max-width:1480px;margin:auto;padding:22px 4%}
header div,nav,.line{display:flex;align-items:center;gap:12px;flex-wrap:wrap}header span{margin-left:auto;color:var(--a7s-seal-text)}
h1,h2,p{margin:0}h1{font-size:22px}h2{font-size:18px}section,article{background:var(--a7s-surface);border:1px solid var(--a7s-hairline);border-radius:12px;padding:18px;min-width:0}
.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:20px}small,th{color:var(--a7s-ink-muted);font-weight:500}
article b{display:block;font-size:26px}button,input,select{font:inherit;border:1px solid var(--a7s-hairline-strong);padding:7px 12px;border-radius:7px;background:var(--a7s-wash);color:inherit;max-width:100%}
::placeholder{color:var(--a7s-ink-muted);opacity:1}:focus-visible{outline:2px solid var(--a7s-seal);outline-offset:2px}
button{cursor:pointer}button:hover,button.active{background:var(--a7s-seal-soft);color:var(--a7s-seal-text);border-color:var(--a7s-seal)}nav{margin-bottom:16px}input{flex:1;min-width:160px}
.split{display:grid;grid-template-columns:minmax(260px,31%) minmax(0,1fr);gap:18px}
#jobs{max-height:76vh;overflow:auto;padding-right:6px}#jobs button{width:100%;margin-bottom:8px;text-align:left;padding:14px}
#jobs b,#jobs span{display:block;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}#jobs span{color:var(--a7s-ink-muted);font-size:13px}
.line{margin:14px 0}.scroll{overflow:auto}table{border-collapse:collapse;width:100%;white-space:nowrap;font-size:13px}
th,td{padding:8px 10px;text-align:left;border-bottom:1px solid var(--a7s-hairline)}th{background:var(--a7s-wash)}
.warn{color:var(--a7s-warning);background:color-mix(in srgb,var(--a7s-warning) 10%,var(--a7s-surface));padding:8px;border-radius:6px;margin-top:10px}h2,p{overflow-wrap:anywhere}
video{max-height:54vh;width:100%;background:#14221f;border-radius:10px}#info p{margin:6px 0}#info h2{margin:14px 0 8px}
@media(max-width:830px){.metrics{grid-template-columns:1fr 1fr}.split{display:block}#jobs{max-height:31vh}section{margin-top:12px}article b{font-size:21px}}
</style>
<header><div><h1>Stickman Animation Maker　/　动画监控</h1><span id="state" role="status">正在验证访问权限</span></div></header>
<main hidden>
  <div class="metrics" id="metrics"></div>
  <nav><input id="search" placeholder="搜索标题或任务编号" aria-label="搜索任务"><select id="filter" aria-label="状态"><option>全部任务</option><option>制作中</option><option>已交付</option><option>异常</option></select><button id="refresh">刷新</button><small>每 8 秒自动更新</small></nav>
  <div class="split"><aside id="jobs"></aside><section><div id="info"></div><div id="player"></div><div id="detail"></div></section></div>
</main>
<script nonce="__NONCE__">
try {
  if (localStorage.getItem('stickman.theme') === 'light') document.documentElement.dataset.theme = 'light'
} catch {}
const $ = id => document.getElementById(id)
if(location.hash)history.replaceState(null,'',location.pathname)
const main = document.querySelector('main')
const money = v => v == null ? '—' : '¥'+Number(v.toFixed(7))
const duration = t => t == null ? '—' : Math.floor(Math.round(t)/60)+'分'+(Math.round(t)%60)+'秒'
const stamp = t => t ? new Date(t*1000).toLocaleString('zh-CN',{hour12:false}) : '—'
const label = j => !j.finished?'制作中':j.movie?'已交付':'异常'
const ref = j => j.owner+'/'+j.id
let jobs=[], selected='', url='', generation=0, busy=false
function node(parent,tag,text,css) {
  const el=document.createElement(tag)
  if (text!=null) el.textContent=text
  if (css) el.className=css
  parent.append(el)
  return el
}
function action(parent,text,fn,css){node(parent,'button',text,css).onclick=fn}
function clearVideo(){if(url)URL.revokeObjectURL(url);url='';$('player').replaceChildren()}
async function request(path) {
  const r=await fetch('/api/admin/animation/'+path,{cache:'no-store',redirect:'error'})
  if(!r.ok)throw Error('监控服务暂不可用')
  return r
}
function list(){
  const area=$('jobs');area.replaceChildren()
  const filtered=jobs.filter(j=>(j.title+j.id).toLowerCase().includes($('search').value.toLowerCase()) &&
    ($('filter').value==='全部任务'||label(j)===$('filter').value||($('filter').value==='异常'&&(j.warning||j.cost?.pending))))
  if(!filtered.some(j=>ref(j)===selected)){selected=filtered[0]?ref(filtered[0]):'';clearVideo()}
  for(const j of filtered){
    const b=node(area,'button',null,ref(j)===selected?'active':'')
    node(b,'b',j.title||j.id);node(b,'span',label(j)+' · '+j.id.slice(0,8)+' · '+duration(j.elapsed))
    node(b,'span',stamp(j.submitted)+' · '+money(j.cost?.cny))
    b.onclick=()=>{selected=ref(j);clearVideo();list()}
  }
  const id=++generation
  show(jobs.find(j=>ref(j)===selected),id).catch(e=>{if(id===generation)$('detail').textContent=e.message})
}
async function show(j,id){
  const box=$('info'),detail=$('detail');box.replaceChildren();detail.replaceChildren()
  if(!j){box.textContent='暂无匹配任务';return}
  const c=j.cost||{},b=j.budget||{},used=(c.cny||0)-(c.draft||0),path=ref(j)
  node(box,'small',j.id+' · '+(j.model||'历史版本')+' · '+(j.duration||'—')+' 秒')
  node(box,'h2',j.title);node(box,'p',j.stage)
  if(j.warning)node(box,'p',j.warning,'warn')
  node(box,'p','制作 '+duration(j.elapsed)+'　首版 '+duration(j.playableSeconds)+'　排队 '+duration(j.queue)+'　含编剧 '+duration((j.elapsed||0)+(j.draftSeconds||0)))
  if(b.timeLimit)node(box,'p','制作上限 '+duration(b.timeLimit)+' / '+money(b.limit)+'　剩余 '+duration(Math.max(0,b.timeLimit-j.elapsed))+' / '+money(Math.max(0,b.limit-used))+'（按已结算计算）')
  node(box,'p','制作 '+money(used)+'　编剧 '+duration(j.draftSeconds)+' / '+money(c.draft)+'　模型 '+money(c.base)+'　生图 '+money(c.images)+'　自检 '+money(c.check))
  node(box,'p','已结算 '+money(c.cny)+'　待核 '+(c.pending||0)+' 笔　退款 '+(c.refunded||0)+' 笔　未确认预留 '+money(c.modelHold||0))
  node(box,'p','制作请求 '+(j.requestCount||0)+' 次　生图 '+(j.imageCount||0)+' 次　Token '+(j.estimatedTokens?'约 ':'')+(j.productionTokens||0).toLocaleString()+'　抽帧复核 '+(j.reviewFramesSent?'已送达':'未确认'))
  node(box,'p',j.points==null?'历史任务 · 未扣积分':(j.finished?j.movie?'已扣除 ':'已退回 ':'已预留 ')+j.points+' 积分')
  const buttons=node(box,'div',null,'line')
  for(const [name,what,yes] of [['当前成片','original',j.movie],['上一版','previous',j.previous],['自检版','checked',j.inspected]]){
    if(yes)action(buttons,name,async()=>{
      try{const blob=await (await request(path+'/'+what)).blob();if(path!==selected)return
        clearVideo();const player=node($('player'),'video');player.controls=true;player.src=url=URL.createObjectURL(blob)
      }catch(e){$('state').textContent=e.message}
    })
  }
  const data=await (await request(path+'/details')).json()
  if(id!==generation)return
  const rows=data.rows,sum=k=>rows.reduce((n,r)=>n+Number(r[k]||0),0)
  node(detail,'h2','执行与费用明细')
  node(detail,'p','纯预览 '+sum('preview')+' 次　附图 '+sum('images')+' 张次　重连 '+sum('retries')+' 次　批改成功 '+data.applied+' 批　匹配失败 '+data.batchFailures+' 批　执行错误 '+data.executionErrors+' 次')
  const table=node(node(detail,'div',null,'scroll'),'table')
  const head=node(table,'tr')
  for(const h of ['请求','耗时','附图','费用','状态','重连','大小 MB','Token','预留','操作','异常','开始时间'])node(head,'th',h)
  for(const r of rows){
    const row=node(table,'tr')
    const failure=r.failures.map(f=>f.error+' · 已读 '+f.bodyBytesRead+' B').join(' / ')||r.error
    for(const x of [r.step,duration(r.seconds),r.images,money(r.cny),({settled:'已结算',refunded:'已退款',pending:'待核'})[r.state],r.retries,r.size?(r.size/1e6).toFixed(2):null,r.tokens,money(r.reserved),r.actions.join(' + '),failure,stamp(r.started)])node(row,'td',x??'—')
  }
}
async function refresh(){
  if(busy)return
  busy=true
  try{
    jobs=(await (await request('jobs')).json()).jobs
    main.hidden=false
    const metrics=$('metrics');metrics.replaceChildren()
    for(const [title,value] of [['动画任务',jobs.length],['制作中',jobs.filter(j=>!j.finished).length],['已交付',jobs.filter(j=>j.movie&&j.finished).length],['任务已结算合计',money(jobs.reduce((n,j)=>n+(j.cost?.cny||0),0))]]){
      const cell=node(metrics,'article');node(cell,'small',title);node(cell,'b',value)
    }
    $('state').textContent='更新于 '+new Date().toLocaleTimeString('zh-CN');list()
  }catch(e){main.hidden=true;clearVideo();$('state').textContent=e.message}
  finally{busy=false}
}
$('search').oninput=list;$('filter').onchange=list;$('refresh').onclick=refresh
refresh();setInterval(refresh,8000)
</script>
</html>
`

export async function animationAdmin(request: Request, env: BillingEnv & { STICKMAN_ANIMATION_LOCAL?: string }) {
  const url = new URL(request.url)
  const key = env.STICKMAN_ANIMATION_LOCAL
  const headers = new Headers({
    'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
  })
  const denied = () => new Response(null, {status: 404, headers})
  if (!key || !localPreview(request, env) || request.method !== 'GET') return denied()
  if (url.pathname.startsWith('/admin/')) {
    const nonce = token()
    headers.set('Content-Type', 'text/html; charset=utf-8')
    headers.set('Content-Security-Policy', `default-src 'none'; frame-ancestors 'none'; base-uri 'none'; connect-src 'self'; media-src blob:; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'`)
    return new Response(page.replaceAll('__NONCE__', nonce), { headers })
  }
  const route = url.pathname.slice('/api/admin/animation/'.length)
  if (url.search || (request.headers.has('Origin') && request.headers.get('Origin') !== url.origin)
    || (request.headers.has('Sec-Fetch-Site') && request.headers.get('Sec-Fetch-Site') !== 'same-origin')
    || !/^(jobs|[a-f0-9]{64}\/[a-f0-9-]{36}\/(details|original|previous|checked))$/.test(route)) return denied()
  const stamp = String(Date.now())
  const path = 'operations/' + route
  const signature = hex(await mac(bytes(key), ['animation-v1', stamp, 'operations', path, '-', ''].join('\n')))
  try {
    const result = await fetch('http://127.0.0.1:19350/' + path, {
      headers: { 'x-owner':'operations', 'x-stamp':stamp, 'idempotency-key':'-', 'x-signature':signature },
      redirect:'error',
    })
    if (!result.ok) return denied()
    headers.set('Content-Type', result.headers.get('Content-Type') || 'application/json')
    return new Response(result.body, { headers })
  } catch {
    return new Response(null, { status: 503, headers })
  }
}
