/** Civilian cars for the streets, on the same physics as the patrol city. */
import { Frustum, Matrix4, Sphere, Vector3 } from 'three'
import {
  badStreets,
  untie,
  drive,
  kerbRoom,
  LANE,
  makeChassis,
  makeVehicle,
  onParked,
  overlaps,
  park,
  sortPeople,
  standing,
  turnFits,
  hitsParked,
  wander,
  type Town,
  type Vehicle,
} from '../driving'
import type { MetroCity } from '../metro/atlas'
import type { Stage, Unit } from '../stage'
import { random } from '../util'

type Spot = { x: number; z: number }
/** `idle` counts seconds standing still */
export type Car = Vehicle & {
  unit: Unit
  idle: number
}
const kinds = ['car', 'car', 'van', 'car', 'pickup', 'car', 'truck', 'car'] as const
const names = { car: 'Car', van: 'Van', pickup: 'Pickup', truck: 'Lorry' }
/** How many cars the streets carry at each picture quality */
const crowd = { low: 56, medium: 84, high: 104 }

export function makeTraffic(
  stage: Stage<MetroCity>,
  o: {
    seed: number
    count?: number
    /** The drive the convoy takes. The cars start thickest beside it. */
    route: Spot[]
    /** Vehicles that others must stop for */
    others: Vehicle[]
    /** Is the street from one node to the next kept for the column just now? Nobody turns into it. */
    shut?(a: number, b: number): boolean
    /** Seconds until the column needs the road under a box: see `Town.due` */
    due?: Town['due']
    /** Is this box on road the column has still to use: see `Town.kept` */
    kept?: Town['kept']
  },
) {
  const world = stage.world,
    roads = world.roads,
    rnd = random(o.seed + 17)
  const near = (i: number, p: Spot) => Math.hypot(roads.nodes[i].x - p.x, roads.nodes[i].z - p.z)
  const kerbs = kerbRoom(roads, world.parked ?? []),
    bad = badStreets(roads, kerbs, world.parked ?? [])
  const doubles = (a: number, b: number, c: number) => {
    const p = roads.nodes[a],
      q = roads.nodes[b],
      r = roads.nodes[c]
    const ux = q.x - p.x,
      uz = q.z - p.z,
      vx = r.x - q.x,
      vz = r.z - q.z
    return ux * vx + uz * vz < -0.85 * Math.hypot(ux, uz) * Math.hypot(vx, vz)
  }
  /** Never taken; or shut now, or with no way on but one that is: cars would be forced down the column's road. */
  function closed(a: number, b: number) {
    if (bad.has(a + '>' + b)) return true
    const shut = o.shut
    if (!shut) return false
    if (shut(a, b)) return true
    let ways = 0
    for (const c of roads.links[b]) {
      if (c === a) continue
      // Doubling back is no way on: a car cannot turn that tightly without swinging into the other lane.
      if (!shut(b, c) && !doubles(a, b, c)) return false
      ways++
    }
    return ways > 0
  }
  const parked = standing(world.parked ?? [])
  const town: Town = {
    roads,
    kerbs,
    height: (x, z) => world.height(x, z),
    vehicles: [],
    due: o.due,
    kept: o.kept,
    parked,
    get people() {
      return stage.state.people?.people ?? []
    },
    choose(v, here, last) {
      let next = wander(v, town, rnd, here, last)
      for (let i = 0; i < 6 && closed(here, next); i++) next = wander(v, town, rnd, here, last)
      if (!closed(here, next)) return next
      const open = roads.links[here].filter((j) => j !== last && !closed(here, j))
      // With no drivable way open, one kept for the column, to wait at, sooner than a turn it cannot make.
      const clean = roads.links[here].filter((j) => j !== last && !bad.has(here + '>' + j))
      // And one that clears the parked cars before one that does not, whatever it has to wait for.
      const fits = (j: number) => turnFits(v, town, here, j),
        clears = (j: number) => fits(j) && !hitsParked(v, town, here, j)
      return (
        open.find(clears) ??
        clean.find(clears) ??
        open.find(fits) ??
        clean.find(fits) ??
        open[0] ??
        clean[0] ??
        next
      )
    },
  }
  const usable = roads.nodes.map((_, i) => i).filter((i) => roads.links[i]?.length > 1)
  const spots = usable.length ? usable : roads.nodes.map((_, i) => i).filter((i) => roads.links[i]?.length)
  const beside = spots.filter((i) => o.route.some((p) => near(i, p) < 130))
  // Thickest where the drive begins, which is where the player looks first.
  const early = o.route.length ? spots.filter((i) => near(i, o.route[0]) < 420) : []
  let length = 0
  roads.links.forEach((list, i) => list.forEach((j) => j > i && (length += near(i, roads.nodes[j]))))
  const quality = stage.tools?.post?.quality ?? stage.tools?.settings?.quality ?? 'high'
  const count = spots.length ? Math.min(o.count ?? crowd[quality], Math.floor(length / 45)) : 0

  const cars: Car[] = []
  /** Room to stand a car here: clear of the others and the road they hold, and not on the column's doorstep */
  const free = (x: number, z: number, heading: number, self: Vehicle) => {
    const { wide, long, rear } = self.chassis
    // park() puts the rear axle here. Test the whole body and the area
    // where the first step of acceleration will carry the front bumper.
    const fx = Math.sin(heading),
      fz = -Math.cos(heading)
    const surface = world.walks?.footing
    if (surface)
      for (let s = rear - long - 1.5; s <= rear + long + 3; s += 1.5)
        if (surface(x + s * fx, z + s * fz) === 'zebra') return false
    x += rear * fx
    z += rear * fz
    for (const p of town.people) {
      if (p.hidden) continue
      const dx = p.x - x,
        dz = p.z - z
      if (
        Math.abs(dx) < 9 &&
        Math.abs(dz) < 9 &&
        Math.abs(dx * fx + dz * fz) < long + 1.5 &&
        Math.abs(dx * fz - dz * fx) < wide + 1.8
      )
        return false
    }
    if (o.others.some((c) => Math.hypot(c.x - x, c.z - z) < 30)) return false
    if (onParked(parked, x, z, heading, wide + 0.2, long + 0.5)) return false
    if (o.due && o.due(x, z, heading, wide, long + 3) < 25) return false
    return !cars.some((c) => {
      if (c === self) return false
      if (Math.hypot(c.x - x, c.z - z) < 14) return true
      for (let i = 0; i < c.feet * 3; i += 3)
        if (
          overlaps(
            x,
            z,
            heading,
            wide + 0.3,
            long + 1,
            c.foot[i],
            c.foot[i + 1],
            c.foot[i + 2],
            c.chassis.wide,
            c.chassis.long,
          )
        )
          return true
      return false
    })
  }
  /** Puts a car on an open street from one of the nodes; false if there was no room. */
  function settle(c: Car, from: number[], allowed?: (x: number, z: number) => boolean) {
    for (let k = 0; k < 24; k++) {
      const a = from[Math.floor(rnd() * from.length)]
      const ways = roads.links[a].filter((b) => !closed(a, b))
      if (!ways.length) continue
      const b = ways[Math.floor(rnd() * ways.length)],
        share = rnd() * 0.7,
        long = near(a, roads.nodes[b])
      // Not past a junction's stop line, where it would have to drive on whatever is coming.
      if (roads.links[b].length > 2 && long * (1 - share) < 14) continue
      // Roughly where its lane would put it, so a car with nowhere to go is left alone.
      const h = Math.atan2(roads.nodes[b].x - roads.nodes[a].x, roads.nodes[b].z - roads.nodes[a].z)
      const x = roads.nodes[a].x + Math.sin(h) * long * share - Math.cos(h) * LANE,
        z = roads.nodes[a].z + Math.cos(h) * long * share + Math.sin(h) * LANE
      // This heading counts from +z; a vehicle's counts from -z.
      if (!free(x, z, Math.PI - h, c) || (allowed && !allowed(x, z))) continue
      park(c, town, a, b, share)
      return true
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
    const c: Car = Object.assign(makeVehicle(makeChassis(unit.target.half), 6.5 + rnd() * 4.5), {
      unit,
      idle: 0,
    })
    // Most start near the beginning of the drive or along it, the rest anywhere in the city.
    const where = i % 2 && early.length ? early : i % 8 && beside.length ? beside : spots
    if (!settle(c, where) && !settle(c, spots)) {
      stage.remove(unit)
      continue
    }
    // On a fast picture they take turns to look ahead, so that no frame does all of them.
    c.since = (i % 4) * 0.008
    cars.push(c)
    town.vehicles.push(c)
    show(c)
  }
  town.vehicles.push(...o.others)

  /** Two or more waiting on each other would wait for ever: one of them backs up. */
  function unknot() {
    for (const c of cars) {
      if (c.stuck < 8) continue
      const knot: Vehicle[] = [c]
      let o = c.blocker as Vehicle | null
      for (let n = 0; o && o !== c && n < 12; n++) {
        knot.push(o)
        o = o.blocker && 'chassis' in o.blocker ? (o.blocker as Vehicle) : null
      }
      if (o === c) untie(knot, town)
    }
  }
  let wait = 0,
    turn = 0
  const view = new Frustum(),
    matrix = new Matrix4(),
    ball = new Sphere(new Vector3(), 25)
  /** The second, smaller picture, when the stage has one showing. */
  const escort = stage.state as {
    escortVisible?: ((x: number, y: number, z: number, r: number) => boolean) | null
  }
  /** Would anyone see a car at this spot? Beyond a kilometre and a half it is a dot. */
  function seen(x: number, z: number) {
    const eye = stage.camera!
    eye.updateMatrixWorld()
    view.setFromProjectionMatrix(matrix.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse))
    const y = town.height(x, z) + 1
    ball.center.set(x, y, z)
    if (eye.position.distanceTo(ball.center) < 1500 && view.intersectsSphere(ball)) return true
    return !!escort.escortVisible?.(x, y, z, 10)
  }
  /** Stands the car somewhere else near the action, if neither where it is nor where it goes is in view. */
  function move(c: Car, focus: Spot) {
    if (!stage.camera || seen(c.x, c.z)) return false
    const ring = spots.filter((i) => {
      const d = near(i, focus)
      return d > 110 && d < 380 && !seen(roads.nodes[i].x, roads.nodes[i].z)
    })
    // Looked at from so high that everything near shows: then from just beyond.
    const from = ring.length ? ring : spots.filter((i) => near(i, focus) > 330 && near(i, focus) < 520)
    // It is stood within a couple of metres of the spot asked about: all round that must be out of sight too.
    const hidden = (x: number, z: number) =>
      !seen(x, z) && !seen(x - 3, z) && !seen(x + 3, z) && !seen(x, z - 3) && !seen(x, z + 3)
    if (!from.length || !settle(c, from, hidden)) return false
    c.idle = 0
    show(c)
    return true
  }
  /** Cars left far behind, or going nowhere, come back where the action now is. */
  function recycle(focus: Spot) {
    if (!stage.camera || !cars.length) return
    let moved = 0
    for (let n = 0; n < 16 && moved < 3; n++) {
      const c = cars[turn++ % cars.length]
      if (c.dead) continue
      const far = Math.hypot(c.x - focus.x, c.z - focus.z) > 430
      if ((far || c.idle > 14) && move(c, focus)) moved++
    }
  }
  return {
    town,
    cars,
    move,
    update(dt: number, focus: Spot) {
      sortPeople(town)
      for (const c of cars) {
        c.dead = c.unit.target.hp <= 0
        drive(c, dt, town)
        c.idle = c.speed < 0.3 ? c.idle + dt : 0
        show(c)
      }
      if ((wait += dt) > 0.25) ((wait = 0), unknot(), recycle(focus))
    },
  }
}
export type Traffic = ReturnType<typeof makeTraffic>
