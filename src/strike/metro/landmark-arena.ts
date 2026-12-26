/**
 * Tideglass Arena: an open-roofed football ground. A stone and glass bowl, two tiers of seats cut by
 * stair aisles, a marked pitch, a canopy of glass petals on raked steel, a scoreboard and four lamp masts.
 */
import { Face } from './facades'
import {
  annulus,
  around,
  box,
  curb,
  disc,
  face,
  flag,
  lattice,
  lettering,
  lift,
  rail,
  TAU,
} from './landmark-kit'
import { oval, tint, type Mesher, type P, type V, type Volume } from './roofs'

/** half axes of the outer wall */
const X = 61,
  Z = 49
/** pitch wall, concourse front, upper tier front and upper tier back, as half axes */
const E0: P = [41, 31],
  E1: P = [48.6, 37.6],
  E2: P = [50.4, 39.4],
  E3: P = [58, 46]
const FLOOR = 1.4
/** the three petals left out at the west end, where the scoreboard stands */
const gap = (i: number) => i >= 9 && i <= 11

const ring = (rx: number, rz: number, n = 80) => oval(0, 0, rx, rz, n)
const at = (e: P, a: number, y: number): V => around(0, 0, e[0], e[1], a, y)
const between = (a: P, b: P, k: number): P => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]

/** Twenty blocks of seats, a narrow stair on every boundary between them. */
function sections() {
  const out: { a: number; b: number; block: number; aisle: boolean }[] = [],
    step = TAU / 20,
    aisle = 0.03
  for (let s = 0; s < 20; s++) {
    const from = s * step - step / 2
    out.push({ a: from - aisle / 2, b: from + aisle / 2, block: s, aisle: true })
    const seats = (step - aisle) / 2
    for (let k = 0; k < 2; k++)
      out.push({
        a: from + aisle / 2 + k * seats,
        b: from + aisle / 2 + (k + 1) * seats,
        block: s,
        aisle: false,
      })
  }
  return out
}

/** A quad of the stands between two angles: `up` for a tread, otherwise a riser looking at the pitch. */
function slice(m: Mesher, a: number, b: number, lo: P, hi: P, y0: number, y1: number) {
  const pts: V[] = [at(lo, a, y0), at(lo, b, y0), at(hi, b, y1), at(hi, a, y1)],
    mid = (a + b) / 2
  face(m, pts, y0 === y1 ? [0, 1, 0] : [-Math.cos(mid) / lo[0], 0, -Math.sin(mid) / lo[1]])
}

const shirts = [
  '#eae6dc',
  '#d4503c',
  '#2f6fb0',
  '#e8b83c',
  '#26272d',
  '#3f9a72',
  '#d9d2bf',
  '#c96a45',
  '#2d8a86',
]

