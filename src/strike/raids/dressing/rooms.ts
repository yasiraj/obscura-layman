/** Furniture and indoor fittings. */
import type { PropKind } from '../art'
import type { Builder } from '../dressing'
import { Kit, lamp as lit, shade, skin, skins, type Skin, type Spot } from './kit'
import {
  books,
  bottle,
  chart,
  clipboard,
  driver,
  keyboard,
  laptop,
  monitor,
  mouse,
  mug,
  papers,
  radio,
  spanner,
  tape,
  toolbox,
} from './clutter'

const steel = skins.zinc

/** Lay out things on a work surface. `tall` is the free height above it. */
function work(k: Kit, y: number, w: number, d: number, tall: number, office: boolean, v: number) {
  const x = w / 2,
    z = d / 2
  if (tall < 0.12) {
    // Only flat things fit under the given height.
    if (office) {
      keyboard(k, -x * 0.1, y, z * 0.35, k.rng.range(-0.08, 0.08))
      if (w > 1) laptop(k, x * 0.62, y, 0, k.rng.range(-0.3, 0.3), true)
      papers(k, -x * 0.68, y, 0, 4)
      clipboard(k, x * 0.2, y, -z * 0.42, 1.4)
    } else {
      chart(k, -x * 0.1, y, 0, Math.min(d * 0.95, w * 0.5))
      clipboard(k, x * 0.68, y, z * 0.1, k.rng.range(-0.4, 0.4))
      radio(k, x * 0.42, y - 0.001, z * 0.4, 0.5, true)
      spanner(k, -x * 0.74, y, z * 0.35, 0.4)
      driver(k, -x * 0.82, y, -z * 0.2, 1.2)
    }
    return
  }
  if (office) {
    const size = Math.min(0.52, d * 0.75, tall * 1.25)
    const n = w > 1.5 ? 2 : 1
    for (let i = 0; i < n; i++)
      monitor(
        k,
        n === 1 ? -x * 0.08 : (i - 0.5) * (size + 0.05),
        y,
        -z * 0.35,
        n === 1 ? 0 : (0.5 - i) * 0.36,
        size,
      )
    keyboard(k, 0, y, z * 0.42, k.rng.range(-0.06, 0.06))
    mouse(k, 0.32, y, z * 0.42)
    mug(k, x * 0.72, y, z * 0.2)
    papers(k, -x * 0.68, y, z * 0.3, 5)
    if (w > 1.3) books(k, x * 0.78, y, -z * 0.45, 4)
    radio(k, -x * 0.8, y, -z * 0.45, 0.4)
  } else {
    chart(k, 0, y, z * 0.12, Math.min(d * 0.9, w * 0.42))
    if (v % 2 === 0) laptop(k, -x * 0.62, y, -z * 0.1, 0.35)
    else toolbox(k, -x * 0.62, y, -z * 0.3, 0.42, Math.min(0.22, tall), 0.2)
    mug(k, x * 0.4, y, -z * 0.55)
    mug(k, -x * 0.28, y, -z * 0.6)
    bottle(k, x * 0.52, y, -z * 0.45, Math.min(0.25, tall))
    radio(k, x * 0.8, y, -z * 0.2, -0.4)
    clipboard(k, x * 0.68, y, z * 0.35, -0.3)
    tape(k, x * 0.42, y, z * 0.6)
    spanner(k, -x * 0.7, y, z * 0.55, 0.3)
    driver(k, -x * 0.5, y, z * 0.62, 0.2)
    if (tall > 0.35) deskLamp(k, x * 0.82, y, -z * 0.65, Math.min(0.46, tall))
  }
}
function deskLamp(k: Kit, x: number, y: number, z: number, h: number) {
  const s = skin('paint', '#3a4038', 0.5, 0.2, 0.5)
  k.within(x, y, z, [0, -0.9, 0], () => {
    k.can(s, 0, 0, 0, 0.075, 0.018, { seg: 18, rim: 0.006 })
    k.tube(
      s,
      [
        [0, 0.015, 0],
        [-0.05, h * 0.55, 0],
        [0.09, h * 0.93, 0],
      ],
      0.006,
      6,
    )
    k.within(0.1, h * 0.9, 0, [0, 0, 2.5], () => {
      k.lathe(
        s,
        0,
        0,
        0,
        [
          [0, 0],
          [0.028, 0],
          [0.032, 0.04],
          [0.068, 0.12],
          [0.065, 0.12],
          [0.03, 0.045],
          [0, 0.045],
        ],
        { seg: 16 },
      )
      k.lathe(
        lit('#ffd9a0'),
        0,
        0.05,
        0,
        [
          [0.022, 0],
          [0.028, 0.03],
          [0, 0.05],
        ],
        { seg: 10 },
      )
    })
  })
}

/** Where the top sits: 0.8 m when the box leaves room for things on it, otherwise just under its lid. */
const surface = (h: number) => (h > 1 ? 0.8 : h - 0.036)

