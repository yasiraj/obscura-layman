/* Dependency-free graph layout helpers: force simulation, radial, hierarchy, grouped. */

export interface Pt {
  x: number
  y: number
}

export interface NodeState extends Pt {
  vx: number
  vy: number
  /** Pinned by the analyst (dragged or explicitly pinned). */
  fixed: boolean
  /** 0..1 multiplier on movement; lets freshly added nodes settle while old ones hold still. */
  mobility: number
}

export interface SimEdge {
  s: number
  t: number
}

export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export const LINK_DIST = 150
const CHARGE = -1100
const CHARGE_MAX_D2 = 1100 * 1100
const GRAVITY = 0.045
const VELOCITY_DECAY = 0.42
/** Elliptical collision: nodes carry a label underneath, so they need more room sideways. */
const COLLIDE_R = 54
const COLLIDE_X_SCALE = 0.58
export const ALPHA_DECAY = 0.0228
export const ALPHA_MIN = 0.004

/** Deterministic pseudo-random in [0,1) from a string, so layouts are stable between sessions. */
export function hash01(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  h ^= h >>> 13
  h = Math.imul(h, 0x5bd1e995)
  h ^= h >>> 15
  return (h >>> 0) / 4294967296
}

/** One tick of a d3-style velocity-Verlet force simulation, mutating nodes in place. */
export function forceStep(nodes: NodeState[], edges: SimEdge[], alpha: number): void {
  const n = nodes.length
  if (n === 0) return
  const deg = new Array<number>(n).fill(0)
  for (const e of edges) {
    deg[e.s]++
    deg[e.t]++
  }

  // Springs
  for (const e of edges) {
    const a = nodes[e.s]
    const b = nodes[e.t]
    let dx = b.x + b.vx - a.x - a.vx
    let dy = b.y + b.vy - a.y - a.vy
    const d = Math.sqrt(dx * dx + dy * dy) || 1e-3
    const strength = 1 / Math.min(deg[e.s], deg[e.t])
    const l = ((d - LINK_DIST) / d) * alpha * strength * 0.9
    dx *= l
    dy *= l
    const bias = deg[e.s] / (deg[e.s] + deg[e.t])
    b.vx -= dx * bias
    b.vy -= dy * bias
    a.vx += dx * (1 - bias)
    a.vy += dy * (1 - bias)
  }

  // Many-body repulsion and label-aware collision
  for (let i = 0; i < n; i++) {
    const a = nodes[i]
    for (let j = i + 1; j < n; j++) {
      const b = nodes[j]
      let dx = b.x - a.x
      let dy = b.y - a.y
      let d2 = dx * dx + dy * dy
      if (d2 < 1) {
        dx = (hash01(`${i}:${j}`) - 0.5) * 2
        dy = (hash01(`${j}:${i}`) - 0.5) * 2
        d2 = dx * dx + dy * dy + 0.01
      }
      if (d2 < CHARGE_MAX_D2) {
        const w = (CHARGE * alpha) / d2
        a.vx += dx * w
        a.vy += dy * w
        b.vx -= dx * w
        b.vy -= dy * w
      }
      const ex = dx * COLLIDE_X_SCALE
      const ed = Math.sqrt(ex * ex + dy * dy)
      if (ed < COLLIDE_R) {
        const push = ((COLLIDE_R - ed) / (ed || 1)) * 0.35
        a.vx -= dx * push
        a.vy -= dy * push
        b.vx += dx * push
        b.vy += dy * push
      }
    }
  }

  // Centering gravity and integration
  for (const p of nodes) {
    if (p.fixed) {
      p.vx = 0
      p.vy = 0
      continue
    }
    p.vx -= p.x * GRAVITY * alpha
    p.vy -= p.y * GRAVITY * alpha
    p.vx *= 1 - VELOCITY_DECAY
    p.vy *= 1 - VELOCITY_DECAY
    p.x += p.vx * p.mobility
    p.y += p.vy * p.mobility
  }
}

