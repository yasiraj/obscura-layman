/** The twelve districts. Each fills the kit and says what water, if any, lies beside it. */
import { smooth } from '../../util'
import type { Plan } from '../layout'
import { bay } from '../layout'
import {
  chimney,
  house,
  pierced,
  pitched,
  pane,
  railing,
  shed,
  stack,
  styles,
  stuff,
  terrace,
} from './buildings'
import { Kind, mat, shaded, toned, type Kit, type V3 } from './kit'
import {
  boulder,
  broad,
  bush,
  cypress,
  from,
  ground,
  hedge,
  hills,
  openTo,
  palm,
  pave,
  roll,
  spruce,
  street,
  tuft,
  zebra,
} from './land'
import type { Water } from './water'
import {
  boat,
  boxStacks,
  bus,
  car,
  catenaryMast,
  coach,
  floodMast,
  lattice,
  loco,
  lorry,
  poleLine,
  pylon,
  quay,
  quayCrane,
  ship,
  streetLamp,
  track,
  wagon,
} from './works'

const { metal, dark } = stuff
type Sea = Water | null

/** Quay walls along every side where a room meets open water, whichever way it faces. */
function quays(k: Kit, plan: Plan, low: number, wet: (x: number, z: number) => boolean) {
  for (const c of plan.cells)
    for (const [u, v, yaw] of [
      [1, 0, Math.PI / 2],
      [-1, 0, -Math.PI / 2],
      [0, 1, 0],
      [0, -1, Math.PI],
    ] as const) {
      const x = c.x + u * 6,
        z = c.z + v * 6
      const inside = plan.cells.some(
        (o) => Math.abs(o.x - (c.x + u * bay)) < 1 && Math.abs(o.z - (c.z + v * bay)) < 1,
      )
      if (inside || !wet(x, z)) continue
      k.at(c.x + u * 4.06, 0, c.z + v * 4.06, yaw, () => quay(k, -4.06, 4.06, 0.06, low))
    }
}
const kerbBox = mat('concrete', '#9a988f', 0.9)
/** Low clutter of a working yard. */
function pallets(k: Kit, x: number, z: number, n: number) {
  const wood = mat('boards', '#c2ab8a', 0.95)
  k.at(x, 0, z, k.range(-0.2, 0.2), () => {
    for (let i = 0; i < n; i++)
      k.at(k.range(-0.05, 0.05), i * 0.15, 0, k.range(-0.05, 0.05), () => {
        for (const e of [-0.5, 0, 0.5]) k.box(wood, 0, 0, e, 1.2, 0.1, 0.12, '')
        for (let j = 0; j < 6; j++)
          k.box(toned(wood, k.range(0.85, 1.1)), -0.53 + j * 0.212, 0.1, 0, 0.14, 0.022, 1.12, 'y')
      })
  })
}
function drums(k: Kit, x: number, z: number, n: number) {
  for (let i = 0; i < n; i++) {
    const m = mat('flat', k.pick(['#2f5a78', '#7c3a28', '#5c6468', '#b08a34']), 0.5, 0.2),
      a = x + (i % 3) * 0.64,
      b = z + Math.floor(i / 3) * 0.62
    k.rod(m, [a, 0, b], [a, 0.88, b], 0.29, 0.29, 14, true)
    for (const h of [0.3, 0.6]) k.rod(toned(m, 0.8), [a, h, b], [a, h + 0.03, b], 0.303, 0.303, 14)
  }
}
/** Chain-link on posts along x. */
function fence(k: Kit, a: number, b: number, z: number, h = 2.4) {
  const m = mat('flat', '#7f8786', 0.5, 0.6)
  for (let x = a; x <= b + 0.01; x += 3) {
    k.rod(m, [x, 0, z], [x, h, z], 0.035, 0.035, 6)
    k.bar(m, [x, h, z], [x, h + 0.3, z - 0.25], 0.03)
  }
  for (const y of [0.08, h - 0.04]) k.bar(m, [a, y, z], [b, y, z], 0.03)
  for (const e of [0.12, 0.24]) k.wire(m, [a, h + e, z - e * 0.8], [b, h + e, z - e * 0.8], 0, 0.008, 1)
  for (let x = a; x < b; x += k.gap(a, z) < 14 ? 0.28 : 0.7) {
    const r = Math.min(b, x + h)
    k.quad(m, [x, 0.08, z], [x + 0.008, 0.08, z], [r + 0.008, 0.08 + r - x, z], [r, 0.08 + r - x, z])
    k.quad(
      m,
      [r, 0.08, z + 0.01],
      [r + 0.008, 0.08, z + 0.01],
      [x + 0.008, 0.08 + r - x, z + 0.01],
      [x, 0.08 + r - x, z + 0.01],
    )
  }
}
const townHouse = (k: Kit) => {
  const c = k.pick(['#c9ae84', '#c08f72', '#d2c6ab', '#b7a68e', '#c7a29a', '#a9ab97'])
  return styles.stucco(c, k.pick(['#48695b', '#4d6379', '#7a5138', '#6c7466']))
}
/** Blocks along the edge of sight, all round or over part of it. */
function skyline(
  k: Kit,
  a0: number,
  a1: number,
  r0: number,
  r1: number,
  n: number,
  high: [number, number],
  tints: string[],
  lit = 0.5,
) {
  for (let i = 0; i < n; i++) {
    const a = a0 + ((a1 - a0) * (i + k.rnd() * 0.7)) / n,
      r = k.range(r0, r1),
      h = k.range(high[0], high[1]) * (k.chance(0.14) ? 1.6 : 1),
      w = k.range(9, 20)
    const m = { ...mat('flat', k.pick(tints), 0.8, 0, Kind.facade), ao: lit, seed: k.rnd() }
    k.at(
      k.width / 2 + Math.cos(a) * r,
      0,
      k.depth / 2 + Math.sin(a) * r,
      -a + Math.PI / 2 + k.range(-0.3, 0.3),
      () => {
        const d = k.range(9, 15)
        k.box(m, 0, -2, 0, w, h + 2, d)
        if (h < 24 && k.chance(0.6))
          return pitched(k, mat('tiles', '#a39a90', 0.9), m, w, d, h, k.range(2.4, 4), 0.4)
        k.box(mat('concrete', '#7d7c77', 0.9), 0, h, 0, w + 0.3, 0.7, d + 0.3)
        if (k.chance(0.5))
          k.box(mat('flat', '#5f6362', 0.8), k.range(-3, 3), h, 0, k.range(2, 5), k.range(1.5, 3.5), 4)
        if (h > 26) k.box(mat('flat', '#ff3420', 0.5, 0, Kind.beacon), 0, h + 3.6, 0, 0.45, 0.45, 0.45, '')
      },
    )
  }
}
const greys = ['#8c8a83', '#77797a', '#9b9488', '#6b6f73', '#a09a8d']
const warms = ['#c0aa86', '#b28f74', '#cabfa6', '#a89a86', '#b99f92']

function dock(k: Kit, plan: Plan): Sea {
  const low = -1.7
  const shore = (z: number) => (z < 0 ? -1.5 : 0)
  const wet = (x: number, z: number) => x < shore(z) || (x < 8 && z > 0 && z < 16)
  quays(k, plan, low, wet)
  k.at(-1.5, 0, 0, -Math.PI / 2, () => quay(k, -110, 0, 0.02, low))
  k.at(0, 0, 40, -Math.PI / 2, () => quay(k, 0, 80, 0.02, low, false))
  k.at(3, 0, 0, 0, () => quay(k, -4.5, 5, 0.02, low))
  // Boxes and cranes up the quay
  from(k, 'N', () => {
    boxStacks(k, 3, -11, 3, 3, 3.4)
    boxStacks(k, 4, -27, 3, 4, 4.5)
    boxStacks(k, 40, -20, 1, 5, 4)
    boxStacks(k, 6, -52, 4, 4, 5)
    floodMast(k, -14, -5, 0, 18)
    floodMast(k, 24, -20, 0, 20)
    lorry(k, 32, -5, Math.PI / 2, '#a8a59a')
    pallets(k, 16, -3, 7)
    drums(k, 18.4, -3.4, 6)
  })
  quayCrane(k, 7.5, -32, -Math.PI / 2, '#a9492f')
  quayCrane(k, 7.5, -74, -Math.PI / 2, '#a9492f', true)
  // A coaster alongside, small craft below the quay, and the far bank
  ship(k, -17, -33, low, 62, '#2d3f4c', 'boxes', Math.PI / 2)
  boat(k, 'tug', -7.5, low, 33, 0.05, '#7a2a1e')
  boat(k, 'fisher', 4.2, low, 9, 0.12, '#2d6a57')
  boat(k, 'fisher', -8, low, 13, 0.4, '#c99a2c')
  ship(k, -84, 30, low, 84, '#6b2c26', 'bulk', Math.PI / 2 + 0.05)
  k.at(-102, 0, 20, Math.PI / 2, () => {
    k.box(mat('concrete', '#77766f', 0.9), 0, -3, -20, 230, 3.4, 40)
    for (const x of [-64, -22, 18]) quayCrane(k, x, -12, 0, x === 18 ? '#3f6076' : '#b0803a', x === -22, 0.4)
    k.at(0, 0.4, 0, 0, () => boxStacks(k, 62, -16, 4, 3, 4.4))
    for (const x of [-90, 40, 96])
      shed(k, x, -12, 0, {
        w: 34,
        d: 20,
        h: 11,
        skin: mat('corrugated', k.pick(['#8b979a', '#7d6f5c']), 0.7, 0.15),
        lit: 0.8,
      })
    for (let x = -100; x < 110; x += 24) k.lamp(x, 9, -4, '#ffc078', 2.4, 24, 1.5)
  })
  skyline(k, 2.5, 3.9, 128, 150, 24, [12, 34], greys, 0.7)
  // Customs street to the east, gate road to the south
  from(k, 'E', () => {
    street(k, -76, 76, -0.4, 7.5, 0, 2.6)
    // The row stands behind the far pavement
    k.at(0, 0, -10.6, 0, () =>
      terrace(
        k,
        -70,
        72,
        () => ({
          style: k.chance(0.5) ? styles.brick('#b7aea4') : townHouse(k),
          floors: 2 + Math.floor(k.rnd() * 3),
          ground: k.chance(0.45) ? 'shop' : 'plain',
        }),
        12,
      ),
    )
    for (const x of [-15, 1, 16]) streetLamp(k, x, -10, 0, 7)
    for (const x of [-11, -4, 9]) car(k, x, -6.9, -Math.PI / 2)
  })
  from(k, 'S', () => {
    street(k, -90, 20, -0.4, 8, 0, 2)
    lorry(k, -7, -6.3, Math.PI / 2, '#8a4a34')
    shed(k, -10, -15, 0, { w: 27, d: 22, h: 9, skin: mat('brick', '#b5aca2', 0.92), roof: 'saw', lit: 0.5 })
    shed(k, 16, -14, 0, { w: 18, d: 18, h: 7.5, skin: mat('corrugated', '#6f8288', 0.7, 0.2) })
    for (const x of [-14, 4]) streetLamp(k, x, -10.6, 0, 7.5)
    stack(k, -34, -40, 34, 1.7)
  })
  skyline(k, -0.9, 1.9, 84, 118, 26, [10, 24], warms, 0.5)
  ground(k, plan, {
    a: 'asphalt',
    b: 'gravel',
    tint: '#a2a19e',
    mix: (x, z) => 0.24 + roll(x, z) * 0.3,
    gone: wet,
  })
  return { x0: -210, x1: 8.2, z0: -170, z1: 190, level: low, eye: [-14, 14, 62], chop: 0.75, deep: '#1d3338' }
}

