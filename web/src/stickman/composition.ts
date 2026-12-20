// A director can describe a whole beat. The still renderer gets one camera at t=0.
export const openingDirections = [
  'Frame is a single camera exposure at the START of the window. Choose ONE place, one angle, one scale and a single instant. Put later events, other views, comparisons, flashbacks and camera changes only in motion.',
  'Describe a continuous environment and assign every visible actor one distinct physical position relative to a shared landmark. Use one stable key per person, once in cast. A repeated name, changed outfit or reaction is never a second person. Keep world to common materials, palette and lighting only.',
  'Never plan panels, split screens, inset portraits, repeated poses or a before/after layout. For a call show one end; keep the remote voice off camera. For mirrors, use an oblique angle with the face visible only once. Background extras, when essential, are small indistinct silhouettes.',
].join(' ')

// Only explicit layout / cut cues. Keep ordinary spatial directions such as
// "on the right", and avoid rewriting the user's script, motion or saved draft.
const nextView =
  /(?:下半屏|右半屏|下屏[：:]|右屏[：:]|下方画面|右侧画面|第[二三四2-9](?:格|幅画面|个画面)|(?:镜头)?切(?:换)?(?:到|至)|随后画面|转场至|(?:\b(?:bottom|right|second|next) (?:panel|half of the screen|frame|screen)|\bpanel (?:[2-9]|two)|\b(?:cut|switch|dissolve)s? to)\b)/iu
const layout =
  /(?:左右|上下|双|多|两|三|四|水平|垂直)?分屏(?:画面|构图|展示)?|画中画|拼贴画?|多宫格|[二两三四六九]宫格|(?:上半屏|左半屏|上屏[：:]|左屏[：:]|上方画面|左侧画面|第[一1](?:格|幅画面|个画面))|(?:\b(?:horizontal|vertical|two-way)\s+)?\b(?:split[- ]screen|diptych|triptych|collage|montage|storyboard|picture[- ]in[- ]picture|(?:left|top|first) (?:panel|half of the screen|frame|screen)|panel (?:1|one))\b/giu

export function openingView(text: string) {
  const cut = text.search(nextView)
  const first =
    cut > 0 && /[\p{L}\p{N}]/u.test(text.slice(0, cut).replace(layout, '')) ? text.slice(0, cut) : text
  return first
    .replace(layout, ' ')
    .replace(/^[\s，、：:;,；。-]+|[\s，、：:;,；-]+$/gu, '')
    .trim()
}

export function composition(world: string, frame: string, count: number) {
  const view = openingView(frame)
  const ambience = openingView(world)
    .split(/[。；;\n]|(?<=\.)\s+/u)
    .filter((part) => !/\bFigure \d+|\brole-\d+/i.test(part))
    .join('. ')
    .trim()
  const crowd =
    /人群|群众|路人|围观者|观众|行人|众人|\b(?:crowd|audience|passersby|bystanders|pedestrians)\b/iu.test(
      view,
    )
  const people = count
    ? [
        'Exactly ' +
          count +
          ' featured ' +
          (count === 1 ? 'person' : 'people') +
          '. Each listed identity appears once, in one pose. Repeated mentions always refer to the same body.',
        count > 1
          ? 'Stage them together at distinct positions around the same focal point, sharing ground, light and perspective.'
          : '',
        crowd
          ? 'Only anonymous distant silhouettes may appear behind them. Keep them visually distinct from the cast.'
          : 'Nobody else is visible.',
      ]
        .filter(Boolean)
        .join(' ')
    : 'Object or environment insert. No people, faces, reflections of people or human limbs.'
  return [
    'Draw one full-bleed vertical 9:16 still. One camera, one place, one instant, continuous background edge to edge.',
    people,
    view && 'Opening pose and setting only: ' + view,
    ambience && 'Palette and lighting only: ' + ambience,
    'Use only the opening state. Keep other angles, later events and alternative outfits out of view. Frame reflective surfaces obliquely so no face or body appears twice. No split screen, collage, borders, inset views, repeated poses or panels.',
  ]
    .filter(Boolean)
    .join('\n')
}
