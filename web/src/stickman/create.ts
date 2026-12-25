import { withinLimit } from './draftLimits.ts'
import { validDuration, maxSeconds } from './duration.ts'
import { scopeGuard, type AccountContext } from '../commerce/accounts.ts'
import { sql, digest, now, CommerceError, type Database } from '../commerce/db.ts'

import type { Profile } from './identities.ts'
import {applyAppearances} from './appearances.ts'
import { compileRoles } from './roleBindings.ts'
import { fastScriptLimit, parseScript, readBackground } from './script.ts'
import { castScript, readLocks, readHints, readEdits, type Hints, type Selection } from './casting.ts'
import { fromRow, initial, latestCast } from './cast.ts'
import catalog from '../../renderer/story/cast.json' with { type: 'json' }
import { deliveryFor, estimateSpeech, hanCount, preferenceFor, isLine, quotePattern } from './delivery.ts'

export function validateText(value: unknown, preference: unknown = 'auto', seconds=30,custom:import('./identities.ts').Catalog=[], fast=false, automatic=false) {
  const scale=(automatic ? maxSeconds : seconds)/30
  const lower=automatic ? 0 : scale
  if (typeof value !== 'string' || (fast ? !withinLimit(value,fastScriptLimit) : value.length > 1200)) throw new CommerceError(fast?'script_oversize':'script_length')
  const { text, cues, units, speechText, actionUnits } = parseScript(value,true,undefined,custom,fast)
  const count = hanCount(text)
  const mode = deliveryFor(value, preference,custom,fast)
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
  const separate = fast && (pauses || mode === 'action')
  if (separate) {
    const actions = mode === 'action' ? units : actionUnits
    const speech = units - actions
    if (actions > (count ? 180 : 100)*scale) throw new CommerceError('action_long')
    if (speech > (count ? 148 : 85)*scale) throw new CommerceError('speech_long')
    if (actions < (count ? 30 : 18)*lower && speech < (count ? 45 : 28)*lower)
      throw new CommerceError('script_sparse')
  }
  if (mode !== 'action' && (!short || separate) && estimateSpeech(speechText) > 55*scale) throw new CommerceError('speech_long')
  if (count) {
    if (!separate && (count > 148*scale || count < lower* (mode === 'action' ? 30 : short ? 45 : 95)))
      throw new CommerceError(
        mode === 'action' ? 'action_length' : short ? 'turn_length' : 'script_zh_length',
      )
    const clean = text.replaceAll(' ', '')
    if (/[^\u4e00-\u9fff。！？，、：；“”‘’《》,.!?:;…]/.test(clean) || clean.length > (separate ? 480 : 200)*scale)
      throw new CommerceError('script_zh_symbols')
    return clean
  }
  const words = text.split(' ')
  if (!separate && (words.length > 85*scale || words.length < lower* (mode === 'action' ? 18 : short ? 28 : 60)))
    throw new CommerceError(mode === 'action' ? 'action_length' : short ? 'turn_length' : 'script_length')
  if (
    words.some((word) => !/[a-zA-Z0-9]/.test(word) || word.length > 32) ||
    /[^a-zA-Z0-9.,?!:;"'() ’“”-]/.test(text)
  ) {
    throw new CommerceError('script_english')
  }
  return text
}

type InternalApproval = { id:string; revision:string }
export type PreparedInput = {background?:string; text:string; delivery:string; cast:{version:number;spec:Selection['spec']};speechPlan:Record<string,unknown>;sceneBreaks:number[]}
export async function create(db: Database, scope: AccountContext, request: Request, allowFast = false,
  review?: InternalApproval | ((input:PreparedInput)=>Promise<{id:string;state:string;created:boolean}>),custom:import('./identities.ts').Catalog=[],hydrate?:(p:Profile)=>Promise<Profile>,
  record?:(key:string,hash:string,input:PreparedInput)=>Promise<number>) {
  const key = request.headers.get('Idempotency-Key') ?? ''
  if (
    !/^[0-9a-f-]{36}$/.test(key) ||
    !request.headers.get('content-type')?.startsWith('application/json') ||
    !(Number(request.headers.get('content-length')) <= (allowFast ? 96 * 1024 : 16384))
  )
    throw new CommerceError('invalid_request')
  const bytes = await request.text()
  if (bytes.length > (allowFast ? 96 * 1024 : 12000)) throw new CommerceError('invalid_request')
  const payload = JSON.parse(bytes)
  const fast = payload?.engine === 'fast'
  if (payload?.engine !== undefined && !fast && payload.engine !== 'canvas')
    throw new CommerceError('invalid_request')
  if (fast && !allowFast) throw new CommerceError('video_disabled')
  let duration=payload?.duration??30
  const automatic = payload?.autoDuration === true
  if((fast ? !validDuration(duration) : duration!==30) || (automatic && (!fast || !review && !record || payload.reuseCast)))throw new CommerceError('invalid_request')
  const background = fast ? readBackground(payload.background) : undefined
  const roleLinks = fast ? payload.roleLinks : undefined
  if(!withinLimit(payload?.text,fastScriptLimit))throw new CommerceError('script_length')
  const compiled = compileRoles(payload.text,roleLinks,custom)
  const {bound} = compiled
  const library = custom
  custom = compiled.catalog
  const text = validateText(bound, payload?.delivery, duration,custom,fast,automatic)
  const preference = preferenceFor(payload.delivery)
  const delivery = deliveryFor(bound, preference,custom,fast)
  const narrator = payload.narratorVoice ?? 'auto'
  if (typeof narrator !== 'string' || (narrator !== 'auto' && !Object.hasOwn(catalog.voices, narrator)))
    throw new CommerceError('invalid_character')
  const { cues, breaks, identities } = parseScript(bound,true,undefined,custom,fast)
  if(!fast&&identities?.roster.some(p=>custom.some(q=>q.id===p.id)))throw new CommerceError('role_engine')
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
  const locks = payload.casting === undefined ? (automatic ? {} : undefined) : readLocks(payload.casting)
  const edits = payload.edits === undefined ? undefined : readEdits(payload.edits)
  if (edits && !locks) throw new CommerceError('invalid_character')
  const retry = payload.reuseCast
  if (retry !== undefined && (locks || typeof retry !== 'string' || !/^[0-9a-f-]{36}$/.test(retry)))
    throw new CommerceError('invalid_character')
  const voicePlan = {
    version: 1,
    preference,
    mode: delivery,
    narrator,
    cues,
    breaks,
    ...(fast ? { engine: 'fast' } : {}),
    ...(duration!==30 ? {duration}:{}),
    ...(automatic && (!review || typeof review==='function') ? {autoDuration:true}:{}),
    ...(review && typeof review!=='function'?{approval:review}:{}),
  }
  // Store the approved visual context with this revision, separate from renderer input.
  const plan = { ...voicePlan, ...(background ? { background } : {}), ...(roleLinks ? {roleLinks} : {}) }
  let speechPlan = !fast && preference === 'spoken' && !cues.length ? null : JSON.stringify(plan)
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
  const prior = typeof review==='function'?undefined:await existing()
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
  if (locks || (identities && !retry)) {
    const base = row ? fromRow(row) : version === 1 ? initial : await latestCast(db, owner)
    version = base.version
    if (fast && hydrate && identities && !retry) {
      const used = new Set(identities.roster.map(p=>p.portraitId??p.id))
      for(const link of roleLinks??[]) if(link[3])used.add(link[3])
      const resolved: Profile[]=[]
      for(const role of library)resolved.push(used.has(role.id)?await hydrate(role):role)
      custom=compileRoles(original,roleLinks,resolved).catalog
    }
    const casting = castScript(bound, base.spec, locks ?? {}, hints, narrator, edits,custom,fast)
    applyAppearances(casting.identities,original,bound,compiled.links,custom)
    const input={text,delivery,background,cast:{version:base.version,spec:casting.spec},
      speechPlan:{...voicePlan,casting},sceneBreaks:breaks}
    if(typeof review==='function')return review(input)
    if(automatic && !review && record){
      duration=await record(key,inputHash,input)
      if(!validDuration(duration))throw new CommerceError('invalid_request')
      speechPlan=JSON.stringify({...plan,casting,autoDuration:undefined,duration,recording:key})
    }else speechPlan = JSON.stringify({ ...plan, casting })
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
    if (
      !frozen?.casting ||
      frozen.narrator !== narrator ||
      frozen.preference !== preference ||
      frozen.background !== plan.background ||
      JSON.stringify(frozen.roleLinks) !== JSON.stringify(plan.roleLinks) ||
      frozen.engine !== plan.engine
    )
      throw new CommerceError('invalid_character')
    speechPlan = prior.speech_plan
  }
  if(typeof review==='function')throw new CommerceError('invalid_request')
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
        SELECT ?,?,?,?,?,?,?,'usage' WHERE ${guard.condition}`,
        id,
        owner,
        actor,
        taskKey,
        inputHash,
        duration,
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
