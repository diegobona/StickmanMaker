import { draftFailure } from './draftLimits.ts'
import { animationCommerce, usesCommerce } from './animationCredits.ts'
import { resolveAccount, requireCurrentScope } from '../commerce/accounts.ts'
import type { BillingEnv } from '../commerce/billing.ts'
import {ImageFailure,saveImageReport} from './imageDiagnostics.ts'
import { bytes, hex, mac, now, same, CommerceError, sql, type Database } from '../commerce/db.ts'
import { bindEnvironment, localPreview } from '../commerce/worker.ts'
import { availableCredits } from '../commerce/tasks.ts'
import { fromRow, latestCast, saveCast } from './cast.ts'
import { parseScript, type Cue } from './script.ts'
import { writeDraft, writerAvailable } from './writing.ts'
import { create } from './create.ts'
import { prepareScenes, publishScenes, type ImageEnv } from './backdrops.ts'
import { chineseClauses, requestPlan, type DirectorEnv } from './director.ts'
import { fastAvailable, fastFilm, type VideoEnv } from './fast.ts'

type BlobData = {
  size: number
  body: ReadableStream<Uint8Array>
  arrayBuffer(): Promise<ArrayBuffer>
  text(): Promise<string>
}
import {localPortrait} from './portraitVision.ts'
import {library,listPersonal,portraitReader,hydratePortrait} from './library.ts'
import {guided,guideRoot,approvedFilm,recordFast} from './guided.ts'
import {createStudio} from './studio-create.ts'
import {renderStudio} from './studio-render.ts'
import type {StudioPlan} from './studio.ts'

export type Bucket = {
  put(key: string, data: ReadableStream<Uint8Array> | ArrayBuffer | string): Promise<unknown>
  get(key: string, options?: { range: { offset: number; length: number } }): Promise<BlobData | null>
  delete(keys: string[]): Promise<void>
  head(key: string): Promise<{ size: number } | null>
  list(opts: { prefix: string }): Promise<{ objects: { key: string }[] }>
}
type Stub = { fetch(request: Request): Promise<Response> }
type Ticket = { id: string; version: 1 }
type Queue = { send(ticket: Ticket): Promise<void> }
type Bindings = {
  STICKMAN_ANIMATION_LOCAL?: string
  STICKMAN_ANIMATION_SERVICE?: { fetch(request: Request): Promise<Response> }
  STICKMAN_ANIMATION_SIGNING_KEY?: string
  STICKMAN_VOICE?: string
  STICKMAN_BUCKET?: Bucket
  STICKMAN_QUEUE?: Queue
  STICKMAN_RENDERER?: { idFromName(name: string): unknown; get(id: unknown): Stub }
}
type Message = {
  body: unknown
  ack(): void
  retry(options?: { delaySeconds: number }): void
  attempts?: number
}
export type Env = BillingEnv & Bindings & DirectorEnv & ImageEnv & VideoEnv
const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { 'cache-control': 'private, no-store' } })
const missing = () => json({ error: 'not_found' }, 404)
const formats = new Map([
  ['film.mp4', 'video/mp4'],
  ['captions.srt', 'application/x-subrip'],
  ['cover.jpg', 'image/jpeg'],
  ['shots.jpg', 'image/jpeg'],
  ['timeline.json', 'application/json'],
  ['report.json', 'application/json'],
])
const root = (account: string, id: string) => 'accounts/' + account + '/stickman/' + id + '/'
const idPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const prefix = '/api/stickman/'
const active = `FROM sm_jobs j JOIN sm_revisions r ON r.id=j.revision_id AND r.account_id=j.account_id
  JOIN sm_projects p ON p.id=r.project_id AND p.account_id=j.account_id
  LEFT JOIN sm_writing w ON w.account_id=r.account_id AND w.id=r.writing_id
  WHERE p.deleted IS NULL AND j.account_id=?`

