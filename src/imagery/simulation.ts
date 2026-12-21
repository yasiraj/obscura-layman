import { coords, initialTime, km, position, clamp } from '../geo'
import type { Entity, Point } from '../model'

/** Projected local tangent plane. Metres, +X east, +Y up, +Z south.
 * In the modelling frame +X is starboard, the bow points down -Z. */
export const metres = km * 1000
export const radians = Math.PI / 180
export const toKnots = 3600 / 1852
export const tau = Math.PI * 2
export type CameraMode = 'drone' | 'orbital' | 'external'
export type ColorMode = 'color' | 'mono' | 'thermal'
export type Optics = {
  mode: CameraMode
  sensor: ColorMode
  zoom: number
  pan: number
  tilt: number
  orbit: number
}
export const defaults: Optics = { mode: 'drone', sensor: 'color', zoom: 1, pan: 0, tilt: 0, orbit: 0 }
export const demoSeconds = 30

export function dimensions(e: Entity) {
  const length = parseFloat(e.properties?.Length || '0')
  const beam = parseFloat(e.properties?.Beam || '0')
  if (e.kind !== 'vessel' || !e.point || !(length > 0 && beam > 0))
    throw Error('A vessel with registered dimensions is required')
  const small = e.photo === 'rescue',
    ferry = e.photo === 'ferry',
    deck = small ? 1.73 : ferry ? 3.6 : e.photo === 'meridian' ? 13.4 : e.photo === 'tanker' ? 9.7 : 11.3
  const aim = small ? 2.3 : ferry ? 5.2 : e.photo === 'meridian' ? 14.8 : 9.4
  return { length, beam, deck, aim }
}

export function localToEastSouth(x: number, z: number, yaw: number): Point {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  return [c * x - s * z, s * x + c * z]
}
export function eastSouthToLocal(x: number, z: number, yaw: number) {
  return localToEastSouth(x, z, -yaw)
}
export function shift(origin: Point, x: number, z: number): Point {
  return [origin[0] + x / metres, origin[1] + z / metres]
}
export const degrees = (rad: number) => (rad / radians + 3600) % 360
export const angle = (v: number) => Math.atan2(Math.sin(v), Math.cos(v))

// A stabilized gimbal follows the vessel from a survey orbit. Keeping the orbit in
// world axes prevents a vessel turn from teleporting the aircraft across the sea.
export function frame(e: Entity, t: number) {
  const size = dimensions(e)
  const motion = position(e, t)
  const point = motion.point!
  const course = (motion.course ?? 0) * radians
  const speed = (motion.speed ?? 0) / toKnots
  const reference = position(e, initialTime + 1).course! * radians
  const s = t - initialTime
  const radius = clamp(size.length * 1.22 + 24, 166, 410)
  const tangential = radius < 185 ? 16.7 : 19.6
  const rate = tangential / radius
  const bearing = reference + Math.PI / 2 + (s - 11) * rate
  const x = Math.sin(bearing) * radius,
    z = -Math.cos(bearing) * radius
  const y = radius * (0.465 + 0.034 * Math.sin(s * 0.057 + 0.35)) + size.aim
  const vx = tangential * Math.cos(bearing) + speed * Math.sin(course)
  const vz = tangential * Math.sin(bearing) - speed * Math.cos(course)
  const vy = radius * 0.034 * 0.057 * Math.cos(s * 0.057 + 0.35)
  const heading = Math.atan2(vx, -vz)
  const groundspeed = Math.hypot(vx, vz)
  const bank = Math.atan2(tangential * rate * Math.cos(bearing + Math.PI / 2 - heading), 9.80665)
  const pitch = Math.atan2(vy, groundspeed)
  const drone = {
    x,
    y,
    z,
    bearing,
    radius,
    heading,
    groundspeed,
    bank,
    pitch,
    point: shift(point, x, z),
    depression: Math.atan2(y - size.aim, radius),
    azimuth: angle(bearing + Math.PI),
    verticalSpeed: vy,
  }
  // Successive virtual passes take over during a long timeline replay. A given pass
  // follows a circular-orbit arc in this local frame, with a 39 km cross-track offset.
  const pass = Math.round((s - 14) / 110)
  const seconds = s - 14 - pass * 110
  const earth = 6371000,
    altitude = 510000,
    orbit = earth + altitude
  const velocity = Math.sqrt(3.986004418e14 / orbit)
  const a = (velocity * seconds) / orbit
  const track = -0.19,
    crossTrack = -39000
  const orbital = {
    pass,
    seconds,
    altitude,
    velocity,
    x: orbit * Math.sin(a) * Math.sin(track) + crossTrack * Math.cos(track),
    y: orbit * Math.cos(a) - earth,
    z: -orbit * Math.sin(a) * Math.cos(track) + crossTrack * Math.sin(track),
  }
  return { time: t, point, course, speed, size, drone, orbital, coords: coords(point, 5) }
}
export type Frame = ReturnType<typeof frame>
export function hfov(f: Frame, optics: Optics, aspect: number) {
  // Fit the whole ship in a wide frame at unity magnification and allow a
  // portrait display the height it needs for an end-on view.
  const { drone, size, orbital } = f
  const visible =
    optics.mode === 'orbital'
      ? Math.max(82, size.length * 1.82)
      : optics.mode === 'external'
        ? Math.max(size.length * 2.12, drone.radius * 1.58)
        : size.length * 1.51 + 7
  const slant =
    optics.mode === 'orbital'
      ? Math.hypot(orbital.x, orbital.y - size.aim, orbital.z)
      : Math.hypot(drone.radius, drone.y - size.aim)
  const fit =
    optics.mode === 'orbital'
      ? Math.max(1, aspect * (0.36 + 0.43 * Math.abs(Math.cos(f.course))))
      : Math.max(1, aspect * (0.39 + 0.224 * Math.abs(Math.cos(drone.bearing - f.course))))
  return 2 * Math.atan((visible * fit) / (slant * 2 * optics.zoom))
}
export function hullHalfWidth(q: number) {
  // Dimensionless stations, q=-1 at the bow, q=1 at the transom.
  if (q < -0.56) return Math.pow(Math.max(0.00001, 1 - ((-q - 0.56) / 0.44) ** 1.85), 0.83)
  if (q > 0.74) return Math.sqrt(Math.max(0.03, 1 - ((q - 0.74) / 0.269) ** 2 * 0.7))
  return 1
}
