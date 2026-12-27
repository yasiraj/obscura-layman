/** Streets: houses with real window openings, sheds, shopfronts and what collects on roofs. */
import { Kind, mat, shaded, toned, type Kit, type Mat, type V3 } from './kit'

const rooms = ['#8f8674', '#77806f', '#8b7a66', '#6d7780', '#9a917f', '#7d6a58']
const metal = mat('flat', '#7e8486', 0.42, 0.75)
const zinc = mat('sheet', '#8d9496', 0.5, 0.5)
const dark = mat('flat', '#23272a', 0.6, 0.2)
const rubber = mat('flat', '#1b1c1c', 0.9)

export type Style = {
  wall: Mat
  base: Mat
  trim: Mat
  frame: Mat
  roof: 'flat' | 'tile' | 'slate'
  /** Window width and height, sill height, bay width and storey height */
  win: [number, number]
  sill: number
  bay: number
  storey: number
  shutter?: Mat
  /** Share of upper bays with a balcony */
  balcony?: number
  lit: number
  bars: [number, number]
}
const wall = (c: string) => mat('plaster', c, 0.92)
export const styles = {
  stucco: (c = '#c9b08a', shutter = '#4d6a5c'): Style => ({
    wall: wall(c),
    base: mat('ashlar', '#a39a8c', 0.9),
    trim: mat('plaster', '#d3cbb8', 0.85),
    frame: mat('flat', '#d8d2c4', 0.55),
    roof: 'tile',
    win: [1.15, 1.75],
    sill: 0.85,
    bay: 3,
    storey: 3.35,
    shutter: mat('sheet', shutter, 0.7),
    balcony: 0.3,
    lit: 0.45,
    bars: [2, 2],
  }),
  brick: (c = '#b9b4ae'): Style => ({
    wall: mat('brick', c, 0.92),
    base: mat('ashlar', '#8b857c', 0.9),
    trim: mat('ashlar', '#aaa294', 0.85),
    frame: mat('flat', '#3b4644', 0.5, 0.2),
    roof: 'slate',
    win: [1.7, 2.2],
    sill: 0.95,
    bay: 3.2,
    storey: 3.9,
    lit: 0.22,
    bars: [4, 4],
  }),
  office: (c = '#a5a69f'): Style => ({
    wall: mat('concrete', c, 0.85),
    base: mat('ashlar', '#7c7c78', 0.7),
    trim: mat('concrete', '#8b8d89', 0.8),
    frame: mat('flat', '#3a3f42', 0.35, 0.7),
    roof: 'flat',
    win: [2.5, 1.9],
    sill: 0.8,
    bay: 3.1,
    storey: 3.5,
    lit: 0.42,
    bars: [2, 1],
  }),
  villa: (c = '#d6c39c'): Style => ({
    wall: wall(c),
    base: mat('ashlar', '#b9ab92', 0.9),
    trim: mat('ashlar', '#cfc2a8', 0.85),
    frame: mat('flat', '#e2ddd0', 0.5),
    roof: 'tile',
    win: [1.3, 2.3],
    sill: 0.5,
    bay: 3.4,
    storey: 3.9,
    shutter: mat('sheet', '#5b6f63', 0.7),
    balcony: 0.12,
    lit: 0.1,
    bars: [2, 3],
  }),
}

