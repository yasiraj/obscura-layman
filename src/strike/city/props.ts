/** Instanced street furniture, roof clutter, vehicles, boats and vegetation, thinned out with distance. */
import * as T from 'three'
import type { Context } from '../contract'
import { random } from '../util'
import { STRIDE, type Plan } from './plan'
import { common, patch, type Shared } from './shared'
import { makeView } from './view'

type RGB = readonly number[]
/** Surface roles: 0 fixed colour, 1 takes the instance colour, 2 glass, 3 lamp, 4 swaying cloth in instance colour, 5 bare metal, 6 container ribs, 7 water, 8 mesh, 9 rubble, 10 striped cloth */
const Fx = {
  plain: 0,
  tint: 1,
  glass: 2,
  lamp: 3,
  cloth: 4,
  metal: 5,
  ribs: 6,
  water: 7,
  mesh: 8,
  rubble: 9,
  stripes: 10,
} as const

export class Kit {
  p: number[] = []
  n: number[] = []
  c: number[] = []
  f: number[] = []
  tri(a: number[], b: number[], c: number[], colour: RGB, fx: number, normal?: number[]) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    let n = normal ?? [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const l = Math.hypot(...n) || 1
    n = n.map((x) => x / l)
    this.p.push(...a, ...b, ...c)
    this.n.push(...n, ...n, ...n)
    this.c.push(...colour, ...colour, ...colour)
    this.f.push(fx, fx, fx)
  }
  quad(a: number[], b: number[], c: number[], d: number[], colour: RGB, fx = 0) {
    this.tri(a, b, c, colour, fx)
    this.tri(a, c, d, colour, fx)
    return this
  }
  /** Block with separate top scale, for tapered shapes. y is the base. */
  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    colour: RGB = [0.6, 0.6, 0.6],
    fx = 0,
    tw = 1,
    td = 1,
    tz = 0,
  ) {
    const a = w / 2,
      b = d / 2,
      c = a * tw,
      e = b * td,
      t = y + h
    const v = [
      [x - a, y, z - b],
      [x + a, y, z - b],
      [x + a, y, z + b],
      [x - a, y, z + b],
      [x - c, t, z - e + tz],
      [x + c, t, z - e + tz],
      [x + c, t, z + e + tz],
      [x - c, t, z + e + tz],
    ]
    this.quad(v[4], v[7], v[6], v[5], colour, fx)
      .quad(v[1], v[0], v[4], v[5], colour, fx)
      .quad(v[3], v[2], v[6], v[7], colour, fx)
      .quad(v[2], v[1], v[5], v[6], colour, fx)
      .quad(v[0], v[3], v[7], v[4], colour, fx)
    return this
  }
  /** Straight bar between two points */
  bar(a: number[], b: number[], r: number, colour: RGB = [0.4, 0.4, 0.4], fx = 0, sides = 4, r2 = r) {
    const d = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(),
      u = new T.Vector3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize(),
      v = d.clone().cross(u)
    const at = (o: number[], r: number, k: number) => {
      const t = ((k + 0.5) / sides) * Math.PI * 2,
        c = Math.cos(t) * r,
        s = Math.sin(t) * r
      return [o[0] + u.x * c + v.x * s, o[1] + u.y * c + v.y * s, o[2] + u.z * c + v.z * s]
    }
    for (let k = 0; k < sides; k++)
      this.quad(at(a, r, k), at(a, r, k + 1), at(b, r2, k + 1), at(b, r2, k), colour, fx)
    return this
  }
  cyl(
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    colour: RGB,
    fx = 0,
    sides = 10,
    r2 = r,
    dome = 0,
  ) {
    this.bar([x, y, z], [x, y + h, z], r, colour, fx, sides, r2)
    // Same corner angles as bar() uses for an upright axis
    const at = (k: number) => {
      const t = ((k + 0.5) / sides) * Math.PI * 2
      return [x + Math.sin(t) * r2, y + h, z + Math.cos(t) * r2]
    }
    for (let k = 0; k < sides; k++) this.tri([x, y + h + dome, z], at(k), at(k + 1), colour, fx)
    return this
  }
  geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3))
    g.setAttribute('fx', new T.Float32BufferAttribute(this.f, 1))
    return g
  }
}
const W: RGB = [1, 1, 1],
  steel: RGB = [0.36, 0.37, 0.38],
  dark: RGB = [0.05, 0.05, 0.055],
  concrete: RGB = [0.42, 0.41, 0.38],
  wood: RGB = [0.24, 0.16, 0.09],
  white: RGB = [0.7, 0.7, 0.68]

