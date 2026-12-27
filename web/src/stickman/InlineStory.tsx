import type { CastLabel } from './castNames.ts'
import { useStudioLocale } from './studioLocale'
import { Compartment, EditorState, Transaction } from '@codemirror/state'
import { Decoration, EditorView, keymap, WidgetType } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, isolateHistory } from '@codemirror/commands'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { registry, profileFor } from './identities.ts'
import { useLibrary } from './RoleLibrary.tsx'
import { fastScriptLimit, withinLimit } from './draftLimits.ts'
import type { StoryRoles } from './storyRoles.ts'

const englishLabels = new Map(Object.entries({
  旁白: 'Narration', 解说: 'Narration', 画面: 'Visual', 动作: 'Action', 出场: 'Entrance',
  静默: 'Silence', 停顿: 'Pause', 对白: 'Dialogue', 台词: 'Dialogue', 画外音: 'Voice-over',
  心声: 'Thought', 内心独白: 'Inner monologue', 音效: 'Sound effect', 字幕: 'Subtitles',
  转场: 'Transition', 镜头: 'Shot', 场景: 'Scene', 背景音乐: 'Background music',
}))

class ScriptLabel extends WidgetType {
  readonly label: string
  constructor(label: string) { super(); this.label = label }
  eq(other: ScriptLabel) { return this.label === other.label }
  toDOM() {
    const span = document.createElement('span')
    span.textContent = this.label
    return span
  }
}

// Preserve source offsets for role bindings, timing, undo and production.
function localizedLabels(text: string) {
  const ranges = []
  for (const match of text.matchAll(/^(\s*)(?:【([^】\n]+)】|\[([^\]\n]+)\]|([\p{Script=Han}]+)[ \t]*[:：])/gmu)) {
    const name = match[2] ?? match[3] ?? match[4]
    const label = englishLabels.get(name)
    if (!label) continue
    const from = match.index + match[1].length
    const to = match.index + match[0].length
    const title = match[4] ? label + ':' : '[' + label + ']'
    const widget = new ScriptLabel(title + (text[to] && !/\s/.test(text[to]) ? ' ' : ''))
    ranges.push(Decoration.replace({widget}).range(from, to))
  }
  // Localize stage timing only. Leave dialogue, source text and offsets intact.
  for (const m of text.matchAll(/^[ \t]*(?:[【\[]?(?:静默|停顿|停留|沉默|定格|持续|等待|保持|动作|画面|转场|镜头|silence|pause|hold|action|visual|transition|shot)(?:[：:]|[】\]]))[^\n]*/gim)) {
    for (const time of m[0].matchAll(/(\d+(?:\.\d+)?)[ \t]*秒(?!针)(?:钟(?!表))?/g)) {
      const from = m.index + time.index + time[1].length
      ranges.push(Decoration.replace({widget: new ScriptLabel(' sec')}).range(from, m.index + time.index + time[0].length))
    }
  }
  return Decoration.set(ranges, true)
}

type Props = {
  editorId?: string
  castLabels?: readonly CastLabel[]
  text: string
  roles: StoryRoles
  disabled: boolean
  onEdit: (text: string) => void
  onPick: (start: number, end: number) => void
  cursor?: number
}

function usePortraits(roles: StoryRoles) {
  const lib = useLibrary()
  const [images, setImages] = useState<Record<string, string>>({})
  const keys = [
    ...new Set(
      roles.hits
        .map((h) => h.look ?? roles.groups[h.group]?.pick)
        .filter((id): id is string => !!id && !registry.has(id)),
    ),
  ]
    .sort()
    .join(',')
  const request = useRef(lib.request)
  request.current = lib.request
  useEffect(() => {
    const control = new AbortController()
    const urls: Record<string, string> = {}
    setImages({})
    for (const id of keys.split(',').filter(Boolean)) {
      void request
        .current('/' + id, { signal: control.signal })
        .then((r) => r.blob())
        .then((blob) => {
          if (control.signal.aborted) return
          urls[id] = URL.createObjectURL(blob)
          setImages({ ...urls })
        })
        .catch(() => {})
    }
    return () => {
      control.abort()
      for (const url of Object.values(urls)) URL.revokeObjectURL(url)
    }
  }, [keys])
  return images
}

