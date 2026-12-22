import test from 'node:test'
import assert from 'node:assert/strict'
import { makePace } from '../src/strike/sharp.ts'

/** Plays for some seconds on a computer whose drawing time grows with the picture. Returns the scale over time. */
function play({ full, fixed = 0, cap = 60, seconds = 60, least = 0.5, noise = 0 }) {
  const pace = makePace(least)
  const log = []
  let t = 0
  let n = 0
  while (t < seconds * 1000) {
    const draw = fixed + full * pace.scale ** 2 + Math.abs(Math.sin(n++ * 1.7)) * noise
    // Screens show a finished picture at the next 60 Hz tick, or later when the browser holds back.
    const ms = Math.max(1000 / cap, Math.ceil(draw / 16.667 - 0.02) * 16.667)
    pace.frame(ms)
    t += ms
    log.push([t, pace.scale, ms])
  }
  return log
}
const end = (log) => log.at(-1)

test('a battery saver at 30 pictures a second does not blur the picture', () => {
  const log = play({ full: 10, cap: 30 })
  assert.equal(end(log)[1], 1)
  const soft = log.filter((x) => x[1] < 1).length / log.length
  assert.ok(soft < 0.05, `soft for ${(soft * 100).toFixed(1)}% of the time`)
})
test('a fast computer always keeps full sharpness', () => {
  assert.ok(play({ full: 11, noise: 3 }).every((x) => x[1] === 1))
})
test('a computer that is a little too slow gets smooth again and keeps most of the sharpness', () => {
  const log = play({ full: 22 })
  assert.ok(end(log)[2] < 17)
  assert.ok(end(log)[1] >= 0.77)
})
test('a weak computer goes down step by step, but never below the floor', () => {
  const log = play({ full: 70, fixed: 4, least: 0.5 })
  assert.ok(end(log)[1] <= 0.6)
  assert.ok(log.every((x) => x[1] >= 0.5))
})
test('when the processor is the bottleneck, blur is not used', () => {
  assert.equal(end(play({ full: 3, fixed: 30 }))[1], 1)
})
test('a computer that only just misses finds the sharpest picture that is as fast', () => {
  const log = play({ full: 32 })
  assert.ok(end(log)[2] < 17)
  assert.ok(end(log)[1] >= 0.67)
})
test('a battery saver that starts during a hard scene lets the picture recover', () => {
  const pace = makePace(0.5)
  for (let i = 0; i < 400; i++) pace.frame(pace.scale > 0.7 ? 33.3 : 16.7)
  assert.ok(pace.scale < 1)
  for (let i = 0; i < 4000; i++) pace.frame(33.3)
  assert.equal(pace.scale, 1)
})
test('only a really slow computer is called strained', () => {
  const run = (ms) => {
    const pace = makePace(0.5)
    for (let i = 0; i < 600; i++) pace.frame(ms(pace.scale))
    return pace.strained
  }
  assert.equal(
    run(() => 33.3),
    false,
  )
  assert.equal(
    run((s) => 16 + 120 * s * s),
    true,
  )
})
test('one hiccup changes nothing', () => {
  const pace = makePace(0.5)
  for (let i = 0; i < 300; i++) pace.frame(i % 50 === 0 ? 120 : 16.7)
  assert.equal(pace.scale, 1)
})
/** Frames that are nearly always in time: the work piles up until one of them comes late. */
function hitching(draw, frames = 6000) {
  const pace = makePace(0.5)
  let behind = 0,
    late = 0,
    soft = 0
  for (let i = 0; i < frames; i++) {
    behind = Math.max(0, behind + draw(pace.scale, i) - 16.67)
    const miss = behind > 16.67
    if (miss) behind -= 16.67
    pace.frame(miss ? 33.4 : 16.7)
    if (i > frames / 2) ((late += miss), (soft += pace.scale < 1))
  }
  return { late: (late / frames) * 2, soft: (soft / frames) * 2, scale: pace.scale }
}
test('a regular hitch costs one small step of sharpness', () => {
  const r = hitching((s) => 3 + 16.3 * s * s)
  assert.ok(r.late < 0.02, `${(r.late * 100).toFixed(1)}% late`)
  assert.ok(r.scale >= 0.88)
})
test('a hitch that pixels do not cause leaves the picture sharp', () => {
  const r = hitching(() => 19.5)
  assert.ok(r.soft < 0.05, `soft for ${(r.soft * 100).toFixed(1)}% of the time`)
})