function surgery(k: Kit, plan: Plan): Sea {
  // Coast road clinic: a wing of its own, then the town
  from(k, 'N', () => {
    street(k, -74, 74, -3, 7)
    for (let i = 0; i < 9; i++) if (k.chance(0.75)) car(k, -26 + i * 6.3, -4.2, Math.PI / 2)
    for (const x of [-27, -9, 9, 27]) streetLamp(k, x, -1.1, Math.PI, 7)
    for (const x of [-18, 0, 18]) palm(k, x, -1.6, k.range(6.5, 8.5))
    zebra(k, -4, -3, 7)
    house(k, -13, -14, 0, { w: 34, d: 14, floors: 5, style: { ...styles.office('#bcb9ad'), lit: 0.62 } })
    // The clinic's cross, lit green
    k.at(-13, 13.4, -13.85, 0, () => {
      const g = mat('flat', '#49e08c', 0.5, 0, Kind.sign)
      k.box(g, 0, 0, 0, 0.6, 1.9, 0.16, '')
      k.box(g, 0, 0.65, 0, 1.9, 0.6, 0.17, '')
      k.lamp(0, 1, 0.8, '#5cf09c', 1.2, 14, 1.7)
    })
    k.at(0, 0, -12.8, 0, () => {
      terrace(
        k,
        6,
        72,
        () => ({
          style: townHouse(k),
          floors: 2 + Math.floor(k.rnd() * 3),
          ground: k.chance(0.6) ? 'shop' : 'plain',
        }),
        11,
      )
      terrace(
        k,
        -72,
        -32,
        () => ({ style: townHouse(k), floors: 3 + Math.floor(k.rnd() * 2), ground: 'shop' }),
        11,
      )
    })
  })
  const row = (z: number, shops: number) => (side: 'E' | 'W' | 'S') =>
    from(k, side, () => {
      const l = side === 'S' ? 24 : 20
      street(k, -l - 44, l + 44, -0.5, 6.6, 0)
      terraceAt(k, -l - 40, l + 40, z, shops)
      for (let x = -l; x <= l; x += 13) streetLamp(k, x, -9.4, 0, 6.6)
      for (let x = -l - 3; x < l; x += 5.6)
        if (k.chance(0.5)) car(k, x, -6.1, k.chance(0.5) ? Math.PI / 2 : -Math.PI / 2)
      for (let x = -l + 6; x < l; x += 13)
        k.chance(0.6) ? palm(k, x, -8.6, k.range(5.5, 8)) : broad(k, x, -8.8, k.range(5, 6.5))
    })
  row(-10, 0.6)('E')
  row(-10, 0.5)('S')
  row(-10, 0.35)('W')
  skyline(k, 0, 6.28, 88, 116, 46, [9, 20], warms, 0.45)
  hills(k, {
    a: 'moss',
    b: 'rock',
    tint: '#8f9079',
    from: 120,
    to: 214,
    high: 46,
    seed: 2,
    mix: (h) => h * 0.02,
  })
  ground(k, plan, { a: 'slabs', b: 'asphalt', tint: '#9d998f', mix: (x, z) => 0.55 + roll(x, z) * 0.4 })
  return null
}
const terraceAt = (k: Kit, a: number, b: number, z: number, shops: number, d = 11) =>
  k.at(0, 0, z, 0, () =>
    terrace(
      k,
      a,
      b,
      () => ({
        style: townHouse(k),
        floors: 2 + Math.floor(k.rnd() * 3),
        ground: k.chance(shops) ? 'shop' : 'plain',
      }),
      d,
    ),
  )

function cold(k: Kit, plan: Plan): Sea {
  const works = () => mat('brick', k.pick(['#c0b6ab', '#a99d92', '#b6a596']), 0.92)
  from(k, 'N', () => {
    // Railway arches close the north side
    k.at(0, 0, -16, 0, () => viaduct(k, -84, 84, 7.4))
    street(k, -84, 84, -1.5, 8, 1.2, 3)
    lorry(k, 13, -4.6, Math.PI / 2, '#5a6a74')
    for (const x of [-20, 2, 24]) streetLamp(k, x, -12.3, 0, 7.5)
    for (const x of [-15, -8, 6]) car(k, x, -8.4, Math.PI / 2)
    shed(k, -18, -30, 0, { w: 40, d: 22, h: 14, skin: works(), roof: 'saw', lit: 0.5 })
    shed(k, 26, -32, 0, { w: 34, d: 22, h: 12, skin: works(), roof: 'saw', lit: 0.5 })
    stack(k, 2, -42, 42, 2)
  })
  from(k, 'E', () => {
    street(k, -66, 66, -0.5, 7.5, 0)
    k.at(0, 0, -11, 0, () =>
      terrace(
        k,
        -60,
        58,
        (i) => ({
          style: { ...styles.brick(k.pick(['#bdb4aa', '#a59c94'])), lit: 0.4 },
          floors: 3 + (i % 3),
          roof: k.chance(0.5) ? 'flat' : 'slate',
        }),
        14,
        [12, 20],
      ),
    )
    for (const x of [-12, 9]) streetLamp(k, x, -9.6, 0, 7.5)
    for (const x of [-15, -2, 5]) car(k, x, -6.9, -Math.PI / 2)
  })
  from(k, 'W', () => {
    // Paper store and gasholder
    street(k, -66, 66, -0.5, 7, 0)
    shed(k, -7, -11, 0, { w: 26, d: 20, h: 10, skin: works(), lit: 0.7 })
    shed(k, 24, -12, 0, { w: 22, d: 20, h: 8, skin: mat('corrugated', '#7c8a86', 0.7, 0.2) })
    pallets(k, 8, -9.2, 9)
    drums(k, 10, -9.6, 6)
    k.at(-34, 0, -26, 0, () => gasholder(k, 11, 20))
    stack(k, 12, -40, 30, 1.5)
  })
  from(k, 'S', () => {
    street(k, -80, 80, -0.5, 8.5, 0)
    shed(k, -20, -13, 0, { w: 30, d: 20, h: 8.5, skin: works(), lit: 0.6 })
    shed(k, 12, -13, 0, { w: 26, d: 20, h: 10.5, skin: mat('corrugated', '#83786a', 0.75, 0.15), lit: 0.6 })
    lorry(k, 9, -7, -Math.PI / 2, '#a49c86')
    for (const x of [-17, 1, 19]) streetLamp(k, x, -10.6, 0, 7.5)
    poleLine(k, [
      [-60, -10.8],
      [-30, -10.8],
      [-3, -10.8],
      [27, -10.8],
      [58, -10.8],
    ])
  })
  skyline(k, 0, 6.28, 86, 122, 48, [12, 30], greys, 0.5)
  ground(k, plan, { a: 'asphalt', b: 'pavers', tint: '#94928f', mix: (x, z) => 0.34 + roll(x, z, 3) * 0.4 })
  return null
}
function viaduct(k: Kit, a: number, b: number, h: number) {
  const m = mat('brick', '#a69a90', 0.93),
    span = 7.6,
    w = 5.4
  for (let x = a; x < b; x += span) {
    const c = x + span / 2,
      r = w / 2,
      spring = h - 1.2 - r
    k.at(c, 0, 0, 0, () => {
      k.foot(2, 9, span / 2, -4.5)
      k.box(m, span / 2, 0, -4.5, span - w, spring, 9)
      k.box(toned(m, 1.15), span / 2, spring - 0.25, -4.5, span - w + 0.2, 0.25, 9.2, '')
      const shut = k.chance(0.6)
      let last: V3 = [-r, spring, 0]
      for (let i = 1; i <= 10; i++) {
        const q = Math.PI * (1 - i / 10),
          p: V3 = [Math.cos(q) * r, spring + Math.sin(q) * r, 0]
        k.quad(m, last, p, [p[0], h, 0], [last[0], h, 0])
        k.quad(shaded(m, 0.5), last, [last[0], last[1], -9], [p[0], p[1], -9], p)
        if (shut)
          k.tri(mat('boards', '#6d7a72', 0.8), [0, spring, -0.7], [p[0], p[1], -0.7], [last[0], last[1], -0.7])
        last = p
      }
      k.quad(m, [r, spring, 0], [span / 2, spring, 0], [span / 2, h, 0], [r, h, 0])
      k.quad(m, [-span / 2, spring, 0], [-r, spring, 0], [-r, h, 0], [-span / 2, h, 0])
      if (shut) {
        k.quad(
          mat('boards', '#6d7a72', 0.8),
          [r, 0, -0.7],
          [r, spring, -0.7],
          [-r, spring, -0.7],
          [-r, 0, -0.7],
        )
        k.box(mat('flat', '#ffcf98', 0.4, 0, Kind.lamp), 0, spring + 0.6, -0.55, 0.3, 0.14, 0.2, '')
        k.lamp(0, spring + 0.4, 0.2, '#ffc285', 0.9, 12, 0.5)
      } else k.quad(shaded(m, 0.25), [-r, 0, -8.9], [r, 0, -8.9], [r, h - 1, -8.9], [-r, h - 1, -8.9])
    })
  }
  k.box(mat('ashlar', '#a09a8e', 0.9), (a + b) / 2, h, -4.5, b - a, 0.35, 9.5, '')
  for (const z of [0, -9]) k.box(m, (a + b) / 2, h + 0.35, z, b - a, 1, 0.4)
  k.at(0, h + 0.3, 0, 0, () => {
    track(k, a, b, -4.5, 0.2)
    wagon(k, 'box', -8, -4.5, 0.42)
    wagon(k, 'hopper', 6.8, -4.5, 0.42)
    wagon(k, 'hopper', 21.6, -4.5, 0.42)
  })
}
function gasholder(k: Kit, r: number, h: number) {
  const m = mat('sheet', '#6f7f80', 0.7, 0.2)
  k.foot(r * 1.9, r * 1.9)
  k.rod(mat('plate', '#77807a', 0.8, 0.1), [0, 0, 0], [0, h * 0.62, 0], r * 0.93, r * 0.93, 32, true)
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * 6.283,
      b = ((i + 1) / 14) * 6.283,
      p = (q: number, y: number): V3 => [Math.cos(q) * r, y, Math.sin(q) * r]
    k.bar(m, p(a, 0), p(a, h), 0.4)
    for (const y of [h / 3, (h * 2) / 3, h]) k.bar(m, p(a, y), p(b, y), 0.3)
    for (let j = 0; j < 3; j++) {
      k.bar(m, p(a, (h * j) / 3), p(b, (h * (j + 1)) / 3), 0.09)
      k.bar(m, p(b, (h * j) / 3), p(a, (h * (j + 1)) / 3), 0.09)
    }
  }
}

