/** Tern, the player's twin-tail strike jet, and the rival delta interceptor. Both are original designs. */
import * as T from 'three'
import { lerp, smooth } from '../util'
import {
  Kit,
  box,
  deform,
  facing,
  flip,
  loft,
  mixStation,
  oval,
  pipe,
  plate,
  rod,
  steps,
  table,
  turned,
  wing,
  type Look,
  type Part,
  type Station,
} from './kit'
import type { Piece, Style } from './rig'
import { Sheet, type P2, type P3, type Pen } from './sheet'

const DARK = '#14171a'
const metal: Look = { c: '#6f7276', rough: 0.42, metal: 0.85 }
const black: Look = { c: DARK, rough: 0.7 }

/** Seat, instrument coaming, head-up glass frame and a suited pilot. */
export function cockpit(k: Kit, z: number, y: number, helmet = '#c9ccc6') {
  const suit: Look = { c: '#3b4436', rough: 0.92 }
  k.add(box(0.46, 0.75, 0.14, 0.04), { c: '#23262a', rough: 0.8 }, [0, y - 0.18, z + 0.33], [-0.28, 0, 0])
  k.add(box(0.3, 0.26, 0.16, 0.05), { c: '#2c3024', rough: 0.85 }, [0, y + 0.2, z + 0.42], [-0.2, 0, 0])
  k.add(
    box(0.025, 0.22, 0.04, 0.008),
    { c: '#8c7420', rough: 0.6 },
    [0.17, y + 0.22, z + 0.45],
    [-0.2, 0, 0],
    1,
  )
  k.add(
    box(0.025, 0.22, 0.04, 0.008),
    { c: '#8c7420', rough: 0.6 },
    [-0.17, y + 0.22, z + 0.45],
    [-0.2, 0, 0],
    1,
  )
  // Torso, harness, arms, thighs.
  k.add(
    loft([
      oval(0, 0, 0, 0.17, 0.12, 0.12, 2.4, 12),
      oval(0.22, 0, 0.01, 0.2, 0.14, 0.13, 2.4, 12),
      oval(0.4, 0, 0, 0.21, 0.1, 0.11, 2.3, 12),
      oval(0.47, 0, 0, 0.09, 0.07, 0.07, 2, 12),
    ]),
    suit,
    [0, y - 0.5, z + 0.18],
    [-Math.PI / 2 - 0.16, 0, 0],
  )
  k.add(
    box(0.05, 0.42, 0.03, 0.01),
    { c: '#77785f', rough: 0.9, mirror: true },
    [0.09, y - 0.26, z + 0.075],
    [-0.16, 0, 0.12],
  )
  k.add(
    pipe(
      [
        [0.21, y - 0.12, z + 0.2],
        [0.27, y - 0.36, z + 0.08],
        [0.2, y - 0.42, z - 0.2],
      ],
      0.055,
      7,
      true,
    ),
    { ...suit, mirror: true },
  )
  k.add(
    turned(
      [
        [-0.06, 0.02],
        [-0.03, 0.045],
        [0.04, 0.045],
      ],
      7,
    ),
    { c: '#1c1d1c', rough: 0.8, mirror: true },
    [0.2, y - 0.42, z - 0.22],
  )
  k.add(
    pipe(
      [
        [0.1, y - 0.55, z + 0.1],
        [0.13, y - 0.42, z - 0.3],
        [0.12, y - 0.8, z - 0.55],
      ],
      0.08,
      7,
      true,
    ),
    { ...suit, mirror: true },
  )
  // Helmet, visor, mask and hose.
  const head = new T.SphereGeometry(0.135, 16, 12)
  k.add(head, { c: helmet, rough: 0.35 }, [0, y + 0.13, z + 0.14], [0, 0, 0], [0.95, 1.05, 1.12])
  k.add(
    new T.SphereGeometry(0.138, 14, 7, Math.PI * 1.12, Math.PI * 0.76, 1.12, 0.7),
    { c: '#0a0b0d', rough: 0.05 },
    [0, y + 0.13, z + 0.135],
    [0, 0, 0],
    [0.98, 1.05, 1.16],
  )
  k.add(box(0.1, 0.1, 0.1, 0.03), { c: '#3a3e3f', rough: 0.7 }, [0, y + 0.035, z + 0.005], [0.35, 0, 0])
  k.add(
    pipe(
      [
        [0, y, z - 0.03],
        [0.05, y - 0.14, z - 0.03],
        [0.12, y - 0.3, z + 0.05],
      ],
      0.02,
      5,
      true,
    ),
    { c: '#1f2121', rough: 0.8 },
  )
  // Coaming and head-up display.
  // The hood is a shallow rounded shelf that ends well below the eye line.
  k.add(
    loft(
      [
        [-1.3, 0.2, 0.02, -0.52],
        [-1.15, 0.33, 0.06, -0.51],
        [-0.95, 0.39, 0.095, -0.49],
        [-0.72, 0.41, 0.115, -0.47],
        [-0.55, 0.42, 0.115, -0.46],
        [-0.51, 0.4, 0.09, -0.46],
      ].map(([d, w, h, dy]) => oval(z + d, 0, y + dy, w, h, 0.3, 2.6, 32)),
    ),
    { c: '#1d2021', rough: 0.95, crease: 70 },
  )
  k.add(box(0.3, 0.13, 0.012, 0.003), { c: '#0b1512', rough: 0.12 }, [0, y - 0.5, z - 0.504])
  for (const x of [-0.23, 0.23])
    k.add(box(0.13, 0.13, 0.012, 0.003), { c: '#0f2018', rough: 0.12 }, [x, y - 0.51, z - 0.502])
  // Projector housing and slim combiner posts; the pane itself belongs to the canopy glass.
  k.add(box(0.15, 0.04, 0.2, 0.012), { c: '#25292a', rough: 0.7 }, [0, y - 0.345, z - 0.72])
  k.add(
    box(0.008, 0.27, 0.018, 0.002),
    { c: '#33383a', rough: 0.5, mirror: true },
    [0.078, y - 0.2, z - 0.76],
    [0.42, 0, 0],
  )
}

