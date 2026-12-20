// All transport is injected, disabled on disk and denied for unexpected hosts.
import assert from 'node:assert/strict'
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { dirname, resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { settings, backgroundPilot } from './image-pilot.mjs'

const dir = '../verification/performance/backgrounds-test'
const { base, model, size } = await settings()
const fixture = await readFile(join(dir, 'fixture.png'))
const off = { base, model, size, enabled: false, key: '' }
const cfg = { ...off, enabled: true, key: 'offline-only' }
const b64_json = fixture.toString('base64')
let count = 0
const send = async (url, opts) => {
  assert.equal(opts.redirect, 'error')
  if (opts.method === 'GET') {
    assert.equal(url, base + '/image/mock')
    assert(!opts.headers)
    return new Response(fixture)
  }
  assert.equal(url, base + '/images/generations')
  assert.equal(opts.headers.Authorization, 'Bearer offline-only')
  const body = JSON.parse(opts.body)
  assert.equal(body.size, '941x1672')
  assert.equal(body.n, 1)
  assert.equal(body.model, 'gpt-image-2.6-1k')
  assert(!body.prompt.includes('Private'))
  count++
  return Response.json({ data: [count % 2 ? { b64_json } : { url: base + '/image/mock' }] })
}
const needs = JSON.parse(await readFile(join(dir, 'background-plan.json'), 'utf8'))
assert.deepEqual(needs, ['museum-day', 'gym-day'])
const offResult = await backgroundPilot(dir, off, { send, budget: 6 })
assert.equal(count, 0)
assert(offResult.every((x) => ['disabled', 'reused'].includes(x.status)))
const sandbox = await mkdtemp(join(tmpdir(), 'stickman-test-'))
try {
  async function test(name, ids, options = {}) {
    const root = join(sandbox, name)
    await mkdir(root, { recursive: true })
    await writeFile(join(root, 'background-plan.json'), JSON.stringify(ids))
    return backgroundPilot(root, cfg, { budget: 6, send, ...options })
  }
  const ok = await test('normal', [...needs, needs[0]])
  assert.deepEqual(
    ok.map((x) => x.status),
    ['received', 'received'],
  )
  assert.equal(count, 2)
  assert((await test('normal', needs)).every((x) => x.status === 'reused'))
  const approved = new Map(ok.map((x) => [x.key, fixture]))
  assert((await test('cache', needs, { approved })).every((x) => x.status === 'approved-cache'))
  assert.equal(count, 2)
  const ids = [...needs, 'hospital-day', 'classroom-day', 'castle-day', 'bakery-day', 'factory-day']
  let calls = 0
  const fail = async () => {
    calls++
    if (calls === 1) throw Error('simulated timeout')
    if (calls === 2) return Response.json({ data: [] })
    if (calls === 3) return Response.json({ data: [{ url: 'https://invalid.example/result' }] })
    if (calls === 4) return new Response('', { status: 429 })
    if (calls === 5) return Response.json({ error: 'provider', data: [{ b64_json }] })
    const wrong = Buffer.from(fixture)
    wrong.writeUInt32BE(1024, 16)
    return Response.json({ data: [{ b64_json: wrong.toString('base64') }] })
  }
  const failed = await test('fault', ids, { send: fail })
  assert.deepEqual(
    failed.map((r) => r.status),
    ['fallback', 'fallback', 'unverified-host', 'fallback', 'fallback', 'fallback', 'limit'],
  )
  assert((await test('fault', ids, { send: fail })).every((x) => x.status === 'limit'))
  assert.equal(calls, 6)
  await assert.rejects(test('path', ['../../unknown']))
  await assert.rejects(test('budget', ids, { budget: 7 }))
  const cached = await backgroundPilot(dir, off, { approved, send })
  assert(cached.every((r) => ['reused', 'approved-cache'].includes(r.status)))
  assert.equal(count, 2)
  console.log(
    'PASS offline only. Inline + same-origin URL, no key on GET, disabled mode, approved cache, duplicate places, bad image, timeout, empty response, 429, business error and host guard. Six budget slots across restart.',
  )
} finally {
  assert.equal(dirname(resolve(sandbox)), resolve(tmpdir()))
  await rm(sandbox, { recursive: true, force: true })
}
