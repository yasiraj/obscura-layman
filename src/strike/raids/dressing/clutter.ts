/** Small loose things for tables, shelves and carts. Each stands on y and stays inside its given box. */
import { Kit, lamp, shade, skin, skins, type Spot } from './kit'

const steel = skins.zinc
const covers: Spot[] = ['cover0', 'cover1', 'cover2']
const screens: Spot[] = ['scrMap', 'scrWave', 'scrLog', 'scrCams']
const enamel = ['#8d3b2c', '#3d5a66', '#7d7a62', '#c0b9a4', '#3d4a3c']

export const papers = (k: Kit, x: number, y: number, z: number, n = 4) => {
  for (let i = 0; i < n; i++) {
    const turn = k.rng.range(-0.5, 0.5)
    const px = x + k.rng.range(-0.06, 0.06),
      pz = z + k.rng.range(-0.04, 0.04)
    k.box(skins.paper, px, y + i * 0.0014, pz, 0.21, 0.0012, 0.297, { r: 0, turn: [0, turn, 0] })
    if (i === n - 1)
      k.mark(k.rng.pick(['paper0', 'paper1'] as const), px, y + (i + 1) * 0.0014, pz, 0.21, 0.297, {
        turn: [-Math.PI / 2, 0, turn],
        rough: 0.9,
      })
  }
}
export const chart = (k: Kit, x: number, y: number, z: number, w = 0.62) => {
  const t = k.rng.range(-0.15, 0.15)
  k.within(x, y, z, [0, t, 0], () => {
    k.box(skins.paper, 0, 0, 0, w, 0.0015, w * 0.7, { r: 0 })
    k.mark('map', 0, 0.0016, 0, w, w * 0.7, { turn: [-Math.PI / 2, 0, 0], rough: 0.85 })
  })
}
export const keyboard = (k: Kit, x: number, y: number, z: number, turn = 0) =>
  k.within(x, y, z, [0, turn, 0], () => {
    k.box(skins.black, 0, 0, 0, 0.44, 0.02, 0.15, { r: 0.005, turn: [0.05, 0, 0] })
    k.mark('keys', 0, 0.0205, 0, 0.42, 0.14, { turn: [-Math.PI / 2 + 0.05, 0, 0], rough: 0.5 })
  })
export const mouse = (k: Kit, x: number, y: number, z: number) =>
  k.cushion(skins.black, x, y, z, 0.06, 0.03, 0.1, { puff: 0.7, n: 3 })
