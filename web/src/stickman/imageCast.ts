import { profileFor, type Catalog } from './identities.ts'

// Labels are local to a shot. A portrait name may describe a different
// costume. Map all names of one person to the same image position.
export function imageCast(
  cast: string[],
  images: string[],
  people: Record<string, string>,
  aliases: Record<string, string> | undefined,
  catalog: Catalog,
  defaults?: Map<string, string>,
  names?: Record<string, string>,
) {
  const designs = new Map<string, string>()
  const tags = new Map<string, string>()
  const tag = (key: string, label: string) => {
    if (key) tags.set(key, tags.has(key) && tags.get(key) !== label ? '' : label)
  }
  for (const [n, role] of cast.entries()) {
    const actor = aliases?.[role] ?? role
    const label = 'Figure ' + (n + 1)
    const id = images[n]
    const design = profileFor(id, catalog)?.design ?? defaults?.get(role)
    if (!design) throw Error('video_reference')
    designs.set(role, label + ' — ' + design)
    const selected = profileFor(id, catalog)
    if (selected) {
      tag(selected.name, label)
      if (selected.en) tag(selected.en, label)
    }
    for (const [key, ref] of Object.entries(people)) {
      if ((aliases?.[key] ?? key) !== actor) continue
      const src = profileFor(ref, catalog)
      if (src) {
        tag(src.name, label)
        if (src.en) tag(src.en, label)
      }
      tag(key, label)
    }
  }
  for (const [n, role] of cast.entries()) {
    const actor = aliases?.[role] ?? role
    if (names?.[actor]) tag(names[actor], 'Figure ' + (n + 1))
  }
  const tokens = [...tags.keys()]
    .filter((k) => tags.get(k))
    .sort((a, b) => b.length - a.length)
    .map((k) => {
      const literal = k.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&')
      return /^[A-Za-z0-9 -]+$/.test(k) ? '(?<![A-Za-z0-9_])' + literal + '(?![A-Za-z0-9_])' : literal
    })
  const pattern = tokens.length ? new RegExp(tokens.join('|'), 'g') : undefined
  const neutral = (text: string) =>
    pattern
      ? text
          .replace(pattern, (k) => tags.get(k) ?? k)
          .replace(/@(Figure \d+)/g, '$1')
          .replace(/(Figure \d+)(?:\s*\1(?!\d))+/g, '$1')
      : text
  return { designs, neutral }
}
