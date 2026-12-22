/** The invented Korvane works: plain game scenery, laid out for looks and for flying. */
import type { Shape, V } from './shape'
import { clamp, random } from '../util'

export type Spot = {
  id: string
  name: string
  kind: 'infrastructure' | 'building'
  x: number
  z: number
  y: number
  half: V
  hp: number
}
/** Shapes share one draw call each: concrete, sheet cladding, painted steel. */
export type Kit = { stone: Shape; clad: Shape; steel: Shape }

export function buildPlant(
  kit: Kit,
  spots: Record<string, Spot>,
  order: string[],
  height: (x: number, z: number) => number,
  pads: { x: number; z: number; r: number; y: number }[],
) {
  const { stone, clad, steel } = kit
  const all = [stone, clad, steel]
  const rnd = random(515)
  const span = (a: number, b: number) => a + (b - a) * rnd()
  const TAU = Math.PI * 2
  const tone = (s: Shape, r: number, g = r, b = r, lit = 0) => {
    s.tone = [r, g, b]
    s.lit = lit
  }

  /** Start a target: pieces above `stump` metres fall in one of three stages. */
  function begin(id: string, heap: number, top: number, stump = 0.12, out = 9) {
    const s = spots[id]
    const slot = order.indexOf(id) + 1
    // Early damage opens a few connected holes instead of a random scatter.
    const holes = [0, 1, 2].map((i) => {
      const a = span(0.12, 0.38) * TAU + i * 0.5 - 0.5
      return [Math.cos(a) * 0.95, span(0.4, 0.8), Math.sin(a) * 0.95]
    })
    const slabs = new Map<string, { pivot: V; rest: number; delay: number; seed: number; out: number }>()
    const round = id === 'dome' || id.startsWith('tower')
    for (const k of all) {
      k.target = slot
      k.piece = null
      k.rule = (x, y, z) => {
        const up = (y - s.y) / top
        let stage = up < stump * (0.4 + rnd() * 1.3) ? 0 : 3
        const u = (x - s.x) / s.half[0],
          w = (z - s.z) / s.half[2]
        holes.forEach((h, i) => {
          const d = Math.hypot(u - h[0], (up - h[1]) * 1.3, w - h[2])
          if (stage && d < 0.46 + rnd() * 0.12) stage = i ? 2 : 1
        })
        const lean = Math.hypot(u, w)
        // Most of the final fall comes down as big connected slabs; the rest is loose rubble.
        if (stage === 3 && rnd() < 0.68) {
          const a = Math.atan2(z - s.z, x - s.x),
            far = Math.hypot(x - s.x, z - s.z)
          const q = round
            ? [
                Math.floor(((a / TAU + 1) % 1) * 11 + up * 0.8),
                Math.floor(up * 5.2 + 0.4 * Math.sin(a * 5)),
                far > s.half[0] * 0.55 ? 1 : 0,
              ]
            : [Math.floor((x - s.x) / 13), Math.floor((y - s.y) / 10), Math.floor((z - s.z) / 17)]
          const key = q.join()
          let c = slabs.get(key)
          if (!c)
            slabs.set(
              key,
              (c = {
                pivot: [x, y, z],
                rest: s.y + rnd() * heap * 0.5,
                delay: rnd() * 0.7 + (1 - up) * 0.1,
                seed: rnd(),
                out: -out * (0.2 + rnd()),
              }),
            )
          return { ...c, stage }
        }
        return {
          pivot: [x, y, z],
          rest: s.y + rnd() * heap * clamp(1.25 - lean * 0.7, 0.15, 1),
          stage,
          delay: stage === 3 ? (1 - up) * 0.35 + rnd() * 0.3 : rnd() * 0.5,
          seed: rnd(),
          out: out * rnd(),
        }
      }
    }
    rubble(s, slot, heap, top, holes, round)
    return s
  }
  /** Broken bits and dust heaps that appear as walls give way. Many small shapes hide how large the slabs are. */
  function rubble(s: Spot, slot: number, heap: number, top: number, holes: number[][], round: boolean) {
    if (s.id === 'pier') return
    const area = s.half[0] * s.half[2],
      n = Math.round(clamp(area * 0.42, 130, 620))
    const at = (a: number, k: number): [number, number] => {
      const c = Math.cos(a),
        q = Math.sin(a),
        m = round ? 1 : 1 / Math.max(Math.abs(c), Math.abs(q))
      return [s.x + c * m * s.half[0] * k, s.z + q * m * s.half[2] * k]
    }
    for (const k of all) k.target = slot
    for (let i = 0; i < n; i++) {
      const early = i % 4 === 0 ? 6 : i % 4 === 1 ? 7 : 5
      const h = holes[early === 6 ? 0 : 1 + (i % 2)],
        a = early === 5 ? rnd() * TAU : Math.atan2(h[2], h[0]) + span(-0.35, 0.35)
      const [x, z] = at(a, span(0.72, 0.98)),
        y = s.y + top * span(0.08, 0.6),
        r = 0.22 + 1.2 * rnd() ** 2.4
      const metal = !round && i % 3 === 0,
        k = metal ? (i % 2 ? clad : steel) : stone
      k.piece = {
        pivot: [x, y, z],
        rest: s.y + r * 0.3 + (early === 5 ? rnd() * heap * 0.12 : 0),
        stage: early,
        delay: rnd() * 0.9,
        seed: rnd(),
        out: span(1, early === 5 ? 15 : 8),
      }
      if (metal) {
        const v = span(0.5, 1)
        if (k === clad) tone(clad, 2.2 * v, 2.3 * v, 2.4 * v)
        else tone(steel, 0.2 * v, 0.12 * v, 0.08 * v)
      } else shade(1.3, 0.3)
      const t = rnd() * TAU,
        c = Math.cos(t),
        q = Math.sin(t)
      if (metal)
        k.slab(
          [x, y, z],
          [c * r * span(1, 2.6), 0, q * r * span(1, 2.6)],
          [0, k === clad ? 0.04 : 0.09, 0],
          [-q * r * (k === clad ? 0.9 : 0.09), 0, c * r * (k === clad ? 0.9 : 0.09)],
        )
      else
        k.slab(
          [x, y, z],
          [c * r, r * 0.3, q * r],
          [r * 0.2, r * span(0.4, 0.8), 0],
          [-q * r * 0.8, 0.1, c * r * 0.8],
        )
    }
    // Dust and crushed concrete under the wreck
    for (let i = 0, m = Math.round(clamp(area / 190, 4, 11)); i < m; i++) {
      const [x, z] = at((i / m) * TAU + rnd() * 0.5, i % 3 ? span(0.55, 1) : span(0, 0.4)),
        r = span(0.22, 0.42) * Math.sqrt(area)
      stone.piece = { pivot: [x, s.y, z], rest: s.y, stage: 5, delay: rnd() * 0.6 + 0.3, seed: rnd(), out: 99 }
      shade(1.0, 0.14)
      stone.mound(x, s.y, z, r, clamp(heap * span(0.16, 0.34), 0.8, 3.6), rnd() * 9)
    }
    for (const k of all) k.piece = null
  }
  function still() {
    for (const k of all) {
      k.target = 0
      k.piece = null
      k.rule = (x, y, z) => ({ pivot: [x, y, z], rest: y, stage: 0, delay: 0, seed: 0, out: 0 })
    }
  }
  function toppling(x: number, y: number, z: number, delay: number) {
    const p = { pivot: [x, y, z] as V, rest: y, stage: 4, delay, seed: rnd(), out: 0 }
    for (const k of all) k.piece = p
  }
  const loose = () => {
    for (const k of all) k.piece = null
  }

  function crane(
    x: number,
    y: number,
    z: number,
    h: number,
    jib: number,
    turn: number,
    delay: number,
    red = false,
  ) {
    toppling(x, y, z, delay)
    const c = Math.cos(turn),
      s = Math.sin(turn)
    if (red) tone(steel, 0.42, 0.06, 0.035)
    else tone(steel, 0.62, 0.36, 0.04)
    steel.truss([x, y, z], [x, y + h, z], 2.2, Math.round(h / 3), 0.16)
    steel.box(x, y + h, z, 2.8, 1.6, 2.8, turn)
    steel.truss(
      [x + c * 2, y + h + 2.2, z + s * 2],
      [x + c * jib, y + h + 2.2, z + s * jib],
      1.5,
      Math.round(jib / 2.6),
      0.13,
    )
    steel.truss(
      [x - c * 2, y + h + 2.2, z - s * 2],
      [x - c * jib * 0.33, y + h + 2.2, z - s * jib * 0.33],
      1.5,
      6,
      0.13,
    )
    steel.truss([x, y + h + 1.6, z], [x, y + h + 10, z], 1.2, 4, 0.14)
    for (const f of [0.38, 0.78])
      steel.beam([x, y + h + 10, z], [x + c * jib * f, y + h + 3, z + s * jib * f], 0.13)
    steel.beam([x, y + h + 10, z], [x - c * jib * 0.3, y + h + 3, z - s * jib * 0.3], 0.13)
    tone(steel, 0.75, 0.75, 0.72)
    steel.box(x + c * 1.5 - s * 1.8, y + h - 0.6, z + s * 1.5 + c * 1.8, 1.8, 2.3, 1.7, turn)
    tone(stone, 0.8)
    stone.box(x - c * jib * 0.3, y + h - 1.2, z - s * jib * 0.3, 3.2, 3.4, 1.6, turn)
    stone.box(x, y - 0.2, z, 6, 1.4, 6, turn)
    const f = 0.62
    tone(steel, 0.05)
    steel.beam(
      [x + c * jib * f, y + h + 1.4, z + s * jib * f],
      [x + c * jib * f, y + h * 0.62, z + s * jib * f],
      0.12,
    )
    tone(steel, 0.5, 0.22, 0.05)
    steel.box(x + c * jib * f, y + h * 0.62 - 1, z + s * jib * f, 3, 0.9, 1.4, turn)
    loose()
  }
  /** Ring of tubes and planks. */
  function scaffold(x: number, y: number, z: number, r: number, h: number, posts: number, from = 0, to = TAU) {
    const lift = 3.2,
      levels = Math.floor(h / lift)
    for (let i = 0; i <= posts; i++) {
      const a = from + ((to - from) * i) / posts,
        b = from + ((to - from) * (i + 1)) / posts
      const top = levels - Math.floor(span(0, 2.4))
      for (const o of [0, 1.7]) {
        tone(steel, 0.36, 0.36, 0.35)
        for (let l = 0; l < top; l += 3)
          steel.beam(
            [x + Math.cos(a) * (r + o), y + l * lift, z + Math.sin(a) * (r + o)],
            [x + Math.cos(a) * (r + o), y + Math.min(top, l + 3) * lift, z + Math.sin(a) * (r + o)],
            0.14,
          )
      }
      if (i === posts) continue
      for (let l = 1; l <= top; l++) {
        const A: V = [x + Math.cos(a) * (r + 1.7), y + l * lift, z + Math.sin(a) * (r + 1.7)],
          B: V = [x + Math.cos(b) * (r + 1.7), y + l * lift, z + Math.sin(b) * (r + 1.7)]
        steel.beam([A[0], A[1] + 1.1, A[2]], [B[0], B[1] + 1.1, B[2]], 0.09)
        if ((i + l) % 4 === 0) steel.beam([A[0], A[1] - lift, A[2]], B, 0.09)
        if (rnd() < 0.86) {
          tone(steel, 0.42, 0.33, 0.2)
          const m = (a + b) / 2,
            w = ((r + 0.9) * (b - a)) / 2
          steel.slab(
            [x + Math.cos(m) * (r + 0.85), y + l * lift, z + Math.sin(m) * (r + 0.85)],
            [-Math.sin(m) * w, 0, Math.cos(m) * w],
            [0, 0.07, 0],
            [Math.cos(m) * 0.75, 0, Math.sin(m) * 0.75],
          )
          tone(steel, 0.36, 0.36, 0.35)
        }
      }
    }
  }
  const shade = (k: number, v = 0.16) => {
    const n = k * span(1 - v, 1 + v)
    tone(stone, n, n * 0.98, n * 0.95)
  }
  /** Curved wall panel between two rings. */
  function shellPanel(
    x: number,
    z: number,
    a: number,
    b: number,
    r0: number,
    y0: number,
    r1: number,
    y1: number,
    thick: number,
  ) {
    const m = (a + b) / 2,
      r = (r0 + r1) / 2,
      w = r * Math.tan((b - a) / 2) * 1.006
    const c = Math.cos(m),
      s = Math.sin(m)
    const l = Math.hypot(r1 - r0, y1 - y0) || 1,
      dr = (r1 - r0) / l,
      dy = (y1 - y0) / l
    stone.slab(
      [x + c * r, (y0 + y1) / 2, z + s * r],
      [-s * w, 0, c * w],
      [c * dr * (l / 2) * 1.01, dy * (l / 2) * 1.01, s * dr * (l / 2) * 1.01],
      [(c * dy * thick) / 2, (-dr * thick) / 2, (s * dy * thick) / 2],
      [x, z],
    )
  }
  const window = (dark = 0.03) => {
    const on = rnd() < 0.42 ? span(0.35, 1) : 0
    tone(steel, dark, dark * 1.4, dark * 1.8, on)
  }

  // ---------------------------------------------------------------- dome
  {
    const s = begin('dome', 13, 74, 0.13, 14),
      { x, y, z } = s
    const R = 27,
      N = 40,
      wall = 44
    for (let l = 0; l < 9; l++)
      for (let i = 0; i < N; i++) {
        shade(1.75, 0.07)
        shellPanel(
          x,
          z,
          (i / N) * TAU,
          ((i + 1) / N) * TAU,
          R,
          y + (l * wall) / 9,
          R,
          y + ((l + 1) * wall) / 9,
          1.6,
        )
      }
    // Ribs, ring beam and equipment hatch
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU
      shade(1.5, 0.05)
      for (let l = 0; l < 4; l++)
        stone.box(x + Math.cos(a) * (R + 1.1), y + l * 11, z + Math.sin(a) * (R + 1.1), 1.6, 11, 2.4, a)
    }
    for (let i = 0; i < N; i++) {
      shade(1.45, 0.05)
      shellPanel(x, z, (i / N) * TAU, ((i + 1) / N) * TAU, R + 0.9, y + wall - 2.4, R + 0.9, y + wall, 2.4)
    }
    // The cap: finished panels on the north, bare bars toward the open sea.
    const rows = 8
    for (let l = 0; l < rows; l++) {
      const e0 = (l / rows) * 1.45,
        e1 = ((l + 1) / rows) * 1.45
      const n = l < 4 ? N : l < 6 ? N / 2 : N / 4
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU,
          b = ((i + 1) / n) * TAU
        const south = 0.5 + 0.5 * Math.sin((a + b) / 2 - 0.45)
        if (south * 1.25 + l * 0.055 + (rnd() - 0.5) * 0.16 < 0.98) {
          shade(1.68, 0.09)
          shellPanel(
            x,
            z,
            a,
            b,
            R * Math.cos(e0),
            y + wall + R * 0.86 * Math.sin(e0),
            R * Math.cos(e1),
            y + wall + R * 0.86 * Math.sin(e1),
            1.1,
          )
        }
      }
    }
    tone(steel, 0.27, 0.15, 0.09)
    const cap = (a: number, e: number, r = R - 0.7): V => [
      x + Math.cos(a) * r * Math.cos(e),
      y + wall + r * 0.86 * Math.sin(e),
      z + Math.sin(a) * r * Math.cos(e),
    ]
    for (let i = 0; i < 60; i++)
      for (let l = 0; l < 10; l++)
        steel.beam(cap((i / 60) * TAU, l * 0.15), cap((i / 60) * TAU, (l + 1) * 0.15), i % 5 ? 0.14 : 0.42)
    for (let l = 1; l < 14; l++)
      for (let i = 0; i < 40; i++)
        steel.beam(cap((i / 40) * TAU, l * 0.108), cap(((i + 1) / 40) * TAU, l * 0.108), l % 4 ? 0.13 : 0.34)
    // Inside, seen through the gap: bare floors
    for (let l = 1; l < 5; l++)
      for (let i = 0; i < 14; i++) {
        shade(0.8)
        shellPanel(x, z, (i / 14) * TAU, ((i + 1) / 14) * TAU, 13, y + l * 11, 25, y + l * 11 + 0.05, 0.9)
      }
    scaffold(x, y, z, R + 3, 46, 38)
    // Service block wrapped round the foot
    for (const [a, w, l, h] of [
      [-0.6, 24, 30, 22],
      [2.7, 26, 34, 27],
      [3.9, 20, 24, 15],
    ]) {
      const bx = x + Math.cos(a) * 43,
        bz = z + Math.sin(a) * 43
      for (let f = 0; f < h / 5.5; f++)
        for (let i = 0; i < 4; i++) {
          shade(1.5, 0.08)
          const k = i % 2,
            o = i < 2 ? 1 : -1
          if (k) stone.box(bx + (o * w) / 2, y + f * 5.5, bz, 0.8, 5.5, l, 0)
          else stone.box(bx, y + f * 5.5, bz + (o * l) / 2, w, 5.5, 0.8, 0)
          for (let q = 0; q < 5; q++)
            if (rnd() < 0.7) {
              window()
              if (k)
                steel.box(
                  bx + o * (w / 2 + 0.36),
                  y + f * 5.5 + 2,
                  bz - l / 2 + ((q + 0.5) * l) / 5,
                  0.2,
                  1.8,
                  2.4,
                )
              else
                steel.box(
                  bx - w / 2 + ((q + 0.5) * w) / 5,
                  y + f * 5.5 + 2,
                  bz + o * (l / 2 + 0.36),
                  2.2,
                  1.8,
                  0.2,
                )
            }
        }
      for (let i = 0; i < 6; i++) {
        shade(1.05)
        stone.box(bx - w / 2 + ((i + 0.5) * w) / 6, y + h, bz, w / 6 + 0.02, 0.7, l + 1)
      }
    }
    crane(x + 47, y, z + 30, 98, 62, 3.55, 0.5)
    crane(x - 44, y, z + 26, 84, 54, -0.75, 0.15, true)
  }

  // ---------------------------------------------------------------- turbine hall
  {
    const s = begin('turbine', 8, 32, 0.1, 10),
      { x, y, z } = s
    const W = 48,
      L = 136,
      H = 27,
      bays = 17
    for (let i = 0; i < bays; i++) {
      const cz = z - L / 2 + ((i + 0.5) * L) / bays
      for (const o of [-1, 1]) {
        for (let f = 0; f < 3; f++) {
          const k = span(0.93, 1.07)
          if (f === 1) tone(clad, 1.5 * k, 2.1 * k, 2.6 * k)
          else tone(clad, 3.7 * k, 3.7 * k, 3.75 * k)
          for (const q of [-1, 1])
            for (const u of [0, 3.8])
              clad.box(
                x + (o * W) / 2,
                y + 4 + f * 7.6 + u,
                cz + (q * L) / bays / 4,
                0.4,
                3.8,
                L / bays / 2 - 0.03,
              )
        }
        shade(1.3)
        stone.box(x + (o * W) / 2, y - 1, cz, 0.9, 5, L / bays)
        tone(steel, 0.2, 0.23, 0.25)
        steel.box(x + o * (W / 2 + 0.4), y, cz - L / bays / 2, 0.6, H + 0.6, 0.7)
        window()
        steel.box(x + o * (W / 2 + 0.26), y + 20.3, cz, 0.3, 2, L / bays - 1.4)
        // Two unfinished bays keep their frame but not their roof.
        if (i > 14) continue
        tone(clad, 2.6, 2.7, 2.75)
        for (let q = 0; q < 3; q++) {
          const k = (q + 0.5) / 3,
            v = span(0.93, 1.06)
          tone(clad, 2.6 * v, 2.7 * v, 2.75 * v)
          clad.slab(
            [x + o * (W / 2 + 0.6) * k, y + H + 4.4 - 4.4 * k, cz],
            [(o * (W / 2 + 0.6)) / 6, -4.4 / 6, 0],
            [0, 0.22, 0],
            [0, 0, L / bays / 2],
          )
        }
      }
      tone(steel, 0.35, 0.08, 0.05)
      for (const o of [-1, 1]) {
        steel.beam([x, y + H + 3.9, cz], [x + (o * W) / 2, y + H - 0.4, cz], 0.5)
        steel.beam([x, y + H - 0.6, cz], [x + (o * W) / 2, y + H - 0.6, cz], 0.35)
      }
      if (i < 15) {
        tone(clad, 1.8)
        clad.box(x, y + H + 4, cz, 5, 1.8, L / bays - 1.6)
      }
    }
    for (const o of [-1, 1])
      for (let i = 0; i < 8; i++) {
        if (o > 0 && i > 1 && i < 6) continue
        tone(clad, 3.6)
        clad.box(
          x - W / 2 + ((i + 0.5) * W) / 8,
          y,
          z + (o * L) / 2,
          W / 8,
          H + 1 + 3 * (1 - Math.abs(i - 3.5) / 3.5),
          0.5,
        )
      }
    tone(steel, 0.1, 0.18, 0.2)
    for (let i = 0; i < 3; i++) steel.box(x - W / 2 - 0.3, y, z - 40 + i * 38, 0.5, 6, 6.5)
    // Lean-to and roof fans
    for (let i = 0; i < 9; i++) {
      shade(1.3)
      stone.box(x + W / 2 + 6, y, z - 52 + i * 11, 12, 9, 10.9)
      window()
      steel.box(x + W / 2 + 12.1, y + 5, z - 52 + i * 11, 0.3, 1.8, 7)
    }
    for (let i = 0; i < 9; i++) {
      tone(steel, 0.5)
      steel.box(x + W / 2 + 6, y + 9, z - 52 + i * 11, 4, 1.6, 4)
    }
    for (let i = 0; i < 5; i++) {
      tone(steel, 0.38, 0.4, 0.42)
      steel.beam([x - W / 2, y + 7, z - 48 + i * 3], [x - W / 2 - 34, y + 7, z - 48 + i * 3], 1.5)
    }
  }

  // ---------------------------------------------------------------- cooling towers
  function tower(id: string, full: number, rise: number) {
    const s = begin(id, 10, full * rise, 0.1, 8),
      { x, y, z } = s
    const N = 72,
      rows = 24,
      legs = 8
    const r = (h: number) => {
      const k = (h - full * 0.77) / (full * 0.62)
      return full * 0.225 * Math.sqrt(1 + k * k)
    }
    for (let l = 0; l < rows; l++) {
      const h0 = legs + ((full - legs) * l) / rows,
        h1 = legs + ((full - legs) * (l + 1)) / rows
      for (let i = 0; i < N; i++) {
        const edge =
          rise === 1 ? 2 : rise + 0.035 * Math.sin((i / N) * TAU * 2 + 1) + (Math.floor(i / 6) % 2) * 0.03
        if (h1 / full > edge) continue
        shade(1.62 - 0.32 * smoothTop(l / rows), 0.022)
        shellPanel(x, z, (i / N) * TAU, ((i + 1) / N) * TAU, r(h0), y + h0, r(h1), y + h1, 0.9)
      }
    }
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU,
        b = ((i + 1) / N) * TAU,
        R = r(legs),
        Q = r(0) + 1
      shade(1.4)
      stone.beam(
        [x + Math.cos(a) * Q, y - 1, z + Math.sin(a) * Q],
        [x + Math.cos(b) * R, y + legs + 0.4, z + Math.sin(b) * R],
        0.9,
      )
      stone.beam(
        [x + Math.cos(b) * Q, y - 1, z + Math.sin(b) * Q],
        [x + Math.cos(a) * R, y + legs + 0.4, z + Math.sin(a) * R],
        0.9,
      )
      shade(1.2)
      shellPanel(x, z, a, b, Q + 3, y - 1, Q + 3, y + 1.5, 0.7)
      if (rise === 1) {
        shade(1.35)
        shellPanel(x, z, a, b, r(full) + 0.6, y + full - 1.2, r(full) + 0.6, y + full, 1.8)
      } else {
        tone(steel, 0.3, 0.16, 0.09)
        const k = r(full * rise)
        for (const q of [0, 0.5])
          steel.beam(
            [x + Math.cos(a + q * (b - a)) * k, y + full * rise - 5, z + Math.sin(a + q * (b - a)) * k],
            [x + Math.cos(a + q * (b - a)) * k, y + full * rise + 3.6, z + Math.sin(a + q * (b - a)) * k],
            0.2,
          )
      }
    }
    return { s, r }
  }
  tower('towerA', 124, 1)
  {
    const { s, r } = tower('towerB', 124, 0.56)
    scaffold(s.x, s.y + 124 * 0.56 - 15, s.z, r(124 * 0.56) + 0.8, 13, 40)
    crane(s.x, s.y, s.z, 100, 46, 0.7, 0.4)
  }

  // ---------------------------------------------------------------- switchyard
  {
    const s = begin('switchyard', 1.5, 17, 0.05, 4),
      { x, y, z } = s
    for (let i = 0; i < 6; i++) {
      const cx = x - 34,
        cz = z - 40 + i * 16
      shade(1.2)
      stone.box(cx, y - 0.4, cz, 13, 0.9, 11)
      tone(steel, 0.33, 0.37, 0.36)
      steel.box(cx, y + 0.5, cz, 8, 5.2, 4.6)
      tone(steel, 0.27, 0.31, 0.3)
      for (const o of [-1, 1])
        for (let q = 0; q < 6; q++) steel.box(cx - 3.2 + q * 1.3, y + 1, cz + o * 3.2, 0.5, 4, 1.5)
      steel.beam([cx - 3.5, y + 7.2, cz], [cx + 3.5, y + 7.2, cz], 1.5)
      tone(steel, 0.25, 0.09, 0.045)
      for (let q = -1; q < 2; q++)
        steel.lathe(
          cx + q * 2.3,
          cz + 1.3,
          [
            [0.5, y + 5.7],
            [0.28, y + 6.2],
            [0.5, y + 6.6],
            [0.26, y + 7.1],
            [0.42, y + 7.5],
            [0.2, y + 8.6],
          ],
          8,
        )
      shade(1.35)
      stone.box(cx, y, cz + 8, 14, 8, 0.6)
    }
    for (let g = 0; g < 4; g++) {
      const gx = x - 14 + g * 17
      tone(steel, 0.4, 0.42, 0.42)
      for (let i = 0; i < 4; i++)
        steel.truss([gx, y, z - 42 + i * 28], [gx, y + 15, z - 42 + i * 28], 1.2, 6, 0.13)
      for (let i = 0; i < 3; i++)
        steel.truss([gx, y + 15, z - 42 + i * 28], [gx, y + 15, z - 14 + i * 28], 1.1, 10, 0.12)
      for (let i = 0; i < 12; i++) {
        const cz = z - 38 + i * 7
        tone(steel, 0.36)
        steel.beam([gx + 7, y, cz], [gx + 7, y + 3, cz], 0.35)
        tone(steel, 0.26, 0.1, 0.05)
        steel.lathe(
          gx + 7,
          cz,
          [
            [0.32, y + 3],
            [0.2, y + 3.4],
            [0.32, y + 3.8],
            [0.2, y + 4.2],
            [0.32, y + 4.6],
            [0.16, y + 5.6],
          ],
          7,
        )
        tone(steel, 0.12)
        if (g < 3) steel.beam([gx, y + 14, cz], [gx + 17, y + 14, cz], 0.1)
        if (i % 2) steel.beam([gx + 7, y + 5.6, cz], [gx, y + 14, cz], 0.1)
      }
    }
    shade(1.4)
    stone.box(x + 30, y, z + 50, 22, 5, 9)
    for (let q = 0; q < 4; q++) {
      window()
      steel.box(x + 22 + q * 5, y + 2, z + 54.6, 2, 1.6, 0.2)
    }
  }
  // The line leaving over the north-east shoulder is dressing and never falls.
  still()
  {
    const s = spots.switchyard
    const line: [number, number][] = [
      [s.x + 52, s.z - 30],
      [s.x + 190, s.z - 170],
      [s.x + 330, s.z - 330],
      [s.x + 450, s.z - 500],
    ]
    const tips: V[][] = []
    for (const [x, z] of line) {
      const y = height(x, z),
        h = 44,
        c = 0.7,
        q = 0.7
      tone(steel, 0.45, 0.47, 0.47)
      for (const [a, b] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ])
        steel.beam([x + a * 4, y - 2, z + b * 4], [x + a * 0.8, y + h * 0.62, z + b * 0.8], 0.34)
      for (let l = 0; l < 5; l++) {
        const w0 = 4 - l * 0.62,
          w1 = w0 - 0.62,
          y0 = y + (l * h * 0.62) / 5,
          y1 = y0 + (h * 0.62) / 5
        for (const o of [-1, 1]) {
          steel.beam([x - w0, y0, z + o * w0], [x + w1, y1, z + o * w1], 0.17)
          steel.beam([x + o * w0, y0, z - w0], [x + o * w1, y1, z + w1], 0.17)
        }
      }
      steel.truss([x, y + h * 0.6, z], [x, y + h, z], 1.5, 6, 0.16)
      const t: V[] = []
      for (const [k, w] of [
        [0.66, 9],
        [0.79, 7.4],
        [0.92, 5.6],
      ])
        for (const o of [-1, 1]) {
          const p: V = [x + o * w * c, y + h * k, z + o * w * q]
          steel.beam([x, y + h * k + 1, z], p, 0.3)
          steel.beam([x, y + h * k - 0.6, z], p, 0.2)
          tone(steel, 0.2, 0.12, 0.08)
          steel.beam(p, [p[0], p[1] - 2.4, p[2]], 0.28)
          tone(steel, 0.45, 0.47, 0.47)
          t.push([p[0], p[1] - 2.4, p[2]])
        }
      tips.push(t)
    }
    tone(steel, 0.09)
    for (let i = 0; i + 1 < tips.length; i++)
      for (let w = 0; w < 6; w++) {
        const a = tips[i][w],
          b = tips[i + 1][w]
        const at = (k: number): V => [
          a[0] + (b[0] - a[0]) * k,
          a[1] + (b[1] - a[1]) * k - 26 * k * (1 - k),
          a[2] + (b[2] - a[2]) * k,
        ]
        for (let q = 0; q < 9; q++) steel.beam(at(q / 9), at((q + 1) / 9), 0.11)
      }
  }

  // ---------------------------------------------------------------- pump house, with its pipes running inland
  {
    const s = begin('pumphouse', 3, 15, 0.12, 6),
      { x, y, z } = s
    for (let i = 0; i < 6; i++)
      for (const o of [-1, 1]) {
        shade(1.5, 0.08)
        stone.box(x - 17.5 + i * 7, y, z + o * 10, 6.95, 11, 0.8)
        window()
        steel.box(x - 17.5 + i * 7, y + 6, z + o * 10.45, 4.4, 2.6, 0.2)
      }
    for (const o of [-1, 1])
      for (let i = 0; i < 3; i++) {
        shade(1.5, 0.08)
        stone.box(x + o * 21, y, z - 6.6 + i * 6.6, 0.8, 11, 6.6)
      }
    for (let i = 0; i < 6; i++) {
      tone(clad, 1.5, 2.1, 2.6)
      clad.box(x - 17.5 + i * 7, y + 11, z, 7, 0.8, 22)
    }
    for (let i = 0; i < 4; i++) {
      shade(1.2)
      stone.box(x - 18 + i * 12, y - 9, z + 20, 2, 11, 18)
      tone(steel, 0.42, 0.3, 0.05)
      steel.truss([x - 12 + i * 12 - 6, y + 2, z + 27], [x - 12 + i * 12 - 6, y + 9, z + 27], 1, 3, 0.14)
    }
    for (let i = 0; i < 3; i++) {
      shade(1.25)
      stone.box(x - 12 + i * 12, y + 1.4, z + 14, 10, 0.6, 7)
      tone(steel, 0.16, 0.2, 0.2)
      for (let q = 0; q < 8; q++) steel.box(x - 16.4 + i * 12 + q * 1.2, y - 6, z + 26, 0.25, 8, 0.25)
    }
    tone(steel, 0.42, 0.3, 0.05)
    steel.beam([x - 20, y + 9, z + 27], [x + 20, y + 9, z + 27], 0.9)
    for (let i = 0; i < 3; i++) {
      tone(steel, 0.3, 0.42, 0.44)
      steel.lathe(
        x - 12 + i * 12,
        z - 15,
        [
          [0, y + 4],
          [2.4, y + 4],
          [2.4, y],
          [2.4, y],
        ],
        14,
      )
      steel.lathe(
        x - 12 + i * 12,
        z - 15,
        [
          [2.4, y],
          [2.4, y + 3.6],
          [1.2, y + 5],
          [0, y + 5.2],
        ],
        14,
      )
    }
    still()
    for (let p = 0; p < 2; p++) {
      const end = -60,
        n = 34
      for (let i = 0; i < n; i++) {
        const z0 = z - 18 + ((end - z + 18) * i) / n,
          z1 = z - 18 + ((end - z + 18) * (i + 1)) / n,
          px = x - 4 + p * 6
        const g0 = Math.max(height(px, z0), height(px, z1)) + 1.9
        tone(steel, 0.42, 0.45, 0.44)
        steel.tube([px, g0, z0], [px, g0, z1 - 0.3], 1.05, 12, false)
        steel.tube([px, g0, z0 - 0.3], [px, g0, z0 + 0.3], 1.3, 12)
        shade(1.2)
        stone.box(px, g0 - 4, z0, 3, 3.2, 1.2)
      }
    }
  }

  // ---------------------------------------------------------------- oil tanks
  {
    const s = begin('tanks', 2, 17, 0.06, 5),
      { x, y, z } = s
    for (const [ox, oz] of [
      [-19, -19],
      [19, -19],
      [-19, 19],
      [19, 19],
    ]) {
      const cx = x + ox,
        cz = z + oz,
        N = 26,
        h = 14.5,
        r = 14
      for (let l = 0; l < 3; l++)
        for (let i = 0; i < N; i++) {
          const a = ((i + 0.5) / N) * TAU,
            w = r * Math.tan(Math.PI / N) * 1.01,
            k = span(0.62, 0.7)
          tone(steel, k, k * 0.98, k * 0.92)
          if (l === 2) tone(steel, 0.36, 0.08, 0.05)
          steel.slab(
            [cx + Math.cos(a) * r, y + (l + 0.5) * (h / 3), cz + Math.sin(a) * r],
            [-Math.sin(a) * w, 0, Math.cos(a) * w],
            [0, h / 6, 0],
            [Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12],
          )
        }
      for (let i = 0; i < N; i++) {
        const a = ((i + 0.5) / N) * TAU
        tone(steel, 0.6, 0.6, 0.57)
        steel.slab(
          [cx + Math.cos(a) * r * 0.5, y + h + 0.9, cz + Math.sin(a) * r * 0.5],
          [Math.cos(a) * r * 0.5, -0.9, Math.sin(a) * r * 0.5],
          [-Math.sin(a) * r * 0.12, 0, Math.cos(a) * r * 0.12],
          [0, 0.08, 0],
        )
        tone(steel, 0.75, 0.6, 0.1)
        const b = ((i + 1.5) / N) * TAU
        steel.beam(
          [cx + Math.cos(a) * r, y + h + 1.1, cz + Math.sin(a) * r],
          [cx + Math.cos(b) * r, y + h + 1.1, cz + Math.sin(b) * r],
          0.1,
        )
        if (i < 12) {
          tone(steel, 0.5, 0.5, 0.5)
          steel.beam(
            [cx + Math.cos(a) * (r + 0.8), y + i * 1.2, cz + Math.sin(a) * (r + 0.8)],
            [cx + Math.cos(b) * (r + 0.8), y + (i + 1) * 1.2, cz + Math.sin(b) * (r + 0.8)],
            1.1,
            0.25,
          )
        }
      }
    }
    for (const o of [-1, 1])
      for (let i = 0; i < 6; i++) {
        shade(1.3)
        stone.box(x + o * 41, y - 0.4, z - 35 + i * 14, 0.7, 2.6, 14)
        stone.box(x - 35 + i * 14, y - 0.4, z + o * 41, 14, 2.6, 0.7)
      }
    tone(steel, 0.35, 0.36, 0.34)
    steel.beam([x - 19, y + 1, z], [x + 60, y + 1, z], 0.8)
    steel.beam([x, y + 1.2, z - 19], [x, y + 1.2, z + 19], 0.8)
  }

  // ---------------------------------------------------------------- command building
  {
    const s = begin('command', 5, 19, 0.12, 6),
      { x, y, z } = s
    const W = 46,
      L = 22,
      fl = 4.2
    for (let f = 0; f < 4; f++) {
      const w = f === 3 ? 22 : W,
        l = f === 3 ? 14 : L,
        n = f === 3 ? 4 : 8,
        ox = f === 3 ? -6 : 0
      for (let i = 0; i < n; i++)
        for (const o of [-1, 1]) {
          const cx = x + ox - w / 2 + ((i + 0.5) * w) / n
          shade(1.65, 0.05)
          stone.box(cx, y + f * fl, z + (o * l) / 2, w / n, 1.5, 0.6)
          stone.box(cx, y + f * fl + 3.3, z + (o * l) / 2, w / n, 0.9, 0.6)
          shade(1.3, 0.05)
          stone.box(cx - w / n / 2, y + f * fl, z + o * (l / 2 + 0.25), 0.7, fl, 0.7)
          window()
          steel.box(cx, y + f * fl + 1.5, z + o * (l / 2 - 0.1), w / n - 0.5, 1.8, 0.2)
        }
      for (const o of [-1, 1])
        for (let i = 0; i < 3; i++) {
          shade(1.6, 0.05)
          stone.box(x + ox + (o * w) / 2, y + f * fl, z - l / 3 + (i * l) / 3, 0.6, fl, l / 3)
        }
      for (let i = 0; i < n; i++) {
        shade(1.15)
        stone.box(x + ox - w / 2 + ((i + 0.5) * w) / n, y + (f + 1) * fl - 0.25, z, w / n, 0.5, l + 0.8)
      }
    }
    toppling(x + 14, y + fl * 3, z, 0.3)
    tone(steel, 0.55, 0.1, 0.06)
    steel.truss([x + 14, y + fl * 3, z], [x + 14, y + fl * 3 + 26, z], 1.3, 12, 0.12)
    tone(steel, 0.75)
    steel.lathe(
      x + 14,
      z,
      [
        [1.8, y + fl * 3 + 20],
        [1.8, y + fl * 3 + 20.6],
        [0, y + fl * 3 + 21],
      ],
      12,
    )
    loose()
    tone(steel, 0.8, 0.8, 0.78)
    for (const [ox, r] of [
      [-12, 3],
      [-3, 2],
    ])
      steel.lathe(
        x + ox,
        z + 1,
        [
          [r * 0.8, y + fl * 4],
          [r, y + fl * 4 + r * 0.7],
          [r * 0.8, y + fl * 4 + r * 1.4],
          [r * 0.4, y + fl * 4 + r * 1.75],
          [0, y + fl * 4 + r * 1.85],
        ],
        14,
      )
    for (let i = 0; i < 4; i++) {
      tone(steel, 0.5)
      steel.box(x + 2 + i * 5, y + fl * 3, z - 6, 3, 1.6, 2.4)
    }
  }

  // ---------------------------------------------------------------- pier
  {
    const s = begin('pier', 0, 14, 0.02, 3),
      { x, z } = s
    const L = s.half[2] * 2,
      y = 4.2,
      n = 18
    // Fallen decking ends on the sea bed rather than on the surface.
    for (const k of all) {
      const old = k.rule
      k.rule = (a, b, c) => ({
        ...old(a, b, c),
        rest: -6 - rnd() * 3,
        delay: rnd() * 1.1,
        stage: b < 0 ? 0 : old(a, b, c).stage,
      })
    }
    for (let i = 0; i < n; i++) {
      const cz = z - L / 2 + ((i + 0.5) * L) / n,
        w = i > 12 ? 30 : 13
      for (let q = 0; q < (i > 12 ? 3 : 1); q++) {
        shade(1.25)
        stone.box(x + (i > 12 ? (q - 1) * 10 : 0), y - 1, cz, w / (i > 12 ? 3 : 1), 1, L / n)
      }
      for (const o of [-1, 1]) {
        shade(0.85)
        stone.box(x + o * (w / 2 - 1.4), -14, cz, 1.3, 17.4, 1.3)
        tone(steel, 0.05)
        if (i % 2) steel.box(x + o * (w / 2 + 0.4), 1, cz, 0.9, 3, 1.6)
        if (i % 3 === 0) {
          tone(steel, 0.4)
          steel.beam([x + o * (w / 2 - 0.4), y, cz], [x + o * (w / 2 - 0.4), y + 8, cz], 0.25)
          tone(steel, 0.8, 0.8, 0.8, 1)
          steel.box(x + o * (w / 2 - 1.2), y + 8, cz, 1.8, 0.25, 0.6)
        }
      }
    }
    const cx = x + 8,
      cz = z + L / 2 - 34
    toppling(cx, y, cz, 0.3)
    tone(steel, 0.08, 0.2, 0.33)
    for (const [a, b] of [
      [-3, -4],
      [3, -4],
      [3, 4],
      [-3, 4],
    ])
      steel.beam([cx + a, y, cz + b], [cx + a * 0.5, y + 15, cz + b * 0.5], 0.9)
    steel.box(cx, y + 15, cz, 6, 4.5, 8)
    steel.truss([cx + 2, y + 18, cz], [cx + 30, y + 36, cz + 6], 1.7, 12, 0.2)
    steel.beam([cx, y + 26, cz], [cx + 30, y + 36, cz + 6], 0.2)
    steel.beam([cx, y + 19, cz], [cx, y + 26, cz], 0.6)
    loose()
    for (let i = 0; i < 9; i++)
      container(x - 9 + (i % 3) * 3, y + Math.floor(i / 6) * 2.6, z + L / 2 - 14 - (i % 2) * 7, 0)
  }

  function container(x: number, y: number, z: number, yaw: number) {
    const c = [
      [0.5, 1.5, 2.6],
      [2.6, 0.6, 0.35],
      [0.7, 1.9, 1.2],
      [2.5, 1.7, 0.4],
      [2.2, 2.2, 2.2],
    ][(rnd() * 5) | 0]
    tone(clad, c[0], c[1], c[2])
    clad.box(x, y, z, 2.5, 2.6, 6.1, yaw)
  }

  // ---------------------------------------------------------------- dressing: huts, stores, fence, defences
  still()
  const flat = (x: number, z: number) => height(x, z)
  function shed(x: number, z: number, w: number, l: number, h: number, yaw: number, c: V) {
    const y = flat(x, z) - 0.4
    tone(clad, c[0], c[1], c[2])
    clad.box(x, y, z, w, h, l, yaw)
    const u = Math.cos(yaw),
      v = Math.sin(yaw),
      k = w / 2 + 0.5
    tone(clad, 2, 2.05, 2.1)
    for (const o of [-1, 1])
      clad.slab(
        [x + (o * u * k) / 2, y + h + k * 0.17, z + (o * v * k) / 2],
        [(u * k) / 2, -o * k * 0.17, (v * k) / 2],
        [0, 0.15, 0],
        [(-v * (l + 1)) / 2, 0, (u * (l + 1)) / 2],
      )
    for (let i = 0; i < l / 6; i++)
      for (const o of [-1, 1]) {
        window()
        const d = -l / 2 + 3 + i * 6
        steel.box(
          x + o * u * (w / 2 + 0.05) - v * d,
          y + h * 0.45,
          z + o * v * (w / 2 + 0.05) + u * d,
          0.2,
          1.4,
          2.2,
          yaw,
        )
      }
  }
  for (let i = 0; i < 6; i++) shed(-262 + i * 17, 262, 9, 30, 3.6, 0, [2.6, 2.5, 1.9])
  for (const [x, z, w, l, h, a] of [
    [40, 120, 24, 44, 9, 0.02],
    [82, 118, 18, 36, 7, 0],
    [-60, -235, 26, 50, 10, Math.PI / 2],
    [250, -120, 20, 40, 8, 0],
    [30, -250, 22, 34, 8, 0],
    [-60, 230, 16, 30, 6, Math.PI / 2],
    [270, 130, 16, 34, 6, 0],
  ] as const)
    shed(x, z, w, l, h, a, [3, 3, 2.9])
  for (let i = 0; i < 70; i++) {
    const g = i % 3,
      x = [-24, 60, 208][g] + (i % 7) * 3.1,
      z = [70, 176, 300][g] + Math.floor((i % 21) / 7) * 7.2
    container(x, flat(x, z) + (i > 40 ? 2.6 : 0), z, 0)
  }
  // Building materials: pipe stacks, bar mats, precast rings, spoil
  for (let i = 0; i < 90; i++) {
    const x = span(-120, 40),
      z = span(20, 105),
      y = flat(x, z),
      k = i % 4
    if (k === 0) {
      tone(steel, 0.14, 0.075, 0.05)
      for (let q = 0; q < 4; q++)
        steel.tube(
          [x - 6, y + 0.3 + (q > 2 ? 0.5 : 0), z + (q > 2 ? 0.6 : q * 0.6)],
          [x + 6, y + 0.3 + (q > 2 ? 0.5 : 0), z + (q > 2 ? 0.6 : q * 0.6)],
          0.3,
        )
    } else if (k === 1) {
      shade(1.3)
      stone.box(x, y - 0.2, z, span(2, 7), span(0.8, 2.6), span(1.5, 4), rnd() * 3)
    } else if (k === 2) {
      tone(steel, 0.5, 0.4, 0.2)
      steel.box(x, y, z, 3, 1.2, 2, rnd() * 3)
    } else {
      shade(1.2)
      stone.lathe(
        x,
        z,
        [
          [1.6, y],
          [1.6, y + 2.2],
          [1.3, y + 2.2],
          [1.3, y + 0.2],
          [0, y + 0.2],
        ],
        12,
      )
    }
  }
  // Pipe and beam stacks in rows, each held by timber bearers
  const store = (x: number, z: number, k: number) => {
    const y = flat(x, z),
      l = span(4, 7),
      turn = rnd() < 0.5
    const at = (a: number, h: number, b: number): V => (turn ? [x + b, y + h, z + a] : [x + a, y + h, z + b])
    if (k === 0) {
      const r = span(0.35, 0.75),
        n = 6,
        rust = rnd() < 0.5
      if (rust) tone(steel, 0.12, 0.062, 0.04)
      else tone(steel, 0.2, 0.24, 0.24)
      for (let h = 0; h < 3; h++)
        for (let q = 0; q < n - h; q++)
          steel.tube(
            at(-l, r + h * r * 1.74, (q + h / 2) * r * 2),
            at(l, r + h * r * 1.74, (q + h / 2) * r * 2),
            r,
            8,
            true,
          )
    } else if (k === 1) {
      tone(steel, 0.13, 0.062, 0.04)
      for (let h = 0; h < 4; h++)
        for (let q = 0; q < 5; q++)
          steel.beam(
            at(-l, 0.3 + h * 0.62, q * 1.1),
            at(l + span(-0.5, 0.5), 0.3 + h * 0.62, q * 1.1),
            0.5,
            0.42,
          )
    } else {
      for (let h = 0; h < 5; h++) {
        tone(stone, span(0.95, 1.3))
        const a = at(span(-0.2, 0.2), h * 0.55, 0)
        stone.box(a[0], a[1], a[2], turn ? 3 : 7, 0.34, turn ? 7 : 3)
      }
    }
    tone(steel, 0.28, 0.19, 0.1)
    for (const o of [-0.6, 0.6]) steel.beam(at(o * l, 0.08, -0.6), at(o * l, 0.08, 5.6), 0.22)
  }
  for (const [ox, oz, nx, nz] of [
    [-108, 34, 6, 4],
    [66, 58, 3, 2],
    [-252, 60, 3, 5],
    [-262, 160, 3, 3],
    [120, 262, 4, 2],
    [255, 78, 2, 2],
    [-20, -232, 3, 2],
  ] as const)
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++)
        if (rnd() < 0.82) store(ox + i * 18 + span(-1.5, 1.5), oz + j * 13 + span(-1, 1), (rnd() * 3) | 0)
  // Spoil and aggregate
  for (const [x, z, r, h, c] of [
    [-250, 25, 15, 6.5, 0],
    [-272, 40, 11, 5, 0],
    [-236, 44, 9, 4, 1],
    [-70, 128, 9, 4.4, 2],
    [-52, 131, 7, 3.6, 1],
    [-30, 262, 13, 5.5, 0],
    [8, 268, 9, 4, 0],
    [40, -30, 8, 3.6, 2],
    [262, 228, 12, 5, 0],
    [-120, -262, 14, 6, 0],
    [95, -262, 12, 5, 1],
    [282, 60, 11, 4.6, 0],
    [-275, -240, 13, 5, 0],
    [112, 190, 7, 3, 2],
  ] as const) {
    if (c === 0) tone(stone, 0.62, 0.52, 0.38)
    else if (c === 1) tone(stone, 0.95, 0.93, 0.92)
    else tone(stone, 1.25, 1.08, 0.8)
    stone.mound(x, flat(x, z), z, r, h, rnd() * 9)
  }
  // Site cabins, stacked two high with outside stairs
  const cabins = (x: number, z: number, n: number, yaw: number) => {
    const y = flat(x, z),
      u = Math.cos(yaw),
      v = Math.sin(yaw),
      blue = rnd() < 0.5
    for (let f = 0; f < 2; f++)
      for (let i = 0; i < n; i++) {
        if (f && i > n - 2) continue
        const d = i * 6.3,
          cx = x + u * d,
          cz = z + v * d
        if (blue) tone(clad, 0.7, 1.3, 2.3)
        else tone(clad, 3.3, 3.2, 2.8)
        clad.box(cx, y + 0.2 + f * 2.8, cz, 6.1, 2.7, 2.5, yaw)
        for (const o of [-1, 1])
          for (const w of [-1.6, 1.4]) {
            window(0.05)
            steel.box(
              cx + u * w - v * o * 1.27,
              y + 1.3 + f * 2.8,
              cz + v * w + u * o * 1.27,
              1.5,
              1,
              0.08,
              yaw,
            )
          }
        tone(steel, 0.32)
        steel.box(cx - v * 1.9, y + 2.9 + f * 2.8 - (f ? 2.8 : 0), cz + u * 1.9, 6.2, 0.12, 1.2, yaw)
      }
    tone(steel, 0.32)
    steel.beam(
      [x + u * n * 6.3 - v * 1.9, y, z + v * n * 6.3 + u * 1.9],
      [x + u * (n - 1) * 6.3 - v * 1.9, y + 2.9, z + v * (n - 1) * 6.3 + u * 1.9],
      1,
      0.15,
    )
  }
  cabins(-92, 92, 6, 0)
  cabins(-92, 102, 6, 0)
  cabins(58, 26, 5, Math.PI / 2)
  cabins(-140, -20, 5, Math.PI / 2)
  cabins(205, -100, 4, 0)
  cabins(120, 300, 4, 0.02)
  cabins(-262, 128, 5, 0)
  // Parked machines, simple on purpose
  const wheel = (x: number, y: number, z: number, ax: number, az: number, r: number, w: number) => {
    tone(steel, 0.025)
    steel.tube([x - ax * w, y + r, z - az * w], [x + ax * w, y + r, z + az * w], r, 10)
    tone(steel, 0.3, 0.29, 0.26)
    steel.tube(
      [x - ax * w * 1.05, y + r, z - az * w * 1.05],
      [x + ax * w * 1.05, y + r, z + az * w * 1.05],
      r * 0.45,
      7,
    )
  }
  const machine = (x: number, z: number, yaw: number, kind: number) => {
    const y = flat(x, z),
      u = Math.cos(yaw),
      v = Math.sin(yaw)
    const at = (a: number, h: number, b: number): V => [x + u * a - v * b, y + h, z + v * a + u * b]
    const block = (a: number, h: number, b: number, w: number, t: number, l: number) => {
      const p = at(a, h, b)
      steel.box(p[0], p[1], p[2], w, t, l, yaw)
    }
    const paint = () => tone(steel, 0.62, 0.34, 0.03)
    if (kind < 2) {
      const tipper = kind === 0
      for (const a of [-2.6, -1.3, 2.6]) for (const b of [-1.1, 1.1]) wheel(...at(a, 0, b), -v, u, 0.55, 0.28)
      tone(steel, 0.08)
      block(0, 0.7, 0, 7.6, 0.4, 1.4)
      if (tipper) tone(steel, 0.5, 0.09, 0.04)
      else tone(steel, 0.66, 0.66, 0.62)
      block(2.9, 0.9, 0, 2, 2.1, 2.4)
      tone(steel, 0.02, 0.03, 0.04)
      block(3.1, 1.9, 0, 1.7, 0.8, 2.45)
      if (tipper) {
        tone(steel, 0.34, 0.34, 0.32)
        block(-1.2, 1.1, 1.15, 5.2, 1.4, 0.12)
        block(-1.2, 1.1, -1.15, 5.2, 1.4, 0.12)
        block(1.4, 1.1, 0, 0.12, 1.8, 2.4)
        block(-1.2, 1.1, 0, 5.2, 0.15, 2.3)
        tone(stone, 0.6, 0.5, 0.37)
        const p = at(-1.2, 1.4, 0)
        stone.mound(p[0], p[1], p[2], 1.9, 1.2, 2)
      } else {
        tone(stone, 1.6)
        steel.tube(at(-3.4, 2.1, 0), at(1.3, 1.9, 0), 1.15, 12)
      }
    } else if (kind === 2) {
      tone(steel, 0.05)
      for (const b of [-1.2, 1.2]) {
        block(0, 0.05, b, 3.8, 0.9, 0.6)
        for (const a of [-1.9, 1.9]) steel.tube(at(a, 0.5, b - 0.3), at(a, 0.5, b + 0.3), 0.46, 9)
      }
      paint()
      block(-0.5, 1.05, 0, 3.2, 1.3, 2.6)
      block(0.6, 1.1, 0.75, 1.5, 2, 1.1)
      tone(steel, 0.02, 0.03, 0.04)
      block(0.62, 2, 0.75, 1.55, 0.8, 1.15)
      paint()
      steel.beam(at(0.8, 1.7, -0.4), at(3.6, 4.7, -0.4), 0.5, 0.6)
      steel.beam(at(3.6, 4.7, -0.4), at(6, 2.4, -0.4), 0.4, 0.45)
      tone(steel, 0.16)
      block(5.9, 1, -0.4, 1.1, 1.4, 1.2)
    } else if (kind === 3) {
      for (const a of [-1.5, 1.5]) for (const b of [-1.2, 1.2]) wheel(...at(a, 0, b), -v, u, 0.85, 0.32)
      paint()
      block(-1.3, 0.9, 0, 2.6, 1.4, 1.9)
      tone(steel, 0.03, 0.035, 0.04)
      block(0.2, 1, 0, 1.4, 2.2, 1.6)
      paint()
      for (const b of [-0.8, 0.8]) steel.beam(at(0.8, 1.7, b), at(3.4, 0.7, b), 0.25, 0.3)
      tone(steel, 0.2)
      block(3.8, 0.2, 0, 1.2, 1.1, 2.9)
    } else {
      for (const a of [-1.3, 1.3]) for (const b of [-0.8, 0.8]) wheel(...at(a, 0, b), -v, u, 0.36, 0.14)
      const c = [
        [0.5, 0.5, 0.48],
        [0.07, 0.1, 0.14],
        [0.35, 0.06, 0.04],
      ][(rnd() * 3) | 0]
      tone(steel, c[0], c[1], c[2])
      block(0, 0.4, 0, 4.4, 0.7, 1.8)
      block(0.4, 1.1, 0, 2, 0.75, 1.65)
      tone(steel, 0.02, 0.03, 0.035)
      block(0.4, 1.2, 0, 2.05, 0.5, 1.7)
    }
  }
  for (const [x, z, a, k] of [
    [-20, 42, 0.4, 2],
    [-46, 140, 2, 3],
    [-240, 32, 1.1, 2],
    [-226, 60, 0.2, 0],
    [30, -44, 2.4, 0],
    [16, -38, 2.2, 1],
    [-66, -20, 0.3, 1],
    [64, -170, 1.6, 0],
    [76, -168, 1.5, 0],
    [-24, 250, 0.7, 2],
    [22, 256, 2.7, 3],
    [205, 118, 0, 0],
    [205, 124, 0, 1],
    [205, 130, 0, 0],
    [-100, -240, 0.9, 2],
    [110, 184, 3, 3],
    [-160, 206, 1.57, 1],
    [150, 345, 0.3, 0],
    [160, 430, 1.5, 3],
  ] as const)
    machine(x, z, a, k)
  for (let i = 0; i < 26; i++) machine(-192 + (i % 13) * 3.1, 160 + Math.floor(i / 13) * 11, Math.PI / 2, 4)
  for (let i = 0; i < 9; i++) machine(70 + i * 3.2, 86, Math.PI / 2, i % 4 ? 4 : 3)
  // Site hoarding round the dome yard, and loose concrete barriers along the haul road
  const hoard: [number, number][] = [
    [-112, 18],
    [-112, 112],
    [44, 112],
    [44, 18],
    [-10, 18],
  ]
  for (let e = 0; e + 1 < hoard.length; e++) {
    const [ax, az] = hoard[e],
      [bx, bz] = hoard[e + 1],
      n = Math.round(Math.hypot(bx - ax, bz - az) / 3.2),
      turn = Math.atan2(bz - az, bx - ax)
    for (let i = 0; i < n; i++) {
      if (i % 17 > 14) continue
      const k = (i + 0.5) / n,
        x = ax + (bx - ax) * k,
        z = az + (bz - az) * k,
        q = span(0.85, 1.05)
      tone(clad, 1.1 * q, 1.7 * q, 1.5 * q)
      clad.box(x, flat(x, z), z, 3.1, 2.2, 0.12, turn)
    }
  }
  for (let i = 0; i < 46; i++) {
    const x = 18 - (i % 23) * 0.55,
      z = 200 - (i % 23) * 7
    shade(1.4)
    stone.box(x + (i < 23 ? -7 : 7), flat(x, z), z, 0.6, 0.9, 3.2, 0.06)
  }
  // Two smaller frames going up behind the works
  for (const [fx, fz, nx, nz, nf] of [
    [-60, -170, 5, 4, 4],
    [190, -235, 4, 6, 3],
  ] as const) {
    const y = flat(fx, fz)
    for (let f = 0; f <= nf; f++)
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < nz; j++) {
          const x = fx + i * 7,
            z = fz + j * 7
          shade(1.35)
          if (f < nf || rnd() < 0.5) stone.box(x, y + f * 4.4, z, 0.8, f === nf ? 2.2 : 4.4, 0.8)
          if (f && i < nx - 1 && j < nz - 1 && (f < nf || rnd() < 0.6)) {
            shade(1.2)
            stone.box(x + 3.5, y + f * 4.4 - 0.4, z + 3.5, 7, 0.4, 7)
          }
        }
  }
  // Fence and lamp posts
  const ring: [number, number][] = [
    [-300, -270],
    [320, -290],
    [335, 330],
    [40, 345],
    [-300, 330],
    [-300, -270],
  ]
  for (let e = 0; e + 1 < ring.length; e++) {
    const [ax, az] = ring[e],
      [bx, bz] = ring[e + 1],
      n = Math.round(Math.hypot(bx - ax, bz - az) / 9)
    for (let i = 0; i < n; i++) {
      const x = ax + ((bx - ax) * i) / n,
        z = az + ((bz - az) * i) / n,
        X = ax + ((bx - ax) * (i + 1)) / n,
        Z = az + ((bz - az) * (i + 1)) / n
      const y = flat(x, z),
        Y = flat(X, Z)
      tone(steel, 0.4)
      steel.beam([x, y - 0.5, z], [x, y + 3, z], 0.14)
      for (const h of [1.5, 2.8]) steel.beam([x, y + h, z], [X, Y + h, Z], 0.07)
      if (i % 6 === 0) {
        steel.beam([x, y, z], [x, y + 11, z], 0.24)
        tone(steel, 0.85, 0.85, 0.85, 1)
        steel.box(x, y + 11, z, 1.5, 0.3, 0.8)
      }
    }
  }
  for (const p of pads) {
    // Concrete stand inside a broken ring of earth-coloured revetments; the crews' own vehicles go on top.
    tone(stone, 0.95, 0.94, 0.92)
    stone.lathe(
      p.x,
      p.z,
      [
        [p.r * 0.72, p.y - 1.5],
        [p.r * 0.72, p.y + 0.06],
        [0, p.y + 0.07],
      ],
      28,
    )
    const n = 14
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * TAU
      if (Math.abs(a - Math.PI / 2) < 0.42) continue
      tone(stone, 0.62, 0.55, 0.42)
      const c = Math.cos(a),
        s = Math.sin(a),
        r = p.r * 0.9,
        w = r * Math.tan(Math.PI / n)
      stone.slab(
        [p.x + c * r, p.y + 0.55, p.z + s * r],
        [-s * w, 0, c * w],
        [c * 0.35, 0.85, s * 0.35],
        [c * 0.7, -0.15, s * 0.7],
      )
    }
  }
}
const smoothTop = (k: number) => k * k
