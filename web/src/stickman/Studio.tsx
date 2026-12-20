import { useEffect, useRef, useState } from 'react'
import { CharacterInput } from './CharacterInput.tsx'
import { useLibrary, PortraitImage } from './RoleLibrary.tsx'
import { references, replaceReferences } from './identities.ts'
import {
  accept,
  modes,
  mediaName,
  forgetUpload,
  ratios,
  helper,
  inspectStudio,
  type Options,
  type Kind,
  type Mode,
} from './studio.ts'
import './studio.css'

type Media = { kind: Kind; file: File; id: string }
type Draft = { prompt: string; media: Media[] }
const labels = { first: '首帧', last: '尾帧', image: '参考图', video: '参考视频', audio: '参考音频' }
const empty = (): Draft => ({ prompt: '', media: [] })
function Preview({ file }: { file: File }) {
  const [url, set] = useState('')
  useEffect(() => {
    const src = URL.createObjectURL(file)
    set(src)
    return () => URL.revokeObjectURL(src)
  }, [file])
  if (!url) return null
  // biome-ignore lint/a11y/useMediaCaption: local preview of the user's raw upload
  if (file.type.startsWith('audio')) return <audio controls src={url} preload="metadata" />
  // biome-ignore lint/a11y/useMediaCaption: local preview of the user's raw upload
  if (file.type.startsWith('video')) return <video controls src={url} playsInline preload="metadata" />
  return <img src={url} alt={file.name} />
}

type Props = {
  enabled: boolean
  seconds: number
  busy: boolean
  clear: () => void
  submit: (body: FormData, key: string) => Promise<boolean>
}

