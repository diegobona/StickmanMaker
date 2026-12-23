import { useEffect, useRef, useState } from 'react'
import rates from '../../animation/workshop-rates.json' with { type: 'json' }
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
import { CharacterInput } from './CharacterInput.tsx'
import { PortraitImage, useLibrary } from './RoleLibrary.tsx'
import { RoleScript } from './RoleScript.tsx'
import { profileFor, references, registry, unknownMention } from './identities.ts'
import { readStoryRoles, roleInstructions, type StoryRoles } from './storyRoles.ts'
import { backgroundLimit, fastScriptLimit } from './script.ts'
import './animation.css'

type Task = {
  id: string
  stage: string
  model?: string
  engine?: 'classic' | 'antigravity'
  pipeline?: number
  workshop?: { turns: number; noWrite: number; failed: number; modelSeconds: number; truncated?: number }
  requestCount?: number
  resumeMode?: 'local' | 'request' | 'assets' | 'workshop' | 'offline' | 'sdk'
  sdkSeconds?: number
  sdkRetries?: number
  sdkCache?: {
    measured: number; prompt: number; cached: number; estimated: number; estimates: number; paid: number; pending: number
    rows: { turn: number; common?: number; change?: string; messages?: number; image?: number; text?: number
      cached?: number; prompt?: number; output?: number; estimate?: number; paid?: number; textHit?: number; imageHit?: number }[]
  }
  exportStatus?: 'updated' | 'failed'
  exportSeconds?: number
  previous?: boolean
  reviewFramesSent?: boolean
  imageCount?: number
  productionTokens?: number
  estimatedTokens?: boolean
  title: string
  movie?: boolean
  refining?: boolean
  playableSeconds?: number
  inspected?: boolean
  inspect?: boolean
  warning?: string
  elapsed?: number
  duration?: number
  budget?: { target: number; limit: number; timeLimit?: number }
  finished?: number
  queue?: number
  draftIds?: string[]
  draftSeconds?: number
  baseSeconds?: number
  checkSeconds?: number
  recoverable?: boolean
  remaining?: string
  attempt?: number
  extraSeconds?: number
  cost?: {
    extra?: number
    cny: number
    pending: number
    missing: number
    modelHold?: number
    refunded: number
    draft: number
    base: number
    images?: number
    check: number
  }
}
type Draft = { script: string; background: string; roles: unknown; uncertain: unknown; draftId?: string }
const names = { 'claude-opus-5-5': 'Claude Opus 5.5', 'gemini-helium': 'Gemini Helium' }
const sdkName = 'Gemini Helium · Antigravity SDK'
const draftReasons = {
  reasoning: '模型在推理时用完了输出额度，未返回剧本正文。',
  length: '模型达到输出上限，未返回完整剧本。',
  filtered: '服务商明确提示内容审核未通过，请调整主题。',
  timeout: '编剧请求超时，未收到完整剧本。',
  interrupted: '编剧连接中断，未收到完整剧本。',
  empty: '模型没有返回剧本正文，原因未明。',
  format: '模型返回的剧本格式或长度不符合要求。',
  rate: '服务商限制了请求频率，请稍后重试。',
  provider: '编剧服务商返回错误，未取得剧本。',
  unknown: '编剧未完成，暂时无法确定原因。',
}
type FailedDraft = {
  id: string
  model: keyof typeof names
  reason: keyof typeof draftReasons
  started: number
  seconds?: number
  limit?: number
  billing: 'pending' | 'missing' | 'settled' | 'refunded'
  cny?: number
}
function DraftReceipt({ record }: { record: FailedDraft }) {
  const amount = record.billing === 'refunded' ? '已退款'
    : record.billing === 'missing' ? '缺少请求编号，费用待确认'
    : record.billing === 'settled' && record.cny !== undefined ? '实际费用 ¥' + record.cny.toFixed(5)
    : '费用待核对'
  return (
    <div>
      <strong>{draftReasons[record.reason] ?? draftReasons.unknown}</strong>
      {record.limit && ['reasoning','length'].includes(record.reason) && ' 本次上限 ' + record.limit.toLocaleString() + ' Token。'}
      <div>
        {new Date(record.started * 1000).toLocaleString()} · {names[record.model]}
        {typeof record.seconds === 'number' && ' · 耗时 ' + record.seconds.toFixed(1) + ' 秒'} · {amount}
      </div>
    </div>
  )
}
const actual = (n: number) => '¥' + n.toFixed(4)
const yuan = (n: number) => '¥' + n.toFixed(2)
function workshopQuote(seconds: number) {
  const limit = seconds * rates.limitFenPerSecond
  return {
    target: (seconds * rates.targetFenPerSecond) / 100,
    limit: limit / 100,
    checkReserve: Math.min(rates.checkMaxFen, Math.floor(limit * rates.checkReservePercent / 100)) / 100,
  }
}
function elapsed(seconds: number) {
  const n = Math.round(seconds)
  return (n >= 60 ? Math.floor(n / 60) + ' 分 ' : '') + (n % 60) + ' 秒'
}
function sdkLimits(timeLimit: number, limit: number) {
  return '制作上限 ' + elapsed(timeLimit) + ' · ' + yuan(limit) + '（编剧及改稿另计）'
}
function resumeBudget(job: Task) {
  const { budget, cost } = job
  if (budget?.timeLimit != null) {
    return '续接原会话和文件，沿用剩余制作预算。' +
      (cost && !cost.pending ? '剩余费用额度 ' + actual(Math.max(0, budget.limit - (cost.cny - cost.draft))) + '。' : '') +
      '恢复可能产生费用。'
  }
  const limit = budget?.limit ?? (job.duration ? workshopQuote(job.duration).limit : undefined)
  return (job.resumeMode === 'sdk' ? '续接原会话和文件。' : '继续使用已保存的文件，按剩余预算分批制作。') +
    '恢复可能产生费用，之前的花费计入全片上限' + (limit != null ? ' ' + yuan(limit) : '') + '。' +
    (limit != null && cost && !cost.pending ? '当前剩余 ' + actual(Math.max(0, limit - cost.cny)) + '。' : '')
}
function CacheStats({ data }: { data: NonNullable<Task['sdkCache']> }) {
  const rate = (hits?: number, total?: number) =>
    hits == null || !total ? '未报告' : (hits * 100 / total).toFixed(1) + '%'
  if (!data.rows.length) return null
  return (
    <details>
      <summary>制作模型缓存命中 {rate(data.cached, data.prompt)} · 逐轮明细</summary>
      <div>制作模型已结算 {actual(data.paid)}{data.pending > 0 && '，另有 ' + data.pending + ' 笔待核对'}</div>
      {!!data.estimates && <div>按 Token 估算 {actual(data.estimated)}（有用量记录的 {data.estimates} 轮）</div>}
      <small>按输入 Token 加权，未报告的轮次不计。前缀表示与上轮相同的连续消息，实际命中由服务商报告。估算按历史单价计算，不另收费。</small>
      {data.rows.map((row) => (
        <div className="an-quote" key={row.turn}>
          <strong>第 {row.turn} 轮 · 命中 {rate(row.cached, row.prompt)}</strong>
          <div>输入 {row.prompt ?? '—'}（文字 {row.text ?? '—'}，图片 {row.image ?? '—'}） · 命中 {row.cached ?? '—'} · 输出 {row.output ?? '—'}</div>
          {(row.textHit != null || row.imageHit != null) && <div>文字命中 {rate(row.textHit, row.text)} · 图片命中 {rate(row.imageHit, row.image)}</div>}
          {row.change && <div>{row.change} · 相同前缀 {row.common}/{row.messages} 条</div>}
          <div>实付 {row.paid == null ? '待核对' : actual(row.paid)} · 估算 {row.estimate == null ? '—' : actual(row.estimate)}</div>
        </div>
      ))}
    </details>
  )
}
function FilmStats({ job }: { job: Task }) {
  const c = job.cost
  if (job.elapsed === undefined || !c) return null
  const final = !!job.finished && !c.pending
  const drafts = job.draftIds?.length ?? 0
  return (
    <>
      <div>
        {job.duration} 秒视频 · {job.draftSeconds === undefined ? '提交后制作' : '累计用时'}{' '}
        {elapsed(job.elapsed + (job.draftSeconds ?? 0))}
      </div>
      {job.draftSeconds !== undefined && (
        <div>编剧及改稿 {elapsed(job.draftSeconds)} · 提交后制作 {elapsed(job.elapsed)}</div>
      )}
      <div>
        {final ? '实际接口费用' : '已结算'} {actual(c.cny)}
        {c.pending > 0 && ' · ' + c.pending + ' 笔待核对'}
        {c.missing > 0 && '（其中 ' + c.missing + ' 笔缺少请求编号）'}
        {!!c.modelHold && <div>未确认的制作请求已预留 {actual(c.modelHold)}，不计入已结算费用。</div>}
      </div>
      {job.extraSeconds !== undefined && (
        <div>
          其中恢复新增 {elapsed(job.extraSeconds)} · {actual(c.extra ?? 0)}
          {!final && '（暂计）'}
        </div>
      )}
      <details>
        <summary>耗时与费用明细</summary>
        {job.engine === 'antigravity' && job.requestCount !== undefined && (
          <div>
            大模型共 {drafts + job.requestCount} 次（编剧及改稿 {drafts} 次，制作 {job.requestCount} 次）· 生图另计 {job.imageCount ?? 0} 次
          </div>
        )}
        {job.budget?.timeLimit != null ? (
          <div>
            {sdkLimits(job.budget.timeLimit, job.budget.limit)} · 制作已结算 {actual(c.cny - c.draft)}
            {final && job.movie && !!job.duration && ' · 制作 ' + actual((c.cny - c.draft) / job.duration) + '/秒'}
          </div>
        ) : job.budget && (
          <div>
            制作目标 {yuan(job.budget.target)} · 全片上限 {yuan(job.budget.limit)}
            {final && job.movie && !!job.duration && ' · 实际 ' + actual(c.cny / job.duration) + '/秒'}
          </div>
        )}
        {job.draftSeconds !== undefined && (
          <div>
            编剧及改稿 {elapsed(job.draftSeconds)} · {actual(c.draft)}
          </div>
        )}
        <div>排队 {elapsed(job.queue ?? 0)}</div>
        {job.playableSeconds !== undefined && <div>提交后首次可下载 {elapsed(job.playableSeconds)}</div>}
        <div>
          原片{job.imageCount ? '（含生图时间）' : ''} {elapsed(job.baseSeconds ?? Math.max(0, job.elapsed - (job.queue ?? 0)))} · 模型{' '}
          {actual(c.base)}
        </div>
        {!!job.imageCount && <div>兔子生图 {job.imageCount} 次 · {actual(c.images ?? 0)}</div>}
        {!!job.productionTokens && (
          <div>制作 Token {job.estimatedTokens ? '含估算 ' : ''}{job.productionTokens.toLocaleString()}</div>
        )}
        {job.sdkSeconds !== undefined && <div>Helium 已完成请求用时 {elapsed(job.sdkSeconds)}</div>}
        {job.sdkCache && <CacheStats data={job.sdkCache} />}
        {job.exportSeconds !== undefined && <div>其中本地收尾 {elapsed(job.exportSeconds)} · 无额外接口费</div>}
        {!!job.sdkRetries && <div>其中空响应自动重试 {job.sdkRetries} 次，已计入制作请求和账单。</div>}
        {job.workshop && job.workshop.turns > 0 && (
          <div>
            自主制作 {job.workshop.turns} 轮 · 已结束的模型请求耗时 {elapsed(job.workshop.modelSeconds)}
            <br />执行成功但未更新文件 {job.workshop.noWrite} 轮 · 执行出错 {job.workshop.failed} 轮
            {!!job.workshop.truncated && <div>输出超长 {job.workshop.truncated} 轮，未执行不完整的指令。费用已计入账单统计。</div>}
            <small>这里统计各步骤的执行结果。不同步骤可能各自出错，已解决的错误也计入历史。</small>
          </div>
        )}
        {job.checkSeconds !== undefined && (
          <div>
            视觉自检 {elapsed(job.checkSeconds)} · {actual(c.check)}
          </div>
        )}
        <small>按兔子账单核对，已退款 {c.refunded} 笔。制作含排队和历次恢复，并行耗时只算一次。不含人工编辑和暂停等待时间，未计本机算力。</small>
      </details>
    </>
  )
}
const presets = [30, 60, 90, 120]
type DurationChoice = 'auto' | 'custom' | number

