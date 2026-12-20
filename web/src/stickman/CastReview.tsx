import { useEffect, useRef, useState } from 'react'
import catalog from '../../renderer/story/cast.json'
import { Appearance, Portrait, voiceLabel } from './CastEditor.tsx'
import { alternateLook, type Edits, type Locks } from './casting.ts'
import type { Cast } from './cast.ts'
import { parseScript, type ScriptPart } from './script.ts'
import type { Delivery } from './delivery.ts'

import { registry } from './identities.ts'

type Props = {
  people?: Record<string, string>
  changeLook?: (role: string, id: string) => void
  extra?: boolean
  toggleGuest?: () => void
  fast?: boolean
  script: string
  mode: Delivery
  cast: Cast
  locks: Locks
  edits: Edits
  narrator: string
  disabled: boolean
  change: (patch: { locks?: Locks; edits?: Edits; narratorVoice?: string }) => void
}

const cn: Record<string, string> = { af_heart: '晓晓', af_bella: '晓贝', am_michael: '云希', am_echo: '云健' }
const voices = Object.keys(catalog.voices)
type Slot = 'lead' | 'guest'
type Sound = { audio: HTMLAudioElement; id: string }

export function CastReview({
  script,
  mode,
  cast,
  locks,
  edits,
  narrator,
  disabled,
  change,
  fast,
  people,
  changeLook,
  extra,
  toggleGuest,
}: Props) {
  const parts: ScriptPart[] = []
  const { zh, identities } = parseScript(script, true, parts)
  const profile = (slot: Slot) => identities?.roster.find((p) => p.slot === slot)
  const lang = zh ? 'zh' : 'en'
  const name = (key: string) => (zh ? cn[key] : voiceLabel(key))
  const [open, show] = useState<Slot>()
  const [playing, play] = useState('')
  const [error, fail] = useState(false)
  const current = useRef<Sound | null>(null)
  function stop() {
    current.current?.audio.pause()
    current.current = null
    play('')
  }
  // A new draft, voice change or submission must stop the outgoing clip.
  // biome-ignore lint/correctness/useExhaustiveDependencies: these values delimit the lifetime of a playing audition
  useEffect(() => {
    play('')
    fail(false)
    return () => {
      current.current?.audio.pause()
      current.current = null
    }
  }, [script, mode, cast.voice, cast.guestVoice, narrator, disabled])
  async function listen(id: string, voice: string) {
    const same = current.current?.id === id
    stop()
    fail(false)
    if (same) return
    const sound = { audio: new Audio('/stickman-voices/' + lang + '-' + voice + '.mp3'), id }
    current.current = sound
    play(id)
    const done = (failed: boolean) => {
      if (current.current !== sound) return
      stop()
      fail(failed)
    }
    sound.audio.onended = () => done(false)
    sound.audio.onerror = () => done(true)
    try {
      await sound.audio.play()
    } catch {
      done(true)
    }
  }

  const narration = mode === 'narration' || mode === 'mixed'
  const line = mode === 'lines' || mode === 'mixed'
  const audible = (slot: Slot) =>
    line &&
    (!!identities?.spans.some((s) => s.speakerId && s.speakerId === profile(slot)?.id) ||
      parts.some(
        (p) => !p.role || p.role === slot || p.role === (slot === 'lead' ? 'thought' : 'guestThought'),
      ))
  const defaultNarrator =
    mode === 'mixed' ? voices.find((v) => v !== cast.voice && v !== cast.guestVoice)! : cast.voice

  function voiceControl(
    label: string,
    value: string,
    choose: (v: string) => void,
    exclude?: string,
    locked = false,
  ) {
    const sample = value === 'auto' ? defaultNarrator : value
    const active = playing === label
    return (
      <div className="sm-audition">
        <select
          aria-label={'本片' + label + '音色'}
          value={value}
          disabled={locked}
          onChange={(e) => choose(e.target.value)}
        >
          {label === '旁白' && <option value="auto">自动 · {name(defaultNarrator)}</option>}
          {voices
            .filter((v) => v !== exclude)
            .map((v) => (
              <option key={v} value={v}>
                {name(v)}
              </option>
            ))}
        </select>
        <button
          type="button"
          aria-label={(active ? '停止' : '试听') + label + '音色'}
          aria-pressed={active}
          onClick={() => void listen(label, sample)}
        >
          {active ? '停止' : '试听'}
        </button>
      </div>
    )
  }
  function chooseLook(role: string, label: string) {
    return (
      people?.[role] && (
        <select
          aria-label={'选择' + label + '形象'}
          value={people[role]}
          onChange={(e) => changeLook?.(role, e.target.value)}
        >
          {[...registry.values()].map((p) => (
            <option
              key={p.id}
              value={p.id}
              disabled={p.id !== people[role] && Object.values(people).includes(p.id)}
            >
              {p.name}
            </option>
          ))}
        </select>
      )
    )
  }
  function card(slot: Slot) {
    const lead = slot === 'lead'
    const other = lead ? 'guest' : 'lead'
    const label = lead ? '主角' : '配角'
    const role = profile(slot)?.id ?? slot
    const pinned = people ? registry.get(people[role]) : fast && profile(slot)
    const roleName = profile(slot)?.name ?? parts.find((p) => p.role === slot && p.name)?.name
    const voice = lead ? 'voice' : 'guestVoice'
    const look = cast[slot]
    const locked = !!locks[slot]
    function toggle(k: Slot | 'voice' | 'guestVoice') {
      const next = { ...locks, [k]: !locks[k] }
      change({ locks: next, edits: { ...edits, [k]: cast[k] } })
      if (k === slot && next[k]) show(undefined)
    }
    function reset() {
      const next = { ...edits }
      if (!locked) delete next[slot]
      if (!locks[voice]) delete next[voice]
      change({ edits: next })
    }
    return (
      <article key={slot} aria-label={label + '设置'} className="sm-review-card">
        <div className="sm-role-main">
          <div className="sm-role-art">
            {pinned ? (
              <img
                width="72"
                height="108"
                alt={pinned.name}
                src={'/characters/v1/thumb/' + pinned.id + '.png'}
              />
            ) : (
              <Portrait role={look} label={'本片' + label} />
            )}
          </div>
          <div className="sm-role-body">
            <div className="sm-role-head">
              <b>
                {label}
                {roleName ? ' · ' + roleName : ''}
              </b>
              {chooseLook(role, label)}
              {!pinned && (
                <label>
                  <input
                    type="checkbox"
                    aria-label={'锁定本片' + label + '形象'}
                    checked={locked}
                    onChange={() => toggle(slot)}
                  />
                  锁定形象
                </label>
              )}
            </div>
            {!pinned && (
              <div className="sm-role-actions">
                <button
                  type="button"
                  disabled={locked}
                  aria-label={'更换' + label + '形象'}
                  onClick={() =>
                    change({
                      edits: {
                        ...edits,
                        [slot]: alternateLook(look, cast.dialogue ? cast[other] : undefined),
                      },
                    })
                  }
                >
                  换一个
                </button>
                <button
                  type="button"
                  disabled={locked}
                  aria-label={'编辑' + label + '形象'}
                  aria-expanded={slot === open}
                  onClick={() => show(open === slot ? undefined : slot)}
                >
                  {slot === open ? '收起' : '编辑'}
                </button>
                {((!locked && edits[slot]) || (!locks[voice] && edits[voice])) && (
                  <button type="button" aria-label={'还原' + label + '未锁定项'} onClick={reset}>
                    还原
                  </button>
                )}
              </div>
            )}
            {audible(slot) && (
              <>
                <div className="sm-role-head">
                  <span>音色</span>
                  <label>
                    <input
                      type="checkbox"
                      aria-label={'锁定本片' + label + '音色'}
                      checked={!!locks[voice]}
                      onChange={() => toggle(voice)}
                    />
                    锁定音色
                  </label>
                </div>
                {voiceControl(
                  label,
                  cast[voice]!,
                  (v) => change({ edits: { ...edits, [voice]: v } }),
                  cast.dialogue ||
                    locks[lead ? 'guestVoice' : 'voice'] ||
                    edits[lead ? 'guestVoice' : 'voice']
                    ? cast[lead ? 'guestVoice' : 'voice']
                    : undefined,
                  !!locks[voice],
                )}
              </>
            )}
          </div>
        </div>
        {!pinned && open === slot && !locked && (
          <Appearance
            fieldsOnly
            role={look}
            label={'本片' + label}
            edit={(patch) => change({ edits: { ...edits, [slot]: { ...look, ...patch } } })}
          />
        )}
      </article>
    )
  }
  return (
    <fieldset className="sm-review" disabled={disabled}>
      <legend>本片角色{mode === 'action' ? '' : '与配音'}</legend>
      {people ? (
        <p>确认每个角色的形象与声音。全片沿用这些形象，每镜可单独选谁出场。</p>
      ) : fast && identities ? (
        <p>
          按 @
          角色分配音色。绘制首帧和生成视频时，只传入该镜头出镜角色的标准图。试用中，镜头开头偶尔会出现参考图叠影。
          {identities.roster.filter((p) => !p.slot).map((p) => ' · @' + p.name + '（无对白）')}
        </p>
      ) : (
        <p>换人和编辑只影响本片。改稿或重写时，保留锁定项，其余重新搭配。</p>
      )}
      {narration && (
        <div className="sm-narrator">
          <b>旁白</b>
          {voiceControl('旁白', narrator, (v) => change({ narratorVoice: v }))}
        </div>
      )}
      {(!people || people[profile('lead')?.id ?? 'lead']) && card('lead')}
      {(people ? people[profile('guest')?.id ?? 'guest'] : cast.dialogue) && card('guest')}
      {people &&
        identities?.roster
          .filter((p) => !p.slot)
          .map((p) => (
            <div key={p.id} className="sm-role-main">
              <img width="56" alt={p.name} src={'/characters/v1/thumb/' + people[p.id] + '.png'} />
              <b>@{p.name} · 无对白</b>
              {chooseLook(p.id, p.name)}
            </div>
          ))}
      {people && toggleGuest && (
        <button type="button" className="sm-fit" onClick={toggleGuest}>
          {extra ? '移除无对白配角' : '＋ 添加无对白配角'}
        </button>
      )}
      {mode !== 'action' && <p>{zh ? '普通话' : '英语'}试听使用固定短句。播放和更换不扣秒。</p>}
      {error && <p role="alert">试听暂时无法播放，请稍后重试。</p>}
    </fieldset>
  )
}
