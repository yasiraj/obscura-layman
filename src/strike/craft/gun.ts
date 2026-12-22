/** Emplaced twin-barrel anti-aircraft gun inside a sandbag ring. Invented design. */
import { random } from '../util'
import { Kit, box, loft, oval, pipe, plate, rod, steps, turned, type Look } from './kit'
import type { Style } from './rig'
import { Sheet, type P3 } from './sheet'

export const gunPoints = {
  trunnion: [0, 1.2, 0] as P3,
  muzzles: [
    [-0.17, 0.05, -2.62],
    [0.17, 0.05, -2.62],
  ] as P3[],
}
export function gun(): Style {
  const sheet = new Sheet(64, 64, 1)
  const paint: Look = { rough: 0.72, metal: 0.1, tint: true }
  const steel: Look = { c: '#3a3c3d', rough: 0.42, metal: 0.75 }
  const dark: Look = { c: '#1b1c1b', rough: 0.75 }
  const k = new Kit(sheet)
  const rand = random(5)
  // Two and a half courses of slumped bags, open at the rear for the crew.
  for (let layer = 0; layer < 3; layer++) {
    const n = 21
    for (let i = 0; i < n; i++) {
      const a = ((i + (layer % 2) * 0.5) / n) * Math.PI * 2
      if (Math.abs(Math.atan2(Math.sin(a - Math.PI), Math.cos(a - Math.PI))) < 0.34 + layer * 0.08) continue
      if (layer === 2 && rand() < 0.22) continue
      const R = 1.86 - layer * 0.05 + (rand() - 0.5) * 0.06
      const l = 0.29 + rand() * 0.03
      const bag = loft([
        oval(-l, 0, 0, 0.09, 0.03, 0.035, 2.4, 10),
        oval(-l * 0.82, 0, 0, 0.17, 0.085, 0.08, 2.5, 10),
        oval(0, 0, 0, 0.2, 0.105, 0.085, 2.6, 10),
        oval(l * 0.82, 0, 0, 0.17, 0.085, 0.08, 2.5, 10),
        oval(l, 0, 0, 0.09, 0.03, 0.035, 2.4, 10),
      ])
      k.add(
        bag,
        { c: ['#8d7f63', '#9b8c6e', '#7d7158', '#877a62'][Math.floor(rand() * 4)], rough: 0.97, crease: 60 },
        [Math.sin(a) * R, 0.085 + layer * 0.165, -Math.cos(a) * R],
        [(rand() - 0.5) * 0.08, -a + Math.PI / 2 + (rand() - 0.5) * 0.12, (rand() - 0.5) * 0.14],
      )
    }
  }
  // Trodden earth pad and three spread trails with pads.
  k.add(
    turned(
      [
        [0, 1.72],
        [0.025, 1.6],
        [0.035, 0.01],
      ],
      26,
    ),
    { c: '#6d6250', rough: 1 },
    [0, 0, 0],
    [-Math.PI / 2, 0, 0],
  )
  for (const a of [0, 2.094, 4.189]) {
    const s = Math.sin(a),
      c = -Math.cos(a)
    k.add(rod([s * 0.15, 0.34, c * 0.15], [s * 1.25, 0.12, c * 1.25], 0.07, 8, 0.05), paint)
    k.add(
      turned(
        [
          [0, 0.17],
          [0.05, 0.17],
          [0.09, 0.07],
        ],
        12,
      ),
      dark,
      [s * 1.25, 0.035, c * 1.25],
      [-Math.PI / 2, 0, 0],
    )
  }
  k.add(
    turned(
      [
        [0.05, 0.42],
        [0.16, 0.42],
        [0.3, 0.26],
        [0.5, 0.24],
        [0.52, 0.33],
        [0.6, 0.33],
      ],
      20,
    ),
    paint,
    [0, 0, 0],
    [-Math.PI / 2, 0, 0],
  )
  // Ready ammunition and spent cases.
  for (const [x, z, r] of [
    [1.15, 0.7, 0.4],
    [1.2, 0.25, 0.2],
    [-1.2, 0.55, -0.3],
  ]) {
    k.add(box(0.28, 0.22, 0.46, 0.015), { c: '#4d5139', rough: 0.75 }, [x, 0.14, z], [0, r, 0])
    k.add(box(0.29, 0.03, 0.06, 0.005), dark, [x, 0.2, z - 0.1], [0, r, 0])
  }
  for (let i = 0; i < 16; i++) {
    const a = rand() * 6.28,
      R = 0.6 + rand() * 0.7
    k.add(
      turned(
        [
          [-0.07, 0.016],
          [0.05, 0.016],
          [0.07, 0.011],
        ],
        6,
      ),
      { c: '#a3812f', rough: 0.35, metal: 0.8 },
      [Math.sin(a) * R, 0.052, Math.cos(a) * R],
      [0, rand() * 6, 0],
    )
  }

  // Rotating carriage: cheeks, layer's seat, footplate, hand wheels, split shield.
  const m = new Kit(sheet)
  m.add(
    turned(
      [
        [0, 0.34],
        [0.07, 0.34],
        [0.09, 0.28],
      ],
      20,
    ),
    steel,
    [0, 0.6, 0],
    [-Math.PI / 2, 0, 0],
  )
  m.add(box(0.72, 0.09, 0.9, 0.02), paint, [0, 0.72, 0.1])
  for (const q of [-1, 1]) {
    m.add(
      plate(
        [
          [-0.28, 0],
          [-0.12, 0.62],
          [0.14, 0.62],
          [0.34, 0],
        ],
        0.05,
        0.012,
      ),
      paint,
      [q * 0.33, 0.74, 0],
    )
    m.add(
      turned(
        [
          [-0.04, 0.1],
          [0.04, 0.1],
        ],
        14,
      ),
      steel,
      [q * 0.37, 1.2, 0],
      [0, Math.PI / 2, 0],
    )
    // Shield halves lean back and leave a slot for the barrels.
    const shield = loft(
      [
        [0.27, 0],
        [0.98, 0.16],
      ].map(([x, z]) =>
        [
          [1.75, 0.08],
          [1.78, 0.1],
          [0.72, -0.12],
          [0.75, -0.14],
        ].map(([y, d]): P3 => [
          q * (y > 1.7 && x > 0.5 ? x * 0.86 : x),
          y > 1.7 && x > 0.5 ? y - 0.14 : y,
          -0.62 + z + d,
        ]),
      ),
    )
    m.add(shield, { ...paint, crease: 20 })
    m.add(rod([q * 0.6, 1.3, -0.52], [q * 0.35, 0.9, -0.05], 0.022, 6), paint)
  }
  m.add(
    pipe(
      [
        [-0.4, 0.74, 0.45],
        [-0.45, 0.62, 0.85],
        [-0.45, 0.78, 1.02],
      ],
      0.03,
      7,
      true,
    ),
    paint,
  )
  m.add(box(0.36, 0.06, 0.34, 0.025), { c: '#2b2a25', rough: 0.85 }, [-0.45, 0.83, 1.02])
  m.add(box(0.36, 0.3, 0.05, 0.02), { c: '#2b2a25', rough: 0.85 }, [-0.45, 1.05, 1.2], [0.15, 0, 0])
  m.add(
    pipe(
      [
        [0.35, 0.72, 0.4],
        [0.0, 0.5, 0.85],
        [-0.75, 0.5, 0.85],
        [-0.75, 0.55, 0.5],
      ],
      0.022,
      6,
    ),
    paint,
  )
  for (const [x, z] of [
    [-0.62, 0.38],
    [-0.3, 0.52],
  ]) {
    m.add(
      pipe(
        steps(0, Math.PI * 2, 12).map((a): P3 => [x, 1.12 + Math.cos(a) * 0.11, z + Math.sin(a) * 0.11]),
        0.011,
        5,
      ),
      steel,
    )
    m.add(rod([x - 0.02, 1.12, z], [x + 0.3, 1.12, z], 0.016, 6), steel)
    m.add(rod([x, 1.22, z], [x - 0.09, 1.22, z], 0.014, 6), dark)
  }

  // Elevating mass, built about its trunnion with the bore along -Z.
  const b = new Kit(sheet)
  b.add(box(0.5, 0.24, 0.78, 0.03), paint, [0, 0.03, 0.12])
  b.add(rod([-0.36, 0, 0], [0.36, 0, 0], 0.05, 10), steel)
  for (const q of [-1, 1]) {
    const x = q * 0.17
    b.add(
      turned(
        [
          [-0.62, 0.05],
          [-0.6, 0.075],
          [-0.25, 0.08],
          [-0.23, 0.095],
          [0, 0.095],
        ],
        14,
      ),
      steel,
      [x, 0.05, 0],
    )
    b.add(
      turned(
        [
          [-2.3, 0.028],
          [-1.7, 0.032],
          [-0.62, 0.044],
        ],
        12,
      ),
      steel,
      [x, 0.05, 0],
    )
    // Slotted flash hider, open at the end.
    b.add(
      turned(
        [
          [-2.62, 0.034],
          [-2.62, 0.052],
          [-2.36, 0.044],
          [-2.3, 0.028],
        ],
        14,
      ),
      { ...steel, c: '#232424' },
      [x, 0.05, 0],
    )
    b.add(
      turned(
        [
          [-2.623, 0.001],
          [-2.622, 0.034],
        ],
        12,
      ),
      { c: '#050505', rough: 1 },
      [x, 0.05, 0],
    )
    for (let i = 0; i < 7; i++)
      b.add(
        turned(
          [
            [-0.02, 0.05],
            [0.01, 0.05],
          ],
          10,
        ),
        dark,
        [x, 0.05, -0.75 - i * 0.075],
      )
    // Recoil cylinder beneath, drum magazine outboard.
    b.add(rod([x, -0.07, 0], [x, -0.07, -0.95], 0.028, 8), { c: '#9b9d9b', rough: 0.3, metal: 0.8 })
    b.add(
      turned(
        [
          [-0.13, 0.17],
          [-0.12, 0.19],
          [0.12, 0.19],
          [0.13, 0.17],
        ],
        18,
      ),
      paint,
      [q * 0.36, 0.2, 0.05],
    )
    b.add(
      turned(
        [
          [-0.133, 0.05],
          [-0.13, 0.15],
        ],
        14,
      ),
      dark,
      [q * 0.36, 0.2, 0.05],
    )
  }
  // Ring sight and a small optical box.
  b.add(rod([-0.42, 0.1, -0.1], [-0.42, 0.42, -0.1], 0.014, 6), steel)
  for (const r of [0.05, 0.11])
    b.add(
      pipe(
        steps(0, Math.PI * 2, 14).map((a): P3 => [-0.42 + Math.cos(a) * r, 0.42 + Math.sin(a) * r, -0.32]),
        0.005,
        4,
      ),
      dark,
    )
  b.add(rod([-0.42, 0.42, -0.34], [-0.42, 0.42, 0.16], 0.008, 5), dark)
  b.add(box(0.12, 0.12, 0.2, 0.02), { c: '#2c2e2b', rough: 0.6 }, [-0.42, 0.42, 0.2])
  // Amber triangle on the breech cover.
  b.add(
    pipe(
      [
        [-0.07, 0.158, 0.36],
        [0, 0.158, 0.22],
        [0.07, 0.158, 0.36],
        [-0.07, 0.158, 0.36],
      ],
      0.007,
      4,
    ),
    { c: '#d98a1c', rough: 0.6 },
  )
  return {
    body: k.build(),
    skin: sheet.textures(),
    half: [2.05, 1.0, 2.3],
    pieces: [
      { name: 'mount', geometry: m.build(), at: [0, 0, 0] },
      { name: 'barrels', geometry: b.build(), at: gunPoints.trunnion },
    ],
    tint: '#676a4f',
    dirt: [0.3, 0.7, 3, 0.8],
    animate(rig, dt, s) {
      const ease = 1 - Math.exp(-dt * 14)
      const c = rig.clock
      const turn = (s.roll ?? 0) - c[0]
      c[0] += Math.atan2(Math.sin(turn), Math.cos(turn)) * ease
      c[1] +=
        (Math.min(1.4, Math.max(s.damage > 0.7 ? -0.25 : 0, s.damage > 0.7 ? -0.25 : (s.pitch ?? 0.35))) -
          c[1]) *
        ease
      // Traverse follows the heading convention: positive is clockwise from above.
      const { mount, barrels } = rig.piece
      mount.rotation.y = -c[0]
      barrels.rotation.order = 'YXZ'
      barrels.rotation.set(c[1], -c[0], 0)
      mount.rotation.z = s.damage > 0.7 ? 0.12 : 0
    },
  }
}
