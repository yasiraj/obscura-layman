/**
 * Tree shapes. Each is a short trunk and a crown of small leaf sprays cut from scanned trees (scripts/strike/trees.mjs),
 * turned to the viewer in the shader, so a crown has depth from any height and never flips between pictures.
 */
import * as T from 'three'
import { random } from '../util'

/** The atlas has 8 x 4 cells. */
const COLS = 8,
  ROWS = 4
/** vertex kinds, in info.z */
const SOLID = 0,
  SPRAY = 1,
  LEAF = 2

export type Form = {
  /** Full, middle and sparse versions, sharing their vertices. */
  levels: T.BufferGeometry[]
  /** Share of the sprays each level keeps */
  keep: number[]
  height: number
}

type V = [number, number, number]

class Builder {
  position: number[] = []
  normal: number[] = []
  uv: number[] = []
  /** Offset of a spray corner from its centre, in metres */
  card: number[] = []
  /** shade, rank (0 drawn always .. 1 first to go), kind, wind */
  info: number[] = []
  index: number[] = []
  vertex(p: V, n: V, uv: [number, number], card: [number, number], info: [number, number, number, number]) {
    this.position.push(...p)
    this.normal.push(...n)
    this.uv.push(...uv)
    this.card.push(...card)
    this.info.push(...info)
    return this.position.length / 3 - 1
  }
}

const cellUV = (col: number, row: number, u: number, v: number, wide = 1): [number, number] => [
  (col + u * wide) / COLS,
  // The picture's top row is at v = 1.
  1 - (row + 1 - v) / ROWS,
]

/** A tapering, gently bent trunk textured with bark. */
function trunk(b: Builder, height: number, radius: number, lean = 0, sides = 5, rings = 2) {
  const at: number[][] = []
  for (let r = 0; r <= rings; r++) {
    const t = r / rings,
      ring: number[] = []
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2,
        c = Math.cos(a),
        q = Math.sin(a),
        k = radius * (1 - t * 0.4) * (r ? 1 : 1.18)
      ring.push(
        b.vertex(
          [c * k + lean * t * t, t * height, q * k],
          [c, 0.15, q],
          cellUV(4, 3, 0.04 + (s / sides) * 0.92, 0.04 + t * 0.92),
          [0, 0],
          [0.9 + 0.1 * t, 0, SOLID, t * t * 0.3],
        ),
      )
    }
    at.push(ring)
  }
  for (let r = 0; r < rings; r++)
    for (let s = 0; s < sides; s++)
      b.index.push(at[r][s], at[r + 1][s], at[r][s + 1], at[r][s + 1], at[r + 1][s], at[r + 1][s + 1])
}

/** A tapering three-sided bough from the trunk into the crown, seen from below and between the leaves. */
function bough(b: Builder, from: V, to: V, radius: number) {
  const first = b.position.length / 3,
    [dx, dy, dz] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]],
    flat = Math.hypot(dx, dz) || 1,
    // Two directions across the bough
    side: V = [-dz / flat, 0, dx / flat],
    over = unit(-dx * dy, flat * flat, -dz * dy)
  for (const [t, at] of [
    [0, from],
    [1, to],
  ] as [number, V][])
    for (let s = 0; s < 4; s++) {
      const a = (s / 3) * Math.PI * 2,
        c = Math.cos(a),
        q = Math.sin(a),
        k = radius * (1 - t * 0.65),
        n: V = [side[0] * c + over[0] * q, side[1] * c + over[1] * q, side[2] * c + over[2] * q]
      b.vertex(
        [at[0] + n[0] * k, at[1] + n[1] * k, at[2] + n[2] * k],
        n,
        cellUV(4, 3, 0.04 + (s / 3) * 0.92, 0.1 + t * 0.6),
        [0, 0],
        [0.85, 0, SOLID, 0.3 + t * 0.25],
      )
    }
  for (let s = 0; s < 3; s++) {
    const p = first + s,
      q = p + 4
    b.index.push(p, p + 1, q, p + 1, q + 1, q)
  }
}

