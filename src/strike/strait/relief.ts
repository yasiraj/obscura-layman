/** Sable Strait: invented islands, cliffs and sea stacks. Pure numbers, so it can also be checked without a browser. */
import * as T from 'three'
import { noise } from '../site/terrain'
import { clamp, lerp, smooth } from '../util'

export const STEP = 7,
  X0 = -3105,
  Z0 = -2702,
  NX = 888,
  NZ = 1680
/** Side of the shore texture; it is centred on the origin and must reach past the southern islands. */
export const EXTENT = 19000
const SHORE = 1900
export type Pad = { x: number; z: number; r: number; y: number }

const fbm = (x: number, z: number, n: number) => {
  let v = 0,
    g = 0.5
  for (let i = 0; i < n; i++) {
    v += noise(x, z) * g
    g *= 0.5
    ;[x, z] = [x * 1.72 + z * 1.05 + 17.3, z * 1.72 - x * 1.05 + 9.1]
  }
  return v
}
const ridge = (x: number, z: number) => {
  let v = 0,
    g = 0.55
  for (let i = 0; i < 5; i++) {
    const n = 1 - Math.abs(noise(x, z) * 2 - 1)
    v += n * n * g
    g *= 0.46
    ;[x, z] = [x * 1.7 + z * 1.1 + 31.7, z * 1.7 - x * 1.1 + 5.3]
  }
  return v
}

/** centre x, z, radius x, z, height of the peaks, height of the cliffs */
const ISLES: [number, number, number, number, number, number][] = [
  [-900, -1150, 780, 640, 300, 62], // behind the pens
  [1660, -140, 780, 860, 260, 50], // depot and radio mast
  [-2200, 2750, 760, 1000, 330, 66],
  [2060, 2330, 560, 480, 240, 60],
  [2130, 5050, 760, 760, 280, 34], // village
  [1360, 5690, 150, 130, 0, 26], // lighthouse point
  [-2080, 6350, 660, 800, 300, 64],
  [1980, 7850, 600, 640, 260, 60],
  [-170, 8080, 185, 125, 46, 58], // islet in the middle of the southern approach
  [640, -1750, 420, 250, 170, 60],
]
/** The pens stand in a notch cut out of a straight cliff. x and z are grid lines. */
export const PENS = {
  x: -520,
  z: -468,
  half: [142, 20, 44] as [number, number, number],
  west: -655,
  east: -382,
  back: -504,
}
export const VILLAGE = { x: 1560, z: 5030, r: 330 }
export const LIGHTHOUSE = { x: 1345, z: 5700 }

