/** Terrain mesh and its material map, the yards inside the blocks, quay walls, countryside and shore map. */
import * as T from 'three'
import type { Context } from '../contract'
import { clamp, lerp, random, smooth } from '../util'
import { makeQuays } from './quays'
import { CELL, defs, noise, Occ, FINE, type Layout } from './plan'
import { Grow } from './grow'

// ---- the photographs every ground surface is made of

/** Index into the texture array. */
export const Layer = {
  grass: 0,
  dry: 1,
  soil: 2,
  gravel: 3,
  asphalt: 4,
  road: 5,
  slabs: 6,
  pavers: 7,
  sand: 8,
  rock: 9,
  snow: 10,
  concrete: 11,
} as const
const PICTURES = [
  'gnd_grass',
  'gnd_drygrass',
  'gnd_soil',
  'gnd_gravel',
  'gnd_asphalt',
  'gnd_road',
  'gnd_slabs',
  'concrete_pavers',
  'coast_sand_01',
  'aerial_rocks_02',
  'gnd_snow',
  'concrete_floor_worn_001',
]
const SIDE = 512
type Pictures = { texture: T.DataArrayTexture; mean: T.Vector3[]; noise: T.DataTexture }
const cache = new WeakMap<object, Pictures>()
const linear = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255
  return c < 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
})

/** All ground pictures in one sampler, brightness kept in alpha as a height for blending. */
export function layers(assets: Record<string, T.Texture>): Pictures {
  let out = cache.get(assets)
  if (out) return out
  const data = new Uint8Array(SIDE * SIDE * 4 * PICTURES.length)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIDE
  const g = canvas.getContext('2d', { willReadFrequently: true })!
  const mean = PICTURES.map((name, n) => {
    const image = assets[name + '_col']?.image as CanvasImageSource | undefined
    g.fillStyle = '#808080'
    g.fillRect(0, 0, SIDE, SIDE)
    if (image) g.drawImage(image, 0, 0, SIDE, SIDE)
    const px = g.getImageData(0, 0, SIDE, SIDE).data,
      at = n * SIDE * SIDE * 4,
      sum = new T.Vector3()
    for (let o = 0; o < px.length; o += 4) {
      data[at + o] = px[o]
      data[at + o + 1] = px[o + 1]
      data[at + o + 2] = px[o + 2]
      data[at + o + 3] = (px[o] * 3 + px[o + 1] * 6 + px[o + 2]) / 10
      sum.x += linear[px[o]]
      sum.y += linear[px[o + 1]]
      sum.z += linear[px[o + 2]]
    }
    return sum.divideScalar(SIDE * SIDE)
  })
  const texture = new T.DataArrayTexture(data, SIDE, SIDE, PICTURES.length)
  texture.colorSpace = T.SRGBColorSpace
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.needsUpdate = true
  // Random values read back through the sampler are value noise at the price of one look-up.
  const rnd = random(977),
    grain = new Uint8Array(256 * 256 * 4)
  for (let i = 0; i < grain.length; i++) grain[i] = rnd() * 256
  const value = new T.DataTexture(grain, 256, 256)
  value.wrapS = value.wrapT = T.RepeatWrapping
  value.magFilter = value.minFilter = T.LinearFilter
  value.needsUpdate = true
  cache.set(assets, (out = { texture, mean, noise: value }))
  return out
}

/** The street lamps' light, for every surface that lies on the ground. The streets fill it in. */
export const lamplight = {
  lampMap: { value: null as T.Texture | null },
  lampPower: { value: 0 },
  lampSize: { value: 1 },
}
/** Follows the surface's own colour, so lit asphalt still looks like asphalt. */
export const LAMPS = `#include <emissivemap_fragment>
if(lampPower>.01)totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.67,.36)*lampPower*textureLod(lampMap,vW.xz/lampSize+.5,0.).g;`

/** 1 on Low: one look-up for each picture instead of two. */
export const lean = { value: 0 }

/** Shared by the ground, the yards and the streets. `ratio` is a picture divided by its own average. */
export const GROUND_GLSL = `
uniform sampler2D lampMap;uniform float lampPower,lampSize;uniform highp sampler2DArray layers;uniform sampler2D grain;uniform vec3 mean[12];uniform float wet,lean;
float gh(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float gn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return textureLod(grain,(i+f+.5)/256.,0.).r;}
float band(float x,float a,float b,float w){return clamp((x-a)/w+.5,0.,1.)*clamp((b-x)/w+.5,0.,1.);}
// Two sizes of the same picture, swapped by slow noise, so no repeat shows from the air.
vec4 ratio(int i,vec2 p,float s){
 vec4 c=texture(layers,vec3(p/s,float(i)));
 // Laid stones keep their straight joints; turning a second copy over them would not.
 if(lean<.5&&i!=6&&i!=7)c=mix(c,texture(layers,vec3(mat2(.8,.6,-.6,.8)*p/(s*4.3)+.37,float(i))),.25+.5*smoothstep(.3,.7,gn(p/(s*2.3))));
 // Stones in the soil catch the eye, so their repeat shows first; from far off every picture fades to its own average.
 if(i==2)c.rgb=mix(mean[i],min(c.rgb,mean[i]*1.45),.65);
 c.rgb=mix(c.rgb,mean[i],.6*smoothstep(.02,.1,length(fwidth(p))/s));
 return vec4(c.rgb/max(vec3(.005),mean[i]),c.a);
}
// One look-up, for surfaces whose repeat is hidden by everything painted on them.
vec3 one(int i,vec2 p,float s){return texture(layers,vec3(p/s,float(i))).rgb/max(vec3(.005),mean[i]);}
vec3 surf(vec3 tone,vec3 r,float chroma){return tone*clamp(mix(vec3(dot(r,vec3(.3,.6,.1))),r,chroma),.25,2.4);}
`

/** Linear colours each photograph is tinted to, so every city keeps its own light and soil. */
export function tones(plan: Layout) {
  const pal = plan.palette
  const c = (hex: string, grey = 0, k = 1) => {
    const t = new T.Color(hex),
      l = t.r * 0.3 + t.g * 0.6 + t.b * 0.1
    return t.lerp(new T.Color(l, l, l), grey).multiplyScalar(k)
  }
  const grass = c(pal.grass, 0.4, 0.82),
    soil = c(pal.soil, 0.15, 0.95),
    paving = c(pal.paving, 0.4, 0.62)
  return [
    grass,
    grass.clone().lerp(soil, 0.45).multiplyScalar(1.2),
    soil,
    paving.clone().lerp(soil, 0.35),
    c('#77746f'),
    c('#56565a'),
    paving,
    paving.clone().multiplyScalar(0.85),
    c(pal.beach, 0.05),
    c(pal.rock, 0.1),
    c('#cdd2d9'),
    c('#8f8c86'),
  ]
}

// ---- what grows where

const SPLAT = 1024
/** Groups of ground cover, in the order of the splat channels. */
const COVER = [
  Layer.grass,
  Layer.dry,
  Layer.soil,
  Layer.gravel,
  Layer.asphalt,
  Layer.slabs,
  Layer.sand,
  Layer.rock,
  Layer.snow,
  Layer.pavers,
]