const desk: Builder = (k, w, h, d, v) => {
  const y = surface(h),
    t = 0.028
  const top = v % 2 ? skin('veneer', '#6e4c2e', 0.6, 0, 0.35) : skin('plastic', '#8f8c80', 0.75, 0, 0.35, 0.25)
  const frame = skin('paint', ['#3b4043', '#5c605a', '#6b6452'][v % 3], 0.55, 0.15, 0.55)
  k.box(top, 0, y - t, 0, w, t, d, { r: 0.004 })
  k.box(shade(skins.black, 1.2), 0, y - t - 0.001, 0, w + 0.0, t * 0.8, d + 0.0, { r: 0.003 })
  // Drawer pedestal on the right, panel and legs on the left; the sitter is at +Z.
  const pw = Math.min(0.42, w * 0.32),
    ph = y - t - 0.05
  const px = w / 2 - pw / 2 - 0.02
  k.box(frame, px, 0.05, -0.012, pw, ph, d - 0.07, { r: 0.004 })
  k.box(skins.black, px, 0, -0.012, pw - 0.03, 0.05, d - 0.12, { r: 0 })
  let up = 0.062
  for (const f of [0.44, 0.27, 0.27]) {
    const fh = (ph - 0.014) * f
    k.box(shade(frame, 0.2), px, up - 0.004, d / 2 - 0.0475, pw - 0.008, fh + 0.006, 0.002, { r: 0 })
    k.box(shade(frame, 1.07), px, up, d / 2 - 0.038, pw - 0.016, fh - 0.005, 0.018, { r: 0.004 })
    k.box(shade(frame, 0.25), px, up + fh * 0.62, d / 2 - 0.0285, 0.13, 0.026, 0.002, { r: 0 })
    k.handle(steel, px, up + fh * 0.62 + 0.02, d / 2 - 0.03, 0.12, 0.018, 0.0045)
    k.mark('ship2', px - pw * 0.24, up + fh * 0.62 + 0.013, d / 2 - 0.029, 0.07, 0.03, {
      part: [0, 0.22, 1, 0.6],
    })
    up += fh
  }
  k.can(steel, px + pw * 0.38, up - 0.05, d / 2 - 0.03, 0.008, 0.005, { seg: 8, turn: [Math.PI / 2, 0, 0] })
  for (const z of [-1, 1])
    k.box(frame, -w / 2 + 0.045, 0, z * (d / 2 - 0.06), 0.045, y - t, 0.045, { r: 0.004 })
  k.box(frame, -w / 2 + 0.045, 0.06, 0, 0.035, 0.035, d - 0.16, { r: 0.003 })
  k.box(frame, -pw / 2, y * 0.35, -d / 2 + 0.05, w - pw - 0.1, y * 0.55, 0.016, { r: 0.003 })
  k.tube(
    skins.black,
    [
      [-0.1, y - 0.03, -d / 2 + 0.07],
      [-0.14, y * 0.5, -d / 2 + 0.09],
      [-0.05, 0.1, -d / 2 + 0.08],
      [0.02, 0.012, -d / 2 + 0.03],
    ],
    0.006,
    5,
    4,
  )
  k.mark('scuffs', 0, y, d * 0.2, w * 0.6, d * 0.45, { turn: [-Math.PI / 2, 0, 0], alpha: 0.4 })
  work(k, y, w, d, h - y, true, v)
}

const table: Builder = (k, w, h, d, v) => {
  const y = surface(h)
  if (v % 2 === 0) {
    // Folding field table
    const top = skin('ply', '#7f6a4b', 0.95, 0, 0.45),
      s = skin('paint', '#4c5444', 0.55, 0.2, 0.7)
    const n = Math.max(2, Math.round(d / 0.2))
    for (let i = 0; i < n; i++)
      k.box(
        shade(top, k.rng.range(0.85, 1.08)),
        0,
        y - 0.022,
        -d / 2 + ((i + 0.5) * d) / n,
        w,
        0.022,
        d / n - 0.003,
        { r: 0.003, grain: 'x' },
      )
    for (const z of [-1, 1]) k.box(s, 0, y - 0.062, z * (d / 2 - 0.07), w - 0.08, 0.04, 0.025, { r: 0.003 })
    for (const x of [-1, 1]) {
      for (const z of [-1, 1])
        k.tube(
          s,
          [
            [x * (w / 2 - 0.12), y - 0.05, z * (d / 2 - 0.09)],
            [x * (w / 2 - 0.07), 0.012, z * (d / 2 - 0.045)],
          ],
          0.015,
          8,
        )
      k.tube(
        s,
        [
          [x * (w / 2 - 0.085), y * 0.3, -d / 2 + 0.055],
          [x * (w / 2 - 0.085), y * 0.3, d / 2 - 0.055],
        ],
        0.01,
        6,
      )
      for (const z of [-1, 1]) {
        k.can(skins.rubber, x * (w / 2 - 0.07), 0, z * (d / 2 - 0.045), 0.02, 0.03, { seg: 8 })
        k.tube(
          steel,
          [
            [x * (w / 2 - 0.1), y * 0.6, z * (d / 2 - 0.075)],
            [x * (w / 2 - 0.36), y - 0.05, z * (d / 2 - 0.075)],
          ],
          0.006,
          5,
        )
      }
    }
  } else {
    // Welded bench with a lower shelf
    const s = skin('paint', '#3d4a50', 0.55, 0.2, 0.75)
    k.box(skin('steel', '#6d6f6c', 0.75, 0.6, 0.7), 0, y - 0.006, 0, w, 0.006, d, { r: 0.001 })
    k.box(skins.old, 0, y - 0.044, 0, w - 0.004, 0.038, d - 0.004, { r: 0.004, grain: 'x' })
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        k.box(s, x * (w / 2 - 0.04), 0.006, z * (d / 2 - 0.04), 0.05, y - 0.05, 0.05, { r: 0.004 })
        k.box(s, x * (w / 2 - 0.04), 0, z * (d / 2 - 0.04), 0.07, 0.006, 0.07, { r: 0.001 })
      }
    for (const z of [-1, 1]) k.box(s, 0, y - 0.1, z * (d / 2 - 0.04), w - 0.13, 0.055, 0.03, { r: 0.004 })
    k.box(steel, 0, 0.2, 0, w - 0.1, 0.01, d - 0.12, { r: 0.002 })
    toolbox(k, -w * 0.24, 0.21, 0, Math.min(0.46, w * 0.3), 0.24, 0.22)
    if (w > 1) bucket(k, w * 0.2, 0.21, 0, 0.14, Math.min(0.28, y - 0.4))
  }
  k.mark('grime', w * 0.1, y, 0, w * 0.5, d * 0.7, { turn: [-Math.PI / 2, 0, 0], alpha: 0.7, rough: 0.7 })
  work(k, y, w, d, h - y, false, v)
}
function bucket(k: Kit, x: number, y: number, z: number, r: number, h: number) {
  const s = skin('plastic', '#2b2e2f', 0.7, 0, 0.3)
  k.lathe(
    s,
    x,
    y,
    z,
    [
      [0, 0],
      [r * 0.78, 0],
      [r * 0.95, h * 0.86],
      [r, h * 0.87],
      [r, h],
      [r * 0.94, h],
      [r * 0.76, 0.01],
      [0, 0.01],
    ],
    { seg: 16 },
  )
  k.tube(
    steel,
    [
      [x - r, y + h * 0.92, z],
      [x - r * 0.7, y + h * 0.6, z + r * 0.95],
      [x, y + h * 0.5, z + r * 1.1],
      [x + r * 0.7, y + h * 0.6, z + r * 0.95],
      [x + r, y + h * 0.92, z],
    ],
    0.003,
    4,
  )
}

