import fs from 'node:fs'
import {createHash} from 'node:crypto'
const root=new URL('../../.tools/ip39/',import.meta.url)
const get=k=>fs.readFileSync(new URL(k,root))
const sha=b=>'sha256:'+createHash('sha256').update(b).digest('hex')
const creds=JSON.parse(fs.readFileSync(0,'utf8').trim())
const {account_id,username,password}=creds
if(account_id!==process.env.CLOUDFLARE_ACCOUNT_ID||!username||!password)throw Error('missing registry login')
const org='https://registry.cloudflare.com'
const production=process.argv.includes('--production')
const integration=process.argv.includes('--ip41')
const recovery=integration||process.argv.includes('--ip40')
if(production&&recovery)throw Error('production cannot include test layers')
const repo=account_id+(production?'/stickman-studio-render':integration?'/stickman-ip41-render':recovery?'/stickman-ip40-render':'/stickman-ip39-render')
const loc=org+'/v2/'+repo
const auth='Basic '+Buffer.from(username+':'+password).toString('base64')
async function req(url,method,body,type='application/octet-stream'){
 if(new URL(url).origin!==org)throw Error('invalid registry destination')
 const r=await fetch(url,{method,body,redirect:'manual',headers:{'Content-Type':type,Authorization:auth},signal:AbortSignal.timeout(200000)})
 if(!r.ok && !(method==='HEAD'&&r.status===404)){
   const data=await r.json().catch(()=>({}))
   throw Error(method+' '+r.status+' '+(data.errors?.[0]?.code||''))
 }
 await r.body?.cancel()
 return r
}
async function put(body,type){
 const digest=sha(body)
 const desc={mediaType:'application/vnd.docker.'+type,size:body.length,digest}
 if((await req(loc+'/blobs/'+digest,'HEAD')).ok)return desc
 const r=await req(loc+'/blobs/uploads/','POST',Buffer.alloc(0))
 const url=new URL(r.headers.get('location'),org)
 url.searchParams.set('digest',digest)
 const done=await req(url,'PUT',body)
 if(done.status!==201)throw Error('upload status '+done.status)
 console.log('Stored layer',desc.size)
 return desc
}
const ids=JSON.parse(get('layers.json'))
const job=async k=>{
  for(let i=0;;i++)try{return await put(get(k+'.gz'),'image.rootfs.diff.tar.gzip')}catch(e){if(i>=2)throw e;console.log('retry',k,e.message)}
}
const layers=[]
let current=0
await Promise.all(Array.from({length:4},async()=>{while(current<ids.length){const i=current++;layers[i]=await job(ids[i])}}))
if(process.argv.includes('--base'))process.exit(0)
const top=production?'../ip37b/live':'check'
ids.push(top)
layers.push(await job(top))
if(recovery){
  const layer=integration?'../ip41/resume':'../ip40/resume'
  ids.push(layer)
  layers.push(await job(layer))
}
const home='/root/.local/share/stickman-local-5194'
const config=await put(Buffer.from(JSON.stringify({architecture:'amd64',os:'linux',config:{
    Env:['PATH='+home+'/c09/venv/bin:'+home+'/bin:/usr/sbin:/usr/bin:/bin','HOME=/root','LANG=C.UTF-8','PYTHONDONTWRITEBYTECODE=1'],WorkingDir:'/opt/web/animation',
    Entrypoint:[home+'/ip15/env/bin/python','-Bu',production?'/opt/web/animation/live.py':'/opt/verification/serve.py'],ExposedPorts:{'8080/tcp':{}}},
    rootfs:{type:'layers',diff_ids:ids.map(k=>'sha256:'+get(k+'.diff').toString().trim())},
    history:ids.map(k=>({created_by:'IP39 '+k}))
})), 'container.image.v1+json')

const mediaType='application/vnd.docker.distribution.manifest.v2+json'
const body=Buffer.from(JSON.stringify({schemaVersion:2,mediaType,config,layers}))
const result=await req(loc+'/manifests/'+(production?'live-'+sha(body).slice(7,19):'bench1'),'PUT',body,mediaType)
const digest=result.headers.get('docker-content-digest')||sha(body)
if(digest!==sha(body))throw Error('manifest digest')
fs.writeFileSync(new URL(production?'../ip37b/ref.txt':integration?'../ip41/ref.txt':recovery?'../ip40/ref.txt':'ref.txt',root),'registry.cloudflare.com/'+repo+'@'+digest)
console.log('Manifest',digest)
