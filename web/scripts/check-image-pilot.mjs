// Offline replay of a real, sanitized TuZi delivery. All network calls are mocked.
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { mkdir, readFile, copyFile, mkdtemp, rm } from 'node:fs/promises'
import { join, dirname, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { backgroundPilot } from './image-pilot.mjs'

const root = '../verification/tuzi'
const base = 'https://api.tu-zi.com/v1'
const read = async (name) => JSON.parse(await readFile(join(root, name), 'utf8'))
const { model, size } = await read('request.json')
const cfg = { enabled: true, base, model, size, key: 'offline-test' }
const image = await readFile(join(root, 'aquarium.png'))
const receipt = await read('receipt.json')
const delivery = await read('download.json')
const bill = await read('billing.json')
assert.equal(receipt.count, 1)
assert.equal(bill.details.billed_image_count, 1)
assert.equal(bill.details.billing_log_status, 'settled')
assert.equal(bill.cny, +((bill.quota / bill.rate.quota_per_unit) * bill.rate.usd_exchange_rate).toFixed(8))
assert.equal(createHash('sha256').update(image).digest('hex'), delivery.sha256)
assert.equal(receipt.host, 'apioss31.sydney-ai.com')
const mockURL = 'https://' + receipt.host + '/demo.png'
const folder = await mkdtemp(join(tmpdir(), 'pilot-verify-'))
const prepare = async (dir) => {
  await mkdir(dir, { recursive: true })
  await copyFile(join(root, 'source/background-plan.json'), join(dir, 'background-plan.json'))
}
try {
  let n = 0
  const send = async (url, opts) => {
    assert.equal(opts.redirect, 'error')
    n++
    if (n === 1) {
      assert.equal(url, base + '/images/generations')
      assert.equal(opts.method, 'POST')
      assert.deepEqual(JSON.parse(opts.body), await read('request.json'))
      return Response.json({ data: [{ url: mockURL }] })
    }
    assert.equal(url, mockURL)
    assert.equal(opts.method, 'GET')
    assert.equal(opts.credentials, 'omit')
    assert(!opts.headers)
    return new Response(image)
  }
  await prepare(folder)
  const [ok] = await backgroundPilot(folder, cfg, { send, budget: 1 })
  assert.equal(n, 2)
  assert.equal(ok.status, 'received')
  const cache = new Map([[ok.key, image]])
  const never = () => {
    throw Error('network forbidden')
  }
  for (const id of ['builtin', 'ai']) {
    const dir = join(root, id)
    await prepare(dir)
    for (const file of ['voice.wav', 'input.json', 'timeline.json', 'cast.json']) {
      await copyFile(join(root, 'source', file), join(dir, file))
    }
    const [part] = await backgroundPilot(
      dir,
      { ...cfg, enabled: false },
      { approved: id === 'ai' ? cache : new Map(), send: never },
    )
    if (id === 'builtin') assert.equal(part.status, 'disabled')
    else {
      assert(['approved-cache', 'reused'].includes(part.status))
      assert.deepEqual(await readFile(join(dir, 'backgrounds', part.id + '.img')), image)
    }
  }
  for (const [i, url] of [
    'https://other.sydney-ai.com/p.png',
    'https://apioss31.sydney-ai.com.invalid/p.png',
    'https://u:p@apioss31.sydney-ai.com/p.png',
    'http://apioss31.sydney-ai.com/p.png',
  ].entries()) {
    const wd = join(folder, 'invalid' + i)
    await prepare(wd)
    const [failed] = await backgroundPilot(wd, cfg, {
      send: async (_url, opts) => {
        assert.equal(opts.method, 'POST')
        return Response.json({ data: [{ url }] })
      },
      budget: 1,
    })
    assert.equal(failed.status, 'unverified-host')
  }
  console.log(
    'PASS offline replay, anonymous CDN download, origin checks, asset hash, one billed image and local reuse',
  )
} finally {
  assert.equal(dirname(resolve(folder)), resolve(tmpdir()))
  await rm(folder, { recursive: true, force: true })
}
