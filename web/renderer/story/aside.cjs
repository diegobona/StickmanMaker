// Two-sided reaction staging. Local camera choices never change a prop's
// existence, the state of the barrier or who is actually speaking.
function asideDirection(shot){
 const d=plan.pov,view=shot.camera
 const inside=d.gate!=null&&shot.at>=d.gate-.82&&shot.performer!=='guest'
 const place=inside?'basement room':d.place
 return {space:place,location:place,venue:place,night:false,view,duo:true,action:shot.action,
  id:shot.item,mainGuest:shot.performer==='guest',streak:1,insert:view==='detail'?d.prop:''}
}
function asideSet(d,pan=0){
 const key=setup().plate
 if(backgrounds.has(key))portraitPlate(key,pan,1.09)
 else if(!d.tense)lounge()
 else{
  bg(grad('#2a374e','#cedddd',100,610))
  for(let i=0;i<11;i++)line([0,67*i,550,67*i],2,'#28385c44')
  rect(0,558,550,480,grad('#566781','#23375a',559,1020))
  rect(0,547,550,12,'#264365')
  for(const x of [43,479])rect(x,0,17,558,'#334768',ink,3)
  rect(140,0,255,125,'#f5d59b',ink,6,4)
  for(let k=1;k<4;k++)rect(139+64*k,0,5,124,ink)
 }
 const cold=setup().space==='basement room'
 rect(-140,-170,820,1320,cold?'#13285632':'#87273512')
 haloAt(cold?173:347,375,325,cold?'148,225,255':'255,225,168',.37)
 for(let k=0;k<19;k++)circ((83*k+t*6)%603-24,(307*k+1200-t*11)%933,1.5+.68*sin(t*3+k),'#fff4c479')
}
function asidePacket(kind,x,y,z,angle,check=true){
 layer(x,y,angle,z,()=>{
  if(kind==='book'){
   rect(-48,-59,96,122,'#793474',ink,4,6)
   rect(-43,-55,90,114,cream,ink,2,5)
   rect(-47,-61,92,112,'#9543a7',ink,4,5)
   rect(-36,-58,5,107,'#d49ee7')
   circ(4,-15,26,'#ffe17c');spark(6,-17,16,white)
   line([-18,25,27,25],4,cream);line([-10,34,21,34],2,cream)
  }else if(kind==='drink'){
   rect(-36,-58,72,120,'#ff543a',ink,4,11)
   rect(-32,-61,64,9,'#d6e6f7',ink,3,4)
   rect(-32,52,64,9,'#d6e6f7',ink,3,4)
   path([-35,-3,35,-31,35,-6,-35,25],white,null)
   line([-23,-43,-23,-20],4,'#ffb6a1')
   circ(3,-4,17,'#f8ca37',ink,2)
   spark(3,-5,12,white)
  }else{
   const chips=kind==='crisps'
   const col=chips?'#ff492e':'#316def',side=chips?'#b81c34':'#273988'
   path([-56,-67,56,-67,49,-48,'q',61,-7,49,47,55,67,-56,67,-49,45,'q',-59,3,-50,-47],col,ink,4)
   path([31,-59,49,-52,'q',58,0,47,48,49,61,29,55,'q',51,-6,31,-59],side,null)
   path([-51,6,'q',0,-33,52,-15,49,41,'q',6,62,-50,37],lemon,null)
   for(const k of [-1,1]){
    rect(-55,k*62-5,110,10,side,ink,2.4,1)
    for(let i=-48;i<53;i+=7)line([i,k*59,i,k*65],1.4,'#fff2c79a')
    line([-48,k*53,-35,k*43],2.5,side)
    line([46,k*54,38,k*41],2.5,side)
   }
   layer(0,-21,-.105,1,()=>{
    circ(0,-7,44,cream,ink,2.6,20)
    str(chips?'薯片':'饼干',0,2,25,side,'Mandarin')
   })
   for(let k=-1;k<2;k++)layer(k*22,20-abs(k)*7,k*.6+.3,1,()=>{
    circ(0,0,17,chips?'#ffbe29':'#ca7836','#8c4820',2.5,chips?21:17)
    circ(-1,-2,14,chips?'#ffe58f':'#efa755',null,0,chips?18:14)
    if(chips)for(let a=-8;a<=8;a+=5)line([a,-12,'q',a-6,0,a,12],1.7,'#eea435')
    else for(let a=0;a<5;a++)circ(9*cos(a*2.4),9*sin(a*2.4),2,'#692d22')
   })
   line([-42,-40,-44,-25],4,'#ffdbbf')
  }
 })
 if(check)sampleObject(x,y,y+74*z)
}
function asideBars(x,y,w,h){
 rect(x-16,y-3,w+32,21,'#27394f',ink,5,2)
 for(let i=0;i<=4;i++){
  const k=x+i*w/4
  rect(k-9,y+7,18,h,'#445269',ink,4,4)
  rect(k-6,y+8,4,h-1,'#95bfc8')
  rect(k+1,y+8,5,h-1,'#33425a')
 }
 for(let k of [y+31,y+h-28]){
  rect(x-14,k,w+28,23,'#536983',ink,4,3)
  line([x-10,k+4,x+w+9,k+4],2.6,'#a2bed2')
  for(let i=0;i<=4;i++)circ(x+i*w/4,k+12,3.5,'#c2dce7',ink,1.5)
 }
}
function asideLatch(x,y,z,arrival){
 const slide=rampAt(arrival+.57,.17)
 layer(x,y,0,z,()=>{
  for(const xx of [-80,36]){
   rect(xx,-38,xx<0?97:45,76,'#4e6075',ink,5,6)
   for(const px of [xx+9,xx+(xx<0?88:36)])for(const py of [27,-27])circ(px,py,3.2,'#94aec3',ink,1.4)
  }
  rect(-79,-10,95+slide*52,21,grad('#ceeafa','#647692',-10,9),ink,3.6,5)
  for(const a of [-70,-10,41]){
   rect(a,-15,19,30,'#687b89',ink,3,5)
   rect(a+3,-11,12,4,'#bad1df')
  }
  const k=-39+slide*51
  line([k,0,k,23],10);line([k,0,k,23],5,'#c3ddec')
  circ(k,24,8,orange,ink,3)
  circ(56,-26,5,slide>.88?'#ff4f3c':'#6cffba',ink,1.7)
  fade(1-go(t,arrival+.8,arrival+1.13),()=>{if(slide>.86)spark(66,-27,11,lemon,1.2)})
 })
}
function asideFrame(z=1){
 for(const side of [-1,1]){
  const x=270+side*228*z
  rect(x-18,-85,36,1190,'#24334b',ink,5,6)
  rect(x-10,-70,6,1140,'#7299ad')
  for(let y=44;y<925;y+=155)circ(x+4,y,5,'#637890',ink,2)
 }
}
function asideGate(d,macro){
 const a=d.gate
 const pos=1-rampAt(a-.43,.42)
 const jolt=t>a?sin((t-a)*49)*Math.exp(-12*(t-a))*9:0
 displayLens(macro?2.49+.28*u:1.02+.042*u,macro?425:270,macro?485:411,()=>{
  asideSet(d)
  if(!macro)familyPose('lead',207,1.29,{face:'worried',lean:-6,down:.34,left:[171,429],right:[251,413],closed:t>a&&t<a+.15})
  rect(-50,645,650,337,'#20385888')
  const x=34-pos*506+jolt
  asideBars(x,75,450,613)
  asideLatch(x+390,477,1.04,a)
  if(!macro){
   fade(1-go(t,a,a+.37),()=>{if(t>=a)burst(477,252,5,42,56,-2.48,lemon,1.65,5)})
   if(pos)for(let k=0;k<6;k++)line([x+263,160+74*k,x+412,160+74*k],3,'#fffae76e')
  }
  asideFrame()
 })
}
function asideFlares(x,y,size,amount,col=white){
 fade(amount,()=>{
  for(let i=0;i<21;i++){
   const a=i*2.4,r=size+(i%4)*12+18*sin(t*8+i)
   line([x+r*cos(a),y+r*sin(a),x+(r+116)*cos(a),y+(r+116)*sin(a)],i%3?3:7,col)
  }
 })
}
function asideOpen(d){
 const pull=d.pull!=null?rampAt(d.pull-.13,.49):0
 const x=113+61*pull,y=641,z=1.49
 const dip=sin(PI*pull)
 const grab=[x+12,y-z*212+9*dip]
 displayLens(1.04+.12*u,256+18*u,415-14*u,()=>{
  asideSet(d,7*u)
  const hand=d.pull!=null?tweenPoint([330,425],grab,rampAt(d.pull-.16,.25),30):null
  familyPose('guest',394,1.59,{face:d.tense?'focused':'smile',look:-.82,lean:-10-14*dip,left:hand,
   angle:-.09+.09*pull,right:[468,390],floor:y})
  familyPose('lead',x,z,{face:d.tense?'stunned':'neutral',lean:6*dip,look:.82,angle:.18*dip-.06,
    drop:9*dip,walk:.47*dip,phase:u*8,left:[x-76,454-89*pull],right:[x+56,475-57*pull],floor:y})
  if(hand){
   fixtureGrip('guest',4,hand)
   povPalm(hand,'guest',-1.21,.88)
   fade(dip,()=>burst(95,259,4,50,34,-2.67,lemon,1.3,5))
  }
 })
}
function asidePrice(d){
 if(!d.amount)return
 const v=t-d.amount.at
 if(v<-.12||v>1.65)return
 const z=rampAt(d.amount.at-.12,.17)*(1+.16*sin(PI*go(v,0,.28)))
 if(z<.02)return
 fade(1-go(v,1.37,1.65),()=>layer(245,572,-.077,z,()=>{
  for(const k of [-1,1])rect(-162+k*14,-53+k*8,324,106,'#53ab88',ink,5,9)
  rect(-162,-53,324,106,'#b3efb6',ink,6,9)
  rect(-150,-43,300,86,'#d4fac3','#48a278',3,6)
  circ(0,0,40,'#abebaa')
  for(const k of [-1,1])circ(k*128,0,10,'#48a278')
  str(d.amount.label,0,23,63,ink,'Mandarin','center',0,ink,226)
 }))
}

