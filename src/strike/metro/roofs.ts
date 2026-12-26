/** Geometry: a small mesher for flat-shaded architecture, roof forms and the clutter on top of them. */
import * as T from 'three'
import { BACK, Face, FRONT, type RoofKind } from './facades'

export type P = [number, number]
export type V = [number, number, number]

/** Footprints run so that walls between consecutive points face outward. */
export const rect = (cx: number, cz: number, w: number, d: number): P[] => [
  [cx + w / 2, cz - d / 2],
  [cx - w / 2, cz - d / 2],
  [cx - w / 2, cz + d / 2],
  [cx + w / 2, cz + d / 2],
]
export const oval = (cx: number, cz: number, rx: number, rz: number, n: number, turn = 0): P[] => {
  const out: P[] = []
  for (let i = 0; i < n; i++) {
    const a = turn - (i / n) * Math.PI * 2
    out.push([cx + Math.cos(a) * rx, cz + Math.sin(a) * rz])
  }
  return out
}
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

const bits = new Uint32Array(1),
  single = new Float32Array(bits.buffer)
/**
 * Wall and roof coordinates as 16-bit floats: a centimetre or two is all the shader needs of them, at half
 * the memory. (Below 6e-5 they round to nothing.)
 */
function half(value: number) {
  single[0] = value
  const x = bits[0],
    sign = (x >>> 16) & 0x8000,
    e = (x >>> 23) & 0xff
  // rounding up may carry into the exponent, which is then right
  return e < 113 ? sign : sign | (((e - 112) << 10) + (((x & 0x7fffff) + 0x1000) >>> 13))
}
export function halves(source: Float32Array, n: number) {
  const out = new Uint16Array(n)
  for (let i = 0; i < n; i++) out[i] = half(source[i])
  return out
}

/** The covering last laid on a flat roof: slabs put down on it take its colour. */
const BARE: V = [0.5, 0.49, 0.46]
let underfoot = BARE
/** Start a city from bare roofs, so it looks the same whichever city was built before it. */
export const bareRoofs = () => (underfoot = BARE)

/** The little boards over shop doors: 2.5 to 3.1 m up, reaching 1.4 m out. `p` holds x,y,z per corner. */
const awningShaped = (p: Float64Array, corners: number) =>
  corners === 4 &&
  Math.abs(p[1] - 2.5) < 0.01 &&
  Math.abs(p[7] - 3.1) < 0.01 &&
  Math.abs(p[8] - p[2] - 1.4) < 0.01

