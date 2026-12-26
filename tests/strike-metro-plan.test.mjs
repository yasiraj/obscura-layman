import test from 'node:test'
import assert from 'node:assert/strict'
import { cities } from '../src/strike/metro/atlas.ts'
import { FINE, Occ, RING, forgetPlans, makeMetroPlan } from '../src/strike/metro/plan.ts'
import { findPath } from '../src/strike/util.ts'

const NAMES = ['square', 'market', 'workshop', 'safehouse', 'pier', 'terminal', 'base']
const plans = new Map(cities.map((c) => [c.id, makeMetroPlan(c)]))
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const reached = (net) => {
  const seen = new Set([0]),
    stack = [0]
  while (stack.length) for (const v of net.links[stack.pop()]) if (!seen.has(v)) (seen.add(v), stack.push(v))
  return seen.size
}
const corners = (l, grow = 0) => {
  const c = Math.cos(l.heading),
    s = Math.sin(l.heading)
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([u, v]) => {
    const a = u * (l.w / 2 + grow),
      b = v * (l.d / 2 + grow)
    return [l.x + a * c - b * s, l.z + a * s + b * c]
  })
}
/** Separating axis test for two turned rectangles. */
const overlaps = (a, b) => {
  const p = corners(a, -0.05),
    q = corners(b, -0.05)
  for (const l of [a, b])
    for (const h of [l.heading, l.heading + Math.PI / 2]) {
      const on = (r) => r.map(([x, z]) => x * Math.cos(h) + z * Math.sin(h))
      const m = on(p),
        n = on(q)
      if (Math.max(...m) <= Math.min(...n) || Math.max(...n) <= Math.min(...m)) return false
    }
  return true
}
/** Distance from a point to a turned rectangle. */
const toLot = (x, z, l) => {
  const c = Math.cos(l.heading),
    s = Math.sin(l.heading),
    u = Math.abs((x - l.x) * c + (z - l.z) * s) - l.w / 2,
    v = Math.abs((z - l.z) * c - (x - l.x) * s) - l.d / 2
  return Math.hypot(Math.max(u, 0), Math.max(v, 0))
}
/** Items by 120 m cell, for near-neighbour checks. */
const bucket = (list) => {
  const map = new Map()
  for (const o of list) {
    const k = `${Math.floor(o.x / 120)}:${Math.floor(o.z / 120)}`
    map.get(k)?.push(o) ?? map.set(k, [o])
  }
  return (x, z) => {
    const out = []
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        out.push(...(map.get(`${Math.floor(x / 120) + i}:${Math.floor(z / 120) + j}`) ?? []))
    return out
  }
}
const length = (p) => p.edges.reduce((n, e) => n + dist(p.roads.nodes[e.a], p.roads.nodes[e.b]), 0)

