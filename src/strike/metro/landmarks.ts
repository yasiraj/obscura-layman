/**
 * One sculpted monument per city, built around the origin inside a 140 m square. Each returns the
 * collision volumes that match what was drawn.
 */
import type { CityId } from './atlas'
import { Face } from './facades'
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

const TAU = Math.PI * 2
const box = (x: number, z: number, w: number, d: number, top: number): Volume => ({
  x,
  z,
  w,
  d,
  top,
  kind: 'flat',
  rise: 0,
})
const disc = (x: number, z: number, r: number, top: number, rz = r, hole?: number): Volume => ({
  x,
  z,
  w: r * 2,
  d: rz * 2,
  top,
  kind: 'round',
  rise: 0,
  hole,
})
/** A four-cornered panel turned to face `out`. */
function sheet(m: Mesher, a: V, b: V, c: V, d: V, out: V) {
  const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
    v = [d[0] - b[0], d[1] - b[1], d[2] - b[2]],
    n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
  m.poly(n[0] * out[0] + n[1] * out[1] + n[2] * out[2] >= 0 ? [a, b, c, d] : [d, c, b, a])
}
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
    face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
    before = m.vertices
  const flip = face[0] * out[0] + face[1] * out[1] + face[2] * out[2] < 0
  m.poly(flip ? [d, c, b, a] : points)
  if (m.vertices - before === 4) m.bend(flip ? normals.reverse() : normals)
}
/** A ring of lamps or a band of stone about an oval. */
function band(m: Mesher, pts: P[], y: number, h: number) {
  m.walls(pts, y, pts, y + h, true)
}

type Build = (m: Mesher, d: Mesher, rnd: () => number) => Volume[]

const arena: Build = (m, d) => {
  const stone = tint('#cdbb9f'),
    terracotta = tint('#c96a45'),
    glass = tint('#2c7a80')
  const out = oval(0, 0, 61, 49, 40),
    lip = oval(0, 0, 55, 44, 40),
    pitch = oval(0, 0, 36, 26, 40)
  m.paint(stone, Face.arched).walls(out, -2, out, 11, true)
  m.paint(terracotta).deck(oval(0, 0, 63, 51, 40), 11.02)
  m.paint(stone).walls(oval(0, 0, 63, 51, 40), 10.4, oval(0, 0, 63, 51, 40), 11.02, true)
  m.paint(glass, Face.glass).walls(out, 11, out, 20, true)
  m.paint(stone).walls(out, 20, lip, 21, true).walls(lip, 21, lip, 17, true)
  // stands step down to the grass, in alternating colours
  for (let k = 0; k < 6; k++) {
    const hi = oval(0, 0, 55 - k * 3.1, 44 - k * 3, 40),
      lo = oval(0, 0, 55 - (k + 1) * 3.1, 44 - (k + 1) * 3, 40)
    m.paint(k % 2 ? terracotta : tint('#2d6a68')).walls(hi, 17 - k * 2.6, lo, 15.4 - k * 2.6, true)
    m.paint(stone).walls(lo, 15.4 - k * 2.6, lo, 14.4 - k * 2.6, true)
  }
  m.paint(tint('#3f8f46'), Face.leaf).deck(pitch, 1.4)
  m.paint(tint('#e8efe0'))
  for (const x of [-34, 0, 34]) m.box(x, 0, 0.5, x ? 30 : 46, 1.4, 1.5)
  m.paint(tint('#ffd9a0'), Face.lamp)
  band(m, oval(0, 0, 61.4, 49.4, 40), 19.2, 0.7)
  // glass petals leaning in over the stands
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU,
      at = (da: number, k: number, y: number): V => [Math.cos(a + da) * 61 * k, y, Math.sin(a + da) * 49 * k]
    const base = [at(-0.13, 1, 21), at(0.13, 1, 21)],
      mid = [at(-0.1, 0.9, 29), at(0.1, 0.9, 29)],
      tip = at(0, 0.7, 31)
    m.paint(glass, Face.glass)
    sheet(m, base[0], base[1], mid[1], mid[0], [0, 1, 0])
    sheet(m, mid[0], mid[1], tip, tip, [0, 1, 0])
    // their undersides, so the far stand does not look up into a black roof
    const low = ([x, y, z]: V): V => [x, y - 0.3, z]
    sheet(m, low(base[0]), low(base[1]), low(mid[1]), low(mid[0]), [0, -1, 0])
    sheet(m, low(mid[0]), low(mid[1]), low(tip), low(tip), [0, -1, 0])
    m.paint(stone)
      .beam(at(-0.157, 1.02, 0), at(-0.13, 1, 25), 1.3, 0.8)
      .beam(base[0], mid[0], 0.6)
    m.beam(mid[0], tip, 0.45).beam(base[1], mid[1], 0.6).beam(mid[1], tip, 0.45)
  }
  for (let i = 0; i < 4; i++) {
    const x = i < 2 ? -54 : 54,
      z = i % 2 ? -52 : 52
    d.paint(tint('#d9d5cc'), Face.metal).beam([x, 0, z], [x, 42, z], 1.6, 0.7)
    d.paint(tint('#fff4d6'), Face.lamp).box(x, z, 6, 2, 42, 45)
  }
  return [disc(0, 0, 63, 21, 51, 0.62), disc(0, 0, 38, 1.5, 28)]
}

