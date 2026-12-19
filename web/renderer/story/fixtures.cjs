// Reusable scenery, props, timing and camera for objects removed from a wall.
// Every pose is seekable. A card on the wall and a carried card are exclusive.
const fixtureArt=new Set(['bistro','storeroom','classroom'])
const rampAt=(start,span)=>smooth(go(t,start,start+span))
function displayPhase(d,now){
 if(now>=(d.rooms[1]?.at??noCue))return now>=(d.many??noCue)?'inventory':'arrival'
 if(now>=(d.fire??noCue)-.13)return 'reaction'
 if(now>=(d.carry??d.impact?.a??noCue))return 'tracking'
 if(now>=d.detach.a-.51)return now>=(d.transfer?.a??noCue)?'exchange':'removal'
 if(now>=(d.cash?.a??noCue))return 'offer'
 return d.turns.some(v=>v.a<=now&&now<v.b)?'dialogue':'pair'
}
function fixtureDirection(shot){
 const d=plan.fixtures,now=(shot.at+shot.end)*.5
 const place=d.rooms.findLast(v=>v.at<=now).key,view=displayPhase(d,now)
 return {space:place,location:place,venue:fixtureArt.has(place)?place:'',view,duo:d.duo,
  night:false,action:shot.action,id:d.kind,streak:1,insert:view==='offer'?'cash':''}
}
function displaySet(key,pan=0){
 if(backgrounds.has(key+'-day'))encounterSet({place:key},pan)
 else if(key==='bistro')cookhouse(true)
 else if(key==='lounge')lounge()
 else study(false)
}
function haloAt(x,y,r,rgb,amount=.56){
 const g=c.createRadialGradient(x,y,0,x,y,r)
 g.addColorStop(0,'rgba('+rgb+','+amount+')')
 g.addColorStop(1,'rgba('+rgb+',0)')
 circ(x,y,r,g)
}
function mountArt(kind,x,y,z=1,angle=0,lit=true){
 layer(x,y,angle,z,()=>{
  if(kind==='clock'){
   circ(0,4,54,ink)
   circ(0,0,53,tan,ink,5)
   circ(0,0,45,white,ink,3)
   burst(0,0,12,36,5,0,ink,TAU,2)
   line([-19,-10,0,0,22,-19],5)
   line([0,0,33*cos(t*.105),33*sin(t*.105)],1.9,orange)
   circ(0,0,4,orange)
   return
  }
  rect(-78,-30,156,71,'#12172973',null,0,10)
  rect(-77,-35,154,70,kind==='exit'?'#263d4a':'#b86639',ink,4,9)
  if(kind==='frame'){
   rect(-67,-26,134,52,'#8cdde1',cream,5)
   circ(24,-9,10,lemon)
   path([-64,23,-31,-13,7,25,-64,25],'#1f8271',null)
   path([-24,24,10,-3,45,16,63,0,63,24],mint,null)
  }else if(kind==='menu'){
   rect(-70,-28,140,56,'#134948',cream,3,5)
   str('菜单',-31,11,29,cream,'Mandarin')
   for(const y of [-13,0,13]){line([12,y,40,y],3,white);circ(53,y,3,lemon)}
  }else{
   if(lit)haloAt(0,0,104,'242,116,48',.43)
   rect(-70,-28,140,56,lit?'#e63c34':'#98252e',white,3,5)
   str('出口',-19,15,38,white,'Mandarin')
   line([24,0,54,0],6,white)
   line([42,-12,54,0,42,12],6,white)
   path([-67,-25,9,-25,-47,25,-67,25],'#ffffff1e',null)
  }
  for(const i of [-1,1])circ(i*74,-1,1.6,cream)
 })
}
function mountWall(d){
 const [x,y]=[270,190]
 if(d.door){
  rect(171,218,198,377,'#32284454',null,0,9)
  rect(178,215,184,370,'#b5754a',ink,5,10)
  rect(188,224,164,361,'#ffdda3',ink,3,5)
  rect(194,231,152,351,grad('#186771','#104350',237,560),ink,4,3)
  for(const i of [-1,1])rect(273+34*i-32,403,58,157,null,'#469082',3,4)
  circ(270,308,56,'#efbd71',ink,4)
  circ(270,308,46,'#8dc9dc',ink,3)
  clip(225,263,90,90,()=>{
   for(let i=-1;i<2;i++)line([221+i*32,356,295+i*32,247],12,'#fbf5e391')
  },45)
  rect(204,392,16,44,tan,ink,3,5)
  circ(212,406,7,lemon,ink,2);line([211,406,243,406],5,lemon)
  rect(187,576,166,9,'#f8cf85',ink,3,2)
 }
 rect(x-57,y-21,114,42,'#6b342852','#42251e80',2,5)
 for(const i of [-1,1]){
  circ(x+40*i,y,5,'#fbd08b',ink,2)
  line([x+40*i-2,y-1,x+40*i+2,y+1],1.7)
 }
}
function bills(pt,z,ang){
 layer(...pt,ang,z,()=>{
  for(let i=0;i<3;i++){
   const y=9-6*i
   rect(-43,y-21,86,42,'#53b691',ink,3,5)
   rect(-37,y-16,74,32,'#b4ebaa','#217659',2,3)
   for(const side of [-1,1])circ(side*28,y,5,teal)
  }
  rect(-10,-25,20,57,lemon,ink,2.5,2)
  line([-2,-20,-2,28],3,'#fff2bd')
 })
}
function serviceTable(){
 shadow(224,681,276,36)
 path([-124,521,506,521,548,782,'q',543,842,249,856,'q',-87,837,-145,789],grad('#a42330','#5a1730',584,859),ink,5)
 for(let i=0;i<7;i++){
  const x=i*93-60
  path([x,568,x+54,578,x+35,801,'q',x+19,822,x+4,801],i%2?'#b93742':'#c8464c',null)
 }
 circ(193,527,329,cream,ink,4,82)
 circ(193,521,328,'#da5242',ink,3,75)
 circ(193,521,318,null,'#ffe099',3,68)
 // Used plate, folded napkin, cutlery and a water glass.
 shadow(132,539,87,21)
 circ(130,531,79,cream,ink,3.6,22)
 circ(130,525,79,white,ink,3,21)
 circ(130,524,52,'#f4ebcd','#a79978',2,13)
 for(let i=0;i<5;i++)circ(103+14*i,524+sin(i*8)*5,2.4,'#af5736')
 line([30,559,46,513],5,ink);line([44,517,52,496],6,white)
 for(let i=-1;i<=1;i++)line([45+4*i,517,52+4*i,495],2,ink)
 path([292,502,343,490,386,526,310,541],white,ink,3)
 line([293,502,339,517,343,490],2)
 circ(248,528,19,'#933634')
 path([227,472,269,472,264,523,'q',248,532,232,523],'#f8fcf4af',ink,3)
 path([231,491,264,491,261,519,'q',248,526,235,519],'#73c7d7',null)
 line([235,478,239,514],3,white)
}
function propCandle(x,y,angle,z=1,burning=true){
 layer(x,y,angle,z,()=>{
  circ(0,-2,29,'#ce8743',ink,3,7)
  path([-22,-3,'q',-5,-6,-7,-38,7,-38,'q',4,-8,22,-3],lemon,ink,3)
  circ(0,-37,21,tan,ink,3,6)
  rect(-12,-85,24,47,'#ffdf98',ink,3,5)
  path([-12,-82,'q',2,-90,13,-82,13,-61,'q',7,-56,6,-68,-1,-69,'q',-8,-55,-12,-65],cream,ink,2)
  line([0,-84,0,-94],3)
  if(burning){
   haloAt(0,-102,72+7*sin(7*t),'255,176,52',.68)
   path([0,-90,'q',-18,-95,4*sin(13*t),-121,'q',18,-92,0,-90],lemon,orange,2)
   circ(0,-98,4,white,null,0,6)
  }
 })
}
function propVisit(kind,x,y,angle){
 if(kind==='candle')propCandle(x,y,angle)
 if(kind==='cup')exchangeProp('cup',x+26*sin(angle),y-26*cos(angle),angle,1.15)
 if(kind==='vase')layer(x,y,angle,1,()=>{
  path([-15,-86,15,-86,'q',1,-58,21,-46,'q',40,-33,18,0,-18,0,'q',-40,-33,-21,-46,'q',-1,-58,-15,-86],mint,ink,4)
  circ(0,-24,11,cream,ink,2)
 })
}
function fixtureGrip(who,index,point){
 const target=projected(...point),w=roleJoints.get(who)[index],m=currentStats()
 m.handFrames++
 m.maxGripError=max(m.maxGripError,Math.hypot(target[0]-w[0],target[1]-w[1]))
}
function displayLens(z,x,y,fn){
 layer(270,391,0,z,()=>{c.translate(-x,-y);fn()})
}
function displayWardrobe(d,who){
 return d.staff===who?{coat:1,apron:false,pin:0,service:true}:null
}
function displayExchange(d,turn){
 const removal=d.detach.a,pass=d.transfer,transfer=pass?.b??noCue
 const meeting=pass?.a??noCue,staff=d.staff??'guest',arrive=d.call??-3
 const offer=d.cash?.a??noCue
 const response=d.turns.find(v=>v.role!==d.cash?.actor&&v.a>d.notice)
 const up=rampAt(d.notice-.21,.47)*(1-rampAt(d.notice+1.7,.49))
 const approach=rampAt(arrive-.21,1.06),atWall=t>=removal-.48
 const inspect=t>=d.notice+.58&&t<min(d.notice+1.8,removal-.48)
 let zoom=1,fx=270,fy=379
 if(!atWall){
  if(inspect){zoom=1.87+.19*rampAt(d.notice+.55,1.47);fx=270;fy=244}
  else if(t<min(arrive+.08,d.notice)){zoom=1.54-.15*rampAt(0,arrive+.08);fx=174;fy=396}
  else if(response&&t>=response.a-.52&&t<min(response.b+.08,offer)){
   zoom=1.48+.08*rampAt(response.a-.52,1.46);fx=response.role==='guest'?344:196;fy=345
  }else if(t>=offer){
   const close=rampAt(offer+.71,.55)*(1-rampAt(removal-1.76,.43))
   zoom=1.1+.45*close;fx=270+(d.cash.actor==='lead'?-92:92)*close;fy=382
  }
 }else{
  zoom=1.09+.16*(1-rampAt(removal,.68));fx=270;fy=322+45*rampAt(removal,.75)
 }
 displaySet(d.rooms[0].key,3*sin(1.1*t))
 displayLens(zoom,fx,fy,()=>{
  mountWall(d)
  const pull=back(go(t,removal,removal+.82))
  const act=d.detach.actor,direction=act==='lead'?-1:1
  const grasp=rampAt(removal-.46,.46)
  const release=rampAt(transfer+.07,.4)
  const give=rampAt(meeting-.25,max(.3,transfer-meeting+.25))
  const grip=(who)=>who==='guest'?4:6
  const ready=atWall||d.rooms[0].key!=='bistro'
  let art=tweenPoint([270,190],[270+direction*21,392],pull)
  art=tweenPoint(art,[270,376],give,13)
  art=tweenPoint(art,[270-direction*71,396],release)
  const rot=.13*direction*sin(PI*pull)-.055*direction*release
  const size=.95+.08*pull
  const contact=side=>offsetAt(...art,side*(d.kind==='clock'?49:69)*size,12*size,rot)
  const showMoney=offer<removal&&t>=offer-.14&&!atWall
  const cashSide=d.cash?.actor==='guest'?-1:1
  const pay=rampAt(offer-.14,.68),present=rampAt(offer+.68,.58)
  const accept=d.duo?rampAt(removal-1.52,.52):0
  const money=[270+cashSide*(-115+92*pay+26*present+53*accept),508-146*pay+36*present+4*sin(5*t)]
  if(!ready){
   rect(21,343,182,286,'#643537',ink,4,28)
   rect(31,353,162,277,'#943e3c',tan,3,19)
  }
  for(const who of ['lead','guest']){
   const guest=who==='guest',side=guest?1:-1,sign=-side
   if(guest&&!d.duo)continue
   const arriving=who===staff&&!atWall&&d.call!=null
   const x=270+side*((ready?154:150)+(arriving?251*(1-approach):0))
   const z=ready?1.34:guest?1.42:1.52
   const y=ready?329:guest?352+4*sin(t*3):406+4*sin(t*2.6)
   const speaking=turn?.role===who,ask=response&&t>=response.a-.5&&t<offer
   let inner=[x+sign*52,y+105],outer=[x+side*58,y+133,sign]
   if(!ready){
    inner=[x+sign*59,458+5*cos(t*4)]
    if(!guest)outer=[x-63,480,1]
   }
   if(d.call!=null&&who!==staff){
    const wave=rampAt(arrive-.46,.44)*(1-rampAt(arrive+.73,.39))
    inner=tweenPoint(inner,[x+sign*(102+13*cos(13*t)),y-83+9*sin(t*12)],wave)
   }
   if(t<removal-.48&&(!guest||speaking)){
    const point=guest?0:up
    inner=tweenPoint(inner,[x+sign*131,y-85],point,15)
    if(ask&&speaking)inner=[x+sign*114,y+8+11*sin(t*8)]
   }
   const receiving=showMoney&&who!==d.cash.actor
   if(showMoney){
    const target=[money[0]-sign*28,money[1]+12]
    const blend=receiving?rampAt(removal-1.96,.44):1-rampAt(removal-1.52,.45)
    inner=tweenPoint(inner,target,blend,12)
   }
   if(ready){
    if(who===act){
     const target=t<transfer?contact(side):[270+side*70,391]
     inner=tweenPoint(inner,target,grasp*(1-release),23)
    }else if(pass){
     inner=tweenPoint(inner,contact(side),rampAt(meeting-.13,transfer-meeting+.13),22)
    }
   }
   const cue=speaking?turn.a:ready?removal:ask?response.a:showMoney?offer:arrive
   const face=ready?who===act?'focused':'smile':guest?
    showMoney?'stunned':ask?'worried':t>d.notice?'o':'smile':
    showMoney&&t>offer+.77&&!speaking?'joy':t<d.notice-.17?'smile':ask?'neutral':'smile'
   clip(-360,0,1260,ready?850:470,()=>{
    memoirActor({guest,x,y,z,capRight:!guest,front:true,facing:1,face,look:sign*.81,
     down:ready?-.75+.98*pull:showMoney&&guest?.45:-.72*up+(guest?.26:-.14),
     lean:sign*(speaking?6:arriving?4*approach:0),angle:(ask?.12:.042)*sign+.024*sin(5*t),
     talk:speaking,cue,targets:guest?[inner,outer]:[outer,inner],
     outfit:displayWardrobe(d,who),seated:!ready})
   })
   if(!guest&&up>.94&&!atWall)line([...inner,inner[0]+17,inner[1]-32],8)
   if(ready&&who===act&&t>=removal&&t<transfer)fixtureGrip(who,grip(who),contact(side))
   if(pass&&t>=transfer&&who===pass.to)fixtureGrip(who,grip(who),contact(side))
   if(showMoney&&(who===d.cash.actor?t<removal-1.52:t>=removal-1.52))
    fixtureGrip(who,grip(who),[money[0]-sign*28,money[1]+12])
  }
  mountArt(d.kind,...art,size,rot)
  if(t>=removal&&t<transfer+.1)handFront(contact(direction),0,1.2)
  if(pass&&t>=transfer-.07)handFront(contact(-direction),0,1.22)
  if(t>=removal&&t<removal+.28)fade(1-go(t,removal+.09,removal+.28),()=>burst(270,190,10,77,23,.1,lemon))
  if(!ready)serviceTable()
  if(showMoney){
   bills(money,1.04*back(go(t,offer-.15,offer+.25)),cashSide*(-.17+.05*sin(t*6)))
   const side=t<removal-1.52||!d.duo?cashSide:-cashSide
   handFront([money[0]-side*28,money[1]+12],0,1.2)
   for(const i of [-1,1])spark(money[0]+i*52,money[1]-28,7+6*sin(7*t+i),lemon)
  }
 })
}
function carryArtwork(d,x,floorY,z,phase,walk,turn,free=null,face='smile',look=.65,lean=0){
 const who=d.holder,guest=who==='guest',saying=turn?.role===who
 const y=floorY-z*226
 const bob=abs(sin(phase))*5*walk
 const angle=-.067+sin(t*4)*(.012+.046*walk)
 const center=[x+22*z,y+(63+bob)*z+2*sin(4*t)]
 const size=z*.82
 const hand=i=>offsetAt(...center,i*size*(d.kind==='clock'?45:62),size*15,angle)
 const left=hand(-1),right=free||hand(1)
 stageWalk(x,floorY,z,guest,phase,walk,look,face,{targets:[left,right],front:true,
  down:face==='worried'?.54:.06,cue:saying?turn.a:d.sigh??d.carry??d.detach.a,
  talk:saying,lean:lean+4*walk,angle:face==='worried'?.166:angle*.48,outfit:displayWardrobe(d,who)})
 mountArt(d.kind,...center,size,angle)
 fixtureGrip(who,4,left)
 handFront(left,0,z*.95)
 if(!free){fixtureGrip(who,6,right);handFront(right,0,z*.95)}
 return right
}
function tumbleSet(d){
 const hit=d.impact?.a??noCue,dt=t-hit
 if(!d.impact)return
 shadow(380,665,94)
 rect(302,499,159,163,'#994c34',ink,4,8)
 rect(312,510,139,110,'#793738',tan,2,9)
 rect(290,493,183,21,'#dc9856',ink,4,4)
 rect(311,525,136,51,'#bc683a',ink,3,5)
 circ(379,548,7,lemon,ink,3)
 for(const x of [316,447])rect(x-6,647,13,24,ink)
 const contact=go(dt,0,.43),r=contact*contact*.7+.3*contact
 const bounce=sin(PI*go(dt,.43,.74))
 const x=369+6*r+5*bounce
 const y=493-10*sin(PI*r)-11*r-14*bounce
 propVisit(d.impact.kind,x,y,r*PI*.5+.11*bounce)
 if(d.impact.kind==='candle'&&d.fire!=null&&dt>.53){
  // Ignite at the toppled wick and follow it into the next shot.
  const grow=rampAt(max(hit+.53,d.fire-1.03),.84)
  if(grow>0)fireLine(469,481,96*grow,152*grow,3)
 }
 if(dt>0&&dt<.27)fade(1-go(dt,.08,.27),()=>burst(368,428,8,33,22,.3,lemon,TAU,5))
 if(d.impact.kind==='cup'&&dt>.2)fade(rampAt(hit+.2,.3),()=>circ(465,495,35,'#64cce9a1',null,0,6))
}
function displayWalkaway(d,turn){
 const hit=d.impact?.a??noCue,dt=t-hit,step=d.carry??hit-.8
 const arrival=max(step+.32,hit)
 const end=d.rooms[1]?.at??plan.seconds
 const depart=hit<noCue?hit+.04:step+max(1.15,(end-step)*.7)
 const p=go(t,step,arrival)
 const x=hit<noCue?(t<hit?mix(83,261,p):261+min(500,dt*342)):mix(64,455,go(t,step,depart))
 const close=hit<noCue?rampAt(hit-.34,.31)*(1-rampAt(hit+.69,.46)):0
 const insert=hit<noCue&&dt>.82&&t<(d.fire??hit+1.43)-.13
 displaySet(d.rooms[0].key,-15*p)
 displayLens(insert?1.8:1+.32*close,insert?414:270+54*close,insert?447:374+27*close,()=>{
  mountWall(d)
  if(d.door){
   rect(194,231,152,349,grad('#23304b','#6896af',230,574),ink,4)
   for(let i=0;i<8;i++){
    const px=196+i*18,py=363+67*sin(7*i)
    rect(px,py,18,511-py,i%2?'#143256':'#214973')
    for(let j=0;j<4;j++)rect(px+4,py+9+j*15,7,5,lemon)
   }
   const opening=1-rampAt(hit+.27,.48)
   const edge=346-94*opening
   path([194,231,edge,231+35*opening,edge,579-25*opening,194,579],'#176369',ink,4)
   circ(edge-14,411,7,lemon,ink,2)
  }
  const z=1.25
  carryArtwork(d,x,634,z,(x-83)/30,1,turn,null,dt>0&&dt<.6?'o':'smile')
  tumbleSet(d)
 })
}
function fireLine(x,y,w,h,seed){
 if(h<1||w<1)return
 haloAt(x,y-h*.42,w*.79,'255,96,18',.74)
 layer(x,y,0,1,()=>{
  const n=8,span=w/n
  for(let k=0;k<2;k++){
   const base=min(34,h*.105,w*.12)
   const pts=[-w/2,0]
   for(let i=0;i<n;i++){
    const a=i*span-w/2
    const phase=i*2.17+seed+t*(6+i%3)
    const height=h*(.68+.21*sin(phase)+.15*cos(t*9+i))*(k?.56:1)*(.52+.48*sin(PI*(i+.5)/n))
    const twist=span*.38*cos(phase)
    pts.push('c',a-span*.21,-height*.54,a+span*.98+twist,-height*.6,a+span*.48+twist,-height,
      'c',a+span*1.16+twist,-height*.77,a+span*.75,-height*.38,a+span,-height*.21)
   }
   pts.push('q',w*.51,base*.93,0,base,'q',-w*.48,base,-w/2,0)
   path(pts,k?'#ffda4d':'#fc5829',k?null:'#a63429',2.7)
  }
  for(let i=0;i<21;i++){
   const p=(t*1.19+i*.237)%1
   fade(1-p,()=>circ(w*(sin(i*17)*.47)+15*sin(t*3+i),-h*(.31+p*1.42),2+i%4,'#ffe786',null,0,5+i%4))
  }
 })
}
function displayAlarm(d,turn){
 const since=t-d.fire,flash=rampAt(d.fire-.12,.58),panic=d.alert??d.fire+.61
 const role=turn?.role||(d.holder==='lead'?'guest':'lead'),guest=role==='guest',talk=turn?.role===role
 const question=rampAt(panic-.23,.4),look=sin(t*5.7),reaction=rampAt(panic+.1,.49)
 const shake=sin(since*41)*2*(1-rampAt(d.fire,.7))
 displaySet(d.rooms[0].key,shake)
 rect(0,0,540,960,'#431f4099')
 for(let i=0;i<14;i++){
  const p=(t*.48+.1*i)%1
  circ(i*45-28+22*sin(4*p+i),592-p*645,53+37*p,'#36263b65')
 }
 displayLens(1+.29*reaction,270+44*reaction+shake,366-10*reaction,()=>{
  mountWall(d)
  haloAt(141,458,332,'255,92,16',.53)
  if(d.duo){
   const x=415-35*rampAt(panic-.66,.48)+6*look
   const hand=question*(18*sin(t*20)+69)
   const targets=[[x-109,422-hand*1.5],[x+88,416-hand*1.46]]
   stageWalk(x,672,1.39,guest,since*12,.5*(1-question),-.75+.32*look,'scared',{
    targets,front:true,talk,cue:panic,sweat:true,down:-.76+.25*look,lean:-7.5+look*3,
    angle:-.15+.05*look,outfit:displayWardrobe(d,role)})
  }
  // Keep the empty mount visible through the reaction.
  for(const i of [-1,1])line([270+80*i,191,270+104*i,181],5,lemon)
  fade(question,()=>str('?',190,165+4*look,82,lemon,'Pop','center',6,ink))
 })
 fireLine(487,681,297,318-77*question,3)
 fireLine(62,677,351,flash*383,1)
 fireLine(260,721,687,flash*198,22)
 rect(0,630,540,372,grad('#ff902300','#aa3337',633,744))
 rect(0,734,540,290,grad('#aa333700','#511b31',734,911))
}
function stockRack(d,x,y,n,scale){
 layer(x,y,0,scale,()=>{
  for(const dx of [-85,85]){
   rect(dx-7,-n*74,14,n*74+12,'#48868e',ink,3,4)
   for(let i=0;i<n;i++)circ(dx,-22-74*i,3,cream)
  }
  for(let k=0;k<n;k++){
   const row=-k*74
   rect(-96,row-4,192,13,'#efae57',ink,3,3)
   mountArt(d.kind,0,row-37,d.kind==='clock'?.56:.86,.04*sin(k*10+x),k%3!==2)
  }
 })
}
function displayInventory(d,turn){
 const place=d.rooms[1]?.key??d.rooms[0].key
 const arrive=d.rooms[1]?.at??d.detach.a+.74
 const tap=d.switch??noCue,on=d.light??d.switch??arrive
 const reveal=d.many??noCue,cut=d.sigh??noCue
 const walk=rampAt(arrive,max(.53,min(1.21,tap-arrive+.04)))
 const wide=rampAt(reveal,.91),lit=rampAt(on,.12)
 const point=rampAt(tap-.15,.42)*(1-rampAt(tap+.39,.33))
 const x=mix(83,253,walk)+6*sin(t*2)
 const hold=turn?.role===d.holder
 const tired=t>=cut
 const time=t-cut
 const z=1.3-.22*wide
 const spot=walk*walk
 const close=tired?1.79+.16*rampAt(cut,.86):1.18+.31*spot-.49*wide
 const pressed=t>=tap+.26
 displaySet(place,3*sin(t))
 if(t<on)rect(0,0,540,960,'#0f172a70')
 displayLens(close,x+42*spot*(1-wide),tired?413:405,()=>{
  if(t>=reveal){
   for(let i=0;i<2;i++){
    stockRack(d,68+404*i,588,7,.95)
     stockRack(d,157+222*i,577,6,.6)
   }
   if(!tired){
    for(const i of [-1,1])for(let k=0;k<4;k++)
     mountArt(d.kind,270+i*(185+34*sin(k*7)),627-38*k,.77,.27*i*sin(k+1))
   }
  }
  const sw=[397,354]
  if(d.switch!=null&&t<reveal){
   rect(366,311,62,86,'#14223d76',null,0,9)
   rect(363,309,62,86,cream,ink,4,8)
   rect(376,326,36,50,pressed?mint:'#dc8b51',ink,3,7)
   rect(378,pressed?329:358,32,14,white,ink,2,4)
   for(let i of [-1,1])circ(394,351+36*i,2,ink)
   if(point>.99)burst(...sw,8,49,13,0,lemon)
  }
  const light=lit*(1-.48*sin(PI*go(t,on+.09,on+.18)))
  fade(.48*(1-light),()=>rect(-250,-190,1090,1370,'#0a1534'))
  fade(light,()=>{
   path([212,46,328,46,546,680,0,680],grad('#fffac760','#fff9d500',22,704),null)
   haloAt(276,111,261,'255,218,146',.34)
  })
  line([270,-120,270,40],6)
  path([224,58,257,23,283,23,316,58],teal,ink,3)
  circ(270,59,40,lit?lemon:ink,ink,3,9)
  const dy=sin(PI*go(time,.06,.82))*16
  const y=633+dy
  const free=point>0?tweenPoint([x+87,y-212],sw,point,21):null
  carryArtwork(d,x,y,z,walk*6.3,1-walk,turn,free,
   tired?'worried':t>=reveal?'stunned':'neutral',tired?-.5:wide>.5?.85*sin(t*6):.8,tired?9:4)
  if(point>.999)fixtureGrip(d.holder,6,sw)
  if(tired){
   const breath=go(time,.32,1.35)
   fade(sin(PI*breath),()=>layer(x-43-56*breath,355-44*breath,0,.46+.45*breath,()=>{
    cloud(0,0,.47,'#fffdebde')
    line([23,8,49,17],3,white)
   }))
  }
  if(t>=reveal){
   for(let i=-3;i<=3;i++){
    const px=270+105*i
    mountArt(d.kind,px,735-119*abs(i)/3,.82,.32*cos(i*17))
    mountArt(d.kind,px-17,799-103*abs(i)/3,.92,.12*sin(i*15),false)
   }
  }
 })
 if(on>arrive)fade(.25*(1-lit),()=>bg('#001938'))
 fade(.34*sin(PI*go(t,on,on+.19)),()=>bg(white))
}
function illustrateFixtures(){
 const d=plan.fixtures,turn=d.turns.find(v=>v.a<=t&&t<v.b)
 const phase=displayPhase(d,t)
 const stats=currentStats()
 const present=t<d.detach.a
 if(present)stats.mounted=(stats.mounted||0)+1
 if(t>=(d.many??noCue))stats.inventory=(stats.inventory||0)+1
 if(phase==='inventory'||phase==='arrival'||(d.rooms.length===1&&t>=(d.many??noCue)))displayInventory(d,turn)
 else if(phase==='reaction')displayAlarm(d,turn)
 else if(phase==='tracking')displayWalkaway(d,turn)
 else displayExchange(d,turn)
 const cut=d.rooms[1]?.at
 if(cut!=null)fade((1-cap(abs(t-cut)/.19))**2,()=>bg('#0c1327'))
 rect(0,654,540,313,grad('#150e2700','#130f29c0',646,871))
}
