// Fixed world geometry, variable camera. The two bodies use a single clock.
// All samplers are seekable, including while a cover or a single frame is drawn.
const seaLevel=322,shoreShelf=510,deepShelf=678
function supportDirection(shot){
 const m=plan.support,r=(shot.at+shot.end)/2
 const view=r<m.release?'surface':r<m.onset?'section':r<(m.land??m.measure??plan.seconds)?'descent':'depth'
 return {id:m.prop,view,space:'cross-section',location:'cross-section',action:shot.action,streak:1,night:false,venue:m.place}
}
function seabedAt(x){
 return 303+207*smooth(go(x,33,121))+168*smooth(go(x,221,411))
}
function bedLine(offset=0,rough=0){
 const pts=[]
 for(let x=-140;x<=680;x+=5)pts.push(x,seabedAt(x)+offset+rough*(sin(.023*x)+.32*sin(.09*x)))
 return pts
}
function paintTerrain(){
 const colors=['#ffda8b','#dfa065','#b76950','#874b50','#673c4a']
 for(let i=0;i<colors.length;i++){
  const y=[0,21,65,134,237][i]
  path([...bedLine(y,i?10+i*2:0),680,1080,-140,1080],colors[i],i?'#723e4777':ink,i?1.6:3)
 }
 line(bedLine(5),5.2,'#fff2a5')
 for(let i=0;i<230;i++){
  const x=(i*113.93)%680-60,dy=9+(i*39.07)%192
  circ(x,seabedAt(x)+dy,1+i%4,i%2?'#6d374533':'#ffe5ad59',null,0,1+i%2)
 }
 for(const [x,r] of [[18,21],[56,12],[96,9],[242,8],[272,13],[302,19],[385,7],[457,14],[509,25],[528,14]]){
  const y=seabedAt(x)
  circ(x+4,y+1,r*1.23,'#713f4c4a',null,0,r*.22)
  path([x-r,y-2,x-r*.66,y-r*.74,x+r*.32,y-r*.88,x+r,y-4,x+r*.57,y+1,x-r*.73,y+2],
    '#a56959',ink,1.8)
  line([x-r*.6,y-r*.55,x+r*.19,y-r*.7],2.9,'#f7bd7e')
 }
 // Flora stays rooted when the water is removed.
 for(const [x,z] of [[96,.57],[275,.73],[382,.58],[513,.92]]){
  const dry=smooth(go(t,plan.support.release,plan.support.release+1.18))
  layer(x,seabedAt(x),0,z,()=>{
   for(let i=-2;i<=2;i++){
    const dx=i*13+7*sin(2.1*t+i)*(1-dry),h=(49+8*cos(i*2))*(1-.72*dry)
    path([i*2,0,'q',-14, -h*.5,dx,-h,'q',dx+8,-h*.53,i*2,0],
      i%2?'#388f85':'#65ba8a',ink,2)
   }
  })
 }
 for(const [x,z] of [[125,7],[226,11],[333,8],[427,11],[478,7]]){
  const y=seabedAt(x)-1,pts=[]
  for(let j=0;j<10;j++)pts.push(x+cos(.63*j)*z*(j%2 ? .38 : 1),y+sin(.63*j)*z*(j%2 ? .38 : 1)*.68)
  path(pts,'#f67850','#a94337',1.1)
  circ(x,y-1,1.35,lemon)
 }
}
function coastalSky(){
 const im=backgrounds.get(setup().plate)
 bg(grad('#6fcbf2','#ffefbd',-10,seaLevel))
 if(im){
  // Read only the skyline band. The image never contains the animated surface.
  const w=584,h=w*im.height/im.width
  clip(-80,-390,700,seaLevel+390,()=>c.drawImage(im,-22,seaLevel-.65*h,w,h))
 }else{
  circ(395,128,46,'#fff2ab')
  for(let j=0;j<4;j++)cloud(j*191-35,128+(j%2)*80,.8)
  for(let j=0;j<9;j++)circ((j-1)*92,335,j%3*25+59,'#53ae9b')
 }
 rect(-60,seaLevel,670,680,grad('#fff6db','#ebbc86',seaLevel,724))
 // Distant gulls flap on different cycles. They remain above the original surface.
 for(let i=0;i<3;i++){
  const x=(t*12+77+36*i)%650-44,y=153+sin(i*4)*16+sin(t+i)*5
  const v=4*sin(t*4.8+i)
  line([x-10,y+v,'q',x-3,y-4,x,y+2,'q',x+5,y-4,x+10,y+v],1.8,'#25465c')
 }
}
function waterY(x,now){
 return seaLevel+3.2*sin(x*.049+now*2.95)+1.4*sin(x*.092-now*2.7)
}
function paintSea(alpha){
 if(alpha<=0)return
 fade(alpha,()=>{
  const pts=[]
  for(let x=-90;x<=640;x+=4)pts.push(x,waterY(x,t))
  path([...pts,650,970,-90,970],grad('#12e3e9','#034581',seaLevel,690),null)
  c.save();c.clip()
  for(let i=0;i<13;i++){
   const x=i*73-103+11*sin(i*3+t*.7)
   path([x,307,x+12+i%4*7,307,x-103,700,x-211,700],grad('#d1ffff57','#97f3ff00',325,665),null)
  }
  for(let i=0;i<38;i++){
   const x=i*133%603+6*sin(t*1.74+i),y=672-((i*97+t*(17+i%5*4))%355)
   if(y<seabedAt(x))circ(x,y,1+i%3,'#dbffff20','#ddffff9a',.9)
  }
  for(let j=0;j<15;j++){
   const x=(j*117+37*t)%670-70,y=seaLevel+8+7*(j%4)
   line([x,y,x+14+j%4*6,y],1.7,'#affff4a8')
  }
  c.restore()
  line(pts,6,'#0a6a84');line(pts,3.3,'#eeffff')
 })
}
function seaSpray(x,y,n,alpha){
 fade(alpha,()=>{
  for(let i=0;i<n;i++){
   const u=(t*1.78+i*1.41)%1,k=i%2?-1:1
   circ(x+k*(21+u*(19+i)),y-(7+i%5*3)*4*u*(1-u),2.7*(1-u)+.3,white)
  }
  for(let i=0;i<3;i++)circ(x,y+2+i*4,45+i*6+sin(t*5+i)*3,null,'#d7ffffee',2.2-i*.4,3+i)
 })
}
function vessel(x,level,d,roll){
 const k=plan.support.prop
 layer(x,level+d,roll,1,()=>{
  if(!['sailboat','boat','canoe','ship'].includes(k)){
   itemArt(k,0,-20,78,0)
   return
  }
  const sail=k==='sailboat',ship=k==='ship',w=k==='canoe'?62:79
  if(sail){
   line([-7,-7,-7,-127],5.5)
   path([-11,-115,-11,-33,-63,-33,'q',-32,-61,-11,-115],cream,ink,2.6)
   const wind=4*sin(t*3)
   path([0,-119,'q',45+wind,-95,61,-33,0,-33],white,ink,3)
   path([2,-94,'q',24,-80,46+wind*.42,-58,2,-58],orange,null)
   line([1,-52,47,-52],3.1,'#ec6034')
   line([-66,-30,65,-30],4)
   path([-8,-127,'q',-22,-135+wind,-42,-122+wind,-8,-114],orange,ink,2)
   circ(-7,-128,3,lemon,ink,1.7)
   line([-7,-124,-71,-19],1.25)
  }else if(ship){
   rect(-54,-67,45,47,white,ink,3,4)
   rect(-43,-84,13,16,rust,ink,3,1)
   rect(-49,-57,32,10,blue,ink,2,1)
   for(let i=0;i<3;i++)rect(-7+i*21,-43,19,23,[orange,lemon,mint][i],ink,2,1)
  }else line([-45,-15,26,-44],5,'#a25d38')
  path([-w,-20,w,-24,w-21,9,-w+18,9],ink,ink,3)
  path([-w+7,-12,w-10,-15,w-21,6,-w+19,6],orange,null)
  line([-w+10,-9,w-15,-11],4,cream)
  for(let j=-1;j<=1;j++)circ(j*22,-3,4,pale,ink,2.3)
  line([-w-1,-20,w,-24],5,ink)
 })
 sampleObject(x,level+d,level+d+15)
}
function paddle(x,y,d,roll,wet,contact){
 const z=.675,bob=wet*sin(t*4.9),land=contact
 const j=leadPose(x,y,z)
 const stride=sin(4.2*t),effort=1-wet
 j[0]=[x+10,y-19+d+bob*2+4*land]
 j[2]=[x+6,y+13+d+2*bob+4*land]
 j[1]=[x-17+11*effort,y+43+d+11*effort+12*land]
 const flail=sin(5.8*t)*(1-land)
 const reach=tweenPoint([x+70+stride*11,y+11-23*cos(t*4.2)+d],[x+70+6*flail,y-32+d+19*flail],effort)
 const hand=tweenPoint(reach,[x+66,y+51+d],land,8)
 limb(j,2,5,6,...hand,1,44)
 const rear=tweenPoint([x-66,y+16+stride*22+d],[x-63,y-34+d-16*flail],effort)
 limb(j,2,3,4,...tweenPoint(rear,[x-61,y+70+d],land),-1,44)
 // Keep the elbow outside the silhouette while the arms rise for balance.
 const braced=effort*(1-land)
 j[3]=tweenPoint(j[3],[x-37,y+9+d-flail*8],braced)
 j[5]=tweenPoint(j[5],[x+49,y+11+d+flail*7],braced)
 for(let i=0;i<2;i++){
  const foot=tweenPoint([x-85-i*10,y+39+d+stride*12*(i?1:-1)],[x+(i?39:-43),y+83+d],effort,6)
  foot[0]+=land*(i?11:-7)+flail*effort*7
  foot[1]-=max(0,flail*(i?1:-1))*effort*10
  limb(j,1,7+i*2,8+i*2,...foot,i?-1:1,41+3*wet)
 }
 putActor(j,z,land>.8?'worried':roll>.1?'scared':'smile',{angle:roll*.12+bob*.035,look:.83,down:roll*.38,cue:plan.support.release})
 if(land>=.99)checkFeet(shoreShelf)
}

