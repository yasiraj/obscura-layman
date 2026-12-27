/** Three invented pieces of kit for a fictional rescue unit. Outer shells only; proportions are chosen for the picture. */
import * as T from 'three'
import type { Equipment } from '../art'
import { close, shadow, type Grip } from './bones'
import { Mold, pane, type P2, type Paint } from './mold'
import { Lamp, Led, Metal, Polymer, Rubber, marks } from './surface'

export type Hold = { at: T.Vector3; turn: T.Quaternion; grip: Grip }
export type Kit = {
  body: T.BufferGeometry
  mag: T.BufferGeometry
  bolt: T.BufferGeometry
  decals: T.BufferGeometry
  glass: { w: number; h: number; at: [number, number, number]; round: boolean; style: number }
  hip: { at: [number, number, number]; rot: [number, number, number] }
  eye: number
  travel: number
  muzzle: T.Vector3
  torch: T.Vector3
  right: Hold
  left: Hold
  onMag: Hold
  onBolt: Hold
  weight: number
}
const V = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
const steel: Paint = { c: 0x35383a, layer: Metal, rough: 0.44, metal: 0.72, wear: 1 },
  dark: Paint = { c: 0x141617, layer: Metal, rough: 0.5, metal: 0.6, wear: 0.9 },
  black: Paint = { c: 0x050606, layer: Metal, rough: 0.8, metal: 0.2, wear: 0 },
  poly: Paint = { c: 0x1b1e1f, layer: Polymer, rough: 0.66, metal: 0, wear: 0.75 },
  clay: Paint = { c: 0x575244, layer: Polymer, rough: 0.7, metal: 0, wear: 0.7 },
  moss: Paint = { c: 0x353b30, layer: Polymer, rough: 0.68, metal: 0, wear: 0.75 },
  soft: Paint = { c: 0x121414, layer: Rubber, rough: 0.82, metal: 0, wear: 0.3 },
  bolt: Paint = { c: 0x6d6f6e, layer: Metal, rough: 0.34, metal: 0.9, wear: 0.9 },
  brass: Paint = { c: 0x7b6a45, layer: Metal, rough: 0.4, metal: 0.85, wear: 0.6 },
  lens: Paint = { c: 0xfff0d2, layer: Lamp, rough: 0.2, metal: 0, wear: 0 },
  mint: Paint = { c: 0x38d892, layer: Led, rough: 0.3, metal: 0, wear: 0 },
  ember: Paint = { c: 0xd8542a, layer: Led, rough: 0.3, metal: 0, wear: 0 }
const across: [number, number, number] = [0, Math.PI / 2, 0]

/** A round part pointing along +x or -x: screws, pins, dials. */
const pin = (m: Mold, x: number, y: number, z: number, r: number, h: number, paint: Paint, slot = true) => {
  const s = Math.sign(x) || 1
  m.turn(
    [
      [r, -0.001],
      [r, h - r * 0.22],
      [r * 0.8, h],
    ],
    paint,
    { at: [x, y, z], rot: [0, (s * Math.PI) / 2, 0] },
    14,
  )
  if (slot)
    m.turn(
      [
        [r * 0.45, h - 0.0002],
        [r * 0.45, h + 0.00015],
      ],
      black,
      { at: [x, y, z], rot: [0, (s * Math.PI) / 2, 0] },
      6,
    )
}
const teeth = (m: Mold, from: number, to: number, y: number, paint: Paint) => {
  m.box(0.0155, 0.006, to - from, paint, { at: [0, y - 0.004, (from + to) / 2] }, 0.0006)
  for (let z = from + 0.004; z < to - 0.002; z += 0.01)
    m.box(0.0212, 0.0042, 0.0056, paint, { at: [0, y - 0.0012, z] }, 0.0007)
}
/** A cable through a few points, as short overlapping turned lengths. */
const wire = (m: Mold, points: T.Vector3[], r: number, paint: Paint) => {
  const line = new T.CatmullRomCurve3(points),
    n = points.length * 6
  for (let i = 0; i < n; i++) {
    const a = line.getPoint(i / n),
      b = line.getPoint((i + 1) / n),
      d = b.clone().sub(a),
      e = new T.Euler().setFromQuaternion(
        new T.Quaternion().setFromUnitVectors(V(0, 0, 1), d.clone().normalize()),
      )
    m.turn(
      [
        [r, -0.0004],
        [r, d.length() + 0.0004],
      ],
      paint,
      { at: [a.x, a.y, a.z], rot: [e.x, e.y, e.z] },
      9,
    )
  }
}
/** Palm placement: `core` is the middle of what is held, `thick` its half depth under the palm. */
const place = (
  left: boolean,
  fingers: T.Vector3,
  palm: T.Vector3,
  core: T.Vector3,
  thick: number,
  along = 0.068,
  side = 0,
) => {
  const z = fingers.clone().normalize().negate(),
    y = palm.clone().negate()
  y.addScaledVector(z, -y.dot(z)).normalize()
  const m = new T.Matrix4().makeBasis(V(0, 0, 0).crossVectors(y, z), y, z),
    at = V(left ? -side : side, -0.0185 - thick, -along).applyMatrix4(m)
  return m.setPosition(core.clone().sub(at))
}
const hold = (m: T.Matrix4, grip: Grip): Hold => {
  const at = V(0, 0, 0),
    turn = new T.Quaternion()
  m.decompose(at, turn, V(0, 0, 0))
  return { at, turn, grip }
}
const open = (spread = 0, thumb: Grip['thumb'] = [0, 0, 0, 0.1, 0.1]): Grip => ({
  thumb,
  fingers: [
    [spread, 0.1, 0.12, 0.1],
    [spread * 0.3, 0.1, 0.12, 0.1],
    [-spread * 0.3, 0.1, 0.12, 0.1],
    [-spread, 0.1, 0.12, 0.1],
  ],
})
const torchBody = (m: Mold, x: number, y: number, z: number, r: number, long: number) => {
  m.turn(
    [
      [r * 0.6, z + long * 0.5],
      [r * 0.72, z + long * 0.49],
      [r * 0.76, z + long * 0.36],
      [r * 0.7, z + long * 0.35],
      [r * 0.7, z + long * 0.31],
      [r * 0.78, z + long * 0.3],
      [r * 0.78, z - long * 0.12],
      [r * 0.98, z - long * 0.22],
      [r, z - long * 0.24],
      [r, z - long * 0.49],
      [r * 0.93, z - long * 0.5],
    ].reverse() as P2[],
    dark,
    { at: [x, y, 0] },
    26,
  )
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2
    m.box(
      0.0013,
      0.0022,
      long * 0.2,
      dark,
      { at: [x + Math.cos(a) * r, y + Math.sin(a) * r, z - long * 0.36], rot: [0, 0, a] },
      0.0005,
    )
  }
  m.turn(
    [
      [r * 0.82, z - long * 0.503],
      [r * 0.82, z - long * 0.5],
    ],
    lens,
    { at: [x, y, 0] },
    24,
  )
  // Rubber tail switch, the part the player sees.
  m.turn(
    [
      [r * 0.42, z + long * 0.49],
      [r * 0.4, z + long * 0.53],
      [r * 0.3, z + long * 0.545],
    ],
    soft,
    { at: [x, y, 0] },
    16,
  )
}