type Spray = { p: V; size: number; cell: [number, number]; n: V; shade: number; roll: number; flip: boolean }
function spray(b: Builder, s: Spray, rank: number, height: number) {
  const h = s.size / 2,
    c = Math.cos(s.roll),
    q = Math.sin(s.roll),
    first = b.position.length / 3
  for (const [u, v] of [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ]) {
    const x = (u * 2 - 1) * h,
      y = (v * 2 - 1) * h
    b.vertex(
      s.p,
      s.n,
      cellUV(...s.cell, s.flip ? 1 - u : u, v),
      [x * c - y * q, x * q + y * c],
      [s.shade, rank, SPRAY, Math.min(1, Math.max(0, s.p[1] / height))],
    )
  }
  b.index.push(first, first + 1, first + 2, first, first + 2, first + 3)
}

const unit = (x: number, y: number, z: number): V => {
  const l = Math.hypot(x, y, z) || 1
  return [x / l, y / l, z / l]
}

type Crown = {
  seed: number
  count: number
  /** Centre height, half width and half height of the crown */
  at: number
  wide: number
  tall: number
  size: number
  row: number
  cells: number[]
  /** how much the sprays stay the right way up */
  upright?: number
}
/** Sprays spread evenly over and just inside a lumpy ellipsoid, with a few darker ones at the heart. */
function crown(b: Builder, o: Crown, height: number) {
  const rnd = random(o.seed),
    list: Spray[] = []
  const golden = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < o.count; i++) {
    const inner = i >= o.count * 0.8
    // Mostly the top and flanks: the underside is rarely seen.
    const y = inner ? rnd() * 0.8 - 0.4 : 1 - ((i + 0.5) / (o.count * 0.8)) * 1.55,
      r = Math.sqrt(Math.max(0, 1 - y * y)),
      a = i * golden + rnd() * 0.7,
      // Boughs: the crown bulges in a few directions and is hollow between them.
      lobe = 1 + 0.24 * Math.sin(a * 3 + o.seed) * r + 0.12 * Math.sin(y * 5 + a * 2),
      out = inner ? 0.3 : (0.66 + rnd() * 0.3) * lobe
    const x = Math.cos(a) * r,
      z = Math.sin(a) * r
    const up = (y + 0.55) / 1.55
    list.push({
      p: [x * out * o.wide, o.at + y * out * o.tall, z * out * o.wide],
      size: o.size * (inner ? 1.2 : 0.82 + rnd() * 0.36),
      cell: [o.cells[Math.floor(rnd() * o.cells.length)], o.row],
      n: unit(x, y * 1.1 + 0.25, z),
      shade: inner ? 0.42 : 0.5 + 0.5 * Math.min(1, up * 0.85 + rnd() * 0.25),
      roll: (rnd() - 0.5) * 6.28 * (1 - (o.upright ?? 0)),
      flip: rnd() < 0.5,
    })
  }
  // Every third spray first, so a sparse crown is still spread all round.
  const order = list.map((_, i) => i).sort((a, z) => ((a * 7) % list.length) - ((z * 7) % list.length))
  order.forEach((i, k) => spray(b, list[i], k / list.length, height))
}

/** Palm fronds are real strips of leaf, arching out from the head. */
function fronds(b: Builder, top: V, count: number, seed: number) {
  const rnd = random(seed),
    parts = 3
  const coarse: number[] = []
  for (let f = 0; f < count; f++) {
    const a = f * 2.399 + rnd() * 0.3,
      c = Math.cos(a),
      s = Math.sin(a),
      age = f / count,
      lift = 1.15 - age * 1.2 + (rnd() - 0.5) * 0.3,
      len = 3.6 + rnd() * 1.1,
      wide = 0.85 + rnd() * 0.15,
      cell = f % 2 ? 2 : 0
    let r = 0,
      y = 0,
      pitch = lift
    const rows: number[][] = []
    for (let i = 0; i <= parts; i++) {
      const t = i / parts,
        row: number[] = []
      // A shallow V across the frond, so it is never edge on everywhere at once.
      for (const side of [-1, 0, 1]) {
        const w = side * wide * (1 - t * 0.25)
        row.push(
          b.vertex(
            [top[0] + c * r - s * w, top[1] + y - Math.abs(side) * 0.22, top[2] + s * r + c * w],
            unit(
              -c * Math.sin(pitch) - s * side * 0.4,
              Math.cos(pitch) + 0.2,
              -s * Math.sin(pitch) + c * side * 0.4,
            ),
            cellUV(cell, 3, 0.01 + t * 0.98, 0.5 + side * 0.48, 2),
            [0, 0],
            [(0.55 + 0.45 * t) * (1 - age * 0.25), age > 0.82 ? 0.9 : age * 0.25, LEAF, t],
          ),
        )
      }
      rows.push(row)
      r += (Math.cos(pitch) * len) / parts
      y += (Math.sin(pitch) * len) / parts
      pitch -= 0.55 + age * 0.24
    }
    for (let i = 0; i < parts; i++)
      for (let k = 0; k < 2; k++) {
        const p = rows[i][k],
          q = rows[i + 1][k]
        b.index.push(p, q, p + 1, p + 1, q, q + 1)
      }
    // Far off: two flat pieces to a frond, on the same points
    for (const [from, to] of [
      [0, 1],
      [1, parts],
    ]) {
      const p = rows[from],
        q = rows[to]
      coarse.push(p[0], q[0], p[2], p[2], q[0], q[2])
    }
  }
  return coarse
}

