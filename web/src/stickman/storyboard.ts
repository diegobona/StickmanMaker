import catalog from '../../renderer/story/catalog.json' with { type: 'json' }
import contract from '../../renderer/story/storyboard.json' with { type: 'json' }

export { contract }
export const version = contract.version
type Item = Record<string, unknown>
type Issue = { index: number | null; field: string; reason: string }
type Beat = {start: number; cue: number; object: string; ref: number} & Item

const recipients: Record<string,string[]> = contract.recipients
export const choices: Record<string, string[]> = {
  camera: contract.camera,
  actor: Object.keys(recipients),
  recipient: [...new Set(Object.values(recipients).flat())],
  mode: contract.mode,
}
for (const [key, name] of Object.entries(contract.catalogEnums)) {
  const values = catalog[name as keyof typeof catalog]
  choices[key] = Array.isArray(values) ? values : Object.keys(values)
}
const roleKeys = ['actor','recipient','mode']
const keys = Object.keys(contract.example)
const legacyKeys = keys.filter(k => !roleKeys.includes(k))
const noun = new RegExp('^' + contract.objectPattern + '$')
const plain = new RegExp('^' + contract.glossPattern + '$')
const record = (x: unknown): x is Item => x !== null && typeof x === 'object' && !Array.isArray(x)

// Only share field identifiers, zero-based positions and fixed reason codes.
// Never reflect untrusted keys, model replies or narration in diagnostics.
export class ContractError extends Error {
  issues: Issue[]
  constructor(code: string, issues: Issue[]) {
    super(code)
    this.issues = issues
  }
}
function reject(code: string, field: string, reason: string, index: number | null = null): never {
  throw new ContractError(code, [{index,field,reason}])
}

export function readBeats(value: unknown, count: number, policy: 'archive'|'live' = 'archive') {
  if (!record(value) || Object.keys(value).length !== 1 || !Object.hasOwn(value,'beats'))
    reject('invalid_partition','beats','envelope')
  const input = value.beats
  if (!Number.isSafeInteger(count) || count < 1 || !Array.isArray(input) || !input.length || input.length > contract.maxBeats)
    reject('invalid_partition','beats','count')
  const legacy = policy === 'archive' && input.every(b => record(b) && roleKeys.every(k => !Object.hasOwn(b,k)))
  const fields = legacy ? legacyKeys : keys
  const rows: Beat[] = []
  // Validate every boundary first. Never synthesize a missing boundary or
  // coerce a string to a word offset, even in a neighboring beat.
  for (let i=0; i<input.length; i++) {
    const b: unknown = input[i]
    if (!record(b)) reject('invalid_beat','beat','type',i)
    const missing = fields.find(k=>!Object.hasOwn(b,k))
    if (missing) reject('invalid_beat',missing,'missing',i)
    if (Object.keys(b).length !== fields.length) reject('invalid_beat','beat','extra_key',i)
    const start = b.start
    if (typeof start !== 'number' || !Number.isSafeInteger(start) || start >= count ||
        (i===0 ? start!==0 : start<=rows[i-1].start))
      reject('invalid_partition','start','boundary',i)
    rows.push(b as Beat)
  }
  const issues: Issue[] = []
  const fallback = new Set<number>()
  const normalized = rows.map((b,i) => {
    const end = rows[i+1]?.start ?? count
    const {start,cue,ref} = b
    if (!Number.isSafeInteger(cue) || cue<start || cue>=end) reject('invalid_span','cue','outside_beat',i)
    if (!Number.isSafeInteger(ref) || ref< -1 || ref>=end) reject('invalid_span','ref','outside_history',i)
    if (typeof b.object!=='string' || b.object.length>contract.objectLimit || (b.object!=='' && !noun.test(b.object)))
      reject('invalid_span','object','noun',i)
    if ((ref===-1)!==(b.object==='')) reject('invalid_span','ref','object_pair',i)
    const issue = (field:string,reason:string) => {
      issues.push({index:i,field,reason})
      fallback.add(i)
    }
    for (const [key,allowed] of Object.entries(choices)) {
      if (legacy && roleKeys.includes(key)) continue
      const v = b[key]
      if (typeof v!=='string' || !/^[A-Za-z_ -]{1,40}$/.test(v)) reject('invalid_enum',key,'type_or_syntax',i)
      if (!allowed.includes(v)) issue(key,'unknown_choice')
    }
    const actor = String(b.actor), recipient = String(b.recipient)
    if (!legacy && choices.actor.includes(actor) && choices.recipient.includes(recipient) &&
        !recipients[actor].includes(recipient)) issue('recipient','actor_conflict')
    return {...b,object:b.object.toLowerCase()}
  })
  if (issues.length) {
    const code = roleKeys.includes(issues[0].field) ? 'invalid_role' : 'invalid_enum'
    if (policy !== 'live' || fallback.size === rows.length) throw new ContractError(code,issues)
    // A local beat cannot borrow another object's identity or supply a
    // reference to a later beat. Unrelated references can stay in place.
    for (const [i,b] of rows.entries()) {
      if (b.ref<0 || b.ref>=b.start) continue
      let from = i-1
      while (from>0 && rows[from].start>b.ref) from--
      if (fallback.has(i) || fallback.has(from))
        throw new ContractError(code,[...issues,{index:i,field:'ref',reason:'linked_fallback'}])
    }
  }
  const beats = normalized.map((b,i) => fallback.has(i)
    ? {start:b.start, cue:b.cue, object:b.object, ref:b.ref, local:true}
    : b)
  return {beats,validation:{strategy:issues.length?'partial':'structured',count:beats.length,
    local:[...fallback],issues}}
}

