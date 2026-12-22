import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import * as D from '../src/strike/driving.ts'
import { makeMovers } from '../src/strike/movers.ts'
import { makePlan } from '../src/strike/city/plan.ts'
import { movers, pads } from '../src/strike/strait/plan.ts'
import { makeRelief } from '../src/strike/strait/relief.ts'
import { angle, random } from '../src/strike/util.ts'

const sizes = {
  car: { x: 0.92, y: 0.72, z: 2.33 },
  van: { x: 1, y: 1.16, z: 2.71 },
  lorry: { x: 1.27, y: 1.72, z: 3.9 },
}
/** A square town: n by n crossings, `gap` metres apart. */
const grid = (n, gap) => {
  const nodes = [],
    links = []
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      nodes.push({ x: i * gap, z: j * gap })
      links.push(
        [
          [i - 1, j],
          [i + 1, j],
          [i, j - 1],
          [i, j + 1],
        ]
          .filter(([a, b]) => a >= 0 && b >= 0 && a < n && b < n)
          .map(([a, b]) => b * n + a),
      )
    }
  return { nodes, links }
}
const makeTown = (roads, o = {}) => {
  const rnd = random(o.seed ?? 3)
  const town = {
    roads,
    height: () => 2,
    vehicles: [],
    people: [],
    choose: (v, here, last) => D.wander(v, town, rnd, here, last),
    ...o,
  }
  return town
}
const add = (town, size, from, to, share = 0, pace = 9) => {
  const v = D.makeVehicle(D.makeChassis(sizes[size]), pace)
  D.park(v, town, from, to, share)
  town.vehicles.push(v)
  return v
}
const uneven = (seed = 5) => {
  const rnd = random(seed)
  return () => [1 / 60, 1 / 60, 1 / 30, 1 / 50, 1 / 120, 1 / 20][Math.floor(rnd() * 6)]
}
/** Do two boxes on the ground overlap? */
const touch = (a, b, slack = 0) => {
  const dx = b.x - a.x,
    dz = b.z - a.z
  if (dx * dx + dz * dz > 100) return false
  const one = (p, q) => {
    const s = Math.sin(p.heading),
      c = Math.cos(p.heading),
      sin = Math.abs(Math.sin(q.heading - p.heading)),
      cos = Math.abs(Math.cos(q.heading - p.heading))
    return (
      Math.abs(dx * s - dz * c) < p.long + sin * q.wide + cos * q.long - slack &&
      Math.abs(dx * c + dz * s) < p.wide + cos * q.wide + sin * q.long - slack
    )
  }
  return one(a, b) && one(b, a)
}
const box = (v) => ({ x: v.x, z: v.z, heading: v.heading, wide: v.chassis.wide, long: v.chassis.long })
/** Drives everyone and measures what a viewer would see. */
function measure(town, seconds, step, each = () => {}) {
  const most = { jump: 0, brake: 0, push: 0, side: 0, yaw: 0, slip: 0, hop: 0, still: 0 }
  const old = town.vehicles.map(() => null),
    still = town.vehicles.map(() => 0)
  for (let t = 0; t < seconds;) {
    const dt = step()
    t += dt
    for (const v of town.vehicles) D.drive(v, dt, town)
    town.vehicles.forEach((v, i) => {
      const p = old[i]
      const now = { ax: v.ax, az: v.az, y: v.y, h: v.heading, v: v.speed }
      if (p) {
        const dx = v.ax - p.ax,
          dz = v.az - p.az,
          far = Math.hypot(dx, dz)
        most.jump = Math.max(most.jump, far - Math.max(v.speed, p.v) * dt)
        const a = (v.speed - p.v) / dt,
          turn = Math.abs(angle(v.heading - p.h)) / dt
        most.push = Math.max(most.push, a)
        most.brake = Math.max(most.brake, -a)
        most.yaw = Math.max(most.yaw, turn)
        most.side = Math.max(most.side, turn * v.speed)
        most.hop = Math.max(most.hop, Math.abs(v.y - p.y))
        // The rear axle must roll the way it points, or the car slides.
        if (far > 0.02)
          most.slip = Math.max(
            most.slip,
            Math.abs(angle(Math.atan2(dx, -dz) - v.heading + angle(v.heading - p.h) / 2)),
          )
      }
      old[i] = now
      still[i] = v.speed < 0.1 ? still[i] + dt : 0
      most.still = Math.max(most.still, still[i])
    })
    each(t, dt)
  }
  return most
}

