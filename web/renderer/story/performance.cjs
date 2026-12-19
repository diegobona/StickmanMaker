// Read-only from the timeline. Random access (covers, scrubbing, full encodes)
// must sample the same performance regardless of which frames were drawn first.
const faceShapes={
 stunned:[-.65,-.15,0,.93,0],
 focused:[.62,0,0,0,0], smile:[0,1,0,0,0], joy:[0,1,9,0,1],
 worried:[-1,-.72,0,0,0], scared:[-1,-.2,9,1,0], pain:[-1,-1,0,0,1],
 o:[-.25,0,8,.77,0], neutral:[0,0,0,0,0]
}
function performanceAt(m,opts){
 // A printed portrait borrows the character's costume, never their live expression.
 if(opts.portrait)return {look:0,down:0,tilt:0,brow:0,lift:0,blink:false,smile:1,open:0,wide:0,joy:0}
 const d=setup(),guest=!!opts.guest,prev=plan.shots[index-1]
 const cue=opts.cue??min(q.cue,q.at+D*.48)
 const local=t-cue
 const beat=(offset,length)=>sin(PI*go(local,offset,offset+length))**2
 const track=plan.attribution
 const event=track?.events.find(v=>v.a<=t&&t<v.b)
 const inner=event?.kind==='thought'||plan.thoughts?.some(v=>v.a<=t&&t<v.b)
 const assigned=event?.speaker===(guest?'guest':'lead')
 const fallback=opts.talk??(!d.duo&&q.action==='speak'&&(!q.mode||q.mode==='dialogue'))
 const staged=plan.pov||plan.disguise||plan.fixtures||plan.conversation||plan.encounter||plan.memory||plan.support||plan.trajectory
 const turn=plan.deliveryTrack?.turns.find(r=>r.a<=t&&t<r.b)
 const voice=!plan.actionOnly&&!inner&&(plan.deliveryTrack?
  assigned&&turn?.role===event?.speaker&&(!staged||fallback):
  event?.quoted?assigned&&(!staged||fallback):
  track&&(!event||['tag','reported','message','device','off','unresolved'].includes(event.kind))?false:fallback)
 const from=d.shared&&!guest?prev.expression:'neutral'
 const target=faceShapes[m]||faceShapes.neutral
 const r=smooth(go(local,-.116,.196))
 const [brow,smile,gap,wide,joy]=target.map((x,i)=>mix((faceShapes[from]||faceShapes.neutral)[i],x,r))
 // A saccade precedes the head. Return to the listener after a reaction.
 const scan=q.action==='read'&&!plan.memory&&!plan.encounter&&!plan.conversation&&!plan.fixtures&&!plan.disguise&&!plan.pov?(.7-((t*1.46)%1))*.26:0
 const aimed=(opts.look??.52)+scan
 const advance=smooth(go(local,-.225,-.09))
 const finish=(!plan.memory&&!plan.encounter&&!plan.conversation&&!plan.fixtures&&!plan.disguise&&!plan.pov&&!d.duo&&!q.item&&q.action==='react')?smooth(go(u,.6,.9)):0
 const look=cap(mix(.12,aimed,advance)*(1-finish),-1,1)
 const down=cap((opts.down||0)*advance,-.82,.82)
 const blinkPhase=guest?(t+.59)%3.19:(t+.21)%2.83
 const blink=opts.blink||(!opts.holdEyes&&(blinkPhase>0&&blinkPhase<.106||m==='worried'&&local>.44&&local<.537))
 const stress=beat(-.05,.36)
 const lift=3.6*stress+(q.action==='think'?2.2:0)
 const tilt=.068*stress-.045*beat(.24,.42)+.027*look
 let open=inner?0:gap
 if(voice){
  const native=plan.deliveryTrack&&track?.unit==='glyph'?plan.speechWords:
   opts.syllables||(!staged&&track?.unit==='glyph'?plan.speechWords:null)
  const word=(native||plan.words).find(w=>t>=w.a&&t<w.b)
  const v=word?go(t,word.a,native?min(word.a+.31,word.b):word.b):0
  open=word?8.6*abs(sin(v*PI*cap(Math.round((word.b-word.a)*4.6),1,3))):0
 }
 const stats=currentStats()
 if(inner){
  stats.innerFaces=(stats.innerFaces||0)+1
  if(open>1.5)stats.thoughtMouth=(stats.thoughtMouth||0)+1
 }
 if(!guest){stats.acting++;if(blink)stats.blinks++}
 else stats.guestFrames++
 if(voice&&open>1.5){
  stats.speaking++
  const key=guest?'guestSpeaking':'leadSpeaking'
  stats[key]=(stats[key]||0)+1
  if(track){
   stats.spokenEvents??={}
   stats.spokenEvents[event.i]??={lead:0,guest:0}
   stats.spokenEvents[event.i][guest?'guest':'lead']++
  }
 }
 return {look,down,tilt,brow,lift,blink,smile,open,wide,joy}
}
function pairDirection(shot,d,prev){
 if(shot.item||d.low)return
 const words=shot.text.toLowerCase()
 const answer=/\b(replied|reply|answered?|responded|nodded|laughed|smiled|agreed|listened)\b/.test(words)
 const speech=shot.action==='speak'||/\b(talk(?:ed|ing)?|told|tell|asks?|asked|say|said|says|chat(?:ted)?|whispered|spoke|speaking|explained|called out|thanked|promised)\b/.test(words)
 const partner=/\b(friend|colleague|coworker|sister|brother|father|mother|mom|dad|coach|teacher|partner|buddy|neighbor|we|us|each other)\b/.test(words)
 const other=/\b(she|he|they)\b/.test(words)||/^(?:then |but |and )?(?:my|the) \w+ (?:asked|told|said|spoke|smiled|replied|answered|laughed|explained)/.test(words)
 const conversation=d.shared&&prev?.duo
 const walking=partner&&['move','run'].includes(shot.action)
 const singing=/\b(sang|sing|sung|hummed|singing)\b/.test(words)&&!/\b(stopped|quit|never|couldn't|didn't|afraid)\b/.test(words)
 const laugh=/\b(laugh(?:ed|ing)?|giggle(?:d)?|chuckle(?:d)?)\b/.test(words)
 if(singing&&!speech&&shot.outcome!=='negated'){
  const at=plan.words.slice(shot.start,shot.stop).find(w=>/^(sang|sing|sung|hummed|singing)\b/i.test(w.w))
  d.song=at?.a??shot.cue
  d.chorus=/\b(we|together)\b/.test(words)
 }
 if(laugh&&!['negated','hypothetical'].includes(shot.outcome))d.laugh=other?'guest':'lead'
 d.nervous=/\b(scared|afraid|nervous|terrified)\b/.test(words)&&shot.action==='speak'&&!/\b(not|never|wasn't)\b/.test(words)
 d.relief=/\b(easy|easier|relieved|happy|proud|delighted|confident|wonderful|great|smiled)\b/.test(words)&&
  !/\b(not|never|wasn't|no|hardly)\b/.test(words)&&!['negated','goal_missed'].includes(shot.outcome)
 if(!ensemble.dialogue)return
 const followUp=conversation&&prev.speaker&&/\?\s*["”]?$/.test(words)
 if(!(followUp||walking||d.song!==undefined&&(partner||conversation||other)||(speech||answer)&&(partner||other||conversation)||partner&&/\b(met|meet|greeted|sat|together)\b/.test(words)))return
 if(/\b(alone|myself|nobody|no one|video call)\b/.test(words))return
 d.duo=true
 d.walking=walking
 d.seated=!walking&&!d.table.length&&!/\b(stand|stood|rise|rose|never|not)\b/.test(words)&&
   (/\b(sat|sit|sitting|seated)\b/.test(words)||!!(conversation&&prev.seated))
 d.view=walking?'walk':conversation&&(speech||answer)&&prev.view==='pair'?'two-shot':'pair'
 if(laugh&&!speech)d.view='laugh'
 d.speaker=followUp?prev.speaker:(d.song!==undefined||speech||/\b(replied|answered|responded)\b/.test(words))?(other?'guest':'lead'):''
}
function seatedPose(j){
 // Shift the upper body as one unit. Feet remain on the existing floor.
 for(let k=0;k<7;k++)j[k][1]+=60
 j[7]=[56,-69];j[8]=[41,0]
 j[9]=[66,-78];j[10]=[79,0]
 line([-24,-72,-30,0],8,ink)
 line([32,-72,37,0],8,ink)
 rect(-34,-79,77,12,'#69ccc9',ink,4,5)
 rect(-39,-147,12,74,'#69ccc9',ink,4,5)
}
function conversation(){
 const d=setup(),cue=d.song??min(q.cue,q.at+.43)
 drawRestingProps(d)
 if(d.walking){
  const travel=205*smooth(u)
  walkCycle(72+travel,651,1.14,travel,u,1,null)
  walkCycle(244+travel,641,1.07,travel+41,u,1,null,true)
  return
 }
 const inhale=q.action==='breathe'&&d.song>q.cue?sin(PI*go(t,q.cue,d.song)):0
 if(inhale>0)for(let i=0;i<2;i++)circ(148,390,65+49*inhale+i*20,null,'#ffffff96',3)
 for(const guest of [true,false]){
  const counter=guest&&d.table.length>0
  const x=guest?(counter?414:393):148,z=guest?1.14:1.22
  const who=guest?'guest':'lead'
  const laughing=d.laugh===who||d.laugh==='both'
  const talk=d.chorus||d.speaker===who||d.speaker==='both'
  const v=go(t,cue+(talk?0:.19),q.end)
  const wave=sin(PI*v),nod=sin(PI*cap(v*2.6))**2
  const scared=talk&&(d.nervous||q.expression==='scared')
  const question=talk&&/\b(ask(?:ed)?|why|what|how|when|where)\b/i.test(q.text)
  const greeting=!d.speaker&&/\b(met|meet|greeted|hello)\b/i.test(q.text)
  const engage=talk?wave*(.79+.21*cos(v*4*PI)):0
  const arm=question?engage:0
  const lean=(talk?10*wave:7*nod)+3*sin(3*t+(guest?2:0))
  const j=leadPose(0,0,1)
  j[1]=[0,-139];j[2]=[lean,-225+3*sin(3*t)]
  j[2][1]+=(laughing?7*wave*sin(t*16):0)-(guest?0:10*inhale)
  j[0]=[lean*1.4+2,j[2][1]-43+(talk?2:6)*nod]
  placeLegs(j,0,0,1)
  limb(j,2,3,4,-32-55*arm,-119+5*sin(t*3)-92*arm,1,59)
  const lift=greeting?wave:0
  const folded=scared?wave:0
  const right=[36+(counter?49:64)*engage+lift*(42+15*sin(t*11)), -135-(counter?112:88)*engage-(talk?0:10*nod)-lift*139]
  limb(j,2,5,6,...tweenPoint(right,[18,-192],folded),1,60)
  const listenItem=q.listeningItem&&who===q.recipient?q.listeningItem:''
  if(listenItem)limb(j,2,5,6,58,-182,1,63)
  if(talk&&q.action==='stop')limb(j,2,5,6,95,-221-12*wave,1,62)
  shadow(x,653,88,10)
  layer(x,650,0,z,()=>{
   if(guest)c.scale(-1,1)
   if(d.seated)seatedPose(j)
   const expression=laughing?'joy':scared?'worried':d.chorus?'smile':talk?q.expression:wave>.55?'smile':'focused'
   actor(j,expression,{guest,freeArms:!listenItem,seated:d.seated,talk:talk&&t>=cue,cue,blink:!guest&&inhale>.26,look:.72,
    down:guest?-.21:.15,angle:talk?-.047+.074*nod:.13*nod})
   if(!guest)checkFeet(0)
   if(listenItem){
    const [gx,gy]=measureProp(listenItem).grip
    artProp(listenItem,j[6][0]-gx,j[6][1]-gy)
    handFront(j[6])
   }
   if(talk&&engage>.14){
    const [hx,hy]=j[6]
    line([hx-5,hy+1,hx+9,hy-3],6)
    line([hx,hy,hx+1,hy-7],4)
   }
  })
  if(talk&&d.song!==undefined&&t>d.song)singingNotes(x,guest)
 }
}
function singingNotes(x,guest){
 const d=setup()
   for(let i=0;i<2;i++){
    const r=((t-d.song)*.78+.5*i)%1
    fade(min(1,r*5,(1-r)*4),()=>layer(x+(guest?-1:1)*(58+38*r),297-119*r,.11,.8,()=>{
     line([0,0,0,-29,14,-24],8);line([0,0,0,-29,14,-24],4,lemon);circ(-6,0,9,lemon,ink,2,6)
    }))
   }
}
function stagePerformance(shot,d,prev){
 pairDirection(shot,d,prev)
 if(d.duo)return
 if(!shot.item&&!d.low){
  if(d.song!==undefined)d.view='medium'
  else if(d.laugh)d.view='reaction'
  else if(d.view==='reaction'&&d.shared&&prev.view==='reaction')d.view='near'
  if(d.relief)d.gesture='sigh-relief'
  if(shot.action==='inspect'&&shot.direction==='up'&&d.shared&&prev.action==='breathe')d.gesture='hold-pose'
  if(d.laugh==='lead')d.gesture='laugh-hard'
  if(d.song!==undefined&&shot.action!=='breathe')d.gesture='present'
 }
 const a=shot.action
 const continuous=d.shared&&prev.night===d.night&&!prev.low&&!d.low
 const held=continuous&&d.startHeld&&d.id===prev.id&&!d.parked&&
   ['reach','hold','read','react','work','inspect'].includes(prev.action)&&
   ['read','place','hold','react','inspect','drink','eat','work','move'].includes(a)&&
   !['instrument','liquid','plant','tech','container','rig','furniture'].includes(shot.kind)
 d.join=!!held
 if(held&&prev.insert)d.join=false
 if(held&&!prev.insert)d.view=prev.view
 // A new angle must reveal information, never enlarge an absent prop.
 if(shot.binding==='absent'||shot.end-shot.at<1.32||d.low)return
 const insert=shot.kind==='instrument'&&a==='inspect'?'strings':
  shot.item==='drawer'&&a==='open'?'handle':
  shot.item==='backpack'&&a==='inspect'&&d.opening?'zipper':
  shot.item==='laptop'&&a==='inspect'&&(shot.extra==='battery'||shot.outcome==='goal_met'||shot.features.includes('green'))?'screen':
  a==='grow'&&d.id==='planter'?'sprout':
  shot.kind==='message'&&(a==='work'||a==='inspect'&&/\b(scroll(?:ed|ing)?|swip(?:e|ed|ing))\b/i.test(shot.text))&&held?'scroll':''
 if(insert&&prev?.insert!==insert){d.insert=insert;d.view='insert';d.join=false}
}
function shotCamera(d,shot){
 if(d.insert){
  const cameras={strings:[2.04,247,404],handle:[2.03,296,506],
   zipper:[1.98,d.stand-64,393],screen:[3.02,d.stand+45,423],
   sprout:[2.29,d.planter-12,391],scroll:[2.22,234,346]}
  return cameras[d.insert]
 }
 if(shot.kind==='control'&&d.view==='near')return [1.22,268,446]
 if(d.view==='exchange')return [1.09,270,407]
 if(d.view==='door')return [1,270,405]
 if(d.view==='laugh')return [1.82,d.laugh==='guest'?364:179,d.seated?422:354]
 if(d.view==='two-shot')return [1.18,270,347]
 if(d.view==='pair')return [1.08,270,403]
 if(d.view==='reaction')return [1.81,d.table.length?178:263,328]
 if(shot.kind==='instrument'&&d.view==='near')return [1.58,252,378]
 if(d.view==='near')return [1.34,247,376]
 if(d.view==='detail'){
  if(shot.kind==='plant')return d.planter>335?[1.29,274,378]:[1.46,252,378]
  return [1.48,253,380]
 }
 return [1,270,405]
}
