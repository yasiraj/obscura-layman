/** Drawn surfaces: one small texture array shared by gloves, sleeves and kit, plus one sheet of markings. */
import * as T from 'three'

/** Layers of the shared array. Lamp and Led are not in the texture; the shader lights them. */
export const Weave = 0,
  Ripstop = 1,
  Hide = 2,
  Rubber = 3,
  Metal = 4,
  Polymer = 5,
  Webbing = 6,
  Grime = 7,
  Lamp = 8,
  Led = 9
/** Metres covered by one repeat of each layer. */
export const tile = [0.018, 0.026, 0.045, 0.02, 0.07, 0.03, 0.014, 0.17]

const hash = (x: number, y: number, s: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 2147483647)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
/** Value noise that repeats every `n` cells; u and v run 0..1. */
const noise = (u: number, v: number, n: number, s: number, m = n) => {
  const x = u * n,
    y = v * m,
    i = Math.floor(x),
    j = Math.floor(y),
    a = x - i,
    b = y - j,
    p = a * a * (3 - 2 * a),
    q = b * b * (3 - 2 * b),
    w = (k: number, c: number) => ((k % c) + c) % c
  const A = hash(w(i, n), w(j, m), s),
    B = hash(w(i + 1, n), w(j, m), s),
    C = hash(w(i, n), w(j + 1, m), s),
    D = hash(w(i + 1, n), w(j + 1, m), s)
  return (A + (B - A) * p) * (1 - q) + (C + (D - C) * p) * q
}
const fbm = (u: number, v: number, n: number, s: number, o = 3) => {
  let sum = 0,
    a = 0.5
  for (let i = 0; i < o; i++, n *= 2, a /= 2) sum += noise(u, v, n, s + i) * a
  return sum / (1 - a * 2 + a)
}
/** Distance to the nearest cell border, 0 at a crease. */
const cells = (u: number, v: number, n: number, s: number) => {
  let a = 9,
    b = 9
  const x = u * n,
    y = v * n,
    i = Math.floor(x),
    j = Math.floor(y)
  for (let q = -1; q < 2; q++)
    for (let p = -1; p < 2; p++) {
      const X = (((i + p) % n) + n) % n,
        Y = (((j + q) % n) + n) % n
      const d = Math.hypot(i + p + hash(X, Y, s) - x, j + q + hash(X, Y, s + 9) - y)
      if (d < a) ((b = a), (a = d))
      else if (d < b) b = d
    }
  return b - a
}
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const weave = (u: number, v: number, n: number) => {
  const x = u * n,
    y = v * n,
    over = (Math.floor(x) + Math.floor(y)) & 1,
    a = Math.sin((x % 1) * Math.PI),
    b = Math.sin((y % 1) * Math.PI)
  return over ? a ** 0.6 * (0.55 + 0.45 * b) : b ** 0.6 * (0.55 + 0.45 * a)
}
// height, brightness, roughness offset
type Look = [h: number, b: number, r: number]
const looks: [bump: number, (u: number, v: number) => Look][] = [
  [
    5,
    (u, v) => {
      const w = weave(u, v, 10),
        f = noise(u, v, 90, 3, 20)
      return [w + f * 0.2, 0.62 + 0.42 * w + f * 0.12, 0.05 * f]
    },
  ],
  [
    3.2,
    (u, v) => {
      const w = weave(u, v, 24),
        g = Math.max(Math.cos(u * Math.PI * 8) ** 24, Math.cos(v * Math.PI * 8) ** 24)
      return [w * 0.6 + g * 0.8, 0.74 + 0.22 * w + g * 0.16, 0]
    },
  ],
  [
    4.5,
    (u, v) => {
      const c = clamp(cells(u, v, 22, 5) * 3.2),
        k = 1 - clamp(Math.abs(fbm(u, v, 5, 21) - 0.5) * 16),
        f = noise(u, v, 80, 8)
      return [c * 0.6 - k * 0.9 + f * 0.14, 0.72 + 0.26 * c - 0.2 * k + f * 0.1, 0.08 * k - 0.05 * c]
    },
  ],
  [
    2.6,
    (u, v) => {
      const x = u * 16,
        y = v * 16 + (Math.floor(x) & 1) * 0.5,
        d = Math.hypot((x % 1) - 0.5, (y % 1) - 0.5),
        p = clamp(1.4 - d * 3.2)
      return [p, 0.88 + 0.14 * p, -0.06 * p]
    },
  ],
  [
    0.22,
    (u, v) => {
      const f = noise(u, v, 128, 4),
        s = noise(u, v, 6, 14, 180)
      return [f * 0.5 + s * 0.3, 0.92 + 0.08 * f + 0.06 * s, (f - 0.5) * 0.16 + (s - 0.5) * 0.1]
    },
  ],
  [
    1.1,
    (u, v) => {
      const f = noise(u, v, 60, 6),
        g = noise(u, v, 110, 7)
      return [f * 0.7 + g * 0.5, 0.88 + 0.1 * f + 0.06 * g, (g - 0.5) * 0.12]
    },
  ],
  [
    4,
    (u, v) => {
      const r = Math.abs(Math.sin(v * Math.PI * 8)),
        w = Math.abs(Math.sin(u * Math.PI * 22 + (Math.floor(v * 8) & 1) * 1.57))
      return [r * 0.8 + w * 0.3, 0.66 + 0.3 * r + 0.1 * w, 0]
    },
  ],
]
const size = 256
export function makeSurfaces() {
  const data = new Uint8Array(size * size * 4 * 8),
    h = new Float32Array(size * size)
  looks.forEach(([bump, look], layer) => {
    const at = layer * size * size * 4
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const i = y * size + x,
          [z, b, r] = look((x + 0.5) / size, (y + 0.5) / size)
        h[i] = z
        data[at + i * 4 + 2] = clamp(b * 0.5) * 255
        data[at + i * 4 + 3] = clamp(0.5 + r) * 255
      }
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const i = y * size + x,
          dx = h[y * size + ((x + 1) % size)] - h[y * size + ((x + size - 1) % size)],
          dy = h[((y + 1) % size) * size + x] - h[((y + size - 1) % size) * size + x],
          n = 1 / Math.hypot(dx * bump * 0.5, dy * bump * 0.5, 1)
        data[at + i * 4] = clamp(0.5 - dx * bump * 0.25 * n) * 255
        data[at + i * 4 + 1] = clamp(0.5 - dy * bump * 0.25 * n) * 255
      }
  })
  // Grime: broad stain, pattern, dust, scratches.
  const at = Grime * size * size * 4
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = at + (y * size + x) * 4,
        u = (x + 0.5) / size,
        v = (y + 0.5) / size
      data[i] = clamp(fbm(u, v, 4, 40, 4)) * 255
      data[i + 1] = clamp(fbm(u, v, 3, 60, 2)) * 255
      data[i + 2] = clamp(fbm(u, v, 18, 80, 3)) * 255
      data[i + 3] = clamp((noise(u, v, 5, 90, 150) - 0.86) * 7 + (noise(u, v, 120, 93, 7) - 0.88) * 7) * 255
    }
  const map = new T.DataArrayTexture(data, size, size, 8)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.generateMipmaps = true
  map.anisotropy = 4
  map.needsUpdate = true
  return map
}

