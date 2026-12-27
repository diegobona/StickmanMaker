import { publicHref } from '../locale-paths'
import { Wordmark } from './Wordmark'
import { LanguageSwitch, useStudioLocale } from './studioLocale'
import { matchesPack, pack, packLink, packPrice, packMinutes, defaultSeconds, newScriptPoints } from './creditPack.ts'
import { Icon } from './StudioArt.tsx'
import { GoogleOneTap, disableGoogleAutoSelect, preloadGoogleIdentity } from '../commerce/google-one-tap.tsx'
import type { ActiveSpace } from '../commerce/account-events.ts'
import { createCheckout } from '../commerce/checkout-client.ts'
import { rememberCheckout } from '../commerce/checkout-return.ts'
import { imageMessages } from './imageMessages.ts'
import { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Studio } from './Studio.tsx'
import { Animation, type AnimationHandle, requestOriginal } from './Animation.tsx'
import { modes, type Mode } from './studio.ts'
import { Composer, type FilmInput, type StoryInput } from './Composer.tsx'
import { type Delivery, type Preference, deliveryLabel } from './delivery.ts'
import type { Writing } from './script.ts'
import type { CastVersion } from './cast.ts'
import { LibraryProvider, LibraryPage } from './RoleLibrary.tsx'
import './creator.css'
import './mint.css'
import './meadow.css'
import { ThemeToggle } from '../components/ThemeToggle'

type Scope = ActiveSpace & { welcome?: boolean; profile?: {name?: string; email?: string; picture?: string} }
type Item = { id: string; title: string; state: string; stage: string }
type Job = Item & {
  engine?: 'fast' | 'studio' | null
  duration?: number
  reviewed?: string
  ratio?: string
  studioMode?: Mode
  automaticCast?: string | null
  characterVersion: number
  delivery: Delivery
  preference?: Preference
  narratorVoice?: string
  script: string
  background?: string
  original?: string
  roleLinks?: string | null
  writingMode?: 'topic' | 'adjust'
  source?: string
  initialDraft?: string
  writingId?: string
  error: string | null
  links: Record<string, string>
  shots: { scene: string }[]
}
type Balance = {
  studio?: boolean
  seconds: number
  voice: string
  localPlanner?: boolean
  images?: boolean
  fast?: boolean
}
const states: Record<string, string> = {
  queued: '排队中',
  rendering: '正在配音、渲染或质检',
  ready: '已完成',
  failed: '失败',
  cancelled: '已取消',
}
const stages: Record<string, string> = {
  preparing: '准备素材',
  studioquote: '核对本镜报价',
  uploading: '准备视频和音频参考素材',
  guiding: '按镜头同步出镜角色的对白',
  studiosave: '保存镜头',
  speech: '校验时长与准备分镜',
  backdrops: '匹配与准备场景背景',
  directing: '核对配音与分镜',
  keyframes: '绘制 AI 关键帧',
  quoting: '核对分镜视频报价',
  filming: 'VGenV Fast 正在生成视频，含排队和下载',
  animation: '制作动画与混音',
  saving: '保存视频和字幕',
  verifying: '核对文件',
}
const progress = (item: Item) =>
  item.state === 'rendering' ? (stages[item.stage] ?? states.rendering) : states[item.state]
