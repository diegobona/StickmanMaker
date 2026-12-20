import { DurableObject } from 'cloudflare:workers'

interface State {
  container?: {
    running: boolean
    start(options: { enableInternet: boolean }): void
    setInactivityTimeout(ms: number): Promise<void>
    getTcpPort(port: number): { fetch(url: string, init?: RequestInit): Promise<Response> }
  }
}

// Only the queue consumer has a reference to this object. No Internet or R2 credentials inside the image.
export class StickmanRenderer extends DurableObject {
  constructor(
    private state: State,
    env: unknown,
  ) {
    super(state, env)
  }

  async fetch(request: Request) {
    const path = new URL(request.url).pathname
    if (!/^\/v1\/[0-9a-f]{32}\/[a-z.0-9-]+$/.test(path)) return new Response(null, { status: 404 })
    const box = this.state.container
    if (!box) return new Response(null, { status: 503 })
    if (!box.running) box.start({ enableInternet: false })
    // The speech take stays in this isolated job while the worker waits for
    // remote keyframes and video. Keep it alive for the full queue lease.
    await box.setInactivityTimeout(900000)
    const port = box.getTcpPort(8080)
    const origin = 'http://container'
    if (request.method === 'PUT' && path.endsWith('/input.json')) {
      const until = Date.now() + 45000
      while (true) {
        try {
          const response = await port.fetch(origin + '/health', { signal: AbortSignal.timeout(1500) })
          await response.arrayBuffer()
          if (response.ok) break
        } catch {
          /* port is still starting */
        }
        if (Date.now() >= until) return new Response(null, { status: 503 })
        await new Promise((r) => setTimeout(r, 300))
      }
    }
    const body = request.method === 'PUT' ? await request.arrayBuffer() : undefined
    if (body && body.byteLength > 4194304) return new Response(null, { status: 413 })
    try {
      const response = await port.fetch(origin + path, {
        method: request.method,
        body,
        headers: { 'X-Offset': request.headers.get('X-Offset') ?? '0', Connection: 'close' },
      })
      if (request.method === 'GET') return response
      const result = await response.arrayBuffer()
      return new Response(result, { status: response.status })
    } catch {
      console.warn('Renderer transport failure', request.method, path.split('/').pop())
      return new Response(null, { status: 503 })
    }
  }
}
