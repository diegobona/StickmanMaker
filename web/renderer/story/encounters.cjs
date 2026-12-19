// Seekable two-person scenes. Positions refer to narrative roles, never
// hard-coded cast IDs. An off-screen listener keeps their original costume.
const encounterArt=new Set(['classroom','school corridor','hospital'])
function encounterAt(now){
 return plan.encounter.scenes.find(v=>v.at<=now&&now<v.end)||plan.encounter.scenes.at(-1)
}
function encounterDirection(shot){
 const v=encounterAt((shot.at+shot.end)/2)
 return {id:shot.item,space:v.place,location:v.place,venue:encounterArt.has(v.place)?v.place:'',
  view:v.kind,duo:true,night:false,streak:1,action:shot.action,insert:v.kind==='viewfinder'?'photo':''}
}
function encounterSet(v,drift=0,push=0){
 const img=backgrounds.get(v.place.replaceAll(' ','-')+'-day')
 if(img){
  const z=1.026+abs(drift)/270+push
  const pivot=v.kind==='follow'||v.kind==='threshold'?623:378
  c.drawImage(img,270-270*z+drift,pivot-pivot*z,540*z,960*z)
  rect(0,0,540,960,v.kind==='camera'?'#22395f35':'#fff1cf20')
 }else if(v.place==='study'||v.place==='workshop'||v.place==='classroom'){
  study(v.place==='study')
 }else{
  bg(grad('#ffd9a2','#fff2cf'))
  for(let i=-1;i<7;i++){
   const x=98*i+drift
   rect(x,139,98,440,i%2?'#6bb4ba':'#85c1bd',ink,3,5)
   for(let j=0;j<4;j++)line([x+24,168+10*j,x+74,168+10*j],3,teal)
   rect(x+11,333,12,51,cream,ink,2,3)
  }
  boards(574,'#d9a277')
 }
}
function switchView(at,forward){
 if(at<=0||at>=plan.seconds||abs(t-at)>.19)return
 const x=mix(-480,1020,go(t,at-.19,at+.19))
 layer(forward?x:540-x,435,forward?.135:-.135,1,()=>{
  rect(-377,-620,754,1240,cream,ink,6)
  for(let j=-15;j<=15;j++)line([-374,j*37,374,j*37],1.6,'#76a6b99c')
  for(let j=-9;j<=9;j++)line([j*37,-615,j*37,615],1.6,'#76a6b99c')
  line([-343,-610,-343,610],4,orange)
 })
}
function stageWalk(x,floorY,z,guest,phase,walk,look,face,opts={}){
 const stride=39*cos(phase)*walk
 return memoirActor({x,y:floorY-226*z,z,guest,phase,walking:walk,look,face,
  facing:1,capRight:true,left:[-21+stride,91+walk*9],right:[28-stride,94+walk*5],
  bob:abs(sin(phase))*5*walk,lean:4*walk,...opts})
}
function followPair(v){
 const dt=t-v.at,d=v.end-v.at,p=go(dt,0,d)
 const tracker=v.actor==='guest',pause=smooth(go(p,.51,.63))-smooth(go(p,.79,.91))
 const behind=smooth(go(p,.58,.71))-smooth(go(p,.84,.96))
 const glide=p-.23*smooth(go(p,.51,.83))
 const pan=110-260*glide
 // Keep camera scale constant across a tracking pan.
 encounterSet(v,pan,.56-abs(pan)/270)
 const y=661,z=1.38
 const walkPhase=dt*7.6-pause*1.6
 const tail=mix(-89,120,ease(go(p,0,.51)))+56*behind
 const front=mix(199,377,ease(go(p,0,.55)))+27*smooth(go(p,.8,1))
 shadow(front,y+2,73,9);shadow(tail,y+3,60,8)
 stageWalk(tail,y,1.26,tracker,dt*7.6+1.2-behind*1.35,1-behind,.78,'smile',
  {lean:6-6*behind,angle:-.13*behind,cue:v.notice-.43})
 stageWalk(front,y,z,!tracker,walkPhase,1-pause,.78-1.65*pause,pause>.39?'worried':'neutral',
  {angle:-.16*pause,lean:5-10*pause,cue:v.notice,sweat:pause>.85})
 if(pause>.01)fade(pause,()=>burst(front-94,239,3,10,21,3.28,lemon,1.3,5))
}
function elapsedClock(v){
 if(v.delay==null)return
 const a=v.delay-.36,b=min(v.end,(v.opening??v.delay+1.65)+.24)
 const time=go(t,a,b),alpha=min(back(go(time,0,.23)),smooth(go(time,1,.85)))
 if(alpha<=0)return
 const ratio=smooth(go(time,.13,.81))
 const rotation=v.minutes/60*TAU*ratio
 fade(alpha*.41,()=>bg('#12233d'))
 layer(226,133,-.045,alpha,()=>{
  rect(-150,-55,300,110,cream,ink,5,42)
  rect(-34,-38,170,76,lemon,ink,3,30)
  circ(-91,0,60,orange,ink,5);circ(-91,0,51,white,ink,3)
  burst(-91,0,12,40,6,0,ink,TAU,2.4)
  line([-91,0,-91+27*sin(rotation/12+2),-27*cos(rotation/12+2)],7)
  line([-91,0,-91+38*sin(rotation),-38*cos(rotation)],5,teal)
  circ(-91,0,5,rust,ink,2)
  const zh=plan.language==='zh'
  str(v.minutes+(zh?' 分钟':' min'),49,14,36,ink,zh?'Mandarin':'Pop','center',0,ink,141)
 })
}
function doorway(v,open){
 const width=212*(1-.955*open),left=494-width
 // Only the public side of the doorway is visible.
 layer(494,202,0,1,()=>{
  c.scale(width/212,1)
  path([-212,15*open,0,0,0,456,-212,456-14*open],'#148387',ink,5)
  rect(-190,45,169,319,'#5ab5ad',ink,3,9)
  rect(-173,62,135,197,'#d8f0dc',ink,3,6)
  clip(-170,65,129,191,()=>{
   for(const i of [-2,-1,0,1])path([-200,200+115*i,-20,30+115*i,-20,66+115*i,-200,236+115*i],white,null)
  })
  rect(-200,246,25,55,cream,ink,3,6)
  circ(-187,269,9,lemon,ink,3);line([-187,269,-145,269],7,ink)
  rect(-185,384,160,38,'#84a7a1',ink,3)
  for(let i=0;i<3;i++)line([-172,393+10*i,-39,393+10*i],2,teal)
 })
 return [left+25*width/212,471]
}
function foyerPair(v){
 const dt=t-v.at,waiting=v.actor==='guest',openAt=v.opening??noCue
 const reveal=smooth(go(t,openAt-.05,openAt+.63)),leave=v.end
 const turns=plan.encounter.turns.filter(w=>w.a>=v.at&&w.a<leave)
 const lineAt=turns.find(w=>w.a<=t&&w.b>t)
 const saying=guest=>lineAt?.role===(guest?'guest':'lead')
 const intent=turns.find(w=>t>=w.a-.28&&t<w.b+.36)
 const react=go(t,openAt+.49,openAt+1.33)
 const close=intent?min(smooth(go(t,intent.a-.28,intent.a+.12)),smooth(go(t,intent.b+.36,intent.b-.03))):0
 const leftSays=intent?.role===(waiting?'guest':'lead')
 const zoom=1+close*.72
 encounterSet(v,0,.105)
 layer(270,375,0,zoom,()=>{
  c.translate(-270+close*(leftSays?177:-113),-375+close*46)
  rect(254,170,271,504,'#b69465',ink,5,12)
  rect(266,186,242,475,'#fff1c9',ink,4,4)
  rect(280,201,216,459,grad('#434264','#e5b894',271,675),ink,4)
  const entrance=min(1.78,max(.4,(v.delay??v.end)-v.at-.82))
  const entering=v.opening!==null&&openAt>v.at+1.25
  const walk=entering?smooth(go(dt,0,entrance)):1
  const shut=entering?smooth(go(dt,entrance-.13,entrance+.51)):1
  const amount=1-shut+reveal
  if(entering&&shut<1){
   const z=mix(1.29,1.08,walk)
   stageWalk(mix(127,392,walk),655,z,!waiting,dt*8.9,1-walk*.57,.61,'neutral',{cue:v.at})
  }
  const knob=doorway(v,amount)
  if(v.sign==='restroom'&&(v.delay===null||t<v.delay-.36||t>(v.opening??v.delay+1.65)+.24)){
   const zh=plan.language==='zh'
   rect(295,111,181,63,ink,cream,4,15)
   str(zh?'洗手间':'RESTROOM',385,154,zh?34:22,white,zh?'Mandarin':'Pop')
  }
  const arrive=entering?ease(go(dt,.27,entrance+.57)):1
  const x=mix(-110,124,arrive),gaze=sin(PI*go(t,openAt-.11,openAt+.85))**2
  const lift=saying(waiting)?sin(PI*go(t,lineAt.a,lineAt.b)):0
  stageWalk(x,658,1.31,waiting,dt*8.4,1-smooth(go(arrive,.8,1)),.83,
   saying(waiting)?'smile':arrive===1?'neutral':'smile',
   {cue:intent?.a??v.at,angle:.09*gaze-.12*lift,lean:lift*5,talk:saying(waiting),
    ...arrive===1?{right:[47+32*lift,96-108*lift],left:[-27,88]}:{}})
  if(reveal>.07){
   const z=1.19+.22*reveal,x=414-35*reveal
   const palm=[mix(knob[0],x+42,react),mix(knob[1],500,react)]
   const j=memoirActor({x,y:658-226*z,z,guest:!waiting,look:-.95,face:saying(!waiting)?'worried':'stunned',
    cue:openAt+.16,lean:-6*reveal,angle:.11-.19*react,talk:saying(!waiting),sweat:reveal>.93,
    facing:1,left:[-38-(saying(!waiting)?31:0),saying(!waiting)?21:99],
    right:[(palm[0]-x)/z+6,(palm[1]-658)/z+226]})
   if(!saying(!waiting)&&t<openAt+1.2)burst(j[0][0]-78,j[0][1]-79,3,12,19,3.4,lemon,1.3,5)
  }
 })
 elapsedClock(v)
}
// Draw a continuous pencil trail, then use its end point as the wrist target.
function pencilTrail(p){
 const pts=[[185,600],[199,571],[226,584],[266,579],[292,565],[310,599],[302,623],[254,632],[203,625],[185,600],
  [206,603],[223,602],[231,608],[252,602],[266,612],[278,601],[305,600]]
 const step=cap(p)*(pts.length-1),whole=floor(step)
 const a=pts[whole],b=pts[min(whole+1,pts.length-1)]
 const pt=tweenPoint(a,b,step-whole)
 return {pt,inkPath:[...pts.slice(0,whole+1).flat(),...pt]}
}
function sketchDesk(v){
 const record=v.kind==='viewfinder',present=v.kind==='narrate'
 const m=plan.encounter,dt=t-v.at
 const beat=m.click?.[0]??v.look??noCue
 const raise=record?1:smooth(go(t,beat-.04,beat+.35))
 const recoil=record?0:sin(PI*go(t,beat,beat+.55))**2
 const draw=v.art&&!present
 const progress=record?1:go(dt,.16,max(.58,min(beat,v.end)-v.at-.16))
 const {pt,inkPath}=pencilTrail(progress)
 const lift=raise*(26+9*recoil)
 const wave=present?sin(PI*go(dt,.25,2.1)):0
 const z=present?2.39:2.24
 const x=present?265:253,y=(present?389:402)+14*(1-raise)
 const hand=draw?[pt[0]+42,pt[1]-55-lift]:[389,512-167*wave]
 const concerned=present&&t>v.end-.81&&v.end<plan.seconds
 const motionCue=present?concerned?v.end-.73:v.at:record?v.at-.2:beat
 const j=memoirActor({x,y,z,guest:v.actor==='guest',facing:1,front:true,
  face:present?concerned?'worried':'smile':raise>.41?'stunned':'focused',
  cue:motionCue,talk:present,look:present?.1:raise>.35?.63:.1*sin(4*t),down:present?0:.8-.97*raise,
  angle:present?.075*sin(t*3.2):-.16+.32*raise-.14*recoil,
  lean:present?3*sin(t*2):-5*raise,bob:-10*recoil,sweat:raise>.85&&!present,
  left:[-64,70],right:[(hand[0]-x)/z,(hand[1]-y)/z]})
 rect(-60,517,660,534,grad('#f4bd82','#98503c',521,877),ink,5)
 for(let i=0;i<8;i++)line([-2,577+i*75,550,577+i*75],2.7,'#a85f42')
 for(let i=0;i<80;i++)line([i*223%530,541+i*43%416,i*223%530+11+i%33,541+i*43%416],1.8,'#99584c30')
 if(v.art){
  path([139,545,383,545,444,665,78,665],teal,ink,4)
  path([142,534,378,534,432,653,90,653],white,ink,3)
  for(let i=0;i<11;i++)line([158+21*i,528,155+21*i,544],4,ink)
  if(present){
   for(const side of [-1,1]){
    const guest=side===1
    layer(260+side*56,597,side*.13,.66,()=>{
     line([0,10,0,70],6);line([-36,63,0,44,side*-71,28],5)
     head(0,0,0,'smile',{portrait:true,guest})
    })
   }
   spark(260,575,10)
  }else{
   line(inkPath,3.1,ink)
   if(progress>.9){circ(228,597,4,ink);circ(266,594,4,ink)}
  }
 }
 // The front of the table masks the forearms. Bring only the visible
 // reach and its pencil back over the page, at the real grip.
 for(const [a,b] of [[3,4],[5,6]]){
  clip(0,512,540,160,()=>{line([...j[2],...j[a],...j[b]],7.5*z);circ(...j[b],6*z,ink)})
 }
 if(draw){
  const tx=pt[0],ty=pt[1]-lift
  const angle=atan2(j[6][1]-ty,j[6][0]-tx)
  const dist=Math.hypot(j[6][0]-tx,j[6][1]-ty)
  layer(tx,ty,angle,1,()=>{
   path([0,0,19,-7,dist+55,-7,dist+55,7,19,7],lemon,ink,3)
   path([0,0,18,-7,18,7],tan,ink,2)
   line([0,0,6,0],3,ink);rect(dist+40,-7,16,14,pink,ink,2,3)
  })
  circ(...j[6],14,ink)
  const held=offsetAt(tx,ty,dist,0,angle)
  const actual=roleJoints.get(v.actor)[6],target=projected(...held),stats=currentStats()
  stats.handFrames++;stats.maxGripError=max(stats.maxGripError,Math.hypot(actual[0]-target[0],actual[1]-target[1]))
 }
 if(!record){
  layer(467,593,0,1,()=>{
   for(let i=-2;i<=2;i++)layer(i*8,0,.17*i,1,()=>rect(-5,-122+i%2*17,10,107,[lemon,teal,white,orange,blue][i+2],ink,3,3))
   rect(-39,-58,78,82,teal,ink,4,12);rect(-43,-62,86,18,mint,ink,4,7)
   spark(0,-16,14,lemon)
  })
 }
 if(!present&&!record&&raise>0)fade(1-go(t,beat+.5,beat+1.28),()=>burst(j[0][0]+123,j[0][1]-72,3,15,33,-1.22,lemon,1.45,6))
 if(record&&!v.print){
  const lock=smooth(go(dt,0,.55)),r=44*lock
  for(let i of [-1,1])for(let j of [-1,1]){
   const xx=264+i*(220-r),yy=304+j*(218-r)
   const l=[xx-i*43,yy,xx,yy,xx,yy-j*43]
   line(l,9,ink);line(l,4,lock>.94?lemon:white)
  }
  rect(348,38,139,47,'#112139dc',null,0,20)
  circ(374,61,8,sin(dt*8)>.2?orange:white)
  str('1.0×',427,70,25,white)
 }
}
function lensReveal(v){
 const elapsed=t-v.at
 const progress=back(go(elapsed,0,min(.86,(v.end-v.at)*.51)))
 const focus=smooth(go(elapsed,.95,min(2.02,max(1.12,v.end-v.at-.2))))
 const x=269,y=378,z=2
 const gripOffset=61,targetY=541-132*progress+gripOffset
 const j=memoirActor({x,y,z,guest:v.actor==='guest',face:'focused',look:0,down:.61-.53*progress,grip:true,
  angle:.07-.07*progress,cue:v.at-.16,facing:1,front:true,
  left:[-33,(targetY-y)/z],right:[33,(targetY-y)/z]})
 const px=(j[4][0]+j[6][0])/2,py=(j[4][1]+j[6][1])/2-gripOffset
 layer(px,py,0,1,()=>{
  rect(-64,-127,128,236,ink,ink,6,22)
  rect(-60,-126,120,226,grad('#84a6d0','#344266',-127,93),ink,3,20)
  path([-59,22,59,-49,59,-21,-59,53],'#ffffff28',null)
  rect(-52,-116,82,82,'#334257',ink,3,17)
  for(const [ix,iy] of [[-29,-92],[7,-76],[-29,-55]]){
   circ(ix,iy,16,'#86a1b0',ink,3);circ(ix,iy,12,'#10172e');circ(ix,iy,7,'#205576')
   circ(ix-3,iy-3,3,white)
  }
  circ(39,-93,8,lemon,ink,2)
  if(focus>.14)spark(-27,-91,20*sin(PI*focus),white,t)
  for(const i of [-1,1]){
   circ(64*i,gripOffset,16,ink)
   for(let k=0;k<3;k++)rect(i*55-13,gripOffset-17+12*k,26,10,ink,ink,2,5)
  }
 })
 const stats=currentStats()
 const joints=roleJoints.get(v.actor)
 for(const [idx,side] of [[4,-1],[6,1]]){
  const hand=joints[idx],target=projected(px+side*66,py+gripOffset)
  stats.maxGripError=max(stats.maxGripError,Math.hypot(target[0]-hand[0],target[1]-hand[1]))
  stats.handFrames++
 }
 stats.cameraOwner=v.actor
}
// Sample the actual subject at exposure time. The photograph stays still
// when the playhead seeks backwards or the cover is generated before frame 0.
function printPhoto(v,at){
 const elapsed=t-at,settle=back(go(elapsed,0,.64))
 bg(grad('#453952','#141826'))
 for(let i=0;i<2;i++)layer(270,365,.13-i*.36,.73,()=>{
  rect(-279,-326,558,680,i?cream:mint,ink,5,7)
  rect(-256,-305,512,541,i?teal:tan)
 })
 layer(270,367,-.072*settle,1-.25*settle,()=>{
  rect(-287,-344,574,708,white,ink,5,8)
  clip(-265,-320,530,588,()=>{
   c.translate(-270,-403)
   const now=t
   try{
    t=at
    encounterSet(v,0,.06)
    sketchDesk({...v,print:true})
   }finally{t=now}
  })
  line([-262,276,263,276],1.4,'#b0a282')
  for(let i=-1;i<=1;i++)circ(i*21,320,5,ink)
 })
}
function illustrateEncounter(){
 const v=encounterAt(t),dt=t-v.at
 const stats=currentStats()
 stats[v.kind+'Frames']=(stats[v.kind+'Frames']||0)+1
 if(v.kind==='threshold'){
  foyerPair(v)
  stats.waiter=v.actor
  if(v.delay!==null&&t>=v.delay&&t<(v.opening??v.end))stats.waitMinutes=v.minutes
 }else if(v.kind==='follow'){
  followPair(v)
  stats.follower=v.actor
 }else if(v.kind==='viewfinder'&&t>=v.end-min(1.6,(v.end-v.at)*.5)){
  printPhoto(v,v.end-min(1.6,(v.end-v.at)*.5))
 }else{
  encounterSet(v,0,.03+.06*go(t,v.at,v.end))
  if(v.kind==='camera'){
   const push=smooth(go(dt,.81,max(1.3,v.end-v.at-.08)))
   layer(270,334,0,1+.89*push,()=>{c.translate(-270,-334);lensReveal(v)})
  }else sketchDesk(v)
 }
 if(v.kind==='viewfinder')stats.subject=v.actor
 for(const scene of plan.encounter.scenes){
  if(scene.kind==='follow'||scene.kind==='activity'||scene.kind==='narrate')switchView(scene.at,scene.kind==='follow')
 }
 const click=plan.encounter.click?.[0]
 const flash=v.kind==='viewfinder'?v.end-min(1.6,(v.end-v.at)*.5):click
 if(flash!=null&&t>=flash&&t<flash+.29)fade((1-go(t,flash,flash+.29))**2,()=>bg(white))
 rect(0,650,540,310,grad('#24223800','#242238a3',657,854))
}
