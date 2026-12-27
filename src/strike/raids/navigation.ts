/** Geometry shared by the player's feet, AI, wayfinding, cameras and shot tests.
 * Every navigable segment has clearance for a human body. A closed door is
 * traversable on the route map only if it can actually be opened. */
import { clamp } from '../util'
import { type Bounds, type Block, type XYZ, type Plan, type Point, distance } from './layout'

export type Hit = { t: number; block: Block | null; normal: number }
export type Path = Point[]
export const radius = 0.31
const step = 0.4
const hiddenPanel = (p: Plan, b: Block) => {
  if (b.finish === 'door') return p.doors[b.slot!].open > 0.83
  return false
}
export function createNavigation(plan: Plan) {
  const { solid, width, depth, doors } = plan
  const cols = Math.round(width / step),
    rows = Math.round(depth / step)
  const area = cols * rows
  const nodes = Array.from({ length: area }, (_, n) => ({
    x: ((n % cols) + 0.5) * step,
    z: (Math.floor(n / cols) + 0.5) * step,
  }))
  const grid = new Uint8Array(area),
    prev = new Int32Array(area),
    fifo = new Int32Array(area)
  const steps = [-cols, 1, cols, -1, -cols + 1, cols + 1, cols - 1, -cols - 1]
  const box: Hit = { t: 1, block: null, normal: 0 }
  const panes = new Set<Block>()
  /** The movement grid never changes except for the powered shutters. */
  function fill() {
    grid.fill(1)
    for (const b of solid) {
      if (b.finish === 'door' && !doors[b.slot!].locked) continue
      if (b.y > 1.8) continue
      const min = Math.max(0, Math.ceil((b.x - b.w * 0.5 - radius) / step - 0.5))
      const max = Math.min(cols, Math.floor((b.x + b.w * 0.5 + radius) / step - 0.5) + 1)
      if (max <= min) continue
      const a = Math.max(0, Math.ceil((b.z - b.d * 0.5 - radius) / step - 0.5))
      const end = Math.min(rows, Math.floor((b.z + b.d * 0.5 + radius) / step - 0.5) + 1)
      for (let z = a; z < end; z++) grid.fill(0, z * cols + min, z * cols + max)
    }
  }
  fill()
  function unlock() {
    let changed = false
    for (const door of doors)
      if (door.locked) {
        door.locked = false
        changed = true
      }
    if (changed) fill()
  }
  /** Return the nearest free cell. Mission items sit on furniture, so the
   * closest point somebody can stand is often a step in front of the marker. */
  function nearest(p: Point) {
    const x = clamp(Math.floor(p.x / step), 0, cols - 1),
      z = clamp(Math.floor(p.z / step), 0, rows - 1)
    if (grid[z * cols + x]) return z * cols + x
    let n = -1,
      best = Infinity
    for (let r = 1; r <= 8 && n < 0; r++)
      for (let j = Math.max(0, z - r); j <= Math.min(rows - 1, z + r); j++)
        for (let i = Math.max(0, x - r); i <= Math.min(cols - 1, x + r); i++) {
          const u = j * cols + i
          if (!grid[u]) continue
          const cost = distance(p, nodes[u])
          if (cost < best) {
            n = u
            best = cost
          }
        }
    return n
  }
  function route(from: Point, to: Point, allowDoors = true): Path {
    const first = nearest(from),
      end = nearest(to)
    if (first < 0 || end < 0) return []
    if (clear(from, to, radius, allowDoors)) return [{ x: to.x, z: to.z }]
    // Bidirectional travel is permitted on all walkable edges. Search from
    // the destination so the chain runs forwards without allocating parents.
    prev.fill(-1)
    prev[end] = end
    fifo[0] = end
    let read = 0,
      write = 1
    while (read < write && prev[first] < 0) {
      const n = fifo[read++]
      for (let i = 0; i < 8; i++) {
        const m = n + steps[i]
        if (!grid[m] || prev[m] >= 0) continue
        if (i >= 4 && (!grid[n + steps[i - 4]] || !grid[n + steps[(i - 3) % 4]])) continue
        if (!allowDoors && doors.some((d) => d.open <= 0.83 && inside(d.panel, nodes[m], radius))) continue
        prev[m] = n
        fifo[write++] = m
      }
    }
    if (prev[first] < 0) return []
    // Pull taut through the corners. A diagonal is never allowed to cut a
    // wall or a shelf even if it happens to step over the edge of two cells.
    const path: Point[] = []
    let here = from,
      n = first,
      last = n
    while (n !== end) {
      n = prev[n]
      if (!clear(here, nodes[n], radius - 0.006, allowDoors)) {
        if (here !== nodes[last]) path.push(nodes[last])
        here = nodes[last]
      }
      last = n
    }
    path.push(clear(here, to, radius - 0.006, allowDoors) ? { x: to.x, z: to.z } : nodes[end])
    return path
  }
  function inside(b: Bounds, p: Point, r: number) {
    return Math.abs(b.x - p.x) < b.w * 0.5 + r && Math.abs(b.z - p.z) < b.d * 0.5 + r
  }
  /** Cull by segment bounds before intersecting the two expanded slabs. */
  function clear(a: Point, b: Point, r = radius, allowDoors = false) {
    const dx = b.x - a.x,
      dz = b.z - a.z
    const x = (a.x + b.x) * 0.5,
      z = (a.z + b.z) * 0.5,
      w = Math.abs(dx) * 0.5 + r,
      d = Math.abs(dz) * 0.5 + r
    const invX = 1 / (dx || 1e-12),
      invZ = 1 / (dz || 1e-12)
    for (const item of solid) {
      if (Math.abs(item.x - x) >= item.w * 0.5 + w || Math.abs(item.z - z) >= item.d * 0.5 + d || item.y > 1.8)
        continue
      if (item.finish === 'door' && (hiddenPanel(plan, item) || (allowDoors && !doors[item.slot!].locked)))
        continue
      const ox = item.x - a.x,
        oz = item.z - a.z,
        sx = (item.w * 0.5 + r) * (dx < 0 ? -1 : 1),
        sz = (item.d * 0.5 + r) * (dz < 0 ? -1 : 1)
      if (Math.max(0, (ox - sx) * invX, (oz - sz) * invZ) < Math.min(1, (ox + sx) * invX, (oz + sz) * invZ))
        return false
    }
    return true
  }
  /** Slide along walls with a swept circle split into small increments. */
  function move(p: Point, dx: number, dz: number, r = radius) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.14))
    dx /= steps
    dz /= steps
    for (let i = 0; i < steps; i++) {
      p.x += dx
      p.z += dz
      for (const b of solid) {
        if (
          Math.abs(p.x - b.x) > b.w * 0.5 + r ||
          Math.abs(p.z - b.z) > b.d * 0.5 + r ||
          b.y > 1.8 ||
          hiddenPanel(plan, b)
        )
          continue
        const xx = p.x - clamp(p.x, b.x - b.w * 0.5, b.x + b.w * 0.5),
          zz = p.z - clamp(p.z, b.z - b.d * 0.5, b.z + b.d * 0.5)
        const len = Math.sqrt(xx * xx + zz * zz)
        if (len >= r) continue
        if (!len) {
          p.x -= dx
          p.z -= dz
          break
        }
        const push = r / len - 1
        p.x += xx * push
        p.z += zz * push
      }
    }
  }
  /** Clips a finite ray, returning a reused record. Signed axis numbers
   * describe which face was touched. Transparent panes still stop a round. */
  function cast(a: XYZ, b: XYZ, glass = true, ignore?: Block) {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      dz = b.z - a.z
    const x = (a.x + b.x) * 0.5,
      z = (a.z + b.z) * 0.5,
      w = Math.abs(dx) * 0.5,
      d = Math.abs(dz) * 0.5
    const low = Math.min(a.y, b.y),
      high = Math.max(a.y, b.y)
    const invX = 1 / (dx || 1e-12),
      invY = 1 / (dy || 1e-12),
      invZ = 1 / (dz || 1e-12)
    box.t = 1
    box.block = null
    box.normal = 0
    for (const item of solid) {
      if (item === ignore || Math.abs(item.x - x) > item.w * 0.5 + w || Math.abs(item.z - z) > item.d * 0.5 + d)
        continue
      if (item.finish === 'glass' && (!glass || panes.has(item))) continue
      const base = item.finish === 'door' ? doors[item.slot!].open * item.h : item.y
      if (base > high || item.y + item.h < low) continue
      const sx = item.w * (dx < 0 ? -0.5 : 0.5),
        sz = item.d * (dz < 0 ? -0.5 : 0.5)
      const ox = item.x - a.x,
        oz = item.z - a.z
      const tx = (ox - sx) * invX,
        ty = ((dy < 0 ? item.y + item.h : base) - a.y) * invY,
        tz = (oz - sz) * invZ
      const enter = Math.max(tx, ty, tz, 0)
      if (
        enter >= box.t ||
        enter > Math.min((ox + sx) * invX, ((dy < 0 ? base : item.y + item.h) - a.y) * invY, (oz + sz) * invZ)
      )
        continue
      box.t = enter
      box.block = item
      box.normal = tx === enter ? (dx < 0 ? 1 : -1) : ty === enter ? (dy < 0 ? 2 : -2) : dz < 0 ? 3 : -3
    }
    if (dy < 0 && b.y < 0 && -a.y * invY < box.t) {
      box.t = -a.y * invY
      box.normal = 2
      box.block = null
    }
    if (dy > 0 && b.y > plan.size) {
      const t = (plan.size - a.y) * invY
      if (
        t > 0 &&
        t < box.t &&
        plan.cells.some(
          (c) => c.inside && Math.abs(c.x - a.x - t * dx) <= 4 && Math.abs(c.z - a.z - t * dz) <= 4,
        )
      ) {
        box.t = t
        box.normal = -2
        box.block = null
      }
    }
    return box
  }
  const visible = (a: XYZ, b: XYZ, ignore?: Block) => cast(a, b, false, ignore).t > 0.9999
  return { route, clear, move, cast, visible, unlock, panes }
}
export type Navigation = ReturnType<typeof createNavigation>
