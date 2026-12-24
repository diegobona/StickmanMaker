import { useStudioLocale } from './studioLocale'
import { createContext, useContext, useState, useRef, useEffect, type ReactNode } from 'react'
import { imageMessages, isImageCode } from './imageMessages.ts'
import type { PortraitNotes } from './portraitVision.ts'
import { registry, validName, type Profile, type Personal } from './identities.ts'
import './library.css'

const api = '/api/stickman/library'
type Payload = { profiles: Personal[]; ai: boolean }
type OnSaved = (role: Personal) => void
type Library = {
  roles: Personal[]
  active: Personal[]
  ready: boolean
  error: string
  create: (done?: OnSaved) => void
  archive: (role: Personal) => Promise<void>
  reload: () => void
  request: (path: string, init?: RequestInit) => Promise<Response>
}
const LibraryContext = createContext<Library | null>(null)
export const useLibrary = () => useContext(LibraryContext)!
const errors: Record<string, string> = {
  ...imageMessages,
  role_name: '请使用 1–12 个汉字或 1–16 个英文字母，避开预设角色和保留名称。',
  role_exists: '该名称已使用，请换一个名字或恢复已收起的角色。',
  role_offline: 'AI 生图暂未启用，可改用上传图片。',
  role_file: '请使用有效的 PNG、JPG 或 WebP 图片。',
  role_vision: '本地外观识别暂时不可用。可手填外观，参考图仍可使用。',
  role_draw: '生图失败，请检查描述后再试。已发送的请求可能收费。',
  role_missing: '角色不存在或无权查看。',
  guide_pending: '请求处理中，稍后重试即可查询本次结果。',
  scope_changed: '账户已切换，请刷新。',
}
function message(e: unknown) {
  return errors[(e as Error).message] ?? '请求未完成，请检查连接后重试。'
}
function post(data: unknown, key = crypto.randomUUID() as string): RequestInit {
  return {
    method: 'POST',
    body: JSON.stringify(data),
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
  }
}
export function LibraryProvider({ scope, children }: { scope: string; children: ReactNode }) {
  const [data, set] = useState<Payload>()
  const [issue, warn] = useState('')
  const [rev, reload] = useState(0)
  const [dialog, show] = useState<{ done?: OnSaved }>()
  const request = async (path: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers)
    headers.set('X-Account-Scope', scope)
    const res = await fetch(api + path, { ...init, headers, cache: 'no-store' })
    if (!res.ok) throw Error((await res.json()).error)
    return res
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: bound to the account scope and explicit refreshes
  useEffect(() => {
    if (!scope) return
    const control = new AbortController()
    warn('')
    void request('', { signal: control.signal })
      .then(async (res) => {
        const next = await res.json()
        if (!control.signal.aborted) set(next)
      })
      .catch((e) => {
        if (!control.signal.aborted) warn(message(e))
      })
    return () => control.abort()
  }, [scope, rev])
  const roles = data?.profiles ?? []
  const value: Library = {
    roles,
    active: roles.filter((p) => !p.archived),
    ready: !!data,
    error: issue,
    request,
    create: (done) => show({ done }),
    reload: () => reload((v) => v + 1),
    archive: async (role) => {
      const archived = !role.archived
      await request('/archive', post({ id: role.id, archived }))
      set(
        (old) =>
          old && { ...old, profiles: old.profiles.map((p) => (p.id === role.id ? { ...p, archived } : p)) },
      )
    },
  }
  return (
    <LibraryContext.Provider value={value}>
      {children}
      {dialog && (
        <RoleCreator
          enabled={!!data?.ai}
          close={() => show(undefined)}
          done={(role) => {
            set((old) => old && { ...old, profiles: [role, ...old.profiles.filter((p) => p.id !== role.id)] })
            show(undefined)
            dialog.done?.(role)
          }}
        />
      )}
    </LibraryContext.Provider>
  )
}