// Strict validation for recorded ten-field plans and modern complete plans.
// Local markers are generated only in readBeats, never accepted on the wire.
export function validateBeats(value: unknown, count: number) {
  return readBeats(value,count).beats
}

function plainClause(s:unknown, i:number) {
  if(typeof s!=='string'||s.length>contract.maxClauseLength) reject('invalid_gloss','lines','type_or_length',i)
  const unit:Record<string,string>={'$':'dollars','€':'euros','£':'pounds','¥':'yuan'}
  return s.replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/…/g,'...')
    .replace(/[:;：；]\s*$/, '').replace(/，/g,',')
    .replace(/(^|[\s"'])([$€£¥])\s*(\d+(?:,\d{3})*(?:\.\d+)?)(?=$|[\s.,!?"'])/g,
      (_,left:string,currency:string,n:string)=>left+n+' '+unit[currency])
    .trim()
}

export function validateGloss(raw:unknown, count:number, live=false) {
  if (!record(raw) || Object.keys(raw).length!==1 || !Object.hasOwn(raw,'lines') ||
      !Number.isSafeInteger(count) || count<1 || count>contract.maxGlossWords)
    reject('invalid_gloss','lines','envelope')
  const input = raw.lines
  if (!record(input) && (live || !Array.isArray(input))) reject('invalid_gloss','lines','index_map')
  const lines: string[] = []
  let words = 0
  for (let i=0;i<count;i++) {
    if (!Object.hasOwn(input,i)) reject('invalid_gloss','lines','missing',i)
    const s = plainClause((input as Record<number, unknown>)[i],i)
    const tokens = s.split(/\s+/)
    if (s.length>contract.maxClauseLength || !plain.test(s) || !tokens.every(w=>/[A-Za-z0-9]/.test(w)))
      reject('invalid_gloss','lines','plain_english',i)
    words+=tokens.length
    if (words>contract.maxGlossWords) reject('invalid_gloss','lines','word_limit',i)
    lines.push(s)
  }
  if (Object.keys(input).length!==count) reject('invalid_gloss','lines','extra_key')
  return lines
}
