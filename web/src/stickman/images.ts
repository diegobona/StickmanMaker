// Shared by the worker and the local pilot. No Node filesystem or environment access.
import {
  connectionFailure,
  ImageFailure,
  imageFailure,
  identifyResponse,
  rejectResponse,
  type Evidence,
} from './imageDiagnostics.ts'
export type { Evidence } from './imageDiagnostics.ts'
import places from '../../renderer/story/backdrops.json' with { type: 'json' }

const maxSize = 8 * 1024 * 1024
export const descriptions = new Map<string, string>()
export const endpoint = 'https://api.tu-zi.com/v1'
// Exact CDN origins observed in authenticated generation responses. No wildcard
// subdomains, credential forwarding, query logging or redirects.
const assetOrigins = new Set([
  new URL(endpoint).origin,
  ...[3, 15, 19, 21, 27, 31].map((id) => 'https://apioss' + id + '.sydney-ai.com'),
])
export const model = 'gpt-image-2.6-1k'
export const size = '941x1672'

// Private cutouts are never inserted into the public background catalogue.
// The renderer supplies only normalized, unquoted common nouns.
export function propPrompt(key: string) {
  if (!/^prop-[a-z]{3,24}(?:-[a-z]{3,24})?$/.test(key)) throw Error('invalid_prop')
  const noun = key.slice(5).replace('-', ' ')
  return (
    'Draw one isolated ' +
    noun +
    ' as a small recognizable prop for 2D cel animation. ' +
    'Centered, front three-quarter view, upright. One whole object, compact silhouette with a thick closed dark navy outline. ' +
    'Bold flat shapes, bright warm amber, coral and turquoise colors, sparse cream highlights. ' +
    'Solid pure white (#FFFFFF) blank background, completely white corners and margins. ' +
    'Fill 75 percent of the width while leaving clear white space on ALL sides. ' +
    'No scene, people, hands, shadows, floor, gradients, reflections, text, labels, numbers, logo, watermark, frame, or second object.'
  )
}

for (const [name, place] of Object.entries(places)) {
  const skyline = name === 'island coast' || name === 'lake shore'
  for (const light of ['day', 'night'])
    descriptions.set(
      name.replaceAll(' ', '-') + '-' + light,
      'Create a polished full-bleed vertical 9:16 background plate for a 2D animated short. A single establishing shot of ' +
        place +
        ' at ' +
        light +
        '. Straight-on eye level. Clean hand-drawn cel animation artwork, bold simplified forms, restrained highlights, deep navy ink outlines, luminous turquoise, cream and warm coral accents, atmospheric depth. ' +
        (skyline
          ? 'This is the distant backdrop of an animation. Compose the entire island skyline as a horizontal band in the middle third between 38% and 66% from the top. A dramatic sky fills the top half. Low hills on the right. A flat stretch of pale dry sand along the bottom third. No water, ocean, waves, boats, birds or buildings. '
          : 'Keep the focal details high and towards the edges, quiet in the middle. Show an uninterrupted level floor spanning the entire bottom third, starting 65% down from the top of the image. ') +
        'No people, stick figures, signage, text, labels, logos, borders, panels or foreground objects. No photographic or 3D styling.',
    )
}