const consoleDesk: Builder = (k, w, h, d, v) => {
  // Operator stands or sits at +Z. Low consoles are all sloped desk, tall ones carry a screen bank.
  const s = skin('paint', ['#525b5a', '#5e5d50', '#434e58'][v % 3], 0.55, 0.15, 0.55)
  const dark = skins.black
  const tall = h > 1.05
  const front = tall ? 0.74 : h * 0.62,
    back = tall ? 0.94 : h * 0.86
  const slope = Math.atan2(back - front, d * 0.52)
  const deskZ = d * 0.17
  for (const q of [-1, 1]) {
    // Side cheeks
    const x = q * (w / 2 - 0.012)
    k.box(s, x, 0.05, -d * 0.02, 0.024, front - 0.07, d * 0.9, { r: 0.004 })
    k.within(x, front - 0.03, deskZ + d * 0.05, [slope, 0, 0], () =>
      k.box(s, 0, -0.02, 0, 0.024, 0.075, d * 0.6, { r: 0.004 }),
    )
    k.box(s, x, front - 0.05, -d * 0.3, 0.024, h - front - 0.0 + 0.05, d * 0.4, { r: 0.004 })
  }
  k.box(shade(dark, 1.3), 0, 0, -d * 0.05, w - 0.08, 0.06, d * 0.72, { r: 0.002 })
  k.box(s, 0, 0.05, -d * 0.1, w - 0.05, front - 0.1, d * 0.7, { r: 0.004 })
  const bays = Math.max(1, Math.round(w / 0.62)),
    bw = (w - 0.06) / bays,
    face = d * 0.25
  for (let i = 0; i < bays; i++) {
    const x = -w / 2 + 0.03 + (i + 0.5) * bw
    k.box(shade(s, 0.15), x, 0.08, face, bw - 0.008, front - 0.17, 0.003, { r: 0 })
    k.box(shade(s, 1.05), x, 0.086, face + 0.008, bw - 0.02, front - 0.182, 0.014, { r: 0.004 })
    if (i % 2 === 0) k.louvre(s, x, 0.086 + (front - 0.18) * 0.3, face + 0.0155, bw * 0.6, 0.12, 6, 0.008)
    else
      k.mark(k.rng.pick(['volts', 'danger', 'nameplate'] as const), x, front * 0.5, face + 0.0155, 0.12, 0.09)
    k.can(dark, x + bw * 0.38, front * 0.5, face + 0.014, 0.012, 0.012, { seg: 8, turn: [Math.PI / 2, 0, 0] })
  }
  // Sloped working face
  k.within(0, (front + back) / 2, deskZ, [slope, 0, 0], () => {
    const l = (d * 0.56) / Math.cos(slope)
    k.box(s, 0, -0.045, 0, w - 0.05, 0.045, l, { r: 0.006 })
    k.box(dark, 0, -0.03, l / 2 + 0.012, w - 0.03, 0.034, 0.03, { r: 0.012 })
    for (let i = 0; i < bays; i++) {
      const x = -w / 2 + 0.03 + (i + 0.5) * bw
      k.box(shade(s, 0.78), x, 0.0, -0.01, bw - 0.03, 0.004, l * 0.88, { r: 0.0015 })
      const y = 0.0045
      if (i % 2 === v % 2) {
        const pw = Math.min(bw * 0.86, l * 1.3)
        k.mark(i % 4 ? 'panel1' : 'panel0', x, y, -l * 0.17, pw, Math.min(l * 0.46, pw * 0.55), {
          turn: [-Math.PI / 2, 0, 0],
          rough: 0.5,
        })
        for (let q = 0; q < 6; q++) {
          const lx = x + (q - 2.5) * bw * 0.13
          k.can(skins.zinc, lx, y, l * 0.2, 0.007, 0.006, { seg: 8 })
          k.tube(
            skins.chrome,
            [
              [lx, y + 0.004, l * 0.2],
              [lx, y + 0.026, l * 0.2 + (k.rng.chance(0.6) ? -0.009 : 0.009)],
            ],
            0.003,
            5,
          )
        }
        for (let q = 0; q < 3; q++) {
          k.can(dark, x + (q - 1) * bw * 0.24, y, l * 0.34, 0.02, 0.016, { seg: 14, rim: 0.004, top: 0.016 })
          k.box(skins.bone, x + (q - 1) * bw * 0.24, y + 0.0155, l * 0.34 - 0.006, 0.003, 0.001, 0.014, {
            r: 0,
          })
        }
      } else {
        k.box(dark, x, y, l * 0.12, Math.min(0.46, bw * 0.92), 0.01, 0.17, { r: 0.004 })
        k.mark('keys', x, y + 0.0102, l * 0.12, Math.min(0.44, bw * 0.88), 0.155, {
          turn: [-Math.PI / 2, 0, 0],
          rough: 0.5,
        })
        k.mark(k.rng.pick(['paper1', 'paper0'] as const), x + 0.03, y, -l * 0.26, 0.17, 0.2, {
          turn: [-Math.PI / 2, 0, 0.2],
        })
        // Guarded stop button
        k.can(skin('plastic', '#a88a1e', 0.6), x - bw * 0.32, y, -l * 0.24, 0.028, 0.012, { seg: 12 })
        k.can(skin('plastic', '#94231a', 0.4), x - bw * 0.32, y + 0.011, -l * 0.24, 0.021, 0.016, {
          seg: 12,
          rim: 0.006,
        })
      }
      for (let q = 0; q < 4; q++)
        k.box(
          k.rng.chance(0.55)
            ? lit(k.rng.pick(['#56c46a', '#e0a02c', '#d1432c']))
            : skin('plastic', '#3a1512', 0.4),
          x + (q - 1.5) * 0.03,
          y,
          -l * 0.42,
          0.012,
          0.006,
          0.012,
          { r: 0.002 },
        )
    }
  })
  if (tall) {
    // Screen bank
    const by = back - 0.02,
      bh = h - by
    k.box(s, 0, by, -d * 0.33, w - 0.05, bh, d * 0.3, { r: 0.005 })
    k.within(0, by, -d * 0.18, [0, 0, 0], () => {
      for (let i = 0; i < bays; i++) {
        const x = -w / 2 + 0.03 + (i + 0.5) * bw
        const sw = Math.min(bw - 0.05, (bh - 0.1) * 1.55),
          sh = sw * 0.625,
          y = bh * 0.52
        k.box(dark, x, y - sh / 2 - 0.02, 0.012, sw + 0.04, sh + 0.04, 0.03, { r: 0.007 })
        const list: Spot[] = ['scrMap', 'scrCams', 'scrLog', 'scrWave']
        k.mark(list[(i + v) % 4], x, y, 0.0275, sw, sh, { rough: 0.14, glow: 0.7 })
      }
    })
  } else {
    // Low instrument hood
    k.box(s, 0, back - 0.06, -d * 0.3, w - 0.05, h - back + 0.06, d * 0.38, { r: 0.008 })
    k.within(0, back + (h - back) * 0.45, -d * 0.108, [0, 0, 0], () => {
      const n = Math.max(3, Math.round(w / 0.2)),
        r = Math.min(0.045, (h - back) * 0.36)
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * ((w - 0.12) / n)
        k.lathe(
          dark,
          x,
          0,
          0,
          [
            [r * 1.12, 0],
            [r * 1.12, 0.012],
            [r, 0.014],
            [r, 0.004],
            [0, 0.004],
          ],
          { seg: 16, turn: [Math.PI / 2, 0, 0] },
        )
        k.mark((['dial0', 'dial1', 'dial2'] as const)[(i + v) % 3], x, 0, 0.005, r * 2, r * 2, { rough: 0.2 })
      }
    })
    for (let i = 0; i < 3; i++)
      k.louvre(s, (i - 1) * w * 0.3, h * 0.45, -d * 0.45 - 0.001, 0.02, 0.02, 1, 0.002)
    k.mark('grime', 0, h, -d * 0.3, w * 0.7, d * 0.3, { turn: [-Math.PI / 2, 0, 0], alpha: 0.6 })
    k.mark('dirtRuns', w * 0.2, h * 0.4, face + 0.0165, 0.3, 0.3, { alpha: 0.4 })
  }
  k.box(shade(s, 0.7), 0, 0.02, -d / 2 + 0.01, w, h * 0.3, 0.02, { r: 0.004 })
}

