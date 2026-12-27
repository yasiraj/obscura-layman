import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { makeAir } from '../src/strike/raids/air.ts'
import { findShafts } from '../src/strike/raids/air/field.ts'
import { lookAt } from '../src/strike/raids/air/impact.ts'
import { raids } from '../src/strike/raids/campaign.ts'
import { roomAt } from '../src/strike/raids/layout.ts'
import { makeSimulation } from '../src/strike/raids/simulation.ts'

const suns = { day: [128, 30], dusk: [110, 12], night: [150, 24], storm: [140, 38] }
const sunFor = (weather) => {
  const [az, el] = suns[weather].map((d) => (d * Math.PI) / 180)
  return new T.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el))
}
function setup(id) {
  const raid = raids.find((r) => r.id === id)
  const game = makeSimulation(raid)
  const air = makeAir(game)
  const camera = new T.PerspectiveCamera(68, 1.6, 0.035, 260)
  camera.position.set(game.eye.x, 1.63, game.eye.z)
  const sun = sunFor(raid.weather)
  const step = (n = 1, dt = 1 / 60, quality = 'high', reduced = false) => {
    for (let i = 0; i < n; i++) air.update(dt, camera, sun, quality, reduced)
  }
  const pools = air.root.userData.pools
  const alive = (name) => pools[name].count(air.root.userData.time())
  const names = () => air.root.children.filter((m) => m.visible).map((m) => m.name.slice(4))
  return { raid, game, air, camera, sun, step, pools, alive, names }
}
const shot = (hit, to, normal, more = {}) => ({
  kind: 'fire',
  weapon: 'carbine',
  source: -1,
  from: { x: to.x, y: 1.6, z: to.z + 4 },
  to,
  hit,
  normal,
  person: false,
  ...more,
})
const front = (b) => {
  const across = b.w > b.d
  return [
    { x: b.x + (across ? 0 : b.w / 2), y: b.y + b.h / 2, z: b.z + (across ? b.d / 2 : 0) },
    across ? 3 : 1,
  ]
}

test('every raid gets the right weather, within twelve draws and with no lights or shadows', () => {
  for (const raid of raids) {
    const { air, step, names, game, pools } = setup(raid.id)
    step(3)
    const wall = game.plan.solid.find((b) => b.finish !== 'glass' && b.finish !== 'prop')
    const pane = game.plan.solid.find((b) => b.finish === 'glass')
    air.event(shot(wall, ...front(wall)))
    if (pane) air.event(shot(pane, ...front(pane)))
    air.event({ kind: 'burst', point: { x: game.eye.x, y: 0.1, z: game.eye.z } })
    game.state.grenade = { pos: { ...game.eye }, vel: { x: 1, y: 1, z: 0 }, life: 1 }
    step(1)
    const shown = names()
    assert.ok(shown.length <= 12, `${raid.id}: ${shown}`)
    assert.equal(shown.includes('rain'), raid.weather === 'storm' && raid.id !== 'ridge', raid.id)
    assert.equal(shown.includes('splashes'), shown.includes('rain'), raid.id)
    assert.equal(shown.includes('snow'), raid.id === 'ridge', raid.id)
    assert.equal(shown.includes('mist'), raid.id !== 'archive', raid.id)
    air.root.traverse((o) => assert.ok(!o.isLight && !o.castShadow && !o.receiveShadow))
    for (const p of Object.values(pools)) for (const v of p.data) assert.ok(Number.isFinite(v))
    air.dispose()
  }
})

test('the cover map agrees with the plan, so weather cannot enter a room', () => {
  for (const raid of raids) {
    const { air, game } = setup(raid.id)
    const { coverAt } = air.root.userData.level
    const { plan } = game
    for (let x = 0.25; x < plan.width; x += 0.5)
      for (let z = 0.25; z < plan.depth; z += 0.5) {
        const room = plan.byCell.get(roomAt({ x, z }))
        const c = coverAt(x, z)
        if (!room) assert.equal(c, 0)
        else if (room.inside) assert.equal(c, 255, raid.id + ' ' + room.at)
        else assert.ok(c === 128 || c === 64)
      }
    assert.equal(coverAt(-1, 4), 0)
    assert.equal(coverAt(plan.width + 1, 4), 0)
    air.dispose()
  }
})

test('beams start at real outside openings, go indoors and need the sun', () => {
  let found = 0
  for (const raid of raids) {
    const plan = makeSimulation(raid).plan
    const sun = sunFor(raid.weather)
    for (const s of findShafts(plan, sun)) {
      found++
      const a = plan.apertures.find((o) => o.x === s.at.x && o.z === s.at.z)
      assert.ok(a)
      const [p, q] = [plan.byCell.get(a.from), plan.byCell.get(a.to)]
      assert.notEqual(!!p?.inside, !!q?.inside)
      const room = p?.inside ? p : q
      assert.ok(s.s.x * (room.x - a.x) + s.s.z * (room.z - a.z) > 0, 'heads into the room')
      assert.ok(s.s.y < 0 && s.power > 0 && s.power <= 1)
      if (raid.weather !== 'storm') assert.ok(s.s.clone().normalize().distanceTo(sun.clone().negate()) < 1e-6)
    }
    if (raid.weather !== 'storm') assert.equal(findShafts(plan, new T.Vector3(0.6, -0.2, 0)).length, 0)
  }
  assert.ok(found > 20)
})