for (const spec of cities)
  test(spec.name, async (t) => {
    const p = plans.get(spec.id),
      near = bucket(p.lots)

    await t.test('is a large connected city', () => {
      assert.ok(p.lots.length >= 1500 && p.lots.length <= 4200, `lots ${p.lots.length}`)
      const xs = p.lots.map((l) => l.x),
        zs = p.lots.map((l) => l.z)
      const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs))
      assert.ok(span >= 2500, `span ${span}`)
      assert.ok(length(p) > 40000, 'street length')
      assert.equal(reached(p.roads), p.roads.nodes.length, 'roads connected')
      assert.equal(reached(p.walks), p.walks.nodes.length, 'walks connected')
      for (const net of [p.roads, p.walks])
        net.links.forEach((list, i) => list.forEach((j) => assert.ok(net.links[j].includes(i) && i !== j)))
    })

    await t.test('has level roads that match the ground and the bridges', () => {
      let steep = 0,
        total = 0,
        worst = 0
      for (const e of p.edges) {
        const a = p.roads.nodes[e.a],
          b = p.roads.nodes[e.b],
          n = Math.max(1, Math.ceil(dist(a, b) / 6))
        let last = null
        for (let i = 0; i <= n; i++) {
          const x = a.x + ((b.x - a.x) * i) / n,
            z = a.z + ((b.z - a.z) * i) / n,
            h = p.height(x, z)
          assert.ok(h > 1.5, `road under water at ${x | 0},${z | 0}: ${h}`)
          // Off a bridge the road is the ground itself.
          if (e.bridge < 0 && p.surface(x, z) === p.ground(x, z))
            assert.ok(Math.abs(h - p.ground(x, z)) <= 0.13)
          if (e.bridge < 0 && p.surface(x, z) === p.ground(x, z))
            assert.ok(p.water(x, z) > 4, `street in water ${x | 0},${z | 0}`)
          if (last !== null) {
            const grade = Math.abs(h - last) / (dist(a, b) / n)
            worst = Math.max(worst, grade)
            total++
            if (grade > 0.1) steep++
          }
          last = h
        }
      }
      assert.ok(worst < 0.2, `steepest ${worst}`)
      assert.ok(steep / total < 0.002, `steep share ${steep / total}`)
      for (const b of p.bridges) {
        const x = (b.ax + b.bx) / 2,
          z = (b.az + b.bz) / 2
        assert.ok(p.height(x, z) >= Math.min(b.ay, b.by), 'deck holds the wheels up')
        assert.ok(
          Math.abs(p.height(b.ax, b.az) - b.ay) < 0.6 && Math.abs(p.height(b.bx, b.bz) - b.by) < 0.6,
          'landings meet',
        )
      }
    })

    await t.test('places lots legally', () => {
      const styles = new Set(['tower', 'office', 'old', 'home', 'factory'])
      for (const l of p.lots) {
        assert.ok(styles.has(l.style) && l.h >= 6 && l.h < 210 && l.w > 0 && l.d > 0)
        for (const [x, z] of corners(l)) {
          assert.ok(p.water(x, z) > 0, 'lot in water')
          assert.ok(Math.abs(x) < p.extent / 2 && Math.abs(z) < p.extent / 2)
          assert.ok(Math.max(Math.abs(x - p.plaza.x), Math.abs(z - p.plaza.z)) > 70, 'lot in the plaza')
        }
        for (const o of near(l.x, l.z))
          if (o !== l) assert.ok(!overlaps(l, o), `lots overlap at ${l.x | 0},${l.z | 0}`)
      }
    })

    await t.test('keeps traffic lanes, pavements and the plaza clear', () => {
      for (const e of p.edges) {
        const a = p.roads.nodes[e.a],
          b = p.roads.nodes[e.b],
          n = Math.max(1, Math.ceil(dist(a, b) / 8))
        for (let i = 0; i <= n; i++) {
          const x = a.x + ((b.x - a.x) * i) / n,
            z = a.z + ((b.z - a.z) * i) / n
          for (const l of near(x, z))
            assert.ok(toLot(x, z, l) > e.half - 1, `building in the road at ${x | 0},${z | 0}`)
          // Centrelines stay on the ring or outside it: the inner 140 m is bare.
          assert.ok(Math.max(Math.abs(x - p.plaza.x), Math.abs(z - p.plaza.z)) >= RING - 6, 'road in the plaza')
        }
      }
      for (const w of p.walks.nodes)
        for (const l of near(w.x, w.z)) assert.ok(toLot(w.x, w.z, l) > 0, 'walker in a wall')
      const { m, bits } = p.occ,
        half = p.extent / 2
      assert.ok(p.trees.length / 6 > 1000 && p.trees.length / 6 < 36000, `trees ${p.trees.length / 6}`)
      for (let i = 0; i < p.trees.length; i += 6) {
        const x = p.trees[i],
          z = p.trees[i + 2]
        const k = Math.floor((x + half) / FINE),
          j = Math.floor((z + half) / FINE)
        assert.ok(!(bits[j * m + k] & (Occ.lane | Occ.lot)), `tree in a lane or house at ${x | 0},${z | 0}`)
        assert.ok(Math.max(Math.abs(x - p.plaza.x), Math.abs(z - p.plaza.z)) > 70)
      }
    })

    await t.test('has seven places far enough apart for escorts', () => {
      assert.deepEqual(Object.keys(p.places).sort(), [...NAMES].sort())
      const at = NAMES.map((n) => {
        const v = p.places[n]
        const i = p.roads.nodes.findIndex((q) => Math.hypot(q.x - v.x, q.z - v.z) < 0.1)
        assert.ok(i >= 0, `${n} is on a road`)
        assert.ok(Math.abs(v.y - p.height(v.x, v.z)) < 0.2)
        return i
      })
      assert.equal(new Set(at).size, NAMES.length)
      let escorts = 0
      for (let a = 0; a < at.length; a++)
        for (let b = a + 1; b < at.length; b++) {
          const path = findPath(p.roads, at[a], at[b])
          assert.equal(path.at(-1), at[b])
          assert.ok(path.length > 1, 'no way through')
          let n = 0
          for (let i = 1; i < path.length; i++) n += dist(p.roads.nodes[path[i - 1]], p.roads.nodes[path[i]])
          if (n >= 900 && n <= 2500) escorts++
        }
      assert.ok(escorts >= 4, `escort routes ${escorts}`)
    })
  })

test('the same seed lays out the same city', () => {
  const print = (p) =>
    JSON.stringify([
      p.lots,
      p.roads,
      p.walks,
      NAMES.map((n) => p.places[n].toArray()),
      p.plaza,
      p.parked,
      Array.from(p.trees),
      [p.height(10, 20), p.height(-400, 300)],
    ])
  const before = [cities[1], cities[7]].map((c) => print(plans.get(c.id)))
  forgetPlans()
  assert.deepEqual(
    [cities[1], cities[7]].map((c) => print(makeMetroPlan(c))),
    before,
  )
})

test('no two cities share a shape', () => {
  /** The cells, 24 across the map, that hold buildings or water. */
  const picture = (p) => {
    const out = new Set()
    for (const l of p.lots)
      out.add(`lot ${Math.floor((l.x / p.extent + 0.5) * 24)} ${Math.floor((l.z / p.extent + 0.5) * 24)}`)
    for (let j = 0; j < 24; j++)
      for (let i = 0; i < 24; i++)
        if (p.water(((i + 0.5) / 24 - 0.5) * p.extent, ((j + 0.5) / 24 - 0.5) * p.extent) < 0)
          out.add(`water ${i} ${j}`)
    return out
  }
  const all = [...plans.values()].map(picture)
  for (let a = 0; a < all.length; a++)
    for (let b = a + 1; b < all.length; b++) {
      const shared = [...all[a]].filter((k) => all[b].has(k)).length,
        differ = 1 - shared / (all[a].size + all[b].size - shared)
      assert.ok(differ > 0.2, `${cities[a].id} and ${cities[b].id} differ by only ${differ.toFixed(2)}`)
    }
})