// Decorate the original characters instead of inserting labels, image names
// or controls into the document. Editing, selection and copy use plain text.
export function InlineStory(props: Props) {
  const { ui, lang, roleName } = useStudioLocale()
  const host = useRef<HTMLDivElement>(null)
  const box = useRef<EditorView | null>(null)
  const layers = useRef(new Compartment())
  const latest = useRef(props)
  latest.current = props
  const { text, roles, disabled, cursor } = props
  const { active } = useLibrary()
  const images = usePortraits(roles)
  const [selected, select] = useState(false)
  const [tooLong, limit] = useState(false)
  useLayoutEffect(() => {
    function activate(e: Event) {
      const tag = e.target instanceof Element ? e.target.closest<HTMLElement>('.sr-tag') : null
      if (!tag || latest.current.disabled) return false
      const selection = window.getSelection()
      if (e.type === 'click' && selection && !selection.isCollapsed) return false
      latest.current.onPick(Number(tag.dataset.from), Number(tag.dataset.to))
      return true
    }
    const view = new EditorView({
      parent: host.current!,
      doc: latest.current.text,
      extensions: [
        history(),
        keymap.of([...historyKeymap, ...defaultKeymap]),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({
          id: props.editorId ?? 'story',

          'aria-multiline': 'true',
          spellcheck: 'false',
        }),
        layers.current.of([]),
        EditorState.transactionFilter.of((tr) => {
          if (
            tr.docChanged &&
            tr.isUserEvent('input') &&
            tr.newDoc.length > fastScriptLimit &&
            !withinLimit(tr.newDoc.toString(), fastScriptLimit)
          ) {
            limit(true)
            return []
          }
          return tr
        }),
        EditorView.domEventHandlers({
          click: (e) => activate(e),
          keydown: (e, v) => {
            if (e.isComposing || latest.current.disabled) return false
            if (e.key === 'Enter' && activate(e)) return true
            if (e.key !== '@' && e.key !== '＠') return false
            const { from, to } = v.state.selection.main
            latest.current.onPick(from, to)
            return true
          },
        }),
        EditorView.inputHandler.of((_v, from, to, str) => {
          if (latest.current.disabled || (str !== '@' && str !== '＠')) return false
          latest.current.onPick(from, to)
          return true
        }),
        EditorView.updateListener.of((u) => {
          if (u.selectionSet || u.docChanged) select(!u.state.selection.main.empty)
          if (!u.docChanged) return
          const next = u.state.doc.toString()
          if (next === latest.current.text) return
          limit(false)
          latest.current.onEdit(next)
        }),
      ],
    })
    box.current = view
    return () => {
      box.current = null
      view.destroy()
    }
  }, [])
  useLayoutEffect(() => { box.current?.contentDOM.setAttribute("aria-label", ui('剧本正文')) }, [ui])
  useLayoutEffect(() => {
    const view = box.current!
    const seen = new Set<number>()
    const changing = new Set(roles.hits.filter((h) => h.look).map((h) => h.group))
    const marks = roles.hits.map((h) => {
      const word = text.slice(h.start, h.end)
      const g = roles.groups[h.group]
      const id = h.look ?? g?.pick
      const p = id && profileFor(id, active)
      const first = !seen.has(h.group)
      const showLook = first || changing.has(h.group) || h.manual
      seen.add(h.group)
      const ai = !!g && !id && props.castLabels
      const ready = !!p || ai
      const cast = props.castLabels?.[h.group]
      const name = cast?.name ?? g?.name
      const identity = cast ? [cast.name, cast.detail].filter(Boolean).join(' · ') + ' · ' : ''
      const status = p ? identity + ui('已选') + ' ' + roleName(p) + ui('，点击更换')
        : ai ? identity + ui('AI 设计') + ui('，点击更换')
        : g ? ui('为') + ' ' + name + ui('选择角色') : ui('待确认指代')
      const avatar =
        p && showLook ? (registry.has(p.id) ? '/characters/v1/thumb/' + p.id + '.png' : images[p.id]) : ''
      const label = p
        ? showLook && word !== '@' + roleName(p)
          ? '@' + roleName(p)
          : !h.manual && word !== name && name && name.length <= 12
            ? '→ ' + name
            : ''
        : !g ? ui('待确认') : !ai && first ? ui('选角色') : ''
      return Decoration.mark({
        class: 'sr-tag ' + (ready ? 'sr-picked' : 'sr-unsure') + (p && h.look ? ' sr-variant' : ''),
        attributes: {
          role: 'button',
          tabindex: disabled ? '-1' : '0',
          'aria-haspopup': 'dialog',
          'aria-label': word + (lang === 'en' ? ', ' : '，') + status,
          title: status,
          'data-from': String(h.start),
          'data-to': String(h.end),
          'data-prefix': avatar ? '' : p ? '✓' : ai ? '✦' : '?',
          'data-label': label,
          ...(avatar ? { style: '--sr-avatar:url("' + avatar + '")' } : {}),
        },
      }).range(h.start, h.end)
    })
    // Move and delete explicit @ tokens as a unit, leaving ordinary names editable.
    const tokens = Decoration.set(marks.filter((_, i) => roles.hits[i].manual), true)
    const labels = lang === 'en' ? localizedLabels(text) : Decoration.none
    const before = view.state.doc.toString()
    const different = before !== text
    // A picker insertion is one undoable edit at the caret. Loading a different
    // draft is an external replacement, outside the editor's typing history.
    const from = cursor === undefined ? -1 : cursor - (text.length - before.length)
    const insertion =
      different &&
      cursor !== undefined &&
      from >= 0 &&
      from < cursor &&
      text.slice(0, from) + text.slice(cursor) === before
    view.dispatch({
      ...(insertion
        ? { changes: { from, insert: text.slice(from, cursor) } }
        : different
          ? { changes: { from: 0, to: view.state.doc.length, insert: text } }
          : {}),
      effects: layers.current.reconfigure([
        EditorView.decorations.of(Decoration.set(marks, true)),
        EditorView.decorations.of(labels),
        EditorView.atomicRanges.of(() => labels),
        EditorView.atomicRanges.of(() => tokens),
        EditorView.editable.of(!disabled),
        EditorState.readOnly.of(disabled),
      ]),
      annotations: insertion ? isolateHistory.of('full') : Transaction.addToHistory.of(false),
    })
  }, [text, roles, active, disabled, images, cursor, lang, ui, props.castLabels])
  useLayoutEffect(() => {
    if (cursor === undefined || !box.current) return
    const v = box.current
    v.dispatch({ selection: { anchor: Math.min(cursor, v.state.doc.length) }, scrollIntoView: true })
    v.focus()
  }, [cursor])
  return (
    <>
      <div className="sr-story" ref={host} />
      <div className="sr-bar sr-actions">
        {(selected || !props.castLabels) && (
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              const { from, to } = box.current!.state.selection.main
              props.onPick(from, to)
            }}
          >
            {props.castLabels ? ui('替换为角色') : selected ? ui('@ 标记选中文字') : ui('@ 添加角色')}
          </button>
        )}
        {props.castLabels
          ? !selected && (
              <ul className="sr-edit-tips">
                <li>{ui('可直接编辑剧本，视频时长和所需积分会自动更新。')}</li>
                <li>{ui('输入 @ 添加角色，或选中人名、代词替换为角色')}</li>
              </ul>
            )
          : <span>{ui('可直接改稿，选中文字或输入 @ 补角色。')}</span>}
      </div>
      {tooLong && <p role="alert">{ui('正文最多')} {fastScriptLimit} {ui('个字符，请缩短后再输入。')}</p>}
    </>
  )
}
