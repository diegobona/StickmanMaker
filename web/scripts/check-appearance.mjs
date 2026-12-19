// Standalone visual and rig checks. Run from web with the local renderer dependencies installed.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import catalog from '../renderer/story/cast.json' with { type: 'json' }
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createFigure, portraitFace, idlePose, fitPose } from '../renderer/story/figure.mjs'

const load = createRequire(new URL('../renderer/package.json', import.meta.url))
const { createCanvas, GlobalFonts } = load('@napi-rs/canvas')
const frames = load('./vendor/engine/assets/poses.json')
const folder = resolve(process.argv[2] || '../verification/appearance')
await mkdir(folder, { recursive: true })
if (process.env.STICKMAN_CN_FONT) GlobalFonts.registerFromPath(process.env.STICKMAN_CN_FONT, 'Label')
const combinations = [
  ['coral', 'cap', 'bare', 'classic'],
  ['honey', 'plain', 'crop', 'hoodie', { age: 'child', hairColor: 'brown', build: 'slender' }],
  ['lagoon', 'plain', 'bun', 'coat', { age: 'senior', glasses: true, accessory: 'badge' }],
  ['denim', 'helmet', 'sweep', 'overalls', { build: 'athletic', beard: 'short' }],
  ['rose', 'plain', 'bob', 'knit', { accessory: 'headset', hairColor: 'brown' }],
  ['plum', 'plain', 'curls', 'blazer', { glasses: true, accessory: 'tie', build: 'round' }],
  ['lagoon', 'beanie', 'bare', 'classic', { glasses: true }],
  ['denim', 'plain', 'pony', 'tee', { hairColor: 'ginger', build: 'slender', accessory: 'scarf' }],
  ['coral', 'toque', 'curls', 'apron', { beard: 'moustache', build: 'round', hairColor: 'brown' }],
  ['pine', 'plain', 'sweep', 'blazer', { age: 'senior', accessory: 'bow', glasses: true, beard: 'short' }],
  ['honey', 'beanie', 'bob', 'overalls', { age: 'child', hairColor: 'gold' }],
  [
    'slate',
    'plain',
    'curls',
    'hoodie',
    { hairColor: 'brown', accessory: 'headset', glasses: true, build: 'athletic' },
  ],
]
export const models = combinations.map(([color, hat, hair, outfit, extra]) => ({
  color,
  hat,
  hair,
  outfit,
  glasses: false,
  ...extra,
}))
const sheet = createCanvas(1632, 1032),
  ctx = sheet.getContext('2d')
const gestures = [
  'wave',
  'think',
  'shrug',
  'listen-nod',
  'head-shake',
  'cheer',
  'thumbs-up',
  'proud-chest',
  'stop-hand',
  'open-arms-welcome',
  'nervous-fidget',
  'laugh-hard',
]
function review(frame) {
  ctx.fillStyle = '#f6f4ef'
  ctx.fillRect(0, 0, sheet.width, sheet.height)
  const fig = createFigure(ctx, catalog)
  ctx.lineJoin = ctx.lineCap = 'round'
  models.forEach((model, i) => {
    const x = 16 + 267 * (i % 6),
      y = 16 + 509 * Math.floor(i / 6)
    ctx.save()
    ctx.translate(x, y)
    ctx.fillStyle = '#fffefa'
    ctx.beginPath()
    ctx.roundRect(0, 0, 256, 492, 20)
    ctx.fill()
    ctx.fillStyle = catalog.palettes[model.color][0]
    ctx.beginPath()
    ctx.roundRect(20, 22, 22, 8, 4)
    ctx.fill()
    ctx.font = 'bold 17px sans-serif'
    ctx.fillStyle = '#48516a'
    ctx.fillText(String(i + 1).padStart(2, '0'), 51, 32)
    const size = frame === undefined ? 1.06 : 0.87
    ctx.translate(128, frame === undefined ? 446 : 417)
    ctx.scale(size, size)
    ctx.fillStyle = '#17203518'
    ctx.beginPath()
    ctx.ellipse(0, 3, 60, 8, 0, 0, 2 * Math.PI)
    ctx.fill()
    const time = (frame ?? 0) / 30
    const face = { ...portraitFace }
    const pose = idlePose()
    if (frame !== undefined) {
      // Use the same set of independent gestures in rotation, with eased entrances
      // and returns to the rest pose. No text or per-story rendering code.
      const slot = Math.floor(frame / 90),
        at = frame % 90
      const phase = Math.min(76, Math.max(0, at - 6))
      const src = frames[gestures[(i + slot * 5) % gestures.length]][phase]
      const k = Math.sin((Math.min(at, 89 - at, 11) * Math.PI) / 22) ** 2
      for (const [n, point] of src.entries())
        for (const axis of [0, 1]) pose[n][axis] += (point[axis] - pose[n][axis]) * k
      face.blink = (frame + 9 * i) % 81 < 3
      face.look += 0.32 * Math.sin(time * 2 + i)
      face.tilt = 0.055 * Math.sin(time * 2 + i) * k
    }
    fig.drawActor(model, pose, 'smile', { freeArms: true }, face, time)
    ctx.restore()
  })
}
review()
await writeFile(resolve(folder, 'lineup.png'), sheet.toBuffer('image/png'))
const probe = createCanvas(224, 400),
  c = probe.getContext('2d'),
  stage = createFigure(c, catalog)
