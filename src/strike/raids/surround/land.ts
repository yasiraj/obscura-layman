/** Ground, roads, rocks, hills and everything that grows. */
import { clamp, smooth } from '../../util'
import type { Plan } from '../layout'
import { bay, cellName } from '../layout'
import {
  Kind,
  layerNames,
  mat,
  metres,
  shaded,
  toned,
  type Kit,
  type LayerName,
  type Mat,
  type V3,
} from './kit'

export type Side = 'N' | 'S' | 'E' | 'W'
/** Stand on the middle of one edge: +z runs into the plan, x along the edge, and -z out into the district. */
export function from(k: Kit, side: Side, make: () => void) {
  const [x, z, yaw] = {
    N: [k.width / 2, 0, 0],
    S: [k.width / 2, k.depth, Math.PI],
    W: [0, k.depth / 2, Math.PI / 2],
    E: [k.width, k.depth / 2, -Math.PI / 2],
  }[side]
  k.at(x, 0, z, yaw, make)
}

/** Smooth wandering value about 0, roughly -1 to 1. */
export const roll = (x: number, z: number, s = 0) =>
  (Math.sin(x * 0.071 + s) * Math.cos(z * 0.063 - s * 1.7) +
    Math.sin(x * 0.17 + z * 0.11 + s * 2.3) * 0.5 +
    Math.sin(x * 0.39 - z * 0.33 + s) * 0.22) /
  1.5
const ridge = (a: number, r: number, s: number) =>
  1 -
  Math.abs(Math.sin(a * 3.1 + s + Math.sin(r * 0.03 + s) * 0.7)) * 0.5 -
  Math.abs(Math.sin(a * 7.7 + s * 2.1 + r * 0.021)) * 0.3 -
  Math.abs(Math.sin(a * 19 + r * 0.07 + s)) * 0.14

export function openTo(plan: Plan) {
  const has = (x: number, z: number) => plan.byCell.has(cellName(Math.floor(x / bay), Math.floor(z / bay)))
  /** Metres to the nearest cell a player can stand in */
  const edge = (x: number, z: number) => {
    let d = 1e9
    for (const c of plan.cells)
      d = Math.min(d, Math.hypot(Math.max(0, Math.abs(x - c.x) - 4), Math.max(0, Math.abs(z - c.z) - 4)))
    return d
  }
  return { has, edge }
}