function wheels(k: Kit, x: number, zs: number[], r: number) {
  for (const z of zs)
    for (const s of [-1, 1]) {
      k.bar([s * (x - 0.1), r, z], [s * (x + 0.1), r, z], r, dark, 0, 10)
      k.bar([s * (x + 0.1), r, z], [s * (x + 0.115), r, z], r, dark, 0, 10, r * 0.62)
      k.bar([s * (x + 0.11), r, z], [s * (x + 0.112), r, z], r * 0.62, [0.45, 0.45, 0.46], Fx.metal, 10, 0.02)
    }
}
function boulderKit(detail: number) {
  const k = new Kit(),
    g = new T.IcosahedronGeometry(1, detail),
    p = g.getAttribute('position'),
    v: number[][] = []
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      r = 0.86 + 0.24 * Math.sin(x * 5.1 + y * 2.3) * Math.cos(z * 4.3 + 1) + 0.14 * Math.sin(y * 7 + z * 3)
    v.push([x * r * 1.15, y * r, z * r])
  }
  for (let i = 0; i < v.length; i += 3) k.tri(v[i], v[i + 1], v[i + 2], [0.29, 0.27, 0.24], Fx.tint)
  return k
}
const boulder = (detail: number) => boulderKit(detail).geometry()
/** Market stall, front toward -Z: sagging striped cloth, trestle with a skirt, two stepped rows of slatted crates, loose produce, scale and lamp. */
function stall() {
  const k = new Kit(),
    rnd = random(12),
    span = (a: number, b: number) => a + (b - a) * rnd()
  for (const x of [-1.6, 1.6])
    for (const z of [-1.1, 1.1]) k.bar([x, 0, z], [x, z < 0 ? 2.2 : 2.58, z], 0.03, steel, 0, 5)
  for (const [z, y] of [
    [-1.1, 2.18],
    [1.1, 2.56],
  ])
    k.bar([-1.7, y, z], [1.7, y, z], 0.022, steel, 0, 4)
  // Cloth: seven stripes, each hanging a little between the bars, with a scalloped edge
  const depth = [1.32, 0.4, -0.55, -1.45],
    drop = (x: number, z: number) =>
      2.61 - (1.3 - z) * 0.157 - 0.05 * Math.cos((x / 1.75) * 1.5) * Math.cos(((z + 0.07) / 1.4) * 1.5) + 0.05
  for (let i = 0; i < 7; i++) {
    const a = 1.75 - i * 0.5,
      b = a - 0.5,
      c = i % 2 ? white : W,
      fx = i % 2 ? 0 : Fx.tint,
      under = c.map((v) => v * 0.55)
    for (let j = 0; j < 3; j++) {
      const p = (x: number, z: number, o = 0) => [x, drop(x, z) - o, z]
      k.quad(p(b, depth[j]), p(a, depth[j]), p(a, depth[j + 1]), p(b, depth[j + 1]), c, fx).quad(
        p(a, depth[j], 0.02),
        p(b, depth[j], 0.02),
        p(b, depth[j + 1], 0.02),
        p(a, depth[j + 1], 0.02),
        under,
        fx,
      )
    }
    const y = drop(a, -1.45),
      z = -1.46,
      m = (a + b) / 2
    k.quad([a, y, z], [b, y, z], [b, y - 0.17, z - 0.02], [a, y - 0.17, z - 0.02], c, fx).tri(
      [a, y - 0.17, z - 0.02],
      [b, y - 0.17, z - 0.02],
      [m, y - 0.27, z - 0.02],
      c,
      fx,
    )
  }
  // Trestle, planks and a pleated skirt
  for (let i = 0; i < 4; i++)
    k.box(
      0,
      0.62,
      -0.42 + i * 0.32,
      3.15,
      0.045,
      0.3,
      wood.map((v) => v * span(0.8, 1.25)),
    )
  for (const x of [-1.35, 0, 1.35])
    for (const z of [-0.4, 0.45]) k.bar([x, 0, z - 0.08], [x, 0.62, z + 0.08], 0.03, wood, 0, 4)
  for (let i = 0; i < 16; i++) {
    const a = 1.56 - i * 0.195,
      b = a - 0.195,
      za = -0.6 - (i % 2) * 0.05,
      zb = -0.6 - ((i + 1) % 2) * 0.05
    k.quad(
      [a, 0.1, za - 0.02],
      [b, 0.1, zb - 0.02],
      [b, 0.6, zb],
      [a, 0.6, za],
      W.map((v) => v * (i % 2 ? 0.62 : 0.8)),
      Fx.tint,
    )
  }
  const fruit: RGB[] = [
    [0.6, 0.21, 0.03],
    [0.5, 0.05, 0.035],
    [0.13, 0.27, 0.045],
    [0.55, 0.4, 0.05],
    [0.2, 0.06, 0.12],
    [0.34, 0.4, 0.09],
    [0.42, 0.24, 0.1],
    [0.1, 0.19, 0.05],
  ]
  const round = (x: number, y: number, z: number, r: number, c: RGB) => {
    const at = (t: number, q: number, h: number) => [
      x + Math.cos(t) * r * q,
      y + r * h,
      z + Math.sin(t) * r * q,
    ]
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * 6.283 + x * 9,
        b = a + 1.5708
      k.quad(at(b, 1, 0), at(a, 1, 0), at(a, 0.72, 0.68), at(b, 0.72, 0.68), c).tri(
        at(b, 0.72, 0.68),
        at(a, 0.72, 0.68),
        [x, y + r, z],
        c,
        0,
      )
    }
  }
  const crate = (x: number, y: number, z: number, c: RGB, kind: number) => {
    const w = 0.47,
      d = 0.36,
      h = 0.15,
      pine = [0.42, 0.29, 0.16].map((v) => v * span(0.75, 1.2))
    for (const o of [-1, 1])
      for (const l of [0, 0.085])
        k.box(x, y + l, z + (o * d) / 2, w, 0.062, 0.014, pine).box(
          x + (o * w) / 2,
          y + l,
          z,
          0.014,
          0.062,
          d,
          pine,
        )
    k.quad(
      [x - w / 2, y + 0.05, z - d / 2],
      [x - w / 2, y + 0.05, z + d / 2],
      [x + w / 2, y + 0.05, z + d / 2],
      [x + w / 2, y + 0.05, z - d / 2],
      c.map((v) => v * 0.22),
    )
    if (kind === 0)
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 3; j++)
          round(
            x - w / 2 + 0.065 + i * 0.113,
            y + h - 0.075 + span(0, 0.035),
            z - d / 2 + 0.07 + j * 0.11,
            span(0.052, 0.062),
            c.map((v) => v * span(0.75, 1.2)),
          )
    // Leafy greens and bunches
    else
      for (let i = 0; i < 26; i++) {
        const a = rnd() * 6.283,
          px = x + span(-0.19, 0.19),
          pz = z + span(-0.14, 0.14),
          r = span(0.06, 0.11)
        k.tri(
          [px - Math.sin(a) * r * 0.5, y + 0.08, pz + Math.cos(a) * r * 0.5],
          [px + Math.sin(a) * r * 0.5, y + 0.08, pz - Math.cos(a) * r * 0.5],
          [px + Math.cos(a) * r, y + h + span(0.02, 0.1), pz + Math.sin(a) * r],
          c.map((v) => v * span(0.6, 1.5)),
          0,
          [Math.cos(a) * 0.4, 0.8, Math.sin(a) * 0.4],
        )
      }
  }
  k.box(0, 0.665, 0.2, 3.05, 0.19, 0.42, wood)
  for (let i = 0; i < 12; i++) {
    const back = i >= 6,
      n = Math.floor(rnd() * 8)
    if (i === 11) continue
    crate(-1.3 + (i % 6) * 0.52, back ? 0.86 : 0.67, back ? 0.2 : -0.24, fruit[n], n === 2 || n === 7 ? 1 : 0)
  }
  // Scale, price cards, bulb, and stock on the ground behind
  k.box(1.3, 0.86, 0.2, 0.3, 0.12, 0.3, [0.35, 0.36, 0.36], Fx.metal)
    .cyl(1.3, 0.98, 0.2, 0.17, 0.02, [0.5, 0.5, 0.5], Fx.metal, 10)
    .box(1.3, 0.98, 0.38, 0.2, 0.24, 0.05, white)
  for (let i = 0; i < 5; i++) k.box(-1.15 + i * 0.55, 0.83, -0.44, 0.13, 0.09, 0.012, [0.7, 0.68, 0.55])
  k.bar([0, 2.36, 0.1], [0, 2.02, 0.1], 0.008, dark, 0, 3).cyl(
    0,
    1.94,
    0.1,
    0.05,
    0.08,
    [0.9, 0.85, 0.7],
    Fx.lamp,
    6,
  )
  crate(-1.2, 0.02, 1.0, fruit[0], 0)
  crate(-1.2, 0.2, 1.0, fruit[3], 0)
  crate(0.9, 0.02, 1.05, fruit[2], 1)
  return k.box(0.3, 0, 1.05, 0.5, 0.36, 0.4, [0.36, 0.26, 0.16])
}
const models: Record<string, () => Kit> = {
  stairs: () =>
    new Kit()
      .box(0, 0, 0, 3, 2.7, 4.2, [0.92, 0.92, 0.92], Fx.tint)
      .box(0, 2.7, 0, 3.4, 0.16, 4.6, concrete)
      .box(0.3, 0.05, -2.12, 0.95, 2.05, 0.05, [0.16, 0.17, 0.18])
      .box(1.52, 1.4, 0.4, 0.05, 0.7, 1.2, dark, Fx.glass),
  tank: () => {
    const k = new Kit()
      .cyl(0, 0.9, 0, 0.85, 1.5, W, Fx.tint, 14, 0.8, 0.35)
      .cyl(0, 2.7, 0, 0.26, 0.12, W, Fx.tint, 8)
    for (const [x, z] of [
      [-0.55, -0.55],
      [0.55, -0.55],
      [0.55, 0.55],
      [-0.55, 0.55],
    ])
      k.bar([x, 0, z], [x, 0.9, z], 0.05, steel)
    k.box(0, 0.8, 0, 1.6, 0.1, 1.6, steel)
    k.bar([0.86, 1, 0], [0.86, 0, 0], 0.03, white)
    return k
  },
  drum: () => new Kit().cyl(0, 0, 0, 0.62, 1.35, W, Fx.tint, 12, 0.6, 0.18),
  condenser: () =>
    new Kit()
      .box(0, 0.12, 0, 1.05, 0.8, 0.45, [0.62, 0.62, 0.6])
      .box(-0.1, 0.2, -0.235, 0.62, 0.62, 0.02, dark)
      .box(0, 0, 0, 1.1, 0.12, 0.3, concrete)
      .box(0, 0.93, 0, 1.08, 0.02, 0.48, [0.5, 0.5, 0.48]),
  solar: () => {
    const k = new Kit()
    for (let i = -2; i <= 2; i++) {
      const x = i * 1.05
      k.quad(
        [x - 0.5, 0.35, -0.85],
        [x - 0.5, 1.05, 0.85],
        [x + 0.5, 1.05, 0.85],
        [x + 0.5, 0.35, -0.85],
        [0.018, 0.03, 0.075],
        Fx.glass,
      )
      k.quad(
        [x + 0.5, 0.33, -0.85],
        [x + 0.5, 1.03, 0.85],
        [x - 0.5, 1.03, 0.85],
        [x - 0.5, 0.33, -0.85],
        steel,
      )
    }
    k.bar([-2.6, 0, 0.8], [-2.6, 1, 0.8], 0.04).bar([2.6, 0, 0.8], [2.6, 1, 0.8], 0.04)
    return k
  },
  antenna: () => {
    const k = new Kit().bar([0, 0, 0], [0, 5, 0], 0.045, steel, 0, 4, 0.02)
    for (let i = 0; i < 4; i++)
      k.bar([-0.9 + i * 0.14, 3.2 + i * 0.5, 0], [0.9 - i * 0.14, 3.2 + i * 0.5, 0], 0.018, steel, 0, 3)
    return k
  },
  dish: () => {
    const k = new Kit().bar([0, 0, 0], [0, 0.8, 0], 0.04, steel)
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * 6.283,
        b = ((i + 1) / 10) * 6.283,
        p = (t: number) => [Math.cos(t) * 0.55, 1 + Math.sin(t) * 0.5, -0.35 - Math.sin(t) * 0.28]
      k.tri([0, 0.9, -0.1], p(b), p(a), white, 0)
      k.tri([0, 0.88, -0.08], p(a), p(b), white, 0)
    }
    return k.bar([0, 0.6, -0.4], [0, 1.15, -0.65], 0.02, steel, 0, 3)
  },
  laundry: () => {
    const k = new Kit()
        .bar([-2.6, 0, 0], [-2.6, 2, 0], 0.04, steel, 0, 4)
        .bar([2.6, 0, 0], [2.6, 2, 0], 0.04, steel, 0, 4),
      rnd = random(3),
      tones = [
        [0.8, 0.8, 0.78],
        [0.25, 0.35, 0.55],
        [0.65, 0.2, 0.16],
        [0.75, 0.7, 0.5],
        [0.2, 0.2, 0.22],
        [0.7, 0.75, 0.8],
      ]
    for (const z of [-0.5, 0.5])
      for (let x = -2.4; x < 2;) {
        const w = 0.45 + rnd() * 0.8,
          h = 0.6 + rnd() * 0.8,
          c = tones[Math.floor(rnd() * 6)]
        k.quad([x, 1.9 - h, z], [x + w, 1.9 - h, z], [x + w, 1.9, z], [x, 1.9, z], c, Fx.cloth).quad(
          [x, 1.9 - h, z - 0.01],
          [x, 1.9, z - 0.01],
          [x + w, 1.9, z - 0.01],
          [x + w, 1.9 - h, z - 0.01],
          c,
          Fx.cloth,
        )
        x += w + 0.1
      }
    return k
  },
  duct: () =>
    new Kit()
      .box(0, 0.3, 0, 0.5, 0.5, 4.4, [0.5, 0.51, 0.52], Fx.metal)
      .box(0, 0, 2, 1.5, 1.3, 1.5, [0.55, 0.56, 0.56])
      .cyl(0, 1.3, 2, 0.5, 0.16, dark, 0, 10)
      .box(0, 0, -2.2, 0.5, 0.8, 0.5, [0.5, 0.51, 0.52]),
  shade: () => {
    const k = new Kit()
    for (const [x, z] of [
      [-2, -1.5],
      [2, -1.5],
      [2, 1.5],
      [-2, 1.5],
    ])
      k.bar([x, 0, z], [x, 2.3, z], 0.05, steel)
    return k.box(0, 2.3, 0, 4.4, 0.07, 3.4, W, Fx.tint)
  },
  // Front faces -Z, hung on the wall plane z = 0
  balcony: () => {
    const k = new Kit().box(0, -0.12, -0.6, 1, 0.16, 1.2, [0.52, 0.51, 0.48])
    const rail = (x0: number, z0: number, x1: number, z1: number) => {
      k.quad([x0, 0.1, z0], [x1, 0.1, z1], [x1, 0.98, z1], [x0, 0.98, z0], [0.8, 0.8, 0.8], Fx.tint)
      k.quad([x1, 0.1, z1], [x0, 0.1, z0], [x0, 0.98, z0], [x1, 0.98, z1], [0.7, 0.7, 0.7], Fx.tint)
    }
    rail(0.49, -1.17, -0.49, -1.17)
    rail(0.49, 0, 0.49, -1.17)
    rail(-0.49, -1.17, -0.49, 0)
    return k
  },
  ac: () =>
    new Kit()
      .box(0, 0, -0.32, 0.85, 0.58, 0.32, [0.6, 0.6, 0.57])
      .box(-0.1, 0.06, -0.485, 0.46, 0.46, 0.012, dark)
      .box(0, -0.12, -0.26, 0.7, 0.05, 0.5, steel),
  awning: () => {
    const k = new Kit(),
      n = 9
    for (let i = 0; i < n; i++) {
      const a = 0.5 - i / n,
        b = a - 1 / n,
        c = i % 2 ? [0.78, 0.76, 0.7] : W,
        fx = i % 2 ? 0 : Fx.tint
      k.quad([a, -0.02, 0], [b, -0.02, 0], [b, -0.62, -1.35], [a, -0.62, -1.35], c, fx)
        .quad(
          [a, -0.05, 0],
          [a, -0.65, -1.35],
          [b, -0.65, -1.35],
          [b, -0.05, 0],
          c.map((x) => x * 0.6),
          fx,
        )
        .quad([a, -0.62, -1.35], [b, -0.62, -1.35], [b, -0.86, -1.36], [a, -0.86, -1.36], c, fx)
    }
    return k
  },
  lamp: () =>
    new Kit()
      .cyl(0, 0, 0, 0.13, 0.7, [0.13, 0.14, 0.14], 0, 6)
      .bar([0, 0.7, 0], [0, 6.6, 0], 0.07, [0.16, 0.17, 0.17], 0, 6, 0.05)
      .bar([0, 6.5, 0], [0, 7.1, -1.7], 0.045, [0.16, 0.17, 0.17], 0, 4)
      .box(0, 7.02, -1.95, 0.3, 0.12, 0.75, [0.2, 0.21, 0.21])
      .box(0, 6.98, -1.98, 0.22, 0.04, 0.55, [0.9, 0.85, 0.7], Fx.lamp)
      .quad(
        [0.11, 6.975, -2.25],
        [0.11, 6.975, -1.7],
        [-0.11, 6.975, -1.7],
        [-0.11, 6.975, -2.25],
        [0.9, 0.85, 0.7],
        Fx.lamp,
      ),
  pole: () =>
    new Kit()
      .bar([0, 0, 0], [0, 8.6, 0], 0.15, [0.3, 0.27, 0.23], 0, 6, 0.1)
      .box(0, 7.7, 0, 0.12, 0.12, 1.7, [0.26, 0.22, 0.18])
      .box(0, 6.9, 0, 0.1, 0.1, 1.2, [0.26, 0.22, 0.18])
      .cyl(0.3, 5.4, 0, 0.24, 0.8, [0.42, 0.43, 0.43], 0, 8),
  bench: () => {
    const k = new Kit()
    for (const z of [-0.18, 0, 0.18]) k.box(0, 0.42, z, 1.7, 0.05, 0.14, wood)
    for (const y of [0.62, 0.82]) k.box(0, y, 0.3, 1.7, 0.13, 0.04, wood)
    for (const x of [-0.7, 0.7]) k.box(x, 0, 0, 0.06, 0.42, 0.5, dark).box(x, 0.42, 0.28, 0.06, 0.5, 0.05, dark)
    return k
  },
  planter: () => {
    const k = new Kit().box(0, 0, 0, 1.3, 0.55, 0.7, concrete, 0, 1.08, 1.1),
      rnd = random(8)
    for (let i = 0; i < 16; i++) {
      const x = (rnd() - 0.5) * 1.1,
        z = (rnd() - 0.5) * 0.5,
        h = 0.35 + rnd() * 0.5
      k.tri(
        [x - 0.12, 0.5, z],
        [x + 0.12, 0.5, z + 0.05],
        [x + (rnd() - 0.5) * 0.5, 0.5 + h, z + (rnd() - 0.5) * 0.5],
        [0.06 + rnd() * 0.05, 0.16 + rnd() * 0.08, 0.04],
        0,
        [0, 1, 0],
      )
    }
    return k
  },
  bollard: () =>
    new Kit()
      .cyl(0, 0, 0, 0.14, 0.5, [0.1, 0.1, 0.11], 0, 8, 0.11)
      .cyl(0, 0.5, 0, 0.19, 0.14, [0.1, 0.1, 0.11], 0, 8, 0.16),
  bin: () =>
    new Kit()
      .box(0, 0.12, 0, 0.55, 0.85, 0.6, W, Fx.tint, 1.12, 1.12)
      .box(0, 0.97, 0, 0.66, 0.08, 0.72, W, Fx.tint)
      .box(0, 0, 0.2, 0.5, 0.14, 0.14, dark),
  grate: () =>
    new Kit().quad(
      [-0.6, 0.02, -0.6],
      [-0.6, 0.02, 0.6],
      [0.6, 0.02, 0.6],
      [0.6, 0.02, -0.6],
      [0.07, 0.055, 0.04],
    ),
  scooter: () => {
    const k = new Kit()
    for (const z of [-0.62, 0.55])
      k.bar([-0.05, 0.24, z], [0.05, 0.24, z], 0.24, dark, 0, 9)
        .bar([0.05, 0.24, z], [0.06, 0.24, z], 0.24, dark, 0, 9, 0.04)
        .bar([-0.05, 0.24, z], [-0.06, 0.24, z], 0.24, dark, 0, 9, 0.04)
    return k
      .box(0, 0.28, 0, 0.3, 0.1, 0.6, W, Fx.tint)
      .box(0, 0.32, 0.42, 0.3, 0.38, 0.75, W, Fx.tint, 0.8, 0.95)
      .box(0, 0.7, 0.36, 0.27, 0.12, 0.72, dark, 0, 0.8, 0.9)
      .box(0, 0.3, -0.42, 0.34, 0.65, 0.12, W, Fx.tint, 0.7, 0.8, 0.12)
      .bar([0, 0.3, -0.62], [0, 1.02, -0.36], 0.035, steel)
      .bar([-0.32, 1.02, -0.34], [0.32, 1.02, -0.34], 0.025, dark)
      .box(0, 0.86, -0.42, 0.2, 0.16, 0.12, W, Fx.tint)
  },
  car: () => {
    const k = new Kit(),
      side = [
        [-2.15, 0.42],
        [-2.2, 0.62],
        [-2.02, 0.76],
        [-1.0, 0.92],
        [1.35, 0.95],
        [2.05, 0.9],
        [2.15, 0.6],
        [2.08, 0.34],
        [-2.05, 0.3],
      ],
      w = (y: number) => 0.89 - Math.max(0, y - 0.6) * 0.12
    for (let i = 0; i < side.length; i++) {
      const [z0, y0] = side[i],
        [z1, y1] = side[(i + 1) % side.length],
        fx = i === side.length - 1 ? 0 : Fx.tint
      k.quad([w(y0), y0, z0], [-w(y0), y0, z0], [-w(y1), y1, z1], [w(y1), y1, z1], fx ? W : dark, fx)
    }
    for (const s of [-1, 1])
      for (let i = 1; i < side.length - 1; i++) {
        const a = [s * w(side[0][1]), side[0][1], side[0][0]],
          b = [s * w(side[i][1]), side[i][1], side[i][0]],
          c = [s * w(side[i + 1][1]), side[i + 1][1], side[i + 1][0]]
        s > 0 ? k.tri(a, b, c, W, Fx.tint) : k.tri(a, c, b, W, Fx.tint)
      }
    k.box(0, 0.9, 0.35, 1.6, 0.5, 2.75, [0.02, 0.025, 0.03], Fx.glass, 0.78, 0.6, 0.05).box(
      0,
      1.4,
      0.4,
      1.25,
      0.05,
      1.66,
      W,
      Fx.tint,
      0.92,
      0.94,
    )
    for (const s of [-1, 1]) {
      k.bar([s * 0.74, 0.92, -0.72], [s * 0.6, 1.42, -0.32], 0.035, W, Fx.tint, 3)
        .bar([s * 0.74, 0.92, 1.6], [s * 0.6, 1.42, 1.16], 0.05, W, Fx.tint, 3)
        .bar([s * 0.79, 0.92, 0.36], [s * 0.62, 1.42, 0.38], 0.035, dark, 0, 3)
      k.box(s * 0.62, 0.62, -2.15, 0.36, 0.13, 0.08, [0.75, 0.75, 0.72], Fx.metal)
        .box(s * 0.64, 0.68, 2.1, 0.3, 0.13, 0.08, [0.35, 0.02, 0.02])
        .box(s * 0.92, 0.92, -0.55, 0.14, 0.1, 0.09, W, Fx.tint)
    }
    wheels(k, 0.8, [-1.3, 1.32], 0.33)
    return k.box(0, 0.4, -2.19, 1, 0.14, 0.05, dark).box(0, 0.42, 2.14, 0.5, 0.1, 0.03, white)
  },
  van: () => {
    const k = new Kit()
      .box(0, 0.35, 0.3, 1.8, 1.65, 3.9, W, Fx.tint, 0.93, 0.98)
      .box(0, 0.35, -2, 1.78, 0.75, 1.1, W, Fx.tint, 0.95, 0.8, 0.1)
      .box(0, 1.08, -1.72, 1.62, 0.72, 0.62, [0.02, 0.025, 0.03], Fx.glass, 0.93, 0.3, 0.22)
    for (const s of [-1, 1])
      k.box(s * 0.885, 1.12, -1.1, 0.03, 0.52, 0.8, [0.02, 0.025, 0.03], Fx.glass)
        .box(s * 0.62, 0.62, -2.5, 0.34, 0.16, 0.06, [0.75, 0.75, 0.72], Fx.metal)
        .box(s * 0.78, 0.75, 2.24, 0.14, 0.4, 0.04, [0.35, 0.02, 0.02])
    k.box(0, 1.15, 2.24, 1.3, 0.5, 0.03, [0.02, 0.025, 0.03], Fx.glass).box(
      0,
      0.38,
      -2.54,
      1.6,
      0.18,
      0.08,
      dark,
    )
    wheels(k, 0.8, [-1.5, 1.5], 0.35)
    return k
  },
  stall,
  parasol: () => {
    const k = new Kit().bar([0, 0, 0], [0, 2.7, 0], 0.03, white, 0, 5)
    for (let i = 0; i < 8; i++) {
      const p = (j: number) => [Math.cos((j / 8) * 6.2832) * 1.5, 2.2, Math.sin((j / 8) * 6.2832) * 1.5],
        c = i % 2 ? white : W,
        fx = i % 2 ? 0 : Fx.tint
      k.tri([0, 2.7, 0], p(i + 1), p(i), c, fx)
      k.tri(
        [0, 2.66, 0],
        p(i),
        p(i + 1),
        c.map((x) => x * 0.5),
        fx,
      )
    }
    k.cyl(0, 0.68, 0, 0.42, 0.04, white, 0, 10)
    for (const a of [0.6, 2.7, 4.6]) {
      const x = Math.cos(a) * 0.95,
        z = Math.sin(a) * 0.95
      k.box(x, 0.42, z, 0.42, 0.04, 0.42, wood).box(x * 1.2, 0.46, z * 1.2, 0.4, 0.42, 0.06, wood)
      k.box(x, 0, z, 0.32, 0.42, 0.32, [0.12, 0.1, 0.08], 0, 1.1, 1.1)
    }
    return k
  },
  fountain: () => {
    const k = new Kit()
      .cyl(0, 0, 0, 7, 0.55, [0.5, 0.46, 0.4], 0, 36)
      .cyl(0, 0.52, 0, 6.5, 0.05, [0.05, 0.16, 0.17], Fx.water, 36)
      .cyl(0, 0.5, 0, 1, 1.3, [0.5, 0.46, 0.4], 0, 12, 0.6)
      .cyl(0, 1.8, 0, 0.6, 0.35, [0.5, 0.46, 0.4], 0, 20, 2.4)
      .cyl(0, 2.12, 0, 2.2, 0.05, [0.05, 0.16, 0.17], Fx.water, 20)
      .cyl(0, 2.1, 0, 0.35, 1.1, [0.5, 0.46, 0.4], 0, 10, 0.22)
      .cyl(0, 3.2, 0, 0.22, 0.2, [0.5, 0.46, 0.4], 0, 12, 0.9)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.283,
        c = Math.cos(a),
        s = Math.sin(a)
      let o = [c * 0.8, 3.4, s * 0.8]
      for (let j = 1; j < 5; j++) {
        const t = j / 4,
          p = [c * (0.8 + t * 1.6), 3.4 + t * 0.7 - t * t * 2.0, s * (0.8 + t * 1.6)]
        k.bar(o, p, 0.03, [0.8, 0.85, 0.87], 0, 3)
        o = p
      }
    }
    return k
  },
  post: () =>
    new Kit()
      .cyl(0, 0, 0, 0.1, 1.1, wood, 0, 6)
      .cyl(0, 2.6, 0, 0.09, 0.2, [0.9, 0.85, 0.7], Fx.lamp, 6)
      .bar([0, 1, 0], [0, 2.6, 0], 0.05, wood),
  pile: () => new Kit().cyl(0, -8, 0, 0.24, 8.1, [0.13, 0.1, 0.075], 0, 7),
  boat: () => {
    const k = new Kit(),
      s = [
        [-3.6, 0.05, 1.35, 0.1],
        [-2.6, 0.75, 1.05, 0.45],
        [-1, 1.12, 0.85, 0.75],
        [1.4, 1.15, 0.8, 0.85],
        [3.1, 1, 0.85, 0.8],
      ]
    for (let i = 1; i < s.length; i++)
      for (const q of [-1, 1]) {
        const [z0, w0, y0, b0] = s[i - 1],
          [z1, w1, y1, b1] = s[i],
          a = [q * w0, y0, z0],
          b = [q * w1, y1, z1],
          c = [q * b1, -0.3, z1],
          d = [q * b0, -0.3, z0]
        q > 0 ? k.quad(a, b, c, d, W, Fx.tint) : k.quad(b, a, d, c, W, Fx.tint)
        const e = [q * w0 * 0.86, y0, z0],
          f = [q * w1 * 0.86, y1, z1]
        q > 0 ? k.quad(a, e, f, b, white) : k.quad(e, a, b, f, white)
        const g = [q * w0 * 0.8, 0.25, z0],
          h = [q * w1 * 0.8, 0.25, z1]
        q > 0 ? k.quad(e, g, h, f, [0.4, 0.42, 0.4]) : k.quad(f, h, g, e, [0.4, 0.42, 0.4])
      }
    k.quad([-1, 0.85, 3.1], [-0.8, -0.3, 3.1], [0.8, -0.3, 3.1], [1, 0.85, 3.1], W, Fx.tint)
      .quad([-0.95, 0.27, 3.1], [0.95, 0.27, 3.1], [0.95, 0.27, -1.6], [-0.95, 0.27, -1.6], [0.36, 0.28, 0.18])
      .quad([-0.95, 0.3, -1.4], [0.95, 0.3, -1.4], [0.1, 0.9, -3.3], [-0.1, 0.9, -3.3], [0.36, 0.28, 0.18])
    return k
      .box(0, 0.27, 0.9, 1.25, 1.35, 1.5, [0.66, 0.66, 0.62], 0, 0.95, 0.9)
      .box(0, 1.1, 0.86, 1.27, 0.36, 1.48, [0.03, 0.04, 0.045], Fx.glass)
      .box(0, 1.62, 0.8, 1.45, 0.07, 1.9, white)
      .box(0, 0.6, 3.25, 0.3, 0.7, 0.3, dark)
      .bar([0, 1.6, 1.2], [0, 3.1, 1.2], 0.025, steel, 0, 3)
  },
  cradle: () => {
    const k = new Kit()
    for (const z of [-1.3, 1.5]) {
      k.box(0, 0, z, 1.9, 0.16, 0.2, wood)
      for (const s of [-1, 1]) k.bar([s * 0.9, 0.1, z], [s * 0.98, 1.05, z], 0.06, wood, 0, 4)
    }
    return k.box(0, 0.12, 0, 0.18, 0.2, 4.4, wood)
  },
  crates: () => {
    const k = new Kit(),
      rnd = random(4)
    for (let i = 0; i < 6; i++)
      k.box(
        ((i % 3) - 1) * 1.25,
        i > 2 ? 0.95 * (i % 2) : 0,
        i > 2 ? 0.2 : 1.1 * (i % 2),
        1.1,
        0.7 + rnd() * 0.25,
        1,
        i % 2 ? wood : [0.12, 0.22, 0.32],
      )
    return k
  },
  container: () => new Kit().box(0, 0, 0, 2.44, 2.59, 12.19, W, Fx.ribs),
  mast: () => {
    const k = new Kit()
      .bar([0, 0, 0], [0, 26, 0], 0.32, [0.42, 0.43, 0.43], 0, 8, 0.16)
      .cyl(0, 25.6, 0, 1.3, 0.2, steel, 0, 8)
    for (let i = 0; i < 6; i++) {
      const a = i * 1.047
      k.box(Math.cos(a) * 1.4, 25.2, Math.sin(a) * 1.4, 0.55, 0.3, 0.55, [0.9, 0.88, 0.8], Fx.lamp)
    }
    return k
  },
  fence: () =>
    new Kit()
      .bar([-1.5, 0, 0], [-1.5, 2.7, 0], 0.045, steel)
      .quad([-1.5, 0.05, 0], [1.5, 0.05, 0], [1.5, 2.4, 0], [-1.5, 2.4, 0], [0.42, 0.43, 0.42], Fx.mesh)
      .quad([1.5, 0.05, 0], [-1.5, 0.05, 0], [-1.5, 2.4, 0], [1.5, 2.4, 0], [0.42, 0.43, 0.42], Fx.mesh)
      .bar([-1.5, 2.4, 0], [1.5, 2.4, 0], 0.025, steel, 0, 3),
  tower: () => {
    const k = new Kit()
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ])
      k.bar([x * 1.3, 0, z * 1.3], [x, 6, z], 0.1, [0.25, 0.27, 0.2])
    for (let y = 0; y < 6; y += 2)
      for (const s of [-1, 1])
        k.bar([-1.2, y, s * 1.2], [1.1, y + 2, s * 1.1], 0.04, [0.25, 0.27, 0.2], 0, 3).bar(
          [s * 1.2, y, -1.2],
          [s * 1.1, y + 2, 1.1],
          0.04,
          [0.25, 0.27, 0.2],
          0,
          3,
        )
    return k
      .box(0, 6, 0, 3, 0.15, 3, concrete)
      .box(0, 6.15, 0, 2.7, 1, 2.7, [0.3, 0.32, 0.23])
      .box(0, 7.15, 0, 2.55, 0.9, 2.55, [0.03, 0.04, 0.04], Fx.glass)
      .box(0, 8.05, 0, 3.4, 0.5, 3.4, [0.24, 0.26, 0.2], 0, 0.3, 0.3)
  },
  flagpole: () => {
    const k = new Kit().bar([0, 0, 0], [0, 12, 0], 0.08, white, 0, 6, 0.04)
    for (let i = 0; i < 6; i++) {
      const x = i * 0.5,
        c = i < 2 ? [0.05, 0.28, 0.3] : [0.75, 0.66, 0.42]
      k.quad([x, 10, 0], [x + 0.5, 10, 0], [x + 0.5, 11.8, 0], [x, 11.8, 0], c, Fx.cloth).quad(
        [x + 0.5, 10, 0],
        [x, 10, 0],
        [x, 11.8, 0],
        [x + 0.5, 11.8, 0],
        c,
        Fx.cloth,
      )
    }
    return k
  },
  beacon: () =>
    new Kit()
      .cyl(0, 0, 0, 2.4, 1.2, concrete, 0, 12)
      .cyl(0, 1.2, 0, 1.3, 6.5, [0.5, 0.07, 0.05], 0, 14, 0.95)
      .cyl(0, 7.7, 0, 1.4, 0.2, white, 0, 14)
      .cyl(0, 7.9, 0, 0.7, 1.1, [0.9, 0.3, 0.2], Fx.lamp, 10)
      .cyl(0, 9, 0, 0.95, 0.15, [0.5, 0.07, 0.05], 0, 12, 0.8, 0.5),
  rock: () => boulderKit(1),
  fuel: () => {
    const k = new Kit().cyl(0, 0, 0, 7, 9.5, [0.72, 0.72, 0.68], Fx.tint, 28, 7, 1.1)
    for (const y of [3, 6, 9.3]) k.cyl(0, y, 0, 7.06, 0.14, [0.5, 0.5, 0.47], Fx.tint, 28)
    for (let i = 0; i < 14; i++) {
      const a = i * 0.12,
        b = a + 0.12
      k.quad(
        [Math.cos(a) * 7.05, i * 0.68, Math.sin(a) * 7.05],
        [Math.cos(a) * 7.8, i * 0.68, Math.sin(a) * 7.8],
        [Math.cos(b) * 7.8, i * 0.68 + 0.68, Math.sin(b) * 7.8],
        [Math.cos(b) * 7.05, i * 0.68 + 0.68, Math.sin(b) * 7.05],
        [0.3, 0.3, 0.3],
        Fx.tint,
      )
    }
    return k
      .bar([-7.2, 0, 0], [-7.2, 9.6, 0], 0.13, [0.3, 0.3, 0.3], Fx.tint)
      .box(-7.6, 0, 1.4, 1.4, 1, 1.4, [0.35, 0.36, 0.35], Fx.tint)
  },
}
/** Ship-to-shore crane, split so the boom can fail on its own. Boom reaches over -X. */
export const craneParts = {
  frame: () => {
    const k = new Kit(),
      c = [0.95, 0.95, 0.95]
    for (const x of [-8.5, 8.5])
      for (const z of [-8, 8])
        k.box(x, 1.3, z, 1.3, 33, 1.3, c, Fx.tint).box(x, 0, z, 1.6, 1.3, 5, [0.2, 0.2, 0.2], Fx.tint)
    for (const x of [-8.5, 8.5])
      k.box(x, 32.5, 0, 1.4, 1.8, 17, c, Fx.tint).box(x, 11, 0, 1.2, 1.5, 17, c, Fx.tint)
    for (const z of [-8, 8]) {
      k.box(0, 11, z, 17, 1.5, 1.1, c, Fx.tint)
        .box(0, 32.7, z, 17, 1.4, 1.1, c, Fx.tint)
        .bar([8.5, 12, z], [-8.5, 32.5, z], 0.45, c, Fx.tint)
      k.bar([-8.5, 34, z], [-7, 50, z * 0.25], 0.5, c, Fx.tint).bar(
        [8.5, 34, z],
        [-7, 50, z * 0.25],
        0.4,
        c,
        Fx.tint,
      )
    }
    k.box(-7, 49.4, 0, 1.4, 1.4, 5, c, Fx.tint).box(13, 35, 0, 9, 4, 6, [0.8, 0.8, 0.78], Fx.tint)
    for (const z of [-3, 3]) k.box(9, 33, z, 26, 1.6, 0.9, c, Fx.tint)
    for (let i = 0; i < 8; i++)
      k.box(9.6, 2 + i * 3.9, -6 + (i % 2) * 3, 0.9, 0.12, 3.6, [0.35, 0.35, 0.35], Fx.tint)
    return k.box(-9.3, 34.4, 5, 0.6, 0.4, 0.6, [0.9, 0.88, 0.8], Fx.lamp)
  },
  // Origin at the hinge, 34 m up on the waterside legs
  boom: () => {
    const k = new Kit(),
      c = [0.95, 0.95, 0.95]
    for (const z of [-3, 3]) {
      k.box(-19, -0.9, z, 38, 1.6, 0.9, c, Fx.tint)
        .bar([1.5, 16, z * 0.6], [-17, 0.8, z], 0.16, c, Fx.tint)
        .bar([1.5, 16, z * 0.6], [-35, 0.8, z], 0.16, c, Fx.tint)
    }
    for (let x = -37; x < 0; x += 4) k.box(x, -0.5, 0, 0.5, 0.7, 6, c, Fx.tint)
    k.box(-22, -2.4, 0, 4, 1.4, 5, [0.3, 0.3, 0.3], Fx.tint).box(
      -19,
      -4.8,
      2,
      2,
      2.3,
      2,
      [0.05, 0.06, 0.07],
      Fx.glass,
    )
    for (const x of [-23.5, -20.5])
      for (const z of [-1.4, 1.4]) k.bar([x, -2, z], [x, -16, z], 0.04, dark, 0, 3)
    return k.box(-22, -16.6, 0, 2.6, 0.7, 12.3, [0.62, 0.36, 0.06], Fx.tint)
  },
}
/** Cheaper stand-ins beyond this many metres, seen through a 50 degree lens; zooming in moves the limit out */
const NEAR = 170
const closeUp: Record<string, number> = {
  stall: 110,
  solar: 300,
  duct: 260,
  tree: 130,
  tree2: 130,
  palm: 130,
  car: 90,
  van: 90,
  scooter: 90,
  balcony: 90,
  tank: 110,
  awning: 110,
}
/** Ranges from here on never fade out. */
const ALWAYS = 4000
/** The map in squares, for leaving out what is off screen */
const CELL = 80,
  HALF = 1200,
  SIDE = 30,
  cellAt = (v: number) => Math.min(SIDE - 1, Math.max(0, Math.floor((v + HALF) / CELL)))
