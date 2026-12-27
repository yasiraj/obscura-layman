/** Small pictures made from arithmetic: drifting noise, and the marks rounds leave. No canvas, so tests can run them. */
import * as T from 'three'
import { clamp, lerp, random, smooth } from '../../util'

function tiling(seed: number, sizes: number[], keep: number) {
  const rand = random(seed)
  const grids = sizes.map((n) => ({ n, g: Float32Array.from({ length: n * n }, () => rand()) }))
  return (x: number, y: number) => {
    let sum = 0,
      all = 0,
      w = 1
    for (const { n, g } of grids) {
      const u = (x - Math.floor(x)) * n,
        v = (y - Math.floor(y)) * n,
        i = Math.floor(u) % n,
        j = Math.floor(v) % n,
        a = smooth(0, 1, u - Math.floor(u)),
        b = smooth(0, 1, v - Math.floor(v)),
        i1 = (i + 1) % n,
        j1 = (j + 1) % n
      sum += w * lerp(lerp(g[j * n + i], g[j * n + i1], a), lerp(g[j1 * n + i], g[j1 * n + i1], a), b)
      all += w
      w *= keep
    }
    return sum / all
  }
}
const finish = (t: T.DataTexture, wrap: T.Wrapping) => {
  t.wrapS = t.wrapT = wrap
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}
/** Red: large billows. Green: finer. Blue: long wisps. Alpha: grain. */
export function noisePicture(n = 128) {
  const a = tiling(41, [4, 8, 16, 32], 0.55),
    b = tiling(97, [8, 16, 32, 64], 0.62),
    c = tiling(13, [4, 8, 16, 32], 0.6),
    rand = random(5)
  const px = new Uint8Array(n * n * 4)
  const even = (v: number) => clamp((v - 0.5) * 1.75 + 0.5) * 255
  for (let j = 0, i = 0; j < n; j++)
    for (let k = 0; k < n; k++) {
      const x = k / n,
        y = j / n
      px[i++] = even(a(x, y))
      px[i++] = even(b(x, y))
      px[i++] = even(c(x, y * 4))
      px[i++] = rand() * 255
    }
  return finish(new T.DataTexture(px, n, n), T.RepeatWrapping)
}

/** Columns of the mark sheet. */
export const marks = { stone: 0, stone2: 1, metal: 2, metal2: 3, wood: 4, wood2: 5, soft: 6, scorch: 7 }
export const markCount = 8
/** Red, green: slope. Blue: tone, half is the bare material. Alpha: cover. */
export function markPicture(n = 96) {
  const px = new Uint8Array(n * markCount * n * 4)
  const rough = tiling(71, [8, 16, 32], 0.6),
    broad = tiling(29, [4, 8, 16], 0.5)
  const height = new Float32Array(n * n),
    tone = new Float32Array(n * n),
    alpha = new Float32Array(n * n)
  for (let tile = 0; tile < markCount; tile++) {
    const off = tile * 0.37
    const cracks = Array.from({ length: 4 }, (_, i) => i * 1.57 + rough(i * 0.31 + off, 0.5) * 2.4)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n) * 2 - 1,
          y = ((j + 0.5) / n) * 2 - 1
        const at = j * n + i,
          wob = rough(x * 0.31 + off, y * 0.31 + 0.2),
          big = broad(x * 0.22 + off, y * 0.22)
        const r = Math.hypot(x, y),
          edge = 1 - smooth(0.82, 0.98, r)
        let h = 0,
          t = 0.5,
          a = 0
        if (tile < 2) {
          // Plaster and concrete: a small deep hole in a shallow, ragged scab, with hairline cracks.
          const q = r * (0.62 + big * 0.85)
          const scab = 1 - smooth(0.37, 0.43, q + (wob - 0.5) * 0.16),
            hole = 1 - smooth(0.09, 0.17, q + (wob - 0.5) * 0.05)
          let crack = 0
          const turn = Math.atan2(y, x)
          for (const c of cracks) {
            const bend = turn - c + (rough(r * 0.6 + c, off) - 0.5) * 0.9
            const side = Math.abs(Math.atan2(Math.sin(bend), Math.cos(bend))) * r
            crack = Math.max(crack, (1 - smooth(0.006, 0.028, side)) * (1 - smooth(0.35, 0.8, r)))
          }
          h = -scab * (0.28 + wob * 0.3) - hole * 0.9
          t = lerp(lerp(0.34, 0.5 + wob * 0.34, scab), 0.03, hole)
          a = Math.max(scab, crack * 0.6, (1 - smooth(0.3, 0.85, q)) * 0.2)
          if (crack > scab) t = 0.12
        } else if (tile < 4) {
          // Sheet metal: punched hole, raised bright lip, paint flaked off around it.
          const q = r * (0.84 + big * 0.32)
          const hole = 1 - smooth(0.13, 0.17, q),
            lip = smooth(0.13, 0.19, q) * (1 - smooth(0.2, 0.31, q)),
            flake = 1 - smooth(0.3, 0.35, q * (0.72 + wob * 0.6))
          h = lip * 0.7 - hole * 1.2
          t = lerp(lerp(0.2, 0.62 + lip * 0.38, flake), 0.0, hole)
          a = Math.max(hole, flake, (1 - smooth(0.2, 0.75, q)) * 0.4)
        } else if (tile < 6) {
          // Wood tears along the grain.
          const fibre = rough(x * 2.3 + off, y * 0.12)
          const q = Math.hypot(x * 1.9, y * (0.55 + fibre * 0.95))
          const torn = 1 - smooth(0.36, 0.44, q),
            hole = 1 - smooth(0.12, 0.2, Math.hypot(x * 1.25, y * 0.9) + (fibre - 0.5) * 0.08)
          h = -torn * (0.2 + fibre * 0.7) - hole
          t = lerp(lerp(0.3, 0.48 + fibre * 0.42, torn), 0.02, hole)
          a = Math.max(torn, hole, (1 - smooth(0.3, 0.7, q)) * 0.25)
        } else if (tile === marks.soft) {
          const q = r * (0.75 + big * 0.5)
          const dent = 1 - smooth(0.1, 0.46, q)
          h = -dent * 0.8 + smooth(0.34, 0.5, q) * (1 - smooth(0.5, 0.75, q)) * 0.35
          t = lerp(0.42, 0.16, dent)
          a = (1 - smooth(0.35, 0.8, q)) * 0.85
        } else {
          const q = r * (0.7 + big * 0.62)
          t = 0.05 + wob * 0.12
          a = (1 - smooth(0.12, 0.92, q)) ** 1.5 * (0.45 + wob * 0.75)
        }
        height[at] = h
        tone[at] = t
        alpha[at] = clamp(a) * edge
      }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const at = j * n + i,
          get = (a: number, b: number) => height[clamp(b, 0, n - 1) * n + clamp(a, 0, n - 1)]
        const o = (j * n * markCount + tile * n + i) * 4
        px[o] = clamp((get(i - 1, j) - get(i + 1, j)) * 2.2 + 0.5) * 255
        px[o + 1] = clamp((get(i, j - 1) - get(i, j + 1)) * 2.2 + 0.5) * 255
        px[o + 2] = clamp(tone[at]) * 255
        px[o + 3] = alpha[at] * 255
      }
  }
  const t = finish(new T.DataTexture(px, n * markCount, n), T.ClampToEdgeWrapping)
  t.anisotropy = 4
  return t
}
