import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import test from 'node:test'
import { commerce } from '../../src/commerce/worker.ts'
import { catalog } from '../../src/commerce/billing.ts'
import { now } from '../../src/commerce/db.ts'
import { creditUsageSummary } from '../../src/commerce/tasks.ts'
import { pack, packCatalog } from '../../src/stickman/creditPack.ts'
import { stickmanHttp } from '../../src/stickman/service.ts'
import { animationCommerce, usesCommerce } from '../../src/stickman/animationCredits.ts'
import { fixture, origin, request, seedIdentity } from './fixture.ts'
import { adapters } from '../../src/commerce/providers/index.ts'

test('restricted Stripe keys only enable checkout in the matching mode', () => {
  for (const mode of ['live','test'] as const) {
    const env = { DEMO_MODE: 'false', COMMERCE_MODE: mode, COMMERCE_ORIGIN: 'https://example.test',
      STRIPE_ENABLED: 'true', STRIPE_WEBHOOK_SECRET: 'whsec_fixture' }
    for (const prefix of ['sk','rk','pk']) {
      for (const keyMode of ['live','test']) {
        const config = { ...env, STRIPE_SECRET_KEY: prefix + '_' + keyMode + '_fixture' }
        assert.equal(Boolean(adapters(config).stripe?.checkoutEnabled), prefix !== 'pk' && keyMode === mode)
      }
    }
  }
})

