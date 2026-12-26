/** The street surface as built: kerbs keep out of the lanes and drop at crossings, and nothing cracks open. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { cities } from '../src/strike/metro/atlas.ts'
import { ZEBRA, forgetPlans, junctions, makeMetroPlan } from '../src/strike/metro/plan.ts'
import {
  KERB_DROPPED,
  KERB_TOP,
  KERB_WIDTH,
  UNIT,
  carriageways,
  makeStreetSurfaces,
} from '../src/strike/metro/street-surface.ts'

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

/** Every corner and triangle of a city's streets, unpacked. */
function build(city) {
  const plan = makeMetroPlan(city)
  const { meshes } = makeStreetSurfaces({ assets: { material: {} } }, plan, { value: 0 })
  const corners = [],
    triangles = []
  for (const { geometry } of meshes) {
    const { position, road, ends, zebra } = geometry.attributes
    const first = corners.length
    for (let i = 0; i < position.count; i++)
      corners.push({
        x: position.getX(i),
        y: position.getY(i),
        z: position.getZ(i),
        across: road.getX(i) * UNIT,
        along: road.getY(i) * UNIT,
        len: road.getZ(i) * UNIT,
        kind: Math.round(ends.getZ(i) * UNIT),
        zebras: [zebra.getX(i), zebra.getY(i), zebra.getZ(i), zebra.getW(i)].map((v) => v * UNIT),
      })
    const index = geometry.index.array
    for (let i = 0; i < index.length; i += 3)
      triangles.push([corners[first + index[i]], corners[first + index[i + 1]], corners[first + index[i + 2]]])
  }
  const cells = new Map()
  for (const c of corners) {
    const key = `${Math.floor(c.x)}:${Math.floor(c.z)}`
    cells.get(key)?.push(c) ?? cells.set(key, [c])
  }
  const around = (x, z, r) => {
    const out = []
    for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++)
      for (let j = Math.floor(z - r); j <= Math.floor(z + r); j++)
        for (const c of cells.get(`${i}:${j}`) ?? []) if (Math.hypot(c.x - x, c.z - z) <= r) out.push(c)
    return out
  }
  return { plan, meshes, corners, triangles, around }
}
/** A point `s` metres along a street and `off` metres to its right. */
const at = (plan, e, s, off) => {
  const a = plan.roads.nodes[e.a],
    b = plan.roads.nodes[e.b],
    len = Math.hypot(b.x - a.x, b.z - a.z),
    ux = (b.x - a.x) / len,
    uz = (b.z - a.z) / len
  return { x: a.x + ux * s - uz * off, z: a.z + uz * s + ux * off, len }
}

/** Whether another street's strip paints a crossing at `s` metres along street k. */
function paintedByNeighbour(plan, trims, k, s) {
  const p = at(plan, plan.edges[k], s, 0)
  return plan.edges.some((f, j) => {
    const c = plan.roads.nodes[f.a],
      { len } = at(plan, f, 0, 0),
      d = plan.roads.nodes[f.b],
      t = ((p.x - c.x) * (d.x - c.x) + (p.z - c.z) * (d.z - c.z)) / len,
      off = Math.abs((p.z - c.z) * (d.x - c.x) - (p.x - c.x) * (d.z - c.z)) / len
    return (
      j !== k &&
      off < f.half &&
      t > trims[j][0] &&
      t < len - trims[j][1] &&
      plan.zebras[j].some((q) => Math.abs(q - t) < 2)
    )
  })
}

// Two cities are enough to run often; STREETS=all checks the whole atlas.
const chosen =
  process.env.STREETS === 'all' ? cities : cities.filter((c) => ['caldera', 'selene'].includes(c.id))