export async function stickmanHttp(request: Request, env: Env) {
  try {
    const url = new URL(request.url)
    const route = url.pathname.slice(prefix.length)
    const bucket = env.STICKMAN_BUCKET
    const animation = route.startsWith('animation/')
    const remote = env.STICKMAN_ANIMATION_SERVICE
    if (remote && route === 'animation/health' && request.method === 'GET') {
      const key = env.STICKMAN_ANIMATION_SIGNING_KEY
      const stamp = request.headers.get('x-stamp') ?? ''
      if (!key || !/^\d{13}$/.test(stamp) || Math.abs(Date.now()-Number(stamp))>60000 ||
        !same(hex(await mac(bytes(key),'readiness:'+stamp)),request.headers.get('x-probe')??'')) return missing()
      const signature = hex(await mac(bytes(key),['animation-v1',stamp,'operations','health','-',''].join('\n')))
      return remote.fetch(new Request('https://animation.internal/health', {
        headers:{'x-owner':'operations','x-stamp':stamp,'x-signature':signature,'idempotency-key':'-'},
      }))
    }
    const roles = route === 'library' || route.startsWith('library/')
    if ((!bucket || !env.STICKMAN_QUEUE) && !(remote && (animation || (bucket && roles)))) return missing()
    const { db } = await bindEnvironment(request, env)
    const scope = await resolveAccount(request, env)
    const signedDownload =
      request.method === 'GET' && /^jobs\/[^/]+\/[^/]+$/.test(route) && url.searchParams.has('sig')
    if (!signedDownload) requireCurrentScope(request, scope)
    if (scope.source !== 'session') return missing()
    const owner = scope.accountId
    if (route === 'balance' && request.method === 'GET') {
      const amount = await availableCredits(db, scope)
      return json({ seconds: amount?.units ?? 0, voice: env.STICKMAN_VOICE, localPlanner: !writerAvailable(env),
        studio: localPreview(request,env) && scope.role==='owner' && env.STICKMAN_VIDEO_ENABLED==='true' && !!env.STICKMAN_VIDEO_API_KEY?.trim(),
        fast: fastAvailable(env), images: env.STICKMAN_IMAGE_ENABLED === 'true', propImages: env.STICKMAN_PROP_ENABLED === 'true' })
    }
    if (request.method === 'POST' && request.headers.get('origin') !== url.origin) return missing()
    if (animation && (remote || localPreview(request, env)) && scope.role === 'owner') {
      // Only the customer projection is available through the account API.
      const path = route.slice('animation/'.length)
      const post = request.method === 'POST'
      const remoteMovie = remote && /^[0-9a-f-]{36}\/(original|checked|previous)$/.test(path)
      const head = Boolean(remoteMovie && request.method==='HEAD')
      if (post ? !['draft','film','resume'].includes(path) : (!head && request.method !== 'GET') ||
        (path !== 'jobs' && !/^[0-9a-f-]{36}\/(original|checked|previous|cover|story|draft)$/.test(path))) return missing()
      const key = remote ? env.STICKMAN_ANIMATION_SIGNING_KEY : env.STICKMAN_ANIMATION_LOCAL
      const id = post ? request.headers.get('idempotency-key') : '-'
      if (!key || !id || (post && !idPattern.test(id))) return missing()
      if (post && (!request.headers.get('content-type')?.startsWith('application/json') ||
          Number(request.headers.get('content-length')) > 24*1024*1024)) return missing()
      const body = post ? await request.text() : ''
      if (body.length > 24*1024*1024) return missing()
      const send = async (signedPath: string, readReceipt = false) => {
        const payload = readReceipt ? '' : body
        const stamp = String(Date.now())
        const signed = ['animation-v1',stamp,owner,signedPath,id,payload].join('\n')
        const signature = hex(await mac(bytes(key),signed))
        const init: RequestInit = {
          method:readReceipt?'GET':request.method, body:post&&!readReceipt?payload:undefined, redirect:'error',
          headers:{'x-owner':owner,'x-stamp':stamp,'x-signature':signature,'idempotency-key':id},
        }
        // The hosted path is a private service binding only. Never forward a
        // browser-supplied origin, session cookie or authorization header.
        if (remote) {
          const internal = new Request('https://animation.internal/'+signedPath,init)
          if (remoteMovie && !head) {
            if (url.searchParams.get('download') === '1') internal.headers.set('X-Download','1')
            for (const name of ['Range','If-Range']) {
              const value = request.headers.get(name)
              if (value) internal.headers.set(name,value)
            }
          }
          return remote.fetch(internal)
        }
        return fetch('http://127.0.0.1:19350/'+signedPath,init)
      }
      try {
        if (post && !body) return json({error:'invalid_input'},400)
        const useLedger = (post || path==='jobs' || path.endsWith('/draft')) && (remote || await usesCommerce(db,scope,env))
        const result = useLedger ? await animationCommerce(db,scope,path,id,body,send,
          request.headers.get('X-Trial-Draft') === '1') : await send('customer/'+path)
        if (result.status===402) return json({error:'insufficient_points'},402)
        if (path==='film' && result.status===409 && (await result.json() as {error?:string}).error==='draft_credit_changed')
          return json({error:'draft_credit_changed'},409)
        if (path==='draft' && result.status===422) {
          // The ledger may already have released this task before its next poll.
          // Fetch only its account-scoped receipt. Never re-submit the draft.
          const failure = async (r: Response) => {
            const data = await r.json().catch(() => null) as {failedDraft?:unknown} | null
            return data?.failedDraft
          }
          let detail = await failure(result)
          if (!detail && remote) {
            const receipt = await send('commerce/'+id+'/draft',true).catch(() => null)
            if (receipt?.status===422) detail = await failure(receipt)
          }
          return json({error:'draft_failed',failedDraft:draftFailure(detail)},422)
        }
        if (remoteMovie && (result.ok || result.status===416)) {
          const headers = new Headers({'Cache-Control':'private, no-store, no-transform',
            'X-Content-Type-Options':'nosniff','Content-Type':'video/mp4'})
          for (const name of ['Accept-Ranges','Content-Range','Content-Length','ETag','X-Video-Watermarked']) {
            const value = result.headers.get(name)
            if (value) headers.set(name,value)
          }
          return new Response(head || result.status===416 ? null : result.body,{status:result.status,headers})
        }
        if (remoteMovie && result.status===404) return missing()
        if (!result.ok) return json({error:'unavailable'},503)
        if (post) {
          if (path==='draft' && result.status===202) return json({pending:true},202)
          const {id,script,background,roles,uncertain,draftId,draftPoints,freeRegenerationsRemaining}=await result.json() as Record<string, unknown>
          return json(path==='draft'?{script,background,roles,uncertain,draftId,draftPoints,freeRegenerationsRemaining}:{id},result.status)
        }
        return new Response(result.body,{status:result.status,headers:{
          'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
          'Content-Type':path.endsWith('/cover')?'image/jpeg':path.endsWith('/story')||path.endsWith('/draft')||path==='jobs'?'application/json':'video/mp4',
        }})
      } catch (error) {
        if (error instanceof CommerceError && ['trial_regeneration_limit','trial_changed'].includes(error.code))
          return json({error:error.code},409)
        if (error instanceof CommerceError && error.status === 402) return json({error:'insufficient_points'},402)
        return json({error:'unavailable'},503)
      }
    }
    if (bucket && roles && remote && scope.role === 'owner') {
      return await library({db,scope,env,bucket},route.slice(8),request)
    }
    if (!bucket || !env.STICKMAN_QUEUE) return missing()
    if(roles&&localPreview(request,env)&&scope.role==='owner'){
      return await library({db,scope,env,bucket,vision:localPortrait},route.slice(8),request)
    }
    if(route.startsWith('guide/') && localPreview(request,env) && scope.role==='owner' && env.STICKMAN_VOICE==='af_heart'){
      return await guided({db,scope,env,bucket,vision:localPortrait,custom:route==="guide/plan"?await listPersonal(db,scope):[]},route.slice(6),request)
    }
    if(route==='studio' && request.method==='POST' && localPreview(request,env) && scope.role==='owner'){
      if(env.STICKMAN_VIDEO_ENABLED!=='true'||!env.STICKMAN_VIDEO_API_KEY?.trim())throw new CommerceError('video_disabled')
      const task=await createStudio(db,scope,request,bucket,root,await listPersonal(db,scope))
      if(task.state==='queued')await env.STICKMAN_QUEUE.send({id:task.id,version:1}).catch(()=>{})
      return json(task,task.created?202:200)
    }
    if (route === 'characters' && scope.role === 'owner' && localPreview(request, env)) {
      if (request.method === 'GET') return json(await latestCast(db, owner))
      if (request.method === 'POST') return json(await saveCast(db, scope, request))
    }
    if (
      (route === 'create' || route === 'write') &&
      request.method === 'POST' &&
      localPreview(request, env) &&
      env.STICKMAN_VOICE === 'af_heart'
    ) {
      if (scope.role !== 'owner') return missing()
      if (route === 'write') return json(await writeDraft(db, scope, request, env,fetch,await listPersonal(db,scope)))
      const task = await create(db, scope, request, fastAvailable(env),undefined,await listPersonal(db,scope),p=>hydratePortrait({db,scope,env,bucket,vision:localPortrait},p),
        (key,hash,input)=>recordFast({db,scope,env,bucket},key,hash,input))
      if (task.state === 'queued') await env.STICKMAN_QUEUE.send({ id: task.id, version: 1 }).catch(() => {})
      return json(task, task.created ? 202 : 200)
    }
    if (route.startsWith('cancel/') && request.method === 'POST' && scope.role === 'owner') {
      const result = await sql(
        db,
        `UPDATE sm_jobs SET state='cancelled',lease_until=NULL
        WHERE id=? AND account_id=? AND state IN ('queued','rendering') RETURNING id`,
        route.slice(7),
        owner,
      ).first()
      return result ? json(result) : missing()
    }
    // Offline fixture ingestion is only available on a loopback development build.
    if (route === 'replay' && request.method === 'POST' && localPreview(request, env)) {
      if (request.headers.get('origin') !== url.origin || scope.role !== 'owner') return missing()
      const length = Number(request.headers.get('content-length'))
      if (!length || length > 33 * 1024 * 1024) return json({ error: 'size' }, 413)
      const form = await request.formData()
      const speech = form.get('voice')
      const input = form.get('input')
      if (
        typeof input !== 'string' ||
        new TextEncoder().encode(input).length > 65536 ||
        !speech ||
        typeof speech === 'string' ||
        speech.size > 32 * 1024 * 1024
      )
        return json({ error: 'input' }, 400)
      const { text, words } = JSON.parse(input)
      if (
        typeof text !== 'string' ||
        text.length > 2000 ||
        !Array.isArray(words) ||
        !words.length ||
        words.length > 160
      )
        return json({ error: 'script' }, 400)
      const id = crypto.randomUUID(),
        project = crypto.randomUUID(),
        rev = crypto.randomUUID()
      const base = root(owner, id)
      try {
        const fixture = JSON.parse(input)
        delete fixture.cast
        await bucket.put(base + 'input.json', JSON.stringify(fixture))
        await bucket.put(base + 'voice.wav', speech.stream())
        await db.batch([
          sql(
            db,
            "INSERT OR IGNORE INTO sm_characters VALUES (?, 'default', 1, ?)",
            owner,
            JSON.stringify({ preset: 'red-cap' }),
          ),
          sql(
            db,
            'INSERT INTO sm_projects (id,account_id,title) VALUES (?,?,?)',
            project,
            owner,
            text.slice(0, 70),
          ),
          sql(db, "INSERT INTO sm_revisions (id,account_id,project_id,version,script,character_id,character_version) VALUES (?,?,?,1,?,'default',1)", rev, owner, project, text),
          sql(
            db,
            "INSERT INTO sm_jobs (id,account_id,revision_id,kind,version,state) VALUES (?,?,?,'stickman',1,'queued')",
            id,
            owner,
            rev,
          ),
        ])
      } catch (e) {
        await bucket.delete([base + 'input.json', base + 'voice.wav'])
        throw e
      }
      await env.STICKMAN_QUEUE.send({ id, version: 1 })
      return json({ id, project, state: 'queued' }, 202)
    }
    if (route.startsWith('delete/') && request.method === 'POST' && scope.role === 'owner') {
      const id = route.slice(7)
      const project = await sql(
        db,
        `UPDATE sm_projects SET deleted=unixepoch()
        WHERE account_id=? AND deleted IS NULL AND id=(
          SELECT r.project_id FROM sm_jobs j JOIN sm_revisions r ON r.id=j.revision_id
          WHERE j.account_id=? AND j.id=? AND j.state IN ('ready','failed','cancelled'))
        AND NOT EXISTS(SELECT 1 FROM sm_jobs j JOIN sm_revisions r ON r.id=j.revision_id
          WHERE r.project_id=sm_projects.id AND j.state IN ('queued','rendering')) RETURNING id`,
        owner,
        owner,
        id,
      ).first<{ id: string }>()
      if (!project) return missing()
      const members = await sql(
        db,
        `SELECT j.id FROM sm_jobs j JOIN sm_revisions r ON r.id=j.revision_id
        WHERE j.account_id=? AND r.project_id=?`,
        owner,
        project.id,
      ).all<{ id: string }>()
      for (const job of members.results) {
        const objects = await bucket.list({ prefix: root(owner, job.id) })
        if (objects.objects.length) await bucket.delete(objects.objects.map((x) => x.key))
      }
      return json({ deleted: true })
    }
    if (request.method !== 'GET') return missing()
    if (route === 'projects') {
      const rows = await sql(
        db,
        'SELECT j.id,p.id AS project,p.title,j.state,j.stage,j.submitted ' +
          active +
          ' ORDER BY j.submitted DESC LIMIT 50',
        owner,
      ).all()
      return json(rows.results)
    }
    const [kind, id, tail, ...extra] = route.split('/')
    const name = tail === 'asset' ? url.searchParams.get('name') : tail
    if (tail === 'asset' && !name) return missing()
    if (kind !== 'jobs' || !idPattern.test(id) || extra.length) return missing()
    const row = await sql(
      db,
      `SELECT j.id,p.id AS project,j.state,j.stage,j.error,j.version,r.script,
              coalesce(json_extract(r.speech_plan,'$.mode'),r.delivery) AS delivery,
              json_extract(r.speech_plan,'$.preference') AS preference,
              json_extract(r.speech_plan,'$.background') AS background,
              json_extract(r.speech_plan,'$.roleLinks') AS roleLinks,
              json_extract(r.speech_plan,'$.engine') AS engine,
              json_type(r.speech_plan,'$.approval') AS reviewed,
              json_extract(r.speech_plan,'$.duration') AS duration,
              json_extract(r.speech_plan,'$.ratio') AS ratio,
              json_extract(r.speech_plan,'$.mode') AS studioMode,
              json_extract(r.speech_plan,'$.narrator') AS narratorVoice,
              json_type(r.speech_plan,'$.casting') AS automaticCast,
              r.character_version AS characterVersion,r.original_script AS original,
              w.source,w.mode AS writingMode,w.draft AS initialDraft,w.id AS writingId
              ${active} AND j.id=?`,
      owner,
      id,
    ).first<{ state: string }>()
    if (!row) return missing()
    const sign = async (file: string, until: number) =>
      hex(
        await mac(
          bytes(env.COMMERCE_AUTH_SECRET!),
          JSON.stringify(['download', scope.credential, owner, scope.scopeVersion, id, file, until]),
        ),
      )
    if (!name) {
      const { results: shots } = await sql(
        db,
        'SELECT scene,begin_ms,end_ms FROM sm_shots WHERE account_id=? AND job_id=? ORDER BY position',
        owner,
        id,
      ).all()
      const links: Record<string, string> = {}
      if (row.state === 'ready') {
        const until = now() + 300
        const artifacts = await sql(
          db,
          'SELECT name FROM sm_artifacts WHERE account_id=? AND job_id=?',
          owner,
          id,
        ).all<{ name: string }>()
        for (const { name: file } of artifacts.results) {
          if (!formats.has(file)) continue
          links[file] =
            prefix +
            'jobs/' +
            id +
            '/asset?name=' +
            encodeURIComponent(file) +
            '&until=' +
            until +
            '&sig=' +
            (await sign(file, until))
        }
      }
      return json({ ...row, shots, links })
    }
    const type = formats.get(name)
    if (!type || row.state !== 'ready') return missing()
    if (signedDownload) {
      const until = Number(url.searchParams.get('until'))
      if (
        !Number.isSafeInteger(until) ||
        until <= now() ||
        until > now() + 300 ||
        !same(url.searchParams.get('sig') ?? '', await sign(name, until))
      )
        return missing()
    }
    const ref = await sql(
      db,
      'SELECT object_key FROM sm_artifacts WHERE account_id=? AND job_id=? AND name=?',
      owner,
      id,
      name,
    ).first<{ object_key: string }>()
    if (!ref?.object_key.startsWith(root(owner, id))) return missing()
    const common = {
      'Content-Type': type,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, no-store, no-transform',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    }
    const range = request.headers.get('range')
    if (range) {
      const info = await bucket.head(ref.object_key)
      if (!info) return missing()
      const total = info.size
      const match = /^bytes=(\d*)-(\d*)$/.exec(range)
      const invalid = () =>
        new Response(null, { status: 416, headers: { ...common, 'Content-Range': 'bytes */' + total } })
      if (!match || (!match[1] && !match[2])) return invalid()
      const start = match[1] ? Number(match[1]) : Math.max(0, total - Number(match[2]))
      const end = match[1] && match[2] ? Math.min(total - 1, Number(match[2])) : total - 1
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= total)
        return invalid()
      const length = end - start + 1
      const partial = await bucket.get(ref.object_key, { range: { offset: start, length } })
      if (!partial) return missing()
      return new Response(partial.body, {
        status: 206,
        headers: {
          ...common,
          'Content-Length': String(length),
          'Content-Range': 'bytes ' + start + '-' + end + '/' + total,
        },
      })
    }
    const file = await bucket.get(ref.object_key)
    if (!file) return missing()
    return new Response(file.body, { headers: { ...common, 'Content-Length': String(file.size) } })
  } catch (e) {
    if (e instanceof ImageFailure && e.evidence) {
      const {http,providerCode,request}=e.evidence
      return json({error:e.code,diagnostic:{http,providerCode,request}},e.status)
    }
    if (e instanceof CommerceError) return json({ error: e.code }, e.status)
    if (e instanceof SyntaxError) return json({ error: 'invalid_input' }, 400)
    console.error(
      'Stickman API',
      e instanceof Error ? e.name : 'failure',
      import.meta.env?.DEV && e instanceof Error ? e.message.slice(0, 120) : '',
    )
    return json({ error: 'unavailable' }, 503)
  }
}

