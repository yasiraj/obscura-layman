/** Cargo and storage. */
import type { PropKind } from '../art'
import type { Builder } from '../dressing'
import { Kit, shade, skin, skins, type Skin, type Spot } from './kit'
import { carton, stock } from './clutter'

const steel = skins.zinc
const span = (n: number, from: number, to: number) =>
  Array.from({ length: n }, (_, i) => (n === 1 ? (from + to) / 2 : from + ((to - from) * i) / (n - 1)))

function woodPallet(k: Kit, w: number, d: number) {
  const s = () => shade(k.rng.chance(0.35) ? skins.old : skins.pine, k.rng.range(0.72, 1.05))
  for (const x of span(3, -w / 2 + 0.05, w / 2 - 0.05)) {
    k.box(s(), x, 0, 0, 0.1, 0.02, d, { r: 0 })
    for (const z of span(3, -d / 2 + 0.07, d / 2 - 0.07))
      k.box(s(), x, 0.02, z, 0.095, 0.08, 0.14, { r: 0, skip: 'yY' })
  }
  for (const z of span(3, -d / 2 + 0.06, d / 2 - 0.06)) k.box(s(), 0, 0.1, z, w, 0.02, 0.1, { r: 0 })
  const n = Math.round(w / 0.17)
  for (const x of span(n, -w / 2 + 0.055, w / 2 - 0.055)) {
    k.box(s(), x, 0.12, 0, 0.11, 0.022, d, { r: 0, turn: [0, k.rng.range(-0.006, 0.006), 0] })
    for (const z of [-d / 2 + 0.05, d / 2 - 0.05]) k.bolt(skins.dark, x, 0.142, z, 0.005, true)
  }
  return 0.142
}

/** Flat webbing strap pulled over a box-shaped load, across X or Z. */
function strap(k: Kit, w: number, d: number, y0: number, y1: number, at: number, across: 'x' | 'z', s: Skin) {
  const t = 0.004,
    b = 0.045
  const turn: [number, number, number] = across === 'x' ? [0, 0, 0] : [0, Math.PI / 2, 0]
  const half = (across === 'x' ? w : d) / 2
  k.within(0, 0, 0, turn, () => {
    k.box(s, 0, y1, at, half * 2 + 0.01, t, b, { r: 0.001 })
    for (const q of [-1, 1]) k.box(s, q * (half + t / 2), y0, at, t, y1 - y0 + t, b, { r: 0.001 })
    k.box(skins.zinc, half + 0.01, y0 + (y1 - y0) * 0.55, at, 0.014, 0.1, b + 0.014, { r: 0.004 })
    k.box(skins.dark, half + 0.022, y0 + (y1 - y0) * 0.55 + 0.03, at, 0.014, 0.075, b * 0.8, {
      r: 0.004,
      turn: [0, 0, -0.12],
    })
  })
}

