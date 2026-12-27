/** How cars, lorries and ships move: tyres, brakes, springs, queues, junctions and hulls. No rendering here. */
import { angle, clamp, smooth } from './util.ts'

type Net = { nodes: { x: number; z: number }[]; links: number[][]; stopLines?: number[][] }
export type Walker = {
  x: number
  z: number
  heading: number
  mood: string
  clip?: string
  hidden?: boolean
  /** On a marked crossing, from stepping off the kerb until on the far pavement */
  crossing?: boolean
  /** The far kerb. Drivers give way along the rest of this crossing even while starting from rest. */
  crossingTo?: { x: number; z: number }
}
/** Metres right of the middle of the road */
export const LANE = 2.4
/** Longest step for the physics. A slow frame takes several. */
const STEP = 1 / 60
/** Seconds between looks at the road ahead: thirty-odd a second is plenty, however fast the picture is drawn. */
const LOOK = 0.03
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
  /** Where the wheel is being turned to */
  lock: number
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
  /** Metres it has still to reverse to let somebody by, how fast it is going back, and seconds to stay there */
  back: number
  rev: number
  hold: number
  /** A speed it makes for, above its own pace, while something presses behind it; 0 for none */
  urge: number
  /** Times it has been the one to back up */
  gave: number
  /** Waiting for its turn at a junction */
  held: boolean
  /** Metres to where it would have to stop for a column that is coming; Infinity when it need not */
  barred: number
  /**
   * The road it has taken: x, z and heading of its middle, step by step up to where it could stop. Nobody
   * else drives into that, so two vehicles never want the same ground at once.
   */
  foot: Float64Array
  feet: number
  /** A circle round the vehicle and the road it holds: middle and radius */
  cover: Float64Array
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
  /** Seconds since it last looked at the road ahead */
  since: number
}
/** Most steps of road one vehicle may hold, and metres between them */
export const FEET = 24
export const STRIDE = 2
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
    lock: 0,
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
    back: 0,
    rev: 0,
    hold: 0,
    gave: 0,
    urge: 0,
    held: false,
    barred: Infinity,
    foot: new Float64Array(FEET * 3),
    feet: 0,
    cover: new Float64Array([0, 0, 1e9]),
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
    since: 0,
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
/** Do two boxes on the ground overlap? Each is its middle, heading, half width and half length. */
export function overlaps(
  ax: number,
  az: number,
  ah: number,
  aw: number,
  al: number,
  bx: number,
  bz: number,
  bh: number,
  bw: number,
  bl: number,
) {
  const dx = bx - ax,
    dz = bz - az,
    far = aw + al + bw + bl
  if (dx * dx + dz * dz > far * far) return false
  const as = Math.sin(ah),
    ac = Math.cos(ah),
    bs = Math.sin(bh),
    bc = Math.cos(bh)
  const c = Math.abs(as * bs + ac * bc),
    n = Math.abs(as * bc - ac * bs)
  return (
    Math.abs(dx * as - dz * ac) < al + c * bl + n * bw &&
    Math.abs(dx * ac + dz * as) < aw + n * bl + c * bw &&
    Math.abs(dx * bs - dz * bc) < bl + c * al + n * aw &&
    Math.abs(dx * bc + dz * bs) < bw + n * al + c * aw
  )
}
const KERB = 16
const square16 = (x: number, z: number) => Math.floor(x / KERB) * 8192 + Math.floor(z / KERB)
/** Sorts the parked cars for `Town.parked`. */
export function standing(parked: readonly Parked[]) {
  const map = new Map<number, Parked[]>()
  for (const p of parked) {
    const k = square16(p.x, p.z),
      list = map.get(k)
    if (list) list.push(p)
    else map.set(k, [p])
  }
  return map
}
/** Is this box in a parked car? */
export function onParked(
  parked: Map<number, Parked[]>,
  x: number,
  z: number,
  heading: number,
  wide: number,
  long: number,
) {
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      for (const p of parked.get(square16(x + i * KERB, z + j * KERB)) ?? [])
        if (overlaps(x, z, heading, wide, long, p.x, p.z, p.heading, p.wide, p.long)) return true
  return false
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
  /** Seconds until an escorted column needs any of the road under this box; Infinity if it does not. */
  due?(x: number, z: number, heading: number, wide: number, long: number): number
  /** Is this on road the column has still to come along, however long from now? */
  kept?(x: number, z: number, heading: number, wide: number, long: number): boolean
  /** Cars that stand for good, by square, from `standing` */
  parked?: Map<number, Parked[]>
  /** People by square, from `sortPeople`; without it every one is looked at */
  crowd?: Map<number, Walker[]>
}
const SQUARE = 48
const square = (i: number, j: number) => i * 8192 + j
/** Call once a frame before driving a busy town, so each car only looks at the people near it. */
export function sortPeople(town: Town) {
  const map = (town.crowd ??= new Map())
  for (const list of map.values()) list.length = 0
  for (const p of town.people) {
    if (p.hidden) continue
    const k = square(Math.floor(p.x / SQUARE), Math.floor(p.z / SQUARE))
    const list = map.get(k)
    if (list) list.push(p)
    else map.set(k, [p])
  }
}
const nearby: Walker[] = []
/** Everyone who could be within `reach` of a point */
function peopleBy(town: Town, x: number, z: number, reach: number) {
  if (!town.crowd) return town.people
  nearby.length = 0
  for (let i = Math.floor((x - reach) / SQUARE); i <= Math.floor((x + reach) / SQUARE); i++)
    for (let j = Math.floor((z - reach) / SQUARE); j <= Math.floor((z + reach) / SQUARE); j++)
      for (const p of town.crowd.get(square(i, j)) ?? []) nearby.push(p)
  return nearby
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
    v.swings.push(tight && Math.abs(cross / wide) > 0.4 ? (cross > 0 ? 0.6 : c0.long > 2.5 ? 1.05 : 0.75) : 0)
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
/**
 * Can the corner at `here` towards `next` be driven? On a short block a sharp turn leaves no room for an arc
 * the wheels can follow, and a car told to try swings metres into the other lane.
 */
export function turnFits(v: Vehicle, town: Town, here: number, next: number) {
  const b = town.roads.nodes[here],
    c = town.roads.nodes[next]
  const turn = angle(headingOf(b.x, b.z, c.x, c.z) - v.pen.h),
    much = Math.abs(turn)
  if (much < 0.35) return true
  if (much > 3) return town.roads.links[here].length < 2
  const half = Math.tan(much / 2),
    inner = LANE * Math.tan(turn / 2)
  const ahead = (b.x - v.pen.x) * Math.sin(v.pen.h) - (b.z - v.pen.z) * Math.cos(v.pen.h)
  const room = Math.min(ahead - inner - 0.1, Math.hypot(c.x - b.x, c.z - b.z) * 0.55 - inner)
  return room >= Math.max(4.5, minRadius(v.chassis) * 1.05) * half
}
const trial = makeTrack(8),
  nib: Pen = { x: 0, z: 0, h: 0 }
/** Would the way from here round the corner towards `next` run into a car parked for good? */
export function hitsParked(v: Vehicle, town: Town, here: number, next: number) {
  if (!town.parked) return false
  const b = town.roads.nodes[here],
    c = town.roads.nodes[next]
  const span = Math.hypot(c.x - b.x, c.z - b.z)
  trial.n = trial.end = 0
  Object.assign(nib, v.pen)
  const base = Math.max(6, minRadius(v.chassis) * 1.12)
  corner(trial, nib, b, c, LANE, base, base, minRadius(v.chassis) * 1.15)
  line(trial, nib, Math.min(30, span * 0.5))
  const before = shiftOf(v, town, v.plan[v.plan.length - 2] ?? here, here),
    after = shiftOf(v, town, here, next)
  const turned = (trial.n > 1 ? trial.data[W + 5] : trial.end / 2) || trial.end / 2
  // With room to spare: a real corner is cut a little inside the one drawn here, a hairpin a lot.
  const wide = v.chassis.wide + (Math.abs(angle(nib.h - v.pen.h)) > 2 ? 1.2 : 0.4)
  for (let s = 0, from = 0; s <= trial.end; s += 1.8) {
    const p = pose(trial, s, from),
      off = s < turned ? before : after,
      h = p.heading
    from = p.piece
    const x = p.x + Math.cos(h) * off + Math.sin(h) * v.chassis.rear,
      z = p.z + Math.sin(h) * off - Math.cos(h) * v.chassis.rear
    if (onParked(town.parked, x, z, h, wide, v.chassis.long)) return true
  }
  return false
}
/**
 * Streets forking at a slight angle lie on top of each other for a stretch: the lane one way down one is then the
 * lane the other way down the other, and two who meet there have nowhere to go. The later of the pair, both ways.
 */
function overlaid(roads: Net) {
  const CELL = 60
  const cells = new Map<string, number[][]>()
  const lanes: number[][] = []
  roads.links.forEach((list, a) =>
    list.forEach((b) => {
      const p = roads.nodes[a],
        q = roads.nodes[b],
        length = Math.hypot(q.x - p.x, q.z - p.z)
      if (!length) return
      const ux = (q.x - p.x) / length,
        uz = (q.z - p.z) / length
      const lane = [a, b, p.x - uz * LANE, p.z + ux * LANE, ux, uz, length]
      lanes.push(lane)
      // Filed under every square that its lane, a little to the side of the street, could be met in.
      const [west, east] = [Math.min(p.x, q.x) - 2 * LANE, Math.max(p.x, q.x) + 2 * LANE],
        [north, south] = [Math.min(p.z, q.z) - 2 * LANE, Math.max(p.z, q.z) + 2 * LANE]
      for (let i = Math.floor(west / CELL); i <= Math.floor(east / CELL); i++)
        for (let j = Math.floor(north / CELL); j <= Math.floor(south / CELL); j++)
          cells.get(i + ',' + j)?.push(lane) ?? cells.set(i + ',' + j, [lane])
    }),
  )
  const found = new Set<string>()
  // Which of two streets was drawn later, whichever way it is driven
  const age = (a: number, b: number) => Math.max(a, b) * 1e6 + Math.min(a, b)
  for (const [a, b, x, z, ux, uz, length] of lanes) {
    let on = 0
    for (let s = 1; s < length && on < 3; s += 2) {
      const px = x + ux * s,
        pz = z + uz * s
      const under = cells.get(Math.floor(px / CELL) + ',' + Math.floor(pz / CELL))?.some((o) => {
        if (age(o[0], o[1]) >= age(a, b) || ux * o[4] + uz * o[5] > -0.9) return false
        const along = (px - o[2]) * o[4] + (pz - o[3]) * o[5]
        return along > 0 && along < o[6] && Math.abs((px - o[2]) * o[5] - (pz - o[3]) * o[4]) < 2.1
      })
      if (under) on++
    }
    if (on === 3) (found.add(a + '>' + b), found.add(b + '>' + a))
  }
  return found
}
/**
 * Streets no civilian should take: a parked car stands in the lane, or every way on is a bend too tight to
 * drive or runs into a parked car, or leads only onto such a street. They are a few in a thousand.
 */
export function badStreets(roads: Net, kerbs: number[][], parked: readonly Parked[] = []) {
  const bad = new Set<string>()
  const tight = (a: number, b: number, c: number) => {
    const p = roads.nodes[a],
      q = roads.nodes[b],
      r = roads.nodes[c]
    const turn = angle(headingOf(q.x, q.z, r.x, r.z) - headingOf(p.x, p.z, q.x, q.z)),
      half = Math.tan(Math.abs(turn) / 2),
      inner = LANE * Math.tan(turn / 2)
    const span = Math.min(Math.hypot(q.x - p.x, q.z - p.z), Math.hypot(r.x - q.x, r.z - q.z))
    return Math.abs(turn) > 0.35 && span * 0.55 - inner < 5.5 * half
  }
  // A car from a street at a slight angle can stand across the middle of this one, where no kerb allows for it.
  roads.links.forEach((list, a) =>
    list.forEach((b, k) => {
      if (kerbs[a][k] < 2.3) return void bad.add(a + '>' + b)
      const p = roads.nodes[a],
        q = roads.nodes[b],
        length = Math.hypot(q.x - p.x, q.z - p.z),
        ux = (q.x - p.x) / length,
        uz = (q.z - p.z) / length
      for (const o of parked) {
        const dx = o.x - p.x,
          dz = o.z - p.z,
          f = dx * ux + dz * uz,
          side = dz * ux - dx * uz
        if (side >= 0.8 || side < -3 || f < -1 || f > length + 1) continue
        const turn = Math.abs(Math.sin(o.heading - Math.atan2(ux, -uz)))
        if (turn > 0.7 && (f < 6 || f > length - 6)) continue
        if (side + o.long * turn + o.wide * Math.sqrt(1 - turn * turn) > 1.1) return void bad.add(a + '>' + b)
      }
    }),
  )
  for (const way of overlaid(roads)) bad.add(way)
  // The corners, tried with an ordinary car wherever there is something parked near enough to hit.
  const probe = makeVehicle(makeChassis({ x: 0.92, y: 0.72, z: 2.33 }), 8),
    town = { roads, kerbs, parked: standing(parked) } as Town
  const close = roads.nodes.map((n) => parked.some((o) => Math.abs(o.x - n.x) < 40 && Math.abs(o.z - n.z) < 40))
  const hits = (a: number, b: number, c: number) => {
    if (!close[b]) return false
    const p = roads.nodes[a],
      q = roads.nodes[b],
      length = Math.hypot(q.x - p.x, q.z - p.z),
      h = headingOf(p.x, p.z, q.x, q.z),
      share = 1 - Math.min(25, length * 0.6) / length
    probe.pen.x = p.x + (q.x - p.x) * share + Math.cos(h) * LANE
    probe.pen.z = p.z + (q.z - p.z) * share + Math.sin(h) * LANE
    probe.pen.h = h
    probe.plan = [a, b]
    return hitsParked(probe, town, b, c)
  }
  for (let grew = true; grew;) {
    grew = false
    roads.links.forEach((list, a) =>
      list.forEach((b) => {
        if (bad.has(a + '>' + b)) return
        const on = roads.links[b].filter((c) => c !== a)
        if (!on.length || on.some((c) => !bad.has(b + '>' + c) && !tight(a, b, c) && !hits(a, b, c))) return
        bad.add(a + '>' + b)
        grew = true
      }),
    )
  }
  return bad
}
/** A random way on: not back, not into a dead end, nothing too sharp, and no lorries between two rows of parked cars. */
export function wander(v: Vehicle, town: Town, random: () => number, here: number, last: number) {
  const all = town.roads.links[here]
  for (let strict = v.chassis.wide > 1.2 ? 4 : 3; strict >= 0; strict--) {
    const fits = (k: number) =>
      strict === 0 ||
      (all[k] !== last &&
        town.roads.links[all[k]].length > 1 &&
        (strict < 2 || turnFits(v, town, here, all[k])) &&
        (strict < 3 || !hitsParked(v, town, here, all[k])) &&
        (strict < 4 || (town.kerbs?.[here][k] ?? 99) > v.chassis.wide * 2 + 0.6))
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
  v.speed = v.accel = v.steer = v.lock = 0
  v.claim = -1
  v.round.to = -1
  v.feet = 0
  v.barred = Infinity
  v.back = v.rev = v.hold = v.gave = 0
  feel(v, height)
  cover(v)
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
/** The way over a junction whose middle is `at` along a path: x, z and heading every two metres. */
function swept(v: Vehicle, at: number, out: Float64Array) {
  for (let i = 0; i < SWEEP; i++) {
    const s = Math.min(v.track.end, Math.max(0, at - 9 + i * 2))
    const p = pose(v.track, s),
      off = veer(v, s)
    out[i * 3] = p.x + Math.cos(p.heading) * off
    out[i * 3 + 1] = p.z + Math.sin(p.heading) * off
    out[i * 3 + 2] = p.heading
  }
  return out
}
const SWEEP = 10
const mine = new Float64Array(SWEEP * 3),
  theirs = new Float64Array(SWEEP * 3)
/**
 * Would these two meet? Ways that run side by side or follow one another do not, so opposite streets,
 * right turns and followers all go together. `merging` is for two that come into one junction by different
 * streets: then running close together is meeting, however shallow the angle.
 */
function meet(v: Vehicle, o: Vehicle, at: number, merging = false) {
  swept(o, at, theirs)
  const near = v.chassis.wide + o.chassis.wide + 0.6
  for (let i = 0; i < SWEEP * 3; i += 3)
    for (let j = 0; j < SWEEP * 3; j += 3) {
      const dx = mine[i] - theirs[j],
        dz = mine[i + 1] - theirs[j + 1]
      const apart = dx * dx + dz * dz
      if (apart < near * near && (Math.cos(mine[i + 2] - theirs[j + 2]) < 0.8 || (merging && apart < 4)))
        return true
    }
  return false
}
/** Who keeps it out of the junction at the end of its street? Ways that do not meet go together. */
function inTheWay(v: Vehicle, town: Town, node: number, next: number) {
  if (v.rush) return null
  const n = town.roads.nodes[node]
  swept(v, v.marks[0], mine)
  for (const o of town.vehicles) {
    if (o === v || o.dead) continue
    // Nobody pulls out in front of a lorry on the run.
    if (o.rush && o.speed > 1 && o.from !== v.from && o.plan.indexOf(node) > 0) return o
    if (o.claim >= 0 && o.claimFrom >= 0) {
      // Junctions a few car lengths apart are one crossing in practice.
      const q = town.roads.nodes[o.claim]
      const same = o.claim === node
      if (
        (same ? o.claimFrom !== v.from : Math.hypot(q.x - n.x, q.z - n.z) < 22) &&
        ((same && o.claimTo === next) || meet(v, o, o.claimAt, same))
      ) {
        v.wait += 1e-6
        return o
      }
    }
    // Somebody who has waited longer comes first, if they can use it: not while a column or a walker holds them.
    // The convoy's own cars are headed for no node.
    const their = town.roads.nodes[o.to]
    const here = o.to === node || (!!their && Math.hypot(their.x - n.x, their.z - n.z) < 22)
    if (o.wait > 3 && here && o.from !== v.from && o.wait > v.wait + 0.5 && v.stuck < 30) {
      const can = o.barred === Infinity && !(o.blocker && 'clip' in o.blocker)
      if (can && meet(v, o, o.marks[0], true)) return o
    }
    // No room on the far side: do not block the crossing.
    if (o.from === node && o.to === next && o.speed < 1 && v.stuck < 20) {
      if (Math.hypot(o.x - n.x, o.z - n.z) < o.chassis.long + v.chassis.long * 2 + 8) return o
    }
  }
  return null
}
function setBlock(v: Vehicle, gap: number, lead: number, by: object | null) {
  // Compare by where each would let it stop, not by distance alone.
  if (gap + (lead * lead) / 6 < v.gap + (v.lead * v.lead) / 6)
    ((v.gap = gap), (v.lead = lead), (v.blocker = by))
}
/** Half a zebra and a little more: where to stop from the middle of one */
const PAINT = 2.1
/** The driver's lane may bend through the crossing. Sample only the distance
 * still to walk. Once a person is past this lane the car can move again. */
function crossingGap(v: Vehicle, p: Walker, end: { x: number; z: number }, reach: number) {
  const dx = end.x - p.x,
    dz = end.z - p.z
  const count = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 1.6))
  const c = v.chassis
  let gap = Infinity
  for (let i = 0; i <= count; i++) {
    const f = i / count
    if (
      !ahead(v, p.x + dx * f, p.z + dz * f, reach) ||
      Math.abs(found.side) > c.wide + 0.55 ||
      found.gap > reach
    )
      continue
    const room = found.gap - c.rear - c.long
    // If the middle of this vehicle has already gone by, don't strand
    // its rear half on the stripe. The bumper check still protects feet.
    if (room >= -c.long) gap = Math.min(gap, room - PAINT)
  }
  return gap
}
/** Room kept round every vehicle: at each side, and at each end */
const SIDE = 0.1,
  END = 0.3
const at = { x: 0, z: 0, h: 0 }
/** How far the vehicle is off its line just now: it steers back onto it over the next few metres. */
const astray = { x: 0, z: 0, h: 0 }
/** Where the middle of the vehicle will be `d` metres further on. */
function later(v: Vehicle, d: number) {
  const s = Math.min(v.track.end, v.s + d)
  const p = pose(v.track, s, v.piece),
    off = veer(v, s),
    h = p.heading
  at.h = h
  const back = Math.max(0, 1 - d / 8)
  at.x = p.x + Math.cos(h) * off + Math.sin(h) * v.chassis.rear + astray.x * back
  at.z = p.z + Math.sin(h) * off - Math.cos(h) * v.chassis.rear + astray.z * back
  at.h += astray.h * back
  return at
}
/** Call before `later`. */
function bearing(v: Vehicle) {
  astray.x = astray.z = astray.h = 0
  const p = later(v, 0)
  astray.x = v.x - p.x
  astray.z = v.z - p.z
  astray.h = angle(v.heading - p.h)
}
const close: Vehicle[] = []
/** Call after moving a vehicle or changing what road it holds. */
export function cover(v: Vehicle) {
  const n = v.feet * 3
  const x = n ? (v.x + v.foot[n - 3]) / 2 : v.x,
    z = n ? (v.z + v.foot[n - 2]) / 2 : v.z
  let most = (v.x - x) ** 2 + (v.z - z) ** 2
  for (let i = 0; i < n; i += 3) most = Math.max(most, (v.foot[i] - x) ** 2 + (v.foot[i + 1] - z) ** 2)
  v.cover[0] = x
  v.cover[1] = z
  v.cover[2] = Math.sqrt(most) + Math.hypot(v.chassis.wide + SIDE, v.chassis.long + END)
}
/** Is the box at `at` in another vehicle, or in the road it has taken? One already touching may be left. */
function taken(v: Vehicle) {
  const c = v.chassis,
    w = c.wide + SIDE,
    l = c.long + END
  const mine = Math.hypot(w, l)
  for (const o of close) {
    const reach = o.cover[2] + mine
    if ((at.x - o.cover[0]) ** 2 + (at.z - o.cover[1]) ** 2 > reach * reach) continue
    const ow = o.chassis.wide + SIDE,
      ol = o.chassis.long + END
    let hit = overlaps(at.x, at.z, at.h, w, l, o.x, o.z, o.heading, ow, ol)
    for (let i = 0; !hit && i < o.feet * 3; i += 3)
      hit = overlaps(at.x, at.z, at.h, w, l, o.foot[i], o.foot[i + 1], o.foot[i + 2], ow, ol)
    if (!hit) continue
    // Inside each other's margins already: it may draw away, but never so that metal meets metal.
    const bare = (x: number, z: number, h: number) =>
      overlaps(x, z, h, c.wide, c.long, o.x, o.z, o.heading, o.chassis.wide, o.chassis.long)
    if (
      overlaps(v.x, v.z, v.heading, w, l, o.x, o.z, o.heading, ow, ol) &&
      Math.hypot(at.x - o.x, at.z - o.z) > Math.hypot(v.x - o.x, v.z - o.z) + 0.05 &&
      (!bare(at.x, at.z, at.h) || bare(v.x, v.z, v.heading))
    )
      continue
    return o
  }
  return null
}
const way = { room: Infinity, by: null as Vehicle | null, seen: 0 }
/**
 * How far it can go before it is where another is or is about to be, and in `v.barred` how far before it
 * would be in the way of a column that is coming and could not get out of the way again in time.
 */
function lookAlong(v: Vehicle, town: Town, reach: number) {
  const c = v.chassis,
    far = Math.max(reach, 30) + 30 + c.long * 2
  close.length = 0
  // Only those whose circle comes within the furthest this one might look.
  for (const o of town.vehicles) {
    if (o === v) continue
    const dx = o.cover[0] - v.x,
      dz = o.cover[1] - v.z,
      r = o.cover[2] + far
    if (dx * dx + dz * dz < r * r) close.push(o)
  }
  way.room = Infinity
  way.by = null
  way.seen = reach
  v.barred = Infinity
  bearing(v)
  const due = v.rush ? undefined : town.due?.bind(town)
  // In the column's road already: then on and out of it.
  let watch = !!due && due(v.x, v.z, v.heading, c.wide, c.long) === Infinity
  let entry = -1,
    soonest = Infinity,
    out = -1
  for (let d = STRIDE, last = 0; ; last = d, d += STRIDE) {
    // A crossing of the column's road is judged whole, however far it reaches.
    if (d > reach && !(watch && entry >= 0 && out < 0 && d < reach + 30)) break
    if (last >= v.track.end - v.s) break
    const p = later(v, d)
    if (way.room === Infinity) {
      const o = taken(v)
      if (o) {
        const half = (last + d) / 2
        later(v, half)
        way.room = taken(v) ? last : half
        way.by = o
        later(v, d)
      }
    }
    if (watch && out < 0) {
      const eta = due!(p.x, p.z, p.h, c.wide, c.long)
      if (eta < Infinity) {
        if (entry < 0) entry = last
        soonest = Math.min(soonest, eta)
      } else if (entry >= 0) out = d
    }
    if (way.room < Infinity && (!watch || entry < 0 || out >= 0)) break
  }
  if (entry >= 0) {
    // Time to get all of it over and clear, pulling away from where it is.
    const clear = (out < 0 ? reach + 30 : out) + 0.5,
      pace = Math.max(3, Math.min(v.pace, v.speed + 3))
    const need = clear / pace + Math.max(0, pace - v.speed) / (2 * c.accel)
    const stuckIn = way.room < clear && (!way.by || way.by.speed < 2)
    if ((soonest < need + 2.5 || (soonest < 40 && stuckIn)) && entry > (v.speed * v.speed) / 11 - 0.3)
      v.barred = entry
  }
}
/** Holds the road from here to where it could stop in comfort, and all of a junction it has been given. */
function takeRoad(v: Vehicle, town: Town) {
  const across = v.claim >= 0 ? v.claimAt + 9 - v.s : 0
  // Having backed out of the way it claims nothing in front.
  const long =
    v.hold > 0
      ? 0
      : Math.min(way.room, v.barred, Math.max(across, (v.speed * v.speed) / 7 + v.speed * 0.4 + 1.5))
  let n = 0
  bearing(v)
  for (let d = STRIDE; n < FEET && d <= long + 0.01 && d - STRIDE < v.track.end - v.s; d += STRIDE, n++) {
    const p = later(v, d)
    // None of the column's road further on than it has looked: it has not judged yet whether to cross.
    if (d > way.seen && town.due && town.due(p.x, p.z, p.h, v.chassis.wide, v.chassis.long) < Infinity) break
    v.foot[n * 3] = p.x
    v.foot[n * 3 + 1] = p.z
    v.foot[n * 3 + 2] = p.h
  }
  v.feet = n
  cover(v)
}
/** A long cab on full lock can sweep across a stopped vehicle, even if the axle's next
 * two-metre sample is clear. Check the first bit of the actual steering arc before moving. */
function noseSwing(v: Vehicle) {
  const c = v.chassis
  if (c.base < 4 || Math.abs(v.steer) < 0.24 || v.gap < 0.2) return
  const curve = Math.tan(v.steer) / c.base
  for (const o of close) {
    if (o.speed > 2.5 || o.back > 0) continue
    const dx = o.x - v.x,
      dz = o.z - v.z,
      span = c.long + o.chassis.long + 2.6
    if (dx * dx + dz * dz > span * span) continue
    const f = dx * Math.sin(v.heading) - dz * Math.cos(v.heading)
    if (f < 0) continue
    for (let d = 0.3; d <= 1.81; d += 0.3) {
      const h = v.heading + d * curve
      const x = v.ax + (Math.cos(v.heading) - Math.cos(h)) / curve + c.rear * Math.sin(h)
      const z = v.az + (Math.sin(v.heading) - Math.sin(h)) / curve - c.rear * Math.cos(h)
      if (!overlaps(x, z, h, c.wide + 0.05, c.long + 0.05, o.x, o.z, o.heading, o.chassis.wide, o.chassis.long))
        continue
      // A reversing driver can make room once both have come to rest.
      setBlock(v, Math.max(0.05, d - 0.3), 0, o)
      break
    }
  }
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
  let still: { x: number; z: number } | null = null,
    size = 0
  for (const o of town.vehicles) {
    const dx = o.x - v.x,
      dz = o.z - v.z
    if (o === v || dx > reach || dx < -reach || dz > reach || dz < -reach) continue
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
  // Far enough to stop in, and near a junction far enough to see that there is room beyond it.
  const node = v.plan[1]
  let see = (v.speed * v.speed) / 6 + v.speed * 0.6 + 6
  // See the exit before asking for the junction. A zebra set well back
  // from it can put the stop line more than a braking distance upstream.
  if (town.roads.links[node]?.length > 2 && v.marks[0] - v.s < 36 + c.long + (v.speed * v.speed) / 5)
    see = Math.max(see, v.marks[0] - v.s + 9 + c.long * 2)
  lookAlong(v, town, see)
  noseSwing(v)
  if (way.by) {
    const same = Math.cos(way.by.heading - v.heading)
    setBlock(v, Math.max(0.05, way.room + c.base * 0.75 + 0.5), same > 0.7 ? way.by.speed * same : 0, way.by)
  }
  if (v.barred < Infinity) setBlock(v, Math.max(0.05, v.barred + c.base * 0.75 + 0.6), 0, town)
  if (v.hold > 0) ((v.hold -= dt), setBlock(v, 0.05, 0, null))
  for (const p of peopleBy(town, v.x, v.z, reach)) {
    const dx = p.x - v.x
    if (dx > reach || dx < -reach) continue
    const dz = p.z - v.z
    const front = dx * fx + dz * fz
    if (dz > reach || dz < -reach || p.hidden || front < -0.5) continue
    // Right against the front half: not an inch further, however long it takes.
    if (front < c.long + 0.5 && Math.abs(dz * fx - dx * fz) < c.wide + 0.35) {
      setBlock(v, 0.05, 0, p)
      continue
    }
    if (p.crossing && p.crossingTo) {
      const gap = crossingGap(v, p, p.crossingTo, reach)
      if (gap < Infinity) {
        setBlock(v, Math.max(0.05, gap), 0, p)
        continue
      }
    }
    const held = before === p,
      moving = p.clip === 'walk' || p.clip === 'run' || p.clip === 'limp'
    let hit = ahead(v, p.x, p.z, reach) && Math.abs(found.side) < c.wide + (held ? 0.95 : 0.6),
      spare = 0.3
    // People on a crossing are given way to early. Those on the pavement are left alone.
    if (!hit && p.crossing && !p.crossingTo && moving) {
      const near = Math.max(0, front - c.long) / Math.max(3, v.speed),
        walk = p.clip === 'run' ? 3.2 : 1.3
      for (let k = 0; !hit && k < 4; k++) {
        const q = walk * (near * (0.4 + k * 0.3) + (k === 3 ? 0.6 : 0))
        hit =
          ahead(v, p.x + Math.sin(p.heading) * q, p.z + Math.cos(p.heading) * q, reach) &&
          Math.abs(found.side) < c.wide + 0.4
      }
      spare = PAINT
    }
    if (!hit) continue
    // Short of the paint if there is still room to stop there.
    if (found.gap - nose - spare < (v.speed * v.speed) / (c.brake * 1.2)) spare = 0.3
    const gap = found.gap - nose - spare
    if (gap < -c.long) continue
    if (!moving && gap < 9) ((still = p), (size = 0.35))
    if (around && !moving && !inWay(v, p.x, p.z, 0.35, true)) continue
    setBlock(v, Math.max(0.05, gap), 0, p)
  }
  if (v.plan.length) junction(v, town, nose, dt)
  v.stuck = v.speed < 0.25 && v.blocker ? v.stuck + dt : Math.max(0, v.stuck - dt * (v.speed > 1 ? 9 : 0.5))
  if (still && v.stuck > (v.rush ? 0.6 : 3.5)) swingOut(v, town, still, size)
}
/** While it creeps round something, only what the bumper would really touch counts. */
function inWay(v: Vehicle, x: number, z: number, wide: number, alive = false) {
  const c = v.chassis,
    dx = x - v.ax,
    dz = z - v.az,
    sin = Math.sin(v.heading),
    cos = Math.cos(v.heading)
  const f = dx * sin - dz * cos - c.rear - c.long,
    side = Math.abs(dx * cos + dz * sin)
  return f > -c.long * 2 && f < 0.9 && side < c.wide + wide + 0.08 && (alive || v.stuck < 25)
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
/** Metres the nose may still go before it must wait for the junction: short of the paint, where there is some. */
function stopLine(v: Vehicle, town: Town, node: number, nose: number) {
  const usual = v.marks[0] - 8 - v.s - nose
  const zebra = town.roads.stopLines?.[node][town.roads.links[node].indexOf(v.from)] ?? 0
  if (!zebra) return usual
  // The turn's middle can be well short of the node on a rounded corner, so this is measured along the approach.
  const end = town.roads.nodes[node],
    from = town.roads.nodes[v.from],
    dx = end.x - from.x,
    dz = end.z - from.z
  const paint = ((end.x - v.ax) * dx + (end.z - v.az) * dz) / Math.hypot(dx, dz) - nose - zebra - 0.5
  return paint > -1 ? Math.min(usual, paint) : usual
}
function junction(v: Vehicle, town: Town, nose: number, dt: number) {
  if (v.claim >= 0 && v.s - (v.chassis.long - v.chassis.rear) > v.claimAt + (v.speed < 0.3 ? 3.6 : 5))
    v.claim = -1
  const node = v.plan[1]
  if (town.roads.links[node].length < 3) {
    v.wait = 0
    return
  }
  let line = stopLine(v, town, node, nose)
  if (line > 16 + (v.speed * v.speed) / 4.4 + v.speed * 0.4) return
  // Nobody waits where the column is going to swing by, even a while from now: further back, then.
  if (town.kept && v.claim !== node)
    for (let back = 0; back <= 12 && line - back > 0; back += 1.5) {
      const p = later(v, line - back)
      if (town.kept(p.x, p.z, p.h, v.chassis.wide, v.chassis.long)) continue
      line -= back
      break
    }
  // A column coming: it does not ask for this turn, and gives it back.
  const kept = v.barred < v.marks[0] + 9 - v.s
  // Nor does one the column has brought to a stand short of its turn keep it, wherever that road is: whoever
  // waits for the turn may be the very one in the column's way.
  const stood = v.speed < 0.3 && v.blocker === town
  if (v.claim === node) {
    v.wait = 0
    // Gives the turn back while it can still stop for it: a column coming, or a queue before the line.
    const can = line > (v.speed * v.speed) / (kept ? 9 : 6) + 0.5
    if (!can || (!kept && !stood && !(line > 1 && v.speed < 0.3 && v.gap < line))) return
    v.claim = -1
  }
  if (line > 3 + (v.speed * v.speed) / 4.4 + v.speed * 0.4) return
  // Held up before it gets there, it does not ask yet.
  if (line > 2 && v.gap < line - 1 && v.lead < 1 && !kept) return
  // Given only when the whole way over is free, so that whoever has it can always finish: nothing standing in
  // it or just beyond. One ahead that is still rolling counts from where it is going to have to stop.
  let full: Vehicle | null = null
  // One that has backed off to let others through is not in the way of their setting out.
  if (way.by && !(way.by.hold > 0)) {
    const on = way.by.speed > 1 && Math.cos(way.by.heading - v.heading) > 0.8
    const room = on ? way.room + (way.by.lead < 1 ? way.by.gap : Infinity) : way.room
    const wanted = v.marks[0] + (on || way.by.speed < 1 ? 7 + v.chassis.long * 2 : 8) - v.s
    if (room < wanted) full = way.by
  }
  const other = (kept || stood ? town : null) ?? full ?? inTheWay(v, town, node, v.plan[2])
  if (!other || (line < -4 && !kept)) {
    v.claim = node
    v.claimFrom = v.from
    v.claimTo = v.plan[2]
    v.claimAt = v.marks[0]
    v.wait = 0
    return
  }
  // Waiting for the column counts too, so that whoever it kept goes first once it is past. So does waiting
  // for crossing traffic to get out of the way, or a busy road could keep a side street standing for ever.
  if (kept || stood || (full && other === full && Math.cos(full.heading - v.heading) < 0.8)) v.wait += 1e-6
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
  // The wheel may still be turning: ease off for where it is going.
  const now = Math.tan(Math.max(Math.abs(v.steer), Math.abs(v.lock) * 0.93)) / v.chassis.base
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
  const top = around ? Math.min(v.pace, 2.4) : Math.max(v.pace, v.urge)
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
  v.lock = lock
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
/** Is anything in the way of standing `d` metres further back? Whatever is, is returned. */
function behind(v: Vehicle, town: Town, d: number): object | null {
  const x = v.x - Math.sin(v.heading) * d,
    z = v.z + Math.cos(v.heading) * d,
    w = v.chassis.wide + SIDE,
    l = v.chassis.long + END
  // A driver reversing to clear a junction must not back across a closing
  // escort lane. A driver already in the lane can still reverse out of it.
  if (
    town.due &&
    town.due(x, z, v.heading, w, l) < Infinity &&
    town.due(v.x, v.z, v.heading, w, l) === Infinity
  )
    return town
  if (town.parked && onParked(town.parked, x, z, v.heading, w, l)) return town
  for (const p of peopleBy(town, x, z, l + 1))
    if (!p.hidden && overlaps(x, z, v.heading, w + 0.4, l + 0.4, p.x, p.z, 0, 0.1, 0.1)) return p
  for (const o of town.vehicles) {
    if (o === v || Math.hypot(o.cover[0] - x, o.cover[1] - z) > o.cover[2] + w + l) continue
    const { wide, long } = o.chassis
    if (overlaps(x, z, v.heading, w, l, o.x, o.z, o.heading, wide, long)) return o
    // Road they hold, unless it is already across this one, which backing out of puts right.
    for (let i = 0; i < o.feet * 3; i += 3) {
      const fx = o.foot[i],
        fz = o.foot[i + 1],
        fh = o.foot[i + 2]
      if (
        overlaps(x, z, v.heading, w, l, fx, fz, fh, wide, long) &&
        !overlaps(v.x, v.z, v.heading, w, l, fx, fz, fh, wide, long)
      )
        return o
    }
  }
  return null
}
/**
 * Asks a vehicle to back up and wait, to undo a knot that would otherwise stand for ever. With somebody
 * against its tail it is they who are asked, and it can have its turn after. False if it cannot just now.
 */
export function giveWay(v: Vehicle, town: Town, chain = 0): boolean {
  if (v.dead || v.back > 0 || v.hold > 0 || v.speed > 0.2 || v.from < 0) return false
  let room = 0,
    by: object | null = null
  for (let d = 0.5; d <= 7 && !(by = behind(v, town, d)); d += 0.5) room = d
  if (room >= 1.5) return ((v.back = room), true)
  if (by && 'chassis' in by && chain < 5) return giveWay(by as Vehicle, town, chain + 1)
  return false
}
/**
 * A knot, as whoever waits on whomever: one of them that has done it least gets out of the way, so that a
 * pair which lock up again take turns. Nothing is asked while one is already at it.
 */
export function untie(knot: Vehicle[], town: Town) {
  if (knot.some((v) => v.back > 0 || v.hold > 0)) return
  for (const v of [...knot].sort((a, b) => a.gave - b.gave)) if (giveWay(v, town)) return void v.gave++
}
/** Straight back, gently. */
function reverse(v: Vehicle, dt: number, town: Town) {
  v.claim = -1
  v.wait = v.stuck = v.speed = v.accel = 0
  v.gap = Infinity
  v.blocker = null
  v.held = false
  v.rev = Math.min(v.rev + dt, 1.4, Math.sqrt(2 * v.back) + 0.1)
  const d = Math.min(v.back, v.rev * dt)
  // Somebody may have come up behind since it started.
  if (behind(v, town, d + 0.5)) v.back = 0
  else {
    v.ax -= Math.sin(v.heading) * d
    v.az += Math.cos(v.heading) * d
    v.s = Math.max(0, v.s - d)
    while (v.piece > 0 && v.s < v.track.data[v.piece * W + 5]) v.piece--
    v.back -= d
  }
  // Each time it has to do this again, it gives the others longer.
  if (v.back < 0.02) ((v.back = v.rev = 0), (v.hold = Math.min(18, 3 + v.gave * 3)))
  middle(v)
  // The road it is backing into is its own for the moment.
  let n = 0
  for (; n < FEET && n * STRIDE < v.back; n++) {
    const on = Math.min(v.back, (n + 1) * STRIDE)
    v.foot[n * 3] = v.x - Math.sin(v.heading) * on
    v.foot[n * 3 + 1] = v.z + Math.cos(v.heading) * on
    v.foot[n * 3 + 2] = v.heading
  }
  v.feet = n
  cover(v)
  v.calm = 0
  feel(v, town.height)
  suspend(v, Math.min(dt, 0.05))
}
/** Drives through town for one frame. Read x, y, z, heading, pitch and roll afterwards. */
export function drive(v: Vehicle, dt: number, town: Town) {
  if (dt <= 0) return
  if (!v.dead && v.back > 0) return reverse(v, dt, town)
  if (!v.dead) {
    plan(v, town)
    if ((v.since += dt) >= LOOK) {
      lookOut(v, town, v.since)
      takeRoad(v, town)
      v.since = 0
    }
  } else {
    v.claim = -1
    v.wait = v.stuck = v.feet = 0
    cover(v)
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
