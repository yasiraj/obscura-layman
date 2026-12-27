/** Builds one prop as plain arrays: shapes with real rounded edges, soft shading in corners, and labels. */
import { spots, tiles } from './sheet'

export type Tile = (typeof tiles)[number]
export type Spot = keyof typeof spots
/** Surface: tile, tint (sRGB), roughness multiplier, metalness, how easily edges chip, texture metres per tile. */
export type Skin = {
  tile: number
  tint: [number, number, number]
  rough: number
  metal: number
  wear: number
  size: number
  glow: boolean
}
const sizes: Record<Tile, number> = {
  paint: 0.6,
  steel: 0.45,
  rust: 0.8,
  timber: 0.7,
  ply: 0.75,
  concrete: 1.1,
  plastic: 0.16,
  cloth: 0.22,
  vinyl: 0.28,
  carton: 0.4,
  veneer: 0.9,
  soil: 0.5,
  leaf: 1,
  webbing: 0.1,
}
export const skin = (
  tile: Tile,
  tint: string,
  rough = 0.6,
  metal = 0,
  wear = 0,
  size = sizes[tile],
  glow = false,
): Skin => {
  const n = parseInt(tint.slice(1), 16)
  return { tile: tiles.indexOf(tile), tint: [n >> 16, (n >> 8) & 255, n & 255], rough, metal, wear, size, glow }
}
/** The same surface in another tone: 1 is unchanged. */
export const shade = (s: Skin, k: number): Skin => ({
  ...s,
  tint: s.tint.map((v) => Math.max(0, Math.min(255, v * k))) as Skin['tint'],
})
export const lamp = (tint: string) => skin('plastic', tint, 0.4, 0, 0, 0.3, true)

export type Rng = {
  (): number
  range(a: number, b: number): number
  pick<X>(list: readonly X[]): X
  chance(p: number): boolean
}
export function makeRng(seed: number): Rng {
  let a = seed >>> 0
  const r = (() => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }) as Rng
  r.range = (lo, hi) => lo + (hi - lo) * r()
  r.pick = (list) => list[Math.floor(r() * list.length)]
  r.chance = (p) => r() < p
  return r
}

type V3 = [number, number, number]
type Turn = [number, number, number]
/** Rotation (XYZ order, as in Three) and translation. */
type Frame = Float64Array
const frame = (x = 0, y = 0, z = 0, [rx, ry, rz]: Turn = [0, 0, 0]): Frame => {
  const a = Math.cos(rx),
    b = Math.sin(rx),
    c = Math.cos(ry),
    d = Math.sin(ry),
    e = Math.cos(rz),
    f = Math.sin(rz)
  return Float64Array.of(
    c * e,
    -c * f,
    d,
    x,
    a * f + b * e * d,
    a * e - b * f * d,
    -b * c,
    y,
    b * f - a * e * d,
    b * e + a * f * d,
    a * c,
    z,
  )
}
const times = (m: Frame, n: Frame): Frame => {
  const o = new Float64Array(12)
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 4; c++)
      o[r * 4 + c] =
        m[r * 4] * n[c] + m[r * 4 + 1] * n[4 + c] + m[r * 4 + 2] * n[8 + c] + (c === 3 ? m[r * 4 + 3] : 0)
  return o
}

/** Growing vertex store. Position 3, normal 3, uv 2, then bytes: tint 3 + shade, tile, rough, metal, wear. */
export class Mesh {
  pos: number[] = []
  nor: number[] = []
  uv: number[] = []
  tint: number[] = []
  data: number[] = []
  idx: number[] = []
  get count() {
    return this.pos.length / 3
  }
}

export type BoxOptions = { r?: number; turn?: Turn; grain?: 'x' | 'y' | 'z'; skip?: string }
export type LatheOptions = { turn?: Turn; seg?: number; arc?: number; from?: number }

export class Kit {
  solid = new Mesh()
  marks = new Mesh()
  private at: Frame = frame()
  private spin = 0
  constructor(public rng: Rng) {}

