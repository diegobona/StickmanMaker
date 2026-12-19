// A continuous, word-timed diagram. The stage is seekable and does not depend
// on how the director split narration into shots or on the previous draw call.
function motionAt(now){
 const {events}=plan.trajectory
 const at=e=>!e?plan.seconds:e.start?plan.words[e.start].a:0
 const i=events.findLastIndex(e=>at(e)<=now),e=events[i]
 const start=at(e),end=at(events[i+1])
 return {kind:e.kind,start,end,cue:e.trigger,prev:events[i-1]?.kind,next:events[i+1],r:go(now,start,end)}
}
function motionDirection(shot){
 const {kind}=motionAt((shot.at+shot.end)/2)
 const field=plan.trajectory.events.some((e,i,events)=>
  (e.kind==='throw'||e.kind==='flight')&&plan.words[e.start].a<shot.end&&
  (i===events.length-1||plan.words[events[i+1].start].a>shot.at))
 return {id:shot.item,action:shot.action,view:kind,streak:1,space:field?'field':'diagram',
  venue:field&&inType(shot.item,'sport')?'sports field':'',night:false}
}
function flyingObject(x,y,r,angle){
 // At icon scale the cutout needs a keyline against both the grass and the grid.
 const item=plan.trajectory.item
 if(!['rock','american-football','rugby-football'].includes(item)){
  circ(x+1,y+4,r+2,'#0f182e35')
  circ(x,y,r,white,ink,max(2.2,r*.039))
 }
 icon(item,x,y,r*2.18,angle)
}
function motionTitle(label,col=white,y=155){
 font(23,'Pop')
 const width=min(462,c.measureText(label).width+54)
 rect(270-width/2,y-30,width,46,ink,null,0,23)
 str(label,270,y+1,23,col,'Pop','center',0,ink,width-30)
}
function speedLines(x,y,r,elapsed,strength=1){
 for(let i=0;i<14;i++){
  const f=(i*.629+elapsed*(1+i%4*.25))%1
  const h=y+(i/6.5-1)*r*.88
  const a=x-r*.78-13-f*130
  fade((1-f)*strength,()=>line([a-15-(i%5)*37,h,a,h],i%3+2,i%3?white:lemon))
 }
}
function fieldPlate(progress){
 const img=backgrounds.get(setup().plate)
 if(img)c.drawImage(img,-54*progress,-62,594,1056)
 else {
  bg(grad('#73c8f2','#ffeed6',45,490))
  for(let i=0;i<4;i++)cloud(i*194-140*progress,178+i%2*102,.8)
  for(let i=0;i<10;i++)circ(i*98-154*progress,504,89,i%2?mint:'#6dc2a0')
  rect(-4,509,550,490,grad(mint,'#7dab61',490,810))
  rect(-4,617,550,400,tan,ink,3)
 }
}
// Weight transfer, stride, shoulder rotation, then release. Use the actual
// wrist as the launch point so the ball cannot detach during the backswing.
function pitchingPose(e,now){
 const release=e.cue,wind=min(.46,(release-e.start)*.48)
 const prep=smooth(go(now,e.start,release-wind)),whip=smooth(go(now,release-wind,release))
 const finish=smooth(go(now,release,release+.69)),push=whip-.32*finish
 const x=180-15*prep+28*push,y=646,z=1.12
 const j=leadPose(x,y,z),sx=x-14*prep+54*push,sy=397+9*prep-12*whip+25*finish
 j[1]=[x,498+14*prep+11*push];j[2]=[sx,sy];j[0]=[sx+5+22*push,sy-49]
 const lift=sin(PI*prep),step=sin(PI*whip)
 limb(j,1,7,8,140,y,-1,85)
 limb(j,1,9,10,215+57*whip,y-48*lift-22*step,-1,85)
 limb(j,2,3,4,sx+95-165*whip,sy+33-38*prep+92*whip,1,63)
 const theta=mix(-2.68,-.22,whip)+1.58*finish
 const wrist=tweenPoint([267,433],[sx+120*cos(theta),sy+120*sin(theta)],prep,-66)
 limb(j,2,5,6,...wrist,-1,64)
 return {j,z,prep,whip,push,finish,y,step,lift}
}
function throwObject(e){
 fieldPlate(0)
 const {j,z,prep,whip,push,finish,y,step,lift}=pitchingPose(e,t)
 shadow(193,652,118,13)
 putActor(j,z,finish>.7?'o':'focused',{angle:-.09*prep+.26*push,look:.96,down:-.21,cue:e.cue-.15,behind:whip<.81})
 checkFeet(y,lift+step>.001?[8]:[8,10])
 const r=go(t,e.cue,e.end),from=pitchingPose(e,e.cue).j[6]
 const ball=tweenPoint(r?from:j[6],[504,391],r,26)
 if(r>0){
  line([...from,'q',(from[0]+ball[0])/2,(from[1]+ball[1])/2-52*r*r,...ball],2.7,'#ffffffaa')
  clip(from[0]-21,260,269,240,()=>speedLines(...ball,24,t,go(r,0,.3)))
 }else checkGrip(ball)
 flyingObject(...ball,24,r*5-prep*.5)
 if(!r)handFront([ball[0]-10,ball[1]+13],-.3)
 sampleObject(...ball,ball[1]+24)
}
function trackFlight(e){
 const dt=t-e.start,fast=smooth(go(t,e.cue,min(e.end,e.cue+.86)))
 fieldPlate(e.r)
 fade(.12+.20*fast,()=>bg(ink))
 const x=185+124*e.r,y=402-26*sin(PI*e.r),r=42+49*ease(e.r)
 for(let i=0;i<24;i++){
  const phase=(i*.318+dt*(.47+i%3*.08)+fast*1.42)%1
  const h=201+(i*127)%415
  fade(.12+fast*.33,()=>line([640-830*phase,h,700-830*phase+fast*91,h],1+i%4,white))
 }
 const pulse=go(t,e.cue,e.cue+.76)
 fade(.85*sin(pulse*PI),()=>{
  circ(x,y,r+220*pulse,null,white,4,r+220*pulse)
  burst(x,y,32,r+18+112*pulse,78,t*.025,lemon,TAU,2.8)
 })
 speedLines(x,y,r,dt*2.5,.63+.36*fast)
 flyingObject(x,y,r,dt*1.9)
 sampleObject(x,y,y+r)
 if(plan.trajectory.percent)fade(fast,()=>motionTitle(plan.trajectory.percent+'% OF LIGHT SPEED',lemon,197))
}
function diagramPaper(){
 bg(grad('#102338','#1a4059',0,830))
 for(let x=14;x<540;x+=32)line([x,-5,x,962],1,'#90ceff13')
 for(let y=0;y<962;y+=32)line([-5,y,545,y],1,'#90ceff13')
}
function speedComparison(e){
 diagramPaper()
 // Both lanes share a time base and start line. The distance ratio is schematic.
 const span=e.end-e.start,laps=max(1,Math.round(span/4.15))
 const run=e.r*laps,phase=run%1,w=go(phase,.07,.79)
 const atEnd=floor(run)===laps-1,hide=atEnd?0:smooth(go(phase,.88,1))
 const light=plan.trajectory.percent
 const zoom=atEnd&&e.next?.kind==='flow'?smooth(go(phase,.66,1)):0
 const px=77,dist=383
 fade(1-zoom,()=>{
  str('SAME TIME',304,157,31,white)
  clock(174,145,.47,TAU*w)
  rect(46,182,448,6,'#456176',null,0,3)
  rect(46,182,448*w,6,lemon,null,0,3)
  str('NOT TO SCALE',270,673,15,'#a7c4d2')
  for(const lane of [0,1]){
   const y=330+218*lane,hue=lane?orange:mint
   const label=lane?(light?light+'% LIGHT SPEED':'FASTER'):(light?'NORMAL SPEED':'SLOWER')
   rect(25,y-105,490,190,lane?'#512f36':'#0d5059',hue,2,24)
   str(label,50,y-64,23,lane?'#ffad7e':mint,'Pop','left')
   for(let i=0;i<=10;i++){
    const x=px+dist*i/10
    line([x,y+49,x,y+(i%5?55:62)],2,white)
    if(i%5===0)line([x,y-42,x,y+46],1.5,'#ffffff50')
   }
   line([px,y+46,px+dist,y+46],2.5,white)
   const dx=dist*w*(lane?1:(light ? .07 : .32)),x=px+dx
   fade((1-hide)*smooth(go(phase,0,.065)),()=>{
    line([px,y,x,y],7,hue)
    for(let i=1;i<=4;i++)if(dx>i*48)fade(.38-i*.07,()=>flyingObject(x-i*48,y,30,dx*.02-i))
    if(lane&&w>0&&w<1)clip(px,y-42,dist,84,()=>speedLines(x,y,28,t))
    flyingObject(x,y,30,dx*.018)
   })
   if(lane)currentStats().fastDistance=max(currentStats().fastDistance||0,dx)
   else currentStats().slowDistance=max(currentStats().slowDistance||0,dx)
  }
 })
 if(zoom)fade(zoom,()=>flyingObject(mix(460,260,zoom),mix(548,409,zoom),mix(30,90,zoom),t*.8))
}

