// Real multipart decoding + local R2 in workerd. No application configuration or upstream access.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
const requireFromVite=createRequire(import.meta.resolve('vite'))
const {Miniflare,convertV4MiniflareOptions}=requireFromVite('miniflare')
const {build}=requireFromVite('esbuild')
const worker=`
import {createStudio} from './src/stickman/studio-create.ts'
import {renderStudio} from './src/stickman/studio-render.ts'
export default {
 async fetch(req,env) {
   let plan
   const db={
     prepare:query=>({bind:(...params)=>({query,params,first:async()=>null})}),
     batch:async rows=>{ plan=JSON.parse(rows.find(r=>r.query.startsWith('INSERT INTO sm_revisions')).params.at(-1)) }
   }
   const scope={accountId:'local',userId:'writer',scopeVersion:0,source:'session',role:'owner'}
   const {id}=await createStudio(db,scope,req,env.BUCKET,()=> 'local/')
   const local={STICKMAN_VIDEO_ENABLED:'true',STICKMAN_VIDEO_API_KEY:'mock'}
   const send=async(url,init)=>{
     if(url==='https://v.vgenv.com/test')return new Response(new TextEncoder().encode('0000ftypisom0000'),{headers:{'Content-Length':'16'}})
     const body=JSON.parse(init.body)
     if(!body.frame_images[0].image_url.url.startsWith('data:image/png;base64,'))throw Error('image missing')
     return Response.json({status:'succeeded',price:{amount_micros:100000,currency:'CNY'},id:'test',output:{url:'https://v.vgenv.com/test'}})
   }
   const size=await renderStudio(plan,local,env.BUCKET,'local/',id,'test.mp4',async()=>{},send)
   return Response.json({size,mode:plan.mode})
 }
}`
const result=await build({bundle:true,stdin:{contents:worker,resolveDir:process.cwd()},format:'esm',write:false})
const mf=new Miniflare(await convertV4MiniflareOptions({workers:[{name:'local',modules:[{type:'ESModule',path:'main.mjs',contents:result.outputFiles[0].text}],compatibilityDate:'2026-06-01',
 r2Buckets:['BUCKET'],outboundService:()=>{throw Error('unexpected request')}}]}))
try{
 const form=new FormData()
 form.set('settings',JSON.stringify({mode:'frames',prompt:'Follow the motion',duration:5,ratio:'9:16',enhance:false}))
 form.append('first',new File([await readFile('public/characters/v1/ajie.png')],'sample.png',{type:'image/png'}))
 const r=await fetch(new URL('/',await mf.ready),{method:'POST',body:form,headers:{'Idempotency-Key':crypto.randomUUID()}})
 const text=await r.text()
 assert.equal(r.status,200,text.slice(0,400))
 assert.deepEqual(JSON.parse(text),{size:16,mode:'frames'})
 console.log('OK workerd multipart, R2 input, stream persistence, range verification')
}finally{await mf.dispose()}

