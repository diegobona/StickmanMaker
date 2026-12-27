import { readLabel, parseScript, speakerName, type ScriptPart } from './script.ts'
import { CommerceError } from '../commerce/db.ts'
import { profileFor, references, replaceReferences, type Catalog } from './identities.ts'

export type RoleHit = {
  start: number
  end: number
  group: number
  manual?: boolean
  look?: string
  added?: boolean
}
export type StoryRoles = {
  groups: { name: string; pick?: string }[]
  hits: RoleHit[]
  incomplete?: boolean
  changed?: boolean
}
// Offsets, library portrait, optional local override and script-local actor number.
// Prior revisions with three or four fields stay readable.
export type RoleLink = [number, number, string, string?, number?]
const maxHits = 96

export const roleInstructions = [
  'Also return "roles" and "uncertain". Read the entire script to resolve who acts, appears, listens or speaks. One group per distinct recurring or speaking individual, including silent actors. Keep aliases, pronouns and speaker labels in the SAME group. Distinguish different people with the same title. Exclude the narrator, objects, generic crowds, extras and people only discussed. Never infer a new visible person from a name in spoken dialogue.',
  'Format: "roles":[{"name":"short unique character description in script language","mentions":[[1,"exact noun"],[2,"pronoun"],[4,"exact noun",2]]}],"uncertain":[[3,"ambiguous pronoun"]]. Each mention is [one-based nonempty line number, exact contiguous substring, optional one-based occurrence of this substring on that line]. Count lines of script only. Do not use character offsets. Include every occurrence that identifies a visible individual in action or narration and EVERY line-initial speaker name before its colon. Exclude punctuation, spaces around the phrase, dialogue contents and formatting labels. No overlapping spans. Mark unresolved pronouns ONLY in uncertain. Use [] for empty lists.',
  'Only for an explicit @token already present in the script, add "token":"@token" to its group, use that exact token as a mention. Never invent @tokens or public IDs. Use ordinary nouns, pronouns and concise speaker labels for all unbound characters.',
].join(' ')

// Writing guidance only. Role analysis of an existing script must preserve its text.
export const animationRoleInstructions = [
  roleInstructions,
  'Resolve clear pronouns from the surrounding action and confirmed references. Never infer identity from gender alone.',
  'In every language, give each actor a consistent short name or role in the script language. In visual and action lines, prefer that name to pronouns or omitted subjects, especially at a new beat or a change of actor. Use the same short name as the speaker label and include it in the character description.',
  'When several characters are present, explicitly name who does what to whom and clarify ownership where ambiguous. Respect local grammar and inflection. Keep narration and dialogue natural, using pronouns where clear. Preserve explicit @tokens.',
].join(' ')

const suffix = /^\s*(?:[（(](?:心声|画外音|thought|offscreen)[）)])?\s*$/i
export function kind(text: string, start: number, end: number) {
  const before = text.slice(text.lastIndexOf('\n', start - 1) + 1, start).trimStart()
  const line = before + text.slice(start).split('\n')[0]
  const tag = readLabel(line)
  if (!tag) return 'visual'
  const offset = line.indexOf(tag.literal)
  if (
    before.length === offset &&
    suffix.test(tag.literal.slice(end - start)) &&
    end - start <= tag.literal.length
  ) {
    if (tag.role && tag.role !== 'lead' && tag.role !== 'guest') return 'skip'
    return 'speaker'
  }
  if (before.length < offset + tag.literal.length) return 'skip'
  return tag.role === 'silent' ? 'action' : tag.role === 'narrator' ? 'visual' : 'spoken'
}

