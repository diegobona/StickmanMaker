import type catalog from './cast.json'
type Profile = typeof catalog.defaults.lead & Partial<Record<keyof typeof catalog.features, string>>
export function createFigure(
  context: CanvasRenderingContext2D,
  wardrobe: typeof catalog,
): {
  preview(profile: Profile): void
}
