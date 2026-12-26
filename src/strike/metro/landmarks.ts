/**
 * One sculpted monument per city, built around the origin inside a 140 m square. Each returns the
 * collision volumes that match what was drawn. The arena has its own file, the shared parts theirs.
 */
import type { CityId } from './atlas'
import { Face } from './facades'
import { arena } from './landmark-arena'
import {
  annulus,
  box,
  curb,
  dial,
  disc,
  face,
  flag,
  gallery,
  hoop,
  lettering,
  lift,
  rail,
  slab,
  stairs,
  TAU,
} from './landmark-kit'
import {
  Mesher,
  oval,
  rect,
  roof,
  rooftop,
  scaled,
  tint,
  tree,
  tube,
  turned,
  type P,
  type V,
  type Volume,
} from './roofs'

/** A four-cornered panel turned to face `out`. */
const sheet = (m: Mesher, a: V, b: V, c: V, d: V, out: V) => face(m, [a, b, c, d], out)
/** A level panel given by its corners on the plan. */
const flat = (m: Mesher, pts: P[], y: number) =>
  face(
    m,
    pts.map(([x, z]): V => [x, y, z]),
    [0, 1, 0],
  )
/** A quad of a curved skin given as at(t, s), lit by the curve's own normals. */
function curved(m: Mesher, at: (t: number, s: number) => V, t: number[], s: number[], out: V) {
  const corners = [
    [t[0], s[0]],
    [t[1], s[0]],
    [t[1], s[1]],
    [t[0], s[1]],
  ]
  const points = corners.map(([i, k]) => at(i, k))
  const normals = corners.map(([i, k]): V => {
    const i0 = Math.max(0, i - 0.02),
      i1 = Math.min(0.97, i + 0.02),
      a = at(i1, k),
      b = at(i0, k),
      c = at(Math.min(i, 0.97), Math.min(1, k + 0.02)),
      e = at(Math.min(i, 0.97), Math.max(0, k - 0.02))
    const u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
      v = [c[0] - e[0], c[1] - e[1], c[2] - e[2]],
      n: V = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    return n[0] * out[0] + n[1] * out[1] + n[2] * out[2] >= 0 ? n : [-n[0], -n[1], -n[2]]
  })
  const [a, b, c, d] = points,
    u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
    v = [d[0] - b[0], d[1] - b[1], d[2] - b[2]],
    front = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
    before = m.vertices
  const flip = front[0] * out[0] + front[1] * out[1] + front[2] * out[2] < 0
  m.poly(flip ? [d, c, b, a] : points)
  if (m.vertices - before === 4) m.bend(flip ? normals.reverse() : normals)
}
/** A ring of lamps or a band of stone about an oval. */
function band(m: Mesher, pts: P[], y: number, h: number) {
  m.walls(pts, y, pts, y + h, true)
}

type Build = (m: Mesher, d: Mesher, rnd: () => number) => Volume[]

/* ------------------------------------------------------------------ Narrows: the signal exchange */

const beacon: Build = (m, d, rnd) => {
  const stone = tint('#b9bcb8'),
    dark = tint('#6f767a'),
    copper = tint('#4f9a86'),
    trim = tint('#cbc6b8'),
    iron = tint('#30363a'),
    gold = tint('#d8b24a'),
    glow = tint('#ffd98e', 0.55),
    bunting = ['#c33b2e', '#e8c13a', '#2c5f9e', '#ece9df']
  const out: Volume[] = []
  // the quay, kerbed and bollarded, with steps up from the square
  m.paint(dark).box(0, 0, 112, 70, -2, 3)
  out.push(box(0, 0, 112, 70, 3))
  m.paint(trim)
  for (const z of [-34.6, 34.6]) m.box(0, z, 112, 0.8, 3, 3.45)
  for (let x = -52; x <= 52; x += 8) m.paint(iron, Face.metal).cyl(x, 33.4, 0.55, 3, 4.2, 8, 0.4)
  for (const x of [-32, 32]) {
    stairs(m, x, -40, -35, 0, 3, 18, 6, trim, dark)
    out.push(box(x, -37.5, 20, 5, 2.5))
    m.paint(stone, Face.arched).box(x, 4, 38, 46, 3, 24)
    m.paint(trim).box(x, 4, 39, 47, 10.4, 11).box(x, 4, 39, 47, 17.2, 17.7).box(x, 4, 40, 48, 24, 25.2)
    out.push({ ...roof(m, 'gable', x, 4, 40, 48, 25.2, 13, copper, stone, trim), x, z: 4 })
    // dormers down both slopes
    for (const side of [-1, 1])
      for (const z of [-10, 4, 18]) {
        m.paint(stone).box(x + side * 12.4, z, 3.6, 3.2, 28, 32)
        roof(m, 'gable', x + side * 12.4, z, 3.8, 3.8, 32, 1.6, copper, stone, trim)
        const front = x + side * 14.23
        m.paint(glow, Face.lamp)
        face(
          m,
          [
            [front, 29.8, z - 0.8],
            [front, 29.8, z + 0.8],
            [front, 31.5, z + 0.8],
            [front, 31.5, z - 0.8],
          ],
          [side, 0, 0],
        )
      }
    // ridge finials, and a round window in each gable
    m.paint(gold, Face.metal)
    for (let z = -16; z <= 24; z += 8) m.beam([x, 38.2, z], [x, 40, z], 0.35, 0.06)
    for (const [z, way] of [
      [-20.06, -1],
      [28.06, 1],
    ]) {
      m.paint(glow, Face.lamp)
      face(
        m,
        Array.from({ length: 14 }, (_, i): V => [
          x + Math.cos((i / 14) * TAU) * 2.1,
          30.6 + Math.sin((i / 14) * TAU) * 2.1,
          z,
        ]),
        [0, 0, way],
      )
      m.paint(trim)
      hoop(m, [x, 30.6, z + way * 0.05], 2.35, [1, 0, 0], [0, 1, 0], 0.5, 14)
      m.beam([x - 2.2, 30.6, z + way * 0.08], [x + 2.2, 30.6, z + way * 0.08], 0.22)
      m.beam([x, 28.4, z + way * 0.08], [x, 32.8, z + way * 0.08], 0.22)
    }
    // a columned front under a pediment
    for (let i = -2; i <= 2; i++) {
      m.paint(trim).cyl(x + i * 7, -21.5, 1.1, 3, 22, 10)
      m.box(x + i * 7, -21.5, 2.8, 2.8, 3, 4).box(x + i * 7, -21.5, 2.8, 2.8, 21.2, 22)
    }
    slab(m.paint(trim), x, -21.5, 36, 3.4, 22, 24)
    out.push(box(x, -21.7, 36, 3.8, 24))
    m.paint(stone)
    face(
      m,
      [
        [x - 18, 24, -23.2],
        [x + 18, 24, -23.2],
        [x, 30.6, -23.2],
      ],
      [0, 0, -1],
    )
    m.paint(copper, Face.metal)
    for (const side of [-1, 1])
      face(
        m,
        [
          [x + side * 18, 24, -23.4],
          [x, 30.6, -23.4],
          [x, 30.6, -20],
          [x + side * 18, 24, -20],
        ],
        [side, 2, 0],
      )
    m.paint(glow, Face.lamp)
    face(
      m,
      Array.from({ length: 12 }, (_, i): V => [
        x + Math.cos((i / 12) * TAU) * 1.5,
        26.4 + Math.sin((i / 12) * TAU) * 1.5,
        -23.26,
      ]),
      [0, 0, -1],
    )
    for (const s of [-1, 1]) {
      const tx = x + s * 19
      m.paint(stone, Face.punched).cyl(tx, 27, 4.2, 3, 30, 10)
      m.paint(trim).cyl(tx, 27, 4.7, 29.4, 30.2, 10)
      m.paint(copper, Face.metal).cone(oval(tx, 27, 5, 5, 10), 30, [tx, 43, 27])
      m.paint(gold, Face.metal).beam([tx, 42.6, 27], [tx, 46, 27], 0.3, 0.05)
      out.push({ x: tx, z: 27, w: 10, d: 10, top: 30, kind: 'cone', rise: 13 })
    }
  }
  // the wings that tie the halls to the tower
  for (const x of [-12.5, 12.5]) {
    m.paint(stone, Face.arched).box(x, 4, 3, 30, 3, 18)
    m.paint(trim).box(x, 4, 3.2, 31, 18, 19)
    out.push(box(x, 4, 3, 30, 19))
  }
  m.paint(stone, Face.punched).box(0, 0, 24, 24, 3, 56)
  slab(m.paint(trim), 0, 0, 27, 27, 56, 58)
  m.paint(iron, Face.metal)
  rail(m, lift(rect(0, 0, 26.4, 26.4), 58), 1.2, 3.3, true, 0.18)
  m.paint(stone, Face.arched).prism(turned(rect(0, 0, 19, 19), 0), 58, 74)
  slab(m.paint(trim), 0, 0, 22, 22, 74, 75.5)
  m.paint(iron, Face.metal)
  rail(m, lift(rect(0, 0, 21.4, 21.4), 75.5), 1.2, 2.7, true, 0.18)
  // the lantern
  m.paint(tint('#8fd0de'), Face.glass).cyl(0, 0, 8, 75.5, 86, 16)
  m.paint(tint('#fff0b0'), Face.lamp).cyl(0, 0, 3.2, 76, 85, 10)
  m.paint(dark, Face.metal)
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU
    m.beam([Math.cos(a) * 8.2, 75.5, Math.sin(a) * 8.2], [Math.cos(a) * 8.2, 86, Math.sin(a) * 8.2], 0.4)
  }
  hoop(m, [0, 80.7, 0], 8.2, [1, 0, 0], [0, 0, 1], 0.35, 16)
  m.paint(copper, Face.metal).cyl(0, 0, 9.6, 86, 87.5, 16)
  annulus(m, oval(0, 0, 9.6, 9.6, 16), oval(0, 0, 8, 8, 16), 86, -1)
  m.paint(copper).dome(0, 0, 8.6, 8.6, 87.5, 8, 24, 6)
  m.paint(gold, Face.metal).beam([0, 95, 0], [0, 108, 0], 0.9, 0.1)
  // the time ball on the needle, dropped at noon for the ships
  m.paint(tint('#b8402f'), Face.metal).cyl(0, 0, 0.5, 99, 100, 10, 1.6).cyl(0, 0, 1.6, 100, 101, 10, 0.5)
  // a clock on every face of the tower
  for (const [x, z] of [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ]) {
    m.paint(trim).box(x * 12.1, z * 12.1, x ? 0.3 : 11.4, x ? 11.4 : 0.3, 41.3, 52.7)
    dial(m, [x * 12.25, 47, z * 12.25], [x, z], 4.3, 10, 10)
  }
  out.push(box(0, 0, 27, 27, 58), box(0, 0, 22, 22, 75.5), disc(0, 0, 9, 95), disc(0, 0, 1.6, 108))
  // two signal masts flying their hoists
  for (const x of [-52, 52]) {
    d.paint(iron, Face.metal).beam([x, 3, -30], [x, 45, -30], 0.8, 0.3)
    d.beam([x - 3.2, 37, -30], [x + 3.2, 37, -30], 0.35)
    d.paint(gold, Face.metal).beam([x, 45, -30], [x, 46.4, -30], 0.7, 0.2)
    for (const side of [-1, 1]) {
      const top: V = [x + side * 3.1, 37, -30],
        foot: V = [x + side * 3.1, 3, -30]
      d.paint(dark).beam(top, foot, 0.07)
      for (let i = 0; i < 4; i++) {
        const y = 33 - i * 3.4
        d.paint(tint(bunting[(i + (side > 0 ? 2 : 0) + (x > 0 ? 1 : 0)) % 4]), Face.cloth).poly([
          [top[0], y - 1.7, -30],
          [top[0] + side * 2.2, y - 1.4, -29.6],
          [top[0] + side * 2.2, y - 0.3, -29.6],
          [top[0], y, -30],
        ])
      }
    }
  }
  // cargo on the back quay, and a crane to swing it ashore
  for (let i = 0; i < 16; i++) {
    const x = -20 + (i % 8) * 4.6 + rnd() * 0.8,
      high = i < 8 ? 3 : 5.2
    d.paint(tint(['#8a6a45', '#35607a', '#a8572c', '#5e7a52'][Math.floor(rnd() * 4)]), Face.works)
    d.box(i < 8 ? x : -18 + (i - 8) * 4.6, 30.4, 3.6, 2.8, high, high + 2.2)
  }
  for (const x of [-44, 44]) {
    d.paint(tint('#d7a531'), Face.metal).box(x, 30.5, 5, 5, 3, 6).beam([x, 6, 30.5], [x, 22, 30.5], 1.8, 1.2)
    d.box(x, 29, 3, 3, 21, 24)
    d.beam([x, 22, 30.5], [x, 24.5, 45], 1, 0.6)
      .beam([x, 29, 29.5], [x, 24.5, 45], 0.2)
      .beam([x, 22, 30], [x, 29, 29.5], 0.5)
    d.paint(iron).beam([x, 24.5, 44.8], [x, 11, 44.8], 0.12)
    d.paint(tint('#8a6a45'), Face.works).box(x, 44.8, 3.4, 3.4, 8, 11)
    out.push(box(x, 30.5, 5, 5, 22))
  }
  for (let i = 0; i < 14; i++) {
    const x = -52 + i * 8
    if (Math.abs(x) < 46) tree(d, x, 3, -30, 4.4 + rnd() * 1.4, tint('#2f5a3f'))
  }
  return out
}

