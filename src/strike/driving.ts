/** How cars, lorries and ships move: tyres, brakes, springs, queues, junctions and hulls. No rendering here. */
import { angle, clamp, smooth } from './util.ts'

type Net = { nodes: { x: number; z: number }[]; links: number[][] }
export type Walker = { x: number; z: number; heading: number; mood: string; clip?: string; hidden?: boolean }
/** Metres right of the middle of the road */
export const LANE = 2.4
/** Longest step for the physics. A slow frame takes several. */
const STEP = 1 / 60
const steps = (dt: number) => Math.max(1, Math.ceil(dt / STEP - 0.05))

// ---- paths

/** Lines and arcs, six numbers each: x, z, heading, curvature (right positive), length, start. */
export type Track = { data: Float64Array; n: number; end: number; loop: boolean }
const W = 6
export const makeTrack = (room = 40): Track => ({
  data: new Float64Array(room * W),
  n: 0,
  end: 0,
  loop: false,
})
/** Where the last `pose` or `project` ended up. */
export const spot = { x: 0, z: 0, heading: 0, bend: 0, s: 0, side: 0, piece: 0 }

function push(t: Track, x: number, z: number, h: number, k: number, length: number) {
  if (length < 1e-4) return
  if ((t.n + 1) * W > t.data.length) {
    const more = new Float64Array(t.data.length * 2)
    more.set(t.data)
    t.data = more
  }
  const o = t.n++ * W,
    d = t.data
  d[o] = x
  d[o + 1] = z
  d[o + 2] = h
  d[o + 3] = k
  d[o + 4] = length
  d[o + 5] = t.end
  t.end += length
}
function along(t: Track, i: number, d: number) {
  const o = i * W,
    a = t.data
  const h = a[o + 2],
    k = a[o + 3]
  spot.heading = h + k * d
  spot.bend = k
  spot.piece = i
  spot.s = a[o + 5] + d
  if (Math.abs(k) < 1e-7) {
    spot.x = a[o] + Math.sin(h) * d
    spot.z = a[o + 1] - Math.cos(h) * d
  } else {
    spot.x = a[o] + (Math.cos(h) - Math.cos(spot.heading)) / k
    spot.z = a[o + 1] - (Math.sin(spot.heading) - Math.sin(h)) / k
  }
  return spot
}
/** The path `s` metres from its start. `from` is a piece at or before it. */
export function pose(t: Track, s: number, from = 0) {
  if (t.loop && s >= t.end) ((s -= t.end), (from = 0))
  let i = Math.min(from, t.n - 1)
  while (i < t.n - 1 && s > t.data[i * W + 5] + t.data[i * W + 4]) i++
  return along(t, i, s - t.data[i * W + 5])
}
/** Distance along piece i closest to a point. Sets `spot.side`, metres right of the path. */
function foot(t: Track, i: number, x: number, z: number) {
  const o = i * W,
    a = t.data
  const h = a[o + 2],
    k = a[o + 3]
  const sin = Math.sin(h),
    cos = Math.cos(h),
    dx = x - a[o],
    dz = z - a[o + 1]
  if (Math.abs(k) < 1e-7) {
    spot.side = dx * cos + dz * sin
    return dx * sin - dz * cos
  }
  const cx = dx - cos / k,
    cz = dz - sin / k,
    q = k > 0 ? -1 : 1
  spot.side = 1 / k + q * Math.hypot(cx, cz)
  const turn = angle(Math.atan2(cz * q, cx * q) - h) / k
  const round = (Math.PI * 2) / Math.abs(k)
  return turn < (a[o + 4] - round) / 2 ? turn + round : turn
}
/** The nearest point of the path, never behind piece `from`. */
export function project(t: Track, x: number, z: number, from: number) {
  let i = from
  for (let guard = 0; guard < 6; guard++) {
    const d = foot(t, i, x, z)
    if (d <= t.data[i * W + 4] || (!t.loop && i >= t.n - 1)) {
      const side = spot.side
      along(t, i, d)
      spot.side = side
      return spot
    }
    i = (i + 1) % t.n
  }
  return along(t, i, 0)
}
const headingOf = (ax: number, az: number, bx: number, bz: number) => Math.atan2(bx - ax, az - bz)