function carbine(): Kit {
  const m = new Mold()
  // Receiver
  m.slab(
    [
      [-0.118, -0.006],
      [0.104, -0.006],
      [0.112, 0.004],
      [0.112, 0.019],
      [0.099, 0.029],
      [-0.118, 0.029],
    ],
    0.034,
    steel,
    {},
    0.0024,
    2,
  )
  m.slab(
    [
      [-0.114, -0.004],
      [-0.11, -0.046],
      [-0.038, -0.05],
      [-0.031, -0.036],
      [0.066, -0.034],
      [0.106, -0.014],
      [0.106, -0.004],
    ],
    0.0295,
    steel,
    {},
    0.002,
    2,
  )
  m.slab(
    [
      [-0.116, -0.037],
      [-0.114, -0.053],
      [-0.036, -0.057],
      [-0.034, -0.041],
    ],
    0.0335,
    steel,
    {},
    0.0018,
    2,
  )
  for (const s of [-1, 1]) {
    // Raised side panels, screws, controls
    m.slab(
      [
        [-0.105, 0.001],
        [-0.045, 0.001],
        [-0.036, 0.009],
        [-0.036, 0.022],
        [-0.105, 0.022],
      ],
      0.0016,
      steel,
      { at: [s * 0.0174, 0, 0] },
      0.0006,
    )
    m.slab(
      [
        [0.034, 0.0],
        [0.092, 0.0],
        [0.1, 0.008],
        [0.1, 0.018],
        [0.026, 0.018],
      ],
      0.0016,
      steel,
      { at: [s * 0.0174, 0, 0] },
      0.0006,
    )
    m.slab(
      [
        [-0.106, -0.035],
        [-0.104, -0.012],
        [-0.05, -0.012],
        [-0.048, -0.035],
      ],
      0.0014,
      dark,
      { at: [s * 0.0152, 0, 0] },
      0.0005,
    )
    for (let i = 0; i < 4; i++)
      m.box(0.0014, 0.0022, 0.036, steel, { at: [s * 0.0163, -0.016 - i * 0.0052, -0.077] }, 0.0005)
    pin(m, s * 0.0147, -0.014, 0.088, 0.0036, 0.0016, bolt)
    pin(m, s * 0.0147, -0.02, -0.032, 0.0036, 0.0016, bolt)
    pin(m, s * 0.0147, -0.022, 0.026, 0.0022, 0.0012, dark, false)
    pin(m, s * 0.0168, 0.0245, -0.1, 0.0019, 0.0014, bolt)
    pin(m, s * 0.0168, 0.0245, 0.085, 0.0019, 0.0014, bolt)
    pin(m, s * 0.0147, -0.013, 0.05, 0.0052, 0.0022, dark, false)
    m.box(0.0032, 0.0052, 0.019, dark, { at: [s * 0.0178, -0.0105, 0.0425], rot: [0.32, 0, 0] }, 0.001)
  }
  m.box(0.0012, 0.0085, 0.066, black, { at: [-0.0172, 0.0145, -0.003] }, 0.0002)
  m.slab(
    [
      [-0.02, -0.017],
      [-0.006, -0.012],
      [-0.006, -0.028],
      [-0.014, -0.033],
    ],
    0.0034,
    dark,
    { at: [-0.0163, 0, 0] },
    0.0009,
  )
  m.box(0.0012, 0.0115, 0.056, black, { at: [0.0174, 0.0125, -0.006] }, 0.0002)
  m.mark(marks.name, 0.05, 0.0068, { at: [-0.0184, 0.0085, 0.064], rot: [0, Math.PI, 0] })
  m.mark(marks.serial, 0.034, 0.0062, { at: [-0.0184, 0.0125, -0.075], rot: [0, Math.PI, 0] })
  m.mark(marks.modes, 0.03, 0.0052, { at: [-0.01495, -0.0225, 0.05], rot: [0, Math.PI, 0] })
  // Trigger guard and grip
  m.slab(
    [
      [-0.036, -0.03],
      [-0.033, -0.062],
      [-0.024, -0.069],
      [0.012, -0.069],
      [0.024, -0.058],
      [0.024, -0.03],
    ],
    0.011,
    steel,
    {},
    0.0012,
    1,
    [
      [
        [-0.031, -0.034],
        [-0.029, -0.06],
        [-0.022, -0.0655],
        [0.011, -0.0655],
        [0.02, -0.056],
        [0.02, -0.034],
      ],
    ],
  )
  m.slab(
    [
      [-0.004, -0.032],
      [-0.001, -0.046],
      [-0.006, -0.058],
      [-0.002, -0.0585],
      [0.004, -0.046],
      [0.004, -0.032],
    ],
    0.0055,
    bolt,
    {},
    0.0012,
  )
  m.slab(
    [
      [0.017, -0.03],
      [0.019, -0.056],
      [0.029, -0.088],
      [0.044, -0.133],
      [0.05, -0.14],
      [0.085, -0.131],
      [0.086, -0.122],
      [0.07, -0.082],
      [0.063, -0.054],
      [0.068, -0.036],
      [0.062, -0.03],
    ],
    0.027,
    poly,
    {},
    0.0085,
    4,
  )
  for (const s of [-1, 1])
    m.slab(
      [
        [0.027, -0.058],
        [0.056, -0.062],
        [0.076, -0.119],
        [0.048, -0.126],
      ],
      0.0012,
      soft,
      { at: [s * 0.0135, 0, 0] },
      0.0005,
    )
  // Stock
  m.turn(
    [
      [0.0128, 0.108],
      [0.0128, 0.25],
    ],
    dark,
    { at: [0, 0.009, 0] },
    20,
  )
  m.turn(
    [
      [0.0165, 0.111],
      [0.0165, 0.1175],
      [0.0158, 0.119],
    ],
    steel,
    { at: [0, 0.009, 0] },
    24,
  )
  for (let i = 0; i < 8; i++)
    m.box(
      0.004,
      0.0018,
      0.005,
      steel,
      {
        at: [Math.cos(i * 0.785) * 0.0165, 0.009 + Math.sin(i * 0.785) * 0.0165, 0.1145],
        rot: [0, 0, i * 0.785],
      },
      0.0004,
    )
  m.slab(
    [
      [0.15, 0.027],
      [0.158, 0.033],
      [0.272, 0.034],
      [0.284, 0.028],
      [0.286, -0.082],
      [0.274, -0.09],
      [0.262, -0.084],
      [0.236, -0.038],
      [0.196, -0.022],
      [0.15, -0.012],
    ],
    0.033,
    clay,
    {},
    0.0058,
    3,
    [
      [
        [0.212, -0.012],
        [0.262, -0.012],
        [0.266, -0.062],
        [0.248, -0.034],
        [0.214, -0.02],
      ],
    ],
  )
  m.slab(
    [
      [0.168, 0.03],
      [0.176, 0.041],
      [0.262, 0.041],
      [0.27, 0.03],
    ],
    0.026,
    soft,
    {},
    0.007,
    3,
  )
  // Fore end: eight slotted planks round a dark core
  const y0 = 0.0045
  m.turn(
    [
      [0.0158, -0.4],
      [0.0158, -0.11],
    ],
    black,
    { at: [0, y0, 0] },
    12,
  )
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4,
      side = k % 4 === 0,
      holes: P2[][] = []
    if (k !== 2)
      for (let z = -0.365; z < -0.15; z += side ? 0.047 : 0.0355)
        holes.push(pane(side ? 0.031 : 0.021, side ? 0.0078 : 0.0056, side ? 0.0036 : 0.0026, z + 0.014, 0, 2))
    m.slab(
      pane(0.274, 0.0204, 0, -0.254, 0),
      0.0036,
      clay,
      { at: [Math.cos(a) * 0.0236, y0 + Math.sin(a) * 0.0236, 0], rot: [0, 0, a] },
      0.0009,
      1,
      holes,
      true,
    )
  }
  for (const z of [-0.12, -0.388])
    m.turn(
      [
        [0.0268, z - 0.004],
        [0.0278, z - 0.003],
        [0.0278, z + 0.003],
        [0.0268, z + 0.004],
      ],
      steel,
      { at: [0, y0, 0] },
      8,
      false,
      Math.PI / 8,
    )
  for (const s of [-1, 1])
    for (const z of [-0.128, -0.138]) pin(m, s * 0.0252, y0 + 0.0055, z, 0.0017, 0.0011, bolt)
  teeth(m, -0.388, 0.094, 0.0362, dark)
  m.slab(
    [
      [-0.352, -0.02],
      [-0.346, -0.036],
      [-0.336, -0.046],
      [-0.328, -0.044],
      [-0.318, -0.02],
    ],
    0.014,
    poly,
    {},
    0.004,
    3,
  )
  // Barrel and brake
  m.turn(
    [
      [0.0088, -0.448],
      [0.0088, -0.388],
    ],
    dark,
    { at: [0, y0, 0] },
    20,
  )
  m.turn(
    [
      [0.0098, -0.53],
      [0.0128, -0.5275],
      [0.0132, -0.52],
      [0.0132, -0.5],
      [0.0112, -0.4985],
      [0.0112, -0.4955],
      [0.0132, -0.494],
      [0.0132, -0.478],
      [0.0112, -0.4765],
      [0.0112, -0.4735],
      [0.0132, -0.472],
      [0.0132, -0.456],
      [0.011, -0.447],
    ],
    dark,
    { at: [0, y0, 0] },
    24,
  )
  for (const a of [0.5, 1.57, 2.64])
    for (const z of [-0.511, -0.486, -0.464])
      m.box(
        0.0015,
        0.0052,
        0.012,
        black,
        { at: [Math.cos(a) * 0.0127, y0 + Math.sin(a) * 0.0127, z], rot: [0, 0, a] },
        0.0003,
      )
  // Window sight on a riser
  const sy = 0.0815,
    sz = -0.03
  m.slab(
    [
      [sz - 0.034, 0.0365],
      [sz - 0.031, 0.0465],
      [sz - 0.021, 0.0555],
      [sz + 0.026, 0.0555],
      [sz + 0.034, 0.0465],
      [sz + 0.034, 0.0365],
    ],
    0.031,
    dark,
    {},
    0.002,
    2,
  )
  m.box(0.0355, 0.0052, 0.022, dark, { at: [0, 0.0372, sz - 0.004] }, 0.0011)
  m.slab(
    pane(0.0452, 0.0395, 0.0062, 0, sy - 0.0008, 4),
    0.032,
    dark,
    { at: [0, 0, sz - 0.012], rot: across },
    0.0011,
    2,
    [pane(0.0372, 0.0292, 0.0036, 0, sy, 3)],
  )
  m.slab(
    pane(0.049, 0.0075, 0.002, 0, sy + 0.0168, 2),
    0.025,
    poly,
    { at: [0, 0, sz - 0.012], rot: across },
    0.0015,
    1,
  )
  m.box(0.0245, 0.0075, 0.0115, dark, { at: [0, 0.0586, sz + 0.016] }, 0.0015)
  for (const x of [-0.006, 0.006])
    m.turn(
      [
        [0.0032, 0],
        [0.0032, 0.0012],
        [0.0026, 0.0018],
      ],
      soft,
      { at: [x, 0.0588, sz + 0.0212] },
      14,
    )
  m.turn(
    [
      [0.0009, 0],
      [0.0009, 0.0005],
    ],
    ember,
    { at: [0, 0.0605, sz + 0.0215] },
    8,
  )
  pin(m, -0.0155, 0.0475, sz + 0.008, 0.0048, 0.0032, dark)
  pin(m, -0.0155, 0.0475, sz - 0.014, 0.0036, 0.0022, bolt)
  pin(m, 0.0155, 0.0475, sz - 0.003, 0.0062, 0.005, dark)
  // Rear folded sight
  m.slab(
    [
      [0.068, 0.036],
      [0.07, 0.0425],
      [0.09, 0.0425],
      [0.092, 0.036],
    ],
    0.02,
    poly,
    {},
    0.0015,
  )
  // Pointer box, torch, cable and switch pad
  m.slab(
    [
      [-0.352, 0.036],
      [-0.352, 0.056],
      [-0.344, 0.0605],
      [-0.29, 0.0605],
      [-0.284, 0.055],
      [-0.284, 0.036],
    ],
    0.037,
    clay,
    {},
    0.0028,
    2,
  )
  m.box(0.03, 0.0014, 0.032, soft, { at: [-0.002, 0.0608, -0.312] }, 0.0005)
  m.turn(
    [
      [0.0052, 0],
      [0.0052, 0.002],
      [0.0044, 0.0028],
    ],
    dark,
    { at: [0.0095, 0.0485, -0.2845] },
    16,
  )
  m.turn(
    [
      [0.001, 0],
      [0.001, 0.0006],
    ],
    mint,
    { at: [-0.0095, 0.0535, -0.2842] },
    8,
  )
  m.mark(marks.serial, 0.03, 0.0066, { at: [-0.0187, 0.047, -0.318], rot: [0, Math.PI, 0] })
  torchBody(m, 0.0425, 0.0215, -0.3, 0.0142, 0.112)
  m.box(0.018, 0.012, 0.024, dark, { at: [0.0318, 0.0175, -0.29], rot: [0, 0, 0.3] }, 0.0016)
  wire(
    m,
    [
      V(0.0425, 0.0215, -0.24),
      V(0.041, 0.028, -0.226),
      V(0.026, 0.037, -0.224),
      V(0.0135, 0.0405, -0.238),
      V(0.0125, 0.0425, -0.262),
      V(0.0095, 0.0485, -0.279),
    ],
    0.0017,
    soft,
  )
  m.box(0.0165, 0.0036, 0.052, soft, { at: [-0.001, 0.0386, -0.215] }, 0.0012)
  // Magazine
  const mag = new Mold()
  mag.slab(
    [
      [-0.106, -0.028],
      [-0.046, -0.028],
      [-0.048, -0.09],
      [-0.056, -0.145],
      [-0.069, -0.196],
      [-0.126, -0.181],
      [-0.115, -0.13],
      [-0.107, -0.085],
    ],
    0.0225,
    poly,
    {},
    0.0028,
    2,
  )
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++)
      mag.box(
        0.0014,
        0.0024,
        0.046 - i * 0.001,
        poly,
        {
          at: [s * 0.0114, -0.092 - i * 0.017, -0.079 - i * 0.0034 - (i * i) / 1800],
          rot: [0.09 + i * 0.045, 0, 0],
        },
        0.0006,
      )
    mag.slab(
      [
        [-0.07, -0.07],
        [-0.064, -0.07],
        [-0.077, -0.166],
        [-0.084, -0.164],
      ],
      0.0012,
      brass,
      { at: [s * 0.0109, 0, 0] },
      0.0003,
    )
  }
  mag.slab(
    [
      [-0.129, -0.176],
      [-0.066, -0.193],
      [-0.069, -0.206],
      [-0.131, -0.189],
    ],
    0.027,
    clay,
    {},
    0.0028,
    2,
  )
  const slide = new Mold()
  slide.box(0.0135, 0.0076, 0.011, bolt, { at: [-0.0235, 0.0145, -0.026] }, 0.0016)
  slide.slab(
    [
      [-0.035, 0.007],
      [-0.018, 0.007],
      [-0.016, 0.022],
      [-0.033, 0.022],
    ],
    0.009,
    dark,
    { at: [-0.034, 0, 0] },
    0.0026,
    2,
  )
  const rightAt = place(false, V(0.36, 0.16, -0.92), V(-0.92, 0, -0.36), V(0, -0.088, 0.05), 0.0135, 0.077),
    leftAt = place(true, V(0.62, -0.2, -0.66), V(0.5, 0.85, 0.1), V(0, y0, -0.212), 0.0255, 0.066),
    magAt = place(true, V(0.3, 0.12, -0.94), V(0.95, 0.05, 0.3), V(0, -0.128, -0.086), 0.0115, 0.066),
    boltAt = place(true, V(0.42, 0.42, -0.8), V(0.5, -0.8, 0), V(-0.046, 0.0125, -0.03), 0.002, 0.122, 0.016)
  const right = close(
      rightAt,
      false,
      m.distance,
      {
        thumb: [0.5, -0.4, -0.3, 0.1, 0.1],
        fingers: [[0.02, -0.02, 0.85, 0.45], ...open().fingers.slice(1)] as Grip['fingers'],
      },
      [0],
    ),
    left = close(
      leftAt,
      true,
      (p) => Math.min(m.distance(p), mag.distance(p)),
      open(0.03, [0, -0.5, 0, 0.05, 0.05]),
    ),
    onMag = close(magAt, true, mag.distance, open(0.02, [0, -0.1, -0.3, 0.1, 0.1]))
  return {
    ...finish(m, mag, slide, [shadow(rightAt, false, right), shadow(leftAt, true, left)]),
    glass: { w: 0.0372, h: 0.0292, at: [0, sy, sz - 0.012], round: false, style: 0 },
    hip: { at: [0.094, -0.14, -0.305], rot: [0.035, 0.075, -0.1] },
    eye: 0.185,
    travel: 0.05,
    muzzle: V(0, y0, -0.55),
    torch: V(0.0425, 0.0215, -0.36),
    right: hold(rightAt, right),
    left: hold(leftAt, left),
    onMag: hold(magAt, onMag),
    onBolt: hold(boltAt, hook),
    weight: 1,
  }
}
/** Two fingers hooked, the rest relaxed. */
const hook: Grip = {
  thumb: [0.25, -0.1, 0, 0.35, 0.3],
  fingers: [
    [0.02, 0.4, 1.0, 0.7],
    [0, 0.45, 1.05, 0.7],
    [0, 0.65, 1.1, 0.7],
    [0, 0.8, 1.1, 0.7],
  ],
}
const finish = (m: Mold, mag: Mold, slide: Mold, near: ((p: T.Vector3) => number)[]) => ({
  body: m.build([mag.distance, ...near]),
  mag: mag.build([m.distance]),
  bolt: slide.build([m.distance]),
  decals: m.decals(),
})