const sofa: Builder = (k, w, h, d, v) => {
  const tint = ['#5b3a28', '#2f3533', '#5a2621', '#4b4a35'][v % 4]
  const s = skin('vinyl', tint, 0.72, 0, 0.25),
    seam = shade(s, 0.6)
  const legs = 0.09,
    arm = Math.min(0.17, w * 0.12),
    seat = Math.min(0.44, h * 0.55)
  const n = Math.max(1, Math.round((w - arm * 2) / 0.68)),
    sw = (w - arm * 2) / n
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      k.lathe(
        skins.dark,
        x * (w / 2 - 0.07),
        0,
        z * (d / 2 - 0.08),
        [
          [0, 0],
          [0.018, 0],
          [0.026, legs],
        ],
        { seg: 8 },
      )
  k.box(s, 0, legs, 0.0, w - 0.02, seat * 0.42, d - 0.04, { r: 0.018 })
  for (const q of [-1, 1]) {
    k.cushion(s, q * (w / 2 - arm / 2), legs + 0.01, 0, arm, h * 0.68 - legs, d, {
      puff: 0.24,
      n: 5,
      crumple: 0.012,
    })
    k.box(seam, q * (w / 2 - arm / 2), legs + 0.05, d / 2 - 0.004, 0.006, h * 0.5 - legs, 0.006, { r: 0.002 })
  }
  k.within(0, legs + 0.06, -d / 2 + 0.1, [-0.12, 0, 0], () =>
    k.box(s, 0, 0, -0.02, w - arm * 1.2, h - legs - 0.09, 0.12, { r: 0.045 }),
  )
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + arm + (i + 0.5) * sw
    const tone = shade(s, k.rng.range(0.93, 1.07))
    k.cushion(tone, x, legs + seat * 0.4, 0.07, sw - 0.008, seat * 0.62 - legs * 0.2, d - 0.2, {
      puff: 0.24,
      n: 6,
      crumple: 0.018,
      sag: 0.1,
      piping: seam,
      turn: [k.rng.range(-0.01, 0.02), k.rng.range(-0.012, 0.012), 0],
    })
    k.cushion(tone, x, seat + 0.02, -d / 2 + 0.24, sw - 0.012, h - seat - 0.03, 0.2, {
      puff: 0.3,
      n: 6,
      crumple: 0.03,
      turn: [-0.2, 0, 0],
      piping: seam,
    })
    for (const bx of [-0.22, 0.22])
      k.can(seam, x + bx * sw, seat + (h - seat) * 0.55, -d / 2 + 0.335, 0.011, 0.012, {
        seg: 8,
        rim: 0.005,
        turn: [Math.PI / 2 - 0.2, 0, 0],
      })
  }
  if (v % 2 === 0) {
    // A blanket left over one arm, or a repaired split
    const c = skin('cloth', k.rng.pick(['#59614f', '#6c5a45']), 1.1, 0, 0, 0.24)
    const x = w / 2 - arm / 2
    k.sheet(
      c,
      14,
      8,
      (a, b) => {
        const t = a * 2 - 1
        const over = Math.abs(t) * 0.36
        const y = h * 0.68 + 0.012 - Math.max(0, over - arm * 0.5) + 0.004 * Math.sin(b * 25 + a * 9)
        const px = Math.sign(t) * Math.min(over, arm * 0.5 + 0.012 + 0.008 * Math.sin(b * 17 + t * 3))
        return [
          x + Math.min(px, arm * 0.5),
          Math.max(legs + 0.02, y),
          d * 0.02 + (b - 0.5) * 0.44 + 0.02 * Math.sin(t * 4),
        ]
      },
      true,
    )
  } else
    for (const r of [0.2, -0.3])
      k.box(skins.grey, -w * 0.2, legs + seat - 0.028, 0.16, 0.05, 0.002, 0.2, { r: 0, turn: [0, r, 0] })
  k.mark('grime', 0, legs + seat * 0.25, d / 2 - 0.02, w * 0.8, seat * 0.4, { alpha: 0.6 })
}

