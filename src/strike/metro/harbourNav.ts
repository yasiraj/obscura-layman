/** Where small civilian craft may go: a chart of clear water, closed routes that never meet, and the
 * boats that run them. Plain numbers only, so it can be tested without a picture.
 *
 * The routes carry the safety. Each one is checked once to stay clear of land, bridges, jetties and
 * every other route, so a boat that follows it cannot beach or collide. The only thing that changes
 * at run time is the speed: a boat slows for bends, waits, and stops short of an active rescue. */
import { clamp, random } from '../util.ts'

export type Spot = { x: number; z: number }
/** Something standing in the water: a capsule from a to b, `r` metres thick. */
export type Bar = { ax: number; az: number; bx: number; bz: number; r: number }
export type Waters = {
  extent: number
  /** Metres from water (positive on land) at the corners of `n` cells a side. */
  grid: { n: number; d: Float32Array }
  /** The same, exactly, for checking finished routes */
  water(x: number, z: number): number
  bars: Bar[]
  /** Places worth a boat nearby */
  sights: Spot[]
  /** Built-up corners of the same grid: boats prefer water the city looks at */
  urban?: Uint8Array
}
/** Keep this water empty: a rescue is under way. */
export type Keep = Spot & { r?: number }
export const KEEP_RADIUS = 150

export type Kind = 'ferry' | 'cruiser' | 'yacht' | 'tug' | 'fisher'
type Spec = {
  length: number
  beam: number
  /** m/s, and m/s² to gather and lose it */
  cruise: number
  accel: number
  brake: number
  /** Least distance from the hull's centre to anything solid */
  room: number
  /** Radius of the turn at each end of the route */
  turn: number
  /** Longest run between the two turns */
  run: number
  /** Seconds it lies still at the end of a run, 0 if it never stops */
  wait: number
}
export const CRAFT: Record<Kind, Spec> = {
  ferry: { length: 22, beam: 7, cruise: 6, accel: 0.22, brake: 0.5, room: 26, turn: 24, run: 560, wait: 12 },
  cruiser: {
    length: 10.6,
    beam: 3.6,
    cruise: 8.2,
    accel: 0.65,
    brake: 0.9,
    room: 18,
    turn: 18,
    run: 440,
    wait: 0,
  },
  yacht: {
    length: 11,
    beam: 3.4,
    cruise: 3.1,
    accel: 0.18,
    brake: 0.45,
    room: 18,
    turn: 16,
    run: 320,
    wait: 0,
  },
  tug: { length: 14, beam: 5, cruise: 4.4, accel: 0.28, brake: 0.65, room: 20, turn: 17, run: 380, wait: 0 },
  fisher: {
    length: 9,
    beam: 3.2,
    cruise: 3.4,
    accel: 0.3,
    brake: 0.65,
    room: 16,
    turn: 14,
    run: 190,
    wait: 24,
  },
}
/** Asked for in this order, so the first few are already a mix. */
export const FLEET: Kind[] = [
  'ferry',
  'cruiser',
  'tug',
  'yacht',
  'fisher',
  'cruiser',
  'yacht',
  'ferry',
  'fisher',
  'cruiser',
  'tug',
  'yacht',
]
/** No two routes come closer than this. Longer than the longest hull. */
export const APART = 34
/** Metres between the points of a finished route */
const PACE = 3
const FAR = 1e12

// ---- the chart

/** Squared distance to the nearest zero along one row (Felzenszwalb and Huttenlocher). */
function sweep(f: Float64Array, n: number, out: Float64Array, v: Int32Array, z: Float64Array) {
  let k = 0
  v[0] = 0
  z[0] = -FAR
  z[1] = FAR
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k])
    while (s <= z[k]) {
      k--
      s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k])
    }
    v[++k] = q
    z[k] = s
    z[k + 1] = FAR
  }
  k = 0
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++
    out[q] = (q - v[k]) * (q - v[k]) + f[v[k]]
  }
}

