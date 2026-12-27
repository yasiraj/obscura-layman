/** The glove: a smooth field meshed once, then skinned. The forearm sleeve and watch ride in the same mesh. */
import * as T from 'three'
import { bones, digits, pose, rest, thumb } from './bones'
import { Mold, type Paint } from './mold'
import { Hide, Led, Metal, Polymer, Ripstop, Rubber, Webbing, marks } from './surface'

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const join = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}
const wave = (x: number, y: number, z: number) =>
  Math.sin(x * 1.7 + Math.sin(y * 1.3 + 1.7) * 1.4) * Math.sin(y * 1.9 + Math.sin(z * 1.1 + 0.6) * 1.5) +
  Math.sin(z * 2.3 + Math.sin(x * 1.2) * 1.8) * 0.6

const chains = [thumb, ...digits],
  joints = pose(rest),
  back = joints.map((m) => m.clone().invert()),
  first = (c: number) => (c ? 5 + (c - 1) * 3 : 2)
type Cone = [ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, s: number]
const cone = (a: T.Vector3, b: T.Vector3, r: number, s: number): Cone => [a.x, a.y, a.z, b.x, b.y, b.z, r, s]
const cones = chains.map((c, i) =>
  c.bone.map((l, k) =>
    cone(
      new T.Vector3().applyMatrix4(joints[first(i) + k]),
      new T.Vector3(0, 0, -l).applyMatrix4(joints[first(i) + k]),
      c.r[k],
      c.r[k + 1],
    ),
  ),
)
const V = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
const palm: Cone[] = digits.map((d, i) =>
  cone(
    V((i - 1.5) * 0.0125, 0.001, -0.002),
    V(d.root[0] * 0.98, d.root[1] - 0.002, d.root[2] + 0.004),
    0.0175,
    0.0132,
  ),
)
const meat: Cone[] = [
  cone(V(-0.012, -0.007, -0.014), V(-0.034, -0.012, -0.05), 0.0165, 0.0135),
  cone(V(0.02, -0.007, -0.016), V(0.029, -0.006, -0.062), 0.0165, 0.0135),
  cone(V(-0.03, -0.004, -0.052), V(-0.029, -0.002, -0.08), 0.0105, 0.0105),
]
const reach = (c: Cone, x: number, y: number, z: number) => {
  const dx = c[3] - c[0],
    dy = c[4] - c[1],
    dz = c[5] - c[2],
    px = x - c[0],
    py = y - c[1],
    pz = z - c[2],
    t = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)))
  return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - c[6] - (c[7] - c[6]) * t
}
/** Moulded guards: a rounded block in the frame of one bone. */
type Pad = { m: T.Matrix4; c: T.Vector3; h: [number, number, number]; r: number; reach: number }
const pads: Pad[] = []
const pad = (
  bone: number,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  r: number,
  tilt = 0,
) => {
  const m = (bone === 1 ? new T.Matrix4() : joints[bone].clone()).multiply(
    new T.Matrix4().makeRotationX(tilt).setPosition(x, y, z),
  )
  pads.push({
    m: m.clone().invert(),
    c: V(0, 0, 0).applyMatrix4(m),
    h: [w / 2, h / 2, d / 2],
    r,
    reach: Math.hypot(w, h, d) / 2 + 0.005,
  })
}
digits.forEach((d, i) => {
  pad(
    1,
    d.root[0],
    d.root[1] + 0.0112,
    d.root[2] + 0.006,
    0.0188 - (i === 3 ? 0.002 : 0),
    0.0075,
    0.021,
    0.0033,
    0.1,
  )
  pad(5 + i * 3, 0, d.r[0] * 0.86, -d.bone[0] * 0.56, 0.0136, 0.0052, d.bone[0] * 0.42, 0.0024)
  pad(6 + i * 3, 0, d.r[1] * 0.86, -d.bone[1] * 0.52, 0.0118, 0.0044, d.bone[1] * 0.44, 0.002)
})
pad(3, 0, thumb.r[1] * 0.86, -0.016, 0.0135, 0.005, 0.018, 0.0022)
for (let i = 0; i < 3; i++)
  pad(1, 0.002 + i * 0.001, 0.0157 - i * 0.0004, -0.058 + i * 0.0105, 0.044 - i * 0.005, 0.0048, 0.0056, 0.0021)
