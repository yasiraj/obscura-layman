import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { buildProp, makeDressing } from '../src/strike/raids/dressing.ts'

/** Usual size of each kind, metres: width along X, height, depth along Z. */
const sizes = {
  pallet: [1.4, 1.4, 1.4],
  crate: [1, 1, 1],
  drums: [1.3, 0.95, 0.65],
  barrier: [2.3, 0.9, 0.65],
  generator: [2.4, 1.6, 1.1],
  console: [1.5, 1.5, 0.8],
  desk: [1.6, 1.25, 0.8],
  locker: [1.1, 1.9, 0.5],
  shelves: [1.9, 2.1, 0.6],
  sofa: [2, 0.85, 0.9],
  bed: [0.9, 1, 2.05],
  table: [1.8, 1.2, 0.9],
  trolley: [0.9, 1, 0.5],
  car: [1.9, 1.6, 4.6],
  truck: [2.5, 3.1, 7.2],
  planter: [2.4, 1.3, 0.9],
  lamp: [0.8, 1.9, 0.8],
  pipes: [2.4, 0.9, 0.3],
  aircon: [1, 0.85, 0.4],
  luggage: [1.1, 0.75, 0.45],
  rubble: [2.2, 0.8, 1.8],
  equipment: [0.8, 0.6, 0.55],
  extinguisher: [0.28, 0.6, 0.24],
  plant: [0.8, 1.5, 0.8],
}
const kinds = Object.keys(sizes)
const prop = (kind, variant = 0, more = {}) => {
  const [w, h, d] = sizes[kind]
  return { kind, x: 0, y: 0, z: 0, w, h, d, yaw: 0, variant, ...more }
}
const bounds = (meshes) => {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity]
  for (const m of meshes)
    m.pos.forEach((v, i) => {
      lo[i % 3] = Math.min(lo[i % 3], v)
      hi[i % 3] = Math.max(hi[i % 3], v)
    })
  return [lo, hi]
}
const near = (a, b, label, by = 0.002) => assert.ok(Math.abs(a - b) <= by, `${label}: ${a} should be ${b}`)

for (const kind of kinds)
  test(`${kind} fills exactly the box it is given, in every variant and at other sizes`, () => {
    const [w, h, d] = sizes[kind]
    const cases = [0, 1, 2, 3, 4, 5].map((v) => prop(kind, v))
    cases.push(
      prop(kind, 1, { w: w * 1.3, h: h * 0.9, d: d * 1.15 }),
      prop(kind, 2, { w: w * 0.85, h: h * 1.1, d }),
    )
    for (const p of cases) {
      const { solid, marks, scale } = buildProp(p, 11)
      const [lo, hi] = bounds([solid, marks])
      const at = `${kind} ${p.variant}`
      near(lo[0], -p.w / 2, at + ' left')
      near(hi[0], p.w / 2, at + ' right')
      near(lo[1], 0, at + ' floor')
      near(hi[1], p.h, at + ' top')
      near(lo[2], -p.d / 2, at + ' back')
      near(hi[2], p.d / 2, at + ' front')
      assert.ok(solid.idx.length > 300, at + ' has real shape')
      for (const m of [solid, marks]) {
        assert.ok([...m.pos, ...m.nor, ...m.uv].every(Number.isFinite), at + ' has only real numbers')
        assert.ok(
          m.idx.every((i) => i >= 0 && i < m.count),
          at + ' has valid corners',
        )
      }
      // The final fit is a trim; needing much more would mean squashed wheels and dials.
      if (p.variant < 6 && p.w === w)
        for (const s of scale) assert.ok(s > 0.8 && s < 1.25, `${at} was stretched by ${s.toFixed(2)}`)
    }
  })

