/** Delivery truck and the two military trucks that share a three-axle carrier. */
import * as T from 'three'
import { lerp } from '../util'
import {
  Kit,
  bare,
  box,
  deform,
  loft,
  oval,
  pipe,
  plate,
  rod,
  steps,
  turned,
  type Look,
  type Part,
} from './kit'
import type { Style } from './rig'
import { signals } from './road-detail'
import { blueprint, rimArt, roll, wheel } from './road'
import type { Data, P2, P3, Pen } from './sheet'

const GLASS: Data = [0.42, 0.12, 0]
const frame: Look = { c: '#1c1e1f', rough: 0.8 }

function rounded(
  z0: number,
  z1: number,
  w: number,
  y0: number,
  y1: number,
  r: number,
  front = 0,
): T.BufferGeometry {
  const y = (y0 + y1) / 2,
    h = (y1 - y0) / 2
  const zs: [number, number][] = [
    [z0, r],
    [z0 + r * 0.3, r * 0.42],
    [z0 + r, 0],
    [z0 + 0.6, 0],
    [(z0 + z1) / 2, 0],
    [z1 - 0.06, 0],
    [z1, 0.05],
  ]
  const g = loft(zs.map(([z, i]) => oval(z, 0, y, w - i, h - i, h - i, 9, 36)))
  // Raked upper face for the windscreen.
  return front
    ? deform(g, ([x, py, z]) => [
        x,
        py,
        z + Math.max(0, py - (y0 + h * 0.75)) * front * Math.max(0, 1 - (z - z0) / 1.2),
      ])
    : g
}
function mudguard(k: Kit, x: number, z: number, R: number, w: number, look: Look) {
  const rings = steps(0.12, Math.PI - 0.12, 8).map((a) =>
    [-w / 2, w / 2].flatMap((u, i): P3[] => {
      const at = (q: number): P3 => [x + u, R + Math.sin(a) * q, z + Math.cos(a) * q]
      return i ? [at(R + 0.11), at(R + 0.08)] : [at(R + 0.08), at(R + 0.11)]
    }),
  )
  k.add(loft(rings), { ...look, mirror: true, crease: 50 })
}
function axles(
  k: Kit,
  parts: Part[],
  list: [number, boolean][],
  R: number,
  track: number,
  w: number,
  rim: number,
) {
  const ids: number[] = []
  list.forEach(([z, twin], i) => {
    for (const q of [-1, 1]) {
      const at: P3 = [q * track, R, z]
      const n = parts.push({
        at,
        axis: [1, 0, 0],
        ...(i === 0 && q === -1
          ? { bend: [0, 0.4, -0.3], shift: [-0.15, 0, 0.1] }
          : i === 1 && q === 1
            ? { lose: 0.92 }
            : {}),
      })
      ids.push(n)
      wheel(k, at, R, w, rim, n)
      if (twin) wheel(k, [q * (track - w * 1.12), R, z], R, w, rim, n, true)
    }
    k.add(rod([-track, R, z], [track, R, z], 0.07, 7), frame)
    k.add(
      turned(
        [
          [-0.2, 0.08],
          [-0.1, 0.19],
          [0.1, 0.19],
          [0.2, 0.08],
        ],
        10,
      ),
      frame,
      [0, R, z],
    )
  })
  return ids
}
const cabGlass = (p: Pen, pts: P2[]) => {
  p.path(pts, { c: '#0b0c0d', d: [0.5, 1, 0], w: 0.06 })
  p.path(pts, { c: '#1a2226', d: GLASS })
}
const seam = (p: Pen, pts: P2[], w = 0.016) =>
  p.path(pts, { c: '#0b0c0d', w, a: 0.85, open: true, d: [0.15, 1, 0.7] })
const mud = (p: Pen, top: number, a = 0.6) =>
  p.shade(
    -9,
    top,
    9,
    0,
    [
      [0, 'rgba(78,66,50,0)'],
      [1, `rgba(66,55,41,${a})`],
    ],
    'v',
  )

