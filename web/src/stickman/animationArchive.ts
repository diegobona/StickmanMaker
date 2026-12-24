// Storage boundary for a trusted orchestrator. Only the authenticated server
// supplies owner and job. The renderer never receives a bucket binding.
type BlobInfo = { size: number; etag: string }
type Stored = BlobInfo & { body: ReadableStream<Uint8Array>; json(): Promise<unknown> }
export interface ArchiveBucket {
  head(key: string): Promise<BlobInfo | null>
  get(key: string, options?: { range: { offset: number; length: number } }): Promise<Stored | null>
  put(
    key: string,
    data: string | ReadableStream<Uint8Array>,
    options: {
      onlyIf: { etagMatches: string } | { etagDoesNotMatch: '*' }
      sha256?: string
    },
  ): Promise<BlobInfo | null>
}

type Artifact = { sha: string; bytes: number }
export type Progress = Artifact & {
  phase: 'paused' | 'delivered'
  job: string
  attempt: number
}
export type Snapshot = Progress & { etag: string }

const missing = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'private, no-store' } })
const valid = (p: Progress) =>
  /^[a-f0-9]{64}$/.test(p.sha) &&
  Number.isSafeInteger(p.bytes) &&
  p.bytes > 0 &&
  Number.isSafeInteger(p.attempt) &&
  p.attempt >= 0 &&
  (p.phase === 'paused' || p.phase === 'delivered') &&
  /^[\w-]{1,128}$/.test(p.job)

function rangeFor(header: string, size: number) {
  const parts = /^bytes=(\d*)-(\d*)$/i.exec(header.trim())
  if (!parts || !(parts[1] || parts[2])) return null
  const start = parts[1] ? Number(parts[1]) : Math.max(0, size - Number(parts[2]))
  const end = parts[1] && parts[2] ? Math.min(size - 1, Number(parts[2])) : size - 1
  if (start > end || !Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return null
  return { offset: start, length: end - start + 1 }
}

export async function animationArchive(bucket: ArchiveBucket, owner: string, task: string) {
  if (!owner || !/^[\w-]{1,128}$/.test(task)) throw new Error('Invalid animation identity')
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(owner))
  const prefix =
    'animation/v1/' +
    Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, '0')).join('') +
    '/' +
    task
  const pointer = prefix + '/state.json'
  const key = (p: Progress) => prefix + '/' + p.phase + '/' + p.sha

  async function read(): Promise<Snapshot | null> {
    const state = await bucket.get(pointer)
    if (!state) return null
    const p = (await state.json()) as Progress
    if (!valid(p)) throw new Error('Invalid animation state')
    return { ...p, etag: state.etag }
  }

  // Write immutable data first. A truncated stream, a digest mismatch or
  // a losing concurrent writer must never move the visible pointer.
  async function commit(previous: Snapshot | null, next: Progress, data: ReadableStream<Uint8Array>) {
    if (
      !valid(next) ||
      previous?.phase === 'delivered' ||
      (previous && (previous.job !== next.job || next.attempt <= previous.attempt))
    )
      throw new Error('Invalid animation transition')
    const file =
      (await bucket.put(key(next), data, {
        sha256: next.sha,
        onlyIf: { etagDoesNotMatch: '*' },
      })) ?? (await bucket.head(key(next)))
    if (file?.size !== next.bytes) throw new Error('Incomplete animation artifact')
    const { phase, job, attempt, bytes, sha } = next
    const state = { phase, job, attempt, bytes, sha }
    const written = await bucket.put(pointer, JSON.stringify(state), {
      onlyIf: previous ? { etagMatches: previous.etag } : { etagDoesNotMatch: '*' },
    })
    if (written) return { ...state, etag: written.etag }
    const winner = await read()
    if (
      winner &&
      winner.job === job &&
      winner.sha === sha &&
      winner.phase === phase &&
      winner.attempt === attempt &&
      winner.bytes === bytes
    )
      return winner
    throw new Error('Stale animation state')
  }

  async function restore(offset: number, limit: number) {
    const p = await read()
    if (
      p?.phase !== 'paused' ||
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      offset >= p.bytes ||
      !Number.isSafeInteger(limit) ||
      limit < 1
    )
      throw new Error('No checkpoint')
    const length = Math.min(limit, p.bytes - offset)
    const part = await bucket.get(key(p), { range: { offset, length } })
    if (!part || part.size !== p.bytes) throw new Error('Missing checkpoint')
    return { state: p, body: part.body, length }
  }

  async function download(request: Request) {
    if (!['GET', 'HEAD'].includes(request.method))
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } })
    const p = await read()
    if (p?.phase !== 'delivered') return missing()
    const etag = '"' + p.sha + '"'
    const headers = new Headers({
      'Accept-Ranges': 'bytes',
      ETag: etag,
      'Content-Type': 'video/mp4',
      'Content-Disposition': 'attachment; filename="animation.mp4"',
      'Cache-Control': 'private, no-store, no-transform',
    })
    const requested = request.headers.get('Range')
    const condition = request.headers.get('If-Range')
    const partial = request.method === 'GET' && requested !== null && (!condition || condition === etag)
    const range = partial ? rangeFor(requested, p.bytes) : null
    if (partial && !range) {
      headers.set('Content-Range', 'bytes */' + p.bytes)
      return new Response(null, { status: 416, headers })
    }
    if (range)
      headers.set(
        'Content-Range',
        'bytes ' + range.offset + '-' + (range.offset + range.length - 1) + '/' + p.bytes,
      )
    headers.set('Content-Length', String(range?.length ?? p.bytes))
    if (request.method === 'HEAD') {
      return (await bucket.head(key(p)))?.size === p.bytes ? new Response(null, { headers }) : missing()
    }
    const movie = await bucket.get(key(p), range ? { range } : undefined)
    if (!movie || movie.size !== p.bytes) return missing()
    return new Response(movie.body, { status: range ? 206 : 200, headers })
  }
  return { read, commit, restore, download }
}
