/** Kite 6. The airframe, the trial clock and records advance only with simulation time. */
import { angle, clamp } from '../util'
import type { ObstacleTest } from '../metro/lowFlight'
import type { Course, Gate, Waypoint } from './courses'
import { recorder, type TrialRecord } from './trialLog'

export type Stick = {
  thrust: number
  strafe: number
  climb: number
  turn: number
  boost: boolean
  brake: boolean
  yaw: number
  tilt: number
}
export type Airspace = {
  extent: number
  obstacle?: ObstacleTest
  height(x: number, z: number): number
  roof(x: number, z: number): number
}
export const neutral: Stick = {
  thrust: 0,
  strafe: 0,
  climb: 0,
  turn: 0,
  yaw: 0,
  tilt: 0,
  boost: false,
  brake: false,
}
export const direction = (p: Waypoint, q: Waypoint) => Math.atan2(q.x - p.x, p.z - q.z)
export const distance = (p: Waypoint, q: Waypoint) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)
type Phase = 'roam' | 'ready' | 'countdown' | 'racing' | 'finish'
const radians = Math.PI / 180
const ceiling = 650
const strut = 2.55
const arms = [strut, 0, 1.8, 1.8, 0, strut, -1.8, 1.8, -strut, 0, -1.8, -1.8, 0, -strut, 1.8, -1.8]
/** Check the centre and rotor tips. Avoid beams and rooftops even on a low sideways pass. */
export function clearance(world: Airspace, x: number, z: number) {
  let h = Math.max(0, world.height(x, z)) + 6
  h = Math.max(h, world.roof(x, z) + 2)
  for (let i = 0; i < arms.length; i += 2) {
    const a = x + arms[i],
      b = z + arms[i + 1]
    h = Math.max(h, world.roof(a, b) + 2, world.height(a, b) + 3)
  }
  return h
}
/** Intersect the movement segment with the gate plane, including a small tolerance
 * at each face. A crossing is valid in either direction, in course order. */
