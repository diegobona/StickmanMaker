// The rear wall, window view, work surfaces and foreground are separate planes.
// Keep texture out of the face and subtitle regions.
const wood='#b66a49', navy='#303658',jade='#278d81', butter='#ffd77c',clay='#db754b'
function halo(x,y,r,color){
 let g=c.createRadialGradient(x,y,0,x,y,r)
 g.addColorStop(0,color);g.addColorStop(1,'#fff6c400')
 circ(x,y,r,g)
}
function blade(x,y,angle,h,w,col){
 layer(x,y,angle,1,()=>{
  path([0,0,'q',-w,-h*.35,0,-h,'q',w,-h*.63,0,0],col,ink,1.7)
  line([0,0,0,-h*.74],1.5,'#245460')
 })
}
function leaves(x,y,z,seed=0){
 layer(x,y,0,z,()=>{
  for(let i=-3;i<=3;i++){
   const h=68+22*cos(i*.72+seed)
   const a=i*.39+.04*sin(t*1.4+seed+i)
   blade(i*3,-19,a,h,20,i%2?jade:'#73ce8d')
  }
  path([-26,-32,26,-32,20,0,-20,0],seed%2?clay:butter,ink,2.4)
  rect(-29,-39,58,11,cream,ink,2.4,4)
  line([-10,-21,12,-21],2,white)
 })
}
function vista(x,y,w,h,evening,green=false){
 clip(x,y,w,h,()=>{
  const drift=12*(u-.5)*(setup().alter?-1:1)
  rect(x,y,w,h,grad(evening?'#1b2456':green?'#86dddb':'#81cdf2',evening?'#a57bcc':'#fff5c7',y,y+h))
  const sx=x+w*.68,sy=y+h*.27
  if(evening){
   for(let i=1;i<37;i++)circ(x+(i*157)%w,y+11+(i*41)%(h*.65),1.3+.6*sin(3*t+i),cream)
   circ(sx,sy,27,cream);circ(sx+10,sy-8,24,'#4b4c8a')
  }else{
   circ(sx,sy,47,'#fffadb65');circ(sx,sy,32,'#fff7b5')
   cloud(x+52+drift,y+h*.32,.75,'#fffdf0');cloud(x+w-16-drift,y+h*.46,.64,white)
  }
  if(green){
   for(let j=0;j<4;j++)circ(x+drift+j*w*.33,y+h+21,144,j%2?'#69bc88':'#479f85')
   for(let j=-1;j<=6;j++){
    const X=x+j*w*.19+drift
    circ(X,y+h,79,'#328271')
    for(let k=0;k<7;k++)circ(X+k*8,y+h-20-23*cos(j*8+k),3,k%2?lemon:pink)
   }
  }else for(let j=-1;j<10;j++){
   let X=x+drift+w*j*.126,Y=y+h*(.68+.12*cos(7*j))
   rect(X,Y,w*.13,h,evening?(j%2?'#2e3159':'#40466b'):(j%2?'#96b4c4':'#81afbd'))
   for(let k=0;k<4;k++)for(let l=0;l<2;l++)rect(X+6+l*w*.055,Y+10+k*18,w*.031,9,evening&&k%3?butter:'#cce7e7')
  }
  path([x+w*.62,y,x+w*.7,y,x+w*.27,y+h,x+w*.19,y+h],'#ffffff25',null)
 })
}
function casement(x,y,w,h,evening,green=false){
 const f=evening?'#706393':cream
 rect(x-9,y-9,w+18,h+18,f,ink,3.3,7)
 vista(x,y,w,h,evening,green)
 rect(x,y,w,h,null,ink,2.6)
 rect(x+w*.5-5,y,11,h,f,ink,2.7)
 rect(x,y+h*.56,w,9,f,ink,2.6)
 rect(x-19,y+h+7,w+38,15,evening?'#a086ac':tan,ink,3,4)
}
function lamp(x,y,z=1,color=orange){
 layer(x,y,0,z,()=>{
  line([0,-274,0,-6],3)
  halo(0,32,116,'#ffeb8da1')
  circ(0,22,15,lemon,ink,2)
  rect(-9,-17,18,19,navy,ink,3,3)
  path([-40,23,'q',-27,-38,16,-5,'q',36,3,40,23],color,ink,3)
  circ(0,23,40,cream,ink,2.4,5)
  path([-37,30,-157,389,158,389,37,30],'#ffedaa24',null)
 })
}
function wallArt(x,y,w,h,theme=0){
 rect(x+6,y+6,w,h,'#40284129',null,0,4)
 rect(x,y,w,h,theme?navy:wood,ink,2.5,3)
 rect(x+5,y+5,w-10,h-10,white)
 clip(x+12,y+12,w-24,h-24,()=>{
  rect(x,y,w,h,theme?'#efad9a':pale)
  circ(x+w*.64,y+h*.36,w*.15,theme?cream:orange)
  path([x,y+h,x+w*.4,y+h*.39,x+w,y+h],theme?'#774e85':teal,null)
  circ(x+w*.78,y+h,w*.45,theme?navy:jade)
 })
}
function shelf(x,y,w,count=7){
 rect(x,y,w,13,wood,ink,2.7,3)
 for(let j=0;j<count;j++){
  const h=31+18*(.5+.5*cos(j*7.5)),pos=x+9+j*13
  rect(pos,y-h,13,h,[orange,mint,cream,blue,lemon,teal][j%6],ink,2)
  line([pos+3,y-h+9,pos+10,y-h+9],2,white)
 }
}
function boards(y,col,dim=false){
 rect(-150,y,860,600,col,ink,3.4)
 rect(-150,y,860,16,dim?navy:'#f3bc88',ink,3)
 for(let i=-4;i<9;i++)line([i*93,y+19,i*181-155,960],1.7,'#46233457')
 for(let v of [78,157,258,374])line([-100,y+v,670,y+v],1.7,'#46233457')
}
function rug(x,y,r,col){
 circ(x,y+5,r,'#22243b36',null,0,r*.21)
 circ(x,y,r,col,ink,3,r*.21)
 circ(x,y,r*.89,null,white,3,r*.16)
}
function bed(){
 const dark=setup().night
 rect(-64,362,95,234,dark?navy:wood,ink,4,24)
 rect(-120,494,342,138,dark?'#574d88':'#f3af70',ink,4,12)
 rect(-115,468,343,70,dark?'#c8bddd':white,ink,4,25)
 layer(49,453,-.22,1,()=>rect(-96,-25,178,62,dark?'#c8bddd':white,ink,3,21))
 path([-100,459,109,469,'q',45,491,83,599,-110,599],dark?'#4d5c97':'#639eca',ink,4)
 for(let k=0;k<3;k++)line([-64,484+k*34,73,491+k*34],5,'#accfde')
}
function bedroom(dark){
 bg(grad(dark?'#353565':'#ffb68b',dark?'#7965a1':'#ffebbc'))
 boards(525,dark?'#645584':'#eca878',dark)
 rug(230,651,252,dark?'#645998':'#78bfc3')
 casement(219,107,264,266,dark)
 for(let v of [0,1]){
  const x=v?492:210,sign=v?1:-1
  layer(x,102,.012*sin(t*1.6),1,()=>{
   path([0,-12,-sign*52,-12,'q',-sign*47,93,sign*16,177,sign*4,312,sign*69,312,sign*52,-12],
      dark?'#745d98':'#e67563',ink,3)
   line([sign*16,178,sign*52,171],10,butter)
   line([sign*25,177,-sign*19,0],3,'#67214e5e')
  })
 }
 wallArt(19,134,108,138,1)
 if(!dark)path([235,144,427,140,219,628,-84,631],'#fffacb47',null)
 else{
  halo(80,348,174,'#ffba7d8a')
  lamp(86,203,.88,orange)
 }
 bed()
}
function conservatory(){
 bg(grad('#80cbb4','#f5edba'))
 boards(506,'#df9f67')
 casement(36,79,464,326,false,true)
 for(let x of [134,389])rect(x,80,9,322,'#f4e2b1',ink,2)
 for(let [x,y,z] of [[-1,274,1],[480,244,.93],[415,419,.62],[48,419,.8]]){
  if(y<300)for(let sign of [-1,1])line([x,-2,x+23*sign,y-30],2.6)
  leaves(x,y,z,x>150?2:1)
 }
 for(let i=0;i<2;i++)path([310+i*94,90,381+i*94,90,163+i*94,629,20+i*94,629],'#fff8c438',null)
 leaves(517,584,1.73,3)
 for(let i=0;i<15;i++)circ(32+(127*i+t*9)%470,159+(67*i+10*sin(t+i))%310,1+sin(i*3+t),white)
}
function cookhouse(cafe){
 bg(grad(cafe?'#f99871':'#83cbbd',cafe?'#ffe5af':'#fff3da'))
 boards(540,cafe?'#cd7b58':'#e4ac75')
 for(let i=-1;i<11;i++)for(let j=0;j<4;j++)rect(i*61+(j%2)*29,208+j*53,61,53,
    cafe?'#f7c794':(i+j)%3?'#e6eee2':'#dae6df','#aaa990',1.35,2)
 rect(-20,390,620,141,cafe?wood:'#48a79b',ink,3)
 for(let i=0;i<5;i++){
  rect(i*119+1,404,110,114,cafe?clay:'#62bcaa',ink,2.5,6)
  rect(i*119+40,414,31,7,lemon,ink,2,3)
 }
 rect(-14,375,579,22,butter,ink,3)
 if(cafe){
  casement(0,89,228,262,false)
  for(let i=0;i<7;i++)rect(-11+i*38,50,38,91,i%2?white:orange,ink,2,8)
 }else{
  for(let i=-1;i<2;i++){
   const x=i*132+12
   rect(x,57,130,166,teal,ink,3,3);rect(x+11,68,108,143,jade,ink,2)
   line([x+106,177,x+106,200],6,lemon)
  }
 }
 for(let i=0;i<3;i++){
  const X=335+55*i
  rect(X,142-i%2*19,39,49+i%2*19,[cream,'#ffbfa1',pale][i],ink,2.4,6)
  rect(X-2,138-i%2*19,43,10,wood,ink,2.3,4)
  rect(X+9,163,21,12,white,null,0,3)
 }
 rect(307,191,242,13,wood,ink,2.7,4)
 for(let i=0;i<3;i++){
  const x=356+i*50
  line([x,204,x,225],3)
  layer(x,254,.04*sin(t*1.8+i),1,()=>{
   circ(16,-8,12,butter,ink,2.3);rect(-14,-24,32,31,i===1?orange:butter,ink,2.4,5)
  })
 }
 lamp(89,100,.92,butter)
 leaves(32,374,.69)
 leaves(503,374,.78,2)
}
function study(librarySet){
 bg(grad(librarySet?'#8e594c':'#6387ac',librarySet?'#fab978':'#d6dedc'))
 boards(520,librarySet?'#b06444':'#bd8763')
 if(librarySet){
  for(let j=0;j<5;j++)for(let i=-1;i<4;i++)shelf(-26+i*166,101+j*88,165,11)
  rect(-30,-30,620,539,'#653e4a42')
  casement(66,132,208,305,false,true)
 }
 else{
  casement(-45,130,198,310,false)
  rect(262,117,250,176,wood,ink,3,8);rect(272,126,230,156,'#dfa268',ink,2)
  for(let i=0;i<5;i++)layer(314+68*(i%3),172+64*floor(i/3),.09*sin(i*5),1,()=>{
   rect(-25,-26,51,52,[lemon,white,mint,pink,cream][i],ink,2)
   for(let j=0;j<3;j++)line([-14,-6+j*8,14-j*5,-6+j*8],2,'#687680')
   circ(0,-21,4,orange,ink,1.5)
  })
  shelf(274,393,242,8);leaves(451,392,.66,1)
 }
 lamp(82,125,1.04,librarySet?butter:navy)
 rug(306,637,268,librarySet?'#e57d57':'#6785a3')
}
function foyer(){
 bg(grad('#a8bfd9','#f4e6d4'));boards(521,'#c38762')
 rug(338,608,166,'#d96555')
 wallArt(91,141,113,124)
 rect(347,108,212,372,'#f3bc81',ink,4)
 rect(360,121,170,356,'#537288',ink,3)
 rect(374,135,140,221,'#addfdc',ink,2)
 for(let j=0;j<3;j++)line([377,201+j*67,512,201+j*67],4,cream)
 rect(273,224,12,337,wood,ink,3,6)
 for(let sign of [-1,1])line([279,318,279+sign*45,261],6)
 path([315,274,345,311,336,400,289,396,296,308],orange,ink,3)
 leaves(36,568,1.16,1)
}
function lounge(){
 bg(grad('#eb9985','#f9dbac'));boards(507,'#cc9166');rug(257,632,268,'#7dcac0')
 wallArt(266,120,145,170);wallArt(422,137,83,110,1)
 lamp(97,134,1.13,teal)
 rect(238,366,362,188,teal,ink,4,34);rect(245,438,353,90,mint,ink,3,24)
 for(let i=0;i<2;i++)layer(360+112*i,419,i?.15:-.2,1,()=>rect(-42,-39,92,77,i?butter:salmon,ink,3,16))
 leaves(28,549,1.64)
}
function proscenium(){
 bg(grad('#181b45','#79498b',130,650))
 for(let j=0;j<3;j++){
  const x=90+j*184
  path([x-10,27,x+10,27,481-j*55+47*sin(t*.6+j),613,40+j*61,613],
   ['#ffc89327','#b8f0ff37','#ffc0972b'][j],null)
  layer(x,50,.32-.32*j,1,()=>{
   rect(-23,-40,46,72,navy,ink,3,6);circ(0,25,22,butter,ink,2,7);halo(0,25,88,'#fff5a99c')
  })
 }
 for(let i=0;i<32;i++)circ(22+(i*97)%515,112+(i*61)%402,1.5+.8*sin(i+t*2),'#ffe4aba3')
 boards(561,'#b3655c')
 circ(272,638,226,'#ffd07f94',null,0,41)
 for(let j=0;j<2;j++){
  let x=j?442:12
  rect(x,459,86,116,navy,ink,3,6)
  for(let [y,r] of [[493,19],[535,27]]){circ(x+43,y,r,plum,ink,3);circ(x+43,y,r*.31,ink)}
 }
}
const rearPlanes={road:()=>street(0),bedroom:()=>bedroom(setup().night),lounge,sunroom:conservatory,foyer,
 kitchen:()=>cookhouse(false),cafe:()=>cookhouse(true),workshop:()=>study(false),library:()=>study(true),
 theatre:proscenium,park:()=>field(),coast:()=>{field();rect(-90,432,750,190,'#54bcc5',ink,3)
 for(let j=0;j<10;j++)line([j*75-20,510+24*sin(j+t),j*75+14,510+24*sin(j+t)],4,white)
 rect(-90,610,750,490,'#f5d695',ink,3)},sky:()=>{bg(grad('#65ceee','#f8ddbd'));for(let j=0;j<9;j++)cloud(32+((95*j+23*t)%606),140+72*j,.86)}}