export type GroundLook = {
  a: LayerName
  b: LayerName
  tint: string
  /** Share of the second picture, and height above the floor, given metres to the nearest room */
  mix: (x: number, z: number, edge: number) => number
  high?: (x: number, z: number, edge: number) => number
  /** Leave out, such as open water */
  gone?: (x: number, z: number) => boolean
  reach?: number
}
const lines = (len: number, reach: number) => {
  const out: number[] = []
  for (let v = -reach; v < -22; v += Math.max(3, (-v - 16) * 0.16)) out.push(v)
  for (let v = -22; v <= len + 22; v += 2) out.push(v)
  const right = out.filter((v) => v < -22).map((v) => len - v)
  return [...out, ...right.reverse()].sort((a, b) => a - b)
}
export function ground(k: Kit, plan: Plan, o: GroundLook) {
  const { has, edge } = openTo(plan)
  const xs = lines(k.width, o.reach ?? 120),
    zs = lines(k.depth, o.reach ?? 120)
  const m: Mat = { ...mat(o.a, o.tint, 0.92, layerNames.indexOf(o.b) / 255, Kind.ground) }
  k.used.add(o.b)
  const s = 1 / metres(o.a)
  const high = xs.map((x) =>
    zs.map((z) => {
      const e = edge(x, z)
      // The seam against walls and quays always sits just under the floor.
      return -0.06 + (o.high?.(x, z, e) ?? 0) * smooth(0, 5, e)
    }),
  )
  const ids = xs.map(() => new Array<number>(zs.length).fill(-1))
  const id = (i: number, j: number) => {
    if (ids[i][j] >= 0) return ids[i][j]
    const x = xs[i],
      z = zs[j]
    const [a, b, c, d] = [
      Math.max(0, i - 1),
      Math.min(xs.length - 1, i + 1),
      Math.max(0, j - 1),
      Math.min(zs.length - 1, j + 1),
    ]
    const nx = (high[a][j] - high[b][j]) / (xs[b] - xs[a]),
      nz = (high[i][c] - high[i][d]) / (zs[d] - zs[c]),
      l = Math.hypot(nx, 1, nz)
    let ao = 1
    for (const f of k.feet) {
      const dx = x - f.x,
        dz = z - f.z
      if (Math.abs(dx) > 30 || Math.abs(dz) > 30) continue
      const u = Math.abs(dx * f.c - dz * f.s) - f.w,
        v = Math.abs(dx * f.s + dz * f.c) - f.d
      const gap = Math.hypot(Math.max(0, u), Math.max(0, v))
      ao = Math.min(ao, 0.42 + 0.58 * smooth(-0.5, 3.4, gap))
    }
    const e = edge(x, z)
    ao = Math.min(ao, 0.6 + 0.4 * smooth(0, 2.4, e))
    return (ids[i][j] = k.vertex(
      [x, high[i][j], z],
      [nx / l, 1 / l, nz / l],
      x * s,
      z * s,
      m,
      clamp(o.mix(x, z, e)),
      ao,
    ))
  }
  for (let i = 0; i < xs.length - 1; i++)
    for (let j = 0; j < zs.length - 1; j++) {
      const x = (xs[i] + xs[i + 1]) / 2,
        z = (zs[j] + zs[j + 1]) / 2
      if (has(x, z) || o.gone?.(x, z)) continue
      const [p, q, r, t] = [id(i, j), id(i, j + 1), id(i + 1, j + 1), id(i + 1, j)]
      k.idx.push(p, q, r, p, r, t)
    }
}

/** Flat strip of paving in the present frame, cut finely enough to carry lamp light. */
export function pave(
  k: Kit,
  a: LayerName,
  b: LayerName,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y: number,
  tint = '#bcbcbc',
  share = 0.35,
) {
  const m = mat(a, tint, 0.9, layerNames.indexOf(b) / 255, Kind.ground)
  k.used.add(b)
  const s = 1 / metres(a)
  const cuts = (l: number, h: number, f: (v: number) => number) => {
    const out = [l]
    while (out[out.length - 1] < h - 0.01) {
      const v = out[out.length - 1]
      const step = f(v)
      out.push(h - v < step * 1.4 ? h : v + step)
    }
    return out
  }
  const xs = cuts(x0, x1, (x) => clamp(k.gap(x, (z0 + z1) / 2) * 0.16, 2, 9)),
    zs = cuts(z0, z1, () => 2.6)
  const first = k.pos.length / 3
  xs.forEach((x) =>
    zs.forEach((z) => k.vertex([x, y, z], [0, 1, 0], x * s, z * s, m, clamp(share + (k.rnd() - 0.5) * 0.7), 1)),
  )
  const n = zs.length
  for (let i = 0; i < xs.length - 1; i++)
    for (let j = 0; j < n - 1; j++) {
      const p = first + i * n + j
      k.idx.push(p, p + 1, p + n + 1, p, p + n + 1, p + n)
    }
}

