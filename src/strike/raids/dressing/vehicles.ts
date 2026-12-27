/** Two invented vehicles: a boxy estate car and a cab-over delivery truck. Nose toward +Z. */
import type { PropKind } from '../art'
import type { Builder } from '../dressing'
import { Kit, shade, skin, skins, type Skin } from './kit'

type V3 = [number, number, number]
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const mix3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
const underside = skin('plastic', '#101112', 1, 0, 0)
const trim = skin('plastic', '#1b1c1d', 0.9, 0, 0.2)

/** Wheel on the +X side when `out` is 1. */
function wheel(
  k: Kit,
  x: number,
  y: number,
  z: number,
  r: number,
  wide: number,
  out: number,
  rim: Skin,
  truck = false,
  low = false,
) {
  k.within(x, y, z, [0, 0, -out * (Math.PI / 2)], () => {
    // Local +Y now points away from the car.
    const h = wide / 2,
      b = r * (truck ? 0.56 : 0.62)
    const rubber = skin('plastic', '#1b1b1c', 1.4, 0, 0.1, 0.25)
    k.lathe(
      rubber,
      0,
      0,
      0,
      [
        [b, -h * 0.8],
        [r * 0.86, -h],
        [r * 0.965, -h * 0.86],
        [r, -h * 0.66],
        [r, h * 0.66],
        [r * 0.965, h * 0.86],
        [r * 0.86, h],
        [r * 0.8, h * 1.0],
        [r * 0.79, h * 0.97],
        [b * 1.04, h * 0.84],
        [b, h * 0.78],
      ],
      { seg: low ? 16 : 24 },
    )
    // Tread grooves and shoulder blocks
    for (const g of low ? [] : [-0.17, 0, 0.17])
      k.lathe(
        underside,
        0,
        g * wide,
        0,
        [
          [r + 0.0006, -0.005],
          [r + 0.0006, 0.005],
        ],
        { seg: low ? 16 : 24 },
      )
    const cuts = low ? 0 : 28
    for (let i = 0; i < cuts; i++) {
      const t = (i / cuts) * Math.PI * 2
      for (const q of [-1, 1])
        k.within(0, 0, 0, [0, Math.PI / 2 - t, 0], () =>
          k.mark('white', 0, q * h * 0.52, r + 0.0008, 0.007, h * 0.34, {
            tint: '#070707',
            rough: 1,
            turn: [0, 0, q * 0.5],
          }),
        )
    }
    const steel = rim
    if (truck) {
      k.lathe(
        steel,
        0,
        0,
        0,
        [
          [b * 1.02, h * 0.8],
          [b * 1.02, h * 0.86],
          [b * 0.96, h * 0.86],
          [b * 0.92, h * 0.5],
          [b * 0.86, h * 0.1],
          [b * 0.56, h * 0.2],
          [b * 0.52, h * 0.5],
          [b * 0.3, h * 0.56],
          [b * 0.28, h * 0.8],
          [0, h * 0.84],
        ],
        { seg: low ? 12 : 20 },
      )
      for (let i = 0; i < 10; i++) {
        const t = (i / 10) * Math.PI * 2
        k.can(skins.zinc, Math.cos(t) * b * 0.42, h * 0.5, Math.sin(t) * b * 0.42, 0.014, 0.03, {
          seg: 6,
          rim: 0.002,
        })
      }
      for (let i = 0; i < 8; i++) {
        const t = ((i + 0.5) / 8) * Math.PI * 2
        k.mark('white', Math.cos(t) * b * 0.71, h * 0.16, Math.sin(t) * b * 0.71, 0.05, 0.05, {
          turn: [-Math.PI / 2, 0, t],
          tint: '#060606',
          rough: 1,
          lift: 0.006,
        })
      }
    } else {
      k.lathe(
        steel,
        0,
        0,
        0,
        [
          [b * 1.03, h * 0.78],
          [b * 1.03, h * 0.86],
          [b * 0.97, h * 0.86],
          [b * 0.93, h * 0.62],
          [b * 0.88, h * 0.3],
          [b * 0.72, h * 0.26],
          [b * 0.6, h * 0.46],
          [b * 0.4, h * 0.52],
          [b * 0.34, h * 0.44],
          [b * 0.3, h * 0.44],
        ],
        { seg: 20 },
      )
      k.lathe(
        shade(steel, 0.75),
        0,
        0,
        0,
        [
          [b * 0.3, h * 0.4],
          [b * 0.3, h * 0.62],
          [b * 0.25, h * 0.7],
          [0, h * 0.72],
        ],
        { seg: 18 },
      )
      for (let i = 0; i < 10; i++) {
        const t = (i / 10) * Math.PI * 2
        k.within(0, 0, 0, [0, -t, 0], () =>
          k.box(underside, b * 0.79, h * 0.262, 0, b * 0.11, 0.006, b * 0.17, { r: 0, turn: [0, 0, -0.1] }),
        )
      }
      for (let i = 0; i < 5; i++) {
        const t = (i / 5) * Math.PI * 2
        k.can(skins.zinc, Math.cos(t) * b * 0.4, h * 0.5, Math.sin(t) * b * 0.4, 0.009, 0.018, {
          seg: 6,
          rim: 0.002,
        })
      }
    }
    k.lathe(
      underside,
      0,
      h * 0.1,
      0,
      [
        [b * 0.98, 0],
        [0, 0.002],
      ],
      { seg: 14 },
    )
    k.lathe(
      underside,
      0,
      -h * 0.75,
      0,
      [
        [0, 0],
        [b, 0.002],
      ],
      { seg: 14 },
    )
  })
}

/** Window opening: painted surround, rubber seal and a recessed pane. Corners anticlockwise from outside. */
function pane(k: Kit, c: [V3, V3, V3, V3], frame: Skin, edge: number, tint: string, alpha: number) {
  const mid = [0, 1, 2].map((q) => (c[0][q] + c[1][q] + c[2][q] + c[3][q]) / 4) as V3
  const u = [0, 1, 2].map((q) => c[1][q] - c[0][q]),
    v = [0, 1, 2].map((q) => c[3][q] - c[0][q])
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
  const l = Math.hypot(...n)
  const inset = (by: number, deep: number) =>
    c.map((p, i) => {
      // Move each corner in along both of its sides, so the border has an even width.
      const a = c[(i + 1) % 4],
        b = c[(i + 3) % 4]
      const da = Math.hypot(a[0] - p[0], a[1] - p[1], a[2] - p[2]) || 1,
        db = Math.hypot(b[0] - p[0], b[1] - p[1], b[2] - p[2]) || 1
      return p.map((q, e) => q + ((a[e] - q) / da) * by + ((b[e] - q) / db) * by - (n[e] / l) * deep) as V3
    })
  const rings = [c, inset(edge, 0), inset(edge + 0.012, 0.004), inset(edge + 0.02, 0.009)]
  void mid
  for (let r = 0; r < 3; r++)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      const [o, q] = [rings[r], rings[r + 1]]
      k.sheet(r ? trim : frame, 1, 1, (a, b) => (b ? (a ? q[j] : q[i]) : a ? o[j] : o[i]))
    }
  const g = rings[3]
  k.glass(g[0], g[1], g[2], g[3], tint, alpha)
}

