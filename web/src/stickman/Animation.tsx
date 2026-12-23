import { Icon, PaperPlane } from './StudioArt.tsx'
import { type ReactNode, useEffect, useRef, useState } from 'react'

import {
  animationCast,
  animationRequest,
  animationSeconds,
  animationStyles,
  animationTiming,
  ratios,
  revisionCast,
  revisionGoals,
} from './animation.ts'
import { maxSeconds, minSeconds } from './duration.ts'
import { PortraitImage, useLibrary } from './RoleLibrary.tsx'
import { RoleScript } from './RoleScript.tsx'
import { profileFor, references, registry, unknownMention } from './identities.ts'
import { readStoryRoles, roleInstructions, type StoryRoles } from './storyRoles.ts'
import { backgroundLimit, fastScriptLimit } from './script.ts'
import './animation.css'

type Task = {
  id: string
  title: string
  created?: number
  version?: string
  reusable?: boolean
  stage: string
  finished: boolean
  elapsed: number
  duration: number
  movie: boolean
  points?: number
  recoverable?: boolean
  attempt?: number
  quote?: number
  inspected?: boolean
  previous?: boolean
}

type Draft = { script: string; background: string; roles: unknown; uncertain: unknown; draftId?: string }
const points = (seconds: number) => seconds * 10
// Display-only estimate from completed runs. Never infer a production deadline.
function predicted(seconds: number, jobs: Task[]) {
  const samples = jobs.filter(j => j.finished && j.movie && j.duration && j.elapsed > 0).slice(0, 5)
    .map(j => j.elapsed * (seconds + 10) / (j.duration + 10)).sort((a,b) => a-b)
  return Math.round(samples[Math.floor(samples.length / 2)] ?? (90 + seconds * 12))
}

function elapsed(seconds: number) {
  const n = Math.round(seconds)
  return (n >= 60 ? Math.floor(n / 60) + ' 分 ' : '') + (n % 60) + ' 秒'
}
function Progress({ job, estimate }: { job: Task; estimate: number }) {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    setTick(0)
    if (job.finished) return
    const timer = setInterval(() => setTick(t => t + 1), 1000)
    return () => clearInterval(timer)
  }, [job.elapsed, job.finished])
  const used = job.elapsed + (job.finished ? 0 : tick)
  const left = estimate - used
  return <>
    <p>{job.stage} · {job.duration} 秒视频</p>
    {!job.finished && <progress aria-label="预计生成进度" max={100}
      value={Math.min(98, Math.max(job.movie ? 55 : 1, 100 * used / estimate))} />}
    <p>已用 {elapsed(used)}{!job.finished && (left > 0
      ? ' · 预计还需约 ' + Math.ceil(left / 60) + ' 分钟'
      : ' · 比预计稍久，仍在处理中')}</p>
    {job.points === undefined && job.finished && <p>历史作品 · 未扣积分</p>}
    {job.points !== undefined && <p>{job.finished ? '实际消耗 ' : '预计消耗 '}{job.points} 积分
      {job.finished && !job.movie && ' · 预留积分已退回'}</p>}
    {!job.finished && <small>{job.movie ? '可以先下载，检查完成后可查看最新版。' : '离开页面后仍会继续生成。'}</small>}
  </>
}

const presets = [30, 60, 90, 120]
type DurationChoice = 'auto' | 'custom' | number

