import { useEffect, useRef, useState, type RefObject } from 'react'

interface GoogleIdentity {
  initialize(options: {
    client_id: string
    nonce: string
    auto_select: false
    callback: (result: { credential?: string }) => void
  }): void
  prompt(): void
  cancel(): void
  disableAutoSelect?(): void
  renderButton(parent: HTMLElement, options: { type: 'standard'; text: 'continue_with'; shape: 'pill'; locale?: string; theme?: 'filled_black'; width?: number }): void
}

const identity = () => (window as Window & { google?: { accounts?: { id?: GoogleIdentity } } }).google?.accounts?.id
let loading: Promise<GoogleIdentity> | undefined

function loadIdentity(locale?: string) {
  const ready = identity()
  if (ready) return Promise.resolve(ready)
  if (!loading) {
    loading = new Promise<GoogleIdentity>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://accounts.google.com/gsi/client' + (locale ? '?hl=' + encodeURIComponent(locale) : '')
      script.async = true
      script.referrerPolicy = location.protocol === 'http:' ? 'no-referrer-when-downgrade' : 'strict-origin'
      const timeout = window.setTimeout(() => failed(), 18000)
      const failed = () => {
        clearTimeout(timeout)
        script.onerror = script.onload = null
        script.remove()
        loading = undefined
        reject(new Error('google_unavailable'))
      }
      script.onerror = failed
      script.onload = () => {
        clearTimeout(timeout)
        const id = identity()
        if (id) resolve(id)
        else failed()
      }
      document.head.append(script)
    })
  }
  return loading
}

// Load only the public SDK. This does not prompt, create a challenge or sign in.
export function preloadGoogleIdentity(locale: string) {
  void loadIdentity(locale).catch(() => { /* Allow the dialog to retry on demand. */ })
}

export function disableGoogleAutoSelect() {
  // Signing out must also work if Google is unavailable.
  try { identity()?.disableAutoSelect?.() } catch { /* The local session is already closed. */ }
}

interface Props {
  locale?: string
  dialog?: RefObject<HTMLDialogElement | null>
  clientId: string
  prompted: RefObject<boolean>
  showButton: boolean
  busy: boolean
  retry: string
  start: (signal: AbortSignal) => Promise<{ nonce: string }>
  signIn: (form: { credential: string; nonce: string }) => Promise<boolean>
}

export function GoogleOneTap(props: Props) {
  const { clientId, prompted, showButton, locale } = props
  const current = useRef(props)
  current.current = props
  const button = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (failed || (prompted.current && !showButton)) return
    const controller = new AbortController()
    const { signal } = controller
    const container = button.current
    let active: GoogleIdentity | undefined
    let submitted = false
    const deadline = props.dialog ? window.setTimeout(() => setFailed(true), 22000) : undefined
    async function mount() {
      const sdk = loadIdentity(locale)
      // The homepage dialog is explicit. Keep the account page's automatic
      // One Tap flow sequential so a blocked SDK never starts a challenge.
      if (!props.dialog) await sdk
      if (signal.aborted) return
      const [id, { nonce }] = await Promise.all([sdk, current.current.start(signal)])
      if (signal.aborted) return
      if (!nonce) throw new Error('google_unavailable')
      active = id
      id.initialize({
        client_id: clientId, nonce, auto_select: false,
        callback: ({ credential }) => {
          if (current.current.dialog && !current.current.dialog.current?.open) return
          if (signal.aborted || submitted || current.current.busy || !credential) return
          submitted = true
          // A failed exchange consumes the challenge too. Retry with a new nonce.
          void current.current.signIn({ credential, nonce }).then(success => {
            if (!success && !signal.aborted) setFailed(true)
          })
        },
      })
      if (showButton && container) {
        // The SDK's temporary label can use the first locale loaded on this page.
        // Wait for the localized Google frame, with a fallback for unframed buttons.
        if (locale) {
          const reveal = () => {
            clearTimeout(deadline)
            if (!signal.aborted) setReady(true)
          }
          container.addEventListener('load', event => {
            if (event.target instanceof HTMLIFrameElement) reveal()
          }, { capture: true, signal })
          const timeout = window.setTimeout(() => {
            if (!container.querySelector('iframe') && container.childElementCount) reveal()
          }, 3000)
          signal.addEventListener('abort', () => clearTimeout(timeout), { once: true })
        }
        id.renderButton(container, {
          type: 'standard', text: 'continue_with', shape: 'pill', locale,
          ...(locale ? { theme: 'filled_black' as const, width: Math.min(268, container.clientWidth || Math.floor(window.innerWidth * 0.94) - 54) } : {}),
        })
      }
      if (location.protocol === 'https:' && !prompted.current && !current.current.busy) {
        prompted.current = true
        id.prompt()
      }
    }
    setReady(false)
    void mount().catch(() => { if (!signal.aborted) setFailed(true) })
    return () => {
      clearTimeout(deadline)
      controller.abort()
      active?.cancel()
      container?.replaceChildren()
    }
  }, [clientId, prompted, showButton, failed, locale, props.dialog])

  if (!showButton) return null
  if (failed) return <button type="button" disabled={props.busy} onClick={() => setFailed(false)}>{props.retry}</button>
  if (!locale) return <div ref={button} inert={props.busy} />
  return <div className="sm-google-slot" aria-busy={!ready}>
    {!ready && <span className="sm-google-loading" role="status">
      {locale === 'en' ? 'Loading Google sign-in…' : '正在加载 Google 登录…'}
    </span>}
    <div ref={button} inert={props.busy || !ready} style={{visibility: ready ? 'visible' : 'hidden'}} />
  </div>
}
