import { examples, type Example } from './examples.ts'

export type Film = Example & { id: string; slug: string; cover: { width: number; height: number }; linkLabel: { en:string; zh:string }; summary: { en:string; zh:string }; seconds: number; ratio: string }
const existing = (title: string) => examples.find(item => item.en === title)!
export const films: Film[] = [
  { ...existing('A Clingy Friend'), id:'twogirl', slug:'a-clingy-friend',
    cover:{ width:960, height:540 }, linkLabel:{ en:'Stickman animation', zh:'火柴人故事动画' },
    summary:{en:'A school friendship starts with a shared sketchbook. As the hallways grow darker, one girl discovers how closely her new friend has been watching her.',zh:'一段从画室开始的友谊，逐渐变成走廊里的跟踪。翻开速写本的那一刻，女孩才知道自己被注视了多久。'}, seconds:60, ratio:'16:9' },
  { ...existing('Meteorite Impact'), id:'yunshi', slug:'meteorite-impact',
    cover:{ width:960, height:1706 }, linkLabel:{ en:'Science animation', zh:'科普动画' },
    summary:{en:'A camper has a front-row seat to a 50-meter meteorite strike. Follow the flash, the crater and the shock wave in a one-minute science animation.',zh:'一名露营者在沙漠中目睹直径 50 米的陨石撞击。用一分钟看懂闪光、陨石坑和冲击波。'}, seconds:60, ratio:'9:16' },
  { id:'facebook', slug:'the-birth-of-facebook',
    cover:{ width:960, height:1706 }, linkLabel:{ en:'Animated startup story', zh:'创业故事动画' },
    summary:{en:'From a Harvard dorm to Silicon Valley, this animated retelling follows the founders of Facebook as their growing network puts friendships under pressure.',zh:'从哈佛宿舍到硅谷，用一分钟动画讲述 Facebook 创业初期的合作、争执和友情裂痕。'}, seconds:60, ratio:'9:16', zh:'Facebook 的诞生', en:'The Birth of Facebook',
    genre:{zh:'创业故事', en:'Startup story'},
    prompt:{zh:'用戏剧化场景和人物对话，讲述 Facebook 如何从哈佛宿舍走向全球，以及背后的友情与背叛。',
      en:'Tell the story of Facebook’s rise from a Harvard dorm to a global empire, using dramatic scenes and dialogue about friendship and betrayal.'} },
  { id:'btc', slug:'bitcoin-explained',
    cover:{ width:720, height:1280 }, linkLabel:{ en:'Stick figure explainer', zh:'火柴人解说' },
    summary:{en:'How does a Bitcoin transfer differ from a bank transfer? A 30-second animation uses a shared ledger to illustrate the difference.',zh:'比特币转账和银行转账有什么区别？用一本大家共同维护的账本，在 30 秒里解释两者的运作方式。'}, seconds:30, ratio:'9:16', zh:'比特币是什么', en:'Bitcoin Explained',
    genre:{zh:'金融科普', en:'Finance'},
    prompt:{zh:'用银行转账和公共账本的生动比喻，向零基础观众解释比特币的工作原理和稀缺性。',
      en:'Explain Bitcoin to beginners using bank transfers and a shared ledger. Show how it works and why its supply is limited.'} },
]

