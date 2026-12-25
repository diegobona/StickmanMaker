// Offline server regression for paid/free AI portrait generation.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fixture, seedIdentity, origin } from '../commerce/tests/fixture.ts'
import { library } from '../src/stickman/library.ts'
import { endpoint, model, size } from '../src/stickman/images.ts'

const schema = await readFile('commerce/migrations/0019_character_library.sql', 'utf8')
const portrait = await readFile('public/characters/v1/teacher.png')

function generatedPng() {
  const b = Buffer.alloc(60)
  b.writeUInt32BE(0x89504e47, 0)
  b.writeUInt32BE(0x0d0a1a0a, 4)
  b.writeUInt32BE(13, 8)
  b.write('IHDR', 12, 'ascii')
  b.writeUInt32BE(941, 16)
  b.writeUInt32BE(1672, 20)
  b.set([8, 2, 0, 0, 0], 24)
  b.writeUInt32BE(0x49454e44, b.length - 8)
  b.writeUInt32BE(0xae426082, b.length - 4)
  return b
}

function memoryBucket() {
  const files = new Map()
  let failImage = false
  return {
    files,
    failNextImage() {
      failImage = true
    },
    async put(key, data) {
      if (failImage && key.includes('/draft/') && !key.endsWith('.report.json')) {
        failImage = false
        throw Error('storage unavailable')
      }
      files.set(
        key,
        typeof data === 'string'
          ? new TextEncoder().encode(data)
          : data instanceof ArrayBuffer
            ? new Uint8Array(data)
            : new Uint8Array(await new Response(data).arrayBuffer()),
      )
    },
    async get(key) {
      const data = files.get(key)
      if (!data) return null
      return {
        size: data.length,
        async arrayBuffer() {
          return data.slice().buffer
        },
        async text() {
          return new TextDecoder().decode(data)
        },
      }
    },
    async head(key) {
      return files.has(key) ? { size: files.get(key).length } : null
    },
    async delete(keys) {
      for (const key of keys) files.delete(key)
    },
    async list({ prefix }) {
      return { objects: [...files.keys()].filter((key) => key.startsWith(prefix)).map((key) => ({ key })) }
    },
  }
}

function setup(suffix = crypto.randomUUID()) {
  const f = fixture()
  f.sqlite.exec(schema)
  return f
}

async function identity(f, suffix) {
  const seeded = await seedIdentity(f.sqlite, suffix)
  const bucket = memoryBucket()
  const env = {
    ...f.env,
    STICKMAN_IMAGE_ENABLED: 'true',
    STICKMAN_IMAGE_API_KEY: 'offline',
    STICKMAN_IMAGE_BASE_URL: endpoint,
    STICKMAN_IMAGE_MODEL: model,
    STICKMAN_IMAGE_SIZE: size,
  }
  const call = (action, init, send) =>
    library(
      { db: f.db, bucket, env, scope: seeded.context },
      action,
      new Request(origin + '/api/stickman/library/' + action, init),
      send,
    )
  return { ...seeded, bucket, env, call }
}

function grant(f, context, { provider, id, units, amount = 0, status = 'paid' }) {
  const orderId = 'order-' + id
  const chargeId = 'charge-' + id
  f.sqlite
    .prepare(
      `INSERT INTO starter_orders(id,account_id,buyer_id,request_key,provider,environment,sku,
        product_ref,kind,units,minor_amount,currency,status,created)
       VALUES(?,'${context.accountId}','${context.userId}',?,?,'test','pack','portrait-test','pack',?,?, 'USD',?,unixepoch())`,
    )
    .run(orderId, id, provider, units, amount, status)
  f.sqlite
    .prepare(
      `INSERT INTO starter_charges(id,order_id,provider,environment,payment_ref,cycle_ref,
        minor_amount,currency,units) VALUES(?,?,?,'test',?,'one',?,'USD',?)`,
    )
    .run(chargeId, orderId, provider, 'payment-' + id, amount, units)
  f.sqlite
    .prepare(
      'INSERT INTO starter_credit_batches(id,account_id,units,starts) VALUES(?,?,?,unixepoch())',
    )
    .run(chargeId, context.accountId, units)
}

function generateInit(key, description) {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify({ description }),
  }
}

function mockProvider(bytes, state) {
  return async (url, init) => {
    assert.equal(String(url), endpoint + '/images/generations')
    assert.equal(init.method, 'POST')
    state.calls++
    if (state.mode === 'reject') return Response.json({ error: { message: 'policy' } }, { status: 400 })
    if (state.mode === 'network') throw Error('offline')
    if (state.delay) await new Promise((resolve) => setTimeout(resolve, state.delay))
    return Response.json({ data: [{ b64_json: bytes.toString('base64') }] })
  }
}