const beacon: Build = (m, d, rnd) => {
  const stone = tint('#b9bcb8'),
    dark = tint('#6f767a'),
    copper = tint('#4f9a86'),
    trim = tint('#cbc6b8')
  const out: Volume[] = []
  m.paint(dark).box(0, 0, 112, 70, -2, 3)
  out.push(box(0, 0, 112, 70, 3))
  for (const x of [-32, 32]) {
    m.paint(stone, Face.arched).box(x, 4, 38, 46, 3, 24)
    m.paint(trim).box(x, 4, 40, 48, 24, 25.2)
    out.push({ ...roof(m, 'gable', x, 4, 40, 48, 25.2, 13, copper, stone, trim), x, z: 4 })
    for (let i = -2; i <= 2; i++) m.paint(trim).cyl(x + i * 7, -21.5, 1.1, 3, 22, 8)
    m.paint(trim).box(x, -21.5, 36, 3.4, 22, 24)
    for (const s of [-1, 1]) {
      const tx = x + s * 19
      m.paint(stone, Face.punched).cyl(tx, 27, 4.2, 3, 30, 8)
      m.paint(copper, Face.metal).cone(oval(tx, 27, 5, 5, 8), 30, [tx, 43, 27])
    }
  }
  m.paint(stone, Face.punched).box(0, 0, 24, 24, 3, 56)
  m.paint(trim).box(0, 0, 27, 27, 56, 58)
  m.paint(stone, Face.arched).prism(turned(rect(0, 0, 19, 19), 0), 58, 74)
  m.paint(trim).box(0, 0, 22, 22, 74, 75.5)
  // the lantern
  m.paint(tint('#8fd0de'), Face.glass).cyl(0, 0, 8, 75.5, 86, 12)
  m.paint(tint('#fff0b0'), Face.lamp).cyl(0, 0, 3.2, 76, 85, 8)
  m.paint(dark, Face.metal)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU
    m.beam([Math.cos(a) * 8.2, 75.5, Math.sin(a) * 8.2], [Math.cos(a) * 8.2, 86, Math.sin(a) * 8.2], 0.45)
  }
  m.paint(copper, Face.metal).cyl(0, 0, 9.6, 86, 87.5, 12).dome(0, 0, 8.6, 8.6, 87.5, 8, 12, 4)
  m.paint(tint('#d8b24a'), Face.metal).beam([0, 95, 0], [0, 108, 0], 0.9, 0.1)
  // clock faces
  m.paint(tint('#fff2cc'), Face.lamp)
  for (const [x, z] of [
    [0, -12.2],
    [0, 12.2],
    [-12.2, 0],
    [12.2, 0],
  ])
    m.box(x, z, x ? 0.3 : 8, x ? 8 : 0.3, 43, 51)
  out.push(box(0, 0, 24, 24, 58), disc(0, 0, 9, 95))
  for (let i = 0; i < 14; i++) tree(d, -52 + i * 8, 3, -32, 5 + rnd() * 2, tint('#2f5a3f'))
  return out
}

