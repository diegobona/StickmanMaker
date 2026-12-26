import { maxSeconds, minSeconds, requestedSeconds, validDuration } from './duration.ts'
import { pointsPerSecond } from './creditPack.ts'
import { hanCount, readLabel, speakerName } from './script.ts'
import { type Catalog, replaceReferences } from './identities.ts'
import { referencedRoles, retainPicks, type StoryRoles } from './storyRoles.ts'

export const animationStyles = ['彩色手绘火柴人', '极简黑白火柴人', '粉笔黑板火柴人']
export const ratios = ['9:16', '16:9', '1:1']

// IP04 and IP05 are observations of one film, not tariffs. Round only for display.
export function estimateAnimationCost(seconds: number, inspect = false) {
  const factor = seconds / 36
  const base = 2.291086 * factor
  const extra = 1.7723006 * factor
  return { base, extra, total: base + (inspect ? extra : 0) }
}

export function animationRequest(idea: string) {
  // Recognize a film length in the brief, never scan the submitted script.
  const text = idea.normalize('NFKC')
    .replace(/(?:视频|动画|片长|时长|全片)?\s*(?:不超过|控制在|限定在|长度为)\s*/g, '片长')
    .replace(/(?:^|[，,。！!：:])\s*[\d一二三四五六七八九十两]+\s*(?:秒钟?|分钟?)(?=后|前|过去|倒计时|内发生)/gu, ' ')
  return requestedSeconds(text)
}

// Estimate scripts outside the existing Han and ASCII counters by letter count.
// This is only a timing heuristic, never a language selector.
function otherLetters(text: string) {
  return text.replace(/[a-zA-Z\u4e00-\u9fff]/g, '').match(/\p{L}/gu)?.length ?? 0
}