function FilmLength({
  target, estimate, detected, custom, choose, disabled, writing,
}: {
  target?: number
  estimate: number
  detected: boolean
  custom?: string
  choose: (choice: DurationChoice, input?: string) => void
  disabled: boolean
  writing: boolean
}) {
  const { seconds, invalid, tooLong, overrun } = animationTiming(estimate, target)
  const mode = custom !== undefined ? 'custom' : target ?? 'auto'
  return (
    <fieldset className="an-length" disabled={disabled}>
      <legend>视频时长</legend>
      <div className="an-length-options">
        {(['auto', ...presets, 'custom'] as const).map((value) => (
          <button key={value} type="button" aria-pressed={mode === value} onClick={() => choose(value)}>
            {value === 'auto' ? '自动' : value === 'custom' ? '自定义' : value + ' 秒'}
          </button>
        ))}
      </div>
      {custom !== undefined && (
        <label>自定义时长
          <input type="number" inputMode="numeric" min={minSeconds} max={maxSeconds} step={1}
            value={custom} aria-invalid={invalid} placeholder="10–180"
            onChange={(e) => choose('custom', e.target.value)} />秒
        </label>
      )}
      <div aria-live="polite" className="an-length-info">
        {invalid ? <span role="alert">请输入 {minSeconds}～{maxSeconds} 之间的整数秒数。</span>
          : tooLong ? <span role="alert">当前剧本约 {estimate} 秒，超过 {maxSeconds} 秒上限，请先精简或拆分。</span>
          : !seconds ? (writing ? '按内容自动安排，剧本完成后显示时长和积分。' : '输入文案后自动估算。')
          : <>
              <strong>{target ? '目标' : '预计成片'} {seconds} 秒 · 预计 {seconds} 积分</strong>
              {detected && writing && <small>已从主题识别片长，可以直接调整。</small>}
              {!!target && !!estimate && estimate !== target &&
                <small>按当前剧本自然表演约 {estimate} 秒{overrun > 0 ? '，超出目标 ' + overrun + ' 秒' : ''}。</small>}
            </>}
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

export function AnimationQuote({
  seconds,
  imageTools,
  sdk = false,
  inspect,
  change,
}: {
  seconds: number
  imageTools: boolean
  sdk?: boolean
  inspect: boolean
  change: (v: boolean) => void
}) {
  const quote = workshopQuote(seconds)
  return (
    <div className="an-quote">
      <label>
        <input type="checkbox" checked={inspect} onChange={(e) => change(e.target.checked)} />
        <strong>{sdk ? '成片后额外自检' : '视觉自检'}</strong>　可选 · {sdk ? '使用剩余制作预算' : imageTools ? '预算内预留 ' + yuan(quote.checkReserve) : '另预留 ¥0.75'}
      </label>
      <p>开启后最多额外请求一次，保留原片。{imageTools && '余额不足时跳过自检。'}</p>
      {sdk && <small>制作时若只收到心跳，核账后会在预算内自动重试该请求一次，可能产生费用。</small>}
      <details>
        <summary>本地测试 · 接口预算</summary>
        <div aria-live="polite">
          成片 {seconds} 秒 · {sdk
            ? sdkLimits(rates.sdkBaseSeconds + rates.sdkSecondsPerSecond * seconds, (rates.sdkBaseFen + rates.sdkFenPerSecond * seconds) / 100)
            : imageTools
            ? '自主制作 · 目标 ' + yuan(quote.target) + '，上限 ' + yuan(quote.limit) + (inspect ? '（含自检）' : '')
            : '原片 1 次模型请求 · 制作预算 ' + (inspect ? '¥2.75' : '¥2.00')}
        </div>
        <small>
          {sdk
            ? '生图、制作、恢复与额外自检共用制作预算。'
            : imageTools
            ? 'Helium 按需分批制作，平均目标 ' + yuan(rates.targetFenPerSecond / 100) + '/秒，上限 ' + yuan(rates.limitFenPerSecond / 100) + '/秒。编剧、生图、制作、恢复和可选自检共用全片预算。单轮输出超长时会在预算内自动分段续写，再次超长且没有新进展时暂停。'
            : '制作累计预算 16 万 Token，包含恢复和自检。失败不自动重试，手动恢复最多一次。'}
          请求前按用量预留，余额不足会暂停。
          {!imageTools && '编剧另计。'}服务商实际扣费可能超过预留。
        </small>
      </details>
    </div>
  )
}

export function Animation({ scope, active }: { scope: string; active: boolean }) {
  const lib = useLibrary()
  const [selection, selectModel] = useState<keyof typeof names | 'antigravity'>('antigravity')
  const [sdkReady, setSdkReady] = useState<boolean | undefined>()
  const sdk = selection === 'antigravity'
  const model = selection === 'antigravity' ? 'gemini-helium' : selection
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
  const [failedDrafts, setFailedDrafts] = useState<FailedDraft[]>([])
  const [failure, setFailure] = useState<FailedDraft>()
  const latest = failedDrafts.find((d) => d.id === failure?.id) ?? failure
  const previous = failedDrafts.filter((d) => d.id !== latest?.id)
  const [busy, wait] = useState('')
  const [issue, warn] = useState('')
  const [media, play] = useState('')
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
  const lengthPicker = (
    <FilmLength target={target} estimate={estimate} detected={requested !== undefined}
      disabled={!!busy} writing={writing}
      custom={selected === 'custom' ? customSeconds : typeof selected === 'number' && !presets.includes(selected) ? String(selected) : undefined}
      choose={(v, input) => {
        if (v === 'custom') setCustomSeconds(input ?? String(target || estimate || ''))
        setChoice(v)
        warn('')
      }} />
  )
  const enabled = ready && lib.ready && !busy && (!sdk || sdkReady)
  const api = '/api/stickman/animation/'
  const headers = { 'X-Account-Scope': scope }
  useEffect(() => {
    if (!active) return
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
          available(data.enabled && [6, 7].includes(data.pipeline) && data.imageTools === true)
          setSdkReady(data.antigravity === true)
          list(data.jobs)
          setFailedDrafts(data.failedDrafts ?? [])
        }
      } catch {
        if (!abort.signal.aborted) {
          available(false)
          setSdkReady(false)
        }
      }
      if (!abort.signal.aborted) timer = setTimeout(update, 6000)
    }
    void update()
    return () => {
      clearTimeout(timer)
      abort.abort()
    }
  }, [active, scope, refresh])
  useEffect(
    () => () => {
      if (media) URL.revokeObjectURL(media)
    },
    [media],
  )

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
    if (endpoint === 'draft' && r.status === 422) {
      const { failedDraft } = await r.json()
      if (failedDraft?.id === key) {
        // Only a confirmed failure releases this payload for a new paid click.
        attempts.current.delete(ref)
        setFailure(failedDraft)
        return
      }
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
        model, revision, script, background: bg, estimateSeconds: estimate,
        targetSeconds: goal, roleInstructions, roles: map.groups.map((g) => g.name),
      }).catch(() => {
        throw Error('请保留当前剧本，改写结果暂未确认。未自动重试。原样重试会沿用原请求编号。')
      })
      if (!result) return
      // A successful writer request still costs money if the user undoes it.
      if (result.draftId) revisionIds.current.push(result.draftId)
      const text = result.script
      const next = animationSeconds(text, lib.active)
      if (!next || text.length > fastScriptLimit || next > maxSeconds ||
          (revision === 'shorten' ? next >= estimate : next <= estimate) ||
          Math.abs(next - goal) >= Math.abs(estimate - goal)) {
        setNotice('改写结果未更接近目标时长，已保留原稿。本次请求可能产生费用。')
        return
      }
      const selectedIds = new Set(references(text, lib.active).map((r) => r.id))
      if (unknownMention(text, lib.active) || references(script, lib.active).some((p) => !selectedIds.has(p.id))) {
        setNotice('改写后的 @角色 与原稿不符，已保留原稿。本次请求可能产生费用。')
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
          model,
          idea,
          targetSeconds: target ?? null,
          roleInstructions,
          roles: references(idea, lib.active).map((r) => r.name),
        })
        if (result) review(result)
      } catch {
        throw Error('请保留当前输入，编剧结果暂未确认。未自动重试。原样再次点击会沿用原请求编号，若上次未送达则会发起计费请求。')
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
    await post('film', {
      model,
      engine: sdk ? 'antigravity' : 'classic',
      imageTools: model === 'gemini-helium',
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
    play('')
  }
  async function view(job: Task, version: string) {
    const r = await fetch(api + job.id + '/' + version, { headers })
    if (!r.ok) throw Error()
    play(URL.createObjectURL(await r.blob()))
  }
  return (
    <div className="an-grid">
      <div>
        <h1>AI 动画</h1>
        <label>
          制作模型{' '}
          <select
            value={selection}
            disabled={!!busy || confirm}
            onChange={(e) => {
              setFailure(undefined)
              warn('')
              selectModel(e.target.value as typeof selection)
            }}
          >
            <option value="antigravity" disabled={!sdkReady}>{sdkName}（默认）</option>
            <option value="gemini-helium">{names['gemini-helium']}（旧版）</option>
            <option value="claude-opus-5-5">{names['claude-opus-5-5']}</option>
          </select>
        </label>
        {sdk && sdkReady === false && <p role="status">Antigravity SDK 暂不可用。已保留输入，不会自动切换模型。</p>}
        {!confirm ? (
          <>
            <div className="st-tabs">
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
            </div>
            <p>
              {topic ? '写下想法，AI 帮你写剧本。' : '粘贴原稿，保留原话。'}输入 @ 选择角色，也可以交给 AI
              设计。
            </p>
            <CharacterInput
              id="animation-input"
              aria-label={topic ? '创作主题' : '原稿'}
              rows={topic ? 5 : 10}
              maxLength={topic ? 500 : fastScriptLimit}
              disabled={!!busy}
              value={topic ? idea : script}
              onValue={topic ? (value) => { setIdea(value); setFailure(undefined); warn('') } : write}
            />
            {lengthPicker}
            {topic && latest && (
              <div className="an-quote" role="alert">
                <DraftReceipt record={latest} />
                <small>已保留输入，未自动重试。再次生成会单独计费。</small>
              </div>
            )}
            <button
              type="button"
              onClick={next}
              disabled={!!busy || invalid || !(topic ? idea : script).trim() || (topic && !enabled)}
            >
              {topic ? (latest ? '重新生成剧本' : '生成剧本') + ' · 1 次请求，另计费用' : '确认剧本与角色'}
            </button>
          </>
        ) : (
          <fieldset disabled={!!busy} className="an-form">
            <h2>本片角色</h2>
            <div className="an-picks">
              {map.groups.map((g, i) => {
                const person = g.pick ? profileFor(g.pick, lib.active) : undefined
                return (
                  <button type="button" key={i} onClick={() => pick(who === i ? undefined : i)}>
                    {person && <PortraitImage role={person} />}
                    <strong>{g.name}</strong>
                    {person ? person.name !== g.name && person.name : 'AI 设计'}
                    <small>更换形象</small>
                  </button>
                )
              })}
              <button type="button" onClick={() => pick(who === -1 ? undefined : -1)}>
                ＋ 添加角色
              </button>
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
            <p>在上方更换默认形象，在正文点角色只换这一次。未选形象由 AI 设计。</p>
            {lengthPicker}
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
              {(goals.shorten || goals.expand) &&
                <small>每次改写发起 1 次编剧请求，按用量计费。撤销不退费。</small>}
              {!!estimate && target === estimate && <small>剧本已符合目标时长。切换到「自动」可精简或扩充。</small>}
              {(notice || busy.includes('剧本')) && <div role="status">{notice || busy}</div>}
              {latest && <div role="alert">
                <DraftReceipt record={latest} />
                <small>已保留当前剧本，未自动重试。</small>
              </div>}
            </div>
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
            {seconds > 0 && !tooLong && estimate > 0 && (
              <AnimationQuote seconds={seconds} imageTools={model === 'gemini-helium'} sdk={sdk} inspect={inspect} change={toggle} />
            )}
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
                返回
              </button>
              <button
                type="button"
                disabled={!enabled || !seconds || !estimate || tooLong || unknownMention(script, lib.active)}
                onClick={() => void act('提交中…', submit)}
              >
                生成视频{inspect ? '并自检' : ''}{!!seconds && !!estimate && !tooLong && ' · ' + seconds + ' 积分'}
              </button>
            </div>
            <small>每秒 1 积分。本地测试只预览积分，不实际扣除。模型接口按实际用量计费。</small>
          </fieldset>
        )}
        {ready ? (
          <p>已启用付费接口。点击生成、改写或付费恢复时才会调用，实际费用见本地动画作品。</p>
        ) : (
          <p>本地制作服务未启用。可用「文案生成」预览设置与费用，不会调用付费接口。</p>
        )}
        {busy && !busy.includes('剧本') && <p role="status">{busy}</p>}
        {issue && <p role="alert">{issue}</p>}
        {previous.length > 0 && (
          <details>
            <summary>近期编剧失败记录（{previous.length}）</summary>
            {previous.map((d) => <div key={d.id} className="an-quote"><DraftReceipt record={d} /></div>)}
          </details>
        )}
      </div>
      <div>
        <h2>本地动画作品</h2>
        {media && (
          <>
            <video controls src={media} />
            <a download="animation.mp4" href={media}>
              下载视频
            </a>
          </>
        )}
        {!jobs.length && <p>生成后可在这里查看进度、播放和下载。</p>}
        {jobs.map((j) => (
          <div className="an-quote" key={j.id}>
            <strong>{j.title}</strong>
            {j.model && (
              <p>{j.engine === 'antigravity' ? sdkName : names[j.model as keyof typeof names] ?? j.model} · 制作模型 {j.requestCount ?? 0} 次
                {!!j.imageCount && ' · 生图 ' + j.imageCount + ' 次'}
                </p>
            )}
            <p>{j.stage}</p>
            {j.refining && !j.finished && <p>已通过音视频校验，可以先下载。检查结束后可查看最新版本。</p>}
            <FilmStats job={j} />
            {j.recoverable && (
              <>
                <p>
                  {j.resumeMode === 'offline'
                    ? '仅在本机使用已保存的指令或视频，不调用模型、不生图、不增加接口费用。'
                    : j.resumeMode === 'workshop' || j.resumeMode === 'sdk'
                    ? resumeBudget(j)
                    : j.resumeMode === 'assets'
                    ? '复用已生成的图片，未提交的图片和后续制作可能产生费用。'
                    : j.resumeMode === 'request'
                      ? '恢复原片会再请求一次，可能产生费用。之后不会再次请求修复。'
                      : j.resumeMode === 'local'
                        ? '复用已收到的制作指令，仅在本地继续执行。'
                        : j.remaining
                          ? '待补模块：' + j.remaining + '。仅补缺失或校验失败的内容，可能产生接口费。'
                          : '复用现有程序重新渲染，校验失败的部分可能产生接口费。'}
                  {j.resumeMode && j.resumeMode !== 'offline' && j.inspect && '原片完成后仍会按勾选设置自检，最多额外请求一次。'}
                </p>
                <button
                  type="button"
                  disabled={(!ready && j.resumeMode !== 'offline') || (j.resumeMode === 'sdk' && !sdkReady) || !!busy}
                  onClick={() =>
                    void act('正在恢复…', async () => {
                      await post('resume', { id: j.id, attempt: j.attempt,
                        ...(j.resumeMode === 'offline' ? { offlineOnly: true } : {}),
                        ...(j.resumeMode === 'sdk' ? { engine: 'antigravity' } : {}),
                        ...(j.resumeMode === 'workshop' && j.pipeline === 5 ? { workshop: true } : {}) })
                      list((old) =>
                        old.map((item) =>
                          item.id === j.id ? { ...item, recoverable: false, stage: '恢复排队中' } : item,
                        ),
                      )
                    })
                  }
                >
                  {j.resumeMode === 'offline' ? '本地恢复（免费）' : '恢复生成'}
                </button>
              </>
            )}
            {j.warning && <p role="alert">{j.warning}</p>}
            {j.exportStatus === 'updated' && <p>最新修改已在本地导出，音视频校验通过。Helium 尚未复核这次导出的画面。</p>}
            {j.exportStatus === 'failed' && <p role="alert">最新修改未能通过导出或校验。当前可下载的是上次合格版。</p>}
            {j.movie && j.finished && !j.exportStatus && j.reviewFramesSent != null && (
              <p>{j.reviewFramesSent ? '已将成片抽帧交给 Helium 检查。' : '音视频校验通过，尚未将成片抽帧交给 Helium 检查。'}</p>
            )}
            <div className="st-tools">
              {j.movie && (
                <button type="button" onClick={() => void act('加载中…', () => view(j, 'original'))}>
                  {j.previous || j.exportStatus === 'updated' ? '查看最新版' : '查看原片'}
                </button>
              )}
              {j.previous && (
                <button type="button" onClick={() => void act('加载中…', () => view(j, 'previous'))}>
                  查看上一版
                </button>
              )}
              {j.inspected && (
                <button type="button" onClick={() => void act('加载中…', () => view(j, 'checked'))}>
                  查看自检版
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