export function Studio({ enabled, seconds, busy, clear, submit }: Props) {
  const library = useLibrary()
  const custom = library.active
  const [mode, choose] = useState<Mode>('omni')
  const [drafts, setDrafts] = useState({ omni: empty(), frames: empty(), start: empty() })
  const [duration, setDuration] = useState(5)
  const [ratio, setRatio] = useState('9:16')
  const [enhance, setEnhance] = useState(false)
  const [error, fail] = useState('')
  const key = useRef('')
  const { prompt, media } = drafts[mode]
  const characters = references(prompt, custom)
  const options: Options = { mode, prompt, duration, ratio, enhance }
  const describe = (items: Media[]) =>
    items.map(({ kind, file }) => ({ kind, type: file.type, size: file.size }))
  const issue = inspectStudio(options, describe(media), custom)
  const frames = mode === 'frames'
  const uploads = media.filter((m) => m.kind !== 'first' && m.kind !== 'last')
  const ordinal = (item: Media) =>
    media.slice(0, media.indexOf(item)).filter((m) => m.kind === item.kind).length + 1
  const names = uploads.map((item) => mediaName(item.kind as 'image' | 'audio' | 'video', ordinal(item)))
  function reset() {
    key.current = ''
    clear()
    fail('')
  }
  function update(patch: Partial<Draft>) {
    reset()
    setDrafts((prev) => ({ ...prev, [mode]: { ...prev[mode], ...patch } }))
  }
  function pick(kind: Kind, files: File[]) {
    if (!files.length) return
    const single = ['first', 'last', 'video'].includes(kind)
    const list = [
      ...media.filter((m) => !single || m.kind !== kind),
      ...files.map((file) => ({ file, kind, id: crypto.randomUUID() })),
    ]
    const reason = inspectStudio(
      {
        ...options,
        prompt:
          references(prompt, custom)
            .map((p) => '@' + p.name)
            .join(' ') + ' 预览素材列表',
      },
      describe(list),
      custom,
    )
    if (reason && !reason.startsWith('请先') && !reason.startsWith('请用')) return fail(reason)
    update({ media: list })
  }
  function remove(item: Media) {
    update({ media: media.filter((m) => m !== item), prompt: forgetUpload(prompt, item.kind, ordinal(item)) })
  }
  function picker(kind: Kind, caption: string) {
    return (
      <label className="st-add">
        <input
          aria-label={caption}
          type="file"
          accept={accept[kind]}
          multiple={kind === 'image' || kind === 'audio'}
          onChange={(e) => {
            pick(kind, Array.from(e.currentTarget.files ?? []))
            e.currentTarget.value = ''
          }}
        />
        <span aria-hidden="true">＋</span>
        {caption}
      </label>
    )
  }
  function anchor(kind: 'first' | 'last') {
    const item = media.find((m) => m.kind === kind)
    return (
      <div className="st-anchor">
        {item && (
          <>
            <Preview file={item.file} />
            <button type="button" onClick={() => remove(item)} aria-label={'移除' + labels[kind]}>
              ×
            </button>
          </>
        )}
        {picker(kind, (item ? '更换' : '上传') + labels[kind])}
        {!item && <small>{kind === 'first' ? '必选' : '可选'}</small>}
      </div>
    )
  }
  async function generate() {
    if (busy || issue || !enabled || seconds < duration) return
    const body = new FormData()
    body.set('settings', JSON.stringify(options))
    for (const { kind, file } of media) body.append(kind, file)
    key.current ||= crypto.randomUUID()
    if (await submit(body, key.current)) key.current = ''
  }
  return (
    <fieldset className="st-work" disabled={busy}>
      <fieldset className="st-tabs" aria-label="生成模式">
        {(Object.keys(modes) as Mode[]).map((m) => (
          <button
            type="button"
            key={m}
            aria-pressed={mode === m}
            onClick={() => {
              reset()
              choose(m)
            }}
          >
            {modes[m]}
          </button>
        ))}
      </fieldset>
      <p>{helper[mode]}</p>
      {mode !== 'omni' && (
        <div className="st-anchors">
          {anchor('first')}
          {frames && anchor('last')}
        </div>
      )}
      <label htmlFor="studio-prompt">镜头描述</label>
      {frames ? (
        <textarea
          id="studio-prompt"
          value={prompt}
          maxLength={1400}
          onChange={(e) => update({ prompt: e.target.value })}
          placeholder="描述从开场到结束的动作、表情和镜头变化。"
        />
      ) : (
        <CharacterInput
          studio
          mediaNames={names}
          id="studio-prompt"
          value={prompt}
          maxLength={1400}
          onValue={(prompt) => update({ prompt })}
          placeholder="描述人物、动作和场景。输入 @ 选择角色，写明何时入场。"
        />
      )}
      {!frames && (
        <>
          <div className="st-tools">
            {picker('image', '添加参考图')}
            {mode === 'omni' && (
              <>
                {picker('video', '添加视频')}
                {picker('audio', '添加音频')}
              </>
            )}
          </div>
          <div className="st-tray">
            {characters.map((p) => (
              <div key={p.id}>
                <PortraitImage role={p} />
                <span>@{p.name}</span>
                <button
                  type="button"
                  aria-label={'移除' + p.name}
                  onClick={() =>
                    update({
                      prompt: replaceReferences(
                        prompt,
                        (q) => (q.id === p.id ? q.name : '@' + q.name),
                        custom,
                      ),
                    })
                  }
                >
                  ×
                </button>
              </div>
            ))}
            {uploads.map((m, n) => (
              <div key={m.id} className={m.kind === 'image' ? '' : 'st-wide'}>
                <Preview file={m.file} />
                <span>
                  @{names[n]} · {m.file.name}
                </span>
                <button type="button" aria-label={'移除' + m.file.name} onClick={() => remove(m)}>
                  ×
                </button>
              </div>
            ))}
          </div>
        </>
      )}
      <small>
        {frames ? '图片支持 JPG、PNG、WebP。' : '角色与参考图合计最多 9 张。'}每张图 ≤ 4 MB
        {mode === 'omni' ? '，可加 1 段 MP4 和 3 段 MP3 或 WAV' : ''}，合计 ≤ 24 MB。
      </small>
      {error && <p role="alert">{error}</p>}
      <div className="st-settings">
        <label>
          画幅{' '}
          <select
            value={ratio}
            onChange={(e) => {
              reset()
              setRatio(e.target.value)
            }}
          >
            {ratios.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        <label>
          时长{' '}
          <select
            value={duration}
            onChange={(e) => {
              reset()
              setDuration(Number(e.target.value))
            }}
          >
            {Array.from({ length: 14 }, (_, i) => i + 2).map((s) => (
              <option key={s} value={s}>
                {s} 秒
              </option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={enhance}
            onChange={(e) => {
              reset()
              setEnhance(e.target.checked)
            }}
          />{' '}
          智能提示词优化
        </label>
      </div>
      <p>
        VGenV Fast · 768p · 预计 ¥{(duration * 0.02).toFixed(2)} · 可用 {seconds} 秒
      </p>
      <small>
        点击生成后，描述和所选素材将发送至 VGenV。成功扣 {duration}{' '}
        秒。已提交的任务即使取消也可能产生接口费用。
      </small>
      <button
        className="st-go"
        type="button"
        disabled={!enabled || busy || !!issue || seconds < duration}
        onClick={() => void generate()}
      >
        {busy ? '处理中…' : '生成 ' + duration + ' 秒视频'}
      </button>
      <small role="status">
        {!enabled ? '本地视频服务未启用。' : seconds < duration ? '可用秒数不足。' : issue}
      </small>
    </fieldset>
  )
}