const observatory: Build = (m, d, rnd) => {
  const sand = tint('#d9a864'),
    pale = tint('#d0b98c'),
    teal = tint('#1f7a7c'),
    brass = tint('#c99a3c')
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
    m.paint(teal, Face.metal)
    band(m, scaled(pts, 0.975), top - 0.4, 1.3)
    for (const p of scaled(pts, 0.93)) {
      m.paint(pale).cyl(p[0], p[1], 1.6, top, top + 5, 8)
      m.paint(brass, Face.metal).dome(p[0], p[1], 1.8, 1.8, top + 5, 2, 8, 2)
    }
    out.push(disc(0, 0, r * 0.93, top))
    y = top
  }
  // grand stair
  for (let i = 0; i < 15; i++) m.paint(i % 2 ? pale : sand).box(0, -68 + i * 2.5, 13, 2.6, -2, 1.5 * (i + 1))
  out.push(box(0, -50, 13, 36, 12))
  m.paint(pale, Face.arched).cyl(0, 0, 23, 23, 39, 16)
  m.paint(sand).cyl(0, 0, 25, 39, 41, 16)
  m.paint(tint('#e6e1d2'), Face.metal).dome(0, 0, 22, 22, 41, 21, 24, 6)
  // the open slit and its telescope
  const rib = (a: number): V => [0, 41 + Math.sin(a) * 21.4, -Math.cos(a) * 22.4]
  for (let i = 1; i < 9; i++) {
    m.paint(tint('#15181c')).beam(rib((i / 16) * Math.PI), rib(((i + 1) / 16) * Math.PI), 3.4)
    m.paint(brass, Face.metal)
    for (const x of [-2.3, 2.3]) {
      const a = rib((i / 16) * Math.PI),
        b = rib(((i + 1) / 16) * Math.PI)
      m.beam([x, a[1] + 0.2, a[2]], [x, b[1] + 0.2, b[2]], 0.7)
    }
  }
  m.paint(brass, Face.metal)
  tube(m, [0, 46, -4], [0, 60, -20.5], 2.9, 2.7)
  tube(m, [0, 60, -20.5], [0, 61, -21.7], 3.2, 3.2)
  tube(m, [0, 61, -21.7], [0, 68, -30], 2.3, 2.1)
  m.paint(tint('#9fd8ff'), Face.lamp)
  tube(m, [0, 68, -30], [0, 68.15, -30.2], 1.8, 1.8)
  out.push({ x: 0, z: 0, w: 46, d: 46, top: 41, kind: 'dome', rise: 21 })
  for (const [x, z] of [
    [-48, -48],
    [48, -48],
    [-48, 48],
    [48, 48],
  ]) {
    m.paint(sand, Face.arched).cyl(x, z, 9, -2, 14, 10)
    m.paint(teal, Face.metal).dome(x, z, 9.6, 9.6, 14, 8, 12, 3)
    m.paint(brass, Face.metal).beam([x, 22, z], [x, 27, z], 0.5, 0.05)
    out.push({ x, z, w: 19, d: 19, top: 14, kind: 'dome', rise: 8 })
    d.paint(pale).beam([x * 1.34, 0, z * 0.45], [x * 1.34, 17, z * 0.45], 2.6, 0.9)
    d.paint(brass, Face.lamp).beam([x * 1.34, 17, z * 0.45], [x * 1.34, 19, z * 0.45], 0.9, 0.05)
  }
  for (let i = 0; i < 16; i++) {
    const a = rnd() * TAU
    tree(d, Math.cos(a) * 41, 15, Math.sin(a) * 41, 4, tint('#6d8a3a'))
  }
  return out
}

