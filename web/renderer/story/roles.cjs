// Cast assignment is a function of the compiled shot. No mutable playhead state.
const roleJoints=new Map()
function performerOptions(j,opt){
 const d=setup(),guest=opt.guest??!!d?.mainGuest
 const who=guest?'guest':'lead',stats=currentStats()
 checkLook({...opt,guest})
 if(!guest)stats.leadFrames=(stats.leadFrames||0)+1
 if(!guest||d?.mainGuest)sampleActor(j)
 roleJoints.set(who,j.map(pt=>projected(...pt)))
 return {...opt,guest}
}
function castDirection(shot,d,prev){
 const e=shot.interaction,a=shot.action,who=shot.performer
 const local=ensemble.dialogue&&shot.mode!=='message'&&shot.mode!=='memory'
 const chat=shot.mode==='dialogue'
 const together=who==='both'
 const seen=shot.ownerBefore===shot.recipient&&shot.recipient!=='none'&&a==='inspect'&&e==='none'
 d.exchange=local&&(['transfer','offer'].includes(e)||seen)
 d.sharedObject=local&&together&&shot.item&&a==='show'&&/\b(each other|both|each)\b/i.test(shot.text)&&shot.binding!=='absent'&&
   !['fixed','control','vehicle','instrument','rig','furniture'].includes(shot.kind)
 d.pass=local&&e==='pass'
 d.duo=local&&!d.exchange&&!d.pass&&!shot.item&&(chat||together||
   (d.song!==undefined&&who==='guest')||(/\b(met|meet|greeted)\b/i.test(shot.text)&&d.duo))
 d.mainGuest=ensemble.dialogue&&who==='guest'&&!d.duo&&!d.exchange&&!d.pass
 if(!shot.item&&/\b(sang|singing|sung|hummed)\b/i.test(shot.text)&&
     !/\b(not|never|stopped|quit|couldn't|didn't|afraid)\b/i.test(shot.text)&&
     !['goal_missed','negated','hypothetical'].includes(shot.outcome)&&shot.mode==='narration'){
  d.song=shot.cue
  d.duo=local&&(together||who==='guest')
 }
 d.walking=d.duo&&['move','run'].includes(a)
 d.speaker=chat?shot.speaker:d.song!==undefined?who:''
 // A witness is not a second copy of the action. Keep the original gesture,
 // prop trajectory and contact points on the performer.
 if(local&&!chat&&!d.duo&&!d.exchange&&!d.pass&&!shot.visitor&&!shot.layout&&
    shot.kind!=='rig'&&who!=='both'&&['guest','lead'].includes(shot.observer)&&shot.observer!==who){
  d.observer=shot.observer
  d.join=false
  d.insert=''
  d.view='wide'
 }
 d.chorus=together&&d.song!==undefined
 d.laugh=/\b(laugh(?:ed|ing)?|giggle(?:d)?|chuckle(?:d)?)\b/i.test(shot.text)&&
   !['hypothetical','negated'].includes(shot.outcome)?who:''
 if(d.duo){
  d.view=d.walking?'walk':prev?.view==='pair'?'two-shot':'pair'
  d.seated=!!d.seated
 }else if(['pair','two-shot','walk','laugh'].includes(d.view)){
  d.view=['move','run'].includes(a)?'wide':'medium'
 }
 if(d.pass||e==='carry'||e==='point'&&shot.features.includes('floor'))d.view='wide'
 if(d.exchange||d.sharedObject)d.view='exchange'
 if(shot.item==='door')d.view='door'
 if(shot.mode==='message')d.view='near'
 if(d.exchange||d.sharedObject||d.pass||d.duo||shot.item==='door'||prev?.mainGuest!==d.mainGuest||
     prev?.exchange||prev?.duo||e==='carry'||shot.mode==='message'){
  d.join=false
  d.insert=''
 }
 if(e==='carry')d.carry=shot.item
 if(e==='pickup')d.parked=false
 if(e==='transfer'||e==='offer')d.table=d.table.filter(([key])=>key!==shot.item)
 if(!d.duo&&d.laugh&&a==='react')d.gesture='laugh-hard'
 if(shot.mode==='memory'&&!shot.item)d.gesture='think'
}
// A quiet, warm cutaway, with a scalloped thought trail. No scene text.
function memoryFrame(){
 const [zoom,x,y]=setup().camera
 rect(-300,-500,1200,1700,'#fbb66528')
 for(let k=0;k<3;k++){
  const r=(7+k*3)/zoom
  circ(x+(92+k*21)/zoom,y-(85+k*24+4*sin(t*3+k))/zoom,r,cream,ink,2/zoom)
 }
}
function roleGrip(who,pt){
 const wrist=roleJoints.get(who)[6],pos=projected(...pt),stats=currentStats()
 stats.maxGripError=max(stats.maxGripError,Math.hypot(wrist[0]-pos[0],wrist[1]-pos[1]))
 stats.handFrames++
}
function exchange(){
 const d=setup(),r=clockOf(q.cue,q.end,1.8)
 const inspection=q.interaction==='none',offer=q.interaction==='offer'
 const giver=inspection?q.ownerBefore:q.actor
 const dir=giver==='lead'?1:-1
 const send=smooth(go(r,0,.43)),receive=offer||inspection?0:smooth(go(r,.59,1))
 const reach=smooth(go(r,.08,.43)),release=smooth(go(r,.59,.94))
 const x=270+dir*(inspection?-27:-72+72*send+72*receive)
 const y=inspection?381:414-18*(send-receive)+2*sin(t*3)
 const {d:size,half}=measureProp(q.item)
 const dx=min(31,size*.28)
 const contacts=[]
 drawRestingProps(d)
 for(const who of ['guest','lead']){
  const left=who==='lead',way=left?1:-1,from=who===giver
  const hold=from?(offer||inspection?1:1-release):(inspection||offer?0:reach)
  const root=left?128:412
  const lean=(inspection&&!from?32:11)+hold*14+2*sin(t*3)
  const j=leadPose(0,0,1)
  j[1]=[0,-137];j[2]=[lean,-226+3*sin(t*3)]
  j[0]=[lean+7,j[2][1]-41+4*sin(PI*r)]
  placeLegs(j,0,0,1)
  limb(j,2,3,4,-32,-111+3*sin(t*4),1,62)
  const target=[x-way*dx,y+7]
  const hand=tweenPoint([root+way*44,509],target,hold,21)
  limb(j,2,5,6,way*(hand[0]-root)/1.18,(hand[1]-650)/1.18,1,67)
  shadow(root,654,82)
  layer(root,650,0,1.18,()=>{
   c.scale(way,1)
   actor(j,from?'focused':inspection?q.expression:'smile',{guest:!left,talk:false,look:.79,down:.41,angle:.09})
   if(left)checkFeet(0)
  })
  if(hold===1)contacts.push([who,target])
 }
 artProp(q.item,x,y,0,0)
 for(const [who,pt] of contacts){
  handFront(pt,who==='guest'?PI:0)
  roleGrip(who,pt)
 }
 const stats=currentStats()
 if(contacts.length===2)stats.sharedGrip=(stats.sharedGrip||0)+1
 stats.startOwner??=giver
 stats.endOwner=contacts.at(-1)?.[0]||giver
 sampleObject(x,y,y+half)
}
function sharedObject(){
 const r=smooth(actionTime())
 for(const guest of [false,true]){
  const x=guest?399:141,z=1.16
  const j=leadPose(0,0,1)
  const hand=[71,-157-44*r]
  limb(j,2,5,6,...hand,1,64)
  shadow(x,655,82)
  layer(x,650,0,z,()=>{
   if(guest)c.scale(-1,1)
   actor(j,q.expression,{guest,talk:false,look:.6})
   const [gx,gy]=measureProp(q.item).grip
   artProp(q.item,hand[0]-gx,hand[1]-gy)
   handFront(hand)
   roleGrip(guest?'guest':'lead',hand)
  })
 }
}
function passBy(){
 const v=smooth(u),guest=q.actor==='guest'
 shadow(261,656,84)
 layer(261,651,0,1.14,()=>actor(motion('hold-pose',v),'worried',{guest:!guest,look:2*v-1,talk:false}))
 const travel=398*v
 walkCycle(60+travel,666,1.22,travel,v,1,null,guest)
}
function indicate(){
 const floor=feature('floor')
 const x=floor?364:348,y=floor?603:355
 const r=smooth(actionTime())
 workPose({x:156,hand:tweenPoint([201,484],floor?[293,499]:[285,359],r,19),
   lean:24+20*r,dip:floor?27*r:0,angle:floor?.24:.04})
 if(floor){
  shadow(x,632,85)
  if(q.kind==='power')line([x+22,y+8,'q',x+48,y+31,x+82,y+9,'q',x+116,y-8,x+145,y+13],6)
 }
 artProp(q.item,x,y,floor?-1.08:0)
 sampleObject(x,y,y+measureProp(q.item).half)
 if(r>.1)effectPings(x,y,go(r,.2,1))
}
function doorAction(){
 const d=setup(),r=clockOf(q.cue,q.end,1.65)
 const knock=q.interaction==='knock',swing=['open','close'].includes(q.interaction)
 const amount=swing?(q.interaction==='close'?1:0)+(q.interaction==='close'?-1:1)*smooth(go(r,.26,.8)):knock?0:d.opening
 const reveal=q.visitor&&ensemble.dialogue
 const edge=254+162*amount,knob=[edge+20,435]
 rect(241,189,234,463,navy,ink,5,8)
 vista(252,203,211,436,false,true)
 if(reveal&&amount>.01)clip(253,204,210,436,()=>{
  layer(338,638,0,.97,()=>actor(motion('hold-pose',u),'smile',{guest:!d.mainGuest,look:-.8,talk:false}))
 })
 rect(edge,203,463-edge,436,tan,ink,4,3)
 for(const top of [223,461])rect(edge+10,top,443-edge,157,'#d89059',wood,3,4)
 circ(...knob,11,lemon,ink,3)
 const tap=sin(PI*go(r,.19,.87)*3)**2
 const extend=(knock||swing)?smooth(go(r,0,.23))-smooth(go(r,.82,1)):0
 const target=knock?[264+24*tap,358]:knob
 const hand=tweenPoint([202,484],target,extend,11)
 const x=143+57*amount
 const j=workPose({x,hand,lean:12+extend*(15+50*amount),other:feature('armBack')?[x-19,461]:null})
 if(extend===1){handFront(j[6]);checkGrip(target)}
 if(knock&&tap>.72)burst(302,351,4,16,14,-1.29,lemon,2.41,4)
 const stats=currentStats()
 stats.doorMin=min(stats.doorMin??1,amount);stats.doorMax=max(stats.doorMax??0,amount)
}
