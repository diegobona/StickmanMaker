// All contact points are in the shared 540x960 stage before camera projection.
function tweenPoint(a,b,r,arc=0){return [mix(a[0],b[0],r),mix(a[1],b[1],r)-arc*4*r*(1-r)]}
function offsetAt(x,y,dx,dy,ang){return [x+dx*cos(ang)-dy*sin(ang),y+dx*sin(ang)+dy*cos(ang)]}
function clockOf(start,end,sec=1.26){return go(t,start,start+min(sec,.91*(end-start)))}
function leadPose(x,y,z=1.26,pose='hold-pose',phase=u){
 return motion(pose,phase).map(([a,b])=>[x+z*a,y+z*b])
}
function putActor(j,z,m,opts={}){
 layer(0,0,0,z,()=>actor(j.map(pt=>pt.map(v=>v/z)),m,opts))
}
function handFront(pt,angle=0,small=1){
 layer(...pt,angle,small,()=>{
  circ(0,0,7.5,ink)
  line([0,-2,6,-5],5)
  line([2,3,7,2],4)
 })
}
function placeLegs(j,x,y,z,stance=1){
 for(let side of [-1,1]){
  const k=side<0?7:9
  const xx=x+side*26*z*stance
  const length=max(72.1*z,Math.hypot(xx-j[1][0],y-j[1][1])*.5+.12)
  limb(j,1,k,k+1,xx,y,-1,length)
 }
}
// Aim the torso into the reach before solving the elbow. Fixed leg anchors do
// not follow the wrist. Independent targets still get distance-checked.
function workPose({x=164,y=651,z=1.26,hand,other=null,lean=0,dip=0,eye=.66,expression=q.expression,blink=false,angle=0,seated=0}){
 const j=leadPose(x,y,z),breath=2.1*sin(t*3.5)
 const cue=t-q.cue
 const effort=sin(PI*go(cue,-.21,.07))**2,settle=sin(PI*go(cue,.07,.57))**2
 lean+=-4.4*effort+3.2*settle
 dip+=3.7*effort-2*settle
 let hipX=x+lean*.18,hipY=y-z*141+dip*.36+seated*24
 if(setup().siteSeat&&seated){
  hipY=y-z*141+35
  layer(x-270,0,0,1,()=>propSeat(hipY+5,y))
 }
 j[1]=[hipX,hipY]
 placeLegs(j,x,y,z)
 if(seated>0){
  for(const side of [-1,1]){
   const k=side<0?7:9
   const contact=setup().footDown?smooth(actionTime()):0
   const ground=setup().onFloor?0:1-contact
   const fx=x+side*26*z+seated*(46+ground*4)
   const fy=y-seated*ground*28
   limb(j,1,k,k+1,fx,fy,-1,max(74*z,Math.hypot(fx-j[1][0],fy-j[1][1])*.5+.1))
  }
 }
 let sx=hipX+lean,sy=hipY-87*z+dip*.65+breath+.0039*lean*lean
 const reach=2*61*z
 for(const pt of [other,hand]){
  if(!pt)continue
  const dist=Math.hypot(pt[0]-sx,pt[1]-sy)
  if(dist>reach-3){
   const k=1-(reach-3)/dist
   sx+=k*(pt[0]-sx);sy+=k*(pt[1]-sy)
  }
 }
 j[2]=[sx,sy];j[0]=[sx+.22*(sx-hipX)+2,sy-41*z+breath+abs(lean)*.08]
 const back=other||[hipX-22*z+3*sin(t*3.5),hipY+30*z]
 limb(j,2,3,4,...back,1,61*z)
 limb(j,2,5,6,...hand,1,63*z)
 shadow(x+12,y+6,92*z,10)
 putActor(j,z,expression,{seated,look:eye,down:cap((hand[1]-j[0][1])/235,-.67,.78),blink,
  angle:angle+.0018*lean+.028*sin(t*3.1),sweat:expression==='scared'})
 if(seated===0)checkFeet(y)
 return j
}
function observeAction(render){
 const d=setup(),respond=smooth(go(t,q.cue,q.cue+.36))
 const j=motion('hold-pose',u)
 shadow(81,657,70)
 layer(81,651,0,.97,()=>actor(j,'focused',{guest:d.observer==='guest',talk:false,
   look:.81,down:.1+.32*respond,angle:.045+.055*respond}))
 // Apply one transform to both the reaching hand and the held object.
 layer(137,651,0,.74,()=>{c.translate(0,-651);render()})
 const stats=currentStats()
 stats.observerFrames=(stats.observerFrames||0)+1
}
function frameScene(render){
 const d=setup()
 const [zoom,cx,cy]=d.observer?[1,270,405]:d.camera
 const push=zoom>1?.036*(d.join?1:smooth(u)):0
 layer(270,405,0,zoom+push,()=>{
  c.translate(-cx,-cy)
  scenery()
  if(d.observer)observeAction(render)
  else render()
  if(q.mode==='memory'||d.site?.plane==='imagined')memoryFrame()
 })
 nearPlane()
}
function walkCycle(x,y,z,travel,phase,dir,obj,guest,portable=null){
 const stride=116,steps=travel/stride
 const j=leadPose(x,y,z),swing=sin(steps*PI)
 j[1]=[x,y-127*z+abs(swing)*7];j[2]=[x+15,y-215*z+abs(swing)*7]
 j[0]=[x+21,y-256*z+abs(swing)*8]
 // Each foot is locked in world space for its stance phase.
 for(let side of [-1,1]){
  const k=side<0?7:9,h=side<0?3:5
  const v=steps+(side>0?1:0)+.5,cycle=floor(v/2),local=v-2*cycle
  const planted=travel+stride*(.5-local)
  const foot=planted+stride*2*smooth(local-1)
  const lift=local>1?sin(PI*(local-1)):0
  limb(j,1,k,k+1,x+foot-travel,y-40*lift,-1,74*z)
  const swingX=side*58*swing
  limb(j,2,h,h+1,x+16+swingX,y-119*z-abs(swingX)*.43,1,59*z)
 }
 shadow(x,y+4,90*z)
 putActor(j,z,q.expression,{guest,freeArms:!obj&&!portable,angle:.08+.035*sin(steps*TAU),look:.86})
 if(portable){
  const [w,h]=heldShape(portable),[hx,hy]=j[6],angle=.16*swing
  const center=offsetAt(hx,hy,.64*w,-2,angle)
  paintPortable({...portable,w,h,x:center[0],y:center[1],angle,scale:1,
    fold:+(portable.form==='folded'),crush:+(portable.form==='crumpled'),split:+(portable.form==='torn')})
  handFront(j[6],angle)
  checkGrip(offsetAt(...center,-.64*w,2,angle))
  sampleObject(...center,center[1]+h)
 }
 if(obj){
  const angle=.23*swing,grip=measureProp(obj).grip
  const center=offsetAt(...j[6],-grip[0],-grip[1],angle)
  artProp(obj,...center,angle)
  handFront(j[6]);checkGrip(j[6]);sampleObject(...center,center[1]+measureProp(obj).half)
 }
}
function drawRestingProps(d){
 if(d.table.length&&!d.low){
  workbench()
  for(const [key,x] of d.table)if(key!=='planter')artProp(key,x,deskTop-measureProp(key).half-1)
 }
}
function freeGesture(){
 const d=setup(),a=q.action,r=actionTime()
 const singing=d.song!==undefined&&t>=d.song
 const recovering=d.shared&&directions[index-1].action==='breathe'&&a==='inspect'&&q.outcome==='neutral'
 const m=d.laugh==='lead'?'joy':d.relief||singing||d.laugh?'smile':d.nervous?'worried':recovering?'focused':q.expression
 drawRestingProps(d)
 if(d.siteSeat){
  workPose({x:166,seated:1,hand:[238,467+4*sin(t*2)],other:[163,488],lean:7,eye:.78})
  return
 }
 if(a==='move'&&q.direction==='up'){
  const up=smooth(r),x=164+53*up
  workPose({x,z:1.22,hand:[239+16*up,515-34*up],other:[119+54*up,510-38*up],
    lean:32*sin(r*PI)+7,dip:24*(1-up),seated:1-up,blink:r<.11,angle:.09-.16*up})
  return
 }
 if(a==='run'||a==='move'){
  const dir=q.direction==='left'?-1:1
  const travel=cap((t-q.cue)/(q.end-q.cue))*328
  layer(dir<0?540:0,0,0,1,()=>{c.scale(dir,1);walkCycle(96+travel,651,1.16,travel,r,dir,d.carry)})
  return
 }
 const eyes=(a==='close'||a==='open')&&/\beyes?\b/i.test(q.text)
 const tiltToTarget=a==='inspect'&&/\b(look(?:ed|ing)?|glance(?:d)?|gaze(?:d)?|peer(?:ed)?) (?:straight )?(up|down)\b/i.test(q.text)
 const gaze=tiltToTarget?(q.direction==='down'?1:-1)*smooth(go(t,q.cue,q.cue+min(.45,D*.53))):0
 const pose=d.gesture||gestureFor(a,m)
 const phase=go(t,q.cue,q.end),advance=smooth(r*3)
 const before=d.shared&&directions[index-1].gesture
 const start=before?motion(before,1):motion('hold-pose',u)
 const j=blend(start,motion(pose,phase),before?smooth(go(p,0,min(.37,D*.4))):advance)
 const inhale=a==='breathe'?sin(PI*(d.song>q.cue?go(t,q.cue,d.song):phase)):0
 if(inhale>0)for(let k=0;k<3;k++)circ(d.table.length?159:265,418,94+84*inhale+30*k,null,'#ffffffb0',4)
 for(let k of [0,2])j[k][1]+=1.3*sin(t*4)-inhale*11
 if(q.binding==='body'&&a==='show'&&q.direction==='up'&&pose!=='wave'){
  const up=smooth(go(r,0,.77))
  limb(j,2,5,6,59+16*sin(PI*up),-138-182*up,1,62)
 }
 const z=1.36,y=652,root=d.table.length?159:262
 let anchor,held
 if(d.restItem){
  const grip=measureProp(d.restItem).grip
  held=[root+104,426+5*sin(t*3)]
  anchor=offsetAt(...held,...grip,0)
  limb(j,2,5,6,(anchor[0]-root)/z,(anchor[1]-y)/z,1,62)
 }
 shadow(root,y+4,103)
 if(gaze){j[0][0]+=abs(gaze)*5;j[0][1]+=gaze*5}
 layer(root,y,0,z,()=>actor(j,m,{freeArms:!held,angle:.057*sin(3*t)+gaze*.28,down:gaze*.8,talk:singing||(a==='speak'&&(!q.mode||q.mode==='dialogue')),blink:inhale>.23||(eyes&&(a==='close'?r>.16:r<.24)),look:.2+sin(t*2)*.21}))
 if(singing)singingNotes(root,false)
 if(held){
  artProp(d.restItem,...held)
  handFront(anchor)
  checkGrip(anchor)
  sampleObject(...held,held[1]+measureProp(d.restItem).half)
 }
 if(q.item){
  if(q.parked){if(!d.table.length)workbench();artProp(q.item,d.stand,deskTop-measureProp(q.item).half)}
  else artProp(q.item,404,440)
 }
 // Review terms belong in the job report, never on the character layer.
 if(a==='think'&&m!=='smile')slip(377,247,'?',lemon,.07,.82)
 if(a==='celebrate'&&r>0)for(let k=0;k<7;k++)spark(80+k*62,228+51*sin(t*5+k),13,lemon,t)
}
function playInstrument(){
 const a=q.action,phase=go(t,q.cue,q.end),playing=a==='use'&&phase>0
 const breathe=a==='breathe'?sin(PI*phase):0
 const energy=playing?min(1,phase*13,(1-phase)*12):0
 const listening=a==='inspect'?sin(PI*phase):0
 const freeze=a==='stop'?smooth(go(t,q.cue,q.cue+.24)):0
 const nod=energy*sin((t-q.cue)*12),sway=(1-freeze)*sin(t*2.4)*5+energy*9*sin(phase*TAU)
 const cx=243+sway,cy=462-8*breathe+3*nod
 const tilt=-.035-.12*energy+.04*sin(t*2.5)*(1-freeze)
 const strum=energy*sin((t-q.cue)*16)
 const guitar=q.item==='guitar'
 const fret=offsetAt(cx,cy,104+energy*13*sin(phase*TAU)-listening*18,-37,tilt)
 const wrist=offsetAt(cx,cy,-8+6*strum+listening*14,9+21*strum-listening*21,tilt)
 const g=leadPose(211,649,1.32)
 g[1]=[211+sway*.6,467];g[2]=[223+sway,369-12*breathe+4*nod]
 g[0]=[229+sway*1.45+listening*18,311-19*breathe+9*nod+6*sin(t*2)*(1-freeze)+13*listening]
 placeLegs(g,211,649,1.32,1.58)
 limb(g,2,3,4,...fret,1,82)
 limb(g,2,5,6,...wrist,1,75)
 shadow(221,653,141)
 if(breathe>0)for(let i=0;i<3;i++)circ(229,384,115+62*breathe+i*21,null,'#ffffff84',3)
 putActor(g,1.32,q.expression,{blink:breathe>.26,look:q.expression==='scared'?sin(t*6)*.7:.54,
  down:a==='inspect'?.78:.22,angle:.06+nod*.12-.16*breathe+.19*listening,sweat:q.expression==='scared'})
 checkFeet(649)
 line([225+sway,367,cx-49,cy+7],9,wood)
 if(guitar)layer(cx,cy,tilt,1,()=>{
  path([-25,-40,'q',-74,-52,-76,5,'q',-79,85,-15,61,'q',2,50,22,48,'q',61,48,55,-1,'q',46,-41,18,-28,'q',1,-23,-25,-40],rust,ink,5)
  path([-24,-36,'q',-66,-45,-70,6,'q',-74,75,-16,55,'q',5,45,27,43,'q',53,42,51,1,'q',42,-36,19,-22,'q',3,-15,-24,-36],orange,cream,3)
  circ(0,6,24,lemon,ink,3);circ(0,6,19,wood,ink,3)
  layer(-36,21,-.39,1,()=>{
   rect(51,-11,132,22,wood,ink,4,3)
   for(let i=0;i<10;i++)line([64+i*12,-9,64+i*12,9],2,butter)
   rect(0,-17,9,34,plum,ink,3,3)
   rect(178,-15,44,30,tan,ink,4,7)
   for(let s of [-1,1])for(let i=0;i<3;i++)circ(186+i*13,s*16,4,cream,ink,2)
   for(let i=-2;i<=2;i++)line([6,i*3.3,208,i*3.3],1.1,white)
  })
  line([-61,28,'q',-61,45,-42,50],4,cream)
 })
 else icon(q.item,cx+28,cy-8,178,tilt)
 line([...g[5],...g[6]],10);handFront(g[6],0,1.18);handFront(g[4],0,1.15)
 if(guitar){checkGrip(fret,4);checkGrip(wrist);sampleObject(cx,cy,cy+72)}
 if(playing)for(let k=0;k<3;k++){
  const v=((t-q.cue)*.82+k/3)%1
  fade(min(1,5*v,4*(1-v)),()=>layer(383+44*sin(k*3+v*4),355-v*224,.15,.93,()=>{
   line([6,0,6,-31,22,-27],9);line([6,0,6,-31,22,-27],5,lemon);circ(0,0,10,lemon,ink,2,7)
  }))
 }
 if(feature('audience')||feature('clap'))for(let i=0;i<8;i++){
  const clapping=feature('clap')&&t>=q.cue
  const x=12+i*76,k=clapping?14*sin(11*t+i):0
  circ(x,694+k*.36,56,plum,ink,3)
  if(clapping)for(let s of [-1,1])line([x+35*s,678,x+s*(20+k),604+8*sin(6*t+i)],11,navy)
 }
}

function gestureFor(a,m){
 return ({think:m==='smile'?'sigh-relief':'think',struggle:'sad-slump',speak:'present',
  celebrate:'cheer',stop:'stop-hand',rest:'stretch-yawn',breathe:'calm-breathe',compare:'shrug',
  inspect:'look-around',show:'present',reach:'point',write:'note-take-standing',
  react:m==='joy'?'laugh-hard':m==='worried'?'nervous-fidget':'listen-nod'})[a]||'hands-on-hips'
}
