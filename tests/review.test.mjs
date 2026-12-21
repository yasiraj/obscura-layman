import test from 'node:test'
import assert from 'node:assert/strict'
import {
  Exercise,
  burstDuration,
  displayDuration,
  loadResults,
  parseResults,
  trackTime,
} from '../src/range/exercise.ts'
import { eventIndexAt, neighbourEvent } from '../src/range/review.ts'

const near = (v, w, tol = 1e-6) => assert.ok(Math.abs(v - w) < tol, v + ' vs ' + w)
function makeRun() {
  let now = 0
  const sim = new Exercise(() => now)
  const add = (dt) => {
    now += dt
    return sim.tick()
  }
  /** Run a marker up to an unsaved result. */
  const shoot = (prop) => {
    sim.choose(prop)
    for (const phase of [0, 1, 2]) {
      add(1)
      sim.advance(phase)
    }
    add(trackTime + 0.4)
    sim.advance(3)
    add(3)
    sim.advance(4)
    return add(burstDuration + 0.7)
  }
  const save = (id) => ({ ...sim.advance(5), id })
  return { sim, add, shoot, save }
}
const run = (id = 'run-1', change = {}) => ({
  id,
  prop: 1,
  fired: 6,
  elapsed: 12,
  log: [
    { label: 'Marker located', at: 1 },
    { label: 'Pulse fired', at: 6 },
    { label: 'Marker activated', at: 6 + burstDuration },
    { label: 'Assessment saved', at: 12 },
  ],
  ...change,
})

