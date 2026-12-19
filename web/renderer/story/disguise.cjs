// Absolute time keeps the moving prop, its wearer and the live animal separate.
// Even a translated cut in the middle of a gesture can be rendered on its own.
function costumeScene(now){
 return plan.disguise.scenes.findLast(v=>v.at<=now)
}
function disguiseDirection(shot){
 const now=(shot.at+shot.end)/2,v=costumeScene(now)
 const view=now>=v.pop?'impact':now>=v.twin?'reveal':now>=v.look?'turn':now>=v.point?'warning':
  now>=v.remove?'unmask':now>=v.paddle?'swing':v.water?'surface':v.jump?'landing':now>=v.fear?'reaction':now>=v.emerge?'entrance':'pair'
 return {space:v.place,location:v.place,venue:Object.hasOwn(extraLocations,v.place)?v.place:'',
  view,duo:!!plan.disguise.wearer,night:false,action:shot.action,id:shot.item,streak:1,insert:''}
}
// The sky and hills live on the image plate. Water is a separate layer:
 // align the distant shore above the hull and sample a rippled reflection.
function paintedWater(level){
 const horizon=level-91,plane=backgrounds.get(setup().plate)
 rect(-40,horizon,620,1040-horizon,grad('#88e5e7','#087fa7',horizon,740))
 if(plane){
  const w=plane.width,h=plane.height
  const bottom=h*.64
  c.drawImage(plane,0,0,w,bottom,-12,horizon-1000*.64,564,1000*.64)
  fade(.28,()=>{
   for(let k=0;k<127;k++){
    c.globalAlpha=.28*(1-smooth(go(k,55,125)))
    const shift=sin(t*2+k*6.07)*6+sin(t*3.7-k*1.1)*3
    c.drawImage(plane,0,bottom-k*5.4-6,w,6,-13+shift,horizon+3*k,566,3.2)
   }
  })
 }
 line([0,horizon,540,horizon],2.7,'#edfff1')
 for(let i=0;i<48;i++){
  const x=(i*117+9*t)%670-65,y=horizon+(i*63%506),w=13+8*sin(4*t+i)
  line([x-w,y,x+w,y],1.5+i%3,i%3?'#d5fffb96':'#177da855')
 }
}
function wildSet(v,pan){
 const key=v.place.replaceAll(' ','-')+'-day'
 if(backgrounds.has(key)){
  // Overscan for the camera tracking a leap and the landing shake.
  c.drawImage(backgrounds.get(key),-30+pan,-69,605,1076)
 }
 else if(v.place==='crystal cavern'){
  bg(grad('#2b225b','#a590aa'))
  for(const k of [-1,1]){
   line([270+k*213,687,270+k*178,205,270,142],38,'#533140')
   line([270+k*213,687,270+k*178,205,270,142],26,'#a25939')
   haloAt(270+k*140,265,135,'255,205,88')
   line([270+k*140,195,270+k*140,260],4)
   rect(270+k*140-16,246,32,46,lemon,ink,4,8)
  }
  rect(-10,550,570,430,grad('#e6b98a','#95636c',550,900))
 }else if(v.place==='forest clearing'||v.place==='lake shore'){
  bg(grad('#7accea','#ffefb0',0,400))
  for(let i=0;i<13;i++){
   const x=i*53-51,y=235+90*sin(i*1.32)
   rect(x,y,24,450,'#916550')
   circ(x,y,98,i%2?'#5baf75':'#92cd72')
  }
  rect(-8,470,560,490,grad('#ffdf8a','#93c569',460,810))
 }else displaySet(v.place,pan)
 for(let i=0;i<19;i++){
  const x=(i*117+13*t)%568-12,y=61+i*33+25*sin(t+i)
  circ(x,y,1.6+sin(t*2+i),'#fff6c584')
 }
}
function puppetColor(kind){
 return {cyclops:['#9968ec','#603aac','#5ff1cf'],rabbit:['#fff4dd','#eb9e95','#ff9cbb'],
  fox:['#ff9146','#c84d26','#633936'],bear:['#bf7a50','#884934','#f2bf6a']}[kind]
}
function puppetHead(kind,x,y,z,angle,live=false,blink=0){
 const [fur,dark,ear]=puppetColor(kind),one=kind==='cyclops'
 layer(x,y,angle,z,()=>{
  for(const k of [-1,1])layer(k*46,-42,k*(.31+(live?.065*sin(6*t+k):0)),1,()=>{
   if(one){
    const h=k>0?-51:-41
    path([-17,9,'q',-18,-12,8,h,'q',7,-17,19,8],ear,ink,4)
    line([-9,-12,10,-6],4,'#23969e')
    line([-2,-25,7,-21],3,white)
   }else if(kind==='fox')path([-22,8,3,-41,23,6],ear,ink,4)
   else {
    const h=kind==='rabbit'?44:19
    circ(0,-h+12,20,fur,ink,4,h)
    circ(0,-h+11,10,ear,null,0,h*.6)
   }
  })
  path([-71,7,'c',-72,-41,-46,-63,0,-63,'c',48,-63,71,-37,71,9,
   'q',71,59,49,60,-49,60,'q',-71,58,-71,7],grad(fur,dark,-24,73),ink,5)
  line([-54,-27,'q',-46,-46,-19,-49],5,'#ffffff76')
  if(!live){
   line([-63,38,'q',-7,55,63,38],2,dark)
   for(let k=-5;k<=5;k++)line([k*11-2,43-k*k*.32,k*11+1,50-k*k*.32],1.6,'#ffe9c4')
   rect(42,32,14,20,lemon,ink,2,3)
   circ(49,46,2,ink)
  }
  if(one){
   const open=max(.02,1-blink)
   layer(-6,-12,0,1,()=>{
    if(open>.08){
     c.scale(1,open)
     circ(0,0,33,white,ink,4,31)
     circ(-5,0,22,live?'#ffaa28':'#5bf1cf',ink,3)
     circ(-7,1,live?10:13,ink)
     circ(-12,-6,5,white);circ(1,4,2,white)
    }else line([-32,1,'q',-5,9,31,-1],5)
   })
   path([-37,21,'q',27,30,36,15,'q',15,55,-37,21],ink,ink,2)
   for(const k of [-23,15])path([k,24,k+6,38,k+12,23],white,ink,1.8)
   for(const k of [-1,1])for(let i=0;i<3;i++)circ(k*(42+i*6),10+sin(i*3)*8,2.5,'#ffd669')
  }else{
   for(const k of [-1,1])circ(24*k,-6,6,ink,null,0,max(.8,9*(1-blink)))
   circ(0,17,25,cream,null,0,17)
   circ(0,9,8,ink,null,0,6)
   line([-13,20,'q',-5,25,0,16,'q',5,25,13,20],2.5)
  }
 })
}
function liveTwin(d,v,x,base,z){
 const age=t-v.twin
 if(!(age>=0))return
 const rise=back(age/.63),[fur,dark]=puppetColor(d.kind)
 const blink=sin(PI*go(t,(v.blink??v.twin+1.7)-.06,(v.blink??v.twin+1.7)+.29))**2
 layer(x+165*(1-rise),base,.05*cos(age*3),z,()=>{
  const y=-160-21*rise+4*sin(age*5)+7*blink
  const tail=[38,-41,'q',98,-47,78,-91+12*sin(7*t)]
  line(tail,29,ink);line(tail,21,fur)
  for(const k of [-1,1])circ(31*k,-8,24,dark,ink,4,15)
  circ(0,y/2+8,63,grad(fur,dark,y,-10),ink,4,-y*.48)
  circ(-5,-63,38,'#ffda85',ink,3,45)
  for(const k of [-1,1]){
   circ(55*k,-89+8*sin(5*t+k),17,fur,ink,4,31,k*-.27)
  }
  puppetHead(d.kind,0,y,1,-.11+blink*.09,true,blink)
 })
}
function maskPlayer(d,v,turn,x,y,z,tilt,landed){
 const role=d.wearer,guest=role==='guest',turning=rampAt(v.look??noCue,.55)
 const lift=rampAt((v.remove??noCue)-.05,.8),don=v.wear===undefined?0:1-rampAt(v.wear,.68)
 const travel=max(lift,don),up=sin(PI*travel)
 const startled=rampAt((v.twin??noCue)+.26,.21),ash=rampAt((v.pop??noCue)+.04,.2)
 const bob=2*sin(t*4)+4*sin(t*9)*(lift-turning)*(1-startled)
 const neck=[x,y+bob],hip=[x-19*tilt,y+80*z],face=[x,y-52*z+bob]
 const helmet=[x+(72*travel-57*turning*travel)*z,y+(-48+144*travel-139*up)*z+bob]
 const scale=z*(1.07-.28*travel)
 const angle=tilt+.04*sin(t*4)+.25*travel+up*.22
 const j=leadPose(x,y+195*z,z)
 j[0]=[x,face[1]+7*z];j[1]=hip;j[2]=neck
 const [fur,dark]=puppetColor(d.kind)
 for(const side of [-1,1]){
  const k=side<0?7:9
  const h=side<0?3:5
  limb(j,1,k,k+1,x+side*(31+10*(1-landed))*z,y+(195-28*(1-landed))*z,-side,Math.max(63*z,Math.hypot(x+side*31*z-hip[0],y+195*z-hip[1])*.5+.1))
  const hand=offsetAt(...helmet,side*60*scale,32*scale,angle)
  const wave=sin(t*17)*13
  const free=side===-1&&travel>.6?smooth(go(travel,.6,1)):0
  const goal=tweenPoint(hand,[x-(93-41*turning)*z,y+(13+wave+72*turning)*z],free)
  const reach=Math.hypot(goal[0]-neck[0],goal[1]-neck[1])
  limb(j,2,h,h+1,...goal,side*cap((goal[1]-neck[1]+49)/85,-.9,.9),max(58*z,reach*.5+.05))
 }
 const tail=[...hip,'q',x+101*z,y+108*z,x+70*z,y+38*z+sin(t*7)*15]
 line(tail,25*z,ink);line(tail,17*z,fur)
 const talking=turn?.role===role
 const emotion=ash?'stunned':startled?'scared':turning?'o':talking?'smile':'joy'
 const options={guest,covered:true,look:-.85+1.7*turning,down:-.32*startled,
   angle:tilt-.14*turning,reverseCap:turning>.5,talk:talking,syllables:plan.speechWords,
   cue:turn?.a??(startled?v.twin+.28:turning?v.look:v.remove??v.at),behind:true}
 putActor(j,z,emotion,options)
 if(!guest&&landed===1)checkFeet(y+195*z,[8,10],j)
 layer(...neck,tilt,z,()=>{
  circ(0,51,40,grad(fur,dark,0,96),ink,4,52)
  circ(-3,47,25,'#ffdc86',ink,2.8,34)
  line([-2,14,-2,80],2,'#9d584a')
  rect(-6,19,9,13,lemon,ink,2,3)
 })
 for(const k of [3,5]){
  const linePts=[...j[2],...j[k],...j[k+1]]
  line(linePts,16*z,ink);line(linePts,9*z,fur)
 }
 if(travel>.23)layer(...face,0,z,()=>head(0,0,options.angle,emotion,{...options,covered:false}))
 if(ash)fade(ash,()=>{
  for(let i=0;i<13;i++)circ(x+(i%2?1:-1)*(21+11*sin(i))*z,face[1]+(17+cos(6*i)*15)*z,(4+i%4)*z,'#342f4088')
 })
 puppetHead(d.kind,...helmet,scale,angle)
 for(const k of [4,6]){
  if(k===6||travel<.6)fixtureGrip(role,k,offsetAt(...helmet,(k===4?-60:60)*scale,32*scale,angle))
  circ(...j[k],12*z,dark,ink,3.1*z)
  circ(j[k][0]-2*z,j[k][1]+1*z,6*z,'#ffda85')
 }
 if(ash)fade(ash,()=>{
  for(let i=0;i<4;i++){
   const a=t*4.9+PI*i/2
   spark(x+z*56*cos(a),face[1]+z*(-87+12*sin(a)),z*11,lemon,a)
  }
 })
 if(startled>0&&!ash)burst(x-68*z,face[1]-26,3,9,21,3.34,lemon,1.22,5)
}
function caveWork(d,v,turn){
 const last=(v.strikes||[]).findLast(a=>t>=a)??-9,next=(v.strikes||[]).find(a=>t<a)??noCue
 const wind=rampAt(next-.67,.41),strike=rampAt(next-.26,.26)
 const swing=wind-strike,age=t-last
 const fear=v.fear??v.emerge??v.sit??noCue,shock=rampAt(fear-.25,.2)
 const spook=sin(PI*go(t,fear-.24,fear+.36)),fall=rampAt((v.sit??noCue)-.31,.56)
 const thump=(v.sit??noCue)+.24,rest=sin(PI*go(t,thump,thump+.28))
 const x=122-24*fall-17*shock-7*spook,y=347+128*fall-42*spook-9*rest
 const z=1.29,role=d.witness,guest=role==='guest',j=leadPose(x,644,z)
 j[0]=[x-10*shock-16*swing,y-57];j[2]=[x-13*swing,y];j[1]=[x+23*fall,y+109+35*fall]
 for(const k of [7,9]){
  const side=k===7?-1:1
  j[k+1]=[x+side*39+136*fall,644-28*spook-9*fall]
  j[k]=[x+side*27+67*fall+16*spook,mix(546-23*spook,566+18*side,fall)]
 }
 const drop=rampAt(fear-.08,.55)
 const pivot=[191-15*swing+20*drop,434-108*swing+185*drop-34*sin(PI*drop)]
 const rot=.86-2.11*swing-.11*sin(14*age)*Math.exp(-6*age)-.87*drop
 const grasp=[-28,12].map(i=>offsetAt(...pivot,i,0,rot))
 for(const k of [3,5]){
  const pt=tweenPoint(grasp[k===3?0:1],k===3?[x-51,y+20+139*fall]:[x+83,y-43+81*fall],shock,38)
  limb(j,2,k,k+1,...pt,k===3?1:.25,Math.max(76,Math.hypot(pt[0]-j[2][0],pt[1]-y)/2+.12))
 }
 shadow(x+53*fall,648,99,12)
 putActor(j,z,shock?(fall?'stunned':'scared'):t>=v.emerge?'o':'focused',
  {guest,look:.91,down:shock?-.61:.66-.32*swing,angle:shock?-.18:.18-.27*swing,talk:turn?.role===role,
   cue:turn?.a??(shock?fear-.16:v.at),syllables:plan.speechWords,sweat:!!shock})
 if(!guest&&!spook&&!fall)checkFeet(644,[8,10],j)
 if(v.mine!==undefined){
  for(let i=0;i<3;i++)layer(234+21*i,652,(i-1)*.25,1-i*.08,()=>{
   path([-35,0,-34,-83,0,-133,34,-88,37,0],teal,ink,4)
   path([-33,-83,0,-133,32,-88,-4,-63],pale,ink,3)
   path([-31,-81,-4,-60,0,0,-27,0],mint,null)
   line([1,-59,25,-79],4,white)
  })
  layer(...pivot,rot,1,()=>{
   rect(-73,-7,180,14,'#bc6441',ink,4,5)
   line([-67,-2,102,-2],3,tan)
   path([126,63,'q',112,13,84,9,84,-9,'q',113,-18,121,-69,'q',143,-12,126,63],'#91bcd8',ink,4)
   line([125,-45,'q',131,-11,125,40],4,white)
   rect(83,-11,25,22,lemon,ink,3,3)
  })
  if(!shock){
   for(const [i,p] of grasp.entries()){
    fixtureGrip(role,i?6:4,p);handFront(p,rot,1.28)
   }
  }
  if(age<.37){
   const k=age/.37
   fade(1-k,()=>{
    haloAt(250,515,101,'255,232,84')
    burst(250,515,11,9+59*k,27,.2,lemon,TAU,4)
    for(let i=0;i<5;i++)spark(250+k*(i-2)*48,514-k*(90+i*20)+88*k*k,11-i,white,k*6)
   })
  }
 }
 if(shock&&!fall)burst(x+65,y-110,3,5,29,-1.1,lemon,1.2,6)
 dustAt(x+36,642,thump)
}
function costumeWitness(d,v,turn){
 const point=rampAt((v.point??noCue)-.21,.39),fear=rampAt((v.fear??v.point??noCue)-.3,.27)
 const seen=rampAt((v.jump??v.emerge??v.at)+.16,.41)
 const x=121-11*point,y=353,z=1.28
 const target=[x+z*(37+85*point),y+z*(99-99*point)]
 memoirActor({x,y,z,facing:1,guest:d.witness==='guest',face:fear?'scared':seen?'worried':'smile',
  look:seen?.97:-.42,down:seen?-.28:.14,lean:-8*fear,angle:-.1*fear,sweat:!!fear,
  talk:turn?.role===d.witness,cue:turn?.a??v.point??v.at,targets:[null,target],front:true})
 if(point)layer(...target,-.18,z*point,()=>{
  line([0,0,20,-4],7);line([0,1,6,6],8)
  burst(28,-5,3,8,10,-.9,lemon,1.42,3)
 })
}
function branchAt(x,y){
 layer(x,y,0,1,()=>{
  path([254,-65,240,13,62,20,'q',-34,40,-118,-7,-38,1,36,-12,118,-10],'#884528',ink,4)
  line([-96,-3,-45,8,118,-6,226,-38],7,'#e29b56')
  for(let i=0;i<8;i++){
   circ(-116+9*i,1+11*sin(i*5),17,i%2?'#95c233':'#38864e',ink,2,8,i)
  }
 })
}
function comicCloud(v,x,y){
 const dt=t-v.pop
 if(!(dt>=0&&dt<1.6))return
 const expand=ease(dt/.26),clear=smooth(go(dt,.29,.95))
 fade(1-clear,()=>{
  const radius=expand*(157+83*clear)
  for(let i=0;i<17;i++){
   const a=TAU*i/17,rad=radius*(1+.28*(i%2))
   line([x+cos(a)*rad*.8,y+sin(a)*rad*.8,x+cos(a)*rad*1.7,y+sin(a)*rad*1.7],9,i%2?lemon:white)
  }
  for(const border of [true,false])for(let i=0;i<15;i++){
   const a=TAU*i/15
   circ(x+radius*cos(a),y+radius*sin(a)-76*clear,(81+18*cos(7*i))*expand,
    border?'#ffaa38':cream,border?ink:null,6)
  }
  circ(x,y-52*clear,radius+14,cream)
  layer(x,y-52*clear,-.14,back(dt/.28),()=>{
   const p=[]
   for(let i=0;i<28;i++){
    const a=TAU*i/28,r=(i%2?88:151)+sin(i*8)*15
    p.push(cos(a)*r,sin(a)*r*.84)
   }
   path(p,orange,ink,6)
   str('!',0,50,145,lemon,'Pop','center',9)
  })
 })
 fade(cap(1-dt/.125),()=>bg(white))
}
function onLand(d,v,turn){
 const jumping=v.jump!==undefined,show=t>=(v.emerge??v.at)-.33||jumping
 const entering=jumping?1:back(go(t,(v.emerge??v.at)-.33,(v.emerge??v.at)+.23))
 const fall=jumping?go(t,v.jump-.21,v.land):1
 const land=v.land??-4,squat=sin(PI*go(t,land,land+.36))
 const look=rampAt((v.look??noCue)-.1,.63),join=rampAt((v.twin??noCue)+.21,.46)
 const pop=rampAt((v.pop??noCue)+.1,.24),speak=d.turns.find(a=>a.role===d.witness&&a.a>=v.at&&a.a<v.end)
 const x=366+13*(1-fall)+337*(1-entering)-115*look-94*join-12*pop
 const z=1.24-.13*squat-.52*(1-fall)
 const y=644-195*z-305*(1-fall*fall)-43*sin(PI*fall)
 let zoom=1.04,fx=270,fy=417
 if(v.mine!==undefined){
  const wide=rampAt((v.emerge??noCue)-1.02,.91)
  zoom+=.32*(1-wide);fx-=90*(1-wide);fy-=23*(1-wide)
  if(t>=(v.sit??noCue)+.31&&t<(v.remove??v.end)-.19){
   zoom=1.72;fx=116;fy=466
  }
 }else if(jumping&&t<v.jump){
  zoom=1.12;fy=352+65*rampAt(v.jump-.6,.64)
 }
 if(t>=(v.remove??noCue)-.21&&t<(v.point??v.end)){
  zoom=1.19+.16*rampAt(v.remove+.68,1.1)
  fx=369;fy=372+34*rampAt(v.remove,.91)
 }
 if(speak&&t>=speak.a-.37&&t<speak.b+.28){
  zoom=2.38;fx=127;fy=330
 }else if(t>=(v.look??noCue)-.12){
  const widen=rampAt((v.twin??noCue)-.1,.52),close=rampAt((v.pop??noCue)+.39,.58)
  zoom=2.16-1.10*widen+1.39*close
  fx=mix(x+24+82*widen,x+14,close)
  fy=mix(384+16*widen,343,close)
 }
 const recoil=go(t,land,land+.37)
 fy+=16*sin(recoil*4*PI)*(1-recoil)
 displayLens(zoom,fx,fy,()=>{
  wildSet(v,6*sin(t*.75))
  if(jumping)branchAt(423,316-169*rampAt(v.jump-.04,.65))
  if(v.mine!==undefined||v.sit!==undefined)caveWork(d,v,turn)
  else if(t<(v.look??noCue)-.12&&!(t>=(v.remove??noCue)-.21&&t<(v.point??v.end)))costumeWitness(d,v,turn)
  if(jumping){
   for(let i=0;i<9;i++){
    const a=go(t,v.jump-.02+i*.09,v.jump+1.47+i*.12)
    if(a>0&&a<1)circ(335+26*i-92*a+32*sin(9*a+i),295+361*a,12,'#74b234',ink,1.6,5,10*a+i)
   }
   if(fall>0&&fall<1)layer(x,y,PI/2,1,()=>speedLines(0,0,97,fall,.9))
  }
  if(show&&d.wearer){
   shadow(x,651,78*(.53+.47*fall))
   if(t>=v.twin&&pop<.52)liveTwin(d,v,386,631,1.45)
   maskPlayer(d,v,turn,x,y,z,.12*sin(PI*fall)-.07*cos(4*t),fall)
   dustAt(x,647,land)
  }
  comicCloud(v,254,354)
 })
}
function splashing(x,y,at,scale){
 const f=go(t,at,at+.8)
 if(!f||f===1)return
 fade(1-f*f,()=>layer(x,y,0,scale,()=>{
  for(let i=0;i<22;i++){
   const side=i%2?1:-1,h=57+i*4,b=25+i*5
   const u=cap(f*(1+(i%3)*.13))
   const px=side*(38+b*u),py=-4*h*u*(1-u)
   line([px,py,px-5*side,py+12*(1-u)],9*(1-u)+1,'#b5faff')
   circ(px,py,3.6,white)
  }
  for(let k=0;k<3;k++)circ(0,k*10,42+f*132, null,white,3,5+f*14)
 }))
}
function onWater(d,v,turn){
 const x=154,level=555,age=t-v.at,y=360+5*sin(4*t)
 const surface=d.wearer?(v.emerge??v.at):noCue,up=back(go(t,surface-.32,surface+.29))
 const wind=v.paddle??noCue,hit=v.hit??noCue
 const attack=rampAt(wind-.22,.48),fall=rampAt(hit-.32,.33)
 const sink=v.sink??noCue,under=go(t,sink,sink+.42)
 const raise=rampAt(surface-.36,.38),delayed=sin(PI*go(t,hit,hit+.34))
 const rot=-1.08-.22*raise+.09*attack+1.43*fall-.31*delayed
 const pivot=[228-19*attack+19*fall,y+69-22*attack+3*raise]
 const target=k=>offsetAt(...pivot,k,0,rot)
 const guest=d.witness==='guest',rod=v.fish!==undefined
 const grip=rampAt(wind-.46,.48)
 const oarAt=[mix(99,pivot[0],grip),mix(level-33,pivot[1],grip)]
 const hands=[-42,5].map((k,i)=>{
  if(v.paddle===undefined)return target(k)
  return tweenPoint(rod?target(k):[x+26+i*32,y+100],offsetAt(...oarAt,k,0,rot*grip),rampAt(wind-.54,.31))
 })
 const ripple=sin(t*3)
 const mx=405+56*under,my=level+205-315*up+382*under*under+18*under
 const dipping=go(t,sink,sink+.78)
 const shake=12*delayed*sin(70*t)
 const punch=sin(PI*go(t,hit-.3,hit+.64))
 displayLens(1.05+.12*punch,270+24*punch+shake,399+39*dipping,()=>{
  wildSet(v,6*sin(age*.78))
  paintedWater(level)
  for(let i=0;i<21;i++){
   const px=(i*93+t*21)%612-40,py=506+i*16
   line([px,py,px+21+19*sin(t*2+i),py],3,'#dbffffaa')
  }
  if(up>0&&under<1){
   clip(-5,-80,555,level+84,()=>{
    maskPlayer(d,v,turn,mx,my,1.17,.08*ripple+.6*under,0)
   })
   seaSpray(mx,level,16,.7*(1-under))
  }
  const j=leadPose(x,level,1.24)
  j[0]=[x-9*attack+14*fall,y-57];j[1]=[x,y+107];j[2]=[x-12*attack+17*fall,y]
  j[7]=[x+44,y+116];j[8]=[x+26,y+182];j[9]=[x+85,y+126];j[10]=[x+63,y+180]
  for(const k of [3,5]){
   const p=hands[k===3?0:1]
   limb(j,2,k,k+1,...p,k===3?1:-1,max(76,Math.hypot(p[0]-j[2][0],p[1]-j[2][1])*.5+.1))
  }
  putActor(j,1.24,attack?'focused':up?'stunned':'smile',{guest,look:.89,down:up?-.02:.64,
   angle:.13-.21*attack+.31*fall,talk:turn?.role===d.witness,cue:turn?.a??(attack?wind:surface),syllables:plan.speechWords})
  layer(150,level+6*ripple+delayed*10,-.026*ripple+.13*delayed,1,()=>{
   path([-139,-78,'q',112,-50,154,-90,'q',142,-17,90,6,-99,6,'q',-129,-4,-139,-78],'#ad4c33',ink,5)
   path([-141,-84,'q',83,-60,156,-96,154,-78,'q',71,-41,-139,-68],tan,ink,4)
   line([-118,-43,'q',12,-30,126,-49],6,lemon)
   for(let k=-2;k<=2;k++)circ(48*k,-18,4,tan,ink,2)
  })
  seaSpray(149,level,13,.74)
  if(rod&&t<wind+.02){
   const release=rampAt(wind-.46,.48)
   const tip=target(151)
   const lower=target(-71)
   if(release<1)layer(lower[0]-83*release,lower[1]+18*release,.96*release,1-.79*release,()=>{
    const dx=tip[0]-lower[0],dy=tip[1]-lower[1]
    line([0,0,'q',dx*.45,dy*.68,dx,dy],6)
    line([0,0,'q',dx*.45,dy*.68,dx,dy],2.5,tan)
    circ(19,-35,11,orange,ink,3)
    if(!release){
     const floatY=level+7*sin(t*7)+40*raise
     line([dx,dy,'q',dx+31,dy+31,339-77*raise-lower[0],floatY-lower[1]],1.9)
     circ(339-77*raise-lower[0],floatY-lower[1],8,orange,ink,2,12)
     line([331-77*raise-lower[0],floatY-lower[1],347-77*raise-lower[0],floatY-lower[1]],4,white)
    }
   })
  }
  if(v.paddle!==undefined){
   layer(...oarAt,rot*grip,1,()=>{
    rect(-65,-7,203,14,tan,ink,4,6)
    rect(-75,-17,17,34,'#a8582e',ink,3,4)
    path([110,-6,134,-22,205,-22,'q',222,0,205,22,134,22,110,6],orange,ink,4)
    line([177,-18,177,18],11,lemon);line([190,-18,190,18],6,cream)
   })
  }
  if(rod||v.paddle!==undefined)for(let i=0;i<2;i++){
   handFront(hands[i],rot,1.24)
   if(rod&&t<wind-.54)fixtureGrip(d.witness,i?6:4,target(i?5:-42))
   if(t>=wind-.23)fixtureGrip(d.witness,i?6:4,offsetAt(...oarAt,i?5:-42,0,rot*grip))
  }
  if(abs(t-hit)<.22){
   fade(1-abs(t-hit)/.22,()=>{
    const p=target(179)
    burst(...p,15,26,41,.3,lemon,TAU,6)
    spark(...p,44,white,t)
   })
  }
  splashing(405,level,surface-.25,.75)
  splashing(423,level,sink+.11,1.16)
  if(under>.65)fade(.49*min(1,4*(under-.65)),()=>{
   clip(-5,level+12,550,420,()=>{
    layer(422-24*dipping,level+42+52*dipping,.99*dipping,.75,()=>{
     circ(0,61,46,'#185d83',null,0,69)
     puppetHead(d.kind,0,0,1,0)
    })
   })
  })
  if(under>0)for(let i=0;i<18;i++){
   const a=go(t,sink+.22+i*.039,sink+.91+i*.039)
   if(a>0&&a<1)circ(428+33*cos(i*4+a*5),669-130*a,4+7*a,'#adf9fe67',white,2)
  }
 })
}
function illustrateDisguise(){
 const d=plan.disguise,v=costumeScene(t),turn=d.turns.find(r=>t>=r.a&&t<r.b)
 if(v.water)onWater(d,v,turn)
 else onLand(d,v,turn)
}
