/** Boat pens under the cliff, the fuel depot and the mast station. */
import type { V } from '../site/shape'
import { TAU, type Builder, type Site } from './build'
import { COOL, RED, WARM } from './glow'
import { PENS } from './relief'

const BAY = [-108, -54, 0, 54, 108],
  TOP = 17
/** Dividing walls, roof and back wall, as boxes that stop light */
export const SHADES: [number, number, number, number, number, number][] = [
  [PENS.x - 142, TOP + 4, -512, PENS.x + 142, 32, -424],
  [PENS.x - 142, -2, -514, PENS.x + 142, 34, -504.5],
  ...[-135, -81, -27, 27, 81, 135].map((x): [number, number, number, number, number, number] => [
    PENS.x + x - 6,
    -2,
    -512,
    PENS.x + x + 6,
    30,
    -425,
  ]),
]

/** Missile boat: 44 m, bow toward +Z */
function boat(b: Builder, x: number, z: number) {
  const { steel, tone } = b
  const paint = (k = 1) => tone(steel, 0.2 * k, 0.235 * k, 0.25 * k)
  // Hull in stations: half width at deck and at the waterline
  const S = [
    [-22, 3.6, 3.2],
    [-12, 4.1, 3.6],
    [0, 4.2, 3.5],
    [10, 3.6, 2.5],
    [17, 2.2, 1.2],
    [22.5, 0.35, 0.1],
  ]
  for (let i = 0; i + 1 < S.length; i++) {
    const [z0, d0, w0] = S[i],
      [z1, d1, w1] = S[i + 1],
      m = (z0 + z1) / 2,
      y0 = 2.7 + 0.06 * Math.max(0, z0),
      y1 = 2.7 + 0.06 * Math.max(0, z1)
    for (const s of [-1, 1]) {
      paint(0.95)
      steel.slab(
        [x + (s * (d0 + d1 + w0 + w1)) / 4, (y0 + y1) / 4 - 0.3, z + m],
        [(s * (d1 + w1 - d0 - w0)) / 4, 0, (z1 - z0) / 2],
        [(s * (d0 + d1 - w0 - w1)) / 4, (y0 + y1) / 4 + 0.35, 0],
        [s * 0.08, 0, 0],
      )
    }
    paint(0.8)
    for (const s of [-1, 1])
      steel.slab(
        [x + (s * (d0 + d1)) / 4, (y0 + y1) / 2, z + m],
        [(s * (d1 - d0)) / 4, (y1 - y0) / 2, (z1 - z0) / 2],
        [0, 0.06, 0],
        [(s * (d0 + d1)) / 4, 0, 0],
      )
  }
  paint(0.95)
  steel.box(x, -0.8, z - 22, 6.8, 3.5, 0.2)
  paint(1.15)
  steel.box(x, 2.7, z - 1, 6, 2.6, 15)
  steel.box(x, 5.3, z + 1.5, 4.8, 2.2, 7)
  b.windows(x - 1.6, 6.6, z + 5.02, [0.8, 0], 5, [0, 1], 0.6, 0.7, 1, 0.7)
  for (const s of [-1, 1]) b.windows(x + s * 2.42, 6.6, z + 0, [0, 1.3], 4, [s, 0], 0.9, 0.7, 1, 0.6)
  paint(1.2)
  steel.truss([x, 7.5, z - 1.5], [x, 14.5, z - 1.5], 1.2, 5, 0.13)
  steel.box(x, 13, z - 1.5, 3.4, 0.7, 0.4, 0.5)
  paint(1.3)
  steel.tube([x, 3, z + 13], [x, 4.6, z + 13], 1.3, 14)
  tone(steel, 0.08)
  steel.tube([x, 4.2, z + 13], [x, 5.1, z + 17], 0.16, 7)
  // Four missile boxes, angled out over the stern
  for (const s of [-1, 1])
    for (const d of [-13, -17.6]) {
      tone(steel, 0.27, 0.29, 0.25)
      steel.slab([x + s * 1.7, 4.4, z + d], [s * 0.7, 0, 0.35], [0, 0.75, 0], [s * 0.9, 1.0, 2.2])
      tone(steel, 0.5, 0.05, 0.03)
      steel.slab([x + s * 2.62, 5.42, z + d + 2.22], [s * 0.6, 0, 0.3], [0, 0.62, 0], [s * 0.03, 0.03, 0.06])
    }
  b.lamp(x, 15.2, z - 1.5, WARM, 0, 1, { size: 0.9 })
}

