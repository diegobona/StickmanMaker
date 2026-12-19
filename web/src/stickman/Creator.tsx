import { useCallback, useEffect, useRef, useState } from 'react'
import { hanCount, validateText } from './create.ts'
import type { Cast, CastVersion } from './cast.ts'
import { CastEditor } from './CastEditor.tsx'
import './creator.css'

type Scope = { accountId: string; scopeVersion: number }
type Item = { id: string; title: string; state: string; stage: string }
type Job = Item & {
  characterVersion: number
  script: string
  error: string | null
  links: Record<string, string>
  shots: { scene: string }[]
}
type Balance = { seconds: number; voice: string; localPlanner?: boolean }
const states: Record<string, string> = {
  queued: '排队中',
  rendering: '正在配音、渲染或质检',
  ready: '已完成',
  failed: '失败',
  cancelled: '已取消',
}
const stages: Record<string, string> = {
  preparing: '准备素材',
  speech: '生成配音',
  backdrops: '匹配与准备场景背景',
  animation: '制作动画与混音',
  saving: '保存视频和字幕',
  verifying: '核对文件',
}
const progress = (item: Item) =>
  item.state === 'rendering' ? (stages[item.stage] ?? states.rendering) : states[item.state]
const messages: Record<string, string> = {
  script_length: '请调整到 60–85 个英文单词。',
  script_zh_length: '请调整到 95–148 个汉字，标点不计入。',
  script_zh_symbols: '请用中文和常用标点，数字请写成汉字。',
  zh_planner: '中文分镜暂不可用，请检查文本模型配置后重试。',
  script_english: '请使用英文正文和常用标点，避免单独的符号。',
  insufficient_credits: '可用秒数不足。',
  container_409: '旁白无法自然适配 30 秒，请调整文案长度。已释放预留。',
  container_422: '配音或画面质检未通过，已释放预留。',
  container_503: '渲染服务暂时无法连接，已释放预留。请稍后重试。',
  container_504: '配音服务超时，已释放预留。请稍后重试。',
  render_failed: '生成中断，已释放预留。请重试。',
  character_conflict: '角色已在其他页面更新，请重新加载最新版本后再编辑。',
  invalid_character: '无法使用这个角色版本，请刷新后重试。',
  scope_changed: '账户已切换，请刷新页面。',
}
const files = [
  ['film.mp4', 'MP4 视频'],
  ['captions.srt', 'SRT 字幕'],
  ['cover.jpg', '封面'],
  ['shots.jpg', '分镜缩略图'],
]
async function api<T>(path: string, scope?: Scope, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  if (scope) headers.set('X-Account-Scope', scope.accountId + ':' + scope.scopeVersion)
  const response = await fetch('/api/' + path, { ...init, headers, cache: 'no-store' })
  if (!response.ok) throw Error((await response.json()).error)
  return response.json()
}
type ReviewNote = { shot?: number; term?: string; code: string }

const reviewAdvice: Record<string, string> = {
  grip: '手和道具可能脱节，请检查接触点。',
  footing: '脚底和支撑面可能错位。',
  subtitle_area: '道具可能进入字幕区域。',
  motion_step: '物件位置变化较快，请检查是否跳动。',
  repeated_view: '连续多次使用同一机位和动作。',
  quantity_limit: '物件数量超出可清晰展示的范围，建议拆分镜头。',
  material_unclear: '材质暂时无法准确表现，请检查物件外观。',
  comparison_unclear: '比较对象或方向不明确，未推断大小或轻重，请补充名称和比较结果。',
  placement_unclear: '放置位置不明确或超出可用位置，请检查道具位置。',
  prop_overlap: '物件画面可能重叠，建议拆开演示。',
  support_gap: '物件和承托面可能脱离，请检查摆放位置。',
  count_mismatch: '画面中的物件数量与计划不符，请复核这个镜头。',
  guest_unavailable: '涉及配角，当前为单人模式。请开启双人模式后重新生成。',
  role_unclear: '角色指代或道具归属不清，请补充谁对谁做了什么。',
  missing_prop: '缺少可用道具，已用动作代替。请改用具体、常见的物品名称后重新生成。',
  unresolved_object: '未识别出可用道具，已用动作代替。请写清操作的物品和动作后重新生成。',
}

