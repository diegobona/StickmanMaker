// A site selects an architectural family and a local pictogram. None of the
// location text is executed, placed on a sign or sent to an image service.
const placeStyles={
 bakery:['shop','croissant','#d45d45','baguette-bread'],
 cafe:['shop','hot-beverage','#27897c','cupcake'],
 restaurant:['shop','fork-and-knife','#c95656','hot-beverage'],
 bistro:['shop','fork-and-knife','#b54059','hot-beverage'],
 pizzeria:['shop','pizza','#bb4b37','pizza'],
 supermarket:['shop','shopping-cart','#299676','basket'],
 bookstore:['shop','books','#43779a','open-book'],
 library:['civic','open-book','#337c84','books'],
 museum:['civic','artist-palette','#5477a2','framed-picture'],
 'train station':['station','train','#227685','mantelpiece-clock'],
 subway:['station','metro','#3b74af','metro'],
 'airport terminal':['station','airplane','#3b90af','airplane-arrival'],
 gym:['sport','basketball','#d97137','soccer-ball'],
 aquarium:['ocean','tropical-fish','#067fa5','fish'],
 hospital:['clinic','red-heart','#38869a','pill'],
 factory:['works','gear','#8b584d','wrench'],
 classroom:['school','graduation-cap','#39937d','books'],
 school:['school','graduation-cap','#39937d','books'],
 castle:['fort','castle','#635f99','crown'],
 office:['tower','briefcase','#5277a0','laptop'],
 workshop:['works','hammer-and-wrench','#336474','gear'],
 'portrait studio':['shop','camera','#6a7394','framed-picture'],
}
const siteStyle=name=>placeStyles[name]||['town','',jade,'']
// biome-ignore lint/correctness/noUnusedVariables: assembled with direction.cjs
function directView(d,shot,prev){
 const site=shot.spaceCue
 d.site=site
 d.siteSeat=site.seated&&!shot.handling&&!d.duo&&!shot.layout&&(!shot.item||['eat','drink'].includes(shot.action))
 if(d.siteSeat)d.onFloor=true
 const move=site.relation==='passing'
 const objects=Object.values(shot.handling?.rest||{})
 if(move&&objects.length===1&&objects[0].place==='hand'&&!propBins.has(objects[0].asset)&&
    !objects[0].overrides.length&&objects[0].parent===shot.performer)d.portable=objects[0]
 d.trackWalk=move&&!shot.layout&&!d.duo&&!d.exchange&&((!shot.handling&&!shot.item)||!!d.portable)
 if(d.trackWalk&&d.portable){
  d.mainGuest=d.portable.parent==='guest'
  d.view='tracking'
  d.camera=[1,270,405]
  d.join=false
  return
 }
 d.lookIn=site.side==='outside'&&site.angle==='front'&&!!site.place&&shot.item==='window'&&
   !shot.handling&&!['open','close'].includes(shot.action)
 if(d.lookIn){
  d.view='shop-window'
  d.camera=[1.28,237,380]
  d.join=false
  return
 }
 if(shot.handling||shot.layout||d.insert||d.duo||d.exchange||d.join||d.observer)return
 const restore=site.relation==='restore'
 const change=prev?.location!==d.location||prev?.night!==d.night
 if(move||change||restore||['enter','exit','return','across','outside','inside'].includes(site.relation)){
  d.view=move?'tracking':site.angle
  d.camera=site.angle==='across'?[1,270,405]:site.side==='outside'?[1.015,270,401]:[1.025,270,402]
  if(site.plane==='imagined')d.camera=[1.085,270,395]
  if(restore){
   const back=directions.findLast(v=>v.location===d.location&&v.night===d.night)
   if(back&&!back.insert&&!back.handling&&!back.duo){
    d.camera=back.camera
    d.view=back.view==='tracking'?'front':back.view
   }
  }
  d.streak=1
 }
}
// biome-ignore lint/correctness/noUnusedVariables: assembled with paint.cjs
function trackPedestrian(){
 const dir=q.direction==='left'?-1:1,dist=318*u
 layer(dir<0?540:0,0,0,1,()=>{
  c.scale(dir,1)
  walkCycle(94+dist,651,1.16,dist,u,dir,'',setup().mainGuest,setup().portable)
 })
 const stats=currentStats()
 stats.passingFrames=(stats.passingFrames||0)+1
}
// biome-ignore lint/correctness/noUnusedVariables: assembled with paint.cjs
function observeFacade(){
 // Use the actual display pane. Looking through glass never slides a new
 // freestanding window into the shot.
 const reach=smooth(go(u,.04,.54))
 layer(540,0,0,1,()=>{
  c.scale(-1,1)
  const touch=[540-256,392]
  const j=workPose({x:174,lean:15+31*reach,dip:14*reach,eye:.85,
    hand:tweenPoint([220,445],touch,reach,15),angle:-.08*reach})
  if(reach===1){handFront(j[6]);checkGrip(touch)}
 })
}
function streetLights(x,y,dark){
 layer(x,y,0,1,()=>{
  rect(-5,-302,10,302,navy,ink,2,5)
  rect(-14,-22,28,22,navy,ink,2,4)
  path([-18,-337,18,-337,12,-296,-12,-296],dark?'#ffe9a1':cream,ink,3)
  path([-23,-336,0,-353,23,-336],navy,ink,3)
  circ(0,-354,5,butter,ink,2)
  if(dark)halo(0,-315,112,'#fff2aaba')
 })
}
function siteBadge(family,mark,x,y,size,color){
 circ(x,y,size+4,color,ink,3)
 circ(x,y,size,cream,ink,2.2)
 if(family==='clinic'){
  rect(x-size*.68,y-size*.24,size*1.36,size*.48,'#e34853')
  rect(x-size*.24,y-size*.68,size*.48,size*1.36,'#e34853')
 }else icon(mark,x,y,size*1.52)
}
function displayWindow(family,stock,x,y,w,h,night){
 const deep=family==='ocean'
 rect(x-6,y-6,w+12,h+12,cream,ink,3,5)
 clip(x,y,w,h,()=>{
  rect(x,y,w,h,grad(deep?'#05608b':night?'#a85842':'#8bd1d9',deep?'#37d5e0':night?'#ffcc71':'#f3f3ce',y,y+h))
  if(family==='shop'){
   for(let j=0;j<2;j++){
    const py=y+h-19-j*65
    rect(x,py,w,11,wood,ink,2,2)
    for(let i=0;i<3;i++)icon(stock,x+(i+.5)*w/3,py-23,46,i%2?.12:-.07)
   }
  }else if(deep){
   for(let j=0;j<4;j++){
    icon(j%2?'tropical-fish':stock,x+35+j*48+9*sin(j+t),y+44+44*(j%3),52)
    for(let k=0;k<4;k++)circ(x+29+j*43+3*sin(t+j),y+h-((t*21+k*32+j*52)%h),3,'#a4faff75')
   }
  }else if(family==='school'||family==='civic'){
   if(stock==='books')shelf(x+6,y+h-22,w-12,12)
   else wallArt(x+19,y+23,w-38,h-52)
  }else if(family==='station'){
   clock(x+w*.49,y+h*.48,.79,-.9)
  }else if(family==='sport'||family==='works'){
   icon(stock,x+w*.5,y+h*.52,82,family==='works'?t*.12:0)
  }else{
   line([x+w*.5,y,x+w*.5,y+h],6,navy)
   line([x,y+h*.62,x+w,y+h*.62],6,navy)
  }
  path([x+w*.45,y,x+w*.59,y,x+w*.08,y+h,x-w*.06,y+h],'#fff9dc52',null)
  path([x+w*.65,y,x+w*.7,y,x+w*.19,y+h,x+w*.14,y+h],'#fff9dc48',null)
 })
 rect(x-9,y+h+3,w+18,11,cream,ink,2.6,2)
}
function paintFacade(place,night){
 const [family,mark,color,stock]=siteStyle(place)
 const wall=night?'#775c7a':family==='works'?'#d4896a':family==='clinic'?'#e5efe7':family==='fort'?'#afa6c4':'#ffdfab'
 for(const side of [-1,1]){
  const x=side<0?-230:514
  rect(x,167,256,383,night?'#564c70':side<0?'#d88574':'#7fbba8',ink,3)
  for(let k=0;k<3;k++)for(let i=0;i<2;i++)
   rect(x+25+i*108,201+101*k,72,74,night&&k!==1?'#ffd68b':'#668aa5',ink,3.5,5)
 }
 if(family==='works'){
  for(const x of [70,158]){
   rect(x,25,39,121,'#b56854',ink,3)
   for(let i=0;i<2;i++)rect(x,44+41*i,39,19,cream,ink,2)
  }
 }
 rect(9,120,522,429,wall,ink,3,4)
 rect(6,494,528,54,color,ink,3)
 for(let i=0;i<5;i++){
  line([21,275+i*46,49,275+i*46],3,'#713e4336')
  line([483,304+i*46,514,304+i*46],3,'#713e4336')
 }
 displayWindow(family,stock,66,278,196,184,night)
 rect(318,256,148,294,color,ink,4,7)
 rect(331,270,122,264,night?'#483c5a':'#285a70',ink,3,4)
 rect(341,281,102,165,grad(night?'#ef9868':'#7db6c5',night?'#ffda89':'#c8ede0',280,448),ink,2.5,6)
 path([354,291,384,291,351,388,351,319],'#ffffff50',null)
 line([392,283,392,444],5,navy)
 line([341,338,443,338],5,navy)
 rect(340,465,104,58,color,ink,2,4)
 rect(343,422,9,43,butter,ink,2.4,4)
 rect(303,536,178,13,'#dfb598',ink,2,2)
 rect(0,113,540,21,color,ink,3,3)
 if(family==='shop'){
  for(let i=0;i<12;i++){
   const x=11+i*43
   path([x,198,x+43,198,x+43,234,'q',x+22,265,x,234],i%2?cream:color,ink,2.4)
  }
  rect(9,187,521,12,navy,ink,2)
 }else{
  if(family==='civic'){
   path([0,122,270,23,540,122],cream,ink,4)
   path([47,114,270,42,493,114],color,ink,3)
  }
  if(family==='fort')for(let i=0;i<8;i++)rect(9+i*68,74,46,55,wall,ink,3)
  rect(12,196,515,27,color,ink,2)
  for(const x of [15,493])rect(x,221,32,320,wall,ink,3,3)
 }
 if(mark){
  for(const x of [53,217])rect(x,158,76,7,color,ink,1,4)
  siteBadge(family,mark,169,161,44,color)
 }
 if(night)halo(392,351,145,'#ffd36e49')
 leaves(38,555,.85,1)
 leaves(486,551,.73,3)
}

