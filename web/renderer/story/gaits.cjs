// Side-view locomotion. Distances, gravity arcs and contact samples all use
// the same 540 by 960 stage before the final camera transform.
const beltY=623
function gaitDirection(shot){
 const d=plan.pov,view=shot.camera
 return {space:d.place,venue:d.place,location:d.place,night:false,view,
  duo:view==='carry',mainGuest:shot.performer==='guest',action:view,
  id:shot.item,streak:1,insert:shot.item}
}
function gaitClock(e,now=t){
 let beat=(now-e.at)*e.rate,brake=0,shock=0
 if(e.brake){
  const {a,b,steps}=e.brake
  brake=go(now,a,b)
  if(now>a)beat=steps-e.rate*(b-a)*(1-brake)**2/2
  const dt=max(0,now-a)
  shock=sin(dt*8.7)*Math.exp(-2.5*dt)
 }
 return {stride:beat/2,track:e.offset+beat*e.step,beat,brake,shock}
}
function gaitAnchor(e,clock,k,x,lift,shift=0){
 const phase=(clock.stride+k*.5+shift)%1
 const rise=go(phase,e.duty,1)
 // Add one complete stride during swing. The foot enters and exits stance
 // at exactly the belt speed. Stance includes no body or camera offset.
 const dx=e.step*(e.duty-2*phase+2*smooth(rise))
 const arc=sin(PI*rise)
 return {x:x+dx,y:beltY-lift*arc**1.48,down:phase<=e.duty,phase,rise}
}
function gaitStudio(v,clock){
 const plate=backgrounds.get(setup().plate)
 if(plate)portraitPlate(setup().plate,0,1)
 else{
  bg(grad('#163767','#ffcf92',10,648))
  circ(86,379,60,'#ffe9b4')
  for(let i=-1;i<=15;i++){
   const h=43+((i+5)*99)%205
   rect(i*39,638-h,38,h,'#3a557d')
   for(let j=0;j<h-16;j+=24)rect(i*39+8,644-h+j,14,6,'#ffeac398')
  }
  for(let i=0;i<3;i++)rect(i*253+12,0,9,645,'#152c4a')
  rect(0,631,540,344,grad('#42578f','#15203b',633,955))
 }
 rect(0,0,540,960,grad('#071c4da8','#2d478300',0,330))
 rect(0,612,540,360,grad('#1f2b4b00','#0f1d3fda',617,914))
 haloAt(235,393,308,'255,242,206',.47)
 for(let i=0;i<20;i++){
  const x=(107*i+8*t)%562-11,y=121+(i*173+590-8*t)%503
  circ(x,y,1.55+sin(3*t+i)*.7,'#fffceba5')
 }
 const fast=v.kind==='run'
 if(fast)for(let i=0;i<23;i++){
  const x=570-(clock.track*1.23+i*238)%685,y=223+(i*89)%385
  line([x,y,x+39+i%6*17,y],i%3+2,'#fffae8a3')
 }
}
function gaitMachine(e,clock){
 // Deck, flywheel, illuminated travel marks and the stationary control column.
 const led=clock.brake>.08?'#ff624d':'#64d9fd'
 shadow(276,686,245,28)
 shadow(263,684,224,14)
 for(const k of [67,437])rect(k,659,42,28,'#142641',ink,5,6)
 path([431,652,470,652,451,383,423,384],'#375177',ink,6)
 line([447,593,431,394],4,'#9cc1d6')
 line([452,593,434,394],2,'#477794')
 path([383,380,453,329,475,338,443,395,387,399],'#526587',ink,5)
 path([385,377,448,327,466,332,415,385,383,388],'#1e385a',ink,5)
 line([393,377,449,334],4,led)
 line([423,395,393,415,376,415],13,ink)
 line([422,394,392,413,377,413],5,'#6685a1')
 circ(430,397,8,'#ff5a41',ink,3)
 circ(428,395,3,'#ffc592')
 if(clock.brake>0&&clock.brake<1){
  const b=clock.brake
  fade(1-b,()=>{circ(430,397,14+34*b,'#ff796644',orange,3);burst(444,348,5,35,22,-2.1,lemon,1.9,4)})
 }
 rect(29,beltY,452,36,'#243b55',ink,5,14)
 clip(40,beltY+1,394,17,()=>{
  rect(37,beltY,404,19,'#19263f')
  for(let i=0;i<13;i++){
   const x=41+42*i-clock.track%84
   path([x,beltY+1,x+19,beltY+1,x+13,beltY+12,x-6,beltY+12],i%2?'#7095a8':'#accbd2',null)
  }
 })
 path([29,640,394,640,420,610,466,610,'q',496,613,500,650,500,667,54,667,'q',28,667,29,640],'#627b9a',ink,6)
 line([37,644,393,644,422,616,462,616],3,'#cceefa')
 line([79,654,356,654],7,ink)
 line([84,654,350,654],3,'#80f3f9')
 for(let i=0;i<4;i++)line([410+i*10,654,420+i*10,634],4,ink)
 for(const [x,y,r] of [[51,648,13],[473,643,17]]){
  circ(x,y,r,'#233853',ink,3);circ(x,y,r*.56,led)
  layer(x,y,-clock.track/r,1,()=>line([-r*.42,0,r*.42,0],3,ink))
 }
}
function gaitTag(d,e,clock){
 if(plan.actionOnly)return
 const [light,dark]=accent(e.actor==='guest')
 const n=q.round+1
 const r=go(t,e.at,e.at+.19),drop=9*sin(PI*r)-18*(1-r)
 const width=146+e.label.length*39
 layer(270,79+drop,-.033,.91+.052*back(r),()=>{
  rect(-width/2+1,-30,width,77,'#132540',ink,5,24)
  rect(-width/2,-38,width,75,'#fff8e5',ink,5,23)
  rect(9-width/2,-29,70,57,light,ink,4,16)
  str(String(n).padStart(2,'0'),44-width/2,12,31,white,'Pop','center',2,dark)
  str(e.label,29,15,41,ink,'Mandarin')
  for(let k=0;k<3;k++)line([width/2-37+k*8,9,width/2-31+k*8,-10],4,light)
 })
 const gap=4,len=(380-gap*(d.events.length-1))/d.events.length
 for(let k=0;k<d.events.length;k++){
  const x=80+k*(len+gap)
  rect(x,808,len,6,'#c1e1fd5c',null,0,3)
  if(k<n)rect(x,808,len,6,k===n-1?lemon:cream,null,0,3)
 }
}
function gaitSole(pt,z,k,a,who,tip=false,hand=false){
 const [col,shade]=accent(who==='guest')
 // Rotate about the actual tip of the shoe, never about the shin.
 layer(...pt,a,z,()=>{
  if(hand){
   line([0,-7,-2,-3,10,-3],6,ink)
   line([3,-6,8,-6],3,ink)
   return
  }
  if(tip)c.translate(-18,0)
  path([-8,-2,-7,-11,1,-13,8,-8,17,-6,19,-1,17,0,-7,0],k?col:shade,ink,3.9)
  line([-6,-2,16,-2],2.6,cream)
  line([4,-8,7,-10],1.8,white)
 })
}
function gaitContact(j,role,n,a,clock,hand=false){
 const s=currentStats(),p=roleJoints.get(role)[n],target=projected(a.x,beltY)
 const output=hand?'palmContacts':'shoeContacts'
 if(!a.down)return
 s[output]=(s[output]||0)+1
 const error=Math.hypot(p[0]-target[0],p[1]-target[1])
 if(hand){s.handFrames++;s.maxGripError=max(s.maxGripError,error)}
 else{s.feet++;s.maxFloorError=max(s.maxFloorError,error)}
 const key=role+n,phaseX=j[n][0]+clock.track
 s.previousObjects??={}
 const old=s.previousObjects[key]
 if(old&&abs(t-old.t-1/F)<.0001){
  s.maxSlip=max(s.maxSlip||0,abs(phaseX-old.x))
  s.supportPairs=(s.supportPairs||0)+1
 }
 s.previousObjects[key]={x:phaseX,t}
}
function gaitPaint(j,z,e,pose,options={}){
 const who=options.who||e.actor,guest=who==='guest',s=currentStats()
 const turn=plan.pov.turns.find(v=>v.role===who&&v.a<=t&&t<v.b)
 const speaking=!!turn&&!plan.actionOnly
 const opt={guest,look:.64,angle:0,cue:e.at-.21,...options,talk:speaking,syllables:plan.speechWords}
 if(speaking)s.talker=who
 const pts=fitPose(costume(guest),j.map(([x,y])=>[x/z,y/z]),opt)
 // Draw far limbs first. Gait-specific shoes and inverse poses share the
 // site's pose sampler, hats, skin, eyes, expressions and Mandarin lip sync.
 layer(0,0,0,z,()=>{
  performerOptions(pts,opt)
  const [h,hip,neck,le,lh,re,rh,lk,lf,rk,rf]=pts
  const [col,shade]=accent(guest)
  const profile=costume(guest),size=figure.stroke(profile)
  const far='#364866'
  if(!opt.hide)actorRim(pts)
  const segment=(a,b,end,k,w)=>line([...a,...b,...end],w*size,k?ink:far)
  const arm=(a,b,k)=>{
   const base=figure.shoulder(profile,pts,k?1:-1)
   segment(base,a,b,k,7.7)
   figure.sleeve(profile,base,a,b)
   circ(...b,5.6*size,k?ink:far)
  }
  segment(hip,lk,lf,0,8.7)
  if(!opt.hide)arm(le,lh,0)
  segment(hip,rk,rf,1,8.7)
  if(opt.hide)return
  line([...hip,...neck,...h],9,ink)
  if(profile.outfit&&profile.outfit!=='classic'||profile.accessory&&profile.accessory!=='auto')figure.torso(profile,pts,opt,t)
  else layer(...neck,opt.inverted?PI:0,1,()=>{
   path([-6,5,-27,12+sin(10*t)*4,-39,9+sin(10*t)*5,-28,21,-4,12],shade,ink,3)
   rect(-12,-2,25,12,col,ink,3,5)
  })
  if(!opt.front)arm(re,rh,1)
  head(h[0],h[1],opt.angle,pose,opt)
  if(opt.front)arm(re,rh,1)
 })
 return pts[0].map(v=>v*z)
}
function gaitJoint(j,idx,to,dir,len){
 const root=idx<7?2:1,dist=Math.hypot(...to.map((v,k)=>v-j[root][k]))
 // Reach is capped by the motion planner. Solve equal-length two-bone IK.
 limb(j,root,idx-1,idx,...to,dir,max(len,dist/2+.06))
}
function gaitBox(x,y,clock){
 const bounce=sin(clock.beat*PI)*.024
 layer(x,y,bounce,1,()=>{
  shadow(0,64,118,12)
  path([-117,-94,69,-94,114,-74,114,59,-75,59,-117,43],'#c27945',ink,5)
  path([-117,-94,69,-94,114,-74,-75,-74],'#ffe1a0',ink,5)
  rect(-75,-74,189,134,'#f5b568',ink,5,3)
  path([-59,-92,-15,-92,30,-74,30,-39,22,-45,16,-39,9,-45,1,-39,1,-74],'#ffeaad',ink,2.5)
  rect(-22,-25,94,34,ink,ink,3,12)
  for(const i of [-1,1]){
   const h=(t%2.5)<.13?2:11
   circ(21+i*21,-8,12,cream,null,0,h)
   if(h>3)circ(21+i*21+sin(6*t)*7,-7,5,ink)
  }
  for(const k of [-1,1]){
   const x=-48+k*9
   line([x,39,x,18],4,'#774426');path([x-5,23,x,15,x+5,23],'#774426',null)
  }
  line([-63,44,-32,44],3,'#774426')
  for(let i=0;i<9;i++)rect(61+i*4,32,i%3?2:3,14,ink)
 })
 sampleObject(x,y,y+64)
}
function gaitBall(x,y,z,roll){
 layer(x,y,roll,z,()=>{
  circ(0,0,38,'#ffdc60',ink,4)
  for(let i=0;i<3;i++)layer(0,0,i*TAU/3,1,()=>{
   path([0,0,'q',8,-25,1,-36,'q',21,-36,33,-14,'q',16,-18,0,0],[orange,'#3a92f7',cream][i],ink,1.7)
  })
  circ(0,0,7,cream,ink,2)
  circ(-14,-19,7,'#ffffff9e')
 })
 sampleObject(x,y,y+40*z)
}