function signal(k: Kit, x: number, z: number, h: number, red: boolean) {
  k.at(x, 0, z, 0, () => {
    k.rod(metal, [0, 0, 0], [0, h, 0], 0.07, 0.07, 7)
    k.box(dark, 0, h - 0.6, 0.12, 0.42, 1.1, 0.14, '')
    for (const [i, c] of ['#36e07a', '#ff3b2a'].entries()) {
      const on = (i === 1) === red
      k.rod(
        on ? mat('flat', c, 0.4, 0, Kind.sign) : dark,
        [0, h - 0.28 + i * 0.44, 0.19],
        [0, h - 0.28 + i * 0.44, 0.22],
        0.12,
        0.12,
        12,
        true,
      )
      k.box(dark, 0, h - 0.13 + i * 0.44, 0.27, 0.3, 0.03, 0.18, '')
    }
  })
}
function rail(k: Kit, plan: Plan): Sea {
  const kinds = ['tank', 'box', 'hopper', 'flat'] as const
  const yard = (rows: { z: number; from: number; n: number; kind?: (typeof kinds)[number] }[]) => {
    for (const r of rows) {
      track(k, -112, 112, r.z, 0.3, k.gap(0, r.z) < 14)
      const kind = r.kind ?? k.pick(kinds)
      for (let i = 0; i < r.n; i++) wagon(k, k.chance(0.8) ? kind : k.pick(kinds), r.from + i * 14.75, r.z)
    }
  }
  from(k, 'N', () => {
    yard([
      { z: -4.5, from: -8, n: 2, kind: 'tank' },
      { z: -9.5, from: -62, n: 4, kind: 'box' },
      { z: -15.5, from: -20, n: 5, kind: 'hopper' },
      { z: -20.5, from: 14, n: 4, kind: 'flat' },
    ])
    loco(k, 25.5, -4.5)
    for (let x = -72; x < 90; x += 24) {
      catenaryMast(k, x, -7, 2.5)
      catenaryMast(k, x + 0.6, -12.6, 3.1)
    }
    signal(k, -17, -7.2, 5.2, true)
    signal(k, 14, -12.4, 5.2, false)
    shed(k, -34, -27, 0, { w: 40, d: 22, h: 10, skin: mat('brick', '#b9aea2', 0.92), roof: 'saw' })
    // Grain silos
    k.at(24, 0, -34, 0, () => {
      const c = mat('concrete', '#b4b1a4', 0.9)
      k.foot(40, 11)
      for (let i = 0; i < 5; i++)
        for (const z of [0, -7.4]) k.rod(c, [i * 7.4 - 15, 0, z], [i * 7.4 - 15, 25, z], 3.7, 3.7, 22, true)
      k.box(toned(c, 0.92), 0, 25, -3.7, 37, 4.2, 7)
      k.box(c, 21, 0, -3.7, 6.5, 35, 9)
      k.bar(mat('sheet', '#8c8f88', 0.6, 0.3), [21, 32, 0], [40, 3, 6], 1.2)
    })
  })
  from(k, 'S', () => {
    yard([
      { z: -5, from: -34, n: 4, kind: 'box' },
      { z: -10, from: 4, n: 3, kind: 'hopper' },
      { z: -16, from: -50, n: 6, kind: 'tank' },
    ])
    for (let x = -72; x < 90; x += 24) catenaryMast(k, x, -7.5, 2.5)
    k.at(0, 0, -21, 0, () => boxStacks(k, 6, -5, 6, 3, 3.2))
    floodMast(k, -20, -12.8, 0, 20)
    floodMast(k, 22, -12.8, 0, 20)
  })
  from(k, 'E', () => {
    // Engine shed with its water tower
    pave(k, 'asphalt', 'gravel', -20, 20, -14, 0, -0.03, '#a5a39d', 0.5)
    shed(k, 3, -14, 0, { w: 26, d: 26, h: 9.5, skin: mat('brick', '#bfb3a6', 0.92), doors: 3 })
    for (const x of [-13, 12]) car(k, x, -6, k.range(-0.1, 0.1))
    pallets(k, -8, -3.2, 8)
    drums(k, -5, -3, 9)
    k.at(-17, 0, -12, 0, () => {
      const w = mat('sheet', '#6c7f86', 0.6, 0.3)
      lattice(k, w, 0, 0, 0, 13, 5, 4, 4, 0.2)
      k.rod(w, [0, 13, 0], [0, 18, 0], 3.3, 3.3, 24, true)
      k.rod(toned(w, 0.8), [0, 18, 0], [0, 19.6, 0], 3.5, 0.2, 24)
    })
  })
  from(k, 'W', () => {
    pave(k, 'asphalt', 'gravel', -20, 20, -14, 0, -0.03, '#a5a39d', 0.5)
    house(k, 0, -13, 0, { w: 24, d: 11, floors: 3, style: styles.brick('#c2b7ab') })
    for (const x of [-15, -9.5, -4, 6.5]) car(k, x, -6.5, Math.PI + k.range(-0.06, 0.06))
    broad(k, 15, -9, 8.5)
    broad(k, -17, -11, 9.5)
    streetLamp(k, 10, -9, 0, 7)
  })
  for (let i = 0; i < 46; i++) {
    const a = k.rnd() * 6.283,
      r = k.range(74, 100)
    broad(k, 24 + Math.cos(a) * r, 20 + Math.sin(a) * r, k.range(8, 13))
  }
  skyline(k, 0, 6.28, 104, 128, 34, [8, 22], warms, 0.3)
  hills(k, {
    a: 'moss',
    b: 'rock',
    tint: '#a5a689',
    from: 128,
    to: 214,
    high: 42,
    seed: 5,
    mix: (h) => h * 0.015,
  })
  ground(k, plan, { a: 'gravel', b: 'soil', tint: '#a39e95', mix: (x, z) => 0.36 + roll(x, z) * 0.42 })
  weeds(k, plan, 170, 16, 0.26, ['#7d8048', '#8f8450'])
  return null
}
/** Grass where nobody walks, thickest close to the wall. */
function weeds(
  k: Kit,
  plan: Plan,
  n: number,
  reach: number,
  h: number,
  tints: string[],
  high?: (x: number, z: number, e: number) => number,
  dry?: (x: number, z: number) => boolean,
) {
  const { has, edge } = openTo(plan)
  for (let i = 0; i < n; i++) {
    const x = k.range(-reach, k.width + reach),
      z = k.range(-reach, k.depth + reach)
    if (has(x, z) || dry?.(x, z)) continue
    const e = edge(x, z)
    if (e < 0.3 || (e > 6 && k.chance(0.5))) continue
    const y = -0.09 + (high?.(x, z, e) ?? 0) * smooth(0, 5, e)
    for (let q = 0; q < 3; q++)
      tuft(k, x + k.range(-0.4, 0.4), z + k.range(-0.4, 0.4), y, h * k.range(0.7, 1.3), k.pick(tints))
  }
}

