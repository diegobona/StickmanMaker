// The same anchors drive the actor's reach and the painted object. Sampled
// joint positions come back from actor(), after IK and all camera transforms.
const propBins=new Set(['package','toolbox','briefcase','backpack','handbag'])
const propSheets=new Set(['paper','memo','newspaper'])
const propStage={table:520,seat:555,floor:642}
const propWay=who=>who==='lead'?1:-1

// biome-ignore lint/correctness/noUnusedVariables: called from direction.cjs in the assembled stage
function handlingDirection(shot,d,prev){
 const h=shot.handling,e=h.events[0],objects=e?.before||h.rest
 d.mainGuest=false
 d.duo=h.guest
 d.observer=false
 d.join=false
 d.insert=''
 d.id=e?objects[e.key].asset:''
 d.action=e?.kind||shot.action
 d.view=['fold','unfold','crumple','tear','store','extract','inspect','raise','shake','spin','tilt','wave','unpack'].includes(e?.kind)?'hands':
   e?.kind==='transfer'?'exchange':shot.mode==='dialogue'?'dialogue':'work'
 d.streak=1
 if(!shot.spaceCue&&prev?.handling&&!d.venue&&['auto','room'].includes(shot.setting)){
  d.space=prev.space
  d.location=prev.location
 }
 d.handling=true
 const sitting=Object.values(objects).some(o=>o.asset==='chair')
 const center=h.guest||sitting?270:219
 if(d.view==='hands')d.camera=[h.guest?1.14:1.37,h.guest?270:217,402]
 else if(d.view==='dialogue')d.camera=[1.09,270+(shot.speaker==='guest'?14:-14),370]
 else d.camera=[sitting?1.01:h.guest?1.04:1.18,center,397]
}