/* ------------------------------------------------------------------ Saffron: the observatory */

const observatory: Build = (m, d, rnd) => {
  const sand = tint('#d9a864'),
    pale = tint('#d0b98c'),
    teal = tint('#1f7a7c'),
    brass = tint('#c99a3c'),
    white = tint('#e4e0d4'),
    iron = tint('#3c4042')
  const out: Volume[] = []
  let y = -2
  for (const [r, top] of [
    [62, 7],
    [48, 15],
    [35, 23],
  ]) {
    const pts = oval(0, 0, r, r, 8, Math.PI / 8)
    m.paint(sand, Face.arched).walls(pts, y, scaled(pts, 0.96), top)
    m.paint(pale).deck(scaled(pts, 0.96), top)
    // a tiled string course and a parapet, both open where the great stair comes through
    const outer = scaled(pts, 0.977),
      inner = scaled(pts, 0.945)
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8
      const front = outer[i][1] < 0 && Math.abs(outer[i][1] - outer[j][1]) < 0.1
      const spans = front
        ? [
            [0, 0.5 - 7.6 / Math.abs(outer[i][0] - outer[j][0])],
            [0.5 + 7.6 / Math.abs(outer[i][0] - outer[j][0]), 1],
          ]
        : [[0, 1]]
      for (const [a, b] of spans) {
        const lerp = (p: P, q: P, k: number): P => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]
        const o0 = lerp(outer[i], outer[j], a),
          o1 = lerp(outer[i], outer[j], b),
          n0 = lerp(inner[i], inner[j], a),
          n1 = lerp(inner[i], inner[j], b),
          way: V = [o0[0] + o1[0], 0, o0[1] + o1[1]]
        const wall = (p: P, q: P, y0: number, y1: number, to: V) =>
          sheet(m, [p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], to)
        m.paint(teal, Face.metal)
        wall(o0, o1, top - 0.8, top + 0.35, way)
        m.paint(pale)
        wall(o0, o1, top + 0.35, top + 1.1, way)
        wall(n0, n1, top, top + 1.1, [-way[0], 0, -way[2]])
        flat(m, [o0, o1, n1, n0], top + 1.1)
      }
    }
    // a lamp pillar at every corner
    for (const p of scaled(pts, 0.962)) {
      m.paint(pale).cyl(p[0], p[1], 1.3, top - 0.5, top + 3.2, 8)
      m.paint(brass, Face.metal).dome(p[0], p[1], 1.6, 1.6, top + 3.2, 1.8, 10, 3)
      m.paint(tint('#ffd58a', 0.7), Face.lamp).cyl(p[0], p[1], 0.45, top + 4.9, top + 5.7, 6)
    }
    out.push(disc(0, 0, r * 0.93, top))
    y = top
  }
  // grand stair, thirty steps that land on each terrace in turn
  stairs(m, 0, -64.5, -31.5, 0, 23, 12, 30, pale, sand)
  out.push(box(0, -59, 14, 11, 7), box(0, -48, 14, 11, 15), box(0, -37, 14, 11, 23))
  for (const x of [-9, 9]) {
    m.paint(sand).box(x, -63.4, 2.6, 2.6, -2, 7)
    m.paint(brass, Face.metal).cone(oval(x, -63.4, 1.8, 1.8, 8), 7, [x, 10, -63.4])
    m.paint(tint('#ffd58a', 0.8), Face.lamp).box(x, -63.4, 2.7, 2.7, 5.2, 6.2)
  }
  m.paint(pale, Face.arched).cyl(0, 0, 23, 23, 39, 24)
  m.paint(pale)
  for (let i = 0; i < 16; i++) {
    const a = ((i + 0.5) / 16) * TAU
    m.cyl(Math.cos(a) * 23.2, Math.sin(a) * 23.2, 0.9, 23, 39, 8)
  }
  m.paint(sand).cyl(0, 0, 25, 39, 41, 32)
  annulus(m, oval(0, 0, 25, 25, 32), oval(0, 0, 23, 23, 32), 39, -1)
  m.paint(brass, Face.metal)
  band(m, oval(0, 0, 25.15, 25.15, 32), 39.7, 0.5)
  rail(m, lift(oval(0, 0, 24.6, 24.6, 32), 41), 1.1, 3.2, true, 0.14)
  // silver gores, seamed from the crown down
  m.paint(tint('#919aa0')).dome(0, 0, 22, 22, 41, 21, 32, 8)
  // the open slit, its shutters and the telescope
  const rib = (a: number, x = 0): V => {
    const k = Math.sqrt(1 - (x / 22.4) ** 2)
    return [x, 41 + Math.sin(a) * 21.4 * k, -Math.cos(a) * 22.4 * k]
  }
  for (let i = 1; i < 9; i++) {
    const a = (i / 16) * Math.PI,
      b = ((i + 1) / 16) * Math.PI
    m.paint(tint('#15181c')).beam(rib(a), rib(b), 3.4)
    for (const x of [-2.3, 2.3]) {
      const p = rib(a),
        q = rib(b)
      m.paint(brass, Face.metal).beam([x, p[1] + 0.2, p[2]], [x, q[1] + 0.2, q[2]], 0.7)
    }
    for (const x of [-4.4, 4.4]) m.paint(white, Face.metal).beam(rib(a, x), rib(b, x), 1.5)
  }
  m.paint(brass, Face.metal)
  tube(m, [0, 46, -4], [0, 60, -20.5], 2.9, 2.7)
  tube(m, [0, 60, -20.5], [0, 61, -21.7], 3.2, 3.2)
  tube(m, [0, 61, -21.7], [0, 68, -30], 2.3, 2.1)
  m.paint(tint('#9fd8ff'), Face.lamp)
  tube(m, [0, 68, -30], [0, 68.15, -30.2], 1.8, 1.8)
  out.push(disc(0, -25.5, 3.5, 66), disc(0, -29.5, 2.5, 70))
  out.push(disc(0, 0, 25, 41), { x: 0, z: 0, w: 44, d: 44, top: 41, kind: 'dome', rise: 21 })

  // the tracking dish on the north terrace, looking up
  {
    const R = 6.5,
      at = 37,
      axis: V = [0, 0.72, 0.694],
      up: V = [0, 0.694, -0.72],
      apex: V = [0, 23.8, at + 0.3]
    const point = (k: number, i: number, lift_ = 0): V => {
      const a = (i / 16) * TAU,
        r = (k / 3) * R,
        u = Math.cos(a) * r,
        v = Math.sin(a) * r,
        deep = (k / 3) ** 2 * 2.1 + lift_
      return [apex[0] + u, apex[1] + up[1] * v + axis[1] * deep, apex[2] + up[2] * v + axis[2] * deep]
    }
    m.paint(pale).cyl(0, at, 2.4, 15, 16.4, 12).cyl(0, at, 1.5, 16.4, 19.5, 12)
    m.paint(iron, Face.metal).box(0, at, 6.6, 2.2, 19.5, 20.6)
    for (const x of [-3, 3]) m.beam([x, 20.4, at], [x, 24.4, at], 0.8)
    m.beam([-3, 24.2, at], [3, 24.2, at], 0.6)
    for (const k of [1, 2, 3])
      for (let i = 0; i < 16; i++) {
        m.paint(white)
        face(m, [point(k - 1, i), point(k - 1, i + 1), point(k, i + 1), point(k, i)], axis)
        m.paint(tint('#8b8f90'), Face.metal)
        face(
          m,
          [point(k - 1, i, -0.2), point(k - 1, i + 1, -0.2), point(k, i + 1, -0.2), point(k, i, -0.2)],
          [-axis[0], -axis[1], -axis[2]],
        )
      }
    m.paint(iron, Face.metal)
    for (let i = 0; i < 16; i++) m.beam(point(3, i, -0.1), point(3, i + 1, -0.1), 0.34)
    const focus: V = [0, apex[1] + axis[1] * 5.4, apex[2] + axis[2] * 5.4]
    for (const i of [1, 5, 9, 13]) m.beam(point(3, i), focus, 0.16)
    m.paint(brass, Face.metal)
    tube(m, focus, [0, focus[1] + axis[1] * 0.9, focus[2] + axis[2] * 0.9], 0.7, 0.45, 8)
    out.push(disc(0, at, R, 29))
  }
  // an armillary sphere to the west and a great sundial to the east
  m.paint(pale).cyl(-49, 0, 2.4, 7, 8.2, 12).cyl(-49, 0, 0.9, 8.2, 10.6, 10)
  m.paint(brass, Face.metal)
  {
    const c: V = [-49, 14.6, 0]
    hoop(m, c, 4.2, [1, 0, 0], [0, 1, 0], 0.34, 24)
    hoop(m, c, 4.2, [0, 0, 1], [0, 1, 0], 0.34, 24)
    hoop(m, c, 4.2, [1, 0, 0], [0, 0, 1], 0.34, 24)
    hoop(m, c, 4.2, [0.92, 0.39, 0], [0, 0, 1], 0.5, 24)
    m.beam([-50.9, 10.6, 0], [-47.1, 18.6, 0], 0.3)
    m.dome(-49, 0, 1, 1, 14.6, 1, 10, 3)
  }
  out.push(disc(-49, 0, 4.2, 18.8))
  m.paint(white).cyl(49, 0, 4.8, 7, 7.7, 24)
  m.paint(iron)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU
    m.beam(
      [49 + Math.cos(a) * 3.3, 7.75, Math.sin(a) * 3.3],
      [49 + Math.cos(a) * 4.4, 7.75, Math.sin(a) * 4.4],
      0.28,
    )
  }
  m.paint(brass, Face.metal)
  face(
    m,
    [
      [49, 7.7, 3.6],
      [49, 7.7, -2.4],
      [49, 12.2, -2.4],
    ],
    [1, 0, 0],
  )
  m.beam([49, 7.7, 3.6], [49, 12.2, -2.4], 0.3).beam([49, 7.7, -2.4], [49, 12.2, -2.4], 0.3)
  out.push(box(49, 0, 6, 6, 8))

  for (const [x, z] of [
    [-48, -48],
    [48, -48],
    [-48, 48],
    [48, 48],
  ]) {
    m.paint(sand, Face.arched).cyl(x, z, 9, -2, 14, 14)
    m.paint(pale).cyl(x, z, 9.9, 13.2, 14, 14)
    m.paint(teal).dome(x, z, 9.6, 9.6, 14, 8, 16, 4)
    m.paint(brass, Face.metal).beam([x, 21.8, z], [x, 27, z], 0.5, 0.05)
    out.push({ x, z, w: 19, d: 19, top: 14, kind: 'dome', rise: 8 })
    d.paint(pale)
      .box(x * 1.33, z * 0.45, 3.4, 3.4, -2, 1.4)
      .beam([x * 1.33, 1.4, z * 0.45], [x * 1.33, 17, z * 0.45], 2.6, 0.9)
    d.paint(brass, Face.lamp).beam([x * 1.33, 17, z * 0.45], [x * 1.33, 19, z * 0.45], 0.9, 0.05)
  }
  for (let i = 0; i < 18; i++) {
    const a = rnd() * TAU
    // not where the dish stands, nor on the stair
    if (Math.abs(Math.sin(a)) > 0.88) continue
    tree(d, Math.cos(a) * 37, 15, Math.sin(a) * 37, 4, tint('#6d8a3a'))
  }
  return out
}