export const mug = (k: Kit, x: number, y: number, z: number) => {
  const s = skin('plastic', k.rng.pick(['#b9b3a2', '#5b2a22', '#2c4149', '#8a8b84']), 0.4, 0, 0.2)
  k.lathe(
    s,
    x,
    y,
    z,
    [
      [0, 0],
      [0.036, 0],
      [0.04, 0.006],
      [0.041, 0.092],
      [0.038, 0.094],
      [0.036, 0.09],
      [0.035, 0.062],
    ],
    { seg: 14 },
  )
  k.lathe(
    skin('plastic', '#1a0f08', 0.15),
    x,
    y,
    z,
    [
      [0.036, 0.066],
      [0, 0.066],
    ],
    { seg: 14 },
  )
  const a = k.rng.range(0, 6)
  k.within(x, y, z, [0, a, 0], () =>
    k.tube(
      s,
      [
        [0.039, 0.075, 0],
        [0.062, 0.07, 0],
        [0.066, 0.046, 0],
        [0.056, 0.026, 0],
        [0.039, 0.022, 0],
      ],
      0.005,
      5,
    ),
  )
}
export const bottle = (k: Kit, x: number, y: number, z: number, h = 0.23) => {
  const s = skin('plastic', k.rng.pick(['#3b5a66', '#b4b2a6', '#54613f', '#79422b']), 0.35, 0, 0.1)
  const r = h * 0.15
  k.lathe(
    s,
    x,
    y,
    z,
    [
      [0, 0],
      [r * 0.9, 0],
      [r, h * 0.03],
      [r, h * 0.66],
      [r * 0.75, h * 0.78],
      [r * 0.4, h * 0.85],
      [r * 0.4, h * 0.88],
    ],
    { seg: 9 },
  )
  k.can(skins.black, x, y + h * 0.87, z, r * 0.5, h * 0.13, { seg: 10 })
}
export const tin = (k: Kit, x: number, y: number, z: number, r: number, h: number) => {
  const paint = skin('paint', k.rng.pick(enamel), 0.55, 0, 0.35)
  k.lathe(
    paint,
    x,
    y,
    z,
    [
      [r * 0.97, 0],
      [r * 0.97, h * 0.95],
    ],
    { seg: 9 },
  )
  k.lathe(
    steel,
    x,
    y,
    z,
    [
      [r, h * 0.94],
      [r, h],
      [r * 0.9, h],
      [r * 0.88, h * 0.96],
      [0, h * 0.96],
    ],
    { seg: 9 },
  )
}
export const books = (k: Kit, x: number, y: number, z: number, n: number) => {
  let up = y
  for (let i = 0; i < n; i++) {
    const h = k.rng.range(0.012, 0.03),
      w = k.rng.range(0.15, 0.2),
      t = k.rng.range(-0.35, 0.35)
    const cover = skin('carton', k.rng.pick(['#5d2a22', '#253d4c', '#7f7040', '#33352f']), 0.6, 0, 0.3)
    k.within(x, up, z, [0, t, 0], () => {
      k.box(skins.paper, 0.003, 0.002, 0, w - 0.01, h - 0.004, w * 1.3 - 0.01, { r: 0 })
      k.box(cover, 0, 0, 0, w, 0.002, w * 1.3, { r: 0 })
      k.box(cover, 0, h - 0.002, 0, w, 0.002, w * 1.3, { r: 0 })
      k.box(cover, -w / 2, 0, 0, 0.003, h, w * 1.3, { r: 0.001 })
      if (i === n - 1)
        k.mark(k.rng.pick(covers), 0, h, 0, w * 0.98, w * 1.28, { turn: [-Math.PI / 2, 0, 0], rough: 0.5 })
    })
    up += h
  }
}
export const radio = (k: Kit, x: number, y: number, z: number, turn: number, flat = false) => {
  k.within(x, y, z, flat ? [-Math.PI / 2, 0, turn] : [0, turn, 0], () => {
    const oz = flat ? 0.018 : 0
    k.box(skins.black, 0, 0, oz, 0.062, 0.14, 0.034, { r: 0.006 })
    k.box(skins.grey, 0, 0.08, oz + 0.018, 0.046, 0.03, 0.003, { r: 0.001 })
    k.box(lamp('#5b7a48'), 0, 0.084, oz + 0.0195, 0.036, 0.018, 0.002, { r: 0 })
    for (let i = 0; i < 5; i++)
      k.box(skins.grey, 0, 0.02 + i * 0.009, oz + 0.017, 0.044, 0.004, 0.003, { r: 0.001 })
    k.can(skins.rubber, -0.019, 0.14, oz, 0.006, flat ? 0.09 : 0.11, { seg: 7, top: 0.004 })
    k.can(skins.black, 0.016, 0.14, oz, 0.008, 0.014, { seg: 8 })
  })
}
export const monitor = (k: Kit, x: number, y: number, z: number, turn: number, w = 0.5, spot?: Spot) =>
  k.within(x, y, z, [0, turn, 0], () => {
    const h = w * 0.625
    k.box(skins.black, 0, 0, -0.02, w * 0.42, 0.012, 0.19, { r: 0.005 })
    k.box(skins.black, 0, 0.01, -0.06, 0.06, h * 0.55, 0.03, { r: 0.006, turn: [0.08, 0, 0] })
    k.within(0, 0.1, 0, [-0.06, 0, 0], () => {
      k.box(skins.black, 0, 0, -0.012, w, h + 0.03, 0.032, { r: 0.006 })
      k.box(shade(skins.black, 1.3), 0, h * 0.18, -0.04, w * 0.7, h * 0.66, 0.035, { r: 0.012 })
      k.mark(spot ?? k.rng.pick(screens), 0, h / 2 + 0.021, 0.0045, w - 0.028, h - 0.02, {
        rough: 0.16,
        glow: 0.7,
      })
      k.box(lamp('#4fb868'), w / 2 - 0.03, 0.005, 0.0045, 0.006, 0.003, 0.002, { r: 0 })
    })
  })