const v = new T.Vector3()
const guard = (x: number, y: number, z: number) => {
  let best = 0.03
  for (const p of pads) {
    const far = Math.hypot(x - p.c.x, y - p.c.y, z - p.c.z) - p.reach
    if (far > best) continue
    v.set(x, y, z).applyMatrix4(p.m)
    const a = Math.abs(v.x) - p.h[0] + p.r,
      b = Math.abs(v.y) - p.h[1] + p.r,
      c = Math.abs(v.z) - p.h[2] + p.r
    best = Math.min(
      best,
      Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - p.r,
    )
  }
  return best
}
const cuffEnd = 0.05
const cuff = (x: number, y: number, z: number) => {
  const g = smooth(-0.01, 0.045, z),
    rx = 0.029 + g * 0.007,
    ry = 0.0215 + g * 0.0075,
    l = Math.hypot(x / rx, (y + 0.002) / ry),
    d = (l - 1) * (l < 1e-6 ? ry : Math.hypot(x, y + 0.002) / l),
    strap = smooth(0.0125, 0.0105, Math.abs(z - 0.022)) * 0.0017,
    rim = smooth(0.0035, 0.002, Math.abs(z - cuffEnd + 0.004)) * 0.0011
  return Math.max(d - strap - rim, z - cuffEnd, -0.02 - z)
}
const fingers = (x: number, y: number, z: number, only = -1) => {
  let best = 1e9
  for (let c = 0; c < 5; c++) {
    if (only >= 0 && c !== only) continue
    let d = reach(cones[c][0], x, y, z)
    d = join(d, reach(cones[c][1], x, y, z), 0.004)
    d = join(d, reach(cones[c][2], x, y, z), 0.003)
    best = join(best, d, 0.0022)
  }
  return best
}
const cloth = (x: number, y: number, z: number) => {
  let d = reach(palm[0], x, y, z)
  for (let i = 1; i < 4; i++) d = join(d, reach(palm[i], x, y, z), 0.011)
  for (const m of meat) d = join(d, reach(m, x, y, z), 0.012)
  d = join(d, cuff(x, y, z), 0.012)
  d = join(d, fingers(x, y, z), 0.0065)
  // Loose cloth gathers across the wrist and the finger joints.
  const gather = smooth(0.035, 0.0, Math.abs(z + 0.006))
  return (
    d +
    wave(x * 105, y * 90, z * 120) * 0.00042 +
    Math.sin(z * 620 + Math.sin(x * 95) * 1.6 + y * 60) * 0.00055 * gather
  )
}
const field = (x: number, y: number, z: number) => join(cloth(x, y, z), guard(x, y, z), 0.0011)

