import { DurableObject } from 'cloudflare:workers'
import { bytes, digest, hex, mac, same, type Database } from '../../src/commerce/db.ts'
import { settleTask, releaseTask } from '../../src/commerce/tasks.ts'
import { stickmanHttp } from '../../src/stickman/service.ts'
import { animationArchive, type ArchiveBucket } from '../../src/stickman/animationArchive.ts'

interface Env {
  BOX: DurableObjectNamespace
  STUDIO: DurableObjectNamespace
  IP41_GATE: string
  SIGNING: string
  COMMERCE_AUTH_SECRET: string
  ARCHIVE: R2Bucket & ArchiveBucket
  COMMERCE_DB: D1Database & Database
}
type RecordData = {
  sample: string
  draft: { idea: string }
  script: string
  background: string
  filmDigest: string
  bytes: number
}
type Row = {
  id: string
  points: number
  movie: boolean
  title: string
  created: number
  elapsed: number
  finished: boolean
  stage: string
}
type Report = {
  state: string
  boot: string
  offset: number
  job: string
  attempt: number
  bytes: number
  sha: string
  mp4: string
  media?: { freezeCheck: string }
  review?: string[]
  references: string[]
  cover?: string
  row?: Row
  elapsed: number
  log?: string
}
type Job = {
  id: string
  owner: string
  draftId: string
  sample: string
  created: number
  bytes: number
  phase: 'first' | 'resume' | 'spent' | 'released'
  first?: string
  second?: string
  row?: Row
  checkpoint?: number
  attempt?: number
  mp4?: string
  review?: string[]
  references?: string[]
  ticks: number
  errors: number
  consecutive: number
  last?: string
  done?: number
  stopA?: boolean
  stopB?: boolean
}
const origin = 'https://stickman-ip41-f72c06.zw83716.workers.dev'
const absent = () => new Response(null, { status: 404 })
const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } })
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const stub = (ns: DurableObjectNamespace, name: string) => ns.get(ns.idFromName(name))
const key = (j: Job) => 'jobs/' + j.owner + '/' + j.id
const boxFor = (env: Env, j: Job, stage: string) => stub(env.BOX, key(j) + '/' + stage)
const checked = async (r: Response, step: string) => {
  if (!r.ok) throw Error(step + ' HTTP ' + r.status)
  return r
}

// No routes from the public Worker to the render port. Only the coordinator
// can send bounded historical payloads to a single task's isolated instance.
export class Render extends DurableObject<Env> {
  async fetch(r: Request) {
    const box = this.ctx.container!
    const path = new URL(r.url).pathname
    if (path === '/stop') {
      if (box.running) await box.destroy()
      return json({ off: !box.running })
    }
    if (!box.running) {
      if (path !== '/status') return absent()
      box.start({ enableInternet: false })
    }
    await box.setInactivityTimeout(120000)
    const data = r.method === 'PUT' ? await r.arrayBuffer() : undefined
    if (data && data.byteLength > 8388608) return absent()
    return box
      .getTcpPort(8080)
      .fetch('http://container' + path, { method: r.method, body: data, headers: { Connection: 'close' } })
  }
}

async function records(env: Env) {
  const data = await env.ARCHIVE.get('sources/records.json')
  if (!data) throw Error('fixtures unavailable')
  return data.json<Record<string, RecordData>>()
}

