// Read-only loopback harness. No session or service credentials in browser JS.
import http from 'node:http'
import { Readable } from 'node:stream'
import { build } from 'vite'
import { api, users } from '../../../verification/ip41/site.mjs'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('./', import.meta.url))
const bundle = await build({
  root,
  configFile: false,
  publicDir: false,
  logLevel: 'error',
  oxc: { jsx: { runtime: 'automatic' } },
  build: { write: false, rollupOptions: { input: root + 'works.tsx' } },
})
const files = (Array.isArray(bundle) ? bundle[0] : bundle).output
const entry = files.find((f) => f.type === 'chunk' && f.isEntry)
const css = files.find((f) => f.fileName.endsWith('.css'))
const server = http.createServer(async (req, res) => {
  try {
    const path = req.url.split('?')[0]
    const { port } = server.address()
    if (
      req.method !== 'GET' ||
      req.headers.host !== '127.0.0.1:' + port ||
      (path !== '/' && req.headers['sec-fetch-site'] !== 'same-origin')
    )
      return res.writeHead(403).end()
    res.setHeader('Cache-Control', 'no-store')
    if (path === '/') {
      res.writeHead(200, {
        'Content-Type': 'text/html;charset=utf-8',
        'Content-Security-Policy':
          "default-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; img-src 'self' blob: data:; frame-ancestors 'none'",
      })
      return res.end(
        '<!doctype html><html lang="zh"><head><title>IP41 作品验证</title><link rel="stylesheet" href="/works.css"></head><body><div id="works"></div><script type="module" src="/works.js"></script></body></html>',
      )
    }
    if (path === '/works.js') return res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(entry.code)
    if (path === '/works.css') return res.writeHead(200, { 'Content-Type': 'text/css' }).end(css.source)
    if (path === '/api/stickman/library')
      return res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"profiles":[],"ai":false}')
    const sample = 'a439db20'
    const prefix = '/api/stickman/animation/'
    const route = path.slice(prefix.length)
    if (
      !path.startsWith(prefix) ||
      !['jobs', users[sample].filmId + '/original', users[sample].filmId + '/cover'].includes(route)
    )
      return res.writeHead(404).end()
    const result = await api(sample, route)
    res.writeHead(200, { 'Content-Type': result.headers.get('content-type') })
    Readable.fromWeb(result.body).pipe(res)
  } catch {
    res.writeHead(502).end()
  }
})
server.listen(0, '127.0.0.1', () => console.log('http://127.0.0.1:' + server.address().port + '/'))
process.stdin.on('data', () => server.close(() => process.exit(0)))
setTimeout(() => process.exit(0), 360000).unref()
