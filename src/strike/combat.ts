/** Game projectiles and hit rules. Tuned for play; nothing here models a real weapon. */
import * as T from 'three'
import type { Side, Target } from './contract.ts'
import { clamp } from './util.ts'

export type Weapon = 'missile' | 'bomb' | 'cannon'
type Rule = {
  name: string
  damage: number
  radius: number
  danger: number
  speed: number
  turn: number
  life: number
  reload: number
}
export const weapons: Record<Weapon, Rule> = {
  missile: {
    name: 'Missile',
    damage: 130,
    radius: 9,
    danger: 24,
    speed: 330,
    turn: 2.1,
    life: 16,
    reload: 1.4,
  },
  bomb: {
    name: 'Guided bomb',
    damage: 420,
    radius: 24,
    danger: 58,
    speed: 0,
    turn: 0.8,
    life: 40,
    reload: 0.9,
  },
  cannon: { name: 'Cannon', damage: 15, radius: 2.6, danger: 9, speed: 620, turn: 0, life: 4, reload: 0.085 },
}
export type Shot = {
  weapon: Weapon
  from: Side
  position: T.Vector3
  velocity: T.Vector3
  target: Target | null
  /** Aim point for laser-guided shots, or an offset from a moving target */
  aim: T.Vector3 | null
  age: number
  alive: boolean
  /** Set while a decoy or jammer has broken guidance */
  blind: boolean
  power: number
  /** Missile top speed and turning rate */
  top: number
  turn: number
}
export type Impact = {
  shot: Shot
  at: T.Vector3
  hit: Target | null
  surface: 'ground' | 'water' | 'air' | 'concrete'
}
const want = new T.Vector3(),
  heading = new T.Vector3(),
  axis = new T.Vector3(),
  local = new T.Vector3(),
  step = new T.Vector3(),
  turn = new T.Quaternion()

