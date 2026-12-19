import catalog from '../../renderer/story/cast.json' with { type: 'json' }
import { scopeGuard, type AccountContext } from '../commerce/accounts.ts'
import { sql, CommerceError, type Database } from '../commerce/db.ts'

export type Feature = keyof typeof catalog.features
export type Character = typeof catalog.defaults.lead & Partial<Record<Feature, string>>
export type Cast = Omit<typeof catalog.defaults, 'lead' | 'guest'> & {
  lead: Character
  guest: Character
  guestVoice?: string
}
export type CastVersion = { version: number; spec: Cast }
export const initial = { version: 1, spec: catalog.defaults }

export function character(c: Character): Character {
  if (
    !catalog.hats.includes(c?.hat) ||
    typeof c.color !== 'string' ||
    !Object.hasOwn(catalog.palettes, c.color) ||
    typeof c.glasses !== 'boolean'
  )
    throw new CommerceError('invalid_character')
  const result: Character = { hat: c.hat, color: c.color, glasses: c.glasses }
  for (const [key, value] of Object.entries(c)) {
    if (Object.hasOwn(result, key)) continue
    const field = key as Feature
    if (
      !Object.hasOwn(catalog.features, key) ||
      typeof value !== 'string' ||
      !Object.hasOwn(catalog.features[field], value)
    )
      throw new CommerceError('invalid_character')
    result[field] = value
  }
  return result
}

function validate(spec: Cast): Cast {
  if (
    typeof spec?.voice !== 'string' ||
    !Object.hasOwn(catalog.voices, spec.voice) ||
    (spec.guestVoice !== undefined &&
      (typeof spec.guestVoice !== 'string' ||
        !Object.hasOwn(catalog.voices, spec.guestVoice) ||
        spec.guestVoice === spec.voice)) ||
    typeof spec.dialogue !== 'boolean'
  )
    throw new CommerceError('invalid_character')
  return {
    lead: character(spec.lead),
    guest: character(spec.guest),
    voice: spec.voice,
    ...(spec.guestVoice ? { guestVoice: spec.guestVoice } : {}),
    dialogue: spec.dialogue,
  }
}

type Row = { version: number; spec: string }
export function fromRow(row: Row): CastVersion {
  const spec = JSON.parse(row.spec)
  // Original v1 jobs stored only a preset. Keep that identity for retries.
  if (row.version === 1 && spec?.preset === 'red-cap') return initial
  return { version: row.version, spec: validate(spec) }
}
export async function latestCast(db: Database, owner: string) {
  const row = await sql(
    db,
    "SELECT version,spec FROM sm_characters WHERE account_id=? AND id='default' ORDER BY version DESC LIMIT 1",
    owner,
  ).first<Row>()
  return row ? fromRow(row) : initial
}

export async function saveCast(db: Database, scope: AccountContext, request: Request) {
  if (
    !request.headers.get('content-type')?.startsWith('application/json') ||
    !(Number(request.headers.get('content-length')) <= 4096)
  )
    throw new CommerceError('invalid_character')
  const body = await request.text()
  if (body.length > 4096) throw new CommerceError('invalid_character')
  const data = JSON.parse(body) as CastVersion
  if (!Number.isSafeInteger(data?.version) || data.version < 1) throw new CommerceError('invalid_character')
  const spec = validate(data.spec)
  const guard = scopeGuard(scope)
  const owner = scope.accountId
  // Compare and append inside one D1 transaction, including the implicit initial version.
  const [, saved] = await db.batch([
    sql(
      db,
      "INSERT OR IGNORE INTO sm_characters SELECT ?, 'default', 1, ? WHERE " + guard.condition,
      owner,
      JSON.stringify(initial.spec),
      ...guard.values,
    ),
    sql(
      db,
      `INSERT INTO sm_characters SELECT ?, 'default', ?, ? WHERE
      (SELECT max(version) FROM sm_characters WHERE account_id=? AND id='default')=? AND ${guard.condition}
      RETURNING version`,
      owner,
      data.version + 1,
      JSON.stringify(spec),
      owner,
      data.version,
      ...guard.values,
    ),
  ])
  if (!(saved as { results: unknown[] }).results.length) throw new CommerceError('character_conflict', 409)
  return { version: data.version + 1, spec }
}
