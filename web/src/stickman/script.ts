import { backgroundLimit, fastScriptLimit, withinLimit } from './draftLimits.ts'
import { CommerceError } from '../commerce/db.ts'
import { people } from './wardrobe.ts'
import {
  registry,
  type Catalog,
  replaceReferences,
  unknownMention,
  actorLabel,
  languageText,
  references,
  spokenNames,
  type IdentityPlan,
  type Slot,
} from './identities.ts'
export const hanCount = (s: string) => s.match(/[\u4e00-\u9fff]/g)?.length ?? 0
export type SpeechRole =
  | 'lead'
  | 'guest'
  | 'narrator'
  | 'silent'
  | 'thought'
  | 'guestThought'
  | 'off'
  | 'device'
  | 'actor'
  | 'actorThought'
export type Cue = { i: number; j: number; role: SpeechRole }

const labels = new Map<string, SpeechRole>()
for (const [role, names] of Object.entries({
  lead: ['主角', '角色一', '角色甲', '甲', 'lead', 'a', 'speaker 1'],
  guest: ['配角', '角色二', '角色乙', '乙', 'guest', 'b', 'speaker 2'],
  narrator: ['旁白', '解说', 'narrator', 'narration'],
  silent: ['动作', '出场', '画面', '静默', '停顿', '停留', '同步动作', '独立动作', 'action', 'entrance', 'visual', 'silent', 'silence', 'pause'],
  thought: ['心声', '内心独白', '主角心声', 'thought', 'inner voice'],
  guestThought: ['配角心声', 'guest thought'],
  off: ['画外音', 'offscreen', 'off-screen'],
  device: ['设备', 'device'],
}))
  for (const label of names) labels.set(label, role as SpeechRole)

// A label is metadata only at the beginning of a line. Preserve colons in prose.
const labelPattern = /^(?:【([^】]+)】|\[([^\]]+)\]|([^：:\n]{1,24})\s*[:：])\s*(.*)$/u
export function readLabel(line: string) {
  const match = labelPattern.exec(line)
  if (!match) return
  const literal = (match[1] ?? match[2] ?? match[3]).trim()
  const name = literal.toLowerCase()
  return {
    name,
    role: labels.get(name),
    value: match[4].trim().replace(/^[:：]\s*/, ''),
    explicit: !!(match[1] || match[2]),
    literal,
  }
}

export type Language = 'auto' | 'zh' | 'en'
export type Start = 'topic' | 'script'
export type Writing = {
  id: string
  draft: string
  warning?: string
  roles?: import('./storyRoles.ts').StoryRoles
  background?: string
  language: 'zh' | 'en'
  hints?: import('./casting.ts').Hints
}

// Visual context has its own budget. Never prepend it to script text or parse it for roles.
export { backgroundLimit, fastScriptLimit } from './draftLimits.ts'
export function readBackground(value: unknown): string | undefined {
  if (value === undefined) return
  if (
    !withinLimit(value, backgroundLimit) ||
    /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value)
  )
    throw new CommerceError('invalid_background')
  return value.trim() || undefined
}

export function outputLanguage(source: string, selection: unknown, custom: Catalog = []) {
  if (selection === 'zh' || selection === 'en') return selection
  if (selection === 'auto')
    return hanCount(languageText(source, custom)) || !languageText(source, custom).trim() ? 'zh' : 'en'
  throw new CommerceError('invalid_language')
}

// Only consume labels in the margin. Never strip a reference to a scene in prose.
const heading =
  /^(?:scene\s*[0-9]{1,3}|场景\s*[一二三四五六七八九十百零〇\d]{1,4}|第\s*[一二三四五六七八九十百零〇\d]{1,4}\s*[场幕])(?:\s*[:：]\s*(.*)|\s*)$/i
