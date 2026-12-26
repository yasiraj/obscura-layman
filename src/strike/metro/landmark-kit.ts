/** Parts the monuments are built from: oriented panels, rings, rails, stairs, dials, flags and masts. */
import { Face } from './facades'
import { oval, rect, tint, type Mesher, type P, type V, type Volume } from './roofs'

export const TAU = Math.PI * 2

export const box = (x: number, z: number, w: number, d: number, top: number): Volume => ({
  x,
  z,
  w,
  d,
  top,
  kind: 'flat',
  rise: 0,
})
/** A round or ringed volume. `hole` is the fraction of the ellipse left open in its middle. */
export const disc = (x: number, z: number, r: number, top: number, rz = r, hole?: number): Volume => ({
  x,
  z,
  w: r * 2,
  d: rz * 2,
  top,
  kind: 'round',
  rise: 0,
  hole,
})

/** A box that overhangs what is under it, so it is closed underneath as well. */
export function slab(m: Mesher, cx: number, cz: number, w: number, d: number, y0: number, y1: number) {
  m.box(cx, cz, w, d, y0, y1)
  face(
    m,
    rect(cx, cz, w, d).map(([x, z]): V => [x, y0, z]),
    [0, -1, 0],
  )
  return m
}

/** A flat convex panel turned to face `out`, whichever way round its corners were given. */
export function face(m: Mesher, pts: V[], out: V) {
  let x = 0,
    y = 0,
    z = 0
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length]
    x += (a[1] - b[1]) * (a[2] + b[2])
    y += (a[2] - b[2]) * (a[0] + b[0])
    z += (a[0] - b[0]) * (a[1] + b[1])
  }
  return m.poly(x * out[0] + y * out[1] + z * out[2] >= 0 ? pts : [...pts].reverse())
}

/** The flat ring between two outlines with as many corners each. `up` -1 shows its underside. */
export function annulus(m: Mesher, outer: P[], inner: P[], y: number, up = 1) {
  for (let i = 0; i < outer.length; i++) {
    const j = (i + 1) % outer.length
    face(
      m,
      [
        [outer[i][0], y, outer[i][1]],
        [outer[j][0], y, outer[j][1]],
        [inner[j][0], y, inner[j][1]],
        [inner[i][0], y, inner[i][1]],
      ],
      [0, up, 0],
    )
  }
  return m
}

/** A closed kerb or cornice: a ring with an outer side, an inner side and a top, from y0 to y1. */
export function curb(m: Mesher, outer: P[], inner: P[], y0: number, y1: number, round = true) {
  m.walls(outer, y0, outer, y1, round)
  const back = [...inner].reverse()
  m.walls(back, y0, back, y1, round)
  return annulus(m, outer, inner, y1)
}

/** Posts and a hand rail along a run of points (each at its own height). */
export function rail(m: Mesher, pts: V[], h = 1.1, every = 3, closed = false, t = 0.14) {
  const last = closed ? pts.length : pts.length - 1
  let run = 0
  for (let i = 0; i < last; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length],
      l = Math.hypot(b[0] - a[0], b[2] - a[2])
    m.beam([a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], t)
    for (; run < l; run += every) {
      const k = run / l,
        p: V = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
      m.beam(p, [p[0], p[1] + h, p[2]], t)
    }
    run -= l
  }
  return m
}

/** An outline lifted to height y, for `rail`. */
export const lift = (pts: P[], y: number): V[] => pts.map(([x, z]) => [x, y, z])

/** Steps climbing toward +z from (z0, y0) to (z1, y1), solid down to `base`, with a cheek wall each side. */
export function stairs(
  m: Mesher,
  x: number,
  z0: number,
  z1: number,
  y0: number,
  y1: number,
  width: number,
  n: number,
  tread: V,
  cheek: V,
  base = -2,
) {
  const run = (z1 - z0) / n,
    rise = (y1 - y0) / n
  for (let i = 0; i < n; i++) {
    m.paint(i % 2 ? tread : [tread[0] * 0.93, tread[1] * 0.93, tread[2] * 0.93]).box(
      x,
      z0 + run * (i + 0.5),
      width,
      Math.abs(run),
      base,
      y0 + rise * (i + 1),
    )
  }
  for (const side of [-1, 1]) {
    const xa = x + side * (width / 2),
      xb = xa + side * 0.9,
      lip = 1
    m.paint(cheek)
    for (const xx of [xa, xb])
      face(
        m,
        [
          [xx, base, z0],
          [xx, base, z1],
          [xx, y1 + lip, z1],
          [xx, y0 + lip, z0],
        ],
        [xx === xa ? -side : side, 0, 0],
      )
    face(
      m,
      [
        [xa, y0 + lip, z0],
        [xb, y0 + lip, z0],
        [xb, y1 + lip, z1],
        [xa, y1 + lip, z1],
      ],
      [0, 1, 0],
    )
    face(
      m,
      [
        [xa, base, z0],
        [xb, base, z0],
        [xb, y0 + lip, z0],
        [xa, y0 + lip, z0],
      ],
      [0, 0, -Math.sign(z1 - z0)],
    )
    face(
      m,
      [
        [xa, base, z1],
        [xb, base, z1],
        [xb, y1 + lip, z1],
        [xa, y1 + lip, z1],
      ],
      [0, 0, Math.sign(z1 - z0)],
    )
  }
  return m
}