function propBench(){
 const y=propStage.table
 shadow(270,646,133,8)
 for(const x of [167,361]){
  rect(x,y+10,13,114,'#a56046',ink,3,3)
  rect(x+1,y+18,11,18,'#70423a')
 }
 rect(161,y+14,218,21,'#ba7552',ink,3,5)
 rect(132,y,276,18,'#f4b76e',ink,3.6,6)
 line([140,y+5,399,y+5],3,'#ffdf9d')
 for(const x of [174,367])circ(x,y+26,2.6,ink)
}
function propSeat(y=propStage.seat,floor=propStage.floor){
 shadow(270,floor+4,75,8)
 for(const x of [230,297])rect(x,y+5,13,floor-y-6,'#985044',ink,3.5,5)
 rect(215,y-111,110,112,'#d78055',ink,4,17)
 rect(224,y-102,92,67,'#ffcc7c',ink,3,12)
 for(const x of [243,270,297])line([x,y-89,x,y-47],4,'#d78055')
 rect(209,y,122,15,'#ee9455',ink,3.6,7)
 line([218,y+4,322,y+4],3,'#ffda92')
}
function propLid(p){
 const scale=p.scale??1
 return [p.x+29*scale,p.y-(22+58*p.open)*scale]
}
function paintBin(p,front){
 const {x,y,open,asset}=p
 const bag=asset==='handbag'||asset==='backpack'
 const [base,shade]=bag?['#df8060','#b54742']:asset==='toolbox'?['#f29843','#bd5138']:['#39b7b1','#187786']
 layer(x,y,0,p.scale??1,()=>{
  if(!front){
   rect(-40,-28,80,55,shade,ink,3.5,9)
   const h=58*open
   rect(-43,-28-h,86,12+h,base,ink,3.5,6)
   if(h>12)rect(-36,-22-h,72,h-1,shade,ink,2.4,5)
   rect(-39,-25,78,25,'#22435b',ink,2,6)
   return
  }
  rect(-41,-13,82,41,base,ink,3.6,7)
  rect(-40,-14,80,8,shade)
  line([-36,19,-36,-7],3,'#ffffff6e')
  rect(-12,-16,24,19,cream,ink,3,4)
  circ(0,-8,3.1,ink)
  if(open<.04)rect(-44,-28,88,13,base,ink,3.5,5)
  if(bag||asset==='briefcase')line([-18,10,'q',0,32,18,10],4,ink)
  else for(const sx of [-29,29])circ(sx,14,3,lemon,ink,1.8)
 })
}
function sheetForm(form){
 return {folded:[17,25],crumpled:[16,16],torn:[36,24]}[form]||[32,25]
}
function paintSheet(p){
 const {w,h,form,fold,crush,split}=p
 if(crush>.01){
  const pts=[]
  for(let i=0;i<16;i++){
   const a=i*PI/8,l=(i%2?.82:1)+.09*sin(i*2)
   pts.push(w*l*cos(a),h*l*sin(a))
  }
  path(pts,white,ink,2.8)
  line([-9,-11,-4,-3,8,-6,1,5,9,9],2,'#859cad')
  line([-3,-2,-7,5,-5,12],2,'#859cad')
 }else if(split>.01){
  for(const side of [-1,1])layer(side*7*split,0,.09*side*split,1,()=>{
   c.scale(side,1)
   path([0,-h,28,-h,28,h,-2,h,2,13,-3,6,1,-6,-3,-13],white,ink,2.5)
   for(const y of [-11,-3,5])line([6,y,21,y],1.8,'#80acc3')
  })
 }else{
  rect(-w,-h,2*w,2*h,white,ink,3,2)
  for(const y of [-7,0,7,14])line([-w+6,y,w-6,y],1.7,'#a0bdc8')
  line([-w+6,-15,-w+15,-15],3.2,'#e06b53')
  if(fold>0){
   const edge=mix(w,-w,fold)
   path([w,-h,edge,-h-7*sin(PI*fold),edge,h-7*sin(PI*fold),w,h],'#d8eefe',ink,2.4)
   if(fold>.7)line([-w+6,-h+7,w-6,-h+7],2.5,'#86aec6')
  }
 }
 return form
}
function paintPortable(p){
 const {asset,x,y,w,h,style,color,scale,label}=p
 layer(x,y,p.angle,scale,()=>{
  if(asset.startsWith('prop-')){
   const image=textures.get(asset)
   if(image){
    c.drawImage(image,-w,-h,2*w,2*h)
    const stats=currentStats()
    stats.sprites??={}
    stats.sprites[asset]=(stats.sprites[asset]||0)+1
   }else{
    p.painted=false
    const stats=currentStats()
    stats.placeholders??={}
    stats.placeholders[asset]=true
    // No unrelated prop substitute. Show a visible missing illustration.
    c.setLineDash([6,4])
    rect(-w,-h,2*w,2*h,'#fff8ee',ink,2.5,9)
    c.setLineDash([])
    line([-10,-7,'q',-10,-20,3,-18,'q',17,-15,9,-5,'q',0,0,0,5],6,ink)
    circ(0,14,3.7,ink)
   }
   return
  }
  if(propSheets.has(asset))return paintSheet(p)
  if(asset==='billed-cap'){
   const [cloth,shade]=wardrobe.palettes[color]
   if(style==='helmet'||style==='toque'){
    layer(0,31,0,.74,()=>figure.hatTop(style,cloth,shade))
   }else if(style==='beanie'){
    circ(-11,-21,8,cloth,ink,3)
    path([-35,13,'c',-32,-27,24,-29,35,13],cloth,ink,3)
    for(let i=-2;i<=2;i++)line([i*8,-9+abs(i)*2,i*11,11],2,shade)
    rect(-37,8,74,13,shade,ink,3,4)
   }else{
    path([-35,7,-57,10,'q',-71,14,-58,16,-18,15],shade,ink,3)
    path([-36,13,'c',-33,-27,20,-27,34,8,'q',4,4,-36,13],cloth,ink,3.4)
    line([-9,-16,-3,8],2.2,shade)
    circ(-10,-17,4.5,cloth,ink,2.2)
    rect(-22,-5,12,8,white,ink,2,2)
   }
  }else if(asset==='glasses'||asset==='sunglasses'){
   line([-32,0,-28,-8,24,-8,32,0],2.2,ink)
   line([-7,0,7,0],3.4)
   for(const v of [-15,15])circ(v,0,13.4,asset==='glasses'?'#c6f6ff':ink,ink,3.3,11)
  }else if(asset==='key'){
   layer(0,0,-.73,1,()=>{
    path([-5,-4,5,-4,5,10,10,10,10,15,5,15,5,20,12,20,12,26,-5,26],'#ffbf39',ink,2.6)
    circ(0,-11,14,'#ffd757',ink,3)
    circ(0,-12,5,cream,ink,2.4)
   })
  }else if(textures.has(asset))icon(label==='green'&&asset==='red-apple'?'green-apple':asset,0,0,h*2.09)
  else if(library.drawn.includes(asset))layer(0,0,0,2*h/measureProp(asset).d,()=>artProp(asset,0,0))
  else p.painted=false
  if(label&&['red','blue','green','yellow','black','white','silver','gold'].includes(label)){
   circ(w*.67,-h*.6,5,label,ink,1.6)
  }
 })
}