const bed: Builder = (k, w, h, d, v) => {
  // The long side may be either axis. Built lengthwise on Z with the head at -Z.
  const turned = w > d
  const [bw, bl] = turned ? [d, w] : [w, d]
  k.within(0, 0, 0, [0, turned ? Math.PI / 2 : 0, 0], () => {
    const s = skin('paint', '#a5a598', 0.45, 0.2, 0.4)
    const pad = skin('vinyl', ['#2f4f56', '#5c3a34', '#3f4a3c'][v % 3], 0.62, 0, 0.3)
    const deck = Math.min(h * 0.62, 0.56),
      thick = 0.11,
      r = 0.016
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        k.castor(x * (bw / 2 - 0.07), z * (bl / 2 - 0.16), 0.055, 0)
        k.tube(
          s,
          [
            [x * (bw / 2 - 0.07), 0.12, z * (bl / 2 - 0.16)],
            [x * (bw / 2 - 0.07), deck - 0.02, z * (bl / 2 - 0.16)],
          ],
          0.018,
          8,
        )
      }
    for (const x of [-1, 1]) {
      k.box(s, x * (bw / 2 - 0.05), deck - 0.05, 0, 0.03, 0.05, bl - 0.08, { r: 0.004 })
      k.tube(
        s,
        [
          [x * (bw / 2 - 0.07), 0.2, -bl / 2 + 0.16],
          [x * (bw / 2 - 0.07), 0.2, bl / 2 - 0.16],
        ],
        0.012,
        6,
      )
      k.tube(
        s,
        [
          [x * (bw / 2 - 0.07), 0.2, -bl * 0.2],
          [x * (bw / 2 - 0.07), deck - 0.04, bl * 0.14],
        ],
        0.01,
        6,
      )
    }
    for (const z of [-0.4, 0, 0.4]) k.box(s, 0, deck - 0.045, z * bl, bw - 0.1, 0.03, 0.04, { r: 0.003 })
    k.tube(
      steel,
      [
        [0, 0.2, -bl * 0.25],
        [0, deck - 0.06, -bl * 0.02],
      ],
      0.02,
      8,
    )
    k.box(steel, 0, 0.19, 0, bw - 0.14, 0.008, bl * 0.42, { r: 0.002 })
    bucket(k, bw * 0.12, 0.198, bl * 0.08, 0.1, Math.min(0.16, deck - 0.3))
    // Padded base in two parts, back raised as far as the height allows
    const headL = bl * 0.36,
      lift = Math.min(0.62, Math.asin(Math.min(0.95, Math.max(0, h - deck - thick - 0.09) / headL)))
    const hinge = -bl / 2 + headL + 0.02
    k.cushion(pad, 0, deck, (hinge + bl / 2) / 2, bw - 0.03, thick, bl / 2 - hinge - 0.01, {
      puff: 0.1,
      n: 5,
      piping: shade(pad, 0.6),
      crumple: 0.01,
    })
    k.within(0, deck + 0.012, hinge, [lift, 0, 0], () => {
      k.box(s, 0, -0.012, -headL / 2, bw - 0.08, 0.018, headL - 0.02, { r: 0.004 })
      k.cushion(pad, 0, 0, -headL / 2, bw - 0.03, thick, headL - 0.01, {
        puff: 0.1,
        n: 5,
        piping: shade(pad, 0.6),
      })
      k.cushion(
        skin('cloth', '#b9b5a6', 1.1, 0, 0, 0.3),
        0,
        thick - 0.012,
        -headL * 0.62,
        bw * 0.72,
        0.09,
        0.3,
        { puff: 0.62, n: 6, crumple: 0.05, sag: 0.18 },
      )
    })
    k.tube(
      steel,
      [
        [0, deck - 0.02, hinge - headL * 0.2],
        [0, deck + Math.sin(lift) * headL * 0.6, hinge - Math.cos(lift) * headL * 0.6],
      ],
      0.012,
      6,
    )
    // Blanket pushed toward the foot
    const c = skin('cloth', ['#7d6a4d', '#5d6a63', '#6b7078'][v % 3], 1.15, 0, 0, 0.28)
    const y0 = deck + thick
    const phase = k.rng.range(0, 6)
    k.sheet(c, 22, 18, (a, b) => {
      const x = (a - 0.5) * (bw + 0.2),
        z = bl / 2 - 0.06 - b * bl * 0.4 + 0.03 * Math.sin(a * 6 + phase) * b
      const over = Math.max(0, Math.abs(x) - (bw / 2 - 0.02))
      const ridge =
        0.022 * Math.abs(Math.sin(b * 9 + a * 4 + phase)) * (0.3 + b) + 0.012 * Math.sin(a * 15 + b * 6)
      return [
        Math.sign(x) * Math.min(Math.abs(x), bw / 2 - 0.004),
        y0 +
          0.012 +
          Math.max(0, ridge) * (over ? 0.3 : 1) -
          over * 1.3 -
          (over ? 0.02 * Math.abs(Math.sin(b * 20)) : 0),
        z,
      ]
    })
    // Folding side rails
    for (const x of [-1, 1]) {
      const top = Math.min(h - 0.016, deck + 0.3),
        rx = x * (bw / 2 - 0.0165)
      if (x > 0 && v % 2) continue
      k.tube(
        skins.chrome,
        [
          [rx, deck, hinge - 0.02],
          [rx, top, hinge + 0.03],
          [rx, top, hinge + 0.62],
          [rx, deck, hinge + 0.68],
        ],
        0.011,
        7,
      )
      k.tube(
        skins.chrome,
        [
          [rx, deck + (top - deck) * 0.5, hinge],
          [rx, deck + (top - deck) * 0.5, hinge + 0.65],
        ],
        0.007,
        6,
      )
    }
    for (const z of [-1, 1])
      k.tube(
        s,
        [
          [-bw / 2 + 0.05, deck - 0.03, z * (bl / 2 - 0.03)],
          [-bw / 2 + 0.05, deck + 0.1, z * (bl / 2 - r)],
          [bw / 2 - 0.05, deck + 0.1, z * (bl / 2 - r)],
          [bw / 2 - 0.05, deck - 0.03, z * (bl / 2 - 0.03)],
        ],
        r * 0.95,
        8,
        2,
      )
    k.box(skins.bone, 0, deck + 0.01, bl / 2 - 0.012, 0.24, 0.17, 0.012, { r: 0.004 })
    k.mark('paper1', 0, deck + 0.095, bl / 2 - 0.0065, 0.2, 0.15, { part: [0, 0, 1, 0.55] })
    k.mark('medic', -bw * 0.3, deck + 0.05, bl / 2 + 0.001, 0.07, 0.07)
  })
}

