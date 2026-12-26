/** Rescue lifter: a six-rotor utility airframe with an underslung winch. An original design with no maker.
 * Local metres, nose toward -Z. The hoist cable meets the airframe at the origin, and the bay around it is
 * left open so that a camera straight above can still see the load. */
import * as T from 'three'
import { lerp } from '../util'
import { Kit, bare, box, loft, oval, pipe, rod, turned, wing, type Look, type Part, type Station } from './kit'
import type { Style } from './rig'
import { Sheet, type P2, type P3, type Pen } from './sheet'

/** Where things attach, in craft-local metres. */
export const lifterMounts = {
  /** The winch cable ends here, inside the drum. */
  hoist: [0, 0, 0] as P3,
  /** The top of a load carried without the cable. */
  hook: [0, -0.31, 0] as P3,
  /** For the 1.65 x 1.24 x 1.4 m relief crate: centre height and scale that stay above the skids. */
  cargo: { y: -0.745, scale: 0.66 },
}

/** Hub circle, blade length and height of the rotor plane. */
const HUBS = 1.7,
  BLADE = 0.74,
  DISC = 0.66
/** Clockwise from the nose, seen from above. Neighbours turn against each other: 1 is anticlockwise. */
export const lifterRotors = [30, 90, 150, 210, 270, 330].map((deg, i) => {
  const a = (deg * Math.PI) / 180
  return { x: Math.sin(a) * HUBS, z: -Math.cos(a) * HUBS, spin: i % 2 ? -1 : 1 }
})

const ORANGE = '#e8621a',
  WHITE = '#e8e6de',
  YELLOW = '#e9b420'
const carbon: Look = { c: '#191c1e', rough: 0.42, metal: 0.12 },
  alloy: Look = { c: '#8f969a', rough: 0.36, metal: 0.75 },
  steel: Look = { c: '#474c50', rough: 0.45, metal: 0.65 },
  rubber: Look = { c: '#121314', rough: 0.92 },
  orange: Look = { c: ORANGE, rough: 0.46 },
  white: Look = { c: WHITE, rough: 0.5 }

/** Turned solid standing upright: profile = [height, radius][] from `at` upwards. */
const upright = (k: Kit, profile: P2[], look: Look, at: P3, seg = 14, wave = 0) =>
  k.add(turned(profile, seg, wave), look, at, [-Math.PI / 2, 0, 0])
/** Turned solid lying across the craft: profile = [x, radius][]. */
const across = (k: Kit, profile: P2[], look: Look, at: P3, seg = 16) =>
  k.add(turned(profile, seg), look, at, [0, Math.PI / 2, 0])
const ball = (k: Kit, r: number, look: Look, at: P3, seg = 6) =>
  k.add(new T.SphereGeometry(r, seg, Math.max(5, seg - 2)), look, at)
const mix = (a: P3, b: P3, t: number): P3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]

/** Part of a twisted blade along +X. The leading edge faces -Z, so a positive turn about Y lifts. */
function blade(from: number, to: number) {
  const st: Station[] = [0, 0.4, 0.75, 1].map((u) => {
    const x = lerp(from, to, u),
      q = x / BLADE,
      c = 0.125 * (0.66 + 0.5 * Math.sin(q * 2.6)) * (q > 0.97 ? 0.62 : 1)
    return { x, y: 0, z: -c * 0.4, c, t: 0.11, twist: lerp(0.42, 0.13, q) }
  })
  return wing(st, 0, 1, 2, 0.03)
}

/** The smear of each rotor: a thin sheet with a brighter ring where the painted tips run. */
function smear() {
  const pos: number[] = [],
    ix: number[] = []
  const ring = (cx: number, y: number, cz: number, r0: number, r1: number) => {
    const o = pos.length / 3,
      seg = 28
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2,
        c = Math.cos(a),
        s = Math.sin(a)
      pos.push(cx + c * r0, y, cz + s * r0, cx + c * r1, y, cz + s * r1)
      if (i) ix.push(o + i * 2 - 2, o + i * 2 - 1, o + i * 2, o + i * 2, o + i * 2 - 1, o + i * 2 + 1)
    }
  }
  for (const r of lifterRotors) {
    ring(r.x, DISC + 0.004, r.z, 0.14, BLADE)
    ring(r.x, DISC + 0.006, r.z, BLADE * 0.85, BLADE * 0.98)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setIndex(ix)
  g.computeBoundingSphere()
  return g
}