function compact(): Kit {
  const m = new Mold(),
    y0 = 0.004
  // One-piece moulded shell with a steel top
  m.slab(
    [
      [-0.17, -0.004],
      [-0.158, -0.026],
      [-0.104, -0.031],
      [-0.098, -0.05],
      [-0.05, -0.05],
      [-0.042, -0.034],
      [0.06, -0.032],
      [0.082, -0.018],
      [0.088, 0.002],
      [0.084, 0.016],
      [-0.17, 0.016],
    ],
    0.037,
    moss,
    {},
    0.0062,
    3,
  )
  m.slab(
    [
      [-0.176, 0.01],
      [0.086, 0.01],
      [0.092, 0.018],
      [0.086, 0.0295],
      [-0.166, 0.0295],
      [-0.176, 0.022],
    ],
    0.029,
    steel,
    {},
    0.0032,
    2,
  )
  for (const s of [-1, 1]) {
    m.slab(
      [
        [-0.158, -0.018],
        [-0.112, -0.024],
        [-0.106, 0.001],
        [-0.154, 0.004],
      ],
      0.0014,
      soft,
      { at: [s * 0.0185, 0, 0] },
      0.0005,
    )
    for (let i = 0; i < 4; i++)
      m.box(
        0.0014,
        0.017,
        0.0036,
        moss,
        { at: [s * 0.0187, -0.006, -0.012 + i * 0.0085], rot: [0.35, 0, 0] },
        0.0005,
      )
    pin(m, s * 0.0184, -0.008, 0.062, 0.0035, 0.0014, bolt)
    pin(m, s * 0.0184, -0.012, -0.036, 0.0035, 0.0014, bolt)
    pin(m, s * 0.0184, 0.0, 0.034, 0.005, 0.0022, dark, false)
    m.box(0.003, 0.005, 0.016, dark, { at: [s * 0.0212, 0.0025, 0.028], rot: [-0.3, 0, 0] }, 0.001)
    for (let i = 0; i < 5; i++)
      m.box(0.0012, 0.0066, 0.01, black, { at: [s * 0.0145, 0.02, -0.154 + i * 0.0165] }, 0.0002)
  }
  m.box(0.0012, 0.006, 0.062, black, { at: [-0.0147, 0.0225, -0.045] }, 0.0002)
  m.mark(marks.short, 0.022, 0.011, { at: [-0.0187, -0.005, 0.0485], rot: [0, Math.PI, 0] })
  m.mark(marks.serial, 0.034, 0.0066, { at: [-0.0147, 0.0205, 0.045], rot: [0, Math.PI, 0] })
  teeth(m, -0.166, 0.078, 0.0362, dark)
  m.slab(
    [
      [-0.038, -0.03],
      [-0.035, -0.06],
      [-0.026, -0.067],
      [0.01, -0.067],
      [0.022, -0.056],
      [0.022, -0.03],
    ],
    0.0125,
    moss,
    {},
    0.0018,
    2,
    [
      [
        [-0.032, -0.034],
        [-0.03, -0.057],
        [-0.023, -0.063],
        [0.009, -0.063],
        [0.0175, -0.054],
        [0.0175, -0.034],
      ],
    ],
  )
  m.slab(
    [
      [-0.005, -0.03],
      [-0.002, -0.044],
      [-0.007, -0.056],
      [-0.003, -0.0565],
      [0.003, -0.044],
      [0.003, -0.03],
    ],
    0.0055,
    bolt,
    {},
    0.0012,
  )
  m.slab(
    [
      [0.015, -0.028],
      [0.017, -0.054],
      [0.024, -0.086],
      [0.034, -0.122],
      [0.04, -0.128],
      [0.075, -0.121],
      [0.076, -0.112],
      [0.065, -0.078],
      [0.061, -0.052],
      [0.066, -0.034],
      [0.06, -0.028],
    ],
    0.0285,
    moss,
    {},
    0.009,
    4,
  )
  for (const s of [-1, 1])
    m.slab(
      [
        [0.024, -0.056],
        [0.054, -0.059],
        [0.067, -0.11],
        [0.04, -0.115],
      ],
      0.0012,
      soft,
      { at: [s * 0.0142, 0, 0] },
      0.0005,
    )
  // Fat perforated shroud
  m.turn(
    [
      [0.0125, -0.292],
      [0.0125, -0.17],
    ],
    black,
    { at: [0, y0 + 0.004, 0] },
    14,
  )
  for (let k = 0; k < 12; k++) {
    const a = (k * Math.PI) / 6 + Math.PI / 12,
      holes =
        k % 2
          ? [0, 1, 2].map((i) => pane(0.018, 0.0046, 0.0022, -0.27 + i * 0.034, 0, 2))
          : [0, 1].map((i) => pane(0.018, 0.0046, 0.0022, -0.253 + i * 0.034, 0, 2))
    m.slab(
      pane(0.122, 0.0106, 0, -0.232, 0),
      0.0032,
      dark,
      { at: [Math.cos(a) * 0.0186, y0 + 0.004 + Math.sin(a) * 0.0186, 0], rot: [0, 0, a] },
      0.0006,
      1,
      holes,
      true,
    )
  }
  m.turn(
    [
      [0.0125, -0.306],
      [0.0196, -0.303],
      [0.0208, -0.299],
      [0.0208, -0.29],
      [0.0196, -0.288],
    ],
    steel,
    { at: [0, y0 + 0.004, 0] },
    26,
  )
  // Angled fore grip
  m.slab(
    [
      [-0.164, -0.012],
      [-0.17, -0.026],
      [-0.166, -0.074],
      [-0.158, -0.08],
      [-0.138, -0.078],
      [-0.132, -0.07],
      [-0.13, -0.026],
      [-0.12, -0.014],
    ],
    0.026,
    soft,
    {},
    0.0085,
    4,
  )
  // Wire stock, folded out
  for (const s of [-1, 1])
    wire(
      m,
      [
        V(s * 0.012, 0.004, 0.08),
        V(s * 0.013, 0.003, 0.12),
        V(s * 0.013, 0.0, 0.18),
        V(s * 0.012, -0.004, 0.23),
      ],
      0.0036,
      steel,
    )
  m.slab(
    [
      [0.226, 0.018],
      [0.238, 0.018],
      [0.24, -0.07],
      [0.228, -0.07],
    ],
    0.032,
    soft,
    {},
    0.004,
    2,
  )
  // Round tube sight
  const sy = 0.0705,
    sz = -0.026
  m.turn(
    [
      [0.0151, sz - 0.03],
      [0.0183, sz - 0.0295],
      [0.0189, sz - 0.027],
      [0.0189, sz - 0.018],
      [0.0177, sz - 0.016],
      [0.0177, sz + 0.014],
      [0.0189, sz + 0.016],
      [0.0189, sz + 0.024],
      [0.0181, sz + 0.0262],
      [0.0151, sz + 0.0262],
    ],
    dark,
    { at: [0, sy, 0] },
    36,
    true,
  )
  m.slab(
    [
      [sz - 0.02, 0.036],
      [sz - 0.016, 0.054],
      [sz + 0.012, 0.054],
      [sz + 0.017, 0.036],
    ],
    0.018,
    dark,
    {},
    0.0016,
  )
  m.box(0.0335, 0.0055, 0.021, dark, { at: [0, 0.0376, sz - 0.002] }, 0.0012)
  pin(m, -0.0165, 0.0378, sz - 0.002, 0.0044, 0.0036, dark)
  pin(m, 0.0172, sy, sz - 0.002, 0.0072, 0.0072, dark, false)
  m.turn(
    [
      [0.0066, 0],
      [0.0066, 0.0056],
      [0.0058, 0.0066],
    ],
    dark,
    { at: [0, sy + 0.0168, sz - 0.002], rot: [-Math.PI / 2, 0, 0] },
    18,
  )
  torchBody(m, 0.0325, 0.0145, -0.172, 0.0118, 0.084)
  m.box(0.015, 0.011, 0.02, dark, { at: [0.0222, 0.0145, -0.158] }, 0.0014)
  const mag = new Mold()
  mag.slab(
    [
      [-0.095, -0.03],
      [-0.053, -0.03],
      [-0.056, -0.198],
      [-0.097, -0.198],
    ],
    0.021,
    dark,
    {},
    0.0026,
    2,
  )
  for (const s of [-1, 1]) {
    mag.box(0.0012, 0.12, 0.006, steel, { at: [s * 0.0105, -0.12, -0.076] }, 0.0005)
    for (let i = 0; i < 5; i++)
      mag.turn(
        [
          [0.0018, 0],
          [0.0018, 0.0006],
        ],
        brass,
        { at: [s * 0.0104, -0.08 - i * 0.02, -0.065], rot: [0, (s * Math.PI) / 2, 0] },
        10,
      )
  }
  mag.slab(
    [
      [-0.1, -0.194],
      [-0.052, -0.194],
      [-0.054, -0.208],
      [-0.1, -0.208],
    ],
    0.026,
    moss,
    {},
    0.003,
    2,
  )
  const slide = new Mold()
  slide.box(0.012, 0.0055, 0.0085, bolt, { at: [-0.0195, 0.0225, -0.066] }, 0.0012)
  slide.turn(
    [
      [0.0046, 0],
      [0.0056, 0.0012],
      [0.0056, 0.0112],
      [0.0046, 0.0124],
    ],
    dark,
    { at: [-0.0245, 0.0225, -0.066], rot: [0, -Math.PI / 2, 0] },
    18,
  )
  const rightAt = place(false, V(0.36, 0.16, -0.92), V(-0.92, 0, -0.36), V(0, -0.082, 0.045), 0.0145, 0.077),
    leftAt = place(true, V(0.12, 0.1, -0.98), V(0.97, 0, 0.12), V(0, -0.044, -0.149), 0.0135, 0.066),
    magAt = place(true, V(0.3, 0.12, -0.94), V(0.95, 0.05, 0.3), V(0, -0.135, -0.076), 0.0115, 0.066),
    boltAt = place(true, V(0.42, 0.42, -0.8), V(0.5, -0.8, 0), V(-0.044, 0.0205, -0.07), 0.002, 0.122, 0.016)
  const right = close(
      rightAt,
      false,
      m.distance,
      {
        thumb: [0.5, -0.4, -0.3, 0.1, 0.1],
        fingers: [[0.02, -0.02, 0.85, 0.45], ...open().fingers.slice(1)] as Grip['fingers'],
      },
      [0],
    ),
    left = close(
      leftAt,
      true,
      (p) => Math.min(m.distance(p), mag.distance(p)),
      open(0.02, [0, -0.6, -0.3, 0.1, 0.1]),
    ),
    onMag = close(magAt, true, mag.distance, open(0.02, [0, -0.1, -0.3, 0.1, 0.1]))
  return {
    ...finish(m, mag, slide, [shadow(rightAt, false, right), shadow(leftAt, true, left)]),
    glass: { w: 0.0302, h: 0.0302, at: [0, sy, sz - 0.02], round: true, style: 1 },
    hip: { at: [0.088, -0.13, -0.315], rot: [0.03, 0.085, -0.12] },
    eye: 0.17,
    travel: 0.045,
    muzzle: V(0, y0 + 0.004, -0.325),
    torch: V(0.0325, 0.0145, -0.215),
    right: hold(rightAt, right),
    left: hold(leftAt, left),
    onMag: hold(magAt, onMag),
    onBolt: hold(boltAt, hook),
    weight: 0.72,
  }
}