const pallet: Builder = (k, w, h, d, v) => {
  const top = woodPallet(k, w, d)
  const lw = w - 0.06,
    ld = d - 0.06,
    lh = h - top - 0.006
  const kind = v % 4
  if (kind === 0) {
    // Cartons, wrapped at the corners and strapped.
    const rows = Math.max(1, Math.round(lh / 0.31)),
      nx = Math.max(2, Math.round(lw / 0.44)),
      nz = Math.max(2, Math.round(ld / 0.44))
    const cw = lw / nx,
      cd = ld / nz,
      ch = lh / rows
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < nx; i++)
        for (let l = 0; l < nz; l++) {
          const edge = i === 0 || l === 0 || i === nx - 1 || l === nz - 1
          if (!edge && j < rows - 1) continue
          const x = -lw / 2 + (i + 0.5) * cw,
            z = -ld / 2 + (l + 0.5) * cd
          // Outer rows turn their labels outward.
          const face = l === nz - 1 ? 0 : l === 0 ? Math.PI : i === 0 ? -Math.PI / 2 : Math.PI / 2
          const swap = Math.abs(Math.abs(face) - Math.PI / 2) < 0.1
          carton(
            k,
            x,
            top + j * ch,
            z,
            (swap ? cd : cw) - 0.008,
            ch - 0.003,
            (swap ? cw : cd) - 0.008,
            face + k.rng.range(-0.012, 0.012),
            edge,
            0,
          )
        }
    const s = skin('webbing', '#8f7b3b', 0.9)
    strap(k, lw, ld, top, h - 0.005, -ld * 0.22, 'x', s)
    strap(k, lw, ld, top, h - 0.005, ld * 0.24, 'x', s)
  } else if (kind === 1) {
    // Filled sacks laid in a bonded pattern.
    const rows = Math.max(1, Math.round(lh / 0.15)),
      ch = lh / rows
    k.box(skin('cloth', '#2c2820', 1.1), 0, top, 0, lw - 0.13, lh - 0.07, ld - 0.13, { r: 0 })
    const cloth = skin('cloth', k.rng.pick(['#8d8468', '#a39a80', '#6f6a55']), 1.1, 0, 0, 0.18)
    for (let j = 0; j < rows; j++) {
      const along = j % 2 === 0
      const a = along ? lw : ld,
        b = along ? ld : lw
      for (let i = 0; i < 2; i++)
        for (let l = 0; l < 3; l++)
          k.within(0, top + j * ch - 0.012, 0, [0, along ? 0 : Math.PI / 2, 0], () => {
            const x = (i - 0.5) * (a / 2) + k.rng.range(-0.012, 0.012),
              z = (l - 1) * (b / 3)
            k.cushion(shade(cloth, k.rng.range(0.86, 1.1)), x, 0, z, a / 2 + 0.03, ch + 0.035, b / 3 + 0.02, {
              puff: 0.36,
              n: 3,
              crumple: 0.06,
              only: (l === 2 ? 'z' : l === 0 ? 'Z' : '') + (i ? 'x' : 'X') + (j === rows - 1 ? 'y' : ''),
              turn: [0, k.rng.range(-0.04, 0.04), 0],
            })
            if ((l === 2 || l === 0) && k.rng.chance(0.45))
              k.mark(
                k.rng.pick(['lot0', 'lot1', 'lot2'] as const),
                x,
                ch * 0.55,
                z + (l ? 1 : -1) * (b / 6 + 0.012),
                0.24,
                0.1,
                { turn: [0, l ? 0 : Math.PI, 0], alpha: 0.75, rough: 1 },
              )
          })
    }
  } else if (kind === 2) {
    // Two layers of transit cases under a cargo net's straps.
    const rows = Math.max(1, Math.round(lh / 0.42)),
      ch = lh / rows
    for (let j = 0; j < rows; j++) {
      const n = j % 2 ? 2 : 1
      for (let i = 0; i < n; i++)
        for (const q of [-1, 1])
          k.within(
            q * (lw / 4) * 1,
            top + j * ch,
            n === 1 ? 0 : (i - 0.5) * (ld / 2),
            [0, q > 0 ? Math.PI / 2 : -Math.PI / 2, 0],
            () =>
              transit(
                k,
                ld / n - 0.02,
                ch - 0.004,
                lw / 2 - 0.02,
                k.rng.pick(['#4b5038', '#5a5a4a', '#3b3f38']),
                j * 2 + i,
                true,
              ),
          )
    }
    strap(k, lw, ld, top, h - 0.005, 0, 'z', skin('webbing', '#7c3a22', 0.9))
  } else {
    // Machinery under a lashed tarpaulin.
    const s = skin('cloth', k.rng.pick(['#4a5240', '#3f4a50', '#5d5340']), 0.8, 0, 0, 0.3)
    const p0 = k.rng.range(0, 6),
      p1 = k.rng.range(0, 6)
    // Two unequal loads underneath, cloth pulled tight over their edges and gathered at the corners.
    const step = k.rng.range(-0.25, 0.25),
      lower = k.rng.range(0.78, 0.9)
    const surface = (u: number, t: number, out = 0): [number, number, number] => {
      const r = Math.max(Math.abs(u), Math.abs(t))
      const flat = 0.5
      const drop = Math.max(0, r - flat) / (1 - flat)
      const inner = Math.min(1, r / flat)
      const f = r > 1e-6 ? inner / r : 0
      const x = u * f,
        z = t * f
      const blend = 1 / (1 + Math.exp((x - step) * 16))
      const crown =
        lh * (lower + (1 - lower) * blend) * (1 - 0.02 * inner ** 8) - lh * 0.018 * Math.sin(x * 5 + p0) ** 2
      // Folds hang from the corners and deepen toward the hem.
      const along = Math.abs(u) > Math.abs(t) ? z : x
      const corner = Math.abs(along) ** 5
      const fold =
        Math.sin(along * 17 + p0) * 0.013 +
        Math.sin(along * 31 + p1) * 0.007 +
        corner * Math.sin(along * 60 + drop * 3) * 0.02
      const flare =
        0.93 +
        0.05 * drop +
        drop * fold * 1.6 -
        0.045 * Math.sin(Math.PI * Math.min(1, drop * 1.6)) * (1 - corner) +
        out
      const crease = 0.006 * Math.sin(x * 21 + z * 9 + p1) * Math.sin(z * 15 - x * 6)
      return [
        (x * lw * flare) / 2,
        top + 0.015 + (crown - 0.015) * (1 - drop) + crease * lh * (1 - drop),
        (z * ld * flare) / 2,
      ]
    }
    const n = 25
    const even = (a: number) => {
      // More of the grid goes to the folded sides.
      const t = a * 2 - 1
      return Math.sign(t) * Math.abs(t) ** 0.8
    }
    k.sheet(s, n, n, (a, b) => surface(even(a), even(b)), true)
    const rope = skin('webbing', '#92896f', 1, 0, 0, 0.03)
    for (const f of [0.3, 0.62]) {
      const r = 0.5 + 0.5 * (1 - f)
      const loop: [number, number, number][] = []
      for (let side = 0; side < 4; side++)
        for (let i = 0; i < 6; i++) {
          const q = (i / 6) * 2 - 1
          const [u, t] = [
            [q, 1],
            [1, -q],
            [-q, -1],
            [-1, q],
          ][side]
          loop.push(surface(u * r, t * r, 0.012))
        }
      loop.push(loop[0])
      k.tube(rope, loop, 0.008, 5)
    }
    k.mark('field0', 0, top + lh * 0.47, (ld / 2) * 0.985, 0.4, 0.2, { alpha: 0.7, rough: 1 })
  }
}

