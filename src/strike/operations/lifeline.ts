/** An offshore call. A lifter carries self-inflating floats. The person in
 * the water and the pilot can both move between release and splashdown. */
import type { Difficulty } from '../mission'
import type { CityId, Point } from '../metro/atlas'
import { clamp, random } from '../util.ts'

/** Sheltered water wide enough for a drifting group and a boat standing by. */
export const hasHarbour = (city: CityId) =>
  ['caldera', 'narrows', 'lumen', 'vesta', 'ferrum', 'selene'].includes(city)
export const flightRadius = 99
/** Use the actual surface height to reject roads, bridges, islands and beaches.
 * Test in distance order, so calls from different parts of town use different reaches. */
export function findHarbour(
  plan: { spec: { extent: number }; height: (x: number, z: number) => number },
  from: Point,
  clear?: (x: number, z: number) => boolean,
): Point {
  const limit = plan.spec.extent * 0.48 - 133
  let best = Infinity,
    site: Point | undefined
  const wet = (x: number, z: number) => plan.height(x, z) < -1.1
  const open = (x: number, z: number) => {
    if (!wet(x, z)) return false
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI) / 12
      if (!wet(x + 135 * Math.sin(a), z + 135 * Math.cos(a))) return false
    }
    for (let ix = -120; ix <= 120; ix += 12)
      for (let iz = -120; iz <= 120; iz += 12)
        if (ix * ix + iz * iz <= 125 * 125 && !wet(x + ix, z + iz)) return false
    return true
  }
  // Walk rings from the incident instead of searching the entire map.
  const inc = 64,
    x0 = Math.round(from.x / inc) * inc,
    z0 = Math.round(from.z / inc) * inc
  function check(i: number, j: number) {
    const x = x0 + i * inc,
      z = z0 + j * inc
    const d = (x - from.x) ** 2 + (z - from.z) ** 2
    if (d >= best || Math.abs(x) > limit || Math.abs(z) > limit || (clear && !clear(x, z)) || !open(x, z))
      return
    best = d
    site = { x, z }
  }
  check(0, 0)
  for (let n = 1; n * inc < Math.min(limit * 2 + 256, Math.sqrt(best) + inc); n++)
    for (let i = -n; i < n; i++) {
      check(i, -n)
      check(n, i)
      check(-i, n)
      check(-n, -i)
    }
  // Only use the emergency exclusion rule if every valid stretch of water is occupied.
  if (!site && clear) return findHarbour(plan, from)
  if (!site) throw new Error('City has no open rescue water')
  return site
}

export type SeaControls = { x: number; z: number; fine?: boolean; release?: boolean; cycle?: boolean }
type Castaway = Point & {
  x0: number
  z0: number
  phase: number
  safe: boolean
  securedAt: number
  number: number
}
export const releaseHeight = 13.5
const fall = Math.sqrt((2 * releaseHeight) / 9.81)
const drag = 1.25
const coast = (time: number) => (1 - Math.exp(-drag * time)) / drag
const carry = coast(fall)
const drift = fall - carry

