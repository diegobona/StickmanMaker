import { useRef, useState, type ReactNode } from 'react'
import { validateText } from './create.ts'
import { deliveryFor, estimateSpeech, hanCount, type Preference, deliveryLabel } from './delivery.ts'
import { parseScript, outputLanguage, type Start, type Language, type Writing } from './script.ts'

import catalog from '../../renderer/story/cast.json' with { type: 'json' }
import type { CastVersion } from './cast.ts'
import { castScript, defaultVoices, keepLocked, type Edits, type Locks } from './casting.ts'
import { CastReview } from './CastReview.tsx'

type Editor = {
  source: string
  manual?: boolean
  locks?: Locks
  edits?: Edits
  narratorVoice?: string
  preference: Preference
  writing?: Writing
  revised?: string
}
type Props = {
  saved?: CastVersion
  pendingDefaults?: { save: () => void; undo: () => void }
  initial?: { text: string; delivery: Preference; narratorVoice?: string }
  available: boolean
  busy: boolean
  writer: boolean
  seconds: number
  images: boolean
  messages: Record<string, string>
  clear: () => void
  run: (work: () => Promise<void>) => Promise<void>
  write: (key: string, body: string) => Promise<Writing>
  renderVideo: (
    script: string,
    mode: Preference,
    id?: string,
    narratorVoice?: string,
    casting?: Locks,
    edits?: Edits,
  ) => Promise<void>
  children: ReactNode
}

function inspect(source: string, preference: Preference, writer: boolean, writing?: Writing) {
  try {
    const { text, zh, units, breaks, cues } = parseScript(source)
    const mode = deliveryFor(source, preference)
    const result = {
      mode,
      zh,
      units,
      breaks,
      estimate: cues.some((c) => c.role === 'silent') ? 0 : estimateSpeech(text),
    }
    try {
      validateText(source, preference)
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
      breaks: [],
      estimate: 0,
      issue: (e as Error).message,
    }
  }
}