function splatMaps(plan: Layout) {
  const half = plan.extent / 2,
    px = plan.extent / SPLAT,
    { n, y, d, urban } = plan.grid,
    def = defs[plan.spec.id]
  const desert = plan.spec.id === 'saffron',
    snowy = plan.spec.id === 'vesta' || plan.spec.id === 'narrows',
    sandy = plan.spec.id === 'selene' || plan.spec.id === 'caldera' || plan.spec.id === 'delta'
  const a = new Uint8Array(SPLAT * SPLAT * 4),
    b = new Uint8Array(SPLAT * SPLAT * 4),
    c = new Uint8Array(SPLAT * SPLAT * 4)
  const w = new Float32Array(10)
  const mix = (i: number, t: number) => {
    if (t <= 0) return
    for (let k = 0; k < 10; k++) w[k] *= 1 - t
    w[i] += t
  }
  for (let j = 0, o = 0; j < SPLAT; j++) {
    const z = (j + 0.5) * px - half,
      gz = clamp((z + half) / CELL, 0, n - 0.001),
      j0 = gz | 0,
      fz = gz - j0
    for (let i = 0; i < SPLAT; i++, o += 4) {
      const x = (i + 0.5) * px - half,
        gx = clamp((x + half) / CELL, 0, n - 0.001),
        i0 = gx | 0,
        fx = gx - i0,
        k = j0 * (n + 1) + i0
      const h = lerp(lerp(y[k], y[k + 1], fx), lerp(y[k + n + 1], y[k + n + 2], fx), fz)
      const shore = lerp(lerp(d[k], d[k + 1], fx), lerp(d[k + n + 1], d[k + n + 2], fx), fz)
      const steep =
        Math.max(
          Math.abs(lerp(y[k + 1] - y[k], y[k + n + 2] - y[k + n + 1], fz)),
          Math.abs(lerp(y[k + n + 1] - y[k], y[k + n + 2] - y[k + 1], fx)),
        ) / CELL
      const big = noise(x / 190, z / 190, 41),
        mid = noise(x / 37, z / 37, 42),
        fine = noise(x / 11, z / 11, 43)
      w.fill(0)
      if (desert) {
        w[2] = 1
        mix(6, smooth(0.4, 0.75, noise(x / 85, z / 25, 44)) * 0.85)
        mix(1, smooth(0.64, 0.82, big * 0.6 + mid * 0.4) * 0.7)
        mix(3, smooth(0.55, 0.8, fine) * 0.4)
      } else {
        w[0] = 1
        mix(1, smooth(0.36, 0.66, big * 0.5 + mid * 0.5))
        mix(2, smooth(0.6, 0.82, mid * 0.6 + fine * 0.4) * 0.9)
      }
      if (urban[k]) {
        // What shows between the yards: setts, grit and trodden earth.
        mix(9, smooth(0.3, 0.55, mid) * 0.9)
        mix(3, smooth(0.45, 0.6, fine) * 0.8)
        mix(2, smooth(0.62, 0.75, noise(x / 23, z / 23, 49)) * 0.6)
      }
      if (shore < (sandy ? 46 : 16) && (!urban[k] || shore < 8))
        mix(6, smooth(sandy ? 46 : 16, sandy ? 26 : 6, shore + (fine - 0.5) * 14))
      mix(7, smooth(0.34, 0.72, steep + (mid - 0.5) * 0.22))
      if (h > 120) mix(7, smooth(150, 290, h + (big - 0.5) * 140) * (snowy ? 0.75 : 0.6))
      if (snowy && h > 260) mix(8, smooth(330, 440, h + (big - 0.5) * 160 + (mid - 0.5) * 50 - steep * 45))
      else if (h > 180) mix(3, smooth(200, 330, h) * 0.7)
      const gap = def.gap?.(x, z) ?? 99
      let dark = 0
      if (gap < 14) {
        // Pale sandy edges, a darker braided bed and boulders
        mix(6, smooth(14, 2, gap))
        mix(3, smooth(2, -12, gap) * 0.8)
        dark = smooth(2, -12, gap) * 0.45
        if (gap < -4 && fine > 0.7) mix(7, 0.7)
      }
      if (h < 0) dark = Math.max(dark, smooth(0, -9, h) * 0.8)
      for (let q = 0; q < 4; q++) {
        a[o + q] = w[q] * 255
        b[o + q] = w[q + 4] * 255
      }
      c[o] = w[8] * 255
      c[o + 1] = w[9] * 255
      c[o + 2] = dark * 255
      c[o + 3] = 255
    }
  }
  const texture = (data: Uint8Array) => {
    const t = new T.DataTexture(data, SPLAT, SPLAT)
    t.magFilter = T.LinearFilter
    t.minFilter = T.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.needsUpdate = true
    return t
  }
  return { maps: [texture(a), texture(b), texture(c)], data: [a, b, c] }
}

