/* Shortest-path and object search helpers. Pure functions: no React, no DOM. */
import type { Entity } from '../model'

export interface PathEdge {
  key: string
  source: string
  target: string
  label: string
}

/** One association on a hop. `forward` is true when it was recorded in the direction of travel. */
export interface HopLink {
  key: string
  label: string
  forward: boolean
}

export interface Hop {
  from: string
  to: string
  /** Every association between the two objects, in recorded order. */
  links: HopLink[]
}

export type PathResult =
  { status: 'same' } | { status: 'none' } | { status: 'found'; ids: string[]; hops: Hop[]; routes: number }

/**
 * Breadth-first shortest path. Associations are walked either way, but each hop keeps the direction
 * and label that were recorded. Equal-length routes resolve by link order, so the answer is stable;
 * `routes` is how many equally short ones exist.
 */
export function findPath(edges: PathEdge[], from: string, to: string): PathResult {
  if (from === to) return { status: 'same' }
  const adj = new Map<string, Set<string>>()
  const join = (a: string, b: string) => {
    const set = adj.get(a)
    if (set) set.add(b)
    else adj.set(a, new Set([b]))
  }
  for (const e of edges) {
    if (e.source === e.target) continue
    join(e.source, e.target)
    join(e.target, e.source)
  }

  const depth = new Map([[from, 0]])
  const routes = new Map([[from, 1]])
  const previous = new Map<string, string>()
  const queue = [from]
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i]
    const d = depth.get(at)!
    if (d >= (depth.get(to) ?? Infinity)) break
    for (const next of adj.get(at) ?? []) {
      const seen = depth.get(next)
      if (seen === undefined) {
        depth.set(next, d + 1)
        routes.set(next, routes.get(at)!)
        previous.set(next, at)
        queue.push(next)
      } else if (seen === d + 1) routes.set(next, routes.get(next)! + routes.get(at)!)
    }
  }
  if (!depth.has(to)) return { status: 'none' }

  const ids = [to]
  while (ids[0] !== from) ids.unshift(previous.get(ids[0])!)
  const hops = ids.slice(1).map((b, i): Hop => {
    const a = ids[i]
    return {
      from: a,
      to: b,
      links: edges
        .filter((e) => (e.source === a && e.target === b) || (e.source === b && e.target === a))
        .map((e) => ({ key: e.key, label: e.label, forward: e.source === a })),
    }
  })
  return { status: 'found', ids, hops, routes: routes.get(to)! }
}

/** Rank objects by name, then id, then subtitle or kind. */
export function searchObjects(entities: Entity[], query: string, limit = 8): Entity[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const scored: { e: Entity; s: number }[] = []
  for (const e of entities) {
    const name = e.name.toLowerCase()
    let s = -1
    if (name.startsWith(q)) s = 0
    else if (name.includes(q)) s = 1
    else if (e.id.toLowerCase().includes(q)) s = 2
    else if (e.subtitle?.toLowerCase().includes(q) || e.kind.includes(q)) s = 3
    if (s >= 0) scored.push({ e, s })
  }
  return scored
    .sort((a, b) => a.s - b.s || a.e.name.localeCompare(b.e.name))
    .slice(0, limit)
    .map((r) => r.e)
}
