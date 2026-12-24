import { DurableObject } from 'cloudflare:workers'
import { animationArchive, type ArchiveBucket } from '../../src/stickman/animationArchive.ts'

interface Env {
  S3: DurableObjectNamespace
  IP40_TOKEN: string
  OTHER_TOKEN: string
  ARCHIVE: R2Bucket & ArchiveBucket
}

const fail = (status = 404) =>
  new Response(null, { status, headers: { 'Cache-Control': 'private, no-store' } })
const json = (obj: unknown, status = 200) =>
  Response.json(obj, { status, headers: { 'Cache-Control': 'no-store' } })
const owner = 'isolated-replay'

export class Verify extends DurableObject<Env> {
  async fetch(req: Request) {
    const box = this.ctx.container!
    const [, id, stage, action, offset] = new URL(req.url).pathname.split('/')
    if (action === 'stop') {
      const running = box.running
      if (running) await box.destroy()
      return json({ running, stopped: !box.running })
    }
    const archive = await animationArchive(this.env.ARCHIVE, owner, id)
    const previous = await archive.read()
    if (previous?.phase === 'delivered' || (previous && stage === 'a')) return json({ saved: previous })
    if (stage === 'b' && !previous) return fail(409)
    if (!box.running && action !== 'start') return json({ state: 'off' }, 409)
    if (!box.running) box.start({ enableInternet: false })
    await box.setInactivityTimeout(120000)
    const port = box.getTcpPort(8080)
    const call = (path: string, method = 'GET', body?: ArrayBuffer) =>
      port.fetch('http://container/' + path, {
        method,
        body,
        headers: { Connection: 'close' },
        signal: AbortSignal.timeout(45000),
      })
    if (action === 'start') {
      const until = Date.now() + 50000
      do {
        try {
          const response = await call('status')
          if (response.ok) return json(await response.json())
        } catch {}
        await new Promise((r) => setTimeout(r, 400))
      } while (box.running && Date.now() < until)
      return json({ error: 'cold start' }, 503)
    }
    if (action === 'part' && stage === 'a') {
      const size = Number(req.headers.get('Content-Length'))
      if (!size || size > 8388608) return fail(413)
      return call('part/' + offset, 'PUT', await req.arrayBuffer())
    }
    const status = await call('status')
    if (!status.ok) return fail(503)
    const report = await status.json<{
      state: string
      offset: number
      job: string
      attempt: number
      bytes: number
      sha: string
      mp4: string
      review?: string[]
      media?: { freezeCheck: string }
    }>()
    if (action === 'status') return json(report)
    if (action === 'advance') {
      if (report.state !== 'empty') return json(report)
      if (stage === 'b' && previous) {
        // One bounded read at a time. A retry asks the instance for its
        // actual offset, so a lost acknowledgement cannot append twice.
        if (report.offset < previous.bytes) {
          const part = await archive.restore(report.offset, 8 * 1024 * 1024)
          if (part.state.etag !== previous.etag) return fail(409)
          const data = await new Response(part.body).arrayBuffer()
          if (data.byteLength !== part.length) return fail(502)
          return call('part/' + report.offset, 'PUT', data)
        }
        return call('restore/' + previous.sha, 'POST')
      }
      return call('pause/' + id, 'POST')
    }
    if (action === 'commit' && report.state === 'finished') {
      const paused = stage === 'a'
      if (
        !paused &&
        (report.job !== previous?.job || report.media?.freezeCheck !== 'passed' || !report.review?.length)
      )
        return fail(409)
      const output = await call(paused ? 'checkpoint' : 'movie')
      if (!output.ok || !output.body || Number(output.headers.get('Content-Length')) !== report.bytes)
        return fail(502)
      const transfer = new FixedLengthStream(report.bytes)
      const [saved] = await Promise.all([
        archive.commit(
          previous,
          {
            phase: paused ? 'paused' : 'delivered',
            job: report.job,
            attempt: report.attempt,
            bytes: report.bytes,
            sha: paused ? report.sha : report.mp4,
          },
          transfer.readable,
        ),
        output.body.pipeTo(transfer.writable),
      ])
      return json({ saved })
    }
    return fail(409)
  }
}

export default {
  async fetch(req: Request, env: Env) {
    const auth = req.headers.get('Authorization')
    const primary = env.IP40_TOKEN && auth === 'Bearer ' + env.IP40_TOKEN
    if (!primary && !(env.OTHER_TOKEN && auth === 'Bearer ' + env.OTHER_TOKEN)) return fail()
    const path = new URL(req.url).pathname
    if (primary && path === '/purge' && req.method === 'DELETE') {
      // Only the two fixture prefixes in this temporary bucket.
      const list = await env.ARCHIVE.list({ prefix: 'animation/v1/' })
      const keys = list.objects.map((o) => o.key)
      if (list.truncated || keys.some((k) => !/^animation\/v1\/[a-f0-9]{64}\/(a439db20|b9b4b607)\//.test(k)))
        return fail(409)
      if (keys.length) await env.ARCHIVE.delete(keys)
      return json({ deleted: keys.length, remaining: (await env.ARCHIVE.list()).objects.length })
    }
    const match = path.match(
      /^\/(a439db20|b9b4b607)\/(movie|state|[ab]\/(?:status|start|part\/\d+|advance|commit|stop))$/,
    )
    if (!match) return fail()
    const [, id, action] = match
    const archive = await animationArchive(env.ARCHIVE, primary ? owner : 'other', id)
    if (action === 'movie') return archive.download(req)
    if (action === 'state') {
      const saved = await archive.read()
      return saved ? json(saved) : fail()
    }
    if (!primary) return fail()
    const [stage, op] = action.split('/')
    if (req.method !== (op === 'status' ? 'GET' : op === 'part' ? 'PUT' : 'POST')) return fail(405)
    const target = env.S3.get(env.S3.idFromName(id + '-' + stage))
    try {
      return await target.fetch(req)
    } catch (e) {
      return json({ error: String(e).slice(0, 290) }, 503)
    }
  },
}