function stands(m: Mesher, rnd: () => number) {
  const teal = tint('#2f7f7c'),
    clay = tint('#c96a45'),
    cream = tint('#ddd2bc'),
    concrete = tint('#9d9a92'),
    pale = tint('#c9c5ba'),
    dark = tint('#1c1d1f')
  const parts = sections()
  const tiers = [
    { from: E0, to: E1, rows: 8, y: 2.6, rise: 0.75, below: FLOOR },
    { from: E2, to: E3, rows: 9, y: 10.6, rise: 0.85, below: 9.2 },
  ]
  tiers.forEach((tier, upper) => {
    for (let k = 0; k < tier.rows; k++) {
      const front = between(tier.from, tier.to, k / tier.rows),
        back = between(tier.from, tier.to, (k + 1) / tier.rows),
        step = between(front, back, 0.38),
        y = tier.y + k * tier.rise,
        under = k ? y - tier.rise : tier.below
      for (const p of parts) {
        // the fascia under the front row is painted apart, below
        if (p.aisle) {
          if (k) slice(m.paint(concrete), p.a, p.b, front, front, under, y)
          slice(m.paint(k % 2 ? pale : concrete), p.a, p.b, front, back, y, y)
          continue
        }
        // a way out half way up every fourth block
        const exit = !upper && p.block % 4 === 2 && k >= 4 && k <= 6
        const seat = upper
          ? k >= 3 && k <= 5 && p.block % 2
            ? cream
            : p.block % 2
              ? teal
              : clay
          : p.block % 5 === 0
            ? clay
            : teal
        if (k)
          slice(
            m.paint(exit ? dark : [seat[0] * 0.78, seat[1] * 0.78, seat[2] * 0.78]),
            p.a,
            p.b,
            front,
            front,
            under,
            y,
          )
        slice(m.paint(exit ? dark : concrete), p.a, p.b, front, step, y, y)
        slice(m.paint(exit ? dark : seat), p.a, p.b, step, back, y, y)
        if (exit) continue
        // spectators: one tapering shape each, leaning into the seat. Small triangles are costly to
        // shade, so there are no more than it takes to read as a crowd.
        const row = between(front, back, 0.72),
          wide = (p.b - p.a) * ((row[0] + row[1]) / 2),
          seats = Math.floor(wide / 0.72)
        for (let i = 0; i < seats; i++) {
          if (rnd() > 0.28) continue
          const a = p.a + ((i + 0.5) / seats) * (p.b - p.a),
            half = 0.25 / ((row[0] + row[1]) / 2),
            lean = between(front, back, 0.9),
            high = 0.68 + rnd() * 0.22
          m.paint(tint(shirts[Math.floor(rnd() * shirts.length)]))
          face(
            m,
            [at(row, a - half * 1.4, y), at(row, a + half * 1.4, y), at(lean, a, y + high * 1.25)],
            [-Math.cos(a), 1, -Math.sin(a)],
          )
        }
      }
    }
  })
  // fronts of the tiers: advertising boards round the pitch and along the concourse
  const boards = ['#1f6f73', '#e9e4d6', '#b4452f', '#173a5e', '#e0a83a']
  parts.forEach((p, i) => {
    const colour = tint(boards[(i * 7) % boards.length])
    slice(m.paint(colour, i % 3 ? Face.plain : Face.lamp), p.a, p.b, E0, E0, FLOOR, 2.6)
    slice(m.paint(concrete), p.a, p.b, E1, E1, tiers[0].y + 7 * 0.75, 9.2)
    slice(m.paint(pale), p.a, p.b, E1, E2, 9.2, 9.2)
    slice(
      m.paint(tint(boards[(i * 3 + 1) % boards.length]), i % 4 ? Face.plain : Face.lamp),
      p.a,
      p.b,
      E2,
      E2,
      9.2,
      10.6,
    )
    // the wall behind the top row
    slice(m.paint(concrete), p.a, p.b, E3, E3, 10.6 + 8 * 0.85, 20)
  })
  m.paint(tint('#dfe3e4'), Face.metal)
  rail(m, lift(ring(E2[0], E2[1], 56), 10.6), 1.05, 3.6, true, 0.16)
}

/** A painted line on the turf from (x0, z0) to (x1, z1). */
function line(m: Mesher, x0: number, z0: number, x1: number, z1: number, w = 0.42) {
  const l = Math.hypot(x1 - x0, z1 - z0),
    sx = (-(z1 - z0) / l) * (w / 2),
    sz = ((x1 - x0) / l) * (w / 2),
    y = FLOOR + 0.16
  face(
    m,
    [
      [x0 + sx, y, z0 + sz],
      [x1 + sx, y, z1 + sz],
      [x1 - sx, y, z1 - sz],
      [x0 - sx, y, z0 - sz],
    ],
    [0, 1, 0],
  )
}
function arc(m: Mesher, cx: number, cz: number, r: number, from: number, to: number, n = 16) {
  for (let i = 0; i < n; i++) {
    const a = from + ((to - from) * i) / n,
      b = from + ((to - from) * (i + 1)) / n
    line(m, cx + Math.cos(a) * r, cz + Math.sin(a) * r, cx + Math.cos(b) * r, cz + Math.sin(b) * r)
  }
}

const HALF = 30,
  WIDE = 18.5