export function toBar(x: number, z: number, b: Bar) {
  const dx = b.bx - b.ax,
    dz = b.bz - b.az,
    t = clamp(((x - b.ax) * dx + (z - b.az) * dz) / (dx * dx + dz * dz || 1))
  return Math.hypot(x - b.ax - dx * t, z - b.az - dz * t)
}

/** Metres of clear water around any point. Null for a city with none worth sailing. */
export function makeChart(w: Waters) {
  const { n, d } = w.grid,
    side = n + 1,
    step = w.extent / n,
    half = w.extent / 2,
    // Stay well inside the built map: beyond its edge there is nobody to see.
    edge = half - 90
  if (!d.some((v) => v < -step)) return null
  const squared = new Float64Array(side * side)
  for (let j = 0, i = 0; j < side; j++)
    for (let k = 0; k < side; k++, i++) {
      const x = k * step - half,
        z = j * step - half
      squared[i] = d[i] > -4 || Math.abs(x) > edge || Math.abs(z) > edge ? 0 : FAR
    }
  for (const b of w.bars) {
    // A corner is solid if the bar passes within half a cell of it.
    const reach = b.r + step / 2
    const lo = (v: number) => clamp(Math.floor((v - reach + half) / step), 0, n)
    const hi = (v: number) => clamp(Math.ceil((v + reach + half) / step), 0, n)
    for (let j = lo(Math.min(b.az, b.bz)); j <= hi(Math.max(b.az, b.bz)); j++)
      for (let k = lo(Math.min(b.ax, b.bx)); k <= hi(Math.max(b.ax, b.bx)); k++)
        if (toBar(k * step - half, j * step - half, b) <= reach) squared[j * side + k] = 0
  }
  const f = new Float64Array(side),
    out = new Float64Array(side),
    v = new Int32Array(side),
    z = new Float64Array(side + 1)
  for (let k = 0; k < side; k++) {
    for (let j = 0; j < side; j++) f[j] = squared[j * side + k]
    sweep(f, side, out, v, z)
    for (let j = 0; j < side; j++) squared[j * side + k] = out[j]
  }
  const clear = new Float32Array(side * side)
  for (let j = 0; j < side; j++) {
    for (let k = 0; k < side; k++) f[k] = squared[j * side + k]
    sweep(f, side, out, v, z)
    // The shore runs somewhere between two corners, so count half a cell less.
    for (let k = 0; k < side; k++) clear[j * side + k] = Math.max(0, Math.sqrt(out[k]) - 0.5) * step
  }
  function at(x: number, z: number) {
    const fx = (x + half) / step,
      fz = (z + half) / step
    if (!(fx >= 0 && fz >= 0 && fx < n && fz < n)) return 0
    const k = fx | 0,
      j = fz | 0,
      u = fx - k,
      t = fz - j,
      o = j * side + k
    return (
      (clear[o] * (1 - u) + clear[o + 1] * u) * (1 - t) +
      (clear[o + side] * (1 - u) + clear[o + side + 1] * u) * t
    )
  }
  return { at, step, side }
}
export type Chart = NonNullable<ReturnType<typeof makeChart>>

// ---- routes

export type Route = {
  x: Float32Array
  z: Float32Array
  /** radians, unwrapped, so it can be blended */
  heading: Float32Array
  /** the fastest speed here that the bends ahead allow */
  top: Float32Array
  step: number
  length: number
  /** distances along the route where the boat lies still for a while */
  stops: number[]
}

/** Route points by 64 m square, to keep later routes clear of earlier ones. */
function makeTaken() {
  const cells = new Map<number, number[]>()
  const key = (i: number, j: number) => (i + 512) * 1024 + j + 512
  return {
    add(x: number, z: number) {
      const k = key(Math.floor(x / 64), Math.floor(z / 64))
      const list = cells.get(k)
      list ? list.push(x, z) : cells.set(k, [x, z])
    },
    near(x: number, z: number, r: number) {
      const span = Math.ceil(r / 64),
        ci = Math.floor(x / 64),
        cj = Math.floor(z / 64)
      for (let i = ci - span; i <= ci + span; i++)
        for (let j = cj - span; j <= cj + span; j++) {
          const list = cells.get(key(i, j))
          if (!list) continue
          for (let p = 0; p < list.length; p += 2) if (Math.hypot(list[p] - x, list[p + 1] - z) < r) return true
        }
      return false
    },
  }
}

