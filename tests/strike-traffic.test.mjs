import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import * as D from '../src/strike/driving.ts'
import { makeMetroPlan } from '../src/strike/metro/plan.ts'
import { operations } from '../src/strike/operations/briefs.ts'
import { makeConvoy } from '../src/strike/operations/convoy.ts'
import { makeRoute } from '../src/strike/operations/route.ts'

const halves = {
  car: [0.92, 0.72, 2.33],
  van: [1, 1.16, 2.71],
  pickup: [1, 0.95, 2.7],
  truck: [1.27, 1.72, 3.9],
}
/** Only what the traffic and the convoy touch; no people, so only the cars are measured. */
function makeStage(plan) {
  const units = []
  return {
    units,
    world: { ...plan, blocked: () => false },
    scene: new T.Scene(),
    camera: new T.PerspectiveCamera(),
    state: { people: null, crowd: null },
    sky: { state: { lamps: { value: 0 } } },
    tools: { settings: { quality: 'high' } },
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
function overlap(a, b) {
  const p = a.target,
    q = b.target
  const dx = q.position.x - p.position.x,
    dz = q.position.z - p.position.z
  if (dx * dx + dz * dz > 90) return false
  const one = (p, q) => {
    const s = Math.sin(p.heading),
      c = Math.cos(p.heading),
      sin = Math.abs(Math.sin(q.heading - p.heading)),
      cos = Math.abs(Math.cos(q.heading - p.heading))
    return (
      Math.abs(dx * s - dz * c) < p.half.z + sin * q.half.x + cos * q.half.z - 0.1 &&
      Math.abs(dx * c + dz * s) < p.half.x + cos * q.half.x + sin * q.half.z - 0.1
    )
  }
  return one(p, q) && one(q, p)
}
const plans = new Map()
function start(number, traffic) {
  const op = operations.find((o) => o.number === number)
  const plan = plans.get(op.city.id) ?? plans.set(op.city.id, makeMetroPlan(op.city)).get(op.city.id)
  const stage = makeStage(plan)
  const route = makeRoute(plan.roads, op.seed, op.metres)
  const convoy = makeConvoy(stage, route, {
    seed: op.seed,
    kind: op.fleet,
    speed: op.speed,
    count: op.count,
    traffic,
  })
  return { convoy, stage }
}
const DT = 1 / 30
function step({ convoy, stage }, move = true) {
  const lead = convoy.units[0].target.position
  stage.camera.position.set(lead.x, lead.y + 250, lead.z + 200)
  stage.camera.lookAt(lead.x, 0, lead.z)
  convoy.update(DT, move)
}
/** A unit, or a parked car from the plan, as a box on the ground. */
const boxOf = (u) =>
  u.target
    ? {
        x: u.target.position.x,
        z: u.target.position.z,
        h: u.target.heading,
        w: u.target.half.x,
        l: u.target.half.z,
      }
    : { x: u.x, z: u.z, h: u.heading, w: u.wide, l: u.long }
/** More than paint on paint: more than 8 cm into each other. */
const hit = (a, b) => D.overlaps(a.x, a.z, a.h, a.w - 0.04, a.l - 0.04, b.x, b.z, b.h, b.w - 0.04, b.l - 0.04)
const view = new T.Frustum(),
  matrix = new T.Matrix4(),
  ball = new T.Sphere(new T.Vector3(), 3)
function inView(camera, p) {
  camera.updateMatrixWorld()
  view.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
  ball.center.copy(p)
  return camera.position.distanceTo(p) < 1500 && view.intersectsSphere(ball)
}
/**
 * Drives a whole operation and notes what somebody watching from above would mind. `halt` stops the column
 * for so many seconds of every 45, and `watched` leaves no corner where a car could be quietly taken away.
 */
function drive(number, traffic, { halt = 0, watched = false } = {}) {
  const run = start(number, traffic)
  const { convoy, stage } = run
  const civilians = stage.units.filter((u) => u.target.side === 'civilian')
  const stopped = [],
    standing = new Map()
  const m = { time: 0, stop: 0, gap: 0, longest: 0, speed: 0, samples: 0, cars: 0, column: 0 }
  Object.assign(m, { pops: 0, touches: [] })
  m.count = civilians.length
  const parked = stage.world.parked.map(boxOf)
  const was = civilians.map((u) => u.target.position.clone())
  if (watched) stage.state.escortVisible = () => true
  for (let k = 0; !convoy.arrived && m.time < 600; k++) {
    const move = m.time % 45 < 45 - halt
    step(run, move)
    m.time += DT
    // Every frame: nothing may be in a parked car or in the column.
    const ours = convoy.units.map(boxOf),
      theirs = civilians.map(boxOf)
    const near = (a, b) => Math.abs(a.x - b.x) < 12 && Math.abs(a.z - b.z) < 12
    const note = (what) => m.touches.length < 8 && m.touches.push(`${what} at ${m.time.toFixed(1)} s`)
    theirs.forEach((a, i) => {
      ours.forEach((b, j) => near(a, b) && hit(a, b) && note(`car ${i} in convoy ${j}`))
      parked.forEach(
        (b) => near(a, b) && hit(a, b) && note(`car ${i} in a parked car at ${b.x | 0},${b.z | 0}`),
      )
      // Put somewhere else only where nobody is looking.
      const p = civilians[i].target.position
      if (p.distanceTo(was[i]) > 3 && (inView(stage.camera, p) || inView(stage.camera, was[i]))) m.pops++
      was[i].copy(p)
    })
    ours.forEach((a, i) => {
      ours.forEach((b, j) => j < i && hit(a, b) && note(`convoy ${i} in convoy ${j}`))
      parked.forEach((b) => near(a, b) && hit(a, b) && note(`convoy ${i} in a parked car`))
    })
    for (const c of convoy.traffic.cars) {
      const still = !c.dead && c.speed < 0.3 ? (standing.get(c) ?? 0) + DT : 0
      standing.set(c, still)
      m.longest = Math.max(m.longest, still)
      m.speed += c.speed / c.pace
      m.samples++
    }
    if (m.time > 3 && !convoy.arrived && move)
      convoy.units.forEach((u, i) => {
        stopped[i] = u.state.throttle * 25 < 0.3 ? (stopped[i] ?? 0) + DT : 0
        m.stop = Math.max(m.stop, stopped[i])
        if (!i) return
        const a = convoy.units[i - 1].target,
          b = u.target
        m.gap = Math.max(m.gap, a.position.distanceTo(b.position) - a.half.z - b.half.z)
      })
    if (!convoy.arrived)
      m.column = Math.max(
        m.column,
        convoy.units[0].target.position.distanceTo(convoy.units.at(-1).target.position),
      )
    // Five looks a second is enough to catch anything that can be seen.
    if (k % 6) continue
    for (let i = 0; i < civilians.length; i++) {
      for (let j = 0; j < i; j++) if (overlap(civilians[i], civilians[j])) m.cars++
      for (const u of convoy.units)
        assert.ok(
          !overlap(civilians[i], u),
          `${civilians[i].target.id} in ${u.target.id} at ${m.time.toFixed(1)}`,
        )
    }
  }
  assert.ok(convoy.arrived, `progress ${convoy.progress}`)
  m.speed /= m.samples || 1
  return m
}

// 6, 21, 26 and 29 are where cars have met, or everything has locked up. Their columns differ in length and
// one car may have to back out of a turn, so their limits on the column are set by the empty streets.
for (const number of [6, 9, 14, 19, 21, 26, 29])
  test(`operation ${number}: the column is not held up and the traffic keeps flowing`, () => {
    const empty = drive(number, 0),
      full = drive(number)
    assert.ok(full.count >= 90, `cars ${full.count}`)
    assert.ok(full.time < empty.time * 1.05, `${full.time.toFixed(0)} s against ${empty.time.toFixed(0)} s`)
    const first = [9, 14, 19].includes(number)
    assert.ok(full.stop <= (first ? 1.5 : 3), `convoy stood ${full.stop.toFixed(1)} s`)
    assert.ok(
      full.gap < 60 && full.column < (first ? 130 : empty.column + 20),
      `gap ${full.gap.toFixed(0)}, column ${full.column.toFixed(0)} against ${empty.column.toFixed(0)}`,
    )
    assert.ok(full.longest < 40, `a car stood ${full.longest.toFixed(0)} s`)
    assert.ok(full.speed > 0.45, `cars made ${(full.speed * 100).toFixed(0)}% of their pace`)
    assert.deepEqual(full.touches, [])
    assert.equal(full.cars, 0)
    assert.equal(full.pops, 0, 'no car is moved while anyone could see it')
  })

// Halted again and again with every car on camera: knots have to come undone by themselves.
for (const number of [23, 26])
  test(`operation ${number}: halted often and all in view, nothing locks up or touches`, () => {
    const full = drive(number, undefined, { halt: 15, watched: true })
    assert.deepEqual(full.touches, [])
    assert.equal(full.cars, 0)
    assert.equal(full.pops, 0)
    assert.ok(full.stop <= 8, `convoy stood ${full.stop.toFixed(1)} s`)
    assert.ok(full.longest < 100, `a car stood ${full.longest.toFixed(0)} s`)
  })

test('the same seed gives the same streets', () => {
  const where = () => {
    const run = start(9)
    for (let i = 0; i < 900; i++) step(run)
    return run.stage.units.map((u) => [u.target.position.x, u.target.position.z, u.target.heading])
  }
  assert.deepEqual(where(), where())
})

const xs = [0, 60, 120, 180, 240, 300, 360, 420]
const line = {
  nodes: xs.map((x) => ({ x, z: 0 })),
  links: xs.map((_, i) => [i - 1, i + 1].filter((j) => j >= 0 && j < xs.length)),
}
function lone(person) {
  const town = { roads: line, height: () => 0, vehicles: [], people: [person], choose: (v, h) => h + 1 }
  const v = D.makeVehicle(D.makeChassis({ x: 0.92, y: 0.72, z: 2.33 }), 9)
  D.park(v, town, 0, 1)
  town.vehicles.push(v)
  return { town, v }
}
const walker = (o) => ({ x: 70, z: 6.5, heading: Math.PI, mood: 'calm', clip: 'walk', ...o })

test('a lorry starting from a queue keeps the crossing free for someone coming from the opposite kerb', () => {
  const p = walker({ x: 12, z: -7.8, heading: 0, crossing: true, crossingTo: { x: 12, z: 8.5 } })
  const { town } = lone(p)
  const truck = D.makeVehicle(D.makeChassis({ x: 1.27, y: 1.72, z: 3.9 }), 9)
  D.park(truck, town, 0, 1)
  town.vehicles[0] = truck
  for (let frame = 0; frame < 30 * 14; frame++) {
    // A walker starting on the far side of the road takes several seconds
    // to get to the driver's lane. The queue clears as they step off.
    p.z = Math.min(8.5, -7.8 + (1.55 * frame) / 30)
    p.crossing = p.z < 8
    D.sortPeople(town)
    D.drive(truck, 1 / 30, town)
    if (p.z < truck.z + truck.chassis.wide + 0.35)
      assert.ok(truck.x + truck.chassis.long <= p.x - 1.6, `bumper crossed the paint at ${frame / 30} seconds`)
    if (frame === 275) assert.ok(truck.speed > 0.2, 'the driver can move once the pedestrian clears this lane')
  }
  assert.ok(truck.x > p.x + 8, 'the driver carried on')
})

test('someone on the pavement heading for the road is no reason to brake', () => {
  const { town, v } = lone(walker())
  let slowest = Infinity
  for (let i = 0; i < 60 * 9; i++) {
    D.drive(v, 1 / 60, town)
    if (v.x > 30) slowest = Math.min(slowest, v.speed)
  }
  assert.ok(slowest > 8.5, `slowed to ${slowest}`)
})

test('someone on a crossing is given way to early, short of the paint', () => {
  const p = walker({ z: 8, crossing: true })
  const { town, v } = lone(p)
  let hardest = 0,
    stood = null
  for (let i = 0; i < 60 * 20; i++) {
    const was = v.speed
    D.drive(v, 1 / 60, town)
    hardest = Math.max(hardest, (was - v.speed) * 60)
    // Waits in the lane's edge until the car has stopped, then carries on over.
    if (v.x > 40 && v.speed === 0) stood ??= v.x
    if (stood !== null) p.z -= 1.3 / 60
    else p.z = Math.max(3, p.z - 1.3 / 60)
    assert.ok(Math.abs(p.z - v.z) > 1 || Math.abs(p.x - v.x) > 2.4, 'nobody is touched')
  }
  assert.ok(stood !== null && p.x - stood - v.chassis.long > 1.4, `stopped at ${stood}`)
  assert.ok(hardest < 5, `braked at ${hardest}`)
  assert.ok(v.x > 75 && v.speed > 5, 'and drives on')
})

/** Where each civilian is, to notice the ones that are put somewhere else. */
const places = (stage) => stage.units.filter((u) => u.target.side === 'civilian').map((u) => u.target.position)

test('each picture quality has its own number of cars', () => {
  const op = operations.find((o) => o.number === 14)
  const plan = plans.get(op.city.id) ?? makeMetroPlan(op.city)
  for (const [quality, cars] of [
    ['low', 56],
    ['medium', 84],
    ['high', 104],
  ]) {
    const stage = makeStage(plan)
    stage.tools.settings.quality = quality
    const convoy = makeConvoy(stage, makeRoute(plan.roads, op.seed, op.metres), {
      seed: op.seed,
      kind: op.fleet,
      speed: op.speed,
      count: op.count,
    })
    assert.equal(convoy.traffic.cars.length, cars, quality)
  }
})

test('free play keeps no road for anybody, and a convoy only the road it is coming to', () => {
  const op = operations.find((o) => o.number === 9)
  const plan = plans.get(op.city.id) ?? makeMetroPlan(op.city)
  const route = makeRoute(plan.roads, op.seed, op.metres)
  const node = (p) => plan.roads.nodes.findIndex((n) => Math.hypot(n.x - p.x, n.z - p.z) < 0.5)
  const way = new Set()
  for (let i = 1; i < route.length; i++) way.add(node(route[i - 1]) + '>' + node(route[i]))
  const free = makeConvoy(makeStage(plan), route, { seed: op.seed, kind: 'none', speed: op.speed, count: 0 })
  assert.equal(free.traffic.town.due, undefined)
  const used = new Set()
  for (let i = 0; i < 30 * 120; i++) {
    free.update(DT, false)
    for (const c of free.traffic.cars) if (way.has(c.from + '>' + c.to)) used.add(c.from + '>' + c.to)
  }
  assert.ok(used.size > 3, `cars took ${used.size} of the streets a convoy would have had`)
})

test('initial and repositioned traffic leaves the zebra clear from bumper to bumper', () => {
  const { stage, convoy } = start(14)
  const { traffic } = convoy
  const { footing } = stage.world.walks
  const check = (c) => {
    for (let d = -c.chassis.long; d <= c.chassis.long; d += 0.25) {
      const x = c.x + Math.sin(c.heading) * d,
        z = c.z - Math.cos(c.heading) * d
      assert.notEqual(footing(x, z), 'zebra', `${c.unit.target.id} appeared on a crossing`)
    }
  }
  for (const c of traffic.cars) check(c)
  stage.camera.position.set(0, 100, 0)
  stage.camera.lookAt(0, 200, 0)
  let moved = 0
  for (let i = 0; i <= 6; i++) {
    const focus = convoy.at(i / 6)
    for (const c of traffic.cars)
      if (traffic.move(c, focus)) {
        check(c)
        moved++
      }
  }
  assert.ok(moved >= 100, `only ${moved} cars were repositioned`)
})

test('no car is moved while either camera could see it', () => {
  const run = start(14)
  // The second camera sees the western half of everything.
  const west = (x) => x < run.convoy.units[0].target.position.x
  run.stage.state.escortVisible = (x) => west(x)
  const at = places(run.stage),
    was = at.map((p) => p.clone())
  let moved = 0
  for (let i = 0; i < 30 * 90; i++) {
    step(run)
    at.forEach((p, k) => {
      if (p.distanceTo(was[k]) > 3) {
        moved++
        assert.ok(!west(p.x) && !west(was[k].x), 'moved in view of the escort camera')
      }
      was[k].copy(p)
    })
  }
  assert.ok(moved > 0, 'but cars still come back where it cannot see')
  run.stage.state.escortVisible = () => true
  for (let i = 0; i < 30 * 30; i++) {
    step(run)
    at.forEach((p, k) => {
      assert.ok(p.distanceTo(was[k]) <= 3, 'nothing moves while everything is in view')
      was[k].copy(p)
    })
  }
})

test('pedestrians are told of a column that means to move, and that one halted by the user stands', () => {
  const run = start(9, 0)
  const ghosts = run.convoy.traffic.town.vehicles.filter((v) => v.from === -2)
  assert.equal(ghosts.length, run.convoy.units.length)
  run.convoy.update(DT, true)
  assert.ok(
    ghosts.every((v) => v.speed > 0.6),
    'waiting to start',
  )
  for (let i = 0; i < 300; i++) run.convoy.update(DT, true)
  assert.ok(
    ghosts.every((v) => v.speed > 0.6),
    'rolling',
  )
  for (let i = 0; i < 300; i++) run.convoy.update(DT, false)
  assert.ok(
    ghosts.every((v) => v.speed <= 0.6 && v.feet === 0),
    'halted',
  )
})

test('the street life hears once which way the column will come', () => {
  const op = operations.find((o) => o.number === 9)
  const plan = plans.get(op.city.id) ?? makeMetroPlan(op.city)
  const stage = makeStage(plan)
  const heard = []
  stage.state.people = { people: [], mind() {}, column: (...all) => heard.push(all) }
  const convoy = makeConvoy(stage, makeRoute(plan.roads, op.seed, op.metres), {
    seed: op.seed,
    kind: op.fleet,
    speed: op.speed,
    count: op.count,
  })
  assert.equal(heard.length, 1)
  const [lane, cars, speed] = heard[0]
  assert.ok(
    lane.x instanceof Float64Array && lane.z.length === lane.x.length && lane.top.length === lane.x.length,
  )
  assert.ok(lane.length > 100 && speed === op.speed)
  assert.equal(cars.length, convoy.units.length)
  const before = cars[0].s
  for (let i = 0; i < 90; i++) convoy.update(DT, true)
  assert.ok(cars[0].s > before && cars[0].ghost.speed > 0.6, 'and can follow it as it goes')
})

test('cars are not sent round a bend they cannot drive, or down a street with a car parked in it', () => {
  // A street east, then a way back almost on itself, or straight on; both lead further.
  const roads = {
    nodes: [
      { x: 0, z: 0 },
      { x: 40, z: 0 },
      { x: 25, z: 6 },
      { x: 80, z: 0 },
      { x: -20, z: 18 },
      { x: 130, z: 0 },
    ],
    links: [[1], [0, 2, 3], [1, 4], [1, 5], [2], [3]],
  }
  const town = { roads, height: () => 0, vehicles: [], people: [], choose: (v, here) => (here === 1 ? 3 : 1) }
  const v = D.makeVehicle(D.makeChassis({ x: 0.92, y: 0.72, z: 2.33 }), 9)
  D.park(v, town, 0, 1)
  Object.assign(v.pen, { x: 0, z: 2.4, h: Math.PI / 2 })
  let n = 0
  for (let i = 0; i < 40; i++)
    assert.equal(
      D.wander(v, town, () => (n++ % 7) / 7, 1, 0),
      3,
    )
  const kerbs = roads.links.map((list) => list.map(() => Infinity))
  kerbs[1][2] = 1.2
  const bad = D.badStreets(roads, kerbs)
  assert.ok(bad.has('1>3'), 'a car parked in the lane')
  // And what only leads there, past a bend too tight to take, goes with it.
  assert.ok(bad.has('0>1'))
})

test('where two streets lie almost on top of each other, cars are sent down only one', () => {
  // A fork a few degrees wide that joins up again: a lane one way on one side of it is the other's lane back.
  const roads = {
    nodes: [
      { x: 0, z: 0 },
      { x: 40, z: 0 },
      { x: 90, z: 2 },
      { x: 90, z: -5 },
      { x: 140, z: -2 },
      { x: 180, z: -2 },
    ],
    links: [[1], [0, 2, 3], [1, 4], [1, 4], [2, 3, 5], [4]],
  }
  const bad = D.badStreets(roads, D.kerbRoom(roads, []), [])
  for (const way of ['1>3', '3>1', '3>4', '4>3']) assert.ok(bad.has(way), `${way} is still used`)
  for (const way of ['1>2', '2>1', '2>4', '4>2', '0>1', '4>5']) assert.ok(!bad.has(way), `${way} is shut`)
})

test('a car asked to make way backs up, or whoever is against its tail does first', () => {
  const town = { roads: line, height: () => 0, vehicles: [], people: [], choose: (v, h) => h + 1 }
  const make = (share) => {
    const v = D.makeVehicle(D.makeChassis({ x: 0.92, y: 0.72, z: 2.33 }), 9)
    D.park(v, town, 0, 1, share)
    town.vehicles.push(v)
    return v
  }
  const front = make(0.5),
    rear = make(0.42)
  assert.equal(D.giveWay(front, town), true, 'somebody moves')
  assert.ok(front.back === 0 && rear.back > 5, 'the one behind, since there is no room yet')
  const from = rear.x
  for (let i = 0; i < 30 * 7; i++) {
    D.drive(rear, DT, town)
    assert.ok(front.x - rear.x > front.chassis.long + rear.chassis.long, 'and never into the one in front')
  }
  assert.ok(from - rear.x > 5 && rear.speed === 0, `it backed ${(from - rear.x).toFixed(1)} m and waits`)
})

test('two that keep locking up take turns at backing out', () => {
  const town = { roads: line, height: () => 0, vehicles: [], people: [], choose: (v, h) => h + 1 }
  const pair = [0.3, 0.7].map((share) => {
    const v = D.makeVehicle(D.makeChassis({ x: 0.92, y: 0.72, z: 2.33 }), 9)
    D.park(v, town, 0, 1, share)
    town.vehicles.push(v)
    return v
  })
  const turns = []
  for (let n = 0; n < 4; n++) {
    D.untie(pair, town)
    turns.push(pair.findIndex((v) => v.back > 0))
    D.untie(pair, town)
    assert.equal(pair.filter((v) => v.back > 0).length, 1, 'one at a time')
    pair.forEach((v) => (v.back = v.hold = 0))
  }
  assert.deepEqual(turns, [0, 1, 0, 1])
})

test('a driver does not reverse into the reserved lane, but can back out of it', () => {
  const town = { roads: line, height: () => 0, vehicles: [], people: [], choose: (v, h) => h + 1 }
  const car = D.makeVehicle(D.makeChassis({ x: 0.92, y: 0.72, z: 2.33 }), 9)
  D.park(car, town, 0, 1, 0.5)
  town.vehicles.push(car)
  const here = car.x
  town.due = (x) => (x < here - 1 ? 6 : Infinity)
  assert.equal(D.giveWay(car, town), false)
  town.due = (x) => (x > here - 1 ? 6 : Infinity)
  assert.equal(D.giveWay(car, town), true)
  assert.ok(car.back > 5)
})
