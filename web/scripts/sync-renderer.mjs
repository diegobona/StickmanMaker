import { createHash } from 'node:crypto'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
const studio = new URL('../../Studio/', import.meta.url)
const target = new URL('../renderer/vendor/', import.meta.url)
const lock = JSON.parse(await readFile(new URL('locked.json', studio), 'utf8'))
for (const [name, sha] of Object.entries(lock.files)) {
  if (!/^(engine\/|model\/|produce\.py$)/.test(name) || name.includes('..')) throw Error('Unexpected source')
  const data = await readFile(new URL(name, studio))
  if (createHash('sha256').update(data).digest('hex') !== sha) throw Error('Modified source ' + name)
  const dest = new URL(name, target)
  await mkdir(new URL('./', dest), { recursive: true })
  await writeFile(dest, data)
}
await writeFile(new URL('locked.json', target), JSON.stringify(lock))
// Build a separate renderer with the shared character, camera, captions, and codec.
// Only trusted local sources are stitched together. A plan is always plain JSON.
const original = await readFile(new URL('engine/render.cjs', target), 'utf8')
const paint = (await Promise.all(['character', 'direction', 'backdrops', 'performance', 'roles', 'comparisons', 'sets', 'spaces', 'acting', 'props', 'trajectory', 'support', 'memory', 'encounters', 'conversation', 'fixtures', 'disguise', 'pov', 'portrait', 'reflection', 'aside', 'gaits', 'hatch', 'mandarin', 'prop_state', 'cinematography', 'experiments', 'perspective', 'paint'].map(
  name => readFile(new URL('../story/' + name + '.cjs', target), 'utf8'),
))).join('\n')
if (!original.includes('function display(k){') || !original.includes('async function run(){')) {
  throw Error('Unsupported renderer version')
}
const stage = original.replace('function display(k){', "function display(k){if(k==='compose')return composeShot();")
  .replace('function caption(){', "function caption(){if(plan.language==='zh')return nativeCaption();")
  .replace('s=test?1:2', "s=(test||process.argv[2]==='--probe')?1:2")
  .replace(/function head\(x,y,ang,m,opts=\{\}\)\{[\s\S]*?(?=function actor\()/, '')
  .replace('function actor(j,m,opt={}){', 'function actor(j,m,opt={}){if(!test)opt=performerOptions(j,opt);const [orange]=opt.profile?.palette||accent(opt.guest);if(!test)actorRim(j);')
  .replace('if(opt.behind)arm(re,rh);', 'if(!test&&opt.uniform)drawUniform(j,opt);if(opt.behind)arm(re,rh);')
  .replace('if(cut!==0&&cut%3!==2&&abs(dt)<.134', 'if(cut!==0&&useWipe(cut)&&abs(dt)<.134')
  .replace('if(code)throw Error(\'Encoding failed \'+code)', "if(code)throw Error('Encoding failed '+code);saveMotionReport()")
  .replace('let z=1.008+.066*(n%2?1-u:u)+.018*ease(go(p,0,.45)),tx=5*(2*u-1)*sin(2*n)', 'let {z,tx}=lens(n)')
  // An exception during drawing must close the encoder input, otherwise
  // ffmpeg and Node wait for each other while the queue holds the lease.
  .replace("const result=once(ff,'exit')", "const result=once(ff,'exit');try{")
  .replace("ff.stdin.end();const [code]", "}catch(error){ff.stdin.destroy();ff.kill('SIGKILL');await result.catch(()=>{});throw error}ff.stdin.end();const [code]")
  .replace('async function run(){', () => paint + '\nasync function run(){await prepareProps();directStage();await prepareBackdrops();if(["--backdrops","--inventory"].includes(process.argv[2]))return;if(process.argv[2]==="--sheet")return contactSheet();if(process.argv[2]==="--probe")return probeStage();')
await writeFile(new URL('engine/stage.cjs', target), stage)
console.log('Verified & staged', Object.keys(lock.files).length, 'locked files')