test('desk and table tops sit at working height when the box leaves room above', () => {
  for (const kind of ['desk', 'table']) {
    const { solid } = buildProp(prop(kind), 3)
    let top = 0
    for (let i = 0; i < solid.count; i++)
      if (solid.nor[i * 3 + 1] > 0.99 && Math.abs(solid.pos[i * 3]) > 0.48 * sizes[kind][0])
        top = Math.max(top, solid.pos[i * 3 + 1])
    near(top, 0.8, kind, 0.03)
  }
})

/** 110 props over a 44 m floor, weighted toward cargo as a raid would be. */
const level = () => {
  const extra = [
    ...Array(20).fill('crate'),
    ...Array(10).fill('pallet'),
    ...Array(6).fill('drums'),
    ...Array(5).fill('barrier'),
    ...Array(4).fill('shelves'),
  ]
  const rest = kinds.filter((k) => k !== 'car' && k !== 'truck')
  const all = [...extra, ...rest, ...rest, 'car', 'truck']
  while (all.length < 110) all.push(['crate', 'locker', 'drums', 'desk', 'equipment'][all.length % 5])
  return all.map((kind, i) =>
    prop(kind, i, { x: (i % 11) * 4 - 20, z: Math.floor(i / 11) * 4 - 18, yaw: i * 0.7 }),
  )
}
const count = (root) => root.children.reduce((n, m) => n + m.geometry.index.count / 3, 0)

test('a full level stays under 40 draws and 250 000 triangles with two materials', () => {
  const kit = makeDressing(level(), 7)
  assert.ok(kit.root.children.length < 40, `${kit.root.children.length} draws`)
  assert.ok(count(kit.root) < 250_000, `${count(kit.root)} triangles`)
  assert.equal(new Set(kit.root.children.map((m) => m.material)).size, 2)
  assert.ok(kit.root.children.some((m) => m.castShadow) && kit.root.children.every((m) => m.receiveShadow))
  kit.dispose()
})

test('the same props and seed give the same scene; another seed does not', () => {
  const list = kinds.map((k, i) => prop(k, i, { x: i * 6 }))
  const bytes = (seed) => {
    const kit = makeDressing(list, seed)
    const out = kit.root.children
      .map((m) => Buffer.from(m.geometry.attributes.position.array.buffer).toString('base64'))
      .join()
    kit.dispose()
    return out
  }
  assert.equal(bytes(4), bytes(4))
  assert.notEqual(bytes(4), bytes(5))
})

test('placement follows Three: yaw turns the front from +Z toward +X and y is the floor', () => {
  const p = prop('truck', 0, { x: 12, y: 1.5, z: -7, yaw: 0.6 })
  const kit = makeDressing([p], 2)
  const solid = kit.root.children.find((m) => m.castShadow)
  const lone = buildProp(p, 2).solid
  const world = new T.Matrix4().makeRotationY(p.yaw).setPosition(p.x, p.y, p.z)
  const a = new T.Vector3(),
    b = new T.Vector3()
  for (let i = 0; i < lone.count; i += 97) {
    a.fromArray(lone.pos, i * 3).applyMatrix4(world)
    b.fromBufferAttribute(solid.geometry.attributes.position, i)
    assert.ok(a.distanceTo(b) < 1e-4)
  }
  kit.dispose()
})

test('dispose frees every geometry, and the shared materials go with the last kit', () => {
  const one = makeDressing([prop('crate')], 1),
    two = makeDressing([prop('car')], 1)
  const material = one.root.children[0].material
  let geometries = 0,
    materials = 0
  const meshes = [...one.root.children, ...two.root.children]
  for (const m of meshes) m.geometry.addEventListener('dispose', () => geometries++)
  material.addEventListener('dispose', () => materials++)
  const parent = new T.Scene().add(one.root, two.root)
  one.dispose()
  one.dispose()
  assert.equal(materials, 0)
  two.dispose()
  assert.equal(geometries, meshes.length)
  assert.equal(materials, 1)
  assert.equal(parent.children.length, 0)
})

test('an empty list is a valid, empty scene', () => {
  const kit = makeDressing([], 1)
  assert.equal(kit.root.children.length, 0)
  kit.dispose()
})
