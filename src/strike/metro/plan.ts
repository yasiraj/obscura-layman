/** The layouts of the ten cities as plain numbers: land, water, streets, bridges, lots, parks and trees. */
import * as T from 'three'
import { clamp, lerp, random, smooth } from '../util'
import type { CityId, CitySpec } from './atlas'
import type { City, Paths } from '../contract'
import type { Lot, MetroPlan, Point } from './atlas'
import { clearance } from './clearance'

/** Terrain grid spacing and occupancy grid spacing, metres. */
export const CELL = 16
export const FINE = 4
/** Road surface above the ground grid. */
export const LIFT = 0.12
export const PAVING = 0.075
export const roadLift = (k: number) => 0.122 + (k % 5) * 0.0035
export const HALF = { street: 6.5, avenue: 9 } as const
/** Buildings per city, as a share of each city's own target. */
const DENSE = 1.45
/** Half side of the ring road around the signature plaza. */
export const RING = 92
export const Occ = { road: 1, water: 2, reserved: 4, lot: 8, lane: 16 } as const
export const Species = { broad: 0, pine: 1, palm: 2, cypress: 3, blossom: 4, scrub: 5 } as const

export type Zone = 'core' | 'mid' | 'old' | 'home' | 'factory'
export type Edge = { a: number; b: number; half: number; bridge: number }
export type Bridge = {
  ax: number
  az: number
  bx: number
  bz: number
  ay: number
  by: number
  rise: number
  half: number
  length: number
}
export type Park = {
  x: number
  z: number
  rx: number
  rz: number
  angle: number
  kind: 'park' | 'mall' | 'grove'
}
export type Yard = { x: number; z: number; w: number; d: number; angle: number }
export type Palette = {
  soil: string
  grass: string
  paving: string
  beach: string
  rock: string
  peak: string
  asphalt: string
  walk: string
  trees: string[]
}
export type Layout = MetroPlan & {
  extent: number
  palette: Palette
  /** Terrain grid: `n` cells per side, heights and signed distance to water at the corners. */
  grid: { n: number; y: Float32Array; d: Float32Array; urban: Uint8Array }
  /** Occupancy bits, `m` cells per side. */
  occ: { m: number; bits: Uint8Array }
  edges: Edge[]
  bridges: Bridge[]
  parks: Park[]
  yards: Yard[]
  /** x, y, z, scale, species, tint */
  trees: Float32Array
  /** Parked cars with their ground height */
  parked: City['parked']
  /** Zebra crossings of each street, metres from its `a` node */
  zebras: number[][]
  /** Road node of a dead end with a turning circle, and its radius */
  turning: Map<number, number>
  water(x: number, z: number): number
  /** Terrain without bridge decks */
  ground(x: number, z: number): number
  /** Terrain or bridge deck, without the road's own thickness */
  surface(x: number, z: number): number
}

// ---- little helpers
const hash = (i: number, j: number, s: number) => {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 2246822519)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
export function noise(x: number, z: number, s = 1) {
  const i = Math.floor(x),
    j = Math.floor(z),
    fx = x - i,
    fz = z - j,
    u = fx * fx * (3 - 2 * fx),
    v = fz * fz * (3 - 2 * fz)
  return lerp(lerp(hash(i, j, s), hash(i + 1, j, s), u), lerp(hash(i, j + 1, s), hash(i + 1, j + 1, s), u), v)
}
const fbm = (x: number, z: number, s = 1) =>
  noise(x, z, s) * 0.6 + noise(x * 2.3, z * 2.3, s + 7) * 0.28 + noise(x * 5.1, z * 5.1, s + 13) * 0.12
/** Signed distance outside an ellipse (positive outside), good enough near the rim. */
function ellipse(x: number, z: number, cx: number, cz: number, rx: number, rz: number, a = 0) {
  const c = Math.cos(a),
    s = Math.sin(a),
    dx = (x - cx) * c + (z - cz) * s,
    dz = (z - cz) * c - (x - cx) * s
  const k = Math.hypot(dx / rx, dz / rz)
  return (k - 1) * Math.min(rx, rz)
}
/** Signed distance outside a box. */
function box(x: number, z: number, cx: number, cz: number, hw: number, hd: number) {
  const dx = Math.abs(x - cx) - hw,
    dz = Math.abs(z - cz) - hd
  return dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz)
}

// ---- city definitions
type Line = [number, number][]
type District = {
  zone: Zone
  has(x: number, z: number): boolean
  lines(): Line[]
}
type Def = {
  target: number
  /** Metres from water, positive on land */
  water(x: number, z: number): number
  /** A dry channel that streets bridge, same sign */
  gap?(x: number, z: number): number
  /** Distance inland at which a bridge meets the ground */
  landing?: number
  /** Land height, metres above the sea */
  relief(x: number, z: number, d: number): number
  plaza: [number, number]
  avenues: Line[]
  districts: District[]
  parks: Park[]
  yards?: Yard[]
  /** Towers rise near this point */
  core: { x: number; z: number; r: number; tower: number; tall: number }
  places: Record<keyof City['places'], [number, number]>
  trees: {
    street: number[]
    park: number[]
    /** Share of free urban ground that gets a tree */
    courtyard: number
    forest: number[]
    density(x: number, z: number, y: number, d: number): number
  }
  palette: Palette
}

/** Straight line resampled every `step` metres. */
const seg = (ax: number, az: number, bx: number, bz: number, step = 40): Line => {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step))
  return Array.from({ length: n + 1 }, (_, i) => [lerp(ax, bx, i / n), lerp(az, bz, i / n)])
}
const curve = (f: (t: number) => [number, number], n: number): Line =>
  Array.from({ length: n + 1 }, (_, i) => f(i / n))
const through = (...p: [number, number][]): Line =>
  p.slice(1).flatMap((q, i) => seg(p[i][0], p[i][1], q[0], q[1]).slice(i ? 1 : 0))

/** A rectangular grid of streets, optionally turned and bent. */
function grid(
  zone: Zone,
  cx: number,
  cz: number,
  hw: number,
  hd: number,
  o: { angle?: number; sx?: number; sz?: number; warp?: number; wave?: number } = {},
): District {
  const { angle = 0, sx = 110, sz = 90, warp = 0, wave = 320 } = o
  const c = Math.cos(angle),
    s = Math.sin(angle)
  const at = (u: number, v: number): [number, number] => {
    const uu = u + warp * Math.sin(v / wave + cx),
      vv = v + warp * Math.sin(u / (wave * 0.8) + cz)
    return [cx + uu * c - vv * s, cz + uu * s + vv * c]
  }
  return {
    zone,
    has: (x, z) => {
      const dx = x - cx,
        dz = z - cz
      return Math.abs(dx * c + dz * s) < hw + 8 && Math.abs(dz * c - dx * s) < hd + 8
    },
    lines() {
      const out: Line[] = []
      const nx = Math.floor((hw * 2) / sx),
        nz = Math.floor((hd * 2) / sz),
        x0 = -(nx * sx) / 2,
        z0 = -(nz * sz) / 2
      for (let i = 0; i <= nx; i++)
        out.push(curve((t) => at(x0 + i * sx, z0 + nz * sz * t), Math.ceil((nz * sz) / 40)))
      for (let j = 0; j <= nz; j++)
        out.push(curve((t) => at(x0 + nx * sx * t, z0 + j * sz), Math.ceil((nx * sx) / 40)))
      return out
    },
  }
}
/** Rings and spokes around a centre, optionally squashed into an ellipse. */
function polar(
  zone: Zone,
  cx: number,
  cz: number,
  r0: number,
  r1: number,
  o: { a0?: number; a1?: number; dr?: number; da?: number; sx?: number; sz?: number; wobble?: number } = {},
): District {
  const { a0 = 0, a1 = 360, dr = 100, da = 15, sx = 1, sz = 1, wobble = 0 } = o
  const R = (deg: number) => (deg * Math.PI) / 180
  const at = (r: number, a: number): [number, number] => {
    const k = r + wobble * Math.sin(a * 5 + r / 140)
    return [cx + Math.cos(a) * k * sx, cz + Math.sin(a) * k * sz]
  }
  const span = R(a1 - a0)
  return {
    zone,
    has: (x, z) => {
      const dx = (x - cx) / sx,
        dz = (z - cz) / sz,
        r = Math.hypot(dx, dz)
      if (r < r0 - 8 || r > r1 + 8) return false
      let a = (Math.atan2(dz, dx) * 180) / Math.PI
      while (a < a0) a += 360
      return a <= a1 + 0.5
    },
    lines() {
      const out: Line[] = []
      const rings = Math.max(1, Math.round((r1 - r0) / dr))
      for (let i = 0; i <= rings; i++) {
        const r = lerp(r0, r1, i / rings)
        out.push(
          curve((t) => at(r, R(a0) + span * t), Math.max(8, Math.ceil((span * r * Math.max(sx, sz)) / 38))),
        )
      }
      const spokes = Math.max(1, Math.round((a1 - a0) / da))
      for (let i = 0; i < spokes + (a1 - a0 < 360 ? 1 : 0); i++)
        out.push(curve((t) => at(lerp(r0, r1, t), R(a0) + (span * i) / spokes), Math.ceil((r1 - r0) / 38)))
      return out
    },
  }
}
const park = (x: number, z: number, rx: number, rz: number, angle = 0, kind: Park['kind'] = 'park'): Park => ({
  x,
  z,
  rx,
  rz,
  angle,
  kind,
})
const P = (
  soil: string,
  grass: string,
  paving: string,
  o: Partial<Palette> & { trees: string[] },
): Palette => ({
  soil,
  grass,
  paving,
  beach: '#cdb98d',
  rock: '#77716a',
  peak: '#c9ccce',
  asphalt: '#46484c',
  walk: '#a7a39a',
  ...o,
})

const caldera: Def = (() => {
  const bay = { x: 100, z: 850 }
  return {
    target: 3900,
    water: (x, z) =>
      Math.min(
        Math.hypot(x - bay.x, z - bay.z) - 930 - 40 * Math.sin(x / 170),
        1500 - z + 120 * Math.sin(x / 390) + 70 * fbm(x / 260, z / 260, 3),
      ),
    relief(x, z, d) {
      const v = Math.hypot(x - 1750, z + 1750)
      const cone = 420 * Math.pow(clamp(1 - v / 1150), 1.7) - 130 * smooth(170, 0, v)
      return (
        2.4 +
        Math.min(d, 900) * 0.018 +
        cone * smooth(1200, 850, v) +
        18 * fbm(x / 500, z / 500, 2) * smooth(250, 700, d)
      )
    },
    plaza: [100, -240],
    avenues: [
      curve((t) => {
        const a = (lerp(132, 408, t) * Math.PI) / 180
        return [bay.x + Math.cos(a) * 1015, bay.z + Math.sin(a) * 1015]
      }, 120),
      curve((t) => {
        const a = (lerp(150, 390, t) * Math.PI) / 180
        return [bay.x + Math.cos(a) * 1350, bay.z + Math.sin(a) * 1350]
      }, 120),
      through([100, -332], [100, -700], [-150, -1150], [-150, -1600]),
      through([-1500, 100], [-1000, -450], [-92, -240]),
      through([1700, 250], [1150, -350], [192, -240]),
    ],
    districts: [
      polar('mid', bay.x, bay.z, 1015, 1350, { a0: 150, a1: 390, dr: 80, da: 7.2 }),
      polar('old', bay.x, bay.z, 1350, 1800, { a0: 158, a1: 382, dr: 90, da: 5.6 }),
      grid('home', -350, -1250, 650, 300, { angle: -0.15, sx: 100, sz: 85, warp: 30 }),
      grid('home', 1420, 900, 420, 500, { angle: 0.3, sx: 95, sz: 85, warp: 22 }),
      grid('home', -1350, 900, 420, 520, { angle: -0.35, sx: 95, sz: 85, warp: 22 }),
    ],
    parks: [
      park(-620, -80, 150, 100, -0.5),
      park(900, 20, 160, 90, 0.55),
      park(100, -590, 100, 80),
      park(1230, -1150, 260, 200, 0.4, 'grove'),
    ],
    core: { x: 100, z: -360, r: 520, tower: 0.07, tall: 110 },
    places: {
      square: [100, -148],
      market: [-500, -450],
      workshop: [900, -650],
      safehouse: [-700, -1150],
      pier: [-800, 260],
      terminal: [1250, 600],
      base: [-1350, 1050],
    },
    trees: {
      courtyard: 0.5,
      street: [Species.palm],
      park: [Species.palm, Species.broad, Species.palm, Species.blossom],
      forest: [Species.broad, Species.scrub],
      density: (x, z, y, d) => (y < 190 && d > 200 ? 0.45 * smooth(0.42, 0.7, fbm(x / 230, z / 230, 4)) : 0),
    },
    palette: P('#8f7a62', '#5f7b3c', '#b9ab97', {
      beach: '#4d4640',
      rock: '#4a4240',
      peak: '#6b4a3e',
      walk: '#b8aa95',
      trees: ['#4f7a35', '#2f5a33', '#4b8a3c', '#375e36', '#d8788a', '#77803f'],
    }),
  }
})()

