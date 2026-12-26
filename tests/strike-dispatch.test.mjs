import test from 'node:test'
import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
import { cities } from '../src/strike/metro/atlas.ts'
import { operations } from '../src/strike/operations/briefs.ts'
import {
  dispatches,
  dispatchFor,
  ticketFor,
  incidentFor,
  dailyId,
  dailyShift,
  isDaily,
  shiftId,
  readShift,
  profiles,
  conditions,
} from '../src/strike/operations/dispatch.ts'
import { logbook } from '../src/strike/operations/logbook.ts'
import { makeRules, beatName, brief, budget, isMoving } from '../src/strike/operations/rules.ts'
import { bearing, compass, lampPhase, makeWinch } from '../src/strike/operations/rescue.ts'
import { sample } from '../src/strike/operations/record.ts'
import { flightRadius, hasHarbour, makeLifeline } from '../src/strike/operations/lifeline.ts'
import { lines } from '../src/strike/script.ts'

const idle = { command: false, press: false, hold: false, select: 0 }
const clear = {
  distance: 0,
  vehicles: 0,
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
}
const difficulty = ['easy', 'normal', 'hard']

function checkPlan(op) {
  assert.equal(op.fleet === 'none', op.count === 0)
  assert.ok(op.interlude > 0 && op.interlude < op.beats.length)
  assert.ok(budget(op, 'easy') > budget(op, 'normal') && budget(op, 'normal') > budget(op, 'hard'))
  let last = 0
  for (const b of op.beats) {
    assert.ok(beatName(b)?.length > 3)
    assert.ok(brief(b)?.length > 12)
    if (isMoving(b)) {
      assert.ok(b.to > last && b.to <= 1)
      last = b.to
    }
    if ('at' in b && b.at !== 'landmark') assert.ok(b.at >= 0 && b.at <= 1)
    if (b.kind === 'signal') assert.match(b.pattern, /^[.-]{3,4}$/)
    if (b.kind === 'lifeline') {
      assert.ok(hasHarbour(op.city.id))
      assert.ok(b.count >= 2 && b.count <= 4)
    }
  }
  assert.equal(last, op.count ? 1 : 0)
}
test('a narrated Dispatch story for each Meridian city with distinct objectives', () => {
  assert.equal(new Set(dispatches.map((o) => o.city.id)).size, cities.length)
  assert.equal(
    new Set([...dispatches, ...operations].map((o) => o.id)).size,
    dispatches.length + operations.length,
  )
  assert.equal(new Set(dispatches.map((o) => o.beats.map((b) => b.kind).join('/'))).size, dispatches.length)
  for (const [i, op] of dispatches.entries()) {
    assert.equal(op.number, i + 1)
    assert.equal(ticketFor({ mode: 'dispatch', dispatch: op.id }), op)
    checkPlan(op)
    for (const [kind, words] of [
      ['intro', op.intro],
      ['turn', op.turn],
      ['win', op.ending],
    ]) {
      const id = op.id + '-' + kind
      assert.equal(lines[id].text, words)
      assert.ok(statSync(new URL('../src/strike/assets/voice/' + id + '.m4a', import.meta.url)).size > 2000, id)
    }
  }
  assert.equal(ticketFor({ mode: 'campaign', operation: operations[5].id }), operations[5])
  assert.equal(ticketFor({ mode: 'free' }), null)
})
test('the builder reuses route numbers offline across cities, assignments and weather', () => {
  for (const city of cities)
    for (const weather of conditions)
      for (const profile of Object.keys(profiles))
        for (const route of [1, 2, 44, 9999]) {
          const spec = { city: city.id, weather, profile, route }
          const id = shiftId(spec)
          assert.deepEqual(readShift(id), spec)
          const one = dispatchFor(id)
          assert.deepEqual(one, dispatchFor(id))
          assert.equal(one.city, city)
          assert.equal(one.weather, weather)
          assert.equal(one.count === 0, profile === 'rescue')
          assert.equal(
            one.beats.some((b) => b.kind === 'lifeline'),
            profile === 'rescue' && hasHarbour(city.id) && route % 2 === 0,
          )
          checkPlan(one)
        }
  for (const id of [
    undefined,
    null,
    3,
    {},
    'shift-foo-day-mixed-1',
    'shift-lumen-day-__proto__-1',
    'shift-cedar-day-rescue-0',
    'shift-delta-storm-escort-12-suffix',
    'shift-caldera-hot-mixed-4',
    'shift-lumen-night-rescue-10000',
    'shift-axis-day-mixed-4e2',
    'shift-axis-day-mixed-02',
  ]) {
    assert.equal(readShift(id), undefined)
    assert.equal(dispatchFor(id), dispatches[0])
  }
})
test('a daily ticket follows local midnight, retries keep the original day and impossible dates are ignored', () => {
  const day = dailyId(new Date(2028, 1, 29, 23, 59, 59))
  assert.equal(day, 'day-20280229')
  assert.equal(dailyId(new Date(2028, 2, 1, 0, 0, 0)), 'day-20280301')
  for (const id of [
    'day-20270229',
    'day-20270332',
    'day-20280431',
    'day-20281314',
    'day-00000000',
    'day-20270228x',
  ])
    assert.equal(isDaily(id), false)
  assert.ok(isDaily(day))
  assert.deepEqual(dispatchFor(day).beats, dispatchFor(shiftId(dailyShift(day))).beats)
  assert.equal(dispatchFor(day).id, day)
  assert.notEqual(dispatchFor(day).seed, dispatchFor('day-20280301').seed)
})
test('Dispatch grades, Meridian progress and short-lived custom records survive reload independently', () => {
  const disk = new Map()
  const storage = { getItem: (k) => disk.get(k), setItem: (k, v) => disk.set(k, v) }
  const one = logbook(storage, true),
    two = logbook(storage)
  const full = { rating: 'S', score: 8000, difficulty: 'normal' }
  const grade = { rating: 'A', score: 14000, difficulty: 'hard' }
  two.complete(operations[4], grade)
  one.complete(dispatches[1], full)
  one.complete(dispatches[1], grade)
  for (let n = 1; n <= 80; n++) one.complete(dispatchFor('shift-caldera-day-rescue-' + n), grade)
  one.complete(dispatchFor('day-20281224'), full)
  const left = logbook(storage, true).data,
    right = logbook(storage).data
  assert.equal(right.focus, operations[5].id)
  assert.equal(left.focus, dispatches[2].id)
  assert.deepEqual(right.best, { [operations[4].id]: grade })
  assert.deepEqual(left.best[dispatches[1].id], full)
  assert.deepEqual(left.best['day-20281224'], full)
  assert.equal(Object.keys(left.best).length, 65)
  assert.equal(left.best['shift-caldera-day-rescue-1'], undefined)
  const broken = logbook(
    {
      getItem: () => '{',
      setItem: () => {
        throw new Error('full')
      },
    },
    true,
  )
  broken.complete(dispatches[0], full)
  assert.equal(broken.data.focus, dispatches[1].id)
})
test('Free Play offers optional calls for local terrain and leaves no cargo or clock behind', () => {
  for (const city of cities) {
    const run = makeRules({ ...dispatches[0], city }, 'normal', 0)
    const n = hasHarbour(city.id) ? 7 : 6
    const names = new Set()
    for (let i = 0; i < n; i++) {
      const job = incidentFor(city.seed, i, city.id)
      names.add(job.name)
      run.call(job.beats)
      assert.ok(run.state.onCall)
      assert.equal(run.current(), job.beats[0])
      if (run.current().kind === 'lifeline') assert.ok(hasHarbour(city.id))
      run.advance(0.1, clear, idle)
      assert.equal(run.state.time, 0.1)
      run.call(null)
      assert.equal(run.state.lifeline, null)
      assert.equal(run.state.winch, null)
      assert.equal(run.state.time, 0)
      assert.equal(run.state.onCall, false)
      assert.equal(run.state.outcome, 'active')
      assert.equal(run.state.rescued, 0)
    }
    assert.equal(names.size, n)
  }
})
test('radio bearings point north-up and short and long pulses repeat with a quiet gap', () => {
  assert.deepEqual(
    [
      [0, -1],
      [1, -1],
      [1, 0],
      [1, 1],
      [0, 1],
      [-1, 1],
      [-1, 0],
      [-1, -1],
    ].map(([x, z]) => compass(x, z)),
    ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
  )
  assert.ok(bearing(5, 3).strength > bearing(30, 45).strength)
  assert.equal(bearing(0, 0).strength, 1)
  assert.equal(lampPhase('..-', 0.12), 0)
  assert.equal(lampPhase('..-', 0.28), -1)
  assert.equal(lampPhase('..-', 0.47), 1)
  assert.equal(lampPhase('..-', 1.3), 2)
  assert.equal(lampPhase('..-', 3.5), -1)
  assert.equal(lampPhase('..-', 4.1), 0)
})
test('moving off a lamp clears partial reads and confirming a decoy costs time', () => {
  const run = makeRules(dispatches[0], 'normal', 0)
  const input = { ...idle, hold: true }
  run.advance(1.8, { ...clear, pin: 'A' }, input)
  run.advance(0.6, { ...clear, pin: 'B' }, input)
  assert.ok(run.state.hold < 1)
  const left = run.state.left
  assert.equal(run.advance(1.6, { ...clear, pin: 'B', correct: false }, input), 'wrong')
  assert.ok(left - run.state.left >= 7.5)
  assert.equal(run.state.index, 0)
  assert.equal(run.advance(2.2, { ...clear, pin: 'A' }, input), 'next')
  assert.ok(run.state.winch)
})
function steerWinch(w) {
  const axis = (x, v) => (Math.abs(x + 0.34 * v) > 0.42 ? -Math.sign(x + 0.34 * v) : 0)
  return { x: axis(w.x, w.vx), z: axis(w.z, w.vz), fine: w.offset < 3.2, lower: true }
}
test('the winch brakes short of a missed pad and can land even in hard crosswinds', () => {
  const held = makeWinch(12, 0, 'normal')
  for (let i = 0; i < 7 * 60; i++) held.update(1 / 60, { x: 0, z: 0, lower: true })
  assert.equal(held.state.planted, false)
  assert.ok(held.state.height >= 6.9)
  for (const level of difficulty)
    for (const hz of [20, 30, 60, 120])
      for (const [seed, wind] of [
        [9, 1.2],
        [633, 3.8],
        [765, 5.6],
      ]) {
        const r = makeWinch(seed, wind, level)
        for (let n = 0; n < hz * 18 && !r.state.planted; n++) r.update(1 / hz, steerWinch(r.state))
        assert.ok(r.state.planted, `${level} ${hz} ${wind} ${r.state.offset}`)
        assert.equal(r.state.height, 0)
        assert.ok(r.state.offset <= r.state.radius)
      }
})
test('sling motion is independent of display refresh', () => {
  const step = (hz) => {
    const w = makeWinch(154, 4, 'hard')
    for (let i = 0; i < hz * 4; i++)
      w.update(1 / hz, { x: i < hz ? 1 : 0, z: i >= hz * 2 ? -1 : 0, lower: true })
    return w.state
  }
  assert.deepEqual(step(20), step(120))
})
test('a package continues to the indicated splash after the aircraft banks, then the rack recovers', () => {
  const r = makeLifeline(17, 3, 4, 'normal'),
    s = r.state
  for (let i = 0; i < 30; i++) r.update(1 / 30, { x: 1, z: 0 })
  const x = s.aimX,
    z = s.aimZ
  assert.equal(r.update(1 / 30, { x: -1, z: 0, release: true }), 'released')
  while (s.pack.active) r.update(1 / 30, { x: -1, z: -1, release: true })
  assert.ok(Math.hypot(s.pack.x - x, s.pack.z - z) < 0.001)
  assert.equal(s.attempts, 1)
  assert.equal(s.pack.hit, -1)
  assert.equal(s.ready, false)
  for (let i = 0; i < 1200; i++) r.update(1 / 30, { x: -1, z: 0 })
  assert.ok(s.ready && s.edge && Math.hypot(s.x, s.z) <= flightRadius + 0.001)
  for (const p of s.people) assert.ok(Math.hypot(p.x, p.z) < flightRadius)
})
function fly(s) {
  const p = s.people[s.selected],
    dx = p.x - s.x - s.windX * 0.95,
    dz = p.z - s.z - s.windZ * 0.95
  const axis = (x, v) => (Math.abs(x - 0.19 * v) > 0.55 ? Math.sign(x - 0.19 * v) : 0)
  return {
    x: axis(dx, s.vx),
    z: axis(dz, s.vz),
    fine: Math.hypot(dx, dz) < 9,
    release: s.ready && Math.hypot(p.x - s.aimX, p.z - s.aimZ) < s.radius * 0.45,
  }
}
test('swimmers can be saved in any order, repeated hits never earn credit and a miss can be recovered', () => {
  for (const level of difficulty)
    for (const hz of [20, 60]) {
      const op = {
        ...dispatches[1],
        beats: [{ kind: 'lifeline', wind: 5.8, count: 4, at: 0.23, label: 'Swimmers' }],
      }
      const r = makeRules(op, level, 0)
      const s = r.state.lifeline.state
      const command = (sea) => r.advance(1 / hz, clear, { ...idle, sea })
      command({ x: 0, z: 0, cycle: true, release: true })
      assert.equal(s.selected, 1)
      while (s.pack.active) command({ x: 0, z: 0 })
      assert.equal(r.state.misses, 1)
      for (let i = 0; i < 100 * hz && r.state.outcome === 'active'; i++) {
        if (s.pack.active || s.saved === 4) command({ x: 0, z: 0 })
        else command(fly(s))
      }
      assert.equal(s.saved, 4, level + ' ' + hz)
      assert.equal(r.state.outcome, 'won')
      assert.equal(r.state.rescued, 4)
      assert.equal(r.state.misses, 1)
      assert.ok(r.result(0, 0).rows.some((row) => row.label === 'Swimmers secured' && row.points === 1440))
    }
})
test('replay scrub interpolates existing subjects and does not blend two different vehicles', () => {
  const a = { id: 'a', kind: 'convoy', x: 10, z: 2 },
    b = { ...a, id: 'b' },
    c = { ...a, id: 'c' }
  const frames = [
    { t: 1, zoom: 2, points: [a, b] },
    { t: 3, zoom: 6, points: [{ ...a, x: 14, z: 10 }, c] },
  ]
  assert.equal(sample({ frames }, 0), frames[0])
  assert.deepEqual(sample({ frames }, 2), { t: 2, zoom: 4, points: [{ ...a, x: 12, z: 6 }, b] })
  assert.equal(sample({ frames }, 5), frames[1])
})