/** One window in the plane z = 0: deep reveal, frame, bars, sill. `x`, `y` are its lower middle. */
export function pane(
  k: Kit,
  x: number,
  y: number,
  w: number,
  h: number,
  s: Pick<Style, 'wall' | 'trim' | 'frame' | 'bars' | 'lit'>,
  fine: number,
  deep = 0.17,
) {
  const [a, b, c, d] = [x - w / 2, x + w / 2, y, y + h]
  const side = shaded(s.wall, 0.62)
  k.quad(side, [a, c, 0], [a, c, -deep], [a, d, -deep], [a, d, 0])
  k.quad(side, [b, c, -deep], [b, c, 0], [b, d, 0], [b, d, -deep])
  k.quad(shaded(s.wall, 0.42), [a, d, -deep], [b, d, -deep], [b, d, 0], [a, d, 0])
  k.quad(s.trim, [a, c, 0], [b, c, 0], [b, c, -deep], [a, c, -deep])
  const glass = mat('flat', k.pick(rooms), 0.06, 0, Kind.glass)
  glass.seed = k.rnd()
  glass.ao = k.chance(s.lit) ? 1 : 0
  glass.rough = Math.min(1, w / 8)
  const first = k.pos.length / 3
  for (const [u, v] of [
    [-1, 0],
    [1, 0],
    [1, 1],
    [-1, 1],
  ])
    k.vertex([x + (u * w) / 2, y + v * h, -deep], [0, 0, 1], (u * w) / 2, v * h - 0.45, glass)
  k.idx.push(first, first + 1, first + 2, first, first + 2, first + 3)
  if (fine < 1) return
  const z = -deep + 0.045,
    t = 0.06
  const strip = (l: number, r: number, lo: number, hi: number) =>
    k.quad(s.frame, [l, lo, z], [r, lo, z], [r, hi, z], [l, hi, z])
  strip(a, a + t, c, d)
  strip(b - t, b, c, d)
  strip(a + t, b - t, c, c + t)
  strip(a + t, b - t, d - t, d)
  for (let i = 1; i < s.bars[0]; i++)
    strip(a + (w * i) / s.bars[0] - 0.024, a + (w * i) / s.bars[0] + 0.024, c + t, d - t)
  for (let i = 1; i < s.bars[1]; i++)
    strip(a + t, b - t, c + (h * i) / s.bars[1] - 0.02, c + (h * i) / s.bars[1] + 0.02)
  if (fine > 1) k.box(s.trim, x, y - 0.09, 0.05, w + 0.24, 0.09, 0.14, 'z')
}

/** Wall from x = a to b with a row of equal openings cut out of it. */
export function pierced(
  k: Kit,
  m: Mat,
  a: number,
  b: number,
  y0: number,
  y1: number,
  holes: number[],
  w: number,
  sill: number,
  top: number,
) {
  const low = shaded(m, 0.86)
  if (sill > y0)
    k.quad(m, [a, y0, 0], [b, y0, 0], [b, sill, 0], [a, sill, 0], y0 < 0.6 ? [0.55, 0.55, 1, 1] : undefined)
  if (y1 > top) k.quad(m, [a, top, 0], [b, top, 0], [b, y1, 0], [a, y1, 0])
  let x = a
  for (const h of [...holes, b + w / 2]) {
    const e = h - w / 2
    if (e > x + 0.01) k.quad(low, [x, sill, 0], [e, sill, 0], [e, top, 0], [x, top, 0])
    x = h + w / 2
  }
}

const railing = (k: Kit, m: Mat, a: V3, b: V3, h = 1, gap = 0.16) => {
  const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / gap))
  k.bar(m, [a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], 0.05, 0.035)
  k.bar(m, [a[0], a[1] + 0.08, a[2]], [b[0], b[1] + 0.08, b[2]], 0.03)
  const dx = (b[0] - a[0]) / n,
    dz = (b[2] - a[2]) / n,
    l = Math.hypot(dx, dz)
  for (let i = 0; i <= n; i++) {
    const x = a[0] + dx * i,
      z = a[2] + dz * i,
      e = 0.009 / l
    k.quad(
      m,
      [x - dx * e, a[1] + 0.08, z - dz * e],
      [x + dx * e, a[1] + 0.08, z + dz * e],
      [x + dx * e, a[1] + h, z + dz * e],
      [x - dx * e, a[1] + h, z - dz * e],
    )
  }
}
export { railing }

export function aircon(k: Kit, x: number, y: number, z: number, big = 1) {
  const m = mat('flat', '#c3c3ba', 0.6, 0.1)
  k.box(m, x, y, z, 0.86 * big, 0.6 * big, 0.34 * big, '')
  const f = z + 0.171 * big
  const ring: V3[] = []
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * 6.283
    ring.push([x - 0.12 * big + Math.cos(a) * 0.23 * big, y + 0.3 * big + Math.sin(a) * 0.23 * big, f])
  }
  for (let i = 1; i < 9; i++) k.tri(dark, ring[0], ring[i], ring[i + 1])
}

