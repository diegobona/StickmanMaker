// Versioned creative metadata. IDs match the v1 reference assets, never array indices.
const profiles = [
  ['xiaoming', '小明', 'Xiaoming', 'am_michael', 'red baseball cap and red tee with ivory hem'],
  ['xiaomei', '小美', 'Xiaomei', 'af_heart', 'dark high ponytail, pink top with ivory collar'],
  ['ajie', '阿杰', 'Ajie', 'am_echo', 'spiky black hair, blue varsity jacket'],
  ['xiaoyu', '小雨', 'Xiaoyu', 'af_bella', 'little girl, twin pigtails, yellow bows and yellow overalls'],
  ['laowang', '老王', 'Wang', 'am_echo', 'bald crown, side curls, round spectacles, sage polo'],
  ['uncle-chen', '陈叔', 'Uncle Chen', 'am_echo', 'swept silver hair, moustache, chin beard and rust vest'],
  ['grandma', '奶奶', 'Grandma', 'af_heart', 'silver bun, plum spectacles and lavender cardigan'],
  ['xiaopang', '小胖', 'Xiaopang', 'am_michael', 'round boy, dark curl and green striped tee'],
  ['boss', '老板', 'Boss', 'am_echo', 'slick hair with silver streak, charcoal suit, red tie'],
  ['teacher', '老师', 'Teacher', 'af_heart', 'chestnut bob, yellow clip, rectangular glasses, ochre vest'],
  ['doctor', '医生', 'Doctor', 'am_michael', 'short dark hair, white coat, teal stethoscope'],
  [
    'classic',
    '经典火柴人',
    'Stickman',
    'af_bella',
    'plain black line stick figure, round white head, no clothing',
  ],
].map(([id, name, en, voice, design]) => ({ id, name, en, voice, design }))
export type Profile = (typeof profiles)[number] & { traits?: 'vision' | 'manual'; portraitId?: string }
export type Slot = 'lead' | 'guest'
export type IdentityPlan = {
  appearances?: {
    profiles: Profile[]
    marks: { i: number; j: number; actor: string; image: string; changeAt?: number }[]
  }
  roster: (Profile & { slot?: Slot })[]
  spans: {
    i: number
    j: number
    speakerId?: string
    references: string[]
    entrance?: boolean
    annotation?: 'before' | 'after'
  }[]
}
export const registry = new Map<string, Profile>(profiles.map((p) => [p.id, p]))
export type Personal = Profile & { archived: boolean; origin: 'upload' | 'ai' }
export type Catalog = readonly Profile[]
export function validName(name: string) {
  return (
    /^(?:[\u4e00-\u9fff]{1,12}|[A-Za-z]{1,16})$/.test(name) &&
    !profiles.some(
      (p) => p.name === name || p.id === name.toLowerCase() || p.en.toLowerCase() === name.toLowerCase(),
    ) &&
    !/^(图片|视频|音频|主角|配角|旁白|画外音|动作|心声|lead|guest|narrator|action|offscreen)$/i.test(name)
  )
}
export function profileFor(id: string, custom: Catalog = []) {
  return registry.get(id) ?? custom.find((p) => p.id === id)
}
// Every index belongs to one immutable catalog snapshot. Never modify the public map.
function index(custom: Catalog) {
  const tokens = new Map(
    [...profiles, ...custom].flatMap(
      (p: Profile) => [...(!p.portraitId ? [[p.name.toLowerCase(), p] as const] : []), [p.id, p]] as const,
    ),
  )
  const pattern = new RegExp(
    '(?<![a-zA-Z0-9._%+-])[@＠](' +
      [...tokens.keys()]
        .sort((a, b) => b.length - a.length)
        .map((v) => v.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&'))
        .join('|') +
      ')(?![a-zA-Z0-9_])',
    'gi',
  )
  return { tokens, pattern }
}
const defaults = index([])
const cache = new WeakMap<Catalog, ReturnType<typeof index>>()
function catalog(custom: Catalog) {
  if (!custom.length) return defaults
  let current = cache.get(custom)
  if (!current) {
    current = index(custom)
    cache.set(custom, current)
  }
  return current
}
export function references(source: string, custom: Catalog = []) {
  const { tokens, pattern } = catalog(custom)
  return [...new Set([...source.matchAll(pattern)].map((m) => tokens.get(m[1].toLowerCase())!))]
}
export function replaceReferences(
  source: string,
  replace: (p: Profile, offset: number, token: string) => string,
  custom: Catalog = [],
) {
  const { tokens, pattern } = catalog(custom)
  return source.replace(pattern, (token: string, key: string, offset: number) =>
    replace(tokens.get(key.toLowerCase())!, offset, token),
  )
}
export function unknownMention(source: string, custom: Catalog = [], studio = false) {
  const rest = replaceReferences(source, () => ' ', custom)
  return /(?<![a-zA-Z0-9._%+-])[@＠]/u.test(studio ? rest.replace(/[@＠](图片|视频|音频)\d+/gu, '') : rest)
}
export function spokenNames(source: string, zh: boolean, custom: Catalog = []) {
  return replaceReferences(source, (p) => (zh ? p.name : p.en), custom)
}
export function actorLabel(label: string, custom: Catalog = []) {
  const match = /^[@＠]([^\s（(]+?)\s*(?:[（(]?(心声|画外音|thought|offscreen)[）)]?)?$/i.exec(label)
  const actor = match && catalog(custom).tokens.get(match[1].toLowerCase())
  if (!actor || !match) return
  const kind = match[2]?.toLowerCase()
  return {
    actor,
    off: kind === '画外音' || kind === 'offscreen',
    thought: kind === '心声' || kind === 'thought',
  }
}
export function languageText(source: string, custom: Catalog = []) {
  return source.replace(catalog(custom).pattern, '').replace(/[（(](?:心声|画外音)[）)]\s*[:：]/g, '')
}
