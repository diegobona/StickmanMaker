import { characterCount, withinLimit } from './draftLimits.ts'
import {
  estimateDuration,
  frameBudget,
  minSeconds,
  maxSeconds,
  requestedSeconds,
  validDuration,
} from './duration.ts'
import { useRef, useState } from 'react'
import { validateText } from './create.ts'
import { deliveryFor, estimateSpeech, hanCount, type Preference, deliveryLabel } from './delivery.ts'
import {
  backgroundLimit,
  fastScriptLimit,
  parseScript,
  readLabel,
  outputLanguage,
  type Start,
  type Language,
  type Writing,
} from './script.ts'

import type { CastVersion } from './cast.ts'
import { castScript, type Edits, type Locks } from './casting.ts'
import { useLibrary } from './RoleLibrary.tsx'
import { compileRoles } from './roleBindings.ts'
import { RoleScript } from './RoleScript.tsx'
import {
  editRoles,
  readStoryRoles,
  retainPicks,
  rolesFromLinks,
  roleLinks,
  type RoleLink,
  type StoryRoles,
} from './storyRoles.ts'
import { profileFor, registry, unknownMention, references, type Catalog } from './identities.ts'
import { ReviewBoard, postGuide, type Draft, type Attempt, recover, remember, steps } from './ReviewBoard.tsx'
import type { GuideBoard } from './guided.ts'
import { CharacterInput } from './CharacterInput.tsx'

type Editor = {
  timing?: string
  source: string
  background?: string
  revisedBackground?: string
  narratorVoice?: string
  preference: Preference
  writing?: Writing
  revised?: string
  roles?: StoryRoles
  ignored?: StoryRoles
}
export type StoryInput = {
  roleLinks?: RoleLink[]
  text: string
  background?: string
  duration?: number
  delivery: Preference
  narratorVoice?: string
}
export type FilmInput = StoryInput & {
  autoDuration?: boolean
  characterVersion?: number
  writingId?: string
  casting?: Locks
  edits?: Edits
}
type Props = {
  saved?: CastVersion
  guideScope: string
  active: boolean
  accepted: (id: string) => void
  initial?: StoryInput
  available: boolean
  busy: boolean
  writer: boolean
  seconds: number
  images: boolean
  fast?: boolean
  toggleFast?: (enabled: boolean) => void
  messages: Record<string, string>
  clear: () => void
  run: (work: () => Promise<void>) => Promise<void>
  write: (key: string, body: string) => Promise<Writing>
  renderVideo: (input: FilmInput) => Promise<void>
}

function inspect(
  source: string,
  preference: Preference,
  writer: boolean,
  writing?: Writing,
  duration = 30,
  custom: Catalog = [],
  fast = false,
  automatic = false,
) {
  try {
    const { speechText, zh, units, breaks, actionUnits, cues } = parseScript(
      source,
      true,
      undefined,
      custom,
      fast,
    )
    const mode = deliveryFor(source, preference, custom, fast)
    const result = {
      mode,
      zh,
      units,
      breaks,
      beats: cues.filter((c) => c.role === 'silent').length,
      actions: mode === 'action' ? units : actionUnits,
      estimate: mode === 'action' ? 0 : estimateSpeech(speechText),
    }
    try {
      validateText(source, preference, duration, custom, fast, automatic)
      if (zh && !writer) return { ...result, issue: 'zh_planner' }
      if (writing && writing.language !== (zh ? 'zh' : 'en')) return { ...result, issue: 'invalid_draft' }
      return { ...result, issue: '' }
    } catch (e) {
      return { ...result, issue: (e as Error).message }
    }
  } catch (e) {
    return {
      mode: 'narration' as const,
      zh: false,
      units: 0,
      actions: 0,
      beats: 0,
      breaks: [],
      estimate: 0,
      issue: (e as Error).message,
    }
  }
}