/** Soft contact shade round every building; it stays when the far geometry loses its shadows. */
function contact(plan: Layout) {
  const size = 2048,
    half = plan.extent / 2,
    px = plan.extent / size,
    data = new Uint8Array(size * size).fill(255)
  for (const lot of plan.lots) {
    const w = lot.w * 0.5,
      d = lot.d * 0.5,
      span = Math.min(12, 3 + 0.24 * lot.h)
    const cos = Math.cos(lot.heading),
      sin = Math.sin(lot.heading)
    const r = Math.hypot(w, d) + span
    const x0 = Math.max(0, Math.floor((lot.x - r + half) / px)),
      x1 = Math.min(size - 1, Math.ceil((lot.x + r + half) / px))
    const z0 = Math.max(0, Math.floor((lot.z - r + half) / px)),
      z1 = Math.min(size - 1, Math.ceil((lot.z + r + half) / px))
    for (let j = z0; j <= z1; j++) {
      const z = (j + 0.5) * px - half - lot.z
      for (let i = x0; i <= x1; i++) {
        const x = (i + 0.5) * px - half - lot.x
        const u = Math.max(0, Math.abs(x * cos + z * sin) - w)
        const v = Math.max(0, Math.abs(z * cos - x * sin) - d)
        const dist = u * u + v * v
        if (dist > span * span) continue
        const cap = 1 - Math.sqrt(dist) / span
        const k = 255 * (1 - 0.45 * cap * cap)
        const o = j * size + i
        if (k < data[o]) data[o] = k
      }
    }
  }
  const t = new T.DataTexture(data, size, size, T.RedFormat)
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

// ---- the yards: every open piece of a block gets a use

export const Yard = {
  parking: 0,
  court: 1,
  garden: 2,
  plots: 3,
  sport: 4,
  gravel: 5,
  lawn: 6,
  play: 7,
  drive: 8,
  apron: 9,
  plaza: 10,
  market: 11,
  park: 12,
  mall: 13,
  rail: 14,
  path: 15,
} as const
/** A turned rectangle: `u` runs along (cos a, sin a), `v` along (-sin a, cos a). */
export type Parcel = { x: number; z: number; a: number; hw: number; hd: number; kind: number; seed: number }
export type Item = { x: number; z: number; a: number; len?: number; seed: number }
export type Blocks = {
  parcels: Parcel[]
  cars: Item[]
  sheds: Item[]
  fences: Item[]
  bins: Item[]
  stalls: Item[]
}
const planned = new WeakMap<Layout, Blocks>()
/** Parking rows repeat every 16 m across a lot: bays, aisle, bays. The shader paints the same figures. */
const BAY = 2.6

export function blocks(plan: Layout): Blocks {
  let out = planned.get(plan)
  if (out) return out
  out = { parcels: [], cars: [], sheds: [], fences: [], bins: [], stalls: [] }
  const { parcels, cars, sheds, fences, bins, stalls } = out
  const rnd = random(plan.spec.seed + 771)
  const half = plan.extent / 2,
    S = 2,
    m = Math.ceil(plan.extent / S),
    used = new Uint8Array(m * m),
    { urban, n } = plan.grid,
    { bits, m: om } = plan.occ
  // Nine million squares in the widest city: which terrain and occupancy column each lies in is worked out once.
  const terrain = Int32Array.from({ length: m }, (_, i) => Math.min(n, Math.round(((i + 0.5) * S) / CELL))),
    occupancy = Int32Array.from({ length: m }, (_, i) => Math.min(om - 1, Math.floor(((i + 0.5) * S) / FINE)))
  for (let j = 0, o = 0; j < m; j++) {
    const gj = terrain[j] * (n + 1),
      oj = occupancy[j] * om
    for (let i = 0; i < m; i++, o++)
      if (!urban[gj + terrain[i]] || bits[oj + occupancy[i]] & (Occ.water | Occ.reserved)) used[o] = 1
  }
  /** Marks every square whose middle lies inside the turned rectangle. */
  const stamp = (cx: number, cz: number, hw: number, hd: number, a: number, bit = 1) => {
    const c = Math.cos(a),
      s = Math.sin(a),
      r = Math.hypot(hw, hd),
      i0 = Math.max(0, Math.floor((cx - r + half) / S)),
      i1 = Math.min(m - 1, Math.floor((cx + r + half) / S)),
      j1 = Math.min(m - 1, Math.floor((cz + r + half) / S))
    for (let j = Math.max(0, Math.floor((cz - r + half) / S)); j <= j1; j++) {
      const dz = (j + 0.5) * S - half - cz
      for (let i = i0; i <= i1; i++) {
        const dx = (i + 0.5) * S - half - cx
        if (Math.abs(dx * c + dz * s) < hw && Math.abs(dz * c - dx * s) < hd) used[j * m + i] |= bit
      }
    }
  }
  const { nodes } = plan.roads
  for (const e of plan.edges) {
    const p = nodes[e.a],
      q = nodes[e.b]
    stamp(
      (p.x + q.x) / 2,
      (p.z + q.z) / 2,
      Math.hypot(q.x - p.x, q.z - p.z) / 2 + 2,
      e.half + 3.9,
      Math.atan2(q.z - p.z, q.x - p.x),
    )
  }
  for (const l of plan.lots) stamp(l.x, l.z, l.w / 2 + 0.5, l.d / 2 + 0.5, l.heading)
  for (let i = 0; i < plan.trees.length; i += 6) stamp(plan.trees[i], plan.trees[i + 2], 2, 2, 0, 2)

  const free = (x: number, z: number, block = 1) => {
    const i = Math.floor((x + half) / S),
      j = Math.floor((z + half) / S)
    return i >= 0 && j >= 0 && i < m && j < m && !(used[j * m + i] & block)
  }
  /** Whether the strip of the rectangle from (u0,v0) to (u1,v1) is open. */
  const clear = (
    cx: number,
    cz: number,
    c: number,
    s: number,
    u0: number,
    u1: number,
    v0: number,
    v1: number,
  ) => {
    for (let v = v0; ; v = Math.min(v1, v + 1.7)) {
      for (let u = u0; ; u = Math.min(u1, u + 1.7)) {
        if (!free(cx + u * c - v * s, cz + u * s + v * c)) return false
        if (u >= u1) break
      }
      if (v >= v1) return true
    }
  }
  const treed = (p: Parcel) => {
    const c = Math.cos(p.a),
      s = Math.sin(p.a)
    for (let v = -p.hd + 1; v < p.hd; v += 2)
      for (let u = -p.hw + 1; u < p.hw; u += 2)
        if (!free(p.x + u * c - v * s, p.z + u * s + v * c, 2)) return true
    return false
  }
  const at = (p: Parcel, u: number, v: number) => ({
    x: p.x + u * Math.cos(p.a) - v * Math.sin(p.a),
    z: p.z + u * Math.sin(p.a) + v * Math.cos(p.a),
  })
  /** Fills a parcel with its use: paint is left to the shader, things that stand up are listed here. */
  const furnish = (p: Parcel, block = true) => {
    if (block) stamp(p.x, p.z, p.hw + 0.4, p.hd + 0.4, p.a)
    parcels.push(p)
    const w = p.hw * 2,
      d = p.hd * 2
    if (p.kind === Yard.parking) {
      for (let row = 0; ; row++) {
        const r = Math.floor(row / 2) * 16 + (row & 1 ? 11 : 0)
        if (r + 5 > d) break
        for (let k = 0; (k + 1) * BAY <= w; k++)
          if (rnd() < 0.6)
            cars.push({
              ...at(p, -p.hw + (k + 0.5) * BAY + (rnd() - 0.5) * 0.3, -p.hd + r + 2.5 + (rnd() - 0.5) * 0.35),
              a: p.a + (rnd() < 0.5 ? Math.PI : 0) + (rnd() - 0.5) * 0.04,
              seed: rnd(),
            })
      }
    } else if (p.kind === Yard.garden) {
      fences.push({ ...at(p, 0, p.hd - 0.1), a: p.a, len: w, seed: rnd() })
      for (const side of [-1, 1])
        fences.push({ ...at(p, side * (p.hw - 0.1), 0), a: p.a + Math.PI / 2, len: d, seed: rnd() })
      if (rnd() < 0.5 && d > 6)
        sheds.push({
          ...at(p, (rnd() < 0.5 ? -1 : 1) * (p.hw - 1.7), p.hd - 1.6),
          a: p.a,
          seed: rnd(),
        })
    } else if (p.kind === Yard.plots) {
      for (let u = -p.hw + 3; u < p.hw - 2; u += 7)
        if (rnd() < 0.45)
          sheds.push({ ...at(p, u, (rnd() < 0.5 ? -1 : 1) * (p.hd - 1.6)), a: p.a, seed: rnd() })
    } else if (p.kind === Yard.court || p.kind === Yard.apron || p.kind === Yard.gravel) {
      for (let i = 0; i < (w * d) / 90; i++)
        if (rnd() < 0.3) {
          // Bins, crates and plant stand against the edges.
          const side = rnd() < 0.5 ? -1 : 1,
            along = rnd() < 0.5
          bins.push({
            ...at(
              p,
              along ? (rnd() - 0.5) * (w - 2) : side * (p.hw - 0.9),
              along ? side * (p.hd - 0.9) : (rnd() - 0.5) * (d - 2),
            ),
            a: p.a + (along ? 0 : Math.PI / 2),
            seed: rnd(),
          })
        }
      // Courts that are plain tarmac in the shader get used as such.
      if ((p.kind !== Yard.court || (p.seed * 23) % 1 < 0.3) && w > 9 && d > 9)
        for (let i = 0; i < 4; i++)
          if (rnd() < 0.4)
            cars.push({
              ...at(p, (rnd() - 0.5) * (w - 6), -p.hd + 2.7),
              a: p.a + (rnd() - 0.5) * 0.2,
              seed: rnd(),
            })
    }
  }

  const market = plan.places.market
  // The signature plaza, parks and working yards come first; nothing else may cover them.
  furnish({ x: plan.plaza.x, z: plan.plaza.z, a: 0, hw: 81, hd: 81, kind: Yard.plaza, seed: 0 }, false)
  for (const p of plan.parks)
    if (p.kind !== 'grove')
      furnish(
        {
          x: p.x,
          z: p.z,
          a: p.angle,
          hw: p.rx,
          hd: p.rz,
          kind: p.kind === 'mall' ? Yard.mall : Yard.park,
          seed: rnd(),
        },
        false,
      )
  for (const q of plan.yards)
    furnish({ x: q.x, z: q.z, a: q.angle, hw: q.w / 2, hd: q.d / 2, kind: Yard.rail, seed: rnd() }, false)

  const level = (x: number, z: number, r: number) => {
    const h = plan.ground(x, z)
    return h > 1.6 && Math.abs(plan.ground(x + r, z) - h) < 1.8 && Math.abs(plan.ground(x, z + r) - h) < 1.8
  }
  /** Grows a rectangle from a seed point while the ground stays open. */
  const grow = (x: number, z: number, a: number, maxW: number, maxD: number) => {
    const c = Math.cos(a),
      s = Math.sin(a)
    let u0 = -2,
      u1 = 2,
      v0 = -2,
      v1 = 2
    if (!clear(x, z, c, s, u0, u1, v0, v1)) return null
    for (let open = 15, side = 0; open; side = (side + 1) & 3) {
      if (!(open & (1 << side))) continue
      const ok =
        side === 0
          ? u1 - u0 < maxW && clear(x, z, c, s, u1 + 0.2, u1 + 1.6, v0, v1)
          : side === 1
            ? v1 - v0 < maxD && clear(x, z, c, s, u0, u1, v1 + 0.2, v1 + 1.6)
            : side === 2
              ? u1 - u0 < maxW && clear(x, z, c, s, u0 - 1.6, u0 - 0.2, v0, v1)
              : v1 - v0 < maxD && clear(x, z, c, s, u0, u1, v0 - 1.6, v0 - 0.2)
      if (!ok) {
        open &= ~(1 << side)
        continue
      }
      if (side === 0) u1 += 1.6
      else if (side === 1) v1 += 1.6
      else if (side === 2) u0 -= 1.6
      else v0 -= 1.6
    }
    const u = (u0 + u1) / 2,
      v = (v0 + v1) / 2
    return { x: x + u * c - v * s, z: z + u * s + v * c, a, hw: (u1 - u0) / 2, hd: (v1 - v0) / 2 }
  }

  // The market square: cobbles with a few rows of stalls, on the largest open ground near its name.
  {
    let count = 0
    for (let ring = 8; ring < 110 && count < 26; ring += 9)
      for (let i = 0; i < 14 && count < 26; i++) {
        const q = (i / 14) * Math.PI * 2 + ring,
          x = market.x + Math.cos(q) * ring,
          z = market.z + Math.sin(q) * ring
        const g = grow(x, z, 0, 34, 24)
        if (!g || g.hw < 6 || g.hd < 4.5 || !level(x, z, 8)) continue
        const p: Parcel = { ...g, kind: Yard.market, seed: rnd() }
        furnish(p)
        for (let v = -p.hd + 3; v <= p.hd - 2.5 && count < 26; v += 7)
          for (let u = -p.hw + 3; u <= p.hw - 2.5 && count < 26; u += 4.3)
            if (rnd() < 0.72) {
              stalls.push({ ...at(p, u + (rnd() - 0.5) * 0.7, v + (rnd() - 0.5) * 0.5), a: p.a, seed: rnd() })
              count++
            }
      }
  }

  // Each building claims its own ground: forecourt, back yard and, for houses, a drive.
  for (const l of plan.lots) {
    const c = Math.cos(l.heading),
      s = Math.sin(l.heading)
    const local = (u: number, v: number, hw: number, hd: number, kind: number) => {
      const p = {
        x: l.x + u * c - v * s,
        z: l.z + u * s + v * c,
        a: l.heading,
        hw,
        hd,
        kind,
        seed: rnd(),
      }
      return p
    }
    const fits = (u0: number, u1: number, v0: number, v1: number) => clear(l.x, l.z, c, s, u0, u1, v0, v1)
    const home = l.style === 'home',
      works = l.style === 'factory'
    // Between the front wall and the pavement
    furnish(local(0, -l.d / 2 - 0.8, l.w / 2, 0.8, home ? Yard.lawn : Yard.court), false)
    if (home) furnish(local((rnd() - 0.5) * l.w * 0.4, -l.d / 2 - 0.8, 0.7, 0.85, Yard.path), false)
    let drive = 0
    if (home && rnd() < 0.7) {
      drive = rnd() < 0.5 ? 1 : -1
      const u = drive * (l.w / 2 + 2.2)
      if (fits(u - 1.4, u + 1.4, -l.d / 2 + 0.2, l.d / 2 - 1)) {
        const p = local(u, -0.8, 1.55, l.d / 2 + 0.8, Yard.drive)
        furnish(p)
        if (rnd() < 0.7) cars.push({ ...at(p, 0, -p.hd + 3.6 + rnd() * 2), a: l.heading, seed: rnd() })
      }
    }
    const back = l.d / 2 + 1
    let deep = 0
    while (deep < (home ? 14 : 22) && fits(-l.w / 2 + 0.5, l.w / 2 - 0.5, back + deep, back + deep + 2))
      deep += 2
    if (deep < 4) continue
    const r = rnd()
    const kind = home
      ? r < 0.82
        ? Yard.garden
        : Yard.plots
      : works
        ? Yard.apron
        : deep >= 6 && l.w > 10 && r < 0.55
          ? Yard.parking
          : r < 0.85
            ? Yard.court
            : Yard.gravel
    const p = local(0, back + deep / 2, l.w / 2 - 0.3, deep / 2, kind)
    if (p.kind === Yard.parking && treed(p)) p.kind = Yard.court
    furnish(p)
  }

  // Everything still open is split into yards, courts, car parks and pitches.
  const nearby = new Map<number, (typeof plan.lots)[number][]>()
  for (const l of plan.lots) {
    const key = Math.floor(l.x / 80) * 4096 + Math.floor(l.z / 80)
    const list = nearby.get(key)
    list ? list.push(l) : nearby.set(key, [l])
  }
  const neighbour = (x: number, z: number) => {
    let best: (typeof plan.lots)[number] | undefined,
      score = 1e9
    const i = Math.floor(x / 80),
      j = Math.floor(z / 80)
    // (the root is taken only of a building that might be the nearest yet)
    let most = Infinity
    for (let u = i - 1; u <= i + 1; u++)
      for (let v = j - 1; v <= j + 1; v++)
        for (const l of nearby.get(u * 4096 + v) ?? []) {
          const dx = l.x - x,
            dz = l.z - z
          if (dx * dx + dz * dz > most) continue
          const q = Math.hypot(dx, dz)
          if (q < score) ((score = q), (best = l), (most = q * q * 1.000000001))
        }
    return best
  }
  for (const [step, min] of [
    [13, 5],
    [7, 2.6],
  ])
    for (let z = -half + 5; z < half - 5; z += step)
      for (let x = -half + 5; x < half - 5; x += step) {
        const jx = x + (rnd() - 0.5) * step,
          jz = z + (rnd() - 0.5) * step
        if (!free(jx, jz)) continue
        const lot = neighbour(jx, jz)
        if (!lot) continue
        const g = grow(jx, jz, lot.heading, 16 + rnd() * 22, 14 + rnd() * 18)
        if (!g || g.hw < min || g.hd < min || !level(g.x, g.z, Math.min(g.hw, g.hd))) continue
        const r = rnd(),
          big = g.hw > 7.5 && g.hd > 7.5,
          home = lot.style === 'home',
          works = lot.style === 'factory'
        const kind = works
          ? r < 0.45
            ? Yard.apron
            : r < 0.7
              ? Yard.parking
              : Yard.gravel
          : home
            ? r < 0.34
              ? Yard.garden
              : r < 0.56
                ? Yard.plots
                : r < 0.66 && big
                  ? Yard.sport
                  : r < 0.76
                    ? Yard.play
                    : r < 0.86
                      ? Yard.gravel
                      : Yard.lawn
            : r < 0.36
              ? Yard.parking
              : r < 0.55
                ? Yard.court
                : r < 0.62 && big
                  ? Yard.sport
                  : r < 0.68
                    ? Yard.play
                    : r < 0.8
                      ? Yard.gravel
                      : r < 0.88
                        ? Yard.plots
                        : Yard.lawn
        const p: Parcel = { ...g, kind, seed: rnd() }
        if ((kind === Yard.sport || kind === Yard.parking) && treed(p)) p.kind = Yard.lawn
        if (p.kind === Yard.sport) {
          p.hw = Math.min(p.hw, 14)
          p.hd = Math.min(p.hd, 9)
        }
        furnish(p)
      }
  planned.set(plan, out)
  return out
}

// ---- decals that lie exactly on the terrain triangles

/** A polygon while it is being clipped: x, z, u, v for each corner, in scratch space used again and again. */
type Shape = Float64Array
/** How far a corner lies on the kept side of one edge of the terrain cell at (x, z), or of its diagonal. */
function side(edge: number, px: number, pz: number, x: number, z: number) {
  if (edge === 0) return px - x
  if (edge === 1) return x + CELL - px
  if (edge === 2) return pz - z
  if (edge === 3) return z + CELL - pz
  return (edge === 4 ? -1 : 1) * ((px - x + pz - z) / CELL - 1)
}
/** Cuts the first `count` corners of `from` along one edge into `to`; says how many corners are left. */
function cut(from: Shape, count: number, to: Shape, edge: number, x: number, z: number) {
  let out = 0
  if (!count) return out
  let u = side(edge, from[0], from[1], x, z)
  const first = u
  for (let i = 0; i < count; i++) {
    const a = i * 4,
      b = i + 1 < count ? a + 4 : 0,
      v = b ? side(edge, from[b], from[b + 1], x, z) : first
    if (u >= 0) {
      for (let k = 0; k < 4; k++) to[out * 4 + k] = from[a + k]
      out++
    }
    if (u >= 0 !== v >= 0) {
      const t = u / (u - v)
      for (let k = 0; k < 4; k++) to[out * 4 + k] = from[a + k] + (from[b + k] - from[a + k]) * t
      out++
    }
    u = v
  }
  return out
}

function decals(plan: Layout, parcels: Parcel[]) {
  const half = plan.extent / 2,
    { n, y } = plan.grid
  type Bin = {
    pos: Grow<Float32Array>
    local: Grow<Float32Array>
    info: Grow<Float32Array>
    index: Grow<Uint32Array>
  }
  const bins = new Map<string, Bin>()
  // A park's 48 corners can gain one with each of the five cuts.
  const shape = () => new Float64Array(64 * 4),
    quad = shape(),
    west = shape(),
    east = shape(),
    north = shape(),
    cell = shape(),
    tri = shape()
  for (const p of parcels) {
    const key = `${Math.floor(p.x / 1100)}:${Math.floor(p.z / 1100)}`
    let bin = bins.get(key)
    if (!bin)
      bins.set(
        key,
        (bin = {
          pos: new Grow(Float32Array),
          local: new Grow(Float32Array),
          info: new Grow(Float32Array),
          index: new Grow(Uint32Array),
        }),
      )
    const c = Math.cos(p.a),
      s = Math.sin(p.a)
    // Parks are ellipses, everything else a rectangle. Each corner: x, z, u, v
    const corners = p.kind === Yard.park ? 48 : 4
    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity
    for (let i = 0; i < corners; i++) {
      let u: number, v: number
      if (p.kind === Yard.park) {
        const t = (i / 48) * Math.PI * 2
        u = Math.cos(t) * p.hw
        v = Math.sin(t) * p.hd
      } else {
        u = i === 1 || i === 2 ? p.hw : -p.hw
        v = i < 2 ? -p.hd : p.hd
      }
      const qx = p.x + u * c - v * s,
        qz = p.z + u * s + v * c
      quad[i * 4] = qx
      quad[i * 4 + 1] = qz
      quad[i * 4 + 2] = u
      quad[i * 4 + 3] = v
      minX = Math.min(minX, qx)
      maxX = Math.max(maxX, qx)
      minZ = Math.min(minZ, qz)
      maxZ = Math.max(maxZ, qz)
    }
    const i0 = clamp(Math.floor((minX + half) / CELL), 0, n - 1),
      i1 = clamp(Math.floor((maxX + half) / CELL), 0, n - 1),
      j0 = clamp(Math.floor((minZ + half) / CELL), 0, n - 1),
      j1 = clamp(Math.floor((maxZ + half) / CELL), 0, n - 1)
    // Later parcels sit a hair higher than the parks and squares below them.
    const lift =
      p.kind === Yard.plaza || p.kind === Yard.park || p.kind === Yard.mall
        ? 0.02
        : p.kind === Yard.path
          ? 0.05
          : 0.035
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = i * CELL - half,
          z = j * CELL - half
        const h00 = y[j * (n + 1) + i],
          h10 = y[j * (n + 1) + i + 1],
          h01 = y[(j + 1) * (n + 1) + i],
          h11 = y[(j + 1) * (n + 1) + i + 1]
        let count = cut(quad, corners, west, 0, x, z)
        count = cut(west, count, east, 1, x, z)
        count = cut(east, count, north, 2, x, z)
        count = cut(north, count, cell, 3, x, z)
        if (count < 3) continue
        for (const upper of [false, true]) {
          const found = cut(cell, count, tri, upper ? 5 : 4, x, z)
          if (found < 3) continue
          const first = bin.pos.length / 3
          let at = bin.pos.room(found * 3),
            own = bin.local.room(found * 4),
            kind = bin.info.room(found * 2)
          for (let q = 0; q < found * 4; q += 4) {
            const fx = (tri[q] - x) / CELL,
              fz = (tri[q + 1] - z) / CELL
            const h = upper
              ? h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz)
              : h00 + (h10 - h00) * fx + (h01 - h00) * fz
            bin.pos.data[at++] = tri[q]
            bin.pos.data[at++] = h + lift
            bin.pos.data[at++] = tri[q + 1]
            bin.local.data[own++] = tri[q + 2]
            bin.local.data[own++] = tri[q + 3]
            bin.local.data[own++] = p.hw
            bin.local.data[own++] = p.hd
            bin.info.data[kind++] = p.kind
            bin.info.data[kind++] = p.seed
          }
          // The parcel's corners turn from +u to +v, which looks clockwise from above.
          let o = bin.index.room((found - 2) * 3)
          for (let k = 2; k < found; k++) {
            bin.index.data[o++] = first
            bin.index.data[o++] = first + k
            bin.index.data[o++] = first + k - 1
          }
        }
      }
  }
  return [...bins.values()].map((b) => {
    const g = new T.BufferGeometry(),
      count = b.pos.length / 3
    g.setAttribute('position', new T.BufferAttribute(b.pos.cut(), 3))
    const normal = new Float32Array(b.pos.length)
    for (let i = 1; i < normal.length; i += 3) normal[i] = 1
    g.setAttribute('normal', new T.BufferAttribute(normal, 3))
    g.setAttribute('local', new T.BufferAttribute(b.local.cut(), 4))
    g.setAttribute('info', new T.BufferAttribute(b.info.cut(), 2))
    // two bytes a number where the corners allow, as three.js would choose
    g.setIndex(new T.BufferAttribute(count > 65535 ? b.index.cut() : new Uint16Array(b.index.cut()), 1))
    g.computeBoundingSphere()
    return g
  })
}