// biome-ignore lint/correctness/noUnusedVariables: assembled with sets.cjs
function exteriorView(d){
 const {place,angle,relation}=d.site,across=angle==='across'
 const offset=relation==='passing'?(q.direction==='left'?1:-1)*(u-.5)*133:0
 const ground=across?418:549
 bg(d.night?'#1b2456':'#81cdf2')
 vista(-72,-80,720,ground+85,d.night)
 rect(-150,ground,850,902,d.night?'#6b6883':'#efd3af',ink,3)
 if(place&&place!=='street'&&place!=='road'){
  const sc=across?.65:1
  layer(270+offset,ground,0,sc,()=>{
   c.translate(-270,-549)
   paintFacade(place,d.night)
  })
 }
 if(across||!place||place==='street'||place==='road'){
  const curb=across?ground+17:446
  rect(-100,curb,760,595-curb,d.night?'#313857':'#677184',ink,3)
  for(let i=-2;i<7;i++)rect(i*123,508,66,6,cream)
  for(let i=0;i<7;i++){
   const y=451+i*20,x=65-i*11
   path([x,y,x+84+i*9,y,x+82+i*9,y+10,x-6,y+10],'#f4eecc',null)
  }
  rect(-90,591,740,18,'#d9b896',ink,3)
 }
 const start=across?607:562
 for(let i=-6;i<7;i++){
  line([270+88*i+offset,start,270+166*i+offset,start+290],1.6,'#422d5029')
 }
 for(let i=0;i<5;i++)line([-90,start+63*i,670,start+63*i],1.6,'#422d5029')
 streetLights(487+offset*1.3,across?617:574,d.night)
 if(d.night)rect(-130,-80,840,1150,'#1d224829')
 const stats=currentStats()
 stats.exteriorFrames=(stats.exteriorFrames||0)+1
}
// Neutral indoor fallback keeps the correct side of the door if an image is
// unavailable. A known family can still reuse the same windows and signage.
// biome-ignore lint/correctness/noUnusedVariables: assembled with sets.cjs
function hallView(d){
 const [family,mark,color,stock]=siteStyle(d.site.place)
 const dark=d.night
 bg(grad(dark?'#424777':'#f6bf9f',dark?'#796694':'#ffe2b5',80,560))
 rect(-120,90,820,16,color,ink,3)
 rect(-100,435,800,114,color,ink,3)
 boards(538,dark?'#70647e':'#e7ae7c',dark)
 if(family==='ocean')displayWindow(family,stock,28,176,485,287,false)
 else{
  if(family==='shop')displayWindow(family,stock,44,213,174,187,dark)
  else casement(37,176,158,228,dark)
  if(family==='school')shelf(323,367,179,12)
  else if(family==='civic')wallArt(351,210,127,143,1)
  else if(mark)siteBadge(family,mark,404,256,67,color)
  else wallArt(348,218,117,146)
 }
 for(const x of [122,406])lamp(x,82,.74,color)
 leaves(476,559,.92)
 if(dark)rect(-100,-80,820,1170,'#26214236')
}
