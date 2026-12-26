import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { makeAircraft, fly } from '../src/strike/flight.ts'
import { makeCombat, weapons } from '../src/strike/combat.ts'
import {
  BREAK,
  aimPoint,
  groundPoint,
  gunSolution,
  makeSight,
  masked,
  order,
  underReticle,
} from '../src/strike/wso-sight.ts'
import { makePilot, onRoute, openBearing } from '../src/strike/wso-pilot.ts'

const flat = () => -5
const still = { x: 0, y: 0 }
const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const target = (o = {}) => ({
  id: 't',
  name: 'T',
  kind: 'building',
  side: 'rival',
  position: v(0, 10, -3000),
  half: v(20, 10, 20),
  heading: 0,
  hp: 100,
  maxHp: 100,
  setDamage() {},
  ...o,
})

test('the pod holds the same ground point while the jet flies on', () => {
  const sight = makeSight(flat)
  const from = v(0, 300, 0)
  sight.look(0.3, -0.2)
  sight.update(1 / 60, from, still, 38)
  const spot = sight.state.spot.clone()
  assert.ok(sight.state.onGround && Math.abs(spot.y) < 0.1)
  for (let i = 0; i < 600; i++) {
    from.z -= 4
    from.x += Math.sin(i / 30) * 3
    sight.update(1 / 60, from, still, 38)
  }
  const along = spot.clone().sub(from).normalize()
  assert.ok(along.angleTo(sight.state.dir) < 1e-6)
  assert.ok(sight.state.spot.distanceTo(spot) < 1e-6, 'no creep')
})
test('mouse travel slews less through a narrow lens', () => {
  const turn = (fov) => {
    const sight = makeSight(flat)
    sight.look(0, -0.2)
    sight.update(1 / 60, v(0, 300, 0), { x: 100, y: 0 }, fov)
    return sight.bearing()
  }
  assert.ok(turn(38) > turn(5) * 6 && turn(5) > 0, 'right is clockwise, and finer when zoomed')
})
test('a track follows a mover, survives a nudge and breaks on a real slew', () => {
  const sight = makeSight(flat)
  const from = v(0, 400, 0)
  const ship = target({ kind: 'ship' })
  sight.track(ship)
  for (let i = 0; i < 120; i++) {
    ship.position.x += 0.6
    sight.update(1 / 60, from, i === 60 ? { x: 20, y: 0 } : still, 14)
  }
  assert.equal(sight.state.tracked, ship)
  assert.ok(ship.position.clone().sub(from).angleTo(sight.state.dir) < 0.005)
  sight.update(1 / 60, from, { x: BREAK + 5, y: 0 }, 14)
  assert.equal(sight.state.tracked, null)
})
test('a track is dropped onto the ground when its target dies', () => {
  const sight = makeSight(flat)
  const t = target()
  sight.track(t)
  for (let i = 0; i < 60; i++) sight.update(1 / 60, v(0, 400, 0), still, 14)
  t.hp = 0
  sight.update(1 / 60, v(0, 400, 0), still, 14)
  assert.equal(sight.state.tracked, null)
  assert.ok(sight.state.onGround)
})
test('ground hides what is behind it, and open sky has no range', () => {
  const ridge = (x, z) => (z < -900 && z > -1100 ? 400 : -5)
  assert.ok(masked(ridge, v(0, 100, 0), v(0, 10, -3000), 30))
  assert.ok(!masked(ridge, v(0, 1200, 0), v(0, 10, -3000), 30))
  const at = groundPoint(ridge, v(0, 100, 0), v(0, -0.01, -1).normalize(), v())
  assert.ok(at.z > -1110 && at.z < -890, 'stops on the ridge')
  assert.equal(groundPoint(flat, v(0, 100, 0), v(0, 0.2, -1).normalize(), v()), null)
})
test('the reticle picks what it is on, and the aim lands on its face', () => {
  const from = v(0, 400, 0)
  const a = target({ id: 'a' }),
    b = target({ id: 'b', position: v(900, 10, -3000) })
  const sight = makeSight(flat)
  const dir = a.position.clone().sub(from).normalize()
  sight.look(Math.atan2(dir.x, -dir.z), Math.asin(dir.y))
  sight.update(1 / 60, from, { x: 0.001, y: 0 }, 14)
  assert.equal(underReticle([b, a], from, sight.state.dir, 14), a)
  const hit = aimPoint(sight, from, [a, b], v())
  assert.ok(Math.abs(hit.z - -2980) < 4 && hit.y > 5, `on the box: ${hit.toArray()}`)
})
test('cycling offers fighters, then mission targets, then defences', () => {
  const list = [
    target({ id: 'gun-0', position: v(0, 0, -100) }),
    target({ id: 'dome' }),
    target({ id: 'interceptor-0', kind: 'aircraft', position: v(0, 900, -8000) }),
  ]
  assert.deepEqual(
    order(list, v(), ['dome']).map((t) => t.id),
    ['interceptor-0', 'dome', 'gun-0'],
  )
})
test('the slewed gun hits a crossing fighter from a fast jet, firing sideways', () => {
  const muzzle = v(0, 500, 0),
    own = v(0, 0, -260)
  const air = target({ kind: 'aircraft', position: v(900, 560, -300), half: v(4, 2, 6), hp: 1000 })
  const theirs = v(0, 0, -200)
  const solved = gunSolution(muzzle, own, air.position, theirs, weapons.cannon.speed, 3.9, v())
  const combat = makeCombat(() => -100)
  combat.fire(
    'cannon',
    'friendly',
    muzzle,
    solved.dir.clone().multiplyScalar(weapons.cannon.speed).add(own),
    null,
    null,
  )
  let got = null
  for (let i = 0; i < 240 && !got; i++) {
    air.position.addScaledVector(theirs, 1 / 120)
    combat.advance(1 / 120, [air], (x) => (got = x))
  }
  assert.equal(got?.hit, air)
})

