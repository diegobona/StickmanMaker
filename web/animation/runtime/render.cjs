'use strict'
const {spawn} = require('node:child_process')
const {once} = require('node:events')
const {createCanvas,GlobalFonts} = require('@napi-rs/canvas')
const {frame} = require('./stage.cjs')
const tl = require('./timeline.json')
const [w,h]=tl.size
GlobalFonts.registerFromPath('/mnt/c/Windows/Fonts/msyhbd.ttc','YH')
const canvas=createCanvas(w,h), ctx=canvas.getContext('2d')
const font=Math.round(Math.min(w/18,h/25))
const face=font+'px YH'
function wrap(text) {
  ctx.font=face
  const rows=[]
  let part=''
  for (const ch of text) {
    if (part && ctx.measureText(part+ch).width>w*.86 && !'！？。，、；：”’'.includes(ch)) {
      rows.push(part)
      part=''
    }
    part+=ch
  }
  if (part) rows.push(part)
  return rows
}
const subtitles=tl.lines.filter(l=>l.speaker && l.text).map(l=>({...l,rows:wrap(l.text)}))
function subtitle(t) {
  const l=subtitles.find(l=>t>=l.voiceStart && t<l.voiceEnd)
  if (!l?.rows.length) return
  const progress=(t-l.voiceStart)/(l.voiceEnd-l.voiceStart)
  let i=0, letters=0
  while(i+1<l.rows.length && (letters+=l.rows[i].length)<progress*l.text.length) i++
  const start=i-i%2, rows=l.rows.slice(start,start+2)
  ctx.save()
  ctx.font=face
  ctx.textAlign='center'
  ctx.textBaseline='middle'
  const y=h*.93-(rows.length-1)*font*1.24
  const width=Math.min(w*.97,Math.max(...rows.map(r=>ctx.measureText(r).width))+font*.8)
  ctx.fillStyle='rgba(8,13,23,.74)'
  ctx.beginPath()
  ctx.roundRect((w-width)/2,y-.78*font,width,font*(.32+rows.length*1.24),font*.28)
  ctx.fill()
  ctx.fillStyle='white'
  rows.forEach((row,k)=>ctx.fillText(row,w/2,y+k*font*1.24,w*.92))
  ctx.restore()
}
async function render() {
  const ffmpeg = spawn('ffmpeg',['-v','error','-y','-f','rawvideo','-pix_fmt','rgba','-s',w+'x'+h,
    '-r','30','-i','-','-an','-c:v','libx264','-preset','veryfast','-crf','16','-pix_fmt','yuv420p','video.mp4'],
    {stdio:['pipe','ignore','inherit']})
  const ended=once(ffmpeg,'close')
  ffmpeg.stdin.on('error',err=>{throw err})
  for(let f=0; f<tl.seconds*30; f++) {
    const t=f/30
    ctx.resetTransform()
    ctx.clearRect(0,0,w,h)
    frame(ctx,t,tl)
    subtitle(t)
    const bytes=ctx.getImageData(0,0,w,h).data
    if(!ffmpeg.stdin.write(bytes)) await once(ffmpeg.stdin,'drain')
  }
  ffmpeg.stdin.end()
  if ((await ended)[0]!==0) throw Error('encoding failed')
}
render().catch(e=>{ console.error(e); process.exit(1) })
