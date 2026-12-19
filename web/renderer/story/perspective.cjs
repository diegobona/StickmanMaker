// Observer, live subject and recorded subject use the original cast slots.
const propTints={silver:'#c8e2f0',gold:'#ffcc3c',golden:'#ffcc3c',red:'#f05e3c',blue:'#488def',green:mint,
 yellow:lemon,orange,white,black:navy}
function offeredObject(key,pt,scale,turn,tint){
 layer(...pt,turn,scale,()=>{
  const color=propTints[tint]||butter
  if(key==='key'){
   path([-7,-12,7,-12,7,27,26,27,26,39,12,39,12,46,22,46,22,57,-7,57],color,ink,4)
   circ(0,-25,24,color,ink,4)
   circ(0,-25,10,cream,ink,3)
   line([-4,6,-4,43],2.8,white)
   line([-17,-33,'q',-14,-41,-5,-42],3.4,white)
  }else if(key==='coin'){
   circ(0,4,29,'#ae763d',ink,4)
   circ(0,0,29,color,ink,4)
   circ(0,0,23,null,'#b383545e',3)
   spark(0,0,14,white)
  }else if(key==='credit-card'||key==='admission-tickets'){
   rect(-41,-24,82,48,color,ink,3.8,6)
   rect(-39,-16,78,9,ink)
   rect(-31,1,24,12,cream,ink,2,3)
  }else icon(key,0,0,76)
 })
}
function observerArm(pt,side,gesture,z=1,who='guest'){
 const [x,y]=pt,ang=gesture==='point'?-side*.16:side*.28
 line([270+side*197,955,'q',x+side*64,y+124,x,y],23*z)
 if(gesture==='open'){
  layer(x,y,ang,z,()=>{
   circ(0,0,23,ink,null,0,24)
   for(let k=-1;k<=1;k++)line([k*12,-1,k*17,-38+5*abs(k)],11,ink)
   line([10*side,7,35*side,-12],12,ink)
   rect(-19,13,38,14,accent(who==='guest')[0],ink,3,7)
  })
 }else povPalm(pt,who,ang,z*1.46,gesture)
}
// biome-ignore lint/correctness/noUnusedVariables: shared by the assembled canvas stage
function eyeLevel(e){
 const turn=plan.attribution.events.find(r=>r.a<=t&&t<r.b)
 const give=e.give,received=max(e.receive??give+.7,give+.48)
 const viewer=turn?.speaker==='guest'&&(t<give-.32||t>=received+.1)
 const show=stageProgress(e.show-.56,.68),approach=stageProgress(e.lean,.53)
 const choose=stageProgress(e.select,.54)
 const offer=stageProgress(give-.29,.55)
 const handover=smooth(go(t,give+.22,received))
 const open=stageProgress(e.ready??give-.8,.48)
 const selected=e.chosen,side=selected?1:-1
 const reveal=stageProgress(e.reveal,.47)
 const [main,shade]=accent(false)
 const keep=1-stageProgress(received+.18,.61)
 const palm=[270+side*(53+99*(1-keep)),mix(942,573,open)+39*(1-keep)]
 const speech=turn?.speaker
 const keyColor=e.colors[selected]
 if(viewer){
  // Cut to the listener only while the foreground grip is stable.
  povRoom()
  const body=[154,482+3*sin(t*3)]
  const lifted=[360,365+5*sin(t*4)]
  povSeated('guest',246,356,1.98,'focused',.24,.18,7,.05,true,turn.a,[body,lifted])
  povWood(518,520)
  if(t>received)offeredObject(e.item,lifted,1.24,.22,keyColor)
  povPalm(lifted,'guest',.11,1.19)
  cameraSample('reverse',lifted)
  return
 }
 if(reveal===1){
  scenery()
  rect(-50,0,655,960,'#fff1d566')
  povWood(512,520)
  if(e.target==='package'){
   layer(262,447,0,2.32,()=>{
    for(const front of [false,true])paintBin({asset:'package',x:0,y:0,open:0},front)
   })
   spark(258,425,13+3*sin(t*8),lemon)
  }else icon(e.target,268,390,222)
  const hold=[377,624+5*sin(t*3)]
  observerArm(hold,1,'grip',.99)
  offeredObject(e.item,hold,1.22,.32,keyColor)
  cameraSample('target',[263,420])
  return
 }
 const bend=6*sin(t*2)+9*approach
 const zoom=1+.08*show*keep+.15*approach+.08*choose*keep
 windowZoom(270,319+88*open*keep,zoom,()=>{
  layer(-reveal*530,0,0,1,()=>{
   povRoom(3*sin(t*1.2))
   const hands=[-1,1].map((sign,n)=>{
    const held=n===selected||e.count===2
    const base=[270+sign*130,478+6*sin(t*3+n)]
    const display=held?[270+sign*(e.count===1?75:116),382+7*sin(t*3.4+n)-(n===selected?choose*23:0)]:base
    const p=tweenPoint(base,display,show*keep,9)
    if(n!==selected)return p
    const present=tweenPoint(p,[palm[0],473],offer,28)
    return tweenPoint(present,base,stageProgress(received,.6))
   })
   const face=speech==='lead'?'smile':choose>.5?'smile':'focused'
   povSeated('lead',270,331,1.87,face,side*.12*open*keep,.57*offer*keep,bend,.025*sin(t*3),speech==='lead',turn?.a??e.show,hands)
   povWood(503,570)
   const point=choose*(1-open)
   const grip=[palm[0],palm[1]-16]
   if(point>.02){
    const f=tweenPoint([270+side*185,942],[hands[selected][0]+side*4,hands[selected][1]+134],point)
    observerArm(f,side,'point',1.06)
    if(point>.96)cameraSample('point',f)
   }
   if(open>0)observerArm(palm,side,'open',1.08)
   for(let n=0;n<2;n++){
    const pt=hands[n]
    const picked=n===selected
    if(picked||e.count===2){
     const seen=picked?show:show*keep
     const dest=picked?tweenPoint(pt,grip,handover,10):pt
     if(seen>.02)fade(seen,()=>{
      if(picked&&point>.86)attention(...dest,lemon,1.36)
      offeredObject(e.item,dest,mix(1,1.27,picked?handover:0),picked?-.34*handover:0,e.colors[n])
      if(picked&&handover===1)cameraSample('received',dest)
      else if(seen>.96&&handover===0)cameraSample(picked?'choice':'option',dest)
     })
    }
    povPalm([pt[0],pt[1]+.8],'lead',.06,1.01)
   }
   cameraSample('eyes',[270,240])
  })
 })
 if(reveal>0)rect(540*(1-reveal),0,550,960,grad(shade,main))
}
// A single feed supplies the anonymous crop and the later wide replay.
// The identity-bearing head cannot be drawn in the crop.
function cameraFrame(x,y,w,h,live){
 for(const a of [0,1])for(const b of [0,1]){
  const i=x+a*w,j=y+b*h
  line([i+(a?-26:26),j,i,j,i,j+(b?-26:26)],5,white)
 }
 if(live)circ(x+32,y+32,10+1.4*sin(t*6),orange,white,2)
 else path([x+21,y+14,x+21,y+43,x+42,y+28],white,ink,2)
}
function propDish(item,visible,where,plate=true){
 const [x,y]=where
 shadow(x,y+5,94,16)
 if(plate){
  circ(x,y,97,'#99c2cf',ink,4,22)
  circ(x,y-6,98,white,ink,4,21)
  circ(x,y-8,76,pale,'#80c5cf',2,12)
 }
 if(visible)icon(item,x,y-39,86)
}
// biome-ignore lint/correctness/noUnusedVariables: shared by the assembled canvas stage
function filmPlayback(e){
 const active=t>=e.record,watch=t>=e.play
 const exposed=t>=e.reveal
 const grab=e.reach,plate=[264,540]
 const room=()=>{
  scenery()
  if(active)rect(-5,-15,550,990,'#18244679')
 }
 const serve=(now=t)=>{
  const take=stageProgress(grab,.84,now)
  const hand=tweenPoint([598,375],[284,473],take,26)
  const lift=stageProgress(grab+.96,.46,now)
  const pt=tweenPoint(hand,[603,327],lift)
  povWood(481,542)
  propDish(e.item,take<1,plate,e.dish)
  if(now>grab-.08){
   line([640,284,'q',518,324,...pt],21)
   if(take===1)icon(e.item,pt[0]-20,pt[1]+26,86)
   circ(...pt,18,ink)
   if(pt[0]<500)cameraSample('anonymous',pt)
  }
 }
 if(!active){
  room()
  const setupAt=e.setup??max(e.at+.7,e.record-4.1)
  const aim=stageProgress(setupAt,.95)
  const phone=[126,435-46*aim]
  const gaze=stageProgress(e.at+1.1,.8)
  const place=stageProgress(setupAt+1.33,.8)
  const hold=tweenPoint([195,402],[135,435],place)
  const empty=stageProgress(e.vanish,.42)*(1-stageProgress(setupAt,.64))
  povSeated('lead',287,342,1.91,empty>.5?'stunned':'focused',-.4,.51,6,empty*.17,false,e.at,[hold,[398,462]])
  povWood(489,540)
  propDish(e.item,empty<.5,plate,e.dish)
  if(empty>.5&&empty<1)burst(264,503,11,53,16,t*.11,lemon,TAU,4)
  if(aim>.05)fade(aim,()=>{
   const at=tweenPoint(hold,[phone[0],448],place)
   smartphone(...at,1.35,-.1*(1-place))
   line([at[0]+31,at[1]+4,230,497],3,'#fff6cd')
  })
  if(gaze===1&&empty>.7)attention(275,443,lemon,1.15)
  cameraSample('setup',[270,258])
  return
 }
 if(!watch){
  room();serve()
  cameraFrame(34,95,472,565,true)
  return
 }
 // Explicit device bezel separates the time of viewing from the footage.
 scenery()
 rect(0,0,540,960,'#14234285')
 const push=stageProgress(e.play,.66)
 const reveal=stageProgress(e.reveal,.47)
 const clue=e.clue!=null&&t>=e.clue
 windowZoom(270,402,.76+.24*push,()=>{
  rect(41,78,458,637,'#395064',ink,7,42)
  rect(47,80,446,623,'#172035',null,0,40)
  rect(237,93,66,6,'#668293',null,0,3)
  clip(61,114,418,521,()=>{
   room()
   if(!exposed){
    const replayAt=mix(e.reach-.16,e.reach+.92,go(t,e.play,e.clue??e.reveal))
    serve(replayAt)
    if(clue){
     const [hint,shade]=accent(e.who==='guest')
     const hat=costume(e.who==='guest').hat
     if(['cap','hat'].includes(e.hint)&&hat!=='plain'){
      path([358,118,495,119,495,214,'q',447,172,361,183],hint,ink,5)
      if(hat==='cap')line([364,182,315,187],10,shade)
      else line([362,167,'q',409,157,482,179],15,shade)
      cameraSample('clue',[391,145])
     }else{
      const d=stageProgress(e.clue,.4)
      layer(449,377,-.57,1,()=>{
       rect(-21,-27,148,57,hint,ink,4,8)
       for(const x of [2,32,62])line([x,-23,x,24],6,shade)
      })
      attention(427,379,lemon,d)
      cameraSample('clue',[447,377])
     }
    }
   }else{
    const eat=stageProgress(e.eat,.39),finish=stageProgress(e.result??(e.eat!=null?e.eat+.55:null),.6)
    const hand=tweenPoint([282,472],[268,283],max(eat,stageProgress(e.reveal,.52)*.41),18)
    const reset=e.result==null?0:sin(PI*go(t,e.result-.23,e.result+1.11))
    const target=tweenPoint(hand,[357,529-47*reset],finish)
    povSeated(e.who,270,332,1.83,eat>.6?'joy':'smile',0,.3,3*sin(t*4),.04,false,e.reveal,
      [[172,458+66*finish-47*reset],target])
    povWood(481,448)
    propDish(e.item,false,[plate[0],plate[1]-47*reset],e.dish)
    if(e.dish&&finish>.96)handFront([172,524-47*reset],0,1.4)
    if(eat<1)icon(e.item,target[0]-10,target[1]+13,84*(1-eat*.84))
    circ(...target,10,ink)
    if(eat>0&&eat<1)burst(270,280,6,37,9,.35,butter,2.37,3)
    if(reveal<1)fade(1-reveal,()=>rect(34,112,471,505,'#fff7c2'))
    cameraSample('identity',[270,245])
    if(finish>.96&&reset<.04)cameraSample('result',plate)
   }
   cameraFrame(79,136,382,474,false)
  },17)
  rect(92,661,356,5,'#455475')
  const width=356*go(t,e.play,e.end)
  rect(92,661,width,5,orange)
  circ(92+width,663,7,white)
  for(const sign of [-1,1])observerArm([270+sign*216,574],sign,'grip',1,'lead')
  cameraSample('playback',[270,305])
 })
}
// biome-ignore lint/correctness/noUnusedVariables: shared by the assembled canvas stage
function photoEvidence(e){
 const print=t>=e.play
 const edge=e.edge?1:0
 const inspect=stageProgress(e.reveal,.57)
 const landscape=()=>{
  bg(grad('#50bbeb','#fff9de',115,606))
  cloud(159,232,1.25);cloud(395,336,.69)
  circ(360,184,39,'#ffe98c')
  path([-30,610,'q',160,520,565,589,566,690,-30,680],mint,teal,3)
  for(const x of [73,459]){
   rect(x-8,497,16,98,wood,ink,3,4)
   for(let j=0;j<3;j++)circ(x+sin(2*j)*30,478+cos(j*3)*30,40,j?jade:mint,ink,3)
  }
 }
 const sketch=()=>{
  if(e.outside)landscape()
  else{
   bg(grad('#80b7c9','#f2e1d6',115,610))
   for(let x=54;x<540;x+=106)line([x,98,x,640],3,'#ffffff59')
   rect(304,177,113,142,cream,ink,4)
   rect(317,190,87,116,'#94e3ce')
   circ(361,232,23,lemon)
  }
  // Pan down the same still. Keep the lower edge outside the opening
  // framing until the inspection cue, even while the shutter is open.
  if(!print||!inspect)return
  const rise=inspect
  const y=415+edge*259
  const offset=(1-rise)*(edge?119:364)
  const targets=[[168,y-143+offset],[361,y-142+offset]]
  if(e.hands&&edge){
   for(const [i,pt] of targets.entries()){
    line([pt[0]+(i?-27:27),718,...pt],15)
    povPalm(pt,e.who,i?.19:-.19,1.46,'open')
   }
  }else{
   const j=leadPose(270,y+offset+210,1.4)
   portraitArms(j,1.4,targets)
   putActor(j,1.4,'joy',{guest:e.who==='guest',look:.1,talk:false})
   if(e.hands)for(const pt of targets)povPalm(pt,e.who,.08,1.35,'open')
  }
 }
 if(!print){
  bg(ink)
  clip(0,0,540,608,sketch)
  cameraFrame(39,76,462,528,false)
  fade(1-cap(abs(t-e.snap)/.22),()=>bg(white))
  cameraSample('capture',[270,357])
 }else{
  scenery();rect(0,0,540,960,'#14234253')
  windowZoom(270,412,1+.13*inspect,()=>{
   rect(52,122,436,528,white,ink,5,5)
   clip(74,146,392,418,sketch)
   for(const sign of [-1,1])observerArm([270+sign*196,584],sign,'grip',1.1,'lead')
   if(inspect>.91){
    if(e.hands)fade(inspect,()=>{for(const x of [168,361])circ(x,edge?516:266,39,null,lemon,4)})
    cameraSample('detail',[270,edge?515:266])
   }
   cameraSample('print',[270,400])
  })
 }
}