const YARDS = `
varying vec4 vLocal;varying vec2 vInfo;varying vec3 vW;
uniform sampler2D ao;uniform float extent;uniform vec3 tone[12];
float line(float d,float half_,float w){return clamp((half_-abs(d))/w+.5,0.,1.)*min(1.,2.*half_/w);}
`
const YARD_MAIN = `
float u=vLocal.x,v=vLocal.y,hw=vLocal.z,hd=vLocal.w;int kind=int(vInfo.x+.5);float seed=vInfo.y;
vec2 p=vW.xz,q=vec2(u,v);float w=max(length(fwidth(q))*.7,.002);
float edge=min(hw-abs(u),hd-abs(v));float big=gn(p/13.+seed*40.),fine=gn(p/2.3);
vec3 c;float rough=.93;
if(kind==0){
 c=surf(tone[4]*(.62+.3*seed),ratio(4,p,7.).rgb,.3);
 float r=mod(v+hd,16.),row=(r<5.?1.:0.)+(r>11.?1.:0.);
 float fits=step(v+hd-r+(r>8.?16.:5.),2.*hd+.01);
 float bay=line(mod(u+hw+1.3,2.6)-1.3,.07,w)*step(u+hw,floor(2.*hw/2.6)*2.6+.1);
 float head=line(r<8.?r-.1:r-15.9,.07,w)*step(u+hw,floor(2.*hw/2.6)*2.6);
 c=mix(c,vec3(.45,.45,.43),max(bay,head)*row*fits*(.45+.5*smoothstep(.2,.6,gn(p*.9))));
 c*=1.-.3*row*fits*smoothstep(.55,.9,gn(vec2(floor((u+hw)/2.6)*7.3,p.y*.4+r)));
}else if(kind==1){
 int l=seed<.5?6:7;c=surf(tone[l]*(.75+.45*fract(seed*7.)),ratio(l,q,seed<.5?5.:3.2).rgb,.45);
 if(fract(seed*23.)<.3)c=surf(tone[4]*.55,ratio(4,p,6.).rgb,.3);
 c=mix(c,surf(tone[11]*.8,ratio(11,p,4.).rgb,.3),smoothstep(.56,.62,big));
 c*=1.-.25*line(edge-.6,.14,w);
 if(seed>.72){float k=step(abs(u),hw*.45)*step(abs(v),hd*.45);c=mix(c,surf(tone[0],ratio(0,p,6.).rgb,.8),k*step(.35,gn(p/3.)));}
}else if(kind==2){
 vec3 g=surf(mix(tone[0],tone[1],fract(seed*5.)*.8),ratio(0,p,5.).rgb,.85);
 c=g*(.85+.3*big);
 // a paved terrace by the house, flower beds along the back
 float patio=step(v,-hd+2.2+2.*fract(seed*3.))*step(abs(u),hw*(.35+.6*fract(seed*11.)));
 int l=fract(seed*13.)<.5?7:6;c=mix(c,surf(tone[l]*1.1,ratio(l,q,3.).rgb,.4),patio);
 float bed=step(hd-1.5,v)+step(hw-1.1,abs(u))*step(.5,fract(seed*17.));
 c=mix(c,surf(tone[2]*.8,ratio(2,p,4.).rgb,.6)*(.8+.6*step(.6,gn(p*1.7))*vec3(.6,1.2,.5)),clamp(bed,0.,1.));
 if(fract(seed*19.)>.7){float pool=max(abs(u-hw*.3)-1.7,abs(v-hd*.2)-1.2);c=mix(c,vec3(.62,.6,.55),band(pool,-.1,.35,w));c=mix(c,vec3(.04,.22,.3),step(pool,0.));}
}else if(kind==3){
 c=surf(tone[2]*.9,ratio(2,p,4.).rgb,.6);
 float cellU=floor((u+hw)/5.5);float t=gh(vec2(cellU,seed*91.));
 float rows=smoothstep(-.3,.3,sin((t<.5?u:v)*5.2));rows=mix(rows,.5,clamp(w*2.,0.,1.));
 vec3 crop=mix(tone[0]*vec3(.8,1.15,.7),tone[1]*1.1,step(.75,gh(vec2(seed*37.,cellU))));
 c=mix(c,surf(crop,ratio(0,p,3.).rgb,.6),rows*(.35+.6*step(.2,t)));
 float walk=line(mod(u+hw,5.5),.35,w)+line(abs(v)-.0,.3,w);
 c=mix(c,surf(tone[3],ratio(3,p,3.).rgb,.4),clamp(walk,0.,1.));
}else if(kind==4){
 c=surf(tone[3]*.9,ratio(3,p,4.).rgb,.4);
 vec2 f=vec2(hw-1.4,hd-1.4);float in_=step(abs(u),f.x+.8)*step(abs(v),f.y+.8);
 vec3 court=seed<.33?vec3(.22,.085,.055):seed<.66?vec3(.05,.13,.085):vec3(.07,.11,.16);
 float inner=step(abs(u),f.x)*step(abs(v),f.y);
 c=mix(c,court*mix(1.35,1.,inner)*(.85+.3*big)*(.9+.2*fine),in_);
 float l=max(line(max(abs(u)-f.x,abs(v)-f.y),.06,w),max(line(u,.06,w)*step(abs(v),f.y),line(length(q)-min(f.y,3.)*.6,.06,w)));
 l=max(l,line(max(abs(abs(u)-f.x+2.4)-2.4,abs(v)-min(f.y,2.4)),.06,w));
 c=mix(c,vec3(.5),l*(.55+.4*smoothstep(.25,.6,gn(p*.8))));
}else if(kind==5){
 c=surf(tone[3]*(.85+.3*seed),ratio(3,p,5.).rgb,.5);
 c=mix(c,surf(tone[2],ratio(2,p,6.).rgb,.6),smoothstep(.45,.7,big));
 c*=1.-.3*smoothstep(.68,.9,gn(p/1.3))*smoothstep(.5,.8,gn(p/7.));
}else if(kind==6){
 c=surf(mix(tone[0],tone[1],smoothstep(.3,.7,gn(p/9.))),ratio(0,p,6.).rgb,.85)*(.82+.3*big);
 // trodden short cuts
 float d=abs(u*(seed<.25?.8:-.8)*hd/max(hw,1.)-v+(gn(p/4.)-.5)*1.6);
 float worn=(1.-smoothstep(.2,.9,d))*step(5.,min(hw,hd))*step(seed,.55)*(.4+.6*gn(p/2.7));
 c=mix(c,surf(tone[2]*1.2,ratio(2,p,3.).rgb,.5),worn);
}else if(kind==7){
 c=surf(mix(tone[0],tone[1],.5),ratio(1,p,6.).rgb,.8)*(.85+.3*big);
 float pad=max(abs(u)-hw+1.6,abs(v)-hd+1.6)+(gn(p/1.5)-.5)*.7;
 c=mix(c,surf(tone[8]*.8,ratio(8,p,4.).rgb,.5),clamp(.5-pad/w,0.,1.));
 float mat_=max(abs(u-hw*(seed-.5)*.6)-min(hw,4.)*.45,abs(v)-min(hd,4.)*.4);
 c=mix(c,(seed<.5?vec3(.13,.085,.065):vec3(.07,.095,.12))*(.8+.4*fine),clamp(.5-mat_/w,0.,1.)*step(.7,fract(seed*9.)));
}else if(kind==8){
 int l=seed<.45?4:seed<.75?7:11;c=surf(tone[l]*(l==4?.75:1.),ratio(l,q,3.5).rgb,.35);
 c*=1.-.25*line(abs(u)-.8,.35,.6)*gn(p*.6);
}else if(kind==9){
 c=surf(tone[11]*(.6+.4*seed),ratio(11,p,8.).rgb,.3);
 c=mix(c,surf(tone[4]*.6,ratio(4,p,6.).rgb,.3),smoothstep(.5,.56,gn(p/9.+seed*7.)));
 vec2 j=abs(fract(q/5.)-.5);c*=1.-.2*line((.5-max(j.x,j.y))*5.,.05,w);
 c*=1.-.45*smoothstep(.66,.9,gn(p/2.8))*smoothstep(.5,.75,gn(p/11.));
 c=mix(c,vec3(.45,.3,.03),line(edge-1.,.08,w)*step(.6,seed)*.8);
}else if(kind==10){
 // Stone setts in squares, with long bands and a border: crisp joints, no rings.
 float m=max(abs(u),abs(v));vec2 cell=floor(q/2.4);float t=gh(cell);
 c=surf(tone[6]*(1.25+.2*t),ratio(6,q,4.8).rgb,.3);
 vec2 big_=abs(fract(q/19.2)-.5)*19.2;float strip=band(9.6-max(big_.x,big_.y),-1.,1.2,w);
 c=mix(c,surf(tone[11]*.85,ratio(11,p,4.).rgb,.3),strip*.8);
 c=mix(c,surf(tone[7]*.9,ratio(7,q,3.).rgb,.5),band(m,71.,81.,w));
 c=mix(c,tone[6]*1.45,line(m-71.,.3,w));
 vec2 j=abs(fract(q/2.4)-.5);c*=1.-.3*line((.5-max(j.x,j.y))*2.4,.035,w)*(1.-strip);
 c*=1.-.16*smoothstep(.55,.85,gn(p/6.))-.12*smoothstep(.5,.8,gn(p/29.));
}else if(kind==11){
 c=surf(tone[7]*(.9+.2*seed),ratio(7,q,2.8).rgb,.5);
 c*=1.-.3*line(mod(v+hd,7.)-.3,.3,w);
 c*=1.-.35*smoothstep(.6,.85,gn(p/1.7))*smoothstep(.4,.7,big);
}else if(kind==12||kind==13){
 float k=length(q/vec2(hw,hd));
 float mown=sin((kind==12?u+v:v)*.55)*.5+.5;mown=mix(smoothstep(.35,.65,mown),.5,clamp(w*.3,0.,1.));
 c=surf(mix(tone[0],tone[1],smoothstep(.35,.7,gn(p/23.))),ratio(0,p,7.).rgb,.85)*(.95+.07*mown)*(.8+.3*big+.1*gn(p/47.));
 vec3 path=surf(tone[3]*1.35,ratio(3,p,3.).rgb,.3);float d,pond=-1.;
 if(kind==12){
  float wob=(gn(p/17.)-.5)*5.;
  d=min(min(abs(k-.62)*min(hw,hd)-1.9,abs(u-v*.5+wob)/1.12-1.6),abs(u*.4+v+wob)/1.08-1.4);
  d=min(d,max((.93-k)*min(hw,hd),0.));
  float lake=(k-.22-.05*gn(p/9.))*min(hw,hd);
  c=mix(c,path,1.-smoothstep(-w,w,d));
  c=mix(c,path*.85,1.-smoothstep(1.4-w,1.4+w,lake));
  pond=1.-smoothstep(-w,w,lake);
 }else{
  d=min(abs(abs(u)-hw*.52)-4.,abs(mod(abs(v),80.)-40.)-2.5);
  c=mix(c,path,1.-smoothstep(-w,w,d));
  float lake=max(abs(u)-13.,abs(v)-hd*.8);
  c=mix(c,path*1.15,1.-smoothstep(1.2-w,1.2+w,lake));
  pond=1.-smoothstep(-w,w,lake);
 }
 c=mix(c,vec3(.025,.075,.08)*(.85+.3*gn(p/8.)),pond);rough=mix(rough,.08,pond);
}else if(kind==14){
 c=surf(tone[3]*.72,ratio(3,p,4.).rgb,.3);
 float t=mod(v+hd,14.)-7.;float bed=step(abs(t),1.5);
 c=mix(c,c*.62,bed);
 float tie=step(abs(fract(u/.65)-.5),.19);
 c=mix(c,vec3(.055,.04,.03),mix(tie*step(abs(t),1.3),.3*bed,clamp(w*2.,0.,1.)));
 c=mix(c,vec3(.36,.33,.29),line(abs(t)-.75,.07,w));
 c*=1.-.3*smoothstep(.6,.85,gn(p/11.));
}else{
 c=surf(tone[6]*1.1,ratio(6,q,3.).rgb,.3);
}
// kerbs and weeds round the edge of every yard
if(kind<10&&kind!=8){
 c*=1.-.28*line(edge-.12,.12,w)*(.5+.5*step(.35,gn(p/3.)));
 c=mix(c,tone[1]*.8,(1.-smoothstep(.0,.9,edge))*smoothstep(.62,.8,gn(p/1.9))*.6);
}
c*=.9+.2*gn(p/31.);
c*=texture2D(ao,p/extent+.5).r;
float puddle=0.;if(wet>0.)puddle=wet*smoothstep(.52,.6,gn(p/6.)*.7+gn(p/1.7)*.3);
c*=1.-wet*.35-puddle*.25;rough=mix(mix(rough,.5,wet),.07,puddle);
diffuseColor.rgb=c;
`

