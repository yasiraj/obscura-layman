/** Small solid-modelling kit. Everything ends up in one indexed geometry per craft. */
import * as T from 'three'
import { clamp, lerp } from '../util'
import type { P2, P3, Sheet, View } from './sheet'

export type Geo = T.BufferGeometry
/** 1 head, 2 tail, 3 steady marker, 4 jet heat, 5 left indicator style amber */
export type Lamp = 0 | 1 | 2 | 3 | 4 | 5
export interface Look {
  c?: string
  rough?: number
  metal?: number
  lamp?: Lamp
  /** takes the paint colour of the variant */
  tint?: boolean
  /** moving part index, see Part */
  part?: number
  /** second index for the mirrored copy */
  partR?: number
  crease?: number
  mirror?: boolean
  /** 'auto' projects from the blueprint views; a name uses that view; a function picks by local normal */
  view?: string | ((n: P3, p: P3) => string)
  /** project before the placement transform instead of after */
  local?: boolean
  /** stretch the named view over the bounding box of the shape, per face */
  fit?: string | [string, string, string]
}
export interface Part {
  at: P3
  axis?: P3
  /** rest matrix changes at damage 1 */
  bend?: P3
  shift?: P3
  /** disappears above this damage */
  lose?: number
}

export const table = (rows: number[][]) => (t: number) => {
  const n = rows.length
  if (t <= rows[0][0]) return rows[0].slice(1)
  if (t >= rows[n - 1][0]) return rows[n - 1].slice(1)
  let i = 0
  while (t > rows[i + 1][0]) i++
  const a = rows[i],
    b = rows[i + 1],
    h = b[0] - a[0],
    u = (t - a[0]) / h
  return a.slice(1).map((_, k) => {
    const j = k + 1
    const d = (b[j] - a[j]) / h
    const before = i ? (a[j] - rows[i - 1][j]) / (a[0] - rows[i - 1][0]) : d
    const after = i < n - 2 ? (rows[i + 2][j] - b[j]) / (rows[i + 2][0] - b[0]) : d
    // Monotone tangents: no overshoot, so flat panels stay flat.
    const tan = (x: number, y: number) => (x * y <= 0 ? 0 : (2 * x * y) / (x + y))
    const m0 = tan(before, d),
      m1 = tan(d, after)
    const u2 = u * u,
      u3 = u2 * u
    return (
      (2 * u3 - 3 * u2 + 1) * a[j] + (u3 - 2 * u2 + u) * h * m0 + (3 * u2 - 2 * u3) * b[j] + (u3 - u2) * h * m1
    )
  })
}
/** Evenly spaced samples between keys, `n` in total. */
export const steps = (a: number, b: number, n: number) =>
  Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n))

