import { CommerceError } from '../commerce/db.ts'
import { people } from './wardrobe.ts'
export const hanCount = (s: string) => s.match(/[\u4e00-\u9fff]/g)?.length ?? 0
export type SpeechRole =
  'lead' | 'guest' | 'narrator' | 'silent' | 'thought' | 'guestThought' | 'off' | 'device'
export type Cue = { i: number; j: number; role: SpeechRole }

const labels = new Map<string, SpeechRole>()
for (const [role, names] of Object.entries({
  lead: ['主角', '角色一', '角色甲', '甲', 'lead', 'a', 'speaker 1'],
  guest: ['配角', '角色二', '角色乙', '乙', 'guest', 'b', 'speaker 2'],
  narrator: ['旁白', '解说', 'narrator', 'narration'],
  silent: ['动作', '画面', '静默', 'action', 'silent'],
  thought: ['心声', '内心独白', '主角心声', 'thought', 'inner voice'],
  guestThought: ['配角心声', 'guest thought'],
  off: ['画外音', 'offscreen', 'off-screen'],
  device: ['设备', 'device'],
}))
  for (const label of names) labels.set(label, role as SpeechRole)

// A label is metadata only at the beginning of a line. Preserve colons in prose.
const labelPattern = /^(?:【([^】]+)】|\[([^\]]+)\]|([^：:\n]{1,24})\s*[:：])\s*(.*)$/u
function readLabel(line: string) {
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
  language: 'zh' | 'en'
  hints?: import('./casting.ts').Hints
}

export function outputLanguage(source: string, selection: unknown) {
  if (selection === 'zh' || selection === 'en') return selection
  if (selection === 'auto') return hanCount(source) ? 'zh' : 'en'
  throw new CommerceError('invalid_language')
}

// Only consume labels in the margin. Never strip a reference to a scene in prose.
const heading =
  /^(?:scene\s*[0-9]{1,3}|场景\s*[一二三四五六七八九十百零〇\d]{1,4}|第\s*[一二三四五六七八九十百零〇\d]{1,4}\s*[场幕])(?:\s*[:：]\s*(.*)|\s*)$/i
export type ScriptPart = { i: number; j: number; body: string; role?: SpeechRole; name?: string }
export function parseScript(value: unknown, readRoles = true, parts?: ScriptPart[]) {
  if (typeof value !== 'string' || value.length > 1200) throw new CommerceError('script_length')
  const rows: { body: string; scene: number; role?: SpeechRole }[] = []
  let scene = 0,
    split = false,
    pending = false
  for (const raw of value.split(/\r\n?|\n/)) {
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
    rows.push({ body: line.replace(/\s+/g, ' '), scene })
  }
  if (pending) throw new CommerceError('empty_scene')
  // Infer two alternating script labels only in a consistent, line-based script.
  // A single headline or a sentence like "He said: ..." is never a name.
  const names = new Set<string>()
  const tagged = rows.map((row) => (readRoles ? readLabel(row.body) : undefined))
  const candidates = tagged.filter((t) => t && !t.role)
  const named =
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
  const available = (['lead', 'guest'] as const).filter((r) => !tagged.some((t) => t?.role === r))
  if (names.size > 0) {
    if (available.length < names.size) throw new CommerceError('too_many_speakers')
    for (const name of names) assigned.set(name, available[assigned.size])
  }
  rows.forEach((row, index) => {
    const tag = tagged[index]
    if (!tag) return
    row.role = tag.role ?? assigned.get(tag.name)
    if (!row.role) return
    if (!tag.value) throw new CommerceError('empty_turn')
    row.body = tag.value
  })
  const zh = rows.some((r) => hanCount(r.body) > 0)
  let units = 0
  const breaks: number[] = [],
    cues: Cue[] = []
  for (const [index, row] of rows.entries()) {
    const count = zh ? hanCount(row.body) : row.body.split(' ').length
    if (!count) throw new CommerceError('empty_scene')
    if (index && row.scene !== rows[index - 1].scene) breaks.push(units)
    if (row.role) cues.push({ i: units, j: units + count, role: row.role })
    // Keep names at the script boundary. Do not put them in TTS or subtitle cues.
    if (parts) {
      const label = tagged[index]
      parts.push({
        i: units,
        j: units + count,
        body: row.body,
        role: row.role,
        name: row.role && !label?.role ? label?.literal : undefined,
      })
    }
    units += count
  }
  const text = rows.map((row) => row.body).join(' ')
  return { text: zh ? text.replaceAll(' ', '') : text, breaks, units, zh, cues }
}
