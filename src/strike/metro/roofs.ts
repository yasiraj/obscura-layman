/** Geometry: a small mesher for flat-shaded architecture, roof forms and the clutter on top of them. */
import * as T from 'three'
import { Face, type RoofKind } from './facades'

export type P = [number, number]
export type V = [number, number, number]

/** Footprints run so that walls between consecutive points face outward. */
export const rect = (cx: number, cz: number, w: number, d: number): P[] => [
  [cx + w / 2, cz - d / 2],
  [cx - w / 2, cz - d / 2],
  [cx - w / 2, cz + d / 2],
  [cx + w / 2, cz + d / 2],
]
export const oval = (cx: number, cz: number, rx: number, rz: number, n: number, turn = 0): P[] =>
  Array.from({ length: n }, (_, i) => {
    const a = turn - (i / n) * Math.PI * 2
    return [cx + Math.cos(a) * rx, cz + Math.sin(a) * rz]
  })
export const turned = (pts: P[], a: number, cx = 0, cz = 0): P[] => {
  const c = Math.cos(a),
    s = Math.sin(a)
  return pts.map(([x, z]) => [cx + (x - cx) * c - (z - cz) * s, cz + (x - cx) * s + (z - cz) * c])
}
export const scaled = (pts: P[], k: number, cx = 0, cz = 0): P[] =>
  pts.map(([x, z]) => [cx + (x - cx) * k, cz + (z - cz) * k])

const linear = new Map<string, V>()
/** Colours are stored as the square root of linear light, so dark paint keeps its steps in a byte. */
export function tint(hex: string, k = 1): V {
  let c = linear.get(hex)
  if (!c) {
    const t = new T.Color(hex)
    linear.set(hex, (c = [t.r, t.g, t.b]))
  }
  return [Math.sqrt(Math.min(1, c[0] * k)), Math.sqrt(Math.min(1, c[1] * k)), Math.sqrt(Math.min(1, c[2] * k))]
}

export class Mesher {
  private cap = 1024
  private n = 0
  private position = new Float32Array(this.cap * 3)
  private normal = new Int8Array(this.cap * 4)
  private colour = new Uint8Array(this.cap * 4)
  private info = new Float32Array(this.cap * 4)
  private id = new Float32Array(this.cap)
  private index: number[] = []
  private ox = 0
  private oy = 0
  private oz = 0
  private c = 1
  private s = 0
  private body = 0
  private r = 1
  private g = 1
  private b = 1
  private face = 0