const narrows: Def = (() => {
  const c = (z: number) => 220 * Math.sin(z / 800) + 90 * Math.sin(z / 330)
  const hw = (z: number) => 185 + 55 * Math.sin(z / 500 + 1) + 260 * smooth(1500, 2400, z)
  const along = (side: number, off: number, z0: number, z1: number) =>
    curve(
      (t) => {
        const z = lerp(z0, z1, t)
        return [c(z) + side * (hw(z) + off), z]
      },
      Math.ceil((z1 - z0) / 38),
    )
  const bank = (side: number): District => ({
    zone: 'mid',
    has: (x, z) => {
      const off = side * (x - c(z)) - hw(z)
      return off > 30 && off < 520 && Math.abs(z) < 1800
    },
    lines() {
      const out = [50, 150, 250, 350, 460].map((o) => along(side, o, -1800, 1800))
      for (let z = -1750; z <= 1750; z += 105)
        out.push(seg(c(z) + side * (hw(z) + 50), z, c(z) + side * (hw(z) + 470), z + side * 30))
      return out
    },
  })
  return {
    target: 2700,
    water: (x, z) =>
      Math.min(
        Math.abs(x - c(z)) - hw(z),
        Math.max(Math.abs(z - 700 - (x + 700) * 0.15) - 60, x - c(z) + 100, -820 - x),
      ),
    landing: 30,
    relief(x, z, d) {
      const off = Math.abs(x - c(z)) - hw(z)
      const up = smooth(520, 1500, off + 90 * (fbm(x / 420, z / 420, 5) - 0.5))
      return 3 + Math.min(d, 450) * 0.015 + up * Math.max(60, 250 + 520 * (fbm(x / 560, z / 560, 6) - 0.5))
    },
    plaza: [c(100) + hw(100) + 215, 100],
    avenues: [
      along(1, 50, -2300, 2000),
      along(-1, 50, -2300, 2000),
      ...[-1200, -250, 980].map((z) =>
        through(
          [c(z) - hw(z) - 460, z],
          [c(z) - hw(z) - 50, z],
          [c(z) + hw(z) + 50, z],
          [c(z) + hw(z) + 460, z],
        ),
      ),
      along(1, 350, -1800, 1800),
      along(-1, 350, -1800, 1800),
    ],
    districts: [bank(1), bank(-1)],
    parks: [
      park(c(-700) + hw(-700) + 200, -700, 90, 150),
      park(c(600) - hw(600) - 210, 500, 100, 130),
      park(c(1450) + hw(1450) + 260, 1450, 140, 110),
    ],
    core: { x: c(100) + 400, z: 100, r: 480, tower: 0.05, tall: 100 },
    places: {
      square: [c(100) + hw(100) + 215, 192],
      market: [c(-500) - 300, -500],
      workshop: [c(-1500) + 500, -1500],
      safehouse: [c(1200) - 560, 1200],
      pier: [c(400) + hw(400) + 50, 400],
      terminal: [c(1600) + 500, 1600],
      base: [c(-1700) - 480, -1700],
    },
    trees: {
      courtyard: 0.4,
      street: [Species.pine, Species.broad],
      park: [Species.pine, Species.broad, Species.pine],
      forest: [Species.pine],
      density: (x, z, y, d) => (y < 300 && d > 300 ? 0.8 * smooth(0.32, 0.62, fbm(x / 260, z / 260, 8)) : 0),
    },
    palette: P('#77705f', '#4c6a3e', '#9d9d96', {
      rock: '#6d737a',
      peak: '#d9dde0',
      beach: '#8d8a80',
      walk: '#9c9d99',
      trees: ['#47703c', '#1f4636', '#4f7a42', '#27503a', '#c98d9a', '#63723f'],
    }),
  }
})()

const saffron: Def = (() => {
  const river = (x: number) => 420 + 260 * Math.sin(x / 700) + 80 * Math.sin(x / 260)
  return {
    target: 4100,
    water: () => 5000,
    gap: (x, z) => Math.abs(z - river(x)) - 62 - 18 * Math.sin(x / 190),
    landing: 24,
    relief(x, z, _d) {
      const gap = Math.abs(z - river(x)) - 62 - 18 * Math.sin(x / 190)
      const scarp = -1650 + 190 * Math.sin(x / 520) + 90 * (fbm(x / 210, z / 210, 9) - 0.5)
      const mesa = 105 * smooth(scarp + 25, scarp - 80, z) + 55 * smooth(scarp - 260, scarp - 340, z)
      const dune = 26 * fbm(x / 340, z / 340, 10) * smooth(1550, 1900, Math.max(Math.abs(x), z))
      return 12 - 6 * smooth(30, -8, gap) + mesa + dune
    },
    plaza: [0, -520],
    avenues: [
      through([-1900, -200], [-700, -520], [-92, -520]),
      through([92, -520], [750, -600], [1900, -350]),
      through([-700, -520], [-700, 100], [-550, 950], [-550, 1800]),
      through([750, -600], [700, 100], [800, 1050], [950, 1800]),
      through([0, -612], [0, -1300]),
      through([0, -428], [0, 0], [60, 900], [800, 1050]),
      through([-1800, 1000], [-550, 950], [60, 900]),
    ],
    districts: [
      polar('old', -760, -620, 60, 500, { dr: 64, da: 24, wobble: 18 }),
      polar('old', 780, -680, 60, 520, { dr: 66, da: 22.5, wobble: 20 }),
      grid('mid', 30, -520, 340, 420, { angle: 0.08, sx: 92, sz: 80, warp: 10 }),
      polar('old', -600, 1080, 55, 500, { dr: 68, da: 25, wobble: 22 }),
      polar('mid', 800, 1150, 60, 520, { dr: 72, da: 20, wobble: 16 }),
      grid('home', -1450, -350, 340, 560, { angle: -0.25, sx: 82, sz: 74, warp: 16 }),
      grid('home', 1500, 100, 330, 600, { angle: 0.3, sx: 82, sz: 74, warp: 16 }),
      grid('home', 100, -1180, 700, 260, { sx: 86, sz: 76, warp: 12 }),
      grid('home', 100, 1350, 260, 480, { angle: 0.2, sx: 86, sz: 76, warp: 20 }),
    ],
    parks: [
      park(-330, -130, 110, 90),
      park(370, -130, 100, 85),
      park(-100, 1500, 120, 90, 0.3, 'grove'),
      park(1150, -1000, 130, 90, 0, 'grove'),
    ],
    core: { x: 0, z: -520, r: 380, tower: 0.02, tall: 80 },
    places: {
      square: [0, -428],
      market: [-760, -620],
      workshop: [800, -900],
      safehouse: [-600, 1200],
      pier: [-260, 200],
      terminal: [900, 1500],
      base: [-1550, -650],
    },
    trees: {
      courtyard: 0.22,
      street: [Species.palm],
      park: [Species.palm, Species.cypress, Species.palm],
      forest: [Species.scrub],
      density: (x, z, y, _d) => (y < 40 ? 0.05 * smooth(0.45, 0.75, fbm(x / 190, z / 190, 11)) : 0.02),
    },
    palette: P('#c99b62', '#8b8a48', '#d5b98c', {
      beach: '#d9b77e',
      rock: '#b56f45',
      peak: '#d9a36a',
      asphalt: '#5a504a',
      walk: '#d2bc95',
      trees: ['#6f8a3a', '#47633a', '#6a8c32', '#4d6236', '#c56a86', '#8a8450'],
    }),
  }
})()

const lumen: Def = (() => {
  const shore = (x: number, z: number) => {
    const k = Math.pow(
      Math.pow(Math.abs(x) / (1120 + 90 * Math.sin(z / 390)), 3) + Math.pow(Math.abs(z - 150) / 1750, 3),
      1 / 3,
    )
    return Math.max(
      (1 - k) * 1100,
      -1180 - z + 90 * Math.sin(x / 300),
      -ellipse(x, z, 1830, 420, 390, 680, 0.1),
    )
  }
  return {
    target: 4200,
    water: shore,
    relief: (x, z, d) => 2.6 + Math.min(d, 500) * 0.006 + 4 * fbm(x / 700, z / 700, 12) * smooth(40, 400, d),
    plaza: [0, 260],
    avenues: [
      through([-520, -1900], [-520, 500], [-420, 1600]),
      through([520, -1900], [520, 500], [420, 1600]),
      through([-1900, -520], [1900, -520]),
      through([-1100, 940], [1100, 940]),
      through([92, 260], [520, 260], [1000, 420], [2040, 420]),
      through([-92, 260], [-520, 260], [-1100, 260]),
      through([0, 352], [0, 1730]),
      through([0, 168], [0, -1500]),
      through([520, -520], [1000, -1100], [1850, -200], [1850, 420]),
      curve((t) => [Math.cos(lerp(0.05, 3.09, t)) * 965, 150 + Math.sin(lerp(0.05, 3.09, t)) * 1540], 100),
    ],
    districts: [
      grid('core', 0, 150, 540, 650, { sx: 108, sz: 92 }),
      grid('mid', 0, 1280, 800, 480, { sx: 100, sz: 84, angle: 0.0 }),
      grid('mid', -830, 100, 300, 700, { sx: 98, sz: 80, angle: -0.06 }),
      grid('mid', 830, 100, 300, 700, { sx: 98, sz: 80, angle: 0.06 }),
      grid('mid', 0, -900, 800, 390, { sx: 112, sz: 90, angle: 0.0 }),
      grid('old', 0, -1680, 1500, 390, { sx: 105, sz: 85, angle: 0.04 }),
      grid('mid', 1830, 420, 340, 600, { sx: 100, sz: 90, angle: 0.1 }),
    ],
    parks: [
      park(-260, -330, 140, 110),
      park(300, 700, 150, 110),
      park(0, 1680, 150, 100),
      park(1830, 640, 170, 130),
    ],
    core: { x: 0, z: 100, r: 800, tower: 0.34, tall: 200 },
    places: {
      square: [0, 168],
      market: [-700, -100],
      workshop: [830, -900],
      safehouse: [-700, -1550],
      pier: [-900, 700],
      terminal: [1850, 420],
      base: [-1300, -1850],
    },
    trees: {
      courtyard: 0.3,
      street: [Species.broad, Species.blossom],
      park: [Species.broad, Species.blossom, Species.broad],
      forest: [Species.broad],
      density: (x, z, y, d) => (y < 30 && d > 120 ? 0.18 * smooth(0.5, 0.75, fbm(x / 260, z / 260, 13)) : 0),
    },
    palette: P('#72787e', '#4f774a', '#a2a9ae', {
      beach: '#a9a79c',
      walk: '#b9bfc3',
      asphalt: '#3b4049',
      trees: ['#41734a', '#2b5540', '#4b8052', '#315a42', '#e2a0c0', '#66764a'],
    }),
  }
})()

