import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { makeAircraft, fly, attitudeOf, chase, airspeed } from '../src/strike/flight.ts'
import { makeCombat, strike, weapons, blastDamage } from '../src/strike/combat.ts'
import { makeTownsfolk } from '../src/strike/townsfolk.ts'

const stick = (o = {}) => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0, boost: false, brake: false, ...o })
const target = (o = {}) => ({
  id: 't',
  name: 't',
  kind: 'building',
  side: 'network',
  position: new T.Vector3(0, 5, -900),
  half: new T.Vector3(8, 5, 8),
  heading: 0,
  hp: 100,
  maxHp: 100,
  setDamage() {},
  ...o,
})

test('level flight holds height, heading and a finite state', () => {
  const a = makeAircraft(new T.Vector3(0, 500, 0), Math.PI / 2)
  for (let i = 0; i < 1200; i++) fly(a, stick(), 1 / 60)
  assert.ok(Math.abs(a.position.y - 500) < 15, 'height ' + a.position.y)
  assert.ok(a.position.x > 4000 && Math.abs(a.position.z) < 5)
  assert.ok(Math.abs(attitudeOf(a.attitude).heading - Math.PI / 2) < 0.01)
})
test('stick directions match the instruments', () => {
  const a = makeAircraft(new T.Vector3(0, 900, 0), 0)
  for (let i = 0; i < 30; i++) fly(a, stick({ pitch: 1 }), 1 / 60)
  assert.ok(attitudeOf(a.attitude).pitch > 0.1, 'pull raises the nose')
  assert.ok(a.g > 2)
  const b = makeAircraft(new T.Vector3(0, 900, 0), 0)
  for (let i = 0; i < 25; i++) fly(b, stick({ roll: 1 }), 1 / 60)
  assert.ok(attitudeOf(b.attitude).bank > 0.3, 'right roll banks right')
  for (let i = 0; i < 240; i++) fly(b, stick(), 1 / 60)
  assert.ok(attitudeOf(b.attitude).heading > 0.05, 'banking right turns right')
})
test('afterburner is faster and burns more fuel', () => {
  const a = makeAircraft(new T.Vector3(0, 3000, 0), 0),
    b = makeAircraft(new T.Vector3(0, 3000, 0), 0)
  for (let i = 0; i < 1200; i++)
    (fly(a, stick({ throttle: 1 }), 1 / 60), fly(b, stick({ throttle: 1, boost: true }), 1 / 60))
  assert.ok(b.speed > a.speed + 60 && b.speed <= airspeed.boost * 1.13 && b.fuel < a.fuel)
})
test('autopilot reaches points all around it without hitting the sea', () => {
  for (let k = 0; k < 48; k++) {
    const angle = (k / 48) * Math.PI * 2,
      height = [120, 400, 1500][k % 3]
    const a = makeAircraft(new T.Vector3(0, height, 0), 0),
      s = stick()
    const goal = new T.Vector3(Math.sin(angle) * 5200, [90, 500, 1400][(k >> 2) % 3], Math.cos(angle) * 5200)
    let best = Infinity,
      low = Infinity
    for (let i = 0; i < 60 * 80; i++) {
      fly(a, chase(a, goal, 80, s), 1 / 60)
      best = Math.min(best, a.position.distanceTo(goal))
      low = Math.min(low, a.position.y)
    }
    assert.ok(low > 15, `case ${k}: lowest ${low}`)
    assert.ok(best < 320, `case ${k}: closest ${best}`)
  }
})
test('missiles hit moving targets and cannot tunnel through them', () => {
  for (const fps of [25, 60]) {
    const c = makeCombat(() => 0),
      t = target({
        kind: 'vehicle',
        position: new T.Vector3(-300, 1, -1500),
        half: new T.Vector3(1.2, 1.2, 2.5),
      })
    let got = null
    c.fire('missile', 'friendly', new T.Vector3(0, 700, 0), new T.Vector3(0, 0, -60), t, null)
    for (let i = 0; i < fps * 14 && !got; i++) {
      t.position.x += 17 / fps
      c.advance(1 / fps, [t], (x) => (got = x))
    }
    assert.equal(got?.hit, t, fps + ' fps')
  }
})
test('guided bombs land on the marked point; free-fall matches the prediction', () => {
  const c = makeCombat(() => 0),
    aim = new T.Vector3(40, 0, -2200)
  let got = null
  c.fire('bomb', 'friendly', new T.Vector3(0, 900, 0), new T.Vector3(0, 0, -170), null, aim)
  for (let i = 0; i < 2400 && !got; i++) c.advance(1 / 60, [], (x) => (got = x))
  assert.ok(got.at.distanceTo(aim) < 12, 'miss ' + got?.at.distanceTo(aim))
  const p = new T.Vector3(),
    from = new T.Vector3(0, 300, 0),
    v = new T.Vector3(0, 0, -250)
  c.predict(from, v, p)
  got = null
  c.fire('bomb', 'friendly', from, v, null, null)
  for (let i = 0; i < 2400 && !got; i++) c.advance(1 / 60, [], (x) => (got = x))
  assert.ok(got.at.distanceTo(p) < 25, 'prediction off by ' + got.at.distanceTo(p))
})
test('friendly targets are never hit by friendly shots unless aimed at', () => {
  const c = makeCombat(() => -1),
    ally = target({ side: 'friendly', position: new T.Vector3(0, 100, -400) })
  let hit = null
  c.fire('cannon', 'friendly', new T.Vector3(0, 100, 0), new T.Vector3(0, 0, -620), null, null)
  for (let i = 0; i < 300; i++) c.advance(1 / 60, [ally], (x) => (hit = x.hit))
  assert.equal(hit, null)
})
test('hit boxes respect heading and blast damage falls with distance', () => {
  const t = target({ position: new T.Vector3(0, 0, 0), half: new T.Vector3(1, 1, 20), heading: Math.PI / 2 })
  assert.ok(strike(new T.Vector3(15, 0, -9), new T.Vector3(15, 0, 9), t) >= 0)
  assert.equal(strike(new T.Vector3(-9, 0, 15), new T.Vector3(9, 0, 15), t), -1)
  assert.equal(blastDamage(0, weapons.bomb), weapons.bomb.damage)
  assert.equal(blastDamage(weapons.bomb.radius, weapons.bomb), 0)
})
const n = 8,
  nodes = [],
  links = []