export function Composer({
  saved,
  pendingDefaults,
  initial,
  available,
  busy,
  writer,
  seconds,
  images,
  messages,
  clear,
  run,
  write,
  renderVideo,
  children,
}: Props) {
  const [start, choose] = useState<Start>(initial ? 'script' : 'topic')
  const [inputs, setInputs] = useState<Record<Start, Editor>>({
    topic: { source: '', preference: 'auto' },
    script: {
      source: initial?.text ?? '',
      preference: initial?.delivery === 'spoken' ? 'auto' : (initial?.delivery ?? 'auto'),
      narratorVoice: initial?.narratorVoice,
    },
  })
  const [language, setLanguage] = useState<Language>('auto')
  const [writingNow, setWritingNow] = useState(false)
  const last = useRef<{ key: string; body: string } | undefined>(undefined)
  const editor = inputs[start]
  const { writing, source, preference, narratorVoice = 'auto' } = editor
  const topic = start === 'topic'
  const needsDraft = topic && !writing
  const script = editor.revised ?? writing?.draft ?? source
  const summary = inspect(script, preference, writer, writing)
  const locks = editor.locks ?? {}
  const edits = editor.edits ?? {}
  const kept = keepLocked(edits, locks)
  const defaults = saved && defaultVoices(saved.spec)
  const blockedVoice =
    defaults &&
    (kept.guestVoice === defaults.voice
      ? 'voice'
      : kept.voice === defaults.guestVoice
        ? 'guestVoice'
        : undefined)
  const changed = (draft: Edits) => (Object.keys(draft).length ? draft : undefined)
  const suggested =
    saved && !needsDraft && script.trim() && summary.units > 0
      ? castScript(
          script,
          saved.spec,
          locks,
          writing?.draft === script ? writing.hints : undefined,
          narratorVoice,
          edits,
        ).spec
      : undefined
  const editable = !busy && available && seconds >= 30
  const update = (patch: Partial<Editor>) => {
    clear()
    setInputs((old) => ({ ...old, [start]: { ...old[start], ...patch } }))
  }
  function generateDraft(confirm: boolean) {
    if (!editable || !writer || !source.trim()) return
    void run(async () => {
      const body = JSON.stringify({
        mode: topic ? 'topic' : 'adjust',
        source,
        language: topic ? language : 'auto',
        delivery: preference,
      })
      if (last.current?.body !== body) last.current = { body, key: crypto.randomUUID() }
      let result: Writing
      setWritingNow(true)
      try {
        result = await write(last.current.key, body)
        last.current = undefined
      } catch (error) {
        // A network interruption may follow a completed write. Keep its retry key.
        if (['writing_invalid', 'writing_failed'].includes((error as Error).message)) last.current = undefined
        throw error
      } finally {
        setWritingNow(false)
      }
      update({ writing: result, revised: undefined, edits: kept })
      const fit = inspect(result.draft, preference, writer, result)
      if (!confirm && !fit.issue)
        await renderVideo(result.draft, preference, result.id, narratorVoice, locks, changed(kept))
    })
  }
  const title = writing ? '确认剧本' : topic ? '想拍什么？' : '粘贴你的文案'
  const body = writing ? script : source
  const label = needsDraft ? '先看剧本和角色' : writing ? '确认并生成 30 秒视频' : '生成 30 秒视频'
  return (
    <div className="sm-compose">
      <fieldset aria-label="创作方式" className="sm-modes">
        {(['topic', 'script'] as const).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={start === key}
            disabled={busy}
            onClick={() => {
              clear()
              choose(key)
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
      <label htmlFor="story">{title}</label>
      <textarea
        id="story"
        lang={hanCount(body) ? 'zh-CN' : 'en'}
        className={needsDraft ? 'sm-topic' : ''}
        value={body}
        disabled={busy}
        maxLength={needsDraft ? 500 : 1200}
        aria-describedby="sm-guide"
        placeholder={
          needsDraft
            ? '例如，一个总替别人排队的人，第一次为自己插了一次队。想要一个温暖的反转。'
            : '粘贴中文或英文正文。也可以分行写「旁白：」「主角：」「配角：」。'
        }
        onChange={(e) =>
          update(writing ? { revised: e.target.value, edits: kept } : { source: e.target.value, edits: kept })
        }
      />
      <div id="sm-guide" aria-live="polite">
        {needsDraft ? (
          <p>一句话就能开始。也可以写下主角、情节或语气。{source.length} / 500</p>
        ) : (
          <>
            <p>空行或单独一行的「Scene 1」「场景二」可指定分场。编号不会读出，场内自动分镜。</p>
            <p>
              {summary.units} {summary.zh ? '字' : '词'} ·{' '}
              {summary.breaks.length ? '指定 ' + (summary.breaks.length + 1) + ' 场' : '自动分场'} ·{' '}
              {deliveryLabel[summary.mode]}
              {summary.mode === 'narration' && summary.estimate > 0
                ? '，预计 ' + summary.estimate + ' 秒'
                : ''}
              {summary.mode === 'action' ? '，保留音乐和音效' : ''}
            </p>
            <p>可分行标注旁白、主角、配角、心声、画外音或动作。标签不朗读，动作不配音、不出字幕。</p>
            {body.trim() && summary.issue && <p role="alert">{messages[summary.issue] ?? '请检查文案。'}</p>}
          </>
        )}
      </div>
      {writing && (
        <div className="sm-tools">
          <button
            type="button"
            disabled={busy}
            onClick={() => update({ writing: undefined, revised: undefined, edits: kept })}
          >
            {topic ? '返回修改主题' : '返回原稿'}
          </button>
          {editor.revised !== undefined && (
            <button type="button" disabled={busy} onClick={() => update({ revised: undefined, edits: kept })}>
              恢复 AI 初稿
            </button>
          )}
          <button type="button" disabled={!editable || !writer} onClick={() => generateDraft(true)}>
            用原输入重写
          </button>
        </div>
      )}
      {!topic && !writing && source.trim() && (
        <button
          className="sm-fit"
          type="button"
          disabled={!editable || !writer}
          onClick={() => generateDraft(true)}
        >
          AI 调整到 30 秒，先预览
        </button>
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
              {source.trim() ? (outputLanguage(source, 'auto') === 'zh' ? '（中文）' : '（英语）') : ''}
            </option>
            <option value="zh">中文</option>
            <option value="en">英语</option>
          </select>
        </label>
      )}
      <details className="sm-options">
        <summary>高级设置 · 角色与配音</summary>
        <label className="sm-row">
          配音方式
          <select
            aria-label="配音方式"
            value={preference}
            disabled={busy}
            onChange={(e) => update({ preference: e.target.value as Preference })}
          >
            <option value="auto">{needsDraft ? 'AI 自动决定' : '按剧本自动判断'}</option>
            {(['narration', 'lines', 'mixed', 'action'] as const).map((mode) => (
              <option key={mode} value={mode}>
                {deliveryLabel[mode]}
              </option>
            ))}
          </select>
        </label>
        {preference === 'lines' && <p>只读人物台词，其他内容用画面表达。</p>}
        {preference === 'narration' && <p>旁白读出全部有声内容，画中人物不开口。</p>}
        {!suggested && preference !== 'action' && preference !== 'lines' && (
          <label className="sm-row">
            旁白音色
            <select
              aria-label="旁白音色"
              value={narratorVoice}
              disabled={busy}
              onChange={(e) => update({ narratorVoice: e.target.value })}
            >
              <option value="auto">自动搭配</option>
              {Object.entries(catalog.voices).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="sm-row">
          角色选择
          <select
            value={editor.manual ? 'saved' : 'auto'}
            disabled={busy}
            onChange={(e) => {
              const manual = e.target.value === 'saved'
              update({
                manual,
                locks: manual ? { lead: true, guest: true, voice: true, guestVoice: true } : {},
                edits: {},
              })
            }}
          >
            <option value="auto">根据剧本自动选角</option>
            <option value="saved">使用默认角色</option>
          </select>
        </label>
        {!suggested && !editor.manual && (
          <>
            <p>已锁定的选择会沿用。新增锁定使用默认角色，其余由剧本决定。</p>
            {blockedVoice && !locks[blockedVoice] && (
              <p>另一个角色已锁定这一默认音色，请先解锁或在剧本预览中另选音色。</p>
            )}
            <div className="sm-locks">
              {(
                [
                  ['lead', '主角形象'],
                  ['voice', '主角音色'],
                  ['guest', '配角形象'],
                  ['guestVoice', '配角音色'],
                ] as const
              ).map(([id, name]) => (
                <label key={id}>
                  <input
                    type="checkbox"
                    disabled={busy || !defaults || (id === blockedVoice && !locks[id])}
                    checked={!!locks[id]}
                    onChange={(e) => {
                      const remaining = { ...edits }
                      delete remaining[id]
                      if (e.target.checked && defaults && (id === 'voice' || id === 'guestVoice'))
                        remaining[id] = defaults[id]
                      update({ locks: { ...locks, [id]: e.target.checked }, edits: remaining })
                    }}
                  />{' '}
                  锁定{name}
                </label>
              ))}
            </div>
          </>
        )}
        {children}
      </details>
      {suggested && (
        <CastReview
          key={start}
          script={script}
          mode={summary.mode}
          cast={suggested}
          locks={locks}
          edits={edits}
          narrator={narratorVoice}
          disabled={busy}
          change={(patch) => {
            if (patch.locks && editor.manual) patch.edits = { ...defaults, ...patch.edits }
            update({ ...patch, ...(patch.locks ? { manual: false } : {}) })
          }}
        />
      )}
      {needsDraft && !writer && <p role="status">{messages.writer_offline}</p>}
      <p className="sm-terms">30 秒 · 竖屏 1080P · 可用 {seconds} 秒。成片成功扣 30 秒，预览剧本不扣秒。</p>
      {writer && (
        <p className="sm-terms">
          编剧和分镜使用 DeepSeek。{images ? '缺素材时每条最多补 6 张图。' : '自动补图已关闭。'}
          模型调用会产生接口费用。
        </p>
      )}
      {pendingDefaults && (
        <div className="sm-pending-defaults">
          <p role="status">默认角色的修改还没保存。可以继续创作，未保存的修改不会用于本片。</p>
          <div className="sm-tools">
            <button type="button" disabled={busy} onClick={pendingDefaults.save}>
              保存默认角色
            </button>
            <button type="button" disabled={busy} onClick={pendingDefaults.undo}>
              撤销默认角色修改
            </button>
          </div>
        </div>
      )}
      <button
        className="sm-submit"
        type="button"
        disabled={!editable || !body.trim() || (needsDraft ? !writer : !!summary.issue)}
        onClick={() =>
          needsDraft
            ? generateDraft(true)
            : void run(() =>
                renderVideo(script, preference, writing?.id, narratorVoice, locks, changed(edits)),
              )
        }
      >
        {writingNow ? '正在写剧本…' : busy ? '处理中…' : label}
      </button>
      {needsDraft && (
        <button
          type="button"
          className="sm-instant"
          disabled={!editable || !body.trim() || !writer}
          onClick={() => generateDraft(false)}
        >
          跳过确认，一键生成 30 秒视频
        </button>
      )}
    </div>
  )
}