export class Studio extends DurableObject<Env> {
  async fetch(r: Request) {
    const url = new URL(r.url)
    const store = this.ctx.storage
    if (url.hostname === 'observer.internal') return json((await store.get<Job>('job')) ?? null)
    const owner = r.headers.get('x-owner') ?? ''
    const id = r.headers.get('idempotency-key') ?? ''
    const stamp = r.headers.get('x-stamp') ?? ''
    const path = url.pathname.slice(1)
    const body = await r.text()
    const signed = ['animation-v1', stamp, owner, path, id, body].join('\n')
    if (
      url.hostname !== 'animation.internal' ||
      !owner ||
      !stamp ||
      !Number.isSafeInteger(Number(stamp)) ||
      Math.abs(Date.now() - Number(stamp)) > 60000 ||
      r.headers.has('cookie') ||
      r.headers.has('authorization') ||
      !same(hex(await mac(bytes(this.env.SIGNING), signed)), r.headers.get('x-signature') ?? '')
    )
      return absent()
    if (r.method === 'POST')
      return this.ctx.blockConcurrencyWhile(async () => {
        const item = (await records(this.env))[owner]
        if (!item) return json({}, 400)
        const data = JSON.parse(body)
        const draftId = await store.get<string>('draft')
        if (path === 'commerce/30/draft') {
          if (JSON.stringify(item.draft) !== body || (draftId && draftId !== id)) return json({}, 422)
          await store.put('draft', id)
          return json({
            script: item.script,
            background: item.background,
            draftId: id,
            draftPoints: 30,
            roles: [],
          })
        }
        if (path !== 'commerce/570/film' || data.draftCredit !== 30 || !draftId || data.draftId !== draftId)
          return json({}, 400)
        const { draftId: _, draftCredit: __, ...film } = data
        if ((await digest(JSON.stringify(film))) !== item.filmDigest) return json({}, 400)
        const old = await store.get<Job>('job')
        if (old) return old.id === id ? json({ id }) : json({ error: 'draft_credit_changed' }, 409)
        const job: Job = {
          owner,
          id,
          draftId,
          sample: item.sample,
          created: Date.now(),
          bytes: item.bytes,
          phase: 'first',
          ticks: 0,
          errors: 0,
          consecutive: 0,
        }
        const payload = { owner, filmId: id, draftId, draft: item.draft, film: data }
        await this.env.ARCHIVE.put(key(job) + '/submission', JSON.stringify(payload))
        await store.transaction(async (tx) => {
          await tx.put('job', job)
          await tx.setAlarm(Date.now() + 1500)
        })
        return json({ id }, 202)
      })
    const draft = await store.get<string>('draft')
    const j = await store.get<Job>('job')
    if (path === 'commerce/jobs') {
      const outcomes: Record<string, string> = {}
      if (draft) outcomes[draft] = 'spent'
      if (j?.done) outcomes[j.id] = j.phase
      const rows = j
        ? [
            j.phase === 'spent' && j.row
              ? {
                  ...j.row,
                  created: j.created / 1000,
                  elapsed: Math.round(((j.done ?? Date.now()) - j.created) / 1000),
                }
              : {
                  id: j.id,
                  duration: 60,
                  points: j.phase === 'released' ? 0 : 570,
                  draftCredit: 30,
                  finished: !!j.done,
                  movie: false,
                  stage: j.done ? '生成未完成' : '正在制作动画',
                  title: '动画',
                  created: j.created / 1000,
                  elapsed: Math.round(((j.done ?? Date.now()) - j.created) / 1000),
                },
          ]
        : []
      return json({ enabled: true, draftPrice: 30, latestDraftId: j ? null : draft, jobs: rows, outcomes })
    }
    if (draft && path === 'commerce/' + draft + '/draft' && !j) {
      const { script, background } = (await records(this.env))[owner]
      return json({ draftId: draft, script, background, draftPoints: 30 })
    }
    if (!j || j.owner !== owner || !path.startsWith('customer/' + j.id + '/')) return absent()
    const what = path.split('/')[2]
    if (what === 'story') {
      const obj = await this.env.ARCHIVE.get(key(j) + '/submission')
      const { film } = await obj!.json<{ film: Record<string, unknown> }>()
      const { script, background, style, ratio, seconds } = film
      return json({ script, background, style, ratio, seconds })
    }
    if (j.phase !== 'spent') return absent()
    if (what === 'cover') return new Response((await this.env.ARCHIVE.get(key(j) + '/cover'))!.body)
    if (what === 'original') return (await animationArchive(this.env.ARCHIVE, owner, j.id)).download(r)
    return absent()
  }

  async finish(j: Job, outcome: 'spent' | 'released') {
    const db = this.env.COMMERCE_DB
    const task = await db
      .prepare('SELECT id FROM starter_tasks WHERE account_id=? AND task_key=?')
      .bind(j.owner, 'stickman-animation-' + j.id)
      .first<{ id: string }>()
    if (!task) throw Error('reservation missing')
    const result = await (outcome === 'spent' ? settleTask : releaseTask)(db, task.id)
    if (result?.state !== outcome) throw Error('unexpected settlement')
    j.phase = outcome
    j.done = Date.now()
  }

  async alarm() {
    const store = this.ctx.storage
    const j = await store.get<Job>('job')
    if (!j || j.done) return
    j.ticks++
    // Leave an independent wakeup behind even if this invocation dies.
    await store.setAlarm(Date.now() + 60000)
    let delay = 250
    try {
      delay = await this.advance(j)
      j.consecutive = 0
    } catch (e) {
      j.errors++
      j.consecutive++
      j.last = String(e).slice(0, 150)
      delay = Math.min(8000, j.consecutive * 1300)
    }
    await store.transaction(async (tx) => {
      await tx.put('job', j)
      if (j.done || j.consecutive >= 35) await tx.deleteAlarm()
      else await tx.setAlarm(Date.now() + delay)
    })
  }