const parallax: Build = (m, d, rnd) => {
  const out: Volume[] = [],
    led = tint('#37d9ff'),
    violet = tint('#b36bff'),
    steel = tint('#cfdbe6')
  m.paint(tint('#2a3446')).box(0, 0, 118, 76, -2, 4)
  m.paint(tint('#1d5a80'), Face.glass).box(0, 0, 96, 46, 4, 13)
  m.paint(steel).box(0, 0, 100, 50, 13, 14.5)
  out.push(box(0, 0, 118, 76, 4), box(0, 0, 100, 50, 14.5))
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
    for (let c = 0; c < 4; c++) {
      const p = below[c]
      m.paint(steel, Face.metal).beam([p[0], h, p[1]], [cx + (p[0] - cx) * 0.5, h + 16, p[1] * 0.5], 0.9, 0.25)
    }
    m.paint(glow, Face.lamp).beam([cx, h, 0], [cx, h + 30, 0], 1, 0.1)
    for (const [k, top] of [
      [1, h * 0.33],
      [0.88, h * 0.66],
      [0.7, h],
    ])
      out.push(disc(cx, 0, 18 * k, top))
  }
  for (const y of [78, 128]) {
    m.paint(tint('#2a86a8'), Face.glass).box(0, 0, 34, 7, y, y + 7)
    m.paint(steel)
      .box(0, 0, 34, 8, y - 0.8, y)
      .box(0, 0, 34, 8, y + 7, y + 7.8)
    m.paint(led, Face.lamp).box(0, 0, 34, 8.3, y - 0.5, y - 0.2)
  }
  out.push(box(0, 0, 28, 8, 135))
  for (let i = 0; i < 12; i++) tree(d, -55 + i * 10, 4, i % 2 ? 32 : -32, 4 + rnd() * 2, tint('#2f6a5a'))
  rooftop(d, 'lumen', rnd, 0, -18, 30, 10, 14.5, steel, led)
  return out
}

const rivergate: Build = (m, d, rnd) => {
  const stone = tint('#d8d2bb'),
    green = tint('#3f8a74'),
    rust = tint('#9a5434'),
    water = tint('#1d5f68'),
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
  // the sluice: piers, lifted gates, bridge
  for (let i = 0; i < 6; i++) {
    const x = -50 + i * 20
    m.paint(stone, Face.punched).box(x, 0, 6, 24, 1.2, 22)
    m.paint(stone).prism(
      [
        [x + 3, -12],
        [x, -18],
        [x - 3, -12],
      ],
      1.2,
      14,
    )
  }
  for (let i = 0; i < 5; i++) {
    const x = -40 + i * 20,
      lift = 4 + rnd() * 5
    m.paint(rust, Face.works).box(x, -3, 14, 1.6, lift, lift + 9)
    m.paint(tint('#2b3330'), Face.metal)
    for (const s of [-5, 5]) m.beam([x + s, lift + 9, -3], [x + s, 23, -3], 0.5)
    m.paint(glow, Face.lamp).box(x, -12.4, 9, 0.5, 20.4, 21)
  }
  m.paint(stone).box(0, 0, 108, 25, 21, 24)
  out.push(box(0, 0, 108, 25, 24))
  for (const x of [-50, -10, 30]) {
    const cx = x + (x === -10 ? 10 : x === 30 ? 20 : 0)
    const h = cx === 0 ? 46 : 38
    m.paint(stone, Face.arched).box(cx, 0, 17, 19, 24, h)
    m.paint(tint('#c9c3ae')).box(cx, 0, 19, 21, h, h + 1.4)
    out.push(roof(m, 'hip', cx, 0, 19, 21, h + 1.4, cx === 0 ? 17 : 11, green, stone, tint('#c9c3ae')))
    m.paint(tint('#d9b44a'), Face.metal).beam([cx, h + 12, 0], [cx, h + (cx ? 20 : 30), 0], 0.8, 0.1)
  }
  // water wheels
  for (const x of [-60, 60]) {
    const n = 16,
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
      m.paint(tint('#6e4a30')).beam(at(i, 11.6, -2.6), at(i, 11.6, 2.6), 1.4, 1.4)
    }
    m.paint(stone).box(x, 0, 2, 6, 1.2, 12)
    out.push(box(x, 0, 6, 24, 22))
  }
  for (const x of [-34, 34]) {
    m.paint(stone, Face.arched).box(x, 46, 34, 13, 1.2, 10)
    out.push(roof(m, 'barrel', x, 46, 35, 14, 10, 6, tint('#8fa89a'), stone, stone))
  }
  for (let i = 0; i < 26; i++) tree(d, -58 + i * 4.6, 1.2, i % 2 ? -53 : 54, 4 + rnd() * 3, tint('#3f7f46'))
  return out
}

