/** Behaviour for everyone on foot. Rendering lives in crowd.ts. */
import type { Actor, ClipName } from './crowd.ts'
import type { Paths, Side } from './contract.ts'
import { crossingGuard, type CrossingLane, type CrossingCar } from './crossings.ts'
import type { Vehicle } from './driving.ts'
import { angle, clamp, findPath, random, smooth } from './util.ts'

export type Duty = 'stroll' | 'chat' | 'stand' | 'phone' | 'courier' | 'lookout' | 'loader' | 'guard' | 'work'
type Fading = Required<Pick<Actor, 'shown' | 'at' | 'old' | 'oldAt' | 'mix' | 'close'>>
export type Person = Actor &
  Fading & {
    id: number
    side: Side
    duty: Duty
    hp: number
    mood: 'calm' | 'flee' | 'hide' | 'down'
    fear: number
    pace: number
    node: number
    last: number
    route: number[]
    step: number
    wait: number
    /** Threat they are running from */
    fx: number
    fz: number
    /** Committed to a zebra: from stepping off until on the far pavement. Drivers stop for it. */
    crossing?: boolean
    crossingTo?: { x: number; z: number }
    /** Seconds spent waiting at a kerb so far */
    kerb?: number
  }
/** What people need to know about a vehicle. Heading 0 is -z. */
export type Traffic = Pick<Vehicle, 'x' | 'z' | 'heading' | 'speed' | 'dead' | 'from'> & {
  chassis: { wide: number; long: number }
}
type Box = {
  x: number
  z: number
  /** Forward */
  fx: number
  fz: number
  speed: number
  wide: number
  long: number
}
type Stride = (model: number, clip: ClipName) => number

/** People move in fixed steps and are drawn between the last two, so the frame rate cannot change their path. */
const STEP = 1 / 30
/** Seconds to fade from one clip to the next */
const FADE = 0.25
/** People closer than this steer round each other. It is also the size of a grid cell. */
const ROOM = 2.1
const CELLS = 1024
const cellOf = (cx: number, cz: number) => (Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) & (CELLS - 1)
/** How close the middle of a person may come to the side of a vehicle */
const SKIN = 0.45
/** Metres from a kerb to the walking node at either end of a zebra */
const BACK = 1.9
const BIN = 10
const bin = (x: number, z: number) => Math.floor(x / BIN) * 8192 + Math.floor(z / BIN)
/** Does the line from (af, ar) to (bf, br) pass through the rectangle? */
function cuts(af: number, ar: number, bf: number, br: number, lo: number, hi: number, wide: number) {
  let t0 = 0,
    t1 = 1
  // One side of the rectangle at a time, shortening the line to the part within it
  for (let side = 0; side < 4; side++) {
    const p = side === 0 ? af - bf : side === 1 ? bf - af : side === 2 ? ar - br : br - ar
    const q = side === 0 ? af - lo : side === 1 ? hi - af : side === 2 ? ar + wide : wide - ar
    if (p === 0) {
      if (q < 0) return false
    } else if (p < 0) t0 = Math.max(t0, q / p)
    else t1 = Math.min(t1, q / p)
    if (t0 > t1) return false
  }
  return true
}
const falls = (c: ClipName) => c === 'fallBack' || c === 'fallFront'
const upright = (c: ClipName) => c === 'walk' || c === 'run' || c === 'limp'

