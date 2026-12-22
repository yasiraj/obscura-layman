/** Tarn Valley's ground: one height function, static tiles of several sizes, and a fast lookup that matches them. No DOM here, so Node can test it. */
import { noise } from '../site/terrain'
import { clamp, lerp, smooth } from '../util'

export const COAST = 12500
/** Level that every works, village and airfield stands on */
export const FLOOR = 12
export const DECK = 36
export const RAIL = 520
const REACH = 16384 // half side of the drawn world

const fbm = (x: number, z: number, n: number) => {
  let v = 0,
    g = 0.5
  for (let i = 0; i < n; i++) {
    v += noise(x, z) * g
    g *= 0.5
    const u = x * 1.72 + z * 1.05 + 17.3
    z = z * 1.72 - x * 1.05 + 9.1
    x = u
  }
  return v
}
/** Ridged noise whose valleys stay smooth, 0..1 */
const ridge = (x: number, z: number, n: number) => {
  let v = 0,
    g = 0.56,
    w = 1
  for (let i = 0; i < n; i++) {
    let a = 1 - Math.abs(noise(x, z) * 2 - 1)
    a *= a * w
    v += a * g
    w = Math.min(1, a * 1.9 + 0.12)
    g *= 0.5
    const u = x * 1.72 + z * 1.05 + 31.7
    z = z * 1.72 - x * 1.05 + 5.3
    x = u
  }
  return v
}

/** Centre of the river at a given z. The canyon lies between z = 11500 and 2200. */
export function river(z: number) {
  const canyon = 285 * Math.sin((z - 2050) * 0.00148) + 420 * Math.sin((z - 7000) * 0.00043)
  const meadow = 150 - z * 0.12 + 150 * Math.sin((z - 520) * 0.0021) * smooth(900, -200, z)
  return lerp(meadow, canyon, smooth(-300, 3300, z))
}
/** Half width of the flat floor, river and banks together */
export function halfWidth(z: number) {
  return (
    58 +
    12 * Math.sin(z / 830) +
    34 * Math.exp(-(((z - 8300) / 420) ** 2)) +
    40 * Math.exp(-(((z - 5000) / 380) ** 2)) +
    60 * smooth(11200, 12500, z) +
    14 * smooth(2600, 1200, z)
  )
}
export const LAKE = { x: 500, z: -2650, a: 620, b: 430 }
const coastAt = (x: number) =>
  COAST +
  (noise(x / 900 + 5, 3) - 0.5) * 900 * smooth(250, 1400, Math.abs(x - river(COAST))) +
  (noise(x / 170, 8) - 0.5) * 120
const lakeAt = (x: number, z: number) =>
  Math.hypot((x - LAKE.x) / LAKE.a, (z - LAKE.z) / LAKE.b) + (noise(x / 260 + 70, z / 260) - 0.5) * 0.35

/** Steps up the canyon side: scree, cliff, wooded ledge, cliff, rounded rim */
const profile = (t: number) =>
  t <= 0
    ? 0
    : t >= 1
      ? 1
      : 0.13 * smooth(0, 0.3, t) +
        0.41 * smooth(0.24, 0.42, t) +
        0.07 * smooth(0.4, 0.64, t) +
        0.32 * smooth(0.6, 0.77, t) +
        0.07 * smooth(0.74, 1, t)

/** Centre, side scale and half width of the river for every 8 m of z; the ground asks for them half a million times. */
const course = (() => {
  const n = 4200,
    t = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const z = i * 8 - 16600,
      turn = (river(z + 20) - river(z - 20)) / 40
    t[i * 3] = river(z)
    t[i * 3 + 1] = 1 / Math.sqrt(1 + turn * turn)
    t[i * 3 + 2] = halfWidth(z)
  }
  return t
})()