/** Rugged moulded case, latches on +Z. */
function transit(k: Kit, w: number, h: number, d: number, tint: string, v: number, hidden = false) {
  const s = skin('plastic', tint, 0.8, 0, 0.55, 0.2)
  const dark = shade(s, 0.62)
  const lid = h * 0.32,
    gap = 0.006,
    e = 0.012
  k.box(s, 0, 0.012, 0, w - e * 2, h - lid - gap - 0.012, d - e * 2, { r: 0.014 })
  k.box(s, 0, h - lid, 0, w - e * 2, lid - 0.008, d - e * 2, { r: 0.018 })
  k.box(skins.dark, 0, h - lid - gap - 0.002, 0, w - e * 2.6, gap + 0.004, d - e * 2.6, { r: 0 })
  // Mating lips
  k.box(dark, 0, h - lid - gap - 0.014, 0, w - 0.004, 0.014, d - 0.004, { r: hidden ? 0 : 0.004 })
  k.box(dark, 0, h - lid, 0, w - 0.004, 0.014, d - 0.004, { r: hidden ? 0 : 0.004 })
  const ribs = Math.max(2, Math.round(w / 0.3))
  for (const x of span(ribs, -w / 2 + 0.07, w / 2 - 0.07))
    for (const turn of hidden ? [0] : [0, Math.PI])
      k.within(0, 0, 0, [0, turn, 0], () => {
        k.plate(s, x, 0, d / 2, 0.034, h - lid - 0.03, { r: 0.005, deep: e * 1.5 })
        k.plate(s, x, h - lid + 0.02, d / 2, 0.034, lid - 0.034, { r: 0.005, deep: e * 1.5 })
      })
  if (!hidden)
    for (const x of span(ribs, -w / 2 + 0.07, w / 2 - 0.07))
      k.box(s, x, h - 0.014, 0, 0.034, 0.014, d - 0.07, { r: 0.005 })
  else k.box(s, 0, h - 0.014, 0, w * 0.9, 0.014, d * 0.86, { r: 0 })
  for (const x of [-w * 0.27, w * 0.27]) {
    k.box(steel, x, h - lid - 0.055, d / 2 - 0.004, 0.05, 0.085, 0.008, { r: 0.002 })
    k.box(steel, x, h - lid - 0.05, d / 2 + 0.001, 0.034, 0.05, 0.007, { r: 0.003 })
  }
  for (const q of hidden ? [] : [-1, 1])
    k.within(q * (w / 2 - e), (h - lid) * 0.55, 0, [0, (q * Math.PI) / 2, 0], () => {
      k.box(skins.dark, 0, -0.045, 0.002, 0.17, 0.09, 0.004, { r: 0.001 })
      k.handle(skins.black, 0, 0.01, 0.002, 0.12, e * 0.7, 0.006)
    })
  const spot: Spot = v % 2 ? 'field1' : 'field0'
  const sw = Math.min(0.34, w * 0.36)
  k.mark(spot, 0, (h - lid) * 0.5, d / 2 - e, sw, sw / 2, { rough: 0.9, alpha: 0.85 })
  k.mark('scuffs', 0, h - 0.006, 0, w * 0.8, d * 0.7, { turn: [-Math.PI / 2, 0, 0], alpha: 0.6 })
  if (v % 3 === 0) k.mark('misc', w * 0.36, h * 0.3, d / 2 - e, 0.1, 0.1)
}

