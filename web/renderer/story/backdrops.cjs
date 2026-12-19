// Explicit scene hints for places without an equivalent illustrated set.
// No user-supplied text, paths or URLs become image requests.
const extraLocations=require('../../story/backdrops.json')
const backgrounds=new Map()
const lowContrast=new Set()
// Measure the acting area once at load time. Keep the outline stable across cuts.
function needsRim(image){
 const ctx=require('@napi-rs/canvas').createCanvas(20,32).getContext('2d')
 ctx.drawImage(image,0,0,20,32)
 const pixels=ctx.getImageData(4,9,12,17).data
 let dark=0
 for(let k=0;k<pixels.length;k+=4){
  if(.213*pixels[k]+.715*pixels[k+1]+.072*pixels[k+2]<93)dark++
 }
 return dark>=.24*pixels.length/4
}
function sceneVenue(shot,prev){
 const text=shot.text.toLowerCase()
 const place=Object.keys(extraLocations).find(name=>{
  const venue=new RegExp('\\b(?:in|at|inside|into|through|enter(?:ed|ing)?|visit(?:ed|ing)?|to) (?:the |a |an |my |our )?'+name+'\\b','g')
  for(const match of text.matchAll(venue)){
   // A negated destination cannot authorize a new backdrop.
   const before=text.slice(0,match.index).split(/[.,;!?]|\b(?:but|instead)\b/).at(-1)
   if(!/\b(?:no|not|never|without|none|\w+n['’]t)\b/.test(before))return true
  }
  return false
 })
 const builtIn=/\b(park|bedroom|kitchen|caf[eé]|hallway|coast|beach|library|workshop|office|garden|stage|home|outdoors|playground|theatre|theater|lounge|restaurant)\b/.test(text)
 if(['rig','vehicle','instrument','plant'].includes(shot.kind))return ''
 const unreal=['hypothetical','negated'].includes(shot.outcome)
 if(place&&(!unreal||/^(?:at|in|inside) /.test(text)))return place
 if(!prev?.venue)return ''
 // A destination mentioned as a wish isn't a cut. Broad planner settings
 // cannot override an established venue without a change of location.
 if(unreal)return prev.venue
 if(builtIn||shot.item==='door'||/\b(?:outside|outdoors|street|road|sidewalk|sky|ocean|shore|left the building)\b/.test(text))return ''
 return prev?.venue||''
}
function planBackdrops(){
 const tasks=new Set()
 for(const v of plan.disguise?.scenes||[]){
  if(Object.hasOwn(extraLocations,v.place))tasks.add(v.place.replaceAll(' ','-')+'-day')
 }
 for(const v of plan.fixtures?.rooms||[]){
  if(fixtureArt.has(v.key))tasks.add(v.key+'-day')
 }
 // A short location change can fall entirely between two shot midpoints.
 for(const v of plan.encounter?.scenes||[]){
  if(encounterArt.has(v.place))tasks.add(v.place.replaceAll(' ','-')+'-day')
 }
 for(const d of directions){
  if(!d.venue||!Object.hasOwn(extraLocations,d.venue)||d.site?.side==='outside')continue
  d.plate=d.venue.replaceAll(' ','-')+(d.night?'-night':'-day')
  tasks.add(d.plate)
 }
 return [...tasks]
}
async function prepareBackdrops(){
 const tasks=planBackdrops()
 if(process.argv[2]==='--backdrops'){
  fs.writeFileSync('background-plan.json',JSON.stringify(tasks,null,2))
  return
 }
 const {loadImage}=require('@napi-rs/canvas')
 // The preview image ships only in Dockerfile.dev. No folder selection from input.
 const preview=__dirname+'/../../preview-cache/'
 let inventory={}
 if(process.env.STICKMAN_PREVIEW_LIBRARY==='1'){
  try{inventory=JSON.parse(fs.readFileSync(preview+'index.json','utf8'))||{}}catch{}
 }
 // The worker reserves the first six distinct visible keys, even if a local
 // preview is corrupt. Decode exactly that same set in both passes.
 for(const key of tasks.slice(0,6)){
  const local='backgrounds/'+key+'.img'
  const fallback=!fs.existsSync(local)
  if(fallback&&!Object.hasOwn(inventory,key))continue
  const file=fallback?preview+key+'.img':local
  try{
   if(fs.statSync(file).size>8*1024*1024)continue
   const data=fs.readFileSync(file)
   if(fallback&&require('node:crypto').createHash('sha256').update(data).digest('hex')!==inventory[key])continue
   if(!(data[0]===137&&data[1]===80||data[0]===255&&data[1]===216))continue
   const image=await loadImage(data)
   if(image.width!==941||image.height!==1672)continue
   if(needsRim(image))lowContrast.add(key)
   backgrounds.set(key,image)
  }catch{/* When decoding fails, keep the built-in drawing. */}
 }
 if(process.argv[2]==='--inventory'){
  fs.writeFileSync('background-inventory.json',JSON.stringify({
   requested:tasks,missing:tasks.slice(0,6).filter(k=>!backgrounds.has(k)),
   ...(plan.propRequests?.length?{props:plan.propRequests.slice(0,6)}:{})
  }))
 }
}
