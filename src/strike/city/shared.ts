/** Uniforms, noise and the city light map shared by every Port Amara material. */
import * as T from 'three'
import type { Context } from '../contract'
import { random, smooth } from '../util'
import { EXTENT, type Plan } from './plan'

/** Tileable noise: r broad, g fine, b white, a broad (independent of r) */
function noiseTexture() {
  const n = 256,
    out = new Uint8Array(n * n * 4),
    rnd = random(91)
  const fbm = (cells: number, octaves: number) => {
    const sum = new Float32Array(n * n)
    let total = 0
    for (let o = 0, c = cells, amp = 1; o < octaves; o++, c *= 2, amp *= 0.55) {
      const lattice = Float32Array.from({ length: c * c }, rnd),
        step = n / c
      total += amp
      const fade = Float32Array.from({ length: step }, (_, i) => smooth(0, step, i))
      for (let y = 0; y < n; y++) {
        const j = (y / step) | 0,
          fy = fade[y % step],
          a = j * c,
          b = ((j + 1) % c) * c
        for (let x = 0; x < n; x++) {
          const i = (x / step) | 0,
            k = (i + 1) % c,
            fx = fade[x % step]
          const p = lattice[a + i] + (lattice[a + k] - lattice[a + i]) * fx,
            q = lattice[b + i] + (lattice[b + k] - lattice[b + i]) * fx
          sum[y * n + x] += amp * (p + (q - p) * fy)
        }
      }
    }
    return sum.map((v) => Math.min(1, Math.max(0, (v / total - 0.5) * 1.7 + 0.5)))
  }
  const r = fbm(4, 5),
    g = fbm(16, 4),
    a = fbm(4, 5)
  for (let i = 0; i < n * n; i++) {
    out[i * 4] = r[i] * 255
    out[i * 4 + 1] = g[i] * 255
    out[i * 4 + 2] = rnd() * 255
    out[i * 4 + 3] = a[i] * 255
  }
  const t = new T.DataTexture(out, n, n)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}
/** r: lamp light reaching the ground, g: sky openness between buildings */
function lightMap(plan: Plan) {
  const n = 1024,
    k = n / EXTENT,
    light = new Float32Array(n * n)
  let shade = new Float32Array(n * n),
    next = new Float32Array(n * n)
  const px = (v: number) => (v + EXTENT / 2) * k - 0.5
  const glow = (x: number, z: number, power: number, reach: number) => {
    const cx = px(x),
      cz = px(z),
      r = reach * k
    for (let j = Math.ceil(cz - r); j <= cz + r; j++)
      for (let i = Math.ceil(cx - r); i <= cx + r; i++) {
        const d = ((i - cx) ** 2 + (j - cz) ** 2) / (r * r)
        if (d < 1) light[j * n + i] += power * (1 - d) ** 2.4
      }
  }
  for (const [x, z, p] of plan.lamps) glow(x, z, 0.52 * p, 17)
  for (const b of plan.bodies) {
    if (b.target === -2) continue
    const c = Math.cos(b.heading),
      s = Math.sin(b.heading),
      r = Math.hypot(b.w, b.d) / 2,
      v = Math.min(1, b.h / 13)
    for (let j = Math.floor(px(b.z - r)); j <= px(b.z + r); j++)
      for (let i = Math.floor(px(b.x - r)); i <= px(b.x + r); i++) {
        const dx = (i + 0.5) / k - EXTENT / 2 - b.x,
          dz = (j + 0.5) / k - EXTENT / 2 - b.z
        if (Math.abs(dx * c + dz * s) < b.w / 2 && Math.abs(dz * c - dx * s) < b.d / 2) shade[j * n + i] = v
      }
    if (b.flags & 1)
      for (let t = -0.35; t < 0.4; t += 0.35)
        glow(b.x + s * (b.d / 2 + 2.4) + c * b.w * t, b.z - c * (b.d / 2 + 2.4) + s * b.w * t, 0.4, 10)
  }
  for (let pass = 0; pass < 2; pass++)
    for (const [along, across] of [
      [1, n],
      [n, 1],
    ]) {
      const r = 3
      for (let a = 0; a < n; a++) {
        let sum = 0
        const o = a * across
        for (let b = 0; b < r; b++) sum += shade[o + b * along]
        for (let b = 0; b < n; b++) {
          if (b + r < n) sum += shade[o + (b + r) * along]
          if (b - r - 1 >= 0) sum -= shade[o + (b - r - 1) * along]
          next[o + b * along] = sum / (2 * r + 1)
        }
      }
      ;[shade, next] = [next, shade]
    }
  const out = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    out[i * 4] = Math.min(255, light[i] * 200)
    out[i * 4 + 1] = 255 * (1 - 0.62 * shade[i])
    out[i * 4 + 3] = 255
  }
  const t = new T.DataTexture(out, n, n)
  t.magFilter = t.minFilter = T.LinearFilter
  t.needsUpdate = true
  return t
}
export function makeShared(ctx: Context, plan: Plan) {
  const uniforms = {
    cityLamps: ctx.sky.state.lamps as { value: number },
    cityWet: { value: 0 },
    citySeconds: { value: 0 },
    /** Sunlight thrown back up by streets and walls */
    cityBounce: { value: new T.Color() },
    cityNoise: { value: noiseTexture() },
    cityMap: { value: lightMap(plan) },
  }
  return { uniforms, dispose: () => (uniforms.cityNoise.value.dispose(), uniforms.cityMap.value.dispose()) }
}
export type Shared = ReturnType<typeof makeShared>

export const common = /* glsl */ `
uniform float cityLamps,cityWet,citySeconds;uniform vec3 cityBounce;uniform sampler2D cityNoise,cityMap;
vec4 nz(vec2 p){return texture2D(cityNoise,p);}
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h2(vec2 p){return vec2(h1(p),h1(p.yx+17.3));}
vec4 area(vec2 p){return texture2D(cityMap,p/${EXTENT.toFixed(1)}+.5);}
/** Irradiance on a surface with world normal n from the sunlit ground around it */
vec3 bounce(vec3 n,float open){return cityBounce*(.55-.45*n.y)*open;}
const vec3 LAMP=vec3(1.,.67,.37);
`
type Shader = Parameters<T.Material['onBeforeCompile']>[0]
/** Replace shader chunks by name; fails loudly if Three.js ever renames one. */
export function patch(shader: Shader, stage: 'vertexShader' | 'fragmentShader', edits: Record<string, string>) {
  for (const [name, code] of Object.entries(edits)) {
    const key = `#include <${name}>`
    if (!shader[stage].includes(key)) throw new Error(`Shader chunk ${name} not found`)
    shader[stage] = shader[stage].replace(key, code.replaceAll('@', key))
  }
}
