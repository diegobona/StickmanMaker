import { CommerceError } from '../commerce/db.ts'
import type { ImageCode } from './imageMessages.ts'

export type Evidence = {
  request?: string
  host?: string
  http?: number
  providerCode?: string
  providerType?: string
  field?: string
  reason?: string
  stage?: 'reference' | 'generate' | 'response' | 'download' | 'validate' | 'storage'
  downloads?: number
  downloadStatus?: number
  firstDownloadFailure?: number | 'network'
  width?: number
  height?: number
  bytes?: number
}
export class ImageFailure extends CommerceError {
  readonly evidence?: Evidence
  constructor(code: ImageCode, evidence?: Evidence) {
    super(code, 422)
    this.evidence = evidence
  }
}
export function imageFailure(code: ImageCode): never {
  throw new ImageFailure(code)
}
export function connectionFailure(e: unknown) {
  return e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')
    ? 'image_timeout'
    : 'image_network'
}

// Never persist arbitrary messages: they can echo prompts, filenames, signed URLs or credentials.
function identifier(value: unknown, request = false) {
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value)
  if (!request && value === 'invalid_api_key') return value
  if (
    typeof value !== 'string' ||
    /(?:^|[._:-])(?:sk-|bearer|https?:|data:)|(?:authorization|password|api[_-]?key|secret|token[=:])/i.test(
      value,
    )
  )
    return
  return (request ? /^[a-zA-Z0-9_.:-]{1,128}$/ : /^[a-zA-Z0-9_.-]{1,64}$/).test(value) ? value : undefined
}
export function identifyResponse(reply: Response, e: Evidence) {
  e.http = reply.status
  e.request = identifier(
    reply.headers.get('x-oneapi-request-id') ??
      reply.headers.get('x-request-id') ??
      reply.headers.get('x-new-api-request-id'),
    true,
  )
}
export function rejectResponse(body: unknown, e: Evidence): never {
  const root = body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
  const row = root.error && typeof root.error === 'object' ? (root.error as Record<string, unknown>) : root
  const message = [row.message, root.message, root.error, typeof body === 'string' ? body : null]
    .filter((x) => typeof x === 'string')
    .join(' ')
    .slice(0, 4096)
  e.providerCode = identifier(row.code ?? root.code)
  e.providerType = identifier(row.type)
  e.request ??= identifier(
    row.request_id ?? root.request_id ?? /\brequest[ _-]?id[:= ]+([a-z0-9_.-]+)/i.exec(message)?.[1],
    true,
  )
  const param = row.param ?? row.parameter
  if (
    typeof param === 'string' &&
    /^(?:prompt|image|mask|size|model|n|quality|response_format)$/i.test(param)
  )
    e.field = param
  const hint = [e.providerCode, e.providerType, message].join(' ').toLowerCase().replace(/[_-]+/g, ' ')
  const reject = (code: ImageCode, reason: string): never => {
    e.reason = reason
    return imageFailure(code)
  }
  const moderationCode =
    /^(?:content_filter(?:ed)?|content_policy_violation|safety_violation|moderation_blocked|content_moderation_blocked|sensitive_content)$/i
  const explicit = [e.providerCode, e.providerType].some((x) => x && moderationCode.test(x))
  // Generic 400, invalid_request_error and "rejected" alone do not establish moderation.
  if (
    explicit ||
    /content policy violation|violates? (?:our |the )?(?:content |safety )?polic|moderation blocked|(?:blocked|rejected) (?:by|as a result of|due to) (?:the |our )?(?:moderation|safety|content filter)|safety violation|内容审核未通过|未通过.{0,6}审核|内容违规|违反.{0,6}政策|包含敏感内容|安全系统拒绝/.test(
      hint,
    )
  )
    return reject('image_policy', 'explicit_moderation')
  if (
    e.http === 402 ||
    /insufficient (?:quota|balance|funds|credit)|billing hard limit|余额不足|额度不足/.test(hint)
  )
    return reject('image_balance', 'quota')
  if (e.http === 401 || e.http === 403 || /invalid api key|unauthorized/.test(hint))
    return reject('image_access', 'authorization')
  if (e.http === 429 || /rate limit|too many requests|限流/.test(hint))
    return reject('image_busy', 'rate_limit')
  if (e.http === 408 || e.http === 504) return reject('image_timeout', 'provider_timeout')
  if ((e.http ?? 0) >= 500 || /service unavailable|upstream error|overloaded/.test(hint))
    return reject('image_service', 'upstream')
  if (e.http === 413) return reject('image_request_size', 'payload_too_large')
  if (
    e.field ||
    /invalid (?:param|size|image|value|argument)|unsupported (?:param|size|image|format)|missing (?:required |parameter)|参数错误|无效参数/.test(
      hint,
    )
  )
    return reject('image_parameter', 'invalid_parameter')
  return reject('image_rejected', 'unspecified_rejection')
}

// Private, per-attempt diagnostics are independent of paid job state.
// Only callers supply the object path and attempt identifiers.
export async function saveImageReport(
  bucket: { put(key: string, data: ArrayBuffer): Promise<unknown> },
  path: string,
  evidence: Evidence,
  started: number,
  code: string,
  shot?: number,
) {
  const record = { version: 1, started, ms: Date.now() - started, shot, code, ...evidence }
  try {
    await bucket.put(path, new TextEncoder().encode(JSON.stringify(record)).buffer)
  } catch {
    console.warn('Image report unavailable', code, evidence.stage)
  }
}