/** Distance along a segment to a target's oriented box, or -1. */
export function strike(a: T.Vector3, b: T.Vector3, t: Target, pad = 0) {
  const c = Math.cos(t.heading),
    s = Math.sin(t.heading)
  let near = 0,
    far = 1
  for (let k = 0; k < 3; k++) {
    const dx = a.x - t.position.x,
      dz = a.z - t.position.z
    const ex = b.x - a.x,
      ez = b.z - a.z
    const o = k === 0 ? dx * c + dz * s : k === 1 ? a.y - t.position.y : -dx * s + dz * c
    const d = k === 0 ? ex * c + ez * s : k === 1 ? b.y - a.y : -ex * s + ez * c
    const h = (k === 0 ? t.half.x : k === 1 ? t.half.y : t.half.z) + pad
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(o) > h) return -1
      continue
    }
    let p = (-h - o) / d,
      q = (h - o) / d
    if (p > q) [p, q] = [q, p]
    near = Math.max(near, p)
    far = Math.min(far, q)
    if (near > far) return -1
  }
  return near * step.subVectors(b, a).length()
}
/** Gap between a point and the target's box. */
export function gap(p: T.Vector3, t: Target) {
  const c = Math.cos(t.heading),
    s = Math.sin(t.heading)
  const dx = p.x - t.position.x,
    dz = p.z - t.position.z
  local.set(
    Math.max(0, Math.abs(dx * c + dz * s) - t.half.x),
    Math.max(0, Math.abs(p.y - t.position.y) - t.half.y),
    Math.max(0, Math.abs(-dx * s + dz * c) - t.half.z),
  )
  return local.length()
}
export function blastDamage(distance: number, rule: { damage: number; radius: number }) {
  return rule.damage * (1 - clamp((distance - rule.radius * 0.35) / (rule.radius * 0.65)))
}
export function makeCombat(ground: (x: number, z: number) => number) {
  const shots: Shot[] = []
  function fire(
    weapon: Weapon,
    from: Side,
    position: T.Vector3,
    velocity: T.Vector3,
    target: Target | null,
    aim: T.Vector3 | null,
    tune: { power?: number; top?: number; turn?: number } = {},
  ) {
    const shot: Shot = {
      weapon,
      from,
      position: position.clone(),
      velocity: velocity.clone(),
      target,
      aim: aim?.clone() ?? null,
      age: 0,
      alive: true,
      blind: false,
      power: tune.power ?? 1,
      top: tune.top ?? Math.max(weapons[weapon].speed, velocity.length() + 190),
      turn: tune.turn ?? weapons[weapon].turn,
    }
    shots.push(shot)
    return shot
  }
  const before = new T.Vector3()
  function advance(dt: number, targets: readonly Target[], impact: (i: Impact) => void) {
    for (const s of shots) {
      const rule = weapons[s.weapon]
      s.age += dt
      before.copy(s.position)
      if (s.weapon !== 'missile') s.velocity.y -= 9.81 * dt * (s.weapon === 'cannon' ? 0.4 : 1)
      const guided = !s.blind && s.weapon !== 'cannon' && (s.target?.hp ?? 0) >= 0 && (s.target || s.aim)
      if (guided && s.weapon === 'bomb' && s.age > 0.15) {
        // Fins steer the fall: cancel the sideways miss expected at the moment of impact.
        want.copy(s.target?.position ?? s.aim!)
        if (s.target && s.aim) want.add(s.aim)
        const left = Math.max(
          0.2,
          (s.velocity.y + Math.sqrt(Math.max(0, s.velocity.y ** 2 + 19.62 * (s.position.y - want.y)))) / 9.81,
        )
        heading.set(
          (want.x - s.position.x) / left - s.velocity.x,
          0,
          (want.z - s.position.z) / left - s.velocity.z,
        )
        heading.clampLength(0, s.turn * 60 * dt)
        s.velocity.add(heading)
      } else if (guided && s.age > 0.25) {
        if (s.aim && !s.target) want.copy(s.aim)
        else {
          want.copy(s.target!.position)
          if (s.aim) want.add(s.aim)
        }
        want.sub(s.position)
        heading.copy(s.velocity).normalize()
        want.normalize()
        const off = heading.angleTo(want)
        if (off > 1e-4) {
          axis.crossVectors(heading, want)
          if (axis.lengthSq() < 1e-10) axis.set(0, 1, 0)
          turn.setFromAxisAngle(axis.normalize(), Math.min(off, s.turn * dt))
          s.velocity.applyQuaternion(turn)
        }
      }
      if (s.weapon === 'missile') {
        const speed = s.velocity.length()
        s.velocity.multiplyScalar((speed + (s.top - speed) * Math.min(1, dt * 1.8)) / Math.max(speed, 1))
      }
      s.position.addScaledVector(s.velocity, dt)
      let best = Infinity,
        hit: Target | null = null
      for (const t of targets) {
        if (t.hp <= 0 && t !== s.target) continue
        if (t.side === s.from && t !== s.target) continue
        const d = strike(
          before,
          s.position,
          t,
          t.kind === 'aircraft' || t.kind === 'drone' ? (s.weapon === 'missile' ? 5 : 2.2) : 0.3,
        )
        if (d >= 0 && d < best) ((best = d), (hit = t))
      }
      const path = s.position.distanceTo(before)
      // Walk the segment for ground contact, so fast shots cannot tunnel through hills.
      const samples = Math.max(1, Math.ceil(path / 6))
      for (let i = 1; i <= samples; i++) {
        const f = i / samples
        if (path * f > best) break
        const x = before.x + (s.position.x - before.x) * f,
          y = before.y + (s.position.y - before.y) * f,
          z = before.z + (s.position.z - before.z) * f
        const h = Math.max(0, ground(x, z))
        if (y <= h) {
          s.alive = false
          impact({
            shot: s,
            at: new T.Vector3(x, h, z),
            hit: null,
            surface: ground(x, z) <= 0 ? 'water' : 'ground',
          })
          break
        }
      }
      if (s.alive && hit) {
        s.alive = false
        const at = before.clone().lerp(s.position, clamp(best / Math.max(path, 1e-6)))
        const air = hit.kind === 'aircraft' || hit.kind === 'drone'
        impact({ shot: s, at, hit, surface: air ? 'air' : hit.kind === 'ship' ? 'water' : 'concrete' })
      }
      if (s.alive && s.age > rule.life) {
        s.alive = false
        if (s.weapon === 'missile') impact({ shot: s, at: s.position.clone(), hit: null, surface: 'air' })
      }
    }
    for (let i = shots.length - 1; i >= 0; i--) if (!shots[i].alive) shots.splice(i, 1)
  }
  /** Where an unguided release from here would land. */
  function predict(position: T.Vector3, velocity: T.Vector3, out: T.Vector3) {
    out.copy(position)
    let vy = velocity.y
    const dt = 0.08
    for (let i = 0; i < 700; i++) {
      vy -= 9.81 * dt
      out.x += velocity.x * dt
      out.y += vy * dt
      out.z += velocity.z * dt
      if (out.y <= Math.max(0, ground(out.x, out.z))) return i * dt
    }
    return -1
  }
  return { shots, fire, advance, predict, clear: () => void (shots.length = 0) }
}
export type Combat = ReturnType<typeof makeCombat>

/** Without missiles and bombs a goal can become impossible, so half a load arrives after a wait.
 * With `each`, every weapon is refilled by itself: a back-seater cannot use up bombs on aircraft to force a rearm. */
export function makeResupply(ammo: Record<Weapon, number>, wait = 20, each = false) {
  const half = Object.fromEntries(Object.entries(ammo).map(([k, n]) => [k, Math.ceil(n / 2)])) as Record<
    Weapon,
    number
  >
  let clock = 0
  const clocks: Record<Weapon, number> = { cannon: 0, missile: 0, bomb: 0 }
  /** `busy` while a friendly missile or bomb is still flying: it may finish the job. */
  return (dt: number, busy: boolean): 'empty' | 'filled' | null => {
    if (each) {
      let news: 'empty' | 'filled' | null = null
      for (const k of Object.keys(half) as Weapon[]) {
        if (ammo[k] > 0) clocks[k] = 0
        else if ((clocks[k] += dt) >= wait) ((ammo[k] = half[k]), (clocks[k] = 0), (news = 'filled'))
        else if (clocks[k] === dt) news ??= 'empty'
      }
      return news
    }
    if (ammo.missile > 0 || ammo.bomb > 0 || busy) return ((clock = 0), null)
    const first = clock === 0
    clock += dt
    if (first) return 'empty'
    if (clock < wait) return null
    clock = 0
    for (const k of Object.keys(half) as Weapon[]) ammo[k] = Math.max(ammo[k], half[k])
    return 'filled'
  }
}