/** Metres inside the coast; negative at sea. `near` stops early far from land. */
function coast(x: number, z: number) {
  let rough = -1e9
  for (const [cx, cz, rx, rz] of ISLES) {
    const m = Math.min(rx, rz),
      d = (1 - Math.hypot((x - cx) / rx, (z - cz) / rz)) * m
    if (d > rough) rough = d
  }
  const bx = Math.abs(x + 520),
    bz = Math.abs(z + 580),
    block = Math.min(248 - bx, 154 - bz)
  if (rough < -230 && block < -120) return -400
  const wx = x + (fbm(x / 240 + 4, z / 240, 4) - 0.47) * 250,
    wz = z + (fbm(x / 240, z / 240 + 40, 4) - 0.47) * 250
  let best = -1e9
  for (const [cx, cz, rx, rz] of ISLES) {
    const d = (1 - Math.hypot((wx - cx) / rx, (wz - cz) / rz)) * Math.min(rx, rz)
    if (d > best) best = d
  }
  // Broad bays bite into the round outline; they never reach the village, the lighthouse or the pens.
  const keep =
    smooth(300, 620, Math.hypot(x - VILLAGE.x, z - VILLAGE.z)) *
    smooth(330, 520, Math.hypot(x + 520, z + 640)) *
    smooth(150, 260, Math.hypot(x - LIGHTHOUSE.x, z - LIGHTHOUSE.z))
  best -=
    (Math.max(0, noise(x / 390 + 31, z / 390 + 12) - 0.42) * 700 +
      Math.max(0, noise(x / 170 + 3, z / 170 + 52) - 0.5) * 210 -
      45) *
    keep
  // Gullies and small coves
  best += (fbm(x / 62 + 80, z / 62, 3) - 0.44) * 58
  return Math.max(best, block + (fbm(x / 40, z / 40 + 9, 3) - 0.44) * 34)
}
function raw(x: number, z: number) {
  const inland = coast(x, z)
  if (x >= PENS.west && x <= PENS.east && z >= PENS.back && z < -380) return -14
  if (inland < 0) return Math.max(-45, inland * 0.24 - 0.4)
  let peak = 0,
    wall = 0,
    sum = 0
  for (const [cx, cz, rx, rz, p, c] of ISLES) {
    const w = Math.max(0, 1.35 - Math.hypot((x - cx) / rx, (z - cz) / rz)) ** 2
    peak += p * w
    wall += c * w
    sum += w
  }
  if (sum) ((peak /= sum), (wall /= sum))
  else wall = 60
  const cliff = wall * (0.45 + 1.0 * noise(x / 210 + 9, z / 210 + 3))
  const steps =
    smooth(0, 10, inland) * 0.5 +
    smooth(13, 26, inland + (noise(x / 25, z / 25) - 0.5) * 20) * 0.32 +
    smooth(34, 60, inland + (noise(x / 38, z / 38 + 7) - 0.5) * 34) * 0.18
  let h = cliff * steps + (fbm(x / 34, z / 34, 3) - 0.44) * 13 * smooth(2, 24, inland)
  h += ridge(x / 560 + 2.2, z / 560 + 7.7) ** 1.45 * peak * 1.5 * smooth(20, 420, inland)
  h += (fbm(x / 74, z / 74, 4) - 0.47) * 30 * smooth(15, 120, inland)
  // Gentle shelf for the village, with a small beach
  const town = smooth(VILLAGE.r * 1.5, VILLAGE.r * 0.75, Math.hypot(x - VILLAGE.x, (z - VILLAGE.z) * 0.85))
  if (town > 0)
    h = lerp(
      h,
      1.2 +
        16 * smooth(0, 160, inland) +
        34 * smooth(120, 420, inland) +
        (noise(x / 45, z / 45) - 0.5) * 3 * smooth(10, 50, inland),
      town,
    )
  // Rock stands proud over the back of the pens.
  const over = smooth(230, 150, Math.abs(x + 520)) * smooth(-690, -600, z)
  if (over > 0) h = Math.max(h, (50 + 26 * noise(x / 40, z / 40)) * over * smooth(0, 14, inland))
  return Math.max(0.5 * smooth(0, 4, inland), h)
}

// ---- sea stacks: x, z, foot radius, height
export const STACKS: [number, number, number, number][] = [
  [-430, 8700, 58, 105],
  [330, 8560, 66, 128],
  [560, 7820, 46, 84],
  [-560, 7450, 62, 112],
  [130, 7280, 52, 96],
  [-120, 6720, 44, 78],
  [430, 6500, 64, 124],
  [-420, 6380, 40, 70],
  [-250, 4960, 60, 118],
  [330, 4840, 50, 90],
  [60, 4330, 66, 136],
  [-430, 4080, 48, 86],
  [470, 3930, 56, 104],
  [-130, 3480, 46, 82],
  [270, 3260, 62, 116],
  [-460, 3010, 54, 98],
  [40, 2690, 40, 66],
  [520, 2660, 46, 80],
]
const N = 60,
  M = 40,
  CELL = 3