export class Mesher {
  private cap = 1024
  private n = 0
  private position = new Float32Array(this.cap * 3)
  private normal = new Int8Array(this.cap * 4)
  private colour = new Uint8Array(this.cap * 4)
  /** u, v, length and top, already as 16-bit floats */
  private info = new Uint16Array(this.cap * 4)
  private id = new Float32Array(this.cap)
  private index = new Uint32Array(1536)
  private drawn = 0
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
  /** The face being laid: x,y,z per corner and, where the caller has its own, u,v. No arrays are made. */
  private xyz = new Float64Array(3 * 32)
  private uv = new Float64Array(2 * 32)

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
  /** Empty it, keeping the room it has grown into for the next lot of faces. */
  reset() {
    this.n = this.drawn = 0
    return this
  }
  private grow() {
    const to = this.cap * 2,
      f = <A extends Float32Array | Int8Array | Uint8Array | Uint16Array>(a: A, size: number): A => {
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
  private corner(i: number, x: number, y: number, z: number) {
    const p = this.xyz
    p[i * 3] = x
    p[i * 3 + 1] = y
    p[i * 3 + 2] = z
  }
  private map(i: number, u: number, v: number) {
    this.uv[i * 2] = u
    this.uv[i * 2 + 1] = v
  }
  private fit(corners: number) {
    if (corners * 3 <= this.xyz.length) return
    this.xyz = new Float64Array(corners * 3)
    this.uv = new Float64Array(corners * 2)
  }
  /** Lay the `count` corners noted by `corner`, using the u,v noted by `map` when `mapped`. */
  private lay(count: number, mapped: boolean, len?: number, top?: number) {
    const p = this.xyz
    // Newell's method copes with the collapsed corners of roof ends and dome tips.
    let nx = 0,
      ny = 0,
      nz = 0
    for (let i = 0, a = 0; i < count; i++, a += 3) {
      const b = i + 1 === count ? 0 : a + 3
      nx += (p[a + 1] - p[b + 1]) * (p[a + 2] + p[b + 2])
      ny += (p[a + 2] - p[b + 2]) * (p[a] + p[b])
      nz += (p[a] - p[b]) * (p[a + 1] + p[b + 1])
    }
    const l = Math.hypot(nx, ny, nz)
    if (l < 1e-6) return
    ;((nx /= l), (ny /= l), (nz /= l))
    // Across the face, and up it.
    const flat = Math.hypot(nx, nz),
      ax = flat > 1e-4 ? nz / flat : 1,
      az = flat > 1e-4 ? -nx / flat : 0
    let lo = Infinity,
      hi = -Infinity,
      high = -Infinity
    for (let i = 0, a = 0; i < count; i++, a += 3) {
      const u = p[a] * ax + p[a + 2] * az
      lo = Math.min(lo, u)
      hi = Math.max(hi, u)
      high = Math.max(high, p[a + 1])
    }
    const first = this.n,
      face = this.face === Face.plain && awningShaped(p, count) ? Face.cloth : this.face
    while (first + count > this.cap) this.grow()
    const { c, s, ox, oy, oz, position, normal, colour, info, id, uv } = this,
      // one normal, length and top to the whole face
      mx = Math.round((nx * c - nz * s) * 127),
      my = Math.round(ny * 127),
      mz = Math.round((nx * s + nz * c) * 127),
      long = half(len ?? hi - lo),
      tall = half(top ?? high)
    for (let i = 0, a = 0; i < count; i++, a += 3) {
      const v = first + i,
        q = v * 4,
        x = p[a],
        y = p[a + 1],
        z = p[a + 2]
      position[v * 3] = ox + x * c - z * s
      position[v * 3 + 1] = oy + y
      position[v * 3 + 2] = oz + x * s + z * c
      normal[q] = mx
      normal[q + 1] = my
      normal[q + 2] = mz
      colour[q] = this.r
      colour[q + 1] = this.g
      colour[q + 2] = this.b
      colour[q + 3] = face
      info[q] = half(mapped ? uv[i * 2] : x * ax + z * az - lo)
      info[q + 1] = half(mapped ? uv[i * 2 + 1] : y)
      info[q + 2] = long
      info[q + 3] = tall
      id[v] = this.body
    }
    this.n += count
    this.room((count - 2) * 3)
    for (let i = 2; i < count; i++) {
      this.index[this.drawn++] = first
      this.index[this.drawn++] = first + i - 1
      this.index[this.drawn++] = first + i
    }
  }
  /** A convex polygon, counter-clockwise seen from its front. uv: [u,v] per corner, else measured off the face. */
  poly(pts: V[], uv?: P[], len?: number, top?: number) {
    this.fit(pts.length)
    for (let i = 0; i < pts.length; i++) this.corner(i, pts[i][0], pts[i][1], pts[i][2])
    if (uv) for (let i = 0; i < pts.length; i++) this.map(i, uv[i][0], uv[i][1])
    this.lay(pts.length, !!uv, len, top)
    return this
  }
  private room(more: number) {
    if (this.drawn + more <= this.index.length) return
    const out = new Uint32Array(Math.max(this.drawn + more, this.index.length * 2))
    out.set(this.index)
    this.index = out
  }
  /**
   * Walls from footprint a at y0 up to footprint b at y1. `round` wraps one facade about all of them.
   * A windowed wall also notes whether it looks to the street (-z in its building) or away from it.
   */
  walls(a: P[], y0: number, b: P[], y1: number, round = false, mark?: number) {
    let along = 0,
      total = 0
    if (round)
      for (let i = 0; i < a.length; i++) {
        const q = a[(i + 1) % a.length]
        total += Math.hypot(q[0] - a[i][0], q[1] - a[i][1])
      }
    const starts: number[] | null = round && a.length >= 10 ? [] : null
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length,
        len = Math.hypot(a[j][0] - a[i][0], a[j][1] - a[i][1]),
        u = round ? along : 0
      const first = this.n,
        face = this.face,
        ahead = (a[j][0] - a[i][0]) / len
      if (!round && face >= Face.punched && face <= Face.arched)
        this.face = face + (ahead < -0.9 ? FRONT : ahead > 0.9 ? BACK : 0)
      this.corner(0, a[i][0], y0, a[i][1])
      this.corner(1, a[j][0], y0, a[j][1])
      this.corner(2, b[j][0], y1, b[j][1])
      this.corner(3, b[i][0], y1, b[i][1])
      this.map(0, u, y0)
      this.map(1, u + len, y0)
      this.map(2, u + len, y1)
      this.map(3, u, y1)
      this.lay(4, true, mark ?? (round ? total : len), y1)
      this.face = face
      starts?.push(this.n - first === 4 ? first : -1)
      along += len
    }
    // Ten sides or more are meant to read as a curve: share the normals across each edge.
    if (starts) this.blend(starts)
    return this
  }
  /** Give neighbouring faces of a ring one normal along the edge they share. */
  private blend(starts: number[]) {
    const n = starts.length,
      face = new Int8Array(n * 3)
    for (let i = 0; i < n; i++)
      if (starts[i] >= 0) for (let k = 0; k < 3; k++) face[i * 3 + k] = this.normal[starts[i] * 4 + k]
    for (let i = 0; i < n; i++) {
      const s = starts[i]
      if (s < 0) continue
      for (let corner = 0; corner < 4; corner++) {
        // corners 0 and 3 are shared with the face before, 1 and 2 with the face after
        const other = corner === 0 || corner === 3 ? (i + n - 1) % n : (i + 1) % n,
          x = face[i * 3] + face[other * 3],
          y = face[i * 3 + 1] + face[other * 3 + 1],
          z = face[i * 3 + 2] + face[other * 3 + 2],
          l = Math.hypot(x, y, z) || 1,
          at = (s + corner) * 4
        this.normal[at] = Math.round((x / l) * 127)
        this.normal[at + 1] = Math.round((y / l) * 127)
        this.normal[at + 2] = Math.round((z / l) * 127)
      }
    }
  }
  /** The flat top of a convex footprint. */
  deck(pts: P[], y: number) {
    const count = pts.length
    this.fit(count)
    for (let i = 0; i < count; i++) this.corner(i, pts[i][0], y, pts[i][1])
    if (this.face === Face.deck) underfoot = [this.r / 255, this.g / 255, this.b / 255]
    if (this.face !== Face.deck && this.face !== Face.unit) {
      this.lay(count, false, undefined, y)
      return this
    }
    // Coverings are measured across the roof; a rectangle also knows how far off its edges are.
    let x = Infinity,
      z = Infinity,
      X = -Infinity,
      Z = -Infinity
    for (let i = 0; i < count; i++) {
      x = Math.min(x, pts[i][0])
      z = Math.min(z, pts[i][1])
      X = Math.max(X, pts[i][0])
      Z = Math.max(Z, pts[i][1])
    }
    for (let i = 0; i < count; i++) this.map(i, pts[i][0] - x, pts[i][1] - z)
    this.lay(count, true, count === 4 ? X - x : 0, count === 4 ? Z - z : 0)
    return this
  }
  /** Where the next face will go, for `soften` and `append`. */
  get indices() {
    return this.drawn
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
    this.room(o.drawn)
    for (let i = 0; i < o.drawn; i++) this.index[this.drawn++] = base + o.index[i]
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
      this.corner(0, a[0], y0, a[1])
      this.corner(1, b[0], y0, b[1])
      this.corner(2, apex[0], apex[1], apex[2])
      this.lay(3, false, undefined, apex[1])
    }
    return this
  }
  dome(cx: number, cz: number, rx: number, rz: number, y0: number, h: number, n = 14, rings = 4) {
    const face = this.face,
      from = this.n
    // Plaster and lead domes are dressed as domes; a metal one keeps its plating.
    if (face === Face.plain) this.face = Face.shell + FRONT + BACK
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
    this.face = face
    // the true surface's own slant at every corner, so no ring shows
    const x = this.ox + cx * this.c - cz * this.s,
      y = this.oy + y0,
      z = this.oz + cx * this.s + cz * this.c
    for (let i = from; i < this.n; i++) {
      const dx = this.position[i * 3] - x,
        dz = this.position[i * 3 + 2] - z,
        lx = (dx * this.c + dz * this.s) / (rx * rx),
        ly = (this.position[i * 3 + 1] - y) / (h * h),
        lz = (dz * this.c - dx * this.s) / (rz * rz),
        l = Math.hypot(lx, ly, lz) || 1
      this.normal[i * 4] = Math.round(((lx * this.c - lz * this.s) / l) * 127)
      this.normal[i * 4 + 1] = Math.round((ly / l) * 127)
      this.normal[i * 4 + 2] = Math.round(((lx * this.s + lz * this.c) / l) * 127)
    }
    return this
  }
  /** A square bar between any two points: struts, masts, ribs and cables. */
  beam(a: V, b: V, t: number, t1 = t) {
    const d0 = b[0] - a[0],
      d1 = b[1] - a[1],
      d2 = b[2] - a[2],
      l = Math.hypot(d0, d1, d2) || 1
    // across the bar (x) and up it (y), square to its run
    const steep = Math.abs(d1 / l) > 0.95,
      u0 = steep ? 1 : 0,
      u1 = steep ? 0 : 1,
      u2 = 0
    let x0 = d1 * u2 - d2 * u1,
      x1 = d2 * u0 - d0 * u2,
      x2 = d0 * u1 - d1 * u0
    const m = Math.hypot(x0, x1, x2)
    ;((x0 /= m), (x1 /= m), (x2 /= m))
    const y0 = (d1 * x2 - d2 * x1) / l,
      y1 = (d2 * x0 - d0 * x2) / l,
      y2 = (d0 * x1 - d1 * x0) / l
    /** Corner k (0 to 3) of the square end at p, r across, noted as corner `to` of the next face. */
    const end = (to: number, p: V, r: number, k: number) => {
      const i = k === 1 || k === 2 ? -1 : 1,
        j = k > 1 ? -1 : 1
      this.corner(
        to,
        p[0] + ((x0 * i + y0 * j) * r) / 2,
        p[1] + ((x1 * i + y1 * j) * r) / 2,
        p[2] + ((x2 * i + y2 * j) * r) / 2,
      )
    }
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      end(0, a, t, i)
      end(1, a, t, j)
      end(2, b, t1, j)
      end(3, b, t1, i)
      this.lay(4, false)
    }
    // Thin rods show no ends worth drawing.
    if (t1 > 0.9) {
      for (let k = 0; k < 4; k++) end(k, b, t1, k)
      this.lay(4, false)
    }
    return this
  }
  geometry() {
    const g = new T.BufferGeometry(),
      n = this.n,
      position = this.position.slice(0, n * 3)
    g.setAttribute('position', new T.BufferAttribute(position, 3))
    g.setAttribute('normal', new T.BufferAttribute(this.normal.slice(0, n * 4), 4, true))
    g.setAttribute('paint', new T.BufferAttribute(this.colour.slice(0, n * 4), 4, true))
    // the constructor takes its own copy
    g.setAttribute('info', new T.Float16BufferAttribute(this.info.subarray(0, n * 4), 4))
    g.setAttribute('aid', new T.BufferAttribute(this.id.slice(0, n), 1))
    g.setIndex(new T.BufferAttribute(this.index.slice(0, this.drawn), 1))
    // Both bounds are taken now: a city is some 130 MB of corners, let go once the graphics card has them.
    bound(g, position)
    for (const a of [...Object.values(g.attributes), g.index!])
      if (a instanceof T.BufferAttribute)
        a.onUpload(() => {
          a.array = new (a.array.constructor as new (n: number) => T.TypedArray)(0)
        })
    return g
  }
}