type Pose = { at: P3; rot?: P3 }
function bomb(k: Kit, p: Pose = { at: [0, 0, 0] }) {
  const g: Look = { c: '#5c6450', rough: 0.62 }
  const add = (geo: T.BufferGeometry, l: Look) => {
    if (p.rot) geo.rotateX(p.rot[0])
    k.add(geo, l, p.at)
  }
  add(
    turned(
      [
        [-1.22, 0.012],
        [-1.18, 0.035],
        [-1.1, 0.045],
        [-1.0, 0.075],
        [-0.75, 0.13],
        [-0.4, 0.17],
        [0.1, 0.178],
        [0.5, 0.16],
        [0.85, 0.115],
        [1.02, 0.1],
      ],
      16,
    ),
    g,
  )
  add(
    turned(
      [
        [-1.24, 0.028],
        [-1.14, 0.045],
        [-0.98, 0.07],
        [-0.98, 0.082],
        [-0.72, 0.138],
      ],
      16,
    ),
    { c: '#8b8f8c', rough: 0.5, metal: 0.2 },
  )
  add(
    turned(
      [
        [-0.55, 0.163],
        [-0.5, 0.167],
        [-0.47, 0.17],
      ],
      16,
    ),
    { c: '#c2a22a', rough: 0.6 },
  )
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4
    const f = plate(
      [
        [0.62, 0.1],
        [0.86, 0.29],
        [1.16, 0.29],
        [1.16, 0.06],
      ],
      0.012,
    )
    f.rotateZ(a)
    add(f, g)
    const c = plate(
      [
        [-1.05, 0.05],
        [-0.92, 0.15],
        [-0.84, 0.15],
        [-0.84, 0.06],
      ],
      0.01,
    )
    c.rotateZ(a)
    add(c, g)
  }
  for (const z of [-0.18, 0.18]) add(box(0.03, 0.05, 0.05, 0.006).translate(0, 0.195, z), black)
}
export function missile(k: Kit, len = 2.9, r = 0.066, tone = '#c9ccca') {
  const h = len / 2
  k.add(
    turned(
      [
        [-h, 0.008],
        [-h + 0.03, r * 0.5],
        [-h + 0.09, r * 0.82],
        [-h + 0.2, r],
      ],
      14,
    ),
    { c: '#1c2023', rough: 0.18 },
  )
  k.add(
    turned(
      [
        [-h + 0.2, r],
        [h - 0.03, r],
        [h, r * 0.85],
        [h, r * 0.6],
        [h - 0.1, r * 0.45],
      ],
      14,
    ),
    { c: tone, rough: 0.5 },
  )
  for (const [z, c] of [
    [-h + 0.62, '#b8912a'],
    [h - 1.05, '#7d4a26'],
  ] as [number, string][])
    k.add(
      turned(
        [
          [z, r + 0.0015],
          [z + 0.045, r + 0.0015],
        ],
        14,
      ),
      { c, rough: 0.6 },
    )
  k.add(
    turned(
      [
        [-h + 0.44, r + 0.001],
        [-h + 0.47, r + 0.001],
      ],
      14,
    ),
    black,
  )
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4
    const f = plate(
      [
        [h - 0.46, r * 0.8],
        [h - 0.18, r + 0.17],
        [h - 0.05, r + 0.17],
        [h - 0.05, r * 0.8],
      ],
      0.008,
    )
    f.rotateZ(a)
    k.add(f, { c: '#9ea3a4', rough: 0.55 })
    const c = plate(
      [
        [-h + 0.38, r * 0.8],
        [-h + 0.56, r + 0.12],
        [-h + 0.6, r + 0.12],
        [-h + 0.62, r * 0.8],
      ],
      0.007,
    )
    c.rotateZ(a)
    k.add(c, { c: '#9ea3a4', rough: 0.55 })
  }
}
export function part(sheet: Sheet, make: (k: Kit) => void) {
  const k = new Kit(sheet)
  make(k)
  return k.build()
}
/** Convergent nozzle with petals, liner and a glowing turbine face. */
function nozzle(k: Kit, x: number, y: number, z0: number, r: number, len: number, both = true) {
  const at: P3 = [x, y, z0]
  const o = { mirror: both }
  k.add(
    turned(
      [
        [-0.05, r],
        [0.1, r * 1.012],
        [0.13, r * 0.985],
      ],
      30,
    ),
    { c: '#53565a', rough: 0.45, metal: 0.7, ...o },
    at,
  )
  const petals = (p: P2[], n: number, lift: number) =>
    loft(
      p.map(([z, q]) =>
        Array.from({ length: n * 2 }, (_, i): P3 => {
          const a = ((Math.floor(i / 2) + (i % 2) * 0.94) / n) * Math.PI * 2,
            e = q * (1 + (i % 2) * lift)
          return [Math.cos(a) * e, Math.sin(a) * e, z]
        }),
      ),
      { capA: false, capB: false },
    )
  k.add(
    petals(
      [
        [0.12, r * 0.965],
        [len * 0.42, r * 0.935],
      ],
      24,
      0.022,
    ),
    { c: '#57524e', rough: 0.42, metal: 0.8, crease: 12, ...o },
    at,
  )
  k.add(
    petals(
      [
        [len * 0.4, r * 0.92],
        [len * 0.7, r * 0.85],
        [len, r * 0.738],
      ],
      24,
      0.028,
    ),
    { c: '#37332f', rough: 0.52, metal: 0.7, crease: 12, ...o },
    at,
  )
  const inner = (p: P2[], l: Look) => k.add(flip(loftOpen(p, 30)), { ...l, ...o }, at)
  inner(
    [
      [len, r * 0.735],
      [len * 0.62, r * 0.64],
      [len * 0.3, r * 0.72],
    ],
    { c: '#8b8078', rough: 0.75, metal: 0.25, lamp: 4 },
  )
  inner(
    [
      [len * 0.3, r * 0.72],
      [-0.3, r * 0.78],
    ],
    { c: '#4d4845', rough: 0.8, metal: 0.3, lamp: 4 },
  )
  k.add(
    turned(
      [
        [-0.3, r * 0.78],
        [-0.29, r * 0.3],
        [-0.05, 0.02],
      ],
      24,
    ),
    { c: '#2a2624', rough: 0.7, metal: 0.4, lamp: 4, ...o },
    at,
  )
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    k.add(
      box(r * 0.62, 0.02, 0.05, 0.004)
        .translate(r * 0.46, 0, 0)
        .rotateZ(a),
      { c: '#171513', rough: 0.8, ...o },
      [x, y, z0 - 0.12],
    )
  }
}
function loftOpen(p: P2[], seg: number) {
  return loft(
    p.map(([z, q]) =>
      Array.from({ length: seg }, (_, i): P3 => [
        Math.cos((i / seg) * 6.2831853) * q,
        Math.sin((i / seg) * 6.2831853) * q,
        z,
      ]),
    ),
    { capA: false, capB: false },
  )
}
function plume(at: P3[], r: number) {
  const pos: number[] = [],
    uv: number[] = [],
    nor: number[] = [],
    ix: number[] = []
  for (const c of at)
    for (const [inner, k] of [
      [0, 1],
      [2, 0.62],
    ])
      for (let i = 0; i <= 10; i++)
        for (let j = 0; j <= 20; j++) {
          const y = i / 10,
            a = (j / 20) * Math.PI * 2
          const q = r * k * (1 + 0.16 * Math.sin(y * 3.1)) * Math.pow(1 - y * 0.96, 0.55)
          pos.push(c[0] + Math.cos(a) * q, c[1] + Math.sin(a) * q, c[2])
          nor.push(Math.cos(a), Math.sin(a), 0)
          uv.push(inner + (j / 20) * 0.9, y)
          if (i < 10 && j < 20) {
            const s = pos.length / 3 - 1
            ix.push(s, s + 1, s + 21, s + 1, s + 22, s + 21)
          }
        }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(ix)
  g.computeBoundingSphere()
  return g
}
/** Bubble canopy over a sill, as a half ring loft. */
function bubble(
  z0: number,
  z1: number,
  w: number,
  sill: (z: number) => number,
  high: (u: number) => number,
  n = 18,
) {
  return loft(
    steps(0, 1, n).map((u) => {
      const z = lerp(z0, z1, u)
      const k = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(u * 2 - 0.86) / 1.16, 2.6)))
      return Array.from({ length: 19 }, (_, i): P3 => {
        const a = (i / 18) * Math.PI
        return [Math.cos(a) * w * Math.max(k, 0.02), sill(z) + Math.pow(Math.sin(a), 0.86) * high(u), z]
      })
    }),
    { open: true },
  )
}

// ---------------------------------------------------------------------------
const lead = (st: Station[], x: number) => {
  let i = 0
  while (i < st.length - 2 && x > st[i + 1].x) i++
  return mixStation(st[i], st[i + 1], x)
}
const cut = (st: Station[], a: number, b: number) => [
  lead(st, a),
  ...st.filter((s) => s.x > a + 1e-3 && s.x < b - 1e-3),
  lead(st, b),
]
/** Point on a wing at chord fraction f. */
const on = (s: Station, f: number): P3 => [s.x, s.y, s.z + s.c * f]
function hinge(a: P3, b: P3): Pick<Part, 'at' | 'axis'> {
  const v = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
  return { at: a, axis: [v.x, v.y, v.z] }
}
const other = (p: Part): Part => ({
  ...p,
  at: [-p.at[0], p.at[1], p.at[2]],
  axis: p.axis && [p.axis[0], -p.axis[1], -p.axis[2]],
  bend: p.bend && [p.bend[0], -p.bend[1], -p.bend[2]],
  shift: p.shift && [-p.shift[0], p.shift[1], p.shift[2]],
})

/** Panel breaks that follow a tapered wing. */
function wingLines(p: Pen, st: Station[], spans: number[], chords: number[], cuts: [number, number, number][]) {
  for (const f of chords)
    p.seam(
      st.map((s): P2 => [s.z + s.c * f, s.x]),
      0.011,
      0.5,
    )
  for (const x of spans) {
    const s = lead(st, x)
    p.seam(
      [
        [s.z + s.c * 0.07, x],
        [s.z + s.c * 0.76, x],
      ],
      0.011,
      0.45,
    )
    p.rivets([s.z + s.c * 0.09, x + 0.04], [s.z + s.c * 0.74, x + 0.04], 0.085, 0.006)
  }
  for (const [a, b, f] of cuts) {
    const A = lead(st, a),
      B = lead(st, b)
    p.path(
      [
        [A.z + A.c * f, a],
        [B.z + B.c * f, b],
      ],
      { c: '#0c0e10', w: 0.035, a: 0.9, open: true, d: [0.1, 1, 1] },
    )
    for (const x of [a, b]) {
      const s = lead(st, x)
      p.path(
        [
          [s.z + s.c * f, x],
          [s.z + s.c, x],
        ],
        { c: '#0c0e10', w: 0.03, a: 0.9, open: true, d: [0.1, 1, 1] },
      )
    }
  }
}