function geo(pos: number[], idx: number[]) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  return g
}
/** Flips triangles so that faces point away from the centroid. */
function outward(g: Geo) {
  const p = g.attributes.position.array,
    ix = g.index!.array
  const c = [0, 0, 0]
  for (let i = 0; i < p.length; i++) c[i % 3] += p[i] / (p.length / 3)
  let sum = 0
  for (let i = 0; i < ix.length; i += 3) {
    const [a, b, d] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3]
    const ux = p[b] - p[a],
      uy = p[b + 1] - p[a + 1],
      uz = p[b + 2] - p[a + 2]
    const vx = p[d] - p[a],
      vy = p[d + 1] - p[a + 1],
      vz = p[d + 2] - p[a + 2]
    sum +=
      (uy * vz - uz * vy) * (p[a] - c[0]) +
      (uz * vx - ux * vz) * (p[a + 1] - c[1]) +
      (ux * vy - uy * vx) * (p[a + 2] - c[2])
  }
  if (sum < 0) flip(g)
  return g
}
export function flip(g: Geo) {
  const ix = g.index!.array
  for (let i = 0; i < ix.length; i += 3) {
    const t = ix[i + 1]
    ix[i + 1] = ix[i + 2]
    ix[i + 2] = t
  }
  return g
}
/** Skin over matching rings of points. */
export function loft(
  rings: P3[][],
  o: { open?: boolean; capA?: boolean; capB?: boolean; keep?: boolean } = {},
) {
  const n = rings[0].length,
    pos: number[] = [],
    idx: number[] = []
  for (const r of rings) for (const p of r) pos.push(p[0], p[1], p[2])
  const m = o.open ? n - 1 : n
  for (let i = 0; i < rings.length - 1; i++)
    for (let j = 0; j < m; j++) {
      const a = i * n + j,
        b = i * n + ((j + 1) % n)
      idx.push(a, b, a + n, b, b + n, a + n)
    }
  const cap = (k: number, turn: boolean) => {
    const c = [0, 1, 2].map((a) => rings[k].reduce((s, p) => s + p[a], 0) / n)
    const at = pos.length / 3
    pos.push(...c)
    for (let j = 0; j < m; j++) {
      const a = k * n + j,
        b = k * n + ((j + 1) % n)
      if (turn) idx.push(at, b, a)
      else idx.push(at, a, b)
    }
  }
  if (o.capA !== false && !o.open) cap(0, true)
  if (o.capB !== false && !o.open) cap(rings.length - 1, false)
  const g = geo(pos, idx)
  return o.keep ? g : outward(g)
}
/** Superellipse in the XY plane at z. Upper and lower heights may differ. */
export function oval(
  z: number,
  x: number,
  y: number,
  w: number,
  top: number,
  bottom: number,
  n: number,
  seg: number,
  nl = n,
): P3[] {
  return Array.from({ length: seg }, (_, i) => {
    const a = (i / seg) * Math.PI * 2
    const c = Math.cos(a),
      s = Math.sin(a),
      e = 2 / (s >= 0 ? n : nl)
    return [
      x + w * Math.sign(c) * Math.abs(c) ** e,
      y + (s >= 0 ? top : bottom) * Math.sign(s) * Math.abs(s) ** e,
      z,
    ] as P3
  })
}
export function box(w: number, h: number, d: number, b = 0.02) {
  b = Math.min(b, w * 0.49, h * 0.49, d * 0.49)
  if (b <= 0) return bare(w, h, d)
  const ring = (z: number, k: number): P3[] => {
    const x = w / 2 - k,
      y = h / 2 - k,
      c = b - k * 0.5
    return [
      [x, -y + c, z],
      [x, y - c, z],
      [x - c, y, z],
      [-x + c, y, z],
      [-x, y - c, z],
      [-x, -y + c, z],
      [-x + c, -y, z],
      [x - c, -y, z],
    ]
  }
  return loft([ring(-d / 2, b * 0.75), ring(-d / 2 + b, 0), ring(d / 2 - b, 0), ring(d / 2, b * 0.75)])
}
export function bare(w: number, h: number, d: number) {
  const g = new T.BoxGeometry(w, h, d)
  g.deleteAttribute('uv')
  g.deleteAttribute('normal')
  return g
}
/** Turned solid along Z. profile = [z, radius][] from front to back. */
export function turned(profile: P2[], seg = 16, wave = 0, open = false): Geo {
  return loft(
    profile.map(([z, r]) =>
      Array.from({ length: seg }, (_, i) => {
        const a = (i / seg) * Math.PI * 2,
          q = Math.max(r, 1e-4) * (1 + (i % 2 ? wave : -wave))
        return [Math.cos(a) * q, Math.sin(a) * q, z] as P3
      }),
    ),
    { capA: profile[0][1] > 1e-3, capB: !open && profile[profile.length - 1][1] > 1e-3 },
  )
}
export function rod(a: P3, b: P3, r: number, seg = 6, r2 = r) {
  const A = new T.Vector3(...a),
    B = new T.Vector3(...b),
    L = A.distanceTo(B)
  const g = turned(
    [
      [0, r],
      [L, r2],
    ],
    seg,
  )
  const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), B.sub(A).normalize())
  g.applyQuaternion(q)
  g.translate(...a)
  return g
}
export function pipe(pts: P3[], r: number, seg = 6, round = false) {
  const curve = round ? new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p))) : null
  const use = curve ? curve.getPoints(pts.length * 3).map((p) => p.toArray() as P3) : pts
  const out: number[] = [],
    idx: number[] = []
  const dir = new T.Vector3(),
    side = new T.Vector3(),
    up = new T.Vector3()
  use.forEach((p, i) => {
    const a = use[Math.max(0, i - 1)],
      b = use[Math.min(use.length - 1, i + 1)]
    dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
    side.set(0, 1, 0)
    if (Math.abs(dir.y) > 0.9) side.set(1, 0, 0)
    up.crossVectors(dir, side).normalize()
    side.crossVectors(up, dir)
    for (let j = 0; j < seg; j++) {
      const t = (j / seg) * Math.PI * 2,
        c = Math.cos(t) * r,
        s = Math.sin(t) * r
      out.push(p[0] + side.x * c + up.x * s, p[1] + side.y * c + up.y * s, p[2] + side.z * c + up.z * s)
      if (i < use.length - 1) {
        const q = i * seg + j,
          k = i * seg + ((j + 1) % seg)
        idx.push(q, k, q + seg, k, k + seg, q + seg)
      }
    }
  })
  const g = geo(out, idx)
  return g
}
/** Flat outline in the (z, y) plane pushed out along x, bevelled. */
export function plate(pts: P2[], thick: number, bevel = 0) {
  const s = new T.Shape(pts.map((p) => new T.Vector2(p[0], p[1])))
  const g = new T.ExtrudeGeometry(s, {
    depth: thick - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 1,
    bevelOffset: -bevel,
  })
  g.translate(0, 0, -thick / 2 + bevel)
  g.rotateY(-Math.PI / 2) // shape x -> z, depth -> -x
  g.deleteAttribute('uv')
  g.deleteAttribute('normal')
  return g
}
export interface Station {
  x: number
  y: number
  /** leading edge z, chord, thickness ratio */
  z: number
  c: number
  t: number
  twist?: number
}
/** Aerofoil skin through stations along +X, covering the chord fraction from..to. */
export function wing(st: Station[], from = 0, to = 1, n = 7, camber = 0.012) {
  const half = (f: number, t: number) =>
    5 * t * (0.2969 * Math.sqrt(f) - 0.126 * f - 0.3516 * f * f + 0.2843 * f ** 3 - 0.1036 * f ** 4)
  const rings = st.map((s) => {
    const r: P3[] = []
    const pt = (f: number, up: number): P3 => {
      const y = (camber * 4 * f * (1 - f) + up * Math.max(half(f, s.t), 0.0012 / s.c)) * s.c
      const z = (f - 0.4) * s.c,
        a = s.twist ?? 0
      return [s.x, s.y + y * Math.cos(a) - z * Math.sin(a), s.z + 0.4 * s.c + z * Math.cos(a)]
    }
    const at = (k: number) => {
      const u = k / n
      // Cosine spacing bunches points at the rounded nose only.
      return from === 0 ? to * (1 - Math.cos((u * Math.PI) / 2)) : lerp(from, to, u)
    }
    for (let k = n; k >= 0; k--) r.push(pt(at(k), 1))
    for (let k = from === 0 ? 1 : 0; k <= n; k++) r.push(pt(at(k), -1))
    return r
  })
  return loft(rings)
}
export const mixStation = (a: Station, b: Station, x: number): Station => {
  const u = (x - a.x) / (b.x - a.x)
  return { x, y: lerp(a.y, b.y, u), z: lerp(a.z, b.z, u), c: lerp(a.c, b.c, u), t: lerp(a.t, b.t, u) }
}
export const deform = (g: Geo, f: (p: P3) => P3) => {
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...f([p.getX(i), p.getY(i), p.getZ(i)]))
  return g
}

