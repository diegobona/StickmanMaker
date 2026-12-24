import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {animationArchive} from '../../web/src/stickman/animationArchive.ts'

const hash=buf=>createHash('sha256').update(buf).digest('hex')
const stream=buf=>new Response(buf).body
function bucket(){
  const files=new Map()
  return {
    async head(key){return files.get(key)??null},
    async get(key,{range}={}){
      const file=files.get(key)
      if(!file)return null
      const bytes=range?file.bytes.subarray(range.offset,range.offset+range.length):file.bytes
      return {...file,body:stream(bytes),json:()=>JSON.parse(bytes)}
    },
    async put(key,data,{onlyIf,sha256}){
      const bytes=Buffer.from(await new Response(data).arrayBuffer())
      const prev=files.get(key)
      if(onlyIf.etagMatches?prev?.etag!==onlyIf.etagMatches:prev)return null
      if(sha256 && hash(bytes)!==sha256)throw Error('Bad hash')
      if(this.interrupt && key.endsWith('/state.json'))throw Error('Lost connection')
      const file={bytes,etag:hash(bytes),size:bytes.length}
      files.set(key,file)
      return file
    },
  }
}
const input='source'
const video='123456789'
const point={phase:'paused',job:'job',sha:hash(input),bytes:input.length,attempt:0}
const final={phase:'delivered',job:'job',sha:hash(video),bytes:video.length,attempt:1}
const req=(headers={},method='GET')=>new Request('https://private.invalid/movie',{headers,method})

test('a lost commit leaves only the previous verified checkpoint visible',async()=>{
  const store=bucket()
  const a=await animationArchive(store,'owner','job')
  const p=await a.commit(null,point,stream(input))
  await assert.rejects(a.commit(p,final,stream('short')),/Bad hash/)
  store.interrupt=true
  await assert.rejects(a.commit(p,final,stream(video)),/Lost connection/)
  const b=await animationArchive(store,'owner','job')
  assert.deepEqual(await b.read(),p)
  assert.equal((await b.download(req())).status,404)
  assert.equal(await new Response((await b.restore(2,7)).body).text(),'urce')
  store.interrupt=false
  const f=await b.commit(p,final,stream(video))
  assert.equal(f.phase,'delivered')
  assert.deepEqual(await a.commit(p,final,stream(video)),f)
  await assert.rejects(b.commit(f,point,stream(input)))
  await assert.rejects(a.restore(0,1))
  await assert.rejects(a.commit(p,{...point,attempt:1},stream(input)),/Stale/)
  assert.deepEqual(await b.read(),f)
})

test('concurrent writers cannot publish two different outputs',async()=>{
  const a=await animationArchive(bucket(),'owner','job')
  const p=await a.commit(null,point,stream(input))
  const results=await Promise.allSettled([video,'987654321'].map(body=>
    a.commit(p,{...final,sha:hash(body)},stream(body))))
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
  const saved=await a.read()
  assert.equal(hash(await (await a.download(req())).text()),saved.sha)
})

test('owner isolation, range boundaries, HEAD and stale validators',async()=>{
  const store=bucket()
  const a=await animationArchive(store,'a','job')
  const b=await animationArchive(store,'b','job')
  await assert.rejects(animationArchive(store,'a','../job'))
  await a.commit(null,final,stream(video))
  assert.equal(await b.read(),null)
  assert.equal((await b.download(req({Range:'bytes=1-'}))).status,404)
  assert.equal((await a.download(req({},'POST'))).status,405)
  const head=await a.download(req({},'HEAD'))
  assert.equal(head.headers.get('Content-Length'),'9')
  assert.equal(head.body,null)
  for(const [range,expected] of [['0-0','1'],['4-','56789'],['-3','789'],['8-30','9'],['-99',video]]){
    const response=await a.download(req({Range:'bytes='+range,'If-Range':head.headers.get('ETag')}))
    assert.equal(response.status,206)
    assert.equal(await response.text(),expected)
  }
  for(const value of ['9-','3-1','-0','-','0-2,4-5','abc']){
    const response=await a.download(req({Range:'bytes='+value}))
    assert.equal(response.status,416)
    assert.equal(response.headers.get('Content-Range'),'bytes */9')
  }
  const fallback=await a.download(req({Range:'bytes=2-','If-Range':'"old"'}))
  assert.equal(fallback.status,200)
  assert.equal(await fallback.text(),video)
})