for (let z = 0; z < n; z++)
  for (let x = 0; x < n; x++) {
    nodes.push({ x: x * 40, z: z * 40 })
    const i = z * n + x
    links.push(
      [x && i - 1, x < n - 1 && i + 1, z && i - n, z < n - 1 && i + n].filter(
        (v) => (v !== false && v !== 0) || (v === 0 && i === 1) || (v === 0 && i === n),
      ),
    )
  }
test('crowds stay on their paths, run from danger and calm down', () => {
  const town = makeTownsfolk({ nodes, links }, (_, c) => (c === 'run' ? 5.6 : 1.1))
  for (let i = 0; i < 200; i++) town.add('civilian', 'stroll', i % 10)
  for (let i = 0; i < 600; i++) town.advance(1 / 30, () => 2)
  for (const p of town.people)
    assert.ok(
      Math.min(Math.abs(p.x / 40 - Math.round(p.x / 40)), Math.abs(p.z / 40 - Math.round(p.z / 40))) * 40 < 1.2,
      'off path',
    )
  const before = town.count(140, 140, 70)
  town.scare(140, 140, 130)
  for (let i = 0; i < 450; i++) town.advance(1 / 30, () => 2)
  assert.ok(town.count(140, 140, 70) < before * 0.5, `${before} -> ${town.count(140, 140, 70)}`)
  for (let i = 0; i < 3000; i++) town.advance(1 / 30, () => 2)
  assert.ok(town.people.filter((p) => p.mood === 'calm').length > 120)
})
test('blasts hurt by distance, once, and are counted by side', () => {
  const town = makeTownsfolk({ nodes, links }, () => 1)
  const near = town.add('network', 'guard', 1, { x: 100, z: 100 }),
    edge = town.add('civilian', 'chat', 2, { x: 119, z: 100 }),
    far = town.add('civilian', 'chat', 2, { x: 160, z: 100 })
  assert.equal(town.count(100, 100, 24), 1)
  const first = town.hurt(100, 100, 60, 24)
  assert.equal(first.length, 2)
  assert.equal(near.mood, 'down')
  assert.ok(edge.wound > 0)
  assert.equal(far.wound, 0)
  assert.equal(town.hurt(100, 100, 60, 10).length, 0, 'the fallen are not counted twice')
})
test('courier routes connect the requested places', () => {
  const town = makeTownsfolk({ nodes, links }, () => 1.2),
    r = town.route(9, 54)
  assert.equal(r[0], 9)
  assert.equal(r.at(-1), 54)
  for (let i = 1; i < r.length; i++) assert.ok(links[r[i - 1]].includes(r[i]))
})