/** Movement state of one person. 0 is the previous step, 1 the latest. */
type Body = {
  x0: number
  y0: number
  z0: number
  h0: number
  x1: number
  y1: number
  z1: number
  h1: number
  vx0: number
  vz0: number
  vx1: number
  vz1: number
  /** Turn rate */
  w0: number
  w1: number
  /** Speed along the heading, and a small step to the right to make room */
  v: number
  side: number
  /** Push from a blast */
  kx: number
  kz: number
  stun: number
  /** Clip time now and in the clip being faded out, and how much of that is left */
  p0: number
  p1: number
  q0: number
  q1: number
  m0: number
  m1: number
  /** What was last written to the person, to notice when someone else moves them */
  ox: number
  oz: number
  oh: number
  op: number
  ready: boolean
  ground: number
  moving: boolean
  fast: boolean
  /** Node after the current one, or -1 when not chosen yet, and the turn there */
  next: number
  bend: number
  detour: number[]
  /** How far right of the line this person keeps, and whether there is space for it here */
  habit: number
  lane: number
  best: number
  stall: number
  tries: number
  walk: number
  run: number
  limp: number
  /** Closed ground was seen ahead */
  wall: boolean
  cx: number
  cz: number
  /** The link being walked, and whether it is a zebra */
  link: number
  zebra: boolean
  /** Ran off the paths and not yet back at a node */
  loose: boolean
  /** Going round or getting out of the way of a vehicle */
  dodging: boolean
  /** Pushed out of a vehicle in this step */
  bumped: boolean
}
export function makeTownsfolk(
  walks: Paths,
  stride: Stride,
  seed = 7,
  blocked: (x: number, z: number) => boolean = () => false,
) {
  const rnd = random(seed)
  const people: Person[] = []
  const bodies: Body[] = []
  const heads = new Int32Array(CELLS)
  let chain = new Int32Array(256)
  /** Time since the latest step */
  let late = 0,
    steps = 0
  const crossings = walks.crossings
  let live: readonly Traffic[] = []
  let convoyDue: ReturnType<typeof crossingGuard> = null
  function column(lane: CrossingLane, cars: CrossingCar[], speed: number) {
    convoyDue = crossingGuard(walks, lane, cars, speed)
  }
  /** Vehicles by the ground they cover, and will cover in the next moment; the parked ones are sorted once */
  const bins = new Map<number, Box[]>(),
    kerbside = new Map<number, Box[]>()
  const none: Box[] = []
  const around = (x: number, z: number) => {
    const key = bin(x, z),
      a = bins.get(key),
      b = kerbside.get(key)
    return a && b ? a.concat(b) : (a ?? b ?? none)
  }
  const zebra = (a: number, b: number) => !!crossings?.has(`${a}>${b}`)
  const linked = walks.nodes.map((_, i) => i).filter((i) => walks.links[i]?.length)
  function add(side: Side, duty: Duty, model: number, at?: { x: number; z: number }, route: number[] = []) {
    const node = route[0] ?? (at ? nearest(at.x, at.z) : linked[Math.floor(rnd() * linked.length)])
    const next = walks.links[node]?.length
      ? walks.links[node][Math.floor(rnd() * walks.links[node].length)]
      : node
    const a = walks.nodes[node],
      b = walks.nodes[next]
    let f = at || route.length ? 0 : rnd()
    // Nobody starts in the middle of the road.
    if (zebra(node, next)) f = 0
    const p: Person = {
      id: people.length,
      side,
      duty,
      model,
      hp: 10,
      mood: 'calm',
      fear: 0,
      x: at?.x ?? a.x + (b.x - a.x) * f,
      y: 0,
      z: at?.z ?? a.z + (b.z - a.z) * f,
      heading: rnd() * 6.28,
      clip: 'idle',
      phase: rnd() * 8,
      scale: 0.95 + rnd() * 0.1,
      wound: 0,
      heat: 1,
      pace: 0.88 + rnd() * 0.26,
      node: route.length ? node : next,
      last: node,
      route,
      step: 0,
      wait: 0,
      fx: 0,
      fz: 0,
      shown: 'idle',
      at: 0,
      old: 'idle',
      oldAt: 0,
      mix: 0,
      close: false,
    }
    p.at = p.phase
    people.push(p)
    bodies.push(makeBody(p))
    return p
  }
  /** Sets someone down `share` of the way along a link, walking on. */
  function place(p: Person, from: number, to: number, share: number) {
    const a = walks.nodes[from],
      c = walks.nodes[to],
      f = zebra(from, to) ? 0 : share
    p.x = a.x + (c.x - a.x) * f
    p.z = a.z + (c.z - a.z) * f
    p.heading = Math.atan2(c.x - a.x, c.z - a.z)
    p.last = from
    p.node = to
    p.wait = p.kerb = 0
    p.crossing = false
    const b = bodies[p.id]
    b.v = b.side = b.kx = b.kz = b.vx0 = b.vz0 = b.vx1 = b.vz1 = b.w0 = b.w1 = 0
    b.loose = b.ready = false
    forget(b)
  }
  function nearest(x: number, z: number) {
    let best = 0,
      d = Infinity
    for (const i of linked) {
      const n = walks.nodes[i],
        q = (n.x - x) ** 2 + (n.z - z) ** 2
      if (q < d) ((d = q), (best = i))
    }
    return best
  }
  const route = (from: number, to: number) => findPath(walks, from, to)
  function away(p: Person) {
    // Pick the neighbour that gains the most distance from the danger.
    const options = walks.links[p.node] ?? []
    let best = p.node,
      far = -Infinity
    for (const i of options) {
      const n = walks.nodes[i],
        d = Math.hypot(n.x - p.fx, n.z - p.fz) + rnd() * 9 - (i === p.last ? 6 : 0)
      if (d > far) ((far = d), (best = i))
    }
    return best
  }
  function makeBody(p: Person): Body {
    return {
      x0: p.x,
      y0: 0,
      z0: p.z,
      h0: p.heading,
      x1: p.x,
      y1: 0,
      z1: p.z,
      h1: p.heading,
      vx0: 0,
      vz0: 0,
      vx1: 0,
      vz1: 0,
      w0: 0,
      w1: 0,
      v: 0,
      side: 0,
      kx: 0,
      kz: 0,
      stun: 0,
      p0: p.phase,
      p1: p.phase,
      q0: 0,
      q1: 0,
      m0: 0,
      m1: 0,
      ox: p.x,
      oz: p.z,
      oh: p.heading,
      op: p.phase,
      ready: false,
      ground: 0,
      moving: false,
      fast: false,
      next: -1,
      bend: 0,
      detour: [],
      habit: 0.12 + ((p.id * 0.618) % 1) * 0.38,
      lane: 0,
      best: Infinity,
      stall: 0,
      tries: 0,
      walk: stride(p.model, 'walk'),
      run: stride(p.model, 'run'),
      limp: stride(p.model, 'limp'),
      wall: false,
      cx: 0,
      cz: 0,
      link: -1,
      zebra: false,
      loose: false,
      bumped: false,
      dodging: false,
    }
  }
  function forget(b: Body) {
    b.next = -1
    b.best = Infinity
    b.stall = b.tries = 0
  }
  function shove(b: Body, x: number, z: number, stun: number) {
    b.kx += x
    b.kz += z
    const k = Math.hypot(b.kx, b.kz)
    if (k > 3) ((b.kx *= 3 / k), (b.kz *= 3 / k))
    b.stun = Math.max(b.stun, stun)
  }
  /** Choose the node after the next one early, so that a runner can slow down for the corner. */
  function plan(p: Person, b: Body) {
    const here = p.node
    b.next = here
    if (p.mood === 'flee') b.next = away(p)
    else if (p.route.length) {
      const goal = p.route[p.step]
      if (here === goal) b.next = p.route[p.step + 1] ?? here
      else {
        // Driven off the route: find the way back to it along the paths.
        let k = b.detour.indexOf(here)
        if (k < 0 || b.detour[b.detour.length - 1] !== goal) ((b.detour = route(here, goal)), (k = 0))
        b.next = b.detour[k + 1] ?? goal
      }
    } else {
      const all = walks.links[here] ?? []
      const on = all.filter((i) => i !== p.last)
      const pool = on.length ? on : all
      if (pool.length) b.next = pool[Math.floor(rnd() * pool.length)]
    }
    const o = walks.nodes[here],
      a = walks.nodes[p.last],
      c = walks.nodes[b.next]
    const straight = b.next === here || (a.x === o.x && a.z === o.z)
    b.bend = straight ? 0 : Math.abs(angle(Math.atan2(c.x - o.x, c.z - o.z) - Math.atan2(o.x - a.x, o.z - a.z)))
    // Strollers keep a little to the right, where the wall allows it.
    b.lane = 0
    if (p.duty === 'stroll' && p.mood === 'calm') {
      const dx = o.x - a.x,
        dz = o.z - a.z,
        len = Math.hypot(dx, dz)
      let free = len > 2
      for (let i = 0, m = b.habit + 0.35; free && i <= 4; i++)
        if (blocked(a.x + (dx * i) / 4 - (dz / len) * m, a.z + (dz * i) / 4 + (dx / len) * m)) free = false
      if (free) b.lane = b.habit
    }
  }
  function arrive(p: Person, b: Body) {
    const here = p.node
    if (p.mood !== 'flee' && p.route.length && here === p.route[p.step]) {
      p.step++
      if (p.step >= p.route.length) ((p.step = 0), p.route.reverse(), (p.wait = 9 + rnd() * 5))
      p.node = p.route[p.step]
    } else {
      p.node = b.next
      if (p.mood !== 'flee' && !p.route.length && rnd() < 0.13 && !zebra(here, p.node)) p.wait = 2 + rnd() * 8
    }
    p.last = here
    b.loose = false
    p.crossing = false
    p.kerb = 0
    forget(b)
  }
  /** Is the straight line to a node free? */
  function open(b: Body, node: number) {
    const n = walks.nodes[node],
      d = Math.hypot(n.x - b.x1, n.z - b.z1),
      k = Math.ceil(d / 0.8)
    for (let i = 1; i <= k; i++)
      if (blocked(b.x1 + ((n.x - b.x1) * i) / k, b.z1 + ((n.z - b.z1) * i) / k)) return false
    return true
  }
  /** Stopped at a cordon or a wall: wait, turn round, or find another way. */
  function giveUp(p: Person, b: Body) {
    const tries = b.tries + 1
    if (p.route.length && p.mood === 'calm' && tries % 4) {
      p.wait = 2 + rnd() * 3
      b.tries = tries
      return
    }
    // Where there is traffic, a calm person only ever turns back along the pavement.
    if ((tries % 2 || (crossings && p.mood === 'calm')) && p.last !== p.node) {
      const back = p.last
      p.last = p.node
      p.node = back
    } else {
      let best = -1,
        far = Infinity
      for (const i of linked) {
        const n = walks.nodes[i],
          d = Math.hypot(n.x - b.x1, n.z - b.z1)
        if (d > 45 || i === p.node) continue
        const cost = p.mood === 'flee' ? d - Math.hypot(n.x - p.fx, n.z - p.fz) : d
        if (cost < far && open(b, i)) ((far = cost), (best = i))
      }
      if (best >= 0) p.last = p.node = best
      else if (p.mood === 'calm') p.wait = 3 + rnd() * 5
    }
    forget(b)
    b.tries = tries
  }

  /** Where a point lies for a vehicle: metres ahead of its middle, and to its right */
  let ahead = 0,
    right = 0
  function seen(v: Box, x: number, z: number) {
    ahead = (x - v.x) * v.fx + (z - v.z) * v.fz
    right = (z - v.z) * v.fx - (x - v.x) * v.fz
  }
  function sort(v: Box, into: Map<number, Box[]>) {
    // Everything its body covers in the next second and a half, and room to react
    const run = v.speed * 1.5,
      x = v.x + (v.fx * run) / 2,
      z = v.z + (v.fz * run) / 2,
      r = v.long + run / 2 + 4
    for (let i = Math.floor((x - r) / BIN); i <= Math.floor((x + r) / BIN); i++)
      for (let j = Math.floor((z - r) / BIN); j <= Math.floor((z + r) / BIN); j++) {
        const list = into.get(i * 8192 + j)
        list ? list.push(v) : into.set(i * 8192 + j, [v])
      }
  }
  const box = (x: number, z: number, heading: number, speed: number, wide: number, long: number): Box => ({
    x,
    z,
    fx: Math.sin(heading),
    fz: -Math.cos(heading),
    speed,
    wide,
    long,
  })
  function look() {
    bins.clear()
    for (const v of live)
      sort(box(v.x, v.z, v.heading, v.dead ? 0 : v.speed, v.chassis.wide, v.chassis.long), bins)
  }
  /** The live vehicles to keep out of, and to look for before crossing. The array is read every frame. */
  const mind = (vehicles: readonly Traffic[]) => void (live = vehicles)
  /** Cars that stand for good. */
  const still = (cars: readonly { x: number; z: number; heading: number; wide: number; long: number }[]) => {
    kerbside.clear()
    for (const c of cars) sort(box(c.x, c.z, c.heading, 0, c.wide, c.long), kerbside)
  }

  /** Can this person get from where they are to (x, z) before anything reaches them? */
  function gapFor(p: Person, b: Body, x: number, z: number) {
    const pace = Math.min(b.run * 0.7, b.walk * p.scale * p.pace * 1.3)
    if (convoyDue?.(p.last, p.node, pace)) return false
    const far = Math.hypot(x - b.x1, z - b.z1),
      time = far / Math.max(0.5, pace) + 1,
      waited = p.kerb ?? 0
    for (const v of live) {
      const dx = v.x - b.x1,
        dz = v.z - b.z1
      const convoy = v.from === -2
      if (dx * dx + dz * dz > (convoy && !convoyDue ? 48400 : 8100)) continue
      const speed = v.dead ? 0 : v.speed,
        fx = Math.sin(v.heading),
        fz = -Math.cos(v.heading)
      // A queue can block a zebra for a long time. On a connected pavement,
      // wait or take another crossing. Walk round an obstruction only when
      // this is the sole way out (for instance an isolated dead end).
      const stopped = speed <= 0.6
      if (stopped && waited > 9 && !walks.links[p.last].some((i) => !zebra(p.last, i))) continue
      let reach = speed > 0.6 ? (speed + 1) * time + 2 : 0
      // After a long wait it is enough that a driver can still stop: they do for anyone on a zebra.
      if (!convoy && waited > 14) reach = Math.min(reach, (speed * speed) / (waited > 28 ? 14 : 7) + 2)
      const { wide, long } = v.chassis
      const af = -dx * fx - dz * fz,
        ar = dx * fz - dz * fx,
        bf = (x - v.x) * fx + (z - v.z) * fz,
        br = (z - v.z) * fx - (x - v.x) * fz
      // Leave the width of a person on both sides of a stationary bumper,
      // including its front. Walkers fan out on the stripe as they pass.
      const room = stopped ? SKIN + 0.62 : 0
      if (cuts(af, ar, bf, br, -long - SKIN - room, long + reach + room, wide + 0.9)) return false
    }
    return true
  }
  /** At a zebra: stand on the pavement, look, then cross in one go. Sets the point to head for. */
  let tx = 0,
    tz = 0
  function atZebra(p: Person, b: Body, index: number) {
    const from = walks.nodes[p.last],
      to = walks.nodes[p.node]
    const len = Math.hypot(to.x - from.x, to.z - from.z),
      ux = (to.x - from.x) / len,
      uz = (to.z - from.z) / len
    // Each has a place of their own, so that several wait and cross side by side.
    const beside = (((p.id * 0.618) % 1) - 0.5) * 2,
      back = BACK - 0.45 - ((p.id * 0.414) % 1) * 0.9
    const done = (b.x1 - from.x) * ux + (b.z1 - from.z) * uz
    if (!p.crossing && done < BACK) {
      tx = from.x + ux * back - uz * beside
      tz = from.z + uz * back + ux * beside
      const d = Math.hypot(tx - b.x1, tz - b.z1)
      if (d < 0.9) p.kerb = (p.kerb ?? 0) + STEP
      const ready = (p.kerb ?? 0) > 0.6 && (steps + index) % 6 === 0
      if (ready && gapFor(p, b, to.x - ux * 1.2 - uz * beside, to.z - uz * 1.2 + ux * beside)) {
        p.crossing = true
        p.kerb = 0
      } else if ((p.kerb ?? 0) > 19 && !p.route.length) {
        // Take another pavement after a long wait for a column or a blocked crossing.
        const here = p.last
        const next = walks.links[here].find((i) => i !== p.node && !zebra(here, i))
        if (next === undefined) return 0
        p.node = next
        p.kerb = 0
        forget(b)
        return 0
      } else return d < 0.35 ? 0 : Math.min(1, d) * b.walk * p.scale * p.pace
    }
    // Knocked off their line by a car, they get back onto the paint first and then carry on across, once
    // there is nothing left to get round.
    let astray = Math.abs((b.z1 - from.z) * ux - (b.x1 - from.x) * uz - beside) > 1
    if (astray) {
      const regain = clamp(done + 1.5, 0, len)
      for (const v of around(b.x1, b.z1)) {
        seen(v, b.x1, b.z1)
        const f = ahead,
          r = right
        seen(v, from.x + ux * regain - uz * beside, from.z + uz * regain + ux * beside)
        if (cuts(f, r, ahead, right, -v.long - SKIN, v.long + SKIN, v.wide + SKIN)) {
          astray = false
          break
        }
      }
    }
    const aim = astray ? clamp(done + 1.5, 0, len) : len
    tx = from.x + ux * aim - uz * beside
    tz = from.z + uz * aim + ux * beside
    // On the far pavement nobody needs to stop for them.
    if (done > len - BACK + 0.3) p.crossing = false
    if (done > len - 0.5 || (!astray && Math.hypot(tx - b.x1, tz - b.z1) < 0.5)) {
      arrive(p, b)
      return b.v
    }
    let hurry = 1.3
    for (const v of around(b.x1, b.z1))
      if (v.speed > 0.6) {
        seen(v, b.x1, b.z1)
        if (ahead > 0 && ahead < v.long + v.speed * 2 + 6 && Math.abs(right) < v.wide + 2) hurry = 2.2
      }
    return Math.min(b.run * 0.7, b.walk * p.scale * p.pace * hurry)
  }
  /** Go round what stands in the way, stop for what moves, and jump clear of what cannot stop. */
  function avoid(b: Body, ax: number, az: number) {
    b.dodging = false
    const near = around(b.x1, b.z1)
    if (!near.length) return
    const hx = Math.sin(want),
      hz = Math.cos(want),
      see = 0.5 + b.v * 0.5
    for (const v of near) {
      seen(v, b.x1, b.z1)
      const f = ahead,
        r = right
      if (v.speed > 0.6) {
        const gap = f - v.long
        if (
          Math.abs(r) < v.wide + 0.6 &&
          f > -v.long - 0.3 &&
          gap < Math.min(v.speed * 1.6 + 0.6, (v.speed * v.speed) / 8 + 1.2)
        ) {
          const way = r < 0 ? -1 : 1
          shove(b, -v.fz * way * 16 * STEP, v.fx * way * 16 * STEP, 0)
          b.dodging = true
        }
        seen(v, b.x1 + hx * see, b.z1 + hz * see)
        if (Math.abs(right) < v.wide + SKIN && Math.abs(ahead) < v.long + SKIN) pace = 0
        continue
      }
      // Standing: is it across the next few metres?
      const d = Math.hypot(ax - b.x1, az - b.z1),
        k = Math.min(1, 4 / Math.max(0.1, d))
      seen(v, b.x1 + (ax - b.x1) * k, b.z1 + (az - b.z1) * k)
      const wide = v.wide + SKIN + 0.1,
        long = v.long + SKIN + 0.1
      if (!cuts(f, r, ahead, right, -long, long, wide)) continue
      seen(v, ax, az)
      const gf = ahead,
        gr = right
      // By the best corner that can be walked to in a straight line
      let best = Infinity
      for (let i = 0; i < 4; i++) {
        const cf = (i & 1 ? 1 : -1) * (long + 0.3),
          cr = (i & 2 ? 1 : -1) * (wide + 0.3)
        const first = Math.hypot(cf - f, cr - r)
        if (first < 0.25 || cuts(f, r, cf, cr, -long + 0.2, long - 0.2, wide - 0.2)) continue
        const cost = first + Math.hypot(gf - cf, gr - cr)
        if (cost >= best) continue
        best = cost
        want = Math.atan2(v.x + v.fx * cf - v.fz * cr - b.x1, v.z + v.fz * cf + v.fx * cr - b.z1)
      }
      b.stall = 0
      b.dodging = true
    }
  }
  /** Nobody is ever inside a vehicle: moves the point (qx, qz) beside whatever it is in. */
  let qx = 0,
    qz = 0
  function keepOut(x: number, z: number, grow = SKIN) {
    qx = x
    qz = z
    let hit = false
    for (const v of around(x, z)) {
      seen(v, qx, qz)
      const f = v.long + grow - Math.abs(ahead),
        r = v.wide + grow - Math.abs(right)
      if (f <= 0 || r <= 0) continue
      // A moving car throws them aside rather than carrying them along in front.
      if (r < f + (v.speed > 0.6 ? 1.5 : 0)) {
        const k = right < 0 ? -r : r
        qx -= v.fz * k
        qz += v.fx * k
      } else {
        const k = ahead < 0 ? -f : f
        qx += v.fx * k
        qz += v.fz * k
      }
      hit = true
    }
    return hit
  }

  // What steer() wants: a heading, a speed and a sidestep.
  let want = 0,
    pace = 0,
    room = 0
  function steer(p: Person, b: Body, index: number) {
    const flee = p.mood === 'flee'
    want = b.h1
    pace = room = 0
    if (!walks.nodes[p.node]) return
    const link = p.last * 100000 + p.node
    if (b.link !== link) ((b.link = link), (b.zebra = zebra(p.last, p.node)))
    // Running for their lives, they do not stop to look.
    const over = b.zebra && !flee
    if (b.next < 0) plan(p, b)
    const goal = walks.nodes[p.node],
      from = walks.nodes[p.last]
    const top = (p.hp < 6 ? b.limp * (flee ? 1 : 0.5) : flee ? b.run * 0.82 : b.walk) * p.scale * p.pace
    const slowest = Math.min(top, flee ? 1.8 : 0.7)
    const corner = Math.max(slowest, top * (1 - b.bend / 2.2))
    const reach = clamp(
      (flee ? (corner * corner) / 6 : 0.5) * Math.tan(Math.min(b.bend, 2.4) / 2),
      flee ? 0.9 : 0.7,
      flee ? 2.5 : 1.1,
    )
    const gx = goal.x - b.x1,
      gz = goal.z - b.z1,
      d = Math.hypot(gx, gz)
    const ex = goal.x - from.x,
      ez = goal.z - from.z,
      len = Math.hypot(ex, ez)
    const along = len > 0 ? ((b.x1 - from.x) * ex + (b.z1 - from.z) * ez) / len : 0
    const off = len > 0 ? ((b.x1 - from.x) * ez - (b.z1 - from.z) * ex) / len : 0
    let ax = goal.x,
      az = goal.z
    if (over) {
      pace = atZebra(p, b, index)
      ax = tx
      az = tz
    } else {
      if (d < b.best - 0.05) ((b.best = d), (b.stall = 0))
      else b.stall += STEP
      if (d < reach || (len > 0 && along > len - 0.2 && Math.abs(off) < 2) || (b.stall > 3 && d < 3)) {
        pace = b.v
        arrive(p, b)
        return
      }
      // Aim at a point further along the line, which rounds the corners.
      if (len > 0) {
        const t = Math.min(len, Math.max(0, along) + 1.3 + b.v * 0.7 + Math.abs(off) * 1.5)
        ax = from.x + (ex * t - ez * b.lane) / len
        az = from.z + (ez * t + ex * b.lane) / len
      }
      pace = top
      if (flee && b.bend > 0.4) pace = Math.min(top, Math.sqrt(corner * corner + 7 * Math.max(0, d - reach)))
    }
    const waiting = over && !p.crossing
    const direct = Math.atan2(ax - b.x1, az - b.z1)
    // Make room for others.
    const fx = Math.sin(b.h1),
      fz = Math.cos(b.h1)
    let bias = 0,
      gap = 1
    for (let cx = b.cx - 1; cx <= b.cx + 1; cx++)
      for (let cz = b.cz - 1; cz <= b.cz + 1; cz++)
        for (let j = heads[cellOf(cx, cz)]; j >= 0; j = chain[j]) {
          const o = bodies[j]
          if (j === index || o.cx !== cx || o.cz !== cz) continue
          const dx = o.x1 - b.x1,
            dz = o.z1 - b.z1,
            q = dx * dx + dz * dz
          if (q > ROOM * ROOM) continue
          const l = Math.sqrt(q),
            f = dx * fx + dz * fz,
            r = dz * fx - dx * fz
          const down = people[j].mood === 'down'
          if (l < 0.7 && !down) room -= ((r / (Math.abs(r) + 0.12)) * (0.7 - l)) / 0.7
          if (f < -0.1) continue
          const wide = 1 - Math.abs(r) / 0.8
          if (wide <= 0) continue
          // Someone straight ahead is passed on the right, so two who meet do not mirror each other.
          bias += (r > 0.08 ? -1 : 1) * (1 - l / ROOM) * wide * 1.8
          if (down || Math.abs(r) > 0.4) continue
          const same = (o.vx1 * fx + o.vz1 * fz) / (b.v + 0.2)
          if (same > 0.3) gap = Math.min(gap, clamp((l - 0.55) / 0.7, Math.min(1, same * 0.8), 1))
          else gap = Math.min(gap, clamp((l - 0.4) / 0.8, 0.45, 1))
        }
    if (b.stall > 2.5) bias = 0
    // Standing at the kerb they face the road.
    want =
      waiting && pace === 0 ? Math.atan2(goal.x - from.x, goal.z - from.z) : direct - clamp(bias, -0.9, 0.9)
    room = clamp(room * 0.4, -0.22, 0.22)
    if (Math.abs(room) > 0.01) {
      const m = room > 0 ? 0.3 : -0.3
      if (shut(b, b.x1 - fz * m, b.z1 + fx * m)) room = 0
    }
    pace *= gap
    avoid(b, ax, az)
    if (over) return

    // Look ahead as far as it takes to stop. On clear ground every other step is enough.
    if (!b.wall && (steps + index) & 1) return
    const see = 0.45 + (b.v * b.v) / (flee ? 9 : 4)
    b.wall = shut(b, b.x1 + fx * see, b.z1 + fz * see) && !blocked(b.x1, b.z1)
    if (!b.wall) return
    room = 0
    want = Math.atan2(gx, gz)
    const k = Math.min(see, d)
    if (shut(b, b.x1 + (gx / d) * k, b.z1 + (gz / d) * k)) {
      pace = 0
      if (b.v < 0.1) giveUp(p, b)
    } else pace = Math.min(pace, 0.8)
  }
  let ground: (x: number, z: number) => number = () => 0
  /** Closed ground: walls and cordons, and the water for anyone on land. */
  const shut = (b: Body, x: number, z: number) => blocked(x, z) || (b.ground >= 1 && ground(x, z) < 1)

  /** Clip seconds per second. Steps are counted by the distance walked, so the feet stay put. */
  function tempo(p: Person, b: Body, clip: ClipName, speed: number) {
    if (falls(clip)) return 1
    if (!upright(clip)) return p.pace
    const metres = clip === 'run' ? b.run : clip === 'limp' ? b.limp : b.walk
    return metres > 0 ? speed / (metres * p.scale) : p.pace
  }
  function tick(p: Person, b: Body, index: number) {
    b.x0 = b.x1
    b.y0 = b.y1
    b.z0 = b.z1
    b.h0 = b.h1
    b.vx0 = b.vx1
    b.vz0 = b.vz1
    b.w0 = b.w1
    b.p0 = b.p1
    b.q0 = b.q1
    b.m0 = b.m1
    const down = p.mood === 'down'
    const flee = p.mood === 'flee'
    let rest = down
    let pose: ClipName = p.clip
    if (down) p.heat = Math.max(0.35, p.heat - STEP * 0.004)
    else {
      p.fear = Math.max(0, p.fear - STEP)
      if (flee && p.fear <= 0) {
        // Nobody takes cover in the middle of the road.
        p.mood = p.side === 'civilian' && rnd() < 0.4 && !(crossings && adrift(p, b) > 1.7) ? 'hide' : 'calm'
        forget(b)
      }
      if (p.mood === 'hide') {
        rest = true
        pose = 'crouch'
        if (p.fear <= 0 && rnd() < STEP * 0.05) p.mood = 'calm'
      } else if (p.mood === 'calm') {
        const d = p.duty
        rest =
          p.wait > 0 ||
          d === 'chat' ||
          d === 'stand' ||
          d === 'phone' ||
          d === 'lookout' ||
          d === 'guard' ||
          d === 'work'
        if (rest) {
          p.wait -= STEP
          pose =
            d === 'chat'
              ? 'talk'
              : d === 'phone' || d === 'lookout'
                ? 'phone'
                : d === 'work'
                  ? 'crouch'
                  : 'idle'
        }
      }
    }
    const pushed = b.kx !== 0 || b.kz !== 0
    let speed = 0
    if (!rest || pushed || b.v > 0 || b.side !== 0 || b.w1 !== 0 || b.vx1 !== 0 || b.vz1 !== 0) {
      want = b.h1
      pace = room = 0
      if (!rest) steer(p, b, index)
      if (b.stun > 0) ((b.stun -= STEP), (pace = 0))
      const err = angle(want - b.h1)
      // Turn first, then go.
      pace *= 1 - smooth(0.4, 1.9, Math.abs(err))
      const push = flee ? 4.5 : 1.8,
        brake = flee ? 5 : 2.2
      b.v = Math.max(0, b.v + clamp((pace - b.v) * 5, -brake, push) * STEP)
      if (b.v < 0.02 && pace === 0) b.v = 0
      b.side += clamp((room - b.side) * 4, -1, 1) * STEP
      if (Math.abs(b.side) < 0.004 && room === 0) b.side = 0
      const spin = flee ? 14 : 9
      const most = Math.min(flee ? 4 : 2.7, (flee ? 6 : 2) / Math.max(0.1, b.v))
      const turn = clamp(
        Math.sign(err) * Math.min(Math.abs(err) * 4, Math.sqrt(spin * Math.abs(err))),
        -most,
        most,
      )
      b.w1 += clamp(turn - b.w1, -spin * STEP, spin * STEP)
      if (Math.abs(b.w1) < 0.01 && Math.abs(err) < 0.004) b.w1 = 0
      if (pushed) {
        const k = Math.exp(-STEP * 4.5)
        b.kx *= k
        b.kz *= k
        if (Math.hypot(b.kx, b.kz) < 0.04) b.kx = b.kz = 0
      }
      b.h1 = b.h0 + ((b.w0 + b.w1) / 2) * STEP
      const fx = Math.sin(b.h1),
        fz = Math.cos(b.h1)
      b.vx1 = fx * b.v - fz * b.side + b.kx
      b.vz1 = fz * b.v + fx * b.side + b.kz
      const half = STEP / 2
      let x = b.x0 + (b.vx0 + b.vx1) * half,
        z = b.z0 + (b.vz0 + b.vz1) * half
      let y = ground(x, z)
      if ((blocked(x, z) || (y < 1 && b.ground >= 1)) && !blocked(b.x0, b.z0)) {
        // The look ahead should prevent this; a blast or a tight corner may still get here.
        b.vx0 = b.vz0 = b.vx1 = b.vz1 = 0
        b.v = b.side = b.kx = b.kz = 0
        x = b.x0
        z = b.z0
        y = b.ground
      }
      // Where there is traffic, a calm person does not stray off the pavement.
      // On a zebra they keep to the paint, unless going round a car.
      if (crossings && p.mood === 'calm' && !b.loose && !b.dodging && p.last !== p.node) {
        const a = walks.nodes[p.last],
          c = walks.nodes[p.node]
        const ex = c.x - a.x,
          ez = c.z - a.z,
          len = Math.hypot(ex, ez)
        const off = ((x - a.x) * ez - (z - a.z) * ex) / len,
          was = ((b.x0 - a.x) * ez - (b.z0 - a.z) * ex) / len
        const most = Math.max(b.zebra ? 1.35 : 1.5, Math.abs(was))
        if (Math.abs(off) > most) {
          const k = off - Math.sign(off) * most
          x -= (ez / len) * k
          z += (ex / len) * k
        }
      }
      let surface = walks.footing?.(x, z)
      // At a sharp corner the outer edge of a path can reach across the kerb.
      // Steer back to its centre, one step at a time. Never trap a walker who
      // is already avoiding a car or being pushed away from one.
      if (surface === 'lane' && p.mood === 'calm' && !b.dodging && !b.loose && !pushed && p.last !== p.node) {
        const a = walks.nodes[p.last],
          c = walks.nodes[p.node]
        const ex = c.x - a.x,
          ez = c.z - a.z
        const f = clamp(((x - a.x) * ex + (z - a.z) * ez) / Math.max(0.0001, ex * ex + ez * ez))
        const dx = a.x + ex * f - b.x0,
          dz = a.z + ez * f - b.z0
        const step = Math.min(1, Math.hypot(x - b.x0, z - b.z0) / Math.max(0.001, Math.hypot(dx, dz)))
        const tx = b.x0 + dx * step,
          tz = b.z0 + dz * step
        if (!blocked(tx, tz)) {
          x = tx
          z = tz
          surface = walks.footing?.(x, z)
        }
      }
      b.x1 = x
      b.z1 = z
      b.ground = walks.footHeight?.(x, z, surface) ?? y
      // Turning on the spot takes small steps too.
      speed = Math.hypot(b.vx1, b.vz1) + (down ? 0 : Math.max(0, Math.abs(b.w1) - 0.3) * 0.2)
    }
    b.bumped = !down && keepOut(b.x1, b.z1)
    if (b.bumped) {
      b.x1 = qx
      b.z1 = qz
      b.vx1 = b.vz1 = 0
    }
    const level = Math.max(0, b.ground)
    b.y1 = Math.abs(level - b.y0) < 0.0005 ? level : b.y0 + (level - b.y0) * (1 - Math.exp(-STEP * 10))

    if (!down) {
      b.moving = b.moving ? speed > 0.06 : speed > 0.14
      b.fast = b.fast ? b.v > 1.7 : b.v > 2.3
      if (b.moving) p.clip = p.hp < 6 ? 'limp' : b.fast ? 'run' : 'walk'
      else if (rest) p.clip = pose
      else if (pace < 0.2) p.clip = 'idle'
    }
    if (p.clip !== p.shown && (b.m1 === 0 || falls(p.clip))) {
      p.old = p.shown
      b.q0 = b.p0
      b.m0 = 1
      p.shown = p.clip
      if (p.phase !== b.op) b.p0 = p.phase
    }
    b.op = p.phase
    b.p1 = b.p0 + tempo(p, b, p.shown, speed) * STEP
    if (b.m0 > 0) {
      b.q1 = b.q0 + tempo(p, b, p.old, speed) * STEP
      b.m1 = Math.max(0, b.m0 - STEP / FADE)
      if (b.m1 < 1e-6) b.m1 = 0
    }
  }
  /** How far someone is from the line they are walking */
  function adrift(p: Person, b: Body) {
    const a = walks.nodes[p.last],
      c = walks.nodes[p.node]
    if (!a || !c) return 0
    const ex = c.x - a.x,
      ez = c.z - a.z,
      t = clamp(((b.x1 - a.x) * ex + (b.z1 - a.z) * ez) / (ex * ex + ez * ez || 1))
    return Math.hypot(b.x1 - a.x - ex * t, b.z1 - a.z - ez * t)
  }
  function advance(dt: number, height: (x: number, z: number) => number) {
    ground = height
    look()
    for (let i = 0; i < people.length; i++) {
      const p = people[i],
        b = bodies[i]
      // Someone else may have placed or turned this person.
      if (p.x !== b.ox || p.z !== b.oz) {
        b.x0 = b.x1 = p.x
        b.z0 = b.z1 = p.z
        b.ground = walks.footHeight?.(p.x, p.z) ?? height(p.x, p.z)
      }
      if (p.heading !== b.oh) b.h0 = b.h1 = p.heading
      if (p.phase !== b.op && p.clip === p.shown) b.p0 = b.p1 = p.phase
      if (!b.ready) {
        b.ready = true
        b.ground = walks.footHeight?.(p.x, p.z) ?? height(p.x, p.z)
        b.y0 = b.y1 = Math.max(0, b.ground)
      }
    }
    late += Math.min(dt, 1)
    while (late > STEP - 1e-9) {
      late = Math.max(0, late - STEP)
      steps++
      if (chain.length < people.length) chain = new Int32Array(people.length * 2)
      heads.fill(-1)
      for (let i = 0; i < people.length; i++) {
        if (people[i].hidden) continue
        const b = bodies[i],
          k = cellOf((b.cx = Math.floor(b.x1 / ROOM)), (b.cz = Math.floor(b.z1 / ROOM)))
        chain[i] = heads[k]
        heads[k] = i
      }
      for (let i = 0; i < people.length; i++) tick(people[i], bodies[i], i)
    }
    // Between two steps the speed changes evenly, so the path is a curve without kinks.
    const f = late / STEP,
      bent = (late * late) / (2 * STEP)
    for (let i = 0; i < people.length; i++) {
      const p = people[i],
        b = bodies[i]
      if (b.bumped) {
        p.x = b.ox = b.x0 + (b.x1 - b.x0) * f
        p.z = b.oz = b.z0 + (b.z1 - b.z0) * f
      } else {
        p.x = b.ox = b.x0 + b.vx0 * late + (b.vx1 - b.vx0) * bent
        p.z = b.oz = b.z0 + b.vz0 * late + (b.vz1 - b.vz0) * bent
      }
      // The picture is a step behind, and a car may have moved since.
      if (p.mood !== 'down' && !p.hidden && keepOut(p.x, p.z, SKIN - 0.1)) {
        p.x = b.ox = qx
        p.z = b.oz = qz
      }
      p.y = b.y0 + (b.y1 - b.y0) * f
      p.crossingTo = p.crossing ? walks.nodes[p.node] : undefined
      p.heading = b.oh = b.h0 + b.w0 * late + (b.w1 - b.w0) * bent
      p.at = b.p0 + (b.p1 - b.p0) * f
      // A phase set by someone else waits here until its clip starts.
      if (p.clip === p.shown || p.phase === b.op) p.phase = b.op = p.at
      p.oldAt = b.q0 + (b.q1 - b.q0) * f
      p.mix = b.m0 + (b.m1 - b.m0) * f
    }
  }
  function scare(x: number, z: number, radius: number, seconds = 24) {
    for (const p of people) {
      if (p.mood === 'down') continue
      const d = Math.hypot(p.x - x, p.z - z)
      if (d > radius) continue
      p.fx = x
      p.fz = z
      if (p.mood !== 'flee') {
        const to = nearestNext(p)
        if (to !== p.node) ((p.last = p.node), (p.node = to))
        forget(bodies[p.id])
      }
      p.mood = 'flee'
      p.crossing = false
      p.kerb = 0
      bodies[p.id].loose = true
      p.fear = Math.max(p.fear, seconds * (0.7 + rnd() * 0.6))
    }
  }
  function nearestNext(p: Person) {
    const a = Math.hypot((walks.nodes[p.node]?.x ?? 0) - p.fx, (walks.nodes[p.node]?.z ?? 0) - p.fz)
    const b = Math.hypot((walks.nodes[p.last]?.x ?? 0) - p.fx, (walks.nodes[p.last]?.z ?? 0) - p.fz)
    return a >= b ? p.node : p.last
  }
  /** Apply a blast. Returns everyone hurt, so the caller can score and show it. */
  function hurt(x: number, z: number, damage: number, radius: number) {
    const hit: { person: Person; killed: boolean }[] = []
    for (const p of people) {
      if (p.mood === 'down') continue
      const d = Math.hypot(p.x - x, p.z - z)
      if (d > radius) continue
      p.hp -= damage * (1 - (d / radius) ** 1.4)
      const near = 1 - d / radius
      const body = bodies[p.id]
      const ax = d > 0.05 ? (p.x - x) / d : -Math.sin(p.heading),
        az = d > 0.05 ? (p.z - z) / d : -Math.cos(p.heading)
      if (p.hp > 0) shove(body, ax * (0.6 + 2 * near), az * (0.6 + 2 * near), 0.25 + 0.35 * near)
      if (p.hp >= 9.5) continue
      p.wound = clamp(1 - p.hp / 10)
      const killed = p.hp <= 0
      if (killed) {
        const facing = Math.sin(p.heading) * (x - p.x) + Math.cos(p.heading) * (z - p.z)
        p.mood = 'down'
        p.crossing = false
        p.clip = facing > 0 ? 'fallBack' : 'fallFront'
        p.phase = 0
        p.pace = 1
        // Whatever speed they had goes into the slide.
        const v = body.v * 0.5
        body.v = body.side = 0
        shove(
          body,
          ax * (1 + 2 * near) + Math.sin(p.heading) * v,
          az * (1 + 2 * near) + Math.cos(p.heading) * v,
          0,
        )
      }
      hit.push({ person: p, killed })
    }
    return hit
  }
  const count = (x: number, z: number, radius: number, side: Side = 'civilian') => {
    let n = 0
    for (const p of people)
      if (p.side === side && p.mood !== 'down' && !p.hidden && Math.hypot(p.x - x, p.z - z) < radius) n++
    return n
  }
  return { people, add, place, advance, scare, hurt, count, route, nearest, mind, still, column }
}
export type Townsfolk = ReturnType<typeof makeTownsfolk>
