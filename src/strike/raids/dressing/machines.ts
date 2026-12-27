/** Plant and outdoor hardware. */
import type { PropKind } from '../art'
import type { Builder } from '../dressing'
import { lamp, shade, skin, skins, type Skin } from './kit'

const steel = skins.zinc
type V3 = [number, number, number]

const generator: Builder = (k, w, h, d, v) => {
  // Enclosed diesel set. Long side on X, controls and doors on +Z.
  const s = skin('paint', ['#8a6d22', '#4a5a4b', '#5b6468'][v % 3], 0.5, 0.15, 0.75)
  const frame = skin('paint', '#26292a', 0.6, 0.2, 0.8)
  const skid = Math.min(0.16, h * 0.12),
    stack = Math.min(0.2, h * 0.14),
    body = h - skid - stack
  const bw = w - 0.06,
    bd = d - 0.07,
    f = bd / 2
  for (const q of [-1, 1]) {
    k.box(frame, 0, 0, q * (d / 2 - 0.06), w, skid, 0.1, { r: 0.005 })
    for (const x of [-0.3, 0.3])
      k.box(shade(frame, 0.3), x * w, skid * 0.25, q * (d / 2 - 0.009), 0.18, skid * 0.5, 0.004, { r: 0 })
  }
  k.box(frame, 0, skid * 0.4, 0, w - 0.1, skid * 0.6, d - 0.16, { r: 0.002 })
  k.box(s, 0, skid, 0, bw, body - 0.03, bd, { r: 0.012 })
  k.box(shade(s, 0.95), 0, h - stack - 0.03, 0, bw + 0.03, 0.03, bd + 0.03, { r: 0.01 })
  const doors = Math.max(2, Math.round(bw / 0.62)),
    dw = bw / doors,
    dh = body - 0.12
  for (const side of [1, -1])
    k.within(0, skid + 0.045, 0, [0, side > 0 ? 0 : Math.PI, 0], () => {
      for (let i = 0; i < doors; i++) {
        const x = -bw / 2 + (i + 0.5) * dw
        k.box(shade(s, 0.12), x, 0, f - 0.001, dw - 0.014, dh, 0.003, { r: 0 })
        k.box(shade(s, k.rng.range(0.95, 1.06)), x, 0.005, f + 0.008, dw - 0.026, dh - 0.01, 0.014, {
          r: 0.004,
        })
        const z = f + 0.0155
        if (side > 0 && i === doors - 1) {
          // Control hatch
          const pw = dw * 0.76,
            ph = Math.min(dh * 0.44, pw * 0.85)
          const y = dh * 0.7
          k.box(skins.black, x, y - ph / 2, z + 0.003, pw, ph, 0.012, { r: 0.004 })
          k.box(
            skin('paint', '#6d716e', 0.6, 0.2, 0.3),
            x,
            y - ph / 2 + 0.012,
            z + 0.006,
            pw - 0.024,
            ph - 0.024,
            0.01,
            { r: 0.002 },
          )
          const pz = z + 0.0115
          for (let q = 0; q < 3; q++)
            k.mark(
              (['dial2', 'dial1', 'dial0'] as const)[q],
              x + (q - 1) * pw * 0.29,
              y + ph * 0.22,
              pz,
              pw * 0.24,
              pw * 0.24,
              { rough: 0.2 },
            )
          k.mark('scrLog', x - pw * 0.2, y - ph * 0.2, pz, pw * 0.42, ph * 0.3, { glow: 0.6, rough: 0.15 })
          k.can(skin('plastic', '#a5261b', 0.4), x + pw * 0.3, y - ph * 0.2, pz - 0.001, 0.024, 0.026, {
            seg: 12,
            rim: 0.007,
            turn: [Math.PI / 2, 0, 0],
          })
          for (let q = 0; q < 2; q++)
            k.can(
              lamp(q ? '#4fc06a' : '#d9902c'),
              x + pw * (0.1 + 0.0 * q),
              y - ph * (0.1 + q * 0.18),
              pz - 0.001,
              0.008,
              0.007,
              { seg: 8, turn: [Math.PI / 2, 0, 0] },
            )
          k.mark('danger', x - pw * 0.24, dh * 0.33, z, 0.17, 0.11)
          k.mark('notice', x + pw * 0.26, dh * 0.33, z, 0.17, 0.11)
        } else {
          k.louvre(s, x, dh * 0.7, z, dw * 0.66, dh * 0.36, 9, 0.016)
          if (side < 0 || i) k.louvre(s, x, dh * 0.26, z, dw * 0.66, dh * 0.24, 6, 0.016)
          else k.mark('nameplate', x, dh * 0.3, z, 0.19, 0.11)
        }
        k.box(skins.dark, x + dw * 0.38, dh * 0.42, z + 0.002, 0.035, 0.11, 0.006, { r: 0.002 })
        k.handle(skins.black, x + dw * 0.38, dh * 0.42 + 0.055, z + 0.003, 0.075, 0.02, 0.006, [
          0,
          0,
          Math.PI / 2,
        ])
        for (const q of [0.12, 0.88])
          k.can(s, x - dw / 2 + 0.014, dh * q - 0.04, f + 0.012, 0.008, 0.08, { seg: 7 })
        k.mark('rustRuns', x, dh * 0.14, z + 0.0005, dw * 0.8, dh * 0.24, { alpha: 0.55, rough: 1 })
      }
    })
  // Radiator end and lifting frame
  for (const q of [-1, 1])
    k.within(q * (bw / 2), skid + body * 0.52, 0, [0, (q * Math.PI) / 2, 0], () => {
      k.box(shade(s, 0.1), 0, -body * 0.34, 0.002, bd * 0.78, body * 0.68, 0.003, { r: 0 })
      if (q > 0) {
        for (let i = 0; i < 16; i++)
          k.box(skins.dark, 0, -body * 0.33 + (i * body * 0.66) / 16, 0.008, bd * 0.76, 0.006, 0.012, { r: 0 })
        k.mark('mesh', 0, 0, 0.016, bd * 0.76, body * 0.66, { rough: 0.6 })
      } else
        for (let i = 0; i < 9; i++)
          k.box(s, 0, -body * 0.33 + (i * body * 0.66) / 9, 0.012, bd * 0.76, 0.004, body * 0.07, {
            r: 0.001,
            turn: [0.8, 0, 0],
          })
      for (const e of [-1, 1]) k.box(s, e * bd * 0.4, -body * 0.36, 0.01, 0.03, body * 0.72, 0.02, { r: 0.004 })
      for (const e of [-1, 1]) k.box(s, 0, e * body * 0.35 - 0.015, 0.01, bd * 0.83, 0.03, 0.02, { r: 0.004 })
    })
  const top = h - stack
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      k.box(frame, x * bw * 0.36, top - 0.004, z * bd * 0.36, 0.09, 0.012, 0.05, { r: 0.002 })
      k.lathe(
        frame,
        x * bw * 0.36,
        top + 0.035,
        z * bd * 0.36 - 0.006,
        [
          [0.016, 0],
          [0.034, 0],
          [0.034, 0.012],
          [0.016, 0.012],
          [0.016, 0],
        ],
        { seg: 12, turn: [Math.PI / 2, 0, 0] },
      )
    }
  // Exhaust with a rain flap
  const ex = skin('rust', '#5a3a26', 0.95, 0.2)
  k.can(ex, -bw * 0.12, top, -bd * 0.18, 0.045, stack * 0.78, { seg: 14 })
  k.can(ex, -bw * 0.12, top, -bd * 0.18, 0.075, 0.02, { seg: 14 })
  k.box(ex, -bw * 0.12, top + stack - 0.03, -bd * 0.18, 0.1, 0.005, 0.1, { r: 0.002, turn: [0, 0, 0.3] })
  k.can(skins.black, bw * 0.08, top - 0.002, bd * 0.24, 0.045, 0.035, { seg: 14, rim: 0.008 })
  k.mark('oil', bw * 0.08, top, bd * 0.24, 0.32, 0.32, { turn: [-Math.PI / 2, 0, 0], rough: 0.2 })
  k.box(skins.black, bw * 0.3, top + 0.0, -bd * 0.36, 0.09, 0.03, 0.06, { r: 0.006 })
  k.can(lamp('#c8621f'), bw * 0.42, top, -bd * 0.36, 0.03, 0.06, { seg: 12, rim: 0.012 })
  for (const q of [-1, 1]) k.box(frame, q * (w / 2 - 0.006), skid * 0.2, 0, 0.012, 0.05, d * 0.5, { r: 0.003 })
}