const crate: Builder = (k, w, h, d, v) => {
  const kind = v % 4
  if (kind === 1) return transit(k, w, h, d, k.rng.pick(['#4b5038', '#57584a', '#3c4348']), v)
  const wood = kind === 2 ? skins.ply : skins.pine
  const tone = k.rng.range(0.8, 1.05)
  const s = () => shade(kind !== 2 && k.rng.chance(0.22) ? skins.old : wood, tone * k.rng.range(0.84, 1.12))
  const t = 0.02,
    foot = 0.05
  k.box(shade(wood, 0.2), 0, foot + 0.01, 0, w - t * 3.4, h - foot - 0.05, d - t * 3.4, { r: 0 })
  for (const x of span(3, -w / 2 + 0.07, w / 2 - 0.07)) k.box(s(), x, 0, 0, 0.08, foot, d, { r: 0 })
  const body = h - foot - t
  for (const side of [0, 1, 2, 3]) {
    const along = side % 2 ? d : w,
      deep = (side % 2 ? w : d) / 2
    k.within(0, foot, 0, [0, (side * Math.PI) / 2, 0], () => {
      const l = along - (side % 2 ? t * 4 : 0)
      const zi = deep - t * 1.5,
        zo = deep - t * 0.5
      if (kind === 2) k.plate(s(), 0, 0, zi + t / 2, l, body, { r: 0.002, grain: 'x' })
      else {
        const n = Math.max(3, Math.round(body / 0.14))
        for (let i = 0; i < n; i++) {
          const b = body / n
          k.plate(s(), 0, i * b, zi + t / 2 + k.rng.range(-0.002, 0.001), l, b - 0.004, {
            grain: 'x',
            turn: k.rng.range(-0.0015, 0.0015),
          })
        }
      }
      // Frame boards, then a brace
      const fw = 0.085
      for (const q of [-1, 1])
        k.plate(s(), q * (along / 2 - fw / 2 - (side % 2 ? t : 0)), 0, deep, fw, body, { deep: t, grain: 'y' })
      const inner = along - fw * 2 - (side % 2 ? t * 2 : 0)
      k.plate(s(), 0, 0, deep, inner - 0.004, fw, { deep: t, grain: 'x' })
      k.plate(s(), 0, body - fw, deep, inner - 0.004, fw, { deep: t, grain: 'x' })
      const bh = body - fw * 2
      if (kind === 0 && side % 2 === 0) {
        const a = Math.atan2(bh, inner),
          bl = Math.hypot(inner, bh) - fw * 1.05
        k.within(0, body / 2, zo - 0.001, [0, 0, side ? -a : a], () =>
          k.plate(s(), 0, -fw * 0.42, t * 0.43, bl, fw * 0.84, { deep: t * 0.86, grain: 'x' }),
        )
      }
      for (const qx of [-1, 1])
        for (const y of [0.028, 0.06, body - 0.028, body - 0.06])
          k.bolt(
            skins.dark,
            qx * (along / 2 - fw / 2 - (side % 2 ? t : 0)) + ((y * 400) % 7) * 0.002 * qx,
            y,
            zo + t / 2 - 0.001,
            0.005,
          )
      if (kind === 0) {
        if (side % 2)
          k.mark(
            k.rng.pick(['lot0', 'lot1', 'lot2'] as const),
            0,
            body * 0.52,
            zi + t / 2 + 0.001,
            Math.min(0.44, inner * 0.8),
            Math.min(0.22, inner * 0.4),
            { rough: 1, alpha: 0.85 },
          )
      } else {
        k.mark(
          k.rng.pick(['lot0', 'lot1', 'lot2'] as const),
          0,
          body * 0.56,
          zi + t / 2 + 0.001,
          Math.min(0.4, w * 0.4),
          Math.min(0.2, w * 0.2),
          { rough: 1, alpha: 0.85 },
        )
        k.mark(
          k.rng.pick(['arrows', 'fragile', 'ship1'] as const),
          along * 0.335,
          body * 0.3,
          zi + t / 2 + 0.001,
          0.13,
          0.1,
          { turn: [0, 0, k.rng.range(-0.06, 0.06)], alpha: 0.9 },
        )
      }
      // Rope or steel handles on the ends
      if (side % 2) {
        if (kind === 3) k.handle(steel, 0, body * 0.72, zo - t / 2, 0.16, 0.022, 0.006)
        else
          k.tube(
            skin('webbing', '#8d8163', 1, 0, 0, 0.03),
            [
              [-0.12, body * 0.8, zi + 0.006],
              [-0.09, body * 0.74, zi + t],
              [0, body * 0.7, zo + t * 0.2],
              [0.09, body * 0.74, zi + t],
              [0.12, body * 0.8, zi + 0.006],
            ],
            0.009,
            5,
            2,
          )
      }
    })
  }
  if (kind === 2) k.box(s(), 0, h - t, 0, w, t, d, { r: 0.003, grain: 'x' })
  else {
    const n = Math.max(4, Math.round(d / 0.15))
    for (let i = 0; i < n; i++) {
      const b = d / n
      k.box(s(), 0, h - t, -d / 2 + (i + 0.5) * b, w, t, b - 0.004, { r: 0.003, grain: 'x' })
      for (const q of [-1, 1])
        k.bolt(skins.dark, q * (w / 2 - 0.05), h - 0.001, -d / 2 + (i + 0.5) * b, 0.005, true)
    }
  }
  if (kind > 1) {
    const band = skin('steel', '#55565a', 0.8, 0.6, 0.9)
    for (const x of [-w * 0.24, w * 0.24]) {
      k.box(band, x, h - 0.001, 0, 0.032, 0.002, d, { r: 0 })
      for (const q of [-1, 1]) k.box(band, x, 0.02, q * (d / 2 + 0.0005), 0.032, h - 0.02, 0.002, { r: 0 })
    }
    if (kind === 2)
      for (const x of [-1, 1])
        for (const z of [-1, 1])
          for (const y of [foot, h - 0.075])
            k.box(steel, x * (w / 2 - 0.036), y, z * (d / 2 - 0.036), 0.076, 0.076, 0.076, { r: 0.004 })
  }
  if (k.rng.chance(0.5))
    k.mark('ship0', w * 0.18, h, d * 0.12, 0.2, 0.138, { turn: [-Math.PI / 2, 0, k.rng.range(-0.3, 0.3)] })
}

const drums: Builder = (k, w, h, d, v) => {
  const nx = Math.max(1, Math.round(w / 0.65)),
    nz = Math.max(1, Math.round(d / 0.65)),
    rows = Math.max(1, Math.round(h / 0.95))
  const r = Math.min(w / nx, d / nz) / 2 - 0.0005,
    dh = h / rows
  const paints = ['#2d4a5e', '#6d2b1e', '#4b5340', '#8a6a22', '#4a4b4b']
  const plastic = v % 3 === 2
  for (let j = 0; j < rows; j++)
    for (const x of span(nx, -w / 2 + r, w / 2 - r))
      for (const z of span(nz, -d / 2 + r, d / 2 - r)) {
        const tint = k.rng.chance(0.65) ? paints[v % 5] : k.rng.pick(paints)
        const s = plastic
          ? skin('plastic', k.rng.pick(['#28465f', '#39424a']), 0.7, 0, 0.3, 0.2)
          : skin('paint', tint, 0.62, 0.15, k.rng.range(0.55, 1))
        const spin = k.rng.range(-0.5, 0.5)
        k.within(x, j * dh, z, [0, spin, 0], () => {
          const q = r * 0.955
          if (plastic)
            k.lathe(
              s,
              0,
              0,
              0,
              [
                [0, 0.004],
                [q * 0.9, 0],
                [q, 0.03],
                [q, dh * 0.3],
                [r, dh * 0.32],
                [r, dh * 0.35],
                [q, dh * 0.37],
                [q, dh * 0.64],
                [r, dh * 0.66],
                [r, dh * 0.69],
                [q, dh * 0.71],
                [q, dh * 0.86],
                [q * 0.94, dh * 0.92],
                [q * 0.94, dh * 0.94],
                [r * 0.985, dh * 0.95],
                [r * 0.985, dh],
                [r * 0.9, dh],
                [r * 0.88, dh * 0.965],
                [0, dh * 0.965],
              ],
              { seg: 20 },
            )
          else
            k.lathe(
              s,
              0,
              0,
              0,
              [
                [r * 0.985, 0],
                [q, 0.018],
                [q, dh * 0.318],
                [r, dh * 0.332],
                [r, dh * 0.342],
                [q, dh * 0.356],
                [q, dh * 0.647],
                [r, dh * 0.661],
                [r, dh * 0.671],
                [q, dh * 0.685],
                [q, dh - 0.018],
                [r * 0.985, dh - 0.013],
                [r * 0.985, dh],
                [r * 0.95, dh],
                [r * 0.93, dh - 0.018],
                [0, dh - 0.018],
              ],
              { seg: 20 },
            )
          k.can(skins.zinc, r * 0.62, dh - 0.02, 0, 0.032, 0.014, { seg: 12 })
          k.can(skins.zinc, -r * 0.66, dh - 0.02, 0, 0.019, 0.013, { seg: 10 })
          k.box(skins.zinc, r * 0.62, dh - 0.008, 0, 0.034, 0.006, 0.008, { r: 0.001 })
          if (k.rng.chance(0.85)) k.wrap(`drum${v % 3}` as Spot, 0, dh * 0.5, 0, q, 0.32, 0.23)
          if (!plastic)
            k.wrap('rustRuns', 0, dh * 0.19, 0, q, 0.3, 0.26, k.rng.range(0, 6), { alpha: 0.85, rough: 1 })
          k.wrap('dirtRuns', 0, dh * 0.84, 0, q, 0.34, 0.24, k.rng.range(0, 6), { alpha: 0.7, rough: 0.8 })
          if (k.rng.chance(0.5))
            k.mark('oil', 0, dh - (plastic ? dh * 0.035 : 0.018), 0, r * 1.3, r * 1.3, {
              turn: [-Math.PI / 2, 0, spin * 9],
              rough: 0.25,
              alpha: 0.75,
            })
        })
      }
}

