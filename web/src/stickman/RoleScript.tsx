import type { CastLabel } from './castNames.ts'
import { useStudioLocale } from './studioLocale'
import { useEffect, useRef, useState } from 'react'
import { profileFor, registry, type Profile } from './identities.ts'
import { PortraitImage, useLibrary } from './RoleLibrary.tsx'
import { InlineStory } from './InlineStory.tsx'
import { fastScriptLimit, withinLimit } from './draftLimits.ts'
import { bindInlineLook, editRoles, kind, type RoleHit, type StoryRoles } from './storyRoles.ts'
import './role-script.css'

type Props = {
  editorId?: string
  castLabels?: readonly CastLabel[]
  text: string
  map: StoryRoles
  disabled: boolean
  onChange: (roles: StoryRoles) => void
  onEdit: (text: string, roles: StoryRoles) => void
}

function LookLibrary({map, group, currentLook, select, onAI, castMode = false}: {
  map: StoryRoles
  group: number
  currentLook?: string
  select: (p: Profile) => void
  onAI?: () => void
  castMode?: boolean
}) {
  const { ui, lang, roleName } = useStudioLocale()
  const library = useLibrary()
  const [tab, choose] = useState(!castMode ? '全部' :
    currentLook && !registry.has(currentLook) ? '我的定制角色' : '公共角色')
  const [search, filter] = useState('')
  const active = new Set(map.hits.map(h => h.group))
  const others = map.groups.filter((_, i) => i !== group && active.has(i))
  const choices = [
    ...(tab === '公共角色' ? [] : library.active),
    ...(tab === '我的定制角色' ? [] : registry.values()),
  ].filter((p) => (p.name + ' ' + p.en).toLowerCase().includes(search.trim().toLowerCase()))
  return (
    <>
      {onAI && (
        <button type="button" className="sr-ai" aria-pressed={!currentLook} onClick={onAI}>
          <span className="an-ai-tag">{ui('AI 设计')}</span>
          {!currentLook && <span className="sr-check" aria-hidden="true">✓</span>}
        </button>
      )}
      <div className="rl-tabs">
        {(castMode ? ['公共角色', '我的定制角色'] : ['全部', '公共角色', '我的定制角色']).map((t) => (
          <button
            type="button"
            key={t}
            aria-pressed={tab === t}
            onClick={() => {
              choose(t)
              filter('')
            }}
          >
            {ui(t)}
          </button>
        ))}
        <button type="button" onClick={() => library.create(select)}>
          {ui('＋ 创建角色')}
        </button>
      </div>
      <input
        type="search"
        value={search}
        onChange={(e) => filter(e.target.value)}
        aria-label={ui('搜索形象')}
        placeholder={ui('搜索角色名称')}
      />
      <div className="sr-grid">
        {choices.map((p) => {
          const used = others.filter(
            (g) => g.pick === p.id || map.hits.some((h) => map.groups[h.group] === g && h.look === p.id),
          )
          return (
            <button type="button" key={p.id} aria-pressed={currentLook === p.id} onClick={() => select(p)}>
              {onAI && currentLook === p.id && <span className="sr-check" aria-hidden="true">✓</span>}
              <PortraitImage role={p} />
              <span>{roleName(p)}</span>
              {!!used.length && <small>{ui('也用于')} {used.map((g) => g.name).join(lang === 'en' ? ', ' : '、')}</small>}
              {!castMode && map.groups[group]?.pick === p.id && <small>{ui('默认造型')}</small>}
            </button>
          )
        })}
      </div>
      {!choices.length && (
        <p>
          {tab === '我的定制角色' && !library.active.length
            ? ui('还没有定制角色。点「创建角色」上传或用 AI 生成。')
            : ui('未找到匹配的角色。')}
        </p>
      )}
    </>
  )
}