export function truck(): Style {
  const L = 8.3,
    E = L / 2,
    H = 3.42
  const { sheet, add } = blueprint(L + 0.1, H, 1.3, 1024, 0.5, 0.04)
  const box0 = -E + 2.12
  add('left', (p) => {
    p.rect(-9, -1, 9, 5, { c: '#fff', d: [0.5, 0.65, 1] })
    // Cargo body: aluminium panels, not tinted.
    p.rect(box0 - 0.02, 0.9, 9, 5, { c: '#c8c9c4', d: [0.5, 1, 0] })
    for (let z = box0 + 0.08; z < E - 0.2;) {
      const w = 0.16 + p.rand() * 0.26,
        deep = 0.35 + p.rand() * 0.65
      p.shade(
        z,
        1.1,
        z + w,
        3.24,
        [
          [0, 'rgba(255,255,255,0)'],
          [0.3, `rgba(255,255,255,${(0.2 * deep).toFixed(2)})`],
          [0.62, `rgba(45,48,44,${(0.3 * deep).toFixed(2)})`],
          [1, 'rgba(255,255,255,0)'],
        ],
        'u',
      )
      // The same fold as height, so the sun picks it out.
      for (const [k, h] of [
        [0.08, 0.56],
        [0.2, 0.68],
        [0.36, 0.75],
        [0.55, 0.62],
        [0.7, 0.42],
        [0.85, 0.46],
      ])
        p.rect(z + w * k, 1.1, z + w * (k + 0.15), 3.24, { d: [h, 1, 0] })
      z += w
    }
    for (let i = 1; i < 8; i++) {
      const z = lerp(box0, E, i / 8)
      p.rect(z - 0.022, 1.02, z + 0.022, 3.24, { c: '#55564f', a: 0.5, d: [0.8, 0.9, 0] })
      p.rect(z - 0.05, 1.04, z + 0.05, 1.14, { c: '#8d9092', d: [0.9, 0.5, 0] })
    }
    p.rect(box0 - 0.02, 3.24, 9, 3.5, { c: '#8f918d', d: [0.65, 0.8, 0] })
    p.rect(box0 - 0.02, 0.9, 9, 1.1, { c: '#7c7e7a', d: [0.65, 0.8, 0] })
    for (let i = 0; i < 12; i++)
      p.rect(lerp(box0 + 0.1, E - 0.3, i / 11), 0.98, lerp(box0 + 0.1, E - 0.3, i / 11) + 0.18, 1.02, {
        c: i % 2 ? '#c8c8c4' : '#b0281c',
        d: [0.5, 0.5, 0],
      })
    p.rect(-0.9, 1.72, 3.3, 2.75, { c: '#ffffff', a: 0.55 }, 0.05)
    p.disc(0, 2.24, 0.34, { c: '#a8552a' })
    p.disc(0.1, 2.3, 0.2, { c: '#e4e3dc' })
    p.rect(1.0, 2.3, 3.0, 2.47, { c: '#4b4640' })
    p.rect(1.0, 2.0, 2.4, 2.13, { c: '#8a8d8b' })
    p.blotch(60, box0, 1, E, 3.4, [0.1, 0.6], ['#6d665a', '#8d8f8c'], 0.16)
    for (let i = 0; i < 46; i++) {
      const z = lerp(box0, E, p.rand())
      p.streak([z, 3.24], [z, 3.0 - p.rand() * 1.5], 0.015 + p.rand() * 0.04, '#5b4a38', 0.3)
    }
    // Cab side.
    cabGlass(p, [
      [-E + 0.42, 1.72],
      [-E + 0.72, 2.52],
      [-E + 1.55, 2.52],
      [-E + 1.55, 1.72],
    ])
    p.path(
      [
        [-E + 0.58, 2.18],
        [-E + 0.72, 2.5],
        [-E + 1.53, 2.5],
        [-E + 1.53, 2.18],
      ],
      { c: '#3d5668', d: GLASS },
    )
    p.path(
      [
        [-E + 0.4, 1.68],
        [-E + 1.59, 1.68],
      ],
      { c: '#d0d5d8', w: 0.035, open: true, d: [0.75, 0.6, 0] },
    )
    p.path(
      [
        [-E + 0.1, 1.3],
        [-E + 1.94, 1.3],
      ],
      { c: '#20262a', w: 0.09, open: true },
    )
    seam(p, [
      [-E + 0.36, 0.98],
      [-E + 0.36, 1.68],
      [-E + 0.68, 2.6],
      [-E + 1.62, 2.6],
      [-E + 1.62, 0.98],
    ])
    p.rect(-E + 1.3, 1.5, -E + 1.54, 1.56, { c: '#17191a', d: [0.8, 1, 0] }, 0.02)
    mud(p, 1.4)
  })
  add('top', (p) => {
    p.rect(-9, -1, 9, 3, { c: '#fff', d: [0.5, 0.65, 1] })
    p.rect(box0 - 0.02, -1, 9, 3, { c: '#bdbeb9', d: [0.5, 1, 0] })
    for (let i = 0; i < 10; i++)
      p.path(
        [
          [lerp(box0, E, i / 9), 0],
          [lerp(box0, E, i / 9), 1.3],
        ],
        { c: '#92948f', w: 0.03, open: true, d: [0.7, 1, 0] },
      )
    p.blotch(50, -E, 0, E, 1.3, [0.1, 0.5], ['#5b5348', '#77716a'], 0.25)
  })
  add('front', (p) => {
    p.rect(-3, -1, 3, 5, { c: '#fff', d: [0.5, 0.65, 1] })
    p.rect(-3, 2.95, 3, 5, { c: '#bfc0bb', d: [0.5, 1, 0] })
    cabGlass(p, [
      [-1.0, 1.68],
      [-0.94, 2.5],
      [0.94, 2.5],
      [1.0, 1.68],
    ])
    p.path(
      [
        [-0.97, 2.14],
        [-0.93, 2.47],
        [0.93, 2.47],
        [0.97, 2.14],
      ],
      { c: '#3d5668', d: GLASS },
    )
    p.rect(-0.75, 1.72, -0.2, 2.1, { c: '#0c0f10', d: GLASS }, 0.08)
    p.rect(0.25, 1.72, 0.8, 2.1, { c: '#0c0f10', d: GLASS }, 0.08)
    for (const x of [-0.7, 0.1])
      p.path(
        [
          [x, 1.69],
          [x + 0.55, 1.82],
        ],
        { c: '#070808', w: 0.022, open: true },
      )
    p.rect(-0.82, 1.04, 0.82, 1.5, { c: '#cfd4d6', d: [0.8, 0.6, 0], w: 0.07 }, 0.06)
    p.rect(-0.82, 1.04, 0.82, 1.5, { c: '#101112', d: [0.25, 1, 0] }, 0.06)
    for (let i = 0; i < 5; i++)
      p.rect(-0.78, 1.08 + i * 0.085, 0.78, 1.115 + i * 0.085, { c: '#34383a', d: [0.8, 0.8, 0] })
    p.disc(0, 1.27, 0.09, { c: '#b9bcbd', d: [1, 0.5, 0] })
  })
  add('rear', (p) => {
    p.rect(-3, -1, 3, 5, { c: '#c4c5c0', d: [0.5, 1, 0] })
    p.rect(-1.2, 1.12, 1.2, 3.3, { c: '#77797a', w: 0.05, d: [0.75, 0.8, 0] })
    seam(
      p,
      [
        [0, 1.12],
        [0, 3.3],
      ],
      0.025,
    )
    for (const x of [-0.32, 0.32]) {
      p.path(
        [
          [x, 1.12],
          [x, 3.3],
        ],
        { c: '#8f9393', w: 0.04, open: true, d: [1, 0.6, 0] },
      )
      p.rect(x - 0.12, 1.75, x + 0.12, 1.83, { c: '#5b5e5f', d: [1, 0.7, 0] })
    }
    for (const q of [-1, 1])
      for (const y of [1.3, 2.0, 2.7, 3.15])
        p.rect(q * 0.95, y, q * 1.2, y + 0.06, { c: '#6b6e6f', d: [0.9, 0.7, 0] })
    // Reflective hazard strip along the sill of the doors.
    p.rect(-1.2, 0.93, 1.2, 1.09, { c: '#e8c12a', d: [0.55, 0.45, 0] })
    for (let x = -1.2; x < 1.15; x += 0.26)
      p.path(
        [
          [x, 0.93],
          [x + 0.13, 0.93],
          [x + 0.22, 1.09],
          [x + 0.09, 1.09],
        ],
        { c: '#b3231a' },
      )
    p.blotch(40, -1.2, 1, 1.2, 3.3, [0.1, 0.5], ['#5c5142'], 0.22)
    mud(p, 2, 0.4)
  })
  add('wheel', rimArt(3))
  const k = new Kit(sheet)
  const parts: Part[] = []
  const paint: Look = { rough: 0.42, metal: 0.1, tint: true, view: 'auto', crease: 32 }
  const R = 0.47
  const ids = axles(
    k,
    parts,
    [
      [-E + 1.28, false],
      [E - 1.95, true],
    ],
    R,
    1.03,
    0.27,
    0.29,
  )
  // The cab tips forward and buckles when the truck is wrecked.
  const cab = parts.push({ at: [0, 0.9, -E + 0.5], bend: [0.12, 0, 0.07] })
  k.add(rounded(-E + 0.08, -E + 1.98, 1.15, 0.92, 2.78, 0.12, 0.3), { ...paint, part: cab })
  k.add(
    loft([
      oval(-E + 0.75, 0, 2.74, 0.85, 0.05, 0.1, 5, 20),
      oval(-E + 1.2, 0, 2.76, 0.98, 0.3, 0.1, 5, 20),
      oval(-E + 1.95, 0, 2.76, 1.05, 0.56, 0.1, 5, 20),
    ]),
    { ...paint, view: undefined, part: cab },
  )
  k.add(box(2.36, 0.42, 0.28, 0.06), { c: '#2a2c2d', rough: 0.7, part: cab }, [0, 0.68, -E + 0.16])
  for (const q of [-1, 1]) {
    k.add(box(0.4, 0.2, 0.05, 0.03), { c: '#dfe5e7', rough: 0.12, lamp: 1, part: cab }, [
      q * 0.82,
      0.73,
      -E + 0.015,
    ])
    k.add(box(0.12, 0.14, 0.05, 0.02), { c: '#e6a42c', rough: 0.2, lamp: q > 0 ? 5 : 3, part: cab }, [
      q * 1.11,
      0.73,
      -E + 0.01,
    ])
    k.add(bare(0.48, 0.27, 0.02), { c: '#c6cbce', rough: 0.22, metal: 0.8, part: cab }, [
      q * 0.82,
      0.73,
      -E + 0.02,
    ])
    // Side repeaters on the doors, and the step below them.
    k.add(bare(0.02, 0.07, 0.16), { c: '#e6a42c', rough: 0.2, lamp: q > 0 ? 5 : 3, part: cab }, [
      q * 1.165,
      1.16,
      -E + 0.62,
    ])
    k.add(bare(0.14, 0.06, 0.4), { c: '#8f9497', rough: 0.45, metal: 0.6, part: cab }, [
      q * 1.14,
      0.6,
      -E + 0.56,
    ])
    k.add(box(0.12, 0.46, 0.18, 0.04), { c: '#17191a', rough: 0.6, part: cab }, [q * 1.38, 2.12, -E + 0.42])
    k.add(bare(0.1, 0.4, 0.01), { c: '#4e5a62', rough: 0.05, metal: 0.6, part: cab }, [
      q * 1.38,
      2.12,
      -E + 0.515,
    ])
    k.add(
      pipe(
        [
          [q * 1.12, 2.45, -E + 0.55],
          [q * 1.36, 2.42, -E + 0.45],
          [q * 1.36, 1.85, -E + 0.45],
          [q * 1.13, 1.8, -E + 0.5],
        ],
        0.014,
        5,
      ),
      { ...frame, part: cab },
    )
  }
  k.add(box(0.5, 0.12, 0.012, 0.003), { c: '#d8d8d0', rough: 0.5, part: cab }, [0, 0.6, -E + 0.012])
  k.add(bare(2.2, 0.045, 0.03), { c: '#c6cbce', rough: 0.22, metal: 0.8, part: cab }, [0, 0.875, -E + 0.03])
  // Sun visor over the screen, and the row of marker lamps over that.
  k.add(box(2.12, 0.075, 0.26, 0.02), { c: '#202427', rough: 0.4, metal: 0.3, part: cab }, [0, 2.6, -E + 0.3])
  for (const x of [-0.82, -0.2, 0, 0.2, 0.82])
    k.add(bare(0.1, 0.055, 0.07), { c: '#e6a42c', rough: 0.2, lamp: 1, part: cab }, [x, 2.66, -E + 0.2])
  mudguard(k, 1.03, -E + 1.28, R, 0.34, { c: '#1c1e1f', rough: 0.8 })
  mudguard(k, 0.89, E - 1.95, R, 0.62, { c: '#1c1e1f', rough: 0.8 })
  k.add(box(2.48, 2.44, E - box0, 0.04), { rough: 0.5, metal: 0.25, view: 'auto' }, [0, 2.12, (box0 + E) / 2])
  // A stripe in the fleet colour, bright rails and corner posts, and amber markers along the bottom.
  const alloy: Look = { c: '#b7bcbf', rough: 0.38, metal: 0.75, mirror: true }
  k.add(bare(0.012, 0.3, E - box0 - 0.14), { rough: 0.36, metal: 0.2, tint: true, mirror: true }, [
    1.243,
    1.3,
    (box0 + E) / 2,
  ])
  for (const y of [0.945, 3.315]) k.add(bare(0.04, 0.09, E - box0), alloy, [1.236, y, (box0 + E) / 2])
  for (const z of [box0 + 0.04, E - 0.035]) k.add(bare(0.075, 2.42, 0.075), alloy, [1.215, 2.12, z])
  for (const z of [box0 + 0.25, (box0 + E) / 2, E - 0.3])
    k.add(bare(0.025, 0.06, 0.13), { c: '#e6a42c', rough: 0.2, lamp: 1, mirror: true }, [1.262, 0.945, z])
  // Ladder frame, tank, air tanks, side guards, rear bumper and lamps.
  k.add(bare(0.09, 0.24, L - 0.9), { ...frame, mirror: true }, [0.42, 0.78, 0.3])
  k.add(
    turned(
      [
        [-0.5, 0.2],
        [-0.47, 0.25],
        [0.47, 0.25],
        [0.5, 0.2],
      ],
      16,
    ),
    { c: '#8e9293', rough: 0.4, metal: 0.7 },
    [0.9, 0.62, -0.7],
  )
  for (const z of [-1.0, -0.4])
    k.add(
      turned(
        [
          [-0.02, 0.258],
          [0.02, 0.258],
        ],
        16,
      ),
      frame,
      [0.9, 0.62, z],
    )
  k.add(box(0.4, 0.42, 0.75, 0.03), { c: '#2a2c2d', rough: 0.7 }, [-0.92, 0.62, -0.75])
  for (const y of [0.52, 0.76])
    k.add(bare(0.03, 0.09, 1.5), { c: '#9b9e9e', rough: 0.5, metal: 0.5, mirror: true }, [1.17, y, 0.6])
  k.add(box(2.3, 0.12, 0.1, 0.02), { c: '#9b9e9e', rough: 0.5, metal: 0.4 }, [0, 0.55, E - 0.1])
  for (const q of [-1, 1]) {
    k.add(box(0.4, 0.13, 0.05, 0.015), { c: '#96100c', rough: 0.25, lamp: 2 }, [q * 0.9, 0.72, E - 0.06])
    k.add(bare(0.15, 0.13, 0.05), { c: '#e6a42c', rough: 0.25, lamp: q > 0 ? 5 : 3 }, [
      q * 1.18,
      0.72,
      E - 0.06,
    ])
    k.add(bare(0.14, 0.13, 0.05), { c: '#8a0e0a', rough: 0.25, lamp: 2 }, [q * 0.62, 0.72, E - 0.06])
    k.add(bare(0.2, 0.05, 0.03), { c: '#8a0e0a', rough: 0.25, lamp: 2 }, [q * 1.0, 3.3, E - 0.01])
    k.add(
      plate(
        [
          [0, 0],
          [0, 0.5],
          [0.02, 0.5],
          [0.02, 0],
        ],
        0.55,
      ),
      { c: '#151515', rough: 0.95 },
      [q * 0.9, 0.2, E - 1.25],
    )
  }
  k.add(box(0.5, 0.12, 0.012, 0.003), { c: '#d8d8d0', rough: 0.5 }, [0, 0.72, E - 0.05])
  return {
    body: k.build(),
    skin: sheet.textures(),
    half: [1.27, 1.72, E],
    ground: true,
    road: true,
    parts,
    dirt: [0.13, 0.24, 1.2, 0.9],
    bump: 1,
    animate: signals(roll(R, ids, parts)),
  }
}