/* ------------------------------------------------------------------ Lumen: the twin towers */

const parallax: Build = (m, d, rnd) => {
  const out: Volume[] = [],
    led = tint('#37d9ff'),
    violet = tint('#b36bff'),
    pink = tint('#ff5fb4'),
    steel = tint('#cfdbe6'),
    slate = tint('#2a3446'),
    water = tint('#17475c')
  // a stepped plinth with a lit edge, and a stair up to the doors
  m.paint(slate).box(0, 0, 118, 76, -2, 1.4)
  m.paint(tint('#69758a')).box(0, 0, 112, 70, 1.4, 4)
  m.paint(led, Face.lamp)
  for (const z of [-35.05, 35.05]) m.box(0, z, 111.6, 0.2, 2.9, 3.4)
  stairs(m, 0, -45, -38, 0, 4, 22, 9, steel, slate)
  out.push(box(0, 0, 118, 76, 1.4), box(0, 0, 112, 70, 4), box(0, -41.5, 24, 7, 3))
  // reflecting pools either side of the stair
  for (const x of [-34, 34]) {
    m.paint(tint('#8d96a6')).box(x, -43.5, 38, 8, -2, 0.5)
    m.paint(water).deck(rect(x, -43.5, 36, 6), 0.56)
    m.paint(steel)
    for (let i = -2; i <= 2; i++) m.cone(oval(x + i * 7, -43.5, 0.45, 0.45, 5), 0.56, [x + i * 7, 3.2, -43.5])
    out.push(box(x, -43.5, 38, 8, 0.5))
  }
  m.paint(tint('#1d5a80'), Face.glass).box(0, 0, 96, 46, 4, 13)
  slab(m.paint(steel), 0, 0, 100, 50, 13, 14.5)
  out.push(box(0, 0, 100, 50, 14.5))
  // the colonnade under the oversailing roof, and the canopy over the doors
  m.paint(steel, Face.metal)
  for (let x = -48; x <= 48; x += 8) for (const z of [-24.4, 24.4]) m.cyl(x, z, 0.55, 4, 13, 8)
  slab(m, 0, -29, 20, 8, 9, 9.5)
  for (const x of [-9, 9]) m.cyl(x, -32.4, 0.35, 4, 9, 8)
  m.paint(led, Face.lamp).box(0, -33.1, 20, 0.2, 9.05, 9.45)
  out.push(box(0, -29, 20, 8, 9.5))
  // the city's own billboard along the south face
  m.paint(tint('#101623')).box(0, 25.6, 62, 0.6, 5, 12.4)
  for (let i = 0; i < 30; i++)
    for (let k = 0; k < 3; k++) {
      const hue = [led, violet, pink, steel][Math.floor(rnd() * 4)],
        x = -30 + i * 2,
        h = 5.5 + k * 2.3
      if (rnd() < 0.18) continue
      m.paint([hue[0] * 0.75, hue[1] * 0.75, hue[2] * 0.75], Face.lamp)
      face(
        m,
        [
          [x + 0.12, h, 25.95],
          [x + 1.88, h, 25.95],
          [x + 1.88, h + 1.9, 25.95],
          [x + 0.12, h + 1.9, 25.95],
        ],
        [0, 0, 1],
      )
    }
  // roof gardens and pools along both edges, a landing pad in the middle
  for (const z of [-20.8, 20.8])
    for (const x of [-36, -18, 18, 36]) {
      if (Math.abs(x) === 36) {
        m.paint(tint('#3f7a52'), Face.leaf).box(x, z, 15, 5.6, 14.5, 15.1)
        for (let i = -1; i <= 1; i++) tree(d, x + i * 4.6, 15, z, 3.4 + rnd(), tint('#2f6a5a'))
      } else {
        m.paint(steel).box(x, z, 15, 5.6, 14.5, 14.9)
        m.paint(water, Face.solar).deck(rect(x, z, 14, 4.6), 14.95)
      }
    }
  m.paint(tint('#394255')).cyl(0, 17, 7.4, 14.5, 15.2, 24)
  m.paint(tint('#f2f4f8'))
  for (const x of [-2.2, 2.2]) flat(m, rect(x, 17, 1, 6.4), 15.26)
  flat(m, rect(0, 17, 3.4, 1), 15.26)
  m.paint(led, Face.lamp)
  annulus(m, oval(0, 17, 6.8, 6.8, 24), oval(0, 17, 6.1, 6.1, 24), 15.27)
  for (const [cx, h, dir, glow, glass] of [
    [-26, 210, 1, led, '#14567e'],
    [26, 176, -1, violet, '#2b2f74'],
  ] as [number, number, number, V, string][]) {
    const n = 14
    let below = turned(rect(cx, 0, 32, 32), 0, cx)
    for (let i = 0; i < n; i++) {
      const k = 1 - ((i + 1) / n) * 0.4,
        y0 = 14 + (i * (h - 14)) / n,
        y1 = 14 + ((i + 1) * (h - 14)) / n,
        next = turned(rect(cx, 0, 32 * k, 32 * k), dir * ((i + 1) / n) * 1.45, cx)
      m.paint(tint(glass), Face.glass).walls(below, y0, next, y1)
      m.paint(glow, Face.lamp)
      for (const c of [0, 2]) m.beam([below[c][0], y0, below[c][1]], [next[c][0], y1, next[c][1]], 0.65)
      m.paint(steel)
      for (let e = 0; e < 4; e++)
        m.beam([next[e][0], y1, next[e][1]], [next[(e + 1) % 4][0], y1, next[(e + 1) % 4][1]], 0.45)
      below = next
    }
    m.paint(tint('#38465a')).deck(below, h)
    m.paint(steel, Face.metal)
    rail(m, lift(below, h), 1.3, 2.4, true, 0.2)
    m.box(cx, 0, 7, 7, h, h + 3.4)
    const heads = below.map(([x, z]): V => [cx + (x - cx) * 0.5, h + 16, z * 0.5])
    m.paint(steel, Face.metal)
    for (let c = 0; c < 4; c++) {
      m.beam([below[c][0], h, below[c][1]], heads[c], 0.9, 0.25)
      m.beam(heads[c], heads[(c + 1) % 4], 0.5)
    }
    m.paint(glow, Face.lamp).beam([cx, h + 3.4, 0], [cx, h + 30, 0], 1, 0.1)
    m.paint(tint('#ff3b30'), Face.lamp).box(cx, 0, 1.4, 1.4, h + 9, h + 10)
    for (const [k, top] of [
      [1, h * 0.33],
      [0.88, h * 0.66],
      [0.7, h],
    ])
      out.push(disc(cx, 0, 19.6 * k, top))
    out.push(disc(cx, 0, 1, h + 30))
  }
  for (const y of [78, 128]) {
    m.paint(tint('#2a86a8'), Face.glass).box(0, 0, 34, 7, y, y + 7)
    m.paint(steel)
    slab(m, 0, 0, 34, 8, y - 0.8, y)
    slab(m, 0, 0, 34, 8, y + 7, y + 7.8)
    m.paint(led, Face.lamp).box(0, 0, 34, 8.3, y - 0.5, y - 0.2)
    m.paint(steel, Face.metal)
    for (const z of [-3.8, 3.8])
      for (let x = -12; x < 12; x += 8)
        m.beam([x, y, z], [x + 4, y + 7, z], 0.35).beam([x + 4, y + 7, z], [x + 8, y, z], 0.35)
    out.push(box(0, 0, 28, 8, y + 7.8))
  }
  for (let i = 0; i < 12; i++) {
    const x = -53 + i * 9.6
    tree(d, x, 4, i % 2 ? 31 : -31, 4 + rnd() * 2, tint('#2f6a5a'))
  }
  for (const x of [-43, 43]) rooftop(d, 'lumen', rnd, x, 0, 11, 26, 14.5, steel, led)
  return out
}

/* ------------------------------------------------------------------ Delta: the sluice works */