const lamp: Builder = (k, w, h, d, v) => {
  const s = skin('paint', v % 2 ? '#a8841f' : '#3a3f3d', 0.55, 0.2, 0.7)
  const r = Math.min(w, d) / 2 - 0.01
  // Three feet reach all four sides of the footprint, one of them pointing forward.
  const rx = (w / 2 - 0.014) / 0.866,
    rz = (d / 2 - 0.014) / 0.75,
    mid = -rz * 0.25
  const head = h * 0.865,
    hw = Math.min(w * 0.94, 0.42)
  const low = v % 3 === 2 ? 1 : 2
  k.within(0, 0, mid, [0, 0, 0], () => {
    // Tripod
    for (let i = 0; i < 3; i++) {
      const a = Math.PI / 2 + (i * Math.PI * 2) / 3
      const x = Math.cos(a) * rx,
        z = Math.sin(a) * rz
      k.tube(
        s,
        [
          [Math.cos(a) * 0.02, h * 0.42, Math.sin(a) * 0.02],
          [x, 0.02, z],
        ],
        0.011,
        7,
      )
      k.can(skins.rubber, x * 0.985, 0, z * 0.985, 0.016, 0.03, { seg: 8 })
      k.tube(
        steel,
        [
          [Math.cos(a) * 0.018, h * 0.13, Math.sin(a) * 0.018],
          [x * 0.62, h * 0.18, z * 0.62],
        ],
        0.005,
        5,
      )
    }
    k.can(s, 0, h * 0.1, 0, 0.018, h * 0.42, { seg: 10 })
    k.can(steel, 0, h * 0.5, 0, 0.013, head - h * 0.5, { seg: 10 })
    for (const y of [0.415, 0.52]) {
      k.can(skins.black, 0, h * y, 0, 0.027, 0.045, { seg: 10 })
      k.can(skins.black, 0.03, h * y + 0.02, 0, 0.012, 0.03, { seg: 8, turn: [0, 0, -Math.PI / 2] })
    }
    k.box(s, 0, head - 0.02, 0, hw * 0.92, 0.024, 0.024, { r: 0.004 })
    for (let i = 0; i < low; i++) {
      const x = low === 1 ? 0 : (i - 0.5) * hw * 0.52,
        fw = low === 1 ? hw * 0.85 : hw * 0.46,
        fh = Math.min(h * 0.13, 0.2)
      k.within(x, head + 0.012, 0, [0, low === 1 ? 0 : (i - 0.5) * 0.24, 0], () => {
        for (const q of [-1, 1]) k.box(s, q * (fw / 2 + 0.004), 0, 0, 0.004, fh * 0.75, 0.02, { r: 0.001 })
        k.within(0, fh * 0.6, 0, [0.12, 0, 0], () => {
          k.box(s, 0, -fh / 2, 0, fw, fh, 0.05, { r: 0.008 })
          for (let q = 0; q < 7; q++)
            k.box(s, (q - 3) * fw * 0.13, -fh * 0.42, -0.036, 0.006, fh * 0.84, 0.03, { r: 0.001 })
          k.box(lit('#ffe3b5'), 0, -fh * 0.41, 0.0255, fw * 0.86, fh * 0.82, 0.002, { r: 0 })
          k.mark('head', 0, 0, 0.027, fw * 0.86, fh * 0.82, { alpha: 0.4, rough: 0.1 })
          for (let q = 0; q < 3; q++)
            k.tube(
              skins.dark,
              [
                [-fw * 0.46, (q - 1) * fh * 0.26, 0.026],
                [-fw * 0.44, (q - 1) * fh * 0.26, 0.044],
                [fw * 0.44, (q - 1) * fh * 0.26, 0.044],
                [fw * 0.46, (q - 1) * fh * 0.26, 0.026],
              ],
              0.0025,
              4,
            )
          for (const q of [-0.22, 0.22])
            k.tube(
              skins.dark,
              [
                [q * fw, -fh * 0.46, 0.026],
                [q * fw, -fh * 0.4, 0.045],
                [q * fw, fh * 0.4, 0.045],
                [q * fw, fh * 0.46, 0.026],
              ],
              0.0025,
              4,
            )
        })
      })
    }
    k.box(skins.black, 0, h * 0.6, -0.028, 0.06, 0.09, 0.035, { r: 0.006 })
    k.mark('volts', 0, h * 0.6 + 0.05, -0.046, 0.035, 0.034, { turn: [0, Math.PI, 0] })
    k.tube(
      skins.rubber,
      [
        [0.02, head, -0.02],
        [0.05, h * 0.72, -0.05],
        [0.02, h * 0.56, -0.04],
        [0.035, h * 0.3, -0.05],
        [0.05, 0.05, -0.08],
        [r * 0.4, 0.008, -r * 0.55],
        [r * 0.75, 0.008, -r * 0.2],
      ],
      0.005,
      5,
      3,
    )
  })
}