function finish(
  b: Builder,
  height: number,
  fixed: number,
  sprays: number,
  keep: number[],
  each = 6,
  boughs = 0,
): Form {
  const attributes = {
    position: new T.Float32BufferAttribute(b.position, 3),
    normal: new T.Float32BufferAttribute(b.normal, 3),
    uv: new T.Float32BufferAttribute(b.uv, 2),
    card: new T.Float32BufferAttribute(b.card, 2),
    info: new T.Float32BufferAttribute(b.info, 4),
  }
  const index = new T.Uint16BufferAttribute(b.index, 1)
  let reach = 0
  for (let i = 0; i < b.position.length; i += 3)
    reach = Math.max(reach, Math.hypot(b.position[i], b.position[i + 1] - height / 2, b.position[i + 2]) + 1.8)
  const levels = keep.map((k) => {
    const g = new T.BufferGeometry()
    for (const [name, a] of Object.entries(attributes)) g.setAttribute(name, a)
    g.setIndex(index)
    // Sprays are stored in order of rank, after whatever is always drawn.
    // Fronds are not sprays: they cannot be left out of a shadow.
    g.userData.fixed = each === 6 ? fixed : Infinity
    // Boughs follow the sprays in the list, and only the full crown draws them.
    g.userData.boughs = k === 1 ? boughs : 0
    g.setDrawRange(0, fixed + Math.ceil(sprays * k) * each + (g.userData.boughs as number))
    g.boundingSphere = new T.Sphere(new T.Vector3(0, height / 2, 0), reach)
    return g
  })
  return { levels, keep, height }
}

function leafy(
  height: number,
  stem: (b: Builder) => void,
  o: Crown,
  keep = [1, 0.66, 0.42, 0.28, 0.16],
  fork = 0,
  radius = 0.1,
) {
  const b = new Builder()
  stem(b)
  const fixed = b.index.length
  crown(b, o, height)
  const before = b.index.length
  if (fork) {
    const rnd = random(o.seed + 5)
    for (let i = 0; i < 4; i++) {
      // Three reach out to the sides and one carries on upwards.
      const a = i * 2.1 + rnd() * 0.6,
        out = i === 3 ? 0.12 : 0.55 + rnd() * 0.2
      bough(
        b,
        [0, fork - 0.45 + i * 0.2, 0],
        [
          Math.cos(a) * o.wide * out,
          o.at + o.tall * (i === 3 ? 0.55 : -0.15 + rnd() * 0.45),
          Math.sin(a) * o.wide * out,
        ],
        radius,
      )
    }
  }
  return finish(b, height, fixed, o.count, keep, 6, b.index.length - before)
}

