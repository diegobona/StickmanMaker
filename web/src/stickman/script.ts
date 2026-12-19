import { CommerceError } from '../commerce/db.ts'
import { hanCount } from './delivery.ts'

export type Language = 'auto' | 'zh' | 'en'
export type Start = 'topic' | 'script'
export type Writing = { id: string; draft: string; language: 'zh' | 'en' }

export function outputLanguage(source: string, selection: unknown) {
  if (selection === 'zh' || selection === 'en') return selection
  if (selection === 'auto') return hanCount(source) ? 'zh' : 'en'
  throw new CommerceError('invalid_language')
}

// Only consume labels in the margin. Never strip a reference to a scene in prose.
const heading =
  /^(?:scene\s*[0-9]{1,3}|场景\s*[一二三四五六七八九十百零〇\d]{1,4}|第\s*[一二三四五六七八九十百零〇\d]{1,4}\s*[场幕])(?:\s*[:：]\s*(.*)|\s*)$/i
export function parseScript(value: unknown) {
  if (typeof value !== 'string' || value.length > 1200) throw new CommerceError('script_length')
  const scenes: string[] = []
  let current: string[] = []
  let pending = false
  const flush = () => {
    if (!current.length) return
    scenes.push(current.join(' ').replace(/\s+/g, ' '))
    current = []
  }
  for (const raw of value.split(/\r\n?|\n/)) {
    const line = raw.trim()
    const marker = heading.exec(line)
    if (!line || marker) {
      flush()
      if (!marker) continue
      if (pending) throw new CommerceError('empty_scene')
      pending = true
      if (!marker[1]) continue
    }
    current.push(marker ? marker[1].trim() : line)
    pending = false
  }
  flush()
  if (pending) throw new CommerceError('empty_scene')
  if (scenes.length > 20) throw new CommerceError('scene_count')
  const zh = !!hanCount(scenes.join(''))
  let units = 0
  const breaks: number[] = []
  for (const scene of scenes) {
    const count = zh ? hanCount(scene) : scene.split(' ').length
    if (!count) throw new CommerceError('empty_scene')
    if (units) breaks.push(units)
    units += count
  }
  const text = scenes.join(' ')
  return { text: zh ? text.replaceAll(' ', '') : text, breaks, units, zh }
}
