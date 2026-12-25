// Offline requests only. Verify the actual multipart payloads before any video quote.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fastFilm, clipTarget } from '../src/stickman/fast.ts'
import { loadReferences } from '../src/stickman/keyframes.ts'
import { registry } from '../src/stickman/identities.ts'
import { endpoint,model,size } from '../src/stickman/images.ts'

assert.equal(clipTarget('https://v.vgenv.com/output.mp4').hostname,'v.vgenv.com')
for (const url of ['http://v.vgenv.com/a','https://v.vgenv.com.invalid/a','https://user@v.vgenv.com/a'])
  assert.throws(()=>clipTarget(url),/video_download/)
const casts = [['ajie'],['teacher','ajie'],[],['ajie','teacher'],['teacher'],['teacher','ajie']]
const assets = new Map()
for (const id of registry.keys()) assets.set(id,await readFile('public/characters/v1/'+id+'.png'))
const reads = []
const binding = {fetch: async request => {
  const id = new URL(request.url).pathname.match(/^\/characters\/v1\/([a-z-]+)\.png$/)[1]
  reads.push(id)
  return new Response(assets.get(id))
}}
assert.equal((await loadReferences([[...registry.keys()]],binding)).size,registry.size)
await assert.rejects(loadReferences([['../unknown']],binding), /video_reference/)
reads.length=0
const take={
  text:'好'.repeat(30),
  words:Array.from({length:30},(_,i)=>({a:i,b:i+.7,word:'好'})),
  cast:{spec:{}},
  speechPlan:{casting:{identities:{
    roster:['teacher','ajie','doctor'].map(id=>registry.get(id)),spans:[],
  }}},
  deliveryTrack:{unit:'glyph',turns:[{i:0,j:30,role:'off',speakerId:'doctor'}]},
}
const env={
  ASSETS:binding,
  STICKMAN_VIDEO_ENABLED:'true',STICKMAN_VIDEO_API_KEY:'offline',
  STICKMAN_IMAGE_ENABLED:'true',STICKMAN_IMAGE_API_KEY:'offline',STICKMAN_IMAGE_MODEL:model,
  STICKMAN_IMAGE_SIZE:size,STICKMAN_IMAGE_BASE_URL:endpoint,
  STICKMAN_LLM_ENABLED:'true',STICKMAN_LLM_API_KEY:'offline',
  STICKMAN_LLM_MODEL:'deepseek-flash',STICKMAN_LLM_BASE_URL:'https://api.deepseek.com',
}
const shots=casts.map((cast,i)=>({cast,frame:'window-'+i,motion:'Track'}))
const quoted=new Set()
const checked=new Set()
const context={
  id:'offline',env,
  call:async()=>Response.json(take),
  checkpoint:async stage=>{if(stage==='filming') throw Error('inactive')},
  send:async (url,init)=>{
    if(url==='https://api.deepseek.com/chat/completions')
      return Response.json({choices:[{message:{content:JSON.stringify({world:'Night',shots})}}]})
    if(url==='https://api.vgenv.com/v4/videos/quote'){
      const body=JSON.parse(init.body)
      const index=body.seed-283701
      const ids=casts[index]
      assert.equal(body.tier,'fast')
      assert.equal(body.frame_images.length,1)
      assert.equal(body.frame_images[0].frame_type,'first_frame')
      assert.equal(body.reference_images?.length ?? 0,ids.length)
      assert(!body.prompt.includes('doctor'))
      if(!ids.length)assert(!('reference_images' in body))
      for(const [n,id] of ids.entries()){
        assert(body.prompt.includes('Reference image '+(n+1)+' = '+id+' ('))
        assert.equal(body.reference_images[n].image_url.url,'data:image/png;base64,'+assets.get(id).toString('base64'))
      }
      quoted.add(index)
      return Response.json({price:{currency:'CNY',amount_micros:body.duration*20000}})
    }
    const multipart=init.body instanceof FormData
    const prompt=multipart?init.body.get('prompt'):JSON.parse(init.body).prompt
    const i=Number(prompt.match(/window-(\d+)/)[1])
    const ids=casts[i]
    assert.equal(url, endpoint+(ids.length?'/images/edits':'/images/generations'))
    assert(!prompt.includes('doctor'))
    const files=multipart?init.body.getAll('image'):[]
    assert.equal(files.length,ids.length)
    for(const [n,id] of ids.entries()){
      assert(prompt.includes('Reference image '+(n+1)+' = '+id+'.'))
      assert.deepEqual(Buffer.from(await files[n].arrayBuffer()),assets.get(id))
    }
    checked.add(i)
    const png=Buffer.alloc(40)
    png.write('89504e470d0a1a0a0000000d49484452','hex')
    png.writeUInt32BE(941,16)
    png.writeUInt32BE(1672,20)
    png.write('IEND',32)
    return Response.json({data:[{b64_json:png.toString('base64')}]})
  }
}
await assert.rejects(fastFilm({...context,env:{...env,ASSETS:{fetch:async()=>new Response('missing')}}}),/video_reference/)
assert.equal(checked.size,0)
await assert.rejects(fastFilm(context),/inactive/)
assert.deepEqual(reads,['ajie','teacher'])
assert.equal(checked.size,6)
assert.equal(quoted.size,6)
console.log('OK: 12 full-size assets, six shots, ordered image and video references, offscreen exclusion, empty cast, cache, missing asset stop')