export function passes(a: Waypoint, b: Waypoint, g: Gate) {
  const u = (a.x - g.x) * g.fx + (a.z - g.z) * g.fz
  const v = (b.x - g.x) * g.fx + (b.z - g.z) * g.fz
  if (Math.min(u, v) > 0.65 || Math.max(u, v) < -0.65) return false
  const f = Math.abs(v - u) < 1e-7 ? 1 : clamp(u / (u - v))
  const x = a.x + (b.x - a.x) * f - g.x,
    y = a.y + (b.y - a.y) * f - g.y,
    z = a.z + (b.z - a.z) * f - g.z
  const lateral = x * g.fz - z * g.fx
  return lateral * lateral + y * y <= g.radius * g.radius
}
export function makePilot(world: Airspace, course: Course) {
  const state = {
    phase: 'roam' as Phase,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    headingRate: 0,
    speed: 0,
    tilt: 0,
    assist: false,
    gate: 0,
    splits: [] as number[],
    elapsed: 0,
    penalty: 0,
    recoveries: 0,
    countdown: 0,
    splitTime: 0,
    obstacle: 0,
    bounds: 0,
    throttle: 0.48,
  }
  const s = state
  const start = course.start
  const next = () => course.gates[s.gate]
  const time = () => s.elapsed + s.penalty
  let handYaw = 0
  let record = recorder()
  let result: TrialRecord | undefined
  const stop = () => {
    s.vx = s.vy = s.vz = s.speed = s.headingRate = s.pitch = s.roll = 0
    s.throttle = 0.48
  }
  const occupied = (x: number, y: number, z: number) => !!world.obstacle?.(x, y, z, strut, 1.45)
  const place = (p: Waypoint, yaw: number) => {
    const edge = world.extent / 2 - 12
    s.x = clamp(p.x, -edge, edge)
    s.z = clamp(p.z, -edge, edge)
    const floor = clearance(world, s.x, s.z) + 0.35
    s.y = clamp(p.y, floor, Math.max(ceiling, floor))
    while (s.y < ceiling && occupied(s.x, s.y, s.z)) s.y = Math.min(ceiling, s.y + 1)
    handYaw = 0
    s.yaw = yaw
    s.tilt = s.obstacle = s.bounds = 0
    stop()
  }
  const reset = () => {
    s.elapsed = s.countdown = s.penalty = s.recoveries = s.gate = s.splitTime = 0
    s.splits = []
    s.assist = false
    record = recorder()
    result = undefined
  }
  function roam(p: Waypoint, yaw: number) {
    reset()
    place(p, yaw)
    s.phase = 'roam'
  }
  function prepare() {
    reset()
    place(start, direction(start, next()))
    s.phase = 'ready'
    s.assist = true
  }
  function begin() {
    if (s.phase !== 'ready') prepare()
    s.phase = 'countdown'
    s.countdown = 3
    record.sample(0, s, true)
  }
  function recover() {
    if (s.phase !== 'racing') return
    const point = s.gate === 0 ? start : course.gates[s.gate - 1]
    record.sample(time(), s, true)
    place(point, direction(point, next()))
    s.recoveries++
    s.penalty += 3
    s.splitTime = 0
    record.sample(time(), s, true)
  }
  const before: Waypoint = { x: 0, y: 0, z: 0 }
  const edge = world.extent / 2 - 12
  function move(h: number, c: Stick, lookAt?: Waypoint) {
    const d = lookAt ? angle(direction(s, lookAt) - s.yaw) : 0
    const steer = s.assist && lookAt ? clamp(d * 5.1, -2.65, 2.65) : c.turn * 2.15
    s.headingRate += (steer - s.headingRate) * (1 - Math.exp(-h * 12))
    s.yaw = angle(s.yaw + s.headingRate * h)
    const sn = Math.sin(s.yaw),
      cs = Math.cos(s.yaw)
    const norm = Math.max(1, Math.hypot(c.strafe, c.thrust))
    const maxSpeed = c.brake ? 0 : (c.boost ? 38 : 23) / norm
    const wantedX = maxSpeed * (sn * c.thrust + cs * c.strafe * 0.83)
    const wantedZ = maxSpeed * (-cs * c.thrust + sn * c.strafe * 0.83)
    const vx = wantedX - s.vx,
      vz = wantedZ - s.vz
    // Speed controller with a fixed acceleration budget. Horizontal
    // thrust is shared between strafing, braking and forward acceleration.
    const response = c.brake ? 8 : 3.7
    const accel = c.brake ? 20 : !c.strafe && !c.thrust ? 13 : c.boost ? 15 : 11
    const force = Math.min(response, accel / Math.max(0.01, Math.hypot(vx, vz)))
    const ax = vx * force,
      az = vz * force
    const up = (c.brake ? 0 : c.climb) * (c.boost ? 16 : 11)
    const ay = clamp((up - s.vy) * 5.1, -15, 15)
    s.vx += ax * h
    s.vz += az * h
    s.vy += ay * h
    const blend = 1 - Math.exp(-h * 6)
    s.pitch += (-Math.atan2(ax * sn - az * cs, 19) - s.pitch) * blend
    s.roll += (-Math.atan2(ax * cs + az * sn, 19) - s.roll) * blend
    s.throttle +=
      (0.47 +
        (0.23 * Math.hypot(s.vx, s.vz)) / 38 +
        (0.2 * Math.hypot(ax, az)) / 20 +
        (0.11 * ay) / 15 -
        s.throttle) *
      blend
    const x = clamp(s.x + s.vx * h, -edge, edge),
      z = clamp(s.z + s.vz * h, -edge, edge)
    if (Math.abs(x) === edge || Math.abs(z) === edge) {
      s.bounds = 1.4
      if (Math.abs(x) === edge) s.vx = 0
      if (Math.abs(z) === edge) s.vz = 0
    }
    const floor = clearance(world, x, z)
    if (floor > s.y + 0.28 || occupied(x, s.y, z)) {
      // Slide along a wall instead of climbing through it or snapping to its roof.
      const allowX = clearance(world, x, s.z) <= s.y + 0.28 && !occupied(x, s.y, s.z)
      const allowZ = clearance(world, s.x, z) <= s.y + 0.28 && !occupied(s.x, s.y, z)
      if (allowX && (!allowZ || Math.abs(s.vx) > Math.abs(s.vz))) {
        s.x = x
        s.vz = 0
      } else if (allowZ) {
        s.z = z
        s.vx = 0
      } else s.vx = s.vz = 0
      s.obstacle = 0.7
    } else {
      s.x = x
      s.z = z
    }
    const base = s.obstacle > 0 ? clearance(world, s.x, s.z) : floor
    const y = clamp(s.y + s.vy * h, base, Math.max(base, ceiling))
    if (y !== s.y && occupied(s.x, y, s.z)) {
      s.vy = 0
      s.obstacle = 0.7
    } else s.y = y
    if (s.y <= base && s.vy < 0) {
      s.vy = 0
      if (c.climb < 0) s.obstacle = 0.55
    }
    if (s.y >= ceiling && s.vy > 0) {
      s.vy = 0
      s.bounds = 0.9
    }
    s.speed = Math.hypot(s.vx, s.vz, s.vy)
  }
  function advance(dt: number, c: Stick, landmark?: Waypoint) {
    if (s.phase === 'ready' || s.phase === 'finish' || !(dt > 0)) return
    if (s.phase === 'countdown') {
      if (dt + 1e-8 < s.countdown) {
        s.countdown -= dt
        return
      }
      dt = Math.max(0, dt - s.countdown)
      s.countdown = 0
      s.phase = 'racing'
    }
    // A hand resting on the mouse can jitter by a pixel. Give the pilot
    // heading control on a purposeful sweep, including slow continuous input.
    handYaw = s.assist ? handYaw * Math.exp(-dt * 7) + c.yaw : 0
    if (c.turn || Math.abs(handYaw) > 0.013) s.assist = false
    if (!s.assist) s.yaw = angle(s.yaw + (handYaw || c.yaw))
    s.tilt = clamp(s.tilt + c.tilt, -52 * radians, 55 * radians)
    const n = Math.max(1, Math.ceil(dt * 120 - 1e-5)),
      h = dt / n
    for (let i = 0; i < n; i++) {
      s.obstacle = Math.max(0, s.obstacle - h)
      s.bounds = Math.max(0, s.bounds - h)
      s.splitTime = Math.max(0, s.splitTime - h)
      before.x = s.x
      before.y = s.y
      before.z = s.z
      const race = s.phase === 'racing'
      move(h, c, race ? next() : landmark)
      if (!race) continue
      s.elapsed += h
      const crossed = passes(before, s, next())
      record.sample(time(), s, crossed)
      if (crossed) {
        s.splits.push(time())
        s.splitTime = 2.6
        if (++s.gate === course.gates.length) {
          result = { time: time(), splits: s.splits.slice(), resets: s.recoveries, track: record.track }
          s.phase = 'finish'
          stop()
          break
        }
      }
    }
  }
  function follow() {
    handYaw = 0
    s.assist = !s.assist
    s.tilt = 0
  }
  return {
    state,
    course,
    next,
    time,
    roam,
    prepare,
    begin,
    recover,
    advance,
    follow,
    get result() {
      return result
    },
  }
}
export type Pilot = ReturnType<typeof makePilot>