async function status(call) {
  const response = await call('', { method: 'GET' }, async () => {
    throw Error('unexpected provider call')
  })
  assert.equal(response.status, 200)
  return response.json()
}

const counts = (f, accountId) =>
  f.sqlite
    .prepare(
      "SELECT units,state,count(*) AS n FROM starter_tasks WHERE account_id=? AND task_key LIKE 'portrait-%' GROUP BY units,state ORDER BY units,state",
    )
    .all(accountId)
    .map(({ units, state, n }) => ({ units, state, n }))

// Two successful free images never spend welcome bonus credits, and replay is idempotent.
{
  const f = setup()
  const a = await identity(f, 'free-two')
  grant(f, a.context, { provider: 'admin', id: 'welcome-free', units: 330 })
  const bytes = generatedPng()
  const provider = { calls: 0 }
  const send = mockProvider(bytes, provider)
  let state = await status(a.call)
  assert.deepEqual(
    { ai: state.ai, price: state.credits, paid: state.paid, remaining: state.freeRemaining },
    { ai: true, price: 7, paid: false, remaining: 2 },
  )
  const firstKey = crypto.randomUUID()
  const secondKey = crypto.randomUUID()
  assert.equal((await a.call('generate', generateInit(firstKey, 'red cap'), send)).status, 200)
  state = await status(a.call)
  assert.equal(state.freeRemaining, 1)
  assert.equal((await a.call('generate', generateInit(secondKey, 'blue coat'), send)).status, 200)
  state = await status(a.call)
  assert.equal(state.freeRemaining, 0)
  assert.equal(provider.calls, 2)
  assert.equal(
    f.sqlite.prepare("SELECT SUM(available) AS n FROM starter_batch_balance WHERE account_id=?").get(a.context.accountId).n,
    330,
  )
  assert.deepEqual(counts(f, a.context.accountId), [{ units: 0, state: 'spent', n: 2 }])
  assert.equal((await a.call('generate', generateInit(secondKey, 'blue coat'), send)).status, 200)
  assert.equal(provider.calls, 2)
  assert.deepEqual(counts(f, a.context.accountId), [{ units: 0, state: 'spent', n: 2 }])
  await assert.rejects(
    a.call('generate', generateInit(secondKey, 'changed'), send),
    (error) => error.code === 'idempotency_conflict' && error.status === 409,
  )
  await assert.rejects(
    a.call('generate', generateInit(crypto.randomUUID(), 'third'), send),
    (error) => error.code === 'role_free_limit' && error.status === 402,
  )
  assert.equal(provider.calls, 2)
}

// Provider, network and storage failures release both free attempts and paid holds.
for (const failure of ['reject', 'network', 'storage']) {
  const f = setup()
  const a = await identity(f, 'failure-' + failure)
  grant(f, a.context, { provider: 'admin', id: 'welcome-' + failure, units: 330 })
  const bytes = generatedPng()
  const provider = { calls: 0, mode: failure === 'reject' || failure === 'network' ? failure : '' }
  const send = mockProvider(bytes, provider)
  if (failure === 'storage') a.bucket.failNextImage()
  await assert.rejects(
    a.call('generate', generateInit(crypto.randomUUID(), 'failed once'), send),
    Error,
    failure + ' generation should not succeed',
  )
  assert.equal((await status(a.call)).freeRemaining, 2)
  assert.deepEqual(counts(f, a.context.accountId), [{ units: 0, state: 'released', n: 1 }])
  provider.mode = ''
  assert.equal((await a.call('generate', generateInit(crypto.randomUUID(), 'works now'), send)).status, 200)
  assert.equal((await status(a.call)).freeRemaining, 1)
  assert.equal(provider.calls, 2)
  assert.deepEqual(counts(f, a.context.accountId), [
    { units: 0, state: 'released', n: 1 },
    { units: 0, state: 'spent', n: 1 },
  ])
}

// Concurrent requests cannot reserve more than the two permitted free images.
{
  const f = setup()
  const a = await identity(f, 'concurrent')
  const bytes = generatedPng()
  const provider = { calls: 0, delay: 20 }
  const send = mockProvider(bytes, provider)
  const results = await Promise.allSettled(
    Array.from({ length: 3 }, (_, i) =>
      a.call('generate', generateInit(crypto.randomUUID(), 'concurrent ' + i), send),
    ),
  )
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 2)
  assert.equal(
    results.filter((result) => result.status === 'rejected' && result.reason.code === 'role_free_limit').length,
    1,
  )
  assert.equal(provider.calls, 2)
  assert.deepEqual(counts(f, a.context.accountId), [{ units: 0, state: 'spent', n: 2 }])
}