function FilmLength({
  target, estimate, detected, custom, choose, disabled, writing, jobs, action,
}: {
  target?: number
  estimate: number
  detected: boolean
  custom?: string
  choose: (choice: DurationChoice, input?: string) => void
  disabled: boolean
  jobs: Task[]
  action?: ReactNode
  writing: boolean
}) {
  const { seconds, invalid, tooLong, overrun } = animationTiming(estimate, target)
  const mode = custom !== undefined ? 'custom' : target ?? 'auto'
  const options = ['auto', ...presets, 'custom'] as const
  const label = (value: typeof options[number]) => value === 'auto' ? '自动' : value === 'custom' ? '自定义' : value + ' 秒'
  return (
    <fieldset className="an-length" disabled={disabled}>
      {action ? <>

      <legend><Icon name="clock" />视频时长</legend>
      <div className="an-length-options">
        {options.map((value) => (
          <button key={value} type="button" aria-pressed={mode === value} onClick={() => choose(value)}>
            {mode === value && <Icon name="check" />}
            {label(value)}
          </button>
        ))}
      </div>
      </> : <label className="an-duration-select">
        视频时长
        <select aria-label="视频时长" value={mode} onChange={e => {
          const value = e.target.value
          choose(value === 'auto' || value === 'custom' ? value : Number(value))
        }}>
          {options.map(value => <option key={value} value={value}>{label(value)}</option>)}
        </select>
      </label>}
      {custom !== undefined && (
        <label>自定义时长
          <input type="number" inputMode="numeric" min={minSeconds} max={maxSeconds} step={1}
            value={custom} aria-invalid={invalid} placeholder="10–180"
            onChange={(e) => choose('custom', e.target.value)} />秒
          <small className="an-duration-limit">最长 {maxSeconds} 秒</small>
        </label>
      )}
      <div className="an-summary">
      <div aria-live="polite" className="an-length-info">
        {invalid ? <span role="alert">请输入 {minSeconds}～{maxSeconds} 之间的整数秒数。</span>
          : tooLong ? <span role="alert">当前剧本约 {estimate} 秒，超过 {maxSeconds} 秒上限，请先精简或拆分。</span>
          : !seconds ? (writing ? '按内容自动安排，剧本完成后显示时长和积分。' : '输入文案后自动估算。')
          : <>
              {action && <><strong><Icon name="coin" />{target ? '目标' : '预计成片'} {seconds} 秒 · 预计 {points(seconds)} 积分</strong>
              <small><Icon name="timer" />预计制作约 {Math.ceil(predicted(seconds, jobs) / 60)} 分钟</small></>}
              {detected && writing && <small>已从主题识别片长，可以直接调整。</small>}
              {!!target && !!estimate && estimate !== target &&
                <small>按当前剧本自然表演约 {estimate} 秒{overrun > 0 ? '，超出目标 ' + overrun + ' 秒' : ''}。</small>}
            </>}
      </div>
      {action}
      </div>
      {!invalid && !tooLong && !!target && !!estimate && (overrun > Math.max(2, target * .1) || estimate < target * .65) && (
        <div className="an-length-hint">
          {overrun ? '节奏可能偏快，建议精简剧本。' : '可补充表演细节，避免过多留白。'}
          <button type="button" onClick={() => choose(estimate)}>改用 {estimate} 秒</button>
        </div>
      )}
    </fieldset>
  )
}

const filters = ['全部作品', '生成中', '已完成', '生成失败']
const category = (j: Task) => !j.finished ? 1 : j.movie ? 2 : 3

function Film({job, scope, preview}: {job: Task; scope: string; preview: boolean}) {
  const [version, select] = useState(preview ? 'cover' : 'original')
  const [retry, reload] = useState(0)
  const [source, setSource] = useState<{path: string; url: string}>()
  const path = '/api/stickman/animation/' + job.id + '/' + version
  const cover = version === 'cover'
  useEffect(() => {
    const controller = new AbortController()
    let url = ''
    fetch(path, {headers: {'X-Account-Scope': scope}, signal: controller.signal})
      .then(r => { if (!r.ok) throw Error(); return r.blob() })
      .then(blob => {
        if (!controller.signal.aborted) {
          url = URL.createObjectURL(blob)
          setSource({path, url})
        }
      }).catch(() => { if (!controller.signal.aborted) setSource({path, url: ''}) })
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url) }
  }, [scope, path, retry])
  const url = source?.path === path ? source.url : undefined
  return <>
    {cover ? <button type="button" className="an-cover" onClick={() => select('original')} aria-label={'播放视频 ' + job.title}>
      {url && <img alt="" src={url} />}
      <span>▶</span>
    </button> : url ? <>
      <video controls playsInline src={url} />
      <a download={'animation-' + version + '.mp4'} href={url}>下载视频</a>
    </> : url === '' ? <button type="button" onClick={() => reload(n=>n+1)}>重新加载视频</button> : <p>视频加载中…</p>}
    <div className="st-tools">
      {!cover && version !== 'original' && <button type="button" onClick={() => select('original')}>查看最新版</button>}
      {job.previous && version !== 'previous' && <button type="button" onClick={() => select('previous')}>查看上一版</button>}
      {job.inspected && version !== 'checked' && <button type="button" onClick={() => select('checked')}>查看自检版</button>}
      {!cover && preview && <button type="button" onClick={() => select('cover')}>收起</button>}
    </div>
  </>
}

