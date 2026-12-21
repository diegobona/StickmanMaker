import { validDuration, minSeconds } from './duration.ts'
import { previewLines, type PreviewLine } from './shotTiming.ts'
import { imageCast } from './imageCast.ts'
import { CommerceError, digest, sql, type Database } from '../commerce/db.ts'
import type { AccountContext } from '../commerce/accounts.ts'
import { availableCredits } from '../commerce/tasks.ts'
import { appearanceAliases } from './appearances.ts'
import { compileRoles } from './roleBindings.ts'
import { create, type PreparedInput } from './create.ts'
import { registry, profileFor, type Catalog, references } from './identities.ts'
import type { Vision } from './portraitVision.ts'
import { portraitReader, hydratePortrait, listPersonal } from './library.ts'
import { style, directFast, fastAvailable, type ApprovedFilm, type Take } from './fast.ts'
import { loadReferences, frameRequest, keyframe } from './keyframes.ts'
import { valid } from './images.ts'
import { ImageFailure, saveImageReport, type Evidence } from './imageDiagnostics.ts'
import { isImageCode } from './imageMessages.ts'
import type { Bucket, Env } from './service.ts'

export type GuideShot = {
  inherited?: string[]
  mixedLooks?: boolean
  i: number
  j: number
  at: number
  end: number
  frame: string
  motion: string
  cast: string[]
  line: string
  dialogue?: PreviewLine[]
}
export type GuideBoard = {
  custom?: Catalog
  id: string
  duration: number
  people: Record<string, string>
  aliases?: Record<string, string>
  labels?: Record<string, string>
  shots: GuideShot[]
  captions: { text: string; a: number; b: number }[]
}
export type PortraitPicks = Record<string, string>
export type GuideFrame = {
  id: string
  index: number
  cast: string[]
  frame: string
  uploaded: boolean
  faceHints?: string[]
  portraits?: PortraitPicks
}
type Stored = GuideBoard & {
  world: string
  info: ApprovedFilm['info']
  mood: string
  source: Record<string, unknown>
}
type Approval = { id: string; revision: string }
type Ctx = {
  send?: typeof fetch
  vision?: Vision
  custom?: Catalog
  db: Database
  scope: AccountContext
  env: Env
  bucket: Bucket
}
type Command = {
  id: string
  index: number
  frame: string
  cast: string[]
  portraits?: PortraitPicks
  upload?: string
  choices: { id: string; motion: string }[]
}
const json = (v: unknown) => Response.json(v, { headers: { 'Cache-Control': 'private,no-store' } })
function reject(code = 'guide_invalid'): never {
  throw new CommerceError(code, 422)
}
function uid(id: string) {
  if (typeof id !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)) reject()
  return id
}
export const guideRoot = (owner: string, id: string) => 'accounts/' + owner + '/guided/' + uid(id) + '/'
const root = (c: Ctx, id: string) => guideRoot(c.scope.accountId, id)
async function load<T>(bucket: Bucket, path: string): Promise<T> {
  const blob = await bucket.get(path)
  if (!blob) reject('guide_missing')
  return JSON.parse(await blob.text())
}
async function entry(c: Ctx, id: string) {
  return sql(
    c.db,
    'SELECT kind,hash,status FROM sm_guided WHERE account_id=? AND actor=? AND id=?',
    c.scope.accountId,
    c.scope.userId,
    uid(id),
  ).first<{ kind: string; hash: string; status: string }>()
}
async function checkEntry(c: Ctx, id: string, kind: string) {
  const row = await entry(c, id)
  if (row?.kind !== kind || row.status !== 'ready') reject('guide_missing')
}
async function once<T>(
  c: Ctx,
  id: string,
  kind: string,
  data: string,
  fn: () => Promise<T>,
  image?: { shot: number; evidence: Evidence },
): Promise<T> {
  const hash = await digest(data)
  const args = [c.scope.accountId, c.scope.userId, uid(id)]
  const lock = await sql(
    c.db,
    'INSERT OR IGNORE INTO sm_guided(account_id,actor,id,kind,hash) VALUES(?,?,?,?,?) RETURNING id',
    ...args,
    kind,
    hash,
  ).first()
  const path = root(c, id) + 'data.json'
  const logPath = root(c, id) + 'image-report.json'
  if (!lock) {
    const prior = await entry(c, id)
    if (!prior || prior.kind !== kind || prior.hash !== hash) reject('idempotency_conflict')
    if (image && isImageCode(prior.status)) {
      const saved = await load<Evidence>(c.bucket, logPath).catch(() => undefined)
      throw new ImageFailure(prior.status, saved)
    }
    if (prior.status !== 'ready') reject(prior.status === 'working' ? 'guide_pending' : prior.status)
    return load<T>(c.bucket, path)
  }
  const finish = (value: string) =>
    sql(c.db, 'UPDATE sm_guided SET status=? WHERE account_id=? AND actor=? AND id=?', value, ...args).run()
  const started = Date.now()
  let outcome = 'ready'
  try {
    const result = await fn()
    await c.bucket.put(path, JSON.stringify(result))
    await finish('ready')
    return result
  } catch (error) {
    outcome =
      error instanceof CommerceError
        ? error.code
        : kind === 'board' || kind === 'recording'
          ? 'video_plan'
          : image?.evidence.stage === 'reference'
            ? 'image_reference'
            : image?.evidence.stage === 'storage'
              ? 'image_storage'
              : 'video_image'
    await finish(outcome)
    if (image && isImageCode(outcome)) throw new ImageFailure(outcome, image.evidence)
    return reject(outcome)
  } finally {
    if (image) await saveImageReport(c.bucket, logPath, image.evidence, started, outcome, image.shot)
  }
}
function internal(key: string, source: unknown) {
  return new Request('https://localhost/create', {
    method: 'POST',
    body: JSON.stringify(source),
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
  })
}
async function withTake<T>(
  c: Ctx,
  id: string,
  input: PreparedInput,
  done: (
    take: Take,
    duration: number,
    call: (name: string, method: string, body?: unknown) => Promise<Response>,
  ) => Promise<T>,
) {
  const renderer = c.env.STICKMAN_RENDERER
  if (!renderer) reject('guide_offline')
  const stub = renderer.get(renderer.idFromName('renderer-0'))
  const base = 'http://renderer/v1/' + crypto.randomUUID().replaceAll('-', '') + '/'
  async function call(name: string, method: string, body?: unknown) {
    const res = await stub.fetch(
      new Request(base + name, {
        method,
        body: body === undefined ? undefined : new TextEncoder().encode(JSON.stringify(body)),
      }),
    )
    if (name === 'speech' && res.status === 409 && input.speechPlan.autoDuration) reject('duration_long')
    if (!res.ok) reject(name === 'speech' ? 'container_' + res.status : 'guide_offline')
    return res
  }
  try {
    const { background, ...voice } = input
    await call('input.json', 'PUT', voice)
    await call('speech', 'POST')
    const take = (await (await call('input.json', 'GET')).json()) as Take
    const duration =
      take.speechPlan?.duration ??
      (input.speechPlan.autoDuration ? undefined : (input.speechPlan.duration ?? 30))
    if (
      !validDuration(duration) ||
      (!input.speechPlan.autoDuration && duration !== (input.speechPlan.duration ?? 30))
    )
      reject()
    if (((await availableCredits(c.db, c.scope))?.units ?? 0) < duration) reject('insufficient_credits')
    const prefix = root(c, id)
    await c.bucket.put(prefix + 'input.json', JSON.stringify(take))
    await c.bucket.put(prefix + 'voice.wav', await (await call('voice.wav', 'GET')).arrayBuffer())
    return await done(take, duration, call)
  } finally {
    await call('job', 'DELETE').catch(() => {})
  }
}