export function Composer({
  saved,
  guideScope,
  accepted,
  active,
  initial,
  available,
  busy,
  writer,
  seconds,
  images,
  fast,
  toggleFast,
  messages,
  clear,
  run,
  write,
  renderVideo,
}: Props) {
  const library = useLibrary()
  const custom = library.active
  const [start, choose] = useState<Start>(initial ? 'script' : 'topic')
  const [inputs, setInputs] = useState<Record<Start, Editor>>({
    topic: { source: '', preference: 'auto' },
    script: {
      timing: initial?.duration ? String(initial.duration) : undefined,
      source: initial?.text ?? '',
      roles: rolesFromLinks(initial?.text ?? '', initial?.roleLinks),
      background: initial?.background ?? undefined,
      preference: initial?.delivery === 'spoken' ? 'auto' : (initial?.delivery ?? 'auto'),
      narratorVoice: initial?.narratorVoice,
    },
  })
  const [language, setLanguage] = useState<Language>('auto')
  const [writingNow, setWritingNow] = useState(false)
  const preview = useRef<{ body: string; editor: Editor } | undefined>(undefined)
  const last = useRef<{ key: string; body: string } | undefined>(undefined)
  const editor = inputs[start]
  const { writing, source, preference, narratorVoice = 'auto' } = editor
  const topic = start === 'topic'
  const needsDraft = topic && !writing
  const script = editor.revised ?? writing?.draft ?? source
  const requested = topic && editor.timing === undefined ? requestedSeconds(source) : undefined
  const manual = editor.timing !== undefined && editor.timing !== 'auto'
  const fixed = manual ? Number(editor.timing) : requested
  const automatic = !!fast && fixed === undefined
  const invalidTime = fast && fixed !== undefined && !validDuration(fixed)
  const [review, check] = useState(!!initial?.roleLinks?.length)
  const [analyzing, analyzeNow] = useState(false)
  const checking = !!writing || (!topic && review)
  const showBackground = fast && (checking || (!topic && editor.background !== undefined))
  const background = writing
    ? (editor.revisedBackground ?? writing.background ?? '')
    : (editor.background ?? '')
  const visualContext = showBackground ? background.trim() || undefined : undefined
  const [draft, open] = useState<Draft>()
  const [resume, setResume] = useState(() => recover(guideScope))
  const [sent, finish] = useState(false)
  const [issue, warn] = useState('')
  const attempt = useRef<Attempt>({})
  const draftRoles = fast && checking ? (editor.roles ?? readStoryRoles(script, [], [], custom)) : undefined
  const roles = draftRoles
    ? {
        ...draftRoles,
        hits: draftRoles.hits.map((h) =>
          h.look && !profileFor(h.look, custom) ? { ...h, look: undefined } : h,
        ),
        groups: draftRoles.groups.map((g) => (g.pick && !profileFor(g.pick, custom) ? { name: g.name } : g)),
      }
    : undefined
  const marked = !!roles?.hits.length
  const activeGroups = new Set(roles?.hits.filter((h) => h.group >= 0).map((h) => h.group))
  const missing = [...activeGroups].filter((i) => !roles?.groups[i]?.pick).length
  const uncertain = roles?.hits.filter((h) => h.group < 0).length ?? 0
  const pending = !!(missing || uncertain)
  const links = roles ? roleLinks(roles, true) : []
  const { bound, catalog: actors, links: compiled } = compileRoles(script, links, custom)
  const fixedTarget = fast && validDuration(fixed) ? fixed : 30
  const summary = inspect(bound, preference, writer, writing, fixedTarget, actors, fast, automatic)
  const estimating = automatic && !needsDraft && !!summary.units
  const target = estimating
    ? estimateDuration(summary.estimate, summary.actions, summary.beats, summary.zh)
    : fixedTarget
  const minimum = automatic ? minSeconds : target
  const timing = { duration: target, ...(automatic ? { autoDuration: true } : {}) }
  const locks = {}
  const suggested =
    saved && !needsDraft && !pending && bound.trim() && summary.units > 0
      ? castScript(
          bound,
          saved.spec,
          locks,
          writing?.draft === script ? writing.hints : undefined,
          narratorVoice,
          {},
          actors,
          fast,
        )
      : undefined
  const people: Record<string, string> = {}
  if (fast && suggested) {
    const roster = suggested.identities?.roster ?? []
    for (const p of roster) people[p.id] = p.portraitId ?? p.id
    for (const link of compiled ?? [])
      if (link[3]) people[link[3]] = profileFor(link[3], actors)?.portraitId ?? link[3]
    for (const slot of ['lead', 'guest'] as const) {
      if (roster.some((p) => p.slot === slot) || (slot === 'guest' && !suggested.spec.dialogue)) continue
      const voice = slot === 'lead' ? suggested.spec.voice : suggested.spec.guestVoice
      const free = [...registry.values()].filter((p) => !Object.values(people).includes(p.id))
      const pick = free.find((p) => p.voice === voice) ?? free[0]
      if (pick) people[slot] = pick.id
    }
  }
  const editable = library.ready && !busy && available && !invalidTime && seconds >= minimum
  const update = (patch: Partial<Editor>) => {
    clear()
    warn('')
    setInputs((old) => ({
      ...old,
      [start]: { ...old[start], ...(Object.hasOwn(patch, 'roles') ? { ignored: undefined } : {}), ...patch },
    }))
  }
  function generateDraft(confirm: boolean, analyze = false) {
    if (!editable || !writer || !(analyze ? script : source).trim()) return
    void run(async () => {
      const body = JSON.stringify({
        mode: analyze ? 'analyze' : topic ? 'topic' : 'adjust',
        identify: !!fast && confirm,
        recommend: !!fast && topic && !confirm,
        engine: fast ? 'fast' : 'canvas',
        source: analyze ? script : source,
        language: topic && !analyze ? language : 'auto',
        ...timing,
        delivery: preference,
      })
      // Keep edits and confirmed cast when reopening the same topic.
      if (fast && topic && confirm && !analyze && !writing && preview.current?.body === body) {
        update(preview.current.editor)
        scroll()
        return
      }
      if (last.current?.body !== body) last.current = { body, key: crypto.randomUUID() }
      let result: Writing
      analyzeNow(analyze)
      setWritingNow(true)
      try {
        result = await write(last.current.key, body)
        if (fast && topic && confirm && !analyze)
          preview.current = {
            body,
            editor: {
              ...editor,
              writing: result,
              roles: result.roles,
              revised: undefined,
              revisedBackground: editor.background,
            },
          }
        last.current = undefined
      } catch (error) {
        // A network interruption may follow a completed write. Keep its retry key.
        const code = (error as Error).message
        if (code.startsWith('writing_') && code !== 'writing_pending') last.current = undefined
        if (analyze) {
          update({ roles: { ...(editor.roles ?? readStoryRoles(script, [], [], custom)), incomplete: true } })
          check(true)
          scroll()
        }
        throw error
      } finally {
        analyzeNow(false)
        setWritingNow(false)
      }
      if (analyze) {
        update({
          roles: retainPicks(result.roles ?? readStoryRoles(script, undefined, [], custom), editor.roles),
        })
        check(true)
        scroll()
        return
      }
      update({
        writing: result,
        roles: result.roles,
        revised: undefined,
        revisedBackground: editor.background,
      })
      const fit = inspect(result.draft, preference, writer, result, target, custom, fast, automatic)
      if (confirm || fit.issue || result.warning) scroll()
      if (!confirm && !fit.issue && !result.warning)
        await renderVideo({
          ...film,
          text: result.draft,
          writingId: result.id,
          background: result.background,
        })
    })
  }
  const title = fast && checking ? '剧本正文' : writing ? '确认剧本' : topic ? '想拍什么？' : '粘贴你的文案'
  const body = writing ? script : source
  const film: FilmInput = {
    text: script,
    ...(links.length ? { roleLinks: links } : {}),
    background: visualContext,
    delivery: preference,
    characterVersion: saved?.version,
    ...timing,
    narratorVoice,
    casting: locks,
    edits: undefined,
    writingId: writing?.id,
  }
  const payload = { ...film, people }
  const unchanged = fast && checking && resume?.input === JSON.stringify(payload)
  const label = unchanged
    ? '回到已生成的分镜'
    : needsDraft || (fast && !checking)
      ? '先看剧本'
      : fast
        ? '确认剧本，生成分镜'
        : writing
          ? '确认并生成 30 秒视频'
          : '生成 30 秒视频'
  const costs = frameBudget(target)
  const instant = () => (needsDraft ? generateDraft(false) : void run(() => renderVideo(film)))
  const scroll = () =>
    requestAnimationFrame(() => document.querySelector('.sm-compose')?.scrollIntoView({ block: 'start' }))
  function prepare() {
    if (needsDraft) return generateDraft(true)
    if (!fast) return instant()
    if (!checking) {
      if (writer && !editor.roles) return generateDraft(true, true)
      check(true)
      scroll()
      return
    }
    if (unchanged && resume) {
      open({ ...resume, restored: true })
      scroll()
      return
    }
    warn('')
    void run(async () => {
      try {
        const board = await postGuide<GuideBoard>(guideScope, 'plan', payload, attempt.current)
        const value: Draft = {
          board,
          input: JSON.stringify(payload),
          editor: JSON.stringify({ start, editor, language }),
          items: board.shots.map((s) => ({ frame: s.frame, cast: s.cast, motion: s.motion, attempt: {} })),
          confirm: {},
        }
        remember(guideScope, value)
        setResume(undefined)
        open(value)
        scroll()
      } catch (e) {
        warn(messages[(e as Error).message] ?? '暂时无法获取分镜，请重试。')
      }
    })
  }
  if (draft)
    return (
      <ReviewBoard
        key={draft.board.id}
        initial={draft}
        scope={guideScope}
        active={active}
        busy={busy}
        messages={messages}
        run={run}
        back={(latest) => {
          if (latest.editor) {
            const view = JSON.parse(latest.editor)
            choose(view.start)
            check(true)
            setInputs((old) => ({
              ...old,
              [view.start]: {
                ...view.editor,
                timing:
                  view.editor.timing ??
                  (JSON.parse(latest.input).autoDuration ? undefined : String(latest.board.duration)),
              },
            }))

            setLanguage(view.language)
          }
          open(undefined)
          setResume(latest)
          warn('')
          scroll()
        }}
        accepted={(id) => {
          accepted(id)
          open(undefined)
          setResume(undefined)
          finish(true)
          scroll()
        }}
      />
    )
  if (sent)
    return (
      <div className="sm-compose">
        {steps(3)}
        <h2>已提交视频生成</h2>
        <p>在作品列表中查看进度。可以离开本页，生成会继续。</p>
        <button
          type="button"
          onClick={() => {
            finish(false)
            preview.current = undefined
            setInputs({
              topic: { source: '', preference: 'auto' },
              script: { source: '', preference: 'auto' },
            })
            choose('topic')
            check(false)
          }}
        >
          开始新创作
        </button>
      </div>
    )
  const errorLine =
    summary.issue === 'empty_turn'
      ? script.split(/\r?\n/).findIndex((line) => readLabel(line.trim())?.value === '')
      : -1
  const issueText =
    (errorLine >= 0 ? '第 ' + (errorLine + 1) + ' 行为空。' : '') +
    (fast &&
    [
      'script_length',
      'script_zh_length',
      'action_length',
      'action_long',
      'turn_length',
      'script_sparse',
      'speech_long',
    ].includes(summary.issue)
      ? automatic
        ? '内容过长，请精简或拆成多条，单条最长 180 秒。'
        : '内容与指定的时长不匹配，建议改用自动时长或调整文案。'
      : (messages[summary.issue] ?? '请检查文案。'))
  const mentionIssue = unknownMention(needsDraft ? body : bound, needsDraft ? custom : actors)
    ? messages.unknown_speaker
    : !fast && references(body, custom).some((p) => !registry.has(p.id))
      ? messages.role_engine
      : ''
  const baseBlocked = !!mentionIssue || !editable || !body.trim()
  const instantBlocked = baseBlocked || (needsDraft ? !writer : !!summary.issue)
  const beforeAnalysis = fast && !topic && !checking && writer
  const canAdjust = !topic && !writing && !!source.trim() && (!checking || (!!summary.issue && !pending))
  const blocked = beforeAnalysis ? baseBlocked : instantBlocked || pending
  return (
    <div className="sm-compose">
      {fast && steps(checking ? 1 : 0)}
      {fast && resume && !unchanged && (
        <button
          type="button"
          className="sm-fit"
          disabled={busy}
          onClick={() => {
            open({ ...resume, restored: true })
            scroll()
          }}
        >
          继续上次分镜 · {resume.board.duration} 秒（不重新生图）
        </button>
      )}
      <fieldset aria-label="创作方式" className="sm-modes">
        {(['topic', 'script'] as const).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={start === key}
            disabled={busy}
            onClick={() => {
              if (start === key) return
              clear()
              choose(key)
              check(key === 'script' && !!inputs.script.roles)
              warn('')
            }}
          >
            <strong>{key === 'topic' ? '主题生成' : '文案生成'}</strong>
            <span>{key === 'topic' ? '给一个想法，AI 帮你写剧本' : '用自己的原稿，保留原话'}</span>
          </button>
        ))}
      </fieldset>
      {writing && (
        <details className="sm-source">
          <summary>{topic ? '查看原主题' : '对照原稿'}</summary>
          <p>{source}</p>
        </details>
      )}
      {writing?.warning &&
        editor.revised === undefined &&
        editor.revisedBackground === undefined &&
        (summary.issue !== writing.warning || pending) && (
          <p role="status" className="sr-tip">
            {summary.issue === writing.warning
              ? issueText
              : (messages[writing.warning] ?? '初稿已保留，请核对正文和角色。')}
          </p>
        )}
      {showBackground && (
        <div className="sm-background">
          <label htmlFor="story-background">故事背景</label>
          <textarea
            id="story-background"
            rows={3}
            aria-describedby="sm-background-hint"
            placeholder="可选。用一两句话交代时间、地点、氛围或主要物件。"
            value={background}
            disabled={busy}
            onChange={(e) =>
              withinLimit(e.target.value,backgroundLimit) && update(writing ? { revisedBackground: e.target.value } : { background: e.target.value })
            }
          />
          <p id="sm-background-hint">
            {writing && !writing.background && !background && 'AI 未提供背景，可自行填写。'}
            只给 AI 分镜参考，不配音、不出字幕，不计入正文。{characterCount(background)} / {backgroundLimit}
          </p>
        </div>
      )}
      {roles && (
        <div className="sr-bar">
          <h2>{title}</h2>
          {editor.ignored && (
            <button type="button" disabled={busy} onClick={() => update({ roles: editor.ignored })}>
              撤销忽略
            </button>
          )}
        </div>
      )}
      {roles && activeGroups.size > 4 && (
        <p className="sr-tip">形象按角色独立绑定。当前有 4 种音色，多人对白可能共用音色。</p>
      )}
      {roles && marked && (
        <p className="sr-tip" role="status">
          {activeGroups.size > 0 && (
            <>
              已选 {activeGroups.size - missing}/{activeGroups.size} 个角色。
              {missing
                ? '首次选角会关联同一角色，之后点绿色标记只改一处。'
                : '点绿色标记只换这处的参考图，声音不变。'}
            </>
          )}
          {uncertain > 0 && <>请确认 {uncertain} 处紫色标记指的是谁。</>}
        </p>
      )}
      {roles ? (
        <RoleScript
          key={start + '-' + (writing?.id ?? '')}
          onEdit={(text, next) =>
            update({ ...(writing ? { revised: text } : { source: text }), roles: next })
          }
          text={script}
          map={roles}
          disabled={busy}
          onChange={(next) =>
            update({ roles: next, ignored: next.hits.length < roles.hits.length ? roles : undefined })
          }
        />
      ) : (
        <>
          {!roles && <label htmlFor="story">{title}</label>}
          <CharacterInput
            key={'characters-' + start + '-' + (writing?.id ?? '')}
            id="story"
            lang={hanCount(body) ? 'zh-CN' : 'en'}
            className={needsDraft ? 'sm-topic' : ''}
            value={body}
            disabled={busy}
            maxLength={needsDraft ? 500 : fast ? undefined : 1200}
            characterLimit={!needsDraft && fast ? fastScriptLimit : undefined}
            aria-label={title}
            aria-describedby="sm-guide"
            placeholder={
              needsDraft
                ? '例如，一个总替别人排队的人，第一次为自己插了一次队。想要一个温暖的反转。'
                : '粘贴中文或英文正文。也可以分行写「旁白：」「主角：」「配角：」。'
            }
            onValue={(value) =>
              update({
                ...(writing ? { revised: value } : { source: value }),
                ...(needsDraft &&
                editor.timing === 'auto' &&
                requestedSeconds(value) !== requestedSeconds(source)
                  ? { timing: undefined }
                  : {}),
                roles: editor.roles ? editRoles(editor.roles, body, value, custom) : undefined,
              })
            }
          />
        </>
      )}
      {roles && (roles.changed || roles.incomplete || !marked) && (
        <div className="sr-bar">
          <span>
            {roles.changed
              ? '改稿后保留了未改动的标记。'
              : roles.incomplete
                ? '部分角色未能识别，可手动 @ 或重试。'
                : '没有待选标记，可用 @ 加角色。'}
          </span>
          <button type="button" onClick={() => generateDraft(true, true)} disabled={baseBlocked || !writer}>
            重新识别角色（1 次 DeepSeek）
          </button>
        </div>
      )}
      <div id="sm-guide" aria-live="polite">
        {needsDraft ? (
          <p>一句话就能开始。也可以写下主角、情节或语气。{source.length} / 500</p>
        ) : (
          <>
            {(!checking || !fast) && (
              <p>空行或单独一行的「Scene 1」「场景二」可指定分场。编号不会读出，场内自动分镜。</p>
            )}
            {!pending && (
              <p>
                {fast && summary.actions > 0
                  ? `配音 ${summary.units - summary.actions} ${summary.zh ? '字' : '词'} · 动作 ${summary.actions} ${summary.zh ? '字' : '词'}`
                  : `${summary.units} ${summary.zh ? '字' : '词'}`}{' '}
                · {summary.breaks.length ? '指定 ' + (summary.breaks.length + 1) + ' 场' : '自动分场'} ·{' '}
                {deliveryLabel[summary.mode]}
                {!fast && summary.mode === 'narration' && !summary.actions && summary.estimate > 0
                  ? '，预计 ' + summary.estimate + ' 秒'
                  : ''}
                {summary.mode === 'action' ? '，保留音乐和音效' : ''}
              </p>
            )}
            {(!checking || !fast) && (
              <p>可分行标注旁白、主角、配角、心声、画外音或动作。标签不朗读，动作不配音、不出字幕。</p>
            )}
            {body.trim() && summary.issue && !pending && !beforeAnalysis && <p role="alert">{issueText}</p>}
          </>
        )}
      </div>
      {writing && (
        <div className="sm-tools">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (topic && preview.current?.editor.writing?.id === writing.id) preview.current.editor = editor
              check(false)
              update({
                writing: undefined,
                roles: undefined,
                revised: undefined,
                revisedBackground: undefined,
              })
            }}
          >
            {topic ? '返回修改主题' : '返回原稿'}
          </button>
          {(editor.revised !== undefined ||
            (showBackground && background !== (writing.background ?? ''))) && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                update({
                  revised: undefined,
                  roles: writing.roles
                    ? retainPicks(writing.roles, editor.roles, script === writing.draft)
                    : undefined,
                  revisedBackground: undefined,
                })
              }}
            >
              恢复 AI 初稿
            </button>
          )}
          <button type="button" disabled={!editable || !writer} onClick={() => generateDraft(true)}>
            用原输入重写
          </button>
        </div>
      )}
      {canAdjust && (
        <button
          className="sm-fit"
          type="button"
          disabled={!editable || !writer}
          onClick={() => generateDraft(true)}
        >
          {automatic ? 'AI 润色原稿，先预览' : `AI 调整到 ${target} 秒，先预览`}
        </button>
      )}
      {fast && (
        <>
          <div className="sm-row">
            {manual ? (
              <label>
                视频时长{' '}
                <input
                  type="number"
                  aria-label="视频时长"
                  style={{ width: '5.5em' }}
                  min={minSeconds}
                  max={maxSeconds}
                  step={1}
                  disabled={busy}
                  value={editor.timing}
                  onChange={(e) => update({ timing: e.target.value })}
                />{' '}
                秒
              </label>
            ) : (
              <span>
                {automatic
                  ? estimating
                    ? `自动时长 · 预计 ${target} 秒`
                    : '自动时长 · 根据剧本安排'
                  : `按主题要求 · ${requested} 秒`}
              </span>
            )}
            {!manual && (
              <button
                type="button"
                disabled={busy}
                onClick={() => update({ timing: String(requested ?? target) })}
              >
                自定义时长
              </button>
            )}
            {!automatic && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  update({ timing: requestedSeconds(source) === undefined ? undefined : 'auto' })
                }
              >
                改为自动
              </button>
            )}
          </div>
          {invalidTime && <p role="alert">请设置 10～180 秒的整数，或改为自动时长。</p>}
        </>
      )}
      {needsDraft && (
        <label className="sm-row">
          视频语言
          <select
            value={language}
            disabled={busy}
            onChange={(e) => {
              clear()
              setLanguage(e.target.value as Language)
            }}
          >
            <option value="auto">
              自动识别
              {source.trim()
                ? outputLanguage(source, 'auto', custom) === 'zh'
                  ? '（中文）'
                  : '（英语）'
                : ''}
            </option>
            <option value="zh">中文</option>
            <option value="en">英语</option>
          </select>
        </label>
      )}
      <details className="sm-options">
        <summary>高级设置 · 动画方式</summary>
        {fast !== undefined && (
          <label className="sm-row">
            动画方式{' '}
            <select
              disabled={busy}
              value={fast ? 'fast' : 'canvas'}
              onChange={(e) => {
                clear()
                toggleFast?.(e.target.value === 'fast')
              }}
            >
              <option value="fast">AI 关键帧 + VGenV Fast</option>
              <option value="canvas">程序动画</option>
            </select>
          </label>
        )}
      </details>
      {library.error && (
        <button type="button" onClick={library.reload}>
          重新加载角色库
        </button>
      )}
      {mentionIssue && library.ready && (needsDraft || beforeAnalysis || pending || !summary.issue) && (
        <p role="alert">{mentionIssue}</p>
      )}
      {needsDraft && !writer && <p role="status">{messages.writer_offline}</p>}
      <p className="sm-terms">
        竖屏 1080P · 可用 {seconds} 秒。
        {automatic
          ? '自动安排 10～180 秒，分镜预览显示准确时长，成片成功按秒扣除'
          : invalidTime
            ? '成片成功按秒扣除'
            : `成片成功扣 ${target} 秒`}
        ，预览不扣秒。
      </p>
      {available && seconds < minimum && <p role="alert">{messages.insufficient_credits}</p>}
      {fast ? (
        <p className="sm-terms">
          {unchanged ? (
            '分镜未改变，继续预览不会重复计费。'
          ) : (
            <>
              {checking
                ? resume
                  ? '背景、正文或设置有改动，确认后将重新配音并生成分镜。'
                  : '下一步只生成配音、分镜和首帧。'
                : beforeAnalysis
                  ? '先看剧本时调用 1 次 DeepSeek 识别角色，保留原文。'
                  : '先看剧本，确认后再生成分镜。'}
              {automatic || invalidTime
                ? '首帧约 ¥0.02/张。'
                : `按内容切镜，最多 ${costs} 张首帧，约 ¥${(costs * 0.02).toFixed(2)}。`}
            </>
          )}
          {writer &&
            (topic || writing || canAdjust) &&
            '编剧或调整剧本时，格式异常可能额外调用 1 次 DeepSeek 修复。'}
          生成视频时，会将出镜角色的配音片段发给 VGenV 引导口型。
          {(automatic && !estimating) || invalidTime
            ? '视频约 ¥0.02/秒'
            : `视频${automatic ? '预计' : '约'} ¥${(target * 0.02).toFixed(2)}`}
          。DeepSeek 文本另计，已调用的接口可能收费。
        </p>
      ) : (
        writer && (
          <p className="sm-terms">
            编剧和分镜使用 DeepSeek。{images ? '缺素材时每条最多补 6 张图。' : '自动补图已关闭。'}
            模型调用会产生接口费用。
          </p>
        )
      )}
      <button className="sm-submit" type="button" disabled={blocked} onClick={prepare}>
        {analyzing
          ? '正在识别角色…'
          : writingNow
            ? '正在写剧本…'
            : busy
              ? fast && checking
                ? '正在配音和编排分镜…'
                : '处理中…'
              : label}
      </button>
      {roles && pending && <p className="sr-tip">请先点剧本中的标记完成选角。无需出镜的标记可以忽略。</p>}
      {issue && <p role="alert">{issue}</p>}
      {(needsDraft || (fast && !checking)) && (
        <button type="button" className="sm-instant" disabled={instantBlocked} onClick={instant}>
          跳过确认，一键生成{automatic ? '视频（自动时长）' : invalidTime ? '视频' : ` ${target} 秒视频`}
        </button>
      )}
    </div>
  )
}
