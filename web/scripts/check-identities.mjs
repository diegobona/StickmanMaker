// No network: real local SQLite and writer, stubbed model responses.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import manifest from '../public/characters/v1/manifest.json' with {type:'json'}
import { fixture, seedIdentity, origin } from '../commerce/tests/fixture.ts'
import { buildLocalGrantSimulation } from '../commerce/local.mjs'
import { writeDraft } from '../src/stickman/writing.ts'
import { parseScript, outputLanguage } from '../src/stickman/script.ts'
import { registry } from '../src/stickman/identities.ts'
import { castScript } from '../src/stickman/casting.ts'
import { fastFilm } from '../src/stickman/fast.ts'
import { endpoint, model, size } from '../src/stickman/images.ts'
import { initial } from '../src/stickman/cast.ts'

assert.deepEqual(manifest.characters.map(({id}) => id), [
  'classic','emma','jack','ava','diego','evelyn','arthur','clara','marcus','lily','noah',
  'trump','musk','obama','einstein','jobs','biden','messi','ronaldo','taylor','chaplin',
  'xiaoming','xiaomei','ajie','xiaoyu','laowang','uncle-chen','grandma','xiaopang','boss','teacher','doctor',
])
assert.equal(registry.size, manifest.characters.length)
for (const {id,name,file} of manifest.characters) {
  assert.equal(registry.get(id)?.name,name)
  assert.equal(file,id+'.png')
  const line = '@'+name+'：你好。'
  assert.equal(parseScript(line).text,'你好。')
  const a = castScript(line,initial.spec,{})
  assert.equal(a.identities.roster[0].id,id)
  assert.equal(a.spec.voice, registry.get(id).voice)
  for (const other of manifest.characters.filter(p => p.id !== id)) {
    const b = '@'+other.name+'：好。'
    const voices = src => {
      const cast = castScript(src, initial.spec, {})
      assert.notEqual(cast.spec.voice,cast.spec.guestVoice)
      return Object.fromEntries(cast.identities.roster.map(p=>[p.id,p.voice]))
    }
    assert.deepEqual(voices(line+'\n'+b),voices(b+'\n'+line))
  }
}
assert.equal(outputLanguage('@医生 checks on @小雨','auto'),'en')
assert.equal(parseScript('Action: @医生 meets @陈叔.').text,'Doctor meets Uncle Chen.')
assert.equal(parseScript('＠小美（画外音）：等一下。').cues[0].role,'off')
assert.equal(parseScript('旁白：他想起了@小雨。').identities.spans[0].speakerId,undefined)
assert.throws(()=>parseScript('@未知：等一下。'), /unknown_speaker/)
assert.throws(()=>parseScript('@阿杰：好。\n@老师：好。\n@医生：好。'), /too_many_speakers/)
assert.equal(parseScript('Narrator: Keep moving.').identities,undefined)
const f=fixture()
for (const file of ['0009_stickman','0010_local_generation','0011_stages','0012_backdrops','0013_scene_library','0014_delivery','0015_writing','0016_speech_plan']) {
  f.sqlite.exec(await readFile('commerce/migrations/'+file+'.sql','utf8'))
}
const {context}=await seedIdentity(f.sqlite,'identities')
for (const s of buildLocalGrantSimulation({units:900,loginHash:'hash-identities'}).statements)
  f.sqlite.prepare(s.sql).run(...s.params)
const env={STICKMAN_LLM_ENABLED:'true',STICKMAN_LLM_BASE_URL:'https://api.deepseek.com',STICKMAN_LLM_MODEL:'deepseek-flash',STICKMAN_LLM_API_KEY:'offline'}
const ask=(mode,script)=>writeDraft(f.db,context,new Request(origin+'/api/stickman/write',{
  method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
  body:JSON.stringify({mode,language:'auto',delivery:'auto',source:'@小美向@阿杰挥手。'})
}),env,async (_,opts)=>{
  const {messages}=JSON.parse(opts.body)
  assert.deepEqual(JSON.parse(messages[1].content).roster.map(x=>x.id),['xiaomei','ajie'])
  return Response.json({choices:[{message:{content:JSON.stringify({script})}}]})
})
const draft='动作：@小美挥手。\n@阿杰：好久不见。'
for (const mode of ['topic','adjust']) assert.equal((await ask(mode,draft)).draft,draft)
await assert.rejects(ask('topic',draft.replace('@阿杰','@医生')),/writing_invalid/)
await assert.rejects(ask('adjust',draft.replace('@小美','小美')),/writing_invalid/)
const custom=[{id:'p1234567890abcdef',name:'墨松',en:'墨松',design:'private appearance',voice:''}]
const otherRoles=[{...custom[0],id:'p0000000000000000',name:'Nova',en:'Nova'}]
assert.throws(()=>parseScript('动作：@墨松站起来。'),/unknown_speaker/)
assert.equal(parseScript('动作：@Nova走进门。',true,undefined,otherRoles).identities.spans[0].references[0],otherRoles[0].id)
const english=parseScript('Action: @墨松 sits down.\n@墨松: Hello.',true,undefined,custom)
assert.equal(english.zh,false)
assert.equal(english.identities.spans[1].speakerId,custom[0].id)
const job=async(source,script)=>writeDraft(f.db,context,new Request(origin,{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
 body:JSON.stringify({mode:'topic',language:'auto',recommend:true,source})}),env,async (_,opts)=>{
  const data=JSON.parse(JSON.parse(opts.body).messages[1].content)
  if(data.roster)assert.deepEqual(data.roster.map(x=>x.id),[custom[0].id])
  else assert(data.suggestions.length===registry.size&&!JSON.stringify(data).includes(custom[0].name))
  return Response.json({choices:[{message:{content:JSON.stringify({script})}}]})
},custom)
assert.equal((await job('让@墨松发言。','@墨松：我有个好主意。')).draft,'@墨松：我有个好主意。')
const auto=await job('两人谈话。','主角：我能自己来。\n配角：好。')
assert.equal(parseScript(auto.draft).identities.roster.length,2)
const casting = castScript('@老师：你好。',initial.spec,{})
const take = {
  words:Array.from({length:30},(_,i)=>({a:i,b:i+0.8,word:'好'})),
  text:'好'.repeat(30),cast:{spec:casting.spec},speechPlan:{casting},
  deliveryTrack:{unit:'glyph',turns:[{role:'lead',speakerId:'teacher',i:0,j:30}]}
}
let requests=0
await assert.rejects(fastFilm({
  id:'invalid-cast',
  env:{...env,STICKMAN_VIDEO_ENABLED:'true',STICKMAN_VIDEO_API_KEY:'offline',
    STICKMAN_IMAGE_ENABLED:'true',STICKMAN_IMAGE_API_KEY:'offline',STICKMAN_IMAGE_MODEL:model,
    STICKMAN_IMAGE_SIZE:size,STICKMAN_IMAGE_BASE_URL:endpoint},
  call:async()=>Response.json(take),
  checkpoint:async()=>{},
  send:async()=>{
    requests++
    const shots=Array.from({length:6},(_,i)=>({cast:[i===5?'unknown':'teacher'],frame:'Room',motion:'Wave'}))
    return Response.json({choices:[{message:{content:JSON.stringify({world:'School',shots})}}]})
  }
}),/video_plan/)
assert.equal(requests,1)
console.log('OK: roster, '+registry.size*(registry.size-1)+' ordered pairs, labels, languages, writer and adjustment guards')

