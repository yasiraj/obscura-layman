/** Instruments and light cargo dynamics for the rescue team. Inputs are in the north-up camera plane. */
import type { Difficulty } from '../mission'
import { clamp } from '../util.ts'

export function lampPhase(pattern: string, seconds: number) {
  // Start a group on each four-second boundary. The long dark gap separates repetitions.
  let elapsed = seconds % 4
  for (let i = 0; i < pattern.length; i++) {
    const duration = pattern[i] === '.' ? 0.19 : 0.56
    if (elapsed < duration) return i
    elapsed -= duration + 0.22
    if (elapsed < 0) break
  }
  return -1
}
export const readPattern = (pattern: string) =>
  [...pattern].map((c) => (c === '.' ? 'short' : 'long')).join(' · ')
export const compass = (x: number, z: number) =>
  ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((Math.atan2(x, -z) * 4) / Math.PI + 8) % 8]
export function bearing(dx: number, dz: number) {
  const metres = Math.hypot(dx, dz)
  return {
    metres,
    angle: Math.atan2(dx, -dz),
    direction: compass(dx, dz),
    strength: 1 / (1 + (metres / 108) ** 1.5),
  }
}
export type WinchInput = { x: number; z: number; lower: boolean; fine?: boolean }
export function makeWinch(seed: number, wind: number, difficulty: Difficulty) {
  const course = seed * 2.39996
  const dx = Math.sin(course),
    dz = Math.cos(course)
  const radius = { easy: 2.8, normal: 2.05, hard: 1.6 }[difficulty]
  const gust = wind * { easy: 0.68, normal: 1, hard: 1.14 }[difficulty]
  const s = {
    time: 0,
    anchorX: dx * 6.4,
    anchorZ: dz * 6.4,
    x: dx * 6.4,
    z: dz * 6.4,
    vx: 0,
    vz: 0,
    cable: 3,
    height: 12,
    radius,
    offset: 6.4,
    speed: 0,
    aligned: false,
    planted: false,
    windX: 0,
    windZ: 0,
    hold: 0,
    lowering: false,
  }
  let swingX = 0,
    swingZ = 0,
    rateX = 0,
    rateZ = 0,
    slack = 0
  // The load hangs 15 m below the carrier at contact. An automatic brake catches it above the parapet.
  function step(h: number, a: WinchInput) {
    if (s.planted) {
      s.hold += h
      return
    }
    s.time += h
    const t = s.time
    const gusts = 0.62 + 0.17 * Math.sin(t * 1.02 + course) + 0.21 * Math.cos(t * 0.53 - course)
    const side = 0.32 * Math.sin(t * 0.75 + course)
    s.windX = gust * (dx * gusts - dz * side)
    s.windZ = gust * (dz * gusts + dx * side)
    const speed = (a.fine ? 1.9 : s.cable > 11 ? 3.1 : 5.5) / Math.max(1, Math.hypot(a.x, a.z))
    const ax = (speed * a.x + 0.14 * s.windX - s.vx) * 4.6
    const az = (speed * a.z + 0.14 * s.windZ - s.vz) * 4.6
    s.vx += ax * h
    s.vz += az * h
    s.anchorX = clamp(s.anchorX + s.vx * h, -10, 10)
    s.anchorZ = clamp(s.anchorZ + s.vz * h, -10, 10)
    // Damped pendulum in the accelerating frame of the hoist. Retaining the lateral velocity
    // when the player lets go of a key gives a telltale little overshoot.
    const k = 9.81 / s.cable
    rateX += (0.24 * s.windX - ax * 0.6 - k * swingX - rateX * 1.95) * h
    rateZ += (0.24 * s.windZ - az * 0.6 - k * swingZ - rateZ * 1.95) * h
    swingX += rateX * h
    swingZ += rateZ * h
    s.x = s.anchorX + swingX
    s.z = s.anchorZ + swingZ
    s.offset = Math.hypot(s.x, s.z)
    s.speed = Math.hypot(s.vx + rateX, s.vz + rateZ)
    s.aligned = s.offset <= radius && s.speed < 2.35
    const clearance = s.aligned ? 15 : s.offset < radius * 2.6 ? 12 : 8
    s.lowering = a.lower && s.cable < clearance
    // Releasing holds altitude. A sideways excursion close to the ground reels the load back in.
    s.cable = clamp(s.cable + h * (s.lowering ? 3.55 : s.cable > clearance ? -3.4 : 0), 3, 15)
    s.height = 15 - s.cable
    if (a.lower && s.aligned && s.cable >= 15) {
      s.planted = true
      s.lowering = false
    }
  }
  function update(dt: number, a: WinchInput) {
    slack += Math.min(0.25, Math.max(0, dt))
    while (slack >= 1 / 120 - 1e-9) {
      step(1 / 120, a)
      slack -= 1 / 120
    }
  }
  return { state: s, update }
}
export type Winch = ReturnType<typeof makeWinch>
