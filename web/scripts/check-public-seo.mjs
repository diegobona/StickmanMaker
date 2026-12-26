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
  assert.match(
    t,
    /<script defer(?:="")? src="https:\/\/www\.pvuv\.ai\/f\.js" data-site="MkykEQ4U" data-api="https:\/\/in\.pvuv\.ai"><\/script>/,
    p + ' missing PVUV.ai page tracking',
  )
  if(p === '/' || p === '/zh'){
    if(p==='/') assert.match(t, /<h1>AI Stickman Animation Maker<\/h1>\s*<p>What story do you want to tell\? Share your idea and AI will write a script for your animation\.<\/p>/)
    assert.ok(t.includes('class="sm-price-link" href="'+(p==='/'?'':p)+'/pricing"'),p+' pricing menu')
    for(const tag of p==='/' ? ['Type it. Make an animation.','Comedy, explainers, stories & more','Many built-in characters','Custom characters welcome','Multiple animation styles']
      : ['会打字，就会做动画','搞笑 / 科普 / 故事…都能做','内置多角色','可定制自己的角色','多种动画风格']) assert.ok(t.includes(tag) || t.includes(tag.replaceAll('&', '&amp;')),p+' feature: '+tag)
    assert.equal((t.match(/class="an-feature"/g)||[]).length,5,p+' feature count')
  }
  if(p==='/'){
    const description='Stickman Animation Maker turns your idea into an AI stick figure animation: edit the script, choose characters, generate a narrated video. 330 free credits.'
    assert.ok(description.length <= 160, 'English homepage description exceeds 160 characters')
    for(const key of ['description','og:description','twitter:description']){
      assert.ok(t.includes('"'+key+'" content="'+description+'"'),key+' must match the English homepage copy')
    }
    const intro=t.match(/<p class="guide-intro">([^<]+)<\/p>/)?.[1] || ''
    const guide=t.split('class="sm-guide">')[1]?.split('<footer>')[0] || ''
    const count=s=>s.trim().split(/\s+/).length
    const paragraphs=s=>Array.from(s.matchAll(/<p>(.*?)<\/p>/gs),m=>m[1]).join(' ')
    const body=(intro+' '+paragraphs(guide)).toLowerCase()
    const total=count(body)
    for(const phrase of ['how to make a stickman animation','ai stickman animation maker','stickman animation maker free','to make a stickman animation']){
      const occurrences=body.split(phrase).length-1
      assert.ok(occurrences>=2,phrase+' missing from paragraph copy')
      console.log(phrase,occurrences)
    }
    assert.ok(guide.includes('<h2>How to make a stickman animation</h2>'))
    const steps=Array.from(guide.matchAll(/<li>(.*?)<\/li>/gs),m=>count(paragraphs(m[1])))
    assert.ok(intro.startsWith('Stickman Animation Maker turns a one-line idea into a narrated stick figure animation'))
    assert.ok(count(intro)>=60 && count(intro)<=80)
    assert.ok(steps.length===3 && steps.every(n=>n>=85 && n<=115))
    assert.ok(total>=1200, 'English guide paragraph words: '+total)
    assert.ok(guide.includes('<summary>Is there a stickman animation maker app?</summary>'))
    for(const phrase of ['stickman maker','stick figure animation maker','YouTube and TikTok','other narration languages','9:16','16:9','1:1']) assert.ok(guide.includes(phrase),phrase)
    console.log('English paragraphs:',total,'intro:',count(intro),'steps:',steps)
  }
  if(p.endsWith('/pricing')){
    const zh=p.startsWith('/zh')
    assert.ok(t.includes('<h1>'+(zh?'定价':'Pricing')+'</h1>'))
    assert.equal((t.match(/<article /g)||[]).length,1)
    const pricingText = t.replaceAll('<!-- -->', '').replace(/<[^>]+>/g, '')
    assert.ok(pricingText.includes(zh ? '比竞争对手 约省 48%' : 'Save ~48% vs competitors'))
    assert.ok( t.includes('$18.99') && t.includes('$0.99') && !t.includes('2,400'))
    assert.ok(t.includes('$9.90') && t.includes('6,600') && t.includes('330'))
    assert.ok(t.includes('/account?sku=stickman-6600&amp;lang='+(zh?'zh':'en')))
    assert.ok(t.includes('href="'+(zh?'/zh':'')+'/refund"'))
  }
  const faqPages=Array.from(t.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs),
    m=>JSON.parse(m[1])).flatMap(ld=>ld['@graph']??[ld]).filter(ld=>ld['@type']==='FAQPage')
  if(p==='/'||p==='/zh'){
    const guide=t.split('class="sm-guide">')[1].split('<footer>')[0]
    const visible=Array.from(guide.matchAll(/<details><summary>(.*?)<\/summary><p>(.*?)<\/p><\/details>/gs),
      ([,name,text])=>({'@type':'Question',name,acceptedAnswer:{'@type':'Answer',text}}))
    assert.equal(visible.length,p==='/'?12:5)
    if(p==='/') assert.equal(visible[0].name,'Is this stickman animation maker free to use online?')
    assert.deepEqual(faqPages,[{'@context':'https://schema.org','@type':'FAQPage',inLanguage:p==='/'?'en':'zh',mainEntity:visible}])
    console.log(p,'FAQPage answers checked:',visible.length)
  }else assert.equal(faqPages.length,0,p)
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
      assert.equal((t.match(/class="film-name"/g)||[]).length,films.length)
      const lang=p==='/'?'en':'zh'
      assert.ok(t.includes('class="film-origin">'+(lang==='en'?'100% generated in one go on this website':'100%由本网站一次性生成')+'</p>'),p+' origin note')
      for(const film of films){
        const img=t.match(/<img [^>]*>/g)?.find(tag=>tag.includes('/inspiration/'+film.id+'.webp'))
        assert.ok(img?.includes('width="'+film.cover.width+'"') && img.includes('height="'+film.cover.height+'"'),film.slug)
        assert.ok(img.includes('alt="'+(lang==='en'?'Stickman animation example: ':'火柴人动画示例：')+film[lang]+'"'))
        const link=t.split('href="'+(lang==='zh'?'/zh':'')+'/examples/'+film.slug+'"')[1]?.split('</a>')[0]
        assert.ok(link?.includes(film[lang]) && link.includes(film.linkLabel[lang]),film.slug+' anchor')
      }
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
console.log(origin,expected.length+' pages, sitemap, JSON-LD, locale redirects, noindex, retired routes and brand assets OK')