/**
 * The box and sphere three.js would compute, from the plain array in one pass each rather than through its
 * per-vertex accessors, which were a tenth of the time to build a city.
 */
function bound(g: T.BufferGeometry, p: Float32Array) {
  let a = Infinity,
    b = Infinity,
    c = Infinity,
    d = -Infinity,
    e = -Infinity,
    f = -Infinity
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i],
      y = p[i + 1],
      z = p[i + 2]
    if (x < a) a = x
    if (y < b) b = y
    if (z < c) c = z
    if (x > d) d = x
    if (y > e) e = y
    if (z > f) f = z
  }
  const box = new T.Box3(new T.Vector3(a, b, c), new T.Vector3(d, e, f)),
    centre = box.getCenter(new T.Vector3()),
    { x: cx, y: cy, z: cz } = centre
  let far = 0
  for (let i = 0; i < p.length; i += 3) {
    const x = cx - p[i],
      y = cy - p[i + 1],
      z = cz - p[i + 2],
      off = x * x + y * y + z * z
    if (off > far) far = off
  }
  g.boundingBox = box
  g.boundingSphere = new T.Sphere(centre, Math.sqrt(far))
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

/** A narrow strip of tiles lying along the crest between two points, to cap a ridge or a hip. */
function cap(m: Mesher, a: V, b: V) {
  const x = b[0] - a[0],
    z = b[2] - a[2],
    l = Math.hypot(x, z)
  if (l < 0.3) return
  const sx = (-z / l) * 0.15,
    sz = (x / l) * 0.15,
    up = 0.07
  m.poly(
    [
      [a[0] + sx, a[1] + up, a[2] + sz],
      [b[0] + sx, b[1] + up, b[2] + sz],
      [b[0] - sx, b[1] + up, b[2] - sz],
      [a[0] - sx, a[1] + up, a[2] - sz],
    ],
    undefined,
    undefined,
    Math.max(a[1], b[1]) + up,
  )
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
    const eave = y - drop
    for (const side of [-1, 1]) {
      const e: V[] = [at(-L, side * S, eave), at(L, side * S, eave), at(L, 0, y + rise), at(-L, 0, y + rise)]
      m.poly(side < 0 ? [e[1], e[0], e[3], e[2]] : e, undefined, -eave - 1, y + rise)
    }
    // boards along the eaves and up the gables, so the roof has an edge to it and not a blade
    const edge = extras?.m ?? m
    edge.paint([trim[0] * 0.74, trim[1] * 0.72, trim[2] * 0.68])
    for (const side of [-1, 1]) {
      const e: V[] = [
        at(-L, side * S, eave - 0.2),
        at(L, side * S, eave - 0.2),
        at(L, side * S, eave),
        at(-L, side * S, eave),
      ]
      edge.poly(side < 0 ? [e[1], e[0], e[3], e[2]] : e)
      for (const end of [-1, 1]) {
        const v: V[] = [
          at(end * L, side * S, eave - 0.2),
          at(end * L, 0, y + rise - 0.2),
          at(end * L, 0, y + rise),
          at(end * L, side * S, eave),
        ]
        edge.poly(side * end < 0 ? [v[1], v[0], v[3], v[2]] : v)
      }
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
    const eave = y - (rise / run) * o * 0.5
    m.paint(colour, Face.tiles).walls(low, eave, high, y + rise, false, -eave - 1)
    m.paint(kind === 'mansard' ? tint('#6d737a') : trim).deck(high, y + rise)
    m.paint(trim).walls(low, y - 0.35, low, eave)
    // ridge tiles down every hip and round the crest, set a shade paler in their mortar
    const edge = extras?.m ?? m
    edge.paint([colour[0] * 1.13, colour[1] * 1.12, colour[2] * 1.1], Face.tiles)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      cap(edge, [low[i][0], eave, low[i][1]], [high[i][0], y + rise, high[i][1]])
      // a hipped roof comes to one ridge: the two long sides of its top lie on each other
      const span = Math.hypot(high[j][0] - high[i][0], high[j][1] - high[i][1]),
        thin = Math.min(w, d) - run * 2 < 0.2
      if (!thin || (span > 0.2 && i < 2))
        cap(edge, [high[i][0], y + rise, high[i][1]], [high[j][0], y + rise, high[j][1]])
    }
  } else if (kind === 'barrel') {
    const n = 8,
      L = long ? W : D,
      S = long ? D : W
    const at = (l: number, k: number): V => {
      const a = (k / n) * Math.PI,
        s = -Math.cos(a) * S
      return long ? [cx + l, y + Math.sin(a) * rise, cz + s] : [cx - s, y + Math.sin(a) * rise, cz + l]
    }
    m.paint(colour, Face.shell)
    // the slant of the vault at each step round it, in the roof's own directions
    const out = (k: number): V => {
      const a = (k / n) * Math.PI,
        up = Math.sin(a) / Math.max(rise, 0.1),
        over = -Math.cos(a) / S
      return long ? [0, up, over] : [-over, up, 0]
    }
    for (let k = 0; k < n; k++)
      m.poly([at(-L, k), at(-L, k + 1), at(L, k + 1), at(L, k)]).bend([out(k), out(k + 1), out(k + 1), out(k)])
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

/** A mounting slab under a unit a by b: it carries the unit's contact shade and the shadow it throws. */
function slab(
  m: Mesher,
  x: number,
  y: number,
  z: number,
  a: number,
  b: number,
  mx: number,
  mz: number,
  tall = false,
) {
  const hx = a / 2,
    hz = b / 2,
    X = Math.min(hx + 0.6, mx),
    Z = Math.min(hz + 0.6, mz)
  if (X <= hx || Z <= hz) return
  m.paint(underfoot, Face.pad).poly(
    rect(x, z, X * 2, Z * 2).map(([px, pz]): V => [px, y + 0.12, pz]),
    rect(0, 0, (X * 2) / hx, (Z * 2) / hz),
    tall ? -hx : hx,
    hz,
  )
}

/** Plant, tanks, panels, washing and masts on a flat roof. */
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
    free = Array.from({ length: nx * nz }, (_, i) => i),
    covering = underfoot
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
  const ground = (x: number, z: number, a: number, b: number, tall = false) => {
    underfoot = covering
    // never past the parapet, even under a unit standing off the middle of its bay
    const mx = Math.min(bw / 2 - 0.02, w / 2 - Math.abs(x - cx)),
      mz = Math.min(bd / 2 - 0.02, d / 2 - Math.abs(z - cz))
    slab(m, x, y, z, a, b, mx, mz, tall)
  }
  const green = city === 'cedar' || city === 'caldera' || city === 'delta' || city === 'selene',
    warm = city === 'caldera' || city === 'saffron' || city === 'selene' || city === 'delta'
  const zinc = tint('#8b9092'),
    pale = tint('#b3b4ae'),
    iron = tint('#4a4d50')
  let room = Math.min(free.length, 2 + Math.floor((w * d) / 34), 11)
  // stair and lift house
  if (room > 2) {
    const [x, z] = bay()!
    ground(x, z, 2.5, 2.2, true)
    m.paint(wall).box(x, z, 2.5, 2.2, y, y + 2.4)
    m.paint(tint('#57544f'), Face.deck).deck(rect(x, z, 2.7, 2.4), y + 2.42)
    // its door, which gives the whole roof its scale
    m.paint(tint(rnd() < 0.5 ? '#3b2c22' : '#2b3940'), Face.metal).poly([
      [x + 0.45, y + 0.02, z - 1.12],
      [x - 0.45, y + 0.02, z - 1.12],
      [x - 0.45, y + 2, z - 1.12],
      [x + 0.45, y + 2, z - 1.12],
    ])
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
      ground(x, z, r * 1.7, r * 1.7, true)
      m.paint(iron, Face.metal)
      for (const i of [-1, 1]) m.beam([x + i * r * 0.6, y, z], [x + i * r * 0.6, y + 1.2, z], 0.16)
      m.paint(tint(city === 'ferrum' ? '#70493a' : '#a29d90'), Face.metal).cyl(x, z, r, y + 1.2, y + 2.8, 10)
      m.cone(oval(x, z, r * 1.06, r * 1.06, 10), y + 2.8, [x, y + 3.4, z])
    } else if (k < 0.27) {
      // condensers, singly or in a pair
      if (b > 1.9 && rnd() < 0.5) {
        ground(x, z, Math.min(a, 1.3), 1.9)
        for (const s of [-1, 1]) block(x, z + s * 0.55, Math.min(a, 1.3), 0.8, 0.75, zinc, pale, Face.unit)
      } else {
        ground(x, z, a * 0.9, Math.min(b, 1.5))
        block(x, z, a * 0.9, Math.min(b, 1.5), 0.95, zinc, pale, Face.unit)
      }
    } else if (k < 0.37) {
      // a duct run and the fan box that feeds it
      const along = rnd() < 0.5
      block(x, z, along ? bw * 0.95 : 0.5, along ? 0.5 : bd * 0.95, 0.45, zinc, zinc, Face.metal)
      const fx = x - (along ? a * 0.3 : 0),
        fz = z - (along ? 0 : b * 0.3)
      ground(fx, fz, 0.9, 0.9)
      block(fx, fz, 0.9, 0.9, 0.8, zinc, pale, Face.unit)
    } else if (k < 0.48) {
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
    } else if (k < 0.56) {
      // a pitched rooflight on its curb
      const A = a * 0.42,
        B = Math.min(b, 1.5) * 0.45,
        e = y + 0.34,
        r = y + 0.34 + B * 0.7
      m.paint(pale, Face.plain).walls(rect(x, z, A * 2, B * 2), y, rect(x, z, A * 2, B * 2), e)
      m.paint(tint('#3b525e'), Face.solar)
      m.poly([
        [x + A, e, z - B],
        [x - A, e, z - B],
        [x - A, r, z],
        [x + A, r, z],
      ])
      m.poly([
        [x - A, e, z + B],
        [x + A, e, z + B],
        [x + A, r, z],
        [x - A, r, z],
      ])
      m.paint(pale)
        .poly([
          [x + A, e, z + B],
          [x + A, e, z - B],
          [x + A, r, z],
        ])
        .poly([
          [x - A, e, z - B],
          [x - A, e, z + B],
          [x - A, r, z],
        ])
    } else if (k < 0.63) {
      // hatch and a pair of vent stacks
      block(x - 0.4, z, 0.9, 0.9, 0.3, zinc, tint('#5d605f'), Face.metal)
      for (const s of [0.45, 1]) block(x + s, z + s - 0.7, 0.28, 0.28, 0.65, zinc, tint('#222426'), Face.plain)
    } else if (k < 0.68) {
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
      m.paint(iron, Face.metal).beam([x, y, z], [x, y + 0.8, z], 0.14)
    } else if (k < 0.74) {
      // mushroom cowls on the soil stacks
      for (const s of [-0.3, 0.3]) {
        const px = x + s * (a - 0.5),
          pz = z + (rnd() - 0.5) * (b - 0.6),
          h = 0.3 + rnd() * 0.45
        m.paint(zinc, Face.metal).beam([px, y, pz], [px, y + h, pz], 0.2)
        m.cone(oval(px, pz, 0.25, 0.25, 5), y + h - 0.04, [px, y + h + 0.18, pz])
      }
    } else if (k < 0.8) {
      // pipes on their sleepers
      const along = rnd() < 0.5,
        run = (along ? bw : bd) * 0.48
      for (const s of [-0.22, 0.16])
        m.paint(tint(s < 0 ? '#a6a49a' : '#7b4c36'), Face.metal).beam(
          along ? [x - run, y + 0.24, z + s] : [x + s, y + 0.24, z - run],
          along ? [x + run, y + 0.24, z + s] : [x + s, y + 0.24, z + run],
          s < 0 ? 0.2 : 0.13,
        )
      m.paint(iron, Face.metal)
      m.box(x, z, along ? 0.16 : 0.75, along ? 0.75 : 0.16, y, y + 0.16)
    } else if (warm && k < 0.88) {
      if (rnd() < 0.55) {
        // washing on a line
        const h = a / 2
        m.paint(iron, Face.metal)
        for (const i of [-h, h]) m.beam([x + i, y, z], [x + i, y + 1.75, z], 0.07)
        m.beam([x - h, y + 1.72, z], [x + h, y + 1.72, z], 0.025)
        const linen = ['#e8e4da', '#b8432f', '#3d6f93', '#d9b15a', '#2f7a68']
        for (let i = 0, u = x - h + 0.12; i < 4; i++) {
          const wide = 0.24 + rnd() * 0.3,
            drop = 0.4 + rnd() * 0.55
          if (u + wide > x + h - 0.1) break
          m.paint(tint(linen[Math.floor(rnd() * linen.length)]), Face.cloth).poly([
            [u, y + 1.7 - drop, z + 0.03],
            [u + wide, y + 1.7 - drop, z - 0.02],
            [u + wide, y + 1.7, z],
            [u, y + 1.7, z],
          ])
          u += wide + 0.1
        }
      } else {
        // a solar water heater: the collector, and its tank along the top
        const h = Math.min(a, 1.6) / 2
        ground(x, z, h * 2, 1.1)
        m.paint(tint('#1b2a44'), Face.solar).poly([
          [x + h, y + 0.2, z + 0.55],
          [x - h, y + 0.2, z + 0.55],
          [x - h, y + 0.9, z - 0.3],
          [x + h, y + 0.9, z - 0.3],
        ])
        m.paint(tint('#c9cbc6'), Face.metal).beam([x - h, y + 1.08, z - 0.42], [x + h, y + 1.08, z - 0.42], 0.4)
        for (const i of [-h * 0.8, h * 0.8])
          m.paint(iron).beam([x + i, y, z - 0.42], [x + i, y + 0.95, z - 0.42], 0.09)
      }
    } else if (green && k < 0.95) {
      if (rnd() < 0.62) {
        const s = Math.min(a, b, 1.6)
        ground(x, z, s, s)
        block(x, z, s, s, 0.45, tint('#7d6450'), tint('#3c3024'), Face.plain)
        const leaf = city === 'caldera' ? '#4f6a36' : '#3c6634'
        shrub(m, x, y + 0.35, z, 0.55 + rnd() * 0.45, tint(leaf))
      } else {
        // a table under a sunshade
        const shade = ['#b9432f', '#2d6a68', '#d9d2bf', '#d69a2d'][Math.floor(rnd() * 4)],
          r = Math.min(a, b) * 0.46
        ground(x, z, r * 1.2, r * 1.2, true)
        m.paint(tint('#6e4c31')).cyl(x, z, 0.4, y + 0.68, y + 0.75, 6)
        m.paint(iron, Face.metal).beam([x, y, z], [x, y + 2.3, z], 0.07)
        m.paint(tint(shade), Face.cloth).cone(oval(x, z, r, r, 8, rnd()), y + 1.95, [x, y + 2.45, z])
      }
    } else if (green) {
      // a shade frame on a terrace
      m.paint(tint('#b7a58a'))
      for (const i of [-a / 2, a / 2])
        for (const q of [-b / 2, b / 2]) m.beam([x + i, y, z + q], [x + i, y + 2.2, z + q], 0.14)
      for (let i = -a / 2; i <= a / 2 + 0.01; i += a / 3)
        m.beam([x + i, y + 2.25, z - b / 2 - 0.2], [x + i, y + 2.25, z + b / 2 + 0.2], 0.12)
    } else {
      // a big air handler and the trunk it breathes through
      const A = a * 0.82,
        B = b * 0.55
      ground(x, z, A, B)
      block(x, z, A, B, 0.85, pale, tint('#8d8a83'), Face.metal)
      if (rnd() < 0.4) block(x + A * 0.22, z + B * 0.5 + 0.2, 0.42, 0.4, 0.5, zinc, zinc, Face.metal)
    }
  }
  if (rnd() < 0.3) {
    const x = cx + (rnd() - 0.5) * (w - 1),
      z = cz + (rnd() - 0.5) * (d - 1),
      h = 3 + rnd() * 3
    m.paint(tint('#70757a'), Face.metal).beam([x, y, z], [x, y + h, z], 0.12, 0.05)
    m.beam([x - 0.42, y + h * 0.8, z], [x + 0.42, y + h * 0.8, z], 0.05)
    m.paint(accent, Face.lamp).box(x, z, 0.25, 0.25, y + 3, y + 3.25)
  }
}
