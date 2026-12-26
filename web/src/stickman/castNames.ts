import { inDescription, kind, type StoryRoles } from './storyRoles.ts'

const key = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim()
const word = /[\p{L}\p{M}\p{N}]/u
const pronoun = /^(?:he|she|his|her|hers|him|they|them|theirs?|it|its|i|me|my|mine|we|our|us|you|your|himself|herself|themselves|我|你|您|他|她|它|牠|祂|咱|俺|自己)(?:们|們)?(?:的)?$/iu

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