// Cast edits apply to all confirmed mentions, including prior local overrides.
// Never match on displayed names or shared portraits.
function setCastLook(map: StoryRoles, group: number, pick?: string): StoryRoles {
  return {
    ...map,
    groups: map.groups.map((g, i) => i === group ? { ...g, pick } : g),
    hits: map.hits.map(h => h.group === group ? { ...h, look: undefined } : h),
  }
}

export function CastLookPicker({map, group, label, close, onChange}: {
  label: string
  map: StoryRoles
  group: number
  close: () => void
  onChange: (next: StoryRoles) => void
}) {
  const { ui, lang } = useStudioLocale()
  const dialog = useRef<HTMLDialogElement>(null)
  const current = map.groups[group]
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    el.querySelector('.sr-grid [aria-pressed=true]')?.scrollIntoView({block:'nearest'})
    return () => el.close()
  }, [])
  function apply(pick?: string) {
    onChange(setCastLook(map, group, pick))
    close()
  }
  return (
    <dialog ref={dialog} className="rl-dialog sr-dialog sr-cast" aria-labelledby="cast-look-title" onCancel={close}>
      <div className="sr-bar">
        <h2 id="cast-look-title" title={current.name}>{lang === 'en' ? `Change look for ${label}` : `为「${label}」更换形象`}</h2>
        <button type="button" onClick={close} aria-label={ui('关闭选角')}>{ui('关闭')}</button>
      </div>
      <LookLibrary map={map} group={group} currentLook={current.pick} select={p => apply(p.id)} onAI={() => apply()} castMode />
    </dialog>
  )
}

function CurrentCast({ labels, map, inserting, selected, assign }: {
  labels: readonly CastLabel[]
  map: StoryRoles
  inserting: boolean
  selected?: number
  assign: (group: number) => void
}) {
  const { lang, roleName, ui } = useStudioLocale()
  const { active } = useLibrary()
  return (
    <>
      <h3 className="sr-section-title">{lang === 'en' ? 'Current cast' : '本片角色'}</h3>
      <div className="sr-current-cast">
        {labels.map(({ name, detail }, group) => {
          const pick = map.groups[group].pick
          const look = pick && profileFor(pick, active)
          const action = inserting ? (lang === 'en' ? 'Insert' : '插入') : ui('指向')
          const description = [name, detail, look ? roleName(look) : ui('AI 设计')].filter(Boolean)
          return (
            <button key={group} type="button" aria-current={group === selected || undefined}
              aria-label={action + ' ' + description.join(' · ')}
              onClick={() => assign(group)}>
              {look ? <PortraitImage role={look} /> : <span aria-hidden="true">{Array.from(name)[0]}</span>}
              <span><strong dir="auto">{name}</strong>
                {detail && <small dir="auto">{detail}</small>}
                <small>{look ? roleName(look) : ui('AI 设计')}</small>
              </span>
            </button>
          )
        })}
      </div>
      <h3 className="sr-section-title">{lang === 'en' ? 'Character library' : '角色库'}</h3>
    </>
  )
}

