import { examples, type Example } from './examples.ts'

export type Film = Example & {
  id: string; slug: string; cover: { width: number; height: number }; linkLabel: { en:string; zh:string }
  summary: { en:string; zh:string }; seconds: number; ratio: string; uploadDate?: string; noDialogue?: boolean
}
const existing = (title: string) => examples.find(item => item.en === title)!
export const films: Film[] = [
  { id:'truce', slug:'the-christmas-truce-of-1914',
    cover:{ width:960, height:540 }, linkLabel:{ en:'Historical animation', zh:'历史故事动画' },
    summary:{en:'On Christmas Eve in 1914, a carol drifts across the Western Front. In this historical drama, two soldiers step out of opposing trenches and meet in the snow.',zh:'1914 年的平安夜，歌声越过西线战壕。两名分属敌对阵营的士兵走进雪地，在短暂的休战中结下友谊。'},
    seconds:180, ratio:'16:9', uploadDate:'2026-12-26', zh:'1914 年圣诞休战', en:'The Christmas Truce of 1914',
    genre:{zh:'历史', en:'History'},
    prompt:{en:'Tell the story of the 1914 Christmas Truce through two fictional soldiers, Wilhelm, a German teacher, and Arthur, a British farmhand. Open on the Western Front on Christmas Eve. A carol crosses the trenches. Follow the soldiers into no man’s land as they share a photograph, a carved wooden horse and a game of football. End at dawn with a promise neither knows how to keep. Use restrained narration, brief dialogue and quiet pauses.',
      zh:'通过两名虚构士兵的相遇，讲述 1914 年的圣诞休战。德国教师威廉和英国农场工人亚瑟分别驻守在西线的两条战壕里。平安夜，歌声越过战壕。跟随他们走进无人地带，展示一张家人的照片、一匹手刻的小木马和一场足球赛。黎明时，两人许下一个谁也不知道该如何兑现的承诺。用克制的旁白、简短的对话和适当的留白讲述这个故事。'} },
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
    summary:{en:'Alice can copy a photo of her coffee. Can she spend the same bitcoin twice? Follow her payment from Bob’s café to Bitcoin’s shared ledger.',zh:'爱丽丝用手机买了杯咖啡，随手拍了张照。照片能复制，刚花掉的比特币也能再花一次吗？从鲍勃的咖啡店到比特币的共享账本，跟着这笔付款找答案。'}, seconds:90, ratio:'9:16', uploadDate:'2026-12-26', zh:'比特币是什么', en:'Bitcoin Explained',
    genre:{zh:'金融科普', en:'Finance'},
    prompt:{zh:'用银行转账和公共账本的生动比喻，向零基础观众解释比特币的工作原理和稀缺性。',
      en:'Explain Bitcoin to beginners using bank transfers and a shared ledger. Show how it works and why its supply is limited.'} },
  { ...existing('Me vs. Future Me'), id:'futurecafe', slug:'me-vs-future-me',
    cover:{ width:960, height:1706 }, linkLabel:{ en:'Heartwarming dialogue', zh:'温情对话动画' },
    summary:{en:'A café meeting with your future self turns into funny advice for tonight—and a surprisingly heartfelt ending.',zh:'在咖啡馆遇见未来的自己，本以为能听到人生答案，却收到几句好笑又温暖的睡前叮嘱。'},
    seconds:60, ratio:'9:16', uploadDate:'2026-12-25',
    prompt:{en:'I meet my future self in a café. I eagerly ask about my future, but he only came to tell me to sleep earlier tonight. Funny dialogue with a heartfelt ending.',
      zh:'我在咖啡馆遇见未来的自己，迫不及待地追问未来，结果他只是来叮嘱我今晚早点睡。用搞笑对白讲一个温暖治愈的结尾。'} },
  { ...existing('First Day at the Gym'), id:'gym-vertical', slug:'first-day-at-the-gym',
    cover:{ width:720, height:1280 }, linkLabel:{ en:'Comedy animation', zh:'搞笑剧情动画' },
    summary:{en:'A confident gym newbie fakes his way through every machine—until a quiet grandma effortlessly outperforms him.',zh:'健身新手自信满满地挑战每台器械，却被一位安静的老奶奶轻松碾压。'},
    seconds:30, ratio:'9:16', uploadDate:'2026-12-26',
    prompt:{en:'A gym newbie pretends to be an expert, misuses every machine, and gets effortlessly outperformed by a grandma.',
      zh:'健身新手假装是高手，每台器械都用错，还被一位老奶奶轻松碾压。'} },
  { id:'futuretexts', slug:'texts-from-my-future-self',
    cover:{ width:960, height:540 }, linkLabel:{ en:'First-person mystery', zh:'第一人称悬疑动画' },
    summary:{en:'Nightly texts from the future save Alex from trouble—until one warning turns the mystery back on the sender.',zh:'每到夜晚，未来的短信都会帮 Alex 避开麻烦；直到一条警告让谜团反转到发信人自己身上。'},
    seconds:180, ratio:'16:9', uploadDate:'2026-12-25', zh:'来自未来的短信', en:'Texts from My Future Self',
    genre:{zh:'第一人称悬疑', en:'First-person mystery'},
    prompt:{en:'Tell a first-person mystery story. Every night, I receive texts from my future self. At first, they remind me to bring an umbrella or avoid traffic. Then they start warning me against meeting certain people. One night, I receive a chilling message: “Whatever happens, do not text your past self tonight.” Build suspense through narration, dialogue, and inner thoughts, ending with a surprising yet logical twist.',
      zh:'用第一人称讲一个悬疑故事。每晚我都会收到未来自己发来的短信。起初，它们提醒我带伞、避开堵车；后来，它们开始警告我别去见某些人。一天夜里，我收到一条令人毛骨悚然的信息：“无论发生什么，今晚都不要给过去的自己发短信。”用旁白、对白和内心独白层层铺垫，并以一个出人意料却合乎逻辑的反转收尾。'} },
  { id:'runaway-hat', slug:'the-runaway-hat', zh:'飞走的红帽子', en:'The Runaway Hat',
    seconds:30, ratio:'9:16', uploadDate:'2026-12-27', noDialogue:true,
    cover:{ width:720, height:1280 }, genre:{ zh:'无对白动作', en:'Silent action' },
    linkLabel:{ zh:'火柴人动作喜剧', en:'Stickman comedy' },
    summary:{en:'A gust of wind sends a red cap flying across the park. A stick figure vaults a bench, ducks under a branch and dives for the brim. The wind has one last trick.',
      zh:'一阵风把火柴人的红帽子吹跑了。他翻过长椅，躲开树枝，眼看就要抓住帽檐，纵身一扑……风又跟他开了个玩笑。'},
    prompt:{en:'A gust of wind blows a red cap off a stick figure’s head. He desperately chases it through a park, vaults over a bench, ducks under a tree branch, and makes a dramatic slow-motion dive. He misses and lands face down in the grass. A moment later, the cap gently floats back onto his head. Still lying face down, he gives a thumbs-up.\n\nExaggerated physical comedy, expressive reactions, and a funny ending. No dialogue, no narration, no subtitles.',
      zh:'一阵风吹走了火柴人头上的红帽子。他在公园里拼命追赶，翻过长椅，低头躲过树枝，最后用一个夸张的慢动作飞扑去抓帽子。他扑了个空，脸朝下摔在草地上。片刻后，帽子轻轻飘回他头上。他趴在地上，默默竖起了大拇指。\n\n用夸张的肢体动作和丰富的表情制造笑点。无对白、无旁白、无字幕。'} },
]

// Keep previously published watch links and their prompt actions working off the homepage.
export const watchFilms: Film[] = [
  ...films,
  { ...existing('Your Cat Interrogates You'), id:'cat', slug:'your-cat-interrogates-you',
    cover:{ width:960, height:1706 }, linkLabel:{ en:'POV comedy animation', zh:'第一人称搞笑动画' },
    summary:{en:'At 2 AM, one very guilty pet owner faces a tiny detective with a flashlight, a clock and questions about another cat.',zh:'凌晨两点，晚归的铲屎官被猫咪侦探当场审问，手电筒、时钟和另一只猫的气味都是证据。'},
    seconds:30, ratio:'9:16', uploadDate:'2026-12-25',
    prompt:{en:'POV: You come home at 2 AM. Your cat interrogates you like a detective about your late return and the smell of another cat.',
      zh:'第一人称视角：你凌晨两点才回家，猫咪像侦探一样审问你为什么晚归，还闻出了另一只猫的味道。'} },
]