test('traffic on a tight grid stays smooth, never overlaps and never locks up', () => {
  const town = makeTown(grid(5, 29))
  const rnd = random(8)
  while (town.vehicles.length < 14) {
    const from = Math.floor(rnd() * 25),
      to = town.roads.links[from][0]
    const v = add(
      town,
      ['car', 'car', 'van', 'lorry'][town.vehicles.length % 4],
      from,
      to,
      rnd() * 0.5,
      7 + rnd() * 3,
    )
    if (town.vehicles.some((o) => o !== v && Math.hypot(o.x - v.x, o.z - v.z) < 12)) town.vehicles.pop()
  }
  let overlap = 0
  const moved = town.vehicles.map(() => 0)
  const m = measure(town, 300, uneven(), (_, dt) => {
    town.vehicles.forEach((v, i) => {
      moved[i] += v.speed * dt
      for (let j = 0; j < i; j++) if (touch(box(v), box(town.vehicles[j]), 0.1)) overlap += dt
    })
  })
  assert.ok(m.jump < 0.002, `jump ${m.jump}`)
  assert.ok(m.slip < 0.01, `slip ${m.slip}`)
  assert.ok(m.brake < 7.6 && m.push < 3.2, `brake ${m.brake} push ${m.push}`)
  assert.ok(m.side < 4.2, `sideways ${m.side}`)
  assert.ok(m.yaw < 1.3, `turn rate ${m.yaw}`)
  assert.ok(m.still < 60, `stood still ${m.still}`)
  assert.ok(overlap < 1.5, `overlap seconds ${overlap}`)
  assert.ok(Math.min(...moved) > 500, `slowest car went ${Math.min(...moved)} m`)
})

