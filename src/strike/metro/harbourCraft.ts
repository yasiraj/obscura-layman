/** The five small civilian craft of the Compact's harbours, modelled in code. Bow toward -Z, waterline at
 * y = 0. One vertex-coloured mesh each, with a second, plain one for a long way off. */
import * as T from 'three'
import type { Kind } from './harbourNav'

type P = [number, number, number]
type Look = {
  c: string
  /** lit from inside at night; below zero, cloth that daylight shows through */
  glow?: number
  /** how warm it looks to the thermal camera, 0..1 */
  heat?: number
  /** smooth and dark like a pane */
  glass?: number
}
export type Lamp = { at: P; colour: 'port' | 'starboard' | 'white' }
export type CraftModel = { geometry: T.BufferGeometry; lamps: Lamp[] }

const WHITE: Look = { c: '#d9d7ce' }
const CREAM: Look = { c: '#d8cfb6' }
const DARK: Look = { c: '#23282d' }
const STEEL: Look = { c: '#8b9296' }
const DECK: Look = { c: '#a9906b' }
const PANE: Look = { c: '#16262f', glass: 1 }
const LIT: Look = { c: '#16262f', glass: 1, glow: 1 }
const RUBBER: Look = { c: '#17191a' }
const RING: Look = { c: '#e4571e' }
const JACKETS = ['#d9542b', '#2f5f8a', '#e0b23a', '#3d6b4a', '#c9c4b8', '#8a3b55']

/** Hull colours a harbour would actually wear. */
export const PAINTS: Record<Kind, string[]> = {
  ferry: ['#1f6f78', '#24578c', '#b4542f'],
  cruiser: ['#e9e8e2', '#1d3552', '#e9e8e2', '#7c1f24'],
  yacht: ['#e9e8e2', '#1b2f4b', '#8c2a22', '#2e5d52'],
  tug: ['#1f3040', '#7a2a1e'],
  fisher: ['#2d6a57', '#2a5c92', '#a5402b', '#c99a2c'],
}

function mason() {
  const pos: number[] = [],
    nor: number[] = [],
    col: number[] = [],
    mark: number[] = []
  const colour = new T.Color()
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    n = new T.Vector3()
  function vertex(p: ArrayLike<number>, v: ArrayLike<number>, look: Look) {
    pos.push(p[0], p[1], p[2])
    nor.push(v[0], v[1], v[2])
    colour.set(look.c)
    col.push(colour.r, colour.g, colour.b)
    mark.push(look.glow ?? 0, look.heat ?? 0, look.glass ?? 0)
  }
  /** Corners counter-clockwise as seen from outside. */
  function quad(p: P, q: P, r: P, s: P, look: Look, normals?: P[]) {
    a.fromArray(p)
    b.fromArray(r).sub(a)
    c.fromArray(q).sub(a)
    n.copy(c).cross(b)
    // a corner drawn twice leaves a triangle
    if (n.lengthSq() < 1e-10) {
      b.fromArray(s).sub(a)
      c.fromArray(r).sub(a)
      n.copy(c).cross(b)
    }
    n.normalize()
    const face = n.toArray()
    for (const [v, k] of [
      [p, 0],
      [q, 1],
      [r, 2],
      [p, 0],
      [r, 2],
      [s, 3],
    ] as [P, number][])
      vertex(v, normals?.[k] ?? face, look)
  }
  /** A box standing on y, its top optionally drawn in: `fore` and `aft` slope the ends. */
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    look: Look,
    o: { fore?: number; aft?: number; in?: number } = {},
  ) {
    const { fore = 0, aft = 0, in: inset = 0 } = o
    const l = x - w / 2,
      r = x + w / 2,
      f = z - d / 2,
      k = z + d / 2
    const b0: P = [l, y, f],
      b1: P = [r, y, f],
      b2: P = [r, y, k],
      b3: P = [l, y, k],
      t0: P = [l + inset, y + h, f + fore],
      t1: P = [r - inset, y + h, f + fore],
      t2: P = [r - inset, y + h, k - aft],
      t3: P = [l + inset, y + h, k - aft]
    quad(t0, t3, t2, t1, look)
    quad(b0, t0, t1, b1, look)
    quad(b2, t2, t3, b3, look)
    quad(b3, t3, t0, b0, look)
    quad(b1, t1, t2, b2, look)
    quad(b0, b1, b2, b3, look)
  }
  function add(g: T.BufferGeometry, look: Look, x: number, y: number, z: number, turn?: T.Euler) {
    const m = new T.Matrix4()
    if (turn) m.makeRotationFromEuler(turn)
    m.setPosition(x, y, z)
    const flat = g.index ? g.toNonIndexed() : g
    flat.applyMatrix4(m)
    const p = flat.getAttribute('position'),
      q = flat.getAttribute('normal')
    for (let i = 0; i < p.count; i++)
      vertex([p.getX(i), p.getY(i), p.getZ(i)], [q.getX(i), q.getY(i), q.getZ(i)], look)
    if (flat !== g) flat.dispose()
    g.dispose()
  }
  /** A thin pole from p to q. */
  function rod(p: P, q: P, r: number, look: Look, sides = 4) {
    a.fromArray(p)
    b.fromArray(q).sub(a)
    const length = b.length()
    const g = new T.CylinderGeometry(r, r, length, sides, 1, true)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), b.divideScalar(length)))
    add(g, look, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2)
  }
  return {
    quad,
    box,
    add,
    rod,
    geometry() {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
      g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3))
      g.setAttribute('color', new T.Float32BufferAttribute(col, 3))
      g.setAttribute('mark', new T.Float32BufferAttribute(mark, 3))
      g.computeBoundingBox()
      g.computeBoundingSphere()
      return g
    },
  }
}
type Mason = ReturnType<typeof mason>

