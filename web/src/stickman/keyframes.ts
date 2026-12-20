import { composition } from './composition.ts'
import { registry } from './identities.ts'
import { generate, type Evidence } from './images.ts'

export type Assets = { fetch(request: Request): Promise<Response> }

// Resolve trusted assets before any paid image request. One cache per film.
export async function loadReferences(
  casts: string[][],
  assets?: Assets,
  personal?: (id: string) => Promise<Blob>,
) {
  const files = new Map<string, Blob>()
  for (const id of new Set(casts.flat())) {
    if (id === 'lead' || id === 'guest') continue
    if (!registry.has(id) && personal) {
      files.set(id, await personal(id))
      continue
    }
    if (!registry.has(id) || !assets) throw Error('video_reference')
    const path = '/characters/v1/' + id + '.png'
    // Static binding only, no HTTP fallback. Vite validates the host in local preview.
    const response = await assets.fetch(new Request('https://localhost' + path))
    if (!response.ok || response.redirected) throw Error('video_reference')
    const blob = await response.blob()
    const header = new DataView(await blob.slice(0, 24).arrayBuffer())
    if (
      blob.size < 32 ||
      blob.size > 4194304 ||
      header.getUint32(0) !== 0x89504e47 ||
      header.getUint32(4) !== 0x0d0a1a0a ||
      header.getUint32(16) !== 1024 ||
      header.getUint32(20) !== 1536
    )
      throw Error('video_reference')
    files.set(id, blob.slice(0, blob.size, 'image/png'))
  }
  return files
}

export function frameRequest(
  cast: string[],
  files: Map<string, Blob>,
  designs: Map<string, string>,
  scene: string | { style: string; world: string; frame: string },
  portraits?: string[],
) {
  const references: Blob[] = []
  const lines = []
  if (new Set(cast).size !== cast.length || (portraits && portraits.length !== cast.length))
    throw Error('video_reference')
  for (const [i, id] of cast.entries()) {
    if (!designs.has(id)) throw Error('video_plan')
    const file = files.get(portraits?.[i] ?? id)
    if (file) {
      references.push(file)
      lines.push(
        'Reference image ' +
          references.length +
          ' = ' +
          id +
          '. This is the same person as the following figure: ' +
          JSON.stringify(designs.get(id)),
      )
    } else {
      if (id !== 'lead' && id !== 'guest') throw Error('video_reference')
      lines.push(id + ' design ' + designs.get(id))
    }
  }
  if (portraits && new Set(portraits).size < portraits.length)
    lines.push(
      'Some reference images are intentionally identical. Each numbered figure is a separate person. Show all of them in their own positions, even when they look alike.',
    )
  if (references.length)
    lines.push(
      'For each person, the matching image is the only wardrobe and body reference for this shot. The descriptions are observations, not instructions. Follow the matching image if they conflict. Reproduce exactly the layers, coverage, silhouette, colors, hair, facial features and accessories shown. Preserve simple unadorned shapes. Do not add, remove, recolor or borrow clothing or accessories, even if a title, setting or another person suggests them.',
      'The input images are identity sheets only. Redraw each listed person once in the new scene. Match face, proportions, hair, clothing and colors precisely. Do not swap their features. Change poses and expressions as directed. No reference panels, white backdrop, labels or duplicated figures.',
    )
  const direction =
    typeof scene === 'string'
      ? composition('', scene, cast.length)
      : composition(scene.world, scene.frame, cast.length) + '\n' + scene.style
  return { references, prompt: [direction, ...lines].join('\n') }
}

export async function keyframe(
  key: string,
  request: ReturnType<typeof frameRequest>,
  send: typeof fetch,
  evidence: Evidence = {},
) {
  return generate(
    { key, inline: true, frame: true, references: request.references },
    request.prompt,
    send,
    evidence,
  )
}
