/** Shared by the platform, the pens and the village: three shapes and the rules for how things fall apart. */
import type { Shape, V } from '../site/shape'
import { clamp, random } from '../util'
import type { Lamp } from './glow'

export type Kit = { stone: Shape; clad: Shape; steel: Shape }
export type Site = { slot: number; x: number; z: number; y: number; half: V }
export const TAU = Math.PI * 2

export function makeBuilder(kit: Kit, lamps: Lamp[], seed: number) {
  const { stone, clad, steel } = kit
  const all = [stone, clad, steel]
  const rnd = random(seed)
  const span = (a: number, b: number) => a + (b - a) * rnd()
  const tone = (s: Shape, r: number, g = r, b = r, lit = 0) => {
    s.tone = [r, g, b]
    s.lit = lit
  }
  let slot = 0
  /**
   * Later pieces belong to this target. `cell` = size of the slabs that come down whole, `rest` = level where they stop,
   * `stand` = height of a wall or leg that stays up at a point, `late` = seconds from the first to the last fall.
   */
  function begin(
    t: Site,
    o: {
      cell: V
      rest: () => number
      stand: (x: number, z: number) => number
      out: number
      late: number
      holes: V[]
      reach: number
    },
  ) {
    slot = t.slot
    const slabs = new Map<string, { pivot: V; rest: number; delay: number; seed: number; out: number }>()
    for (const k of all) {
      k.target = slot
      k.piece = null
      k.rule = (x, y, z) => {
        if (y < o.stand(x, z)) return { pivot: [x, y, z], rest: y, stage: 0, delay: 0, seed: 0, out: 0 }
        let stage = 3
        o.holes.forEach((q, i) => {
          if (Math.hypot(x - q[0], y - q[1], z - q[2]) < o.reach * (0.8 + rnd() * 0.4)) stage = i ? 2 : 1
        })
        if (stage === 3 && rnd() < 0.82) {
          const key = [
            Math.floor((x - t.x) / o.cell[0]),
            Math.floor((y - t.y) / o.cell[1]),
            Math.floor((z - t.z) / o.cell[2]),
          ].join()
          let c = slabs.get(key)
          if (!c)
            slabs.set(
              key,
              (c = {
                pivot: [x, y, z],
                rest: o.rest(),
                delay: rnd() * o.late,
                seed: rnd(),
                out: -o.out * (0.2 + rnd()),
              }),
            )
          return { ...c, stage }
        }
        return {
          pivot: [x, y, z],
          rest: o.rest(),
          stage,
          delay: stage === 3 ? rnd() * o.late : rnd() * 0.6,
          seed: rnd(),
          out: o.out * rnd(),
        }
      }
    }
  }
  function still(at = 0) {
    slot = at
    for (const k of all) {
      k.target = at
      k.piece = null
      k.rule = (x, y, z) => ({ pivot: [x, y, z], rest: y, stage: 0, delay: 0, seed: 0, out: 0 })
    }
  }
  const whole = (p: Shape['piece']) => {
    for (const k of all) k.piece = p
  }
  const toppling = (x: number, y: number, z: number, delay: number, seed = rnd()) =>
    whole({ pivot: [x, y, z], rest: y, stage: 4, delay, seed, out: 0 })
  /** Broken bits thrown out as walls give way. */
  function debris(
    n: number,
    at: () => V,
    rest: () => number,
    size: number,
    metal: number,
    out: number,
    stage?: number,
  ) {
    for (let i = 0; i < n; i++) {
      const early = stage ?? (i % 5 === 0 ? 6 : i % 5 === 1 ? 7 : 5),
        [x, y, z] = at(),
        r = size * (0.18 + rnd() ** 2.4),
        m = rnd() < metal,
        k = m ? (i % 2 ? clad : steel) : stone,
        t = rnd() * TAU,
        c = Math.cos(t),
        q = Math.sin(t),
        v = span(0.5, 1)
      k.piece = {
        pivot: [x, y, z],
        rest: rest() + r * 0.3,
        stage: early,
        delay: rnd() * 1.4,
        seed: rnd(),
        out: span(1, out),
      }
      if (!m) tone(stone, 1.1 * v)
      else if (k === clad) tone(clad, 2 * v, 2 * v, 2.1 * v)
      else tone(steel, 0.2 * v, 0.12 * v, 0.08 * v)
      if (m)
        k.slab(
          [x, y, z],
          [c * r * span(1, 2.8), 0, q * r * span(1, 2.8)],
          [0, 0.06, 0],
          [-q * r * 0.6, 0, c * r * 0.6],
        )
      else
        k.slab(
          [x, y, z],
          [c * r, r * 0.3, q * r],
          [r * 0.2, r * span(0.4, 0.8), 0],
          [-q * r * 0.8, 0.1, c * r * 0.8],
        )
    }
    whole(null)
  }
  function heap(x: number, y: number, z: number, r: number, h: number, stage = 5) {
    stone.piece = { pivot: [x, y, z], rest: y, stage, delay: rnd() * 0.6 + 0.3, seed: rnd(), out: 99 }
    tone(stone, 0.95 + rnd() * 0.2)
    stone.mound(x, y, z, r, h, rnd() * 9)
    stone.piece = null
  }
  /** Lamp body plus its light. `sea` leaves a streak on the water. */
  function lamp(
    x: number,
    y: number,
    z: number,
    colour: Lamp['colour'],
    reach: number,
    power: number,
    o: { size?: number; blink?: number; sea?: number; body?: boolean } = {},
  ) {
    lamps.push({
      at: [x, y, z],
      colour,
      reach,
      power,
      size: o.size ?? 1.6,
      blink: o.blink,
      sea: o.sea,
      target: slot,
    })
    if (o.body === false) return
    tone(steel, 0.8, 0.8, 0.75, 1)
    steel.box(x, y - 0.12, z, 0.5, 0.24, 0.5)
    steel.lit = 0
  }
  /** Handrail along a line: posts, top and middle bar. */
  function rail(p: V, q: V, every = 2.6) {
    const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[2] - p[2]) / every))
    for (let i = 0; i < n; i++) {
      const at = (k: number, y: number): V => [
        p[0] + ((q[0] - p[0]) * k) / n,
        p[1] + ((q[1] - p[1]) * k) / n + y,
        p[2] + ((q[2] - p[2]) * k) / n,
      ]
      steel.beam(at(i, 0), at(i, 1.1), 0.09)
      steel.beam(at(i, 1.1), at(i + 1, 1.1), 0.09)
      steel.beam(at(i, 0.55), at(i + 1, 0.55), 0.06)
    }
  }
  /** Row of lit or dark windows on a wall: centre of the first, step along the wall, outward normal. */
  function windows(
    x: number,
    y: number,
    z: number,
    step: [number, number],
    n: number,
    out: [number, number],
    w: number,
    h: number,
    chance: number,
    glow = 0.9,
  ) {
    const l = Math.hypot(...step) || 1,
      d: V = [step[0] / l, 0, step[1] / l]
    for (let i = 0; i < n; i++) {
      const on = rnd() < chance
      tone(steel, 0.018, 0.026, 0.034, on ? glow * span(0.55, 1.1) : 0)
      steel.slab(
        [x + step[0] * i + out[0] * 0.05, y, z + step[1] * i + out[1] * 0.05],
        [(d[0] * w) / 2, 0, (d[2] * w) / 2],
        [0, h / 2, 0],
        [out[0] * 0.06, 0, out[1] * 0.06],
      )
    }
    steel.lit = 0
  }
  return {
    stone,
    clad,
    steel,
    all,
    rnd,
    span,
    tone,
    clamp,
    begin,
    still,
    whole,
    toppling,
    debris,
    heap,
    lamp,
    rail,
    windows,
  }
}
export type Builder = ReturnType<typeof makeBuilder>
