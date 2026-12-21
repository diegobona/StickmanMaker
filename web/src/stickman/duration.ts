export const minSeconds = 10
export const maxSeconds = 180
export function validDuration(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= minSeconds && value <= maxSeconds
}

// Bound the number of paid frames independently from the exact editing decisions.
export function frameBudget(seconds: number) {
  return seconds <= 30 ? Math.ceil(seconds / 5) : Math.max(6, Math.ceil((seconds * 3) / 20))
}

function numeral(s: string) {
  if (!s) return 0
  if (/^\d+$/.test(s)) return Number(s)
  const digit = (v: string) => (v === '两' ? 2 : '零一二三四五六七八九'.indexOf(v))
  const [tens, ones] = s.split('十')
  return ones === undefined ? digit(s) : 10 * (tens ? digit(tens) : 1) + (ones ? digit(ones) : 0)
}

// Only interpret a time attached to the requested film, never a timer inside the story.
export function requestedSeconds(topic: string) {
  const input = topic.normalize('NFKC').trim()
  const times =
    /(?<![\d.])(?:(\d+|[一二三四五六七八九十两]{1,3})\s*分(?:钟)?\s*(半)?(?:\s*(\d+|[一二三四五六七八九十两]{1,3})\s*秒(?:钟)?)?|(\d+|[一二三四五六七八九十两]{1,3})\s*秒(?:钟)?)/g
  for (const match of input.matchAll(times)) {
    const [raw, minutes, half, seconds, onlySeconds] = match
    const before = input.slice(0, match.index).trimEnd()
    const after = input.slice(match.index + raw.length).trimStart()
    if (
      !/(?:时长|片长|全长|做成|拍成|控制在|剪成|视频|短片|动画)(?:为|是|在|约|:)?\s*$/.test(before) &&
      !/^(?:的\s*)?(?:短视频|视频|短片|动画|影片|故事|科普|广告|讲解|解说|宣传片)/.test(after) &&
      !/(?:^|[，,。！!：:]|(?:做|生成|拍|制作|创作|写)(?:一)?(?:个|条|部|段)?|用|约)$/.test(before)
    )
      continue
    return 60 * numeral(minutes ?? '') + (half ? 30 : numeral(seconds ?? onlySeconds ?? ''))
  }
  const en = input.match(
    /\b(\d+)[ -]?(minutes?|mins?|seconds?|secs?|s)\b(?=[ -]*(?:video|film|short|animation|clip|explainer|story)\b)/i,
  )
  if (en) return Number(en[1]) * (/^m/i.test(en[2]) ? 60 : 1)
  return undefined
}

export function estimateDuration(spoken: number, actions: number, beats: number, zh: boolean) {
  const movement = Math.max(beats * 2, actions / (zh ? 8 : 4))
  return Math.min(maxSeconds, Math.max(minSeconds, Math.ceil(spoken + movement + 0.55)))
}