const rivergate: Build = (m, d, rnd) => {
  const stone = tint('#d8d2bb'),
    cap = tint('#c9c3ae'),
    green = tint('#3f8a74'),
    rust = tint('#9a5434'),
    water = tint('#1d5f68'),
    foam = tint('#d5e6e2'),
    iron = tint('#2b3330'),
    yellow = tint('#d9a62e'),
    wood = tint('#6e4a30'),
    glow = tint('#8dffcf')
  const out: Volume[] = []
  // basins fed by the gates
  m.paint(tint('#8f9686')).box(0, 0, 124, 108, -2, 1.2)
  out.push(box(0, 0, 124, 108, 1.2))
  for (const z of [-33, 33]) {
    m.paint(water).deck(rect(0, z, 104, 34), 1.35)
    m.paint(stone)
    for (const k of [-17.6, 17.6]) m.box(0, z + k, 108, 1.4, 1.2, 3)
  }
  // the sluice: solid piers with cutwaters and gate slots, striped to read the flood
  for (let i = 0; i < 6; i++) {
    const x = -50 + i * 20
    m.paint(stone).box(x, 0, 6, 24, 1.2, 22)
    for (const end of [-1, 1]) {
      m.paint(stone).prism(
        [
          [x + 3 * end, 12 * end],
          [x, 18 * end],
          [x - 3 * end, 12 * end],
        ],
        1.2,
        end < 0 ? 14 : 9,
      )
    }
    m.paint(iron, Face.metal)
    for (const s of [-3.05, 3.05]) m.box(x + s, -3, 0.2, 2.6, 1.2, 21)
    m.paint(cap)
    for (const y of [8, 15]) m.box(x, 0, 6.5, 24.5, y, y + 0.5)
    for (let k = 0; k < 8; k++) {
      m.paint(k % 2 ? tint('#e8e4da') : tint('#b9372b')).box(x, -18.1, 0.9, 0.5, 2 + k * 1.4, 3.4 + k * 1.4)
    }
  }
  for (let i = 0; i < 5; i++) {
    const x = -40 + i * 20,
      raise = 4 + rnd() * 5
    m.paint(water).deck(rect(x, 0, 14, 32), 1.36)
    m.paint(rust, Face.works).box(x, -3, 14, 1.6, raise, raise + 9)
    m.paint(iron, Face.metal)
    for (const h of [1, 4.2, 7.4]) m.box(x, -3, 14.1, 2.2, raise + h, raise + h + 0.5)
    for (const s of [-5, 5]) m.beam([x + s, raise + 9, -3], [x + s, 26.8, -3], 0.5)
    // the hoist that lifts it
    m.paint(green, Face.metal)
      .box(x - 5, -3, 2.6, 3, 24, 27.4)
      .box(x + 5, -3, 2.6, 3, 24, 27.4)
    m.paint(iron, Face.metal)
    tube(m, [x - 3.8, 26.6, -3], [x + 3.8, 26.6, -3], 0.8, 0.8, 8)
    m.paint(glow, Face.lamp).box(x, -12.4, 9, 0.5, 20.4, 21)
    // broken water below the gate: thin streaks drawn out by the flow, paling to the water's own colour
    const froth = [tint('#b7d3d1'), tint('#6fa3a0'), tint('#3f7f85')]
    for (let k = 0; k < 90; k++) {
      const carried = (k / 90) ** 1.4,
        fx = x + (rnd() - 0.5) * (12.8 - carried * 2),
        fz = -1.7 + carried * raise * 1.6 + rnd() * 1.1,
        long = 0.5 + rnd() * 1.1 + carried,
        wide = 0.32 - carried * 0.18
      m.paint(froth[Math.min(2, Math.floor(carried * 3 + rnd() * 0.8))])
      flat(
        m,
        [
          [fx, fz - long * 0.5],
          [fx + wide, fz],
          [fx + (rnd() - 0.5) * 0.3, fz + long],
          [fx - wide, fz],
        ],
        1.4 + (k % 17) * 0.005,
      )
    }
  }
  slab(m.paint(stone), 0, 0, 108, 25, 21, 24)
  out.push(box(0, 0, 108, 25, 24))
  // the road over the top, railed and lamped
  for (const x of [-25, 25]) {
    m.paint(tint('#4a4e50')).deck(rect(x, 3, 33, 9), 24.06)
    m.paint(tint('#e5e0ce'))
    for (let k = -13; k <= 13; k += 6.5) flat(m, rect(x + k, 3, 3, 0.4), 24.1)
  }
  m.paint(iron, Face.metal)
  for (const z of [-12.2, 12.2])
    rail(
      m,
      [
        [-54, 24, z],
        [54, 24, z],
      ],
      1.2,
      3.6,
      false,
      0.2,
    )
  for (let x = -40; x <= 40; x += 16) {
    if (Math.abs(x) < 10) continue
    m.paint(iron, Face.metal).beam([x, 24, 11], [x, 29, 11], 0.3)
    m.paint(tint('#ffe2a0'), Face.lamp).box(x, 11, 1, 1, 29, 29.6)
  }
  // the travelling crane that changes a gate
  m.paint(iron, Face.metal)
  for (const z of [-9.8, 9.8]) m.box(25, z, 33, 0.4, 24, 24.3)
  m.paint(yellow, Face.metal)
  for (const x of [20, 30]) for (const z of [-9.8, 9.8]) m.beam([x, 24.3, z], [x, 34, z], 1)
  for (const x of [20, 30]) m.box(x, 0, 1.2, 21, 33.4, 34.8)
  for (const z of [-9.8, 9.8]) m.box(25, z, 11, 1.2, 33.4, 34.8)
  slab(m, 25, 2, 9, 3, 34.8, 36.4)
  m.paint(iron, Face.metal).beam([25, 34.8, 2], [25, 27.4, 2], 0.18).box(25, 2, 1.6, 1.6, 26.4, 27.4)
  out.push(box(25, 0, 11, 21, 36.4))
  for (const x of [-50, -10, 30]) {
    const cx = x + (x === -10 ? 10 : x === 30 ? 20 : 0)
    const h = cx === 0 ? 46 : 38
    m.paint(stone, Face.arched).box(cx, 0, 17, 19, 24, h)
    slab(m.paint(cap), cx, 0, 18, 20, 30, 30.6)
    slab(m, cx, 0, 19, 21, h, h + 1.4)
    out.push(roof(m, 'hip', cx, 0, 19, 21, h + 1.4, cx === 0 ? 17 : 11, green, stone, cap))
    m.paint(tint('#d9b44a'), Face.metal).beam([cx, h + 12, 0], [cx, h + (cx ? 20 : 30), 0], 0.8, 0.1)
    out.push(disc(cx, 0, 1.2, h + (cx ? 20 : 30)))
  }
  // the flood sirens on the middle tower
  m.paint(tint('#b9372b'), Face.metal)
  for (const s of [-1, 1]) {
    m.beam([s * 8.5, 44, 0], [s * 11, 44, 0], 0.6)
    tube(m, [s * 10.6, 44, 0], [s * 13, 44, 0], 0.6, 1.8, 10)
  }
  // water wheels, each fed by a flume from the deck
  for (const x of [-60, 60]) {
    const n = 16,
      s = Math.sign(x),
      at = (i: number, r: number, k: number): V => [
        x + k,
        11 + Math.sin((i / n) * TAU) * r,
        Math.cos((i / n) * TAU) * r,
      ]
    for (let i = 0; i < n; i++) {
      for (const k of [-2, 2]) {
        m.paint(rust, Face.metal).beam(at(i, 11, k), at(i + 1, 11, k), 0.9)
        m.beam([x + k, 11, 0], at(i, 11, k), 0.45)
      }
      m.paint(wood).beam(at(i, 11.6, -2.6), at(i, 11.6, 2.6), 1.4, 1.4)
    }
    m.paint(iron, Face.metal).beam([x - s * 7, 11, 0], [x + s * 2.6, 11, 0], 1.2)
    m.paint(stone).box(x, 0, 2, 6, 1.2, 12)
    m.paint(wood).box(s * 57.4, 0, 7, 3.4, 22.9, 23.3)
    for (const z of [-1.7, 1.7]) m.box(s * 57.4, z, 7, 0.35, 23.3, 24.2)
    m.paint(water).deck(rect(s * 57.4, 0, 6.8, 3), 23.72)
    m.paint(foam).box(s * 60.9, 0, 0.3, 2.6, 21.4, 23.6)
    out.push(box(x, 0, 6, 24, 24))
  }
  for (const x of [-34, 34]) {
    m.paint(stone, Face.arched).box(x, 46, 34, 13, 1.2, 10)
    out.push(roof(m, 'barrel', x, 46, 35, 14, 10, 6, tint('#8fa89a'), stone, stone))
    // the pumps' mains, from the house down into the basin
    m.paint(tint('#2f6f9e'), Face.metal)
    for (const k of [-9, 9]) {
      tube(m, [x + k, 5.4, 39.8], [x + k, 5.4, 35.5], 1.2, 1.2, 10)
      tube(m, [x + k, 5.9, 36], [x + k, 1, 33], 1.2, 1.2, 10)
      m.cyl(x + k, 39.4, 1.7, 3.8, 7, 10)
    }
  }
  // sandbags laid along the banks
  d.paint(tint('#a8956b'))
  for (const x of [-60.6, 60.6])
    for (const from of [-48, 21])
      for (let i = 0; i < 13; i++) {
        d.box(x, from + i * 2.1, 1.2, 1.95, 1.2, 1.75)
        if (i < 12) d.box(x, from + i * 2.1 + 1.05, 1, 1.8, 1.75, 2.25)
      }
  for (let i = 0; i < 26; i++) tree(d, -58 + i * 4.6, 1.2, i % 2 ? -53 : 54, 4 + rnd() * 3, tint('#3f7f46'))
  return out
}

/* ------------------------------------------------------------------ Vesta: the central station */

/** One carriage (or, with `nose`, the engine) on the rails at x from z0 to z1. */
function car(m: Mesher, x: number, z0: number, z1: number, body: V, nose: boolean) {
  const iron = tint('#24272a'),
    profile: [number, number][] = [
      [-1.8, 3.2],
      [-1.8, 5.4],
      [-1.25, 6.05],
      [1.25, 6.05],
      [1.8, 5.4],
      [1.8, 3.2],
    ]
  for (const z of [z0 + 1.9, z1 - 1.9]) {
    m.paint(iron, Face.metal).box(x, z, 2.2, 3, 2.3, 3)
    for (const s of [-1, 1])
      for (const k of [-0.85, 0.85])
        tube(m, [x + s * 0.62, 2.45, z + k], [x + s * 0.95, 2.45, z + k], 0.52, 0.52, 8)
  }
  m.paint(iron, Face.metal).box(x, (z0 + z1) / 2, 3.2, z1 - z0 - 0.2, 2.9, 3.2)
  for (let i = 0; i < profile.length - 1; i++) {
    const [a, b] = [profile[i], profile[i + 1]]
    m.paint(i === 2 ? tint('#cfd3d4') : body, Face.metal)
    face(
      m,
      [
        [x + a[0], a[1], z0],
        [x + b[0], b[1], z0],
        [x + b[0], b[1], z1],
        [x + a[0], a[1], z1],
      ],
      [a[0] + b[0], Math.abs(a[0] - b[0]) * 2, 0],
    )
  }
  m.paint(body, Face.metal)
  for (const [z, way] of [
    [z0, -1],
    [z1, 1],
  ])
    face(
      m,
      profile.map(([u, y]): V => [x + u, y, z]),
      [0, 0, way],
    )
  for (const s of [-1, 1]) {
    const side = x + s * 1.83
    const pane = (a: number, b: number, y0: number, y1: number) =>
      face(
        m,
        [
          [side, y0, a],
          [side, y0, b],
          [side, y1, b],
          [side, y1, a],
        ],
        [s, 0, 0],
      )
    m.paint(tint('#e2b340'))
    pane(z0 + 0.1, z1 - 0.1, 3.55, 3.8)
    m.paint(tint('#f3d9a0', 0.32), Face.lamp)
    for (let z = z0 + 0.8; z < z1 - 1.4; z += 1.55) pane(z, z + 1.05, 4.25, 5.15)
  }
  if (!nose) return
  m.paint(tint('#1c3a48'), Face.glass)
  face(
    m,
    [
      [x - 1.4, 4.25, z1 + 0.03],
      [x + 1.4, 4.25, z1 + 0.03],
      [x + 1.1, 5.55, z1 + 0.03],
      [x - 1.1, 5.55, z1 + 0.03],
    ],
    [0, 0, 1],
  )
  m.paint(tint('#fff2c4'), Face.lamp)
  for (const s of [-1.1, 1.1]) m.box(x + s, z1 + 0.05, 0.55, 0.14, 3.5, 4)
}