const white = mat('flat', '#b9b7ad', 0.75)
/** Two-lane street along x with its near kerb at z and the far one `wide` further out, pavements both sides. */
export function street(k: Kit, a: number, b: number, z: number, wide = 7, near = 2.4, far = 2.6) {
  pave(k, 'road', 'asphalt', a, b, z - wide, z, -0.025, '#8f8f90', 0.3)
  const kerb = mat('concrete', '#a3a29a', 0.85),
    len = b - a,
    mid = (a + b) / 2
  for (const [z0, z1, face] of [
    [z, z + near, z + 0.08],
    [z - wide - far, z - wide, z - wide - 0.08],
  ]) {
    if (z1 - z0 < 0.1) continue
    pave(k, 'slabs', 'pavers', a, b, z0, z1, 0.09, '#a7a49b', 0.12)
    k.box(kerb, mid, -0.05, face, len, 0.155, 0.17)
  }
  for (let x = a + 1; x < b - 2; x += 5)
    k.quad(
      white,
      [x, -0.008, z - wide / 2 + 0.06],
      [x + 2.4, -0.008, z - wide / 2 + 0.06],
      [x + 2.4, -0.008, z - wide / 2 - 0.06],
      [x, -0.008, z - wide / 2 - 0.06],
    )
  for (const e of [z - 0.28, z - wide + 0.28])
    k.quad(white, [a, -0.01, e + 0.05], [b, -0.01, e + 0.05], [b, -0.01, e - 0.05], [a, -0.01, e - 0.05])
  for (let i = 0; i < len / 22; i++) {
    const x = k.range(a + 2, b - 2)
    k.rod(
      mat('plate', '#5a5b5a', 0.6, 0.6),
      [x, -0.03, z - wide * 0.3],
      [x, -0.012, z - wide * 0.3],
      0.33,
      0.33,
      14,
      true,
    )
  }
}
export function zebra(k: Kit, x: number, z: number, wide = 7) {
  for (let v = 0.45; v < wide - 0.4; v += 0.95)
    k.quad(
      white,
      [x - 1.5, -0.006, z - v],
      [x + 1.5, -0.006, z - v],
      [x + 1.5, -0.006, z - v - 0.48],
      [x - 1.5, -0.006, z - v - 0.48],
    )
}

