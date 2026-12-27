export const meadowWidth = 1440
export const meadowHeight = 660
const tau = 2 * Math.PI
const { sin, cos } = Math
const face = '#fffef5'
const mint = '#43dfb7'
const gold = '#ffbe39'
const sparks = [
  [50, 194],
  [265, 59],
  [88, 287],
  [1173, 63],
  [1362, 91],
  [1181, 275],
]

// Generate the same landscape for every mount and both palettes.
function makeScenery() {
  let seed = 12342
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const stars = Array.from({ length: 70 }, (_, i) => ({
    x: random() * 1470,
    y: random() * 377,
    radius: 0.4 + random() * 1.3,
    offset: i,
  })).filter(({ x }) => x <= 300 || x >= 1140)
  const trees = Array.from({ length: 65 }, (_, i) => {
    const x = random() * 345
    return { x: i % 2 ? x : meadowWidth - x, y: 457 + 50 * random(), scale: (38 + random() * 84) / 100 }
  })
  const bushes = Array.from({ length: 26 }, (_, i) => {
    const x = random() * 320
    return { x: i % 2 ? x : meadowWidth - x, y: 510 - random() * 28, radius: random() * 38 + 20 }
  })
  const grass = Array.from({ length: 128 }, (_, i) => {
    const x = random() * 350
    return {
      x: i % 2 ? meadowWidth - x : x,
      y: 528 + random() * 132,
      radius: 2 + random() * 12,
      angle: random() * 0.15 - 0.08,
    }
  })
  const beds = Array.from({ length: 2 }, (_, side) => ({
    side,
    leaves: Array.from({ length: 35 }, (_, i) => {
      const x = random() * 321
      const y = 654 + random() * 19
      const scale = ((125 - (80 * x) / 320) * (0.41 + random() * 0.89)) / 100
      return { x, y, scale, angle: random() * 1.96 - 0.9, color: i % 4 }
    }),
    flowers: Array.from({ length: 13 }, (_, i) => {
      const x = 9 + random() * 300
      const y = 565 + random() * 79
      return { x, y, stem: new Path2D(`M${x} ${y}q-6 13 3 37`), color: i % 3 === 0 ? '#ffdc67' : face }
    }),
  }))
  return { stars, trees, bushes, grass, beds }
}

type Paint = string | CanvasGradient