export const laptop = (k: Kit, x: number, y: number, z: number, turn: number, shut = false) =>
  k.within(x, y, z, [0, turn, 0], () => {
    const s = skin('plastic', '#33372f', 0.8, 0, 0.3)
    k.box(s, 0, 0, 0, 0.36, 0.018, 0.26, { r: 0.005 })
    if (shut) {
      k.box(s, 0, 0.018, 0, 0.36, 0.014, 0.26, { r: 0.005 })
      k.mark('tag', 0.11, 0.0325, 0.05, 0.05, 0.08, { turn: [-Math.PI / 2, 0, 0.1] })
      return
    }
    k.mark('keys', 0, 0.0185, -0.02, 0.32, 0.13, { turn: [-Math.PI / 2, 0, 0], rough: 0.5 })
    k.within(0, 0.018, -0.125, [-0.3, 0, 0], () => {
      k.box(s, 0, 0, 0, 0.36, 0.25, 0.012, { r: 0.004 })
      k.mark(k.rng.pick(screens), 0, 0.13, 0.0065, 0.32, 0.2, { rough: 0.15, glow: 0.65 })
    })
  })
export const spanner = (k: Kit, x: number, y: number, z: number, turn: number, l = 0.2) =>
  k.within(x, y, z, [0, turn, 0], () => {
    k.box(steel, 0, 0, 0, l * 0.8, 0.006, 0.014, { r: 0.002 })
    k.lathe(
      steel,
      l * 0.42,
      0,
      0,
      [
        [0.009, 0],
        [0.018, 0],
        [0.018, 0.009],
        [0.009, 0.009],
        [0.009, 0],
      ],
      { seg: 10 },
    )
    for (const q of [-1, 1])
      k.box(steel, -l * 0.44, 0, q * 0.011, 0.034, 0.009, 0.009, { r: 0.002, turn: [0, q * 0.35, 0] })
  })
export const driver = (k: Kit, x: number, y: number, z: number, turn: number) =>
  k.within(x, y + 0.012, z, [0, turn, -Math.PI / 2], () => {
    k.can(skin('plastic', k.rng.pick(['#a33a22', '#c08a1e', '#26404e']), 0.4, 0, 0.2), 0, 0, 0, 0.012, 0.1, {
      seg: 8,
      rim: 0.005,
    })
    k.can(steel, 0, 0.1, 0, 0.003, 0.12, { seg: 6, rim: 0.001 })
  })
export const tape = (k: Kit, x: number, y: number, z: number) => {
  const s = skin('cloth', k.rng.pick(['#5a5d5c', '#8a6a34', '#2a2b2b']), 0.5)
  k.lathe(
    s,
    x,
    y,
    z,
    [
      [0.03, 0],
      [0.052, 0],
      [0.052, 0.034],
      [0.03, 0.034],
      [0.03, 0],
    ],
    { seg: 16 },
  )
}
export const clipboard = (k: Kit, x: number, y: number, z: number, turn: number) =>
  k.within(x, y, z, [0, turn, 0], () => {
    k.box(skins.ply, 0, 0, 0, 0.235, 0.004, 0.33, { r: 0.001 })
    k.box(skins.paper, 0, 0.004, 0.008, 0.21, 0.003, 0.29, { r: 0 })
    k.mark(k.rng.pick(['paper0', 'paper1'] as const), 0, 0.007, 0.008, 0.21, 0.29, {
      turn: [-Math.PI / 2, 0, 0],
      rough: 0.9,
    })
    k.box(steel, 0, 0.005, -0.145, 0.11, 0.009, 0.028, { r: 0.003 })
  })