/** The pen draws lanes beside a chain of points and rounds every corner. */
type Pen = { x: number; z: number; h: number }
/** Turns round in a pear shape, because a car cannot turn on the spot. */
function turnBack(t: Track, pen: Pen, x: number, z: number, side: number, radius: number) {
  const r = Math.max(radius, side * 1.05)
  const swing = Math.acos((side + r) / (2 * r))
  // The far side of the loop touches the end of the road.
  const reach = 2 * r * Math.sin(swing) + r
  const room = (x - pen.x) * Math.sin(pen.h) - (z - pen.z) * Math.cos(pen.h) - reach
  line(t, pen, Math.max(0, room))
  arc(t, pen, 1 / r, swing * r)
  arc(t, pen, -1 / r, (Math.PI + 2 * swing) * r)
  arc(t, pen, 1 / r, swing * r)
  return reach
}
function line(t: Track, pen: Pen, length: number) {
  push(t, pen.x, pen.z, pen.h, 0, length)
  pen.x += Math.sin(pen.h) * length
  pen.z -= Math.cos(pen.h) * length
}
function arc(t: Track, pen: Pen, k: number, length: number) {
  push(t, pen.x, pen.z, pen.h, k, length)
  const h = pen.h + k * length
  pen.x += (Math.cos(pen.h) - Math.cos(h)) / k
  pen.z -= (Math.sin(h) - Math.sin(pen.h)) / k
  pen.h = h
}
/** Draws up to point b and round it, ready to head for c. Returns where the corner is along the path. */
function corner(
  t: Track,
  pen: Pen,
  b: { x: number; z: number },
  c: { x: number; z: number },
  side: number,
  right: number,
  left: number,
  back: number,
) {
  const next = headingOf(b.x, b.z, c.x, c.z),
    turn = angle(next - pen.h),
    much = Math.abs(turn)
  const fx = Math.sin(pen.h),
    fz = -Math.cos(pen.h)
  const ahead = (b.x - pen.x) * fx + (b.z - pen.z) * fz
  if (much > 3) {
    turnBack(t, pen, b.x, b.z, side, back)
    pen.h = next
    return t.end
  }
  if (much < 0.004) {
    line(t, pen, Math.max(0, ahead))
    pen.x = b.x + Math.cos(next) * side
    pen.z = b.z + Math.sin(next) * side
    pen.h = next
    return t.end
  }
  const half = Math.tan(much / 2),
    inner = side * Math.tan(turn / 2)
  const span = Math.hypot(c.x - b.x, c.z - b.z)
  const trim = Math.max(
    0.2,
    // A slight bend gets a wide arc, so nobody brakes for it.
    Math.min(Math.max((turn > 0 ? right : left) * half, 6), ahead - inner - 0.1, span * 0.55 - inner),
  )
  line(t, pen, Math.max(0, ahead - inner - trim))
  const r = trim / half,
    from = t.end
  arc(t, pen, Math.sign(turn) / r, r * much)
  const at = from + (r * much) / 2
  // Back onto the exact lane, so nothing adds up over the kilometres.
  pen.x = b.x + Math.cos(next) * side + Math.sin(next) * (inner + trim)
  pen.z = b.z + Math.sin(next) * side - Math.cos(next) * (inner + trim)
  pen.h = next
  return at
}
/** There and back along a chain of points, as one closed path. `half` is where the way back begins, `lead` how far from the first point it starts. */
export function makeCircuit(
  points: [number, number][],
  side: number,
  radius: number,
  back: number,
  returns = true,
): Track & { half: number; lead: number } {
  const t = makeTrack(points.length * 4 + 12)
  const p = points.map(([x, z]) => ({ x, z }))
  const last = p.length - 1
  const pen: Pen = { x: 0, z: 0, h: headingOf(p[0].x, p[0].z, p[1].x, p[1].z) }
  pen.x = p[0].x + Math.cos(pen.h) * side
  pen.z = p[0].z + Math.sin(pen.h) * side
  let lead = 0
  if (returns) {
    const r = Math.max(back, side * 1.05)
    lead = Math.min(
      r * (2 * Math.sin(Math.acos((side + r) / (2 * r))) + 1),
      Math.hypot(p[1].x - p[0].x, p[1].z - p[0].z) * 0.6,
    )
    pen.x += Math.sin(pen.h) * lead
    pen.z -= Math.cos(pen.h) * lead
  }
  const run = (from: number, to: number, way: number) => {
    for (let i = from; i !== to; i += way) corner(t, pen, p[i], p[i + way], side, radius, radius, back)
    const e = p[to]
    if (returns) return turnBack(t, pen, e.x, e.z, side, back)
    line(t, pen, Math.max(0, (e.x - pen.x) * Math.sin(pen.h) - (e.z - pen.z) * Math.cos(pen.h)))
    return 0
  }
  const loop = run(1, last, 1)
  const half = t.end - loop
  if (returns) {
    run(last - 1, 0, -1)
    t.loop = true
  }
  return Object.assign(t, { half, lead })
}

// ---- road vehicles

