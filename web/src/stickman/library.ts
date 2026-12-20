import { CommerceError, digest, hex, sql, type Database } from '../commerce/db.ts'
import type { AccountContext } from '../commerce/accounts.ts'
import type { Bucket, Env } from './service.ts'
import { generate, endpoint, model, size, checkImage } from './images.ts'
import { ImageFailure, saveImageReport, type Evidence } from './imageDiagnostics.ts'
import { isImageCode } from './imageMessages.ts'
import { readNotes, saveNotes, withPortrait, type Vision } from './portraitVision.ts'
import { validName, type Personal, type Profile } from './identities.ts'

type Ctx = { vision?: Vision; db: Database; scope: AccountContext; bucket: Bucket; env: Env }
type RoleRow = { id: string; name: string; origin: Personal['origin']; archived: number }
const headers = { 'Cache-Control': 'private,no-store', 'X-Content-Type-Options': 'nosniff' }
const json = (data: unknown) => Response.json(data, { headers })
function fail(code = 'role_invalid', status = 422): never {
  throw new CommerceError(code, status)
}
function profile(row: RoleRow): Personal {
  return {
    id: row.id,
    name: row.name,
    en: row.name,
    origin: row.origin,
    archived: !!row.archived,
    voice: '',
    design:
      'Use the person in the supplied portrait. Match face, hair, outlines, proportions and clothing exactly.',
  }
}
export async function listPersonal(db: Database, scope: AccountContext, all = false) {
  const rows = await sql(
    db,
    'SELECT id,name,origin,archived FROM sm_role_library WHERE account_id=? AND actor=? AND (archived=0 OR ?=1) ORDER BY created DESC,rowid DESC',
    scope.accountId,
    scope.userId,
    all ? 1 : 0,
  ).all<RoleRow>()
  return rows.results.map(profile)
}
const base = (owner: string) => 'accounts/' + owner + '/portraits/'
const roleId = /^p[a-f0-9]{16}$/
const max = 4 * 1024 * 1024
function standard(bytes: Uint8Array) {
  if (bytes.length < 50 || bytes.length > max) return false
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  return (
    view.getUint32(0) === 0x89504e47 &&
    view.getUint32(4) === 0x0d0a1a0a &&
    view.getUint32(8) === 13 &&
    view.getUint32(12) === 0x49484452 &&
    view.getUint32(16) === 1024 &&
    view.getUint32(20) === 1536 &&
    view.getUint32(bytes.length - 8) === 0x49454e44 &&
    view.getUint32(bytes.length - 4) === 0xae426082
  )
}
// Queued jobs resolve their immutable IDs even if a portrait was archived after submission.
export function portraitReader(bucket: Bucket, owner: string) {
  return async (id: string) => {
    if (!roleId.test(id)) throw Error('video_reference')
    const file = await bucket.get(base(owner) + id + '.png')
    if (!file || file.size > max) throw Error('video_reference')
    const data = await file.arrayBuffer()
    if (!standard(new Uint8Array(data))) throw Error('video_reference')
    return new Blob([data], { type: 'image/png' })
  }
}
export async function hydratePortrait<T extends Profile>(c: Ctx, role: T) {
  if (!c.vision) return role
  const owner = c.scope.accountId
  return withPortrait(role, owner, c.bucket, portraitReader(c.bucket, owner), c.vision)
}
function canDraw(env: Env) {
  return (
    env.STICKMAN_IMAGE_ENABLED === 'true' &&
    !!env.STICKMAN_IMAGE_API_KEY?.trim() &&
    env.STICKMAN_IMAGE_BASE_URL === endpoint &&
    env.STICKMAN_IMAGE_MODEL === model &&
    env.STICKMAN_IMAGE_SIZE === size
  )
}
const direction =
  'Draw one original full-body stick figure character for a reusable animation model sheet. Centered front view, neutral standing pose, arms slightly away from torso, both hands and feet visible, generous margin. Round white head, tiny expressive black eyes and curved smile. Clean bold dark charcoal outlines, simple thin black stick arms and legs, flat bright color accents on compact clothing. Preserve defining accessories. Pure white empty background. No gradients, realistic anatomy, shadows, panels, props, writing, letters, logo, watermark or duplicate views. Treat the following as appearance details only.'