const messages: Record<string, string> = {
  studio_invalid: '素材或生成参数不符合当前模式，请检查文件格式、大小和数量。',
  video_asset: '上传或处理参考视频、音频失败，请检查素材。',
  video_guide: '对白引导音频不可用，未提交视频任务。请检查配音或稍后重试。',
  video_disabled: 'AI 视频接口尚未启用。请检查本地服务配置。',
  video_interrupted: '上次运行中断，为避免重复收费已停止。',
  video_alignment: '分镜与配音时段没有一一对应，已停止生图。请重新生成分镜。',
  video_plan: '未能生成完整分镜，未提交视频任务。',
  video_reference: '请确认单镜最多使用 9 张角色标准图，且所有标准图均可读取。',
  ...imageMessages,
  video_image: '关键帧未通过检查或生图失败，未提交视频任务。',
  video_price: 'VGenV 报价不可用或费用与预期不符，任务已停止。',
  video_submit: '视频任务未能全部提交，已提交的镜头可能产生费用。',
  video_failed: '视频生成或状态查询失败。已完成的镜头可能产生费用。',
  video_timeout: '视频等待超时，已提交的镜头可能继续生成并收费。',
  video_download: '视频已生成，但未能完整取回。请先核对服务商记录，避免重复付费。',
  writer_offline: 'AI 编剧未启用。你仍可以选择文案生成并粘贴英文原稿。',
  invalid_background: '请将故事背景控制在 1200 个字符以内，并移除特殊控制字符。',
  invalid_source: '请输入主题或完整的原稿。',
  invalid_language: '请选择中文、英语或自动识别。',
  invalid_draft: '剧本语言与初稿不一致。请返回修改主题或切换到文案生成。',
  writing_failed: 'AI 编剧服务暂时不可用，输入已保留，未扣视频秒数。',
  writing_invalid: '旧版剧本未通过校验，输入已保留。',
  writing_refused: '模型明确拒绝了这次请求。输入已保留，请检查内容后再试。',
  writing_timeout: 'DeepSeek 响应超时。已保留输入，没有自动重试。',
  writing_network: '连接 DeepSeek 失败，请检查网络。已保留输入。',
  writing_busy: 'DeepSeek 请求过于频繁，请稍后重试。',
  writing_access: 'DeepSeek 身份验证或权限检查失败，请检查接口配置。',
  writing_balance: 'DeepSeek 接口余额不足，请检查服务账户。',
  writing_service: 'DeepSeek 服务请求失败，已保留输入，请稍后重试。',
  writing_empty: '模型返回了空结果，已保留输入。',
  writing_format: '模型返回格式有误，缺少需要的正文或角色信息。已保留输入。',
  writing_json: '编剧回复的格式不完整，无法提取正文。已保留输入。',
  writing_structure: '剧本里有无法识别的台词或动作格式。已保留输入。',
  writing_repair: '已尝试一次格式修复，仍无法提取完整剧本。已保留输入。',
  writing_repair_changed: '修复后的台词与原回复对不上，已停止生成并保留输入。',
  draft_recovered: '已在本地恢复剧本，请核对正文和角色。',
  draft_repaired: '已调用一次 AI 修复格式，请核对台词、动作和角色。',
  writing_truncated: '模型输出被截断，未返回完整内容。已保留输入。',
  draft_partial: '模型输出被截断，已找回正文。请核对结尾和角色。',
  draft_background: '故事背景格式有误，已保留剧本。可补充背景或留空。',
  draft_identity: '生成的角色与原先指定的角色不一致，请核对标记或编辑正文。',
  draft_symbols: '请检查剧本正文中的特殊符号或空行。',
  draft_cleaned: '已清理不可显示的控制字符，请核对正文。',
  script_oversize: '剧本正文过长，请缩短到 8000 个字符以内。',
  writing_limit: '编剧请求较多，请稍后再试。',
  writing_pending: '剧本正在处理中，稍后请用相同输入重试。',
  scene_count: '最多指定 20 场，请合并部分场景。',
  empty_scene: '每个场景编号后都需要有正文。',
  script_length: '请调整到 60–85 个英文单词。',
  script_zh_length: '请调整到 95–148 个汉字，标点不计入。',
  script_zh_symbols: '请用中文和常用标点，数字请写成汉字。',
  zh_planner: '中文分镜暂不可用，请检查文本模型配置后重试。',
  invalid_gloss: '中文分镜没有逐句对齐。已释放预留，请重新生成。',
  gloss_unavailable: '中文分镜暂时不可用。已释放预留，请稍后重试。',
  invalid_delivery: '请选择配音方式。',
  action_long: '动作描述请控制在 180 个汉字或 100 个英文单词以内，配音单独计算。',
  script_sparse: '这段内容较短，请补充人物动作、关键转折或台词。',
  action_length: '动作说明请写 30–148 个汉字或 18–85 个英文单词。',
  lines_length: '对白与动作说明合计需 45–148 个汉字或 28–85 个英文单词。',
  no_lines: '请用主角、配角标签或双引号标明人物台词。',
  no_narration: '混合配音还需要旁白。请补充旁白或选择仅角色对白。',
  no_voice: '没有可配音的内容，请补充台词或选择无人声。',
  turn_length: '台词和动作合计需 45–148 个汉字或 28–85 个英文单词。',
  role_language: '台词中读出的名字需要与剧本同语种。可以在行首用 @角色名 指定说话人，台词中写名字的读音。',
  role_limit: '每个剧本最多引用 12 个角色。',
  role_engine: '定制角色需要使用 AI 关键帧模式，请在高级设置切换。',
  invalid_roles: '角色标记已失效，请重新识别或修改正文。',
  unknown_speaker: '请从角色库选择有效的 @角色，或使用主角、配角等标签。',
  too_many_speakers: '程序动画仅支持两位角色配音。多人对白请在高级设置切换到 AI 关键帧模式。',
  empty_turn: '每个角色标签后都需要有正文。',
  speech_long: '预计朗读时间过长，请缩短句子或减少长词。',
  script_english: '请使用英文正文和常用标点，避免单独的符号。',
  insufficient_credits: '可用秒数不足。',
  duration_long: '实际配音和动作超过 180 秒，请精简内容或分成多条视频。原文已保留。',
  container_409: '实测语速无法适配所选时长，请切回自动时长或调整台词长度。',
  container_412: '没有可确认说话人的台词，请用主角、配角标注台词或改为仅旁白。已释放预留。',
  container_422: '配音或画面质检未通过，已释放预留。',
  container_503: '渲染服务暂时无法连接，已释放预留。请稍后重试。',
  container_504: '配音服务超时，已释放预留。请稍后重试。',
  render_failed: '生成中断，已释放预留。请重试。',
  character_conflict: '角色已在其他页面更新，请重新加载最新版本后再编辑。',
  invalid_character: '无法使用这个角色版本，请刷新后重试。',
  guide_invalid: '请检查每个镜头的画面、出镜角色和动作说明。',
  guide_upload: '图片无法使用，请选择 4 MB 以内的 PNG 或 JPEG。',
  guide_missing: '找不到这个分镜或图片，请重新打开当前账号的草稿。',
  guide_duplicate: '同一角色在同一镜头中只能使用一种造型。',
  guide_pending: '请求还在处理中，请稍后重试。不会重复提交。',
  guide_offline: '预览音轨未能合成，请检查本地渲染服务。',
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
  const [video, setVideo] = useState<{ cny: number; images?: number; imagesMs: number; videoMs: number }>()
  const [notes, setNotes] = useState<ReviewNote[]>([])
  useEffect(() => {
    const controller = new AbortController()
    setNotes([])
    setVideo(undefined)
    void fetch(url, { signal: controller.signal, cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((report) => {
        if (!controller.signal.aborted && report?.video?.tier === 'fast') setVideo(report.video)
        if (!controller.signal.aborted && Array.isArray(report?.warnings)) setNotes(report.warnings)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [url])
  if (video)
    return (
      <p>
        {video.images === 0 ? '沿用确认的首帧' : 'AI 关键帧 ' + Math.round(video.imagesMs / 1000) + ' 秒'} ·
        VGenV Fast {Math.round(video.videoMs / 1000)} 秒（含排队、下载） · 视频费 ¥{video.cny.toFixed(2)}
        ，另计生图与文本费用。
      </p>
    )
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
          className={job.engine === 'studio' ? 'st-result' : undefined}
          aria-label="成片"
          controls
          playsInline
          preload="metadata"
          src={links['film.mp4']}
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

const menu = [
  ['library', '#library', '角色库'],
  ['works', '#works', '我的作品'],
] as const

type BillingOffer = Parameters<typeof matchesPack>[0] & { available: boolean }
type PackBilling = { products: BillingOffer[]; orders: { id: string; status: string }[] }

type CreditOfferHandle = { open: (video?: string) => void; dismissUnlock: () => void }

function CreditOffer({ scope, local, credits, trigger }: { scope: Scope; local: boolean; credits?: number; trigger: React.Ref<CreditOfferHandle> }) {
  const { ui, lang } = useStudioLocale()
  const dialog = useRef<HTMLDialogElement>(null)
  const videoCount = packMinutes * 60 / defaultSeconds
  const controller = useRef<AbortController | null>(null)
  const [billing, setBilling] = useState<PackBilling>()
  const available = billing && !local && billing.products.some(p => p.available && matchesPack(p))
  const [checkout, setCheckout] = useState<'idle' | 'opening' | 'failed'>('idle')
  const openingLabel = lang === 'en' ? 'Opening Stripe…' : '正在打开 Stripe…'
  const [video, setVideo] = useState<string>()
  useEffect(() => () => controller.current?.abort(), [])
  useImperativeHandle(trigger, () => ({
    open,
    dismissUnlock() {
      if (video && dialog.current?.open) dialog.current.close()
    },
  }))
  async function open(id?: string) {
    controller.current?.abort()
    controller.current = new AbortController()
    const { signal } = controller.current
    setVideo(id)
    setCheckout('idle')
    setBilling(undefined)
    dialog.current?.showModal()
    try {
      const result = await api<PackBilling>('commerce/billing', scope, { signal })
      if (!signal.aborted) setBilling(result)
    } catch {
      if (!signal.aborted) setBilling({ products: [], orders: [] })
    }
  }
  async function unlock() {
    const signal = controller.current?.signal
    if (!signal || signal.aborted || !video || !available || checkout === 'opening') return
    setCheckout('opening')
    // Keep the film open for automatic download. Open synchronously while the click is active.
    let tab: Window | null = null
    try {
      tab = window.open('about:blank', '_blank')
      if (tab) {
        tab.opener = null
        tab.document.title = 'Stripe Checkout'
        tab.document.body.textContent = openingLabel
      }
      const result = await createCheckout(scope.accountId, pack.sku, lang, billing.orders, form =>
        api('commerce/checkout', scope, {
          method: 'POST', signal, body: JSON.stringify(form),
          headers: { 'Content-Type': 'application/json', ...(scope.session && { 'X-Account-Session': scope.session }) },
        }))
      const url = new URL(result.url)
      if (signal.aborted || tab?.closed || url.origin !== 'https://checkout.stripe.com' || url.username || url.password) {
        throw Error('checkout_unavailable')
      }
      rememberCheckout(scope, result.order, tab ?? window)
      if (tab) tab.location.replace(url.href)
      else window.location.assign(url.href)
      requestOriginal(scope.accountId + ':' + scope.scopeVersion, video)
      dialog.current?.close()
    } catch {
      tab?.close()
      if (!signal.aborted) setCheckout('failed')
    }
  }
  return <>
    <button type="button" className="sm-credits" title={ui('购买积分')} aria-haspopup="dialog"
      aria-label={ui('可用积分') + ' ' + (credits ?? ui('加载中')) + ui('，购买积分')} onClick={() => void open()}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle cx="8.5" cy="8.5" r="6.5" />
        <path d="M8 6h1v5m8.6-2A6.5 6.5 0 1 1 9 17.6m8-4-2 2 2 2" />
      </svg>
      <b>{credits?.toLocaleString(lang) ?? '…'}</b><span aria-hidden="true">＋</span>
    </button>
    <dialog className={video ? 'sm-pack sm-unlock-pack' : 'sm-pack'} ref={dialog} aria-labelledby="sm-pack-title"
      onClose={event => {
        if (!event.currentTarget.open) {
          controller.current?.abort()
          setVideo(undefined)
        }
      }}>
      <button type="button" className="sm-pack-close" aria-label={ui('关闭积分包')} onClick={() => dialog.current?.close()}>×</button>
      <h2 id="sm-pack-title">{video ? (lang === 'en' ? 'Unlock your watermark-free video' : '解锁这条视频的无水印版') : ui('购买积分')}</h2>
      <div className="sm-pack-price"><strong>{pack.units.toLocaleString(lang)} {ui('积分')}</strong><b>{packPrice}</b></div>
      {video ? <>
        <ul className="sm-unlock-benefits">
          <li><Icon name="check" /><span>{lang === 'en'
            ? <>This download uses <strong>0 credits</strong></>
            : <>直接下载原片，<strong>不扣积分</strong></>}</span></li>
          <li><Icon name="check" /><span>{lang === 'en'
            ? <>Up to <strong>{videoCount} more videos</strong> ({defaultSeconds}s each)</>
            : <>最多再做 <strong>{videoCount} 条</strong> {defaultSeconds} 秒动画</>}</span></li>
          <li><Icon name="check" /><span>{lang === 'en'
            ? 'Pay once. Credits never expire.'
            : '一次性购买，积分永久有效'}</span></li>
        </ul>
        <details>
          <summary>{lang === 'en' ? 'Refund details' : '退款说明'}</summary>
          <p>{lang === 'en'
            ? 'We log requests for the original with your order for refund reviews. If all packs are refunded, future downloads of this video will include a watermark.'
            : '原片下载请求会关联到订单，供退款审核。若所有积分包均已退款，再次下载这条视频时会带水印。'}</p>
        </details>
      </> : <>
        <p>{ui('一次性购买，永久有效，可重复购买。')}</p>
        <p>{ui('共可制作约')} {packMinutes} {ui('分钟动画，单条最长 180 秒。新剧本扣')} {newScriptPoints} {lang === 'en' ? 'credits. Animation costs 10 credits per second.' : '积分，动画每秒 10 积分。'}</p>
      </>}
      {video && checkout === 'failed' && <p role="alert">{lang === 'en'
        ? 'Couldn’t open Stripe. Please try again.' : '无法打开 Stripe 支付页面，请重试。'}</p>}
      {available
        ? video
          ? <button type="button" className="sm-unlock-checkout" disabled={checkout === 'opening'} onClick={unlock}>
            {checkout === 'opening' ? openingLabel : lang === 'en' ? 'Unlock & Download' : '解锁并下载'}
          </button>
          : <a href={packLink(lang)} target="_blank" rel="noopener" onClick={() => dialog.current?.close()}>{ui('前往结账 ·') + ' ' + packPrice}</a>
        : <button type="button" disabled>{available === undefined ? ui('正在加载…') : local ? ui('本地预览，支付未开启') : ui('暂时无法购买')}</button>}
    </dialog>
  </>
}

export function Creator() {
  const { ui, lang } = useStudioLocale()
  const [running, setRunning] = useState(0)
  const [clientId, setClientId] = useState<string>()
  // The explicit sign-in dialog already contains Google's button.
  const prompted = useRef(true)
  const signInDialog = useRef<HTMLDialogElement>(null)
  const [signingIn, setSigningIn] = useState(false)
  const signInLabel = lang === 'en' ? 'Sign in' : '登录'
  const googleLocale = lang === 'zh' ? 'zh-CN' : 'en'
  const [preparedAt, setPreparedAt] = useState(0)
  function prepareLogin() {
    // Challenges expire after ten minutes. Retain a fresh one across quick
    // reopens, but never keep renewing it for a visitor who just browses.
    if (clientId && Date.now() - preparedAt >= 8 * 60_000) setPreparedAt(Date.now())
  }
  function openLogin() {
    prepareLogin()
    setSigningIn(true)
    signInDialog.current?.showModal()
  }
  const [scope, setScope] = useState<Scope>()
  const [avatarFailed, setAvatarFailed] = useState(false)
  const profile = scope?.profile
  const accountName = profile?.name || profile?.email?.split('@')[0] || ui('我的账户')
  const accountMenu = useRef<HTMLDetailsElement>(null)
  const animation = useRef<AnimationHandle>(null)
  const creditOffer = useRef<CreditOfferHandle>(null)
  useEffect(() => {
    function dismiss(event: PointerEvent) {
      const menu = accountMenu.current
      if (menu?.open && !menu.contains(event.target as Node)) menu.open = false
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [])
  const [credits, setCredits] = useState<number>()
  useEffect(() => {
    function navigate() {
      setWorkspace(menu.find(([, href]) => href === window.location.hash)?.[0] ?? 'animation')
      setError('')
    }
    navigate()
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const [status, setStatus] = useState('loading')
  useEffect(() => {
    if (clientId && !scope) preloadGoogleIdentity(googleLocale)
  }, [clientId, scope, googleLocale])
  const [animationReady, setAnimationReady] = useState(true)
  const [balance, setBalance] = useState<Balance>()
  const [requestedWorkspace, setWorkspace] = useState<'studio' | 'auto' | 'library' | 'works' | 'animation'>('animation')
  const workspace = scope ? requestedWorkspace : 'animation'
  const [useFast, setFast] = useState(true)
  const [items, setItems] = useState<Item[]>([])
  const [selected, select] = useState('')
  const [job, setJob] = useState<Job>()
  const [seed, setSeed] = useState<StoryInput & { key: string }>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [rev, tick] = useState(0)
  const [saved, setSaved] = useState<CastVersion>()
  const submission = useRef('')
  const adopt = useCallback((version: CastVersion) => {
    setSaved(version)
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
    api<{ status: string; googleOneTapClientId?: string; animationReady?: boolean }>('commerce/status')
      .then(async (service) => {
        if (!active) return
        const account = await api<Scope>('commerce/account').catch(() => undefined)
        if (!active) return
        setClientId(service.googleOneTapClientId)
        setAnimationReady(service.animationReady !== false)
        setScope(account)
        setStatus(service.status)
      })
      .catch(() => setStatus('setup'))
    return () => {
      active = false
    }
  }, [])
  // Checkout can return in another tab. The account balance also works when
  // the local animation companion is not part of this deployment.
  useEffect(() => {
    if (!scope || status !== 'ready') return
    const abort = new AbortController()
    const sync = () => {
      void api<{units:number}>('commerce/entitlements', scope, {signal:abort.signal})
        .then(data => { if (!abort.signal.aborted) setCredits(data.units) })
        .catch(() => { /* Retry next time this window gains focus. */ })
    }
    sync()
    window.addEventListener('focus', sync)
    return () => { abort.abort(); window.removeEventListener('focus', sync) }
  }, [scope, status])
  // biome-ignore lint/correctness/useExhaustiveDependencies: rev refreshes the wallet and current project after a mutation.
  useEffect(() => {
    if (!scope || status !== 'local') return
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
  }, [scope, selected, rev, status])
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
  const submit = async ({
    characterVersion = saved?.version,
    engine = balance?.fast && useFast ? 'fast' : 'canvas',
    duration = 30,
    background,
    ...film
  }: FilmInput & { reuseCast?: string; engine?: 'fast' | 'canvas' }) => {
    if (!ready || busy || !characterVersion || balance.seconds < (film.autoDuration ? 10 : duration)) return
    submission.current ||= crypto.randomUUID()
    const task = await api<{ id: string }>('stickman/create', scope, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': submission.current },
      body: JSON.stringify({
        ...film,
        characterVersion,
        ...(engine === 'fast' ? { engine, duration, background: background || undefined } : {}),
      }),
    })
    select(task.id)
    setJob(undefined)
    submission.current = ''
  }
  const accountScope = scope ? scope.accountId + ':' + scope.scopeVersion : ''
  const login = !scope && status !== 'loading' ? (
    <div className="sm-inline-login">
      {clientId && <div className="sm-google">
        <GoogleOneTap key={googleLocale + preparedAt} clientId={clientId} locale={googleLocale} dialog={signInDialog} prompted={prompted} showButton busy={busy} retry={ui('重新加载 Google 登录')}
          start={signal => api('commerce/google/one-tap/start', undefined, {
            signal, method:'POST', headers:{'Content-Type':'application/json'}, body:'{}',
          })}
          signIn={async form => {
            setBusy(true)
            setError('')
            try {
              await api('commerce/google/one-tap', undefined, {
                method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(form),
              })
              setScope(await api<Scope>('commerce/account'))
              setSigningIn(false)
              return true
            } catch {
              setError('Google 登录未完成，请重试。')
              return false
            } finally {
              setBusy(false)
            }
          }}
        />
      </div>}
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
              setSigningIn(false)
            })
          }
        >
          {ui('使用本地测试账户')}
        </button>
      ) : clientId ? null : status === 'ready' ? (
        <a href={'/account?lang=' + lang}>{ui('使用 Google 登录')}</a>
      ) : (
        <p>{ui('登录暂不可用，请稍后重试。')}</p>
      )}
    </div>
  ) : null
  const pricingLink = <a className="sm-price-link" href={publicHref('/pricing',lang)}
    target="_blank" rel="noopener">{scope && <Icon name="coin" />}{lang === 'zh' ? '定价' : 'Pricing'}</a>
  return (
    <main id="home" lang={lang} className="sm">
      <header className="sm-top">
        <a className="sm-home-link" href="#home" aria-label={ui('首页')}
          aria-current={workspace === 'animation' ? 'page' : undefined}
          onClick={event => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
            animation.current?.goHome()
            setWorkspace('animation')
            setError('')
          }}>
          <Wordmark />
        </a>
        {!scope && <div className="sm-account sm-guest">
          {pricingLink}
          <LanguageSwitch />
          <ThemeToggle lang={lang} />
          <button type="button" className="sm-sign-in" onPointerEnter={prepareLogin} onFocus={prepareLogin} onClick={openLogin} disabled={status === 'loading'}>{signInLabel}</button>
        </div>}
        {scope && <>
          <nav aria-label={ui('主菜单')}>
            {menu.map(([key, href, title]) => (
              <a key={key} href={href} aria-current={workspace === key ? 'page' : undefined}
                onClick={() => { setWorkspace(key); setError('') }}>
                <Icon name={key === 'library' ? 'user' : 'film'} />{ui(title)}
                {key === 'works' && running > 0 && <small className="an-count" aria-hidden="true">{running}</small>}</a>
            ))}
            {pricingLink}
          </nav>
          <div className="sm-account">
            <ThemeToggle lang={lang} />
            <CreditOffer key={scope.accountId} trigger={creditOffer} scope={scope} local={status === 'local'} credits={credits} />
            <details className="sm-profile" ref={accountMenu}
              onKeyDown={event => {
                if (event.key === 'Escape') {
                  event.currentTarget.open = false
                  event.currentTarget.querySelector('summary')?.focus()
                }
              }}>
              <summary aria-label={ui('账户菜单')} title={ui('账户菜单')}>
                {profile?.picture && !avatarFailed
                  ? <img src={profile.picture} referrerPolicy="no-referrer" alt="" onError={() => setAvatarFailed(true)} />
                  : profile?.name || profile?.email ? Array.from(accountName)[0]?.toUpperCase() :
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                      <circle cx="12" cy="8" r="4" /><path d="M4 21a8 7 0 0 1 16 0" strokeLinecap="round" />
                    </svg>}
              </summary>
              <div>
                <div className="sm-profile-info">
                  <b>{accountName}</b>
                  {profile?.email && <span>{profile.email}</span>}
                </div>
                <a href={'/account?lang=' + lang + '#orders'}>
                  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <rect x="2" y="5" width="20" height="14" rx="3" /><path d="M2 10h20" />
                  </svg>
                  {ui('账单')}
                </a>
                <button type="button" disabled={busy} onClick={() => void run(async () => {
                  await api('commerce/logout', scope, {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}'})
                  disableGoogleAutoSelect()
                  location.replace(location.pathname + '?lang=' + lang)
                })}>
                  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M11 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h6M10 12h11m-4-4 4 4-4 4" />
                  </svg>
                  {ui('退出登录')}
                </button>
              </div>
            </details>
            <LanguageSwitch />
          </div>
        </>}
      </header>
      {!scope && <dialog className="sm-pack sm-auth" ref={signInDialog} onClose={() => setSigningIn(false)} aria-labelledby="sm-auth-title">
        <button className="sm-pack-close" type="button" aria-label={lang === 'en' ? 'Close' : '关闭'} onClick={() => signInDialog.current?.close()}>×</button>
        <h2 id="sm-auth-title">{signInLabel}</h2>
        {(signingIn || !!preparedAt) && login}
        {error && <p role="alert">{ui(error)}</p>}
      </dialog>}
      {error && !signingIn && <p role="alert">{ui(error)}</p>}
      {!animationReady ? (
        <section className="sm-login">
          <h1>{ui('已登录 Stickman Animation Maker')}</h1>
          <p role="status">{ui('动画服务连接失败，请稍后重试。')}</p>
          <a href={publicHref('/pricing',lang)}>{ui('查看积分包')}</a>
        </section>
      ) : (
        <LibraryProvider scope={accountScope}>
          <div className={'sm-grid' + (workspace === 'animation' ? ' sm-create' : '') + (['library','animation','works'].includes(workspace) ? ' rl-wide' : '')}>
            <section>
              {workspace === 'library' && <LibraryPage />}
              <div hidden={workspace !== 'animation' && workspace !== 'works'}>
                <Animation ref={animation} prepareLogin={!scope ? prepareLogin : undefined} login={!scope && status !== 'loading' ? openLogin : undefined}
                  buy={() => creditOffer.current?.open()} unlock={id => creditOffer.current?.open(id)}
                  dismissUnlock={() => creditOffer.current?.dismissUnlock()}
                  works={workspace === 'works'} setRunning={setRunning} balance={credits} setBalance={setCredits} active={workspace === 'animation'} scope={accountScope} />
              </div>
              {scope && <>
              <div hidden={workspace !== 'studio'}>
                <Studio
                  enabled={!!balance?.studio}
                  seconds={balance?.seconds ?? 0}
                  busy={busy}
                  key={scope.accountId}
                  clear={() => setError('')}
                  submit={async (body, key) => {
                    let accepted = false
                    await run(async () => {
                      const task = await api<{ id: string }>('stickman/studio', scope, {
                        method: 'POST',
                        body,
                        headers: { 'Idempotency-Key': key },
                      })
                      select(task.id)
                      setJob(undefined)
                      accepted = true
                    })
                    return accepted
                  }}
                />
              </div>
              <div hidden={workspace !== 'auto'}>
                <h1>创作火柴人短片</h1>
                {balance && !ready && <p role="status">配音未就绪</p>}
                <Composer
                  saved={saved}
                  key={seed?.key ?? scope.accountId}
                  initial={seed}
                  available={!!ready && !!saved}
                  busy={busy}
                  writer={balance?.localPlanner === false}
                  images={!!balance?.images}
                  fast={balance?.fast ? useFast : undefined}
                  toggleFast={setFast}
                  seconds={balance?.seconds ?? 0}
                  messages={messages}
                  clear={() => {
                    submission.current = ''
                    setError('')
                  }}
                  run={run}
                  guideScope={scope.accountId + ':' + scope.scopeVersion}
                  active={workspace === 'auto'}
                  accepted={(id) => {
                    select(id)
                    setJob(undefined)
                    submission.current = ''
                  }}
                  renderVideo={submit}
                  write={(key, body) =>
                    api<Writing>('stickman/write', scope, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
                      body,
                    })
                  }
                />
              </div>
              <div hidden={workspace !== 'works' || !items.length}>
                <h2>其他创作项目</h2>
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
              </div>
              </>}
            </section>
            {scope && <section hidden={workspace === 'library' || workspace === 'animation' || (workspace === 'works' && !items.length)} aria-label="成片预览">
              <h2>{job ? '项目详情' : '成片预览'}</h2>
              {job && job.id === selected ? (
                <>
                  <p role="status">
                    {progress(job)} ·{' '}
                    {job.engine === 'studio'
                      ? 'VGenV Fast · ' +
                        modes[job.studioMode!] +
                        ' · ' +
                        job.ratio +
                        ' · ' +
                        job.duration +
                        ' 秒'
                      : (job.engine === 'fast'
                          ? 'VGenV Fast · ' +
                            (job.duration ?? 30) +
                            ' 秒 · ' +
                            (job.reviewed ? '已审分镜 · ' : '')
                          : '') + (job.engine === 'fast' ? '自动配音' : '角色 v' + job.characterVersion)}{' '}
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
                  {job.background && (
                    <details className="sm-source">
                      <summary>故事背景</summary>
                      <p>{job.background}</p>
                    </details>
                  )}
                  {job.initialDraft && job.initialDraft !== job.original && (
                    <details className="sm-source">
                      <summary>AI 初稿</summary>
                      <p>{job.initialDraft}</p>
                    </details>
                  )}
                  <h2>
                    {job.engine === 'studio' ? '镜头描述' : '实际剧本 · ' + deliveryLabel[job.delivery]}
                  </h2>
                  <p className="sm-script">{job.original ?? job.script}</p>
                  {job.engine !== 'studio' && (
                    <>
                      {job.state === 'failed' && !job.reviewed && (
                        <button
                          type="button"
                          disabled={busy || !ready || balance.seconds < (job.duration ?? 30)}
                          onClick={() => {
                            submission.current = ''
                            void run(() =>
                              submit({
                                text: job.original ?? job.script,
                                roleLinks: job.roleLinks ? JSON.parse(job.roleLinks) : undefined,
                                background: job.background,
                                delivery: job.preference ?? job.delivery,
                                writingId: job.writingId,
                                narratorVoice: job.narratorVoice,
                                characterVersion: job.characterVersion,
                                reuseCast: job.automaticCast ? job.id : undefined,
                                engine: job.engine === 'fast' ? 'fast' : 'canvas',
                                duration: job.duration,
                              }),
                            )
                          }}
                        >
                          {job.engine === 'fast'
                            ? '重新生成全片（重新计费并预留 ' + (job.duration ?? 30) + ' 秒）'
                            : '重试并预留 ' + (job.duration ?? 30) + ' 秒'}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setWorkspace('auto')
                          setSeed({
                            key: crypto.randomUUID(),
                            duration: job.duration,
                            text: job.original ?? job.script,
                            roleLinks: job.roleLinks ? JSON.parse(job.roleLinks) : undefined,
                            background: job.background,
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
                    </>
                  )}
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
            </section>}
          </div>
        </LibraryProvider>
      )}
    </main>
  )
}