export function Animation({ scope, active, works, setRunning, balance, setBalance }: {
  works: boolean
  setRunning: (count: number) => void
  scope: string
  active: boolean
  balance?: number
  setBalance: (value: number) => void
}) {
  const lib = useLibrary()
  const allowScriptInput = false
  const [topic, setTopic] = useState(true)
  const [idea, setIdea] = useState('')
  const [script, write] = useState('')
  const [bg, background] = useState('')
  const [map, cast] = useState<StoryRoles>({ groups: [], hits: [] })
  const [confirm, show] = useState(false)
  const [who, pick] = useState<number>()
  const [style, choose] = useState(animationStyles[0])
  const [ratio, aspect] = useState(ratios[0])
  const [inspect, toggle] = useState(false)
  const [ready, available] = useState(false)
  const [jobs, list] = useState<Task[]>([])
  const [failure, setFailure] = useState<boolean>()
  const [busy, wait] = useState('')
  const [issue, warn] = useState('')
  const storageKey = 'current-animation:' + scope
  const [current, setCurrent] = useState(() => {
    try { return sessionStorage.getItem(storageKey) || '' } catch { return '' }
  })
  const [filter, setFilter] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [offline, setOffline] = useState(false)
  function track(id: string) {
    setCurrent(id)
    try {
      if (id) sessionStorage.setItem(storageKey, id)
      else sessionStorage.removeItem(storageKey)
    } catch { /* The in-memory selection still works without storage. */ }
  }
  const [refresh, reload] = useState(0)
  const pending = useRef(false)
  const attempts = useRef(new Map<string, string>())
  const reviewed = useRef('')
  const draftId = useRef<string | undefined>(undefined)
  const revisionIds = useRef<string[]>([])
  const [undo, setUndo] = useState<{ script: string; map: StoryRoles; revision?: string }>()
  const [notice, setNotice] = useState('')
  const [choice, setChoice] = useState<DurationChoice>()
  const [customSeconds, setCustomSeconds] = useState('')
  const requested = topic && choice === undefined ? animationRequest(idea) : undefined
  const selected = choice ?? requested ?? 'auto'
  const target = selected === 'custom' ? Number(customSeconds) : selected === 'auto' ? undefined : selected
  const writing = topic && !confirm
  const estimate = writing ? 0 : animationSeconds(script, lib.active)
  const goals = revisionGoals(estimate, target)
  const { seconds, invalid, tooLong } = animationTiming(estimate, target)
  const lengthPicker = (action?: ReactNode) => (
    <FilmLength action={action} jobs={jobs} target={target} estimate={estimate} detected={requested !== undefined}
      disabled={!!busy} writing={writing}
      custom={selected === 'custom' ? customSeconds : typeof selected === 'number' && !presets.includes(selected) ? String(selected) : undefined}
      choose={(v, input) => {
        if (v === 'custom') setCustomSeconds(input ?? String(target || estimate || ''))
        setChoice(v)
        warn('')
      }} />
  )
  const enabled = ready && lib.ready && !busy
  const api = '/api/stickman/animation/'
  const headers = { 'X-Account-Scope': scope }
  useEffect(() => {
    const abort = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function update() {
      try {
        const r = await fetch('/api/stickman/animation/jobs', {
          headers: { 'X-Account-Scope': scope },
          signal: abort.signal,
          cache: 'no-store',
        })
        if (!r.ok) throw Error()
        const data = await r.json()
        if (!abort.signal.aborted) {
          available(data.enabled === true)
          setBalance(data.balance)
          const rows: Task[] = data.jobs
          list(rows)
          setLoaded(true)
          setOffline(false)
          setRunning(rows.filter(j => !j.finished).length)
          const tracked = rows.find(j => j.id === current)
          if (current && !tracked) setCurrent('')
          if (current && (!tracked || tracked.finished)) {
            try {
              if (sessionStorage.getItem(storageKey) === current) sessionStorage.removeItem(storageKey)
            } catch { /* Storage may be disabled. */ }
          }
        }
      } catch {
        if (!abort.signal.aborted) {
          available(false)
          setOffline(true)
        }
      }
      if (!abort.signal.aborted) timer = setTimeout(update, active || works ? 6000 : 30000)
    }
    void update()
    return () => {
      clearTimeout(timer)
      abort.abort()
    }
  }, [active, works, scope, refresh, setBalance, setRunning, current, storageKey])
  async function act(label: string, action: () => Promise<void>) {
    if (pending.current) return
    pending.current = true
    wait(label)
    warn('')
    try {
      await action()
    } catch (e) {
      warn(
        e instanceof Error && e.message.startsWith('请')
          ? e.message
          : '请求没有完成，已保留输入。请先查看本页任务状态，避免重复提交。',
      )
    } finally {
      pending.current = false
      wait('')
      reload((n) => n + 1)
    }
  }
  async function post(endpoint: string, body: object) {
    const payload = JSON.stringify(body)
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload))
    const ref = endpoint + Array.from(new Uint8Array(hash)).join('.')
    const key = attempts.current.get(ref) ?? crypto.randomUUID()
    attempts.current.set(ref, key)
    const r = await fetch(api + endpoint, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json', 'Idempotency-Key': key },
      body: payload,
    })
    if (r.status === 402) {
      attempts.current.delete(ref)
      throw Error('请先补充积分，当前余额不足。')
    }
    if (endpoint === 'draft' && r.status === 422) {
      attempts.current.delete(ref)
      setFailure(true)
      return
    }
    if (!r.ok) throw Error()
    const value = await r.json()
    attempts.current.delete(ref)
    return value
  }
  function reset() {
    clearRevisions()
    setChoice(undefined)
    setCustomSeconds('')
    draftId.current = undefined
    reviewed.current = ''
    write('')
    background('')
    cast({ groups: [], hits: [] })
    pick(undefined)
    toggle(false)
    show(false)
    warn('')
  }
  function clearRevisions() {
    revisionIds.current = []
    setUndo(undefined)
    setNotice('')
    setFailure(undefined)
  }
  function review(draft: Draft) {
    clearRevisions()
    draftId.current = draft.draftId
    const text = draft.script
    const roles = readStoryRoles(text, draft.roles, draft.uncertain, lib.active)
    const chosen = references(topic ? idea : script, lib.active)
    for (const group of roles.groups) group.pick ??= chosen.find((p) => p.name === group.name)?.id
    for (const role of chosen)
      if (!roles.groups.some((g) => g.pick === role.id)) roles.groups.push({ name: role.name, pick: role.id })
    write(text)
    cast(roles)
    background(draft.background)
    show(true)
  }
  function revise(revision: 'shorten' | 'expand') {
    const goal = goals[revision]
    if (!enabled || !goal) return
    void act(revision === 'shorten' ? '正在精简剧本…' : '正在扩充剧本…', async () => {
      pick(undefined)
      setFailure(undefined)
      setNotice('')
      const result: Draft | undefined = await post('draft', {
        revision, script, background: bg, estimateSeconds: estimate,
        targetSeconds: goal, roleInstructions, roles: map.groups.map((g) => g.name),
      }).catch(() => {
        throw Error('请保留当前剧本，改写结果暂未确认。请稍后重试。')
      })
      if (!result) return
      // A successful writer request still costs money if the user undoes it.
      if (result.draftId) revisionIds.current.push(result.draftId)
      const text = result.script
      const next = animationSeconds(text, lib.active)
      if (!next || text.length > fastScriptLimit || next > maxSeconds ||
          (revision === 'shorten' ? next >= estimate : next <= estimate) ||
          Math.abs(next - goal) >= Math.abs(estimate - goal)) {
        setNotice('改写结果未更接近目标时长，已保留原稿。')
        return
      }
      const selectedIds = new Set(references(text, lib.active).map((r) => r.id))
      if (unknownMention(text, lib.active) || references(script, lib.active).some((p) => !selectedIds.has(p.id))) {
        setNotice('改写后的 @角色 与原稿不符，已保留原稿。')
        return
      }
      const fresh = readStoryRoles(text, result.roles, result.uncertain, lib.active)
      const { roles, checkLooks } = revisionCast(script, map, text, fresh)
      setUndo({ script, map, revision: result.draftId })
      write(text)
      cast(roles)
      setNotice('剧本估时从 ' + estimate + ' 秒调整到约 ' + next + ' 秒。' +
        (checkLooks ? '部分原句已改写，请核对这些位置的角色造型。' : ''))
    })
  }
  function next() {
    if (!topic) {
      if (script === reviewed.current) return show(true)
      review({ script, background: bg, roles: [], uncertain: [] })
      return
    }
    void act('正在编剧…', async () => {
      setFailure(undefined)
      try {
        const result = await post('draft', {
          idea,
          targetSeconds: target ?? null,
          roleInstructions,
          roles: references(idea, lib.active).map((r) => r.name),
        })
        if (result) review(result)
      } catch {
        throw Error('请保留当前输入，编剧结果暂未确认。请稍后重试。')
      }
    })
  }
  async function submit() {
    const characters = animationCast(script, map)
    const ids = [
      ...new Set(
        characters
          .flatMap((g) => [g.portrait, ...g.mentions.map((h) => h.portrait)])
          .filter((id): id is string => !!id),
      ),
    ]
    const images = []
    for (const id of ids) {
      if (!profileFor(id, lib.active)) throw Error('请重新选择已失效的形象。')
      const r = registry.has(id) ? await fetch('/characters/v1/' + id + '.png') : await lib.request('/' + id)
      if (!r.ok) throw Error('请检查角色参考图后重试。')
      const blob = await r.blob()
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(',')[1])
        reader.onerror = reject
        reader.readAsDataURL(blob)
      })
      images.push({ id, data })
    }
    const result = await post('film', {
      script,
      background: bg,
      characters,
      images,
      style,
      ratio,
      seconds,
      inspect,
      draftId: draftId.current,
      revisionIds: revisionIds.current,
    })
    setIdea('')
    reset()
    track(result.id)
    setFilter(0)
  }

  async function reuse(job: Task) {
    const response = await fetch(api + job.id + '/story', {headers})
    if (!response.ok) throw Error()
    const story = await response.json() as {
      script: string; background: string; seconds: number; ratio: string; style: string
      characters: ReturnType<typeof animationCast>
    }
    if (!story.script) throw Error()
    const groups: StoryRoles['groups'] = []
    const hits: StoryRoles['hits'] = []
    const lines = story.script.split('\n')
    const valid = (id?: string) => id && profileFor(id, lib.active) ? id : undefined
    for (const role of story.characters ?? []) {
      const group = groups.push({ name: role.name, pick: valid(role.portrait) }) - 1
      for (const mention of role.mentions ?? []) {
        const start = lines.slice(0, mention.line - 1).join('\n').length +
          (mention.line > 1 ? 1 : 0) + mention.column - 1
        if (mention.word && story.script.startsWith(mention.word, start))
          hits.push({ start, end: start + mention.word.length, group, look: valid(mention.portrait) })
      }
    }
    reset()
    setIdea('')
    write(story.script)
    background(story.background || '')
    cast({groups, hits: hits.sort((a,b) => a.start - b.start)})
    if (story.seconds) setChoice(story.seconds)
    if (ratios.includes(story.ratio)) aspect(story.ratio)
    if (animationStyles.includes(story.style)) choose(story.style)
    reviewed.current = story.script
    show(true)
    track('')
    window.location.hash = 'home'
  }

  const visible = works ? jobs.filter(j => !filter || category(j) === filter) :
    jobs.filter(j => j.id === current)
  return (
    <div className={works ? 'an-grid an-gallery' : 'an-grid'}>
      <div hidden={works || !!current} className={confirm ? 'an-edit' : 'an-create'}>
        {!confirm && <div className="an-intro">
          <h1>今天想讲什么故事？</h1>
          <p>{topic ? '写下你的想法，AI 帮你写成动画剧本。' : '粘贴原稿，保留原话。'}</p>
          <PaperPlane />
        </div>}
        <div className="an-panel">
        <ol className="an-steps" aria-label="创作步骤">
          <li aria-current={!confirm ? 'step' : undefined} className={confirm ? 'done' : undefined}>
            <span aria-hidden="true">{confirm ? '✓' : '1'}</span>生成剧本
          </li>
          <li aria-current={confirm ? 'step' : undefined}>
            <span aria-hidden="true">2</span>生成动画
          </li>
        </ol>
        {!confirm ? (
          <>
            {allowScriptInput ? <div className="st-tabs">
              {[true, false].map((v) => (
                <button
                  type="button"
                  aria-pressed={topic === v}
                  key={String(v)}
                  disabled={!!busy}
                  onClick={() => {
                    if (topic !== v) setChoice(undefined)
                    setTopic(v)
                    setFailure(undefined)
                    warn('')
                  }}
                >
                  {v ? '主题生成' : '文案生成'}
                </button>
              ))}
            </div> : null}
            <div className="an-prompt">
            <textarea
              id="animation-input"
              placeholder={topic ? '比如，一个小火柴人捡到了迷路的星星，想送它回家…' : undefined}
              aria-label={topic ? '创作主题' : '原稿'}
              rows={topic ? 5 : 10}
              maxLength={topic ? 500 : fastScriptLimit}
              disabled={!!busy}
              value={topic ? idea : script}
              onChange={e => {
                if (topic) setIdea(e.target.value)
                else write(e.target.value)
                setFailure(undefined)
                warn('')
              }}
            />
            <span>{topic ? idea.length : script.length} / {topic ? 500 : fastScriptLimit}</span>
            </div>
            {topic && failure && <p role="alert">编剧未完成，已保留输入，请重试。</p>}
            {lengthPicker(<button className="an-go"
              type="button"
              onClick={next}
              disabled={!!busy || invalid || !(topic ? idea : script).trim() || (topic && !enabled)}
            >
              <Icon name="wand" />{topic ? (failure ? '重新生成剧本' : '生成剧本') : '确认剧本与角色'}
            </button>)}
          </>
        ) : (
          <fieldset disabled={!!busy} className="an-form">
            <div className="an-columns">
            <div className="an-text">
            <label>
              故事背景
              <textarea
                rows={3}
                maxLength={backgroundLimit}
                value={bg}
                onChange={(e) => background(e.target.value)}
                placeholder="只供画面参考，不配音"
              />
            </label>
            <h2>剧本正文</h2>
            <RoleScript
              key={undo?.revision ?? 'original'}
              editorId="animation-story"
              text={script}
              map={map}
              disabled={!!busy}
              onChange={cast}
              onEdit={(t, m) => {
                write(t)
                cast(m)
                setNotice('')
                setFailure(undefined)
              }}
            />
            <p>在「本片角色」更换默认形象，在正文点角色只换这一次。未选形象由 AI 设计。</p>
            <div className="an-rewrite">
              {goals.shorten && (
                <button type="button" disabled={!enabled} onClick={() => revise('shorten')}>
                  AI 精简至约 {goals.shorten} 秒
                </button>
              )}
              {goals.expand && (
                <button type="button" disabled={!enabled} onClick={() => revise('expand')}>
                  AI 扩充至约 {goals.expand} 秒
                </button>
              )}
              {undo && (
                <button type="button" onClick={() => {
                  write(undo.script)
                  cast(undo.map)
                  pick(undefined)
                  setUndo(undefined)
                  setFailure(undefined)
                  warn('')
                  setNotice('已恢复改写前的剧本和角色。')
                }}>撤销改写</button>
              )}
              {!!estimate && target === estimate && <small>剧本已符合目标时长。切换到「自动」可精简或扩充。</small>}
              {(notice || busy.includes('剧本')) && <div role="status">{notice || busy}</div>}
              {failure && <p role="alert">未能改写，已保留当前剧本。</p>}
            </div>
            </div>
            <div className="an-config">
            <div className="an-role-heading">
              <h2>本片角色</h2>
              <button type="button" onClick={() => pick(who === -1 ? undefined : -1)}>
                <Icon name="plus" /> 添加角色
              </button>
            </div>
            <div className="an-picks an-cast">
              {map.groups.map((g, i) => {
                const person = g.pick ? profileFor(g.pick, lib.active) : undefined
                return (
                  <button type="button" key={i} onClick={() => pick(who === i ? undefined : i)}>
                    {person ? <PortraitImage role={person} /> : <span className="an-initial">{Array.from(g.name)[0]}</span>}
                    <strong>{g.name}</strong>
                    <small>{!person ? 'AI 设计 · ' : person.name !== g.name ? person.name + ' · ' : ''}更换形象</small>
                  </button>
                )
              })}
            </div>
            {who !== undefined && (
              <div className="an-picks">
                {[...lib.active, ...registry.values()].map((p) => (
                  <button
                    type="button"
                    key={p.id}
                    onClick={() => {
                      const groups = [...map.groups]
                      if (who === -1) groups.push({ name: p.name, pick: p.id })
                      else groups[who] = { ...groups[who], pick: p.id }
                      cast({ ...map, groups })
                      pick(undefined)
                    }}
                  >
                    <PortraitImage role={p} />
                    {p.name}
                  </button>
                ))}
                <button type="button" onClick={() => pick(undefined)}>
                  关闭
                </button>
              </div>
            )}
            <h2>动画设置</h2>
            <div className="st-settings">
              <label>
                视频风格{' '}
                <select value={style} onChange={(e) => choose(e.target.value)}>
                  {animationStyles.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <label>
                画面比例{' '}
                <select value={ratio} onChange={(e) => aspect(e.target.value)}>
                  {ratios.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            </div>
            {lengthPicker()}
            {seconds > 0 && !tooLong && estimate > 0 && (
              <label><input type="checkbox" checked={inspect} onChange={e => toggle(e.target.checked)} /> 成片后额外检查画面（不另扣积分）</label>
            )}
            </div>
            </div>
            {unknownMention(script, lib.active) && <p role="alert">请检查未绑定的 @ 角色。</p>}
            <div className="st-tools">
              <button
                type="button"
                onClick={() => {
                  pick(undefined)
                  reviewed.current = script
                  setFailure(undefined)
                  show(false)
                  toggle(false)
                }}
              >
                <Icon name="back" />上一步
              </button>
              {!!seconds && !!estimate && !tooLong && <div className="an-cost">
                <span><Icon name="coin" />预计消耗 {points(seconds)} 积分</span>
                <span><Icon name="timer" />预计制作约 {Math.ceil(predicted(seconds, jobs) / 60)} 分钟</span>
              </div>}
              <button
                type="button"
                disabled={!enabled || balance === undefined || balance < points(seconds) || !seconds || !estimate || tooLong || unknownMention(script, lib.active)}
                onClick={() => void act('提交中…', submit)}
              >
                <Icon name="make" />生成动画{inspect ? '并自检' : ''}<span className="an-accessible">{!!seconds && !!estimate && !tooLong && ' · ' + points(seconds) + ' 积分'}</span>
              </button>
            </div>
            {balance !== undefined && balance < points(seconds) && <p role="alert">积分不足，请先补充积分。</p>}
            <small>提交后预留积分，成功交付后扣除。未生成可用视频将退回积分。</small>
          </fieldset>
        )}
        </div>
        {!ready && balance !== undefined && <p>制作服务暂不可用，请稍后再试。</p>}
      </div>
      {busy && !busy.includes('剧本') && <p role="status">{busy}</p>}
      {issue && <p role="alert">{issue}</p>}
      {offline && <p role="status">暂时无法更新任务，正在重试。</p>}
      {works && <>
        <h1>我的作品</h1>
        <div className="an-filters">
          {filters.map((name,i) => <button type="button" key={name} aria-pressed={filter === i}
            onClick={() => setFilter(i)}>{name}</button>)}
        </div>
      </>}
      {(works || current) && (active || works) && <>
        {!visible.length && !offline && <p>{!loaded ? '正在加载…' : works ? (filter ? '暂无符合条件的作品。' : '还没有作品，去首页创作第一部动画吧。') : '正在获取任务状态…'}</p>}
        <div className="an-results">
        {visible.map((j) => (
          <article className="an-quote" key={j.id}>
            {j.movie && <Film key={String(works) + j.version} job={j} scope={scope} preview={works} />}
            <h2>{j.title}</h2>
            {works && j.created && <small>{new Date(j.created * 1000).toLocaleString('zh-CN')}</small>}
            <Progress job={j} estimate={predicted(j.duration, jobs)} />
            {j.recoverable && (
              <button type="button" disabled={!ready || !!busy || (balance ?? 0) < (j.quote ?? 0)}
                onClick={() => void act('正在恢复…', async () => {
                  await post('resume', { id: j.id, attempt: j.attempt })
                  if (!works) track(j.id)
                  setFilter(0)
                  list(items => items.map(item => item.id === j.id ? { ...item, recoverable: false, finished: false,
                    points: j.quote, stage: '正在排队' } : item))
                })}>恢复生成 · {j.quote ?? 0} 积分</button>
            )}
            {j.reusable && j.finished && <button type="button" className="sm-instant"
              disabled={!!busy} onClick={() => {
                if (works && (idea || script) && !window.confirm('重新创作会替换首页尚未提交的内容，继续吗？')) return
                void act('正在载入…', () => reuse(j))
              }}>重新创作</button>}
          </article>
        ))}
        </div>
        {!works && <button type="button" onClick={() => { track(''); warn('') }}>继续创作</button>}
      </>}
    </div>
  )
}
