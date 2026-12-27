import type { Role } from './art'
import { angle, clamp, lerp, random } from '../util'
import { bearing, distance, coords, type Point, type XYZ, type Plan } from './layout'
import type { Navigation, Path } from './navigation'

export type Status =
  | 'patrol'
  | 'search'
  | 'fight'
  | 'stunned'
  | 'yield'
  | 'bound'
  | 'follow'
  | 'hold'
  | 'captive'
  | 'panic'
  | 'down'
export type Difficulty = 'easy' | 'normal' | 'hard'
export function person(role: Role, id: number, p: Point, facing: number, status: Status, order = -1) {
  return {
    x: p.x,
    z: p.z,
    id,
    role,
    facing,
    status,
    order,
    active: true,
    health: role === 'partner' ? 135 : 100,
    // Each observer remembers only where a sighting or sound actually took place.
    interest: { x: p.x, z: p.z },
    suspicion: 0,
    memory: 0,
    since: 0,
    stun: 0,
    stress: 0,
    step: 0,
    speed: 0,
    aim: 0,
    flash: 0,
    flinch: 0,
    talk: 0,
    wait: 0,
    cooldown: 0.85,
    route: [] as Path,
    dest: { x: Infinity, z: Infinity },
    nextRoute: 0,
    patrol: [] as Point[],
    patrolIndex: 0,
    variant: id,
    at: role === 'partner' ? 'start' : '',
    spoken: false,
    prior: status,
  }
}
export type Person = ReturnType<typeof person>
export const still = (a: Person) => a.status === 'down' || a.status === 'bound'
export const hostile = (a: Person) =>
  a.active && (a.role === 'guard' || a.role === 'officer') && !still(a) && a.status !== 'yield'
