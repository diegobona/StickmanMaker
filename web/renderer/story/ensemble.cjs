// Public spaces use layered, scrollable scenery. Each layer is a function of
// distance, so adjacent shots, a thumbnail and a full encode agree.
function publicStreet(e, travel) {
  const night = setup().night
  const outline = night ? '#394268' : '#815650'
  bg(grad(night ? '#202951' : '#62c9ec', night ? '#9184ab' : '#fff3c7', -50, 385))
  circ(397, 108, 64, night ? '#fffadf' : '#ffea99')
  for (let i = -1; i < 5; i++)
    cloud(i * 201 - ((travel * 0.06 + t * 3) % 201), 72 + 67 * (i % 2), 0.6 + i * 0.09, '#fff9ddcd')
  const repeat = (spacing, z, paint) => {
    const from = floor((travel * z - 360) / spacing)
    for (let k = from; k <= from + Math.ceil(1260 / spacing); k++)
      paint(k * spacing - travel * z, (k + 4800) % 120)
  }
  repeat(130, 0.12, (x, k) => {
    const y = 205 + 57 * sin(7 * k),
      col = night ? '#71678b' : '#c99793'
    rect(x - 58, y, 116, 336, col)
    if (e.period) {
      path(
        [
          x - 66,
          y + 8,
          x - 34,
          y - 27,
          x - 21,
          y - 80,
          x,
          y - 148,
          x + 21,
          y - 80,
          x + 34,
          y - 27,
          x + 66,
          y + 8,
        ],
        col,
        null,
      )
      line([x, y - 132, x, y - 180], 2, col)
      path([x, y - 180, x + 34, y - 173 + 3 * sin(t * 3 + k), x, y - 162], col, null)
    }
    for (let j = -1; j < 2; j++) rect(x + j * 27 - 6, y + 19, 12, 37, '#ffdfaa', null, 0, 6)
  })
  rect(-240, 299, 1020, 370, '#ffe3ba')
  repeat(226, 0.47, (x, k) => {
    const y = 210 + 48 * sin(k * 4)
    const wall = ['#fbd79f', '#f1ad81', '#fae6bc', '#ecbfa1'][k % 4],
      roof = ['#b75854', '#397879', '#c45941'][k % 3]
    rect(x - 113, y + 25, 226, 326, wall, outline, 3)
    rect(x + 77, y + 45, 34, 298, '#8d564223')
    if (e.period) {
      rect(x + 50, y - 54, 30, 92, wall, outline, 3)
      rect(x + 46, y - 56, 38, 12, roof, outline, 3, 3)
      path([x - 119, y + 44, x - 86, y - 36, x + 86, y - 36, x + 119, y + 44], roof, outline, 3.4)
      for (let m = 0; m < 3; m++)
        line([x - 89 - 10 * m, y - 20 + 22 * m, x + 89 + 10 * m, y - 20 + 22 * m], 3, '#fff1b73c')
      path([x - 50, y + 46, x, y - 25, x + 50, y + 46], wall, outline, 3)
      circ(x, y + 19, 12, '#6e4b46', outline, 2)
      circ(x, y + 19, 7, '#ffda80')
    }
    rect(x - 117, y + 41, 234, 13, roof, outline, 3, 2)
    for (const sign of [-1, 1]) {
      const wx = x + sign * 52,
        wy = y + 74
      rect(wx - 24, wy, 48, 76, night ? '#ffd573' : '#645771', outline, 3, 20)
      line([wx, wy + 3, wx, wy + 63], 4, '#ffe6b4')
      line([wx - 24, wy + 27, wx + 24, wy + 27], 4, '#ffe6b4')
      rect(wx - 33, wy + 60, 66, 10, '#aa7157', outline, 2, 2)
      for (let n = 0; n < 7; n++) {
        circ(wx - 25 + n * 8, wy + 58 + sin(n) * 2, 7, '#508879')
        if (n % 2) circ(wx - 24 + n * 8, wy + 55 + sin(n) * 2, 4, n === 3 ? white : lemon)
      }
    }
    rect(x - 39, y + 160, 78, 172, '#925c50', outline, 3, 37)
    if (e.period || e.audience) {
      line([x - 118, y + 41, x - 118, y + 151], 4, outline)
      path(
        [x - 134, y + 46, x - 99, y + 46, x - 99, y + 133, x - 117, y + 151, x - 134, y + 133],
        k % 2 ? '#c9434e' : '#344f81',
        outline,
        2,
      )
      spark(x - 116, y + 93, 11, '#ffcd4b')
    }
  })
  if (e.period || e.audience) {
    repeat(330, 0.72, (x, k) => {
      const y = 37 + 18 * (k % 2)
      line([x, y, 'q', x + 165, y + 112, x + 330, 92 - y], 3, '#785445')
      for (let i = 0; i < 9; i++) {
        const r = (i + 0.5) / 9,
          v = y + 224 * r * (1 - r) + (92 - 2 * y) * r * r
        layer(x + 330 * r, v, 0.61 - r * 1.22 + sin(t * 2 + i) * 0.06, 1, () => {
          path(
            [-16, 0, 16, 0, 2, 39 + sin(t * 4 + i) * 4],
            ['#ffe082', '#ea5343', '#118c90', '#fff2c4'][(i + k) % 4],
            outline,
            2,
          )
        })
      }
    })
  }
  if (night) rect(-270, -300, 1080, 1000, '#20255270')
  rect(-270, 489, 1080, 660, grad(night ? '#848295' : '#dfab75', night ? '#344068' : '#ffd9a4', 490, 910))
  for (let i = 0; i < 8; i++) {
    const y = 500 + 26 * i + 5 * i * i
    line([-260, y, 800, y], 2, '#90513e38')
    repeat(114 + i * 12, 0.79 + 0.033 * i, (x) => line([x, y, x + 8, y + 30 + i * 10], 2, '#90513e38'))
  }
  if (e.period) {
    rect(-270, 556, 1080, 226, '#bd3542', '#8b3e49', 3)
    for (const y of [565, 771]) {
      rect(-270, y - 3, 1080, 6, '#ffc546')
      repeat(82, 1, (x) => path([x - 14, y, x, y - 6, x + 14, y, x, y + 6], '#ffeb9a', null))
    }
  }
}
function streetCrowd(e, travel, r) {
  const response = e.kind === 'audience'
  const bright = response && (e.cheer || e.laugh)
  const wave = response ? 1 : 0
  const start = floor((travel * 0.77 - 150) / 69)
  const n = 18
  for (let i = 0; i < n; i++) {
    const k = i + start,
      x = k * 69 - travel * 0.77
    if (x < -90 || x > 660) continue
    const z = (k + 480) % 5
    const h = 382 + 19 * sin(k * 5.17)
    const d = smooth(go(r, 0.04 + (0.18 * abs(x - 270)) / 270, 0.47))
    const tilt = (k % 2 ? 1 : -1) * wave * d
    const color = ['#49958e', '#be6e6f', '#c6944f', '#535d83', '#907490'][z]
    const dark = '#553f51'
    layer(
      x + 10 * tilt,
      h + 3 * sin(t * 2 + k * 2) + wave * d * (bright ? -15 : 8),
      tilt * 0.17,
      0.86,
      () => {
        path([-38, 142, -32, 56, 'q', -30, 22, 0, 18, 'q', 32, 22, 34, 53, 42, 142], color, dark, 3)
        path([-24, 24, 24, 24, 0, 51], cream, dark, 2.6)
        if (bright) {
          const h = -50 + sin(k + t * 15) * 12
          line([-23, 39, -45, 5, -38, h], 6, dark)
          circ(-38, h, 5, dark)
        }
        circ(0, 0, 34, '#fff0d2', dark, 3.6)
        if (z === 2 || z === 3)
          path(
            [
              -35,
              0,
              'q',
              -37,
              -50,
              10,
              -35,
              'q',
              35,
              -34,
              35,
              -4,
              22,
              -16,
              13,
              -10,
              3,
              -22,
              -7,
              -11,
              -15,
              -17,
            ],
            z === 2 ? '#f7daaa' : dark,
            dark,
            3,
          )
        else if (z === 4) {
          circ(0, -36, 12, dark)
          path([-37, -2, 'q', -26, -66, 31, -20, 37, 0, 'q', 5, -28, -37, -2], dark, dark, 2)
        } else {
          path([-34, -8, 'q', -33, -57, 25, -32, 36, -9], color, dark, 3)
          rect(-36, -17, 72, 11, cream, dark, 3, 6)
        }
        const glance = tilt * 10 + cap((242 - x) / 80, -1, 1) * 5
        for (const s of [-1, 1]) {
          circ(glance + s * 11, 3, 2.8, dark, null, 0, sin(k * 52 + t * 3) > 0.988 || bright ? 1 : 4.6)
          circ(glance + s * 17, 12, 4, '#ea8576', null, 0, 2)
        }
        if (response) {
          circ(glance, 17, 5, dark, null, 0, 4 + 2 * sin(t * 23 + k))
          line([-28, 66, -23, 39, glance - 10, 17], 5, dark)
        } else line([glance - 6, 15, 'q', glance, 21, glance + 6, 15], 2.8, dark)
      },
    )
    if (response && k % 2 === 0) {
      const b = sin(PI * go(r, 0.09, 0.91))
      for (let a = -1; a <= 1; a++)
        line([x + a * 10, h - 44, x + a * (10 + b * 8), h - 45 - 15 * b], 3, cream)
    }
  }
  rect(-100, 461, 740, 38, '#955630', ink, 2.6, 2)
  rect(-100, 461, 740, 6, '#e1aa6b')
  for (let k = start; k < start + n; k += 1)
    if (k % 3 === 0) {
      const x = k * 69 - travel * 0.77
      rect(x - 8, 455, 16, 68, '#c68a52', ink, 2.4, 3)
      circ(x, 455, 9, '#ffe294', ink, 2)
    }
}
function publicStride(e, r, stats) {
  const dir = e.dir
  const z = 1.33
  const lead = e.actor === 'lead',
    y = 675
  const x = 270 + dir * (r - 0.5) * min(164, 44 * e.steps)
  const j = leadPose(0, 0, 1)
  const steps = e.steps * r,
    phase = steps * PI
  const swing = cos(phase),
    lift = sin(phase) ** 2
  const tall = e.emphasis ? 1.22 : e.proud ? 0.85 : 0
  j[1] = [0, -123 - 6 * lift]
  j[2] = [5 - 18 * tall, j[1][1] - 86 - 6 * tall]
  j[0] = [j[2][0] + 9 * tall, j[2][1] - 50]
  const contact = []
  for (const side of [-1, 1]) {
    const k = side === -1 ? 7 : 9,
      h = side === -1 ? 3 : 5
    const a = steps + (side < 0 ? 1 : 0),
      cycle = a - 2 * floor(a / 2)
    const planted = cycle <= 1
    const stride = 94 / z
    const foot = stride * (0.5 - cycle + 2 * smooth(cycle - 1))
    const rise = planted ? 0 : sin((cycle - 1) * PI)
    limb(j, 1, k, k + 1, foot, -rise * (e.formal ? 51 : 34), -1, 71)
    if (planted) contact.push(k + 1)
    const reach = side * swing
    const shoulder = 0.95 * reach - 0.21
    const elbow = shoulder + 0.75 + 0.19 * reach
    j[h] = [j[2][0] + 57 * sin(shoulder), j[2][1] + 57 * cos(shoulder)]
    j[h + 1] = [j[h][0] + 53 * sin(elbow), j[h][1] + 53 * cos(elbow)]
  }
  shadow(x, y + 4, 94 - 5 * lift, 12)
  layer(x, y, 0, z, () => {
    c.scale(dir, 1)
    actor(j, tall ? 'smile' : q.expression, {
      guest: !lead,
      freeArms: true,
      look: 0.57,
      down: -0.5 * tall,
      angle: -0.25 * tall + 0.035 * sin(phase),
      cue: e.begin,
    })
    if (lead && costume(false).age !== 'child') checkFeet(0, contact, j)
    if (costume(!lead).hat === 'crown') {
      const beat = sin(t * 4)
      if (beat > 0.35) spark(j[0][0] + 48, j[0][1] - 73, (beat - 0.35) * 17, white, 0.27)
    }
    if (tall && lift > 0.25) fade(lift, () => line([-68, -8, -82, -13], 3, cream))
    stats.steps = e.steps
    stats.chin = max(stats.chin || 0, tall)
  })
}
// A brief, distinct silhouette at the edge of the crowd. No principal's
// profile, appearance audit, or mouth track is borrowed for this cutaway.
function publicExtra(e, r, stats, wide) {
  const who = {
    hat: 'plain',
    hair: e.child ? 'sweep' : 'bob',
    hairColor: 'ginger',
    age: e.child ? 'child' : 'adult',
    color: 'honey',
    outfit: 'hoodie',
    glasses: false,
    accessory: 'none',
  }
  const pulse = e.laugh ? smooth(go(r, 0.41, 0.56)) * (1 - smooth(go(r, 0.88, 1))) : 0
  const laugh = pulse * (0.6 + 0.4 * sin(t * 22))
  const point = e.point ? back(go(r, 0.15, 0.4)) : 0
  const wave = e.cheer && !e.point ? smooth(go(r, 0.08, 0.39)) : 0
  const j = leadPose(0, 0, 1)
  j[1] = [0, -124 + 8 * laugh]
  j[2] = [21 * point, -211 + 13 * laugh]
  j[0] = [j[2][0] + 7 * point, j[2][1] - 48]
  j[7] = [-16, -57]
  j[8] = [-22, 0]
  j[9] = [15, -58]
  j[10] = [24, 0]
  limb(j, 2, 3, 4, -30 + 39 * point, -105 - 45 * point, 1, 56)
  j[5] = [j[2][0] + 36 + 24 * point + 25 * wave, j[2][1] + 45 - 53 * point - 49 * wave]
  j[6] = [j[5][0] + 10 + 46 * point + wave * (24 + 19 * sin(16 * t)), j[5][1] + 51 - 71 * point - 105 * wave]
  const face = {
    ...portraitFace,
    look: 0.68,
    down: -0.32,
    smile: 1,
    joy: pulse,
    open: 1 + 13 * laugh,
    tilt: -0.13 + 0.15 * laugh,
  }
  const scale = e.child ? 0.97 : 1.04
  const [x, y] = wide ? [388, 644] : [327, 611]
  shadow(x, y, 58)
  layer(x, y, 0, scale, () => {
    c.scale(-1, 1)
    const fitted = fitPose(who, j, { freeArms: true })
    figure.drawActor(who, fitted, 'joy', { fitted: true }, face, t)
    if (point > 0.75) {
      const [a, b] = fitted[6]
      line([a, b, a + 15, b - 4], 5)
      circ(a, b, 7, ink)
      const ping = sin(PI * go(r, 0.31, 0.57))
      if (ping > 0) burst(a + 14, b - 3, 3, 8, 12 * ping, -0.94, white, 1.5, 3)
      stats.pointing = (stats.pointing || 0) + 1
    }
    if (laugh > 0.2) {
      const [a, b] = fitted[0]
      burst(a - 11, b + 18, 3, 51, 8 + 8 * laugh, 2.9, ink, 0.85, 3.2)
      stats.laughing = (stats.laughing || 0) + 1
    }
  })
  stats.extra = e.child ? 'child' : 'adult'
}
function publicPose(e, r, who, x, y, z, dir, stats) {
  const active = e.actor === who,
    guest = who === 'guest'
  const cue = e.begin
  const f = active ? e.kind : 'watch'
  const bow = f === 'bow' ? smooth(go(r, 0.06, 0.43)) * (1 - smooth(go(r, 0.68, 1))) : 0
  const surprise = f === 'halt' || (f === 'listen' && e.previous === 'extra')
  const resume = f === 'recover' ? smooth(go(r, 0.14, 0.75)) : 0
  const shock = surprise ? (f === 'halt' ? 1 : smooth(go(r, 0.08, 0.61))) : f === 'recover' ? 1 - resume : 0
  const proud = costume(guest).hat === 'crown'
  const firm = f === 'recover' ? resume : proud && !surprise ? 1 : 0
  const lift = f === 'line' ? sin(PI * go(r, 0.05, 0.96)) ** 2 : 0
  const gesture = f === 'gesture' ? smooth(go(r, 0.04, 0.35)) : 0
  const laugh = e.laugh && gesture ? gesture * abs(sin(t * 11)) : 0
  const lean = 0.98 * bow - 0.11 * firm + 0.11 * shock + 0.08 * lift
  const tremor = shock * sin((t - cue) * 57) * 3 * (1 - smooth(go(r, 0.1, 0.45)))
  const j = leadPose(0, 0, 1)
  j[1] = [0, -123 + (1 - shock) * 2 * sin(t * 4) + 8 * bow + 6 * shock + 6 * laugh]
  j[2] = [(89 + firm * 7) * sin(lean) + tremor, j[1][1] - (88 + firm * 8 - shock * 9) * cos(lean)]
  const [nx, ny] = j[2]
  j[0] = [nx + 51 * sin(lean + 0.27 * bow) + 5 * firm, ny - 51 * cos(lean + 0.27 * bow) + 3 * shock + 5 * bow]
  j[7] = [-16, j[1][1] / 2]
  j[8] = [-28, 0]
  j[9] = [23, j[1][1] / 2]
  j[10] = [31, 0]
  const hip = cap(firm + 0.5 * lift)
  j[3] = [nx - 38 - 12 * hip - 21 * bow, ny + 49 - 27 * bow - 11 * shock]
  j[4] = [mix(-34, -18, hip) - 21 * bow - 17 * shock, j[1][1] + 11 - 16 * hip]
  const speech = lift * (1 - 0.18 * cos(4 * PI * r))
  const reach = cap(speech + (e.point ? gesture : 0))
  // Pivot the elbow below the forearm, keeping the speaking mouth clear.
  j[5] = [nx + 35 + 16 * reach + 13 * firm - 55 * bow + 16 * shock, ny + 46 - 16 * reach - 10 * shock]
  j[6] = [
    mix(nx + 35 + 17 * shock - 9 * firm, nx + 91, reach) - 66 * bow,
    ny + 98 - 110 * reach - 18 * firm * (1 - reach) - 69 * bow - 13 * shock,
  ]
  const m =
    shock > 0.6
      ? 'scared'
      : shock > 0.1
        ? 'worried'
        : f === 'recover' || (f === 'line' && e.previous === 'recover')
          ? 'focused'
          : laugh
            ? 'joy'
            : f === 'watch' && !proud
              ? 'neutral'
              : 'smile'
  shadow(x, y + 3, 83, 10)
  layer(x, y, 0, z, () => {
    c.scale(dir, 1)
    actor(j, m, {
      guest,
      talk: f === 'line',
      angle: 0.76 * bow - 0.19 * firm + 0.08 * shock + 0.06 * speech,
      freeArms: true,
      cue: e.begin - 0.22,
      look: 0.65,
      down: 0.6 * bow - 0.43 * firm + 0.74 * shock,
      blink: bow > 0.69 || (f === 'recover' && r < 0.45),
      sweat: shock > 0.52,
      holdEyes: !!shock,
      alarm: !!shock,
    })
    if (!guest && costume(guest).age !== 'child') checkFeet(0, [8, 10], j)
    if (gesture && e.point) line([...j[6], j[6][0] + 13, j[6][1] - 1], 5)
    if (bow > 0.52) {
      line([-26, -206, 'q', -37, -175, 8, -143], 2.8, white)
      line([-35, -204, 'q', -46, -176, -16, -150], 2.8, white)
    }
    if (f === 'halt' || (surprise && r > 0.4 && r < 0.84)) {
      const amt = sin(PI * go(r, f === 'halt' ? 0 : 0.4, f === 'halt' ? 1 : 0.84))
      if (amt > 0.05) fade(amt, () => burst(j[0][0], j[0][1], 3, 65, 23 * amt, -0.79, '#ffe45c', 0.9, 6))
    }
    if (f === 'line' && e.previous === 'recover' && lift > 0.5)
      burst(j[0][0] + 31, j[0][1] + 10, 3, 30, 9 * lift, -0.42, white, 0.92, 3)
  })
  if (active) {
    stats.tilt = max(stats.tilt || 0, bow)
    stats.lift = max(stats.lift || 0, resume)
    stats.shock = max(stats.shock || 0, shock)
  }
}
// biome-ignore lint/correctness/noUnusedVariables: assembled with paint.cjs by sync-renderer
function illustrateEnsemble(e) {
  const r = go(t, e.begin, e.end),
    f = e.kind
  const row = currentStats()
  row.blocking ??= { kind: f, actor: e.actor, frames: 0 }
  const stats = row.blocking
  stats.frames++
  const guest = e.actor === 'guest'
  const travel = e.travel + e.dir * r * (94 * e.steps - min(164, 44 * e.steps))
  const single = e.duo && f === 'line' && (r > 0.39 || e.previous === 'recover')
  const establish = f === 'extra' && e.point && e.end - e.begin > 1.6 && r < 0.43
  let zoom = 1,
    cx = 270,
    cy = 405
  if (f === 'walk') {
    zoom =
      e.steps > 8
        ? 1 + 0.28 * smooth(go(r, 0.03, 0.72)) - 0.2 * smooth(go(r, 0.72, 1))
        : 1.13 - 0.12 * smooth(r)
    cx = 270 + e.dir * 52 * (r - 0.5)
    cy = 421
  } else if (f === 'extra') {
    if (!establish) {
      zoom = 1.89 + 0.25 * smooth(go(r, 0.41, 0.78))
      cx = 282
      cy = 438
    }
  } else if (f === 'audience') {
    zoom = 2.14 - 0.39 * smooth(r)
    cy = 392
  } else if (f === 'listen' || f === 'halt' || f === 'recover') {
    zoom =
      f === 'listen'
        ? 1.21 + 0.33 * smooth(go(r, 0.45, 0.83))
        : f === 'halt'
          ? 1.79 + 0.14 * ease(go(r, 0, 0.26))
          : 1.93 - 0.63 * smooth(r)
    cy = f === 'listen' ? 422 : f === 'halt' ? 366 : 366 + 51 * smooth(r)
  } else if (f === 'line') {
    if (e.duo) {
      zoom = single ? 1.68 + 0.17 * smooth(r) : 1.06 + 0.1 * r
      cx = single ? (guest ? 365 : 174) : 270
      cy = single ? 377 : 405
    } else {
      zoom = 1.31 + 0.25 * smooth(r)
      cy = 404
    }
  }
  layer(270, 405, 0, zoom, () => {
    c.translate(-cx, -cy)
    if (e.street) {
      publicStreet(e, travel)
      currentStats().exteriorFrames = (currentStats().exteriorFrames || 0) + 1
    } else scenery()
    if (e.audience) {
      streetCrowd(e, travel, r)
      stats.onlookers = true
    }
    // Separate the foreground performance from the architecture and audience.
    if (f !== 'audience') rect(-240, -140, 1110, 860, grad('#fff4ce36', '#fff1db00', 447, 600))
    if (f === 'extra') {
      // Establish what the onlooker is pointing at before cutting closer.
      if (establish) publicPose(e, r, e.actor, 132, 670, 1.23, 1, stats)
      publicExtra(e, r, stats, establish)
    } else if (f === 'walk') publicStride(e, r, stats)
    else if (f === 'audience') {
      // Head-and-shoulder reverse angle.
      if (e.audience && r > 0.05)
        fade(smooth(go(r, 0.05, 0.42)), () => burst(279, 365, 3, 54, 12, -1.95, lemon, 0.78, 4))
    } else if (e.duo && (f === 'line' || f === 'bow' || f === 'gesture')) {
      for (const who of guest ? ['lead', 'guest'] : ['guest', 'lead']) {
        if (single && who !== e.actor) continue
        const left = who === 'lead'
        publicPose(e, r, who, left ? 141 : 399, 660, left ? 1.27 : 1.16, left ? 1 : -1, stats)
      }
    } else publicPose(e, r, e.actor, 270, 667, 1.3, guest ? -1 : 1, stats)
  })
  nearPlane()
}
