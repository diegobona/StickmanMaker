import assert from 'node:assert/strict'
import fs from 'node:fs'

export async function verify({id,file,access,sha,OTHER_TOKEN}){
  const read=k=>JSON.parse(fs.readFileSync(file(k)))
  const record=read(id+'.json')
  const prior=read('../ip39/'+id+'-s3.json').result
  const {a,b}=record
  assert(record.aEnd.running && record.bEnd.running)
  assert.notEqual(a.boot,b.boot)
  assert.equal(a.job,b.job)
  assert.equal(b.attempt,1)
  assert.equal(b.requests,2)
  assert.equal(b.totalCalls,a.calls+2)
  assert.equal(b.balance,9400)
  assert.equal(b.offset,a.bytes)
  assert.deepEqual(a.references,prior.references)
  assert.deepEqual(b.references,prior.references)
  assert.deepEqual(b.media,prior.media)
  assert(b.review.length)
  const request=(headers={},token,method='GET')=>access(id+'/movie',method,undefined,token,headers)
  for(const token of ['',OTHER_TOKEN]){
    for(const method of ['GET','HEAD']){
      const forbidden=await request({Range:'bytes=0-1'},token,method)
      assert.equal(forbidden.status,404)
      assert.equal(forbidden.headers.get('ETag'),null)
    }
  }
  const head=await request({},undefined,'HEAD')
  assert.equal(head.status,200)
  assert.equal(head.headers.get('Accept-Ranges'),'bytes')
  assert.match(head.headers.get('Cache-Control'),/private/)
  const length=Number(head.headers.get('Content-Length'))
  assert.equal(length,b.bytes)
  const tag=head.headers.get('ETag')
  assert.equal(tag,'"'+b.mp4+'"')
  const invalid=await request({Range:'bytes='+length+'-'})
  assert.equal(invalid.status,416)
  assert.equal(invalid.headers.get('Content-Range'),'bytes */'+length)
  const suffix=await request({Range:'bytes=-127'})
  assert.equal(suffix.status,206)
  const tail=Buffer.from(await suffix.arrayBuffer())
  const chunk=async(start,end)=>{
    const response=await request({Range:'bytes='+start+'-'+(end===length-1?'':end),'If-Range':tag})
    assert.equal(response.status,206)
    assert.equal(response.headers.get('Content-Range'),'bytes '+start+'-'+end+'/'+length)
    assert.equal(response.headers.get('ETag'),tag)
    const piece=Buffer.from(await response.arrayBuffer())
    assert.equal(piece.length,end-start+1)
    return piece
  }
  const pieces=[]
  const step=3145728
  // End the first response, then reconnect with its validator. Fetch the
  // remainder independently from the stale-validator full download.
  pieces.push(await chunk(0,Math.min(step,length)-1))
  const [movie,full]=await Promise.all([
    (async()=>{
      for(let i=step;i<length;i+=2*step){
        const batch=[i,i+step].filter(n=>n<length)
        pieces.push(...await Promise.all(batch.map(n=>chunk(n,Math.min(n+step,length)-1))))
      }
      return Buffer.concat(pieces)
    })(),
    (async()=>{
      const response=await request({Range:'bytes=0-1','If-Range':'"outdated"'})
      assert.equal(response.status,200)
      return Buffer.from(await response.arrayBuffer())
    })(),
  ])
  assert.equal(sha(movie),b.mp4)
  assert(tail.equals(movie.subarray(-127)))
  assert(full.equals(movie))
  fs.writeFileSync(file(id+'-s3.mp4'),movie)
  const same=movie.equals(fs.readFileSync(file('../ip39/'+id+'-s3.mp4')))
  const summary={id,same,priorHash:prior.mp4,sha:b.mp4,bytes:length,parts:pieces.length,
    references:b.references.length,review:b.review.length,reviewSame:JSON.stringify(b.review)===JSON.stringify(prior.review),
    firstBoot:a.boot,nextBoot:b.boot,checkpoint:a.bytes,attempt:b.attempt,balance:b.balance}
  fs.writeFileSync(file(id+'-verified.json'),JSON.stringify(summary,null,2))
  console.log(summary)
  assert(same && summary.reviewSame, 'cloud replay differs from IP39')
}
