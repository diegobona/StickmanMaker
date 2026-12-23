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
