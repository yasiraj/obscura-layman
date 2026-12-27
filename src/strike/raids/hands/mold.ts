/** Hard-surface builder: bevelled slabs and turned parts, each with a matching distance field for shading and grip. */
import * as T from 'three'
import { type Mark } from './surface'

export type Paint = { c: number; layer: number; rough: number; metal: number; wear: number }
export type P2 = [number, number]
export type Place = { at?: [number, number, number]; rot?: [number, number, number] }
export type Field = (p: T.Vector3) => number
type Solid = {
  inverse: T.Matrix4
  loops: P2[][]
  half: number
  round: boolean
  box: [number, number] | null
  x: number
  y: number
  z: number
  r: number
}

const color = new T.Color(),
  q = new T.Quaternion(),
  e = new T.Euler(),
  one = new T.Vector3(1, 1, 1),
  probe = new T.Vector3()
export const matrix = ({ at = [0, 0, 0], rot = [0, 0, 0] }: Place) =>
  new T.Matrix4().compose(new T.Vector3(...at), q.setFromEuler(e.set(...rot)), one)

const area = (p: P2[]) =>
  p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * a[1], 0)
const wind = (p: P2[], ccw: boolean) => (area(p) > 0 === ccw ? p : [...p].reverse())
const edgeNormal = (a: P2, b: P2): P2 => {
  const x = b[0] - a[0],
    y = b[1] - a[1],
    l = Math.hypot(x, y) || 1
  return [y / l, -x / l]
}
const inset = (p: P2[], by: number) =>
  p.map((v, i): P2 => {
    const a = edgeNormal(p[(i + p.length - 1) % p.length], v),
      b = edgeNormal(v, p[(i + 1) % p.length]),
      k = by / Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1])
    return [v[0] - (a[0] + b[0]) * k, v[1] - (a[1] + b[1]) * k]
  })
/** Rounded rectangle centred on x, y. */
export const pane = (w: number, h: number, r = 0, x = 0, y = 0, n = 3): P2[] => {
  if (!r)
    return [
      [x - w / 2, y - h / 2],
      [x + w / 2, y - h / 2],
      [x + w / 2, y + h / 2],
      [x - w / 2, y + h / 2],
    ]
  const out: P2[] = []
  for (let c = 0; c < 4; c++)
    for (let i = 0; i <= n; i++) {
      const a = Math.PI + (c + i / n) * (Math.PI / 2)
      out.push([
        x + (c === 1 || c === 2 ? 1 : -1) * (w / 2 - r) + Math.cos(a) * r,
        y + (c > 1 ? 1 : -1) * (h / 2 - r) + Math.sin(a) * r,
      ])
    }
  return out
}
const flatDistance = (loops: P2[][], x: number, y: number) => {
  let best = 1e9,
    inside = false
  for (const p of loops)
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const ax = p[j][0],
        ay = p[j][1],
        dx = p[i][0] - ax,
        dy = p[i][1] - ay,
        t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))),
        u = x - ax - dx * t,
        v = y - ay - dy * t
      best = Math.min(best, u * u + v * v)
      if (ay > y !== ay + dy > y && x < (dx * (y - ay)) / dy + ax) inside = !inside
    }
  return inside ? -Math.sqrt(best) : Math.sqrt(best)
}