const delta: Def = (() => {
  const channel = (x: number, z: number, base: number, amp: number, len: number, phase: number, w: number) =>
    Math.abs(x - base - amp * Math.sin(z / len + phase) - 45 * Math.sin(z / 170 + phase * 3)) -
    w * (1 + 0.25 * Math.sin(z / 260 + phase) + 0.5 * smooth(700, 2000, z))
  return {
    target: 3000,
    water: (x, z) =>
      Math.min(
        channel(x, z, -1000, 260, 520, 0.4, 70),
        channel(x, z, -150, 230, 430, 2.6, 100),
        channel(x, z, 700, 280, 560, 4.4, 75),
        channel(x, z, 1500, 190, 390, 1.5, 55),
        Math.max(Math.abs(z - 180 - x * 0.45 - 60 * Math.sin(x / 210)) - 45, x - 700, -1000 - x),
        Math.max(Math.abs(z + 850 + x * 0.3) - 40, -x - 150, x - 1500),
        2000 - z + 160 * Math.sin(x / 300),
      ),
    landing: 14,
    relief: (x, z, d) => 2.4 + Math.min(d, 260) * 0.008 + 1.4 * fbm(x / 420, z / 420, 14) * smooth(30, 200, d),
    plaza: [300, -495],
    avenues: [
      through([-1900, -1300], [1900, -1300]),
      through([-1950, -330], [-500, -430], [208, -495]),
      through([392, -495], [1100, -270], [1950, -200]),
      through([-1950, 550], [-500, 600], [400, 620], [1950, 620]),
      through([-1700, 1400], [1750, 1400]),
      through([-1500, -1800], [-1500, 1700]),
      through([300, -587], [330, -1300], [200, -1850]),
      through([300, -403], [350, 620], [280, 1750]),
      through([1100, -1800], [1100, 1700]),
    ],
    districts: [
      grid('old', -1500, -400, 290, 900, { angle: 0.05, sx: 105, sz: 92, warp: 14 }),
      grid('home', -620, -900, 300, 700, { angle: -0.22, sx: 100, sz: 90, warp: 24 }),
      grid('mid', 300, -440, 330, 520, { angle: 0.12, sx: 100, sz: 86, warp: 14 }),
      grid('old', 250, 640, 380, 500, { angle: -0.15, sx: 108, sz: 90, warp: 26 }),
      grid('home', 1100, -500, 330, 900, { angle: 0.1, sx: 105, sz: 95, warp: 28 }),
      grid('home', -620, 750, 320, 820, { angle: 0.25, sx: 108, sz: 96, warp: 22 }),
      grid('factory', 1150, 900, 320, 600, { angle: -0.05, sx: 140, sz: 120 }),
      grid('home', 1800, 200, 220, 900, { angle: 0, sx: 100, sz: 95, warp: 20 }),
    ],
    parks: [
      park(-600, -240, 170, 130, 0.3),
      park(520, -900, 150, 140),
      park(1280, 250, 180, 140, 0.2),
      park(-1350, 1000, 150, 220, -0.1, 'grove'),
      park(-500, 1800, 260, 130, 0, 'grove'),
    ],
    core: { x: 300, z: -480, r: 380, tower: 0.04, tall: 90 },
    places: {
      square: [300, -403],
      market: [-600, -500],
      workshop: [1150, 850],
      safehouse: [-1500, -1000],
      pier: [-20, 250],
      terminal: [300, 1300],
      base: [1750, -900],
    },
    trees: {
      courtyard: 0.65,
      street: [Species.broad],
      park: [Species.broad, Species.palm, Species.broad],
      forest: [Species.broad, Species.palm, Species.scrub],
      density: (x, z, y, d) => (y < 20 && d > 12 ? 0.55 * smooth(0.42, 0.7, fbm(x / 210, z / 210, 15)) : 0),
    },
    palette: P('#806f50', '#56803a', '#a7a58c', {
      beach: '#9b8c62',
      walk: '#aaa992',
      asphalt: '#474a45',
      trees: ['#53833a', '#2c5a35', '#6f9a3c', '#3c6638', '#d9a0b0', '#8a8d45'],
    }),
  }
})()

const vesta: Def = (() => {
  const lake = (x: number, z: number) =>
    ellipse(x, z, 0, 330, 760, 480) + 70 * (fbm(x / 250, z / 250, 16) - 0.5)
  return {
    target: 3200,
    water: lake,
    relief(x, z, d) {
      const off = Math.max(Math.abs(z) - 1250, (Math.abs(x) - 2100) * 0.9)
      const up = smooth(0, 900, off + 260 * (fbm(x / 480, z / 480, 17) - 0.5))
      // Separate summits with saddles between them
      const summit = Math.max(70, 400 + 900 * (fbm(x / 620, z / 620, 18) - 0.5))
      return 3 + Math.min(Math.max(d, 0), 400) * 0.012 + up * summit
    },
    plaza: [-80, -440],
    avenues: [
      curve((t) => {
        const a = t * Math.PI * 2
        return [Math.cos(a) * 850, 330 + Math.sin(a) * 570]
      }, 130),
      through([-2050, -520], [-900, -440], [-172, -440]),
      through([12, -440], [900, -430], [2050, -520]),
      through([-2050, 850], [-1000, 900], [-500, 940], [500, 940], [1000, 900], [2050, 850]),
      through([-80, -532], [-80, -1100]),
      through([-80, -348], [-40, -240]),
      through([-1300, -1000], [-1300, 1100]),
      through([1300, -1000], [1300, 1100]),
    ],
    districts: [
      polar('old', 0, 330, 850, 1120, { a0: 200, a1: 340, dr: 90, da: 8, sx: 1, sz: 0.7 }),
      grid('mid', -100, -700, 620, 330, { sx: 100, sz: 84, warp: 10 }),
      grid('old', -1420, -60, 520, 870, { angle: 0.06, sx: 100, sz: 88, warp: 26 }),
      grid('mid', 1400, -60, 500, 870, { angle: -0.08, sx: 105, sz: 90, warp: 24 }),
      grid('home', 0, 1100, 900, 180, { sx: 100, sz: 82, warp: 16 }),
    ],
    parks: [
      park(-850, -200, 120, 140),
      park(850, -200, 120, 130),
      park(-80, -900, 110, 100),
      park(1420, 700, 170, 120),
    ],
    core: { x: -80, z: -500, r: 420, tower: 0.03, tall: 70 },
    places: {
      square: [-80, -348],
      market: [-900, -440],
      workshop: [1400, 100],
      safehouse: [-1600, 500],
      pier: [-500, -170],
      terminal: [300, 940],
      base: [1800, -700],
    },
    trees: {
      courtyard: 0.45,
      street: [Species.pine, Species.broad],
      park: [Species.pine, Species.broad, Species.blossom],
      forest: [Species.pine],
      density: (x, z, y, d) =>
        y < 290 && d > 25 ? (y > 12 ? 0.85 : 0.15) * smooth(0.34, 0.62, fbm(x / 250, z / 250, 19)) : 0,
    },
    palette: P('#837a68', '#648046', '#a8a49a', {
      rock: '#77787c',
      peak: '#eef3f7',
      beach: '#989488',
      asphalt: '#45484e',
      walk: '#aeaca4',
      trees: ['#5b7f3d', '#23492f', '#668a40', '#2b5236', '#e4b0b8', '#7c8048'],
    }),
  }
})()

const ferrum: Def = (() => {
  const course = (x: number) => 230 + 0.22 * x + 100 * Math.sin(x / 520)
  const wide = (x: number) => 105 + Math.max(0, x + 500) * 0.12
  const basins: [number, number, number, number][] = [
    [-150, 540, 75, 210],
    [220, 620, 75, 220],
    [640, 720, 80, 240],
    [320, -160, 70, 190],
    [760, -80, 75, 200],
    [1250, 0, 80, 210],
  ]
  return {
    target: 3000,
    water: (x, z) =>
      Math.min(Math.abs(z - course(x)) - wide(x), ...basins.map(([bx, bz, w, d]) => box(x, z, bx, bz, w, d))),
    relief: (x, z, d) =>
      2.8 +
      Math.min(d, 700) * 0.004 +
      70 * smooth(1700, 2500, Math.max(-z, z - 200) + 200 * (fbm(x / 520, z / 520, 20) - 0.5)),
    plaza: [-620, -640],
    avenues: [
      through([-2400, -640], [-712, -640]),
      through([-528, -640], [600, -520], [2400, -420]),
      through([-2400, -140], [-600, -180], [100, -350], [2000, -200]),
      through([-2400, 450], [-800, 430], [-400, 900], [900, 1100], [2400, 1100]),
      through([-1500, -1600], [-1500, 1600]),
      through([-620, -732], [-620, -1700]),
      through([-620, -548], [-700, 430], [-700, 1600]),
      through([80, -1500], [80, 900]),
      through([1020, -1500], [1020, 1100]),
    ],
    districts: [
      grid('mid', -560, -700, 420, 420, { sx: 110, sz: 92 }),
      grid('old', -1500, -850, 500, 560, { angle: -0.06, sx: 108, sz: 88, warp: 14 }),
      grid('factory', 500, -900, 900, 520, { angle: 0.1, sx: 165, sz: 135 }),
      grid('factory', 1700, -800, 420, 560, { angle: 0.14, sx: 175, sz: 140 }),
      grid('factory', 250, 1100, 800, 340, { angle: 0.16, sx: 160, sz: 125 }),
      grid('old', -1400, 850, 620, 450, { angle: 0.05, sx: 102, sz: 84, warp: 22 }),
      grid('factory', -500, 120, 340, 260, { angle: 0.15, sx: 150, sz: 120 }),
      grid('factory', 1500, 700, 560, 260, { angle: 0.2, sx: 170, sz: 130 }),
    ],
    parks: [park(-1100, -500, 120, 100), park(-1800, 850, 130, 110)],
    yards: [
      { x: -1100, z: -1550, w: 900, d: 190, angle: 0.02 },
      { x: -60, z: 860, w: 560, d: 120, angle: 0.18 },
      { x: 1500, z: -180, w: 360, d: 130, angle: 0.14 },
      { x: 1350, z: 960, w: 500, d: 130, angle: 0.2 },
    ],
    core: { x: -620, z: -700, r: 430, tower: 0.05, tall: 105 },
    places: {
      square: [-620, -548],
      market: [-1400, -700],
      workshop: [700, -900],
      safehouse: [-1400, 900],
      pier: [80, 340],
      terminal: [1020, 900],
      base: [1800, -900],
    },
    trees: {
      courtyard: 0.12,
      street: [Species.broad],
      park: [Species.broad],
      forest: [Species.broad, Species.scrub, Species.pine],
      density: (x, z, y, d) => (y > 5 && d > 40 ? 0.35 * smooth(0.48, 0.72, fbm(x / 300, z / 300, 21)) : 0),
    },
    palette: P('#766455', '#66703f', '#8b847c', {
      beach: '#6f6253',
      rock: '#6b5a50',
      asphalt: '#3f4043',
      walk: '#8f8a83',
      trees: ['#5f6e38', '#35503a', '#6b7a3c', '#3f5638', '#b98a7a', '#7e7446'],
    }),
  }
})()

const selene: Def = (() => {
  const islands: [number, number, number, number, number][] = [
    [-1500, 620, 390, 300, 0.3],
    [-760, 120, 420, 330, -0.5],
    [120, -150, 620, 440, -0.15],
    [990, -600, 450, 330, -0.5],
    [1600, 150, 350, 440, 0.2],
    [650, 700, 500, 300, 0.25],
    [-350, 960, 360, 270, -0.2],
    [-1100, -800, 330, 250, 0.6],
  ]
  const shore = (x: number, z: number) => {
    const n = 90 * (fbm(x / 210, z / 210, 22) - 0.5)
    let d = -1e9
    for (const [cx, cz, rx, rz, a] of islands) d = Math.max(d, -ellipse(x, z, cx, cz, rx, rz, a))
    return d + n
  }
  const centre = islands.map(([x, z]) => [x, z] as [number, number])
  return {
    target: 3000,
    water: shore,
    landing: 22,
    relief: (x, z, d) => 2.2 + Math.min(d, 320) * 0.028 + 5 * fbm(x / 390, z / 390, 23) * smooth(60, 260, d),
    plaza: [120, -150],
    avenues: [
      through(centre[0], centre[1], [28, -150]),
      through([212, -150], centre[3], centre[4], centre[5], centre[6], centre[1]),
      through([120, -242], [-200, -430], centre[7], centre[1]),
      through([120, -58], [350, 100], centre[5]),
      curve((t) => {
        const a = t * Math.PI * 2
        return [120 + Math.cos(a) * 430, -150 + Math.sin(a) * 290]
      }, 80),
    ],
    districts: islands.map(([x, z, rx, rz], i) =>
      i % 3 === 1
        ? grid(i === 1 ? 'old' : 'home', x, z, rx * 0.95, rz * 0.95, {
            angle: -0.3 + i * 0.13,
            sx: 90,
            sz: 76,
            warp: 20,
          })
        : polar(i === 2 ? 'mid' : i % 2 ? 'home' : 'old', x, z, 70, Math.max(rx, rz) - 45, {
            dr: 76,
            da: i === 2 ? 15 : 24,
            sx: rx >= rz ? 1 : rx / rz,
            sz: rz >= rx ? 1 : rz / rx,
            wobble: 10,
          }),
    ),
    parks: [
      park(120, -420, 130, 90),
      park(-1500, 620, 70, 60),
      park(990, -600, 100, 80, -0.5),
      park(650, 700, 110, 70, 0.25),
      park(-1100, -800, 90, 70),
    ],
    core: { x: 120, z: -150, r: 360, tower: 0.04, tall: 75 },
    places: {
      square: [120, -58],
      market: [-760, 120],
      workshop: [1600, 150],
      safehouse: [-1100, -800],
      pier: [-1500, 850],
      terminal: [650, 800],
      base: [-350, 1000],
    },
    trees: {
      courtyard: 0.5,
      street: [Species.palm, Species.cypress],
      park: [Species.palm, Species.cypress, Species.blossom, Species.palm],
      forest: [Species.palm, Species.cypress, Species.broad],
      density: (x, z, y, d) => (y < 40 && d > 26 ? 0.4 * smooth(0.45, 0.72, fbm(x / 180, z / 180, 24)) : 0),
    },
    palette: P('#c4b595', '#6f9148', '#e2dccb', {
      beach: '#f0e0ad',
      rock: '#b9b0a0',
      walk: '#e5ded0',
      asphalt: '#565b60',
      trees: ['#5b8c40', '#2f6440', '#4f9440', '#2c553c', '#e0679b', '#8b9150'],
    }),
  }
})()