function natural(x: number, z: number) {
  const inland = coastAt(x) - z
  if (inland < -160) return -45
  const r = (z + 16600) / 8,
    ri = Math.floor(r),
    rf = r - ri,
    rk = ri * 3
  const away = Math.abs(x - course[rk] - (course[rk + 3] - course[rk]) * rf) * course[rk + 1]
  const w = course[rk + 2] + (course[rk + 5] - course[rk + 2]) * rf
  // ---- the high country
  const plateau = 345 + (fbm(x / 1150 + 3, z / 1150, 3) - 0.44) * 300
  const inCanyon = smooth(1500, 2500, z)
  // Peaks stand back from the canyon, and lowest toward the evening sun, so light reaches the strike area.
  const toSun = (x + 560) * 0.94 + (z + 560) * 0.34,
    along = -(x + 560) * 0.34 + (z + 560) * 0.94
  const gap =
    1 - 0.85 * smooth(1700, 500, Math.abs(toSun)) * smooth(1200, 2600, along) * smooth(9500, 7000, along)
  const wild = smooth(420, 3300, away + (z < 1500 ? 1700 : 0)) * gap * smooth(0, 3600, inland)
  let high = plateau
  if (wild > 0)
    high +=
      wild *
      (ridge(x / 2900 + 1.3, z / 2900 + 6.1, 7) * 1500 - 180 + (ridge(x / 640 + 3, z / 640, 4) - 0.4) * 260)
  // ---- the open valley
  const q = Math.hypot((x - 40) / 2050, (z + 420) / 2500) + (fbm(x / 1000 + 8, z / 1000, 3) - 0.44) * 0.62
  const open = smooth(1.62, 0.86, q)
  let floor =
    FLOOR + Math.max(0, away - 900) * 0.016 + (fbm(x / 420, z / 420, 3) - 0.44) * 16 * smooth(120, 700, away)
  // A mountain spur comes down behind the factory.
  if (z < -560 && x < 700) {
    const lean = x + 610 - (z + 640) * 0.42 + (fbm(x / 420, z / 420 + 20, 3) - 0.44) * 420,
      wide = 330 + smooth(-900, -2300, z) * 420
    const spur =
      Math.exp(-((lean / wide) ** 2)) *
      smooth(-600, -860, z + (noise(x / 90, z / 90) - 0.5) * 120 + Math.abs(lean) * 0.35)
    if (spur > 0.004)
      floor += spur * (90 + smooth(-700, -2300, z) * 330 + 520 * ridge(x / 760 + 2.4, z / 760 + 5.3, 5))
  }
  let h = lerp(high, floor, open)
  // ---- river cut
  const width = lerp(150, 46, open) * (0.86 + 0.5 * noise(x / 400 + 11, z / 400))
  if (away < w + width * 1.6 + 40 && z > LAKE.z - 200) {
    const rough = (ridge(x / 170 + 4, z / 170, 4) - 0.36) * 88 + (noise(x / 42, z / 42) - 0.5) * 13
    // Buttresses may lean in only above the banks, never over the flying lane.
    const t = (away - w + Math.max(-9, rough) * inCanyon * smooth(w - 12, w + 40, away)) / width
    const p = inCanyon > 0 ? lerp(smooth(0, 1, t), profile(t), inCanyon) : smooth(0, 1, t)
    const bank = away < w ? lerp(-7, 2.4, smooth(w - 34, w, away)) : 2.4
    h = lerp(h, bank + (h - bank) * p, smooth(LAKE.z - 200, LAKE.z + 100, z))
  }
  const lake = lakeAt(x, z)
  if (lake < 1.35) h = lerp(lerp(-9, 2.2, smooth(0.86, 1, lake)), h, smooth(1, 1.35, lake))
  // ---- ledges and broken rock wherever the land is high and steep
  const crag = smooth(24, 110, h)
  if (crag > 0) {
    h += crag * ((fbm(x / 95 + 2, z / 95, 4) - 0.47) * 34)
    h += crag * 4.2 * Math.sin(h * 0.168 + noise(x / 230, z / 230) * 9)
  }
  if (inland < 420) {
    const k = inland + (fbm(x / 120 + 9, z / 120, 3) - 0.44) * 150
    h =
      inland < 0 || k < 0
        ? Math.min(h, Math.max(-45, Math.min(inland, k) * 0.2))
        : Math.min(h, h * (0.5 * smooth(0, 40, k) + 0.18 * smooth(60, 110, k) + 0.32 * smooth(90, 380, k)))
  }
  return h
}