/** A clock at `c` looking along the level direction `out`, showing the given hour and minute. */
export function dial(m: Mesher, c: V, out: [number, number], r: number, hour: number, minute: number) {
  const [ox, oz] = out,
    at = (u: number, v: number, lift: number): V => [
      c[0] - oz * u + ox * lift,
      c[1] + v,
      c[2] + ox * u + oz * lift,
    ]
  const circle = (radius: number, lift: number, i: number, n: number) =>
    at(Math.cos((i / n) * TAU) * radius, Math.sin((i / n) * TAU) * radius, lift)
  const n = 24
  m.paint(tint('#d9ab45'), Face.metal)
  for (let i = 0; i < n; i++)
    face(
      m,
      [
        circle(r, 0.34, i, n),
        circle(r * 1.16, 0.34, i, n),
        circle(r * 1.16, 0.34, i + 1, n),
        circle(r, 0.34, i + 1, n),
      ],
      [ox, 0, oz],
    )
  // the drum the dial is set in, so it has a side to it
  for (let i = 0; i < n; i++)
    face(
      m,
      [
        circle(r * 1.16, 0.34, i, n),
        circle(r * 1.16, -0.2, i, n),
        circle(r * 1.16, -0.2, i + 1, n),
        circle(r * 1.16, 0.34, i + 1, n),
      ],
      [
        -oz * Math.cos(((i + 0.5) / n) * TAU),
        Math.sin(((i + 0.5) / n) * TAU),
        ox * Math.cos(((i + 0.5) / n) * TAU),
      ],
    )
  m.paint(tint('#efe4c4', 0.55), Face.lamp)
  face(
    m,
    Array.from({ length: n }, (_, i) => circle(r, 0.3, i, n)),
    [ox, 0, oz],
  )
  m.paint(tint('#1f1c1a'))
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU,
      c0 = Math.cos(a),
      s0 = Math.sin(a),
      w = i % 3 ? 0.035 : 0.065,
      inner = i % 3 ? 0.8 : 0.72,
      p = (k: number, side: number) => at((c0 * k - s0 * side) * r, (s0 * k + c0 * side) * r, 0.34)
    face(m, [p(inner, -w), p(0.93, -w), p(0.93, w), p(inner, w)], [ox, 0, oz])
  }
  // twelve is up; hands turn to the right as the face is read
  const hand = (turn: number, length: number, t: number, lift: number) => {
    const a = Math.PI / 2 + turn * TAU
    m.beam(at(0, 0, lift), at(Math.cos(a) * r * length, Math.sin(a) * r * length, lift), t, t * 0.6)
  }
  hand(((hour % 12) + minute / 60) / 12, 0.52, r * 0.1, 0.46)
  hand(minute / 60, 0.8, r * 0.065, 0.56)
  return m
}

/** A pole from (x, y, z) with a cloth flying from its head toward `toward` (a level direction). */
export function flag(
  m: Mesher,
  x: number,
  y: number,
  z: number,
  h: number,
  colour: V,
  toward: [number, number],
) {
  const [dx, dz] = toward,
    top = y + h
  m.paint(tint('#d9d6cc'), Face.metal).beam([x, y, z], [x, top, z], 0.24, 0.16)
  m.paint(colour, Face.cloth)
  const w = h * 0.34,
    d = h * 0.22,
    n = 3
  for (let i = 0; i < n; i++) {
    const at = (k: number, v: number): V => {
      const wave = Math.sin(k * 4.4) * 0.22 * k
      return [x + dx * w * k - dz * wave, top - 0.15 - v * d - k * 0.3, z + dz * w * k + dx * wave]
    }
    m.poly([at(i / n, 1), at((i + 1) / n, 1), at((i + 1) / n, 0), at(i / n, 0)])
  }
  return m
}