test('single USD pack: signed Stripe callbacks, repeat purchases and animation billing use A7S', async t => {
  const { db, env, sqlite } = fixture()
  const { cookie, context } = await seedIdentity(sqlite, 'creator')
  const scope = context.accountId + ':0'
  const api = (path: string, form?: object) => commerce(request(path, form, cookie, scope), env)
  const usage = () => creditUsageSummary(db, context)
  const preview = { ...env, COMMERCE_LOCAL_PREVIEW: 'true' }
  assert.equal(await usesCommerce(db,context,preview),false)
  env.COMMERCE_CATALOG = packCatalog()
  assert.equal((await (await api('billing')).json()).products[0].available,false)
  const secret = 'whsec_' + crypto.randomUUID()
  Object.assign(env, { STRIPE_ENABLED:'true', STRIPE_SECRET_KEY:'rk_test_' + crypto.randomUUID(),
    STRIPE_WEBHOOK_SECRET:secret, COMMERCE_CATALOG:packCatalog('price_synthetic') })
  assert.deepEqual(catalog(env).products.map(({sku,kind,amount,currency,units}) => ({sku,kind,amount,currency,units})),
    [{sku:'stickman-6000',kind:'pack',amount:990,currency:'USD',units:6000}])
  assert.equal((await (await api('billing')).json()).products[0].available,true)
  const sessions = new Map<string, object>()
  let paid = false
  // No real network requests or credentials. The real Stripe adapter builds and verifies the payloads.
  t.mock.method(globalThis,'fetch', async (input:string, init?: RequestInit) => {
    const url = new URL(input)
    assert.equal(url.origin,'https://api.stripe.com')
    if (url.pathname === '/v1/checkout/sessions') {
      const data = new URLSearchParams(String(init?.body))
      assert.equal(data.get('mode'),'payment')
      assert.equal(data.get('line_items[0][price]'),'price_synthetic')
      assert.equal(data.get('line_items[0][quantity]'),'1')
      const id = 'cs_' + sessions.size
      sessions.set(id,{ starter_order:data.get('metadata[starter_order]'), starter_proof:data.get('metadata[starter_proof]') })
      return Response.json({id,url:'https://checkout.example.test/'+id,livemode:false})
    }
    const id = url.pathname.split('/').at(-1)!
    assert.ok(sessions.has(id))
    return Response.json({livemode:false,mode:'payment',payment_status:paid?'paid':'unpaid',currency:'usd',
      amount_total:990,total_details:{amount_tax:0,amount_discount:0},metadata:sessions.get(id),
      line_items:{data:[{quantity:1,amount_subtotal:990,price:{id:'price_synthetic'}}]},
      payment_intent:{id:'pi_'+id,status:'succeeded',amount_received:990},customer:'cus_fixture'})
  })
  async function deliver(session:string,event:string,valid=true) {
    const stamp=now()
    const raw=JSON.stringify({id:event,livemode:false,created:stamp,type:'checkout.session.completed',data:{object:{id:session}}})
    const sig=createHmac('sha256',secret).update(stamp+'.'+raw).digest('hex')
    return (await commerce(new Request(origin+'/api/commerce/webhooks/stripe',{method:'POST',body:raw,
      headers:{'Stripe-Signature':'t='+stamp+',v1='+(valid?sig:'invalid')}}),env)).status
  }
  const buy = (key:string) => api('checkout',{sku:pack.sku,key,language:'zh',units:99999,amount:1})
  const key=crypto.randomUUID()
  assert.equal((await buy(key)).status,200)
  assert.equal((await buy(key)).status,200)
  assert.equal(sessions.size,1)
  assert.equal(await deliver('cs_0','evt_fake',false),401)
  await deliver('cs_0','evt_unpaid')
  assert.equal((await usage()).availableUnits,0)
  paid=true
  assert.equal(await deliver('cs_0','evt_first'),200)
  assert.equal(await deliver('cs_0','evt_first'),200)
  assert.equal(await deliver('cs_0','evt_replay'),200)
  assert.equal((await usage()).availableUnits,6000)
  assert.equal(await usesCommerce(db,context,preview),true)
  assert.equal((await buy(crypto.randomUUID())).status,200)
  assert.equal(await deliver('cs_1','evt_next'),200)
  assert.equal((await usage()).availableUnits,12000)
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM starter_credit_batches WHERE units=6000 AND expires IS NULL').get()?.n,2)
  // A checkout started before the change retains its original grant even when paid later.
  const prior = JSON.parse(packCatalog('price_synthetic'))
  Object.assign(prior.products[0],{sku:'stickman-2400',units:2400})
  env.COMMERCE_CATALOG = JSON.stringify(prior)
  const legacy = await seedIdentity(sqlite,'legacy')
  const legacyScope = legacy.context.accountId + ':0'
  assert.equal((await commerce(request('checkout',{sku:'stickman-2400',key:crypto.randomUUID(),language:'en'},legacy.cookie,legacyScope),env)).status,200)
  env.COMMERCE_CATALOG = packCatalog('price_synthetic')
  assert.equal(await deliver('cs_2','evt_legacy'),200)
  assert.equal((await creditUsageSummary(db,legacy.context)).availableUnits,2400)
  assert.equal((await usage()).availableUnits,12000)
  const post = (path:string,body:object,expected:string,id:string,status=200) =>
    animationCommerce(db,context,path,id,JSON.stringify(body),async route => {
      assert.equal(route,'commerce/'+expected+'/'+path)
      return Response.json({},{status})
    })
  const draft=crypto.randomUUID()
  await post('draft',{},'30',draft,202)
  assert.deepEqual(await usage(),{availableUnits:11970,settledUnits:0,reservedUnits:30})
  await post('draft',{},'30',draft)
  await post('draft',{},'30',draft)
  await post('draft',{revision:'shorten'},'0',crypto.randomUUID())
  await post('draft',{revision:'expand'},'0',crypto.randomUUID())
  await post('draft',{},'30',crypto.randomUUID(),422)
  assert.deepEqual(await usage(),{availableUnits:11970,settledUnits:30,reservedUnits:0})
  const film=crypto.randomUUID()
  await post('film',{seconds:60,draftCredit:30,draftId:draft},'570',film,202)
  assert.deepEqual(await usage(),{availableUnits:11400,settledUnits:30,reservedUnits:570})
  const sync = async (outcomes:Record<string,string>) => {
    const response=await animationCommerce(db,context,'jobs','-','',async () => Response.json({jobs:[],outcomes}))
    return await response.json()
  }
  assert.deepEqual(await sync({[film]:'released'}),{jobs:[],balance:11970})
  const retry=crypto.randomUUID()
  await post('resume',{id:film,attempt:0,quote:570},'570',retry,202)
  await sync({[retry]:'spent'})
  await sync({[retry]:'spent'})
  assert.deepEqual(await usage(),{availableUnits:11400,settledUnits:600,reservedUnits:0})
  // Run the actual HTTP boundary without giving the test a network transport.
  const keyMaterial = crypto.randomUUID()
  const companion = {
    async fetch(req: Request) {
      assert.equal(req.headers.get('cookie'),null)
      const route=new URL(req.url).pathname.slice(1)
      const id=req.headers.get('idempotency-key')!
      const stamp=req.headers.get('x-stamp')
      const message=['animation-v1',stamp,context.accountId,route,id,await req.text()].join('\n')
      assert.equal(req.headers.get('x-signature'),createHmac('sha256',keyMaterial).update(message).digest('hex'))
      if (route==='commerce/jobs') return Response.json({outcomes:{},jobs:[],balance:10000})
      assert.equal(route,'commerce/30/draft')
      return Response.json({draftPoints:30,draftId:id,script:'story',commerce:true})
    },
  }
  const active = {...env, STICKMAN_ANIMATION_SERVICE:companion, STICKMAN_ANIMATION_SIGNING_KEY:keyMaterial}
  const call=(route:string,key?:string) => stickmanHttp(new Request(origin+'/api/stickman/animation/'+route,{
    method:key?'POST':'GET',headers:{Origin:origin,Cookie:cookie,'X-Account-Scope':scope,'Content-Type':'application/json',
      ...(key?{'Idempotency-Key':key}:{})},body:key?'{}':undefined,
  }),active)
  const scriptId=crypto.randomUUID()
  assert.deepEqual(await (await call('draft',scriptId)).json(),{draftPoints:30,draftId:scriptId,script:'story'})
  assert.equal((await call('draft',scriptId)).status,200)
  assert.deepEqual(await (await call('jobs')).json(),{jobs:[],balance:11370})
  assert.equal((await call('commerce/jobs')).status,404)
  const other=await seedIdentity(sqlite,'stranger')
  await assert.rejects(animationCommerce(db,other.context,'draft',crypto.randomUUID(),'{}',async () => {
    assert.fail('Must reject before generation')
  }),{code:'insufficient_credits'})
})