function pitch(m: Mesher) {
  // mown in bands, and lit at night by the ground's own lamps. A lamp surface is glossy, so a flat
  // one throws the sun back as a white sheet: each band is shaded as a shallow cushion instead,
  // which breaks that glare into a soft sheen.
  for (let i = 0; i < 10; i++) {
    const w = (HALF * 2) / 10,
      x = -HALF + i * w,
      edge = WIDE + 1
    m.paint(tint(i % 2 ? '#579b3c' : '#43832d', 0.56), Face.lamp).poly([
      [x, FLOOR + 0.08, -edge],
      [x, FLOOR + 0.08, edge],
      [x + w, FLOOR + 0.08, edge],
      [x + w, FLOOR + 0.08, -edge],
    ])
    m.bend([
      [-0.55, 1, -0.55],
      [-0.55, 1, 0.55],
      [0.55, 1, 0.55],
      [0.55, 1, -0.55],
    ])
  }
  const goalLine = HALF - 1,
    touch = WIDE - 0.3
  m.paint(tint('#f2f5ea'))
  for (const s of [-1, 1]) {
    line(m, -goalLine, s * touch, goalLine, s * touch)
    line(m, s * goalLine, -touch, s * goalLine, touch)
    // penalty area, goal area, spot and arc
    for (const [deep, half] of [
      [9.4, 11.4],
      [3.4, 5.6],
    ]) {
      line(m, s * (goalLine - deep), -half, s * (goalLine - deep), half)
      for (const z of [-half, half]) line(m, s * (goalLine - deep), z, s * goalLine, z)
    }
    line(m, s * (goalLine - 6.4) - 0.35, 0, s * (goalLine - 6.4) + 0.35, 0, 0.7)
    const mid = s > 0 ? Math.PI : 0
    arc(m, s * (goalLine - 6.4), 0, 5.4, mid - 0.98, mid + 0.98, 8)
    for (const z of [-1, 1]) {
      const a = Math.atan2(-z, -s)
      arc(m, s * goalLine, z * touch, 1.4, a - Math.PI / 4, a + Math.PI / 4, 4)
    }
  }
  line(m, 0, -touch, 0, touch)
  arc(m, 0, 0, 5.6, 0, TAU, 36)
  line(m, -0.4, 0, 0.4, 0, 0.8)
  for (const s of [-1, 1]) {
    // goals with their nets
    const x = s * goalLine,
      back = s * (goalLine + 2)
    m.paint(tint('#ffffff'))
    for (const z of [-3.4, 3.4]) {
      m.beam([x, FLOOR, z], [x, FLOOR + 2.5, z], 0.28)
      m.beam([x, FLOOR + 2.5, z], [back, FLOOR + 1.9, z], 0.14).beam(
        [back, FLOOR, z],
        [back, FLOOR + 1.9, z],
        0.14,
      )
    }
    m.beam([x, FLOOR + 2.5, -3.4], [x, FLOOR + 2.5, 3.4], 0.28)
    m.paint(tint('#cfd4d2'))
    m.beam([back, FLOOR + 1.9, -3.4], [back, FLOOR + 1.9, 3.4], 0.1)
    for (let z = -2.55; z < 3; z += 0.85) {
      m.beam([back, FLOOR, z], [back, FLOOR + 1.9, z], 0.05).beam(
        [x, FLOOR + 2.5, z],
        [back, FLOOR + 1.9, z],
        0.05,
      )
    }
    // corner flags
    for (const z of [-touch, touch]) {
      m.paint(tint('#e8e4da')).beam([x, FLOOR, z], [x, FLOOR + 1.7, z], 0.1)
      m.paint(tint('#e0a83a'), Face.cloth).poly([
        [x, FLOOR + 1.25, z],
        [x - s * 0.8, FLOOR + 1.35, z],
        [x - s * 0.8, FLOOR + 1.65, z],
        [x, FLOOR + 1.7, z],
      ])
    }
  }
  m.paint(tint('#a5563a')).deck(ring(E0[0], E0[1]), FLOOR)
  // dugouts either side of the players' tunnel
  for (const x of [-9, 9]) {
    m.paint(tint('#2a2e33'), Face.metal).box(x, 24.4, 8, 0.3, FLOOR, 3.3)
    for (const s of [-4, 4]) m.box(x + s, 23.5, 0.25, 2, FLOOR, 3.3)
    m.paint(tint('#7fb4c0'), Face.glass).box(x, 23.5, 8.4, 2.4, 3.3, 3.5)
    m.paint(tint('#d8d4c8')).box(x, 23.9, 7.4, 0.6, FLOOR, 2)
  }
  m.paint(tint('#9d9a92')).box(0, 29.6, 4.6, 4, FLOOR, 3.5)
  m.paint(tint('#121314')).box(0, 27.55, 3, 0.2, FLOOR, 3.1)
}