function propPerformer(who,seat,seatChange,guest,atChair){
 const sign=propWay(who),z=1.18
 const root=seatChange?270+sign*32:atChair?270-sign*190:who==='guest'?422:guest?118:139
 // Size the torso before computing prop targets, including hats and glasses.
 const child=ensemble[who].age==='child'
 const hip=[mix(root,270,seat),mix(child?518:480,propStage.seat-5,seat)]
 const shoulder=[hip[0]+sign*(13+seat*5),hip[1]-(child?84:102)+sin(t*3)*2]
 return {who,sign,z,root,hip,shoulder,seat,grips:[],profile:{...ensemble[who]}}
}
function propAnchor(o,cast,all,h){
 const {place,parent}=o
 if(place==='hand'){
  const a=cast[parent]
  const offset={raise:[9,-82],lower:[0,47],inspect:[22,-48],tilt:[12,-18]}[o.pose]||[0,0]
  return [a.hip[0]+a.sign*(82+offset[0]),a.hip[1]-70+offset[1]]
 }
 if(place==='worn'){
  const a=cast[parent],hat=o.asset==='billed-cap'
  return [a.shoulder[0]+a.sign*(hat?-4:15),a.shoulder[1]-(hat?99:54)]
 }
 if(place==='inside'){
  const bin=all[parent]
  return [bin.x,bin.y-13]
 }
 if(place==='seat')return [270,propStage.seat-h]
 if(place==='floor')return [270,propStage.floor-h]
 return [270+o.spot*86,propStage.table-h]
}
function heldShape(o){
 if(propBins.has(o.asset))return [41,28].map(v=>v*(.78**(o.depth||0)))
 if(o.asset.startsWith('prop-')&&textures.has(o.asset)){
  const {width,height}=textures.get(o.asset)
  const scale=42/max(width,height)
  return [width*scale,height*scale]
 }
 if(propSheets.has(o.asset))return sheetForm(o.form)
 if(o.asset==='billed-cap')return [36,17]
 if(o.asset==='glasses'||o.asset==='sunglasses')return [29,12]
 if(o.asset==='key')return [18,20]
 return [27,27]
}
function propFrame(id,a,b,cast,all,e,r){
 const active=e?.key===id,kind=active?e.kind:''
 const v=smooth(go(r,.24,.78))
 const [aw,ah]=heldShape(a),[bw,bh]=heldShape(b)
 const w=mix(aw,bw,v),h=mix(ah,bh,v)
 const from=propAnchor(a,cast,all,ah),to=propAnchor(b,cast,all,bh)
 const storing=b.place==='inside',taking=a.place==='inside'
 let pos=tweenPoint(from,to,v,a.place===b.place?0:28)
 const sign=propWay(e?.actor||'lead')
 let turn=mix(a.pose==='tilt'?.59:0,b.pose==='tilt'?.59:0,v)*sign
 if(kind==='unpack'){
  const parent=all[a.origin]
  const start=[parent.x,parent.y-20*parent.scale]
  pos=tweenPoint(start,to,v,86)
 }
 if(kind==='shake'||kind==='wave'||kind==='spin'){
  const wave=sin(PI*v)*sin(PI*v*(kind==='shake'?8:4))
  pos[0]+=wave*(kind==='wave'?27:9)
  pos[1]-=sin(PI*v)*(kind==='shake'?12:27)
  turn+=kind==='spin'?TAU*sign*v:wave*.32
 }
 if(kind==='store'||kind==='extract'){
  const k=storing?v:1-v
  const upper=storing?from:to,lower=storing?to:from
  const over=[lower[0],lower[1]-61]
  pos=k<.48?tweenPoint(upper,over,k/.48,14):tweenPoint(over,lower,(k-.48)/.52)
 }
 if(kind==='transfer'){
  const mid=[(from[0]+to[0])/2,(from[1]+to[1])/2-20]
  pos=r<.5?tweenPoint(from,mid,smooth(go(r,.04,.4)),9):tweenPoint(mid,to,smooth(go(r,.6,.96)),9)
 }
 if(kind==='release'){
  // Gravity starts after the wrist lets go. The final floor anchor is the
  // same point used for a later pickup, even after a cut.
  const fall=go(r,.24,.78)
  pos=[mix(from[0],to[0],fall),mix(from[1],to[1],fall*fall)]
 }
 const phase=(form)=>mix(+(a.form===form),+(b.form===form),v)
 // A different object's transition (or the idle shot clock) must not
 // temporarily detach a hat or glasses that never changed wearer.
 const unchanged=a.place==='worn'&&b.place==='worn'&&a.parent===b.parent
 const worn=unchanged||(a.place==='worn'&&v===0)||(b.place==='worn'&&v===1)
 const attached=worn?(v===0?a:b).parent:''
 const insideScale=a.asset.startsWith('prop-')?.48:.68
 const p={...a,id,x:pos[0],y:pos[1],w,h,form:v===1?b.form:a.form,
  open:mix(+a.open,+b.open,v),fold:phase('folded'),crush:phase('crumpled'),split:phase('torn'),
  angle:turn+(active?.11*sin(PI*v):0),scale:propBins.has(a.asset)?(.78**(a.depth||0))*(kind==='unpack'?.58+.42*v:1):mix(taking?insideScale:1,storing?insideScale:1,v),
  bin:storing?b.parent:taking?a.parent:'',attached,painted:true,kind}
 const hat=a.asset==='billed-cap'
 for(const who of b.overrides)cast[who].profile[hat?'hat':'glasses']=hat?'none':false
 const grip=(who,weight,pt,action=false)=>{
  if(weight<=0)return
  const arm=cast[who]
  const grip=offsetAt(p.x,p.y,-arm.sign*w*.64*(propBins.has(p.asset)?1:p.scale),2,turn)
  arm.grips.push({pt:pt||grip,weight,id,action})
 }
 if(!active){
  if(a.place==='hand')grip(a.parent,1)
 }else if(kind==='release'){
  grip(e.actor,1-smooth(go(r,.24,.53)),[from[0]-propWay(e.actor)*aw*.64,from[1]+2],true)
 }else if(kind==='transfer'){
  grip(a.parent,1-smooth(go(r,.6,.86)),null,true)
  grip(b.parent,smooth(go(r,.14,.4)),null,true)
 }else{
  const reach=smooth(go(r,0,.23))*(1-smooth(go(r,.8,1)))
  if(kind==='open'||kind==='close'){
   grip(e.actor,reach,propLid(p),true)
  }else{
   grip(e.actor,a.place==='hand'&&b.place==='hand'?1:a.place==='hand'?
     1-smooth(go(r,.8,1)):b.place==='hand'?smooth(go(r,0,.23)):reach,null,true)
   if(a.form!==b.form)grip(e.actor,reach,[p.x+propWay(e.actor)*w*.65,p.y-4])
  }
 }
 return p
}
function drawHandlingActor(a,stats,r,focus){
 const {who,profile,sign,z,root,hip,seat}=a
 const left=who==='lead',guest=!left,base=propStage.floor
 const local=pt=>[(pt[0]-root)*sign/z,(pt[1]-base)/z]
 const shoulder=[...a.shoulder],j=leadPose(0,0,1)
 const targets=[]
 // Use the free hand for a lid when a prop is already held.
 a.grips.sort((x,y)=>Number(x.action)-Number(y.action))
 for(let i=0;i<2;i++){
  const g=a.grips[i],idle=[hip[0]+sign*(i?-31:46),hip[1]+28+4*sin(t*3+i)]
  let pt=g?tweenPoint(idle,g.pt,g.weight,19):idle
  // A resting prop should not swallow a gesture. Use the first free arm
  // without displacing an occupied wrist or changing the held object.
  if(!g&&i===a.grips.length&&q.features?.includes('wave')&&[who,'both'].includes(q.performer)){
   const f=go(t,q.at,q.end),lift=smooth(go(f,0,.27))*(1-smooth(go(f,.78,1)))
   const reach=profile.age==='child'?.86:1
   pt=tweenPoint(idle,[shoulder[0]+sign*(i?-1:1)*(79+16*sin(f*TAU*2.8))*reach,shoulder[1]-82*reach],lift)
   if(lift>.95)stats.waveFrames=(stats.waveFrames||0)+1
  }
  targets.push(pt)
  if(!g)continue
  const length=Math.hypot(pt[0]-shoulder[0],pt[1]-shoulder[1])
  if(length>146){
   const amt=1-146/length
   shoulder[0]+=(pt[0]-shoulder[0])*amt
   shoulder[1]+=(pt[1]-shoulder[1])*amt
  }
 }
 j[1]=local(hip)
 j[2]=local(shoulder)
 j[0]=[j[2][0]+4,j[2][1]-(profile.age==='child'?44:41)+2*sin(PI*r)]
 placeLegs(j,0,0,1)
 for(let i=0;i<2;i++){
  const pt=local(targets[i])
  limb(j,2,i?3:5,i?4:6,...pt,i&&!a.grips[i]?-1:1,65)
 }
 shadow(root,base+5,78,8)
 const speaker=q.speaker===who
 const expression=speaker||q.actor===who?q.expression:'smile'
 layer(root,base,0,z,()=>{
  c.scale(sign,1)
  actor(j,expression,{guest,profile,fitted:true,look:.69,down:focus?.y>425?.48:.18,talk:speaker&&q.mode==='dialogue'})
 })
 const joints=roleJoints.get(who)
 for(const k of [8,10]){
  stats.maxFloorError=max(stats.maxFloorError,abs(joints[k][1]-projected(root,base)[1]))
  stats.feet++
 }
 if(seat===1){
  const pt=projected(270,propStage.seat-5)
  a.seated=Math.hypot(joints[1][0]-pt[0],joints[1][1]-pt[1])
  stats.maxSupportError=max(stats.maxSupportError||0,a.seated)
  stats.seatFrames=(stats.seatFrames||0)+1
 }
 for(const [i,g] of a.grips.entries()){
  if(g.weight!==1)continue
  const wrist=joints[i?4:6],target=projected(...g.pt)
  const error=Math.hypot(wrist[0]-target[0],wrist[1]-target[1])
  stats.maxGripError=max(stats.maxGripError,error)
  stats.handFrames++
  g.attached=error<=2
 }
}

