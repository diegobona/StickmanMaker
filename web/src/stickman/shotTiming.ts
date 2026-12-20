import type { splitTake, Take } from './fast.ts'
import { CommerceError } from '../commerce/db.ts'

type Segment = ReturnType<typeof splitTake>[number]
export const timeKey = ({ at, end }: Pick<Segment, 'at' | 'end'>) => 't' + at + '_' + end

// Never attach pictures to audio by position alone. A differently ordered
// complete response is recoverable. Missing/duplicated ranges block painting.
export function alignShots<T extends { windowId?: unknown }>(shots: T[], windows: Segment[]): T[] {
  const byTime = new Map(shots.map((s) => [s?.windowId, s]))
  if (shots.length !== windows.length || byTime.size !== windows.length)
    throw new CommerceError('video_alignment')
  return windows.map((w) => {
    const shot = byTime.get(timeKey(w))
    if (!shot) throw new CommerceError('video_alignment')
    return shot
  })
}

// Time comes only from the measured voice/action track. The model supplies
// composition. Explicit silent cues take precedence over inferred movements.
export function bindTiming(
  w: Segment,
  shot: { motion: string; frame: string },
  chinese: boolean,
  names: Map<string, string> = new Map(),
) {
  const actions = w.beats.filter((b) => b.role === 'silent' && b.until > b.offset)
  const span = (b: Segment['beats'][number]) => b.offset + '–' + b.until + 's'
  const events = w.beats.flatMap((b) => {
    if (b.until <= b.offset) return []
    if (b.role === 'silent') {
      const phase = b.continued ? (chinese ? '接续' : 'continue ') : ''
      const hold = b.continues ? (chinese ? '（未结束）' : ' (continues)') : ''
      return [span(b) + ' ' + phase + (b.fullAction ?? b.text) + hold]
    }
    if (b.role === 'off' || b.role.endsWith('Thought') || b.role === 'thought')
      return [span(b) + (chinese ? ' 画外音，画面人物不动嘴' : ' voice over, no lip movement')]
    if (['lead', 'guest', 'actor'].includes(b.role)) {
      const person = b.speakerId && names.get(b.speakerId)
      return [
        span(b) +
          ' ' +
          (person || (chinese ? '说话人' : 'speaker')) +
          (chinese ? '说话，其他人自然反应' : ' speaks, others react'),
      ]
    }
    return []
  })
  const motion = actions.length
    ? events.join(' / ')
    : events.length
      ? events.join(' / ') + ' · ' + shot.motion
      : shot.motion
  // The model's frame is the opening pose. Appending the full movement
  // here can paint its outcome before the animation even starts.
  return { frame: shot.frame, motion: motion.slice(0, 800) }
}

export type PreviewLine = { start: number; speaker: string; before: string; spoken: string; after: string }

export function previewLines(take: Take, shot: { at: number; end: number }): PreviewLine[] {
  const { words, deliveryTrack } = take
  const roster = take.speechPlan?.casting?.identities?.roster ?? []
  const gap = deliveryTrack.unit === 'glyph' ? '' : ' '
  const text = (i: number, j: number) =>
    words
      .slice(i, j)
      .map((w) => w.word)
      .join(gap)
  return deliveryTrack.turns.flatMap((t) => {
    if (t.role === 'silent') return []
    // The voice clock wins over the nearest integer cut for preview.
    let i = t.i,
      j = t.j
    while (i < j && words[i].b <= shot.at) i++
    while (j > i && words[j - 1].a >= shot.end) j--
    if (i >= j) return []
    const slot = t.role === 'thought' ? 'lead' : t.role === 'guestThought' ? 'guest' : t.role
    const name = roster.find((p) => (t.speakerId ? p.id === t.speakerId : p.slot === slot))?.name
    const base = name ?? (slot === 'lead' ? '主角' : slot === 'guest' ? '配角' : '角色')
    const speaker =
      t.role === 'narrator'
        ? '旁白'
        : t.role === 'device'
          ? '设备音'
          : t.role === 'off'
            ? name
              ? name + '（画外音）'
              : '画外音'
            : t.role.toLowerCase().endsWith('thought')
              ? base + '（心声）'
              : base
    return [
      {
        start: words[i].a,
        speaker,
        before: i > t.i ? text(t.i, i) + gap : '',
        spoken: text(i, j),
        after: j < t.j ? gap + text(j, t.j) : '',
      },
    ]
  })
}