function dish(k: Kit, x: number, y: number, z: number, r: number, yaw: number, tilt: number) {
  k.at(x, y, z, yaw, () => {
    const w = mat('sheet', '#c3c7c6', 0.5, 0.1),
      f = mat('sheet', '#8c9596', 0.5, 0.4)
    k.foot(r * 1.3, r * 1.3)
    k.rod(mat('concrete', '#a5a59f', 0.9), [0, -2, 0], [0, r * 0.62, 0], r * 0.44, r * 0.34, 20, true)
    pane(k, 0, 1.2, 0.9, 1, { wall: w, trim: w, frame: dark, bars: [1, 1], lit: 1 }, 1, 0.1)
    k.box(f, 0, r * 0.62, 0, r * 0.75, r * 0.3, r * 0.6, '')
    for (const s of [-1, 1]) k.bar(f, [s * r * 0.34, r * 0.8, 0], [s * r * 0.34, r * 1.25, r * 0.05], 0.4)
    k.at(
      0,
      r * 1.2,
      0,
      0,
      () => {
        const bowl = (t: number) => t * t * r * 0.34
        for (const back of [0, 0.12]) {
          const rows: V3[][] = []
          for (let j = 0; j <= 7; j++)
            rows.push(
              Array.from({ length: 33 }, (_, i) => {
                const a = (i / 32) * 6.2832,
                  t = j / 7
                return [Math.cos(a) * r * t, Math.sin(a) * r * t, bowl(t) - back] as V3
              }),
            )
          k.skin(back ? toned(w, 0.72) : w, rows, !!back)
        }
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * 6.283,
            [c, s] = [Math.cos(a), Math.sin(a)]
          // Ribs behind and a hoop to tie them
          k.bar(
            f,
            [c * r * 0.12, s * r * 0.12, -r * 0.24],
            [c * r * 0.96, s * r * 0.96, bowl(0.96) - 0.16],
            0.13,
          )
          k.bar(f, [c * r * 0.5, s * r * 0.5, -r * 0.02 - 0.2], [c * r * 0.3, s * r * 0.3, -r * 0.18], 0.08)
          const b = ((i + 1) / 16) * 6.283
          k.bar(
            f,
            [c * r * 0.6, s * r * 0.6, bowl(0.6) - r * 0.09],
            [Math.cos(b) * r * 0.6, Math.sin(b) * r * 0.6, bowl(0.6) - r * 0.09],
            0.09,
          )
        }
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * 6.283 + 0.78
          k.bar(f, [Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62, bowl(0.62)], [0, 0, r * 0.74], 0.12)
        }
        k.rod(f, [0, 0, r * 0.7], [0, 0, r * 0.86], r * 0.09, r * 0.05, 12, true)
        k.box(mat('flat', '#ff3420', 0.5, 0, Kind.beacon), 0, r * 1.02, bowl(1), 0.3, 0.3, 0.3, '')
      },
      -tilt,
    )
  })
}
function ridge(k: Kit, plan: Plan): Sea {
  // The station sits on a shoulder: land climbs to the north and falls away to the south.
  const { edge } = openTo(plan)
  const high = (x: number, z: number, e: number) => {
    const north = smooth(6, -40, z),
      south = smooth(k.depth - 2, k.depth + 60, z)
    const inner = x > 0 && x < k.width && z > 0 && z < k.depth
    if (inner) return 1.6 + 1.5 * Math.abs(roll(x * 3, z * 3, 2))
    return (
      north * (6 + e * 0.24) -
      south * 15 +
      roll(x, z, 1) * (0.6 + e * 0.05) +
      Math.max(0, roll(x * 1.7, z * 1.7, 4)) * 2.4 * smooth(2, 12, e)
    )
  }
  const y = (x: number, z: number) => {
    const e = edge(x, z)
    return -0.06 + high(x, z, e) * smooth(0, 5, e)
  }
  // Rock standing out of the drifts, and in the gaps of the plan
  for (const [j, row] of plan.raid.layout.entries())
    for (const [i, c] of [...row].entries())
      if (c === '#') {
        const x = (i + 0.5) * bay,
          z = (j + 0.5) * bay
        for (let q = 0; q < 7; q++) {
          const a = q * 2.4,
            r = q ? 2.1 : 0
          boulder(
            k,
            x + Math.cos(a) * r,
            k.range(-0.35, 0.25),
            z + Math.sin(a) * r,
            q ? k.range(0.8, 1.35) : 2.4,
            '#7e7f82',
          )
        }
      }
  for (let i = 0; i < 54; i++) {
    const a = k.rnd() * 6.283,
      r = k.range(32, 74),
      x = 24 + Math.cos(a) * r,
      z = 20 + Math.sin(a) * r * 0.9
    if (edge(x, z) < 3.4) continue
    // Bedded to the lowest ground under it, so none hangs over a slope.
    const size = k.range(0.7, 2.8),
      foot = Math.min(
        ...[0, 1, 2, 3, 4, 5].map((q) =>
          y(x + Math.cos(q * 1.047) * size * 0.8, z + Math.sin(q * 1.047) * size * 0.8),
        ),
      )
    boulder(k, x, Math.min(y(x, z) - size * 0.12, foot + size * 0.2), z, size, '#7a7b7f')
  }
  const d = (x: number, z: number, r: number, yaw: number, tilt: number) => dish(k, x, y(x, z), z, r, yaw, tilt)
  d(6, -21, 8.2, 0.7, 0.75)
  d(62, -8, 5.2, -0.8, 0.6)
  d(-20, 6, 4.2, 1.2, 0.55)
  // The relay mast with its guys
  const mx = 33,
    mz = -20,
    my = y(mx, mz),
    red = mat('sheet', '#a8402f', 0.6, 0.2),
    pale = mat('sheet', '#c9c9c3', 0.6, 0.2)
  for (let i = 0; i < 6; i++) lattice(k, i % 2 ? pale : red, mx, my + i * 8, mz, 8, 1.5, 1.5, 5, 0.11)
  for (const h of [16, 32, 46])
    for (let i = 0; i < 3; i++) {
      const a = i * 2.094 + 0.5,
        gx = mx + Math.cos(a) * h * 0.52,
        gz = mz + Math.sin(a) * h * 0.52
      if (edge(gx, gz) < 0.6) continue
      k.wire(metal, [mx, my + h, mz], [gx, y(gx, gz), gz], 0.35, 0.022, 5)
    }
  for (const [h, a] of [
    [14, 0],
    [22, 2],
    [30, 1.2],
    [38, 4],
  ] as const)
    k.rod(
      pale,
      [mx + Math.cos(a) * 0.8, my + h, mz + Math.sin(a) * 0.8],
      [mx + Math.cos(a) * 1.5, my + h, mz + Math.sin(a) * 1.5],
      0.85,
      1.05,
      16,
      true,
    )
  for (const h of [24, 48])
    k.box(mat('flat', '#ff3420', 0.5, 0, Kind.beacon), mx, my + h, mz, 0.6, 0.5, 0.6, '')
  // Huts, snow fence and the line that climbs from the valley
  for (const [x, z, yaw] of [
    [52, -13, -0.5],
    [-9, -9, 0.6],
    [58, 33, -1.4],
  ] as const)
    k.at(x, y(x, z) - 0.2, z, yaw, () =>
      shed(k, 0, 0, 0, { w: 7.5, d: 5.5, h: 3.2, skin: mat('sheet', '#7c8f8a', 0.7, 0.1), doors: 1, lit: 1 }),
    )
  const wood = mat('boards', '#a19280', 0.95)
  for (let i = 0; i < 26; i++) {
    const x = -6 - Math.sin(i * 0.2) * 2,
      z = -6 + i * 2,
      h = y(x, z)
    k.bar(wood, [x, h - 0.2, z], [x + 0.25, h + 1.7, z], 0.1)
    for (const q of [0.45, 0.85, 1.25, 1.6])
      k.bar(
        wood,
        [x + q * 0.14, h + q, z],
        [-6 - Math.sin((i + 1) * 0.2) * 2 + q * 0.14, y(-6 - Math.sin((i + 1) * 0.2) * 2, z + 2) + q, z + 2],
        0.02,
        0.15,
      )
  }
  let last: V3[] | null = null
  for (const [x, z] of [
    [70, 74],
    [66, 42],
    [60, 10],
    [44, -30],
  ]) {
    k.at(0, y(x, z) - 0.4, 0, 0, () => {
      const now = pylon(k, x, z, 0.35, 21)
      last?.forEach((p, i) => k.wire(dark, p, now[i], 1.6, 0.025, 8))
      last = now
    })
  }
  for (let i = 0; i < 86; i++) {
    const a = k.rnd() * 6.283,
      r = k.range(34, 88),
      x = 24 + Math.cos(a) * r,
      z = 20 + Math.sin(a) * r
    if (edge(x, z) < 5 || (z < -14 && k.chance(0.7))) continue
    spruce(k, x, z, k.range(4, 10), { y: y(x, z), wide: k.range(1.1, 1.8) })
  }
  hills(k, {
    a: 'crag',
    b: 'snow',
    tint: '#a8abb0',
    from: 96,
    to: 214,
    high: 104,
    seed: 1.3,
    mix: (h) => 0.62 - h * 0.003,
  })
  ground(k, plan, {
    a: 'snow',
    b: 'rock',
    tint: '#c4c8cc',
    high,
    mix: (x, z, e) => 0.12 + Math.max(0, roll(x * 1.4, z * 1.4, 4)) * 0.75 * smooth(3, 14, e),
  })
  return null
}

function refuge(k: Kit, plan: Plan): Sea {
  const { edge, has } = openTo(plan)
  const high = (x: number, z: number, e: number) => roll(x, z, 2) * (0.25 + e * 0.035) + smooth(18, 90, e) * 7
  const y = (x: number, z: number) => {
    const e = edge(x, z)
    return -0.06 + high(x, z, e) * smooth(0, 5, e)
  }
  // The track in from the south gate, two worn ruts
  const lane = (z: number) => 18 + Math.sin((z - 48) * 0.06) * 7
  const spots: [number, number][] = []
  const put = (x: number, z: number, room: number) => {
    if (has(x, z) || (z > 47 && Math.abs(x - lane(z)) < 3.4)) return false
    if (spots.some(([a, b]) => Math.hypot(a - x, b - z) < room)) return false
    spots.push([x, z])
    return true
  }
  for (let i = 0; i < 1500 && spots.length < 230; i++) {
    const a = k.rnd() * 6.283,
      r = 21 + 72 * k.rnd() ** 1.15,
      x = 20 + Math.cos(a) * r,
      z = 24 + Math.sin(a) * r * 1.1,
      e = edge(x, z)
    if (e < 2.2 || !put(x, z, 2.4 + e * 0.045)) continue
    const old = k.chance(0.55)
    if (k.chance(0.14)) broad(k, x, z, k.range(7, 12), { y: y(x, z), warm: 0.8 })
    else
      spruce(k, x, z, k.range(12, 22) * (old ? 1.1 : 0.8), { y: y(x, z), bare: old ? k.range(3.4, 6.5) : 0.7 })
  }
  // Young growth, ferns, logs and stones on the forest floor
  for (let i = 0; i < 60; i++) {
    const x = k.range(-17, 57),
      z = k.range(-17, 65),
      e = edge(x, z)
    if (e < 1 || e > 17 || (z > 47 && Math.abs(x - lane(z)) < 3)) continue
    const p = k.rnd()
    if (p < 0.3) spruce(k, x, z, k.range(1.2, 3), { y: y(x, z), wide: 0.75 })
    else if (p < 0.72) bush(k, x, z, k.range(0.5, 1), undefined, y(x, z))
    else if (p < 0.88) boulder(k, x, y(x, z) + 0.05, z, k.range(0.3, 0.9), '#76766a')
    else {
      const a = k.rnd() * 3.1,
        l = k.range(2, 5),
        bark = mat('boards', '#7c705f', 0.98)
      const p2: V3 = [x + Math.cos(a) * l, 0.2, z + Math.sin(a) * l]
      p2[1] += y(p2[0], p2[2])
      if (edge(p2[0], p2[2]) > 0.6) k.rod(bark, [x, y(x, z) + 0.2, z], p2, 0.24, 0.17, 9, true)
    }
  }
  // Fern and bramble, a pair of triangles each, thick between the trunks
  for (let i = 0; i < 2600; i++) {
    const a = k.rnd() * 6.283,
      r = 20 + 34 * k.rnd(),
      x = 20 + Math.cos(a) * r,
      z = 24 + Math.sin(a) * r * 1.1,
      e = edge(x, z)
    if (e < 0.7 || (z > 47 && Math.abs(x - lane(z)) < 2) || roll(x * 2.1, z * 2.1, 9) < -0.22) continue
    const s = k.range(0.45, 1.05)
    k.spray(
      [x, y(x, z) + s * 0.24, z],
      [0, 1, 0],
      s,
      k.chance(0.45) ? [Math.floor(k.rnd() * 4), 1] : [4 + Math.floor(k.rnd() * 4), 2],
      {
        squat: 0.62,
        roll: k.range(-0.3, 0.3),
        shade: k.range(0.5, 0.95),
        wind: 0.15,
        tone: k.pick([
          [176, 170, 128],
          [150, 160, 118],
          [196, 158, 104],
          [138, 152, 112],
        ] as V3[]),
      },
    )
  }
  weeds(
    k,
    plan,
    520,
    17,
    0.3,
    ['#6b6d3a', '#85783f', '#5a6236', '#94824a'],
    high,
    (x, z) => z > 47 && Math.abs(x - lane(z)) < 1.7,
  )
  // Woodpile, an old pickup's worth of lumber, and a neighbour's cabin with a light on
  from(k, 'E', () =>
    k.at(9, 0, -2.2, 0, () => {
      const cut = mat('boards', '#d0b48c', 0.95),
        bark = mat('boards', '#7c705f', 0.98)
      k.foot(4.4, 1)
      for (let j = 0; j < 7; j++)
        for (let i = 0; i < 17 - (j % 2); i++) {
          const x = -2 + i * 0.25 + (j % 2) * 0.125,
            v = 0.12 + j * 0.215
          k.rod(bark, [x, v, -0.45], [x, v, 0.45], 0.118, 0.118, 7)
          k.rod(cut, [x, v, 0.45], [x, v, 0.455], 0.112, 0.112, 7, true)
        }
      for (const e of [-2.2, 2.2]) k.box(bark, e, 0, 0, 0.1, 1.75, 0.8)
    }),
  )
  const cx = 56,
    cz = 6
  k.at(cx, y(cx, cz) - 0.2, cz, -1.2, () => cabin(k))
  k.at(-19, y(-19, 40) - 0.2, 40, 1.4, () => cabin(k))
  const slope = hills(k, {
    a: 'moss',
    b: 'crag',
    tint: '#6d705c',
    from: 100,
    to: 214,
    high: 82,
    seed: 4,
    mix: (h) => h * 0.013 - 0.2,
  })
  for (let i = 0; i < 130; i++) {
    // Trees up the lower slopes, so the forest does not end in a line
    const a = (i / 130) * 6.283 + k.range(0, 0.05),
      r = k.range(94, 140),
      x = 20 + Math.cos(a) * r,
      z = 24 + Math.sin(a) * r
    spruce(k, x, z, k.range(14, 24), { y: Math.max(r < 118 ? y(x, z) : -2, slope(x, z)) - 0.4 })
  }
  ground(k, plan, {
    a: 'soil',
    b: 'moss',
    tint: '#97907d',
    high,
    mix: (x, z, e) =>
      z > 47 && Math.abs(Math.abs(x - lane(z)) - 0.85) < 0.6
        ? 0.02
        : 0.42 + roll(x * 1.3, z * 1.3, 6) * 0.4 + smooth(2, 10, e) * 0.1,
  })
  return null
}
function cabin(k: Kit) {
  const log = mat('boards', '#a08a6c', 0.95),
    w = 8,
    d = 6,
    h = 3
  const s = {
    wall: log,
    trim: log,
    frame: mat('flat', '#c9bfa8', 0.6),
    bars: [2, 2] as [number, number],
    lit: 1,
  }
  k.foot(w, d)
  for (const [yaw, a, b] of [
    [0, w, d],
    [Math.PI / 2, d, w],
    [Math.PI, w, d],
    [-Math.PI / 2, d, w],
  ] as const)
    k.at(0, 0, 0, yaw, () =>
      k.at(0, 0, b / 2, 0, () => {
        const holes = a > 7 ? [-2.3, 2.3] : [0]
        pierced(k, log, -a / 2, a / 2, 0, h, holes, 1.2, 1, 2.2)
        for (const x of holes) pane(k, x, 1, 1.2, 1.2, s, 1)
        for (let y = 0.16; y < h; y += 0.32)
          for (const e of [-1, 1])
            k.rod(log, [(e * a) / 2 - 0.35, y, 0], [(e * a) / 2 + 0.35, y, 0], 0.15, 0.15, 7, true)
        k.lamp(holes[0], 1.6, 0.9, '#ffb868', 0.8, 9, 0)
      }),
    )
  const roof = mat('shingle', '#5b544a', 0.95)
  for (const s of [1, -1]) {
    k.quad(
      roof,
      [(-w / 2 - 0.6) * s, h - 0.3, (d / 2 + 0.7) * s],
      [(w / 2 + 0.6) * s, h - 0.3, (d / 2 + 0.7) * s],
      [(w / 2 + 0.6) * s, h + 2.4, 0],
      [(-w / 2 - 0.6) * s, h + 2.4, 0],
    )
    k.tri(log, [(w / 2) * s, h, d / 2], [(w / 2) * s, h, -d / 2], [(w / 2) * s, h + 2.3, 0])
  }
  chimney(k, mat('rock', '#a5a096', 0.95), 2.2, h, -0.8, 3)
}

