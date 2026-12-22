/** Arcade flight: forgiving, but with energy, load factor and stall. */
import * as T from 'three'
import { angle, clamp, lerp, smooth } from './util.ts'

export type Stick = {
  pitch: number
  roll: number
  yaw: number
  throttle: number
  boost: boolean
  brake: boolean
}
export type Aircraft = {
  position: T.Vector3
  attitude: T.Quaternion
  velocity: T.Vector3
  speed: number
  throttle: number
  boost: number
  g: number
  fuel: number
  rates: T.Vector3
}
export const airspeed = { stall: 72, corner: 215, cruise: 265, max: 345, boost: 455 }
const X = new T.Vector3(1, 0, 0),
  Y = new T.Vector3(0, 1, 0),
  Z = new T.Vector3(0, 0, 1)
const forward = new T.Vector3(),
  up = new T.Vector3(),
  right = new T.Vector3(),
  level = new T.Vector3(),
  spin = new T.Quaternion()

export function makeAircraft(position: T.Vector3, heading: number, speed = airspeed.cruise): Aircraft {
  const attitude = new T.Quaternion().setFromAxisAngle(Y, -heading)
  return {
    position: position.clone(),
    attitude,
    velocity: new T.Vector3(0, 0, -speed).applyQuaternion(attitude),
    speed,
    throttle: 0.7,
    boost: 0,
    g: 1,
    fuel: 1,
    rates: new T.Vector3(),
  }
}
export function fly(a: Aircraft, s: Stick, dt: number, assist = 0.6) {
  a.throttle = clamp(a.throttle + s.throttle * dt * 0.55)
  const lit = s.boost && a.fuel > 0.02
  a.boost = lerp(a.boost, lit ? 1 : 0, 1 - Math.exp(-dt * 4))
  a.fuel = clamp(a.fuel - dt * (0.00055 + a.throttle * 0.00075 + a.boost * 0.0042))
  forward.set(0, 0, -1).applyQuaternion(a.attitude)
  up.set(0, 1, 0).applyQuaternion(a.attitude)
  right.set(1, 0, 0).applyQuaternion(a.attitude)
  // Control authority peaks near corner speed and fades close to the stall.
  const q = clamp((a.speed - airspeed.stall * 0.6) / (airspeed.corner - airspeed.stall * 0.6), 0.12, 1)
  const heavy = a.speed > airspeed.corner ? airspeed.corner / a.speed : 1
  const pitch = s.pitch * (s.pitch > 0 ? 1.05 : 0.55) * q * heavy
  const roll = s.roll * 2.9 * q
  const yaw = s.yaw * 0.26 * q
  const ease = 1 - Math.exp(-dt * 6.5)
  a.rates.set(lerp(a.rates.x, pitch, ease), lerp(a.rates.y, yaw, ease), lerp(a.rates.z, roll, ease))
  a.attitude.multiply(spin.setFromAxisAngle(X, a.rates.x * dt))
  a.attitude.multiply(spin.setFromAxisAngle(Y, -a.rates.y * dt))
  a.attitude.multiply(spin.setFromAxisAngle(Z, -a.rates.z * dt))
  // Banking turns the jet, so the rudder is optional.
  const bank = Math.atan2(-right.y, up.y)
  if (Math.abs(forward.y) < 0.93) {
    const turn = (9.81 / Math.max(90, a.speed)) * Math.sin(bank) * 1.55
    a.attitude.premultiply(spin.setFromAxisAngle(Y, -turn * dt))
    // Ease wings level with a centred stick.
    if (assist && Math.abs(s.roll) < 0.05 && Math.abs(bank) < 0.5)
      a.attitude.multiply(spin.setFromAxisAngle(Z, bank * assist * dt))
  }
  a.attitude.normalize()
  forward.set(0, 0, -1).applyQuaternion(a.attitude)
  const top = lerp(airspeed.max, airspeed.boost, a.boost)
  const power = lerp(airspeed.stall * 1.25, top, lit ? 1 : a.fuel > 0 ? a.throttle : 0)
  const drag = Math.abs(a.rates.x) * 15 + (s.brake ? 62 : 0)
  a.speed += ((power - a.speed) * 0.22 - forward.y * 9.81 * 0.95 - drag) * dt
  a.speed = clamp(a.speed, 38, top * 1.12)
  // The flight path lags the nose a little, more when slow.
  level.copy(forward).multiplyScalar(a.speed)
  const sink = clamp((airspeed.stall * 1.15 - a.speed) / 30) * 42
  level.y -= sink
  a.velocity.lerp(level, 1 - Math.exp(-dt * 5.5))
  a.position.addScaledVector(a.velocity, dt)
  a.g = lerp(a.g, clamp(1 + (a.rates.x * a.speed) / 9.81 / 2.9, -3, 9), 1 - Math.exp(-dt * 5))
  return a
}
/** Bearing (0 north, clockwise), pitch and bank for instruments. */
export function attitudeOf(q: T.Quaternion) {
  forward.set(0, 0, -1).applyQuaternion(q)
  right.set(1, 0, 0).applyQuaternion(q)
  up.set(0, 1, 0).applyQuaternion(q)
  return {
    heading: Math.atan2(forward.x, -forward.z),
    pitch: Math.asin(clamp(forward.y, -1, 1)),
    bank: Math.atan2(-right.y, up.y),
  }
}
/** Steer an autopilot jet toward a point. */
/** `turning` keeps the turn going while the jet pulls up, for flight between canyon walls. */
export function chase(a: Aircraft, goal: T.Vector3, floor: number, out: Stick, turning = false): Stick {
  spin.copy(a.attitude).invert()
  level.copy(goal).sub(a.position)
  // Time to recover grows with sink rate. Give up the chase before the sea wins.
  const sinking = Math.max(0, -a.velocity.y)
  const spare = a.position.y - floor - sinking * (1.6 + sinking / 75)
  const flat = Math.hypot(level.x, level.z)
  if (spare < 0) {
    if (turning) level.setY(0).setLength(Math.hypot(a.velocity.x, a.velocity.z))
    else level.set(a.velocity.x, 0, a.velocity.z)
    level.y = Math.max(60, level.length()) * clamp(0.35 - spare / 160, 0.35, 1.6)
  } else level.y = Math.max(level.y, -Math.max(flat, 200) * clamp(spare / 900, 0.02, 0.8))
  const course = Math.atan2(level.x, -level.z)
  level.applyQuaternion(spin).normalize()
  const off = Math.atan2(level.x, level.y)
  const wide = Math.hypot(level.x, level.y)
  const { bank, heading } = attitudeOf(a.attitude)
  out.roll = wide > 0.05 ? clamp(off * 1.3, -1, 1) : clamp(-bank, -0.5, 0.5)
  out.pitch = Math.abs(off) < 1.1 ? clamp(wide * 3.2 * (level.y > 0 ? 1 : -0.4), -0.5, 1) : 0.1
  out.yaw = clamp(level.x * 1.5, -0.6, 0.6)
  if (level.z < 0 && wide < 0.5) {
    // Close to the aim point, bank into the turn and stay upright. Rolling over is for big changes only.
    const lean = clamp(angle(course - heading) * 2.8, -1.25, 1.25)
    out.roll = clamp(angle(lean - bank) * 1.7, -1, 1)
    out.pitch = clamp(level.y * 3.4, -0.75, 1)
  }
  if (level.z > 0) out.pitch = Math.max(out.pitch, 0.75)
  out.throttle = 0
  out.boost = false
  out.brake = false
  return out
}

