// A single axis for face close-ups, inserts and the wide master. Choreography
// is sampled directly from speech events so seeks and camera cuts are safe.
function conversationDirection(shot){
 const d=plan.conversation,now=(shot.at+shot.end)/2
 const turn=d.turns.find(v=>v.a<=now&&now<v.b)
 const view=turn?.role==='device'?'notification':turn?.role||(
   now>=(d.status?.a??noCue)?'reaction':now>=(d.pull?.a??noCue)?'lift':
   now>=(d.pass?.a??noCue)?'handoff':'pair')
 return {space:d.place,location:d.place,venue:d.place==='home kitchen'?d.place:'',
  view,duo:true,night:false,action:shot.action,streak:1,id:shot.item,insert:''}
}
function exchangeVessel(kind,x,y,front){
 layer(x,y,0,1,()=>{
  const crate=kind==='crate',metal=kind==='pot',color=metal?'#ee5a38':crate?'#eda866':'#47b8b5'
  if(!front){
   shadow(1,137,124,17)
   if(crate)rect(-103,-18,206,45,'#814b34',ink,5,5)
   else{
    circ(0,0,105,'#fff0d5',ink,5,26)
    circ(0,2,99,metal?'#754040':teal,ink,3,19)
   }
   return
  }
  if(crate){
   rect(-103,-3,206,138,color,ink,5,4)
   rect(-12,-2,24,135,'#fcd698','#cd8542',2)
   rect(46,46,37,13,ink,null,0,6)
   line([-103,3,-118,35,108,35,103,3],4)
   return
  }
  for(const i of [-1,1]){
   rect(i*106-26,21,52,23,ink,ink,3,10)
   rect(i*112-17,24,34,8,'#667184',null,0,5)
  }
  path([-101,1,'q',0,34,101,1,91,101,'q',88,138,0,138,'q',-88,138,-91,101],color,ink,5)
  path([-89,92,'q',37,137,70,70,83,6,98,4,89,98,'q',86,135,0,135,'q',-84,135,-89,92],metal?'#ba3431':teal,null)
  path([-106,-2,'q',0,35,106,-2,106,10,'q',0,49,-106,10],white,ink,4)
  line([-78,31,-73,79],9,'#ffffff91')
  circ(-71,92,4.5,white)
  for(const i of [-1,1])circ(i*84,35,4,cream,ink,2)
  if(metal){
   circ(0,77,25,cream,ink,3)
   path([-16,76,16,76,'q',12,97,0,96,'q',-12,96,-16,76],orange,ink,2.2)
   for(const i of [-7,0,7])line([i,71,'q',i-5,68,i,61],2.8)
  }
 })
}
function exchangeProp(kind,x,y,a,z){
 layer(x,y,a,z,()=>{
  if(kind==='letter')return envelope(0,0,.74,0)
  if(kind==='cup'){
   rect(7,-14,28,29,cream,ink,4,12)
   rect(13,-9,15,16,teal,null,0,7)
   rect(-21,-19,41,44,cream,ink,4,9)
   circ(-1,-17,20,'#794432',ink,3,6)
   circ(-1,1,7,orange)
   return
  }
  const pepper=kind==='pepper',drink=kind==='bottle'
  path([-18,23,-16,-8,-10,-17,-10,-23,10,-23,10,-17,16,-8,18,23,'q',18,28,11,28,-11,28,'q',-18,28,-18,23],pale,ink,3.6)
  path([-14,23,-13,-7,'q',1,0,13,-9,15,23],pepper?'#825035':drink?'#62bfec':white,null)
  rect(-14,-31,28,13,drink?blue:pepper?'#804624':orange,ink,3.5,5)
  if(!drink)for(const i of [-7,0,7])circ(i,-25,1.7,ink)
  line([-10,-5,-11,16],3.4,'#ffffffc0')
  if(!drink)str(pepper?'胡':'盐',1,17,20,pepper?white:ink,'Mandarin')
 })
}
function emptyWallet(pt,amount){
 layer(...pt,amount*PI-.08,1,()=>{
  rect(-47,-26,90,58,'#96452c',ink,4,9)
  rect(-40,-29,76,19,ink,'#df9763',4,5)
  rect(-49,-17,97,55,'#c06d3a',ink,4,9)
  for(let i=-39;i<=38;i+=10)line([i,29,i+5,29],2,cream)
  rect(17,-3,34,22,tan,ink,3,7)
  circ(27,7,4,lemon,ink,2)
 })
 // A moth, rather than a coin, flies out of an empty wallet.
 const r=go(amount,.72,1)
 if(r>0)fade(1-r**4,()=>layer(pt[0]+75*sin(4*r),pt[1]+25-143*r+32*sin(r*5),.3*sin(25*r),1,()=>{
  for(let i of [-1,1])circ(i*6,-4,6,white,ink,2,4+4*abs(sin(47*r)),i*.55)
  circ(0,1,4,ink)
 }))
}
function accountToast(d,device,alarm,reveal,delta){
 const m=d.money,sta=d.status,open=t>=reveal
 const speak=device.some(v=>v.a<=t&&t<v.b),first=device[0]
 if(t<alarm||!first)return
 const next=device[1]?.a??noCue
 const hide=1-smooth(go(t,first.b+.12,first.b+.38))+smooth(go(t,next-1.87,next-1.56))
 const r=cap(hide)*(1-smooth(go(t,(d.back??noCue)-.78,(d.back??noCue)-.49)))
 if(!r)return
 const pulse=open?sin(PI*go(delta,0,.36)):0
 const dark=open?(sta.negative?'#b63241':'#057469'):ink
 layer(270,87-160*(1-r)+5*pulse,0,(.87+.13*back(go(t,alarm,alarm+.26)))*(1+.1*pulse),()=>{
  rect(-186,-38,372,96,'#17203552',null,0,29)
  rect(-186,-47,372,96,dark,white,4,29)
  layer(-138,0,.15*sin(49*t)*(1-go(t,alarm,alarm+.75)),1,()=>{
   rect(-19,-32,38,65,white,null,0,8)
   rect(-15,-26,30,51,dark,null,0,5)
   circ(0,28,2,dark)
   for(let i=-2;i<=2;i++){
    const h=(speak?5+10*sin(22*t+3*i)**2:3)*(1-abs(i)*.15)
    line([i*5,-h,i*5,h],3,lemon)
   }
  })
  if(!m||t<m.a){
   for(let i=-6;i<=6;i++){
    const h=3+17*(1-abs(i)/8)*abs(sin(t*11+i*1.3))
    line([28+i*15,-h,28+i*15,h],7,lemon)
   }
  }else{
   const f=ease(go(t,m.a,max(m.a+.05,m.whole)))
   const value=Math.round(f*m.value)
   const fraction=m.end!=null&&t>=m.end?'.'+String(m.cents).padStart(2,'0'):''
   if(open)str(sta.label,-64,13,34,white,'Mandarin','center',0,ink,82)
   str((open&&sta.negative?'-':'')+m.currency+value+fraction,open?72:30,18,open?42:52,lemon,'Pop','center',0,ink,open?186:255)
  }
 })
}
function illustrateConversation(){
 const d=plan.conversation,box=d.container,gift=d.pass,stats=currentStats()
 const occupant=box?.actor||'guest',other=occupant==='guest'?'lead':'guest'
 const devices=d.turns.filter(v=>v.role==='device')
 const alarm=d.ring??((devices[0]?.a??noCue)-.35),reveal=d.status?.a??noCue,delta=t-reveal
 const opening=d.poor??noCue,enter=box?.a??noCue,leave=d.back??noCue
 const drop=d.drop?.a??noCue,take=max(gift?.b??noCue,(gift?.a??noCue)+.46)
 const reach=d.pull?.a??noCue,climb=d.climb??reach+.6
 const ramp=(at,len)=>smooth(go(t,at,at+len))
 const held=ramp(reach-.67,.63)*(1-ramp(leave-.71,.45))
 const freeHand=gift&&reach<drop&&take<reach
 const changeOver=freeHand?max(take+.11,reach-1.06):noCue
 const falling=back(go(t,leave-.1,leave+.57))
 const seated=back(go(t,enter-.26,enter+.64))
 const rise=(.39*ramp(reach+.12,.86)+.61*ramp(climb-.43,.88))*(1-falling)
 const hit=d.status?.negative?sin(PI*go(delta,0,.22)):0
 const startSad=d.cry?.a??noCue,wipe=sin(PI*go(t,startSad-.45,startSad+.94))**2
 const joy=(d.money?.whole??noCue),bad=d.status?.negative&&t>=reveal
 const cheer=ramp(joy-.17,.44)*(bad?0:1)
 const turn=d.turns.find(v=>v.a<=t&&t<v.b)
 const single=d.turns.find(v=>v.a-.13<=t&&t<v.b+.24&&['guest','lead'].includes(v.role))
 const closing=d.turns.find(v=>v.a>leave&&['guest','lead'].includes(v.role))
 const again=closing?.a??noCue
 const poverty=opening<noCue&&t<min(enter,gift?.a??noCue,alarm)-.22
 const bothHands=held>.999
 const lookUp=t>=alarm-.12&&t<joy||devices[1]&&t>devices[1].a-1.89&&t<reveal+.77
 const place=d.place
 if(backgrounds.has(setup().plate))encounterSet({place},2*sin(t*.46))
 else if(place==='home kitchen'||place==='cafe')cookhouse(place==='cafe')
 else if(place==='workshop')study(false)
 else lounge()
 if(bad)rect(0,0,540,960,'#12295059')
 // Move between singles and the master on the same side of the action.
 let z=1,fx=270,fy=414
 const seatX=(who)=>who===occupant?392:134
 if(poverty){z=1.68-.12*ramp(opening,1.95);fx=136;fy=362}
 else if(t<enter+.9&&box){z=1.04;fx=273;fy=391}
 else if(single&&t<reach&&t<startSad-.33){
  z=1.66+.08*ramp(single.a,1.28);fx=seatX(single.role)+(single.role===occupant?-32:32);fy=369
 }else if(t>startSad-.33&&t<alarm+.01){
  z=1.56+.04*wipe;fx=seatX(d.cry.actor)+55;fy=355
 }else if(t>=alarm&&t<drop-.11&&t<reach&&t<reveal){
  z=1.01+.084*ramp(alarm,2.6);fy=381
 }else if(t>drop-.1&&t<drop+.84){z=1.29;fx=218;fy=462}
 else if(t>=reach+.55&&t<climb-.43){z=1.13+.062*ramp(reach,2);fx=248;fy=339}
 else if(bad&&delta<1){z=1.1+.054*hit;fy=306}
 else if(lookUp&&t>climb){fy=312}
 else if(bad&&t<leave-.46){
  const who=t<(d.look??reveal+1.63)+.36?other:occupant
  z=1.92+.08*ramp(reveal+1,1.3);fx=who===other?139:395;fy=who===other?330:219
 }else if(t>=again-.22){z=1.14+.061*ramp(again,.91);fx=288;fy=409}
 layer(270+hit*4*sin(84*t),395+hit*4*cos(60*t),0,z,()=>{
  c.translate(-fx,-fy)
  rect(-240,552,1020,530,grad('#ffd694','#b85c43',550,990),ink,4)
  for(let i=0;i<13;i++){
   const y=567+i*33
   line([-165,y,750,y],2,'#ae55383f')
   for(let j=0;j<5;j++){
    const x=(j*137+i*93)%650-49
    line([x,y+9,x+44,y+9,x+58,y+7],2.3,'#a956343e')
   }
  }
  rect(-230,677,1020,19,'#ca7349',ink,4)
  rect(-230,699,1020,481,grad('#b75940','#6e3435',696,920))
  for(let x=-154;x<710;x+=285){
   rect(x,723,266,153,'#ad5639','#773e37',4,14)
   rect(x+10,733,246,132,null,'#cf7545',3,8)
   rect(x+98,785,68,14,'#efa568',ink,3,6)
  }
  if(place==='home kitchen'||place==='cafe'){
   shadow(118,620,94,24)
   circ(115,611,84,cream,ink,4,25)
   circ(115,604,83,white,ink,3,23)
   circ(115,603,58,'#e3e7ed','#87a0b0',3,14)
   circ(115,606,49,white,null,0,10)
   if(t<enter&&opening<noCue)for(const [x,y] of [[104,607],[125,603],[137,606]])circ(x,y,2.5,'#a45c2f')
  }
  const boxY=487+3*sin(PI*seated)
  if(box)exchangeVessel(box.kind,392,boxY,false)
  const wallet=t<min(enter,gift?.a??noCue,alarm)-.2&&opening<noCue
  const shake=sin(28*t)*(1-ramp(alarm-.1,.25))*ramp(startSad-2,.24)
  const close=ramp((gift?.a??noCue)-.18,take-(gift?.a??noCue)+.18)
  const throwIt=d.drop?.throw
  const arc=go(t,drop,drop+.58),settle=go(t,drop+.58,drop+.94)
  const side=gift?.actor===occupant?1:-1
  const into=(x,y)=>[270+side*x,y]
  let point=tweenPoint(into(88,445),[268,390],close,18)
  const owns=t>=take?gift?.to:gift?.actor
  let angle=-side*.16
  const scale=1.16
  if(t>=take){
   const raised=ramp(take,.58),act=['salt','pepper'].includes(gift.kind)?ramp(take+.4,.5)*(1-ramp(alarm,.63)):0
   const lower=ramp(alarm,.54)*(1-ramp(drop-.45,.42))
   point=tweenPoint([268,390],into(-21+7*shake,343+sin(t*4)*4+60*lower+6*shake),raised,26)
   angle=side*(.12+1.86*act+.16*shake)
   if(freeHand){
    point=tweenPoint(point,into(-119,427),ramp(changeOver-.34,.34),4)
    point=tweenPoint(point,into(-208,443),ramp(changeOver,.51),15)
    angle*=1-ramp(changeOver-.34,.34)
   }
   if(t>=drop){
    const landing=into(-48,throwIt?621:599)
    point=tweenPoint(into(-21,343),landing,arc,throwIt?103:0)
    point[1]-=throwIt?21*abs(sin(settle*PI*1.7))*(1-settle):0
    angle=side*(throwIt?.12+arc*(PI*2.5-.12)+.32*sin(2*PI*settle)*(1-settle):.12*(1-arc))
   }
  }
  const showGift=gift&&t>gift.a-.31
  const clasp=[271-17*rise+6*sin(4*t)*rise,405-37*rise+18*hit+5*sin(t*6)*rise]
  const leftY=388+8*sin(3.3*t)-23*cheer+16*rise+14*hit
  const rightY=box?399-104*(1-seated)-104*rise+10*hit:387+6*sin(t*3.4)
  const toss=ramp(drop-.25,.31)*(1-ramp(drop+.06,.53))
  for(const who of [occupant,other]){
   const inside=who===occupant,dir=inside?-1:1
   const x=seatX(who)+(inside?-10*rise:-2*held),y=(inside?rightY:leftY)+13*ramp(again-.31,.4)
   const guest=who==='guest',sz=inside?1.5:1.59
   const speaker=turn?.role===who
   const isCrying=d.cry?.actor===who
   const tears=isCrying?max(ramp(startSad-2.08,.43)*(1-ramp(alarm+.21,.49)),.82*ramp(leave-.2,.53)):0
   const pointBack=ramp(again-.28,.47)*(inside?1:0)
   let face=t<opening?'neutral':'worried',cue=t<opening?0:opening
   if(inside&&t>=enter&&t<alarm){face='worried';cue=enter}
   if(t>=alarm){face='stunned';cue=alarm}
   if(t>=joy){face=t<joy+.44?'o':inside?'smile':'joy';cue=joy}
   if(lookUp&&t>=joy){face='smile';cue=climb}
   if(t>=reveal){face=bad?(delta<1.58?'stunned':'worried'):'joy';cue=reveal}
   if(t>=leave){face=inside?'neutral':'worried';cue=leave}
   if(speaker&&t>=again-.07){face='worried';cue=again}
   let inner=[x+dir*51,y+145],outer=[x-dir*45,y+143]
   if(box&&inside)outer=[463+14*rise,487-67*rise]
   if(!inside&&cheer)outer=tweenPoint(outer,[x-97,y-30+12*sin(t*5)],cheer*(1-ramp(climb-.27,.6)))
   if(wallet&&!inside){
    inner=[206,416+sin(t*17)*6+96*ramp(enter-.68,.42)]
    outer=[69,409+14*sin(3.7*t)]
   }
   if(isCrying&&wipe>0)outer=tweenPoint(outer,[x-11+10*sin(23*t),y-57],wipe,22)
   if(showGift){
    const give=ramp(gift.a-.31,.32)*(1-ramp(take+.12,.39))
    const receive=ramp(take-.48,.46)*(1-ramp(drop,.54))
    const hand=gift.actor===who?give:receive
    const target=t<take?[point[0]-dir*16,point[1]+11]:[point[0]-dir*14,point[1]+11]
    if(gift.actor===who&&t>=take)target.splice(0,2,268-dir*16,401)
    if(gift.to===who&&t>=drop)target.splice(0,2,270-side*21-dir*14,y-49*toss)
    if(gift.to===who&&freeHand){
     const crossing=into(-119,427)
     const handoff=[crossing[0]-dir*14,crossing[1]+11]
     inner=tweenPoint(inner,t>=changeOver?handoff:target,hand*(1-ramp(changeOver,.32)),17)
     outer=tweenPoint(outer,t>=changeOver?target:handoff,ramp(changeOver-.36,.36),18)
    }else inner=tweenPoint(inner,target,hand,17)
   }
   if(held)inner=tweenPoint(inner,clasp,held,15)
   if(pointBack)inner=tweenPoint(inner,[248,496],pointBack,32)
   const gaze=lookUp?dir*.51:dir*(pointBack?.99:.77)
   const down=lookUp?-.78:wallet?.6:pointBack||t>again?.76:rise*(inside?.68:-.65)
   outer=[...outer,dir]
   const targets=inside?[inner,outer]:[outer,inner]
   const angle=(bad?.04:cheer?-.09:.04)*dir+.027*sin(t*3.2)+(speaker?.065*sin(13*t):0)
   const lean=dir*(held*2+(speaker?3:0)-hit*7+pointBack*8)
   let j
   clip(-180,0,900,inside&&box?boxY+20:554,()=>{
     j=memoirActor({x,y,z:sz,guest,face,cue,look:gaze,angle,down,targets,lean,
       front:true,capRight:!inside,facing:1,tears,talk:speaker,seated:true})
   })
   if(inside&&box){
    exchangeVessel(box.kind,392,boxY,true)
    // A bent knee leads the climb. Draw the shin over the lip only after
    // it clears the opening. The other leg stays inside the vessel.
    if(rise>.03){
     const k=go(rise,0,1),hip=j[1]
     const knee=[x-44,boxY-12-60*k],foot=[x-78,boxY-2+52*k]
     clip(190,0,310,boxY+15,()=>line([...hip,...knee],12))
     line([...knee,...foot],12)
     layer(...foot,.15,1,()=>{
      rect(-22,-4,31,15,accent(guest)[0],ink,4,7)
      line([-17,6,2,6],2.7,white)
     })
    }
   }
   // The near arm crosses the object, and may also cover a cheek.
   if(wipe&&isCrying)line([...j[3],...j[4]],11)
   if(wallet&&!inside)emptyWallet(inner,smooth(go(t,opening-.02,opening+1.67)))
   const grip=(target,opposite=false)=>{
    const p=projected(...target),w=roleJoints.get(who)[inside!==opposite?4:6]
    stats.handFrames++
    stats.maxGripError=max(stats.maxGripError,Math.hypot(w[0]-p[0],w[1]-p[1]))
   }
   if(held>.999)grip(clasp)
   if(showGift&&who===owns&&t>=gift.a+.02&&t<drop)grip([point[0]-dir*(t<take?16:14),point[1]+11],t>=changeOver)
   if(inside&&pointBack>.6)line([...inner,inner[0]-7,inner[1]+14],7)
  }
  if(showGift){
   const pop=back(go(t,gift.a-.31,gift.a-.06))
   exchangeProp(gift.kind,...point,angle,scale*pop)
   if(t<drop){
    const a=owns===occupant?1:-1
    handFront([point[0]+a*(t<take?16:14),point[1]+11],a*.5,1.15)
    if(['salt','pepper'].includes(gift.kind)&&abs(angle)>1.15){
     for(let i=0;i<13;i++){
      const r=(t*2.7+i*.15)%1
      circ(point[0]+side*(36+42*r)+sin(i*3)*11,point[1]+16+110*r*r,2.1,gift.kind==='salt'?white:ink,ink,.6)
     }
    }
   }
  }
  if(bothHands){
   circ(...clasp,12,ink)
   handFront(clasp,.08,1.35)
   line([clasp[0]-5,clasp[1]+4,clasp[0]+3,clasp[1]-5],3,cream)
   if(t<reach+.26)burst(...clasp,7,22,14,0,lemon)
  }
  if(t>joy&&t<joy+1.73)for(const [x,y] of [[44,261],[230,291],[316,243],[469,363]])
   spark(x,y,9+6*sin(t*7+x),lemon,.25)
  if(t>=again&&d.drop){
   circ(...point,48,'#fff49233',null,0,36)
   burst(...point,5,43,20+5*sin(t*9),PI*1.08,'#bd502c',PI*.83,8)
   burst(...point,5,43,20+5*sin(t*9),PI*1.08,lemon,PI*.83,4)
  }
 })
 accountToast(d,devices,alarm,reveal,delta)
 if(hit)fade(.25*hit,()=>bg('#ff6674'))
 rect(0,652,540,310,grad('#24223800','#2422388c',657,891))
}
