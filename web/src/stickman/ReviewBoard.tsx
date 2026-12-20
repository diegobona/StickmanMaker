import { useEffect, useRef, useState } from 'react'
import { ShotPortraits } from './ShotPortraits.tsx'
import type { GuideBoard, GuideFrame, PortraitPicks } from './guided.ts'
import './guided.css'

export type Attempt = { body?: string; key?: string }
type Item = {
  incoming?: GuideFrame
  problem?: { code: string; detail: string }
  portraits?: PortraitPicks
  frame: string
  motion: string
  cast: string[]
  selected?: GuideFrame
  attempt: Attempt
}
export type Draft = {
  input: string
  editor?: string
  board: GuideBoard
  items: Item[]
  confirm: Attempt
  restored?: boolean
}
type Props = {
  initial: Draft
  scope: string
  busy: boolean
  active: boolean
  messages: Record<string, string>
  back: (latest: Draft) => void
  accepted: (id: string) => void
  run: (fn: () => Promise<void>) => Promise<void>
}

const prefix = '/api/stickman/guide/'
const storageKey = (scope: string) => 'stickman.storyboard.1.' + scope
export function remember(scope: string, draft?: Draft) {
  try {
    if (draft) sessionStorage.setItem(storageKey(scope), JSON.stringify(draft))
    else sessionStorage.removeItem(storageKey(scope))
  } catch {
    /* Private windows may have session storage disabled. */
  }
}
export function recover(scope: string): Draft | undefined {
  try {
    const d = JSON.parse(sessionStorage.getItem(storageKey(scope)) ?? 'null')
    if (d?.items?.length && d.items.length === d.board?.shots?.length) return d
  } catch {}
}
export function steps(current: number) {
  return (
    <ol className="guide-steps">
      {['写内容', '确认剧本', '预览分镜', '生成视频'].map((s, i) => (
        <li key={s} aria-current={i === current ? 'step' : undefined}>
          <span>{i < current ? '✓' : i + 1}</span>
          {s}
        </li>
      ))}
    </ol>
  )
}
class FrameProblem extends Error {
  detail: string
  constructor(code: string, d?: { http?: number; providerCode?: string; request?: string }) {
    super(code)
    this.detail = [
      d?.http ? 'HTTP ' + d.http : '',
      d?.providerCode,
      d?.request ? '请求编号 ' + d.request : '',
    ]
      .filter(Boolean)
      .join(' · ')
  }
}

// The local reservation checks the same request key and body on every replay.
async function guideFetch(path: string, options: RequestInit, read: 'asset' | 'json', retry: boolean) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(prefix + path, options)
      if (
        !attempt &&
        retry &&
        [502, 503, 504].includes(response.status) &&
        !response.headers.has('Retry-After')
      ) {
        await response.body?.cancel().catch(() => {})
      } else {
        if (read === 'asset') return { response }
        return { response, value: await response.json() }
      }
    } catch (e) {
      if (attempt || !retry) throw e
    }
    await new Promise((resolve) => setTimeout(resolve, 350))
  }
}
export async function postGuide<T>(
  scope: string,
  path: string,
  data: unknown,
  attempt: Attempt,
  save?: () => void,
): Promise<T> {
  const body = JSON.stringify(data)
  if (attempt.body !== body || !attempt.key) {
    attempt.body = body
    attempt.key = crypto.randomUUID()
    save?.()
  }
  const { response: res, value } = await guideFetch(
    path,
    {
      method: 'POST',
      body,
      headers: {
        'Content-Type': 'application/json',
        'X-Account-Scope': scope,
        'Idempotency-Key': attempt.key,
      },
    },
    'json',
    path === 'frame',
  )
  if (!res.ok) {
    if (res.status < 500 && value.error !== 'guide_pending') attempt.key = undefined
    if (path === 'frame') throw new FrameProblem(value.error, value.diagnostic)
    throw Error(value.error)
  }
  return value
}
async function asset(scope: string, name: string) {
  const picture = name.startsWith('picture/')
  const { response: res } = await guideFetch(
    name,
    { cache: 'no-store', headers: { 'X-Account-Scope': scope } },
    'asset',
    picture,
  )
  if (!res.ok) throw Error('guide_missing')
  const url = URL.createObjectURL(await res.blob())
  if (picture) {
    const img = new Image()
    img.src = url
    try {
      await img.decode()
    } catch {
      URL.revokeObjectURL(url)
      throw Error('guide_missing')
    }
  }
  return url
}
async function crop(file: File) {
  if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 4194304) throw Error('guide_upload')
  const photo = await createImageBitmap(file).catch(() => {
    throw Error('guide_upload')
  })
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 940
    canvas.height = 1672
    const scale = Math.max(canvas.width / photo.width, canvas.height / photo.height)
    const w = photo.width * scale,
      h = photo.height * scale
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(photo, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h)
    return canvas.toDataURL('image/jpeg', 0.94).split(',')[1]
  } finally {
    photo.close()
  }
}
const dirty = (item: Item) =>
  item.selected &&
  (item.selected.frame !== item.frame ||
    item.selected.cast.join() !== item.cast.join() ||
    item.cast.some((k) => item.portraits?.[k] !== item.selected?.portraits?.[k]))
