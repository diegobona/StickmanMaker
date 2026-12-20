import type { Take } from './fast.ts'
import { profileFor } from './identities.ts'

type Shot = {
  at: number
  end: number
  cast: string[]
  frame: string
  referenceImages?: string[]
  faceHints?: string[]
}
export type MouthCue = { from: number; to: number; index: number }
export type SpeechGuide = { audio: { asset_id: string }; direction: string }

export function speakingRole(turn: Take['deliveryTrack']['turns'][number], take: Take) {
  if (!['lead', 'guest', 'actor'].includes(turn.role)) return
  const roster = take.speechPlan?.casting?.identities?.roster
  return (
    turn.speakerId ??
    roster?.find((p) => p.slot === turn.role)?.id ??
    (turn.role === 'actor' ? undefined : turn.role)
  )
}

// Intersect with the actual audio clock, not the rounded split word index.
// A visible costume and the underlying voice share one actor identity.
export function mouthCues(take: Take, shot: Shot) {
  const ids = take.speechPlan?.casting?.identities
  const aliases = new Map(ids?.appearances?.marks.map((m) => [m.image, m.actor]))
  const actors = shot.cast.map((id) => aliases.get(id) ?? id)
  const cues: MouthCue[] = []
  for (const turn of take.deliveryTrack.turns) {
    const speaker = speakingRole(turn, take)
    if (!speaker) continue
    const index = actors.indexOf(aliases.get(speaker) ?? speaker)
    if (index < 0) continue
    const from = Math.max(0, take.words[turn.i].a - shot.at)
    const to = Math.min(shot.end - shot.at, take.words[turn.j - 1].b - shot.at)
    // Ignore rounding spill shorter than one output frame.
    if (to - from >= 1 / 30) cues.push({ from, to, index })
  }
  return cues
}

export function lipDirection(take: Take, shot: Shot, cues: MouthCue[]) {
  const ids = take.speechPlan?.casting?.identities
  const catalog = [...(ids?.roster ?? []), ...(ids?.appearances?.profiles ?? [])]
  const speakers = [...new Set(cues.map((c) => c.index))]
  const label = (index: number) => String.fromCharCode(65 + index)
  const clock = cues.map((c) => label(c.index) + ' ' + c.from.toFixed(2) + '-' + c.to.toFixed(2)).join(', ')
  const width = Math.max(25, Math.min(110, Math.floor((635 - clock.length) / speakers.length)))
  const legend = speakers.map((index) => {
    const look = shot.cast[index]
    const actor = ids?.appearances?.marks.find((m) => m.image === look)?.actor ?? look
    const name = profileFor(actor, catalog)?.name
    const image = shot.referenceImages?.[index]
    const detail =
      shot.faceHints?.[index] ??
      (image ? profileFor(image, catalog)?.design : profileFor(look, catalog)?.design)
    return label(index) + '=' + [look, name, detail].filter(Boolean).join(' ').slice(0, width)
  })
  return [
    'Sync only the scheduled mouth to the guide audio syllables. Close all other mouths and close every mouth during pauses. Listeners react with eyes and posture. This timing overrides any speech in the action.',
    legend.join('; ') + '. Seconds: ' + clock + '.',
    shot.cast.length > 1 ? 'First-frame positions: ' + shot.frame.slice(0, 165) : '',
  ]
    .filter(Boolean)
    .join(' ')
}

// The renderer writes mono 48 kHz PCM16. ffmpeg inserts a variable-size LIST
// chunk, so a fixed 44-byte offset would shift or corrupt the guide.
const rate = 48000
export function voiceSamples(wav: ArrayBuffer, seconds: number) {
  const view = new DataView(wav)
  if (wav.byteLength < 44 || view.getUint32(0) !== 0x52494646 || view.getUint32(8) !== 0x57415645)
    throw Error('video_guide')
  let pcm = false
  for (let pos = 12; pos + 8 <= wav.byteLength; ) {
    const id = view.getUint32(pos)
    const len = view.getUint32(pos + 4, true)
    pos += 8
    if (pos + len > wav.byteLength) break
    if (id === 0x666d7420 && len >= 16) {
      pcm =
        view.getUint16(pos, true) === 1 &&
        view.getUint16(pos + 2, true) === 1 &&
        view.getUint32(pos + 4, true) === rate &&
        view.getUint16(pos + 14, true) === 16
    }
    if (id === 0x64617461 && pcm && len === seconds * rate * 2) return new Uint8Array(wav, pos, len)
    pos += len + (len % 2)
  }
  throw Error('video_guide')
}

export function guideWav(samples: Uint8Array, shot: Pick<Shot, 'at' | 'end'>, cues: MouthCue[]) {
  const length = (shot.end - shot.at) * rate * 2
  const start = shot.at * rate * 2
  if (length <= 0 || length > 15 * rate * 2 || start < 0 || start + length > samples.length)
    throw Error('video_guide')
  const out = new Uint8Array(44 + length)
  const v = new DataView(out.buffer)
  v.setUint32(0, 0x52494646)
  v.setUint32(4, 36 + length, true)
  v.setUint32(8, 0x57415645)
  v.setUint32(12, 0x666d7420)
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, rate, true)
  v.setUint32(28, rate * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  v.setUint32(36, 0x64617461)
  v.setUint32(40, length, true)
  // Keep exact offsets and silence. Narration, thoughts, absent actors and
  // music are never copied to the provider's temporary audio asset.
  for (const { from, to } of cues) {
    const a = Math.round(from * rate) * 2,
      b = Math.round(to * rate) * 2
    if (!(0 <= a && a <= b && b <= length)) throw Error('video_guide')
    out.set(samples.subarray(start + a, start + b), 44 + a)
  }
  return out.buffer
}