const line = {
  nodes: [0, 60, 120, 180, 240, 300].map((x) => ({ x, z: 0 })),
  links: [[1], [0, 2], [1, 3], [2, 4], [3, 5], [4]],
}
test('a queue closes up behind a stopped car without touching, and moves off again', () => {
  const town = makeTown(line)
  const first = add(town, 'car', 1, 2, 0.7)
  add(town, 'lorry', 1, 2, 0.35)
  add(town, 'van', 1, 2, 0.05)
  add(town, 'car', 0, 1, 0.3, 12)
  first.scared = 25
  let gap = Infinity
  const m = measure(town, 24, uneven(2), () => {
    for (let i = 1; i < 4; i++) {
      const a = town.vehicles[i - 1],
        b = town.vehicles[i]
      gap = Math.min(gap, a.x - b.x - a.chassis.long - b.chassis.long)
    }
  })
  assert.ok(gap > 0.8, `closest bumpers ${gap}`)
  assert.ok(town.vehicles.every((v) => v.speed < 0.05))
  assert.ok(m.brake < 7.6)
  const x = town.vehicles[3].x
  measure(town, 12, uneven(3))
  assert.ok(town.vehicles[3].x > x + 15, 'the queue moves off')
})
test('a fright stops a car hard but physically', () => {
  const town = makeTown(line)
  const c = add(town, 'car', 0, 1, 0, 10)
  measure(town, 9, () => 1 / 60)
  assert.ok(c.speed > 8)
  c.scared = 4
  const x = c.x,
    m = measure(town, 3, () => 1 / 60)
  assert.equal(c.speed, 0)
  assert.ok(c.x - x > 4 && c.x - x < 12, `stopped in ${c.x - x} m`)
  assert.ok(m.brake < 7.6 && c.scared < 1.1)
})
test('a car stops before someone in the road without twitching, then finds a way round', () => {
  const town = makeTown(line)
  const c = add(town, 'car', 0, 1, 0, 10)
  const p = { x: 75, z: 2.4, heading: 0, mood: 'calm', clip: 'idle' }
  town.people.push(p)
  let stopped = 0,
    flips = 0,
    was = 0,
    touched = false
  measure(town, 60, uneven(4), () => {
    if (!stopped && c.speed === 0 && c.x > 20) stopped = p.x - c.x - c.chassis.long
    if (!stopped) {
      const way = c.accel > 0.6 ? 1 : c.accel < -0.6 ? -1 : 0
      if (way && was && way !== was) flips++
      if (way) was = way
    }
    const dx = p.x - c.x,
      dz = p.z - c.z,
      s = Math.sin(c.heading),
      k = Math.cos(c.heading)
    if (Math.abs(dx * s - dz * k) < c.chassis.long + 0.15 && Math.abs(dx * k + dz * s) < c.chassis.wide + 0.15)
      touched = true
  })
  assert.ok(stopped > 1 && stopped < 5, `stopped ${stopped} m short`)
  assert.ok(flips <= 1, `${flips} changes between gas and brake`)
  assert.ok(!touched, 'nobody is touched')
  assert.ok(c.x > 90, `got past, x ${c.x}`)
})
test('a wreck coasts, slews and stops; the next car goes round it', () => {
  const town = makeTown(line)
  const a = add(town, 'car', 1, 2, 0, 11)
  measure(town, 6, () => 1 / 60)
  const x = a.x,
    h = a.heading
  a.dead = true
  measure(town, 0.2, () => 1 / 60)
  assert.ok(a.x - x > 1, 'does not freeze')
  measure(town, 4, () => 1 / 60)
  assert.equal(a.speed, 0)
  assert.ok(a.x - x > 4 && a.x - x < 14, `slid ${a.x - x} m`)
  assert.ok(Math.abs(angle(a.heading - h)) > 0.05 && Math.abs(angle(a.heading - h)) < 0.8)
  const b = add(town, 'car', 1, 2, 0, 9)
  let hit = false
  measure(town, 40, uneven(6), () => (hit ||= touch(box(a), box(b), 0.05)))
  assert.ok(!hit && b.x > a.x + 10, `passed ${b.x - a.x}`)
})
test('the way does not depend on the frame rate, and no time means no change', () => {
  const run = (step) => {
    const town = makeTown(grid(6, 40), {
      choose: (v, here, last) => ((v.n = (v.n ?? 0) + 1), pickTurn(town, v.n, here, last)),
    })
    const c = add(town, 'car', 14, 15, 0, 9)
    const out = []
    let next = 5
    measure(town, 60, step, (t) => {
      if (t >= next - 1e-9) (out.push({ x: c.x, z: c.z, v: c.speed, late: t - next }), (next += 5))
    })
    return { out, c, town }
  }
  const pickTurn = (town, n, here, last) => {
    const on = town.roads.links[here].filter((i) => i !== last)
    return on[(n * 7) % on.length]
  }
  const a = run(() => 1 / 60),
    b = run(() => 1 / 30),
    c = run(uneven(11))
  a.out.forEach((p, i) => {
    for (const q of [b.out[i], c.out[i]]) {
      const off = Math.hypot(p.x - q.x, p.z - q.z) - Math.abs(q.late - p.late) * Math.max(p.v, q.v)
      assert.ok(off < 0.8, `after ${i * 5 + 5} s they differ by ${off} m`)
    }
  })
  const before = JSON.stringify([a.c.x, a.c.y, a.c.z, a.c.heading, a.c.speed, a.c.pitch, a.c.roll, a.c.s])
  D.drive(a.c, 0, a.town)
  assert.equal(
    JSON.stringify([a.c.x, a.c.y, a.c.z, a.c.heading, a.c.speed, a.c.pitch, a.c.roll, a.c.s]),
    before,
  )
})
test('a kerb is a soft bump, and the body dives when braking', () => {
  const town = makeTown(line, { height: (x) => (x > 100 ? 2.15 : 2) })
  const c = add(town, 'car', 0, 1, 0, 10)
  const m = measure(town, 20, () => 1 / 60)
  assert.ok(c.x > 110 && m.hop < 0.02, `height change per frame ${m.hop}`)
  c.scared = 2
  let dive = 0
  measure(
    town,
    1.2,
    () => 1 / 60,
    () => (dive = Math.min(dive, c.pitch)),
  )
  assert.ok(dive < -0.015 && dive > -0.08, `dive ${dive}`)
})

