// One vector painter for the editor, full stage, gait rig and still portraits.
// Coordinates are local to the actor. Never move the IK or contact anchors.
const { sin, abs, min, max, PI, atan2 } = Math
const ink = '#172035',
  white = '#fffdf3',
  cream = '#fff2d7',
  lemon = '#ffda55',
  pink = '#fb8b91'
const outfits = {
  regular: [1, 1, 1],
  slender: [0.78, 0.73, 0.83],
  athletic: [1.33, 0.94, 1.26],
  round: [1.12, 1.4, 1.15],
}
const point = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]
export const idlePose = () => [
  [0, -264],
  [0, -126],
  [0, -213],
  [-34, -170],
  [-44, -120],
  [34, -169],
  [41, -119],
  [-15, -64],
  [-24, 0],
  [14, -63],
  [25, 0],
]
export const portraitFace = {
  look: 0.19,
  down: 0,
  brow: 0,
  blink: false,
  smile: 0.9,
  open: 0,
  wide: 0,
  joy: 0,
  lift: 0,
  tilt: 0,
}
// Reduce a child's torso and standing leg span before sampling. Preserve
// wrist targets and ground contacts. A seated pelvis stays on the seat.
export function fitPose(p, j, opt = {}) {
  if (p.age !== 'child' || opt.fitted || opt.covered || opt.inverted) return j
  const [, hip, neck] = j
  const ground = max(j[8][1], j[10][1])
  const drop = opt.seated ? 0 : min(34, max(0, (ground - hip[1] - 88) * 0.87))
  const dx = 0.18 * (hip[0] - neck[0])
  const dy = drop + 0.18 * (hip[1] - neck[1])
  const offset = (k, x, y) => [j[k][0] + x, j[k][1] + y]
  const result = j.slice()
  result[1] = offset(1, 0, drop)
  result[2] = offset(2, dx, dy)
  result[0] = offset(0, dx, dy - 3)
  if (opt.freeArms) {
    for (const k of [3, 4, 5, 6]) {
      const [x, y] = point(neck, j[k], 0.85)
      result[k] = [x + dx, y + dy]
    }
  } else for (const k of [3, 5]) result[k] = offset(k, 0.5 * dx, 0.5 * dy)
  for (const k of [7, 9]) result[k] = offset(k, 0, drop * 0.5)
  return result
}
export function crown(role) {
  const fixed = { cap: 62, beanie: 73, helmet: 67, toque: 89, crown: 86 }
  const hair = { crop: 66, sweep: 55, curls: 64, bob: 56, pony: 55, bun: 78 }[role.hair] || 48
  return (fixed[role.hat] || hair) * (role.age === 'child' ? 1.09 : 1)
}