export type Chassis = {
  /** Axle to axle, wheel to wheel, half width, bumpers from the middle, rear axle behind the middle */
  base: number
  track: number
  wide: number
  long: number
  rear: number
  steer: number
  turning: number
  accel: number
  brake: number
  grip: number
  spring: number
  damping: number
  dive: number
  lean: number
}
export function makeChassis(half: { x: number; y: number; z: number }, lorry = half.y > 1.5): Chassis {
  const base = lorry ? half.z * 2 - 3.23 : half.z * 1.22
  return {
    base,
    track: half.x * 1.7,
    wide: half.x,
    long: half.z,
    rear: lorry ? half.z - 1.95 : base / 2,
    steer: lorry ? 0.68 : 0.62,
    turning: lorry ? 0.75 : 0.95,
    accel: lorry ? 1.5 : 2.2,
    brake: lorry ? 6.5 : 7.5,
    grip: lorry ? 2.3 : 2.7,
    spring: lorry ? 6.6 : 9.6,
    damping: lorry ? 0.42 : 0.48,
    dive: lorry ? 0.0042 : 0.0058,
    lean: lorry ? 0.0125 : 0.0095,
  }
}
export type Vehicle = {
  chassis: Chassis
  /** Nodes it comes from and heads for, and how far between them it is */
  from: number
  to: number
  along: number
  speed: number
  pace: number
  scared: number
  /** Takes corners hard and does not give way */
  rush: boolean
  dead: boolean
  /** Middle of the vehicle, for drawing. Pitch is nose up, roll is right side up. */
  x: number
  y: number
  z: number
  heading: number
  pitch: number
  roll: number
  steer: number
  accel: number
  track: Track
  s: number
  piece: number
  ax: number
  az: number
  /** Nodes ahead, where their corners are along the path, and how far each street pushes it left of its lane */
  plan: number[]
  marks: number[]
  shifts: number[]
  /** Extra room for the nose after a turn */
  swings: number[]
  /** The street just left */
  last: { mark: number; shift: number; swing: number }
  pen: Pen
  /** The junction it holds */
  claim: number
  claimFrom: number
  claimTo: number
  claimAt: number
  /** Seconds spent waiting at a junction, and standing still behind something */
  wait: number
  stuck: number
  blocker: object | null
  /** Waiting for its turn at a junction */
  held: boolean
  /** Swings out round something: from, to and how far */
  round: { from: number; to: number; side: number }
  gap: number
  lead: number
  skid: number
  course: number
  wheel: Float64Array
  rise: number
  tip: number
  sway: number
  calm: number
}
export function makeVehicle(chassis: Chassis, pace: number): Vehicle {
  return {
    chassis,
    from: 0,
    to: 0,
    along: 0,
    speed: 0,
    pace,
    scared: 0,
    rush: false,
    dead: false,
    x: 0,
    y: 0,
    z: 0,
    heading: 0,
    pitch: 0,
    roll: 0,
    steer: 0,
    accel: 0,
    track: makeTrack(),
    s: 0,
    piece: 0,
    ax: 0,
    az: 0,
    plan: [],
    marks: [],
    shifts: [],
    swings: [],
    last: { mark: -99, shift: 0, swing: 0 },
    pen: { x: 0, z: 0, h: 0 },
    claim: -1,
    claimFrom: -1,
    claimTo: -1,
    claimAt: 0,
    wait: 0,
    stuck: 0,
    blocker: null,
    held: false,
    round: { from: 0, to: -1, side: 0 },
    gap: Infinity,
    lead: 0,
    skid: 0,
    course: 0,
    wheel: new Float64Array(4),
    rise: 0,
    tip: 0,
    sway: 0,
    calm: 0,
  }
}
export type Parked = { x: number; z: number; heading: number; wide: number; long: number }
/** The cars at the kerb, from the plan's lists of eleven numbers per prop: x, y, z, heading, size and more. */
export function parkedCars(props: Record<string, number[]>): Parked[] {
  const out: Parked[] = []
  for (const [name, wide, long] of [
    ['car', 0.92, 2.2],
    ['van', 0.92, 2.55],
  ] as const) {
    const p = props[name] ?? []
    for (let i = 0; i < p.length; i += 11)
      out.push({ x: p[i], z: p[i + 2], heading: p[i + 3], wide: wide * p[i + 4], long: long * p[i + 6] })
  }
  return out
}
/** Metres from the middle of each street to the cars parked on its right, in the order of `links`. */
export function kerbRoom(roads: Net, parked: Parked[]) {
  return roads.links.map((list, i) =>
    list.map((j) => {
      const a = roads.nodes[i],
        b = roads.nodes[j],
        length = Math.hypot(b.x - a.x, b.z - a.z)
      const ux = (b.x - a.x) / length,
        uz = (b.z - a.z) / length
      let free = Infinity
      for (const p of parked) {
        const dx = p.x - a.x,
          dz = p.z - a.z,
          f = dx * ux + dz * uz,
          side = dz * ux - dx * uz
        if (side < 0.8 || side > 9) continue
        const turn = Math.abs(Math.sin(p.heading - Math.atan2(ux, -uz)))
        // Cars round the corner stand in another street.
        if (f < -1 || f > length + 1 || (turn > 0.7 && (f < 6 || f > length - 6))) continue
        free = Math.min(free, side - p.long * turn - p.wide * Math.sqrt(1 - turn * turn))
      }
      return free
    }),
  )
}
export type Height = (x: number, z: number) => number
export type Town = {
  roads: Net
  /** From `kerbRoom` */
  kerbs?: number[][]
  height: Height
  vehicles: Vehicle[]
  people: Walker[]
  choose(v: Vehicle, here: number, last: number): number
}
const minRadius = (c: Chassis) => c.base / Math.tan(c.steer)

