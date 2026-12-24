import assert from 'node:assert/strict'
import { films } from '../src/stickman/films.ts'
const site='https://stickman-animation-maker.com'
const origin=process.argv[2] || 'http://127.0.0.1:4356'
const get=(p)=>fetch(origin+p,{redirect:'manual',signal:AbortSignal.timeout(20000)})
const brand='Stickman Animation Maker'
const expected=['/','/pricing','/privacy','/terms','/refund',...films.map(f=>'/examples/'+f.slug)]
  .flatMap(p=>[p,p==='/'?'/zh':'/zh'+p])
const xml=await (await get('/sitemap.xml')).text()
const urls=[...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1])
assert.deepEqual(urls.sort(),expected.map(p=>site+p).sort())
for(let i=0;i<expected.length;i+=4)await Promise.all(expected.slice(i,i+4).map(async p=>{
  const r=await get(p), t=await r.text()
  assert.equal(r.status,200,p)
  assert.ok(!/stickman\s+studio/i.test(t),p+' contains old brand')
  assert.ok(t.match(/<title>(.*?)<\/title>/)?.[1].includes(brand),p+' title')
  for(const key of ['og:site_name','og:title','twitter:title']){
    assert.ok(t.includes(key+'" content="') && t.split(key+'" content="')[1].split('"')[0].includes(brand),p+' '+key)
  }
  assert.ok(t.includes('<html lang="'+(p.startsWith('/zh')?'zh':'en')+'">'),p)
  assert.ok(t.includes('rel="canonical" href="'+site+p+'"'),p)
  assert.equal((t.match(/<link rel="alternate"/g)||[]).length,3,p)
  assert.match(t,/<meta name="description" content="[^"]+"/)
  assert.match(t,/name="robots" content="index, follow"/)
  assert.doesNotMatch(t,/Your Product Name|Customizable Legal Template|\[Effective Date\]/)
  if(p.includes('/examples/')||p==='/'||p==='/zh'){
    const ld=JSON.parse(t.match(/<script[^>]+type="application\/ld\+json"[^>]*>(.*?)<\/script>/s)[1])
    if (p.includes('/examples/')){
      assert.equal(ld['@type'],'VideoObject')
      assert.equal(ld.url,site+p)
      assert.ok(t.includes('<video'))
    } else {
      assert.equal(ld['@graph'][0]['@type'],'WebSite')
      assert.ok(ld['@graph'].every(item=>item.name===brand))
      assert.ok(t.includes('og:image" content="'+site+'/brand/share.png?v=2"'))
      assert.equal((t.match(/class="film-name"/g)||[]).length,4)
    }
  }
}))
await Promise.all(['/account','/studio','/media'].map(async p=>assert.match((await get(p)).headers.get('x-robots-tag')||'',/noindex/,p)))
await Promise.all(['/blog','/blog/launching-faster-on-cloudflare-workers','/landing','/waitlist','/changelog'].map(async p=>assert.equal((await get(p)).status,410,p)))
for(const [p,target] of [['/?lang=zh','/zh'],['/pricing?lang=zh&plan=a','/zh/pricing?plan=a'],['/?lang=en','/']]){
  const r=await get(p)
  assert.equal(r.status,301,p)
  assert.equal(new URL(r.headers.get('location'),origin).href,origin+target)
}
await Promise.all(['/brand/mark.svg','/brand/share.png','/favicon.ico','/favicon.svg','/brand/apple-touch-icon.png'].map(async p=>{
  const r=await get(p)
  assert.equal(r.status,200,p)
  assert.match(r.headers.get('content-type'),/^image\//,p)
}))
console.log(origin,'18 pages, sitemap, JSON-LD, locale redirects, noindex, retired routes and brand assets OK')