/** Surface nets over the field, skipping empty blocks. */
function mesh(cell: number) {
  const lo = [-0.092, -0.108, -0.186],
    n = [Math.ceil(0.162 / cell / 8) * 8, Math.ceil(0.148 / cell / 8) * 8, Math.ceil(0.242 / cell / 8) * 8],
    sx = n[0] + 1,
    sy = n[1] + 1,
    value = new Float32Array(sx * sy * (n[2] + 1)).fill(1)
  const id = (i: number, j: number, k: number) => (k * sy + j) * sx + i
  const B = 6,
    away = B * cell * 0.87 + 0.004
  for (let k = 0; k <= n[2]; k += B)
    for (let j = 0; j <= n[1]; j += B)
      for (let i = 0; i <= n[0]; i += B) {
        const h = B / 2
        const mid = field(lo[0] + (i + h) * cell, lo[1] + (j + h) * cell, lo[2] + (k + h) * cell)
        if (Math.abs(mid) > away) {
          if (mid < 0)
            for (let c = k; c < Math.min(k + B, n[2] + 1); c++)
              for (let b = j; b < Math.min(j + B, sy); b++)
                for (let a = i; a < Math.min(i + B, sx); a++) value[id(a, b, c)] = -1
          continue
        }
        for (let c = k; c < Math.min(k + B, n[2] + 1); c++)
          for (let b = j; b < Math.min(j + B, sy); b++)
            for (let a = i; a < Math.min(i + B, sx); a++)
              value[id(a, b, c)] = field(lo[0] + a * cell, lo[1] + b * cell, lo[2] + c * cell)
      }
  const at = new Int32Array(value.length).fill(-1),
    pos: number[] = [],
    index: number[] = []
  for (let k = 0; k < n[2]; k++)
    for (let j = 0; j < n[1]; j++)
      for (let i = 0; i < n[0]; i++) {
        let m = 0,
          x = 0,
          y = 0,
          z = 0
        for (let c = 0; c < 8; c++)
          if (value[id(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))] < 0) m |= 1 << c
        if (m === 0 || m === 255) continue
        let s = 0
        for (let a = 0; a < 8; a++)
          for (const bit of [1, 2, 4]) {
            const b = a | bit
            if (b === a || ((m >> a) & 1) === ((m >> b) & 1)) continue
            const p = value[id(i + (a & 1), j + ((a >> 1) & 1), k + (a >> 2))],
              r = value[id(i + (b & 1), j + ((b >> 1) & 1), k + (b >> 2))],
              t = p / (p - r)
            x += (a & 1) + (bit === 1 ? t : 0)
            y += ((a >> 1) & 1) + (bit === 2 ? t : 0)
            z += (a >> 2) + (bit === 4 ? t : 0)
            s++
          }
        at[id(i, j, k)] = pos.length / 3
        pos.push(lo[0] + (i + x / s) * cell, lo[1] + (j + y / s) * cell, lo[2] + (k + z / s) * cell)
      }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return
    if (flip) index.push(a, c, b, a, d, c)
    else index.push(a, b, c, a, c, d)
  }
  for (let k = 1; k < n[2]; k++)
    for (let j = 1; j < n[1]; j++)
      for (let i = 1; i < n[0]; i++) {
        const s = value[id(i, j, k)] < 0
        if (s !== value[id(i + 1, j, k)] < 0)
          quad(at[id(i, j - 1, k - 1)], at[id(i, j, k - 1)], at[id(i, j, k)], at[id(i, j - 1, k)], !s)
        if (s !== value[id(i, j + 1, k)] < 0)
          quad(at[id(i - 1, j, k - 1)], at[id(i - 1, j, k)], at[id(i, j, k)], at[id(i, j, k - 1)], !s)
        if (s !== value[id(i, j, k + 1)] < 0)
          quad(at[id(i - 1, j - 1, k)], at[id(i, j - 1, k)], at[id(i, j, k)], at[id(i - 1, j, k)], !s)
      }
  return { pos, index }
}

/** Radius of the sleeve at angle `a`, distance `z` behind the wrist. */
const sleeve = (a: number, z: number, out: T.Vector3) => {
  const g = smooth(0.04, 0.3, z),
    puff = smooth(0.042, 0.075, z),
    rx = 0.0335 + puff * 0.0075 + g * 0.013,
    ry = 0.0265 + puff * 0.0085 + g * 0.014,
    slack = smooth(0.05, 0.1, z)
  const fold =
    Math.sin(z * 175 + Math.sin(a * 2 + z * 24) * 1.7 + Math.sin(a + 1.3) * 1.2) *
      0.0021 *
      (1 - smooth(0.14, 0.26, z) * 0.55) +
    Math.sin(a * 3 + z * 62 + Math.sin(z * 41) * 1.8) * 0.0017 +
    Math.sin(a * 7 - z * 118 + Math.sin(a * 2) * 2) * 0.0007
  const r = 1 + (fold * slack) / 0.036
  return out.set(Math.cos(a) * rx * r, Math.sin(a) * ry * r - 0.002, z)
}