export const toolbox = (k: Kit, x: number, y: number, z: number, w: number, h: number, d: number) => {
  const s = skin('paint', k.rng.pick(['#7e2a1d', '#2f4b57', '#56603a']), 0.5, 0.1, 0.8)
  k.box(s, x, y, z, w, h * 0.62, d, { r: 0.006 })
  k.box(s, x, y + h * 0.63, z, w * 1.0, h * 0.2, d, { r: 0.012 })
  k.tube(
    steel,
    [
      [x - w * 0.3, y + h * 0.82, z],
      [x - w * 0.24, y + h * 0.96, z],
      [x + w * 0.24, y + h * 0.96, z],
      [x + w * 0.3, y + h * 0.82, z],
    ],
    Math.min(0.008, h * 0.04),
    6,
  )
  for (const q of [-1, 1])
    k.box(steel, x + q * w * 0.32, y + h * 0.5, z + d / 2, 0.03, h * 0.24, 0.006, { r: 0.002 })
  k.mark('scuffs', x, y + h * 0.32, z + d / 2, w * 0.8, h * 0.4, { alpha: 0.7 })
}
export const carton = (
  k: Kit,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  turn = 0,
  label = true,
  r = 0.003,
) =>
  k.within(x, y, z, [0, turn, 0], () => {
    const s = shade(skins.card, k.rng.range(0.82, 1.12))
    k.box(s, 0, 0, 0, w, h, d, { r, grain: 'x', skip: 'y' })
    const along = w >= d
    k.mark('sealTape', 0, h, 0, Math.max(w, d) * 0.995, 0.05, {
      turn: [-Math.PI / 2, 0, along ? 0 : Math.PI / 2],
      rough: 0.3,
    })
    for (const q of [0, 1]) {
      const deep = along ? w / 2 : d / 2
      k.within(0, 0, 0, [0, q * Math.PI + (along ? Math.PI / 2 : 0), 0], () =>
        k.mark('sealTape', 0, h - 0.035, deep, 0.05, 0.07, {
          turn: [0, 0, 0],
          part: [0, 0, 0.14, 1],
          rough: 0.3,
        }),
      )
    }
    if (!label) return
    const lw = Math.min(0.17, w * 0.5)
    if (k.rng.chance(0.75))
      k.mark(
        k.rng.pick(['ship0', 'ship1', 'ship2'] as const),
        k.rng.range(-0.18, 0.18) * w,
        h * k.rng.range(0.45, 0.58),
        d / 2,
        lw,
        lw * 0.69,
        { turn: [0, 0, k.rng.range(-0.05, 0.05)] },
      )
    if (k.rng.chance(0.4))
      k.mark('arrows', w * 0.33, h * 0.24, d / 2, Math.min(0.09, h * 0.3), Math.min(0.09, h * 0.3), {
        alpha: 0.8,
      })
    if (k.rng.chance(0.3)) k.mark('fragile', 0, h * 0.5, -d / 2, lw * 0.9, lw * 0.6, { turn: [0, Math.PI, 0] })
  })