/** Keeps clear of parked cars by moving towards the middle, a lorry a little more than a car. */
function shiftOf(v: Vehicle, town: Town, a: number, b: number) {
  const free = town.kerbs?.[a][town.roads.links[a].indexOf(b)] ?? Infinity
  return clamp(Math.min(free / 2, free - v.chassis.wide - 0.22), 0.95, LANE) - LANE
}
/** Plans a few streets ahead, so it can brake for corners it has not reached. */
function plan(v: Vehicle, town: Town) {
  const { nodes } = town.roads
  while (v.plan.length < (v.rush ? 5 : 4)) {
    const n = v.plan.length,
      b = v.plan[n - 1],
      c = town.choose(v, b, v.plan[n - 2])
    const c0 = v.chassis
    const base = Math.max(6, minRadius(c0) * 1.12)
    const out = shiftOf(v, town, b, c)
    // Turn early into a street with parked cars, so the nose is straight before the first of them.
    const tight = out < -0.2
    v.marks.push(
      corner(
        v.track,
        v.pen,
        nodes[b],
        nodes[c],
        LANE,
        v.rush ? 11 : base,
        v.rush ? (tight ? 11 : 17) : tight ? base : base + 4,
        minRadius(c0) * 1.15,
      ),
    )
    v.plan.push(c)
    v.shifts.push(out)
    const a = nodes[v.plan[n - 2]],
      cross = (nodes[b].x - a.x) * (nodes[c].z - nodes[b].z) - (nodes[b].z - a.z) * (nodes[c].x - nodes[b].x)
    const wide =
      Math.hypot(nodes[b].x - a.x, nodes[b].z - a.z) *
      Math.hypot(nodes[c].x - nodes[b].x, nodes[c].z - nodes[b].z)
    v.swings.push(tight && Math.abs(cross / wide) > 0.4 ? (cross > 0 ? 0.6 : c0.long > 3 ? 1.05 : 0.75) : 0)
  }
}
/** Drops the streets behind it and moves the count back to a small number. */
function forget(v: Vehicle) {
  const t = v.track
  if (v.piece < 8) return
  const cut = v.piece - 2,
    off = t.data[cut * W + 5]
  t.data.copyWithin(0, cut * W, t.n * W)
  t.n -= cut
  v.piece -= cut
  for (let i = 0; i < t.n; i++) t.data[i * W + 5] -= off
  t.end -= off
  v.s -= off
  v.last.mark -= off
  v.claimAt -= off
  v.round.from -= off
  v.round.to -= off
  for (let i = 0; i < v.marks.length; i++) v.marks[i] -= off
}
/** A random way on: not back, not into a dead end, and no lorries between two rows of parked cars. */
export function wander(v: Vehicle, town: Town, random: () => number, here: number, last: number) {
  const all = town.roads.links[here]
  for (let strict = v.chassis.wide > 1.2 ? 2 : 1; strict >= 0; strict--) {
    const fits = (k: number) =>
      strict === 0 ||
      (all[k] !== last &&
        town.roads.links[all[k]].length > 1 &&
        (strict < 2 || (town.kerbs?.[here][k] ?? 99) > v.chassis.wide * 2 + 0.6))
    let count = 0
    for (let k = 0; k < all.length; k++) if (fits(k)) count++
    let n = Math.floor(random() * count)
    for (let k = 0; k < all.length; k++) if (fits(k) && n-- === 0) return all[k]
  }
  return all[0]
}
/** Puts a vehicle on the street between two nodes, standing still. */
export function park(v: Vehicle, town: Town, from: number, to: number, share = 0) {
  const { nodes } = town.roads,
    a = nodes[from],
    b = nodes[to]
  const h = headingOf(a.x, a.z, b.x, b.z)
  v.track.n = v.track.end = 0
  v.plan.length = v.marks.length = v.shifts.length = v.swings.length = 0
  v.plan.push(from, to)
  v.shifts.push(shiftOf(v, town, from, to))
  v.last.mark = -99
  v.last.shift = v.last.swing = 0
  v.from = from
  v.to = to
  v.pen.x = a.x + Math.cos(h) * LANE
  v.pen.z = a.z + Math.sin(h) * LANE
  v.pen.h = h
  plan(v, town)
  // Not on the corner itself: that belongs to the next street.
  setOut(v, clamp(share, 0, 0.7) * Math.hypot(b.x - a.x, b.z - a.z), town.height)
}
/** Stands a vehicle at `s` metres along its own path. */
export function setOut(v: Vehicle, s: number, height: Height) {
  const p = pose(v.track, s)
  v.s = p.s
  v.piece = p.piece
  const off = veer(v, p.s)
  v.ax = p.x + Math.cos(p.heading) * off
  v.az = p.z + Math.sin(p.heading) * off
  v.heading = v.course = p.heading
  v.speed = v.accel = v.steer = 0
  v.claim = -1
  v.round.to = -1
  feel(v, height)
  v.wheel.set(ground)
  stand(v)
  v.y = level.y
  v.pitch = level.pitch
  v.roll = level.roll
  v.rise = v.tip = v.sway = 0
}
/** How far right of its lane the vehicle should be at `s`. Streets with parked cars push it left. */
function veer(v: Vehicle, s: number) {
  return shift(v, s) + detour(v, s)
}
function shift(v: Vehicle, s: number) {
  const { marks, shifts, swings } = v
  if (!shifts.length) return 0
  let i = 0
  while (i < marks.length && s > marks[i]) i++
  const now = shifts[i],
    past = i ? shifts[i - 1] : v.last.shift,
    since = s - (i ? marks[i - 1] : v.last.mark)
  let out = now
  // The change always happens on the street with more room.
  if (past < now) out = past + (now - past) * smooth(3, 22, since)
  if (i < marks.length && shifts[i + 1] < now)
    out = Math.min(out, now + (shifts[i + 1] - now) * smooth(marks[i] - 24, marks[i] - 5, s))
  out -= (i ? swings[i - 1] : v.last.swing) * (1 - smooth(6, 16, since))
  if (i < marks.length) out -= swings[i] * smooth(marks[i] - 9, marks[i] - 1, s)
  return out
}
/** How far its path swings out at `s` to pass something in the road. */
function detour(v: Vehicle, s: number) {
  const r = v.round
  if (r.to < r.from) return 0
  return r.side * smooth(r.from - 7, r.from, s) * (1 - smooth(r.to, r.to + 7, s))
}
const found = { gap: 0, side: 0 }
/** Finds a point on the path ahead: metres from the rear axle, and to the right of the path. */
function ahead(v: Vehicle, x: number, z: number, reach: number) {
  const t = v.track
  let best = Infinity
  for (let i = v.piece, lap = 0, n = 0; n < t.n; n++) {
    const start = t.data[i * W + 5] + lap,
      length = t.data[i * W + 4]
    if (start - v.s > reach) break
    const d = foot(t, i, x, z)
    if (d >= -0.4 && d <= length + 0.4 && start + d > v.s) {
      const side = spot.side - veer(v, start + d)
      if (Math.abs(side) < Math.abs(best)) ((best = side), (found.gap = start + d - v.s))
    }
    if (++i === t.n) {
      if (!t.loop) break
      i = 0
      lap = t.end
    }
  }
  found.side = best
  return best < Infinity
}
/** The intelligent driver model: how hard to push for a wanted speed, a gap and the speed of the one in front. */
function follow(v: Vehicle, top: number, gap: number, lead: number, rest: number) {
  const a = v.rush ? 4.6 : v.chassis.accel,
    b = v.rush ? 4.5 : 2.4
  const free =
    v.speed < top
      ? a * (1 - (v.speed / Math.max(0.1, top)) ** (v.rush ? 8 : 4))
      : Math.max(-b, (top - v.speed) * 2)
  if (gap === Infinity) return free
  const room =
    rest + Math.max(0, v.speed * (v.rush ? 0.7 : 1.1) + (v.speed * (v.speed - lead)) / (2 * Math.sqrt(a * b)))
  return free - a * (room / Math.max(0.05, gap)) ** 2
}
const conflicts = (v: Vehicle, to: number, from: number, next: number) =>
  v.from !== from && !(v.from === next && to === from)