const extinguisher: Builder = (k, w, h, d, v) => {
  const s = skin('paint', '#8f1f17', 0.38, 0.1, 0.4)
  k.within(w * 0.045, 0, -d * 0.04, [0, 0, 0], () => {
    const r = Math.min(w / 2.32, d / 2.4),
      b = h * 0.76
    k.lathe(
      skins.rubber,
      0,
      0,
      0,
      [
        [0, 0],
        [r * 0.98, 0],
        [r * 1.05, 0.012],
        [r * 1.05, h * 0.06],
        [r, h * 0.065],
      ],
      { seg: 24 },
    )
    k.lathe(
      s,
      0,
      h * 0.05,
      0,
      [
        [r, 0],
        [r, b * 0.74],
        [r * 0.96, b * 0.82],
        [r * 0.82, b * 0.89],
        [r * 0.56, b * 0.94],
        [r * 0.3, b * 0.96],
        [r * 0.28, b * 1.0],
      ],
      { seg: 24 },
    )
    k.can(skins.zinc, 0, h * 0.8, 0, r * 0.3, h * 0.07, { seg: 12 })
    k.box(skins.dark, 0, h * 0.86, 0.01, r * 0.42, h * 0.05, r * 0.6, { r: 0.004 })
    k.box(skins.dark, 0, h * 0.885, r * 0.7, 0.022, 0.006, r * 1.1, { r: 0.002, turn: [0.06, 0, 0] })
    k.box(skins.black, 0, h * 0.965, r * 0.6, 0.024, h * 0.035, r * 1.3, { r: 0.004, turn: [-0.12, 0, 0] })
    k.lathe(
      skins.zinc,
      0,
      h * 0.86,
      r * 0.3,
      [
        [0.0, 0],
        [0.018, 0],
        [0.018, 0.012],
        [0, 0.012],
      ],
      { seg: 12, turn: [Math.PI / 2, 0, 0] },
    )
    k.mark('dial0', 0, h * 0.86, r * 0.3 + 0.0125, 0.032, 0.032)
    k.tube(
      skin('plastic', '#a88f2a', 0.5),
      [
        [0.012, h * 0.885, r * 0.2],
        [0.03, h * 0.89, r * 0.24],
        [0.036, h * 0.875, r * 0.3],
        [0.024, h * 0.87, r * 0.3],
      ],
      0.0022,
      4,
    )
    k.tube(
      skins.rubber,
      [
        [-r * 0.25, h * 0.84, 0],
        [-r * 0.9, h * 0.83, 0.01],
        [-r * 1.24, h * 0.66, 0.02],
        [-r * 1.2, h * 0.42, 0.02],
        [-r * 1.12, h * 0.3, 0.02],
      ],
      0.009,
      7,
      3,
    )
    k.can(skins.black, -r * 1.12, h * 0.19, 0.02, 0.013, h * 0.12, { seg: 9, top: 0.01 })
    k.box(skins.black, -r * 1.05, h * 0.32, 0.01, 0.03, 0.02, 0.03, { r: 0.003 })
    k.wrap('extLabel', 0, h * 0.44, 0, r, r * 1.5, r * 1.9)
    if (v % 2) k.mark('tag', r * 0.5, h * 0.76, r * 0.75, 0.035, 0.06, { turn: [-0.35, 0.3, 0.2] })
    k.can(skins.rubber, r * 1.0, 0, 0, 0.012, 0.01, { seg: 6 })
  })
}

const greens = ['#5b7a42', '#698548', '#4f7046', '#7a8a4a']
function pot(k: Kit, s: Skin, r: number, h: number) {
  k.lathe(
    s,
    0,
    0,
    0,
    [
      [0, 0],
      [r * 0.7, 0],
      [r * 0.74, 0.01],
      [r * 0.93, h * 0.84],
      [r, h * 0.85],
      [r, h],
      [r * 0.9, h],
      [r * 0.86, h * 0.86],
    ],
    { seg: 24 },
  )
  k.lathe(
    skin('soil', '#33271c', 1),
    0,
    h * 0.86,
    0,
    [
      [r * 0.88, 0],
      [r * 0.4, 0.012],
      [0, 0.02],
    ],
    { seg: 14 },
  )
}
const plant: Builder = (k, w, h, d, v) => {
  const r = Math.min(w, d) * 0.36,
    ph = Math.min(h * 0.32, r * 1.9)
  pot(
    k,
    v % 2 ? skin('concrete', '#7a756b', 0.9, 0, 0.4) : skin('plastic', '#5e4436', 0.9, 0, 0.35, 0.3),
    r,
    ph,
  )
  const y0 = ph * 0.87
  const first = k.solid.count
  const wide = Math.min(w, d) / 2
  const kind = v % 3
  if (kind === 0) {
    // Broad glossy leaves on two or three stems
    const stem = skin('timber', '#5b4a35', 1)
    const stems = 3
    for (let i = 0; i < stems; i++) {
      const a = (i / stems) * 6.28 + k.rng.range(-0.4, 0.4),
        top = h * k.rng.range(0.74, 0.96),
        lean = wide * 0.3
      const at = (t: number): [number, number, number] => [
        Math.cos(a) * (r * 0.2 + lean * t * t),
        y0 + (top - y0) * t,
        Math.sin(a) * (r * 0.2 + lean * t * t),
      ]
      k.tube(stem, [at(0), at(0.3), at(0.6), at(0.97)], 0.008, 6)
      const n = Math.round(k.rng.range(11, 15))
      for (let j = 0; j < n; j++) {
        const t = 0.22 + (0.78 * j) / n
        const [x, y, z] = at(t)
        const l = Math.min(0.27, h * 0.2) * (1.1 - t * 0.35) * k.rng.range(0.85, 1.15)
        const turn = a + j * 2.4,
          rise = 0.35 + t * 0.7
        const c = skin('leaf', k.rng.chance(0.08) ? '#7d7434' : k.rng.pick(greens), 0.75, 0, 0)
        k.tube(
          skin('leaf', '#56702f', 0.8),
          [
            [x, y, z],
            [x + Math.cos(turn) * l * 0.2, y + l * 0.13, z - Math.sin(turn) * l * 0.2],
          ],
          0.0025,
          4,
        )
        k.leaf(
          c,
          x + Math.cos(turn) * l * 0.2,
          y + l * 0.13,
          z - Math.sin(turn) * l * 0.2,
          l,
          l * 0.52,
          turn,
          rise,
          1.3 + k.rng.range(-0.2, 0.4),
          0.22,
          5,
        )
      }
    }
  } else if (kind === 1) {
    // Upright sword leaves
    for (let i = 0; i < 24; i++) {
      const a = i * 2.4,
        q = r * 0.55 * Math.sqrt(i / 24)
      const l = (h - y0) * k.rng.range(0.6, 1.02)
      const c = skin('leaf', k.rng.pick(['#5b7341', '#71853f', '#4e6a40']), 0.7)
      k.leaf(
        c,
        Math.cos(a) * q,
        y0,
        -Math.sin(a) * q,
        l,
        0.065,
        a,
        1.45 - q * 1.2,
        k.rng.range(0.02, 0.22),
        0.45,
        5,
      )
    }
  } else {
    // Arching fronds
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4,
        l = (h - y0) * k.rng.range(0.95, 1.12),
        rise = 1.52 - i * 0.03,
        droop = 0.75 + i * 0.07
      const spine: [number, number, number][] = [[0, y0, 0]]
      const tone = k.rng.pick(greens)
      for (let j = 1; j <= 7; j++) {
        const t = rise - droop * (j / 7) ** 1.3,
          p = spine[j - 1]
        spine.push([
          p[0] + (Math.cos(t) * Math.cos(a) * l) / 7,
          p[1] + (Math.sin(t) * l) / 7,
          p[2] - (Math.cos(t) * Math.sin(a) * l) / 7,
        ])
      }
      k.tube(skin('leaf', '#5d6b34', 0.8), spine, 0.004, 4)
      for (let j = 2; j <= 7; j++)
        for (const q of [-1, 1])
          for (const half of [0, 0.5]) {
            const p = spine[j],
              o = spine[j - 1]
            const leaf = 0.24 * Math.sin(Math.PI * Math.min(0.95, (j + half) / 8.4)) + 0.05
            k.leaf(
              skin('leaf', tone, 0.8),
              o[0] + (p[0] - o[0]) * half,
              o[1] + (p[1] - o[1]) * half,
              o[2] + (p[2] - o[2]) * half,
              leaf,
              0.024,
              a + q * 1.0,
              0.25,
              0.9,
              0.2,
              2,
            )
          }
    }
  }
  k.squeeze(first, w * 1.02, h, d * 1.02)
  for (let i = 0; i < 3; i++)
    k.leaf(
      skin('leaf', '#6e5a2c', 1),
      k.rng.range(-0.5, 0.5) * r,
      y0 + 0.02,
      k.rng.range(-0.5, 0.5) * r,
      0.09,
      0.045,
      k.rng.range(0, 6),
      0.1,
      0.2,
      0.3,
      3,
    )
}