export function shoreTexture(plan: Layout) {
  const size = 512,
    step = plan.extent / size,
    half = plan.extent / 2,
    out = new Uint8Array(size * size * 4),
    reach = plan.spec.id === 'selene' ? 240 : plan.spec.id === 'delta' ? 110 : 70
  for (let j = 0, o = 0; j < size; j++)
    for (let i = 0; i < size; i++, o += 4) {
      const d = plan.water((i + 0.5) * step - half, (j + 0.5) * step - half)
      out[o] = 255 * clamp((2 - d) / reach)
      out[o + 3] = 255
    }
  const t = new T.DataTexture(out, size, size)
  t.magFilter = t.minFilter = T.LinearFilter
  t.needsUpdate = true
  return t
}

function geometry(pos: number[], index: number[], extra: Record<string, [number[], number]> = {}) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  for (const [name, [data, size]] of Object.entries(extra))
    g.setAttribute(name, new T.Float32BufferAttribute(data, size))
  g.setIndex(index)
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}

/** One small colour picture of the whole ground, for whatever wants to know what colour it is. */
function overview(data: Uint8Array[], tone: T.Color[]) {
  const size = 512,
    out = new Uint8Array(size * size * 4),
    c = new T.Color(),
    k = SPLAT / size
  for (let j = 0, o = 0; j < size; j++)
    for (let i = 0; i < size; i++, o += 4) {
      const s = (j * k * SPLAT + i * k) * 4
      let r = 0,
        g = 0,
        b = 0,
        sum = 0
      for (let q = 0; q < 10; q++) {
        const w = data[q < 4 ? 0 : q < 8 ? 1 : 2][s + (q < 8 ? q % 4 : q - 8)]
        if (!w) continue
        const t = tone[COVER[q]]
        r += t.r * w
        g += t.g * w
        b += t.b * w
        sum += w
      }
      c.setRGB(r / (sum || 1), g / (sum || 1), b / (sum || 1)).convertLinearToSRGB()
      out[o] = c.r * 255
      out[o + 1] = c.g * 255
      out[o + 2] = c.b * 255
      out[o + 3] = 255
    }
  const t = new T.DataTexture(out, size, size)
  t.colorSpace = T.SRGBColorSpace
  t.magFilter = t.minFilter = T.LinearFilter
  t.needsUpdate = true
  return t
}

