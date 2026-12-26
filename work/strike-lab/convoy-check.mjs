// Drives the convoy through real city plans and counts stalls and overlaps.
import * as T from 'three'
import { makeConvoy } from '../../src/strike/operations/convoy.ts'
import { makeRoute } from '../../src/strike/operations/route.ts'
import { makePlan } from '../../src/strike/city/plan.ts'
import { parkedCars } from '../../src/strike/driving.ts'
import { makeTownsfolk } from '../../src/strike/townsfolk.ts'

const halves = {
  car: [0.92, 0.72, 2.33],
  van: [1, 1.16, 2.71],
  pickup: [1, 0.95, 2.7],
  truck: [1.27, 1.72, 3.9],
}
const worlds = []
const metro = await import('../../src/strike/metro/world.ts').catch(() => null)
const plan = makePlan()
worlds.push([
  'patrol city',
  {
    roads: plan.roads,
    walks: plan.walks,
    parked: parkedCars(plan.props),
    height: plan.height,
    blocked: plan.blocked ?? (() => false),
    places: {},
  },
])
console.log('metro world module:', metro ? Object.keys(metro) : 'not present')

function stageFor(world) {
  const units = []
  const camera = new T.PerspectiveCamera()
  return {
    units,
    world,
    camera,
    scene: new T.Scene(),
    state: { people: makeTownsfolk(world.walks, () => 1.2, 5, world.blocked) },
    sky: { state: { lamps: { value: 0 } } },
    unit(craft, _, o) {
      const half = new T.Vector3(...halves[craft])
      const root = new T.Group()
      const u = {
        craft: { root, half },
        state: { throttle: 0, roll: 0, lamps: 0 },
        target: { ...o, maxHp: o.hp, half, position: new T.Vector3(), heading: 0 },
        place(x, y, z, heading) {
          root.position.set(x, y, z)
          u.target.position.set(x, y + half.y, z)
          u.target.heading = heading
        },
      }
      units.push(u)
      return u
    },
    remove(u) {
      units.splice(units.indexOf(u), 1)
    },
  }
}
/** Separating axes for two boxes on the ground. */
const overlap = (a, b) => {
  const axes = [a, b].flatMap((u) => {
    const h = u.target.heading
    return [
      [Math.sin(h), -Math.cos(h)],
      [Math.cos(h), Math.sin(h)],
    ]
  })
  return axes.every(([x, z]) => {
    const size = (u) => {
      const h = u.target.heading
      return (
        u.target.half.z * Math.abs(Math.sin(h) * x - Math.cos(h) * z) +
        u.target.half.x * Math.abs(Math.cos(h) * x + Math.sin(h) * z)
      )
    }
    const d = Math.abs(
      (b.target.position.x - a.target.position.x) * x + (b.target.position.z - a.target.position.z) * z,
    )
    return d < size(a) + size(b) - 0.3
  })
}
for (const [name, world] of worlds) {
  let arrived = 0,
    runs = 0,
    hits = 0,
    frames = 0,
    worst = 0,
    ms = 0,
    pace = 0
  for (let seed = 1; seed <= 8; seed++) {
    const stage = stageFor(world)
    const route = makeRoute(world.roads, seed, 700 + seed * 220)
    const convoy = makeConvoy(stage, route, { seed, kind: 'aid', speed: 12, count: 4 })
    stage.camera.position.copy(convoy.at(0)).y += 40
    let still = 0,
      t = 0
    const hit = new Set()
    for (; t < 500 && !convoy.arrived; t += 1 / 30) {
      const before = convoy.distance,
        clock = performance.now()
      convoy.update(1 / 30, true)
      stage.state.people.advance(1 / 30, world.height)
      ms += performance.now() - clock
      frames++
      const lead = convoy.units[0].target.position
      stage.camera.position.set(lead.x, 40, lead.z + 30)
      still = convoy.distance - before < 0.01 ? still + 1 / 30 : 0
      worst = Math.max(worst, still)
      for (const u of convoy.units)
        for (const o of stage.units)
          if (o.target.side === 'civilian' && overlap(u, o)) {
            const k = u.target.id + o.target.id
            if (!hit.has(k)) {
              const a = u.target,
                b = o.target
              console.log(
                seed,
                k,
                't',
                t.toFixed(1),
                'rel',
                (((((b.heading - a.heading) * 180) / Math.PI + 540) % 360) - 180).toFixed(0),
                'dist',
                a.position.distanceTo(b.position).toFixed(1),
                'cv',
                (u.state.throttle * 25).toFixed(1),
                'ov',
                (o.state.throttle * 25).toFixed(1),
                'side',
                (
                  (b.position.x - a.position.x) * Math.cos(a.heading) +
                  (b.position.z - a.position.z) * Math.sin(a.heading)
                ).toFixed(1),
                'ahead',
                (
                  (b.position.x - a.position.x) * Math.sin(a.heading) -
                  (b.position.z - a.position.z) * Math.cos(a.heading)
                ).toFixed(1),
              )
              hit.add(k)
            }
          }
    }
    runs++
    hits += hit.size
    if (convoy.arrived) (arrived++, (pace += convoy.length / t))
  }
  console.log(
    `${name}: ${arrived}/${runs} arrived, average ${(pace / arrived).toFixed(1)} m/s, longest lead stop ${worst.toFixed(1)} s, ${hits} vehicle overlaps, ${(ms / frames).toFixed(2)} ms per frame`,
  )
}