function balustrade(k: Kit, a: number, b: number, z: number) {
  const m = mat('ashlar', '#c5b99e', 0.88)
  k.box(m, (a + b) / 2, 0, z, b - a, 0.16, 0.34)
  k.box(m, (a + b) / 2, 0.82, z, b - a, 0.14, 0.32, '')
  for (let x = a + 0.25; x < b; x += 0.34) {
    k.rod(m, [x, 0.16, z], [x, 0.42, z], 0.045, 0.085, 7)
    k.rod(m, [x, 0.42, z], [x, 0.82, z], 0.085, 0.045, 7)
  }
  for (let x = a; x <= b + 0.1; x += (b - a) / Math.max(1, Math.round((b - a) / 5))) {
    k.box(m, x, 0, z, 0.46, 1.06, 0.46)
    k.box(toned(m, 1.06), x, 1.06, z, 0.56, 0.1, 0.56, '')
  }
}
function fountain(k: Kit, x: number, z: number) {
  const m = mat('ashlar', '#bdb299', 0.85),
    wet = mat('flat', '#1b2625', 0.32)
  k.at(x, 0, z, 0, () => {
    k.foot(5.4, 5.4)
    for (const [r, r2, y0, y1] of [
      [2.7, 2.7, 0, 0.5],
      [2.85, 2.85, 0.5, 0.62],
      [0.42, 0.3, 0.3, 1.3],
      [0.35, 1.15, 1.3, 1.62],
      [0.22, 0.16, 1.6, 2.4],
      [0.18, 0.62, 2.4, 2.6],
    ])
      k.rod(m, [0, y0, 0], [0, y1, 0], r, r2, 24)
    k.rod(m, [0, 0.62, 0], [0, 0.621, 0], 2.85, 2.85, 24, true)
    k.rod(wet, [0, 0.622, 0], [0, 0.625, 0], 2.45, 2.45, 24, true)
    k.rod(wet, [0, 1.6, 0], [0, 1.605, 0], 1.05, 1.05, 20, true)
    k.rod(m, [0, 2.6, 0], [0, 3.1, 0], 0.1, 0.02, 8)
  })
}
function estate(k: Kit, plan: Plan): Sea {
  const lawn = ['#7f8a48', '#929052', '#6f7f42']
  // South: the cypress avenue away from the forecourt
  from(k, 'S', () => {
    pave(k, 'gravel', 'sand', -3.2, 3.2, -84, 0, -0.02, '#c4bba6', 0.4)
    for (let i = 0; i < 13; i++)
      for (const s of [-1, 1]) cypress(k, s * 4.9, -3.2 - i * 5.6, k.range(8.5, 11.5))
    for (const s of [-1, 1]) {
      hedge(k, s > 0 ? 7.4 : -23, s > 0 ? 23 : -7.4, -2.4, 0.95, 0.8)
      for (let i = 0; i < 9; i++) broad(k, s * k.range(12, 38), -7 - i * 6.2, k.range(4.2, 6), { olive: true })
    }
    fountain(k, 0, -34)
    // Gate piers at the end of the drive
    for (const s of [-1, 1]) {
      k.box(mat('ashlar', '#c2b59a', 0.88), s * 3.9, 0, -76, 1.2, 4, 1.2)
      k.rod(mat('ashlar', '#c2b59a', 0.88), [s * 3.9, 4, -76], [s * 3.9, 5, -76], 0.5, 0.15, 12, true)
    }
  })
  // West: parterre with box hedges
  from(k, 'W', () => {
    pave(k, 'gravel', 'sand', -20, 20, -17, 0, -0.025, '#c4bba6', 0.35)
    for (const x of [-13.5, 0, 13.5])
      for (const z of [-4.6, -12.4]) {
        const w = 10.6,
          d = 5.6
        hedge(k, x - w / 2, x + w / 2, z - d / 2, 0.62, 0.5)
        hedge(k, x - w / 2, x + w / 2, z + d / 2, 0.62, 0.5)
        for (const e of [-1, 1])
          k.at(x + (e * w) / 2, 0, z, Math.PI / 2, () => hedge(k, -d / 2, d / 2, 0, 0.62, 0.5))
        for (let i = 0; i < 7; i++) bush(k, x + k.range(-4, 4), z + k.range(-1.7, 1.7), k.range(0.5, 0.85))
        cypress(k, x, z, 4.4)
      }
    balustrade(k, -20, 20, -17.5)
    for (let i = 0; i < 16; i++)
      broad(k, k.range(-34, 34), k.range(-60, -22), k.range(4.5, 8), { olive: k.chance(0.6) })
  })
  // North: lawn, stone pines' shade and the neighbour's villa
  from(k, 'N', () => {
    hedge(k, -24, -5, -9, 2.2, 1.1)
    hedge(k, 5, 24, -9, 2.2, 1.1)
    for (const x of [-20, -13, 13, 20]) cypress(k, x, -5.6, k.range(6, 8))
    for (const x of [-7, 7]) broad(k, x, -16, k.range(8, 10))
    house(k, -8, -34, 0.12, { w: 26, d: 13, floors: 3, style: styles.villa('#cfa984') })
    house(k, 32, -42, -0.3, { w: 18, d: 12, floors: 2, style: styles.villa('#d9ccab') })
    for (let i = 0; i < 12; i++) cypress(k, k.range(-60, 60), k.range(-58, -26), k.range(8, 12))
  })
  // East: pergola and the kitchen garden, then terraces
  from(k, 'E', () => {
    pave(k, 'slabs', 'gravel', -19, 19, -7.4, -1.6, -0.02, '#b9ae98', 0.3)
    const stone = mat('ashlar', '#c5b99e', 0.88),
      beam = mat('boards', '#8c7a63', 0.95)
    for (let x = -17; x <= 17; x += 3.4) {
      for (const z of [-2.2, -6.6]) {
        k.rod(stone, [x, 0, z], [x, 2.65, z], 0.19, 0.16, 12)
        k.box(stone, x, 0, z, 0.5, 0.2, 0.5)
        k.box(stone, x, 2.6, z, 0.46, 0.14, 0.46, '')
      }
      k.box(beam, x, 2.88, -4.4, 0.14, 0.18, 5.8, '')
      for (let i = 0; i < 5; i++)
        k.spray(
          [x + k.range(-1, 1), 3.05 + k.range(-0.35, 0.2), k.range(-6.8, -2)],
          [0, 1, 0],
          k.range(0.9, 1.4),
          k.chance(0.35) ? [Math.floor(k.rnd() * 4), 2] : [Math.floor(k.rnd() * 6), 0],
          { shade: 0.8, wind: 0.4, tone: [176, 170, 196] },
        )
    }
    for (const z of [-2.2, -6.6]) k.box(beam, 0, 2.74, z, 36, 0.16, 0.14, '')
    balustrade(k, -20, 20, -9.4)
    for (let i = 0; i < 22; i++)
      broad(k, k.range(-44, 44), k.range(-64, -14), k.range(4.4, 7.5), { olive: k.chance(0.75) })
    for (let i = 0; i < 9; i++) cypress(k, k.range(-44, 44), k.range(-64, -14), k.range(7, 11))
  })
  // The hill town with its campanile
  k.at(-62, 0, -56, 0.8, () => {
    const m = mat('ashlar', '#c6ad86', 0.9)
    k.box(m, 0, 0, 0, 6, 34, 6)
    for (const s of [0, 1, 2, 3])
      k.at(0, 0, 0, (s * Math.PI) / 2, () =>
        k.quad(
          mat('flat', '#2b2822', 0.9),
          [-1.4, 25, 3.02],
          [1.4, 25, 3.02],
          [1.4, 31, 3.02],
          [-1.4, 31, 3.02],
        ),
      )
    k.rod(mat('tiles', '#b0a598', 0.9), [0, 34, 0], [0, 41, 0], 4.4, 0.1, 4)
  })
  k.at(-54, 0, -44, 0.7, () =>
    terrace(
      k,
      -34,
      34,
      () => ({
        style: styles.stucco(k.pick(['#cbb18a', '#c49a78', '#d6c8a8']), '#5d6f63'),
        floors: 2 + Math.floor(k.rnd() * 3),
      }),
      10,
      [7, 11],
    ),
  )
  const slope = hills(k, {
    a: 'moss',
    b: 'grass',
    tint: '#a3a28a',
    from: 92,
    to: 214,
    high: 58,
    seed: 3.4,
    mix: () => 0.45,
  })
  for (let i = 0; i < 90; i++) {
    const a = k.rnd() * 6.283,
      r = k.range(84, 128),
      x = 24 + Math.cos(a) * r,
      z = 20 + Math.sin(a) * r,
      y = Math.max(r < 118 ? -0.1 : -2, slope(x, z)) - 0.2
    k.chance(0.45) ? cypress(k, x, z, k.range(8, 13), y) : broad(k, x, z, k.range(5, 9), { y, olive: true })
  }
  ground(k, plan, { a: 'grass', b: 'sand', tint: '#9a9b80', mix: (x, z) => 0.3 + roll(x, z, 5) * 0.32 })
  weeds(k, plan, 330, 14, 0.16, lawn)
  return null
}