const crown: Build = (m, d, rnd) => {
  const stone = tint('#c5bdab'),
    slate = tint('#3d5660'),
    gold = tint('#d9ab45'),
    glass = tint('#5f8ea6'),
    iron = tint('#2f383c'),
    paving = tint('#a9a69d')
  const out: Volume[] = []
  // the station's deck, carried out under the platforms
  m.paint(tint('#8d8a84')).box(0, 18, 126, 94, -2, 1.5)
  out.push(box(0, 18, 126, 94, 1.5))
  m.paint(stone, Face.arched).box(0, 16, 112, 48, 1.5, 12)
  out.push(roof(m, 'barrel', 0, 16, 112, 48, 12, 22, glass, glass, stone))
  m.paint(iron, Face.metal)
  for (let i = 0; i <= 8; i++) {
    const x = -56 + i * 14,
      at = (k: number): V => [
        x,
        12 + Math.sin((k / 10) * Math.PI) * 22.5,
        16 - Math.cos((k / 10) * Math.PI) * 24.4,
      ]
    for (let k = 0; k < 10; k++) m.beam(at(k), at(k + 1), 0.8)
  }
  // fan glazing bars closing each end of the shed
  for (const x of [-56.2, 56.2]) {
    const at = (k: number, r: number): V => [
      x,
      12 + Math.sin((k / 12) * Math.PI) * 21.8 * r,
      16 - Math.cos((k / 12) * Math.PI) * 23.8 * r,
    ]
    m.paint(iron, Face.metal)
    for (let k = 1; k < 12; k++) m.beam([x, 12, 16], at(k, 1), 0.45)
    for (const r of [0.36, 0.68, 1])
      for (let k = 0; k < 12; k++) m.beam(at(k, r), at(k + 1, r), r === 1 ? 0.9 : 0.4)
    m.beam([x, 12, -8], [x, 12, 40], 0.9)
  }
  m.paint(slate, Face.metal).box(0, 16, 114, 4, 33.6, 35)
  // head house
  m.paint(stone, Face.arched).box(0, -18, 72, 20, 1.5, 24)
  slab(m.paint(gold), 0, -18, 75, 23, 24, 25.4)
  out.push(roof(m, 'mansard', 0, -18, 74, 22, 25.4, 9, slate, stone, gold))
  for (const x of [-42, 42]) {
    m.paint(stone, Face.punched).box(x, -18, 14, 22, 1.5, 34)
    out.push(roof(m, 'hip', x, -18, 15, 23, 34, 14, slate, stone, gold))
    m.paint(gold, Face.metal).beam([x, 47, -18], [x, 52, -18], 0.6, 0.08)
  }
  // clock tower and its crown
  m.paint(stone, Face.punched).box(0, -28, 20, 20, -2, 58)
  slab(m.paint(gold), 0, -28, 23, 23, 58, 60)
  m.paint(stone, Face.arched).cyl(0, -28, 10.5, 60, 70, 8)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU,
      x = Math.cos(a) * 10.8,
      z = -28 + Math.sin(a) * 10.8
    m.paint(gold, Face.metal).beam([x, 68, z], [x * 1.25, 82, -28 + (z + 28) * 1.25], 1.8, 0.2)
    m.paint(tint('#ffe7a8'), Face.lamp).box(x * 1.25, -28 + (z + 28) * 1.25, 0.8, 0.8, 82, 83)
    m.paint(gold, Face.metal).beam([x, 70, z], [0, 86, -28], 0.8, 0.5)
  }
  m.paint(slate).dome(0, -28, 9, 9, 70, 11, 24, 6)
  m.paint(gold, Face.metal).beam([0, 81, -28], [0, 96, -28], 1.2, 0.08)
  for (const [x, z] of [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ]) {
    m.paint(stone).box(x * 10.1, -28 + z * 10.1, x ? 0.3 : 11, x ? 11 : 0.3, 43, 54)
    dial(m, [x * 10.25, 48.5, -28 + z * 10.25], [x, z], 4.3, 8, 22)
  }
  out.push(box(0, -28, 20, 20, 62), disc(0, -28, 10, 81), disc(0, -28, 1, 96))
  // the way in: doors under a canopy, and the name above them
  m.paint(tint('#ffd48a', 0.4), Face.lamp)
  for (const x of [-5.6, 0, 5.6])
    face(
      m,
      [
        [x - 1.9, 0, -38.08],
        [x + 1.9, 0, -38.08],
        [x + 1.9, 5.6, -38.08],
        [x, 7.6, -38.08],
        [x - 1.9, 5.6, -38.08],
      ],
      [0, 0, -1],
    )
  slab(m.paint(iron, Face.metal), 0, -41, 19, 6.4, 8.6, 9.2)
  for (const x of [-9, -2.8, 2.8, 9]) m.cyl(x, -43.6, 0.3, 0, 8.6, 8)
  m.paint(slate).box(0, -38.2, 17, 0.4, 28.6, 33.6)
  m.paint(tint('#ffe7b0'), Face.lamp)
  lettering(m, 'CROWN', [0, 31.1, -38.46], [0, -1], 0.68)
  out.push(box(0, -41, 19, 6.4, 9.2))
  // four roads under the shed's south side, each with its train and covered platform
  const liveries = ['#8f2f2a', '#1f5a4a', '#284a73', '#8f2f2a']
  for (const [n, x] of [-30, -10, 10, 30].entries()) {
    d.paint(tint('#55504a')).box(x, 52.6, 5, 24.6, 1.5, 1.68)
    d.paint(tint('#4a382a'))
    for (let z = 41; z < 64.6; z += 1.25) d.box(x, z, 3.2, 0.5, 1.68, 1.8)
    d.paint(tint('#b9bcbe'), Face.metal)
    for (const s of [-0.78, 0.78]) d.beam([x + s, 1.86, 40], [x + s, 1.86, 64.6], 0.2)
    const body = tint(liveries[n])
    car(d, x, 41, 51.4, body, false)
    car(d, x, 52.2, 62.4, body, true)
    d.paint(tint('#b9372b'), Face.metal).box(x, 64.6, 3.2, 0.5, 2.6, 3.2)
    for (const s of [-1.1, 1.1]) d.box(x + s, 64.6, 0.3, 0.4, 1.5, 2.6)
    out.push(box(x, 52.6, 3.8, 24.6, 6.05))
    const p = x + 6.4
    d.paint(paving).box(p, 52.5, 4.4, 25, 1.5, 2.5)
    d.paint(gold).box(p - 2.05, 52.5, 0.3, 25, 2.5, 2.54)
    d.paint(iron, Face.metal)
    for (const z of [43, 50, 57, 63]) d.beam([p, 2.5, z], [p, 6.6, z], 0.34)
    d.paint(slate, Face.metal)
    for (const s of [-1, 1])
      face(
        d,
        [
          [p, 7.3, 40],
          [p + s * 1.8, 6.6, 40],
          [p + s * 1.8, 6.6, 65],
          [p, 7.3, 65],
        ],
        [s * 0.3, 1, 0],
      )
    d.paint(tint('#fff0c0'), Face.lamp).box(p, 52.5, 0.3, 23, 6.4, 6.6)
    // people waiting for it
    for (let i = 0; i < 12; i++) {
      const px = p - 1.5 + rnd() * 1.2,
        pz = 42 + rnd() * 21
      d.paint(tint(['#2d3138', '#7c4a36', '#c9c2b2', '#35607a'][Math.floor(rnd() * 4)])).box(
        px,
        pz,
        0.55,
        0.4,
        2.5,
        3.9,
      )
      d.paint(tint('#c99a77')).box(px, pz, 0.34, 0.34, 3.9, 4.3)
    }
    out.push(box(p, 52.5, 4.4, 25, 7.3))
  }
  return out
}

/* ------------------------------------------------------------------ Ferrum: the foundry */

