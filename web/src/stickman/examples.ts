function example(zh: string, en: string, genreZh: string, genreEn: string, promptZh: string, promptEn: string) {
  return { zh, en, genre: { zh: genreZh, en: genreEn }, prompt: { zh: promptZh, en: promptEn } }
}

export const examples = [
  example('地球停转一秒', 'If Earth Stopped Spinning', '科普解说', 'Science',
    '如果地球突然停止自转一秒，会发生什么？用幽默又震撼的方式解说。',
    'What if Earth stopped spinning for one second? Explain it with humor and awe.'),
  example('我的影子消失了', 'I Lost My Shadow', '第一人称故事', 'First-person story',
    '用第一人称讲述我弄丢了影子，却发现它在独自生活的故事。',
    'Tell a first-person story about my missing shadow living a life of its own.'),
  example('十年后的我', 'Me vs. Future Me', '双人对话', 'Dialogue',
    '我和十年后的自己在咖啡馆聊天，发现未来完全出乎意料。',
    'I meet myself ten years from now in a café. Our conversation takes an unexpected turn.'),
  example('初闯健身房', 'First Day at the Gym', '搞笑剧情', 'Comedy',
    '健身新手假装是高手，却把每台器械都用错了，笑料不断。',
    'A gym newbie pretends to be an expert and hilariously misuses every machine.'),
  example('凌晨三点的大脑', 'My Brain at 3 AM', '内心独白', 'Inner monologue',
    '我想睡觉，大脑却在回放人生中的尴尬瞬间。用搞笑的内心独白表现。',
    "I'm trying to sleep, but my brain replays every embarrassing moment. Use a funny inner monologue."),
  example('你被猫审问了', 'Your Cat Interrogates You', '第一人称视角对话', 'POV dialogue',
    '第一人称视角，一只猫坐在桌子对面，严肃地质问你为什么这么晚回家。',
    'POV: Your cat sits across the table, demanding to know why you came home so late.'),
  example('最后一片披萨', 'The Last Pizza Slice', '无对白动作剧', 'Silent action',
    '两个火柴人为最后一片披萨展开夸张的功夫对决。无对白、无旁白，纯动作喜剧。',
    'Two stick figures fight over the last pizza slice with outrageous kung fu. No dialogue or narration.'),
  example('镜子慢了半拍', 'The Mirror Is Late', '悬疑惊悚', 'Thriller',
    '一个男人发现镜中的自己总是慢半拍，直到倒影突然对他笑了。',
    "A man's reflection moves a second too late. Then it smiles at him."),
  example('拿破仑为何失败', 'Why Napoleon Lost', '历史解说', 'History',
    '用通俗幽默的方式讲述拿破仑远征俄罗斯为何惨败。',
    "Explain Napoleon's disastrous invasion of Russia with simple, witty storytelling."),
  example('爸爸的旧手机', "Dad's Old Phone", '情感治愈', 'Heartwarming',
    '整理爸爸的旧手机时，我发现了上百条他写给我却没发出的短信。',
    "I find hundreds of unsent messages to me on my father's old phone."),
  example('为什么刷不停', 'Why We Keep Scrolling', '心理学科普', 'Psychology',
    '用生动的比喻解释为什么刷短视频容易让人停不下来。',
    'Explain why short videos are so hard to stop watching using playful visual metaphors.'),
  example('最后一个人', 'The Last Human', '反转剧情', 'Plot twist',
    '世界上最后一个人独坐在房间里，突然有人敲门。设计一个出人意料的结局。',
    'The last human sits alone in a room. Someone knocks. End with a surprising twist.'),
  example('陨石撞地球', 'Meteorite Impact', '科普解说', 'Science',
    '一颗直径 50 米的陨石高速撞上地球会怎样？用幽默又震撼的方式科普。',
    'What if a 50-meter meteorite slammed into Earth? Explain the science with humor and awe.'),
  example('变味的友谊', 'A Clingy Friend', '第一人称故事', 'First-person story',
    '我和一个女孩因画画成为好友，她却开始跟踪、偷拍我。用第一人称旁白、校园场景和对话，让温馨渐渐变成窒息感。',
    'Two girls bond over drawing. Then my new friend starts following and secretly photographing me. Use first-person narration, school scenes and dialogue to turn warmth into dread.'),
]

export type Example = typeof examples[number]

export function drawExamples(previous: Example[] = []) {
  const batch: Example[] = []
  let pool = examples.filter(item => !previous.includes(item))
  while (batch.length < 3 && pool.length) {
    const pick = pool[Math.floor(Math.random() * pool.length)]
    batch.push(pick)
    pool = pool.filter(item => item.genre.en !== pick.genre.en)
  }
  return batch
}