export function PortraitImage({ role, large = false }: { role: Profile; large?: boolean }) {
  const { ui, roleName } = useStudioLocale()
  const { request } = useLibrary()
  const [uri, set] = useState('')
  const [error, fail] = useState(false)
  const builtin = registry.has(role.id)
  // biome-ignore lint/correctness/useExhaustiveDependencies: account changes remount the entire provider
  useEffect(() => {
    if (builtin) return
    const control = new AbortController()
    let url = ''
    void request('/' + role.id, { signal: control.signal })
      .then((r) => r.blob())
      .then((blob) => {
        if (!control.signal.aborted) {
          url = URL.createObjectURL(blob)
          set(url)
        }
      })
      .catch(() => {
        if (!control.signal.aborted) fail(true)
      })
    return () => {
      control.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [role.id, builtin])
  const src = builtin ? '/characters/v1/' + (large ? '' : 'thumb/') + role.id + '.png' : uri
  return src ? (
    <img
      src={src}
      width={large ? 216 : 64}
      height={large ? 324 : 96}
      alt={large ? roleName(role) + ' ' + ui('标准形象') : ''}
    />
  ) : (
    <span>{error ? ui('加载失败') : '…'}</span>
  )
}

async function normalize(file: Blob) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024)
    throw Error('role_file')
  const photo = await createImageBitmap(file).catch(() => {
    throw Error('role_file')
  })
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 1536
    const factor = Math.min(1024 / photo.width, 1536 / photo.height)
    const w = photo.width * factor,
      h = photo.height * factor
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, 1024, 1536)
    ctx.drawImage(photo, (1024 - w) / 2, (1536 - h) / 2, w, h)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob || blob.size > 4194304) throw Error('role_file')
    return blob
  } finally {
    photo.close()
  }
}
function RoleCreator({ enabled, close, done }: { enabled: boolean; close: () => void; done: OnSaved }) {
  const { ui } = useStudioLocale()
  const { request, roles } = useLibrary()
  const modal = useRef<HTMLDialogElement>(null)
  const [origin, choose] = useState<'ai' | 'upload'>('upload')
  const [name, rename] = useState('')
  const [description, describe] = useState('')
  const [pictures, update] = useState<{ upload?: Blob; ai?: Blob }>({})
  const [url, view] = useState('')
  const [waiting, wait] = useState('')
  const [warning, warn] = useState('')
  const preview = useRef<{ text: string; key: string } | undefined>(undefined)
  const saving = useRef('')
  const busy = !!waiting
  const picture = pictures[origin]
  const duplicate = roles.some((p) => p.name.toLowerCase() === name.trim().toLowerCase())
  const problem = !name.trim()
    ? ''
    : !validName(name.trim())
      ? errors.role_name
      : duplicate
        ? errors.role_exists
        : ''
  useEffect(() => {
    const el = modal.current!
    el.showModal()
    return () => el.close()
  }, [])
  useEffect(() => {
    saving.current = ''
    const url = picture ? URL.createObjectURL(picture) : ''
    view(url)
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [picture])
  async function select(file?: File) {
    if (busy) return
    wait(file ? '正在处理图片…' : '正在绘制角色…')
    warn('')
    try {
      let blob: Blob
      if (file) blob = file
      else {
        if (preview.current?.text !== description)
          preview.current = { text: description, key: crypto.randomUUID() }
        blob = await (await request('/generate', post({ description }, preview.current.key))).blob()
        preview.current = undefined
      }
      const result = await normalize(blob)
      update((old) => ({ ...old, [origin]: result }))
    } catch (e) {
      if ((e as Error).message === 'role_draw' || isImageCode((e as Error).message))
        preview.current = undefined
      warn(message(e))
    } finally {
      wait('')
    }
  }
  async function save() {
    if (!picture || busy || problem || !name.trim()) return
    wait('正在保存并在本机识别外观…')
    warn('')
    const form = new FormData()
    form.set('name', name.trim())
    form.set('origin', origin)
    form.set('image', picture, 'portrait.png')
    saving.current ||= crypto.randomUUID()
    try {
      const res = await request('/save', {
        method: 'POST',
        body: form,
        headers: { 'Idempotency-Key': saving.current },
      })
      done(await res.json())
    } catch (e) {
      warn(message(e))
    } finally {
      wait('')
    }
  }
  return (
    <dialog
      ref={modal}
      className="rl-dialog"
      aria-label={ui('创建定制角色')}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <h2>{ui('创建定制角色')}</h2>
      <fieldset disabled={busy}>
        <label>
          {ui('角色名称')}
          <input
            type="text"
            maxLength={16}
            placeholder={ui('给角色起个名字')}
            value={name}
            onChange={(e) => {
              saving.current = ''
              rename(e.target.value)
              warn('')
            }}
          />
        </label>
        {problem && <p role="alert">{problem}</p>}
        <div className="rl-tabs">
          {(['upload', 'ai'] as const).map((o) => (
            <button
              key={o}
              type="button"
              aria-pressed={o === origin}
              onClick={() => {
                choose(o)
                warn('')
              }}
            >
              {o === 'ai' ? ui('AI 生成') : ui('上传图片')}
            </button>
          ))}
        </div>
        {origin === 'upload' ? (
          <>
            <label>
              {ui('选择角色图')}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const f = e.currentTarget.files?.[0]
                  e.currentTarget.value = ''
                  if (f) void select(f)
                }}
              />
            </label>
            <p>{ui('建议用单人全身图。支持 JPG、PNG、WebP，最大 8 MB。')}</p>
          </>
        ) : (
          <>
            <label>
              {ui('描述外形')}
              <textarea
                placeholder={ui('写下发型、服饰、标志性配件，系统会统一成火柴人画风。')}
                maxLength={500}
                value={description}
                onChange={(e) => describe(e.target.value)}
              />
            </label>
            <button type="button" disabled={!enabled || !description.trim()} onClick={() => void select()}>
              {pictures.ai ? ui('重新生成') : ui('生成形象')} {ui('· 约 ¥0.02')}
            </button>
            {!enabled && <p>{errors.role_offline}</p>}
            <p>{ui('只发送外形描述。每次点击生图可能产生接口费用。')}</p>
          </>
        )}
        {url && <img src={url} alt={ui('待保存的角色预览')} className="rl-sample" />}
        {picture && <p>{ui('保存时在本机识别外观。可在角色库中修改描述。')}</p>}
        {waiting && <p role="status">{ui(waiting)}</p>}
        {warning && <p role="alert">{ui(warning)}</p>}
        <div className="rl-actions">
          <button type="button" onClick={close}>
            {ui('取消')}
          </button>
          <button type="button" disabled={!picture || !!problem || !name.trim()} onClick={() => void save()}>
            {ui('保存角色')}
          </button>
        </div>
      </fieldset>
    </dialog>
  )
}