const barrier: Builder = (k, w, h, d, v) => {
  const s = skin('concrete', ['#8c887d', '#7d7a72', '#969085'][v % 3], 0.95, 0, 0.9)
  // Profile from the outer foot up and over, at z >= 0
  const half: [number, number][] = [
    [d / 2 - 0.012, 0],
    [d / 2, 0.012],
    [d / 2, h * 0.085],
    [d / 2 - 0.006, h * 0.1],
    [d * 0.29, h * 0.36],
    [d * 0.27, h * 0.4],
    [d * 0.18, h - 0.03],
    [d * 0.165, h - 0.008],
    [d * 0.14, h],
  ]
  const ring = [...half, ...[...half].reverse().map(([z, y]) => [-z, y] as [number, number])]
  const chips = Array.from({ length: 7 }, () => ({
    x: k.rng.range(-0.48, 0.48) * w,
    at: k.rng.pick([2, 3, 7, 8, 9, 10, 14]),
    r: k.rng.range(0.03, 0.1),
  }))
  const nx = 17
  for (let j = 0; j < ring.length - 1; j++) {
    const [z0, y0] = ring[j],
      [z1, y1] = ring[j + 1]
    k.sheet(
      s,
      nx,
      1,
      (a, b) => {
        const x = (a - 0.5) * (w - 0.004)
        let z = b ? z1 : z0,
          y = b ? y1 : y0
        const id = j + b
        for (const c of chips)
          if (c.at === id) {
            const f = Math.max(0, 1 - Math.abs(x - c.x) / c.r)
            z *= 1 - f * 0.12
            y -= y > h * 0.5 ? f * 0.022 : 0
          }
        return [x, y, z]
      },
      false,
    )
  }
  for (const q of [-1, 1]) {
    // End faces with a pin loop
    k.within((q * (w - 0.004)) / 2, 0, 0, [0, (q * Math.PI) / 2, 0], () => {
      for (let j = 0; j < half.length - 1; j++)
        k.sheet(s, 1, 1, (a, b) => {
          const [z, y] = half[j + b]
          return [(a * 2 - 1) * z, y, 0]
        })
      k.box(shade(s, 0.3), 0, h * 0.3, 0.0, 0.05, h * 0.45, 0.003, { r: 0 })
      for (const y of [0.36, 0.66])
        k.tube(
          skin('rust', '#5b3823', 1, 0.2),
          [
            [-0.03, h * y, -0.02],
            [-0.03, h * y, 0.0],
            [0.03, h * y, 0.0],
            [0.03, h * y, -0.02],
          ],
          0.0019,
          5,
        )
    })
    const lean = Math.atan2(d * 0.09, h * 0.57)
    k.within(0, 0, 0, [0, q > 0 ? 0 : Math.PI, 0], () => {
      const at = (y: number) => d * 0.27 - (d * 0.09 * (y - h * 0.4)) / (h * 0.57)
      if (v % 2 === 0)
        for (let i = 0; i < 3; i++)
          k.mark('hazard', (i - 1) * w * 0.3, h * 0.82, at(h * 0.82), w * 0.3, 0.12, {
            turn: [-lean, 0, 0],
            rough: 0.8,
            alpha: 0.86,
          })
      else
        for (const x of [-0.36, 0.36])
          k.mark('reflect', x * w, h * 0.72, at(h * 0.72), 0.34, 0.07, { turn: [-lean, 0, 0], rough: 0.35 })
      k.mark(k.rng.pick(['noA6', 'no17', 'noC2'] as const), w * 0.32, h * 0.58, at(h * 0.58), 0.2, 0.17, {
        turn: [-lean, 0, 0],
        rough: 1,
        tint: '#40403c',
      })
      for (let i = 0; i < 3; i++)
        k.mark(
          'dirtRuns',
          (i - 1) * w * 0.31 + k.rng.range(-0.1, 0.1),
          h * 0.7,
          at(h * 0.7) + 0.0004,
          0.62,
          h * 0.52,
          { turn: [-lean, 0, 0], alpha: 0.75, rough: 1 },
        )
      k.mark('scuffs', k.rng.range(-0.2, 0.2) * w, h * 0.5, at(h * 0.5) + 0.0006, 0.8, 0.22, {
        turn: [-lean, 0, 0],
        alpha: 0.7,
        tint: '#50483f',
      })
    })
    k.box(shade(s, 0.12), q * w * 0.26, 0.001, 0, 0.24, h * 0.07, d + 0.0006, { r: 0 })
  }
}