/** Run the simulation synchronously; returns the alpha reached. */
export function runForce(nodes: NodeState[], edges: SimEdge[], ticks: number, alpha = 1): number {
  let a = alpha
  for (let i = 0; i < ticks && a > ALPHA_MIN; i++) {
    forceStep(nodes, edges, a)
    a *= 1 - ALPHA_DECAY
  }
  for (const p of nodes) {
    p.vx = 0
    p.vy = 0
  }
  return a
}

/** BFS depth from root within the given node ids. Unreachable nodes are absent. */
export function bfsDepths(
  ids: string[],
  adj: Map<string, Set<string>>,
  root: string | null,
): Map<string, number> {
  const inSet = new Set(ids)
  const depth = new Map<string, number>()
  const start = root && inSet.has(root) ? root : ids[0]
  if (!start) return depth
  depth.set(start, 0)
  const queue = [start]
  while (queue.length) {
    const cur = queue.shift() as string
    const d = depth.get(cur) as number
    for (const nb of adj.get(cur) ?? []) {
      if (inSet.has(nb) && !depth.has(nb)) {
        depth.set(nb, d + 1)
        queue.push(nb)
      }
    }
  }
  return depth
}

function layers(
  ids: string[],
  adj: Map<string, Set<string>>,
  root: string | null,
  sortKey: (id: string) => string,
): string[][] {
  const depth = bfsDepths(ids, adj, root)
  let maxD = 0
  for (const d of depth.values()) maxD = Math.max(maxD, d)
  const out: string[][] = Array.from({ length: maxD + 1 }, () => [])
  const orphans: string[] = []
  for (const id of ids) {
    const d = depth.get(id)
    if (d === undefined) orphans.push(id)
    else out[d].push(id)
  }
  if (orphans.length) out.push(orphans.sort((a, b) => sortKey(a).localeCompare(sortKey(b))))
  return out
}

/** Concentric rings by hop distance from root; children are ordered by their parent's angle. */
export function radialLayout(
  ids: string[],
  adj: Map<string, Set<string>>,
  root: string | null,
  sortKey: (id: string) => string,
): Map<string, Pt> {
  const pos = new Map<string, Pt>()
  const rings = layers(ids, adj, root, sortKey)
  const angle = new Map<string, number>()
  let prevR = 0
  rings.forEach((ring, d) => {
    if (d === 0 && ring.length === 1) {
      pos.set(ring[0], { x: 0, y: 0 })
      angle.set(ring[0], -Math.PI / 2)
      return
    }
    const parentAngle = (id: string): number => {
      let best = Infinity
      for (const nb of adj.get(id) ?? []) {
        const a = angle.get(nb)
        if (a !== undefined) best = Math.min(best, normAngle(a))
      }
      return best
    }
    const sorted = [...ring].sort((a, b) => {
      const pa = parentAngle(a)
      const pb = parentAngle(b)
      if (pa !== pb) return pa - pb
      return sortKey(a).localeCompare(sortKey(b))
    })
    const count = sorted.length
    const r = Math.max(prevR + 170, (count * 118) / (2 * Math.PI), d * 180)
    prevR = r
    const offset = d % 2 === 0 ? Math.PI / Math.max(count, 1) : 0
    sorted.forEach((id, i) => {
      const a = -Math.PI / 2 + offset + (2 * Math.PI * i) / count
      angle.set(id, a)
      pos.set(id, { x: Math.cos(a) * r, y: Math.sin(a) * r })
    })
  })
  return pos
}

function normAngle(a: number): number {
  const t = (a + Math.PI / 2) % (2 * Math.PI)
  return t < 0 ? t + 2 * Math.PI : t
}