type Raster = { x0: number; z0: number; n: number; y: Float32Array; rim: Float32Array }
export function makeRelief(pads: Pad[]) {
  for (const p of pads) if (p.y < 0) p.y = Math.max(7, raw(p.x, p.z))
  const h = new Float32Array(NX * NZ)
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NX; i++) {
      const x = X0 + i * STEP,
        z = Z0 + j * STEP
      let y = raw(x, z)
      for (const p of pads) {
        const d = Math.hypot(x - p.x, z - p.z)
        if (d < p.r * 2.2 + 8) y = lerp(p.y, y, smooth(p.r + 8, p.r * 2.2 + 8, d))
      }
      h[j * NX + i] = y
    }
  // Stacks: lumpy columns with ledges, wave-cut notch and a broken crown
  const pos: number[] = [],
    index: number[] = [],
    rasters: Raster[] = []
  STACKS.forEach(([x, z, r, tall], s) => {
    const o = pos.length / 3,
      long = 0.72 + 0.4 * noise(s * 3.7, 2),
      turn = s * 1.3,
      ct = Math.cos(turn),
      st = Math.sin(turn),
      rim = new Float32Array(N).fill(0)
    for (let j = 0; j <= M; j++) {
      const k = j / M
      for (let i = 0; i <= N; i++) {
        const a = ((i % N) / N) * Math.PI * 2,
          c = Math.cos(a),
          q = Math.sin(a)
        const lump = noise(c * 1.6 + s * 9 + 20, q * 1.6 + k * 1.1 + 40),
          fine = noise(c * 6 + s * 5 + 60, q * 6 + k * 6 + 80),
          chip = noise(c * 15 + s * 7 + 90, q * 15 + k * 17 + 30)
        // Layers of harder rock stand out as ledges; vertical joints split the faces.
        const layer = Math.floor(k * 9 + lump * 1.6),
          ledge = noise(layer * 3.1 + s * 7, s + 0.5) - 0.5,
          joint = Math.abs(noise(c * 4.3 + s * 3 + 11, q * 4.3 + 70) - 0.5)
        const body =
          k < 0.86 ? 1 - 0.46 * k ** 1.3 + 0.28 * (1 - k) ** 9 : lerp(0.6, 0, ((k - 0.86) / 0.14) ** 1.6)
        const R = Math.max(
          0,
          r *
            body *
            (0.62 +
              0.55 * lump +
              0.34 * (fine - 0.5) +
              0.12 * (chip - 0.5) +
              0.2 * ledge -
              0.35 * smooth(0.09, 0, joint)),
        )
        const y =
          -12 +
          (tall + 12) * Math.min(1, k * 1.05) +
          (k > 0.8 ? (lump - 0.5) * tall * 0.22 + (chip - 0.5) * 5 : 0)
        const u = c * R,
          v = q * R * long,
          lean = k * k * r * 0.22 * Math.sin(s * 2.4)
        pos.push(x + u * ct - v * st + lean, y, z + u * st + v * ct)
        if (i < N && y < 4) rim[i] = Math.hypot(u * ct - v * st, u * st + v * ct)
      }
    }
    for (let j = 0; j < M; j++)
      for (let i = 0; i < N; i++) {
        const a = o + j * (N + 1) + i,
          b = a + N + 1
        index.push(a, b, a + 1, b, b + 1, a + 1)
      }
    // The same triangles, seen from above, give the collision height.
    const n = Math.ceil((r * 3.2) / CELL),
      x0 = x - (n * CELL) / 2,
      z0 = z - (n * CELL) / 2,
      top = new Float32Array(n * n).fill(-45)
    for (let t = index.length - M * N * 6; t < index.length; t += 3) {
      const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3]
      const ax = (pos[a] - x0) / CELL,
        az = (pos[a + 2] - z0) / CELL,
        bx = (pos[b] - x0) / CELL,
        bz = (pos[b + 2] - z0) / CELL,
        cx = (pos[c] - x0) / CELL,
        cz = (pos[c + 2] - z0) / CELL
      const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
      if (Math.abs(det) < 1e-6) continue
      for (
        let v = Math.max(0, Math.ceil(Math.min(az, bz, cz)));
        v <= Math.min(n - 1, Math.max(az, bz, cz));
        v++
      )
        for (
          let u = Math.max(0, Math.ceil(Math.min(ax, bx, cx)));
          u <= Math.min(n - 1, Math.max(ax, bx, cx));
          u++
        ) {
          const p = ((bz - cz) * (u - cx) + (cx - bx) * (v - cz)) / det,
            q = ((cz - az) * (u - cx) + (ax - cx) * (v - cz)) / det
          if (p < 0 || q < 0 || p + q > 1) continue
          const y = p * pos[a + 1] + q * pos[b + 1] + (1 - p - q) * pos[c + 1]
          if (y > top[v * n + u]) top[v * n + u] = y
        }
    }
    rasters.push({ x0, z0, n, y: top, rim })
  })

  const south = Math.min(...STACKS.map((s) => s[1] - s[2] * 1.6)),
    north = Math.max(...STACKS.map((s) => s[1] + s[2] * 1.6))
  function height(x: number, z: number) {
    const u = (x - X0) / STEP,
      v = (z - Z0) / STEP
    let y = -45
    if (u >= 0 && v >= 0 && u < NX - 1 && v < NZ - 1) {
      const i = u | 0,
        j = v | 0,
        a = u - i,
        b = v - j,
        k = j * NX + i
      y =
        a + b < 1
          ? h[k] + (h[k + 1] - h[k]) * a + (h[k + NX] - h[k]) * b
          : h[k + NX + 1] + (h[k + NX] - h[k + NX + 1]) * (1 - a) + (h[k + 1] - h[k + NX + 1]) * (1 - b)
    }
    if (z < south || z > north || x < -700 || x > 700) return y
    for (let s = 0; s < rasters.length; s++) {
      const r = rasters[s],
        p = (x - r.x0) / CELL,
        q = (z - r.z0) / CELL
      if (p < 0 || q < 0 || p >= r.n - 1 || q >= r.n - 1) continue
      const i = p | 0,
        j = q | 0,
        a = p - i,
        b = q - j,
        k = j * r.n + i
      const t =
        (r.y[k] * (1 - a) + r.y[k + 1] * a) * (1 - b) + (r.y[k + r.n] * (1 - a) + r.y[k + r.n + 1] * a) * b
      if (t > y) y = t
    }
    return y
  }
  /** Metres of open water to the nearest rock; at most about 400. */
  function clear(x: number, z: number) {
    let d = -coast(x, z)
    if (x > PENS.west && x < PENS.east && z > PENS.back && z < -380) d = Math.max(d, 40)
    for (let s = 0; s < STACKS.length; s++) {
      const [sx, sz, r] = STACKS[s],
        dx = x - sx,
        dz = z - sz,
        far = Math.hypot(dx, dz)
      if (far - r * 1.7 > d) continue
      // Nearest rim point; the rim is only listed by its own angle, so look at all of it.
      const [ct, st, long] = [Math.cos(s * 1.3), Math.sin(s * 1.3), 0.72 + 0.4 * noise(s * 3.7, 2)]
      const u = dx * ct + dz * st,
        v = (-dx * st + dz * ct) / long,
        i = Math.round((Math.atan2(v, u) / (Math.PI * 2) + 1) * N) % N
      d = Math.min(d, far - rasters[s].rim[i])
    }
    return d
  }
  function shore() {
    const n = SHORE,
      out = new Uint8Array(n * n).fill(255),
      step = EXTENT / n
    const mark = (x0: number, z0: number, x1: number, z1: number) => {
      const c = (v: number) => clamp(Math.floor((v + EXTENT / 2) / step), 0, n - 1)
      for (let j = c(z0); j <= c(z1); j++)
        for (let i = c(x0); i <= c(x1); i++) {
          if (out[j * n + i] !== 255) continue
          out[j * n + i] = Math.min(
            254,
            clamp(clear((i + 0.5) * step - EXTENT / 2, (j + 0.5) * step - EXTENT / 2) / 90) * 255,
          )
        }
    }
    for (const [x, z, rx, rz] of ISLES) mark(x - rx - 260, z - rz - 260, x + rx + 260, z + rz + 260)
    for (const [x, z, r] of STACKS) mark(x - r - 110, z - r - 110, x + r + 110, z + r + 110)
    mark(PENS.x - 380, PENS.z - 300, PENS.x + 380, PENS.z + 200)
    const t = new T.DataTexture(out, n, n, T.RedFormat)
    t.minFilter = t.magFilter = T.LinearFilter
    t.needsUpdate = true
    return t
  }
  /** Lamp posts in the water at the southern foot of every stack */
  const feet = STACKS.map(([x, z, r]): [number, number, number] => {
    let q = z + r * 0.4
    while (q < z + r * 2 && height(x, q) > 1) q += 1.5
    return [x, 8.4, q + 5]
  })
  return { h, height, clear, shore, feet, pos, index, sides: N }
}
export type Relief = ReturnType<typeof makeRelief>