/** Lift gate across an inlet: piers, gate, bridge and winding houses. */
function barrier(k: Kit, n: number, low: number) {
  const c = mat('concrete', '#9c9b93', 0.9),
    gate = mat('plate', '#4f6b72', 0.65, 0.2),
    span = 11
  for (let i = 0; i <= n; i++) {
    const x = (i - n / 2) * span
    k.box(c, x, low - 1, 0, 2.2, 13 - low, 7)
    k.rod(c, [x, low - 1, 3.5], [x, 7.5, 3.5], 1.1, 1.1, 14, true)
    k.box(mat('sheet', '#8a9698', 0.6, 0.2), x, 12, 0, 3.6, 3, 5.4)
    k.at(x, 0, 2.7, 0, () =>
      pane(k, 0, 13, 1.6, 1.1, { wall: c, trim: c, frame: dark, bars: [2, 1], lit: 0.8 }, 1, 0.08),
    )
    k.lamp(x, 11.4, 4, '#ffd9a2', 3, 30, 1.2)
    k.box(mat('flat', '#ffd9a2', 0.4, 0, Kind.lamp), x, 11.4, 3.7, 0.6, 0.2, 0.3, '')
    if (i === n) continue
    const lift = i % 2 ? 1.6 : 3.4
    k.box(gate, x + span / 2, low + lift, 0.6, span - 2.2, 5.4, 0.35, '')
    for (let q = 0; q < 5; q++)
      k.box(toned(gate, 0.8), x + span / 2, low + lift + 0.2 + q * 1.2, 1, span - 2.2, 0.22, 0.6, '')
    for (let q = 0; q < 6; q++)
      k.box(toned(gate, 0.8), x + 1.6 + q * 1.56, low + lift, 0.95, 0.16, 5.4, 0.4, '')
    for (const e of [1.7, span - 1.7])
      k.wire(metal, [x + e, low + lift + 5.4, 0.6], [x + e, 12.4, 0.6], 0, 0.06, 1)
  }
  k.box(c, 0, 7.6, -2.4, n * span + 2, 0.5, 3.4, '')
  for (const z of [-0.9, -3.9])
    k.at(0, 0, z, 0, () => railing(k, metal, [(-n * span) / 2, 8.1, 0], [(n * span) / 2, 8.1, 0], 1.1, 1.2))
}
function pumps(k: Kit, plan: Plan): Sea {
  const low = -1.35
  // The basin wraps round west, north and east; a dam road closes the south.
  const wet = (x: number, z: number) => z < 32 && (x < 8 || x > 40 || z < 0) && z > -96
  quays(k, plan, low, wet)
  for (const [x0, w] of [
    [-4, 8.06],
    [52, 8.06],
  ] as const)
    k.at(x0, 0, 32, Math.PI, () => quay(k, -w / 2 - 0.1, w / 2 + 0.1, 0, low))
  k.at(-48, 0, 32, Math.PI, () => quay(k, -40, 44, 0, low, false))
  k.at(96, 0, 32, Math.PI, () => quay(k, -44, 40, 0, low, false))
  k.at(24, 0, -46, 0, () => barrier(k, 7, low))
  const pipe = mat('sheet', '#6f8a8c', 0.55, 0.25)
  // Discharge pipes drop from the pump halls into the basin
  for (const x of [12, 19, 29, 36]) {
    k.rod(pipe, [x, 0.9, -0.2], [x, 0.9, -2.6], 0.55, 0.55, 14)
    k.rod(pipe, [x, 1.05, -2.5], [x, low - 0.5, -3.6], 0.55, 0.55, 14)
    k.rod(toned(pipe, 0.8), [x, 0.9, -1.5], [x, 0.9, -1.68], 0.72, 0.72, 14, true)
  }
  const bank = (side: 'W' | 'E') =>
    from(k, side, () =>
      k.at(0, 0, -58, 0, () => {
        k.quad(
          mat('grass', '#8b8f78', 0.95),
          [-90, low - 0.4, 6],
          [90, low - 0.4, 6],
          [90, 4, -4],
          [-90, 4, -4],
        )
        k.quad(
          mat('ashlar', '#8b877d', 0.95),
          [-90, low - 0.4, 6.1],
          [90, low - 0.4, 6.1],
          [90, low + 1.4, 3.4],
          [-90, low + 1.4, 3.4],
        )
        k.quad(mat('grass', '#8b8f78', 0.95), [-90, 4, -4], [90, 4, -4], [90, 4, -44], [-90, 4, -44])
        k.at(0, 4, 0, 0, () => {
          // Tank farm on one side, works on the other
          if (side === 'W')
            for (let i = 0; i < 5; i++) {
              const x = -48 + i * 22,
                r = k.range(6, 8.5),
                t = mat('sheet', k.pick(['#b9bab2', '#a3a8a5']), 0.6, 0.15)
              k.rod(t, [x, 0, -14], [x, 9.5, -14], r, r, 30, true)
              for (const y of [3, 6, 9.4])
                k.rod(toned(t, 0.8), [x, y, -14], [x, y + 0.16, -14], r + 0.12, r + 0.12, 30)
              for (let q = 0; q < 14; q++)
                k.box(
                  metal,
                  x + Math.cos(q * 0.23) * (r + 0.4),
                  q * 0.68,
                  -14 + Math.sin(q * 0.23) * (r + 0.4),
                  0.9,
                  0.06,
                  0.9,
                  '',
                )
              k.lamp(x, 11, -7, '#ffd29a', 2.2, 24, 1.2)
            }
          else {
            shed(k, -24, -8, 0, { w: 34, d: 18, h: 11, skin: mat('corrugated', '#74878a', 0.7, 0.2), lit: 0.9 })
            shed(k, 20, -10, 0, {
              w: 26,
              d: 18,
              h: 9,
              skin: mat('brick', '#aca39a', 0.92),
              roof: 'saw',
              lit: 0.9,
            })
            stack(k, 44, -20, 38, 1.8)
          }
        })
      }),
    )
  bank('W')
  bank('E')
  boat(k, 'tug', -13, low, 14, 0.2, '#1f3040')
  boat(k, 'fisher', 61, low, 9, -0.3, '#a5402b')
  from(k, 'S', () => {
    street(k, -96, 96, -0.6, 7.5, 0, 0.4)
    for (const x of [-21, -2, 17]) streetLamp(k, x, -9, 0, 8, '#ffd19a', 2)
    lorry(k, -13, -3.2, Math.PI / 2, '#9a5a34')
    car(k, 9, -6.4, Math.PI / 2)
    // Rising mains on cradles behind the road
    for (const [y, z] of [
      [1.1, -12.2],
      [1.1, -14],
      [2.7, -13.1],
    ]) {
      k.rod(pipe, [-60, y, z], [60, y, z], 0.62, 0.62, 16)
      for (let x = -56; x < 60; x += 7) k.rod(toned(pipe, 0.75), [x, y, z], [x + 0.2, y, z], 0.8, 0.8, 16, true)
    }
    for (let x = -58; x < 60; x += 5.6) k.box(kerbBox, x, 0, -13.1, 0.7, 0.7, 4.4)
    shed(k, -18, -22, 0, { w: 26, d: 16, h: 8, skin: mat('corrugated', '#7f8d8e', 0.7, 0.2), lit: 1 })
    shed(k, 18, -22, 0, { w: 22, d: 14, h: 7, skin: mat('brick', '#b0a69c', 0.92), lit: 0.9 })
    fence(k, -48, 48, -10.6)
  })
  let last: V3[] | null = null
  for (const [x, z] of [
    [-70, 84],
    [-24, 86],
    [24, 84],
    [74, 78],
    [112, 50],
  ]) {
    const now = pylon(k, x, z, 0.1, 32)
    last?.forEach((p, i) => k.wire(dark, p, now[i], 3, 0.03, 8))
    last = now
  }
  k.at(24, 0, -98, 0, () => k.box(mat('grass', '#7d8270', 0.95), 0, -3, -18, 260, 6.5, 36))
  skyline(k, -2.5, -0.6, 122, 146, 24, [14, 34], greys, 0.7)
  hills(k, {
    a: 'moss',
    b: 'rock',
    tint: '#77796a',
    from: 138,
    to: 214,
    high: 40,
    seed: 7,
    mix: (h) => h * 0.015,
  })
  ground(k, plan, {
    a: 'gravel',
    b: 'grass',
    tint: '#96948a',
    mix: (x, z, e) => 0.42 + roll(x, z) * 0.4 + e * 0.002,
    gone: (_, z) => z < 32,
  })
  return { x0: -140, x1: 190, z0: -118, z1: 32.4, level: low, eye: [24, -8, 58], chop: 1.25, deep: '#2c3f3a' }
}