/** Who keeps it out of the junction at the end of its street? First come, first served; the longest wait goes first. */
function inTheWay(v: Vehicle, town: Town, node: number, next: number) {
  if (v.rush) return null
  for (const o of town.vehicles) {
    if (o === v || o.dead) continue
    // Nobody pulls out in front of a lorry on the run.
    if (o.rush && o.speed > 1 && o.from !== v.from && o.plan.indexOf(node) > 0) return o
    if (o.claim === node && o.claimFrom !== v.from && !(o.claimFrom === next && o.claimTo === v.from)) {
      v.wait += 1e-6
      return o
    }
    if (o.wait > 0 && o.to === node && o.wait > v.wait + 0.5 && conflicts(o, o.plan[2], v.from, next)) return o
    // No room on the far side: do not block the crossing.
    if (o.from === node && o.to === next && o.speed < 0.6 && v.stuck < 20) {
      const n = town.roads.nodes[node]
      if (Math.hypot(o.x - n.x, o.z - n.z) < o.chassis.long + v.chassis.long * 2 + 8) return o
    }
  }
  return null
}
/** Is everyone in this queue waiting for each other? Then the first in the list may squeeze out. */
function knot(v: Vehicle, town: Town) {
  let o = v.blocker as Vehicle | null
  if (v.held) return false
  const mine = town.vehicles.indexOf(v)
  for (let i = 0; i < 8 && o && o.chassis; i++) {
    if (o === v) return true
    if (o.stuck < 4 || (!o.held && town.vehicles.indexOf(o) < mine)) return false
    o = o.blocker as Vehicle | null
  }
  return false
}
function setBlock(v: Vehicle, gap: number, lead: number, by: object | null) {
  // Compare by where each would let it stop, not by distance alone.
  if (gap + (lead * lead) / 6 < v.gap + (v.lead * v.lead) / 6)
    ((v.gap = gap), (v.lead = lead), (v.blocker = by))
}
/** Looks along the path for whatever it has to stop for. */
function lookOut(v: Vehicle, town: Town, dt: number) {
  const c = v.chassis,
    nose = c.rear + c.long
  const before = v.blocker
  v.gap = Infinity
  v.lead = 0
  v.blocker = null
  v.held = false
  const reach = nose + 9 + (v.speed * v.speed) / 4.4 + v.speed
  const fx = Math.sin(v.heading),
    fz = -Math.cos(v.heading)
  const around = v.round.to > v.s
  const squeeze = v.stuck > 5 && !v.rush && knot(v, town)
  let still: { x: number; z: number } | null = null,
    size = 0
  for (const o of town.vehicles) {
    const dx = o.x - v.x,
      dz = o.z - v.z
    if (o === v || dx > reach || dx < -reach || dz > reach || dz < -reach) continue
    if (squeeze && !o.dead) continue
    if (dx * fx + dz * fz < -2 || !ahead(v, o.x, o.z, reach)) continue
    const turn = Math.abs(Math.sin(o.heading - pose(v.track, v.s + found.gap, v.piece).heading))
    const same = Math.cos(o.heading - spot.heading)
    const deep = o.chassis.long * Math.sqrt(1 - turn * turn) + o.chassis.wide * turn,
      wide = o.chassis.long * turn + o.chassis.wide * Math.sqrt(1 - turn * turn)
    // Oncoming cars pass close by in a narrow street.
    const spare = same < -0.9 ? 0.04 : before === o ? 0.55 : 0.3
    if (Math.abs(found.side) > c.wide + wide + spare) continue
    const gap = found.gap - nose - deep
    if (o.dead && o.speed < 0.3 && gap < 9) ((still = o), (size = Math.hypot(wide, 0.3)))
    if (around && o.dead && !inWay(v, o.x, o.z, wide)) continue
    // Someone alongside at the same speed is not in front.
    if (gap < -c.long && same > 0.5) continue
    setBlock(v, gap, Math.max(0, o.speed * same), o)
  }
  for (const p of town.people) {
    const dx = p.x - v.x
    if (dx > reach || dx < -reach) continue
    const dz = p.z - v.z
    if (dz > reach || dz < -reach || p.hidden || dx * fx + dz * fz < 0) continue
    if (v.stuck > 45) continue
    const held = before === p,
      moving = p.clip === 'walk' || p.clip === 'run' || p.clip === 'limp'
    let hit = ahead(v, p.x, p.z, reach) && Math.abs(found.side) < c.wide + (held ? 0.95 : 0.6)
    // Someone about to step out counts already.
    if (!hit && moving && v.speed > 0.5) {
      const near = Math.max(0, dx * fx + dz * fz - c.long) / v.speed
      const q = (p.clip === 'run' ? 3.2 : 1.3) * clamp(near, 0.6, 2.2)
      hit =
        ahead(v, p.x + Math.sin(p.heading) * q, p.z + Math.cos(p.heading) * q, reach) &&
        Math.abs(found.side) < c.wide + 0.3 &&
        found.gap - nose > (v.speed * v.speed) / (c.brake * 2)
    }
    if (!hit) continue
    const gap = found.gap - nose - 0.3
    if (gap < -c.long) continue
    if (!moving && gap < 9) ((still = p), (size = 0.35))
    if (around && !moving && !inWay(v, p.x, p.z, 0.35)) continue
    setBlock(v, gap, 0, p)
  }
  if (v.plan.length) junction(v, town, nose, dt)
  v.stuck = v.speed < 0.25 && v.blocker ? v.stuck + dt : Math.max(0, v.stuck - dt * (v.speed > 1 ? 9 : 0.5))
  if (still && v.stuck > (v.rush ? 0.6 : 3.5)) swingOut(v, town, still, size)
}
/** While it creeps round something, only what the bumper would really touch counts. */
function inWay(v: Vehicle, x: number, z: number, wide: number) {
  const c = v.chassis,
    dx = x - v.ax,
    dz = z - v.az,
    sin = Math.sin(v.heading),
    cos = Math.cos(v.heading)
  const f = dx * sin - dz * cos - c.rear - c.long,
    side = Math.abs(dx * cos + dz * sin)
  return f > -c.long * 2 && f < 0.9 && side < c.wide + wide + 0.08 && v.stuck < 25
}
/** Plans a way round a wreck or a person who will not move. */
function swingOut(v: Vehicle, town: Town, p: { x: number; z: number }, size: number) {
  const r = v.round,
    fresh = r.to < v.s
  const was = r.side
  if (fresh) r.side = 0
  if (!ahead(v, p.x, p.z, 40)) return void (r.side = was)
  const at = v.s + found.gap,
    lane = shift(v, at),
    side = found.side + detour(v, at),
    need = v.chassis.wide + size + 0.45
  const left = Math.min(side - need, fresh ? 0 : r.side),
    right = side + need
  const pick = right < (lane < -0.2 ? 0.15 : 1) && (fresh || r.side >= 0) ? right : left
  if (fresh && pick < -1.2 && v.stuck < 14)
    for (const o of town.vehicles) {
      const dx = o.x - v.x,
        dz = o.z - v.z
      if (o === v || o.dead || dx * dx + dz * dz > 1600) continue
      if (o.speed > 0.4 && Math.cos(o.heading - v.heading) < -0.5) return void (r.side = was)
    }
  const c = v.chassis
  r.side = Math.max(pick, -5.6 - lane)
  r.from = fresh ? at - c.long - 1 : Math.min(r.from, at - c.long - 1)
  r.to = fresh ? at + c.rear + size + 1 : Math.max(r.to, at + c.rear + size + 1)
}
function junction(v: Vehicle, town: Town, nose: number, dt: number) {
  if (v.claim >= 0 && v.s - (v.chassis.long - v.chassis.rear) > v.claimAt + (v.speed < 0.3 ? 3.6 : 5))
    v.claim = -1
  const node = v.plan[1]
  if (town.roads.links[node].length < 3 || v.claim === node) {
    v.wait = 0
    return
  }
  const line = v.marks[0] - 8 - v.s - nose
  if (line > 4 + (v.speed * v.speed) / 4 + v.speed * 0.5) return
  const other = inTheWay(v, town, node, v.plan[2])
  if (!other || line < -4) {
    v.claim = node
    v.claimFrom = v.from
    v.claimTo = v.plan[2]
    v.claimAt = v.marks[0]
    v.wait = 0
    return
  }
  if (v.wait > 0) v.wait += dt
  v.held = true
  // Stops with its nose at the line, not a car's gap before it.
  setBlock(v, Math.max(0.05, line + 0.6 + v.chassis.base * 0.75), 0, other)
}
/** The hardest it may push without arriving too fast at a bend. */
function bends(v: Vehicle) {
  const t = v.track,
    side = v.rush ? 6.6 : v.chassis.grip,
    b = v.rush ? 5.8 : 2
  let most = Infinity
  const now = Math.abs(Math.tan(v.steer)) / v.chassis.base
  if (now > 0.01) most = (Math.sqrt((side * 1.12) / now) - v.speed) * 4
  const see = 6 + (v.speed * v.speed) / (2 * b)
  for (let i = v.piece, lap = 0, n = 0; n < t.n; n++) {
    const o = i * W,
      start = t.data[o + 5] + lap - v.s
    if (start > see) break
    const k = Math.abs(t.data[o + 3])
    if (k > 0.002) {
      const top = Math.sqrt(side / k),
        left = Math.max(0, start - 2 - v.speed * 0.15)
      const now = Math.sqrt(top * top + 2 * b * left)
      const push = (now - v.speed) * 3 - (left > 0 && now < v.speed + 0.5 ? (b * v.speed) / now : 0)
      most = Math.min(most, push)
    }
    if (++i === t.n) {
      if (!t.loop) break
      i = 0
      lap = t.end
    }
  }
  return most
}
/** One physics step: pedals, steering, then the rear axle rolls the way it points. */
function roll(v: Vehicle, h: number) {
  const c = v.chassis
  const around = v.round.to > v.s - 2
  const rest = around ? 0.7 : 1 + c.base * 0.75
  const top = around ? Math.min(v.pace, 2.4) : v.pace
  let want = follow(v, top, v.gap, v.lead, rest)
  if (v.scared > 0) want = Math.min(want, -c.brake * 0.85)
  want = clamp(Math.min(want, bends(v)), -c.brake, c.accel * 2)
  if (v.speed < 0.02 && want < 0.45) {
    // Stand still until there is real room again.
    v.speed = 0
    want = v.accel = 0
  } else {
    // The foot moves quickly for the brake in an emergency, and gently otherwise.
    const jerk = v.scared > 0 || want < -5 ? 40 : v.rush ? 22 : want < v.accel || v.accel < 0 ? 10 : 5
    v.accel += clamp(want - v.accel, -jerk * h, jerk * h)
    v.speed = Math.max(0, v.speed + v.accel * h)
    if (v.gap !== Infinity) v.gap = Math.max(0.05, v.gap - (v.speed - v.lead) * h)
  }
  if (!v.speed) return
  const look = Math.max(c.base * 0.95, 1.6 + v.speed * 0.42) * (around ? 0.8 : 1)
  const goal = pose(v.track, v.s + look, v.piece),
    off = veer(v, v.s + look)
  const gx = goal.x + Math.cos(goal.heading) * off - v.ax,
    gz = goal.z + Math.sin(goal.heading) * off - v.az
  const far = Math.max(0.5, Math.hypot(gx, gz))
  const aim = angle(Math.atan2(gx, -gz) - v.heading)
  const lock = clamp(Math.atan((c.base * 2 * Math.sin(clamp(aim, -1.5, 1.5))) / far), -c.steer, c.steer)
  v.steer += clamp((lock - v.steer) * Math.min(1, h * 11), -c.turning * h, c.turning * h)
  const turn = ((v.speed * Math.tan(v.steer)) / c.base) * h
  const mid = v.heading + turn / 2
  v.ax += Math.sin(mid) * v.speed * h
  v.az -= Math.cos(mid) * v.speed * h
  v.heading = v.course = angle(v.heading + turn)
  const p = project(v.track, v.ax, v.az, v.piece)
  v.s = p.s
  v.piece = p.piece
}
/** A wreck keeps its momentum, slews a little and stops. */
function slide(v: Vehicle, h: number) {
  const hard = v.chassis.brake + 1.5
  if (v.speed <= 0) return void (v.accel = 0)
  if (!v.skid) v.skid = (v.steer < 0 || (!v.steer && v.from % 2) ? -1 : 1) * (0.35 + (v.from % 5) * 0.06)
  v.accel += clamp(-hard - v.accel, -60 * h, 60 * h)
  v.speed = Math.max(0, v.speed + v.accel * h)
  v.heading = angle(v.heading + v.skid * Math.min(1, v.speed / 5) * h)
  // The middle of the wreck keeps its course; the axle only follows from it.
  const x = v.x + Math.sin(v.course) * v.speed * h,
    z = v.z - Math.cos(v.course) * v.speed * h
  v.ax = x - Math.sin(v.heading) * v.chassis.rear
  v.az = z + Math.cos(v.heading) * v.chassis.rear
  middle(v)
  if (!v.speed) v.accel = 0
}
function middle(v: Vehicle) {
  v.x = v.ax + Math.sin(v.heading) * v.chassis.rear
  v.z = v.az - Math.cos(v.heading) * v.chassis.rear
}

