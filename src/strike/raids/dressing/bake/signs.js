/* Runs inside a browser page. Draws every label, stencil, dial, screen and stain onto one sheet. All names are invented. */
export async function signs() {
  const S = 2048
  const H = 1536
  const sheet = new OffscreenCanvas(S, H)
  const out = sheet.getContext('2d')
  let state = 41
  const rnd = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0), state / 4294967296)
  const between = (a, b) => a + (b - a) * rnd()
  const list = []
  const add = (name, w, h, draw, wear = 0.3, edge = true) => list.push({ name, w, h, draw, wear, edge })
  const sans = (px, weight = 700) => `${weight} ${px}px "Helvetica Neue", Arial, sans-serif`
  const mono = (px, weight = 400) => `${weight} ${px}px Menlo, monospace`
  const cond = (px) => `700 ${px}px "DIN Condensed", "Arial Narrow", sans-serif`
  const sten = (px) => `${px}px Stencil, "Stencil Std", "DIN Condensed", sans-serif`
  const text = (g, s, x, y, font, fill = '#111', align = 'left') => {
    g.font = font
    g.fillStyle = fill
    g.textAlign = align
    g.fillText(s, x, y)
  }
  const fill = (g, c, x, y, w, h) => ((g.fillStyle = c), g.fillRect(x, y, w, h))
  const bars = (g, x, y, w, h) => {
    for (let p = x; p < x + w - 4;) {
      const b = 1 + ((rnd() * 4) | 0)
      fill(g, '#111', p, y, b, h)
      p += b + 1 + ((rnd() * 4) | 0)
    }
  }
  const matrix = (g, x, y, n, s) => {
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++)
        if (rnd() > 0.5 || !i || j === n - 1) fill(g, '#111', x + i * s, y + j * s, s, s)
  }
  const lines = (g, x, y, w, n, step, c = '#333', px = 2) => {
    for (let i = 0; i < n; i++) {
      let p = x
      const end = x + w * (i % 5 === 4 ? between(0.3, 0.6) : between(0.86, 1))
      while (p < end) {
        const l = between(6, 26)
        fill(g, c, p, y + i * step, Math.min(l, end - p), px)
        p += l + 4
      }
    }
  }

  // Shipping labels
  const firms = [
    ['HALVEN', 'FREIGHT & COLD STORE', '#1d3c5c'],
    ['ORSK LINE', 'OVERLAND CARRIERS', '#8d2a1c'],
    ['TERNE', 'MARITIME SUPPLY', '#205a47'],
  ]
  firms.forEach(([n, sub, c], i) =>
    add(`ship${i}`, 256, 176, (g, w, h) => {
      fill(g, '#dcd9cf', 0, 0, w, h)
      fill(g, c, 0, 0, w, 38)
      text(g, n, 10, 28, sans(27, 800), '#eee')
      text(g, sub, w - 8, 25, sans(8, 600), '#ddd', 'right')
      text(g, 'CONSIGNEE', 10, 53, sans(8), '#555')
      text(g, ['DEPOT 9 / BAY C', 'QUAY 14 NORTH', 'STATION KEEL'][i], 10, 70, sans(15))
      lines(g, 10, 80, 110, 3, 8)
      text(g, ['K9-4471', 'T3-0826', 'M7-1190'][i], 140, 74, sans(23, 800))
      bars(g, 10, 110, 170, 42)
      text(g, `0 4471 ${3300 + i * 71} 86 2`, 12, 166, mono(11))
      matrix(g, 194, 104, 13, 4)
      fill(g, '#111', 0, 96, w, 2)
    }),
  )
  add('fragile', 192, 128, (g, w, h) => {
    fill(g, '#d8d5cc', 0, 0, w, h)
    fill(g, '#a52a1e', 6, 6, w - 12, h - 12)
    text(g, 'FRAGILE', w / 2, 58, sans(38, 800), '#e8e4da', 'center')
    text(g, 'HANDLE WITH CARE', w / 2, 82, sans(14), '#e8e4da', 'center')
    text(g, 'NICHT WERFEN · NE PAS JETER', w / 2, 104, sans(9), '#e8e4da', 'center')
  })
  const arrows = (g, w, h, c) => {
    g.fillStyle = c
    for (const x of [w * 0.3, w * 0.7]) {
      g.beginPath()
      g.moveTo(x, h * 0.12)
      g.lineTo(x + w * 0.16, h * 0.42)
      g.lineTo(x + w * 0.06, h * 0.42)
      g.lineTo(x + w * 0.06, h * 0.78)
      g.lineTo(x - w * 0.06, h * 0.78)
      g.lineTo(x - w * 0.06, h * 0.42)
      g.lineTo(x - w * 0.16, h * 0.42)
      g.fill()
    }
    fill(g, c, w * 0.12, h * 0.85, w * 0.76, h * 0.06)
  }
  add('arrows', 128, 128, (g, w, h) => arrows(g, w, h, 'rgba(18,16,14,.9)'), 0.5, false)
  // Hazard diamonds
  const diamond = (name, c, no, words, glyph, ink = '#111') =>
    add(
      name,
      160,
      160,
      (g, w) => {
        g.translate(w / 2, w / 2)
        g.rotate(Math.PI / 4)
        fill(g, '#ddd9cd', -55, -55, 110, 110)
        fill(g, c, -51, -51, 102, 102)
        g.strokeStyle = ink
        g.lineWidth = 2
        g.strokeRect(-46, -46, 92, 92)
        g.rotate(-Math.PI / 4)
        text(g, words, 0, 16, sans(words.length > 9 ? 12 : 15, 800), ink, 'center')
        text(g, no, 0, 50, sans(23, 800), ink, 'center')
        g.translate(0, -28)
        g.fillStyle = ink
        glyph(g)
      },
      0.35,
    )
  const flame = (g) => {
    g.beginPath()
    g.moveTo(0, -30)
    g.bezierCurveTo(4, -14, 20, -8, 16, 10)
    g.bezierCurveTo(14, 20, -14, 20, -16, 8)
    g.bezierCurveTo(-18, -4, -8, -8, -8, -16)
    g.bezierCurveTo(-4, -12, -2, -8, -1, -4)
    g.bezierCurveTo(4, -12, 2, -22, 0, -30)
    g.fill()
    g.fillRect(-20, 21, 40, 3)
  }
  const drip = (g) => {
    g.save()
    g.rotate(0.3)
    g.fillRect(-26, -20, 22, 8)
    g.rotate(-0.6)
    g.fillRect(4, -20, 22, 8)
    g.restore()
    for (const x of [-10, 12]) for (const y of [-6, 3]) g.fillRect(x, y, 4, 6)
    g.fillRect(-28, 14, 56, 5)
  }
  const bang = (g) => {
    g.font = sans(46, 800)
    g.textAlign = 'center'
    g.fillText('!', 0, 14)
  }
  diamond('flammable', '#b3271c', '3', 'FLAMMABLE', flame, '#f1ece0')
  diamond('corrosive', '#cfccc2', '8', 'CORROSIVE', drip)
  diamond('gas', '#3e7a3c', '2', 'COMPRESSED', flame, '#f1ece0')
  diamond('misc', '#d8d4c8', '9', 'HAZARD', bang)
  // Warning plates
  const plate = (name, head, c, ink, rows) =>
    add(name, 224, 144, (g, w, h) => {
      fill(g, '#dbd8cd', 0, 0, w, h)
      fill(g, c, 5, 5, w - 10, 40)
      text(g, head, w / 2, 37, sans(32, 800), ink, 'center')
      g.strokeStyle = '#111'
      g.lineWidth = 3
      g.strokeRect(5, 5, w - 10, h - 10)
      rows.forEach((r, i) =>
        text(g, r, w / 2, 72 + i * 25, sans(rows.length > 2 ? 18 : 21, 700), '#151515', 'center'),
      )
    })
  plate('danger', 'DANGER', '#a8241a', '#eee', ['HIGH VOLTAGE', 'ISOLATE BEFORE', 'OPENING'])
  plate('caution', 'CAUTION', '#d9a514', '#111', ['HOT SURFACE', 'KEEP CLEAR'])
  plate('notice', 'NOTICE', '#1f4e86', '#eee', ['EAR PROTECTION', 'MUST BE WORN'])
  plate('authorised', 'NO ENTRY', '#a8241a', '#eee', ['AUTHORISED STAFF', 'BEYOND THIS POINT'])
  add('volts', 112, 104, (g, w, h) => {
    g.fillStyle = '#111'
    g.beginPath()
    g.moveTo(w / 2, 2)
    g.lineTo(w - 2, h - 4)
    g.lineTo(2, h - 4)
    g.fill()
    g.fillStyle = '#dcaa17'
    g.beginPath()
    g.moveTo(w / 2, 14)
    g.lineTo(w - 13, h - 11)
    g.lineTo(13, h - 11)
    g.fill()
    g.fillStyle = '#111'
    g.beginPath()
    g.moveTo(60, 32)
    g.lineTo(44, 64)
    g.lineTo(56, 62)
    g.lineTo(48, 86)
    g.lineTo(70, 54)
    g.lineTo(58, 56)
    g.fill()
  })
  add('hazard', 512, 48, (g, w, h) => {
    fill(g, '#cf9d16', 0, 0, w, h)
    g.fillStyle = '#17161a'
    for (let x = -h; x < w + h; x += 64) {
      g.beginPath()
      g.moveTo(x, h)
      g.lineTo(x + h, 0)
      g.lineTo(x + h + 32, 0)
      g.lineTo(x + 32, h)
      g.fill()
    }
  })
  add('reflect', 256, 32, (g, w, h) => {
    for (let x = 0; x < w; x += 64) {
      fill(g, '#b32018', x, 0, 32, h)
      fill(g, '#d8d6cf', x + 32, 0, 32, h)
    }
    for (let y = 0; y < h; y += 8)
      for (let x = (y / 8) % 2 ? 0 : 4; x < w; x += 8) fill(g, 'rgba(0,0,0,.09)', x, y, 4, 8)
  })
  // Stencils
  const ink = 'rgba(17,16,14,.88)'
  const pale = 'rgba(214,208,188,.86)'
  const stencil = (name, rows, c, w = 320, h = 160) =>
    add(
      name,
      w,
      h,
      (g) => rows.forEach(([s, px, y], i) => text(g, s, i % 2 && rows.length > 2 ? 10 : 6, y, sten(px), c)),
      0.8,
      false,
    )
  stencil(
    'lot0',
    [
      ['LOT 47-C', 62, 54],
      ['GROSS 86 KG  NET 71 KG', 27, 92],
      ['STOW AWAY FROM HEAT', 27, 126],
    ],
    ink,
  )
  stencil(
    'lot1',
    [
      ['H.F.C. 0319', 58, 52],
      ['MACHINE PARTS', 38, 96],
      ['OILED / DO NOT TIP', 27, 130],
    ],
    ink,
  )
  stencil(
    'lot2',
    [
      ['STATION KEEL', 54, 50],
      ['CASE 6 OF 14', 38, 94],
      ['KEEP DRY', 38, 136],
    ],
    ink,
  )
  stencil(
    'field0',
    [
      ['FIELD SET 12', 54, 50],
      ['SIGNALS / RELAY', 38, 94],
      ['SER 40-7715-B', 27, 130],
    ],
    pale,
  )
  stencil(
    'field1',
    [
      ['MEDICAL STORES', 48, 48],
      ['REPACK 03 / 29', 38, 94],
      ['2 PERSON LIFT', 27, 130],
    ],
    pale,
  )
  for (const n of ['04', '17', '23', '38', 'A6', 'C2'])
    add(`no${n}`, 128, 112, (g) => text(g, n, 64, 98, sten(122), pale, 'center'), 0.7, false)
  // Drum labels
  const drum = (name, c, head, sub) =>
    add(name, 288, 208, (g, w, h) => {
      fill(g, '#d7d3c6', 0, 0, w, h)
      fill(g, c, 0, 0, w, 58)
      text(g, head, 12, 43, sans(36, 800), '#eee')
      text(g, sub, 12, 82, sans(16))
      lines(g, 12, 94, 160, 6, 9)
      text(g, 'NET 208 L', 12, 176, sans(20, 800))
      text(g, 'BATCH 7-2261', 12, 196, mono(12))
      bars(g, 190, 150, 86, 44)
      g.translate(232, 104)
      g.rotate(Math.PI / 4)
      fill(g, '#b3271c', -24, -24, 48, 48)
      g.rotate(-Math.PI / 4)
      g.scale(0.7, 0.7)
      g.fillStyle = '#eee'
      flame(g)
    })
  drum('drum0', '#96461a', 'VELD 40', 'HEAVY GEAR OIL')
  drum('drum1', '#233f63', 'KORAL D', 'DIESEL TREATMENT')
  drum('drum2', '#38513a', 'SOLVANE', 'INDUSTRIAL DEGREASER')

  // Screens
  const scan = (g, w, h) => {
    for (let y = 0; y < h; y += 3) fill(g, 'rgba(0,0,0,.16)', 0, y, w, 1)
    const v = g.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.7)
    v.addColorStop(0, 'rgba(0,0,0,0)')
    v.addColorStop(1, 'rgba(0,0,0,.45)')
    g.fillStyle = v
    g.fillRect(0, 0, w, h)
  }
  const screen = (name, draw) =>
    add(
      name,
      320,
      200,
      (g, w, h) => {
        draw(g, w, h)
        scan(g, w, h)
      },
      0,
      false,
    )
  screen('scrMap', (g, w, h) => {
    fill(g, '#06141a', 0, 0, w, h)
    for (let l = 0; l < 9; l++) {
      g.strokeStyle = l % 3 ? 'rgba(80,170,160,.35)' : 'rgba(120,210,190,.7)'
      g.beginPath()
      for (let a = 0; a <= 40; a++) {
        const t = (a / 40) * Math.PI * 2
        const r = 14 + l * 15 + Math.sin(t * 3 + l * 0.4) * (4 + l * 1.7) + Math.cos(t * 2 - l * 0.2) * 6
        g[a ? 'lineTo' : 'moveTo'](130 + Math.cos(t) * r * 1.2, 104 + Math.sin(t) * r)
      }
      g.stroke()
    }
    g.strokeStyle = '#d9a441'
    g.lineWidth = 2
    g.beginPath()
    for (const [x, y] of [
      [20, 180],
      [60, 150],
      [90, 154],
      [120, 112],
      [168, 96],
      [190, 60],
    ])
      g.lineTo(x, y)
    g.stroke()
    for (const [x, y] of [
      [60, 150],
      [120, 112],
      [190, 60],
    ])
      g.strokeRect(x - 5, y - 5, 10, 10)
    fill(g, 'rgba(8,24,30,.9)', 236, 0, 84, h)
    text(g, 'SECTOR 7', 242, 18, mono(11, 700), '#8fd8c6')
    for (let i = 0; i < 9; i++)
      text(g, `${(rnd() * 90 + 10).toFixed(2)}`, 242, 40 + i * 16, mono(10), i === 3 ? '#e0a83c' : '#5fa79a')
  })
  screen('scrWave', (g, w, h) => {
    fill(g, '#07110b', 0, 0, w, h)
    g.strokeStyle = 'rgba(70,140,80,.3)'
    for (let x = 0; x < w; x += 20) g.strokeRect(x, 0, 20, h)
    for (let y = 0; y < h; y += 20) g.strokeRect(0, y, w, 20)
    for (const [y0, c, f] of [
      [56, '#7fe08a', 0.11],
      [130, '#e0c04a', 0.05],
    ]) {
      g.strokeStyle = c
      g.lineWidth = 1.8
      g.beginPath()
      for (let x = 0; x < w; x++)
        g.lineTo(x, y0 + Math.sin(x * f) * 20 * Math.exp(-(((x - 160) / 80) ** 2)) + between(-3, 3))
      g.stroke()
    }
    for (let x = 0; x < w; x += 6)
      fill(
        g,
        'rgba(110,220,130,.7)',
        x,
        196 - (8 + 26 * Math.exp(-(((x - 210) / 40) ** 2)) * rnd() + rnd() * 8),
        4,
        40,
      )
    text(g, 'CH1 148.20   GAIN 42', 8, 14, mono(11), '#a5e8ad')
  })
  screen('scrLog', (g, w, h) => {
    fill(g, '#0a0d10', 0, 0, w, h)
    fill(g, '#23425c', 0, 0, w, 15)
    text(g, 'relay-04 : supervisory', 6, 11, mono(10), '#cfe0ec')
    const words = [
      'link up',
      'pump 2 ready',
      'poll ok',
      'valve 14 shut',
      'temp 61.2',
      'door C ajar',
      'retry 3',
      'sync',
      'bus fault',
      'feeder 9 open',
    ]
    for (let i = 0; i < 14; i++) {
      const s = words[(rnd() * words.length) | 0]
      text(
        g,
        `${String(2 + ((i / 5) | 0)).padStart(2, '0')}:${String((i * 7) % 60).padStart(2, '0')}  ${s}`,
        6,
        30 + i * 12,
        mono(10),
        /fault|ajar|retry/.test(s) ? '#e59a4b' : '#9db3b8',
      )
    }
    for (let i = 0; i < 6; i++) {
      fill(g, '#16232b', 190, 28 + i * 27, 120, 20)
      fill(g, i === 4 ? '#c9632f' : '#3f8a7d', 190, 28 + i * 27, between(30, 116), 20)
    }
  })
  screen('scrCams', (g, w, h) => {
    fill(g, '#050607', 0, 0, w, h)
    for (let i = 0; i < 4; i++) {
      const x = (i % 2) * 160 + 2,
        y = ((i / 2) | 0) * 100 + 2
      const s = g.createLinearGradient(x, y, x, y + 96)
      s.addColorStop(0, '#22292b')
      s.addColorStop(0.5, '#59646a')
      s.addColorStop(1, '#30383a')
      g.fillStyle = s
      g.fillRect(x, y, 156, 96)
      g.save()
      g.beginPath()
      g.rect(x, y, 156, 96)
      g.clip()
      const v = between(50, 110)
      g.fillStyle = '#262d30'
      g.beginPath()
      g.moveTo(x, y + 96)
      g.lineTo(x + v - 12, y + 40)
      g.lineTo(x, y + 6)
      g.fill()
      g.fillStyle = '#3d474b'
      g.beginPath()
      g.moveTo(x + 156, y + 96)
      g.lineTo(x + v + 14, y + 40)
      g.lineTo(x + 156, y + 2)
      g.fill()
      for (let k = 0; k < 4; k++)
        fill(g, '#1a1f21', x + v + 20 + k * 22, y + 34 - k * 4, 10 + k * 2, 30 + k * 12)
      g.restore()
      for (let k = 0; k < 500; k++)
        fill(g, `rgba(255,255,255,${rnd() * 0.12})`, x + rnd() * 156, y + rnd() * 96, 1, 1)
      text(g, `CAM ${i + 3}  02:14:${10 + i}`, x + 5, y + 12, mono(9), '#dfe6e4')
    }
  })
  screen('scrVitals', (g, w, h) => {
    fill(g, '#04080c', 0, 0, w, h)
    ;[
      ['#58dd72', 'HR', '71'],
      ['#e6cf4e', 'ABP', '118'],
      ['#5cc7e8', 'SpO2', '97'],
    ].forEach(([c, n, v], i) => {
      const y0 = 40 + i * 62
      g.strokeStyle = c
      g.lineWidth = 2
      g.beginPath()
      for (let x = 0; x < 225; x++) {
        const t = (x % 58) / 58
        const y = i
          ? Math.sin(Math.min(1, t * 1.7) * Math.PI) ** 2 * 26
          : Math.exp(-(((t - 0.4) / 0.025) ** 2)) * 34 -
            Math.exp(-(((t - 0.47) / 0.03) ** 2)) * 9 +
            Math.exp(-(((t - 0.7) / 0.07) ** 2)) * 6
        g.lineTo(x, y0 + 14 - y)
      }
      g.stroke()
      text(g, n, 236, y0 - 14, sans(12), c)
      text(g, v, 236, y0 + 20, sans(38, 600), c)
    })
  })
  // Dials, buttons, keys
  const dial = (name, unit, hot, at) =>
    add(
      name,
      112,
      112,
      (g, w) => {
        g.translate(w / 2, w / 2)
        g.fillStyle = '#ded9ca'
        g.beginPath()
        g.arc(0, 0, 54, 0, 7)
        g.fill()
        g.strokeStyle = hot
        g.lineWidth = 6
        g.beginPath()
        g.arc(0, 0, 43, -0.5, 0.75)
        g.stroke()
        g.strokeStyle = '#111'
        for (let i = 0; i <= 20; i++) {
          const a = 2.35 + (i / 20) * 4.7
          g.lineWidth = i % 5 ? 1 : 3
          g.beginPath()
          g.moveTo(Math.cos(a) * 49, Math.sin(a) * 49)
          g.lineTo(Math.cos(a) * (i % 5 ? 43 : 38), Math.sin(a) * (i % 5 ? 43 : 38))
          g.stroke()
          if (i % 5 === 0)
            text(g, String(i / 2), Math.cos(a) * 29, Math.sin(a) * 29 + 4, sans(11), '#111', 'center')
        }
        text(g, unit, 0, 30, sans(10), '#333', 'center')
        g.rotate(at)
        g.fillStyle = '#9c2015'
        g.beginPath()
        g.moveTo(-12, -3)
        g.lineTo(43, -1)
        g.lineTo(43, 1)
        g.lineTo(-12, 3)
        g.fill()
        g.fillStyle = '#111'
        g.beginPath()
        g.arc(0, 0, 6, 0, 7)
        g.fill()
      },
      0.06,
    )
  dial('dial0', 'BAR', '#b3271c', -2.2)
  dial('dial1', '°C x10', '#b3271c', -0.9)
  dial('dial2', 'VOLTS', '#3e7a3c', -1.4)
  add(
    'keys',
    384,
    144,
    (g, w, h) => {
      fill(g, '#1a1b1c', 0, 0, w, h)
      const rows = ['`1234567890-=', 'QWERTYUIOP[]\\', "ASDFGHJKL;'", 'ZXCVBNM,./']
      const key = (x, y, kw, s = '') => {
        fill(g, '#060607', x, y, kw - 2, 24)
        fill(g, '#36373a', x + 1, y + 1, kw - 5, 20)
        fill(g, '#404246', x + 3, y + 1, kw - 9, 16)
        if (s) text(g, s, x + 6, y + 13, sans(10, 600), '#c3c3bd')
      }
      for (let x = 0; x < 13; x++) key(6 + x * 21.6, 6, 21, '')
      rows.forEach((r, j) =>
        [...r].forEach((s, i) => key(6 + i * 20 + j * 9, 32 + j * 24 - (j ? 0 : 0), 20, s)),
      )
      key(272, 32, 20)
      key(258, 80, 34)
      key(242, 104, 50)
      key(80, 119, 120)
      for (let j = 0; j < 4; j++)
        for (let i = 0; i < 4; i++) key(300 + i * 20, 32 + j * 24, 20, '789/456*123-0.='[j * 4 + i])
      fill(g, '#58c46a', 316, 12, 4, 4)
    },
    0.1,
  )
  const panel = (name, seed) =>
    add(
      name,
      320,
      176,
      (g, w, h) => {
        fill(g, '#52575a', 0, 0, w, h)
        for (let i = 0; i < 4; i++) {
          const x = 8 + i * 78
          g.strokeStyle = '#c8c7bd'
          g.lineWidth = 1.5
          g.strokeRect(x, 16, 70, 150)
          fill(g, '#52575a', x + 6, 10, 46, 10)
          text(
            g,
            [
              ['FEED', 'PUMP', 'VENT', 'LINK'],
              ['MAIN', 'AUX', 'LOAD', 'ALARM'],
            ][seed][i],
            x + 8,
            20,
            sans(10),
            '#dcdad0',
          )
          for (let r = 0; r < 4; r++)
            for (let c = 0; c < 2; c++) {
              const bx = x + 8 + c * 30,
                by = 30 + r * 33
              const kind = (i + r + seed) % 3
              fill(g, '#1b1c1d', bx, by, 24, 20)
              fill(
                g,
                kind === 0 ? ['#a03527', '#c58b1f', '#4d8a4a', '#d8d6cc'][(r + c + i) % 4] : '#2f3235',
                bx + 2,
                by + 2,
                20,
                14,
              )
              fill(g, 'rgba(255,255,255,.2)', bx + 2, by + 2, 20, 2)
              fill(g, '#b9b8ae', bx + 2, by + 23, 18, 2)
            }
        }
      },
      0.25,
    )
  panel('panel0', 0)
  panel('panel1', 1)

  // Paper
  const sheetPaper = (g, w, h, c = '#d9d5c8') => fill(g, c, 0, 0, w, h)
  add(
    'paper0',
    144,
    200,
    (g, w, h) => {
      sheetPaper(g, w, h)
      text(g, 'TRANSFER ORDER', 12, 24, sans(13))
      text(g, 'No. 0447', 100, 24, sans(9))
      lines(g, 12, 36, 120, 5, 8)
      g.strokeStyle = '#444'
      for (let y = 0; y < 8; y++) g.strokeRect(12, 84 + y * 11, 120, 11)
      for (let y = 0; y < 8; y++) lines(g, 16, 89 + y * 11, 60, 1, 8)
      g.strokeStyle = '#233a7a'
      g.lineWidth = 1.6
      g.beginPath()
      for (let x = 0; x < 48; x++)
        g.lineTo(78 + x, 186 + Math.sin(x * 0.5) * (6 - x * 0.1) + Math.sin(x * 0.17) * 3)
      g.stroke()
      g.strokeStyle = 'rgba(160,40,30,.6)'
      g.lineWidth = 3
      g.strokeRect(66, 44, 64, 24)
      text(g, 'RELEASED', 71, 61, sans(11, 800), 'rgba(160,40,30,.65)')
    },
    0.1,
  )
  add(
    'paper1',
    144,
    200,
    (g, w, h) => {
      sheetPaper(g, w, h, '#cfccc0')
      text(g, 'SHIFT LOG', 12, 22, sans(14))
      for (let y = 0; y < 14; y++) {
        fill(g, 'rgba(40,70,120,.35)', 10, 40 + y * 11, 124, 1)
        if (y < 11) {
          g.strokeStyle = '#26325c'
          g.lineWidth = 1
          g.beginPath()
          for (let x = 0; x < between(60, 118); x++)
            g.lineTo(
              14 + x,
              38 + y * 11 - Math.abs(Math.sin(x * 0.55 + y)) * 5 * (Math.sin(x * 0.21 + y * 2) > -0.6 ? 1 : 0),
            )
          g.stroke()
        }
      }
    },
    0.1,
  )
  add(
    'map',
    384,
    272,
    (g, w, h) => {
      sheetPaper(g, w, h, '#cdc9ae')
      for (let k = 0; k < 14; k++) {
        g.strokeStyle = k % 4 ? 'rgba(130,95,55,.5)' : 'rgba(120,80,40,.85)'
        g.beginPath()
        for (let a = 0; a <= 60; a++) {
          const t = (a / 60) * Math.PI * 2,
            r = 10 + k * 15 + Math.sin(t * 3 + k * 0.35) * (3 + k * 1.6) + Math.sin(t * 5) * 4
          g.lineTo(230 + Math.cos(t) * r * 1.15, 120 + Math.sin(t) * r)
        }
        g.stroke()
      }
      g.fillStyle = 'rgba(90,140,160,.75)'
      g.beginPath()
      g.moveTo(0, 190)
      g.bezierCurveTo(90, 170, 110, 240, 190, 228)
      g.bezierCurveTo(260, 216, 300, 260, 384, 240)
      g.lineTo(384, 272)
      g.lineTo(0, 272)
      g.fill()
      g.strokeStyle = 'rgba(40,40,40,.25)'
      g.lineWidth = 1
      for (let x = 0; x < w; x += 32) g.strokeRect(x, 0, 32, h)
      for (let y = 0; y < h; y += 32) g.strokeRect(0, y, w, 32)
      g.strokeStyle = '#a22418'
      g.lineWidth = 3
      g.beginPath()
      g.arc(236, 112, 20, 0, 7)
      g.stroke()
      g.beginPath()
      for (const p of [
        [40, 160],
        [92, 140],
        [150, 146],
        [214, 116],
      ])
        g.lineTo(...p)
      g.stroke()
      fill(g, 'rgba(255,255,255,.35)', 127, 0, 2, h)
      fill(g, 'rgba(0,0,0,.18)', 255, 0, 2, h)
      fill(g, 'rgba(0,0,0,.14)', 0, 135, w, 2)
      text(g, 'SHEET 7 / KEEL SOUND', 10, 18, sans(12), '#222')
    },
    0.15,
  )
  ;[
    ['#7d2f22', 'TIDE', 'WATER AND STONE'],
    ['#23485c', 'FIELD', 'NOTES No. 12'],
    ['#a38a3c', 'ATLAS', 'NORTH COAST'],
  ].forEach(([c, a, b], i) =>
    add(`cover${i}`, 144, 192, (g, w, h) => {
      fill(g, c, 0, 0, w, h)
      g.fillStyle = ['#c9b48c', '#b8c4bd', '#3b3a30'][i]
      g.beginPath()
      if (i === 0) g.arc(72, 124, 42, 0, 7)
      if (i === 1) for (let k = 0; k < 6; k++) g.rect(18 + k * 19, 170 - k * 14, 12, k * 14)
      if (i === 2)
        [
          [0, 192],
          [0, 130],
          [44, 90],
          [82, 134],
          [112, 104],
          [144, 140],
          [144, 192],
        ].forEach((p) => g.lineTo(...p))
      g.fill()
      text(g, a, 12, 46, sans(38, 800), '#e6dfcd')
      text(g, b, 13, 64, sans(10, 600), '#e6dfcd')
    }),
  )
  add('spines', 320, 112, (g, w, h) => {
    let x = 0
    while (x < w) {
      const b = between(14, 32) | 0
      const c = ['#3e4a44', '#6e3228', '#2a3b52', '#8a7b52', '#565349', '#23262a', '#99917e'][(rnd() * 7) | 0]
      fill(g, c, x, 0, b, h)
      fill(g, 'rgba(255,255,255,.15)', x + 1, 0, 2, h)
      fill(g, 'rgba(0,0,0,.4)', x + b - 2, 0, 2, h)
      fill(g, '#d9d4c2', x + 4, 14, b - 9, 26)
      g.save()
      g.translate(x + b / 2 + 4, 104)
      g.rotate(-Math.PI / 2)
      text(g, ['PLANT 3', 'LEDGER', 'REPAIRS', 'KEEL', 'WIRING'][(rnd() * 5) | 0], 0, 0, sans(10), '#cfc9b6')
      g.restore()
      x += b
    }
  })
  // Vehicle parts
  const reg = (name, s) =>
    add(name, 224, 52, (g, w, h) => {
      fill(g, '#1a1a1a', 0, 0, w, h)
      fill(g, '#d2cfc2', 3, 3, w - 6, h - 6)
      fill(g, '#2b4b73', 3, 3, 22, h - 6)
      text(g, 'NK', 14, 43, sans(11), '#ddd', 'center')
      text(g, s, 126, 43, cond(50), '#15161a', 'center')
    })
  reg('reg0', 'KH 47 219')
  reg('reg1', 'TR 80 364')
  add(
    'tail',
    128,
    96,
    (g, w, h) => {
      fill(g, '#6d1511', 0, 0, w, h)
      fill(g, '#a4540f', 0, 0, w, 28)
      fill(g, '#b5b0a6', 0, 66, 60, 30)
      for (let x = 0; x < w; x += 6) fill(g, 'rgba(255,190,160,.16)', x, 0, 2, h)
      for (let y = 0; y < h; y += 6) fill(g, 'rgba(0,0,0,.22)', 0, y, w, 2)
      fill(g, '#121212', 0, 27, w, 3)
      fill(g, '#121212', 0, 63, w, 3)
    },
    0.05,
  )
  add(
    'head',
    160,
    112,
    (g, w, h) => {
      const r = g.createRadialGradient(80, 52, 5, 80, 56, 88)
      r.addColorStop(0, '#f2efe2')
      r.addColorStop(0.35, '#8f9290')
      r.addColorStop(0.7, '#c9cac4')
      r.addColorStop(1, '#4d5050')
      g.fillStyle = r
      g.fillRect(0, 0, w, h)
      for (let x = 0; x < w; x += 9) {
        fill(g, 'rgba(255,255,255,.32)', x, 0, 3, h)
        fill(g, 'rgba(0,0,0,.24)', x + 5, 0, 2, h)
      }
      for (const y of [36, 74]) fill(g, 'rgba(0,0,0,.25)', 0, y, w, 2)
    },
    0.02,
  )
  add(
    'haul0',
    512,
    160,
    (g) => {
      text(g, 'HALVEN', 8, 94, sans(112, 800), '#c9c4b2')
      fill(g, '#c9c4b2', 10, 108, 470, 6)
      text(g, 'FREIGHT  ·  COLD STORE  ·  KEEL SOUND', 10, 144, sans(23, 600), '#c9c4b2')
    },
    0.6,
    false,
  )
  add(
    'haul1',
    512,
    160,
    (g) => {
      text(g, 'ORSK LINE', 6, 92, sans(94, 800), '#7a2418')
      fill(g, '#7a2418', 8, 108, 480, 6)
      text(g, 'OVERLAND CARRIERS   DEPOT 9', 10, 144, sans(26, 600), '#332f2a')
    },
    0.6,
    false,
  )
  add(
    'extLabel',
    176,
    224,
    (g, w, h) => {
      fill(g, '#d5d0c2', 0, 0, w, h)
      fill(g, '#1d1c1c', 0, 0, w, 44)
      text(g, 'DRY POWDER 6 KG', w / 2, 29, sans(18, 800), '#e6e1d3', 'center')
      ;['1  PULL PIN', '2  AIM LOW', '3  SQUEEZE'].forEach((s, i) => {
        fill(g, '#a8241a', 10, 56 + i * 34, w - 20, 28)
        text(g, s, 20, 76 + i * 34, sans(16, 800), '#eee')
      })
      text(g, 'FIRE CLASS  A  B  C', 12, 178, sans(14, 800))
      lines(g, 12, 188, 150, 4, 8)
    },
    0.2,
  )
  add('tag', 80, 144, (g, w, h) => {
    fill(g, '#c5a63a', 0, 0, w, h)
    text(g, 'INSPECTED', w / 2, 40, sans(11, 800), '#111', 'center')
    lines(g, 10, 54, 60, 7, 11)
  })
  add('nameplate', 192, 112, (g, w, h) => {
    fill(g, '#8d8f8b', 0, 0, w, h)
    fill(g, '#26282a', 4, 4, w - 8, h - 8)
    text(g, 'NORDREN', 14, 32, sans(24, 800), '#c6c7c0')
    ;['MODEL  GX-48', 'SERIAL 7 0922 441', '48 kVA  400 V  50 Hz', '1500 RPM  1 180 KG'].forEach((s, i) =>
      text(g, s, 14, 50 + i * 14, mono(11), '#b8b9b2'),
    )
  })
  add(
    'sealTape',
    384,
    36,
    (g, w, h) => {
      fill(g, 'rgba(150,112,60,.93)', 0, 0, w, h)
      for (let x = 0; x < w; x += 128) text(g, 'HALVEN SEALED', x + 6, 24, sans(14, 800), 'rgba(120,30,20,.8)')
      fill(g, 'rgba(255,255,255,.12)', 0, 5, w, 4)
    },
    0.12,
  )
  add('medic', 96, 96, (g, w) => {
    fill(g, '#d5d2c7', 0, 0, w, w)
    fill(g, '#2f7a5a', 36, 10, 24, 76)
    fill(g, '#2f7a5a', 10, 36, 76, 24)
  })
  // Stains
  add(
    'blob',
    128,
    128,
    (g, w) => {
      const d = g.createImageData(w, w)
      for (let y = 0; y < w; y++)
        for (let x = 0; x < w; x++) {
          const f = (v) => {
            const t = Math.min(1, Math.min(v, w - 1 - v) / 30)
            return t * t * (3 - 2 * t)
          }
          d.data[(y * w + x) * 4 + 3] = 255 * f(x) * f(y)
        }
      g.putImageData(d, 0, 0)
    },
    0,
    false,
  )
  const runs = (name, c, n) =>
    add(
      name,
      160,
      224,
      (g, w, h) => {
        for (let i = 0; i < n; i++) {
          const x = between(12, w - 12),
            l = between(0.25, 1) * (h - 10),
            b = between(1.5, 9)
          const s = g.createLinearGradient(0, 0, 0, l)
          s.addColorStop(0, `rgba(${c},.6)`)
          s.addColorStop(0.3, `rgba(${c},.32)`)
          s.addColorStop(1, `rgba(${c},0)`)
          g.fillStyle = s
          g.filter = 'blur(1.6px)'
          g.fillRect(x - b / 2, 2, b, l)
          g.filter = 'none'
        }
      },
      0,
      false,
    )
  runs('rustRuns', '92,44,16', 16)
  runs('dirtRuns', '26,22,17', 20)
  add(
    'oil',
    224,
    224,
    (g, w) => {
      g.filter = 'blur(5px)'
      for (let i = 0; i < 26; i++) {
        const a = rnd() * 7,
          r = rnd() ** 1.6 * 70
        g.fillStyle = `rgba(14,12,10,${between(0.25, 0.6)})`
        g.beginPath()
        g.ellipse(w / 2 + Math.cos(a) * r, w / 2 + Math.sin(a) * r, between(6, 34), between(6, 26), a, 0, 7)
        g.fill()
      }
      g.filter = 'none'
    },
    0,
    false,
  )
  add(
    'grime',
    256,
    256,
    (g, w) => {
      g.filter = 'blur(3px)'
      for (let i = 0; i < 900; i++) {
        const x = between(8, w - 8),
          y = between(8, w - 8)
        const edge = Math.min(1, Math.min(x, y, w - x, w - y) / 50)
        g.fillStyle = `rgba(30,24,17,${0.22 * rnd() * edge})`
        g.beginPath()
        g.ellipse(x, y, between(2, 20), between(2, 9), rnd() * 7, 0, 7)
        g.fill()
      }
      g.filter = 'none'
    },
    0,
    false,
  )
  add(
    'scuffs',
    256,
    160,
    (g, w, h) => {
      for (let i = 0; i < 90; i++) {
        const x = between(20, w - 20),
          y = between(14, h - 14),
          a = between(-0.4, 0.4) + (rnd() > 0.8 ? 1 : 0),
          l = between(5, 60)
        g.strokeStyle = `rgba(${rnd() > 0.45 ? '205,200,188' : '20,18,16'},${between(0.1, 0.55)})`
        g.lineWidth = between(0.5, 2.2)
        g.beginPath()
        g.moveTo(x, y)
        g.lineTo(Math.min(w - 4, x + Math.cos(a) * l), Math.max(4, Math.min(h - 4, y + Math.sin(a) * l)))
        g.stroke()
      }
    },
    0,
    false,
  )
  add(
    'mesh',
    128,
    128,
    (g, w) => {
      g.strokeStyle = '#191b1c'
      g.lineWidth = 5
      for (let x = -w; x < w * 2; x += 16) {
        g.beginPath()
        g.moveTo(x, 0)
        g.lineTo(x + w, w)
        g.moveTo(x, 0)
        g.lineTo(x - w, w)
        g.stroke()
      }
    },
    0,
    false,
  )
  add(
    'bolt',
    32,
    32,
    (g) => {
      g.translate(16, 16)
      g.fillStyle = 'rgba(0,0,0,.45)'
      g.beginPath()
      g.arc(0, 1, 15, 0, 7)
      g.fill()
      g.fillStyle = '#9b9c98'
      g.beginPath()
      for (let i = 0; i < 6; i++) g.lineTo(Math.cos(i * 1.0472) * 11, Math.sin(i * 1.0472) * 11)
      g.fill()
      fill(g, 'rgba(255,255,255,.4)', -7, -9, 14, 3)
      fill(g, 'rgba(0,0,0,.4)', -7, 6, 14, 3)
    },
    0,
    false,
  )
  add('white', 32, 32, (g, w) => fill(g, '#fff', 0, 0, w, w), 0, false)

  // Shelf packing, tallest first
  const gap = 6
  const spots = {}
  let x = gap,
    y = gap,
    row = 0
  for (const s of [...list].sort((a, b) => b.h - a.h || b.w - a.w)) {
    if (x + s.w + gap > S) {
      x = gap
      y += row + gap * 2
      row = 0
    }
    row = Math.max(row, s.h)
    if (y + s.h > H) throw new Error('The sheet is full at ' + s.name)
    const c = new OffscreenCanvas(s.w, s.h)
    const g = c.getContext('2d')
    g.save()
    s.draw(g, s.w, s.h)
    g.restore()
    if (s.wear) {
      if (s.edge) {
        // Handling marks and yellowing stay on the label; paper loss eats into it.
        g.globalCompositeOperation = 'source-atop'
        for (let i = 0; i < s.w * s.h * 0.004 * s.wear; i++)
          fill(g, `rgba(60,45,25,${rnd() * 0.3})`, rnd() * s.w, rnd() * s.h, between(1, 7), between(1, 3))
      }
      g.globalCompositeOperation = 'destination-out'
      for (let i = 0; i < s.w * s.h * 0.006 * s.wear; i++) {
        const near = s.edge && rnd() < 0.6
        const px = near && rnd() < 0.5 ? (rnd() < 0.5 ? rnd() * 5 : s.w - rnd() * 5) : rnd() * s.w
        const py = near && px > 5 && px < s.w - 5 ? (rnd() < 0.5 ? rnd() * 4 : s.h - rnd() * 4) : rnd() * s.h
        g.fillStyle = `rgba(0,0,0,${between(0.3, 1)})`
        g.beginPath()
        g.ellipse(px, py, between(0.4, 2.8), between(0.4, 1.8), rnd() * 7, 0, 7)
        g.fill()
      }
      g.strokeStyle = 'rgba(0,0,0,.7)'
      for (let i = 0; i < 26 * s.wear; i++) {
        g.lineWidth = between(0.4, 1.3)
        g.beginPath()
        const px = rnd() * s.w,
          py = rnd() * s.h
        g.moveTo(px, py)
        g.lineTo(px + between(-40, 40), py + between(-14, 14))
        g.stroke()
      }
    }
    if (s.name === 'white' || s.name.startsWith('scr'))
      for (const [ox, oy] of [
        [-3, 0],
        [3, 0],
        [0, -3],
        [0, 3],
      ])
        out.drawImage(c, x + ox, y + oy)
    out.drawImage(c, x, y)
    spots[s.name] = [x, y, s.w, s.h]
    x += s.w + gap * 2
  }
  const b = new Uint8Array(await (await sheet.convertToBlob({ type: 'image/png' })).arrayBuffer())
  let str = ''
  for (let i = 0; i < b.length; i += 32768) str += String.fromCharCode(...b.subarray(i, i + 32768))
  return { spots, used: y + row, png: btoa(str) }
}
