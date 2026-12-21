import test from 'node:test'
import assert from 'node:assert/strict'
import { Playhead } from '../src/playhead.ts'
import { entities, byId } from '../src/data.ts'
import { duration, initialTime, position, distance } from '../src/geo.ts'
import { frame, eastSouthToLocal, localToEastSouth, metres, toKnots } from '../src/imagery/simulation.ts'
import { Exercise, burstDuration, rangeActor, trackTime } from '../src/range/exercise.ts'
import { gunzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
const near = (v, w, tol = 0.000001) => assert.ok(Math.abs(v - w) < tol, v + ' vs ' + w)
test('simulation clock uses the same fractional time on pause, speed changes, resume and live', () => {
  let wall = 500
  const c = new Playhead(() => wall)
  wall += 9270
  near(c.sample(), initialTime + 9.27)
  near(c.pause(), initialTime + 9.27)
  wall += 1400
  near(c.sample(), initialTime + 9.27)
  c.change(5)
  c.play()
  wall += 937
  near(c.sample(), initialTime + 9.27 + 4.685)
  c.change(1)
  wall += 1274
  near(c.sample(), initialTime + 9.27 + 4.685 + 1.274)
  near(c.seek(Math.PI), Math.PI)
  wall += 8544
  near(c.sample(), Math.PI)
  near(c.goLive(), initialTime + (wall - 500) / 1000)
  wall += duration * 1000
  near(c.sample(), duration)
  near(c.goLive(), initialTime)
})
test('all ship dimensions and camera positions are consistent with map tracks', () => {
  for (const e of entities.filter((e) => e.kind === 'vessel')) {
    for (const t of [0, 5150, initialTime - 0.1, initialTime + 14.02, duration]) {
      const f = frame(e, t),
        p = position(e, t)
      near(distance(f.point, p.point), 0)
      near(f.speed * toKnots, p.speed)
      near(distance(f.drone.point, p.point) * metres, f.drone.radius)
      near(f.size.length, parseFloat(e.properties.Length))
      near(f.size.beam, parseFloat(e.properties.Beam))
      const [x, z] = eastSouthToLocal(...localToEastSouth(16, -138, f.course), f.course)
      near(x, 16)
      near(z, -138)
      assert.ok(f.drone.y > f.size.deck && f.orbital.y > 400000)
    }
  }
})
test('vessel tracks only cross water on the embedded fictional coastline', () => {
  const mask = gunzipSync(readFileSync(new URL('../work/terrain/ocean-mask.bin.gz', import.meta.url)))
  assert.equal(mask.length, (4480 * 3480) / 8)
  for (const e of entities.filter((e) => e.kind === 'vessel')) {
    for (let i = 1; i < e.track.length; i++) {
      const a = e.track[i - 1],
        b = e.track[i]
      const n = Math.ceil(distance(a, b) * 5)
      for (let j = 0; j <= n; j++) {
        const x = Math.floor(2 * (a[0] + ((b[0] - a[0]) * j) / n))
        const y = Math.floor(2 * (a[1] + ((b[1] - a[1]) * j) / n))
        const offset = y * 4480 + x
        assert.ok(mask[offset >> 3] & (128 >> (offset % 8)), e.name + ' at grid ' + x + ',' + y)
      }
    }
  }
})
test('uncrewed practice markers are separate from the registry and other datasets', () => {
  for (const p of [0, 1, 2]) {
    const actor = rangeActor(p)
    assert.ok(!byId.has(actor.id))
    assert.equal(actor.id, 'R-0' + (p + 1))
    const f = frame(actor, initialTime + 18)
    assert.ok(f.drone.radius > 0 && Number.isFinite(f.course))
  }
  const ex = new Exercise()
  ex.choose('VES-001')
  assert.equal(ex.snapshot().prop, 0)
})
function makeRun() {
  let now = 0
  const sim = new Exercise(() => now)
  const add = (dt) => {
    now += dt
    return sim.tick()
  }
  const ready = () => {
    sim.advance(0)
    sim.advance(1)
    sim.advance(2)
    add(trackTime + 0.01)
    assert.equal(sim.snapshot().phase, 3)
    sim.advance(3)
    assert.equal(sim.snapshot().phase, 4)
  }
  return { sim, add, ready }
}
test('simulator blocks skipped stages, duplicate presses and events after an abort', () => {
  const { sim, add, ready } = makeRun()
  sim.advance(4)
  assert.equal(sim.snapshot().fired, null)
  sim.advance(0)
  sim.advance(1)
  sim.advance(2)
  sim.advance(3)
  sim.advance(4)
  assert.equal(sim.snapshot().phase, 2)
  assert.equal(sim.snapshot().fired, null)
  assert.equal(sim.abort(), true)
  assert.equal(add(25).phase, 0)
  ready()
  sim.advance(4)
  sim.advance(4)
  assert.equal(sim.snapshot().log.filter((r) => r.label === 'Pulse fired').length, 1)
  add(0.3)
  assert.equal(sim.abort(), true)
  const later = add(10)
  assert.equal(later.hit, false)
  assert.equal(later.fired, null)
  assert.equal(later.phase, 0)
})
test('scrubbing, replay and saving work without repeating the simulation action', () => {
  const { sim, add, ready } = makeRun()
  sim.choose(2)
  ready()
  sim.advance(4)
  const before = add(burstDuration - 0.25)
  assert.equal(before.inFlight, true)
  assert.equal(sim.advance(5), null)
  sim.toggle()
  near(add(42).t, before.t)
  sim.toggle()
  assert.equal(add(0.5).hit, true)
  assert.equal(sim.abort(), false)
  const at = sim.snapshot().t
  sim.replay()
  assert.equal(sim.snapshot().replay, true)
  sim.scrub(before.fired + 0.1)
  assert.equal(sim.snapshot().hit, false)
  assert.equal(sim.advance(5), null)
  sim.exitReplay()
  near(sim.snapshot().t, at)
  const saved = sim.advance(5)
  assert.equal(saved.id, sim.snapshot().savedId)
  assert.equal(saved.prop, 2)
  assert.equal(sim.advance(5), null)
  assert.equal(saved.log.filter((l) => l.label === 'Marker activated').length, 1)
  sim.choose(0)
  sim.replay(saved)
  assert.equal(sim.snapshot().prop, 2)
  sim.scrub(1000)
  assert.equal(sim.snapshot().hit, true)
  sim.exitReplay()
  assert.equal(sim.snapshot().done, true)
  assert.deepEqual(sim.snapshot().log, saved.log)
})