  /** Everything added next belongs to building `id`, standing at x,y,z and turned by heading. */
  frame(x: number, y: number, z: number, heading: number, id: number) {
    this.ox = x
    this.oy = y
    this.oz = z
    this.c = Math.cos(heading)
    this.s = Math.sin(heading)
    this.body = id
    return this
  }
  paint(colour: V, face: number = Face.plain) {
    this.r = colour[0] * 255
    this.g = colour[1] * 255
    this.b = colour[2] * 255
    this.face = face
    return this
  }
  get vertices() {
    return this.n
  }
  private grow() {
    const to = this.cap * 2,
      f = <A extends Float32Array | Int8Array | Uint8Array>(a: A, size: number): A => {
        const out = new (a.constructor as new (n: number) => A)(to * size)
        out.set(a)
        return out
      }
    this.position = f(this.position, 3)
    this.normal = f(this.normal, 4)
    this.colour = f(this.colour, 4)
    this.info = f(this.info, 4)
    this.id = f(this.id, 1)
    this.cap = to
  }
  private put(p: V, nx: number, ny: number, nz: number, u: number, v: number, len: number, top: number) {
    if (this.n === this.cap) this.grow()
    const i = this.n++,
      { c, s } = this
    this.position[i * 3] = this.ox + p[0] * c - p[2] * s
    this.position[i * 3 + 1] = this.oy + p[1]
    this.position[i * 3 + 2] = this.oz + p[0] * s + p[2] * c
    this.normal[i * 4] = Math.round((nx * c - nz * s) * 127)
    this.normal[i * 4 + 1] = Math.round(ny * 127)
    this.normal[i * 4 + 2] = Math.round((nx * s + nz * c) * 127)
    this.colour[i * 4] = this.r
    this.colour[i * 4 + 1] = this.g
    this.colour[i * 4 + 2] = this.b
    this.colour[i * 4 + 3] = this.face
    this.info[i * 4] = u
    this.info[i * 4 + 1] = v
    this.info[i * 4 + 2] = len
    this.info[i * 4 + 3] = top
    this.id[i] = this.body
  }
  /** A convex polygon, counter-clockwise seen from its front. uv: [u,v] per corner, else measured off the face. */
  poly(pts: V[], uv?: P[], len?: number, top?: number) {
    // Newell's method copes with the collapsed corners of roof ends and dome tips.
    let nx = 0,
      ny = 0,
      nz = 0
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i],
        b = pts[(i + 1) % pts.length]
      nx += (a[1] - b[1]) * (a[2] + b[2])
      ny += (a[2] - b[2]) * (a[0] + b[0])
      nz += (a[0] - b[0]) * (a[1] + b[1])
    }
    const l = Math.hypot(nx, ny, nz)
    if (l < 1e-6) return this
    ;((nx /= l), (ny /= l), (nz /= l))
    // Across the face, and up it.
    const flat = Math.hypot(nx, nz),
      ax = flat > 1e-4 ? nz / flat : 1,
      az = flat > 1e-4 ? -nx / flat : 0
    let lo = Infinity,
      hi = -Infinity,
      high = -Infinity
    for (const p of pts) {
      const u = p[0] * ax + p[2] * az
      lo = Math.min(lo, u)
      hi = Math.max(hi, u)
      high = Math.max(high, p[1])
    }
    const first = this.n
    pts.forEach((p, i) =>
      this.put(
        p,
        nx,
        ny,
        nz,
        uv ? uv[i][0] : p[0] * ax + p[2] * az - lo,
        uv ? uv[i][1] : p[1],
        len ?? hi - lo,
        top ?? high,
      ),
    )
    for (let i = 2; i < pts.length; i++) this.index.push(first, first + i - 1, first + i)
    return this
  }
  /** Walls from footprint a at y0 up to footprint b at y1. `round` wraps one facade about all of them. */
  walls(a: P[], y0: number, b: P[], y1: number, round = false) {
    let along = 0,
      total = 0
    if (round)
      for (let i = 0; i < a.length; i++) {
        const q = a[(i + 1) % a.length]
        total += Math.hypot(q[0] - a[i][0], q[1] - a[i][1])
      }
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length,
        len = Math.hypot(a[j][0] - a[i][0], a[j][1] - a[i][1]),
        u = round ? along : 0
      this.poly(
        [
          [a[i][0], y0, a[i][1]],
          [a[j][0], y0, a[j][1]],
          [b[j][0], y1, b[j][1]],
          [b[i][0], y1, b[i][1]],
        ],
        [
          [u, y0],
          [u + len, y0],
          [u + len, y1],
          [u, y1],
        ],
        round ? total : len,
        y1,
      )
      along += len
    }
    return this
  }
  /** The flat top of a convex footprint. */
  deck(pts: P[], y: number) {
    return this.poly(
      pts.map(([x, z]): V => [x, y, z]),
      undefined,
      undefined,
      y,
    )
  }
  /** A closed solid with a flat top; from y0 to y1. */
  prism(pts: P[], y0: number, y1: number, top = pts, round = false) {
    return this.walls(pts, y0, top, y1, round).deck(top, y1)
  }
  box(cx: number, cz: number, w: number, d: number, y0: number, y1: number) {
    return this.prism(rect(cx, cz, w, d), y0, y1)
  }
  cyl(cx: number, cz: number, r: number, y0: number, y1: number, n = 8, r1 = r) {
    return this.prism(oval(cx, cz, r, r, n), y0, y1, oval(cx, cz, r1, r1, n), true)
  }
  cone(pts: P[], y0: number, apex: V) {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i],
        b = pts[(i + 1) % pts.length]
      this.poly([[a[0], y0, a[1]], [b[0], y0, b[1]], apex], undefined, undefined, apex[1])
    }
    return this
  }
  dome(cx: number, cz: number, rx: number, rz: number, y0: number, h: number, n = 14, rings = 4) {
    for (let k = 0; k < rings; k++) {
      const a = (k / rings) * (Math.PI / 2),
        b = ((k + 1) / rings) * (Math.PI / 2)
      this.walls(
        oval(cx, cz, rx * Math.cos(a), rz * Math.cos(a), n),
        y0 + h * Math.sin(a),
        oval(cx, cz, rx * Math.cos(b), rz * Math.cos(b), n),
        y0 + h * Math.sin(b),
        true,
      )
    }
    return this
  }
  /** A square bar between any two points: struts, masts, ribs and cables. */
  beam(a: V, b: V, t: number, t1 = t) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      l = Math.hypot(d[0], d[1], d[2]) || 1
    const up = Math.abs(d[1] / l) > 0.95 ? [1, 0, 0] : [0, 1, 0]
    let x = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]]
    const m = Math.hypot(x[0], x[1], x[2])
    x = x.map((v) => v / m)
    const y = [
      (d[1] * x[2] - d[2] * x[1]) / l,
      (d[2] * x[0] - d[0] * x[2]) / l,
      (d[0] * x[1] - d[1] * x[0]) / l,
    ]
    const ring = (p: V, r: number): V[] =>
      [
        [1, 1],
        [-1, 1],
        [-1, -1],
        [1, -1],
      ].map(([i, j]) => [
        p[0] + ((x[0] * i + y[0] * j) * r) / 2,
        p[1] + ((x[1] * i + y[1] * j) * r) / 2,
        p[2] + ((x[2] * i + y[2] * j) * r) / 2,
      ])
    const p = ring(a, t),
      q = ring(b, t1)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      this.poly([p[i], p[j], q[j], q[i]])
    }
    // Thin rods show no ends worth drawing.
    if (t1 > 0.9) this.poly([q[0], q[1], q[2], q[3]])
    return this
  }
  geometry() {
    const g = new T.BufferGeometry(),
      n = this.n
    g.setAttribute('position', new T.BufferAttribute(this.position.slice(0, n * 3), 3))
    g.setAttribute('normal', new T.BufferAttribute(this.normal.slice(0, n * 4), 4, true))
    g.setAttribute('paint', new T.BufferAttribute(this.colour.slice(0, n * 4), 4, true))
    g.setAttribute('info', new T.BufferAttribute(this.info.slice(0, n * 4), 4))
    g.setAttribute('aid', new T.BufferAttribute(this.id.slice(0, n), 1))
    g.setIndex(new T.BufferAttribute(new Uint32Array(this.index), 1))
    g.computeBoundingSphere()
    return g
  }
}

