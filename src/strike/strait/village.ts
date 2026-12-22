/** A small fishing village with a lighthouse. Civilian: never a target of the mission. */
import type { V } from '../site/shape'
import { TAU, type Builder, type Site } from './build'
import { COOL, RED, WARM, GREEN } from './glow'
import { BEACON, BEACONS } from './plan'
import { STACKS, VILLAGE } from './relief'

const PAINT: V[] = [
  [2.6, 0.42, 0.24],
  [2.4, 0.4, 0.22],
  [2.9, 2.8, 2.5],
  [2.9, 2.8, 2.5],
  [2.4, 1.5, 0.45],
  [0.8, 1.3, 1.6],
  [1.1, 1.5, 1.0],
]

export function buildVillage(b: Builder, t: Site, height: (x: number, z: number) => number) {
  const { stone, clad, steel, tone, span, rnd } = b
  const holes: V[] = [
    [t.x - 40, 8, t.z + 20],
    [t.x + 30, 16, t.z - 60],
    [t.x, 14, t.z + 70],
  ]
  b.begin(t, { cell: [7, 9, 7], rest: () => 0, out: 3, late: 1.2, reach: 26, holes, stand: () => -99 })
  // Rubble must stop at the ground under each house.
  const settle = (y: number) => {
    for (const k of b.all) {
      const rule = k.rule
      k.rule = (px, py, pz) => {
        const p = rule(px, py, pz)
        return py < y + 0.7 ? { ...p, stage: 0 } : { ...p, rest: y + Math.abs(p.seed) * 0.7 }
      }
    }
  }
  const base = b.all.map((k) => k.rule)
  const free = () =>
    b.all.forEach((k, i) => {
      k.rule = base[i]
      k.piece = null
    })

  function house(
    x: number,
    z: number,
    w: number,
    l: number,
    h: number,
    yaw: number,
    paint: V,
    floor: number,
    lit: number,
    stilts = false,
  ) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      at = (u: number, y: number, v: number): V => [x + c * u - s * v, floor + y, z + s * u + c * v]
    settle(Math.max(0.2, floor))
    if (stilts)
      for (const u of [-1, 0, 1])
        for (const v of [-1, 1]) {
          tone(steel, 0.1, 0.075, 0.05)
          steel.tube(at((u * w) / 2.2, -5, (v * l) / 2.2), at((u * w) / 2.2, 0, (v * l) / 2.2), 0.22, 6, false)
        }
    else {
      tone(stone, 0.75)
      stone.box(x, floor - 2.4, z, w + 0.3, 2.9, l + 0.3, yaw)
    }
    const shade = span(0.85, 1.08)
    tone(clad, paint[0] * shade, paint[1] * shade, paint[2] * shade)
    for (const v of [-1, 1]) clad.box(...at(0, 0.4, (v * l) / 2), w, h, 0.2, yaw)
    for (const u of [-1, 1]) clad.box(...at((u * w) / 2, 0.4, 0), 0.2, h, l, yaw)
    // Gables close the ends under the ridge, which runs along the longer side (l)
    const rise = w * 0.46,
      e = 0.55
    for (const v of [-1, 1]) {
      const g = at(0, h + 0.4, (v * l) / 2)
      clad.slab(
        g,
        [(c * w) / 4, rise / 2, (s * w) / 4],
        [(c * w) / 4, -rise / 2, (s * w) / 4],
        [-s * 0.13, 0, c * 0.13],
      )
    }
    const dark = rnd()
    for (const u of [-1, 1]) {
      if (dark < 0.5) tone(clad, 0.42, 0.42, 0.46)
      else if (dark < 0.8) tone(clad, 0.9, 0.38, 0.24)
      else tone(clad, 0.5, 0.56, 0.4)
      const m = at((u * (w / 2 + e)) / 2, h + 0.55 + rise / 2 - (e * rise) / w, 0),
        hw = (w / 2 + e) / 2,
        dy = (rise + (e * 2 * rise) / w) / 2
      clad.slab(m, [c * u * hw, -dy, s * u * hw], [0, 0.11, 0], [-s * (l / 2 + e), 0, c * (l / 2 + e)])
    }
    if (rnd() < 0.7) {
      tone(stone, 0.8, 0.6, 0.52)
      stone.box(...at(w * 0.12, h + rise * 0.6, l * 0.22), 0.8, rise * 0.7 + 1, 0.8, yaw)
    }
    // Windows with pale frames on all sides, and a door
    for (let f = 0; f < (h > 4.4 ? 2 : 1); f++) {
      const y = 1.9 + f * 2.7
      for (const u of [-1, 1]) {
        const n = Math.max(2, Math.round(l / 3)),
          p = at((u * w) / 2 + u * 0.1, y, -l / 2 + l / n / 2)
        b.windows(p[0], p[1], p[2], [(-s * l) / n, (c * l) / n], n, [c * u, s * u], 1, 1.25, lit)
      }
      for (const v of [-1, 1]) {
        const n = Math.max(1, Math.round(w / 3.4)),
          p = at(-w / 2 + w / n / 2, y, (v * l) / 2 + v * 0.1)
        b.windows(p[0], p[1], p[2], [(c * w) / n, (s * w) / n], n, [-s * v, c * v], 1, 1.25, lit)
      }
    }
    free()
  }
  /** Village coast faces west; find the waterline for a given z. */
  const beach = (z: number) => {
    let x = VILLAGE.x + 60
    while (x > 1000 && height(x, z) > 0.4) x -= 3
    return x
  }
  const spots: [number, number, number][] = []
  const clear = (x: number, z: number, r: number) =>
    spots.every((q) => Math.hypot(q[0] - x, q[1] - z) > r + q[2])
  // Boathouses on stilts along the water
  for (let z = VILLAGE.z - 170; z < VILLAGE.z + 175; z += 17) {
    if (Math.abs(z - VILLAGE.z + 6) < 14) continue
    const x = beach(z) + 1
    house(
      x,
      z,
      span(7, 9),
      span(9, 12),
      3.6,
      Math.PI / 2 + span(-0.08, 0.08),
      PAINT[rnd() < 0.75 ? 0 : 2],
      2.6,
      0.5,
      true,
    )
    spots.push([x, z, 8])
    if (rnd() < 0.6) b.lamp(x - 7, 5.4, z + 5, WARM, 28, 2.8, { size: 1.4, sea: 1.5 })
  }
  // Houses in loose rows up the slope, gables to the sea
  for (let row = 0; row < 6; row++)
    for (let z = VILLAGE.z - 210 + row * 7; z < VILLAGE.z + 220; z += span(19, 32)) {
      const x = beach(z) + 34 + row * 30 + span(-6, 6),
        y = height(x, z)
      if (
        y < 3 ||
        y > 70 ||
        !clear(x, z, 9) ||
        Math.hypot(height(x + 6, z) - height(x - 6, z), height(x, z + 6) - height(x, z - 6)) > 7
      )
        continue
      const big = rnd() < 0.3
      house(
        x,
        z,
        span(6.5, 8.5),
        big ? span(12, 15) : span(8.5, 11),
        big || rnd() < 0.4 ? 5.6 : 3.4,
        Math.PI / 2 + span(-0.25, 0.25) + (rnd() < 0.25 ? Math.PI / 2 : 0),
        PAINT[Math.floor(rnd() * PAINT.length)],
        y,
        0.6,
      )
      spots.push([x, z, 8])
    }
  // Street lamps along each row
  for (let row = 0; row < 5; row++)
    for (let i = 0; i < 9; i++) {
      const z = VILLAGE.z - 185 + i * 46 + row * 9,
        x = beach(z) + 20 + row * 31,
        y = height(x, z)
      if (y < 2 || y > 60) continue
      settle(y)
      tone(steel, 0.12)
      steel.beam([x, y - 0.5, z], [x, y + 5.4, z], 0.16)
      free()
      b.lamp(x, y + 5.5, z, WARM, 34, 3, { size: 1.5 })
    }
  // Harbour: a pier with a light, a breakwater arm and moored boats
  {
    const z = VILLAGE.z - 6,
      x0 = beach(z) + 6,
      x1 = x0 - 92
    settle(-1)
    for (let x = x0; x > x1; x -= 4) {
      tone(steel, 0.2, 0.15, 0.1)
      steel.box(x - 2, 2.2, z, 3.94, 0.3, 6)
      if (Math.round(x0 - x) % 8 === 0)
        for (const s of [-1, 1]) {
          tone(steel, 0.09, 0.07, 0.05)
          steel.tube([x, -6, z + s * 2.6], [x, 3.2, z + s * 2.6], 0.26, 6)
        }
    }
    free()
    for (let i = 0; i < 5; i++) {
      settle(2.4)
      tone(steel, 0.15)
      steel.beam([x0 - 8 - i * 19, 2.4, z + 2.6], [x0 - 8 - i * 19, 7, z + 2.6], 0.14)
      free()
      b.lamp(x0 - 8 - i * 19, 7.1, z + 2.6, WARM, 28, 2.8, { size: 1.5, sea: 2 })
    }
    b.lamp(x1 + 1, 8.6, z - 2.4, GREEN, 0, 1, { size: 1.4, blink: -0.4, sea: 0.7 })
    house(x1 + 12, z - 6.4, 6, 9, 3.4, 0, PAINT[4], 2.4, 1, true)
    for (let i = 0; i < 13; i++) {
      const a = i < 8,
        x = a ? x0 - 20 - i * 9 : beach(z + 40 + i * 9) - 14,
        q = a ? z + (i % 2 ? 6.2 : -9 - (i > 5 ? 9 : 0)) : z + 40 + i * 9,
        l = span(6, 10.5),
        wd = l * 0.17,
        yaw = a ? 0 : span(-0.4, 0.4),
        c = Math.cos(yaw),
        s = Math.sin(yaw)
      settle(-1)
      const p = [
        [0.12, 0.2, 0.3],
        [0.6, 0.6, 0.56],
        [0.45, 0.07, 0.04],
      ][i % 3]
      tone(steel, p[0], p[1], p[2])
      steel.box(x, -0.6, q, l * 0.72, 1.7, wd * 2, yaw)
      for (const v of [-1, 1])
        steel.slab(
          [x + c * l * 0.45 - s * v * wd * 0.5, 0.35, q + s * l * 0.45 + c * v * wd * 0.5],
          [c * l * 0.13 + s * v * wd * 0.45, 0.12, s * l * 0.13 - c * v * wd * 0.45],
          [0, 0.95, 0],
          [-s * v * wd * 0.5, 0, c * v * wd * 0.5],
        )
      tone(steel, 0.68, 0.68, 0.64)
      steel.box(x - c * l * 0.12, 1.1, q - s * l * 0.12, l * 0.24, 1.9, wd * 1.4, yaw)
      tone(steel, 0.3)
      steel.beam([x - c * l * 0.05, 2.8, q], [x - c * l * 0.05, 5.6, q], 0.1)
      free()
      if (i % 3 === 0) b.lamp(x, 5.8, q, WARM, 0, 1, { size: 0.8, sea: 0.5 })
    }
  }
  // Chapel on the hill
  {
    let cx = beach(VILLAGE.z - 40) + 206,
      cz = VILLAGE.z - 40
    const y = height(cx, cz)
    house(cx, cz, 9, 18, 6, Math.PI / 2, PAINT[2], y, 0.8)
    settle(y)
    tone(clad, 2.9, 2.8, 2.6)
    clad.box(cx - 10.5, y - 1, cz, 4.4, 14, 4.4)
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU,
        c = Math.cos(a),
        s = Math.sin(a)
      tone(clad, 0.5, 0.5, 0.55)
      clad.slab(
        [cx - 10.5 + c * 1.15, y + 16.8, cz + s * 1.15],
        [-c * 1.15, 3.8, -s * 1.15],
        [c * 0.1, 0.05, s * 0.1],
        [-s * 1.6, 0, c * 1.6],
      )
    }
    free()
    b.lamp(cx - 14, y + 5, cz + 4, WARM, 26, 2.2, { size: 1.2 })
  }
}

