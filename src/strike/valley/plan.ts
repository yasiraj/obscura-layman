/** Where everything in Tarn Valley stands, and the ground shaped to carry it. */
import { COAST, DECK, FLOOR, RAIL, carve, centreLine, curve, makeLand, natural, river, type Way } from './land'

export type Pad = { x: number; z: number; r: number; y: number }
/** centre, half sizes */
export const PLACES = {
  factory: { x: -560, z: -540 },
  bridge: { x: river(RAIL), z: RAIL },
  hangars: { x: 830, z: -330 },
  depot: { x: -760, z: 190 },
  control: { x: 520, z: -300 },
  village: { x: -960, z: 1060 },
}
export const RUNWAY = { x: 900, z: -130, half: 470, wide: 21 }
/** Half length of the gap that the rail bridge spans */
export const SPAN = 93

export function valleyPlan() {
  const rim = (z: number, off: number, r: number): Pad => {
    // The highest shoulder near the wished place, so the crew can see over the rim.
    let best = -1,
      bx = 0,
      bz = z
    for (let d = 210; d <= 420; d += 30)
      for (const o of [-90, 0, 90]) {
        const x = river(z + o) + Math.sign(off) * d,
          h = natural(x, z + o)
        if (h > best) ((best = h), (bx = x), (bz = z + o))
      }
    return { x: bx, z: bz, r, y: best - 2 }
  }
  const pad = (x: number, z: number, r: number): Pad => ({ x, z, r, y: Math.max(FLOOR - 4, natural(x, z)) })
  const launchers = [rim(8700, -1, 22), rim(4300, 1, 22), pad(1240, -390, 20)]
  const radars = [rim(6500, 1, 17), rim(2900, -1, 17)]
  const guns = [pad(-330, -300, 11), pad(-120, 640, 11), pad(560, 60, 11), pad(300, 420, 11)]

  const rivalRoad = curve([
    [-1720, -60],
    [-1350, 60],
    [-1000, 60],
    [-700, 40],
    [-470, -110],
    [-430, -330],
    [-250, -470],
    [-120, -700],
    [-90, -1000],
    [40, -1400],
    [30, -1850],
  ])
  const villageRoad = curve([
    [-1760, 1420],
    [-1400, 1180],
    [-1120, 1090],
    [-960, 1105],
    [-760, 1160],
    [-520, 1300],
    [-390, 1600],
    [-430, 1950],
  ])
  const fieldRoad = curve([
    [1500, 160],
    [1180, 130],
    [800, 90],
    [540, -60],
    [500, -250],
    [600, -275],
  ])
  const yardRoad = curve([
    [-700, 40],
    [-780, 100],
    [-760, 160],
  ])
  const lane = curve([
    [-960, 1105],
    [-985, 960],
    [-1090, 860],
    [-1250, 780],
  ])
  const level = (p: [number, number][], from = 9): [number, number, number][] => {
    const y = p.map(([x, z]) => Math.max(from, natural(x, z)))
    for (let n = 0; n < 6; n++)
      for (let i = 1; i + 1 < y.length; i++) y[i] = (y[i - 1] + y[i] * 2 + y[i + 1]) / 4
    return p.map(([x, z], i) => [x, z, y[i]])
  }
  // The line runs level until the mountains rise over it, then enters a tunnel.
  const bx = PLACES.bridge.x
  const end = (side: number) => {
    let x = bx + side * 700
    while (Math.abs(x) < 2600 && natural(x + side * 60, RAIL) < DECK + 26) x += side * 20
    return x
  }
  const portals = [end(-1), end(1)]
  const ways: Way[] = [
    ...[rivalRoad, villageRoad, fieldRoad, yardRoad, lane].map((p, i) => ({
      points: level(p),
      half: i < 3 ? 8 : 6,
      skirt: 26,
    })),
    {
      points: [
        [portals[0], RAIL, DECK - 1.2],
        [bx - SPAN, RAIL, DECK - 1.2],
      ],
      half: 6,
      skirt: 44,
    },
    {
      points: [
        [bx + SPAN, RAIL, DECK - 1.2],
        [portals[1], RAIL, DECK - 1.2],
      ],
      half: 6,
      skirt: 44,
    },
    {
      points: [
        [-650, -525, FLOOR],
        [-420, -525, FLOOR],
      ],
      half: 112,
      skirt: 44,
    },
    {
      points: [
        [470, -190, FLOOR],
        [1340, -190, FLOOR],
      ],
      half: 95,
      skirt: 130,
    },
    {
      points: [
        [620, -330, FLOOR],
        [1040, -330, FLOOR],
      ],
      half: 60,
      skirt: 70,
    },
    {
      points: [
        [-820, 190, FLOOR],
        [-700, 190, FLOOR],
      ],
      half: 62,
      skirt: 60,
    },
    {
      points: [
        [-1120, 1050, FLOOR + 1],
        [-800, 1090, FLOOR + 1],
      ],
      half: 120,
      skirt: 110,
    },
    ...[...launchers, ...radars, ...guns].map((p): Way => ({
      points: [[p.x, p.z, p.y]],
      half: p.r,
      skirt: p.r * 1.3,
    })),
  ]
  carve(ways)
  const land = makeLand()
  const approach = [
    [river(COAST), 14000] as [number, number],
    ...centreLine(12900, 700, 330),
    [river(330), 330] as [number, number],
    [river(330) - 190, -60] as [number, number],
    [-470, -330] as [number, number],
  ].map(([x, z]) => ({ x, y: z > 13500 ? 120 : z > 1900 ? 90 : 95, z }))
  return {
    land,
    approach,
    launchers,
    radars,
    guns,
    portals,
    roads: { rivalRoad, villageRoad, fieldRoad, yardRoad, lane },
  }
}
