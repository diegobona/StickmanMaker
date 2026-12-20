const { createCanvas, GlobalFonts } = require('@napi-rs/canvas')
const fs = require('node:fs')
const plan = JSON.parse(fs.readFileSync('timeline.json', 'utf8'))
const zh = plan.language === 'zh'
const font = zh
  ? process.env.STICKMAN_CN_FONT || '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
  : __dirname + '/../vendor/engine/assets/Poppins-ExtraBold.ttf'
if (!GlobalFonts.registerFromPath(font, 'Caption')) throw Error('Missing font')
const canvas = createCanvas(1080, 196),
  ctx = canvas.getContext('2d')
const events = new Map([
  [0, 'blank.png'],
  [plan.seconds * 30, 'blank.png'],
])
const write = (name) => fs.writeFileSync(name, canvas.toBuffer('image/png'))
write('blank.png')
for (const { i, j, b } of plan.captions) {
  const words = plan.words.slice(i, j).map((m) => m.word)
  const full = words.join(zh ? '' : ' ')
  ctx.font = '70px Caption'
  const scale = Math.min(1, 920 / Math.max(1, ctx.measureText(full).width))
  for (let k = i; k < j; k++) {
    ctx.clearRect(0, 0, 1080, 196)
    ctx.save()
    ctx.translate(540, 0)
    ctx.scale(scale, 1)
    const width = ctx.measureText(full).width
    ctx.fillStyle = 'rgba(12,24,42,.91)'
    ctx.beginPath()
    ctx.roundRect(-width / 2 - 38, 34, width + 76, 128, 38)
    ctx.fill()
    ctx.textBaseline = 'middle'
    let x = -width / 2
    words.forEach((word, n) => {
      ctx.fillStyle = n + i === k ? '#ffd75c' : 'white'
      ctx.fillText(word, x, 98)
      x += ctx.measureText(word + (zh ? '' : ' ')).width
    })
    ctx.restore()
    const name = 'cap-' + k + '.png'
    write(name)
    events.set(Math.round(plan.words[k].a * 30), name)
  }
  events.set(Math.round(b * 30), 'blank.png')
}
const times = [...events.keys()].sort((a, b) => a - b)
fs.writeFileSync(
  'subtitles.txt',
  times
    .map(
      (t, i) =>
        'file ' +
        events.get(t) +
        '\n' +
        (t < plan.seconds * 30 ? 'duration ' + ((times[i + 1] - t) / 30).toFixed(7) + '\n' : ''),
    )
    .join(''),
)