// A plotter alphabet: strokes on a 4 by 6 grid.
const glyphs: Record<string, string> = {
  A: '0024 4640|0343',
  B: '00063645443303|33424130 00',
  C: '46160501103040',
  D: '0006264541200 0',
  E: '46060040|0333',
  F: '460600|0333',
  G: '4616050110304243 23',
  H: '0006|4046|0343',
  I: '2026',
  K: '0006|460340',
  L: '060040',
  M: '0006234640',
  N: '00064046',
  O: '011030414536160501',
  P: '000636454333 03',
  R: '0006364544330 3|2340',
  S: '4616050413334241301001',
  T: '0646|2026',
  U: '060110304146',
  V: '062046',
  X: '0046|0640',
  Y: '062346|2320',
  '0': '011030414536160501|1135',
  '1': '152620|1030',
  '2': '051636454400 40',
  '3': '0646234342301001',
  '4': '3036023242',
  '5': '460604344341301001',
  '7': '064610',
  '9': '414536160504133344',
  ':': '2122|2425',
  '-': '1333',
  '/': '0046',
}
export type Mark = { u: number; v: number; w: number; h: number }
export const marks = {
  name: { u: 0, v: 0, w: 0.5, h: 0.125 },
  modes: { u: 0.5, v: 0, w: 0.5, h: 0.125 },
  serial: { u: 0, v: 0.125, w: 0.5, h: 0.125 },
  short: { u: 0.5, v: 0.125, w: 0.25, h: 0.125 },
  side: { u: 0.75, v: 0.125, w: 0.25, h: 0.125 },
  patch: { u: 0, v: 0.25, w: 0.5, h: 0.75 },
  watch: { u: 0.5, v: 0.25, w: 0.5, h: 0.5 },
  tag: { u: 0.5, v: 0.75, w: 0.5, h: 0.25 },
} satisfies Record<string, Mark>
/** Colour and alpha for laser marks, the unit patch and the watch. Row zero is the top. */
export function makeMarks() {
  const n = 512,
    data = new Uint8Array(n * n * 4)
  const dab = (x: number, y: number, c: number[], a: number) => {
    x |= 0
    y |= 0
    if (x < 0 || y < 0 || x >= n || y >= n || a <= 0) return
    const i = (y * n + x) * 4,
      o = data[i + 3] / 255,
      k = a + o * (1 - a)
    for (let j = 0; j < 3; j++) data[i + j] = (c[j] * a + data[i + j] * o * (1 - a)) / k
    data[i + 3] = k * 255
  }
  const fill = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    c: number[],
    d: (x: number, y: number) => number,
  ) => {
    for (let y = y0 | 0; y < y1; y++)
      for (let x = x0 | 0; x < x1; x++) dab(x, y, c, clamp(0.5 - d(x + 0.5, y + 0.5)))
  }
  const line = (ax: number, ay: number, bx: number, by: number, r: number, c: number[]) =>
    fill(
      Math.min(ax, bx) - r - 1,
      Math.min(ay, by) - r - 1,
      Math.max(ax, bx) + r + 2,
      Math.max(ay, by) + r + 2,
      c,
      (x, y) => {
        const dx = bx - ax,
          dy = by - ay,
          t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))
        return Math.hypot(x - ax - dx * t, y - ay - dy * t) - r
      },
    )
  const text = (s: string, x: number, y: number, h: number, c: number[], r = h * 0.075) => {
    const k = h / 6
    for (const ch of s) {
      for (const run of (glyphs[ch] ?? '').split('|')) {
        const d = run.replace(/ /g, '')
        for (let i = 0; i + 3 < d.length; i += 2)
          line(x + +d[i] * k, y + h - +d[i + 1] * k, x + +d[i + 2] * k, y + h - +d[i + 3] * k, r, c)
      }
      x += k * 5.7
    }
  }
  const box = (x: number, y: number, w: number, h: number, r: number, c: number[]) =>
    fill(x, y, x + w, y + h, c, (a, b) => {
      const p = Math.abs(a - x - w / 2) - w / 2 + r + 1,
        q = Math.abs(b - y - h / 2) - h / 2 + r + 1
      return Math.hypot(Math.max(p, 0), Math.max(q, 0)) + Math.min(Math.max(p, q), 0) - r
    })
  const pale = [196, 198, 194],
    red = [196, 62, 40]
  text('KESTREL C4', 8, 14, 30, pale)
  text('SAFE', 264, 8, 18, pale)
  box(352, 12, 12, 12, 5, pale)
  text('LIVE', 384, 8, 18, red)
  box(470, 12, 12, 12, 5, red)
  text('MERIDIAN FIELD KIT', 262, 42, 11, pale)
  text('SER 0427-119', 8, 76, 18, pale)
  text('MERIDIAN WORKS', 8, 104, 12, pale)
  text('C7', 264, 74, 38, pale)
  text('S3', 392, 74, 38, pale)
  // Unit patch: a pole star over two ridges, stitched border.
  const px = 128,
    py = 320
  const shield = (x: number, y: number, r: number) => {
    const a = Math.abs(x - px) - 112 + r,
      b = Math.abs(y - py) - 172 + r
    return Math.max(a, b, (a + b) * 0.7071 + 26)
  }
  fill(0, 128, 256, 512, [22, 25, 26], (x, y) => shield(x, y, 0))
  fill(0, 128, 256, 512, [122, 124, 112], (x, y) => Math.abs(shield(x, y, 7)) - 4)
  fill(0, 128, 256, 512, [46, 58, 62], (x, y) => shield(x, y, 18))
  const ridge = (base: number, amp: number, c: number[]) =>
    fill(0, 128, 256, 512, c, (x, y) => {
      const s = Math.abs((((x + amp * 3) / 74) % 1) - 0.5) * 2
      return Math.max(shield(x, y, 18), base - s * amp - y)
    })
  ridge(408, 46, [86, 96, 94])
  ridge(446, 34, [20, 24, 26])
  fill(0, 128, 256, 512, [206, 196, 160], (x, y) => {
    const a = Math.abs(x - px),
      b = Math.abs(y - 268)
    return (Math.sqrt(a) + Math.sqrt(b * 0.62) - 7.4) * 2.4
  })
  text('ASTERIA', 60, 174, 19, [206, 196, 160], 2.4)
  // Threads across the patch.
  for (let y = 128; y < 512; y++)
    for (let x = 0; x < 256; x++) {
      const i = (y * n + x) * 4,
        k = 0.8 + 0.28 * Math.abs(Math.sin((x + y) * 0.8)) + (hash(x, y, 3) - 0.5) * 0.12
      for (let j = 0; j < 3; j++) data[i + j] = clamp((data[i + j] * k) / 255) * 255
    }
  // Watch.
  const glow = [150, 226, 190]
  box(256, 128, 256, 256, 34, [7, 10, 11])
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12,
      s = i % 6 ? 104 : 94
    line(
      384 + Math.cos(a) * s,
      256 + Math.sin(a) * s,
      384 + Math.cos(a) * 114,
      256 + Math.sin(a) * 114,
      i % 6 ? 1.4 : 3,
      i % 6 ? [92, 112, 106] : glow,
    )
  }
  text('04:27', 298, 228, 38, glow, 3.6)
  text('NNE 031', 324, 292, 18, [208, 150, 72], 1.8)
  line(318, 204, 392, 204, 2.5, glow)
  line(392, 204, 450, 204, 2.5, [44, 62, 56])
  text('ALT 0182', 330, 176, 14, [110, 140, 130], 1.4)
  // Name tape.
  box(258, 392, 252, 112, 6, [30, 33, 32])
  text('RESCUE 4', 280, 434, 27, [172, 170, 150], 3.6)
  const map = new T.DataTexture(data, n, n)
  map.colorSpace = T.SRGBColorSpace
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.generateMipmaps = true
  map.anisotropy = 4
  map.needsUpdate = true
  return map
}
