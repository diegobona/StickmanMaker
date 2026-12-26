// Count Unicode code points like Python len(). Editor offsets remain UTF-16.
export const ideaLimit = 2000
export const backgroundLimit = 1200
export const fastScriptLimit = 8000
export const characterCount = (text: string) => Array.from(text).length
export const withinLimit = (text: unknown, max: number): text is string =>
  typeof text === 'string' && text.length <= 2 * max && characterCount(text) <= max

export const draftReasons = [
  'script_too_long', 'background_too_long', 'language', 'filtered', 'length', 'reasoning',
  'timeout', 'rate', 'provider', 'empty', 'interrupted', 'format', 'service', 'unknown',
] as const
export type DraftFailure = { reason: typeof draftReasons[number]; actual?: number }

// The provider receipt can contain private metadata. Only pass safe diagnostics.
export function draftFailure(value: unknown): DraftFailure {
  const data = value as Partial<DraftFailure> | null
  const reason = draftReasons.find(r => r === data?.reason) ?? 'unknown'
  if ((reason === 'script_too_long' || reason === 'background_too_long') &&
      typeof data?.actual === 'number' && Number.isSafeInteger(data.actual) && data.actual > 0)
    return { reason, actual: data.actual }
  return { reason }
}
