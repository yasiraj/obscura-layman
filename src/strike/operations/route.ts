/** Picks a drive through the road network: long sweeps, few tight turns, never straight back. */
import * as T from 'three'
import type { Paths } from '../contract'
import { angle, random } from '../util'

type Walk = { points: { x: number; z: number }[]; length: number; score: number }
const TRIES = 120

export function makeRoute(roads: Paths, seed: number, metres: number): T.Vector3[] {
  const rnd = random(seed)
  const { nodes, links } = roads
  const starts = nodes.map((_, i) => i).filter((i) => links[i]?.length)
  if (!starts.length || !(metres > 0)) return []
  let best: Walk | null = null
  for (let n = 0; n < TRIES; n++) {
    const walk = wander(starts[Math.floor(rnd() * starts.length)])
    if (!best || walk.score > best.score) best = walk
  }
  return best!.points.map((p) => new T.Vector3(p.x, 0, p.z))

  function wander(start: number): Walk {
    const points = [{ x: nodes[start].x, z: nodes[start].z }]
    const used = new Set<string>()
    const seen = new Set([start])
    /** Where each turn happened and how far it turned, to spot a U turn made in two halves */
    const turns: { at: number; by: number }[] = []
    let here = start,
      last = -1,
      heading = 0,
      length = 0,
      score = rnd() * 40
    while (length < metres - 0.01) {
      const a = nodes[here]
      const options: { to: number; h: number; by: number; w: number }[] = []
      for (const to of links[here]) {
        const b = nodes[to]
        if (to === last || used.has(here + '>' + to) || used.has(to + '>' + here)) continue
        if (Math.hypot(b.x - a.x, b.z - a.z) < 0.01) continue
        const h = Math.atan2(b.x - a.x, a.z - b.z)
        const by = last < 0 ? 0 : angle(h - heading)
        const recent = turns.reduce((s, t) => (length - t.at < 70 ? s + t.by : s), by)
        if (Math.abs(by) > 2.2 || Math.abs(recent) > 2.45) continue
        const sharp = Math.abs(by)
        let w = sharp < 0.35 ? 3 : sharp < 1.75 ? 1 : 0.08
        if (seen.has(to)) w *= 0.12
        if (links[to].length < 2) w *= 0.05
        options.push({ to, h, by, w })
      }
      if (!options.length) break
      let pick = rnd() * options.reduce((s, o) => s + o.w, 0)
      const go = options.find((o) => (pick -= o.w) <= 0) ?? options[options.length - 1]
      const b = nodes[go.to]
      const d = Math.hypot(b.x - a.x, b.z - a.z),
        share = Math.min(1, (metres - length) / d)
      points.push({ x: a.x + (b.x - a.x) * share, z: a.z + (b.z - a.z) * share })
      if (Math.abs(go.by) > 0.02) turns.push({ at: length, by: go.by })
      if (seen.has(go.to)) score -= 70
      if (Math.abs(go.by) > 1.9) score -= 90
      used.add(here + '>' + go.to)
      seen.add(go.to)
      length += d * share
      last = here
      here = go.to
      heading = go.h
    }
    // Full length first, then a few real corners and ground covered.
    const corners = turns.filter((t) => Math.abs(t.by) > 0.6).length
    const wanted = Math.max(1, metres / 320)
    const end = points[points.length - 1]
    score += length * 2 - Math.abs(corners - wanted) * 45
    score += Math.hypot(end.x - points[0].x, end.z - points[0].z) * 0.35
    return { points, length, score }
  }
}
