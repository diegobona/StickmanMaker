import { CommerceError } from '../commerce/db.ts'
import { profileFor, type Catalog, type Profile } from './identities.ts'
import { withRoles, kind, type RoleLink } from './storyRoles.ts'

// Actor keys and costume keys exist only in this script. Only a verified
// portraitId may be used to load a file from the public or private library.
export function compileRoles(text: string, input: unknown, library: Catalog = []) {
  if (!Array.isArray(input) || !input.some((row) => Array.isArray(row) && row.length === 5)) {
    return {
      bound: withRoles(text, input, library),
      catalog: library,
      links: input as RoleLink[] | undefined,
    }
  }
  const invalid = (): never => {
    throw new CommerceError('invalid_roles')
  }
  if (input.length > 96) return invalid()
  const profiles = new Map<string, Profile>()
  const looks = new Map<string, string>()
  const links: RoleLink[] = []
  for (const row of input) {
    if (!Array.isArray(row) || row.length !== 5) return invalid()
    const [start, end, base, look, index] = row
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= 96 ||
      typeof base !== 'string' ||
      typeof look !== 'string' ||
      !Number.isInteger(start) ||
      !Number.isInteger(end)
    )
      return invalid()
    const actor = 'role-' + (index + 1)
    const original = profileFor(base, library)
    if (!original) return invalid()
    const previous = profiles.get(actor)
    if (previous && previous.portraitId !== base) return invalid()
    const word = text.slice(start, end)
    const name = /^[\p{L}\p{N} ·.'’-]{1,24}$/u.test(word) ? word : original.name
    if (!previous || (kind(text, start, end) === 'speaker' && !word.startsWith('@')))
      profiles.set(actor, { ...original, id: actor, portraitId: base, name })
    const link: RoleLink = [start, end, actor]
    if (look && look !== base) {
      const ref = profileFor(look, library)
      if (!ref) return invalid()
      const pair = actor + ':' + look
      const key = looks.get(pair) ?? actor + '-look-' + (looks.size + 1)
      looks.set(pair, key)
      profiles.set(key, { ...ref, id: key, portraitId: look })
      link.push(key)
    }
    links.push(link)
  }
  const catalog = [...library, ...profiles.values()]
  return { bound: withRoles(text, links, catalog), links, catalog }
}