const STRIDE = 16
/** Walk from a point, bending a little each stride towards the roomier side. */
function trace(
  chart: Chart,
  ok: (x: number, z: number) => boolean,
  from: Spot,
  heading: number,
  keep: number,
  far: number,
) {
  const out: Spot[] = []
  let { x, z } = from,
    h = heading
  for (let i = 0; i * STRIDE < far; i++) {
    let best = -1e9,
      turn = 0
    for (const k of [0, -1, 1, -2, 2]) {
      const a = h + k * 0.11,
        nx = x + Math.sin(a) * STRIDE,
        nz = z - Math.cos(a) * STRIDE
      if (!ok(nx, nz)) continue
      const score = Math.min(chart.at(nx, nz), keep) - Math.abs(k) * 2
      if (score > best) ((best = score), (turn = k))
    }
    if (best === -1e9) break
    h += turn * 0.11
    x += Math.sin(h) * STRIDE
    z -= Math.cos(h) * STRIDE
    out.push({ x, z })
  }
  return out
}

/** Two lanes either side of a spine, keeping to the right, joined by a half circle at each end. */
function loop(spine: Spot[], r: number, weave: number, phase: number) {
  const m = spine.length
  // Round off the strides, then add the slow wander of a hand on the wheel.
  let line = spine
  for (let pass = 0; pass < 3; pass++)
    line = line.map((p, i) => {
      if (!i || i === m - 1) return p
      const a = line[i - 1],
        b = line[i + 1]
      return { x: (a.x + p.x * 2 + b.x) / 4, z: (a.z + p.z * 2 + b.z) / 4 }
    })
  const tangent = (l: Spot[], i: number) => {
    const a = l[Math.max(0, i - 1)],
      b = l[Math.min(m - 1, i + 1)],
      d = Math.hypot(b.x - a.x, b.z - a.z) || 1
    return { x: (b.x - a.x) / d, z: (b.z - a.z) / d }
  }
  const run = (m - 1) * STRIDE
  line = line.map((p, i) => {
    const t = tangent(line, i),
      // nothing at the ends, so the turns stay round
      fade = Math.sin((Math.PI * i) / (m - 1)),
      off = weave * fade * Math.sin((i * STRIDE * Math.PI * 2) / Math.max(180, run * 0.7) + phase)
    return { x: p.x - t.z * off, z: p.z + t.x * off }
  })
  const out: Spot[] = []
  const side = (i: number, s: number) => {
    const t = tangent(line, i)
    out.push({ x: line[i].x - t.z * r * s, z: line[i].z + t.x * r * s })
  }
  const cap = (i: number, way: number) => {
    const t = tangent(line, i)
    for (let k = 1; k < 16; k++) {
      const a = (Math.PI * k) / 16,
        c = Math.cos(a) * way,
        s = Math.sin(a) * way
      out.push({ x: line[i].x + (-t.z * c + t.x * s) * r, z: line[i].z + (t.x * c + t.z * s) * r })
    }
  }
  for (let i = 0; i < m; i++) side(i, 1)
  const far = out.length + 7
  cap(m - 1, 1)
  for (let i = m - 1; i >= 0; i--) side(i, -1)
  const near = out.length + 7
  cap(0, -1)
  return { points: out, turns: [far, near] }
}

