// Runs in the exact same lexical scope as the locked canvas stage.
// This file never evaluates script text. All artwork comes from local, licensed sources.
const artBank = require('../../story/assets.json')
const controls = require('../../story/catalog.json').rigs
const textures = new Map()
async function prepareProps(){
 const {loadImage}=require('@napi-rs/canvas')
 for(const key of (plan.propRequests||[]).slice(0,6)){
  if(!/^prop-[a-z]{3,24}(?:-[a-z]{3,24})?$/.test(key))continue
  try{
   const image=await loadImage(fs.readFileSync('props/'+key+'.png'))
   if(image.width<=384&&image.height<=384)textures.set(key,image)
  }catch{/* Missing sprites remain visibly unresolved and are reported. */}
 }
 const props=plan.shots.flatMap(x=>x.handling?.events.map(e=>e.after[e.key].asset)||[])
 for(const v of plan.cameraTrack||[])props.push(v.item,v.target,...(v.items||[]))
 for(const shot of plan.shots){
  if(shot.spaceCue){
   const [,mark,,stock]=siteStyle(shot.spaceCue.place)
   props.push(mark,stock)
  }
 }
 if(props.includes('red-apple'))props.push('green-apple')
 for(const key of new Set([...props,plan.support?.prop,plan.memory?.prop,...plan.shots.flatMap(x=>[x.item,x.extra,x.listeningItem,...(x.layout?.objects.map(o=>o.item)||[])])] )){
  if(!Object.hasOwn(artBank,key))continue
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="384" height="384" viewBox="0 0 32 32">'+artBank[key]+'</svg>'
  textures.set(key,await loadImage(Buffer.from(svg)))
 }
}
function contactSheet(){
 const w=198,h=352,cols=5
 const sheet=createCanvas(w*cols,h*Math.ceil(plan.shots.length/cols)),g=sheet.getContext('2d')
 plan.shots.forEach((v,i)=>{
  draw(min(v.end-.05,max(v.at+.45*(v.end-v.at),v.cue+.55*(v.end-v.cue))),v,i)
  g.drawImage(canvas,0,0,W,H,i%cols*w,floor(i/cols)*h,w,h)
 })
 fs.writeFileSync('review.jpg',sheet.toBuffer('image/jpeg',90))
}
function icon(key,x,y,size,angle=0){
 if(!textures.has(key))return
 layer(x,y,angle,1,()=>c.drawImage(textures.get(key),-size/2,-size/2,size,size))
}
function feature(name){return q.features.includes(name)}
function actionTime(){return go(t,q.cue,q.cue+min(1.2,.84*(q.end-q.cue)))}
function street(dist){
 const sunset=setup().night
 bg(grad(sunset?'#44386f':'#64c8f8',sunset?'#d9917f':'#fff8c8',32,486))
 circ(408,168,71,'#fff7ae72');circ(408,168,47,'#fff7b8',ink,2.5)
 for(let j=0;j<4;j++)cloud((j*217+95+900-dist*.05%900+t*3)%900-110,135+j%3*54,1-j*.09)
 // Periodic world coordinates avoid layer jumps when the camera crosses a tile.
 function repeat(spacing,factor,paint){
  const offset=dist*factor,base=floor(offset/spacing)
  for(let j=base-1;j<=base+1+Math.ceil(540/spacing);j++)paint(j*spacing-offset,j)
 }
 repeat(277,.07,(x,j)=>{
  const y=289+44*sin(j*2.71)
  path([x-187,459,x,y,x+208,459],j%2?'#90bdcf':'#85b4bb','#5a92ab',2)
  path([x-54,y+48,x,y,x+61,y+50,x+11,y+33,x-3,y+42,x-24,y+31],white,null)
 })
 repeat(107,.18,(x,j)=>{
  const y=350+53*sin(j*2)
  rect(x,y,110,148,j%2?'#a5ccd2':'#b6d6d0','#588594',2,5)
  for(let a=0;a<3;a++)for(let b=0;b<4;b++)rect(x+11+a*29,y+12+b*21,16,12,b%2?cream:'#7eabb4')
 })
 rect(-90,423,740,139,mint,ink,3)
 repeat(208,.39,(x,j)=>{
  const dx=sin(j)*24
  circ(x,466,130,j%2?'#6dbb82':'#8ec87b',ink,2.6,43)
  tree(x+dx,463,.53+.11*cos(j))
 })
 rect(-100,479,796,82,'#95d68a',ink,3)
 repeat(302,.7,(x,j)=>{
  if(j%3===0){
   line([x,525,x,328,'q',x+2,298,x+47,299],6)
   rect(x+28,298,47,12,navy,ink,2,5)
   if(sunset)halo(x+51,313,74,'#ffee85ac')
  }else{
   tree(x,519,.85+.13*sin(j))
   for(let k=0;k<5;k++)circ(x+34+k*19,516+6*sin(k),5,k%2?lemon:white,ink,1)
  }
 })
 rect(-90,530,740,505,'#94afbd',ink,4)
 rect(-90,533,740,21,cream,ink,3)
 repeat(135,1,(x,j)=>{
  line([x,534,x-4,552],2,'#71818f')
  rect(x+19,663,77,9,white,null,0,5)
  rect(x+54,594+11*cos(j),14,2,'#839eae')
 })
 repeat(303,1.45,(x,j)=>{
  rect(x,829,316,201,j%2?jade:teal,ink,3)
  circ(x+93,818,106,j%2?'#42977b':'#45aa83',ink,3,46)
  for(let k=0;k<6;k++)blade(x+25*k,843,.18*k-.31,42+24*sin(j*2+k),21,k%2?mint:jade)
 })
}
function wheel(x,y,r,turn,width,motor){
 layer(x,y,0,1,()=>{
  c.scale(width,1)
  circ(0,0,r-3,motor?plum:'#ffffffa0',ink,7)
  circ(0,0,r*.8,motor?tan:null,white,2)
  burst(0,0,motor?6:10,4,r*.77,turn,motor?ink:'#617184',TAU,motor?4:1.6)
  circ(0,0,5,orange,ink,2)
 })
}
function rideRig(rig){
 const {radius:r,base,seat,bar,pedal,deck,motor,tint}=rig
 const phase=smooth(actionTime()),previous=plan.shots[index-1],a=q.action
 const dir=q.direction==='left'||a==='fall'?-1:1
 const inertia=previous?.moving&&previous.item===q.item
 const rolling=q.moving?(inertia?p:max(0,t-q.cue)):0
 const advance=(v,continuing)=>continuing?v:v<.54?v*v/1.08:v-.27
 const dist=plan.shots.slice(0,index).reduce((n,x,i)=>{
  const cont=plan.shots[i-1]?.moving&&plan.shots[i-1]?.item===x.item
  return n+(x.moving?advance(x.end-(cont?x.at:x.cue),cont):0)
 },0)*254+advance(rolling,inertia)*254
 const rotation=dist/r, crank=dist/62
 const lean=a==='lean'?dir*phase:a==='fall'?(-.5-.5*phase):a==='steer'?dir*(1-phase)*.8:a==='stop'?.09*sin(t*8):.046*sin(t*4)
 const steering=a==='steer'?dir*sin(PI*cap((t-q.cue)/(q.end-q.cue)))*(q.direction==='none'?cos(PI*3*go(t,q.cue,q.end))*.52:1):0
 const drop=a==='fall'?smooth(go(actionTime(),.07,.98)):0
 const z=(q.camera==='close'?1.29:q.camera==='wide'?1.02:1.16)*(1-.15*drop)
 const x=263+lean*14+steering*44+(q.moving?17*(u-.5):0)+(drop*92)
 street(dist)
 shadow(x,624,162*z,15)
 // Pivot about the tire's ground contact, keeping both wheels planted during steering.
 layer(x,622-drop*61,-drop*.98,z,()=>{
  const L=-base/2,R=base/2
  wheel(L,-r,r,rotation,1,motor);wheel(R,-r,r,rotation,1-.35*abs(steering),motor)
  const rod=(points,w=7,col=tint)=>{line(points,w+5);line(points,w,col)}
  const sx=-base*.195,bx=base*.32,by=-bar
  if(deck){
   rod([L,-r,L+20,-r*.85,R-30,-r*.85,R,-r],9)
   if(seat)rod([sx,-r,sx,-seat],9)
  }else{
   rod([L,-r,sx,-seat+23,bx+8,-bar+26,0,-r+6,L,-r],6)
   rod([sx,-seat+4,0,-r+6],7)
  }
  if(motor){
   rect(-64,-103,115,61,tint,ink,5,22);rect(-28,-77,55,45,plum,ink,4,9)
   for(let k=0;k<3;k++)line([-14,-65+k*8,14,-65+k*8],3,white)
   circ(R-7,-bar+35,17,lemon,ink,4)
  }
  if(bar){
   rod([R,-r,bx,by+4],6)
   line([bx-16,by,bx+16,by],8)
  }
  if(seat)rect(sx-24,-seat-6,52,11,plum,ink,3,5)
  if(pedal){
   circ(0,-r+6,18,white,ink,4)
   line([-26*cos(crank),-r+6-26*sin(crank),26*cos(crank),-r+6+26*sin(crank)],5)
  }
  let j=motion('hold-pose',u)
  const hips=seat?[sx,-seat-9+2.6*sin(crank*2)]:[-10,-r-130+5*sin(2*crank)]
  const shoulder=[hips[0]+(seat?42:13)+lean*30,hips[1]-(seat?77:89)+abs(lean)*9]
  j[1]=hips;j[2]=shoulder;j[0]=[shoulder[0]+8+lean*15,shoulder[1]-42]
  for(let side of [-1,1]){
   const pos=side<0?3:5,k=side<0?7:9
   if(bar)limb(j,2,pos,pos+1,bx+side*11+6*steering,by,1,71)
   else limb(j,2,pos,pos+1,shoulder[0]+side*101,shoulder[1]+14-side*lean*41,side,56)
   let fx=side*39,fy=-r-8
   if(pedal){fx=side*26*cos(crank)-4;fy=-r+1+side*26*sin(crank)}
   else if(seat){fx=22+side*10;fy=-r-5}
   else if(side<0&&rolling&&!motor){fx-=40*max(0,sin(crank));fy+=14*sin(crank)}
   if(!q.moving&&a==='stop'&&side<0){fx=hips[0]-15;fy=-6}
   limb(j,1,k,k+1,fx,fy,-1,79)
  }
  actor(j,q.expression,{angle:.15*lean,look:.66,down:.15,sweat:abs(lean)>.5})
  if(bar)for(let side of [-1,1])checkGrip([bx+side*11+6*steering,by],side<0?4:6)
  if(pedal)for(let side of [-1,1]){
   if(!q.moving&&a==='stop'&&side<0)continue
   const k=side<0?8:10
   const target=projected(side*26*cos(crank)-4,-r+1+side*26*sin(crank))
   const stats=currentStats()
   stats.feet++
   stats.maxFloorError=max(stats.maxFloorError,Math.hypot(target[0]-lastActor[k][0],target[1]-lastActor[k][1]))
  }
 })
 if((a==='lean'||a==='steer'||a==='fall')&&q.direction!=='none'){
  // Keep the direction marker clear of the inset at every camera scale.
  const pivot=cap(x+38,295,336)
  const color=a==='steer'?teal:orange
  fade(phase,()=>{
   const yy=153
   line([pivot-dir*75,yy+14,'q',pivot,yy-35,pivot+dir*68,yy+7],9,ink)
   line([pivot-dir*75,yy+14,'q',pivot,yy-35,pivot+dir*68,yy+7],4,color)
   arrowHead(pivot+dir*69,yy+8,dir>0?.52:PI-.52,.85,color)
  })
 }else if(q.direction==='center'){
  c.save();c.setLineDash([9,9]);line([x,395,x,618],3,teal);c.restore()
  circ(x,623,12,mint,ink,3)
 }else if(rolling>0){
  for(let j=0;j<3;j++)line([32,420+j*28,62+20*sin(8*t+j)+j*9,420+j*28],4,white)
 }
 if(['lean','steer'].includes(a)||q.direction==='center'||feature('balance')){
  const target=q.direction==='center'
  balanceView(120,161,lean,target?0:steering,target)
 }
}
function balanceView(x,y,angle,steer,corrected){
 layer(x,y,0,.92,()=>{
  circ(0,4,83,ink);circ(0,0,83,white,ink,4)
  line([-54,54,54,54],4)
  c.save();c.setLineDash([6,5]);line([0,-64,0,54],2,blue);c.restore()
  // Front elevation shows support relative to the rider's center of mass.
  const shift=steer*30,tilt=angle*.43
  layer(shift,51,tilt,1,()=>{
   rect(-9,-45,18,46,plum,ink,3,8)
   line([-33,-54,33,-54],6);line([0,-21,0,-79],8)
   line([-27,-54,0,-77,27,-54],5)
   if(customLook(costume())){
    layer(0,-89,0,.34,()=>{
     figure.torso(costume(),[[0,0],[0,121],[0,39]],{},t)
     figure.drawHead(costume(),0,0,0,'smile',portraitFace,{},t)
    })
    return
   }
   circ(0,-89,16,cream,ink,3)
   if(costume().hat!=='plain')rect(-16,-105,35,9,accent()[0],ink,3,4)
   if(costume().glasses)for(const x of [-6,6])circ(x,-88,5,null,ink,2)
  })
  circ(shift,53,7,corrected?teal:orange,ink,2)
 })
}
function surface(x,y,w,drawer=0){
 rect(x+13,y+8,w-26,203,'#d38e67',ink,4,6)
 for(let v of [0,1]){
  let top=y+24+v*82,s=v?0:drawer
  rect(x+23,top,w-46,74,tan,ink,3,5)
  if(s)rect(x+23,top,w-46,39*s,plum,ink,3,4)
  rect(x+23-24*s,top+33*s,w-46,68-16*s,tan,ink,3,5)
  rect(x+w/2-20-s*24,top+28+23*s,40,8,cream,ink,3,4)
 }
 rect(x,y,w,20,'#ffd593',ink,4,7)
}
function potted(x,y,size,fraction){
 layer(x,y,0,size/98,()=>{
  layer(0,-32,.06*sin(3*t),.03+.97*fraction,()=>{
   line([0,0,0,-65],5,teal)
   for(let k of [-1,1])path([0,-32, 'q',-6*k,-69,45*k,-62,'q',42*k,-20,0,-32],mint,ink,2.5)
  })
  path([-36,-38,36,-38,29,0,-29,0],orange,ink,4)
  rect(-41,-43,82,13,tan,ink,3,5)
  circ(0,-43,40,'#6e4131',ink,3,6)
 })
}
function itemArt(key,x,y,d,angle=0,open=1){
 if(key==='tumbler-glass')return layer(x,y,angle,d/86,()=>{
  path([-32,-38,32,-38,24,38,-24,38],white,ink,4)
  path([-27,-9,27,-9,21,33,-21,33],blue,null)
  line([-19,-24,-13,20],4,pale)
 })
 if(key==='mobile-phone')return smartphone(x,y,d/76,angle)
 if(key==='hot-beverage')return layer(x,y,angle,d/67,()=>mug(0,18))
 if(key==='open-book'&&open>.3)return book(x,y,d/145,angle)
 if(key==='alarm-clock')return clock(x,y,d/120,t*3)
 if(key==='flowerpot'||key==='potted-plant'||key==='seedling')return potted(x,y+d*.47,d,q.growth*(q.action==='grow'?smooth(actionTime()):1))
 if(key==='laptop'){
  layer(x,y,angle,d/130,()=>{
   const h=5+76*open
   rect(-61,39-h,122,h,plum,ink,4,5)
   if(h>43){
    rect(-55,45-h,110,h-12,pale,ink,2,4)
    const energy=feature('green')||q.outcome==='goal_met'
    if(q.extra==='battery'||feature('empty')||energy){
     rect(-25,66-h,50,23,white,ink,3,4);rect(25,73-h,5,9,ink)
     rect(-21,70-h,energy?42:7,15,energy?teal:orange)
    }else for(let k=0;k<3;k++)rect(-38,63-h+k*12,66-k*10,4,blue)
   }
   rect(-68,38,136,10,cream,ink,3,4)
  })
  return
 }
 icon(key,x,y,d,angle)
}
function brewDrink(){
 const k=smooth(actionTime())
 surface(249,541,289)
 rect(312,254,158,285,teal,ink,5,19)
 rect(319,334,145,189,plum,ink,3,8)
 rect(315,271,151,56,mint,ink,3,8)
 const press=smooth(go(k,0,.4))
 circ(343,298,13,press<.7?orange:lemon,ink,3)
 for(let i=0;i<3;i++)rect(382+i*20,292,10,11,ink,null,0,2)
 rect(370,330,44,25,tan,ink,4,4)
 rect(385,353,14,16,ink)
 if(k>.2&&k<.96)line([392,369,392,369+92*go(k,.2,.4)],7,'#a5693d')
 mug(392,514,1.61)
 const grip=[343,298],touch=press-smooth(go(k,.6,.98))
 const j=workPose({x:174,hand:tweenPoint([220,464],grip,touch,17),lean:10+27*touch})
 if(touch===1){handFront(j[6]);checkGrip(grip)}
 if(k>.82)spark(450,413,14,lemon,t*2)
}
function floorSearch(){
 const d=setup(),pick=q.action==='reach',v=clockOf(q.cue,q.end,1.56)
 const lift=pick?smooth(go(v,.36,.95)):0
 const crouch=q.action==='inspect'?smooth(v):1-lift
 const x=166,y=648,z=1.23
 const key=d.floorItem,other=d.floorOther
 const loc=tweenPoint([302,591],[275,369],lift,26)
 const grip=key?offsetAt(...loc,...measureProp(key).grip,0):[300,561]
 const hand=pick?tweenPoint([250,574],grip,smooth(go(v,0,.36)),16):tweenPoint([213,487],[250,574],crouch,17)
 const j=leadPose(x,y,z)
 j[1]=[x-32*crouch,477+83*crouch]
 j[2]=[x+12+48*crouch,365+136*crouch];j[0]=[x+22+56*crouch,314+143*crouch]
 // One knee settles near the floor while the front leg supports the weight.
 const backFoot=[x-43-49*crouch,y],frontFoot=[x+40+7*crouch,y]
 limb(j,1,7,8,...backFoot,-1,91)
 limb(j,1,9,10,...frontFoot,-1,91)
 limb(j,2,3,4,115,476+141*crouch,1,78)
 limb(j,2,5,6,...hand,1,80)
 rect(245,337,257,23,tan,ink,4,6)
 for(let X of [273,466])rect(X,359,19,260,'#ba825e',ink,4,6)
 shadow(x,650,92)
 putActor(j,z,q.expression,{angle:.5*crouch,down:.36,look:.83})
 checkFeet(y)
 if(other)itemArt(other,398,585,98)
 if(key){
  artProp(key,...loc)
  sampleObject(...loc,loc[1]+34)
  if(pick&&v>=.36){handFront(j[6]);checkGrip(grip)}
  if(q.action==='show')spark(321,539,11+3*sin(t*5),lemon)
 }
}