const colour = new T.Color()
export class Kit {
  private pos: number[] = []
  private nor: number[] = []
  private uv: number[] = []
  private col: number[] = []
  private surf: number[] = []
  private part: number[] = []
  triangles = 0
  constructor(readonly sheet: Sheet) {}
  add(g: Geo, look: Look = {}, at: P3 = [0, 0, 0], rot: P3 = [0, 0, 0], scale: P3 | number = 1) {
    const s: P3 = typeof scale === 'number' ? [scale, scale, scale] : scale
    const m = new T.Matrix4().compose(
      new T.Vector3(...at),
      new T.Quaternion().setFromEuler(new T.Euler(...rot)),
      new T.Vector3(...s),
    )
    this.put(g, look, m, false)
    if (look.mirror) this.put(g, look, m, true)
    g.dispose()
    return this
  }
  private put(g: Geo, look: Look, m: T.Matrix4, mirror: boolean) {
    const src = g.attributes.position
    const ix = g.index
    const n = ix ? ix.count : src.count
    const local = new Float32Array(n * 3),
      p = new Float32Array(n * 3)
    const v = new T.Vector3()
    const turn = mirror !== m.determinant() < 0
    for (let i = 0; i < n; i++) {
      const k = i % 3
      const o = turn && k ? i - k + (3 - k) : i
      v.fromBufferAttribute(src, ix ? ix.getX(o) : o)
      v.toArray(local, i * 3)
      v.applyMatrix4(m)
      if (mirror) v.x = -v.x
      v.toArray(p, i * 3)
    }
    const nr = creased(p, look.crease ?? 40)
    colour.set(look.c ?? '#ffffff')
    const ln = look.local || look.fit ? facets(local) : null
    if (ln && turn) for (let i = 0; i < ln.length; i++) ln[i] = -ln[i]
    const fn = facets(p)
    let lo: P3 = [0, 0, 0],
      hi: P3 = [0, 0, 0]
    if (look.fit) {
      const b = new T.Box3().setFromArray(local)
      lo = b.min.toArray() as P3
      hi = b.max.toArray() as P3
    }
    for (let f = 0; f < n / 3; f++) {
      const N = (look.local || look.fit ? ln! : fn).slice(f * 3, f * 3 + 3) as unknown as P3
      const from = look.local || look.fit ? local : p
      const mid: P3 = [0, 1, 2].map(
        (a) => (from[f * 9 + a] + from[f * 9 + 3 + a] + from[f * 9 + 6 + a]) / 3,
      ) as P3
      let view: View | undefined
      if (look.view) {
        const name =
          typeof look.view === 'function' ? look.view(N, mid) : look.view === 'auto' ? facing(N) : look.view
        view = this.sheet.views[name] ?? this.sheet.views[twin[name]] ?? this.sheet.views[twin[twin[name]]]
      }
      for (let k = 0; k < 3; k++) {
        const i = f * 3 + k
        this.pos.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])
        this.nor.push(nr[i * 3], nr[i * 3 + 1], nr[i * 3 + 2])
        let t = this.sheet.plain
        const q: P3 = [from[i * 3], from[i * 3 + 1], from[i * 3 + 2]]
        if (look.fit) {
          const a =
            Math.abs(N[0]) > Math.max(Math.abs(N[1]), Math.abs(N[2]))
              ? 0
              : Math.abs(N[1]) > Math.abs(N[2])
                ? 1
                : 2
          const name = typeof look.fit === 'string' ? look.fit : look.fit[a]
          const w = this.sheet.views[name]
          if (w) {
            const [ua, va] = a === 0 ? [2, 1] : a === 1 ? [0, 2] : [0, 1]
            const u = clamp((q[ua] - lo[ua]) / (hi[ua] - lo[ua] || 1)),
              o = clamp((q[va] - lo[va]) / (hi[va] - lo[va] || 1))
            t = [(w.x + 2 + u * (w.w - 4)) / this.sheet.w, 1 - (w.y + 2 + (1 - o) * (w.h - 4)) / this.sheet.h]
          }
        } else if (view) t = this.sheet.at(view, q)
        this.uv.push(t[0], t[1])
        this.col.push(colour.r, colour.g, colour.b)
        this.surf.push(look.rough ?? 0.55, look.metal ?? 0, look.lamp ?? 0, look.tint ? 1 : 0)
        this.part.push(mirror ? (look.partR ?? look.part ?? 0) : (look.part ?? 0))
      }
    }
    this.triangles += n / 3
  }
  build() {
    const n = this.pos.length / 3
    const map = new Map<string, number>()
    const index = new Uint32Array(n)
    const keep: number[] = []
    for (let i = 0; i < n; i++) {
      const r = (v: number, k: number) => Math.round(v * k)
      const key =
        r(this.pos[i * 3], 5e3) +
        ',' +
        r(this.pos[i * 3 + 1], 5e3) +
        ',' +
        r(this.pos[i * 3 + 2], 5e3) +
        ',' +
        r(this.nor[i * 3], 90) +
        ',' +
        r(this.nor[i * 3 + 1], 90) +
        ',' +
        r(this.nor[i * 3 + 2], 90) +
        ',' +
        r(this.uv[i * 2], 8e3) +
        ',' +
        r(this.uv[i * 2 + 1], 8e3) +
        ',' +
        this.part[i] +
        ',' +
        r(this.col[i * 3] * 31 + this.col[i * 3 + 1] * 977 + this.col[i * 3 + 2] * 7919, 99) +
        ',' +
        r(
          this.surf[i * 4] * 7 +
            this.surf[i * 4 + 1] * 99 +
            this.surf[i * 4 + 2] * 1000 +
            this.surf[i * 4 + 3] * 9000,
          99,
        )
      let at = map.get(key)
      if (at === undefined) {
        at = keep.length
        map.set(key, at)
        keep.push(i)
      }
      index[i] = at
    }
    const pick = (a: number[], k: number) => {
      const out = new Float32Array(keep.length * k)
      keep.forEach((s, i) => {
        for (let j = 0; j < k; j++) out[i * k + j] = a[s * k + j]
      })
      return new T.BufferAttribute(out, k)
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', pick(this.pos, 3))
    g.setAttribute('normal', pick(this.nor, 3))
    g.setAttribute('uv', pick(this.uv, 2))
    g.setAttribute('color', pick(this.col, 3))
    g.setAttribute('surf', pick(this.surf, 4))
    g.setAttribute('part', pick(this.part, 1))
    g.setIndex(new T.BufferAttribute(keep.length < 65536 ? new Uint16Array(index) : index, 1))
    g.computeBoundingSphere()
    g.computeBoundingBox()
    return g
  }
}
const twin: Record<string, string> = {
  right: 'left',
  left: 'top',
  rear: 'front',
  front: 'left',
  bottom: 'top',
  top: 'left',
}
export const facing = (n: P3) => {
  const [x, y, z] = n.map(Math.abs)
  if (y >= x && y >= z) return n[1] > 0 ? 'top' : 'bottom'
  if (x >= z) return n[0] > 0 ? 'right' : 'left'
  return n[2] < 0 ? 'front' : 'rear'
}
function facets(p: Float32Array, area = false) {
  const out = new Float32Array(p.length / 3)
  for (let f = 0; f < p.length / 9; f++) {
    const i = f * 9
    const ux = p[i + 3] - p[i],
      uy = p[i + 4] - p[i + 1],
      uz = p[i + 5] - p[i + 2]
    const vx = p[i + 6] - p[i],
      vy = p[i + 7] - p[i + 1],
      vz = p[i + 8] - p[i + 2]
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx
    const l = area ? 1 : Math.hypot(x, y, z) || 1
    out[f * 3] = x / l
    out[f * 3 + 1] = y / l
    out[f * 3 + 2] = z / l
  }
  return out
}
/** Smooth normals that break where faces meet at more than `deg`. */
function creased(p: Float32Array, deg: number) {
  const unit = facets(p),
    big = facets(p, true),
    n = p.length / 3,
    limit = Math.cos((deg * Math.PI) / 180)
  const at = new Map<string, number[]>()
  const keys: string[] = []
  for (let i = 0; i < n; i++) {
    const k =
      Math.round(p[i * 3] * 4e3) + ',' + Math.round(p[i * 3 + 1] * 4e3) + ',' + Math.round(p[i * 3 + 2] * 4e3)
    keys.push(k)
    const l = at.get(k)
    if (l) l.push((i / 3) | 0)
    else at.set(k, [(i / 3) | 0])
  }
  const out = new Float32Array(p.length)
  for (let i = 0; i < n; i++) {
    const f = ((i / 3) | 0) * 3
    let x = 0,
      y = 0,
      z = 0
    for (const q of at.get(keys[i])!) {
      const o = q * 3
      if (unit[f] * unit[o] + unit[f + 1] * unit[o + 1] + unit[f + 2] * unit[o + 2] < limit) continue
      x += big[o]
      y += big[o + 1]
      z += big[o + 2]
    }
    const l = Math.hypot(x, y, z)
    out[i * 3] = l ? x / l : unit[f]
    out[i * 3 + 1] = l ? y / l : unit[f + 1]
    out[i * 3 + 2] = l ? z / l : unit[f + 2]
  }
  return out
}