const bark = mat('boards', '#948d84', 0.98)
const greens: V3[] = [
  [166, 178, 152],
  [182, 186, 164],
  [150, 168, 146],
  [190, 184, 154],
]
const needles: V3[] = [
  [128, 158, 146],
  [142, 168, 148],
  [118, 146, 138],
]
const lit = (k: Kit, base = greens): V3 => {
  const c = k.pick(base),
    v = k.range(0.86, 1.14)
  return c.map((x) => Math.min(255, x * v)) as V3
}
/** Spruce or fir. `bare` lifts the crown to leave a tall trunk, as in old forest. */
export function spruce(
  k: Kit,
  x: number,
  z: number,
  h: number,
  o: { bare?: number; y?: number; wide?: number } = {},
) {
  k.at(x, (o.y ?? 0) - 0.15, z, k.range(0, 6.28), () => {
    const gap = k.gap(),
      near = gap < 13 ? 2 : gap < 30 ? 1 : 0
    const R = (o.wide ?? h * 0.21) * k.range(0.85, 1.15),
      lo = o.bare ?? h * 0.12,
      r = h * 0.0165 + 0.05,
      lean = k.range(-0.02, 0.02) * h
    const at = (y: number): number => lean * (y / h) ** 1.6
    if (near) {
      const cuts = [0, 0.05, 0.3, 0.6, 1]
      for (let i = 0; i < 4; i++) {
        const [p, q] = [cuts[i] * h * 0.94, cuts[i + 1] * h * 0.94]
        const g = (t: number) => r * (t < 0.02 ? 1.55 : 1 - t * 0.9)
        k.rod(bark, [at(p), p, 0], [at(q), q, 0], g(cuts[i]), g(cuts[i + 1]), near > 1 ? 10 : 6)
      }
      if (near > 1) k.foot(r * 2, r * 2)
      // Dead twigs under the crown
      if (lo > 2)
        for (let i = 0; i < near * 6; i++) {
          const y = k.range(1.6, lo + 1),
            a = k.range(0, 6.28),
            l = k.range(0.4, 1.3)
          k.twig(
            toned(bark, 0.7),
            [at(y), y, 0],
            [at(y) + Math.cos(a) * l, y - l * k.range(0, 0.35), Math.sin(a) * l],
            0.02,
            0.006,
            3,
          )
        }
    } else k.rod(bark, [0, 0, 0], [at(h * 0.8), h * 0.8, 0], r, r * 0.3, 4)
    const tiers = Math.max(near ? 11 : 7, Math.round((h - lo) * [0.95, 1.5, 2.1][near])),
      tone = lit(k, needles)
    for (let i = 0; i < tiers; i++) {
      const t = i / tiers,
        y = lo + (h - lo) * (t * 0.97),
        reach = R * (1 - t) ** 0.85 * (t < 0.12 ? 0.75 : 1),
        arms = Math.max(2, Math.round([3.4, 4.5, 5.6][near] * (1 - t * 0.45)))
      for (let j = 0; j < arms; j++) {
        const a = i * 2.4 + (j / arms) * 6.283 + k.range(-0.3, 0.3),
          len = reach * k.range(0.72, 1.12),
          [c, s] = [Math.cos(a), Math.sin(a)]
        if (near > 1 && t < 0.75)
          k.twig(
            toned(bark, 0.75),
            [at(y), y, 0],
            [at(y) + c * len * 0.85, y - len * 0.24, s * len * 0.85],
            0.026,
            0.008,
            3,
          )
        const steps = near && len > 1 ? 2 : 1
        for (let q = 0; q < steps; q++) {
          const f = steps === 1 ? 0.55 : q ? 0.92 : 0.45,
            size = (len * (steps === 1 ? 1.55 : 1.05) + 0.5) * k.range(0.85, 1.15)
          k.spray(
            [at(y) + c * len * f, y - len * 0.27 * f, s * len * f],
            [c * 0.75, 0.62, s * 0.75],
            size,
            [Math.floor(k.rnd() * 4), 1],
            {
              shade: 0.42 + 0.5 * f * (0.55 + 0.45 * t) + k.range(0, 0.1),
              wind: 0.15 + t * 0.7,
              tone,
              // Boughs lie in flat shelves that hang at the sides
              squat: 0.52,
              roll: k.range(-0.34, 0.34),
            },
          )
        }
      }
    }
    for (const [d, s] of [
      [0.95, 1.25],
      [0.45, 0.8],
    ])
      k.spray([at(h), h - d, 0], [0, 1, 0], s, [2, 1], { squat: 0.8, shade: 0.9, wind: 0.95, tone })
    k.spray([at(h), h - 0.2, 0], [0, 1, 0], 0.9, [4, 1], { roll: 0, shade: 0.95, wind: 0.95, tone })
  })
}
/** Broad tree: a forked trunk and a lumpy crown. `warm` turns it toward autumn. */
export function broad(
  k: Kit,
  x: number,
  z: number,
  h: number,
  o: { y?: number; warm?: number; olive?: boolean } = {},
) {
  k.at(x, (o.y ?? 0) - 0.1, z, k.range(0, 6.28), () => {
    const gap = k.gap(),
      near = gap < 18 ? 2 : gap < 42 ? 1 : 0
    const fork = h * (o.olive ? 0.22 : 0.33),
      R = h * (o.olive ? 0.5 : 0.36),
      r = h * (o.olive ? 0.045 : 0.024) + 0.05
    k.rod(bark, [0, 0, 0], [0, 0.35, 0], r * 1.45, r, near ? 9 : 5)
    k.rod(bark, [0, 0.35, 0], [0.1, fork, 0.05], r, r * 0.8, near ? 9 : 5)
    // Far off the boughs are left out, so the stem itself runs up into the leaves.
    if (!near) k.rod(bark, [0.1, fork, 0.05], [0, h * 0.66, 0], r * 0.8, r * 0.3, 4)
    if (near > 1) k.foot(r * 2, r * 2)
    const lobes: V3[] = []
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4 + k.range(-0.4, 0.4),
        e = i < 5 ? k.range(0.42, 0.72) : 0.1
      const p: V3 = [Math.cos(a) * R * e, h * (i < 5 ? k.range(0.55, 0.78) : 0.84), Math.sin(a) * R * e]
      lobes.push(p)
      if (near) k.twig(bark, [0.1, fork - 0.1, 0.05], p, r * 0.55, r * 0.14, near > 1 ? 6 : 4)
    }
    const warm: V3[] = [
      [255, 176, 92],
      [240, 150, 74],
      [226, 196, 110],
    ]
    const tone = lit(k, o.warm && k.chance(o.warm) ? warm : o.olive ? [[176, 184, 172]] : greens)
    const each = [5, 12, 26][near],
      size = [R * 0.95, R * 0.6, R * 0.42][near],
      row = o.olive ? 2 : 0
    for (const [n, p] of lobes.entries())
      for (let i = 0; i < each; i++) {
        const y = 1 - ((i + 0.5) / each) * 1.7,
          c = Math.sqrt(Math.max(0, 1 - y * y)),
          a = i * 2.4 + n,
          e = R * 0.5 * k.range(0.72, 1.05)
        const q: V3 = [p[0] + Math.cos(a) * c * e, p[1] + y * e * 0.8, p[2] + Math.sin(a) * c * e]
        const out: V3 = [q[0], q[1] - h * 0.62, q[2]],
          l = Math.hypot(...out) || 1
        k.spray(
          q,
          [out[0] / l, out[1] / l, out[2] / l],
          size * k.range(0.8, 1.2),
          [row ? 4 + Math.floor(k.rnd() * 4) : Math.floor(k.rnd() * 6), row],
          {
            shade: clamp(0.5 + (l / R) * 0.38 + (q[1] / h - 0.6) * 0.4),
            wind: 0.4 + (q[1] / h) * 0.5,
            tone,
          },
        )
      }
  })
}
export function cypress(k: Kit, x: number, z: number, h: number, y = 0) {
  k.at(x, y - 0.1, z, k.range(0, 6), () => {
    const near = k.gap() < 24
    k.rod(bark, [0, 0, 0], [0, 1.4, 0], 0.17, 0.14, 7)
    k.foot(0.8, 0.8)
    const n = Math.round(h * (near ? 12 : 5)),
      R = h * 0.085 + 0.16,
      tone: V3 = [150, 158, 140]
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n,
        a = i * 2.4,
        r = R * Math.sin(Math.PI * (0.16 + t * 0.8)) ** 0.75 * k.range(0.2, 0.8)
      k.spray(
        [Math.cos(a) * r, 0.5 + t * (h - 0.9), Math.sin(a) * r],
        [Math.cos(a) * 0.9, 0.35, Math.sin(a) * 0.9],
        (near ? 1.5 : 2.3) * k.range(0.85, 1.15) * (1 - t * 0.3),
        [4 + Math.floor(k.rnd() * 4), 1],
        {
          roll: k.range(-0.25, 0.25),
          shade: 0.42 + 0.5 * k.rnd(),
          wind: t * 0.8,
          tone,
        },
      )
    }
  })
}
export function palm(k: Kit, x: number, z: number, h: number, y = 0) {
  k.at(x, y - 0.1, z, k.range(0, 6.28), () => {
    const lean = k.range(0.2, 0.9),
      trunk = mat('boards', '#a0907c', 0.98)
    k.foot(0.7, 0.7)
    const n = 7
    for (let i = 0; i < n; i++) {
      const p = (t: number): V3 => [lean * t * t, h * t, 0]
      k.rod(trunk, p(i / n), p((i + 1) / n), i ? 0.2 : 0.3, 0.17, 9)
    }
    const near = k.gap() < 34
    for (let f = 0; f < 17; f++) {
      const old = f > 13,
        a = f * 2.4,
        m = mat('flat', old ? '#8f7a4c' : k.pick(['#5d6f35', '#6b7a3c', '#52662f']), 0.6)
      k.at(lean, h, 0, a, () => {
        let r = 0.1,
          v = 0,
          pitch = old ? -0.9 : 1.15 - (f / 14) * 1.25
        const parts = near ? 9 : 5,
          len = k.range(2.7, 3.5)
        for (let i = 0; i < parts; i++) {
          const nr = r + (Math.cos(pitch) * len) / parts,
            nv = v + (Math.sin(pitch) * len) / parts,
            t = (i + 0.5) / parts,
            wide = 0.72 * Math.sin(Math.PI * (0.12 + t * 0.8)) + 0.08
          k.bar(toned(m, 0.9), [r, v, 0], [nr, nv, 0], 0.035)
          for (const s of [-1, 1])
            for (let q = 0; q < (near ? 3 : 1); q++) {
              const e = q / 3,
                br = r + (nr - r) * e,
                bv = v + (nv - v) * e,
                w = near ? 0.05 : 0.2
              k.tri(m, [br, bv, 0], [br + w * 1.6, bv + 0.02, 0], [br + 0.34, bv - 0.25 * wide - 0.1, s * wide])
            }
          r = nr
          v = nv
          pitch -= 0.21
        }
      })
    }
  })
}
export function bush(k: Kit, x: number, z: number, h: number, w = h * 1.2, y = 0) {
  const near = k.gap(x, z) < 20,
    n = near ? 14 : 6,
    tone = lit(k)
  for (let i = 0; i < n; i++) {
    const a = i * 2.4,
      v = 1 - (i + 0.5) / n,
      c = Math.sqrt(1 - v * v)
    k.spray(
      [x + (Math.cos(a) * c * w) / 2.4, y + h * (0.22 + v * 0.55), z + (Math.sin(a) * c * w) / 2.4],
      [Math.cos(a) * c, 0.3 + v, Math.sin(a) * c],
      h * (near ? 0.62 : 0.95) * k.range(0.8, 1.2),
      k.chance(0.5) ? [4 + Math.floor(k.rnd() * 4), 2] : [Math.floor(k.rnd() * 6), 0],
      {
        shade: 0.5 + v * 0.45,
        wind: 0.3,
        tone,
      },
    )
  }
}
/** Clipped hedge along x: a dark core with leaf on every face. */
export function hedge(k: Kit, a: number, b: number, z: number, h: number, w: number) {
  k.box(mat('moss', '#68724e', 1), (a + b) / 2, 0, z, b - a - 0.16, h - 0.2, w * 0.62)
  k.at((a + b) / 2, 0, z, 0, () => k.foot(b - a, w))
  const step = k.gap((a + b) / 2, z) < 20 ? 0.36 : 0.62
  for (let x = a + 0.15; x < b; x += step) {
    for (let y = 0.12; y < h; y += step * 0.8)
      for (const s of [-1, 1])
        k.spray(
          [x + k.range(-0.1, 0.1), Math.min(h - 0.1, y), z + s * (w / 2 + 0.03)],
          [0, 0.25, s],
          step * 1.75,
          [Math.floor(k.rnd() * 6), 0],
          { shade: 0.45 + (y / h) * 0.35, wind: 0.05, tone: [150, 166, 132] },
        )
    for (let u = -w / 2 + 0.15; u < w / 2; u += step)
      k.spray([x, h - 0.08, z + u], [0, 1, 0], step * 1.75, [Math.floor(k.rnd() * 6), 0], {
        shade: 0.95,
        wind: 0.05,
        tone: [158, 172, 138],
      })
  }
}
/** Tufts of real blades. */
export function tuft(k: Kit, x: number, z: number, y: number, h: number, tint: string) {
  for (let i = 0; i < 6; i++) {
    const a = k.range(0, 6.28),
      l = h * k.range(0.6, 1.15),
      b = l * k.range(0.25, 0.75),
      w = 0.012 + h * 0.02,
      [c, s] = [Math.cos(a), Math.sin(a)],
      m = { ...toned(mat('flat', tint, 0.85), k.range(0.75, 1.2)), kind: Kind.blade },
      ox = x + c * 0.06,
      oz = z + s * 0.06
    const mid: V3 = [ox + c * b * 0.35, y + l * 0.62, oz + s * b * 0.35]
    const up: V3 = [0, 1, 0]
    const first = k.pos.length / 3
    // Blades take the light of the ground they stand on, or they would flicker as they turn.
    k.vertex([ox - s * w, y, oz + c * w], up, 0, 0, shaded(m, 0.45))
    k.vertex([ox + s * w, y, oz - c * w], up, 0, 0, shaded(m, 0.45))
    k.vertex([mid[0] + s * w * 0.8, mid[1], mid[2] - c * w * 0.8], up, 0, 0, m)
    k.vertex([mid[0] - s * w * 0.8, mid[1], mid[2] + c * w * 0.8], up, 0, 0, m)
    k.vertex([ox + c * b, y + l * 0.92, oz + s * b], up, 0, 0, m)
    k.idx.push(first, first + 1, first + 2, first, first + 2, first + 3, first + 3, first + 2, first + 4)
  }
}
export function boulder(k: Kit, x: number, y: number, z: number, r: number, tint = '#8f8b83') {
  const s = k.range(0, 9),
    flat = k.range(0.55, 0.85),
    n = r > 1.2 ? 18 : 11,
    rings = r > 1.2 ? 11 : 7
  // Cut faces: every direction is held back by whichever of a few planes it meets first.
  const cuts = Array.from({ length: 9 }, () => {
    const a = k.range(0, 6.28),
      v = k.range(-0.5, 1),
      c = Math.sqrt(1 - v * v)
    return [Math.cos(a) * c, v, Math.sin(a) * c, k.range(0.62, 0.9)]
  })
  const m = mat('crag', tint, 0.95),
    first = k.pos.length / 3
  const at = (i: number, j: number): V3 => {
    const a = ((i % n) / n) * 6.283,
      t = (Math.min(rings, Math.max(0, j)) / rings) * Math.PI
    const d: V3 = [Math.cos(a) * Math.sin(t), Math.cos(t), Math.sin(a) * Math.sin(t)]
    let e = 1
    for (const [u, v, w, l] of cuts) e = Math.min(e, l / Math.max(0.05, d[0] * u + d[1] * v + d[2] * w))
    e *= r * (1 + 0.05 * Math.sin(a * 5 + t * 7 + s) + 0.04 * Math.sin(a * 9 - t * 5 + s))
    return [d[0] * e, d[1] * e * flat, d[2] * e]
  }
  for (let j = 0; j <= rings; j++)
    for (let i = 0; i <= n; i++) {
      const p = at(i, j),
        [a, b, c, d] = [at(i + 1 + n, j), at(i - 1 + n, j), at(i, j + 1), at(i, j - 1)]
      const u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
        v = [c[0] - d[0], c[1] - d[1], c[2] - d[2]]
      const q = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
      const l = Math.hypot(...q)
      const f: V3 = l > 1e-6 ? [q[0] / l, q[1] / l, q[2] / l] : [0, j ? -1 : 1, 0]
      const g = f[0] * p[0] + f[1] * p[1] + f[2] * p[2] < 0 ? -1 : 1
      const size = Math.min(metres('crag'), r * 2.6)
      k.vertex(
        [x + p[0], y + p[1], z + p[2]],
        [f[0] * g, f[1] * g, f[2] * g],
        (p[0] + p[2] * 0.6 + s) / size,
        (p[1] * 1.1 + p[2] * 0.7) / size,
        m,
        0,
        p[1] < -r * 0.1 ? 0.5 : 1,
      )
    }
  for (let j = 0; j < rings; j++)
    for (let i = 0; i < n; i++) {
      const p = first + j * (n + 1) + i,
        q = p + n + 1
      k.idx.push(p, p + 1, q + 1, p, q + 1, q)
    }
}