test('in the real city nobody drives through parked cars, walls or each other', () => {
  const plan = makePlan()
  const parked = D.parkedCars(plan.props)
  assert.ok(parked.length > 500)
  const town = makeTown(plan.roads, {
    kerbs: D.kerbRoom(plan.roads, parked),
    height: (x, z) => Math.max(0, plan.height(x, z)),
  })
  const rnd = random(12)
  const lively = plan.roads.nodes
    .map((_, i) => i)
    .filter(
      (i) =>
        plan.roads.links[i].length > 1 &&
        Math.hypot(plan.roads.nodes[i].x + 20, plan.roads.nodes[i].z - 120) < 520,
    )
  while (town.vehicles.length < 24) {
    const from = lively[Math.floor(rnd() * lively.length)]
    const n = town.vehicles.length
    const v = D.makeVehicle(
      D.makeChassis(sizes[n % 8 === 6 ? 'lorry' : n % 8 === 3 ? 'van' : 'car']),
      6.5 + rnd() * 4,
    )
    D.park(v, town, from, D.wander(v, town, rnd, from, -1), rnd() * 0.7)
    if (!town.vehicles.some((o) => Math.hypot(o.x - v.x, o.z - v.z) < 16)) town.vehicles.push(v)
  }
  const cells = new Map(),
    cell = (x, z) => Math.floor(x / 12) * 4096 + Math.floor(z / 12)
  for (const p of parked) cells.set(cell(p.x, p.z), [...(cells.get(cell(p.x, p.z)) ?? []), p])
  const scraped = new Set()
  let walls = 0,
    overlap = 0
  const m = measure(town, 240, uneven(9), (_, dt) => {
    town.vehicles.forEach((v, i) => {
      const b = box(v)
      for (let x = -12; x <= 12; x += 12)
        for (let z = -12; z <= 12; z += 12)
          for (const p of cells.get(cell(v.x + x, v.z + z)) ?? []) if (touch(b, p, 0.05)) scraped.add(p)
      if (plan.blocked(v.x, v.z)) walls++
      for (let j = 0; j < i; j++) if (touch(b, box(town.vehicles[j]), 0.1)) overlap += dt
    })
  })
  assert.equal(scraped.size, 0, 'parked cars hit: ' + JSON.stringify([...scraped]))
  assert.equal(walls, 0)
  assert.ok(overlap < 1, `overlap seconds ${overlap}`)
  assert.ok(m.jump < 0.002 && m.slip < 0.01 && m.brake < 7.6 && m.side < 4.2, JSON.stringify(m))
  assert.ok(m.still < 60, `stood still ${m.still}`)
})

// ---- ships and convoys

