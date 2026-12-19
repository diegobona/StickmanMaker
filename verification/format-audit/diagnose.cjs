// Read-only probes of the frozen venue function. No rendering, networking or job creation.
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm')
const {createHash}=require('node:crypto')
const assert=require('node:assert/strict')
const fp=path.resolve(__dirname,'../first-pass')
const read=(...parts)=>JSON.parse(fs.readFileSync(path.join(fp,...parts),'utf8'))
const lock=read('freeze.json').files.source
function source(name){
  const data=fs.readFileSync(path.resolve(__dirname,'../../web',name))
  assert.equal(createHash('sha256').update(data).digest('hex'),lock[name])
  return data.toString('utf8')
}
const venues=JSON.parse(source('renderer/story/backdrops.json'))
const code=source('renderer/story/backdrops.cjs')
const body=code.slice(code.indexOf('function sceneVenue('),code.indexOf('function planBackdrops('))
const venue=vm.runInNewContext(body+'\nsceneVenue',{extraLocations:venues},{timeout:500})
const records=read('measured.json').rows.filter(r=>r.ready)
let count=0, assigned=0
for(const r of records){
  let previous=null
  for(const s of read('runs',r.id,'timeline.json').shots){
    const place=venue(s,previous)
    previous={venue:place}
    count++
    if(place)assigned++
    if(Object.keys(venues).some(n=>s.text.toLowerCase().includes(n)))
      console.log(r.id,JSON.stringify(s.text),s.outcome,s.kind,'=>',place||'none')
  }
}
console.log('C12 shots with an extra venue',assigned,'/',count)
const tests=['am at the','am inside the','am outside the','am walking past the','am across from the','never entered the']
for(const relation of tests){
  const hits=Object.keys(venues).filter(n=>venue({text:'I '+relation+' '+n+'.',kind:'none',outcome:'neutral'},null)===n)
  console.log(relation,hits.length,'/',Object.keys(venues).length)
}
