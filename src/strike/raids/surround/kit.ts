/**
 * Everything outside a raid is laid down as quads in one store, then cut into a few meshes by where it stands.
 * One material reads every surface from a stack of pictures, so a whole street is a handful of draws.
 */
import * as T from 'three'
import { random } from '../../util'

export type V3 = [number, number, number]
/** How the shader treats a surface. */
export const Kind = { plain: 0, glass: 1, lamp: 2, sign: 3, beacon: 4, facade: 5, blade: 6, ground: 7 } as const

/** Picture, metres it covers, and whether its colour is taken out so the tint decides. */
const book = {
  flat: ['', 1, 1],
  plaster: ['bld_mats#0', 3, 1],
  brick: ['bld_mats#1', 1.1, 0],
  boards: ['bld_mats#2', 1.2, 0],
  ashlar: ['bld_mats#3', 2.4, 1],
  concrete: ['bld_mats#4', 3.4, 1],
  tiles: ['bld_mats#5', 2.6, 0],
  shingle: ['bld_mats#6', 2.4, 1],
  sheet: ['bld_mats#7', 2.6, 1],
  felt: ['bld_mats#8', 2.4, 1],
  corrugated: ['corrugated_iron_02', 2, 1],
  container: ['container_side', 2.6, 1],
  plate: ['metal_plate', 1.4, 1],
  asphalt: ['asphalt_02', 4.2, 0],
  road: ['gnd_road', 4.5, 0],
  slabs: ['gnd_slabs', 2.4, 0],
  pavers: ['concrete_pavers', 1.6, 0],
  gravel: ['gnd_gravel', 2.2, 0],
  soil: ['gnd_soil', 3, 0],
  grass: ['gnd_drygrass', 2.4, 0],
  moss: ['aerial_grass_rock', 9, 0],
  rock: ['aerial_rocks_02', 11, 0],
  crag: ['aerial_rocks_02', 7, 1],
  snow: ['gnd_snow', 5, 1],
  sand: ['coast_sand_01', 4, 0],
} as const
export type LayerName = keyof typeof book
export const layerNames = Object.keys(book) as LayerName[]
export const layerPicture = (n: LayerName) => ({ file: book[n][0] as string, neutral: !!book[n][1 + 1] })
export const metres = (n: LayerName) => book[n][1]

export type Mat = {
  layer: LayerName
  tint: V3
  rough: number
  metal: number
  kind: number
  /** Share of sky the surface sees, and a private number 0..1 */
  ao: number
  seed: number
}
const hex = (c: string): V3 => {
  const n = parseInt(c.slice(1), 16)
  return [n >> 16, (n >> 8) & 255, n & 255]
}
export const mat = (layer: LayerName, tint = '#bcbcbc', rough = 0.85, metal = 0, kind = 0): Mat => ({
  layer,
  tint: hex(tint),
  rough,
  metal,
  kind,
  ao: 1,
  seed: 0,
})
export const toned = (m: Mat, k: number): Mat => ({
  ...m,
  tint: m.tint.map((v) => Math.min(255, v * k)) as V3,
})
export const shaded = (m: Mat, ao: number): Mat => ({ ...m, ao })

export type Lamp = { x: number; y: number; z: number; tint: V3; power: number; reach: number; halo: number }
export type Spray = {
  p: V3
  n: V3
  size: number
  /** Height against width */ squat: number
  cell: [number, number]
  roll: number
  shade: number
  wind: number
  tone: V3
}

export class Kit {
  pos: number[] = []
  nor: number[] = []
  uv: number[] = []
  tint: number[] = []
  data: number[] = []
  /** Second picture's share, or the private number */
  extra: number[] = []
  idx: number[] = []
  lamps: Lamp[] = []
  feet: { x: number; z: number; w: number; d: number; c: number; s: number }[] = []
  /** Leaves: always turned to the viewer. Bark goes in the solid store. */
  sprays: Spray[] = []
  used = new Set<LayerName>(['flat'])
  frame = new T.Matrix4()
  rnd: () => number
  /** False for leaves that would grow through a room or hang at head height over a yard */
  clear: (x: number, y: number, z: number, size: number) => boolean = () => true
  constructor(
    public width: number,
    public depth: number,
    seed: number,
  ) {
    this.rnd = random(seed)
  }
  range = (a: number, b: number) => a + (b - a) * this.rnd()
  pick = <X>(list: readonly X[]) => list[Math.floor(this.rnd() * list.length)]
  chance = (p: number) => this.rnd() < p