function lineList(text: string) {
  return [...text.matchAll(/[^\r\n]+/g)].filter((m) => m[0].trim())
}
function locate(lines: RegExpMatchArray[], item: unknown) {
  if (!Array.isArray(item)) return
  const [line, word, occurrence = 1] = item
  if (
    !Number.isInteger(line) ||
    typeof word !== 'string' ||
    !word.trim() ||
    word.length > 40 ||
    /[\r\n:：]/.test(word) ||
    !Number.isInteger(occurrence) ||
    occurrence < 1 ||
    occurrence > maxHits
  )
    return
  const row = lines[line - 1]
  if (!row) return
  const key = word.trim()
  let at = -key.length
  for (let k = 0; k < occurrence; k++) {
    at = row[0].indexOf(key, at + key.length)
    if (at === -1) return
  }
  if (
    (/^[a-z]/i.test(key) && /[a-z]/i.test(row[0][at - 1] ?? '')) ||
    (/[a-z]$/i.test(key) && /[a-z]/i.test(row[0][at + key.length] ?? ''))
  )
    return
  const start = row.index! + at
  return { start, end: start + key.length }
}
function include(map: StoryRoles, hit: RoleHit) {
  if (map.hits.length >= maxHits) {
    map.incomplete = true
    return
  }
  const overlap = map.hits.find((h) => h.start < hit.end && h.end > hit.start)
  if (overlap) {
    if (!overlap.manual && overlap.group !== hit.group) overlap.group = -1
    return
  }
  map.hits.push(hit)
}
function manualRoles(text: string, map: StoryRoles, custom: Catalog) {
  replaceReferences(
    text,
    (p, start, token) => {
      // A name inside spoken dialogue is part of the line, not a casting suggestion.
      if (['skip', 'spoken'].includes(kind(text, start, start + token.length))) return token
      let group = map.groups.findIndex((g) => g.pick === p.id)
      if (group === -1) group = map.groups.push({ name: p.name, pick: p.id }) - 1
      include(map, { start, end: start + token.length, group, manual: true })
      return token
    },
    custom,
  )
}

// A pasted or inserted @ after an unambiguous actor name belongs to that
// actor. Never infer identity from a shared portrait or overwrite a user edit.
export function bindInlineLook(map: StoryRoles, text: string, hit: RoleHit, portrait?: string) {
  if (!hit.manual || hit.added || !portrait) return
  const before = text.slice(0, hit.start)
  const matches = map.groups
    .flatMap((g, i) =>
      g.name &&
      before.endsWith(g.name) &&
      map.hits.some((h) => h.group === i && h !== hit && (!h.manual || h.added))
        ? [i]
        : [],
    )
    .sort((a, b) => map.groups[b].name.length - map.groups[a].name.length)
  const group = matches[0]
  if (group === undefined || map.groups[group].name.length === map.groups[matches[1]]?.name.length) return
  const actor = map.groups[group]
  hit.group = group
  if (!actor.pick) map.groups[group] = { ...actor, pick: portrait }
  hit.look = actor.pick && actor.pick !== portrait ? portrait : undefined
  hit.added = true
}

export function readStoryRoles(
  text: string,
  raw: unknown,
  uncertain: unknown,
  custom: Catalog = [],
): StoryRoles {
  const lines = lineList(text)
  const map: StoryRoles = { groups: [], hits: [] }
  manualRoles(text, map, custom)
  if (!Array.isArray(raw) || raw.length > 12 || !Array.isArray(uncertain)) map.incomplete = true
  const add = (item: unknown, group: number) => {
    const pos = locate(lines, item)
    if (!pos) {
      map.incomplete = true
      return
    }
    if (
      /^[@＠]/.test(text.slice(pos.start)) ||
      text[pos.end] === '@' ||
      text[pos.end] === '＠' ||
      ['skip', 'spoken'].includes(kind(text, pos.start, pos.end))
    )
      return
    // Some writers include the mode suffix in a mention. Only the name is
    // replaceable. Keep the thought/offscreen direction in the actual script.
    const label = speakerName(text.slice(pos.start, pos.end))
    if (label && kind(text, pos.start, pos.end) === 'speaker') pos.end = pos.start + label.name.length
    include(map, { ...pos, group })
  }
  for (const row of Array.isArray(raw) ? raw.slice(0, 12) : []) {
    if (
      typeof row?.name !== 'string' ||
      !row.name.trim() ||
      row.name.length > 40 ||
      !Array.isArray(row.mentions)
    ) {
      map.incomplete = true
      continue
    }
    if (row.mentions.length > maxHits) map.incomplete = true
    const tokenId =
      typeof row.token === 'string' && /^[@＠][\p{L}\p{N}_-]+$/u.test(row.token)
        ? references(row.token, custom)[0]?.id
        : undefined
    let group = tokenId ? map.groups.findIndex((g) => g.pick === tokenId) : -1
    if (group === -1) group = map.groups.push({ name: row.name.trim() }) - 1
    for (const item of row.mentions.slice(0, maxHits)) add(item, group)
  }
  if (Array.isArray(uncertain)) for (const item of uncertain.slice(0, maxHits)) add(item, -1)
  fillSpeakerLabels(map, text, lines, custom)
  for (const h of map.hits) bindInlineLook(map, text, h, map.groups[h.group]?.pick)
  return { ...map, hits: map.hits.sort((a, b) => a.start - b.start) }
}

