import test from 'node:test'
import assert from 'node:assert/strict'
import { cities } from '../src/strike/metro/atlas.ts'
import { makeMetroPlan, forgetPlans } from '../src/strike/metro/plan.ts'
import { makeSkyline } from '../src/strike/metro/skyline.ts'
import { makeCourse, clockTime, medal, trials } from '../src/strike/operations/courses.ts'
import { makePilot, clearance, neutral, passes } from '../src/strike/operations/pilot.ts'
import { controller } from '../src/strike/operations/flightPad.ts'
import { bestOf, keepBest, recorder, ghostAt } from '../src/strike/operations/trialLog.ts'

const flat = { extent: 6000, height: () => 0, roof: () => -1000 }
const here = { x: 0, y: 30, z: 0 }
const pose = () => ({ ...here, yaw: 0, pitch: 0, roll: 0 })
const course = makeCourse('caldera', here)
const fly = (pilot, seconds, keys = {}, rate = 60) => {
  const stick = { ...neutral, ...keys }
  for (let i = 0; i < seconds * rate; i++) pilot.advance(1 / rate, stick)
}

test('the rings score the intersection of flight and gate, in either direction, even within one frame', () => {
  const gate = { ...here, fx: 0, fz: -1, radius: 10 }
  const from = { ...here, x: 9, z: 3 },
    to = { ...here, x: 11, z: -3 }
  assert.ok(passes(from, to, gate))
  assert.ok(passes(to, from, gate))
  assert.ok(!passes({ ...from, y: 31 }, to, gate))
  assert.ok(!passes({ ...here, x: 11, z: 2 }, { ...here, x: 12, z: 0.15 }, gate))
  assert.ok(!passes(here, { ...here, z: 1 }, { ...gate, z: 3 }))
  const diag = { ...gate, fx: Math.SQRT1_2, fz: Math.SQRT1_2 }
  assert.ok(passes({ ...here, x: 8, z: 8 }, { ...here, x: -8, z: -8 }, diag))
})

test('simulated time, not wall time, controls launch, completion and recovery', () => {
  const p = makePilot(flat, course)
  p.prepare()
  fly(p, 2, { thrust: 1 })
  assert.equal(p.state.phase, 'ready')
  assert.equal(p.time(), 0)
  p.begin()
  fly(p, 2.5, { thrust: 1 })
  assert.equal(p.state.phase, 'countdown')
  assert.equal(p.state.speed, 0)
  p.advance(0.6, { ...neutral, thrust: 1 })
  assert.ok(Math.abs(p.time() - 0.1) < 1e-6)
  fly(p, 10, { thrust: 1 })
  assert.equal(p.state.gate, 1)
  const time = p.time(),
    split = p.state.splits[0]
  p.recover()
  assert.equal(p.state.penalty, 3)
  assert.equal(p.state.gate, 1)
  assert.equal(p.state.x, course.gates[0].x)
  assert.equal(p.state.y, course.gates[0].y)
  assert.equal(p.state.speed, 0)
  assert.equal(p.time(), time + 3)
  assert.deepEqual(p.state.splits, [split])
  p.roam(here, 0)
  p.recover()
  assert.equal(p.time(), 0)
  assert.ok(!p.state.assist)
  assert.deepEqual(p.state.splits, [])
  assert.equal(p.result, undefined)
})

test('heading assist ignores a resting hand but yields to a mouse sweep, a controller or a key', () => {
  const p = makePilot(flat, course)
  p.begin()
  fly(p, 3)
  p.advance(1 / 60, { ...neutral, yaw: 0.003 })
  assert.equal(p.state.assist, true)
  fly(p, 1, { yaw: 0.002 })
  assert.equal(p.state.assist, false)
  p.follow()
  p.advance(1 / 60, { ...neutral, turn: -1 })
  assert.equal(p.state.assist, false)
  p.follow()
  p.advance(1 / 60, { ...neutral, yaw: 0.019 })
  assert.equal(p.state.assist, false)
})

test('stick and brake are frame rate independent and diagonal thrust has a shared limit', () => {
  const points = []
  for (const rate of [20, 30, 60, 120]) {
    const p = makePilot(flat, course)
    p.roam(here, 0)
    fly(p, 4, { thrust: 1, strafe: -1, boost: true }, rate)
    assert.ok(p.state.speed > 31 && p.state.speed < 38.01)
    fly(p, 2, { thrust: 1, climb: 1, turn: 0.35 }, rate)
    assert.ok(p.state.y > 46)
    fly(p, 3, { brake: true, climb: 1, thrust: 1, boost: true }, rate)
    assert.ok(p.state.speed < 0.01)
    const { x, y, z, yaw } = p.state
    points.push([x, y, z, yaw])
  }
  for (const point of points) point.forEach((value, i) => assert.ok(Math.abs(value - points[0][i]) < 1e-9))
})