// biome-ignore lint/correctness/noUnusedVariables: called from paint.cjs in the assembled stage
function illustrateHandling(){
 const {events,guest,rest}=q.handling,stats=currentStats()
 const i=max(0,events.findLastIndex(e=>e.at<=t)),e=events[i]
 const before=e?.before||rest,after=e?.after||rest
 const r=e?go(t,e.at,e.end):u,v=smooth(go(r,.24,.78))
 const ids=Object.keys(before)
 const chair=ids.find(k=>before[k].asset==='chair')
 const seatMove=e&&chair===e.key
 const cast={}
 for(const who of ['lead','guest']){
  const now=chair&&before[chair].occupant===who?1:0
  const then=chair&&after[chair].occupant===who?1:0
  cast[who]=propPerformer(who,mix(now,then,v),!!(now||then),guest,
    chair&&(before[chair].occupant||after[chair].occupant))
 }
 if(chair)propSeat()
 const objects={}
 for(const id of ids.sort((a,b)=>Number(propBins.has(before[b].asset))-Number(propBins.has(before[a].asset)))){
  if(id!==chair)objects[id]=propFrame(id,before[id],after[id],cast,objects,e,r)
 }
 const props=Object.values(objects),actors=guest?Object.values(cast):[cast.lead]
 for(const p of props){
  if(!p.attached)continue
  const profile=cast[p.attached].profile
  if(p.asset==='billed-cap'){
   profile.hat=p.style
   profile.hatColor=p.color
  }else profile.glasses=true
 }
 const focus=objects[e?.key]
 for(const a of actors)drawHandlingActor(a,stats,r,focus)
 if(q.handling.bench)propBench()
 for(const p of props)if(propBins.has(p.asset)){
  paintBin(p,false)
  if(p.depth)paintBin(p,true)
 }
 for(const p of props){
  if(propBins.has(p.asset)||p.attached)continue
  // The lid hides contained objects, including tall sprites and missing art.
  // Don't count occluded samples as appearances in the delivery report.
  if(p.bin&&objects[p.bin].open<.04)continue
  paintPortable(p)
 }
 for(const p of props)if(propBins.has(p.asset)&&!p.depth)paintBin(p,true)
 const contacts=[]
 for(const a of actors)for(const g of a.grips){
  if(!g.attached)continue
  const p=objects[g.id],bin=objects[p.bin]
  if(!bin||p.y<bin.y-14)handFront(g.pt,a.sign===1?0:PI)
  if(g.action)contacts.push(a.who)
 }
 for(const p of props){
  const place=(v===1?after:before)[p.id].place
  if((p!==focus||v===0&&e?.kind!=='unpack'||v===1)&&Object.hasOwn(propStage,place)){
   const gap=abs(projected(p.x,p.y+p.h)[1]-projected(p.x,propStage[place])[1])
   stats.maxSupportError=max(stats.maxSupportError||0,gap)
   stats.supportFrames=(stats.supportFrames||0)+1
  }
  if(p.bin){
   const bin=objects[p.bin]
   const inside=abs(p.x-bin.x)<3&&abs(p.y-bin.y+13)<3
   if(inside&&bin.open===0)stats.hiddenFrames=(stats.hiddenFrames||0)+1
   p.contained=inside
  }
  if(p.attached)stats.wornFrames=(stats.wornFrames||0)+1
  stats.objectBottom=max(stats.objectBottom,projected(p.x,p.y+p.h)[1])
 }
 if(!e)return
 stats.effects??={}
 stats.effects[i]??={contact:0,shared:0,result:0}
 const sample=stats.effects[i]
 const seated=cast[e.actor].seated<=2
 if(seatMove?seated:contacts.length&&focus.painted)sample.contact++
 if(focus?.painted&&contacts.includes(e.actor)){
  const wearer=cast[e.actor],dy=focus.y-wearer.hip[1]
  // Verify actual movement while attached, including gestures whose final
  // pose is identical to the initial pose.
  if(['spin','shake','wave'].includes(e.kind)){
   sample.lo=min(sample.lo??focus.angle,focus.angle)
   sample.hi=max(sample.hi??focus.angle,focus.angle)
   if(sample.hi-sample.lo>(e.kind==='spin'?5.7:.26))sample.motion=true
  }
  if(e.kind==='tilt'&&abs(focus.angle)>.5||
     e.kind==='raise'&&dy< -140||e.kind==='lower'&&dy> -35||
     e.kind==='inspect'&&dy< -110&&dy> -126)sample.motion=true
 }
 if(contacts.length===2){
  stats.sharedGrip=(stats.sharedGrip||0)+1
  sample.shared++
 }
 if(focus){
  stats.propPositions??={}
  const pt=projected(focus.x,focus.y),last=stats.propPositions[i]
  if(last)stats.maxStep=max(stats.maxStep,Math.hypot(pt[0]-last[0],pt[1]-last[1]))
  stats.propPositions[i]=pt
 }
 if(r<.94)return
 const target=after[e.key]
 let result
 if(seatMove)result=e.kind==='sit'?seated:cast[e.actor].seat===0
 else if(e.kind==='open'||e.kind==='close')result=focus.open===Number(target.open)
 else if(target.place==='worn')result=focus.attached===target.parent&&!contacts.length
 else if(target.place==='hand')result=contacts.length===1&&contacts[0]===target.parent&&focus.form===target.form
 else if(target.place==='inside')result=focus.contained&&!contacts.length
 else result=abs(focus.y+focus.h-propStage[target.place])<1&&!contacts.length
 if(result&&(seatMove||focus.painted))sample.result++
}