for (const city of chosen)
  test(`streets of ${city.id}`, () => {
    const { plan, meshes, corners, triangles, around } = build(city)
    const { edges } = plan
    assert.ok(meshes.length > 0)
    for (const c of corners) assert.ok(Number.isFinite(c.x + c.y + c.z + c.across + c.along), 'a broken corner')

    // Everything but the upright kerb stones faces the sky. (Slivers of no width may round either way.)
    for (const [a, b, c] of triangles) {
      if (a.kind === 4) continue
      const up = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z)
      assert.ok(up > -0.01, `a triangle of kind ${a.kind} faces down at ${a.x}, ${a.z}`)
    }

    // No kerb stone reaches further into a lane than it is wide.
    const way = carriageways(plan)
    let tops = 0
    for (const t of triangles) {
      if (t[0].kind !== 4 || t.some((c) => c.across !== 1)) continue
      tops++
      const x = (t[0].x + t[1].x + t[2].x) / 3,
        z = (t[0].z + t[1].z + t[2].z) / 3
      assert.ok(!way.on(x, z, -KERB_WIDTH), `a kerb stands in the road at ${x.toFixed(1)}, ${z.toFixed(1)}`)
    }
    assert.ok(tops > 100, 'no kerbs were laid')

    const { arms, trims } = junctions(plan.roads, edges)
    let crossings = 0,
      expected = 0,
      dropped = 0,
      joins = 0
    edges.forEach((e, k) => {
      const { len } = at(plan, e, 0, 0),
        [from, to] = [trims[k][0], len - trims[k][1]]
      for (const s of plan.zebras[k]) {
        crossings++
        // The whole zebra must fit the carriageway. A duplicate on a second
        // overlapping street can run beyond its ends when the original is intact.
        const own = s - ZEBRA / 2 >= from - 1e-6 && s + ZEBRA / 2 <= to + 1e-6
        assert.ok(own || paintedByNeighbour(plan, trims, k, s), `street ${k} crossing unpainted`)
        const middle = at(plan, e, s, 0)
        if (own)
          assert.ok(
            around(middle.x, middle.z, e.half + 6).some(
              (c) => c.kind === 0 && c.zebras.some((v) => Math.abs(v - s) < 0.015),
            ),
            `street ${k} lost the crossing at ${s.toFixed(1)}`,
          )
        if (e.bridge >= 0) continue
        for (const side of [-1, 1])
          for (const edge of [s - ZEBRA / 2, s + ZEBRA / 2]) {
            if (edge <= from || edge >= to) continue
            const p = at(plan, e, edge, e.half * side)
            if (way.on(p.x, p.z)) continue
            expected++
            const kerb = around(p.x, p.z, 0.02).filter((c) => c.kind === 4 && c.across === 1)
            if (!kerb.length) continue
            dropped++
            const height = Math.min(...kerb.map((c) => c.y - plan.surface(c.x, c.z)))
            assert.ok(
              Math.abs(height - KERB_DROPPED) < 0.005,
              `the kerb is ${height.toFixed(3)} high at a crossing`,
            )
          }
      }
      // Each street's end is shared with the junction or bend that follows it, so no crack can open.
      if (to - from < 0.2) return
      for (const [node, s] of [
        [e.a, from],
        [e.b, to],
      ]) {
        if (arms[node].length < 2) continue
        for (const share of [-1, -0.5, 0, 0.5, 1]) {
          const p = at(plan, e, s, e.half * share),
            here = around(p.x, p.z, 0.01),
            strips = here.filter((c) => c.kind === 0 && c.len !== 600 && Math.abs(c.along - s) < 0.015),
            joined = here.filter((c) => c.kind === 1 || (c.kind === 0 && c.len === 600))
          assert.ok(
            strips.some((a) => joined.some((b) => Math.abs(a.y - b.y) < 0.002)),
            `street ${k} does not meet node ${node}`,
          )
          joins++
        }
      }
    })
    assert.ok(crossings > 0 && joins > 0)
    assert.ok(dropped >= expected * 0.9, `kerbs at only ${dropped} of ${expected} crossing edges`)
    assert.ok(KERB_DROPPED < KERB_TOP)
    forgetPlans()
  })