const distant: Record<string, () => T.BufferGeometry> = {
  car: () =>
    new Kit()
      .box(0, 0.25, 0, 1.76, 0.67, 4.3, W, Fx.tint, 0.96, 0.95)
      .box(0, 0.92, 0.35, 1.6, 0.46, 2.75, [0.02, 0.025, 0.03], Fx.glass, 0.8, 0.62, 0.05)
      .quad([-0.6, 1.4, -0.4], [-0.6, 1.4, 1.2], [0.6, 1.4, 1.2], [0.6, 1.4, -0.4], W, Fx.tint)
      .geometry(),
  van: () =>
    new Kit()
      .box(0, 0.3, 0.3, 1.8, 1.7, 3.9, W, Fx.tint, 0.93, 0.98)
      .box(0, 0.3, -2, 1.78, 0.8, 1.1, W, Fx.tint, 0.95, 0.8, 0.1)
      .box(0, 1.08, -1.72, 1.62, 0.72, 0.62, [0.02, 0.025, 0.03], Fx.glass, 0.93, 0.3, 0.22)
      .geometry(),
  scooter: () => new Kit().box(0, 0.1, 0.1, 0.25, 0.7, 1.5, W, Fx.tint, 0.8, 0.8).geometry(),
  tank: () => new Kit().cyl(0, 0.8, 0, 0.85, 1.6, W, Fx.tint, 7, 0.8, 0.3).geometry(),
  drum: () => new Kit().cyl(0, 0, 0, 0.62, 1.4, W, Fx.tint, 6, 0.55, 0.15).geometry(),
  palm: () => palmTree(2, 10),
  tree: () => broadleaf(3, 6.4, 3.3, 20, 1.5, true),
  tree2: () => broadleaf(9, 8.6, 2.9, 20, 1.5, true),
  // Two cloth slopes in the average of stripe and white, over a crowded table
  stall: () =>
    new Kit()
      .quad([-1.75, 2.35, -1.45], [-1.75, 2.62, 1.32], [1.75, 2.62, 1.32], [1.75, 2.35, -1.45], W, Fx.stripes)
      .quad([1.75, 2.35, -1.45], [1.75, 2.62, 1.32], [-1.75, 2.62, 1.32], [-1.75, 2.35, -1.45], dark)
      .quad([1.75, 2.35, -1.46], [-1.75, 2.35, -1.46], [-1.75, 2.13, -1.48], [1.75, 2.13, -1.48], W, Fx.stripes)
      .box(0, 0.1, -0.1, 3.1, 0.75, 0.95, [0.3, 0.2, 0.12])
      .geometry(),
  solar: () =>
    new Kit()
      .quad(
        [-2.6, 0.35, -0.85],
        [-2.6, 1.05, 0.85],
        [2.6, 1.05, 0.85],
        [2.6, 0.35, -0.85],
        [0.018, 0.03, 0.075],
        Fx.glass,
      )
      .geometry(),
  duct: () =>
    new Kit()
      .box(0, 0.3, 0, 0.5, 0.5, 4.4, [0.5, 0.51, 0.52], Fx.metal)
      .box(0, 0, 2, 1.5, 1.3, 1.5, [0.55, 0.56, 0.56])
      .geometry(),
  stairs: () => new Kit().box(0, 0, 0, 3, 2.8, 4.2, [0.92, 0.92, 0.92], Fx.tint).geometry(),
  condenser: () => new Kit().box(0, 0.1, 0, 1.05, 0.84, 0.45, [0.6, 0.6, 0.58]).geometry(),
  balcony: () => new Kit().box(0, -0.12, -0.6, 1, 1.08, 1.17, [0.76, 0.76, 0.75], Fx.tint).geometry(),
  ac: () => new Kit().box(0, 0, -0.32, 0.85, 0.58, 0.32, [0.5, 0.5, 0.48]).geometry(),
  awning: () =>
    new Kit()
      .quad(
        [0.5, -0.02, 0],
        [-0.5, -0.02, 0],
        [-0.5, -0.62, -1.35],
        [0.5, -0.62, -1.35],
        [0.92, 0.9, 0.85],
        Fx.tint,
      )
      .quad(
        [0.5, -0.62, -1.35],
        [-0.5, -0.62, -1.35],
        [-0.5, -0.86, -1.36],
        [0.5, -0.86, -1.36],
        [0.9, 0.88, 0.85],
        Fx.tint,
      )
      .geometry(),
  lamp: () =>
    new Kit()
      .bar([0, 0, 0], [0, 6.9, 0], 0.08, [0.16, 0.17, 0.17], 0, 3)
      .box(0, 6.95, -1.3, 0.24, 0.12, 2, [0.2, 0.21, 0.21])
      .box(0, 6.9, -1.98, 0.3, 0.06, 0.6, [0.9, 0.85, 0.7], Fx.lamp)
      .geometry(),
  pole: () => new Kit().bar([0, 0, 0], [0, 8.6, 0], 0.13, [0.3, 0.27, 0.23], 0, 3).geometry(),
  rock: () => boulder(0),
}
const reach: Record<string, number> = {
  stairs: 5000,
  tank: 1000,
  drum: 560,
  condenser: 560,
  solar: 5000,
  antenna: 500,
  dish: 450,
  laundry: 450,
  duct: 1100,
  shade: 5000,
  balcony: 560,
  ac: 330,
  awning: 900,
  lamp: 550,
  pole: 600,
  bench: 260,
  planter: 380,
  bollard: 260,
  bin: 300,
  grate: 220,
  scooter: 420,
  car: 5000,
  van: 5000,
  stall: 1500,
  parasol: 900,
  fountain: 5000,
  post: 500,
  pile: 5000,
  boat: 5000,
  crates: 900,
  cradle: 900,
  container: 5000,
  mast: 5000,
  fence: 650,
  tower: 5000,
  flagpole: 1500,
  beacon: 5000,
  rock: 5000,
  tree: 5000,
  tree2: 5000,
  palm: 5000,
}
/** Stand-ins too small on screen for their shadow to be missed */
const flat = new Set(['balcony', 'awning', 'lamp', 'pole', 'rock', 'solar', 'duct', 'tank', 'stall'])
const noShadow = new Set([
  'scooter',
  'laundry',
  'planter',
  'cradle',
  'grate',
  'antenna',
  'ac',
  'dish',
  'pile',
  'bollard',
  'bin',
  'fence',
  'condenser',
  'planter',
  'drum',
])