/** A collision volume in building space; `top` is where its roof starts. */
export type Volume = {
  x: number
  z: number
  w: number
  d: number
  top: number
  kind: RoofKind | 'round' | 'cone' | 'saw'
  teeth?: number
  rise: number
  /** For rings: nothing inside this fraction of the ellipse */
  hole?: number
}
/** Height of the volume's surface over a point in building space, or null outside it. */
export function volumeTop(v: Volume, x: number, z: number) {
  const u = ((x - v.x) * 2) / v.w,
    w = ((z - v.z) * 2) / v.d
  if (Math.abs(u) > 1 || Math.abs(w) > 1) return null
  if (v.kind === 'round' || v.kind === 'dome' || v.kind === 'cone') {
    const r = Math.hypot(u, w)
    if (r > 1 || (v.hole && r < v.hole)) return null
    if (v.kind === 'dome') return v.top + v.rise * Math.sqrt(1 - r * r)
    if (v.kind === 'cone') return v.top + v.rise * (1 - r)
    return v.top + v.rise
  }
  const long = v.w >= v.d
  if (v.kind === 'gable') return v.top + v.rise * (1 - Math.abs(long ? w : u))
  if (v.kind === 'barrel') {
    const a = long ? w : u
    return v.top + v.rise * Math.sqrt(Math.max(0, 1 - a * a))
  }
  if (v.kind === 'hip' || v.kind === 'mansard') {
    const short = Math.min(v.w, v.d) / 2,
      edge = Math.min((v.w / 2) * (1 - Math.abs(u)), (v.d / 2) * (1 - Math.abs(w))),
      run = v.kind === 'hip' ? short : short * 0.35
    return v.top + v.rise * Math.min(1, edge / run)
  }
  if (v.kind === 'saw') {
    // north-light teeth along x
    const t = (((x - v.x) / v.w + 0.5) * (v.teeth ?? 1)) % 1
    return v.top + v.rise * (u >= 1 ? 1 : t)
  }
  return v.top
}

