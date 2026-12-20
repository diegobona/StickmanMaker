import type { VideoEnv } from './fast.ts'
type Asset = { id: string; status?: string }
type Upload = { asset: Asset; upload: { url: string; headers?: Record<string, string> } }
type Check = (stage: string) => Promise<void>
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

// Only the provider API receives authorization. Signed upload URLs get the specified headers.
export function projectAssets(env: VideoEnv, send: typeof fetch, check: Check) {
  const ids: string[] = []
  async function api(path: string, method: string, body?: string) {
    const res = await send('https://api.vgenv.com/v1/assets' + path, {
      method,
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
      headers: {
        Authorization: 'Bearer ' + env.STICKMAN_VIDEO_API_KEY!.trim(),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
    })
    if (!res.ok) throw Error('video_asset')
    return res
  }
  return {
    async upload(type: string, bytes: ArrayBuffer) {
      await check('uploading')
      const contentType = type === 'audio/x-wav' ? 'audio/wav' : type
      const ext = type === 'video/mp4' ? 'mp4' : type === 'audio/mpeg' ? 'mp3' : 'wav'
      const ticket = (await (
        await api(
          '/uploads',
          'POST',
          JSON.stringify({
            fileName: 'input.' + ext,
            contentType,
            sizeBytes: bytes.byteLength,
          }),
        )
      ).json()) as Upload
      const id = ticket.asset.id
      if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(id)) throw Error('video_asset')
      ids.push(id)
      const target = new URL(ticket.upload.url)
      if (target.protocol !== 'https:' || target.username || target.password) throw Error('video_asset')
      const put = await send(target.href, {
        method: 'PUT',
        headers: ticket.upload.headers,
        body: bytes,
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(90000),
      })
      if (!put.ok) throw Error('video_asset')
      for (let n = 0; n < 12; n++) {
        if (n) await pause(2000)
        const r = await api('/' + id + (n ? '' : '/complete'), n ? 'GET' : 'POST')
        const result = (await r.json()) as Asset & { asset?: Asset }
        const a = result.asset ?? result
        if (a.id !== id || a.status === 'failed') break
        if (a.status === 'ready') return { asset_id: id }
      }
      throw Error('video_asset')
    },
    async cleanup() {
      await Promise.allSettled(ids.map((id) => api('/' + id, 'DELETE')))
    },
  }
}
