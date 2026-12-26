import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import * as D from '../src/strike/driving.ts'
import { cities } from '../src/strike/metro/atlas.ts'
import { KERB, PAVING, ZEBRA, makeMetroPlan, roadLift } from '../src/strike/metro/plan.ts'
import { makeConvoy } from '../src/strike/operations/convoy.ts'
import { makeRoute } from '../src/strike/operations/route.ts'
import { makeTownsfolk } from '../src/strike/townsfolk.ts'

const halves = {
  car: [0.92, 0.72, 2.33],
  van: [1, 1.16, 2.71],
  pickup: [1, 0.95, 2.7],
  truck: [1.27, 1.72, 3.9],
}
const stride = (_, clip) => (clip === 'run' ? 4.2 : clip === 'limp' ? 0.8 : 1.35)

/** Items by 40 m square */
const bins = (list, spread) => {
  const map = new Map()
  for (const o of list) {
    const [x0, x1, z0, z1] = spread(o)
    for (let i = Math.floor(x0 / 40); i <= Math.floor(x1 / 40); i++)
      for (let j = Math.floor(z0 / 40); j <= Math.floor(z1 / 40); j++) {
        const k = `${i}:${j}`
        map.get(k)?.push(o) ?? map.set(k, [o])
      }
  }
  return (x, z) => map.get(`${Math.floor(x / 40)}:${Math.floor(z / 40)}`) ?? []
}
const streetsOf = (plan) => {
  const list = plan.edges.map((e, k) => {
    const a = plan.roads.nodes[e.a],
      b = plan.roads.nodes[e.b],
      len = Math.hypot(b.x - a.x, b.z - a.z)
    return { a, b, len, ux: (b.x - a.x) / len, uz: (b.z - a.z) / len, half: e.half, zebras: plan.zebras[k] }
  })
  return bins(list, ({ a, b }) => [
    Math.min(a.x, b.x) - 12,
    Math.max(a.x, b.x) + 12,
    Math.min(a.z, b.z) - 12,
    Math.max(a.z, b.z) + 12,
  ])
}
/** Metres along and to the side of a street */
const on = (s, x, z) => [(x - s.a.x) * s.ux + (z - s.a.z) * s.uz, (z - s.a.z) * s.ux - (x - s.a.x) * s.uz]
/** In a carriageway, and how far from the nearest zebra */
function road(streets, x, z) {
  let inRoad = false,
    zebra = Infinity
  for (const s of streets(x, z)) {
    const [f, side] = on(s, x, z)
    if (f < 0 || f > s.len) continue
    if (Math.abs(side) < s.half + 0.3) for (const c of s.zebras) zebra = Math.min(zebra, Math.abs(f - c))
    if (Math.abs(side) < s.half - 0.3) inRoad = true
  }
  return { inRoad, zebra }
}
const inBox = (x, z, c, grow) => {
  const s = Math.sin(c.heading),
    k = Math.cos(c.heading),
    dx = x - c.x,
    dz = z - c.z
  return Math.abs(dx * s - dz * k) < c.long + grow && Math.abs(dx * k + dz * s) < c.wide + grow
}