function shop(k: Kit, a: number, b: number, h: number, s: Style, fine: number) {
  const w = b - a,
    x = (a + b) / 2,
    open = k.chance(0.35)
  const sign = k.pick(['#2f6f73', '#8c3a2a', '#c9a13e', '#2c3f63', '#5b7b45', '#c8c2b2'])
  const glass = {
    ...s,
    lit: open ? 1 : 0.12,
    frame: mat('flat', k.pick(['#2f3a38', '#5a3a2a', '#20262c', '#8c8c84']), 0.5, 0.3),
    bars: [3, 1] as [number, number],
  }
  const top = h - 0.75,
    door = 1.05
  if (k.chance(0.28)) {
    // Rolled down for the night
    pierced(k, s.wall, a, b, 0, h, [x], w - 0.5, 0.02, top)
    const m = mat('corrugated', k.pick(['#8d9190', '#6f7d86', '#9a8f7a']), 0.6, 0.35)
    const l = a + 0.25,
      r = b - 0.25
    k.quad(m, [r, 0.02, -0.12], [r, top, -0.12], [l, top, -0.12], [l, 0.02, -0.12])
    k.quad(shaded(s.wall, 0.4), [l, top, -0.12], [r, top, -0.12], [r, top, 0], [l, top, 0])
  } else {
    const left = a + 0.2 + door + 0.12
    k.quad(s.base, [a, 0, 0], [a + 0.2, 0, 0], [a + 0.2, h, 0], [a, h, 0])
    k.quad(s.base, [b - 0.2, 0, 0], [b, 0, 0], [b, h, 0], [b - 0.2, h, 0])
    k.quad(s.base, [a + 0.2, top, 0], [b - 0.2, top, 0], [b - 0.2, h, 0], [a + 0.2, h, 0])
    k.quad(s.base, [left, 0, 0], [b - 0.2, 0, 0], [b - 0.2, 0.45, 0], [left, 0.45, 0])
    k.quad(s.base, [left - 0.12, 0, 0], [left, 0, 0], [left, top, 0], [left - 0.12, top, 0])
    pane(k, (left + b - 0.2) / 2, 0.45, b - 0.2 - left, top - 0.45, glass, fine)
    pane(k, a + 0.2 + door / 2, 0.02, door, top - 0.02, { ...glass, bars: [1, 2] }, fine, 0.35)
  }
  const face = mat('flat', sign, 0.6, 0, open ? Kind.sign : Kind.plain)
  k.box(mat('flat', sign, 0.6), x, h - 0.66, 0.05, w - 0.3, 0.5, 0.1, 'z')
  // Lettering reads as a line of strokes from across the street.
  const ink = mat('flat', k.chance(0.5) ? '#ece6d6' : '#1f2322', 0.6, 0, open ? Kind.sign : Kind.plain)
  let u = x - w * 0.24
  while (u < x + w * 0.24) {
    const g = k.range(0.09, 0.19)
    k.quad(
      ink,
      [u, h - 0.53, 0.104],
      [u + 0.035, h - 0.53, 0.104],
      [u + 0.035, h - 0.29, 0.104],
      [u, h - 0.29, 0.104],
    )
    if (k.chance(0.7)) {
      const y = h - k.pick([0.53, 0.42, 0.325])
      k.quad(
        ink,
        [u, y, 0.104],
        [u + g - 0.03, y, 0.104],
        [u + g - 0.03, y + 0.036, 0.104],
        [u, y + 0.036, 0.104],
      )
    }
    if (k.chance(0.5))
      k.quad(
        ink,
        [u + g - 0.06, h - 0.53, 0.104],
        [u + g - 0.03, h - 0.53, 0.104],
        [u + g - 0.03, h - 0.29, 0.104],
        [u + g - 0.06, h - 0.29, 0.104],
      )
    u += g + 0.035
  }
  if (open) {
    k.box(face, x, h - 0.12, 0.12, w - 0.5, 0.05, 0.06, '')
    k.lamp(x, h - 0.5, 0.9, '#ffd29a', 0.55, 8, 0)
  }
  if (k.chance(0.45)) {
    const m = mat('sheet', k.pick(['#8c4433', '#3f5e58', '#b3a27a', '#4d5a73']), 0.9)
    const l = a + 0.15,
      r = b - 0.15,
      y = h - 0.72
    k.quad(m, [l, y - 0.55, 1.25], [r, y - 0.55, 1.25], [r, y, 0.02], [l, y, 0.02])
    k.quad(m, [l, y - 0.75, 1.25], [r, y - 0.75, 1.25], [r, y - 0.55, 1.25], [l, y - 0.55, 1.25])
  }
}