export function createFigure(c, wardrobe) {
  function layer(x, y, a, z, draw) {
    c.save()
    c.translate(x, y)
    if (a) c.rotate(a)
    c.scale(z, z)
    draw()
    c.restore()
  }
  function fade(v, draw) {
    if (v <= 0) return
    c.save()
    c.globalAlpha *= min(v, 1)
    draw()
    c.restore()
  }
  function paint(f, b, w) {
    if (f) {
      c.fillStyle = f
      c.fill()
    }
    if (b && w) {
      c.strokeStyle = b
      c.lineWidth = w
      c.stroke()
    }
  }
  function path(p, f, b = ink, w = 3, close = true) {
    c.beginPath()
    c.moveTo(p[0], p[1])
    for (let k = 2; k < p.length; ) {
      const x = p[k++]
      if (x === 'q') {
        c.quadraticCurveTo(p[k], p[k + 1], p[k + 2], p[k + 3])
        k += 4
      } else if (x === 'c') {
        c.bezierCurveTo(p[k], p[k + 1], p[k + 2], p[k + 3], p[k + 4], p[k + 5])
        k += 6
      } else c.lineTo(x, p[k++])
    }
    if (close) c.closePath()
    paint(f, b, w)
  }
  function line(p, w = 3, b = ink) {
    path(p, null, b, w, false)
  }
  function rect(x, y, w, h, f, b = null, l = 0, r = 0) {
    c.beginPath()
    c.roundRect(x, y, w, h, r)
    paint(f, b, l)
  }
  function circ(x, y, r, f, b = null, l = 0, ry = r, a = 0) {
    c.beginPath()
    c.ellipse(x, y, r, ry, a, 0, 2 * PI)
    paint(f, b, l)
  }
  function spark(x, y, r, f, a = 0) {
    layer(x, y, a, r / 12, () =>
      path(
        [-11, 0, 'q', -2, -1, -0.3, -14, 'q', 2, -1, 11, 0, 'q', 1, 1, 0, 14, 'q', -1, 1, -11, 0],
        f,
        ink,
        1.8,
      ),
    )
  }
  function hairPalette(p) {
    const key = !p.hairColor || p.hairColor === 'auto' ? (p.age === 'senior' ? 'silver' : 'ink') : p.hairColor
    return wardrobe.hairColors[key]
  }
  function hairBack(p, hat, t, tilt, col) {
    const [base, light] = hairPalette(p)
    const covered = hat && hat !== 'none' && hat !== 'plain'
    if (p.hair === 'bob') {
      path([-48, -12, 'q', -4, -89, 47, -15, 52, 45, 'q', -4, 62, -55, 43, -51, 32], base, ink, 4)
      line([-44, 15, -47, 34], 3, light)
    }
    if (p.hair === 'pony' || p.hair === 'bun') {
      const bun = p.hair === 'bun',
        side = covered || !bun
      const x = side ? -43 : -18,
        y = side ? (covered ? -6 : -24) : -49
      layer(x, y, -0.4 * tilt + 0.047 * sin(4 * t), 1, () => {
        if (bun) {
          circ(-3, -7, 20, base, ink, 4)
          line([-17, -11, 'q', -14, -22, -3, -20], 3, light)
          line([-14, 8, 10, 6], 5, col)
        } else {
          path(
            [4, -3, 'c', -45, -34, -26, 38, -48, 38, 'q', -18, 54, -10, 20, 'q', -8, 9, 6, 9],
            base,
            ink,
            4,
          )
          line([-23, 10, 'q', -5, -8, -2, 4], 4, light)
          rect(-9, -7, 14, 19, col, ink, 3, 6)
        }
      })
    }
  }
  function fringe(p, hat) {
    const [base, light] = hairPalette(p)
    if (!p.hair || p.hair === 'bare' || p.hair === 'part') return
    const covered = hat && hat !== 'plain' && hat !== 'none'
    if (covered) {
      for (const dir of [-1, 1]) {
        layer(0, 0, 0, 1, () => {
          c.scale(dir, 1)
          if (p.hair === 'curls') {
            circ(43, -14, 9, base, ink, 3)
            circ(44, 0, 7, base, ink, 3)
          } else path([36, -29, 48, -27, 48, 5, 42, -1, 39, 7], base, ink, 3)
        })
      }
      return
    }
    if (p.hair === 'curls') {
      path(
        [
          -44,
          -1,
          'q',
          -60,
          -4,
          -51,
          -20,
          'q',
          -65,
          -43,
          -41,
          -43,
          'q',
          -39,
          -66,
          -17,
          -55,
          'q',
          -4,
          -74,
          15,
          -56,
          'q',
          38,
          -62,
          40,
          -43,
          'q',
          65,
          -37,
          49,
          -17,
          'q',
          58,
          2,
          41,
          1,
          34,
          -21,
          'q',
          21,
          -13,
          14,
          -25,
          'q',
          -3,
          -10,
          -15,
          -23,
          'q',
          -27,
          -12,
          -35,
          -22,
        ],
        base,
        ink,
        4,
      )
      line([-43, -32, 'q', -42, -40, -31, -36, 'q', -28, -51, -18, -45], 3, light)
      line([-7, -41, 'q', -3, -50, 6, -44], 3, light)
    } else if (p.hair === 'crop') {
      path(
        [
          -42, 4, -53, -23, -43, -22, -52, -45, -34, -41, -24, -61, -8, -52, 6, -65, 10, -50, 36, -59, 33,
          -47, 52, -42, 44, -30, 51, -27, 44, 1, 33, -24, 22, -21, 17, -31, 2, -22, -1, -31, -27, -18, -29,
          -26,
        ],
        base,
        ink,
        4,
      )
      line([-33, -34, -15, -44, -17, -38, 1, -46], 3, light)
    } else if (p.hair === 'bob') {
      path(
        [
          -49,
          32,
          -49,
          -10,
          'c',
          -45,
          -72,
          44,
          -69,
          49,
          -12,
          49,
          35,
          39,
          34,
          35,
          -21,
          17,
          -19,
          10,
          -32,
          10,
          -19,
          -35,
          -18,
          -38,
          34,
        ],
        base,
        ink,
        3.5,
      )
      line([-30, -30, 'q', -26, -41, -12, -43], 4, light)
    } else {
      path(
        [
          -44,
          4,
          'q',
          -57,
          -28,
          -35,
          -43,
          'q',
          -20,
          -60,
          11,
          -50,
          'q',
          26,
          -54,
          37,
          -49,
          32,
          -44,
          'q',
          52,
          -39,
          45,
          3,
          36,
          -16,
          21,
          -28,
          'q',
          -4,
          -12,
          -36,
          -18,
        ],
        base,
        ink,
        4,
      )
      line([-33, -30, 'q', -21, -42, 0, -42], 3.4, light)
      line([2, -32, 15, -38], 2.5, light)
    }
  }

  function hatTop(hat, cloth, shade) {
    if (hat === 'cap') {
      path([-48, -13, 'c', -50, -67, 17, -79, 41, -27, 'q', -1, -32, -48, -13], cloth, ink, 5)
      path([-45, -19, 'q', -44, -46, -19, -53, 'q', -37, -38, -27, -24], shade, null)
      line([-13, -58, 'q', -2, -53, 1, -30], 2.5, ink)
      circ(-11, -59, 6, cloth, ink, 3, 4)
      path([-50, -20, 'q', -9, -36, 42, -31, 45, -21, 'q', -9, -26, -49, -10], cloth, ink, 4)
      rect(-32, -42, 15, 11, white, ink, 2, 3)
      line([-28, -37, -21, -37], 1.8, shade)
    } else if (hat === 'beanie') {
      layer(0, -1, -0.082, 1, () => {
        circ(-14, -61, 12, cloth, ink, 4)
        path([-46, -19, 'c', -43, -70, 31, -72, 45, -22], cloth, ink, 4)
        for (let i = -2; i <= 2; i++)
          line([i * 12, -47 + 3 * abs(i), 'q', i * 17, -40, i * 17, -23], 2.5, shade)
        rect(-49, -30, 97, 15, shade, ink, 4, 6)
        rect(-32, -28, 18, 11, cream, ink, 2, 2)
        line([-27, -22, -20, -22], 2, shade)
      })
    } else if (hat === 'crown') {
      path([-39, -30, -48, -68, -23, -49, 0, -81, 23, -49, 48, -68, 39, -30], '#ffbd29', ink, 4)
      path([-32, -46, -11, -43, 0, -71, 9, -43, 31, -46, 23, -35, -23, -35], '#ffeb7e', null)
      for (const k of [-1, 0, 1]) circ(47 * k, k ? -68 : -80, 5, '#ffe799', ink, 3)
      rect(-41, -39, 82, 15, '#ffdf5b', ink, 4, 5)
      for (const k of [-1, 1]) circ(26 * k, -32, 3.6, '#4dcbb6', ink, 1.8)
      path([0, -46, 10, -33, 0, -21, -10, -33], '#f54354', ink, 3)
      line([-2, -36, 0, -39], 2, white)
    } else if (hat === 'helmet') {
      path([-46, -20, 'c', -42, -75, 38, -75, 46, -20], cloth, ink, 4)
      rect(-10, -63, 20, 37, cloth, ink, 4, 6)
      line([-28, -44, -32, -32], 4, shade)
      line([28, -44, 32, -32], 4, shade)
      rect(-51, -27, 105, 12, cloth, ink, 4, 5)
      line([-40, -22, 38, -22], 2.8, cream)
    } else if (hat === 'toque') {
      path(
        [
          -37,
          -26,
          -39,
          -44,
          'c',
          -70,
          -60,
          -45,
          -87,
          -22,
          -72,
          'c',
          -13,
          -96,
          24,
          -92,
          24,
          -72,
          'c',
          56,
          -83,
          65,
          -49,
          39,
          -43,
          36,
          -23,
        ],
        white,
        ink,
        4,
      )
      for (const i of [-1, 0, 1]) line([i * 19, -49, i * 14, -27], 3, '#a6bfd1')
      rect(-41, -34, 82, 15, cloth, ink, 4, 5)
    }
  }
  function drawHead(p, x, y, ang, m, face, opts, t, flower) {
    const { hat, glasses } = p
    const [cloth, shade] = wardrobe.palettes[p.hatColor] || p.palette || wardrobe.palettes[p.color]
    const child = p.age === 'child',
      elder = p.age === 'senior'
    const [hair, shine] = hairPalette(p)
    const hasHat = opts.hatLift > 22 ? 'plain' : hat
    layer(x, y, ang + face.tilt, child ? 1.09 : 1, () => {
      hairBack(p, hasHat, t, face.tilt + ang, cloth)
      const moveHat = () => {
        c.save()
        if (opts.reverseCap) c.scale(-1, 1)
        if (opts.hatLift) c.translate(-0.16 * opts.hatLift, -opts.hatLift)
      }
      moveHat()
      if (hat === 'cap') path([-41, -15, -83, -21, 'q', -91, -24, -79, -30, -30, -39], shade, ink, 5)
      c.restore()
      circ(0, 0, 46, white, ink, 5.5)
      path([-44, -6, 'q', -35, 39, 16, 41, 'q', -11, 53, -33, 31, 'q', -47, 17, -44, -6], '#f2d8b6', null)
      if (p.beard === 'short') {
        path(
          [
            -44,
            3,
            'q',
            -42,
            16,
            -24,
            24,
            'q',
            0,
            51,
            24,
            24,
            'q',
            42,
            16,
            44,
            3,
            'q',
            49,
            43,
            0,
            56,
            'q',
            -49,
            43,
            -44,
            3,
          ],
          hair,
          ink,
          3,
        )
        for (const i of [-1, 0, 1]) line([i * 11, 40 - abs(i) * 2, i * 10, 46 - abs(i) * 3], 2.2, shine)
      }
      fringe(p, hasHat)
      moveHat()
      hatTop(hat, cloth, shade)
      c.restore()
      if (opts.rear) {
        if (p.hair && p.hair !== 'bare')
          path([-41, -15, 41, -15, 44, 5, 'q', 36, 50, 0, 46, 'q', -45, 43, -45, -4], hair, ink, 3)
        return
      }
      if (p.accessory === 'headset') {
        if (hasHat === 'plain' || hasHat === 'none') {
          line([-49, 5, 'c', -55, -73, 53, -73, 49, 5], 7)
          line([-49, -8, 'c', -44, -58, 44, -58, 49, -8], 3, cloth)
        }
        for (const k of [-1, 1]) {
          rect(k * 45 - 8, -12, 16, 30, ink, ink, 3, 7)
          rect(k * 49 - 6, -9, 12, 24, cloth, ink, 2.5, 6)
        }
      }
      if (opts.profile?.hair === 'part') {
        path(
          [
            -45,
            -1,
            'q',
            -56,
            -46,
            -17,
            -49,
            'q',
            -6,
            -62,
            17,
            -49,
            'q',
            29,
            -54,
            39,
            -54,
            'q',
            36,
            -49,
            33,
            -44,
            'q',
            51,
            -36,
            46,
            -5,
            33,
            -19,
            22,
            -30,
            'q',
            -8,
            -17,
            -32,
            -25,
            -41,
            -1,
          ],
          '#33425e',
          ink,
          3.8,
        )
        line([-34, -36, 'q', -16, -44, 1, -41], 3, '#71829d')
        line([-41, -19, -39, -6], 5, '#46567b')
      }
      if (opts.profile?.flower) flower?.(-34, -38, 1.09)
      const { look, down, brow, blink, smile, open, wide, joy } = face
      const center = look * (glasses ? 13 : 16),
        ey = down * 8 + 1 + (child ? 3 : 0)
      for (const i of [-1, 1]) {
        const ex = center + i * 15,
          dy = ey + i * 0.45
        circ(ex + i * 4, dy + 12, 6, '#ffac91', null, 0, 3)
        if (child) {
          for (const [dx, dy2] of [
            [-3, 0],
            [0, -2],
            [3, 1],
          ])
            circ(ex + i * 5 + dx, dy + 12 + dy2, 1.18, '#ae513e')
        }
        if (elder) {
          for (const k of [0, 1])
            line([ex + i * 9, dy + 10 + k * 4, ex + i * 14, dy + 8 + k * 5], 1.9, '#876556')
        }
        if (opts.tears)
          fade(opts.tears, () => {
            const x = ex + 3 * i,
              y = dy + 7 + (glasses ? 4 : 0),
              drip = (t * 1.62 + i * 0.17) % 1
            line([x, y, x + i * 1.2, y + 14], 6, '#73d5ff')
            line([x - 1, y, x - 1, y + 9], 1.6, white)
            fade(1 - drip ** 4, () =>
              circ(x + 2 * i, y + 13 + drip ** 2 * 28, 3.5, '#76dfff', '#276496', 1.3, 5),
            )
          })
        if (glasses) {
          circ(ex, dy, 12.6, '#c2edfc75', ink, 3, 11.3)
          line([ex - 8, dy - 4, ex - 5, dy - 7], 2, white)
        }
        if (blink || m === 'dead') line([ex - 5, dy, ex + 5, dy], 3.7)
        else if (joy > 0.75) line([ex - 5, dy + 1, 'q', ex, dy - 8, ex + 5, dy + 1], 3.8)
        else {
          if (wide > 0.3) circ(ex, dy, 5 + 4 * wide, white, ink, 2.4, 6 + 4 * wide)
          const px = ex + look * 3,
            py = dy + down * 2.1
          circ(
            px,
            py,
            4.1 - 0.45 * wide + (child ? 0.85 : 0),
            ink,
            null,
            0,
            6.1 - 2 * wide + (child ? 0.8 : 0),
          )
          circ(px + 1.1, py - 2, 1.18, white)
        }
        if (opts.sparkle && !blink) {
          circ(ex, dy, 8.1, ink)
          spark(ex, dy, 7 + sin(t * 9), lemon, 0.12)
        }
        const by = dy - (glasses ? 14 : 10) - wide * 3 - face.lift * (i === -1 ? 1 : 0.62)
        line(
          [ex - i * 5, by + brow * 3, 'q', ex, by - 1.4, ex + i * 6, by - brow * 3],
          elder ? 4.6 : 2.7,
          elder ? '#677083' : ink,
        )
      }
      if (glasses) line([center - 2, ey, center + 2, ey], 3)
      const my = ey + 18,
        l = 6.6 + abs(smile) * 3.4 - 2.6 * wide
      if (opts.alarm && open > 1.5) {
        const width = 5.7 + open * 0.52
        circ(center, my, width, ink, ink, 1.4, 1 + open * 0.89)
        if (open > 5.2)
          line(
            [
              center - width * 0.53,
              my + open * 0.49,
              'q',
              center,
              my + open * 0.25,
              center + width * 0.53,
              my + open * 0.49,
            ],
            2.4,
            pink,
          )
      } else if (open > 1.5) {
        path(
          [
            center - l,
            my - smile * 2,
            'q',
            center,
            my + smile,
            center + l,
            my - smile * 2,
            'q',
            center,
            my + open * 1.75 + smile * 4,
            center - l,
            my - smile * 2,
          ],
          ink,
          ink,
          2.6,
        )
        if (open > 6) line([center - 2, my + open * 0.56, center + 2, my + open * 0.56], 2.6, pink)
      } else line([center - l, my - smile * 2, 'q', center, my + smile * 8, center + l, my - smile * 2], 3.4)
      if (p.beard === 'moustache') {
        for (const k of [-1, 1])
          layer(center, my - 5, 0, 1, () => {
            c.scale(k, 1)
            path([0, 0, 'q', 3, -6, 10, -2, 'q', 15, 1, 18, -3, 'q', 16, 7, 1, 2], hair, ink, 1.6)
          })
      }
      if (p.accessory === 'headset') {
        const side = look < 0 ? 1 : -1
        line([side * 46, 10, 'q', side * 44, 30, center + side * 18, my + 5], 3)
        circ(center + side * 18, my + 5, 5, ink, null, 0, 3.5)
      }
      if (opts.sweat) {
        const b = -6 + sin(t * 10) * 3
        path([-41, b - 7, 'q', -55, b + 14, -42, b + 15, 'q', -29, b + 15, -41, b - 7], '#65c9f8', ink, 2.5)
        circ(-44, b + 9, 1.8, white)
      }
    })
  }

  function widths(p) {
    return outfits[p.build || 'regular']
  }
  function stroke(p) {
    return widths(p)[2] * (p.age === 'child' ? 0.93 : 1)
  }
  // A stick's arms meet at the neck. With clothing the sleeve root must
  // move onto the shoulder seam. The hand, elbow and both feet stay fixed.
  function shoulder(p, j, side) {
    const [, hip, neck] = j
    if (!p.outfit || p.outfit === 'classic' || p.outfit === 'shorts') return neck
    const dy = hip[1] - neck[1],
      dx = hip[0] - neck[0],
      l = Math.hypot(dx, dy) || 1
    const offset = side * (24 * widths(p)[0] - 4)
    const drop = min(13, l * 0.16)
    return [neck[0] + (dy * offset + dx * drop) / l, neck[1] + (dy * drop - dx * offset) / l]
  }
  function sleeve(p, neck, elbow, hand) {
    const type = p.outfit || 'classic'
    if (type === 'classic' || type === 'shorts') return
    const [tint, dark] = wardrobe.palettes[p.color]
    const color =
      type === 'coat' || type === 'apron' || type === 'overalls' ? white : type === 'blazer' ? dark : tint
    const size = stroke(p)
    const short = type === 'tee' || type === 'overalls'
    const end = short ? point(neck, elbow, 0.53) : point(elbow, hand, 0.68)
    const joint = short ? neck : elbow
    const way = short ? [...neck, ...end] : [...neck, ...elbow, ...end]
    line(way, 16 * size + 4, ink)
    line(way, 15 * size, color)
    const ang = atan2(end[1] - joint[1], end[0] - joint[0])
    layer(...end, ang, size, () => {
      rect(-2, -9, 9, 18, type === 'coat' || type === 'blazer' ? white : dark, ink, 2.7, 3)
      if (type === 'knit' || type === 'hoodie') line([2, -5, 2, 5], 2, white)
    })
  }
  function torso(p, j, opt, t) {
    const [, hip, neck] = j
    const [cloth, shade] = p.palette || wardrobe.palettes[p.color]
    const [shoulders, waist] = widths(p)
    const kind = p.outfit || 'classic'
    const classic = kind === 'classic' || kind === 'shorts'
    if (kind === 'shorts') {
      // The two fabric panels rotate with the thighs during a stride.
      for (const knee of [j[7], j[9]]) {
        const dx = knee[0] - hip[0],
          dy = knee[1] - hip[1]
        layer(...hip, atan2(-dx, dy), 1, () => {
          rect(-17, -4, 34, 34, '#ea4952', ink, 3.4, 5)
          for (const [x, y] of [
            [-8, 13],
            [7, 8],
            [4, 23],
          ])
            circ(x, y, 3, white)
        })
      }
      rect(hip[0] - 23, hip[1] - 10, 46, 12, white, ink, 3, 4)
    }
    const len = Math.hypot(hip[0] - neck[0], hip[1] - neck[1])
    const angle = atan2(neck[0] - hip[0], hip[1] - neck[1])
    let extra = p.accessory || 'auto'
    if (extra === 'auto') extra = kind === 'classic' ? (opt.boss ? 'tie' : 'scarf') : 'none'
    if (kind === 'classic' && (!p.accessory || p.accessory === 'auto') && !opt.inverted) {
      // Original line character. Old revisions retain their exact neckwear.
      const [x, y] = neck
      if (opt.boss)
        path([x - 10, y + 5, x + 8, y + 5, x + 16, y + 52, x + 4, y + 65, x - 9, y + 53], cloth, ink, 3)
      else {
        path(
          [x - 4, y + 4, x - 27, y + 17 + 3 * sin(t * 5), x - 25, y + 26 + 3 * sin(t * 5), x - 3, y + 13],
          cloth,
          ink,
          3,
        )
        rect(x - 12, y + 2, 25, 11, cloth, ink, 3, 5)
      }
      return
    }
    layer(...neck, angle, 1, () => {
      c.scale(1, max(0.48, min(1.45, len / 85)))
      const w = 24 * shoulders,
        b = 24 * waist,
        f = kind === 'blazer',
        lab = kind === 'coat',
        apron = kind === 'apron'
      if (!classic) {
        const hem = lab || apron ? 103 : 84
        const side = p.build === 'round' ? b + 12 : b + 1
        const color = f ? shade : lab || apron || kind === 'overalls' ? white : cloth
        if (kind === 'hoodie') circ(0, 10, w + 9, shade, ink, 4, 22)
        path(
          [
            -w,
            11,
            'q',
            -w + 1,
            1,
            0,
            0,
            'q',
            w,
            0,
            w,
            11,
            'q',
            side,
            43,
            b,
            hem - 1,
            'q',
            0,
            hem + 6,
            -b,
            hem - 1,
            'q',
            -side,
            43,
            -w,
            11,
          ],
          color,
          ink,
          4,
        )
        path(
          [
            -w + 2,
            14,
            'q',
            -side + 2,
            47,
            -b + 2,
            hem - 3,
            'q',
            -b * 0.25,
            hem + 2,
            b - 3,
            hem - 3,
            'q',
            -b * 0.68,
            hem - 2,
            -w + 2,
            14,
          ],
          '#17203522',
          null,
        )
        path([-11, 1, 'q', 1, 22, 12, 1], white, ink, 2.8)
        if (f || lab) {
          path([-15, 2, 0, 46, 15, 2], f ? white : cloth, ink, 2.6)
          for (const k of [-1, 1]) {
            path(
              [k * 12, 3, k * min(20, w - 1), 12, k * 14, 17, k * 19, 22, 0, 47],
              f ? cloth : '#d7e5ee',
              ink,
              2.2,
            )
          }
          line([0, 47, 0, hem], 2.2)
          for (const y of [55, 69]) circ(-5, y, 2.4, f ? cream : shade, ink, 1)
          if (lab) {
            rect(4, 56, b * 0.56, 21, white, ink, 2.2, 2)
            line([9, 55, 9, 48], 3, cloth)
            line([14, 55, 14, 49], 3, shade)
            rect(-16, 30, 10, 4, cloth)
          } else line([7, 37, 16, 35], 2.7, cream)
        } else if (apron || kind === 'overalls') {
          for (const k of [-1, 1]) {
            line([k * 12, 4, k * w * 0.69, 32], 8, ink)
            line([k * 12, 4, k * w * 0.69, 32], 4, shade)
          }
          path(
            [-w * 0.73, 24, w * 0.73, 24, b * 0.79, 49, b + 2, hem, -b - 2, hem, -b * 0.8, 49],
            cloth,
            ink,
            3.2,
          )
          for (const k of [-1, 1]) circ(k * w * 0.57, 30, 3.2, lemon, ink, 1.7)
          if (apron) rect(-b, 51, b * 2, 9, shade, ink, 2, 2)
          const y = apron ? 68 : 41
          path([-13, y, 13, y, 13, y + 14, 0, y + 20, -13, y + 14], shade, ink, 2.5)
          line([-10, y + 4, 10, y + 4], 1.6, cream)
        } else if (kind === 'hoodie') {
          path([-17, 53, -9, 46, 9, 46, 17, 53, 18, 72, -18, 72], shade, ink, 2.6)
          line([-b + 4, 77, b - 4, 77], 4, shade)
          for (const i of [-1, 1]) {
            line([i * 6, 9, i * 9, 33 + i * 3], 3, white)
            circ(i * 9, 33 + i * 3, 2.6, white, ink, 1.5)
          }
        } else if (kind === 'knit') {
          for (const y of [25, 46, 67]) {
            const r = w + ((b - w) * y) / 85 - 4
            line([-r, y, 'q', 0, y + 5, r, y], 6, cream)
          }
        } else if (kind === 'tee') {
          rect(4, 25, 12, 14, shade, ink, 2, 3)
          line([6, 29, 14, 29], 1.8, white)
        }
      }
      const y = 9
      if (extra === 'scarf') {
        const flow = sin(t * 5) * 4
        path([-6, y, -38, 20 + flow, -44, 35 + flow, -18, 28 + flow, 3, 16], cloth, ink, 3.3)
        line([-28, 20 + flow, -34, 31 + flow], 3, cream)
        rect(-21, 3, 42, 14, shade, ink, 3, 6)
        line([-14, 7, 9, 7], 2.5, cloth)
      } else if (extra === 'bow') {
        path([-17, y - 4, 0, y + 2, 17, y - 4, 17, y + 13, 0, y + 7, -17, y + 13], lemon, ink, 3)
        rect(-5, y - 1, 10, 11, cloth, ink, 2.7, 3)
      } else if (extra === 'tie') {
        layer(0, y, 0.038 * sin(t * 4) - 0.35 * angle, 1, () => {
          path([-4, 5, 4, 5, 9, 43, 0, 54, -9, 43], cloth, ink, 2.8)
          line([-4, 31, 5, 26], 3, cream)
          path([-8, 0, 8, 0, 4, 10, -4, 10], shade, ink, 2.6)
        })
      } else if (extra === 'badge') {
        line([-13, 4, 0, 38, 13, 4], 5, ink)
        line([-13, 4, 0, 38, 13, 4], 2.3, lemon)
        layer(0, 37, -0.32 * angle + 0.05 * sin(3 * t), 1, () => {
          rect(-12, 0, 24, 29, white, ink, 2.7, 4)
          rect(-5, -3, 10, 6, shade, ink, 1.7, 2)
          circ(-4, 11, 3.8, cloth)
          line([-7, 16, -1, 16], 2.3, cloth)
          line([3, 10, 8, 10], 2)
          line([3, 15, 7, 15], 1.7)
          line([-6, 22, 6, 22], 2, shade)
        })
      }
    })
  }

  function drawActor(p, j, m, opt, face, t, overlays = {}) {
    j = fitPose(p, j, opt)
    const [h, hip, neck, le, lh, re, rh, lk, lf, rk, rf] = j
    const [cloth] = p.palette || wardrobe.palettes[p.color],
      size = stroke(p)
    const arm = (a, b) => {
      const base = shoulder(p, j, a === le ? -1 : 1)
      line([...base, ...a, ...b], 7.5 * size)
      sleeve(p, base, a, b)
      circ(...b, 5.5 * size, ink)
    }
    for (const [a, b] of [
      [lk, lf],
      [rk, rf],
    ]) {
      line([...hip, ...a, ...b], 8.5 * size)
      layer(b[0], b[1] - 2, b === lf ? -0.04 : 0.04, 1, () => {
        path([-7, 3, -7, -6, 1, -9, 'q', 19, -2, 17, 3], opt.boss ? ink : cloth, ink, 3.7)
        line([-5, 2, 15, 2], 2, white)
      })
    }
    arm(le, lh)
    line([...hip, ...neck, ...h], 9.3 * size)
    if (opt.uniform?.coat >= 1) overlays.uniform?.(j, opt)
    else {
      torso(p, j, opt, t)
      if (opt.uniform) overlays.uniform?.(j, opt)
    }
    if (opt.behind) arm(re, rh)
    if (!opt.covered)
      drawHead(p, h[0], h[1] - 7 + (opt.dy || 0), opt.angle || 0, m, face, opt, t, overlays.flower)
    if (!opt.behind) arm(re, rh)
  }
  function preview(p) {
    c.save()
    c.lineJoin = c.lineCap = 'round'
    const { width, height } = c.canvas
    c.clearRect(0, 0, width, height)
    const z = min(width / 201, height / 398)
    layer(width / 2, height / 2 + 172 * z, 0, z, () => {
      circ(0, 3, 54, '#17203518', null, 0, 7)
      drawActor(p, idlePose(), 'smile', { freeArms: true }, portraitFace, 0)
    })
    c.restore()
  }
  return { drawActor, drawHead, hatTop, preview, torso, sleeve, stroke, shoulder }
}