export type Hills = {
  a: LayerName
  b: LayerName
  tint: string
  from: number
  to: number
  high: number
  seed: number
  mix: (height: number, a: number) => number
  only?: (angle: number) => number
}
/** Hills round the horizon, inside the camera's 260 m. */
export function hills(k: Kit, o: Hills) {
  const N = 132,
    R = 11,
    // Read several times larger than underfoot, or the repeat shows on a whole hillside.
    s = 0.24 / metres(o.a),
    m = mat(o.a, o.tint, 0.95, layerNames.indexOf(o.b) / 255, Kind.ground)
  k.used.add(o.b)
  const y = (i: number, j: number) => {
    const a = (i / N) * Math.PI * 2,
      t = j / R,
      r = o.from + (o.to - o.from) * t
    const shape = t < 0.8 ? smooth(0, 0.8, t) : 1 - (t - 0.8) * 1.2
    // Whole turns only, or the ring would not close.
    const v = ridge(a < 0.0001 ? 0 : a, r, o.seed),
      seam = smooth(0, 0.35, Math.min(a, Math.PI * 2 - a)),
      w = v * seam + ridge(0, r, o.seed) * (1 - seam)
    return -2 + o.high * shape * (0.3 + 0.8 * Math.max(0, w)) * (o.only?.(a) ?? 1)
  }
  const spot = (i: number, j: number): V3 => {
    const a = (i / N) * Math.PI * 2,
      r = o.from + ((o.to - o.from) * j) / R
    return [k.width / 2 + Math.cos(a) * r, y(((i % N) + N) % N, j), k.depth / 2 + Math.sin(a) * r]
  }
  const first = k.pos.length / 3
  for (let i = 0; i <= N; i++)
    for (let j = 0; j <= R; j++) {
      const p = spot(i, j),
        q = spot(i + 1, j),
        q0 = spot(i - 1, j),
        r = spot(i, Math.min(R, j + 1)),
        r0 = spot(i, Math.max(0, j - 1))
      const u = [q[0] - q0[0], q[1] - q0[1], q[2] - q0[2]],
        v = [r[0] - r0[0], r[1] - r0[1], r[2] - r0[2]]
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
        l = Math.hypot(...n) * Math.sign(n[1] || 1)
      k.vertex(
        p,
        [n[0] / l, n[1] / l, n[2] / l],
        p[0] * s,
        (p[2] + p[1]) * s,
        m,
        clamp(o.mix(p[1], (i / N) * 6.283) + (Math.abs(n[1] / l) - 0.75) * 1.4),
        1,
      )
    }
  for (let i = 0; i < N; i++)
    for (let j = 0; j < R; j++) {
      const p = first + i * (R + 1) + j,
        q = p + R + 1
      k.idx.push(p, q, q + 1, p, q + 1, p + 1)
    }
  /** Height of the slope under a point. */
  return (x: number, z: number) => {
    const u = x - k.width / 2,
      v = z - k.depth / 2
    const i = ((Math.atan2(v, u) / (Math.PI * 2) + 1) % 1) * N,
      j = ((Math.hypot(u, v) - o.from) / (o.to - o.from)) * R
    if (j < 0 || j >= R) return -2
    const [a, b] = [Math.floor(i), Math.floor(j)],
      [e, f] = [i - a, j - b]
    const at = (p: number, q: number) => y(p % N, q)
    return (
      (at(a, b) * (1 - e) + at(a + 1, b) * e) * (1 - f) + (at(a, b + 1) * (1 - e) + at(a + 1, b + 1) * e) * f
    )
  }
}