export function chimney(k: Kit, m: Mat, x: number, y: number, z: number, h = 1.3) {
  k.box(m, x, y, z, 0.62, h, 0.5)
  k.box(toned(m, 0.8), x, y + h, z, 0.76, 0.1, 0.64, '')
  for (const e of [-0.14, 0.14])
    k.rod(mat('flat', '#8a4a30', 0.9), [x + e, y + h + 0.1, z], [x + e, y + h + 0.42, z], 0.085, 0.07, 7)
}

function roofStuff(k: Kit, w: number, d: number, y: number, fine: number) {
  const n = Math.round((w * d) / 70) + 1
  for (let i = 0; i < n; i++) {
    const x = k.range(-w * 0.38, w * 0.38),
      z = k.range(-d * 0.32, d * 0.32),
      pick = k.rnd()
    if (pick < 0.3) {
      k.box(zinc, x, y + 0.25, z, k.range(1.4, 2.8), k.range(1, 1.7), k.range(1.2, 2), '')
      k.rod(metal, [x + 0.4, y, z + 0.9], [x + 0.4, y + 0.9, z + 0.9], 0.16, 0.16, 7)
    } else if (pick < 0.5)
      k.rod(mat('sheet', '#9a9c96', 0.6, 0.4), [x, y, z], [x, y + 1.5, z], 0.65, 0.65, 12, true)
    else if (pick < 0.75 && fine) aircon(k, x, y + 0.2, z, 1.2)
    else if (fine) {
      k.rod(metal, [x, y, z], [x, y + 2.6, z], 0.025, 0.02, 4)
      for (let j = 0; j < 5; j++)
        k.bar(
          metal,
          [x - 0.4 + j * 0.03, y + 1.9 + j * 0.14, z],
          [x + 0.4 - j * 0.03, y + 1.9 + j * 0.14, z],
          0.018,
        )
    }
  }
  k.box(mat('plaster', '#9b968a', 0.9), k.range(-w * 0.25, w * 0.25), y, k.range(-d * 0.2, 0), 2.6, 2.3, 3)
}

/** Pitched roof on the four sides, with eaves; ridge along x. `gable` keeps the ends upright. */
export function pitched(
  k: Kit,
  m: Mat,
  wallMat: Mat,
  w: number,
  d: number,
  y: number,
  rise: number,
  over = 0.45,
  gable = false,
) {
  const a = w / 2 + (gable ? 0.25 : over),
    b = d / 2 + over,
    e = y - ((rise * over) / (d / 2)) * 0.6,
    r = gable ? a : Math.max(0.2, w / 2 - d / 2),
    t = y + rise
  k.quad(m, [-a, e, b], [a, e, b], [r, t, 0], [-r, t, 0])
  k.quad(m, [a, e, -b], [-a, e, -b], [-r, t, 0], [r, t, 0])
  const under = toned(shaded(wallMat, 0.45), 0.7)
  if (gable)
    for (const s of [1, -1]) {
      const x = (w / 2) * s
      k.tri(wallMat, [x, y, (d / 2) * s], [x, y, (-d / 2) * s], [x, t - 0.05, 0])
    }
  else {
    k.quad(m, [a, e, b], [a, e, -b], [r, t, 0], [r, t, 0])
    k.quad(m, [-a, e, -b], [-a, e, b], [-r, t, 0], [-r, t, 0])
  }
  // Soffit, gutter and ridge
  k.quad(under, [-a, e - 0.02, d / 2], [a, e - 0.02, d / 2], [a, e - 0.02, b], [-a, e - 0.02, b])
  k.rod(zinc, [-a, e - 0.03, b + 0.06], [a, e - 0.03, b + 0.06], 0.07, 0.07, 5)
  k.rod(toned(m, 0.85), [-r, t, 0], [r, t, 0], 0.11, 0.11, 6)
}

export type House = {
  w: number
  d: number
  floors: number
  style: Style
  /** What meets the pavement */
  ground?: 'shop' | 'plain'
  roof?: Style['roof']
}

