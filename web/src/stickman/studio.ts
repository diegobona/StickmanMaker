import { references, replaceReferences, unknownMention, type Catalog } from './identities.ts'

export const modes = {
  omni: '全能参考模式',
  frames: '首尾帧模式',
  start: '首帧 + 参考图',
}
export type Mode = keyof typeof modes
export const ratios = ['9:16', '16:9', '1:1', '3:4', '4:3', '2:3', '3:2', '21:9']
export type Kind = 'first' | 'last' | 'image' | 'video' | 'audio'
export const accept = {
  first: 'image/jpeg,image/png,image/webp',
  last: 'image/jpeg,image/png,image/webp',
  image: 'image/jpeg,image/png,image/webp',
  video: 'video/mp4',
  audio: 'audio/mpeg,audio/wav,audio/x-wav',
}
export type Input = { kind: Kind; type: string; size: number }
export type Options = { mode: Mode; prompt: string; duration: number; ratio: string; enhance: boolean }
export type StudioPlan = Options & {
  engine: 'studio'
  version: 1
  ids: string[]
  profiles?: Catalog
  uploads: (Input & { hash: string })[]
}
export const limit = 24 * 1024 * 1024
export const helper: Record<Mode, string> = {
  omni: '直接描述画面，或添加图片、视频、音频作为参考。',
  frames: '上传首帧即可生成。添加尾帧可以指定镜头结束时的画面。',
  start: '首帧确定开场。用 @ 引用角色，写清谁在何时进入画面。',
}

const mediaNames = { image: '图片', video: '视频', audio: '音频' } as const
type ReferenceKind = keyof typeof mediaNames
const mediaToken = /(?<![a-zA-Z0-9._%+-])[@＠](图片|视频|音频)(\d+)/gu
function mediaKind(name: string): ReferenceKind {
  return name === '图片' ? 'image' : name === '视频' ? 'video' : 'audio'
}
export function mediaName(kind: ReferenceKind, index: number) {
  return mediaNames[kind] + index
}
// Keep upload ordinals independent of the cast. Renumber remaining mentions on removal.
export function forgetUpload(text: string, kind: Kind, index: number) {
  return text.replace(mediaToken, (match, name: string, n: string) => {
    if (kind !== mediaKind(name) || Number(n) < index) return match
    return Number(n) === index ? '' : '@' + mediaName(kind, Number(n) - 1)
  })
}
export function inspectStudio(o: Options, items: Input[], custom: Catalog = []) {
  if (
    !o ||
    typeof o.mode !== 'string' ||
    !Object.hasOwn(modes, o.mode) ||
    !ratios.includes(o.ratio) ||
    !Number.isInteger(o.duration) ||
    o.duration < 2 ||
    o.duration > 15 ||
    typeof o.enhance !== 'boolean' ||
    typeof o.prompt !== 'string'
  )
    return '请检查生成参数。'
  const count = (kind: Kind) => items.filter((i) => i.kind === kind).length
  if (
    items.some(
      (i) => !Object.hasOwn(accept, i.kind) || !accept[i.kind].split(',').includes(i.type) || !i.size,
    )
  )
    return '请选择有效的图片、MP4 视频或 MP3、WAV 音频。'
  if (items.some((i) => i.type.startsWith('image/') && i.size > 4 * 1024 * 1024)) return '每张图片最大 4 MB。'
  if (items.reduce((s, i) => s + i.size, 0) > limit) return '本次上传总量不能超过 24 MB。'
  for (const [, name, n] of o.prompt.matchAll(mediaToken)) {
    if (Number(n) < 1 || Number(n) > count(mediaKind(name)))
      return '请检查 @' + name + n + ' 对应的素材是否已上传。'
  }
  if (unknownMention(o.prompt, custom, true)) return '请从角色库选择有效的 @角色。'
  const characters = references(o.prompt, custom)
  const images = characters.length + count('image')
  if (images > 9) return '每个镜头最多引用 9 张图片，包含 @ 角色。'
  if (count('video') > 1 || count('audio') > 3) return '最多添加 1 段视频和 3 段音频。'
  if (o.mode !== 'omni' && (count('video') || count('audio'))) return '视频和音频仅用于全能参考模式。'
  if (o.mode === 'omni' && count('first')) return '全能参考模式不指定首帧。'
  if (o.mode !== 'omni' && count('first') !== 1) return '请先上传一张首帧图片。'
  if (count('last') > (o.mode === 'frames' ? 1 : 0)) return '仅首尾帧模式可添加一张尾帧。'
  if (o.mode === 'frames' && images) return '首尾帧模式不引用角色图，请切换到首帧 + 参考图。'
  if (o.mode === 'start' && !images) return '请用 @ 选择角色或上传一张参考图。'
  if (Array.from(o.prompt.trim()).length < 5) return '请用至少 5 个字描述画面和动作。'
  if (o.prompt.length > 1400 || studioPrompt(o, custom).length > 2000) return '提示词过长，请缩短后再生成。'
  return ''
}

export function studioPrompt(o: Options, custom: Catalog = []) {
  const people = references(o.prompt, custom)
  return replaceReferences(
    o.prompt,
    (p) => '[Reference image ' + (people.indexOf(p) + 1) + ' ' + p.name + ']',
    custom,
  ).replace(mediaToken, (_, name: string, n: string) =>
    name === '图片'
      ? '[Reference image ' + (people.length + Number(n)) + ']'
      : name === '视频'
        ? '[Reference video]'
        : '[Audio ' + Number(n) + ']',
  )
}
