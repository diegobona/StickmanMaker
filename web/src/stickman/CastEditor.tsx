import { useEffect, useRef } from 'react'
import { createFigure } from '../../renderer/story/figure.mjs'
import catalog from '../../renderer/story/cast.json'
import type { Cast, CastVersion, Character, Feature } from './cast.ts'

const colors: Record<string, string> = {
  coral: '珊瑚红',
  lagoon: '湖绿',
  denim: '海蓝',
  plum: '葡萄紫',
  honey: '琥珀黄',
  rose: '玫瑰粉',
  pine: '松绿',
  slate: '灰蓝',
}
const hats: Record<string, string> = {
  cap: '棒球帽',
  beanie: '毛线帽',
  plain: '不戴帽子',
  helmet: '安全帽',
  toque: '厨师帽',
  crown: '王冠',
}
const features: Record<Feature, string> = {
  age: '年龄',
  build: '体型',
  hair: '发型',
  hairColor: '发色',
  beard: '胡须',
  outfit: '服装',
  accessory: '配饰',
}

export function Portrait({ role, label }: { role: Character; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (ctx) createFigure(ctx, catalog).preview(role)
  }, [role])
  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={label + '全身预览'}
      width={240}
      height={432}
      className="sm-portrait"
    />
  )
}

export function Appearance({
  role,
  label,
  edit,
  fieldsOnly = false,
}: {
  role: Character
  label: string
  edit: (patch: Partial<Character>) => void
  fieldsOnly?: boolean
}) {
  return (
    <section className="sm-look" aria-label={label + '造型'}>
      {!fieldsOnly && (
        <figure>
          <b>{label}</b>
          <Portrait label={label} role={role} />
        </figure>
      )}
      <aside>
        <label>
          帽子
          <select
            aria-label={label + '帽子'}
            value={role.hat}
            onChange={(e) => edit({ hat: e.target.value })}
          >
            {catalog.hats.map((id) => (
              <option key={id} value={id}>
                {hats[id]}
              </option>
            ))}
          </select>
        </label>
        <label>
          配色
          <select
            aria-label={label + '配色'}
            value={role.color}
            onChange={(e) => edit({ color: e.target.value })}
          >
            {Object.keys(catalog.palettes).map((id) => (
              <option key={id} value={id}>
                {colors[id]}
              </option>
            ))}
          </select>
        </label>
        {(Object.keys(features) as Feature[]).map((field) => {
          const options = Object.entries(catalog.features[field])
          return (
            <label key={field}>
              {features[field]}
              <select
                aria-label={label + features[field]}
                value={role[field] ?? options[0][0]}
                onChange={(event) => edit({ [field]: event.target.value })}
              >
                {options.map(([id, text]) => (
                  <option key={id} value={id}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
          )
        })}
        <label>
          <input
            type="checkbox"
            aria-label={label + '眼镜'}
            checked={role.glasses}
            onChange={(e) => edit({ glasses: e.target.checked })}
          />{' '}
          眼镜
        </label>
      </aside>
    </section>
  )
}
export const voiceLabel = (id: string) => catalog.voices[id as keyof typeof catalog.voices]
export function CastEditor({
  saved,
  draft,
  change,
  save,
  busy,
  dirty,
}: {
  saved: CastVersion
  draft: Cast
  change: (draft: Cast) => void
  save: () => void
  busy: boolean
  dirty: boolean
}) {
  return (
    <details className="sm-cast">
      <summary>
        我的默认角色 · v{saved.version} · {voiceLabel(saved.spec.voice)} {dirty ? '（待保存）' : ''}
      </summary>
      <fieldset disabled={busy}>
        {(['lead', 'guest'] as const).map((key) => {
          const label = key === 'lead' ? '主角' : '配角'
          const role = draft[key]
          const edit = (patch: Partial<Character>) => change({ ...draft, [key]: { ...role, ...patch } })
          return <Appearance key={key} label={label} role={role} edit={edit} />
        })}
        <label>
          <input
            type="checkbox"
            checked={draft.dialogue}
            onChange={(e) => change({ ...draft, dialogue: e.target.checked })}
          />{' '}
          默认启用配角（有配角台词时自动启用）
        </label>
        <div>
          <label>
            主角音色{' '}
            <select
              value={draft.voice}
              onChange={(e) =>
                change({
                  ...draft,
                  voice: e.target.value,
                  guestVoice: draft.guestVoice === e.target.value ? draft.voice : draft.guestVoice,
                })
              }
            >
              {Object.entries(catalog.voices).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            配角音色{' '}
            <select
              aria-label="配角音色"
              value={draft.guestVoice ?? ''}
              onChange={(e) => change({ ...draft, guestVoice: e.target.value || undefined })}
            >
              <option value="">自动搭配</option>
              {Object.entries(catalog.voices)
                .filter(([id]) => id !== draft.voice)
                .map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
            </select>
          </label>
          <button type="button" disabled={!dirty} onClick={save}>
            保存为默认角色
          </button>
          {dirty && (
            <button type="button" onClick={() => change(saved.spec)}>
              撤销修改
            </button>
          )}
        </div>
        <small>已提交的视频保留当时的角色与音色。中文使用对应的普通话音色。</small>
      </fieldset>
    </details>
  )
}