/** Front looks along +z; the front middle stands on the origin and the house reaches back from it. */
export function house(k: Kit, x: number, z: number, yaw: number, o: House) {
  k.at(x, 0, z, yaw, () => {
    const s = o.style,
      gap = k.gap(0, 0),
      fine = gap < 30 ? 2 : gap < 62 ? 1 : 0
    const gh = o.ground === 'shop' ? 4 : s.storey,
      H = gh + s.storey * (o.floors - 1)
    k.at(0, 0, -o.d / 2, 0, () => k.foot(o.w, o.d))
    if (gap > 88) {
      // Blocks at the edge of sight
      const m = {
        ...s.wall,
        kind: Kind.facade,
        layer: 'flat' as const,
        ao: Math.min(1, s.lit * 2),
        seed: k.rnd(),
      }
      k.box(m, 0, 0, -o.d / 2, o.w, H, o.d)
    } else
      for (let side = 0; side < 4; side++) {
        const across = side % 2 ? o.d : o.w,
          half = side % 2 ? o.w / 2 : o.d / 2
        k.at(0, 0, -o.d / 2, (side * Math.PI) / 2, () =>
          k.at(0, 0, half, 0, () => {
            const [cx, , cz] = k.world(0, 0, 0),
              [nx, , nz] = k.turn([0, 0, 1])
            const seen = nx * (k.width / 2 - cx) + nz * (k.depth / 2 - cz) > -across * 0.15
            const a = -across / 2,
              b = across / 2
            if (!seen) return k.quad(s.wall, [a, 0, 0], [b, 0, 0], [b, H, 0], [a, H, 0])
            const n = Math.max(1, Math.floor((across - 0.6) / s.bay)),
              step = across / n
            const mids = Array.from({ length: n }, (_, i) => a + step * (i + 0.5))
            const blind = side > 0 && k.chance(0.35)
            for (let f = 0; f < o.floors; f++) {
              const y = f ? gh + (f - 1) * s.storey : 0,
                h = f ? s.storey : gh
              if (!f && side === 0 && o.ground === 'shop') {
                const m = Math.max(1, Math.round(across / 5))
                for (let i = 0; i < m; i++)
                  shop(k, a + (across * i) / m, a + (across * (i + 1)) / m, h, s, fine)
                continue
              }
              if (blind) {
                k.quad(s.wall, [a, y, 0], [b, y, 0], [b, y + h, 0], [a, y + h, 0])
                continue
              }
              const wide = Math.min(s.win[0], step - 0.4)
              const lift = f ? s.sill : Math.max(s.sill, 1)
              const holes = mids.slice()
              let door = -1
              if (!f && side === 0) door = holes.splice(n >> 1, 1)[0]
              const base = f ? s.wall : s.base
              const top = y + lift + Math.min(s.win[1], h - lift - 0.45)
              if (door !== -1 || !holes.length) {
                const l = door - wide / 2,
                  r = door + wide / 2
                pierced(
                  k,
                  base,
                  a,
                  l,
                  y,
                  y + h,
                  holes.filter((v) => v < l),
                  wide,
                  y + lift,
                  top,
                )
                pierced(
                  k,
                  base,
                  r,
                  b,
                  y,
                  y + h,
                  holes.filter((v) => v > r),
                  wide,
                  y + lift,
                  top,
                )
                k.quad(base, [l, 2.5, 0], [r, 2.5, 0], [r, y + h, 0], [l, y + h, 0])
                const leaf = mat('boards', k.pick(['#8a7a64', '#6f8378', '#5d6a78', '#a06a50']), 0.7)
                k.quad(leaf, [r, 0, -0.2], [r, 2.5, -0.2], [l, 2.5, -0.2], [l, 0, -0.2])
                k.quad(shaded(base, 0.4), [l, 2.5, -0.2], [r, 2.5, -0.2], [r, 2.5, 0], [l, 2.5, 0])
                k.quad(shaded(base, 0.6), [l, 0, 0], [l, 0, -0.2], [l, 2.5, -0.2], [l, 2.5, 0])
                k.quad(shaded(base, 0.6), [r, 0, -0.2], [r, 0, 0], [r, 2.5, 0], [r, 2.5, -0.2])
                if (fine > 1) {
                  k.box(s.trim, door, 2.55, 0.12, wide + 0.5, 0.14, 0.24, 'z')
                  k.box(s.base, door, 0, 0.2, wide + 0.5, 0.14, 0.4)
                  const lampy = mat('flat', '#ffcf94', 0.5, 0, Kind.lamp)
                  k.box(lampy, door + wide / 2 + 0.35, 2.1, 0.1, 0.13, 0.22, 0.13, '')
                  k.lamp(door + wide / 2 + 0.35, 2.2, 0.3, '#ffc27c', 0.4, 8, 0.32)
                }
              } else pierced(k, base, a, b, y, y + h, holes, wide, y + lift, top)
              for (const m of holes) {
                pane(k, m, y + lift, wide, top - y - lift, s, fine)
                if (f && s.shutter && fine)
                  for (const e of [-1, 1]) {
                    const u = m + e * (wide / 2 + wide * 0.26)
                    k.box(s.shutter, u, y + lift, 0.03, wide * 0.5, top - y - lift, 0.05, 'yz')
                  }
                if (f && fine > 1 && k.chance(s.balcony ?? 0)) {
                  const q = wide + 0.9,
                    by = y + 0.02
                  k.box(s.trim, m, by - 0.14, 0.5, q, 0.14, 1, 'z')
                  const iron = mat('flat', '#262b2c', 0.5, 0.6)
                  railing(k, iron, [m - q / 2 + 0.04, by, 0.96], [m + q / 2 - 0.04, by, 0.96])
                  for (const e of [-1, 1])
                    railing(k, iron, [m + e * (q / 2 - 0.04), by, 0], [m + e * (q / 2 - 0.04), by, 0.96])
                } else if (f && fine > 1 && k.chance(0.12)) aircon(k, m + wide / 2 + 0.75, y + 0.35, 0.2)
              }
            }
            if (fine) {
              k.box(s.trim, 0, gh - 0.1, 0.05, across + 0.1, 0.2, 0.1, 'z')
              if (o.roof !== 'tile') k.box(s.trim, 0, H - 0.18, 0.12, across + 0.24, 0.3, 0.24, 'z')
              if (fine > 1) k.rod(zinc, [a + 0.2, 0, 0.09], [a + 0.2, H - 0.1, 0.09], 0.055, 0.055, 6)
            }
          }),
        )
      }
    k.at(0, 0, -o.d / 2, 0, () => {
      const roof = o.roof ?? s.roof
      if (gap > 88 || roof === 'flat') {
        k.box(mat('felt', '#8c8a84', 0.95), 0, H - 0.02, 0, o.w - 0.2, 0.02, o.d - 0.2)
        if (gap <= 88) {
          for (const [px, pz, w, d] of [
            [0, o.d / 2 - 0.1, o.w, 0.2],
            [0, -o.d / 2 + 0.1, o.w, 0.2],
            [o.w / 2 - 0.1, 0, 0.2, o.d],
            [-o.w / 2 + 0.1, 0, 0.2, o.d],
          ])
            k.box(s.wall, px, H, pz, w, 0.85, d)
          roofStuff(k, o.w, o.d, H, fine)
        }
      } else {
        const m = roof === 'tile' ? mat('tiles', '#b0a598', 0.9) : mat('shingle', '#5d646a', 0.75)
        const long = o.w >= o.d
        k.at(0, 0, 0, long ? 0 : Math.PI / 2, () =>
          pitched(
            k,
            m,
            s.wall,
            long ? o.w : o.d,
            long ? o.d : o.w,
            H,
            Math.min(o.w, o.d) * (roof === 'tile' ? 0.19 : 0.34),
          ),
        )
        if (fine) chimney(k, s.wall, o.w * 0.28, H + 0.4, -o.d * 0.12, 1.6)
      }
    })
  })
}

