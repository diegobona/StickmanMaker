'use strict'
const {world} = require('./world.cjs')
const {prop} = require('./props.cjs')
const {drawFrame} = require('./performance.cjs')
const {Path2D} = require('@napi-rs/canvas')
const story = require('./script.json')
const cast = story.groups.map((_, i) => require('./cast' + i + '.cjs').drawActor)
const clamp = n => Math.max(-1, Math.min(1, n))

function joint([x,y], [u,v], a, b, bend=1) {
  const dx = u-x, dy = v-y, d = Math.hypot(dx,dy) || 1e-5
  const angle = Math.atan2(dy,dx) + Math.sign(bend)*Math.acos(clamp((a*a+d*d-b*b)/(2*a*d)))
  return [x+a*Math.cos(angle),y+a*Math.sin(angle)]
}

function frame(ctx,t,tl) {
  const line = tl.lines.find(r=>t<r.end) || tl.lines.at(-1)
  const u = Math.min(1,Math.max(0,(t-line.start)/(line.end-line.start)))
  const layer = fn => {
    ctx.save()
    ctx.beginPath()
    try { fn() } finally { ctx.restore() }
  }
  const api = {
    line,u,
    world:(id,p={layer:'back'}) => layer(()=>world(ctx,id,t,p)),
    prop:(id,p={}) => layer(()=>{
      ctx.translate(p.x??0,p.y??0)
      ctx.rotate(p.angle??0)
      ctx.scale(p.scale??1,p.scale??1)
      prop(ctx,id,t,{u,...p})
    }),
    actor:(id,p={}) => layer(()=>{
      const named = story.characters.findIndex(a=>a.name===id)
      if (named>=0) id=named
      else if (/^\d+$/.test(id)) id=+id
      const actor = story.characters[id]
      const index = actor ? story.groups.findIndex(g=>g.includes(id)) : 0
      const name = actor?.name ?? id
      const talking = line.speak && line.speaker===name && t>=line.voiceStart && t<line.voiceEnd
      const mouth = talking ? (line.mouth[Math.floor((t-line.voiceStart)*30)]??0) : 0
      const phase = (t + (String(name).charCodeAt(0)%27)/9) % 3.37
      const look = line.looks[id] ?? actor?.portrait
      const pose = {x:tl.size[0]/2,y:tl.size[1]*.8,h:tl.size[1]*.46,face:1,lean:0,tilt:0,
        walk:0,stride:0,mood:'neutral',gaze:0,blink:Math.max(0,1-Math.abs(phase-.12)*14),mouth,look,...p}
      const {x,y,h}=pose
      if (!(h>0)) return
      ctx.translate(x,y)
      ctx.scale(h/100,h/100)
      function paint(path,fill,stroke,width=1) {
        if (fill) {ctx.fillStyle=fill; ctx.fill(path)}
        if (stroke) {ctx.strokeStyle=stroke; ctx.lineWidth=width; ctx.stroke(path)}
      }
      ctx.lineJoin=ctx.lineCap='round'
      const rig = {
        joint,local:([a,b])=>[(a-x)*100/h,(b-y)*100/h],
        path:(d,...args)=>paint(new Path2D(d),...args),
        oval:(cx,cy,rx,ry,...args)=>{
          const path=new Path2D()
          path.ellipse(cx,cy,Math.abs(rx),Math.abs(ry),0,0,Math.PI*2)
          paint(path,...args)
        }
      }
      cast[index](ctx,id,pose,t,rig)
    })
  }
  layer(()=>drawFrame(ctx,t,tl,api))
}

module.exports = {frame}
