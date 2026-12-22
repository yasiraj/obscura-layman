/** Behaviour for everyone on foot. Rendering lives in crowd.ts. */
import type { Actor, ClipName } from './crowd.ts'
import type { Paths, Side } from './contract.ts'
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
  const linked = walks.nodes.map((_, i) => i).filter((i) => walks.links[i]?.length)
  function add(side: Side, duty: Duty, model: number, at?: { x: number; z: number }, route: number[] = []) {
    const node = route[0] ?? (at ? nearest(at.x, at.z) : linked[Math.floor(rnd() * linked.length)])
    const next = walks.links[node]?.length
      ? walks.links[node][Math.floor(rnd() * walks.links[node].length)]
      : node
    const a = walks.nodes[node],
      b = walks.nodes[next]
    const f = at || route.length ? 0 : rnd()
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
      if (p.mood !== 'flee' && !p.route.length && rnd() < 0.13) p.wait = 2 + rnd() * 8
    }
    p.last = here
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
    if (tries % 2 && p.last !== p.node) {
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

  // What steer() wants: a heading, a speed and a sidestep.
  let want = 0,
    pace = 0,
    room = 0
  function steer(p: Person, b: Body, index: number) {
    const flee = p.mood === 'flee'
    want = b.h1
    pace = room = 0
    if (!walks.nodes[p.node]) return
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
    if (d < b.best - 0.05) ((b.best = d), (b.stall = 0))
    else b.stall += STEP
    if (d < reach || (len > 0 && along > len - 0.2 && Math.abs(off) < 2) || (b.stall > 3 && d < 3)) {
      pace = b.v
      arrive(p, b)
      return
    }
    // Aim at a point further along the line, which rounds the corners.
    let ax = goal.x,
      az = goal.z
    if (len > 0) {
      const t = Math.min(len, Math.max(0, along) + 1.3 + b.v * 0.7 + Math.abs(off) * 1.5)
      ax = from.x + (ex * t - ez * b.lane) / len
      az = from.z + (ez * t + ex * b.lane) / len
    }
    const direct = Math.atan2(ax - b.x1, az - b.z1)
    pace = top
    if (flee && b.bend > 0.4) pace = Math.min(top, Math.sqrt(corner * corner + 7 * Math.max(0, d - reach)))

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
    want = direct - clamp(bias, -0.9, 0.9)
    room = clamp(room * 0.4, -0.22, 0.22)
    if (Math.abs(room) > 0.01) {
      const m = room > 0 ? 0.3 : -0.3
      if (shut(b, b.x1 - fz * m, b.z1 + fx * m)) room = 0
    }
    pace *= gap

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
        p.mood = p.side === 'civilian' && rnd() < 0.4 ? 'hide' : 'calm'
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
      b.x1 = x
      b.z1 = z
      b.ground = y
      // Turning on the spot takes small steps too.
      speed = Math.hypot(b.vx1, b.vz1) + (down ? 0 : Math.max(0, Math.abs(b.w1) - 0.3) * 0.2)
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
  function advance(dt: number, height: (x: number, z: number) => number) {
    ground = height
    for (let i = 0; i < people.length; i++) {
      const p = people[i],
        b = bodies[i]
      // Someone else may have placed or turned this person.
      if (p.x !== b.ox || p.z !== b.oz) {
        b.x0 = b.x1 = p.x
        b.z0 = b.z1 = p.z
        b.ground = height(p.x, p.z)
      }
      if (p.heading !== b.oh) b.h0 = b.h1 = p.heading
      if (p.phase !== b.op && p.clip === p.shown) b.p0 = b.p1 = p.phase
      if (!b.ready) {
        b.ready = true
        b.ground = height(p.x, p.z)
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
      p.x = b.ox = b.x0 + b.vx0 * late + (b.vx1 - b.vx0) * bent
      p.z = b.oz = b.z0 + b.vz0 * late + (b.vz1 - b.vz0) * bent
      p.y = b.y0 + (b.y1 - b.y0) * f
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
  return { people, add, advance, scare, hurt, count, route, nearest }
}
export type Townsfolk = ReturnType<typeof makeTownsfolk>