async function bytes(response: Response, limit: number) {
  if (!response.body) return imageFailure('image_response')
  if (Number(response.headers.get('content-length')) > limit) {
    await response.body.cancel().catch(() => {})
    return imageFailure('image_size')
  }
  const parts: Uint8Array[] = []
  const stream = response.body.getReader()
  let length = 0
  try {
    for (;;) {
      const part = await stream.read()
      if (part.done) break
      length += part.value.byteLength
      if (length > limit) {
        await stream.cancel().catch(() => {})
        return imageFailure('image_size')
      }
      parts.push(part.value)
    }
  } finally {
    stream.releaseLock()
  }
  const out = new Uint8Array(length)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

export function valid(b: Uint8Array, prop: boolean | 'frame' = false, report?: Evidence) {
  if (b.length < 32 || b.length > maxSize) return false
  // Some PNG providers round an odd width to the adjacent even pixel.
  // A cropped prop tolerates that. Background projection still requires an exact size.
  const dimensions = (w: number, h: number) => {
    if (report) {
      report.width = w
      report.height = h
    }
    // The 2.6 route may round output sizes. Only video frames can scale freely.
    if (prop === 'frame') return w >= 540 && h <= 4096 && Math.abs((w * 16) / (h * 9) - 1) <= 0.02
    return h === 1672 && (w === 941 || (prop && Math.abs(w - 941) === 1))
  }
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (v.getUint32(0) === 0x89504e47 && v.getUint32(4) === 0x0d0a1a0a) {
    return (
      v.getUint32(8) === 13 &&
      v.getUint32(12) === 0x49484452 &&
      v.getUint32(b.length - 8) === 0x49454e44 &&
      dimensions(v.getUint32(16), v.getUint32(20))
    )
  }
  if (v.getUint16(0) !== 0xffd8 || v.getUint16(b.length - 2) !== 0xffd9) return false
  for (let pos = 2; pos + 9 < b.length && b[pos] === 255; ) {
    const marker = b[pos + 1],
      len = v.getUint16(pos + 2)
    if (len < 2 || pos + len + 2 > b.length) return false
    if ([192, 193, 194].includes(marker)) return dimensions(v.getUint16(pos + 7), v.getUint16(pos + 5))
    pos += len + 2
  }
  return false
}

export function checkImage(b: Uint8Array, report: Evidence, limit = maxSize, prop: boolean | 'frame' = true) {
  report.stage = 'validate'
  report.bytes = b.length
  if (b.length > limit) return imageFailure('image_size')
  if (!valid(b, prop, report))
    return imageFailure(report.width === undefined ? 'image_format' : 'image_dimensions')
}

export async function generate(
  cfg: { key: string; inline?: boolean; references?: Blob[]; frame?: boolean },
  prompt: string,
  send: typeof fetch,
  evidence: Evidence = {},
  timeout = 120000,
) {
  const signal = AbortSignal.timeout(timeout)
  const fields = { model, prompt, size, n: 1, ...(cfg.inline ? { response_format: 'b64_json' } : {}) }
  const headers: Record<string, string> = { Authorization: 'Bearer ' + cfg.key }
  let body: FormData | string
  if (cfg.references?.length) {
    body = new FormData()
    for (const [k, v] of Object.entries(fields)) body.set(k, String(v))
    for (const [index, file] of cfg.references.entries())
      body.append('image', file, 'reference-' + (index + 1) + '.png')
  } else {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(fields)
  }
  evidence.stage = 'generate'
  // Never re-POST a billable generation. A disconnected request may have succeeded upstream.
  let reply: Response
  try {
    reply = await send(endpoint + (typeof body === 'string' ? '/images/generations' : '/images/edits'), {
      signal,
      method: 'POST',
      redirect: 'error',
      headers,
      body,
    })
  } catch (error) {
    return imageFailure(connectionFailure(error))
  }
  identifyResponse(reply, evidence)
  evidence.stage = 'response'
  if (!reply.ok) {
    const text = await bytes(reply, 65536).then(
      (b) => new TextDecoder().decode(b),
      () => '',
    )
    let failure: unknown = text
    try {
      failure = JSON.parse(text)
    } catch {
      /* HTML or a plain text error. */
    }
    return rejectResponse(failure, evidence)
  }
  let json: Record<string, unknown>
  try {
    json = JSON.parse(new TextDecoder().decode(await bytes(reply, 12 * 1024 * 1024)))
  } catch (e) {
    if (e instanceof ImageFailure) throw e
    evidence.reason = e instanceof SyntaxError ? 'malformed_json' : 'read_failed'
    return imageFailure(e instanceof SyntaxError ? 'image_response' : connectionFailure(e))
  }
  if (json?.error || json?.success === false || (!json?.data && json?.code))
    return rejectResponse(json, evidence)
  if (!Array.isArray(json?.data) || !json.data.length || json.data.length > 12) {
    evidence.reason = 'missing_result'
    return imageFailure('image_response')
  }
  // Even n=1 may include the original uploads. Never regenerate to select a result.
  const references = cfg.references ?? []
  let failure: ImageFailure | undefined
  let remote = 0
  for (const item of json.data) {
    if (!item || typeof item !== 'object') continue
    if (!item.b64_json && item.url && ++remote > 3) continue
    try {
      const result = await readResult(item, send, evidence, signal)
      if (cfg.frame) {
        checkImage(result, evidence, 5 * 1024 * 1024, 'frame')
        if (await matchesUpload(result, references)) {
          evidence.reason = 'reference_echo'
          continue
        }
      } else if (json.data.length > 1 && !valid(result, true)) continue
      if (evidence.reason === 'reference_echo') delete evidence.reason
      return result
    } catch (error) {
      if (!(error instanceof ImageFailure) || signal.aborted) throw error
      failure ??= error
    }
  }
  if (failure) throw failure
  evidence.reason ??= 'missing_result'
  return imageFailure('image_response')
}

async function matchesUpload(bytes: Uint8Array, references: Blob[]) {
  for (const file of references) {
    if (file.size !== bytes.length) continue
    const original = new Uint8Array(await file.arrayBuffer())
    if (bytes.every((value, i) => value === original[i])) return true
  }
  return false
}

async function readResult(
  item: { b64_json?: unknown; url?: unknown },
  send: typeof fetch,
  evidence: Evidence,
  signal: AbortSignal,
) {
  if (typeof item.b64_json === 'string' && item.b64_json) {
    let bin: string
    try {
      bin = atob(item.b64_json)
    } catch {
      evidence.reason = 'invalid_base64'
      return imageFailure('image_response')
    }
    if (bin.length > maxSize) return imageFailure('image_size')
    const buf = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i)
    return buf
  }
  let url: URL
  try {
    url = new URL(typeof item.url === 'string' ? item.url : '')
  } catch {
    evidence.reason = 'missing_image'
    return imageFailure('image_response')
  }
  if (/^apioss[0-9]{1,4}\.sydney-ai\.com$/.test(url.hostname)) evidence.host = url.hostname
  if (!assetOrigins.has(url.origin) || url.username || url.password) return imageFailure('image_origin')
  evidence.stage = 'download'
  // An authorized CDN GET is read-only. Share the original deadline and allow one retry.
  for (let n = 1; ; n++) {
    evidence.downloads = n
    evidence.downloadStatus = undefined
    try {
      const result = await send(url.href, { method: 'GET', redirect: 'error', signal, credentials: 'omit' })
      evidence.downloadStatus = result.status
      if (result.ok) return await bytes(result, maxSize)
      await result.body?.cancel().catch(() => {})
      if (![408, 429, 500, 502, 503, 504].includes(result.status)) return imageFailure('image_download')
      if (result.headers.has('retry-after') && result.headers.get('retry-after') !== '0')
        return imageFailure('image_download')
    } catch (e) {
      if (e instanceof ImageFailure) throw e
      if (connectionFailure(e) === 'image_timeout') return imageFailure('image_download')
    }
    if (n === 2 || signal.aborted) return imageFailure('image_download')
    evidence.firstDownloadFailure =
      evidence.downloadStatus === 200 ? 'network' : (evidence.downloadStatus ?? 'network')
    await new Promise((resolve) => setTimeout(resolve, 300))
    if (signal.aborted) return imageFailure('image_download')
  }
}