const pipes: Builder = (k, w, h, d, v) => {
  // Bracketed to a wall at -Z; runs along the longer of width and height.
  const up = h > w
  const long = up ? h : w,
    high = up ? w : h
  k.within(0, h / 2, 0, [0, 0, up ? Math.PI / 2 : 0], () => {
    const back = -d / 2
    const rail = skins.zinc
    const list: { y: number; r: number; s: Skin }[] = []
    const looks = [
      skin('paint', '#6f7d6c', 0.55, 0.15, 0.7),
      skin('paint', '#7a2f20', 0.55, 0.15, 0.7),
      skins.zinc,
      skin('cloth', '#a29c8b', 1, 0, 0, 0.3),
      skin('paint', '#8f7a2c', 0.55, 0.15, 0.7),
    ]
    let y = -high / 2
    let i = v
    while (y < high / 2 - 0.02 && list.length < 7) {
      const r = Math.min([0.055, 0.03, 0.042, 0.07, 0.022][i % 5], d * 0.36, high / 2)
      if (y + r * 2 > high / 2 + 1e-4) {
        const rest = (high / 2 - y) / 2
        if (rest < 0.008) break
        list.push({ y: y + rest, r: Math.min(rest, d * 0.3), s: looks[i % 5] })
        break
      }
      list.push({ y: y + r, r, s: looks[i % 5] })
      y += r * 2 + 0.035
      i++
    }
    // A wide wall gets the same pipes in loose bunches, so the run still reaches both ends.
    const spare = high / 2 - (list[list.length - 1].y + list[list.length - 1].r)
    if (spare > 0.01 && list.length > 1) {
      const share = list.slice(1).map((_, n) => ((n + v) % 3 === 1 ? 3 : 1))
      const all = share.reduce((a, b) => a + b, 0)
      let moved = 0
      for (let n = 1; n < list.length; n++) list[n].y += moved += (spare * share[n - 1]) / all
    }
    const biggest = Math.max(...list.map((p) => p.r))
    for (const [n, p] of list.entries()) {
      const z = Math.min(d / 2 - p.r * 1.1, back + 0.045 + biggest)
      const seg = p.r > 0.035 ? 12 : 7
      const drop = n === list.length - 1 && list.length > 1 && long > 1.4
      if (drop) {
        // The outer line dips behind its neighbour
        const e = list[n - 1]
        k.tube(
          p.s,
          [
            [-long / 2, p.y, z],
            [long * 0.12, p.y, z],
            [long * 0.12 + 0.06, p.y, z - 0.0],
            [long / 2, p.y, z],
          ],
          p.r,
          seg,
        )
        k.can(p.s, long * 0.2, e.y, z, p.r * 0.7, p.y - e.y, { seg: 8 })
      } else
        k.tube(
          p.s,
          [
            [-long / 2, p.y, z],
            [long / 2, p.y, z],
          ],
          p.r,
          seg,
        )
      const joints = Math.max(1, Math.round(long / 1.3))
      for (let j = 0; j < joints; j++) {
        const x = -long / 2 + ((j + 0.5 + ((n * 0.37) % 0.6) - 0.3) * long) / joints
        const fr = Math.min(p.r * 1.42, p.r + 0.017)
        if (p.r > 0.035) {
          k.lathe(
            p.s,
            x - 0.016,
            p.y,
            z,
            [
              [p.r, 0],
              [fr, 0],
              [fr, 0.032],
              [p.r, 0.032],
            ],
            {
              seg: 14,
              turn: [0, 0, -Math.PI / 2],
            },
          )
          for (let b = 0; b < 6; b++) {
            const t = (b / 6) * 6.283
            const [by, bz] = [p.y + Math.cos(t) * (p.r + fr) * 0.5, z + Math.sin(t) * (p.r + fr) * 0.5]
            k.box(skins.dark, x, by - 0.0045, bz, 0.046, 0.009, 0.009, { r: 0 })
          }
        } else k.can(p.s, x - 0.02, p.y, z, p.r * 1.25, 0.04, { seg: 8, turn: [0, 0, -Math.PI / 2] })
      }
      if (n === 0 || (n === 2 && long > 2)) {
        // Valve with a hand wheel facing the room
        const x = long * (n ? -0.3 : 0.24)
        k.cushion(p.s, x, p.y - p.r * 1.3, z, p.r * 2.8, p.r * 2.6, p.r * 2.4, {
          puff: 0.6,
          n: 3,
          only: 'zxXyY',
        })
        const wheel = Math.min(0.085, p.r * 1.6),
          wz = Math.min(d / 2 - 0.014, z + p.r * 2.6)
        k.tube(
          steel,
          [
            [x, p.y, z],
            [x, p.y, wz],
          ],
          0.008,
          6,
        )
        const red = skin('paint', '#8c241a', 0.5, 0.1, 0.6)
        k.tube(
          red,
          Array.from({ length: 15 }, (_, q): V3 => [
            x + Math.cos((q / 7) * Math.PI) * wheel,
            p.y + Math.sin((q / 7) * Math.PI) * wheel,
            wz,
          ]),
          0.007,
          5,
        )
        for (let q = 0; q < 3; q++) {
          const t = (q / 3) * Math.PI + 0.3
          k.tube(
            red,
            [
              [x - Math.cos(t) * wheel, p.y - Math.sin(t) * wheel, wz],
              [x + Math.cos(t) * wheel, p.y + Math.sin(t) * wheel, wz],
            ],
            0.0045,
            5,
          )
        }
      }
      if (n === 1) {
        const x = -long * 0.12
        const r = Math.min(0.04, high * 0.2)
        k.lathe(
          skins.dark,
          x,
          p.y,
          z + p.r + 0.012,
          [
            [0, 0],
            [r, 0],
            [r, 0.02],
            [r * 0.9, 0.022],
            [r * 0.9, 0.012],
            [0, 0.012],
          ],
          { seg: 16, turn: [Math.PI / 2, 0, 0] },
        )
        k.can(steel, x, p.y, z, 0.007, p.r + 0.016, { seg: 6, turn: [Math.PI / 2, 0, 0] })
        k.mark('dial0', x, p.y, z + p.r + 0.025, r * 1.8, r * 1.8, {
          rough: 0.15,
          turn: [0, 0, up ? -Math.PI / 2 : 0],
        })
      }
      if (p.r > 0.05) {
        k.mark('hazard', -long * 0.36, p.y, z + p.r, 0.13, p.r * 0.9, { part: [0, 0, 0.3, 1] })
        k.mark('rustRuns', long * 0.05, p.y - p.r * 0.2, z + p.r * 0.99, 0.14, p.r * 1.1, { alpha: 0.8 })
      }
    }
    const holds = Math.max(2, Math.round(long / 1.1))
    for (let j = 0; j < holds; j++) {
      const x = -long / 2 + ((j + 0.5) * long) / holds
      k.box(rail, x, -high / 2, back + 0.014, 0.042, high, 0.028, { r: 0 })
      for (const p of list) {
        const z = Math.min(d / 2 - p.r * 1.1, back + 0.045 + biggest)
        k.lathe(
          rail,
          x - 0.015,
          p.y,
          z,
          [
            [p.r + 0.005, 0],
            [p.r + 0.005, 0.03],
            [p.r, 0.03],
          ],
          { seg: 10, turn: [0, 0, -Math.PI / 2] },
        )
        k.box(rail, x, p.y - 0.006, (back + z - p.r) / 2, 0.02, 0.012, Math.max(0.004, z - p.r - back), {
          r: 0,
        })
      }
    }
    k.can(steel, 0, 0, d / 2 - 0.012, 0.001, 0.012, { seg: 3, turn: [Math.PI / 2, 0, 0] })
  })
}