/** The stone base, the glazed gallery above it and the ring of the rim. */
function shell(m: Mesher) {
  const stone = tint('#cdbb9f'),
    clay = tint('#c96a45'),
    glass = tint('#2c7a80'),
    deck = tint('#a7a398')
  m.paint(stone, Face.arched).walls(ring(X, Z), -2, ring(X, Z), 11, true)
  m.paint(stone)
  curb(m, ring(X + 0.5, Z + 0.5), ring(X - 0.2, Z - 0.2), -2, 0.9)
  m.paint(clay)
  curb(m, ring(X + 2, Z + 2), ring(X - 0.2, Z - 0.2), 10.4, 11.05)
  annulus(m, ring(X + 2, Z + 2), ring(X - 0.2, Z - 0.2), 10.4, -1)
  m.paint(glass, Face.glass).walls(ring(X, Z), 11, ring(X, Z), 20, true)
  m.paint(stone)
  curb(m, ring(X + 0.25, Z + 0.25), ring(X - 0.2, Z - 0.2), 15.3, 15.7)
  curb(m, ring(X + 0.7, Z + 0.7), ring(X - 0.6, Z - 0.6), 20, 21)
  m.paint(deck)
  annulus(m, ring(X - 0.6, Z - 0.6), ring(E3[0], E3[1]), 20)
  m.paint(tint('#dfe3e4'), Face.metal)
  rail(m, lift(ring(E3[0] + 0.2, E3[1] + 0.2, 56), 20), 1.05, 3.6, true, 0.16)
  m.paint(tint('#ffd9a0'), Face.lamp).walls(
    ring(X + 0.75, Z + 0.75),
    19.3,
    ring(X + 0.75, Z + 0.75),
    19.75,
    true,
  )
}

/** Glass petals on steel arms, tied tip to tip, on stone piers that run to the ground. */
function canopy(m: Mesher) {
  const stone = tint('#cdbb9f'),
    glass = tint('#2c7a80'),
    soffit = tint('#cfd5d3'),
    steel = tint('#dfe3e4')
  const skin = (a: number, da: number, k: number, y: number): V => around(0, 0, X * k, Z * k, a + da, y)
  const tip = (i: number) => skin((i / 20) * TAU, 0, 0.75, 30.4)
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU,
      edge = a - TAU / 40
    // the pier on the boundary below this petal
    const foot = skin(edge, 0, 1.038, 0),
      head = skin(edge, 0, 1.022, 24.5)
    m.paint(stone).box(foot[0], foot[2], 2.6, 2.6, -2, 1.6).beam(foot, head, 1.7, 1.15)
    m.paint(stone).box(head[0], head[2], 1.6, 1.6, head[1], head[1] + 0.8)
    // its arms reach to the near shoulder of each neighbouring petal
    m.paint(steel, Face.metal)
    for (const side of [-1, 1]) {
      const j = (i + (side < 0 ? 19 : 0)) % 20
      if (gap(j)) continue
      const node = skin((j / 20) * TAU, -side * 0.1, 0.9, 28)
      m.beam(skin(edge, 0, 1.02, 21.5), node, 0.55, 0.45).beam(head, node, 0.26)
    }
    if (gap(i)) continue
    const base = [skin(a, -0.13, 1, 20.9), skin(a, 0.13, 1, 20.9)],
      mid = [skin(a, -0.1, 0.9, 28.4), skin(a, 0.1, 0.9, 28.4)],
      end = tip(i)
    const low = ([x, y, z]: V): V => [x, y - 0.3, z]
    m.paint(glass, Face.glass)
    face(m, [base[0], base[1], mid[1], mid[0]], [0, 1, 0])
    face(m, [mid[0], mid[1], end], [0, 1, 0])
    m.paint(soffit)
    face(m, [low(base[0]), low(base[1]), low(mid[1]), low(mid[0])], [0, -1, 0])
    face(m, [low(mid[0]), low(mid[1]), low(end)], [0, -1, 0])
    m.paint(stone)
    m.beam(base[0], mid[0], 0.55).beam(mid[0], end, 0.45).beam(base[1], mid[1], 0.55).beam(mid[1], end, 0.45)
    const half = (p: V, q: V, k = 0.5): V => [
      p[0] + (q[0] - p[0]) * k,
      p[1] + (q[1] - p[1]) * k,
      p[2] + (q[2] - p[2]) * k,
    ]
    m.paint(steel, Face.metal)
    const foot_ = half(base[0], base[1]),
      knee = half(mid[0], mid[1])
    m.beam(foot_, knee, 0.34).beam(knee, end, 0.26).beam(mid[0], mid[1], 0.34)
    m.beam(half(base[0], mid[0]), half(base[1], mid[1]), 0.24)
    m.paint(tint('#fff1c8'), Face.lamp).box(end[0], end[2], 0.9, 0.9, end[1] - 0.75, end[1] - 0.3)
    if (!gap((i + 1) % 20)) m.paint(steel, Face.metal).beam(end, tip((i + 1) % 20), 0.14)
  }
}

