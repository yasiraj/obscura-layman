import test from 'node:test'
import assert from 'node:assert/strict'
import { cities } from '../src/strike/metro/atlas.ts'
import { landmarks } from '../src/strike/metro/landmarks.ts'
import { Mesher, volumeTop } from '../src/strike/metro/roofs.ts'
import { random } from '../src/strike/util.ts'

/** The plaza is 140 m; planters and benches stand 68 m out from its middle. */
const EDGE = 66
/** Voxel size for the drawn surface. Anything within a voxel of its neighbour counts as touching. */
const CELL = 0.6
const AROUND = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((z) => [x, z]))

function build(spec) {
  const m = new Mesher(),
    d = new Mesher(),
    started = performance.now(),
    volumes = landmarks[spec.id](m, d, random(spec.seed)),
    ms = performance.now() - started,
    parts = [m.geometry(), d.geometry()]
  return { volumes, parts, ms }
}

/** Points over every drawn triangle, no further apart than `step`. */
function surface(parts, step, visit) {
  for (const g of parts) {
    const p = g.getAttribute('position').array,
      index = g.index.array
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i] * 3,
        b = index[i + 1] * 3,
        c = index[i + 2] * 3
      const edge = (s, t) => Math.hypot(p[s] - p[t], p[s + 1] - p[t + 1], p[s + 2] - p[t + 2])
      const n = Math.max(1, Math.ceil(Math.max(edge(a, b), edge(b, c), edge(c, a)) / step))
      for (let u = 0; u <= n; u++)
        for (let v = 0; u + v <= n; v++) {
          const s = u / n,
            t = v / n,
            r = 1 - s - t
          visit(
            p[a] * r + p[b] * s + p[c] * t,
            p[a + 1] * r + p[b + 1] * s + p[c + 1] * t,
            p[a + 2] * r + p[b + 2] * s + p[c + 2] * t,
          )
        }
    }
  }
}

const key = (x, y, z) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512)

/** Clusters of drawn surface that nothing connects to the ground. */
function floating(parts) {
  const cells = new Map()
  surface(parts, CELL * 0.6, (x, y, z) => {
    const i = Math.floor(x / CELL),
      j = Math.floor(y / CELL),
      k = Math.floor(z / CELL)
    cells.set(key(i, j, k), [i, j, k])
  })
  const spread = (seeds) => {
    const found = []
    while (seeds.length) {
      const [i, j, k] = seeds.pop()
      found.push([i, j, k])
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (let c = -1; c <= 1; c++) {
            const at = key(i + a, j + b, k + c),
              next = cells.get(at)
            if (!next) continue
            cells.delete(at)
            seeds.push(next)
          }
    }
    return found
  }
  const grounded = []
  for (const [at, cell] of cells)
    if (cell[1] <= 0) {
      grounded.push(cell)
      cells.delete(at)
    }
  spread(grounded)
  const loose = []
  while (cells.size) {
    const [at, first] = cells.entries().next().value
    cells.delete(at)
    const group = spread([first])
    const range = (n) => [
      +(Math.min(...group.map((c) => c[n])) * CELL).toFixed(1),
      +((Math.max(...group.map((c) => c[n])) + 1) * CELL).toFixed(1),
    ]
    loose.push({ x: range(0), y: range(1), z: range(2), cells: group.length })
  }
  return loose.sort((a, b) => b.cells - a.cells)
}