function departures(k: Kit, plan: Plan): Sea {
  const tower = (lit = 0.6) => ({ ...styles.office(k.pick(['#a7a8a2', '#8e9294', '#b2aa9a'])), lit })
  const block = (side: 'N' | 'S' | 'E' | 'W', half: number, wide: number, near: number) =>
    from(k, side, () => {
      street(k, -half - 60, half + 60, near, wide, Math.max(0, -near - 0.2), 3.4)
      const z = near - wide - 3.4
      k.at(0, 0, z, 0, () => {
        let x = -half - 56
        while (x < half + 50) {
          const w = k.range(13, 24),
            tall = k.chance(0.5)
          house(k, x + w / 2, 0, 0, {
            w: w - 0.2,
            d: 15,
            floors: tall ? 6 + Math.floor(k.rnd() * 5) : 3 + Math.floor(k.rnd() * 3),
            style: tall ? tower() : { ...styles.brick(k.pick(['#bcb0a4', '#a89c90'])), lit: 0.45 },
            ground: 'shop',
            roof: tall ? 'flat' : undefined,
          })
          x += w
        }
      })
      for (let x = -half + 3; x <= half; x += 14) streetLamp(k, x, z + 0.6, 0, 8, '#ffcf98', 1.9)
      for (let x = -half + 9; x <= half; x += 14) broad(k, x, z + 1.3, k.range(5.5, 7.5))
    })
  block('N', 28, 8, -3)
  block('E', 20, 7.5, -0.5)
  block('W', 20, 7.5, -0.5)
  from(k, 'N', () => {
    for (const x of [-22, -15.5, 3, 9.5, 22]) car(k, x, -4.2, Math.PI / 2)
    zebra(k, -5, -3, 8)
    bus(k, -34, -8.4, -Math.PI / 2, '#3f6d78', 0.9)
  })
  from(k, 'E', () => {
    for (const x of [-14, -8, 11]) car(k, x, -6.9, -Math.PI / 2)
  })
  from(k, 'W', () => {
    for (const x of [-12, 0, 6]) car(k, x, -6.9, Math.PI / 2)
  })
  // South: coach stands under canopies, then the avenue
  from(k, 'S', () => {
    pave(k, 'asphalt', 'road', -70, 70, -26, 0, -0.03, '#96969a', 0.3)
    const paint = ['#c9c6ba', '#3f6d78', '#8f3f2f', '#c9c6ba', '#46566e', '#b98a3a']
    for (let i = 0; i < 6; i++) {
      const x = -25 + i * 10
      bus(k, x, -12.5, Math.PI, paint[i], i === 2 ? 1 : 0.25)
      // Island with a canopy on two posts
      const c = x + 5
      k.box(kerbBox, c, -0.04, -12.5, 2, 0.2, 14)
      for (const z of [-7.5, -17.5]) k.rod(metal, [c, 0.15, z], [c, 3.7, z], 0.11, 0.11, 10)
      k.box(mat('sheet', '#8a9496', 0.5, 0.3), c, 3.7, -12.5, 3.4, 0.16, 14.6, '')
      k.box(mat('flat', '#fff0d0', 0.4, 0, Kind.lamp), c, 3.66, -12.5, 0.24, 0.04, 11, '')
      for (const z of [-8, -12.5, -17]) k.lamp(c, 3.4, z, '#ffe6bd', 1.1, 13, z === -12.5 ? 0.5 : 0)
      k.box(dark, c, 2.55, -5.9, 1.5, 0.55, 0.16, '')
      k.box(mat('flat', '#f0a23c', 0.5, 0, Kind.sign), c - 0.2, 2.72, -5.81, 0.8, 0.13, 0.02, '')
      k.box(mat('flat', '#f0a23c', 0.5, 0, Kind.sign), c + 0.5, 2.72, -5.81, 0.22, 0.2, 0.02, '')
    }
    k.at(0, 0, -26, 0, () => {
      street(k, -92, 92, -2.4, 9, 2.4, 3)
      let x = -86
      while (x < 80) {
        const w = k.range(15, 26)
        house(k, x + w / 2, -14.6, 0, {
          w: w - 0.2,
          d: 16,
          floors: 5 + Math.floor(k.rnd() * 7),
          style: tower(0.7),
          ground: 'shop',
          roof: 'flat',
        })
        x += w
      }
      for (let i = -3; i <= 3; i++) streetLamp(k, i * 13, -13.6, 0, 8.5, '#ffcf98', 2)
    })
  })
  skyline(k, 0, 6.28, 90, 132, 62, [22, 58], greys, 0.8)
  ground(k, plan, { a: 'asphalt', b: 'slabs', tint: '#95948f', mix: (x, z) => 0.3 + roll(x, z) * 0.35 })
  return null
}

function lighthouse(k: Kit, x: number, z: number, h: number) {
  k.at(x, 0, z, 0, () => {
    const w = mat('plaster', '#d6d2c6', 0.85),
      r = mat('plaster', '#a03c2c', 0.85)
    for (let i = 0; i < 5; i++)
      k.rod(i % 2 ? r : w, [0, (h * i) / 5, 0], [0, (h * (i + 1)) / 5, 0], 2.7 - i * 0.26, 2.44 - i * 0.26, 22)
    k.rod(kerbBox, [0, h, 0], [0, h + 0.35, 0], 2.3, 2.3, 22, true)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.283
      k.bar(
        dark,
        [Math.cos(a) * 1.05, h + 0.3, Math.sin(a) * 1.05],
        [Math.cos(a) * 1.05, h + 2.4, Math.sin(a) * 1.05],
        0.08,
      )
      k.bar(
        dark,
        [Math.cos(a) * 2.2, h + 0.3, Math.sin(a) * 2.2],
        [Math.cos(a) * 2.2, h + 1.4, Math.sin(a) * 2.2],
        0.05,
      )
    }
    k.rod(mat('flat', '#fff3d0', 0.3, 0, Kind.sign), [0, h + 0.6, 0], [0, h + 2, 0], 0.6, 0.6, 14, true)
    k.rod(r, [0, h + 2.4, 0], [0, h + 3.8, 0], 1.4, 0.1, 14, true)
    k.lamp(0, h + 1.4, 0, '#fff0cc', 9, 60, 4.6)
  })
}
function pier(k: Kit, plan: Plan): Sea {
  const low = -1.6
  const wet = (x: number, z: number) =>
    (x < 8 && z < 24) || (x > 48 && z < 24) || z < 0 || ((x < 0 || x > 56) && z < 24)
  quays(k, plan, low, wet)
  for (const [x, w] of [
    [-46, 92],
    [102, 92],
  ] as const)
    k.at(x, 0, 24, Math.PI, () => quay(k, -w / 2, w / 2, 0, low, Math.abs(x) < 50))
  // Finger piers on timber piles, boats alongside
  const wood = mat('boards', '#9d907e', 0.95)
  const jetty = (x: number, z0: number, z1: number) => {
    k.box(wood, x, -0.75, (z0 + z1) / 2, 2.4, 0.16, z1 - z0, '')
    for (let z = z0 + 1; z < z1; z += 3)
      for (const e of [-1.15, 1.15])
        k.rod(toned(wood, 0.6), [x + e, low - 1, z], [x + e, 0.25, z], 0.15, 0.15, 8, true)
    for (let z = z0 + 3; z < z1; z += 9) {
      k.rod(metal, [x + 1, -0.6, z], [x + 1, 2.2, z], 0.04, 0.04, 6)
      k.box(mat('flat', '#ffd49c', 0.4, 0, Kind.lamp), x + 1, 2.2, z, 0.22, 0.2, 0.22, '')
      k.lamp(x + 1, 2.4, z, '#ffc688', 1.1, 13, 0.6)
    }
  }
  jetty(-10, -20, 24)
  jetty(66, -14, 24)
  jetty(28, -36, -0.3)
  boat(k, 'fisher', -7, low, 12, 0.05, '#2a5c92')
  boat(k, 'yacht', -13.4, low, 2, Math.PI, '#e9e8e2')
  boat(k, 'fisher', 3.8, low, 17, 0, '#a5402b')
  boat(k, 'tug', 70.2, low, 8, 0.02, '#1f3040')
  boat(k, 'cruiser', 62.6, low, 15, 0, '#1d3552')
  boat(k, 'fisher', 24.6, low, -14, 0.05, '#c99a2c')
  boat(k, 'ferry', 33.8, low, -22, 0, '#1f6f78')
  // Breakwater with the light at its end
  for (let i = 0; i < 84; i++) {
    const t = i / 84
    boulder(
      k,
      -74 + t * 78 + k.range(-2, 2),
      low + k.range(0, 1.5),
      -66 - Math.sin(t * 2) * 9 + k.range(-3, 3),
      k.range(1.5, 2.8),
      '#6f6e6b',
    )
  }
  lighthouse(k, 6, -73, 17)
  ship(k, 78, -84, low, 92, '#23303a', 'boxes', 0.25)
  // Across the channel: the old station's glass roof, lit, where the story goes next
  k.at(-44, 0, -112, 0.35, () => {
    k.box(mat('ashlar', '#78746a', 0.9), 0, -3, -14, 170, 4.4, 30)
    k.at(12, 1.4, -2, 0, () => glasshouse(k, 44, 16, 9))
    k.at(-34, 1.4, -4, 0, () => terrace(k, -24, 16, () => ({ style: townHouse(k), floors: 3 }), 10))
    for (let x = -70; x < 80; x += 15) k.lamp(x, 6, 1, '#ffbd78', 2.4, 22, 1.3)
  })
  skyline(k, -2.9, -0.2, 128, 150, 28, [9, 26], warms, 0.8)
  from(k, 'S', () => {
    street(k, -96, 96, -0.5, 8, 0, 2.6)
    shed(k, -22, -12, 0, { w: 26, d: 18, h: 8, skin: mat('boards', '#a29b8c', 0.95), lit: 0.8 })
    shed(k, 9, -12, 0, { w: 24, d: 18, h: 9.5, skin: mat('brick', '#aca097', 0.92), lit: 0.8 })
    k.at(0, 0, -11.2, 0, () =>
      terrace(
        k,
        26,
        84,
        () => ({ style: townHouse(k), floors: 3, ground: k.chance(0.5) ? 'shop' : 'plain' }),
        11,
      ),
    )
    for (const x of [-24, -6, 12]) streetLamp(k, x, -10.4, 0, 7.5)
    for (const x of [-15, 0, 18]) car(k, x, -7.3, Math.PI / 2)
    k.at(0, 0, -11.2, 0, () => terrace(k, -84, -40, () => ({ style: townHouse(k), floors: 3 }), 11))
  })
  for (const s of [-1, 1])
    k.at(28 + s * 44, 0, 34, s > 0 ? -0.4 : 0.4, () => {
      // Drying nets, pots and a boat hauled out
      boat(k, 'fisher', -4, 0.9, 0, 1.2, '#2d6a57')
      for (const e of [-2, 2]) k.box(wood, -4 + e, 0, 0, 0.3, 0.9, 1.4)
      pallets(k, 3, 2, 6)
      drums(k, 5, -1, 6)
    })
  skyline(k, 0.4, 2.8, 86, 112, 22, [8, 20], warms, 0.6)
  ground(k, plan, {
    a: 'pavers',
    b: 'asphalt',
    tint: '#98948b',
    mix: (x, z) => 0.45 + roll(x, z) * 0.4,
    gone: (x, z) => z < 24 && (wet(x, z) || x < 0 || x > 56),
  })
  return { x0: -180, x1: 236, z0: -190, z1: 24.4, level: low, eye: [28, -10, 72], chop: 1.35, deep: '#1f3238' }
}
/** Iron and glass hall, long side along x. */
function glasshouse(k: Kit, w: number, d: number, h: number) {
  const iron = mat('flat', '#a9b0a6', 0.5, 0.4),
    n = Math.round(w / 3.6)
  const glass = mat('flat', '#8d958c', 0.12, 0.25)
  k.foot(w, d)
  k.box(mat('ashlar', '#b0a690', 0.9), 0, 0, 0, w, 0.9, d)
  const arc = (t: number): [number, number] => {
    const a = Math.PI * t
    return [(-Math.cos(a) * d) / 2, h * 0.55 + Math.sin(a) * h * 0.55]
  }
  for (let i = 0; i <= n; i++) {
    const x = -w / 2 + (w * i) / n
    for (const s of [-1, 1]) k.bar(iron, [x, 0.9, (s * d) / 2], [x, h * 0.55, (s * d) / 2], 0.16)
    for (let j = 0; j < 8; j++) {
      const [z0, y0] = arc(j / 8),
        [z1, y1] = arc((j + 1) / 8)
      k.bar(iron, [x, y0, z0], [x, y1, z1], 0.14)
      if (i < n) {
        k.quad(
          toned(glass, k.range(0.8, 1.15)),
          [x, y0, z0],
          [x + w / n, y0, z0],
          [x + w / n, y1, z1],
          [x, y1, z1],
        )
        k.bar(iron, [x, y1, z1], [x + w / n, y1, z1], 0.07)
      }
    }
    if (i < n)
      for (const s of [0, Math.PI])
        k.at(0, 0, 0, s, () =>
          pane(
            k,
            (s ? -1 : 1) * (x + w / n / 2),
            0.95,
            w / n - 0.2,
            h * 0.55 - 1,
            { wall: iron, trim: iron, frame: iron, bars: [3, 3], lit: 1 },
            1,
            -d / 2 + 0.05,
          ),
        )
  }
}