/** Rescue orange with white flashes, painted once for both battery hulls. */
function livery() {
  const S = 400
  const sheet = new Sheet(1024, 720, 0.5)
  const weather = (p: Pen, v0: number, v1: number) => {
    p.blotch(34, -1.15, v0, 1.15, v1, [0.03, 0.17], ['#ffffff', '#3a2418', '#6d5a48'], 0.1, 1.8, 0.8)
    for (let i = 0; i < 26; i++) {
      const z = lerp(-1.1, 1, p.rand()),
        v = lerp(v0, v1, p.rand())
      p.streak([z, v], [z + 0.06 + p.rand() * 0.2, v], 0.006 + p.rand() * 0.008, '#2b211a', 0.3)
    }
  }
  const seams = (p: Pen, v0: number, v1: number) => {
    for (const z of [-0.9, -0.52, 0.04, 0.6, 0.9]) {
      p.seam(
        [
          [z, v0],
          [z, v1],
        ],
        0.006,
      )
      p.rivets([z + 0.022, v0 + 0.03], [z + 0.022, v1 - 0.03], 0.07, 0.006)
    }
  }
  sheet.view('top', { x: 0, y: 0, w: 960, h: 200, u: [2, -1.2, 1], v: [0, 0.68, 1], s: S, fold: true }, (p) => {
    p.rect(-1.2, 0.68, 1.2, 1.18, { c: ORANGE, d: [0.5, 1, 1] })
    p.rect(-0.86, 0.905, 0.86, 0.935, { c: WHITE })
    // Arrow toward the nose.
    for (const z of [-0.82, -0.7])
      p.path(
        [
          [z, 0.92],
          [z + 0.14, 0.79],
          [z + 0.2, 0.79],
          [z + 0.07, 0.92],
          [z + 0.2, 1.05],
          [z + 0.14, 1.05],
        ],
        { c: WHITE },
      )
    for (const z of [-0.44, 0.12]) {
      p.hatch(z, 0.79, z + 0.4, 1.05, 0.03, 0.07, 0.006)
      p.rect(z + 0.15, 0.81, z + 0.25, 0.835, { c: '#23272a', d: [0.3, 1, 1] }, 0.008)
    }
    for (let i = 0; i < 6; i++)
      p.rect(0.66 + i * 0.035, 0.82, 0.678 + i * 0.035, 1.02, { c: '#2a2522', d: [0.2, 1, 1] }, 0.008)
    p.rect(0.93, 0.68, 1.2, 1.18, { c: '#2d3133' })
    seams(p, 0.72, 1.12)
    weather(p, 0.74, 1.1)
  })
  sheet.view(
    'bottom',
    { x: 0, y: 200, w: 960, h: 160, u: [2, -1.2, 1], v: [0, 0.72, 1], s: S, fold: true },
    (p) => {
      p.rect(-1.2, 0.72, 1.2, 1.12, { c: '#4a4f52', d: [0.5, 1, 1] })
      for (const z of [-0.75, -0.2, 0.42]) p.hatch(z, 0.81, z + 0.3, 1.02, 0.02, 0.06, 0.005)
      seams(p, 0.74, 1.1)
      weather(p, 0.76, 1.08)
    },
  )
  for (const [i, name] of ['left', 'right'].entries())
    sheet.view(
      name,
      { x: 0, y: 360 + i * 176, w: 960, h: 176, u: [2, -1.2, 1], v: [1, 0.53, -1], s: S },
      (p) => {
        const flip = i === 1
        p.rect(-1.2, 0.09, 1.2, 0.53, { c: ORANGE, d: [0.5, 1, 1] })
        p.rect(-1.2, 0.09, 1.2, 0.185, { c: '#2d3133' })
        p.rect(-1.2, 0.185, 1.2, 0.205, { c: WHITE })
        for (const [z, w] of [
          [-0.93, 0.12],
          [-0.74, 0.04],
        ])
          p.path(
            [
              [z, 0.205],
              [z + w, 0.205],
              [z + w + 0.13, 0.53],
              [z + 0.13, 0.53],
            ],
            { c: WHITE },
          )
        // The side arm crosses the middle of each hull, so the lettering keeps to either side of it.
        p.text('RESCUE', 0.47, 0.35, 0.175, WHITE, flip, 800)
        p.text('R-07', -0.34, 0.34, 0.115, WHITE, flip)
        p.text('WINCH 250 KG', 0.47, 0.232, 0.042, '#2a1408', flip)
        p.hatch(0.79, 0.25, 0.9, 0.43, 0.02, 0.05, 0.005)
        // Yellow and black at the tail, where people walk into it.
        p.rect(0.92, 0.205, 1.2, 0.53, { c: YELLOW })
        for (let z = 0.86; z < 1.2; z += 0.1)
          p.path(
            [
              [z, 0.205],
              [z + 0.05, 0.205],
              [z + 0.15, 0.53],
              [z + 0.1, 0.53],
            ],
            { c: '#1b1c1d' },
          )
        for (let j = 0; j < 5; j++)
          p.rect(-0.45 + j * 0.035, 0.455, -0.432 + j * 0.035, 0.49, { c: '#3a1c0c', d: [0.2, 1, 1] })
        seams(p, 0.09, 0.53)
        weather(p, 0.11, 0.5)
      },
    )
  return sheet
}

