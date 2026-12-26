import { withCommerce } from './commerce/entry'
import mediaWorker from './media/entry'
import { stickmanHttp, processStickman, sweepJobs } from './stickman/service.ts'
import { animationAdmin } from './admin/animation.ts'

export { MediaRenderer } from './media/entry'
export { StickmanRenderer } from './stickman/container'

const base = withCommerce(mediaWorker)
type Env = Parameters<typeof base.fetch>[1] & Parameters<typeof stickmanHttp>[1]

export default {
  ...base,
  async scheduled(event: unknown, env: Env) {
    await Promise.all([sweepJobs(env), base.scheduled(event, env)])
  },
  fetch(request: Request, env: Env) {
    const url = new URL(request.url)
    if (env.COMMERCE_ORIGIN === 'https://stickman-animation-maker.com' && url.hostname === 'www.stickman-animation-maker.com') {
      return Response.redirect(env.COMMERCE_ORIGIN + url.pathname + url.search, 308)
    }
    // These starter pages are for local development only. The setup page is handled before the app router.
    if (/^\/(?:studio|media|account\/setup)\/*$/i.test(url.pathname) &&
        !(import.meta.env.DEV && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) {
      return new Response(null, { status: 410, headers: { 'X-Robots-Tag': 'noindex' } })
    }
    if (/^\/(admin\/animation\/?|api\/admin\/animation\/.*)$/.test(new URL(request.url).pathname))
      return animationAdmin(request, env)
    if (new URL(request.url).pathname.startsWith('/api/stickman/')) return stickmanHttp(request, env)
    return base.fetch(request, env)
  },
  queue(batch: Parameters<typeof processStickman>[0] & { queue: string }, env: Env) {
    if (batch.queue === 'stickman-studio-renders') return processStickman(batch, env)
    return base.queue(batch, env)
  },
}