type Hull = {
  length: number
  beam: number
  freeboard: number
  draught: number
  /** how much the deck line rises towards the bow */
  sheer: number
  /** depth of the deck below the rail */
  well: number
  /** width of the stern against the widest part */
  stern: number
  paint: Look
  /** colour of the upper part of the sides, where it differs */
  upper?: Look
  deck: Look
  /** both ends pointed, as a harbour ferry's are */
  double?: boolean
}
/** A lofted hull with smooth sides, a boot stripe, a rail cap and a deck inside it. */
function hull(k: Mason, o: Hull, stations: number) {
  const E = o.length / 2
  const shape = (q: number) => {
    const bow = q < 0.15 ? Math.pow(Math.max(0, Math.sin(((q + 1) / 1.15) * (Math.PI / 2))), 0.75) : 1
    if (o.double)
      return q > -0.15
        ? Math.pow(Math.max(0, Math.sin(((1 - q) / 1.15) * (Math.PI / 2))), 0.55) * 0.88 + 0.12
        : bow * 0.88 + 0.12
    const aft = q > 0.35 ? 1 - (1 - o.stern) * Math.pow((q - 0.35) / 0.65, 2) : 1
    return Math.max(0.015, bow * aft)
  }
  const rail = (q: number) =>
    o.freeboard *
    (1 + o.sheer * Math.max(0, -q) ** 2 + (o.double ? o.sheer : o.sheer * 0.25) * Math.max(0, q) ** 2)
  /** Right-hand side, keel to rail. */
  const section = (i: number): P[] => {
    const q = (i / stations) * 2 - 1,
      w = (o.beam / 2) * shape(q),
      f = rail(q),
      // the stem rakes: low points stop short of the deck's
      tuck = (y: number) =>
        !o.double && q < -0.55
          ? ((-q - 0.55) / 0.45) ** 2 * o.length * 0.07 * (1 - (y + o.draught) / (f + o.draught))
          : 0,
      at = (x: number, y: number): P => [x, y, q * E + tuck(y)]
    return [
      at(0, -o.draught),
      at(w * 0.72, -o.draught * 0.55),
      at(w * 0.92, 0.04),
      at(w * 0.945, 0.2),
      at(w * 0.985, 0.2 + (f - 0.2) * 0.58),
      at(w, f),
    ]
  }
  const sections = Array.from({ length: stations + 1 }, (_, i) => section(i))
  const t = new T.Vector3(),
    l = new T.Vector3()
  const normal = (i: number, j: number, band: number): P => {
    const lo = sections[i][band],
      hi = sections[i][band + 1]
    t.set(hi[0] - lo[0], hi[1] - lo[1], 0)
    const a = sections[Math.max(0, i - 1)][j],
      b = sections[Math.min(stations, i + 1)][j]
    l.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    return t.cross(l).normalize().toArray()
  }
  const mirror = (p: P): P => [-p[0], p[1], p[2]]
  const bands: Look[] = [{ c: '#4a1f1b' }, { c: '#4a1f1b' }, { c: '#1b1f22' }, o.paint, o.upper ?? o.paint]
  for (let i = 0; i < stations; i++) {
    for (let j = 0; j < 5; j++) {
      const A = sections[i][j],
        B = sections[i + 1][j],
        C = sections[i + 1][j + 1],
        D = sections[i][j + 1],
        na = normal(i, j, j),
        nb = normal(i + 1, j, j),
        nc = normal(i + 1, j + 1, j),
        nd = normal(i, j + 1, j)
      k.quad(A, D, C, B, bands[j], [na, nd, nc, nb])
      k.quad(mirror(A), mirror(B), mirror(C), mirror(D), bands[j], [
        mirror(na),
        mirror(nb),
        mirror(nc),
        mirror(nd),
      ])
    }
    // rail cap, the inner face of the bulwark and the deck
    const edge = (s: number): [P, P, P, P] => {
      const [x, y, z] = sections[s][5],
        inner = Math.max(0, x - 0.16),
        floor = y - o.well
      return [
        [x, y, z],
        [inner, y, z],
        [inner, floor, z],
        [0, floor, z],
      ]
    }
    const [o0, i0, f0, c0] = edge(i),
      [o1, i1, f1, c1] = edge(i + 1)
    k.quad(i0, i1, o1, o0, WHITE)
    k.quad(i0, f0, f1, i1, WHITE)
    k.quad(c0, c1, f1, f0, o.deck)
    k.quad(mirror(i0), mirror(o0), mirror(o1), mirror(i1), WHITE)
    k.quad(mirror(i0), mirror(i1), mirror(f1), mirror(f0), WHITE)
    k.quad(c0, mirror(f0), mirror(f1), c1, o.deck)
  }
  // the transom, or the last sliver of a pointed stern
  const end = sections[stations]
  const middle: P = [0, (end[5][1] - o.draught) / 2, end[5][2]]
  for (let j = 0; j < 5; j++) {
    k.quad(middle, end[j], end[j + 1], end[j + 1], bands[j])
    k.quad(middle, mirror(end[j + 1]), mirror(end[j]), mirror(end[j]), bands[j])
  }
  k.quad(middle, end[5], mirror(end[5]), mirror(end[5]), o.upper ?? o.paint)
  return {
    /** half the beam at the rail, and its height, at a place along the hull */
    side(z: number) {
      const q = Math.max(-1, Math.min(1, z / E))
      return { x: (o.beam / 2) * shape(q), y: rail(q) }
    },
  }
}

