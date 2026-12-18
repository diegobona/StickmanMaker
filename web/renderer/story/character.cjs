// Only the local palette and accessory whitelist are used for drawing.
const wardrobe=require('../../story/cast.json')
const ensemble=fs.existsSync('cast.json')?JSON.parse(fs.readFileSync('cast.json','utf8')).spec:wardrobe.defaults
const costume=guest=>ensemble[guest?'guest':'lead']
const accent=guest=>wardrobe.palettes[costume(guest).color]
// A light under-stroke follows the actual skeleton on low-contrast plates.
function actorRim(j){
 if(!lowContrast.has(setup()?.plate))return
 const color='#fff4d7e6'
 for(const [a,b,d,w] of [[1,7,8,13],[1,9,10,13],[2,3,4,12],[2,5,6,12],[1,2,0,14]]){
  line([...j[a],...j[b],...j[d]],w,color)
 }
 for(const i of [4,6])circ(...j[i],7.5,color)
}
function head(x,y,ang,m,opts={}){
 const {hat,glasses}=costume(opts.guest)
 const [cloth,shade]=accent(opts.guest)
 const face=performanceAt(m,opts)
 layer(x,y,ang+face.tilt,1,()=>{
  if(hat==='cap')path([-41,-15,-83,-21,'q',-91,-24,-79,-30,-30,-39],shade,ink,5)
  circ(0,0,46,white,ink,5.5)
  path([-44,-6,'q',-35,39,16,41,'q',-11,53,-33,31,'q',-47,17,-44,-6],'#f2d8b6',null)
  if(hat==='cap'){
   path([-48,-13,'c',-50,-67,17,-79,41,-27,'q',-1,-32,-48,-13],cloth,ink,5)
   path([-45,-19,'q',-44,-46,-19,-53,'q',-37,-38,-27,-24],shade,null)
   line([-13,-58,'q',-2,-53,1,-30],2.5,ink)
   circ(-11,-59,6,cloth,ink,3,4)
   path([-50,-20,'q',-9,-36,42,-31,45,-21,'q',-9,-26,-49,-10],cloth,ink,4)
   rect(-32,-42,15,11,white,ink,2,3);line([-28,-37,-21,-37],1.8,shade)
  }else if(hat==='beanie'){
   layer(0,-1,-.082,1,()=>{
    circ(-14,-61,12,cloth,ink,4)
    path([-46,-19,'c',-43,-70,31,-72,45,-22],cloth,ink,4)
    for(let i=-2;i<=2;i++)line([i*12,-47+3*abs(i),'q',i*17,-40,i*17,-23],2.5,shade)
    rect(-49,-30,97,15,shade,ink,4,6);rect(-32,-28,18,11,cream,ink,2,2)
    line([-27,-22,-20,-22],2,shade)
   })
  }
  const {look,down,brow,blink,smile,open,wide,joy}=face
  const center=look*(glasses?13:16),ey=down*8+1
  for(const i of [-1,1]){
   const ex=center+i*15,dy=ey+i*.45
   circ(ex+i*4,dy+12,6,'#ffac91',null,0,3)
   if(glasses){
    circ(ex,dy,12.6,'#c2edfc75',ink,3,11.3)
    line([ex-8,dy-4,ex-5,dy-7],2,white)
   }
   if(blink||m==='dead')line([ex-5,dy,ex+5,dy],3.7)
   else if(joy>.75)line([ex-5,dy+1,'q',ex,dy-8,ex+5,dy+1],3.8)
   else{
    if(wide>.3)circ(ex,dy,5+4*wide,white,ink,2.4,6+4*wide)
    const px=ex+look*3,py=dy+down*2.1
    circ(px,py,4.1-.45*wide,ink,null,0,6.1-2*wide)
    circ(px+1.1,py-2,1.18,white)
   }
   const by=dy-(glasses?14:10)-wide*3-face.lift*(i===-1?1:.62)
   line([ex-i*5,by+brow*3,'q',ex,by-1.4,ex+i*6,by-brow*3],2.7)
  }
  if(glasses)line([center-2,ey,center+2,ey],3)
  const my=ey+18,l=6.6+abs(smile)*3.4-2.6*wide
  if(open>1.5){
   path([center-l,my-smile*2,'q',center,my+smile,center+l,my-smile*2,
    'q',center,my+open*1.75+smile*4,center-l,my-smile*2],ink,ink,2.6)
   if(open>6)line([center-2,my+open*.56,center+2,my+open*.56],2.6,pink)
  }else line([center-l,my-smile*2,'q',center,my+smile*8,center+l,my-smile*2],3.4)
  if(opts.sweat){const b=-6+sin(t*10)*3;path([-41,b-7,'q',-55,b+14,-42,b+15,'q',-29,b+15,-41,b-7],'#65c9f8',ink,2.5);circ(-44,b+9,1.8,white)}
 })
}