const cedar: Def = (() => {
  const c = (x: number) => 240 * Math.sin(x / 690) + 90 * Math.sin(x / 290 + 1)
  const away = (x: number, z: number) => Math.abs(z - c(x)) * 0.94 - 52 - 14 * Math.sin(x / 150)
  const creek = (x: number, z: number) =>
    Math.max(Math.abs(x - 560 - 40 * Math.sin(z / 130)) - 22, c(x) - z - 40, z - c(x) - 620)
  return {
    target: 2700,
    water: (x, z) => Math.min(away(x, z), creek(x, z)),
    landing: 74,
    relief(x, z, d) {
      const ridge = smooth(
        1150,
        2100,
        Math.abs(z) + 0.4 * Math.abs(x) - 300 + 380 * (fbm(x / 520, z / 520, 25) - 0.5),
      )
      return (
        2.4 +
        30 * smooth(3, 58, d + 12 * (fbm(x / 60, z / 60, 34) - 0.5)) +
        ridge * (90 + 170 * fbm(x / 430, z / 430, 26))
      )
    },
    plaza: [120, c(120) - 440],
    avenues: [
      curve((t) => [lerp(-2200, 2200, t), c(lerp(-2200, 2200, t)) - 210], 130),
      curve((t) => [lerp(-2200, 2200, t), c(lerp(-2200, 2200, t)) + 240], 130),
      ...[-1350, -420, 860, 1620].map((x) =>
        through([x, c(x) - 500], [x, c(x) - 130], [x, c(x) + 130], [x, c(x) + 500]),
      ),
      through([-1400, -900], [-420, -760], [120, -760]),
      through([120, c(120) - 532], [120, -760], [860, -750], [1600, -640]),
      through([120, c(120) - 348], [120, c(120) - 210]),
      through([-1600, 800], [-420, 700], [860, 760], [1600, 850]),
    ],
    districts: [
      grid('mid', 100, -500, 500, 360, { sx: 100, sz: 90, warp: 24 }),
      grid('home', -1000, -480, 560, 460, { angle: -0.18, sx: 105, sz: 90, warp: 46, wave: 190 }),
      grid('old', 1100, -500, 540, 420, { angle: 0.14, sx: 98, sz: 86, warp: 38, wave: 200 }),
      grid('old', -350, 620, 640, 380, { angle: 0.1, sx: 105, sz: 90, warp: 42, wave: 210 }),
      grid('home', 1100, 700, 560, 380, { angle: -0.14, sx: 105, sz: 92, warp: 46, wave: 180 }),
      grid('home', -1500, 500, 380, 400, { angle: 0.3, sx: 105, sz: 92, warp: 30 }),
    ],
    parks: [
      park(-430, c(-430) - 280, 190, 80, -0.2),
      park(420, c(420) - 270, 130, 80),
      park(300, 640, 220, 130, 0.2),
      park(-1050, -450, 140, 120),
      park(1350, 520, 150, 120),
    ],
    core: { x: 100, z: -450, r: 400, tower: 0.025, tall: 70 },
    places: {
      square: [120, c(120) - 348],
      market: [-420, -560],
      workshop: [1300, -600],
      safehouse: [-1350, 600],
      pier: [-420, c(-420) - 130],
      terminal: [1150, 750],
      base: [-1600, -800],
    },
    trees: {
      courtyard: 0.7,
      street: [Species.broad, Species.pine],
      park: [Species.broad, Species.pine, Species.broad, Species.blossom],
      forest: [Species.pine, Species.pine, Species.broad],
      density: (x, z, y, d) => (y < 270 && d > 6 ? 0.9 * smooth(0.28, 0.6, fbm(x / 270, z / 270, 27)) : 0),
    },
    palette: P('#72634b', '#4f7434', '#a6a18d', {
      rock: '#6c675c',
      peak: '#8a8f82',
      beach: '#7f7660',
      asphalt: '#43453f',
      walk: '#aaa491',
      trees: ['#4c7a30', '#1f4a2c', '#62873a', '#315a32', '#d5854d', '#8f7a35'],
    }),
  }
})()

const axis: Def = (() => {
  const c = (x: number) => 640 + 190 * Math.sin(x / 930)
  const y = -380
  const ray = (deg: number, r0: number, r1: number) => {
    const a = (deg * Math.PI) / 180
    return seg(Math.cos(a) * r0, y + Math.sin(a) * r0, Math.cos(a) * r1, y + Math.sin(a) * r1)
  }
  const ring = (r: number): Line =>
    curve((t) => [Math.cos(t * Math.PI * 2) * r, y + Math.sin(t * Math.PI * 2) * r], Math.ceil((r * 6.3) / 38))
  return {
    target: 4200,
    water: (x, z) => Math.abs(z - c(x)) * 0.96 - 135 - 22 * Math.sin(x / 260),
    relief: (x, z, d) =>
      2.6 +
      Math.min(d, 600) * 0.008 +
      80 * smooth(2250, 2900, Math.hypot(x, z) + 250 * (fbm(x / 530, z / 530, 28) - 0.5)),
    plaza: [0, y],
    avenues: [
      ...[180, 225, 270, 315, 0].map((a) => ray(a, 92, 2100)),
      ray(45, 130, 1900),
      ray(135, 130, 1900),
      through([0, y + 92], [-100, y + 160], [-100, c(0) + 420], [0, 1900]),
      through([100, y + 160], [100, c(0) + 420]),
      through([0, y + 92], [100, y + 160]),
      ring(620),
      ring(1250),
      through([-2400, c(-800) + 300], [2400, c(800) + 300]),
      through([-1500, -900], [-1500, 1900]),
      through([1500, -900], [1500, 1900]),
    ],
    districts: [
      polar('core', 0, y, 130, 620, { dr: 100, da: 18 }),
      polar('mid', 0, y, 620, 1250, { dr: 102, da: 9 }),
      polar('old', 0, y, 1250, 1830, { dr: 105, da: 6 }),
      grid('mid', 0, 1400, 1150, 420, { sx: 112, sz: 90 }),
      grid('home', -1800, 1300, 450, 480, { angle: -0.15, sx: 105, sz: 92, warp: 18 }),
      grid('home', 1800, 1300, 450, 480, { angle: 0.15, sx: 105, sz: 92, warp: 18 }),
    ],
    parks: [
      park(0, y + 470, 74, 300, 0, 'mall'),
      park(-720, y - 610, 190, 120, 0.7),
      park(720, y - 610, 190, 120, -0.7),
      park(-430, 1450, 150, 120),
      park(1100, 120, 130, 100),
      park(-1100, 120, 130, 100),
    ],
    core: { x: 0, z: y, r: 760, tower: 0.13, tall: 170 },
    places: {
      square: [0, y - 92],
      market: [-880, -900],
      workshop: [950, -1300],
      safehouse: [-1400, -100],
      pier: [-600, c(-600) - 190],
      terminal: [400, 1500],
      base: [1650, -1200],
    },
    trees: {
      courtyard: 0.4,
      street: [Species.broad, Species.cypress],
      park: [Species.broad, Species.blossom, Species.cypress],
      forest: [Species.broad, Species.pine],
      density: (x, z, y, d) => (d > 30 && y > 8 ? 0.6 * smooth(0.4, 0.68, fbm(x / 270, z / 270, 29)) : 0),
    },
    palette: P('#857b76', '#557a3e', '#c3bbb4', {
      beach: '#a59c8a',
      asphalt: '#44434b',
      walk: '#cac3bb',
      trees: ['#47703a', '#2a5238', '#527a40', '#264a34', '#d8a4d0', '#766f45'],
    }),
  }
})()

export const defs: Record<CityId, Def> = {
  caldera,
  narrows,
  saffron,
  lumen,
  delta,
  vesta,
  ferrum,
  selene,
  cedar,
  axis,
}

// ---- road graph
type Seg = { ax: number; az: number; bx: number; bz: number; half: number; bridge: number; cuts: number[] }

/** Splits crossing segments, welds near points and keeps the largest connected network. */
function weave(segs: Seg[], anchors: Point[]) {
  const size = 80,
    buckets = new Map<number, number[]>()
  const key = (i: number, j: number) => i * 4096 + j
  segs.forEach((s, k) => {
    for (let i = Math.floor((Math.min(s.ax, s.bx) - 10) / size); i <= (Math.max(s.ax, s.bx) + 10) / size; i++)
      for (
        let j = Math.floor((Math.min(s.az, s.bz) - 10) / size);
        j <= (Math.max(s.az, s.bz) + 10) / size;
        j++
      ) {
        const list = buckets.get(key(i, j))
        list ? list.push(k) : buckets.set(key(i, j), [k])
      }
  })
  const seen = new Set<number>()
  for (const list of buckets.values())
    for (let a = 0; a < list.length; a++)
      for (let b = a + 1; b < list.length; b++) {
        const i = list[a],
          j = list[b]
        if (seen.has(i * 100000 + j)) continue
        seen.add(i * 100000 + j)
        const p = segs[i],
          q = segs[j]
        // Nothing joins a bridge except at its ends.
        if (p.bridge >= 0 || q.bridge >= 0) continue
        const rx = p.bx - p.ax,
          rz = p.bz - p.az,
          sx = q.bx - q.ax,
          sz = q.bz - q.az,
          den = rx * sz - rz * sx
        const lp = Math.hypot(rx, rz),
          lq = Math.hypot(sx, sz)
        if (Math.abs(den) < 0.12 * lp * lq) continue
        const t = ((q.ax - p.ax) * sz - (q.az - p.az) * sx) / den,
          u = ((q.ax - p.ax) * rz - (q.az - p.az) * rx) / den
        if (t < -8 / lp || t > 1 + 8 / lp || u < -8 / lq || u > 1 + 8 / lq) continue
        p.cuts.push(clamp(t))
        q.cuts.push(clamp(u))
      }
  const nodes: Point[] = [],
    near = new Map<number, number[]>()
  const node = (x: number, z: number, weld: number) => {
    const i = Math.floor(x / 20),
      j = Math.floor(z / 20)
    for (let a = i - 1; a <= i + 1; a++)
      for (let b = j - 1; b <= j + 1; b++)
        for (const n of near.get(key(a, b)) ?? [])
          if (Math.hypot(nodes[n].x - x, nodes[n].z - z) < weld) return n
    nodes.push({ x, z })
    const list = near.get(key(i, j))
    list ? list.push(nodes.length - 1) : near.set(key(i, j), [nodes.length - 1])
    return nodes.length - 1
  }
  const edges = new Map<number, Edge>()
  const add = (a: number, b: number, half: number, bridge: number) => {
    if (a === b) return
    const k = Math.min(a, b) * 100000 + Math.max(a, b),
      old = edges.get(k)
    if (old) {
      old.half = Math.max(old.half, half)
      if (bridge >= 0) old.bridge = bridge
    } else edges.set(k, { a, b, half, bridge })
  }
  // Fixed corners first, then avenues, so they keep their exact line and smaller streets weld to them.
  for (const a of anchors) node(a.x, a.z, 1)
  for (const s of [...segs].sort((a, b) => b.half - a.half)) {
    const cuts = [...new Set([0, ...s.cuts, 1])].sort((a, b) => a - b)
    let last = -1
    for (const t of cuts) {
      const n = node(lerp(s.ax, s.bx, t), lerp(s.az, s.bz, t), 13)
      if (last >= 0) add(last, n, s.half, s.bridge)
      last = n
    }
  }
  const list = [...edges.values()]
  const links: number[][] = nodes.map(() => [])
  for (const e of list) {
    links[e.a].push(e.b)
    links[e.b].push(e.a)
  }
  // Largest connected part
  const part = new Int32Array(nodes.length).fill(-1)
  const sizes: number[] = []
  for (let s = 0; s < nodes.length; s++) {
    if (part[s] >= 0 || !links[s].length) continue
    const id = sizes.length,
      stack = [s]
    part[s] = id
    let count = 0
    while (stack.length) {
      const u = stack.pop()!
      count++
      for (const v of links[u]) if (part[v] < 0) ((part[v] = id), stack.push(v))
    }
    sizes.push(count)
  }
  const main = sizes.indexOf(Math.max(...sizes))
  const alive = nodes.map((_, i) => part[i] === main)
  // Trim short stubs.
  for (let i = 0; i < nodes.length; i++) {
    if (!alive[i] || links[i].length !== 1) continue
    const chain = [i]
    let prev = i,
      here = links[i][0],
      length = Math.hypot(nodes[here].x - nodes[i].x, nodes[here].z - nodes[i].z)
    while (links[here].length === 2 && length < 90) {
      const next = links[here][0] === prev ? links[here][1] : links[here][0]
      chain.push(here)
      length += Math.hypot(nodes[next].x - nodes[here].x, nodes[next].z - nodes[here].z)
      prev = here
      here = next
    }
    if (length >= 90) continue
    let from = here
    for (const u of chain.reverse()) {
      links[from] = links[from].filter((v) => v !== u)
      alive[u] = false
      links[u] = []
      from = u
    }
  }
  const index = new Int32Array(nodes.length).fill(-1)
  const out: Point[] = []
  nodes.forEach((n, i) => {
    if (alive[i] && links[i].length) index[i] = out.push({ x: n.x, z: n.z }) - 1
  })
  const kept = list
    .filter((e) => index[e.a] >= 0 && index[e.b] >= 0 && links[e.a].includes(e.b))
    .map((e) => ({ ...e, a: index[e.a], b: index[e.b] }))
  const net: Paths = { nodes: out, links: out.map(() => []) }
  for (const e of kept) {
    net.links[e.a].push(e.b)
    net.links[e.b].push(e.a)
  }
  return { net, edges: kept }
}