/** Put a roof over a rectangle at height y. Returns the collision volume it makes. */
export function roof(
  m: Mesher,
  kind: RoofKind,
  cx: number,
  cz: number,
  w: number,
  d: number,
  y: number,
  rise: number,
  colour: V,
  wall: V,
  trim: V,
): Volume {
  const long = w >= d,
    W = w / 2,
    D = d / 2,
    o = 0.45
  if (kind === 'gable') {
    // Ridge along the long side, eaves overhanging.
    const L = (long ? W : D) + o * 0.6,
      S = (long ? D : W) + o,
      drop = (rise / (S - o)) * o
    const at = (l: number, s: number, h: number): V => (long ? [cx + l, h, cz + s] : [cx - s, h, cz + l])
    m.paint(colour, Face.tiles)
    for (const side of [-1, 1]) {
      const e: V[] = [
        at(-L, side * S, y - drop),
        at(L, side * S, y - drop),
        at(L, 0, y + rise),
        at(-L, 0, y + rise),
      ]
      m.poly(side < 0 ? [e[1], e[0], e[3], e[2]] : e, undefined, undefined, y + rise)
    }
    m.paint(wall, Face.plain)
    for (const side of [-1, 1]) {
      const l = side * (L - o * 0.6),
        tri: V[] = [at(l, -(S - o), y), at(l, S - o, y), at(l, 0, y + rise)]
      m.poly(side > 0 ? [tri[1], tri[0], tri[2]] : tri, undefined, undefined, y + rise)
    }
    m.paint(trim).beam(at(-L, 0, y + rise), at(L, 0, y + rise), 0.28)
  } else if (kind === 'hip' || kind === 'mansard') {
    const run = Math.min(W, D) * (kind === 'hip' ? 1 : 0.35),
      low = rect(cx, cz, w + o * 2, d + o * 2),
      high = rect(cx, cz, Math.max(0.05, w - run * 2), Math.max(0.05, d - run * 2))
    m.paint(colour, Face.tiles).walls(low, y - (rise / run) * o * 0.5, high, y + rise)
    m.paint(kind === 'mansard' ? tint('#6d737a') : trim).deck(high, y + rise)
    m.paint(trim).walls(scaled(low, 1, cx, cz), y - 0.35, low, y - (rise / run) * o * 0.5)
  } else if (kind === 'barrel') {
    const n = 8,
      L = long ? W : D,
      S = long ? D : W
    const at = (l: number, k: number): V => {
      const a = (k / n) * Math.PI,
        s = -Math.cos(a) * S
      return long ? [cx + l, y + Math.sin(a) * rise, cz + s] : [cx - s, y + Math.sin(a) * rise, cz + l]
    }
    m.paint(colour, Face.plain)
    for (let k = 0; k < n; k++) m.poly([at(-L, k), at(-L, k + 1), at(L, k + 1), at(L, k)])
    m.paint(wall)
    m.poly(Array.from({ length: n + 1 }, (_, k) => at(L, k)))
    m.poly(Array.from({ length: n + 1 }, (_, k) => at(-L, n - k)))
  } else if (kind === 'dome') {
    m.paint(trim).deck(rect(cx, cz, w, d), y)
    const r = Math.min(W, D) * 0.82
    m.paint(wall).cyl(cx, cz, r * 1.04, y, y + 0.9, 12)
    m.paint(colour, Face.plain).dome(cx, cz, r, r, y + 0.9, rise, 12, 4)
    m.paint(tint('#c9a227'), Face.metal).beam([cx, y + 0.9 + rise, cz], [cx, y + 2.6 + rise, cz], 0.18, 0.04)
    return { x: cx, z: cz, w: r * 2, d: r * 2, top: y + 0.9, kind: 'dome', rise }
  } else {
    // Flat deck inside a parapet.
    const out = rect(cx, cz, w, d),
      inn = rect(cx, cz, Math.max(0.2, w - 0.6), Math.max(0.2, d - 0.6))
    m.paint(wall).walls(out, y, out, y + 0.9)
    m.paint(colour).deck(inn, y + 0.05)
    m.paint(trim).walls(inn, y + 0.9, inn, y + 0.05)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      m.poly([
        [out[i][0], y + 0.9, out[i][1]],
        [out[j][0], y + 0.9, out[j][1]],
        [inn[j][0], y + 0.9, inn[j][1]],
        [inn[i][0], y + 0.9, inn[i][1]],
      ])
    }
  }
  return { x: cx, z: cz, w, d, top: y, kind, rise: kind === 'flat' ? 0 : rise }
}