test('rotor tips stop short of a wall, slide along it and clear the roof only after climbing', () => {
  const block = { ...flat, extent: 250, roof: (x, z) => (x >= 20 && x <= 85 && Math.abs(z) < 70 ? 60 : -1) }
  assert.equal(clearance(block, 17, 1), 6)
  assert.equal(clearance(block, 18, 1), 62)
  const p = makePilot(block, course)
  p.roam(here, 0)
  fly(p, 2, { strafe: 1, thrust: 0.4, boost: true }, 20)
  assert.ok(p.state.x > 16 && p.state.x <= 17.46)
  assert.ok(p.state.z < -12 && p.state.obstacle > 0)
  assert.equal(p.state.y, 30)
  fly(p, 4, { climb: 1, boost: true }, 20)
  fly(p, 2.35, { strafe: 1 }, 20)
  assert.ok(p.state.x > 40)
  fly(p, 4, { climb: -1 }, 20)
  assert.equal(p.state.y, 62)
  fly(p, 5, { strafe: 1, boost: true }, 20)
  assert.equal(p.state.x, 113)
  assert.ok(p.state.bounds > 0)
  fly(p, 55, { climb: 1, boost: true }, 20)
  assert.equal(p.state.y, 650)
})

/** Fly with digital keys, looking one gate ahead, and the real collision surfaces. */
function runTrial(world, course, boost, rate) {
  const p = makePilot(world, course)
  p.begin()
  fly(p, 3, {}, rate)
  const s = p.state
  for (let frame = 0; frame < rate * course.limits[2] && !p.result; frame++) {
    const gate = p.next(),
      next = course.gates[s.gate + 1]
    const x = gate.x - s.x,
      z = gate.z - s.z,
      d = Math.hypot(x, z)
    const ux = (next?.x ?? 0) - gate.x,
      uz = (next?.z ?? 0) - gate.z
    const cosine = next ? (x * ux + z * uz) / (Math.max(0.02, d) * Math.hypot(ux, uz)) : 1
    const error = gate.y - s.y - s.vy * 0.42
    p.advance(1 / rate, {
      ...neutral,
      thrust: 1,
      climb: Math.abs(error) > 1 ? Math.sign(error) : 0,
      brake: boost && d < 32 && cosine < Math.cos(1.04) && s.speed > 17,
      boost: boost && (d > 55 || cosine > Math.cos(0.6) || s.speed < 21),
    })
    if (s.obstacle || s.bounds) assert.fail(course.name + ' hit an obstacle approaching gate ' + (s.gate + 1))
  }
  assert.equal(s.gate, course.gates.length, course.name)
  assert.equal(s.phase, 'finish')
  assert.ok(p.result)
  assert.equal(p.result.resets, 0)
  assert.deepEqual(p.result.splits, s.splits)
  assert.ok(p.result.splits.every((t, i, list) => !i || t > list[i - 1]))
  const t = p.time()
  assert.equal(p.result.time, t)
  fly(p, 1, { thrust: 1 })
  assert.equal(p.time(), t)
  p.recover()
  assert.equal(p.time(), t)
  p.begin()
  assert.equal(p.state.gate, 0)
  assert.equal(p.result, undefined)
  return t
}

test('all ten trials are flyable through the actual skyline without boost and can be flown for gold', () => {
  assert.equal(Object.keys(trials).length, cities.length)
  assert.equal(new Set(Object.values(trials).map((t) => t.name)).size, cities.length)
  let gates = 0
  for (const city of cities) {
    const plan = makeMetroPlan(city)
    const skyline = makeSkyline({ sky: { state: { lamps: { value: 0 }, preset: { rain: 0 } } } }, plan)
    try {
      const route = makeCourse(city.id, plan.plaza)
      const world = { extent: plan.extent, height: plan.height, roof: skyline.roof }
      assert.ok(route.length > 2000)
      assert.ok(route.gates.length >= 12)
      gates += route.gates.length
      for (const g of route.gates) {
        assert.ok(Math.abs(Math.hypot(g.fx, g.fz) - 1) < 1e-6)
        assert.ok(Math.max(Math.abs(g.x), Math.abs(g.z)) < world.extent / 2 - 30)
        assert.ok(g.y > clearance(world, g.x, g.z) + g.radius - 2)
      }
      const t = runTrial(world, route, true, 20)
      assert.equal(medal(city.id, t), 'Gold', city.id + ' ' + t)
      assert.ok(runTrial(world, route, false, 30) < route.limits[2])
    } finally {
      skyline.dispose()
      forgetPlans()
    }
  }
  assert.equal(gates, 177)
})