function skin(
  top: string,
  low: string,
  patch: string[],
  rivals: boolean,
  st: Station[],
  cuts: [number, number, number][],
  tail: Station[],
  number: string,
) {
  const sheet = new Sheet(2048, 2048, 0.5)
  const S = 118,
    B = 82,
    Z = -8.8
  const airframe = (p: Pen, base: string, tones: string[], up: boolean) => {
    p.rect(-9, -1, 9, 7, { c: base, d: [0.5, 1, 1] })
    // Large soft-edged camouflage patches, then sun fading.
    if (up) {
      const blob = (cx: number, cy: number, rx: number, ry: number, turn: number, c: string) => {
        const pts: P2[] = Array.from({ length: 30 }, (_, i) => {
          const a = (i / 30) * 6.283
          const q = 1 + 0.17 * Math.sin(a * 3 + cx) + 0.1 * Math.sin(a * 5 + cy * 3)
          const x = Math.cos(a) * rx * q,
            y = Math.sin(a) * ry * q
          return [cx + x * Math.cos(turn) - y * Math.sin(turn), cy + x * Math.sin(turn) + y * Math.cos(turn)]
        })
        for (let i = 4; i >= 0; i--) p.path(pts, { c, w: 0.05 * i + 0.001, a: 0.28 })
        p.path(pts, { c })
      }
      blob(-6.6, 0, 1.5, 0.75, 0, tones[0])
      blob(-1.6, 1.3, 2.1, 0.8, 0.5, tones[0])
      blob(2.9, 3.6, 1.9, 1.05, -0.35, tones[0])
      blob(5.4, 0.7, 1.7, 1.0, 0.2, tones[0])
      blob(6.4, 3.0, 0.7, 0.5, 0, tones[0])
    }
    p.blotch(130, -8.6, 0, 8.3, 6, [0.15, 0.9], ['#ffffff', '#20262b', '#5b5348'], 0.055, 1.5, 0.8)
    // Fuselage frames and longerons.
    for (const [z, w] of [
      [-7.9, 0.4],
      [-7.25, 0.5],
      [-6.45, 0.7],
      [-3.55, 1.1],
      [-2.7, 2],
      [-1.5, 2.05],
      [-0.35, 2.05],
      [0.9, 2],
      [2.1, 1.95],
      [3.2, 1.9],
      [4.3, 1.8],
      [5.35, 1.6],
    ]) {
      p.seam(
        [
          [z, 0],
          [z, w],
        ],
        0.011,
        0.5,
      )
      p.rivets([z + 0.045, 0.05], [z + 0.045, w], 0.08, 0.006)
      p.rivets([z - 0.045, 0.05], [z - 0.045, w], 0.08, 0.006)
    }
    for (const x of [0.46, 0.95, 1.5])
      p.seam(
        [
          [-3.5, x],
          [5.3, x * 0.92],
        ],
        0.01,
        0.42,
      )
    wingLines(p, st, [2.1, 2.65, 3.2, 3.8, 4.4, 5], [0.07, 0.3, 0.55], cuts)
    wingLines(p, tail, [2.1, 2.7, 3.3], [0.08, 0.5], [])
    for (const [z, x, w, h] of [
      [-2.4, 0.5, 0.55, 0.32],
      [-1.2, 0.55, 0.7, 0.3],
      [0.1, 0.52, 0.5, 0.34],
      [1.3, 0.52, 0.62, 0.34],
      [2.35, 0.5, 0.7, 0.36],
      [3.45, 0.5, 0.6, 0.3],
      [-1.3, 1.1, 0.5, 0.3],
      [0.3, 1.05, 0.6, 0.35],
      [2.5, 1.05, 0.55, 0.35],
      [1.9, 2.25, 0.5, 0.26],
      [2.7, 2.95, 0.42, 0.2],
      [3.0, 4.0, 0.36, 0.2],
    ])
      p.hatch(z, x, z + w, x + h, 0.035, 0.075, 0.009)
    // Replaced panels in slightly different paint.
    for (let i = 0; i < 16; i++) {
      const z = lerp(-2, 5, p.rand()),
        x = lerp(0.1, 4.2, p.rand())
      p.rect(
        z,
        x,
        z + 0.3 + p.rand() * 0.5,
        x + 0.15 + p.rand() * 0.25,
        { c: p.rand() > 0.5 ? '#ffffff' : '#1a2026', a: 0.075 },
        0.02,
      )
    }
    // Airflow-drawn grime trailing from joints.
    for (let i = 0; i < 170; i++) {
      const z = lerp(-4, 6.4, p.rand()),
        x = lerp(0.03, 5.2, p.rand() ** 1.3)
      p.streak(
        [z, x],
        [z + 0.25 + p.rand() * 1.1, x],
        0.012 + p.rand() * 0.045,
        p.rand() > 0.35 ? '#23211e' : '#5a4030',
        0.12 + p.rand() * 0.2,
      )
    }
    for (const s of st) p.streak([s.z + s.c * 0.76, s.x], [s.z + s.c, s.x], 0.12, '#1b1a19', 0.25)
    // Soot around the exhausts.
    p.shade(
      4.6,
      0,
      8.3,
      1.75,
      [
        [0, 'rgba(30,26,24,0)'],
        [1, 'rgba(26,23,21,.55)'],
      ],
      'u',
    )
    // Bare metal along the leading edge.
    p.path(
      st.map((s): P2 => [s.z + 0.015, s.x]),
      { c: '#aeb2b3', w: 0.045, a: 0.75, open: true, d: [0.5, 0.75, 1] },
    )
  }
  const top1 = (p: Pen) => {
    airframe(p, top, patch, true)
    // Non-slip walkway and its warnings.
    p.rect(-2.55, 1.02, 1.6, 1.42, { c: '#4d5356', a: 0.45, d: [0.53, 1, 1] }, 0.05)
    for (const z of [-2, 0.4]) p.text('NO STEP', z, 1.5, 0.09)
    const w = lead(st, 4.35)
    if (rivals) p.rival(w.z + w.c * 0.42, 4.35, 0.36)
    else {
      p.path([], {})
      const c = w.z + w.c * 0.4
      // The point faces forward, toward -Z.
      p.path(
        [
          [c + 0.05, 3.95],
          [c - 0.33, 4.35],
          [c + 0.05, 4.75],
          [c + 0.22, 4.75],
          [c - 0.14, 4.35],
          [c + 0.22, 3.95],
        ],
        { c: '#e8ebe9' },
      )
      p.rect(c + 0.3, 3.95, c + 0.42, 4.75, { c: '#1f8e8b' })
    }
    // Cockpit well and anti-glare panel.
    p.rect(-6.05, 0, -3.72, 0.46, { c: '#121415', d: [0.5, 1, 1] })
    p.path(
      [
        [-8.05, 0],
        [-7.6, 0.1],
        [-6.2, 0.36],
        [-6.05, 0.46],
        [-6.05, 0],
      ],
      { c: '#23282b', d: [0.5, 1, 1] },
    )
    p.path(
      [
        [-8.62, 0],
        [-8.62, 0.4],
        [-7.92, 0.4],
        [-7.92, 0],
      ],
      { c: rivals ? '#26292b' : '#777f83', a: 0.85 },
    )
  }
  sheet.view('top', { x: 0, y: 0, w: 2048, h: 720, u: [2, Z, 1], v: [0, 0, 1], s: S, fold: true }, top1)
  sheet.view('bottom', { x: 0, y: 720, w: 1456, h: 520, u: [2, Z, 1], v: [0, 0, 1], s: B, fold: true }, (p) => {
    airframe(p, low, patch, false)
    // Undercarriage bays with saw-tooth edges.
    const bay = (z0: number, z1: number, x0: number, x1: number) => {
      const pts: P2[] = [
        [z0, x0],
        [z0 - 0.1, (x0 + x1) / 2],
        [z0, x1],
        [z1, x1],
        [z1 + 0.1, (x0 + x1) / 2],
        [z1, x0],
      ]
      p.seam(pts, 0.022, 0.75, true)
      p.rivets([z0 + 0.1, x1 - 0.07], [z1 - 0.1, x1 - 0.07], 0.09)
    }
    bay(-6.3, -4.4, 0, 0.3)
    bay(0.2, 2.2, 1.1, 1.7)
    p.seam(
      [
        [0.2, 1.4],
        [2.2, 1.4],
      ],
      0.015,
    )
    for (let i = 0; i < 40; i++) {
      const z = lerp(0, 5, p.rand()),
        x = lerp(0.2, 1.8, p.rand())
      p.streak([z, x], [z + 0.6 + p.rand() * 1.4, x], 0.03 + p.rand() * 0.05, '#2b1d12', 0.3)
    }
    const w = lead(st, 4.3)
    if (rivals) p.rival(w.z + w.c * 0.42, 4.3, 0.34)
  })
  const flank = (right: boolean) => (p: Pen) => {
    p.rect(-9, -2, 9, 2, { c: low })
    p.shade(
      -9,
      0.9,
      9,
      -0.35,
      [
        [0, patch[0]],
        [0.35, top],
        [1, low],
      ],
      'v',
    )
    p.blotch(60, -8.6, -1, 8.3, 1.6, [0.1, 0.6], ['#ffffff', '#1d2226', '#5b5348'], 0.07, 2, 0.6)
    for (const z of [-7.9, -7.25, -6.45, -5.1, -3.55, -2.5, -1.5, -0.35, 0.9, 2.1, 3.2, 4.3, 5.35]) {
      p.seam(
        [
          [z, -1],
          [z, 1.6],
        ],
        0.011,
        0.5,
      )
      p.rivets([z + 0.045, -0.9], [z + 0.045, 1.5], 0.075, 0.006)
    }
    p.seam(
      [
        [-7.9, 0.0],
        [5.3, 0.15],
      ],
      0.011,
      0.45,
    )
    for (const [z, y, w, h] of [
      [-7.1, -0.28, 0.5, 0.24],
      [-6.2, -0.36, 0.7, 0.3],
      [-5, -0.4, 0.8, 0.3],
      [-5.95, 0.06, 0.4, 0.18],
      [-2.3, -0.35, 0.6, 0.4],
      [-0.9, -0.4, 0.9, 0.45],
      [1.2, -0.38, 0.6, 0.45],
      [2.6, -0.35, 0.5, 0.4],
      [3.4, 0.1, 0.7, 0.22],
    ])
      p.hatch(z, y, z + w, y + h, 0.03, 0.07, 0.009)
    for (let i = 0; i < 90; i++) {
      const z = lerp(-7.4, 5, p.rand()),
        y = lerp(-0.9, 0.7, p.rand())
      p.streak(
        [z, y],
        [z + 0.2 + p.rand() * 0.9, y - 0.03],
        0.01 + p.rand() * 0.04,
        '#25211d',
        0.12 + p.rand() * 0.2,
      )
      if (i % 3 === 0) p.streak([z, y], [z + 0.05, y - 0.25 - p.rand() * 0.3], 0.02, '#2b231c', 0.22)
    }
    const f = right
    p.rect(-9, -2, -7.92, 2, { c: rivals ? '#26292b' : '#777f83', a: 0.85 })
    if (rivals) p.rival(-3.35, 0.12, 0.2)
    else p.friendly(-4.6, 0.12, 0.17)
    p.text(number, -5.45, 0.13, 0.3, rivals ? '#a9762a' : '#2a3136', f)
    p.text('RESCUE', -4.0, 0.36, 0.07, '#a93a24', f)
    p.path(
      [
        [-4.23, 0.32],
        [-4.23, 0.4],
        [-4.36, 0.36],
      ],
      { c: '#a93a24' },
    )
    for (const [z, y] of [
      [-6.8, -0.02],
      [-3.1, 0.1],
      [0.4, 0.1],
      [2.8, 0.02],
    ]) {
      p.text('CAUTION', z, y, 0.052, '#31383c', f)
      p.text('KEEP CLEAR', z, y - 0.065, 0.045, '#31383c', f)
    }
    p.shade(
      4.4,
      -1,
      8.3,
      1.6,
      [
        [0, 'rgba(26,23,21,0)'],
        [1, 'rgba(24,21,20,.65)'],
      ],
      'u',
    )
    p.path(
      [
        [-2.62, -1],
        [-2.62, 1],
      ],
      { c: '#b0371f', w: 0.03, open: true, a: 0.7 },
    )
  }
  sheet.view('left', { x: 0, y: 1240, w: 2048, h: 304, u: [2, Z, 1], v: [1, 1.6, -1], s: S }, flank(false))
  sheet.view('right', { x: 0, y: 1544, w: 2048, h: 304, u: [2, Z, 1], v: [1, 1.6, -1], s: S }, flank(true))
  for (const [i, n] of ['finOut', 'finIn'].entries())
    sheet.view(
      n,
      { x: 1462, y: 726 + i * 256, w: 560, h: 250, u: [2, -0.2, 1], v: [0, 3.0, -1], s: 82 },
      (p) => {
        p.rect(-1, -1, 7, 4, { c: patch[0] })
        p.shade(
          0,
          0,
          7,
          3,
          [
            [0, low],
            [0.6, patch[0]],
          ],
          'v',
        )
        p.blotch(25, 0, 0, 5, 3, [0.1, 0.5], ['#ffffff', '#15191c'], 0.08)
        for (const y of [0.5, 1.1, 1.7, 2.25]) {
          p.seam(
            [
              [0, y],
              [6, y],
            ],
            0.014,
            0.5,
          )
          p.rivets([0, y + 0.05], [6, y + 0.05], 0.09, 0.008)
        }
        p.seam(
          [
            [0.5, 0],
            [2.4, 2.6],
          ],
          0.014,
          0.5,
        )
        p.rect(-1, 2.38, 7, 2.52, { c: rivals ? '#b87417' : '#1f8e8b' })
        p.rect(-1, 2.52, 7, 3.2, { c: rivals ? '#26292b' : '#777f83' })
        if (rivals) p.rival(2.6, 1.35, 0.33)
        else p.friendly(1.75, 1.42, 0.3)
        for (let q = 0; q < 26; q++) {
          const z = p.rand() * 4,
            y = p.rand() * 2.6
          p.streak([z, y], [z + 0.5 + p.rand(), y - 0.05], 0.03, '#1e1b19', 0.25)
        }
      },
    )
  return sheet
}