// ---- springs

const ground = new Float64Array(4)
/** Ground under the four wheels: front left, front right, rear left, rear right. */
function feel(v: Vehicle, height: Height) {
  middle(v)
  const c = v.chassis,
    sin = Math.sin(v.heading),
    cos = Math.cos(v.heading),
    t = c.track / 2
  for (let i = 0; i < 4; i++) {
    const f = i < 2 ? c.base : 0,
      r = i % 2 ? t : -t
    ground[i] = Math.max(0, height(v.ax + sin * f + cos * r, v.az - cos * f + sin * r))
  }
}
const level = { y: 0, pitch: 0, roll: 0 }
/** The stance the wheels alone would give. */
function stand(v: Vehicle) {
  const w = v.wheel,
    c = v.chassis
  const front = (w[0] + w[1]) / 2,
    rear = (w[2] + w[3]) / 2
  level.y = rear + ((front - rear) * c.rear) / c.base
  level.pitch = Math.atan((front - rear) / c.base)
  level.roll = Math.atan((w[1] + w[3] - w[0] - w[2]) / 2 / c.track)
}
function suspend(v: Vehicle, h: number) {
  const c = v.chassis,
    w = c.spring,
    d = 2 * c.damping * w
  stand(v)
  const y = level.y,
    pitch = level.pitch,
    lean = level.roll
  // A tyre climbs a kerb over about half a metre of road.
  const climb = 1 - Math.exp(-h * (1.5 + v.speed / 0.45))
  for (let i = 0; i < 4; i++) v.wheel[i] += (ground[i] - v.wheel[i]) * climb
  stand(v)
  const push = v.dead ? 0 : (v.speed * v.speed * Math.tan(v.steer)) / c.base
  v.rise += ((level.y - v.y) * w * w + (((level.y - y) / h) * 0.9 - v.rise) * d) * h
  v.tip += ((level.pitch + v.accel * c.dive - v.pitch) * w * w + ((level.pitch - pitch) / h - v.tip) * d) * h
  v.sway += ((level.roll + push * c.lean - v.roll) * w * w + ((level.roll - lean) / h - v.sway) * d) * h
  v.y += v.rise * h
  v.pitch += v.tip * h
  v.roll += v.sway * h
}
function ride(v: Vehicle, dt: number, height: Height) {
  const n = steps(dt),
    h = dt / n
  v.calm = v.speed === 0 ? v.calm + dt : 0
  for (let i = 0; i < n; i++) {
    if (v.dead) slide(v, h)
    else roll(v, h)
    // At rest with the springs settled there is nothing more to do.
    if (v.speed === 0 && v.calm > 2.5) continue
    feel(v, height)
    suspend(v, h)
  }
}
/** Drives through town for one frame. Read x, y, z, heading, pitch and roll afterwards. */
export function drive(v: Vehicle, dt: number, town: Town) {
  if (dt <= 0) return
  if (!v.dead) {
    plan(v, town)
    lookOut(v, town, dt)
  } else {
    v.claim = -1
    v.wait = v.stuck = 0
  }
  ride(v, dt, town.height)
  v.scared = Math.max(0, v.scared - dt)
  while (v.marks.length && v.s > v.marks[0]) {
    v.plan.shift()
    v.last.mark = v.marks.shift()!
    v.last.shift = v.shifts.shift()!
    v.last.swing = v.swings.shift()!
    v.from = v.plan[0]
    v.to = v.plan[1]
  }
  if (v.marks.length) {
    const a = town.roads.nodes[v.from],
      b = town.roads.nodes[v.to]
    v.along = clamp(1 - (v.marks[0] - v.s) / Math.max(1, Math.hypot(b.x - a.x, b.z - a.z)))
  }
  forget(v)
}
/** Drives along a fixed path, minding only the vehicles in front. */
export function patrolRoad(v: Vehicle, dt: number, height: Height, others: Vehicle[]) {
  if (dt <= 0) return
  const c = v.chassis,
    reach = 14 + (v.speed * v.speed) / 4
  v.gap = Infinity
  v.lead = 0
  if (!v.track.loop) ((v.gap = v.track.end - v.s + 1), (v.lead = 0))
  if (!v.dead)
    for (const o of others) {
      const dx = o.x - v.x,
        dz = o.z - v.z
      if (o === v || dx * dx + dz * dz > reach * reach || !ahead(v, o.x, o.z, reach + c.rear)) continue
      // The oncoming lane is not ours, except where a wreck lies across.
      const same = Math.cos(o.heading - v.heading)
      if (Math.abs(found.side) > c.wide + o.chassis.wide + 0.3 || (same < 0 && !o.dead)) continue
      setBlock(v, found.gap - c.rear - c.long - o.chassis.long, Math.max(0, o.speed * same), o)
    }
  ride(v, dt, height)
}