/** A deckhouse: wall, a band of windows with posts between them, then the roof. */
function house(
  k: Mason,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  wall: Look,
  o: { fore?: number; lit?: boolean; posts?: number; roof?: Look; lip?: number; detail: boolean },
) {
  const { fore = 0, lit = true, posts = 1.3, roof = wall, lip = 0.12, detail } = o
  const sill = h * 0.4,
    head = h * 0.84,
    lean = (v: number) => (fore * v) / h
  k.box(x, y, z, w, sill, d, wall, { fore: lean(sill) })
  k.box(x, y + sill, z + lean(sill) / 2, w - 0.04, head - sill, d - lean(sill), lit ? LIT : PANE, {
    fore: lean(head) - lean(sill),
  })
  k.box(x, y + head, z + lean(head) / 2, w, h - head, d - lean(head), wall, { fore: lean(h) - lean(head) })
  k.box(x, y + h, z + lean(h) / 2, w + lip * 2, 0.1, d - lean(h) + lip * 2, roof)
  if (!detail) return
  const count = Math.max(1, Math.round((d - lean(head)) / posts))
  const from = z - d / 2 + lean(sill),
    to = z + d / 2
  for (let i = 0; i <= count; i++) {
    const s = from + ((to - from) * i) / count
    for (const side of [-1, 1])
      k.box(x + (side * w) / 2, y + sill, i ? Math.min(s, to - 0.04) : s + 0.05, 0.06, head - sill, 0.09, wall)
  }
  for (const u of [-w / 2 + 0.04, -w / 6, w / 6, w / 2 - 0.04]) {
    k.rod(
      [x + u, y + sill, z - d / 2 + lean(sill) - 0.02],
      [x + u, y + head, z - d / 2 + lean(head) - 0.02],
      0.035,
      wall,
    )
    k.box(x + u, y + sill, z + d / 2, 0.08, head - sill, 0.05, wall)
  }
}