// ---------------------------------------------------------------------------
export function fighter(): Style {
  // Bird-like plan: the inner panel's trailing edge sweeps forward, the outer panel sweeps back like a tern's hand.
  const W: Station[] = [
    { x: 1.2, y: 0.16, z: -1.3, c: 5.75, t: 0.044 },
    { x: 3.3, y: 0.2, z: 0.75, c: 2.6, t: 0.044 },
    { x: 5.3, y: 0.02, z: 3.35, c: 1.5, t: 0.038 },
    { x: 5.72, y: -0.03, z: 4.1, c: 0.85, t: 0.03 },
  ]
  // Pointed kite-shaped tailplanes and shark-fin tails with raked tips.
  const H: Station[] = [
    { x: 1.3, y: -0.02, z: 4.85, c: 2.2, t: 0.042 },
    { x: 2.6, y: -0.07, z: 5.95, c: 1.65, t: 0.036 },
    { x: 3.75, y: -0.12, z: 7.15, c: 0.28, t: 0.05 },
  ]
  const F: Station[] = [
    { x: 0, y: 0, z: 0, c: 3.05, t: 0.045 },
    { x: 0.95, y: 0, z: 0.7, c: 2.35, t: 0.042 },
    { x: 2.15, y: 0, z: 2.1, c: 1.35, t: 0.036 },
    { x: 2.7, y: 0, z: 3.05, c: 0.45, t: 0.04 },
  ]
  const sheet = skin(
    '#78838a',
    '#8f979b',
    ['#58646c'],
    false,
    W,
    [
      [1.98, 3.12, 0.76],
      [3.5, 5.15, 0.76],
    ],
    H,
    '07',
  )
  const k = new Kit(sheet)
  const paint: Look = { rough: 0.56, metal: 0.12, view: 'auto' }

  // Central body with a chined nose that runs into the leading-edge extension.
  const body = table([
    [-8.6, 0.012, 0.012, 0.012, -0.17, 2],
    [-8.4, 0.075, 0.07, 0.07, -0.16, 2],
    [-7.9, 0.215, 0.19, 0.2, -0.13, 2.05],
    [-7.1, 0.4, 0.35, 0.36, -0.075, 2.15],
    [-6.2, 0.56, 0.5, 0.5, -0.02, 2.3],
    [-5, 0.72, 0.62, 0.64, 0.02, 2.5],
    [-3.6, 0.88, 0.74, 0.74, 0.05, 2.6],
    [-1.6, 1.02, 0.8, 0.76, 0.08, 2.9],
    [1.5, 1.02, 0.7, 0.66, 0.08, 2.9],
    [4, 0.8, 0.52, 0.48, 0.06, 2.6],
    [5.8, 0.42, 0.27, 0.27, 0.05, 2.3],
    [6.7, 0.3, 0.1, 0.1, 0.05, 2],
    [7.0, 0.16, 0.04, 0.04, 0.05, 2],
  ])
  const zs = [
    ...steps(-8.6, -6.1, 13),
    -6.02,
    -6,
    ...steps(-5.7, -3.95, 6),
    -3.78,
    -3.76,
    ...steps(-3.4, 7, 20),
  ]
  const rings = zs.map((z) => {
    const [w, t, b, y, n] = body(z)
    return oval(z, 0, y, w, t, b, n, 44)
  })
  const chine = deform(loft(rings), ([x, y, z]) => {
    const [w, , , cy] = body(z)
    const side = Math.max(0, 1 - Math.abs(y - cy) / (w * 0.3 + 0.001)) ** 2
    x += Math.sign(x) * side * w * 0.34 * smooth(-8.5, -7.6, z) * (1 - smooth(-4.6, -3.1, z))
    if (z > -6.01 && z < -3.77 && Math.abs(x) < 0.43 && y > 0.1) y = 0.1
    return [x, y, z]
  })
  // Marks on the sloping forward flanks come from the side drawings.
  const flanks = (n: P3, p: P3) =>
    p[2] > -6.1 && p[2] < -3.7 && Math.abs(p[0]) < 0.45 && p[1] > 0
      ? 'top'
      : p[2] < -2.7 && Math.abs(n[0]) > 0.36 && Math.abs(p[0]) > 0.3
        ? n[0] > 0
          ? 'right'
          : 'left'
        : facing(n)
  k.add(chine, { ...paint, view: flanks })
  const deck = (z: number, x = 0.46) => {
    const [w, t, , y, n] = body(z)
    return y + t * Math.pow(Math.max(0, 1 - Math.min(1, x / w) ** n), 1 / n)
  }

  // Forked tail between the engines.
  k.add(
    loft(
      [
        [5.9, 0.13, 0.17, 0.12],
        [6.7, 0.17, 0.14, 0.09],
        [7.4, 0.25, 0.09, 0.06],
        [8.05, 0.35, 0.02, 0.015],
      ].map(([z, x, w, h]) => oval(z, x, 0.05, w, h, h, 2.6, 16)),
    ),
    { ...paint, mirror: true },
  )

  // Dorsal spine with a rounded crown.
  const spine = table([
    [-3.95, 0.43, 0.68],
    [-3.3, 0.43, 0.63],
    [-1.6, 0.4, 0.4],
    [1.5, 0.34, 0.24],
    [4.4, 0.22, 0.1],
    [6, 0.08, 0.02],
  ])
  k.add(
    loft(
      steps(-3.95, 6, 14).map((z) => {
        const [w, h] = spine(z)
        return oval(z, 0, deck(z) - 0.06, w, h, 0.2, 2.1, 20)
      }),
    ),
    paint,
  )
  k.add(box(0.3, 0.1, 0.5, 0.03), { c: '#2b2f32', rough: 0.7 }, [0, 1.12, -2.55], [0.17, 0, 0])
  k.add(
    plate(
      [
        [-0.25, 0],
        [0.12, 0.3],
        [0.3, 0.3],
        [0.28, 0],
      ],
      0.03,
      0.008,
    ),
    { c: '#8a9196', rough: 0.6 },
    [0, 0.98, -0.9],
  )

  // Intake trunks blend from raked rectangles to round engines.
  const duct = table([
    [-2.75, 1.44, 0.46, 0.44, 0.6, -0.33, 5],
    [-1.4, 1.42, 0.55, 0.42, 0.62, -0.28, 4],
    [1, 1.24, 0.64, 0.6, 0.62, -0.1, 3.2],
    [3.4, 0.98, 0.66, 0.62, 0.62, 0.0, 2.4],
    [5.45, 0.84, 0.59, 0.59, 0.59, 0.05, 2],
  ])
  const trunk = (k2: number, list: number[]) =>
    list.map((z) => {
      const [x, w, t, b, y, n] = duct(z)
      const rake = 1 - smooth(-2.75, -0.8, z)
      return oval(0, x, y, w * k2, t * k2, b * k2, n, 32).map(([px, py]): P3 => [
        px,
        py,
        z - (py - y) * 0.62 * rake + (px - x) * 0.3 * rake,
      ])
    })
  k.add(
    loft(trunk(1, [-2.75, -2.7, -2.5, -2.1, -1.6, -1, -0.3, 0.6, 1.6, 2.6, 3.6, 4.6, 5.45]), { capA: false }),
    { ...paint, mirror: true },
  )
  k.add(
    deform(flip(loft(trunk(0.93, [-2.75, -2.4, -2, -1.5]), { capA: false })), ([x, y, z]) => [
      z > -2.7 ? Math.max(x, 1.13) : x,
      y,
      z,
    ]),
    { c: '#0b0c0d', rough: 0.9, mirror: true },
  )
  k.add(
    loft(
      [
        trunk(1, [-2.75])[0],
        trunk(0.965, [-2.75])[0].map(([x, y, z]): P3 => [x, y, z - 0.035]),
        trunk(0.93, [-2.75])[0],
      ],
      { capA: false, capB: false, keep: true },
    ),
    { c: '#565c60', rough: 0.5, metal: 0.4, mirror: true },
  )
  k.add(
    plate(
      [
        [-3.05, -0.85],
        [-3.5, 0.08],
        [-1.4, 0.08],
        [-1.4, -0.85],
      ],
      0.03,
      0.008,
    ),
    { c: '#7c8488', rough: 0.55, mirror: true },
    [0.945, 0, 0],
  )

  // Lifting surfaces.
  k.add(
    wing(
      [
        { x: 0.6, y: 0.1, z: -5.35, c: 6.5, t: 0.014 },
        { x: 0.86, y: 0.125, z: -4.4, c: 5.6, t: 0.014 },
        { x: 1.2, y: 0.15, z: -3.35, c: 5, t: 0.014 },
        { x: 1.6, y: 0.16, z: -2.1, c: 4, t: 0.016 },
        { x: 1.95, y: 0.155, z: -0.62, c: 2.6, t: 0.022 },
      ],
      0,
      1,
      6,
    ),
    { ...paint, mirror: true, crease: 30 },
  )
  k.add(wing(cut(W, 1.2, 1.98), 0, 1, 9), { ...paint, mirror: true, crease: 30 })
  k.add(wing(cut(W, 1.98, 5.2), 0, 0.755, 9), { ...paint, mirror: true, crease: 30 })
  k.add(wing(cut(W, 5.2, 5.72), 0, 1, 9), { ...paint, mirror: true, crease: 30 })
  k.add(wing(cut(W, 3.12, 3.5), 0.755, 1, 4), { ...paint, mirror: true })
  const parts: Part[] = []
  const pair = (p: Part) => {
    parts.push(p, other(p))
    return { part: parts.length - 1, partR: parts.length }
  }
  const flap = pair({ ...hinge(on(lead(W, 2), 0.76), on(lead(W, 3.1), 0.76)), bend: [0.5, 0, 0], lose: 0.92 })
  const aileron = pair({ ...hinge(on(lead(W, 3.52), 0.76), on(lead(W, 5.13), 0.76)), lose: 0.72 })
  const tail = pair({ at: [1.35, -0.03, 6.15], axis: [1, 0, 0], bend: [0.3, 0, -0.5] })
  k.add(wing(cut(W, 2, 3.1), 0.765, 1, 4), { ...paint, mirror: true, ...flap })
  k.add(wing(cut(W, 3.52, 5.13), 0.765, 1, 4), { ...paint, mirror: true, ...aileron })
  k.add(wing(H, 0, 1, 9), { ...paint, mirror: true, crease: 30, ...tail })
  const lean = Math.PI / 2 - 0.42
  const finAt: P3 = [1.12, 0.5, 3.0]
  const fin: Look = {
    ...paint,
    mirror: true,
    local: true,
    crease: 30,
    view: (n) => (n[1] > 0 ? 'finIn' : 'finOut'),
  }
  k.add(wing(cut(F, 0, 0.35), 0, 1, 8), fin, finAt, [0, 0, lean])
  k.add(wing(cut(F, 0.35, 2.05), 0, 0.715, 8), fin, finAt, [0, 0, lean])
  k.add(wing(cut(F, 2.05, 2.7), 0, 1, 8), fin, finAt, [0, 0, lean])
  const place = (p: P3): P3 => [
    finAt[0] + p[0] * Math.cos(lean),
    finAt[1] + p[0] * Math.sin(lean),
    finAt[2] + p[2],
  ]
  const rudder = pair({ ...hinge(place(on(lead(F, 0.37), 0.72)), place(on(lead(F, 2.03), 0.72))), lose: 0.78 })
  k.add(wing(cut(F, 0.37, 2.03), 0.725, 1, 3), { ...fin, ...rudder }, finAt, [0, 0, lean])
  // Fillets, wing-tip rails, actuator fairings.
  k.add(
    loft([
      oval(2.9, 1.16, 0.5, 0.05, 0.05, 0.1, 2, 12),
      oval(4, 1.14, 0.52, 0.15, 0.12, 0.2, 2, 12),
      oval(5.4, 1.1, 0.42, 0.16, 0.12, 0.2, 2, 12),
      oval(6.3, 1.12, 0.32, 0.05, 0.05, 0.1, 2, 12),
    ]),
    { ...paint, mirror: true },
  )
  k.add(
    turned(
      [
        [3.0, 0.015],
        [3.3, 0.055],
        [5, 0.065],
        [5.45, 0.02],
      ],
      8,
    ),
    { c: '#6c767c', rough: 0.5, metal: 0.3, mirror: true },
    [5.76, -0.03, 0],
  )
  for (const x of [2.55, 4.3]) {
    const s = lead(W, x)
    k.add(
      loft([
        oval(-0.5, 0, 0, 0.03, 0.02, 0.03, 2, 8),
        oval(-0.05, 0, 0, 0.055, 0.03, 0.09, 2, 8),
        oval(0.45, 0, 0, 0.02, 0.02, 0.03, 2, 8),
      ]),
      { ...paint, mirror: true },
      [x, s.y - 0.05, s.z + s.c * 0.77],
    )
  }

  // Engines.
  nozzle(k, 0.84, 0.05, 5.45, 0.59, 1.42)

  // Cockpit. The eye point is reported in the exported constant below.
  cockpit(k, -4.95, 0.95)
  const rail: Look = { c: '#4a5156', rough: 0.5, metal: 0.25 }
  const span = (z: number) =>
    0.475 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(((z + 6.75) / 3.45) * 2 - 0.86) / 1.16, 2.6)))
  const sill = (z: number) => deck(z, span(z) * 0.98) - 0.012
  const high = (u: number) => 0.76 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.02 + u * 0.93)), 0.72) + 0.02
  const pane = bubble(-6.75, -3.3, 0.47, sill, high, 20)
  const edge = (z: number): P3 => {
    return [span(z), sill(z) + 0.008, z]
  }
  k.add(pipe(steps(-6.72, -3.4, 18).map(edge), 0.032, 6), { ...rail, mirror: true })
  const bow = (z: number, r: number) => {
    const u = (z + 6.75) / 3.45,
      w = edge(z)[0]
    k.add(
      pipe(
        steps(0, 1, 14).map((t): P3 => [
          Math.cos(t * Math.PI) * w,
          sill(z) + Math.pow(Math.sin(t * Math.PI), 0.86) * high(u),
          z - Math.sin(t * Math.PI) * 0.05,
        ]),
        r,
        6,
      ),
      rail,
    )
  }
  bow(-5.8, 0.02)
  bow(-3.62, 0.03)

  // Underside: pylons, sensor pod, antennas, gun trough, probes, tail hook.
  const pylon = (x: number, len: number, drop: number, z: number) =>
    k.add(
      plate(
        [
          [z - len / 2, -drop],
          [z - len / 2 + 0.3, 0.02],
          [z + len / 2, 0.02],
          [z + len / 2 - 0.12, -drop],
        ],
        0.085,
        0.025,
      ),
      { c: '#949b9f', rough: 0.55, metal: 0.1, mirror: true },
      [x, 0.05, 0],
    )
  pylon(2.55, 1.7, 0.42, 1.6)
  pylon(3.7, 1.5, 0.4, 2.35)
  for (const [x, z] of [
    [2.55, 1.6],
    [3.7, 2.35],
  ])
    k.add(box(0.13, 0.09, 1.0, 0.03), { c: '#6d7478', rough: 0.5, mirror: true }, [x, -0.38, z])
  k.add(
    turned(
      [
        [-1.05, 0.02],
        [-1.0, 0.09],
        [-0.88, 0.14],
        [-0.7, 0.155],
        [0.75, 0.155],
        [1.05, 0.06],
      ],
      16,
    ),
    { c: '#5e666b', rough: 0.5 },
    [0.62, -0.92, -1.0],
  )
  k.add(
    turned(
      [
        [-1.06, 0.015],
        [-1.02, 0.085],
        [-0.9, 0.135],
        [-0.84, 0.147],
      ],
      16,
    ),
    { c: '#15191f', rough: 0.05 },
    [0.62, -0.92, -1.01],
  )
  k.add(box(0.07, 0.24, 0.6, 0.02), rail, [0.62, -0.72, -0.95])
  for (const [x, y, z] of [
    [0, -0.82, -3.0],
    [0, -0.72, 1.6],
    [0.25, -0.7, 2.6],
  ] as P3[])
    k.add(
      plate(
        [
          [-0.14, 0],
          [0.02, -0.2],
          [0.14, -0.2],
          [0.15, 0],
        ],
        0.02,
        0.005,
      ),
      { c: '#59616a', rough: 0.6 },
      [x, y, z],
    )
  k.add(
    turned(
      [
        [-1.1, 0.012],
        [-0.3, 0.022],
        [0, 0.035],
      ],
      8,
    ),
    { c: '#b9bdbd', rough: 0.35, metal: 0.7 },
    [0, -0.17, -8.55],
  )
  k.add(rod([0.28, -0.3, -7.55], [0.42, -0.36, -7.95], 0.012, 5), { ...metal, mirror: true })
  k.add(
    loft([
      oval(-6, 0, 0, 0.06, 0.06, 0.05, 2, 10),
      oval(-5.6, 0, 0, 0.1, 0.09, 0.06, 2, 10),
      oval(-4.3, 0, 0, 0.13, 0.1, 0.08, 2, 10),
      oval(-3.4, 0, 0, 0.02, 0.02, 0.02, 2, 10),
    ]),
    { ...paint, view: 'left' },
    [-0.58, 0.32, -0.4],
  )
  k.add(
    turned(
      [
        [-0.2, 0.02],
        [-0.19, 0.032],
        [0.1, 0.034],
      ],
      10,
    ),
    { c: '#2b2b2b', rough: 0.5, metal: 0.6 },
    [-0.585, 0.325, -6.35],
    [0.03, 0, 0],
  )
  k.add(rod([0, -0.36, 4.3], [0, -0.3, 6.7], 0.035, 8), { c: '#4b4a49', rough: 0.45, metal: 0.7 })
  k.add(box(0.14, 0.05, 0.22, 0.02), { c: '#3b3a39', rough: 0.5, metal: 0.7 }, [0, -0.3, 6.75])
  // Formation strips, wing-tip and tail lights.
  k.add(box(0.03, 0.03, 0.16, 0.01), { c: '#ff2a1c', rough: 0.2, lamp: 3 }, [-5.8, 0.05, 3.7])
  k.add(box(0.03, 0.03, 0.16, 0.01), { c: '#22ff66', rough: 0.2, lamp: 3 }, [5.8, 0.05, 3.7])
  k.add(
    turned(
      [
        [8, 0.02],
        [8.05, 0.025],
        [8.1, 0.01],
      ],
      8,
    ),
    { c: '#fff4e0', rough: 0.2, lamp: 3, mirror: true },
    [0.35, 0.05, 0],
  )
  // Static wicks.
  for (const x of [3.9, 4.5, 5.1]) {
    const s = lead(W, x)
    k.add(rod([x, s.y, s.z + s.c - 0.02], [x, s.y, s.z + s.c + 0.16], 0.006, 4), {
      ...black,
      mirror: true,
      ...aileron,
    })
  }

  const bombs = part(sheet, bomb),
    shot = part(sheet, (m) => missile(m)),
    small = part(sheet, (m) => missile(m, 2.6, 0.062, '#b9bdb9'))
  const pieces: Piece[] = [
    { name: 'bomb-0', geometry: bombs, at: [-3.7, -0.61, 2.35], lose: 0.9 },
    { name: 'bomb-1', geometry: bombs, at: [3.7, -0.61, 2.35], lose: 0.72 },
    { name: 'bomb-2', geometry: bombs, at: [-2.55, -0.63, 1.6], lose: 0.72 },
    { name: 'bomb-3', geometry: bombs, at: [2.55, -0.63, 1.6], lose: 0.9 },
    { name: 'missile-0', geometry: shot, at: [-5.9, -0.05, 3.9], lose: 0.72 },
    { name: 'missile-1', geometry: shot, at: [5.9, -0.05, 3.9], lose: 0.95 },
    { name: 'missile-2', geometry: small, at: [-1.55, -0.85, 0.6], rot: [0, 0, 0], lose: 0.95 },
    { name: 'missile-3', geometry: small, at: [1.55, -0.85, 0.6], rot: [0, 0, 0], lose: 0.9 },
  ]
  return {
    body: k.build(),
    skin: sheet.textures(),
    half: [6.1, 1.75, 8.6],
    glass: part2(pane, [0, 0.95, -4.95]),
    glassLook: ['#1a1408', 0.2],
    flame: plume(
      [
        [0.84, 0.05, 6.82],
        [-0.84, 0.05, 6.82],
      ],
      0.41,
    ),
    parts,
    pieces,
    dirt: [0.16, 0, 1.1, 0.45],
    bump: 1.6,
    animate(rig, dt, s) {
      const ease = 1 - Math.exp(-dt * 9)
      const c = rig.clock
      c[0] += ((s.pitch ?? 0) - c[0]) * ease
      c[1] += ((s.roll ?? 0) - c[1]) * ease
      const p = Math.max(-1, Math.min(1, c[0])),
        r = Math.max(-1, Math.min(1, c[1]))
      // Positive pitch = nose up (tail trailing edge up); positive roll = right wing down.
      rig.turn(1, p * 0.1 - r * 0.12)
      rig.turn(2, p * 0.1 + r * 0.12)
      rig.turn(3, -r * 0.4)
      rig.turn(4, r * 0.4)
      rig.turn(5, -p * 0.34 - r * 0.12)
      rig.turn(6, -p * 0.34 + r * 0.12)
      rig.turn(7, r * 0.2)
      rig.turn(8, -r * 0.2)
    },
  }
}
export const fighterPoints = {
  eye: [0, 1.1, -4.98] as P3,
  gun: [-0.585, 0.33, -6.57] as P3,
  nozzles: [
    [-0.84, 0.05, 6.87],
    [0.84, 0.05, 6.87],
  ] as P3[],
}
/** Canopy shell plus the tilted head-up display pane. */
function part2(g: T.BufferGeometry, eye: P3) {
  const pos = [...(g.attributes.position.array as Float32Array)],
    ix = [...(g.index!.array as Uint16Array)]
  const n = pos.length / 3
  const [, y, z] = eye
  for (const x of [-0.075, 0.075]) pos.push(x, y - 0.33, z - 0.82, x, y - 0.07, z - 0.705)
  ix.push(n, n + 2, n + 1, n + 1, n + 2, n + 3)
  g.dispose()
  g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setIndex(ix)
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}