const planter: Builder = (k, w, h, d, v) => {
  const s = skin('concrete', ['#8a867c', '#76726a', '#94897a'][v % 3], 0.95, 0, 0.6)
  const th = Math.min(0.55, h * 0.48),
    t = Math.min(0.08, d * 0.12)
  // Four walls with a capping lip, a shadow gap at the ground
  k.box(shade(s, 0.45), 0, 0, 0, w - 0.1, 0.04, d - 0.1, { r: 0 })
  for (const q of [-1, 1]) {
    k.box(s, 0, 0.035, q * (d / 2 - t / 2 - 0.012), w - 0.024, th - 0.09, t, { r: 0.008 })
    k.box(s, q * (w / 2 - t / 2 - 0.012), 0.035, 0, t, th - 0.09, d - 0.03, { r: 0.008 })
    k.box(shade(s, 1.06), 0, th - 0.058, q * (d / 2 - t * 0.7), w, 0.058, t * 1.4, { r: 0.01 })
    k.box(shade(s, 1.06), q * (w / 2 - t * 0.7), th - 0.0581, 0, t * 1.4, 0.058, d - 0.01, { r: 0.01 })
    const runs = Math.max(1, Math.round(w / 0.9))
    for (let i = 0; i < runs; i++)
      k.mark(
        'dirtRuns',
        -w / 2 + ((i + 0.5) * w) / runs + k.rng.range(-0.1, 0.1),
        th * 0.58,
        q * (d / 2 - 0.012),
        0.5,
        th * 0.6,
        { turn: [0, q > 0 ? 0 : Math.PI, 0], alpha: 0.6, rough: 1 },
      )
  }
  const iw = w - t * 2.6,
    id = d - t * 2.6
  k.sheet(skin('soil', '#3a2d20', 1), 10, 6, (a, b) => [
    (a - 0.5) * iw,
    th -
      0.07 +
      0.03 * Math.sin(a * 11) * Math.cos(b * 7) +
      0.03 * Math.sin(Math.PI * a) * Math.sin(Math.PI * b),
    (0.5 - b) * id,
  ])
  const room = h - th
  const first = k.solid.count
  const n = Math.max(2, Math.round((iw * id) / 0.15))
  const across = Math.max(1, Math.round(id / 0.5)),
    along = Math.ceil(n / across)
  for (let i = 0; i < along; i++)
    for (let j = 0; j < across; j++) {
      const x = (-0.5 + (i + 0.5) / along) * iw + k.rng.range(-0.05, 0.05),
        z = (-0.5 + (j + 0.5) / across) * id + k.rng.range(-0.05, 0.05)
      const type = (i * 2 + j + v) % 3
      const y = th - 0.06
      if (type === 0) {
        // Bushy shrub: twigs with leaves all round
        const twigs = 6
        for (let q = 0; q < twigs; q++) {
          const a = q * 2.4 + i,
            up = q === 0 ? 1.4 : k.rng.range(0.75, 1.25),
            l = room * k.rng.range(0.7, 1)
          const tip: [number, number, number] = [
            x + Math.cos(a) * Math.cos(up) * l,
            y + Math.sin(up) * l,
            z - Math.sin(a) * Math.cos(up) * l,
          ]
          k.tube(skin('timber', '#4e4030', 1), [[x, y, z], tip], 0.005, 4)
          for (let m = 0; m < 12; m++) {
            const f = 0.25 + (0.75 * m) / 11
            k.leaf(
              skin('leaf', k.rng.pick(greens), 0.85),
              x + (tip[0] - x) * f,
              y + (tip[1] - y) * f,
              z + (tip[2] - z) * f,
              k.rng.range(0.14, 0.2),
              0.095,
              a + m * 2.4,
              0.7,
              0.7,
              0.25,
              2,
            )
          }
        }
      } else if (type === 1) {
        for (let q = 0; q < 22; q++) {
          const a = q * 2.4
          k.leaf(
            skin('leaf', k.rng.pick(['#7f9048', '#93964e', '#688245', '#a3985a']), 0.9),
            x + Math.cos(a) * 0.03,
            y,
            z - Math.sin(a) * 0.03,
            room * k.rng.range(0.6, 0.98),
            0.014,
            a,
            k.rng.range(1.0, 1.5),
            k.rng.range(0.5, 1.5),
            0.4,
            4,
          )
        }
      } else
        for (let q = 0; q < 15; q++) {
          const a = q * 2.4,
            l = room * k.rng.range(0.45, 0.72)
          k.leaf(skin('leaf', k.rng.pick(greens), 0.75), x, y, z, l, l * 0.34, a, 1.35 - q * 0.05, 1.3, 0.25, 5)
        }
    }
  k.squeeze(first, w * 1.01, h, d * 1.01)
}

export const rooms = {
  desk,
  table,
  console: consoleDesk,
  sofa,
  bed,
  lamp,
  extinguisher,
  plant,
  planter,
} satisfies Partial<Record<PropKind, Builder>>
