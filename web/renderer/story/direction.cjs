// Stage directions are derived from the validated timeline only. No scene ID, file
// path, topic switch or randomness can affect the staging of the same performance.
function probeStage(){
 for(let i=0;i<plan.seconds*F;i++){
  const now=i/F,n=plan.shots.findLastIndex(x=>x.at<=now)
  draw(now,plan.shots[n],n)
 }
 saveMotionReport()
}
const directions=[]
const physical = (o)=>['potted-plant','seedling','flowerpot'].includes(o)?'planter':o
const library = require('../../story/catalog.json')
const inType=(o,kind)=>library.types[kind]?.split(' ').includes(o)
const containsAny=(tokens,list)=>list.some(k=>tokens.has(k))
function chooseLocation(shot,prev){
 const words=new Set(shot.text.toLowerCase().match(/[a-z]+/g))
 const names=(...keys)=>containsAny(words,keys)
 const {kind,item,setting}=shot
 const fallback=prev?.space||'lounge'
 if(kind==='rig'||setting==='road')return 'road'
 // A crowd may be hypothetical or merely the audience of a message.
 // Require a venue, a stage action or an actual audience reaction to relocate.
 const performanceSpace=names('theater','theatre','concert','stage')
 const liveCrowd=names('audience','crowd')&&names('clapped','clapping','roared','applauded','applauding','cheered','cheering')
 const absentVenue=/\b(no|not|never|without|isn't|wasn't|didn't|don't|doesn't)\b[^.,;!?]{0,40}\b(stage|concert|theatre|theater|audience|crowd)\b/i.test(shot.text)
 if((performanceSpace||liveCrowd)&&!absentVenue||setting==='studio'&&kind==='instrument')return 'theatre'
 if(setting==='water'||names('beach','ocean','shore'))return 'coast'
 if(setting==='sky'||names('clouds','airport'))return 'sky'
 if(setting==='outside'||names('park','meadow','outdoors','playground'))return 'park'
 if(names('library','bookstore'))return 'library'
 if(names('cafe','cafeteria','restaurant'))return 'cafe'
 if(names('office','workshop','workplace'))return 'workshop'
 if(names('bedroom','bed','bedside','sleep','pillow','woke')||shot.features.includes('morning')&&
     (kind==='message'||shot.direction==='up'))return 'bedroom'
 if(setting==='kitchen'||names('kitchen','fridge','stove','oven'))return 'kitchen'
 if(names('greenhouse','nursery','garden')||kind==='plant'&&item!=='deciduous-tree')return 'sunroom'
 if(names('hallway','doorway','coat','entryway','shoes')||item==='door'||kind==='container'&&fallback==='kitchen')return 'foyer'
 if(setting==='desk'||kind==='tech'&&fallback==='lounge')return 'workshop'
 if(kind==='food'&&['lounge','kitchen'].includes(fallback))return 'kitchen'
 if(kind==='reading'&&fallback==='lounge')return 'library'
 if(kind==='instrument'&&fallback==='lounge')return 'theatre'
 if(item==='window'&&fallback==='kitchen'&&!names('kitchen'))return 'bedroom'
 if(setting==='night'&&kind==='message')return 'bedroom'
 if(setting==='room'&&['park','sky','road','coast'].includes(fallback)&&
    (names('room','indoor','indoors','home','house','apartment')))return 'lounge'
 return fallback
}
function directStage(){
 let prev=null,holding='',slot=new Map(),locations=new Map(),seen=new Map(),floorItem='',floorOther='',plantAt=316
 for(const [n,shot] of plan.shots.entries()){
  if(plan.pov){
   directions.push(povDirection(shot))
   continue
  }
  if(plan.disguise){
   directions.push(disguiseDirection(shot))
   continue
  }
  if(plan.fixtures){
   directions.push(fixtureDirection(shot))
   continue
  }
  if(plan.conversation){
   directions.push(conversationDirection(shot))
   continue
  }
  if(plan.encounter){
   directions.push(encounterDirection(shot))
   continue
  }
  if(plan.memory){
   directions.push(memoryDirection(shot))
   continue
  }
  if(plan.support){
   directions.push(supportDirection(shot))
   continue
  }
  if(plan.trajectory){
   directions.push(motionDirection(shot))
   continue
  }
  const site=shot.spaceCue
  const venue=site?.venue??(plan.spatial?'':sceneVenue(shot,prev))
  const origin=site?.origin?directions.findLast(v=>!v.site):null
  const space=origin?.space??site?.fallback??(venue&&venue===prev?.venue?prev.space:chooseLocation(shot,prev))
  const location=origin&&site.plane==='real'?origin.location:site?[site.plane,site.place||space,site.side].join('/'):venue||space
  const {action:a,kind,item,setting,features:f}=shot
  const night=site?.night??(setting==='night'||f.includes('night')||(/\b(evening|midnight|dusk)\b/i.test(shot.text))||
    (!!prev?.night&&!f.includes('morning')&&!/\b(day|daylight|noon|sunrise|tomorrow)\b/i.test(shot.text)))
  const id=physical(item), startHeld=!!item&&id===holding
  let here=locations.get(location)
  if(!here){here=new Map();locations.set(location,here)}
  // The actual table anchor persists until the item is picked up or moved.
  // Retain the most recently used neighbor. When both table slots are in
  // use, frame the next pair rather than stacking props on top of each other.
  const neighbor=[...here].filter(([key])=>key!==id).at(-1)
  const free=!neighbor||neighbor[1]>350?315:(kind==='food'?392:397)
  const stand=here.get(id)??free
  const shared=prev&&prev.location===location&&(!shot.mode||(plan.shots[n-1].mode==='memory')===(shot.mode==='memory'))
  const prevShot=plan.shots[n-1]
  const parked=here.has(id)||shot.parked
  const movable=!!item&&shot.binding!=='absent'&&!['plant','tech','furniture','control','fixed'].includes(kind)
  const pull=movable&&a==='reach'&&(!startHeld||shot.interaction==='pickup')
  if(movable&&a==='place'){
   for(const [o,pos] of here)if(abs(pos-stand)<60)here.delete(o)
   here.set(id,stand);holding=''
  }
  else if(a==='release'){here.delete(id);holding=''}
  else if(pull||(movable&&['hold','drink','eat','read'].includes(a)&&kind!=='container')){
   holding=id
   for(const room of locations.values())room.delete(id)
  }else if(a==='move'&&item==='door'){}else if(!item||item!==prevShot?.item)holding=''
  const deskUnder=item==='desk'&&f.includes('under')
  const low=deskUnder||shared&&prev?.low&&(['show','react'].includes(a)||a==='reach'&&id===floorItem)
  if(low&&a==='show'){floorItem=item;floorOther=shot.extra}
  if(!low){floorItem='';floorOther=''}
  const planter=plantAt
  if(a==='hold'&&id==='planter'&&['left','right'].includes(shot.direction))plantAt=cap(plantAt+(shot.direction==='left'?-57:57),288,395)
  let view=shot.camera==='wide'?'wide':shot.camera==='close'?'near':'medium'
  if((kind==='instrument'&&a==='inspect')||(['power','plant','container'].includes(kind)&&
      (a==='use'||a==='inspect'&&shot.camera==='close')&&shot.binding!=='absent')||
      (a==='grow'&&kind==='plant')||a==='open'&&item==='drawer')view='detail'
  if(!item&&a!=='move'&&a!=='run'&&!low&&a!=='celebrate'&&shot.camera!=='wide')view='reaction'
  if(low||item==='door'||item==='window')view='wide'
  if(shared&&prev.view===view&&view==='medium'&&a!=='place'&&kind!=='rig'&&!startHeld)view='near'
  if(shared&&prev.view===view&&view==='near'&&kind!=='rig')view='medium'
  if(kind==='instrument'&&a==='breathe')view='near'
  const table=[...here].filter(([o])=>o!==id).slice(id?-1:-2)
  const opening=slot.get(id)??0
  if(a==='open'||a==='close')slot.set(id,a==='open'?1:0)
  const same=shared&&id&&id===prev.id
  const handoff=!!(same&&startHeld&&prevShot.action==='reach')
  if(shot.interaction==='transfer'){holding=id;here.delete(id)}
  if(shot.interaction==='carry')holding=id
  const carry=holding
  const streak=shared&&prev.view===view&&prev.action===a&&prev.id===id?prev.streak+1:1
  const key=space+'-'+view
  const alter=(seen.get(key)||0)%2===1
  seen.set(key,(seen.get(key)||0)+1)
  const footDown=shot.direction==='down'&&f.includes('hit')
  const onFloor=shared&&(prev.footDown||prev.onFloor)
  const d={id,space,location,venue,night,view,footDown,onFloor,action:a,low:!!low,floorItem,floorOther,planter,shared:!!shared,parked,pull,stand,table,
    opening,startHeld,handoff,carry,streak,alter,wasMoving:!!same&&prevShot.moving,
    growth:prevShot?.growth||0}
  if(kind==='control'){
   d.panel=item==='machine'||!!(shared&&prev.panel)
   d.button=f.find(x=>['green','red','blue','yellow'].includes(x))||
    (shared&&prev.button)||'green'
   if(a==='reach'||a==='use')d.view='near'
  }
  if(!item&&!d.low)d.gesture=shot.features?.includes('wave')?'wave':gestureFor(a,shot.expression)
  // Allow a held object to survive a pause until a later explicit use.
  if(shared&&!item&&prev.carry&&['react','think','breathe','close','open'].includes(a)){
   const future=plan.shots.slice(n+1,n+4).find(x=>x.item)
   if(future?.item===prev.carry&&['hold','place','read','inspect','drink','eat'].includes(future.action)){
    d.restItem=prev.carry
    d.carry=holding=prev.carry
   }
  }
  d.bench=!!(shared&&prev.bench&&d.startHeld||d.pull||d.parked||d.table.length||a==='place')
  stagePerformance(shot,d,prev)
  if(shot.mode)castDirection(shot,d,prev)
  if(d.duo||a==='move'||a==='run')d.gesture=null
  d.camera=shotCamera(d,shot)
  if(d.join&&prev.camera&&prev.view===d.view)d.camera=prev.camera
  if(shot.layout){
   const g=shot.layout,feet=g.objects.every(o=>o.pos==='foot')
   d.view=feet?'feet':g.scale?'scale':g.dimension==='flow'?'heat':'collection'
   d.camera=feet?[1.4,269,500]:g.scale?[g.gravity?1.06:g.world?1.08:1.025,270,419]:
    g.dimension==='flow'?[1.34,270,418]:g.dimension==='temperature'?[1.18,270,400]:
    g.objects.length>2?[1,270,407]:[g.dimension==='feel'?1.18:1.08,270,403]
   d.insert='';d.duo=false;d.join=false
   d.mainGuest=ensemble.dialogue&&shot.performer==='guest'
  }
  d.streak=shared&&prev.view===d.view&&prev.action===a&&prev.id===id?prev.streak+1:1
  if(shot.handling)handlingDirection(shot,d,prev)
  if(site)directView(d,shot,prev)
  if(shot.coverage!==undefined)cameraDirection(d,shot,prev)
  if(shot.blocking){
   const e=shot.blocking
   d.view=e.kind
   d.mainGuest=e.actor==='guest'
   d.camera=[1,270,405]
   d.join=false
   d.streak=1
  }
  directions.push(d)
  prev=d
 }
}
const setup=()=>directions[index]
function useWipe(k){
 if(plan.shots[k]?.coverage!==undefined||plan.shots[k-1]?.coverage!==undefined)return false
 if([plan.shots[k-1],plan.shots[k]].some(s=>s?.handling?.events.some(e=>e.end>=plan.shots[k]?.at-.18&&e.at<=plan.shots[k]?.at+.18)))return false
 if(plan.trajectory||plan.support||plan.memory||plan.encounter||plan.conversation||plan.fixtures||plan.disguise||plan.pov)return false
 const from=directions[k-1],to=directions[k]
 return !!to&&!!from&&(from.location!==to.location||from.night!==to.night)&&
   plan.shots[k].end-plan.shots[k].at>1
}
function lens(n){
 if(plan.shots[n]?.blocking)return {z:1,tx:0}
 if(plan.shots[n]?.coverage!==undefined||plan.shots[n]?.handling?.events.length)return {z:1,tx:0}
 if(plan.trajectory||plan.support||plan.memory||plan.encounter||plan.conversation||plan.fixtures||plan.disguise||plan.pov)return {z:1,tx:0}
 const d=directions[n],sway=sin(PI*u)
 if(!d||d.space==='road')return {z:1.012+.026*sway,tx:0}
 return {z:1.012+.021*(d.join?1:smooth(u)),tx:(d.alter?1:-1)*2*sway}
}
// Independent observations in final frame coordinates, including inner cameras.
let lastActor
const samples=new Map()
function projected(x,y){
 const m=c.getTransform()
 return [(m.a*x+m.c*y+m.e)/s,(m.b*x+m.d*y+m.f)/s]
}
function currentStats(){
 if(!samples.has(index))samples.set(index,{frames:0,handFrames:0,feet:0,maxGripError:0,maxFloorError:0,
  maxStep:0,headMin:960,headMax:0,objectBottom:0,poses:0,acting:0,blinks:0,guestFrames:0,speaking:0})
 return samples.get(index)
}
function sampleActor(j){
 const stats=currentStats()
 lastActor=j.map(pt=>projected(...pt))
 const headY=lastActor[0][1]
 stats.headMin=min(stats.headMin,headY)
 stats.headMax=max(stats.headMax,headY)
 stats.poses++
}
function checkGrip(pt,hand=6){
 const stats=currentStats()
 const target=projected(...pt)
 const dist=Math.hypot(target[0]-lastActor[hand][0],target[1]-lastActor[hand][1])
 stats.maxGripError=max(stats.maxGripError,dist)
 stats.handFrames++
}
function checkFeet(floorY,feet=[8,10],joints=null){
 const stats=currentStats()
 for(const foot of feet){
  // A rotated insert has a slanted baseline in screen space.
  const y=projected(joints?.[foot][0]??0,floorY)[1]
  stats.maxFloorError=max(stats.maxFloorError,abs(lastActor[foot][1]-y))
  stats.feet++
 }
}
function sampleObject(x,y,bottom){
 const stats=currentStats(),mapped=projected(x,y)
 stats.objectBottom=max(stats.objectBottom,projected(x,bottom)[1])
 if(setup().join&&!stats.last){
  const before=samples.get(index-1)?.last
  if(before)stats.joinDelta=Math.hypot(mapped[0]-before[0],mapped[1]-before[1])
 }
 if(stats.last)stats.maxStep=max(stats.maxStep,Math.hypot(mapped[0]-stats.last[0],mapped[1]-stats.last[1]))
 stats.last=mapped
}
function saveMotionReport(){
 const byShot=directions.map((d,i)=>{
  const {last,previousObjects,propPositions,...data}=samples.get(i)
  const role=plan.shots[i]
  const spatial=d.site?{site:d.site,camera:d.camera,plate:d.plate||''}:{}
  return {n:i+1,actor:role.actor,recipient:role.recipient,mode:role.mode,interaction:role.interaction,owner:role.ownerAfter,space:d.space,view:d.view,night:d.night,background:backgrounds.has(d.plate)?d.plate:'built-in',join:!!d.join,insert:d.insert||'',action:d.action,item:d.id,repeat:d.streak,...data,...spatial}
 })
 const checks={version:'performance-2',sets:[...new Set(directions.map(d=>d.space))],
  views:[...new Set(directions.map(d=>d.view))],byShot}
 fs.writeFileSync('motion.json',JSON.stringify(checks,(_,v)=>typeof v==='number'?+v.toFixed(3):v,2))
}