  /** Everything drawn inside `make` sits in a frame moved and turned from the present one. */
  within(x: number, y: number, z: number, turn: Turn, make: () => void) {
    const old = this.at
    this.at = times(old, frame(x, y, z, turn))
    make()
    this.at = old
  }

  private vertex(m: Mesh, p: V3, n: V3, u: number, v: number, s: Skin, dark = 255) {
    const a = this.at
    m.pos.push(
      a[0] * p[0] + a[1] * p[1] + a[2] * p[2] + a[3],
      a[4] * p[0] + a[5] * p[1] + a[6] * p[2] + a[7],
      a[8] * p[0] + a[9] * p[1] + a[10] * p[2] + a[11],
    )
    m.nor.push(
      a[0] * n[0] + a[1] * n[1] + a[2] * n[2],
      a[4] * n[0] + a[5] * n[1] + a[6] * n[2],
      a[8] * n[0] + a[9] * n[1] + a[10] * n[2],
    )
    m.uv.push(u, v)
    m.tint.push(s.tint[0], s.tint[1], s.tint[2], dark)
    m.data.push(
      s.tile + (s.glow ? 64 : 0),
      Math.min(255, s.rough * 255),
      Math.min(255, s.metal * 255),
      Math.min(255, s.wear * 255),
    )
    return m.count - 1
  }

  /** Each part starts somewhere else on its tile, so neighbours never match. */
  private offset(): [number, number] {
    this.spin++
    return [(this.spin * 0.754877) % 1, (this.spin * 0.56984) % 1]
  }

  /** Box centred on x, z with its base at y. `r` rounds the edges and is where wear shows. */
  box(s: Skin, x: number, y: number, z: number, w: number, h: number, d: number, o: BoxOptions = {}) {
    const old = this.at
    this.at = times(old, frame(x, y + h / 2, z, o.turn))
    const half: V3 = [w / 2, h / 2, d / 2]
    const thin = Math.min(w, h, d)
    const r = thin < 0.0095 ? 0 : Math.min(o.r ?? 0.004, thin * 0.45)
    const long = o.grain ? 'xyz'.indexOf(o.grain) : w >= h && w >= d ? 0 : h >= d ? 1 : 2
    const [ou, ov] = this.offset()
    const m = this.solid
    const ids: number[][][] = []
    const skip = o.skip ?? ''
    for (let axis = 0; axis < 3; axis++) {
      ids[axis] = []
      const b = (axis + 1) % 3,
        c = (axis + 2) % 3
      // The texture's long direction follows the part's grain.
      const [ua, va] = long === c ? [c, b] : [b, c]
      for (const side of [0, 1]) {
        const sign = side ? 1 : -1
        const row: number[] = []
        for (let k = 0; k < 4; k++) {
          const p: V3 = [0, 0, 0]
          p[axis] = sign * half[axis]
          p[b] = (k & 1 ? 1 : -1) * (half[b] - r)
          p[c] = (k & 2 ? 1 : -1) * (half[c] - r)
          const n: V3 = [0, 0, 0]
          n[axis] = sign
          row.push(
            this.vertex(m, p, n, p[ua] / s.size + ou + axis * 0.37, p[va] / s.size + ov + side * 0.41, s),
          )
        }
        ids[axis][side] = row
        if (skip.includes('xXyYzZ'[axis * 2 + side])) continue
        const [i, j, k, l] = row
        if (side) m.idx.push(i, j, l, i, l, k)
        else m.idx.push(i, l, j, i, k, l)
      }
    }
    if (r > 0.0004) {
      // Edges between two faces, then corners between three.
      for (let axis = 0; axis < 3; axis++) {
        const b = (axis + 1) % 3
        for (const sa of [0, 1])
          for (const sb of [0, 1]) {
            const a0 = ids[axis][sa][sb],
              a1 = ids[axis][sa][sb + 2],
              b0 = ids[b][sb][sa * 2],
              b1 = ids[b][sb][sa * 2 + 1]
            if (sa === sb) m.idx.push(a0, b0, b1, a0, b1, a1)
            else m.idx.push(a0, b1, b0, a0, a1, b1)
          }
      }
      for (let k = 0; k < 8; k++) {
        const sx = k & 1,
          sy = (k >> 1) & 1,
          sz = (k >> 2) & 1
        const i = ids[0][sx][sy + sz * 2],
          j = ids[1][sy][sz + sx * 2],
          l = ids[2][sz][sx + sy * 2]
        if ((sx + sy + sz) % 2) m.idx.push(i, j, l)
        else m.idx.push(i, l, j)
      }
    }
    this.at = old
  }

