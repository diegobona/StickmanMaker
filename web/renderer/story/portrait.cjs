// Shared still-camera blocking. All angles are in subject coordinates;
// the print samples the same pose function as the finder at exposure.
function portraitDirection(shot){
 const d=plan.pov,view=shot.camera
 const wall=['model','detail','finder','print','inspect','shoulder'].includes(view)
 const room=wall?'portrait backdrop':d.place
 return {space:d.place,location:room,venue:room,view,duo:true,night:false,action:shot.action,
   id:shot.item,streak:1,insert:shot.item==='photo'?shot.item:'',mainGuest:shot.performer==='guest'}
}
function portraitPlate(key,pan=0,zoom=1){
 const plate=backgrounds.get(key)
 bg(grad('#4a97d4','#d0f6f4',40,715))
 if(plate)c.drawImage(plate,270-270*zoom+pan,385-385*zoom,540*zoom,960*zoom)
 else{
  haloAt(252,320,410,'255,252,218',.57)
  for(let i=0;i<18;i++)circ(200+225*sin(i*14),127+i*37,19+i,'#fffada1a')
 }
}
function poseLamp(x,y,side,z){
 layer(x,y,side*.23,z,()=>{
  path([-58,-80,25,-91,58,-45,62,41,31,84,-53,87,-86,48,-89,-42],'#394764',ink,6)
  layer(12*side,0,0,1,()=>{
   path([-51,-78,26,-83,54,-44,56,39,25,81,-44,77,-70,41,-75,-42],'#fffad8',ink,4.4)
   line([-50,2,37,2],2,'#ffebb2')
   haloAt(-5,0,148,'255,235,153',.43)
  })
 })
}
function portraitRoom(d,pan,wide=false){
 portraitPlate(setup().plate,pan,wide?1.14:1.27)
 rect(-50,-80,640,1170,'#ffedc832')
 if(!wide){
  for(const side of [-1,1]){
   const x=270+258*side+pan*2
   line([x,203,x,631],7,'#34495a')
   for(const k of [-1,1])line([x,528,x+42*k,641],6,'#34495a')
   poseLamp(x,220+side*35,-side,.84)
  }
 }
 haloAt(156,284,305,'255,246,205',.3)
 for(let i=0;i<21;i++)circ((i*113+12*t)%630-40,81+i*30+17*sin(t+i),1.4+sin(i+t*3),'#fff9c5cc')
}
function poseCamera(x,y,z,angle,side=false){
 layer(x,y,angle,z,()=>{
  if(side){
   rect(-75,-31,61,68,'#506682',ink,6,5)
   for(const i of [-68,-53,-39])rect(i,-33,6,71,ink)
   rect(-33,-50,73,100,'#394866',ink,6,10)
   rect(-33,-50,73,23,'#e7eeef',ink,4,6)
   circ(8,-1,15,orange,ink,4);return
  }
  rect(-79,-59,31,14,orange,ink,4,6)
  rect(48,-61,24,18,'#6e8195',ink,4,4)
  path([-43,-39,-29,-69,30,-69,43,-42],'#d9e3da',ink,4)
  rect(-22,-65,44,18,'#fff9d5',ink,3,4)
  rect(-94,-47,188,105,'#25354a',ink,5.5,14)
  rect(-93,-43,186,24,'#cfddde',ink,3,7)
  rect(-94,-26,29,80,'#405670',ink,4,8)
  for(let i=0;i<5;i++)line([-87,2+i*9,-73,2+i*9],2,'#8493a5')
  rect(57,-12,25,25,'#15213a','#68808b',2,4)
  circ(69,0,5,orange)
  for(const [r,color] of [[55,'#122034'],[48,'#73899b'],[42,ink],[36,'#48b9bf'],[32,'#203659'],[26,'#172035']])circ(0,7,r,color)
  for(let i=0;i<8;i++)layer(0,7,i*PI/4,1,()=>line([0,-27,17,-9],1.7,'#5f7797'))
  circ(0,7,17,'#101629')
  circ(-12,-7,10,'#ddf8ffe5');circ(14,21,5,'#5daafb')
  line([-28,22,'q',-23,38,-3,39],2,'#aff7ec')
 })
}
function portraitArms(j,z,hands){
 for(let n=0;n<2;n++){
  const pos=hands[n],neck=j[2],side=n?1:-1
  const distance=Math.hypot(pos[0]-neck[0],pos[1]-neck[1])
  limb(j,2,3+2*n,4+2*n,...pos,side*(1-2*smooth(go(pos[1]-neck[1],18*z,48*z))),max(49*z,distance*.5+.22))
 }
}
function portraitBody(role,neck,z,lean=0){
 const hip=[neck[0]-lean*z,neck[1]+82*z],j=leadPose(...hip,z)
 j[1]=hip;j[2]=neck;j[0]=[neck[0],neck[1]-44*z]
 for(const side of [-1,1]){
  const i=side<0?7:9
  j[i]=[hip[0]+side*23*z,hip[1]+67*z]
  j[i+1]=[hip[0]+side*32*z,hip[1]+129*z]
 }
 return j
}
function portraitWide(d){
 const step=go(t,q.at,q.end),z=1.16
 displayLens(1+.054*step,270+8*(step-1),407,()=>{
  portraitRoom(d,-8*step,true)
  rect(-13,209,236,442,'#476997',ink,4,4)
  const roll=backgrounds.get('portrait-backdrop-day')
  if(roll)c.drawImage(roll,-8,209,226,431)
  else rect(-8,209,226,431,grad('#519ed3','#a9e8ea',216,614))
  path([-8,631,218,631,267,732,-36,732],'#84cfdf',ink,3)
  rect(-15,193,247,24,'#7ab4d7',ink,4,9)
  line([224,210,234,640,257,671],6)
  line([234,615,205,676],6)
  line([315,280,315,600,349,665],6)
  line([315,592,277,665],6)
  poseLamp(315,272,-1,.62)
  const nx=109,wave=sin(step*PI)
  for(const side of [-1,1]){
   const photographer=side>0,role=photographer?d.presenter:d.viewer
   const x=photographer?421:nx,neck=[x,442+2*sin(t*5+side)]
   const j=portraitBody(role,neck,z)
   shadow(x,neck[1]+211*z,75,11)
   if(!photographer){
    j[0][1]+=3*wave
    j[0][0]+=5*wave
   }
   const hands=photographer?[[x-76,486],[x-26,508]]:[[x-52,531+6*wave],[x+57,528-10*wave]]
   portraitArms(j,z,hands)
   putActor(j,z,photographer?'smile':'neutral',{guest:role==='guest',look:-side*.92,angle:.045*side,
    reverseCap:side<0,boss:d.tie&&!photographer,behind:true,talk:false,cue:-1})
   if(photographer){
    poseCamera(x-49,488,.66,.08,true)
    fixtureGrip(role,4,hands[0]);fixtureGrip(role,6,hands[1])
   }
   hands.forEach((v,i)=>{povPalm(v,role,photographer?-1.1:(i?2.9:-2.83),.68)})
  }
  // Foreground light-stand and cable give a near plane for the dolly.
  const pole=16-27*step
  line([pole,68,pole,849],12)
  rect(pole-16,376,31,60,'#334364',ink,5,6)
  poseLamp(pole-28,230,1,1.26)
  line([pole,748,'q',100,894,264,834,'q',440,790,590,915],6,'#27374a')
 })
}
function poseAt(d,when){
 let angle=0,chin=0,smile=0,stress=0
 for(const e of d.events){
  if(e.response>when)break
  const r=go(when,e.response,e.response+e.span)
  const settle=smooth(r)+.095*sin(PI*r)**2*sin(PI*r*3.1)
  angle=mix(angle,e.angle,settle);chin=mix(chin,e.chin,smooth(r))
  if(e.kind==='smile')smile=smooth(r)
  stress=sin(PI*r)
 }
 return {angle:angle*PI/180,chin,smile,stress}
}
function portraitGuide(d,turn,raise){
 const event=d.events[q.round],age=t-q.at
 const lens=poseAt(d,t).angle
 const handWave=d.wave===null?0:sin(PI*go(t,d.wave-.8,d.wave+.96))
 const cue=event?.cue??d.lift
 const coaching=!raise&&event?smooth(go(t,cue-.45,cue+.16)):0
 const demo=(event?.kind==='tilt'?Math.sign(event.angle):0)*coaching
 const lift=raise?rampAt(d.lift,min(.92,max(.19,q.end-d.lift))):0
 const zoom=1.105+.066*u+.12*lift+.052*coaching
 const roll=-lens*.23
 // Roll the observer's eye line with their last pose. Gravity and the
 // photographer's demo remain independent. Keep the subtitle plane level.
 layer(270,399,roll,zoom,()=>{
  c.translate(-270,-399)
  layer(270,400,0,1+abs(roll)*.92,()=>{c.translate(-270,-400);portraitRoom(d,-7*sin(age))})
  const role=d.presenter,guest=role==='guest'
  const z=2.12,lean=-24*demo,signal=handWave+coaching
  const neck=[281+lean,399+4*sin(t*3)-9*coaching+7*lift]
  const j=portraitBody(role,neck,z)
  j[0][0]-=22*demo
  const dir=demo<0?1:0
  const cx=mix(dir?211:329,281,lift)+4*sin(t*2),cy=mix(496,311,lift)+4*sin(t*4)
  const cz=1.08+.42*lift,tilt=.09*(1-lift)*sin(t*2.1)
  const handles=[-1,1].map(k=>offsetAt(cx,cy,k*78*cz,19*cz,tilt))
  const free=dir?1:-1
  const gesture=[272+free*(165+13*coaching+14*sin(t*13)*handWave),365-5*coaching-46*handWave+8*sin(7*t)*signal]
  const hands=handles.map((h,i)=>i!==dir?h:tweenPoint(h,gesture,cap(signal),31))
  const nod=.05*sin(4*t)+.065*sin(PI*go(t,cue-.11,cue+.4))
  portraitArms(j,z,hands)
  shadow(neck[0],neck[1]+211*z,121,14)
  putActor(j,z,'smile',{guest,talk:turn?.role===role,syllables:plan.speechWords,cue:handWave>0?d.wave-.86:cue-.35,look:.01,
   angle:nod-.37*demo,down:-.06,behind:true})
  // Draw the shoulder strap and two grips on the near side of the torso.
  for(const k of [-1,1])line([neck[0]+k*23,neck[1]+9,'q',neck[0]+k*77,neck[1]+108,cx+69*k,cy+18],7,'#344060')
  poseCamera(cx,cy,cz,tilt)
  sampleObject(cx,cy,cy+65*cz)
  for(const [i,pt] of hands.entries()){
   const moved=i===dir&&signal>.02
   if(!moved&&(!signal||i!==dir))fixtureGrip(role,4+i*2,handles[i])
   povPalm(pt,role,moved?free*.15+.58*handWave*sin(t*12):i?-1.08:1.08,1.61,
     moved&&coaching>.4?'point':lift>.6&&!i?'point':'grip')
  }
  if(coaching>.15){
   fade(coaching,()=>{
    const x=gesture[0],y=gesture[1]-85
    burst(x,y,3,6,19,-2.5,lemon,1.85,5)
   })
  }
  if(lift>.89)fade(rampAt(d.lift+.72,.3),()=>spark(cx-23,cy-18,10+5*sin(t*6),white,t))
 })
 // The subject's own hand briefly straightens the collar at the bottom edge.
 if(!raise&&handWave>0){
  const p=[63+87*handWave,1006-365*handWave]
  line([-52,1010,...p],39);povPalm(p,d.viewer,.81,2.62)
 }
}
function portraitModel(d,turn,finder=false){
 const st=poseAt(d,t),role=d.viewer,guest=role==='guest'
 const angle=st.angle,amount=abs(sin(angle)),side=Math.sign(angle)||1
 const brace=amount**3
 const z=2.2
 const bob=sin(t*3.5)*2+5*st.stress
 const neck=[270-42*sin(angle),397-24*brace+bob-8*st.chin]
 const j=portraitBody(role,neck,z,side*15*brace)
 const x=neck[0]+114*sin(angle),y=neck[1]-109*cos(angle)-20*brace-10*st.chin
 j[0]=[x,y+7*z]
 const strain=amount>.77
 const reply=d.turns.find(v=>v.role===role&&t>=v.a-.12&&t<v.b+.28)
 const shrug=reply?sin(PI*go(t,reply.a-.12,reply.b+.28)):0
 const hands=[-1,1].map(k=>[j[1][0]+k*(88+23*brace+sin(t*4)*3+64*shrug),neck[1]+185-47*brace+22*st.stress-87*shrug])
 portraitArms(j,z,hands)
 const anxious=turn?.role===role
 const face=st.smile>.39?'smile':strain?'stunned':anxious||amount>.48?'worried':'neutral'
 const e=d.events.filter(e=>e.response<=t).at(-1)
 shadow(j[1][0],j[1][1]+129*z,119,14)
 putActor(j,z,face,{guest,angle,look:setup().view==='shoulder'?.5:0,down:-.49*st.chin,boss:d.tie,
   cue:(e?.response??0)-.08,behind:true,sweat:strain,talk:anxious,holdEyes:abs(t-d.shutter)<.34,syllables:plan.speechWords})
 for(const [i,pt] of hands.entries())povPalm(pt,role,(i?1:-1)*(2.91-1.82*shrug),1.4)
 if(!finder&&st.stress>0){
  const s=side>0?-1:1
  fade(st.stress,()=>burst(x+s*131,y+43,3,7,24,s<0?2.54:-.54,lemon,1.55,6))
 }
 return [x,y]
}
function portraitExposure(d,turn){
 portraitPlate(setup().plate)
 return portraitModel(d,turn,true)
}
function portraitFind(d,turn){
 const [x,y]=portraitExposure(d,turn)
 const hit=d.shutter,lock=go(t,hit-.81,hit-.39)
 const pad=31
 for(const k of [-1,1])for(const j of [-1,1]){
  const hx=270+k*(270-pad),hy=378+277*j
  const stroke=[hx-43*k,hy,hx,hy,hx,hy-43*j]
  line(stroke,8,'#111f3ea8');line(stroke,4,white)
  const r=105+22*(1-lock)
  line([x+k*(r-17),y+j*r,x+k*r,y+j*r,x+k*r,y+j*(r-17)],4,lock>.85?'#6affac':cream)
 }
 layer(268,83,0,1,()=>{
  rect(-52,-21,104,33,'#101d32ad',null,0,7)
  str('AF-S',10,2,16,white,'Text')
  circ(-29,-5,5,lock>.85?'#6affac':lemon)
 })
 if(t>=hit)fade(1-smooth(go(t,hit,hit+.34)),()=>bg('#fffef8'))
}
function poseProof(d,inspect){
 // Keep the photographed person frozen, including blink, clothing and sweat.
 // Only the observer's hands, the sheet angle and the camera move afterwards.
 povWood(-30,1090,true)
 const r=d.rotation===null?0:go(t,d.rotation-.14,d.rotation+.82)
 const show=back(go(t,q.at,q.at+.55)),rest=sin(PI*r)
 const tilt=d.degrees*PI/180*(smooth(r)+.035*sin(PI*r)*sin(PI*3*r))-.052*(1-r)
 const age=t-d.show
 const z=(inspect?1.08+.052*ease(u):.93-.146*rest+.024*show)
 const x=270+2.6*sin(age*3),y=386+(inspect?0:65*(1-show))-26*rest+4*sin(4*age)
 // Slide the thumbs along the turning paper. Intersect two hand rays with
 // its inset bounds in paper coordinates, then project back into the shot.
 const hands=[-1,1].map(k=>{
  const slope=.55+.14*k*sin(PI*r)*Math.sign(d.degrees)
  const [dx,dy]=offsetAt(0,0,k,slope,-tilt)
  const radius=1/max(abs(dx)/170,abs(dy)/191)
  return [k*radius,slope*radius]
 })
 layer(26,121,-.21,1,()=>{
  rect(-107,-95,203,263,cream,ink,3,6)
  rect(-93,-79,175,202,grad('#8cc4df','#90e2da',-79,122))
  line([-74,139,33,139],4,'#e8b86c')
 })
 pencilAt(500,151,.98,3.53)
 povNotebook(401,925,-.12,1.23)
 layer(x+7,y+14,tilt,z,()=>rect(-186,-207,372,425,'#622a254a',null,0,9))
 layer(x,y,tilt,z,()=>{
  rect(-186,-207,372,424,white,ink,5,6)
  clip(-170,-191,340,347,()=>{
   c.scale(.638,.638)
   c.translate(-270,-393)
   const now=t
   try{t=d.shutter;portraitExposure(d,null)}finally{t=now}
  })
  rect(-170,-191,340,347,null,'#2c547c',2,2)
  line([-152,186,-40,186],3,'#9bafa8')
  for(let i=0;i<3;i++)circ(107+19*i,185,6,[mint,lemon,orange][i])
 })
 sampleObject(x,y,y+z*(abs(sin(tilt))*186+abs(cos(tilt))*217))
 for(const [i,h] of hands.entries()){
  const k=i?1:-1
  const pt=[x+h[0]*z,y+h[1]*z]
  line([270+k*353,896,270+k*230,666,...pt],32)
  povPalm(pt,d.viewer,k*.56,2.14)
 }
 if(inspect){
  const dir=Math.sign(-d.degrees)||1
  const pose=poseAt(d,d.shutter)
  const point=offsetAt(x,y,-42*sin(pose.angle)*.638*z,(130-24*abs(sin(pose.angle))**3)*.638*z,tilt)
  fade(rampAt(q.at,.23),()=>{
   const pulse=sin(9*(t-q.at))
   burst(point[0]+17*dir,point[1],3,11,19+4*pulse,(dir<0?PI:0)-.92,lemon,1.84,5)
   spark(point[0]+13,point[1]-42,10+pulse*2,white,t)
  })
 }
}
function illustratePortrait(){
 const d=plan.pov,view=setup().view,stats=currentStats()
 stats.cameraFrames=(stats.cameraFrames||0)+1
 const turn=d.turns.find(v=>t>=v.a&&t<v.b)
 if(view==='wide')return portraitWide(d)
 if(view==='guide'||view==='raise')return portraitGuide(d,turn,view==='raise')
 if(view==='finder')return portraitFind(d,turn)
 if(view==='print'||view==='inspect')return poseProof(d,view==='inspect')
 if(view==='shoulder'){
  displayLens(.92+.038*u,362,395,()=>{
   portraitPlate(setup().plate,0,1.43)
   portraitModel(d,turn)
  })
  const [cloth,shade]=accent(d.presenter==='guest')
  const hat=costume(d.presenter==='guest').hat
  layer(570-18*u,403+7*sin(t*4),-.23,1,()=>{
   line([0,58,-23,228,-42,591],43)
   const subject=costume(d.presenter==='guest')
   if(customLook(subject)){
    layer(0,0,0,3.7,()=>{
     figure.torso(subject,[[0,0],[-11,137],[-4,50]],{},t)
     figure.drawHead(subject,0,0,0,'neutral',portraitFace,{rear:true},t)
    })
   }else circ(0,0,176,white,ink,14)
   if(!customLook(subject)&&hat!=='plain'){
    path([-179,-48,'q',-169,-265,65,-194,150,-132,185,-46],cloth,ink,12)
    rect(-190,-95,372,56,shade,ink,12,16)
    if(hat==='beanie')circ(-48,-204,49,cloth,ink,10)
    else path([-180,-89,-277,-54,-181,-43],cloth,ink,11)
   }
   line([-28,266,-155,161],34)
   poseCamera(-200,183,1.33,-.11,true)
   povPalm([-159,171],d.presenter,-.52,2.1)
  })
  return
 }
 const st=poseAt(d,t),near=view==='detail'
 const zoom=near?1.36+.09*ease(u):1.06+.045*u+.025*st.stress
 displayLens(zoom,270+(near?43:14)*sin(st.angle),near?362:381,()=>{
  portraitPlate(setup().plate,1.5*sin(t*4),1.06)
  const [x,y]=portraitModel(d,turn)
  if(near){
   const k=Math.sign(st.angle)
   burst(x-110*k,y-44,3,8,24,k===1?3.1:-.11,lemon,1.04,5)
  }
 })
}
