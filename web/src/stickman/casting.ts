import catalog from '../../renderer/story/cast.json' with { type: 'json' }
import { CommerceError } from '../commerce/db.ts'
import { character, type Cast, type Character } from './cast.ts'
import { parseScript, hanCount, type ScriptPart } from './script.ts'
import type { IdentityPlan } from './identities.ts'
import { readTraits, people } from './wardrobe.ts'

const slots = ['lead', 'guest'] as const
type Slot = (typeof slots)[number]
const keys = ['lead', 'guest', 'voice', 'guestVoice'] as const
export type Locks = Partial<Record<(typeof keys)[number], boolean>>
export type Edits = Partial<Pick<Cast, (typeof keys)[number]>>
type Hint = Partial<Character> & { voice?: string }
export type Hints = Partial<Record<Slot, Hint>>
type Anchor = { i: number; j: number; role: Slot }
export type Selection = { spec: Cast; locks: Locks; bindings: Anchor[]; identities?: IdentityPlan }
const voices = Object.keys(catalog.voices)

// Accept only per-film appearance/voice values. The server keeps control of
// actor bindings, speaker spans, default versions and cast membership.
export function readEdits(value: unknown): Edits {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new CommerceError('invalid_character')
  const edits: Edits = {}
  for (const [key, v] of Object.entries(value)) {
    if (key === 'lead' || key === 'guest') edits[key] = character(v)
    else if ((key === 'voice' || key === 'guestVoice') && typeof v === 'string' && voices.includes(v))
      edits[key] = v
    else throw new CommerceError('invalid_character')
  }
  if (edits.voice && edits.voice === edits.guestVoice) throw new CommerceError('invalid_character')
  return edits
}

export function keepLocked(edits: Edits = {}, locks: Locks = {}): Edits {
  return Object.fromEntries(Object.entries(edits).filter(([k]) => locks[k as keyof Locks]))
}

export function alternateLook(current: Character, other?: Character): Character {
  function next(values: string[], before: string) {
    return values[(values.indexOf(before) + 1) % values.length]
  }
  // Keep age and occupational cues, including any headgear. Change the
  // silhouette as well as the palette so the variation reads at phone size.
  const colors = Object.keys(catalog.palettes).filter((v) => v !== other?.color)
  const hair = Object.keys(catalog.features.hair).filter((v) => v !== 'bare' && v !== other?.hair)
  return {
    ...current,
    color: next(colors, current.color),
    hair: next(hair, current.hair ?? 'bare'),
    build: next(Object.keys(catalog.features.build), current.build ?? 'regular'),
  }
}
const options: Record<string, string[]> = {
  hat: catalog.hats,
  color: Object.keys(catalog.palettes),
  voice: voices,
  ...Object.fromEntries(Object.entries(catalog.features).map(([k, v]) => [k, Object.keys(v)])),
}
export const castingInstructions =
  'Alongside script return optional "cast" with lead and only a visible guest if present. Align with the role labels, including silent actions. Never cast the narrator, an audience, a device or a mentioned person. Each role is an object with glasses (boolean) and choices from ' +
  JSON.stringify(options) +
  '. Pick distinct coherent appearances and voices, af_ female or am_ male where specified. No names, descriptions, prose or extra fields. Never put visual notes in spoken text.'

// Only known enum values can reach a character revision. A malformed optional
// suggestion must not discard a usable script or register a phantom guest.
export function readHints(raw: unknown): Hints | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return
  const result: Hints = {}
  for (const role of slots) {
    const row = (raw as Record<string, unknown>)[role]
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue
    const fields = Object.entries(row).filter(([k, v]) =>
      k === 'glasses'
        ? typeof v === 'boolean'
        : Object.hasOwn(options, k) && typeof v === 'string' && options[k].includes(v),
    )
    if (fields.length) result[role] = Object.fromEntries(fields)
  }
  return result.lead || result.guest ? result : undefined
}
export function readLocks(raw: unknown): Locks {
  if (
    !raw ||
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    Object.entries(raw).some(([k, v]) => !keys.some((key) => key === k) || typeof v !== 'boolean')
  )
    throw new CommerceError('invalid_character')
  return Object.fromEntries(keys.filter((k) => (raw as Locks)[k] === true).map((k) => [k, true]))
}