test('every recorded event is reachable and seeking to it is exact and paused', () => {
  const { sim, add, shoot, save } = makeRun()
  shoot(1)
  add(20)
  const saved = save('a')
  assert.equal(saved.log.length, 8)
  sim.replay(saved)
  const opening = sim.snapshot()
  near(opening.t, saved.fired - 2.3)
  for (const [i, event] of saved.log.entries()) {
    sim.scrub(event.at)
    const s = add(5)
    assert.equal(s.t, event.at)
    assert.equal(s.paused, true)
    assert.equal(eventIndexAt(s.log, s.t), i)
    assert.equal(s.hit, i >= 6)
  }
  assert.ok(opening.range[1] >= saved.elapsed)
})
test('replay range still ends 5.6 s after a shot that has not been saved', () => {
  const { sim, shoot } = makeRun()
  const { fired } = shoot(0)
  sim.replay()
  near(sim.snapshot().range[1], fired + displayDuration)
})
test('slow motion scales only replay time, including mid-play changes and pauses', () => {
  const { sim, add, shoot } = makeRun()
  shoot(0)
  sim.setRate(0.25)
  assert.equal(sim.snapshot().rate, 1)
  sim.replay()
  const { t } = sim.snapshot()
  add(0.4)
  sim.setRate(0.25)
  near(add(1).t, t + 0.65)
  sim.toggle()
  near(add(9).t, t + 0.65)
  sim.setRate(0.5)
  sim.toggle()
  near(add(1).t, t + 1.15)
  for (const bad of [0, -1, 8, NaN]) sim.setRate(bad)
  assert.equal(sim.snapshot().rate, 0.5)
  sim.exitReplay()
  const back = sim.snapshot()
  assert.equal(back.rate, 1)
  near(add(1).t, back.t + 1)
})
test('replay stops at its end and plays the shot again', () => {
  const { sim, add, shoot } = makeRun()
  const { fired } = shoot(0)
  sim.replay()
  const end = add(500)
  assert.equal(end.t, end.range[1])
  assert.equal(end.paused, true)
  sim.toggle()
  near(sim.snapshot().t, fired - 2.3)
  assert.equal(sim.snapshot().paused, false)
})
test('an unsaved result survives switching between saved runs and can still be saved once', () => {
  const { sim, add, shoot, save } = makeRun()
  shoot(0)
  const a = save('a')
  shoot(1)
  const b = save('b')
  const open = shoot(2)
  sim.replay()
  assert.equal(sim.snapshot().origin, null)
  add(1)
  sim.replay(a)
  sim.setRate(0.5)
  sim.replay(b)
  const s = sim.snapshot()
  assert.equal(s.prop, 1)
  assert.equal(s.savedId, 'b')
  assert.equal(s.rate, 0.5)
  assert.deepEqual(s.origin, { prop: 2, saved: false })
  add(30)
  sim.exitReplay()
  const back = sim.snapshot()
  assert.deepEqual([back.prop, back.phase, back.savedId, back.replay], [2, 5, null, false])
  near(back.t, open.t)
  assert.deepEqual(back.log, open.log)
  assert.ok(sim.advance(5))
  assert.equal(sim.advance(5), null)
})
test('leaving a review opened from an empty board shows the last run reviewed', () => {
  const { sim } = makeRun()
  sim.replay(run('a', { prop: 0 }))
  sim.replay(run('b', { prop: 2 }))
  sim.exitReplay()
  const s = sim.snapshot()
  assert.deepEqual([s.prop, s.savedId, s.done, s.t], [2, 'b', true, 12])
})
test('replay ignores actions and abort, and never changes the recorded log', () => {
  const { sim, add } = makeRun()
  const saved = run()
  const copy = structuredClone(saved)
  sim.replay(saved)
  for (let i = 0; i < 40; i++) {
    for (let phase = 0; phase <= 6; phase++) assert.equal(sim.advance(phase), null)
    assert.equal(sim.abort(), false)
    add(0.35)
  }
  assert.equal(sim.snapshot().replay, true)
  assert.deepEqual(sim.snapshot().log, copy.log)
  sim.exitReplay()
  for (let phase = 0; phase <= 6; phase++) assert.equal(sim.advance(phase), null)
  add(10)
  assert.deepEqual(sim.snapshot().log, copy.log)
  assert.deepEqual(saved, copy)
})
test('a live run cannot be replaced by a review until it is aborted', () => {
  const { sim, add } = makeRun()
  sim.advance(0)
  sim.replay(run())
  assert.equal(sim.snapshot().replay, false)
  assert.equal(sim.snapshot().phase, 1)
  assert.equal(sim.abort(), true)
  sim.replay(run())
  assert.equal(sim.snapshot().replay, true)
  sim.exitReplay()
  sim.choose(0)
  assert.equal(add(20).fired, null)
})
test('event stepping skips simultaneous entries and stops at both ends', () => {
  const log = [1, 2, 2, 4].map((at) => ({ label: 'x', at }))
  assert.equal(neighbourEvent(log, 1, -1), undefined)
  assert.equal(neighbourEvent(log, 1, 1).at, 2)
  assert.equal(neighbourEvent(log, 2, 1).at, 4)
  assert.equal(neighbourEvent(log, 4, -1).at, 2)
  assert.equal(neighbourEvent(log, 4, 1), undefined)
  assert.equal(eventIndexAt(log, 0.5), -1)
  assert.equal(eventIndexAt(log, 2), 2)
})
test('a genuine run, including one after an abort, survives storage unchanged', () => {
  const { sim, add, save } = makeRun()
  sim.advance(0)
  add(4.123456789)
  sim.abort()
  sim.advance(0)
  sim.advance(1)
  sim.advance(2)
  add(trackTime + 0.1)
  sim.advance(3)
  sim.advance(4)
  add(burstDuration + 0.1)
  const saved = save('kept')
  assert.equal(saved.log[0].label, 'Run aborted · cleared')
  assert.deepEqual(parseResults(JSON.parse(JSON.stringify([saved]))), [saved])
})
test('malformed history is dropped without losing valid runs', () => {
  const log = run().log
  const bad = [
    null,
    7,
    'run',
    [],
    {},
    run(''),
    run('../x'),
    run('p', { prop: '1' }),
    run('p', { prop: 3 }),
    run('f', { fired: null }),
    run('f', { fired: -1 }),
    run('e', { elapsed: 7 }),
    run('e', { elapsed: 1e300 }),
    run('l', { log: null }),
    run('l', { log: [] }),
    run('l', { log: Array(26).fill(log[0]) }),
    run('l', { log: [null, ...log] }),
    run('l', { log: [{ label: {}, at: 0 }, ...log] }),
    run('l', { log: [{ label: 'Late', at: 5 }, ...log] }),
    run('l', { log: [...log, { label: 'After the end', at: 13 }] }),
    run('l', { log: [log[0], log[1], ...log.slice(1)] }),
    run('l', { log: log.map((e) => (e.label === 'Pulse fired' ? { ...e, at: 3 } : e)) }),
  ]
  const good = run('ok', { extra: 'dropped' })
  assert.deepEqual(parseResults([...bad, good, run('ok', { prop: 0 }), run('two')]), [run('ok'), run('two')])
  for (const value of [null, {}, 'x', 4]) assert.deepEqual(parseResults(value), [])
  assert.equal(parseResults(Array.from({ length: 50 }, (_, i) => run('r' + i))).length, 30)
})
test('unreadable or blocked storage opens an empty history', () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const use = (getItem) =>
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem } })
  try {
    for (const text of ['{', '', 'null', '{"length":3}', '[[[]]]']) {
      use(() => text)
      assert.deepEqual(loadResults(), [])
    }
    use(() => {
      throw new Error('blocked')
    })
    assert.deepEqual(loadResults(), [])
  } finally {
    if (before) Object.defineProperty(globalThis, 'localStorage', before)
    else delete globalThis.localStorage
  }
})
