// A crack has two complementary edges. Discarded halves are the actual
// perches of the brood. Frames depend on the word clock, never the last draw.
function hatchDirection(shot){
 const d=plan.pov,view=shot.camera
 return {space:d.place,location:d.place,venue:d.place,view,night:false,duo:false,
  mainGuest:d.presenter==='guest',action:view,id:shot.item,streak:1,insert:['lift','hatch','pet','nuzzle'].includes(view)?shot.item:''}
}
const hatchEase=(a,b,x=t)=>smooth(go(x,a,b))
function hatchGarden(z){
 portraitPlate(setup().plate,0,1+.18*(z-1))
 if(!backgrounds.get(setup().plate)){
  circ(21,597,480,'#81be87',null,0,255)
  circ(525,595,354,'#b4d595',null,0,282)
  rect(0,470,540,500,grad('#ffda8a','#f59d52',455,930))
 }
 rect(0,0,540,960,grad('#fffce632','#ffe0960a',170,610))
 haloAt(259,395,331,'255,244,192',.34)
 for(let i=0;i<27;i++){
  const x=(i*197+12*t)%610-40,y=102+i*22+sin(t*.94+i*5)*21
  circ(x,y,1.74+.8*sin(1.7*t+i),'#fffde5c7')
 }
 for(let i=0;i<9;i++){
  const x=(19*t+i*167)%570-16,y=(31*t+94*i)%776
  circ(x+21*sin(i+2*t),y,5,'#fff1dbcd',null,0,2.4,t+i)
 }
}
function shellCurve(f){
 const a=f*TAU
 return [sin(a)*(1-.15*cos(a)),-1.35*cos(a)]
}
function shellLine(start,end){
 const out=[]
 for(let i=0;i<=48;i++)out.push(...shellCurve(mix(start,end,i/48)))
 return out
}
const shellTeeth=[[-1,0],[-.79,-.12],[-.54,.085],[-.28,-.19],[-.035,.02],[.22,-.17],[.48,.09],[.73,-.14],[1,0]]
function shellPiece(side,r,tint,crack=0){
 const edge=side===0?shellLine(0,1):side<0?shellLine(-.25,.25):shellLine(.25,.75)
 const points=[...edge,...(side<0?[...shellTeeth].reverse():side>0?shellTeeth:[]).flat()]
 const w=cap(4.3/r,.032,.092),colors=[['#fffde9','#77d9cc','#419caa'],['#fff6cd','#ffbc76','#df6e42'],['#f9f0ff','#c7b1fc','#8774c9'],['#ffffed','#ffe7b0','#eb9f63']]
 const [hi,lo,dot]=colors[tint%4]
 path(points,grad(hi,lo,-1.04,1.15),null)
 c.save();c.clip()
 path([-.68,-1.4,'c',1.15,-1.04,1.05,1.29,-1.18,.86,-.9,1.7,1.34,1.6,1.21,-1.58],'#49287523',null)
 for(let i=0;i<27;i++){
  const x=sin(i*21.44)*.98,y=1.31*cos(i*4.62)
  circ(x,y,.023+.041*(i%4)/3,dot+'92',null,0,.038+.04*(i%3)/2,-.71*i)
 }
 circ(-.45,-.79,.087,'#ffffffce',null,0,.235,.62)
 circ(-.61,-.49,.063,'#ffffffc9')
 c.restore()
 path(points,null,ink,w)
 if(!side&&crack>0){
  const stroke=[-1,0]
  for(let i=1;i<shellTeeth.length;i++){
   const a=shellTeeth[i-1],b=shellTeeth[i],p=cap(crack*8-i+1)
   stroke.push(mix(a[0],b[0],p),mix(a[1],b[1],p))
  }
  line(stroke,w,ink)
  if(crack>.43)line([-.28,-.19,-.33,-.36,-.26,-.46],w*.66)
 }
}
function hatchBird(id,x,y,r,a,mood,flap,variant,lean=0,profile=0){
 const duck=variant==='duck',body=variant==='bird'?['#bcf1ff','#52b6f3']:duck?['#fff7a5','#fdc742']:[
  ['#fff497','#ffb526'],['#ffebaf','#ff9242'],['#fff9de','#ffc981']][id%3]
 const w=cap(4.3/r,.04,.096),b=sin(t*7.35+id*13.1)
 layer(x,y,a,r,()=>{
  const wing=.32*b+flap*1.04
  for(const k of [-1,1])layer(.77*k,.18,-k*wing,k<0?1-.8*profile:1,()=>{
   c.scale(k,1)
   path([0,-.28,'q',.84,-.6,.59,-.23,'q',.18,.58,-.21,.31],body[1],ink,w)
   line([.23,-.04,.48,-.23],w*.58,'#d98337')
  })
  circ(0,.05,.968,grad(body[0],body[1],-.52,1.11),ink,w,1.02)
  circ(0,.65,.634,'#fff8dac9',null,0,.36)
  for(let k=-1;k<=1;k++){
   const curl=k*.18+.07*b
   line([k*.095,-.88,'q',k*.11+.02,-1.16,curl+.08,-1.2+.06*abs(k)],w*.72)
  }
  if(id%3===2){
   layer(.44,-.85,.35,.36,()=>{
    for(let n=0;n<5;n++)circ(.37*cos(n*1.257),.37*sin(n*1.257),.27,'#ff9fb1',ink,.08)
    circ(0,0,.25,lemon,ink,.075)
   })
  }
  layer(lean,-.075,0,1,()=>{
   for(const k of [-1,1]){
    if(k<0&&profile>.54)continue
    const ex=k*.365-.53*profile
    circ(k*.568-.54*profile,.22,.15,'#ff8980',null,0,.079)
    if(mood==='happy'||(t+.7*id)%2.6<.106)line([ex-.108,.013,'q',ex,-.16,ex+.108,.013],w*1.06)
    else{
     circ(ex,-.04,.096,ink,null,0,.142)
     circ(ex-.02,-.084,.039,white)
    }
   }
   const open=mood==='call'?.085*(1+sin(t*30+id)):0
   // The same beak rotates into profile as the bird leans in.
   layer(-.775*profile,.02*profile,profile*1.35,1+.32*profile,()=>{
    if(duck){
     rect(-.267,.058,.536,.155+open,'#ff9132',ink,w*.69,.09)
     line([-.135,.144,.133,.144],w*.52)
    }else{
     path([-.181,.094,0,.014,.18,.094,.013,.261+open],orange,ink,w*.74)
     line([-.145,.111,.15,.111],w*.52)
    }
   })
  })
 })
}
function shellMagic(x,y,r,f){
 if(f<=0||f>=1)return
 fade(1-f*f,()=>{
  for(let i=0;i<14;i++){
   const a=i*2.4,v=.62+(i%4)*.17
   const dx=cos(a)*r*(.54+f*v),dy=sin(a)*r*f*v+r*(1.6*f*f-.86*f)
   if(i%3===0)spark(x+dx,y+dy,(1-f*.68)*11,lemon,a+f)
   else layer(x+dx,y+dy,5*f+a,1,()=>path([-3,-6,6,-4,4,5,-5,1],white,ink,1.6))
  }
 })
}
function brushEgg(x,y,r,f){
 const pen=go(f,.035,.71),[dx,dy]=shellCurve(pen)
 if(pen<1&&pen>0)layer(x,y,0,r,()=>{
  path(shellLine(0,pen),'#fff7dc56',null)
  line(shellLine(0,pen),5/r)
  line(shellLine(max(0,pen-.12),pen),2/r,lemon)
 })
 if(pen>=1){
  layer(x,y,0,r*back(go(f,.70,.84)),()=>shellPiece(0,r,0))
  shellMagic(x,y,r,go(f,.71,.96))
 }
 if(f<.94){
  const depart=hatchEase(.72,.94,f),entry=1-ease(f/.075)
  const bx=x+dx*r-89*depart,by=y+dy*r-186*depart-87*entry
  fade(1-depart,()=>layer(bx,by,.36+.58*cos(TAU*pen)-depart,1,()=>{
   path([-9,-43,-6,-138,'q',0,-154,6,-138,9,-43],orange,ink,4)
   line([-2,-124,-2,-60],2.8,'#ffa078')
   path([-10,-34,'q',-19,-11,0,0,'q',18,-13,10,-34],ink)
   path([-7,-27,'q',-10,-10,0,0,'q',3,-12,-1,-19],mint,null)
   rect(-12,-56,24,26,lemon,ink,3.7,4);line([-11,-39,11,-39],2.6)
   spark(0,0,9,white,t*3)
  }))
 }
}
function hatchSlot(i){
 // One socket per half. Larger shells are behind smaller ones.
 const row=floor(i/2),left=i%2===0
 const x=[123,72,109,175][row],r=[89,64,41,30][row]
 return {x:left?x:540-x,y:[410,534,593,630][row],r}
}
function hatchHeart(x,y,f){
 if(f<=0||f>=1)return
 fade(cap(5-5*f),()=>layer(x+14*sin(f*4),y-62*ease(f),-.23,back(f/.28),()=>{
  path([0,21,'c',-45,-8,-12,-33,0,-12,'c',13,-35,44,-8,0,21],'#ff527d',ink,3)
  circ(-10,-10,3,white)
 }))
}
function hatchContext(){
 const d=plan.pov,e=d.events[q.round],k=e.kind
 const by=kind=>d.events.find(x=>x.kind===kind)
 const age=(kind,secs=1,delay=0)=>{
  const v=by(kind)
  return v?hatchEase(v.at+delay,v.at+delay+min(secs,v.end-v.at-delay)):0
 }
 const reach=(kind,from,to)=>{
  const v=by(kind)
  return v?hatchEase(from,to,(t-v.at)/(v.end-v.at)):0
 }
 const rush=by('rush'),charge=rush?go(t,rush.at+.07,rush.at+min(1.14,(rush.end-rush.at)*.63)):0
 const splits=d.events.filter(v=>v.kind==='split'),small=23
 const extent=d.giant?151:d.layers?111:55
 function egg(n){
  const f=n/max(1,d.layers)
  const r=d.layers?mix(extent,small,f):extent
  return {x:mix(353,309,f),y:638-r*1.35,r}
 }
 const opening=k==='split'?hatchEase(.22,.88,u):0
 const depth=e.depth+opening
 const size=d.layers?depth/d.layers:0
 const lift=reach('lift',.08,.58)
 const hold=reach('lift',.34,.83)
 const raise=age('hatch',.58,.1)
 const brood=age('brood',.78)
 const pet=reach('pet',0,.26)-reach('pet',.74,1)
 const kiss=reach('nuzzle',.05,.47)-reach('nuzzle',.53,.86)
 const lean=reach('lift',0,.32)-reach('lift',.34,.69)
 const tiny=egg(d.layers)
 const palm=[mix(tiny.x,304,lift)-5*kiss+14*pet,mix(638,467+sin(4*t)*1.65+17*brood,hold)-9*kiss]
 const r=mix(tiny.r,23,lift),x=palm[0],y=palm[1]-1.35*r
 const suspense=reach('turn',.03,.7)
 // A gradual push in for the held animal; pull back to show the whole
 // collection when the text introduces additional hatchlings.
 const push=reach('lift',.47,.96)
 const wide=by('turn')?reach('turn',.03,.96):reach('brood',0,.26)
 const close=push*(1-wide)
 const tap= k==='tap'?sin(PI*cap(1-abs(u-.25)*4)/2)**2+sin(PI*cap(1-abs(u-.72)*4)/2)**2:0
 const reveal=k==='reveal'?sin(PI*u)**2:0
 const jolt=(k==='split'?sin(PI*cap((u-.2)*4))*sin(u*75):0)*5
 const z=1+close*(1.23+.2*kiss)+.16*reveal+.115*reach('reply',.07,.62)*(1-charge)
 const cx=mix(270,249,close)+jolt+15*reveal
 const cy=mix(419,407,close)
 return {d,e,k,by,egg,depth,size,splits,charge,opening,lift,hold,raise,brood,pet,kiss,lean,
         x,y,r,palm,suspense,close,wide,push,tap,reveal,z,cx,cy}
}
function hatchShellRow(h,i){
 const v=h.splits[floor(i/2)],slot=hatchSlot(i)
 if(!v)return
 const rel=(t-v.at)/(v.end-v.at)
 if(rel<.22)return
 const a=h.egg(v.depth),top=i%2===0
 const prog=go(rel,.22,.93),f=smooth(prog)
 const lift=sin(prog*PI)
 const x=mix(a.x,slot.x,f)+(top?-38:29)*lift
 const y=mix(a.y,slot.y,f)-(top?131:41)*lift
 const r=mix(a.r,slot.r,f)
 const s=currentStats()
 s.halves=(s.halves||0)+1
 const rot=top?-PI*f:0
 if(f>.73)fade(go(f,.73,1),()=>shadow(slot.x,slot.y+r*1.35,r,12))
 const bird=h.by('brood')
 const start=bird?bird.at+(.12+i*.73/(2*h.d.layers))*min(1.9,bird.end-bird.at):Infinity
 const pop=go(t,start,start+.4)
 if(bird&&t>=start&&h.charge===0){
  const fly=back(pop)
  const bob=sin(t*5+i*2)
  layer(x,y,0,r,()=>path([...shellTeeth.flat(),1,0,'q',.18,.78,-1,0],'#a97550',ink,3/r))
  hatchBird(i+1,x,y+r*(.51-1.16*fly+.08*bob),.864*r,cos(3*t+i)*.12,'call',.18+.2*bob,h.d.bird,(270-x)/1350)
  shellMagic(x,y,r*.77,pop)
  s.birds++
 }
 layer(x,y,rot,r,()=>shellPiece(top?-1:1,r,v.depth))
}
function hatchPose(h){
 const {e,k,d,size,lean,kiss,brood,pet,tap,charge}=h
 const s=currentStats(),ground=638,bob=sin(5*t)
 const held=!!h.lift
 const join=h.d.layers?h.size:h.hold
 const scare=cap(brood+charge),drop=hatchEase(.45,.91,charge)
 const dip= k==='split'?sin(PI*cap(u*2.1))**2:0
 const kDown=cap(join*.57+lean*.29+h.hold*.06+charge*.26)
 const hipX=113+85*join+22*scare+13*lean-12*h.reveal
 const hipY=493+kDown*89+bob*2
 const neck=[hipX+15+39*lean+11*dip-14*scare+8*kiss-9*drop,hipY-95+46*lean+14*dip+6*kiss-4*scare]
 const headAt=[neck[0]+5+5*dip-5*scare+6*kiss,neck[1]-57+2*bob]
 const j=[headAt,[hipX,hipY],neck]
 const ahead=42*join*(1-join)
 const feet=[[hipX-42-ahead,ground],[hipX+43+ahead,ground]]
 for(let i=0;i<2;i++)gaitJoint(j,8+2*i,feet[i],-1,75)
 const knock=h.egg(e.depth)
 const left=[hipX-39+7*bob,neck[1]+89]
 const right=[neck[0]+59,neck[1]+77]
 const reach=(k==='tap'||k==='split'||k==='crack')?1:0
 if(reach){
  right[0]=knock.x-knock.r*(1+.018)-21*(1-tap)-16*dip
  right[1]=knock.y+11*(1-tap)-29*dip
  if(k==='split'){
   const peel=sin(PI*go(u,.18,.74))
   right[0]=mix(knock.x-knock.r+4,neck[0]+90,h.opening)
   right[1]=mix(knock.y,neck[1]+42,h.opening)-52*peel
  }
 }
 if(k==='reveal'){
  right[0]+=35;right[1]-=86+9*bob;left[0]-=43;left[1]-=95
 }
 const v=h.by('lift')
 const grip=hatchEase(v.at-.17,v.at+.29*(v.end-v.at))
 if(grip>0){
  right[0]=mix(right[0],h.palm[0],grip)
  right[1]=mix(right[1],h.palm[1],grip)
 }
 if(pet){
  left[0]=mix(left[0],h.x-5+sin(t*15)*6,pet)
  left[1]=mix(left[1],h.y-39+1.4*bob,pet)
 }
 if(scare>0){
  left[0]=hipX-44-43*scare
  left[1]=neck[1]+86-scare*(101+17*sin(t*9)+48*charge)
 }
 const wave=sin(PI*charge)
 left[1]-=26*wave
 gaitJoint(j,4,left,1,56)
 gaitJoint(j,6,right,1,58)
 const glancing=h.suspense*(1-brood)
 const mood=charge?'scared':scare>.42?'worried':h.suspense?'stunned':h.kiss>.44?'joy':h.raise?'smile':held?'focused':(k==='split'||k==='reveal')?'o':(k==='tap'||k==='crack')?'focused':'smile'
 const gaze=cap((knock.y-headAt[1])/161,-1,1)
 const turn=h.by('brood')&&t>=h.by('brood').at?sin((t-h.by('brood').at)*4.33)*.67:.63
 shadow(hipX,ground+3,95,10)
 gaitPaint(j,1.07,e,mood,{front:true,look:mix(.75,turn,scare)-1.66*glancing,down:scare?-.42:held?.43:gaze,
  angle:.13*gaze+.14*kiss-.15*glancing-.1*scare+.13*wave,sparkle:pet>.3})
 for(let i=0;i<2;i++)gaitSole(j[8+2*i],1.1,i,0,e.actor)
 checkFeet(ground,[8,10],j)
 if(grip===1){
  checkGrip(h.palm)
  s.palmFrames=(s.palmFrames||0)+1
 }
 if(tap>.97){
  s.knocks=(s.knocks||0)+1
  burst(...right,5,9,14,-1.24,lemon,2.5,4)
 }
 if(k==='reveal'||scare>.02&&!charge)burst(headAt[0]-27,headAt[1]-73,3,8,14+3*bob,3.33,orange,1.38,5)
 return {j,headAt}
}
function hatchCore(h,pose){
 const {d,k,e,depth,egg,charge}=h,s=currentStats()
 const before=egg(e.depth)
 if(k==='draw'){
  shadow(before.x,639,before.r*.9*ease(u/.7),13)
  brushEgg(before.x,before.y,before.r,u)
  return
 }
 if(t<h.by('lift').at){
  const n=e.depth+(k==='split'&&u>=.22?1:0)
  const a=egg(n),r=a.r,x=a.x,y=a.y
  const wobble=k==='tap'?.053*h.tap:k==='split'?.045*sin(26*u)*(1-u):.014*sin(6*t)
  const crack=k==='crack'?cap(u*3):k==='split'?cap(u/.21):0
  shadow(x,638,r*.94,13)
  layer(x,y,wobble,r,()=>shellPiece(0,r,n,n===e.depth?crack:0))
  if(k==='split')shellMagic(before.x,before.y,before.r,go(u,.21,.8))
  if(k==='reveal')for(let i=0;i<4;i++)spark(x+r*1.18*cos(i*1.52),y+r*1.47*sin(i*1.52),8+5*sin(7*t+i),lemon,t)
  s.intactFrames=(s.intactFrames||0)+1
  return
 }
 const {x,y,r,kiss,raise,pet,palm}=h
 const hatch=h.by('hatch'),a=hatch.at
 const f=go(t,a,a+min(.5,.53*(hatch.end-a)))
 const bob=sin(5*t)
 if(h.lift)line([palm[0]-14,palm[1],palm[0]+15,palm[1]],9,ink)
 if(f<.31){
  layer(x,y,.103*sin(t*27)*f,r,()=>shellPiece(0,r,d.layers,f/.31))
  sampleObject(x,y,palm[1])
  return
 }
 // As the beak touches the cheek the chick tips forward over the rim.
 const bx=x-2*kiss,by=y+8-25*back(raise)+1.4*bob
 const flutter=sin(t*11)
 hatchBird(0,bx,by,22.7,-.18-.14*kiss+.07*bob,pet>.35||kiss>.26?'happy':'call',flutter*.21,d.bird,-.21,kiss)
 s.birds++
 const lid=go(f,.31,1)
 if(lid<1)fade(1-lid*lid,()=>layer(x+71*lid,y-93*sin(PI*.76*lid),3*lid,r,()=>shellPiece(-1,r,d.layers)))
 layer(x,y,0,r,()=>shellPiece(1,r,d.layers))
 shellMagic(x,y,39,lid)
 if(pet>.12){
  const [wrist,tip]=[pose.j[3],pose.j[4]]
  line([mix(wrist[0],tip[0],.79),mix(wrist[1],tip[1],.79),...tip],7.2,ink);circ(...tip,5.9,ink)
  if(pet>.9999){
   s.petFrames=(s.petFrames||0)+1
   checkGrip([x-5+sin(15*t)*6,by-22],4)
  }
 }
 if(k==='nuzzle'){
  hatchHeart(bx-13,by-27,go(u,.35,.99))
  if(kiss>.82)s.kisses=(s.kisses||0)+1
 }
 sampleObject(x,y,palm[1])
}
function hatchSwarm(h){
 const s=currentStats(),amount=2*h.d.layers,stamp=h.by('rush')
 if(!stamp||!h.charge)return
 const f=h.charge
 const settle=go(t,stamp.at+min(1.12,(stamp.end-stamp.at)*.63),stamp.end-min(.2,(stamp.end-stamp.at)*.2))
 for(let i=0;i<amount;i++){
  const slot=hatchSlot(i),p=go(f,.06*(i%4),.83+.07*(i%3)),j=smooth(p)
  const y=slot.y-.62*slot.r
  const r=mix(.864*slot.r,[96,94,76,82,64,52,48,44][i],j)
  const a=TAU*i/amount-2.32
  const x=mix(slot.x,270+128*cos(a),j)+12*sin(19*t+i)*j
  const cy=mix(y,459+100*sin(a),j)-144*sin(p*PI)+11*cos(i*5+18*t)*j
  hatchBird(i+1,x,cy,r,.34*sin(t*10+i),f>.7?'happy':'call',.62+.61*sin(t*24+i),h.d.bird)
  s.birds++
 }
 const boom=hatchEase(.53,.93,f)
 if(!boom)return
 const size=boom*(1-.27*settle)
 layer(265,501,0,size,()=>{
  for(let i=0;i<14;i++){
   const a=i*TAU/14+.69*t
   const x=163*cos(a),y=102*sin(a)
   circ(x,y,62+13*sin(t*18+i),cream,ink,4)
  }
  circ(0,0,183,cream,null,0,117)
  for(let i=0;i<5;i++){
   const a=i*1.257+t*6
   line([122*cos(a),86*sin(a),'q',116*cos(a+.48),78*sin(a+.48),109*cos(a+.64),71*sin(a+.64)],4,tan)
   spark(180*cos(a+.1),136*sin(a+.1),16,lemon,a)
  }
 })
 for(let i=0;i<11;i++){
  const a=i*2.399
  layer(265+215*cos(a)*boom,451+203*sin(a)*boom,.1+i+t*6,boom,()=>{
   circ(0,0,6,white,ink,2,17);line([0,-4,0,25],2)
  })
 }
 if(settle>.03){
  // A final gap in the dust exposes the same actor and the first bird.
  const f=back(cap(settle*2.6)),nestle=hatchEase(.38,.8,settle)
  layer(249,418-105*f+9*nestle,-.26+.18*nestle,f*1.59,()=>head(0,0,0,nestle>.49?'joy':'stunned',{guest:h.d.presenter==='guest',talk:false,look:.85,down:.29,cue:t-.26}))
  hatchBird(0,335-9*nestle,431-142*f+8*nestle,39*f,.1,'happy',.32,h.d.bird)
  hatchHeart(285,267,go(settle,.26,1))
 }
}
function illustrateHatch(){
 const h=hatchContext(),s=currentStats()
 s.cameraFrames=(s.cameraFrames||0)+1
 s.birds=0
 hatchGarden(h.z)
 layer(270,418,0,h.z,()=>{
  c.translate(-h.cx,-h.cy)
  fade(1-.96*h.close,()=>{
   for(let i=0;i<h.d.layers*2;i++)hatchShellRow(h,i)
  })
  if(h.charge<.86){
   hatchCore(h,hatchPose(h))
  }else{
   // The dust obscures the carrier and the bird. They appear only once
   // when the gap opens, without drawing a second copy under the dust.
   s.birds++
   s.occluded=(s.occluded||0)+1
  }
  hatchSwarm(h)
 })
 s.peakBirds=max(s.birds,s.peakBirds||0)
 if(s.birds>0)s.birdFrames=(s.birdFrames||0)+1
 rect(0,662,540,298,grad('#1e203400','#24223c88',662,929))
}