function sidearm(): Kit {
  const m = new Mold()
  // Frame
  m.slab(
    [
      [-0.142, -0.006],
      [-0.14, -0.02],
      [-0.03, -0.022],
      [0.03, -0.024],
      [0.052, -0.014],
      [0.058, -0.004],
      [0.052, -0.002],
      [-0.142, -0.002],
    ],
    0.0245,
    poly,
    {},
    0.0022,
    2,
  )
  m.slab(
    [
      [-0.048, -0.02],
      [-0.046, -0.044],
      [-0.036, -0.052],
      [-0.004, -0.052],
      [0.008, -0.044],
      [0.01, -0.02],
    ],
    0.0115,
    poly,
    {},
    0.0024,
    2,
    [
      [
        [-0.042, -0.023],
        [-0.04, -0.042],
        [-0.033, -0.0475],
        [-0.006, -0.0475],
        [0.003, -0.041],
        [0.004, -0.023],
      ],
    ],
  )
  m.slab(
    [
      [-0.016, -0.02],
      [-0.012, -0.034],
      [-0.017, -0.044],
      [-0.013, -0.0445],
      [-0.006, -0.034],
      [-0.006, -0.02],
    ],
    0.0055,
    bolt,
    {},
    0.0012,
  )
  m.slab(
    [
      [0.004, -0.018],
      [0.006, -0.044],
      [0.014, -0.074],
      [0.024, -0.112],
      [0.03, -0.117],
      [0.066, -0.109],
      [0.067, -0.101],
      [0.057, -0.07],
      [0.052, -0.044],
      [0.06, -0.026],
      [0.056, -0.018],
    ],
    0.0285,
    poly,
    {},
    0.0085,
    4,
  )
  for (const s of [-1, 1]) {
    m.slab(
      [
        [0.014, -0.046],
        [0.045, -0.049],
        [0.058, -0.098],
        [0.03, -0.104],
      ],
      0.0013,
      soft,
      { at: [s * 0.0142, 0, 0] },
      0.0005,
    )
    pin(m, s * 0.0122, -0.013, 0.012, 0.0021, 0.0009, dark, false)
    pin(m, s * 0.0122, -0.013, -0.05, 0.0024, 0.0009, dark, false)
    m.box(0.0026, 0.0052, 0.02, dark, { at: [s * 0.0134, -0.0085, -0.014], rot: [0.08, 0, 0] }, 0.0009)
  }
  m.mark(marks.side, 0.018, 0.009, { at: [-0.0124, -0.0125, -0.072], rot: [0, Math.PI, 0] })
  for (let i = 0; i < 4; i++) m.box(0.018, 0.002, 0.004, poly, { at: [0, -0.0205, -0.128 + i * 0.01] }, 0.0005)
  // Light under the nose
  m.slab(
    [
      [-0.146, -0.022],
      [-0.146, -0.046],
      [-0.136, -0.05],
      [-0.084, -0.05],
      [-0.072, -0.04],
      [-0.07, -0.022],
    ],
    0.026,
    dark,
    {},
    0.0032,
    2,
  )
  m.turn(
    [
      [0.0118, -0.152],
      [0.0128, -0.151],
      [0.0128, -0.14],
    ],
    dark,
    { at: [0, -0.036, 0] },
    24,
  )
  m.turn(
    [
      [0.0106, -0.1523],
      [0.0106, -0.152],
    ],
    lens,
    { at: [0, -0.036, 0] },
    22,
  )
  for (const s of [-1, 1]) m.box(0.004, 0.011, 0.0075, soft, { at: [s * 0.0135, -0.034, -0.072] }, 0.0012)
  m.turn(
    [
      [0.0009, 0],
      [0.0009, 0.0005],
    ],
    mint,
    { at: [0, -0.03, -0.0702] },
    8,
  )
  // Slide and sight move together
  const slide = new Mold()
  slide.slab(
    [
      [-0.146, -0.002],
      [0.046, -0.002],
      [0.05, 0.004],
      [0.05, 0.02],
      [0.046, 0.0235],
      [-0.138, 0.0235],
      [-0.146, 0.017],
    ],
    0.0262,
    steel,
    {},
    0.0034,
    2,
    [],
  )
  for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++)
      slide.box(
        0.0011,
        0.016,
        0.0023,
        black,
        { at: [s * 0.0131, 0.009, 0.041 - i * 0.0049], rot: [0.22, 0, 0] },
        0.0002,
      )
    for (let i = 0; i < 5; i++)
      slide.box(
        0.0011,
        0.016,
        0.0023,
        black,
        { at: [s * 0.0131, 0.009, -0.132 + i * 0.0049], rot: [0.22, 0, 0] },
        0.0002,
      )
    slide.slab(
      [
        [-0.1, 0.003],
        [-0.032, 0.003],
        [-0.026, 0.009],
        [-0.026, 0.014],
        [-0.1, 0.014],
      ],
      0.0012,
      dark,
      { at: [s * 0.0131, 0, 0] },
      0.0004,
    )
  }
  slide.box(0.014, 0.0011, 0.034, dark, { at: [0.0035, 0.0235, -0.062] }, 0.0003)
  slide.box(0.02, 0.001, 0.01, black, { at: [0, 0.0085, 0.0503], rot: [Math.PI / 2, 0, 0] }, 0.0002)
  slide.mark(marks.serial, 0.044, 0.0072, { at: [-0.0139, 0.0087, -0.063], rot: [0, Math.PI, 0] })
  slide.turn(
    [
      [0.0062, -0.153],
      [0.0072, -0.1522],
      [0.0072, -0.145],
    ],
    dark,
    { at: [0, 0.0115, 0] },
    20,
  )
  slide.slab(
    [
      [-0.136, 0.023],
      [-0.133, 0.029],
      [-0.127, 0.029],
      [-0.126, 0.023],
    ],
    0.0032,
    dark,
    {},
    0.0006,
  )
  const sy = 0.0395,
    sz = 0.012
  slide.slab(
    [
      [sz - 0.03, 0.023],
      [sz - 0.028, 0.0282],
      [sz - 0.018, 0.0305],
      [sz + 0.02, 0.0305],
      [sz + 0.024, 0.023],
    ],
    0.0262,
    dark,
    {},
    0.0014,
    2,
  )
  slide.slab(
    pane(0.0305, 0.0265, 0.0072, 0, sy - 0.0005, 5),
    0.0105,
    dark,
    { at: [0, 0, sz - 0.018], rot: across },
    0.0008,
    2,
    [pane(0.0252, 0.0196, 0.0052, 0, sy + 0.0004, 4)],
  )
  slide.turn(
    [
      [0.0032, 0],
      [0.0032, 0.0011],
      [0.0026, 0.0016],
    ],
    bolt,
    { at: [0.0068, 0.0302, sz + 0.009], rot: [-Math.PI / 2, 0, 0] },
    14,
  )
  slide.turn(
    [
      [0.0032, 0],
      [0.0032, 0.0011],
      [0.0026, 0.0016],
    ],
    bolt,
    { at: [-0.0068, 0.0302, sz + 0.009], rot: [-Math.PI / 2, 0, 0] },
    14,
  )
  const mag = new Mold()
  mag.slab(
    [
      [0.013, -0.03],
      [0.046, -0.03],
      [0.063, -0.108],
      [0.03, -0.116],
    ],
    0.019,
    dark,
    {},
    0.002,
  )
  mag.slab(
    [
      [0.024, -0.113],
      [0.068, -0.103],
      [0.07, -0.112],
      [0.028, -0.123],
    ],
    0.03,
    clay,
    {},
    0.0032,
    2,
  )
  const both = (p: T.Vector3) => Math.min(m.distance(p), slide.distance(p))
  const rightAt = place(false, V(0.5, 0.14, -0.86), V(-0.86, 0, -0.5), V(0, -0.068, 0.035), 0.0145, 0.077),
    right = close(
      rightAt,
      false,
      both,
      {
        thumb: [0.5, -0.4, -0.2, 0.1, 0.1],
        fingers: [[0.02, -0.02, 0.85, 0.45], ...open().fingers.slice(1)] as Grip['fingers'],
      },
      [0],
    ),
    over = shadow(rightAt, false, right),
    leftAt = place(true, V(0.16, -0.14, -0.97), V(0.95, 0.12, 0.14), V(0.002, -0.066, 0.012), 0.027, 0.074),
    left = close(leftAt, true, (p) => Math.min(both(p), over(p)), open(0.02, [0, -0.6, 0.1, 0.05, 0.05])),
    magAt = place(true, V(0.35, 0.5, -0.8), V(0.4, 0.85, 0.2), V(0.0, -0.118, 0.047), 0.003, 0.075),
    boltAt = place(true, V(0.75, 0.05, -0.65), V(0.1, -1, 0.1), V(0.0, 0.0235, 0.034), 0.004, 0.105)
  return {
    body: m.build([slide.distance, over, shadow(leftAt, true, left)]),
    mag: mag.build([m.distance]),
    bolt: slide.build([m.distance]),
    decals: slide.decals(),
    glass: { w: 0.0252, h: 0.0196, at: [0, sy + 0.0004, sz - 0.018], round: false, style: 2 },
    hip: { at: [0.078, -0.118, -0.33], rot: [0.035, 0.1, -0.12] },
    eye: 0.33,
    travel: 0.036,
    muzzle: V(0, 0.0115, -0.17),
    torch: V(0, -0.036, -0.16),
    right: hold(rightAt, right),
    left: hold(leftAt, left),
    onMag: hold(magAt, close(magAt, true, mag.distance, open(0.02))),
    onBolt: hold(boltAt, close(boltAt, true, both, open(0.02, [0, -0.1, 0, 0.1, 0.1]))),
    weight: 0.4,
  }
}
export const makeKit = (kind: Equipment): Kit => ({ carbine, compact, sidearm })[kind]()
