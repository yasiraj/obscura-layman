import assert from 'node:assert/strict'
import { existsSync, statSync } from 'node:fs'
import test from 'node:test'
import { cities } from '../src/strike/metro/atlas.ts'
import { operationFor, operations } from '../src/strike/operations/briefs.ts'
import {
  budget,
  brief,
  failures,
  failureText,
  formatTime,
  incoming,
  isMoving,
  makeRules,
  rules,
} from '../src/strike/operations/rules.ts'
import { logbook } from '../src/strike/operations/logbook.ts'
import { lines } from '../src/strike/script.ts'

test('Meridian has 30 distinct playable stories in 10 cities, with voiced opening, turn and ending', () => {
  assert.equal(cities.length, 10)
  assert.equal(operations.length, 30)
  assert.equal(new Set(operations.map((o) => o.id)).size, 30)
  assert.equal(new Set(operations.map((o) => o.intro)).size, 30)
  assert.equal(new Set(operations.map((o) => o.beats.map((b) => b.kind).join('/'))).size, 30)
  assert.ok(operations.filter((o) => o.count).length >= 20)
  for (const c of cities) {
    assert.equal(operations.filter((o) => o.city === c).length, 3)
    assert.ok(c.extent >= 4800)
    assert.ok(statSync(new URL('../src/strike/assets/meridian/' + c.id + '.webp', import.meta.url)).size > 1000)
  }
  const kinds = new Set()
  operations.forEach((o, i) => {
    assert.equal(o.number, i + 1)
    assert.equal(operationFor(o.id), o)
    assert.ok(o.interlude >= 1 && o.interlude < o.beats.length)
    assert.equal(o.fleet === 'none', o.count === 0)
    let distance = 0
    for (const b of o.beats) {
      assert.ok(brief(b).length > 10)
      kinds.add(b.kind)
      if (isMoving(b)) {
        assert.ok(b.to > distance && b.to <= 1)
        distance = b.to
      }
      if ('at' in b && b.at !== 'landmark') assert.ok(b.at >= 0 && b.at <= 1)
      if (b.kind === 'defend') assert.ok(o.count)
      if (b.kind === 'search') assert.match(b.code, /^[A-Z]\d$/)
      assert.ok(incoming(b, 'easy') <= incoming(b, 'normal'))
      assert.ok(incoming(b, 'normal') <= incoming(b, 'hard'))
    }
    assert.equal(distance, o.count ? 1 : 0, o.name)
    for (const [kind, body] of [
      ['intro', o.intro],
      ['turn', o.turn],
      ['win', o.ending],
    ]) {
      const id = o.id + '-' + kind
      assert.equal(lines[id].text, body)
      assert.ok(existsSync(new URL('../src/strike/assets/voice/' + id + '.m4a', import.meta.url)), id)
    }
    assert.ok(budget(o, 'easy') > budget(o, 'normal') && budget(o, 'normal') > budget(o, 'hard'))
  })
  assert.equal(kinds.size, 9)
})
const clear = (vehicles) => ({
  distance: 0,
  vehicles,
  dead: 0,
  injured: 0,
  landmark: true,
  liftAlive: true,
  delivered: false,
  wingClear: true,
  stopped: 0,
  leaks: 0,
  sensor: 'colour',
  zoom: 9,
  aligned: true,
  correct: true,
})
const idle = { command: false, press: false, hold: false, select: 0 }
function segment(b, mode = 'normal') {
  const mission = { ...operations[0], beats: [b] }
  const run = makeRules(mission, mode, 1000)
  const observation = clear(mission.count)
  return {
    run,
    s: run.state,
    tick: (dt = 1 / 60, read = {}, input = {}) =>
      run.advance(dt, { ...observation, ...read }, { ...idle, ...input }),
  }
}
for (const level of ['easy', 'normal', 'hard']) {
  test(
    level + ' · all 30 objective sequences can reach a clean debrief without skipping intermediate checkpoints',
    () => {
      for (const op of operations) {
        const run = makeRules(op, level, op.metres)
        const { state: s } = run
        const o = clear(op.count)
        const dt = 1 / 30
        const indices = new Set()
        let lastPress = -10
        for (let frame = 0; frame < run.total / dt + 2 && s.outcome === 'active'; frame++) {
          const b = run.current()
          indices.add(s.index)
          const keys = { ...idle }
          if ('sensor' in b) o.sensor = b.sensor
          if (isMoving(b)) {
            keys.command = !s.launched
            if (s.moving) o.distance = Math.min(b.to, o.distance + (op.speed * dt) / op.metres)
          } else if (b.kind === 'choice') keys.select = 1
          else if (b.kind === 'airlift') {
            keys.press = !s.launched
            o.delivered = s.since > 26
          } else if (b.kind === 'search' || b.kind === 'inspect') keys.hold = true
          else if (s.time - lastPress > 0.6 && Math.abs(run.meter().offset) < 0.08 && !s.packageTime) {
            keys.press = true
            lastPress = s.time
          }
          run.advance(dt, o, keys)
        }
        assert.equal(indices.size, op.beats.length, op.name)
        assert.equal(s.outcome, 'won', op.name)
        const result = run.result(0, 0)
        assert.equal(result.rating, 'S', op.name)
        assert.ok(result.score > 0)
        assert.equal(
          result.rows.reduce((n, r) => n + r.points, 0),
          result.score,
        )
        const snapshot = structuredClone(s)
        run.advance(2, { ...o, landmark: false }, idle)
        assert.deepEqual(s, snapshot)
      }
    },
  )
}
test('convoys wait on orders and at a checkpoint until the last raider is resolved', () => {
  const { s, tick } = segment({ kind: 'drive', to: 0.42, raiders: 2 })
  tick(2)
  assert.equal(s.hazardTime, 0)
  assert.equal(tick(0.1, {}, { command: true }), 'go')
  assert.equal(tick(0.1, {}, { command: true }), 'stop')
  assert.equal(s.moving, false)
  assert.equal(tick(0.1, {}, { command: true }), 'go')
  tick(1, { distance: 0.42, wingClear: false })
  assert.equal(s.outcome, 'active')
  assert.equal(s.moving, false)
  tick(1, { distance: 0.42, wingClear: true, stopped: 2 })
  assert.equal(s.outcome, 'won')
  assert.equal(s.defended, 2)
})
test('a watch recovers on the lead in the correct sensor, then drops when the camera is lost', () => {
  const { s, tick } = segment({ kind: 'watch', to: 0.8, sensor: 'infrared', raiders: 1 })
  tick(5, {}, { command: true })
  assert.equal(s.signal, 16)
  tick(1, { sensor: 'infrared' })
  assert.ok(s.signal > 16)
  tick(30, { sensor: 'infrared', zoom: 1 })
  assert.equal(s.reason, 'link')
})
test('an unverified code, wrong sensor or low zoom cannot clear a search', () => {
  const { run, s, tick } = segment({ kind: 'search', at: 0.25, code: 'K2', sensor: 'night', label: 'Beacon' })
  const hold = { hold: true }
  tick(3, {}, hold)
  tick(3, { sensor: 'night', zoom: 3 }, hold)
  assert.equal(s.hold, 0)
  const before = s.left
  assert.equal(tick(3, { sensor: 'night', correct: false }, hold), 'wrong')
  assert.equal(s.left, before - 9)
  assert.equal(s.misses, 1)
  tick(3, { sensor: 'night' }, hold)
  assert.equal(run.result(0, 0).rating, 'A')
})
test('missed drops must finish descending, then the marker can be retried', () => {
  const { run, s, tick } = segment({ kind: 'drop', wind: 2, at: 0.6, label: 'Radio' })
  const waitFor = (f) => {
    for (let i = 0; i < 360; i++) {
      if (f()) return
      tick()
    }
    assert.fail('no release window')
  }
  waitFor(() => Math.abs(run.meter().offset) > 0.5)
  assert.equal(tick(0.01, {}, { press: true }), 'miss')
  tick(1, {}, { press: true })
  assert.equal(s.misses, 1)
  tick(3)
  assert.equal(s.outcome, 'active')
  waitFor(() => Math.abs(run.meter().offset) < 0.1)
  assert.equal(tick(0.01, {}, { press: true }), 'drop')
  tick(3.4)
  assert.equal(s.outcome, 'active')
  tick(0.2)
  assert.equal(s.outcome, 'won')
})
test('losses stop play and report the cause, including the protected landmark and aircraft', () => {
  const cases = {
    convoy: { vehicles: 1 },
    civilians: { dead: 2 },
    landmark: { landmark: false },
    airlift: { liftAlive: false },
    time: {},
  }
  for (const [id, data] of Object.entries(cases)) {
    const { run, s, tick } = segment({ kind: 'airlift', at: 0.35, label: 'Medic', raiders: 2 })
    assert.equal(tick(0.1, { aligned: false }, { press: true }), 'off')
    assert.equal(tick(0.1, {}, { press: true }), 'launch')
    tick(id === 'time' ? run.total : 0.1, data)
    assert.equal(s.reason, id)
    const r = run.result(2, 0)
    assert.equal(r.won, false)
    assert.equal(r.rating, 'F')
    assert.equal(r.summary, failures[id])
  }
  assert.equal(formatTime(59.01), '1:00')
  assert.equal(formatTime(-2), '0:00')
  assert.ok(rules('hard').drop < rules('easy').drop)
})
test('campaign log keeps the best completed attempt and resumes after reload or blocked storage', () => {
  let saved = 'invalid'
  const storage = {
    getItem() {
      return saved
    },
    setItem(_, s) {
      saved = s
    },
  }
  const log = logbook(storage)
  const first = operations[0]
  const best = { rating: 'S', score: 900, difficulty: 'hard' }
  assert.equal(log.complete(first, best), operations[1])
  log.complete(first, { rating: 'B', score: 1100, difficulty: 'normal' })
  log.complete(first, { ...best, score: 750 })
  const restored = logbook(storage)
  assert.equal(restored.data.focus, operations[1].id)
  assert.deepEqual(restored.data.best[first.id], best)
  assert.equal(restored.complete(operations.at(-1), best), operations[1])
  for (const op of operations.slice(1, -1)) restored.complete(op, best)
  assert.equal(restored.complete(operations.at(-1), best), undefined)
  const unavailable = () => {
    throw new Error('private')
  }
  const temporary = logbook({ getItem: unavailable, setItem: unavailable })
  temporary.complete(first, best)
  assert.equal(temporary.data.focus, operations[1].id)
  assert.deepEqual(temporary.data.best[first.id], best)
})

test('a flight without a convoy never gets convoy advice', () => {
  for (const op of operations.filter((o) => !o.count)) assert.doesNotMatch(failureText('time', op), /convoy/)
  assert.equal(failureText('time', { count: 3 }), failures.time)
})