/** A street leaving a road node. `trim` is how far out its own surface starts, short of the junction. */
export type Arm = {
  edge: number
  dx: number
  dz: number
  half: number
  walk: number
  len: number
  trim: number
}
/** Where the edge of arm `i` (its right-hand side as angles grow) meets that of the next arm `j`. */
export function meet(x: number, z: number, i: Arm, j: Arm, ri: number, rj: number) {
  const nix = -i.dz,
    niz = i.dx,
    njx = -j.dz,
    njz = j.dx
  const det = -i.dx * j.dz + j.dx * i.dz
  if (Math.abs(det) < 0.22) {
    // Nearly one straight kerb, or two streets leaving almost together.
    const along = i.dx * j.dx + i.dz * j.dz > 0 ? 22 : 0
    return {
      t: along,
      s: along,
      x: x + (nix * ri - njx * rj) / 2 + i.dx * along,
      z: z + (niz * ri - njz * rj) / 2 + i.dz * along,
    }
  }
  const rx = -njx * rj - nix * ri,
    rz = -njz * rj - niz * ri,
    t = (-rx * j.dz + j.dx * rz) / det,
    s = (i.dx * rz - i.dz * rx) / det
  return { t, s, x: x + nix * ri + i.dx * t, z: z + niz * ri + i.dz * t }
}
/** Every street stops short of its junctions. The paint and the walkers both work from these numbers. */
export function junctions(roads: Paths, edges: Edge[]) {
  const arms: Arm[][] = roads.nodes.map(() => [])
  const trims = edges.map(() => [0, 0]),
    crowded = edges.map(() => [false, false])
  edges.forEach((e, k) => {
    for (const [from, to] of [
      [e.a, e.b],
      [e.b, e.a],
    ]) {
      const a = roads.nodes[from],
        b = roads.nodes[to],
        len = Math.hypot(b.x - a.x, b.z - a.z)
      arms[from].push({
        edge: k,
        dx: (b.x - a.x) / len,
        dz: (b.z - a.z) / len,
        half: e.half,
        walk: e.bridge >= 0 ? 2.6 : 3.6,
        len,
        trim: 0,
      })
    }
  })
  roads.nodes.forEach((p, n) => {
    const list = arms[n].sort((a, b) => Math.atan2(a.dz, a.dx) - Math.atan2(b.dz, b.dx))
    if (list.length < 2) return
    list.forEach((i, k) => {
      const j = list[(k + 1) % list.length],
        m = meet(p.x, p.z, i, j, i.half + i.walk, j.half + j.walk)
      i.trim = Math.max(i.trim, m.t)
      j.trim = Math.max(j.trim, m.s)
    })
    for (const a of list) {
      const room = Math.min(30, a.len * 0.47),
        end = edges[a.edge].a === n ? 0 : 1
      // Where there is no room to stop short, the street runs into its neighbour: leave that end unpainted.
      crowded[a.edge][end] = a.trim > room + 1
      a.trim = Math.min(a.trim, room)
      trims[a.edge][end] = a.trim
    }
  })
  return { arms, trims, crowded }
}

/** Metres from a kerb to the middle of the pavement, where people walk and wait */
export const KERB = 1.9
/** A zebra is this long along the street, and starts a metre past the junction's surface. */
export const ZEBRA = 3
/** No point of a street is much further than this from a place to cross, metres along the roads. */
const BLOCK = 80

/**
 * Pavements on both sides of every street, joined round corners and dead ends. They cross a road only on a
 * zebra: `zebras` says where each street has them (metres from its `a` node) and `walks.crossings` which
 * walking links lie on them, both as `from>to`.
 */
function pavements(
  roads: Paths,
  edges: Edge[],
  { arms, trims, crowded }: ReturnType<typeof junctions>,
  turning: Map<number, number>,
) {
  // ---- is a point on a carriageway?
  const way = edges.map((e) => {
    const a = roads.nodes[e.a],
      b = roads.nodes[e.b],
      l = Math.hypot(b.x - a.x, b.z - a.z)
    return { x: (b.x - a.x) / l, z: (b.z - a.z) / l }
  })
  /** Two streets drawn on top of each other make one carriageway, crossed in one go. */
  const beside = (j: number, k: number) => Math.abs(way[j].x * way[k].x + way[j].z * way[k].z) > 0.97
  const { near, onRoad, clear } = clearance(roads.nodes, edges, turning, beside)

  const nodes: Point[] = [],
    links: number[][] = [],
    crossings = new Set<string>()
  const add = (p: Point) => (links.push([]), nodes.push({ x: p.x, z: p.z }) - 1)
  const join = (a: number, b: number) => {
    if (a === b || links[a].includes(b)) return
    links[a].push(b)
    links[b].push(a)
  }
  const len = edges.map((e) =>
    Math.hypot(roads.nodes[e.b].x - roads.nodes[e.a].x, roads.nodes[e.b].z - roads.nodes[e.a].z),
  )
  /** The point `s` metres along street k, `off` to the side that is plus when seen from its `a` end. */
  const at = (k: number, s: number, off: number) => {
    const a = roads.nodes[edges[k].a],
      b = roads.nodes[edges[k].b],
      ux = (b.x - a.x) / len[k],
      uz = (b.z - a.z) / len[k]
    return { x: a.x + ux * s - uz * off, z: a.z + uz * s + ux * off }
  }

  // ---- corners: per street, side (plus, minus) and end, the node where its pavement starts
  type Stop = { node: number; s: number }
  const corner: (Stop | null)[][] = edges.map(() => [null, null, null, null])
  const slot = (a: Arm, n: number, plus: boolean) => {
    const end = edges[a.edge].a === n ? 0 : 1
    // Seen from the far end, left and right change places.
    return (plus === !end ? 0 : 2) + end
  }
  const along = (k: number, p: Point) => {
    const a = roads.nodes[edges[k].a],
      b = roads.nodes[edges[k].b]
    return ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / len[k]
  }
  roads.nodes.forEach((p, n) => {
    const list = arms[n]
    if (list.length === 1) {
      // Round the end of a dead end, on its pavement.
      const a = list[0],
        r = (turning.get(n) ?? a.half) + KERB,
        out = Math.atan2(-a.dz, -a.dx),
        span = turning.has(n) ? Math.PI * 0.86 : Math.PI / 2
      let last = -1
      for (let i = 0; i <= 10; i++) {
        const q = out - span + (i / 10) * span * 2
        const node = add({ x: p.x + Math.cos(q) * r, z: p.z + Math.sin(q) * r })
        if (last >= 0 && clear(nodes[last], nodes[node], 0.3, a.edge)) join(last, node)
        // The first point lies on the arm's minus side, the last on its plus side.
        if (i === 0 || i === 10) corner[a.edge][slot(a, n, i === 10)] = { node, s: along(a.edge, nodes[node]) }
        last = node
      }
      return
    }
    list.forEach((i, k) => {
      const j = list[(k + 1) % list.length],
        ri = i.half + KERB,
        rj = j.half + KERB,
        m = meet(p.x, p.z, i, j, ri, rj)
      // Too far out to be a corner: the two streets lie almost on top of each other, or turn like a hairpin.
      const far = Math.max(ri, rj) * 3
      if (m.t > i.len * 0.7 || m.s > j.len * 0.7 || Math.hypot(m.x - p.x, m.z - p.z) > far) return
      if (onRoad(m.x, m.z, 0.6)) return
      const node = add(m)
      corner[i.edge][slot(i, n, true)] = { node, s: along(i.edge, m) }
      corner[j.edge][slot(j, n, false)] = { node, s: along(j.edge, m) }
    })
  })

  // ---- zebras
  const zebras: number[][] = edges.map(() => [])
  /** Room for a zebra at `s`: both pavements and the way across clear of every other street */
  const fits = (k: number, s: number) => {
    if (s < trims[k][0] + ZEBRA / 2 || len[k] - s < trims[k][1] + ZEBRA / 2) return false
    const off = edges[k].half + KERB
    for (const d of [-ZEBRA / 2, 0, ZEBRA / 2])
      if (!clear(at(k, s + d, off), at(k, s + d, -off), 0, k)) return false
    return !onRoad(at(k, s, off).x, at(k, s, off).z, 0.6) && !onRoad(at(k, s, -off).x, at(k, s, -off).z, 0.6)
  }
  const paint = (k: number, s: number) => {
    if (zebras[k].length > 3 || zebras[k].some((c) => Math.abs(c - s) < ZEBRA + 2) || !fits(k, s)) return false
    zebras[k].push(s)
    return true
  }
  edges.forEach((e, k) => {
    const [from, to] = trims[k]
    // At every real crossroads, just past the junction's surface.
    const mark = (n: number, trim: number, tight: boolean) =>
      arms[n].length > 2 && !tight ? Math.max(0.6, trim) : 0
    const a = mark(e.a, from, crowded[k][0]),
      b = mark(e.b, to, crowded[k][1])
    if (len[k] - a - b <= 11) return
    if (a) paint(k, a + 1 + ZEBRA / 2)
    if (b) paint(k, len[k] - b - 1 - ZEBRA / 2)
  })
  // Long blocks, bends and ends get one part of the way along, until everywhere is near enough to one.
  const gap = roads.nodes.map(() => Infinity)
  /** Shortest way first, so that each node is settled once */
  const spread = (start: [number, number][]) => {
    const heap: [number, number][] = []
    const push = (n: number, d: number) => {
      if (d >= gap[n] || d > 2 * BLOCK) return
      gap[n] = d
      let i = heap.push([d, n]) - 1
      for (let up = (i - 1) >> 1; i > 0 && heap[up][0] > d; i = up, up = (i - 1) >> 1) heap[i] = heap[up]
      heap[i] = [d, n]
    }
    const pop = () => {
      const first = heap[0],
        last = heap.pop()!
      if (!heap.length) return first
      let i = 0
      for (let c = 1; c < heap.length; c = i * 2 + 1) {
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++
        if (heap[c][0] >= last[0]) break
        heap[i] = heap[c]
        i = c
      }
      heap[i] = last
      return first
    }
    start.forEach(([n, d]) => push(n, d))
    while (heap.length) {
      const [d, n] = pop()
      if (d > gap[n]) continue
      for (const a of arms[n]) {
        const e = edges[a.edge]
        push(e.a === n ? e.b : e.a, d + a.len)
      }
    }
  }
  const reach = (k: number, s: number) =>
    spread([
      [edges[k].a, s],
      [edges[k].b, len[k] - s],
    ])
  edges.forEach((_, k) => zebras[k].forEach((s) => reach(k, s)))
  edges.forEach((e, k) => {
    if (e.bridge >= 0 || zebras[k].length || len[k] < 16) return
    if (Math.min(gap[e.a], gap[e.b]) + len[k] / 2 > BLOCK && paint(k, len[k] / 2)) reach(k, len[k] / 2)
  })

  // ---- the two pavements of each street, with a stop at each zebra
  const rows = edges.map(() => [new Map<number, number>(), new Map<number, number>()])
  /** Where each pavement starts and ends, by the same four slots as the corners */
  const ends = edges.map((): number[] => [])
  /** Every node of a street's two pavements */
  const pieces: number[][] = edges.map(() => [])
  edges.forEach((e, k) => {
    const off = e.half + KERB
    for (const side of [0, 1]) {
      const sign = side ? -1 : 1
      const stop = (s: number): Stop => ({ node: add(at(k, s, off * sign)), s })
      const trim = (end: number) => Math.min(Math.max(trims[k][end], off + 1.5), len[k] * 0.42)
      const a = corner[k][side * 2] ?? stop(trim(0)),
        b = corner[k][side * 2 + 1] ?? stop(len[k] - trim(1))
      const chain = [a]
      for (const s of [...zebras[k]].sort((p, q) => p - q)) {
        // A corner may stand right where the zebra ends; then it serves as the stop.
        const near = [a, b].find((c) => Math.abs(c.s - s) < 0.4)
        const q = near ?? stop(s)
        rows[k][side].set(s, q.node)
        if (!near) chain.push(q)
      }
      chain.push(b)
      chain.sort((p, q) => p.s - q.s)
      pieces[k].push(...chain.map((c) => c.node))
      ends[k][side * 2] = a.node
      ends[k][side * 2 + 1] = b.node
      for (let i = 1; i < chain.length; i++)
        if (clear(nodes[chain[i - 1].node], nodes[chain[i].node], 0.4)) join(chain[i - 1].node, chain[i].node)
    }
  })
  // Where two streets have no corner of their own, their pavements still meet if nothing lies between.
  roads.nodes.forEach((_, n) => {
    const list = arms[n]
    if (list.length < 2) return
    list.forEach((i, k) => {
      const j = list[(k + 1) % list.length],
        a = ends[i.edge][slot(i, n, true)],
        b = ends[j.edge][slot(j, n, false)]
      const p = nodes[a],
        q = nodes[b]
      if (Math.hypot(p.x - q.x, p.z - q.z) < 45 && clear(p, q, 0.3)) join(a, b)
    })
  })
  const over = (k: number, s: number) => {
    const a = rows[k][0].get(s)!,
      b = rows[k][1].get(s)!
    join(a, b)
    crossings.add(`${a}>${b}`)
    crossings.add(`${b}>${a}`)
  }
  edges.forEach((_, k) => zebras[k].forEach((s) => over(k, s)))

  // ---- nobody is stranded: parts that do not meet get one more zebra between them
  const group = nodes.map((_, i) => i)
  const top = (i: number) => {
    while (group[i] !== i) i = group[i] = group[group[i]]
    return i
  }
  links.forEach((list, i) => list.forEach((j) => (group[top(i)] = top(j))))
  edges.forEach((e, k) => {
    for (const s of [len[k] / 2, len[k] * 0.3, len[k] * 0.7]) {
      const off = e.half + KERB,
        ends = [off, -off].map((o) => {
          // The pavement stops either side of this spot, where it could be cut in.
          for (const i of pieces[k])
            for (const j of links[i]) if (onRow(k, o, s, nodes[i], nodes[j])) return [i, j]
        })
      if (!ends[0] || !ends[1] || top(ends[0][0]) === top(ends[1][0]) || !fits(k, s)) continue
      if (zebras[k].length > 3) continue
      const cut = ends.map((pair, side) => {
        const [i, j] = pair!
        const node = add(at(k, s, side ? -off : off))
        links[i].splice(links[i].indexOf(j), 1)
        links[j].splice(links[j].indexOf(i), 1)
        group.push(node)
        join(i, node)
        join(node, j)
        group[node] = top(i)
        rows[k][side].set(s, node)
        pieces[k].push(node)
        return node
      })
      zebras[k].push(s)
      over(k, s)
      group[top(cut[0])] = top(cut[1])
      break
    }
  })
  /** Whether a link is the pavement of street k at sideways position `o`, passing `s` */
  function onRow(k: number, o: number, s: number, p: Point, q: Point) {
    const a = at(k, 0, 0),
      b = at(k, len[k], 0),
      ux = (b.x - a.x) / len[k],
      uz = (b.z - a.z) / len[k]
    const side = (n: Point) => (n.z - a.z) * ux - (n.x - a.x) * uz
    if (Math.abs(side(p) - o) > 0.3 || Math.abs(side(q) - o) > 0.3) return false
    const u = along(k, p),
      v = along(k, q)
    return Math.min(u, v) < s - 1 && Math.max(u, v) > s + 1
  }

  // What is still cut off has no pavement to stand on: leave it out, and its paint with it.
  const size = new Map<number, number>()
  nodes.forEach((_, i) => size.set(top(i), (size.get(top(i)) ?? 0) + 1))
  const main = [...size].sort((a, b) => b[1] - a[1])[0][0]
  const index = new Int32Array(nodes.length).fill(-1)
  const out: Point[] = []
  nodes.forEach((p, i) => top(i) === main && (index[i] = out.push(p) - 1))
  const walks: Paths = { nodes: out, links: out.map(() => []), crossings: new Set() }
  links.forEach((list, i) => {
    if (index[i] < 0) return
    for (const j of list) {
      walks.links[index[i]].push(index[j])
      if (crossings.has(`${i}>${j}`)) walks.crossings!.add(`${index[i]}>${index[j]}`)
    }
  })
  zebras.forEach((list, k) => {
    zebras[k] = list.filter((s) => index[rows[k][0].get(s)!] >= 0)
  })
  // A street lying on top of another gets the same paint, or it would cover the zebra.
  for (const [k, list] of zebras.map((l) => [...l]).entries())
    for (const s of list) {
      const c = at(k, s, 0)
      for (const j of near(c.x, c.z) ?? []) {
        if (j === k || !beside(j, k) || zebras[j].length > 3) continue
        const u = along(j, c),
          q = at(j, u, 0)
        if (u < 0 || u > len[j] || Math.hypot(q.x - c.x, q.z - c.z) > edges[k].half + 1) continue
        if (zebras[j].every((v) => Math.abs(v - u) > ZEBRA)) zebras[j].push(u)
      }
    }
  // Keep the same spatial index and paint coordinates as the walk graph. A 4 m
  // occupancy cell can hold a traffic lane, the kerb and half a pavement at once.
  walks.footing = (x, z) => {
    const list = near(x, z)
    if (!list) return 'ground'
    let pavement = false,
      lane = false
    for (const k of list) {
      const e = edges[k],
        a = roads.nodes[e.a],
        v = way[k]
      const dx = x - a.x,
        dz = z - a.z
      const s = dx * v.x + dz * v.z
      const side = Math.abs(dx * v.z - dz * v.x)
      if (s < 0 || s > len[k]) {
        const r = turning.get(s < 0 ? e.a : e.b) ?? e.half
        const end = s < 0 ? -s : s - len[k]
        if (end > r + 4.2) continue
        const dd = side * side + end * end
        if (dd < r * r) lane = true
        else if (dd < (r + 4.2) ** 2) pavement = true
        continue
      }
      if (side < e.half) {
        for (const c of zebras[k]) if (Math.abs(s - c) <= ZEBRA / 2) return 'zebra'
        lane = true
      } else if (side < e.half + 4.2) pavement = true
    }
    return lane ? 'lane' : pavement ? 'pavement' : 'ground'
  }
  return { walks, zebras }
}