const halves = {
  freighter: [11, 18, 76.5],
  corvette: [6.2, 12.6, 45],
  ferry: [5.5, 7.8, 24.2],
  skiff: [1.25, 1.1, 4.2],
  truck: [1.27, 1.72, 3.9],
}
const unit = (craft) => {
  const root = new T.Group(),
    half = new T.Vector3(...halves[craft])
  const u = {
    craft: { root, half },
    state: {},
    target: { position: new T.Vector3(), half, heading: 0, hp: 9 },
    place(x, y, z, heading) {
      root.position.set(x, y, z)
      u.target.position.set(x, y + half.y, z)
      u.target.heading = heading
    },
  }
  return u
}
test('ships follow their bows, turn slowly by size and stay off the land', () => {
  const land = makeRelief(pads)
  const m = makeMovers({ unit, world: { height: land.height } }, movers)
  const step = uneven(3)
  const old = m.all.map((q) => ({
    x: q.unit.target.position.x,
    z: q.unit.target.position.z,
    h: q.unit.target.heading,
    v: q.speed,
  }))
  const turned = new Set()
  for (let t = 0; t < 1500;) {
    const dt = step()
    t += dt
    m.update(dt)
    m.all.forEach((q, i) => {
      const p = q.unit.target.position,
        h = q.unit.target.heading,
        o = old[i],
        L = q.unit.target.half.z
      const far = Math.hypot(p.x - o.x, p.z - o.z)
      assert.ok(far <= Math.max(q.speed, o.v) * dt + 0.001, `${q.plan.id} jumped ${far}`)
      if (far > 1e-3)
        assert.ok(Math.abs(angle(Math.atan2(p.x - o.x, o.z - p.z) - h)) < 0.13, `${q.plan.id} sails sideways`)
      assert.ok(Math.abs(angle(h - o.h)) <= (L < 7 ? 0.5 : 4 / L) * dt + 1e-6, `${q.plan.id} turns too fast`)
      for (const f of [-1, 0, 1])
        assert.ok(
          land.height(p.x + Math.sin(h) * L * f, p.z - Math.cos(h) * L * f) < 0,
          `${q.plan.id} aground at ${p.x | 0}, ${p.z | 0}`,
        )
      if (q.way < 0) turned.add(q.plan.id)
      Object.assign(o, { x: p.x, z: p.z, h, v: q.speed })
    })
  }
  assert.ok(turned.size >= 5, 'several reached the end and came back')
  const x = m.all[0].unit.target.position.x
  m.update(0)
  assert.equal(m.all[0].unit.target.position.x, x)
  m.all[0].unit.target.hp = 0
  for (let i = 0; i < 60 * 60; i++) m.update(1 / 60)
  assert.equal(m.all[0].sunk, 1)
  assert.ok(m.all[0].unit.craft.root.position.y < -20)
})
test('a moored ship lies almost still and a skiff planes bow-up', () => {
  const moored = D.makeHull(76.5, 0, 0, 1),
    skiff = D.makeHull(4.2, 0, 0, 0)
  let tilt = 0,
    lift = 0,
    bow = 0
  for (let i = 0; i < 60 * 60; i++) {
    D.sail(moored, 1 / 60, 1, 0)
    D.sail(skiff, 1 / 60, 0, 11.5)
    tilt = Math.max(tilt, Math.abs(moored.roll), Math.abs(moored.pitch))
    lift = Math.max(lift, Math.abs(moored.y))
    if (i > 1800) bow += skiff.pitch / 1800
  }
  assert.ok(tilt < 0.002 && lift < 0.02 && moored.x === 0, `${tilt} ${lift}`)
  assert.ok(bow > 0.03 && bow < 0.12 && Math.abs(skiff.speed - 11.5) < 0.2, `bow ${bow} speed ${skiff.speed}`)
})
test('a convoy keeps its distance and turns round at the end of the road', () => {
  const plans = [0.1, 0.16, 0.22].map((start, i) => ({
    id: `c${i}`,
    craft: 'truck',
    kind: 'vehicle',
    side: 'rival',
    name: '',
    hp: 9,
    speed: 12,
    start,
    back: true,
    path: [
      [0, 0],
      [200, 0],
      [300, 60],
      [420, 60],
    ],
  }))
  const m = makeMovers({ unit, world: { height: () => 5 } }, plans)
  const last = m.all.map((q) => ({ ...q.unit.target.position }))
  const ways = new Set()
  for (let i = 0; i < 60 * 180; i++) {
    m.update(1 / 60)
    m.all.forEach((q, k) => {
      const p = q.unit.target.position
      assert.ok(Math.hypot(p.x - last[k].x, p.z - last[k].z) < 0.27, 'no jump')
      last[k] = { x: p.x, z: p.z }
      ways.add(q.way)
      assert.ok(q.at >= 0 && q.at <= 460)
      for (let j = 0; j < k; j++) assert.ok(Math.hypot(p.x - last[j].x, p.z - last[j].z) > 3.4, 'lorries touch')
    })
  }
  assert.equal(ways.size, 2)
})
