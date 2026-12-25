// Versioned creative metadata. IDs match the v1 reference assets, never array indices.
const profiles = [
  [
    'classic',
    '经典火柴人',
    'Stickman',
    'af_bella',
    'plain black line stick figure, round white head, no clothing',
  ],
  ['emma', '艾玛', 'Emma', 'af_bella', 'fair skin, shoulder-length copper-auburn waves, forest-green scarf and camel coat'],
  ['jack', '杰克', 'Jack', 'am_echo', 'tanned skin, short brown hair, moustache, red work shirt and indigo overalls'],
  ['ava', '艾娃', 'Ava', 'af_heart', 'deep brown skin, round dark curly puff, purple hoodie and teal headphones'],
  ['diego', '迭戈', 'Diego', 'am_michael', 'warm tan skin, dark wavy hair, moustache, burgundy apron and cream shirt'],
  ['evelyn', '伊芙琳', 'Evelyn', 'af_heart', 'fair skin, golden-blonde bun, round spectacles, navy blazer and coral scarf'],
  ['arthur', '亚瑟', 'Arthur', 'am_echo', 'fair skin, swept silver hair, round spectacles, grey moustache, brown tweed jacket and burgundy bow tie'],
  ['clara', '克拉拉', 'Clara', 'af_bella', 'fair skin, chin-length silver bob, turquoise cardigan and lilac scarf'],
  ['marcus', '马库斯', 'Marcus', 'am_michael', 'deep brown skin, shaved head, short black beard, green striped track jacket and silver whistle'],
  ['lily', '莉莉', 'Lily', 'af_bella', 'fair skin with freckles, strawberry-blonde braids and yellow raincoat'],
  ['noah', '诺亚', 'Noah', 'am_echo', 'fair skin with freckles, tousled sandy-blond hair, sky-blue striped sweater and brown shorts'],
  ['trump', '川普', 'Donald Trump', 'am_echo', 'golden-blond swept-over hair, warm peach face, navy suit and long bright red tie'],
  ['musk', '马斯克', 'Elon Musk', 'am_michael', 'swept-up dark-brown hair, warm peach face, black casual jacket and black T-shirt'],
  ['obama', '奥巴马', 'Barack Obama', 'am_echo', 'warm brown face, short neat black hair, charcoal suit and sky-blue tie'],
  ['einstein', '爱因斯坦', 'Albert Einstein', 'am_echo', 'wild white cloud-like hair, white moustache, grey cardigan and cream shirt'],
  ['jobs', '乔布斯', 'Steve Jobs', 'am_michael', 'receding grey-black hair, round glasses, light stubble, black turtleneck and blue jeans'],
  ['biden', '拜登', 'Joe Biden', 'am_echo', 'swept white hair, warm peach face, aviator glasses, navy suit and blue tie'],
  ['messi', '梅西', 'Lionel Messi', 'am_michael', 'warm tan face, short dark hair, full dark beard, sky-blue and white striped shirt and black shorts'],
  ['ronaldo', 'C罗', 'Cristiano Ronaldo', 'am_echo', 'warm tan face, neat short dark hair, plain red shirt with green shorts'],
  ['taylor', '泰勒·斯威夫特', 'Taylor Swift', 'af_bella', 'long golden-blonde hair with straight bangs, coral-red smile, cream dress and bright red scarf'],
  ['chaplin', '卓别林', 'Charlie Chaplin', 'am_echo', 'black bowler hat, curly black fringe, tiny rectangular moustache, black tailcoat and walking cane'],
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
