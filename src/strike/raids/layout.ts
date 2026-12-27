import { random } from '../util'
import type { Prop, PropKind } from './art'
import type { Raid } from './campaign'

export const bay = 8
export type Point = { x: number; z: number }
export type XYZ = Point & { y: number }
export type Bounds = XYZ & { w: number; h: number; d: number }
export type Finish =
  | 'asphalt'
  | 'snow'
  | 'soil'
  | 'tile'
  | 'oak'
  | 'slab'
  | 'steel'
  | 'plaster'
  | 'stone'
  | 'siding'
  | 'roof'
  | 'glass'
  | 'rail'
  | 'door'
  | 'prop'
  | 'terminal'
  | 'file'
export type Block = Bounds & { finish: Finish; cell: string; slot?: number }
export type Aperture = Point & {
  from: string
  to: string
  across: boolean
  width: number
  base: number
  height: number
  kind: 'door' | 'shutter' | 'arch' | 'window' | 'gate'
}
export interface Door extends Aperture {
  panel: Block
  locked: boolean
  open: number
  moving: boolean
}
export interface Room extends Point {
  at: string
  code: string
  label: string
  inside: boolean
  set: string
  floor: Finish
  size: number
}
export type Plan = ReturnType<typeof makeLayout>
export const coords = (at: string) => ({ x: (at.charCodeAt(0) - 64.5) * bay, z: (Number(at[1]) - 0.5) * bay })
export const cellName = (x: number, z: number) => String.fromCharCode(65 + x) + (z + 1)
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
export const bearing = (a: Point, b: Point) => Math.atan2(b.x - a.x, a.z - b.z)
export const roomAt = (p: Point) => cellName(Math.floor(p.x / bay), Math.floor(p.z / bay))
export const center = (b: Bounds): XYZ => ({ x: b.x, y: b.y + b.h / 2, z: b.z })
export const indexFor = (k: string) => k.charCodeAt(0) * 319 + Number(k[1]) * 133

type Piece = [PropKind, number, number, number, number, number, number?]
/** Furnish the sides and corners. Doorways, sight lines, and human approach
 * paths down the centre stay open. The first axis of a vehicle is its width. */
