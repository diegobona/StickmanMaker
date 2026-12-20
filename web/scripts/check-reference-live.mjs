// Explicit local paid probe. One request per invocation, no automatic retries.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { settings } from './image-pilot.mjs'
import { endpoint, model, size, valid } from '../src/stickman/images.ts'
import { frameRequest, loadReferences, keyframe } from '../src/stickman/keyframes.ts'
import { registry } from '../src/stickman/identities.ts'
import { style } from '../src/stickman/fast.ts'

const cfg=await settings()
const [flag, name, ids, frame] = process.argv.slice(2)
if (flag !== '--paid' || !/^[a-z0-9-]+$/.test(name) || !frame || !ids || !cfg.key ||
    cfg.base!==endpoint || cfg.model!==model || cfg.size!==size) throw Error('invalid probe')
const cast=ids.split(',')
const files=await loadReferences([cast],{fetch:async request=>new Response(await readFile('public'+new URL(request.url).pathname))})
const designs=new Map(cast.map(id=>[id,process.env.BLIND_REF==='1'?'':registry.get(id).design]))
const req=frameRequest(cast, files, designs, [style,frame].join('\n'))
const dir='../verification/reference-local/'
const vault='../.tools/private-reference/'
for (const d of [dir,vault]) await mkdir(d,{recursive:true})
await writeFile(dir+name+'.txt',req.prompt,{flag:'wx'})
const evidence={}
const start=Date.now()
try {
  const data=await keyframe(cfg.key,req,fetch,evidence)
  const file=name+(data[0]===137?'.png':'.jpg')
  await writeFile(dir+file,data)
  console.log(file,data.length,valid(data,true))
} finally {
  const seconds=(Date.now()-start)/1000
  await writeFile(vault+name+'.json',JSON.stringify({seconds,cast,...evidence}))
  console.log({seconds,cast,host:evidence.host,receipt:!!evidence.request})
}