/** A clipped garden tree or shrub: two stacked facets, cheap but round enough from a drone. */
export function shrub(m: Mesher, x: number, y: number, z: number, r: number, colour: V) {
  const a = oval(x, z, r, r, 5, x + z),
    b = oval(x, z, r * 0.3, r * 0.3, 5, x + z)
  m.paint(colour, Face.leaf)
  m.walls(b, y, a, y + r * 0.8).cone(a, y + r * 0.8, [x, y + r * 1.9, z])
}
export function tree(m: Mesher, x: number, y: number, z: number, h: number, colour: V) {
  m.paint(tint('#5a3d28')).beam([x, y, z], [x, y + h * 0.5, z], h * 0.09)
  shrub(m, x, y + h * 0.3, z, h * 0.34, colour)
}

/** Plant, tanks, panels and masts on a flat roof. */
export function rooftop(
  m: Mesher,
  city: string,
  rnd: () => number,
  cx: number,
  cz: number,
  w: number,
  d: number,
  y: number,
  wall: V,
  accent: V,
) {
  if (w < 4 || d < 4) return
  const spot = (margin: number): P => [
    cx + (rnd() - 0.5) * Math.max(0, w - margin * 2),
    cz + (rnd() - 0.5) * Math.max(0, d - margin * 2),
  ]
  // stair and lift house
  const [hx, hz] = spot(2.4)
  m.paint(wall).box(hx, hz, 2.6, 2.2, y, y + 2.4)
  m.paint(tint('#3b4046')).box(hx, hz, 2.9, 2.5, y + 2.4, y + 2.6)
  const units = 1 + Math.floor(rnd() * 2)
  for (let i = 0; i < units; i++) {
    const [x, z] = spot(1.4)
    m.paint(tint('#b9bdbb'), Face.metal).box(x, z, 1.5, 1.1, y, y + 0.8)
    m.paint(tint('#2a2e31')).deck(oval(x, z, 0.4, 0.4, 5), y + 0.81)
  }
  const pick = rnd()
  if (city === 'cedar' || city === 'caldera' || city === 'delta' || (city === 'selene' && pick < 0.5)) {
    const leaf = city === 'selene' ? '#c2407a' : city === 'caldera' ? '#5c7d3a' : '#3f7a35'
    for (let i = 0; i < 3; i++) {
      const [x, z] = spot(1.2)
      m.paint(tint('#8a6a4c')).box(x, z, 1.6, 1.6, y, y + 0.45)
      shrub(m, x, y + 0.4, z, 0.6 + rnd() * 0.5, tint(leaf))
    }
    if (pick > 0.35) return
    const [x, z] = spot(2.6)
    m.paint(tint('#c9b08a'))
    for (const i of [-2, 2])
      for (const k of [-1.4, 1.4]) m.beam([x + i, y, z + k], [x + i, y + 2.3, z + k], 0.16)
    for (let i = -2; i <= 2; i += 2) m.beam([x + i, y + 2.35, z - 1.7], [x + i, y + 2.35, z + 1.7], 0.14)
  } else if (city === 'lumen' || city === 'axis') {
    for (let i = 0; i < 3; i++) {
      const z = cz - d * 0.28 + i * d * 0.2
      m.paint(tint('#16294a'), Face.metal).poly([
        [cx - w * 0.3, y + 0.35, z + 1.4],
        [cx + w * 0.3, y + 0.35, z + 1.4],
        [cx + w * 0.3, y + 1.1, z],
        [cx - w * 0.3, y + 1.1, z],
      ])
    }
  } else {
    // water tank on legs
    const [x, z] = spot(1.8),
      r = 1 + rnd() * 0.6
    m.paint(tint('#4a4d50'), Face.metal)
    for (const i of [-1, 1])
      for (const k of [-1, 1])
        m.beam([x + i * r * 0.6, y, z + k * r * 0.6], [x + i * r * 0.6, y + 1.6, z + k * r * 0.6], 0.14)
    m.paint(tint(city === 'ferrum' ? '#7a4a30' : '#b8b2a2'), Face.metal).cyl(x, z, r, y + 1.6, y + 3.5, 10)
    m.cone(oval(x, z, r * 1.05, r * 1.05, 10), y + 3.5, [x, y + 4.3, z])
  }
  if (rnd() < 0.5) {
    const [x, z] = spot(1)
    m.paint(tint('#70757a'), Face.metal).beam([x, y, z], [x, y + 4 + rnd() * 4, z], 0.14, 0.05)
    m.paint(accent, Face.lamp).box(x, z, 0.3, 0.3, y + 4, y + 4.3)
  }
}