/** Angular armoured cab and three-axle carrier used by launcher and radar. */
function carrier(L: number) {
  const E = L / 2,
    H = 3.0
  const { sheet, add } = blueprint(L + 0.1, H, 1.38)
  const drab: Data = [0.5, 1, 1]
  const camo = (p: Pen, x0: number, y0: number, x1: number, y1: number) => {
    p.rect(-9, -2, 9, 5, { c: '#fff', d: drab })
    for (let i = 0; i < 16; i++) {
      const cx = lerp(x0, x1, p.rand()),
        cy = lerp(y0, y1, p.rand()),
        r = 0.35 + p.rand() * 0.7
      const pts: P2[] = Array.from({ length: 22 }, (_, q) => {
        const a = (q / 22) * 6.283
        const w = r * (1 + 0.3 * Math.sin(a * 3 + i) + 0.16 * Math.sin(a * 5 + i * 2))
        return [cx + Math.cos(a) * w * 1.3, cy + Math.sin(a) * w * 0.7]
      })
      p.path(pts, { c: ['#5d5b52', '#8f8a78', '#4a4a45'][i % 3] })
    }
    p.blotch(90, x0, y0, x1, y1, [0.05, 0.4], ['#ffffff', '#1c1a16', '#6d5b44'], 0.14)
  }
  add('left', (p) => {
    camo(p, -E, 0, E, 3)
    cabGlass(p, [
      [-E + 0.72, 1.95],
      [-E + 0.92, 2.42],
      [-E + 1.62, 2.42],
      [-E + 1.62, 1.95],
    ])
    seam(
      p,
      [
        [-E + 0.62, 1.1],
        [-E + 0.62, 1.9],
        [-E + 0.88, 2.5],
        [-E + 1.7, 2.5],
        [-E + 1.7, 1.1],
        [-E + 0.62, 1.1],
      ],
      0.025,
    )
    p.rivets([-E + 0.7, 1.16], [-E + 1.62, 1.16], 0.13, 0.016)
    p.rect(-E + 1.4, 1.62, -E + 1.62, 1.7, { c: '#26251f', d: [0.85, 1, 0] })
    p.rival(-E + 1.05, 1.5, 0.15)
    for (let i = 0; i < 5; i++) {
      const z = -E + 2.6 + i * 1.25
      p.hatch(z, 1.02, z + 1.12, 1.42, 0.03, 0.16, 0.02)
      p.rect(z + 0.48, 1.32, z + 0.64, 1.37, { c: '#1a1a17', d: [0.9, 1, 0] })
    }
    for (let i = 0; i < 40; i++) {
      const z = lerp(-E, E, p.rand())
      p.streak([z, 1.45], [z, 1.1 - p.rand() * 0.3], 0.03, '#4b2f1c', 0.4)
    }
    mud(p, 1.7, 0.75)
  })
  add('top', (p) => {
    camo(p, -E, 0, E, 1.4)
    for (let i = 0; i < 6; i++)
      seam(
        p,
        [
          [-E + 2.4 + i * 1.3, 0],
          [-E + 2.4 + i * 1.3, 1.4],
        ],
        0.025,
      )
    p.disc(-E + 1.6, 0.5, 0.32, { c: '#11110f', w: 0.03, d: [0.2, 1, 1] })
    p.blotch(40, -E + 2.2, 0, E, 1.3, [0.1, 0.5], ['#6d5b44', '#22201c'], 0.25)
  })
  const ends = (front: boolean) => (p: Pen) => {
    camo(p, -1.4, 0, 1.4, 3)
    if (front) {
      for (const q of [-1, 1])
        cabGlass(p, [
          [q * 0.06, 1.95],
          [q * 0.06, 2.42],
          [q * 0.98, 2.42],
          [q * 1.06, 1.95],
        ])
      p.rect(-0.62, 1.2, 0.62, 1.72, { c: '#131310', d: [0.2, 1, 0] })
      for (let i = 0; i < 9; i++)
        p.path(
          [
            [-0.56 + i * 0.14, 1.22],
            [-0.56 + i * 0.14, 1.7],
          ],
          { c: '#6a675a', w: 0.05, open: true, d: [0.9, 1, 1] },
        )
      p.rival(0, 1.84, 0.075)
    } else p.hatch(-0.9, 1.05, 0.9, 1.42, 0.03, 0.15, 0.02)
    mud(p, 1.6, 0.7)
  }
  add('front', ends(true))
  add('rear', ends(false))
  add('wheel', (p) => {
    p.rect(-0.5, -0.5, 0.5, 0.5, { c: '#4a493f', d: [0.5, 1, 0] })
    p.disc(0, 0, 0.4, { c: '#3a392f', d: [0.25, 1, 0] })
    for (let i = 0; i < 6; i++)
      p.disc(Math.cos((i / 6) * 6.283) * 0.31, Math.sin((i / 6) * 6.283) * 0.31, 0.05, {
        c: '#0c0c0a',
        d: [0.05, 1, 0],
      })
    p.disc(0, 0, 0.2, { c: '#55534a', d: [0.8, 1, 0] })
    for (let i = 0; i < 8; i++)
      p.disc(Math.cos((i / 8) * 6.283) * 0.15, Math.sin((i / 8) * 6.283) * 0.15, 0.02, {
        c: '#8d8c84',
        d: [1, 0.7, 0],
      })
    p.blotch(16, -0.5, -0.5, 0.5, 0.5, [0.1, 0.3], ['#6b5a44'], 0.4)
  })
  const k = new Kit(sheet)
  const parts: Part[] = []
  const paint: Look = { rough: 0.78, tint: true, view: 'auto', crease: 26 }
  const solid: Look = { rough: 0.78, tint: true }
  const R = 0.6
  const ids = axles(
    k,
    parts,
    [
      [-E + 1.35, false],
      [E - 2.75, false],
      [E - 1.3, false],
    ],
    R,
    1.06,
    0.4,
    0.33,
  )
  const cab = parts.push({ at: [0, 1, -E + 0.6], bend: [0.1, 0, -0.08] })
  // Faceted cab: an eight-sided section, sloped glass and a sloped nose.
  const side: P2[] = [
    [0.1, 1.02],
    [0.0, 1.35],
    [0.12, 1.82],
    [0.38, 1.95],
    [0.72, 2.52],
    [0.95, 2.62],
    [2.0, 2.62],
    [2.05, 1.02],
  ]
  const cabShape = (x: number, inset: number): P3[] =>
    side.map(([z, y]) => [x, lerp(y, 1.8, inset), -E + lerp(z, 1.1, inset)])
  k.add(
    loft(
      [cabShape(-1.22, 0.05), cabShape(-1.17, 0), cabShape(1.17, 0), cabShape(1.22, 0.05)].map((r) =>
        r.map(([x, y, z]): P3 => [x * (y > 1.9 ? lerp(1, 0.88, (y - 1.9) / 0.72) : 1), y, z]),
      ),
    ),
    { ...paint, part: cab },
  )
  k.add(box(2.5, 0.42, 0.34, 0.05), { ...solid, part: cab }, [0, 0.86, -E + 0.12])
  k.add(
    turned(
      [
        [-0.09, 0.09],
        [0.09, 0.09],
      ],
      12,
    ),
    { ...frame, part: cab },
    [0, 0.86, -E - 0.07],
    [0, Math.PI / 2, 0],
  )
  for (const q of [-1, 1]) {
    k.add(
      turned(
        [
          [-0.03, 0.02],
          [-0.025, 0.09],
          [0.06, 0.1],
        ],
        14,
      ),
      { c: '#dfe5e7', rough: 0.1, lamp: 1, part: cab },
      [q * 0.92, 1.18, -E - 0.02],
    )
    k.add(
      pipe(
        [
          [q * 0.78, 1.04, -E - 0.02],
          [q * 0.78, 1.33, -E - 0.09],
          [q * 1.06, 1.33, -E - 0.09],
          [q * 1.06, 1.04, -E - 0.02],
        ],
        0.014,
        5,
      ),
      { ...solid, part: cab },
    )
    k.add(box(0.1, 0.38, 0.16, 0.03), { ...frame, part: cab }, [q * 1.38, 2.05, -E + 0.55])
    k.add(rod([q * 1.12, 2.1, -E + 0.7], [q * 1.36, 2.1, -E + 0.55], 0.015, 5), { ...frame, part: cab })
    k.add(rod([q * 0.9, 2.55, -E + 1.9], [q * 0.92, 4.1, -E + 2.15], 0.012, 4, 0.004), { ...frame, part: cab })
    for (const y of [0.55, 0.85]) k.add(box(0.36, 0.04, 0.14, 0.01), { ...frame }, [q * 1.12, y, -E + 2.06])
  }
  k.add(
    turned(
      [
        [-0.09, 0.3],
        [0.05, 0.32],
        [0.09, 0.26],
      ],
      18,
    ),
    { ...solid, part: cab },
    [0.45, 2.66, -E + 1.55],
    [-Math.PI / 2, 0, 0],
  )
  // Spare wheel, exhaust stack, deck and stowage bins.
  k.add(
    turned(
      [
        [-0.18, 0.34],
        [-0.17, 0.52],
        [-0.1, 0.58],
        [0.1, 0.58],
        [0.17, 0.52],
        [0.18, 0.34],
      ],
      18,
    ),
    { c: '#1a1a1a', rough: 0.93 },
    [0.45, 1.95, -E + 2.28],
  )
  k.add(
    pipe(
      [
        [-0.95, 1.2, -E + 2.2],
        [-0.95, 2.75, -E + 2.2],
        [-0.95, 2.95, -E + 2.32],
      ],
      0.07,
      9,
    ),
    { c: '#4a3a2c', rough: 0.7, metal: 0.5 },
  )
  k.add(box(2.6, 0.5, L - 2.75, 0.04), paint, [0, 1.25, 1.22])
  k.add(bare(0.12, 0.34, L - 1), { ...frame, mirror: true }, [0.45, 0.88, 0.2])
  for (const z of [-E + 1.35, E - 2.75, E - 1.3])
    mudguard(k, 1.08, z, R, 0.46, z < 0 ? { ...solid } : { ...frame })
  for (const z of [-0.95, 0.2]) k.add(box(0.42, 0.45, 0.95, 0.04), { ...solid, mirror: true }, [1.05, 0.76, z])
  k.add(
    turned(
      [
        [-0.04, 0.06],
        [0.04, 0.06],
      ],
      10,
    ),
    { c: '#26251f', rough: 0.5, metal: 0.5 },
    [1.28, 0.82, -0.6],
    [0, Math.PI / 2, 0],
  )
  for (const q of [-1, 1]) {
    k.add(box(0.26, 0.12, 0.05, 0.02), { c: '#a4120e', rough: 0.25, lamp: 2 }, [q * 1.08, 1.12, E - 0.02])
    // Levelling jacks with pads.
    for (const z of [-E + 2.45, E - 0.42]) {
      k.add(box(0.3, 0.16, 0.18, 0.02), solid, [q * 1.32, 1.05, z])
      k.add(rod([q * 1.44, 1.2, z], [q * 1.44, 0.52, z], 0.065, 9), solid)
      k.add(rod([q * 1.44, 0.55, z], [q * 1.44, 0.06, z], 0.042, 9), { c: '#b2b4b2', rough: 0.25, metal: 0.85 })
      k.add(
        turned(
          [
            [0, 0.19],
            [0.05, 0.19],
            [0.09, 0.08],
          ],
          12,
        ),
        frame,
        [q * 1.44, 0.0, z],
        [-Math.PI / 2, 0, 0],
      )
    }
  }
  return { sheet, k, parts, ids, paint, solid, E, R }
}
export const turretPoint = { at: [0, 1.62, 2.55] as P3, raise: 0.92, length: 5.1 }