test('a beam through a door follows the door', () => {
  for (const raid of raids) {
    const { air, game, camera, step } = setup(raid.id)
    step(1)
    const s = air.root.userData.shafts().find((b) => b.door >= 0)
    if (!s) {
      air.dispose()
      continue
    }
    camera.position.set(s.at.x + s.s.x * 0.4, 1.6, s.at.z + s.s.z * 0.4)
    camera.lookAt(s.at.x, 1.6, s.at.z)
    const beams = air.root.children.find((m) => m.name === 'air beams').geometry
    const has = () => {
      const a = beams.attributes.aAt.array
      for (let i = 0; i < beams.instanceCount; i++)
        if (a[i * 4] === s.at.x && a[i * 4 + 2] === s.at.z) return true
      return false
    }
    game.plan.doors[s.door].open = 0
    step(1)
    assert.equal(has(), false)
    game.plan.doors[s.door].open = 1
    step(1)
    assert.equal(has(), true)
    air.dispose()
    return
  }
  assert.fail('no sunlit door in any raid')
})

test('materials answer differently and marks stay on flat faces', () => {
  const { air, game, step, alive, pools, camera } = setup('rail')
  const { plan } = game
  const wall = plan.solid.find((b) => b.finish === 'stone')
  const [to, n] = front(wall)
  // Chips are only made where they can be seen, so stand close by.
  camera.position.set(to.x, 1.63, to.z + 3)
  step(3)
  air.event(shot(wall, to, n))
  step(1)
  assert.equal(alive('marks'), 1)
  assert.equal(alive('sparks'), 0)
  assert.equal(alive('cases'), 1)
  assert.ok(alive('chips') > 5 && alive('smoke') > 2)
  const size = pools.marks.data[8]
  // A round at the very corner is pulled back onto the wall.
  const across = wall.w > wall.d
  air.event(shot(wall, { ...to, [across ? 'x' : 'z']: across ? wall.x + wall.w / 2 : wall.z + wall.d / 2 }, n))
  const k = across ? 20 : 22
  const edge = across ? wall.x + wall.w / 2 : wall.z + wall.d / 2
  assert.ok(size > 0.03 && pools.marks.data[k] <= edge - pools.marks.data[28] * 0.6 + 1e-4)
  const drum = plan.solid.find((b) => b.finish === 'prop' && plan.props[b.slot].kind === 'drums')
  assert.ok(drum)
  const [at, m] = front(drum)
  air.event(shot(drum, at, m))
  assert.equal(alive('marks'), 2, 'no mark on a round prop')
  assert.ok(alive('sparks') > 4)
  // Nothing hit, and water or open air: no effects.
  assert.equal(lookAt(plan, null, { x: -9, y: 0, z: -9 }, 2), null)
  assert.equal(lookAt(plan, null, { x: 4, y: 0, z: 4 }, 0), null)
  air.dispose()
})

test('a hit on a person only raises a little dust', () => {
  const { air, step, alive } = setup('rail')
  step(3)
  air.event(shot(null, { x: 10, y: 1.3, z: 10 }, 0, { person: true, source: 3, weapon: 'guard' }))
  step(1)
  for (const name of ['marks', 'chips', 'sparks', 'glass', 'cases']) assert.equal(alive(name), 0, name)
  assert.ok(alive('smoke') >= 1 && alive('smoke') <= 4)
  air.dispose()
})

test('a pane falls as loose glass and leaves teeth inside its own frame', () => {
  const { air, game, step, alive, pools } = setup('glass')
  step(3)
  const pane = game.plan.solid.find((b) => b.finish === 'glass')
  const [to, n] = front(pane)
  air.event(shot(pane, to, n))
  assert.ok(alive('glass') > 60)
  assert.equal(alive('marks'), 0)
  const d = pools.glass.data
  let teeth = 0
  for (let i = 0; i < pools.glass.capacity; i++) {
    const o = i * 20
    if (!d[o + 7]) continue
    assert.ok(Math.abs(d[o] - pane.x) <= pane.w / 2 + 0.05 && Math.abs(d[o + 2] - pane.z) <= pane.d / 2 + 0.05)
    assert.ok(d[o + 1] >= pane.y - 0.01 && d[o + 1] <= pane.y + pane.h + 0.01)
    if (d[o + 18] > 0.5) teeth++
  }
  assert.ok(teeth >= 18)
  step(1000, 0.1)
  assert.equal(alive('glass'), teeth, 'only the teeth remain')
  air.dispose()
})