/** Posts and one wire along a line of points at deck height. */
function rail(k: Mason, line: P[], h = 0.95, spacing = 1.5) {
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i],
      b = line[i + 1],
      length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
      n = Math.max(1, Math.round(length / spacing))
    for (let j = 0; j <= (i + 2 === line.length ? n : n - 1); j++) {
      const x = a[0] + ((b[0] - a[0]) * j) / n,
        y = a[1] + ((b[1] - a[1]) * j) / n,
        z = a[2] + ((b[2] - a[2]) * j) / n
      k.rod([x, y, z], [x, y + h, z], 0.028, STEEL, 3)
    }
    k.rod([a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], 0.035, STEEL, 3)
  }
}
function person(k: Mason, x: number, y: number, z: number, jacket: number, seated = false) {
  const coat: Look = { c: JACKETS[jacket % JACKETS.length], heat: 0.62 }
  const legs: Look = { c: '#2b3038', heat: 0.45 }
  const low = seated ? 0.32 : 0.78
  k.box(x, y, z, 0.3, low, 0.24, legs)
  k.box(x, y + low, z, 0.46, 0.62, 0.28, coat, { in: 0.05 })
  k.add(new T.SphereGeometry(0.14, 7, 5), { c: '#b98a68', heat: 0.8 }, x, y + low + 0.8, z)
}
function buoy(k: Mason, x: number, y: number, z: number, turn = 0) {
  k.add(new T.TorusGeometry(0.32, 0.085, 5, 10), RING, x, y, z, new T.Euler(0, turn, 0))
}

/** `tack` is the side the wind has pushed the sails to: 1 starboard, -1 port. */
type Build = (k: Mason, paint: Look, detail: boolean, tack: number) => Lamp[]
const lamps = (beam: number, y: number, z: number, mast: P, stern: P): Lamp[] => [
  { at: [-beam / 2, y, z], colour: 'port' },
  { at: [beam / 2, y, z], colour: 'starboard' },
  { at: mast, colour: 'white' },
  { at: stern, colour: 'white' },
]