/** Even points along a closed line, with their headings and the speed each bend allows. */
function measure(points: Spot[], turns: number[], spec: Spec): Route {
  const m = points.length,
    run = [0]
  for (let i = 1; i <= m; i++) {
    const a = points[i - 1],
      b = points[i % m]
    run.push(run[i - 1] + Math.hypot(b.x - a.x, b.z - a.z))
  }
  const length = run[m],
    n = Math.ceil(length / PACE),
    step = length / n,
    x = new Float32Array(n),
    z = new Float32Array(n)
  for (let i = 0, k = 0; i < n; i++) {
    const s = i * step
    while (run[k + 1] < s) k++
    const f = (s - run[k]) / Math.max(1e-6, run[k + 1] - run[k]),
      a = points[k],
      b = points[(k + 1) % m]
    x[i] = a.x + (b.x - a.x) * f
    z[i] = a.z + (b.z - a.z) * f
  }
  // The joins between lane and turn are eased, so the helm never jumps.
  for (let pass = 0; pass < 6; pass++) {
    let px = x[n - 1],
      pz = z[n - 1]
    const fx = x[0],
      fz = z[0]
    for (let i = 0; i < n; i++) {
      const nx = i + 1 < n ? x[i + 1] : fx,
        nz = i + 1 < n ? z[i + 1] : fz,
        ox = x[i],
        oz = z[i]
      x[i] = (px + ox * 2 + nx) / 4
      z[i] = (pz + oz * 2 + nz) / 4
      px = ox
      pz = oz
    }
  }
  const heading = new Float32Array(n),
    top = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n,
      b = (i + 1) % n,
      h = Math.atan2(x[b] - x[a], z[a] - z[b]),
      last = i ? heading[i - 1] : h
    heading[i] = last + Math.atan2(Math.sin(h - last), Math.cos(h - last))
  }
  for (let i = 0; i < n; i++) {
    const turn = heading[(i + 2) % n] - heading[(i + n - 2) % n],
      bend = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) / (step * 4)
    // no more than 0.6 m/s² sideways
    top[i] = Math.min(spec.cruise, Math.sqrt(0.6 / Math.max(1e-4, bend)))
  }
  // Slow down before the bend, not in it.
  for (let pass = 0; pass < 2; pass++)
    for (let i = n - 1; i >= 0; i--)
      top[i] = Math.min(top[i], Math.sqrt(top[(i + 1) % n] ** 2 + 2 * spec.brake * 0.6 * step))
  const stops = spec.wait ? turns.map((i) => (run[i] / step) | 0).map((i) => i * step) : []
  return { x, z, heading, top, step, length, stops }
}