const locker: Builder = (k, w, h, d, v) => {
  const s = skin('paint', ['#5d6a67', '#6d6a58', '#44525c', '#7a7c76'][v % 4], 0.6, 0.15, 0.6)
  const n = Math.max(1, Math.round(w / 0.36)),
    dw = w / n,
    foot = 0.07,
    face = d / 2 - 0.022
  k.box(s, 0, foot, -0.011, w, h - foot, d - 0.022, { r: 0.004 })
  k.box(shade(s, 0.4), 0, 0, -0.03, w - 0.03, foot, d - 0.08, { r: 0.002 })
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i + 0.5) * dw
    const cabinets = h > 1.4 && v % 3 === 1 ? 2 : 1
    for (let c = 0; c < cabinets; c++) {
      const ph = (h - foot - 0.03) / cabinets,
        y = foot + 0.015 + c * ph
      k.box(shade(s, 0.18), x, y, face - 0.0005, dw - 0.012, ph - 0.006, 0.002, { r: 0 })
      const door = shade(s, k.rng.range(0.92, 1.08))
      k.plate(door, x, y + 0.004, face + 0.015, dw - 0.022, ph - 0.014, { r: 0.004, deep: 0.014 })
      // Stiffening swage around the panel
      k.plate(door, x, y + 0.05, face + 0.0175, dw - 0.09, ph - 0.105, { r: 0.0025 })
      const rows = ph > 1 ? [y + ph - 0.24, y + 0.13] : [y + ph - 0.2]
      for (const at of rows)
        for (let j = 0; j < 5; j++) {
          k.mark('white', x, at + j * 0.022 + 0.003, face + 0.0178, dw * 0.46, 0.007, {
            tint: '#0b0c0c',
            rough: 1,
          })
          k.plate(door, x, at + j * 0.022 + 0.006, face + 0.0215, dw * 0.48, 0.006, { r: 0.0027 })
        }
      const hx = x + dw * 0.33,
        hy = y + ph * 0.5
      k.box(skins.zinc, hx, hy - 0.05, face + 0.0165, 0.032, 0.12, 0.004, { r: 0.0015 })
      k.box(skins.dark, hx, hy, face + 0.019, 0.014, 0.05, 0.005, { r: 0.002 })
      if (k.rng.chance(0.55))
        k.can(skin('steel', '#86713d', 0.6, 0.7, 0.2), hx, hy - 0.03, face + 0.011, 0.013, 0.009, {
          seg: 8,
          turn: [Math.PI / 2, 0, 0],
        })
      for (const q of [0.12, 0.88])
        k.can(s, x - dw / 2 + 0.008, y + ph * q - 0.03, face + 0.009, 0.005, 0.06, { seg: 6 })
      k.mark('nameplate', x - dw * 0.08, y + ph - 0.075, face + 0.0195, 0.085, 0.032, {
        part: [0, 0.04, 1, 0.4],
      })
      if (k.rng.chance(0.4))
        k.mark(
          k.rng.pick(['no04', 'no17', 'no23', 'no38'] as const),
          x,
          y + ph * 0.72,
          face + 0.0195,
          0.1,
          0.09,
          { rough: 0.9 },
        )
      if (k.rng.chance(0.25))
        k.mark(
          k.rng.pick(['tag', 'volts', 'medic', 'cover1'] as const),
          x - dw * 0.16,
          y + ph * 0.6,
          face + 0.0195,
          0.07,
          0.08,
          { turn: [0, 0, k.rng.range(-0.12, 0.12)] },
        )
      k.mark('scuffs', x, y + 0.2, face + 0.0195, dw * 0.7, 0.26, { alpha: 0.8 })
      k.mark('dirtRuns', x, y + ph * 0.24, face + 0.0185, dw * 0.8, ph * 0.34, { alpha: 0.35, rough: 1 })
    }
  }
}

