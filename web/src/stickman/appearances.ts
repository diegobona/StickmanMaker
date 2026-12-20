import { CommerceError } from '../commerce/db.ts'
import { type Catalog, type IdentityPlan, profileFor } from './identities.ts'
import { parseScript, type ScriptPart } from './script.ts'
import type { RoleLink } from './storyRoles.ts'

// Links have already been validated by withRoles. ID 3 is the enduring
// identity, ID 4 is an optional image for just this mention.
export function appearanceAliases(links: RoleLink[] = []) {
  const aliases: Record<string, string> = {}
  const actors = new Set(links.map((link) => link[2]))
  for (const [, , actor, image] of links) {
    if (!image || actor === image) continue
    if (actors.has(image) || (aliases[image] && aliases[image] !== actor))
      throw new CommerceError('guide_duplicate')
    aliases[image] = actor
  }
  return aliases
}

// A transformation is an action, not the initial pose. Scope it to the
// subject's clause, without changing the timing of other actors in the line.
function changing(body: string) {
  return /(?<!已经|早已)(?<!已)(?:换上|换下|换成|换装|穿上|套上|戴上|披上|脱掉|脱下|摘下|卸下|变身|变成)|\b(?:changes? into|put(?:s|ting)? on|tak(?:e|es|ing) off|remov(?:e|es|ing)|transform(?:s|ing)? into|slips? (?:into|out of)|dons?)\b/i.test(
    body,
  )
}

export function applyAppearances(
  ids: IdentityPlan | undefined,
  text: string,
  bound: string,
  links: RoleLink[] | undefined,
  custom: Catalog,
) {
  if (!ids || !links?.some((link) => link[3])) return
  const aliases = appearanceAliases(links)
  const profiles = Object.keys(aliases).map((id) => {
    const p = profileFor(id, custom)
    if (!p || ids.roster.some((r) => r.id === id)) throw new CommerceError('invalid_roles')
    return p
  })
  const parts: ScriptPart[] = []
  parseScript(bound, true, parts, custom, true)
  const marks: NonNullable<IdentityPlan['appearances']>['marks'] = []
  const occurrences = new Map<string, number>()
  for (const [n, [start, end, actor, image]] of links.entries()) {
    if (!Object.values(aliases).includes(actor)) continue
    const line = text.slice(0, start).split(/\r\n?|\n/).length - 1
    const part = parts.find((p) => p.line === line)
    if (!part) throw new CommerceError('invalid_roles')
    // Narration can mention a person more than once in a single long line.
    // Use the existing speech clock rather than counting raw @ labels.
    const key = line + '-' + actor
    const index = occurrences.get(key) ?? 0
    occurrences.set(key, index + 1)
    const at =
      ids.spans.filter((s) => s.annotation && s.i >= part.i && s.i < part.j && s.references.includes(actor))[
        index
      ] ?? part
    const clause = text.slice(end, links[n + 1]?.[0]).split(/[\r\n。！？；.!?;]/)[0]
    const transition = part.role === 'silent' && changing(clause)
    marks.push({ i: at.i, j: at.j, actor, image: image ?? actor, ...(transition ? { changeAt: at.j } : {}) })
  }
  ids.appearances = { profiles, marks }
}

export function looksAt(ids: IdentityPlan | undefined, i: number, j: number) {
  const looks: Record<string, string> = {}
  const mixed = new Set<string>()
  const prior = new Map<string, number>()
  const marks = ids?.appearances?.marks ?? []
  for (const m of marks) {
    const effective = m.changeAt ?? m.i
    if (effective > i || (prior.get(m.actor) ?? -1) > effective) continue
    prior.set(m.actor, effective)
    looks[m.actor] = m.image
  }
  const inherited = [...prior.keys()].filter(
    (actor) => !marks.some((m) => m.actor === actor && m.i <= i && m.j > i && !m.changeAt),
  )
  for (const m of marks) {
    const effective = m.changeAt ?? m.i
    if (effective <= i || m.i >= j) continue
    // A first entrance can introduce a new look. A later change cannot
    // overwrite the opening pose when two events share a window.
    if (!looks[m.actor]) looks[m.actor] = m.changeAt ? m.actor : m.image
    if (effective < j && looks[m.actor] !== m.image) mixed.add(m.actor)
  }
  return { looks, inherited, conflicts: mixed.size }
}