function PortraitDetails({ role }: { role: Personal }) {
  const { ui } = useStudioLocale()
  const { request } = useLibrary()
  const call = useRef(request)
  call.current = request
  const [notes, update] = useState<PortraitNotes>()
  const [draft, edit] = useState('')
  const [busy, wait] = useState(true)
  const [error, warn] = useState('')
  useEffect(() => {
    const ctrl = new AbortController()
    call
      .current('/traits/' + role.id, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((data: PortraitNotes | null) => {
        if (!ctrl.signal.aborted && data) {
          update(data)
          edit(data.description)
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) warn('读取外观失败，稍后再试。')
      })
      .finally(() => {
        if (!ctrl.signal.aborted) wait(false)
      })
    return () => ctrl.abort()
  }, [role.id])
  async function submit(analyze = false) {
    warn('')
    wait(true)
    try {
      const res = await request(
        '/traits',
        post({ id: role.id, description: analyze ? undefined : draft.trim() }),
      )
      const data = (await res.json()) as PortraitNotes
      update(data)
      edit(data.description)
    } catch (e) {
      warn(message(e))
    } finally {
      wait(false)
    }
  }
  return (
    <div className="rl-notes">
      <label>
        {ui('外观描述')}
        <textarea
          maxLength={400}
          disabled={busy}
          aria-label={ui('外观描述')}
          value={draft}
          placeholder={ui('可补充发型、服装、配饰或需要保留的特征')}
          onChange={(e) => edit(e.target.value)}
        />
      </label>
      <p role="status">
        {busy
          ? ui('处理中…')
          : notes
            ? (notes.source === 'vision' ? ui('已在本机识别，可修改') : ui('已保存手动描述')) + ui('。用于新分镜。')
            : ui('尚未识别，首次生成分镜时会自动尝试。')}
      </p>
      {error && <p role="alert">{ui(error)}</p>}
      {!notes && !draft && !busy && (
        <button type="button" onClick={() => void submit(true)}>
          {ui('在本机识别外观')}
        </button>
      )}
      {draft.trim() && draft.trim() !== notes?.description && (
        <button type="button" disabled={busy} onClick={() => void submit()}>
          {ui('保存外观')}
        </button>
      )}
    </div>
  )
}
export function LibraryPage() {
  const { ui, roleName } = useStudioLocale()
  const lib = useLibrary()
  const [mine, tab] = useState(false)
  const [query, search] = useState('')
  const [id, focus] = useState('')
  const [archived, toggle] = useState(false)
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const show = (mine: boolean) => {
    tab(mine)
    focus('')
    search('')
    warn('')
    toggle(false)
  }
  const list: Profile[] = mine ? lib.roles.filter((p) => p.archived === archived) : [...registry.values()]
  const matches = list.filter(
    (p) =>
      (p.name + " " + p.en).toLowerCase().includes(query.trim().toLowerCase()) || p.id.includes(query.trim().toLowerCase()),
  )
  const selected = matches.find((p) => p.id === id) ?? matches[0]
  const personal = lib.roles.find((p) => p.id === selected?.id)
  return (
    <div className="rl-page">
      <div className="rl-bar">
        <h1>{ui('角色库')}</h1>
        <button
          type="button"
          disabled={!lib.ready}
          onClick={() =>
            lib.create((p) => {
              show(true)
              focus(p.id)
            })
          }
        >
          {ui('＋ 创建角色')}
        </button>
      </div>
      <div className="rl-tabs">
        <button type="button" aria-pressed={!mine} onClick={() => show(false)}>
          {ui('公共角色')}
        </button>
        <button type="button" aria-pressed={mine} onClick={() => show(true)}>
          {ui('我的定制角色')}
        </button>
      </div>
      <div className="rl-bar">
        <input
          type="search"
          aria-label={ui('搜索角色')}
          placeholder={ui('搜索角色名称')}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        {mine && (
          <label>
            <input type="checkbox" checked={archived} onChange={(e) => toggle(e.target.checked)} /> {ui('已收起')}
          </label>
        )}
      </div>
      {lib.error && (
        <button type="button" onClick={lib.reload}>
          {ui('重新加载角色库')}
        </button>
      )}
      <div className="rl-layout">
        <div className="rl-list">
          {matches.map((p) => (
            <button type="button" key={p.id} aria-pressed={p === selected} onClick={() => focus(p.id)}>
              <PortraitImage role={p} />
              <span>{roleName(p)}</span>
            </button>
          ))}
          {!matches.length && (
            <p>
              {query
                ? ui('没有匹配的角色。')
                : archived
                  ? ui('暂无已收起角色。')
                  : ui('上传一张图片或用 AI 生成，保存后即可在创作时用 @ 引用。')}
            </p>
          )}
        </div>
        {selected && (
          <div className="rl-detail">
            <PortraitImage key={selected.id} role={selected} large />
            <b>@{roleName(selected)}</b>
            {personal ? (
              <>
                <p>{personal.origin === 'ai' ? ui('AI 生成') : ui('我的上传')} {ui('· 仅自己可见')}</p>
                {!archived && <PortraitDetails key={personal.id} role={personal} />}
                <button
                  disabled={busy}
                  type="button"
                  onClick={async () => {
                    warn('')
                    wait(true)
                    try {
                      await lib.archive(personal)
                      focus('')
                    } catch (e) {
                      warn(message(e))
                    } finally {
                      wait(false)
                    }
                  }}
                >
                  {archived ? ui('恢复角色') : ui('收起角色')}
                </button>
                <p>{ui('收起后不再出现在选角列表，已提交作品不受影响。')}</p>
              </>
            ) : (
              <p>{ui('在创作框输入 @ 即可选用。')}</p>
            )}
            {error && <p role="alert">{ui(error)}</p>}
          </div>
        )}
      </div>
    </div>
  )
}