function glass(k: Kit, plan: Plan): Sea {
  const paint = { paint: '#26443a', band: '#cdbf98', lit: 0.92 }
  /** Platform with awning; the train stands beyond it. */
  const platform = (half: number, z0: number, deep: number) => {
    pave(k, 'slabs', 'pavers', -half, half, z0 - deep, z0, 0.02, '#b3aa98', 0.2)
    const edge = z0 - deep
    k.box(mat('concrete', '#c0bcae', 0.85), 0, -0.9, edge + 0.3, half * 2, 0.94, 0.62)
    k.box(mat('flat', '#d4b13c', 0.8), 0, 0.045, edge + 0.95, half * 2, 0.012, 0.13)
    const iron = mat('flat', '#3c5a4d', 0.5, 0.4),
      c = z0 - deep * 0.45
    for (let x = -half + 4; x < half; x += 7) {
      if (Math.abs(x) > 62) continue
      k.rod(iron, [x, 0, c], [x, 0.5, c], 0.2, 0.15, 10)
      k.rod(iron, [x, 0.5, c], [x, 3.9, c], 0.11, 0.09, 10)
      for (const s of [-1, 1]) {
        k.bar(iron, [x, 3.1, c], [x, 4.15, c + s * 1.5], 0.07)
        k.bar(iron, [x, 4, c], [x, 4.4, c + s * 2.6], 0.12)
      }
      k.box(mat('flat', '#ffdca6', 0.4, 0, Kind.lamp), x + 3.5, 3.45, c, 0.32, 0.3, 0.32, '')
      k.rod(iron, [x + 3.5, 3.75, c], [x + 3.5, 4.1, c], 0.02, 0.02, 5)
      k.lamp(x + 3.5, 3.5, c, '#ffc988', 1.5, 15, 0.7)
      if (k.chance(0.5)) {
        // Bench
        const wood = mat('boards', '#c0a47c', 0.8)
        for (let i = 0; i < 3; i++) k.box(wood, x + 3.4, 0.44, c - 0.2 + i * 0.16, 1.9, 0.04, 0.13, '')
        for (let i = 0; i < 2; i++) k.box(wood, x + 3.4, 0.62 + i * 0.17, c - 0.3, 1.9, 0.12, 0.035, '')
        for (const e of [-0.8, 0.8]) k.box(iron, x + 3.4 + e, 0, c - 0.08, 0.07, 0.85, 0.5)
      }
    }
    const l = Math.min(half, 62)
    for (const s of [-1, 1]) {
      k.quad(
        mat('sheet', '#7c8783', 0.6, 0.2),
        [-l, 4.2, c],
        [l, 4.2, c],
        [l, 4.62, c + s * 2.9],
        [-l, 4.62, c + s * 2.9],
      )
      // Pierced valance
      for (let x = -l; x < l; x += k.gap(x, c) < 20 ? 0.3 : 1.2)
        k.quad(
          mat('flat', '#b9b29c', 0.8),
          [x, 4.28, c + s * 2.9],
          [x + 0.24, 4.28, c + s * 2.9],
          [x + 0.24, 4.68, c + s * 2.9],
          [x, 4.68, c + s * 2.9],
        )
    }
    return edge
  }
  // The last train waits along the south platform; others stable beyond
  from(k, 'S', () => {
    k.at(0, -0.9, 0, 0, () => {
      track(k, -112, 112, -8.6, 0.2, true)
      track(k, -112, 112, -13.6, 0.2, true)
      for (let i = -3; i <= 3; i++)
        coach(k, i * 23.1, -8.6, 0.42, { ...paint, front: i === 3 ? 1 : i === -3 ? -1 : 0 })
      for (let i = -1; i <= 2; i++)
        coach(k, i * 23.1 + 9, -13.6, 0.42, { paint: '#6a3230', band: '#c9bfa6', lit: 0.1 })
    })
    platform(76, 0, 6.6)
    for (let x = -84; x < 90; x += 24) k.at(0, -0.9, 0, 0, () => catenaryMast(k, x, -16, 2.4))
    // Retaining wall and the town above it
    k.box(mat('brick', '#aea196', 0.93), 0, -1, -19, 224, 5, 1, 'z')
    k.at(0, 0, -30, 0, () =>
      terrace(
        k,
        -92,
        92,
        () => ({
          style: k.chance(0.4) ? styles.brick('#bdb0a2') : townHouse(k),
          floors: 4 + Math.floor(k.rnd() * 2),
        }),
        12,
      ),
    )
  })
  // East: the station building and its clock
  from(k, 'E', () => {
    pave(k, 'slabs', 'pavers', -28, 28, -9, 0, 0, '#b0a795', 0.2)
    house(k, -6, -13, 0, { w: 40, d: 13, floors: 3, style: { ...styles.villa('#c9b48e'), lit: 0.5 } })
    for (const x of [-22, -11, 0, 11, 22]) streetLamp(k, x, -8.6, 0, 6, '#ffc988', 1.4)
    k.at(-6, 0, -14, 0, () => {
      const m = mat('ashlar', '#c1b190', 0.88)
      k.box(m, 0, 0, 0, 5.4, 24, 5.4)
      k.box(toned(m, 0.8), 0, 0, 0, 5.9, 1.1, 5.9)
      const trim = { wall: m, trim: m, frame: mat('flat', '#3d5348', 0.5, 0.2), lit: 1 }
      k.at(0, 0, 2.75, 0, () => {
        pane(k, 0, 1.1, 2, 2.7, { ...trim, bars: [2, 3] }, 2, 0.02)
        for (const y of [7, 11.5]) pane(k, 0, y, 1, 2.2, { ...trim, bars: [2, 3] }, 2, 0.02)
      })
      for (const y of [5.4, 10.4]) k.box(toned(m, 1.05), 0, y, 0, 5.8, 0.32, 5.8, '')
      k.box(toned(m, 1.05), 0, 17.4, 0, 6, 0.5, 6, '')
      for (const s of [0, 1, 2, 3])
        k.at(0, 0, 0, (s * Math.PI) / 2, () => {
          k.rod(
            mat('flat', '#efe4c4', 0.5, 0, Kind.sign),
            [0, 20.6, 2.72],
            [0, 20.6, 2.76],
            1.65,
            1.65,
            32,
            true,
          )
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * 6.283
            k.bar(
              dark,
              [Math.cos(a) * 1.25, 20.6 + Math.sin(a) * 1.25, 2.78],
              [Math.cos(a) * 1.5, 20.6 + Math.sin(a) * 1.5, 2.78],
              0.09,
            )
          }
          // Seven minutes to six
          k.bar(dark, [0, 20.6, 2.79], [-0.08, 19.75, 2.79], 0.13)
          k.bar(dark, [0, 20.6, 2.8], [-0.86, 21.45, 2.8], 0.08)
        })
      k.rod(mat('shingle', '#5d6f68', 0.7), [0, 24, 0], [0, 30, 0], 4.1, 0.1, 4)
      k.lamp(0, 20.6, 4, '#ffe0a8', 1.4, 16, 2)
    })
    for (const x of [-20, 20]) broad(k, x, -5, 7, { warm: 0.4 })
  })
  // North and west: the public garden
  from(k, 'N', () => {
    pave(k, 'gravel', 'sand', -30, 30, -7.5, -4, -0.02, '#bdb39c', 0.35)
    hedge(k, -24, 24, -2.4, 0.8, 0.8)
    for (let x = -24; x <= 24; x += 12) streetLamp(k, x, -8.1, 0, 4.4, '#ffd29a', 1)
    k.at(0, 0, -27, 0, () => glasshouse(k, 34, 12, 8))
    for (let i = 0; i < 15; i++) broad(k, k.range(-46, 46), k.range(-22, -10), k.range(7, 12), { warm: 0.35 })
  })
  from(k, 'W', () => {
    pave(k, 'gravel', 'sand', -30, 30, -8, -4.4, -0.02, '#bdb39c', 0.35)
    hedge(k, -28, -3, -2.6, 0.8, 0.8)
    hedge(k, 3, 28, -2.6, 0.8, 0.8)
    fountain(k, 0, -13)
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) cypress(k, s * (6 + i * 6), -10, k.range(6, 8.5))
    for (let i = 0; i < 20; i++) broad(k, k.range(-46, 46), k.range(-46, -17), k.range(7, 13), { warm: 0.35 })
  })
  k.at(-66, 0, -40, 0.9, () => terrace(k, -46, 46, () => ({ style: townHouse(k), floors: 4 }), 12))
  skyline(k, 0, 6.28, 92, 124, 44, [12, 26], warms, 0.6)
  hills(k, {
    a: 'moss',
    b: 'rock',
    tint: '#8f8d78',
    from: 128,
    to: 214,
    high: 50,
    seed: 6,
    mix: (h) => h * 0.012,
  })
  ground(k, plan, {
    a: 'grass',
    b: 'soil',
    tint: '#99a07c',
    mix: (x, z) => 0.24 + roll(x, z, 3) * 0.3,
    // The railway runs in a shallow cutting
    high: (_x, z) => (z > 62 && z < 74.5 ? -0.95 : z > 74.5 ? 3 : 0),
    gone: (_, z) => z > 56 && z < 62,
  })
  weeds(k, plan, 260, 13, 0.17, ['#7b8348', '#8d8c50'], undefined, (_x, z) => z > 55)
  return null
}

export const districts: Record<Plan['raid']['id'], ((k: Kit, plan: Plan) => Sea) | null> = {
  dock,
  surgery,
  cold,
  rail,
  ridge,
  refuge,
  estate,
  // All below ground
  archive: null,
  pumps,
  departures,
  pier,
  glass,
}