export const captive = (a: Person) => a.role === 'hostage' || a.role === 'civilian'
export const knee = (a: Person) => a.status === 'bound' || a.status === 'panic' || a.status === 'captive'
export const chest = (a: Person): XYZ => ({
  x: a.x,
  z: a.z,
  y: a.status === 'down' ? 0.27 : knee(a) ? 0.83 : 1.29,
})
export function setStatus(a: Person, next: Status) {
  if (a.status === next) return
  a.prior = a.status
  a.status = next
  a.since = 0
  a.nextRoute = 0
  a.route.length = 0
}
export function castPeople(plan: Plan) {
  const { raid } = plan,
    rand = random(raid.seed)
  const cast: Person[] = []
  const add = (role: Role, p: Point, status: Status, order = -1, face?: number) => {
    const a = person(role, cast.length, p, face ?? Math.PI + rand() * 1.3 - 0.65, status, order)
    cast.push(a)
    return a
  }
  const partner = add('partner', { x: plan.start.x + 1.03, z: plan.start.z + 0.72 }, 'follow', -1, 0)
  for (const leg of raid.guards.split(' ')) {
    const pts = leg.match(/[A-Z]\d/g)!.map(coords)
    const actor = add('guard', pts[0], 'patrol', -1, pts[1] ? bearing(pts[0], pts[1]) : undefined)
    actor.patrol = pts
    actor.wait = rand() * 2
    actor.patrolIndex = pts.length - 1
  }
  for (const c of raid.bystanders.split(' ')) add('civilian', coords(c), 'panic')
  for (const task of plan.items)
    if (task.person) {
      const a = add(
        task.kind === 'rescue' ? 'hostage' : 'officer',
        task,
        task.kind === 'rescue' ? 'captive' : 'patrol',
        task.index,
      )
      a.at = task.at
    }
  const reserves = raid.reserve.split(' ').map((c) => {
    const a = add('guard', coords(c), 'search')
    a.active = false
    return a
  })
  return { cast, partner, reserves }
}
export const paceFor = (level: Difficulty) => (level === 'easy' ? 0.74 : level === 'hard' ? 1.24 : 1)
export type TeamContext = {
  nav: Navigation
  plan: Plan
  actors: Person[]
  time: number
  player: XYZ
  difficulty: Difficulty
  stealth: number
  alarm: boolean
  halt: boolean
  dt: number
  rand: () => number
  heading: number
  aiming: boolean
  speak: (line: string, source: Person, important?: boolean) => void
  fire: (a: Person, p: XYZ, accurate: boolean) => void
  open: (doorIndex: number, by: Person) => void
  raise: (a: Person) => void
}
function turn(a: Person, heading: number, dt: number, rate = 5) {
  a.facing += clamp(angle(heading - a.facing), -rate * dt, rate * dt)
}
function walk(c: TeamContext, a: Person, to: Point, speed: number, stop: number, look = true) {
  const { dt, nav, plan, time } = c
  if (distance(a, to) < stop) return true
  let target = to
  if (!nav.clear(a, to, 0.286)) {
    if (time > a.nextRoute || (!a.route.length && a.nextRoute === 0) || distance(a.dest, to) > 2.8) {
      a.route = nav.route(a, to)
      a.dest = { x: to.x, z: to.z }
      a.nextRoute = time + 0.84 + 0.3 * c.rand()
    }
    while (a.route.length && distance(a, a.route[0]) < 0.25) a.route.shift()
    if (!a.route.length) return false
    target = a.route[0]
    const near = plan.doors.findIndex(
      (d) =>
        !d.moving &&
        !d.locked &&
        d.open < 0.8 &&
        distance(a, d) < 1.47 &&
        Math.abs(angle(bearing(a, d) - bearing(a, target))) < 1.17,
    )
    if (near >= 0) c.open(near, a)
  }
  const heading = bearing(a, target)
  if (look) turn(a, heading, dt, 5.8)
  const forward = clamp(distance(a, target) / dt, 0, speed) * dt
  const x = Math.sin(heading),
    z = -Math.cos(heading)
  let dx = x * forward,
    dz = z * forward
  const repel = (b: Point, limit: number) => {
    const gap = distance(a, b)
    if (gap >= limit || gap < 0.0001) return
    const push = (Math.min(1.8, (limit - gap) * 9) * dt) / gap
    dx += (a.x - b.x) * push
    dz += (a.z - b.z) * push
    // A small consistent preference for passing on the right breaks head-on ties.
    if ((b.x - a.x) * x + (b.z - a.z) * z > 0.44 * gap) {
      dx -= z * push * 0.26
      dz += x * push * 0.26
    }
  }
  for (const other of c.actors) if (other.active && a !== other && other.status !== 'down') repel(other, 0.66)
  repel(c.player, 0.78)
  nav.move(a, dx, dz, 0.284)
  return false
}
function canSee(c: TeamContext, a: Person, target: XYZ, range: number, cone: number) {
  if (distance(a, target) > range || Math.abs(angle(bearing(a, target) - a.facing)) > cone) return false
  return c.nav.visible({ x: a.x, y: 1.52, z: a.z }, target)
}
export function investigate(a: Person, p: Point, urgency: number, seconds: number) {
  if (!hostile(a) || a.status === 'stunned') return
  a.interest = { x: p.x, z: p.z }
  a.suspicion = Math.min(1, Math.max(a.suspicion, urgency))
  a.memory = Math.max(a.memory, seconds)
  if (a.status !== 'fight') setStatus(a, 'search')
}
function guard(c: TeamContext, a: Person) {
  const { dt, player, difficulty, rand, nav } = c
  const speed = paceFor(difficulty)
  if (a.status === 'stunned') {
    a.stun = Math.max(0, a.stun - dt)
    if (!a.stun) {
      setStatus(a, 'search')
      a.stress = 1
      a.memory = 6
      a.suspicion = 0.71
    }
    return
  }
  const buddy = c.actors[0]
  const other = buddy.status !== 'down' ? chest(buddy) : null
  const alert = a.status === 'fight'
  const range = (c.alarm ? 24 : 19) * clamp(c.stealth, 0.44, 1.4) * Math.sqrt(speed)
  const cone = alert ? 1.88 : c.alarm ? 1.24 : 1.04
  const seesPlayer = canSee(c, a, player, range, distance(a, player) < 1.92 ? Math.PI : cone)
  const seesBuddy = other && canSee(c, a, other, range * 0.84, cone)
  const target = seesPlayer ? player : seesBuddy ? other : null
  const seen = target !== null
  if (target) {
    const d = distance(a, target)
    turn(a, bearing(a, target), dt)
    a.suspicion = Math.min(1, a.suspicion + dt * speed * clamp(1.9 - d * 0.058, 0.56, 1.86) * c.stealth)
    a.interest = { x: target.x, z: target.z }
    a.memory = 6
    if (a.suspicion >= 1 && !alert) {
      c.raise(a)
      setStatus(a, 'fight')
      a.cooldown = (0.44 + rand() * 0.33) / speed
    } else if (a.status === 'patrol' && a.suspicion > 0.28) {
      setStatus(a, 'search')
      c.speak('guards-see', a)
    }
    if (a.status === 'fight') {
      a.aim = Math.min(1, a.aim + dt * 5)
      a.cooldown -= dt
      if (a.cooldown <= 0 && Math.abs(angle(a.facing - bearing(a, target))) < 0.21 && a.flinch < 0.23) {
        if (nav.cast({ x: a.x, y: 1.48, z: a.z }, target).t < 0.998) {
          // An unbroken window is visible, but somebody behind cover isn't a clear shot.
          const b = nav.cast({ x: a.x, y: 1.48, z: a.z }, target).block
          if (b?.finish !== 'glass') return
        }
        c.fire(a, target, rand() < clamp((0.72 - d * 0.015) * speed, 0.18, 0.82))
        a.cooldown = (0.76 + rand() * 0.62) / speed
      }
    }
  } else {
    a.memory -= dt
    a.suspicion = Math.max(0, a.suspicion - dt * (a.memory > 0 ? 0.085 : 0.43))
    if (alert && a.memory < 5.4) setStatus(a, 'search')
    if (a.status === 'search') {
      if (a.memory <= 0) {
        setStatus(a, 'patrol')
        a.wait = 0.5
        c.speak('guards-clear', a)
      } else if (a.role === 'officer' || walk(c, a, a.interest, 1.94, 1.34))
        turn(a, bearing(a, a.interest) + Math.sin(a.since * 2) * 1.3, dt, 2.8)
    }
    if (a.status === 'patrol') {
      if (a.patrol.length > 1 && a.wait <= 0) {
        if (walk(c, a, a.patrol[a.patrolIndex], 1.02, 0.34)) {
          a.patrolIndex = 1 - a.patrolIndex
          a.wait = 1.6 + rand() * 2.4
        }
      } else {
        a.wait -= dt
        a.facing += Math.sin(c.time * 0.9 + a.id * 7) * dt * 0.51
      }
    }
  }
  if (!seen || a.status !== 'fight') a.aim = Math.max(0, a.aim - dt * 3.4)
  a.stress = Math.max(0, a.stress - dt * 0.11)
}
function navAside(c: TeamContext, a: Person, x: number, z: number) {
  const n = 2.3 * c.dt,
    before = { x: a.x, z: a.z }
  c.nav.move(a, n * x, n * z, 0.284)
  if (distance(a, before) < n * 0.31) c.nav.move(a, -n * Math.sin(c.heading), n * Math.cos(c.heading), 0.284)
}
function companion(c: TeamContext, a: Person) {
  const { player, dt } = c
  let focus: Person | undefined,
    best = 24
  for (const actor of c.actors) {
    if (!hostile(actor) || actor.status !== 'fight') continue
    const gap = distance(a, actor)
    if (gap < best && canSee(c, a, chest(actor), 22, 2.53)) {
      focus = actor
      best = gap
    }
  }
  if (focus) {
    const head = bearing(a, focus)
    turn(a, head, dt)
    a.aim = Math.min(1, a.aim + dt * 5)
    if (!focus.spoken && a.aim > 0.38) {
      c.speak(focus.role === 'officer' ? 'mace-officer' : 'mace-guard', a)
      focus.spoken = true
    }
    if (
      a.cooldown <= 0 &&
      a.aim > 0.89 &&
      Math.abs(angle(a.facing - head)) < 0.11 &&
      focus.role !== 'officer' &&
      a.flinch < 0.6
    ) {
      c.fire(a, chest(focus), true)
      a.cooldown = c.difficulty === 'easy' ? 0.77 : 1.17
    }
  } else {
    a.aim = Math.max(0, a.aim - dt * 3)
    if (c.halt) turn(a, bearing(a, player), dt, 2.2)
  }
  a.cooldown -= dt
  if (!c.halt && c.aiming) {
    // When Rook shoulders the rifle, don't plant Mace on the sight line.
    const fx = Math.sin(c.heading),
      fz = -Math.cos(c.heading)
    const along = (a.x - player.x) * fx + (a.z - player.z) * fz
    const side = (a.z - player.z) * fx - (a.x - player.x) * fz
    if (along > 0.15 && along < 6 && Math.abs(side) < 0.75) {
      const sign = side < 0 ? -1 : 1
      navAside(c, a, -fz * sign, fx * sign)
      return
    }
  }
  if (!c.halt && (!focus || distance(a, player) > 8)) {
    const reached = walk(c, a, player, distance(a, player) > 5 ? 4.65 : 2.18, 1.94, !focus)
    if (reached && !focus) turn(a, bearing(a, player), dt, 2)
  }
}
/** Team, responders, bystanders and released witnesses all run on simulation time. */
export function updatePeople(c: TeamContext) {
  const { dt, actors, player, nav } = c
  for (const a of actors) {
    if (!a.active) continue
    const x = a.x,
      z = a.z
    a.since += dt
    a.flash = Math.max(0, a.flash - dt * 15)
    a.flinch = Math.max(0, a.flinch - dt * 3.5)
    a.talk = Math.max(0, a.talk - dt)
    if (!still(a)) {
      if (a.status === 'yield' || a.status === 'captive' || a.status === 'panic') {
        turn(a, bearing(a, player), dt, 3)
        if (a.role === 'hostage' && !a.spoken && distance(player, a) < 5 && nav.visible(player, chest(a))) {
          a.spoken = true
          c.speak('captives-here', a)
        }
      } else if (a.role === 'partner') companion(c, a)
      else if (hostile(a)) guard(c, a)
      else if (a.status === 'follow') {
        if (!walk(c, a, player, distance(a, player) > 5 ? 3.85 : 2.45, 1.57 + (a.id % 3) * 0.24)) a.aim = 0
        else turn(a, bearing(a, player), dt)
      }
      // Make space even when the operator squeezes past a stationary teammate.
      if (a.role === 'partner' || a.status === 'follow') {
        const d = distance(a, player)
        if (d < 0.91 && d > 0.01)
          nav.move(a, ((a.x - player.x) * dt * 3) / d, ((a.z - player.z) * dt * 3) / d, 0.284)
      }
    }
    const travel = Math.hypot(x - a.x, z - a.z)
    a.step += travel
    a.speed = lerp(a.speed, travel / dt, 1 - Math.exp(-dt * 11))
  }
}