// Streamlines split outside the silhouette and rejoin downstream. In the next
// frame of reference, dots have fixed world positions until the leading edge
// reaches them. No particle may flash before a contact word.
function molecule(x,y,r,a){
 const dx=cos(a)*r*.58,dy=sin(a)*r*.58
 circ(x-dx,y-dy,r,pale,'#268aa1',1.4)
 circ(x+dx,y+dy,r,'#65cde7','#146d8d',1.4)
 circ(x+dx-1,y+dy-1,r*.31,white)
}
function streamPast(e){
 const dt=t-e.start,x=260,y=409,r=90
 const contrasted=plan.trajectory.percent&&e.prev==='comparison'
 if(contrasted)str('NORMAL SPEED',270,100,19,mint)
 motionTitle('AIR FLOWS AROUND',mint,145)
 const bend=(x0,h)=>y+h+(h<0?-1:1)*(119-.34*abs(h))*Math.exp(-((x0-x)**2)/16400)
 for(const h of [-148,-91,-46,-12,12,46,91,148]){
  const curve=[]
  for(let j=-20;j<=560;j+=8)curve.push(j,bend(j,h))
  line(curve,1.8,'#76eed599')
  for(let i=0;i<7;i++){
   const px=572-(i*86.8+abs(h)*3+dt*152+(h<0?31:0))%608
   const py=bend(px,h)
   line([px,py,px+19,bend(px+19,h)],2.8,'#77eef3b5')
   molecule(px,py,5.2,t*5+i)
  }
 }
 speedLines(x,y,r,t,.53)
 flyingObject(x,y,r,t*.8)
 sampleObject(x,y,y+r)
}
function particleFront(e){
 const hit=e.kind==='contact',arrive=hit?e.cue:e.next?.kind==='contact'?e.next.trigger:e.end
 const since=hit&&e.prev==='suspended'?motionAt(e.start-.0001).start:e.start
 const elapsed=t-arrive,reach=go(t,since,max(since+.001,arrive))
 const r=84,y=409,x=hit&&elapsed>=0?186+264*go(t,arrive,e.end):mix(92,186,reach)
 const stats=currentStats()
 if(plan.trajectory.percent)str(plan.trajectory.percent+'% LIGHT SPEED',270,105,19,'#ffad7e')
 const title=hit&&elapsed>=0?'DIRECT IMPACT':hit&&e.prev!=='suspended'?'APPROACH':'ALMOST STILL'
 motionTitle(title,hit&&elapsed>=0?lemon:pale,156)
 speedLines(x,y,r,t*1.65,.85)
 const drift=1-smooth(go(t,since,since+max(.001,min(arrive-since,1.45))))
 let contacts=[]
 for(let i=0;i<10;i++)for(let j=-5;j<=5;j++){
  const px=270+i*37+11*abs(sin(i*13+j*7)),py=y+j*38+8*sin(i+j*16)
  const dy=py-y
  const front=abs(dy)<r?sqrt(r*r-dy*dy):0
  const overlap=x+front-px
  if(front&&overlap>=0&&hit&&elapsed>=0){
   if(overlap<36)contacts.push([x+front,py,overlap/36])
   continue
  }
  molecule(px+10*drift*sin(t*8+i*6+j),py+12*drift*cos(t*9+j*7),5.8,i*7+j*3+drift*3)
 }
 flyingObject(x,y,r,reach*1.5+max(0,elapsed)*1.3)
 sampleObject(x,y,y+r)
 if(contacts.length){
  stats.contacts=(stats.contacts||0)+1
  stats.firstContact??=t
  for(const [x0,y0,f] of contacts){
   fade(1-f,()=>{
    circ(x0,y0,9+29*f,'#ff83214f',orange,3)
    spark(x0,y0,13+16*f,lemon,f)
    burst(x0,y0,5,13+18*f,18,-1.35,lemon,2.7,3)
   })
  }
 }
}
function illustrateMotion(){
 const e=motionAt(t),stats=currentStats()
 stats.phases??={}
 stats.phases[e.kind]=(stats.phases[e.kind]||0)+1
 if(e.kind==='throw')return throwObject(e)
 if(e.kind==='flight')return trackFlight(e)
 if(e.kind==='comparison')return speedComparison(e)
 diagramPaper()
 if(e.kind==='flow')return streamPast(e)
 particleFront(e)
}
