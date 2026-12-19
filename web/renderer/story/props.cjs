// All primitives share the table datum, the point in the art where it rests,
// a grip point and a persistent state. Dimensions are in stage units.
const deskTop=492
const measureProp=key=>{
 if(primitiveShapes.has(key))return {d:88,half:42,grip:[-23,9]}
 if(key==='wallet')return {d:92,half:31,grip:[-34,9]}
 if(key==='rice-sack')return {d:89,half:52,grip:[-32,8]}
 if(key==='coat')return {d:121,half:58,grip:[-35,-40]}
 if(key==='fork')return {d:89,half:46,grip:[0,21]}
 if(key==='mobile-phone')return {d:89,half:44.5,grip:[-16,10]}
 if(key==='hot-beverage')return {d:96,half:26,grip:[-24,6]}
 if(key==='tumbler-glass')return {d:82,half:36,grip:[-21,6]}
 if(key==='laptop')return {d:153,half:57,grip:[-61,19]}
 if(key==='open-book')return {d:121,half:45,grip:[-41,25]}
 if(physical(key)==='planter')return {d:133,half:62,grip:[-47,28]}
 if(key==='key')return {d:75,half:33,grip:[13,-13]}
 if(key==='backpack')return {d:138,half:63,grip:[-45,-26]}
 if(key==='banana')return {d:99,half:31,grip:[-20,1]}
 if(key==='electric-plug')return {d:86,half:36,grip:[0,13]}
 const d=inType(key,'food')?79:inType(key,'container')?124:inType(key,'sport')?96:92
 return {d,half:.43*d,grip:[-d*.24,6]}
}
function workbench(slide=0){
 const {space}=setup()
 const kitchen=space==='kitchen'||space==='cafe'
 const fill=kitchen?'#287e79':space==='workshop'?'#4c6082':wood
 const x=244,y=deskTop
 // Public spaces have a light, open counter rather than bedroom drawers.
 if(setup().plate&&!slide&&q.item!=='drawer'&&q.item!=='desk'){
  for(const X of [269,481]){
   rect(X,y+15,17,143,'#426176',ink,3,3)
   rect(X-11,y+153,40,7,cream,ink,3,2)
  }
  rect(x+10,y+20,306,22,'#78b7bd',ink,3,3)
  rect(x,y,330,21,cream,ink,4,6)
  line([x+9,y+6,x+286,y+6],2.7,white)
  return
 }
 if(space==='bedroom'||space==='sunroom'||space==='park'){
  for(const X of [263,475])rect(X,y+14,25,146,wood,ink,3,3)
  rect(255,y+20,248,31,tan,ink,3,4)
  if(space==='bedroom')rect(255,y+44,248,88,wood,ink,3,4)
 }else{
  rect(x+15,y+5,310,207,fill,ink,4,7)
  for(let k=0;k<2;k++){
   const shift=k?0:slide*58,Y=y+31+k*79
   rect(x+29,Y,250,64,navy,ink,3,6)
   if(shift>0){
    path([x+29,Y,x+279,Y,x+279-shift,Y+shift*.59,x+29-shift,Y+shift*.59],plum,ink,3)
    path([x+279,Y+64,x+279,Y,x+279-shift,Y+shift*.59,x+279-shift,Y+64+shift*.59],wood,ink,3)
   }
   rect(x+29-shift,Y+shift*.59,250,64,kitchen?jade:tan,ink,3,6)
   rect(x+63-shift,Y+18+shift*.59,60,12,cream,ink,3,5)
  }
 }
 rect(x,y,328,21,kitchen?cream:butter,ink,4,6)
 line([x+9,y+6,x+286,y+6],2.7,white)
}
// Controls have a world-space mounting point. A reach stops short of the cap,
// and only a completed press changes its depth. The housing never follows a wrist.
function controlCap(color,depth=0){
 const tint=({green:'#25c887',red:'#fb4747',yellow:lemon,blue})[color]||teal
 circ(0,0,32,navy,ink,4)
 circ(0,-2,27,cream,ink,2)
 circ(0,-2,22,teal,ink,3)
 circ(0,-8+depth*6,22,tint,ink,3)
 line([-13,-13+depth*6,'q',-9,-22+depth*6,2,-21+depth*6],3.7,white)
}
function machinery(turn){
 rect(-68,-132,186,372,'#477e92',ink,5,18)
 rect(-60,-121,170,266,'#95c8ce',ink,4,12)
 for(const x of [-54,62])rect(x,240,44,14,navy,ink,3,4)
 for(let k=0;k<4;k++)line([-35,164+k*14,81,164+k*14],5,navy)
 rect(-40,-100,132,55,navy,ink,4,8)
 for(let k=0;k<3;k++)circ(-12+36*k,-73,10,[mint,lemon,orange][k],ink,2)
 for(const [x,y,r,spin] of [[25,86,34,1],[72,48,19,-1.8]]){
  layer(x,y,turn*spin,r/34,()=>{
   for(let k=0;k<8;k++)layer(0,0,k*PI/4,1,()=>rect(-6,-36,12,13,navy,ink,2,3))
   circ(0,0,28,navy,ink,3);circ(0,0,13,cream,ink,3)
   line([0,0,0,-8],4,ink)
  })
 }
}
function operatePanel(){
 const d=setup(),x=320,y=397,r=actionTime()
 const press=q.action==='use',reach=q.action==='reach'
 const touch=press?smooth(go(r,0,.6)):reach?smooth(r):0
 const depth=press?sin(PI*go(r,.6,1)):0
 const elapsed=max(0,t-q.cue)
 const turn=q.action==='stop'?min(t,q.cue)*2.6+.55*(1-Math.exp(-elapsed*4.7)):
   press?max(0,elapsed-.68)*2.6:0
 if(d.panel)layer(x,y,0,1,()=>machinery(turn))
 else rect(x-54,y-57,108,109,'#aad4d4',ink,4,12)
 const target=[x-(press?8:45),y-6+depth*6]
 layer(x,y,0,1,()=>controlCap(d.button,depth))
 const hand=tweenPoint([204,488],target,touch,27)
 const j=workPose({x:158,hand,lean:10+28*touch,dip:5*touch,eye:.94})
 handFront(j[6],-.23)
 if(press&&touch===1)checkGrip(target)
 sampleObject(x,y,d.panel?y+254:y+52)
 if(press)effectPings(x,y,go(r,.66,1),mint)
}
function artProp(key,x,y,angle=0,open=1){
 const {d}=measureProp(key)
 if(primitiveShapes.has(key))return layer(x,y,angle,1,()=>solidObject({item:key},88))
 if(key==='framed-picture'&&feature('portrait')){
  layer(x,y,angle,1,()=>{
   rect(-43,-47,86,94,white,ink,3.5,5)
   rect(-36,-40,72,71,pale,ink,2,2)
   layer(4,1,0,.54,()=>head(0,0,0,'smile',{portrait:true}))
  })
 }else if(key==='wallet'){
  layer(x,y,angle,1,()=>{
   rect(-45,-30,86,60,'#9e503b',ink,4,8)
   for(let k=0;k<2;k++)rect(-36+k*7,-38-k*5,62,31,k?mint:lemon,ink,3,4)
   line([-18,-32,18,-32],3,teal)
   rect(-45,-25,87,55,'#c77148',ink,4,7)
   for(let k=0;k<8;k++)line([-38+k*10,21,-34+k*10,21],2,butter)
   rect(8,-10,39,21,rust,ink,3,5);circ(20,0,5,lemon,ink,2)
  })
 }else if(key==='fork'){
  layer(x,y,angle,1,()=>{
   for(const [width,color] of [[11,ink],[5,'#c8e0e9']]){
    line([0,41,0,-14],width,color)
    line([-12,-42,-12,-22,'q',-12,-13,0,-13,'q',12,-13,12,-22,12,-42],width,color)
    line([0,-42,0,-14],width,color)
   }
  })
 }else if(key==='rice-sack'){
  layer(x,y,angle,1,()=>{
   path([-35,-51,35,-51,29,-37,'q',48,4,38,42,41,51,-41,51,-37,42,'q',-47,7,-29,-37],cream,ink,4)
   rect(-33,-46,66,8,teal,null,0,3)
   line([-33,41,34,41],5,teal)
   circ(0,2,30,jade,ink,3)
   for(let k=0;k<6;k++)circ(-15+(k%3)*14+(k>2?4:0),-6+15*floor(k/3),4,white,null,0,8,.58)
   line([-29,-27,-33,-11],4,white)
  })
 }else if(key==='coat'){
  const color=feature('red')?orange:feature('green')?jade:feature('yellow')?lemon:blue
  layer(x,y,angle,1,()=>{
   path([-13,-51,-42,-37,-60,28,-43,36,-31,3,-34,55,34,55,31,3,43,36,60,28,42,-37,13,-51],color,ink,4)
   path([-17,-54,17,-54,0,-24],navy,ink,3)
   for(const side of [-1,1]){
    c.save();c.scale(side,1)
    path([0,-23,16,-55,27,-37,9,-18],pale,ink,3)
    line([12,27,23,17],4,ink)
    c.restore()
   }
   line([0,-24,0,54],3,ink)
   rect(-3,-21,6,13,lemon,ink,2,2)
  })
 }else if(key==='machine'||key==='push-button'){
  layer(x,y,angle,1,()=>controlCap('green'))
 }else if(key==='open-book'){
  layer(x,y,angle,1,()=>{
   for(const side of [-1,1]){
    c.save();c.scale(side*(side===1?1:.1+.9*open),1)
    path([0,-34,57,-42,57,34,0,44],teal,ink,3.5)
    path([0,-34,'q',26,-54,52,-45,52,26,'q',25,22,0,38],white,ink,2.6)
    for(let k=0;k<6;k++)line([8,-28+9*k,'q',27,-36+9*k,44,-32+9*k],2,'#839bab')
    c.restore()
   }
   line([0,-34,0,40],3,ink)
  })
 }else if(key==='red-apple'){
  layer(x,y,angle,1,()=>{
   line([-1,-26,6,-44],5,wood)
   path([0,-30,'q',9,-53,31,-43,'q',20,-25,0,-30],jade,ink,2.6)
   path([0,-24,'c',-54,-49,-46,46,-4,32,'c',38,49,58,-49,0,-24], '#f2483f',ink,3.6)
   line([-25,-9,'q',-20,-20,-11,-15],5,cream)
  })
 }else if(key==='banana'){
  layer(x,y,angle,1,()=>{
   path([-42,-10,'q',14,18,33,-31,38,-39,45,-35,42,-26,'q',37,30,-17,28,'q',-39,25,-42,-10],lemon,ink,3.5)
   line([-30,10,'q',0,32,30,-4],3,tan);line([-41,-10,-37,-5],4,wood)
  })
 }else if(key==='key'){
  layer(x,y,angle,1,()=>{
   layer(0,0,.78,1,()=>{
    path([-7,-12,7,-12,7,33,18,33,18,44,-7,44],lemon,ink,3)
    circ(0,-18,18,lemon,ink,3);circ(0,-21,7,cream,ink,3)
   })
  })
 }else if(key==='mobile-phone'){
  layer(x,y,angle,1,()=>{
   rect(-24,-44,48,88,plum,ink,3.7,9)
   rect(-19,-38,38,73,blue,ink,2,5)
   rect(-7,-38,14,4,ink,null,0,2)
   const scroll=setup().insert==='scroll'?smooth(go(((t-q.at)*1.38)%1,.06,.8)):0
   clip(-18,-32,36,62,()=>{
    for(let k=-1;k<6;k++)rect(-13,-25+k*15-scroll*30,k%2?20:26,11,k%2?lemon:white,null,0,3)
   })
   line([-6,38,6,38],2,white)
  })
 }else if(key==='backpack'){
  layer(x,y,angle,1,()=>{
   circ(0,-48,19,null,navy,9);rect(-52,-53,104,114,'#e75340',ink,4,26)
   circ(0,-29,45,plum,ink,3,1+open*16)
   rect(-42,4,84,47,orange,ink,3,11)
   line([-39,17,40,17],3);rect(14,15,9,16,lemon,ink,2,3)
   rect(26-open*60,-33,10,16,lemon,ink,2,2)
  })
 }else if(key==='electric-plug'){
  layer(x,y,angle,1,()=>{
   for(let v of [-1,1])rect(v*10-3,-34,6,26,white,ink,2,3)
   rect(-24,-13,48,30,teal,ink,4,8);rect(-10,15,20,13,mint,ink,3,3)
   line([0,25,0,37],6)
  })
 }else itemArt(key,x,y,d,angle,open)
}
function effectPings(x,y,r,color=lemon){
 fade(sin(PI*cap(r)),()=>burst(x,y,7,13+18*r,13,.15,color,TAU,4))
}
function phoneUI(x,y){
 const time=feature('minute')||feature('minutes')
 if(q.mode==='message'){
  const incoming=q.recipient==='lead'
  const pop=back(go(t,q.at,q.at+min(.38,D*.5)))
  if(pop>.03)layer(378,241,0,pop*.93,()=>{
   bubble(0,0,146,72,incoming?white:mint)
   layer(-37,0,0,.40,()=>head(0,0,0,'smile',{portrait:true,guest:incoming&&ensemble.dialogue}))
   for(let k=0;k<3;k++)circ(5+17*k,3*sin(t*6-k),4,ink)
  })
  return
 }
 if(time){clock(371,242,1.02,2+max(0,t-q.cue)*7);return}
 for(let k=0;k<2;k++){
  const v=back(go(t,q.at+.2+k*.44,q.at+.52+k*.44))
  if(v>.03)layer(362,256+k*51,-.04+.017*sin(t*4),v*.8,()=>{
   rect(-76,-23,152,49,k?mint:white,ink,4,15)
   circ(-46,0,12,orange,ink,2)
   for(let j=0;j<3;j++)circ(-6+j*23,3*sin(t*7-j),4,ink)
  })
 }
}
function handleProp(){
 const d=setup(),a=q.action,item=q.item,progress=clockOf(q.cue,q.end,1.55)
 const {half,grip,d:size}=measureProp(item)
 const bed=d.space==='bedroom'&&q.kind==='message'&&!d.night
 const stationary=d.parked||(['plant','tech','container','writing'].includes(q.kind)&&(!q.mode||q.ownerBefore!==q.performer))
 const reach=d.pull,place=a==='place',toss=a==='release',consume=['eat','drink'].includes(a)
 const absent=q.binding==='absent'
 const onTable=[d.stand,deskTop-half-1]
 const headHeight=bed?36:0
 const high=q.kind==='message'||a==='show'||a==='inspect'
 const hold=[293,high?350+headHeight:394+headHeight*.4]
 const r=progress,phase=go(t,q.cue,q.end)
 const extend=smooth(go(r,0,.37)),lift=smooth(go(r,.37,.91)),drop=smooth(go(r,0,.58))
 const reachBlend=reach?extend-lift*.66:place?.32+drop*.68-smooth(go(r,.63,1)):0
 const effort=sin(PI*phase),lean=8+reachBlend*32+(a==='inspect'?22*effort:0)
 const bedSeat=bed||d.siteSeat?1:0
 let loc=stationary?onTable:hold
 let angle=0,attached=!stationary&&!absent
 if(reach){
  loc=tweenPoint(onTable,hold,lift,26)
  angle=.17*sin(PI*lift)
  attached=r>=.37
 }else if(place){
  const source=d.shared&&directions[index-1].restItem===item
   ?[263,426+5*sin(q.at*3)]:q.kind==='message'?[293,350]:hold
  loc=tweenPoint(source,onTable,drop,34)
  angle=-.16*sin(PI*drop);attached=r<=.58
 }else if(toss){
  const send=go(r,.26,1)
  loc=tweenPoint([280-24*sin(PI*go(r,0,.26)),389],[426,deskTop-half],send,122)
  angle=send*TAU;attached=r<=.26
 }else if(consume){
  const sip=sin(PI*phase)**2
  loc=tweenPoint(hold,[246,d.siteSeat?381:346],sip,16);angle=-sip*.48;attached=true
 }else if(!stationary){
  loc=[hold[0]+(a==='show'?15*effort:0),hold[1]+2.3*sin(t*3)-10*effort]
  angle=.05*sin(t*3.5)
 }
 // Reconstruct the last pose of an uninterrupted hold at the exact edit,
 // including the residual wrist motion. Works for out-of-order frame renders.
 const carryBlend=d.join?1-smooth(go(p,0,min(.46,D*.45))):0
 const previous=plan.shots[index-1]
 if(carryBlend>0){
  const fromReach=previous.action==='reach'
  const highBefore=previous.kind==='message'||previous.action==='inspect'
  const pos=[293,(highBefore?350+headHeight:394+headHeight*.4)+(fromReach?0:2.3*sin(q.at*3))]
  loc=tweenPoint(loc,pos,carryBlend)
  angle=mix(angle,fromReach?0:.05*sin(q.at*3.5),carryBlend)
 }
 const conceal=feature('conceal')?smooth(go(r,0,.89)):0
 if(conceal){
  loc=tweenPoint(loc,[108,448],conceal,31)
  angle-=.18*conceal
 }
 const [px,py]=loc,aim=offsetAt(px,py,...grip,angle)
 let hand=aim,probe=null,swipeTip=null
 const rest=[210,481+headHeight*.54]
 if(reach)hand=tweenPoint(rest,aim,extend,18)
 else if(place)hand=tweenPoint(aim,rest,smooth(go(r,.58,1)),25)
 else if(toss&&r>.26)hand=tweenPoint([280+grip[0],389+grip[1]],[322,333],smooth(go(r,.26,.56)),16)
 else if(stationary&&!consume){
  const inspecting=['inspect','read','use','work','write','open','close'].includes(a)
  hand=inspecting?tweenPoint(rest,[px-min(size*.38,44),py+12+6*sin(t*7)],smooth(r*2),18):rest
  if(a==='think')hand=tweenPoint(rest,[222,355],smooth(r*2),25)
 }
 let opening=item==='open-book'?(a==='close'?1-smooth(r):a==='open'?smooth(r):1):d.opening
 if(item==='backpack'){
  const v=smooth(go(r,.3,.83))
  if(a==='open'||a==='close'||a==='inspect'&&!opening){
   opening=a==='close'?1-v:v
   const zipper=[px+31-opening*60,py-25]
   hand=tweenPoint(rest,zipper,smooth(go(r,0,.3)),24)
   attached=r>=.3
   aim[0]=zipper[0];aim[1]=zipper[1]
  }
 }
 if(item==='backpack'&&a==='inspect'&&d.opening){
  const v=sin(PI*phase)
  probe=[px-20+24*sin(phase*TAU),py-30+11*v]
  hand=tweenPoint([px-29,py-25],probe,smooth(go(r,0,.33)),12)
  attached=false
 }
 if(d.insert==='scroll'){
  const swipe=((t-q.at)*1.38)%1
  const finger=offsetAt(px,py,5+2*sin(t*3.2),19-36*smooth(go(swipe,0,.62)),angle)
  swipeTip=tweenPoint([px-22,py+31],finger,smooth(go(swipe,0,.13))-smooth(go(swipe,.65,1)),7)
 }
 if(item==='laptop'){
  opening=a==='open'?smooth(r):a==='close'?1-smooth(r):1
  hand=rest
 }
 if(absent)hand=tweenPoint(rest,[309,451],smooth(r),28)
 const tableNeeded=d.bench||d.table.length||stationary||reach||place||toss||d.space==='workshop'||d.space==='kitchen'||d.space==='bedroom'
 if(tableNeeded)workbench()
 if(tableNeeded)for(const [key,x] of d.table){
  if(key!=='planter')artProp(key,x,deskTop-measureProp(key).half-1)
 }
 if(q.extra&&q.extra!==item&&q.kind!=='tech'&&!d.table.some(([key])=>key===q.extra)&&!['flowerpot','laptop'].includes(q.extra)){
  if(tableNeeded)artProp(q.extra,425,deskTop-measureProp(q.extra).half)
 }
 const x=bed?158:166
 let pageHand=null
 if(q.kind==='reading'&&!absent){
  const held=reach?lift:place?1-drop:stationary?0:1
  if(held>0)pageHand=tweenPoint([139,510],offsetAt(px,py,27,30,angle),held,16)
 }
 const prevBlend=previous?.action==='reach'?.34:0
 const transfer=mix(reachBlend,prevBlend,carryBlend)
 if(conceal>.57)artProp(item,px,py,angle,opening)
 const j=workPose({x,hand,lean:lean+11*conceal+32*(transfer-reachBlend),dip:14*transfer,seated:bedSeat,blink:consume&&effort>.95,
    other:swipeTip||pageHand,angle:consume?-.18*effort:0})
 if(absent){
  bubble(382,262,145,120);fade(.6,()=>artProp(item,384,262));line([343,304,421,222],6,orange);return
 }
 if(tableNeeded)shadow(px,deskTop-1,size*.36,4)
 if(conceal<=.57)artProp(item,px,py,angle,opening)
 sampleObject(px,py,py+half)
 if(attached){
  if(item==='backpack'||d.stand>350)line([...j[5],...j[6]],9)
  handFront(j[6],angle);checkGrip(aim)
 }
 if(pageHand&&attached&&(!reach||lift===1)&&(!place||drop===0)){
  handFront(j[4],angle);checkGrip(pageHand,4)
 }
 if(probe){
  line([...j[5],...j[6]],9);handFront(j[6])
  if(r>=.33)checkGrip(probe)
 }
 if(swipeTip){
  if(feature('minute')||feature('minutes'))clock(px+25,py-78,.53,2+max(0,t-q.cue)*7)
  line([...j[3],...j[4]],9);handFront(j[4],angle,.88);checkGrip(swipeTip,4)
 }else if(q.kind==='message'&&(['inspect','work'].includes(a)||q.mode==='message'))phoneUI(px,py)
 if(a==='reach')effectPings(onTable[0],onTable[1]-half,go(r,.33,.64))
 if(q.outcome==='goal_missed'&&!absent)slip(367,252,'?',lemon,.06,.96)
 if(q.outcome==='goal_met')effectPings(px,py-half,phase,mint)
}
function greenhouseAct(){
 const d=setup(),a=q.action,r=clockOf(q.cue,q.end,1.68),v=smooth(r)
 const watering=q.kind==='liquid',sow=feature('seed')&&a==='place'
 const slide=a==='hold'&&['left','right'].includes(q.direction)
 const rise=a==='grow'?smooth(go(t,q.cue,q.end-.07)):q.growth
 const tilt=.13*sin(t*2),look=a==='inspect'?sin(PI*go(t,q.cue,q.end)):0
 const potX=slide?mix(d.planter,cap(d.planter+(q.direction==='left'?-57:57),288,395),smooth(go(r,.28,.82))):d.planter
 const potY=deskTop-1-(slide?32*sin(PI*go(r,.23,.87)):0)
 const release=smooth(go(r,.26,.57))
 let hand=[216+15*look,479-46*look]
 let grip=null
 if(sow){
  const seedSource=offsetAt(241,350,6,0,0)
  hand=tweenPoint([seedSource[0]-6,seedSource[1]],[304,365],smooth(go(r,0,.26)),13)
  if(r>.26)hand=tweenPoint(hand,[232,423],smooth(go(r,.26,.87)),25)
  if(r<=.26)grip=tweenPoint([241,350],[304,365],smooth(go(r,0,.26)),13)
 }
 let glass=[264,359],ang=0
 if(watering){
  const rotation=smooth(go(r,.04,.39))-smooth(go(r,.77,1))
  glass=[271+rotation*5,347-rotation*10];ang=rotation*1.03
  grip=offsetAt(...glass,-20,9,ang);hand=grip
 }
 if(slide){
  const lift=smooth(go(r,0,.22))-smooth(go(r,.88,1))
  grip=[potX-44,potY-34]
  hand=tweenPoint(hand,grip,lift,16)
  if(lift<1)grip=null
 }
 if(a==='hold'&&!slide)hand=tweenPoint(hand,[268,447],smooth(go(r,0,.45)),12)
 workbench()
 const j=workPose({x:158,lean:12+look*43+(slide?17*v:0),hand,dip:look*33,
  expression:a==='grow'&&rise<.4?'focused':q.expression,angle:tilt*.42+look*.19})
 shadow(potX,deskTop,62,6)
 potted(potX,potY,129,rise)
 if(feature('dry'))for(let i=-1;i<=1;i++)line([potX+17*i-4,potY-60,potX+17*i+6,potY-56,potX+17*i,potY-52],1.8,tan)
 if(sow&&release<1){
  const seed=r<=.26?[hand[0]+6,hand[1]]:[310+8*release,365+67*release**2]
  circ(...seed,10,wood,ink,2,6,-.54)
 }
 if(watering){
  itemArt('tumbler-glass',...glass,90,ang)
  const origin=offsetAt(...glass,30,-36,ang)
  if(r>.26&&r<.82){
   const end=go(r,.26,.4)
   const stream=[...origin,'q',origin[0]+17,origin[1]+20,323,mix(origin[1],431,end)]
   line(stream,10,'#228bcc');line(stream,5,'#82e4f5')
   for(let k=0;k<4;k++){
    const travel=((t-q.cue)*3+k*.25)%1
    circ(315+6*sin(k*33),425-18*sin(PI*travel),3.5,'#9cdfff')
   }
  }
 }
 if(grip){handFront(j[6]);checkGrip(grip)}
 sampleObject(potX,potY-36,potY)
 if(rise>0&&a==='grow')for(let i=0;i<4;i++)spark(potX+74*cos(1.64*i),potY-129+46*sin(1.64*i),rise*(9+3*sin(t*4+i)),lemon,t*.6)
 if(q.outcome==='goal_missed')slip(377,318,'?',lemon,.065,.81)
}
function drawerAct(){
 const d=setup(),r=actionTime(),drawer=q.item==='drawer',open=drawer&&['open','close'].includes(q.action)
 const slide=drawer?(open?(q.action==='close'?1-smooth(go(r,.32,.83)):smooth(go(r,.32,.83))):d.opening):0
 workbench(slide)
 const grip=[337-58*slide,deskTop+55+34.22*slide]
 const rest=[207,481]
 const hand=open?tweenPoint(rest,grip,smooth(go(r,.01,.32)),20):tweenPoint(rest,[306,482],smooth(r),10)
 const j=workPose({x:173,hand,lean:22+48*smooth(go(r,0,.33)),dip:open?119*smooth(go(r,0,.32)):47*smooth(r),angle:.16})
 if(open&&r>=.32){handFront(j[6]);checkGrip(grip)}
 if(q.outcome==='goal_missed')slip(370,337,'?',lemon,.05,.84)
}
function connection(){
 const r=clockOf(q.cue,q.end,1.25),v=smooth(go(r,.07,.71)),x=269+42*v,y=401+26*v
 workbench()
 artProp(q.extra,391,435,0,1)
 const grip=[x-10,y]
 const j=workPose({x:151,lean:15+21*v,hand:grip})
 line([x-24,y,'q',219,449,236,574],7,ink)
 artProp(q.item,x,y,PI*.5)
 handFront(j[6]);checkGrip(grip);sampleObject(x,y,y+25)
 effectPings(324,426,go(r,.66,1),lemon)
}
function openPanel(){
 const isDoor=q.item==='door',r=clockOf(q.cue,q.end,1.35)
 const w=smooth(go(r,.24,.78)),amount=q.action==='close'?1-w:w
 if(!isDoor){
  casement(219,107,264,266,setup().night,true)
  const bar=241+106*amount
  rect(bar-12,117,121,246,'#dcffff60',ink,4,4)
  rect(bar-6,123,109,234,null,white,4)
  line([bar,274,bar,308],8,ink)
  const grip=[bar,301],extend=smooth(go(r,0,.24))-smooth(go(r,.81,1))
  const j=workPose({x:166,lean:12+amount*36,hand:tweenPoint([223,444],grip,extend,21)})
  if(extend===1){handFront(j[6]);checkGrip(grip)}
  fade(amount,()=>{for(let i=0;i<3;i++)line([332,220+i*34,'q',230,188+i*54,134+26*sin(4*t+i),236+i*27],3,white)})
 }else{
  rect(251,205,216,436,navy,ink,5,6)
  vista(260,213,198,420,false,true)
  rect(260,213,198*(1-.87*amount),420,tan,ink,4,4)
  circ(261+174*(1-.87*amount),433,10,lemon,ink,3)
  const f=smooth(go(t,q.cue,q.end))
  walkCycle(129+232*f,653,1.15,232*f,f,1,setup().carry)
  rect(455,211,17,433,wood,ink,3)
 }
}