test('breaking more panes never takes the glass out of the first one', () => {
  const { air, game, step, pools } = setup('glass')
  step(3)
  const panes = game.plan.solid.filter((b) => b.finish === 'glass')
  const d = pools.glass.data
  const left = (pane, stuck) => {
    let n = 0
    for (let o = 0; o < d.length; o += 20)
      if (d[o + 7] && d[o + 18] > 0.5 === stuck)
        n += Math.abs(d[o] - pane.x) <= pane.w / 2 + 0.05 && Math.abs(d[o + 2] - pane.z) <= pane.d / 2 + 0.05
    return n
  }
  air.event(shot(panes[0], ...front(panes[0])))
  const before = [left(panes[0], false), left(panes[0], true)]
  for (const pane of panes.slice(1, 3)) (step(3), air.event(shot(pane, ...front(pane))))
  assert.deepEqual([left(panes[0], false), left(panes[0], true)], before)
  for (const pane of panes.slice(3)) (step(3), air.event(shot(pane, ...front(pane))))
  for (const pane of panes) assert.ok(left(pane, true) >= 18, 'the teeth of every pane stay')
  air.dispose()
})

test('marks leave a door when it moves', () => {
  const { air, game, step, alive } = setup('rail')
  step(3)
  const door = game.plan.doors.find((d) => !d.locked)
  air.event(shot(door.panel, ...front(door.panel)))
  step(1)
  assert.equal(alive('marks'), 1)
  door.moving = true
  step(1)
  assert.equal(alive('marks'), 0)
  air.dispose()
})

test('long fights reuse the same memory and quiet effects switch off', () => {
  const { air, game, step, pools, names } = setup('rail')
  step(3)
  const wall = game.plan.solid.find((b) => b.finish === 'siding')
  const size = Object.values(pools).map((p) => p.data.length)
  for (let i = 0; i < 900; i++) {
    air.event(shot(wall, ...front(wall)))
    if (i % 5 === 0) step(1)
  }
  assert.deepEqual(
    Object.values(pools).map((p) => p.data.length),
    size,
  )
  for (const p of Object.values(pools)) assert.ok(p.mesh.geometry.attributes.aAt.data.updateRanges.length < 60)
  step(700, 0.1)
  assert.deepEqual(
    names().filter((n) => ['chips', 'cases', 'smoke', 'sparks', 'glass'].includes(n)),
    [],
  )
  assert.ok(names().includes('marks'))
  air.dispose()
})

test('quality, reduced motion, pauses and odd time steps are all safe', () => {
  const { air, step, game, pools, alive } = setup('cold')
  const rain = air.root.children.find((m) => m.name === 'air rain').geometry
  const at = (q, r) => (step(1, 1 / 60, q, r), rain.instanceCount)
  const [low, medium, high, calm] = [at('low'), at('medium'), at('high'), at('high', true)]
  assert.ok(low < medium && medium < high && calm < high)
  const before = air.root.userData.time()
  for (const dt of [0, -1, NaN, Infinity]) step(1, dt)
  assert.equal(air.root.userData.time(), before)
  step(1, 5)
  assert.ok(air.root.userData.time() <= before + 0.1001)
  const point = { x: game.eye.x, y: 0.12, z: game.eye.z }
  const flash = () =>
    Math.max(
      ...Array.from({ length: pools.sparks.capacity }, (_, i) =>
        pools.sparks.data[i * 20 + 9] > 0.5 ? pools.sparks.data[i * 20 + 12] : 0,
      ),
    )
  step(1, 1 / 60, 'high', true)
  air.event({ kind: 'burst', point })
  assert.ok(flash() < 1, 'no bright flash when motion is reduced')
  const few = alive('sparks')
  step(1)
  air.event({ kind: 'burst', point })
  assert.ok(flash() > 10 && alive('sparks') > few * 2)
  air.dispose()
})

test('the canister is drawn only while it flies, and disposing twice is harmless', () => {
  const { air, game, step } = setup('dock')
  const can = air.root.children.find((m) => m.name === 'air canister')
  step(5)
  assert.equal(can.visible, false)
  game.state.grenade = { pos: { x: 9, y: 0.01, z: 9 }, vel: { x: 1, y: 0, z: 1 }, life: 1 }
  step(1)
  assert.ok(can.visible && can.position.y >= 0.03 && can.position.x === 9)
  game.state.grenade = null
  step(1)
  assert.equal(can.visible, false)
  const scene = new T.Scene()
  scene.add(air.root)
  let freed = 0
  for (const m of air.root.children) m.geometry.addEventListener('dispose', () => freed++)
  const meshes = air.root.children.length
  air.dispose()
  air.dispose()
  assert.equal(freed, meshes)
  assert.equal(scene.children.length, 0)
})
