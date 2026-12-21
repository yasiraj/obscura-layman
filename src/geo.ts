import type { Camera, Entity, Point } from './model'

export const width = 2240
export const height = 1740
export const home: Camera = { x: 1138, y: 884, z: 1 }
export const startAt = 8 * 3600
export const duration = 6 * 3600
export const initialTime = 4 * 3600 + 42 * 60 + 16
export const day = '18 Jun 2026'
export const km = 0.16
export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
export const pad = (n: number) => String(Math.floor(n)).padStart(2, '0')
export function clock(t: number, seconds = true) {
  const ts = Math.floor(startAt + t)
  return pad(ts / 3600) + ':' + pad((ts / 60) % 60) + (seconds ? ':' + pad(ts % 60) : '')
}
export function distance(a: Point, b: Point) {
  return Math.hypot(b[0] - a[0], b[1] - a[1])
}
export function heading(a: Point, b: Point) {
  return ((Math.atan2(b[0] - a[0], a[1] - b[1]) * 180) / Math.PI + 360) % 360
}
export function length(points: Point[]) {
  return points.reduce((d, p, i) => (i ? d + distance(points[i - 1], p) : 0), 0)
}
export function coords(point: Point, precision = 4) {
  // Local exercise grid, centred on an invented archipelago.
  return [
    (36.42 + ((884 - point[1]) * km) / 111.2).toFixed(precision) + '° N',
    (19.28 + ((point[0] - 1138) * km) / 89.48).toFixed(precision) + '° E',
  ]
}
export function area(pts: Point[]) {
  return Math.abs(
    pts.reduce((sum, p, i) => {
      const q = pts[(i + 1) % pts.length]
      return sum + p[0] * q[1] - q[0] * p[1]
    }, 0) *
      0.5 *
      km *
      km,
  )
}
export function move(a: Point, b: Point, progress: number): Point {
  return [a[0] + (b[0] - a[0]) * progress, a[1] + (b[1] - a[1]) * progress]
}
export function along(points: Point[], offset: number) {
  let remaining = Math.max(0, offset)
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      d = distance(a, b)
    if (remaining <= d || i === points.length - 1)
      return { point: move(a, b, clamp(remaining / Math.max(0.00001, d), 0, 1)), course: heading(a, b), i }
    remaining -= d
  }
  return { point: points[0], course: 0, i: 0 }
}
export function position(e: Entity, t: number) {
  const path = e.track
  if (!path?.length)
    return { point: e.point, course: e.course, speed: e.speed, trail: [] as Point[], status: e.status }
  const start = e.start ?? 0,
    end = e.end ?? duration
  const active = t >= start && t < end
  const offset = length(path) * clamp((t - start) / (end - start), 0, 1)
  const { point, course, i } = along(path, offset)
  const trail = [...path.slice(0, i), point]
  const speed = active ? e.speed : 0
  return {
    point,
    course,
    speed,
    trail,
    status: active ? e.status : e.kind === 'vessel' ? 'At anchor' : 'On ground',
  }
}
export function tail(points: Point[], maxDistance: number) {
  let lengthLeft = maxDistance
  const result = points.slice(-1)
  for (let i = points.length - 1; i > 0; i--) {
    const d = distance(points[i - 1], points[i])
    if (d >= lengthLeft) {
      result.unshift(move(points[i], points[i - 1], lengthLeft / d))
      break
    }
    result.unshift(points[i - 1])
    lengthLeft -= d
  }
  return result
}
export function adjusted(cam: Camera, w: number, h: number) {
  const scale = Math.max(Math.min(w / 915, h / 755), 0.56)
  const z = clamp(cam.z, Math.max(w / width, h / height) / scale, 8)
  const xMargin = w / scale / z / 2,
    yMargin = h / scale / z / 2
  const x = clamp(cam.x, xMargin, width - xMargin)
  const y = clamp(cam.y, yMargin, height - yMargin)
  return { x, y, z, scale: scale * z }
}
export function geoToScreen(p: Point, c: ReturnType<typeof adjusted>, w: number, h: number): Point {
  return [(p[0] - c.x) * c.scale + w / 2, (p[1] - c.y) * c.scale + h / 2]
}
export function screenToGeo(p: Point, c: ReturnType<typeof adjusted>, w: number, h: number): Point {
  return [(p[0] - w / 2) / c.scale + c.x, (p[1] - h / 2) / c.scale + c.y]
}