function furnishings(name: string, rand: () => number): Piece[] {
  const desk: Piece = ['desk', -2.02, -2.18, 2.12, 1.32, 1.18]
  const file: Piece = ['locker', 2.65, -3.22, 1.54, 2.06, 0.62]
  const plant: Piece = ['plant', -3.08, 2.8, 0.8, 1.76, 0.83]
  const fire: Piece = ['extinguisher', -2.04, 3.5, 0.24, 0.82, 0.3, 2]
  const small: Piece = ['crate', 2.34, -2.21, 1.17, 1.03, 1.15]
  const cart: Piece = ['trolley', 2.38, 2.55, 1.28, 1.08, 0.65, 3]
  const sofa: Piece = ['sofa', -2.84, -1.99, 2.23, 1.02, 1, 1]
  const boxes: Piece = ['pallet', -2.12, 2.04, 1.7, 1.65, 1.4]
  const light: Piece = ['lamp', 3.12, -3.1, 0.5, 2.5, 0.5]
  const high: Piece = ['shelves', 2.93, -2.04, 2.66, 2.28, 0.81, 3]
  switch (name) {
    case 'yard':
      return [['barrier', -2.1, -1.8, 2.54, 1.03, 0.54], ['drums', 2.26, 2.14, 1.67, 1.15, 1.28], light]
    case 'cargo':
      return [
        small,
        boxes,
        ['crate', -2.65, -1.95, 1.84, 1.21 + rand() * 0.82, 1.68],
        ['drums', 2.48, 2.41, 1.9, 1.05, 1.29],
      ]
    case 'rail':
      return [
        ['barrier', -2.22, -2.8, 2.5, 0.94, 0.6],
        ['equipment', 2.52, 2.48, 1.5, 1, 1.12],
      ]
    case 'car':
      return [
        ['car', -2.39, 0, 1.94, 1.54, 4.5, 2],
        ['barrier', 2.2, -2.1, 1.97, 0.8, 0.58],
      ]
    case 'ambulance':
    case 'truck':
    case 'coach':
      return [
        ['truck', 2.18, 0, 2.34, name === 'coach' ? 3.34 : 2.97, 6.07, rand() > 0.5 ? 0 : 2],
        ['barrier', -2.32, -2.38, 1.82, 0.97, 0.57],
      ]
    case 'work':
      return [desk, file, plant, ['table', 2.23, 2.25, 1.8, 0.86, 0.9, 2]]
    case 'seat':
    case 'bench':
    case 'waiting':
    case 'lobby':
      return [
        sofa,
        plant,
        ['sofa', 2.8, 1.82, 2.3, 0.94, 1, 3],
        name === 'lobby' ? file : ['table', 2.5, -2.76, 1.85, 0.79, 0.85, 3],
      ]
    case 'medical':
      return [
        ['bed', -2.22, -2.01, 1.16, 1.1, 2.58],
        ['bed', 2.16, -2.08, 1.16, 1.14, 2.44],
        ['equipment', -3.26, 2.39, 0.84, 1.52, 0.63, 1],
        cart,
        fire,
      ]
    case 'lab':
      return [desk, high, cart, ['locker', -3.35, 2.45, 1.95, 2.01, 0.52, 1]]
    case 'plant':
    case 'mast':
      return [
        ['generator', -2.14, 2.12, 2.56, 1.85, 1.72, 2],
        ['pipes', 2.92, -2.09, 2.7, 2.78, 0.81, 3],
        ['equipment', -2.59, -2.01, 1.42, 1.47, 1.33],
        fire,
      ]
    case 'pipe':
      return [['pipes', -3.25, 0, 5.7, 2.96, 1.06, 1], ['pipes', 2.52, 1.98, 2.8, 1.86, 1.31, 3], file]
    case 'press':
      return [
        ['generator', -2.27, 0.4, 4.4, 1.64, 1.86, 1],
        ['equipment', 2.75, -1.98, 1.88, 1.65, 1.56, 3],
        ['pallet', 2.44, 2.32, 1.43, 1.4, 1.08],
      ]
    case 'archive':
    case 'stack':
      return [
        high,
        ['shelves', -2.73, -1.84, 2.56, 2.51, 0.97, 1],
        ['shelves', -2.73, 1.89, 2.49, 2.29, 0.96, 1],
        name === 'archive' ? cart : (small.map((n, i) => (i === 2 ? 1.92 : n)) as Piece),
      ]
    case 'console':
      return [
        ['console', -2.27, -1.95, 2.15, 1.59, 1.12],
        ['equipment', 2.92, 1.82, 1.82, 2.11, 0.91, 3],
        fire,
        file,
      ]
    case 'lodge':
    case 'villa':
      return [sofa, ['table', 2.07, -2.21, 1.98, 1.04, 1.21], plant, ['sofa', 2.12, 2.73, 2.52, 0.88, 1.03, 2]]
    case 'cabin':
      return [['bed', -2.3, -1.7, 1.7, 1.02, 2.43], file, ['table', 2.65, 2.25, 1.84, 0.88, 0.86, 3], plant]
    case 'timber':
      return [high, boxes, ['crate', -2.3, -2.27, 1.44, 1.32, 1.6], cart]
    case 'glass':
    case 'garden':
    case 'tree':
      return [
        ['planter', -2.14, 2.52, 2.41, 1.43, 1.08],
        ['plant', -2.28, -2.27, 1.61, 2.57, 1.59],
        ['plant', 2.45, 2.31, 1.46, 2.27, 1.55],
        ['planter', 2.75, -2.01, 2.67, 1.57, 1.13, 3],
      ]
    case 'terminal':
    case 'bags':
      return [
        ['luggage', -2.37, -2.56, 1.6, 1.26, 1.18],
        ['sofa', 2.18, -1.98, 2.88, 0.83, 0.88],
        ['sofa', 2.18, 1.88, 2.88, 0.83, 0.88, 2],
        name === 'bags' ? boxes : plant,
      ]
    case 'crate':
      return [small, boxes]
    default:
      return []
  }
}

