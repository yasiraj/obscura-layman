/** The back seat's stabilised sensor pod: where it looks, what it holds and what it can see. No rendering. */
import * as T from 'three'
import { strike } from './combat.ts'
import type { Target } from './contract.ts'
import { angle, clamp } from './util.ts'

/** Vertical field of view of the three optics, degrees */
export const zooms = [38, 14, 5]
export const zoomNames = ['WIDE', 'MID', 'NARROW']
export const sensors = ['colour', 'infrared', 'night'] as const
export const sensorNames = { colour: 'TV', infrared: 'IR WHITE-HOT', night: 'LOW LIGHT' }

/** Radians of slew for one pixel of mouse travel at a field of view of 45 degrees */
const GAIN = 0.0017
/** Pixels of quick mouse travel that take the pod off a tracked contact */
export const BREAK = 110
const LOW = -1.45,
  HIGH = 0.85,
  FAR = 14000

type Height = (x: number, z: number) => number
const ground = (height: Height, x: number, z: number) => Math.max(0, height(x, z))
const probe = new T.Vector3()

/** First point where a ray meets land or sea, or null for open sky. */
export function groundPoint(height: Height, from: T.Vector3, dir: T.Vector3, out: T.Vector3) {
  let t = 4,
    before = 0
  while (t < FAR) {
    probe.copy(from).addScaledVector(dir, t)
    const over = probe.y - ground(height, probe.x, probe.z)
    if (over <= 0) {
      for (let i = 0; i < 12; i++) {
        const mid = (before + t) / 2
        probe.copy(from).addScaledVector(dir, mid)
        if (probe.y > ground(height, probe.x, probe.z)) before = mid
        else t = mid
      }
      out.copy(from).addScaledVector(dir, t)
      out.y = ground(height, out.x, out.z)
      return out
    }
    before = t
    t += clamp(over * 0.45, 9, 160)
  }
  return null
}

/** True when land stands between the pod and the point. `reach` is the size of the thing looked at. */
export function masked(height: Height, from: T.Vector3, to: T.Vector3, reach = 0) {
  const d = from.distanceTo(to)
  const end = d - Math.max(60, reach * 1.6)
  for (let t = 40; t < end; t += clamp(d / 70, 30, 110)) {
    probe.lerpVectors(from, to, t / d)
    if (height(probe.x, probe.z) > probe.y + 3) return true
  }
  return false
}

export function makeSight(height: Height) {
  const dir = new T.Vector3(0, -0.05, -1).normalize()
  /** The held ground point; null while looking at the sky */
  const spot = new T.Vector3()
  const want = new T.Vector3(),
    turn = new T.Quaternion(),
    still = new T.Quaternion()
  const s = {
    dir,
    spot,
    onGround: false,
    tracked: null as Target | null,
    zoom: 0,
    sensor: 0,
    /** Recent mouse travel, which decides when a track is broken */
    nudge: 0,
    masked: false,
    hidden: 0,
  }
  /** `free` is true when the pod may be moved by the mouse */
  function update(dt: number, from: T.Vector3, mouse: { x: number; y: number }, fov: number) {
    s.nudge = s.nudge * Math.exp(-dt * 7) + Math.hypot(mouse.x, mouse.y)
    if (s.tracked && (s.nudge > BREAK || s.tracked.hp <= 0)) {
      // The pod stays on the wreck or the ground under the contact.
      release()
      s.nudge = 0
    }
    const t = s.tracked
    if (t) {
      want.copy(t.position).sub(from).normalize()
      s.masked = masked(height, from, t.position, t.half.length())
      s.hidden = s.masked ? s.hidden + dt : 0
      turn.setFromUnitVectors(dir, want)
      // Slew fast, but never jump: the eye has to follow.
      const off = dir.angleTo(want)
      const step = off < 0.004 ? 1 : Math.min(1 - Math.exp(-dt * 9), (dt * 4.5) / Math.max(off, 1e-6))
      dir.applyQuaternion(still.identity().slerp(turn, step)).normalize()
      spot.copy(t.position)
      s.onGround = true
      return
    }
    s.masked = false
    if (s.onGround) {
      // Ground stabilised: the same spot stays in the middle however the jet moves.
      want.copy(spot).sub(from)
      if (want.lengthSq() > 900) dir.copy(want.normalize())
    }
    const moved = Math.hypot(mouse.x, mouse.y) > 1e-4
    if (moved) {
      const k = GAIN * (fov / 45)
      const yaw = Math.atan2(dir.x, -dir.z) + mouse.x * k
      const pitch = clamp(Math.asin(clamp(dir.y, -1, 1)) - mouse.y * k, LOW, HIGH)
      set(yaw, pitch)
    }
    if (moved || !s.onGround) s.onGround = !!groundPoint(height, from, dir, spot)
  }
  function set(yaw: number, pitch: number) {
    dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))
  }
  function release() {
    s.tracked = null
    s.masked = false
  }
  function track(t: Target) {
    s.tracked = t
    s.hidden = 0
    s.nudge = 0
  }
  /** Look somewhere without a track, as at the start of a flight. */
  function look(yaw: number, pitch: number) {
    release()
    s.onGround = false
    set(yaw, pitch)
  }
  return {
    state: s,
    update,
    track,
    release,
    look,
    get fov() {
      return zooms[s.zoom]
    },
    zoomBy: (steps: number) => void (s.zoom = clamp(s.zoom + steps, 0, zooms.length - 1)),
    /** Bearing and elevation of the line of sight, radians */
    bearing: () => Math.atan2(dir.x, -dir.z),
    elevation: () => Math.asin(clamp(dir.y, -1, 1)),
    offNose: (heading: number) => Math.abs(angle(Math.atan2(dir.x, -dir.z) - heading)),
  }
}
export type Sight = ReturnType<typeof makeSight>

