/** The Veskaran platform: an invented drilling rig turned into a launch site. */
import type { V } from '../site/shape'
import { TAU, type Builder, type Site } from './build'
import { COOL, FIRE, GREEN, RED, WARM } from './glow'

export const DECKS = { cellar: 19, main: 26, upper: 34 }
export const FLARE: V = [-57, 62, -30]
/** What stops lamplight: the three decks and the living quarters */
export const SHADES: [number, number, number, number, number, number][] = [
  [-29, 18.4, -29, 29, 19, 29],
  [-31, 25.2, -31, 31, 26, 31],
  [-25, 33.3, -28, 21, 34, 20],
  [12, 26, -29, 30, 45, -10],
]

export function buildPlatform(b: Builder, t: Site) {
  const { stone, clad, steel, rnd, span, tone, lamp, rail } = b
  const { cellar, main, upper } = DECKS
  b.begin(t, {
    cell: [15, 8, 15],
    rest: () => (rnd() < 0.3 ? span(-7, -2) : -26),
    out: 13,
    late: 1.9,
    reach: 9,
    holes: [
      [26, 30, 24],
      [-28, 30, 4],
      [4, 36, 26],
    ],
    stand: (x, z) =>
      Math.abs(Math.abs(x) - 22) < 5 && Math.abs(Math.abs(z) - 22) < 5
        ? x < 0 && z > 0
          ? 17
          : x > 0 && z > 0
            ? 9
            : 12
        : x < -13 && z > 13
          ? 27.5
          : -99,
  })
  const grey = (k = 1) => tone(steel, 0.3 * k, 0.32 * k, 0.33 * k),
    yellow = () => tone(steel, 0.62, 0.34, 0.03),
    rust = () => tone(steel, 0.24, 0.13, 0.08)

  // ---- legs: thick columns with a yellow splash zone
  for (const x of [-22, 22])
    for (const z of [-22, 22]) {
      const lean = 0.05
      for (const [y0, y1, paint] of [
        [-14, 3, 0],
        [3, 10, 1],
        [10, cellar, 2],
        [cellar, main, 2],
        [main, upper - 1, 2],
      ] as const) {
        if (y0 >= main && z > 0 && x > 0) continue
        if (paint === 0) tone(steel, 0.09, 0.085, 0.07)
        else if (paint === 1) yellow()
        else grey(1.1)
        const at = (y: number): V => [
          x * (1 + (cellar - y) * lean * 0.05),
          y,
          z * (1 + (cellar - y) * lean * 0.05),
        ]
        steel.tube(at(y0), at(y1), 2.9, 18, false)
      }
      yellow()
      steel.tube([x, 10, z], [x, 10.7, z], 3.5, 18)
      // Rub rails and ladder on the leg
      tone(steel, 0.05)
      for (const a of [0, 2.1, 4.2])
        steel.beam(
          [x + Math.cos(a) * 3.3, -2, z + Math.sin(a) * 3.3],
          [x + Math.cos(a) * 3.3, 9, z + Math.sin(a) * 3.3],
          0.5,
        )
    }
  // Tubular bracing, two bays high
  for (const [p, q] of [
    [
      [-22, -22],
      [22, -22],
    ],
    [
      [22, -22],
      [22, 22],
    ],
    [
      [22, 22],
      [-22, 22],
    ],
    [
      [-22, 22],
      [-22, -22],
    ],
  ] as [number, number][][]) {
    rust()
    for (const y of [4.5, 17]) steel.tube([p[0], y, p[1]], [q[0], y, q[1]], 0.8, 9, false)
    grey(0.8)
    const m: [number, number] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
    steel.tube([p[0], 4.5, p[1]], [m[0], 17, m[1]], 0.75, 9, false)
    steel.tube([q[0], 4.5, q[1]], [m[0], 17, m[1]], 0.75, 9, false)
    rust()
    steel.tube([p[0], -13, p[1]], [m[0], 4.5, m[1]], 0.8, 9, false)
    steel.tube([q[0], -13, q[1]], [m[0], 4.5, m[1]], 0.8, 9, false)
  }
  // Well conductors, caissons and risers down the middle
  for (let i = 0; i < 12; i++) {
    rust()
    const x = -9 + (i % 4) * 4.4,
      z = -9 + Math.floor(i / 4) * 4.4
    steel.tube([x, -14, z], [x, cellar, z], 0.55, 7, false)
  }
  for (const [x, z, r] of [
    [16, 26, 0.7],
    [18, 26.5, 0.45],
    [-26, 10, 0.8],
    [27, -8, 0.6],
  ]) {
    grey(0.7)
    steel.tube([x, -14, z], [x, cellar + 2, z], r, 8, false)
  }
  // Boat landing with fenders
  rust()
  steel.box(0, 3.4, 26, 18, 0.4, 5)
  for (let i = -4; i <= 4; i++) {
    tone(steel, 0.045)
    steel.tube([i * 2.2, -3, 28.8], [i * 2.2, 5, 28.8], 0.45, 6)
  }
  yellow()
  rail([-9, 3.8, 24], [9, 3.8, 24])

  // ---- a deck: girders, plated floor in panels, edge beam, rails
  const deck = (
    y: number,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    k: number,
    hole?: (x: number, z: number) => boolean,
  ) => {
    const nx = Math.round((x1 - x0) / 5.2),
      nz = Math.round((z1 - z0) / 5.2),
      w = (x1 - x0) / nx,
      l = (z1 - z0) / nz
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const x = x0 + (i + 0.5) * w,
          z = z0 + (j + 0.5) * l
        if (hole?.(x, z)) continue
        const v = k * span(0.8, 1.15)
        tone(steel, 0.19 * v, 0.17 * v, 0.15 * v)
        steel.box(x, y - 0.25, z, w - 0.03, 0.25, l - 0.03)
      }
    grey(0.75)
    for (let i = 0; i <= nx; i++)
      for (let j = 0; j < 3; j++)
        steel.box(x0 + i * w, y - 1.35, z0 + ((j + 0.5) * (z1 - z0)) / 3, 0.35, 1.1, (z1 - z0) / 3)
    for (const z of [z0, z1])
      for (let i = 0; i < 6; i++) {
        grey()
        steel.box(x0 + ((i + 0.5) * (x1 - x0)) / 6, y - 1.7, z, (x1 - x0) / 6, 1.7, 0.5)
      }
    for (const x of [x0, x1])
      for (let i = 0; i < 6; i++) {
        grey()
        steel.box(x, y - 1.7, z0 + ((i + 0.5) * (z1 - z0)) / 6, 0.5, 1.7, (z1 - z0) / 6)
      }
    yellow()
    for (const z of [z0, z1]) rail([x0, y, z], [x1, y, z])
    for (const x of [x0, x1]) rail([x, y, z0], [x, y, z1])
  }
  deck(cellar, -29, -29, 29, 29, 0.9)
  deck(main, -31, -31, 31, 31, 1.1)
  deck(upper, -25, -28, 21, 20, 1.2, (x, z) => x > 10 && z < -8)
  // Posts and knee braces between decks
  for (const [y0, y1, r] of [
    [cellar, main, 28],
    [main, upper, 20],
  ])
    for (let i = -2; i <= 2; i++)
      for (const s of [-1, 1])
        for (const turn of [0, 1]) {
          const u = (i * r) / 2,
            x = turn ? s * (r - 1) : u,
            z = turn ? u : s * (r - 1)
          if (y0 === main && x > 9 && z < -9) continue
          grey(0.9)
          steel.box(x, y0, z, 0.7, y1 - y0 - 1.6, 0.7)
          if (i < 2 && (i + s) % 2 === 0)
            steel.beam([x, y0 + 0.4, z], [turn ? x : u + r / 2, y1 - 1.8, turn ? u + r / 2 : z], 0.45)
        }
  // ---- machinery packed between the decks
  const skid = (x: number, y: number, z: number, w: number, h: number, l: number) => {
    const c = rnd()
    if (c < 0.35) tone(clad, 1.1, 1.35, 1.5)
    else if (c < 0.55) tone(clad, 2.4, 0.9, 0.35)
    else if (c < 0.8) tone(clad, 1.9)
    else tone(clad, 0.7, 1.05, 0.8)
    clad.box(x, y, z, w, h, l)
    grey(0.6)
    steel.box(x, y + h, z, w + 0.15, 0.18, l + 0.15)
  }
  for (let i = 0; i < 26; i++) {
    const low = i % 2 === 0,
      y = low ? cellar : main,
      r = low ? 24 : 27,
      x = span(-r, r),
      z = span(-r, r)
    if (!low && ((x > 9 && z < -7) || (z > 12 && Math.abs(x) < 22))) continue
    if (rnd() < 0.35) {
      tone(steel, 0.55, 0.55, 0.52)
      const h = span(3, 6),
        q = span(0.9, 1.7)
      steel.tube([x, y, z], [x, y + h, z], q, 12)
      yellow()
      steel.tube([x, y + h - 0.6, z], [x, y + h - 0.3, z], q + 0.12, 12, false)
    } else if (rnd() < 0.4) {
      tone(steel, 0.5, 0.5, 0.47)
      const l = span(3, 5),
        q = span(0.8, 1.4)
      steel.tube([x - l, y + q + 0.5, z], [x + l, y + q + 0.5, z], q, 12)
      grey(0.6)
      steel.box(x - l * 0.6, y, z, 0.4, q + 0.6, q * 2)
      steel.box(x + l * 0.6, y, z, 0.4, q + 0.6, q * 2)
    } else skid(x, y, z, span(2.5, 6), span(2, 4.4), span(2.4, 5))
  }
  // Pipe racks
  for (let i = 0; i < 7; i++) {
    const c = i % 3
    if (c === 0) tone(steel, 0.45, 0.45, 0.42)
    else if (c === 1) rust()
    else tone(steel, 0.42, 0.1, 0.05)
    steel.tube(
      [-29.8, main - 2.4 - (i % 2) * 0.6, -26 + i * 0.9],
      [30, main - 2.4 - (i % 2) * 0.6, -26 + i * 0.9],
      0.26,
      7,
      false,
    )
    steel.tube([-24 + i * 0.8, main + 3.4, -27], [-24 + i * 0.8, main + 3.4, 26], 0.24, 7, false)
    if (i < 4) steel.tube([31.5, cellar, 8 + i], [31.5, upper + 3 - i, 8 + i], 0.25, 7)
  }

  // ---- living quarters: five floors of cabins with a helideck over them
  {
    const x = 21,
      z = -19.5,
      w = 18,
      l = 19,
      floors = 6,
      fh = 3
    for (let f = 0; f < floors; f++) {
      const y = main + f * fh
      for (const s of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const v = span(0.93, 1.07)
          tone(clad, 3.0 * v, 3.0 * v, 2.9 * v)
          clad.box(x + (i - 1) * (w / 3), y, z + (s * l) / 2, w / 3, fh, 0.4)
          clad.box(x + (s * w) / 2, y, z + (i - 1) * (l / 3), 0.4, fh, l / 3)
        }
        b.windows(x - 7, y + 1.75, z + (s * l) / 2 + s * 0.2, [2.8, 0], 6, [0, s], 1.25, 1.05, f ? 0.62 : 0.3)
        b.windows(x + (s * w) / 2 + s * 0.2, y + 1.75, z - 7.6, [0, 3], 6, [s, 0], 1.25, 1.05, 0.6)
      }
      grey(1.1)
      steel.box(x, y + fh - 0.12, z, w + 1.6, 0.2, l + 1.6)
      if (f % 2) {
        yellow()
        rail([x - w / 2 - 0.8, y + fh, z + l / 2 + 0.8], [x + w / 2, y + fh, z + l / 2 + 0.8])
      }
      lamp(x - w / 2 - 1.1, y + 2.6, z + l / 2 + 0.6, COOL, 12, 1, { size: 0.9 })
    }
    const top = main + floors * fh,
      hx = x + 5,
      hz = z - 6,
      R = 12.5
    // Helideck: eight sectors, painted ring and cross, safety net
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + TAU / 16,
        c = Math.cos(a),
        s = Math.sin(a),
        n = Math.tan(TAU / 16)
      for (const [r0, r1] of [
        [0, 4.4],
        [4.4, 8.4],
        [8.4, R],
      ]) {
        tone(steel, 0.075, 0.13, 0.1)
        const m = (r0 + r1) / 2
        steel.slab(
          [hx + c * m, top + 2.6, hz + s * m],
          [(c * (r1 - r0)) / 2, 0, (s * (r1 - r0)) / 2],
          [0, 0.18, 0],
          [-s * r1 * n, 0, c * r1 * n],
        )
      }
      tone(steel, 0.8, 0.8, 0.76)
      steel.slab(
        [hx + c * 6.3, top + 2.82, hz + s * 6.3],
        [c * 0.25, 0, s * 0.25],
        [0, 0.03, 0],
        [-s * 2.55, 0, c * 2.55],
      )
      grey(0.6)
      steel.slab(
        [hx + c * (R + 0.8), top + 2.3, hz + s * (R + 0.8)],
        [c * 0.9, 0.25, s * 0.9],
        [0, 0.05, 0],
        [-s * R * n, 0, c * R * n],
      )
      steel.beam([hx + c * R, top + 2.4, hz + s * R], [hx + c * 4, top - 1, hz + s * 4], 0.4)
      lamp(
        hx + Math.cos(a - TAU / 16) * R * 1.05,
        top + 3,
        hz + Math.sin(a - TAU / 16) * R * 1.05,
        GREEN,
        0,
        1,
        { size: 0.8 },
      )
    }
    tone(steel, 0.8, 0.8, 0.76)
    for (const [dx, w1, l1] of [
      [-1.5, 0.6, 5.4],
      [1.5, 0.6, 5.4],
      [0, 3, 0.6],
    ])
      steel.box(hx + dx, top + 2.8, hz, w1, 0.06, l1)
    lamp(hx, top + 9, hz + R + 3, COOL, 26, 2.4, { size: 1.6 })
    // Radar mast and dome on the roof
    grey(1.2)
    steel.truss([x - 6, top, z + 5], [x - 6, top + 9, z + 5], 1.4, 4, 0.14)
    tone(stone, 1.9)
    stone.lathe(
      x - 1,
      z + 6.5,
      [
        [1.2, top],
        [2.4, top + 1.2],
        [2.8, top + 2.8],
        [2.3, top + 4.4],
        [1.2, top + 5.3],
        [0, top + 5.6],
      ],
      16,
    )
    tone(steel, 0.5)
    steel.box(x - 6, top + 9, z + 5, 4.6, 1.1, 0.4, 0.6)
    lamp(x - 6, top + 11, z + 5, RED, 0, 1, { size: 1.5, blink: -0.7 })
  }

  // ---- derrick over the wells: leans over and drops into the sea
  {
    b.toppling(-6, -8, -10, 0.55, 0.0855)
    const X = -6,
      Z = -10,
      y0 = upper,
      y1 = 71,
      wide = (k: number) => 5.6 * (1 - k) + 1.7 * k,
      bays = 9
    const at = (k: number, i: number): V => {
      const w = wide(k)
      return [X + (i === 0 || i === 3 ? -w : w), y0 + (y1 - y0) * k, Z + (i < 2 ? -w : w)]
    }
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      for (let n = 0; n < bays; n++) {
        const k = n / bays,
          m = (n + 1) / bays
        if (n % 3 === 2) tone(steel, 0.5, 0.06, 0.035)
        else tone(steel, 0.62, 0.62, 0.58)
        steel.beam(at(k, i), at(m, i), 0.5)
        steel.beam(at(k, i), at(k, j), 0.26, 0.3)
        steel.beam(at(k, i), at(m, j), 0.2, 0.29)
        steel.beam(at(k, j), at(m, i), 0.2, 0.29)
      }
    }
    // Windbreak round the drill floor, monkey board, crown and hoist
    for (let i = 0; i < 4; i++) {
      const p = at(0.02, i),
        q = at(0.02, (i + 1) % 4)
      tone(clad, 1.3, 1.5, 1.6)
      clad.slab(
        [(p[0] + q[0]) / 2, y0 + 4.6, (p[2] + q[2]) / 2],
        [(q[0] - p[0]) / 2, 0, (q[2] - p[2]) / 2],
        [0, 2.3, 0],
        [i % 2 ? 0.1 : 0, 0, i % 2 ? 0 : 0.1],
      )
    }
    grey()
    steel.box(X, y0 + 23, Z, 7, 0.3, 7)
    steel.box(X, y1, Z, 4.6, 1.2, 4.6)
    yellow()
    steel.box(X, y0 + 15, Z, 1.8, 3, 1.4)
    tone(steel, 0.05)
    for (const d of [-0.5, 0.5]) steel.beam([X + d, y0 + 18, Z], [X + d, y1, Z], 0.1)
    steel.tube([X, y0, Z], [X, y0 + 15, Z], 0.25, 6, false)
    for (const [k, i] of [
      [0.3, 0],
      [0.3, 2],
      [0.62, 1],
      [0.62, 3],
    ]) {
      const p = at(k, i)
      lamp(p[0], p[1], p[2], COOL, 22, 1.6, { size: 1.3, sea: k > 0.5 ? 0.8 : 0 })
    }
    lamp(X, y1 + 2, Z, RED, 0, 1.4, { size: 2.2, blink: -0.6 })
    b.whole(null)
  }
  // ---- flare boom reaching out over the sea
  b.toppling(-29, -6, -26, 0.15, 0.0714 * 0.98)
  grey(1.1)
  steel.truss([-29, upper - 4, -26], [FLARE[0], FLARE[1] - 1, FLARE[2]], 2.4, 13, 0.18)
  steel.beam([-25, upper, -26], [(FLARE[0] - 29) / 2, 50, -28], 0.3)
  tone(steel, 0.16, 0.1, 0.07)
  steel.tube([-29, upper - 2.4, -26], [FLARE[0], FLARE[1] + 0.6, FLARE[2]], 0.32, 7)
  b.lamp(FLARE[0], FLARE[1] + 5, FLARE[2], FIRE, 62, 5, { size: 13, sea: 6, body: false })
  b.whole(null)

  // ---- pedestal crane
  {
    const x = 26,
      z = 16
    tone(steel, 0.62, 0.34, 0.03)
    steel.tube([x, main, z], [x, upper + 6, z], 1.5, 14)
    b.toppling(x, -11, z, 0.3, 0.05)
    steel.box(x, upper + 6, z, 4.4, 3.6, 5, 0.5)
    b.windows(x + 1.4, upper + 8, z + 3, [0.01, 0], 1, [0, 1], 2, 1.6, 1, 0.5)
    tone(steel, 0.62, 0.34, 0.03)
    const tip: V = [x + 17, upper + 28, z + 15]
    steel.truss([x + 1, upper + 8, z + 1], tip, 1.6, 13, 0.16)
    steel.truss([x - 1, upper + 9.6, z - 1], [x - 2, upper + 17, z - 2], 1.4, 4, 0.16)
    tone(steel, 0.05)
    steel.beam([x - 2, upper + 17, z - 2], tip, 0.14)
    steel.beam(tip, [tip[0], main + 1, tip[2]], 0.12)
    tone(steel, 0.5, 0.2, 0.04)
    steel.box(tip[0], main, tip[2], 1, 1.6, 1)
    b.lamp(tip[0], tip[1] + 0.6, tip[2], RED, 0, 1, { size: 1.6, blink: -0.6 })
    b.whole(null)
  }

  // ---- launch rails on the southern side, facing the shipping lane
  for (const [x, turn] of [
    [-15, -0.22],
    [-1, 0],
    [13, 0.22],
  ]) {
    const z = 21.5,
      y = main,
      c = Math.cos(turn),
      s = Math.sin(turn),
      tilt = 0.5,
      ct = Math.cos(tilt),
      st = Math.sin(tilt)
    // Local frame: along the rails (south and up), across, and upward
    const f: V = [s * ct, st, c * ct],
      r: V = [c, 0, -s],
      u: V = [-s * st, ct, -c * st]
    const at = (a: number, q: number, h: number): V => [
      x + f[0] * a + r[0] * q + u[0] * h,
      y + 3.4 + f[1] * a + u[1] * h,
      z + f[2] * a + r[2] * q + u[2] * h,
    ]
    grey(0.9)
    steel.tube([x, y, z], [x, y + 2.2, z], 2, 14)
    steel.box(x, y + 2, z, 4.6, 1.2, 4, -turn)
    for (const q of [-1.7, 1.7]) {
      tone(steel, 0.2, 0.23, 0.2)
      steel.slab(
        at(0, q, 0),
        [f[0] * 6.4, f[1] * 6.4, f[2] * 6.4],
        [r[0] * 0.45, 0, r[2] * 0.45],
        [u[0] * 0.3, u[1] * 0.3, u[2] * 0.3],
      )
      // Missile: body, nose, fins
      tone(steel, 0.66, 0.67, 0.63)
      steel.tube(at(-5.4, q, 1.05), at(4.6, q, 1.05), 0.52, 12)
      tone(steel, 0.42, 0.05, 0.03)
      steel.tube(at(3.4, q, 1.05), at(3.9, q, 1.05), 0.54, 12, false)
      tone(steel, 0.66, 0.67, 0.63)
      for (let i = 0; i < 4; i++)
        steel.tube(at(4.6 + i * 0.5, q, 1.05), at(5.1 + i * 0.5, q, 1.05), 0.46 - i * 0.12, 10)
      for (const d of [-1, 1]) {
        tone(steel, 0.3, 0.32, 0.3)
        steel.slab(
          at(-4.4, q + d * 0.95, 1.05),
          [f[0] * 0.9, f[1] * 0.9, f[2] * 0.9],
          [r[0] * 0.5, 0, r[2] * 0.5],
          [u[0] * 0.05, u[1] * 0.05, u[2] * 0.05],
        )
        steel.slab(
          at(-4.4, q, 1.05 + d * 0.95),
          [f[0] * 0.9, f[1] * 0.9, f[2] * 0.9],
          [u[0] * 0.5, u[1] * 0.5, u[2] * 0.5],
          [r[0] * 0.05, 0, r[2] * 0.05],
        )
      }
    }
    // Hazard border and a blast plate behind
    yellow()
    steel.box(x, y + 0.02, z + 5.6, 8.4, 0.06, 0.4)
    steel.box(x, y + 0.02, z - 5.6, 8.4, 0.06, 0.4)
    grey(0.7)
    steel.slab(
      [x - s * 6.4, y + 2, z - c * 6.4],
      [c * 3.4, 0, -s * 3.4],
      [-s * 0.8, 2, -c * 0.8],
      [s * 0.12, 0.05, c * 0.12],
    )
  }
  // Lifeboats in davits, containers, vents
  for (const [x, z] of [
    [-32.4, 14],
    [-32.4, 4],
    [32.6, -2],
  ]) {
    tone(steel, 0.72, 0.16, 0.03)
    steel.tube([x, main + 1.6, z - 3.4], [x, main + 1.6, z + 3.4], 1.35, 12)
    steel.box(x, main + 2.4, z - 1.6, 1.5, 1.1, 2)
    grey()
    for (const d of [-3, 3]) steel.beam([x - Math.sign(x) * 1.6, main, z + d], [x, main + 5, z + d], 0.35)
  }
  for (const [x, z, k] of [
    [-19, 6, 0],
    [-19, 9, 1],
    [-19, 6, 2],
    [6, 10, 0],
    [6, 13, 2],
  ] as const) {
    tone(
      clad,
      ...([
        [2.6, 0.7, 0.25],
        [0.4, 1, 1.7],
        [2.2, 2.2, 2.1],
      ][k] as V),
    )
    clad.box(x, upper + (x < 0 && k === 2 ? 2.6 : 0), z, 6, 2.6, 2.5)
  }
  for (let i = 0; i < 6; i++) {
    tone(steel, 0.5)
    const x = -22 + i * 1.5
    steel.tube([x, upper, 16], [x, upper + 6.5, 16], 0.42, 9)
    tone(steel, 0.05)
    steel.tube([x, upper + 6.4, 16], [x, upper + 6.8, 16.8], 0.45, 9)
  }
  // Zigzag stairs up the north and east faces
  for (const [x, z, sx] of [
    [-12, -30.4, 1],
    [31.6, 18, 0],
  ] as const)
    for (let f = 0; f < 3; f++) {
      const y = [cellar, main, 10][f],
        h = f === 2 ? cellar - 10 : 7,
        d = f % 2 ? -4 : 4
      yellow()
      steel.slab(
        [x + (sx ? 0 : 0.8), y + h / 2, z - (sx ? 0.8 : 0)],
        sx ? [d, h / 2, 0] : [0, h / 2, d],
        [0, 0.12, 0],
        sx ? [0, 0, 0.6] : [0.6, 0, 0],
      )
      for (const e of [-0.6, 0.6])
        steel.beam(
          sx ? [x - d, y + 1.1, z - 0.8 + e] : [x + 0.8 + e, y + 1.1, z - d],
          sx ? [x + d, y + h + 1.1, z - 0.8 + e] : [x + 0.8 + e, y + h + 1.1, z + d],
          0.1,
        )
    }

  // ---- lights: warm strings on every edge, cool floods over the rails, lamps under the decks that reach the sea
  for (const [y, r, step] of [
    [cellar, 28.4, 3],
    [main, 30.4, 4],
  ] as const)
    for (let i = 0; i < step; i++)
      for (let s = 0; s < 4; s++) {
        const u = -r + ((i + 0.5) * 2 * r) / step,
          [x, z] = [
            [u, r],
            [r, u],
            [u, -r],
            [-r, u],
          ][s]
        grey()
        steel.beam([x, y, z], [x, y + 3, z], 0.14)
        lamp(x, y + 3.1, z, WARM, 17, 1.5, { size: 1.3, sea: s === 0 || i === 1 ? 1.1 : 0.6 })
      }
  for (let i = 0; i < 4; i++)
    lamp(-18 + (i % 2) * 36, cellar - 2, -18 + (i >> 1) * 36, WARM, 30, 2.6, { size: 1.6, sea: 1.4 })
  for (let i = 0; i < 6; i++) lamp(-20 + i * 8, main - 2, 14 - (i % 2) * 20, WARM, 13, 1.2, { size: 0.9 })
  for (const x of [-22, -8, 6, 19]) {
    grey()
    steel.beam([x, upper, 20], [x, upper + 5.5, 20.6], 0.2)
    lamp(x, upper + 5.6, 21, COOL, 27, 3.2, { size: 2.1, sea: 2 })
  }
  for (const [x, z] of [
    [-24, -27],
    [-24, 0],
    [9, -27],
  ]) {
    grey()
    steel.beam([x, upper, z], [x, upper + 4, z], 0.16)
    lamp(x, upper + 4.2, z, WARM, 20, 1.7, { size: 1.4, sea: 0.8 })
  }
  b.debris(
    150,
    () => [span(-27, 27), span(20, 50), span(-27, 27)],
    () => (rnd() < 0.35 ? -0.4 : -9),
    2,
    0.85,
    22,
  )
}
