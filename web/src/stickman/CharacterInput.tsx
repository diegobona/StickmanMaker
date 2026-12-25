import { withinLimit } from './draftLimits.ts'
import { useLayoutEffect, useRef, useState, type ComponentProps } from 'react'

import { registry, references, replaceReferences, type Profile } from './identities.ts'
import { useLibrary, PortraitImage } from './RoleLibrary.tsx'
type Character = { id: string; name: string; role?: Profile }
type Props = Omit<ComponentProps<'textarea'>, 'onChange' | 'value'> & {
  characterLimit?: number
  studio?: boolean
  mediaNames?: string[]
  value: string
  onValue: (text: string) => void
}

export function CharacterInput({ value, onValue, characterLimit, studio, mediaNames = [], ...props }: Props) {
  const prefix = props.id === 'animation-input' ? 'animation-' : studio ? 'sm-studio-' : 'sm-'
  const choicesId = prefix + 'choices'
  const optionId = prefix + 'option-'
  const field = useRef<HTMLTextAreaElement>(null)
  const caret = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (caret.current === null) return
    field.current?.setSelectionRange(caret.current, caret.current)
    caret.current = null
  })
  const composing = useRef(false)
  const library = useLibrary()
  const [tab, choose] = useState<'all' | 'public' | 'mine'>('all')
  const [filter, search] = useState('')
  const [swapping, swap] = useState<string>()
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(0)
  const [error, setError] = useState('')
  const [mention, setMention] = useState<{ start: number; query: string }>()
  const available: Character[] = [
    ...mediaNames.map((name) => ({ id: 'upload-' + name, name })),
    ...[...registry.values(), ...library.active].map((role) => ({ id: role.id, name: role.name, role })),
  ]
  const q = (open ? filter : (mention?.query ?? '')).trim().toLowerCase()
  const choices = available.filter(
    ({ name, id, role }) =>
      (tab === 'all' || (role && (tab === 'public' ? registry.has(id) : !registry.has(id)))) &&
      (name.toLowerCase().includes(q) || id.includes(q)),
  )
  const active = choices[cursor] ?? choices[0]
  const visible = !props.disabled && (open || !!mention)
  const used = references(value, library.active)

  function track(el: HTMLTextAreaElement) {
    const before = el.value.slice(0, el.selectionStart)
    const match =
      el.selectionStart === el.selectionEnd &&
      !composing.current &&
      /(?<![a-zA-Z0-9._%+-])[@＠]([\p{Script=Han}A-Za-z0-9-]*)$/u.exec(before)
    const query = match ? match[1] : undefined
    const done =
      query &&
      !available.some(
        (v) => v.name.length > query.length && v.name.toLowerCase().startsWith(query.toLowerCase()),
      ) &&
      available.some((c) => query.toLowerCase().startsWith(c.name.toLowerCase()))
    if (match) {
      choose('all')
      search('')
      swap(undefined)
    }
    setMention(match && !done ? { start: match.index, query: match[1] } : undefined)
    if (!match || mention?.start !== match.index || mention.query !== match[1]) setCursor(0)
  }

  function close() {
    setOpen(false)
    choose('all')
    swap(undefined)
    search('')
    setMention(undefined)
    setError('')
  }

  function insert(character: Character) {
    const el = field.current!
    const start = mention?.start ?? el.selectionStart
    const end = el.selectionEnd
    const token =
      (/[a-zA-Z0-9._%+-]$/.test(value.slice(0, start)) ? ' ' : '') +
      '@' +
      character.name +
      (/^[a-zA-Z0-9_]/.test(value.slice(end)) ? ' ' : '')
    const next = swapping
      ? replaceReferences(value, (p) => '@' + (p.id === swapping ? character.name : p.name), library.active)
      : value.slice(0, start) + token + value.slice(end)
    if ((el.maxLength >= 0 && next.length > el.maxLength) || (characterLimit && !withinLimit(next,characterLimit))) {
      setError('剩余字数不足，请缩短文案后再插入。')
      return
    }
    caret.current = swapping
      ? Math.max(0, next.indexOf('@' + character.name) + character.name.length + 1)
      : start + token.length
    onValue(next)
    close()
    el.focus({ preventScroll: true })
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape is delegated from the textarea and listbox buttons.
    <div
      className="sm-mentions"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget) && e.relatedTarget !== null) close()
      }}
      onKeyDown={(e) => {
        if (visible && e.key === 'Escape' && !composing.current) {
          e.preventDefault()
          close()
          field.current?.focus()
        }
      }}
    >
      <textarea
        {...props}
        ref={field}
        value={value}
        aria-autocomplete="list"
        aria-controls={visible ? choicesId : undefined}
        aria-activedescendant={visible && mention && active ? optionId + active.id : undefined}
        onCompositionStart={() => {
          composing.current = true
          close()
        }}
        onCompositionEnd={(e) => {
          composing.current = false
          track(e.currentTarget)
        }}
        onChange={(e) => {
          setError('')
          setOpen(false)
          track(e.currentTarget)
          if (characterLimit && !withinLimit(e.currentTarget.value,characterLimit)) return setError('正文超过字数上限。')
          onValue(e.currentTarget.value)
        }}
        onClick={(e) => track(e.currentTarget)}
        onSelect={(e) => {
          if (mention) track(e.currentTarget)
        }}
        onKeyDown={(e) => {
          if (!mention || !active || composing.current || e.nativeEvent.isComposing) return
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            insert(active)
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            const index = (cursor + (e.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length
            setCursor(index)
            document.getElementById(optionId + choices[index].id)?.scrollIntoView({ block: 'nearest' })
          }
        }}
      />
      <div className="sm-library-bar">
        <button
          type="button"
          disabled={props.disabled}
          aria-expanded={visible}
          onClick={() => {
            if (visible) close()
            else {
              setOpen(true)
              setCursor(0)
              choose('all')
            }
          }}
        >
          {visible ? '收起角色库' : '＋ 角色库'}
        </button>
        {!studio && used.length ? (
          used.map((p) => (
            <button
              key={p.id}
              type="button"
              disabled={props.disabled}
              title="点击替换剧本中所有同名引用"
              aria-label={'替换角色' + p.name}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                close()
                setOpen(true)
                swap(p.id)
              }}
            >
              <PortraitImage role={p} />@{p.name} ▾
            </button>
          ))
        ) : (
          <span>{studio ? '输入 @ 选角色或素材' : '输入 @ 选角色'}</span>
        )}
      </div>
      {visible && (
        <div className="rl-picker">
          {swapping && <p>替换剧本中该角色的所有引用</p>}
          <div className="rl-tabs">
            {(['all', 'public', 'mine'] as const).map((k, i) => (
              <button
                type="button"
                key={k}
                aria-pressed={tab === k}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  choose(k)
                  setCursor(0)
                }}
              >
                {['全部', '公共角色', '我的定制角色'][i]}
              </button>
            ))}
            <button
              type="button"
              disabled={!library.ready}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const pos = [field.current!.selectionStart, field.current!.selectionEnd] as const
                library.create((p) => {
                  if (field.current) {
                    field.current.setSelectionRange(...pos)
                    insert(p)
                  }
                })
              }}
            >
              ＋ 创建角色
            </button>
          </div>
          {open && (
            <input
              type="search"
              aria-label="筛选角色"
              placeholder="搜索角色名称"
              value={filter}
              onChange={(e) => {
                search(e.target.value)
                setCursor(0)
              }}
            />
          )}
          <div
            id={choicesId}
            className="sm-choices"
            role="listbox"
            aria-label={studio ? '角色和素材' : '选择角色'}
          >
            {choices.map((c) => (
              <button
                key={c.id}
                id={optionId + c.id}
                type="button"
                role="option"
                aria-selected={!!mention && active === c}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insert(c)}
              >
                {c.role ? (
                  <PortraitImage role={c.role} />
                ) : (
                  <span>
                    已上传
                    <br />
                  </span>
                )}
                {c.name}
              </button>
            ))}
          </div>
          {!choices.length && (
            <p>{tab === 'mine' ? '还没有匹配的定制角色，可以先创建。' : '没有匹配的角色。'}</p>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {!studio && (visible || used.length > 0) && (
        <small>
          旁白中直接用 @ 引用形象，例如「旅人@小明推开门」，只读「旅人推开门」。想读出名字，请用普通文字写出。
          单独一行 @角色名 可无声出场。「动作：@角色名挥手」安排动作，「@角色名：台词」指定说话人。
        </small>
      )}
    </div>
  )
}
