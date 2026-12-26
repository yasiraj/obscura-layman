/** Personal records live alongside campaign saves. No network or account is needed. */
import type { CityId } from '../metro/atlas'
import { angle, clamp, lerp } from '../util'
import { trials, type Waypoint } from './courses'

export type Pose = Waypoint & { yaw: number; pitch: number; roll: number }
export type TrialRecord = { time: number; splits: number[]; resets: number; track: number[] }
const key = (id: CityId) => 'obscura-layman:trial:v1:' + id
const session = new Map<CityId, TrialRecord>()
const width = 7,
  maxSamples = 2400

/** The trail is in world coordinates. Keep its full duration even for a long practice run. */
export function recorder() {
  let step = 0.1,
    next = 0
  const track: number[] = []
  function sample(seconds: number, p: Pose, force = false) {
    if (!force && seconds + 1e-6 < next) return
    if (track.length >= maxSamples * width) {
      // Keep every second sample. Do this in place to bound the memory used by a long flight.
      for (let i = 1; i < maxSamples / 2; i++) track.copyWithin(i * width, 2 * i * width, (2 * i + 1) * width)
      track.length = (maxSamples / 2) * width
      step *= 2
    }
    const time = Math.round(seconds * 1000)
    if (track.length && track[track.length - width] === time) track.length -= width
    track.push(
      time,
      Math.round(p.x * 10),
      Math.round(p.y * 10),
      Math.round(p.z * 10),
      Math.round(p.yaw * 1000),
      Math.round(p.pitch * 1000),
      Math.round(p.roll * 1000),
    )
    next = seconds + step
  }
  return { sample, track }
}
export function ghostAt(tape: number[], seconds: number, into: Pose) {
  const time = seconds * 1000
  if (tape.length < 2 * width || time < 0 || time > tape[tape.length - width] + 0.5) return false
  let lo = 0,
    hi = tape.length / width - 1
  while (hi - lo > 1) {
    const mid = (hi + lo) >>> 1
    if (tape[mid * width] <= time) lo = mid
    else hi = mid
  }
  const a = lo * width,
    b = hi * width,
    dt = tape[b] - tape[a]
  // The three-second recovery charge is a cut, not a flight through the buildings between gates.
  const f = dt > 2500 ? Number(time >= tape[b]) : clamp((time - tape[a]) / Math.max(1, dt))
  const mix = (i: number) => lerp(tape[a + i], tape[b + i], f)
  into.x = mix(1) / 10
  into.y = mix(2) / 10
  into.z = mix(3) / 10
  into.yaw = angle(tape[a + 4] / 1000 + angle((tape[b + 4] - tape[a + 4]) / 1000) * f)
  into.pitch = mix(5) / 1000
  into.roll = mix(6) / 1000
  return true
}
function valid(id: CityId, r: TrialRecord) {
  if (!r || !Number.isFinite(r.time) || r.time <= 0 || !Number.isInteger(r.resets) || r.resets < 0) return false
  const { splits, track } = r
  if (
    !Array.isArray(splits) ||
    splits.length !== trials[id].marks.length - 1 ||
    splits.at(-1) !== r.time ||
    !splits.every((t, i) => Number.isFinite(t) && t > (i ? splits[i - 1] : 0))
  )
    return false
  if (
    !Array.isArray(track) ||
    track.length < 2 * width ||
    track.length % width ||
    track.length > maxSamples * width ||
    track[0] !== 0 ||
    track[track.length - width] !== Math.round(r.time * 1000)
  )
    return false
  for (let i = 0; i < track.length; i++) {
    if (!Number.isSafeInteger(track[i])) return false
    if (i % width === 0) {
      if (i && track[i] <= track[i - width]) return false
    } else if (Math.abs(track[i]) > 50000) return false
  }
  return true
}
export function bestOf(id: CityId): TrialRecord | undefined {
  const temp = session.get(id)
  try {
    const raw = localStorage.getItem(key(id))
    if (!raw || raw.length > 240000) return temp
    const kept = JSON.parse(raw) as TrialRecord
    if (valid(id, kept) && (!temp || kept.time < temp.time)) return kept
  } catch {
    /* Storage can be disabled in an offline web view. */
  }
  return temp
}
export function keepBest(id: CityId, r: TrialRecord) {
  if (!valid(id, r)) return 'invalid'
  const previous = bestOf(id)
  if (previous && previous.time <= r.time) return 'unchanged'
  session.set(id, r)
  try {
    localStorage.setItem(key(id), JSON.stringify(r))
    return 'saved'
  } catch {
    return 'session'
  }
}