/** 22 m double-ended shuttle with a glazed saloon and an open top deck. */
const ferry: Build = (k, paint, detail) => {
  const h = hull(
    k,
    {
      length: 22,
      beam: 7,
      freeboard: 1.55,
      draught: 1.1,
      sheer: 0.12,
      well: 0.35,
      stern: 1,
      paint,
      upper: WHITE,
      deck: { c: '#6d7377' },
      double: true,
    },
    detail ? 22 : 10,
  )
  house(k, 0, 1.2, 0, 5.6, 2.45, 13.4, WHITE, { roof: CREAM, posts: 1.35, lip: 0.34, detail })
  // wheelhouse amidships, a funnel behind it
  house(k, 0, 3.75, -3.2, 2.9, 2.05, 2.7, WHITE, { fore: 0.35, roof: paint, posts: 0.9, detail })
  k.box(0, 3.75, 2.2, 1.5, 1.7, 2.1, paint, { fore: 0.25, in: 0.12 })
  k.box(0, 5.45, 2.3, 1.2, 0.35, 1.6, { c: '#1c2023', heat: 0.85 }, { in: 0.1 })
  k.rod([0, 5.8, -3], [0, 8.3, -2.6], 0.07, STEEL, 5)
  k.box(0, 7.1, -2.85, 1.5, 0.14, 0.26, WHITE)
  // sidelights on the wheelhouse, one white at the masthead and one astern
  const lit = lamps(3.1, 5.45, -3.6, [0, 8.4, -2.6], [0, 2.9, 10])
  if (!detail) return lit
  // the rubbing strake and its fenders
  for (const side of [-1, 1]) {
    for (let z = -9; z < 9; z += 1.5) {
      const a = h.side(z),
        b = h.side(z + 1.5)
      k.rod([side * a.x, 0.72, z], [side * b.x, 0.72, z + 1.5], 0.14, DARK, 5)
    }
    for (const z of [-6, -2, 2, 6])
      k.add(new T.CylinderGeometry(0.2, 0.2, 0.9, 7), RUBBER, side * (h.side(z).x + 0.14), 0.72, z)
    rail(
      k,
      [-9.6, -7.5]
        .concat([7.5, 9.6])
        .map((z): P => [side * Math.max(0.3, h.side(z).x - 0.2), h.side(z).y - 0.02, z]),
    )
    rail(k, [
      [side * 2.85, 3.75, -6.6],
      [side * 2.85, 3.75, 6.6],
    ])
    for (const z of [-5.4, 5.4]) buoy(k, side * 2.88, 2.3, z, Math.PI / 2)
    // benches along the top deck
    for (const z of [-0.6, 0.9, 3.9, 5.2]) {
      k.box(side * 1.7, 3.75, z, 1.7, 0.45, 0.5, { c: '#8a6a45' })
      k.box(side * 1.7, 4.2, z + 0.22, 1.7, 0.45, 0.08, { c: '#8a6a45' })
    }
  }
  for (const z of [-6.6, 6.6])
    rail(k, [
      [-2.85, 3.75, z],
      [2.85, 3.75, z],
    ])
  for (const [i, [x, z]] of [
    [-1.9, -0.6],
    [-1.3, -0.6],
    [1.6, 0.9],
    [2, 3.9],
    [-2.1, 5.2],
    [1.2, 5.2],
  ].entries())
    person(k, x, 3.8, z, i * 5 + 1, true)
  person(k, 2.2, 1.2, 8.1, 3)
  person(k, -1.4, 1.2, -8, 2)
  // liferafts and vents
  for (const x of [-1.6, 1.6])
    k.add(new T.CylinderGeometry(0.42, 0.42, 1.3, 10), WHITE, x, 4.2, -5.6, new T.Euler(0, 0, Math.PI / 2))
  return lit
}

