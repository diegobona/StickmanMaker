import { useState } from 'react'
import type { GuideBoard, GuideFrame, PortraitPicks } from './guided.ts'
import { profileFor, registry } from './identities.ts'
import { useLibrary, PortraitImage } from './RoleLibrary.tsx'

type Props = {
  board: GuideBoard
  index: number
  cast: string[]
  portraits?: PortraitPicks
  selected?: GuideFrame
  change: (cast: string[], choices: PortraitPicks) => void
}

export function ShotPortraits({ board, index, cast, portraits, selected, change }: Props) {
  const library = useLibrary()
  const [slot, choose] = useState<string | null>(null)
  const [query, filter] = useState('')
  const catalog = [...(board.custom ?? []), ...library.roles]
  const actor = (r: string) => board.aliases?.[r] ?? r
  const choice = (r: string) => portraits?.[r] ?? board.people[r]
  const saved = (r: string) => selected?.portraits?.[r] ?? board.people[r]
  const title = (r: string) => {
    const key = actor(r)
    return (
      board.labels?.[key] ??
      (key === 'lead'
        ? '主角'
        : key === 'guest'
          ? '配角'
          : (profileFor(board.people[key], catalog)?.name ?? '角色'))
    )
  }
  const original = selected?.cast ?? board.shots[index].cast
  // One entry per actor, even when the script gives them multiple looks.
  const available = [...new Set(Object.keys(board.people).map(actor))]
    .filter((a) => !cast.some((r) => actor(r) === a))
    .map(
      (a) => original.find((r) => actor(r) === a) ?? board.shots[index].cast.find((r) => actor(r) === a) ?? a,
    )
  const adding = slot === '' && available.length > 0 && cast.length < 9
  const active = slot && cast.includes(slot) ? slot : undefined
  const photos = active
    ? [
        ...new Set([
          choice(active),
          ...Object.keys(board.people)
            .filter((r) => actor(r) === actor(active))
            .map((r) => board.people[r]),
          ...Object.values(board.people),
          ...library.active.map((p) => p.id),
          ...registry.keys(),
        ]),
      ]
    : []
  const options = photos.flatMap((id) => {
    const p = profileFor(id, catalog)
    return p && (p.name + ' ' + p.en).toLowerCase().includes(query.trim().toLowerCase()) ? [p] : []
  })
  function toggle(key: string | null) {
    choose(slot === key ? null : key)
    filter('')
  }
  function update(next: string[], picks: PortraitPicks) {
    change(next, picks)
    toggle(null)
  }
  function add(r: string) {
    const picks = { ...portraits }
    const prior = selected?.portraits?.[r]
    if (prior) picks[r] = prior
    const next = [...cast, r]
    // Restoring a removed actor must also restore the previous attachment order.
    const rank = (key: string) => (original.includes(key) ? original.indexOf(key) : original.length)
    update(
      next.sort((a, b) => rank(a) - rank(b)),
      picks,
    )
  }
  if (!cast.length && !available.length) return null
  return (
    <fieldset
      className="shot-picks"
      aria-label="出镜角色"
      onKeyDown={(e) => {
        if (e.key === 'Escape') toggle(null)
      }}
    >
      <div className="shot-label">
        <b>出镜角色</b>
        <span>{selected?.uploaded ? '当前为上传图 · 角色用于重画' : '仅修改这一镜'}</span>
      </div>
      <div className="shot-faces shot-cast">
        {cast.map((r) => {
          const p = profileFor(choice(r), catalog)
          const changed = !!selected && (!original.includes(r) || choice(r) !== saved(r))
          return (
            <button
              key={r}
              type="button"
              aria-label={[title(r), p?.name, '换造型'].filter(Boolean).join('，')}
              aria-expanded={active === r}
              onClick={() => toggle(r)}
            >
              {p && <PortraitImage role={p} />}
              <b>
                {title(r)}
                {changed && <small className="shot-tag">已改</small>}
              </b>
              <span className="shot-action">换造型 {active === r ? '⌃' : '⌄'}</span>
            </button>
          )
        })}
        {!!available.length && cast.length < 9 && (
          <button type="button" className="shot-add" aria-expanded={adding} onClick={() => toggle('')}>
            <span aria-hidden="true">＋</span>添加角色
          </button>
        )}
      </div>
      {cast.length === 9 && available.length > 0 && <small>本镜最多 9 人，移出一人后可添加。</small>}
      {(adding || active) && (
        <div className="shot-options">
          <div className="shot-label">
            <b>{active ? '更换「' + title(active) + '」的造型' : '选择要出镜的角色'}</b>
            <button type="button" onClick={() => toggle(null)}>
              取消
            </button>
          </div>
          {active && (
            <input
              type="search"
              placeholder="搜索本片、定制或公共角色"
              aria-label="搜索造型"
              value={query}
              onChange={(e) => filter(e.target.value)}
            />
          )}
          <div className="shot-faces">
            {adding &&
              available.map((r) => {
                const p = profileFor(saved(r), catalog)
                return (
                  <button type="button" key={r} onClick={() => add(r)}>
                    {p && <PortraitImage role={p} />}
                    <span>{title(r)}</span>
                  </button>
                )
              })}
            {active &&
              options.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={p.id === choice(active)}
                  onClick={() => {
                    const next = { ...portraits }
                    if (board.people[active] === p.id) delete next[active]
                    else next[active] = p.id
                    update(cast, next)
                  }}
                >
                  <PortraitImage role={p} />
                  <span>
                    {p.id === choice(active) ? '✓ ' : ''}
                    {p.name}
                  </span>
                  {cast.some((r) => r !== active && p.id === choice(r)) && <small>本镜已用，可复用</small>}
                </button>
              ))}
          </div>
          {active && !options.length && <p>未找到匹配的造型</p>}
          {active && (
            <button
              className="shot-remove"
              type="button"
              onClick={() => {
                const picks = { ...portraits }
                delete picks[active]
                update(
                  cast.filter((r) => r !== active),
                  picks,
                )
              }}
            >
              移出这一镜
            </button>
          )}
        </div>
      )}
    </fieldset>
  )
}
