// The canyon of Operation Long Shadow must be fair to beginners: slow to react, wobbly, aiming at the marker.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { valleyPlan } from '../src/strike/valley/plan.ts'
import { chase, fly, groundAhead, keepToRoute, makeAircraft } from '../src/strike/flight.ts'

const { land, approach } = valleyPlan()
/** The same steering as sortie.ts, without pictures. */
function flight(easy, seed, wobble, lag) {
  const jet = makeAircraft(new T.Vector3(approach[0].x + 40, 150, 13600), 0.04, 235)
  const stick = { roll: 0, pitch: 0, yaw: 0, throttle: 0, boost: false, brake: false }
  const p = jet.position
  const wish = []
  let above = 0
  let n = 0
  for (let i = 0; i < 2100 && p.z > 2100; i++) {
    const t = i / 30
    const next = approach.find((q) => q.z < p.z - 700)
    wish.push([
      Math.atan2(next.x - p.x, p.z - next.z) + Math.sin(t * 0.9 + seed) * wobble,
      Math.atan2(105 - p.y, 1300) + Math.sin(t * 0.5 + seed * 2) * 0.05,
    ])
    const [yaw, pitch] = wish[Math.max(0, i - Math.round(lag * 30))]
    const aim = new T.Vector3(
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.cos(yaw) * Math.cos(pitch),
    )
    keepToRoute(jet, aim, approach, easy ? 0.75 : 0.45)
    const floor = groundAhead(land.height, p, jet.velocity, aim) + (easy ? 26 : 13)
    chase(jet, p.clone().addScaledVector(aim, 2600), floor, stick, true)
    fly(jet, stick, 1 / 30)
    if (p.y < Math.max(0.8, land.height(p.x, p.z) + 1.4)) return { crashed: true }
    n++
    above += p.y > 260 ? 1 : 0
  }
  return { crashed: false, above: above / n, through: p.z <= 2100 }
}
const many = (easy, wobble, lag) => Array.from({ length: 24 }, (_, i) => flight(easy, i * 0.7, wobble, lag))

test('a careful pilot gets through the canyon below the rim', () => {
  for (const f of [...many(true, 0.03, 0.2), ...many(false, 0.03, 0.2)]) {
    assert.ok(!f.crashed && f.through)
    assert.ok(f.above < 0.05)
  }
})
test('a clumsy beginner on Easy never crashes and mostly stays below the rim', () => {
  const all = [...many(true, 0.13, 0.4), ...many(true, 0.22, 0.55)]
  assert.equal(all.filter((f) => f.crashed || !f.through).length, 0)
  assert.ok(all.reduce((a, f) => a + f.above, 0) / all.length < 0.12)
})
test('on Normal the canyon is a risk, not a wall', () => {
  const crashes = many(false, 0.13, 0.4).filter((f) => f.crashed).length
  assert.ok(crashes <= 4, `${crashes} of 24 crashed`)
})