// ---------------------------------------------------------------------------
/** Rival interceptor: cranked delta, one tall fin, chin-side intakes, one large engine. */
export function interceptor(): Style {
  const W: Station[] = [
    { x: 0.75, y: -0.12, z: -3.4, c: 9.1, t: 0.03 },
    { x: 1.9, y: -0.14, z: -0.7, c: 6.35, t: 0.034 },
    { x: 4.55, y: -0.2, z: 3.35, c: 1.75, t: 0.032 },
    { x: 4.68, y: -0.2, z: 3.75, c: 1.15, t: 0.026 },
  ]
  const C: Station[] = [
    { x: 0.6, y: 0.32, z: -3.95, c: 1.35, t: 0.04 },
    { x: 1.95, y: 0.4, z: -3.0, c: 0.55, t: 0.032 },
    { x: 2.02, y: 0.4, z: -2.85, c: 0.36, t: 0.025 },
  ]
  const F: Station[] = [
    { x: 0, y: 0, z: 0, c: 3.9, t: 0.042 },
    { x: 2.35, y: 0, z: 2.75, c: 1.5, t: 0.032 },
    { x: 2.5, y: 0, z: 3.05, c: 1.05, t: 0.028 },
  ]
  const sheet = skin(
    '#3c4245',
    '#5a6062',
    ['#2b3134'],
    true,
    W,
    [
      [1.35, 2.9, 0.82],
      [2.98, 4.3, 0.82],
    ],
    [
      { x: 9, y: 0, z: 20, c: 1, t: 0.1 },
      { x: 10, y: 0, z: 20, c: 1, t: 0.1 },
    ],
    '41',
  )
  const k = new Kit(sheet)
  const paint: Look = { rough: 0.6, metal: 0.1, view: 'auto' }
  const body = table([
    [-7.9, 0.012, 0.012, 0.012, -0.12, 2],
    [-7.6, 0.09, 0.08, 0.08, -0.11, 2],
    [-6.6, 0.3, 0.3, 0.27, -0.04, 2],
    [-5.4, 0.47, 0.47, 0.42, 0.04, 2.1],
    [-4, 0.58, 0.58, 0.55, 0.08, 2.3],
    [-2.4, 0.68, 0.72, 0.62, 0.08, 2.4],
    [0.5, 0.82, 0.76, 0.62, 0.06, 2.4],
    [3.5, 0.82, 0.74, 0.62, 0.06, 2.2],
    [5.7, 0.73, 0.73, 0.68, 0.06, 2],
  ])
  const zs = [
    ...steps(-7.9, -5.45, 11),
    -5.36,
    -5.34,
    ...steps(-5.1, -3.5, 5),
    -3.32,
    -3.3,
    ...steps(-2.9, 5.7, 15),
  ]
  k.add(
    deform(
      loft(
        zs.map((z) => {
          const [w, t, b, y, n] = body(z)
          return oval(z, 0, y, w, t, b, n, 40)
        }),
      ),
      ([x, y, z]) => (z > -5.35 && z < -3.31 && Math.abs(x) < 0.38 && y > 0.12 ? [x, 0.12, z] : [x, y, z]),
    ),
    paint,
  )
  // Shallow razor spine that becomes the fin root.
  const spine = table([
    [-3.45, 0.36, 0.62],
    [-2.2, 0.32, 0.5],
    [1, 0.24, 0.34],
    [5.4, 0.14, 0.2],
  ])
  k.add(
    loft(
      steps(-3.45, 5.4, 12).map((z) => {
        const [w, h] = spine(z)
        const [bw, t, , y, n] = body(z)
        return oval(z, 0, y + t * (1 - Math.min(0.9, w / bw) ** n) ** (1 / n) - 0.05, w, h, 0.15, 1.9, 26)
      }),
    ),
    paint,
  )
  // Half-round side intakes with a shock cone.
  const duct = table([
    [-2.6, 0.92, 0.32, 0.5, 0.42, -0.02, 3],
    [-1, 0.92, 0.42, 0.56, 0.48, -0.03, 3],
    [2, 0.7, 0.42, 0.5, 0.5, 0, 2.4],
    [4.6, 0.4, 0.4, 0.5, 0.5, 0.05, 2],
  ])
  const trunk = (q: number, list: number[]) =>
    list.map((z) => {
      const [x, w, t, b, y, n] = duct(z)
      const rake = 1 - smooth(-2.6, -0.9, z)
      return oval(0, x, y, w * q, t * q, b * q, n, 28).map(([px, py]): P3 => [
        px,
        py,
        z + (py - y) * 0.5 * rake + (px - x) * 0.7 * rake,
      ])
    })
  k.add(loft(trunk(1, [-2.6, -2.5, -2.2, -1.6, -0.9, 0.2, 1.4, 2.8, 4.6]), { capA: false }), {
    ...paint,
    mirror: true,
  })
  k.add(flip(loft(trunk(0.92, [-2.6, -2, -1, 0.4]), { capA: false })), {
    c: '#0b0c0d',
    rough: 0.8,
    mirror: true,
  })
  k.add(
    loft(
      [
        trunk(1, [-2.6])[0],
        trunk(0.96, [-2.6])[0].map(([x, y, z]): P3 => [x, y, z - 0.03]),
        trunk(0.92, [-2.6])[0],
      ],
      { capA: false, capB: false, keep: true },
    ),
    { c: '#4a4d4f', rough: 0.45, metal: 0.5, mirror: true },
  )
  k.add(
    turned(
      [
        [-0.75, 0.01],
        [0.3, 0.26],
        [1, 0.28],
      ],
      14,
    ),
    { c: '#33383a', rough: 0.5, metal: 0.3, mirror: true },
    [0.8, -0.02, -2.6],
  )

  k.add(wing(cut(W, 0.75, 1.35), 0, 1, 9), { ...paint, mirror: true, crease: 30 })
  k.add(wing(cut(W, 1.35, 4.3), 0, 0.815, 9), { ...paint, mirror: true, crease: 30 })
  k.add(wing(cut(W, 4.3, 4.68), 0, 1, 9), { ...paint, mirror: true, crease: 30 })
  const parts: Part[] = []
  const pair = (p: Part) => {
    parts.push(p, other(p))
    return { part: parts.length - 1, partR: parts.length }
  }
  const inner = pair({ ...hinge(on(lead(W, 1.4), 0.82), on(lead(W, 2.88), 0.82)), lose: 0.75 })
  const outer = pair({ ...hinge(on(lead(W, 3), 0.82), on(lead(W, 4.28), 0.82)), lose: 0.9 })
  const canard = pair({ at: [0.65, 0.32, -3.3], axis: [1, 0, 0], bend: [0.4, 0, 0.6] })
  k.add(wing(cut(W, 1.4, 2.88), 0.825, 1, 4), { ...paint, mirror: true, ...inner })
  k.add(wing(cut(W, 3, 4.28), 0.825, 1, 4), { ...paint, mirror: true, ...outer })
  k.add(wing(C, 0, 1, 8), { ...paint, mirror: true, crease: 30, ...canard })
  const fin: Look = { ...paint, local: true, crease: 30, view: (n) => (n[1] > 0 ? 'finIn' : 'finOut') }
  const at: P3 = [0, 0.72, 2.25],
    up: P3 = [0, 0, Math.PI / 2]
  k.add(wing(cut(F, 0, 0.4), 0, 1, 8), fin, at, up)
  k.add(wing(cut(F, 0.4, 1.9), 0, 0.75, 8), fin, at, up)
  k.add(wing(cut(F, 1.9, 2.5), 0, 1, 8), fin, at, up)
  const a = on(lead(F, 0.42), 0.755),
    b = on(lead(F, 1.88), 0.755)
  parts.push({ ...hinge([0, 0.72 + a[0], 2.25 + a[2]], [0, 0.72 + b[0], 2.25 + b[2]]), lose: 0.85 })
  k.add(wing(cut(F, 0.42, 1.88), 0.76, 1, 3), { ...fin, part: parts.length }, at, up)
  // Ventral strakes, brake-chute housing, tip pods.
  k.add(
    plate(
      [
        [3.1, 0],
        [4, -0.62],
        [5.1, -0.62],
        [5.3, 0],
      ],
      0.05,
      0.015,
    ),
    { c: '#33393b', rough: 0.6, mirror: true },
    [0.45, -0.42, 0],
    [0, 0, 0.45],
  )
  k.add(
    turned(
      [
        [4.9, 0.02],
        [5.1, 0.13],
        [6.3, 0.15],
        [6.55, 0.1],
      ],
      12,
    ),
    { c: '#2f3437', rough: 0.6 },
    [0, 0.95, 0],
  )
  k.add(
    turned(
      [
        [2.6, 0.01],
        [3, 0.055],
        [5, 0.06],
        [5.4, 0.02],
      ],
      8,
    ),
    { c: '#363c3f', rough: 0.55, mirror: true },
    [4.72, -0.2, 0],
  )
  nozzle(k, 0, 0.06, 5.7, 0.7, 1.35, false)

  cockpit(k, -4.35, 0.86, '#3b3f41')
  const width = (z: number) =>
    0.405 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(((z + 5.95) / 3) * 2 - 0.86) / 1.16, 2.6)))
  const sill = (z: number) => {
    const [w, t, , y, n] = body(z)
    return y + t * Math.pow(Math.max(0, 1 - Math.min(1, width(z) / w) ** n), 1 / n) - 0.012
  }
  const high = (u: number) => 0.66 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.02 + u * 0.92)), 0.8) + 0.02
  const pane = bubble(-5.95, -2.95, 0.4, sill, high, 18)
  const frame: Look = { c: '#24292b', rough: 0.55, metal: 0.2 }
  k.add(
    pipe(
      steps(-5.92, -3.05, 14).map((z): P3 => [width(z), sill(z), z]),
      0.034,
      6,
    ),
    { ...frame, mirror: true },
  )
  for (const z of [-5.0, -3.75])
    k.add(
      pipe(
        steps(0, 1, 12).map((t): P3 => [
          Math.cos(t * Math.PI) * width(z),
          sill(z) + Math.pow(Math.sin(t * Math.PI), 0.86) * high((z + 5.95) / 3),
          z,
        ]),
        0.03,
        6,
      ),
      frame,
    )
  k.add(
    turned(
      [
        [-1.35, 0.01],
        [-0.3, 0.02],
        [0, 0.034],
      ],
      8,
    ),
    { c: '#9a9d9e', rough: 0.35, metal: 0.7 },
    [0, -0.12, -7.85],
  )
  k.add(
    turned(
      [
        [-0.08, 0.02],
        [-0.05, 0.08],
        [0.05, 0.1],
      ],
      12,
    ),
    { c: '#15191f', rough: 0.05 },
    [0.16, 0.34, -6.15],
  )
  k.add(box(0.03, 0.03, 0.16, 0.01), { c: '#ff2a1c', rough: 0.2, lamp: 3 }, [-4.8, -0.18, 3.6])
  k.add(box(0.03, 0.03, 0.16, 0.01), { c: '#22ff66', rough: 0.2, lamp: 3 }, [4.8, -0.18, 3.6])
  // Fixed underwing stores belong to the body: the rival's loadout never empties on screen.
  for (const x of [2.1, 3.15]) {
    const s = lead(W, x)
    const z = s.z + s.c * 0.42
    k.add(
      plate(
        [
          [z - 0.7, -0.28],
          [z - 0.4, 0.02],
          [z + 0.8, 0.02],
          [z + 0.65, -0.28],
        ],
        0.07,
        0.02,
      ),
      { c: '#3c4245', rough: 0.55, mirror: true },
      [x, s.y, 0],
    )
    for (const q of [1, -1]) {
      const m = new Kit(sheet)
      void m
      k.add(
        turned(
          [
            [-1.75, 0.008],
            [-1.68, 0.05],
            [-1.5, 0.085],
            [1.4, 0.085],
            [1.45, 0.06],
          ],
          12,
        ),
        { c: '#8c8f8c', rough: 0.5 },
        [q * x, s.y - 0.38, z - 0.15],
      )
      k.add(
        turned(
          [
            [-1.752, 0.006],
            [-1.68, 0.052],
            [-1.5, 0.0865],
          ],
          12,
        ),
        { c: '#22262a', rough: 0.2 },
        [q * x, s.y - 0.38, z - 0.152],
      )
      for (let i = 0; i < 4; i++) {
        const r = (i / 4) * 6.283 + 0.785
        k.add(
          plate(
            [
              [0.95, 0.06],
              [1.15, 0.27],
              [1.38, 0.27],
              [1.38, 0.06],
            ],
            0.01,
          ).rotateZ(r),
          { c: '#6d7070', rough: 0.55 },
          [q * x, s.y - 0.38, z - 0.15],
        )
        k.add(
          plate(
            [
              [-0.5, 0.06],
              [-0.1, 0.18],
              [0.0, 0.18],
              [0.05, 0.06],
            ],
            0.01,
          ).rotateZ(r),
          { c: '#6d7070', rough: 0.55 },
          [q * x, s.y - 0.38, z - 0.15],
        )
      }
    }
  }
  return {
    body: k.build(),
    skin: sheet.textures(),
    half: [4.8, 1.75, 8.1],
    glass: part2(pane, [0, 0.86, -4.35]),
    glassLook: ['#120d06', 0.4],
    flame: plume([[0, 0.06, 7.0]], 0.49),
    parts,
    dirt: [0.2, 0, 1.1, 0.5],
    bump: 1.6,
    animate(rig, dt, s) {
      const ease = 1 - Math.exp(-dt * 9),
        c = rig.clock
      c[0] += ((s.pitch ?? 0) - c[0]) * ease
      c[1] += ((s.roll ?? 0) - c[1]) * ease
      const p = Math.max(-1, Math.min(1, c[0])),
        r = Math.max(-1, Math.min(1, c[1]))
      rig.turn(1, -p * 0.2 - r * 0.16)
      rig.turn(2, -p * 0.2 + r * 0.16)
      rig.turn(3, -p * 0.24 - r * 0.32)
      rig.turn(4, -p * 0.24 + r * 0.32)
      rig.turn(5, p * 0.3)
      rig.turn(6, p * 0.3)
      rig.turn(7, r * 0.2)
    },
  }
}
