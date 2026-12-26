/** The pilot in the front seat. Flies ingress, attack runs, the fight and the way home. No rendering. */
import * as T from 'three'
import { chase, groundAhead, type Aircraft, type Stick } from './flight.ts'
import { angle, clamp, lerp, smooth } from './util.ts'

export type Phase = 'ingress' | 'position' | 'run' | 'fight' | 'egress'
export type Orders = {
  /** Where the mission is */
  stage: string
  /** What the pilot should set up an attack on, if anything is left */
  target: { id: string; name: string; position: T.Vector3 } | null
  /** Live enemy aircraft */
  bandits: { position: T.Vector3; velocity: T.Vector3 }[]
  /** Enemy missiles still guiding on us */
  missiles: T.Vector3[]
  /** A bomb of ours is on its way down, so there is no need to go closer */
  released?: boolean
}
export type Ground = {
  height(x: number, z: number): number
  approach: { x: number; y: number; z: number }[]
  masts: { x: number; z: number; r: number; top: number }[]
}

const HOME = 13600
/** Height over ground or water that keeps under the radar on every difficulty */
const LOW = 44
/** Distance of the point an attack run starts from */
const RUN = 3600

/** Position on the route at a given z. The route runs towards smaller z. */
export function onRoute(route: Ground['approach'], z: number, out: T.Vector3) {
  if (z >= route[0].z) return out.set(route[0].x, route[0].y, z)
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1],
      b = route[i]
    if (z >= b.z) {
      const k = (a.z - z) / (a.z - b.z || 1)
      return out.set(lerp(a.x, b.x, k), lerp(a.y, b.y, k), z)
    }
  }
  const end = route[route.length - 1]
  return out.set(end.x, end.y, z)
}

/** Highest ground on the straight line between two places. */
export function ridge(height: Ground['height'], x: number, z: number, tx: number, tz: number) {
  let top = 0
  const n = Math.max(1, Math.ceil(Math.hypot(tx - x, tz - z) / 120))
  for (let i = 0; i <= n; i++) top = Math.max(top, height(lerp(x, tx, i / n), lerp(z, tz, i / n)))
  return top
}

/** The bearing from a target with the lowest ground to run in over. `from` breaks ties. */
export function openBearing(height: Ground['height'], at: T.Vector3, from: number) {
  let best = from,
    least = Infinity
  for (let k = 0; k < 16; k++) {
    const b = from + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * (Math.PI / 8)
    const x = Math.sin(b),
      z = -Math.cos(b)
    const top = ridge(height, at.x, at.z, at.x + x * RUN, at.z + z * RUN)
    let cost = Math.max(0, top - at.y - 120) + Math.abs(angle(b - from)) * 45
    // A bomb comes down steeply over the last few hundred metres; a cliff there takes it first.
    for (let d = 60; d <= 700; d += 40)
      cost += Math.max(0, height(at.x + x * d, at.z + z * d) - at.y - d * 0.35) * 4
    if (cost < least) ((least = cost), (best = b))
  }
  return best
}