export function makeLayout(raid: Raid) {
  const cells: Room[] = []
  const byCell = new Map<string, Room>()
  const width = raid.layout[0].length * bay,
    depth = raid.layout.length * bay
  const size =
    raid.id === 'glass'
      ? 5.8
      : ['cold', 'pumps', 'departures', 'dock', 'rail'].includes(raid.id)
        ? 4.65
        : raid.id === 'archive'
          ? 3.25
          : 3.7
  const shell: Block[] = [],
    solid: Block[] = [],
    props: Prop[] = [],
    apertures: Aperture[] = [],
    doors: Door[] = []
  const profiles = new Map<string, string>()
  const routes = new Map<string, string>()
  const rand = random(raid.seed)
  const wood = ['estate', 'refuge'].includes(raid.id)
  const industrial = ['cold', 'pumps', 'dock', 'rail', 'pier', 'ridge'].includes(raid.id)
  for (const s of raid.set.split(' ')) {
    const [k, cs] = s.split(':')
    for (const at of cs.split(',')) profiles.set(at, k)
  }
  for (const s of raid.passages.split(' ')) {
    routes.set(s.slice(0, 4), s[4] || 'd')
    routes.set(s.slice(2, 4) + s.slice(0, 2), s[4] || 'd')
  }
  const box = (
    cell: string,
    finish: Finish,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    obstacle = true,
  ) => {
    const b: Block = { x, y, z, w, h, d, cell, finish }
    shell.push(b)
    if (obstacle) solid.push(b)
    return b
  }
  for (const [j, row] of raid.layout.entries())
    for (const [i, code] of [...row].entries()) {
      if (code === '~' || code === '#') continue
      const at = cellName(i, j),
        inside = code !== '.'
      const set = profiles.get(at) ?? ''
      const { x, z } = coords(at)
      const floor: Finish = inside
        ? wood
          ? 'oak'
          : industrial
            ? 'slab'
            : 'tile'
        : raid.id === 'ridge'
          ? 'snow'
          : raid.id === 'refuge'
            ? 'soil'
            : wood || raid.id === 'glass'
              ? 'slab'
              : 'asphalt'
      const room: Room = {
        at,
        code,
        inside,
        x,
        z,
        set,
        floor,
        label: inside ? raid.names[code] : raid.outdoors,
        size,
      }
      cells.push(room)
      byCell.set(at, room)
      box(at, floor, x, -0.18, z, bay, 0.18, bay, false)
      if (inside) box(at, 'roof', x, size, z, bay, 0.22, bay, false)
      const propRand = random(raid.seed * 23 + indexFor(at))
      const rotate = Math.floor(propRand() * 4)
      for (const [kind, dx, dz, w, h, d, q = 0] of furnishings(set, propRand)) {
        const px = x + [dx, dz, -dx, -dz][rotate],
          pz = z + [dz, -dx, -dz, dx][rotate]
        const quarter = (q + rotate) % 4
        // Nobody leaves a sofa in the rain.
        const p = {
          x: px,
          y: 0,
          z: pz,
          w,
          h,
          d,
          yaw: (quarter * Math.PI) / 2,
          kind: !inside && kind === 'sofa' ? (industrial ? 'barrier' : 'planter') : kind,
          variant: Math.floor(propRand() * 6),
        }
        // A way through a wall stays clear on both sides.
        const wide = quarter % 2 ? d : w,
          deep = quarter % 2 ? w : d
        const blocks = [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ].some(([u, v]) => {
          if (!routes.has(at + cellName(x / bay - 0.5 + u, z / bay - 0.5 + v))) return false
          const fx = x + u * 3.35,
            fz = z + v * 3.35
          return (
            Math.abs(px - fx) < wide / 2 + (u ? 0.65 : 0.55) && Math.abs(pz - fz) < deep / 2 + (u ? 0.55 : 0.65)
          )
        })
        if (blocks) continue
        props.push(p)
        solid.push({
          x: px,
          y: 0,
          z: pz,
          w: quarter % 2 ? d : w,
          h,
          d: quarter % 2 ? w : d,
          cell: at,
          finish: 'prop',
          slot: props.length - 1,
        })
      }
    }
  for (const room of cells) {
    const { x, z, at, inside } = room
    for (const [u, v] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ]) {
      const i = x / bay - 0.5 + u,
        j = z / bay - 0.5 + v
      const to = cellName(i, j),
        next = byCell.get(to)
      if (next && (u < 0 || v < 0 || next.code === room.code)) continue
      const border = !next,
        coast = raid.layout[j]?.[i] === '~',
        outside = inside !== !!next?.inside
      const across = u === 0
      const ax = x + u * 4,
        az = z + v * 4
      const panel = (
        style: Finish,
        offset: number,
        length: number,
        base: number,
        h: number,
        thickness = 0.26,
        collide = true,
      ) =>
        box(
          at,
          style,
          ax + (across ? offset : 0),
          base,
          az + (across ? 0 : offset),
          across ? length : thickness,
          h,
          across ? thickness : length,
          collide,
        )
      if (border && !inside) {
        panel(
          coast ? 'rail' : wood || raid.id === 'ridge' || raid.id === 'glass' ? 'stone' : 'siding',
          0,
          bay,
          0,
          coast ? 1.12 : wood || raid.id === 'ridge' || raid.id === 'glass' ? 1.54 : 2.67,
          0.24,
        )
        continue
      }
      const wall: Finish =
        outside && industrial
          ? rand() < 0.48
            ? 'siding'
            : 'stone'
          : wood && raid.id === 'refuge'
            ? 'oak'
            : industrial
              ? 'stone'
              : 'plaster'
      const portal = routes.get(at + to)
      const window = !portal && outside && rand() < raid.window
      if (!portal && !window) {
        panel(wall, 0, bay, 0, size)
        continue
      }
      const kind: Aperture['kind'] = window
        ? 'window'
        : portal === '!'
          ? 'shutter'
          : portal === '+'
            ? 'arch'
            : portal === '='
              ? 'gate'
              : 'door'
      const conservatory = raid.id === 'glass'
      const base = window ? (conservatory ? 0.44 : 0.97) : 0
      const breadth = window
        ? conservatory
          ? 6.84
          : wood
            ? 3.89
            : 3.14
        : kind === 'gate'
          ? 3.94
          : kind === 'arch'
            ? 2.56
            : kind === 'shutter'
              ? 2.36
              : 1.65
      const height = window
        ? size - base - (conservatory ? 0.46 : 0.74)
        : kind === 'gate'
          ? Math.min(size - 0.23, 3.62)
          : kind === 'arch'
            ? 2.78
            : 2.36
      const widthSide = (bay - breadth) / 2
      for (const sign of [-1, 1]) panel(wall, (sign * (bay - widthSide)) / 2, widthSide, 0, size)
      if (base) panel(wall, 0, breadth, 0, base)
      panel(wall, 0, breadth, base + height, size - base - height)
      const opening = { x: ax, z: az, from: at, to, across, width: breadth, base, height, kind }
      apertures.push(opening)
      if (window) panel('glass', 0, breadth, base, height, 0.036)
      if (kind === 'door' || kind === 'shutter') {
        const b: Block = {
          x: ax,
          y: 0,
          z: az,
          w: across ? breadth : 0.09,
          h: height,
          d: across ? 0.09 : breadth,
          finish: 'door',
          cell: at,
          slot: doors.length,
        }
        doors.push({ ...opening, panel: b, locked: kind === 'shutter', open: 0, moving: false })
        solid.push(b)
      }
    }
  }
  const items = [...raid.orders, raid.extra].map((o, index) => {
    const { x, z } = coords(o.at)
    const kind = 'kind' in o ? o.kind : 'extra'
    const person = kind === 'rescue' || kind === 'arrest'
    const file = kind === 'collect' || kind === 'extra'
    const box: Block = {
      x,
      y: 0,
      z: z - 1.54,
      w: file ? 1.28 : 0.88,
      h: file ? 0.91 : 1.39,
      d: file ? 0.67 : 0.58,
      cell: o.at,
      finish: file ? 'file' : 'terminal',
      slot: index,
    }
    if (!person) solid.push(box)
    // Approach from the panel face. The recess between its back and a shelving
    // unit may be reachable by a ray but is too tight for an operator.
    return {
      x,
      z: person ? z : box.z + box.d / 2 + 0.12,
      at: o.at,
      label: 'task' in o ? o.task : o.label,
      kind,
      index,
      box,
      person,
    }
  })
  return {
    raid,
    width,
    depth,
    size,
    cells,
    byCell,
    solid,
    shell,
    props,
    doors,
    apertures,
    items,
    start: coords(raid.start),
    exit: coords(raid.exit),
  }
}