/** Leaf atlas with opaque colour behind the alpha, so mip levels never bleed black. */
function leaves(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  draw(c)
  const d = c.getImageData(0, 0, w, h).data
  let r = 0,
    g = 0,
    b = 0,
    n = 1
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) ((r += d[i]), (g += d[i + 1]), (b += d[i + 2]), n++)
  for (let i = 0; i < d.length; i += 4)
    if (d[i + 3] < 200) ((d[i] = r / n), (d[i + 1] = g / n), (d[i + 2] = b / n))
  const t = new T.DataTexture(new Uint8Array(d.buffer), w, h)
  t.colorSpace = T.SRGBColorSpace
  t.generateMipmaps = true
  t.minFilter = T.LinearMipmapLinearFilter
  t.magFilter = T.LinearFilter
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}
/** Left half: a leafy spray. Right half: one palm frond, tip at the top row. */
function foliage() {
  const rnd = random(23)
  return leaves(1024, 512, (c) => {
    for (let i = 0; i < 1500; i++) {
      // Leaves gather on twigs, leaving ragged gaps between them
      const twig = i % 46,
        ta = twig * 2.4,
        tr = Math.sqrt((twig + 0.5) / 46) * 196,
        a = rnd() * 6.283,
        r = Math.sqrt(rnd()) * 40
      const x = 256 + Math.cos(ta) * tr + Math.cos(a) * r * 1.2,
        y = 256 + Math.sin(ta) * tr + Math.sin(a) * r,
        l = 6.5 + rnd() * 8.5,
        k = i / 1500
      c.save()
      c.translate(x, y)
      c.rotate(ta + (rnd() - 0.5) * 2.6)
      c.fillStyle = `hsl(${74 + rnd() * 30} ${34 + rnd() * 20}% ${12 + k * 20 + rnd() * 9}%)`
      c.beginPath()
      c.ellipse(0, 0, l, l * 0.44, 0, 0, 6.283)
      c.fill()
      c.restore()
    }
    for (let s = -1; s <= 1; s += 2)
      for (let i = 0; i < 84; i++) {
        const t = i / 83,
          y = 14 + t * 470,
          l = 128 * Math.pow(Math.sin(Math.min(1, t * 1.12 + 0.1) * Math.PI * 0.86), 0.6) * (0.9 + rnd() * 0.18)
        c.strokeStyle = `hsl(${72 + rnd() * 22} ${38 + rnd() * 14}% ${20 + rnd() * 15}%)`
        c.lineWidth = 4.6 - 1.4 * t
        c.beginPath()
        c.moveTo(768, y)
        c.quadraticCurveTo(768 + s * l * 0.5, y - 14, 768 + s * l, y + 24 + rnd() * 14)
        c.stroke()
      }
    c.strokeStyle = '#8b8a4c'
    c.lineWidth = 7
    c.beginPath()
    c.moveTo(768, 10)
    c.lineTo(768, 506)
    c.stroke()
  })
}
type Leafy = { p: number[]; n: number[]; u: number[]; c: number[]; f: number[] }
const card = (o: Leafy, v: number[][], uv: number[][], normals: number[][], shade: number[], role: number) => {
  for (const k of [0, 1, 2, 0, 2, 3])
    (o.p.push(...v[k]),
      o.n.push(...normals[k]),
      o.u.push(...uv[k]),
      o.c.push(shade[k], shade[k], shade[k]),
      o.f.push(role))
}
function trunk(o: Leafy, path: number[][], radius: (t: number) => number, sides: number) {
  for (let i = 1; i < path.length; i++)
    for (let k = 0; k < sides; k++) {
      const at = (j: number, q: number) => {
        const a = (q / sides) * 6.2832,
          r = radius(j / (path.length - 1))
        return [path[j][0] + Math.cos(a) * r, path[j][1], path[j][2] + Math.sin(a) * r]
      }
      const nn = (q: number) => [Math.cos((q / sides) * 6.2832), 0, Math.sin((q / sides) * 6.2832)]
      card(
        o,
        [at(i - 1, k + 1), at(i - 1, k), at(i, k), at(i, k + 1)],
        [
          [0, 0],
          [0, 0],
          [0, 0],
          [0, 0],
        ],
        [nn(k + 1), nn(k), nn(k), nn(k + 1)],
        [1, 1, 1, 1],
        1,
      )
    }
}
const leafyGeometry = (o: Leafy) => {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(o.p, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(o.n, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(o.u, 2))
  g.setAttribute('color', new T.Float32BufferAttribute(o.c, 3))
  g.setAttribute('fx', new T.Float32BufferAttribute(o.f, 1))
  return g
}
function broadleaf(seed: number, tall: number, wide: number, cards: number, grow = 1, simple = false) {
  const o: Leafy = { p: [], n: [], u: [], c: [], f: [] },
    rnd = random(seed),
    q = new T.Quaternion(),
    e = new T.Euler()
  const stem = [
    [0, -0.3, 0],
    [0.08, 1.3, 0.04],
    [-0.05, 2.6, 0.1],
    [0.1, 4, 0],
  ]
  trunk(o, simple ? [stem[0], stem[3]] : stem, (t) => 0.2 - 0.1 * t, simple ? 3 : 6)
  for (let i = 0; i < 4; i++) {
    const a = i * 1.6 + rnd(),
      twig = 3.5 + rnd()
    if (simple) continue
    trunk(
      o,
      [
        [0, 2.2 + i * 0.2, 0],
        [Math.cos(a) * 1.3, twig, Math.sin(a) * 1.3],
      ],
      (t) => 0.09 - 0.05 * t,
      4,
    )
  }
  const lobes = Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * 6.283 + rnd()
    return i
      ? [
          Math.cos(a) * wide * 0.5,
          tall * (0.62 + rnd() * 0.22),
          Math.sin(a) * wide * 0.5,
          wide * (0.42 + rnd() * 0.16),
        ]
      : [0, tall * 0.84, 0, wide * 0.55]
  })
  for (let i = 0; i < cards; i++) {
    const b = lobes[i % 6],
      y = 1 - 1.55 * rnd(),
      r = Math.sqrt(Math.max(0, 1 - y * y)),
      a = rnd() * 6.283,
      d = [Math.cos(a) * r, y, Math.sin(a) * r],
      k = 0.72 + rnd() * 0.28
    const c = [b[0] + d[0] * b[3] * k, b[1] + d[1] * b[3] * 0.72 * k, b[2] + d[2] * b[3] * k],
      s = wide * (0.33 + rnd() * 0.14) * grow
    q.setFromUnitVectors(
      new T.Vector3(0, 0, 1),
      new T.Vector3(d[0] + rnd() - 0.5, d[1] + rnd() * 0.7, d[2] + rnd() - 0.5).normalize(),
    ).multiply(new T.Quaternion().setFromEuler(e.set(0, 0, rnd() * 6)))
    const v = [
      [-s, -s],
      [s, -s],
      [s, s],
      [-s, s],
    ].map(([x, y]) => {
      const p = new T.Vector3(x, y, 0).applyQuaternion(q)
      return [c[0] + p.x, c[1] + p.y, c[2] + p.z]
    })
    const n = v.map((p) => {
      const m = new T.Vector3(
        p[0] * 0.7 + d[0],
        (p[1] - tall * 0.55) * 0.9 + d[1],
        p[2] * 0.7 + d[2],
      ).normalize()
      return [m.x, m.y, m.z]
    })
    card(
      o,
      v,
      [
        [0, 0],
        [0.5, 0],
        [0.5, 1],
        [0, 1],
      ],
      n,
      v.map((p) => 0.42 + 0.66 * Math.min(1, Math.max(0, (p[1] - tall * 0.42) / (tall * 0.65)))),
      0,
    )
  }
  return leafyGeometry(o)
}
function palmTree(n = 4, fronds = 17) {
  const o: Leafy = { p: [], n: [], u: [], c: [], f: [] },
    rnd = random(31),
    path = [0, 1, 2, 3, 4, 5].map((i) => [0.035 * i * i, i * 1.55 - 0.3, 0.012 * i * i]),
    top = path[5]
  trunk(
    o,
    n > 2 ? path : [path[0], path[3], path[5]],
    (t) => 0.21 - 0.08 * t + (t === 0 ? 0.08 : 0),
    n > 2 ? 7 : 3,
  )
  for (let i = 0; i < fronds; i++) {
    const a = i * 2.4 + rnd() * 0.3,
      lift = 1.05 - (i / fronds) * 1.35,
      len = 3.3 + rnd() * 0.7,
      c = Math.cos(a),
      s = Math.sin(a),
      spine: number[][] = []
    for (let k = 0; k <= n; k++) {
      const t = k / n
      spine.push([
        top[0] + c * len * t * (0.96 - 0.14 * t),
        top[1] + 0.05 + lift * 1.7 * t - (1.35 + lift * 0.75) * 1.5 * t * t,
        top[2] + s * len * t * (0.96 - 0.14 * t),
      ])
    }
    for (let k = 0; k < n; k++)
      for (const e of [-1, 1]) {
        const w = 0.78,
          droop = 0.34,
          A = spine[k],
          B = spine[k + 1],
          edge = (p: number[]) => [p[0] - s * w * e, p[1] - droop, p[2] + c * w * e]
        const up = [c * 0.25 - s * e * 0.35, 0.9, s * 0.25 + c * e * 0.35],
          sh = 0.62 + 0.4 * (1 - i / fronds),
          v0 = k / n,
          v1 = (k + 1) / n
        card(
          o,
          [A, B, edge(B), edge(A)],
          [
            [0.75, 1 - v0],
            [0.75, 1 - v1],
            [0.75 + e * 0.25, 1 - v1],
            [0.75 + e * 0.25, 1 - v0],
          ],
          [up, up, up, up],
          [sh * 0.8, sh, sh, sh * 0.8],
          0,
        )
      }
  }
  return leafyGeometry(o)
}