export function makeLifeline(seed: number, count: number, wind: number, difficulty: Difficulty) {
  const rnd = random(seed + 3451)
  const angle = rnd() * Math.PI * 2,
    gust = wind * { easy: 0.68, normal: 1, hard: 1.14 }[difficulty]
  const radius = { easy: 5.9, normal: 4.4, hard: 3.3 }[difficulty]
  const timeStep = 1 / 120
  const people: Castaway[] = Array.from({ length: count }, (_, n) => {
    const d = angle + (Math.PI * 2 * (n + 0.05 + 0.12 * rnd())) / count
    const r = (n === 0 ? 31 : 52) + rnd() * 14
    const x = Math.sin(d) * r,
      z = -Math.cos(d) * r
    return { x, z, x0: x, z0: z, phase: rnd() * Math.PI * 2, safe: false, securedAt: 0, number: n + 1 }
  })
  const pack = {
    active: false,
    x: 0,
    y: 0,
    z: 0,
    x0: 0,
    z0: 0,
    vx: 0,
    vz: 0,
    windX: 0,
    windZ: 0,
    age: 0,
    splash: -10,
    hit: -1,
  }
  const s = {
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    windX: 0,
    windZ: 0,
    heading: angle,
    time: 0,
    people,
    pack,
    aimX: 0,
    aimZ: 0,
    ready: true,
    cooldown: 0,
    selected: 0,
    saved: 0,
    attempts: 0,
    hold: 0,
    radius,
    inside: false,
    edge: false,
  }
  let slack = 0,
    pending = false
  function select(start: number) {
    for (let i = 0; i < people.length; i++) {
      const n = (start + i) % people.length
      if (!people[n].safe) {
        s.selected = n
        return
      }
    }
  }
  function predict(p: Castaway, t: number) {
    // The current runs in a slow eddy. A drifting swimmer cannot leave this patch of water.
    p.x = p.x0 + 9 * Math.sin(t * 0.066 + p.phase) + 2 * Math.cos(t * 0.19 + angle)
    p.z = p.z0 + 7 * Math.cos(t * 0.079 + p.phase) + 2 * Math.sin(t * 0.21 - angle)
  }
  function guide() {
    s.aimX = s.x + s.vx * carry + s.windX * drift
    s.aimZ = s.z + s.vz * carry + s.windZ * drift
    s.inside = people.some((p) => !p.safe && Math.hypot(p.x - s.aimX, p.z - s.aimZ) <= radius)
    s.ready = !pack.active && s.cooldown <= 0 && s.saved < count
  }
  function release() {
    s.attempts++
    Object.assign(pack, {
      active: true,
      x: s.x,
      x0: s.x,
      y: releaseHeight,
      z: s.z,
      z0: s.z,
      vx: s.vx,
      vz: s.vz,
      windX: s.windX,
      windZ: s.windZ,
      age: 0,
      hit: -1,
    })
  }
  function drop(dt: number) {
    pack.age = Math.min(fall, pack.age + dt)
    const glide = coast(pack.age)
    pack.x = pack.x0 + pack.vx * glide + pack.windX * (pack.age - glide)
    pack.z = pack.z0 + pack.vz * glide + pack.windZ * (pack.age - glide)
    pack.y = Math.max(0, releaseHeight - 4.905 * pack.age ** 2)
    if (pack.age < fall) return
    pack.active = false
    pack.splash = s.time
    s.cooldown = 0.85
    let closest = Infinity
    for (let i = 0; i < people.length; i++) {
      const p = people[i]
      if (p.safe) continue
      const d = Math.hypot(pack.x - p.x, pack.z - p.z)
      if (d < closest && d <= radius) {
        closest = d
        pack.hit = i
      }
    }
    if (pack.hit < 0) return 'short'
    const safe = people[pack.hit]
    safe.safe = true
    safe.securedAt = s.time
    s.saved++
    if (pack.hit === s.selected) select(s.selected + 1)
    return 'saved'
  }
  function step(h: number, keys: SeaControls) {
    s.time += h
    const t = s.time
    const direction = angle + 0.43 * Math.cos(t * 0.44)
    const strength = gust * (0.69 + 0.18 * Math.sin(t * 0.63) + 0.13 * Math.cos(t * 1.1 + angle))
    s.windX = strength * Math.sin(direction)
    s.windZ = -strength * Math.cos(direction)
    const speed = (keys.fine ? 3.5 : 11.8) / Math.max(1, Math.hypot(keys.x, keys.z))
    const response = 1 - Math.exp(-h * (keys.fine ? 6.8 : 3.2))
    s.vx += (keys.x * speed + s.windX * 0.05 - s.vx) * response
    s.vz += (keys.z * speed + s.windZ * 0.05 - s.vz) * response
    s.x += h * s.vx
    s.z += h * s.vz
    const r = Math.hypot(s.x, s.z)
    s.edge = r > flightRadius - 3
    if (r > flightRadius) {
      const nx = s.x / r,
        nz = s.z / r
      s.x = flightRadius * nx
      s.z = flightRadius * nz
      const outward = Math.max(0, nx * s.vx + nz * s.vz)
      s.vx -= nx * outward
      s.vz -= nz * outward
    }
    if (Math.hypot(s.vx, s.vz) > 0.7) {
      const turn = Math.atan2(s.vx, -s.vz) - s.heading
      s.heading += clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -2.4 * h, 2.4 * h)
    }
    s.cooldown = Math.max(0, s.cooldown - h)
    for (const p of people) predict(p, t)
    if (s.saved === count) s.hold += h
    if (pack.active) return drop(h)
  }
  for (const p of people) predict(p, 0)
  guide()
  function update(dt: number, keys: SeaControls): 'released' | 'saved' | 'short' | undefined {
    if (dt <= 0) return
    if (keys.cycle) select(s.selected + 1)
    pending ||= !!keys.release && s.ready
    slack += Math.min(0.25, dt)
    let result: 'released' | 'saved' | 'short' | undefined
    while (slack >= timeStep - 1e-9) {
      if (pending) {
        pending = false
        release()
        result = 'released'
      }
      result = step(timeStep, keys) ?? result
      slack -= timeStep
    }
    guide()
    return result
  }
  return { state: s, update }
}
export type Lifeline = ReturnType<typeof makeLifeline>
