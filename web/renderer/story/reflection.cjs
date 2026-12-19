// Elapsed time controls poses and ownership. Abrupt changes of camera do not
// reset the physical prop, age, earlier reactions or identity of the speaker.
function reflectionDirection(shot){
 const view=shot.camera
 const place=['award','prize'].includes(view)?'prize stage':
  ['memorial','offering','farewell','keep'].includes(view)?'memorial meadow':'family room'
 return {space:place,location:place,venue:place,night:false,view,duo:true,action:shot.action,id:shot.item,
  mainGuest:shot.performer==='guest',streak:1,insert:view==='prize'?shot.item:''}
}
function memoryBlossom(x,y,z=1,angle=0){
 layer(x,y,angle,z,()=>{
  for(let i=0;i<6;i++)layer(0,0,i*PI/3,1,()=>circ(0,-6,4.5,'#fff3f5','#8c4459',1.1,6))
  circ(0,0,4.8,'#ffd15b','#9f4d34',1.4);circ(-1,-1,1.6,white)
 })
}
function familyProfile(who){
 if(who==='father'&&customLook(costume(true)))return costume(true)
 if(who==='father')return {hat:'plain',hair:'part',glasses:true,palette:wardrobe.palettes.denim}
 if(who==='mother')return {...costume(true),flower:true}
 return costume(who!=='lead')
}
function recollectPlate(d,pan=0){
 const view=setup().view,place=setup().space
 if(backgrounds.has(setup().plate))portraitPlate(setup().plate,pan,1.1)
 else if(place==='family room')lounge()
 else if(place==='prize stage')bg(grad('#142043','#528abe'))
 else{
  bg(grad('#494482','#ffb397',65,667))
  path([-65,549,'q',150,439,634,520,660,1087,-90,1087],'#367176',null)
 }
 const outside=place==='memorial meadow',dream=view==='dream'
 if(dream){
  rect(-100,-210,740,1280,'#a0c1ea95')
  haloAt(265,355,448,'255,249,222',.93)
  for(let k=0;k<26;k++)circ((k*237+11*t)%670-64,(k*53-19*t+2400)%972,6+k%5*4,'#fff6e836')
 }else if(outside){
  rect(-75,-70,700,1170,'#17295338')
  haloAt(402,351,307,'255,182,159',.36)
 }else if(place==='family room'){
  rect(-60,-120,670,1260,view==='reaction'||view==='exit'?'#24316166':'#f3934a18')
  haloAt(106,230,368,'255,237,180',.32)
 }
 for(let i=0;i<25;i++){
  const x=(i*127+t*7)%643-60,y=(i*151+1490-t*10)%900
  circ(x,y,1.45+.79*sin(t*2+i),i%3?'#fff8cca1':'#ffffffb5')
 }
}
function prizeArt(key,n,x,y,z,a){
 if(!key)return
 layer(x,y,a,z,()=>{
  const gold=n!==2&&n!==3,bronze=n===3
  const edge=gold?'#7e3e17':bronze?'#6e312a':'#304769'
  const mid=gold?'#ffbf34':bronze?'#db8456':'#9db7ca'
  const light=gold?'#fff2a7':bronze?'#ffddaf':'#f1fcff'
  const shade=gold?'#e68824':bronze?'#ae483f':'#6786a3'
  if(key==='flower'){
   for(let i=-2;i<=2;i++){
    line([0,48,i*13,-29+abs(i)*9],3,teal)
    memoryBlossom(i*13,-32+abs(i)*10,1.34,i)
   }
   path([-38,-3,36,-3,9,53,-10,53],cream,ink,3)
   rect(-16,28,32,8,pink,ink,2,3)
   return
  }
  if(key==='medal'){
   for(const k of [-1,1]){
    line([0,-10,k*24,-47],17);line([0,-10,k*24,-47],11,k>0?orange:blue)
   }
   circ(0,10,37,mid,ink,4)
   circ(0,10,31,light,shade,3)
   if(n)str(String(n),0,26,43,edge)
   else spark(0,10,18,mid)
   return
  }
  for(const k of [-1,1]){
   const h=[29*k,-33,51*k,-33,'q',52*k,-1,22*k,4]
   line(h,14,ink);line(h,8,mid);line(h,2,light)
  }
  rect(-8,4,16,34,mid,ink,3,2)
  path([-38,-41,38,-41,'q',36,10,0,14,'q',-36,10,-38,-41],grad(light,mid,-42,4),ink,4)
  path([14,-36,34,-36,'q',31,4,0,12,'q',21,-1,14,-36],shade,null)
  line([-26,-32,'q',-24,-11,-17,-8],4,white)
  rect(-42,-48,84,11,mid,ink,3.5,4)
  line([-34,-44,14,-44],3,light)
  circ(0,-14,18,light,edge,2)
  if(n)str(String(n),0,-3,32,edge,'Pop')
  else spark(0,-14,11,mid)
  path([-7,24,-20,31,-20,38,20,38,20,31,7,24],mid,ink,3)
  rect(-29,35,58,17,'#614036',ink,4,3)
  rect(-15,38,30,10,light,edge,1.8,2)
 })
}
function storyPrize(d,rank,x,y,z=1,angle=0,owner=null){
 if(!d.prop)return
 const sample=currentStats()
 sample.ranks??=[]
 if(!sample.ranks.includes(rank))sample.ranks.push(rank)
 if(owner)sample.carried=(sample.carried||0)+1
 prizeArt(d.prop,rank,x,y,z,angle)
 sampleObject(x,y,y+53*z)
 if(owner){
  const p=awardGrip(d,x,y,z,angle)
  fixtureGrip('lead',6,p)
  povPalm(p,'lead',1.35,.78*z)
 }
}
function awardGrip(d,x,y,z,angle){
 return offsetAt(x,y,0,(d.prop==='medal'?35:23)*z,angle)
}
const memoryCue=(d,k,who)=>d.events.find(v=>v.kind===k&&(!who||v.who===who))
function lifeRank(d){
 if(setup().view==='award')return d.events.find(v=>v.kind==='win'&&v.at>=q.at)?.rank||d.rank
 return d.events.findLast(v=>v.kind==='win'&&v.at<=t)?.rank??d.rank
}
function familyPose(who,x,z,opt={}){
 const guest=who!=='lead',child=opt.child||false,profile=familyProfile(who)
 const floorY=opt.floor??669,walk=opt.walk??0,phase=opt.phase??0,bend=opt.kneel||0
 const rise=z*((child?178:216)-bend*(child?37:64))
 const bounce=sin(3.5*t+(guest?.7:0))*1.2-abs(sin(phase))*walk*9
 const y=floorY-rise+z*bounce+(opt.drop||0)
 const lean=opt.lean||0
 const sx=x+lean
 const neck=[sx,y],hip=[x,y+(child?65:83)*z]
 const j=leadPose(x,floorY,z)
 j[2]=neck;j[1]=hip;j[0]=[sx+.21*lean,y-(43-8*(opt.down||0))*z]
 for(const k of [-1,1]){
  const i=k===-1?7:9
  const leg=opt.facing??1
  const stride=walk*38*cos(phase)
  const dx=mix(k*(23*(1-walk)+stride),leg*(k<0?63:-52),bend)
  const foot=[x+dx*z,floorY-17*z*max(0,-k*sin(phase))*walk]
  j[i+1]=foot
  const knee=tweenPoint(hip,foot,.54)
  j[i]=[knee[0]+walk*14*leg*z+leg*z*bend*(k<0?33:19),knee[1]+(k===1?41:-12)*z*bend]
  if(bend&&k===1)j[i][1]=mix(j[i][1],floorY-5*z,bend)
 }
 const targets=[opt.left??[sx-40*z,y+94*z],opt.right??[sx+43*z,y+91*z]]
 for(const k of [0,1]){
  const dx=targets[k][0]-sx,dy=targets[k][1]-y
  const dir=(k===0?-1:1)*(1-2*smooth(go(dy,5*z,64*z)))
  limb(j,2,3+2*k,4+2*k,...targets[k],dir,max((child?43:52)*z,Math.hypot(dx,dy)*.5+.15))
 }
 shadow(x,floorY+2,66*z,10)
 const actual=plan.pov.turns.find(v=>v.person===who&&v.a<=t&&t<v.b)
 putActor(j,z,opt.face||'neutral',{guest,profile,fitted:child,boss:who==='father',behind:true,
    angle:opt.angle??0,reverseCap:!!opt.rightCap,look:opt.look??(guest?-.63:.57),down:opt.down||0,
    tears:opt.tears||0,talk:!!actual&&!opt.dream,syllables:plan.speechWords,
    sweat:opt.sweat,sparkle:opt.sparkle,holdEyes:opt.holdEyes,alarm:opt.alarm,
    blink:opt.closed||false,cue:opt.cue??q.at-.25})
 if(!walk&&(!guest||setup().mainGuest))checkFeet(floorY,[8,10],j)
 if(actual&&!opt.dream)currentStats().talker=who
 return j
}
function memoryWreath(d,x,y,z){
 layer(x,y,0,z,()=>{
  const person=memoryCue(d,'memorial').who
  shadow(4,1,132,14)
  path([-88,-14,-88,-186,'c',-88,-285,88,-285,88,-186,88,-14],'#8399b2',ink,6)
  path([-77,-28,-77,-187,'c',-77,-269,77,-269,77,-187,77,-28],grad('#e5e6e9','#9daec4',-251,0),ink,3)
  circ(0,-163,59,'#7188a7',ink,4)
  circ(0,-163,52,'#fbe2aa',cream,3)
  clip(-51,-214,102,102,()=>{
   layer(0,-157,-.06,.75,()=>head(0,0,0,'smile',{guest:true,profile:familyProfile(person),portrait:true}))
  },51)
  const label={father:'父亲',mother:'母亲',mentor:'怀念'}[person]
  line([-55,-68,-37,-68],2.5,'#54647b');line([37,-68,55,-68],2.5,'#54647b')
  str(label,0,-58,27,'#3f506c','Mandarin')
  rect(-104,-31,208,32,'#798ea7',ink,5,5)
  line([-98,-26,97,-26],3,'#dfeaf2')
  for(let n=0;n<6;n++){
   const k=n-3,x=70+k*11
   line([37,-3,x,-26-abs(k)*7],4,'#326d5e')
   memoryBlossom(x,-32-abs(k)*7,1.11+.25*cos(k),k)
  }
 })
}
function driftInAir(cool=false){
 for(let i=0;i<(cool?20:36);i++){
  const x=(90+i*131+34*t+44*sin(1.1*t+i))%670-55
  const y=(i*307+38*t)%1203-130
  const a=i*9+.82*t
  if(cool)layer(x,y,a,.6+i%4*.27,()=>{
   c.scale(.22+.8*abs(sin(i*.3+t)),1)
   path([0,10,'q',-13,2,-6,-8,-1,-6,1,-10,'q',10,-3,0,10],i%2?'#ffb6ca':'#ffe0dd',null)
  })
  else layer(x,y,a,1,()=>rect(-3,-7,6,14,[lemon,'#ffc564',cream,mint][i%4]))
 }
}
function familyStart(d,view){
 const enter=view==='arrival',exit=view==='exit',close=view==='address',alone=view==='reaction'
 const move=enter&&memoryCue(d,'arrive')
 const travel=move?1-(1-u)**1.64:1
 const speed=move?1-smooth(go(u,.47,.95)):0
 const drop=memoryCue(d,'lower')?.at??noCue,duck=rampAt(drop-.1,.58)
 const year=memoryCue(d,'later')?.at??noCue
 const little=d.child&&t<year
 const actor=q.person||d.people[0],z=little?1.21:1.46
 const phase=t*13,low=duck*(1-go(t,year,year+.61))
 const x=alone?221:enter?47+179*travel:close?92:140
 const neck=668-z*(little?178:216)
 const cupX=x+(alone?48:close?108:83)-low*26+sin(phase)*speed*5
 const cupY=neck+27+low*46-abs(sin(phase))*speed*10-12*(1-low)*(!alone&&!enter&&!exit?1:0)
 const scale=enter?.99:1,angle=-.065+.13*low+.095*speed*sin(phase)
 const who=d.turns.find(v=>v.person===actor&&v.b>t-.4)
 const aim=alone?1.98:close?1.52:exit?1.01:enter?1.19:1.13
 const cy=alone?neck+8:close?364:430
 const cx=alone?224:close?306:enter?208:265
 displayLens(aim+u*(alone?.17:.06),cx,cy,()=>{
  recollectPlate(d,move?15-35*travel:-4*u)
  if(!enter&&!alone){
   const exitStep=exit?smooth(go(t,q.at+.03,q.end+.08)):0
   const adult=exit?358+251*exitStep:close?374:391
   const hand=close?smooth(go(u,.01,.48)):0
   const glance=sin(PI*go(t,q.at+.02,q.at+min(D,1.5)))
   const sway=sin(10*t)*27*exitStep
   const neckY=338
   familyPose(actor,adult,1.56,{face:who?.warm?'smile':exit?'neutral':'focused',down:exit?.21:.36+.47*glance,
    look:exit?.95:-.81,angle:(who?.warm?.1:-.1)-.11*glance+.045*sin(t*6),walk:exit?1:0,phase:t*10,
    left:[adult-66-51*hand,neckY+129-58*hand+sway],right:[adult+41,neckY+135-sway],
    lean:exit?8:-10,closed:exit&&u<.16})
  }
  const reaches=exit?sin(PI*u):0
  const grip=d.prop?awardGrip(d,cupX,cupY,scale,angle):null
  const left=exit?[x+115*reaches,neck+84-119*reaches]:d.prop?[cupX-32*scale,cupY+34*scale]:
     move?[x-58+38*cos(phase)*speed,neck+78+21*speed*sin(phase)]:null
  familyPose('lead',x,z,{child:little,walk:speed,phase,face:low>.4?'worried':enter?'smile':'neutral',
   angle:low*.28-.07-speed*.07,lean:9*low+speed*11,down:low*.74-(1-low)*.3,
   look:exit?.91:alone?.29:.72,tears:alone?.63*low:0,right:grip,left,drop:low*8,
   cue:alone?drop-.23:q.at-.2})
  storyPrize(d,lifeRank(d),cupX,cupY,scale,angle,!!grip)
  if(left&&grip&&!exit){
   fixtureGrip('lead',4,left)
   povPalm(left,'lead',.58,.71*scale)
  }
  if(enter&&d.prop)fade(sin(PI*u),()=>spark(cupX+29,cupY-41,10,white,t))
 })
}
function familyComfort(d,view){
 const dream=view==='dream',near=view==='embrace'
 const who=q.person||d.people[0]
 const hug=memoryCue(d,'hug',who)
 const warm=dream?rampAt(q.at-.04,.57):rampAt(hug?.at??noCue,.68)
 const kneel=dream?1:rampAt(memoryCue(d,'kneel',who)?.at??(hug?hug.at-.42:noCue),.62)
 const child=d.child&&t<(memoryCue(d,'later')?.at??noCue)
 const small=child?1.22:1.43
 const x=183+22*warm
 const neckY=669-(child?178:216)*small
 const parent=390-30*warm
 const lean=-14-13*warm
 const cupX=x+76-98*warm,cupY=neckY+73+19*warm,scale=.85
 const focus=near?1.84:dream?1.52:1.13
 const cy=near?neckY+18:dream?neckY+6:438
 const wish=d.wishes.find(w=>w.a<=t&&t<=w.b)
 const rank=wish?.rank||lifeRank(d)
 const angle=-.06-.12*warm
 displayLens(focus+(near?.13:.06)*ease(u),near?260:263,cy,()=>{
  recollectPlate(d,5*sin(u*2))
  const far=[x+30,neckY+19],end=[x-21,neckY+34]
  const hand=tweenPoint([parent-88,526],far,warm,31)
  const adult=familyPose(who,parent,1.43,{lean:lean-2.6*warm*sin(t*4),kneel,angle:-.13-.11*warm+.038*sin(4*t),look:-.66,down:.29,
   face:'smile',cue:q.at-.42,dream,closed:dream&&warm>.82,facing:-1,
   left:hand,right:tweenPoint([parent+47,526],end,warm,16)})
  const hold=d.prop?awardGrip(d,cupX,cupY,scale,angle):null
  familyPose('lead',x,small,{child,face:warm>.48?'smile':'worried',lean:9*warm,angle:.16*warm-.09,
    left:tweenPoint([x-33,neckY+106],[parent-22,neckY+30],warm,14),right:hold,
    down:.18,closed:warm>.73,tears:dream?0:.68,look:.46,dream})
  // The near arm wraps around the listener. The far arm is behind both heads.
  if(warm>.02)fade(min(1,warm*2),()=>{
   const dest=adult[6]
   line([...adult[2],...adult[5],...dest],11)
   circ(...dest,9,ink)
   line([dest[0]+6,dest[1]+2,dest[0]+10,dest[1]+2],6,familyProfile(who).palette?.[0]||accent(true)[0])
  })
  storyPrize(d,rank,cupX,cupY,scale,angle,!!hold)
  if(dream){
   for(let i=0;i<9;i++)spark(96+i*42,263+43*cos(i*32+t),4+3*sin(t*3+i),cream,t*.34)
  }
 })
 if(dream){
  const wash=1-sin(PI*go(t,q.at,q.end))**.49
  const g=c.createRadialGradient(270,396,142,270,396,458)
  g.addColorStop(0,'#fff6da00');g.addColorStop(1,'#fcf7deeb');rect(0,0,540,960,g)
  fade(.57*wash,()=>bg('#fff6de'))
 }
}
function honorStage(d,close){
 const up=back(go(t,(memoryCue(d,'win')?.at??q.at)-.24,(memoryCue(d,'win')?.at??q.at)+.55))
 const x=307+57*up+21*sin(PI*cap(up)),y=410-188*up+3*sin(5*t),angle=.03+.085*up
 const z=1.26
 displayLens(close?1.34+.19*u:1.03+.075*u,close?288:265,close?317:419,()=>{
  recollectPlate(d,5*u)
  haloAt(311,235,236,'255,214,107',.45)
  driftInAir()
  const grip=d.prop?awardGrip(d,x,y,z,angle):null
  familyPose('lead',196,1.53,{right:grip,face:'smile',look:.63,down:-.7,
    left:[143-28*up,495-85*up],angle:-.17})
  storyPrize(d,lifeRank(d),x,y,z,angle,!!grip)
  if(d.prop)for(const k of [-1,1])spark(x+k*55,y-56+k*21,10+6*sin(t*5+k),white,t)
 })
}
function memorialScene(d,view){
 const event=memoryCue(d,'place')
 const settle=rampAt(event?.at??noCue,.76)
 const bend=rampAt((event?.at??noCue)-.76,.89)
 const free=rampAt((event?.at??noCue)+.8,.59)
 const focus=view==='farewell',final=view==='keep'
 const wide=view==='memorial',z=1.37
 const heroX=113+12*bend
 const x=heroX+86+61*settle,y=423+78*bend+108*settle-15*sin(PI*settle),scale=1.04
 const a=.08*(1-settle)
 const cx=focus?221:final?261:wide?270:256
 const cy=focus?495:final?493:wide?412:467
 displayLens((focus?1.49:final?1.07:wide?.98:1.11)+.066*u,cx,cy,()=>{
  recollectPlate(d,7*sin(u*2.5))
  memoryWreath(d,397,655,1.08)
  const hand=awardGrip(d,x,y,scale,a)
  const grip=d.prop?tweenPoint(hand,[heroX+63,564],free,10):null
  const sorrow=sin(PI*go(t,q.at,q.end))
  familyPose('lead',heroX,z,{kneel:bend,face:'worried',lean:12+18*bend,
    right:grip,left:[heroX-43,493+73*bend],look:.84,down:.45-.91*free+.23*sorrow,
    angle:.18+.22*bend-.48*free,tears:free,closed:(view==='farewell'&&u<.26)})
  if(d.prop){
   shadow(x,664,55,9)
   storyPrize(d,lifeRank(d),x,y,scale,a,free===0)
   if(final)fade(sin(PI*go(u,0,.89)),()=>{
    haloAt(x-23,y-49,80,'255,211,148',.6)
    spark(x-23,y-49,14,cream,PI*u)
   })
  }
  for(let i=0;i<75;i++){
   const xx=(i*71)%642-55,yy=691+(i*157)%284
   line([xx,yy,'q',xx+3,yy-19,xx+11+sin(2*t+xx)*6,yy-29],2.4,'#235867ae')
   if(i%7===1)memoryBlossom(xx,yy-26,.72+.55*(i%5)/5,.35*sin(t))
  }
  driftInAir(true)
 })
 const dusk=grad('#09142a00','#0d182dce',643,884)
 rect(0,617,540,362,dusk)
}
function illustrateReflection(){
 const d=plan.pov,view=setup().view,s=currentStats()
 s.cameraFrames=(s.cameraFrames||0)+1
 if(plan.thoughts.some(v=>v.a<=t&&t<v.b))s.innerFrames=(s.innerFrames||0)+1
 if(view==='dream'||view==='embrace'||(view==='together'&&(memoryCue(d,'kneel',q.person)||memoryCue(d,'hug',q.person))))familyComfort(d,view)
 else if(['award','prize'].includes(view))honorStage(d,view==='prize')
 else if(setup().space==='memorial meadow')memorialScene(d,view)
 else familyStart(d,view)
 if(view==='award'||view==='memorial')fade(.75*(1-smooth(go(t,q.at,q.at+.39))),()=>bg(view==='award'?'#fff1cd':'#192044'))
 if(setup().space!=='memorial meadow')rect(0,636,540,330,grad('#13142600','#19223eae',637,903))
}
