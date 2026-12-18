// Private local experiment only. Neither the public app nor the render container
// receives provider credentials. The caller supplies an isolated job directory.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseEnv } from 'node:util'
import { createHash } from 'node:crypto'
import {descriptions,endpoint,model,size,valid,generate} from '../src/stickman/images.ts'

export async function settings() {
  const vars = parseEnv(await readFile(new URL('../.dev.vars', import.meta.url), 'utf8'))
  return {
    enabled: vars.STICKMAN_IMAGE_ENABLED === 'true',
    base: vars.STICKMAN_IMAGE_BASE_URL,
    model: vars.STICKMAN_IMAGE_MODEL,
    size: vars.STICKMAN_IMAGE_SIZE,
    key: vars.STICKMAN_IMAGE_API_KEY,
  }
}

export async function backgroundPilot(dir, cfg, { send = fetch, approved = new Map(), budget = 0 } = {}) {
  const ids = JSON.parse(await readFile(join(dir, 'background-plan.json'), 'utf8'))
  if (!Array.isArray(ids) || ids.some((x) => !descriptions.has(x))) throw Error('invalid backdrop id')
  if (cfg.base !== endpoint || cfg.model !== model || cfg.size !== size)
    throw Error('unexpected image configuration')
  if (!Number.isInteger(budget) || budget < 0 || budget > 6) throw Error('invalid budget')
  const out = join(dir, 'backgrounds')
  await mkdir(out, { recursive: true })
  const result = []
  for (const id of new Set(ids)) {
    const prompt = descriptions.get(id)
    const key = createHash('sha256')
      .update(JSON.stringify([model, size, prompt]))
      .digest('hex')
    const file = join(out, id + '.img')
    const prior = await readFile(file).catch(() => null)
    if (prior && valid(prior)) {
      result.push({ id, status: 'reused' })
      continue
    }
    const cached = approved.get(key)
    if (cached && valid(cached)) {
      await writeFile(file, cached)
      result.push({ id, status: 'approved-cache' })
      continue
    }
    if (!cfg.enabled || !cfg.key || !budget) {
      result.push({ id, status: 'disabled' })
      continue
    }
    // Reserve before sending. A timeout, crash, or restart never refunds a slot.
    let slot = 0
    for (let i = 1; i <= budget; i++) {
      try {
        await writeFile(join(out, 'attempt-' + i), key, { flag: 'wx' })
        slot = i
        break
      } catch (error) {
        if (error.code !== 'EEXIST') throw error
      }
    }
    if (!slot) {
      result.push({ id, status: 'limit' })
      continue
    }
    try {
      const data = await generate(cfg, prompt, send)
      if (!valid(data)) throw Error('invalid image')
      await writeFile(file, data)
      result.push({ id, status: 'received', slot, key })
    } catch (error) {
      result.push({
        id,
        status: error.message === 'unverified_origin' ? 'unverified-host' : 'fallback',
        slot,
      })
    }
  }
  return result
}
