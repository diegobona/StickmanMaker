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
const {createFigure,crown,portraitFace,fitPose}=require('../../story/figure.mjs')
const figure=createFigure(c,wardrobe)
// Keep an audit of the profiles actually sent to the painter. A prop may
// change hat or glasses temporarily, but never replace the wearer's identity.
function customLook(p){
 return Object.keys(wardrobe.features).some(k=>Object.hasOwn(p,k))||['helmet','toque'].includes(p.hat)
}
function checkLook(opt){
 const base=costume(opt.guest),p=opt.profile||base
 if(!customLook(base))return
 const role=opt.guest?'guest':'lead'
 for(const k of ['color',...Object.keys(wardrobe.features)]){
  if(base[k]!==p[k])throw Error('Character identity changed: '+role+' '+k)
 }
 const stats=currentStats()
 stats.looks??={}
 const entry=stats.looks[role]??={samples:0,worn:[]}
 entry.samples++
 const wear=[p.hat,p.hatColor||p.color,p.glasses?'glasses':'clear'].join('/')
 if(!entry.worn.includes(wear))entry.worn.push(wear)
}
const overlays={uniform:drawUniform,flower:memoryBlossom}
function head(x,y,ang,m,opts={}){
 if(opts.covered)return
 const profile=opts.profile||costume(opts.guest)
 figure.drawHead(profile,x,y,ang,m,test?portraitFace:performanceAt(m,opts),opts,t,memoryBlossom)
}
function actor(j,m,opt={}){
 if(!test){
  const base=opt.profile||costume(opt.guest??!!setup()?.mainGuest)
  j=fitPose(base,j,opt)
  opt=performerOptions(j,{...opt,fitted:true})
  actorRim(j)
 }
 const profile=opt.profile||costume(opt.guest)
 const face=test||opt.covered?portraitFace:performanceAt(m,opt)
 figure.drawActor(profile,j,m,opt,face,t,overlays)
}