/** Index matches Species in plan.ts: broad, pine, palm, cypress, blossom, scrub. Two shapes of each. */
export function makeForms(): Form[][] {
  const broad = (seed: number, wide: number, tall: number, cells: number[]) =>
    leafy(
      8.2,
      (b) => trunk(b, 4.6, 0.25, 0, 5, 1),
      { seed, count: 22, at: 5.3, wide, tall, size: 3.5, row: 0, cells },
      undefined,
      3.9,
      0.12,
    )
  const pine = (seed: number, height: number, wide: number) => {
    const b = new Builder()
    trunk(b, height - 1.2, 0.22, 0, 4, 1)
    const fixed = b.index.length,
      rnd = random(seed),
      list: Spray[] = []
    const count = 20
    for (let i = 0; i < count; i++) {
      // Whorls that close in towards the tip.
      const t = i / (count - 1),
        a = i * 2.399 + rnd() * 0.5,
        r = wide * (1 - t) ** 0.8 * (0.7 + rnd() * 0.35),
        y = 2 + t * (height - 2.6)
      list.push({
        p: [Math.cos(a) * r * 0.7, y, Math.sin(a) * r * 0.7],
        size: (1.2 + (1 - t) * 2.3) * (0.9 + rnd() * 0.25),
        cell: [Math.floor(rnd() * 4), 1],
        n: unit(Math.cos(a) * 0.8, 0.55 + t * 0.5, Math.sin(a) * 0.8),
        shade: 0.55 + 0.45 * Math.min(1, t + rnd() * 0.3),
        roll: (rnd() - 0.5) * 1.1,
        flip: rnd() < 0.5,
      })
    }
    const order = list.map((_, i) => i).sort((p, q) => ((p * 7) % count) - ((q * 7) % count))
    order.forEach((i, k) => spray(b, list[i], k / count, height))
    return finish(b, height, fixed, count, [1, 0.7, 0.5, 0.3, 0.16])
  }
  const palm = (seed: number, height: number, lean: number, count: number) => {
    const b = new Builder()
    trunk(b, height, 0.22, lean, 5, 3)
    const fixed = b.index.length
    const stem = b.index.slice(),
      coarse = fronds(b, [lean, height, 0], count, seed)
    // Fronds are not thinned far off, since one dropping out would be seen; they only bend less smoothly.
    const form = finish(b, height + 2, fixed, count, [1, 0.5], 36)
    form.levels[1].setIndex([...stem, ...coarse])
    form.levels[1].setDrawRange(0, stem.length + coarse.length)
    return form
  }
  const cypress = (seed: number, height: number, wide: number) => {
    const b = new Builder()
    trunk(b, 2, 0.18, 0, 4, 1)
    const fixed = b.index.length,
      rnd = random(seed),
      list: Spray[] = []
    const count = 19
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1),
        a = i * 2.399,
        r = wide * Math.sin(Math.PI * (0.16 + t * 0.76)),
        // Plumes stand out and draw in, so the outline is ragged rather than turned on a lathe.
        out = r * (0.24 + rnd() * 0.56)
      list.push({
        p: [Math.cos(a) * out, 1.7 + t * (height - 2.6) + (rnd() - 0.5) * 0.5, Math.sin(a) * out],
        size: (r * 1.8 + 0.55) * (0.82 + rnd() * 0.36),
        cell: [4 + Math.floor(rnd() * 4), 1],
        n: unit(Math.cos(a), 0.4 + t * 0.4, Math.sin(a)),
        shade: 0.46 + 0.54 * Math.min(1, t * 0.6 + rnd() * 0.55),
        roll: (rnd() - 0.5) * 0.34,
        flip: rnd() < 0.5,
      })
    }
    const order = list.map((_, i) => i).sort((p, q) => ((p * 5) % count) - ((q * 5) % count))
    order.forEach((i, k) => spray(b, list[i], k / count, height))
    return finish(b, height, fixed, count, [1, 0.75, 0.6, 0.35, 0.2])
  }
  const blossom = (seed: number, cells: number[]) =>
    leafy(
      6.6,
      (b) => trunk(b, 3.4, 0.19, 0, 4, 1),
      { seed, count: 18, at: 4.3, wide: 2.7, tall: 2.1, size: 2.8, row: 2, cells },
      undefined,
      2.9,
      0.09,
    )
  const scrub = (seed: number, wide: number) =>
    leafy(
      2.2,
      () => {},
      { seed, count: 8, at: 0.85, wide, tall: 0.8, size: 1.8, row: 2, cells: [4, 5, 6, 7] },
      [1, 0.75, 0.5, 0.25],
    )
  return [
    [broad(3, 3.1, 2.7, [0, 1, 2, 3, 4, 5]), broad(21, 2.6, 3.0, [3, 4, 5, 6, 7])],
    [pine(5, 10, 2.7), pine(31, 8.6, 3.1)],
    [palm(7, 8.4, 0.5, 11), palm(43, 6.8, -0.3, 10)],
    [cypress(9, 10, 1.25), cypress(17, 8, 1.1)],
    [blossom(13, [0, 1, 2, 3]), blossom(29, [1, 2, 3, 0])],
    [scrub(11, 1.5), scrub(12, 1.15)],
  ]
}
