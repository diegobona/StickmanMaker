// One layout drives both the illustrations and the contact probes. Instance IDs
// are independent of texture IDs: two objects can share a shape but not a wrist.
const primitiveShapes=new Set(['block','rod','sphere','cylinder'])
const swatches={red:'#e55240',green:'#35b997',blue:'#5188e2',pink:'#ff87b0',purple:'#a08de3',
 yellow:'#f6c64d',orange:'#fa8741',white:'#fff9eb',black:'#3c4558',brown:'#ab6339'}
const finishes={
 metal:['#536c89','#dbeaf8','#ffffff','#859db9','#c7e5f5'],
 wood:['#93502a','#d7914b','#f2bd77','#d78b44','#ad5c2d'],
 plastic:['#2c7c93','#53c8ce','#81e4e5','#4fbac7','#247b8d'],
 glass:['#67bace','#c4f1ff','#f3fdff','#a1e6f6','#68b3ce'],
 copper:['#933d28','#e47b4a','#ffd09c','#bf532d','#ac4a31'],
 stone:['#606879','#9397a4','#bcbdc5','#a1a6b4','#747987'],
 rubber:['#252739','#384257','#505971','#3e455b','#212636']
}
function finish(o,x=38){
 const stops=finishes[o.material]
 if(!stops)return swatches[o.color]||'#72bcb8'
 const gradient=c.createLinearGradient(-x,0,x,0)
 for(const [i,v] of stops.entries())gradient.addColorStop(i/(stops.length-1),v)
 return gradient
}
function grain(o,x,y,w,h){
 if(o.material==='wood'){
  for(let k=0;k<4;k++){
   const at=x+w*(.17+.22*k)
   line([at,y,'q',at-5,y+h*.24,at,y+h*.5,'q',at+4,y+h*.72,at,y+h],1.9,'#994722a8')
  }
  circ(x+w*.6,y+h*.45,3,null,'#9b512db5',1.6,7,.2)
 }else if(['metal','copper','glass'].includes(o.material)){
  line([x+w*.21,y+4,x+w*.21,y+h*.58],4,'#ffffffca')
  line([x+w*.21,y+h*.76,x+w*.21,y+h*.8],4,'#ffffffca')
 }else if(o.material==='stone'){
  for(let k=0;k<14;k++)circ(x+((k*31)%97)/97*w,y+((k*71)%107)/107*h,1.8,'#36435382')
 }
}
function solidObject(o,size){
 const fill=finish(o)
 layer(0,0,0,size/88,()=>{
  if(o.item==='sphere'){
   circ(0,0,41,fill,ink,3.5)
   grain(o,-25,-27,50,55);circ(-16,-22,9,'#ffffff98',null,0,5,-.62)
  }else if(o.item==='rod'){
   rect(-11,-41,22,82,fill,ink,3.5,6);grain(o,-8,-36,16,72)
  }else if(o.item==='cylinder'){
   path([-34,-32,34,-32,34,32,'q',1,51,-34,32],fill,ink,3.5)
   circ(0,-32,34,cream,ink,3.5,10);grain(o,-28,-18,54,46)
  }else{
   path([-39,-29,-24,-41,38,-41,38,28,24,41,-39,41],fill,ink,3.5)
   path([-39,-29,-24,-41,38,-41,24,-29],'#ffffff71',ink,2.5)
   path([24,-29,38,-41,38,28,24,41],'#142a4659',ink,2.5)
   grain(o,-33,-23,50,55)
  }
  if(o.material&&o.color)rect(-8,16,16,10,swatches[o.color],ink,2,2)
 })
}
function cutlery(o){
 const fill=finish(o,24)
 path([-6,-8,-11,51,'q',-11,64,0,64,'q',11,64,11,51,6,-8],fill,ink,3.7)
 if(o.item==='spoon'){
  circ(0,-29,26,fill,ink,3.8,35)
  circ(0,-31,18,'#28395220','#49331f50',2,25)
  grain(o,-16,-49,32,39)
 }else{
  for(const [width,color] of [[10,ink],[5,fill]]){
   line([-17,-59,-17,-23,'q',-17,-9,0,-9,'q',17,-9,17,-23,17,-59],width,color)
   line([0,-59,0,-9],width,color)
  }
 }
 if(o.material==='wood')line([-3,7,'q',5,33,-4,52],2,wood)
 else line([-4,11,-6,47],2.7,white)
 if(o.color)circ(0,51,5,swatches[o.color],ink,1.6)
}
const variants=new Map()
function itemVariant(o){
 const key=[o.item,o.material,o.color].join('/')
 if(variants.has(key))return variants.get(key)
 const sheet=createCanvas(240,240),g=sheet.getContext('2d')
 g.drawImage(textures.get(o.item),0,0,240,240)
 g.globalCompositeOperation='source-atop'
 const stops=finishes[o.material]
 if(stops){
  const tint=g.createLinearGradient(0,0,240,0)
  for(const [i,v] of stops.entries())tint.addColorStop(i/(stops.length-1),v)
  g.fillStyle=tint
  g.globalAlpha=.86
 }else{
  g.fillStyle=swatches[o.color]
  g.globalAlpha=.69
 }
 g.fillRect(0,0,240,240)
 if(o.material==='wood'){
  g.strokeStyle='#733c20';g.lineWidth=3;g.globalAlpha=.5
  for(let k=7;k<240;k+=24){
   g.beginPath();g.moveTo(k,0);g.bezierCurveTo(k+19,61,k-25,143,k,240);g.stroke()
  }
 }
 variants.set(key,sheet)
 return sheet
}
// When the speaker specifies a material, use the underlying geometric shape.
function specimen(o){
 return o.item==='soccer-ball'&&o.material?{...o,item:'sphere'}:o
}
function objectProfile(o){
 if(o.item==='spoon'||o.item==='fork')return {half:65,width:55,grip:23}
 if(o.item==='pencil')return {half:49,width:98,grip:1}
 if(o.item==='red-apple')return {half:35,width:82,grip:3}
 if(primitiveShapes.has(o.item))return {half:42,width:o.item==='rod'?24:84,grip:4}
 const {half,d}=measureProp(o.item)
 return {half,width:d,grip:half*.14}
}
function sneaker(o){
 const fabric=swatches[o.color]||blue
 rect(-31,-22,63,22,fabric,ink,3.4,8)
 path([-31,-20,-29,-35,-10,-38,1,-29,23,-23,'q',33,-22,34,-9,-31,-9],fabric,ink,3)
 rect(-32,-9,67,10,white,ink,3,4)
 for(let k=0;k<3;k++)line([-4+7*k,-27+k*2,-7+7*k,-21+k*2],2.5,white)
}
function coloredPencil(o){
 const tone=o.color?swatches[o.color]:finish(o)
 layer(0,0,PI/4,1,()=>{
  rect(-11,-56,22,106,tone,ink,3,3)
  rect(-11,-58,22,15,'#fb8d91',ink,3,4)
  rect(-11,-46,22,9,cream,ink,2)
  line([-5,-33,-5,39],3,'#ffffff89')
  path([-11,46,0,66,11,46],'#ffdb98',ink,3)
  path([-4,59,0,66,4,59],ink,ink,2)
 })
}
function objectArt(o){
 if(o.item==='pencil')return coloredPencil(o)
 if(o.item==='spoon'||o.item==='fork')return cutlery(o)
 if(primitiveShapes.has(o.item))return solidObject(o,88)
 if((o.color||o.material)&&textures.has(o.item)){
  const {d}=measureProp(o.item)
  c.drawImage(itemVariant(o),-d/2,-d/2,d,d)
  return
 }
 artProp(o.item,0,0,0,0)
}
function demonstrationTable(y){
 rect(41,y+8,458,184,'#335873',ink,4,11)
 rect(51,y+19,438,20,'#24425e',null,0,5)
 for(const x of [69,449])rect(x,y+39,21,142,'#48738b',null,0,6)
 rect(22,y,496,24,'#ffcf83',ink,4,7)
 line([34,y+6,501,y+6],3,cream)
}
function balanceRig(tilt,ys){
 demonstrationTable(611)
 rect(192,588,156,23,navy,ink,4,7)
 path([239,588,256,515,284,515,301,588],jade,ink,4)
 line([145,ys[0]+40,395,ys[1]+40],17,ink)
 line([145,ys[0]+40,395,ys[1]+40],10,lemon)
 for(const [i,x] of [145,395].entries()){
  const y=ys[i]
  rect(x-8,y+9,16,34,navy,ink,3,4)
  circ(x,y+40,11,tan,ink,3);circ(x,y+40,4,ink)
  path([x-68,y,x+68,y,x+55,y+15,x-55,y+15],mint,ink,4)
  line([x-57,y+6,x+55,y+6],3,white)
 }
 circ(270,530,31,white,ink,4)
 for(let j=-2;j<=2;j++)line([270+sin(j*.51)*20,530-cos(j*.51)*20,270+sin(j*.51)*25,530-cos(j*.51)*25],2.7,ink)
 line([270,530,270-tilt*17,511],5,orange);circ(270,530,6,ink)
}
function thermometer(x,y,level){
 layer(x,y,0,1,()=>{
  rect(-12,-49,24,78,cream,ink,3,12)
  circ(0,29,18,cream,ink,3)
  const tone=level<0?'#478fe3':'#f25937'
  line([0,30,0,-13-21*level],9,tone);circ(0,29,12,tone)
  for(let i=0;i<5;i++)line([13,-34+12*i,20,-34+12*i],2.6,ink)
 })
}
function relationMark(x,y,sign){
 circ(x,y,23,cream,ink,3)
 if(sign===0)for(const r of [-5,5])line([x-10,y+r,x+10,y+r],4,ink)
 else if(sign===null){
  for(const r of [-9,0,9])circ(x+r,y,2.8,ink)
 }else line([x-sign*8,y-10,x+sign*9,y,x-sign*8,y+10],4.5,ink)
}
function energyTrail(x,y,rate){
 const speed=rate>0?1.42:rate<0?.55:.87
 for(let j=0;j<5;j++){
  const k=((t-q.at)*speed+j*.2)%1
  fade(sin(k*PI),()=>circ(x+13*sin(PI*k),y-76*k,4.5,lemon,orange,2.2))
 }
}
function gravityBadge(world){
 layer(389,274,-.17,1,()=>{
  circ(0,0,45,world==='earth'?'#469add':'#d5d9e2',ink,3.6)
  if(world==='moon'){
   for(const [x,y,w] of [[-18,-19,13],[16,18,14],[-15,23,6],[19,-16,7]]){
    circ(x,y,w,'#99a3bb');circ(x-1,y+3,w*.8,'#b4bdcd')
   }
  }else{
   path([-36,-22,-17,-37,-9,-31,12,-34,12,-16,-5,-12,-5,6,-22,2],mint,teal,2)
   path([-16,8,3,4,15,11,4,24,-13,38],mint,teal,2)
   path([25,-22,40,-8,40,6,24,15,18,-2],mint,teal,2)
  }
  line([-32,-3,'q',-32,-17,-23,-23],3.4,'#ffffffa3')
 })
}
function comparisonSample(points){
 const stats=currentStats(),now=[]
 stats.objectFrames=(stats.objectFrames||0)+1
 if(points.length!==q.layout.objects.length)stats.countErrors=(stats.countErrors||0)+1
 for(const [i,o] of points.entries()){
  const pt=projected(o.x,o.y)
  const base=projected(o.x,o.y+o.half)[1]
  stats.objectBottom=max(stats.objectBottom,base)
  if(o.support!=null){
   const surface=projected(o.x,o.support)[1]
   stats.maxSupportError=max(stats.maxSupportError||0,abs(surface-base))
   stats.supportSamples=(stats.supportSamples||0)+1
  }
  const prev=stats.previousObjects?.[i]
  if(prev)stats.maxStep=max(stats.maxStep,Math.hypot(pt[0]-prev[0],pt[1]-prev[1]))
  if(i&&abs(o.x-points[i-1].x)<(o.width+points[i-1].width)*.46&&abs(o.y-points[i-1].y)<o.half+points[i-1].half)
   stats.overlapFrames=(stats.overlapFrames||0)+1
  now.push(pt)
 }
 stats.previousObjects=now
 stats.instanceCount=points.length
 stats.positions=points.map(o=>[o.x,o.y+o.half])
}
function compareObjects(){
 const g=q.layout,items=g.objects,n=items.length
 const feet=items.every(o=>o.pos==='foot')
 const r=clockOf(q.cue,q.end,1.32),v=smooth(go(r,.22,.73))
 const tilt=mix(g.previousTilt,g.tilt,smooth(go(r,.7,1)))
 const pans=[490+tilt*25,490-tilt*25]
 const y=647,z=1.24,root=270
 const j=leadPose(root,y,z)
 const sway=2.3*sin(3*t),look=g.focus===null?0:(g.objects[g.focus].side/(max(2,n)-1)-.5)*1.65
 j[1]=[root,473];j[2]=[root+look*8,366+sway];j[0]=[root+look*14,315+sway+4*sin(PI*r)]
 placeLegs(j,root,y,z,feet?1.52:1)
 const points=items.map((o,i)=>{
  o=specimen(o)
  const profile=objectProfile(o)
  const near=mix(g.nearBefore===i?1:0,g.near===i?1:0,v)
  const rank=g.relation*(i===0?1:-1)
  const span=o.item==='pencil'&&n>2?134:profile.width
  const k=feet?1:min(1.13,(n>2?360/n:116)/span)*(1+.38*near)*(['length','size'].includes(g.dimension)?1+rank*.21:1)
  // Long writing tools rest along the surface. Rotate about the grip on pickup.
  const flat=o.item==='pencil'?mix(o.origin==='hand'?0:1,o.pos==='hand'?0:1,v):0
  const angle=flat*PI/4
  const half=feet?20:mix(profile.half,12,flat)*k,width=feet?67:mix(profile.width,134,flat)*k
  const row=n<=2?145+o.side*250:root+(o.side-(n-1)*.5)*(n===4?113:146)
  const dir=row<root?-1:1
  const held=dir<0?4:6
  const spot=where=>{
   if(where==='foot')return [j[held===4?8:10][0],y-half]
   if(where==='pan')return [row,pans[o.side]-half]
   if(where==='hand')return [root+dir*(118+10*near),388-66*near+4*sin(t*3+i)]
   return [row,522-half]
  }
  const from=o.origin
  const travelling=from!==o.pos&&!feet
  const [x,cy]=travelling?tweenPoint(spot(from),spot(o.pos),v,24):spot(o.pos)
  const support=travelling&&v>0&&v<1?null:(v===0&&!feet?from:o.pos)
  const contact=support==='pan'?pans[o.side]:support==='table'?522:support==='foot'?y:null
  const grip=o.item==='pencil'?[x-dir*27*sin(PI/4+angle),cy+dir*27*cos(PI/4+angle)]:
    [x-dir*min(27,width*.25),cy+profile.grip*k]
  return {o,x,y:cy,k,half,width,angle,dir,grip,held,support:contact,travelling}
 })
 const touch=g.dimension==='flow'||g.dimension==='feel'
 const grips=[]
 for(const side of [-1,1]){
  const pt=points.find(o=>o.dir===side),arm=side<0?3:5
  const rest=[root+side*67,462+5*sin(t*3)]
  let hand=rest
  if(pt&&!feet){
   const {o,grip,travelling}=pt
   const take=o.origin==='hand'||!travelling&&o.pos==='hand'?1:smooth(go(r,0,.22))
   const release=o.pos==='hand'||touch?0:smooth(go(r,.73,1))
   const weight=travelling||o.pos==='hand'||touch&&n===2?take-release:0
   if(weight===1)grips.push(pt)
   hand=tweenPoint(rest,grip,weight,17)
   if(!weight&&!travelling&&!touch&&g.focus===o.id){
    hand=tweenPoint(rest,[root+side*95,395],.75*sin(PI*u),10)
   }
  }
  const reach=Math.hypot(hand[0]-j[2][0],hand[1]-j[2][1])
  limb(j,2,arm,arm+1,...hand,side>0?1:-1,max(81,min(94,reach/2+.4)))
 }
 shadow(root,652,99)
 putActor(j,z,q.expression,{look,down:.65,angle:.05*look+.023*sin(3*t),talk:false})
 checkFeet(y)
 if(!feet){
  if(g.scale)balanceRig(tilt,pans)
  else if(points.some(o=>o.o.pos==='table'||o.o.origin==='table'))demonstrationTable(522)
 }
 for(const [i,pt] of points.entries()){
  const sign=g.relation===null?null:g.relation*(i===0?1:-1)
  if(pt.support!=null)shadow(pt.x,pt.support-1,pt.width*.48,4)
  if(feet){
   layer(pt.x,y,0,1,()=>sneaker(pt.o))
  }else layer(pt.x,pt.y,pt.angle,pt.k,()=>objectArt(pt.o))
  if(pt.support!=null&&['spoon','fork','rod'].includes(pt.o.item)){
   rect(pt.x-25,pt.support-13,50,13,teal,ink,3,5)
   rect(pt.x-12,pt.support-18,24,9,mint,ink,2.4,3)
  }
  if(g.dimension==='temperature'&&n===2&&sign!==null)thermometer(pt.x,pt.y-pt.half-66,sign||0)
  if(g.dimension==='feel'&&sign<0)for(let k=0;k<3;k++){
   const ang=PI*1.26+.37*k
   layer(pt.x+53*cos(ang),pt.y-pt.half-20+17*sin(ang),t*.6,.86,()=>{
    for(let v=0;v<3;v++)layer(0,0,v*PI/3,1,()=>line([-9,0,9,0],3,'#328ce4'))
   })
  }
  if(g.gravity){
   const x=pt.x+pt.dir*67,h=(g.reduced?30:59)+(sign||0)*(g.reduced?6:14),top=pt.y-h+5*sin(t*5)
   line([x,top,x,top+h],7,ink);line([x,top,x,top+h],3.7,lemon)
   path([x-9,top+h-6,x+9,top+h-6,x,top+h+9],lemon,ink,2)
  }
 }
 for(const pt of grips){
  const wrist=pt.held
  line([...j[wrist-1],...j[wrist]],9)
  handFront(j[wrist],pt.dir<0?PI:0)
  checkGrip(pt.grip,wrist)
  if(g.dimension==='flow')energyTrail(...pt.grip,g.relation*(pt.o.id===0?1:-1))
 }
 if(n===2&&['temperature','weight','mass','length','size'].includes(g.dimension)){
  const displayed=g.relation===null?null:g.relation*(items[0].side===0?1:-1)
  relationMark(270,g.scale?435:416,displayed)
 }
 if(g.world)gravityBadge(g.world)
 comparisonSample(points)
}
