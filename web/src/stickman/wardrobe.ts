import type { Character } from './cast.ts'

// Match visual attributes in the subject's own description, not every noun
// in a line of dialogue. Occupations suggest clothing only, never a gender.
type Traits = Partial<Character> & { tone?: 'f' | 'm' }
const occupations: [RegExp, Partial<Character>][] = [
  [
    /\b(?:king|queen|emperor|empress|monarch|prince|princess)\b|国王|女王|皇帝|皇后|王子|公主/,
    { hat: 'crown', color: 'plum', outfit: 'blazer' },
  ],
  [
    /\b(?:attendant|courtier|butler|steward|minister|usher)\b|侍从|大臣|管家|侍卫/,
    { outfit: 'blazer', accessory: 'bow' },
  ],
  [
    /\b(?:doctor|nurse|dentist|scientist|pharmacist|surgeon)\b|医生|大夫|护士|牙医|科学家|药剂师/,
    { outfit: 'coat', accessory: 'badge' },
  ],
  [/\b(?:chef|cook|baker)\b|厨师|面包师|烘焙师|糕点师/, { outfit: 'apron', hat: 'toque' }],
  [
    /\b(?:barista|waiter|waitress|florist|cashier|gardener|vendor|shopkeeper)\b|咖啡师|服务员|花店老板|收银员|园丁|摊主|店员/,
    { outfit: 'apron' },
  ],
  [
    /\b(?:builder|construction worker|electrician|miner|foreman)\b|建筑工人?|工地工人|电工|矿工|工头/,
    { outfit: 'overalls', hat: 'helmet' },
  ],
  [
    /\b(?:mechanic|farmer|plumber|painter|craftsman)\b|机械师|修理工|维修工|农民|农夫|水管工|油漆工|工匠/,
    { outfit: 'overalls' },
  ],
  [
    /\b(?:pilot|manager|lawyer|interviewer|candidate|applicant|boss|director|accountant|salesman)\b|飞行员|经理|律师|面试官|应聘者|老板|主管|会计|销售员/,
    { outfit: 'blazer', accessory: 'tie' },
  ],
  [
    /\b(?:teacher|professor|instructor|librarian|principal)\b|老师|教师|教授|教员|图书管理员|校长/,
    { outfit: 'blazer' },
  ],
  [
    /\b(?:employee|clerk|receptionist|engineer|assistant)\b|员工|职员|前台|工程师|助理/,
    { outfit: 'tee', accessory: 'badge' },
  ],
  [/\b(?:operator|streamer|gamer|host)\b|客服|主播|主持人/, { outfit: 'tee', accessory: 'headset' }],
  [
    /\b(?:athlete|runner|coach|player|cyclist|rider)\b|运动员|跑者|教练|球员|骑手/,
    { outfit: 'tee', build: 'athletic' },
  ],
  [/\b(?:student|pupil|classmate|teenager)\b|学生|同学|少年/, { outfit: 'hoodie' }],
]
const general =
  /(?:\b(?:woman|man|child|girl|boy|kid|lady|mother|mom|dad|father|son|daughter|brother|sister|wife|husband|grandma|grandpa|grandmother|grandfather|granddaughter|grandson|customer|client|visitor|friend|stranger|patient|passenger|neighbor|neighbour|owner|partner|coworker|colleague|artist|musician|teenager)\b|老奶奶|老爷爷|老先生|老太太|老人|奶奶|爷爷|外公|外婆|姥姥|孙女|孙子|男孩|女孩|小朋友|孩子|男生|女生|男人|女人|妈妈|母亲|爸爸|父亲|哥哥|弟弟|姐姐|妹妹|儿子|女儿|妻子|丈夫|顾客|客户|访客|朋友|陌生人|病人|乘客|邻居|店主|同事|搭档|画家|音乐家|小学生|少年)/
export const people = new RegExp([general.source, ...occupations.map(([r]) => r.source)].join('|'), 'giu')