// ---------- the pilot ----------
const route = [
  [-500, 110, 14000],
  [350, 80, 11200],
  [-320, 60, 9000],
  [240, 60, 3500],
  [0, 60, -110],
].map(([x, y, z]) => ({ x, y, z }))
const site = (height) => ({ height, approach: route, masts: [{ x: 0, z: 8000, r: 5, top: 100 }] })
const dome = { id: 'dome', name: 'Dome', position: v(0, 30, 0) }
const orders = (o = {}) => ({ stage: 'reactor', target: dome, bandits: [], missiles: [], ...o })

test('the route is read between its points', () => {
  assert.equal(onRoute(route, 12600, v()).x, -75)
  assert.equal(onRoute(route, -900, v()).x, 0)
})
test('runs come in over the lowest ground', () => {
  const wall = (x, z) => (z > 1000 ? 600 : 0)
  const b = openBearing(wall, v(0, 0, 0), Math.PI)
  assert.ok(Math.cos(b) > -0.2, 'not from the walled south')
})
for (const hills of [false, true])
  test(`the pilot gets in and makes run after run on its own${hills ? ' among hills' : ''}`, () => {
    const height = hills
      ? // Walls east, west and north of the site, open along the way in, as in a valley
        (x, z) => Math.min(500, Math.max(0, Math.abs(x) - 1500, -z - 1500) * 0.35)
      : () => -5
    const pilot = makePilot(site(height), false)
    const jet = makeAircraft(v(-460, 150, 13600), 0.04, 235)
    let low = Infinity,
      close = 0,
      near = false
    for (let i = 0; i < 60 * 240; i++) {
      const stage = jet.position.z > 5200 && !close ? 'ingress' : 'reactor'
      fly(jet, pilot.fly(jet, orders({ stage }), 1 / 60), 1 / 60)
      low = Math.min(low, jet.position.y - Math.max(0, height(jet.position.x, jet.position.z)))
      const d = Math.hypot(jet.position.x, jet.position.z)
      if (d < 900 && !near) ((near = true), close++)
      else if (d > 1500) near = false
      assert.ok(Math.abs(jet.position.x) < 9000 && jet.position.z < 14500, 'stays in the area')
    }
    assert.ok(low > 12, `lowest ${low}`)
    assert.ok(close >= 5, `passes over the target: ${close}`)
  })
test('on the way home the pilot reaches the coast', () => {
  const pilot = makePilot(
    site(() => -5),
    false,
  )
  const jet = makeAircraft(v(1500, 400, -500), 0, 250)
  for (let i = 0; i < 60 * 70; i++) fly(jet, pilot.fly(jet, orders({ stage: 'egress' }), 1 / 60), 1 / 60)
  assert.ok(jet.position.z > 13600 - 900 - 1200, `z ${jet.position.z}`)
})
test('a missile makes the pilot break, and fighters are turned on', () => {
  const pilot = makePilot(
    site(() => -5),
    false,
  )
  const jet = makeAircraft(v(0, 700, 3000), 0, 250)
  const bandit = { position: v(3000, 900, 3000), velocity: v() }
  for (let i = 0; i < 60 * 6; i++)
    fly(jet, pilot.fly(jet, orders({ stage: 'intercept', bandits: [bandit] }), 1 / 60), 1 / 60)
  assert.equal(pilot.state.phase, 'fight')
  const to = bandit.position.clone().sub(jet.position).normalize()
  assert.ok(to.angleTo(jet.velocity.clone().normalize()) < 0.6, 'nose toward it')
  const course = jet.velocity.clone().setY(0).normalize()
  const missile = jet.position.clone().add(v(course.z * -1500, 0, course.x * 1500))
  for (let i = 0; i < 60; i++)
    fly(jet, pilot.fly(jet, orders({ stage: 'intercept', missiles: [missile] }), 1 / 60), 1 / 60)
  assert.ok(course.angleTo(jet.velocity.clone().setY(0).normalize()) > 0.2, 'turned away')
})

test('after a release the pilot dives back under the radar', () => {
  const pilot = makePilot(site(flat), false)
  const jet = makeAircraft(v(0, 560, 1900), Math.PI, 235)
  jet.attitude.setFromEuler(new T.Euler(0, Math.PI, 0))
  jet.velocity.set(0, 0, 235)
  Object.assign(pilot.state, { phase: 'position', target: 'dome', bearing: 0 })
  for (let i = 0; i < 10 * 60; i++) fly(jet, pilot.fly(jet, orders(), 1 / 60), 1 / 60)
  assert.ok(jet.position.y < 200, `still at ${jet.position.y.toFixed(0)} m`)
  assert.ok(jet.position.y > 0, 'hit the ground')
})