const crown: Build = (m, d) => {
  const stone = tint('#c5bdab'),
    slate = tint('#3d5660'),
    gold = tint('#d9ab45'),
    glass = tint('#5f8ea6')
  const out: Volume[] = []
  // glazed train shed with iron ribs
  m.paint(tint('#8d8a84')).box(0, 8, 126, 74, -2, 1.5)
  out.push(box(0, 8, 126, 74, 1.5))
  m.paint(stone, Face.arched).box(0, 16, 112, 48, 1.5, 12)
  out.push(roof(m, 'barrel', 0, 16, 112, 48, 12, 22, glass, glass, stone))
  m.paint(tint('#2f383c'), Face.metal)
  for (let i = 0; i <= 8; i++) {
    const x = -56 + i * 14,
      at = (k: number): V => [
        x,
        12 + Math.sin((k / 10) * Math.PI) * 22.5,
        16 - Math.cos((k / 10) * Math.PI) * 24.4,
      ]
    for (let k = 0; k < 10; k++) m.beam(at(k), at(k + 1), 0.8)
  }
  m.paint(slate, Face.metal).box(0, 16, 114, 4, 33.6, 35)
  // head house
  m.paint(stone, Face.arched).box(0, -18, 72, 20, 1.5, 24)
  m.paint(gold).box(0, -18, 75, 23, 24, 25.4)
  out.push(roof(m, 'mansard', 0, -18, 74, 22, 25.4, 9, slate, stone, gold))
  for (const x of [-42, 42]) {
    m.paint(stone, Face.punched).box(x, -18, 14, 22, 1.5, 34)
    out.push(roof(m, 'hip', x, -18, 15, 23, 34, 14, slate, stone, gold))
  }
  // clock tower and its crown
  m.paint(stone, Face.punched).box(0, -28, 20, 20, 1.5, 58)
  m.paint(gold).box(0, -28, 23, 23, 58, 60)
  m.paint(stone, Face.arched).cyl(0, -28, 10.5, 60, 70, 8)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU,
      x = Math.cos(a) * 10.8,
      z = -28 + Math.sin(a) * 10.8
    m.paint(gold, Face.metal).beam([x, 68, z], [x * 1.25, 82, -28 + (z + 28) * 1.25], 1.8, 0.2)
    m.paint(tint('#ffe7a8'), Face.lamp).box(x * 1.25, -28 + (z + 28) * 1.25, 0.8, 0.8, 82, 83)
    m.paint(gold, Face.metal).beam([x, 70, z], [0, 86, -28], 0.8, 0.5)
  }
  m.paint(slate, Face.metal).dome(0, -28, 9, 9, 70, 11, 12, 4)
  m.paint(gold, Face.metal).beam([0, 81, -28], [0, 96, -28], 1.2, 0.08)
  m.paint(tint('#fff3cf'), Face.lamp)
  for (const s of [-1, 1]) {
    m.box(0, -28 + s * 10.2, 9, 0.35, 44, 53)
    m.box(s * 10.2, -28, 0.35, 9, 44, 53)
  }
  m.paint(tint('#2d2a28'))
  for (const s of [-1, 1]) m.beam([0, 48.5, -28 + s * 10.5], [2.6, 50.5, -28 + s * 10.5], 0.4)
  out.push(box(0, -28, 20, 20, 62), disc(0, -28, 10, 81))
  // platforms and waiting trains
  for (const x of [-30, -10, 10, 30]) {
    d.paint(tint('#8f2f2a'), Face.ribbon).box(x, 52, 4.2, 22, 2, 6)
    d.paint(stone).box(x + 6, 52, 3, 26, 1.5, 2.4)
  }
  return out
}

