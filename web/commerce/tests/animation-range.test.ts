import assert from 'node:assert/strict'
import test from 'node:test'
import { stickmanHttp } from '../../src/stickman/service.ts'
import { fixture, origin, seedIdentity } from './fixture.ts'

test('remote animation only forwards range headers after authenticating the account', async () => {
  const { env, sqlite } = fixture()
  const { cookie, context } = await seedIdentity(sqlite, 'range')
  const film = crypto.randomUUID()
  const path = origin + '/api/stickman/animation/' + film + '/'
  const received: Request[] = []
  const bound = {
    ...env,
    STICKMAN_ANIMATION_SIGNING_KEY: crypto.randomUUID(),
    STICKMAN_ANIMATION_SERVICE: {
      async fetch(r: Request) {
        received.push(r)
        assert.equal(r.headers.get('cookie'), null)
        assert.equal(r.headers.get('x-owner'), context.accountId)
        assert(r.headers.has('x-signature'))
        assert.equal(r.headers.has('x-extra'), false)
        if (r.url.endsWith('/story')) return Response.json({ script: 'ok' })
        const headers = { ETag: '"v1"', 'Accept-Ranges': 'bytes', 'X-Private': 'hidden', 'Set-Cookie': 'x=1' }
        if (r.method === 'HEAD') return new Response(null, { headers: { ...headers, 'Content-Length': '4' } })
        if (r.headers.get('range') === 'bytes=9-')
          return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': 'bytes */4' } })
        assert.equal(r.headers.get('Range'), 'bytes=1-2')
        assert.equal(r.headers.get('If-Range'), '"v1"')
        return new Response('bc', { status: 206, headers: { ...headers, 'Content-Range': 'bytes 1-2/4' } })
      },
    },
  }
  const call = (part: string, method = 'GET', range = 'bytes=1-2', session = cookie) =>
    stickmanHttp(
      new Request(path + part, {
        method,
        headers: {
          Cookie: session,
          'X-Account-Scope': context.accountId + ':0',
          'X-Owner': 'forged',
          'X-Extra': 'private',
          Range: range,
          'If-Range': '"v1"',
        },
      }),
      bound,
    )
  assert.equal((await call('original', 'GET', 'bytes=0-1', '')).status, 401)
  assert.equal(received.length, 0)
  const partial = await call('original')
  assert.equal(partial.status, 206)
  assert.equal(await partial.text(), 'bc')
  assert.equal(partial.headers.get('content-range'), 'bytes 1-2/4')
  assert.equal(partial.headers.get('etag'), '"v1"')
  assert.equal(partial.headers.get('x-private'), null)
  assert.equal(partial.headers.get('set-cookie'), null)
  const head = await call('original', 'HEAD')
  assert.equal(head.headers.get('content-length'), '4')
  assert.equal(head.body, null)
  assert.equal(received.at(-1)?.headers.get('range'), null)
  const invalid = await call('original', 'GET', 'bytes=9-')
  assert.equal(invalid.status, 416)
  assert.equal(invalid.headers.get('content-range'), 'bytes */4')
  assert.equal((await call('story', 'HEAD')).status, 404)
  assert.equal((await call('story')).status, 200)
  assert.equal(received.at(-1)?.headers.get('range'), null)
})
