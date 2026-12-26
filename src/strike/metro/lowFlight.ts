/** Clearance for manually flown aircraft. These objects are thin or overhang
 * open space, so adding them to the city's roof height would close usable gaps. */
import * as T from 'three'

export type ObstacleTest = (x: number, y: number, z: number, radius: number, half: number) => boolean

// Only the cells a rotor could reach need the corresponding lamp, tree or span.
// Lookups allocate nothing. The index is built lazily on the first low flight.
const cell = 20
const padding = 3
const key = (i: number, j: number) => i * 8192 + j

export function makeObstacles(trees: T.Group, streets: T.Group, spans: readonly number[]): ObstacleTest {
  const bins = new Map<number, number[]>()
  let top = -Infinity
  const rows: number[] = []
  function add(x: number, y: number, z: number, u: number, v: number, w: number, width: number) {
    if (y > v) {
      add(u, v, w, x, y, z, width)
      return
    }
    const size = width + padding
    const index = rows.length
    rows.push(x, y, z, u - x, v - y, w - z, width)
    top = Math.max(top, v + width)
    for (
      let i = Math.floor((Math.min(x, u) - size) / cell);
      i <= Math.floor((Math.max(x, u) + size) / cell);
      i++
    )
      for (
        let j = Math.floor((Math.min(z, w) - size) / cell);
        j <= Math.floor((Math.max(z, w) + size) / cell);
        j++
      ) {
        const k = key(i, j),
          list = bins.get(k)
        if (list) list.push(index)
        else bins.set(k, [index])
      }
  }
  for (let i = 0; i < spans.length; i += 7)
    add(spans[i], spans[i + 1], spans[i + 2], spans[i + 3], spans[i + 4], spans[i + 5], spans[i + 6])
  for (const mesh of trees.children) {
    if (!(mesh instanceof T.InstancedMesh)) continue
    // Each foliage level shares the crown's centre and the original instance transforms.
    const size = mesh.geometry.boundingSphere?.center.y
    if (!size) continue
    const m = mesh.instanceMatrix.array
    for (let i = 0; i < mesh.count * 16; i += 16) {
      const x = m[i + 12],
        y = m[i + 13],
        z = m[i + 14]
      const height = size * 2 * m[i + 5]
      if (height < 3.5) continue
      const radius = Math.min(3.85, Math.max(1.2, size * 0.54 * Math.hypot(m[i], m[i + 2])))
      add(x, y, z, x, y + height - radius * 0.65, z, radius)
    }
  }
  for (const mesh of streets.children) {
    if (!(mesh instanceof T.InstancedMesh) || mesh.name !== 'lamps') continue
    const m = mesh.instanceMatrix.array
    for (let i = 0; i < mesh.count * 16; i += 16) {
      const x = m[i + 12],
        y = m[i + 13],
        z = m[i + 14],
        h = y + 7.15
      add(x, y, z, x, h, z, 0.14)
      add(x, h, z, x - m[i + 8] * 1.95, h, z - m[i + 10] * 1.95, 0.26)
    }
  }
  const data = new Float32Array(rows)
  // Clip the span to the aircraft's vertical band, then find the shortest
  // horizontal distance. A vertical pylon is the degenerate case of a span.
  return function obstacle(x, y, z, radius, half) {
    if (y - half > top) return false
    const list = bins.get(key(Math.floor(x / cell), Math.floor(z / cell)))
    if (!list) return false
    for (let i = 0; i < list.length; i++) {
      const a = list[i]
      const height = y - data[a + 1],
        rise = data[a + 4],
        width = data[a + 6]
      const h = half + width
      if (height < -h || height > rise + h) continue
      const dx = x - data[a],
        dz = z - data[a + 2],
        u = data[a + 3],
        w = data[a + 5]
      const len = u * u + w * w
      let f = len > 1e-7 ? (dx * u + dz * w) / len : 0
      if (rise > 1e-7) f = Math.max((height - h) / rise, Math.min((height + h) / rise, f))
      f = Math.max(0, Math.min(1, f))
      const ox = dx - u * f,
        oz = dz - w * f
      if (ox * ox + oz * oz <= (radius + width) * (radius + width)) return true
    }
    return false
  }
}
