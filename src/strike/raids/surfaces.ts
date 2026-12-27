/** Cycles and Three use this same set of quads, so a jamb, opening or
 * mounting height only needs to be changed in the mission plan. */
import type { Block, Plan, Room } from './layout'
import { indexFor } from './layout'
import { random } from '../util'
type Triple = [number, number, number]
type Face = {
  block: Block
  normal: Triple
  points: Triple[]
  width: number
  height: number
  uv: [number, number][]
}
export const resolution = 1024
export function surfaces(plan: Plan) {
  const faces: Face[] = []
  for (const b of plan.shell) {
    if (b.finish === 'glass' || b.finish === 'rail') continue
    const half = [b.w * 0.5, b.h * 0.5, b.d * 0.5]
    const pos = [b.x, b.y + half[1], b.z]
    function face(axis: number, sign: number) {
      const h = axis === 1 ? 2 : 1,
        w = 3 - axis - h
      const normal: Triple = [0, 0, 0]
      normal[axis] = sign
      const points = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([u, v]) => {
        const p = pos.slice() as Triple
        p[axis] += sign * half[axis]
        p[w] += u * half[w] * (axis === 2 ? sign : -sign)
        p[h] += v * half[h]
        return p
      })
      faces.push({ normal, points, block: b, width: half[w] * 2, height: half[h] * 2, uv: [] })
    }
    if (b.y < 0) {
      face(1, 1)
      continue
    }
    if (b.finish === 'roof') {
      face(1, -1)
      face(1, 1)
      continue
    }
    face(0, 1)
    face(0, -1)
    face(2, 1)
    face(2, -1)
    if (b.y > 0) face(1, -1)
    face(1, 1)
  }
  // Long faces first. Two pixels of extrusion protect bilinear reads at every edge.
  const sorted = [...faces].sort((a, b) => b.height - a.height || b.width - a.width)
  for (let density = 12; density >= 4; density--) {
    let x = 2,
      y = 2,
      line = 0
    for (const f of sorted) {
      const w = Math.ceil(f.width * density),
        h = Math.ceil(f.height * density)
      if (x + w + 3 >= resolution) {
        x = 2
        y += line + 5
        line = 0
      }
      f.uv = (
        [
          [x, y],
          [x + w, y],
          [x + w, y + h],
          [x, y + h],
        ] as [number, number][]
      ).map(([u, v]) => [(u + 0.5) / resolution, (v + 0.5) / resolution])
      line = Math.max(line, h)
      x += w + 5
    }
    if (y + line + 3 < resolution) return { density, faces }
  }
  throw new Error('No space for the ' + plan.raid.id + ' lightmap')
}
export function fixture(r: Room, plan: Plan) {
  const { id, seed, weather } = plan.raid
  const rand = random(seed + indexFor(r.at))
  const warm = ['refuge', 'estate', 'glass'].includes(id)
  const off = id === 'surgery' && !['I', 'E', 'H', 'D'].includes(r.code)
  const glow = r.inside
    ? off
      ? 'emergency'
      : warm
        ? 'warm'
        : rand() < 0.82
          ? 'cool'
          : 'warm'
    : weather === 'day' || rand() < 0.43
      ? 'off'
      : rand() < 0.36
        ? 'cool'
        : 'amber'
  const color: { [key: string]: Triple } = {
    emergency: [1, 0.16, 0.04],
    warm: [1, 0.65, 0.36],
    amber: [1, 0.46, 0.18],
    cool: [0.73, 0.88, 1],
    off: [0, 0, 0],
  }
  const x = r.x + (r.inside ? 0 : 2.94),
    y = r.inside ? r.size - 0.33 : 4.78,
    z = r.z + (r.inside ? 0 : -2.88)
  const power =
    glow === 'off'
      ? 0
      : off
        ? 13
        : (!r.inside ? 175 : r.size > 5 ? 150 : r.size > 4 ? 140 : 86) *
          (warm ? 0.88 : 1) *
          (0.78 + rand() * 0.4)
  return {
    glow,
    rgb: color[glow],
    x,
    y,
    z,
    power,
    size: r.inside ? (warm ? 0.74 : 1.42) : 0.68,
    wide: r.inside ? (warm ? 0.74 : 0.29) : 0.42,
  }
}
