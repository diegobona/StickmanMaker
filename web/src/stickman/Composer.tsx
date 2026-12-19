import { useRef, useState, type ReactNode } from 'react'
import { validateText } from './create.ts'
import { deliveryFor, estimateSpeech, hanCount, type Preference, type Delivery } from './delivery.ts'
import { parseScript, outputLanguage, type Start, type Language, type Writing } from './script.ts'

type Editor = { source: string; preference: Preference; writing?: Writing; revised?: string }
type Props = {
  initial?: { text: string; delivery: Delivery }
  available: boolean
  busy: boolean
  writer: boolean
  dialogue: boolean
  seconds: number
  images: boolean
  messages: Record<string, string>
  clear: () => void
  run: (work: () => Promise<void>) => Promise<void>
  write: (key: string, body: string) => Promise<Writing>
  renderVideo: (script: string, mode: Delivery, id?: string) => Promise<void>
  children: ReactNode
}

function inspect(source: string, preference: Preference, writer: boolean, writing?: Writing) {
  try {
    const { text, zh, units, breaks } = parseScript(source)
    const mode = deliveryFor(text, preference)
    const result = { mode, zh, units, breaks, estimate: estimateSpeech(text) }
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
      mode: 'spoken' as const,
      zh: false,
      units: 0,
      breaks: [],
      estimate: 0,
      issue: (e as Error).message,
    }
  }
}

export function Composer({
  initial,
  available,
  busy,
  writer,
  dialogue,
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
    script: { source: initial?.text ?? '', preference: initial?.delivery ?? 'auto' },
  })
  const [language, setLanguage] = useState<Language>('auto')
  const [preview, setPreview] = useState(false)
  const [writingNow, setWritingNow] = useState(false)
  const last = useRef<{ key: string; body: string } | undefined>(undefined)
  const editor = inputs[start]
  const { writing, source, preference } = editor
  const topic = start === 'topic'
  const needsDraft = topic && !writing
  const script = editor.revised ?? writing?.draft ?? source
  const summary = inspect(script, preference, writer, writing)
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
      update({ writing: result, revised: undefined })
      const fit = inspect(result.draft, preference, writer, result)
      if (!confirm && !fit.issue) await renderVideo(result.draft, fit.mode, result.id)
    })
  }
  const title = writing ? '确认剧本' : topic ? '想拍什么？' : '粘贴你的文案'
  const body = writing ? script : source
  const label = needsDraft && preview ? '生成剧本，先看看' : writing ? '确认剧本并生成视频' : '生成 30 秒视频'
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
            : '粘贴中文或英文正文，用双引号标明对白。'
        }
        onChange={(e) => update(writing ? { revised: e.target.value } : { source: e.target.value })}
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
              {summary.mode === 'spoken'
                ? '读全文，预计 ' + summary.estimate + ' 秒'
                : summary.mode === 'lines'
                  ? '只读对白，动作说明不出字幕'
                  : '纯动作，保留配乐与音效'}
            </p>
            {body.trim() && summary.issue && <p role="alert">{messages[summary.issue] ?? '请检查文案。'}</p>}
          </>
        )}
      </div>
      {writing && (
        <div className="sm-tools">
          <button
            type="button"
            disabled={busy}
            onClick={() => update({ writing: undefined, revised: undefined })}
          >
            {topic ? '返回修改主题' : '返回原稿'}
          </button>
          {editor.revised !== undefined && (
            <button type="button" disabled={busy} onClick={() => update({ revised: undefined })}>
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
            value={preference}
            disabled={busy}
            onChange={(e) => update({ preference: e.target.value as Preference })}
          >
            <option value="auto">自动判断</option>
            <option value="spoken">读全文</option>
            <option value="lines">只读对白</option>
            <option value="action">纯动作</option>
          </select>
        </label>
        {children}
      </details>
      {!dialogue && summary.mode !== 'action' && (preference === 'lines' || /["“‘]/.test(body)) && (
        <p>当前使用单人音色。需要双人对白时，请在高级设置中启用配角并保存。</p>
      )}
      {needsDraft && (
        <label className="sm-check">
          <input
            type="checkbox"
            disabled={busy}
            checked={preview}
            onChange={(e) => setPreview(e.target.checked)}
          />{' '}
          生成视频前先让我确认剧本
        </label>
      )}
      {needsDraft && !writer && <p role="status">{messages.writer_offline}</p>}
      <p className="sm-terms">30 秒 · 竖屏 1080P · 可用 {seconds} 秒。成片成功扣 30 秒，预览剧本不扣秒。</p>
      {writer && (
        <p className="sm-terms">
          编剧和分镜使用 DeepSeek。{images ? '缺素材时每条最多补 6 张图。' : '自动补图已关闭。'}
          模型调用会产生接口费用。
        </p>
      )}
      <button
        className="sm-submit"
        type="button"
        disabled={!editable || !body.trim() || (needsDraft ? !writer : !!summary.issue)}
        onClick={() =>
          needsDraft ? generateDraft(preview) : void run(() => renderVideo(script, summary.mode, writing?.id))
        }
      >
        {writingNow ? '正在写剧本…' : busy ? '处理中…' : label}
      </button>
    </div>
  )
}
