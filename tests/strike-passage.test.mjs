import test from 'node:test'
import assert from 'node:assert/strict'
import { raids } from '../src/strike/raids/campaign.ts'
import { makeSimulation } from '../src/strike/raids/simulation.ts'
import { makeLayout } from '../src/strike/raids/layout.ts'
import { createNavigation, radius } from '../src/strike/raids/navigation.ts'
import { raidLog } from '../src/strike/raids/record.ts'
import { operator } from '../work/strike-lab/raid-driver.mjs'

for (const raid of raids) {
  test(raid.id + ' gives the player a quiet moment at the start', () => {
    const game = makeSimulation(raid, 'hard')
    for (let k = 0; k < 10 * 30; k++) game.advance({}, 1 / 30)
    assert.equal(game.state.alarm, false)
    assert.equal(game.player.health, 100)
  })
  test(raid.id + ' can be played from start to extraction', () => {
    for (const level of ['easy', 'normal']) {
      const game = makeSimulation(raid, level)
      const play = operator(game)
      for (let k = 0; k < 285 * 30 && !game.state.finished; k++) game.advance(play(), 1 / 30)
      assert.equal(game.state.win, true, level + ': ' + game.state.reason)
      assert.ok(game.result().score > 0)
    }
  })
}
test('every door that opens can be walked through, and leads back to the start', () => {
  for (const raid of raids) {
    const plan = makeLayout(raid)
    const nav = createNavigation(plan)
    // Shutters stay down until the power order is done; after that nothing may be cut off.
    nav.unlock()
    for (const door of plan.doors) {
      const side = (n) => ({ x: door.x + (door.across ? 0 : n), z: door.z + (door.across ? n : 0) })
      const at = `${raid.id} door at ${door.x},${door.z}`
      assert.ok(nav.clear(side(-0.9), side(0.9), radius, true), at + ' is blocked')
      assert.ok(nav.route(plan.start, side(0.9)).length, at + ' cannot be reached')
    }
  }
})
test('a stun leaves the belt and stuns the guard it lands by', () => {
  const game = makeSimulation(raids[0], 'normal')
  const guard = game.actors.find((a) => a.role === 'guard')
  const spot = game.nav.route(guard, game.player)[0]
  assert.ok(spot)
  const away = Math.hypot(spot.x - guard.x, spot.z - guard.z)
  const reach = Math.min(3, away)
  game.player.x = guard.x + ((spot.x - guard.x) / away) * reach
  game.player.z = guard.z + ((spot.z - guard.z) / away) * reach
  game.player.yaw = Math.atan2(guard.x - game.player.x, game.player.z - guard.z)
  const before = game.player.stuns
  game.advance({ stun: true }, 1 / 30)
  assert.equal(game.player.stuns, before - 1)
  let hit = false
  for (let k = 0; k < 90 && !hit; k++) (game.advance({}, 1 / 30), (hit = guard.status === 'stunned'))
  assert.ok(hit)
})
test('a stun asked for during a weapon change is thrown once the hands are free', () => {
  const game = makeSimulation(raids[0], 'normal')
  const before = game.player.stuns
  game.advance({ switch: true }, 1 / 30)
  assert.ok(game.player.swap > 0)
  game.advance({ stun: true }, 1 / 30)
  assert.equal(game.player.stuns, before)
  for (let k = 0; k < 30; k++) game.advance({}, 1 / 30)
  assert.equal(game.player.stuns, before - 1)
})
test('progress keeps the better result, moves on, and ignores a damaged save', () => {
  let kept =
    '{"focus":"nowhere","best":{"dock":{"rating":"Z","score":-4},"rail":{"rating":"B","score":600,"difficulty":"hard"},"fake":{}}}'
  const storage = { getItem: () => kept, setItem: (_, v) => void (kept = v) }
  const log = raidLog(storage)
  assert.deepEqual([log.data.focus, Object.keys(log.data.best)], [raids[0].id, ['rail']])
  assert.equal(log.complete(raids[0], { rating: 'B', score: 700, difficulty: 'easy' }), raids[1])
  log.complete(raids[0], { rating: 'C', score: 900, difficulty: 'easy' })
  const again = raidLog(storage)
  assert.equal(again.data.best[raids[0].id].score, 700)
  assert.equal(again.data.focus, raids[1].id)
  assert.equal(again.complete(raids.at(-1), { rating: 'S', score: 990, difficulty: 'hard' }), undefined)
  kept = 'not json'
  assert.equal(raidLog(storage).data.focus, raids[0].id)
})