export class Mold {
  private pos: number[] = []
  private nor: number[] = []
  private col: number[] = []
  private surf: number[] = []
  private solids: Solid[] = []
  /** Triangle ranges that are too fine to need splitting. */
  private whole: [number, number][] = []
  private decalPos: number[] = []
  private decalNor: number[] = []
  private decalUv: number[] = []
  private m = new T.Matrix4()
  private a = new T.Vector3()
  private b = new T.Vector3()
  private c = new T.Vector3()
  private n = new T.Vector3()
  private tri(
    a: number[],
    b: number[],
    c: number[],
    na: number[],
    nb: number[],
    nc: number[],
    paint: Paint,
    wear: number,
  ) {
    this.a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    this.b.set(c[0] - a[0], c[1] - a[1], c[2] - a[2])
    this.c.crossVectors(this.a, this.b)
    if (this.c.lengthSq() < 1e-18) return
    const flip =
      this.c.x * (na[0] + nb[0] + nc[0]) +
        this.c.y * (na[1] + nb[1] + nc[1]) +
        this.c.z * (na[2] + nb[2] + nc[2]) <
      0
    color.set(paint.c)
    for (const [p, n] of flip
      ? [
          [a, na],
          [c, nc],
          [b, nb],
        ]
      : [
          [a, na],
          [b, nb],
          [c, nc],
        ]) {
      this.a.set(p[0], p[1], p[2]).applyMatrix4(this.m)
      this.n.set(n[0], n[1], n[2]).transformDirection(this.m)
      this.pos.push(this.a.x, this.a.y, this.a.z)
      this.nor.push(this.n.x, this.n.y, this.n.z)
      this.col.push(color.r, color.g, color.b)
      this.surf.push(paint.layer, paint.rough, paint.metal, wear * paint.wear)
    }
  }
  private solid(loops: P2[][], half: number, round: boolean) {
    let r = 0
    for (const p of loops[0]) r = Math.max(r, Math.hypot(p[0], p[1]))
    const o = new T.Vector3().setFromMatrixPosition(this.m)
    const p = loops[0],
      box: [number, number] | null =
        !round &&
        p.length === 4 &&
        p.every((q) => Math.abs(q[0]) === Math.abs(p[0][0]) && Math.abs(q[1]) === Math.abs(p[0][1]))
          ? [Math.abs(p[0][0]), Math.abs(p[0][1])]
          : null
    this.solids.push({
      inverse: this.m.clone().invert(),
      loops,
      half,
      round,
      box,
      x: o.x,
      y: o.y,
      z: o.z,
      r: Math.hypot(r, round ? 0 : half),
    })
  }
  /** Outline in (z, y), pushed out along x. `bevel` is broken into `steps`; more than one step reads as rounded. */
  slab(
    outline: P2[],
    thick: number,
    paint: Paint,
    place: Place = {},
    bevel = 0.0009,
    steps = 1,
    holes: P2[][] = [],
    fine = false,
  ) {
    const from = this.pos.length / 3
    this.m.copy(matrix(place))
    const loops = [wind(outline, true), ...holes.map((h) => wind(h, false))],
      half = thick / 2
    // Small slots stay out of the field: their walls then shade as the recesses they are.
    this.solid(fine ? [loops[0]] : loops, half, false)
    const rings = Array.from({ length: steps + 1 }, (_, i) => {
      const a = (i / steps) * (Math.PI / 2)
      return steps === 1
        ? { o: i * bevel, x: half - (1 - i) * bevel, a: 0 }
        : { o: bevel * (1 - Math.cos(a)), x: half - bevel * (1 - Math.sin(a)), a }
    })
    const at = loops.map((l) => rings.map((r) => inset(l, r.o)))
    for (const s of [1, -1]) {
      loops.forEach((loop, L) => {
        for (let i = 0; i < loop.length; i++) {
          const j = (i + 1) % loop.length,
            n = edgeNormal(loop[i], loop[j])
          for (let k = 0; k < steps; k++) {
            const A = rings[k],
              B = rings[k + 1],
              p = at[L][k],
              r = at[L][k + 1],
              tilt = (a: number) => [Math.sin(a) * s, Math.cos(a) * n[1], Math.cos(a) * n[0]],
              na = steps === 1 ? tilt(Math.PI / 4) : tilt(A.a),
              nb = steps === 1 ? na : tilt(B.a),
              v = [
                [A.x * s, p[i][1], p[i][0]],
                [A.x * s, p[j][1], p[j][0]],
                [B.x * s, r[j][1], r[j][0]],
                [B.x * s, r[i][1], r[i][0]],
              ],
              w = steps === 1 ? 1 : 0.35
            this.tri(v[0], v[1], v[2], na, na, nb, paint, w)
            this.tri(v[0], v[2], v[3], na, nb, nb, paint, w)
          }
          if (s > 0) {
            const p = at[L][0],
              N = [0, n[1], n[0]],
              x = rings[0].x,
              v = [
                [-x, p[i][1], p[i][0]],
                [-x, p[j][1], p[j][0]],
                [x, p[j][1], p[j][0]],
                [x, p[i][1], p[i][0]],
              ]
            this.tri(v[0], v[1], v[2], N, N, N, paint, 0)
            this.tri(v[0], v[2], v[3], N, N, N, paint, 0)
          }
        }
      })
      const cap = at.map((l) => l[steps].map((p) => new T.Vector2(...p))),
        all = cap.flat(),
        N = [s, 0, 0]
      for (const [a, b, c] of T.ShapeUtils.triangulateShape(cap[0], cap.slice(1)))
        this.tri(
          [half * s, all[a].y, all[a].x],
          [half * s, all[b].y, all[b].x],
          [half * s, all[c].y, all[c].x],
          N,
          N,
          N,
          paint,
          0,
        )
    }
    if (fine) this.whole.push([from, this.pos.length / 3])
    return this
  }
  box(w: number, h: number, d: number, paint: Paint, place: Place = {}, bevel = 0.0008) {
    return this.slab(pane(d, h), w, paint, place, Math.min(bevel, w / 3, h / 3, d / 3))
  }
  /** Turned part: [radius, z] along the z axis. `closed` makes a hollow ring from a full loop. */
  turn(profile: P2[], paint: Paint, place: Place = {}, seg = 20, closed = false, start = 0) {
    this.m.copy(matrix(place))
    const loop = closed
      ? profile
      : [[0, profile[0][1]] as P2, ...profile, [0, profile[profile.length - 1][1]] as P2]
    this.solid([loop.map(([r, z]): P2 => [z, r])], 0, true)
    const ccw = area(loop) > 0
    for (let i = 0; i < loop.length - (closed ? 0 : 1); i++) {
      const a = loop[i],
        b = loop[(i + 1) % loop.length]
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-7) continue
      let n = edgeNormal(a, b)
      if (!ccw) n = [-n[0], -n[1]]
      const wear = Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.0022 && Math.abs(n[0] * n[1]) > 0.1 ? 1 : 0
      for (let k = 0; k < seg; k++) {
        const s = start + (k / seg) * Math.PI * 2,
          t = start + ((k + 1) / seg) * Math.PI * 2,
          p = (v: P2, w: number) => [Math.cos(w) * v[0], Math.sin(w) * v[0], v[1]],
          flat = seg < 9,
          m = (w: number) => [
            Math.cos(flat ? (s + t) / 2 : w) * n[0],
            Math.sin(flat ? (s + t) / 2 : w) * n[0],
            n[1],
          ]
        this.tri(p(a, s), p(b, s), p(b, t), m(s), m(s), m(t), paint, wear)
        this.tri(p(a, s), p(b, t), p(a, t), m(s), m(t), m(t), paint, wear)
      }
    }
    return this
  }
  /** A flat marking facing local +x (before `rot`), w along z and h along y. */
  mark(m: Mark, w: number, h: number, place: Place) {
    this.m.copy(matrix(place))
    for (const [u, v] of [
      [0, 0],
      [1, 1],
      [0, 1],
      [0, 0],
      [1, 0],
      [1, 1],
    ]) {
      this.a.set(0, (0.5 - v) * h, (0.5 - u) * w).applyMatrix4(this.m)
      this.n.set(1, 0, 0).transformDirection(this.m)
      this.decalPos.push(this.a.x, this.a.y, this.a.z)
      this.decalNor.push(this.n.x, this.n.y, this.n.z)
      this.decalUv.push(m.u + u * m.w, m.v + v * m.h)
    }
    return this
  }
  distance: Field = (p) => this.near(p.x, p.y, p.z, 1e9, this.solids)
  private near(x: number, y: number, z: number, best: number, solids: Solid[]) {
    for (const s of solids) {
      const dx = x - s.x,
        dy = y - s.y,
        dz = z - s.z,
        reach = best + s.r
      if (reach > 0 && dx * dx + dy * dy + dz * dz > reach * reach) continue
      const m = s.inverse.elements,
        lx = m[0] * x + m[4] * y + m[8] * z + m[12],
        ly = m[1] * x + m[5] * y + m[9] * z + m[13],
        lz = m[2] * x + m[6] * y + m[10] * z + m[14]
      if (s.round) best = Math.min(best, flatDistance(s.loops, lz, Math.hypot(lx, ly)))
      else {
        const b = Math.abs(lx) - s.half
        if (b > best) continue
        let a: number
        if (s.box) {
          const u = Math.abs(lz) - s.box[0],
            v = Math.abs(ly) - s.box[1]
          a = u > 0 || v > 0 ? Math.hypot(Math.max(u, 0), Math.max(v, 0)) : Math.max(u, v)
        } else a = flatDistance(s.loops, lz, ly)
        best = Math.min(best, Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0)))
      }
    }
    return best
  }
  /** Splits long edges so shading has somewhere to live, then bakes contact shade into the vertices. */
  build(others: Field[] = [], step = 0.017) {
    let { pos, nor, col, surf } = this
    const keep = [[], [], [], []] as number[][]
    if (this.whole.length) {
      const rest = [[], [], [], []] as number[][],
        all = [pos, nor, col, surf]
      let w = 0
      for (let i = 0; i < pos.length / 3; i++) {
        while (w < this.whole.length && i >= this.whole[w][1]) w++
        const to = w < this.whole.length && i >= this.whole[w][0] ? keep : rest
        all.forEach((from, k) => {
          const n = k < 3 ? 3 : 4
          for (let j = 0; j < n; j++) to[k].push(from[i * n + j])
        })
      }
      ;[pos, nor, col, surf] = rest
    }
    for (let pass = 0; pass < 14; pass++) {
      const P: number[] = [],
        N: number[] = [],
        C: number[] = [],
        S: number[] = []
      let split = false
      const put = (i: number, j: number) => {
        for (let k = 0; k < 3; k++)
          (P.push((pos[i * 3 + k] + pos[j * 3 + k]) / 2),
            N.push((nor[i * 3 + k] + nor[j * 3 + k]) / 2),
            C.push(col[i * 3 + k]))
        for (let k = 0; k < 4; k++) S.push((surf[i * 4 + k] + surf[j * 4 + k]) / 2)
      }
      for (let i = 0; i < pos.length / 3; i += 3) {
        let long = 0,
          at = -1
        for (let k = 0; k < 3; k++) {
          const a = (i + k) * 3,
            b = (i + ((k + 1) % 3)) * 3,
            d = Math.hypot(pos[a] - pos[b], pos[a + 1] - pos[b + 1], pos[a + 2] - pos[b + 2])
          if (d > long + 1e-9) ((long = d), (at = k))
        }
        const a = i + at,
          b = i + ((at + 1) % 3),
          c = i + ((at + 2) % 3)
        if (long > step) {
          split = true
          ;(put(a, a), put(a, b), put(c, c), put(a, b), put(b, b), put(c, c))
        } else (put(i, i), put(i + 1, i + 1), put(i + 2, i + 2))
      }
      pos = P
      nor = N
      col = C
      surf = S
      if (!split) break
    }
    for (let i = 0; i < nor.length; i += 3) {
      const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1
      for (let k = 0; k < 3; k++) nor[i + k] /= l
    }
    pos = pos.concat(keep[0])
    nor = nor.concat(keep[1])
    col = col.concat(keep[2])
    surf = surf.concat(keep[3])
    const shade = new Float32Array(pos.length / 3),
      seen = new Map<number, number>(),
      // Parts near each 4 cm block, so every sample only asks its neighbours.
      size = 0.04,
      blocks = new Map<number, Solid[]>(),
      nearby = (x: number, y: number, z: number) => {
        const i = Math.floor(x / size),
          j = Math.floor(y / size),
          k = Math.floor(z / size),
          key = (i + 50) * 10000 + (j + 50) * 100 + k + 50
        let list = blocks.get(key)
        if (!list) {
          const cx = (i + 0.5) * size,
            cy = (j + 0.5) * size,
            cz = (k + 0.5) * size,
            far = 0.026 + size * 0.87
          list = this.solids.filter((s) => {
            const r = far + s.r
            return (
              (cx - s.x) ** 2 + (cy - s.y) ** 2 + (cz - s.z) ** 2 < r * r &&
              this.near(cx, cy, cz, 1e9, [s]) < far
            )
          })
          blocks.set(key, list)
        }
        return list
      },
      cell = (x: number, by: number, n: number) => Math.round(x * by) + n
    for (let i = 0; i < shade.length; i++) {
      const p = i * 3,
        key =
          ((((cell(pos[p], 4e3, 2048) * 4096 + cell(pos[p + 1], 4e3, 2048)) * 4096 +
            cell(pos[p + 2], 4e3, 2600)) *
            7 +
            cell(nor[p], 3, 3)) *
            7 +
            cell(nor[p + 1], 3, 3)) *
            7 +
          cell(nor[p + 2], 3, 3)
      let v = seen.get(key)
      if (v === undefined) {
        let dark = 0
        for (const [h, w] of [
          [0.003, 0.38],
          [0.009, 0.5],
          [0.025, 0.5],
        ]) {
          probe.set(pos[p] + nor[p] * h, pos[p + 1] + nor[p + 1] * h, pos[p + 2] + nor[p + 2] * h)
          let d = this.near(probe.x, probe.y, probe.z, h, nearby(probe.x, probe.y, probe.z))
          for (const f of others) d = Math.min(d, f(probe))
          dark += w * Math.min(1, Math.max(0, 1 - d / h))
        }
        v = Math.max(0.12, 1 - dark)
        seen.set(key, v)
      }
      shade[i] = v
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3))
    g.setAttribute('surf', new T.Float32BufferAttribute(surf, 4))
    g.setAttribute('shade', new T.BufferAttribute(shade, 1))
    return g
  }
  decals() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.decalPos, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(this.decalNor, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(this.decalUv, 2))
    return g
  }
}
