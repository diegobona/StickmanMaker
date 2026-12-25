import { kind, type StoryRoles } from './storyRoles.ts'

const key = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim()
// A reference alone is not evidence of a name. Avoid partial matches such as
// "he" in "teacher", while allowing names inside unspaced scripts.
const word = /[\p{L}\p{M}\p{N}]/u
const unspaced = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}]/u
const pronoun = /^(?:he|she|his|her|hers|him|they|them|theirs?|it|its|i|me|my|mine|we|our|us|you|your|himself|herself|themselves|我|你|您|他|她|它|牠|祂|咱|俺|自己)(?:们|們)?(?:的)?$/iu

function inDescription(description: string, name: string) {
  if (unspaced.test(name)) return description.includes(name)
  for (let i = description.indexOf(name); i >= 0; i = description.indexOf(name, i + 1)) {
    if (!word.test(description[i - 1] ?? '') && !word.test(description[i + name.length] ?? '')) return true
  }
  return false
}

export type CastLabel = { name: string; detail?: string }

// Only use confirmed mentions of this actor. Keep the writer's description
// and the original group indices intact for editing, revisions and production.
export function castNames(script: string, roles: StoryRoles, fallback: string): CastLabel[] {
  const names = roles.groups.map(({ name }, index) => {
    const description = key(name)
    let explicitName: string | undefined
    const candidates = new Map<string, { text: string; speaker: boolean; count: number }>()
    for (const h of roles.hits) {
      if (h.group !== index) continue
      const text = script.slice(h.start, h.end).trim()
      if (h.manual) {
        // An explicit @name may be the only reference. Never derive it from
        // the selected portrait, which the user can change independently.
        if (/^[@＠].+/u.test(text)) explicitName ??= text.slice(1)
        continue
      }
      const normalized = key(text)
      if (!normalized || pronoun.test(normalized) || !word.test(normalized)) continue
      const speaker = kind(script, h.start, h.end) === 'speaker'
      if (!speaker && !inDescription(description, normalized)) continue
      const prev = candidates.get(normalized)
      candidates.set(normalized, {
        text: speaker ? text : prev?.text ?? text,
        speaker: speaker || !!prev?.speaker,
        count: (prev?.count ?? 0) + 1,
      })
    }
    const best = [...candidates.values()].sort((a, b) =>
      Number(b.speaker) - Number(a.speaker) || b.count - a.count || a.text.length - b.text.length
    )[0]
    return best?.text ?? explicitName ?? (pronoun.test(description) ? fallback : name)
  })
  // Identical labels are not necessarily the same person.
  const keys = names.map(key)
  return names.map((name, i) => {
    const same = keys.filter(k => k === keys[i]).length > 1
    if (!same) return { name }
    const description = roles.groups[i].name
    const distinct = key(description) !== keys[i] && !pronoun.test(description) &&
      !roles.groups.some((g, j) => i !== j && keys[i] === keys[j] && key(g.name) === key(description))
    if (distinct) return { name, detail: description }
    const number = keys.slice(0, i + 1).filter(k => k === keys[i]).length
    return { name: name + ' ' + number }
  })
}