export function launcher(): Style {
  const { sheet, k, parts, ids, solid, E, R } = carrier(9.6)
  k.add(box(1.0, 0.62, 0.7, 0.05), { ...solid }, [0, 1.8, -E + 3.15])
  k.add(
    turned(
      [
        [0, 0.8],
        [0.12, 0.8],
        [0.16, 0.72],
      ],
      24,
    ),
    { c: '#24251f', rough: 0.6, metal: 0.4 },
    [0, 1.48, 2.55],
    [-Math.PI / 2, 0, 0],
  )
  // Turret is its own object: turn it with object.rotation.y.
  const t = new Kit(sheet)
  const up = turretPoint.raise,
    len = turretPoint.length
  t.add(
    turned(
      [
        [0, 0.72],
        [0.18, 0.7],
        [0.22, 0.6],
      ],
      24,
    ),
    solid,
    [0, 0, 0],
    [-Math.PI / 2, 0, 0],
  )
  for (const q of [-1, 1])
    t.add(
      plate(
        [
          [-0.55, 0.15],
          [-0.25, 0.95],
          [0.25, 0.95],
          [0.5, 0.15],
        ],
        0.09,
        0.02,
      ),
      solid,
      [q * 0.92, 0, 0],
    )
  t.add(rod([-1.0, 0.75, 0], [1.0, 0.75, 0], 0.1, 10), { c: '#8b8d88', rough: 0.35, metal: 0.8 })
  const lay = (g: T.BufferGeometry, look: Look, at: P3) =>
    t.add(g.translate(...at).rotateX(up), look, [0, 0.75, 0])
  for (const x of [-0.4, 0.4])
    for (const y of [0.12, 0.9]) {
      const c = 0.35
      const ring = (z: number, r: number): P3[] => oval(z, x, y + 0.2, r, r, r, 6, 24)
      lay(
        loft([
          ring(-len, c),
          ring(-len + 0.02, c + 0.035),
          ring(-len + 0.16, c + 0.035),
          ring(-len + 0.18, c),
          ring(1.05, c),
          ring(1.07, c + 0.03),
          ring(1.2, c + 0.03),
          ring(1.22, c * 0.9),
        ]),
        { ...solid, crease: 30 },
        [0, 0, 0],
      )
      for (const z of [-4.0, -2.9, -1.8, -0.7, 0.3])
        lay(
          loft([
            ring(z - 0.05, c + 0.02),
            ring(z - 0.035, c + 0.04),
            ring(z + 0.035, c + 0.04),
            ring(z + 0.05, c + 0.02),
          ]),
          { ...solid, crease: 30 },
          [0, 0, 0],
        )
      lay(
        turned(
          [
            [-0.05, 0.02],
            [-0.03, 0.2],
            [0, 0.3],
          ],
          20,
        ),
        { c: '#8c8a7d', rough: 0.7 },
        [x, y + 0.2, -len],
      )
      lay(bare(0.02, 0.1, 0.5), { c: '#c08a1f', rough: 0.7 }, [
        x + (x > 0 ? c + 0.002 : -c - 0.002),
        y + 0.2,
        -3.4,
      ])
      lay(
        pipe(
          [
            [x, y + 0.2 - c, 0.9],
            [x, y + 0.2 - c - 0.09, 0.7],
            [x * 0.5, y - 0.2, 0.2],
          ],
          0.03,
          6,
          true,
        ),
        { c: '#161616', rough: 0.8 },
        [0, 0, 0],
      )
    }
  lay(box(1.5, 0.12, 5.2, 0.02), { c: '#3a3a31', rough: 0.7 }, [0, -0.13, -1.9])
  for (const q of [-1, 1])
    t.add(rod([q * 0.5, 0.2, -0.5], [q * 0.5, 0.75 + Math.sin(up) * 1.9, -Math.cos(up) * 1.9 + 0.1], 0.06, 9), {
      c: '#b2b4b2',
      rough: 0.25,
      metal: 0.85,
    })
  for (const q of [-1, 1])
    t.add(rod([q * 0.5, 0.2, -0.5], [q * 0.5, 0.2 + 0.55 * 1.4, -0.5 - 0.17 * 1.0], 0.095, 9), solid)
  return {
    body: k.build(),
    skin: sheet.textures(),
    half: [1.5, 3.3, E],
    ground: true,
    parts,
    pieces: [{ name: 'turret', geometry: t.build(), at: turretPoint.at }],
    tint: '#74785c',
    dirt: [0.22, 1.1, 1.1, 0.85],
    bump: 1.2,
    animate: roll(R, ids, parts),
  }
}
export function radar(): Style {
  const { sheet, k, parts, ids, paint, solid, E, R } = carrier(9.6)
  const drive = roll(R, ids, parts)
  k.add(box(2.5, 1.35, 3.0, 0.06), { ...paint, view: undefined }, [0, 2.12, -0.55])
  for (let i = 0; i < 5; i++)
    k.add(box(0.04, 1.2, 0.07, 0.01), { ...solid, mirror: true }, [1.265, 2.12, -1.9 + i * 0.68])
  k.add(box(0.03, 1.05, 0.75, 0.01), { c: '#77745f', rough: 0.8 }, [-1.275, 2.05, 0.35])
  for (const z of [-1.5, -0.6]) k.add(box(0.8, 0.26, 0.6, 0.03), { ...frame }, [0.5, 2.9, z])
  for (const z of [-1.5, -0.6])
    k.add(
      turned(
        [
          [0, 0.22],
          [0.02, 0.22],
        ],
        16,
      ),
      { c: '#0a0a0a', rough: 0.9 },
      [0.5, 3.03, z],
      [-Math.PI / 2, 0, 0],
    )
  // Telescopic mast on a lattice base.
  for (const [x, z] of [
    [-1, 0],
    [1, 0],
    [0, 1.1],
  ] as P2[])
    k.add(rod([x * 0.8, 1.5, 2.2 + z], [0, 3.1, 2.4], 0.05, 7), solid)
  k.add(rod([0, 1.5, 2.4], [0, 3.3, 2.4], 0.21, 14), solid)
  k.add(rod([0, 3.2, 2.4], [0, 4.35, 2.4], 0.15, 14), { c: '#8f918b', rough: 0.35, metal: 0.7 })
  k.add(
    turned(
      [
        [0, 0.25],
        [0.2, 0.27],
        [0.25, 0.2],
      ],
      16,
    ),
    frame,
    [0, 4.25, 2.4],
    [-Math.PI / 2, 0, 0],
  )
  const d = new Kit(sheet)
  d.add(box(0.5, 0.34, 0.55, 0.05), solid, [0, 0.18, 0.12])
  // Curved reflector: an oval cut from a paraboloid with a rolled rim and back ribs.
  const f = (x: number, y: number) => -(x * x) * 0.13 - y * y * 0.17
  const cx = 2.25,
    cy = 1.02
  const skin = (q: number) =>
    loft(
      [0.001, 0.25, 0.5, 0.75, 1].map((r) =>
        Array.from({ length: 36 }, (_, i): P3 => {
          const a = (i / 36) * 6.2831853
          const x = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.8 * cx * r,
            y = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.8 * cy * r
          return [x, y + 1.4, f(x, y) + 0.05 + q]
        }),
      ),
      { capA: false, capB: false, keep: true },
    )
  d.add(skin(0), { ...solid, c: '#d9d8cf', rough: 0.6 })
  d.add(skin(0.035), { ...solid, c: '#8f8f88' })
  d.add(
    pipe(
      Array.from({ length: 37 }, (_, i): P3 => {
        const a = (i / 36) * 6.2831853
        const x = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.8 * cx,
          y = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.8 * cy
        return [x, y + 1.4, f(x, y) + 0.065]
      }),
      0.035,
      6,
    ),
    solid,
  )
  for (const x of [-1.7, -1.05, -0.35, 0.35, 1.05, 1.7]) {
    const h = cy * (1 - Math.abs(x / cx) ** 2.5) ** 0.4 * 0.95
    d.add(
      pipe(
        steps(-h, h, 6).map((y): P3 => [x, y + 1.4, f(x, y) + 0.12]),
        0.03,
        4,
      ),
      solid,
    )
  }
  for (const y of [-0.45, 0.45])
    d.add(
      pipe(
        steps(-1.95, 1.95, 8).map((x): P3 => [x, y + 1.4, f(x, y) + 0.15]),
        0.035,
        4,
      ),
      solid,
    )
  for (const q of [-1, 1]) d.add(rod([q * 0.3, 0.3, 0.3], [q * 0.5, 1.0, 0.12], 0.045, 7), solid)
  for (const [x, y] of [
    [-0.9, 0.4],
    [0.9, 0.4],
    [0, 2.35],
  ] as P2[])
    d.add(rod([x, y, f(x, y - 1.4) + 0.05], [0, 1.4, -1.55], 0.022, 5), frame)
  d.add(box(0.3, 0.24, 0.35, 0.04), { c: '#33342d', rough: 0.6 }, [0, 1.4, -1.6])
  d.add(box(2.6, 0.2, 0.1, 0.03), { c: '#a5a59b', rough: 0.6 }, [0, 2.58, 0.05])
  return {
    body: k.build(),
    skin: sheet.textures(),
    half: [2.3, 3.6, E],
    ground: true,
    parts,
    pieces: [{ name: 'dish', geometry: d.build(), at: [0, 4.5, 2.4], lose: 0.97 }],
    tint: '#74785c',
    dirt: [0.22, 1.1, 1.1, 0.85],
    bump: 1.2,
    animate(rig, dt, s) {
      drive(rig, dt, s)
      const dish = rig.piece.dish
      if (s.damage < 0.6) dish.rotation.y = (dish.rotation.y + dt * 1.1) % 6.2831853
      dish.rotation.z = s.damage > 0.7 ? 0.35 : 0
      dish.rotation.x = s.damage > 0.7 ? 0.3 : 0
    },
  }
}