const aircon: Builder = (k, w, h, d, v) => {
  const s = skin('paint', ['#a09d8f', '#8b8d86'][v % 2], 0.55, 0.1, 0.5)
  const foot = 0.06,
    f = d / 2 - 0.028
  for (const x of [-1, 1]) k.box(skins.dark, x * w * 0.34, 0, 0, 0.05, foot, d, { r: 0.004 })
  k.box(s, 0, foot, -0.014, w - 0.004, h - foot, d - 0.03, { r: 0.012 })
  const fans = w / h > 1.6 ? 2 : h / w > 1.35 ? -2 : 1
  const side = fans === 1 ? w * 0.13 : 0
  const across = fans === 2 ? 2 : 1,
    rows = fans === -2 ? 2 : 1
  const r = Math.min(((w - side * 2) / across) * 0.45, ((h - foot) / rows) * 0.44)
  for (let i = 0; i < across; i++)
    for (let j = 0; j < rows; j++)
      k.within(
        across === 2 ? (i - 0.5) * w * 0.5 : -side,
        foot + ((h - foot) * (j + 0.5)) / rows,
        f - 0.014,
        [0, 0, 0],
        () => {
          k.lathe(
            shade(s, 0.07),
            0,
            0,
            0,
            [
              [0, 0.0145],
              [r, 0.0145],
            ],
            { seg: 28, turn: [Math.PI / 2, 0, 0] },
          )
          k.lathe(
            s,
            0,
            0,
            0.012,
            [
              [r * 1.06, 0],
              [r * 1.05, 0.012],
              [r, 0.014],
              [r * 0.98, 0.0],
            ],
            { seg: 28, turn: [Math.PI / 2, 0, 0] },
          )
          for (let b = 0; b < 4; b++)
            k.within(0, 0, 0.017, [0, 0, b * 1.571 + 0.4], () =>
              k.sheet(skins.grey, 4, 2, (a, c) => [
                r * (0.18 + a * 0.76),
                (c - 0.5) * r * (0.35 + a * 0.35) + r * 0.08 * a,
                0.002 + c * 0.006,
              ]),
            )
          k.can(skins.dark, 0, 0, 0.012, r * 0.2, 0.014, { seg: 14, turn: [Math.PI / 2, 0, 0] })
          // Wire guard
          for (let q = 1; q <= 7; q++) {
            const g = r * (0.16 + q * 0.125)
            k.lathe(
              skins.dark,
              0,
              0,
              0.034 + (1 - (q / 7) ** 2) * 0.004,
              [
                [g - 0.0018, 0],
                [g, 0.0022],
                [g + 0.0018, 0],
              ],
              { seg: 28, turn: [Math.PI / 2, 0, 0] },
            )
          }
          for (let q = 0; q < 4; q++) k.box(skins.dark, 0, -r, 0.034, 0.006, r * 2, 0.0025, { r: 0.0008 })
          for (let q = 0; q < 6; q++)
            k.within(0, 0, 0.034, [0, 0, (q * Math.PI) / 6], () =>
              k.box(skins.dark, 0, -r * 1.03, 0, 0.004, r * 2.06, 0.003, { r: 0.0008 }),
            )
        },
      )
  if (fans === 1) {
    const x = w / 2 - side * 0.75
    k.box(shade(s, 0.2), w / 2 - side * 1.62, foot + 0.02, f - 0.0135, 0.004, h - foot - 0.04, 0.002, { r: 0 })
    k.mark('nameplate', x, h * 0.74, f - 0.013, side * 1.0, side * 0.6)
    k.mark('volts', x, h * 0.56, f - 0.013, side * 0.6, side * 0.56)
    k.louvre(s, x, h * 0.3, f - 0.013, side * 0.9, h * 0.2, 5, 0.008)
  } else k.mark('caution', 0, foot + 0.05, f - 0.012, 0.1, 0.064)
  // Finned coil on the ends, back and lid seams
  for (const q of [-1, 1])
    k.within(q * (w / 2 - 0.002), foot + (h - foot) / 2, -0.014, [0, (q * Math.PI) / 2, 0], () => {
      const n = Math.min(26, Math.round(d / 0.018))
      k.box(shade(s, 0.12), 0, -h * 0.36, -0.0005, d * 0.74, h * 0.72, 0.001, { r: 0 })
      for (let i = 0; i < n; i++)
        k.box(skins.zinc, (i / (n - 1) - 0.5) * d * 0.72, -h * 0.36, 0.0008, 0.003, h * 0.72, 0.0016, { r: 0 })
    })
  k.box(shade(s, 0.92), 0, h - 0.022, -0.014, w, 0.022, d - 0.028, { r: 0.008 })
  // Refrigerant lines
  const px = w / 2 - 0.09
  k.tube(
    skins.black,
    [
      [px, h * 0.3, -d / 2 + 0.03],
      [px, h * 0.3, -d / 2 + 0.013],
      [px - 0.03, h * 0.12, -d / 2 + 0.013],
      [px - 0.03, 0.02, -d / 2 + 0.013],
    ],
    0.0125,
    7,
    2,
  )
  k.tube(
    skin('steel', '#8a5a38', 0.6, 0.7, 0.2),
    [
      [px + 0.04, h * 0.3, -d / 2 + 0.03],
      [px + 0.04, h * 0.3, -d / 2 + 0.01],
      [px + 0.02, h * 0.1, -d / 2 + 0.01],
      [px + 0.02, 0.02, -d / 2 + 0.01],
    ],
    0.007,
    6,
    2,
  )
  k.mark('rustRuns', -w * 0.3, foot + h * 0.12, f - 0.0125, w * 0.3, h * 0.2, { alpha: 0.5, rough: 1 })
  k.mark('dirtRuns', w * 0.05, h - h * 0.2, f - 0.0125, w * 0.7, h * 0.32, { alpha: 0.4, rough: 1 })
  k.mark('grime', 0, h, 0, w * 0.8, d * 0.8, { turn: [-Math.PI / 2, 0, 0], alpha: 0.8, rough: 1 })
}

