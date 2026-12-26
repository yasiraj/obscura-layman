import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { makeConvoy } from '../src/strike/operations/convoy.ts'
import { makeRoute } from '../src/strike/operations/route.ts'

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
const roads = grid(9, 110)
const halves = {
  car: [0.92, 0.72, 2.33],
  van: [1, 1.16, 2.71],
  pickup: [1, 0.95, 2.7],
  truck: [1.27, 1.72, 3.9],
}
const height = () => 2
/** Only what the convoy touches; units behave as the stage's do. */
function makeStage() {
  const units = []
  const scene = new T.Scene()
  return {
    units,
    scene,
    world: { roads, walks: { nodes: [], links: [] }, parked: [], places: {}, height, blocked: () => false },
    state: { people: null, crowd: null },
    camera: new T.PerspectiveCamera(),
    sky: { state: { lamps: { value: 1 } } },
    unit(craft, variant, o) {
      const half = new T.Vector3(...halves[craft])
      const root = new T.Group()
      scene.add(root)
      const u = {
        craft: { root, half },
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
    remove(u) {
      u.craft.root.removeFromParent()
      units.splice(units.indexOf(u), 1)
    },
  }
}
const run = (convoy, seconds, move = true, each) => {
  for (let t = 0; t < seconds; t += 1 / 30) {
    convoy.update(1 / 30, move)
    each?.(t)
  }
}
const route = makeRoute(roads, 4, 1200)
const build = (o = {}, stage = makeStage()) => ({
  stage,
  convoy: makeConvoy(stage, route, { seed: 4, kind: 'aid', speed: 12, count: 4, ...o }),
})
const speedOf = (u) => u.state.throttle * 25

test('routes are the asked length, repeatable, differ by seed and never double back', () => {
  for (const metres of [700, 1500, 2500])
    for (let seed = 1; seed <= 12; seed++) {
      const r = makeRoute(roads, seed, metres)
      let length = 0
      for (let i = 1; i < r.length; i++) {
        length += r[i].distanceTo(r[i - 1])
        assert.equal(r[i].y, 0)
        if (i < 2) continue
        const a = r[i - 1]
            .clone()
            .sub(r[i - 2])
            .normalize(),
          b = r[i]
            .clone()
            .sub(r[i - 1])
            .normalize()
        assert.ok(a.dot(b) > -0.5, `U turn, seed ${seed}`)
      }
      assert.ok(Math.abs(length - metres) < 1, `seed ${seed}: ${length} of ${metres}`)
    }
  assert.deepEqual(makeRoute(roads, 3, 900), makeRoute(roads, 3, 900))
  assert.notDeepEqual(makeRoute(roads, 3, 900), makeRoute(roads, 5, 900))
  assert.deepEqual(makeRoute({ nodes: [], links: [] }, 1, 900), [])
})

test('the convoy drives the whole route smoothly, in line, and arrives', () => {
  const { convoy, stage } = build()
  assert.deepEqual(
    convoy.units.map((u) => u.target.id),
    [0, 1, 2, 3].map((i) => `convoy-car-${i}`),
  )
  assert.ok(convoy.units.every((u) => u.target.side === 'friendly' && u.target.hp > 0))
  assert.ok(
    stage.units.some((u) => u.target.side === 'civilian'),
    'there is traffic',
  )
  const lead = convoy.units[0].target
  assert.ok(Math.hypot(lead.position.x - convoy.at(0).x, lead.position.z - convoy.at(0).z) < 0.6)
  let last = convoy.units.map((u) => u.target.position.clone()),
    heading = convoy.units.map((u) => u.target.heading),
    top = 0,
    before = 0
  run(convoy, 240, true, () => {
    convoy.units.forEach((u, i) => {
      const t = u.target
      assert.ok(t.position.distanceTo(last[i]) < 0.6, 'no jumps')
      const turn = Math.abs(Math.atan2(Math.sin(t.heading - heading[i]), Math.cos(t.heading - heading[i])))
      assert.ok(turn < 0.09, `no snapping: ${turn}`)
      last[i].copy(t.position)
      heading[i] = t.heading
      top = Math.max(top, speedOf(u))
      for (let j = 0; j < i; j++)
        assert.ok(t.position.distanceTo(convoy.units[j].target.position) > t.half.z + 1.5, 'no overlap')
    })
    assert.ok(convoy.progress >= before)
    before = convoy.progress
  })
  assert.ok(convoy.arrived, `progress ${convoy.progress}`)
  assert.equal(convoy.progress, 1)
  // A vehicle left behind may press on, by a quarter at most.
  assert.ok(top > 9 && top <= 15.05, `top speed ${top}`)
  assert.ok(Math.abs(convoy.distance - convoy.length) < 0.01)
  assert.equal(convoy.at(0.5).y, 2)
  assert.notEqual(convoy.at(0.5), convoy.at(0.5))
})

test('the front pairs slow together when a walker separates the last vehicle at a stop', () => {
  const stage = makeStage()
  const points = roads.nodes.slice(0, 9).map((p) => new T.Vector3(p.x, 0, p.z))
  const convoy = makeConvoy(stage, points, { seed: 4, kind: 'evac', speed: 16, count: 4, traffic: 0 })
  const cars = convoy.units
  const tail = cars.at(-1).target
  const p = {
    x: tail.position.x + tail.half.z + 2,
    z: tail.position.z,
    heading: 0,
    clip: 'walk',
    crossing: true,
  }
  stage.state.people = { people: [p] }
  let gap = 0
  const check = () => {
    for (let i = 1; i < cars.length; i++) {
      const a = cars[i - 1].target,
        b = cars[i].target
      gap = Math.max(gap, a.position.x - b.position.x - a.half.z - b.half.z)
      assert.ok(a.position.x - b.position.x > a.half.z + b.half.z)
    }
  }
  run(convoy, 10, true, check)
  assert.ok(tail.position.x + tail.half.z <= p.x, 'the walker has priority')
  assert.ok(cars[0].target.position.x > 50, 'the front makes room to cross')
  stage.state.people.people.length = 0
  run(convoy, 20, true, check)
  assert.ok(gap < 36, `gap reached ${gap.toFixed(1)} m`)
  assert.ok(tail.position.x > 200, 'the end of the convoy catches up')
  assert.ok(cars[0].target.position.x - tail.position.x < 63, 'the formation is restored')
})

test('it halts on command and goes again', () => {
  const { convoy } = build()
  run(convoy, 15)
  run(convoy, 6, false)
  assert.ok(convoy.units.every((u) => speedOf(u) === 0))
  const held = convoy.distance
  run(convoy, 5, false)
  assert.equal(convoy.distance, held)
  run(convoy, 8)
  assert.ok(convoy.distance > held + 30)
})

for (const lost of [[0], [1], [0, 2]])
  test(`the rest arrive after losing vehicle ${lost}`, () => {
    const { convoy } = build()
    run(convoy, 20)
    for (const i of lost) convoy.units[i].target.hp = 0
    run(convoy, 300)
    assert.ok(convoy.arrived, `progress ${convoy.progress}`)
  })

test('no vehicles for free play, and never more than five; extras are removed', () => {
  for (const o of [{ kind: 'none' }, { count: 0 }]) {
    const { convoy, stage } = build(o)
    run(convoy, 3)
    assert.equal(convoy.units.length, 0)
    assert.equal(convoy.progress, 0)
    assert.ok(stage.units.length > 0)
  }
  for (const kind of ['aid', 'evac', 'repair', 'security', 'courier']) {
    const { convoy } = build({ kind, count: 9 })
    assert.equal(convoy.units.length, 5)
    // Both side stripes, the light bar's foot and two lamps, and the headlight pool
    for (const u of convoy.units) {
      const names = u.craft.root.children.map((o) => o.name)
      assert.equal(names.filter((n) => n === 'livery').length, 5)
      assert.equal(names.filter((n) => n === 'headlights').length, 1)
    }
    convoy.dispose()
    assert.ok(convoy.units.every((u) => u.craft.root.children.length === 0))
  }
})