export function buildLighthouse(b: Builder, t: Site, ground: number) {
  const { stone, clad, steel, tone, span } = b
  b.begin(t, {
    cell: [6, 6, 6],
    rest: () => ground + span(0, 1.5),
    out: 4,
    late: 0.8,
    reach: 3,
    holes: [
      [t.x + 3, ground + 12, t.z],
      [t.x - 3, ground + 18, t.z],
      [t.x, ground + 6, t.z + 3],
    ],
    stand: () => ground + 4,
  })
  const N = 16,
    H = 26
  for (let l = 0; l < 9; l++)
    for (let i = 0; i < N; i++) {
      const y0 = ground + (l * H) / 9,
        r = 4 - l * 0.17,
        a = ((i + (l % 2) * 0.5) / N) * TAU,
        c = Math.cos(a),
        s = Math.sin(a),
        v = span(0.95, 1.04)
      if (l === 3 || l === 6) tone(stone, 1.5 * v, 0.2 * v, 0.13 * v)
      else tone(stone, 2.0 * v, 2.0 * v, 1.9 * v)
      stone.slab(
        [t.x + c * r, y0 + H / 18, t.z + s * r],
        [(-s * r * TAU) / N / 2, 0, (c * r * TAU) / N / 2],
        [-c * 0.085, H / 18, -s * 0.085],
        [c * 0.3, 0, s * 0.3],
        [t.x, t.z],
      )
    }
  for (const [y, a] of [
    [6, 1.9],
    [12, 3.1],
    [18, 1.6],
  ])
    b.windows(
      t.x + Math.cos(a) * (4.35 - y * 0.06),
      ground + y,
      t.z + Math.sin(a) * (4.35 - y * 0.06),
      [-Math.sin(a) * 0.01, Math.cos(a) * 0.01],
      1,
      [Math.cos(a), Math.sin(a)],
      0.9,
      1.4,
      1,
    )
  const top = ground + H
  b.whole({ pivot: [t.x, top, t.z], rest: ground + 2.5, stage: 3, delay: 0.25, seed: 0.31, out: -7 })
  tone(steel, 0.6, 0.6, 0.57)
  steel.lathe(
    t.x,
    t.z,
    [
      [2.6, top - 0.8],
      [4, top],
      [4, top + 0.35],
      [0, top + 0.35],
    ],
    20,
  )
  tone(steel, 0.12)
  for (let i = 0; i < 12; i++) {
    const p = (k: number): V => [
      t.x + Math.cos((k / 12) * TAU) * 3.8,
      top + 0.3,
      t.z + Math.sin((k / 12) * TAU) * 3.8,
    ]
    b.rail(p(i), p(i + 1), 3)
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU
    tone(steel, 0.35, 0.05, 0.03)
    steel.beam(
      [t.x + Math.cos(a) * 1.9, top + 0.3, t.z + Math.sin(a) * 1.9],
      [t.x + Math.cos(a) * 1.9, top + 3.4, t.z + Math.sin(a) * 1.9],
      0.14,
    )
  }
  tone(steel, 0.85, 0.8, 0.6, 1)
  steel.lathe(
    t.x,
    t.z,
    [
      [0.7, top + 0.8],
      [0.95, top + 1.8],
      [0.7, top + 2.8],
    ],
    12,
  )
  steel.lit = 0
  tone(steel, 0.42, 0.05, 0.03)
  steel.lathe(
    t.x,
    t.z,
    [
      [2.3, top + 3.3],
      [1.5, top + 4.4],
      [0.3, top + 5],
      [0.15, top + 6.4],
      [0, top + 6.4],
    ],
    16,
  )
  b.whole(null)
  // Keeper's house
  for (const s of [-1, 1]) {
    tone(clad, 2.8, 2.7, 2.4)
    clad.box(t.x + 11, ground, t.z + s * 3, 9, 3.4, 0.25)
    clad.box(t.x + 11 + s * 4.5, ground, t.z, 0.25, 3.4, 6)
    tone(clad, 0.95, 0.35, 0.22)
    clad.slab([t.x + 11, ground + 4.5, t.z + s * 1.7], [5, 0, 0], [0, 0.1, 0], [0, -s * 1.15, 1.8])
    b.windows(t.x + 8.4, ground + 1.9, t.z + s * 3.12, [2.6, 0], 3, [0, s], 1, 1.1, 1)
    tone(clad, 2.8, 2.7, 2.4)
    clad.slab([t.x + 11 + s * 4.5, ground + 3.4, t.z], [0, 1.1, 1.5], [0, -1.1, 1.5], [0.13, 0, 0])
  }
  b.lamp(t.x + 6, ground + 4.4, t.z + 4, WARM, 20, 1.8, { size: 1.1 })
  b.lamp(t.x, top + 1.8, t.z, WARM, 26, 1.6, { size: 5, blink: 2, body: false, sea: 1.4 })
}