export type ScriptPart = {
  line?: number
  i: number
  j: number
  body: string
  role?: SpeechRole
  name?: string
}
// Accept short named dialogue labels in structured Fast scripts. Leave prose,
// headings, generic narration and bare timestamps intact. Explicit @IDs win.
export function speakerName(label: string) {
  const m = /^([\p{L}][\p{L}\p{N} ·.'’-]{0,19}?)\s*(?:[（(](心声|画外音|thought|offscreen)[）)])?$/iu.exec(
    label,
  )
  if (
    !m ||
    /(?:说|问|回答|回复|提示|写道|标题|如下|问题|答案|原因|结果|时间|地点|结论|背景|场景[一二三四五六七八九十百零〇\d]*|^scene\s*\d+|question|answer|title|note|step|result| said| asked| replied)$/i.test(
      m[1],
    )
  )
    return
  const kind = m[2]?.toLowerCase()
  return {
    name: m[1],
    off: kind === '画外音' || kind === 'offscreen',
    thought: kind === '心声' || kind === 'thought',
  }
}

type Tag = ReturnType<typeof readLabel>
function fastActors(tags: Tag[], selected: ReturnType<typeof references>, custom: Catalog) {
  const structured = tags.every(Boolean) && tags.length > 1
  const names = tags.map((t) =>
    t && !t.role && (structured || t.explicit) ? speakerName(t.literal) : undefined,
  )
  // One-click or an unbound named line still needs a stable appearance. Use
  // only public defaults here. A personal profile always needs an explicit link.
  const pool = [...registry.values()].filter((p) => !selected.some((s) => s.id === p.id))
  const assigned = new Map<string, (typeof pool)[number]>()
  for (const key of [...new Set(names.flatMap((n) => (n ? [n.name.toLowerCase()] : [])))].sort()) {
    const i = pool.findIndex((p) => p.name === key || p.en.toLowerCase() === key)
    const actor = pool.splice(Math.max(i, 0), 1)[0]
    if (!actor || selected.length >= 12) throw new CommerceError('role_limit')
    assigned.set(key, actor)
    selected.push(actor)
  }
  return tags.map((t, i) => {
    const name = names[i]
    if (!name) return t && actorLabel(t.literal, custom)
    return { ...name, actor: assigned.get(name.name.toLowerCase())! }
  })
}

export function parseScript(
  value: unknown,
  readRoles = true,
  parts?: ScriptPart[],
  custom: Catalog = [],
  fast = false,
) {
  if (!withinLimit(value, fastScriptLimit))
    throw new CommerceError(fast ? 'script_oversize' : 'script_length')
  const rows: { line: number; body: string; scene: number; role?: SpeechRole }[] = []
  let scene = 0,
    split = false,
    pending = false
  for (const [lineIndex, raw] of value.split(/\r\n?|\n/).entries()) {
    let line = raw.trim()
    const marker = heading.exec(line)
    if (!line || marker) {
      split = true
      if (!marker) continue
      if (pending) throw new CommerceError('empty_scene')
      pending = true
      line = marker[1]?.trim()
      if (!line) continue
    }
    if (split && rows.length) scene++
    if (scene >= 20) throw new CommerceError('scene_count')
    pending = split = false
    rows.push({ line: lineIndex, body: line.replace(/\s+/g, ' '), scene })
  }
  if (pending) throw new CommerceError('empty_scene')
  // Canvas keeps its original two-slot contract. Fast also has an ID per named speaker.
  // A single headline or a sentence like "He said: ..." is never a name.
  const names = new Set<string>()
  const tagged = rows.map((row) => (readRoles ? readLabel(row.body) : undefined))
  if (unknownMention(value, custom)) throw new CommerceError('unknown_speaker')
  const selected = references(value, custom)
  if (selected.length > 12) throw new CommerceError('role_limit')
  const actors = fast
    ? fastActors(tagged, selected, custom)
    : tagged.map((t) => t && actorLabel(t.literal, custom))
  if (
    tagged.some(
      (t, i) => t && /^[@＠]/.test(t.literal) && !actors[i] && !references(t.literal, custom).length,
    )
  )
    throw new CommerceError('unknown_speaker')
  const slots = new Map<string, Slot>()
  const free = (['lead', 'guest'] as const).filter(
    (slot) =>
      !tagged.some((t) => t?.role === slot || t?.role === (slot === 'lead' ? 'thought' : 'guestThought')),
  )
  // Resolve speakers before silent references. Reordering dialogue cannot swap their voices.
  const speakers = new Set(actors.flatMap((a) => (a ? [a.actor.id] : [])))
  if (fast && selected.length + 2 - free.length > 12) throw new CommerceError('role_limit')
  if (!fast && speakers.size > free.length) throw new CommerceError('too_many_speakers')
  for (const id of [...speakers].sort()) {
    const slot = free.shift()
    if (slot) slots.set(id, slot)
  }
  actors.forEach((a, index) => {
    if (!a) return
    const slot = slots.get(a.actor.id)
    tagged[index]!.role = a.off
      ? 'off'
      : a.thought
        ? !slot
          ? 'actorThought'
          : slot === 'lead'
            ? 'thought'
            : 'guestThought'
        : (slot ?? 'actor')
  })
  const candidates = tagged.filter((t) => t && !t.role)
  const named =
    !fast &&
    tagged.every(Boolean) &&
    candidates.length >= 2 &&
    candidates.every(
      (t) =>
        t &&
        /^(?:[a-z]{2,16}|[\u4e00-\u9fff]{2,4})$/.test(t.name) &&
        (t.explicit ||
          (!/(?:说|问|回答|回复|提示|写道|标题|如下|问题|答案|原因|结果|时间|地点|结论|question|answer|title|note|step|result)$/.test(
            t.name,
          ) &&
            (candidates.length >= 3 ||
              t.name.match(people)?.[0] === t.name ||
              /^[A-Z][a-zA-Z]+$|^[小老阿]|^(?:爸爸|妈妈|哥哥|弟弟|姐姐|妹妹|老师|学生|店员|顾客)$/.test(
                t.literal,
              )))),
    )
  if (named) for (const t of candidates) if (t) names.add(t.name)
  if (names.size > 2) throw new CommerceError('too_many_speakers')
  const assigned = new Map<string, SpeechRole>()
  const available = free
  if (names.size > 0) {
    if (available.length < names.size) throw new CommerceError('too_many_speakers')
    for (const name of names) assigned.set(name, available[assigned.size])
  }
  rows.forEach((row, index) => {
    const tag = tagged[index]
    if (!tag) {
      // A standalone mention is a silent entrance. Keep unlabelled prose verbatim.
      if (readRoles && /^[@＠]/.test(row.body) && !languageText(row.body, custom).trim()) row.role = 'silent'
      return
    }
    row.role = tag.role ?? assigned.get(tag.name)
    if (!row.role) return
    if (!tag.value) throw new CommerceError('empty_turn')
    row.body = tag.value
    if (row.role === 'narrator' && /^[@＠]/.test(row.body) && !languageText(row.body, custom).trim())
      row.role = 'silent'
  })
  const zh =
    rows.some((r) => hanCount(languageText(r.body, custom)) > 0) ||
    (selected.length > 0 && !rows.some((r) => /[a-z]/i.test(languageText(r.body, custom))))
  const remaining = available.slice(assigned.size)
  for (const p of selected) {
    if (!slots.has(p.id) && remaining.length) slots.set(p.id, remaining.shift()!)
  }
  const identities: IdentityPlan | undefined = selected.length
    ? {
        roster: selected.map((p) => ({ ...p, slot: slots.get(p.id) })),
        spans: [],
      }
    : undefined
  let units = 0
  const breaks: number[] = [],
    cues: Cue[] = []
  for (const [index, row] of rows.entries()) {
    const refs = references(row.body, custom)
    const entrance =
      row.role === 'silent' &&
      refs.length > 0 &&
      (['出场', 'entrance'].includes(tagged[index]?.name ?? '') || !languageText(row.body, custom).trim())
    const narration = refs.length > 0 && (!row.role || row.role === 'narrator')
    // Accept the old parenthesized notation too. In dialogue, only the
    // parenthesized form is metadata; bare names retain their spoken reading.
    if (refs.length && row.role !== 'silent') {
      row.body = row.body
        .replace(/[（(]\s*([@＠][^()（）\s]+)\s*[）)]/gu, (literal, token: string) =>
          actorLabel(token, custom) ? (narration ? ' ' + token + ' ' : '') : literal,
        )
        .replace(/ +/g, ' ')
        .replace(/ +([.,!?:;])/g, '$1')
        .trim()
      if (narration) {
        // Pin each visual identity to its noun in the clean speech clock. A long
        // sentence can span several shots, each with a different character.
        let end = 0
        let prefix = ''
        row.body = replaceReferences(
          row.body,
          (p, offset, token) => {
            prefix += row.body.slice(end, offset)
            end = offset + token.length
            const count = zh ? hanCount(prefix) : (prefix.match(/[^\s.,!?:;]+/g)?.length ?? 0)
            const i = units + Math.max(0, count - 1)
            identities?.spans.push({
              i,
              j: i + 1,
              references: [p.id],
              annotation: count ? 'after' : 'before',
            })
            return ''
          },
          custom,
        )
          .replace(/ +/g, ' ')
          .replace(/ +([.,!?:;])/g, '$1')
          .trim()
      }
      if (!row.body) throw new CommerceError('empty_turn')
    }
    // A silent cue can mention a character named in another alphabet. Keep its ID in
    // the span and use a language-compatible timing token. Never substitute spoken text.
    if (row.role === 'silent' && custom.length) {
      const tags = zh
        ? ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸', '子', '丑']
        : ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
      row.body = replaceReferences(
        row.body,
        (p) => {
          const word = zh ? p.name : p.en
          if (zh === !!hanCount(word)) return word
          const tag = tags[selected.indexOf(p)]
          return zh ? '角色' + tag : 'character ' + tag
        },
        custom,
      )
    } else {
      if (references(row.body, custom).some((p) => zh !== !!hanCount(zh ? p.name : p.en)))
        throw new CommerceError('role_language')
      row.body = spokenNames(row.body, zh, custom)
    }
    const count = zh ? hanCount(row.body) : row.body.split(' ').length
    const speakerId = actors[index]?.actor.id
    if (speakerId || (refs.length && !narration))
      identities?.spans.push({
        i: units,
        j: units + count,
        speakerId,
        references: refs.map((p) => p.id),
        ...(entrance ? { entrance: true } : {}),
      })
    if (!count) throw new CommerceError('empty_scene')
    if (index && row.scene !== rows[index - 1].scene) breaks.push(units)
    if (row.role) cues.push({ i: units, j: units + count, role: row.role })
    // Keep names at the script boundary. Do not put them in TTS or subtitle cues.
    if (parts) {
      const label = tagged[index]
      parts.push({
        ...(fast ? { line: row.line } : {}),
        i: units,
        j: units + count,
        body: row.body,
        role: row.role,
        name:
          actors[index] && label && !/^[@＠]/.test(label.literal)
            ? speakerName(label.literal)?.name
            : (actors[index]?.actor.name ?? (row.role && !label?.role ? label?.literal : undefined)),
      })
    }
    units += count
  }
  const join = (items: typeof rows) => {
    const text = items.map((row) => row.body).join(' ')
    return zh ? text.replaceAll(' ', '') : text
  }
  return {
    text: join(rows),
    speechText: join(rows.filter((row) => row.role !== 'silent')),
    actionUnits: cues.reduce((n, cue) => (cue.role === 'silent' ? n + cue.j - cue.i : n), 0),
    breaks,
    units,
    zh,
    cues,
    ...(identities ? { identities } : {}),
  }
}
