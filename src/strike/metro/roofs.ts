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
    const starts: number[] = []
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length,
        len = Math.hypot(a[j][0] - a[i][0], a[j][1] - a[i][1]),
        u = round ? along : 0
      const first = this.n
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
      starts.push(this.n - first === 4 ? first : -1)
      along += len
    }
    // Ten sides or more are meant to read as a curve: share the normals across each edge.
    if (round && a.length >= 10) {
      const face = starts.map((s) => (s < 0 ? [0, 0, 0] : Array.from(this.normal.subarray(s * 4, s * 4 + 3))))
      const n = a.length
      starts.forEach((s, i) => {
        if (s < 0) return
        for (const [corner, other] of [
          [0, (i + n - 1) % n],
          [3, (i + n - 1) % n],
          [1, (i + 1) % n],
          [2, (i + 1) % n],
        ]) {
          const x = face[i][0] + face[other][0],
            y = face[i][1] + face[other][1],
            z = face[i][2] + face[other][2],
            l = Math.hypot(x, y, z) || 1,
            at = (s + corner) * 4
          this.normal[at] = Math.round((x / l) * 127)
          this.normal[at + 1] = Math.round((y / l) * 127)
          this.normal[at + 2] = Math.round((z / l) * 127)
        }
      })
    }
    return this
  }
  /** The flat top of a convex footprint. */
  deck(pts: P[], y: number) {
    const up = pts.map(([x, z]): V => [x, y, z])
    if (this.face !== Face.deck && this.face !== Face.unit) return this.poly(up, undefined, undefined, y)
    // Coverings are measured across the roof; a rectangle also knows how far off its edges are.
    const xs = pts.map((p) => p[0]),
      zs = pts.map((p) => p[1]),
      x = Math.min(...xs),
      z = Math.min(...zs),
      square = pts.length === 4
    return this.poly(
      up,
      pts.map((p): P => [p[0] - x, p[1] - z]),
      square ? Math.max(...xs) - x : 0,
      square ? Math.max(...zs) - z : 0,
    )
  }
  /** Where the next face will go, for `soften` and `append`. */
  get indices() {
    return this.index.length
  }
  /** Shade everything added since vertex `from` as if it bulged out from a point: foliage. */
  soften(from: number, cx: number, cy: number, cz: number) {
    const x = this.ox + cx * this.c - cz * this.s,
      y = this.oy + cy,
      z = this.oz + cx * this.s + cz * this.c
    for (let i = from; i < this.n; i++) {
      const dx = this.position[i * 3] - x,
        dy = this.position[i * 3 + 1] - y,
        dz = this.position[i * 3 + 2] - z,
        l = Math.hypot(dx, dy, dz) || 1
      this.normal[i * 4] = Math.round((dx / l) * 127)
      this.normal[i * 4 + 1] = Math.round((dy / l) * 127)
      this.normal[i * 4 + 2] = Math.round((dz / l) * 127)
    }
    return this
  }
  /** Give the last four-cornered face its own normal at each corner, so curved skins show no facets. */
  bend(normals: V[]) {
    const from = this.n - normals.length
    normals.forEach(([x, y, z], i) => {
      const at = (from + i) * 4,
        l = Math.hypot(x, y, z) || 1
      this.normal[at] = Math.round(((x * this.c - z * this.s) / l) * 127)
      this.normal[at + 1] = Math.round((y / l) * 127)
      this.normal[at + 2] = Math.round(((x * this.s + z * this.c) / l) * 127)
    })
    return this
  }
  /** Take over another mesher's faces, after these. */
  append(o: Mesher) {
    const base = this.n
    while (this.cap < base + o.n) this.grow()
    this.position.set(o.position.subarray(0, o.n * 3), base * 3)
    this.normal.set(o.normal.subarray(0, o.n * 4), base * 4)
    this.colour.set(o.colour.subarray(0, o.n * 4), base * 4)
    this.info.set(o.info.subarray(0, o.n * 4), base * 4)
    this.id.set(o.id.subarray(0, o.n), base)
    for (const i of o.index) this.index.push(base + i)
    this.n += o.n
    return this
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
    // A city is some 130 MB of corners. Once the graphics card has them, nothing here reads them again.
    for (const a of [...Object.values(g.attributes), g.index!])
      if (a instanceof T.BufferAttribute)
        a.onUpload(() => {
          a.array = new (a.array.constructor as new (n: number) => T.TypedArray)(0)
        })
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
  /** skylights and solar panels go here, if the house has any */
  extras?: { m: Mesher; rnd: () => number },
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
    if (extras && L > 3 && extras.rnd() < 0.45) {
      // flush on one slope: a row of panels, or a skylight or two
      const { rnd } = extras,
        side = rnd() < 0.5 ? -1 : 1,
        panels = rnd() < 0.5,
        half = panels ? 1.2 + rnd() * Math.min(2.6, L - 2) : 0.45,
        l = (rnd() - 0.5) * Math.max(0, L - half - 0.7) * 2,
        hi = side * S * 0.2,
        lo = side * S * (panels ? 0.72 : 0.5),
        h = (s: number) => y + rise - (Math.abs(s) * (rise + drop)) / S + 0.09
      const quad = (from: number, to: number) => {
        const e: V[] = [at(from, lo, h(lo)), at(to, lo, h(lo)), at(to, hi, h(hi)), at(from, hi, h(hi))]
        extras.m.poly(side < 0 ? [e[1], e[0], e[3], e[2]] : e)
      }
      extras.m.paint(tint(panels ? '#1a2540' : '#33434c'), Face.solar)
      quad(l - half, l + half)
      if (!panels && L > 5 && rnd() < 0.6) quad(l + 1.6, l + 2.5)
    }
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
    m.paint([trim[0] * 0.82, trim[1] * 0.81, trim[2] * 0.78], Face.deck).deck(rect(cx, cz, w, d), y)
    const r = Math.min(W, D) * 0.82
    m.paint(wall).cyl(cx, cz, r * 1.04, y, y + 0.9, 12)
    m.paint(colour, Face.plain).dome(cx, cz, r, r, y + 0.9, rise, 12, 4)
    m.paint(tint('#c9a227'), Face.metal).beam([cx, y + 0.9 + rise, cz], [cx, y + 2.6 + rise, cz], 0.18, 0.04)
    return { x: cx, z: cz, w: r * 2, d: r * 2, top: y + 0.9, kind: 'dome', rise }
  } else {
    // Flat deck inside a parapet.
    const out = rect(cx, cz, w, d),
      inn = rect(cx, cz, Math.max(0.2, w - 0.6), Math.max(0.2, d - 0.6))
    const coping: V = [trim[0] * 0.86, trim[1] * 0.85, trim[2] * 0.84]
    m.paint(wall).walls(out, y, out, y + 0.9)
    m.paint(colour, Face.deck).deck(inn, y + 0.05)
    m.paint(coping).walls(inn, y + 0.9, inn, y + 0.05)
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
  const from = m.vertices
  m.walls(b, y, a, y + r * 0.8).cone(a, y + r * 0.8, [x, y + r * 1.9, z])
  m.soften(from, x, y + r * 0.6, z)
}
export function tree(m: Mesher, x: number, y: number, z: number, h: number, colour: V) {
  m.paint(tint('#5a3d28')).beam([x, y, z], [x, y + h * 0.5, z], h * 0.07)
  // A lumpy crown: a few overlapping boughs, each a rough ball, darker towards the bottom.
  const roll = (n: number) => {
    const v = Math.sin(x * 12.9898 + z * 78.233 + n * 37.719) * 43758.5453
    return v - Math.floor(v)
  }
  const bough = (cx: number, cy: number, cz: number, r: number, key: number) => {
    const from = m.vertices,
      sides = 7,
      rows = 4
    const ring = (row: number): P[] => {
      const t = (row / rows) * Math.PI
      return Array.from({ length: sides }, (_, i) => {
        const a = -((i + key * 0.37) / sides) * Math.PI * 2,
          k = r * Math.max(0.02, Math.sin(t)) * (0.78 + 0.44 * roll(key * 31 + row * 7 + i))
        return [cx + Math.cos(a) * k, cz + Math.sin(a) * k]
      })
    }
    for (let row = 0; row < rows; row++) {
      const shade = 0.5 + 0.5 * (row / (rows - 1)) + 0.12 * (roll(key + row) - 0.5)
      m.paint([colour[0] * shade, colour[1] * shade, colour[2] * shade], Face.leaf)
      const low = cy - r * 0.86 * Math.cos((row / rows) * Math.PI),
        high = cy - r * 0.86 * Math.cos(((row + 1) / rows) * Math.PI)
      m.walls(ring(row), low, ring(row + 1), high)
    }
    m.soften(from, x, y + h * 0.5, z)
  }
  bough(x, y + h * 0.66, z, h * 0.27, 1)
  for (let i = 0; i < 4; i++) {
    const a = i * 1.571 + roll(i) * 1.1
    const out = h * (0.15 + 0.06 * roll(i + 9))
    bough(
      x + Math.cos(a) * out,
      y + h * (0.48 + 0.2 * roll(i + 4)),
      z + Math.sin(a) * out,
      h * (0.15 + 0.07 * roll(i + 14)),
      i + 2,
    )
  }
}
/** A round tube between two points. */
export function tube(m: Mesher, from: V, to: V, r0: number, r1: number, sides = 12) {
  const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]],
    l = Math.hypot(d[0], d[1], d[2]),
    [dx, dy, dz] = d.map((v) => v / l),
    flat = Math.hypot(dx, dz) || 1,
    u = flat > 0.01 ? [-dz / flat, 0, dx / flat] : [1, 0, 0],
    v = [dy * u[2] - dz * u[1], dz * u[0] - dx * u[2], dx * u[1] - dy * u[0]]
  const at = (p: V, r: number, i: number): V => {
    const a = (i / sides) * Math.PI * 2,
      c = Math.cos(a) * r,
      s = Math.sin(a) * r
    return [p[0] + u[0] * c + v[0] * s, p[1] + u[1] * c + v[1] * s, p[2] + u[2] * c + v[2] * s]
  }
  for (let i = 0; i < sides; i++)
    m.poly([at(from, r0, i), at(from, r0, i + 1), at(to, r1, i + 1), at(to, r1, i)])
  m.poly(Array.from({ length: sides }, (_, i) => at(to, r1, i)))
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
  if (w < 2.2 || d < 2.2) return
  // One thing to a bay, so nothing stands inside anything else.
  const nx = Math.max(1, Math.floor(w / 2.7)),
    nz = Math.max(1, Math.floor(d / 2.7)),
    bw = w / nx,
    bd = d / nz,
    free = Array.from({ length: nx * nz }, (_, i) => i)
  const bay = (): P | null => {
    if (!free.length) return null
    const i = free.splice(Math.floor(rnd() * free.length), 1)[0]
    return [cx - w / 2 + bw * ((i % nx) + 0.5), cz - d / 2 + bd * (Math.floor(i / nx) + 0.5)]
  }
  /** A box whose walls and top are painted apart; no underside. */
  const block = (x: number, z: number, a: number, b: number, h: number, side: V, top: V, face: number) => {
    const at = rect(x, z, a, b)
    m.paint(side, Face.metal).walls(at, y, at, y + h)
    m.paint(top, face).deck(at, y + h)
  }
  const green = city === 'cedar' || city === 'caldera' || city === 'delta' || city === 'selene'
  const zinc = tint('#8b9092'),
    pale = tint('#b3b4ae')
  let room = Math.min(free.length, 2 + Math.floor((w * d) / 34), 11)
  // stair and lift house
  if (room > 2) {
    const [x, z] = bay()!
    m.paint(wall).box(x, z, 2.5, 2.2, y, y + 2.4)
    m.paint(tint('#57544f'), Face.deck).deck(rect(x, z, 2.7, 2.4), y + 2.42)
    room--
  }
  const tank = !green && city !== 'lumen' && city !== 'axis' && rnd() < 0.45
  for (let n = 0; n < room; n++) {
    const at = bay()
    if (!at) break
    const [x, z] = at,
      k = rnd(),
      a = Math.min(bw - 0.5, 2.3),
      b = Math.min(bd - 0.5, 2.3)
    if (n === 1 && tank) {
      // water tank on legs
      const r = Math.min(a, b) * 0.45
      m.paint(tint('#4a4d50'), Face.metal)
      for (const i of [-1, 1]) m.beam([x + i * r * 0.6, y, z], [x + i * r * 0.6, y + 1.2, z], 0.16)
      m.paint(tint(city === 'ferrum' ? '#70493a' : '#a29d90'), Face.metal).cyl(x, z, r, y + 1.2, y + 2.8, 10)
      m.cone(oval(x, z, r * 1.06, r * 1.06, 10), y + 2.8, [x, y + 3.4, z])
    } else if (k < 0.34) {
      // condensers, singly or in a pair
      if (b > 1.9 && rnd() < 0.5)
        for (const s of [-1, 1]) block(x, z + s * 0.55, Math.min(a, 1.3), 0.8, 0.75, zinc, pale, Face.unit)
      else block(x, z, a * 0.9, Math.min(b, 1.5), 0.95, zinc, pale, Face.unit)
    } else if (k < 0.45) {
      // a duct run and the fan box that feeds it
      const along = rnd() < 0.5
      block(x, z, along ? bw * 0.95 : 0.5, along ? 0.5 : bd * 0.95, 0.45, zinc, zinc, Face.metal)
      block(x - (along ? a * 0.3 : 0), z - (along ? 0 : b * 0.3), 0.9, 0.9, 0.8, zinc, pale, Face.unit)
    } else if (k < 0.57) {
      // solar panels in two tilted rows
      m.paint(tint('#1a2540'), Face.solar)
      const half = bw * 0.46
      for (const s of [-0.55, 0.55])
        if (bd > 2 || s < 0)
          m.poly([
            [x + half, y + 0.25, z + s + 0.45],
            [x - half, y + 0.25, z + s + 0.45],
            [x - half, y + 0.75, z + s - 0.45],
            [x + half, y + 0.75, z + s - 0.45],
          ])
    } else if (k < 0.66) {
      block(x, z, a * 0.75, b * 0.55, 0.35, tint('#a8a69e'), tint('#33434c'), Face.solar)
    } else if (k < 0.74) {
      // hatch and a pair of vent stacks
      block(x - 0.4, z, 0.9, 0.9, 0.3, zinc, tint('#5d605f'), Face.metal)
      for (const s of [0.45, 1]) block(x + s, z + s - 0.7, 0.28, 0.28, 0.65, zinc, tint('#222426'), Face.plain)
    } else if (k < 0.8) {
      // satellite dish: the face and, a little behind it, the back
      const turn = rnd() * 6.3,
        face: V[] = Array.from({ length: 7 }, (_, i) => {
          const t = (i / 7) * Math.PI * 2,
            u = Math.cos(t) * 0.75,
            v = Math.sin(t) * 0.75
          return [
            x + Math.cos(turn) * u - Math.sin(turn) * v * 0.55,
            y + 0.85 + v * 0.8,
            z + Math.sin(turn) * u + Math.cos(turn) * v * 0.55,
          ]
        })
      m.paint(tint('#b9bab5')).poly(face)
      m.paint(tint('#6e7274')).poly(face.map(([px, py, pz]): V => [px, py - 0.03, pz]).reverse())
      m.paint(tint('#4a4d50'), Face.metal).beam([x, y, z], [x, y + 0.8, z], 0.14)
    } else if (green && k < 0.93) {
      block(x, z, Math.min(a, 1.6), Math.min(b, 1.6), 0.45, tint('#7d6450'), tint('#3c3024'), Face.plain)
      const leaf = city === 'caldera' ? '#4f6a36' : '#3c6634'
      shrub(m, x, y + 0.35, z, 0.55 + rnd() * 0.45, tint(leaf))
    } else if (green) {
      // a shade frame on a terrace
      m.paint(tint('#b7a58a'))
      for (const i of [-a / 2, a / 2])
        for (const q of [-b / 2, b / 2]) m.beam([x + i, y, z + q], [x + i, y + 2.2, z + q], 0.14)
      for (let i = -a / 2; i <= a / 2 + 0.01; i += a / 3)
        m.beam([x + i, y + 2.25, z - b / 2 - 0.2], [x + i, y + 2.25, z + b / 2 + 0.2], 0.12)
    } else {
      block(x, z, a * 0.6, b * 0.6, 0.55, pale, tint('#8d8a83'), Face.metal)
    }
  }
  if (rnd() < 0.3) {
    const x = cx + (rnd() - 0.5) * (w - 1),
      z = cz + (rnd() - 0.5) * (d - 1)
    m.paint(tint('#70757a'), Face.metal).beam([x, y, z], [x, y + 3 + rnd() * 3, z], 0.12, 0.05)
    m.paint(accent, Face.lamp).box(x, z, 0.25, 0.25, y + 3, y + 3.25)
  }
}
