/** Civilian cars for the streets, on the same physics as the patrol city. */
import { drive, kerbRoom, makeChassis, makeVehicle, park, wander, type Town, type Vehicle } from '../driving'
import type { MetroCity } from '../metro/atlas'
import type { Stage, Unit } from '../stage'
import { random } from '../util'

type Spot = { x: number; z: number }
export type Car = Vehicle & { unit: Unit }
const kinds = ['car', 'car', 'van', 'car', 'pickup', 'car', 'truck', 'car'] as const
const names = { car: 'Car', van: 'Van', pickup: 'Pickup', truck: 'Lorry' }

export function makeTraffic(
  stage: Stage<MetroCity>,
  o: {
    seed: number
    count?: number
    /** The drive the convoy takes. Nobody else goes that way down it, so it is never stuck in a queue. */
    route: Spot[]
    /** Vehicles that others must stop for */
    others: Vehicle[]
  },
) {
  const world = stage.world,
    roads = world.roads,
    rnd = random(o.seed + 17)
  const near = (i: number, p: Spot) => Math.hypot(roads.nodes[i].x - p.x, roads.nodes[i].z - p.z)
  const closed = new Set<string>()
  const nodeAt = (p: Spot) => roads.nodes.findIndex((_, i) => near(i, p) < 0.5)
  for (let i = 1; i < o.route.length; i++) {
    const a = nodeAt(o.route[i - 1])
    let b = nodeAt(o.route[i])
    // The last point may stop part of the way down a street.
    if (b < 0 && a >= 0) {
      const p = roads.nodes[a],
        q = o.route[i]
      const h = Math.atan2(q.x - p.x, q.z - p.z)
      b =
        roads.links[a].find(
          (j) => Math.abs(Math.atan2(roads.nodes[j].x - p.x, roads.nodes[j].z - p.z) - h) < 0.02,
        ) ?? -1
    }
    if (a >= 0 && b >= 0) closed.add(a + '>' + b)
  }
  const town: Town = {
    roads,
    kerbs: kerbRoom(roads, world.parked ?? []),
    height: (x, z) => world.height(x, z),
    vehicles: [],
    get people() {
      return stage.state.people?.people ?? []
    },
    choose(v, here, last) {
      let next = wander(v, town, rnd, here, last)
      for (let i = 0; i < 6 && closed.has(here + '>' + next); i++) next = wander(v, town, rnd, here, last)
      if (!closed.has(here + '>' + next)) return next
      return roads.links[here].find((j) => j !== last && !closed.has(here + '>' + j)) ?? next
    },
  }
  const usable = roads.nodes.map((_, i) => i).filter((i) => roads.links[i]?.length > 1)
  const spots = usable.length ? usable : roads.nodes.map((_, i) => i).filter((i) => roads.links[i]?.length)
  const beside = spots.filter((i) => o.route.some((p) => near(i, p) < 130))
  let length = 0
  roads.links.forEach((list, i) => list.forEach((j) => j > i && (length += near(i, roads.nodes[j]))))
  const count = spots.length ? Math.min(o.count ?? 30, Math.floor(length / 45)) : 0

  const cars: Car[] = []
  const free = (x: number, z: number, self: Vehicle) =>
    ![...o.others, ...cars].some((c) => c !== self && Math.hypot(c.x - x, c.z - z) < 18)
  /** Puts a car on an open street from one of the nodes; false if there was no room. */
  function settle(c: Car, from: number[]) {
    for (let k = 0; k < 24; k++) {
      const a = from[Math.floor(rnd() * from.length)]
      const ways = roads.links[a].filter((b) => !closed.has(a + '>' + b))
      if (!ways.length) continue
      park(c, town, a, ways[Math.floor(rnd() * ways.length)], rnd() * 0.7)
      if (free(c.x, c.z, c)) return true
    }
    return false
  }
  const lit = () => ((stage.sky?.state.lamps.value ?? 0) > 0.3 ? 1 : 0)
  function show(c: Car) {
    const u = c.unit
    u.place(c.x, c.y, c.z, c.heading)
    u.craft.root.rotation.set(c.pitch, -c.heading, c.roll, 'YXZ')
    u.state.throttle = c.speed / 25
    u.state.roll = c.steer
    u.state.lamps = lit()
  }
  for (let i = 0; i < count; i++) {
    const name = kinds[i % kinds.length]
    const unit = stage.unit(name, i * 5 + o.seed, {
      id: `traffic-${i}`,
      name: names[name],
      kind: 'vehicle',
      side: 'civilian',
      hp: 45,
    })
    const c: Car = Object.assign(makeVehicle(makeChassis(unit.target.half), 6.5 + rnd() * 4), { unit })
    // Two in three start beside the drive, the rest anywhere in the city.
    if (!settle(c, i % 3 && beside.length ? beside : spots)) {
      stage.remove(unit)
      continue
    }
    cars.push(c)
    town.vehicles.push(c)
    show(c)
  }
  town.vehicles.push(...o.others)

  let wait = 0,
    turn = 0
  /** Cars left far behind come back, out of sight, where the action now is. */
  function recycle(focus: Spot) {
    const eye = stage.camera?.position
    if (!eye || !cars.length) return
    const c = cars[turn++ % cars.length]
    if (c.dead || turn % 3 === 0) return
    const far = (p: Spot, d: number) => Math.hypot(c.x - p.x, c.z - p.z) > d
    if (!far(eye, 480) || !far(focus, 420)) return
    const ring = spots.filter((i) => near(i, focus) > 160 && near(i, focus) < 360 && near(i, eye) > 260)
    if (ring.length && settle(c, ring)) show(c)
  }
  return {
    town,
    cars,
    update(dt: number, focus: Spot) {
      for (const c of cars) {
        c.dead = c.unit.target.hp <= 0
        drive(c, dt, town)
        show(c)
      }
      if ((wait += dt) > 0.5) ((wait = 0), recycle(focus))
    },
  }
}
export type Traffic = ReturnType<typeof makeTraffic>