// One-click generation holds credits only after the same recording has been timed and saved.
export function recordFast(c: Ctx, id: string, hash: string, input: PreparedInput) {
  return once(c, id, 'recording', hash, () => withTake(c, id, input, async (_take, seconds) => seconds))
}

async function prepare(c: Ctx, id: string, input: PreparedInput, people: Record<string, string>) {
  return withTake(c, id, input, async (take, duration, call) => {
    const prefix = root(c, id)
    const { world, info, mood, shots } = await directFast(
      { ...take, background: input.background },
      c.env,
      duration,
      people,
    )
    await call('preview.json', 'PUT', { duration, mood, shots })
    const captions = (await (await call('preview', 'POST')).json()) as GuideBoard['captions']
    await c.bucket.put(prefix + 'preview.mp3', await (await call('preview.mp3', 'GET')).arrayBuffer())
    const joiner = take.deliveryTrack.unit === 'glyph' ? '' : ' '
    return {
      duration,
      world,
      info,
      mood,
      captions,
      shots: shots.map((s) => ({
        ...s,
        dialogue: previewLines(take, s),
        line: take.words
          .slice(s.i, s.j)
          .map((w) => w.word)
          .join(joiner),
      })),
    }
  })
}
function groupedPeople(value: unknown, custom: Catalog, variants: number) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) reject()
  const entries = Object.entries(value)
  if (
    !entries.length ||
    entries.length > 12 + variants ||
    entries.some(([role, v]) =>
      role === 'lead' || role === 'guest'
        ? !registry.has(v)
        : (profileFor(role, custom)?.portraitId ?? role) !== v || !profileFor(role, custom),
    )
  )
    reject()
  return Object.fromEntries(entries) as Record<string, string>
}
async function plan(c: Ctx, key: string, body: string) {
  const data = JSON.parse(body)
  if (typeof data?.text !== 'string') reject()
  const { bound, catalog, links } = compileRoles(data.text, data.roleLinks, c.custom)
  const named = references(bound, catalog)
  const aliases = appearanceAliases(links)
  for (const id of Object.keys(aliases)) named.push(profileFor(id, catalog)!)
  const assets = new Set(named.map((p) => p.portraitId ?? p.id))
  const custom = (c.custom ?? []).filter((p) => assets.has(p.id))
  const people = groupedPeople(data.people, named, Object.keys(aliases).length)
  if (named.some((p) => people[p.id] !== (p.portraitId ?? p.id))) reject()
  const labels = Object.fromEntries(
    named.filter((p) => p.portraitId && !aliases[p.id]).map((p) => [p.id, p.name]),
  )
  const duration = data.duration ?? 30
  if (!validDuration(duration)) reject()
  const automatic = data.autoDuration === true
  return once<Stored>(c, key, 'board', body, async () => {
    if (((await availableCredits(c.db, c.scope))?.units ?? 0) < (automatic ? minSeconds : duration))
      reject('insufficient_credits')
    const source = {
      text: data.text,
      roleLinks: data.roleLinks,
      background: data.background,
      delivery: data.delivery,
      narratorVoice: data.narratorVoice,
      characterVersion: data.characterVersion,
      engine: 'fast',
      duration,
      ...(automatic ? { autoDuration: true } : {}),
      writingId: data.writingId,
      edits: data.edits,
      casting: data.casting ?? {},
    }
    if (!Number.isInteger(source.characterVersion)) reject()
    // Resolve each selected custom portrait once, then freeze its description with this board.
    for (const [index, role] of custom.entries()) custom[index] = await hydratePortrait(c, role)
    let output: Awaited<ReturnType<typeof prepare>> | undefined
    await create(
      c.db,
      c.scope,
      internal(key, source),
      true,
      async (input) => {
        output = await prepare(c, key, input, people)
        return { id: key, state: 'prepared', created: false }
      },
      custom,
    )
    if (!output) reject()
    return {
      id: key,
      source: { ...source, duration: output.duration },
      people,
      labels,
      ...(Object.keys(aliases).length ? { aliases } : {}),
      custom,
      ...output,
    }
  })
}
async function paint(c: Ctx, key: string, data: Command, board: Stored, body: string) {
  const { frame, cast, index, upload, portraits } = data
  if (
    !Number.isInteger(index) ||
    !board.shots[index] ||
    !Array.isArray(cast) ||
    cast.length > 9 ||
    new Set(cast.map((id) => board.aliases?.[id] ?? id)).size !== cast.length ||
    cast.some((r) => typeof r !== 'string' || !Object.hasOwn(board.people, r)) ||
    (portraits !== undefined &&
      (!portraits ||
        typeof portraits !== 'object' ||
        Array.isArray(portraits) ||
        Object.entries(portraits).some(
          ([k, v]) => !cast.includes(k) || typeof v !== 'string' || v.length > 64,
        ))) ||
    typeof frame !== 'string' ||
    !frame.trim() ||
    frame.length > 850
  )
    reject()
  const ids = cast.map((role) => portraits?.[role] ?? board.people[role])
  const missing = [...new Set(ids.filter((id) => !profileFor(id, board.custom)))]
  const extra = missing.length
    ? (await listPersonal(c.db, c.scope)).filter((p) => missing.includes(p.id))
    : []
  if (missing.length !== extra.length) reject('role_missing')
  const evidence: Evidence = { stage: 'reference' }
  return once<GuideFrame>(
    c,
    key,
    'frame-' + board.id,
    body,
    async () => {
      let bytes: Uint8Array
      let faceHints: string[] | undefined
      if (upload !== undefined) {
        if (typeof upload !== 'string' || upload.length > 5500000) reject()
        bytes = Uint8Array.from(atob(upload), (v) => v.charCodeAt(0))
        if (!valid(bytes, true)) reject('guide_upload')
      } else {
        for (const [n, p] of extra.entries()) extra[n] = await hydratePortrait(c, p)
        const assets = await loadReferences([ids], c.env.ASSETS, portraitReader(c.bucket, c.scope.accountId))
        const catalog = [...(board.custom ?? []), ...extra]
        const { designs, neutral } = imageCast(
          cast,
          ids,
          board.people,
          board.aliases,
          catalog,
          undefined,
          board.labels,
        )
        faceHints = ids.map((id) => profileFor(id, catalog)?.design.slice(0, 110) ?? '')
        const prompt = { style, world: neutral(board.world), frame: neutral(frame) }
        bytes = await keyframe(
          c.env.STICKMAN_IMAGE_API_KEY!,
          frameRequest(cast, assets, designs, prompt, ids),
          c.send ?? fetch,
          evidence,
        )
      }
      if (bytes.length > 5 * 1024 * 1024) reject('image_size')
      evidence.stage = 'storage'
      await c.bucket.put(root(c, key) + 'frame', bytes.slice().buffer as ArrayBuffer)
      return {
        id: key,
        index,
        frame,
        cast,
        uploaded: !!upload,
        faceHints,
        ...(portraits ? { portraits } : {}),
      }
    },
    upload === undefined ? { shot: index + 1, evidence } : undefined,
  )
}
async function approve(c: Ctx, key: string, data: Command, board: Stored) {
  if (!Array.isArray(data.choices) || data.choices.length !== board.shots.length) reject()
  const revision = await once(c, key, 'approval-' + board.id, JSON.stringify(data.choices), async () => {
    const shots = []
    for (const [index, item] of data.choices.entries()) {
      if (!item || typeof item.motion !== 'string' || !item.motion.trim() || item.motion.length > 800)
        reject()
      await checkEntry(c, item.id, 'frame-' + board.id)
      const frame = await load<GuideFrame>(c.bucket, root(c, item.id) + 'data.json')
      if (index !== frame.index || !(await c.bucket.head(root(c, item.id) + 'frame'))) reject('guide_missing')
      const { dialogue: _preview, ...shot } = board.shots[index]
      shots.push({
        ...shot,
        frame: frame.frame,
        cast: frame.cast,
        referenceImages: frame.uploaded
          ? []
          : frame.cast.map((role) => frame.portraits?.[role] ?? board.people[role]),
        motion: item.motion,
        ...(frame.faceHints ? { faceHints: frame.faceHints } : {}),
        asset: item.id,
      })
    }
    return { shots, world: board.world, mood: board.mood, info: board.info }
  })
  if (!revision.shots.length) reject()
  const task = await create(
    c.db,
    c.scope,
    internal(key, board.source),
    true,
    { id: board.id, revision: key },
    board.custom,
  )
  if (task.state === 'queued') await c.env.STICKMAN_QUEUE!.send({ id: task.id, version: 1 }).catch(() => {})
  return json(task)
}
export async function approvedFilm(bucket: Bucket, owner: string, approval: Approval): Promise<ApprovedFilm> {
  const doc = await load<Omit<ApprovedFilm, 'image'> & { shots: (GuideShot & { asset: string })[] }>(
    bucket,
    guideRoot(owner, approval.revision) + 'data.json',
  )
  return {
    ...doc,
    image: async (n) => {
      const file = await bucket.get(guideRoot(owner, doc.shots[n].asset) + 'frame')
      if (!file) throw Error('video_image')
      return new Uint8Array(await file.arrayBuffer())
    },
  }
}
export async function guided(c: Ctx, action: string, req: Request) {
  if (req.method === 'GET') {
    const [kind, id, more] = action.split('/')
    if (more || !['audio', 'picture', 'board'].includes(kind)) reject()
    const row = await entry(c, id)
    if (
      row?.status !== 'ready' ||
      (kind === 'picture' ? !row.kind.startsWith('frame-') : row.kind !== 'board')
    )
      reject('guide_missing')
    if (kind === 'board') return json(await load(c.bucket, root(c, id) + 'data.json'))
    const audio = kind === 'audio'
    const file = await c.bucket.get(root(c, id) + (audio ? 'preview.mp3' : 'frame'))
    if (!file) reject('guide_missing')
    const bytes = await file.arrayBuffer()
    return new Response(bytes, {
      headers: {
        'Cache-Control': 'private,no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Type': audio ? 'audio/mpeg' : new Uint8Array(bytes)[0] === 137 ? 'image/png' : 'image/jpeg',
      },
    })
  }
  if (req.method !== 'POST' || !fastAvailable(c.env)) reject('video_disabled')
  const key = uid(req.headers.get('Idempotency-Key') ?? '')
  const max = action === 'frame' ? 5600000 : 32000
  if (
    !req.headers.get('content-type')?.startsWith('application/json') ||
    Number(req.headers.get('content-length')) > max
  )
    reject()
  const body = await req.text()
  if (body.length > max) reject()
  if (action === 'plan') return json(await plan(c, key, body))
  const data = JSON.parse(body)
  await checkEntry(c, data?.id, 'board')
  const board = await load<Stored>(c.bucket, root(c, data.id) + 'data.json')
  if (action === 'frame') return json(await paint(c, key, data, board, body))
  if (action === 'confirm') return approve(c, key, data, board)
  reject()
}
