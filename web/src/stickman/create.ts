import { scopeGuard, type AccountContext } from '../commerce/accounts.ts'
import { sql, digest, now, CommerceError, type Database } from '../commerce/db.ts'

import { parseScript } from './script.ts'
import { castScript, readLocks, readHints, readEdits, type Hints, type Selection } from './casting.ts'
import { fromRow, initial, latestCast } from './cast.ts'
import catalog from '../../renderer/story/cast.json' with { type: 'json' }
import { deliveryFor, estimateSpeech, hanCount, preferenceFor, isLine, quotePattern } from './delivery.ts'

export function validateText(value: unknown, preference: unknown = 'auto') {
  if (typeof value !== 'string' || value.length > 1200) throw new CommerceError('script_length')
  const { text, cues, units } = parseScript(value)
  const count = hanCount(text)
  const mode = deliveryFor(value, preference)
  const labelled = cues.some(isLine)
  const pauses = cues.some((c) => c.role === 'silent')
  const labelledUnits = cues.reduce((n, c) => n + c.j - c.i, 0)
  if (mode !== 'action' && units > 0 && labelledUnits === units && cues.every((c) => c.role === 'silent'))
    throw new CommerceError('no_voice')
  if (
    (mode === 'lines' || preference === 'mixed') &&
    !labelled &&
    (labelledUnits === units || !quotePattern.test(text))
  )
    throw new CommerceError('no_lines')
  if (
    preference === 'mixed' &&
    ((labelledUnits === units && !cues.some((c) => c.role === 'narrator')) ||
      (!cues.length && !/[a-z0-9\u4e00-\u9fff]/i.test(text.replace(new RegExp(quotePattern, 'g'), ''))))
  )
    throw new CommerceError('no_narration')
  const short = mode === 'lines' || pauses
  if (mode !== 'action' && !short && estimateSpeech(text) > 55) throw new CommerceError('speech_long')
  if (count) {
    if (count > 148 || count < (mode === 'action' ? 30 : short ? 45 : 95))
      throw new CommerceError(
        mode === 'action' ? 'action_length' : short ? 'turn_length' : 'script_zh_length',
      )
    const clean = text.replaceAll(' ', '')
    if (/[^\u4e00-\u9fff。！？，、：；“”‘’《》,.!?:;…]/.test(clean) || clean.length > 200)
      throw new CommerceError('script_zh_symbols')
    return clean
  }
  const words = text.split(' ')
  if (words.length > 85 || words.length < (mode === 'action' ? 18 : short ? 28 : 60))
    throw new CommerceError(mode === 'action' ? 'action_length' : short ? 'turn_length' : 'script_length')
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
  const preference = preferenceFor(payload.delivery)
  const delivery = deliveryFor(payload.text, preference)
  const narrator = payload.narratorVoice ?? 'auto'
  if (typeof narrator !== 'string' || (narrator !== 'auto' && !Object.hasOwn(catalog.voices, narrator)))
    throw new CommerceError('invalid_character')
  const { cues, breaks } = parseScript(payload.text)
  let hints: Hints | undefined
  const original: string = payload.text
  const writing = payload.writingId ?? null
  if (writing !== null) {
    if (typeof writing !== 'string' || !/^[0-9a-f-]{36}$/.test(writing))
      throw new CommerceError('invalid_draft')
    const row = await sql(
      db,
      'SELECT language,draft,info FROM sm_writing WHERE account_id=? AND actor=? AND id=? AND draft IS NOT NULL',
      scope.accountId,
      scope.userId,
      writing,
    ).first<{ language: string; draft: string; info: string | null }>()
    if (!row || row.language !== (hanCount(text) ? 'zh' : 'en')) throw new CommerceError('invalid_draft')
    if (original === row.draft) hints = readHints(JSON.parse(row.info ?? 'null')?.cast)
  }
  let version = payload.characterVersion
  if (version !== undefined && (!Number.isSafeInteger(version) || version < 1))
    throw new CommerceError('invalid_character')
  // An absent lock set keeps the old manual API contract. The web composer
  // sends {} for auto. Hash user choices, never a subsequently resolved default.
  const locks = payload.casting === undefined ? undefined : readLocks(payload.casting)
  const edits = payload.edits === undefined ? undefined : readEdits(payload.edits)
  if (edits && !locks) throw new CommerceError('invalid_character')
  const retry = payload.reuseCast
  if (retry !== undefined && (locks || typeof retry !== 'string' || !/^[0-9a-f-]{36}$/.test(retry)))
    throw new CommerceError('invalid_character')
  const plan = { version: 1, preference, mode: delivery, narrator, cues, breaks }
  let speechPlan = preference === 'spoken' && !cues.length ? null : JSON.stringify(plan)
  const inputHash = await digest(
    edits
      ? JSON.stringify(['cast-edit-v1', version ?? null, original, writing, plan, locks, edits])
      : locks || retry
        ? JSON.stringify(['cast-v1', version ?? null, original, writing, plan, locks, retry])
        : speechPlan
          ? JSON.stringify(['script-v3', version ?? null, 30, original, writing, speechPlan])
          : writing || original !== text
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
  const row =
    version > 1
      ? await sql(
          db,
          "SELECT version,spec FROM sm_characters WHERE account_id=? AND id='default' AND version=?",
          owner,
          version,
        ).first<{ version: number; spec: string }>()
      : null
  if (version > 1 && !row) throw new CommerceError('invalid_character')
  if (locks) {
    const base = row ? fromRow(row) : version === 1 ? initial : await latestCast(db, owner)
    version = base.version
    const casting = castScript(original, base.spec, locks, hints, narrator, edits)
    speechPlan = JSON.stringify({ ...plan, casting })
  } else if (retry) {
    const prior = await sql(
      db,
      `SELECT r.original_script,r.writing_id,r.character_version,r.speech_plan
        FROM sm_jobs j JOIN sm_revisions r ON r.id=j.revision_id AND r.account_id=j.account_id
        JOIN sm_projects p ON p.id=r.project_id AND p.account_id=r.account_id
        WHERE j.account_id=? AND j.id=? AND j.state='failed' AND p.deleted IS NULL`,
      owner,
      retry,
    ).first<{
      original_script: string
      writing_id: string | null
      character_version: number
      speech_plan: string
    }>()
    if (
      !prior ||
      prior.original_script !== original ||
      prior.writing_id !== writing ||
      prior.character_version !== version
    )
      throw new CommerceError('invalid_character')
    const frozen = JSON.parse(prior.speech_plan ?? 'null') as (typeof plan & { casting: Selection }) | null
    if (!frozen?.casting || frozen.narrator !== narrator || frozen.preference !== preference)
      throw new CommerceError('invalid_character')
    speechPlan = prior.speech_plan
  }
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
        `INSERT INTO sm_revisions (id,account_id,project_id,version,script,character_id,character_version,delivery,original_script,writing_id,speech_plan)
        VALUES (?,?,?,1,?,'default',
        coalesce(?, (SELECT max(version) FROM sm_characters WHERE account_id=? AND id='default')),?,?,?,?)`,
        rev,
        owner,
        project,
        text,
        version ?? null,
        owner,
        delivery === 'mixed' || delivery === 'narration' ? 'spoken' : delivery,
        original,
        writing,
        speechPlan,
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
