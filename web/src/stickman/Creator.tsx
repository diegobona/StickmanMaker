import { useCallback, useEffect, useRef, useState } from 'react'
import { Composer } from './Composer.tsx'
import { type Delivery, type Preference, deliveryLabel } from './delivery.ts'
import type { Writing } from './script.ts'
import type { Cast, CastVersion, Feature } from './cast.ts'
import catalog from '../../renderer/story/cast.json'
import type { Locks, Edits } from './casting.ts'
import { CastEditor } from './CastEditor.tsx'
import './creator.css'

// Older saved characters omit optional features. The editor shows the first
// option for each omission, so selecting it again restores the original look.
const features = Object.keys(catalog.features) as Feature[]
function sameCast(a: Cast, b: Cast) {
  if (a.dialogue !== b.dialogue || a.voice !== b.voice || a.guestVoice !== b.guestVoice) return false
  return (['lead', 'guest'] as const).every((role) => {
    const x = a[role],
      y = b[role]
    return (
      x.hat === y.hat &&
      x.glasses === y.glasses &&
      x.color === y.color &&
      features.every((key) => {
        const first = Object.keys(catalog.features[key])[0]
        return (x[key] ?? first) === (y[key] ?? first)
      })
    )
  })
}

type Scope = { accountId: string; scopeVersion: number }
type Item = { id: string; title: string; state: string; stage: string }
type Job = Item & {
  automaticCast?: string | null
  characterVersion: number
  delivery: Delivery
  preference?: Preference
  narratorVoice?: string
  script: string
  original?: string
  writingMode?: 'topic' | 'adjust'
  source?: string
  initialDraft?: string
  writingId?: string
  error: string | null
  links: Record<string, string>
  shots: { scene: string }[]
}
type Balance = { seconds: number; voice: string; localPlanner?: boolean; images?: boolean }
const states: Record<string, string> = {
  queued: '排队中',
  rendering: '正在配音、渲染或质检',
  ready: '已完成',
  failed: '失败',
  cancelled: '已取消',
}
const stages: Record<string, string> = {
  preparing: '准备素材',
  speech: '校验时长与准备分镜',
  backdrops: '匹配与准备场景背景',
  animation: '制作动画与混音',
  saving: '保存视频和字幕',
  verifying: '核对文件',
}
const progress = (item: Item) =>
  item.state === 'rendering' ? (stages[item.stage] ?? states.rendering) : states[item.state]