  async advance(j: Job) {
    if (j.sample === 'failure') {
      await this.finish(j, 'released')
      return 0
    }
    const archive = await animationArchive(this.env.ARCHIVE, j.owner, j.id)
    const saved = await archive.read()
    const stop = async (stage: string) => {
      const response = await boxFor(this.env, j, stage).fetch('https://render/stop', { method: 'POST' })
      if (!(await response.json<{ off: boolean }>()).off) throw Error('not stopped')
      return true
    }
    if (saved?.phase === 'delivered') {
      if (!j.row || saved.sha !== j.mp4) throw Error('delivery receipt missing')
      j.stopB = await stop('resume')
      await this.finish(j, 'spent')
      return 0
    }
    if (saved && j.phase === 'first') {
      j.checkpoint = saved.bytes
      j.stopA = await stop('first')
      j.phase = 'resume'
      return 500
    }
    const call = async (path: string, method = 'GET', body?: ArrayBuffer) => {
      const target = boxFor(this.env, j, j.phase)
      return checked(await target.fetch('https://render/' + path, { method, body }), path)
    }
    const s = await (await call('status')).json<Report>()
    if (!saved) j.first = s.boot
    else j.second = s.boot
    if (s.state === 'failed') throw Error('SDK failure ' + s.log?.slice(-120))
    if (s.state === 'running') return 3800
    if (s.state === 'empty') {
      const length = saved?.bytes ?? j.bytes
      if (s.offset < length) {
        const size = Math.min(8 * 1024 * 1024, length - s.offset)
        const part = saved
          ? await archive.restore(s.offset, size)
          : await this.env.ARCHIVE.get('sources/' + j.sample + '.tgz', {
              range: { offset: s.offset, length: size },
            })
        if (!part) throw Error('missing input')
        const data = await new Response(part.body).arrayBuffer()
        if (data.byteLength !== size) throw Error('incomplete input')
        await (await call('part/' + s.offset, 'PUT', data)).arrayBuffer()
        return 75
      }
      if (s.offset !== length) throw Error('incorrect input')
      const submission = await this.env.ARCHIVE.get(key(j) + '/submission')
      if (!submission) throw Error('submission missing')
      await (await call('submission', 'PUT', await submission.arrayBuffer())).arrayBuffer()
      await wait(180)
      await (await call(saved ? 'restore/' + saved.sha : 'pause/' + j.sample, 'POST')).arrayBuffer()
      return 2500
    }
    if (s.state !== 'finished' || s.job !== j.id || s.attempt !== (saved ? 1 : 0))
      throw Error('invalid report')
    if (saved) {
      if (
        !s.row?.movie ||
        s.row.id !== j.id ||
        s.row.points !== 570 ||
        !s.cover ||
        !s.review?.length ||
        s.media?.freezeCheck !== 'passed' ||
        j.first === s.boot
      )
        throw Error('quality or receipt mismatch')
      await this.env.ARCHIVE.put(
        key(j) + '/cover',
        Uint8Array.from(atob(s.cover), (c) => c.charCodeAt(0)),
      )
      Object.assign(j, {
        mp4: s.mp4,
        review: s.review,
        references: s.references,
        attempt: s.attempt,
        row: s.row,
      })
    }
    await this.ctx.storage.put('job', j)
    await wait(200)
    const response = await call(saved ? 'movie' : 'checkpoint')
    if (!response.body || Number(response.headers.get('Content-Length')) !== s.bytes)
      throw Error('incorrect transfer size')
    const pipe = new FixedLengthStream(s.bytes)
    await Promise.all([
      archive.commit(
        saved,
        {
          job: j.id,
          attempt: s.attempt,
          bytes: s.bytes,
          sha: saved ? s.mp4 : s.sha,
          phase: saved ? 'delivered' : 'paused',
        },
        pipe.readable,
      ),
      response.body.pipeTo(pipe.writable),
    ])
    return 200
  }
}

export default {
  async fetch(req: Request, env: Env) {
    if (!env.IP41_GATE || !same(req.headers.get('authorization') ?? '', 'Bearer ' + env.IP41_GATE))
      return absent()
    const path = new URL(req.url).pathname
    if (path === '/purge' && req.method === 'DELETE') {
      const list = await env.ARCHIVE.list()
      if (list.truncated || list.objects.some((o) => !/^(sources|jobs|animation\/v1)\//.test(o.key)))
        return absent()
      if (list.objects.length) await env.ARCHIVE.delete(list.objects.map((o) => o.key))
      return json({ deleted: list.objects.length, remaining: (await env.ARCHIVE.list()).objects.length })
    }
    const match = /^\/observe\/([a-f0-9-]{36})$/.exec(path)
    if (match) {
      const target = stub(env.STUDIO, match[1])
      const job = await (await target.fetch('https://observer.internal/')).json()
      const tasks = await env.COMMERCE_DB.prepare(
        'SELECT state,units,task_key FROM starter_tasks WHERE account_id=?',
      )
        .bind(match[1])
        .all()
      return json({ job, tasks: tasks.results })
    }
    if (!path.startsWith('/api/stickman/animation/')) return absent()
    // The outer gate is independent of the ordinary A7S account cookie.
    const site = new Request(req)
    site.headers.delete('Authorization')
    return stickmanHttp(site, {
      COMMERCE_DB: env.COMMERCE_DB,
      COMMERCE_MODE: 'test',
      DEMO_MODE: 'false',
      COMMERCE_ORIGIN: origin,
      COMMERCE_AUTH_SECRET: env.COMMERCE_AUTH_SECRET,
      STICKMAN_ANIMATION_SIGNING_KEY: env.SIGNING,
      STICKMAN_ANIMATION_SERVICE: {
        fetch(internal: Request) {
          return stub(env.STUDIO, internal.headers.get('x-owner')!).fetch(internal)
        },
      },
    })
  },
}