export function makeProps(ctx: Context, plan: Plan, shared: Shared) {
  const m = ctx.assets.material,
    root = new T.Group()
  const vertex = {
    common:
      '@\nattribute float fx;varying float vFx;varying vec3 vW,vO;uniform float citySeconds;uniform float fade;',
  }
  const place = /* glsl */ `@
vFx=fx;vO=position;
#ifdef USE_INSTANCING
vec4 at=modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
#else
vec4 at=modelMatrix*vec4(0.,0.,0.,1.);
#endif
`
  const solid = new T.MeshStandardMaterial({ vertexColors: true })
  /** range in metres, or a value the caller keeps up to date with the zoom */
  const solidFor = (range: number | { value: number }) => {
    const u = typeof range === 'number' ? { value: range } : range
    const mat = solid.clone()
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, shared.uniforms, {
        fade: u,
        ribs: { value: m.container_side_col },
        ribBump: { value: m.container_side_nor },
      })
      patch(s, 'vertexShader', {
        ...vertex,
        color_vertex:
          'vColor=vec4(color,1.);\n#ifdef USE_INSTANCING_COLOR\nif(fx==1.||fx==4.||fx==6.||fx==10.)vColor.rgb*=instanceColor;\n#endif',
        begin_vertex:
          place +
          `float gap=distance(at.xyz,cameraPosition);if(fade<1e5)transformed*=1.-smoothstep(fade*.86,fade,gap);
if(fx==4.)transformed.z+=sin(citySeconds*2.3+position.x*2.+at.x)*.12*(1.+position.x*.1);`,
        project_vertex: `@
#ifdef USE_INSTANCING
vW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
#else
vW=(modelMatrix*vec4(transformed,1.)).xyz;
#endif`,
      })
      patch(s, 'fragmentShader', {
        common: `@\n${common}\nuniform sampler2D ribs,ribBump;varying float vFx;varying vec3 vW,vO;`,
        color_fragment: /* glsl */ `@
int k=int(vFx+.5);float rough=.78,metal=0.;vec3 glow=vec3(0.),tilt=vec3(0.);vec4 dirt=nz(vW.xz*.07+vW.y*.05),big=nz(vW.xz*.013+vW.y*.02);
if(k==8){vec2 q=vec2(vO.x+vO.y,vO.x-vO.y)*5.;vec2 f=abs(fract(q)-.5);float w=max(fwidth(q.x),fwidth(q.y));float wire=smoothstep(.43-w,.45,max(f.x,f.y));if(mix(wire,.22,smoothstep(.3,.9,w))<h1(gl_FragCoord.xy)*.9+.05)discard;}
diffuseColor.rgb*=k==2||k==3?1.:mix(.66,1.1,dirt.r)*mix(.8,1.08,big.g);
if(k==9){vec4 a=nz(vW.xz*.21+vW.y*.13),b=nz(vW.xz*.73-vW.y*.31),c=nz(vW.xz*.055);vec2 q=vec2(vW.x+vW.y,vW.z-vW.y*.6);float lump=h1(floor(q*1.9+a.rg*2.)),bits=h1(floor(q*5.3+b.rg*3.));
 vec3 dust=mix(vec3(.3,.28,.245),vec3(.17,.155,.135),c.r);diffuseColor.rgb=dust*(.45+.55*lump+.45*bits)*mix(.35,1.15,smoothstep(.25,.6,b.g));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.27,.125,.075)*(.5+bits),step(.86,lump)*.8);tilt=vec3(b.r-.5,0.,b.g-.5)*1.5+vec3(lump-.5,0.,bits-.5)*.8;rough=.95;}
if(k==1){rough=.42;}
if(k==10){float s=(1.75-vO.x)*2.,w=max(fwidth(s),1e-3);float white=smoothstep(.5-w*.5,.5+w*.5,abs(fract(s*.5+.25)-.5)*2.);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.7,.7,.68),mix(white,.5,smoothstep(.6,1.4,w)));}
if(k==2){rough=.07;}
if(k==3){glow=vec3(1.,.72,.42)*cityLamps*9.;}
if(k==5){rough=.3;metal=.7;}
if(k==7){rough=.04;tilt.xz=(nz(vW.xz*.09+citySeconds*.03).rg-.5)*.4;}
if(k==6){vec3 n=normalize(cross(dFdx(vW),dFdy(vW)));bool top=abs(n.y)>.6;float a=abs(vO.x)>1.215?vO.z:vO.x;vec2 uv=vec2(a/2.6,vO.y/2.6);if(top)uv=vec2(vO.z/2.6,vO.x/2.6);
 float t=dot(texture2D(ribs,uv).rgb,vec3(.33));diffuseColor.rgb*=t*2.4;float r=texture2D(ribBump,uv).r-.5;if(!top){vec3 along=normalize(cross(vec3(0.,1.,0.),n));tilt=along*r*1.1;}
 float rust=smoothstep(.6,.8,nz(vec2(a*.11,vO.y*.03)+big.r).r+(top?.12:0.));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.2,.085,.04),rust*.7);
 vec2 e=vec2(abs(vO.x)>1.215?6.095-abs(vO.z):1.22-abs(vO.x),min(vO.y,2.59-vO.y));diffuseColor.rgb*=mix(.6,1.,smoothstep(.05,.14,min(e.x,e.y)));rough=.55;}
vec4 m=area(vW.xz);float ao=mix(.6,1.,clamp(m.g+vW.y*.03,0.,1.));glow+=LAMP*m.r*1.1*cityLamps*diffuseColor.rgb*exp(-max(0.,vW.y-7.)*.22);
diffuseColor.rgb*=1.-.25*cityWet;rough=mix(rough,rough*.6,cityWet);`,
        roughnessmap_fragment: 'float roughnessFactor=rough;',
        metalnessmap_fragment: 'float metalnessFactor=metal;',
        normal_fragment_maps: 'normal=normalize(normal+(viewMatrix*vec4(tilt,0.)).xyz);',
        emissivemap_fragment: 'totalEmissiveRadiance+=glow;',
        lights_physical_fragment: '@\nif(k==2)material.specularColorBlended=vec3(.13);',
        lights_fragment_end:
          '@\nreflectedLight.indirectDiffuse*=ao;reflectedLight.indirectDiffuse+=bounce(inverseTransformDirection(normal,viewMatrix),ao)*BRDF_Lambert(material.diffuseContribution);reflectedLight.indirectSpecular*=ao;',
      })
    }
    mat.customProgramCacheKey = () => 'city-prop'
    return mat
  }
  const leafMap = foliage()
  const leaf = new T.MeshStandardMaterial({
    map: leafMap,
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.75,
    alphaTest: 0.4,
  })
  const sway = /* glsl */ `if(fx<.5){float g=sin(citySeconds*1.3+at.x*.21+at.z*.17+position.x)*.05+sin(citySeconds*3.1+position.z*2.+at.z)*.02;transformed.xz+=g*position.y*.18*vec2(1.,.6);}`
  leaf.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared.uniforms, { fade: { value: 1e5 } })
    patch(s, 'vertexShader', {
      ...vertex,
      begin_vertex: place + sway,
      project_vertex: '@\nvW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;',
    })
    patch(s, 'fragmentShader', {
      common: `@\n${common}\nvarying float vFx;varying vec3 vW,vO;`,
      map_fragment: /* glsl */ `
if(vFx>.5){diffuseColor.rgb=vec3(.21,.165,.12)*(.55+.8*nz(vec2(vO.x+vO.z,vO.y*2.)*.35).g);diffuseColor.a=1.;}
else{vec4 t=texture2D(map,vMapUv);vec2 d=fwidth(vMapUv)*512.;float lod=max(0.,log2(max(d.x,d.y)));t.a*=1.+lod*.28;if(vMapUv.x<.5){vec3 g=normalize(cross(dFdx(vW),dFdy(vW)));t.a*=smoothstep(.08,.34,abs(dot(g,normalize(cameraPosition-vW))));}diffuseColor*=vec4(t.rgb,min(t.a,1.));diffuseColor.rgb*=vec3(.76,.6,.66)*mix(.7,1.25,nz(vW.xz*.031).r);}`,
      normal_fragment_begin:
        'float faceDirection=1.;vec3 normal=normalize(vNormal);{vec3 e=normalize(vViewPosition);float d=dot(normal,e);if(d<.1)normal=normalize(normal+e*(.1-d));}vec3 nonPerturbedNormal=normal;',
      lights_physical_fragment: '@\nmaterial.specularColorBlended*=.35;material.specularF90=.12;',
      lights_fragment_end:
        '@\nreflectedLight.indirectSpecular*=0.;reflectedLight.indirectDiffuse+=bounce(vec3(0.),.8)*BRDF_Lambert(material.diffuseContribution);',
      emissivemap_fragment:
        'vec4 m=area(vW.xz);totalEmissiveRadiance+=LAMP*m.r*.8*cityLamps*diffuseColor.rgb*exp(-max(0.,vW.y-8.)*.25);diffuseColor.rgb*=1.-.2*cityWet;',
    })
  }
  const leafDepth = new T.MeshDepthMaterial({
    depthPacking: T.RGBADepthPacking,
    map: leafMap,
    alphaTest: 0.4,
    side: T.DoubleSide,
  })
  leafDepth.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { citySeconds: shared.uniforms.citySeconds, fade: { value: 1e5 } })
    patch(s, 'vertexShader', { ...vertex, begin_vertex: place + sway, project_vertex: '@\nvW=vec3(0.);' })
    patch(s, 'fragmentShader', {
      common: '@\nvarying float vFx;',
      map_fragment: '@\nif(vFx>.5)diffuseColor.a=1.;',
    })
  }

  type Layer = {
    mesh: T.InstancedMesh
    far: T.InstancedMesh | null
    range: number
    fade: { value: number }
    near: number
    all: Float32Array
    tint: Float32Array
    xz: Float32Array
    n: number
    hidden: Uint8Array
    /** Instances by map square */
    cells: Map<number, number[]>
  }
  const layerList: Layer[] = [],
    /** What stands on each building */
    owned = new Map<number, [Layer, number][]>()
  const matrix = new T.Matrix4(),
    q = new T.Quaternion(),
    up = new T.Vector3(0, 1, 0),
    pos = new T.Vector3(),
    scale = new T.Vector3()
  for (const [type, data] of Object.entries(plan.props)) {
    const n = data.length / STRIDE,
      green = type === 'tree' || type === 'tree2' || type === 'palm',
      range = reach[type],
      fade = { value: range }
    if (!range) throw new Error('No range for prop ' + type)
    const geometry =
      type === 'tree'
        ? broadleaf(3, 6.4, 3.3, 60)
        : type === 'tree2'
          ? broadleaf(9, 8.6, 2.9, 60)
          : type === 'palm'
            ? palmTree()
            : models[type]().geometry()
    const mesh = new T.InstancedMesh(geometry, green ? leaf : solidFor(fade), n)
    if (green) mesh.customDepthMaterial = leafDepth
    mesh.name = type
    mesh.frustumCulled = false
    mesh.castShadow = !noShadow.has(type)
    mesh.receiveShadow = type !== 'grate'
    const all = new Float32Array(n * 16),
      tint = new Float32Array(n * 3),
      xz = new Float32Array(n * 2),
      hidden = new Uint8Array(n)
    let far: T.InstancedMesh | null = null
    if (distant[type]) {
      far = new T.InstancedMesh(distant[type](), mesh.material, n)
      far.customDepthMaterial = mesh.customDepthMaterial
      far.name = type + ' far'
      far.frustumCulled = false
      far.castShadow = mesh.castShadow && !flat.has(type)
      far.receiveShadow = true
      far.instanceMatrix.setUsage(T.DynamicDrawUsage)
      far.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3), 3)
      root.add(far)
    }
    const cells = new Map<number, number[]>(),
      layer: Layer = {
        mesh,
        far,
        range,
        fade,
        near: closeUp[type] ?? NEAR,
        all,
        tint,
        xz,
        n,
        hidden,
        cells,
      }
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE
      matrix
        .compose(
          pos.set(data[o], data[o + 1], data[o + 2]),
          q.setFromAxisAngle(up, -data[o + 3]),
          scale.set(data[o + 4], data[o + 5], data[o + 6]),
        )
        .toArray(all, i * 16)
      tint.set([data[o + 7], data[o + 8], data[o + 9]], i * 3)
      xz.set([data[o], data[o + 2]], i * 2)
      const on = data[o + 10]
      if (on >= 0) owned.get(on)?.push([layer, i]) ?? owned.set(on, [[layer, i]])
      const k = cellAt(data[o]) * SIDE + cellAt(data[o + 2])
      cells.get(k)?.push(i) ?? cells.set(k, [i])
    }
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3), 3)
    layerList.push(layer)
    root.add(mesh)
  }
  // ---- which map squares are in the picture, with a margin so that small camera moves need no refill
  const view = makeView(),
    shown = new Uint8Array(SIDE * SIDE),
    filledAt = new T.Vector3(1e9, 0, 0)
  let gain = 1
  const looks = (k: number, spare: number) =>
    view.sees(Math.floor(k / SIDE) * CELL + CELL / 2 - HALF, 12, (k % SIDE) * CELL + CELL / 2 - HALF, spare)
  /** True when the instance buffers no longer suit the camera. */
  const stale = (eye: T.Vector3) => {
    view.aim(eye)
    const g = view.gain
    // Shadows reach into the picture from outside it, further when the sun is low.
    const reach = CELL * 0.72 + 12 + Math.min(60, 12 / Math.max(0.1, ctx.sky.state.direction.y))
    let old = eye.distanceToSquared(filledAt) > 900 || Math.abs(g / gain - 1) > 0.06
    if (!old) for (const k of used) if (!shown[k] && looks(k, reach)) old = true
    if (!old) return false
    filledAt.copy(eye)
    gain = g
    for (const k of used) shown[k] = looks(k, reach + 45) ? 1 : 0
    return true
  }
  const fill = (l: Layer) => {
    const counts = [0, 0],
      meshes = l.far ? [l.mesh, l.far] : [l.mesh],
      eye = filledAt,
      near = (l.near * gain) ** 2,
      reach = l.range < ALWAYS ? l.range * gain * 1.06 + CELL * 0.72 + 30 : 1e9
    const copy = (i: number) => {
      if (l.hidden[i]) return
      const dx = l.xz[i * 2] - eye.x,
        dz = l.xz[i * 2 + 1] - eye.z,
        w = l.far && dx * dx + dz * dz + eye.y * eye.y > near ? 1 : 0,
        n = counts[w]++
      const m = meshes[w].instanceMatrix.array as Float32Array,
        c = meshes[w].instanceColor!.array as Float32Array
      for (let k = 0, a = n * 16, b = i * 16; k < 16; k++) m[a + k] = l.all[b + k]
      for (let k = 0, a = n * 3, b = i * 3; k < 3; k++) c[a + k] = l.tint[b + k]
    }
    for (const [k, ids] of l.cells) {
      if (!shown[k]) continue
      const dx = Math.floor(k / SIDE) * CELL + CELL / 2 - HALF - eye.x,
        dz = (k % SIDE) * CELL + CELL / 2 - HALF - eye.z
      if (dx * dx + dz * dz + eye.y * eye.y < reach * reach) for (const i of ids) copy(i)
    }
    meshes.forEach((mesh, w) => {
      mesh.count = counts[w]
      mesh.visible = counts[w] > 0
      for (const a of [mesh.instanceMatrix, mesh.instanceColor!]) {
        a.clearUpdateRanges()
        a.addUpdateRange(0, counts[w] * a.itemSize)
        a.needsUpdate = true
      }
    })
  }
  // Overhead cables
  const wire = new T.BufferGeometry(),
    wp: number[] = [],
    w = plan.wires
  for (let i = 0; i < w.length; i += 6) {
    const len = Math.hypot(w[i + 3] - w[i], w[i + 5] - w[i + 2]),
      n = 6
    for (let k = 0; k < n; k++)
      for (const t of [k / n, (k + 1) / n])
        wp.push(
          w[i] + (w[i + 3] - w[i]) * t,
          w[i + 1] + (w[i + 4] - w[i + 1]) * t - len * 0.1 * t * (1 - t),
          w[i + 2] + (w[i + 5] - w[i + 2]) * t,
        )
  }
  wire.setAttribute('position', new T.Float32BufferAttribute(wp, 3))
  const lens = { value: 1 }
  const wireMaterial = new T.LineBasicMaterial({ color: '#0c0c0d', transparent: true, depthWrite: false })
  wireMaterial.onBeforeCompile = (s) => {
    s.uniforms.lens = lens
    patch(s, 'vertexShader', {
      common: '@\nuniform float lens;varying float vGap;',
      project_vertex: '@\nvGap=-mvPosition.z/lens;',
    })
    patch(s, 'fragmentShader', {
      common: '@\nvarying float vGap;',
      map_fragment: 'diffuseColor.a*=min(.85,26./max(vGap,1.))*smoothstep(330.,200.,vGap);',
    })
  }
  const lines = new T.LineSegments(wire, wireMaterial)
  root.add(lines)

  const used = [...new Set(layerList.flatMap((l) => [...l.cells.keys()]))],
    dirty = new Set<Layer>()
  return {
    root,
    solidFor,
    /** Learns the lens from the frame being drawn */
    learn: view.learn,
    /** Hide or restore everything mounted on a building. test() says whether a piece still has support. */
    strip(body: number, test: (x: number, y: number, z: number) => boolean) {
      for (const [l, i] of owned.get(body) ?? []) {
        const h = test(l.all[i * 16 + 12], l.all[i * 16 + 13], l.all[i * 16 + 14]) ? 0 : 1
        if (l.hidden[i] !== h) ((l.hidden[i] = h), dirty.add(l))
      }
    },
    update(eye: T.Vector3) {
      const all = stale(eye)
      for (const l of all ? layerList : dirty) fill(l)
      for (const l of layerList) l.fade.value = l.range < ALWAYS ? l.range * view.gain : 1e5
      lens.value = view.gain
      lines.visible = eye.y < 340 * view.gain
      dirty.clear()
    },
    dispose() {
      leafMap.dispose()
      leafDepth.dispose()
      root.traverse((o) => {
        if (o instanceof T.Mesh || o instanceof T.LineSegments) {
          o.geometry.dispose()
          ;(o.material as T.Material).dispose()
          if (o instanceof T.InstancedMesh) o.dispose()
        }
      })
    },
  }
}
export type Props = ReturnType<typeof makeProps>
export const fuelModel = () => models.fuel().geometry()