export const bin = (k: Kit, x: number, y: number, z: number, w: number, h: number, d: number) => {
  const s = skin('plastic', k.rng.pick(['#2f4c63', '#7b3224', '#7d7f78', '#8b7327']), 0.75, 0, 0.35)
  const t = 0.005
  k.box(s, x, y, z, w, t, d)
  k.box(s, x, y, z - d / 2 + t / 2, w, h, t)
  k.box(s, x, y, z + d / 2 - t / 2, w, h * 0.55, t)
  for (const q of [-1, 1]) k.box(s, x + q * (w / 2 - t / 2), y, z, t, h * 0.86, d)
  k.box(s, x, y + h * 0.5, z + d / 2, w * 1.0, 0.012, 0.014, { r: 0 })
  k.mark('ship2', x, y + h * 0.26, z + d / 2, w * 0.45, h * 0.26, { part: [0, 0.2, 1, 0.95] })
  for (let i = 0; i < 4; i++) {
    const px = x + k.rng.range(-0.32, 0.32) * w,
      pz = z + k.rng.range(-0.3, 0.3) * d
    k.can(
      k.rng.pick([steel, skins.dark, skins.black]),
      px,
      y + h * k.rng.range(0.1, 0.3),
      pz,
      k.rng.range(0.012, 0.026),
      h * 0.3,
      {
        seg: 7,
        turn: [k.rng.range(-1, 1), 0, k.rng.range(-1, 1)],
      },
    )
  }
}
export const coil = (k: Kit, x: number, y: number, z: number, r: number, h: number) => {
  const s = skin('plastic', k.rng.pick(['#8a5a1c', '#1d1f20', '#6d2a1e']), 0.7, 0, 0.1)
  const path: [number, number, number][] = []
  const turns = 3,
    n = turns * 10
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * turns * Math.PI * 2
    const q = r * (0.86 + 0.08 * Math.sin(i * 1.7))
    path.push([x + Math.cos(t) * q, y + h * 0.14 + (i / n) * h * 0.72, z + Math.sin(t) * q])
  }
  k.tube(s, path, h * 0.16, 4)
}
export const helmet = (k: Kit, x: number, y: number, z: number, turn: number) =>
  k.within(x, y, z, [0, turn, 0], () => {
    const s = skin('plastic', k.rng.pick(['#b58a1e', '#a9a698', '#8d3f22']), 0.45, 0, 0.35)
    k.lathe(
      s,
      0,
      0,
      0,
      [
        [0.115, 0],
        [0.13, 0.004],
        [0.118, 0.014],
        [0.108, 0.06],
        [0.08, 0.105],
        [0.04, 0.128],
        [0, 0.134],
      ],
      { seg: 9 },
    )
    k.box(s, 0, 0.002, 0.125, 0.15, 0.007, 0.06, { r: 0.003, turn: [0.12, 0, 0] })
    k.box(s, 0, 0.118, -0.005, 0.03, 0.02, 0.15, { r: 0.008 })
  })

/** Fill a shelf or cart top from left to right. `tall` is the free height above y. */
export function stock(
  k: Kit,
  x0: number,
  x1: number,
  y: number,
  z: number,
  d: number,
  tall: number,
  tidy = 0.6,
) {
  let x = x0
  while (x1 - x > 0.09) {
    const room = x1 - x
    const h = Math.max(0.05, tall - 0.03)
    const kind = k.rng()
    let w = 0.1
    if (kind < 0.27 && room > 0.2) {
      w = Math.min(room, k.rng.range(0.2, 0.42))
      const ch = Math.min(h, k.rng.range(0.16, 0.34))
      carton(
        k,
        x + w / 2,
        y,
        z + k.rng.range(-0.02, 0.02),
        w * 0.94,
        ch,
        d * k.rng.range(0.7, 0.92),
        k.rng.range(-0.05, 0.05),
      )
      if (h - ch > 0.12 && k.rng.chance(0.5))
        carton(k, x + w / 2, y + ch, z, w * 0.7, Math.min(h - ch, 0.14), d * 0.6, k.rng.range(-0.2, 0.2))
    } else if (kind < 0.5 && room > 0.16) {
      w = Math.min(room, k.rng.range(0.16, 0.24))
      bin(k, x + w / 2, y, z, w * 0.94, Math.min(h, 0.15), d * 0.88)
    } else if (kind < 0.64) {
      const r = Math.min(0.05, d * 0.2)
      w = r * 2.15
      const ch = Math.min(h, k.rng.range(0.12, 0.2))
      for (const q of d > 0.3 ? [-1, 1] : [0]) tin(k, x + w / 2, y, z + q * r * 1.2, r, ch)
    } else if (kind < 0.74 && room > 0.4 && h > 0.18) {
      w = 0.42
      toolbox(k, x + w / 2, y, z, 0.38, Math.min(h, 0.22), Math.min(d * 0.7, 0.2))
    } else if (kind < 0.83 && room > 0.28 && h > 0.1) {
      w = 0.28
      coil(k, x + w / 2, y, z, Math.min(0.13, d * 0.42), Math.min(0.09, h))
    } else if (kind < 0.9 && room > 0.28 && h > 0.15) {
      w = 0.28
      helmet(k, x + w / 2, y, z, k.rng.range(-0.6, 0.6))
    } else if (h > 0.2) {
      w = 0.11
      bottle(k, x + w / 2, y, z + k.rng.range(-0.05, 0.05), Math.min(h, 0.25))
    }
    x += w + (k.rng.chance(1 - tidy) ? k.rng.range(0.05, 0.25) : 0.012)
  }
}