// ---- hulls

export type Hull = {
  x: number
  y: number
  z: number
  heading: number
  /** Nose up, right side up */
  pitch: number
  roll: number
  speed: number
  /** Radians per second, right positive */
  turn: number
  long: number
  clock: number
  heel: number
  trim: number
}
export const makeHull = (halfLength: number, x: number, z: number, heading: number, speed = 0): Hull => ({
  x,
  y: 0,
  z,
  heading,
  pitch: 0,
  roll: 0,
  speed,
  turn: 0,
  long: halfLength * 2,
  // Two ships side by side must not rock in step.
  clock: Math.abs(x * 0.37 + z * 0.61) % 100,
  heel: 0,
  trim: 0,
})
/** Tightest circle a ship of this length sails */
export const seaRoom = (long: number) => Math.max(10, long * 1.25)

/** Sails for one frame towards a heading and a speed. Water is slow to let go of a hull. */
export function sail(v: Hull, dt: number, course: number, speed: number, afloat = true) {
  if (dt <= 0) return
  const small = v.long < 14
  const lag = 0.35 + v.long * 0.06,
    pull = 1.6 + v.long * 0.15,
    room = seaRoom(v.long)
  const n = steps(dt),
    h = dt / n
  for (let i = 0; i < n; i++) {
    const most = Math.min(small ? 0.9 : 7.5 / v.long, v.speed / room)
    const rudder = clamp(angle(course - v.heading) * (0.45 / lag), -most, most)
    v.turn += (rudder - v.turn) * (1 - Math.exp(-h / lag))
    const drag = 1 - 0.22 * Math.min(1, (Math.abs(v.turn) * room) / Math.max(0.5, v.speed))
    v.speed += (speed * drag - v.speed) * (1 - Math.exp(-h / pull))
    if (speed === 0 && v.speed < 0.02) v.speed = 0
    v.heading = angle(v.heading + v.turn * h)
    // The hull slips a little to the outside of its turn.
    const way = v.heading - clamp(v.turn * (small ? 0.14 : 1.1), -0.12, 0.12)
    v.x += Math.sin(way) * v.speed * h
    v.z -= Math.cos(way) * v.speed * h
    // Small fast boats lean into a turn, tall ships lean out.
    const force = v.turn * v.speed
    const ease = 1 - Math.exp(-h / (0.25 + v.long * 0.025))
    v.heel += (clamp(force * (small ? -0.021 : 0.05), -0.24, 0.24) - v.heel) * ease
    const plane = small ? smooth(3, 8.5, v.speed) * (1 - 0.45 * smooth(9, 15, v.speed)) * 0.085 : 0
    v.trim += (plane - v.trim) * ease
    v.clock = (v.clock + h) % 10000
  }
  const beat = (Math.PI * 2) / Math.sqrt(v.long),
    t = v.clock * beat
  const sea = (afloat ? 0.22 : 0.1) + 0.78 * smooth(0, small ? 7 : 3, v.speed)
  v.y = (0.34 / Math.sqrt(v.long)) * sea * (Math.sin(t) * 0.7 + Math.sin(t * 1.62 + 1.3) * 0.3)
  v.roll = v.heel + (0.42 / v.long) * sea * (Math.sin(t * 0.83 + 2) * 0.75 + Math.sin(t * 1.37) * 0.25)
  v.pitch = v.trim + (0.24 / v.long) * sea * (Math.sin(t * 1.13 + 0.6) * 0.7 + Math.sin(t * 1.9 + 4) * 0.3)
}
