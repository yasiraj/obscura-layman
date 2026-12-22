import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { makeClock, makeFollower, makeHand, makeHeld, sway } from '../src/strike/steady.ts'

const uneven = [1 / 60, 1 / 30, 1 / 60, 1 / 60, 1 / 20, 1 / 45]

test('the clock evens out frame times and loses none', () => {
  const c = makeClock()
  let given = 0,
    taken = 0
  const steps = []
  for (let i = 0; i < 600; i++) {
    const ms = i % 2 ? 33.4 : 16.7
    given += ms / 1000
    const dt = c.tick(ms)
    taken += dt
    if (i > 10) steps.push(dt)
  }
  assert.ok(Math.max(...steps) - Math.min(...steps) < 1e-6, 'steps still alternate')
  assert.ok(Math.abs(given - taken) < 0.1, `${given} in, ${taken} out`)
  assert.ok(c.tick(9000) <= 0.05, 'a pause must not become one long step')
  c.reset()
  assert.ok(Math.abs(c.tick(16) - 0.016) < 1e-9)
})
test('the hand pays out all mouse travel, whatever the frame rate', () => {
  for (const frames of [[1 / 60], [1 / 30], uneven]) {
    const h = makeHand()
    let x = 0,
      y = 0
    for (let i = 0; i < 90; i++) {
      const m = h.take(i < 12 ? 40 : 0, i < 12 ? -7 : 0, frames[i % frames.length])
      x += m.x
      y += m.y
    }
    assert.ok(Math.abs(x - 480) < 1e-6 && Math.abs(y + 84) < 1e-6, `${x} ${y}`)
    assert.equal(h.take(0, 0, 1 / 60).x, 0, 'the hand never comes to rest')
  }
})
test('the camera catches up softly and does not trail an even mover', () => {
  for (const frames of [[1 / 60], [1 / 30], uneven]) {
    const at = new T.Vector3(-30, 0, 0),
      goal = new T.Vector3(),
      f = makeFollower(at)
    let t = 0,
      was = at.clone(),
      speed = 0,
      jump = 0
    for (let i = 0; i < 240; i++) {
      const dt = frames[i % frames.length]
      t += dt
      f.update(goal.set(14 * t, 1, -5 * t), dt)
      const now = at.distanceTo(was) / dt
      if (i > 60) jump = Math.max(jump, Math.abs(now - speed))
      speed = now
      was.copy(at)
    }
    assert.ok(at.distanceTo(goal) < 0.01, 'trails by ' + at.distanceTo(goal))
    assert.ok(jump < 0.4, 'speed jumps by ' + jump)
  }
})
test('shake is smooth at 30 pictures a second and stays in range', () => {
  let step = 0
  for (let t = 0; t < 20; t += 1 / 30) {
    assert.ok(Math.abs(sway(t, 2)) <= 1)
    step += Math.abs(sway(t + 1 / 30, 2) - sway(t, 2)) / 600
  }
  assert.ok(step < 0.6, 'mean step ' + step)
})
test('a held value ignores small changes and always covers the wanted one', () => {
  const hold = makeHeld(),
    seen = new Set()
  for (let i = 0; i < 400; i++) {
    const want = 100 + Math.sin(i * 0.2) * 5
    const got = hold(want)
    assert.ok(got >= want)
    seen.add(got)
  }
  assert.ok(seen.size <= 2, seen.size + ' sizes')
  assert.ok(hold(20) < 25 && hold(300) >= 300)
})
