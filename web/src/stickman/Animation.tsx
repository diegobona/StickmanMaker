import { castNames } from './castNames.ts'
import { Inspiration } from './Inspiration.tsx'
import { watchFilms, type Film } from './films'
import { drawExamples, type Example } from './examples.ts'
import { useStudioLocale } from './studioLocale'
import { defaultSeconds, pointsPerSecond, newScriptPoints, welcomePoints, pack, packPrice } from './creditPack.ts'
import { Icon } from './StudioArt.tsx'
import { Meadow } from './Meadow.tsx'
import { type ReactNode, type Ref, useEffect, useEffectEvent, useImperativeHandle, useMemo, useRef, useState } from 'react'

import {
  animationCast,
  affordableSeconds,
  animationRequest,
  animationStyles,
  animationTiming,
  invalidDraftEdit,
  minimumDraftSeconds,
  ratios,
  revisionCast,
  reviewLimit,
  scriptDuration,
} from './animation.ts'
import { maxSeconds, minSeconds, validDuration } from './duration.ts'
import { PortraitImage, useLibrary } from './RoleLibrary.tsx'
import { CastLookPicker, RoleScript } from './RoleScript.tsx'
import { profileFor, references, registry, unknownMention } from './identities.ts'
import { fillAnimationNames, readAnimationRoles, referencedRoles, animationRoleInstructions as roleInstructions, type StoryRoles } from './storyRoles.ts'
import { backgroundLimit, ideaLimit, fastScriptLimit, characterCount, withinLimit, draftFailure, type DraftFailure } from './draftLimits.ts'

function failureMessage(failure: DraftFailure, lang: string) {
  const count = failure.actual
  const messages: Record<DraftFailure['reason'], [string, string]> = {
    script_too_long: [`生成的正文${count ? '共 ' + count + ' 个字符，' : ''}超过 ${fastScriptLimit} 个字符的上限。`,
      `The generated script exceeded the ${fastScriptLimit}-character limit${count ? ' (' + count + ' characters)' : ''}.`],
    background_too_long: [`生成的背景${count ? '共 ' + count + ' 个字符，' : ''}超过 ${backgroundLimit} 个字符的上限。`,
      `The generated background exceeded the ${backgroundLimit}-character limit${count ? ' (' + count + ' characters)' : ''}.`],
    language: ['剧本语言与原文不符。', 'The script language did not match your input.'],
    filtered: ['内容未通过审核，请调整文案。', 'Content was filtered. Please revise your idea.'],
    length: ['剧本输出达到上限，未能写完。', 'The writer reached its output limit before finishing.'],
    reasoning: ['编剧耗尽了推理额度，未返回正文。', 'The writer hit its processing limit before returning a script.'],
    timeout: ['编剧请求超时。', 'The script request timed out.'],
    rate: ['编剧请求过于频繁，请稍后重试。', 'Too many script requests. Please try again later.'],
    provider: ['编剧服务暂时不可用。', 'The writing service is temporarily unavailable.'],
    empty: ['编剧未返回正文。', 'The writer returned an empty script.'],
    interrupted: ['编剧连接中断。', 'The connection to the writer was interrupted.'],
    format: ['', ''],
    service: ['编剧服务处理失败。', 'The writing service could not process this request.'],
    unknown: ['', ''],
  }
  return messages[failure.reason][lang === 'en' ? 1 : 0]
}
import './animation.css'

type Task = {
  id: string
  title: string
  created?: number
  version?: string
  reusable?: boolean
  stage: string
  finished: boolean
  incompleteStory?: boolean
  elapsed: number
  duration: number
  movie: boolean
  watermarked?: boolean
  points?: number
  draftCredit?: number
  recoverable?: boolean
  attempt?: number
  quote?: number
  inspected?: boolean
}

type Draft = { script: string; background: string; roles: unknown; uncertain: unknown; draftId?: string; draftPoints?: number }
const points = (seconds: number) => seconds * pointsPerSecond
// Display-only estimate from completed runs. Never infer a production deadline.
function displayTitle(title: string, lang: string) {
  return lang === 'en' ? title.replace(/^(?:旁白|画面|动作|静默)[：:]\s*/, '') || title : title
}

function predicted(seconds: number, jobs: Task[]) {
  const samples = jobs.filter(j => j.finished && j.movie && j.duration && j.elapsed > 0).slice(0, 5)
    .map(j => j.elapsed * (seconds + 10) / (j.duration + 10)).sort((a,b) => a-b)
  return Math.round(samples[Math.floor(samples.length / 2)] ?? (90 + seconds * 12))
}

function elapsed(seconds: number, lang: string) {
  const n = Math.round(seconds)
  if (lang === 'en') return (n >= 60 ? Math.floor(n / 60) + 'm ' : '') + n % 60 + 's'
  return (n >= 60 ? Math.floor(n / 60) + ' 分 ' : '') + (n % 60) + ' 秒'
}
function Progress({ job, estimate }: { job: Task; estimate: number }) {
  const { ui, lang } = useStudioLocale()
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
    <p>{ui(job.stage)} · {job.duration} {ui('秒视频')}</p>
    {!job.finished && <progress aria-label={ui('预计生成进度')} max={100}
      value={Math.min(98, Math.max(job.movie ? 55 : 1, 100 * used / estimate))} />}
    <p>{ui('已用')} {elapsed(used, lang)}{!job.finished && (left > 0
      ? ' ' + ui('· 预计还需约') + ' ' + Math.ceil(left / 60) + ' ' + (lang === "en" ? "min left" : "分钟")
      : ' ' + ui('· 比预计稍久，仍在处理中'))}</p>
    {job.points === undefined && job.finished && <p>{ui('历史作品 · 未扣积分')}</p>}
    {job.points !== undefined && <p>{job.finished ? ui('实际消耗') + ' ' : ui('预计消耗') + ' '}{job.points + (job.draftCredit ?? 0)} {ui('积分')}
      {!!job.draftCredit && (lang === "en" ? ` (includes ${job.draftCredit} for the script)` : `（含剧本 ${job.draftCredit} 积分）`)}
      {job.finished && !job.movie && ' ' + ui('· 动画预留积分已退回')}</p>}
    {job.finished && !job.movie && job.incompleteStory && (
      <p>{ui('未能确认视频完整呈现了剧本。请尝试精简剧本后再生成。')}</p>
    )}
    {!job.finished && <small>{job.movie ? ui('可以先下载，检查完成后可查看最新版。') : ui('离开页面后仍会继续生成。')}</small>}
  </>
}

const presets = [30, 60, 90, 120]
type DurationChoice = 'auto' | 'custom' | number



function TrialOffer() {
  const { lang } = useStudioLocale()
  return (
    <div className="an-trial-offer" id="animation-trial-note">
      <span className="an-trial-title"><Icon name="clock" />{lang === 'en' ? 'Free trial' : '免费试用'}</span>
      <span className="an-trial-dot" aria-hidden="true">·</span>
      <span className="an-trial-credits">{lang === 'en'
        ? <><b>{welcomePoints} free credits</b> for new users</>
        : <>新用户获赠 <b>{welcomePoints} 积分</b></>}</span>
      <span className="an-trial-dot" aria-hidden="true">·</span>
      <span className="an-trial-video">{lang === 'en' ? `One ${defaultSeconds}-second video` : `可制作 1 条 ${defaultSeconds} 秒视频`}</span>
    </div>
  )
}