export function buildPens(b: Builder, t: Site) {
  const { stone, clad, steel, span, tone, rnd } = b
  const X = PENS.x,
    front = -424,
    back = -512,
    deep = front - back
  // The two end piers and the back wall stay standing.
  b.begin(t, {
    cell: [27, 12, 22],
    rest: () => (rnd() < 0.5 ? -3 : span(0, 6)),
    out: 6,
    late: 1.5,
    reach: 13,
    holes: [
      [X - 60, 26, front],
      [X + 58, 24, front - 8],
      [X - 6, 32, front - 24],
    ],
    stand: (x, z) => (Math.abs(x - X) > 132 ? 30 : z < -498 ? 27 : z > front - 6 ? 3.5 : 6),
  })
  const cast = (k = 1) => {
    const v = k * span(0.86, 1.1)
    tone(stone, v * 0.95, v * 0.98, v)
  }
  // Piers between the bays, in lifts
  for (const p of [-135, -81, -27, 27, 81, 135])
    for (let i = 0; i < 8; i++)
      for (const [y, h] of [
        [-13, 15],
        [2, 8],
        [10, 12],
      ]) {
        cast(y < 0 ? 0.6 : 0.95)
        stone.box(X + p, y, back + ((i + 0.5) * deep) / 8, 14, h, deep / 8)
      }
  // Lintel over each mouth, with a deep shadow edge below and a course above
  for (const c of BAY) {
    for (let i = 0; i < 5; i++)
      for (const [y, h, d] of [
        [TOP, 5, 4],
        [22, 6, 3],
      ]) {
        cast()
        stone.box(X + c + (i - 2) * 8, y, front - d / 2 - 0.3, 8, h, d)
      }
    // Chamfered corners at the springing of the opening
    for (const s of [-1, 1]) {
      cast(0.9)
      stone.slab([X + c + s * 18.2, 15.6, front - 5], [s * 2.2, 0, 0], [s * 1.2, 1.6, 0], [0, 0, 4.4])
    }
    // Yellow and black edge on the lintel
    for (let i = 0; i < 16; i++) {
      if (i % 2) tone(steel, 0.6, 0.33, 0.03)
      else tone(steel, 0.05)
      steel.box(X + c - 18.75 + i * 2.5, TOP - 0.02, front - 0.22, 2.5, 0.9, 0.12)
    }
    // Bay number plate
    tone(steel, 0.75, 0.75, 0.7)
    steel.box(X + c, 23.4, front - 0.2, 3.2, 3.2, 0.1)
    tone(steel, 0.05)
    const n = BAY.indexOf(c) + 1
    for (let i = 0; i < n; i++) steel.box(X + c - (n - 1) * 0.25 + i * 0.5, 24.1, front - 0.12, 0.22, 1.8, 0.1)
  }
  // Roof: thick slabs, stepped front edge, blast caps
  for (let i = 0; i < 18; i++)
    for (let j = 0; j < 5; j++) {
      cast(0.92)
      stone.box(X - 134.5 + i * 15.8 - 0, 22, back + ((j + 0.5) * deep) / 5 - 1, 15.8, 6, deep / 5)
    }
  for (let i = 0; i < 20; i++) {
    cast(1.02)
    stone.box(X - 135 + i * 14.2, 28, front - 2.5, 14.2, 3.4, 7.5)
    cast(0.95)
    stone.box(X - 135 + i * 14.2, 28, front - 14 - 32, 14.2, 2, 56)
  }
  for (let i = 0; i < 9; i++) {
    cast(1.05)
    const x = X - 116 + i * 29
    stone.box(x, 30, front - 24 - (i % 2) * 18, 7, 2.6, 7)
    tone(steel, 0.12, 0.11, 0.1)
    steel.box(x, 32.6, front - 24 - (i % 2) * 18, 4.4, 0.7, 4.4)
  }
  // Buttress ribs down the face
  for (const p of [-141, -135, -129, -81, -27, 27, 81, 129, 135, 141]) {
    cast(1.04)
    stone.slab([X + p, 14, front + 1.2], [Math.abs(p) > 100 ? 2 : 4.4, 0, 0], [0, 17, -1.2], [0, 0, 1.3])
  }
  // Back wall, ceiling beams, quays inside each bay
  for (let i = 0; i < 20; i++) {
    cast(0.8)
    stone.box(X - 135 + i * 14.2, -4, -502, 14.2, 26, 3)
  }
  for (const c of BAY) {
    for (let j = 0; j < 7; j++) {
      cast(0.8)
      stone.box(X + c, TOP + 3.2, back + 8 + j * 12, 40, 1.8, 1.6)
    }
    for (const s of [-1, 1])
      for (let j = 0; j < 6; j++) {
        cast(0.9)
        stone.box(X + c + s * 16.6, -9, back + 9 + j * 13, 7, 11, 13)
        if (j % 2) {
          tone(steel, 0.05)
          steel.tube([X + c + s * 13, 0, back + 9 + j * 13], [X + c + s * 13, 2.4, back + 9 + j * 13], 0.6, 8)
        }
      }
    // Overhead crane and stores
    tone(steel, 0.62, 0.34, 0.03)
    steel.box(X + c, 15.2, back + 30 + 9 * Math.sin(c), 39, 1.4, 1.6)
    steel.box(X + c + 5, 13.8, back + 30 + 9 * Math.sin(c), 2.4, 1.6, 2.4)
    for (let i = 0; i < 5; i++) {
      const q = rnd()
      if (q < 0.5) tone(clad, 1.2, 1.4, 0.9)
      else tone(clad, 2, 0.8, 0.3)
      clad.box(X + c + (i % 2 ? 17 : -17), 2, back + 10 + i * 13 + span(-2, 2), 3, span(1.6, 2.8), span(2.5, 6))
    }
    // Pipes along the wall
    tone(steel, 0.4, 0.4, 0.37)
    for (const y of [9, 10])
      steel.tube([X + c - 19.4, y, back + 4], [X + c - 19.4, y, front - 2], 0.3, 7, false)
  }
  // Steel shutters: two bays nearly closed, the others rolled up
  for (const [c, low] of [
    [-108, 6.5],
    [108, 9.5],
    [-54, 14.5],
    [0, 15],
    [54, 14.2],
  ])
    for (let i = 0; i < 6; i++) {
      const v = span(0.8, 1.1)
      tone(clad, 1.15 * v, 1.25 * v, 1.2 * v)
      clad.box(X + c - 16.7 + i * 6.68, low, front - 5.4, 6.6, 18 - low, 0.5)
    }
  boat(b, X - 54, front - 30)
  boat(b, X + 54, front - 38)
  boat(b, X, front - 6)
  // On the roof: watch post, whip aerials, floodlight poles
  cast(1.1)
  stone.box(X + 96, 31.4, front - 8, 9, 5, 7)
  b.windows(X + 92.6, 34.6, front - 4.4, [2.3, 0], 4, [0, 1], 1.8, 1, 1, 0.7)
  cast(1)
  stone.box(X + 96, 36.4, front - 8, 10.4, 0.6, 8.4)
  tone(steel, 0.4)
  for (const d of [-3, 0, 3]) steel.beam([X + 96 + d, 37, front - 10], [X + 96 + d, 45, front - 10], 0.13)
  tone(steel, 0.62, 0.34, 0.03)
  b.rail([X - 141, 31.4, front + 0.6], [X + 141, 31.4, front + 0.6], 4.2)

  // Lamps: ceiling rows inside, floods on the face
  for (const c of BAY) {
    const shut = Math.abs(c) > 100
    for (let j = 0; j < 4; j++)
      for (const s of shut ? [0] : [-1, 1])
        b.lamp(X + c + s * 11, TOP + 2.6, front - 12 - j * 20, WARM, 42, shut ? 4 : 5, {
          size: 1.7,
          sea: shut || j > 2 ? 0 : 1.3,
        })
    b.lamp(X + c, TOP + 1.6, front + 2.4, WARM, 36, 3.2, { size: 2, sea: shut ? 1.2 : 3.4 })
    tone(steel, 0.2)
    steel.beam([X + c, 20.4, front], [X + c, 18.8, front + 2.4], 0.2)
  }
  for (const p of [-135, -81, -27, 27, 81, 135]) {
    b.lamp(X + p, 26.5, front + 3.4, COOL, 32, 2.1, { size: 1.8, sea: 1.6 })
    tone(steel, 0.2)
    steel.beam([X + p, 27.6, front], [X + p, 26.7, front + 3.4], 0.2)
  }
  for (const p of [-120, 0, 120]) b.lamp(X + p, 33, front - 1, RED, 0, 1, { size: 1.4, blink: -0.5 })
  b.debris(
    260,
    () => [X + span(-128, 128), span(14, 30), span(front - 60, front)],
    () => span(-1.5, 3),
    2.6,
    0.2,
    12,
  )
  for (let i = 0; i < 12; i++)
    b.heap(
      X - 120 + i * 21 + span(-5, 5),
      -1.5,
      front - span(4, 50),
      span(13, 21),
      span(6, 13),
      i < 2 ? 6 : i < 4 ? 7 : 5,
    )
}

