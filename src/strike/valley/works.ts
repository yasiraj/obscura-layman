/** Invented works, rail bridge, airfield and village of Tarn Valley: game scenery only. */
import type { Shape, V } from '../site/shape'
import { random } from '../util'
import { DECK, FLOOR, RAIL, river } from './land'
import { PLACES, RUNWAY, SPAN, type valleyPlan } from './plan'

export type Spot = {
  id: string
  name: string
  kind: 'infrastructure' | 'building'
  side: 'rival' | 'civilian'
  x: number
  y: number
  z: number
  half: V
  hp: number
}
export type Kit = { stone: Shape; clad: Shape; steel: Shape }
const TAU = Math.PI * 2
const F = FLOOR

export const spots: Spot[] = [
  {
    id: 'factory',
    name: 'Drone factory',
    kind: 'building',
    side: 'rival',
    x: PLACES.factory.x,
    y: F,
    z: PLACES.factory.z,
    half: [114, 25, 66],
    hp: 320,
  },
  {
    id: 'bridge',
    name: 'Rail bridge',
    kind: 'infrastructure',
    side: 'rival',
    x: PLACES.bridge.x,
    y: DECK - 6,
    z: RAIL,
    half: [SPAN, 9, 8],
    hp: 240,
  },
  {
    id: 'hangars',
    name: 'Airfield hangars',
    kind: 'building',
    side: 'rival',
    x: PLACES.hangars.x,
    y: F,
    z: PLACES.hangars.z,
    half: [156, 11, 30],
    hp: 260,
  },
  {
    id: 'depot',
    name: 'Fuel depot',
    kind: 'infrastructure',
    side: 'rival',
    x: PLACES.depot.x,
    y: F,
    z: PLACES.depot.z,
    half: [58, 9, 36],
    hp: 110,
  },
  {
    id: 'control',
    name: 'Control tower',
    kind: 'building',
    side: 'rival',
    x: PLACES.control.x,
    y: F,
    z: PLACES.control.z,
    half: [18, 17, 12],
    hp: 100,
  },
  {
    id: 'village',
    name: 'Tarn village',
    kind: 'building',
    side: 'civilian',
    x: PLACES.village.x,
    y: F + 1,
    z: PLACES.village.z,
    half: [175, 10, 118],
    hp: 200,
  },
]