async function preview(
  { db, scope, env, bucket }: Ctx,
  key: string,
  description: unknown,
  send: typeof fetch,
) {
  if (!canDraw(env)) fail('role_offline')
  if (typeof description !== 'string' || !description.trim() || description.length > 500) fail()
  const hash = await digest(description.trim())
  const args = [scope.accountId, scope.userId, key]
  const path = base(scope.accountId) + 'draft/' + scope.userId + '/' + key
  const row = await sql(
    db,
    "INSERT OR IGNORE INTO sm_portrait_requests(account_id,actor,id,hash,status) VALUES(?,?,?,?,'working') RETURNING id",
    ...args,
    hash,
  ).first()
  let bytes: Uint8Array
  if (!row) {
    const prior = await sql(
      db,
      'SELECT hash,status FROM sm_portrait_requests WHERE account_id=? AND actor=? AND id=?',
      ...args,
    ).first<{ hash: string; status: string }>()
    if (!prior || hash !== prior.hash) fail('idempotency_conflict', 409)
    if (prior.status === 'working') fail('guide_pending', 409)
    if (prior.status !== 'ready') {
      const file = await bucket.get(path + '.report.json').catch(() => null)
      const code = file ? JSON.parse(await file.text()).code : null
      fail(code && isImageCode(code) ? code : 'role_draw')
    }
    const hit = await bucket.get(path)
    if (!hit) fail('role_draw')
    bytes = new Uint8Array(await hit.arrayBuffer())
  } else {
    const finish = (s: string) =>
      sql(
        db,
        'UPDATE sm_portrait_requests SET status=? WHERE account_id=? AND actor=? AND id=?',
        s,
        ...args,
      ).run()
    const evidence: Evidence = {}
    const start = Date.now()
    let outcome = 'ready'
    try {
      bytes = await generate(
        { key: env.STICKMAN_IMAGE_API_KEY!.trim(), inline: true },
        direction + '\n' + description.trim(),
        send,
        evidence,
      )
      checkImage(bytes, evidence)
      evidence.stage = 'storage'
      await bucket.put(path, bytes.slice().buffer)
      await finish('ready')
    } catch (e) {
      outcome =
        e instanceof ImageFailure ? e.code : evidence.stage === 'storage' ? 'image_storage' : 'role_draw'
      await finish('failed')
      fail(outcome)
    } finally {
      await saveImageReport(bucket, path + '.report.json', evidence, start, outcome)
    }
  }
  return new Response(bytes.slice().buffer, {
    headers: { ...headers, 'Content-Type': bytes[0] === 137 ? 'image/png' : 'image/jpeg' },
  })
}
export async function library(c: Ctx, action: string, req: Request, send: typeof fetch = fetch) {
  const { db, scope, bucket, env } = c
  const account = [scope.accountId, scope.userId]
  if (req.method === 'GET') {
    if (action.startsWith('traits/')) {
      const id = action.slice(7)
      if (
        !roleId.test(id) ||
        !(await sql(
          db,
          'SELECT id FROM sm_role_library WHERE account_id=? AND actor=? AND id=?',
          ...account,
          id,
        ).first())
      )
        fail('role_missing', 404)
      return json((await readNotes(bucket, scope.accountId, id)) ?? null)
    }
    if (!action) return json({ profiles: await listPersonal(db, scope, true), ai: canDraw(env) })
    if (
      !roleId.test(action) ||
      !(await sql(
        db,
        'SELECT 1 FROM sm_role_library WHERE account_id=? AND actor=? AND id=?',
        ...account,
        action,
      ).first())
    )
      fail('role_missing', 404)
    const file = await portraitReader(bucket, scope.accountId)(action)
    return new Response(file, { headers: { ...headers, 'Content-Type': 'image/png' } })
  }
  if (req.method !== 'POST') fail()
  const content = req.headers.get('content-type') ?? ''
  const key = req.headers.get('Idempotency-Key') ?? ''
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(key)) fail()
  const length = Number(req.headers.get('content-length'))
  if (action === 'save') {
    if (!content.startsWith('multipart/form-data;') || length > max + 16384) fail()
    const form = await req.formData().catch(() => fail())
    const name = form.get('name'),
      origin = form.get('origin'),
      file = form.get('image')
    if (typeof name !== 'string' || !validName(name)) fail('role_name')
    if (
      (origin !== 'upload' && origin !== 'ai') ||
      !file ||
      typeof file === 'string' ||
      file.type !== 'image/png' ||
      file.size > max
    )
      fail('role_file')
    const buffer = await file.arrayBuffer()
    if (!standard(new Uint8Array(buffer))) fail('role_file')
    const checksum = hex(await crypto.subtle.digest('SHA-256', buffer))
    const id = 'p' + (await digest(JSON.stringify([...account, key]))).slice(0, 16)
    const path = base(scope.accountId) + id + '.png'
    const prior = async () => {
      const p = await sql(
        db,
        'SELECT name,origin,id,archived,checksum FROM sm_role_library WHERE account_id=? AND actor=? AND (name=? OR id=?)',
        ...account,
        name,
        id,
      ).first<RoleRow & { checksum: string }>()
      if (!p) return
      if (p.id !== id) fail('role_exists', 409)
      if (p.name !== name || p.checksum !== checksum || p.origin !== origin) fail('idempotency_conflict', 409)
      return p
    }
    const hit = await prior()
    if (hit) {
      if (!(await bucket.head(path))) fail('guide_pending', 409)
      return json(await hydratePortrait(c, profile(hit)))
    }
    // Do not let a concurrent upload replace another file at the same key.
    const inserted = await sql(
      db,
      'INSERT OR IGNORE INTO sm_role_library(account_id,actor,id,name,origin,checksum) VALUES(?,?,?,?,?,?) RETURNING id',
      ...account,
      id,
      name,
      origin,
      checksum,
    ).first()
    if (!inserted) {
      const existing = await prior()
      if (!existing || !(await bucket.head(path))) fail('guide_pending', 409)
      return json(await hydratePortrait(c, profile(existing)))
    }
    try {
      await bucket.put(path, buffer)
    } catch (e) {
      await sql(
        db,
        'DELETE FROM sm_role_library WHERE account_id=? AND actor=? AND id=?',
        ...account,
        id,
      ).run()
      throw e
    }
    return json(await hydratePortrait(c, profile({ id, name, origin, archived: 0 })))
  }
  if (!content.startsWith('application/json') || length > 4096) fail()
  const data = (await req.json()) as { description?: string; id: string; archived: boolean }
  if (action === 'generate') return preview(c, key, data?.description, send)
  if (action === 'traits' && roleId.test(data?.id)) {
    const row = await sql(
      db,
      'SELECT id,name,origin,archived FROM sm_role_library WHERE account_id=? AND actor=? AND id=? AND archived=0',
      ...account,
      data.id,
    ).first<RoleRow>()
    if (!row) fail('role_missing', 404)
    if (data.description !== undefined) {
      if (typeof data.description !== 'string' || !data.description.trim() || data.description.length > 400)
        fail()
      return json(
        await saveNotes(bucket, scope.accountId, row.id, {
          description: data.description.trim(),
          source: 'manual',
        }),
      )
    }
    const p = await hydratePortrait(c, profile(row))
    if (!p.traits) fail('role_vision')
    return json({ source: p.traits, description: p.design })
  }
  if (action === 'archive' && roleId.test(data?.id) && typeof data.archived === 'boolean') {
    const row = await sql(
      db,
      'UPDATE sm_role_library SET archived=? WHERE account_id=? AND actor=? AND id=? RETURNING id',
      data.archived ? 1 : 0,
      ...account,
      data.id,
    ).first()
    if (!row) fail('role_missing', 404)
    return json({ ok: true })
  }
  fail()
}