function lostSupport(now){
 const m=plan.support,lift=m.release,stop=m.measure?min(plan.seconds-.68,m.measure+3.4):plan.seconds-.72
 const contact=m.land,propFirst=m.contact==='prop'
 const shallow=shoreShelf-seaLevel-(propFirst?10:83)
 const range=226
 const cross=sqrt(shallow/range)
 // Slow-motion presentation remaps playback time, not gravity or relative position.
 const lead=.105
 const seconds=now<=m.onset?lead*go(now,lift,m.onset):
  contact&&now<=contact?mix(lead,cross,go(now,m.onset,contact)):
  mix(contact?cross:lead,1,go(now,contact||m.onset,max(stop,(contact||m.onset)+.05)))
 const fall=range*seconds*seconds
 return {seconds,fall,prop:propFirst?min(fall,shallow):fall,
   person:m.contact==='swimmer'?min(fall,shallow):fall}
}
function dropArrow(x,y,d,color){
 if(d<3)return
 const end=y+d
 line([x,y,x,end],8,ink);line([x-10,end-10,x,end,x+10,end-10],8,ink)
 line([x,y,x,end],4,color);line([x-10,end-10,x,end,x+10,end-10],4,color)
}
function supportTag(zh,en,x,y,color=mint,size=19){
 const local=plan.language==='zh',title=local?zh:en,face=local?'Mandarin':'Pop'
 font(size,face)
 const w=c.measureText(title).width+25
 rect(x-w/2,y-24,w,34,ink,null,0,17)
 str(title,x,y,size,color,face)
}
function dustAt(x,y,time){
 const f=go(t,time,time+.56)
 fade(sin(PI*f),()=>{
  for(let i=0;i<13;i++){
   const dx=(i%2?1:-1)*(28+f*(23+i*3))
   circ(x+dx,y-(14+i%5*7)*4*f*(1-f),3+f*4,'#fce5ae','#a76742',1.2)
  }
 })
}
function supportCamera(m){
 const active=m.swimmer!==null,both=active&&m.prop
 const aim=both?173:265
 const breathe=smooth(go(t,0,min(4,m.release*.52)))
 const reveal=both?smooth(go(t,m.swimmer-.37,m.show+.09)):breathe
 const pull=smooth(go(t,max(m.release-1.15,0),m.release+.52))
 const approach=1-reveal
 const reaction=sin(PI*go(t,m.release+.2,m.onset))**2
 const near=m.land?sin(PI*go(t,m.onset,m.land+2.7))**2:0
 const toRight=m.measure?smooth(go(t,m.measure-1.82,m.measure+.25)):0
 const close=(1.67+.28*breathe)*approach
 const zoom=1+max(0,close-approach)+.095*(1-pull)+.08*reaction+.41*near+.18*toRight
 const center=m.contact==='prop'?366:aim
 const tx=270-zoom*270+min(270*(zoom-1),max(-270*(zoom-1),
   (270-aim)*approach*zoom+(270-center)*near*zoom-90*toRight))
 const ty=364+(1-pull)*69-zoom*(seaLevel+41)-near*99-toRight*37
 return {tx,ty,zoom}
}
function illustrateSupport(){
 const m=plan.support,stats=currentStats()
 const {tx,ty,zoom}=supportCamera(m)
 const {seconds,fall,person,prop}=lostSupport(t)
 const both=m.prop&&m.swimmer!==null,reverse=m.contact==='prop'&&both
 const swimmerX=both?(reverse?380:173):m.contact==='swimmer'?173:271
 const hullX=both?(reverse?160:388):m.contact==='prop'?163:280
 const wet=1-smooth(go(t,m.release,m.release+.19)),dry=1-wet
 const startle=smooth(go(t,m.release,m.release+.38))
 const impact=m.land||plan.seconds+3,settle=smooth(go(t,impact-.22,impact+.24))
 const alive=min(t,m.release)
 const swimY=seaLevel+wet*(waterY(swimmerX,alive)-seaLevel)
 const boatY=seaLevel+wet*(waterY(hullX,alive)-seaLevel)
 const actorX=swimmerX-14*wet*(1-go(t,0,m.release))
 const boatX=hullX+14*wet*(1-go(t,0,m.release))
 const landed=m.contact==='swimmer'&&t>=impact
 layer(tx,ty,0,zoom,()=>{
  coastalSky()
  paintSea(wet)
  paintTerrain()
  fade(wet*.55,()=>path([...bedLine(),680,1080,-140,1080],grad('#43d7cd','#126395',322,733),null))
  // The datum stays fixed in world coordinates. Previously submerged space is visible.
  fade(dry,()=>{
   c.save();c.setLineDash([10,8])
   line([71,seaLevel,560,seaLevel],2.3,'#3e6172')
   c.restore()
   supportTag('原水面','SURFACE',max(76,(52-tx)/zoom),seaLevel-57,pale,15)
   if(m.air){
    const a=go(t,m.air-.28,min(m.air+3,plan.seconds))
    fade(sin(PI*a),()=>{
     for(let i=0;i<9;i++){
      const x=104+i*53,y=seaLevel-40+((a*1.3+i*.22)%1)*(seabedAt(x)-seaLevel+20)
      line([x,y-46,'q',x+10,y-22,x,y],3,'#49acb5')
      line([x-5,y-9,x,y,x+8,y-7],3,'#49acb5')
     }
     supportTag('空气填入','AIR',271,431,pale,20)
    })
   }
  })
  if(m.prop){
   const rock=sin(t*2.95)*.06*wet+.14*seconds-.11*(m.contact==='prop'?settle:0)
   vessel(boatX,boatY,prop,rock)
   if(m.contact==='prop'&&t>=impact)dustAt(hullX,shoreShelf,impact)
   seaSpray(boatX,boatY,7,wet)
  }
  if(m.swimmer!==null){
   const contact=m.contact==='swimmer'?settle:0
   if(m.contact==='swimmer')fade(.25+.72*contact,()=>shadow(actorX+4,shoreShelf,69,7))
   paddle(actorX,swimY,person,startle,1-startle,contact)
   if(landed)dustAt(actorX,shoreShelf,impact)
   seaSpray(actorX,swimY,12,wet)
  }
  fade(wet,()=>{
   const water=[]
   for(let x=72;x<=550;x+=3)water.push(x,waterY(x,t)+1)
   line(water,2.6,'#daffff')
   for(let x=550;x>=72;x-=4)water.push(x,seabedAt(x))
   path(water,
    grad('#16afa344','#075da556',seaLevel,600),null)
   fade(smooth(go(t,m.release-2.2,m.release-1.5)),()=>{
    for(const x of [m.prop?boatX:null,m.swimmer!==null?actorX:null]){
     if(x!==null)layer(x,seaLevel+(x===boatX?93:138),PI,1,()=>dropArrow(0,0,55,mint))
    }
   })
  })
  const glint=go(t,m.release,m.release+.56)
  fade(sin(PI*glint),()=>{
   for(let i=0;i<21;i++)spark(99+22*i,seaLevel+sin(i*53)*glint*55,4+i%6,lemon,glint*3+i)
  })
  fade(sin(PI*go(t,m.onset-1.93,m.onset+1.89)),()=>{
   if(m.swimmer!==null)dropArrow(actorX-65,seaLevel+18+person,65,orange)
   if(m.prop)dropArrow(boatX,seaLevel+27+prop,62,orange)
  })
  if(m.measure&&m.prop){
   const a=smooth(go(t,m.measure-1.47,m.measure-.28))
   fade(a,()=>{
    const x=hullX-103
    line([x,seaLevel,x,seaLevel+prop],3,ink)
    for(const y of [seaLevel,seaLevel+prop])line([x-12,y,x+12,y],3,ink)
    line([x+10,seaLevel+prop,hullX-87,seaLevel+prop],2.2,ink)
    const dist=(4.905*(seconds*m.duration)**2).toFixed(1)
    supportTag(dist+' 米',dist+' m',x,seaLevel+prop*.5+6,lemon,18)
   })
  }
 })
 if(t>=m.release){
  const f=smooth(go(t,m.release,m.release+.38))
  fade(f,()=>{
   if(m.measure){
    const time=(seconds*m.duration).toFixed(2)
    supportTag('慢放   '+time+' 秒','SLOW MOTION   '+time+' s',270,142,white,21)
   }else supportTag('慢放','SLOW MOTION',270,142,white)
  })
 }
 stats.waterFrames=(stats.waterFrames||0)+(wet>.5?1:0)
 if(landed)stats.firstLanding??=t
 stats.displacement=max(stats.displacement||0,fall)
 stats.maxClock=max(stats.maxClock||0,seconds)
}
