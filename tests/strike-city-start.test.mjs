/** The quick ways a city is built at start-up must give what the plain, slow ways give. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { cities } from '../src/strike/metro/atlas.ts'
import { clearance } from '../src/strike/metro/clearance.ts'
import { blocks, makeGround, Yard } from '../src/strike/metro/ground.ts'
import { Grow } from '../src/strike/metro/grow.ts'
import { makeMetroPlan } from '../src/strike/metro/plan.ts'
import { random } from '../src/strike/util.ts'

// The ground pictures are read through a canvas, which Node has not got. Grey will do here.
globalThis.document = {
  createElement: () => ({
    getContext: () => ({
      fillRect() {},
      drawImage() {},
      getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    }),
  }),
}
const city = (id) => cities.find((c) => c.id === id)

test('a growing array keeps everything written, in order', () => {
  const list = new Grow(Int16Array, 2)
  for (let i = 0; i < 1000; i += 3) {
    const at = list.room(3)
    for (let k = 0; k < 3; k++) list.data[at + k] = i + k
  }
  const out = list.cut()
  assert.equal(out.length, 1002)
  assert.equal(out.buffer.byteLength, 2004, 'no spare room is kept')
  assert.ok(out.every((v, i) => v === i))
})

// Delta has the most turning circles; the Narrows has bridges and streets that run along one another.
for (const id of ['delta', 'narrows'])
  test(`${city(id).name}: the road test answers as trying every metre against every street does`, () => {
    const { roads, edges, turning } = makeMetroPlan(city(id))
    const { nodes } = roads
    const ways = edges.map((e) => {
      const a = nodes[e.a],
        b = nodes[e.b],
        l = Math.hypot(b.x - a.x, b.z - a.z)
      return { a, x: (b.x - a.x) / l, z: (b.z - a.z) / l, dx: b.x - a.x, dz: b.z - a.z, l, half: e.half }
    })
    const beside = (j, k) => Math.abs(ways[j].x * ways[k].x + ways[j].z * ways[k].z) > 0.97
    const fast = clearance(nodes, edges, turning, beside)

    const onRoad = (x, z, margin, but, streets) =>
      streets.some((k) => {
        if (but >= 0 && (k === but || beside(k, but))) return false
        const { a, dx, dz, half } = ways[k]
        const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)))
        return Math.hypot(x - a.x - dx * t, z - a.z - dz * t) < half + margin
      }) || [...turning].some(([n, r]) => Math.hypot(x - nodes[n].x, z - nodes[n].z) < r + margin)
    const clear = (a, b, margin, but) => {
      // only so as not to take all day: no street farther off than this can reach the line
      const reach = Math.hypot(b.x - a.x, b.z - a.z) + 60
      const streets = ways.flatMap((w, k) =>
        Math.hypot(w.a.x + w.dx / 2 - a.x, w.a.z + w.dz / 2 - a.z) < w.l / 2 + reach ? [k] : [],
      )
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)))
      for (let i = 0; i <= n; i++) {
        const x = a.x + (b.x - a.x) * (i / n),
          z = a.z + (b.z - a.z) * (i / n)
        if (onRoad(x, z, margin, but, streets)) return false
      }
      return true
    }

    const rnd = random(31)
    const answers = [0, 0]
    const ask = (a, b, margin, but = -1) => {
      const want = clear(a, b, margin, but)
      assert.equal(fast.clear(a, b, margin, but), want, `${JSON.stringify([a, b])} margin ${margin} but ${but}`)
      assert.equal(fast.onRoad(a.x, a.z, margin, but), onRoad(a.x, a.z, margin, but, [...ways.keys()]))
      answers[+want]++
    }
    /** `s` metres along street k and `off` to its side */
    const at = (k, s, off) => {
      const w = ways[k]
      return { x: w.a.x + w.x * s - w.z * off, z: w.a.z + w.z * s + w.x * off }
    }
    for (let i = 0; i < 700; i++) {
      const k = Math.floor(rnd() * edges.length),
        { half, l } = ways[k],
        margin = [0, 0.3, 0.4, 0.6][i % 4],
        side = rnd() < 0.5 ? -1 : 1,
        // on the very edge of the kerb, a hair inside or outside it, and well clear
        off = side * (half + margin + [-0.001, -1e-7, 0, 1e-7, 0.001, 1.5][i % 6]),
        s = rnd() * l
      ask(at(k, s, off), at(k, s + rnd() * 60 - 30, off), margin)
      // across the street and beyond, with the street itself counted or left out
      ask(
        at(k, s, side * (half + 1.9)),
        at(k, s + rnd() * 6 - 3, -side * (half + 1.9 + rnd() * 30)),
        margin,
        i % 2 ? k : -1,
      )
      // a short step from near the kerb in any direction
      const from = at(k, s, side * (half + rnd() * 4))
      ask(from, { x: from.x + rnd() * 16 - 8, z: from.z + rnd() * 16 - 8 }, margin)
    }
    for (const [n, r] of turning)
      for (const off of [-0.001, 0, 0.001, 2]) {
        const q = rnd() * 7,
          spot = (turn) => ({
            x: nodes[n].x + Math.cos(turn) * (r + 0.3 + off),
            z: nodes[n].z + Math.sin(turn) * (r + 0.3 + off),
          })
        ask(spot(q), spot(q + 0.4), 0.3)
      }
    assert.ok(answers[0] > 300 && answers[1] > 300, `both answers tried: ${answers}`)
  })

test('yards cut to the terrain cover each parcel once, face up and lie on the ground', () => {
  const plan = makeMetroPlan(city('saffron'))
  const context = { sky: { state: { preset: { rain: 0 } } }, assets: { material: {} } }
  const ground = makeGround(context, plan)
  const meshes = ground.root.children.filter((m) => m.name === 'yards')
  let area = 0,
    down = 0,
    corners = 0
  for (const { geometry } of meshes) {
    const p = geometry.attributes.position,
      index = geometry.index
    for (let i = 0; i < p.count; i++) {
      const lift = p.getY(i) - plan.ground(p.getX(i), p.getZ(i))
      assert.ok(lift > 0.018 && lift < 0.052, `corner ${lift} m off the ground`)
    }
    corners += p.count
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => index.getX(i + k))
      const up =
        ((p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a)) -
          (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a))) /
        2
      area += up
      if (up < -0.01) down++
    }
  }
  const whole = blocks(plan).parcels.reduce(
    (n, q) => n + q.hw * q.hd * (q.kind === Yard.park ? 24 * Math.sin(Math.PI / 24) : 4),
    0,
  )
  assert.ok(corners > 65535, 'enough corners to need the wider index somewhere')
  assert.equal(down, 0)
  assert.ok(Math.abs(area - whole) / whole < 1e-4, `${area} m2 laid for ${whole} m2 of parcels`)
  ground.dispose()
})
