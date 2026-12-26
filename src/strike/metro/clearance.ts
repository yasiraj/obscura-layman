/**
 * Whether a point, or a straight walk, is on a carriageway. Laying out a city's pavements asks this about
 * millions of points, one for every metre of every walk, so the answer is made cheap without changing it.
 */
import { clamp, lerp } from '../util'

type Spot = { x: number; z: number }

/** `Math.hypot(dx, dz) < r` for r above 0, paying for the root only within a hair of the edge itself */
const within = (dx: number, dz: number, r: number) => {
  const q = dx * dx + dz * dz,
    r2 = r * r
  return q < r2 * 0.999999999 || (q <= r2 * 1.000000001 && Math.hypot(dx, dz) < r)
}

/** Squared distance from (x, z) to the line that starts at (ax, az) and runs (dx, dz) */
function gapTo(x: number, z: number, ax: number, az: number, dx: number, dz: number) {
  const px = x - ax,
    pz = z - az,
    run = dx * dx + dz * dz,
    t = run ? clamp((px * dx + pz * dz) / run) : 0,
    ex = px - dx * t,
    ez = pz - dz * t
  return ex * ex + ez * ez
}

/**
 * `beside(j, k)` says that streets j and k lie along one another and make one carriageway. No street's half
 * width plus the margin asked may pass 12 m, which is as far as a street is filed round itself.
 */
export function clearance(
  nodes: Spot[],
  edges: { a: number; b: number; half: number }[],
  turning: Map<number, number>,
  beside: (j: number, k: number) => boolean,
) {
  // Streets by 40 m cell
  const cells = new Map<number, number[]>()
  const cell = (x: number, z: number) => Math.floor(x / 40) * 4096 + Math.floor(z / 40)
  // Each street as where it starts, its run, the run squared and its half width, ready as plain numbers.
  const lines = new Float64Array(edges.length * 6)
  edges.forEach((e, k) => {
    const a = nodes[e.a],
      b = nodes[e.b],
      dx = b.x - a.x,
      dz = b.z - a.z
    lines.set([a.x, a.z, dx, dz, dx * dx + dz * dz, e.half], k * 6)
    for (let i = Math.floor((Math.min(a.x, b.x) - 12) / 40); i <= (Math.max(a.x, b.x) + 12) / 40; i++)
      for (let j = Math.floor((Math.min(a.z, b.z) - 12) / 40); j <= (Math.max(a.z, b.z) + 12) / 40; j++) {
        const list = cells.get(i * 4096 + j)
        list ? list.push(k) : cells.set(i * 4096 + j, [k])
      }
  })
  const circles = [...turning].map(([n, r]) => ({ x: nodes[n].x, z: nodes[n].z, r }))

  const onStreet = (k: number, x: number, z: number, margin: number) => {
    const i = k * 6,
      px = x - lines[i],
      pz = z - lines[i + 1],
      dx = lines[i + 2],
      dz = lines[i + 3],
      t = clamp((px * dx + pz * dz) / lines[i + 4])
    return within(px - dx * t, pz - dz * t, lines[i + 5] + margin)
  }
  /** `but` leaves out that street and any that lie along it */
  const onRoad = (x: number, z: number, margin: number, but = -1) => {
    for (const k of cells.get(cell(x, z)) ?? []) {
      if (but >= 0 && (k === but || beside(k, but))) continue
      if (onStreet(k, x, z, margin)) return true
    }
    for (const c of circles) if (within(x - c.x, z - c.z, c.r + margin)) return true
    return false
  }

  /** Whether the line a-b comes within `reach` of the middle line of street k */
  const passes = (a: Spot, b: Spot, k: number, reach: number) => {
    const i = k * 6,
      x = lines[i],
      z = lines[i + 1],
      dx = lines[i + 2],
      dz = lines[i + 3],
      rx = b.x - a.x,
      rz = b.z - a.z,
      den = rx * dz - rz * dx
    if (den) {
      const t = ((x - a.x) * dz - (z - a.z) * dx) / den,
        u = ((x - a.x) * rz - (z - a.z) * rx) / den
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true
    }
    const r = reach * reach
    return (
      gapTo(a.x, a.z, x, z, dx, dz) <= r ||
      gapTo(b.x, b.z, x, z, dx, dz) <= r ||
      gapTo(x, z, a.x, a.z, rx, rz) <= r ||
      gapTo(x + dx, z + dz, a.x, a.z, rx, rz) <= r
    )
  }
  const seen = new Int32Array(edges.length),
    close: number[] = [],
    rings: typeof circles = []
  let asked = 0
  /** Whether no step of a metre along a-b is on a carriageway */
  const clear = (a: Spot, b: Spot, margin = 0.6, but = -1) => {
    // Only a street or circle that comes within reach of the line can be under one of its steps. Gather those
    // first: most lines have none, and need no steps at all. (The spare 1 µm covers rounding.)
    close.length = rings.length = 0
    asked++
    for (let i = Math.floor(Math.min(a.x, b.x) / 40); i <= Math.floor(Math.max(a.x, b.x) / 40); i++)
      for (let j = Math.floor(Math.min(a.z, b.z) / 40); j <= Math.floor(Math.max(a.z, b.z) / 40); j++)
        for (const k of cells.get(i * 4096 + j) ?? []) {
          if (seen[k] === asked) continue
          seen[k] = asked
          if (but >= 0 && (k === but || beside(k, but))) continue
          if (passes(a, b, k, lines[k * 6 + 5] + margin + 1e-6)) close.push(k)
        }
    for (const c of circles)
      if (gapTo(c.x, c.z, a.x, a.z, b.x - a.x, b.z - a.z) <= (c.r + margin + 1e-6) ** 2) rings.push(c)
    if (!close.length && !rings.length) return true
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)))
    for (let i = 0; i <= n; i++) {
      const x = lerp(a.x, b.x, i / n),
        z = lerp(a.z, b.z, i / n)
      for (const k of close) if (onStreet(k, x, z, margin)) return false
      for (const c of rings) if (within(x - c.x, z - c.z, c.r + margin)) return false
    }
    return true
  }

  return {
    /** The streets filed round (x, z), if there are any */
    near: (x: number, z: number) => cells.get(cell(x, z)),
    onRoad,
    clear,
  }
}