/** Whether two turned footprints, each grown by `gap`, share any ground. */
function touching(a: Lot, b: Lot, gap: number) {
  const dx = b.x - a.x,
    dz = b.z - a.z
  // Farther apart than the two grown half diagonals reach: one of the axes below is sure to part them.
  const far = Math.hypot(a.w + gap, a.d + gap) / 2 + Math.hypot(b.w + gap, b.d + gap) / 2 + 1e-6
  if (dx * dx + dz * dz > far * far) return false
  for (const h of [a.heading, a.heading + Math.PI / 2, b.heading, b.heading + Math.PI / 2]) {
    const x = Math.cos(h),
      z = Math.sin(h)
    const reach = (l: Lot) => {
      const c = Math.cos(l.heading - h),
        s = Math.sin(l.heading - h)
      return (Math.abs(c) * l.w + Math.abs(s) * l.d) / 2 + gap / 2
    }
    if (Math.abs(dx * x + dz * z) >= reach(a) + reach(b)) return false
  }
  return true
}

// ---- build
const cache = new Map<CityId, Layout>()
export function makeMetroPlan(spec: CitySpec): Layout {
  const hit = cache.get(spec.id)
  if (hit) return hit
  const out = build(spec)
  cache.set(spec.id, out)
  return out
}
/** Forget built layouts, so tests can rebuild from scratch. */
export const forgetPlans = () => cache.clear()