/** One route per boat, as many as the water holds. */
export function planFleet(w: Waters, chart: Chart, seed: number, want: Kind[] = FLEET) {
  const rnd = random(seed),
    half = w.extent / 2,
    { n } = w.grid,
    cell = w.extent / n,
    taken = makeTaken()
  const built = (x: number, z: number) => {
    if (!w.urban) return 0
    for (const r of [80, 170, 260])
      for (let a = 0; a < 8; a++) {
        const i = Math.round((x + Math.sin(a * 0.785) * r + half) / cell),
          j = Math.round((z - Math.cos(a * 0.785) * r + half) / cell)
        if (i >= 0 && j >= 0 && i <= n && j <= n && w.urban[j * (n + 1) + i]) return 1 - r / 400
      }
    return 0
  }
  const seeds: (Spot & { score: number; room: number })[] = []
  for (let z = -half + 112; z < half - 100; z += 48)
    for (let x = -half + 112; x < half - 100; x += 48) {
      const room = chart.at(x, z)
      if (room < 26) continue
      let score = built(x, z) * 1.6 - (Math.hypot(x, z) / w.extent) * 1.2 + rnd() * 0.9
      for (const p of w.sights) score += 0.8 * Math.exp(-Math.hypot(p.x - x, p.z - z) / 380)
      seeds.push({ x, z, room, score })
    }
  seeds.sort((a, b) => b.score - a.score)

  const out: { kind: Kind; route: Route }[] = []
  const full = new Set<Kind>()
  for (const kind of want) {
    if (full.has(kind)) continue
    const spec = CRAFT[kind],
      need = spec.room + spec.turn
    let tries = 0,
      found: Route | undefined
    for (const from of seeds) {
      if (from.room < need + 4 || taken.near(from.x, from.z, APART + spec.turn)) continue
      if (++tries > 40) break
      const ok = (x: number, z: number) => chart.at(x, z) >= need && !taken.near(x, z, APART + spec.turn)
      if (!ok(from.x, from.z)) continue
      // Of six bearings take the longest way through.
      const turn = rnd() * Math.PI
      let spine: Spot[] = []
      const far = spec.run * (0.65 + rnd() * 0.35)
      for (let a = 0; a < 6; a++) {
        const h = turn + (a * Math.PI) / 6
        const ahead = trace(chart, ok, from, h, need + 30, far / 2),
          astern = trace(chart, ok, from, h + Math.PI, need + 30, far - ahead.length * STRIDE)
        const way = [...astern.reverse(), from, ...ahead]
        if (way.length > spine.length) spine = way
      }
      // A spine that curls back would cross its own lanes.
      const apart = spec.turn * 2 + 10,
        lag = Math.ceil(apart / STRIDE) + 2
      const curl = spine.findIndex((p, i) =>
        spine.some((q, j) => j < i - lag && Math.hypot(p.x - q.x, p.z - q.z) < apart),
      )
      if (curl >= 0) spine.length = curl
      // Shorten until it checks out.
      const weave = 6 + rnd() * 12,
        phase = rnd() * Math.PI * 2
      while (!found && spine.length >= 5) {
        for (const amount of [weave, 0]) {
          const { points, turns } = loop(spine, spec.turn, amount, phase)
          const route = measure(points, turns, spec)
          let good = true
          for (let i = 0; good && i < route.x.length; i++) {
            const x = route.x[i],
              z = route.z[i]
            good =
              chart.at(x, z) >= spec.room && !taken.near(x, z, APART) && w.water(x, z) < -spec.length / 2 - 3
          }
          if (good) {
            found = route
            break
          }
        }
        spine = spine.slice(1, -1)
      }
      if (found) break
    }
    if (!found) {
      full.add(kind)
      continue
    }
    for (let i = 0; i < found.x.length; i++) taken.add(found.x[i], found.z[i])
    out.push({ kind, route: found })
  }
  return out
}

// ---- under way

export type Boat = {
  kind: Kind
  route: Route
  /** metres along the route */
  s: number
  speed: number
  x: number
  z: number
  heading: number
  /** radians per second, positive to starboard */
  turning: number
  /** seconds still to lie where it is */
  waiting: number
  /** which stop comes next */
  next: number
  /** stopped short of a rescue */
  holding: boolean
  /** taken off the water: it was inside a rescue's circle when the call came */
  away: boolean
  phase: number
}

const STEP = 1 / 30

