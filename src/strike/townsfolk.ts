/** Behaviour for everyone on foot. Rendering lives in crowd.ts. */
import type { Actor, ClipName } from './crowd.ts'
import type { Paths, Side } from './contract.ts'
import { angle, clamp, findPath, random } from './util.ts'

export type Duty = 'stroll' | 'chat' | 'stand' | 'phone' | 'courier' | 'lookout' | 'loader' | 'guard' | 'work'
export type Person = Actor & {
  id: number
  side: Side
  duty: Duty
  hp: number
  mood: 'calm' | 'flee' | 'hide' | 'down'
  fear: number
  pace: number
  node: number
  last: number
  route: number[]
  step: number
  wait: number
  /** Threat they are running from */
  fx: number
  fz: number
}
type Stride = (model: number, clip: ClipName) => number
export function makeTownsfolk(
  walks: Paths,
  stride: Stride,
  seed = 7,
  blocked: (x: number, z: number) => boolean = () => false,
) {
  const rnd = random(seed)
  const people: Person[] = []
  const linked = walks.nodes.map((_, i) => i).filter((i) => walks.links[i]?.length)
  function add(side: Side, duty: Duty, model: number, at?: { x: number; z: number }, route: number[] = []) {
    const node = route[0] ?? (at ? nearest(at.x, at.z) : linked[Math.floor(rnd() * linked.length)])
    const next = walks.links[node]?.length
      ? walks.links[node][Math.floor(rnd() * walks.links[node].length)]
      : node
    const a = walks.nodes[node],
      b = walks.nodes[next]
    const f = at || route.length ? 0 : rnd()
    const p: Person = {
      id: people.length,
      side,
      duty,
      model,
      hp: 10,
      mood: 'calm',
      fear: 0,
      x: at?.x ?? a.x + (b.x - a.x) * f,
      y: 0,
      z: at?.z ?? a.z + (b.z - a.z) * f,
      heading: rnd() * 6.28,
      clip: 'idle',
      phase: rnd() * 8,
      scale: 0.95 + rnd() * 0.1,
      wound: 0,
      heat: 1,
      pace: 0.88 + rnd() * 0.26,
      node: route.length ? node : next,
      last: node,
      route,
      step: 0,
      wait: 0,
      fx: 0,
      fz: 0,
    }
    people.push(p)
    return p
  }
  function nearest(x: number, z: number) {
    let best = 0,
      d = Infinity
    for (const i of linked) {
      const n = walks.nodes[i],
        q = (n.x - x) ** 2 + (n.z - z) ** 2
      if (q < d) ((d = q), (best = i))
    }
    return best
  }
  const route = (from: number, to: number) => findPath(walks, from, to)
  function away(p: Person) {
    // Pick the neighbour that gains the most distance from the danger.
    const options = walks.links[p.node] ?? []
    let best = p.node,
      far = -Infinity
    for (const i of options) {
      const n = walks.nodes[i],
        d = Math.hypot(n.x - p.fx, n.z - p.fz) + rnd() * 9 - (i === p.last ? 6 : 0)
      if (d > far) ((far = d), (best = i))
    }
    return best
  }
  function advance(dt: number, height: (x: number, z: number) => number) {
    for (const p of people) {
      p.phase += dt * p.pace
      p.y = Math.max(0, height(p.x, p.z))
      if (p.mood === 'down') {
        p.heat = Math.max(0.35, p.heat - dt * 0.004)
        continue
      }
      p.fear = Math.max(0, p.fear - dt)
      if (p.mood === 'flee' && p.fear <= 0) p.mood = p.side === 'civilian' && rnd() < 0.4 ? 'hide' : 'calm'
      if (p.mood === 'hide') {
        p.clip = 'crouch'
        if (p.fear <= 0 && rnd() < dt * 0.05) p.mood = 'calm'
        continue
      }
      const still =
        p.mood === 'calm' &&
        (p.duty === 'chat' ||
          p.duty === 'stand' ||
          p.duty === 'phone' ||
          p.duty === 'lookout' ||
          p.duty === 'guard' ||
          p.duty === 'work')
      if (still || (p.wait > 0 && p.mood === 'calm')) {
        p.wait -= dt
        p.clip =
          p.duty === 'chat'
            ? 'talk'
            : p.duty === 'phone' || p.duty === 'lookout'
              ? 'phone'
              : p.duty === 'work'
                ? 'crouch'
                : 'idle'
        continue
      }
      const running = p.mood === 'flee'
      p.clip = p.hp < 6 ? 'limp' : running ? 'run' : 'walk'
      const goal = walks.nodes[p.node]
      if (!goal) continue
      const dx = goal.x - p.x,
        dz = goal.z - p.z,
        d = Math.hypot(dx, dz)
      if (d < 0.9) {
        const here = p.node
        if (running) p.node = away(p)
        else if (p.route.length) {
          p.step++
          if (p.step >= p.route.length) ((p.step = 0), p.route.reverse(), (p.wait = 9 + rnd() * 5))
          p.node = p.route[p.step]
        } else {
          const all = walks.links[here] ?? []
          const on = all.filter((i) => i !== p.last)
          const pool = on.length ? on : all
          p.node = pool.length ? pool[Math.floor(rnd() * pool.length)] : here
          if (rnd() < 0.13) p.wait = 2 + rnd() * 8
        }
        p.last = here
        continue
      }
      // crowd.ts faces +Z at heading 0
      const face = Math.atan2(dx, dz)
      p.heading += clamp(angle(face - p.heading), -dt * 5, dt * 5)
      const v = stride(p.model, p.clip) * p.scale * p.pace * (p.clip === 'run' ? 0.82 : 1)
      const go = Math.min(d, v * dt)
      const x = p.x + (dx / d) * go,
        z = p.z + (dz / d) * go
      if (!blocked(x, z) || blocked(p.x, p.z)) ((p.x = x), (p.z = z))
      else {
        // Turn round at a cordon or a wall.
        const back = p.last
        p.last = p.node
        p.node = back
      }
    }
  }
  function scare(x: number, z: number, radius: number, seconds = 24) {
    for (const p of people) {
      if (p.mood === 'down') continue
      const d = Math.hypot(p.x - x, p.z - z)
      if (d > radius) continue
      p.fx = x
      p.fz = z
      if (p.mood !== 'flee') p.node = nearestNext(p)
      p.mood = 'flee'
      p.fear = Math.max(p.fear, seconds * (0.7 + rnd() * 0.6))
    }
  }
  function nearestNext(p: Person) {
    const a = Math.hypot((walks.nodes[p.node]?.x ?? 0) - p.fx, (walks.nodes[p.node]?.z ?? 0) - p.fz)
    const b = Math.hypot((walks.nodes[p.last]?.x ?? 0) - p.fx, (walks.nodes[p.last]?.z ?? 0) - p.fz)
    return a >= b ? p.node : p.last
  }
  /** Apply a blast. Returns everyone hurt, so the caller can score and show it. */
  function hurt(x: number, z: number, damage: number, radius: number) {
    const hit: { person: Person; killed: boolean }[] = []
    for (const p of people) {
      if (p.mood === 'down') continue
      const d = Math.hypot(p.x - x, p.z - z)
      if (d > radius) continue
      p.hp -= damage * (1 - (d / radius) ** 1.4)
      if (p.hp >= 9.5) continue
      p.wound = clamp(1 - p.hp / 10)
      const killed = p.hp <= 0
      if (killed) {
        const facing = Math.sin(p.heading) * (x - p.x) + Math.cos(p.heading) * (z - p.z)
        p.mood = 'down'
        p.clip = facing > 0 ? 'fallBack' : 'fallFront'
        p.phase = 0
        p.pace = 1
      }
      hit.push({ person: p, killed })
    }
    return hit
  }
  const count = (x: number, z: number, radius: number, side: Side = 'civilian') => {
    let n = 0
    for (const p of people)
      if (p.side === side && p.mood !== 'down' && !p.hidden && Math.hypot(p.x - x, p.z - z) < radius) n++
    return n
  }
  return { people, add, advance, scare, hurt, count, route, nearest }
}
export type Townsfolk = ReturnType<typeof makeTownsfolk>