function WritingPencil() {
  return (
    <svg className="an-writing-pencil" aria-hidden="true" width="30" height="26" viewBox="0 0 32 26"
      fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path className="an-ink" pathLength="1" d="M2 22l3-3 2 3 3-3 2 3 2-1" />
      <path className="an-nib" d="M2 22l1-4.5 12-12a2.48 2.48 0 0 1 3.5 3.5l-12 12ZM12.5 8l3.5 3.5M3 17.5 6.5 21" />
      <path fill="currentColor" stroke="none" d="M5 2Q5.6 6 9 6.5 5.6 7 5 11 4.4 7 1 6.5 4.4 6 5 2Z" />
    </svg>
  )
}

function FilmLength({
  target, estimate, detected, custom, choose, disabled, writing, jobs, action, draftPrice, unlock, showTrialOffer,
}: {
  target?: number
  estimate: number
  detected: boolean
  custom?: string
  choose: (choice: DurationChoice, input?: string) => void
  disabled: boolean
  jobs: Task[]
  action?: ReactNode
  unlock?: () => void
  showTrialOffer: boolean
  draftPrice: number
  writing: boolean
}) {
  const { ui, lang } = useStudioLocale()
  const { seconds, invalid, tooLong } = animationTiming(estimate, target)
  const mode = custom !== undefined ? 'custom' : target ?? 'auto'
  const options = ['auto', ...presets, 'custom'] as const
  const label = (value: typeof options[number]) => value === 'auto' ? ui('自动') : value === 'custom' ? ui('自定义') : value + ' ' + ui('秒')
  return (
    <fieldset className="an-length" disabled={disabled}>
      {unlock ? <div className="an-trial-length">
        {action && (showTrialOffer ? <TrialOffer /> :
          <strong><Icon name="clock" />{lang === 'en' ? `Free trial · ${target} sec` : `免费试用 · ${target} 秒`}</strong>)}
        <button type="button" onClick={unlock} aria-haspopup="dialog">{lang === 'en' ? 'Unlock longer videos' : '解锁更长视频'} ↗</button>
      </div> : action ? <>

      <legend><Icon name="clock" />{ui('视频时长')}</legend>
      <div className="an-length-options">
        {options.map((value) => (
          <button key={value} type="button" aria-pressed={mode === value} onClick={() => choose(value)}>
            {mode === value && <Icon name="check" />}
            {label(value)}
          </button>
        ))}
      </div>
      </> : null}
      {action && !unlock && custom !== undefined && (
        <label>{ui('自定义时长')}
          <input type="number" inputMode="numeric" min={minSeconds} max={maxSeconds} step={1}
            value={custom} aria-invalid={invalid} placeholder="10–180"
            onChange={(e) => choose('custom', e.target.value)} />{ui('秒')}
          <small className="an-duration-limit">{ui('最长')} {maxSeconds} {ui('秒')}</small>
        </label>
      )}
      {!action && !!estimate && !!seconds && (
        <div className="an-final-duration" aria-live="polite" aria-atomic="true">
          {ui('成片时长')} <strong>{seconds} {ui('秒')}</strong>
        </div>
      )}
      {(action || invalid || tooLong) && (
        <div className="an-summary">
          <div aria-live="polite" className="an-length-info">
            {invalid ? <span role="alert">{lang === 'en' ? `Enter a whole number between ${minSeconds} and ${maxSeconds} seconds.` : `请输入 ${minSeconds}～${maxSeconds} 之间的整数秒数。`}</span>
              : tooLong ? <span role="alert">{lang === 'en' ? `This script exceeds the ${maxSeconds}-second limit. Shorten it or split it into parts.` : `剧本超过 ${maxSeconds} 秒上限，请先精简或拆分。`}</span>
              : !seconds ? (writing ? ui('按内容自动安排，剧本完成后显示时长和总积分。') : ui('输入文案后自动估算。'))
              : <>
                  <strong><Icon name="coin" />{target ? (lang === 'en' ? 'Up to' : '最多') : ui('预计成片')} {seconds} {target ? (lang === 'en' ? 'sec ·' : '秒 · 共') : ui('秒 · 预计共')} {points(seconds) + (writing ? draftPrice : 0)} {ui('积分')}</strong>
                  <small><Icon name="timer" />{ui('预计制作约')} {Math.ceil(predicted(seconds, jobs) / 60)} {ui('分钟')}</small>
                  {detected && writing && <small>{ui('已从主题识别片长，可以直接调整。')}</small>}
                </>}
            {writing && draftPrice > 0 && <div>
              {lang === 'en' ? `Script ${draftPrice} credits` : `剧本 ${draftPrice} 积分`}
              {seconds > 0 && (lang === 'en' ? ` + Animation ${points(seconds)} credits` : ` + 动画 ${points(seconds)} 积分`)}
            </div>}
          </div>
          {action}
        </div>
      )}
    </fieldset>
  )
}

const filters = ['全部作品', '生成中', '已完成', '生成失败']
const category = (j: Task) => !j.finished ? 1 : j.movie ? 2 : 3

// Checkout opens in a separate tab. The intent only picks a film. Access is
// verified again on the server for both playback and the actual download.
export function requestOriginal(scope: string, id: string) {
  try {
    localStorage.setItem('unlock-animation:' + scope, JSON.stringify({ id, expires: Date.now() + 15 * 60_000 }))
  } catch { /* Manual downloads also work without storage. */ }
}

function takeOriginal(scope: string, jobs: Task[]) {
  const key = 'unlock-animation:' + scope
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return
    const { id, expires } = JSON.parse(raw)
    if (!Number.isFinite(expires) || expires <= Date.now()) {
      localStorage.removeItem(key)
      return
    }
    const film = jobs.find(j => j.id === id && j.finished && j.movie && j.watermarked === false)
    if (film) {
      localStorage.removeItem(key)
      return film.id
    }
  } catch { /* Ignore unavailable storage or invalid checkout state. */ }
}