/** The contact nearest the middle of the sight, if it is close enough to count as "under the reticle". */
export function underReticle<X extends Target>(
  list: readonly X[],
  from: T.Vector3,
  dir: T.Vector3,
  fov: number,
): X | null {
  let best: X | null = null,
    score = Infinity
  const rad = (fov * Math.PI) / 180
  for (const t of list) {
    if (t.hp <= 0) continue
    probe.copy(t.position).sub(from)
    const d = probe.length()
    const a = probe.angleTo(dir)
    const size = Math.atan(Math.max(t.half.x, t.half.z, t.half.y) / Math.max(d, 1))
    if (a > Math.max(size, rad * 0.075)) continue
    const rank = a / Math.max(size, rad * 0.075)
    if (rank < score) ((score = rank), (best = t))
  }
  return best
}

/** The point the sight rests on: the face of a target in front, otherwise the ground. */
export function aimPoint(
  sight: Sight,
  from: T.Vector3,
  targets: readonly Target[],
  out: T.Vector3,
): T.Vector3 | null {
  const s = sight.state
  if (s.tracked) return out.copy(s.tracked.position)
  const reach = s.onGround ? from.distanceTo(s.spot) : FAR
  out.copy(from).addScaledVector(s.dir, reach)
  let near = Infinity
  for (const t of targets) {
    if (t.hp <= 0) continue
    const d = strike(from, out, t, 1)
    if (d >= 0 && d < near) near = d
  }
  if (near < Infinity) return out.copy(from).addScaledVector(s.dir, near)
  return s.onGround ? out.copy(s.spot) : null
}

/** Cycling order: fighters, then mission targets and unknown ships, then defences; near before far. */
export function order(list: Target[], from: T.Vector3, goals: readonly string[]) {
  const rank = (t: Target) =>
    t.kind === 'aircraft' ? 0 : goals.includes(t.id) || t.id.startsWith('freighter') ? 1 : 2
  return list.sort((a, b) => rank(a) - rank(b) || a.position.distanceTo(from) - b.position.distanceTo(from))
}

/** Where a gun on a moving jet must point to put a round on a moving point. */
export function gunSolution(
  muzzle: T.Vector3,
  own: T.Vector3,
  aim: T.Vector3,
  theirs: T.Vector3 | null,
  round: number,
  drop: number,
  out: T.Vector3,
) {
  let t = muzzle.distanceTo(aim) / round
  for (let i = 0; i < 6; i++) {
    out.copy(aim)
    if (theirs) out.addScaledVector(theirs, t)
    out.y += 0.5 * drop * t * t
    out.sub(muzzle).addScaledVector(own, -t)
    t = out.length() / round
  }
  return { dir: out.normalize(), time: t }
}
