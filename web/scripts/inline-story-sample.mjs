export const personal = {
  id: 'p1234567890abcdef',
  name: '夜场造型',
  en: '夜场造型',
  voice: '',
  design: 'ponytail and a midnight blue jacket',
  origin: 'upload',
  archived: false,
}
export const script = [
  '旁白：剧团回到小镇，露天舞台还没有搭好，第一排已经坐满了观众。',
  '鼓手：这次我想听一听台下的声音。',
  '动作：场务拉开侧幕，一束追光打在舞台正中。',
  '鼓手：能请你们一起打个节拍吗？',
  '旁白：前排的孩子拍起手来，后排也有人跟着拍手，节奏越来越整齐。',
  '鼓手：好了，这首歌就交给你们了。',
  '动作：幕布缓缓落下，全场的掌声还在继续。',
].join('\n')
export const model = {
  roles: [
    {
      name: '鼓手',
      mentions: [
        [2, '鼓手'],
        [4, '鼓手'],
        [6, '鼓手'],
      ],
    },
  ],
  uncertain: [],
  background: '小镇的露天剧场，黄昏。',
}