function gaitUpright(e,clock){
 const k=e.kind,b=clock.beat,a=PI*b,cycle=cos(a)
 const side=k==='side',toe=k==='toe',skip=k==='skip',run=k==='run',slump=k==='slump'
 const carry=k==='carry',balance=k==='balance',box=k==='box',creep=k==='creep'
 const z=carry?1.03:box?1.2:balance?1.17:1.42
 const swing=side?19:toe?23:skip?109:run?93:slump?17:creep?68:box?24:49
 const x=side?210:carry?232:slump?116:creep?138:run?168:215
 const who=carry?(e.actor==='lead'?'guest':'lead'):e.actor
 const feet=[0,1].map(n=>gaitAnchor(e,clock,n,x+(side?(n?70:-70):0),swing))
 const air=min(...feet.map(v=>beltY-v.y))
 const low=side?76:creep?80:slump?108:box?89:run?114:skip?115:toe?133:121
 const splay=side?cycle*22:7*sin(a)
 const hipX=x+splay
 const length=68*z
 const bob=-(1-cos(2*a))*(side?7:creep?6:5)
 const target=beltY-low*z+bob-.85*air
 // Lower the pelvis if either foot would be out of reach. Keep shins and
 // thighs constant in length throughout the planted phase.
 const py=max(target,...feet.map(v=>v.y-sqrt(max(0,(length*2-.8)**2-(v.x-hipX)**2))))
 const angle=(slump?1.29+.12*sin(2*a):creep?.92:run?.75:toe?-.12:k==='stride'?-.23:balance?.025*sin(a):carry?.08+.064*cycle:.085)+clock.shock*.49
 const nx=hipX+sin(angle)*83*z,ny=py-cos(angle)*83*z
 const hx=nx+sin(angle*.86)*49*z,hy=ny-cos(angle*.86)*49*z
 const j=leadPose(x,beltY,z)
 j[1]=[hipX,py];j[2]=[nx,ny];j[0]=[hx,hy]
 for(let n=0;n<2;n++){
  const pt=feet[n],sign=n?1:-1
  gaitJoint(j,8+2*n,[pt.x,pt.y],side?-sign:-1,length)
  const sway=-sign*cycle
  let hand=[nx+z*(sway*62-4),ny+z*(100-18*abs(sway))]
  let elbow=1
  if(skip)hand=[nx+sign*100*z,ny+z*(-4+26*cycle*sign)],elbow=sign
  if(k==='stride')hand=[nx+z*(sway*68+12),ny+z*(58-sway*34)]
  if(toe)hand=[nx+z*(sway*39+52),ny+z*(49+13*sign*sin(a))]
  if(side)hand=[nx+sign*90*z,ny-z*(36+sin(a)*16*sign)],elbow=sign
  if(run)hand=[nx+z*(sway*79-13),ny+z*(47-sway*49)]
  if(slump)hand=[nx+z*(sway*25+5),ny+z*104]
  if(creep)hand=[nx+z*(sway*70+22),ny+z*(54+14*sin(a+sign))]
  if(balance)hand=[nx+sign*106*z,ny+sign*cycle*12],elbow=sign
  if(carry)hand=[nx+sign*71*z,ny+z*(47+8*sin(2*a))],elbow=sign
  gaitJoint(j,4+2*n,hand,elbow,54*z)
 }
 shadow(x,625,126-air*.44,8)
 if(carry)gaitRider(e,clock,j,z)
 const pose=clock.brake>.9?'stunned':skip?'joy':slump?'worried':carry?'worried':run||creep||box?'focused':balance?'neutral':'smile'
 const turn=balance?0:slump?.66:run?.16:creep?.12:toe?-.11:angle*.24+.03*cycle
 const [headX,headY]=gaitPaint(j,z,e,pose,{who,fitted:carry||box,freeArms:true,hide:box,down:balance?-.67:slump?.74:creep?.36:0,look:side?.38*cycle:balance?0:.59,angle:turn,
  reverseCap:false,sweat:run||carry||slump,alarm:carry,front:carry||toe,holdEyes:balance})
 for(let n=0;n<2;n++){
  const pt=feet[n]
  gaitContact(j,who,n*2+8,pt,clock)
  const r=toe?.71:pt.down?0:.38*sin(TAU*pt.rise)
  gaitSole(j[8+n*2],z,n,r,who,toe)
  if(side){
   const [x,y]=j[4+n*2]
   line([x-10,y-14,x,y,x+11,y-15],9)
   line([x-10,y-14,x,y,x+11,y-15],4,orange)
  }
  if(pt.down&&pt.phase<.095&&(run||skip||carry)){
   fade(1-pt.phase/.095,()=>burst(pt.x-4,616,3,12,24,PI+.1,white,1.14,3))
  }
 }
 if(box)gaitBox(hipX,py+6,clock)
 if(carry&&clock.brake>.14)fade(sin(PI*clock.brake),()=>burst(hx+31,hy-5,4,42,24,-.93,lemon,1.36,4))
 if(balance){
  const hat=costume(who==='guest').hat
  const h=crown(costume(who==='guest'))*z
  const sway=sin(a)*8
  const center=headX+sway-(hat==='beanie'?14*z:hat==='cap'?10*z:0)
  const y=headY-h-44
  gaitBall(center,y,1.16,-sway/44)
  spark(center+42,y-22,9+2*sin(6*t),cream,t)
 }
 if(slump){
  fade(.7,()=>{for(let i=0;i<3;i++)line([hx-16+13*i,hy-43-i*4,hx-18+13*i,hy-15-i*4],4,'#48507a')})
 }
 if(creep)for(let i=0;i<3;i++)circ(hx+77+i*12,hy-23-i*6,2.8+i,white,ink,1.6)
}
function gaitRider(e,clock,host,z){
 const [x,y]=host[2]
 const swing=sin(PI*clock.beat),tilt=12*swing+clock.shock*60
 const body=leadPose(x,y,z)
 // The two legs straddle the neck. Shoulder contact and the rider's
 // seat follow the same carrier pose on every frame, including landings.
 body[1]=[x,y-7*z];body[2]=[x-49+tilt,y-131*z];body[0]=[x-53+tilt,y-180*z+18*abs(clock.shock)]
 for(let n=0;n<2;n++){
  const k=n?1:-1
  body[7+n*2]=[x+k*76*z,y-11*z]
  body[8+n*2]=[x+k*71*z,y+z*(47+8*sin(clock.beat*TAU))]
  gaitJoint(body,4+n*2,[x-42+tilt+k*99*z,y+z*(-144+26*k*swing+47*k*clock.shock)],k,57*z)
 }
 gaitPaint(body,z,e,clock.brake>.08?'stunned':'joy',{angle:-.13+.09*swing+.5*clock.shock,look:.44,holdEyes:true})
 const s=currentStats()
 s.seatFrames=(s.seatFrames||0)+1
 s.maxSeatError=max(s.maxSeatError||0,abs(body[1][1]+7*z-y))
 for(let n=0;n<2;n++){
  gaitSole(body[8+n*2],z,n,n?.28:-.22,e.actor)
  const h=host[4+n*2],foot=body[8+n*2]
  s.maxGripError=max(s.maxGripError,Math.hypot(h[0]-foot[0],h[1]-foot[1]))
  s.handFrames++
 }
}
function gaitHands(e,clock){
 const up=e.kind==='invert',a=clock.beat*PI
 const x=up?200:259,z=up?1.37:1.31
 const hands=[0,1].map(k=>gaitAnchor(e,clock,k,x,up?34:43))
 const feet=[0,1].map(k=>gaitAnchor(e,clock,k,144,45,.25))
 const neck=[x+4*sin(a),beltY-(up?140:116)-6*sin(a)**2]
 const hip=up?[neck[0]-13+7*cos(a),neck[1]-113]:[159+7*sin(a),neck[1]-18+9*cos(a)]
 const j=leadPose(x,beltY,z)
 j[0]=up?[neck[0]+64,neck[1]+24]:[neck[0]+51,neck[1]-43]
 j[1]=hip;j[2]=neck
 for(let k=0;k<2;k++){
  const hand=hands[k],foot=feet[k],dir=k?1:-1
  gaitJoint(j,4+2*k,[hand.x,hand.y],1,55*z)
  let to=[foot.x,foot.y]
  if(up){
   const spread=.38+.27*cos(a)
   const theta=dir*spread+.13*sin(2*a)
   to=[hip[0]+sin(theta)*178,hip[1]-cos(theta)*(155-17*dir*cos(a))]
  }
  gaitJoint(j,8+2*k,to,-1,68*z)
 }
 shadow(x,625,76,8)
 if(!up)shadow(144,625,69,7)
 gaitPaint(j,z,e,up?'smile':'focused',{inverted:up,angle:up?PI-.48+.07*sin(a):.1,look:up?-.55:.68,front:!up})
 for(let k=0;k<2;k++){
  gaitContact(j,e.actor,4+2*k,hands[k],clock,true)
  gaitSole(j[4+k*2],z,k,0,e.actor,false,true)
  if(!up)gaitContact(j,e.actor,8+2*k,feet[k],clock)
  gaitSole(j[8+k*2],z,k,up?PI+(k?-.35:.33):0,e.actor)
 }
}
function illustrateGaits(){
 const d=plan.pov,e=d.events[q.round],clock=gaitClock(e)
 const s=currentStats()
 s.cameraFrames=(s.cameraFrames||0)+1
 s.phaseStart??=clock.track;s.phaseEnd=clock.track
 gaitStudio(e,clock)
 gaitMachine(e,clock)
 if(e.kind==='empty'){
  const f=go(p,0,.54)
  fade(1-f,()=>{
   for(let i=0;i<11;i++){
    const a=i*2.399
    circ(210+(55+121*f)*cos(a),438+(85+81*f)*sin(a),37*(1-f)+4,white,ink,3)
   }
  })
 }else if(['invert','crawl'].includes(e.kind))gaitHands(e,clock)
 else gaitUpright(e,clock)
 gaitTag(d,e,clock)
}
