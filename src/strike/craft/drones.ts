/** Warden surveillance drone, the small quadcopter and the one-way Raider. Original designs. */
import * as T from 'three'
import { lerp } from '../util'
import {
  Kit,
  box,
  loft,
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
import { missile, part } from './jets'
import type { Style } from './rig'
import { Sheet, type P2, type P3 } from './sheet'

/** Twisted propeller or rotor blade along +X, turning about Z. */
function blade(len: number, chord: number, twist: [number, number], root = 0.08) {
  const st: Station[] = steps(0, 1, 5).map((u) => ({
    x: lerp(root * len, len, u),
    y: 0,
    z: -chord * 0.4,
    c: chord * (0.72 + 0.5 * Math.sin(u * 2.5)) * (u > 0.95 ? 0.6 : 1),
    t: 0.1,
    twist: lerp(twist[0], twist[1], u),
  }))
  return wing(st, 0, 1, 4, 0.03)
}
function discs(list: [P3, number, 'y' | 'z'][]) {
  const pos: number[] = [],
    ix: number[] = []
  for (const [c, r, axis] of list) {
    const o = pos.length / 3
    pos.push(...c)
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2
      pos.push(
        c[0] + Math.cos(a) * r,
        c[1] + (axis === 'z' ? Math.sin(a) * r : 0),
        c[2] + (axis === 'y' ? Math.sin(a) * r : 0),
      )
      if (i) ix.push(o, o + i, o + i + 1)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setIndex(ix)
  g.computeBoundingSphere()
  return g
}

export function warden(): Style {
  const W: Station[] = [
    { x: 0.2, y: 0.24, z: -0.75, c: 1.12, t: 0.15 },
    { x: 1.6, y: 0.27, z: -0.62, c: 0.98, t: 0.14 },
    { x: 7.3, y: 0.52, z: -0.16, c: 0.46, t: 0.12 },
    { x: 7.62, y: 0.6, z: -0.04, c: 0.33, t: 0.1 },
    { x: 7.8, y: 0.86, z: 0.12, c: 0.2, t: 0.09 },
  ]
  const V: Station[] = [
    { x: 0.1, y: 0, z: 0, c: 0.86, t: 0.1 },
    { x: 1.75, y: 0, z: 0.42, c: 0.46, t: 0.09 },
    { x: 1.84, y: 0, z: 0.5, c: 0.3, t: 0.07 },
  ]
  const S = 112
  const sheet = new Sheet(1024, 1024, 1)
  const base = '#8b9498',
    low = '#a3aaac'
  const frames = [-3.7, -3.1, -2.3, -1.5, -0.8, 0.45, 1.2, 1.9, 2.7, 3.4]
  const flat = (up: boolean) => (p: import('./sheet').Pen) => {
    p.rect(-5, -0.1, 5, 1, { c: up ? base : low, d: [0.5, 1, 1] })
    p.blotch(40, -4.4, 0, 4.4, 0.9, [0.1, 0.5], ['#ffffff', '#20262b', '#5b5348'], 0.09, 2, 0.6)
    for (const z of frames)
      (p.seam(
        [
          [z, 0],
          [z, 1],
        ],
        0.012,
      ),
        p.rivets([z + 0.04, 0.03], [z + 0.04, 0.6], 0.07))
    for (const z of [-2.9, -2, -1.2, 0.7, 1.5, 2.2]) p.hatch(z, 0.12, z + 0.45, 0.36)
    for (let i = 0; i < 40; i++) {
      const z = lerp(-3, 3.6, p.rand()),
        x = p.rand() * 0.6
      p.streak([z, x], [z + 0.5 + p.rand(), x], 0.03, '#231f1b', 0.25)
    }
  }
  sheet.view('top', { x: 0, y: 0, w: 1024, h: 96, u: [2, -4.5, 1], v: [0, 0, 1], s: S, fold: true }, flat(true))
  sheet.view(
    'bottom',
    { x: 0, y: 96, w: 1024, h: 96, u: [2, -4.5, 1], v: [0, 0, 1], s: S, fold: true },
    flat(false),
  )
  for (const [i, n] of ['left', 'right'].entries())
    sheet.view(n, { x: 0, y: 192 + i * 180, w: 1024, h: 180, u: [2, -4.5, 1], v: [1, 0.95, -1], s: S }, (p) => {
      p.rect(-5, -1, 5, 1, { c: base })
      p.shade(
        -5,
        0.5,
        5,
        -0.4,
        [
          [0, 'rgba(255,255,255,0)'],
          [1, 'rgba(190,197,199,.8)'],
        ],
        'v',
      )
      p.blotch(30, -4.4, -0.7, 4.4, 0.9, [0.1, 0.4], ['#ffffff', '#20262b'], 0.09, 2, 0.6)
      for (const z of frames)
        (p.seam(
          [
            [z, -1],
            [z, 1],
          ],
          0.012,
        ),
          p.rivets([z + 0.04, -0.5], [z + 0.04, 0.8], 0.07))
      p.seam(
        [
          [-4.4, 0.05],
          [4, 0.1],
        ],
        0.012,
      )
      for (const z of [-3, -2.2, 0.6, 1.3]) p.hatch(z, -0.32, z + 0.55, -0.08)
      p.friendly(1.95, 0.27, 0.15)
      p.text('W-3', 2.42, 0.24, 0.2, '#2b3338', i === 1)
      p.path(
        [
          [2.95, 1],
          [2.95, -1],
        ],
        { c: '#a8432c', w: 0.04, open: true, a: 0.8 },
      )
      for (let q = 0; q < 26; q++) {
        const z = lerp(-3, 3.4, p.rand()),
          y = lerp(-0.4, 0.4, p.rand())
        p.streak([z, y], [z + 0.6, y - 0.03], 0.02, '#241f1a', 0.25)
      }
    })
  for (const [i, n] of ['wingTop', 'wingLow'].entries())
    sheet.view(n, { x: 0, y: 560 + i * 160, w: 1024, h: 156, u: [0, 0, 1], v: [2, -0.8, 1], s: 126 }, (p) => {
      p.rect(-1, -1, 9, 1, { c: i ? low : base })
      p.blotch(40, 0, -0.8, 8, 0.4, [0.1, 0.5], ['#ffffff', '#20262b'], 0.09)
      for (const x of [0.9, 1.6, 2.6, 3.6, 4.6, 5.6, 6.5, 7.3])
        (p.seam(
          [
            [x, -0.8],
            [x, 0.4],
          ],
          0.01,
        ),
          p.rivets([x + 0.04, -0.6], [x + 0.04, 0.2], 0.06))
      const at = (x: number, f: number): P2 => [
        x,
        lerp(-0.62, -0.16, (x - 1.6) / 5.7) + lerp(0.98, 0.46, (x - 1.6) / 5.7) * f,
      ]
      p.seam([at(0.3, 0.28), at(7.4, 0.28)], 0.01)
      p.path([at(1.8, 0.76), at(6.9, 0.76)], { c: '#0d0f10', w: 0.022, open: true, d: [0.1, 1, 1] })
      for (const x of [1.8, 4.2, 6.9])
        p.path([at(x, 0.76), at(x, 1.02)], { c: '#0d0f10', w: 0.02, open: true, d: [0.1, 1, 1] })
      p.path([at(0.2, 0.012), at(7.4, 0.012)], { c: '#23282b', w: 0.05, open: true })
      const m = at(5.2, 0.42)
      // Chevron points forward, toward the leading edge.
      if (!i) p.friendly(m[0], m[1], 0.17, -1)
      for (let q = 0; q < 50; q++) {
        const x = p.rand() * 7.4,
          a = at(x, 0.2 + p.rand() * 0.5)
        p.streak(a, [x, a[1] + 0.3], 0.02, '#231f1b', 0.22)
      }
    })
  const k = new Kit(sheet)
  const paint: Look = { rough: 0.55, metal: 0.05, view: 'auto' }
  // Nose bulge houses the satellite dish; the body then narrows into a slim tail boom.
  const body = table([
    [-4.4, 0.012, 0.012, 0.012, 0.12, 2],
    [-4.25, 0.16, 0.15, 0.13, 0.12, 2],
    [-3.8, 0.33, 0.35, 0.25, 0.14, 2.1],
    [-3.1, 0.42, 0.52, 0.33, 0.12, 2.2],
    [-2.2, 0.42, 0.44, 0.36, 0.1, 2.3],
    [-1.2, 0.38, 0.3, 0.36, 0.09, 2.5],
    [0.6, 0.36, 0.29, 0.34, 0.1, 2.4],
    [2.2, 0.33, 0.3, 0.27, 0.12, 2.1],
    [3.3, 0.27, 0.27, 0.22, 0.14, 2],
    [3.85, 0.17, 0.17, 0.16, 0.14, 2],
  ])
  k.add(
    loft(
      [...steps(-4.4, -3.8, 5), ...steps(-3.6, 3.85, 22)].map((z) => {
        const [w, t, b, y, n] = body(z)
        return oval(z, 0, y, w, t, b, n, 28)
      }),
    ),
    paint,
  )
  const flat2: Look = {
    ...paint,
    mirror: true,
    local: true,
    crease: 30,
    view: (n) => (n[1] > 0 ? 'wingTop' : 'wingLow'),
  }
  k.add(wing(W, 0, 0.745, 10, 0.03), flat2)
  k.add(wing([W[0], W[1]], 0.755, 1, 3, 0.03), flat2)
  const parts: Part[] = [{ at: [0, 0.14, 4.0], axis: [0, 0, 1], lose: 0.75 }]
  const hinge = (x: number) => {
    const u = (x - 1.6) / 5.7
    return [x, lerp(0.27, 0.52, u), lerp(-0.62, -0.16, u) + lerp(0.98, 0.46, u) * 0.76] as P3
  }
  const a = hinge(1.7),
    b = hinge(7.2)
  const v = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
  parts.push({ at: a, axis: [v.x, v.y, v.z], lose: 0.8 }, { at: [-a[0], a[1], a[2]], axis: [v.x, -v.y, -v.z] })
  k.add(wing([W[1], W[2]], 0.757, 1, 3, 0.03), { ...flat2, part: 2, partR: 3 })
  k.add(wing([W[2], W[3], W[4]], 0.74, 1, 2, 0.03), flat2)
  // Inverted V tail: two surfaces drooping outward from the boom.
  const fin: Look = { ...paint, mirror: true, crease: 30, part: 4, partR: 5 }
  parts.push(
    { at: [0.1, 0.05, 3.2], bend: [0, 0, 0.5], lose: 0.93 },
    { at: [-0.1, 0.05, 3.2], bend: [0.3, 0, -0.4] },
  )
  k.add(wing(V, 0, 1, 9, 0), { ...fin, c: '#e9eceb' }, [0.1, 0.06, 2.75], [0, 0, -0.72])
  k.add(
    plate(
      [
        [2.5, 0],
        [3.2, 0.5],
        [3.5, 0.5],
        [3.6, 0],
      ],
      0.05,
      0.015,
    ),
    { c: '#7c868a' },
    [0, 0.37, 0],
  )
  // Engine: intake scoop, exhausts, spinner and three-blade pusher.
  k.add(
    loft([
      oval(1.35, 0, 0.42, 0.17, 0.12, 0.1, 2.6, 16),
      oval(1.9, 0, 0.42, 0.2, 0.14, 0.12, 2.4, 16),
      oval(3.2, 0, 0.36, 0.05, 0.04, 0.05, 2, 16),
    ]),
    { c: '#7c868a', rough: 0.55 },
  )
  k.add(
    loft([oval(1.345, 0, 0.42, 0.14, 0.095, 0.08, 2.6, 16), oval(1.35, 0, 0.42, 0.14, 0.095, 0.08, 2.6, 16)]),
    { c: '#0c0d0e', rough: 0.9 },
  )
  k.add(
    pipe(
      [
        [0.24, 0.05, 2.7],
        [0.33, 0.04, 2.85],
        [0.36, 0.03, 3.1],
      ],
      0.05,
      8,
      true,
    ),
    { c: '#4a4038', rough: 0.5, metal: 0.7, mirror: true },
  )
  k.add(
    turned(
      [
        [3.83, 0.172],
        [3.9, 0.165],
        [4.1, 0.12],
        [4.25, 0.03],
        [4.27, 0.001],
      ],
      18,
    ),
    { c: '#2a2e30', rough: 0.4, part: 1 },
    [0, 0.14, 0],
  )
  for (let i = 0; i < 3; i++) {
    // Blade is built flat in XZ, so pitch it into the propeller plane.
    const g = blade(0.98, 0.15, [1.05, 0.38])
    g.rotateX(Math.PI / 2)
    k.add(g.rotateZ((i / 3) * Math.PI * 2), { c: '#191b1d', rough: 0.45, part: 1 }, [0, 0.14, 4.0])
  }
  // Sensor ball on a yoke.
  k.add(
    turned(
      [
        [0, 0.2],
        [0.14, 0.2],
        [0.17, 0.17],
      ],
      20,
    ),
    { c: '#5e676b', rough: 0.5 },
    [0, -0.17, -3.2],
    [Math.PI / 2, 0, 0],
  )
  k.add(new T.SphereGeometry(0.215, 24, 18), { c: '#4a5256', rough: 0.4, metal: 0.15 }, [0, -0.42, -3.2])
  k.add(box(0.05, 0.26, 0.17, 0.02), { c: '#5e676b', rough: 0.5, mirror: true }, [0.215, -0.36, -3.2])
  const lens = (x: number, y: number, r: number, c: string) => {
    k.add(
      turned(
        [
          [-0.03, r * 1.18],
          [0.06, r * 1.18],
        ],
        16,
      ),
      { c: '#202426', rough: 0.45 },
      [x, -0.42 + y, -3.2 - Math.sqrt(0.046 - x * x - y * y)],
    )
    k.add(
      turned(
        [
          [-0.033, 0.001],
          [-0.031, r],
        ],
        16,
      ),
      { c, rough: 0.04, metal: 0.2 },
      [x, -0.42 + y, -3.2 - Math.sqrt(0.046 - x * x - y * y)],
    )
  }
  lens(0.06, 0.03, 0.062, '#10202e')
  lens(-0.085, 0.06, 0.036, '#2c1330')
  lens(-0.07, -0.07, 0.028, '#161616')
  // Pylons, antennas, lights, wing tanks fairings.
  k.add(
    plate(
      [
        [-0.75, -0.24],
        [-0.6, 0.03],
        [0.1, 0.03],
        [0.02, -0.24],
      ],
      0.06,
      0.018,
    ),
    { c: '#7c868a', rough: 0.55, mirror: true },
    [2.3, 0.24, 0],
  )
  for (const [y, z, s] of [
    [-0.24, -0.6, 1],
    [-0.24, 1.1, 1],
    [0.39, -0.2, -1],
  ])
    k.add(
      plate(
        [
          [-0.08, 0],
          [0.02, -0.17 * s],
          [0.1, -0.17 * s],
          [0.12, 0],
        ],
        0.014,
        0.004,
      ),
      { c: '#444c50', rough: 0.6 },
      [0, y, z],
    )
  k.add(rod([0.1, 0.17, -4.2], [0.13, 0.17, -4.75], 0.011, 6), { c: '#b0b4b4', rough: 0.35, metal: 0.6 })
  k.add(new T.SphereGeometry(0.035, 8, 6), { c: '#ff2a1c', rough: 0.2, lamp: 3 }, [-7.62, 0.61, 0.02])
  k.add(new T.SphereGeometry(0.035, 8, 6), { c: '#22ff66', rough: 0.2, lamp: 3 }, [7.62, 0.61, 0.02])
  k.add(new T.SphereGeometry(0.05, 8, 6), { c: '#ffffff', rough: 0.2, lamp: 3 }, [0, 0.89, 3.4])
  const shot = part(sheet, (m) => missile(m, 1.7, 0.075, '#565e4c'))
  return {
    body: k.build(),
    skin: sheet.textures(),
    half: [7.85, 0.95, 4.4],
    parts,
    pieces: [
      { name: 'missile-0', geometry: shot, at: [-2.3, -0.1, -0.35], lose: 0.75 },
      { name: 'missile-1', geometry: shot, at: [2.3, -0.1, -0.35], lose: 0.92 },
    ],
    blur: discs([[[0, 0.14, 4.0], 0.98, 'z']]),
    dirt: [0.18, 0, 1.6, 0.4],
    bump: 1.4,
    animate(rig, dt, s) {
      rig.clock[0] = (rig.clock[0] + dt * (s.throttle > 0.02 ? 12 + s.throttle * 55 : 0)) % 6.2831853
      rig.turn(1, rig.clock[0])
      rig.turn(2, -(s.roll ?? 0) * 0.35)
      rig.turn(3, (s.roll ?? 0) * 0.35)
    },
  }
}

export function quad(): Style {
  const sheet = new Sheet(64, 64, 1)
  const k = new Kit(sheet)
  const shell: Look = { c: '#2a2d2c', rough: 0.55 },
    carbon: Look = { c: '#141617', rough: 0.38, metal: 0.15 }
  const S = 0.31
  // Stacked frame plates with a moulded cover, battery strap and camera.
  k.add(box(0.2, 0.008, 0.34, 0.003), carbon, [0, -0.028, 0])
  k.add(box(0.2, 0.008, 0.34, 0.003), carbon, [0, 0.02, 0])
  for (const x of [-0.08, 0.08])
    for (const z of [-0.14, 0, 0.14])
      k.add(rod([x, -0.028, z], [x, 0.02, z], 0.006, 6), { c: '#a5802f', rough: 0.35, metal: 0.8 })
  k.add(
    loft([
      oval(-0.19, 0, 0.035, 0.03, 0.012, 0.015, 2.4, 18),
      oval(-0.15, 0, 0.04, 0.075, 0.035, 0.02, 2.6, 18),
      oval(-0.02, 0, 0.045, 0.092, 0.062, 0.025, 2.8, 18),
      oval(0.12, 0, 0.045, 0.08, 0.05, 0.025, 2.8, 18),
      oval(0.18, 0, 0.04, 0.04, 0.02, 0.015, 2.4, 18),
    ]),
    shell,
  )
  k.add(box(0.075, 0.05, 0.19, 0.008), { c: '#3d4148', rough: 0.6 }, [0, 0.115, 0.03])
  k.add(box(0.082, 0.055, 0.028, 0.004), { c: '#9b2f1d', rough: 0.9 }, [0, 0.116, 0.03])
  k.add(
    pipe(
      [
        [0.03, 0.12, 0.12],
        [0.06, 0.11, 0.17],
        [0.05, 0.05, 0.17],
      ],
      0.006,
      5,
      true,
    ),
    { c: '#b02a1c', rough: 0.5 },
  )
  k.add(rod([0.05, 0.05, 0.17], [0.09, 0.2, 0.22], 0.004, 5), carbon)
  k.add(new T.SphereGeometry(0.012, 8, 6), carbon, [0.09, 0.2, 0.22])
  const parts: Part[] = []
  const at: P3[] = []
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as P2[]) {
    const m: P3 = [x * S, 0.03, z * S]
    at.push(m)
    k.add(rod([x * 0.07, -0.004, z * 0.1], [m[0], 0, m[2]], 0.013, 8), carbon)
    k.add(
      pipe(
        [
          [x * 0.08, 0.012, z * 0.1],
          [x * 0.2, 0.016, z * 0.21],
          [m[0], 0.016, m[2]],
        ],
        0.004,
        4,
      ),
      { c: '#8a1c14', rough: 0.6 },
    )
    k.add(
      turned(
        [
          [-0.045, 0.02],
          [-0.03, 0.028],
          [0.0, 0.029],
          [0.004, 0.024],
          [0.012, 0.026],
          [0.022, 0.02],
          [0.028, 0.008],
        ],
        14,
      ),
      { c: '#5b5e60', rough: 0.35, metal: 0.8 },
      m,
      [-Math.PI / 2, 0, 0],
    )
    k.add(rod([m[0], -0.03, m[2]], [m[0] + x * 0.03, -0.17, m[2] + z * 0.02], 0.006, 5), shell)
    k.add(new T.SphereGeometry(0.01, 7, 5), shell, [m[0] + x * 0.03, -0.17, m[2] + z * 0.02])
    k.add(box(0.03, 0.006, 0.01, 0.002), { c: z < 0 ? '#ff8c1a' : '#ff2412', rough: 0.3, lamp: 3 }, [
      m[0],
      -0.02,
      m[2],
    ])
    const i = parts.push({ at: m, axis: [0, 1, 0], lose: x * z > 0 ? 0.72 : 0.9 })
    for (const q of [0, Math.PI])
      k.add(blade(0.165, 0.022, [0.42, 0.18], 0.04).rotateY(q), { c: '#1a1c1d', rough: 0.4, part: i }, [
        m[0],
        0.06,
        m[2],
      ])
    k.add(
      turned(
        [
          [0, 0.009],
          [0.012, 0.006],
        ],
        8,
      ),
      { c: '#c0c2c2', rough: 0.3, metal: 0.9, part: i },
      [m[0], 0.055, m[2]],
      [-Math.PI / 2, 0, 0],
    )
  }
  // Camera and taped-on payload with a fuse.
  k.add(box(0.045, 0.04, 0.04, 0.01), shell, [0, -0.005, -0.19], [-0.25, 0, 0])
  k.add(
    turned(
      [
        [-0.03, 0.001],
        [-0.028, 0.012],
        [-0.02, 0.016],
        [0, 0.017],
      ],
      12,
    ),
    { c: '#090d12', rough: 0.05 },
    [0, -0.008, -0.205],
    [-0.25, 0, 0],
  )
  k.add(
    turned(
      [
        [-0.21, 0.004],
        [-0.19, 0.012],
        [-0.12, 0.034],
        [-0.05, 0.04],
        [0.06, 0.04],
        [0.09, 0.022],
        [0.17, 0.02],
        [0.175, 0.01],
      ],
      16,
    ),
    { c: '#4c5237', rough: 0.65 },
    [0, -0.085, 0],
  )
  k.add(
    turned(
      [
        [-0.045, 0.0405],
        [-0.02, 0.0405],
      ],
      16,
    ),
    { c: '#b08d22', rough: 0.6 },
    [0, -0.085, 0],
  )
  for (const z of [-0.05, 0.05])
    k.add(box(0.088, 0.1, 0.018, 0.008), { c: '#17181a', rough: 0.85 }, [0, -0.075, z])
  for (let i = 0; i < 4; i++)
    k.add(
      plate(
        [
          [0.11, 0.018],
          [0.13, 0.045],
          [0.17, 0.045],
          [0.17, 0.018],
        ],
        0.003,
      ).rotateZ((i / 4) * 6.283 + 0.78),
      { c: '#3f4530', rough: 0.6 },
      [0, -0.085, 0],
    )
  // Amber triangle on the cover.
  k.add(
    pipe(
      [
        [-0.03, 0.104, -0.045],
        [0, 0.099, -0.105],
        [0.03, 0.104, -0.045],
        [-0.03, 0.104, -0.045],
      ],
      0.0035,
      4,
    ),
    { c: '#d98a1c', rough: 0.5 },
  )
  return {
    body: k.build(),
    skin: sheet.textures(),
    half: [0.5, 0.2, 0.5],
    parts,
    // No trail, only the glint off its rotors, which is all the eye would catch from high up.
    wake: [[0, 0.12, 0], 0, 0],
    blur: discs(at.map((p) => [[p[0], p[1] + 0.032, p[2]], 0.165, 'y'])),
    dirt: [0.35, 0, 14, 0.3],
    animate(rig, dt, s) {
      rig.clock[0] = (rig.clock[0] + dt * (s.throttle > 0.02 ? 40 + s.throttle * 60 : 0)) % 6.2831853
      for (let i = 1; i < 5; i++) rig.turn(i, (i === 1 || i === 4 ? 1 : -1) * rig.clock[0] + i)
    },
  }
}

/** Blunt tube body, shoulder-mounted swept wing with end plates, belly intake. */
export function raider(): Style {
  const S = 270
  const sheet = new Sheet(1024, 1024, 0.5)
  const sand = '#80796a'
  /** Seam behind the leading edge, and the elevon cut out of the outer trailing edge. u = z, v = x. */
  const elevon = (p: import('./sheet').Pen) => {
    p.seam(
      [
        [-0.2, 0.22],
        [0.66, 1.4],
      ],
      0.007,
    )
    p.seam(
      [
        [0.77, 0.55],
        [0.565, 0.55],
        [0.93, 1.32],
        [1.06, 1.32],
      ],
      0.011,
      0.8,
    )
    for (const x of [0.66, 0.92, 1.18])
      p.rect(0.545 + (x - 0.55) * 0.47, x - 0.022, 0.6 + (x - 0.55) * 0.47, x + 0.022, {
        c: '#4a443a',
        d: [0.7, 0.8, 1],
      })
  }
  const paint = (p: import('./sheet').Pen, low: boolean) => {
    p.rect(-3, -2, 3, 3, { c: low ? '#8f8a7e' : sand, d: [0.5, 1, 1] })
    p.blotch(60, -1.8, -0.4, 1.9, 1.6, [0.05, 0.3], ['#ffffff', '#2a2520', '#6b4a30'], 0.13, 1.5, 0.8)
    for (const z of [-1.3, -0.85, -0.2, 0.55, 1.15])
      (p.seam(
        [
          [z, -1],
          [z, 1.7],
        ],
        0.006,
      ),
        p.rivets([z + 0.022, -0.5], [z + 0.022, 1.5], 0.04, 0.0035))
    for (let i = 0; i < 70; i++) {
      const z = lerp(-1.5, 1.5, p.rand()),
        y = lerp(-0.3, 1.5, p.rand())
      p.streak([z, y], [z + 0.1 + p.rand() * 0.4, y], 0.01 + p.rand() * 0.015, '#241d16', 0.35)
    }
  }
  sheet.view('top', { x: 0, y: 0, w: 1024, h: 432, u: [2, -1.85, 1], v: [0, 0, 1], s: S, fold: true }, (p) => {
    paint(p, false)
    elevon(p)
    p.rival(0.5, 0.86, 0.13)
  })
  sheet.view(
    'bottom',
    { x: 0, y: 432, w: 1024, h: 300, u: [2, -1.85, 1], v: [0, 0, 1], s: S, fold: true },
    (p) => {
      paint(p, true)
      elevon(p)
    },
  )
  sheet.view('left', { x: 0, y: 732, w: 1000, h: 260, u: [2, -1.85, 1], v: [1, 0.5, -1], s: S }, (p) => {
    paint(p, false)
    p.hatch(-0.75, -0.08, -0.35, 0.08, 0.02, 0.05, 0.006)
    p.rival(-1.05, 0.0, 0.09)
    p.path(
      [
        [1.0, -1],
        [1.0, 1],
      ],
      { c: '#8a3b22', w: 0.02, open: true },
    )
  })
  const k = new Kit(sheet)
  const skin: Look = { rough: 0.72, view: 'auto' }
  const body = table([
    [-1.72, 0.01, 0],
    [-1.68, 0.075, 0],
    [-1.55, 0.135, 0],
    [-1.3, 0.18, 0],
    [-0.9, 0.2, 0],
    [0.8, 0.2, 0.0],
    [1.3, 0.16, 0.015],
    [1.48, 0.12, 0.02],
  ])
  k.add(
    loft(
      [-1.72, -1.7, -1.67, -1.6, -1.5, -1.36, -1.2, -0.9, -0.4, 0.2, 0.8, 1.05, 1.3, 1.48].map((z) => {
        const [r, y] = body(z)
        return oval(z, 0, y, r, r, r * 1.08, 2.3, 24)
      }),
    ),
    skin,
  )
  const W: Station[] = [
    { x: 0.1, y: 0.15, z: -0.35, c: 0.95, t: 0.09 },
    { x: 1.42, y: 0.15, z: 0.62, c: 0.48, t: 0.08 },
  ]
  const parts: Part[] = [
    { at: [0, 0.02, 1.55], axis: [0, 0, 1], lose: 0.75 },
    { at: [0.2, 0.15, 0.2], bend: [0, 0, 0.3], lose: 0.88 },
    { at: [-0.2, 0.15, 0.2], bend: [0, 0, 0.5] },
  ]
  k.add(wing(W, 0, 1, 8, 0.01), { ...skin, mirror: true, crease: 30, part: 2, partR: 3 })
  k.add(
    plate(
      [
        [0.5, -0.07],
        [0.72, 0.31],
        [1.02, 0.31],
        [1.16, -0.07],
      ],
      0.022,
      0.007,
    ),
    { c: '#6f6959', rough: 0.7, mirror: true, part: 2, partR: 3 },
    [1.42, 0.13, 0],
  )
  k.add(
    plate(
      [
        [0.75, 0],
        [1.05, 0.34],
        [1.28, 0.34],
        [1.34, 0],
      ],
      0.02,
      0.006,
    ),
    { c: '#6f6959', rough: 0.7 },
    [0, 0.17, 0],
  )
  k.add(box(0.13, 0.05, 1.0, 0.02), { c: '#6f6959', rough: 0.7 }, [0, 0.19, 0.1])
  k.add(
    loft([
      oval(-0.25, 0, -0.23, 0.085, 0.05, 0.06, 3, 16),
      oval(0.2, 0, -0.22, 0.09, 0.06, 0.06, 3, 16),
      oval(0.9, 0, -0.18, 0.03, 0.04, 0.03, 2, 16),
    ]),
    { c: '#5b5649', rough: 0.7 },
  )
  k.add(
    loft([
      oval(-0.254, 0, -0.232, 0.07, 0.036, 0.045, 3, 16),
      oval(-0.25, 0, -0.232, 0.07, 0.036, 0.045, 3, 16),
    ]),
    { c: '#0a0a0a', rough: 0.9 },
  )
  // Exposed twin-cylinder engine and wooden pusher propeller.
  k.add(
    turned(
      [
        [1.42, 0.08],
        [1.56, 0.07],
        [1.58, 0.03],
      ],
      12,
    ),
    { c: '#4a4b4c', rough: 0.45, metal: 0.7 },
    [0, 0.02, 0],
  )
  for (const z of [0, 0.022, 0.044, 0.066])
    k.add(box(0.12, 0.09, 0.012, 0.003), { c: '#7b7d7e', rough: 0.4, metal: 0.8, mirror: true }, [
      0.13,
      0.02,
      1.36 + z,
    ])
  k.add(
    pipe(
      [
        [0.12, -0.04, 1.42],
        [0.16, -0.1, 1.45],
        [0.15, -0.11, 1.6],
      ],
      0.02,
      7,
      true,
    ),
    { c: '#4a372a', rough: 0.6, metal: 0.6, mirror: true },
  )
  k.add(
    turned(
      [
        [1.58, 0.045],
        [1.62, 0.045],
        [1.68, 0.01],
      ],
      12,
    ),
    { c: '#a2a4a4', rough: 0.3, metal: 0.8, part: 1 },
    [0, 0.02, 0],
  )
  for (const q of [0, Math.PI])
    k.add(
      blade(0.36, 0.07, [1.0, 0.4])
        .rotateX(Math.PI / 2)
        .rotateZ(q),
      { c: '#5b3a1e', rough: 0.35, part: 1 },
      [0, 0.02, 1.6],
    )
  k.add(
    turned(
      [
        [-1.735, 0.001],
        [-1.73, 0.03],
        [-1.69, 0.045],
      ],
      12,
    ),
    { c: '#0b0f14', rough: 0.05 },
  )
  k.add(rod([0, 0.18, -1.1], [0, 0.3, -1.02], 0.006, 5), { c: '#1a1a1a', rough: 0.5 })
  k.add(box(0.07, 0.02, 0.07, 0.006), { c: '#d4d3cb', rough: 0.5 }, [0, 0.205, -0.75])
  // Elevon linkages: servo blister, pushrod and horn on each wing. They break away with the wings.
  const onWing: Look = { mirror: true, part: 2, partR: 3 }
  k.add(box(0.055, 0.026, 0.11, 0.01), { ...onWing, c: '#5b5649', rough: 0.6 }, [0.9, 0.183, 0.56])
  k.add(rod([0.9, 0.195, 0.6], [0.9, 0.205, 0.79], 0.0045, 5), { ...onWing, c: '#9a9d9e', metal: 0.8 })
  k.add(
    plate(
      [
        [0.76, 0.16],
        [0.79, 0.212],
        [0.805, 0.212],
        [0.83, 0.16],
      ],
      0.008,
    ),
    { ...onWing, c: '#2b2a27', rough: 0.55 },
    [0.9, 0, 0],
  )
  // Pitot probe, fuel cap, seeker bezel, plug leads and the propeller bolts.
  k.add(rod([1.12, 0.15, 0.4], [1.12, 0.15, 0.22], 0.006, 5, 0.004), {
    c: '#a9acad',
    rough: 0.35,
    metal: 0.8,
  })
  k.add(
    turned(
      [
        [0, 0.045],
        [0.012, 0.045],
        [0.02, 0.03],
      ],
      14,
    ),
    { c: '#3a3833', rough: 0.45, metal: 0.6 },
    [0, 0.195, -0.45],
    [-Math.PI / 2, 0, 0],
  )
  k.add(
    turned(
      [
        [-1.7, 0.058],
        [-1.685, 0.07],
        [-1.665, 0.074],
      ],
      18,
      0,
      true,
    ),
    { c: '#3f3c36', rough: 0.4, metal: 0.7 },
  )
  k.add(
    pipe(
      [
        [0.15, 0.065, 1.4],
        [0.1, 0.105, 1.39],
        [0.05, 0.085, 1.45],
      ],
      0.008,
      5,
      true,
    ),
    { c: '#161514', rough: 0.8, mirror: true },
  )
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2
    k.add(box(0.012, 0.012, 0.016, 0.003), { c: '#5d5f60', rough: 0.3, metal: 0.9, part: 1 }, [
      Math.cos(a) * 0.028,
      0.02 + Math.sin(a) * 0.028,
      1.636,
    ])
  }
  return {
    body: k.build(),
    skin: sheet.textures(),
    half: [1.45, 0.4, 1.72],
    parts,
    wake: [[0, 0.02, 1.7], 30, 0.42],
    blur: discs([[[0, 0.02, 1.6], 0.36, 'z']]),
    dirt: [0.3, 0, 4, 0.5],
    animate(rig, dt, s) {
      rig.clock[0] = (rig.clock[0] + dt * (s.throttle > 0.02 ? 30 + s.throttle * 50 : 0)) % 6.2831853
      rig.turn(1, rig.clock[0])
    },
  }
}
