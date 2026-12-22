// The film supplies its own entry point and independent preview state.
// The legacy two-argument form still invokes draw(scene, index) exactly once.
module.exports = (scenes, draw) => check(scenes, draw)
module.exports.timeline = (scenes, draw, options = {}) => check(scenes, draw, options)

function samples(scene, options) {
  const {start, end} = scene
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start)
    throw Error('场景检查失败：请提供有效的场景起止秒数')
  const fps = Number.isFinite(options.fps) && options.fps > 0 ? options.fps : 30
  // Choose actual frame numbers inside the half-open scene interval.
  const first = Math.ceil(start*fps), last = Math.ceil(end*fps)-1
  if (first > last) return [(start+end)/2]
  const frames = new Set([first, Math.floor((first+last)/2), last])
  for (const cue of options.cues || []) {
    let t = cue
    if (cue && typeof cue === 'object') {
      const a = cue.start ?? cue.time ?? cue.t
      const b = cue.end ?? (a + (cue.dur ?? cue.duration ?? 0))
      t = (a+b)/2
    }
    if (Number.isFinite(t) && t >= start && t < end)
      frames.add(Math.max(first, Math.min(last, Math.round(t*fps))))
  }
  return [...frames].sort((a,b)=>a-b).map(f=>f/fps)
}

// Compare only explicit requirements in final screen coordinates. Missing
// annotations, cutaways and intentional releases do not imply a violation.
function layout(frame, {width, height}) {
  const warnings = []
  if (width > 0 && height > 0 && Array.isArray(frame?.visible)) {
    for (const item of frame.visible) {
      const box = item?.box
      if (box === null) warnings.push(String(item.name)+' 未绘制')
      if (!Array.isArray(box) || box.length !== 4) continue
      const [x,y,w,h] = box
      if (!box.every(Number.isFinite) || w<=0 || h<=0 || x>=width || y>=height || x+w<=0 || y+h<=0)
        warnings.push(String(item.name)+' 不在有效画面内')
    }
  }
  if (Array.isArray(frame?.contacts)) for (const item of frame.contacts) {
    const {a,b,tolerance} = item || {}
    if (![a,b].every(p=>Array.isArray(p) && p.length===2 && p.every(Number.isFinite))
        || !Number.isFinite(tolerance) || tolerance < 0) continue
    if (Math.hypot(a[0]-b[0], a[1]-b[1]) > tolerance)
      warnings.push(String(item.name)+' 接触点分离')
  }
  return warnings
}

async function check(scenes, draw, options) {
  if (!Array.isArray(scenes) || !scenes.length || typeof draw !== 'function')
    throw Error('场景检查失败：需要场景数组和试绘函数')
  const failures = new Map(), warnings = new Map()
  let sampleCount = 0
  function record(map, reason, at) {
    if (!map.has(reason)) map.set(reason, new Set())
    map.get(reason).add(at)
  }
  for (const [i,scene] of scenes.entries()) {
    const id = String(scene?.id ?? scene?.sceneId ?? i).slice(0,48)
    for (const t of options ? samples(scene,options) : [null]) {
      sampleCount++
      const at = options ? id+'@'+t.toFixed(3)+'s' : id
      try {
        if (!options) await draw(scene, i)
        else {
          const frame = await draw(t,scene,i)
          for (const issue of layout(frame, options)) record(warnings, issue.slice(0,100), at)
        }
      } catch (error) {
        const cause = String(error?.stack || error).split('\n').slice(0,3).join(' ').slice(0,250)
        record(failures,cause,at)
      }
    }
  }
  const describe = map => [...map].slice(0,10).map(([msg,at]) =>
    [...at].slice(0,3).join(',')+(at.size>3?' 等 '+at.size+' 处':'')+' '+msg).join(' | ')
  if (warnings.size) console.warn('画面提示（需核实） '+describe(warnings))
  if (failures.size) throw Error('场景检查失败：'+failures.size+' 类，'+describe(failures))
  return {
    ok: true, sceneCount: scenes.length, sampleCount, errors: [],
    warnings: [...warnings].map(([message,at])=>({message,at:[...at]}))
  }
}