export function lifter(): Style {
  const sheet = livery()
  const k = new Kit(sheet)

  // Two battery hulls, one each side of the open bay.
  const painted: Look = {
    rough: 0.46,
    view: (n) =>
      Math.abs(n[1]) > Math.abs(n[0]) ? (n[1] > 0 ? 'top' : 'bottom') : n[0] > 0 ? 'right' : 'left',
  }
  for (const side of [-1, 1]) {
    const x = side * 0.92
    k.add(
      loft(
        (
          [
            [-1.16, 0.06, 0.07, 0.06],
            [-1.09, 0.12, 0.13, 0.11],
            [-0.93, 0.165, 0.175, 0.15],
            [-0.5, 0.17, 0.185, 0.16],
            [0.5, 0.17, 0.185, 0.16],
            [0.93, 0.165, 0.175, 0.15],
            [1.09, 0.125, 0.14, 0.11],
            [1.15, 0.07, 0.08, 0.07],
          ] as const
        ).map(([z, w, up, down]) => oval(z, x, 0.33, w, up, down, 4.5, 20)),
      ),
      painted,
    )
    // Nose bumper, carry handles, latches and the tail lamp.
    k.add(box(0.15, 0.09, 0.05, 0.02), rubber, [x, 0.33, -1.165])
    for (const z of [-0.6, 0.55])
      k.add(
        pipe(
          [
            [x, 0.5, z - 0.11],
            [x, 0.555, z - 0.07],
            [x, 0.555, z + 0.07],
            [x, 0.5, z + 0.11],
          ],
          0.012,
          6,
        ),
        rubber,
      )
    for (const z of [-0.24, 0.32]) k.add(bare(0.03, 0.05, 0.09), alloy, [x + side * 0.168, 0.43, z])
    k.add(box(0.1, 0.035, 0.02, 0.006), { c: '#f4f7ff', rough: 0.2, lamp: 2 }, [x, 0.34, 1.155])
    // Floodlight under the nose.
    upright(
      k,
      [
        [-0.02, 0.028],
        [0.05, 0.022],
      ],
      steel,
      [x, 0.12, -1.02],
      10,
    )
    k.add(
      turned(
        [
          [-0.055, 0.052],
          [-0.02, 0.062],
          [0.05, 0.035],
        ],
        14,
      ),
      carbon,
      [x, 0.11, -1.06],
      [-0.45, 0, 0],
    )
    k.add(
      turned(
        [
          [-0.063, 0.001],
          [-0.058, 0.044],
        ],
        14,
      ),
      { c: '#fff1d2', rough: 0.15, lamp: 1 },
      [x, 0.11, -1.06],
      [-0.45, 0, 0],
    )
  }

  // Cross beams that hold the hulls apart, with diagonal ties at the corners of the bay.
  for (const z of [-0.94, 0.94]) {
    k.add(box(1.56, 0.1, 0.12, 0.022), carbon, [0, 0.31, z])
    for (const side of [-1, 1]) {
      k.add(box(0.08, 0.14, 0.16, 0.02), alloy, [side * 0.74, 0.31, z])
      for (const dx of [-0.02, 0.02]) k.add(bare(0.02, 0.012, 0.02), steel, [side * 0.74 + dx, 0.385, z])
      k.add(rod([side * 0.76, 0.29, z * 0.7], [side * 0.45, 0.29, z * 0.97], 0.018, 6), carbon)
    }
  }

  // Six arms, motors and rotors.
  const parts: Part[] = []
  for (const [i, r] of lifterRotors.entries()) {
    const sx = Math.sign(r.x),
      abeam = Math.abs(r.z) < 0.01
    const root: P3 = abeam ? [sx * 1.05, 0.35, 0] : [sx * 0.91, 0.36, Math.sign(r.z) * 0.98]
    const tip: P3 = [r.x, 0.45, r.z]
    const at = (t: number) => mix(root, tip, t)
    const reach = Math.hypot(tip[0] - root[0], tip[2] - root[2])
    k.add(rod(root, tip, 0.056, 9), carbon)
    // Fold joint at the root, then a white and an orange sleeve that mark the arm out to the motor.
    k.add(rod(at(0.02), at(0.12 / reach), 0.092, 12), steel)
    k.add(rod(at(0.12 / reach), at(0.15 / reach), 0.076, 12), alloy)
    k.add(rod(at(0.44), at(0.5), 0.064, 10), white)
    k.add(rod(at(0.53), at(0.76), 0.064, 10), orange)
    // Locking pin of the fold joint.
    const pin = at(0.07 / reach)
    k.add(box(0.035, 0.03, 0.035, 0.008), alloy, [pin[0], pin[1] + 0.098, pin[2]])
    k.add(rod([root[0], 0.19, root[2]], mix(root, tip, 0.56), 0.022, 6), alloy)
    k.add(
      pipe(
        [at(0.05), [at(0.3)[0], at(0.3)[1] - 0.09, at(0.3)[2]], [at(0.9)[0], 0.37, at(0.9)[2]]],
        0.011,
        5,
        true,
      ),
      rubber,
    )
    // Speed controller with cooling fins, motor plate and finned motor bell.
    const yaw = Math.atan2(tip[0] - root[0], tip[2] - root[2])
    k.add(box(0.13, 0.075, 0.17, 0.018), steel, [r.x, 0.385, r.z], [0, yaw, 0])
    for (const dy of [-0.022, 0.002, 0.026])
      k.add(bare(0.15, 0.008, 0.13), alloy, [r.x, 0.385 + dy, r.z], [0, yaw, 0])
    upright(
      k,
      [
        [0, 0.09],
        [0.012, 0.125],
        [0.035, 0.125],
      ],
      carbon,
      [r.x, 0.46, r.z],
      12,
    )
    upright(
      k,
      [
        [0, 0.12],
        [0.02, 0.138],
        [0.1, 0.138],
        [0.118, 0.118],
      ],
      { c: '#33383c', rough: 0.34, metal: 0.8 },
      [r.x, 0.497, r.z],
      26,
      0.035,
    )
    upright(
      k,
      [
        [0, 0.118],
        [0.014, 0.085],
        [0.022, 0.03],
      ],
      orange,
      [r.x, 0.614, r.z],
      14,
    )
    const part = parts.push({ at: [r.x, DISC, r.z], axis: [0, 1, 0], lose: i % 3 === 1 ? 0.72 : 0.92 })
    const spun = (c: string, rough: number, metal = 0): Look => ({ c, rough, metal, part })
    upright(
      k,
      [
        [-0.028, 0.042],
        [0.018, 0.048],
        [0.038, 0.03],
        [0.062, 0.008],
      ],
      spun('#b4babd', 0.3, 0.85),
      [r.x, DISC, r.z],
      10,
    )
    k.add(box(0.21, 0.022, 0.07, 0.008), spun('#5a6064', 0.4, 0.7), [r.x, DISC - 0.006, r.z])
    for (const turn of [0, Math.PI]) {
      // A clockwise rotor uses the mirror image of the blade.
      for (const [from, to, c] of [
        [0.09, 0.62, '#1b1e20'],
        [0.62, BLADE, YELLOW],
      ] as const)
        k.add(blade(from, to), spun(c, 0.38), [r.x, DISC, r.z], [0, turn, 0], [1, 1, r.spin])
      k.add(bare(0.024, 0.016, 0.024), spun('#25282a', 0.4, 0.6), [
        r.x + Math.cos(turn) * 0.085,
        DISC + 0.012,
        r.z,
      ])
    }
    if (abeam) {
      const c = sx > 0 ? '#2cff74' : '#ff2b1b'
      k.add(box(0.07, 0.04, 0.09, 0.012), carbon, [r.x + sx * 0.15, 0.455, r.z])
      ball(k, 0.036, { c, rough: 0.15, lamp: 3 }, [r.x + sx * 0.19, 0.455, r.z])
    }
  }

  // Skids on splayed legs, wide enough to take the crate between them.
  for (const side of [-1, 1]) {
    const x = side * 0.99
    k.add(
      pipe(
        [
          [x, -0.97, -1.22],
          [x, -1.08, -1.07],
          [x, -1.12, -0.86],
          [x, -1.12, -0.3],
          [x, -1.12, 0.3],
          [x, -1.12, 0.9],
          [x, -1.1, 1.08],
        ],
        0.036,
        6,
        true,
      ),
      steel,
    )
    ball(k, 0.042, rubber, [x, -0.97, -1.22])
    ball(k, 0.042, rubber, [x, -1.1, 1.08])
    for (const z of [-0.62, 0.62]) {
      const hip: P3 = [side * 0.92, 0.18, z],
        foot: P3 = [x, -1.11, z * 1.14]
      k.add(rod(hip, foot, 0.034, 8), carbon)
      k.add(rod(hip, mix(hip, foot, 0.09), 0.052, 10), alloy)
      k.add(rod(mix(hip, foot, 0.62), mix(hip, foot, 0.7), 0.043, 10), alloy)
      k.add(box(0.075, 0.04, 0.18, 0.012), rubber, [x, -1.152, foot[2]])
    }
    k.add(rod([side * 0.965, -0.66, -0.66], [side * 0.965, -0.66, 0.66], 0.018, 6), alloy)
  }

  // The winch: two tubes across the bay, a drum with wound cable, its motor and a bellmouth guide.
  for (const z of [-0.085, 0.085]) k.add(rod([-0.77, 0.215, z], [0.77, 0.215, z], 0.026, 8), carbon)
  for (const side of [-1, 1]) {
    k.add(box(0.028, 0.27, 0.22, 0.01), alloy, [side * 0.165, 0.09, 0])
    across(
      k,
      [
        [-0.02, 0.04],
        [0.02, 0.04],
      ],
      steel,
      [side * 0.19, 0, 0],
      10,
    )
    k.add(rod([side * 0.163, -0.03, 0], [side * 0.112, -0.165, 0], 0.014, 6), alloy)
    // Release jaws for a load carried directly.
    k.add(box(0.025, 0.11, 0.05, 0.008), steel, [side * 0.15, -0.245, 0])
    k.add(box(0.045, 0.022, 0.05, 0.006), steel, [side * 0.135, -0.3, 0])
    // Work lamps that look down past the drum.
    upright(
      k,
      [
        [0, 0.05],
        [0.02, 0.055],
        [0.07, 0.03],
      ],
      carbon,
      [side * 0.46, 0.13, 0],
      12,
    )
    upright(
      k,
      [
        [-0.004, 0.001],
        [0, 0.042],
      ],
      { c: '#fff1d2', rough: 0.15, lamp: 1 },
      [side * 0.46, 0.128, 0],
      12,
    )
  }
  across(
    k,
    [
      [-0.15, 0.116],
      [-0.128, 0.116],
      [-0.124, 0.07],
      [0.124, 0.07],
      [0.128, 0.116],
      [0.15, 0.116],
    ],
    alloy,
    [0, 0, 0],
    20,
  )
  across(
    k,
    Array.from({ length: 17 }, (_, i): P2 => [-0.12 + i * 0.015, i % 2 ? 0.092 : 0.075]),
    { c: '#2e3234', rough: 0.55, metal: 0.5 },
    [0, 0, 0],
    16,
  )
  k.add(new T.TorusGeometry(0.1, 0.021, 6, 20), alloy, [0, -0.165, 0], [Math.PI / 2, 0, 0])
  k.add(box(0.13, 0.17, 0.19, 0.03), steel, [0.265, 0.01, 0])
  across(
    k,
    [
      [-0.05, 0.062],
      [0.06, 0.062],
      [0.075, 0.035],
    ],
    orange,
    [0.38, 0.01, 0],
    14,
  )
  k.add(box(0.134, 0.03, 0.194, 0.004), { c: YELLOW, rough: 0.5 }, [0.265, 0.062, 0])

  // Forward beam: flight computer and the sensor ball under it.
  k.add(box(0.44, 0.15, 0.27, 0.045), white, [0, 0.43, -0.95])
  k.add(box(0.11, 0.012, 0.272, 0.003), orange, [0, 0.508, -0.95])
  for (const x of [-0.16, 0.16]) k.add(box(0.07, 0.014, 0.19, 0.004), carbon, [x, 0.508, -0.95])
  upright(
    k,
    [
      [0, 0.075],
      [0.05, 0.085],
    ],
    steel,
    [0, 0.215, -1.02],
  )
  const eye: P3 = [0, 0.08, -1.04]
  ball(k, 0.125, { c: '#d7d6ce', rough: 0.42 }, eye, 18)
  for (const x of [-0.138, 0.138]) k.add(box(0.03, 0.17, 0.09, 0.012), steel, [x, eye[1] + 0.04, eye[2]])
  for (const [x, y, radius, c] of [
    [0.034, -0.012, 0.044, '#0d1c2c'],
    [-0.052, -0.035, 0.024, '#26102a'],
  ] as const) {
    const z = eye[2] - Math.sqrt(0.125 ** 2 - x * x - y * y)
    k.add(
      turned(
        [
          [-0.016, radius * 1.22],
          [0.03, radius * 1.22],
        ],
        14,
      ),
      carbon,
      [x, eye[1] + y, z],
    )
    k.add(
      turned(
        [
          [-0.019, 0.001],
          [-0.017, radius],
        ],
        14,
      ),
      { c, rough: 0.05, metal: 0.25 },
      [x, eye[1] + y, z],
    )
  }

  // Aft beam: recovery parachute, satellite antenna and whip aerials.
  across(
    k,
    [
      [-0.27, 0.07],
      [-0.25, 0.115],
      [0.25, 0.115],
      [0.27, 0.07],
    ],
    orange,
    [0, 0.465, 0.94],
    18,
  )
  for (const x of [-0.16, 0.16])
    across(
      k,
      [
        [-0.022, 0.12],
        [0.022, 0.12],
      ],
      rubber,
      [x, 0.465, 0.94],
      18,
    )
  across(
    k,
    [
      [-0.035, 0.117],
      [0.035, 0.117],
    ],
    white,
    [0, 0.465, 0.94],
    18,
  )
  k.add(rod([0, 0.34, 1.0], [0, 0.82, 1.16], 0.017, 6), carbon)
  upright(
    k,
    [
      [0, 0.078],
      [0.022, 0.08],
      [0.048, 0.05],
      [0.058, 0.004],
    ],
    white,
    [0, 0.815, 1.16],
    16,
  )
  for (const x of [-0.26, 0.26]) k.add(rod([x, 0.27, 0.97], [x * 1.2, -0.08, 1.13], 0.006, 5), rubber)

  // Amber beacons, fore and aft, that flash while the lamps are on.
  for (const [y, z] of [
    [0.512, -0.95],
    [0.578, 0.94],
  ]) {
    upright(
      k,
      [
        [0, 0.055],
        [0.018, 0.052],
      ],
      carbon,
      [0, y, z],
      12,
    )
    upright(
      k,
      [
        [0, 0.04],
        [0.035, 0.036],
        [0.055, 0.018],
        [0.062, 0.002],
      ],
      { c: '#ff9a14', rough: 0.12, lamp: 5 },
      [0, y + 0.016, z],
      12,
    )
  }

  return {
    body: k.build(),
    skin: sheet.textures(),
    half: [2.45, 0.95, 2.22],
    parts,
    blur: smear(),
    dirt: [0.24, 0, 3, 0.55],
    bump: 1.3,
    animate(rig, dt, s) {
      // Slow enough that a blade never passes a quarter turn in a frame, which would read as turning backwards.
      const rate = s.throttle > 0.02 ? 20 + s.throttle * 22 : 0
      rig.clock[0] = (rig.clock[0] + dt * rate) % (Math.PI * 2)
      for (const [i, r] of lifterRotors.entries()) rig.turn(i + 1, r.spin * rig.clock[0] + i * 1.9)
      rig.clock[1] = (rig.clock[1] + dt) % 1.1
      const t = rig.clock[1]
      rig.uniforms.uLamp.value[5] = (s.lamps ?? 0) * (t < 0.09 || (t > 0.18 && t < 0.27) ? 9 : 0.25)
    },
  }
}
