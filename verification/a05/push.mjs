import fs from 'node:fs'
import {createHash} from 'node:crypto'
const root=new URL('../../.tools/a05/',import.meta.url)
const get=k=>fs.readFileSync(new URL(k,root))
const sha=b=>'sha256:'+createHash('sha256').update(b).digest('hex')
const creds=JSON.parse(fs.readFileSync(0,'utf8').trim())
const {account_id,username,password}=creds
if(account_id!==process.env.CLOUDFLARE_ACCOUNT_ID||!username||!password)throw Error('missing registry login')
const org='https://registry.cloudflare.com'
const repo=account_id+'/stickman-a05-render'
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
const ids=['node','ff','base']
const config=await put(Buffer.from(JSON.stringify({architecture:'amd64',os:'linux',config:{
    Env:['PATH=/bin','HOME=/tmp','LANG=C'],User:'65534:65534',WorkingDir:'/work',
    Entrypoint:['/bin/node','/bench/server.cjs'],ExposedPorts:{'8080/tcp':{}}},
    rootfs:{type:'layers',diff_ids:ids.map(k=>'sha256:'+get(k+'.diff').toString().trim())},
    history:ids.map(k=>({created_by:'A05 '+k}))
})), 'container.image.v1+json')
const layers=await Promise.all(ids.map(k=>put(get(k+'.gz'),'image.rootfs.diff.tar.gzip')))
const mediaType='application/vnd.docker.distribution.manifest.v2+json'
const body=Buffer.from(JSON.stringify({schemaVersion:2,mediaType,config,layers}))
const result=await req(loc+'/manifests/bench1','PUT',body,mediaType)
const digest=result.headers.get('docker-content-digest')||sha(body)
if(digest!==sha(body))throw Error('manifest digest')
fs.writeFileSync(new URL('ref.txt',root),'registry.cloudflare.com/'+repo+'@'+digest)
console.log('Manifest',digest)
