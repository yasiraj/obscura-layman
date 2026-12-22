import test from 'node:test'
import assert from 'node:assert/strict'
import { makeTownsfolk } from '../src/strike/townsfolk.ts'
import { random } from '../src/strike/util.ts'

const speeds = { walk: 1.1, run: 5.6, limp: 3.3 }
const stride = (_, clip) => speeds[clip] ?? 0
const kerb = (x) => (Math.floor(x / 7) % 2 ? 2.15 : 2)
const n = 6,
  nodes = [],
  links = []
for (let z = 0; z < n; z++)
  for (let x = 0; x < n; x++) {
    nodes.push({ x: x * 25, z: z * 25 })
    const i = z * n + x
    const near = []
    if (x) near.push(i - 1)
    if (x < n - 1) near.push(i + 1)
    if (z) near.push(i - n)
    if (z < n - 1) near.push(i + n)
    links.push(near)
  }
/** Houses fill the blocks, 1.5 m from the paths. */
const house = (x, z) => {
  const a = ((x % 25) + 25) % 25,
    b = ((z % 25) + 25) % 25
  return a > 1.5 && a < 23.5 && b > 1.5 && b < 23.5
}
const uneven = (seed = 1) => {
  const rnd = random(seed)
  return () => (rnd() < 0.04 ? 0.05 : 1 / 100 + rnd() * (1 / 30 - 1 / 100))
}
const town = (closed = house, seed = 7) => makeTownsfolk({ nodes, links }, stride, seed, closed)
const crowd = (folk, count = 90) => {
  for (let i = 0; i < count; i++) folk.add('civilian', 'stroll', 0)
  return folk
}
/** Walk everyone for a while and note the worst of every movement. */
function watch(folk, seconds, step = uneven(), height = kerb, closed = house) {
  const worst = { push: 0, turn: 0, aside: 0, rise: 0, entered: 0 }
  let before = [],
    old = 0
  for (let t = 0; t < seconds;) {
    const dt = step()
    folk.advance(dt, height)
    t += dt
    before = folk.people.map((p, i) => {
      const b = before[i],
        now = { x: p.x, y: p.y, z: p.z, h: p.heading, in: closed(p.x, p.z) }
      if (!b) return now
      now.vx = (p.x - b.x) / dt
      now.vz = (p.z - b.z) / dt
      const h = (p.heading + b.h) / 2
      worst.turn = Math.max(worst.turn, Math.abs(p.heading - b.h) / dt)
      worst.aside = Math.max(worst.aside, Math.abs(now.vx * Math.cos(h) - now.vz * Math.sin(h)))
      worst.aside = Math.max(worst.aside, -(now.vx * Math.sin(h) + now.vz * Math.cos(h)))
      worst.rise = Math.max(worst.rise, Math.abs(p.y - b.y) / dt)
      if (b.vx !== undefined)
        worst.push = Math.max(worst.push, Math.hypot(now.vx - b.vx, now.vz - b.vz) / ((dt + old) / 2))
      if (now.in && !b.in) worst.entered++
      return now
    })
    old = dt
  }
  return worst
}