function signals(source: string, hints: Hints, custom:import('./identities.ts').Catalog,fast:boolean) {
  const parts: ScriptPart[] = []
  const { zh, identities } = parseScript(source, true, parts,custom,fast)
  const aliases = new Map<string, Slot>()
  const seen = new Set<Slot>()
  const traits: Record<Slot, ReturnType<typeof readTraits>> = { lead: {}, guest: {} }
  const bindings: Anchor[] = []
  const record = (slot: Slot, words: string) => {
    seen.add(slot)
    // Initial costume wins over later wardrobe changes, which belong to props.
    traits[slot] = { ...readTraits(words), ...traits[slot] }
  }
  for (const { name, role, body } of parts) {
    const slot = role === 'thought' ? 'lead' : role === 'guestThought' ? 'guest' : role
    if (slot !== 'lead' && slot !== 'guest') continue
    if (name) aliases.set(name.toLowerCase(), slot)
    record(slot, name ?? '')
    const intro = body.match(
      /^(?:我是(?:一名|一个|一位)?|i(?: am|'m) (?:an? |the )?)([^。！？，.!?,]{1,40})/i,
    )
    if (
      intro?.[1].match(people) &&
      !/\b(?:in (?:a|the|my) (?:story|dream|book|play)|pretending|playing the part of)\b|扮演|故事里|梦里/i.test(
        intro[1],
      )
    )
      record(slot, intro[1])
  }
  const visible = parts.filter((p) => !p.role || p.role === 'narrator' || p.role === 'silent')
  // Mask whole quotes before splitting clauses, preserving the native clock
  // (English words / Mandarin glyphs) and the end of each quoted passage.
  const unquote = (s: string) =>
    s.replace(/“[^”]*”|"[^"]*"|‘[^’]*’/gu, (q) =>
      zh
        ? '零'.repeat(hanCount(q)) + '。'
        : q
            .split(' ')
            .map(() => '_')
            .join(' ') + '.',
    )
  const prose = visible
    .map((p) => unquote(p.body))
    .join(' ')
    .toLowerCase()
  // Addressing the audience in the plural does not introduce another actor.
  const first = /\bi\b|(?:^|[。！？，、；\s])我(?!们|的)/.test(prose)
  if (first) aliases.set(zh ? '我' : 'i', 'lead')
  let last: Slot = 'lead'
  let pair =
    /(?:两人|二人|他俩|她俩|我们俩|你们俩|互相|彼此|另一位)|\b(?:both of us|each other|the two of|one another)\b/i.test(
      prose,
    )
  const linked =
    /\b(?:hands?|gives?|passes?|sends?|offers?|shows?)\b.{0,28}\b(?:me|him|her|you|them)\b|(?:递|交|送|还|传|给).{0,5}(?:我(?!们)|他|她|你)/
  if (linked.test(prose)) pair = true
  if (parts.some((p) => !p.role && /(?:[”"’]\s*[“"‘])/.test(p.body))) pair = true

  function resolve(name: string, description = name) {
    const known = aliases.get(name)
    if (known) return known
    const assigned = new Set(aliases.values())
    const free = slots.filter((s) => !assigned.has(s))
    const evidence = readTraits(description)
    const score = (s: Slot) =>
      Number(!!evidence.tone && evidence.tone === hints[s]?.voice?.[1]) +
      Number(!!evidence.age && evidence.age === hints[s]?.age) +
      Number(!!evidence.outfit && evidence.outfit === hints[s]?.outfit)
    const slot = free.sort((a, b) => score(b) - score(a))[0]
    if (slot) aliases.set(name, slot)
    return slot
  }
  for (const part of visible) {
    let i = part.i
    const masked = unquote(part.body)
    const chunks = zh ? masked.match(/[^。！？；，]+[。！？；，]*/gu) : masked.split(/(?<=[,.!?;])\s+/)
    for (const chunk of chunks ?? []) {
      const start = i
      i += zh ? hanCount(chunk) : chunk.split(' ').length
      const text = chunk.toLowerCase().trim()
      if (!text || i <= start) continue
      // A reaction cut to the audience must never recast a speaking part.
      // An explicitly named speaker still takes priority over these cues.
      if (
        /\b(?:in|from|among) (?:the )?(?:front row|spectators|audience|crowd|stands|back row)\b|\b(?:spectator|onlooker|bystander)\b|观众席|围观者|人群中|前排/.test(
          text,
        ) &&
        ![...aliases.keys()].some((k) => text.startsWith(k)) &&
        !/\b(?:lead|guest)\b|主角|配角/.test(text)
      )
        continue
      const names = [...text.matchAll(people)].filter((m, n, all) => {
        if (/(?:is not (?:a |an )?|not (?:a |an )?|不是(?:一名|一个)?)$/.test(text.slice(0, m.index)))
          return false
        // Adjacent Chinese titles belong to one subject. A hat is not a chef.
        if (zh && n > 0 && all[n - 1].index! + all[n - 1][0].length === m.index) return false
        return !/^(帽|服|装|证)/.test(text.slice(m.index! + m[0].length))
      })
      const pronoun = text.match(
        /^(?:(?:then|but|and|now|later|so) )?(i|he|she|you)\b|^(?:然后|接着|可是|随后)?(我(?!们|的)|他(?!们)|她(?!们)|你(?!们))/,
      )
      const self = pronoun?.[1] ?? pronoun?.[2]
      let subject: Slot | undefined
      const explicit = text.match(
        /^(?:(?:while|as|then|and|but) )?(?:the )?(lead|guest)\b|^(?:这时|而|随后|接着)?(主角|配角)/,
      )
      if (explicit) {
        subject = explicit[1] === 'guest' || explicit[2] === '配角' ? 'guest' : 'lead'
        record(subject, text)
      }
      if (self) {
        if (self === 'i' || self === '我') subject = 'lead'
        else if (self === 'you' || self === '你') subject = first ? 'guest' : 'lead'
        else {
          const tone = readTraits(self).tone
          const matching = slots.filter((s) => (traits[s].tone ?? hints[s]?.voice?.[1]) === tone)
          subject = matching.length === 1 ? matching[0] : first ? 'guest' : last
          if (traits[subject].tone && traits[subject].tone !== tone)
            subject = subject === 'lead' ? 'guest' : 'lead'
        }
      }
      const alias = [...aliases.keys()].find(
        (k) => text.startsWith(k) && (zh || !/[a-z]/.test(text[k.length] ?? '')),
      )
      if (alias) subject = aliases.get(alias)
      // Recognise recurring names in plain prose only with a subject cue.
      // A capitalised object or a heading alone does not establish a person.
      const proper = zh
        ? chunk.match(
            /^([小阿老][\u4e00-\u9fff])(?=穿|戴|拿|走|站|坐|说|问|答|递|笑|举|低头|跑|推|拉|看|转|打开|伸)/,
          )?.[1]
        : chunk.match(
            /^([A-Z][a-z]{1,15}) (?=wears|walks|sits|stands|looks|says|asks|answers|replies|smiles|lifts|picks|hands|gives|opens|holds|puts|turns|waves)/,
          )?.[1]
      if (
        !subject &&
        proper &&
        !proper.match(people) &&
        !/^(it|this|that|then|now|someone|nobody|everyone)$/i.test(proper)
      )
        subject = resolve(proper.toLowerCase(), text)
      if (
        !subject &&
        !names.length &&
        /^(?:(?:an?|the) (?:elderly|young|retired|slender|bald|bearded|silver.haired)\b|(?:一位|一名|一个)(?:戴|穿|年迈|年轻|留着|瘦小))/.test(
          text,
        )
      ) {
        subject = last
        record(subject, text)
      }
      if (subject) record(subject, self ?? '')
      const joint =
        names.length > 1 &&
        /^(?:和|与|跟|以及| and (?:a |an |the )?)$/.test(
          text.slice(names[0].index! + names[0][0].length, names[1].index),
        )
      for (const [n, m] of names.entries()) {
        const name = m[0],
          prefix = text.slice(0, m.index)
        const describesSelf =
          subject && /(?:我是|她是|他是|i am |i'm |he is |she is )(?:a |an |一名|一个)?$/.test(prefix)
        const start = n ? m.index! : 0
        const end = names[n + 1]?.index ?? text.length
        const description = text.slice(start, end)
        const slot = describesSelf ? subject : resolve(name, description)
        if (!slot) continue
        if (
          !subject &&
          n === 0 &&
          !/(?:\b(?:at|to|from|by|for|with) (?:a |an |the )?|给|向|看见|对着)$/.test(prefix)
        )
          subject = slot
        record(slot, description)
      }
      if (!subject && /(?:\b(?:he|she|we|they|us)\b|我们|他们|她们)/.test(text) && !pair && seen.size < 2)
        subject = 'lead'
      // Clothing state can occur after a comma. Do not mistake bare hands,
      // floors or an audience's dialogue for the actor's wardrobe.
      if (
        /^(?:bare|undressed)(?: and |[,.! ]*$)|\b(?:wearing nothing|in (?:his|her|their) underwear|without (?:any |his |her |their )?clothes)\b|只穿着?短裤|没穿衣服/.test(
          text,
        ) &&
        !/\b(?:not|never|no longer)\b|并非|不是/.test(text)
      ) {
        const owner = subject ?? last
        Object.assign(traits[owner], { outfit: 'shorts', accessory: 'none' })
      }
      if (subject && !joint) {
        if (
          !names.length &&
          /(?:\b(?:wears?|wearing|dressed|has|with|takes off|removes?)\b|戴|穿|头发|摘下)/.test(text)
        )
          record(subject, text)
        bindings.push({ i: start, j: i, role: subject })
        last = subject
      }
    }
  }
  return { traits, bindings, identities, pair: pair || seen.has('guest') }
}

function look(slot: Slot, traits: ReturnType<typeof readTraits>, hint: Hint = {}): Character {
  const { tone, ...explicit } = traits
  const { voice: _, ...suggestion } = hint
  const primary = slot === 'lead'
  const age = explicit.age ?? hint.age ?? 'adult'
  const base: Character = {
    age,
    hat: 'plain',
    glasses: false,
    color: primary ? 'coral' : 'lagoon',
    outfit: age === 'child' ? 'hoodie' : age === 'senior' ? 'knit' : primary ? 'tee' : 'hoodie',
    hair: age === 'senior' ? 'sweep' : primary ? 'crop' : 'curls',
  }
  return { ...base, ...suggestion, ...explicit }
}

export function defaultVoices(saved: Cast) {
  return {
    voice: saved.voice,
    guestVoice: saved.guestVoice ?? (saved.voice.startsWith('af_') ? 'am_michael' : 'af_heart'),
  }
}

// A pure function shared with the confirmation step. No per-shot or random
// choices: a request's saved version and lock set fully determine the result.
export function castScript(
  source: string,
  saved: Cast,
  locks: Locks,
  hints: Hints = {},
  narrator = 'auto',
  edits: Edits = {},
  custom:import('./identities.ts').Catalog=[],
  fast=false,
): Selection {
  const { traits, bindings, pair, identities } = signals(source, hints,custom,fast)
  const profile = (role: Slot) => identities?.roster.find(p => p.slot === role)
  // Resolve the original pair first. Editing one role should not undo a
  // palette correction already shown on the other role.
  const preset = { lead: locks.lead && !edits.lead, guest: locks.guest && !edits.guest }
  const lead = preset.lead ? saved.lead : look('lead', traits.lead, hints.lead)
  const attire: Hint =
    lead.hat === 'crown' && !traits.guest.outfit && !hints.guest?.outfit
      ? { outfit: 'blazer', accessory: 'bow' }
      : {}
  const guest = preset.guest ? saved.guest : look('guest', traits.guest, { ...attire, ...hints.guest })
  if (lead.color === guest.color && !(preset.lead && preset.guest)) {
    const role = preset.guest || (!preset.lead && traits.guest.color && !traits.lead.color) ? 'lead' : 'guest'
    if (!traits[role].color && !preset[role]) {
      const other = lead.color === 'lagoon' ? 'coral' : 'lagoon'
      if (role === 'guest') guest.color = other
      else lead.color = other
    }
  }
  const defaults = defaultVoices(saved)
  const rank = (role: Slot) => (profile(role) ? 3 : traits[role].tone ? 2 : hints[role]?.voice ? 1 : 0)
  function choose(role: Slot, other?: string) {
    const { tone, age } = traits[role]
    const family = tone ?? hints[role]?.voice?.[1] ?? (role === 'lead' ? 'f' : 'm')
    const preferred =
      family === 'm'
        ? age === 'senior'
          ? 'am_echo'
          : 'am_michael'
        : age === 'child'
          ? 'af_bella'
          : 'af_heart'
    const available = voices.filter((v) => v !== other && v !== narrator)
    const preferredId = profile(role)?.voice
    if (preferredId) return available.find(v => v === preferredId) ??
      available.find(v => v[1] === preferredId[1]) ?? available[0]
    const byTone = available.filter((v) => v[1] === family)
    return (
      byTone.find((v) => v === hints[role]?.voice) ??
      byTone.find((v) => v === preferred) ??
      byTone[0] ??
      available[0]
    )
  }
  // Keep the other actor's automatic choice unless an override now owns it.
  const [first, second] = [...slots].sort((a, b) => rank(b) - rank(a))
  const auto: Record<Slot, string> = { lead: '', guest: '' }
  auto[first] = choose(first)
  auto[second] = choose(second, auto[first])
  const fixedLead = edits.voice ?? (locks.voice ? defaults.voice : undefined)
  const fixedGuest = edits.guestVoice ?? (locks.guestVoice ? defaults.guestVoice : undefined)
  if (fixedLead && fixedLead === fixedGuest) throw new CommerceError('invalid_character')
  const voice = fixedLead ?? (auto.lead === fixedGuest ? choose('lead', fixedGuest) : auto.lead)
  const guestVoice = fixedGuest ?? (auto.guest === voice ? choose('guest', voice) : auto.guest)
  for (const p of identities?.roster ?? []) {
    if (p.slot) p.voice = p.slot === 'lead' ? voice : guestVoice
  }
  if(fast&&identities){
    // Select voices once per film. Dialogue, thoughts and offscreen speech
    // use the same profile. Reuse a voice only when the pool is exhausted.
    const speaking = new Set(identities.spans.map(s => s.speakerId).filter(Boolean))
    const assigned = [voice, guestVoice, narrator]
    const others = identities.roster.filter(p => !p.slot && speaking.has(p.id))
    for (const p of others.sort((a,b) => a.id.localeCompare(b.id))) {
      // Personal portraits have no voice preset. Balance reused voices too.
      const load = (v: string) => assigned.filter(used => used === v).length
      const least = Math.min(...voices.map(load))
      const spare = voices.filter(v => load(v) === least)
      p.voice = spare.find(v => v === p.voice) ?? spare.find(v => v[1] === p.voice[1]) ?? spare[0]
      assigned.push(p.voice)
    }
  }
  return {
    ...(identities ? { identities } : {}),
    locks,
    bindings,
    spec: {
      lead: edits.lead ?? lead,
      guest: edits.guest ?? guest,
      voice,
      guestVoice,
      dialogue: !!profile('guest') || pair || !!hints.guest || !!(preset.guest && saved.dialogue),
    },
  }
}