/** 10.6 m day cruiser with a raked screen and a flying bridge. */
const cruiser: Build = (k, paint, detail) => {
  const h = hull(
    k,
    {
      length: 10.6,
      beam: 3.6,
      freeboard: 1.05,
      draught: 0.65,
      sheer: 0.28,
      well: 0.14,
      stern: 0.86,
      paint,
      deck: { c: '#d9d7ce' },
    },
    detail ? 16 : 7,
  )
  house(k, 0, 0.93, 0.35, 2.7, 1.3, 4.4, WHITE, { fore: 1.15, posts: 1.5, detail })
  k.box(0, 2.33, 1.35, 2.5, 0.42, 2.2, WHITE, { in: 0.1 })
  k.box(0, 2.75, 0.45, 2.3, 0.45, 0.1, PANE, { fore: 0.22 })
  for (const side of [-1, 1]) k.rod([side * 1.15, 2.4, 2.4], [side * 0.9, 3.7, 2.9], 0.06, WHITE)
  k.box(0, 3.62, 2.9, 1.9, 0.12, 0.3, WHITE)
  k.box(0, 0.3, 5.45, 3, 0.14, 0.7, DECK)
  if (!detail) return lamps(3.3, 1.5, -2.2, [0, 3.85, 2.9], [0, 1.2, 5.3])
  for (const side of [-1, 1]) {
    rail(
      k,
      [1.2, -1.6, -3.4, -4.7, -5.2].map((z): P => [side * Math.max(0.05, h.side(z).x - 0.14), h.side(z).y, z]),
      0.6,
      1.1,
    )
    for (const z of [0, 2.8])
      k.add(new T.CylinderGeometry(0.11, 0.11, 0.6, 6), WHITE, side * (h.side(z).x + 0.08), 0.62, z)
    k.box(side * 0.85, 0.93, 3.6, 0.6, 0.45, 1.5, CREAM)
  }
  // sun pads forward, outboard of the hatch
  k.box(0, 0.93, -2.9, 1.5, 0.12, 1.6, { c: '#c4b391' })
  k.box(0, 1.05, -3.85, 0.6, 0.08, 0.6, PANE)
  person(k, 0.55, 2.4, 0.95, 4, true)
  person(k, -0.55, 2.4, 1.6, 0, true)
  person(k, -0.2, 0.93, 4.2, 2)
  buoy(k, 1.36, 1.6, 2.2, Math.PI / 2)
  return lamps(3.3, 1.5, -2.2, [0, 3.85, 2.9], [0, 1.2, 5.3])
}

/** A two-sided sail between three or more points, with a little belly. */
function sail(k: Mason, head: P, tack: P, clew: P, belly: number, rows: number, look: Look, stripe: Look) {
  const at = (u: number, v: number): P => {
    const foot: P = [
      tack[0] + (clew[0] - tack[0]) * u,
      tack[1] + (clew[1] - tack[1]) * u,
      tack[2] + (clew[2] - tack[2]) * u,
    ]
    const p = foot.map((c, i) => c + (head[i] - c) * v) as P
    p[0] += belly * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, v * 0.85 + 0.1))
    return p
  }
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < 4; c++) {
      const a = at(c / 4, r / rows),
        b = at((c + 1) / 4, r / rows),
        d = at((c + 1) / 4, (r + 1) / rows),
        e = at(c / 4, (r + 1) / rows)
      const cloth = r === rows - 3 ? stripe : look
      k.quad(a, b, d, e, cloth)
      k.quad(a, e, d, b, cloth)
    }
}