const car: Builder = (k, _w, _h, _d, v) => {
  // Drawn at 1.9 x 1.6 x 4.6 m; the caller stretches it to the size asked for.
  const colour = ['#5c6b70', '#6a2a20', '#8e8b7e', '#2e3b33', '#24303f', '#7b6b45'][v % 6]
  const s = skin('paint', colour, 0.27, 0.12, 0.35, 1.2)
  const estate = v % 2 === 0
  const wz = 1.36,
    r = 0.33,
    arch = 0.385,
    sill = 0.24
  const nose = 2.2,
    tail = -2.2
  const cowl = 0.98
  const belt = (z: number) =>
    z > cowl ? lerp(0.95, 0.83, ((z - cowl) / (nose - cowl)) ** 1.5) : 0.95 + 0.012 * Math.max(0, -z)
  const plan = (z: number) => {
    // Seen from above the body tucks in at both ends.
    const t = Math.abs(z) / 2.2
    return 0.875 - 0.075 * Math.max(0, (t - 0.6) / 0.4) ** 2.2
  }
  const sideX = (y: number, z: number) => {
    const b = belt(z),
      t = (y - sill) / (b - sill)
    let x = plan(z) - 0.045 * Math.max(0, 0.42 - t) ** 1.5 * 2.2 - 0.03 * Math.max(0, t - 0.7) ** 1.5 * 4
    x += 0.007 * Math.exp(-(((y - 0.74) / 0.016) ** 2)) // crease
    const near = Math.min(Math.hypot(z - wz, y - r), Math.hypot(z + wz, y - r))
    if (near < arch + 0.05) x += 0.016 * (1 - (near - arch) / 0.05) ** 0.5 * (near > arch - 0.01 ? 1 : 0)
    return x
  }
  const under = (z: number) => {
    for (const c of [wz, -wz]) if (Math.abs(z - c) < arch) return r + Math.sqrt(arch * arch - (z - c) ** 2)
    return Math.abs(z) > wz + arch ? 0.5 : sill
  }
  const gap = 0.0035
  const cuts = estate ? [nose, 0.86, -0.2, -1.12, tail] : [nose, 0.86, -0.2, -1.05, tail]
  for (const q of [-1, 1]) {
    for (let p = 0; p < 4; p++) {
      const z1 = cuts[p] - (p ? gap : 0),
        z0 = cuts[p + 1] + (p < 3 ? gap : 0)
      const cols = new Set<number>([z0, z1])
      for (let i = 1; i < 6; i++) cols.add(lerp(z0, z1, i / 6))
      for (const c of [wz, -wz])
        for (let i = 0; i <= 12; i++) {
          const z = c - arch * Math.cos((i / 12) * Math.PI)
          for (const e of i === 0 ? [-0.0005, 0.0005] : i === 12 ? [-0.0005, 0.0005] : [0])
            if (z + e > z0 + 0.004 && z + e < z1 - 0.004) cols.add(z + e)
        }
      const zs = [...cols].sort((a, b) => a - b)
      const rows = 9
      k.sheet(
        s,
        zs.length - 1,
        rows,
        (a, b) => {
          const z = zs[Math.round(a * (zs.length - 1))]
          const y0 = under(z),
            y1 = belt(z)
          const y = lerp(y0, y1, b)
          return [q * sideX(y, z), y, z]
        },
        q > 0,
      )
    }
    // Wheel wells: a dark half drum behind each opening, with a rolled lip
    for (const c of [wz, -wz]) {
      k.sheet(
        underside,
        14,
        1,
        (a, b) => {
          const t = a * Math.PI * 1.1 - 0.05 * Math.PI
          return [q * lerp(0.5, 0.86, b), r + Math.sin(t) * (arch - 0.002), c + Math.cos(t) * (arch - 0.002)]
        },
        q < 0,
      )
      k.box(underside, q * 0.5, 0.2, c, 0.02, 0.56, arch * 2, { r: 0 })
      const lip: V3[] = []
      for (let i = 0; i <= 18; i++) {
        const t = (i / 18) * Math.PI
        const y = r + Math.sin(t) * arch,
          z = c + Math.cos(t) * arch
        lip.push([q * (sideX(y, z) - 0.004), y, z])
      }
      k.tube(s, lip, 0.009, 6)
      wheel(k, q * 0.765, r, c, r, 0.2, q, skin('steel', '#7d807e', 0.6, 0.6, 0.35))
    }
    // Rubbing strip, handles, sill, mirror, lock
    for (const [a, b] of [[0.92, -0.93]])
      k.box(trim, q * 0.883, 0.55, (a + b) / 2, 0.016, 0.045, a - b, { r: 0.006 })
    for (const z of [-0.09, -0.98]) {
      const x = q * (sideX(0.82, z) + 0.002)
      k.box(underside, x, 0.8, z, 0.006, 0.034, 0.15, { r: 0.002 })
      k.box(skins.chrome, x + q * 0.012, 0.815, z, 0.014, 0.016, 0.15, { r: 0.005 })
    }
    k.box(trim, q * 0.83, sill - 0.035, 0, 0.05, 0.05, 1.9, { r: 0.012 })
    k.within(q * 0.86, 0.985, 0.74, [0, 0, 0], () => {
      k.box(trim, q * 0.005, 0, 0, 0.09, 0.025, 0.05, { r: 0.008 })
      k.cushion(s, q * 0.04, 0.015, 0.01, 0.1, 0.115, 0.1, { puff: 0.35, n: 5, turn: [0, q * 0.1, 0] })
      k.box(skin('steel', '#aab2b6', 0.12, 1), q * 0.04, 0.03, -0.0385, 0.082, 0.085, 0.004, { r: 0.002 })
    })
    k.mark('dirtRuns', q * (sideX(0.45, 0.3) + 0.001), 0.42, 0.33, 1.0, 0.32, {
      turn: [0, (q * Math.PI) / 2, 0],
      alpha: 0.35,
      rough: 1,
    })
  }
  // Inner dark shell: closes the shut lines, floor and engine bay
  k.box(underside, 0, 0.2, 0, 1.24, 0.2, 4.1, { r: 0 })
  k.box(underside, 0, 0.72, 1.56, 1.6, 0.1, 1.18, { r: 0 })
  k.box(underside, 0, 0.38, -0.02, 1.66, 0.12, 1.9, { r: 0 })
  for (const q of [-1, 1])
    for (const c of cuts.slice(1, 4)) k.box(underside, q * 0.83, 0.3, c, 0.03, 0.62, 0.05, { r: 0 })
  k.box(underside, 0, 0.4, -2.0, 1.5, 0.42, 0.3, { r: 0 })
  k.box(underside, 0, 0.4, 2.0, 1.5, 0.36, 0.3, { r: 0 })
  // Bonnet, with a raised centre and a shut line around it
  const inner = (z: number) => sideX(belt(z), z) + 0.0
  k.sheet(
    s,
    14,
    10,
    (a, b) => {
      const z = lerp(cowl + 0.03, nose - 0.015, b),
        t = a * 2 - 1
      const edge = inner(z) - 0.012
      const y =
        belt(z) +
        0.004 +
        0.034 * (1 - Math.abs(t) ** 3) +
        0.008 * (Math.abs(t) < 0.62 ? 1 : Math.max(0, 1 - (Math.abs(t) - 0.62) / 0.1)) -
        0.03 * Math.max(0, (b - 0.9) / 0.1) ** 2
      return [t * edge, y, z]
    },
    true,
  )
  k.box(trim, 0, 0.945, cowl + 0.035, 1.5, 0.012, 0.09, { r: 0.004 })
  for (let i = 0; i < 14; i++)
    k.box(underside, (i - 6.5) * 0.09, 0.957, cowl + 0.04, 0.06, 0.002, 0.012, { r: 0 })
  for (const x of [-0.42, 0.18])
    k.tube(
      trim,
      [
        [x, 0.965, cowl + 0.045],
        [x + 0.05, 0.99, cowl + 0.0],
        [x + 0.5, 1.02, cowl - 0.035],
      ],
      0.006,
      5,
    )

  // Nose
  const face = nose - 0.005
  k.box(s, 0, 0.765, face - 0.04, 1.594, 0.07, 0.08, { r: 0.014 })
  k.box(underside, 0, 0.55, face - 0.06, 1.6, 0.23, 0.06, { r: 0 })
  for (let i = 0; i < 6; i++) k.box(trim, 0, 0.592 + i * 0.03, face - 0.016, 0.86, 0.01, 0.03, { r: 0.003 })
  for (const x of [-0.3, 0, 0.3]) k.box(trim, x, 0.585, face - 0.02, 0.012, 0.185, 0.03, { r: 0.003 })
  k.box(skins.chrome, 0, 0.765, face - 0.002, 0.9, 0.012, 0.014, { r: 0.004 })
  k.box(skins.chrome, 0, 0.65, face + 0.0, 0.05, 0.05, 0.012, { r: 0.004, turn: [0, 0, 0.785] })
  for (const q of [-1, 1]) {
    k.box(skins.chrome, q * 0.6, 0.578, face - 0.03, 0.31, 0.192, 0.05, { r: 0.012 })
    k.mark('head', q * 0.6, 0.674, face - 0.0045, 0.28, 0.165, { rough: 0.06 })
    k.glass(
      [q * 0.6 - 0.14, 0.59, face - 0.001],
      [q * 0.6 + 0.14, 0.59, face - 0.001],
      [q * 0.6 + 0.14, 0.757, face - 0.001],
      [q * 0.6 - 0.14, 0.757, face - 0.001],
      '#9aa6aa',
      0.12,
    )
    k.box(skin('plastic', '#a85a16', 0.3), q * 0.785, 0.585, face - 0.05, 0.05, 0.18, 0.07, {
      r: 0.012,
      turn: [0, q * 0.3, 0],
    })
  }
  // Bumpers in weathered moulded plastic, with corners wrapped around
  for (const e of [1, -1]) {
    const bump = skin('plastic', '#27292a', 0.85, 0, 0.45)
    k.sheet(bump, 20, 8, (a, b) => {
      const t = (a * 2 - 1) * 1.0
      const ang = b * Math.PI
      const wrap = Math.max(0, Math.abs(t) - 0.72) / 0.28
      const x = Math.sign(t) * 0.872 * Math.min(1, Math.abs(t) / 0.86) ** 1.0
      const z = 2.215 - wrap ** 2.4 * 0.46
      return [x * (e > 0 ? 1 : -1), 0.42 - Math.cos(ang) * 0.115, e * (z + Math.sin(ang) ** 0.35 * 0.07)]
    })
    k.box(underside, 0, 0.3, e * 2.13, 1.5, 0.2, 0.16, { r: 0 })
    k.mark(v % 2 ? 'reg1' : 'reg0', 0, e > 0 ? 0.42 : 0.62, e > 0 ? 2.2865 : tail - 0.0215, 0.5, 0.115, {
      turn: [0, e > 0 ? 0 : Math.PI, 0],
      rough: 0.4,
    })
    k.mark('scuffs', 0.45, 0.42, e * 2.2866, 0.5, 0.15, { turn: [0, e > 0 ? 0 : Math.PI, 0], alpha: 0.7 })
  }

  // Cabin: waist ring to roof ring
  const waistX = 0.8,
    roofX = 0.62,
    roofY = estate ? 1.44 : 1.45
  const front: [number, number] = [cowl + 0.0, 0.32]
  const rear: [number, number] = estate ? [-2.12, -1.86] : [-1.72, -1.12]
  const W = (q: number, z: number): V3 => [q * waistX, belt(z) + 0.004, z]
  const R = (q: number, z: number): V3 => [q * roofX, roofY, z]
  const tint = '#0b1012'
  pane(k, [W(-1, front[0]), W(1, front[0]), R(1, front[1]), R(-1, front[1])], s, 0.034, tint, 0.52)
  pane(k, [W(1, rear[0]), W(-1, rear[0]), R(-1, rear[1]), R(1, rear[1])], s, 0.045, tint, 0.62)
  const posts = estate ? [0, 0.42, 0.735, 1] : [0, 0.47, 0.94, 1]
  for (const q of [1, -1])
    for (let i = 0; i < posts.length - 1; i++) {
      const lo = (t: number) => W(q, lerp(front[0], rear[0], t)),
        hi = (t: number) => R(q, lerp(front[1], rear[1], t))
      const lowT = estate ? posts : [0, 0.435, 0.78, 1],
        upT = estate ? posts : [0, 0.36, 0.93, 1]
      const [a, b, c, d2] = [lo(lowT[i]), lo(lowT[i + 1]), hi(upT[i + 1]), hi(upT[i])]
      if (!estate && i === 2) {
        k.sheet(s, 1, 1, (u, t) => (t ? mix3(d2, c, u) : mix3(a, b, u)), q < 0)
        continue
      }
      pane(k, q > 0 ? [a, b, c, d2] : [b, a, d2, c], s, 0.026, tint, 0.55)
    }
  // Rounded posts and gutters hide the joins
  for (const q of [-1, 1]) {
    k.tube(s, [W(q, front[0] + 0.01), R(q, front[1])], 0.019, 8)
    k.tube(s, [W(q, rear[0] - 0.0), R(q, rear[1])], 0.022, 8)
    k.tube(trim, [W(q, front[0]), W(q, 0), W(q, rear[0])], 0.009, 6)
    k.tube(skins.chrome, [R(q * 1.02, front[1]), R(q * 1.02, rear[1])], 0.007, 6)
  }
  k.sheet(s, 14, 12, (a, b) => {
    const t = a * 2 - 1,
      z = lerp(front[1] + 0.012, rear[1] - 0.012, b)
    const e = Math.max(Math.abs(t), Math.abs(b * 2 - 1))
    const drop = Math.max(0, (e - 0.86) / 0.14) ** 2 * 0.022
    return [
      t * (roofX + 0.012),
      roofY + 0.052 - 0.028 * Math.abs(t) ** 2.4 - drop - 0.012 * (b * 2 - 1) ** 2,
      z,
    ]
  })
  k.box(
    skin('cloth', '#56544c', 1.2),
    0,
    roofY - 0.012,
    (front[1] + rear[1]) / 2,
    roofX * 1.94,
    0.008,
    front[1] - rear[1] - 0.04,
    { r: 0 },
  )
  if (estate) {
    for (const q of [-1, 1]) {
      const x = q * 0.55
      k.tube(
        trim,
        [
          [x, 1.47, 0.12],
          [x, 1.525, 0.05],
          [x, 1.53, -0.8],
          [x, 1.525, -1.65],
          [x, 1.47, -1.72],
        ],
        0.013,
        7,
        2,
      )
      k.box(trim, x, 1.465, -0.8, 0.03, 0.06, 0.05, { r: 0.008 })
    }
    for (const z of [-0.25, -1.3]) k.box(skins.zinc, 0, 1.535, z, 1.24, 0.022, 0.05, { r: 0.006 })
  } else {
    // Boot lid and rear shelf
    k.sheet(s, 12, 6, (a, b) => {
      const t = a * 2 - 1,
        z = lerp(rear[0] - 0.02, tail + 0.012, b)
      return [
        t * (inner(z) - 0.012),
        belt(z) + 0.006 + 0.026 * (1 - Math.abs(t) ** 3) - 0.02 * Math.max(0, (b - 0.8) / 0.2) ** 2,
        z,
      ]
    })
    k.box(s, 0, 0.955, tail + 0.03, 1.2, 0.034, 0.05, { r: 0.01 })
    k.can(skins.black, 0.35, 1.49, -0.9, 0.014, 0.03, { seg: 8 })
    k.tube(
      skins.black,
      [
        [0.35, 1.51, -0.9],
        [0.36, 1.598, -1.02],
      ],
      0.0025,
      4,
    )
  }
  // Tail
  const by = estate ? 0.97 : 0.95
  k.box(s, 0, 0.52, tail - 0.0, 1.52, by - 0.53, 0.04, { r: 0.01 })
  k.box(shade(s, 0.12), 0, 0.53, tail - 0.0195, 1.12, 0.005, 0.004, { r: 0 })
  for (const q of [-1, 1]) {
    k.box(shade(s, 0.12), q * 0.555, 0.53, tail - 0.0195, 0.005, by - 0.55, 0.004, { r: 0 })
    k.box(trim, q * 0.675, 0.6, tail - 0.012, 0.215, 0.29, 0.04, { r: 0.01 })
    k.mark('tail', q * 0.675, 0.745, tail - 0.0325, 0.195, 0.265, {
      turn: [0, Math.PI, 0],
      rough: 0.12,
      part: q > 0 ? [1, 0, 0, 1] : [0, 0, 1, 1],
    })
  }
  k.box(trim, 0, 0.7, tail - 0.024, 0.34, 0.03, 0.02, { r: 0.006 })
  k.can(skin('rust', '#4a372b', 1, 0.3), 0.5, 0.235, tail + 0.1, 0.024, 0.16, {
    seg: 10,
    turn: [-Math.PI / 2, 0, 0],
  })
  k.mark('grime', 0.1, 0.72, tail - 0.021, 0.9, 0.4, { turn: [0, Math.PI, 0], alpha: 0.6, rough: 1 })

  // Inside: tub, dashboard, wheel, seats
  const cabin = skin('plastic', '#232425', 0.95)
  const cloth = skin('cloth', ['#3a3b38', '#4b4336'][v % 2], 1.1)
  k.box(cabin, 0, 0.5, -0.55, 1.58, 0.02, 3.0, { r: 0 })
  for (const q of [-1, 1]) k.box(cabin, q * 0.775, 0.5, -0.5, 0.03, 0.42, 2.7, { r: 0.004 })
  k.box(cabin, 0, 0.72, 0.75, 1.52, 0.22, 0.34, { r: 0.05 })
  k.box(cabin, 0.36, 0.9, 0.68, 0.36, 0.07, 0.18, { r: 0.03 })
  k.mark('dial0', 0.3, 0.92, 0.588, 0.1, 0.1, { turn: [0, Math.PI, 0] })
  k.mark('dial1', 0.42, 0.92, 0.588, 0.1, 0.1, { turn: [0, Math.PI, 0] })
  k.within(0.36, 0.89, 0.46, [0.4, 0, 0], () => {
    k.tube(
      skins.black,
      Array.from({ length: 19 }, (_, i): V3 => [
        Math.cos((i / 9) * Math.PI) * 0.18,
        Math.sin((i / 9) * Math.PI) * 0.18,
        0,
      ]),
      0.012,
      6,
    )
    k.box(skins.black, 0, -0.03, 0, 0.32, 0.05, 0.02, { r: 0.008 })
    k.tube(
      skins.black,
      [
        [0, 0, 0],
        [0, 0, 0.2],
      ],
      0.025,
      7,
    )
  })
  for (const x of [-0.36, 0.36]) {
    k.cushion(cloth, x, 0.52, 0.02, 0.5, 0.17, 0.5, { puff: 0.3, n: 3, sag: 0.12 })
    k.cushion(cloth, x, 0.62, -0.28, 0.48, 0.58, 0.15, { puff: 0.3, n: 3, turn: [-0.2, 0, 0] })
    k.cushion(cloth, x, 1.2, -0.38, 0.25, 0.14, 0.08, { puff: 0.4, n: 3, turn: [-0.15, 0, 0] })
  }
  k.cushion(cloth, 0, 0.52, -0.92, 1.4, 0.16, 0.48, { puff: 0.25, n: 4 })
  k.cushion(cloth, 0, 0.62, -1.24, 1.4, 0.54, 0.15, { puff: 0.25, n: 4, turn: [-0.2, 0, 0] })
  if (estate) k.box(skins.card, -0.2, 0.66, -1.7, 0.5, 0.3, 0.36, { r: 0.003 })
  k.mark('paper0', -0.4, 0.945, 0.76, 0.15, 0.2, { turn: [-Math.PI / 2, 0, 0.5] })
}