export function makeGround(ctx: Context, plan: Layout) {
  const root = new T.Group()
  root.name = 'ground'
  const half = plan.extent / 2,
    { n, y } = plan.grid
  const assets = ctx.assets.material
  const pictures = layers(assets),
    tone = tones(plan),
    splat = splatMaps(plan),
    ao = contact(plan),
    map = overview(splat.data, tone)
  const wet = { value: ctx.sky.state.preset?.rain ?? 0 }
  const uniforms = {
    layers: { value: pictures.texture },
    grain: { value: pictures.noise },
    mean: { value: pictures.mean },
    tone: { value: tone },
    wet,
    lean,
    ...lamplight,
    ao: { value: ao },
    extent: { value: plan.extent },
    splatA: { value: splat.maps[0] },
    splatB: { value: splat.maps[1] },
    splatC: { value: splat.maps[2] },
  }
  /** A standard material whose colour and roughness come from `main`. */
  const surface = (key: string, head: string, main: string, attributes: [string, string], offset: number) => {
    const material = new T.MeshStandardMaterial({ roughness: 0.95, metalness: 0 })
    if (offset) {
      material.polygonOffset = true
      material.polygonOffsetFactor = material.polygonOffsetUnits = offset
    }
    material.customProgramCacheKey = () => key
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniforms)
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\n' + attributes[0])
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + attributes[1])
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\n' + GROUND_GLSL + head)
        .replace('#include <map_fragment>', `float groundRough=.95;{${main}groundRough=rough;}`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=groundRough;')
        .replace('#include <emissivemap_fragment>', LAMPS)
    }
    return material
  }

  const material = surface(
    'strike-terrain',
    `uniform sampler2D splatA,splatB,splatC,ao;uniform float extent;uniform vec3 tone[12];varying vec3 vW;varying float vUp;`,
    `vec2 p=vW.xz,at=p/extent+.5;
// Warp the look-up so borders wander like real ones instead of following the map's texels.
vec2 warp=(vec2(gn(p/7.),gn(p/7.+19.))-.5)*7.+(vec2(gn(p/2.1),gn(p/2.1+7.))-.5)*1.8;
vec2 look=at+warp/extent;
vec4 a=texture2D(splatA,look),b=texture2D(splatB,look),cc=texture2D(splatC,look);
float ws[10];ws[0]=a.r;ws[1]=a.g;ws[2]=a.b;ws[3]=a.a;ws[4]=b.r;ws[5]=b.g;ws[6]=b.b;ws[7]=b.a;ws[8]=cc.r;ws[9]=cc.g;
const int ids[10]=int[10](0,1,2,3,4,6,8,9,10,7);const float sizes[10]=float[10](6.,7.,9.,5.,7.,5.,6.,23.,8.,3.4);
int one=0,two=0;float w1=-1.,w2=-1.;
for(int i=0;i<10;i++){float s=ws[i];if(s>w1){w2=w1;two=one;w1=s;one=i;}else if(s>w2){w2=s;two=i;}}
// (the runner-up only shows along borders, so one look-up is enough for it)
vec4 r1=ratio(ids[one],p,sizes[one]),r2=texture(layers,vec3(p/sizes[two],float(ids[two])));r2.rgb/=max(vec3(.005),mean[ids[two]]);
// Metres in a pixel. From high up borders melt into each other; sharp ones would look like camouflage.
float high=smoothstep(.12,.8,length(fwidth(p)));
float k=clamp((w1+r1.a*.4-w2-r2.a*.4)*mix(2.6,.9,high)+.5,0.,1.);
vec3 c=mix(surf(tone[ids[two]],r2.rgb,.75),surf(tone[ids[one]],r1.rgb,.75),w2<.01?1.:k);
if(high>.01){vec3 all=vec3(0.);float sum=1e-3;for(int i=0;i<10;i++){all+=(i==2?mix(tone[2],tone[1],.55):tone[ids[i]])*ws[i];sum+=ws[i];}
 all/=sum;c=mix(c,all*dot(c,vec3(.3,.6,.1))/max(.01,dot(all,vec3(.3,.6,.1))),high);c=mix(c,all,high*.45);}
// broad stains and drier ground, so fields are never one colour
float macro=gn(p/61.)*.6+gn(p/233.)*.4;
c*=.74+.52*macro;c=mix(c,c*vec3(1.2,1.04,.76),smoothstep(.5-.25*high,.72+.2*high,gn(p/97.+31.)));
float turf=clamp(ws[0]+ws[1],0.,1.);
// clumps of scrub and longer grass stand darker on open land
c*=1.-(.32-.1*high)*turf*smoothstep(.56-.22*high,.74+.12*high,gn(p/23.+9.)*.6+gn(p/6.)*.4);
float cliff=smoothstep(.86,.62,vUp);
if(cliff>.001){vec2 q=vec2(p.x+p.y,vW.y*2.2);vec3 rock=surf(tone[9],ratio(9,q,31.).rgb,.6)*(.72+.5*gn(vec2(vW.y/3.7+gn(p/90.)*3.,p.x/900.))*(.6+.8*gn(vec2(vW.y/14.,p.y/1400.+5.))));c=mix(c,rock,cliff);}
c*=(1.-cc.b*.75)*texture2D(ao,at).r;
float rough=.95;
float puddle=0.;if(wet>0.)puddle=wet*smoothstep(.56,.7,gn(p/8.)*.7+gn(p/1.9)*.3)*(1.-cliff)*(1.-.85*clamp(ws[0]+ws[1],0.,1.));
c*=1.-wet*.3-puddle*.25;rough=mix(mix(rough,.65,wet),.08,puddle);
diffuseColor.rgb=c;`,
    ['varying vec3 vW;varying float vUp;', 'vW=position;vUp=normal.y;'],
    0,
  )
  // Chunks, so what is behind the camera is never drawn.
  const span = Math.ceil(n / 6)
  for (let cz = 0; cz < n; cz += span)
    for (let cx = 0; cx < n; cx += span) {
      const w = Math.min(span, n - cx),
        h = Math.min(span, n - cz),
        pos: number[] = [],
        normal: number[] = [],
        index: number[] = []
      let top = -100
      const at = (i: number, j: number) =>
        y[Math.min(n, Math.max(0, j)) * (n + 1) + Math.min(n, Math.max(0, i))]
      for (let j = cz; j <= cz + h; j++)
        for (let i = cx; i <= cx + w; i++) {
          const x = i * CELL - half,
            z = j * CELL - half,
            v = at(i, j)
          top = Math.max(top, v)
          pos.push(x, v, z)
          const nx = at(i - 1, j) - at(i + 1, j),
            nz = at(i, j - 1) - at(i, j + 1),
            len = Math.hypot(nx, 2 * CELL, nz)
          normal.push(nx / len, (2 * CELL) / len, nz / len)
        }
      if (top < -5) continue
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const a = j * (w + 1) + i,
            b = a + 1,
            c = a + w + 1
          // The same diagonal as the height lookup, so wheels stand exactly on what is drawn.
          index.push(a, c, b, b, c, c + 1)
        }
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
      g.setAttribute('normal', new T.Float32BufferAttribute(normal, 3))
      g.setIndex(index)
      g.computeBoundingSphere()
      const mesh = new T.Mesh(g, material)
      mesh.receiveShadow = true
      mesh.name = 'terrain'
      mesh.renderOrder = -12
      root.add(mesh)
    }

  // ---- the yards, courts, gardens, car parks, parks and squares
  const yards = surface(
    'strike-yards',
    YARDS,
    YARD_MAIN,
    [
      'attribute vec4 local;attribute vec2 info;varying vec4 vLocal;varying vec2 vInfo;varying vec3 vW;',
      'vLocal=local;vInfo=info;vW=position;',
    ],
    -1,
  )
  for (const g of decals(plan, blocks(plan).parcels)) {
    const mesh = new T.Mesh(g, yards)
    mesh.receiveShadow = true
    mesh.name = 'yards'
    mesh.renderOrder = -14
    root.add(mesh)
  }

  // ---- countryside beyond the map, so no city stands on a tray
  const cell = 64,
    reach = Math.ceil((half * 2.3) / cell) * cell,
    cells = Math.round((reach * 2) / cell)
  {
    const pos: number[] = [],
      colour: number[] = [],
      index: number[] = []
    // The colour the painted map ends in, so the join does not show.
    const size = map.image.width,
      texels = map.image.data as Uint8Array
    const edge = [0, 0, 0]
    let count = 0
    for (let i = 0; i < size; i += 3)
      for (const o of [i, i * size, i * size + size - 1, (size - 1) * size + i]) {
        const x = ((o % size) + 0.5) / size - 0.5,
          z = (Math.floor(o / size) + 0.5) / size - 0.5,
          v = plan.ground(x * plan.extent, z * plan.extent)
        if (v < 6 || v > 90) continue
        for (let k = 0; k < 3; k++) edge[k] += texels[o * 4 + k]
        count++
      }
    const grass = count
        ? new T.Color().setRGB(
            edge[0] / count / 255,
            edge[1] / count / 255,
            edge[2] / count / 255,
            T.SRGBColorSpace,
          )
        : new T.Color(plan.palette.grass),
      rock = new T.Color(plan.palette.rock),
      peak = new T.Color(plan.palette.peak),
      sand = new T.Color(plan.palette.beach),
      tint = new T.Color()
    const heights: number[] = [],
      beside = new T.Color()
    /** What the detailed ground looks like at the nearest point of its rim, averaged over some 60 m. */
    const rim = (x: number, z: number) => {
      const at = (v: number) => clamp(Math.floor((v / plan.extent + 0.5) * size), 4, size - 5)
      const sum = [0, 0, 0]
      for (let dj = -4; dj <= 4; dj += 2)
        for (let di = -4; di <= 4; di += 2)
          for (let k = 0; k < 3; k++) sum[k] += texels[((at(z) + dj) * size + at(x) + di) * 4 + k] / 25 / 255
      return beside.setRGB(sum[0], sum[1], sum[2], T.SRGBColorSpace)
    }
    for (let j = 0; j <= cells; j++)
      for (let i = 0; i <= cells; i++) {
        const x = i * cell - reach,
          z = j * cell - reach
        const v = plan.ground(x, z)
        heights.push(v)
        // Tuck the inner rim under the detailed ground.
        const inner = Math.max(Math.abs(x), Math.abs(z)) < half
        pos.push(x, inner ? v - 14 : v - 0.2, z)
        tint.copy(grass).multiplyScalar(0.9 + 0.2 * noise(x / 420, z / 420, 51))
        if (v < 6 && plan.water(x, z) < 45) tint.lerp(sand, 0.55)
        tint.lerp(rock, smooth(70, 200, v))
        tint.lerp(peak, smooth(360, 470, v + 160 * (noise(x / 230, z / 230, 52) - 0.5)))
        // The join itself carries on in the colour it meets, and the country takes over from there.
        const out = Math.max(Math.abs(x), Math.abs(z)) - half
        if (out < 700) tint.lerp(rim(x, z), 1 - smooth(60, 700, out))
        colour.push(tint.r, tint.g, tint.b)
      }
    for (let j = 0; j < cells; j++)
      for (let i = 0; i < cells; i++) {
        const a = j * (cells + 1) + i,
          b = a + 1,
          c = a + cells + 1,
          x = (i + 0.5) * cell - reach,
          z = (j + 0.5) * cell - reach
        if (Math.max(Math.abs(x), Math.abs(z)) < half - cell) continue
        if (Math.max(heights[a], heights[b], heights[c], heights[c + 1]) < -4) continue
        index.push(a, c, b, b, c, c + 1)
      }
    const g = geometry(pos, index, { color: [colour, 3] })
    // Fields, hedges and woodland, drawn in the shader so no city stands on a bare table.
    const farm = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 })
    farm.onBeforeCompile = (s) => {
      s.uniforms.grassDetail = { value: assets.aerial_grass_rock_col }
      s.uniforms.woods = { value: plan.spec.id === 'saffron' ? 0 : 1 }
      s.uniforms.wet = wet
      s.uniforms.rimAt = { value: half }
      s.uniforms.fieldTone = { value: new T.Color(plan.palette.soil) }
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;')
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform sampler2D grassDetail;uniform float woods,wet,rimAt;uniform vec3 fieldTone;varying vec3 vW;
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
vec2 p=vW.xz;vec2 q=mat2(.92,.39,-.39,.92)*p/vec2(150.,105.);float pick=h(floor(q));
float open_=smoothstep(40.,420.,max(abs(p.x),abs(p.y))-rimAt);
float low=(1.-smoothstep(30.,110.,vW.y))*woods*open_;
q+=vec2(vn(p/70.),vn(p/55.))*.18;
diffuseColor.rgb*=mix(1.,.84+.32*h(floor(q)+7.),low*.6);
diffuseColor.rgb=mix(diffuseColor.rgb,fieldTone*.9,low*step(.78,pick)*.5);
float wood=smoothstep(.52,.62,vn(p/310.)*.65+vn(p/90.)*.35)*woods*open_;
float crowns=smoothstep(.3,.75,vn(p/13.));
diffuseColor.rgb*=1.-wood*(.28+.34*crowns);
diffuseColor.rgb*=.9+.2*vn(p/27.);
diffuseColor.rgb*=mix(.74+.52*(vn(p/61.)*.6+vn(p/233.)*.4),1.,open_)*(1.-wet*.3);
diffuseColor.rgb*=mix(1.,clamp(dot(texture2D(grassDetail,mat2(.8,.6,-.6,.8)*p/137.).rgb,vec3(1.))/max(.02,dot(textureLod(grassDetail,p/137.,12.).rgb,vec3(1.))),.6,1.5),.25+.4*woods);`,
        )
    }
    const far = new T.Mesh(g, farm)
    far.name = 'countryside'
    far.renderOrder = -11
    root.add(far)
  }

  // ---- stone quays where the city meets the water; Cedar's gorge keeps its own rock
  if (plan.spec.id !== 'cedar') root.add(makeQuays(ctx, plan))

  // ---- the falls at Cedar
  const seconds = { value: 0 }
  if (plan.spec.id === 'cedar') {
    const g = new T.PlaneGeometry(1, 1, 8, 24)
    const fall = new T.ShaderMaterial({
      uniforms: { seconds },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader:
        'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform float seconds;varying vec2 vUv;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
float nz(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){float s=nz(vec2(vUv.x*26.,vUv.y*5.+seconds*2.4))*.6+nz(vec2(vUv.x*60.,vUv.y*11.+seconds*4.))*.4;
float edge=smoothstep(0.,.2,vUv.x)*smoothstep(1.,.8,vUv.x);gl_FragColor=vec4(vec3(.72,.85,.9)*(.7+s*.5),edge*(.45+.55*s+smoothstep(.25,0.,vUv.y)*.5));}`,
    })
    // Where the side creek drops into the gorge, from both ends of its bed.
    for (let z = -700; z < 900; z += 8) {
      const x = 560 + 40 * Math.sin(z / 130)
      const here = plan.water(x, z),
        next = plan.water(x, z + 8)
      if (here < 0 === next < 0) continue
      const sign = here >= 0 ? 1 : -1
      const lipZ = z + 4 - sign * 9,
        top = plan.ground(x, lipZ - sign * 10)
      if (top < 9) continue
      const mesh = new T.Mesh(g, fall)
      mesh.scale.set(30, top + 1, 1)
      mesh.position.set(x, top / 2, z + 4)
      mesh.rotation.x = -sign * 0.32
      mesh.name = 'waterfall'
      mesh.renderOrder = 950
      root.add(mesh)
    }
  }
  const shore = shoreTexture(plan)
  return {
    root,
    shore,
    map,
    update(t: number) {
      seconds.value = t
      wet.value = ctx.sky.state.preset?.rain ?? 0
    },
    dispose() {
      const seen = new Set<T.Material>()
      root.traverse((o) => {
        if (!(o instanceof T.Mesh)) return
        o.geometry.dispose()
        seen.add(o.material as T.Material)
      })
      seen.forEach((m) => m.dispose())
      splat.maps.forEach((t) => t.dispose())
      pictures.texture.dispose()
      pictures.noise.dispose()
      ao.dispose()
      map.dispose()
      shore.dispose()
    },
  }
}