/** 11 m sloop under main and jib. */
const yacht: Build = (k, paint, detail, tack) => {
  const h = hull(
    k,
    {
      length: 11,
      beam: 3.4,
      freeboard: 0.95,
      draught: 0.7,
      sheer: 0.22,
      well: 0.12,
      stern: 0.62,
      paint,
      deck: DECK,
    },
    detail ? 16 : 7,
  )
  k.box(0, 0.83, -0.4, 2.1, 0.55, 3.9, WHITE, { fore: 0.8, aft: 0.1, in: 0.22 })
  for (const side of [-1, 1]) k.box(side * 0.97, 1.0, -0.2, 0.04, 0.2, 2.2, LIT)
  k.rod([0, 0.9, -0.9], [0, 14.2, -0.9], 0.085, CREAM, 6)
  k.rod([0, 2.15, -0.85], [0.55 * tack, 2.2, 3.5], 0.07, CREAM, 5)
  const cloth: Look = { c: '#efe9da', glow: -0.3 }
  sail(k, [0, 13.9, -0.82], [0, 2.3, -0.82], [0.55 * tack, 2.35, 3.4], 0.5 * tack, detail ? 10 : 5, cloth, {
    ...paint,
    glow: -0.3,
  })
  sail(k, [0, 11.6, -1.1], [0, 1.25, -5.3], [0.75 * tack, 1.7, -0.5], 0.42 * tack, detail ? 8 : 4, cloth, cloth)
  if (!detail) return lamps(3, 1.3, -2.6, [0, 14.35, -0.9], [0, 1.3, 5.4])
  k.rod([0, 1.2, -5.45], [0, 14.1, -0.9], 0.018, STEEL, 3)
  k.rod([0, 14.1, -0.9], [0, 1.1, 5.4], 0.018, STEEL, 3)
  for (const side of [-1, 1]) {
    k.rod([side * 1.55, 0.95, -0.9], [0, 10.5, -0.9], 0.018, STEEL, 3)
    rail(
      k,
      [-5.2, -3, 0, 3, 5.3].map((z): P => [side * Math.max(0.05, h.side(z).x - 0.1), h.side(z).y, z]),
      0.55,
      1.6,
    )
    // cockpit coamings
    k.box(side * 0.85, 0.83, 3.2, 0.3, 0.32, 2.4, WHITE)
  }
  k.add(new T.TorusGeometry(0.42, 0.04, 4, 12), STEEL, 0, 1.55, 3.9)
  person(k, 0.55, 0.85, 3.6, 1, true)
  person(k, -0.7, 0.85, 2.6, 3, true)
  buoy(k, -1, 1.5, 5.1)
  return lamps(3, 1.3, -2.6, [0, 14.35, -0.9], [0, 1.3, 5.4])
}

/** 14 m harbour tug: high bow, tyres round the rail, glazed wheelhouse. */
const tug: Build = (k, paint, detail) => {
  const h = hull(
    k,
    {
      length: 14,
      beam: 5,
      freeboard: 1.3,
      draught: 1.2,
      sheer: 0.45,
      well: 0.42,
      stern: 0.82,
      paint,
      deck: { c: '#54595b' },
    },
    detail ? 18 : 8,
  )
  const orange: Look = { c: '#d96a1f' }
  house(k, 0, 0.88, -1.4, 3.3, 1.9, 4.2, WHITE, { fore: 0.2, posts: 1.4, roof: orange, detail })
  house(k, 0, 2.88, -2, 2.6, 2, 2.3, WHITE, { fore: -0.18, posts: 0.75, roof: orange, lip: 0.24, detail })
  for (const side of [-1, 1]) {
    k.box(side * 0.8, 2.85, 0.35, 0.55, 2.1, 0.65, { c: '#1f2326', heat: 0.5 }, { in: 0.05 })
    k.box(side * 0.8, 4.95, 0.35, 0.56, 0.35, 0.66, { c: '#b0351f', heat: 0.9 })
  }
  k.rod([0, 4.98, -1.9], [0, 7.6, -1.7], 0.08, STEEL, 5)
  k.box(0, 6.4, -1.8, 1.3, 0.12, 0.22, WHITE)
  // towing bitts and the engine casing aft
  k.box(0, 0.88, 1.5, 1.9, 0.65, 1.4, { c: '#3a4044', heat: 0.55 })
  k.add(new T.CylinderGeometry(0.24, 0.3, 0.9, 9), DARK, 0, 1.3, 3.6)
  k.box(0, 1.55, 3.6, 1.3, 0.18, 0.2, DARK)
  if (!detail) return lamps(3.4, 4.2, -2.6, [0, 7.7, -1.7], [0, 1.8, 6.9])
  for (const side of [-1, 1]) {
    for (let z = -4.4; z <= 5.4; z += 1.4)
      k.add(
        new T.TorusGeometry(0.36, 0.17, 5, 9),
        RUBBER,
        side * (h.side(z).x + 0.12),
        h.side(z).y - 0.5,
        z,
        new T.Euler(0, Math.PI / 2, 0),
      )
    rail(
      k,
      [
        [side * 1.75, 2.88, -3.2],
        [side * 1.75, 2.88, 0.7],
      ],
      0.85,
      1.3,
    )
    buoy(k, side * 1.69, 1.75, -0.2, Math.PI / 2)
  }
  // the pudding fender on the stem
  k.add(
    new T.TorusGeometry(1.05, 0.26, 6, 12, Math.PI),
    RUBBER,
    0,
    1.35,
    -6.15,
    new T.Euler(-Math.PI / 2, 0, 0),
  )
  k.add(new T.TorusGeometry(0.5, 0.11, 5, 12), { c: '#c6b287' }, 0, 0.98, 4.9, new T.Euler(Math.PI / 2, 0, 0))
  person(k, 1.2, 0.88, 2.9, 0)
  return lamps(3.4, 4.2, -2.6, [0, 7.7, -1.7], [0, 1.8, 6.9])
}