const foundry: Build = (m, d, rnd) => {
  const brick = tint('#8f4a34'),
    iron = tint('#5a5d60'),
    rust = tint('#7a4228'),
    fire = tint('#ff6a1f'),
    pale = tint('#d8d2c4')
  const out: Volume[] = []
  m.paint(tint('#4a4a48')).box(0, 0, 128, 112, -2, 1)
  out.push(box(0, 0, 128, 112, 1))
  // casting hall under a double roof
  m.paint(brick, Face.arched).box(-18, 28, 82, 34, 1, 20)
  out.push(roof(m, 'gable', -18, 28, 83, 35, 20, 11, tint('#4b4e52'), brick, iron))
  m.paint(iron, Face.works).box(-18, 28, 56, 9, 27, 34)
  out.push(roof(m, 'gable', -18, 28, 57, 10, 34, 4, tint('#3f4246'), iron, iron))
  m.paint(fire, Face.lamp).box(-18, 10.8, 14, 0.5, 1, 10)
  for (const x of [-48, -34, -2, 12]) m.box(x, 10.8, 5, 0.4, 5, 9)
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
      oval(24, -22, r0, r0, 16),
      y0,
      oval(24, -22, r1, r1, 16),
      y1,
      true,
    )
    m.paint(tint('#2e3032'), Face.metal).cyl(24, -22, r1 + 1.6, y1 - 0.6, y1 + 0.6, 16)
  }
  m.paint(fire, Face.lamp).cyl(24, -22, 15.9, 12, 13.6, 16).cyl(24, -22, 6, 56.6, 58, 10)
  out.push(disc(24, -22, 15, 30), disc(24, -22, 9, 58))
  // uptake pipes, stoves, conveyor
  m.paint(iron, Face.metal)
  for (const [x, z] of [
    [16, -30],
    [32, -30],
  ])
    m.beam([x, 54, z], [x, 68, z], 2.6).beam([x, 68, z], [48, 40, -22], 2.6)
  for (const z of [-42, -24, -6]) {
    m.paint(pale, Face.metal).cyl(50, z, 6.5, 1, 34, 12).dome(50, z, 6.5, 6.5, 34, 6, 12, 3)
    m.paint(rust, Face.metal).beam([50, 36, z], [24, 44, -22], 1.6)
    out.push({ x: 50, z, w: 13, d: 13, top: 34, kind: 'dome', rise: 6 })
  }
  m.paint(tint('#8a7a3a'), Face.works).beam([-55, 3, -44], [18, 50, -26], 4)
  m.paint(iron, Face.metal)
  for (let i = 1; i < 6; i++) {
    const k = i / 6,
      x = -55 + 73 * k,
      z = -44 + 18 * k
    m.beam([x, 1, z - 2], [x, 3 + 47 * k, z], 0.8).beam([x, 1, z + 2], [x, 3 + 47 * k, z], 0.8)
  }
  // nine stacks' worth of one: the four great chimneys
  for (const [x, z, h] of [
    [-56, -12, 96],
    [-42, -12, 84],
    [56, 34, 104],
    [38, 40, 72],
  ]) {
    m.paint(brick, Face.plain).cyl(x, z, 4.4, 1, h, 12, 2.9)
    m.paint(pale)
      .cyl(x, z, 3.55, h * 0.8, h * 0.84, 12)
      .cyl(x, z, 3.3, h * 0.9, h * 0.94, 12)
    m.paint(tint('#222426')).cyl(x, z, 3.5, h, h + 2, 12)
    m.paint(tint('#ff3b30'), Face.lamp).cyl(x, z, 3.7, h - 1, h - 0.4, 12)
    out.push(disc(x, z, 4.4, h))
  }
  out.push(box(-20, -36, 44, 10, 20))
  for (let i = 0; i < 14; i++) {
    const x = -52 + rnd() * 62,
      z = -8 + rnd() * 12
    d.paint(tint(rnd() < 0.5 ? '#35607a' : '#a8572c'), Face.works).box(x, z, 7, 3, 1, 3.8)
  }
  d.paint(tint('#2e3032'), Face.metal)
  for (const y of [5, 7.4]) d.beam([-60, y, 50], [60, y, 50], 1.2)
  return out
}