export function makeFleet(routes: { kind: Kind; route: Route }[], seed: number) {
  const rnd = random(seed + 71)
  const boats: Boat[] = routes.map(({ kind, route }) => {
    const boat: Boat = {
      kind,
      route,
      s: rnd() * route.length,
      speed: 0,
      x: 0,
      z: 0,
      heading: 0,
      turning: 0,
      waiting: 0,
      next: 0,
      holding: false,
      away: false,
      phase: rnd() * Math.PI * 2,
    }
    const after = route.stops.findIndex((s) => s > boat.s)
    boat.next = Math.max(0, after)
    put(boat)
    boat.speed = route.top[(boat.s / route.step) | 0] * 0.8
    return boat
  })
  function put(b: Boat) {
    const r = b.route,
      n = r.x.length,
      f = b.s / r.step,
      i = Math.floor(f) % n,
      j = (i + 1) % n,
      t = f - Math.floor(f)
    b.x = r.x[i] + (r.x[j] - r.x[i]) * t
    b.z = r.z[i] + (r.z[j] - r.z[i]) * t
    const d = r.heading[j] - r.heading[i]
    b.heading = r.heading[i] + Math.atan2(Math.sin(d), Math.cos(d)) * t
  }
  let time = 0,
    slack = 0
  let keep: Required<Keep> | null = null
  /** Is any part of this hull, lying at x, z, inside the rescue's circle? */
  const inside = (b: Boat, x: number, z: number) =>
    !!keep && Math.hypot(x - keep.x, z - keep.z) < keep.r + CRAFT[b.kind].length / 2 + 2

  function watch(next: Keep | null | undefined) {
    if (!next) return void (keep = null)
    const r = next.r ?? KEEP_RADIUS
    if (keep && keep.x === next.x && keep.z === next.z && keep.r === r) return
    keep = { x: next.x, z: next.z, r }
    for (const b of boats) if (inside(b, b.x, b.z)) ((b.away = true), (b.speed = 0))
  }
  /** Metres it may still go before its bow would enter the circle. */
  function short(b: Boat) {
    if (!keep) return 1e9
    const spec = CRAFT[b.kind],
      r = b.route,
      // Looking far enough ahead to stop gently
      look = (b.speed * b.speed) / spec.brake + 45
    // Further off than it can reach: nothing to check.
    if (Math.hypot(b.x - keep.x, b.z - keep.z) > keep.r + spec.length + look + 20) return 1e9
    for (let d = 0; d < look; d += 3) {
      const i = Math.floor((b.s + d) / r.step) % r.x.length
      if (inside(b, r.x[i], r.z[i])) return Math.max(0, d - 5)
    }
    return 1e9
  }
  function step(h: number) {
    time += h
    for (const b of boats) {
      if (b.away) continue
      const spec = CRAFT[b.kind],
        r = b.route
      const was = b.heading
      // A hand on the throttle: never quite the same speed for long.
      let target =
        r.top[Math.floor(b.s / r.step) % r.x.length] * (0.86 + 0.14 * Math.sin(time * 0.09 + b.phase * 3))
      let stop = 1e9
      if (r.stops.length) {
        stop = (r.stops[b.next] - b.s + r.length) % r.length
        // Just passed it, by rounding
        if (stop > r.length - 2) stop = 0
        if (b.waiting > 0) {
          b.waiting -= h
          target = 0
          if (b.waiting <= 0) b.next = (b.next + 1) % r.stops.length
        } else if (stop < 0.7) {
          b.waiting = spec.wait * (0.7 + 0.6 * Math.abs(Math.sin(b.phase + time)))
          target = 0
          b.speed = 0
        } else target = Math.min(target, Math.max(0.35, Math.sqrt(spec.brake * stop)))
      }
      const free = short(b)
      b.holding = free < 30
      if (free < 1e9) target = Math.min(target, Math.sqrt(spec.brake * free))
      b.speed += clamp(target - b.speed, -spec.brake * 1.5 * h, spec.accel * h)
      const moved = Math.min(b.speed * h, free, b.waiting > 0 ? 0 : 1e9)
      if (moved < b.speed * h) b.speed = moved / h
      b.s = (b.s + moved) % r.length
      put(b)
      const d = b.heading - was
      b.turning = Math.atan2(Math.sin(d), Math.cos(d)) / h
    }
  }
  return {
    boats,
    /** Reserve water with enough room to stop each approaching boat under its own power. */
    rescueClear(x: number, z: number) {
      for (const b of boats) {
        if (b.away) continue
        const spec = CRAFT[b.kind]
        if (
          Math.hypot(x - b.x, z - b.z) <
          KEEP_RADIUS + spec.length / 2 + 10 + (b.speed * b.speed) / (2 * spec.brake)
        )
          return false
      }
      return true
    },
    get keep() {
      return keep
    },
    /** `unseen` says whether a boat could come back now without popping into view. */
    update(dt: number, rescue?: Keep | null, unseen?: (b: Boat) => boolean) {
      watch(rescue)
      for (const b of boats) if (b.away && !inside(b, b.x, b.z) && (!unseen || unseen(b))) b.away = false
      if (!(dt > 0)) return
      slack += Math.min(0.25, dt)
      while (slack >= STEP - 1e-9) {
        step(STEP)
        slack -= STEP
      }
    },
  }
}
export type Fleet = ReturnType<typeof makeFleet>
