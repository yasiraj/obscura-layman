/** Ships and lorries that follow the paths a map describes. */
import type { Mover } from './contract'
import {
  makeChassis,
  makeCircuit,
  makeHull,
  makeVehicle,
  patrolRoad,
  pose,
  project,
  sail,
  seaRoom,
  setOut,
  type Hull,
  type Track,
  type Vehicle,
} from './driving.ts'
import type { Stage, Unit } from './stage'
import { clamp } from './util.ts'

export type Moving = {
  unit: Unit
  plan: Mover
  /** Metres along the map's path, and which way it is going */
  at: number
  way: number
  speed: number
  sunk: number
}
type Own = Moving & {
  track: Track & { half: number; lead: number }
  total: number
  hull: Hull | null
  car: Vehicle | null
  s: number
  piece: number
}
/** Lorries keep this far right of the middle of the road. */
const SIDE = 2

export function makeMovers(stage: Pick<Stage, 'unit' | 'world'>, plans: Mover[]) {
  const ground = (x: number, z: number) => Math.max(0, stage.world.height(x, z))
  const cars: Vehicle[] = []
  const all: Own[] = plans.map((plan, i) => {
    const unit = stage.unit(plan.craft, plan.variant ?? i, {
      id: plan.id,
      name: plan.name,
      kind: plan.kind,
      side: plan.side,
      hp: plan.hp,
    })
    unit.state.lamps = 1
    const afloat = plan.kind === 'ship',
      half = unit.target.half
    const chassis = makeChassis(half)
    const turn = afloat ? seaRoom(half.z * 2) * 1.2 : (chassis.base / Math.tan(chassis.steer)) * 1.15
    const track = makeCircuit(plan.path, afloat ? 0 : SIDE, afloat ? turn * 1.4 : 40, turn, !!plan.back)
    const total = plan.path.reduce(
      (sum, p, k) => (k ? sum + Math.hypot(p[0] - plan.path[k - 1][0], p[1] - plan.path[k - 1][1]) : 0),
      0,
    )
    const s = Math.max(0, (plan.start ?? 0) * (track.half + track.lead) - track.lead)
    const p = pose(track, s)
    const m: Own = {
      unit,
      plan,
      at: (plan.start ?? 0) * total,
      way: 1,
      speed: plan.speed,
      sunk: 0,
      track,
      total,
      s,
      piece: p.piece,
      hull: afloat ? makeHull(half.z, p.x, p.z, p.heading, plan.speed) : null,
      car: null,
    }
    if (!afloat) {
      const car = (m.car = makeVehicle(chassis, plan.speed))
      car.track = track
      car.from = i
      setOut(car, s, ground)
      car.speed = plan.speed
      cars.push(car)
    }
    show(m)
    return m
  })
  function show(m: Own) {
    const { unit: u, hull, car, track } = m
    const body = (hull ?? car)!
    m.speed = body.speed
    const deep = m.sunk * m.sunk * u.target.half.y * 1.7
    u.place(body.x, body.y - deep, body.z, body.heading)
    u.craft.root.rotation.set(body.pitch * (1 - m.sunk), -body.heading, body.roll + m.sunk * 0.42, 'YXZ')
    if (car) u.state.roll = car.steer
    // Wheels read the throttle as a speed, 1 being 25 m/s.
    u.state.throttle = car ? body.speed / 25 : m.plan.speed ? body.speed / m.plan.speed : 0
    const back = m.s > track.half
    m.way = back ? -1 : 1
    m.at =
      m.total *
      clamp(
        back ? (track.end - m.s) / (track.end - track.half) : (m.s + track.lead) / (track.half + track.lead),
      )
  }
  function move(m: Own, dt: number) {
    if (dt <= 0) return
    const dead = m.unit.target.hp <= 0
    if (m.car) {
      const car = m.car
      car.dead = dead
      patrolRoad(car, dt, ground, cars)
      m.s = car.s
    } else if (m.hull) {
      const h = m.hull,
        t = m.track
      if (dead) m.sunk = Math.min(1, m.sunk + dt / 45)
      const here = project(t, h.x, h.z, m.piece)
      m.s = here.s
      m.piece = here.piece
      const over = !t.loop && m.s >= t.end
      const goal = pose(t, m.s + h.long * 0.7 + h.speed * (0.5 + h.long * 0.09), m.piece)
      const course = dead || over ? h.heading : Math.atan2(goal.x - h.x, h.z - goal.z)
      sail(h, dt, course, dead || over ? 0 : m.plan.speed, !dead)
    }
    show(m)
  }
  return {
    all: all as Moving[],
    update(dt: number) {
      for (const m of all) move(m, dt)
    },
  }
}