export function buildDepot(b: Builder, t: Site) {
  const { stone, steel, clad, tone, span, rnd } = b
  b.begin(t, {
    cell: [8, 6, 8],
    rest: () => t.y + span(0, 1.6),
    out: 8,
    late: 1,
    reach: 5,
    holes: [
      [t.x - 12, t.y + 7, t.z + 12],
      [t.x + 12, t.y + 6, t.z - 12],
      [t.x + 12, t.y + 6, t.z + 12],
    ],
    stand: () => t.y + 1.4,
  })
  for (const [i, dx, dz] of [
    [0, -12, -12],
    [1, 12, -12],
    [2, -12, 12],
    [3, 12, 12],
  ]) {
    const x = t.x + dx,
      z = t.z + dz,
      r = 9.2,
      N = 20
    for (let l = 0; l < 4; l++)
      for (let j = 0; j < N; j++) {
        const a = (j / N) * TAU,
          c = Math.cos(a),
          s = Math.sin(a),
          v = span(0.93, 1.05)
        if (l === 3) tone(steel, 0.42, 0.06, 0.04)
        else tone(steel, 0.6 * v, 0.6 * v, 0.56 * v)
        const h = [3.6, 3.6, 3.6, 1.2][l]
        steel.slab(
          [x + c * r, t.y + l * 3.6 + h / 2, z + s * r],
          [(-s * r * TAU) / N / 2, 0, (c * r * TAU) / N / 2],
          [0, h / 2, 0],
          [c * 0.1, 0, s * 0.1],
          [x, z],
        )
      }
    for (let j = 0; j < N; j++) {
      const a = (j / N) * TAU,
        c = Math.cos(a),
        s = Math.sin(a)
      tone(steel, 0.5, 0.5, 0.46)
      steel.slab(
        [x + c * r * 0.5, t.y + 12.5, z + s * r * 0.5],
        [c * r * 0.5, -0.5, s * r * 0.5],
        [0.01, 0.08, 0],
        [(-s * r * TAU) / N / 2, 0, (c * r * TAU) / N / 2],
      )
    }
    // Spiral stair
    for (let j = 0; j < 14; j++) {
      const a = i + j * 0.13
      tone(steel, 0.6, 0.33, 0.03)
      steel.box(
        x + Math.cos(a) * (r + 0.7),
        t.y + 0.6 + j * 0.86,
        z + Math.sin(a) * (r + 0.7),
        1.2,
        0.12,
        1.2,
        a,
      )
    }
    b.lamp(x + r * 0.7 * Math.sign(dx), t.y + 13.6, z + r * 0.7 * Math.sign(dz), WARM, 26, 2, { size: 1.5 })
  }
  for (const s of [-1, 1])
    for (let i = 0; i < 7; i++) {
      tone(stone, span(0.85, 1))
      stone.box(t.x + (i - 3) * 7.3, t.y - 1, t.z + s * 25.4, 7.3, 2.2, 0.6)
      stone.box(t.x + s * 25.4, t.y - 1, t.z + (i - 3) * 7.3, 0.6, 2.2, 7.3)
    }
  for (const o of [-0.8, 0, 0.8]) {
    tone(steel, 0.45, 0.45, 0.42)
    steel.tube([t.x + o, t.y + 0.8, t.z - 22], [t.x + o, t.y + 0.8, t.z + 24], 0.24, 7)
    steel.tube([t.x - 12, t.y + 0.8, t.z + o], [t.x + 12, t.y + 0.8, t.z + o], 0.24, 7)
  }
  tone(clad, 2, 1.9, 1.6)
  clad.box(t.x, t.y, t.z + 19, 6, 3.4, 5)
  b.windows(t.x - 1.6, t.y + 2, t.z + 21.5, [1.6, 0], 3, [0, 1], 1, 1, 1)
  b.debris(
    70,
    () => [t.x + span(-20, 20), t.y + span(3, 11), t.z + span(-20, 20)],
    () => t.y + 0.1,
    1.6,
    0.8,
    16,
  )
  void rnd
}