function asideReveal(d){
 const p=smooth(go(u,.02,.82))
 asideSet(d,-11*p)
 rect(0,0,540,960,'#1a214e80')
 haloAt(269,462,321,'255,213,102',.74)
 asideFlares(270,411,208,.52,'#fff6aa')
 rect(0,617,540,345,'#8f4b40',ink,6,3)
 rect(0,598,540,48,'#d89151',ink,6,4)
 line([0,609,540,609],4,'#ffce93')
 shadow(266,603,152,20)
 const z=1.6+.83*p
 asidePacket(d.prop,270,596-66*z,z,-.14+.09*p)
 for(let i=0;i<7;i++){
  const a=2.41*i
  spark(272+176*cos(a),394+211*sin(a),13+6*sin(9*t+i),i%2?cream:lemon,a+t)
 }
}
function asideCalendar(day){
 const a=t-day.at
 if(a<-.18)return
 const f=smooth(go(a,-.18,.06))
 if(f<.01)return
 layer(163,309-22*f,-.12+.045*sin(7*a),.80*f*(1+.10*sin(PI*go(a,0,.32))),()=>{
  rect(-49,-60,98,112,'#d3dded',ink,5,9)
  rect(-49,-66,98,109,cream,ink,5,9)
  rect(-49,-66,98,29,orange,ink,4,6)
  for(const k of [-26,26])line([k,-73,k,-55],7)
  str(day.label,0,-3,31,ink,'Mandarin')
  if(day.night){
   circ(0,18,15,'#3d457e')
   circ(0,18,11,lemon)
   circ(5,12,9,'#3d457e')
   spark(20,11,6,lemon)
  }else burst(0,19,10,9,6,0,orange,TAU,3)
 })
}
function asideClose(d,view){
 const g=setup().mainGuest,who=g?'guest':'lead',inside=d.gate!=null&&!g&&t>=d.gate
 const turn=d.turns.find(v=>v.role===who&&v.a<q.end&&v.b>q.at)
 const onset=turn?.a??q.at
 const pleasant=d.emotion==='smile'
 const during=view==='private'||view==='wish'
 const think=plan.thoughts[0].a,hasItem=!!d.prop&&t>=d.reveal
 const up=rampAt(q.at,.33)
 const flinch=view==='flinch',notify=view==='notice',offer=view==='indicate',ask=view==='doubleTake'
 const stumble=view==='recover',excuse=view==='coverUp',reply=view==='reply'
 const glance=excuse&&hasItem&&pleasant&&t>(turn?.b??noCue)+.07
 const tremble=flinch||excuse&&turn?.mood==='worried'&&!glance
 const twinge=sin(PI*go(t,onset-.12,onset+.28))
 const mood=turn?.mood??(d.tense?(g?'focused':'worried'):'neutral')
 const face=glance?'smile':ask?'stunned':stumble?'stunned':tremble?'scared':during?d.emotion:
  notify?(t>think-.23?d.emotion:'stunned'):mood
 const z=1.51,neck=660-216*z
 const phase=t*43,unease=sin(phase)*(tremble?4.1:stumble?1.4:0)
 const look=g?-.64:glance||notify&&hasItem?.88:during?.21:stumble?-.18+.93*up:.67
 const down=glance||notify&&hasItem?.74:offer?.53:ask?-.09:flinch?.22:during?-.23:0
 const tilt=ask?-.2*up:stumble?.13-.23*up:offer?-.09:reply?-.16+.24*u:glance?.18:notify?.15:-.02
 const lean=unease+(ask?-18*up:reply?16:excuse?-14:offer?-11:8*twinge)
 const x=offer?328:ask?288:notify?226:270
 const focus=ask?2.11+.34*up:offer?1.44+.16*u:reply?1.54+.29*u:
    flinch?2.03+.24*u:stumble?2.14+.11*up:excuse?1.46+.23*twinge:
    during?2.06+.16*u:notify?1.38+.62*up:view==='listen'?1.09+.21*u:1.79+.17*u
 const target=offer?276:x+lean*.4
 const worldY=mix(337,280,smooth(go(focus,1.51,2.16)))
 const mark=[x+lean*.4,neck-72]
 displayLens(focus,target,view==='listen'?414:worldY,()=>{
  asideSet(d,6*sin(u*PI))
  if(during){
   rect(-80,-122,700,1250,pleasant?'#ffb54469':'#28195084')
   haloAt(x,254,204,pleasant?'255,238,153':'78,95,173',.81)
   asideFlares(x,276,98,.45,pleasant?cream:'#abb0ef')
  }
  if(tremble||stumble)asideFlares(x,281,122,.54,'#fff8c9')
  if(inside)asideFrame(.94)
  const lhs=[x-53,neck+98],rhs=[x+58,neck+91]
  let left=lhs,right=rhs,lp='',rp=''
  const closeToFace=(side,raise)=>[x+lean+side*71,neck+79-raise*106+unease*1.6]
  if(g&&!ask&&!offer&&d.point!==null&&t>d.point&&d.reveal!==null&&t<d.reveal){
   left=[x-110,neck+19+5*sin(7*t)]
   right=[x+67,neck+46]
   lp='point'
  }else if(offer){
   left=tweenPoint([x-68,neck+77],[x-147,neck+28],up,24);lp='point'
   right=[x+56,neck+82]
  }else if(g&&!ask){
   left=tweenPoint([x-70,neck+56],[x-92,neck-7],rampAt(onset-.34,.36),16)
   lp=d.tense?'point':'grip'
   right=[x+54,neck+90]
  }else if(tremble||flinch){
   const raise=excuse?rampAt(q.at-.08,.24):.44+.11*sin(phase)
   left=closeToFace(-1,raise);right=closeToFace(1,raise);lp=rp='grip'
  }else if(stumble){
   right=tweenPoint(rhs,[x+lean+18,neck-40],up,8);rp='grip'
   left=closeToFace(-1,.41)
  }else if(during){
   left=[x-36,neck+20-5*sin(t*10)]
   right=[x+19,neck+22-5*sin(t*10)]
  }else if(reply){
   left=tweenPoint(lhs,[x-115,neck+12],up,17);right=tweenPoint(rhs,[x+120,neck+8],up,9)
  }else if(ask){
   left=tweenPoint(lhs,[x-49,neck+5],up);right=[x+42,neck+56]
  }
  const hold=inside&&excuse
  if(hold){
   const y=neck+14+sin(t*11)*4
   left=[x-99,y];right=[x+99,y+7];lp=rp='grip'
  }
  const j=familyPose(who,x,z,{floor:660,face,look,down,left,right,lean,angle:tilt+.044*twinge+
   (tremble?.035*sin(phase):.033*sin(t*5)),drop:3*sin(6*t)-5*twinge,closed:stumble&&u<.1,
   sweat:stumble||tremble,sparkle:during&&pleasant&&hasItem,holdEyes:ask||stumble||during,
   alarm:tremble||stumble||ask||g&&d.tense,
   cue:q.at-.26})
  if(inside&&(excuse||view==='listen')){
   for(const k of [-1,1]){
    const px=x+k*(excuse?99:153)
    rect(px-9,-65,18,1080,'#435673',ink,4,3)
    line([px-5,0,px-5,890],3,'#a6bfd3')
    if(hold)fixtureGrip('lead',k<0?4:6,[px,k<0?left[1]:right[1]])
   }
  }
  if(stumble)line([...j[5],...j[6]],7.5*z)
  if(reply&&turn?.weekday)asideCalendar(turn.weekday)
  if(lp)povPalm(left,who,lp==='point'?(offer||left[1]>neck?-1.96:-.45):-.4,.82,lp)
  if(rp)povPalm(right,who,stumble?-.67:.32,.84,rp)
  if(ask)fade(up,()=>layer(x+65,209,.2*up,1,()=>str('?',0,0,53,lemon,'Pop','center',5,ink)))
  if(glance)spark(x+75,257,9+sin(t*8),lemon,.13)
  if(stumble||flinch){
   for(let i=0;i<3;i++)line([x+77+i*8,223+i*18,x+92+i*9,206+i*20],4,cream)
  }
  if(during&&pleasant)for(let i=0;i<6;i++){
   const a=i*2.4; spark(mark[0]+99*cos(a),mark[1]+97*sin(a),8+3*sin(t*8+i),cream,t)
  }
  if(offer)fade(up,()=>burst(left[0]-24,left[1]+11,3,16,18,2.1,lemon,1.03,3))
 })
 if(g)asidePrice(d)
 if(notify&&hasItem){
  const f=1-smooth(go(u,.42,.99))
  fade(f,()=>{
   rect(339,628,245,266,'#965339',ink,6,2)
   rect(329,620,258,31,'#cb8850',ink,6,3)
   line([350,632,540,632],4,'#ffdc7d')
   shadow(446,620,77,8)
   asidePacket(d.prop,439,540,1.18,.065)
  })
 }
}
function asideWish(d){
 const good=d.emotion==='smile'
 const tone=good?'#ffb048':'#67589e'
 bg(grad(tone,good?'#fff4bc':'#adcceb',0,821))
 haloAt(270,369,344,'255,253,211',.79)
 dots(0,0,540,960,'#ffffef55',20,3)
 asideFlares(270,405,174,.5,'#fffce9')
 const z=1+.08*ease(u)
 displayLens(z,270,401,()=>{
  const x=d.prop?203:270
  const y=644
  const point=[373,422-11*sin(5*t)]
  const grip=d.prop?[point[0]-39,point[1]+28]:[x+85,388]
  familyPose('lead',x,1.56,{floor:y,face:d.emotion,look:d.prop?.77:0,down:.33,angle:good?.11:-.16,closed:good,
    left:[x-106,327+16*sin(t*6)],right:grip,dream:true})
  if(d.prop){
   asidePacket(d.prop,...point,1.36,.12)
   fixtureGrip('lead',6,grip);povPalm(grip,'lead',1.76,1.11)
  }
  for(let i=0;i<9;i++){
   const a=i*2.4
   spark(264+194*cos(a),383+239*sin(a),15+8*sin(t*7+i),i%3?white:lemon,a+t)
  }
 })
}
function illustrateAside(){
 const d=plan.pov,view=setup().view,s=currentStats()
 s.cameraFrames=(s.cameraFrames||0)+1
 if(plan.thoughts.some(v=>v.a<=t&&t<v.b))s.innerFrames=(s.innerFrames||0)+1
 if(view==='pair')asideOpen(d)
 else if(view==='barrier'||view==='bolt')asideGate(d,view==='bolt')
 else if(view==='detail')asideReveal(d)
 else if(view==='wish')asideWish(d)
 else asideClose(d,view)
 rect(0,632,540,350,grad('#13142d00','#151b3ece',633,906))
}
