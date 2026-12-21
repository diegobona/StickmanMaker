import { frameBudget } from './duration.ts'
import type { Take } from './fast.ts'
import { speakingRole } from './lipSync.ts'
import { looksAt } from './appearances.ts'

type Cut = { time: number; index: number; penalty: number }
type Path = { cost: number; cuts: Cut[] }

// Optimise both the count and the duration under the existing per-film image
// budget. Seconds are integers at the provider, word positions are not.
export function planCuts(take: Take, seconds: number) {
  const {
    words,
    deliveryTrack: { turns },
  } = take
  const ids = take.speechPlan?.casting?.identities
  const cap = frameBudget(seconds)
  const target = seconds / cap
  const changes = new Set<number>()
  const last = new Map<string, string>()
  for (const mark of ids?.appearances?.marks ?? []) {
    if ((last.get(mark.actor) ?? mark.actor) !== mark.image) changes.add(mark.changeAt ?? mark.i)
    last.set(mark.actor, mark.image)
  }
  const scenes = new Set(take.sceneBreaks)
  const dialogue = turns.map((t) => ({ turn: t, speaker: speakingRole(t, take) })).filter((t) => t.speaker)
  const starts = new Set(turns.map((t) => t.i))
  const actionEnds = new Set(turns.filter((t) => t.role === 'silent').map((t) => t.j))
  const actionStarts = new Set(turns.filter((t) => t.role === 'silent').map((t) => t.i))
  const bySecond: Cut[][] = Array.from({ length: seconds + 1 }, () => [])
  bySecond[seconds].push({ time: seconds, index: words.length, penalty: 0 })
  for (let j = 1; j < words.length; j++) {
    const left = words[j - 1],
      right = words[j]
    const turn = turns.find((r) => r.i < j && r.j > j)
    const action = turn?.role === 'silent'
    const hard = /[.!?。！？][”’"']?$/.test(left.word)
    const soft = /[,;:，；：、][”’"']?$/.test(left.word)
    const split = starts.has(j) ? -2 : hard ? 0 : soft ? 2 : action ? 17 : 10
    const fragment = turn && !hard && !soft && (j - turn.i === 1 || turn.j - j === 1)
    const priority = (changes.has(j) ? 20 : 0) + (scenes.has(j) ? 22 : 0)
    for (
      let time = Math.max(1, Math.floor(left.b));
      time <= Math.min(seconds - 1, Math.ceil(right.a));
      time++
    ) {
      // Absorb rounding in a silent movement whenever possible, so speech
      // does not start under the previous shot or finish under the next one.
      const early = Math.max(0, left.b - time)
      const late = Math.max(0, time - right.a)
      const overlap = early + late
      const silent = (early > 0 && actionEnds.has(j)) || (late > 0 && actionStarts.has(j))
      if ((!silent && overlap > 0.5) || (!starts.has(j) && !priority && (time <= left.a || time >= right.b)))
        continue
      const penalty =
        split +
        (fragment ? 9 : 0) +
        (right.joined ? 24 : 0) +
        overlap * (silent ? 3 : 15) +
        (overlap > 0 && !silent && starts.has(j) ? 8 : 0) -
        priority
      bySecond[time].push({ time, index: j, penalty })
    }
  }
  let paths: Path[] = [{ cost: 0, cuts: [{ time: 0, index: 0, penalty: 0 }] }]
  let best: Path | undefined
  for (let n = 1; n <= cap; n++) {
    const next = new Map<Cut, Path>()
    for (const path of paths) {
      const begin = path.cuts[path.cuts.length - 1]
      for (let d = 3; d <= 15 && begin.time + d <= seconds; d++) {
        const end = begin.time + d
        if (seconds - end > 15 * (cap - n) || (end < seconds && seconds - end < 3)) continue
        for (const cut of bySecond[end]) {
          if (cut.index <= begin.index) continue
          const mixed = looksAt(ids, begin.index, cut.index).conflicts
          // Prefer a reverse shot on a speaker change, without forcing short
          // cuts through a line or increasing the per-film image budget.
          const speakers = new Set(
            dialogue.filter(({ turn }) => turn.i < cut.index && turn.j > begin.index).map((t) => t.speaker),
          )
          const cost =
            path.cost +
            cut.penalty +
            0.38 * (d - target) ** 2 +
            mixed * 18 +
            Math.max(0, speakers.size - 1) * 6
          if (cost >= (next.get(cut)?.cost ?? Infinity)) continue
          const candidate = { cost, cuts: [...path.cuts, cut] }
          if (end === seconds) {
            if (!best || cost < best.cost) best = candidate
          } else next.set(cut, candidate)
        }
      }
    }
    paths = [...next.values()]
  }
  if (!best) throw Error('video_plan')
  return best.cuts
}