function performScene(){
 const d=setup()
 if(d.trackWalk)return trackPedestrian()
 if(d.lookIn)return observeFacade()
 if(q.handling)return illustrateHandling()
 if(q.layout)return compareObjects()
 if(q.mode&&q.item==='door')return doorAction()
 if(d.exchange)return exchange()
 if(d.sharedObject)return sharedObject()
 if(d.pass)return passBy()
 if(q.interaction==='point')return indicate()
 if(d.duo)return conversation()
 if(q.interaction==='carry')return freeGesture()
 if(q.kind==='instrument')return playInstrument()
 if(q.kind==='control'&&q.binding!=='absent')return operatePanel()
 if(d.low)return floorSearch()
 if(q.item==='hot-beverage'&&q.action==='use'&&(feature('brew')||feature('make')||feature('prepare')))return brewDrink()
 if(q.item==='window'||q.item==='door')return openPanel()
 if(q.item==='desk'||q.item==='drawer')return drawerAct()
 if(q.item==='electric-plug'&&q.action==='use'&&q.extra==='laptop')return connection()
 if(q.item&&q.extra&&feature('behind')){
  workPose({hand:[295,489],lean:37,dip:57})
  const x=395-40*smooth(actionTime())
  shadow(418,608,104)
  artProp(q.item,x,561)
  itemArt(q.extra,435,515,215)
  return
 }
 if(d.id==='planter'||q.kind==='liquid'&&physical(q.extra)==='planter')return greenhouseAct()
 if(q.kind==='vehicle'||q.kind==='fixed'||q.item==='bed'){
  const x=q.action==='move'?mix(57,457,q.direction==='left'?1-u:u):360
  icon(q.item,x,429,235)
  if(q.action!=='move')hero('point',q.expression,130,652,1.12)
  return
 }
 if(['breathe','celebrate','run'].includes(q.action)||!q.item)return freeGesture()
 handleProp()
}
function composeShot(){
 currentStats().frames++
 if(q.blocking)return illustrateEnsemble(q.blocking)
 if(q.coverage!==undefined)return illustrateCoverage(plan.cameraTrack[q.coverage])
 if(plan.pov)return illustratePov()
 if(plan.disguise)return illustrateDisguise()
 if(plan.fixtures)return illustrateFixtures()
 if(plan.encounter)return illustrateEncounter()
 if(plan.conversation)return illustrateConversation()
 if(plan.memory)return illustrateMemory()
 if(plan.support)return illustrateSupport()
 if(plan.trajectory)return illustrateMotion()
 if(q.kind==='rig')return rideRig(controls[q.item])
 frameScene(performScene)
}