function Film({job, scope, preview, unlock, auto, setAutoDownload}: {
  job: Task; scope: string; preview: boolean; unlock: (id: string) => void; auto: boolean; setAutoDownload: (id: string) => void
}) {
  const { ui, lang } = useStudioLocale()
  const [selected, select] = useState<{ version: string; save?: boolean }>({version: preview ? 'cover' : 'original'})
  const version = auto ? 'original' : selected.version
  const save = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    if (auto) {
      select({version: 'original', save: true})
      setAutoDownload('')
    } else if (job.watermarked && (selected.save || selected.version === 'checked')) {
      select({version: 'original'})
    }
  }, [auto, setAutoDownload, job.watermarked, selected])
  const [retry, reload] = useState(0)
  const [source, setSource] = useState<{path: string; url: string}>()
  const cover = version === 'cover'
  const clean = job.watermarked === false && !cover
  const download = clean && (auto || selected.save)
  const path = '/api/stickman/animation/' + job.id + '/' + version + (download ? '?download=1' : clean ? '?clean=1' : '')
  useEffect(() => {
    const controller = new AbortController()
    let url = ''
    fetch(path, {headers: {'X-Account-Scope': scope}, signal: controller.signal, cache: 'no-store'})
      .then(r => {
        if (!r.ok || (clean && r.headers.get('X-Video-Watermarked') === '1')) throw Error()
        return r.blob()
      })
      .then(blob => {
        if (!controller.signal.aborted) {
          url = URL.createObjectURL(blob)
          setSource({path, url})
        }
      }).catch(() => { if (!controller.signal.aborted) setSource({path, url: ''}) })
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url) }
  }, [scope, path, clean, retry])
  const url = source?.path === path ? source.url : undefined
  useEffect(() => {
    if (download && url) save.current?.click()
  }, [download, url])
  const checked = job.inspected && !job.watermarked
  return <>
    {cover ? <button type="button" className="an-cover" onClick={() => select({version:'original'})} aria-label={ui('播放视频') + ' ' + displayTitle(job.title, lang)}>
      {url && <img alt="" src={url} />}
      <span>▶</span>
    </button> : url ? <>
      <video controls playsInline src={url} />
      {job.watermarked ? <div className="an-downloads">
        <button type="button" className="an-unlock" aria-haspopup="dialog" onClick={() => unlock(job.id)}>
          <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <rect x="4" y="10" width="16" height="12" rx="3" /><path d="M7 10V7a5 5 0 0 1 10 0v3M12 15v2" />
          </svg>
          {lang === 'en' ? 'Download without watermark' : '下载无水印视频'}
        </button>
        <a download="animation-watermarked.mp4" href={url}>{lang === 'en' ? 'Download with watermark' : '下载带水印视频'}</a>
        <small>{lang === 'en'
          ? `Buy a ${packPrice} credit pack to unlock this video without a watermark and get ${pack.units.toLocaleString(lang)} credits.`
          : `购买 ${packPrice} 积分包即可解锁这条视频的无水印版，并获得 ${pack.units.toLocaleString(lang)} 积分。`}</small>
      </div> : clean && !download
        ? <button type="button" className="an-unlock" onClick={() => select({version, save:true})}>{ui('下载视频')}</button>
        : <a ref={save} download={'animation-' + version + '.mp4'} href={url}>{ui('下载视频')}</a>}
    </> : url === '' ? <button type="button" onClick={() => reload(n=>n+1)}>{ui('重新加载视频')}</button> : <p>{ui('视频加载中…')}</p>}
    {((preview && !cover) || checked || version === 'checked') && <div className="st-tools">
      {version === 'checked' && <button type="button" onClick={() => select({version:'original'})}>{ui('查看最新版')}</button>}
      {checked && version !== 'checked' && <button type="button" onClick={() => select({version:'checked'})}>{ui('查看自检版')}</button>}
      {!cover && preview && <button type="button" onClick={() => select({version:'cover'})}>{ui('收起')}</button>}
    </div>}
  </>
}

export type AnimationHandle = { goHome: () => void }