const foundry: Build = (m, d, rnd) => {
  const brick = tint('#8f4a34'),
    iron = tint('#5a5d60'),
    rust = tint('#7a4228'),
    fire = tint('#ff6a1f'),
    molten = tint('#ffa031'),
    pale = tint('#d8d2c4'),
    soot = tint('#2e3032'),
    yellow = tint('#c99428'),
    plate = tint('#7f8481')
  const out: Volume[] = []
  m.paint(tint('#77736a')).box(0, 0, 128, 112, -2, 1)
  out.push(box(0, 0, 128, 112, 1))
  m.paint(tint('#57534c'))
  for (let x = -48; x <= 48; x += 16) flat(m, rect(x, 0, 0.3, 112), 1.03)
  for (let z = -40; z <= 40; z += 16) flat(m, rect(0, z, 128, 0.3), 1.04)
  // where slag and ore dust have stained it
  for (const [x, z, rx, rz] of [
    [24, -20, 21, 17],
    [4, -1, 14, 8],
    [21, -47, 25, 8],
    [-31, -3, 12, 7],
  ]) {
    m.paint(tint('#4a443d'))
    m.deck(oval(x, z, rx, rz, 18), 1.06 + x * 0.0002)
  }
  // a siding behind the hall with its torpedo ladles
  m.paint(tint('#3a3631'))
  flat(m, rect(0, 47.2, 124, 3), 1.08)
  m.paint(tint('#8d9092'), Face.metal)
  for (const z of [46.5, 47.9]) m.beam([-62, 1.2, z], [62, 1.2, z], 0.24)
  for (const x of [-36, -18, 0]) {
    m.paint(soot, Face.metal).box(x, 47.2, 13, 1.8, 1.6, 2.2)
    for (const k of [-4.6, 4.6]) tube(m, [x + k, 1.75, 46.2], [x + k, 1.75, 48.2], 0.6, 0.6, 8)
    m.paint(rust, Face.metal)
    tube(m, [x - 6, 3.3, 47.2], [x - 3.4, 3.3, 47.2], 0.6, 1.3, 12)
    tube(m, [x - 3.4, 3.3, 47.2], [x + 3.4, 3.3, 47.2], 1.3, 1.3, 12)
    tube(m, [x + 3.4, 3.3, 47.2], [x + 6, 3.3, 47.2], 1.3, 0.6, 12)
    out.push(box(x, 47.2, 13, 2.8, 4.6))
  }
  // casting hall under a double roof
  m.paint(brick, Face.arched).box(-18, 28, 82, 34, 1, 20)
  out.push(roof(m, 'gable', -18, 28, 83, 35, 20, 11, tint('#4b4e52'), brick, iron))
  m.paint(iron, Face.works).box(-18, 28, 56, 9, 27, 34)
  out.push(roof(m, 'gable', -18, 28, 57, 10, 34, 4, tint('#3f4246'), iron, iron))
  for (let x = -40; x <= 4; x += 11) {
    m.paint(iron, Face.metal).cyl(x, 28, 1.4, 37, 40, 10).cyl(x, 28, 2.2, 40, 40.5, 10)
  }
  m.paint(fire, Face.lamp).box(-18, 10.8, 14, 0.5, 1, 10)
  for (const x of [-48, -34, -2, 12]) m.box(x, 10.8, 5, 0.4, 5, 9)
  m.paint(iron, Face.metal).box(-18, 10.4, 16, 0.8, 10, 11.4)
  for (const x of [-25.6, -10.4]) m.box(x, 10.4, 1, 0.8, 1, 10)
  // the runner: iron flowing from the furnace to the hall door, and a ladle waiting for it
  const run: [number, number][] = [
    [22, -8],
    [6, -2],
    [-14, 6],
    [-18, 10.6],
  ]
  for (let i = 1; i < run.length; i++) {
    const [ax, az] = run[i - 1],
      [bx, bz] = run[i],
      l = Math.hypot(bx - ax, bz - az),
      sx = -(bz - az) / l,
      sz = (bx - ax) / l
    m.paint(molten, Face.lamp)
    flat(
      m,
      [
        [ax + sx * 0.7, az + sz * 0.7],
        [bx + sx * 0.7, bz + sz * 0.7],
        [bx - sx * 0.7, bz - sz * 0.7],
        [ax - sx * 0.7, az - sz * 0.7],
      ],
      1.3,
    )
    m.paint(soot)
    for (const s of [-1.1, 1.1]) m.beam([ax + sx * s, 1.3, az + sz * s], [bx + sx * s, 1.3, bz + sz * s], 0.8)
  }
  m.paint(iron, Face.metal)
  for (const z of [-3.6, -0.4]) m.beam([-46, 1.15, z], [-20, 1.15, z], 0.3)
  m.box(-33, -2, 8, 5, 1.8, 2.6)
  for (const x of [-36, -30])
    for (const z of [-4, 0]) tube(m, [x, 1.9, z - 0.3], [x, 1.9, z + 0.3], 0.8, 0.8, 10)
  m.paint(soot, Face.metal).cyl(-33, -2, 2.2, 2.6, 6.8, 14, 2.9)
  m.paint(molten, Face.lamp).deck(oval(-33, -2, 2.5, 2.5, 14), 6.85)
  out.push(box(-33, -2, 8, 6, 7))
  // the blast furnace
  const profile = [
    [12, 1],
    [15.5, 16],
    [14, 30],
    [8, 48],
    [8, 56],
  ]
  for (let i = 1; i < profile.length; i++) {
    const [r0, y0] = profile[i - 1],
      [r1, y1] = profile[i]
    m.paint(i % 2 ? rust : iron, Face.metal).walls(
      oval(24, -22, r0, r0, 20),
      y0,
      oval(24, -22, r1, r1, 20),
      y1,
      true,
    )
    m.paint(soot, Face.metal).cyl(24, -22, r1 + 1.9, y1 - 0.6, y1 + 0.6, 20)
    m.paint(yellow, Face.metal)
    rail(m, lift(oval(24, -22, r1 + 1.7, r1 + 1.7, 20), y1 + 0.6), 1.2, 2.8, true, 0.16)
  }
  m.paint(fire, Face.lamp).cyl(24, -22, 15.9, 12, 13.6, 20).cyl(24, -22, 5.6, 56.6, 57.2, 12)
  m.paint(soot, Face.metal).cyl(24, -22, 6.3, 57.2, 58, 14).cyl(24, -22, 3.6, 58, 61, 12, 1.8)
  m.paint(iron, Face.metal)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.4,
      x = 24 + Math.cos(a) * 4.8,
      z = -22 + Math.sin(a) * 4.8
    m.beam([x, 58, z], [x, 63.5, z], 0.9).cyl(x, z, 0.8, 63.5, 64.2, 8)
  }
  // the bustle main round its waist and the tuyeres down into the hearth
  m.paint(tint('#8a5a40'), Face.metal)
  hoop(m, [24, 21, -22], 19, [1, 0, 0], [0, 0, 1], 2, 20)
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU,
      c = Math.cos(a),
      s = Math.sin(a)
    m.paint(tint('#8a5a40'), Face.metal).beam(
      [24 + c * 19, 21, -22 + s * 19],
      [24 + c * 14.6, 10.5, -22 + s * 14.6],
      1,
    )
    m.paint(soot, Face.metal).beam([24 + c * 19, 21, -22 + s * 19], [24 + c * 16.4, 16.6, -22 + s * 16.4], 0.4)
  }
  out.push(disc(24, -22, 15.5, 30), disc(24, -22, 9.9, 58))
  // uptake pipes, stoves, hot blast main
  m.paint(iron, Face.metal)
  for (const [x, z] of [
    [16, -30],
    [32, -30],
  ])
    m.beam([x, 30, z], [x, 68, z], 2.6)
      .beam([x, 68, z], [48, 40, -22], 2.6)
      .beam([x, 55.8, z], [24, 56, -22], 2)
  m.beam([16, 68, -30], [32, 68, -30], 2.6)
  m.paint(fire, Face.lamp).cyl(16, -30, 1, 69, 72, 8, 0.2)
  out.push(box(24, -30, 19, 3, 69.3))
  for (const z of [-42, -24, -6]) {
    m.paint(plate, Face.metal).cyl(50, z, 6.5, 1, 34, 16)
    m.paint(rust, Face.metal)
    for (const y of [7, 17, 27]) m.cyl(50, z, 6.75, y, y + 0.7, 16)
    m.paint(soot, Face.metal).cyl(50, z, 7.6, 33.4, 34, 16)
    m.paint(yellow, Face.metal)
    rail(m, lift(oval(50, z, 7.4, 7.4, 16), 34), 1.2, 2.9, true, 0.16)
    m.paint(plate).dome(50, z, 6.5, 6.5, 34, 6, 20, 5)
    m.paint(rust, Face.metal).beam([50, 36, z], [24, 44, -22], 1.6)
    m.paint(tint('#8a5a40'), Face.metal).beam([44, 21, z], [42.4, 21, z], 1.8)
    out.push({ x: 50, z, w: 13, d: 13, top: 34, kind: 'dome', rise: 6 })
  }
  m.paint(tint('#8a5a40'), Face.metal).beam([42.6, 21, -42], [42.6, 21, -6], 2)
  // the skip bridge up to the furnace top, on its trestles
  m.paint(tint('#5e4a3c'), Face.works).beam([-55, 3, -44], [18, 50, -26], 3)
  m.paint(tint('#8d7a58'), Face.metal)
  for (const s of [-2.4, 2.4]) {
    m.beam([-55, 6, -44 + s], [18, 53, -26 + s], 0.4)
    for (let i = 0; i < 24; i++) {
      const a = i / 24,
        b = (i + 1) / 24,
        lift_ = (k: number) => (i % 2 ? k : 1 - k)
      m.beam(
        [-55 + 73 * a, 3 + 47 * a + 3 * lift_(0), -44 + 18 * a + s],
        [-55 + 73 * b, 3 + 47 * b + 3 * lift_(1), -44 + 18 * b + s],
        0.18,
      )
    }
  }
  m.paint(iron, Face.metal)
  for (let i = 0; i <= 12; i++) {
    const k = i / 12,
      x = -55 + 73 * k,
      z = -44 + 18 * k
    for (const s of [-2.4, 2.4]) m.beam([x, 3 + 47 * k, z + s], [x, 6 + 47 * k, z + s], 0.22)
    if (i % 2 || !i) continue
    if (i === 12) continue
    m.beam([x, 1, z - 2], [x, 3 + 47 * k, z], 0.8).beam([x, 1, z + 2], [x, 3 + 47 * k, z], 0.8)
  }
  m.beam([-55, 1, -44], [-55, 3, -44], 1.6)
  m.paint(soot, Face.metal).box(-19, -35, 4, 3, 26, 29.4)
  // the great chimneys, with their ladders and lamps
  for (const [x, z, h] of [
    [-56, -12, 96],
    [-42, -12, 84],
    [56, 34, 104],
    [38, 40, 72],
  ]) {
    m.paint(brick, Face.plain).cyl(x, z, 4.4, 1, h, 16, 2.9)
    m.paint(pale)
      .cyl(x, z, 3.55, h * 0.8, h * 0.84, 16)
      .cyl(x, z, 3.3, h * 0.9, h * 0.94, 16)
    m.paint(soot).cyl(x, z, 3.5, h, h + 2, 16)
    m.paint(tint('#ff3b30'), Face.lamp).cyl(x, z, 3.7, h - 1, h - 0.4, 16)
    m.paint(soot, Face.metal).beam([x, 1, z - 4.55], [x, h, z - 3.05], 0.5)
    const r = 4.4 - 1.5 * 0.62
    m.cyl(x, z, r + 1.2, h * 0.62, h * 0.62 + 0.4, 16)
    rail(m, lift(oval(x, z, r + 1.1, r + 1.1, 12), h * 0.62 + 0.4), 1.2, 2.6, true, 0.16)
    out.push(disc(x, z, 4.4, h + 2))
  }
  // ore and coke in heaps, under a travelling grab
  for (const [x, colour] of [
    [10, '#6b3527'],
    [21, '#222325'],
    [32, '#7a4a2a'],
  ] as [number, string][]) {
    m.paint(tint(colour)).cone(oval(x, -48, 5.4, 5.4, 14), 1, [x, 6.4, -48])
    out.push({ x, z: -48, w: 10.8, d: 10.8, top: 1, kind: 'cone', rise: 5.4 })
  }
  m.paint(yellow, Face.metal)
  for (const x of [3, 39]) for (const z of [-54, -41]) m.beam([x, 1, z], [x, 14, z], 1)
  for (const x of [3, 39]) m.box(x, -47.5, 1.2, 14, 13.4, 14.8)
  for (const z of [-48.8, -46.2]) m.box(21, z, 37, 0.8, 14.8, 15.8)
  m.box(24, -47.5, 4, 4, 15.8, 17.4)
  m.paint(soot, Face.metal)
    .beam([24, 15.8, -47.5], [24, 9, -47.5], 0.18)
    .cone(oval(24, -47.5, 1.7, 1.7, 8), 7.4, [24, 9.2, -47.5])
  out.push(box(21, -47.5, 37, 4, 17.4))
  for (let i = 0; i < 10; i++) {
    const x = -34 + rnd() * 22,
      z = -28 + rnd() * 14
    d.paint(tint(rnd() < 0.5 ? '#35607a' : '#a8572c'), Face.works).box(x, z, 7, 3, 1, 3.8)
    out.push(box(x, z, 7, 3, 3.8))
  }
  // the pipe bridge along the south fence, on its own legs
  d.paint(soot, Face.metal)
  for (const y of [5, 7.4]) d.beam([-60, y, 50], [60, y, 50], 1.2)
  for (let x = -60; x <= 60; x += 12) {
    d.beam([x, 1, 49], [x, 8.2, 49], 0.7)
      .beam([x, 1, 51], [x, 8.2, 51], 0.7)
      .beam([x, 4.2, 49], [x, 4.2, 51], 0.5)
  }
  out.push(box(0, 50, 121, 2.6, 8.2))
  return out
}

/* ------------------------------------------------------------------ Selene: the opera house */