/** A terrace of different houses along x, fronts on the line z = 0. */
export function terrace(
  k: Kit,
  from: number,
  to: number,
  make: (i: number) => { style: Style; floors: number; ground?: House['ground']; roof?: Style['roof'] },
  depth = 11,
  widths: [number, number] = [8, 14],
) {
  let x = from,
    i = 0
  while (x < to - 3) {
    let w = k.range(...widths)
    if (to - x - w < widths[0]) w = to - x
    house(k, x + w / 2, k.range(-0.25, 0.1), 0, { w, d: depth, ...make(i++) })
    x += w
  }
}

export type Shed = {
  w: number
  d: number
  h: number
  skin: Mat
  roof?: 'gable' | 'saw' | 'arch'
  doors?: number
  lit?: number
}
/** Works, depots and warehouses. Front along +z, front middle at the origin. */
export function shed(k: Kit, x: number, z: number, yaw: number, o: Shed) {
  k.at(x, 0, z, yaw, () => {
    const { w, d, h, skin } = o
    const fine = k.gap() < 40
    const plinth = mat('concrete', '#8f8f89', 0.9),
      trim = toned(skin, 0.6),
      top = mat(skin.layer === 'brick' ? 'shingle' : 'corrugated', '#74797a', 0.7, 0.2)
    k.at(0, 0, -d / 2, 0, () => k.foot(w, d))
    const n = o.doors ?? Math.max(1, Math.round(w / 9)),
      step = w / n,
      dw = Math.min(4.4, step - 2),
      dh = Math.min(4.6, h - 1.2)
    pierced(
      k,
      skin,
      -w / 2,
      w / 2,
      0,
      h,
      Array.from({ length: n }, (_, i) => -w / 2 + step * (i + 0.5)),
      dw,
      0.01,
      dh,
    )
    for (let i = 0; i < n; i++) {
      const c = -w / 2 + step * (i + 0.5),
        a = c - dw / 2,
        b = c + dw / 2,
        open = k.chance(0.25)
      const roll = mat('corrugated', k.pick(['#9aa2a4', '#7f8c94', '#a59a80', '#6d8079']), 0.6, 0.3)
      const low = open ? dh * 0.62 : 0
      // Slats lie flat, so the picture is turned.
      k.quad(roll, [b, low, -0.22], [b, dh, -0.22], [a, dh, -0.22], [a, low, -0.22])
      k.quad(shaded(skin, 0.35), [a, dh, -0.22], [b, dh, -0.22], [b, dh, 0], [a, dh, 0])
      for (const e of [a, b]) k.box(trim, e, 0, 0.04, 0.22, dh + 0.15, 0.12, 'z')
      if (open) {
        const inside = mat('flat', '#8b7a5c', 0.1, 0, Kind.glass)
        inside.ao = 1
        inside.seed = 0.55
        k.quad(mat('concrete', '#4b4a45', 0.9), [a, 0, -3], [b, 0, -3], [b, low, -3], [a, low, -3])
        k.quad(mat('concrete', '#6b6a62', 0.9), [a, 0.02, 0], [b, 0.02, 0], [b, 0.02, -3], [a, 0.02, -3])
        k.quad(shaded(skin, 0.4), [a, 0, 0], [a, 0, -3], [a, low, -3], [a, low, 0])
        k.quad(shaded(skin, 0.4), [b, 0, -3], [b, 0, 0], [b, low, 0], [b, low, -3])
        k.lamp(c, low - 0.3, -1.5, '#ffd8a0', 0.9, 12, 0)
      }
      k.box(plinth, c - dw / 2 - 0.5, 0, 0.45, 0.24, 1, 0.24)
      if (fine) {
        k.bar(metal, [c, dh + 0.7, 0], [c, dh + 0.85, 0.7], 0.05)
        k.box(mat('flat', '#ffd9a4', 0.4, 0, Kind.lamp), c, dh + 0.74, 0.7, 0.42, 0.06, 0.24, '')
        k.lamp(c, dh + 0.6, 0.8, '#ffc88a', 1, 15, 0.6)
      }
    }
    k.quad(skin, [w / 2, 0, 0], [w / 2, 0, -d], [w / 2, h, -d], [w / 2, h, 0])
    k.quad(skin, [-w / 2, 0, -d], [-w / 2, 0, 0], [-w / 2, h, 0], [-w / 2, h, -d])
    k.quad(skin, [w / 2, 0, -d], [-w / 2, 0, -d], [-w / 2, h, -d], [w / 2, h, -d])
    const s = {
      wall: skin,
      trim: plinth,
      frame: mat('flat', '#39413f', 0.5, 0.4),
      bars: [6, 2] as [number, number],
      lit: o.lit ?? 0.3,
    }
    if (h > 6.4) {
      // Clerestory set just proud of the skin
      for (let i = 0; i < n; i++)
        k.at(-w / 2 + step * (i + 0.5), 0, 0.2, 0, () =>
          pane(k, 0, h - 1.35, Math.min(step - 1.2, 6), 0.95, s, fine ? 1 : 0, 0.16),
        )
    }
    k.at(0, 0, -d / 2, 0, () => {
      if (o.roof === 'saw') {
        const m = Math.max(2, Math.round(w / 6.5)),
          q = w / m
        for (let i = 0; i < m; i++) {
          const a = -w / 2 + q * i,
            b = a + q
          k.quad(top, [a, h, d / 2], [b, h + 2.6, d / 2], [b, h + 2.6, -d / 2], [a, h, -d / 2])
          k.tri(skin, [a, h, d / 2], [b, h, d / 2], [b, h + 2.6, d / 2])
          k.tri(skin, [b, h, -d / 2], [a, h, -d / 2], [b, h + 2.6, -d / 2])
          const g = mat('flat', '#7d8a8c', 0.2, 0, Kind.facade)
          g.ao = 0.6
          k.quad(g, [b, h, d / 2], [b, h, -d / 2], [b, h + 2.6, -d / 2], [b, h + 2.6, d / 2])
          k.box(trim, b, h + 2.55, 0, 0.18, 0.14, d + 0.2, '')
        }
      } else if (o.roof === 'arch') {
        const rows: V3[][] = []
        for (let i = 0; i <= 12; i++) {
          const a = Math.PI * (1 - i / 12)
          rows.push([
            [(Math.cos(a) * w) / 2, h + Math.sin(a) * w * 0.2, d / 2 + 0.3],
            [(Math.cos(a) * w) / 2, h + Math.sin(a) * w * 0.2, -d / 2 - 0.3],
          ])
          if (i)
            k.tri(
              skin,
              [0, h, d / 2],
              [rows[i][0][0], rows[i][0][1], d / 2],
              [rows[i - 1][0][0], rows[i - 1][0][1], d / 2],
            )
        }
        k.skin(top, rows, true)
      } else {
        k.at(0, 0, 0, Math.PI / 2, () => pitched(k, top, skin, d, w, h, Math.min(3.4, w * 0.14), 0.3, true))
        if (fine)
          for (let i = 0; i < 3; i++) {
            const c = -d / 3 + (i * d) / 3
            k.rod(
              zinc,
              [0, h + Math.min(3.4, w * 0.14) - 0.1, c],
              [0, h + Math.min(3.4, w * 0.14) + 0.6, c],
              0.35,
              0.35,
              10,
            )
            k.rod(
              zinc,
              [0, h + Math.min(3.4, w * 0.14) + 0.6, c],
              [0, h + Math.min(3.4, w * 0.14) + 0.85, c],
              0.52,
              0.1,
              10,
            )
          }
      }
    })
    for (const e of [-1, 1])
      k.rod(zinc, [(w / 2 - 0.3) * e, 0, 0.12], [(w / 2 - 0.3) * e, h, 0.12], 0.08, 0.08, 6)
    k.rod(zinc, [-w / 2, h + 0.02, 0.12], [w / 2, h + 0.02, 0.12], 0.09, 0.09, 6)
  })
}

export function stack(k: Kit, x: number, z: number, h: number, r = 1.5, m = mat('brick', '#b8b0a6', 0.9)) {
  k.at(x, 0, z, 0, () => {
    k.foot(r * 2.4, r * 2.4)
    k.box(m, 0, 0, 0, r * 2.7, h * 0.12, r * 2.7)
    k.rod(m, [0, h * 0.12, 0], [0, h, 0], r, r * 0.62, 16)
    for (const t of [0.9, 0.97])
      k.rod(toned(m, 0.75), [0, h * t, 0], [0, h * t + 0.5, 0], r * 0.74, r * 0.74, 16, true)
    k.bar(metal, [0, 1, r + 0.1], [0, h, r * 0.62 + 0.1], 0.35, 0.05)
    k.box(mat('flat', '#ff3420', 0.5, 0, Kind.beacon), 0, h + 0.4, 0, 0.3, 0.35, 0.3, '')
  })
}
export const stuff = { metal, zinc, dark, rubber }