/** A square lattice mast, braced all the way up. */
export function lattice(
  m: Mesher,
  x: number,
  z: number,
  y0: number,
  y1: number,
  w0: number,
  w1: number,
  bays = 6,
) {
  const corner = (i: number, k: number): V => {
    const w = (w0 + (w1 - w0) * k) / 2,
      sx = i === 0 || i === 3 ? 1 : -1,
      sz = i < 2 ? 1 : -1
    return [x + sx * w, y0 + (y1 - y0) * k, z + sz * w]
  }
  for (let i = 0; i < 4; i++) m.beam(corner(i, 0), corner(i, 1), 0.36, 0.26)
  for (let b = 0; b < bays; b++)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4,
        lo = b / bays,
        hi = (b + 1) / bays
      m.beam(corner(b % 2 ? i : j, lo), corner(b % 2 ? j : i, hi), 0.14)
      m.beam(corner(i, hi), corner(j, hi), 0.14)
    }
  return m
}

/** A point of an ellipse about (cx, cz) at parameter angle a. */
export const around = (cx: number, cz: number, rx: number, rz: number, a: number, y: number): V => [
  cx + Math.cos(a) * rx,
  y,
  cz + Math.sin(a) * rz,
]

/** A ring of beams, lying level or standing in any plane given by two unit axes. */
export function hoop(m: Mesher, c: V, r: number, u: V, v: V, t: number, n = 16) {
  const at = (i: number): V => {
    const a = (i / n) * TAU,
      cu = Math.cos(a) * r,
      cv = Math.sin(a) * r
    return [c[0] + u[0] * cu + v[0] * cv, c[1] + u[1] * cu + v[1] * cv, c[2] + u[2] * cu + v[2] * cv]
  }
  for (let i = 0; i < n; i++) m.beam(at(i), at(i + 1), t)
  return m
}

/** A level ring walk on brackets about a round shaft, with its rail. */
export function gallery(
  m: Mesher,
  cx: number,
  cz: number,
  inner: number,
  outer: number,
  y: number,
  floor: V,
  iron: V,
  n = 16,
) {
  const out = oval(cx, cz, outer, outer, n),
    inn = oval(cx, cz, inner, inner, n)
  m.paint(floor)
  annulus(m, out, inn, y + 0.25)
  annulus(m, out, inn, y, -1)
  m.walls(out, y, out, y + 0.25, true)
  m.paint(iron, Face.metal)
  rail(m, lift(out, y + 0.25), 1.1, 2.6, true, 0.12)
  return m
}

/** Dot letters five rows high, top row first. N and W need five columns to stay readable. */
const font: Record<string, string[]> = {
  A: ['010', '101', '111', '101', '101'],
  C: ['111', '100', '100', '100', '111'],
  D: ['110', '101', '101', '101', '110'],
  E: ['111', '100', '110', '100', '111'],
  G: ['111', '100', '101', '101', '111'],
  I: ['111', '010', '010', '010', '111'],
  L: ['100', '100', '100', '100', '111'],
  N: ['10001', '11001', '10101', '10011', '10001'],
  O: ['111', '101', '101', '101', '111'],
  R: ['110', '101', '110', '101', '101'],
  S: ['111', '100', '111', '001', '111'],
  T: ['111', '010', '010', '010', '010'],
  W: ['10001', '10001', '10101', '10101', '01010'],
}
/** A short sign, centred on `c`, read by someone looking back along the level direction `out`. */
export function lettering(m: Mesher, text: string, c: V, out: [number, number], dot: number) {
  const [ox, oz] = out,
    glyphs = Array.from(text, (ch) => font[ch]).filter(Boolean),
    wide = glyphs.reduce((sum, g) => sum + g[0].length + 1, -1)
  // the reader's right is (oz, -ox)
  const p = (col: number, row: number): V => [
    c[0] + (col - wide / 2) * dot * oz,
    c[1] + (2.5 - row) * dot,
    c[2] - (col - wide / 2) * dot * ox,
  ]
  let left = 0
  for (const g of glyphs) {
    g.forEach((bits, row) => {
      for (const run of bits.matchAll(/1+/g)) {
        const from = left + run.index,
          to = from + run[0].length
        face(m, [p(from, row), p(to, row), p(to, row + 1), p(from, row + 1)], [ox, 0, oz])
      }
    })
    left += g[0].length + 1
  }
  return m
}