const opera: Build = (m, d, rnd) => {
  const white = tint('#e6e1d5'),
    ivory = tint('#d8d1c0'),
    seam = tint('#b9ab8c'),
    stone = tint('#e8d9c4'),
    granite = tint('#c4a88e'),
    glass = tint('#2a8a9c'),
    brass = tint('#d9ab45'),
    warm = tint('#ffdba0')
  const out: Volume[] = []
  m.paint(stone).box(0, 0, 124, 96, -2, 3)
  m.paint(granite, Face.arched).box(0, 4, 108, 78, 3, 5.5)
  m.paint(stone).box(0, 4, 109, 79, 5.5, 6)
  out.push(box(0, 0, 124, 96, 3), box(0, 4, 108, 78, 6))
  for (let i = 0; i < 6; i++) m.paint(stone).box(0, -53 + i * 2, 70, 2.2, -2, 0.5 * (i + 1))
  stairs(m, 0, -41, -35, 3, 6, 44, 8, stone, granite, 3)
  out.push(box(0, -38, 46, 6, 4.5))
  m.paint(brass, Face.metal)
  for (const x of [-14, 0, 14])
    rail(
      m,
      [
        [x, 0, -54],
        [x, 3, -43],
      ],
      1.1,
      2.2,
      false,
      0.16,
    )
  /** A shell that rises from the back to a pointed tip over its glazed mouth. */
  const shell = (cx: number, z0: number, z1: number, half: number, h: number) => {
    const tip: V = [cx, 6 + h, z1]
    const ridge = (t: number): V => [cx, 6 + h * Math.sin((t * Math.PI) / 2), z0 + (z1 - z0) * t ** 1.5]
    for (const side of [-1, 1]) {
      const at = (t: number, s: number): V => {
        const r = ridge(t),
          foot: V = [cx + side * half, 6, z0 + (z1 - z0) * 0.62],
          edge: V = [
            foot[0] + (tip[0] - foot[0]) * t,
            foot[1] + (tip[1] - foot[1]) * t,
            foot[2] + (tip[2] - foot[2]) * t,
          ],
          bulge = Math.sin(s * Math.PI) * half * 0.2 * (1 - t)
        return [
          r[0] + (edge[0] - r[0]) * s + side * bulge,
          r[1] + (edge[1] - r[1]) * s + bulge,
          r[2] + (edge[2] - r[2]) * s,
        ]
      }
      for (let i = 0; i < 9; i++)
        for (let k = 0; k < 4; k++) {
          const q = [
              at(i / 9, k / 4),
              at((i + 1) / 9, k / 4),
              at((i + 1) / 9, (k + 1) / 4),
              at(i / 9, (k + 1) / 4),
            ],
            under = q.map(([x, y, z]): V => [x - side * 0.5, y - 0.4, z])
          m.paint(k % 2 ? white : ivory)
          curved(m, at, [i / 9, (i + 1) / 9], [k / 4, (k + 1) / 4], [side, 0.7, -0.15])
          // the vault seen from the mouth is finished too, not a torn inside
          m.paint(stone)
          sheet(m, under[0], under[1], under[2], under[3], [-side, -0.7, 0.15])
        }
      // the seams between the tiled ribs, fanning to the tip, and the courses across them
      const lifted = (t: number, s: number): V => {
        const [x, y, z] = at(t, s)
        return [x + side * 0.12, y + 0.1, z]
      }
      m.paint(seam)
      for (const s of [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875])
        for (let i = 0; i < 9; i++) m.beam(lifted(i / 9, s), lifted((i + 1) / 9, s), 0.22)
      for (const t of [0.22, 0.44, 0.66])
        for (let k = 0; k < 8; k++) m.beam(lifted(t, k / 8), lifted(t, (k + 1) / 8), 0.2)
      m.paint(brass, Face.metal)
      for (let i = 0; i < 9; i++) m.beam(at(i / 9, 1), at((i + 1) / 9, 1), 0.7)
      // a lamp line outside each edge, so the sails still read after dark
      m.paint(tint('#ffdba0', 0.5), Face.lamp)
      const outer = (t: number): V => {
        const [x, y, z] = at(t, 1)
        return [x + side * 0.5, y + 0.15, z]
      }
      for (let i = 0; i < 9; i++) m.beam(outer(i / 9), outer((i + 1) / 9), 0.3)
      // glazing set back inside the mouth, smaller than the shell around it
      const zg = z0 + (z1 - z0) * 0.6,
        ahead = z1 > z0 ? 1 : -1,
        apex: V = [cx, 6 + h * 0.62, zg]
      m.paint(glass, Face.glass)
      sheet(m, [cx, 6, zg], [cx + side * half * 0.66, 6, zg], apex, apex, [0, 0, ahead])
      // its bronze mullions and transom, and the foyer lit behind them
      m.paint(brass, Face.metal)
      for (const k of [0, 0.25, 0.5, 0.75])
        m.beam([cx + side * half * 0.66 * k, 6, zg + ahead * 0.12], [apex[0], apex[1], zg + ahead * 0.12], 0.22)
      m.beam(
        [cx, 6 + h * 0.2, zg + ahead * 0.14],
        [cx + side * half * 0.66 * 0.68, 6 + h * 0.2, zg + ahead * 0.14],
        0.24,
      )
      m.paint(warm, Face.lamp)
      sheet(
        m,
        [cx, 6, zg + ahead * 0.08],
        [cx + side * half * 0.62, 6, zg + ahead * 0.08],
        [cx + side * half * 0.54, 6 + Math.min(4, h * 0.09), zg + ahead * 0.08],
        [cx, 6 + Math.min(4, h * 0.09), zg + ahead * 0.08],
        [0, 0, ahead],
      )
    }
    m.paint(white)
    for (let i = 0; i < 9; i++) m.beam(ridge(i / 9), ridge((i + 1) / 9), 1.1)
    // peaked volumes that climb with the ridge from the heel to the tip. A sail bulges past a
    // straight-sided peak, so each stands a little taller than the ridge over its own middle.
    for (const [k, wide, long] of [
      [0.38, 2.1, 0.66],
      [0.62, 2.1, 0.56],
      [0.74, 1.9, 0.44],
      [0.84, 1.7, 0.46],
      [0.97, 0.5, 0.12],
    ])
      out.push({
        x: cx,
        z: z0 + (z1 - z0) * k,
        w: half * wide,
        d: Math.abs(z1 - z0) * long,
        top: 6,
        kind: 'cone',
        rise: h * Math.min(1, 1.3 * Math.sin((k ** (1 / 1.5) * Math.PI) / 2)),
      })
  }
  shell(-24, 38, -8, 23, 56)
  shell(-24, 12, -30, 17, 37)
  shell(-24, -14, -34, 10, 20)
  shell(26, 36, -2, 19, 45)
  shell(26, 14, -24, 14, 29)
  shell(-24, 18, 42, 14, 26)
  m.paint(warm, Face.lamp).box(0, -35.4, 100, 0.6, 4.4, 5.1)
  // the terrace: inlaid bands, a bronze balustrade, planted boxes and parasols for the interval
  m.paint(granite)
  for (let x = -46; x <= 46; x += 11.5) flat(m, rect(x, 4, 0.7, 77), 6.03)
  for (let z = -27; z <= 35; z += 15.5) flat(m, rect(0, z, 106, 0.7), 6.05)
  m.paint(brass, Face.metal)
  rail(
    m,
    [
      [-23, 6, -34.6],
      [-53.6, 6, -34.6],
      [-53.6, 6, 42.6],
      [53.6, 6, 42.6],
      [53.6, 6, -34.6],
      [23, 6, -34.6],
    ],
    1.2,
    3.2,
    false,
    0.18,
  )
  for (let z = -28; z <= 34; z += 12.4)
    for (const x of [-50.5, 50.5]) {
      d.paint(granite).box(x, z, 3.2, 6, 6, 7)
      for (const k of [-1.7, 1.7]) tree(d, x, 7, z + k, 2.8, tint('#4f8a56'))
    }
  const parasols = ['#8f2f4a', '#e9e3d4', '#1f6f73']
  for (let i = 0; i < 12; i++) {
    const x = 44.5 - (i % 2) * 4.6,
      z = -26 + Math.floor(i / 2) * 11
    d.paint(white, Face.metal).beam([x, 6, z], [x, 9, z], 0.16)
    d.cyl(x, z, 0.9, 6.9, 7.05, 10)
    d.paint(tint(parasols[i % 3]), Face.cloth).cone(oval(x, z, 2, 2, 8), 8.6, [x, 9.5, z])
  }
  // fountain pools either side of the forecourt steps
  for (const x of [-49, 49]) {
    m.paint(stone).box(x, -57, 24, 11, -2, 0.7)
    m.paint(tint('#1f6c78')).deck(rect(x, -57, 22, 9), 0.76)
    m.paint(tint('#d9eef0'))
    for (let i = -3; i <= 3; i++)
      m.cone(oval(x + i * 3, -57, 1.1, 1.1, 7), 0.76, [x + i * 3, 1.7 + (3 - Math.abs(i)) * 0.35, -57])
    out.push(box(x, -57, 24, 11, 0.7))
  }
  // the season's banners along the terrace
  const banners = ['#8f2f4a', '#1f6f73', '#c9872a', '#31426e']
  for (let i = 0; i < 8; i++)
    flag(d, [-52, -42, -32, -23, 23, 32, 42, 52][i], 3, -40, 10, tint(banners[i % 4]), [1, 0])
  for (let i = 0; i < 20; i++) {
    const x = -58 + i * 6.1
    tree(d, x, 3, 45, 3.4 + rnd(), tint('#4f8a56'))
    if (Math.abs(x) > 24) {
      d.paint(white).beam([x, 3, -46], [x, 7, -46], 0.3)
      d.paint(warm, Face.lamp).box(x, -46, 0.8, 0.8, 7, 7.8)
    }
  }
  return out
}

/* ------------------------------------------------------------------ Cedar: the canopy gardens */

const gardens: Build = (m, d, rnd) => {
  const timber = tint('#9a6c42'),
    cream = tint('#c6baa0'),
    leaf = tint('#3f7f35'),
    lime = tint('#6d9a3c'),
    glass = tint('#6fb8a0'),
    water = tint('#2f7f8c'),
    spray = tint('#d4ecef'),
    plum = tint('#8a5a6a'),
    glow = tint('#c8ff7a')
  const out: Volume[] = []
  let y = -2
  const tiers = [
    [0, 8, 60, 46, 8],
    [-6, 12, 46, 34, 15],
    [-10, 15, 32, 24, 22],
  ]
  for (const [cx, cz, rx, rz, top] of tiers) {
    const pts = oval(cx, cz, rx, rz, 40)
    m.paint(timber, Face.punched).walls(scaled(pts, 0.96, cx, cz), y, scaled(pts, 0.96, cx, cz), top, true)
    m.paint(cream)
      .deck(pts, top)
      .walls(pts, top - 1.2, pts, top, true)
    annulus(m, pts, scaled(pts, 0.96, cx, cz), top - 1.2, -1)
    m.paint(lime, Face.leaf).deck(scaled(pts, 0.9, cx, cz), top + 0.15)
    // a winding walk through the planting
    m.paint(tint('#d8cdb0'))
    annulus(m, scaled(pts, 0.78, cx, cz), scaled(pts, 0.72, cx, cz), top + 0.24)
    m.paint(tint('#6d5a44'), Face.metal)
    rail(m, lift(scaled(pts, 0.985, cx, cz), top), 1.1, 3.4, true, 0.14)
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * TAU + rnd() * 0.2,
        x = cx + Math.cos(a) * rx * 0.86,
        z = cz + Math.sin(a) * rz * 0.86,
        high = 3.5 + rnd() * 3.5
      // the cascade keeps its own course clear
      if (z > cz && Math.abs(x + 6) < 6) continue
      tree(d, x, top, z, high, i % 3 ? leaf : lime)
    }
    // flower beds between the walk and the walls above
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * TAU,
        x = cx + Math.cos(a) * rx * 0.83,
        z = cz + Math.sin(a) * rz * 0.83
      if (z > cz && Math.abs(x + 6) < 5) continue
      m.paint(tint(['#c4506a', '#e0a23a', '#8a62b0', '#e8e2d0'][i % 4]), Face.leaf)
      m.cone(oval(x, z, 0.8, 0.8, 5), top + 0.1, [x, top + 1.1, z])
    }
    out.push(disc(cx, cz, rx, top, rz))
    y = top
  }
  // the cascade, step by step from the glasshouse to a pool on the square
  for (const [z0, z1, top, foot] of [
    [38.4, 46, 22, 15],
    [46, 53.9, 15, 8],
    [53.9, 57, 8, 0],
  ]) {
    m.paint(water)
    if (foot) flat(m, rect(-6, (z0 + z1) / 2, 4.4, z1 - z0), foot + 0.36)
    m.paint(spray)
    face(
      m,
      [
        [-7.8, foot, z0 + 0.25],
        [-4.2, foot, z0 + 0.25],
        [-4.4, top + 0.3, z0 + 0.05],
        [-7.6, top + 0.3, z0 + 0.05],
      ],
      [0, 0, 1],
    )
    m.paint(cream)
    for (const x of [-8.4, -3.6]) m.box(x, (z0 + z1) / 2, 0.5, z1 - z0, foot - (foot ? 0 : 2), foot + 0.8)
  }
  m.paint(cream).cyl(-6, 58.6, 7, -2, 0.8, 24)
  m.paint(water).deck(oval(-6, 58.6, 6.2, 6.2, 24), 0.86)
  m.paint(spray).cone(oval(-6, 57.4, 2.2, 1.2, 8), 0.86, [-6, 3.4, 56.4])
  out.push(disc(-6, 58.6, 7, 0.8))
  // conservatory
  m.paint(cream).cyl(-10, 15, 23, 22, 25, 32)
  m.paint(glass, Face.glass).dome(-10, 15, 22, 22, 25, 25, 32, 8)
  m.paint(cream)
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU,
      at = (k: number): V => {
        const b = (k / 8) * (Math.PI / 2)
        return [
          -10 + Math.cos(a) * 22.3 * Math.cos(b),
          25 + 25.3 * Math.sin(b),
          15 + Math.sin(a) * 22.3 * Math.cos(b),
        ]
      }
    for (let k = 0; k < 8; k++) m.beam(at(k), at(k + 1), 0.5)
  }
  for (const b of [0.34, 0.68, 0.98])
    hoop(m, [-10, 25 + 25.3 * Math.sin(b), 15], 22.3 * Math.cos(b), [1, 0, 0], [0, 0, 1], 0.4, 32)
  m.paint(tint('#d9b44a'), Face.metal)
    .cyl(-10, 15, 1.8, 50, 51.4, 10)
    .beam([-10, 51.4, 15], [-10, 55, 15], 0.4, 0.06)
  out.push({ x: -10, z: 15, w: 44, d: 44, top: 25, kind: 'dome', rise: 25 })
  // the great canopy trees
  for (const [x, z, h] of [
    [44, -40, 52],
    [12, -52, 36],
    [-32, -46, 44],
    [56, 2, 34],
    [-56, -30, 30],
  ]) {
    m.paint(tint('#7a4a5a'), Face.works).cyl(x, z, 3, -2, h * 0.7, 12, 1.6)
    m.paint(leaf, Face.leaf).cyl(x, z, 1.9, h * 0.1, h * 0.62, 12, 2.4)
    const crown_ = h * 0.24
    const spoke = (i: number, n: number, r: number, y_: number): V => [
      x + Math.cos((i / n) * TAU) * r,
      y_,
      z + Math.sin((i / n) * TAU) * r,
    ]
    for (let i = 0; i < 18; i++) {
      const knee = spoke(i, 18, crown_ * 0.5, h * 0.88),
        tip = spoke(i, 18, crown_, h)
      m.paint(plum, Face.metal)
        .beam([x, h * 0.66, z], knee, 0.8, 0.55)
        .beam(knee, tip, 0.55, 0.3)
      // lattice between the branches
      m.beam(knee, spoke(i + 1, 18, crown_, h), 0.18).beam(tip, spoke(i + 1, 18, crown_ * 0.5, h * 0.88), 0.18)
      m.paint(glow, Face.lamp).beam(tip, [tip[0], tip[1] + 1.2, tip[2]], 0.7, 0.2)
      // ferns cupped in the heart of the crown
      if (i % 2) continue
      m.paint(i % 4 ? leaf : lime, Face.leaf)
      face(
        m,
        [
          spoke(i, 18, 1.2, h * 0.73),
          spoke(i, 18, crown_ * 0.56, h * 0.9),
          spoke(i + 1.6, 18, crown_ * 0.56, h * 0.9),
        ],
        [0, 1, 0],
      )
    }
    m.paint(plum, Face.metal)
    hoop(m, [x, h * 0.88, z], crown_ * 0.5, [1, 0, 0], [0, 0, 1], 0.3, 18)
    m.paint(glow, Face.lamp)
    hoop(m, [x, h, z], crown_, [1, 0, 0], [0, 0, 1], 0.35, 18)
    out.push(disc(x, z, 3, h * 0.7), disc(x, z, crown_ * 0.5, h * 0.9), disc(x, z, 1.2, h))
  }
  // the high walk between the trees, on its own legs
  const walk = (a: V, b: V, legs: number) => {
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]),
      sx = (-(b[2] - a[2]) / l) * 1.3,
      sz = ((b[0] - a[0]) / l) * 1.3
    const edge = (p: V, s: number, dy = 0): V => [p[0] + sx * s, p[1] + dy, p[2] + sz * s]
    m.paint(cream)
    face(m, [edge(a, 1), edge(b, 1), edge(b, -1), edge(a, -1)], [0, 1, 0])
    face(m, [edge(a, 1, -0.6), edge(b, 1, -0.6), edge(b, -1, -0.6), edge(a, -1, -0.6)], [0, -1, 0])
    for (const s of [-1, 1])
      face(m, [edge(a, s, -0.6), edge(b, s, -0.6), edge(b, s), edge(a, s)], [sx * s, 0, sz * s])
    m.paint(plum, Face.metal)
    for (const s of [-1, 1]) rail(m, [edge(a, s), edge(b, s)], 1.1, 3.2, false, 0.16)
    for (let i = 1; i <= legs; i++) {
      const k = i / (legs + 1),
        x = a[0] + (b[0] - a[0]) * k,
        y_ = a[1] + (b[1] - a[1]) * k,
        z = a[2] + (b[2] - a[2]) * k
      m.paint(plum, Face.metal)
        .beam([x, -2, z], [x, y_ - 4, z], 1.2, 0.9)
        .beam([x, y_ - 4, z], edge([x, y_, z], 0.8, -0.6), 0.5)
        .beam([x, y_ - 4, z], edge([x, y_, z], -0.8, -0.6), 0.5)
      out.push(disc(x, z, 1, y_))
    }
  }
  walk([44, 24, -40], [-32, 24, -46], 3)
  walk([44, 24, -40], [56, 22, 2], 1)
  return out
}