/** Seven bars, lettered the usual way, for the figures on the board. */
const bars: Record<string, string> = { '0': 'abcdef', '1': 'bc', '2': 'abged', '4': 'fgbc', '7': 'abc' }

/** The board over the west end: facing the pitch, on two columns braced back to the rim. */
function scoreboard(m: Mesher) {
  const x = -57.4,
    steel = tint('#32363c'),
    white = tint('#f4f7ff')
  const panel = (lift_: number, z0: number, z1: number, y0: number, y1: number, out = 1) =>
    face(
      m,
      [
        [x + lift_ * out, y0, z0],
        [x + lift_ * out, y0, z1],
        [x + lift_ * out, y1, z1],
        [x + lift_ * out, y1, z0],
      ],
      [out, 0, 0],
    )
  m.paint(steel, Face.metal).box(x, 0, 1.5, 26, 21.6, 32)
  for (const z of [-9, 9]) {
    m.beam([x, 17, z], [x, 21.8, z], 1.2)
    m.beam([x - 0.6, 29, z], [-60.3 * Math.sqrt(1 - (z / 48.6) ** 2), 20.8, z], 0.6)
  }
  m.paint(tint('#14305c'), Face.lamp)
  panel(0.79, -12.2, 12.2, 22.3, 31.3)
  // HOME 2 : 1 AWAY, as the viewer on the pitch reads it: their right is -z
  const digit = (ch: string, z: number, y: number, w: number, h: number, t: number) => {
    const u = w / 2,
      v = h / 2
    const seg: Record<string, [number, number, number, number]> = {
      a: [-u, u, v - t, v],
      b: [u - t, u, 0, v],
      c: [u - t, u, -v, 0],
      d: [-u, u, -v, -v + t],
      e: [-u, -u + t, -v, 0],
      f: [-u, -u + t, 0, v],
      g: [-u, u, -t / 2, t / 2],
    }
    for (const s of bars[ch]) {
      const [a, b, c, d] = seg[s]
      panel(0.85, z - b, z - a, y + c, y + d)
    }
  }
  m.paint(white, Face.lamp)
  digit('2', 4.6, 27, 3.2, 5.4, 0.75)
  digit('1', -4.6, 27, 3.2, 5.4, 0.75)
  for (const y of [25.8, 28.2]) panel(0.85, -0.45, 0.45, y - 0.45, y + 0.45)
  '74'.split('').forEach((ch, i) => digit(ch, 0.9 - i * 1.8, 23.3, 1.2, 1.7, 0.32))
  m.paint(tint('#d4603f'), Face.lamp)
  panel(0.85, 7.6, 11.4, 23, 30.6)
  m.paint(tint('#2fb1a8'), Face.lamp)
  panel(0.85, -11.4, -7.6, 23, 30.6)
  // the back carries the ground's mark: three tides
  m.paint(tint('#5fd8e6'), Face.lamp)
  for (const [y, wide] of [
    [29, 9],
    [26.6, 11],
    [24.2, 9],
  ])
    for (let i = 0; i < 12; i++) {
      const z = (k: number) => -wide + (k / 12) * wide * 2,
        h = (k: number) => y + Math.sin((k / 12) * TAU * 1.5) * 0.8
      face(
        m,
        [
          [x - 0.79, h(i), z(i)],
          [x - 0.79, h(i + 1), z(i + 1)],
          [x - 0.79, h(i + 1) + 0.65, z(i + 1)],
          [x - 0.79, h(i) + 0.65, z(i)],
        ],
        [-1, 0, 0],
      )
    }
}