function Picker({
  castLabels,
  text,
  map,
  hit,
  close,
  onChange,
  insert,
}: Props & { hit: RoleHit; close: () => void; insert: (choice: Profile | number) => void }) {
  const { ui, lang, roleName } = useStudioLocale()
  const dialog = useRef<HTMLDialogElement>(null)
  const [whole, all] = useState(false)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  const current = map.groups[hit.group]
  const word = text.slice(hit.start, hit.end)
  const count = map.hits.filter((h) => h.group === hit.group).length
  const adding = !word || !map.hits.some((h) => h.start === hit.start)
  const canDesign = !!castLabels && !!current && !adding
  const single = (!!current?.pick || (canDesign && !!hit.look)) && !whole
  const linkOne = !current || single || count === 1
  const currentLook = hit.look ?? current?.pick
  const active = new Set(map.hits.map((h) => h.group))
  const others = map.groups.flatMap((g, i) => (active.has(i) && i !== hit.group ? [{ ...g, i }] : []))
  function change(next: StoryRoles) {
    onChange(next)
    close()
  }
  function move(group: number, groups = map.groups, look?: string) {
    const next = { ...hit, group, look, added: true }
    change({
      ...map,
      groups,
      hits: adding
        ? [...map.hits, next].sort((a, b) => a.start - b.start)
        : map.hits.map((h) => (h.start === hit.start ? next : h)),
    })
  }
  function restoreDesign() {
    if (!currentLook) return close()
    change(setCastLook(map, hit.group))
  }
  function select(p: Profile) {
    if (!word) return insert(p)
    if (!current) {
      return move(map.groups.length, [...map.groups, { name: adding ? word : roleName(p), pick: p.id }])
    }
    if (single) {
      return move(hit.group, map.groups, current.pick === p.id ? undefined : p.id)
    }
    change({
      ...map,
      groups: map.groups.map((g, i) => (i === hit.group ? { ...g, pick: p.id } : g)),
      hits: (adding ? [...map.hits, hit].sort((a, b) => a.start - b.start) : map.hits).map((h) =>
        h.group === hit.group ? { ...h, look: undefined } : h,
      ),
    })
  }
  return (
    <dialog ref={dialog} className={canDesign ? "rl-dialog sr-dialog sr-cast" : "rl-dialog sr-dialog"} aria-labelledby="sr-title" onCancel={close}>
      <div className="sr-bar">
        <h2 id="sr-title">
          {!word
            ? ui('在光标处添加角色')
            : current && !castLabels
              ? ui('为「') + current.name + ui('」选形象')
              : adding
                ? ui('标记「') + word + (lang === 'en' ? '”' : '」')
                : (lang === 'en' ? 'Who does “' : '「') + word + ui('」指的是谁？')}
        </h2>
        <button type="button" onClick={close} aria-label={ui('关闭选角')}>
          {ui('关闭')}
        </button>
      </div>
      {!!castLabels?.length && (
        <CurrentCast labels={castLabels} map={map} inserting={!word} selected={adding ? undefined : hit.group}
          assign={group => {
            if (!word) return insert(group)
            if (!adding && hit.group === group) return close()
            move(group)
          }} />
      )}
      {current && !(adding && castLabels) && (
        <div className="sr-bar">
          <span>{single && canDesign && current.pick && count > 1
            ? (lang === 'en' ? 'Library looks apply here. AI design applies throughout.' : '选库中形象只改这处，选 AI 设计则同步全文。')
            : single ? ui('只换这处参考图，声音不变。') : ui('全篇') + ' ' + count + ' ' + ui('处使用同一形象。')}</span>
          {(current.pick || (canDesign && hit.look)) && count > 1 && !adding && (
            <button type="button" onClick={() => all(!whole)}>
              {whole ? ui('只改这处') : ui('改为全文替换')}
            </button>
          )}
        </div>
      )}
      {!castLabels && word && linkOne && !!others.length && (
        <div className="sr-existing">
          <span>{ui('更改人物指向')}</span>
          {others.map((g) => (
            <button key={g.i} type="button" onClick={() => move(g.i)}>
              {ui('指向')} {g.name}
            </button>
          ))}
        </div>
      )}
      <LookLibrary map={map} group={hit.group} currentLook={currentLook} select={select} onAI={canDesign ? restoreDesign : undefined} />
      {!adding && !hit.manual && (
        <div className="sr-bar">
          <button
            type="button"
            onClick={() => change({ ...map, hits: map.hits.filter((h) => h.start !== hit.start) })}
          >
            {ui('忽略这处')}
          </button>
          {current && count > 1 && !single && !map.hits.some((h) => h.group === hit.group && h.manual) && (
            <button
              type="button"
              onClick={() => change({ ...map, hits: map.hits.filter((h) => h.group !== hit.group) })}
            >
              {ui('忽略这个角色')}
            </button>
          )}
        </div>
      )}
      {hit.manual && <p>{ui('可在正文中直接删除手动输入的 @ 标记。')}</p>}
    </dialog>
  )
}