export function buildWorks(kit: Kit, rim: Shape, plan: ReturnType<typeof valleyPlan>) {
  const { stone, clad } = kit
  let steel = kit.steel
  const all = [stone, clad, steel],
    { height } = plan.land
  const rnd = random(1907),
    span = (a: number, b: number) => a + (b - a) * rnd()
  const tone = (s: Shape, r: number, g = r, b = r, lit = 0) => {
    s.tone = [r, g, b]
    s.lit = lit
  }
  const shade = (k: number, v = 0.1) => {
    const n = k * 0.78 * span(1 - v, 1 + v)
    tone(stone, n * 0.97, n * 0.99, n)
  }
  const window = (share = 0.55, dark = 0.026) =>
    tone(steel, dark, dark * 1.4, dark * 1.8, rnd() < share ? span(0.35, 0.8) : 0)
  const lamp = (k = 1) => tone(steel, 0.8, 0.5, 0.24, k * 0.62)
  const pools: [number, number, number, number][] = []
  const masts: { x: number; z: number; r: number; top: number }[] = []
  const slot = (id: string) => spots.findIndex((s) => s.id === id) + 1

  /** Pieces of a target fall in three stages: near one of three holes first, as rigid slabs or rubble at the end. */
  function begin(id: string, heap: number, top: number, slab: V, stump = 0.1) {
    const s = spots[slot(id) - 1]
    const holes = [0, 1, 2].map((i) => [
      [-0.55, 0.5, 0.1][i] + span(-0.15, 0.15),
      span(0.3, 0.75),
      span(0.2, 0.9),
    ])
    const slabs = new Map<string, { pivot: V; rest: number; delay: number; seed: number; out: number }>()
    for (const k of all) {
      k.target = slot(id)
      k.piece = null
      k.rule = (x, y, z) => {
        const up = (y - s.y) / top,
          u = (x - s.x) / s.half[0],
          w = (z - s.z) / s.half[2]
        let stage = up < stump * (0.4 + rnd()) ? 0 : 3
        holes.forEach((h, i) => {
          if (
            stage &&
            Math.hypot((u - h[0]) * (s.half[0] / 40), (up - h[1]) * 1.1, (w - h[2]) * 0.8) < 0.5 + rnd() * 0.2
          )
            stage = i ? 2 : 1
        })
        if (stage === 3 && rnd() < 0.66) {
          const key = `${Math.floor(x / slab[0])},${Math.floor(y / slab[1])},${Math.floor(z / slab[2])}`
          let c = slabs.get(key)
          if (!c)
            slabs.set(
              key,
              (c = {
                pivot: [x, y, z],
                rest: s.y + rnd() * heap * 0.5,
                delay: rnd() * 0.9 + (1 - up) * 0.15,
                seed: rnd(),
                out: -7 * (0.2 + rnd()),
              }),
            )
          return { ...c, stage }
        }
        return {
          pivot: [x, y, z],
          rest: s.y + rnd() * heap,
          stage,
          delay: rnd() * 0.6,
          seed: rnd(),
          out: 8 * rnd(),
        }
      }
    }
    return s
  }
  const still = () => {
    for (const k of all) {
      k.target = 0
      k.piece = null
      k.rule = (x, y, z) => ({ pivot: [x, y, z], rest: y, stage: 0, delay: 0, seed: 0, out: 0 })
    }
  }
  /** Broken concrete, sheets and dust under a wreck, unseen until its walls give way */
  function rubble(
    id: string,
    x: number,
    z: number,
    w: number,
    l: number,
    y: number,
    n: number,
    high: number,
    r0 = 1,
  ) {
    for (const k of all) k.target = slot(id)
    for (let i = 0; i < n; i++) {
      const px = x + span(-w, w),
        pz = z + span(-l, l),
        r = r0 * (0.3 + 1.5 * rnd() ** 2.4),
        stage = i % 5 === 0 ? 6 : i % 5 === 1 ? 7 : 5
      const metal = i % 3 === 0,
        k = metal ? (i % 2 ? clad : steel) : stone
      k.piece = {
        pivot: [px, y + high * span(0.1, 0.8), pz],
        rest: y + r * 0.3 + rnd() * 1.4,
        stage,
        delay: rnd(),
        seed: rnd(),
        out: span(1, 14),
      }
      if (k === clad) tone(clad, span(1, 2.2))
      else if (metal) tone(steel, 0.17, 0.1, 0.07)
      else shade(1.15, 0.3)
      const t = rnd() * TAU,
        c = Math.cos(t),
        q = Math.sin(t),
        long = metal ? span(1, 2.6) : 1,
        broad = k === steel ? 0.12 : 0.8
      k.slab(
        k.piece.pivot,
        [c * r * long, 0, q * r * long],
        [0, metal ? 0.06 : r * 0.55, 0],
        [-q * r * broad, 0, c * r * broad],
      )
    }
    for (let i = 0, m = Math.max(3, Math.round((w * l) / 420)); i < m; i++) {
      const px = x + span(-w, w) * 0.85,
        pz = z + span(-l, l) * 0.8
      stone.piece = {
        pivot: [px, y, pz],
        rest: y,
        stage: i % 4 ? 5 : 7,
        delay: rnd() * 0.6 + 0.3,
        seed: rnd(),
        out: 99,
      }
      shade(0.95, 0.14)
      stone.mound(px, y, pz, span(9, 20) * r0, span(1.4, 4.4) * r0, rnd() * 9)
    }
    for (const k of all) k.piece = null
  }
  /** Lamp on a post, with its painted pool of light */
  function post(x: number, z: number, h = 9, r = 26, y = height(x, z)) {
    tone(steel, 0.16)
    steel.beam([x, y - 0.4, z], [x, y + h, z], 0.22)
    lamp(1)
    steel.box(x, y + h, z, 1.5, 0.35, 0.7, rnd() * 3)
    pools.push([x, z, r, 0.8])
  }

  // ---------------------------------------------------------------- drone factory
  {
    const s = begin('factory', 11, 50, [10, 6.5, 12], 0.17),
      { x, y } = s
    const front = -486,
      W = 212,
      H = 27,
      cols = 24,
      bay = W / cols
    const doors = [-80, -27, 27, 80]
    const open = (px: number, h: number) => h < 18 && doors.some((d) => Math.abs(px - x - d) < 14)
    // Front wall of cast bays, with deep doorways
    for (let i = 0; i < cols; i++)
      for (let f = 0; f < 6; f++) {
        const px = x - W / 2 + (i + 0.5) * bay,
          py = f * 4.5
        if (open(px, py)) continue
        shade(1.25 - (f === 5 ? 0.2 : 0), 0.06)
        stone.box(px, y + py, front - 1, bay - 0.03, 4.5, 2.2)
        if (f === 4 && i % 2) {
          window(0.8)
          steel.box(px, y + py + 1.4, front + 0.16, bay * 0.66, 1.8, 0.16)
        }
      }
    for (const d of [-106, -53.5, 0, 53.5]) {
      shade(1.05)
      for (let f = 0; f < 3; f++) stone.box(x + d, y + f * 9.6, front + 0.8 - f * 0.7, 2.6, 9.6, 5.4 - f * 1.4)
    }
    shade(0.95)
    for (let i = 0; i < 12; i++) stone.box(x - W / 2 + ((i + 0.5) * W) / 12, y + H, front - 1, W / 12, 1.5, 4.4)
    for (const [n, d] of doors.entries()) {
      const px = x + d
      // Lit hall behind each door: floor, back wall, ceiling lamps, a machine or two
      tone(stone, 1.5, 1.35, 1.1)
      stone.box(px, y + 0.02, front - 17, 27, 0.2, 32)
      stone.box(px, y, front - 33, 27, 18, 1)
      for (const o of [-1, 1]) stone.box(px + o * 13.8, y, front - 17, 0.8, 18, 31)
      for (let k = 0; k < 4; k++) {
        lamp(0.9)
        steel.box(px, y + 16.4, front - 5 - k * 7.5, 20, 0.35, 1)
      }
      lamp(0.2)
      steel.box(px, y + 2, front - 32.3, 25, 12, 0.2)
      tone(steel, 0.4, 0.27, 0.03)
      for (const o of [-1, 1]) steel.box(px + o * 13.4, y, front + 0.6, 1.1, 18.2, 1.3)
      steel.box(px, y + 17.6, front + 0.6, 28, 1.2, 1.4)
      for (const o of [-1, 1])
        for (let f = 0; f < 4; f++) {
          shade(1.2, 0.06)
          stone.box(px + o * 16.4, y + f * 4.5, front - 1, 5, 4.48, 2.1)
        }
      tone(clad, 1.25, 1.45, 1.6)
      const wide = [5, 9.5, 3.5, 7][n]
      for (const o of [-1, 1])
        for (let k = 0; k < 4; k++)
          clad.box(px + o * (13 - wide / 2), y + k * 4.4, front + 1 + (o > 0 ? 0.5 : 0), wide, 4.35, 0.4)
      for (let k = 0; k < 5; k++) {
        tone(steel, 0.12, 0.14, 0.15)
        steel.box(px + span(-8, 8), y, front - span(8, 28), span(2, 5), span(1.5, 5), span(2, 4))
      }
      lamp(1)
      steel.box(px, y + 20, front + 1.3, 3, 0.7, 0.8)
      pools.push([px, front + 14, 36, 1], [px, front + 30, 46, 0.55])
    }
    // Saw-tooth roof with north glass over the assembly hall
    for (let t = 0; t < 7; t++)
      for (let i = 0; i < 16; i++) {
        const px = x - W / 2 + ((i + 0.5) * W) / 16,
          z0 = front - 4 - t * 8.4,
          k = span(0.9, 1.08)
        tone(clad, 1.35 * k, 1.4 * k, 1.45 * k)
        clad.slab([px, y + H + 3, z0 - 4.2], [W / 32 - 0.03, 0, 0], [0, 2.1, -4.2], [0, 0.1, 0.05])
        window(0.75)
        steel.slab([px, y + H + 3, z0 - 8.3], [W / 32 - 0.2, 0, 0], [0, 2, 0], [0, 0, 0.1])
      }
    for (const o of [-1, 1])
      for (let i = 0; i < 7; i++)
        for (let f = 0; f < 5; f++) {
          shade(1.2, 0.07)
          stone.box(x + (o * W) / 2, y + f * 5.6, front - 6 - i * 9, 1.6, 5.6, 8.98)
        }
    // Tall rear block, cast against the rock
    for (let i = 0; i < 20; i++)
      for (let f = 0; f < 7; f++) {
        const px = x - 100 + (i + 0.5) * 10,
          high = 4 + (i > 4 && i < 15 ? 3 : i > 1 && i < 18 ? 2 : 0)
        if (f >= high) continue
        shade(1.12 + (f % 2) * 0.06, 0.05)
        stone.box(px, y + 14 + f * 6, front - 66, 9.97, 6, 3)
        if (f > 2 && f < high - 1) {
          window(0.45)
          steel.box(px, y + 16.4 + f * 6, front - 64.3, 6.6, 1.7, 0.3)
        }
        if (f === high - 1) {
          shade(0.8)
          for (let q = 0; q < 6; q++) stone.box(px, y + 20 + f * 6, front - 70 - q * 11, 10, 1.4, 11)
        }
      }
    for (let i = 0; i < 9; i++) {
      shade(0.98)
      for (let f = 0; f < 4; f++)
        stone.box(x - 88 + i * 22, y + 14 + f * 9, front - 63 + (3 - f) * 1.2, 3, 9, 6 - f)
    }
    // Fans, ducts and roof plant
    for (let i = 0; i < 7; i++) {
      const px = x - 78 + i * 26,
        pz = front - 76
      tone(steel, 0.34, 0.36, 0.37)
      steel.lathe(
        px,
        pz,
        [
          [3.4, y + (i > 1 && i < 5 ? 57 : 45)],
          [3.4, y + (i > 1 && i < 5 ? 61 : 50)],
          [2.6, y + (i > 1 && i < 5 ? 61 : 50)],
          [0, y + (i > 1 && i < 5 ? 59.6 : 48.6)],
        ],
        14,
      )
    }
    for (let i = 0; i < 6; i++) {
      tone(steel, 0.3, 0.29, 0.27)
      steel.tube(
        [x - 96 + i * 2.4, y + 29, front - 8],
        [x - 96 + i * 2.4, y + 29 + (i % 2), front - 64],
        0.8,
        8,
      )
    }
    // Stair tower on the east corner
    for (let f = 0; f < 10; f++) {
      shade(1.35, 0.05)
      stone.box(x + 99, y + f * 4.6, front - 7, 14, 4.58, 14)
      if (f > 1)
        for (const q of [-3.6, 0, 3.6]) {
          window(0.7)
          steel.box(x + 99 + q, y + f * 4.6 + 1.4, front + 0.1, 2, 1.7, 0.3)
        }
    }
    lamp(1)
    steel.box(x + 99, y + 46, front - 7, 1, 1.2, 1)
    // Chimneys and silos on the west side
    for (const [px, pz, h] of [
      [x - 124, front - 44, 74],
      [x - 124, front - 62, 66],
    ]) {
      for (let l = 0; l < 8; l++) {
        shade(1.4, 0.05)
        if (l > 6) tone(stone, 1, 0.3, 0.22)
        const q = (k: number) => 4.4 - 1.9 * k
        stone.lathe(
          px,
          pz,
          [
            [q(l / 8), y + (h * l) / 8],
            [q((l + 1) / 8), y + (h * (l + 1)) / 8],
          ],
          16,
          l < 7,
        )
      }
      lamp(0.0)
      tone(steel, 1, 0.12, 0.06, 0.9)
      for (const a of [0, 2.1, 4.2])
        steel.box(px + Math.cos(a) * 2.7, y + h - 2, pz + Math.sin(a) * 2.7, 0.7, 0.7, 0.7)
    }
    for (let i = 0; i < 4; i++) {
      const pz = front - 4 - i * 9.4
      tone(clad, 2.1, 2.1, 2.05)
      clad.lathe(
        x - 122,
        pz,
        [
          [4.2, y + 5],
          [4.2, y + 24],
          [0.5, y + 28],
        ],
        16,
      )
      tone(steel, 0.2)
      for (const [a, b] of [
        [-3, -3],
        [3, -3],
        [3, 3],
        [-3, 3],
      ])
        steel.beam([x - 122 + a, y, pz + b], [x - 122 + a, y + 6, pz + b], 0.5)
    }
    tone(steel, 0.42, 0.28, 0.07)
    steel.truss([x - 122, y + 30, front - 2], [x - 90, y + 38, front - 40], 2.4, 14, 0.18)
    rubble('factory', x, front - 32, 110, 34, y, 760, 34, 1.7)
    rubble('factory', x, front + 8, 108, 12, y, 260, 16, 1.2)
    still()
    // Outside: attack drones on trolleys, crates, trucks' loading bays
    for (let i = 0; i < 9; i++) {
      const px = x - 92 + i * 21 + span(-2, 2),
        pz = front + (i % 2 ? 26 : 38),
        a = 0.12 * (i % 3) - 0.1,
        c = Math.cos(a),
        q = Math.sin(a)
      const p = (u: number, v: number, w: number): V => [px + c * u - q * w, y + v, pz + q * u + c * w]
      for (const k of all) k.target = slot('factory')
      tone(steel, 0.42, 0.3, 0.06)
      steel.box(px, y + 0.7, pz, 1.4, 0.25, 4.4, a)
      tone(steel, 0.05)
      for (const [u, w] of [
        [-0.8, -1.7],
        [0.8, -1.7],
        [-0.8, 1.7],
        [0.8, 1.7],
      ])
        steel.box(p(u, 0, w)[0], y, p(u, 0, w)[2], 0.3, 0.8, 0.8, a)
      tone(steel, 0.3, 0.32, 0.29)
      steel.tube(p(0, 1.7, -2.6), p(0, 1.7, 2.1), 0.48, 9)
      for (const o of [-1, 1]) {
        steel.slab(
          p(o * 1.5, 1.6, 0.9),
          [c * o * 1.6, 0, q * o * 1.6 + 0.9],
          [0, 0.06, 0],
          [-q * 0.95, 0, c * 0.95],
        )
        steel.box(p(o * 2.7, 0, 1.9)[0], y + 1.5, p(o * 2.7, 0, 1.9)[2], 0.1, 1.1, 0.9, a)
      }
      tone(steel, 0.5, 0.06, 0.03)
      steel.box(px, y + 2.1, pz, 0.5, 0.08, 1, a)
    }
    for (let i = 0; i < 26; i++) {
      const px = x + span(-120, 120),
        pz = front + span(44, 66)
      const k = span(0.7, 1.2)
      if (i % 3) {
        tone(steel, 0.2 * k, 0.19 * k, 0.11 * k)
        steel.box(px, y, pz, span(1.4, 3), span(1, 2.4), span(1.4, 3), rnd())
      } else {
        tone(clad, 0.8 * k, 1.1 * k, 0.8 * k)
        clad.box(px, y, pz + 6, 12.2, 2.6, 2.5, i % 2 ? 0 : 0.06)
      }
    }
    still()
    for (let i = 0; i < 9; i++) post(x - 128 + i * 32, front + 76, 12, 32)
  }

  // ---------------------------------------------------------------- rail bridge
  {
    const s = spots[slot('bridge') - 1],
      bx = s.x,
      y = DECK,
      each = (SPAN * 2) / 3
    for (const k of all) k.target = slot('bridge')
    /** Spans break in the middle; each half goes down in one piece with a few bars torn loose. */
    const chunk = [0, 1, 2, 3, 4, 5].map((i) => ({
      pivot: [bx - SPAN + (i + 0.5) * (each / 2), y + 1, RAIL] as V,
      rest: 1.5 + (i % 2) * 1.6,
      stage: i === 2 || i === 3 ? 2 : 3,
      delay: [0.75, 0.35, 0, 0.18, 0.2, 0.6][i],
      seed: [0.03, 0.52, 0.31, 0.77, 0.12, 0.45][i],
      out: -4,
    }))
    const rule = (x: number, py: number, z: number) => {
      const c = chunk[Math.max(0, Math.min(5, Math.floor((x - bx + SPAN) / (each / 2))))]
      if (py > y + 0.8 && rnd() < 0.09)
        return {
          pivot: [x, py, z] as V,
          rest: rnd(),
          stage: rnd() < 0.5 ? 1 : 2,
          delay: rnd() * 0.8,
          seed: rnd(),
          out: 9 * rnd(),
        }
      return c
    }
    for (const k of all) k.rule = rule
    const green = () => {
      const k = span(0.86, 1.12)
      tone(steel, 0.135 * k, 0.175 * k, 0.15 * k)
    }
    for (let b = 0; b < 3; b++) {
      const x0 = bx - SPAN + b * each + 0.6,
        len = each - 1.2,
        n = 8,
        p = len / n,
        T1 = 10.5
      for (const o of [-4.1, 4.1]) {
        const z = RAIL + o
        for (let i = 0; i < n; i++) {
          const a = x0 + i * p,
            e = a + p,
            end = i === 0 || i === n - 1
          green()
          steel.beam([a, y, z], [e, y, z], 0.75, 1.1)
          if (!end) steel.beam([a, y + T1, z], [e, y + T1, z], 0.8, 0.8)
          if (i) steel.beam([a, y, z], [a, y + T1, z], 0.42, 0.55)
          if (i === 0) steel.beam([a, y, z], [e, y + T1, z], 0.8)
          else if (i === n - 1) steel.beam([a, y + T1, z], [e, y, z], 0.8)
          else {
            steel.beam([a, i < n / 2 ? y + T1 : y, z], [e, i < n / 2 ? y : y + T1, z], 0.42)
            if (i === 3 || i === 4)
              steel.beam([a, i < n / 2 ? y : y + T1, z], [e, i < n / 2 ? y + T1 : y, z], 0.32)
          }
        }
      }
      for (let i = 0; i <= n; i++) {
        const a = Math.min(x0 + i * p, x0 + len - 0.1)
        green()
        steel.beam([a, y - 0.3, RAIL - 4.1], [a, y - 0.3, RAIL + 4.1], 0.5, 1)
        if (i && i < n) {
          steel.beam([a, y + T1, RAIL - 4.1], [a, y + T1, RAIL + 4.1], 0.4, 0.5)
          if (i < n - 1) steel.beam([a, y + T1, RAIL - 4.1], [a + p, y + T1, RAIL + 4.1], 0.26)
        }
      }
      for (let i = 0; i < len / 1.3; i++) {
        const k = span(0.6, 1.2)
        tone(steel, 0.1 * k, 0.075 * k, 0.055 * k)
        steel.box(x0 + i * 1.3 + 0.5, y + 0.25, RAIL, 0.5, 0.25, 6.4)
      }
      for (let i = 0; i < 4; i++)
        for (const o of [-0.75, 0.75]) {
          tone(steel, 0.3, 0.22, 0.17)
          steel.beam(
            [x0 + (i * len) / 4, y + 0.6, RAIL + o],
            [x0 + ((i + 1) * len) / 4, y + 0.6, RAIL + o],
            0.14,
            0.2,
          )
        }
    }
    // Masonry piers lose their heads when the last spans go.
    for (const o of [-each / 2, each / 2])
      for (let c = 0; c < 11; c++) {
        const k = 1 - (c / 11) * 0.32,
          h = 41.4 / 11,
          py = -6.6 + c * h
        for (const q of [-1, 0, 1]) {
          for (const kk of all) {
            kk.piece =
              c > 8
                ? {
                    pivot: [bx + o, py, RAIL + q * 5],
                    rest: 0,
                    stage: 3,
                    delay: 0.5 + rnd() * 0.5,
                    seed: rnd(),
                    out: 7,
                  }
                : { pivot: [0, 0, 0], rest: 0, stage: 0, delay: 0, seed: 0, out: 0 }
          }
          shade(0.8, 0.14)
          stone.box(bx + o, py, RAIL + q * 5.4 * k, 7.6 * k, h - 0.03, 5.4 * k)
        }
        if (c === 10) {
          shade(1)
          stone.box(bx + o, py + h - 1, RAIL, 6.6, 1.1, 14)
        }
      }
    for (const k of all) k.piece = { pivot: [0, 0, 0], rest: 0, stage: 0, delay: 0, seed: 0, out: 0 }
    for (const o of [-1, 1])
      for (let c = 0; c < 9; c++) {
        shade(0.85, 0.12)
        stone.box(bx + o * (SPAN + 5), -4 + c * 4.35, RAIL, 11, 4.32, 15 - c * 0.35)
      }
    for (const o of [-1, 1])
      for (const q of [-1, 1])
        for (let c = 0; c < 4; c++) {
          shade(0.8, 0.14)
          stone.box(bx + o * (SPAN + 13), 6 + c * 7 - 6, RAIL + q * (8 + (3 - c) * 1.6), 10, 7, 4)
        }
    for (const k of all) k.piece = null
    rubble('bridge', bx, RAIL, 88, 14, 0.2, 60, 30, 1.2)
    still()
    // Track on the embankments, and the two tunnel mouths
    for (const [i, px] of plan.portals.entries()) {
      const o = i ? 1 : -1,
        from = bx + o * (SPAN + 1),
        n = Math.abs(px - from)
      for (let d = 0; d < n; d += 2.6) {
        tone(steel, 0.1, 0.078, 0.06)
        steel.box(from + o * d, DECK - 0.95, RAIL, 0.6, 0.25, 2.8)
      }
      for (let d = 0; d < n; d += 60)
        for (const q of [-0.75, 0.75]) {
          tone(steel, 0.32, 0.25, 0.2)
          steel.beam(
            [from + o * d, DECK - 0.62, RAIL + q],
            [from + o * Math.min(n, d + 60), DECK - 0.62, RAIL + q],
            0.14,
            0.2,
          )
        }
      for (let a = 0; a < 9; a++) {
        const t = (a / 8) * Math.PI
        shade(1, 0.1)
        stone.slab(
          [px + o * 4, DECK + 1.5 + Math.sin(t) * 6.6, RAIL + Math.cos(t) * 5.6],
          [7, 0, 0],
          [0, 1.3 * Math.cos(t) + 0.3, 1.5 * Math.sin(t)],
          [0, 1.2 * Math.sin(t), 1.2 * Math.cos(t)],
        )
      }
      for (const q of [-1, 1])
        for (let c = 0; c < 4; c++) {
          shade(0.95, 0.1)
          stone.box(px + o * 4, DECK - 4 + c * 4.5, RAIL + q * 9.6, 6, 4.5, 7)
        }
      shade(0.95)
      stone.box(px + o * 4, DECK + 9.6, RAIL, 6, 4.4, 26)
      tone(steel, 0.004, 0.004, 0.004)
      steel.box(px + o * 5, DECK - 2, RAIL, 0.4, 11, 11)
    }
  }

  // ---------------------------------------------------------------- airfield
  {
    const s = begin('hangars', 4, 21, [9, 6, 10], 0.2),
      { x, y, z } = s,
      N = 12,
      R = 23
    for (let i = 0; i < 5; i++) {
      const cx = x + (i - 2) * 62,
        z0 = z + 25
      const ring = (a: number, r: number): V => [cx + Math.cos(a) * r, y + Math.sin(a) * r * 0.8, 0]
      for (let k = 0; k < N; k++)
        for (let q = 0; q < 6; q++) {
          const a = (k / N) * Math.PI,
            b = ((k + 1) / N) * Math.PI,
            m = (a + b) / 2,
            A = ring(a, R),
            B = ring(b, R),
            c: V = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, z0 - (q + 0.5) * 8.6]
          shade(1.1, 0.07)
          stone.slab(
            c,
            [((B[0] - A[0]) / 2) * 1.03, ((B[1] - A[1]) / 2) * 1.03, 0],
            [0, 0, 4.29],
            [Math.cos(m) * 0.7, Math.sin(m) * 0.7, 0],
            undefined,
          )
        }
      // Heavy front frame, doors part open, light inside
      for (let k = 0; k < N; k++) {
        const a = ((k + 0.5) / N) * Math.PI,
          w = (Math.PI * R) / N / 2 + 0.4
        shade(0.85)
        stone.slab(
          [cx + Math.cos(a) * (R + 0.6), y + Math.sin(a) * (R + 0.6) * 0.8, z0 + 0.6],
          [-Math.sin(a) * w, Math.cos(a) * w * 0.8, 0],
          [Math.cos(a) * 1.5, Math.sin(a) * 1.5, 0],
          [0, 0, 1.6],
        )
      }
      tone(stone, 1.4, 1.3, 1.1)
      stone.box(cx, y, z0 - 50, 40, 15, 1)
      stone.box(cx, y + 0.03, z0 - 25, 42, 0.2, 50)
      const gap = i === 3 ? 0 : [9, 13, 6, 0, 11][i]
      for (const o of [-1, 1])
        for (let k = 0; k < 4; k++) {
          const w = 21 - gap,
            h = [4.4, 4.2, 3.6, 2.4][k],
            inner = [0, 0, 1.5, 6][k]
          tone(clad, 1.05, 1.2, 1.1)
          clad.box(
            cx + o * (gap + (w - inner) / 2),
            y + [0, 4.4, 8.6, 12.2][k],
            z0 - 1.6 + (o > 0 ? 0.5 : 0),
            w - inner,
            h - 0.03,
            0.5,
          )
        }
      for (let k = 0; k < 3; k++) {
        lamp(gap ? 0.9 : 0)
        steel.box(cx, y + 14.6, z0 - 9 - k * 14, 14, 0.4, 1.2)
      }
      if (gap) {
        lamp(0.2)
        steel.box(cx, y + 1.5, z0 - 49.2, 30, 10, 0.2)
        pools.push([cx, z0 + 12, 30, 1])
      }
      lamp(1)
      steel.box(cx, y + 20.2, z0 + 2.4, 2, 0.6, 0.6)
      pools.push([cx, z0 + 22, 34, 0.5])
      // A jet's nose in the lit ones
      if (gap > 8) {
        tone(steel, 0.16, 0.17, 0.18)
        steel.tube([cx, y + 2.6, z0 - 32], [cx, y + 2.4, z0 - 9], 1.1, 9)
        steel.slab([cx, y + 2.4, z0 - 24], [6.5, 0, 0], [0, 0.12, 0], [0, 0, 3])
        for (const o of [-1, 1])
          steel.slab([cx + o * 2.3, y + 4.6, z0 - 32], [o * 0.6, 1.9, 0], [0.08, 0, 0], [0, 0, 1.8])
      }
    }
    rubble('hangars', x, z, 150, 26, y, 520, 15, 1.4)
    still()
    // Earth banks between the shelters stay standing.
    for (let i = 0; i < 6; i++)
      for (let k = 0; k < 3; k++) {
        tone(stone, 0.34, 0.37, 0.2)
        stone.mound(x + (i - 2.5) * 62, y, z + 16 - k * 17, 11.5, 6.5, i + k * 2)
      }

    // Runway of cast bays, markings and lamps
    const r = RUNWAY,
      L = r.half * 2
    for (let i = 0; i < L / 47; i++)
      for (const o of [-1, 0, 1]) {
        tone(stone, ...([1, 0.98, 0.95].map((v) => v * (0.62 + 0.05 * Math.sin(i * 7.1 + o * 3))) as V))
        stone.box(r.x - r.half + (i + 0.5) * 47, F - 0.35, r.z + o * 14, 46.9, 0.6, 13.95)
      }
    tone(steel, 0.62, 0.62, 0.6)
    for (let i = 2; i < L / 30 - 2; i++) steel.box(r.x - r.half + (i + 0.5) * 30, F + 0.2, r.z, 16, 0.12, 0.9)
    for (const o of [-1, 1])
      for (let i = -3; i <= 3; i++)
        if (i) steel.box(r.x + o * (r.half - 18), F + 0.2, r.z + i * 4.6, 24, 0.12, 2)
    for (let i = 0; i <= L / 47; i++)
      for (const o of [-1, 1]) {
        lamp(1)
        steel.box(r.x - r.half + i * 47, F + 0.2, r.z + o * 22.4, 0.7, 0.7, 0.7)
        if (i % 2 === 0) pools.push([r.x - r.half + i * 47, r.z + o * 22, 11, 0.5])
      }
    for (const o of [-1, 1])
      for (let i = -4; i <= 4; i++) {
        tone(steel, o < 0 ? 0.1 : 1, o < 0 ? 1 : 0.1, 0.12, 0.8)
        steel.box(r.x + o * (r.half + 2), F + 0.2, r.z + i * 4.6, 0.7, 0.7, 0.7)
      }
    for (let i = 0; i < 8; i++) post(690 + i * 42, -262, 10, 24)
    // Taxiway stripes and parked trucks
    tone(steel, 0.55, 0.42, 0.05)
    for (const px of [620, 1040]) steel.box(px, F + 0.12, -195, 0.4, 0.12, 90)
    steel.box(830, F + 0.12, -268, 390, 0.12, 0.4)
  }
  {
    const s = begin('control', 3, 34, [8, 7, 8], 0.06),
      { x, y, z } = s
    for (let f = 0; f < 2; f++)
      for (let i = 0; i < 6; i++)
        for (const o of [-1, 1]) {
          shade(1.5, 0.06)
          stone.box(x - 15 + i * 6, y + f * 4, z + o * 9, 5.98, 4, 0.7)
          window(0.7)
          steel.box(x - 15 + i * 6, y + f * 4 + 1.4, z + o * 9.4, 3.4, 1.5, 0.2)
        }
    for (let f = 0; f < 2; f++)
      for (const o of [-1, 1]) {
        shade(1.5)
        stone.box(x + o * 18, y + f * 4, z, 0.7, 4, 18)
      }
    shade(1)
    for (let i = 0; i < 4; i++) stone.box(x - 13.5 + i * 9, y + 8, z, 9, 0.6, 19)
    for (let f = 0; f < 6; f++) {
      shade(1.55, 0.04)
      stone.box(x + 8, y + 8 + f * 3.4, z, 7, 3.38, 7)
    }
    for (let a = 0; a < 8; a++) {
      const t = ((a + 0.5) / 8) * TAU,
        c = Math.cos(t),
        q = Math.sin(t)
      window(1)
      steel.slab(
        [x + 8 + c * 6, y + 30.6, z + q * 6],
        [-q * 2.5, 0, c * 2.5],
        [c * 0.4, 1.9, q * 0.4],
        [c * 0.1, 0, q * 0.1],
      )
      shade(1.3)
      stone.slab([x + 8 + c * 5, y + 28.4, z + q * 5], [-q * 2.3, 0, c * 2.3], [0, 0.6, 0], [c * 1, 0, q * 1])
    }
    shade(0.9)
    stone.lathe(
      x + 8,
      z,
      [
        [7.6, y + 32.4],
        [7.6, y + 33.2],
        [0, y + 33.6],
      ],
      8,
    )
    tone(steel, 0.6, 0.6, 0.6)
    steel.beam([x + 8, y + 33, z], [x + 8, y + 42, z], 0.25)
    tone(steel, 1, 0.1, 0.05, 1)
    steel.box(x + 8, y + 42, z, 0.7, 0.7, 0.7)
    rubble('control', x, z, 17, 10, y, 110, 16)
    still()
    post(x - 24, z + 14)
    post(x + 26, z + 12)
  }

  // ---------------------------------------------------------------- fuel depot
  {
    const s = begin('depot', 2, 17, [9, 7, 9], 0.08),
      { x, y, z } = s
    for (const [i, [dx, dz]] of [
      [-40, -12],
      [-12, -14],
      [16, -12],
      [-26, 14],
    ].entries())
      for (let k = 0; k < 14; k++)
        for (let f = 0; f < 3; f++) {
          const a = ((k + 0.5) / 14) * TAU,
            c = Math.cos(a),
            q = Math.sin(a),
            r = 11
          tone(clad, 2.2 - i * 0.12, 2.2 - i * 0.1, 2.1)
          clad.slab(
            [x + dx + c * r, y + 2.4 + f * 4.7, z + dz + q * r],
            [-q * r * 0.226, 0, c * r * 0.226],
            [0, 2.35, 0],
            [c * 0.12, 0, q * 0.12],
            [x + dx, z + dz],
          )
          if (!f) {
            tone(steel, 0.35, 0.36, 0.36)
            steel.slab(
              [x + dx + c * r * 0.5, y + 14.4, z + dz + q * r * 0.5],
              [-q * r * 0.23, 0, c * r * 0.23],
              [c * r * 0.5, -0.7, q * r * 0.5],
              [0, 0.1, 0],
            )
          }
        }
    for (let i = 0; i < 9; i++)
      for (const o of [-1, 1]) {
        shade(1.1)
        stone.box(x + 32 + o * 12, y, z - 24 + i * 5.4, 0.5, 7, 5.36)
        tone(clad, 1.2, 0.72, 0.5)
        clad.slab([x + 32 + o * 6.3, y + 9, z - 24 + i * 5.4], [6.5, -o * 2.1, 0], [0, 0, 2.7], [0, 0.12, 0])
      }
    for (let i = 0; i < 4; i++) {
      shade(1.1)
      stone.box(x + 23 + i * 6, y, z + 22, 5.9, 7 + (i === 1 || i === 2 ? 2.4 : 0), 0.5)
    }
    lamp(0.8)
    steel.box(x + 32, y + 1, z + 22.4, 5, 4, 0.2)
    tone(steel, 0.32, 0.3, 0.27)
    for (const dz of [0.6, 1.8]) steel.tube([x - 50, y + 1.2, z + dz], [x + 24, y + 1.2, z + dz], 0.35, 7)
    rubble('depot', x, z, 50, 28, y, 200, 10)
    still()
    post(x - 4, z + 30)
    post(x + 48, z + 26)
    post(x - 52, z + 24)
    pools.push([x + 32, z + 28, 22, 0.9])
  }

  // ---------------------------------------------------------------- village
  {
    const s = begin('village', 2, 11, [6, 4, 6], 0.14)
    const placed: [number, number][] = []
    const house = (x: number, z: number, a: number, w: number, l: number, h: number) => {
      const y = height(x, z),
        c = Math.cos(a),
        q = Math.sin(a),
        warm = span(0.9, 1.1),
        g = span(1.35, 2.0)
      const wall = () => {
        const v = g * span(0.95, 1.05)
        tone(stone, v, v * 0.93 * warm, v * 0.82)
      }
      const p = (u: number, v: number, t: number): V => [x + c * u - q * t, y + v, z + q * u + c * t]
      for (const o of [-1, 1]) {
        for (const e of [-1, 1]) {
          wall()
          stone.slab(
            p((o * w) / 2, h / 2 - 0.5, (e * l) / 4),
            [c * 0.3, 0, q * 0.3],
            [0, h / 2 + 0.5, 0],
            [(-q * l) / 4, 0, (c * l) / 4],
          )
        }
        wall()
        stone.slab(
          p(0, h / 2 - 0.5, (o * l) / 2),
          [(c * w) / 2 + c * 0.29, 0, (q * w) / 2 + q * 0.29],
          [0, h / 2 + 0.5, 0],
          [-q * 0.3, 0, c * 0.3],
        )
        // Gable: a square set on its corner, its lower half buried in the wall
        wall()
        stone.slab(
          p(0, h - 0.05, (o * l) / 2),
          [(c * w) / 4, w * 0.24, (q * w) / 4],
          [(-c * w) / 4, w * 0.24, (-q * w) / 4],
          [-q * 0.27, 0, c * 0.27],
        )
        for (const e of [-1, 1]) {
          const k = span(0.8, 1.15)
          tone(steel, 0.115 * k, 0.105 * k, 0.1 * k)
          steel.slab(
            p((o * (w + 1)) / 4, h + w * 0.24 - 0.02, (e * (l + 1.2)) / 4),
            [(c * (w + 1.3)) / 4, (-o * w * 0.52) / 2, (q * (w + 1.3)) / 4],
            [(-q * (l + 1.2)) / 4, 0, (c * (l + 1.2)) / 4],
            [0, 0.16, 0],
          )
        }
        const floors = h > 5 ? 2 : 1
        for (let f = 0; f < floors; f++) {
          for (let k = 0; k < 3; k++) {
            window(0.6)
            steel.slab(
              p(o * (w / 2 + 0.32), 1.7 + f * 2.7, ((k - 1) * l) / 3.4),
              [c * 0.05, 0, q * 0.05],
              [0, 0.62, 0],
              [-q * 0.48, 0, c * 0.48],
            )
          }
          for (const k of [-1, 1]) {
            window(0.5)
            steel.slab(
              p((k * w) / 4, 1.7 + f * 2.7, o * (l / 2 + 0.32)),
              [c * 0.45, 0, q * 0.45],
              [0, 0.62, 0],
              [-q * 0.05, 0, c * 0.05],
            )
          }
        }
      }
      wall()
      const m = p(w * 0.2, h + w * 0.28, l * 0.3)
      stone.box(m[0], m[1], m[2], 0.9, 2.4, 0.9, a)
      placed.push([x, z])
    }
    const street = (road: [number, number][], from: number, to: number, side: number, step: number) => {
      for (let i = from; i < to; i++) {
        const a = road[i],
          b = road[i + 1],
          d = Math.atan2(b[1] - a[1], b[0] - a[0]),
          n = Math.hypot(b[0] - a[0], b[1] - a[1])
        for (let k = 0; k < n; k += step) {
          const off = side * span(12.5, 16),
            x = a[0] + Math.cos(d) * k - Math.sin(d) * off,
            z = a[1] + Math.sin(d) * k + Math.cos(d) * off
          if (
            Math.abs(x - s.x) > 172 ||
            Math.abs(z - s.z) > 116 ||
            placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < 15.5) ||
            Math.hypot(x + 985, z - 1068) < 24 ||
            rnd() < 0.1
          )
            continue
          if (Object.values(plan.roads).some((r) => r.some(([u, v]) => Math.hypot(u - x, v - z) < 11))) continue
          house(
            x,
            z,
            d + span(-0.08, 0.08),
            span(9, 13),
            span(7.5, 9.5),
            rnd() < 0.7 ? span(5.4, 6.4) : span(3.2, 4),
          )
        }
      }
    }
    const { villageRoad, lane } = plan.roads
    for (const o of [-1, 1]) {
      street(villageRoad, 0, villageRoad.length - 1, o, 17)
      street(lane, 0, lane.length - 1, o, 17)
    }
    for (let i = 0; i < 26; i++) {
      const x = s.x + span(-150, 150),
        z = s.z + span(-95, 95)
      if (
        placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < 19) ||
        Math.hypot(x + 985, z - 1068) < 26 ||
        [villageRoad, lane].some((r) =>
          r.some(([u, v], k) => {
            const n = r[k + 1] ?? [u, v]
            return Math.hypot((u + n[0]) / 2 - x, (v + n[1]) / 2 - z) < 24 || Math.hypot(u - x, v - z) < 24
          }),
        )
      )
        continue
      house(x, z, span(0, 3), span(8, 12), span(7, 9), span(3.4, 6))
    }
    // Bell tower on the little square, plain slate roof
    {
      const x = -985,
        z = 1062,
        y = height(x, z)
      for (let f = 0; f < 6; f++)
        for (const [u, v, w, l] of [
          [-2.6, 0, 0.7, 6],
          [2.6, 0, 0.7, 6],
          [0, -2.6, 4.6, 0.7],
          [0, 2.6, 4.6, 0.7],
        ]) {
          const k = span(1.25, 1.45)
          tone(stone, k, k * 0.93, k * 0.82)
          if (f === 5) {
            stone.box(
              x + u + (w < 1 ? 0 : -1.9),
              y + f * 3.4,
              z + v + (l < 1 ? 0 : -2),
              w < 1 ? w : 1,
              3.4,
              l < 1 ? l : 1.2,
            )
            stone.box(
              x + u + (w < 1 ? 0 : 1.9),
              y + f * 3.4,
              z + v + (l < 1 ? 0 : 2),
              w < 1 ? w : 1,
              3.4,
              l < 1 ? l : 1.2,
            )
          } else stone.box(x + u, y + f * 3.4 - 0.5, z + v, w, 3.4, l)
        }
      tone(steel, 0.12, 0.11, 0.105)
      steel.lathe(
        x,
        z,
        [
          [4.6, y + 20],
          [4.4, y + 20.3],
          [2.2, y + 24],
          [0, y + 30.5],
        ],
        8,
      )
      lamp(0.7)
      steel.box(x, y + 18.4, z, 1, 1, 1)
      house(x + 11, z + 0.5, 0, 14, 9, 6.4)
      pools.push([x - 6, z + 10, 26, 0.8])
    }
    rubble('village', s.x, s.z, 120, 70, F + 1, 140, 6)
    still()
    for (const [i, [x, z]] of [...villageRoad, ...lane].entries())
      if (i % 2 === 0 && Math.abs(x - s.x) < 190 && Math.abs(z - s.z) < 230) post(x + 5.5, z + 5.5, 5.5, 20)
    for (const [x, z] of placed) if (rnd() < 0.5) pools.push([x + span(-6, 6), z + span(-6, 6), 13, 0.42])
    // Low field walls
    for (const [cx, cz, turn, w, l] of [
      [-1290, 1010, 0.2, 264, 310],
      [-700, 960, -0.12, 296, 276],
      [-760, 1390, 0.34, 400, 252],
    ]) {
      const c = Math.cos(turn),
        q = Math.sin(turn)
      for (const [u0, v0, u1, v1] of [
        [-1, -1, 1, -1],
        [1, -1, 1, 1],
        [1, 1, -1, 1],
        [-1, 1, -1, -1],
        [0, -1, 0, 1],
      ])
        for (let k = 0; k < 14; k++) {
          const t = (k + 0.5) / 14,
            u = ((u0 + (u1 - u0) * t) * w) / 2,
            v = ((v0 + (v1 - v0) * t) * l) / 2,
            x = cx + c * u - q * v,
            z = cz + q * u + c * v,
            y = height(x, z)
          if (y < 5 || rnd() < 0.12) continue
          shade(0.75, 0.2)
          stone.box(
            x,
            y - 0.8,
            z,
            (Math.abs(u1 - u0) * w) / 28 + 0.8,
            2,
            (Math.abs(v1 - v0) * l) / 28 + 0.8,
            turn,
          )
        }
    }
  }

  // ---------------------------------------------------------------- cableway over the canyon, a rim mast and road lamps
  {
    // Drawn apart from the works, which can then be skipped when they are out of sight.
    steel = rim
    const z = 7550,
      ends = [-1, 1].map((o) => {
        let bx = 0,
          best = -1
        for (let d = 230; d < 430; d += 20) {
          const h = height(river(z) + o * d, z)
          if (h > best) ((best = h), (bx = river(z) + o * d))
        }
        return [bx, best] as const
      })
    const tops = ends.map(([x, h]) => {
      tone(steel, 0.5, 0.5, 0.5)
      steel.truss([x, h - 3, z], [x, h + 38, z], 3.4, 14, 0.2)
      steel.beam([x, h + 36, z - 6], [x, h + 36, z + 6], 0.6)
      tone(steel, 1, 0.1, 0.05, 1)
      steel.box(x, h + 38.4, z, 1.2, 1.2, 1.2)
      masts.push({ x, z, r: 3, top: h + 39 })
      return h + 36
    })
    const at = (k: number, o: number): V => [
      ends[0][0] + (ends[1][0] - ends[0][0]) * k,
      tops[0] + (tops[1] - tops[0]) * k - 4 * 34 * k * (1 - k),
      z + o,
    ]
    for (const o of [-5, 5])
      for (let i = 0; i < 26; i++) {
        tone(steel, 0.05)
        steel.beam(at(i / 26, o), at((i + 1) / 26, o), 0.28)
        if (i % 3 === 1) {
          const p = at(i / 26, o)
          tone(steel, 0.8, 0.2, 0.02, 0.12)
          steel.lathe(
            p[0],
            p[2],
            [
              [0, p[1] - 1.3],
              [1.1, p[1] - 0.7],
              [1.1, p[1] + 0.7],
              [0, p[1] + 1.3],
            ],
            8,
          )
        }
      }
    const car = at(0.3, 5)
    tone(steel, 0.5, 0.09, 0.04)
    steel.box(car[0], car[1] - 7, car[2], 4, 3.4, 2.6)
    steel.beam([car[0], car[1] - 3.6, car[2]], car, 0.2)
    window(1)
    steel.box(car[0], car[1] - 5.6, car[2], 4.1, 1.3, 2.7)
    const mz = 5200,
      mx = river(mz) - 330,
      my = height(mx, mz)
    tone(steel, 0.55, 0.13, 0.08)
    steel.truss([mx, my - 2, mz], [mx, my + 62, mz], 2.4, 26, 0.16)
    tone(steel, 1, 0.1, 0.05, 1)
    for (const h of [32, 62]) steel.box(mx, my + h, mz, 1.1, 1.1, 1.1)
    masts.push({ x: mx, z: mz, r: 2, top: my + 63 })
    steel = kit.steel
    for (const road of [plan.roads.rivalRoad, plan.roads.fieldRoad])
      road.forEach(([x, z], i) => {
        if (i % 3 === 1 && height(x, z) > 5) post(x + 6, z + 6, 8, 22)
      })
    for (const g of [...plan.guns, ...plan.launchers.slice(2)]) pools.push([g.x, g.z, 18, 0.35])
  }
  return { pools, masts }
}