const shelves: Builder = (k, w, h, d, v) => {
  const post = skin('paint', ['#2f4a63', '#6a6f6d', '#4d5341'][v % 3], 0.6, 0.15, 0.85)
  const beam = skin('paint', ['#a3501d', '#6a6f6d', '#4d5341'][v % 3], 0.6, 0.15, 0.85)
  const bays = Math.max(1, Math.round(w / 1.6)),
    bw = w / bays
  const xs = span(bays + 1, -w / 2 + 0.022, w / 2 - 0.022)
  for (const x of xs) {
    for (const z of [-d / 2 + 0.022, d / 2 - 0.022]) {
      const q = Math.sign(z)
      k.box(post, x, 0, z + q * 0.02, 0.044, h, 0.004, { r: 0.0012 })
      for (const e of [-1, 1]) k.box(post, x + e * 0.02, 0, z, 0.004, h, 0.036, { r: 0.0012 })
      k.box(skins.zinc, x, 0, z, 0.044, 0.005, 0.044, { r: 0.001 })
      // Slots down the upright
      for (let y = 0.12; y < h - 0.06; y += 0.1)
        k.mark('white', x, y, z + q * 0.022, 0.009, 0.026, {
          turn: [0, q > 0 ? 0 : Math.PI, 0],
          tint: '#050505',
          rough: 1,
        })
    }
    const steps = Math.max(2, Math.round(h / 0.7))
    for (let i = 0; i < steps; i++) {
      const a = 0.1 + (i * (h - 0.2)) / steps,
        b = 0.1 + ((i + 1) * (h - 0.2)) / steps
      k.tube(
        post,
        [
          [x, i % 2 ? a : b, -d / 2 + 0.03],
          [x, i % 2 ? b : a, d / 2 - 0.03],
        ],
        0.008,
        5,
      )
    }
  }
  const levels = Math.max(2, Math.round((h - 0.1) / 0.52))
  const rise = (h - 0.12) / levels
  for (let b = 0; b < bays; b++) {
    const x = -w / 2 + (b + 0.5) * bw
    for (let j = 0; j < levels + (h > 1.2 ? 0 : 1); j++) {
      const y = 0.09 + j * rise
      for (const q of [-1, 1]) {
        k.box(beam, x, y - 0.055, q * (d / 2 - 0.02), bw - 0.046, 0.055, 0.03, { r: 0.004 })
        for (const e of [-1, 1])
          k.box(beam, x + e * (bw / 2 - 0.05), y - 0.075, q * (d / 2 - 0.004), 0.05, 0.09, 0.005, { r: 0.0015 })
      }
      const deck = v % 2 ? skins.zinc : shade(skins.ply, 0.8)
      k.box(deck, x, y, 0, bw - 0.05, 0.014, d - 0.07, { r: 0.002 })
      if (k.rng.chance(0.7))
        k.mark('ship1', x + k.rng.range(-0.3, 0.3) * bw, y - 0.028, d / 2 - 0.0045, 0.1, 0.034, {
          part: [0, 0.28, 1, 0.6],
        })
      const tall = Math.min(rise - 0.09, h - y - 0.02)
      if (tall > 0.08) stock(k, x - bw / 2 + 0.05, x + bw / 2 - 0.05, y + 0.014, -0.01, d - 0.1, tall, 0.72)
    }
  }
  if (h > 1.2)
    k.within(0, 0.35, -d / 2 + 0.012, [0, 0, 0], () => {
      for (const q of [-1, 1])
        k.tube(
          steel,
          [
            [(-q * bw) / 2.2, 0, 0],
            [(q * bw) / 2.2, h - 0.7, 0],
          ],
          0.004,
          4,
        )
    })
}