/** A braced mast with a railed deck and a tilted bank of lamps turned on the pitch. */
function floodlight(m: Mesher, x: number, z: number) {
  const steel = tint('#aeb4b8'),
    far = Math.hypot(x, z),
    dx = -x / far,
    dz = -z / far,
    tilt = 0.36,
    n: V = [dx * Math.cos(tilt), -Math.sin(tilt), dz * Math.cos(tilt)],
    t: V = [-dz, 0, dx],
    v: V = [dx * Math.sin(tilt), Math.cos(tilt), dz * Math.sin(tilt)],
    c: V = [x + dx * 1.2, 45.4, z + dz * 1.2]
  const p = (u: number, w: number, off: number): V => [
    c[0] + t[0] * u + v[0] * w + n[0] * off,
    c[1] + t[1] * u + v[1] * w + n[1] * off,
    c[2] + t[2] * u + v[2] * w + n[2] * off,
  ]
  m.paint(tint('#8f8b82')).box(x, z, 4.6, 4.6, -2, 1)
  m.paint(steel, Face.metal)
  lattice(m, x, z, 1, 41, 3.4, 1.6, 6)
  m.box(x, z, 4.6, 4.6, 41, 41.35)
  rail(m, lift(oval(x, z, 2.9, 2.9, 8, Math.PI / 8), 41.35), 1.1, 2.3, true, 0.12)
  for (const u of [-3, 0, 3]) m.beam([x, 41.2, z], p(u, -2, -0.3), 0.3)
  m.beam([x, 41.2, z], p(0, 2.4, -0.3), 0.24)
  const rim: [number, number][] = [
    [-4.7, -3],
    [4.7, -3],
    [4.7, 3],
    [-4.7, 3],
  ]
  m.paint(tint('#2b2f34'), Face.metal)
  face(
    m,
    rim.map(([u, w]) => p(u, w, 0)),
    n,
  )
  face(
    m,
    rim.map(([u, w]) => p(u, w, -0.35)),
    [-n[0], -n[1], -n[2]],
  )
  m.paint(steel, Face.metal)
  rim.forEach(([u, w], i) => {
    const [u1, w1] = rim[(i + 1) % 4]
    m.beam(p(u, w, -0.17), p(u1, w1, -0.17), 0.45)
  })
  // the frame the bank is bolted to, seen from behind
  for (const w of [-1.4, 0, 1.4]) m.beam(p(-4.6, w, -0.5), p(4.6, w, -0.5), 0.22)
  for (const u of [-3, 0, 3]) m.beam(p(u, -2.9, -0.52), p(u, 2.9, -0.52), 0.3)
  m.paint(tint('#fff3d2'), Face.lamp)
  for (let row = 0; row < 4; row++)
    for (let col = 0; col < 6; col++) {
      const u = -3.75 + col * 1.5,
        w = -2.1 + row * 1.4
      face(
        m,
        [
          p(u - 0.45, w - 0.42, 0.12),
          p(u + 0.45, w - 0.42, 0.12),
          p(u + 0.45, w + 0.42, 0.12),
          p(u - 0.45, w + 0.42, 0.12),
        ],
        n,
      )
    }
}

