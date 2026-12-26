import test from 'node:test'
import assert from 'node:assert/strict'
import { makeMission, reactorGoals, tuning } from '../src/strike/mission.ts'
import { makeResupply } from '../src/strike/combat.ts'
import { stories } from '../src/strike/stories.ts'
import { lines } from '../src/strike/script.ts'
const calm = { watching: null, sensor: 'colour', risk: 0, exposure: 0, toSite: 14000, toHome: 14000 }
const run = (m, seconds, sense = {}) => {
  const seen = []
  for (let i = 0; i < seconds * 30; i++) {
    m.advance(1 / 30, { ...calm, ...sense })
    seen.push(...m.take().orders)
  }
  return seen
}
const hit = (m, id, kind = 'building', side = 'network') => m.destroyed({ id, kind, side })
function drone(level) {
  const m = makeMission(level)
  run(m, 4, { watching: 'square' })
  assert.equal(m.state.stage, 'evidence')
  run(m, 18, { watching: 'courier' })
  run(m, 12, { watching: 'lookout' })
  run(m, 10, { watching: 'loaders', sensor: 'infrared' })
  assert.equal(m.state.stage, 'identify')
  assert.ok(m.identify('workshop'))
  return m
}
for (const level of ['easy', 'normal', 'hard'])
  test(`the whole operation can be won on ${level}`, () => {
    const m = drone(level)
    assert.deepEqual(run(m, 4), ['weaponsFree'])
    m.state.shots = m.state.hits = 10
    hit(m, 'workshop')
    assert.ok(m.take().orders.includes('flee'))
    hit(m, 'truck', 'vehicle')
    hit(m, 'skiff', 'ship')
    assert.ok(run(m, 2).includes('raiders'))
    for (let i = 0; i < tuning[level].raiders; i++) hit(m, 'raider-' + i, 'drone')
    assert.ok(run(m, 5, { watching: 'workshop' }).includes('handover'))
    assert.ok(!m.drone())
    run(m, 7)
    run(m, 1, { toSite: 4000 })
    assert.equal(m.state.stage, 'reactor')
    for (const g of reactorGoals) hit(m, g, 'infrastructure', 'rival')
    assert.ok(m.take().orders.includes('interceptors'))
    hit(m, 'interceptor-0', 'aircraft', 'rival')
    hit(m, 'interceptor-1', 'aircraft', 'rival')
    assert.equal(m.state.stage, 'egress')
    run(m, 1, { toHome: 500 })
    const r = m.result()
    assert.ok(r.won)
    assert.ok('SA'.includes(r.rating), r.rating + ' ' + r.score)
  })