const messages: Record<string, string> = {
  writer_offline: 'AI 编剧未启用。你仍可以选择文案生成并粘贴英文原稿。',
  invalid_source: '请输入主题或完整的原稿。',
  invalid_language: '请选择中文、英语或自动识别。',
  invalid_draft: '剧本语言与初稿不一致。请返回修改主题或切换到文案生成。',
  writing_failed: 'AI 编剧服务暂时不可用，输入已保留，未扣视频秒数。',
  writing_invalid: '编剧结果无法使用，输入已保留。可以调整后重试。',
  writing_limit: '编剧请求较多，请稍后再试。',
  writing_pending: '剧本正在处理中，稍后请用相同输入重试。',
  scene_count: '30 秒视频最多指定 20 场，请合并部分场景。',
  empty_scene: '每个场景编号后都需要有正文。',
  script_length: '请调整到 60–85 个英文单词。',
  script_zh_length: '请调整到 95–148 个汉字，标点不计入。',
  script_zh_symbols: '请用中文和常用标点，数字请写成汉字。',
  zh_planner: '中文分镜暂不可用，请检查文本模型配置后重试。',
  invalid_gloss: '中文分镜没有逐句对齐。已释放预留，请重新生成。',
  gloss_unavailable: '中文分镜暂时不可用。已释放预留，请稍后重试。',
  invalid_delivery: '请选择配音方式。',
  action_length: '动作说明请写 30–148 个汉字或 18–85 个英文单词。',
  lines_length: '对白与动作说明合计需 45–148 个汉字或 28–85 个英文单词。',
  no_lines: '请用主角、配角标签或双引号标明人物台词。',
  no_narration: '混合配音还需要旁白。请补充旁白或选择仅角色对白。',
  no_voice: '没有可配音的内容，请补充台词或选择无人声。',
  turn_length: '台词和动作合计需 45–148 个汉字或 28–85 个英文单词。',
  too_many_speakers: '目前支持两位出镜说话人，请合并角色或改用旁白。',
  empty_turn: '每个角色标签后都需要有正文。',
  speech_long: '预计朗读时间过长，请缩短句子或减少长词。',
  script_english: '请使用英文正文和常用标点，避免单独的符号。',
  insufficient_credits: '可用秒数不足。',
  container_409: '实测语速无法自然适配 30 秒，请调整台词长度。已释放预留。',
  container_412: '没有可确认说话人的台词，请用主角、配角标注台词或改为仅旁白。已释放预留。',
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
type ReviewNote = {
  shot?: number
  term?: string
  code: string
  start?: number
  stop?: number
  original?: string
  object?: string
  affected?: number[]
}

const reviewAdvice: Record<string, string> = {
  grip: '手和道具可能脱节，请检查接触点。',
  footing: '脚底和支撑面可能错位。',
  subtitle_area: '道具可能进入字幕区域。',
  motion_step: '物件位置变化较快，请检查是否跳动。',
  repeated_view: '连续多次使用同一机位和动作。',
  quantity_limit: '物件数量超出可清晰展示的范围，建议拆分镜头。',
  material_unclear: '材质暂时无法准确表现，请检查物件外观。',
  portion_approximation: '已保留食物，份量和形状为近似示意，请复看片段。',
  comparison_unclear: '比较对象或方向不明确，未推断大小或轻重，请补充名称和比较结果。',
  placement_unclear: '放置位置不明确或超出可用位置，请检查道具位置。',
  prop_overlap: '物件画面可能重叠，建议拆开演示。',
  support_gap: '物件和承托面可能脱离，请检查摆放位置。',
  prop_conflict: '道具位置或持有人与动作不符，请检查上一镜或先腾出手。',
  prop_closed: '容器还关着，请先打开再取放。',
  prop_empty: '容器内没有这件物品，请核对存入和取出的顺序。',
  prop_occupied: '座位已被占用，请先起身或移开物件。',
  prop_capacity: '可用的摆放位置不足，请先取出或移开其他物件。',
  prop_ambiguous: '无法确定操作的是哪件物品，请写明名称或顺序。',
  prop_unsupported: '暂时无法表现这种操作和物件的组合，请复核动作结果。',
  prop_result_missing: '画面中未确认接触或动作结果，请检查这一镜。',
  camera_gap: '未确认完整的动作或揭晓顺序，请检查这段镜头。',
  action_gap: '缺少这个动作的动画。可以拆成拿起、展示和放下，或用旁白说明中间变化。',
  flow_gap: '暂时无法表现内容物流动。可以展示倾斜容器的动作，用旁白说明前后变化。',
  sprite_limit: '补图额度已用完，问号标出了缺图的位置。可以减少新道具种类，或改用已有道具。',
  sprite_disabled: '道具补图未启用，已用问号标出。可以改用现有道具，或先用旁白介绍。',
  sprite_invalid: '未获取可用道具图，已用问号标出。可以用更具体的单件物品名称，或只展示人物反应。',
  sprite_rejected: '生图服务未接受这次请求，已用问号标出。可以稍后再试，或改用现有道具。',
  sprite_timeout: '道具生图超时，已用问号标出。可以稍后再试，或改用已有道具。',
  sprite_deadline: '本次补图时间已用完，已用问号标出。可以减少新道具种类。',
  sprite_interrupted: '上次补图中断，未自动重付，已用问号标出。可以稍后再试。',
  sprite_already_attempted: '本次已尝试补图，未重复请求。请检查问号位置，或改用现有道具。',
  space_unmatched: '未匹配到这个场所，已按内外位置使用通用布景。',
  space_missing: '这个场所的背景未能加载，已使用内置布景。',
  space_limit: '本片已达到六个背景图名额，此处使用内置布景。',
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
                : note.code === 'planner_partial' && note.start !== undefined && note.stop !== undefined
                  ? `原稿第 ${note.start + 1}–${note.stop} 个词已使用本地分镜，请复看这一段。`
                  : `第 ${note.affected?.join('、') ?? note.shot} 镜${note.original ? '「' + note.original + '」' : ''}（${note.term}${note.object ? ' · ' + note.object : ''}）` +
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
  const [seed, setSeed] = useState<{
    key: string
    text: string
    delivery: Preference
    narratorVoice?: string
  }>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [rev, tick] = useState(0)
  const [saved, setSaved] = useState<CastVersion>()
  const [draft, edit] = useState<Cast>()
  const dirty = !!saved && !!draft && !sameCast(saved.spec, draft)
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
  const saveDefaults = () => {
    if (!saved || !draft || !scope || !dirty || busy) return
    void run(async () => {
      const version = await api<CastVersion>('stickman/characters', scope, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: saved.version, spec: draft }),
      })
      adopt(version)
    })
  }
  const ready = scope && balance?.voice === 'af_heart'
  const submit = async (
    source: string,
    mode: Preference,
    writingId?: string,
    narratorVoice?: string,
    casting?: Locks,
    edits?: Edits,
    characterVersion = saved?.version,
    reuseCast?: string,
  ) => {
    if (!ready || busy || !characterVersion || balance.seconds < 30) return
    submission.current ||= crypto.randomUUID()
    const task = await api<{ id: string }>('stickman/create', scope, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': submission.current },
      body: JSON.stringify({
        text: source,
        characterVersion,
        delivery: mode,
        writingId,
        narratorVoice,
        casting,
        edits,
        reuseCast,
      }),
    })
    select(task.id)
    setJob(undefined)
    submission.current = ''
  }
  return (
    <main lang="zh-CN" className="sm">
      <header>
        <strong>Stickman Studio</strong>
        <span>{status === 'local' ? '本地预览 · 测试秒数' : ''}</span>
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
            <h1>创作火柴人短片</h1>
            {balance && !ready && <p role="status">配音未就绪</p>}
            <Composer
              saved={saved}
              key={seed?.key ?? scope.accountId}
              initial={seed}
              available={!!ready && !!saved}
              pendingDefaults={
                dirty && saved ? { save: saveDefaults, undo: () => edit(saved.spec) } : undefined
              }
              busy={busy}
              writer={balance?.localPlanner === false}
              images={!!balance?.images}
              seconds={balance?.seconds ?? 0}
              messages={messages}
              clear={() => {
                submission.current = ''
                setError('')
              }}
              run={run}
              renderVideo={submit}
              write={(key, body) =>
                api<Writing>('stickman/write', scope, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
                  body,
                })
              }
            >
              {saved && draft && (
                <CastEditor
                  saved={saved}
                  draft={draft}
                  busy={busy}
                  dirty={dirty}
                  change={edit}
                  save={saveDefaults}
                />
              )}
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
            </Composer>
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
                {job.source && (
                  <details className="sm-source">
                    <summary>{job.writingMode === 'topic' ? '原始主题' : '调整前原稿'}</summary>
                    <p>{job.source}</p>
                  </details>
                )}
                {job.initialDraft && job.initialDraft !== job.original && (
                  <details className="sm-source">
                    <summary>AI 初稿</summary>
                    <p>{job.initialDraft}</p>
                  </details>
                )}
                <h2>实际剧本 · {deliveryLabel[job.delivery]}</h2>
                <p className="sm-script">{job.original ?? job.script}</p>
                {job.state === 'failed' && (
                  <button
                    type="button"
                    disabled={busy || !ready || balance.seconds < 30}
                    onClick={() => {
                      submission.current = ''
                      void run(() =>
                        submit(
                          job.original ?? job.script,
                          job.preference ?? job.delivery,
                          job.writingId,
                          job.narratorVoice,
                          undefined,
                          undefined,
                          job.characterVersion,
                          job.automaticCast ? job.id : undefined,
                        ),
                      )
                    }}
                  >
                    重试并预留 30 秒
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setSeed({
                      key: crypto.randomUUID(),
                      text: job.original ?? job.script,
                      delivery: job.preference ?? job.delivery,
                      narratorVoice: job.narratorVoice,
                    })
                    window.requestAnimationFrame(() => document.getElementById('story')?.focus())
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