/** A doorway out of the base wall toward (dx, dz): posts, a canopy, lit glass doors and two steps. */
function portal(m: Mesher, dx: number, dz: number, half: number) {
  const reach = dx ? X : Z,
    put = (out: number, side: number, w: number, deep: number, y0: number, y1: number) =>
      m.box(dx * out - dz * side, dz * out + dx * side, dx ? deep : w, dx ? w : deep, y0, y1)
  // the doors and the canopy both bed into the curve of the wall
  m.paint(tint('#1c3438'), Face.glass)
  put(reach - 0.2, 0, half * 1.6, 1.6, 0, 4.8)
  m.paint(tint('#cdbb9f'))
  for (const s of [-half, -half * 0.34, half * 0.34, half]) put(reach + 3.4, s, 0.8, 0.8, -2, 6)
  put(reach + 4.2, 0, half * 2 + 3, 1.2, -2, 0.3)
  m.paint(tint('#c96a45'))
  put(reach + 1.7, 0, half * 2 + 2, 5.4, 6, 6.8)
  m.paint(tint('#fff0c4'), Face.lamp)
  put(reach + 2.2, 0, half * 2, 0.6, 5.75, 6)
}

export function arena(m: Mesher, d: Mesher, rnd: () => number): Volume[] {
  // drawn from the top down: the facade shader can discard, so hidden surfaces are only saved
  // shading when what covers them is already there
  canopy(m)
  scoreboard(m)
  stands(m, rnd)
  pitch(m)
  shell(m)
  for (const x of [-56, 56]) for (const z of [-51, 51]) floodlight(d, x, z)
  portal(d, 1, 0, 5)
  portal(d, -1, 0, 5)
  portal(d, 0, 1, 5)
  portal(d, 0, -1, 10)
  // the name over the main doors
  d.paint(tint('#1f4a52')).box(0, -(Z + 4), 19, 0.5, 6.8, 10.2)
  d.paint(tint('#f6ecd2'), Face.lamp)
  lettering(d, 'TIDEGLASS', [0, 8.5, -(Z + 4.3)], [0, -1], 0.44)
  const colours = [tint('#c96a45'), tint('#2f8a86')]
  for (let i = 0; i < 8; i++) {
    const x = [-32, -20, 20, 32][i % 4],
      z = i < 4 ? -61 : 61
    flag(d, x, 0, z, 11, colours[(i + (i < 4 ? 0 : 1)) % 2], [1, 0])
  }
  const lamp = (x: number, z: number) => box(x, z, 4.6, 4.6, 48.5)
  return [
    // rim, the four steps of the two tiers, and the turf
    disc(0, 0, X + 0.7, 21, Z + 0.7, E3[0] / (X + 0.7)),
    disc(0, 0, E3[0], 17.4, E3[1], 54 / E3[0]),
    disc(0, 0, 54, 13.2, 42.7, E2[0] / 54),
    disc(0, 0, E2[0], 9.2, E2[1], 44.8 / E2[0]),
    disc(0, 0, 44.8, 5.6, 34.3, E0[0] / 44.8),
    disc(0, 0, E0[0], FLOOR, E0[1]),
    // one patch of roof to each petal
    ...Array.from({ length: 20 }, (_, i) => i)
      .filter((i) => !gap(i))
      .map((i) => {
        const a = (i / 20) * TAU
        return disc(Math.cos(a) * X * 0.87, Math.sin(a) * Z * 0.87, 7, 28.4)
      }),
    box(-57.4, 0, 1.6, 26, 32),
    lamp(-56, -51),
    lamp(-56, 51),
    lamp(56, -51),
    lamp(56, 51),
    box(63, 0, 4.4, 12, 6.8),
    box(-63, 0, 4.4, 12, 6.8),
    box(0, 51.2, 12, 4.4, 6.8),
    box(0, -51.4, 22, 4.8, 10.2),
  ]
}