test('walkers speed up, turn and climb kerbs gradually and face where they go', () => {
  const w = watch(crowd(town()), 60)
  assert.ok(w.push < 4, 'acceleration ' + w.push)
  assert.ok(w.turn < 2.75, 'turn rate ' + w.turn)
  assert.ok(w.aside < 0.25, 'sideways ' + w.aside)
  assert.ok(w.rise < 1.7, 'climb ' + w.rise)
  assert.equal(w.entered, 0)
})
test('people who run stay out of walls and get away', () => {
  const folk = crowd(town())
  watch(folk, 5)
  const before = folk.count(62, 62, 45)
  folk.scare(62, 62, 200)
  const w = watch(folk, 14)
  assert.ok(w.push < 11, 'acceleration ' + w.push)
  assert.ok(w.turn < 4.05, 'turn rate ' + w.turn)
  assert.ok(w.aside < 0.25, 'sideways ' + w.aside)
  assert.equal(w.entered, 0)
  assert.ok(folk.count(62, 62, 45) < before * 0.5, `${before} -> ${folk.count(62, 62, 45)}`)
})
test('standing people do not move, even when others walk through the group', () => {
  const folk = town(() => false)
  const group = [0, 1, 2].map((k) =>
    folk.add('civilian', 'chat', 0, { x: 25 + Math.sin(k * 2.1) * 0.75, z: 25 + Math.cos(k * 2.1) * 0.75 }),
  )
  group.forEach((p, k) => (p.heading = k * 2.1 + Math.PI))
  const start = group.map((p) => [p.x, p.z, p.heading])
  crowd(folk, 60)
  watch(folk, 60)
  assert.deepEqual(
    group.map((p) => [p.x, p.z, p.heading]),
    start,
  )
})
test('two people who meet pass each other with room, and nobody gets stuck', () => {
  const folk = makeTownsfolk(
    {
      nodes: [
        { x: 0, z: 0 },
        { x: 0, z: 24 },
      ],
      links: [[1], [0]],
    },
    stride,
  )
  const a = folk.add('network', 'loader', 0, undefined, [0, 1]),
    b = folk.add('network', 'loader', 0, undefined, [1, 0])
  let near = Infinity
  for (let i = 0; i < 60 * 40 && !(a.wait > 0 && b.wait > 0); i++) {
    folk.advance(1 / 60, () => 2)
    near = Math.min(near, Math.hypot(a.x - b.x, a.z - b.z))
  }
  assert.ok(near > 0.45, 'distance ' + near)
  assert.ok(a.wait > 0 && b.wait > 0, 'both arrive')
})
test('a crowd rarely overlaps', () => {
  const folk = crowd(town(), 120)
  watch(folk, 20)
  let close = 0,
    pairs = 0
  for (let k = 0; k < 160; k++) {
    for (let i = 0; i < 8; i++) folk.advance(1 / 30, kerb)
    for (const a of folk.people)
      for (const b of folk.people)
        if (a.id < b.id) {
          const d = Math.hypot(a.x - b.x, a.z - b.z)
          if (d < 1.5) pairs++
          if (d < 0.35) close++
        }
  }
  assert.ok(pairs > 100 && close / pairs < 0.05, `${close} of ${pairs}`)
})
test('a route is walked end to end at the usual pace', () => {
  const folk = town()
  const p = folk.add('network', 'courier', 0, undefined, folk.route(0, 35))
  const length = 250,
    usual = length / (speeds.walk * p.scale * p.pace)
  const step = uneven(4),
    ends = []
  let wait = 0
  for (let t = 0; t < usual * 2.3;) {
    const dt = step()
    folk.advance(dt, kerb)
    t += dt
    if (p.wait > 8.5 && wait <= 8.5) ends.push([t, p.x, p.z])
    wait = p.wait
  }
  assert.equal(ends.length, 2)
  assert.ok(Math.abs(ends[0][0] / usual - 1) < 0.05, `${ends[0][0]} against ${usual}`)
  assert.ok(Math.hypot(ends[0][1] - 125, ends[0][2] - 125) < 1.3)
  assert.ok(Math.hypot(ends[1][1], ends[1][2]) < 1.3)
})
test('someone driven off a route finds the way back along the paths', () => {
  const folk = town()
  const p = folk.add('network', 'courier', 0, undefined, folk.route(0, 5))
  watch(folk, 20)
  folk.scare(p.x, p.z, 5, 10)
  let reached = false,
    entered = 0
  for (let i = 0; i < 30 * 300 && !reached; i++) {
    folk.advance(1 / 30, kerb)
    if (house(p.x, p.z)) entered++
    reached = p.mood === 'calm' && p.wait > 0
  }
  assert.ok(reached, 'reached the end')
  assert.equal(entered, 0)
})
test('the frame rate does not change the path, and no time means no change', () => {
  const at = (step) => {
    const folk = crowd(town())
    let t = 0
    while (t < 30 - 1e-6) {
      const dt = Math.min(step(), 30 - t)
      folk.advance(dt, kerb)
      t += dt
      if (t < 12 && t + 0.05 >= 12) {
        const rest = 12 - t
        folk.advance(rest, kerb)
        t += rest
        folk.scare(62, 62, 60)
      }
    }
    return folk
  }
  const a = at(() => 1 / 60)
  for (const b of [at(() => 1 / 30), at(uneven(9))])
    a.people.forEach((p, i) => {
      const o = b.people[i]
      assert.ok(Math.hypot(p.x - o.x, p.z - o.z) < 0.02, `person ${i}: ${Math.hypot(p.x - o.x, p.z - o.z)}`)
    })
  const before = JSON.stringify(a.people)
  for (let i = 0; i < 5; i++) a.advance(0, kerb)
  assert.equal(JSON.stringify(a.people), before)
})
test('steps follow the distance walked and clips fade into each other', () => {
  const folk = crowd(town(), 40)
  folk.advance(1 / 60, kerb)
  let last = folk.people.map((p) => ({ ...p })),
    fades = 0
  for (let i = 0; i < 60 * 40; i++) {
    folk.advance(1 / 60, kerb)
    folk.people.forEach((p, k) => {
      const o = last[k]
      if (p.shown !== o.shown) {
        fades++
        assert.ok(p.mix > 0.85 && p.old === o.shown, 'a new clip starts as a fade')
        assert.ok(Math.abs(p.oldAt - o.at) < 0.05, 'the old clip carries on')
      } else {
        assert.ok(p.mix <= o.mix + 1e-9)
        if (p.shown === 'walk' && Math.abs(p.heading - o.heading) < 1e-5) {
          const steps = (p.at - o.at) * speeds.walk * p.scale
          assert.ok(Math.abs(steps - Math.hypot(p.x - o.x, p.z - o.z)) < 0.004, 'feet slide ' + steps)
        }
      }
    })
    last = folk.people.map((p) => ({ ...p }))
  }
  assert.ok(fades > 20)
})
test('people stop at a cordon without shaking', () => {
  let on = false
  const closed = (x, z) => house(x, z) || (on && Math.hypot(x - 62, z - 62) < 30)
  const folk = crowd(town(closed))
  const p = folk.add('network', 'courier', 0, undefined, folk.route(30, 5))
  watch(folk, 5, uneven(), kerb, closed)
  on = true
  const w = watch(folk, 60, uneven(), kerb, closed)
  assert.equal(w.entered, 0)
  assert.ok(w.push < 5 && w.turn < 2.75 && w.aside < 0.25, JSON.stringify(w))
  assert.equal(p.mood, 'calm')
})
test('nobody walks or is thrown from land into the water', () => {
  const shore = (x) => (x < -1.2 ? -3 : 2)
  const folk = crowd(town(() => false))
  watch(folk, 4, uneven(), shore)
  for (let k = 0; k < 20; k++) {
    folk.hurt(4, k * 6, 6, 9)
    folk.scare(4, k * 6, 40, 3)
    watch(folk, 1, uneven(), shore)
  }
  for (const p of folk.people) assert.ok(shore(p.x) > 1, `${p.x} ${p.z}`)
})
test('a blast staggers the living and slides the dead a short way, then all is still', () => {
  const folk = town(() => false)
  const dead = folk.add('network', 'guard', 0, { x: 52, z: 50 }),
    hurt = folk.add('civilian', 'chat', 0, { x: 57, z: 50 })
  folk.advance(1 / 60, kerb)
  const hit = folk.hurt(50, 50, 13, 10)
  assert.deepEqual(
    hit.map((h) => h.killed),
    [true, false],
  )
  let v = 0,
    x = dead.x
  for (let i = 0; i < 60; i++) {
    folk.advance(1 / 60, () => 2)
    const now = (dead.x - x) * 60
    assert.ok(now > -1e-9 && now < 3, 'away from the blast')
    v = Math.max(v, now)
    x = dead.x
  }
  assert.ok(v > 0.8)
  assert.equal(dead.shown, dead.clip)
  assert.ok(dead.at > 0.9, 'the fall has played')
  assert.ok(dead.x - 52 > 0.2 && dead.x - 52 < 1, 'slid ' + (dead.x - 52))
  assert.ok(hurt.x - 57 > 0.1 && hurt.x - 57 < 1, 'staggered ' + (hurt.x - 57))
  const rest = [dead.x, dead.z, hurt.x, hurt.z]
  for (let i = 0; i < 120; i++) folk.advance(1 / 60, () => 2)
  assert.deepEqual([dead.x, dead.z, hurt.x, hurt.z], rest)
})
