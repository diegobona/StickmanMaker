// Tabletop coverage. Screen coordinates use a 540 x 960 stage, rendered at 2x.
// The presenter owns the object in both eyelines. A reverse cut exposes the
// back of the same card, not a second card in the student's hands.
function povDirection(shot){
 if(plan.pov.mode==='hatch')return hatchDirection(shot)
 if(plan.pov.mode==='gaits')return gaitDirection(shot)
 if(plan.pov.mode==='aside')return asideDirection(shot)
 if(plan.pov.mode==='reflection')return reflectionDirection(shot)
 if(plan.pov.mode==='portrait')return portraitDirection(shot)
 const d=plan.pov,view=shot.camera
 let room=d.place
 if(room==='classroom'){
  if(view==='pair'||view==='reaction')room='classroom windows'
  if(view==='reverse')room='classroom rear'
 }
 return {space:d.place,location:room,venue:Object.hasOwn(extraLocations,room)?room:'',
  view,duo:true,night:false,action:shot.action,id:shot.item,streak:1,
  insert:view==='overhead'?shot.item:'',mainGuest:shot.performer==='guest'}
}
const isPaper=k=>['read','cord','blank','complete'].includes(k)
function povRoom(dx=0){
 const view=setup(),image=backgrounds.get(view.plate)
 if(image){
  const z=['pair','reaction'].includes(view.view)?1.04:1.21
  c.drawImage(image,270-270*z+dx,355-355*z,540*z,960*z)
 }else displaySet(view.space==='classroom'?'classroom':view.space,dx)
 rect(-35,-80,610,1150,'#fff1cf28')
 haloAt(264,337,300,'255,246,217',.34)
 for(let i=0;i<16;i++){
  const x=(76*i+t*7)%580-20,y=55+i*31+sin(t*.86+i)*26
  circ(x,y,1.6+sin(1.6*t+i),'#fffef3aa')
 }
}
function povWood(y,h,top=false){
 rect(-55,y,650,h,grad('#ffde99','#e59954',y,y+h))
 for(let i=0;i<64;i++){
  const x=i*139%657-91,b=y+7+i*h/64
  line([x,b,'q',x+57,b-2,x+136,b+.7],1.5,i%3?'#d4783e45':'#fff5c98f')
 }
 for(let v=y+71;v<y+h;v+=top?190:129){
  line([-55,v,613,v],1.4,'#b6693945')
  line([-55,v+2,613,v+2],1.5,'#fff2b85c')
 }
 if(!top){
  line([-35,y,590,y],4)
  line([-35,y+5,590,y+5],4,'#fff5d9')
  for(const x of [-315,-138,38,214,392])path([x,y+9,x+104,y+9,x+337,y+h,x+232,y+h],'#fffcdf39',null,0)
 }
}
function pencilAt(x,y,z,angle){
 layer(x,y,angle,z,()=>{
  rect(-10,-104,20,174,lemon,ink,3,3)
  rect(2,-102,6,164,'#ed942e')
  line([-5,-89,-5,57],3,'#fff4c6')
  rect(-10,66,20,30,'#ff8480',ink,3,5)
  rect(-11,58,22,14,pale,ink,3,1)
  path([-10,-101,0,-137,10,-101],cream,ink,3)
  path([-3,-124,0,-137,3,-124],ink,ink,2)
 })
}
function povNotebook(x,y,ang,z){
 layer(x,y,ang,z,()=>{
  rect(-133,-86,265,212,'#7c412f36',null,0,16)
  rect(-132,-96,264,210,'#339f9a',ink,4,12)
  rect(-122,-93,244,196,white,ink,3,9)
  for(let i=0;i<7;i++)line([-107,-56+i*22,108,-56+i*22],1.5,'#badce2')
  line([-78,-80,-78,95],1.4,'#ffac91')
  for(let i=0;i<10;i++){
   const k=i*23-102
   circ(k,-80,4,ink)
   line([k,-101,k,-79],5)
  }
 })
}
function tangleAt(){
 // Crossings are stroked in drawing order, keeping individual strands distinct.
 const strands=[
  [-91,48,'c',-66,12,-95,-42,-30,-36,'c',79,-26,82,74,8,57,'c',-42,44,-25,-53,53,-32,'q',84,-18,89,19],
  [-62,-19,'c',-84,61,72,22,35,-27,'c',-15,-88,-58,24,-18,42,'c',20,71,91,28,66,-8],
  [-48,47,'c',-97,7,24,-59,48,-9,'c',69,41,-55,62,-55,-4,'c',-58,-58,3,-48,17,-7,'q',37,34,-5,26],
  [14,47,'c',-51,62,-34,-12,-9,-29,'c',63,-78,94,2,55,33,'q',4,54,-14,5]
 ]
 for(const [n,a] of strands.entries()){
  line(a,13,'#683522');line(a,8,n%2?'#ff9940':'#ff793c');line(a,2,'#ffe38c')
 }
}
function studyCard(v,front){
 // Width 250, height 204. No font is rasterized by the background model.
 rect(-125,-102,250,204,front?white:'#236282',ink,5,15)
 if(!front){
  rect(-113,-90,226,180,null,'#84ded2',3,10)
  for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++)
   layer(i*43,j*32,PI/4,1,()=>rect(-4,-4,8,8,'#8edbd085',null,0,1))
  circ(0,0,53,'#184963',mint,4)
  str('?',0,28,82,lemon)
  return
 }
 if(v.kind==='blank'){
  path([92,101,124,68,124,94,117,101],pale,ink,2.7)
  return
 }
 rect(-113,-90,226,180,null,'#38a89d',3.7,9)
 for(const k of [-1,1]){
  layer(98*k,-74,PI/4,1,()=>rect(-6,-6,12,12,lemon,ink,1.8,1))
 }
 if(v.kind==='cord')return tangleAt()
 if(v.kind==='read'){
  const word=v.printed,rows=word.length<=4?[word]:[word.slice(0,Math.ceil(word.length/2)),word.slice(Math.ceil(word.length/2))]
  for(const [n,r] of rows.entries()){
   const y=rows.length===1?21:2+n*59-12
   const size=min(71,201/r.length,rows.length===2?50:80)
   line([-98,y+15,98,y+15],2.6,'#ffc964')
   str(r,0,y,size,ink,'Mandarin','center',0,ink,205)
  }
 }else if(v.kind==='complete'){
  const count=v.printed.length+1,cols=count===4?2:count
  const size=cols===2&&count===4?69:min(70,206/cols-4)
  for(let i=0;i<count;i++){
   const x=(i%cols-(cols-1)/2)*(size+7),y=(floor(i/cols)-(count>cols?.5:0))*(size+7)
   const gap=i===count-1,show=t>=v.fill
   rect(x-size/2,y-size/2,size,size,gap?(show?'#d1f5dc':'#ffebce'):'#f0f6ee',gap?(show?teal:orange):'#a3cec4',gap?3:1.5,7)
   const label=gap?(show?v.reply:'？'):v.printed[i]
   const punch=gap&&show?1+.22*sin(PI*go(t,v.fill,v.fill+.35)):1
   str(label,x,y+size*.29,size*.81*punch,gap?(show?teal:rust):ink,'Mandarin')
  }
 }
}
function studyProp(v,x,y,z,angle,front,turn=0){
 layer(x,y,angle,z,()=>{
  if(isPaper(v.kind)){
   const ratio=cos(PI*turn)
   c.scale(max(.025,abs(ratio)),1)
   studyCard(v,ratio<0?!front:front)
  }else if(v.kind==='bat'){
   path([-10,79,-12,13,'q',-27,-38,-24,-137,'c',-22,-161,22,-161,24,-137,
    'q',27,-54,13,10,10,79],grad('#ffe8b0','#dd8848',-146,21),ink,5)
   line([-13,-128,-14,-67,-10,-21],5,'#fff2cb')
   line([8,-113,12,-51,7,-13],2,'#b76933')
   rect(-23,-88,46,13,orange,ink,2,2)
   rect(-21,-70,42,7,cream,ink,1.8,2)
   rect(-12,22,24,71,teal,ink,4,4)
   for(let i=0;i<5;i++)line([-9,26+i*12,9,36+i*12],2,pale)
   rect(-18,86,36,13,orange,ink,4,6)
  }else if(v.kind==='pencil')pencilAt(0,0,1.14,0)
  else if(v.kind==='apple'){
   line([0,-37,8,-81],8,'#653720')
   circ(28,-67,26,'#74b94c',ink,4,11,-.36)
   path([0,-44,'c',-80,-83,-94,18,-40,57,'q',-26,70,0,59,'c',63,89,94,-87,0,-44],orange,ink,5)
   circ(-36,-17,10,cream,null,0,15,.52)
  }else if(v.kind==='key'){
   rect(-9,-12,18,113,lemon,ink,5,2)
   rect(1,57,26,13,lemon,ink,3,3);rect(1,83,34,16,lemon,ink,3,3)
   circ(0,-42,42,lemon,ink,5);circ(0,-42,18,cream,ink,4)
  }else if(v.kind==='clock')clock(0,0,1.46,0)
 })
}
function povPalm(point,role,angle=0,z=1,gesture='grip'){
 const [color]=accent(role==='guest')
 layer(...point,angle,z,()=>{
  circ(0,0,13,ink)
  for(let k=-1;k<=1;k++)line([k*7,-1,k*8,k===1&&gesture==='point'?-39:-12+2*abs(k)],8)
  if(gesture==='thumb')line([-8,-4,-14,-16,-11,-33],10)
  else line([-5,4,-16,-4],8)
  rect(-14,7,28,10,color,ink,3,4)
  line([-9,11,1,11],1.7,'#ffffffad')
 })
}
function povCup(x,y,z){
 layer(x,y,0,z,()=>{
  shadow(7,4,46,7)
  rect(4,-52,43,39,pale,ink,4,13)
  rect(24,-43,15,21,tan,ink,3,7)
  rect(-29,-64,58,64,white,ink,4,11)
  circ(0,-61,29,'#bde6e8',ink,4,9)
  circ(1,-59,23,'#a05a36',null,0,5)
  rect(-26,-29,52,10,mint)
 })
}
function povDeck(x,y,z,n){
 layer(x,y,-.028,z,()=>{
  shadow(8,16,89,10)
  for(let i=0;i<max(2,8-n);i++){
   const h=-i*5
   rect(-73,h-10,146,23,white,ink,2.1,3)
   path([-73,h-8,-58,h-36,56,h-36,73,h-8],i<7-n?'#eef5ef':'#287497',ink,2.4)
  }
 })
}
// Solve both arms to world-space grips before projection. The desk cuts off
// the seated lower body. Redraw the wrists over the held object after it turns.
function povSeated(role,x,y,z,face,look,down,lean,angle,talk,cue,targets,options={}){
 const j=leadPose(x,638,z),guest=role==='guest'
 const neck=[x+lean,y+sin(t*4.7)*1.8]
 j[2]=neck;j[0]=[neck[0]+lean*.21,neck[1]-45*z];j[1]=[x,y+84*z]
 // The real seated knees are below the front edge of the desk. Never
 // inherit the raised knees of a standing motion library pose.
 for(const k of [7,9]){
  const side=k===7?-1:1
  j[k]=[x+side*26*z,y+145*z]
  j[k+1]=[x+side*34*z,y+217*z]
 }
 for(const side of [-1,1]){
  const k=side<0?3:5
  const p=targets[side<0?0:1]
  const dist=Math.hypot(p[0]-neck[0],p[1]-neck[1])
  const reach=max(45*z,.5*dist+.13)
  // Rotate from a low elbow to an outside elbow as the hand comes to rest.
  const bend=side*(1-2*smooth(go(p[1]-neck[1],18*z,59*z)))
  limb(j,2,k,k+1,...p,bend,reach)
 }
 layer(x,y,0,z,()=>{
  if(['pair','reaction'].includes(setup().view))return
  rect(-46,33,92,95,'#aa633e',ink,2.8,10)
  rect(-45,34,90,65,'#e6a260',ink,2.7,10)
  line([-35,40,35,40],2,'#ffcc87')
 })
 putActor(j,z,face,{guest,look,down,angle,talk,syllables:plan.speechWords,cue,
  sweat:options.sweat,reverseCap:options.reverseCap,behind:true})
 return j
}
function povWide(d,turn){
 const advance=go(t,0,q.end)
 displayLens(1.03+.12*advance,270,428,()=>{
  povRoom(4*advance)
  shadow(270,711,240,26)
  // Seat bases and bent legs face across the same table.
  for(const k of [-1,1]){
   const x=270+k*163,role=k<0?d.viewer:d.presenter
   rect(x+35*k-9,406,18,150,'#bf764b',ink,4,8)
   rect(x-47,537,94,23,'#c28147',ink,5,6)
   for(const n of [-1,1])line([x+33*n,560,x+42*n,709],9)
   for(let i=0;i<2;i++){
    const ankle=x-k*(12+68*i)
    line([x,528,x-k*(35+37*i),542,ankle,700],10)
    rect(ankle-(k>0?25:9),688,34,18,accent(role==='guest')[0],ink,4,6)
   }
   const nod=sin(PI*go(t,.65,q.end))
   clip(-20,2,600,541,()=>{
    const hands=[[x-k*37,464],[x-k*(59+14*nod),455-24*nod]]
    povSeated(role,x,411,1.38,k<0?'worried':'smile',-k*.86,.1,-k*5,.03*k+nod*.07,
     turn?.role===role,turn?.a??0,hands,{reverseCap:k<0})
   })
  }
  for(const k of [-1,1])rect(256+99*k,488,26,231,'#a7613b',ink,5,6)
  rect(132,464,276,53,'#ad6335',ink,5,7)
  path([133,480,160,451,380,451,407,480],tan,ink,4)
  rect(125,476,290,16,'#ffcf82',ink,4,5)
  povCup(222,460,.6);povDeck(324,463,.57,0)
  for(const k of [-1,1]){
   const role=k<0?d.viewer:d.presenter
   povPalm([270+126*k,463],role,k*1.34,.8)
   povPalm([270+k*(104-14*sin(PI*go(t,.65,q.end))),455-24*sin(PI*go(t,.65,q.end))],role,k*1.25,.8)
  }
 })
}
function povFromAbove(d,v){
 const age=t-v.at,previous=d.events[v.index-1]
 const explicit=v.flip!==undefined&&t>=v.flip-.11
 const flip=rampAt(explicit?v.flip:v.cue-.04,.54)
 const pose=sin(flip*PI)
 const z=1.47+.12*pose+.045*sin(2*age)
 const x=271+21*pose+4*sin(age*2.2),y=385-54*pose+5*cos(3*age)
 const rot=mix(-.13,.044,flip)-.17*pose+.021*sin(age*3)
 const front=explicit?flip<.5:flip>=.5
 const amount=abs(cos(PI*flip)),edge=88*amount
 const grip=offsetAt(x,y,-edge*z,-88*z,rot)
 povWood(-20,1030,true)
 layer(-34,52,-.22,1,()=>{
  for(let i=0;i<4;i++)rect(-95+i*4,-72+i*6,211,145,white,ink,3,8)
  rect(-82,-61,206,137,'#2b6587',ink,4,9)
  str('?',23,42,90,lemon)
 })
 circ(493,68,78,'#af65365e');circ(479,62,72,cream,ink,5);circ(479,62,56,'#764132',ink,4)
 line([445,32,'q',477,3,515,36],6,'#ffda8e')
 povNotebook(250,927,.1,1.5)
 pencilAt(354,899,1.06,1.25)
 if(previous&&isPaper(previous.kind)&&!explicit){
  const off=rampAt(v.at,.44)
  if(off<1)studyProp(previous,271-572*off,398+89*off,1.39,-.07-.43*off,true)
 }
 const show=explicit?1:rampAt(v.at-.05,.35)
 const lift=120*(1-show)
 layer(0,-lift,0,1,()=>{
  shadow(x+14,553,181*amount+13,18+6*pose)
  line([104,-16,126,120,...grip],21)
  studyProp(v,x,y,z,rot,front,flip<.5?flip:1-flip)
  povPalm(grip,d.presenter,PI+rot,1.65)
  if(amount<.13)line([...offsetAt(x,y,0,-100*z,rot),...offsetAt(x,y,0,100*z,rot)],5,white)
 })
 // The near arm belongs to the spectator. It follows the sheet, then points.
 const point=sin(PI*go(age,.31,max(.55,q.end-v.at+.2)))
 const p=[428-40*point,661-61*point]
 line([575,802,508,727,...p],21)
 povPalm(p,d.viewer,-.56,1.38,'point')
}
function povRaise(v,shoulder){
 const k=v.kind,paper=isPaper(k)
 const rise=shoulder||k==='complete'&&t>v.cue+.57?1:back(go(t,v.cue-.1,v.cue+.68))
 const pulse=sin(PI*go(t,v.question??noCue,(v.question??noCue)+.49))
 const z=paper?(shoulder?.96:1.14):1.24
 const x=paper?(shoulder?188:181):139
 const y=paper?(shoulder?456:451):367
 const angle=paper?-.08+.033*cos(4*t):-.28+.09*cos(t*4.5)
 return {x:x+55*(1-rise),y:mix(572,y,rise)-8*pulse+3*sin(t*5),
  z:z*(.48+.52*rise),a:angle+.36*(1-rise),rise}
}
function povFacing(d,v,turn,shoulder){
 const age=t-q.at,ask=v.question??noCue
 const follow=d.turns.find(r=>r.a>v.answer&&r.a<v.end&&r.role===d.presenter)
 const speaking=turn?.role===d.presenter,accuse=shoulder?rampAt((follow?.a??q.at)-.16,.31):0
 const push=shoulder?.13*rampAt((follow?.a??q.at)-.21,1):.048*rampAt(q.at,.96)
 const shake=shoulder?sin(PI*go(age,.62,1.03)):0
 displayLens(1.012+push,270+28*accuse,397,()=>{
  povRoom(6*sin(.7*age))
  const obj=povRaise(v,shoulder),paper=isPaper(v.kind)
  const {x,y,z,a}=obj
  const holding=offsetAt(x,y,(paper?82:0)*z,(paper?77:v.kind==='bat'?57:v.kind==='pencil'?48:42)*z,a)
  const wave=sin(PI*go(t,ask-.25,ask+.67))
  const near=[465-24*accuse-27*wave,540-109*accuse-49*wave+14*sin(11*t)*accuse]
  const face=shoulder?accuse?'focused':'stunned':t>=ask?'focused':v.kind==='bat'?'smile':'neutral'
  const talkAt=shoulder?follow?.a??q.at:ask
  const lean=-16*accuse-5*sin(age*3)+5*shake
  clip(-35,-35,610,619,()=>{
   povSeated(d.presenter,349,362,2.05,face,shoulder?-.73:obj.rise>=.98?0:-.48,
    obj.rise>=.98?.02:.62,lean,-.065*cos(age*3)-accuse*.13,speaking,talkAt===noCue||t<talkAt-.3?q.at:talkAt,
    [holding,near],{sweat:!!accuse})
  })
  povWood(555,520)
  povDeck(430,621,.97,v.index)
  if(shoulder)povCup(45,623,1.03)
  else{
   povNotebook(230,844,.065,1.46)
   const hand=[416-18*sin(age*2),849+9*cos(age*2)]
   line([565,959,...hand],23)
   pencilAt(hand[0]-21,hand[1]-28,.89,-.62)
   povPalm(hand,d.viewer,-.38,1.65)
  }
  shadow(x,613,95+19*obj.rise,12)
  studyProp(v,x,y,z,a,v.flip===undefined||t<v.flip+.27)
  fixtureGrip(d.presenter,4,holding)
  povPalm(holding,d.presenter,paper?.66:.97,1.35)
  povPalm(near,d.presenter,accuse?-1.23:.08,1.48,accuse?'point':'grip')
  sampleObject(x,y,y+(paper?104:90)*z)
  if(!shoulder&&obj.rise>=.95&&age<1.48){
   fade(sin(PI*go(age,.43,1.48)),()=>{
    for(const k of [-1,1])spark(x+118*k,y-124+k*16,14,lemon,age*3)
   })
  }
  if(shoulder){
   // A fragment of the respondent's silhouette gives the final reverse
   // its axis. Accessory shape and palette still come from the user's cast.
   const guest=d.viewer==='guest',hat=costume(guest).hat,[color,shade]=accent(guest)
   layer(-23-11*accuse,699+11*accuse,.05*sin(t*4),2.84,()=>{
    line([0,0,0,142],13)
    const subject=costume(guest)
    if(customLook(subject)){
     figure.torso(subject,[[0,0],[0,137],[0,50]],{},t)
     figure.drawHead(subject,0,0,0,'neutral',portraitFace,{rear:true,reverseCap:true},t)
     return
    }
    circ(0,0,49,white,ink,5)
    if(hat==='cap'){
     path([-48,-3,'q',-41,-86,35,-49,'q',47,-35,50,-14,84,-5,'q',97,0,70,2,36,2],color,ink,5)
     line([-25,-2,46,-10],8,shade)
    }else if(hat==='beanie'){
     circ(0,-29,49,color,ink,4,37);circ(-7,-67,13,color,ink,4)
     rect(-51,-25,104,20,shade,ink,4,7)
    }
   })
   if(accuse)burst(444,210,3,15,23,-1.08,lemon,1.2,6)
  }
 })
}
function povReverse(d,v,turn){
 const a=v.answer,age=t-q.at,bounce=sin(PI*go(t,a-.11,a+.38))
 const said=rampAt(a-.08,.22),talk=turn?.role===d.viewer
 const bright=v.reply.length===1&&!v.fill
 const look=1-rampAt(q.at+.04,.43)
 const zoom=1.04+.08*said+.035*bounce
 displayLens(zoom,270,387,()=>{
  povRoom(-3*cos(3*age))
  const up=bright?said:0
  const ponder=v.kind==='cord'?sin(PI*go(t,q.at,q.end)):0
 const open=v.kind==='blank'?rampAt(a-.33,.55):0
 const indicate=v.fill?rampAt(a-.38,.41):0
 const hands=[[145-20*bounce-31*open+25*ponder,554-11*bounce-126*open-152*ponder],
              [393+7*bounce+32*open-18*indicate,551-152*up-10*bounce-134*open-163*indicate]]
  const mood=bright?'smile':v.kind==='blank'?'stunned':v.kind==='cord'?'worried':v.fill?'focused':'neutral'
  clip(-45,-55,640,617,()=>{
   povSeated(d.viewer,268,387-10*bounce,2.36,mood,.49*look,.41*look,
    -12*look,(!bright?.087:-.08)*(1+.47*bounce),talk,a-.16,hands,{sweat:v.kind==='cord'})
  })
  povWood(551,510)
  povNotebook(270,615,-.03,.89)
  pencilAt(285,625,.74,1.42)
  povCup(70,617,1.08)
  for(const [i,pt] of hands.entries())povPalm(pt,d.viewer,i?.62+.65*open-.67*indicate:-.61-.64*open+1.34*ponder,1.65,i&&up?'thumb':(i&&indicate||!i&&ponder)?'point':'grip')
  if(bright&&said)fade(said,()=>burst(430,369,3,6,18,-1.34,lemon,1.45,5))
  if(indicate>0)fade(indicate,()=>spark(hands[1][0]+18,hands[1][1]-74,11,lemon,age))
  if(ponder>0)fade(ponder,()=>{
   layer(420,152,.11*sin(t*8),.43,()=>tangleAt())
  })
  // Hold the card at the edge of the reverse angle, never mirror text.
  const x=537+10*sin(age*2),y=681+11*cos(age*4),z=1.17
  if(isPaper(v.kind)){
   studyProp(v,x,y,z,.32,v.flip!==undefined&&t>=v.flip+.27)
   const p=offsetAt(x,y,-86*z,71*z,.32)
   line([493,990,...p],24);povPalm(p,d.presenter,-.17,1.66)
  }else studyProp(v,x-8,y-26,z,.29,true)
  if(v.fill&&t>=v.fill){
   // The response lands on the viewer's own written answer, then on the card.
   const age=t-v.fill
   layer(260,582,-.055,back(age/.18),()=>{
    circ(0,0,33,white,teal,4)
    str(v.reply,0,16,44,teal,'Mandarin')
   })
  }
 })
}
function povReaction(d,v,turn){
 const after=d.turns.filter(r=>r.role===d.presenter&&r.a>v.answer&&r.a<v.end).at(-1)
 const punch=go(t,q.at,q.at+.39)
 const beat=sin(PI*punch),shrug=rampAt((after?.b??q.at)-.08,.3)
 const ask=!!after&&/[？?！!]/.test(plan.speechWords.findLast(w=>w.a<=after.b)?.word||'')
 const z=1.68
 displayLens(1+.036*beat+.018*shrug,270,406-6*beat,()=>{
  povRoom(2*beat)
  const center=[266+5*sin(t*6),445-14*beat+4*shrug]
  const tilt=.045*sin(t*6)-.04-.064*beat
  const scale=isPaper(v.kind)?.75:.81
  const held=offsetAt(...center,(isPaper(v.kind)?105:0)*scale,(isPaper(v.kind)?49:42)*scale,tilt)
  const left=[[43,514-91*shrug],[182-26*shrug,527-101*shrug]]
  const right=[held,[484-8*beat,463-47*beat-20*shrug]]
  clip(-20,0,580,557,()=>{
   povSeated(d.viewer,110,392-12*shrug,z,ask?'stunned':'smile',.86,.06,-7*shrug,
    -.11*shrug,turn?.role===d.viewer,after?.b??q.at,left,{reverseCap:true,sweat:ask&&shrug>.2})
   povSeated(d.presenter,435,373-14*beat,z,ask?'focused':'joy',-.9,.12,-16*beat-6,
    .08*beat+.095,turn?.role===d.presenter,after?.a??q.at,right)
  })
  povWood(551,503)
  povDeck(443,613,.85,v.index);povCup(100,610,.88)
  pencilAt(226,584,.64,1.47)
  studyProp(v,...center,scale,tilt,v.flip===undefined)
  fixtureGrip(d.presenter,4,held)
  for(const [i,p] of left.entries())povPalm(p,d.viewer,(i?1:-1)*(.67+.73*shrug),1.04)
  povPalm(right[0],d.presenter,1,1.08)
  povPalm(right[1],d.presenter,.48+.29*beat,1.12)
  if(ask){
   burst(361,198,3,9,20,-2.49,lemon,1.26,5)
   if(shrug)fade(shrug,()=>layer(202,181,-.17,back(go(t,after.b,after.b+.32)),()=>{
    str('?',0,21,66,lemon,'Pop','center',6)
   }))
  }
 })
}
function illustratePov(){
 if(plan.pov.mode==='gaits')return illustrateGaits()
 if(plan.pov.mode==='hatch')return illustrateHatch()
 if(plan.pov.mode==='aside')return illustrateAside()
 if(plan.pov.mode==='reflection')return illustrateReflection()
 if(plan.pov.mode==='portrait')return illustratePortrait()
 const d=plan.pov,v=d.events[q.round],view=setup().view
 const turn=d.turns.find(r=>t>=r.a&&t<r.b)
 const stats=currentStats()
 stats.cameraFrames=(stats.cameraFrames||0)+1
 if(view==='pair')return povWide(d,turn)
 if(view==='reaction')return povReaction(d,v,turn)
 if(view==='overhead')return povFromAbove(d,v)
 if(view==='reverse')return povReverse(d,v,turn)
 return povFacing(d,v,turn,view==='shoulder')
}