function StoryReview({ url }: { url: string }) {
  const [notes, setNotes] = useState<ReviewNote[]>([])
  useEffect(() => {
    const controller = new AbortController()
    setNotes([])
    void fetch(url, { signal: controller.signal, cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((report) => {
        if (!controller.signal.aborted && Array.isArray(report?.warnings)) setNotes(report.warnings)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [url])
  if (!notes.length) return null
  return (
    <aside role="status">
      <strong>建议复看片段</strong>
      <ul>
        {notes.map((note) => (
          <li key={JSON.stringify(note)}>
            {note.code === 'background_fallback'
              ? '部分场景缺少可用背景，已改用内置布景。'
              : note.code === 'planner_fallback'
              ? '未获得有效的 AI 分镜，已使用本地分镜。'
              : `第 ${note.shot} 镜的 “${note.term}” ` +
                (reviewAdvice[note.code] ?? '使用了近似动作，请核对文案。')}
          </li>
        ))}
      </ul>
    </aside>
  )
}
function Result({ job, scope }: { job: Job; scope: Scope }) {
  const [links, setLinks] = useState(job.links)
  const [failed, setFailed] = useState(false)
  // Renew only when needed. Keep an already playing video on its original source.
  useEffect(() => {
    const interval = setInterval(() => {
      void api<Job>('stickman/jobs/' + job.id, scope)
        .then((fresh) => setLinks(fresh.links))
        .catch(() => setFailed(true))
    }, 240000)
    return () => clearInterval(interval)
  }, [job.id, scope])
  return (
    <>
      {links['film.mp4'] && (
        // biome-ignore lint/a11y/useMediaCaption: English captions are burned into each frame and a separate SRT is offered below.
        <video
          aria-label="成片"
          controls
          playsInline
          preload="metadata"
          src={job.links['film.mp4']}
          poster={links['cover.jpg']}
          onError={() => setFailed(true)}
        />
      )}
      <div className="sm-links">
        {files.map(
          ([file, label]) =>
            links[file] && (
              <a key={file} href={links[file]} download={file}>
                {label}
              </a>
            ),
        )}
      </div>
      {links['report.json'] && <StoryReview url={links['report.json']} />}
      {links['shots.jpg'] && (
        <img
          src={links['shots.jpg']}
          alt="按时间顺序排列的分镜缩略图"
          style={{ width: '100%', marginTop: 16 }}
        />
      )}
      {failed && <p role="alert">预览已过期或无法播放，请刷新页面后重试。</p>}
    </>
  )
}

export function Creator() {
  const [scope, setScope] = useState<Scope>()
  const [status, setStatus] = useState('loading')
  const [balance, setBalance] = useState<Balance>()
  const [items, setItems] = useState<Item[]>([])
  const [selected, select] = useState('')
  const [job, setJob] = useState<Job>()
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [rev, tick] = useState(0)
  const [saved, setSaved] = useState<CastVersion>()
  const [draft, edit] = useState<Cast>()
  const dirty = JSON.stringify(saved?.spec) !== JSON.stringify(draft)
  const submission = useRef('')
  const adopt = useCallback((version: CastVersion) => {
    setSaved(version)
    edit(version.spec)
    submission.current = ''
  }, [])
  useEffect(() => {
    if (!scope || status !== 'local') return
    let active = true
    void api<CastVersion>('stickman/characters', scope)
      .then((version) => {
        if (active) adopt(version)
      })
      .catch(() => {
        if (active) setError('角色加载失败，请刷新重试。')
      })
    return () => {
      active = false
    }
  }, [scope, status, adopt])
  const han = hanCount(text)
  const count = han || (text.trim() ? text.trim().split(/\s+/).length : 0)
  let issue = ''
  try {
    validateText(text)
    if (han && balance?.localPlanner) issue = messages.zh_planner
  } catch (e) {
    issue = messages[(e as Error).message]
  }
  useEffect(() => {
    let active = true
    api<{ status: string }>('commerce/status')
      .then(async (service) => {
        if (!active) return
        setStatus(service.status)
        const account = await api<Scope>('commerce/account').catch(() => undefined)
        if (active && account) setScope(account)
      })
      .catch(() => setStatus('setup'))
    return () => {
      active = false
    }
  }, [])
  // biome-ignore lint/correctness/useExhaustiveDependencies: rev refreshes the wallet and current project after a mutation.
  useEffect(() => {
    if (!scope) return
    let alive = true
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      try {
        const [wallet, list, detail] = await Promise.all([
          api<Balance>('stickman/balance', scope),
          api<Item[]>('stickman/projects', scope),
          selected ? api<Job>('stickman/jobs/' + selected, scope) : undefined,
        ])
        if (!alive) return
        setItems(list)
        setBalance(wallet)
        setJob(detail)
        if (!selected && list.length) select(list[0].id)
        if (list.some((i) => ['queued', 'rendering'].includes(i.state))) timer = setTimeout(refresh, 2000)
      } catch {
        if (alive) {
          setError('无法加载项目，请检查本地服务和登录状态。')
          timer = setTimeout(refresh, 5000)
        }
      }
    }
    void refresh()
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [scope, selected, rev])
  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(messages[(e as Error).message] ?? '操作未完成，请重试。')
    } finally {
      setBusy(false)
      tick((n) => n + 1)
    }
  }
  const ready = scope && balance?.voice === 'af_heart'
  const canSend = ready && saved && !dirty && !busy && !issue && balance.seconds >= 30
  const submit = (source = text, characterVersion = saved?.version) =>
    run(async () => {
      if (!ready || busy || !characterVersion || balance.seconds < 30) return
      submission.current ||= crypto.randomUUID()
      const task = await api<{ id: string }>('stickman/create', scope, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': submission.current },
        body: JSON.stringify({ text: source, characterVersion }),
      })
      select(task.id)
      setJob(undefined)
      submission.current = ''
    })
  return (
    <main lang="zh-CN" className="sm">
      <header>
        <strong>Stickman Studio</strong>
        <span>{status === 'local' ? '本地测试 · 无真实扣款' : ''}</span>
      </header>
      {error && <p role="alert">{error}</p>}
      {!scope ? (
        <section>
          <h1>创作火柴人短视频</h1>
          {status === 'local' ? (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await api('commerce/local-sign-in', undefined, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: '{}',
                  })
                  setScope(await api<Scope>('commerce/account'))
                })
              }
            >
              使用本地测试账户
            </button>
          ) : status === 'loading' ? (
            <p>正在连接…</p>
          ) : status === 'ready' ? (
            <a href="/account">使用 Google 登录</a>
          ) : (
            <p>尚未配置登录，请启动本地预览。</p>
          )}
        </section>
      ) : (
        <div className="sm-grid">
          <section>
            <h1>把文案变成短片</h1>
            <p>{ready ? 'Kokoro 离线配音' : '配音未就绪'} · 竖屏 1080P</p>
            {saved && draft && (
              <CastEditor
                saved={saved}
                draft={draft}
                busy={busy}
                dirty={dirty}
                change={edit}
                save={() =>
                  void run(async () => {
                    const version = await api<CastVersion>('stickman/characters', scope, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ version: saved.version, spec: draft }),
                    })
                    adopt(version)
                  })
                }
              />
            )}
            {dirty && <p role="status">请保存或撤销角色修改后再生成。</p>}
            {error === messages.character_conflict && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    adopt(await api<CastVersion>('stickman/characters', scope))
                  })
                }
              >
                重新加载角色
              </button>
            )}
            <label htmlFor="story">中文或英文正文</label>
            <textarea
              id="story"
              lang={han ? 'zh-CN' : 'en'}
              maxLength={1200}
              value={text}
              placeholder="粘贴 95–148 个汉字或 60–85 个英文单词。"
              onChange={(e) => {
                setText(e.target.value)
                submission.current = ''
                setError('')
              }}
            />
            <p aria-live="polite">
              {count} {han ? '字 · 普通话配音与中文字幕' : '词'}　{count ? issue : ''}
            </p>
            <p>预计 30 秒，成功扣 30 秒。可用 {balance?.seconds ?? '…'} 秒。</p>
            <button type="button" disabled={!canSend} onClick={() => void submit()}>
              {busy ? '处理中…' : '生成 30 秒视频'}
            </button>
            <h2>我的项目</h2>
            {!items.length && <p>生成后可以关闭页面，稍后回来查看。</p>}
            {items.map((i) => (
              <button
                type="button"
                className="sm-item"
                aria-pressed={selected === i.id}
                key={i.id}
                onClick={() => {
                  if (selected !== i.id) {
                    select(i.id)
                    setJob(undefined)
                  }
                }}
              >
                <span>{i.title}</span>
                <small>{progress(i)}</small>
              </button>
            ))}
          </section>
          <section aria-label="成片预览">
            <h2>{job ? '项目详情' : '成片预览'}</h2>
            {job && job.id === selected ? (
              <>
                <p role="status">
                  {progress(job)} · 角色 v{job.characterVersion}{' '}
                  {job.shots.length > 0 ? '· ' + job.shots.length + ' 个镜头' : ''}
                </p>
                {job.state === 'ready' && <Result key={job.id} job={job} scope={scope} />}
                {['queued', 'rendering'].includes(job.state) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await api('stickman/cancel/' + job.id, scope, { method: 'POST' })
                      })
                    }
                  >
                    取消并释放预留
                  </button>
                )}
                {job.error && <p role="alert">{messages[job.error] ?? '生成失败，已释放预留。'}</p>}
                <p lang="en">{job.script}</p>
                {job.state === 'failed' && (
                  <button
                    type="button"
                    disabled={busy || !ready || balance.seconds < 30}
                    onClick={() => {
                      submission.current = ''
                      setText(job.script)
                      void submit(job.script, job.characterVersion)
                    }}
                  >
                    重试并预留 30 秒
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setText(job.script)
                    submission.current = ''
                    setError('')
                  }}
                >
                  用此文案再创作
                </button>
                {['ready', 'cancelled', 'failed'].includes(job.state) && (
                  <button
                    type="button"
                    className="sm-delete"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm('删除此项目和已生成的文件？此操作无法撤销。'))
                        void run(async () => {
                          await api('stickman/delete/' + job.id, scope, { method: 'POST' })
                          select('')
                          setJob(undefined)
                        })
                    }}
                  >
                    删除项目
                  </button>
                )}
              </>
            ) : (
              <p>选择项目即可查看进度或下载成片。</p>
            )}
          </section>
        </div>
      )}
    </main>
  )
}
