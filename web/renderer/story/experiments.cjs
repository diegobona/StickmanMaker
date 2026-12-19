// Diagrams use common axes. No date, sample number or text label is needed.
function labPlate(){
 bg(grad('#85ccda','#fff4ce',0,650))
 if(backgrounds.has(setup().plate))fade(.38,scenery)
 halo(275,330,359,'#fffddfea')
 for(let x=14;x<540;x+=32)line([x,0,x,680],1,'#ffffff42')
 for(let y=6;y<680;y+=32)line([0,y,540,y],1,'#ffffff42')
 for(const x of [30,510]){
  line([x,98,x,626],3,'#2a66815a')
  for(let i=0;i<29;i++)line([x,110+i*18,x+(x<100?1:-1)*(i%4?7:14),110+i*18],2,'#2a668176')
 }
}
function labPaper(x,y,k,color,ang,z=1){
 layer(x,y,ang,z,()=>{
  const w=mix(56,25,k),h=mix(24,25,k)
  const a=9*k
  path([-w,-h,-w*.33,-h+a,w*.42,-h-a*.35,w,-h+a,w-a,h*.15,w-a*.35,h-a*.55,w*.35,h,-w*.3,h-a,-w,h,-w+a,0],white,ink,3.6)
  line([-w*.78,-h*.64,-w*.28,-h*.55+a,w*.34,-h*.62,w*.72,-h*.48],5,color)
  for(let i=0;i<3;i++){
   const yy=-5+i*9
   line([-w*.69,yy+i*k*2,-w*.22,yy+i*a*.36,w*.37,yy-a*.22,w*.62,yy+sin(i*8)*a],2,'#7589a0')
  }
  fade(k,()=>{line([-w,-h,-5,4,-11,h*.66,5,h],2.4,'#66839c');line([0,3,11,6,w,-h+a],2.5,'#66839c')})
 })
}
// biome-ignore lint/correctness/noUnusedVariables: shared by the assembled canvas stage
function dropExperiment(e){
 const [first,second]=e.trials,ground=613
 const reset=second?stageProgress(max(max(...first.land)+.28,min(second.at-1.6,(e.change??second.at)-1.32)),.78):0
 const current=reset===1?second:first,active=t>=current.at
 const settled=t>=max(...current.land)
 const z=1+.055*sin(PI*go(t,e.at,first.at))+.09*(1-stageProgress(first.at-1.12,.87))+.095*stageProgress(max(...current.land)+.1,.85)*(reset===1||!second?1:1-reset)
 labPlate()
 windowZoom(270,410,z,()=>{
  const positions=e.items.map((item,i)=>{
   const k=stageProgress(i===e.side?e.form:e.change,.6)
   const hi=item==='sheet'?24+k:24
   const land=current.land[i]
   const v=go(t,current.at,land)
   const drag=item==='sheet'?1-k:['feather','fallen-leaf'].includes(item)?1:0
   // Linear drag approaches terminal velocity. Normalize displacement to
   // the observed impact time and retain a common physical landing plane.
   const travel=mix(v*v,(v-(1-Math.exp(-5*v))/5)/.80135,drag)
   const drift=drag*21*sin(3.5*PI*v)*sin(PI*v)
   const height=255+54*(1-stageProgress(first.at-1.95,.88))
   const x=(i?395:145)+drift
   const y=mix(mix(height,ground-hi,travel),height,reset===1?0:reset)
   return {x,y,item,k,land,hi,v,color:i?'#009c96':'#ef5733',drag}
  })
  const returnHand=second?stageProgress(max(...first.land)+.21,.55)*(1-reset):0
  const letgo=stageProgress(current.at,.38)*(reset===1?1:1-stageProgress(.62,.38,reset))
 const targets=positions.map(({y},i)=>[mix(270+(i?109:-109),270+(i?108:-108),letgo),mix(min(y-8,320),380+returnHand*8,letgo)])
  const look=sin(2*t)*.42
  const j=leadPose(270,ground,1.45)
  j[1]=[270,416];j[2]=[270,282];j[0]=[270+2*sin(t*2),200+3*sin(t*3.2)]
  for(const i of [0,1])limb(j,2,3+i*2,4+i*2,...targets[i],i?1:-1,77)
  placeLegs(j,270,ground,1.45)
  shadow(270,ground,97)
  putActor(j,1.4,settled?'smile':active?'o':'focused',{look,down:letgo*.8,angle:look*.08,talk:false})
  if(!active&&t>first.at-1.92)for(let x=55;x<480;x+=18)line([x,281,x+10,281],2,'#2d76976e')
  povWood(ground,485)
  if(reset>0&&reset<1)fade(sin(PI*reset),()=>{
   circ(270,377,48,ink)
   for(const x of [239,266])path([x,377,x+25,358,x+25,396],white,null)
  })
  for(const [i,p] of positions.entries()){
   const {x,y,item,k,hi,v,color,drag}=p
   const turn=sin(v*PI)*sin(v*14)*.32*drag
   shadow(x,ground+6,32+22*v,5)
   const key=i?'right':'left'
   if(v>0&&v<1){
    for(let h=-1;h<=1;h++){
     const top=38+11*cos(h*3+18*t)
     line([x+19*h,y-top,x+19*h,y-top-22],3,white)
    }
    if(drag>.3)for(const side of [-1,1]){
     const a=x+side*39,b=y+35+6*sin(11*t)
     line([a,b+23,a,b,a-6,b+7,a,b,a+6,b+7],3,teal)
    }
   }
   if(item==='sheet')labPaper(x,y,k,color,turn)
   else if(item==='ball'){circ(x,y,hi,color,ink,3);circ(x-8,y-9,6,white)}
   else icon(item,x,y,hi*2,turn)
   if(v===0){handFront(targets[i],0,1.3);checkGrip(targets[i],4+2*i);cameraSample(key+'Held',[x,y])}
   if(item==='sheet'&&k>.98)cameraSample(key+'Compact',[x,y])
   if(v===1&&y+hi>=ground-.01){
    cameraSample(key+'Down'+(current===first?1:2),[x,ground])
    const dt=t-p.land
    if(dt<.46)fade(1-dt/.46,()=>burst(x,ground-4,6,28+dt*44,13,3.35,color,2.72,5))
    circ(x,ground+38,15,color,ink,2.6)
    line([x-7,ground+38,x-2,ground+43,x+8,ground+32],3.6,white)
   }
  }
 })
}
// The cup and the tissue rotate together. The interface between air and
// water remains horizontal in world space, even at maximum tilt.
// biome-ignore lint/correctness/noUnusedVariables: shared by the assembled canvas stage
function waterSection(e){
 const turn=stageProgress(e.invert,.97),sink=stageProgress(e.sink,1.18)
 const tilt=stageProgress(e.tilt,1.43),air=stageProgress(e.air,1.3)
 const water=stageProgress(e.water,e.wet?max(.38,e.wet-e.water):1.31)
 const soaked=stageProgress(e.wet,.53)
 const x=270-34*tilt,y=243+230*sink-15*tilt
 const angle=PI*(turn-1)-1.06*tilt,level=359,lip=offsetAt(x,y,82,104,angle)
 const close=stageProgress(e.sink+.76,.91)
 labPlate()
 const insert=e.load==null?1:stageProgress(e.load,.94)
 if(e.pad&&e.load!=null&&t<e.load-.53&&e.load-e.at>1.65){
  const raise=stageProgress(e.at+.15,1.18)
  const left=[132,402-62*raise+5*sin(3*t)],right=[399,410+6*sin(3*t)]
  povSeated('lead',270,313,1.67,'focused',sin(t*1.85)*.5,.56,3,.04,false,e.at,[left,right])
  povWood(492,524)
  labPaper(...left,.98,'#5b93a9',t*.26,1.46)
  const [a,b]=right
  path([a-48,b-67,a-37,b+74,a+37,b+74,a+48,b-67],'#d7fcffca',ink,5)
  circ(a,b-67,48,'#67a4b3',ink,4,12)
  line([a-30,b-46,a-22,b+51],6,white)
  for(const [n,pt] of [left,right].entries())povPalm([pt[0]+(n?32:-27),pt[1]+21],'lead',0,1)
  cameraSample('materials',left)
  return
 }
 windowZoom(270,444,1+.127*close,()=>{
  const glass='#91dbe6',bottom=620
  shadow(270,bottom+15,216,13)
  rect(54,305,432,bottom-305,'#edffff8c',ink,5,20)
  rect(61,level,418,bottom-level-8,grad('#54d7ed','#268bce',level,bottom),null,0,12)
  for(let k=0;k<8;k++){
   const a=84+(37*k+9)%352,b=level+39+(71*k)%169
   line([a,b+3*sin(t*2+k),a+30,b],3,'#e4fbff5a')
  }
  line([57,level,482,level],4,'#eaffff')
  const fluidY=mix(y+91,level,water)
  c.save()
  c.translate(x,y);c.rotate(angle)
  path([-82,104,-68,-99,'q',-68,-107,-57,-107,57,-107,'q',68,-107,68,-99,82,104],null,null)
  c.clip()
  c.rotate(-angle);c.translate(-x,-y)
  rect(x-190,y-190,380,380,'#ffefc9')
  for(let k=0;k<37;k++){
   const ax=x+144*sin(k*2.4+t*.47),ay=y+124*cos(k*1.2+t*.62)
   circ(ax,ay,3.3,'#e6ad60')
   circ(ax+5,ay-3,2.9,'#f9c871')
  }
  if(sink>.32&&(!tilt||air>0)){
   rect(x-190,max(level,fluidY),380,360,'#60d9f2')
   line([x-190,fluidY,x+190,fluidY],3,white)
  }
  c.restore()
  if(e.pad){
   const [tx,ty]=offsetAt(x,y,0,mix(151,-72,insert),angle)
   layer(tx,ty,angle,1,()=>{
    const wet=soaked>.35
    path([-49,-21,-26,-28,3,-18,27,-29,51,-17,46,11,14,24,-22,15,-44,21],wet?'#64bfe6':white,ink,3.6)
    line([-47,-16,-23,-2,-8,-13,12,8,30,-11,46,-13],3,wet?'#176991':'#98b5c6')
    line([-22,-2,-15,13,15,7,37,15],2.5,wet?'#266e87':'#98b5c6')
    if(wet)for(const b of [-24,19])path([b,-14,'q',b-15,2,b,6,'q',b+14,2,b,-14],'#318fdf',ink,1.6)
   })
   if(insert===1)cameraSample(soaked>.35?'wet':'dry',[tx,ty])
  }
  layer(x,y,angle,1,()=>{
   line([-82,104,-68,-99,'q',-68,-107,-57,-107,57,-107,'q',68,-107,68,-99,82,104],12,ink)
   line([-82,104,-68,-99,'q',-68,-107,-57,-107,57,-107,'q',68,-107,68,-99,82,104],5,glass)
   line([-57,-43,-62,42],5,white)
   for(const i of [-1,1])circ(i*82,104,7,cream,ink,3)
  })
  // Slide the grip along the wall as the rim rotates underneath it.
  const grip=offsetAt(x,y,76*cos(PI*turn),-48-58*sin(PI*turn),angle)
  line([-20,82,'q',68,114,...grip],17)
  povPalm(grip,'lead',-.72,1.07)
  if(e.pad&&e.load!=null&&t<e.load+1.54){
   const pt=offsetAt(x,y,0,mix(151,-72,insert)+24,angle)
   const release=stageProgress(e.load+.89,.63)
   const tip=tweenPoint(pt,[427,-69],release)
   line([506,-15,'q',tip[0],tip[1]-174,...tip],14)
   povPalm(tip,'lead',PI,1.09)
  }
  if(sink>.95&&water===0)cameraSample('trapped',[x,y])
  if(water>0)cameraSample('flooded',[x,max(level,fluidY)])
  if(e.air!=null&&t>=e.air){
   for(let k=0;k<12;k++){
    const v=(t-e.air-k*.17)/1.12
    if(v<0||v>=1)continue
    const r=(9+(k%3)*4)*(1-.6*v)
    const a=lip[0]+11+13*sin(v*6+k),b=mix(lip[1],level-15,v)
    circ(a,b,r,'#e2ffffae',ink,2.1)
    circ(a-3,b-4,r*.28,white)
    cameraSample('bubbles',[a,b])
   }
  }
  if(air>0&&water<1)fade(air*(1-water),()=>line([x-108,y+63,'q',x-8,y+109,x+25,y+45,x+10,y+49,x+25,y+45,x+28,y+61],4,'#0877aa'))
  for(const pos of [68,472])line([pos,331,pos,574],5,'#ffffff88')
  for(let i=0;i<10;i++)line([70,370+i*23,i%2?81:89,370+i*23],2.6,'#286f99')
  rect(45,295,27,13,pale,ink,3,4);rect(468,295,27,13,pale,ink,3,4)
  if(e.recap&&e.wet!=null&&t>e.wet+1.02){
   const active=stageProgress(e.wet+1.02,.44)
   fade(active,()=>{
    line([228,376,295,259],4,ink)
    circ(339,198,95,'#fff5d9',ink,5)
    clip(260,122,158,151,()=>{
     rect(252,169,186,154,'#70d7ee')
     rect(288,133,104,105,'#ffe6ae')
     line([287,266,287,137,391,137,391,266],5)
     for(let n=0;n<16;n++){
      const m=298+(n%4)*26+4*cos(n+t*4),h=151+floor(n/4)*21+4*sin(n+t*5)
      circ(m,h,4.6,orange,rust,1);circ(m+5,h-3,3.5,lemon,rust,1)
     }
     line([294,238,385,238],3,white)
    },64)
   })
  }
 })
}