export function makePilot(site: Ground, canyon: boolean) {
  const goal = new T.Vector3(),
    point = new T.Vector3(),
    nose = new T.Vector3()
  const stick: Stick = { pitch: 0, roll: 0, yaw: 0, throttle: 0, boost: false, brake: false }
  const s = {
    phase: 'ingress' as Phase,
    /** The attack the pilot is set up on */
    target: '',
    bearing: 0,
    floor: 0,
    defending: 0,
    side: 1,
    passes: 0,
    clock: 0,
  }
  /** Masts stand alone on open water or ridges: lean round any that are dead ahead. */
  function dodge(jet: Aircraft) {
    nose.copy(jet.velocity).setY(0).normalize()
    for (const m of site.masts) {
      if (jet.position.y > m.top + 30) continue
      const x = m.x - jet.position.x,
        z = m.z - jet.position.z
      const ahead = x * nose.x + z * nose.z
      if (ahead < 0 || ahead > 800) continue
      const off = x * -nose.z + z * nose.x
      const clear = m.r + 62
      if (Math.abs(off) > clear) continue
      const away = off > 0 ? -1 : 1
      const push = (clear - Math.abs(off) + 50) * away * 1.6
      goal.x = jet.position.x + nose.x * ahead - nose.z * push
      goal.z = jet.position.z + nose.z * ahead + nose.x * push
      return
    }
  }
  /** Point the jet at `goal`, never below `clear` metres over the ground ahead. */
  function steer(jet: Aircraft, clear: number, speed: number, boost: boolean, turning: boolean) {
    dodge(jet)
    point.copy(goal).sub(jet.position).normalize()
    const land = groundAhead(site.height, jet.position, jet.velocity, canyon ? point : undefined)
    s.floor += (land - s.floor) * (1 - Math.exp(-s.clock * (land > s.floor ? 9 : 1.6)))
    chase(jet, goal, s.floor + clear, stick, turning)
    stick.throttle = clamp((speed - jet.speed) / 30, -1, 1)
    stick.boost = boost
    stick.brake = jet.speed > speed + 40 && jet.throttle < 0.3
    return stick
  }
  function defend(jet: Aircraft, orders: Orders, dt: number) {
    s.defending = Math.max(0, s.defending - dt)
    const near = orders.missiles.find((m) => m.distanceTo(jet.position) < 2600)
    if (near && s.defending <= 0) {
      s.defending = 2.6
      const bearing = angle(
        Math.atan2(near.x - jet.position.x, -(near.z - jet.position.z)) -
          Math.atan2(jet.velocity.x, -jet.velocity.z),
      )
      s.side = bearing > 0 ? -1 : 1
    }
    return s.defending > 0
  }
  /** Bends the goal across the flight path while a missile is coming. */
  function jink(jet: Aircraft) {
    nose.copy(jet.velocity).setY(0).normalize()
    const across = 900 * s.side
    goal.x += -nose.z * across
    goal.z += nose.x * across
  }
  function fly(jet: Aircraft, orders: Orders, dt: number): Stick {
    s.clock = dt
    const p = jet.position
    const st = orders.stage
    const defending = defend(jet, orders, dt)
    if (st === 'egress' || st === 'won') {
      s.phase = 'egress'
      const z = Math.min(HOME + 600, p.z + 2200)
      goal.set(lerp(p.x, 0, 0.4), 0, z)
      goal.y = ahead(jet, 6) + LOW + 12
      if (defending) jink(jet)
      return steer(jet, 28, 340, jet.fuel > 0.3, false)
    }
    if (orders.bandits.length) {
      s.phase = 'fight'
      let near = orders.bandits[0]
      for (const b of orders.bandits) if (b.position.distanceTo(p) < near.position.distanceTo(p)) near = b
      const d = near.position.distanceTo(p)
      nose.set(0, 0, -1).applyQuaternion(jet.attitude)
      const mine = point.copy(near.position).sub(p).normalize().angleTo(nose)
      if (Math.hypot(p.x, p.z) > 5200) goal.set(0, 700, 0)
      else if (d < 1500 && mine > 1.7) {
        // It is on our tail: turn across it.
        s.side = Math.sin((p.x + p.z) * 0.001) > 0 ? 1 : -1
        goal.copy(p).addScaledVector(nose, 500)
        jink(jet)
      } else goal.copy(near.position).addScaledVector(near.velocity, clamp(d / 700, 0, 2))
      if (defending && d >= 1500) jink(jet)
      // The sight can look up at them, so the jet stays down where the radars lose it.
      goal.y = ahead(jet, 5) + LOW + 20
      return steer(jet, 34, 250, false, false)
    }
    // The way in follows the route until the targets are near.
    const inside = p.z < (canyon ? 900 : 4600)
    if (!inside && s.phase === 'ingress') {
      onRoute(site.approach, p.z - clamp(jet.speed * 1.5, 250, 500), goal)
      if (!canyon) goal.y = Math.min(goal.y, Math.max(0, site.height(goal.x, goal.z)) + LOW)
      if (defending && !canyon) jink(jet)
      return steer(jet, canyon ? 16 : 28, canyon ? 225 : 265, false, canyon)
    }
    const t = orders.target
    if (!t) {
      // Nothing left to attack yet: hold over the site.
      const a = Math.atan2(p.x, -p.z) + 0.6
      goal.set(Math.sin(a) * 2200, 0, -Math.cos(a) * 2200)
      goal.y = ahead(jet, 6) + LOW + 20
      if (defending) jink(jet)
      return steer(jet, 34, 240, false, false)
    }
    const d = Math.hypot(t.position.x - p.x, t.position.z - p.z)
    if (t.id !== s.target) {
      const first = s.target === ''
      s.target = t.id
      s.bearing = openBearing(site.height, t.position, Math.atan2(p.x - t.position.x, -(p.z - t.position.z)))
      s.phase = d > RUN * 0.6 && (first || closing(jet, t.position) > 0.8) ? 'run' : 'position'
    }
    if (s.phase === 'ingress') s.phase = 'run'
    if (s.phase === 'egress' || s.phase === 'fight') s.phase = 'position'
    const gone = orders.released && d < 2200
    if (s.phase === 'run' && (gone || d < 1100 || (d < 1800 && closing(jet, t.position) < 0.2))) {
      // Bomb away, or past the release point: get out, then come round again.
      s.phase = 'position'
      s.passes++
      // With the bomb gone and room to turn, go back the way we came and stay clear of the guns.
      const out =
        gone && d > 1100
          ? Math.atan2(p.x - t.position.x, -(p.z - t.position.z))
          : Math.atan2(jet.velocity.x, -jet.velocity.z)
      s.bearing = openBearing(site.height, t.position, out)
    }
    if (s.phase === 'position') {
      goal.set(t.position.x + Math.sin(s.bearing) * RUN, 0, t.position.z - Math.cos(s.bearing) * RUN)
      const from = Math.hypot(goal.x - p.x, goal.z - p.z)
      if (from < 900 || (d > RUN * 0.85 && closing(jet, t.position) > 0.75)) s.phase = 'run'
    }
    if (s.phase === 'run') goal.set(t.position.x, 0, t.position.z)
    // Under the radar until close, then up to release height: the pop-up.
    const up = s.phase === 'run' ? 1 - smooth(2900, 3700, d) : 0
    const floor = ahead(jet, 5)
    goal.y = lerp(floor + LOW + 10, Math.max(t.position.y + 360, floor + 170), up)
    // Between passes, get back under the radar and the guns: dive for it, not a long glide to a far point.
    if (up === 0 && p.y > goal.y)
      goal.y = p.y + (goal.y - p.y) * Math.max(1, Math.hypot(goal.x - p.x, goal.z - p.z) / 900)
    // A far goal keeps the climb gentle and the run straight.
    if (up > 0 && d > 1500 && goal.y > p.y) goal.y = p.y + (goal.y - p.y) * clamp(d / 1500, 1, 2.4)
    if (defending) jink(jet)
    return steer(jet, up > 0.5 ? 110 : 30, 235, false, false)
  }
  /** Highest ground on the flight path for the next few seconds */
  function ahead(jet: Aircraft, seconds: number) {
    const p = jet.position
    return ridge(site.height, p.x, p.z, p.x + jet.velocity.x * seconds, p.z + jet.velocity.z * seconds)
  }
  /** Cosine between the flight path and the line to a point, on the map */
  function closing(jet: Aircraft, at: T.Vector3) {
    const x = at.x - jet.position.x,
      z = at.z - jet.position.z
    const v = Math.hypot(jet.velocity.x, jet.velocity.z)
    return (x * jet.velocity.x + z * jet.velocity.z) / (Math.hypot(x, z) * v || 1)
  }
  return { state: s, fly, stick }
}
export type Pilot = ReturnType<typeof makePilot>
