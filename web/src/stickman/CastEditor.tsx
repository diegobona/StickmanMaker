import catalog from '../../renderer/story/cast.json'
import type { Cast, CastVersion, Character } from './cast.ts'

const colors: Record<string, string> = {
  coral: '珊瑚红',
  lagoon: '湖绿',
  denim: '海蓝',
  plum: '葡萄紫',
  honey: '琥珀黄',
}
const hats: Record<string, string> = { cap: '棒球帽', beanie: '毛线帽', plain: '不戴帽子' }
function Portrait({ role }: { role: Character }) {
  const tint = catalog.palettes[role.color as keyof typeof catalog.palettes][0]
  return (
    <svg
      width="70"
      height="70"
      viewBox="0 0 90 90"
      fill={tint}
      stroke="#172035"
      strokeWidth="3"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M46 82v-20" />
      <path d="M50 74l-23 4 4 7 14-6h10v-6z" />
      <circle cx="46" cy="45" r="27" fill="#fffdf3" />
      {role.hat === 'cap' && <path d="M20 36L3 32l18-5C25 7 58 4 70 29Q51 28 20 36Z" />}
      {role.hat === 'beanie' && (
        <>
          <circle cx="40" cy="10" r="7" />
          <path d="M17 32Q22 10 43 12Q67 12 73 32Z" />
          <rect x="16" y="26" width="59" height="9" rx="4" />
        </>
      )}
      <path d="M40 43v4m18-4v4M43 56q6 6 13-1" fill="none" strokeLinecap="round" />
      {role.glasses && (
        <g fill="none" strokeWidth="2">
          <circle cx="40" cy="45" r="8" />
          <circle cx="58" cy="45" r="8" />
          <path d="M48 45h2" />
        </g>
      )}
    </svg>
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
        我的角色 · v{saved.version} · {voiceLabel(saved.spec.voice)} {dirty ? '（待保存）' : ''}
      </summary>
      <fieldset disabled={busy}>
        {(['lead', 'guest'] as const).map((key) => {
          const label = key === 'lead' ? '主角' : '配角'
          const role = draft[key]
          const edit = (patch: Partial<Character>) => change({ ...draft, [key]: { ...role, ...patch } })
          return (
            <div key={key}>
              <Portrait role={role} />
              <b>{label}</b>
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
              <label>
                <input
                  type="checkbox"
                  checked={role.glasses}
                  onChange={(e) => edit({ glasses: e.target.checked })}
                />{' '}
                眼镜
              </label>
            </div>
          )
        })}
        <label>
          <input
            type="checkbox"
            checked={draft.dialogue}
            onChange={(e) => change({ ...draft, dialogue: e.target.checked })}
          />{' '}
          在双人交谈的镜头中加入配角
        </label>
        <div>
          <label>
            英文旁白{' '}
            <select value={draft.voice} onChange={(e) => change({ ...draft, voice: e.target.value })}>
              {Object.entries(catalog.voices).map(([id, name]) => (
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
        <small>新视频沿用保存的版本。已提交的视频保持原样。双人场景使用同一位旁白。</small>
      </fieldset>
    </details>
  )
}
