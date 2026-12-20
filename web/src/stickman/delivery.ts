import { CommerceError } from '../commerce/db.ts'

import { hanCount, parseScript, type Cue } from './script.ts'
export { hanCount }
export type Delivery = 'spoken' | 'narration' | 'mixed' | 'lines' | 'action'
export type Preference = 'auto' | Delivery
export const deliveryLabel = {
  spoken: '读全文（旧版）',
  narration: '仅旁白',
  mixed: '旁白＋角色对白',
  lines: '仅角色对白',
  action: '无人声',
}
export const quotePattern = /“[^“”]+”|"[^"]+"|‘[^‘’]+’/
export const isLine = ({ role }: Cue) => role === 'lead' || role === 'guest' || role === 'actor'
export function preferenceFor(value: unknown = 'auto'): Preference {
  if (
    value === 'auto' ||
    value === 'spoken' ||
    value === 'narration' ||
    value === 'mixed' ||
    value === 'lines' ||
    value === 'action'
  )
    return value
  throw new CommerceError('invalid_delivery')
}

// Be conservative with plain prose. A sustained chain of visible, third-person
// actions can run without narration. Speech, explanations and viewpoint win.
function stageDirections(text: string) {
  if (/["“”‘「?？:：]/.test(text)) return false
  const zh = !!hanCount(text)
  if (zh) {
    if (
      /我|你|您|想|说|问|答|喊|讲|因为|所以|如果|其实|原来|为什么|知道|觉得|希望|以为|需要|意味着|每天|每次|从前|声音|旁白/.test(
        text,
      )
    )
      return false
    if (!/他|她|它|男孩|女孩|少年|男人|女人|店员|顾客|学生|小[王李张林陈明红]/.test(text)) return false
  } else {
    if (
      /\b(i|me|my|we|us|our|you|your|why|when|how|because|if|every|always|usually|often|imagine|narrat\w*|says?|tells?|replies|speaks?|asks?|thinks?|knows?|realizes?|wants?|feels?|hopes?|means?|plans?|decides?|believes?|seems?|should|would|could|might|must)\b/i.test(
        text,
      )
    )
      return false
    if (!/\b(he|she|they|his|her|their)\b/i.test(text)) return false
  }
  const lines = text.split(/[。！？.!?；;]+/).filter((s) => s.trim())
  const movement = zh
    ? /走|停|举|抬|拿|抓|放|递|开|关|拉|推|转|落|捡|跳|弯|伸|拍|笑|坐|站|跑|挥|滚|飞|飘|砸|跌|摔|滑|冲|翻|爬|扔|提|倒|喝|吃|掀|塞|戴|踢|接住|铺平|提起|收起|折|撕|剪|揉|盖上|扣上|取出|取下|拆|压|擦|穿上|脱下|合上|挂|放进/
    : /\b(stops|moves|walks|runs|raises|lifts|bends|reaches|holds|leaps|lands|hits|rolls|slides|slips|spins|jumps|drops|tips|throws|catches|pushes|pulls|takes|grabs|picks|passes|puts|sets|opens|closes|sits|stands|falls|flies|bursts|bounces|turns|waves|smiles|nods|shakes|swings|brushes|eats|drinks|climbs|kicks|folds|unfolds|tears|cuts|crumples|covers|wears|removes|unpacks|tucks|hangs|inserts|releases|unrolls|wipes)\b/i
  const count = lines.filter((line) => movement.test(line)).length
  return count >= 5 && count >= lines.length * 0.75
}

export function deliveryFor(text: string, preference: unknown = 'auto', custom:import('./identities.ts').Catalog=[],fast=false): Delivery {
  const choice = preferenceFor(preference)
  if (choice !== 'auto') return choice
  const parsed = parseScript(text,true,undefined,custom,fast)
  const { cues, units } = parsed
  const complete = cues.length > 0 && cues.reduce((n, c) => n + c.j - c.i, 0) === units
  if (complete && cues.every((c) => c.role === 'silent')) return 'action'
  if (complete && cues.every((c) => isLine(c) || c.role === 'silent')) return 'lines'
  if (cues.some((c) => isLine(c) || ['thought', 'guestThought', 'actorThought','off', 'device'].includes(c.role)))
    return 'mixed'
  if (!complete && quotePattern.test(parsed.text)) {
    const rest = parsed.text.replace(new RegExp(quotePattern, 'g'), '')
    return !cues.length && !/[a-z0-9\u4e00-\u9fff]/i.test(rest) && /[”"’]\s*[“"‘]/.test(parsed.text)
      ? 'lines'
      : 'mixed'
  }
  return !cues.length && stageDirections(parsed.text) ? 'action' : 'narration'
}

// A lower-bound warning for expensive articulation. Final admission uses the
// selected voice's measured phoneme durations before any external planning.
export function estimateSpeech(text: string) {
  const han = hanCount(text)
  const stops = text.match(/[.!?。！？]+/g)?.length ?? 0
  const breaks = text.match(/[,，;；:：]/g)?.length ?? 0
  const words = text.match(/[a-z0-9]+(?:['’][a-z]+)?/gi) ?? []
  const syllables = words.reduce(
    (n, w) => n + Math.max(1, w.replace(/e$/i, '').match(/[aeiouy]+/gi)?.length ?? 0),
    0,
  )
  return Math.round(
    (han ? han * 0.23 : syllables * 0.245 + words.length * 0.065) + stops * 0.23 + breaks * 0.11,
  )
}