export function buildMast(b: Builder, t: Site) {
  const { stone, clad, steel, tone, span } = b
  b.begin(t, {
    cell: [5, 5, 5],
    rest: () => t.y + span(0, 1.2),
    out: 5,
    late: 0.7,
    reach: 3.4,
    holes: [
      [t.x + 5, t.y + 5, t.z + 4],
      [t.x - 5, t.y + 4, t.z + 4],
      [t.x, t.y + 6, t.z - 4],
    ],
    stand: () => t.y + 0.9,
  })
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++)
      for (const y of [0, 3.2]) {
        tone(stone, span(0.95, 1.15))
        stone.box(t.x + (i - 1.5) * 4, t.y + y - 0.5, t.z + s * 5, 4, 3.4, 0.4)
        if (i < 3) stone.box(t.x + s * 8, t.y + y - 0.5, t.z + (i - 1) * 3.3, 0.4, 3.4, 3.3)
      }
    b.windows(t.x - 6, t.y + 4.6, t.z + s * 5.2, [2.4, 0], 6, [0, s], 1.4, 1.1, 0.6)
    b.windows(t.x - 6, t.y + 1.6, t.z + s * 5.2, [2.4, 0], 6, [0, s], 1.4, 1.1, 0.5)
  }
  for (let i = 0; i < 4; i++) {
    tone(stone, 0.8)
    stone.box(t.x + (i - 1.5) * 4.2, t.y + 6, t.z, 4.2, 0.5, 11)
  }
  tone(clad, 1.6)
  clad.box(t.x - 4, t.y + 6.5, t.z + 2, 3, 1.8, 3)
  b.toppling(t.x + 3, t.y + 1, t.z - 1, 0.3)
  for (let k = 0; k < 6; k++) {
    if (k % 2) tone(steel, 0.62, 0.62, 0.58)
    else tone(steel, 0.5, 0.06, 0.035)
    steel.truss(
      [t.x + 3, t.y + 6.5 + k * 7, t.z - 1],
      [t.x + 3, t.y + 13.5 + k * 7, t.z - 1],
      2.4 - k * 0.28,
      4,
      0.15,
    )
  }
  for (const [y, a] of [
    [24, 0.4],
    [31, 2.6],
    [37, 4.4],
  ]) {
    const c = Math.cos(a),
      s = Math.sin(a)
    tone(steel, 0.72, 0.72, 0.7)
    steel.tube(
      [t.x + 3 + c * 1.2, t.y + y, t.z - 1 + s * 1.2],
      [t.x + 3 + c * 1.8, t.y + y, t.z - 1 + s * 1.8],
      1.7,
      14,
    )
  }
  b.lamp(t.x + 3, t.y + 49, t.z - 1, RED, 0, 1.4, { size: 2, blink: -0.6 })
  b.lamp(t.x + 3, t.y + 28, t.z - 1, RED, 0, 1, { size: 1.5, blink: -0.6 })
  b.whole(null)
  b.lamp(t.x - 6, t.y + 7.6, t.z + 5.6, WARM, 20, 2, { size: 1.3 })
  b.lamp(t.x + 7, t.y + 7.6, t.z + 5.6, COOL, 20, 1.6, { size: 1.3 })
  b.debris(
    40,
    () => [t.x + span(-7, 7), t.y + span(2, 6), t.z + span(-4, 4)],
    () => t.y + 0.1,
    1.2,
    0.3,
    7,
  )
}
export type { V }
