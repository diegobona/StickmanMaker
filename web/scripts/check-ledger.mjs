// Run against a local preview with a single simulated 900-second grant.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import {
  resolveAccount,
  availableCredits,
  reserveTask,
  claimTask,
  releaseTask,
} from '../src/commerce/tasks.ts'
const port = Number(process.argv[2] ?? 5194)
assert(Number.isInteger(port) && port >= 1024 && port < 65536)
const origin = 'http://127.0.0.1:' + port
const base = origin + '/api/commerce/'
const { database } = JSON.parse(readFileSync('.cloudflare/commerce-preview-' + port + '.json', 'utf8'))
assert.match(database, /^[a-f0-9-]{36}$/)
const db = {
  prepare(sql) {
    return {
      bind(...params) {
        async function first() {
          const output = execFileSync(
            process.execPath,
            [
              'node_modules/cf/bin/cf',
              'd1',
              'raw',
              database,
              '--local',
              '--profile',
              'default',
              '--sql',
              sql,
              ...params.flatMap((p) => {
                assert(p !== null)
                return ['--params', String(p)]
              }),
            ],
            { encoding: 'utf8', env: { ...process.env, CLOUDFLARE_CF_FETCH_ENABLED: 'false' } },
          )
          const [result] = JSON.parse(output.slice(output.indexOf('[')))
          assert(result.success)
          const { columns, rows } = result.results
          return rows.length ? Object.fromEntries(columns.map((k, i) => [k, rows[0][i]])) : null
        }
        return { first }
      },
    }
  },
}
const headers = { origin, 'content-type': 'application/json', connection: 'close' }
assert.equal((await fetch(base + 'account')).status, 401)
const res = await fetch(base + 'local-sign-in', { method: 'POST', headers, body: '{}', redirect: 'error' })
assert.equal(res.status, 200)
headers.cookie = res.headers.get('set-cookie').split(';')[0]
async function get(route) {
  const r = await fetch(base + route, { headers, redirect: 'error' })
  assert.equal(r.status, 200, route)
  return r.json()
}
const account = await get('account')
headers['X-Account-Scope'] = account.accountId + ':' + account.scopeVersion
const billing = await get('billing')
assert(Object.values(billing.channels).every((c) => c === 'disabled'))
assert(billing.products.every((p) => !p.available))
console.log('Unauthenticated blocked, local sign-in OK, payment channels disabled')
const context = await resolveAccount(new Request(base, { headers }), { COMMERCE_DB: db })
assert.equal(context.accountId, account.accountId)
async function check(units) {
  assert.equal((await availableCredits(db, context)).units, units)
  console.log('Available seconds', units)
}
await check(900)
const request = { taskKey: crypto.randomUUID(), units: 30, inputHash: 'e'.repeat(64) }
const { task } = await reserveTask(db, context, request)
assert.equal((await reserveTask(db, context, request)).task.id, task.id)
const claim = await claimTask(db, task.id)
assert(claim)
try {
  assert.equal((await get('tasks/' + task.id)).state, 'held')
  await check(870)
} finally {
  assert.equal((await releaseTask(db, task.id, claim.lease)).state, 'released')
}
assert.equal((await releaseTask(db, task.id, claim.lease)).state, 'released')
assert.equal((await get('tasks/' + task.id)).state, 'released')
await check(900)
console.log('D1 duplicate reservation and duplicate release OK')