test('the displayed thresholds award the medal shown by the clock', () => {
  assert.equal(clockTime(59.998), '1:00.00')
  assert.equal(clockTime(600.64), '10:00.64')
  for (let i = 0; i < 3; i++) {
    assert.equal(medal(course.id, course.limits[i] + 0.0001), ['Gold', 'Silver', 'Bronze'][i])
    assert.equal(medal(course.id, course.limits[i] + 0.006), ['Silver', 'Bronze', 'Complete'][i])
  }
})

test('standard pads blend with keys, respect dead zones and generate one tap per press', () => {
  const pad = {
    mapping: 'standard',
    connected: true,
    axes: [0.14, -1, -0.08, 1],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
  }
  const devices = [null, { ...pad, mapping: '' }, pad]
  const handler = controller(() => devices)
  const stick = { ...neutral, thrust: 0.25, strafe: 0.25 }
  pad.buttons[7] = { pressed: true, value: 0.85 }
  pad.buttons[0] = pad.buttons[5] = { pressed: true, value: 1 }
  assert.equal(handler.read(stick, 1 / 60), 161)
  assert.equal(handler.read({ ...neutral }, 1 / 60), 0)
  assert.equal(handler.enabled, true)
  assert.equal(stick.thrust, 1)
  assert.equal(stick.strafe, 0.25)
  assert.equal(stick.turn, 0)
  assert.equal(stick.tilt, -0.025)
  assert.ok(stick.climb > 0.8 && stick.climb < 0.9)
  assert.ok(stick.boost && !stick.brake)
  pad.connected = false
  const keys = { ...neutral, climb: -1 }
  assert.equal(handler.read(keys, 1 / 60), 0)
  assert.equal(handler.enabled, false)
  assert.equal(keys.climb, -1)
  assert.equal(
    controller(() => {
      throw Error('denied')
    }).read(keys, 0.01),
    0,
  )
})

test('ghost interpolation wraps headings, cuts on recovery and preserves both ends of long runs', () => {
  const a = recorder(),
    pos = pose()
  a.sample(0, { ...pos, yaw: 3.1 })
  a.sample(0.1, { ...pos, x: 7, yaw: -3.1 })
  a.sample(3.1, { ...pos, x: 82 })
  assert.equal(ghostAt(a.track, -1, pos), false)
  assert.equal(ghostAt(a.track, 0.05, pos), true)
  assert.ok(Math.abs(pos.yaw) > 3.14)
  assert.equal(pos.x, 3.5)
  assert.ok(ghostAt(a.track, 2.99, pos))
  assert.equal(pos.x, 7)
  assert.ok(ghostAt(a.track, 3.1, pos))
  assert.equal(pos.x, 82)
  assert.equal(ghostAt(a.track, 3.11, pos), false)
  const long = recorder()
  for (let i = 0; i <= 60000; i++) long.sample(i / 10, { ...pos, x: i / 100 })
  long.sample(6000, { ...pos, x: 600 }, true)
  assert.ok(long.track.length <= 2400 * 7)
  assert.ok(ghostAt(long.track, 0, pos))
  assert.equal(pos.x, 0)
  assert.ok(ghostAt(long.track, 6000, pos))
  assert.equal(pos.x, 600)
})

test('records reject corrupt saves, retain faster flights and work in memory with storage disabled', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const data = new Map()
  const fake = { getItem: (k) => data.get(k), setItem: (k, v) => data.set(k, v) }
  const id = 'caldera'
  const run = (time) => ({
    time,
    resets: 0,
    splits: course.gates.map((g, i) => (time * (i + 1)) / course.gates.length),
    track: [0, 0, 100, 0, 0, 0, 0, time * 1000, 0, 100, 50, 0, 0, 0],
  })
  try {
    Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true })
    const key = 'obscura-layman:trial:v1:' + id
    for (const raw of [
      '{',
      'null',
      '{}',
      '[]',
      JSON.stringify({ ...run(80), time: 1 }),
      JSON.stringify({ ...run(80), track: [0, 1] }),
    ]) {
      data.set(key, raw)
      assert.equal(bestOf(id), undefined)
    }
    assert.equal(keepBest(id, { ...run(99), resets: -1 }), 'invalid')
    assert.equal(keepBest(id, run(99)), 'saved')
    assert.equal(keepBest(id, run(105)), 'unchanged')
    assert.equal(JSON.parse(data.get(key)).time, 99)
    fake.setItem = () => {
      throw Error('quota exceeded')
    }
    assert.equal(keepBest(id, run(97)), 'session')
    assert.equal(bestOf(id).time, 97)
    Object.defineProperty(globalThis, 'localStorage', {
      get() {
        throw Error('denied')
      },
      configurable: true,
    })
    assert.equal(bestOf(id).time, 97)
    assert.equal(keepBest(id, run(93)), 'session')
    assert.equal(bestOf(id).time, 93)
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  }
})
