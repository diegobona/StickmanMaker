// Work memories use the ordinary cast, pose solver, camera transform, and
// expression tracks. All motion is sampled by absolute time, including inserts.
const memoryVenues=new Set(['pizzeria','bakery','factory','hospital','supermarket','shopping street'])
// Missing events must stay outside the movie even inside interpolation
// expressions. Infinite endpoints would yield NaN in a two-sided ramp.
const noCue=(plan?.seconds||0)+10
function memoryBeat(now){
 const m=plan.memory
 if(now<m.start)return 'address'
 if(now>=m.now)return now>=(m.call??m.turn??Infinity)?'response':'return'
 if(now>=(m.task??Infinity))return 'demonstration'
 if(now>=(m.meeting??Infinity))return 'conversation'
 if(m.badge!==null&&now>=m.badge&&now<m.badge+2)return 'detail'
 return 'dressing'
}
function memoryDirection(shot){
 const m=plan.memory,mid=(shot.at+shot.end)/2
 const space=mid>=m.start&&mid<m.now?m.place:m.outside
 const view=memoryBeat(mid)
 return {space,location:space,view,venue:memoryVenues.has(space)?space:'',night:false,
  id:shot.item,action:shot.action,streak:1,insert:view==='detail'?'badge':'',duo:view==='conversation'}
}
function workBadge(name){
 rect(-29,-14,58,31,'#4826155e',null,0,5)
 rect(-29,-17,58,31,white,ink,2.3,5)
 rect(-27,-15,54,5,teal,null,0,2)
 rect(-7,-20,14,7,lemon,ink,1.6,2)
 if(name)str(name,0,8,17,ink,plan.language==='zh'?'Mandarin':'Pop','center',0,ink,50)
 else{
  circ(-14,-1,5,orange);circ(-14,6,9,orange,null,0,3)
  line([0,-4,20,-4],2.6);line([0,2,12,2],2.6);line([0,7,17,7],2.6)
 }
}
function drawUniform(j,opt){
 const [x,y]=j[2],angle=atan2(x-j[1][0],j[1][1]-y)
 const [cloth,shade]=accent(opt.guest),a=opt.uniform
 layer(x,y,angle,1,()=>{
  if(a.coat>0)layer(0,0,0,a.coat,()=>{
   path([-17,2,-29,5,-35,30,-29,36,-35,93,35,93,29,36,35,30,29,5,17,2],white,ink,4)
   if(a.service){
    path([-25,5,0,47,25,5,34,86,0,95,-34,86],ink,ink,3)
    path([-17,3,0,10,17,3,17,24,0,16,-17,24],cloth,ink,3)
    for(const y of [55,69,82])circ(0,y,2.8,lemon)
    line([12,45,24,43],3,cream)
   }else if(a.apron){
    for(const side of [-1,1])line([side*11,2,side*20,25],6,shade)
    path([-21,19,21,19,28,48,36,97,-36,97,-28,48],cloth,ink,3.2)
    path([-30,61,30,61,31,70,-31,70],shade,null)
    rect(-17,73,34,17,shade,ink,2,5);line([-15,76,15,76],1.8,cream)
   }else{
    path([-23,5,0,46,23,5,10,0,-10,0],cloth,ink,2.5)
    line([0,51,0,91],1.9,shade)
    for(let k=0;k<3;k++)circ(-5,58+12*k,2.1,ink)
   }
  })
  if(a.pin>0)layer(a.coat?1:0,40,-.06+.022*sin(t*3),a.pin*(a.coat?.81:.68),()=>workBadge(plan.memory.label))
 })
}
function pedestrianLane(dx){
 bg(grad('#9cdfeb','#ffefbc',0,430))
 for(let i=0;i<3;i++)cloud(115+i*188+dx*.3,53+37*i,.93,cream)
 for(let i=-1;i<=2;i++){
  const x=-131+i*268+dx,y=114+i%2*37,col=i%2?teal:'#c64932'
  rect(x,y,268,563-y,i%2?'#ffbf82':'#ffe3a6',ink,3)
  rect(x-4,y-9,276,17,cream,ink,3,4)
  for(let j=0;j<3;j++){
   const a=x+28+j*78
   rect(a,y+32,51,87,cream,ink,2,24)
   rect(a+6,y+39,39,75,'#8ab6ba',ink,2,19)
   line([a+25,y+42,a+25,y+115],3,cream)
   rect(a-6,y+100,63,26,col,ink,2,3)
   for(let k=0;k<8;k++)circ(a+k*7,y+96+sin(k*7)*4,5,k%2?mint:teal,ink,1)
  }
  rect(x+11,354,244,202,col,ink,3)
  for(let j=0;j<3;j++){
   const a=x+21+j*79
   rect(a,369,68,169,grad('#437482','#acd6cf',370,537),ink,2,7)
   path([a+2,462,a+65,393,a+65,423,a+2,492],'#fff5dd58',null)
  }
  for(let j=0;j<8;j++){
   const a=x+33*j
   rect(a,270,33,103,j%2?cream:col,ink,2,13)
   line([a+4,308,a+29,308],4,'#ffffff55')
  }
  rect(x,555,268,11,cream,ink,2)
 }
 rect(0,568,540,480,grad('#ffd69c','#e79772',568,940))
 for(let j=0;j<6;j++){
  const y=571+j*50+j*j*6
  line([0,y,540,y],2,'#81403262')
  for(let i=-2;i<7;i++)line([i*160+j%2*80+dx,y,i*160+j%2*80+dx,y+56+12*j],2,'#81403262')
 }
 for(const x of [20,522]){shadow(x+dx,589,61);plant(x+dx,586,1.7)}
}
function memorySet(space,zoom,dx=0){
 const art=backgrounds.get(space.replaceAll(' ','-')+'-day')
 if(art){
  const z=max(1+abs(dx)/270,zoom)
  c.drawImage(art,270-270*z+dx,380-380*z,540*z,960*z)
 }else if(space==='shopping street')pedestrianLane(dx)
 else if(space==='cafe'||space==='bakery'||space==='pizzeria')cookhouse(space!=='bakery')
 else if(space==='library'||space==='workshop')study(space==='library')
 else room(false)
 if(space===plan.memory.place){
  rect(0,0,540,960,'#f7ab5c22')
  for(let i=0;i<18;i++){
   const y=695-(i*43+t*(12+i%5))%665
   circ(270+sin(i*82.3+t*.4)*254,y,1+i%3,'#fff8c575')
  }
 }
 const shade=grad('#29162900','#2416298e',618,850)
 rect(0,613,540,347,shade)
}
// Hand targets are relative to the shoulder. The front wrist is returned
// in world coordinates for products resting on the hand.
function memoirActor({x,y,z,guest=false,face='smile',look=0,down=0,angle=0,
  left=[-34,108],right=[34,108],talk=false,cue=0,lean=0,bob=0,sweat=false,walking=0,phase=0,
  facing=guest?-1:1,capRight=false,front=false,grip=false,targets=null,tears=0,seated=false,outfit=null}){
 const m=plan.memory||{start:noCue,now:noCue,hat:null,uniform:null,badge:null}
 const work=t>=m.start&&t<m.now,sign=facing
 const breath=1.1*sin(3.1*t+(guest?1:0))
 const floorY=y+z*226
 const j=leadPose(x,floorY,z)
 const sy=y+(breath+bob)*z,sx=x+lean*z
 j[1]=[x,y+(86+breath*.5+bob*.5)*z]
 j[2]=[sx,sy];j[0]=[sx+lean*.35*z,sy+(-45+breath+abs(lean)*.16)*z]
 for(const side of [-1,1]){
  const k=side<0?7:9
  const fx=x+side*mix(24,41*cos(phase),walking)*z
  const fy=floorY-17*z*max(0,-side*sin(phase))*walking
  limb(j,1,k,k+1,fx,fy,-1,max(74*z,Math.hypot(fx-j[1][0],fy-j[1][1])*.5+.1))
 }
 for(const [k,p,dir] of [[3,left,-1],[5,right,1]]){
  const target=targets?.[k===3?0:1]
  if(target){
   const [tx,ty]=target,d=Math.hypot(tx-sx,ty-sy)
   // Straighten at a change of bend, rather than flipping between two
   // elbow solutions in one frame. An outside arm rests beside the body.
   const out=target[2]??0
   const bend=out?out*cap((ty-sy)/79,-1,1):dir*cap((dir*(tx-sx)-59)/30,-1,1)
   const reach=Math.max(61*z,d*.5+.12)
   limb(j,2,k,k+1,tx,ty,cap(bend,-1,1),reach)
   continue
  }
  // Relaxed elbows point outwards. A hand held up or carrying a dish
  // bends at the opposite side of the reach. Extend before switching.
  const raised=!grip&&(p[1]<28||abs(p[0])>87)
  const open=1-smooth(go(abs(p[1]-28),0,32))
  const reach=Math.hypot(...p)||1
  const r=grip?1:mix(1,122/reach,open*(1-smooth(go(abs(p[0]),80,91))))
  limb(j,2,k,k+1,sx+sign*p[0]*z*r,sy+p[1]*z*r,sign*dir*(raised?1:-1),61*z)
 }
 const coat=guest?1:m.uniform===null?0:back(go(t,m.uniform-.41,m.uniform+.05))
 const pin=guest||m.badge===null?0:back(go(t,m.badge-.41,m.badge-.08))
 const apron=['pizzeria','bakery','cafe'].includes(m.place)
 const uniform=outfit||(work?{coat,apron,pin}:null)
 const hatLift=work&&!guest&&m.hat!==null?280*(1-back(go(t,m.hat-.67,m.hat+.05))):0
 if(!seated&&floorY<725)shadow(x,floorY+5,73*z,9)
 putActor(j,z,face,{guest,look,down,angle,talk,tears,uniform,hatLift,boss:guest&&!plan.encounter&&!plan.conversation&&!plan.fixtures&&!plan.disguise&&!plan.pov,behind:!front&&right[1]>0,
  sweat,cue,syllables:plan.speechWords,reverseCap:capRight||t>=m.now&&m.walk!==null&&t<(m.turn??m.call??noCue)})
 if(!guest&&!walking&&!seated)checkFeet(floorY,[8,10],j)
 return j
}
function memoryDress(){
 const m=plan.memory
 const look=m.look??m.badge??noCue,hat=m.hat??noCue,coat=m.uniform??noCue
 const focus=smooth(go(t,look-.22,look+.5))
 const tip=sin(PI*go(t,hat-.52,hat+.55))**2
 const tie=sin(PI*go(t,coat-.52,coat+.6))**2
 const z=1.4+.66*smooth(go(t,m.start+.07,max(m.start+.37,min(hat-.45,m.start+1.3))))+.28*focus
 const y=mix(345,402,(z-1.4)/.94)
 const j=memoirActor({x:270,y,z,look:-.5*tip,down:focus*.8,angle:.11*tip-.14*focus,
  cue:look,face:focus>.36?'o':'smile',bob:5*tip+6*focus,lean:-4*focus,
  left:[-32-37*tip+6*tie,106-195*tip-52*tie],
  right:[35+16*tip-9*tie-20*focus,103-66*tip-50*tie-58*focus]})
 if(t>hat-.04&&t<hat+.4)fade(1-go(t,hat+.14,hat+.4),()=>burst(j[0][0]+95,j[0][1]-106,3,23,19,-1.24,lemon,1.25,6))
 if(m.badge!==null&&t>=m.badge-.19){
  const start=m.badge-.19,stop=min(m.meeting??Infinity,m.task??Infinity,m.now,m.badge+2.06)
  const k=min(back(go(t,start,start+.34)),smooth(go(stop-t,0,.22)))
  if(k>0){
   const r=cap(k),cx=mix(j[2][0],270,r),cy=mix(j[2][1]+40*z,389,r)
   fade(r,()=>{bg('#32304bcc');burst(270,390,34,124,345,t*.09,'#ffdd852d',TAU,10)})
   layer(cx,cy,-.06+.03*sin(t*4),mix(.81*z,6.5,k),()=>workBadge(m.label))
   fade(r,()=>{for(let i=0;i<5;i++)spark(270+223*cos(.35+i*2.4),381+171*sin(.35+i*2.4),10+6*sin(6*t+i),lemon,i)})
  }
 }
}
function memoryTalk(){
 const m=plan.memory
 const turn=m.turns.find(v=>t>=v.a&&t<v.b)
 const second=m.turns.find(v=>v.a>=m.meeting&&v.role==='guest')
 const answer=second?.a??noCue
 const nod=m.nod??noCue
 const bounce=sin(2*PI*go(t,nod-.17,nod+.87))**2
 const appeal=sin(PI*go(t,m.meeting,min(nod,m.meeting+2.42)))
 const order=sin(PI*go(t,answer+.45,answer+2.38))
 // Let the listener's face take over after the reply begins.
 const stress=second?.address??answer+.46
 const reaction=smooth(go(t,stress,stress+.36))
 const pitch=sin(PI*go(t,stress+.03,stress+.51))**2
 const emphasis=sin(PI*go(t,nod-.35,nod+1.66))**2
 const guest=ensemble.dialogue
 if(guest){
  memoirActor({x:401+25*emphasis+365*reaction,y:383+18*emphasis,z:1.76+.44*emphasis,
   guest:true,look:-.78,down:bounce*.66,angle:-.08-.19*bounce,bob:bounce*9,
   cue:answer,face:'focused',talk:turn?.role==='guest',lean:-3-4*order,
   right:[37+42*order,91-114*order],left:[-27,77]})
 }
 const x=guest?164-19*emphasis+106*reaction:270
 const y=394+62*reaction
 const j=memoirActor({x,y,z:1.76+1.13*reaction,look:reaction>.5?.16:.78,
  down:appeal*.41,angle:-.04-.12*appeal+.14*pitch,lean:3*appeal-6*pitch,bob:6*pitch,
  face:reaction>.12?'stunned':'worried',sweat:reaction>.59,
  cue:reaction>.12?stress+.06:m.meeting,talk:turn?.role==='lead',left:[-33,87],
  right:[36-24*appeal,98-57*appeal]})
 if(pitch>.12)fade(pitch,()=>burst(j[0][0]+148,j[0][1]-52,3,13,32,-1.23,lemon,1.35,6))
 if(second?.address&&reaction>.92&&t<stress+1.44){
  const pulse=go(t,stress+.29,stress+1.42)
  fade(sin(pulse*PI),()=>layer(j[2][0],j[2][1]+116,-.08,1,()=>{
   rect(-83,-60,166,112,null,lemon,5,20)
   for(const side of [-1,1])spark(94*side,34*side,16,lemon)
  }))
 }
}
// A dish is separate from the plate and the hand. Toss height comes from
// elapsed time, never from the number of intervening shots.
function hotDish(key,progress){
 circ(0,3,83,ink,null,0,31)
 circ(0,0,83,white,ink,4,30)
 circ(0,-4,73,'#93c6c2',ink,2,22)
 if(key==='pizza'){
  const h=4*progress*(1-progress)
  const ready=smooth(go(progress,.52,.88))
  layer(0,-13-201*h,.10*sin(TAU*progress),1,()=>{
   c.scale(1,.43+.5*h)
   circ(0,6,69,'#d26c2a',ink,3)
   circ(0,0,69,'#ffbd60',ink,3)
   circ(0,0,60,'#ec4b2b',ink,2)
   circ(0,0,54,'#ffdc65')
   for(let i=0;i<9;i++){
    const a=i*TAU/9+progress*TAU
    layer(0,0,a,1,()=>{
     line([0,0,0,56],1.7,'#a84f2f')
     circ(-13,39,9,'#ed4826',ink,1.9)
     circ(-16,36,2.4,tan)
     if(i%2===0)circ(6,31,4,teal,ink,1,8,.42)
     circ(0,63,3,'#ad561f',null,0,1.7)
    })
   }
   circ(0,0,12,rust,ink,2)
   fade(1-ready,()=>{circ(0,0,68,'#fff1cd',ink,3);circ(-13,-40,27,white,null,0,9,-.42)})
  })
 }else if(key==='coffee')mug(0,-9,1.57)
 else if(key==='book'){
  for(let i=0;i<3;i++)rect(-47+4*i,-29-18*i,91,18,[orange,lemon,mint][i],ink,3,4)
 }else icon(key,0,-43,107)
 if(key!=='book'&&progress===1)for(let i=0;i<3;i++){
  const k=(t*1.35+i*.43)%1
  fade(.95*(1-k),()=>line([-28+30*i,-56-38*k,'q',-44+30*i,-71-38*k,-27+30*i,-90-38*k],4,cream))
 }
}
function memoryTask(){
 const m=plan.memory,dt=t-m.task
 const flip=m.prop==='pizza'?go(dt,.25,1.28):1
 const press=sin(PI*go(dt,0,.24))**2+sin(PI*go(dt,1.22,1.63))**2
 const show=smooth(go(dt,1.39,2.19))
 const lift=sin(PI*flip)
 const j=memoirActor({x:171+8*show,y:381+12*show,z:1.74+.28*show,look:.82-show*.74,
  angle:-.08*lift+.06*press,bob:press*7,down:.45-.92*lift,face:lift>.52?'focused':'smile',
  cue:m.task,lean:-4*show,left:[-32,79],right:[99-4*show,67-40*show-15*lift+9*press]})
 const hand=j[6]
 checkGrip(hand)
 const size=1.24+show*.58
 const cx=hand[0],cy=hand[1]-size*31
 sampleObject(cx,cy,hand[1])
 layer(cx,cy,0,size,()=>hotDish(m.prop,flip))
 if(show>0)fade(show,()=>{
  for(let i=0;i<4;i++)spark(cx+(i%2?124:-126),cy-91+100*floor(i/2),10+4*sin(8*t+i),lemon,i)
 })
}
function memoryNow(){
 const m=plan.memory,opening=t<m.start
 const call=m.call??m.turn??noCue,turn=m.turn??call
 const dt=max(0,min(t,call)-(m.walk??Infinity)),phase=dt*PI/.4
 const walk=opening?0:smooth(go(dt,0,.26))*smooth(go(call-t,-.22,.12))
 const react=t>=call,spin=smooth(go(t,turn-.26,turn+.36))
 const reply=m.turns.find(v=>v.role==='lead'&&v.a>=m.now)
 const wave=reply?sin(PI*go(t,reply.a-.47,reply.b+.35)):0
 const surprised=opening?t>=(m.surprise??Infinity)-.43:react
 const punch=opening?smooth(go(t,1.55,2.32)):smooth(go(t,call-.04,call+.37))
 const z=opening?2.15+.9*punch:1.43+.93*punch+.32*spin
 const y=opening?414+punch*40:346+67*punch+24*spin
 const x=opening?269+9*sin(t*2.4):m.walk===null?270:157+min(171,dt*58)-54*spin
 const notice=sin(PI*go(t,call,call+.53))**2
 const tell=opening?sin(PI*go(t,.32,2.12)):0
 const thought=opening?smooth(go(t,2,2.64)):0
 const swivel=sin(PI*spin)
 const face=surprised?(wave>.21?'smile':spin>.96?'worried':'stunned'):thought>.6?'worried':'smile'
 const cue=opening?(surprised?m.surprise-.43:0):react?call:m.now
 const j=memoirActor({x,y,z,face,cue,angle:opening?-.08+.09*sin(t*2.8):-.26*swivel-.13*notice,
  talk:opening||!!reply&&t>=reply.a&&t<reply.b,look:opening?.09*sin(t*3):.75-1.1*smooth(go(t,call-.1,call+.13))-.6*spin,
  walking:walk,phase,lean:opening?-5*thought:6*walk+5*notice-7*spin,bob:3*abs(sin(phase))*walk-6*notice+6*swivel,
  sweat:surprised&&(!reply||t>reply.b)&&!opening,
  left:[-34-32*tell+walk*34*cos(phase)-42*wave,105-109*tell-146*wave],
  right:[37+40*tell+14*thought-34*walk*cos(phase),99-100*tell-135*thought]})
 if(react&&t<turn+.2){
  const r=min(back(go(t,call-.05,call+.22)),smooth(go(turn+.2-t,0,.31)))
  fade(r,()=>layer(72,286,0,r,()=>{
   for(let i=0;i<3;i++){
    const radius=16+19*i+3*sin(10*t-i)
    line([radius*.55,-radius*.87,'q',radius*1.45,0,radius*.55,radius*.87],11,ink)
    line([radius*.55,-radius*.87,'q',radius*1.45,0,radius*.55,radius*.87],5,lemon)
   }
  }))
  if(m.turns.some(v=>v.role==='off'&&v.address===call)){
   fade(r,()=>layer(116,168,-.13,r,()=>{
    path([-90,-43,76,-43,91,34,-34,34,-82,61,-63,31,-96,30],cream,ink,5)
    str(m.label+'！',-2,11,42,ink,'Mandarin')
   }))
  }
 }
 if(surprised&&opening)burst(j[0][0]+142,j[0][1]-112,3,29,26,-1.2,lemon,1.25,7)
}
function illustrateMemory(){
 const m=plan.memory,beat=memoryBeat(t)
 const work=t>=m.start&&t<m.now
 const pan=work?0:beat==='return'||beat==='response'?54-38*cap(t-(m.walk??m.now),0,3):0
 memorySet(work?m.place:m.outside,work?1.08+.04*sin(t*.75):1.29,pan)
 if(!work)memoryNow()
 else if(beat==='conversation')memoryTalk()
 else if(beat==='demonstration')memoryTask()
 else memoryDress()
 for(const at of [m.start,m.now]){
  if(at<=0||at>=plan.seconds||abs(t-at)>.23)continue
  const x=mix(-490,1000,go(t,at-.23,at+.23))
  layer(x,420,.16,1,()=>{
   rect(-389,-680,778,1360,cream,ink,7)
   for(const i of [-1,1])rect(i*353-12,-680,24,1360,at===m.start?orange:mint)
  })
 }
}