export type Way = { points: [x: number, z: number, y: number][]; half: number; skirt: number }
type Leg = {
  x: number
  z: number
  y: number
  dx: number
  dz: number
  dy: number
  l2: number
  half: number
  skirt: number
}
const BUCKET = 128
const legs = new Map<number, Leg[]>()
const key = (x: number, z: number) => Math.floor(x / BUCKET) * 4096 + Math.floor(z / BUCKET)
/** Flatten the ground along these lines before the tiles are made. */
export function carve(ways: Way[]) {
  legs.clear()
  for (const w of ways)
    for (let i = 0; i < Math.max(1, w.points.length - 1); i++) {
      const a = w.points[i],
        b = w.points[Math.min(i + 1, w.points.length - 1)],
        r = w.half + w.skirt
      const leg: Leg = {
        x: a[0],
        z: a[1],
        y: a[2],
        dx: b[0] - a[0],
        dz: b[1] - a[1],
        dy: b[2] - a[2],
        l2: 0,
        half: w.half,
        skirt: w.skirt,
      }
      leg.l2 = Math.max(1e-6, leg.dx * leg.dx + leg.dz * leg.dz)
      for (
        let u = Math.floor((Math.min(a[0], b[0]) - r) / BUCKET);
        u <= Math.floor((Math.max(a[0], b[0]) + r) / BUCKET);
        u++
      )
        for (
          let v = Math.floor((Math.min(a[1], b[1]) - r) / BUCKET);
          v <= Math.floor((Math.max(a[1], b[1]) + r) / BUCKET);
          v++
        ) {
          const k = u * 4096 + v,
            list = legs.get(k)
          if (list) list.push(leg)
          else legs.set(k, [leg])
        }
    }
}
export function raw(x: number, z: number) {
  const h = natural(x, z),
    list = legs.get(key(x, z))
  if (!list) return h
  // Every line pulls with its own weight, so crossings meet without a step.
  let free = 1,
    sum = 0,
    all = 0
  for (const l of list) {
    const k = clamp(((x - l.x) * l.dx + (z - l.z) * l.dz) / l.l2),
      d = Math.hypot(x - l.x - l.dx * k, z - l.z - l.dz * k)
    if (d >= l.half + l.skirt) continue
    const pull = 1 - smooth(l.half, l.half + l.skirt, d),
      hard = pull ** 4 + 1e-6
    free = Math.min(free, 1 - pull)
    sum += (l.y + l.dy * k) * hard
    all += hard
  }
  return all ? lerp(sum / all, h, free) : h
}
export { natural }

/** Smooth curve through a few points, about `step` metres apart */
export function curve(points: [number, number][], step = 45): [number, number][] {
  const out: [number, number][] = []
  for (let i = 0; i + 1 < points.length; i++) {
    const p = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]]
    const n = Math.max(1, Math.round(Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1]) / step))
    for (let k = 0; k < n; k++) {
      const t = k / n,
        f = (a: number, b: number, c: number, d: number) =>
          0.5 *
          (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t)
      out.push([f(p[0][0], p[1][0], p[2][0], p[3][0]), f(p[0][1], p[1][1], p[2][1], p[3][1])])
    }
  }
  out.push(points[points.length - 1])
  return out
}

export type Tile = {
  x: number
  z: number
  size: number
  n: number
  step: number
  /** (n+3)² heights with one ring of neighbours */ h: Float32Array
}
const CELL = 256
const WIDE = (REACH * 2) / CELL