// The writer already links clear references. For the animation cast, only
// recover a missed subject when the same actor's movement continues within
// one sentence. Never assign every pronoun to the sole listed character:
// other people in a scene can be absent from the cast.
export function readAnimationRoles(
  text: string,
  raw: unknown,
  uncertain: unknown,
  custom: Catalog = [],
): StoryRoles {
  // An uncertain span must never displace a confirmed or explicit mention.
  const map = readStoryRoles(text, raw, [], custom)
  map.hits = map.hits.filter(h => h.group >= 0)
  fillAnimationNames(text, map)
  if (map.groups.length !== 1 || !Array.isArray(uncertain) || !uncertain.length) return map
  const lines = lineList(text)
  for (const item of uncertain.slice(0, maxHits)) {
    const pos = locate(lines, item)
    if (!pos || kind(text, pos.start, pos.end) !== 'action') continue
    const word = text.slice(pos.start, pos.end)
    const line = text.slice(text.lastIndexOf('\n', pos.start - 1) + 1, pos.start).trimStart()
    const subject = readLabel(line)?.value
    if (!subject) continue
    const start = pos.start - line.length + line.lastIndexOf(subject)
    const actor = map.hits.find(h => h.start === start)
    if (!actor || actor.end >= pos.start) continue
    const name = text.slice(start, actor.end).replace(/['’]s$/i, '')
    const motion = subject.slice(name.length)
    const continues = /^(?:he|she)$/i.test(word)
      ? /^(?:['’]s (?:shoulders?|hands?|eyes?|knees?|lips?|head|face) [a-z]+| (?:stumbles|freezes|flinches|smiles|shivers|trembles|shrugs|pauses|nods|blinks|turns)) (?:as|while)$/.test(motion)
      : /^[他她]$/.test(word) && !/^[们們的]/.test(text.slice(pos.end)) &&
        /^(?:的?(?:双手|肩膀|手|双腿|嘴唇|眼睛))?(?:颤抖|发抖|耸起|停下|转身|微笑|愣住|低头)(?:了|起来)?[，,]$/.test(motion)
    if (continues) include(map, { ...pos, group: actor.group })
  }
  map.hits.sort((a, b) => a.start - b.start)
  return map
}

// Avoid partial names such as "he" in "teacher" when resolving a speaker
// or displaying a short cast label. Some scripts don't use word separators.
const wordChar = /[\p{L}\p{M}\p{N}]/u
export const rolePronoun = /^(?:he|she|his|her|hers|him|they|them|theirs?|it|its|i|me|my|mine|we|our|us|you|your|himself|herself|themselves|我|你|您|他|她|它|牠|祂|咱|俺|自己)(?:们|們)?(?:的)?$/iu
const unspaced = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}]/u
export function inDescription(description: string, name: string) {
  if (!name) return false
  if (unspaced.test(name)) return description.includes(name)
  for (let i = description.indexOf(name); i >= 0; i = description.indexOf(name, i + 1)) {
    if (!wordChar.test(description[i - 1] ?? '') && !wordChar.test(description[i + name.length] ?? '')) return true
  }
  return false
}

// Only infer names in stage directions. Keep the original text, including
// possessive endings, and never infer an identity from a library portrait.
function nameBoundary(text: string, start: number, end: number) {
  const before = text[start - 1] ?? ''
  const after = text[end] ?? ''
  const joined = (c: string) => !unspaced.test(c) && /[\p{L}\p{M}\p{N}_-]/u.test(c)
  return !/[@＠]/.test(before + after) &&
    !(/['’]/.test(before) && joined(text[start - 2] ?? '')) &&
    (unspaced.test(text[start]) || !joined(before)) &&
    (unspaced.test(text[end - 1]) || !joined(after))
}

export function fillAnimationNames(text: string, map: StoryRoles, edit?: [number, number]) {
  if (!map.hits.length || map.hits.length >= maxHits) return
  const names = new Map<string, number>()
  const active = new Set(map.hits.map(h => h.group))
  function register(raw: string, group: number) {
    const name = raw.replace(/['’]s$/i, '').trim()
    if (rolePronoun.test(name) || speakerName(name)?.name !== name) return
    const old = names.get(name)
    names.set(name, old === undefined || old === group ? group : -1)
  }
  for (const [i, g] of map.groups.entries()) if (active.has(i)) register(g.name, i)
  for (const h of map.hits) {
    const g = map.groups[h.group]
    if (!g || h.manual) continue
    const word = text.slice(h.start, h.end).replace(/['’]s$/i, '')
    if (kind(text, h.start, h.end) === 'speaker' || inDescription(g.name, word)) register(word, h.group)
  }
  // Check longer names first. A short name shared by two actors is ambiguous
  // even if only one of them has used the short form as a speaker label.
  const candidates = [...names].filter(([name, group]) => group >= 0 &&
    !map.groups.some((g, i) => active.has(i) && i !== group && inDescription(g.name.toLowerCase(), name.toLowerCase())))
    .sort(([a], [b]) => b.length - a.length)
  for (const row of lineList(text)) {
    const line = row.index!
    if (edit && (line > edit[1] || line + row[0].length < edit[0])) continue
    const label = readLabel(row[0].trimStart())
    if (!label?.value || !/^(visual|action|画面|动作|同步动作|独立动作)$/.test(label.name)) continue
    const offset = line + row[0].lastIndexOf(label.value)
    for (const [name, group] of candidates) {
      for (let i = label.value.indexOf(name); i >= 0; i = label.value.indexOf(name, i + name.length)) {
        const start = offset + i, end = start + name.length
        // Don't restore a deliberately ignored name when a space or
        // punctuation is typed next to it. Deletion can expose a whole name.
        if (edit && (edit[0] === edit[1] ? start > edit[1] || end < edit[0]
          : start >= edit[1] || end <= edit[0])) continue
        if (!nameBoundary(text, start, end) || map.hits.some(h => start < h.end && end > h.start)) continue
        if (map.hits.length >= maxHits) break
        map.hits.push({ start, end, group })
      }
    }
  }
  map.hits.sort((a, b) => a.start - b.start)
}

function fillSpeakerLabels(
  map: StoryRoles,
  text: string,
  lines: RegExpMatchArray[],
  custom: Catalog,
  edit?: [number, number],
) {
  // Also learn speaker aliases from matched labels. A missed line must not
  // turn a recurring speaker into a different voice or mark a name in dialogue.
  const names = new Map<string, Set<number>>()
  function register(name: string, group: number) {
    if (group < 0) return
    const groups = names.get(name) ?? new Set<number>()
    names.set(name, groups.add(group))
  }
  // Prefer actors actually marked in the script. An empty "Bob" row from
  // the writer must not take a missed speaker label from "Bob the barista".
  const active = new Set(map.hits.map(h => h.group))
  for (const [i, g] of map.groups.entries()) if (active.has(i)) register(g.name, i)
  for (const h of map.hits) {
    const word = text.slice(h.start, h.end)
    if (kind(text, h.start, h.end) === 'speaker' || (!h.manual && inDescription(map.groups[h.group]?.name ?? '', word)))
      register(word, h.group)
  }
  for (const [i, g] of map.groups.entries()) if (!names.has(g.name)) register(g.name, i)
  // The script parser already distinguishes named exchanges from prose with
  // colons. Keep explicit speaker labels usable if the model misses them.
  const speakers = new Set<string>()
  if (!edit)
    try {
      const parts: ScriptPart[] = []
      parseScript(text, true, parts, custom, true)
      for (const part of parts) if (part.name && part.role) speakers.add(part.name)
    } catch {
      // The editable draft may still contain an incomplete line or scene.
      map.incomplete = true
    }
  const structured = lines.length > 1 && lines.every((l) => readLabel(l[0].trimStart()))
  for (const m of lines) {
    const tag = readLabel(m[0].trimStart())
    if (!tag) continue
    const word = speakerName(tag.literal)?.name ?? tag.literal,
      start = m.index! + m[0].indexOf(word),
      end = start + word.length
    if (edit && (start > edit[1] || start + tag.literal.length + 1 < edit[0])) continue
    if (kind(text, start, end) !== 'speaker' || map.hits.some((h) => h.start === start)) continue
    const matches = names.get(word)
    if (matches?.size === 1) include(map, { start, end, group: [...matches][0] })
    else if (matches?.size) include(map, { start, end, group: -1 })
    else if (
      (tag.role === 'lead' ||
        tag.role === 'guest' ||
        speakers.has(word) ||
        (!tag.role && structured && speakerName(tag.literal))) &&
      map.groups.length < 12
    ) {
      const group = map.groups.push({ name: word }) - 1
      register(word, group)
      include(map, { start, end, group })
    }
  }
}

// Preserve exact positions before/after a local edit. Only the animation
// editor also recovers unambiguous names in newly written stage directions.
export function editRoles(map: StoryRoles, previous: string, next: string, custom: Catalog, animation = false): StoryRoles {
  let a = 0,
    b = previous.length,
    c = next.length
  while (a < b && a < c && previous[a] === next[a]) a++
  while (b > a && c > a && previous[b - 1] === next[c - 1]) {
    b--
    c--
  }
  const result: StoryRoles = { ...map, changed: true, groups: [...map.groups], hits: [] }
  manualRoles(next, result, custom)
  for (const h of map.hits) {
    const shift = h.end <= a ? 0 : h.start >= b ? c - b : undefined
    if (shift === undefined) continue
    const start = h.start + shift,
      end = h.end + shift
    if (h.manual) {
      const kept = result.hits.find((item) => item.start === start && item.end === end && item.manual)
      if (kept) Object.assign(kept, { group: h.group, look: h.look, added: h.added })
      else if (h.added && kind(next, start, end) === 'spoken') include(result, { ...h, start, end })
      continue
    }
    if (kind(next, start, end) !== kind(previous, h.start, h.end) || /^[@＠]/.test(next.slice(end))) continue
    // A typed "Bob" can still become "Bobby" on the following keystrokes.
    if (animation && !h.added && (end === a || start === c) &&
        nameBoundary(previous, h.start, h.end) && !nameBoundary(next, start, end)) continue
    include(result, { ...h, start, end })
  }
  if (next !== previous) fillSpeakerLabels(result, next, lineList(next), custom, [a, c])
  if (animation && next !== previous) fillAnimationNames(next, result, [a, c])
  for (const h of result.hits)
    if (h.start < c && h.end > a) bindInlineLook(result, next, h, result.groups[h.group]?.pick)
  result.hits.sort((x, y) => x.start - y.start)

  // The general story editor also supports untagged members supplied by the writer.
  const tagged = new Set(map.hits.filter(h => h.manual).map(h => h.group))
  return referencedRoles(result, i => i < map.groups.length && !tagged.has(i))
}

// Compact groups and remap every reference together, without mutating the
// source map (it can still be the undo snapshot). Unresolved hits stay at -1.
export function referencedRoles(map: StoryRoles, keep?: (index: number) => boolean): StoryRoles {
  const used = new Set(map.hits.map(h => h.group))
  const indices = new Map<number, number>()
  const groups = map.groups.filter((_, i) => {
    if (!used.has(i) && !keep?.(i)) return false
    indices.set(i, indices.size)
    return true
  })
  if (groups.length === map.groups.length) return map
  const hits = map.hits.map(h => ({ ...h, group: indices.get(h.group) ?? -1 }))
  return { ...map, groups, hits }
}

export function retainPicks(fresh: StoryRoles, old?: StoryRoles, keepLocal = true): StoryRoles {
  if (!old) return fresh
  const active = new Set(old.hits.map((h) => h.group))
  const groups = fresh.groups.map((g) => {
    if (fresh.groups.filter((v) => v.name === g.name).length !== 1) return g
    const previous = old.groups.filter(
      (v, i) =>
        active.has(i) && v.name === g.name && (!g.pick || old.hits.some((h) => h.manual && h.group === i)),
    )
    const pick = previous.length === 1 ? previous[0].pick : undefined
    if (!pick) return g
    return { ...g, pick }
  })
  // Explicit local corrections survive reanalysis of the same text.
  if (!keepLocal) return { ...fresh, groups }
  const hits = [...fresh.hits]
  for (const h of old.hits) {
    if (!h.added && !h.look) continue
    const group = old.groups[h.group]
    if (!group?.pick) continue
    let i = groups.findIndex((g) => g.name === group.name && g.pick === group.pick)
    if (i < 0) i = groups.push({ ...group }) - 1
    for (let k = hits.length - 1; k >= 0; k--)
      if (hits[k].start < h.end && hits[k].end > h.start) hits.splice(k, 1)
    hits.push({ ...h, group: i })
  }
  if (hits.length > maxHits) {
    // Keep user choices before accepting extra automatic suggestions.
    hits.sort((a, b) => Number(!!(b.added || b.look)) - Number(!!(a.added || a.look)))
    hits.length = maxHits
    fresh = { ...fresh, incomplete: true }
  }
  return { ...fresh, groups, hits: hits.sort((a, b) => a.start - b.start) }
}

export function rolesFromLinks(text: string, links?: RoleLink[]): StoryRoles | undefined {
  if (!links?.length) return
  const map: StoryRoles = { groups: [], hits: [] }
  const slots = new Map<string | number, number>()
  const ordered = [...links].sort((a, b) => (a[4] ?? 0) - (b[4] ?? 0))
  for (const [start, end, pick, look, slot] of ordered) {
    const word = text.slice(start, end)
    const key = slot ?? pick
    let group = slots.get(key)
    if (group === undefined) {
      group = map.groups.push({ name: word.replace(/^[@＠]/, ''), pick }) - 1
      slots.set(key, group)
    }
    include(map, { start, end, group, ...(look ? { look } : {}), added: true, manual: /^[@＠]/.test(word) })
  }
  map.hits.sort((a, b) => a.start - b.start)
  return map
}

export function roleLinks(map: StoryRoles, scoped = false): RoleLink[] {
  const slots = new Map(
    [...new Set(map.hits.filter((h) => map.groups[h.group]?.pick).map((h) => h.group))]
      .sort((a, b) => a - b)
      .map((id, i) => [id, i]),
  )
  return map.hits.flatMap((h) => {
    const id = map.groups[h.group]?.pick
    if (!id) return []
    if (scoped)
      return [[h.start, h.end, id, h.look && h.look !== id ? h.look : '', slots.get(h.group)!] as RoleLink]
    const link: RoleLink = [h.start, h.end, id]
    if (h.look && h.look !== id) link.push(h.look)
    return [link]
  })
}

// Compile only after selection. No text returned by role analysis can replace speech.
export function withRoles(text: string, links: unknown, custom: Catalog = []) {
  if (links === undefined) return text
  if (typeof text !== 'string' || !Array.isArray(links) || links.length > maxHits)
    throw new CommerceError('invalid_roles')
  let out = '',
    last = 0
  for (const item of links) {
    if (!Array.isArray(item) || (item.length !== 3 && item.length !== 4))
      throw new CommerceError('invalid_roles')
    const [start, end, id, look] = item
    if (item.length === 4 && (typeof look !== 'string' || !profileFor(look, custom)))
      throw new CommerceError('invalid_roles')
    const person = typeof id === 'string' ? profileFor(id, custom) : undefined
    if (
      !person ||
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < last ||
      end <= start ||
      end > text.length ||
      end - start > 40
    )
      throw new CommerceError('invalid_roles')
    const word = text.slice(start, end)
    if (!word.trim() || /[\r\n:：]/.test(word)) throw new CommerceError('invalid_roles')
    const manual = /^[@＠]/.test(word)
    const type = kind(text, start, end)
    if (manual && !/^[@＠][\p{L}\p{N}_-]+$/u.test(word)) throw new CommerceError('invalid_roles')
    if (!manual && type === 'skip') throw new CommerceError('invalid_roles')
    const token = '@' + (person.portraitId ? person.id : person.name)
    out += text.slice(last, start)
    const possessive =
      type === 'visual' && !manual && /[a-z]$/i.test(word) && /^['’]s\b/i.test(text.slice(end))
        ? text.slice(end, end + 2)
        : ''
    if (type === 'visual' && !manual) out += word + possessive + (/[a-z0-9._%+-]$/i.test(word) ? ' ' : '')
    if (type === 'spoken') out += (manual ? '' : word) + '(' + token + ')'
    else {
      out += token
      if (/^[a-z0-9_]/i.test(text.slice(end))) out += ' '
    }
    last = end + possessive.length
  }
  return out + text.slice(last)
}