const opera: Build = (m, d, rnd) => {
  const white = tint('#d3cfc4'),
    stone = tint('#e8d9c4'),
    glass = tint('#2a8a9c'),
    warm = tint('#ffdba0')
  const out: Volume[] = []
  m.paint(stone).box(0, 0, 124, 96, -2, 3).box(0, 4, 108, 78, 3, 6)
  out.push(box(0, 0, 124, 96, 3), box(0, 4, 108, 78, 6))
  for (let i = 0; i < 6; i++) m.paint(stone).box(0, -53 + i * 2, 70, 2.2, -2, 0.5 * (i + 1))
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
          m.paint(k % 2 ? white : tint('#c6c0b2'))
          curved(m, at, [i / 9, (i + 1) / 9], [k / 4, (k + 1) / 4], [side, 0.7, -0.15])
          // the vault seen from the mouth is finished too, not a torn inside
          m.paint(stone)
          sheet(m, under[0], under[1], under[2], under[3], [-side, -0.7, 0.15])
        }
      m.paint(tint('#d9ab45'), Face.metal)
      for (let i = 0; i < 9; i++) m.beam(at(i / 9, 1), at((i + 1) / 9, 1), 0.7)
      // glazing set back inside the mouth, smaller than the shell around it
      const zg = z0 + (z1 - z0) * 0.6,
        apex: V = [cx, 6 + h * 0.62, zg]
      m.paint(glass, Face.glass)
      sheet(m, [cx, 6, zg], [cx + side * half * 0.66, 6, zg], apex, apex, [0, 0, z1 > z0 ? 1 : -1])
      m.paint(warm, Face.lamp).beam(
        [cx + side * half * 0.5, 6, z0 + (z1 - z0) * 0.66],
        [cx, 6 + h * 0.5, z0 + (z1 - z0) * 0.82],
        0.7,
      )
    }
    m.paint(white)
    for (let i = 0; i < 9; i++) m.beam(ridge(i / 9), ridge((i + 1) / 9), 1.1)
    const mid = (z0 + z1) / 2
    out.push({ x: cx, z: mid, w: half * 1.6, d: Math.abs(z1 - z0), top: 6, kind: 'cone', rise: h * 0.8 })
  }
  shell(-24, 38, -8, 23, 56)
  shell(-24, 12, -30, 17, 37)
  shell(-24, -14, -44, 12, 22)
  shell(26, 36, -2, 19, 45)
  shell(26, 14, -24, 14, 29)
  shell(-24, 18, 46, 14, 26)
  m.paint(warm, Face.lamp).box(0, -35.4, 100, 0.6, 4.4, 5.1)
  for (let i = 0; i < 20; i++) {
    const x = -58 + i * 6.1
    tree(d, x, 3, 44, 3.4 + rnd(), tint('#4f8a56'))
    d.paint(white).beam([x, 3, -45], [x, 7, -45], 0.3)
    d.paint(warm, Face.lamp).box(x, -45, 0.8, 0.8, 7, 7.8)
  }
  return out
}

const gardens: Build = (m, d, rnd) => {
  const timber = tint('#9a6c42'),
    cream = tint('#c6baa0'),
    leaf = tint('#3f7f35'),
    lime = tint('#6d9a3c'),
    glass = tint('#6fb8a0')
  const out: Volume[] = []
  let y = -2
  const tiers = [
    [0, 8, 60, 46, 8],
    [-6, 12, 46, 34, 15],
    [-10, 15, 32, 24, 22],
  ]
  for (const [cx, cz, rx, rz, top] of tiers) {
    const pts = oval(cx, cz, rx, rz, 24)
    m.paint(timber, Face.punched).walls(scaled(pts, 0.96, cx, cz), y, scaled(pts, 0.96, cx, cz), top, true)
    m.paint(cream)
      .deck(pts, top)
      .walls(pts, top - 1.2, pts, top, true)
    m.paint(lime, Face.leaf).deck(scaled(pts, 0.9, cx, cz), top + 0.15)
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * TAU + rnd() * 0.2
      tree(
        d,
        cx + Math.cos(a) * rx * 0.86,
        top,
        cz + Math.sin(a) * rz * 0.86,
        3.5 + rnd() * 3.5,
        i % 3 ? leaf : lime,
      )
    }
    out.push(disc(cx, cz, rx, top, rz))
    y = top
  }
  // conservatory
  m.paint(cream).cyl(-10, 15, 23, 22, 25, 20)
  m.paint(glass, Face.glass).dome(-10, 15, 22, 22, 25, 25, 20, 6)
  m.paint(cream)
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU,
      at = (k: number): V => {
        const b = (k / 6) * (Math.PI / 2)
        return [
          -10 + Math.cos(a) * 22.3 * Math.cos(b),
          25 + 25.3 * Math.sin(b),
          15 + Math.sin(a) * 22.3 * Math.cos(b),
        ]
      }
    for (let k = 0; k < 6; k++) m.beam(at(k), at(k + 1), 0.55)
  }
  out.push({ x: -10, z: 15, w: 44, d: 44, top: 25, kind: 'dome', rise: 25 })
  // the great canopy trees
  for (const [x, z, h] of [
    [44, -40, 52],
    [12, -52, 36],
    [-32, -46, 44],
    [58, 2, 34],
    [-58, -30, 30],
  ]) {
    m.paint(tint('#7a4a5a'), Face.works).cyl(x, z, 3, -2, h * 0.7, 10, 1.6)
    m.paint(leaf, Face.leaf).cyl(x, z, 1.9, h * 0.1, h * 0.62, 10, 2.4)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU,
        r = h * 0.24,
        knee: V = [x + Math.cos(a) * r * 0.5, h * 0.88, z + Math.sin(a) * r * 0.5],
        tip: V = [x + Math.cos(a) * r, h, z + Math.sin(a) * r]
      m.paint(tint('#8a5a6a'), Face.metal)
        .beam([x, h * 0.68, z], knee, 0.9, 0.6)
        .beam(knee, tip, 0.6, 0.3)
      m.paint(tint('#c8ff7a'), Face.lamp).beam(tip, [tip[0], tip[1] + 1.2, tip[2]], 0.7, 0.2)
    }
    const ring = oval(x, z, h * 0.24, h * 0.24, 12)
    for (let i = 0; i < 12; i++)
      m.paint(tint('#c8ff7a'), Face.lamp).beam(
        [ring[i][0], h, ring[i][1]],
        [ring[(i + 1) % 12][0], h, ring[(i + 1) % 12][1]],
        0.35,
      )
    out.push(disc(x, z, 3, h * 0.7))
  }
  m.paint(cream)
  m.beam([44, 24, -40], [-32, 24, -46], 2).beam([44, 24, -40], [58, 22, 2], 2)
  return out
}