/** Left-to-right layered layout by hop distance, ordered by neighbour barycenter to reduce crossings. */
export function hierarchyLayout(
  ids: string[],
  adj: Map<string, Set<string>>,
  root: string | null,
  sortKey: (id: string) => string,
): Map<string, Pt> {
  const pos = new Map<string, Pt>()
  const cols = layers(ids, adj, root, sortKey)
  const COL_GAP = 250
  const ROW_GAP = 76
  const MAX_ROWS = 16
  let x = 0
  cols.forEach((col, ci) => {
    const bary = (id: string): number => {
      let sum = 0
      let n = 0
      for (const nb of adj.get(id) ?? []) {
        const p = pos.get(nb)
        if (p) {
          sum += p.y
          n++
        }
      }
      return n ? sum / n : 0
    }
    const sorted =
      ci === 0 ? col : [...col].sort((a, b) => bary(a) - bary(b) || sortKey(a).localeCompare(sortKey(b)))
    // Very tall columns wrap into sub-columns.
    const sub = Math.ceil(sorted.length / MAX_ROWS)
    const rows = Math.ceil(sorted.length / sub)
    sorted.forEach((id, i) => {
      const sc = Math.floor(i / rows)
      const ri = i % rows
      const inThis = Math.min(rows, sorted.length - sc * rows)
      pos.set(id, { x: x + sc * 200, y: (ri - (inThis - 1) / 2) * ROW_GAP + (sc % 2) * (ROW_GAP / 2) })
    })
    x += COL_GAP + (sub - 1) * 200
  })
  // Centre horizontally around 0
  const shift = (x - COL_GAP) / 2
  for (const p of pos.values()) p.x -= shift
  return pos
}

export interface GroupHeader {
  key: string
  x: number
  y: number
  count: number
}

/** Columns grouped by kind, alphabetical within a column. */
export function groupedLayout(
  ids: string[],
  groupOf: (id: string) => string,
  groupOrder: string[],
  sortKey: (id: string) => string,
): { pos: Map<string, Pt>; headers: GroupHeader[] } {
  const pos = new Map<string, Pt>()
  const headers: GroupHeader[] = []
  const groups = new Map<string, string[]>()
  for (const id of ids) {
    const g = groupOf(id)
    const arr = groups.get(g) ?? []
    arr.push(id)
    groups.set(g, arr)
  }
  const order = [
    ...groupOrder.filter((g) => groups.has(g)),
    ...[...groups.keys()].filter((g) => !groupOrder.includes(g)),
  ]
  const MAX_ROWS = 12
  const ROW_GAP = 72
  const SUB_GAP = 175
  const GROUP_GAP = 210
  let x = 0
  let maxRows = 0
  const placed: { key: string; x0: number; width: number; rows: number; count: number }[] = []
  for (const g of order) {
    const members = (groups.get(g) ?? []).sort((a, b) => sortKey(a).localeCompare(sortKey(b)))
    const sub = Math.ceil(members.length / MAX_ROWS)
    const rows = Math.ceil(members.length / sub)
    maxRows = Math.max(maxRows, rows)
    members.forEach((id, i) => {
      const sc = Math.floor(i / rows)
      const ri = i % rows
      pos.set(id, { x: x + sc * SUB_GAP, y: ri * ROW_GAP })
    })
    placed.push({ key: g, x0: x, width: (sub - 1) * SUB_GAP, rows, count: members.length })
    x += (sub - 1) * SUB_GAP + GROUP_GAP
  }
  const totalW = x - GROUP_GAP
  const totalH = (maxRows - 1) * ROW_GAP
  for (const p of pos.values()) {
    p.x -= totalW / 2
    p.y -= totalH / 2
  }
  for (const g of placed) {
    headers.push({ key: g.key, x: g.x0 + g.width / 2 - totalW / 2, y: -totalH / 2 - 58, count: g.count })
  }
  return { pos, headers }
}

export function boundsOf(points: Iterable<Pt>): Bounds | null {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of points) {
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x > maxX) maxX = p.x
    if (p.y > maxY) maxY = p.y
  }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null
}