/** Fixed pile beacons beside the channel */
export function buildBeacons(
  b: Builder,
  height: (x: number, z: number) => number,
  feet: [number, number, number][],
) {
  b.still()
  // Every stack carries a red lamp on its crown and a white one at the foot of its southern face, so height and distance can be read at speed.
  STACKS.forEach(([x, z, r, tall], i) => {
    let px = x,
      pz = z,
      py = 0
    for (let u = -r * 0.5; u <= r * 0.5; u += 4)
      for (let v = -r * 0.5; v <= r * 0.5; v += 4) {
        const y = height(x + u, z + v)
        if (y > py && y < tall * 1.2) ((py = y), (px = x + u), (pz = z + v))
      }
    b.tone(b.steel, 0.12)
    b.steel.beam([px, py - 3, pz], [px, py + 4, pz], 0.3)
    b.lamp(px, py + 4.2, pz, RED, 0, 1.6, { size: 5.5, blink: -0.45 - (i % 4) * 0.06 })
    const [fx, fy, fz] = feet[i]
    b.tone(b.steel, 0.12)
    b.steel.tube([fx, -6, fz], [fx, fy - 0.4, fz], 0.35, 7, false)
    b.lamp(fx, fy, fz, WARM, 0, 2.4, { size: 5, sea: 3.5 })
  })
  BEACONS.forEach(([x, z], i) => {
    const { steel, tone } = b,
      red = x < 0
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU
      tone(steel, 0.1, 0.09, 0.07)
      steel.tube(
        [x + Math.cos(a) * 2.4, -6, z + Math.sin(a) * 2.4],
        [x + Math.cos(a) * 1, 5, z + Math.sin(a) * 1],
        0.3,
        7,
        false,
      )
    }
    if (red) tone(steel, 0.5, 0.05, 0.03)
    else tone(steel, 0.05, 0.3, 0.12)
    steel.tube([x, 4, z], [x, BEACON - 2, z], 0.75, 12)
    steel.tube([x, 4.6, z], [x, 5, z], 2, 12)
    tone(steel, 0.7)
    steel.tube([x, BEACON - 5, z], [x, BEACON - 4, z], 0.78, 12, false)
    b.lamp(x, BEACON, z, red ? RED : GREEN, 0, 1.5, { size: 5, blink: -0.35 - (i % 3) * 0.07, sea: 2.5 })
  })
  void COOL
}