  /**
   * Board, door or panel seen only from the front: base at y, front face at z. `deep` adds its side walls,
   * otherwise only the rounded front is built.
   */
  plate(
    s: Skin,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    o: { r?: number; deep?: number; turn?: number; grain?: 'x' | 'y' } = {},
  ) {
    const old = this.at
    this.at = times(old, frame(x, y + h / 2, z, [0, 0, o.turn ?? 0]))
    const m = this.solid
    const r = Math.min(o.r ?? 0.003, w * 0.45, h * 0.45)
    const [ou, ov] = this.offset()
    const long = o.grain ? o.grain === 'x' : w >= h
    const put = (px: number, py: number, pz: number, n: V3) => {
      const [a, b] = long
        ? [px - (n[0] ? pz : 0), py - (n[1] ? pz : 0)]
        : [py - (n[1] ? pz : 0), px - (n[0] ? pz : 0)]
      return this.vertex(m, [px, py, pz], n, a / s.size + ou, b / s.size + ov, s)
    }
    const cx = w / 2,
      cy = h / 2
    const corner = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]
    const face = corner.map(([a, b]) => put(a * (cx - r), b * (cy - r), 0, [0, 0, 1]))
    m.idx.push(face[0], face[1], face[2], face[0], face[2], face[3])
    const sides: V3[] = [
      [0, -1, 0],
      [1, 0, 0],
      [0, 1, 0],
      [-1, 0, 0],
    ]
    const outer = sides.map((n, i) => {
      const at = (c: number[], pz: number) =>
        put(n[0] ? n[0] * cx : c[0] * (cx - r), n[1] ? n[1] * cy : c[1] * (cy - r), pz, n)
      const a = corner[i],
        b = corner[(i + 1) % 4]
      const e = [at(a, -r), at(b, -r)]
      m.idx.push(e[0], e[1], face[(i + 1) % 4], e[0], face[(i + 1) % 4], face[i])
      if (o.deep) {
        const f = [at(a, -o.deep), at(b, -o.deep)]
        m.idx.push(f[0], f[1], e[1], f[0], e[1], e[0])
      }
      return e
    })
    for (let i = 0; i < 4; i++) m.idx.push(outer[(i + 3) % 4][1], outer[i][0], face[i])
    this.at = old
  }

  /** Turned shape about Y. Profile runs bottom to top as [radius, y]; bends sharper than ~35° stay crisp. */
  lathe(
    s: Skin,
    x: number,
    y: number,
    z: number,
    profile: readonly (readonly [number, number])[],
    o: LatheOptions = {},
  ) {
    const seg = o.seg ?? 16
    const arc = o.arc ?? Math.PI * 2
    const old = this.at
    this.at = times(old, frame(x, y, z, o.turn))
    const [ou, ov] = this.offset()
    const m = this.solid
    const wide = Math.max(...profile.map((p) => p[0]))
    const round = Math.max(1, Math.round((wide * arc) / s.size)) * (arc > 6.28 ? 1 : 1)
    const slopes = profile.slice(1).map(([r, h], i) => {
      const dr = r - profile[i][0],
        dh = h - profile[i][1],
        l = Math.hypot(dr, dh) || 1
      return [dh / l, -dr / l] as const
    })
    let run = 0
    let below: number[] | null = null
    profile.forEach(([r, h], i) => {
      if (i) run += Math.hypot(r - profile[i - 1][0], h - profile[i - 1][1])
      const a = slopes[i - 1],
        b = slopes[i]
      const soft = a && b && a[0] * b[0] + a[1] * b[1] > 0.8
      const ring = (n: readonly [number, number]) => {
        const out: number[] = []
        for (let k = 0; k <= seg; k++) {
          const t = (o.from ?? 0) + (k / seg) * arc
          const cs = Math.cos(t),
            sn = Math.sin(t)
          out.push(
            this.vertex(
              m,
              [cs * r, h, sn * r],
              [cs * n[0], n[1], sn * n[0]],
              (k / seg) * round + ou,
              run / s.size + ov,
              s,
            ),
          )
        }
        return out
      }
      const mid = (): [number, number] => {
        const n0 = a[0] + b[0],
          n1 = a[1] + b[1],
          l = Math.hypot(n0, n1)
        return [n0 / l, n1 / l]
      }
      const top = a ? ring(soft ? mid() : a) : null
      if (top && below)
        for (let k = 0; k < seg; k++) {
          if (profile[i - 1][0] > 1e-5) m.idx.push(below[k], top[k], below[k + 1])
          if (r > 1e-5) m.idx.push(below[k + 1], top[k], top[k + 1])
        }
      below = b ? (soft ? top : ring(b)) : null
    })
    this.at = old
  }

  /** Closed cylinder with rounded rims, standing on y (or turned about its centre line's base). */
  can(
    s: Skin,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    o: LatheOptions & { rim?: number; top?: number } = {},
  ) {
    const t = o.top ?? r
    // Small ones lose the rounded rim, which nobody can see, and the hidden end.
    if (r < 0.03 && (o.rim ?? 0) < 0.003)
      return this.lathe(
        s,
        x,
        y,
        z,
        [
          [r, 0],
          [t, h],
          [0, h],
        ],
        o,
      )
    const e = Math.min(o.rim ?? 0.004, r * 0.4, h * 0.4)
    this.lathe(
      s,
      x,
      y,
      z,
      [
        ...(o.turn
          ? ([
              [0, 0],
              [r - e, 0],
            ] as const)
          : []),
        [r, e],
        [t, h - e],
        [t - e, h],
        [0, h],
      ],
      o,
    )
  }

  /** Round bar, hose or cable along a path. `soft` curves it through the points. */
  tube(s: Skin, path: readonly V3[], r: number, seg = 6, soft = 0) {
    let pts = path as V3[]
    if (soft) {
      const out: V3[] = []
      for (let i = 0; i < path.length - 1; i++) {
        const a = path[Math.max(0, i - 1)],
          b = path[i],
          c = path[i + 1],
          d = path[Math.min(path.length - 1, i + 2)]
        for (let k = 0; k < soft; k++) {
          const t = k / soft
          out.push(
            [0, 1, 2].map(
              (q) =>
                0.5 *
                (2 * b[q] +
                  (c[q] - a[q]) * t +
                  (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t +
                  (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t),
            ) as V3,
          )
        }
      }
      out.push(path[path.length - 1])
      pts = out
    }
    const m = this.solid
    const [ou, ov] = this.offset()
    const unit = (v: V3): V3 => {
      const l = Math.hypot(...v) || 1
      return [v[0] / l, v[1] / l, v[2] / l]
    }
    const cross = (a: V3, b: V3): V3 => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ]
    const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
    let side: V3 | null = null
    let run = 0
    const around = Math.max(1, Math.round((r * 6.28) / s.size))
    let last: number[] = []
    pts.forEach((p, i) => {
      const before = unit(sub(p, pts[Math.max(0, i - 1)])),
        after = unit(sub(pts[Math.min(pts.length - 1, i + 1)], p))
      const dir = unit([before[0] + after[0], before[1] + after[1], before[2] + after[2]])
      if (i) run += Math.hypot(...sub(p, pts[i - 1]))
      if (!side) side = unit(cross(Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], dir))
      const up = unit(cross(dir, side))
      side = unit(cross(up, dir))
      // Keep the bar's width through a mitred bend.
      const cosHalf =
        i && i < pts.length - 1
          ? Math.max(0.5, before[0] * dir[0] + before[1] * dir[1] + before[2] * dir[2])
          : 1
      const ring: number[] = []
      for (let k = 0; k <= seg; k++) {
        const t = (k / seg) * Math.PI * 2
        const c = Math.cos(t),
          q = Math.sin(t)
        const n: V3 = [side[0] * c + up[0] * q, side[1] * c + up[1] * q, side[2] * c + up[2] * q]
        const wide = cosHalf < 0.98 ? r * (1 + (1 / cosHalf - 1) * 0.6) : r
        ring.push(
          this.vertex(
            m,
            [p[0] + n[0] * wide, p[1] + n[1] * wide, p[2] + n[2] * wide],
            n,
            run / s.size + ou,
            (k / seg) * around + ov,
            s,
          ),
        )
      }
      if (i)
        for (let k = 0; k < seg; k++)
          m.idx.push(last[k], last[k + 1], ring[k], last[k + 1], ring[k + 1], ring[k])
      if (i === 0 || i === pts.length - 1) {
        const n: V3 = i ? dir : [-dir[0], -dir[1], -dir[2]]
        const cap = ring.slice(0, seg).map((id) => {
          const local: V3 = [0, 0, 0]
          const t = (ring.indexOf(id) / seg) * Math.PI * 2
          for (let q = 0; q < 3; q++) local[q] = p[q] + (side![q] * Math.cos(t) + up[q] * Math.sin(t)) * r
          return this.vertex(m, local, n, Math.cos(t) * 0.1 + ou, Math.sin(t) * 0.1 + ov, s)
        })
        for (let k = 1; k < seg - 1; k++)
          if (i) m.idx.push(cap[0], cap[k], cap[k + 1])
          else m.idx.push(cap[0], cap[k + 1], cap[k])
      }
      last = ring
    })
  }

  /**
   * Smooth sheet over a grid of points; normals come from the grid itself. `flip` faces it the other way.
   * `hard` columns or rows are given twice by the caller where a crease is wanted.
   */
  sheet(
    s: Skin,
    nu: number,
    nv: number,
    point: (u: number, v: number) => V3,
    flip = false,
    uv?: (i: number, j: number) => [number, number],
  ) {
    const m = this.solid
    const [ou, ov] = this.offset()
    const p: V3[] = []
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) p.push(point(i / nu, j / nv))
    const n = p.map(() => [0, 0, 0] as V3)
    const at = (i: number, j: number) => j * (nu + 1) + i
    const faces: number[] = []
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]
        for (const t of [
          [q[0], q[1], q[2]],
          [q[0], q[2], q[3]],
        ]) {
          if (flip) t.reverse()
          const [a, b, c] = t.map((k) => p[k])
          const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
            v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
          const f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
          if (Math.hypot(...f) < 1e-10) continue
          for (const k of t) for (let q2 = 0; q2 < 3; q2++) n[k][q2] += f[q2]
          faces.push(...t)
        }
      }
    // Points that meet share a normal, which closes seams and poles.
    const meet = new Map<string, number[]>()
    p.forEach((a, i) => {
      const key = a.map((v) => Math.round(v * 5000)).join()
      const list = meet.get(key)
      if (list) list.push(i)
      else meet.set(key, [i])
    })
    for (const list of meet.values())
      if (list.length > 1) {
        const sum: V3 = [0, 0, 0]
        for (const i of list) for (let q = 0; q < 3; q++) sum[q] += n[i][q]
        for (const i of list) n[i] = [...sum]
      }
    const start = m.count
    const wide = Array<number>(p.length).fill(0),
      high = Array<number>(p.length).fill(0)
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const k = at(i, j)
        const gap = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
        // Distances come from the middle row and column so the pattern stays straight.
        const row = Math.round(nv / 2),
          col = Math.round(nu / 2)
        if (i) wide[k] = wide[k - 1] + gap(p[at(i, row)], p[at(i - 1, row)])
        if (j) high[k] = high[k - nu - 1] + gap(p[at(col, j)], p[at(col, j - 1)])
        const l = Math.hypot(...n[k]) || 1
        const [u, v] = uv ? uv(i / nu, j / nv) : [wide[k] / s.size + ou, high[k] / s.size + ov]
        this.vertex(m, p[k], [n[k][0] / l, n[k][1] / l, n[k][2] / l], u, v, s)
      }
    for (const f of faces) m.idx.push(start + f)
  }

  /** Stuffed block: cushions, sacks, pillows, bags. `puff` 0 is a box, 1 is an egg. */
  cushion(
    s: Skin,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    o: {
      puff?: number
      turn?: Turn
      n?: number
      crumple?: number
      sag?: number
      piping?: Skin
      only?: string
    } = {},
  ) {
    const n = o.n ?? 6
    const e = 2 + (1 - (o.puff ?? 0.4)) * 7
    const old = this.at
    this.at = times(old, frame(x, y + h / 2, z, o.turn))
    const [pa, pb, pc] = [this.rng() * 9, this.rng() * 9, this.rng() * 9]
    const crumple = o.crumple ?? 0
    // A square grid wrapped over each of six sides, pulled onto a rounded block.
    const faces: [V3, V3, V3][] = [
      [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      [
        [-1, 0, 0],
        [0, 1, 0],
        [0, 0, -1],
      ],
      [
        [0, 0, -1],
        [0, 1, 0],
        [1, 0, 0],
      ],
      [
        [0, 0, 1],
        [0, 1, 0],
        [-1, 0, 0],
      ],
      [
        [1, 0, 0],
        [0, 0, -1],
        [0, 1, 0],
      ],
      [
        [1, 0, 0],
        [0, 0, 1],
        [0, -1, 0],
      ],
    ]
    const warp = (t: number) => Math.sin(((t * 2 - 1) * Math.PI) / 4) / Math.SQRT1_2
    const place = (q: V3): V3 => {
      const l = (Math.abs(q[0]) ** e + Math.abs(q[1]) ** e + Math.abs(q[2]) ** e) ** (1 / e)
      const g: V3 = [q[0] / l, q[1] / l, q[2] / l]
      let k = 1
      if (crumple)
        k -=
          crumple *
          (0.5 +
            0.25 * Math.sin(g[0] * 5 + pa + g[2] * 3) +
            0.25 * Math.sin(g[1] * 7 + pb + g[0] * 4) * Math.cos(g[2] * 6 + pc))
      const lift = o.sag && g[1] > 0 ? 1 - o.sag * Math.max(0, 1 - (g[0] ** 2 + g[2] ** 2) * 1.1) : 1
      return [(g[0] * k * w) / 2, (g[1] * k * lift * h) / 2, (g[2] * k * d) / 2]
    }
    const keep = o.only ?? 'zZxXy'
    for (const [u, v, f] of faces.filter((_, i) => keep.includes('zZxXyY'[i])))
      this.sheet(s, n, n, (a, b) => {
        const p = warp(a),
          q = warp(b)
        return place([u[0] * p + v[0] * q + f[0], u[1] * p + v[1] * q + f[1], u[2] * p + v[2] * q + f[2]])
      })
    if (o.piping) {
      const swell = (q: V3): V3 => place(q).map((v) => v * 1.014) as V3
      const loop: V3[] = []
      for (let k = 0; k <= 16; k++) {
        const t = (k / 16) * Math.PI * 2
        loop.push(
          swell(
            [Math.cos(t) * 1.4142, 0.72, Math.sin(t) * 1.4142].map((v, i) =>
              i === 1 ? v : Math.max(-1, Math.min(1, v)),
            ) as V3,
          ),
        )
      }
      this.tube(o.piping, loop, 0.006, 3)
    }
    this.at = old
  }

  /** Ease everything built since vertex `from` back inside the given width, height and depth. */
  squeeze(from: number, w: number, h: number, d: number) {
    const p = this.solid.pos
    const ease = (v: number, half: number) => {
      const t = Math.abs(v) / half
      return t < 0.72 ? v : Math.sign(v) * half * (0.72 + 0.28 * Math.tanh((t - 0.72) / 0.28))
    }
    for (let i = from * 3; i < p.length; i += 3) {
      p[i] = ease(p[i], w / 2)
      p[i + 1] = ease(p[i + 1], h)
      p[i + 2] = ease(p[i + 2], d / 2)
    }
  }

  /** One curved leaf, both sides, from its stalk outward. */
  leaf(
    s: Skin,
    x: number,
    y: number,
    z: number,
    long: number,
    wide: number,
    turn: number,
    rise: number,
    droop: number,
    fold = 0.25,
    n = 4,
  ) {
    const old = this.at
    this.at = times(old, frame(x, y, z, [0, turn, 0]))
    const spine: [number, number][] = [[0, 0]]
    for (let i = 1; i <= n; i++) {
      const a = rise - droop * ((i - 0.5) / n)
      spine.push([spine[i - 1][0] + (Math.cos(a) * long) / n, spine[i - 1][1] + (Math.sin(a) * long) / n])
    }
    const point = (u: number, v: number): V3 => {
      const [px, py] = spine[Math.round(u * n)]
      const half = wide * 0.5 * Math.max(0, Math.sin(Math.PI * u ** 0.75)) ** 0.8
      const q = v * 2 - 1
      return [px, py + Math.abs(q) * half * fold, q * half]
    }
    // The texture covers the leaf from edge to edge.
    const uv = (i: number, j: number): [number, number] => [
      i,
      0.5 + (j - 0.5) * 0.94 * Math.max(0.05, Math.sin(Math.PI * i ** 0.75)),
    ]
    this.sheet(s, n, 2, point, true, uv)
    this.sheet(shade(s, 1.12), n, 2, point, false, uv)
    this.at = old
  }

  /** Flat label centred at a point, facing +Z before `turn`. `glow` makes it a lit screen; `lift` is its gap. */
  mark(
    name: Spot,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    o: {
      turn?: Turn
      tint?: string
      rough?: number
      alpha?: number
      glow?: number
      metal?: number
      part?: [number, number, number, number]
      lift?: number
    } = {},
  ) {
    const old = this.at
    this.at = times(old, frame(x, y, z, o.turn))
    const s = skin('paint', o.tint ?? '#ffffff', o.rough ?? 0.6, o.metal ?? 0, o.glow ?? 0)
    const [a, b, c, d] = o.part ?? [0, 0, 1, 1]
    const [sx, sy, sw, sh] = spots[name]
    const m = this.marks
    const lift = o.lift ?? 0.0012
    const at = (px: number, py: number, u: number, v: number) =>
      this.vertex(
        m,
        [px, py, lift],
        [0, 0, 1],
        (sx + 0.5 + (sw - 1) * (a + (c - a) * u)) / 2048,
        (sy + 0.5 + (sh - 1) * (b + (d - b) * v)) / 1536,
        s,
        Math.round((o.alpha ?? 1) * 255),
      )
    const i = at(-w / 2, -h / 2, 0, 1)
    at(w / 2, -h / 2, 1, 1)
    at(w / 2, h / 2, 1, 0)
    at(-w / 2, h / 2, 0, 0)
    m.idx.push(i, i + 1, i + 2, i, i + 2, i + 3)
    this.at = old
  }
  /** Label wrapped part of the way around an upright cylinder; `mid` is the angle from +X toward +Z. */
  wrap(
    name: Spot,
    x: number,
    y: number,
    z: number,
    r: number,
    w: number,
    h: number,
    mid = Math.PI / 2,
    o: { tint?: string; alpha?: number; rough?: number } = {},
  ) {
    const n = 5
    const step = w / r / n
    for (let i = 0; i < n; i++) {
      const t = mid + (n / 2 - i - 0.5) * step
      const chord = 2 * r * Math.sin(step / 2) + 0.0004
      this.mark(name, x + Math.cos(t) * r, y, z + Math.sin(t) * r, chord, h, {
        ...o,
        turn: [0, Math.PI / 2 - t, 0],
        part: [i / n, 0, (i + 1) / n, 1],
        lift: 0.002,
      })
    }
  }
  /** Tinted glazing: a four-cornered pane, corners anticlockwise seen from outside. */
  glass(a: V3, b: V3, c: V3, d: V3, tint = '#0c1214', alpha = 0.6) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const l = Math.hypot(...n)
    const s = skin('paint', tint, 0.05)
    const [sx, sy] = spots.white
    const first = this.marks.count
    for (const p of [a, b, c, d])
      this.vertex(
        this.marks,
        p,
        [n[0] / l, n[1] / l, n[2] / l],
        (sx + 16) / 2048,
        (sy + 16) / 1536,
        s,
        Math.round(alpha * 255),
      )
    this.marks.idx.push(first, first + 1, first + 2, first, first + 2, first + 3)
  }

  // Small fittings used everywhere
  bolt(s: Skin, x: number, y: number, z: number, r = 0.008, up = false) {
    const hex =
      '#' +
      s.tint
        .map((v) =>
          Math.round(Math.min(255, v * 1.5))
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
    this.mark('bolt', x, y, z, r * 2.6, r * 2.6, {
      turn: up ? [-Math.PI / 2, 0, 0] : [0, 0, 0],
      tint: hex,
      rough: 0.5,
      metal: 0.4,
    })
  }
  /** Bent bar handle on a +Z face, `w` wide, standing `out` from it. */
  handle(s: Skin, x: number, y: number, z: number, w: number, out: number, r = 0.006, turn: Turn = [0, 0, 0]) {
    this.within(x, y, z, turn, () =>
      this.tube(
        s,
        [
          [-w / 2, 0, 0],
          [-w / 2, 0, out * 0.7],
          [-w / 2 + out * 0.3, 0, out],
          [w / 2 - out * 0.3, 0, out],
          [w / 2, 0, out * 0.7],
          [w / 2, 0, 0],
        ],
        r,
        6,
      ),
    )
  }
  /** Slatted vent on a +Z face. */
  louvre(s: Skin, x: number, y: number, z: number, w: number, h: number, n: number, deep = 0.012) {
    this.box(shade(s, 0.25), x, y - h / 2, z, w, h, 0.002, { r: 0 })
    for (let i = 0; i < n; i++)
      this.box(s, x, y - h / 2 + ((i + 0.5) / n) * h - 0.002, z + deep / 2, w, 0.003, h / n, {
        r: 0.001,
        turn: [0.75, 0, 0],
        grain: 'x',
      })
    for (const q of [-1, 1]) this.box(s, x + (q * w) / 2, y - h / 2, z + deep / 2, 0.012, h, deep, { r: 0.002 })
    for (const q of [-1, 1])
      this.box(s, x, y + (q * h) / 2 - 0.006, z + deep / 2, w + 0.012, 0.012, deep, { r: 0.002 })
  }
  castor(x: number, z: number, r: number, turn = 0) {
    this.within(x, 0, z, [0, turn, 0], () => {
      this.can(skins.rubber, -r * 0.3, r, 0, r, r * 0.6, { seg: 10, turn: [0, 0, -Math.PI / 2], rim: r * 0.16 })
      this.can(skins.zinc, -r * 0.33, r, 0, r * 0.45, r * 0.66, { seg: 8, turn: [0, 0, -Math.PI / 2] })
      for (const q of [-1, 1])
        this.box(skins.zinc, q * r * 0.42, r * 0.85, r * 0.2, 0.004, r * 1.45, r * 0.8, { r: 0.001 })
      this.box(skins.zinc, 0, r * 2.2, r * 0.2, r * 1.1, 0.006, r * 1.1, { r: 0.001 })
    })
  }
}

export const skins = {
  zinc: skin('steel', '#a2a5a3', 0.75, 0.75, 0.15),
  dark: skin('steel', '#3b3d3e', 0.8, 0.55, 0.45),
  chrome: skin('steel', '#c8cac8', 0.32, 0.9, 0.05),
  black: skin('plastic', '#1c1d1e', 0.95, 0, 0.12),
  grey: skin('plastic', '#5a5c5b', 0.9, 0, 0.12),
  bone: skin('plastic', '#aaa695', 0.9, 0, 0.1),
  rubber: skin('plastic', '#17181a', 1.35, 0, 0.05),
  ply: skin('ply', '#94795a', 1.05, 0, 0.3),
  pine: skin('ply', '#94805f', 1.15, 0, 0.35),
  old: skin('timber', '#7d7466', 1.05, 0, 0.35),
  card: skin('carton', '#927657', 1, 0, 0.2),
  paper: skin('carton', '#cbc6b8', 0.95, 0, 0, 1.2),
  ground: skin('concrete', '#85827a', 1, 0, 0.35),
}