function scenery(){
 const d=setup(),plate=backgrounds.get(d.plate)
 if(d.site?.side==='outside'||d.site&&d.space==='street')return exteriorView(d)
 if(plate){
  c.drawImage(plate,-10+5*(u-.5),-12,560,995)
  return
 }
 if(d.site&&d.space==='hall')return hallView(d)
 layer((d.alter?-1:1)*(u-.5)*7,0,0,1,()=>(rearPlanes[d.space]??rearPlanes.lounge)())
 if(d.night&&d.space!=='bedroom'&&d.space!=='theatre'){
  bg('#20225165');halo(243,340,340,'#ffd98789')
 }
}
function nearPlane(){
 const d=setup(),x=(u-.5)*(d.alter?-1:1)*23
 if(!backgrounds.has(d.plate)&&(d.space==='sunroom'||d.space==='park')){
  for(let side of [-1,1])for(let k=0;k<4;k++)blade(270+side*277+x,689,-side*(.19+.31*k),160-23*k,40,k%2?teal:jade)
 }
 if(!backgrounds.has(d.plate)&&d.space==='theatre'){
  for(let v of [-1,1])layer(270+v*268+x,0,.009*sin(t),1,()=>{
   path([0,688,v*150,688,v*150,-200,-v*93,-200,'q',-v*91,206,0,389,-v*31,662], '#9b3458',ink,3)
   line([-v*54,0,-v*27,234,-v*2,352],8,'#c5475f')
   line([-v*5,368,v*28,366],12,butter)
  })
 }
 // Keep the caption band clear of props, even when the camera pushes in.
 rect(-100,674,740,360,grad('#17203500','#17203573',674,923))
}
