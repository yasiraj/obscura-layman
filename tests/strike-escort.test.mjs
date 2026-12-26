import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { makeEscortRig, makeEscortView } from '../src/strike/operations/escortCamera.ts'

const car = () => ({ position: new T.Vector3(), half: new T.Vector3(1.1, 1, 2.4), heading: 0, kind: 'vehicle' })
/** Heading 0 drives towards -z; the camera trails towards +z. */
const open = () => 0

/** Drives the car along `route` and returns the camera's place relative to the car, frame by frame. */
function ride(surface, route, seconds, fps) {
  const rig = makeEscortRig(surface),
    subject = car(),
    out = []
  for (let i = 0; i <= Math.round(seconds * fps); i++) {
    route(i / fps, subject)
    rig.update(subject, 1 / fps, i === 0)
    out.push({
      at: rig.position.clone(),
      rel: rig.position.clone().sub(subject.position),
      focus: rig.focus.clone(),
    })
  }
  return out
}
/** The largest change of speed of the camera against the car, in metres per second per second. */
const harshest = (run, fps) =>
  Math.max(
    ...run.slice(2).map(
      (f, i) =>
        f.rel
          .clone()
          .addScaledVector(run[i + 1].rel, -2)
          .add(run[i].rel)
          .length() *
        fps *
        fps,
    ),
  )
const straight = (speed) => (t, s) => s.position.set(0, 0, -speed * t)
/** Straight, then a quarter turn of 9 m radius to the east at 8 m/s. */
const corner = (t, s) => {
  const speed = 8,
    radius = 9,
    start = 2,
    turn = Math.min(Math.max(0, t - start) * (speed / radius), Math.PI / 2),
    past = Math.max(0, t - start - (Math.PI / 2) * (radius / speed))
  s.heading = turn
  s.position.set(
    radius * (1 - Math.cos(turn)) + past * speed,
    0,
    -speed * Math.min(t, start) - radius * Math.sin(turn),
  )
}
/** A tall block beside the road, right where the boom swings out. */
const block = (x, z) => (x > 1.5 && x < 20 && z < -20 && z > -45 ? 30 : 0)

test('speed does not change where the camera rides', () => {
  const slow = ride(open, straight(2), 4, 60).at(-1).rel,
    fast = ride(open, straight(25), 4, 60).at(-1).rel
  assert.ok(slow.distanceTo(fast) < 1e-6, `${slow.toArray()} against ${fast.toArray()}`)
  assert.ok(slow.z > 8 && slow.y > 3, 'behind and above')
})

test('past a building edge the boom draws in smoothly and stays outside', () => {
  for (const fps of [30, 60]) {
    const run = ride(block, straight(8), 9, fps)
    for (const f of run) assert.ok(block(f.at.x, f.at.z) <= f.at.y, 'inside a wall')
    const least = Math.min(...run.map((f) => f.rel.z))
    assert.ok(least < 8, 'the block should shorten the boom')
    assert.ok(harshest(run, fps) < 150, `${harshest(run, fps)} at ${fps} fps`)
  }
})

test('round a corner the camera swings without a jolt, the same at 30 and 60 frames', () => {
  const a = ride(open, corner, 6, 30),
    b = ride(open, corner, 6, 60)
  assert.ok(harshest(a, 30) < 120 && harshest(b, 60) < 120, `${harshest(a, 30)}, ${harshest(b, 60)}`)
  const apart = Math.max(...a.map((f, i) => f.at.distanceTo(b[i * 2].at)))
  assert.ok(apart < 0.6, `${apart} m apart`)
  // Still behind the car once it has straightened out.
  assert.ok(a.at(-1).rel.x < -8, 'trails an eastbound car from the west')
})

test('a new rear vehicle nearby is reached by moving, a distant one by a cut', () => {
  const rig = makeEscortRig(open),
    first = car(),
    near = car(),
    far = car()
  near.position.set(0, 0, -14)
  far.position.set(0, 0, -300)
  rig.update(first, 1 / 60, true)
  const from = rig.position.clone()
  rig.update(near, 1 / 60)
  assert.ok(rig.position.distanceTo(from) < 0.2, 'no jump on the first frame')
  let last = rig.position.clone(),
    step = 0
  for (let i = 0; i < 120; i++) {
    rig.update(near, 1 / 60)
    step = Math.max(step, rig.position.distanceTo(last))
    last = rig.position.clone()
  }
  assert.ok(step < 1, `${step} m in one frame`)
  assert.ok(Math.abs(rig.position.z - (from.z - 14)) < 0.05, 'arrived behind the new car')
  rig.update(far, 1 / 60)
  assert.ok(rig.position.z < -285, 'cuts to a far car')
})

test('the rear street remains visible to people and traffic while the overhead camera looks away', () => {
  const camera = new T.PerspectiveCamera(48, 16 / 9, 0.35, 430)
  const view = makeEscortView(camera)
  camera.position.set(870, 5, -1000)
  camera.lookAt(870, 1, -1010)
  view.update()
  assert.ok(view.visible(888, 1, -1040, 2))
  assert.ok(!view.visible(870, 1, -960, 2))
  assert.ok(!view.visible(870, 1, -1280, 2))
  camera.lookAt(870, 1, -990)
  view.update()
  assert.ok(!view.visible(888, 1, -1040, 2))
  assert.ok(view.visible(870, 1, -960, 2))
})