// Construct browser-only paths once, after hydration. Only the limbs, kite string
// and scarves need new curves as the characters move.
export function createMeadowArt(ctx: CanvasRenderingContext2D) {
  const scene = makeScenery()
  const shapes = {
    spark: new Path2D('M0 -13Q1 -2 10 0Q1 1 0 13Q-1 2 -10 0Q-2 -2 0 -13'),
    cloud: new Path2D(
      'M0 0C12 -13 31 -9 39 -14C42 -24 52 -29 66 -24C72 -53 118 -57 129 -22Q151 -29 163 -8Q181 -10 195 1Z',
    ),
    cloudLines: new Path2D('M14 10H49M62 10H77M110 11H192'),
    moon: new Path2D('M18 -48A51 51 0 1 0 49 14A47 47 0 0 1 18 -48'),
    ray: new Path2D('M0 -61V-68'),
    ridge: new Path2D(
      'M-5 337Q32 315 89 343L270 405L446 366L928 440L1167 342Q1210 322 1256 344Q1323 362 1450 298V670H-5Z',
    ),
    hills: new Path2D('M-10 408Q90 437 178 414T425 397L948 483Q1102 364 1279 396Q1356 410 1450 365V680H-10Z'),
    woods: new Path2D('M-10 445Q99 432 260 493L1004 480Q1212 500 1450 424V670H-10Z'),
    pine: new Path2D(
      'M-2 0V-18L-17 -17L-9 -39L-15 -38L-7 -58L-11 -55L0 -100L11 -55L7 -57L16 -33L10 -35L19 -14L2 -18V0Z',
    ),
    bird: new Path2D('M-10 -4Q-3 -4 0 2Q4 -4 12 -4'),
    bank: new Path2D('M-5 513Q116 487 271 525Q529 580 740 540Q1178 508 1450 494V670H-5Z'),
    grass: new Path2D('M-20 515Q210 534 382 571Q1085 582 1460 488V665H-20Z'),
    meadow: new Path2D('M-8 594Q151 527 412 613Q892 697 1462 547L1455 666H-8Z'),
    star: new Path2D(
      'M-8 -44Q-2 -58 6 -45L18 -22L46 -18Q59 -15 48 -4L29 14L34 39Q36 53 23 46L0 33L-26 46Q-39 50 -35 35L-30 11L-49 -7Q-57 -18 -44 -20L-18 -23Z',
    ),
    starFace: new Path2D(
      'M-8 -44Q-2 -55 4 -44L15 -20L42 -16Q50 -15 44 -10L22 9L27 36Q28 40 21 36L0 24L-27 39Q-34 42 -32 35L-26 10L-47 -9Q-54 -17 -39 -18L-16 -20Z',
    ),
    shine: new Path2D('M-43 -12L-20 -15M-13 -20L-3 -39'),
    starSmile: new Path2D('M-7 9Q-1 15 4 9'),
    shoe: new Path2D('M-7 0Q-11 -19 2 -16L10 -12Q22 -15 22 0Z'),
    sole: new Path2D('M-4 -3L18 -3'),
    shadow: new Path2D('M-37 6Q-26 39 6 34Q-30 49 -37 6'),
    smile: new Path2D('M9 6Q15 17 24 5'),
    knot: new Path2D('M-17 -6Q-8 -10 14 -5L20 8Q-2 17 -21 9Z'),
    handle: new Path2D('M0 -9V9'),
    grip: new Path2D('M0 -4V4'),
    scope: new Path2D('M-108 -17L-14 -8L-12 7L-108 15Z'),
    band: new Path2D('M-88 -14L-64 -13L-64 11L-88 14Z'),
    rim: new Path2D('M-113 -19V17'),
    glint: new Path2D('M-108 -15V14'),
    lens: new Path2D('M-14 -10V8'),
    reflection: new Path2D('M-58 -6L-24 -3'),
    leaf: new Path2D('M0 0Q-36 -56 0 -100Q30 -51 0 0'),
    vein: new Path2D('M0 1Q-1 -41 0 -74'),
  }

  function gradient(start: number, end: number, ...colors: string[]) {
    const fill = ctx.createLinearGradient(0, start, 0, end)
    colors.forEach((color, i) => {
      fill.addColorStop(i / (colors.length - 1), color)
    })
    return fill
  }

  const skyDay = gradient(0, 580, '#ddf7f3', '#f0fbf5', '#fff4ce', '#ffde91')
  const skyNight = gradient(0, 615, '#0a202d', '#163c4a', '#30717e', '#efac72')
  const grassDay = gradient(530, 660, '#a2d997', '#62b694')
  const grassNight = gradient(530, 660, '#3d9185', '#144c53')
  const leafDay = ['#267e71', '#3e9f81', '#76c77e', '#0c615b']
  const leafNight = ['#13525b', '#168377', '#259987', '#113946']
  const sun = gradient(100, 190, '#ffe07c', '#ffcb4c')
  const halo = ctx.createRadialGradient(1264, 131, 38, 1264, 131, 160)
  halo.addColorStop(0, '#ffe6a35c')
  halo.addColorStop(1, '#ffcb6000')
  const starGlow = ctx.createRadialGradient(0, 0, 22, 0, 0, 112)
  starGlow.addColorStop(0, '#ffd44388')
  starGlow.addColorStop(1, '#fff37400')

  function path(shape: Path2D | string, fill: Paint | null, stroke?: string, width = 1) {
    const outline = typeof shape === 'string' ? new Path2D(shape) : shape
    if (fill) {
      ctx.fillStyle = fill
      ctx.fill(outline)
    }
    if (stroke) {
      ctx.lineWidth = width
      ctx.strokeStyle = stroke
      ctx.stroke(outline)
    }
  }

  function line(shape: Path2D | string, stroke: string, width = 3) {
    path(shape, null, stroke, width)
  }

  function dot(
    x: number,
    y: number,
    radius: number,
    fill: Paint,
    ry = radius,
    angle = 0,
    stroke?: string,
    width = 1,
  ) {
    ctx.beginPath()
    ctx.ellipse(x, y, radius, ry, angle, 0, tau)
    ctx.fillStyle = fill
    ctx.fill()
    if (stroke) {
      ctx.lineWidth = width
      ctx.strokeStyle = stroke
      ctx.stroke()
    }
  }

  function group(x: number, y: number, angle: number, draw: () => void, scaleX = 1, scaleY = scaleX) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.scale(scaleX, scaleY)
    draw()
    ctx.restore()
  }

  function spark(x: number, y: number, scale: number, color: string) {
    group(x, y, 0, () => path(shapes.spark, color), scale)
  }

  function sky(dark: boolean, phase: number) {
    const chalk = dark ? '#cbf9f0' : '#ffffff'
    ctx.fillStyle = dark ? skyNight : skyDay
    ctx.fillRect(0, 0, meadowWidth, meadowHeight)
    if (dark) {
      for (const { x, y, radius, offset } of scene.stars) {
        dot(x, y, radius, `rgba(234,255,243,${0.65 + 0.3 * cos(phase * 2 + offset)})`)
      }
    }
    dot(1264, 131, 160, halo)
    if (dark) {
      group(1264, 131, -0.26, () => path(shapes.moon, '#fff1be'))
    } else {
      dot(1264, 131, 49, sun)
      for (let i = 0; i < 9; i++) {
        group(1264, 131, (i * tau) / 9, () => line(shapes.ray, '#ffcd57'))
      }
    }
    function cloud(x: number, y: number, scale: number, alpha: number) {
      group(
        x,
        y,
        0,
        () => {
          ctx.globalAlpha = alpha
          path(shapes.cloud, chalk)
          line(shapes.cloudLines, chalk)
        },
        scale,
      )
    }
    cloud(-46 + 18 * sin(phase), 108, 1.2, dark ? 0.09 : 0.76)
    cloud(177 + 22 * cos(phase), 298, 0.51, dark ? 0.09 : 0.9)
    cloud(1180 + 16 * cos(phase), 188, 0.8, dark ? 0.1 : 0.91)
    cloud(1327 + 22 * sin(phase), 273, 1.2, dark ? 0.08 : 0.88)
    cloud(-109 + 24 * cos(phase), 314, 1, dark ? 0.1 : 0.6)
  }

  function landscape(dark: boolean, phase: number) {
    path(shapes.ridge, dark ? '#386675' : '#beded0')
    path(shapes.hills, dark ? '#28596b' : '#9bcfbd')
    path(shapes.woods, dark ? '#21475b' : '#6ebbaa')
    for (const { x, y, scale } of scene.trees) {
      group(x, y, 0, () => path(shapes.pine, dark ? '#244b60' : '#67ac9d'), scale)
    }
    for (let i = 0; i < 3; i++) {
      const x = 1047 + 65 * i + 19 * sin(phase)
      const y = 193 - 23 * i + 5 * cos(phase * 2 + i)
      group(x, y, -0.21, () => line(shapes.bird, dark ? '#9adbd0' : '#659a92', 2.35), 0.74 + i * 0.15)
    }
    for (const { x, y, radius } of scene.bushes) {
      dot(x, y, radius, dark ? '#17515a' : '#479c88')
    }
    path(shapes.bank, dark ? '#277373' : '#addfa4')
    path(shapes.grass, dark ? grassNight : grassDay)
    path(shapes.meadow, dark ? '#215f5f' : '#6ebd93')
    for (const { x, y, radius, angle } of scene.grass) {
      dot(x, y, radius, dark ? '#b6e79755' : '#e3efac80', 1.5, angle)
    }
  }

  function foreground(dark: boolean, phase: number) {
    const palette = dark ? leafNight : leafDay
    for (const { side, leaves, flowers } of scene.beds) {
      group(
        side * meadowWidth,
        0,
        0,
        () => {
          for (const { x, y, angle, scale, color } of leaves) {
            group(
              x,
              y,
              angle + 0.07 * sin(2 * phase + x),
              () => {
                path(shapes.leaf, palette[color])
                line(shapes.vein, '#f7ffce52', 1.7)
              },
              scale,
            )
          }
          for (const { x, y, stem, color } of flowers) {
            line(stem, dark ? '#3a9881' : '#267453', 1.8)
            for (let i = 0; i < 5; i++) {
              const angle = (i * tau) / 5
              dot(x + cos(angle) * 5, y + sin(angle) * 5, 3.8, color)
            }
            dot(x, y, 3.3, '#ffac28')
          }
        },
        side ? -1 : 1,
        1,
      )
    }
  }

  function characters(dark: boolean, phase: number) {
    const ink = dark ? '#0c2035' : '#142f3b'
    const ropeX = 242 + 5 * sin(2 * phase)
    const ropeY = 366 - 8 * cos(2 * phase)
    const starX = 183 + 54 * sin(phase + 0.55)
    const starY = 155 + 33 * sin(2 * phase - 0.18)
    line(
      `M${ropeX} ${ropeY}Q${110 + 60 * cos(phase)} 260 ${starX} ${starY}`,
      dark ? '#bde6da' : '#2c6762',
      1.9,
    )
    group(starX, starY, 0.2 + 0.28 * sin(phase), () => {
      dot(0, 0, 112, starGlow)
      path(shapes.star, '#ffae22', ink, 4.8)
      path(shapes.starFace, '#ffda47')
      line(shapes.shine, '#fff8ae', 4)
      dot(-11, 0, 2.9, ink, 4.6)
      dot(7, 0, 2.9, ink, 4.6)
      line(shapes.starSmile, ink, 2.5)
      spark(60, -31, 1.03 + 0.18 * cos(phase * 3), gold)
      spark(64, 20, 0.64, face)
      spark(-56, 45, 0.69, gold)
      spark(-67, -33, 0.51, face)
    })
    const tint = dark ? '#98dcee' : '#3dbaa3'
    sparks.forEach(([x, y], i) => {
      spark(x, y, 0.6 + 0.3 * sin(2 * phase + i), i % 2 ? tint : '#ffbe41')
    })

    function shoe(x: number, y: number) {
      group(x, y, 0, () => {
        path(shapes.shoe, ink, ink, 3)
        line(shapes.sole, face, 2.7)
      })
    }

    function head(x: number, y: number, angle: number, mirror = false) {
      group(
        x,
        y,
        angle,
        () => {
          dot(0, 0, 42, face, 42, 0, ink, 6.4)
          path(shapes.shadow, '#d0f5e6')
          const blink = cos(3 * phase + (mirror ? 1 : 2)) > 0.993 ? 0.95 : 6.6
          dot(2, -7, 3.65, ink, blink)
          dot(24, -7, 3.65, ink, blink)
          dot(-7, 6, 6.6, '#ffb39a', 3.3)
          line(shapes.smile, ink, 3.8)
        },
        mirror ? -1 : 1,
        1,
      )
    }

    function scarf(x: number, y: number, direction: number, color: string, shade: string) {
      group(
        x,
        y,
        0,
        () => {
          const d = 5 * sin(3 * phase)
          const h = 10 * cos(2 * phase)
          path(
            `M4 2Q-31 ${-21 + d} -61 ${-16 + d}Q-90 ${-13 + h} -122 ${-28 + h}
          L-111 ${-9 + h}L-124 ${2 + h}Q-86 ${12 + h} -56 ${2 + d}Q-25 ${-3 + d} -1 14Z`,
            color,
            ink,
            3.6,
          )
          path(
            `M0 7Q-42 ${d - 3} -59 ${d + 19}Q-69 ${d + 32} -101 ${h + 30}
          L-90 ${h + 18}L-99 ${h + 10}Q-82 ${h + 20} -64 ${d + 4}Q-40 ${d - 18} 0 7`,
            shade,
            ink,
            3.5,
          )
          path(shapes.knot, color, ink, 4)
        },
        direction,
        1,
      )
    }

    dot(157, 536, 94, '#0b3d453b', 8)
    dot(1260, 526, 89, '#0b3d453b', 8)

    // Keep the kite string attached to the runner's hand.
    const x = 159 + 4 * sin(2 * phase)
    const y = 404 + 3 * cos(2 * phase)
    line(`M${x} ${y}Q144 443 143 461Q129 498 90 527M143 461L194 486L206 526`, ink, 13)
    shoe(88, 535)
    shoe(206, 536)
    line(`M${x} ${y}Q123 403 112 446M${x} ${y}Q210 426 ${ropeX} ${ropeY}`, ink, 10.4)
    dot(112, 446, 7, ink)
    dot(ropeX, ropeY, 7, ink)
    head(x + 1, y - 46, -0.28 + 0.07 * cos(phase))
    scarf(x, y, 1, mint, '#0caa94')
    group(ropeX, ropeY, -0.26, () => {
      line(shapes.handle, ink, 7)
      line(shapes.grip, mint, 6)
    })

    // The observer tracks the kite through the telescope.
    const eyeX = 1269 + 3 * sin(phase)
    const eyeY = 346 + 4 * cos(phase * 2)
    const angle = Math.atan2(eyeY - starY, eyeX - starX)
    line(`M${eyeX + 5} ${eyeY + 41}L1285 452L1238 517M1285 452Q1310 472 1319 515`, ink, 13)
    group(1239, 525, 0, () => shoe(0, 0), -1, 1)
    shoe(1318, 525)
    line(`M${eyeX} ${eyeY + 52}Q1224 430 1185 ${eyeY - 12}`, ink, 10)
    head(eyeX, eyeY, 0.12 + 0.07 * cos(phase), true)
    scarf(eyeX + 6, eyeY + 45, -1, '#ffd554', '#eb8f21')
    group(eyeX - 16, eyeY - 8, angle, () => {
      path(shapes.scope, '#26b8aa', ink, 5)
      path(shapes.band, '#ffcc59', ink, 4)
      line(shapes.rim, ink, 11)
      line(shapes.glint, mint, 5)
      line(shapes.lens, ink, 8)
      line(shapes.reflection, face, 2.5)
    })
    const handY = eyeY - 8 - 36 * sin(angle)
    line(`M${eyeX + 6} ${eyeY + 57}Q1287 446 ${eyeX - 61} ${handY}`, ink, 11)
    dot(eyeX - 61, handY, 7.5, ink)
  }

  return function draw(dark: boolean, seconds: number) {
    const phase = (seconds * tau) / 10
    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    sky(dark, phase)
    landscape(dark, phase)
    characters(dark, phase)
    foreground(dark, phase)
    ctx.restore()
  }
}