export function RoleScript(props: Props) {
  const { ui, lang, roleName } = useStudioLocale()
  const { text, map, disabled, onEdit } = props
  const [hit, open] = useState<RoleHit>()
  const [cursor, place] = useState<number>()
  const [error, warn] = useState('')
  const { active } = useLibrary()
  function pick(from: number, to: number) {
    warn('')
    place(undefined)
    while (from < to && /\s/.test(text[from])) from++
    while (to > from && /\s/.test(text[to - 1])) to--
    const occupied = map.hits.find((h) => from < h.end && to > h.start)
    if (occupied) {
      if (from >= occupied.start && to <= occupied.end) return open(occupied)
      return warn('所选文字已有角色标记，请直接点击标记或缩小选择范围。')
    }
    if (map.hits.length >= 96) return warn('当前剧本已有 96 处角色标记。')
    const word = text.slice(from, to)
    if (word && (word.length > 40 || /[\r\n:：@＠]/.test(word) || kind(text, from, to) === 'skip'))
      return warn('请只选中角色名称或代词，不要包含标签、冒号或换行。')
    const matches = map.groups.flatMap((g, i) =>
      g.name === word && map.hits.some((h) => h.group === i) ? [i] : [],
    )
    open({ start: from, end: to, group: matches.length === 1 ? matches[0] : -1, added: true })
  }
  function insert(choice: Profile | number) {
    if (!hit) return
    const before = text.slice(0, hit.start)
    const after = text.slice(hit.end)
    const gap = /[a-z0-9._%+-]$/i.test(before) ? ' ' : ''
    const label = typeof choice === 'number' ? props.castLabels?.[choice] : undefined
    const token = typeof choice === 'number' ? label?.mention ?? label?.name
      : '@' + (lang === 'en' && !('origin' in choice) ? choice.id : choice.name)
    if (!token) return
    const addition = gap + token + (/^[a-z0-9_]/i.test(after) ? ' ' : '')
    const next = before + addition + after
    open(undefined)
    if (!withinLimit(next, fastScriptLimit)) return warn('剧本已达到字数上限，请先缩短正文。')
    const start = before.length + gap.length,
      end = start + token.length
    if (typeof choice === 'number') {
      // A cast reference needs no @library token. Preserve the selected
      // group even when two actors share a display name or a portrait.
      const hits = map.hits.map(h => h.start < hit.start ? h :
        { ...h, start: h.start + addition.length, end: h.end + addition.length })
      hits.push({ start, end, group: choice, added: true })
      onEdit(next, { ...map, changed: true, hits: hits.sort((a, b) => a.start - b.start) })
      place(before.length + addition.length)
      return
    }
    const p = choice
    const result = editRoles(map, text, next, active)
    let inserted = result.hits.find((h) => h.start === start && h.end === end)
    if (!inserted && kind(next, start, end) === 'spoken') {
      let group = result.groups.findIndex((g) => g.pick === p.id)
      if (group < 0) group = result.groups.push({ name: roleName(p), pick: p.id }) - 1
      inserted = { start, end, group, manual: true }
      result.hits.push(inserted)
      result.hits.sort((a, b) => a.start - b.start)
    }
    if (!inserted) return warn('这里无法添加角色。可以选中正文中的人名后再标记。')
    bindInlineLook(result, next, inserted, p.id)
    inserted.added = true
    onEdit(next, result)
    place(before.length + addition.length)
  }
  return (
    <>
      <InlineStory
        editorId={props.editorId}
        castLabels={props.castLabels}
        text={text}
        roles={map}
        disabled={disabled}
        cursor={cursor}
        onPick={pick}
        onEdit={(next) => {
          warn('')
          onEdit(next, editRoles(map, text, next, active, !!props.castLabels))
        }}
      />
      {error && <p role="alert">{ui(error)}</p>}
      {hit && <Picker {...props} hit={hit} insert={insert} close={() => open(undefined)} />}
    </>
  )
}