// A purchased pack switches every later new image to 7 credits. Failed attempts release the hold.
{
  const f = setup()
  const a = await identity(f, 'paid')
  grant(f, a.context, { provider: 'stripe', id: 'pack-paid', units: 6600, amount: 990 })
  let state = await status(a.call)
  assert.deepEqual(
    { price: state.credits, paid: state.paid, remaining: state.freeRemaining },
    { price: 7, paid: true, remaining: 0 },
  )
  const bytes = generatedPng()
  const provider = { calls: 0 }
  const send = mockProvider(bytes, provider)
  const key = crypto.randomUUID()
  assert.equal((await a.call('generate', generateInit(key, 'paid image'), send)).status, 200)
  assert.equal(
    f.sqlite.prepare("SELECT SUM(available) AS n FROM starter_batch_balance WHERE account_id=?").get(a.context.accountId).n,
    6593,
  )
  assert.deepEqual(counts(f, a.context.accountId), [{ units: 7, state: 'spent', n: 1 }])
  assert.equal((await a.call('generate', generateInit(key, 'paid image'), send)).status, 200)
  assert.equal(provider.calls, 1)
  provider.mode = 'network'
  await assert.rejects(a.call('generate', generateInit(crypto.randomUUID(), 'failed paid'), send))
  assert.equal(
    f.sqlite.prepare("SELECT SUM(available) AS n FROM starter_batch_balance WHERE account_id=?").get(a.context.accountId).n,
    6593,
  )
  assert.deepEqual(counts(f, a.context.accountId), [
    { units: 7, state: 'released', n: 1 },
    { units: 7, state: 'spent', n: 1 },
  ])
}

// A purchased user is always billed at 7 credits and receives a payment error when that balance is empty.
{
  const f = setup()
  const a = await identity(f, 'empty-paid')
  grant(f, a.context, { provider: 'stripe', id: 'pack-empty-paid', units: 7, amount: 990 })
  const provider = { calls: 0 }
  const send = mockProvider(generatedPng(), provider)
  assert.equal((await a.call('generate', generateInit(crypto.randomUUID(), 'uses paid'), send)).status, 200)
  await assert.rejects(
    a.call('generate', generateInit(crypto.randomUUID(), 'cannot use bonus'), send),
    (error) => error.code === 'insufficient_credits' && error.status === 402,
  )
  assert.equal(provider.calls, 1)
}

// Uploading, saving and archiving stay free and never refill free uses.
{
  const f = setup()
  const a = await identity(f, 'save-free')
  const provider = { calls: 0 }
  const send = mockProvider(generatedPng(), provider)
  assert.equal((await a.call('generate', generateInit(crypto.randomUUID(), 'kept'), send)).status, 200)
  assert.equal((await status(a.call)).freeRemaining, 1)
  for (const [name, type] of [
    ['uploaded', 'upload'],
    ['saved', 'ai'],
  ]) {
    const form = new FormData()
    form.set('name', name)
    form.set('origin', type)
    form.set('image', new File([portrait], 'portrait.png', { type: 'image/png' }))
    const response = await a.call(
      'save',
      {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: form,
      },
      send,
    )
    assert.equal(response.status, 200)
    const saved = await response.json()
    const archived = await a.call(
      'archive',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({ id: saved.id, archived: true }),
      },
      send,
    )
    assert.equal(archived.status, 200)
  }
  assert.equal(provider.calls, 1)
  assert.equal((await status(a.call)).freeRemaining, 1)
  assert.deepEqual(counts(f, a.context.accountId), [{ units: 0, state: 'spent', n: 1 }])
}

// Missing provider configuration remains an explicit offline state and reserves nothing.
{
  const f = setup()
  const a = await identity(f, 'offline')
  a.env.STICKMAN_IMAGE_ENABLED = 'false'
  const provider = { calls: 0 }
  await assert.rejects(
    a.call('generate', generateInit(crypto.randomUUID(), 'offline'), mockProvider(generatedPng(), provider)),
    (error) => error.code === 'role_offline',
  )
  assert.equal(provider.calls, 0)
  assert.deepEqual(counts(f, a.context.accountId), [])
  assert.equal((await status(a.call)).ai, false)
}

console.log('PASS AI character free quota, paid credits, idempotency, failures and concurrency')