export function Animation({ ref, scope, active, works, setRunning, balance, setBalance, buy, unlock, dismissUnlock, login, prepareLogin }: {
  ref?: Ref<AnimationHandle>
  prepareLogin?: () => void
  login?: () => void
  buy: () => void
  unlock: (id: string) => void
  dismissUnlock: () => void
  works: boolean
  setRunning: (count: number) => void
  scope: string
  active: boolean
  balance?: number
  setBalance: (value: number) => void
}) {
  const { ui, lang, roleName } = useStudioLocale()
  const lib = useLibrary()
  const allowScriptInput = false
  const [topic, setTopic] = useState(true)
  const [examples, setExamples] = useState<Example[]>([])
  useEffect(() => { setExamples(drawExamples()) }, [])
  const [input, setIdea] = useState<string | Example>('')
  const idea = typeof input === 'string' ? input : input.prompt[lang]
  const ideaInput = useRef<HTMLTextAreaElement>(null)
  const replaceDialog = useRef<HTMLDialogElement>(null)
  const [suggestion, setSuggestion] = useState<Example | Film>()
  function offerExample(example: Example | Film) {
    if (!idea.trim() || input === example) return fillExample(example)
    setSuggestion(example)
    replaceDialog.current?.showModal()
  }
  function fillExample(example: Example | Film) {
    if ('ratio' in example) {
      aspect(example.ratio)
      setChoice(example.seconds)
      setNotice('')
      ideaInput.current?.scrollIntoView({block:'center'})
    }
    setIdea(example)
    setFailure(undefined)
    warn('')
    requestAnimationFrame(() => {
      const input = ideaInput.current
      if (!input) return
      input.focus()
      input.setSelectionRange(0, 0)
      input.scrollTop = 0
    })
  }
  useEffect(() => {
    const url = new URL(window.location.href)
    const film = watchFilms.find(item => item.slug === url.searchParams.get('example'))
    if (!film || works) return
    url.searchParams.delete('example')
    history.replaceState(history.state, '', url)
    fillExample(film)
  }, [])
  const [script, write] = useState('')
  const [bg, background] = useState('')
  const [map, setMap] = useState<StoryRoles>({ groups: [], hits: [] })
  function cast(roles: StoryRoles) {
    // Unresolved references remain ordinary, selectable text after edits too.
    setMap(referencedRoles({ ...roles, hits: roles.hits.filter(h => h.group >= 0) }))
  }
  const castLabels = useMemo(() => castNames(script, map, lang === 'en' ? 'Character' : '角色'), [script, map, lang])
  const [confirm, show] = useState(false)
  const regenerateDialog = useRef<HTMLDialogElement>(null)
  const originalIdea = useRef('')
  const [replacementIdea, setReplacementIdea] = useState('')
  const draftSource = confirm ? replacementIdea : idea
  const [who, pick] = useState<number>()
  const [style, choose] = useState(animationStyles[0])
  const [ratio, aspect] = useState(ratios[0])
  const [ready, available] = useState(false)
  const [jobs, list] = useState<Task[]>([])
  const [failure, setFailure] = useState<DraftFailure>()
  const [busy, wait] = useState('')
  const [issue, warn] = useState('')
  const storageKey = 'current-animation:' + scope
  const [current, setCurrent] = useState('')
  const [autoDownload, setAutoDownload] = useState('')
  useEffect(() => {
    if (!scope) return
    try { setCurrent(sessionStorage.getItem(storageKey) || '') } catch { /* Storage may be disabled. */ }
  }, [scope, storageKey])
  const [filter, setFilter] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [offline, setOffline] = useState(false)
  const pending = useRef<'foreground' | 'background' | null>(null)
  function track(id: string) {
    if (id && pending.current === 'background') return
    setCurrent(id)
    try {
      if (id) sessionStorage.setItem(storageKey, id)
      else sessionStorage.removeItem(storageKey)
    } catch { /* The in-memory selection still works without storage. */ }
  }
  const [refresh, reload] = useState(0)
  useEffect(() => {
    const refreshBalance = () => reload(n => n + 1)
    window.addEventListener('focus', refreshBalance)
    return () => window.removeEventListener('focus', refreshBalance)
  }, [])
  const attempts = useRef(new Map<string, string>())
  const reviewed = useRef('')
  const draftId = useRef<string | undefined>(undefined)
  const generatedText = useRef('')
  const hasLocalDraft = !!draftId.current || !!script
  const revisionIds = useRef<string[]>([])
  const [latestDraftId, setLatestDraftId] = useState<string>()
  const [standardDraftPrice, setDraftPrice] = useState(newScriptPoints)
  const [trial, setTrial] = useState(false)
  const [freeRegenerationsRemaining, setFreeRegenerationsRemaining] = useState<number>()
  // A trial account's second and third scripts share the same allowance across prompts and reloads.
  const trialRegeneration = trial && freeRegenerationsRemaining !== undefined
  const exhausted = trialRegeneration && freeRegenerationsRemaining === 0
  const draftPrice = trialRegeneration ? 0 : standardDraftPrice
  // Only a confirmed 422 sets failure. A pending request may still settle.
  const draftFailureNote = trialRegeneration
    ? (lang === 'en' ? 'No credits or free regenerations were used.' : '本次未扣积分，也未使用免费重生成次数。')
    : (lang === 'en' ? 'No credits were charged.' : '本次未扣积分。')
  const regenerationNote = exhausted
    ? (lang === 'en' ? 'No free regenerations left. Buy credits to regenerate.' : '免费重新生成次数已用完。购买积分后可继续。')
    : trialRegeneration
      ? (lang === 'en' ? `${freeRegenerationsRemaining} free regeneration${freeRegenerationsRemaining === 1 ? '' : 's'} remaining` : `还可免费重新生成 ${freeRegenerationsRemaining} 次`)
      : (lang === 'en' ? `${draftPrice} credits per regeneration` : `每次重新生成消耗 ${draftPrice} 积分`)
  const [undo, setUndo] = useState<{ script: string; map: StoryRoles; revision?: string; timing?: { choice?: DurationChoice; custom: string } }>()
  const [notice, setNotice] = useState('')
  const [choice, setChoice] = useState<DurationChoice>()
  const [customSeconds, setCustomSeconds] = useState('')
  const requested = topic && choice === undefined ? animationRequest(idea) : undefined
  const writing = topic && !confirm
  // Keep the same duration and idempotency key if a poll already shows the draft hold.
  const pendingGeneration = useRef<{ idea: string; seconds: number; draft?: Draft } | undefined>(undefined)
  const generatingDraft = busy === '正在编剧…' || (busy === '正在精简剧本…' && !!pendingGeneration.current?.draft)
  const retryTrial = trial && writing && pendingGeneration.current?.idea === idea ? pendingGeneration.current : undefined
  const retrySeconds = retryTrial?.seconds ?? 0
  const budget = (balance ?? 0) - (writing ? draftPrice : 0)
  const trialSeconds = trial ? retrySeconds || Math.min(defaultSeconds, affordableSeconds(budget)) : 0
  const retryReplacement = confirm && pendingGeneration.current?.idea === replacementIdea ? pendingGeneration.current : undefined
  const replacementSeconds = trial
    ? retryReplacement?.seconds ?? Math.min(defaultSeconds, affordableSeconds((balance ?? 0) - draftPrice))
    : 0
  const replacementShort = !retryReplacement && balance !== undefined && (exhausted || balance < draftPrice || (trial && !replacementSeconds))
  const selected = trialSeconds || (choice ?? requested ?? 'auto')
  const target = selected === 'custom' ? Number(customSeconds) : selected === 'auto' ? undefined : selected
  const fixedDraft = topic && validDuration(target)
  const { estimate, pauseSeconds } = scriptDuration(writing ? '' : script, lib.active, fixedDraft)
  const { seconds, invalid, tooLong, shortenTo } = animationTiming(estimate, target, trial, pauseSeconds)
  // A user's own edits can deliberately make a shorter movie. Never silently
  // accept an underfilled *generated* draft, including one restored later.
  const expandTo = fixedDraft && estimate && generatedText.current === script && estimate < minimumDraftSeconds(target)
    ? target : undefined
  const filmPrice = points(seconds)
  // A lost response may have reserved the last points. Allow the same key to retrieve it.
  const canRetry = (endpoint: string) => Array.from(attempts.current.keys()).some(key => key.startsWith(endpoint))
  const draftShort = (exhausted && !retryTrial) ||
    (balance !== undefined && (balance < draftPrice || (trial && !trialSeconds)) && !canRetry('draft'))
  const showTrialNote = writing && (!scope || trial) && !generatingDraft && !retryTrial?.draft && !draftShort
  const showTrialOffer = showTrialNote && !trialRegeneration && (!scope || trialSeconds === defaultSeconds)
  const filmShort = balance !== undefined && balance < filmPrice && !canRetry('film')
  const affordable = filmShort ? affordableSeconds(balance) : 0
  const buyButton = <button type="button" className="sm-instant" aria-haspopup="dialog" onClick={buy}>{ui('购买积分')}</button>
  const lengthPicker = (action?: ReactNode) => (
    <FilmLength action={action} jobs={jobs} target={target} estimate={estimate} unlock={trialSeconds ? buy : undefined} detected={!trialSeconds && requested !== undefined}
      disabled={!!busy} writing={writing} draftPrice={draftPrice} showTrialOffer={showTrialOffer}
      custom={selected === 'custom' ? customSeconds : typeof selected === 'number' && !presets.includes(selected) ? String(selected) : undefined}
      choose={(v, input) => {
        if (v === 'custom') setCustomSeconds(input ?? String(target || estimate || ''))
        setChoice(v)
        setNotice('')
        setFailure(undefined)
        warn('')
      }} />
  )
  const enabled = ready && lib.ready && !busy
  const api = '/api/stickman/animation/'
  const headers = { 'X-Account-Scope': scope }
  const checkDownload = useEffectEvent((rows: Task[]) => {
    // A purchase in any tab unlocks the entire account's trial films.
    if (rows.some(j => j.watermarked === false)) dismissUnlock()
    if (document.hidden || (!active && !works)) return
    if (!works && !current && (busy || idea || confirm)) return
    const id = takeOriginal(scope, works || !current ? rows : rows.filter(j => j.id === current))
    if (!id) return
    if (works) setFilter(0)
    else setCurrent(id)
    setAutoDownload(scope + '/' + id)
  })
  useEffect(() => {
    if (!scope) return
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
          setTrial(data.trial === true)
          // Jobs includes temporary holds. The draft response and the refresh in act()
          // tell us whether this attempt actually used the last free regeneration.
          if (!data.trial || !pending.current || !pendingGeneration.current) {
            setFreeRegenerationsRemaining(data.trial ? data.freeRegenerationsRemaining : undefined)
          }
          setDraftPrice(data.draftPrice ?? newScriptPoints)
          setLatestDraftId(data.latestDraftId)
          const rows: Task[] = data.jobs
          list(rows)
          setLoaded(true)
          setOffline(false)
          setRunning(rows.filter(j => !j.finished).length)
          const tracked = rows.find(j => j.id === current)
          if (current && !tracked) setCurrent('')
          checkDownload(rows)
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
    pending.current = 'foreground'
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
      pending.current = null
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
    const trialDraft = trial && endpoint === 'draft' && !('revision' in body)
    const submit = () => fetch(api + endpoint, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json', 'Idempotency-Key': key, ...(trialDraft ? { 'X-Trial-Draft': '1' } : {}) },
      body: payload,
    })
    let r = await submit()
    // Poll with the original key so a longer writer call survives the edge
    // request timeout without a second reservation or another provider call.
    while (endpoint === 'draft' && r.status === 202) {
      await r.body?.cancel()
      await new Promise(resolve => setTimeout(resolve, 4000))
      r = await submit()
    }
    if ((r.status === 402 || r.status === 400) && !pendingGeneration.current?.draft) pendingGeneration.current = undefined
    if (r.status === 402) {
      attempts.current.delete(ref)
      throw Error('请先补充积分，当前余额不足。')
    }
    if (endpoint === 'film' && r.status === 409) {
      attempts.current.delete(ref)
      draftId.current = undefined
      throw Error('请先查看我的作品，确认剧本状态后刷新重试。')
    }
    if (endpoint === 'draft' && r.status === 409) {
      const info = await r.json().catch(() => null)
      if (info?.error === 'trial_regeneration_limit' || info?.error === 'trial_changed') {
        attempts.current.delete(ref)
        if (info.error === 'trial_regeneration_limit') setFreeRegenerationsRemaining(0)
        warn(lang === 'en'
          ? 'Your trial status changed. No credits were charged. Check the remaining regenerations and cost before continuing.'
          : '试用状态已变化，本次未扣积分。请核对最新的次数和费用后再继续。')
        return
      }
    }
    if (endpoint === 'draft' && r.status === 422) {
      attempts.current.delete(ref)
      if (!('revision' in body)) {
        const info = await r.json().catch(() => null)
        setFailure(draftFailure(info?.failedDraft))
      }
      return
    }
    if (!r.ok) throw Error()
    const value = await r.json()
    attempts.current.delete(ref)
    if (trialDraft && typeof value.freeRegenerationsRemaining === 'number') {
      setFreeRegenerationsRemaining(value.freeRegenerationsRemaining)
    }
    return value
  }
  function backToPrompt() {
    pick(undefined)
    reviewed.current = script
    setFailure(undefined)
    show(false)
  }
  // Only an explicit Home action leaves the editor. Reusing a film also sets #home.
  useImperativeHandle(ref, () => ({
    goHome() {
      // Let an outstanding request finish without reopening its editor or progress page.
      if (pending.current) pending.current = 'background'
      if (confirm) backToPrompt()
      if (current) track('')
      warn('')
    },
  }))
  function reset() {
    pendingGeneration.current = undefined
    generatedText.current = ''
    originalIdea.current = ''
    clearRevisions()
    setChoice(undefined)
    setCustomSeconds('')
    draftId.current = undefined
    reviewed.current = ''
    write('')
    background('')
    cast({ groups: [], hits: [] })
    pick(undefined)
    show(false)
    warn('')
  }
  function clearRevisions() {
    revisionIds.current = []
    setUndo(undefined)
    setNotice('')
    setFailure(undefined)
  }
  async function restoreDraft() {
    const response = await fetch(api + latestDraftId + '/draft', { headers, cache: 'no-store' })
    if (!response.ok) throw Error('请刷新后重试，暂时无法找回剧本。')
    const draft = await response.json() as Draft & { targetSeconds?: number }
    setChoice(draft.targetSeconds ?? 'auto')
    const goal = trial ? Math.min(defaultSeconds, affordableSeconds(balance ?? 0)) : 0
    if (goal) await reviewTrialDraft(draft, goal, true)
    else await reviewGeneratedDraft(draft, true, draft.targetSeconds)
  }
  function draftRoles(draft: Draft, restoring = false) {
    const text = draft.script
    const roles = readAnimationRoles(text, draft.roles, draft.uncertain, lib.active)
    const chosen = references(restoring ? '' : topic ? draftSource : script, lib.active)
    for (const group of roles.groups) group.pick ??= chosen.find((p) => p.name === group.name)?.id
    return referencedRoles(roles)
  }
  function review(draft: Draft, restoring = false, roles = draftRoles(draft, restoring)) {
    clearRevisions()
    draftId.current = draft.draftId
    generatedText.current = draft.draftId ? draft.script : ''
    originalIdea.current = restoring ? '' : draftSource
    pick(undefined)
    if (trialSeconds) setChoice(trialSeconds)
    write(draft.script)
    cast(roles)
    background(draft.background)
    show(pending.current !== 'background')
  }
  function adjustScript(goal: number, changeDuration = false) {
    if (!enabled) return
    void act(expandTo ? '正在调整剧本…' : '正在精简剧本…', async () => {
      pick(undefined)
      setFailure(undefined)
      setNotice('')
      const starting: Draft = { script, background: bg, roles: [], uncertain: [] }
      const limit = tooLong || trial || changeDuration ? goal : reviewLimit(goal)
      const fitted = await fitDraftWithin(starting, goal, limit, { fitToTarget: fixedDraft, initialRoles: map })
      revisionIds.current.push(...fitted.revisions)
      setFailure(undefined)
      const result = fitted.draft
      // Compare the approved and final text directly so intermediate rewrites
      // cannot discard a look on a line that survived the whole edit.
      const fresh = readAnimationRoles(result.script, result.roles, result.uncertain, lib.active)
      const { roles, checkLooks } = revisionCast(script, map, result.script, fresh)
      setUndo({ script, map, revision: result.draftId, timing: changeDuration ? { choice, custom: customSeconds } : undefined })
      if (changeDuration) setChoice(goal)
      write(result.script)
      cast(roles)
      setNotice(checkLooks ? '部分原句已改写，请核对这些位置的角色造型。' : '')
    })
  }
  async function fitDraftWithin(draft: Draft, goal: number, limit: number, {
    fitToTarget, restoring = false, trialMode = false, initialRoles,
  }: { fitToTarget: boolean; restoring?: boolean; trialMode?: boolean; initialRoles?: StoryRoles }) {
    let current = draft
    const initial = scriptDuration(current.script, lib.active, fitToTarget)
    let { estimate, pauseSeconds } = initial
    let map = initialRoles ?? draftRoles(draft, restoring)
    const revisions: string[] = []
    const original = references(draft.script, lib.active)
    let stalled = 0
    let aim = goal
    // Explicitly shortening a user edit should never trigger a re-expansion.
    const generated = fitToTarget && (!initialRoles || generatedText.current === draft.script)
    const floor = generated && !(restoring && estimate <= limit) ? minimumDraftSeconds(goal) : 0
    let holds = initial.holds
    const heldSeconds = (times: number[]) => times.reduce((sum, value) => sum + value, 0)
    const needsFit = () => estimate < floor || estimate > limit || pauseSeconds >= goal
    let passes = 0
    if (needsFit()) {
      if (!initialRoles) pendingGeneration.current = { idea: draftSource, seconds: goal, draft }
      if (estimate >= floor) wait('正在精简剧本…')
    }
    // Continue from the best valid version. Only the editor's own estimate
    // can pass the gate. Keep the initial paid draft ID throughout.
    while (needsFit()) {
      const expand = estimate < floor
      if (fitToTarget && passes++ >= 3) break
      if (!fitToTarget && !trialMode && limit === goal) {
        const gap = estimate - goal
        if (gap > 0 && gap <= Math.max(12, Math.ceil(goal * .15))) {
          // The model consistently lands about 20 seconds above a 180-second ask.
          // Near the limit, compensate for that measured bias instead of repeating it.
          aim = Math.min(aim, Math.max(minSeconds, goal - Math.max(10, gap)))
        }
      }
      const result: Draft | undefined = await post('draft', {
        revision: expand ? 'expand' : 'shorten', script: current.script, background: draft.background,
        estimateSeconds: estimate, targetSeconds: aim, roleInstructions,
        ...(generated && { fitToTarget, silent: !initial.hasSpeech,
          idea: restoring ? '' : initialRoles ? originalIdea.current : draftSource }),
        roles: map.groups.map(g => g.name),
      }).catch(() => undefined)
      const text = result?.script ?? ''
      const candidate = scriptDuration(text, lib.active, fitToTarget)
      const next = candidate.estimate
      const improved = expand
        ? next > estimate && next - limit < floor - estimate && candidate.pauseSeconds === pauseSeconds &&
          candidate.holds.length === holds.length && holds.every((seconds, i) => seconds === candidate.holds[i])
        : next > 0 && next < estimate && !current.script.trim().startsWith(text.trim()) &&
          (!generated || (candidate.holds.length <= holds.length && heldSeconds(candidate.holds) <= heldSeconds(holds)))
      const ids = new Set(references(text, lib.active).map(r => r.id))
      if (result && improved && candidate.hasSpeech === initial.hasSpeech && withinLimit(text, fastScriptLimit) &&
          !(generated && invalidDraftEdit(current.script, text, expand)) &&
          !unknownMention(text, lib.active) && original.every(r => ids.has(r.id))) {
        if (result.draftId) revisions.push(result.draftId)
        const fresh = readAnimationRoles(text, result.roles, result.uncertain, lib.active)
        map = revisionCast(current.script, map, text, fresh).roles
        current = { ...result, background: draft.background }
        estimate = next
        pauseSeconds = candidate.pauseSeconds
        holds = candidate.holds
        stalled = 0
      } else {
        if (expand) break
        stalled++
        if (result && !fitToTarget && !trialMode) aim = Math.max(minSeconds, aim - Math.max(10, Math.ceil(goal * .08)))
        if (stalled >= 3) break
      }
    }
    // Keep the saved full draft and its original reservation on a failed
    // retry. A short draft stays editable with a free adjustment action.
    if (needsFit() && !restoring) {
      if (initialRoles && estimate < floor) throw Error('请稍后再试，已保留当前剧本，调整不扣积分。')
      if (estimate >= floor && (initialRoles || trialMode || confirm)) {
        throw Error('请稍后继续精简，剧本已保存，无需再次扣分。')
      }
    }
    if (!initialRoles) pendingGeneration.current = undefined
    return { draft: current, roles: map, revisions }
  }
  async function reviewBoundedDraft(draft: Draft, goal: number, fitToTarget: boolean,
    restoring = false, trialMode = false) {
    const fitted = await fitDraftWithin(draft, goal, reviewLimit(goal, trialMode), { fitToTarget, restoring, trialMode })
    review({ ...draft, script: fitted.draft.script }, restoring, fitted.roles)
    revisionIds.current = fitted.revisions
  }
  function reviewTrialDraft(draft: Draft, goal: number, restoring = false) {
    // Tolerance only affects acceptance. Every rewrite targets the original video length.
    return reviewBoundedDraft(draft, goal, true, restoring, true)
  }
  async function reviewGeneratedDraft(draft: Draft, restoring = false, requested?: number) {
    const fixed = validDuration(requested)
    if ((!fixed || restoring) && scriptDuration(draft.script, lib.active, fixed).estimate <= maxSeconds) return review(draft, restoring)
    const goal = fixed ? requested : maxSeconds
    await reviewBoundedDraft(draft, goal, fixed, restoring)
  }
  function next() {
    if (!topic) {
      if (script === reviewed.current) return show(true)
      review({ script, background: bg, roles: [], uncertain: [] })
      return
    }
    const retry = confirm ? retryReplacement : retryTrial
    const goal = retry ? retry.seconds || undefined : confirm && trial ? replacementSeconds : target
    if (!confirm) setIdea(idea) // Keep the submitted language fixed for retries.
    void act('正在编剧…', async () => {
      setFailure(undefined)
      setNotice('')
      try {
        if ((trial || confirm) && !retry?.draft) pendingGeneration.current = { idea: draftSource, seconds: goal ?? 0 }
        const result = retry?.draft ?? await post('draft', {
          idea: draftSource,
          targetSeconds: goal ?? null,
          roleInstructions,
          roles: references(draftSource, lib.active).map((r) => r.name),
        })
        pendingGeneration.current = undefined
        if (!result) return
        if (trial && goal) await reviewTrialDraft(result, goal)
        else await reviewGeneratedDraft(result, false, goal)
        if (confirm) {
          if (!trial && choice === undefined) setChoice(goal ?? 'auto')
          setIdea(draftSource)
        }
      } catch (e) {
        if (e instanceof Error && e.message.startsWith('请')) throw e
        throw Error('请保留当前输入，编剧结果暂未确认。请稍后重试。')
      }
    })
  }
  async function submit() {
    if (!seconds || !estimate || shortenTo || expandTo) return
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
      inspect: false,
      draftId: draftId.current,
      revisionIds: revisionIds.current,
    })
    setLatestDraftId(undefined)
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
    const roles = {groups, hits: hits.sort((a,b) => a.start - b.start)}
    fillAnimationNames(story.script, roles)
    cast(roles)
    if (story.seconds) setChoice(story.seconds)
    if (ratios.includes(story.ratio)) aspect(story.ratio)
    if (animationStyles.includes(story.style)) choose(story.style)
    reviewed.current = story.script
    track('')
    if (pending.current !== 'background') {
      show(true)
      window.location.hash = 'home'
    }
  }

  const visible = works ? jobs.filter(j => !filter || category(j) === filter) :
    jobs.filter(j => j.id === current)
  return (
    <div className={works ? 'an-grid an-gallery' : 'an-grid'}>
      <div hidden={works || !!current} className={confirm ? 'an-edit' : 'an-create sm-meadow-hero'}>
        {!confirm && active && !works && !current && <Meadow lang={lang} />}
        {!confirm && <div className="an-intro" data-meadow-title={lang === 'en' && topic ? true : undefined}>
          <h1>{lang === 'en' && topic ? 'AI Stickman Animation Maker' : ui('今天想讲什么故事？')}</h1>
          <p>{topic ? ui('写下你的想法，AI 帮你写成动画剧本。') : ui('粘贴原稿，保留原话。')}</p>
        </div>}
        {!confirm && <ul className="an-features" aria-label={lang === 'en' ? 'Why Stickman Animation Maker' : '网站特点'}>
          {(lang === 'en' ? [
            'Type it. Make an animation.',
            'Comedy, explainers, stories & more',
            'Many built-in characters',
            'Custom characters welcome',
            'Multiple animation styles',
          ] : [
            '会打字，就会做动画',
            '搞笑 / 科普 / 故事…都能做',
            '内置多角色',
            '可定制自己的角色',
            '多种动画风格',
          ]).map(feature => <li className="an-feature" key={feature}>{feature}</li>)}
        </ul>}
        <div className="an-panel">
        <ol className="an-steps" aria-label={ui('创作步骤')}>
          <li aria-current={!confirm ? 'step' : undefined} className={confirm ? 'done' : undefined}>
            <span aria-hidden="true">{confirm ? '✓' : '1'}</span>{lang === 'en' ? 'Script' : '生成剧本'}
          </li>
          <li aria-current={confirm ? 'step' : undefined}>
            <span aria-hidden="true">2</span>{lang === 'en' ? 'Animation' : '生成动画'}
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
                  {v ? ui('主题生成') : ui('文案生成')}
                </button>
              ))}
            </div> : null}
            {showTrialNote && trialRegeneration && <p className="an-trial-note" id="animation-trial-note">{regenerationNote}</p>}
            {topic && <label className="an-prompt-label" htmlFor="animation-input">
              <Icon name="pencil" />{lang === 'en' ? 'Enter a topic or story idea' : '输入一个主题或故事创意'}
            </label>}
            <div className="an-prompt">
            <textarea
              id="animation-input"
              onFocus={prepareLogin}
              ref={ideaInput}
              placeholder={topic ? ui('比如，一个小火柴人捡到了迷路的星星，想送它回家…') : undefined}
              aria-label={topic ? undefined : ui('原稿')}
              aria-describedby={showTrialOffer || (showTrialNote && trialRegeneration) ? 'animation-trial-note' : undefined}
              rows={topic ? 5 : 10}
              maxLength={topic ? ideaLimit : undefined}
              disabled={!!busy}
              value={topic ? idea : script}
              onChange={e => {
                if (topic) setIdea(e.target.value)
                else if (withinLimit(e.target.value, fastScriptLimit)) write(e.target.value)
                else return warn('剧本已达到字数上限，请先缩短正文。')
                setFailure(undefined)
                warn('')
              }}
            />
            <span>{topic ? idea.length : characterCount(script)} / {topic ? ideaLimit : fastScriptLimit}</span>
            </div>
            {topic && <div className="an-examples">
              <span>{lang === 'en' ? 'Need an idea?' : '试试这些灵感'}</span>
              <div className="an-suggestions">
                {examples.map(example => <button type="button" key={example.en} className="an-example" data-genre={example.genre[lang]} aria-description={example.genre[lang]} disabled={!!busy}
                  onClick={() => offerExample(example)}>{example[lang]}</button>)}
                <button type="button" className="an-refresh" disabled={!!busy}
                  aria-label={lang === 'en' ? 'More ideas' : '换一批'} title={lang === 'en' ? 'More ideas' : '换一批'}
                  onClick={() => setExamples(drawExamples)}>
                  <Icon name="refresh" />
                </button>
              </div>
              {!retryTrial?.draft && (hasLocalDraft || latestDraftId) && <button type="button" className="an-restore"
                disabled={!!busy || !lib.ready}
                onClick={() => hasLocalDraft ? show(true) : void act('正在载入…', restoreDraft)}>
                <Icon name="history" />
                {hasLocalDraft ? ui('返回已生成的剧本') : ui('恢复上次剧本（免费）')}
              </button>}
              <dialog className="sm-pack" ref={replaceDialog} aria-labelledby="example-title">
                <h2 id="example-title">{lang === 'en' ? 'Replace your current idea?' : '替换当前文案？'}</h2>
                <p lang={lang}>{suggestion?.prompt[lang]}</p>
                <div>
                  <button type="button" onClick={() => replaceDialog.current?.close()}>{lang === 'en' ? 'Cancel' : '取消'}</button>
                  <button type="button" onClick={() => {
                    replaceDialog.current?.close()
                    if (suggestion) fillExample(suggestion)
                  }}>{lang === 'en' ? 'Use example' : '使用示例'}</button>
                </div>
              </dialog>
            </div>}
            {showTrialOffer && !trialSeconds && <TrialOffer />}
            {topic && failure && <p role="alert">{failureMessage(failure,lang) || ui('编剧未完成，已保留输入，请重试。')} {draftFailureNote}</p>}
            {topic && !busy && draftShort && <div className="an-rewrite"><div role="alert">
              {exhausted ? regenerationNote : trial ? (lang === 'en' ? 'Not enough trial credits for a new script and video.' : '试用积分不足以制作新剧本和动画。')
                : <>{ui('生成新剧本需要')} {draftPrice} {ui('积分，当前积分不足。')}</>}
            </div></div>}
            {lengthPicker(generatingDraft ? (
              <div className="an-writing" role="status" aria-atomic="true">
                <span><WritingPencil />{ui(busy)}</span>
                <div className="an-writing-track" aria-hidden="true" />
              </div>
            ) : <button className="an-go"
              type="button"
              onPointerEnter={prepareLogin} onFocus={prepareLogin}
              onClick={login ?? (draftShort ? buy : next)}
              disabled={!!busy || (!draftShort && (invalid || (!retryTrial?.draft && !(topic ? idea : script).trim()) || (topic && !login && !enabled)))}
            >
              <Icon name="wand" />{draftShort ? (lang === "en" ? "Buy credits to continue" : "购买积分并继续") : retryTrial?.draft && !busy ? ui('继续精简（免费）') : topic ? (failure ? ui('重新生成剧本') : ui('生成剧本')) : ui('确认剧本与角色')}
            </button>)}

          </>
        ) : (
          <fieldset disabled={!!busy} className="an-form">
            <div className="an-columns">
            <div className="an-text">
            <label>
              {ui('故事背景')}
              <textarea
                rows={4}
                value={bg}
                onChange={(e) => {
                  if (!withinLimit(e.target.value, backgroundLimit)) return warn('故事背景最多 1200 个字符。')
                  background(e.target.value)
                  if (issue === '故事背景最多 1200 个字符。') warn('')
                }}
                placeholder={ui('只供画面参考，不配音')}
              />
            </label>
            <h2 className="an-script-heading">{ui('剧本正文')}</h2>
            <RoleScript
              key={undo?.revision ?? draftId.current ?? 'original'}
              editorId="animation-story"
              castLabels={castLabels}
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
            {generatingDraft ? (
              <div className="an-script-actions" role="status">
                <span className="an-draft-progress"><Icon name="refresh" />{ui(busy)}</span>
              </div>
            ) : <div className="an-script-actions">
              {topic && <div className="an-regeneration">
                <button type="button" className="an-regenerate"
                  aria-describedby={retryReplacement?.draft ? undefined : 'regeneration-note'}
                  aria-haspopup={retryReplacement?.draft ? undefined : 'dialog'} disabled={!enabled || balance === undefined || invalid}
                  onClick={() => {
                    if (retryReplacement?.draft) return next()
                    if (exhausted && !retryReplacement) return buy()
                    setReplacementIdea(retryReplacement?.idea ?? (originalIdea.current || bg))
                    regenerateDialog.current?.showModal()
                  }}>
                  <Icon name="refresh" />
                  {retryReplacement?.draft ? ui('继续精简（免费）') :
                    lang === 'en' ? 'Regenerate script' : '重新生成剧本'}
                </button>
                {!retryReplacement?.draft && <small id="regeneration-note" aria-live="polite">{regenerationNote}</small>}
              </div>}
              {undo && (
                <button type="button" className="an-undo" onClick={() => {
                  write(undo.script)
                  if (undo.timing) {
                    setChoice(undo.timing.choice)
                    setCustomSeconds(undo.timing.custom)
                  }
                  cast(undo.map)
                  pick(undefined)
                  setUndo(undefined)
                  setFailure(undefined)
                  warn('')
                  setNotice('已恢复改写前的剧本和角色。')
                }}>{ui('撤销改写')}</button>
              )}
            </div>}
            {!generatingDraft && (notice || busy.includes('剧本')) && <p role="status">{ui(notice || busy)}</p>}
            {failure && <p role="alert">{failureMessage(failure,lang)} {ui('未能改写，已保留当前剧本。')} {draftFailureNote}</p>}
            </div>
            <dialog ref={regenerateDialog} className="an-regenerate-dialog" aria-labelledby="regenerate-title">
              <h2 id="regenerate-title">{lang === 'en' ? 'Regenerate script?' : '重新生成剧本？'}</h2>
              <p>{lang === 'en'
                ? 'When the new script is ready, it will replace your script, story background and cast. Your visual style and aspect ratio will stay the same.'
                : '新剧本生成成功后会替换当前正文、故事背景和角色，保留视频风格和画面比例。'}</p>
              {!originalIdea.current && bg && <p>{lang === 'en'
                ? 'The original prompt is unavailable. We filled in the story background instead.'
                : '未找到原提示词，已用故事背景预填。'}</p>}
              <label>{lang === 'en' ? 'Story idea' : '创作主题'}
                <textarea rows={5} maxLength={ideaLimit} value={replacementIdea}
                  onChange={e => setReplacementIdea(e.target.value)} />
              </label>
              {!replacementShort && <p>{regenerationNote}</p>}
              {replacementShort && <p role="alert">{exhausted ? regenerationNote : lang === 'en'
                ? 'Not enough credits to regenerate. Your current script is safe.'
                : '积分不足，无法重新生成。当前剧本已保留。'}</p>}
              <div>
                <button type="button" onClick={() => regenerateDialog.current?.close()}>{lang === 'en' ? 'Cancel' : '取消'}</button>
                <button type="button" disabled={!replacementShort && (!replacementIdea.trim() || !enabled || invalid)}
                  onClick={() => {
                    regenerateDialog.current?.close()
                    if (replacementShort) buy()
                    else next()
                  }}>
                  {replacementShort ? ui('购买积分') : trialRegeneration ? (lang === 'en' ? 'Regenerate for free' : '免费重新生成')
                    : lang === 'en' ? `Regenerate · ${draftPrice} credits` : `重新生成 · ${draftPrice} 积分`}
                </button>
              </div>
            </dialog>
            <div className="an-config">
            <div className="an-role-heading">
              <h2>{ui('本片角色')}</h2>
              <small>{ui('可更换默认形象')}</small>
            </div>
            <div className="an-picks an-cast">
              {map.groups.map((g, i) => {
                const { name, detail } = castLabels[i]
                const person = g.pick ? profileFor(g.pick, lib.active) : undefined
                return (
                  <div className="an-character" key={i}>
                    {person ? <PortraitImage role={person} /> : <span aria-hidden="true" className="an-initial">{Array.from(name)[0]}</span>}
                    <div>
                      <strong title={g.name} dir="auto">{name}</strong>
                      {detail && <small dir="auto">{detail}</small>}
                    </div>
                    <div className="an-character-actions">
                      <span className={person ? 'an-current-look' : 'an-ai-tag'}>
                        {person ? roleName(person) : ui('AI 设计')} <span aria-hidden="true">✓</span>
                      </span>
                      <button type="button" aria-label={(detail ?? name) + ui('，更换形象')} title={g.name} aria-haspopup="dialog"
                        onClick={() => pick(i)}>
                        {ui('更换形象')}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
            {who !== undefined && map.groups[who] && (
              <CastLookPicker map={map} group={who} label={castLabels[who].detail ?? castLabels[who].name} onChange={cast} close={() => pick(undefined)} />
            )}
            <h2>{ui('动画设置')}</h2>
            <div className="st-settings">
              <label>
                {ui('视频风格')}{' '}
                <select value={style} onChange={(e) => choose(e.target.value)}>
                  {animationStyles.map((v) => (
                    <option key={v} value={v}>{ui(v)}</option>
                  ))}
                </select>
              </label>
              <label>
                {ui('画面比例')}{' '}
                <select value={ratio} onChange={(e) => aspect(e.target.value)}>
                  {ratios.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            </div>
            {lengthPicker()}
            <div className="an-rewrite">
              {!filmShort && shortenTo && !generatingDraft && <>
                {!tooLong && <div role="status" className="an-shortfall">
                  {lang === 'en' ? `This script may be too long for ${shortenTo} seconds.` : `这份剧本可能无法在 ${shortenTo} 秒内讲完。`}
                </div>}
                <button type="button" disabled={!enabled} onClick={() => adjustScript(shortenTo)}>
                  {ui('精简剧本')}
                </button>
              </>}
              {expandTo && !generatingDraft && <>
                <div role="status" className="an-shortfall">
                  {lang === 'en' ? `This script is short of your ${expandTo}-second target. Edit it or try a free adjustment.`
                    : `剧本偏短，未达到 ${expandTo} 秒的目标。可直接编辑，或让系统免费调整。`}
                </div>
                <button type="button" disabled={!enabled} onClick={() => adjustScript(expandTo)}>
                  {lang === 'en' ? 'Adjust script for free' : '免费调整剧本'}
                </button>
              </>}
              {filmShort && <div role="alert" className="an-shortfall">
                {lang === 'en' ? `You need ${filmPrice - balance} more credits for ${seconds} seconds.`
                  : `积分不足，制作 ${seconds} 秒动画还差 ${filmPrice - balance} 积分。`}
              </div>}
              {!!affordable && estimate > affordable && (
                <button type="button" disabled={!enabled} onClick={() => adjustScript(affordable, true)}>
                  {ui('AI 精简至约')} {affordable} {ui('秒')}
                </button>
              )}
              {filmShort && buyButton}
            </div>
            </div>
            </div>
            {unknownMention(script, lib.active) && <p role="alert">{ui('请检查未绑定的 @ 角色。')}</p>}
            <div className="st-tools">
              <button type="button" onClick={backToPrompt}>
                <Icon name="back" />{ui('上一步')}
              </button>
              {!!seconds && !!estimate && !tooLong && <div className="an-cost">
                <span><Icon name="coin" />{seconds} {ui('秒视频')} · {lang === 'en' ? `${filmPrice} credits` : `动画消耗 ${filmPrice} 积分`}</span>
                <span><Icon name="timer" />{ui('预计制作约')} {Math.ceil(predicted(seconds, jobs) / 60)} {ui('分钟')}</span>
              </div>}
              <button
                type="button"
                disabled={!enabled || balance === undefined || filmShort || !seconds || !estimate || !!shortenTo || !!expandTo || unknownMention(script, lib.active)}
                onClick={() => void act('提交中…', submit)}
              >
                <Icon name="make" />{ui('生成动画')}<span className="an-accessible">{!!seconds && !!estimate && !tooLong && ' · ' + filmPrice + ' ' + ui('积分')}</span>
              </button>
            </div>
            <small>{trial
              ? (lang === 'en'
                ? 'We reserve animation credits when you submit and return them if no usable video is delivered. Only the first successful trial script costs credits.'
                : '提交时预留动画积分。若未交付可用视频，系统会自动退回这些积分。试用期间仅首次成功生成剧本收取积分。')
              : ui('提交时预留动画积分。若未交付可用视频，系统会自动退回这些积分。已交付的剧本单独计费。')}</small>
          </fieldset>
        )}
        </div>
        {loaded && !offline && !ready && balance !== undefined && <p>{ui('制作服务暂不可用，请稍后再试。')}</p>}
      </div>
      {busy && !generatingDraft && (writing || !busy.includes('剧本')) && <p role="status">{ui(busy)}</p>}
      {issue && <p role="alert">{ui(issue)}</p>}
      {offline && <p role="status">{ui('暂时无法更新任务，正在重试。')}</p>}
      {!works && !current && writing && !busy && <Inspiration lang={lang} apply={offerExample} />}
      {works && <>
        <h1>{ui('我的作品')}</h1>
        <div className="an-filters">
          {filters.map((name,i) => <button type="button" key={name} aria-pressed={filter === i}
            onClick={() => setFilter(i)}>{ui(name)}</button>)}
        </div>
      </>}
      {(works || current) && (active || works) && <>
        {!visible.length && !offline && <p>{!loaded ? ui('正在加载…') : works ? (filter ? ui('暂无符合条件的作品。') : ui('还没有作品，去首页创作第一部动画吧。')) : ui('正在获取任务状态…')}</p>}
        <div className="an-results">
        {visible.map((j) => (
          <article className="an-quote" key={j.id}>
            {j.movie && <Film key={scope + String(works) + j.version} job={j} scope={scope} preview={works} unlock={unlock}
              auto={j.watermarked === false && autoDownload === scope + '/' + j.id} setAutoDownload={setAutoDownload} />}
            <h2>{displayTitle(j.title, lang)}</h2>
            {works && j.created && <small>{new Date(j.created * 1000).toLocaleString(lang)}</small>}
            <Progress job={j} estimate={predicted(j.duration, jobs)} />
            {j.recoverable && (
              <button type="button" disabled={!ready || !!busy || (balance ?? 0) < (j.quote ?? 0)}
                onClick={() => void act('正在恢复…', async () => {
                  await post('resume', { id: j.id, attempt: j.attempt, quote: j.quote })
                  if (!works) track(j.id)
                  setFilter(0)
                  list(items => items.map(item => item.id === j.id ? { ...item, recoverable: false, finished: false,
                    points: j.quote, stage: '正在排队' } : item))
                })}>{ui('恢复生成 ·')} {j.quote ?? 0} {ui('积分')}</button>
            )}
            {j.reusable && j.finished && <button type="button" className="sm-instant"
              disabled={!!busy} onClick={() => {
                if (works && (idea || script) && !window.confirm(ui('重新创作会替换首页尚未提交的内容，继续吗？'))) return
                void act('正在载入…', () => reuse(j))
              }}>{ui('重新创作')}</button>}
          </article>
        ))}
        </div>
        {!works && <button type="button" onClick={() => { track(''); warn('') }}>{ui('继续创作')}</button>}
      </>}
    </div>
  )
}