for (const spec of cities)
  test(`${spec.landmark}: fits its plaza, stands on the ground and collides where it is drawn`, () => {
    const { volumes, parts, ms } = build(spec)
    let triangles = 0,
      high = 0
    for (const g of parts) {
      triangles += g.index.count / 3
      const p = g.getAttribute('position')
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          y = p.getY(i),
          z = p.getZ(i)
        assert.ok(Number.isFinite(x + y + z), 'broken vertex')
        assert.ok(
          Math.abs(x) <= EDGE && Math.abs(z) <= EDGE,
          `reaches the planters: ${x.toFixed(1)} ${z.toFixed(1)}`,
        )
        high = Math.max(high, y)
      }
    }
    assert.ok(triangles <= 40_000, `${triangles} triangles`)
    assert.ok(ms < 600, `took ${ms | 0} ms to build`)

    // a fallen monument sinks by this much (the skyline's rule), so nothing may stand taller
    const body = Math.max(8, ...volumes.map((v) => v.top + v.rise))
    assert.ok(high <= body + 6, `drawn to ${high.toFixed(1)} m, but only ${body + 6} m of it would fall`)

    assert.deepEqual(floating(parts), [], 'parts with nothing under them')

    // the drawn height and the solid height, metre by metre
    const size = EDGE * 2,
      drawn = new Float32Array(size * size).fill(-10)
    surface(parts, 0.5, (x, y, z) => {
      const at = (Math.floor(z) + EDGE) * size + Math.floor(x) + EDGE
      if (at >= 0 && at < drawn.length) drawn[at] = Math.max(drawn[at], y)
    })
    let built = 0,
      ghost = 0,
      solid = 0,
      unseen = 0
    for (let j = 3; j < size - 3; j++)
      for (let i = 3; i < size - 3; i++) {
        const x = i - EDGE + 0.5,
          z = j - EDGE + 0.5
        let wall = -10
        for (const v of volumes) wall = Math.max(wall, volumeTop(v, x, z) ?? -10)
        const seen = drawn[j * size + i]
        // a volume is a column from the ground, so only what is broad is asked to be solid:
        // walkways, pipes and branches narrower than five metres stay flyable underneath
        let broad = seen > 8
        for (let a = -2; a <= 2 && broad; a++)
          for (let b = -2; b <= 2; b++) if (drawn[(j + a) * size + i + b] <= 8) broad = false
        if (broad) {
          built++
          // both maps are a metre to the cell, so a volume one cell over still counts
          let by = wall
          for (const v of volumes)
            for (const [dx, dz] of AROUND) by = Math.max(by, volumeTop(v, x + dx, z + dz) ?? -10)
          if (seen > by + 8) ghost++
        }
        if (wall > 8) {
          solid++
          let near = -10
          for (let a = -3; a <= 3; a++)
            for (let b = -3; b <= 3; b++) near = Math.max(near, drawn[(j + a) * size + i + b])
          if (wall > near + 6) unseen++
        }
      }
    const share = (n, of) => +((100 * n) / Math.max(1, of)).toFixed(1)
    console.log(
      `# ${spec.id}: ${triangles} triangles, ${ms | 0} ms, ${volumes.length} volumes, ${share(ghost, built)}% of its broad mass passable, ${share(unseen, solid)}% solid but unseen`,
    )
    assert.ok(share(ghost, built) <= 12, `${share(ghost, built)}% of its broad mass can be flown through`)
    assert.ok(share(unseen, solid) <= 8, `${share(unseen, solid)}% of what is solid cannot be seen`)

    // the same city always raises the same monument
    const again = build(spec)
    assert.deepEqual(again.volumes, volumes)
    assert.deepEqual(again.parts[0].getAttribute('position').array, parts[0].getAttribute('position').array)
  })

test('Tideglass Arena is an open bowl with a pitch you can fly down to', () => {
  const { volumes, parts } = build(cities.find((c) => c.id === 'caldera'))
  let highest = -10,
    seats = 0
  surface(parts, 0.5, (x, y, z) => {
    if (Math.abs(x) < 22 && Math.abs(z) < 13) highest = Math.max(highest, y)
    const r = Math.hypot(x / 49, z / 38)
    if (r > 0.85 && r < 1 && y > 3 && y < 20) seats++
  })
  assert.ok(highest > 1 && highest < 4, `something covers the pitch at ${highest.toFixed(1)} m`)
  assert.ok(seats > 2000, 'no stands round the pitch')
  for (let x = -20; x <= 20; x += 5)
    for (let z = -12; z <= 12; z += 4)
      for (const v of volumes)
        assert.ok((volumeTop(v, x, z) ?? 0) < 4, `an unseen lid over the pitch at ${x} ${z}`)
})
