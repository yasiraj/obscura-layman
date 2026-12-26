/** A pedestrian listens for the whole convoy, including a lead car still out of sight around a bend. */
import type { Paths } from './contract.ts'
import type { Traffic } from './townsfolk.ts'

export type CrossingLane = { x: Float64Array; z: Float64Array; top: Float64Array; length: number }
export type CrossingCar = { s: number; ghost: Traffic }
type Meeting = { start: number; end: number; clear: number }

export function crossingGuard(walks: Paths, lane: CrossingLane, cars: CrossingCar[], speed: number) {
  const count = lane.x.length
  if (!cars.length || count < 2 || !lane.length) return null
  const step = lane.length / (count - 1)
  // Travel times through bends at the fastest legal speed. A late follower may be catching up.
  const times = new Float64Array(count)
  for (let i = 1; i < count; i++) {
    const top = Math.min(speed, lane.top[i] || speed)
    times[i] = times[i - 1] + step / (top * 1.25)
  }
  const cache = new Map<number, Meeting[]>()
  // Only crossings someone actually visits need to be measured. Capture every pass, including loops.
  function measure(from: number, to: number) {
    const a = walks.nodes[from],
      b = walks.nodes[to]
    const dx = b.x - a.x,
      dz = b.z - a.z,
      length = Math.hypot(dx, dz)
    const meetings: Meeting[] = []
    if (length < 0.5) return meetings
    const ux = dx / length,
      uz = dz / length
    for (let i = 0; i < count; i++) {
      const x = lane.x[i] - a.x,
        z = lane.z[i] - a.z
      const along = x * ux + z * uz
      if (along < 0 || along > length || Math.abs(x * uz - z * ux) > 3.3) continue
      const prev = meetings[meetings.length - 1]
      const clear = Math.min(length, along + 2.4)
      if (prev && i <= prev.end + 1) {
        prev.end = i
        prev.clear = Math.max(prev.clear, clear)
      } else meetings.push({ start: i, end: i, clear })
    }
    return meetings
  }
  return (from: number, to: number, pace: number) => {
    const key = from * walks.nodes.length + to
    let meetings = cache.get(key)
    if (!meetings) cache.set(key, (meetings = measure(from, to)))
    for (const m of meetings) {
      // Allow for stepping down, accelerating, and passing others going the other way.
      const cross = m.clear / Math.max(0.5, pace) + 2
      for (const c of cars) {
        const v = c.ghost
        if (v.dead || v.speed <= 0.6 || c.s - v.chassis.long > m.end * step) continue
        const nose = Math.min(count - 1, Math.ceil((c.s + v.chassis.long) / step))
        if (times[m.start] - times[nose] < cross) return true
      }
    }
    return false
  }
}