/** How far a point is from anything the player passes close to */
function remote(x: number, z: number) {
  const along = z > 12200 ? Math.hypot(x - river(12200), z - 12200) : z < 1800 ? 1e9 : Math.abs(x - river(z))
  const works = Math.max(Math.abs(x + 80) - 780, Math.abs(z + 60) - 620, 0)
  return Math.min(along, works + 160)
}
export function makeLand() {
  const tiles: Tile[] = []
  const map = new Int16Array(WIDE * WIDE).fill(-1)
  const split = (x: number, z: number, size: number) => {
    const cx = x + size / 2,
      cz = z + size / 2
    if (z > COAST + 700) return
    const d = remote(cx, cz) - size * 0.6
    const allowed = d < 130 ? 256 : d < 1100 ? 512 : d < 3000 ? 1024 : d < 7000 ? 2048 : 4096
    if (size > allowed) {
      const s = size / 2
      split(x, z, s)
      split(x + s, z, s)
      split(x, z + s, s)
      split(x + s, z + s, s)
      return
    }
    const n = size === 256 ? 36 : 28,
      step = size / n,
      m = n + 3,
      h = new Float32Array(m * m)
    let top = -45
    for (let j = 0; j < m; j++)
      for (let i = 0; i < m; i++)
        top = Math.max(top, (h[j * m + i] = raw(x + (i - 1) * step, z + (j - 1) * step)))
    if (top < -8) return
    const id = tiles.push({ x, z, size, n, step, h }) - 1
    const u = Math.round((x + REACH) / CELL),
      v = Math.round((z + REACH) / CELL),
      k = size / CELL
    for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) map[(v + b) * WIDE + u + a] = id
  }
  for (let z = -REACH; z < REACH; z += 4096) for (let x = -REACH; x < REACH; x += 4096) split(x, z, 4096)

  function height(x: number, z: number) {
    const u = Math.floor((x + REACH) / CELL),
      v = Math.floor((z + REACH) / CELL)
    if (u < 0 || v < 0 || u >= WIDE || v >= WIDE) return -45
    const id = map[v * WIDE + u]
    if (id < 0) return -45
    const t = tiles[id],
      h = t.h,
      m = t.n + 3
    const p = (x - t.x) / t.step,
      q = (z - t.z) / t.step,
      i = Math.min(p | 0, t.n - 1),
      j = Math.min(q | 0, t.n - 1),
      a = p - i,
      b = q - j,
      k = (j + 1) * m + i + 1
    // Same diagonal as the triangles that are drawn.
    return a + b < 1
      ? h[k] + (h[k + 1] - h[k]) * a + (h[k + m] - h[k]) * b
      : h[k + m + 1] + (h[k + m] - h[k + m + 1]) * (1 - a) + (h[k + 1] - h[k + m + 1]) * (1 - b)
  }
  const sizeAt = (x: number, z: number) => {
    const u = Math.floor((x + REACH) / CELL),
      v = Math.floor((z + REACH) / CELL)
    return u < 0 || v < 0 || u >= WIDE || v >= WIDE ? 0 : (tiles[map[v * WIDE + u]]?.size ?? 0)
  }
  /** 0 shaded by the mountains .. 1 in the sun, for a point `y` metres up */
  function sunlight(x: number, y: number, z: number, dx: number, dy: number, dz: number) {
    let lit = 1
    const flat = Math.hypot(dx, dz) || 1e-6,
      ux = dx / flat,
      uz = dz / flat,
      rise = dy / flat
    for (let d = 26; ; d *= 1.36) {
      const top = y + d * rise
      if (top > 1350 || d > 11000) break
      const over = (top - height(x + ux * d, z + uz * d)) / (d * 0.035 + 5)
      if (over < lit) {
        if (over < -1) return 0
        lit = over
      }
    }
    return smooth(-1, 1, lit)
  }
  return { tiles, height, sizeAt, sunlight }
}
/** Points along the canyon for the pilot, `step` metres apart */
export function centreLine(from: number, to: number, step: number) {
  const out: [number, number][] = []
  for (let z = from; z > to;) {
    out.push([river(z), z])
    const s = (river(z - 1) - river(z + 1)) / 2
    z -= step / Math.sqrt(1 + s * s)
  }
  return out
}