const truck: Builder = (k, w, h, d, v) => {
  const paint = skin('paint', ['#3f5560', '#8a8673', '#4e5a42', '#6e2f22'][v % 4], 0.42, 0.12, 0.6, 1.2)
  const steel = skin('paint', '#232527', 0.6, 0.2, 0.7)
  const W = w - 0.16, // mirrors reach the full width
    x1 = W / 2
  const r = Math.min(0.48, h * 0.17),
    cabL = Math.min(1.75, d * 0.3)
  const nose = d / 2 - 0.09,
    back = nose - cabL,
    floor = r * 1.05,
    top = h * 0.86
  const front = nose - 0.62,
    tail = -d / 2 + Math.min(1.35, d * 0.2)
  // Chassis
  for (const q of [-1, 1]) k.box(steel, q * 0.42, r * 1.05, 0, 0.08, 0.2, d - 0.3, { r: 0.004 })
  for (let z = -d / 2 + 0.5; z < back; z += 0.9) k.box(steel, 0, r * 1.1, z, 0.8, 0.14, 0.07, { r: 0.003 })
  const rim = skin('paint', '#8d8d84', 0.6, 0.15, 0.7)
  for (const q of [-1, 1]) {
    wheel(k, q * (x1 - 0.15), r, front, r, 0.27, q, rim, true)
    wheel(k, q * (x1 - 0.14), r, tail, r, 0.25, q, rim, true)
    wheel(k, q * (x1 - 0.42), r, tail, r, 0.25, q, rim, true, true)
    // Mudguard over the rear pair
    k.sheet(
      trim,
      12,
      1,
      (a, b) => {
        const t = lerp(0.06, 0.94, a) * Math.PI
        return [q * lerp(x1 - 0.56, x1 - 0.01, b), r + Math.sin(t) * r * 1.13, tail + Math.cos(t) * r * 1.17]
      },
      q > 0,
    )
    k.box(skins.rubber, q * (x1 - 0.28), 0.14, tail - r * 1.2, 0.52, r * 0.95, 0.012, { r: 0.003 })
    k.can(steel, q * 0.1, r, tail, 0.07, x1 - 0.3, { seg: 8, turn: [0, 0, -q * (Math.PI / 2)] })
  }
  k.can(steel, 0, r * 0.98, tail, 0.17, 0.02, { seg: 12, turn: [Math.PI / 2, 0, 0] })
  k.tube(
    steel,
    [
      [0, r * 1.05, tail],
      [0, r * 1.15, back],
    ],
    0.045,
    8,
  )
  // Tanks, battery box, side guards
  const midZ = (tail + back) / 2 + 0.2
  k.within(x1 - 0.32, r * 1.12, midZ + 0.35, [Math.PI / 2, 0, 0], () => {
    const l = Math.min(0.9, (back - tail) * 0.28)
    k.can(skin('steel', '#9ea09d', 0.55, 0.7, 0.4), 0, -l / 2, 0, 0.24, l, { seg: 20, rim: 0.03 })
    for (const e of [-0.3, 0.3])
      k.lathe(
        steel,
        0,
        e * l - 0.02,
        0,
        [
          [0.242, 0],
          [0.247, 0.002],
          [0.247, 0.04],
          [0.242, 0.042],
        ],
        { seg: 20 },
      )
  })
  k.can(skins.black, x1 - 0.2, r * 1.12 + 0.2, midZ + 0.55, 0.05, 0.05, { seg: 12, rim: 0.008 })
  k.box(steel, -x1 + 0.34, r * 0.72, midZ + 0.45, 0.5, 0.42, 0.62, { r: 0.012 })
  k.mark('volts', -x1 + 0.089, r * 0.72 + 0.22, midZ + 0.45, 0.13, 0.12, { turn: [0, -Math.PI / 2, 0] })
  for (const q of [-1, 1])
    for (const y of [0.8, 1.2])
      k.box(
        skins.zinc,
        q * (x1 - 0.03),
        r * y,
        (tail + r * 1.3 + midZ - 0.1) / 2,
        0.025,
        0.09,
        Math.max(0.2, midZ - 0.1 - tail - r * 1.3),
        { r: 0.006 },
      )

  // Cab shell, built from side and front sheets
  const cw = x1 - 0.03
  const beltY = floor + (top - floor) * 0.48,
    roof = top
  const lean = 0.13
  const zf = (y: number) =>
    nose -
    (y > beltY ? ((y - beltY) / (roof - beltY)) * lean : 0) -
    0.02 * Math.max(0, (floor + 0.25 - y) / 0.25)
  const doorF = nose - 0.3,
    doorB = back + 0.42
  for (const q of [-1, 1]) {
    const arch = r * 1.2
    const low = (z: number) =>
      Math.abs(z - front) < arch
        ? Math.max(floor * 0.86, r + Math.sqrt(arch * arch - (z - front) ** 2))
        : floor * 0.86
    const strip = (z0: number, z1: number, y1: number) => {
      const n = 20
      k.sheet(
        paint,
        n,
        5,
        (a, b) => {
          const z = lerp(z0, z1, a)
          const y = lerp(Math.min(low(z), y1 - 0.02), y1, b)
          const bulge = 0.012 * Math.sin(Math.PI * ((y - floor) / (roof - floor)))
          return [q * (cw + bulge), y, Math.min(z, zf(y) - 0.045)]
        },
        q > 0,
      )
    }
    strip(back, doorB - 0.004, roof - 0.05)
    strip(doorB + 0.004, doorF - 0.004, beltY)
    strip(doorF + 0.004, nose - 0.04, beltY)
    k.box(underside, q * (cw - 0.03), floor, doorB, 0.03, roof - floor - 0.1, 0.06, { r: 0 })
    k.box(underside, q * (cw - 0.03), floor + 0.3, doorF, 0.03, beltY - floor - 0.3, 0.06, { r: 0 })
    // Side window reaches from door post to windscreen post
    const a: V3 = [q * (cw + 0.012), beltY, doorB],
      b: V3 = [q * (cw + 0.012), beltY, nose - 0.06],
      c: V3 = [q * (cw - 0.01), roof - 0.05, nose - lean - 0.06],
      e: V3 = [q * (cw - 0.01), roof - 0.05, doorB]
    pane(k, q > 0 ? [b, a, e, c] : [a, b, c, e], paint, 0.045, '#0b1012', 0.55)
    k.tube(
      paint,
      [
        [q * (cw - 0.012), floor + 0.12, nose - 0.045],
        [q * (cw - 0.005), beltY, nose - 0.045],
        [q * (cw - 0.028), roof - 0.05, nose - lean - 0.045],
      ],
      0.05,
      10,
    )
    k.tube(
      paint,
      [
        [q * (cw - 0.032), roof - 0.05, nose - lean - 0.04],
        [q * (cw - 0.032), roof - 0.05, back + 0.03],
      ],
      0.05,
      10,
    )
    // Handle, steps, arch trim, mirror
    k.box(underside, q * (cw + 0.011), beltY - 0.17, doorB + 0.16, 0.006, 0.05, 0.17, { r: 0.002 })
    k.box(skins.black, q * (cw + 0.024), beltY - 0.15, doorB + 0.16, 0.016, 0.022, 0.16, { r: 0.006 })
    k.tube(
      trim,
      Array.from({ length: 13 }, (_, i): V3 => {
        const t = lerp(0.1, 0.9, i / 12) * Math.PI
        return [q * (cw + 0.008), r + Math.sin(t) * arch, front + Math.cos(t) * arch]
      }),
      0.022,
      6,
    )
    k.box(steel, q * (cw - 0.08), floor * 0.5, doorB + 0.02, 0.16, 0.03, 0.36, { r: 0.004 })
    k.box(steel, q * (cw - 0.02), floor * 0.5, doorB + 0.18, 0.02, floor * 0.5, 0.02, { r: 0.002 })
    const mx = q * (w / 2 - 0.05)
    k.tube(
      steel,
      [
        [q * cw, roof - 0.22, nose - 0.16],
        [mx, roof - 0.2, nose - 0.05],
        [mx, beltY + 0.0, nose - 0.05],
        [q * cw, beltY - 0.03, nose - 0.16],
      ],
      0.011,
      6,
    )
    k.box(trim, mx, beltY + 0.1, nose - 0.05, 0.1, (roof - beltY) * 0.55, 0.05, { r: 0.018 })
    k.box(
      skin('steel', '#aab2b6', 0.12, 1),
      mx,
      beltY + 0.12,
      nose - 0.0765,
      0.084,
      (roof - beltY) * 0.55 - 0.04,
      0.003,
      { r: 0.001 },
    )
    k.mark('no17', q * (cw + 0.0125), lerp(floor, beltY, 0.68), (doorB + doorF) / 2, 0.2, 0.17, {
      turn: [0, (q * Math.PI) / 2, 0],
    })
    k.mark('dirtRuns', q * (cw + 0.013), floor + 0.32, (doorB + doorF) / 2, 0.7, 0.5, {
      turn: [0, (q * Math.PI) / 2, 0],
      alpha: 0.5,
      rough: 1,
    })
  }
  // Front panel, screen, roof, back wall
  k.sheet(paint, 8, 5, (a, b) => {
    const y = lerp(floor * 0.95, beltY, b)
    return [(a * 2 - 1) * (cw - 0.02), y, zf(y) + 0.012 * (1 - (a * 2 - 1) ** 2)]
  })
  pane(
    k,
    [
      [-cw + 0.03, beltY, nose + 0.006],
      [cw - 0.03, beltY, nose + 0.006],
      [cw - 0.05, roof - 0.03, nose - lean + 0.006],
      [-cw + 0.05, roof - 0.03, nose - lean + 0.006],
    ],
    paint,
    0.05,
    '#0b1012',
    0.5,
  )
  k.sheet(paint, 10, 6, (a, b) => {
    const t = a * 2 - 1,
      z = lerp(nose - lean, back, b)
    return [t * (cw - 0.03), roof + 0.035 - 0.03 * t ** 4 - 0.03 * (b * 2 - 1) ** 8, z]
  })
  k.box(paint, 0, floor * 0.9, back + 0.02, cw * 2 - 0.02, roof - floor * 0.9, 0.04, { r: 0.012 })
  k.box(underside, 0, floor * 0.88, (nose + back) / 2, cw * 2 - 0.1, 0.05, cabL - 0.14, { r: 0 })
  // Grille and lamps
  const gy = floor + 0.2,
    gh = beltY - floor - 0.34
  k.box(underside, 0, gy, nose + 0.0, W * 0.66, gh, 0.036, { r: 0.006 })
  k.box(trim, 0, floor * 0.97, nose + 0.006, W * 0.9, 0.19, 0.02, { r: 0.006 })
  for (let i = 0; i < 6; i++)
    k.box(trim, 0, gy + 0.02 + (i * (gh - 0.03)) / 6, nose + 0.022, W * 0.63, gh * 0.07, 0.026, {
      r: 0.005,
      turn: [0.35, 0, 0],
    })
  k.box(skins.chrome, 0, gy + gh - 0.006, nose + 0.018, W * 0.66, 0.016, 0.02, { r: 0.005 })
  k.box(skins.chrome, 0, gy + gh * 0.5 - 0.05, nose + 0.034, 0.1, 0.1, 0.012, { r: 0.004, turn: [0, 0, 0.785] })
  k.mark('no17', -W * 0.4, beltY - 0.2, nose + 0.0125, 0.16, 0.14)
  k.box(trim, 0, beltY - 0.1, nose + 0.012, W * 0.7, 0.045, 0.012, { r: 0.004 })
  for (const x of [-0.45, 0.25])
    k.tube(
      trim,
      [
        [x, beltY - 0.06, nose + 0.02],
        [x + 0.04, beltY + 0.06, nose + 0.012],
        [x + 0.42, beltY + 0.4, nose - 0.055],
      ],
      0.008,
      5,
    )
  const by = floor * 0.52,
    bh = floor * 0.62
  k.box(steel, 0, by, nose + 0.02, W * 0.99, bh, 0.12, { r: 0.022 })
  for (const q of [-1, 1]) {
    k.box(skins.black, q * (x1 - 0.32), by + 0.04, nose + 0.062, 0.36, bh - 0.08, 0.04, { r: 0.01 })
    k.mark('head', q * (x1 - 0.36), by + bh / 2, nose + 0.0825, 0.24, bh - 0.12, { rough: 0.06 })
    k.box(skin('plastic', '#a85a16', 0.3), q * (x1 - 0.18), by + 0.06, nose + 0.066, 0.07, bh - 0.12, 0.036, {
      r: 0.006,
    })
    k.can(skins.zinc, q * 0.3, by - 0.02, nose + 0.04, 0.02, 0.05, { seg: 8 })
    k.mark('hazard', q * 0.32, by + bh * 0.8, nose + 0.0805, 0.4, 0.07, { rough: 0.6 })
  }
  k.mark(v % 2 ? 'reg1' : 'reg0', 0, by + bh * 0.4, nose + 0.0805, 0.52, 0.12, { rough: 0.4 })
  for (const x of [-0.7, 0, 0.7])
    k.box(skin('plastic', '#a86a1c', 0.35), x * cw, roof + 0.02, nose - lean - 0.09, 0.09, 0.035, 0.05, {
      r: 0.01,
    })
  // Seats and wheel seen through the glass
  const cloth = skin('cloth', '#3d3a34', 1.1)
  k.box(trim, 0, beltY - 0.28, nose - 0.3, cw * 1.9, 0.24, 0.4, { r: 0.05 })
  for (const x of [-0.55, 0.55]) {
    k.cushion(cloth, x * cw, floor + 0.32, back + 0.62, 0.52, 0.2, 0.5, { puff: 0.3, n: 3 })
    k.cushion(cloth, x * cw, floor + 0.46, back + 0.32, 0.5, 0.7, 0.16, {
      puff: 0.3,
      n: 3,
      turn: [-0.14, 0, 0],
    })
  }
  k.within(0.55 * cw, beltY - 0.02, nose - 0.58, [1.0, 0, 0], () =>
    k.tube(
      skins.black,
      Array.from({ length: 17 }, (_, i): V3 => [
        Math.cos((i / 8) * Math.PI) * 0.21,
        Math.sin((i / 8) * Math.PI) * 0.21,
        0,
      ]),
      0.014,
      6,
    ),
  )

  // Load bed
  const bz0 = -d / 2 + 0.07,
    bz1 = back - 0.14,
    bl = bz1 - bz0,
    bc = (bz0 + bz1) / 2,
    deck = Math.max(r * 2.1, floor + 0.35),
    bx = x1 - 0.005
  k.box(steel, 0, r * 1.05 + 0.2, bc, 1.0, deck - r * 1.05 - 0.28, bl, { r: 0.004 })
  k.box(steel, 0, deck - 0.09, bc, bx * 2, 0.09, bl, { r: 0.008 })
  if (v % 2 === 0) {
    // Insulated box with pressed ribs
    const skinBox = skin('paint', '#aaa796', 0.55, 0.1, 0.45, 1.2)
    const bh2 = h - deck
    k.box(skinBox, 0, deck, bc, bx * 2 - 0.03, bh2 - 0.006, bl - 0.03, { r: 0.02 })
    for (const q of [-1, 1]) {
      const n = Math.round(bl / 0.3)
      for (let i = 1; i < n; i++) {
        const z = bz0 + (i * bl) / n
        if (Math.abs(z - bc) < bl * 0.24) continue
        k.box(skinBox, q * (bx - 0.013), deck + 0.09, z, 0.012, bh2 - 0.18, 0.05, { r: 0.004 })
      }
      const zinc = skins.zinc
      k.box(zinc, q * (bx - 0.014), deck, bc, 0.028, 0.07, bl, { r: 0.004 })
      k.box(zinc, q * (bx - 0.014), h - 0.075, bc, 0.028, 0.075, bl, { r: 0.006 })
      for (const z of [bz0 + 0.02, bz1 - 0.02])
        k.box(zinc, q * (bx - 0.02), deck, z, 0.04, bh2, 0.04, { r: 0.006 })
      k.mark('haul0', q * (bx - 0.0135), deck + bh2 * 0.56, bc, bl * 0.44, bl * 0.1375, {
        turn: [0, (q * Math.PI) / 2, 0],
        tint: '#39505c',
      })
      for (let i = 0; i < 4; i++)
        k.mark(
          'dirtRuns',
          q * (bx - 0.012),
          deck + bh2 * 0.72,
          bz0 + ((i + 0.5) * bl) / 4,
          bl / 4.2,
          bh2 * 0.5,
          { turn: [0, (q * Math.PI) / 2, 0], alpha: 0.42, rough: 1 },
        )
      k.mark('grime', q * (bx - 0.0118), deck + bh2 * 0.24, bc, bl * 0.95, bh2 * 0.46, {
        turn: [0, (q * Math.PI) / 2, 0],
        alpha: 0.7,
        rough: 1,
      })
      for (let i = 0; i < 4; i++)
        k.mark('reflect', q * (bx + 0.0002), deck + 0.035, bz0 + ((i + 0.5) * bl) / 4, 0.4, 0.045, {
          turn: [0, (q * Math.PI) / 2, 0],
          rough: 0.3,
        })
      // Rear door leaf with locking rods
      k.box(skinBox, q * bx * 0.49, deck + 0.05, bz0 + 0.005, bx * 0.95, bh2 - 0.13, 0.03, { r: 0.008 })
      for (const e of [0.2, 0.72]) {
        k.can(zinc, q * bx * e, deck - 0.02, bz0 - 0.026, 0.013, bh2 - 0.02, { seg: 8 })
        for (const y of [0.06, 0.36, 0.66, 0.93])
          k.box(zinc, q * bx * e, deck + bh2 * y - 0.03, bz0 - 0.018, 0.07, 0.05, 0.02, { r: 0.004 })
        k.box(zinc, q * bx * (e + 0.08), deck + bh2 * 0.34, bz0 - 0.032, bx * 0.2, 0.026, 0.012, { r: 0.004 })
      }
      for (const y of [0.12, 0.38, 0.64, 0.88])
        k.box(zinc, q * (bx - 0.05), deck + bh2 * y, bz0 - 0.014, 0.1, 0.06, 0.012, { r: 0.004 })
    }
    k.mark('haul0', bx * 0.0, deck + bh2 * 0.8, bz0 - 0.0105, bx * 1.2, bx * 0.375, {
      turn: [0, Math.PI, 0],
      tint: '#39505c',
    })
    k.mark('grime', 0, deck + bh2 * 0.3, bz0 - 0.0104, bx * 1.9, bh2 * 0.55, {
      turn: [0, Math.PI, 0],
      alpha: 0.8,
      rough: 1,
    })
    k.box(skinBox, 0, h - 0.62, bz1 + 0.05, 1.1, 0.42, 0.12, { r: 0.03 })
    k.louvre(skinBox, 0, h - 0.41, bz1 + 0.105, 0.9, 0.24, 7, 0.012)
  } else {
    // Drop sides and a canvas tilt over hoops
    const side = 0.42,
      wood = shade(skins.old, 0.9)
    for (const q of [-1, 1]) {
      for (let i = 0; i < 3; i++)
        k.box(
          shade(wood, k.rng.range(0.85, 1.1)),
          q * (bx - 0.02),
          deck + 0.004 + i * (side / 3),
          bc,
          0.03,
          side / 3 - 0.006,
          bl - 0.02,
          { r: 0.004 },
        )
      const n = Math.round(bl / 0.8)
      for (let i = 0; i <= n; i++)
        k.box(
          steel,
          q * (bx - 0.004),
          deck - 0.05,
          bz0 + 0.04 + (i * (bl - 0.08)) / n,
          0.02,
          side + 0.06,
          0.06,
          { r: 0.003 },
        )
      for (let i = 0; i < 4; i++)
        k.mark('reflect', q * (bx + 0.0005), deck - 0.045, bz0 + ((i + 0.5) * bl) / 4, 0.4, 0.045, {
          turn: [0, (q * Math.PI) / 2, 0],
          rough: 0.3,
        })
    }
    for (let i = 0; i < 3; i++)
      k.box(wood, 0, deck + 0.004 + i * (side / 3), bz0 + 0.015, bx * 2 - 0.02, side / 3 - 0.006, 0.03, {
        r: 0.004,
      })
    const canvas = skin('cloth', ['#4a5140', '#5b533f'][(v >> 1) % 2], 1, 0, 0, 0.3)
    const y0 = deck + side - 0.1,
      ht = h - y0 - 0.0
    const hoops = Math.max(3, Math.round(bl / 1.05))
    const arc = (t: number): [number, number] => {
      // A squared-off arch from one side to the other
      const a = Math.PI * t,
        c = Math.cos(a),
        s2 = Math.sin(a)
      const f = 1 / (Math.abs(c) ** 7 + Math.abs(s2) ** 7) ** (1 / 7)
      return [c * f, s2 * f]
    }
    k.sheet(
      canvas,
      36,
      24,
      (a, b) => {
        const [px, py] = arc(b)
        const near = Math.abs(((a * hoops) % 1) - 0) < 0.5 ? (a * hoops) % 1 : 1 - ((a * hoops) % 1)
        const sag = Math.sin(Math.PI * Math.min(1, near * 2) * 0.5) * 0.045
        const wrinkle = 0.007 * Math.sin(a * 90 + py * 9) * (1 - py * 0.5)
        return [
          px * (bx + 0.008 - sag * 0.6 * py + wrinkle),
          y0 + py * (ht - 0.012) - sag * Math.max(0, py - 0.4) * 1.4,
          lerp(bz0 + 0.0, bz1, a),
        ]
      },
      true,
    )
    for (const end of [0, 1])
      k.sheet(
        shade(canvas, 0.86),
        20,
        8,
        (a, b) => {
          const [px, py] = arc(a)
          const fold = end ? 0 : 0.02 * Math.sin(px * 24) * b
          return [px * bx * b, y0 + py * (ht - 0.014) * b, end ? bz1 - 0.004 : bz0 + 0.012 + fold]
        },
        end === 1,
      )
    const rope = skin('webbing', '#8e8468', 1, 0, 0, 0.03)
    for (const q of [-1, 1]) {
      const zig: V3[] = []
      const n = Math.round(bl / 0.28)
      for (let i = 0; i <= n; i++)
        zig.push([q * (bx + 0.012), i % 2 ? y0 + 0.12 : deck + 0.12, bz0 + 0.06 + (i * (bl - 0.12)) / n])
      k.tube(rope, zig, 0.006, 4)
      k.mark(
        'haul1',
        q * (bx + 0.01),
        y0 + ht * 0.5,
        bc,
        Math.min(bl * 0.5, 2),
        Math.min(bl * 0.5, 2) * 0.3125,
        { turn: [0, (q * Math.PI) / 2, 0], alpha: 0.7, rough: 1, lift: 0.02 },
      )
    }
  }
  // Tail bar and lamps
  k.box(steel, 0, r * 0.75, -d / 2 + 0.05, W * 0.94, 0.12, 0.08, { r: 0.008 })
  for (const q of [-1, 1]) {
    k.box(steel, q * 0.42, r * 0.8, -d / 2 + 0.12, 0.07, r * 0.6, 0.06, { r: 0.004 })
    k.box(skins.black, q * (x1 - 0.28), deck - 0.25, bz0 + 0.02, 0.4, 0.15, 0.08, { r: 0.01 })
    k.mark('tail', q * (x1 - 0.28), deck - 0.175, bz0 - 0.0205, 0.37, 0.12, {
      turn: [0, Math.PI, 0],
      rough: 0.12,
    })
    k.mark('hazard', q * 0.6, r * 0.75 + 0.06, -d / 2 + 0.01, 0.5, 0.09, {
      turn: [0, Math.PI, 0],
      part: [0, 0, 0.8, 1],
    })
  }
  k.mark(v % 2 ? 'reg1' : 'reg0', 0, deck - 0.17, bz0 - 0.001, 0.5, 0.115, {
    turn: [0, Math.PI, 0],
    rough: 0.4,
  })
}

export const vehicles = { car, truck } satisfies Partial<Record<PropKind, Builder>>