test('crates only count in infrared, and evidence fades', () => {
  const m = makeMission('normal')
  run(m, 4, { watching: 'square' })
  run(m, 20, { watching: 'loaders' })
  assert.equal(m.held.crates, 0)
  run(m, 5, { watching: 'courier' })
  const had = m.held.courier
  run(m, 5)
  assert.ok(m.held.courier < had && m.held.courier > 0)
})
test('civilians nearby hold weapons until they leave; the patrol can be called once', () => {
  const m = drone('normal')
  run(m, 20, { risk: 4 })
  assert.equal(m.state.stage, 'clear')
  assert.ok(m.cordon())
  assert.ok(!m.cordon())
  assert.deepEqual(m.take().orders, ['cordon'])
  run(m, 1)
  assert.equal(m.state.stage, 'strike')
})
test('identifying the wrong building does nothing', () => {
  const m = makeMission('easy')
  run(m, 4, { watching: 'square' })
  assert.ok(!m.identify('workshop'))
})
test('serious civilian harm ends the mission; minor harm costs score', () => {
  const m = drone('normal')
  m.harm(1, 2)
  assert.ok(!m.over())
  assert.equal(m.result().rows.find((r) => r.label === 'Civilian harm').points, -1400)
  m.harm(tuning.normal.harm, 0)
  assert.equal(m.state.stage, 'lost')
  assert.equal(m.state.reason, 'civilians')
  assert.equal(m.result().rating, 'F')
})
test('firing before identification still moves on', () => {
  const m = makeMission('normal')
  run(m, 4, { watching: 'square' })
  hit(m, 'workshop')
  assert.equal(m.state.stage, 'runners')
})
test('runners can escape and leaking drones still finish the stage', () => {
  const m = drone('normal')
  run(m, 4)
  hit(m, 'workshop')
  assert.ok(run(m, 100).includes('raiders'))
  assert.equal(m.state.escaped, 3)
  for (let i = 0; i < 5; i++) m.leak()
  run(m, 1)
  assert.equal(m.state.stage, 'assess')
})
test('radar exposure brings missiles; hiding, or destroying both radars, stops them', () => {
  const m = makeMission('normal', 'jet')
  run(m, 7)
  assert.ok(run(m, 25, { exposure: 1 }).filter((o) => o === 'sam').length >= 2)
  run(m, 10)
  assert.equal(m.state.detection, 0)
  hit(m, 'radar-0', 'vehicle', 'rival')
  hit(m, 'radar-1', 'vehicle', 'rival')
  assert.equal(run(m, 25, { exposure: 1 }).length, 0)
})
test('reactor goals hit from long range still lead to the interceptors, and repeats do not score twice', () => {
  const m = makeMission('normal', 'jet')
  run(m, 7)
  for (const g of [...reactorGoals, ...reactorGoals]) hit(m, g, 'infrastructure', 'rival')
  assert.equal(m.state.stage, 'intercept')
  hit(m, 'interceptor-0', 'aircraft', 'rival')
  hit(m, 'interceptor-0', 'aircraft', 'rival')
  assert.equal(m.state.fighters, 1)
})
test('weapons stay safe until the target is identified, except in free play', () => {
  const m = makeMission('normal')
  assert.ok(m.safe())
  run(m, 4, { watching: 'square' })
  assert.ok(m.safe())
  assert.ok(!drone('normal').safe())
  assert.ok(!makeMission('normal', 'jet').safe())
  assert.ok(!makeMission('normal', 'drone', true).safe())
})
test('a workshop lost before the first survey cannot block the mission', () => {
  const m = makeMission('normal')
  hit(m, 'workshop')
  assert.equal(m.state.stage, 'runners')
})
test('free play has no story: no opening order, and the workshop starts nothing', () => {
  const m = makeMission('normal', 'drone', true)
  assert.deepEqual(m.take().lines, [])
  hit(m, 'workshop')
  assert.equal(m.state.stage, 'arrive')
  assert.deepEqual(m.take(), { orders: [], lines: [] })
})
test('a running jammer hides the jet, as the radio says', () => {
  for (const level of ['easy', 'normal', 'hard']) {
    const m = makeMission(level, 'jet')
    run(m, 7)
    run(m, 6, { exposure: 1 })
    const seen = m.state.detection
    run(m, 5, { exposure: 0.12 })
    assert.ok(m.state.detection < seen, level)
  }
})
test('the jet is handed over only after the drone crew has said so', () => {
  const m = drone('normal')
  run(m, 4)
  hit(m, 'workshop')
  hit(m, 'truck', 'vehicle')
  hit(m, 'skiff', 'ship')
  run(m, 2)
  for (let i = 0; i < 5; i++) hit(m, 'raider-' + i, 'drone')
  const lines = []
  for (let i = 0; i < 300; i++) {
    m.advance(1 / 30, { ...calm, watching: 'workshop' })
    lines.push(...m.take().lines)
  }
  assert.ok(m.full && !m.drone())
  assert.ok(!lines.includes('jetBrief'))
  assert.ok(makeMission('normal', 'jet').take().lines.includes('jetBrief'))
})
test('empty racks are refilled by half after a wait, and never while a shot is in the air', () => {
  const ammo = { cannon: 100, missile: 9, bomb: 3 },
    resupply = makeResupply(ammo, 20)
  assert.equal(resupply(1, false), null)
  Object.assign(ammo, { cannon: 90, missile: 0, bomb: 0 })
  assert.equal(resupply(1, true), null)
  assert.equal(resupply(1, false), 'empty')
  for (let i = 0; i < 18; i++) assert.equal(resupply(1, false), null)
  assert.equal(resupply(1, false), 'filled')
  assert.deepEqual(ammo, { cannon: 90, missile: 5, bomb: 2 })
})
test('in the back seat each weapon is refilled by itself', () => {
  const ammo = { cannon: 100, missile: 12, bomb: 10 },
    resupply = makeResupply(ammo, 20, true)
  Object.assign(ammo, { missile: 0 })
  assert.equal(resupply(1, false), 'empty')
  for (let i = 0; i < 18; i++) assert.equal(resupply(1, true), null)
  assert.equal(resupply(1, false), 'filled')
  assert.deepEqual(ammo, { cannon: 100, missile: 6, bomb: 10 })
})
for (const id of ['lantern', 'shadow'])
  test(`${stories[id].name} can be won, using its own radio lines and goals`, () => {
    const m = makeMission('normal', 'jet', false, stories[id]),
      said = []
    const take = () => {
      const t = m.take()
      said.push(...t.lines)
      return t.orders
    }
    const fly = (seconds, sense) => {
      const o = []
      for (let i = 0; i < seconds * 30; i++) {
        m.advance(1 / 30, { ...calm, ...sense })
        o.push(...take())
      }
      return o
    }
    fly(7)
    fly(1, { toSite: 4000 })
    assert.equal(m.state.stage, 'reactor')
    if (stories[id].search) {
      assert.match(m.objectives()[0].text, /freighters/)
      m.inspected(false)
      assert.ok(!m.state.revealed)
      m.inspected(true)
      assert.ok(m.state.revealed)
      assert.match(m.objectives()[0].text, /Sink/)
    }
    m.state.shots = m.state.hits = 8
    for (const g of stories[id].goals) hit(m, g.id, 'building', 'rival')
    assert.ok(take().includes('interceptors'))
    hit(m, 'interceptor-0', 'aircraft', 'rival')
    hit(m, 'interceptor-1', 'aircraft', 'rival')
    fly(1, { toHome: 500 })
    const r = m.result()
    assert.ok(r.won)
    assert.ok('SA'.includes(r.rating))
    for (const g of stories[id].goals) assert.ok(said.includes(g.id + 'Down'))
    assert.ok(said.includes(stories[id].lines.jetBrief) && said.includes(stories[id].lines.win))
    assert.ok(!said.includes('jetBrief'))
  })
test('every radio line the missions announce has text', () => {
  for (const s of Object.values(stories))
    for (const id of [...Object.values(s.lines), ...s.goals.map((g) => g.id + 'Down')]) assert.ok(lines[id], id)
})
test('the way home is quiet, except on hard', () => {
  for (const [level, fired] of [
    ['easy', false],
    ['normal', false],
    ['hard', true],
  ]) {
    const m = makeMission(level, 'jet')
    run(m, 7)
    for (const g of reactorGoals) hit(m, g, 'infrastructure', 'rival')
    hit(m, 'interceptor-0', 'aircraft', 'rival')
    hit(m, 'interceptor-1', 'aircraft', 'rival')
    m.take()
    assert.equal(m.state.stage, 'egress')
    assert.equal(run(m, 40, { exposure: 1 }).includes('sam'), fired, level)
  }
})