function build(spec: CitySpec): Layout {
  const def = defs[spec.id],
    rnd = random(spec.seed),
    half = spec.extent / 2,
    edgeLimit = half - 90
  const [px, pz] = def.plaza
  const water = def.water
  const wet = (x: number, z: number) => water(x, z) < 6 || (def.gap?.(x, z) ?? 99) < 2
  const dry = (x: number, z: number, room: number) => water(x, z) > room && (def.gap?.(x, z) ?? 999) > room - 4
  const plazaY = def.relief(px, pz, water(px, pz))
  const raw = (x: number, z: number) => {
    const d = water(x, z)
    // Beach and bed meet at the waterline, so the grid cuts a smooth shore instead of a saw edge.
    if (d < 0) return Math.max(-18, d > -10 ? d * 0.39 : d * 0.11 - 2.8)
    const beach = spec.id === 'cedar' ? 9 * d : 0.2 * d + 0.5 * Math.max(0, d - 10) ** 2
    const y = Math.min(Math.max(2.2, def.relief(x, z, d)), 0.05 + beach)
    return lerp(y, plazaY, smooth(190, 100, Math.max(Math.abs(x - px), Math.abs(z - pz))))
  }

  // ---- terrain grid
  const n = Math.ceil(spec.extent / CELL),
    y = new Float32Array((n + 1) * (n + 1)),
    d = new Float32Array(y.length),
    urban = new Uint8Array(y.length)
  for (let j = 0, i = 0; j <= n; j++)
    for (let k = 0; k <= n; k++, i++) {
      const x = k * CELL - half,
        z = j * CELL - half
      y[i] = raw(x, z)
      d[i] = water(x, z)
      urban[i] = def.districts.some((q) => q.has(x, z)) && dry(x, z, 14) ? 1 : 0
    }
  const ground = (x: number, z: number) => {
    const fx = (x + half) / CELL,
      fz = (z + half) / CELL
    if (fx < 0 || fz < 0 || fx >= n || fz >= n) return raw(x, z)
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      o = j * (n + 1) + i
    const a = y[o],
      b = y[o + 1],
      c = y[o + n + 1],
      e = y[o + n + 2]
    return u + v < 1 ? a + (b - a) * u + (c - a) * v : e + (c - e) * (1 - u) + (b - e) * (1 - v)
  }
  const slope = (ax: number, az: number, bx: number, bz: number) => {
    const len = Math.hypot(bx - ax, bz - az),
      steps = Math.max(1, Math.ceil(len / 10))
    let worst = 0,
      last = ground(ax, az)
    for (let i = 1; i <= steps; i++) {
      const h = ground(lerp(ax, bx, i / steps), lerp(az, bz, i / steps))
      worst = Math.max(worst, Math.abs(h - last) / (len / steps))
      last = h
    }
    return worst
  }

  // ---- streets
  const segs: Seg[] = [],
    bridges: Bridge[] = []
  const plazaOut = (x: number, z: number) => Math.max(Math.abs(x - px), Math.abs(z - pz))
  /** Adds one piece, cut back to stay outside the plaza ring. */
  const push = (ax: number, az: number, bx: number, bz: number, width: number, bridge = -1) => {
    const inA = plazaOut(ax, az) < RING - 0.5,
      inB = plazaOut(bx, bz) < RING - 0.5
    if (inA && inB) return
    let ta = 0,
      tb = 1
    if (inA || inB) {
      let lo = 0,
        hi = 1
      for (let i = 0; i < 20; i++) {
        const m = (lo + hi) / 2,
          inside = plazaOut(lerp(ax, bx, m), lerp(az, bz, m)) < RING
        inside === inA ? (lo = m) : (hi = m)
      }
      inA ? (ta = lo) : (tb = lo)
    } else if (plazaOut((ax + bx) / 2, (az + bz) / 2) < RING - 2) return
    const s = {
      ax: lerp(ax, bx, ta),
      az: lerp(az, bz, ta),
      bx: lerp(ax, bx, tb),
      bz: lerp(az, bz, tb),
      half: width,
      bridge,
      cuts: [],
    }
    if (Math.hypot(s.bx - s.ax, s.bz - s.az) > 3) segs.push(s)
  }
  const inside = (x: number, z: number) => Math.abs(x) < edgeLimit && Math.abs(z) < edgeLimit
  const landing = def.landing ?? 16
  const spanKeys: [number, number][] = []

  for (const line of def.avenues) {
    // Sample finely, find the wet runs and replace each with one straight bridge.
    const pts: Line = [line[0]]
    for (let i = 1; i < line.length; i++)
      pts.push(...seg(line[i - 1][0], line[i - 1][1], line[i][0], line[i][1], 5).slice(1))
    const gap = def.gap
    const room = (x: number, z: number) =>
      spec.id === 'cedar' ? water(x, z) : Math.min(water(x, z), gap?.(x, z) ?? 9999)
    const spans: [number, number][] = []
    for (let i = 0; i < pts.length; i++) {
      if (!wet(pts[i][0], pts[i][1])) continue
      let a = i,
        b = i
      while (b + 1 < pts.length && wet(pts[b + 1][0], pts[b + 1][1])) b++
      while (a > 0 && room(pts[a][0], pts[a][1]) < landing) a--
      while (b < pts.length - 1 && room(pts[b][0], pts[b][1]) < landing) b++
      const last = spans.at(-1)
      if (last && a <= last[1] + 4) last[1] = b
      else spans.push([a, b])
      i = b
    }
    let from = 0
    const walk = (a: number, b: number) => {
      let i = a
      while (i < b) {
        const j = Math.min(b, i + 8)
        const [ax, az] = pts[i],
          [bx, bz] = pts[j]
        if (inside(ax, az) && inside(bx, bz) && slope(ax, az, bx, bz) < 0.11) push(ax, az, bx, bz, HALF.avenue)
        i = j
      }
    }
    for (const [a, b] of spans) {
      const [ax, az] = pts[a],
        [bx, bz] = pts[b]
      // A run that reaches the end of the line has no far bank.
      const whole = !wet(ax, az) && !wet(bx, bz) && inside(ax, az) && inside(bx, bz)
      walk(from, a)
      from = b
      if (!whole) continue
      const length = Math.hypot(bx - ax, bz - az),
        ay = ground(ax, az),
        by = ground(bx, bz)
      if (length < 20 || Math.abs(by - ay) / length > 0.09) continue
      let id = spanKeys.findIndex(([u, v]) => Math.hypot(u - ax - bx, v - az - bz) < 50)
      if (id < 0) {
        id = bridges.length
        spanKeys.push([ax + bx, az + bz])
        bridges.push({
          ax,
          az,
          bx,
          bz,
          ay,
          by,
          length,
          half: HALF.avenue + 3.5,
          rise: Math.min(7, length * 0.018),
        })
        const k = Math.ceil(length / 40)
        for (let i = 0; i < k; i++)
          push(
            lerp(ax, bx, i / k),
            lerp(az, bz, i / k),
            lerp(ax, bx, (i + 1) / k),
            lerp(az, bz, (i + 1) / k),
            HALF.avenue,
            id,
          )
      }
    }
    walk(from, pts.length - 1)
  }
  // Ring round the plaza
  for (const [ax, az, bx, bz] of [
    [-1, -1, 1, -1],
    [1, -1, 1, 1],
    [1, 1, -1, 1],
    [-1, 1, -1, -1],
  ])
    for (let i = 0; i < 4; i++)
      segs.unshift({
        ax: px + lerp(ax, bx, i / 4) * RING,
        az: pz + lerp(az, bz, i / 4) * RING,
        bx: px + lerp(ax, bx, (i + 1) / 4) * RING,
        bz: pz + lerp(az, bz, (i + 1) / 4) * RING,
        half: HALF.avenue,
        bridge: -1,
        cuts: [],
      })
  const parks = def.parks,
    yards = def.yards ?? []
  const inPark = (x: number, z: number, room = 0) =>
    parks.some((p) => ellipse(x, z, p.x, p.z, p.rx + room, p.rz + room, p.angle) < 0)
  const inYard = (x: number, z: number, room = 0) =>
    yards.some((q) => {
      const c = Math.cos(q.angle),
        s = Math.sin(q.angle),
        dx = x - q.x,
        dz = z - q.z
      return Math.abs(dx * c + dz * s) < q.w / 2 + room && Math.abs(dz * c - dx * s) < q.d / 2 + room
    })
  def.districts.forEach((district, k) => {
    for (const line of district.lines())
      for (let i = 1; i < line.length; i++) {
        const [ax, az] = line[i - 1],
          [bx, bz] = line[i],
          mx = (ax + bx) / 2,
          mz = (az + bz) / 2
        if (!inside(ax, az) || !inside(bx, bz)) continue
        if (def.districts.some((o, j) => j < k && o.has(mx, mz))) continue
        if (!dry(ax, az, 26) || !dry(bx, bz, 26) || !dry(mx, mz, 26)) continue
        if (inPark(mx, mz) || inYard(mx, mz, 8) || slope(ax, az, bx, bz) > 0.085) continue
        push(ax, az, bx, bz, HALF.street)
      }
  })
  const corners = [-1, 1].flatMap((u) => [-1, 1].map((v) => ({ x: px + u * RING, z: pz + v * RING })))
  const { net: roads, edges } = weave(segs, corners)

  // ---- bridge decks are what the wheels stand on
  // Every ground query asks every bridge, so each first says how far it can reach at all.
  const reaches = bridges.map((b) => {
    const spare = b.half + 0.03 * b.length + 1
    return {
      b,
      x0: Math.min(b.ax, b.bx) - spare,
      x1: Math.max(b.ax, b.bx) + spare,
      z0: Math.min(b.az, b.bz) - spare,
      z1: Math.max(b.az, b.bz) + spare,
    }
  })
  const deck = (x: number, z: number) => {
    let best = -1e9
    for (const { b, x0, x1, z0, z1 } of reaches) {
      if (x < x0 || x > x1 || z < z0 || z > z1) continue
      const dx = b.bx - b.ax,
        dz = b.bz - b.az,
        t = ((x - b.ax) * dx + (z - b.az) * dz) / (b.length * b.length)
      if (t < -0.02 || t > 1.02) continue
      if (Math.abs((x - b.ax) * dz - (z - b.az) * dx) / b.length > b.half) continue
      const u = clamp(t)
      best = Math.max(best, lerp(b.ay, b.by, u) + b.rise * Math.sin(Math.PI * u) ** 2)
    }
    return best
  }

  // ---- occupancy
  const m = Math.ceil(spec.extent / FINE),
    bits = new Uint8Array(m * m)
  const cell = (v: number) => Math.floor((v + half) / FINE)
  const centre = (i: number) => (i + 0.5) * FINE - half
  const corner = Int32Array.from({ length: m }, (_, k) => clamp(Math.round((k * FINE) / CELL), 0, n))
  for (let j = 0, i = 0; j < m; j++)
    for (let k = 0; k < m; k++, i++) {
      const v = d[corner[j] * (n + 1) + corner[k]]
      if (v < 30 && water(centre(k), centre(j)) < 14) bits[i] |= Occ.water
      if (def.gap && def.gap(centre(k), centre(j)) < 14) bits[i] |= Occ.water
    }
  const stampBox = (cx: number, cz: number, hw: number, hd: number, a: number, bit: number) => {
    const c = Math.cos(a),
      s = Math.sin(a),
      r = Math.hypot(hw, hd)
    for (let j = Math.max(0, cell(cz - r)); j <= Math.min(m - 1, cell(cz + r)); j++)
      for (let i = Math.max(0, cell(cx - r)); i <= Math.min(m - 1, cell(cx + r)); i++) {
        const dx = centre(i) - cx,
          dz = centre(j) - cz
        if (Math.abs(dx * c + dz * s) < hw && Math.abs(dz * c - dx * s) < hd) bits[j * m + i] |= bit
      }
  }
  for (const e of edges) {
    const a = roads.nodes[e.a],
      b = roads.nodes[e.b],
      len = Math.hypot(b.x - a.x, b.z - a.z),
      angle = Math.atan2(b.z - a.z, b.x - a.x)
    for (const [room, bit] of [
      [e.half + 4.2, Occ.road],
      [e.half + 0.8, Occ.lane],
    ]) {
      stampBox((a.x + b.x) / 2, (a.z + b.z) / 2, len / 2 + room * 0.7, room, angle, bit)
    }
  }
  stampBox(px, pz, 108, 108, 0, Occ.reserved)
  for (const p of parks) {
    const r = Math.max(p.rx, p.rz)
    for (let j = cell(p.z - r); j <= cell(p.z + r); j++)
      for (let i = cell(p.x - r); i <= cell(p.x + r); i++)
        if (
          i >= 0 &&
          j >= 0 &&
          i < m &&
          j < m &&
          ellipse(centre(i), centre(j), p.x, p.z, p.rx, p.rz, p.angle) < 0
        )
          bits[j * m + i] |= Occ.reserved
  }
  for (const q of yards) stampBox(q.x, q.z, q.w / 2, q.d / 2, q.angle, Occ.reserved)

  // ---- lots
  type Want = Lot & { row: number; order: number }
  const wants: Want[] = []
  const zoneAt = (x: number, z: number): Zone => def.districts.find((q) => q.has(x, z))?.zone ?? 'home'
  const shape = (zone: Zone, x: number, z: number) => {
    const core = def.core,
      near = smooth(core.r, core.r * 0.25, Math.hypot(x - core.x, z - core.z))
    const r = rnd()
    let style: Lot['style'], w: number, depth: number, h: number
    if (near > 0 && rnd() < core.tower * (0.35 + near)) {
      style = 'tower'
      w = 24 + rnd() * 18
      depth = 22 + rnd() * 16
      h = 40 + Math.pow(rnd(), 1.5) * (core.tall - 40) * (0.45 + 0.55 * near)
    } else if (zone === 'factory') {
      style = r < 0.86 ? 'factory' : 'office'
      w = 34 + rnd() * 30
      depth = 24 + rnd() * 24
      h = style === 'factory' ? 8 + rnd() * 9 : 12 + rnd() * 8
    } else {
      const mix =
        zone === 'core'
          ? [0.8, 0.95]
          : zone === 'mid'
            ? [0.5, 0.85]
            : zone === 'old'
              ? [0.08, 0.82]
              : [0.02, 0.16]
      style = r < mix[0] ? 'office' : r < mix[1] ? 'old' : 'home'
      const floors =
        style === 'office'
          ? 4 + Math.floor(rnd() * 5)
          : style === 'old'
            ? 3 + Math.floor(rnd() * 3)
            : 2 + Math.floor(rnd() * 2)
      h = floors * 3.15 + 0.6
      w = style === 'home' ? 11 + rnd() * 9 : style === 'old' ? 13 + rnd() * 17 : 22 + rnd() * 24
      depth = style === 'home' ? 10 + rnd() * 6 : style === 'old' ? 12 + rnd() * 6 : 17 + rnd() * 15
    }
    return { style, w, d: depth, h }
  }
  for (const e of edges) {
    if (e.bridge >= 0) continue
    const a = roads.nodes[e.a],
      b = roads.nodes[e.b],
      len = Math.hypot(b.x - a.x, b.z - a.z),
      ux = (b.x - a.x) / len,
      uz = (b.z - a.z) / len
    for (const side of [1, -1]) {
      const nx = -uz * side,
        nz = ux * side,
        zone = zoneAt((a.x + b.x) / 2 + nx * 30, (a.z + b.z) / 2 + nz * 30)
      for (let row = 0; row < 3; row++) {
        let s = 2 + rnd() * 6
        while (s < len - 4) {
          const x0 = a.x + ux * s,
            z0 = a.z + uz * s,
            q = shape(zone, x0, z0),
            off = e.half + 5.2 + q.d / 2 + row * (q.d + 5 + rnd() * 4)
          const x = x0 + ux * (q.w / 2) + nx * off,
            z = z0 + uz * (q.w / 2) + nz * off
          s +=
            q.w +
            (zone === 'home'
              ? 3 + rnd() * 5
              : zone === 'factory'
                ? 8 + rnd() * 10
                : rnd() < 0.14
                  ? 4 + rnd() * 5
                  : 0.7)
          if (!inside(x, z)) continue
          wants.push({
            x,
            z,
            y: 0,
            w: q.w,
            d: q.d,
            h: q.h,
            // The front faces the street.
            heading: Math.atan2(-nx, nz),
            style: q.style,
            seed: (rnd() * 1e9) | 0,
            row,
            order: rnd() + (q.style === 'tower' ? -1 : 0),
          })
        }
      }
    }
  }
  // Front row first, then by lot: a row at a time, which is the same order with far fewer comparisons.
  const sorted = [0, 1, 2].flatMap((row) =>
    wants.filter((w) => w.row === row).sort((a, b) => a.order - b.order),
  )
  const lots: Lot[] = []
  const free = (w: Want, hw: number, hd: number) => {
    const c = Math.cos(w.heading),
      s = Math.sin(w.heading),
      r = Math.hypot(hw, hd)
    for (let j = cell(w.z - r); j <= cell(w.z + r); j++)
      for (let i = cell(w.x - r); i <= cell(w.x + r); i++) {
        if (i < 0 || j < 0 || i >= m || j >= m) return false
        const dx = centre(i) - w.x,
          dz = centre(j) - w.z
        if (Math.abs(dx * c + dz * s) < hw && Math.abs(dz * c - dx * s) < hd && bits[j * m + i] & 7)
          return false
      }
    return true
  }
  // Neighbours may share a street wall, which the coarse grid cannot tell, so they are compared corner for corner.
  const beside = new Map<number, Lot[]>()
  const clashes = (a: Lot) => {
    const i = Math.floor(a.x / 100),
      j = Math.floor(a.z / 100)
    for (let u = i - 1; u <= i + 1; u++)
      for (let v = j - 1; v <= j + 1; v++)
        for (const b of beside.get(u * 4096 + v) ?? []) if (touching(a, b, 0.5)) return true
    return false
  }
  // Pavements cut some street corners, so the walkers' own paths are kept open as well.
  const joins = junctions(roads, edges)
  // A dead end widens into a turning circle where the ground allows it; houses then keep off it.
  const turning = new Map<number, number>()
  joins.arms.forEach((list, i) => {
    if (list.length !== 1) return
    const p = roads.nodes[i],
      r = list[0].half * 1.6
    for (let k = 0; k < 8; k++) {
      const x = p.x + Math.cos((k / 4) * Math.PI) * (r + 2),
        z = p.z + Math.sin((k / 4) * Math.PI) * (r + 2)
      if (bits[cell(z) * m + cell(x)] & (Occ.water | Occ.reserved)) return
    }
    turning.set(i, r)
    stampBox(p.x, p.z, r + 3.6, r + 3.6, 0, Occ.road)
  })
  const { walks, zebras } = pavements(roads, edges, joins, turning)
  // The nearest crossing on the approach can be much farther from the centre than
  // the edge of the junction, especially on boulevards and at skewed corners.
  roads.stopLines = roads.links.map((arms) => arms.map(() => 0))
  edges.forEach(({ a, b }, k) => {
    if (!zebras[k].length) return
    const length = Math.hypot(roads.nodes[a].x - roads.nodes[b].x, roads.nodes[a].z - roads.nodes[b].z)
    const stop = (end: number, other: number, distance: number) => {
      if (distance < length / 2 && distance < 33)
        roads.stopLines![end][roads.links[end].indexOf(other)] = distance + ZEBRA / 2
    }
    stop(a, b, Math.min(...zebras[k]))
    stop(b, a, length - Math.max(...zebras[k]))
  })
  const steps = new Map<number, Point[]>()
  walks.nodes.forEach((a, i) => {
    for (const j of walks.links[i]) {
      if (j < i) continue
      const b = walks.nodes[j],
        n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 4))
      for (let k = 0; k <= n; k++) {
        const q = { x: lerp(a.x, b.x, k / n), z: lerp(a.z, b.z, k / n) },
          key = Math.floor(q.x / 50) * 4096 + Math.floor(q.z / 50)
        const list = steps.get(key)
        list ? list.push(q) : steps.set(key, [q])
      }
    }
  })
  const trodden = (l: Lot) => {
    const c = Math.cos(l.heading),
      s = Math.sin(l.heading),
      i = Math.floor(l.x / 50),
      j = Math.floor(l.z / 50)
    for (let u = i - 1; u <= i + 1; u++)
      for (let v = j - 1; v <= j + 1; v++)
        for (const q of steps.get(u * 4096 + v) ?? []) {
          const dx = q.x - l.x,
            dz = q.z - l.z
          if (Math.abs(dx * c + dz * s) < l.w / 2 + 0.5 && Math.abs(dz * c - dx * s) < l.d / 2 + 0.5)
            return true
        }
    return false
  }
  for (const w of sorted) {
    if (lots.length >= def.target * DENSE) break
    if (!free(w, w.w / 2 + 0.3, w.d / 2 + 0.4) || clashes(w) || trodden(w)) continue
    const c = Math.cos(w.heading),
      s = Math.sin(w.heading)
    let low = 1e9,
      high = -1e9
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
      [0, 0],
    ]) {
      const h = ground(w.x + (u * w.w * c - v * w.d * s) / 2, w.z + (u * w.w * s + v * w.d * c) / 2)
      low = Math.min(low, h)
      high = Math.max(high, h)
    }
    if (high - low > 3.5 || low < 1.6) continue
    stampBox(w.x, w.z, w.w / 2 + 0.6, w.d / 2 + 0.6, w.heading, Occ.lot)
    const key = Math.floor(w.x / 100) * 4096 + Math.floor(w.z / 100)
    const list = beside.get(key)
    list ? list.push(w) : beside.set(key, [w])
    lots.push({
      x: w.x,
      z: w.z,
      y: low,
      w: w.w,
      d: w.d,
      h: Math.min(208, w.h + (high - low)),
      heading: w.heading,
      style: w.style,
      seed: w.seed,
    })
  }

  // ---- places: the story names, standing on the streets
  const places = {} as City['places']
  const taken = new Set<number>()
  for (const name of Object.keys(def.places) as (keyof City['places'])[]) {
    const [tx, tz] = def.places[name]
    let best = -1,
      score = Infinity
    roads.nodes.forEach((p, i) => {
      const q = Math.hypot(p.x - tx, p.z - tz)
      if (q < score && !taken.has(i) && deck(p.x, p.z) < -1e8 && roads.links[i].length > 1)
        ((score = q), (best = i))
    })
    taken.add(best)
    const p = roads.nodes[best]
    places[name] = new T.Vector3(p.x, ground(p.x, p.z) + LIFT, p.z)
  }

  // ---- trees
  const trees: number[] = []
  const tree = (x: number, z: number, scale: number, species: number) =>
    void trees.push(x, ground(x, z), z, scale, species, rnd())
  const open = (x: number, z: number, block: number) => {
    const i = cell(x),
      j = cell(z)
    return i >= 0 && j >= 0 && i < m && j < m && !(bits[j * m + i] & block)
  }
  for (const e of edges) {
    if (e.bridge >= 0) continue
    const a = roads.nodes[e.a],
      b = roads.nodes[e.b],
      len = Math.hypot(b.x - a.x, b.z - a.z),
      ux = (b.x - a.x) / len,
      uz = (b.z - a.z) / len
    const avenue = e.half > 8
    if (!avenue && rnd() > 0.72) continue
    const species = def.trees.street[Math.floor(rnd() * def.trees.street.length)]
    for (let s = 11; s < len - 9; s += avenue ? 12 : 15)
      for (const side of [1, -1]) {
        const off = e.half + 2.9,
          x = a.x + ux * s - uz * off * side,
          z = a.z + uz * s + ux * off * side
        if (open(x, z, Occ.lane | Occ.lot | Occ.water) && plazaOut(x, z) > 108)
          tree(x, z, 0.52 + rnd() * 0.5, species)
      }
  }
  for (const p of parks) {
    const formal = p.kind === 'mall'
    const step = p.kind === 'grove' ? 9.5 : formal ? 15 : 13
    for (let v = -p.rz; v <= p.rz; v += step)
      for (let u = -p.rx; u <= p.rx; u += step) {
        const ju = formal ? 0 : (rnd() - 0.5) * step,
          jv = formal ? 0 : (rnd() - 0.5) * step,
          c = Math.cos(p.angle),
          s = Math.sin(p.angle),
          x = p.x + (u + ju) * c - (v + jv) * s,
          z = p.z + (u + ju) * s + (v + jv) * c
        const k = Math.hypot((u + ju) / p.rx, (v + jv) / p.rz)
        // The pond in the middle stays open water.
        if (p.kind === 'park' && k < 0.25) continue
        if (k > 0.96 || !open(x, z, Occ.lane | Occ.water) || !dry(x, z, 10)) continue
        // Mall rows flank an open lawn; parks keep their loop paths and clearings.
        if (formal && Math.abs(u) < p.rx * 0.5) continue
        if (p.kind === 'park' && (Math.abs(k - 0.62) < 0.09 || noise(x / 38, z / 38, 31) < 0.42)) continue
        if (plazaOut(x, z) < 108) continue
        // A wood has a ragged edge and clearings, and the trees of the country round it.
        const wood = p.kind === 'grove'
        if (wood && k > 0.35 + 0.75 * noise(x / 55, z / 55, 35)) continue
        const list = wood && rnd() < 0.85 ? def.trees.forest : def.trees.park
        tree(x, z, 0.8 + rnd() * 0.6, formal ? list.at(-1)! : list[Math.floor(rnd() * list.length)])
      }
  }
  // Gardens behind houses
  for (const l of lots) {
    if (l.style !== 'home' || rnd() > 0.85) continue
    const c = Math.cos(l.heading),
      s = Math.sin(l.heading),
      u = (rnd() - 0.5) * l.w,
      v = l.d / 2 + 3 + rnd() * 3,
      x = l.x + u * c - v * s,
      z = l.z + u * s + v * c
    if (open(x, z, 15))
      tree(x, z, 0.55 + rnd() * 0.35, def.trees.park[Math.floor(rnd() * def.trees.park.length)])
  }
  // Greenery in the yards and gaps between buildings
  if (def.trees.courtyard > 0)
    for (let z = -half + 30; z < half - 30; z += 19)
      for (let x = -half + 30; x < half - 30; x += 19) {
        const tx = x + (rnd() - 0.5) * 16,
          tz = z + (rnd() - 0.5) * 16
        const k = clamp(Math.round((tx + half) / CELL), 0, n),
          l = clamp(Math.round((tz + half) / CELL), 0, n)
        if (!urban[l * (n + 1) + k] || noise(tx / 90, tz / 90, 33) > 0.35 + def.trees.courtyard * 0.4) continue
        if (
          rnd() < def.trees.courtyard &&
          open(tx, tz, 15) &&
          open(tx + 3, tz + 3, Occ.lot) &&
          open(tx - 3, tz - 3, Occ.lot)
        )
          tree(tx, tz, 0.5 + rnd() * 0.4, def.trees.park[Math.floor(rnd() * def.trees.park.length)])
      }
  // Countryside, up to a budget
  const wild: [number, number][] = []
  const spacing = 17
  for (let z = -half + 20; z < half - 20; z += spacing)
    for (let x = -half + 20; x < half - 20; x += spacing) {
      const tx = x + (rnd() - 0.5) * spacing * 0.9,
        tz = z + (rnd() - 0.5) * spacing * 0.9,
        h = ground(tx, tz)
      if (h < 2 || rnd() > def.trees.density(tx, tz, h, water(tx, tz))) continue
      if (open(tx, tz, 15) && dry(tx, tz, 8)) wild.push([tx, tz])
    }
  const budget = Math.min(20000, 35000 - trees.length / 6),
    keep = Math.min(1, budget / Math.max(1, wild.length))
  for (const [x, z] of wild)
    if (rnd() < keep)
      tree(
        x,
        z,
        (0.85 + rnd() * 0.8) / Math.sqrt(Math.max(0.55, keep)),
        def.trees.forest[Math.floor(rnd() * def.trees.forest.length)],
      )

  // ---- cars at the kerb of the wider avenues
  const parked: City['parked'] = []
  for (const [k, e] of edges.entries()) {
    if (e.bridge >= 0 || e.half < 8 || rnd() > 0.45) continue
    const a = roads.nodes[e.a],
      b = roads.nodes[e.b],
      len = Math.hypot(b.x - a.x, b.z - a.z),
      ux = (b.x - a.x) / len,
      uz = (b.z - a.z) / len
    for (let s = 16; s < len - 16; s += 8 + rnd() * 9) {
      if (parked.length >= 420) break
      const off = e.half - 1.25,
        side = rnd() < 0.5 ? 1 : -1,
        x = a.x + ux * s - uz * off * side,
        z = a.z + uz * s + ux * off * side
      // Nobody parks on a zebra, or right up to it.
      if (zebras[k].some((c) => Math.abs(s - c) < ZEBRA / 2 + 4)) continue
      parked.push({ x, z, heading: Math.atan2(ux * side, -uz * side), wide: 0.92, long: 2.2 })
    }
  }

  const height = (x: number, z: number) => {
    const b = deck(x, z),
      g = ground(x, z)
    if (b > -1e8) return Math.max(b, g) + LIFT
    const i = cell(x),
      j = cell(z)
    return i >= 0 && j >= 0 && i < m && j < m && bits[j * m + i] & Occ.lane ? g + LIFT : g
  }
  const surface = (x: number, z: number) => {
    const b = deck(x, z)
    return b > -1e8 ? Math.max(b, ground(x, z)) : ground(x, z)
  }
  walks.footHeight = (x, z, kind = walks.footing!(x, z)) =>
    surface(x, z) + (kind === 'pavement' ? PAVING : kind === 'ground' ? 0 : roadLift(3))
  return {
    spec,
    extent: spec.extent,
    palette: def.palette,
    height,
    ground,
    surface,
    water,
    roads,
    walks,
    places,
    plaza: { x: px, z: pz, y: ground(px, pz) },
    lots,
    grid: { n, y, d, urban },
    occ: { m, bits },
    edges,
    bridges,
    parks,
    yards,
    trees: new Float32Array(trees),
    parked,
    zebras,
    turning,
  }
}