c.lineJoin = c.lineCap = 'round'
const digest = () => createHash('sha256').update(probe.data()).digest('hex')
const preview = (role) => {
  stage.preview(role)
  return digest()
}
const first = models.map(preview)
assert.equal(new Set(first).size, models.length)
const unadorned = { hat: 'plain', color: 'coral', glasses: false }
for (const [name, options] of Object.entries(catalog.features)) {
  const base = { ...unadorned, hair: 'sweep', outfit: 'tee' }
  const ids = Object.keys(options).map((v) => preview({ ...base, [name]: v }))
  // Auto hair color and accessories can coincide with an explicit default.
  const expected = Object.keys(options).length - Number(['hairColor', 'accessory'].includes(name))
  assert.equal(new Set(ids).size, expected, name)
}
for (const role of ['lead', 'guest']) {
  const p = catalog.defaults[role]
  assert.equal(
    preview(p),
    preview({
      ...p,
      ...Object.fromEntries(Object.entries(catalog.features).map(([k, v]) => [k, Object.keys(v)[0]])),
    }),
  )
}
let count = 0
for (const seq of Object.values(frames)) {
  for (const [i, model] of models.entries()) {
    for (const f of [0, 16, 37, 55, 76]) {
      const pose = structuredClone(seq[f])
      for (const joint of pose) Object.freeze(joint)
      Object.freeze(pose)
      const fitted = fitPose(model, pose)
      for (const k of [4, 6, 8, 10]) assert.deepEqual(fitted[k], pose[k])
      assert.deepEqual(fitPose(model, pose, { seated: true })[1], pose[1])
      c.save()
      c.translate(112, 365)
      c.scale(i % 2 ? -0.7 : 0.7, 0.7)
      stage.drawActor(
        model,
        pose,
        'smile',
        { behind: f === 37 },
        { ...portraitFace, open: f === 16 ? 8 : 0, blink: f === 55 },
        f / 30,
      )
      c.restore()
      count++
    }
  }
}
assert.deepEqual(models.map(preview), first)
console.log(
  'PASS',
  Object.keys(frames).length,
  'actions',
  models.length,
  'looks',
  count,
  'frozen poses, previews stable after reordering',
)

if (process.argv.includes('--motion')) {
  const ff = spawn(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'error',
      '-y',
      '-f',
      'rawvideo',
      '-pixel_format',
      'rgba',
      '-video_size',
      '1632x1032',
      '-framerate',
      '30',
      '-i',
      'pipe:0',
      '-an',
      '-c:v',
      'libx264',
      '-crf',
      '17',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      resolve(folder, 'motion.mp4'),
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  )
  const done = once(ff, 'close')
  try {
    for (let frame = 0; frame < 270; frame++) {
      review(frame)
      if (frame === 37) await writeFile(resolve(folder, 'gesture.png'), sheet.toBuffer('image/png'))
      if (!ff.stdin.write(Buffer.from(sheet.data()))) await once(ff.stdin, 'drain')
    }
  } finally {
    ff.stdin.end()
  }
  assert.equal((await done)[0], 0)
}