/** 9 m potting boat: wheelhouse forward, a working deck full of gear. */
const fisher: Build = (k, paint, detail) => {
  const h = hull(
    k,
    {
      length: 9,
      beam: 3.2,
      freeboard: 1,
      draught: 0.65,
      sheer: 0.5,
      well: 0.45,
      stern: 0.84,
      paint,
      deck: { c: '#7d7466' },
    },
    detail ? 14 : 7,
  )
  house(k, 0, 0.55, -1.35, 1.9, 2.05, 1.9, CREAM, { fore: -0.14, posts: 0.9, roof: paint, detail })
  k.rod([0, 2.7, -1], [0, 4.7, -0.9], 0.055, STEEL, 5)
  const crates = ['#2f6f9e', '#c9762a', '#3d7a55', '#8b8f92']
  for (const [i, [x, y, z]] of [
    [-0.8, 0.55, 2.9],
    [0, 0.55, 3],
    [0.8, 0.55, 2.85],
    [-0.75, 1.01, 2.9],
    [0.75, 0.55, 1.95],
  ].entries())
    k.box(x, y, z, 0.7, 0.45, 0.8, { c: crates[i % 4] })
  // the hauler's arm over the side
  k.rod([0.9, 0.55, 0.5], [1.1, 2.4, 0.5], 0.08, STEEL)
  k.rod([1.1, 2.4, 0.5], [2, 2.05, 0.5], 0.06, STEEL)
  if (!detail) return lamps(2.6, 1.7, -2.2, [0, 4.8, -0.9], [0, 1.45, 4.4])
  k.add(new T.SphereGeometry(0.62, 8, 5).scale(1.1, 0.55, 1.1), { c: '#28433b' }, -0.6, 0.85, 1.4)
  for (const [x, z, y] of [
    [-1.3, 0.3, 1.4],
    [-1.38, 0.95, 1.35],
    [0.5, -0.2, 0.82],
    [1.28, 3.9, 1.35],
  ])
    k.add(new T.SphereGeometry(0.25, 8, 6), RING, x, y, z)
  for (const side of [-1, 1])
    for (const z of [-0.6, 1.6, 3.4])
      k.add(new T.CylinderGeometry(0.12, 0.12, 0.55, 6), RUBBER, side * (h.side(z).x + 0.06), 0.6, z)
  person(k, 0.55, 0.55, 0.9, 2)
  person(k, -0.3, 0.55, 2.1, 1)
  return lamps(2.6, 1.7, -2.2, [0, 4.8, -0.9], [0, 1.45, 4.4])
}

const builds: Record<Kind, Build> = { ferry, cruiser, yacht, tug, fisher }

export function makeCraftModel(kind: Kind, paint: string, detail: boolean, tack = 1): CraftModel {
  const k = mason()
  const lamps = builds[kind](k, { c: paint }, detail, tack)
  return { geometry: k.geometry(), lamps }
}