const spire: Build = (m, d, rnd) => {
  const stone = tint('#c6c0b2'),
    dark = tint('#2b2747'),
    gold = tint('#d9ab45'),
    violet = tint('#d9b8ff')
  const out: Volume[] = []
  m.paint(tint('#bfb6a6')).cyl(0, 0, 64, -2, 2, 32)
  m.paint(stone).cyl(0, 0, 54, 2, 4, 32)
  out.push(disc(0, 0, 64, 2), disc(0, 0, 54, 4))
  // ring colonnade
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * TAU
    if (i % 9 === 0) continue
    m.paint(stone).cyl(Math.cos(a) * 49, Math.sin(a) * 49, 1.3, 4, 18, 8)
  }
  const ring = oval(0, 0, 52, 52, 36),
    inner = oval(0, 0, 46, 46, 36)
  m.paint(stone).walls(ring, 18, ring, 22, true).walls(inner, 22, inner, 18, true)
  for (let i = 0; i < 36; i++) {
    const j = (i + 1) % 36
    m.poly([
      [ring[i][0], 22, ring[i][1]],
      [ring[j][0], 22, ring[j][1]],
      [inner[j][0], 22, inner[j][1]],
      [inner[i][0], 22, inner[i][1]],
    ])
  }
  m.paint(gold, Face.metal)
  band(m, oval(0, 0, 52.4, 52.4, 36), 20.4, 0.9)
  out.push(disc(0, 0, 52, 22, 52, 0.88))
  m.paint(stone, Face.arched).cyl(0, 0, 27, 4, 24, 16)
  m.paint(gold, Face.metal).cyl(0, 0, 28.5, 24, 25.5, 16)
  m.paint(stone, Face.arched).cyl(0, 0, 20, 25.5, 44, 16)
  m.paint(tint('#5e8c7c'), Face.metal).dome(0, 0, 21, 21, 44, 12, 16, 4)
  out.push(disc(0, 0, 27, 25), disc(0, 0, 20, 52))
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
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4,
      c = Math.cos(a),
      s = Math.sin(a),
      at = (r: number, y: number): V => [c * r, y, s * r]
    m.paint(stone).beam(at(30, 24), at(12, 110), 3.4, 1.8).beam(at(12, 110), at(6, 185), 1.8, 0.7)
    for (let y = 44; y < 100; y += 14) m.beam(at(26 - (y - 24) * 0.21, y), at(10, y + 6), 1)
    m.paint(violet, Face.lamp).beam(at(31.8, 25), at(13.2, 110), 0.5)
  }
  m.paint(gold, Face.metal).beam([0, 208, 0], [0, 262, 0], 5, 0.15)
  m.paint(violet, Face.lamp).dome(0, 0, 4, 4, 222, 4, 8, 2).cyl(0, 0, 4.6, 221, 222, 8)
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * TAU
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