const details: [RegExp, Partial<Character>][] = [
  [/\bcrown\b|皇冠|王冠/, { hat: 'crown' }],
  [/\b(?:shorts|boxers|underpants|swim trunks)\b|短裤|泳裤/, { outfit: 'shorts', accessory: 'none' }],
  [/\b(?:suit|blazer)\b|西装|西服/, { outfit: 'blazer' }],
  [/\b(?:sweatshirt|hoodie)\b|连帽衫|卫衣/, { outfit: 'hoodie' }],
  [/\b(?:striped (?:shirt|sweater)|jumper)\b|条纹衫|条纹毛衣/, { outfit: 'knit' }],
  [/\bt[- ]?shirt\b|短袖|体恤/, { outfit: 'tee' }],
  [/\bapron\b|围裙/, { outfit: 'apron' }],
  [/\boveralls\b|背带裤/, { outfit: 'overalls' }],
  [/\b(?:white|lab) coat\b|白大褂/, { outfit: 'coat' }],
  [/\bcap\b|棒球帽|鸭舌帽/, { hat: 'cap' }],
  [/\bbeanie\b|毛线帽/, { hat: 'beanie' }],
  [/\b(?:helmet|hard hat)\b|安全帽|头盔/, { hat: 'helmet' }],
  [/\b(?:toque|chef's hat)\b|厨师帽/, { hat: 'toque' }],
  [/\b(?:no|without a) hat\b|不戴帽|没戴帽/, { hat: 'plain' }],
  [/\b(?:glasses|spectacles|bespectacled)\b|眼镜/, { glasses: true }],
  [/\b(?:without|no) (?:his |her )?(?:glasses|spectacles)\b|(?:不戴|没戴|没有)眼镜/, { glasses: false }],
  [/\bscarf\b|围巾/, { accessory: 'scarf' }],
  [/\btie\b|领带/, { accessory: 'tie' }],
  [/\bbow tie\b|领结/, { accessory: 'bow' }],
  [/\bbadge\b|工牌/, { accessory: 'badge' }],
  [/\bheadset\b|耳麦/, { accessory: 'headset' }],
  [/\bponytail\b|马尾/, { hair: 'pony' }],
  [/\b(?:hair in a bun|hair bun)\b|发髻|盘发/, { hair: 'bun' }],
  [/\b(?:curls|curly[ -]hair(?:ed)?)\b|卷发/, { hair: 'curls' }],
  [/\b(?:bob|shoulder.length hair)\b|齐肩发/, { hair: 'bob' }],
  [/\bshort hair\b|短发/, { hair: 'crop' }],
  [/\b(?:bald|shaved head)\b|光头|秃顶/, { hair: 'bare' }],
  [/\b(?:grey|gray|silver|white)[ -]hair(?:ed)?\b|银发|白发|头发花白/, { hairColor: 'silver' }],
  [/\bblond[e]?\b|金发/, { hairColor: 'gold' }],
  [/\b(?:ginger|red)[ -]hair(?:ed)?\b|红发/, { hairColor: 'ginger' }],
  [/\bbrown[ -]hair(?:ed)?\b|棕发/, { hairColor: 'brown' }],
  [/\b(?:beard|bearded)\b|络腮胡/, { beard: 'short' }],
  [/\bmoustache\b|\bmustache\b|八字胡/, { beard: 'moustache' }],
  [/\b(?:slim|slender|thin)\b|瘦小|纤细/, { build: 'slender' }],
  [/\b(?:broad.shouldered|muscular|athletic)\b|宽肩|健壮/, { build: 'athletic' }],
  [/\b(?:round|stocky|chubby)\b|圆润|胖乎乎/, { build: 'round' }],
]
const colors: Record<string, string> = {
  red: 'coral',
  orange: 'coral',
  红: 'coral',
  橙: 'coral',
  blue: 'denim',
  蓝: 'denim',
  green: 'pine',
  绿: 'pine',
  yellow: 'honey',
  黄: 'honey',
  purple: 'plum',
  紫: 'plum',
  pink: 'rose',
  粉: 'rose',
  grey: 'slate',
  gray: 'slate',
  灰: 'slate',
  teal: 'lagoon',
  青: 'lagoon',
}

export function readTraits(words: string): Traits {
  // A carried object can have a colour and a wardrobe of its own.
  const s = words
    .toLowerCase()
    .split(
      /\b(?:sees?|finds?|reads?|holds?|hands|gives?|offers?|notices?|carries|picks? up|looks? at|says?|asks?)\b|看见|发现|拿起|递给|手里|指着|捡起|望着|把/,
    )[0]
  const subject = s.match(people)?.[0]
  const before = subject ? s.slice(0, s.indexOf(subject)) : ''
  const out: Traits = {}
  if (
    /\b(?:child|kid|girl|boy|pupil|grandson|granddaughter|schoolboy|schoolgirl)\b|小学|孩子|男孩|女孩|小朋友|儿童|孙子|孙女/.test(
      s,
    )
  )
    out.age = 'child'
  if (
    /(?:\bold |老)$/.test(before) ||
    /\b(?:elderly|grandfather|grandmother|grandma|grandpa|retired)\b|年迈|老年|老人|老爷爷|老奶奶|老先生|老太太|奶奶|爷爷|外婆|外公|姥姥|退休/.test(
      s,
    )
  )
    out.age = 'senior'
  const years = s.match(/\b(\d{1,3})[ -]years?[ -]old\b|([一二三四五六七八九十两]{1,3})岁/)
  if (years) {
    const [tens, ones] = years[2]?.replace('两', '二').split('十') ?? []
    const digit = (n: string) => '零一二三四五六七八九'.indexOf(n)
    const age = years[1]
      ? Number(years[1])
      : ones === undefined
        ? digit(tens)
        : 10 * digit(tens || '一') + digit(ones)
    if (age >= 0 && age <= 120) out.age = age < 16 ? 'child' : age >= 60 ? 'senior' : 'adult'
  }
  if (
    /\b(?:woman|she|female|lady|girl|mother|mom|sister|wife|daughter|grandmother|grandma|granddaughter)\b|女|她|奶奶|老太太|外婆|姥姥|妈妈|母亲|姐姐|妹妹|妻子/.test(
      s,
    )
  )
    out.tone = 'f'
  if (
    /\b(?:man|he|male|boy|father|dad|brother|husband|son|grandfather|grandpa|grandson)\b|男|他(?!们)|爷爷|老先生|外公|爸爸|父亲|哥哥|弟弟|丈夫|儿子|孙子/.test(
      s,
    )
  )
    out.tone = 'm'
  if (/\b(?:king|prince|emperor)\b|国王|皇帝|王子/.test(s)) out.tone = 'm'
  if (/\b(?:queen|princess|empress)\b|女王|皇后|公主/.test(s)) out.tone = 'f'
  Object.assign(out, occupations.find(([rule]) => rule.test(s))?.[1])
  if (/\b(?:king|emperor)\b|国王|皇帝/.test(s) && out.age !== 'child') out.beard = 'moustache'
  for (const [pattern, traits] of details) if (pattern.test(s)) Object.assign(out, traits)
  const color = s.match(
    /\b(red|orange|blue|green|yellow|purple|pink|grey|gray|teal) (?:hoodie|t-shirt|sweater|cap|shirt|beanie|suit|apron|coat|hat|scarf|blazer|overalls)\b|([红橙蓝绿黄紫粉灰青])色?的?(?:衣|外套|帽|棒球帽|毛线帽|安全帽|围裙|西装|短袖|卫衣|连帽衫|围巾|背带裤)/,
  )
  if (color) out.color = colors[color[1] || color[2]]
  return out
}