function voiceSeconds(text: string) {
  text = text.normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC')
  const words = text.match(/[a-z]+(?:['’][a-z]+)?/gi) ?? []
  const syllables = words.reduce((n, w) => n + Math.max(1, w.replace(/e$/i, '').match(/[aeiouy]+/gi)?.length ?? 0), 0)
  return otherLetters(text) * .1 + hanCount(text) * .23 + syllables * .245 + words.length * .065 +
    (text.match(/\d/g)?.length ?? 0) * .22 + (text.match(/[.!?。！？]+/g)?.length ?? 0) * .23 +
    (text.match(/[,，;；:：、]/g)?.length ?? 0) * .11 + (text.match(/…+/g)?.length ?? 0) * .45
}

function actionSeconds(text: string, pause: boolean) {
  const duration = text.match(/(?:停顿|停留|静默|沉默|定格|持续|等待|保持|pause|hold|wait|^)\s*(\d{1,4}(?:\.\d+)?)\s*(?:秒|s(?:ec(?:onds?)?)?\b)/i)
  if (duration) return Number(duration[1])
  if (pause) return requestedSeconds(text) ?? 1
  return Math.max(2, otherLetters(text) / 16 + hanCount(text) / 8 + (text.match(/[a-z]+/gi)?.length ?? 0) / 4)
}

// A visual may share the previous or next spoken beat, never both. Silence
// and sequential actions keep their own time. Background and actor tags are metadata.
export function animationSeconds(text: string, custom: Catalog) {
  if (!text.trim()) return 0
  let total = 0, speech = 0, visual = 0, speaker = ''
  function finish() {
    total += Math.max(speech, visual)
    speech = visual = 0
  }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || /^(?:scene\s*\d+|第[一二三四五六七八九十\d]+幕|场景\s*\d+)\s*[:：]?$/i.test(line)) {
      finish()
      speaker = ''
      continue
    }
    const tag = readLabel(line)
    const label = tag?.name ?? ''
    const pause = /^(?:静默|停顿|停留|silent|silence|pause)$/.test(label)
    const action = tag?.role === 'silent' || pause || /^(?:同步动作|独立动作|visual)$/.test(label)
    const labeled = tag && (action || tag.role || /^[@＠]/.test(label) || speakerName(tag.literal))
    const body = replaceReferences(labeled ? tag.value : line, () => '', custom).trim()
    if (action || (!body && /^[@＠]/.test(line))) {
      const duration = actionSeconds(body, pause)
      const simultaneous = /^(?:画面|同步动作|visual)$/.test(label) ||
        /^(?:同时|同步|说话时|旁白时|meanwhile\b|while\b)/i.test(body)
      if (pause || !simultaneous) {
        finish()
        total += duration
        speaker = ''
      } else {
        visual += duration
      }
    } else if (body) {
      if (speech) finish()
      const who = labeled && tag.role !== 'narrator' ? label : 'narrator'
      if (speaker && speaker !== who) total += .28
      speaker = who
      speech = Math.max(.45, voiceSeconds(body))
    }
  }
  finish()
  // Keep the raw overrun visible instead of silently billing a clipped script.
  return Math.max(minSeconds, Math.ceil(total + .55))
}

export function animationTiming(estimate: number, target?: number) {
  const invalid = target !== undefined && !validDuration(target)
  const tooLong = estimate > maxSeconds
  const seconds = invalid || tooLong ? 0 : (target ?? estimate)
  return { invalid, tooLong, seconds, overrun: target && !invalid ? Math.max(0, estimate - target) : 0 }
}

export function affordableSeconds(balance: number) {
  const seconds = Math.floor(balance / pointsPerSecond)
  return seconds >= minSeconds ? Math.min(seconds, maxSeconds) : 0
}

export function revisionGoals(estimate: number, target?: number) {
  if (!estimate || !validDuration(target)) return {}
  // A small pacing difference doesn't need a rewrite to match the selection.
  if (estimate <= maxSeconds && Math.abs(estimate - target) <= target * .05) return {}
  return estimate > target ? { shorten: target } : { expand: target }
}

// Optional edits change the script, not the selected video length. In Auto or
// when editing away from the selected length, ask for a modest relative change.
export function scriptEditGoals(estimate: number, target?: number) {
  if (!estimate || (target !== undefined && !validDuration(target))) return {}
  const suggested = revisionGoals(estimate, target)
  if (estimate > maxSeconds) return { shorten: suggested.shorten ?? maxSeconds }
  const step = Math.round(estimate * .2)
  return {
    shorten: estimate > minSeconds ? suggested.shorten ?? Math.max(minSeconds, estimate - step) : undefined,
    expand: estimate < maxSeconds ? suggested.expand ?? Math.min(maxSeconds, estimate + step) : undefined,
  }
}

// A rewrite changes offsets. Carry global selections by identity, and local
// overrides only when their original line can be located unambiguously.
export function revisionCast(before: string, old: StoryRoles, after: string, fresh: StoryRoles) {
  // A previous selection can style a surviving actor, never add one back.
  fresh = referencedRoles(fresh)
  const groups = fresh.groups.map((g) => {
    const matches = old.groups.filter((v) => v.name === g.name && v.pick)
    return matches.length === 1 && fresh.groups.filter((v) => v.name === g.name).length === 1
      ? matches[0] : g
  })
  const hits = []
  let checkLooks = false
  for (const h of old.hits) {
    if (!h.look && !h.added) continue
    const start = before.lastIndexOf('\n', h.start - 1) + 1
    const line = before.slice(start).split('\n', 1)[0]
    const key = '\n' + line + '\n'
    const text = '\n' + after + '\n'
    const pos = text.indexOf(key)
    if (pos < 0 || pos !== text.lastIndexOf(key) || before.indexOf(line) !== before.lastIndexOf(line)) {
      checkLooks = true
      continue
    }
    hits.push({ ...h, start: pos + h.start - start, end: pos + h.end - start })
  }
  const roles = retainPicks({ ...fresh, groups }, { groups: old.groups, hits })
  return { roles: referencedRoles(roles), checkLooks }
}

// Keep local costumes separate from a character's identity. Never read image names.
export function animationCast(text: string, map: StoryRoles) {
  return map.groups
    .map((g, index) => ({
      name: g.name,
      portrait: g.pick,
      mentions: map.hits
        .filter((h) => h.group === index)
        .map((h) => ({
          line: text.slice(0, h.start).split('\n').length,
          word: text.slice(h.start, h.end),
          column: text.slice(text.lastIndexOf('\n', h.start - 1) + 1, h.start).length + 1,
          portrait: h.look ?? g.pick,
        })),
    }))
    .filter((g) => g.mentions.length)
}