const rubble: Builder = (k, w, h, d, v) => {
  const con = skin('concrete', '#7f7b72', 1, 0, 0.5),
    brick = skin('concrete', '#7a4332', 1, 0, 0.4, 0.4)
  const a0 = k.rng.range(0, 6),
    a1 = k.rng.range(0, 6)
  const outline = (t: number) => 0.86 + 0.08 * Math.sin(t * 3 + a1) + 0.06 * Math.sin(t * 7 + a0)
  const mound = (x: number, z: number) => {
    const u = x / (w / 2),
      t = z / (d / 2)
    const e = Math.max(0, 1 - (Math.hypot(u, t) / (0.98 * outline(Math.atan2(t, u)))) ** 1.7)
    return (
      h * 0.56 * e * (0.8 + 0.2 * Math.sin(u * 4 + a0) * Math.cos(t * 5 + a1)) +
      e * 0.03 * Math.sin(u * 19 + t * 7) * Math.cos(t * 23)
    )
  }
  k.sheet(
    skin('soil', '#5f5c55', 1, 0, 0, 0.9),
    22,
    9,
    (a, b) => {
      const t = a * Math.PI * 2,
        r = b * outline(t)
      const x = (Math.cos(t) * r * w) / 2.04,
        z = (Math.sin(t) * r * d) / 2.04
      return [x, mound(x, z), z]
    },
    false,
  )
  /** Broken lump: a slab whose corners have been knocked off at random. */
  const lump = (s: Skin, x: number, y: number, z: number, a: number, b: number, c: number, sides: number) => {
    // A ragged outline, given a top and a narrower bottom that do not quite line up.
    const spin = k.rng.range(0, 6)
    const edge = Array.from({ length: sides }, (_, i) => {
      const t = spin + ((i + k.rng.range(-0.3, 0.3)) / sides) * Math.PI * 2
      const r = k.rng.range(0.72, 1.08)
      return [(Math.cos(t) * r * a) / 2, (Math.sin(t) * r * c) / 2]
    })
    const ring = (h: number, wide: number, wild: number): V3[] =>
      edge.map(([p, q]) => [
        p * wide * k.rng.range(1 - wild, 1),
        h * b + k.rng.range(-0.5, 0.5) * wild * b,
        q * wide * k.rng.range(1 - wild, 1),
      ])
    const rows = [ring(-0.5, 0.7, 0.2), ring(0.02, 1.02, 0.14), ring(0.5, 0.9, 0.1)]
    k.within(x, y, z, [k.rng.range(-0.55, 0.55), k.rng.range(0, 6), k.rng.range(-0.55, 0.55)], () => {
      for (let i = 0; i < sides; i++) {
        const n = (i + 1) % sides
        for (let r = 0; r < 2; r++) k.sheet(s, 1, 1, (u, t) => rows[r + t][u ? i : n])
        k.sheet(s, 1, 1, (u, t) => (t ? [0, b * 0.5, 0] : rows[2][u ? i : n]))
      }
    })
  }
  const big = Math.min(w, d, h * 2)
  for (let i = 0; i < 7; i++) {
    const t = i * 2.4 + a0,
      r = i ? 0.28 + 0.05 * i : 0
    const x = Math.cos(t) * r * w * 0.45,
      z = Math.sin(t) * r * d * 0.45
    const l = big * k.rng.range(0.24, 0.42) * (i ? 1 : 1.15)
    lump(
      shade(con, k.rng.range(0.85, 1.12)),
      x,
      mound(x, z) + l * 0.1,
      z,
      l,
      l * k.rng.range(0.3, 0.55),
      l * k.rng.range(0.6, 0.9),
      7,
    )
  }
  for (let i = 0; i < 40; i++) {
    const t = k.rng.range(0, 6.28),
      r = Math.sqrt(k.rng()) * 0.94
    const x = (Math.cos(t) * r * w) / 2.2,
      z = (Math.sin(t) * r * d) / 2.2
    const l = k.rng.range(0.03, 0.11)
    if (k.rng.chance(v % 2 ? 0.45 : 0.2))
      k.box(
        shade(brick, k.rng.range(0.8, 1.15)),
        x,
        mound(x, z) - 0.015,
        z,
        0.21 * k.rng.pick([1, 1, 0.5]),
        0.065,
        0.1,
        { r: 0.006, turn: [k.rng.range(-0.5, 0.5), k.rng.range(0, 6), k.rng.range(-0.5, 0.5)] },
      )
    else lump(shade(con, k.rng.range(0.8, 1.15)), x, mound(x, z) + l * 0.2, z, l, l * 0.6, l * 0.8, 5)
  }
  for (let i = 0; i < 7; i++) {
    const t = i * 0.9 + a1,
      x = Math.cos(t) * w * 0.14,
      z = Math.sin(t) * d * 0.14,
      y = mound(x, z)
    const l = Math.min(w, d) * k.rng.range(0.16, 0.3)
    k.tube(
      skin('rust', '#54331f', 1, 0.25),
      [
        [x, y - 0.05, z],
        [x + Math.cos(t) * l * 0.3, Math.min(h, y + h * 0.3), z + Math.sin(t) * l * 0.3],
        [x + Math.cos(t + 0.5) * l * 0.8, Math.min(h * 0.98, y + h * 0.42), z + Math.sin(t + 0.5) * l * 0.8],
      ],
      0.007,
      5,
      3,
    )
  }
  for (let i = 0; i < 3; i++) {
    const t = i * 2.1 + 1
    k.box(
      skins.old,
      Math.cos(t) * w * 0.15,
      h * 0.34,
      Math.sin(t) * d * 0.15,
      Math.min(w, d) * 0.5,
      0.045,
      0.09,
      { r: 0.004, turn: [0.2, t, k.rng.range(-0.35, 0.35)] },
    )
  }
}

export const machines = { generator, barrier, pipes, aircon, rubble } satisfies Partial<
  Record<PropKind, Builder>
>
