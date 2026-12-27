import { useEffect, useRef, useState } from 'react'
import { createMeadowArt, meadowHeight, meadowWidth } from './meadowArt.ts'

const frameInterval = 1000 / 30
const fadeDuration = 450
const isDark = () => document.documentElement.dataset.theme !== 'light'

function mountMeadow(ctx: CanvasRenderingContext2D, hero: HTMLElement, onPause: (paused: boolean) => void) {
  const { canvas } = ctx
  const draw = createMeadowArt(ctx)
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  let paused = reduced.matches
  let disposed = false
  let visible = true
  let editing = false
  let elapsed = 0
  let frame = 0
  let lastTime = 0
  let target = Number(isDark())
  let night = target
  let overlay: ReturnType<typeof makeOverlay>

  // Only allocate a second surface during a theme change. Both palettes
  // use the same playhead so the moving outlines stay aligned.
  function makeOverlay() {
    const layer = document.createElement('canvas')
    layer.width = canvas.width
    layer.height = canvas.height
    const context = layer.getContext('2d', { alpha: false })
    if (!context) return
    context.scale(layer.width / meadowWidth, layer.height / meadowHeight)
    return { layer, draw: createMeadowArt(context) }
  }

  function paint() {
    if (night === 0 || night === 1) {
      overlay = undefined
      draw(night === 1, elapsed)
      return
    }
    overlay ??= makeOverlay()
    if (!overlay) {
      night = target
      draw(isDark(), elapsed)
      return
    }
    draw(false, elapsed)
    overlay.draw(true, elapsed)
    ctx.save()
    ctx.resetTransform()
    ctx.globalAlpha = night * night * (3 - 2 * night)
    ctx.drawImage(overlay.layer, 0, 0)
    ctx.restore()
  }

  function schedule() {
    if (visible && !document.hidden && ((!paused && !editing) || night !== target)) {
      frame = requestAnimationFrame(tick)
    }
  }

  function tick(now: number) {
    const delta = now - lastTime
    if (delta >= frameInterval - 0.5) {
      lastTime = now
      const dt = Math.min(delta, 80)
      if (!paused && !editing) elapsed = (elapsed + dt / 1000) % 10
      night = target ? Math.min(1, night + dt / fadeDuration) : Math.max(0, night - dt / fadeDuration)
      paint()
    }
    schedule()
  }

  function sync() {
    if (disposed) return
    cancelAnimationFrame(frame)
    lastTime = performance.now()
    target = Number(isDark())
    if (reduced.matches || !visible || document.hidden) {
      if (night !== target) {
        night = target
        paint()
      }
    }
    schedule()
  }

  function resize() {
    const width = canvas.clientWidth
    if (!width) return
    const scale = Math.min(1.5, (width * window.devicePixelRatio) / meadowWidth)
    canvas.width = Math.round(meadowWidth * scale)
    canvas.height = Math.round(meadowHeight * scale)
    ctx.setTransform(canvas.width / meadowWidth, 0, 0, canvas.height / meadowHeight, 0, 0)
    overlay = undefined
    paint()
  }

  function focus(event?: FocusEvent) {
    const field = event?.type === 'focusout' ? event.relatedTarget : document.activeElement
    editing =
      field instanceof HTMLElement &&
      hero.contains(field) &&
      field.matches('input, textarea, select, [contenteditable="true"]')
    sync()
  }

  function preference() {
    paused = reduced.matches
    onPause(paused)
    sync()
  }

  const theme = new MutationObserver(sync)
  const size = new ResizeObserver(resize)
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    sync()
  })
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  size.observe(canvas)
  visibility.observe(canvas)
  reduced.addEventListener('change', preference)
  document.addEventListener('visibilitychange', sync)
  hero.addEventListener('focusin', focus)
  hero.addEventListener('focusout', focus)
  onPause(paused)
  focus()

  return {
    toggle() {
      paused = !paused
      onPause(paused)
      sync()
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(frame)
      theme.disconnect()
      size.disconnect()
      visibility.disconnect()
      reduced.removeEventListener('change', preference)
      document.removeEventListener('visibilitychange', sync)
      hero.removeEventListener('focusin', focus)
      hero.removeEventListener('focusout', focus)
    },
  }
}

export function Meadow({ lang }: { lang: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const player = useRef<ReturnType<typeof mountMeadow> | undefined>(undefined)
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    const hero = canvas.current?.parentElement
    const ctx = canvas.current?.getContext('2d', { alpha: false })
    if (!hero || !ctx) return
    const mounted = mountMeadow(ctx, hero, setPaused)
    player.current = mounted
    return () => {
      mounted.dispose()
      player.current = undefined
    }
  }, [])

  const label =
    lang === 'zh'
      ? paused
        ? '播放背景动画'
        : '暂停背景动画'
      : paused
        ? 'Play background animation'
        : 'Pause background animation'

  return (
    <>
      <canvas
        className="sm-meadow"
        tabIndex={-1}
        inert
        aria-hidden="true"
        width={meadowWidth}
        height={meadowHeight}
        ref={canvas}
      />
      <button
        className="sm-motion-toggle"
        type="button"
        aria-label={label}
        title={label}
        onClick={() => player.current?.toggle()}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          {paused ? (
            <path d="M4 2.8a.7.7 0 0 1 1.06-.6l8 5.2a.7.7 0 0 1 0 1.2l-8 5.2A.7.7 0 0 1 4 13.2Z" />
          ) : (
            <>
              <rect x="4" y="2.5" width="3" height="11" rx="1" />
              <rect x="9" y="2.5" width="3" height="11" rx="1" />
            </>
          )}
        </svg>
      </button>
    </>
  )
}