const luggage: Builder = (k, w, h, d, v) => {
  const n = Math.max(1, Math.round(w / Math.max(0.5, h * 0.75)))
  const cw = w / n
  for (let i = 0; i < n; i++)
    k.within(-w / 2 + (i + 0.5) * cw, 0, 0, [0, 0, 0], () => {
      const kind = (v + i) % 3
      const tint = k.rng.pick(['#2c3640', '#4a2f28', '#3c4138', '#5c5040', '#23262a'])
      if (kind === 0) {
        // Hard shell, upright, on wheels
        const s = skin('plastic', tint, 0.5, 0, 0.35, 0.3)
        const body = h * 0.84,
          bw = cw * 0.96,
          bd = d * 0.92
        for (const q of [-1, 1]) {
          k.box(s, 0, 0.05, q * bd * 0.252, bw, body - 0.05, bd * 0.49, { r: Math.min(0.045, bd * 0.2) })
          k.within(0, 0, 0, [0, q > 0 ? 0 : Math.PI, 0], () => {
            for (const x of span(7, -bw * 0.36, bw * 0.36))
              k.plate(s, x, 0.11, bd * 0.495 + 0.006, 0.02, body - 0.17, { r: 0.006 })
          })
        }
        k.box(skins.zinc, 0, 0.056, 0, bw * 0.99, body - 0.062, 0.014, { r: 0.03 })
        for (const x of [-1, 1])
          for (const z of [-1, 1])
            k.can(skins.rubber, x * bw * 0.38 - 0.014, 0.026, z * bd * 0.33, 0.026, 0.028, {
              seg: 10,
              turn: [0, 0, -Math.PI / 2],
            })
        for (const q of [-1, 1])
          k.box(steel, q * bw * 0.2, body - 0.02, -bd * 0.36, 0.014, h - body + 0.015, 0.012, { r: 0.003 })
        k.box(skins.black, 0, h - 0.028, -bd * 0.36, bw * 0.46, 0.028, 0.03, { r: 0.01 })
        k.handle(skins.black, 0, body - 0.001, bd * 0.1, 0.16, 0.03, 0.008, [-Math.PI / 2, 0, 0])
        k.mark('ship2', bw * 0.18, body * 0.78, bd / 2 + 0.007, 0.13, 0.05, {
          turn: [0, 0, 0.2],
          part: [0, 0, 1, 0.5],
        })
        k.mark('scuffs', 0, body * 0.45, bd / 2 + 0.007, bw * 0.8, body * 0.6, { alpha: 0.55 })
      } else if (kind === 1) {
        // Canvas holdall
        const s = skin('cloth', tint, 0.95, 0, 0, 0.24),
          web = skin('webbing', '#1f201f', 1)
        const bh = h * 0.78
        k.cushion(s, 0, 0, 0, cw * 0.97, bh, d * 0.96, { puff: 0.3, n: 7, crumple: 0.075, sag: 0.1 })
        for (const x of [-cw * 0.2, cw * 0.2]) {
          k.box(web, x, bh * 0.1, d * 0.475, 0.04, bh * 0.74, 0.006, { r: 0.002, turn: [-0.03, 0, 0] })
          k.box(web, x, bh * 0.1, -d * 0.475, 0.04, bh * 0.74, 0.006, { r: 0.002, turn: [0.03, 0, 0] })
        }
        for (const q of [-1, 1])
          k.tube(
            web,
            [
              [-cw * 0.2, bh * 0.82, q * d * 0.45],
              [-cw * 0.15, h * 0.93, q * d * 0.2],
              [0, h * 0.985, q * 0.03],
              [cw * 0.15, h * 0.93, q * d * 0.2],
              [cw * 0.2, bh * 0.82, q * d * 0.45],
            ],
            0.011,
            6,
            3,
          )
        k.box(skins.black, 0, bh * 0.92, 0, cw * 0.72, 0.012, 0.03, { r: 0.004 })
        k.box(steel, cw * 0.3, bh * 0.925, 0.01, 0.03, 0.012, 0.012, { r: 0.003 })
        k.cushion(shade(s, 0.9), 0, bh * 0.16, d * 0.43, cw * 0.32, bh * 0.45, d * 0.13, {
          puff: 0.25,
          n: 4,
          crumple: 0.03,
        })
        k.mark('tag', cw * 0.27, bh * 0.56, d * 0.482, 0.055, 0.1, { turn: [0, 0, 0.25] })
      } else {
        // Old trunk with leather straps, a smaller case on top
        const s = skin('vinyl', k.rng.pick(['#4b3324', '#363c33', '#51442e']), 0.8, 0, 0.7)
        const low = h * 0.62
        const box = (bw: number, bh: number, bd: number, y: number, turn: number) =>
          k.within(0, y, 0, [0, turn, 0], () => {
            k.box(s, 0, 0, 0, bw, bh * 0.68, bd, { r: 0.012 })
            k.box(shade(s, 1.08), 0, bh * 0.685, 0, bw, bh * 0.315, bd, { r: 0.014 })
            const tan = skin('vinyl', '#5d3d22', 0.7, 0, 0.6)
            for (const x of [-bw * 0.28, bw * 0.28]) {
              k.box(tan, x, bh * 0.05, bd / 2 + 0.002, 0.034, bh * 0.93, 0.004, { r: 0.001 })
              k.box(tan, x, bh, 0, 0.034, 0.003, bd, { r: 0.001 })
              k.box(steel, x, bh * 0.52, bd / 2 + 0.005, 0.046, 0.034, 0.005, { r: 0.002 })
            }
            for (const x of [-1, 1])
              for (const z of [-1, 1])
                for (const y2 of [0, 1])
                  k.box(
                    steel,
                    x * (bw / 2 - 0.017),
                    y2 * (bh - 0.036),
                    z * (bd / 2 - 0.017),
                    0.038,
                    0.038,
                    0.038,
                    { r: 0.005 },
                  )
            k.box(steel, 0, bh * 0.6, bd / 2 + 0.003, 0.05, 0.06, 0.006, { r: 0.002 })
            k.handle(tan, 0, bh * 0.42, bd / 2, 0.14, 0.02, 0.008)
          })
        box(cw * 0.97, low, d * 0.93, 0, 0)
        box(cw * 0.78, h - low - 0.004, d * 0.7, low + 0.002, k.rng.range(-0.12, 0.12))
      }
    })
}

