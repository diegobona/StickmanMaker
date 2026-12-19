// Instrument the real canvas. Captions and punctuation are intentional.
const fs = require('node:fs')
const {createCanvas} = require((process.env.C09_APP || '/app') + '/node_modules/@napi-rs/canvas')
const ctx = Object.getPrototypeOf(createCanvas(1,1).getContext('2d'))
const draw = ctx.fillText
const labels = []
let calls = 0
ctx.fillText = function (value, ...args) {
  calls++
  if (/[a-z]/i.test(value) && /\bat slip \(/.test(new Error().stack)) labels.push(value)
  return draw.call(this, value, ...args)
}
process.on('exit', () => fs.writeFileSync('labels.json', JSON.stringify({calls,labels})))