/* ------------------------------------------------------------------ Axis: the concord spire */

const spire: Build = (m, d, rnd) => {
  const stone = tint('#c6c0b2'),
    paving = tint('#bfb6a6'),
    band_ = tint('#8f8878'),
    dark = tint('#2b2747'),
    gold = tint('#d9ab45'),
    violet = tint('#d9b8ff'),
    water = tint('#2a5878')
  const out: Volume[] = []
  m.paint(paving).cyl(0, 0, 64, -2, 2, 48)
  m.paint(stone).cyl(0, 0, 54, 2, 4, 48)
  out.push(disc(0, 0, 64, 2), disc(0, 0, 54, 4))
  // the floor of the ring: rays of two stones, and eight curved pools between the ways in
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * TAU,
      b = ((i + 1) / 40) * TAU,
      p = (r: number, t: number): P => [Math.cos(t) * r, Math.sin(t) * r]
    if (i % 2) {
      m.paint(band_)
      flat(m, [p(28, a), p(46, a), p(46, b), p(28, b)], 4.04)
    }
  }
  for (let k = 0; k < 8; k++) {
    const mid = ((k + 0.5) / 8) * TAU
    for (let i = -3; i < 3; i++) {
      const a = mid + i * 0.085,
        b = a + 0.085,
        p = (r: number, t: number): P => [Math.cos(t) * r, Math.sin(t) * r]
      m.paint(water, Face.solar)
      flat(m, [p(33, a), p(43, a), p(43, b), p(33, b)], 4.12)
      m.paint(gold, Face.metal)
      for (const r of [33, 43]) m.beam([p(r, a)[0], 4.2, p(r, a)[1]], [p(r, b)[0], 4.2, p(r, b)[1]], 0.45)
    }
  }
  // steps and doors on the four axes
  for (const [x, z] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    const put = (r: number, w: number, deep: number, y0: number, y1: number) =>
      m.box(x * r, z * r, x ? deep : w, x ? w : deep, y0, y1)
    m.paint(stone)
    put(65, 11, 2, -2, 0.7)
    put(63.6, 11, 1.6, -2, 1.4)
    put(55.6, 11, 2.6, 2, 2.7)
    put(54.4, 11, 1.4, 2, 3.4)
    m.paint(tint('#ffd9a0', 0.45), Face.lamp)
    put(26.9, 6, 0.5, 4, 12)
    m.paint(gold, Face.metal)
    put(27.3, 8.4, 0.6, 12, 13.4)
    for (const s of [-3.6, 3.6]) m.cyl(x * 27.4 - z * s, z * 27.4 + x * s, 0.6, 4, 12, 8)
    out.push(box(x * 65, z * 65, x ? 2 : 11, x ? 11 : 2, 0.7))
  }
  // ring colonnade
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * TAU
    if (i % 9 === 0) continue
    const cx = Math.cos(a) * 49,
      cz = Math.sin(a) * 49
    m.paint(stone).cyl(cx, cz, 1.3, 4, 18, 10).cyl(cx, cz, 1.8, 4, 4.8, 10).cyl(cx, cz, 1.9, 17.2, 18, 10)
  }
  const ring = oval(0, 0, 52, 52, 36),
    inner = oval(0, 0, 46, 46, 36)
  m.paint(stone)
  curb(m, ring, inner, 18, 22)
  annulus(m, ring, inner, 18, -1)
  curb(m, oval(0, 0, 52.8, 52.8, 36), oval(0, 0, 45.6, 45.6, 36), 22, 22.6)
  m.paint(gold, Face.metal)
  band(m, oval(0, 0, 52.4, 52.4, 36), 20.4, 0.9)
  rail(m, lift(oval(0, 0, 46.4, 46.4, 36), 22.6), 1.1, 4, true, 0.2)
  out.push(disc(0, 0, 52.8, 22.6, 52.8, 0.86))
  // ten banners round the roof, one for each city on the line
  const cities = [
    '#c96a45',
    '#4f9a86',
    '#d9a864',
    '#37a9d9',
    '#3f8a74',
    '#d9ab45',
    '#c4472f',
    '#2a8a9c',
    '#6d9a3c',
    '#8a62b0',
  ]
  cities.forEach((colour, i) => {
    const a = (i / 10) * TAU + 0.3
    flag(m, Math.cos(a) * 49, 22.6, Math.sin(a) * 49, 11, tint(colour), [-Math.sin(a), Math.cos(a)])
  })
  m.paint(stone, Face.arched).cyl(0, 0, 27, 4, 24, 32)
  // a gilded cornice round a stone terrace
  m.paint(gold, Face.metal)
  curb(m, oval(0, 0, 28.5, 28.5, 32), oval(0, 0, 26.6, 26.6, 32), 23.4, 25.6)
  annulus(m, oval(0, 0, 28.5, 28.5, 32), oval(0, 0, 26.6, 26.6, 32), 23.4, -1)
  m.paint(stone).deck(oval(0, 0, 26.8, 26.8, 32), 25.2)
  m.paint(gold, Face.metal)
  rail(m, lift(oval(0, 0, 27.6, 27.6, 32), 25.6), 1.2, 3.4, true, 0.18)
  m.paint(stone, Face.arched).cyl(0, 0, 20, 25.2, 44, 32)
  m.paint(tint('#5e8c7c')).dome(0, 0, 21, 21, 44, 12, 32, 6)
  out.push(disc(0, 0, 27.6, 25.6), disc(0, 0, 20, 52))
  // the shaft, four fins and the needle
  const levels = [
    [13, 50],
    [10, 110],
    [7, 165],
    [4.5, 208],
  ]
  for (let i = 1; i < levels.length; i++) {
    const [r0, y0] = levels[i - 1],
      [r1, y1] = levels[i]
    m.paint(dark, Face.glass).walls(
      oval(0, 0, r0, r0, 8, Math.PI / 8),
      y0,
      oval(0, 0, r1, r1, 8, Math.PI / 8),
      y1,
    )
    m.paint(gold, Face.metal).cyl(0, 0, r1 + 1.6, y1 - 1, y1 + 1, 8)
    m.paint(violet, Face.lamp).cyl(0, 0, r1 + 1.8, y1 - 0.2, y1 + 0.3, 8)
    out.push(disc(0, 0, r0, y1))
  }
  // the two viewing galleries
  gallery(m, 0, 0, 9.4, 15, 111, stone, gold, 16)
  gallery(m, 0, 0, 6.4, 11.4, 166, stone, gold, 16)
  out.push(disc(0, 0, 15, 112.4, 15, 0.6), disc(0, 0, 11.4, 167.4, 11.4, 0.55))
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4,
      c = Math.cos(a),
      s = Math.sin(a),
      at = (r: number, y: number): V => [c * r, y, s * r]
    m.paint(stone)
      .beam(at(30, 4), at(30, 24), 3.4)
      .beam(at(30, 24), at(12, 110), 3.4, 1.8)
      .beam(at(12, 110), at(6, 185), 1.8, 0.7)
    for (let y = 44; y < 100; y += 14) m.beam(at(26 - (y - 24) * 0.21, y), at(10, y + 6), 1)
    m.paint(violet, Face.lamp).beam(at(31.8, 25), at(13.2, 110), 0.5)
    // and where each one leans in toward the shaft
    out.push(disc(c * 30, s * 30, 2, 24), disc(c * 24, s * 24, 2.5, 53), disc(c * 18, s * 18, 2.5, 82))
  }
  m.paint(gold, Face.metal).beam([0, 208, 0], [0, 262, 0], 5, 0.15)
  m.paint(violet, Face.lamp).dome(0, 0, 4, 4, 222, 4, 8, 2).cyl(0, 0, 4.6, 221, 222, 8)
  out.push(disc(0, 0, 1.5, 262))
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * TAU
    if (i % 10 === 0) continue
    tree(d, Math.cos(a) * 59, 2, Math.sin(a) * 59, 4 + rnd() * 1.5, tint('#4a6a44'))
  }
  return out
}

export const landmarks: Record<CityId, Build> = {
  caldera: arena,
  narrows: beacon,
  saffron: observatory,
  lumen: parallax,
  delta: rivergate,
  vesta: crown,
  ferrum: foundry,
  selene: opera,
  cedar: gardens,
  axis: spire,
}