const equipment: Builder = (k, w, h, d, v) => {
  const tint = ['#3a3f35', '#26292b', '#5a5640'][v % 3]
  if (v % 2 === 0) return transit(k, w, h, d, tint, v)
  // Opened field set: lid leaning back, instruments inside.
  const s = skin('plastic', tint, 0.8, 0, 0.6, 0.2)
  const base = h * 0.46,
    lid = h - base,
    bd = d * 0.8
  k.within(0, 0, (d - bd) / 2, [0, 0, 0], () => {
    k.box(s, 0, 0, 0, w, base - 0.012, bd, { r: 0.014 })
    k.box(shade(s, 0.6), 0, base - 0.02, 0, w * 0.995, 0.018, bd * 0.995, { r: 0.004 })
    k.box(skins.dark, 0, base - 0.006, 0, w * 0.92, 0.008, bd * 0.88, { r: 0.002 })
    const y = base + 0.0025
    k.mark(v % 4 === 1 ? 'panel0' : 'panel1', w * 0.16, y, bd * 0.16, w * 0.52, bd * 0.44, {
      turn: [-Math.PI / 2, 0, 0],
      rough: 0.6,
    })
    k.mark('keys', w * 0.16, y, -bd * 0.22, w * 0.52, bd * 0.26, { turn: [-Math.PI / 2, 0, 0], rough: 0.5 })
    for (const [i, z] of [-0.26, 0.02, 0.27].entries()) {
      k.can(skins.black, -w * 0.3, base, z * bd, Math.min(0.032, bd * 0.09), 0.014, { seg: 14, rim: 0.004 })
      k.can(
        i === 1 ? skin('plastic', '#a33222', 0.4) : skins.grey,
        -w * 0.3,
        base + 0.01,
        z * bd,
        Math.min(0.022, bd * 0.06),
        0.016,
        { seg: 10, rim: 0.003 },
      )
    }
    for (const x of [-w * 0.28, w * 0.28])
      k.box(steel, x, base * 0.55, bd / 2 - 0.001, 0.045, base * 0.32, 0.008, { r: 0.002 })
    k.handle(skins.black, 0, base * 0.55, bd / 2 - 0.008, Math.min(0.2, w * 0.3), 0.012, 0.007)
    k.mark('field0', -w * 0.02, base * 0.27, bd / 2, w * 0.3, w * 0.12, { rough: 1, part: [0, 0, 1, 0.8] })
    k.within(0, base, -bd / 2 + 0.01, [-0.16, 0, 0], () => {
      k.box(s, 0, 0, -0.018, w, lid * 0.985, 0.05, { r: 0.014 })
      k.box(skins.dark, 0, lid * 0.06, 0.0075, w * 0.93, lid * 0.86, 0.004, { r: 0.002 })
      const sw = Math.min(w * 0.56, lid * 1.2)
      k.box(skins.black, -w * 0.13, lid * 0.14, 0.012, sw + 0.03, sw * 0.62 + 0.03, 0.01, { r: 0.004 })
      k.mark(
        k.rng.pick(['scrMap', 'scrWave', 'scrLog'] as const),
        -w * 0.13,
        lid * 0.14 + sw * 0.31 + 0.015,
        0.0172,
        sw,
        sw * 0.62,
        { rough: 0.15, glow: 0.75 },
      )
      for (let i = 0; i < 3; i++)
        k.mark(
          (['dial0', 'dial1', 'dial2'] as const)[i],
          w * 0.36,
          lid * (0.26 + i * 0.25),
          0.0095,
          Math.min(0.1, lid * 0.23),
          Math.min(0.1, lid * 0.23),
          { rough: 0.3 },
        )
    })
  })
}

const trolley: Builder = (k, w, h, d, v) => {
  const s = skin('steel', '#a9acaa', 0.6, 0.65, 0.3)
  const r = 0.013,
    wheel = 0.055
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      k.within(x * (w / 2 - 0.045), 0, z * (d / 2 - 0.045), [0, 0, 0], () =>
        k.castor(0, 0, wheel, x > 0 ? 0 : k.rng.range(-0.25, 0.25)),
      )
  // One bent tube each end makes the legs and the push bar.
  for (const x of [-1, 1]) {
    const px = x * (w / 2 - r)
    const top = x < 0 ? h - r : h * 0.86
    k.tube(
      s,
      [
        [px, wheel * 2.1, -d / 2 + r],
        [px, top - 0.05, -d / 2 + r],
        [px, top, -d / 2 + 0.06],
        [px, top, d / 2 - 0.06],
        [px, top - 0.05, d / 2 - r],
        [px, wheel * 2.1, d / 2 - r],
      ],
      r,
      8,
      2,
    )
  }
  k.tube(
    skins.black,
    [
      [-w / 2 + r, h - r, -d / 2 + 0.09],
      [-w / 2 + r, h - r, d / 2 - 0.09],
    ],
    r * 1.25 > 0.0165 ? 0.0135 : r,
    8,
  )
  const decks = h > 0.75 ? 3 : 2
  const topY = Math.min(h * 0.8, h - 0.2)
  for (let j = 0; j < decks; j++) {
    const y = 0.16 + (j * (topY - 0.16)) / (decks - 1)
    k.box(s, 0, y, 0, w - r * 2, 0.012, d - r * 2, { r: 0.002 })
    for (const q of [-1, 1]) {
      k.box(s, 0, y, q * (d / 2 - r * 1.4), w - r * 2, 0.034, 0.004, { r: 0.0015 })
      k.box(s, q * (w / 2 - r * 2.1), y, 0, 0.004, 0.034, d - r * 3, { r: 0.0015 })
    }
    const room = j === decks - 1 ? h - y - 0.03 : (topY - 0.16) / (decks - 1) - 0.05
    if (v % 2 && j === decks - 1) {
      k.box(skin('cloth', '#5b7a72', 1), 0, y + 0.012, 0, w * 0.8, 0.004, d * 0.8, { r: 0.001 })
      for (let i = 0; i < 5; i++)
        k.box(steel, -w * 0.25 + i * 0.045, y + 0.017, k.rng.range(-0.03, 0.03), 0.007, 0.004, 0.15, {
          r: 0.001,
          turn: [0, k.rng.range(-0.2, 0.2), 0],
        })
      k.lathe(
        steel,
        w * 0.2,
        y + 0.016,
        0,
        [
          [0, 0],
          [0.05, 0],
          [0.085, 0.045],
          [0.09, 0.045],
          [0.052, -0.001],
        ],
        { seg: 16 },
      )
    } else stock(k, -w / 2 + 0.06, w / 2 - 0.06, y + 0.012, 0, d - 0.1, Math.min(room, 0.3), 0.6)
  }
}

export const stores = { pallet, crate, drums, locker, shelves, luggage, equipment, trolley } satisfies Partial<
  Record<PropKind, Builder>
>