function valid(v: unknown): v is Ticket {
  if (!v || typeof v !== 'object') return false
  const item = v as Record<string, unknown>
  return (
    Object.keys(item).length === 2 &&
    item.version === 1 &&
    typeof item.id === 'string' &&
    idPattern.test(item.id)
  )
}

async function render(env: Env, db: Database, ticket: Ticket, last: boolean) {
  const { STICKMAN_BUCKET: bucket, STICKMAN_RENDERER: pool } = env
  if (!bucket) throw Error('renderer_unavailable')
  const { id, version } = ticket
  const attempt = crypto.randomUUID().replaceAll('-', '')
  const job = await sql(
    db,
    `UPDATE sm_jobs SET state='rendering',attempt=?,stage='preparing',tries=tries+1, lease_until=unixepoch()+900
    WHERE id=? AND version=? AND kind='stickman' AND (state='queued' OR (state='rendering' AND lease_until<=unixepoch()))
    RETURNING account_id AS owner, charge_id AS charge, revision_id AS revision,audio_key AS audio,output_key AS output,tries`,
    attempt,
    id,
    version,
  ).first<{
    owner: string
    charge: string | null
    revision: string
    audio: string | null
    output: string | null
    tries: number
  }>()
  if (!job) return
  const owner = job.owner
  const base = root(owner, id)
  let studio=false
  let duration=30
  const call = async (name: string, method: string, body?: ArrayBuffer, offset = 0) => {
    if(!pool)throw Error('renderer_unavailable')
    const stub = pool.get(pool.idFromName('renderer-0'))
    const r = await stub.fetch(
      new Request('http://renderer/v1/' + attempt + '/' + name, {
        method,
        body,
        headers: { 'X-Offset': String(offset) },
      }),
    )
    if (!r.ok) throw Error('container_' + r.status)
    return r
  }
  const checkpoint = async (stage: string, audio?: string, output?: string) => {
    const step = await sql(
      db,
      `UPDATE sm_jobs SET stage=?,audio_key=COALESCE(?,audio_key),output_key=COALESCE(?,output_key),
        lease_until=MAX(lease_until,unixepoch()+?)
      WHERE id=? AND attempt=? AND state='rendering' AND lease_until>unixepoch() RETURNING id`,
      stage,
      audio ?? null,
      output ?? null,
      import.meta.env?.DEV && !studio && stage==='filming' ? 600 : 0,
      id,
      attempt,
    ).first()
    if (!step) throw Error('inactive')
  }
  async function upload(name: string, source: string) {
    let offset = 0
    while(offset < 33554432) {
      const part = await bucket!.get(source + name, { range: { offset, length: 4194304 } })
      if (!part) throw Error('source_missing')
      const buffer = await part.arrayBuffer()
      if (!buffer.byteLength || buffer.byteLength > 4194304 || part.size > 33554432) throw Error('bad_size')
      await call(name, 'PUT', buffer, offset)
      offset += buffer.byteLength
      if (offset >= part.size) return
    }
    throw Error('bad_size')
  }
  // Private receipts allow a completed clip to be located after a download failure.
  // Never persist signed result URLs, credentials or the input media here.
  const rememberClip = async (index:number, ticket:string) => {
    await bucket.put(base+attempt+'/ticket-'+index+'.json',JSON.stringify({index,ticket}))
  }
  const pending: string[] = []
  let sources: {plate:string;source:string}[] | undefined
  let fast=false
  async function storeFile(name: string) {
    const file = await call(name, 'GET')
    const size = Number(file.headers.get('content-length'))
    if (!file.body || !size || size > (fast && name==='film.mp4' ? 300 : 100) * 1024 * 1024) throw Error('output_size')
    const key = base + attempt + '/' + name
    if(name==='report.json' && sources){
      const report=await file.json() as {missingBackgrounds?:string[]}
      await bucket!.put(key,JSON.stringify({...report,sceneSources:sources.filter(e=>!e.plate.startsWith('prop-')).map(({plate,source})=>({
        plate,source,used:!report.missingBackgrounds?.includes(plate)
      }))}))
    }else await bucket!.put(key, file.body)
    pending.push(key)
  }
  try {
    if (!job.output) {
      if (job.charge && !job.audio) {
        const data = await sql(
          db,
          `SELECT r.script AS text, r.original_script AS original, r.delivery, r.speech_plan, c.version, c.spec FROM sm_revisions r JOIN sm_characters c
           ON c.account_id=r.account_id AND c.id=r.character_id AND c.version=r.character_version
           WHERE r.account_id=? AND r.id=?`,
          owner,
          job.revision,
        ).first<{ text: string; original: string | null; delivery: string; speech_plan:string|null; version: number; spec: string }>()
        if (!data) throw Error('source_missing')
        const speechPlan = data.speech_plan ? JSON.parse(data.speech_plan) : null
        if(speechPlan?.engine==='studio'){
          studio=fast=true
          if(job.tries!==1)throw Error('video_interrupted')
          const plan=speechPlan as StudioPlan
          const key=base+attempt+'/film.mp4'
          pending.push(key)
          const size=await renderStudio(plan,env,bucket,base,id,key,checkpoint,fetch,portraitReader(bucket,owner))
          await db.batch([
            sql(db,`UPDATE sm_jobs SET state=CASE WHEN attempt=? AND state='rendering' AND lease_until>unixepoch()
              THEN 'ready' ELSE NULL END,stage='ready',lease_until=NULL WHERE id=? AND account_id=?`,attempt,id,owner),
            sql(db,'INSERT INTO sm_artifacts VALUES (?,?,?,?,?)',owner,id,'film.mp4',key,size),
            sql(db,'INSERT INTO sm_shots VALUES (?,?,?,?,?,?)',owner,id,0,plan.prompt,0,plan.duration*1000)
          ])
          return
        }
        if(env.STICKMAN_VOICE!=='af_heart')throw Error('source_missing')
        await checkpoint('speech')
        fast=speechPlan?.engine==='fast'
        if(fast && job.tries!==1)throw Error('video_interrupted')
        if(fast)duration=speechPlan.duration??30
        if(fast && speechPlan.approval){
          const source=guideRoot(owner,speechPlan.approval.id)
          await upload('input.json',source)
          await upload('voice.wav',source)
          await fastFilm({env,id,call,checkpoint,rememberClip},duration,await approvedFilm(bucket,owner,speechPlan.approval))
        }else{
        const needsGloss = !fast && chineseClauses(data.text).length > 0
        if (needsGloss && (env.STICKMAN_LLM_ENABLED !== 'true' || job.tries !== 1)) throw Error('gloss_unavailable')
        // Legacy scripts predate role labels. New jobs pin the cuts and voice
        // assignments together so a parser update cannot shift a queued turn.
        const breaks: number[] = speechPlan?.breaks ?? (data.original ? parseScript(data.original, false).breaks : [])
        const divisions = needsGloss && speechPlan
          ? [...breaks, ...speechPlan.cues.flatMap((c: Cue) => [c.i, c.j])]
          : breaks
        const { background, roleLinks: _links, ...voicePlan } = speechPlan ?? {}
        const input = JSON.stringify({
          text: data.text,
          delivery: speechPlan?.mode ?? data.delivery,
          cast: fromRow(speechPlan?.casting ? {version:data.version,spec:JSON.stringify(speechPlan.casting.spec)} : data),
          ...(speechPlan ? { speechPlan:voicePlan } : {}),
          ...(breaks.length ? { sceneBreaks: breaks } : {}),
        })
        if(fast && speechPlan.recording){
          const source=guideRoot(owner,speechPlan.recording)
          await upload('input.json',source)
          await upload('voice.wav',source)
        }else{
        await call('input.json', 'PUT', new TextEncoder().encode(input).buffer)
        // Use the actual timed take (or a silent action clock) for the fit test.
        // Stop before any external plan or background request on failure/cancellation.
        await call('speech', 'POST')
        }
        await checkpoint('speech')
        // Only the initial lease can spend one text request. All later leases re-use
        // the audio checkpoint or fall back locally, including after an interrupted call.
        let storyboard: Awaited<ReturnType<typeof requestPlan>> | { error: string } | undefined
        if (fast) {
          await fastFilm({env,id,call,checkpoint,rememberClip,background,personal:portraitReader(bucket,owner),
            reportImage:(n,info,started,code)=>saveImageReport(bucket,base+attempt+'/image-'+(n+1)+'.json',info,started,code,n+1)
          },duration)
        } else if (env.STICKMAN_LLM_ENABLED === 'true') {
          storyboard = job.tries === 1
            ? await requestPlan(env, String(data.text), fetch, divisions).catch(() => ({ error: 'provider_unavailable' }))
            : { error: 'lease_retry' }
        }
        // Mandarin staging requires a complete indexed translation. A missing
        // clause cannot safely be borrowed from another speaker or time slot.
        if (needsGloss && !(storyboard && 'lines' in storyboard && storyboard.lines)) {
          if (storyboard && 'validation' in storyboard) {
            console.warn('Stickman translation', storyboard.validation.issues[0])
          }
          throw Error(storyboard && 'validation' in storyboard ? 'invalid_gloss' : 'gloss_unavailable')
        }
        if (storyboard) await call('storyboard.json', 'PUT', new TextEncoder().encode(JSON.stringify(storyboard)).buffer)
        if (!fast) {
          await storeFile('input.json')
          await storeFile('voice.wav')
          await checkpoint('backdrops', attempt)
          pending.length = 0
        }
        }
      } else {
        const source = job.audio ? base + job.audio + '/' : base
        for (const file of ['input.json', 'voice.wav']) await upload(file, source)
        await checkpoint('backdrops')
      }
      // A replay cannot spend. Only an authenticated, reserved creation can opt in.
      if(!fast) sources=await prepareScenes({db,bucket,owner,id,attempt,call,
        env:job.charge?env:{}}).catch(()=>undefined)
      await checkpoint('animation')
      const report = (await (await call('render', 'POST')).json()) as { frames: number; seconds: number; actionOnly?: boolean; motion?:{backgrounds?:string[]} }
      if (report.frames !== duration*30 || report.seconds !== duration) throw Error('qc')
      await checkpoint('saving')
      if(job.charge && sources && Array.isArray(report.motion?.backgrounds)){
        await publishScenes({db,bucket,owner,id,attempt,call,env},sources,report.motion.backgrounds)
          .catch(()=>console.warn('Optional scene library update failed'))
      }
      for (const name of formats.keys()) {
        if (name === 'captions.srt' && report.actionOnly) continue
        await storeFile(name)
      }
      await checkpoint('verifying', undefined, attempt)
      pending.length = 0
    }
    const output = base + (job.output ?? attempt) + '/'
    const plan = await bucket.get(output + 'timeline.json')
    if (!plan) throw Error('timeline')
    const { shots, actionOnly } = JSON.parse(await plan.text()) as { shots: { scene: string; at: number; end: number }[]; actionOnly?: boolean }
    const args = []
    for (const name of formats.keys()) {
      if (name === 'captions.srt' && actionOnly) continue
      const key = output + name
      const file = await bucket.head(key)
      if (!file?.size) throw Error('output_size')
      args.push(sql(db, 'INSERT INTO sm_artifacts VALUES (?,?,?,?,?)', owner, id, name, key, file.size))
    }
    for (const [n, shot] of shots.entries())
      args.push(
        sql(
          db,
          'INSERT INTO sm_shots VALUES (?,?,?,?,?,?)',
          owner,
          id,
          n,
          shot.scene,
          Math.round(shot.at * 1000),
          Math.round(shot.end * 1000),
        ),
      )
    // A stale attempt must abort the whole batch, including its artifact references.
    args.unshift(
      sql(
        db,
        `UPDATE sm_jobs SET state=CASE WHEN attempt=? AND state='rendering' AND lease_until>unixepoch()
      THEN 'ready' ELSE NULL END,stage='ready', lease_until=NULL WHERE id=? AND account_id=?`,
        attempt,
        id,
        owner,
      ),
    )
    await db.batch(args)
  } catch (e) {
    if (e instanceof Error && e.message === 'inactive') {
      if (pending.length) await bucket.delete(pending)
      return
    }
    if (fast || job.tries >= 4) last = true
    if (e instanceof Error && ['container_409', 'container_412', 'container_422', 'invalid_gloss', 'gloss_unavailable'].includes(e.message)) last = true
    const reason = e instanceof ImageFailure?e.code:
      e instanceof Error &&
      /^(container_\d+|source_missing|bad_size|qc|output_size|timeline|invalid_gloss|gloss_unavailable|video_[a-z]+)$/.test(e.message)
        ? e.message
        : 'render_failed'
    console.warn(
      'Stickman queue',
      reason,
      import.meta.env?.DEV && e instanceof Error ? e.message.slice(0, 160) : '',
    )
    await sql(
      db,
      "UPDATE sm_jobs SET state=?,error=?,lease_until=NULL WHERE id=? AND attempt=? AND state='rendering'",
      last ? 'failed' : 'queued',
      last ? reason : null,
      id,
      attempt,
    ).run()
    if (pending.length) await bucket.delete(pending)
    if (!last) throw e
  } finally {
    if (!studio && !job.output) await call('job', 'DELETE').catch(() => {})
  }
}

export async function sweepJobs(env: Env) {
  const db = env.COMMERCE_DB
  if (!db || !env.STICKMAN_QUEUE) return
  const jobs = await sql(
    db,
    `SELECT id FROM sm_jobs WHERE
    (state='queued' AND submitted<unixepoch()-60) OR
    (state='rendering' AND lease_until<=unixepoch()) ORDER BY submitted LIMIT 20`,
  ).all<{ id: string }>()
  for (const job of jobs.results) await env.STICKMAN_QUEUE.send({ id: job.id, version: 1 })
}

export async function processStickman(batch: { messages: Message[] }, env: Env) {
  for (const message of batch.messages) {
    if (!valid(message.body)) {
      message.ack()
      continue
    }
    try {
      if (!env.COMMERCE_DB) throw Error('missing db')
      await render(env, env.COMMERCE_DB, message.body, (message.attempts ?? 1) >= 4)
      message.ack()
    } catch {
      message.retry({ delaySeconds: 10 })
    }
  }
}
