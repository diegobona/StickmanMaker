import { estimateSpeech, hanCount } from './delivery.ts'
import { estimateDuration } from './duration.ts'
import { parseScript } from './script.ts'
import { type Catalog, replaceReferences } from './identities.ts'
import type { StoryRoles } from './storyRoles.ts'

export const animationStyles = ['彩色手绘火柴人', '极简黑白火柴人', '粉笔黑板火柴人']
export const ratios = ['9:16', '16:9', '1:1']

// IP04 and IP05 are observations of one film, not tariffs. Round only for display.
export function estimateAnimationCost(seconds: number, inspect = false) {
  const factor = seconds / 36
  const base = 2.291086 * factor
  const extra = 1.7723006 * factor
  return { base, extra, total: base + (inspect ? extra : 0) }
}

export function animationSeconds(text: string, custom: Catalog) {
  if (!text.trim()) return 0
  try {
    const p = parseScript(text, true, undefined, custom, true)
    return estimateDuration(
      estimateSpeech(p.speechText),
      p.actionUnits,
      p.cues.filter((c) => c.role === 'silent').length,
      p.zh,
    )
  } catch {
    const plain = replaceReferences(text, () => '', custom)
    return estimateDuration(estimateSpeech(plain), 0, 0, !!hanCount(plain))
  }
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
    .filter((g) => g.mentions.length || g.portrait)
}