/** Highest ground in the next few seconds. With an aim it follows the turn and looks less far, so canyon walls beside the path do not count. */
export function groundAhead(
  height: (x: number, z: number) => number,
  p: T.Vector3,
  d: T.Vector3,
  toward?: T.Vector3,
) {
  const gap = toward ? 0.32 : 0.55
  const run = toward ? Math.hypot(d.x, d.z) / Math.max(0.2, Math.hypot(toward.x, toward.z)) : 0
  let top = height(p.x, p.z),
    x = p.x,
    z = p.z
  for (let i = 1; i <= 5; i++) {
    const turn = toward ? Math.min(1, i * 0.3) : 0
    x += lerp(d.x, toward ? toward.x * run : 0, turn) * gap
    z += lerp(d.z, toward ? toward.z * run : 0, turn) * gap
    top = Math.max(top, height(x, z))
  }
  return Math.max(0, top)
}

/** Between canyon walls the aim leans towards the route, unless the pilot clearly wants out. The route runs towards smaller z. */
export function keepToRoute(a: Aircraft, aim: T.Vector3, route: { x: number; z: number }[], strength: number) {
  const p = a.position
  if (p.y > 330 || p.z > 13000 || a.velocity.z > 0) return
  const ahead = p.z - a.speed * 1.5
  const i = route.findIndex((r) => r.z < ahead)
  if (i < 1) return
  const from = route[i - 1],
    to = route[i]
  const x = lerp(from.x, to.x, (from.z - ahead) / (from.z - to.z)) - p.x
  const off = angle(Math.atan2(x, p.z - ahead) - Math.atan2(aim.x, -aim.z))
  const pull = strength * (1 - smooth(0.7, 1.2, Math.abs(off))) * (1 - smooth(0.12, 0.35, aim.y))
  if (pull > 0) aim.applyAxisAngle(UP, -off * pull)
}
const UP = new T.Vector3(0, 1, 0)