/** Only what the street life, the traffic and the convoy touch */
function makeStage(plan) {
  const lots = bins(plan.lots, (l) => {
    const r = Math.hypot(l.w, l.d) / 2
    return [l.x - r, l.x + r, l.z - r, l.z + r]
  })
  const blocked = (x, z) =>
    lots(x, z).some((l) => {
      const c = Math.cos(l.heading),
        s = Math.sin(l.heading)
      return (
        Math.abs((x - l.x) * c + (z - l.z) * s) < l.w / 2 && Math.abs((z - l.z) * c - (x - l.x) * s) < l.d / 2
      )
    })
  const units = []
  return {
    units,
    world: { ...plan, blocked },
    scene: new T.Scene(),
    camera: new T.PerspectiveCamera(),
    state: { people: null, crowd: null },
    sky: { state: { lamps: { value: 0 }, preset: { rain: 0 } } },
    tools: { settings: { quality: 'low' }, assets: { crowd: () => ({ root: new T.Group(), stride }) } },
    unit(craft, _, o) {
      const half = new T.Vector3(...halves[craft]),
        root = new T.Group()
      const u = {
        craft: { root, half, dispose() {} },
        state: { throttle: 0, roll: 0, lamps: 0, damage: 0 },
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
    remove: (u) => units.splice(units.indexOf(u), 1),
  }
}

for (const spec of cities) {
  test(`${spec.name}: the pavements are one network and cross only on painted zebras`, () => {
    const plan = makeMetroPlan(spec)
    const { nodes, links, crossings, footing, footHeight } = plan.walks
    const seen = new Set([0]),
      stack = [0]
    while (stack.length) for (const v of links[stack.pop()]) if (!seen.has(v)) (seen.add(v), stack.push(v))
    assert.equal(seen.size, nodes.length)
    const streets = streetsOf(plan)
    let stray = 0,
      bare = 0
    links.forEach((list, i) =>
      list.forEach((j) => {
        if (j < i) return
        const a = nodes[i],
          b = nodes[j],
          d = Math.hypot(b.x - a.x, b.z - a.z),
          mx = (a.x + b.x) / 2,
          mz = (a.z + b.z) / 2
        if (crossings.has(`${i}>${j}`)) {
          assert.ok(crossings.has(`${j}>${i}`))
          // The middle of the walk is the middle of a painted zebra, and both ends are off the road.
          if (road(streets, mx, mz).zebra > 0.6) bare++
          assert.equal(footing(mx, mz), 'zebra', 'middle of a crossing')
          assert.ok(Math.abs(footHeight(mx, mz) - plan.surface(mx, mz) - roadLift(3)) < 1e-6)
          if (footing(a.x, a.z) === 'pavement')
            assert.ok(Math.abs(footHeight(a.x, a.z) - plan.surface(a.x, a.z) - PAVING) < 1e-6)
          assert.ok(d > 2 * KERB + 8, `short crossing ${d}`)
          return
        }
        for (let k = 0; k <= d; k++) {
          const at = road(streets, a.x + ((b.x - a.x) * k) / d, a.z + ((b.z - a.z) * k) / d)
          if (at.inRoad && at.zebra > ZEBRA / 2) return void stray++
        }
      }),
    )
    assert.equal(bare, 0, 'crossings without paint')
    assert.equal(stray, 0, 'pavement links in the road')
    assert.ok(crossings.size / 2 > 300, `crossings ${crossings.size / 2}`)
    // Nobody parks on the paint.
    for (const c of plan.parked) assert.ok(road(streets, c.x, c.z).zebra > ZEBRA / 2 + 2)
  })

  if (![cities[0], cities[3], cities[7]].includes(spec)) continue
  test(`${spec.name}: people wait, cross on the zebra and never pass through a vehicle`, () => {
    const plan = makeMetroPlan(spec)
    const stage = makeStage(plan),
      route = makeRoute(plan.roads, 5, 1500)
    const convoy = makeConvoy(stage, route, { seed: 5, kind: 'aid', speed: 12, count: 4 })
    const folk = stage.state.people,
      streets = streetsOf(plan)
    assert.ok(folk.people.length > 200, `people ${folk.people.length}`)
    const overlaps = [],
      astray = [],
      // When each person last had a vehicle beside them
      beside = new Map(),
      was = new Set()
    let longest = 0,
      across = 0
    for (let t = 0; t < 90; t += 1 / 30) {
      convoy.update(1 / 30, true)
      const lead = convoy.units[0].target.position
      stage.camera.position.set(lead.x + 120, 220, lead.z + 160)
      stage.camera.lookAt(lead.x, 0, lead.z)
      folk.advance(1 / 30, plan.height)
      const cars = stage.units.map((u) => ({
        x: u.target.position.x,
        z: u.target.position.z,
        heading: u.target.heading,
        wide: u.target.half.x,
        long: u.target.half.z,
      }))
      for (const c of plan.parked) if (Math.hypot(c.x - lead.x, c.z - lead.z) < 400) cars.push(c)
      for (const p of folk.people) {
        const by = cars.filter((c) => Math.abs(c.x - p.x) < 9 && Math.abs(c.z - p.z) < 9)
        if (by.some((c) => inBox(p.x, p.z, c, 0.25))) overlaps.push(`${t.toFixed(1)} person ${p.id}`)
        const at = road(streets, p.x, p.z)
        // Off the paint only while getting round a vehicle, and on the way back from that
        if (by.length) beside.set(p.id, t)
        if (at.inRoad && at.zebra > 1.9 && p.mood === 'calm' && !(t - beside.get(p.id) < 6))
          astray.push(`${t.toFixed(1)} person ${p.id}, ${at.zebra.toFixed(1)} m from a zebra`)
        longest = Math.max(longest, p.kerb ?? 0)
        if (p.crossing) was.add(p.id)
        else if (was.delete(p.id)) across++
      }
    }
    assert.deepEqual(overlaps.slice(0, 5), [], `${overlaps.length} overlaps`)
    assert.deepEqual(astray.slice(0, 5), [], `${astray.length} strays`)
    assert.ok(longest < 45, `waited ${longest.toFixed(1)} s`)
    assert.ok(across > 40, `crossed ${across}`)
    // Whoever is still on the road has not been there long.
    assert.ok(was.size < folk.people.length / 4)
  })
}

test('Miro Delta at 20 fps: a turning lorry clears a stopped cab coming the other way', () => {
  // The two approaches and measured truck poses at the start of the turn.
  // Keep this independent of which vehicles are randomly assigned the route.
  const nodes = [
    [-1559.196839, -111.346094],
    [-1555.152761, -159.328637],
    [-1540.146741, -158.846414],
    [-1500, -169.318182],
    [-1460, -155],
  ].map(([x, z]) => ({ x, z }))
  const road = { nodes, links: [[1], [0, 2], [1, 3], [2, 4], [3]] }
  const town = {
    roads: road,
    people: [],
    vehicles: [],
    height: () => 0,
    choose: (_, here, last) => Math.max(0, Math.min(4, here + (here > last ? 1 : -1))),
  }
  const chassis = D.makeChassis({ x: 1.27, y: 1.72, z: 3.9 })
  const moving = D.makeVehicle(chassis, 8.7),
    other = D.makeVehicle(chassis, 8.9)
  D.park(moving, town, 0, 1)
  D.park(other, town, 3, 2)
  town.vehicles.push(moving, other)
  function at(v, x, z, h, s, steer, speed, accel = 0) {
    D.setOut(v, v.marks[0] - s, town.height)
    Object.assign(v, {
      x,
      z,
      ax: x - chassis.rear * Math.sin(h),
      az: z + chassis.rear * Math.cos(h),
      steer,
      heading: h,
      course: h,
      speed,
      accel,
    })
    D.cover(v)
  }
  at(moving, -1550.645, -155.795, 0.6584, 0.937, 0.606, 2.68, -1.77)
  at(other, -1542.396, -161.479, -1.688, 0.008, 0.1114, 0)
  moving.claim = 1
  moving.claimAt = moving.marks[0]
  for (let i = 0; i < 55; i++) {
    D.drive(moving, 0.05, town)
    assert.ok(
      !D.overlaps(
        moving.x,
        moving.z,
        moving.heading,
        chassis.wide,
        chassis.long,
        other.x,
        other.z,
        other.heading,
        chassis.wide,
        chassis.long,
      ),
      `Truck bodies intersect at ${i / 20} s`,
    )
  }
  assert.equal(moving.speed, 0, 'the driver holds short of the oncoming cab')
  assert.ok(moving.x > -1550.5, 'the turn started')
  town.vehicles.pop()
  for (let i = 0; i < 55; i++) D.drive(moving, 0.05, town)
  assert.ok(moving.speed > 2 && moving.x > -1547, 'the turn resumes when the lane clears')
})

/** One zebra from (0, 0) to (0, 16), the road running east to west between the kerbs. */
function crossroad() {
  const walks = {
    nodes: [
      { x: 0, z: 0 },
      { x: 0, z: 16 },
    ],
    links: [[1], [0]],
    crossings: new Set(['0>1', '1>0']),
  }
  const folk = makeTownsfolk(walks, stride, 3)
  const p = folk.add('civilian', 'stroll', 0, walks.nodes[0])
  return { folk, p }
}
const car = (o) => ({ x: 0, z: 8, heading: Math.PI / 2, speed: 0, chassis: { wide: 1, long: 2.4 }, ...o })

test('someone at a kerb lets a fast car go by before stepping off', () => {
  const { folk, p } = crossroad()
  const v = car({ x: -60, speed: 10 })
  folk.mind([v])
  let stepped = null
  for (let t = 0; t < 20; t += 1 / 30) {
    v.x += v.speed / 30
    folk.advance(1 / 30, () => 0)
    if (p.crossing && stepped === null) stepped = v.x
    if (!p.crossing && stepped === null) assert.ok(p.z < KERB, `in the road at ${p.z}`)
    assert.ok(!inBox(p.x, p.z, { x: v.x, z: v.z, heading: v.heading, wide: 1, long: 2.4 }, 0.25))
  }
  assert.ok(stepped !== null && stepped > 2, `stepped off with the car at ${stepped}`)
})

test('a car standing on the zebra is walked round, not through', () => {
  const { folk, p } = crossroad()
  const v = car({})
  folk.mind([v])
  let over = false
  for (let t = 0; t < 45 && !over; t += 1 / 30) {
    folk.advance(1 / 30, () => 0)
    assert.ok(!inBox(p.x, p.z, { x: 0, z: 8, heading: v.heading, wide: 1, long: 2.4 }, 0.25), `${p.x} ${p.z}`)
    over = p.z > 14
  }
  assert.ok(over, `stopped at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`)
})

test('a queue covering the zebra sends walkers along the pavement to the next crossing', () => {
  const walks = {
    nodes: [
      { x: 0, z: 0 },
      { x: 0, z: 16 },
      { x: 28, z: 0 },
      { x: 28, z: 16 },
    ],
    links: [
      [1, 2],
      [0, 3],
      [0, 3],
      [2, 1],
    ],
    crossings: new Set(['0>1', '1>0', '2>3', '3>2']),
  }
  const folk = makeTownsfolk(walks, stride, 11)
  const p = folk.add('civilian', 'stroll', 0, walks.nodes[0])
  folk.place(p, 0, 1, 0)
  folk.mind([car({})])
  let turned = false
  for (let i = 0; i < 30 * 27; i++) {
    folk.advance(1 / 30, () => 0)
    assert.ok(!p.crossing && p.z < KERB, `stepped off at ${i / 30} s`)
    if (p.x > 3) {
      turned = true
      break
    }
  }
  assert.ok(turned, 'kept waiting with a clear pavement available')
})

test('someone at the kerb hears a column coming around the corner and waits through its tail', () => {
  const { folk, p } = crossroad()
  // Coming from the south, then turning east across the walk. A straight extrapolation never sees it.
  const x = Float64Array.from({ length: 161 }, (_, i) => Math.max(-40, i - 100))
  const z = Float64Array.from(x, (_, i) => Math.max(8, 68 - i))
  const cars = [20, 0].map((s) => ({ s, ghost: car({ x: x[s], z: z[s], heading: 0, from: -2, speed: 13 }) }))
  folk.column({ x, z, length: 160, top: new Float64Array(x.length).fill(13) }, cars, 13)
  folk.mind(cars.map((c) => c.ghost))
  let left = false
  for (let i = 0; i < 12 * 30; i++) {
    for (const c of cars) {
      c.s = Math.min(160, c.s + 13 / 30)
      Object.assign(c.ghost, {
        x: x[Math.round(c.s)],
        z: z[Math.round(c.s)],
        heading: c.s > 60 ? Math.PI / 2 : 0,
      })
    }
    folk.advance(1 / 30, () => 0)
    if (p.crossing) {
      assert.ok(cars[1].s > 102, `crossed with tail at ${cars[1].s}`)
      left = true
    }
  }
  assert.ok(left, 'the pavement clears once the tail passes')
})

test('a stationary column a block away does not close the crossing', () => {
  const { folk, p } = crossroad()
  const x = Float64Array.from({ length: 161 }, (_, i) => i - 80)
  const cars = [{ s: 0, ghost: car({ from: -2, x: -80 }) }]
  folk.column(
    { x, z: new Float64Array(x.length).fill(8), length: 160, top: new Float64Array(x.length).fill(13) },
    cars,
    13,
  )
  folk.mind([cars[0].ghost])
  for (let i = 0; i < 100; i++) folk.advance(1 / 30, () => 0)
  assert.ok(p.crossing)
})
