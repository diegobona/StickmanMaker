// Never forward API credentials to a result host. Check each redirect before fetching it.
const outputs = new Set([
  'https://v.vgenv.com',
  'https://vgenv-prod-gpu-shanghai.oss-cn-shanghai.aliyuncs.com',
  'https://vgenv-prod-gpu-hangzhou.oss-cn-hangzhou.aliyuncs.com',
])

export function clipTarget(url: string, base?: URL) {
  const target = URL.canParse(url, base) ? new URL(url, base) : undefined
  if (!target || !outputs.has(target.origin) || target.username || target.password)
    throw Error('video_download')
  return target
}

export async function openClip(send: typeof fetch, url: string, timeout = 60000) {
  const source = clipTarget(url)
  const signal = AbortSignal.timeout(timeout)
  for (let attempt = 0; attempt < 3; attempt++) {
    let target = source
    for (let hop = 0; hop <= 3; hop++) {
      const response = await send(target.href, {
        method: 'GET',
        credentials: 'omit',
        redirect: 'manual',
        signal,
      }).catch(() => null)
      if (!response) break
      if (response.ok && response.body) return response
      await response.body?.cancel().catch(() => {})
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location')
        if (!location || hop === 3) throw Error('video_download')
        target = clipTarget(location, target)
        continue
      }
      if (![408, 429, 500, 502, 503, 504].includes(response.status) || response.headers.has('retry-after'))
        throw Error('video_download')
      break
    }
    if (signal.aborted || attempt === 2) break
    await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)))
  }
  throw Error('video_download')
}
