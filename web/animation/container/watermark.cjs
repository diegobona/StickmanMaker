// Prepare the overlay once in the live image. The renderer's static FFmpeg
// supports PNG overlays but has no drawtext or SVG decoder.
const {readFileSync, writeFileSync} = require('node:fs')
const {join} = require('node:path')
const {createCanvas, loadImage, GlobalFonts} = require('@napi-rs/canvas')

async function makeMark() {
  if (!GlobalFonts.registerFromPath('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 'Brand'))
    throw Error('Missing watermark font')
  const svg = readFileSync(join(__dirname, '../../public/brand/mark.svg'), 'utf8')
    .replace(/#(65e4c7|46afac|effffc|ffcc74)/gi, '#ffffff')
    .replace('width="64" height="64"', 'width="128" height="128"')
  const icon = await loadImage(Buffer.from(svg))
  const name = 'Stickman Animation Maker'
  const font = '80px Brand'
  const measure = createCanvas(1, 1).getContext('2d')
  measure.font = font
  const mark = createCanvas(Math.ceil(measure.measureText(name).width) + 180, 160)
  const ctx = mark.getContext('2d')
  ctx.font = font
  ctx.fillStyle = '#fff'
  ctx.shadowColor = 'rgba(0,0,0,0.85)'
  ctx.shadowOffsetY = 5
  ctx.shadowBlur = 8
  ctx.drawImage(icon, 16, 16)
  ctx.fillText(name, 156, 106)
  // Fade the whole mark together. Drawing semi-transparent white directly
  // over its shadow would turn the centre of the letters grey.
  ctx.shadowColor = 'transparent'
  ctx.globalCompositeOperation = 'destination-in'
  ctx.globalAlpha = 0.42
  ctx.fillRect(0, 0, mark.width, mark.height)
  writeFileSync(process.argv[2], mark.toBuffer('image/png'))
}
makeMark().catch(error => { console.error(error); process.exitCode = 1 })