const valid = (item: Item) =>
  item.selected && !item.incoming && !dirty(item) && item.motion.trim() && item.motion.length <= 800
export function ReviewBoard({ initial, scope, busy, active, messages, back, accepted, run }: Props) {
  const { board } = initial
  const { shots, duration } = board
  const draft = useRef(initial)
  const [items, setItems] = useState(initial.items)
  const [images, setImages] = useState<Record<number, string>>({})
  const urls = useRef(new Map<number, string>())
  const [errors, fail] = useState<Record<number, string>>({})
  const [audio, setAudio] = useState('')
  const [time, seek] = useState(0)
  const [edit, editAt] = useState(0)
  const [error, warn] = useState('')
  const [pending, wait] = useState(new Set(shots.map((_, n) => n)))
  const player = useRef<HTMLAudioElement>(null)
  const mounted = useRef(false)
  const started = useRef(false)
  const upload = useRef<HTMLInputElement>(null)
  const save = () => remember(scope, draft.current)
  const patch = (n: number, change: Partial<Item>) => {
    const items = draft.current.items.slice()
    const clear = 'frame' in change || 'cast' in change || 'portraits' in change
    items[n] = { ...items[n], ...(clear ? { problem: undefined } : {}), ...change }
    draft.current = { ...draft.current, items }
    setItems(items)
    save()
  }
  async function readAudio() {
    fail((old) => ({ ...old, [-1]: '' }))
    try {
      const url = await asset(scope, 'audio/' + board.id)
      if (!mounted.current) return URL.revokeObjectURL(url)
      urls.current.set(-1, url)
      setAudio(url)
    } catch {
      fail((old) => ({ ...old, [-1]: '配音加载失败' }))
    }
  }
  async function draw(n: number, kind: 'start' | 'fetch' | 'draw' | 'upload', file?: File) {
    const slot = draft.current.items[n]
    wait((old) => new Set(old).add(n))
    fail((old) => ({ ...old, [n]: '' }))
    try {
      let selected = kind === 'fetch' ? (slot.incoming ?? slot.selected) : slot.selected
      if (kind === 'start' && initial.restored && !selected) return
      if (kind === 'draw' || kind === 'upload' || !selected) {
        const upload = file ? await crop(file) : undefined
        selected = await postGuide<GuideFrame>(
          scope,
          'frame',
          { id: board.id, index: n, frame: slot.frame, cast: slot.cast, portraits: slot.portraits, upload },
          upload ? {} : slot.attempt,
          save,
        )
        if (!mounted.current) return
        // Keep the confirmed frame until its replacement has loaded and decoded.
        patch(n, { incoming: selected, attempt: {}, problem: undefined })
      }
      const url = await asset(scope, 'picture/' + selected.id)
      if (!mounted.current) return URL.revokeObjectURL(url)
      if (kind !== 'start' || !initial.restored)
        patch(n, { selected, incoming: undefined, problem: undefined })
      const old = urls.current.get(n)
      urls.current.set(n, url)
      setImages((old) => ({ ...old, [n]: url }))
      if (old) URL.revokeObjectURL(old)
    } catch (e) {
      if (!mounted.current) return
      const code = (e as Error).message
      const current = draft.current.items[n]
      if (current.incoming || kind === 'fetch' || (kind === 'start' && initial.restored)) {
        fail((old) => ({ ...old, [n]: current.incoming ? '新图已生成，预览加载失败。' : '图片加载失败。' }))
      } else {
        patch(n, {
          problem: {
            code: messages[code] ? code : 'guide_connection',
            detail: e instanceof FrameProblem ? e.detail : '',
          },
        })
      }
    } finally {
      if (mounted.current)
        wait((old) => {
          const next = new Set(old)
          next.delete(n)
          return next
        })
    }
  }
  // Each board mounts from an explicit plan or restore action. A restored board only reads existing assets.
  // biome-ignore lint/correctness/useExhaustiveDependencies: board.id is the React key and the immutable plan boundary
  useEffect(() => {
    mounted.current = true
    if (!started.current) {
      started.current = true
      void readAudio()
      const queue = shots.map((_, n) => n)
      const process = async () => {
        while (queue.length && mounted.current) await draw(queue.shift()!, 'start')
      }
      for (let n = 0; n < 3; n++) void process()
    }
    const all = urls.current
    return () => {
      mounted.current = false
      for (const url of all.values()) URL.revokeObjectURL(url)
    }
  }, [])
  useEffect(() => {
    if (!active) player.current?.pause()
  }, [active])
  function jump(n: number) {
    player.current?.pause()
    if (player.current) player.current.currentTime = shots[n].at
    editAt(n)
    seek(shots[n].at)
  }
  const current = shots.reduce((last, s, i) => (time >= s.at ? i : last), 0)
  const caption = board.captions.find((c) => c.a <= time && time < c.b)
  const shot = shots[edit],
    item = items[edit]
  function playback(audio: HTMLAudioElement) {
    seek(audio.currentTime)
    if (!audio.paused) editAt(shots.reduce((last, s, i) => (audio.currentTime >= s.at ? i : last), 0))
  }
  const lines =
    shot.dialogue ??
    board.captions
      .filter((c) => c.a < shot.end && c.b > shot.at)
      .map((c) => ({ start: c.a, speaker: '', before: '', spoken: c.text, after: '' }))
  const locked = busy || pending.has(edit)
  const missing = items.findIndex((v, n) => !valid(v) || !images[n])
  const done = items.filter((v, n) => valid(v) && images[n]).length
  const ready = missing < 0 && !pending.size && !!audio
  function confirm() {
    if (!ready || busy) return
    player.current?.pause()
    warn('')
    void run(async () => {
      try {
        const result = await postGuide<{ id: string }>(
          scope,
          'confirm',
          { id: board.id, choices: items.map((v) => ({ id: v.selected!.id, motion: v.motion })) },
          draft.current.confirm,
          save,
        )
        remember(scope)
        accepted(result.id)
      } catch (e) {
        save()
        warn(messages[(e as Error).message] ?? '提交结果未确认。请再次点击，系统会核对同一次请求。')
      }
    })
  }
  return (
    <div className="sm-compose guide">
      {steps(2)}
      <div className="guide-head">
        <b>分镜预览 · {duration} 秒</b>
        <button type="button" disabled={busy || !!pending.size} onClick={() => back(draft.current)}>
          返回改稿
        </button>
      </div>
      <p role="status">
        已就绪 {done} / {shots.length} ·{' '}
        {pending.size ? '正在准备画面…' : '首帧配合实际音轨播放，确认后才生成动作。'}
      </p>
      <div className="guide-stage">
        {images[current] ? (
          <img src={images[current]} alt={'镜头 ' + (current + 1) + ' 首帧'} />
        ) : (
          <span>{pending.has(current) ? '准备画面中…' : '等待补图'}</span>
        )}
        <small>
          镜头 {current + 1} / {shots.length}
        </small>
        {caption && <b>{caption.text}</b>}
      </div>
      {audio && (
        <audio
          controls
          ref={player}
          src={audio}
          aria-label="预览配音和配乐"
          onTimeUpdate={(e) => playback(e.currentTarget)}
          onError={() => {
            fail((old) => ({ ...old, [-1]: '音频读取失败' }))
            setAudio('')
          }}
        >
          <track kind="captions" />
        </audio>
      )}
      {errors[-1] && (
        <button type="button" onClick={() => void readAudio()}>
          重新加载音轨
        </button>
      )}
      <div className="guide-strip">
        {shots.map((s, n) => (
          <button
            type="button"
            key={s.at}
            aria-label={'镜头 ' + (n + 1)}
            aria-pressed={edit === n}
            onClick={() => jump(n)}
          >
            {images[n] ? <img src={images[n]} alt="" /> : <span>{pending.has(n) ? '…' : '补图'}</span>}
            <b>
              {n + 1}
              {!pending.has(n) && (!images[n] || !valid(items[n])) ? ' !' : ''}
            </b>
          </button>
        ))}
      </div>
      <fieldset disabled={locked} className="guide-edit" key={edit} onFocus={() => player.current?.pause()}>
        <legend>
          镜头 {edit + 1} · {shot.at}–{shot.end} 秒
        </legend>
        <ShotPortraits
          board={board}
          index={edit}
          cast={item.cast}
          portraits={item.portraits}
          selected={item.selected}
          change={(cast, portraits) => patch(edit, { cast, portraits })}
        />
        {shot.mixedLooks && (
          <p className="sr-tip">同一角色在这段有多种造型。点「换造型」选定本镜使用的一种。</p>
        )}
        {lines.length > 0 && (
          <details className="shot-section">
            <summary>查看本镜台词</summary>
            <div className="shot-lines">
              {lines.map((c) => (
                <p key={c.start}>
                  {c.speaker && <b>{c.speaker}</b>}
                  <span>
                    {c.before}
                    <mark>{c.spoken}</mark>
                    {c.after}
                  </span>
                </p>
              ))}
              <small>
                {lines.some((c) => c.before || c.after) && '高亮部分在这一镜播放。'}修改台词请返回改稿。
              </small>
            </div>
          </details>
        )}
        <details
          className="shot-section"
          onToggle={(e) => {
            if (e.currentTarget.open) player.current?.pause()
          }}
        >
          <summary>编辑画面与动作</summary>
          <label>
            <span>
              画面描述<small>修改后需重画</small>
            </span>
            <textarea
              value={item.frame}
              maxLength={850}
              onChange={(e) => patch(edit, { frame: e.target.value })}
            />
          </label>
          <label>
            <span>
              动作与运镜<small>修改后无需重画</small>
            </span>
            <textarea
              value={item.motion}
              maxLength={800}
              onChange={(e) => patch(edit, { motion: e.target.value })}
            />
          </label>
        </details>
        {item.problem && !locked && !errors[edit] && (
          <>
            <p role="alert">
              {messages[item.problem.code] ?? '请求中断，请重试。'}
              {images[edit] ? ' 已保留上次的图片。' : ''}
            </p>
            {item.problem.detail && (
              <details>
                <summary>错误详情</summary>
                <p style={{ overflowWrap: 'anywhere' }}>{item.problem.detail}</p>
              </details>
            )}
          </>
        )}
        {errors[edit] && (
          <p role="alert">
            {errors[edit]}
            {images[edit] ? ' 已保留上次的图片。' : ''}
          </p>
        )}
        {item.incoming && !locked && (
          <div className="guide-tools">
            <button type="button" onClick={() => void draw(edit, 'fetch')}>
              重新加载新图（不收费）
            </button>
            {item.selected ? (
              <button
                type="button"
                onClick={() => {
                  patch(edit, {
                    incoming: undefined,
                    frame: item.selected!.frame,
                    cast: item.selected!.cast,
                    portraits: item.selected!.portraits,
                  })
                  fail((old) => ({ ...old, [edit]: '' }))
                }}
              >
                保留原图
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  patch(edit, { incoming: undefined })
                  fail((old) => ({ ...old, [edit]: '' }))
                }}
              >
                放弃新图，改用上传或重画
              </button>
            )}
          </div>
        )}
        {!item.incoming && item.selected && !images[edit] && !locked && (
          <button type="button" onClick={() => void draw(edit, 'fetch')}>
            重新加载图片
          </button>
        )}
        {!item.frame.trim() && <p role="alert">请在「编辑画面与动作」中填写画面描述。</p>}
        {!item.incoming && !locked && dirty(item) && (
          <div className="shot-change" role="status">
            <span>{images[edit] ? '预览仍是原图，重画后更新。' : '修改后需重画或上传新图。'}</span>
            <button
              type="button"
              onClick={() =>
                patch(edit, {
                  frame: item.selected!.frame,
                  cast: item.selected!.cast,
                  portraits: item.selected!.portraits,
                })
              }
            >
              撤销画面修改
            </button>
          </div>
        )}
        {!item.motion.trim() ? (
          <p role="alert">请在「编辑画面与动作」中填写动作说明。</p>
        ) : (
          item.motion !== shot.motion &&
          !dirty(item) &&
          !item.incoming && (
            <p role="status" className="shot-note">
              动作已改，生成视频时生效。
            </p>
          )
        )}
        {!item.incoming && (
          <div className="guide-tools shot-tools">
            <button
              type="button"
              className="shot-draw"
              disabled={!item.frame.trim()}
              onClick={() => void draw(edit, 'draw')}
            >
              {item.attempt.key &&
              item.attempt.body ===
                JSON.stringify({
                  id: board.id,
                  index: edit,
                  frame: item.frame,
                  cast: item.cast,
                  portraits: item.portraits,
                })
                ? '重试同一请求 · 不重复生图'
                : (item.selected ? '重画这一镜' : '生成这一镜') + ' · ¥0.02'}
            </button>
            <button
              type="button"
              title="4 MB 以内的 JPG 或 PNG，居中裁成竖屏"
              disabled={!item.frame.trim()}
              onClick={() => upload.current?.click()}
            >
              上传替换
            </button>
            <input
              ref={upload}
              type="file"
              hidden
              accept="image/jpeg,image/png"
              aria-label="上传替换首帧"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void draw(edit, 'upload', f)
                e.target.value = ''
              }}
            />
          </div>
        )}
      </fieldset>
      {missing >= 0 && !pending.size && (
        <button type="button" className="sm-fit" onClick={() => jump(missing)}>
          检查第 {missing + 1} 镜
        </button>
      )}
      <p className="sm-terms">
        VGenV Fast 约 ¥{(duration * 0.02).toFixed(2)} · 沿用首帧和原配音，发送出镜对白引导口型。成功扣{' '}
        {duration} 秒，已提交的接口可能收费。
      </p>
      {error && <p role="alert">{error}</p>}
      <button className="sm-submit" type="button" disabled={busy || !ready} onClick={confirm}>
        {busy ? '正在提交…' : '确认分镜，生成 ' + duration + ' 秒视频'}
      </button>
    </div>
  )
}
