import { scopeGuard, type AccountContext } from '../commerce/accounts.ts'
import { sql, digest, now, CommerceError, type Database } from '../commerce/db.ts'

import { parseScript } from './script.ts'
import { deliveryFor, estimateSpeech, hanCount } from './delivery.ts'

export function validateText(value: unknown, preference: unknown = 'auto') {
  if (typeof value !== 'string' || value.length > 1200) throw new CommerceError('script_length')
  const { text } = parseScript(value)
  const count = hanCount(text)
  const mode = deliveryFor(text, preference)
  if (mode === 'lines' && !/“[^“”]+”|"[^"]+"|‘[^‘’]+’/.test(text)) throw new CommerceError('no_lines')
  if (mode === 'spoken' && estimateSpeech(text) > 55) throw new CommerceError('speech_long')
  if (count) {
    if (mode === 'action' && (count < 30 || count > 148)) throw new CommerceError('action_length')
    if (mode === 'lines' && (count < 45 || count > 148)) throw new CommerceError('lines_length')
    if (mode === 'spoken' && (count < 95 || count > 148)) throw new CommerceError('script_zh_length')
    const clean = text.replaceAll(' ', '')
    if (/[^\u4e00-\u9fff。！？，、：；“”‘’《》,.!?:;…]/.test(clean) || clean.length > 200)
      throw new CommerceError('script_zh_symbols')
    return clean
  }
  const words = text.split(' ')
  if (mode === 'action' && (words.length < 18 || words.length > 85)) throw new CommerceError('action_length')
  if (mode === 'lines' && (words.length < 28 || words.length > 85)) throw new CommerceError('lines_length')
  if (mode === 'spoken' && (words.length < 60 || words.length > 85)) throw new CommerceError('script_length')
  if (
    words.some((word) => !/[a-zA-Z0-9]/.test(word) || word.length > 32) ||
    /[^a-zA-Z0-9.,?!:;"'() ’“”-]/.test(text)
  ) {
    throw new CommerceError('script_english')
  }
  return text
}

export async function create(db: Database, scope: AccountContext, request: Request) {
  const key = request.headers.get('Idempotency-Key') ?? ''
  if (
    !/^[0-9a-f-]{36}$/.test(key) ||
    !request.headers.get('content-type')?.startsWith('application/json') ||
    !(Number(request.headers.get('content-length')) <= 8192)
  )
    throw new CommerceError('invalid_request')
  const bytes = await request.text()
  if (bytes.length > 5000) throw new CommerceError('invalid_request')
  const payload = JSON.parse(bytes)
  const text = validateText(payload?.text, payload?.delivery)
  const delivery = deliveryFor(text, payload?.delivery)
  const original: string = payload.text
  const writing = payload.writingId ?? null
  if (writing !== null) {
    if (typeof writing !== 'string' || !/^[0-9a-f-]{36}$/.test(writing))
      throw new CommerceError('invalid_draft')
    const row = await sql(
      db,
      'SELECT language FROM sm_writing WHERE account_id=? AND actor=? AND id=? AND draft IS NOT NULL',
      scope.accountId,
      scope.userId,
      writing,
    ).first<{ language: string }>()
    if (!row || row.language !== (hanCount(text) ? 'zh' : 'en')) throw new CommerceError('invalid_draft')
  }
  const version = payload.characterVersion
  if (version !== undefined && (!Number.isSafeInteger(version) || version < 1))
    throw new CommerceError('invalid_character')
  const inputHash = await digest(
    writing || original !== text
      ? JSON.stringify(['script-v2', version ?? null, 30, original, delivery, writing])
      : delivery !== 'spoken'
        ? JSON.stringify(['local-kokoro-v2', version ?? null, 30, text, delivery])
        : version
          ? JSON.stringify(['local-kokoro-v1', version, 30, text])
          : 'local-kokoro-v1:default:30:' + text,
  )
  const actor = scope.userId,
    owner = scope.accountId,
    taskKey = 'stickman-' + key
  const existing = async () => {
    const prior = await sql(
      db,
      `SELECT j.id,t.actor,t.input_hash AS hash,j.state
      FROM starter_tasks t JOIN sm_jobs j ON j.charge_id=t.id AND j.account_id=t.account_id
      WHERE t.account_id=? AND t.task_key=?`,
      owner,
      taskKey,
    ).first<{ id: string; actor: string; hash: string; state: string }>()
    if (!prior) return
    if (prior.actor !== actor || prior.hash !== inputHash)
      throw new CommerceError('idempotency_conflict', 409)
    return { id: prior.id, state: prior.state, created: false }
  }
  const prior = await existing()
  if (prior) return prior
  if (
    version > 1 &&
    !(await sql(
      db,
      "SELECT 1 FROM sm_characters WHERE account_id=? AND id='default' AND version=?",
      owner,
      version,
    ).first())
  )
    throw new CommerceError('invalid_character')
  const id = crypto.randomUUID(),
    project = crypto.randomUUID(),
    rev = crypto.randomUUID()
  const guard = scopeGuard(scope)
  try {
    // Inserting a starter_tasks row runs Commerce's balance checks and hold allocation trigger atomically.
    await db.batch([
      sql(
        db,
        `INSERT INTO starter_tasks (id,account_id,actor,task_key,input_hash,units,created,task_kind)
        SELECT ?,?,?,?,?,30,?,'usage' WHERE ${guard.condition}`,
        id,
        owner,
        actor,
        taskKey,
        inputHash,
        now(),
        ...guard.values,
      ),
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
      sql(
        db,
        `INSERT INTO sm_revisions (id,account_id,project_id,version,script,character_id,character_version,delivery,original_script,writing_id)
        VALUES (?,?,?,1,?,'default',
        coalesce(?, (SELECT max(version) FROM sm_characters WHERE account_id=? AND id='default')),?,?,?)`,
        rev,
        owner,
        project,
        text,
        version ?? null,
        owner,
        delivery,
        original,
        writing,
      ),
      sql(
        db,
        "INSERT INTO sm_jobs (id,account_id,revision_id,kind,version,state,charge_id) VALUES (?,?,?,'stickman',1,'queued',?)",
        id,
        owner,
        rev,
        id,
      ),
    ])
  } catch (e) {
    const found = await existing()
    if (found) return found
    if (e instanceof Error && e.message.includes('starter_insufficient_credits'))
      throw new CommerceError('insufficient_credits', 402)
    throw e
  }
  return { id, state: 'queued', created: true }
}