  /** Draw in a frame moved and turned from the present one. */
  at(x: number, y: number, z: number, yaw: number, make: () => void, pitch = 0, roll = 0) {
    const old = this.frame
    this.frame = old
      .clone()
      .multiply(
        new T.Matrix4().makeRotationFromEuler(new T.Euler(pitch, yaw, roll, 'YXZ')).setPosition(x, y, z),
      )
    make()
    this.frame = old
  }
  world(x: number, y: number, z: number): V3 {
    const e = this.frame.elements
    return [
      e[0] * x + e[4] * y + e[8] * z + e[12],
      e[1] * x + e[5] * y + e[9] * z + e[13],
      e[2] * x + e[6] * y + e[10] * z + e[14],
    ]
  }
  turn(n: V3): V3 {
    const e = this.frame.elements
    return [
      e[0] * n[0] + e[4] * n[1] + e[8] * n[2],
      e[1] * n[0] + e[5] * n[1] + e[9] * n[2],
      e[2] * n[0] + e[6] * n[1] + e[10] * n[2],
    ]
  }
  /** Metres from the playable rectangle to a point of the present frame. */
  gap(x = 0, z = 0) {
    const [a, , b] = this.world(x, 0, z)
    return Math.hypot(Math.max(-a, 0, a - this.width), Math.max(-b, 0, b - this.depth))
  }
  vertex(p: V3, n: V3, u: number, v: number, m: Mat, second = m.seed, ao = m.ao) {
    this.pos.push(...this.world(...p))
    this.nor.push(...this.turn(n))
    this.uv.push(u, v)
    this.tint.push(m.tint[0], m.tint[1], m.tint[2], ao * 255)
    this.data.push(layerNames.indexOf(m.layer), m.rough * 255, m.metal * 255, m.kind)
    this.extra.push(second * 255)
    this.used.add(m.layer)
    return this.pos.length / 3 - 1
  }
  /** Corners counter-clockwise as seen from the front. The picture runs along a to b. */
  quad(m: Mat, a: V3, b: V3, c: V3, d: V3, ao?: [number, number, number, number]) {
    const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const w: V3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]
    const lu = Math.hypot(...u)
    if (lu < 1e-6) return this.tri(m, b, c, d)
    const n: V3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    const ln = Math.hypot(...n)
    if (ln < 1e-9) return this.tri(m, a, b, c)
    for (let i = 0; i < 3; i++) {
      u[i] /= lu
      n[i] /= ln
    }
    const v: V3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]]
    const s = 1 / metres(m.layer)
    const ids = [a, b, c, d].map((p, i) =>
      this.vertex(
        p,
        n,
        (p[0] * u[0] + p[1] * u[1] + p[2] * u[2]) * s,
        (p[0] * v[0] + p[1] * v[1] + p[2] * v[2]) * s,
        m,
        m.seed,
        ao?.[i] ?? m.ao,
      ),
    )
    this.idx.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3])
  }
  tri(m: Mat, a: V3, b: V3, c: V3) {
    const u = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const w = new T.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2])
    const n = u.clone().cross(w)
    if (n.lengthSq() < 1e-12) return
    n.normalize()
    u.normalize()
    const v = n.clone().cross(u)
    const s = 1 / metres(m.layer)
    const ids = [a, b, c].map((p) => {
      const q = new T.Vector3(...p)
      return this.vertex(p, n.toArray() as V3, q.dot(u) * s, q.dot(v) * s, m)
    })
    this.idx.push(...ids)
  }
  /** Box centred on x and z, standing on y. `skip` names faces left out: xXyYzZ, lower case is the negative side. */
  box(m: Mat, x: number, y: number, z: number, w: number, h: number, d: number, skip = 'y') {
    const [a, b, e, f, g, i] = [x - w / 2, x + w / 2, y, y + h, z - d / 2, z + d / 2]
    if (!skip.includes('Z')) this.quad(m, [a, e, i], [b, e, i], [b, f, i], [a, f, i])
    if (!skip.includes('z')) this.quad(m, [b, e, g], [a, e, g], [a, f, g], [b, f, g])
    if (!skip.includes('X')) this.quad(m, [b, e, i], [b, e, g], [b, f, g], [b, f, i])
    if (!skip.includes('x')) this.quad(m, [a, e, g], [a, e, i], [a, f, i], [a, f, g])
    if (!skip.includes('Y')) this.quad(m, [a, f, i], [b, f, i], [b, f, g], [a, f, g])
    if (!skip.includes('y')) this.quad(m, [a, e, g], [b, e, g], [b, e, i], [a, e, i])
  }
  /** Tapered round bar from a to b. */
  rod(m: Mat, a: V3, b: V3, r: number, r2 = r, seg = 8, caps = false) {
    const d = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const len = d.length()
    if (len < 1e-5) return
    d.divideScalar(len)
    const s = new T.Vector3(0, 1, 0)
    if (Math.abs(d.y) > 0.9) s.set(1, 0, 0)
    s.cross(d).normalize()
    const t = d.clone().cross(s)
    const size = metres(m.layer)
    const round = Math.max(1, Math.round((Math.max(r, r2) * 6.28) / size))
    const first = this.pos.length / 3
    // Planks and bark run the long way.
    const long = m.layer === 'boards'
    const uv = (x: number, y: number) => (long ? ([y, x] as const) : ([x, y] as const))
    for (let k = 0; k <= seg; k++) {
      const q = (k / seg) * Math.PI * 2,
        c = Math.cos(q),
        e = Math.sin(q)
      const n: V3 = [s.x * c + t.x * e, s.y * c + t.y * e, s.z * c + t.z * e]
      this.vertex([a[0] + n[0] * r, a[1] + n[1] * r, a[2] + n[2] * r], n, ...uv((k / seg) * round, 0), m)
      this.vertex(
        [b[0] + n[0] * r2, b[1] + n[1] * r2, b[2] + n[2] * r2],
        n,
        ...uv((k / seg) * round, len / size),
        m,
      )
      if (k < seg) {
        const i = first + k * 2
        this.idx.push(i, i + 2, i + 3, i, i + 3, i + 1)
      }
    }
    if (caps)
      for (const [p, radius, sign] of [
        [a, r, -1],
        [b, r2, 1],
      ] as const) {
        if (radius < 0.01) continue
        const n: V3 = [d.x * sign, d.y * sign, d.z * sign]
        const mid = this.vertex(p, n, 0, 0, m)
        for (let k = 0; k <= seg; k++) {
          const q = (k / seg) * Math.PI * 2 * sign,
            c = Math.cos(q) * radius,
            e = Math.sin(q) * radius
          this.vertex(
            [p[0] + s.x * c + t.x * e, p[1] + s.y * c + t.y * e, p[2] + s.z * c + t.z * e],
            n,
            c / size,
            e / size,
            m,
          )
          if (k) this.idx.push(mid, mid + k, mid + k + 1)
        }
      }
  }
  /** Thin branch, left out where it would reach into a room */
  twig(m: Mat, a: V3, b: V3, r: number, r2: number, seg = 3) {
    if (this.clear(...this.world(...b), 0.4)) this.rod(m, a, b, r, r2, seg)
  }
  /** Square bar, for frames and lattices. */
  bar(m: Mat, a: V3, b: V3, t: number, t2 = t) {
    const d = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
    const s = new T.Vector3(0, 1, 0)
    if (Math.abs(d.y) > 0.95) s.set(0, 0, 1)
    s.cross(d)
      .normalize()
      .multiplyScalar(t / 2)
    const u = d
      .clone()
      .cross(s)
      .normalize()
      .multiplyScalar(t2 / 2)
    const p = (o: V3, i: number, j: number): V3 => [
      o[0] + s.x * i + u.x * j,
      o[1] + s.y * i + u.y * j,
      o[2] + s.z * i + u.z * j,
    ]
    const ring = [
      [1, -1],
      [1, 1],
      [-1, 1],
      [-1, -1],
    ]
    for (let k = 0; k < 4; k++) {
      const [i, j] = ring[k],
        [e, f] = ring[(k + 1) % 4]
      this.quad(m, p(a, i, j), p(a, e, f), p(b, e, f), p(b, i, j))
    }
  }
  /** Hanging cable. */
  wire(m: Mat, a: V3, b: V3, sag: number, r = 0.016, n = 6) {
    let last = a
    for (let i = 1; i <= n; i++) {
      const t = i / n
      const p: V3 = [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t),
        a[2] + (b[2] - a[2]) * t,
      ]
      this.rod(m, last, p, r, r, 3)
      last = p
    }
  }
  /** Skin over rows of points, smooth unless they are sharply folded. Faces look away from the rows' left. */
  skin(m: Mat, rows: V3[][], flip = false, ao?: (row: number, i: number) => number) {
    const h = rows.length,
      w = rows[0].length
    const p = rows.flat()
    const normal = p.map(() => new T.Vector3())
    const faces: number[] = []
    const a = new T.Vector3(),
      b = new T.Vector3()
    for (let j = 0; j < h - 1; j++)
      for (let i = 0; i < w - 1; i++) {
        const q = [j * w + i, j * w + i + 1, (j + 1) * w + i + 1, (j + 1) * w + i]
        for (const t of [
          [q[0], q[1], q[2]],
          [q[0], q[2], q[3]],
        ]) {
          if (flip) t.reverse()
          a.set(p[t[1]][0] - p[t[0]][0], p[t[1]][1] - p[t[0]][1], p[t[1]][2] - p[t[0]][2])
          b.set(p[t[2]][0] - p[t[0]][0], p[t[2]][1] - p[t[0]][1], p[t[2]][2] - p[t[0]][2])
          a.cross(b)
          if (a.lengthSq() < 1e-12) continue
          for (const k of t) normal[k].add(a)
          faces.push(...t)
        }
      }
    const size = metres(m.layer),
      first = this.pos.length / 3
    const dist = (x: V3, y: V3) => Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2])
    const down: number[] = [0]
    for (let j = 1; j < h; j++) down.push(down[j - 1] + dist(rows[j][w >> 1], rows[j - 1][w >> 1]))
    const longest = rows.reduce((x, r) => (dist(r[0], r[w - 1]) > dist(x[0], x[w - 1]) ? r : x))
    const across: number[] = [0]
    for (let i = 1; i < w; i++) across.push(across[i - 1] + dist(longest[i], longest[i - 1]))
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const n = normal[j * w + i]
        if (n.lengthSq() < 1e-12) n.set(0, 1, 0)
        n.normalize()
        this.vertex(
          rows[j][i],
          n.toArray() as V3,
          across[i] / size,
          down[j] / size,
          m,
          m.seed,
          ao?.(j, i) ?? m.ao,
        )
      }
    for (const f of faces) this.idx.push(first + f)
  }
  /** Marks a building's plan, so the ground darkens along its foot. */
  foot(w: number, d: number, x = 0, z = 0) {
    const [px, , pz] = this.world(x, 0, z)
    const e = this.frame.elements
    this.feet.push({ x: px, z: pz, w: w / 2, d: d / 2, c: e[0], s: e[8] })
  }
  lamp(x: number, y: number, z: number, tint = '#ffb46a', power = 1, reach = 16, halo = 0.7) {
    const [a, b, c] = this.world(x, y, z)
    this.lamps.push({ x: a, y: b, z: c, tint: hex(tint), power, reach, halo })
  }
  spray(p: V3, n: V3, size: number, cell: [number, number], o: Partial<Spray> = {}) {
    const at = this.world(...p)
    if (!this.clear(at[0], at[1], at[2], size)) return
    this.sprays.push({
      p: at,
      n: this.turn(n),
      size,
      cell,
      roll: this.range(-3.1, 3.1),
      squat: 1,
      shade: 1,
      wind: 0.5,
      tone: [188, 188, 188],
      ...o,
    })
  }
  /** Adds a finished geometry, asking for the surface of each vertex. */
  graft(
    g: T.BufferGeometry,
    look: (i: number) => Mat,
    place?: (i: number) => [V3, V3],
    drop?: (i: number) => boolean,
  ) {
    const p = g.attributes.position,
      n = g.attributes.normal,
      first = this.pos.length / 3
    for (let i = 0; i < p.count; i++) {
      const [q, r] = place?.(i) ?? [
        [p.getX(i), p.getY(i), p.getZ(i)],
        [n.getX(i), n.getY(i), n.getZ(i)],
      ]
      const m = look(i),
        s = 1 / metres(m.layer)
      const flat = Math.abs(r[1]) > 0.7
      this.vertex(
        q as V3,
        r as V3,
        (flat || Math.abs(r[2]) > 0.7 ? q[0] : q[2]) * s,
        (flat ? q[2] : q[1]) * s,
        m,
      )
    }
    const count = g.index?.count ?? p.count
    for (let i = 0; i < count; i += 3) {
      const t = [i, i + 1, i + 2].map((q) => (g.index ? g.index.getX(q) : q))
      if (!drop?.(t[0])) this.idx.push(first + t[0], first + t[1], first + t[2])
    }
  }
}