export type Glove = { hand: T.BufferGeometry; marks: T.BufferGeometry }
/** Attributes: `kind` 1 for glove cloth, 0 for painted parts; `zone` = guard distance, palm side, length along the bone, strap distance. */
export function makeGloves(cell = 0.0024): [right: Glove, left: Glove] {
  const { pos, index } = mesh(cell),
    n = pos.length / 3,
    normal = new Float32Array(n * 3),
    zone = new Float32Array(n * 4),
    shade = new Float32Array(n),
    skin = new Uint16Array(n * 4),
    weight = new Float32Array(n * 4)
  const e = 0.0006
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3],
      y = pos[i * 3 + 1],
      z = pos[i * 3 + 2]
    const n0 = field(x + e, y - e, z - e),
      n1 = field(x - e, y - e, z + e),
      n2 = field(x - e, y + e, z - e),
      n3 = field(x + e, y + e, z + e)
    let a = n0 - n1 - n2 + n3,
      b = -n0 - n1 + n2 + n3,
      c = -n0 + n1 - n2 + n3
    const l = Math.hypot(a, b, c) || 1
    normal.set([(a /= l), (b /= l), (c /= l)], i * 3)
    let dark = 0
    for (const [h, w] of [
      [0.004, 0.6],
      [0.013, 0.6],
    ] as const)
      dark += w * Math.max(0, 1 - field(x + a * h, y + b * h, z + c * h) / h)
    shade[i] = Math.max(0.15, 1 - dark)
    // Weights: nearest digit, handed from joint to joint across each bend.
    let near = 0,
      best = 1e9
    for (let f = 0; f < 5; f++) {
      const d = Math.min(reach(cones[f][0], x, y, z), reach(cones[f][1], x, y, z), reach(cones[f][2], x, y, z))
      if (d < best) ((best = d), (near = f))
    }
    const base = first(near),
      w = new Float32Array(bones),
      wide = near ? 0.0085 : 0.013
    let left = smooth(0.012, 0.003, best),
      side = y,
      along = z
    const seg = [0, 0, 0]
    for (let j = 0; j < 3; j++) {
      v.set(x, y, z).applyMatrix4(back[base + j])
      // Half way between the two bones that meet here.
      const angle = j ? 0.5 * (near ? [0.52, 0.3][j - 1] : [0.2, 0.3][j - 1]) : near ? 0.1 : 0
      const s = -v.z * Math.cos(angle) + v.y * Math.sin(angle)
      seg[j] = smooth(-wide, wide, s + (j ? 0 : near ? -0.002 : -0.004))
    }
    const inside = left * seg[0]
    w[1] = 1 - inside
    w[base] = inside * (1 - seg[1])
    w[base + 1] = inside * seg[1] * (1 - seg[2])
    w[base + 2] = inside * seg[1] * seg[2]
    let run = 0
    for (let j = 0; j < 3; j++) {
      if (w[base + j] === 0) continue
      v.set(x, y, z).applyMatrix4(back[base + j])
      side += (v.y - y) * w[base + j]
      run += w[base + j] * (chains[near].bone.slice(0, j).reduce((s, q) => s + q, 0) - v.z)
    }
    along = inside > 0.02 ? run / Math.max(inside, 0.02) : -z
    const arm = smooth(-0.014, 0.024, z)
    left = 1 - arm
    for (let j = 1; j < bones; j++) w[j] *= left
    w[0] = arm
    const top = [...w.keys()].sort((p, q) => w[q] - w[p]).slice(0, 4),
      sum = top.reduce((s, k) => s + w[k], 0)
    top.forEach((k, j) => ((skin[i * 4 + j] = k), (weight[i * 4 + j] = w[k] / sum)))
    zone.set([guard(x, y, z), side + 0.0015, along, Math.abs(z - 0.022) - 0.0112], i * 4)
  }
  return [build(false), build(true)]

  function build(left: boolean): Glove {
    const P: number[] = [...pos],
      N: number[] = [...normal],
      Z: number[] = [...zone],
      S: number[] = [...shade],
      J: number[] = [...skin],
      W: number[] = [...weight],
      C: number[] = new Array(n * 3).fill(1),
      F: number[] = [],
      K: number[] = new Array(n).fill(1),
      I: number[] = [...index]
    for (let i = 0; i < n; i++) F.push(Hide, 0.8, 0, 0)
    // Sleeve
    const around = 56,
      rows = 72,
      far = 0.36,
      p = V(0, 0, 0),
      u = V(0, 0, 0),
      w = V(0, 0, 0),
      start = P.length / 3,
      cloth = new T.Color(0x2b302e)
    for (let r = 0; r <= rows; r++)
      for (let a = 0; a <= around; a++) {
        const t = (a / around) * Math.PI * 2,
          z = 0.04 + (r / rows) ** 1.25 * (far - 0.04)
        sleeve(t, z, p)
        sleeve(t + 0.03, z, u).sub(sleeve(t - 0.03, z, w))
        const g = u.clone()
        sleeve(t, z + 0.0015, u).sub(sleeve(t, z - 0.0015, w))
        const m = g.cross(u).normalize()
        P.push(p.x, p.y, p.z)
        N.push(m.x, m.y, m.z)
        const low = Math.hypot(p.x / 0.041, p.y / 0.035)
        S.push(
          smooth(cuffEnd - 0.012, cuffEnd + 0.014, z) * Math.min(1, Math.max(0.45, 0.35 + (low - 0.86) * 3.4)),
        )
        Z.push(1, 1, 0, 1)
        J.push(0, 0, 0, 0)
        W.push(1, 0, 0, 0)
        C.push(cloth.r, cloth.g, cloth.b)
        F.push(Ripstop, 0.92, 0, 0)
        K.push(0)
        if (r < rows && a < around) {
          const i = start + r * (around + 1) + a
          I.push(i, i + 1, i + around + 2, i, i + around + 2, i + around + 1)
        }
      }
    // Watch or arm strap, buckle and seams, built from the same bevelled parts as the kit.
    const kit = new Mold(),
      dark: Paint = { c: 0x17191a, layer: Polymer, rough: 0.55, metal: 0, wear: 0.5 },
      steel: Paint = { c: 0x4a4d4e, layer: Metal, rough: 0.36, metal: 0.9, wear: 0.8 },
      band: Paint = { c: 0x26292a, layer: Webbing, rough: 0.9, metal: 0, wear: 0 },
      rubber: Paint = { c: 0x141617, layer: Rubber, rough: 0.75, metal: 0, wear: 0.2 },
      wrap = (z: number, d: number, paint: Paint, lift: number) => {
        // Follows the sleeve all the way round.
        const seg = 28
        for (let i = 0; i < seg; i++) {
          const t = ((i + 0.5) / seg) * Math.PI * 2
          sleeve(t, z, p)
          const nx = Math.cos(t) / 0.041,
            ny = Math.sin(t) / 0.035,
            f = Math.atan2(ny, nx),
            wide = 2 * Math.PI * Math.hypot(p.x, p.y + 0.002) * 1.06
          kit.box(
            0.0026,
            wide / seg,
            d,
            paint,
            { at: [p.x + Math.cos(f) * lift, p.y + Math.sin(f) * lift, z], rot: [0, 0, f] },
            0.0005,
          )
        }
      }
    const watch = new Mold()
    if (left) {
      const z = 0.088,
        y = 0.0392
      wrap(z, 0.021, rubber, 0.0012)
      watch.turn(
        [
          [0.0205, -0.0045],
          [0.0215, -0.0036],
          [0.0215, 0.0025],
          [0.0196, 0.0062],
          [0.0178, 0.0062],
          [0.0172, 0.0046],
        ],
        dark,
        { at: [0, y, z], rot: [-Math.PI / 2, 0, 0] },
        32,
      )
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2
        watch.box(
          0.0052,
          0.0024,
          0.003,
          dark,
          { at: [Math.cos(a) * 0.0203, y + 0.0042, z + Math.sin(a) * 0.0203], rot: [0, -a, 0] },
          0.0005,
        )
      }
      for (const s of [-1, 1]) {
        watch.box(
          0.02,
          0.006,
          0.0075,
          dark,
          { at: [0, y - 0.0028, z + s * 0.0215], rot: [s * 0.42, 0, 0] },
          0.0012,
        )
        watch.turn(
          [
            [0.0028, 0],
            [0.0028, 0.0034],
            [0.0022, 0.004],
          ],
          steel,
          { at: [0.0205, y, z + s * 0.007], rot: [0, Math.PI / 2, 0] },
          10,
        )
      }
    } else {
      wrap(0.079, 0.0145, band, 0.001)
      kit.box(0.021, 0.0042, 0.019, dark, { at: [0.003, 0.0382, 0.079] }, 0.0011)
      kit.box(0.0135, 0.0052, 0.0036, steel, { at: [0.003, 0.0386, 0.079] }, 0.0009)
      kit.turn(
        [
          [0.0017, 0],
          [0.0017, 0.0012],
          [0.0011, 0.0019],
        ],
        { c: 0x35d08a, layer: Led, rough: 0.3, metal: 0, wear: 0 },
        { at: [0.0105, 0.0398, 0.0735], rot: [-Math.PI / 2, 0, 0] },
        10,
      )
    }
    // Worn on the inside of the wrist, where a raised hand shows it.
    const face = new T.Matrix4().makeRotationZ(1.65).setPosition(-0.0058, 0, 0),
      dial = new T.Matrix4().makeRotationZ(-1.65).setPosition(0.0058, 0, 0)
    for (const [k, spin] of [
      [kit, null],
      [watch, face],
    ] as const) {
      const kg = k.build([], 1),
        at = kg.attributes
      if (spin) kg.applyMatrix4(spin)
      for (let i = 0; i < at.position.count; i++) {
        for (let k = 0; k < 3; k++)
          (P.push(at.position.array[i * 3 + k]),
            N.push(at.normal.array[i * 3 + k]),
            C.push(at.color.array[i * 3 + k]))
        for (let k = 0; k < 4; k++) F.push(at.surf.array[i * 4 + k])
        S.push(at.shade.array[i])
        Z.push(1, 1, 0, 1)
        J.push(0, 0, 0, 0)
        W.push(1, 0, 0, 0)
        K.push(0)
        I.push(P.length / 3 - 1)
      }
      kg.dispose()
    }
    // Markings are authored in the final hand's sense, then mirrored with the rest so they still read.
    const dp: number[] = [],
      dn: number[] = [],
      du: number[] = [],
      mirror = left ? -1 : 1,
      cells = [
        [0, 0],
        [1, 1],
        [0, 1],
        [0, 0],
        [1, 0],
        [1, 1],
      ]
    if (left)
      for (const [a, b] of cells) {
        p.set((a - 0.5) * 0.0318, 0.0392 + 0.0053, 0.088 + (b - 0.5) * 0.0318).applyMatrix4(dial)
        dp.push(p.x, p.y, p.z)
        p.set(0, 1, 0).transformDirection(dial)
        dn.push(p.x, p.y, p.z)
        du.push(marks.watch.u + a * marks.watch.w, marks.watch.v + b * marks.watch.h)
      }
    const m = left ? marks.patch : marks.tag,
      tall = left ? 0.066 : 0.027,
      wide = left ? 1.02 : 1.3,
      z0 = left ? 0.124 : 0.106,
      cx = left ? 3.22 : 3.0,
      G = 12
    for (let i = 0; i < G; i++)
      for (let j = 0; j < G; j++)
        for (const [a, b] of cells) {
          const s = (i + a) / G,
            t = cx - mirror * (s - 0.5) * wide
          sleeve(t, z0 + ((j + b) / G) * tall, p)
          const r = V(Math.cos(t), Math.sin(t) * 1.15, 0).normalize()
          p.addScaledVector(r, 0.0012)
          dp.push(p.x * mirror, p.y, p.z)
          dn.push(r.x * mirror, r.y, r.z)
          du.push(m.u + s * m.w, m.v + ((j + b) / G) * m.h)
        }
    if (left) {
      for (let i = 0; i < P.length; i += 3) ((P[i] *= -1), (N[i] *= -1))
      for (let i = 0; i < I.length; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]]
    }
    const hand = new T.BufferGeometry()
    hand.setAttribute('position', new T.Float32BufferAttribute(P, 3))
    hand.setAttribute('normal', new T.Float32BufferAttribute(N, 3))
    hand.setAttribute('color', new T.Float32BufferAttribute(C, 3))
    hand.setAttribute('surf', new T.Float32BufferAttribute(F, 4))
    hand.setAttribute('shade', new T.Float32BufferAttribute(S, 1))
    hand.setAttribute('zone', new T.Float32BufferAttribute(Z, 4))
    hand.setAttribute('kind', new T.Float32BufferAttribute(K, 1))
    hand.setAttribute('skinIndex', new T.Uint16BufferAttribute(J, 4))
    hand.setAttribute('skinWeight', new T.Float32BufferAttribute(W, 4))
    hand.setIndex(I)
    const label = new T.BufferGeometry()
    label.setAttribute('position', new T.Float32BufferAttribute(dp, 3))
    label.setAttribute('normal', new T.Float32BufferAttribute(dn, 3))
    label.setAttribute('uv', new T.Float32BufferAttribute(du, 2))
    return { hand, marks: label }
  }
}
