// New local QA material. Only loaded by offline tests.
export const names = ['站长', '乐手', '乘客', '司机', '女孩']
export const personal = {
  id: 'pabcdef0123456789',
  name: '阿音',
  en: '阿音',
  voice: '',
  design: 'saffron scarf and long braid',
  origin: 'upload',
  archived: false,
}
export const ids = ['laowang', personal.id, 'teacher', 'ajie', 'xiaoyu']
export const script = [
  '旁白：末班车快要开了，站台上还摆着一架旧钢琴。',
  '站长：这架琴明天就要搬走了。',
  '动作：乐手掀开琴盖，拍了拍身边的长凳。',
  '乐手：还有谁想弹最后一曲？',
  '乘客：我只记得开头的几个音。',
  '动作：乘客坐下，女孩踮着脚去够琴键。',
  '司机（画外音）：别急，还有两分钟呢！',
  '女孩（心声）：这个调子我听过。',
  '动作：女孩接着弹完了下半首，站长停下了手里的活。',
  '女孩：原来你也会唱这首歌呀！',
  '司机：从前我就在这里学的。',
].join('\n')
export const model = {
  script,
  background: '傍晚的露天车站，站台上有一架旧钢琴。',
  roles: names.map((name) => ({
    name,
    mentions: script.split('\n').flatMap((line, i) => (line.includes(name) ? [[i + 1, name]] : [])),
  })),
  uncertain: [],
}
export const english = [
  'Narrator: The orchestra had one last rehearsal before sunrise.',
  'Mina: Are you sure the music starts here?',
  'Action: @阿音 opens a folded note.',
  'June: Look closely. There is another page behind this one.',
  'Cam (thought): I knew the ending sounded wrong.',
  'Action: Cam turns the page and lifts a silver flute.',
  'Pat (offscreen): Can you hear me at the back?',
  'Mina: Yes, start again from the top.',
  'Cam: Ready when you are.',
  'Pat: Then let us play it together.',
].join('\n')
