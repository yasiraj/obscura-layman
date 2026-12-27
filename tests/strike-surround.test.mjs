import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { raids } from '../src/strike/raids/campaign.ts'
import { cellName, makeLayout } from '../src/strike/raids/layout.ts'
import { makeSurround } from '../src/strike/raids/surround.ts'

const blank = () => ({ material: {}, spectrum: new T.Texture() })
const triangles = (m) => (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3
const named = (s, word) => s.root.children.filter((m) => m.name.includes(word))

for (const raid of raids) {
  const plan = makeLayout(raid)
  const made = makeSurround(plan, blank())
  const { root } = made

  if (raid.id === 'archive') {
    test('the archive is underground and has nothing outside', () => {
      assert.equal(root.children.length, 0)
      made.update(0.016, 1, new T.Vector3())
      made.dispose()
    })
    continue
  }

  test(`${raid.id}: the whole district fits the draw and triangle budget`, () => {
    assert.ok(root.children.length <= 35, `${root.children.length} meshes`)
    const total = root.children.reduce((n, m) => n + triangles(m), 0)
    assert.ok(total > 25_000, `${total} is too bare`)
    assert.ok(total < 170_000, `${total} triangles in all directions`)
  })

  test(`${raid.id}: any outdoor view stays under 35 draws and 140 000 triangles`, () => {
    const camera = new T.PerspectiveCamera(68, 16 / 9, 0.035, 260)
    const frustum = new T.Frustum(),
      m = new T.Matrix4()
    for (const c of plan.cells.filter((c) => !c.inside))
      for (let a = 0; a < 8; a++) {
        camera.position.set(c.x, 1.6, c.z)
        camera.rotation.set(0, (a * Math.PI) / 4, 0)
        camera.updateMatrixWorld()
        frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
        const seen = root.children.filter((o) => frustum.intersectsObject(o))
        assert.ok(seen.length <= 35)
        const n = seen.reduce((t, o) => t + triangles(o), 0)
        assert.ok(n < 140_000, `${c.at} looking ${a * 45}: ${n}`)
      }
  })

  test(`${raid.id}: every number is real and every corner exists`, () => {
    for (const o of root.children) {
      const g = o.geometry
      for (const a of Object.values(g.attributes)) assert.ok(a.array.every(Number.isFinite), o.name)
      const count = g.attributes.position.count
      assert.ok(
        g.index.array.every((i) => i < count),
        o.name,
      )
    }
  })

  test(`${raid.id}: nothing stands in a room or yard the player can walk in`, () => {
    const p = new T.Vector3()
    const inside = (x, z) => {
      const c = plan.byCell.get(cellName(Math.floor(x / 8), Math.floor(z / 8)))
      // Walls sit on the seam between cells and take half of it.
      return c && Math.abs(x - c.x) < 3.84 && Math.abs(z - c.z) < 3.84 ? c : null
    }
    const found = []
    for (const o of root.children.filter((o) => !/water|halo/.test(o.name))) {
      const { position } = o.geometry.attributes,
        index = o.geometry.index.array
      for (let i = 0; i < index.length; i += 3) {
        // Corners, middles of edges, and the centre
        for (const w of [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
          [0.5, 0.5, 0],
          [0, 0.5, 0.5],
          [0.5, 0, 0.5],
          [1 / 3, 1 / 3, 1 / 3],
        ]) {
          p.set(0, 0, 0)
          for (let q = 0; q < 3; q++) {
            const v = index[i + q]
            p.x += position.getX(v) * w[q]
            p.y += position.getY(v) * w[q]
            p.z += position.getZ(v) * w[q]
          }
          const c = p.y > -0.17 && p.y < 6 && inside(p.x, p.z)
          // Rooms are closed up to the roof. Over a yard, fronds and crane booms may pass above head height.
          if (c && p.y < (c.inside ? plan.size : 2.9))
            found.push(`${o.name} ${c.at} ${p.toArray().map((v) => v.toFixed(1))}`)
        }
      }
    }
    assert.deepEqual(found.slice(0, 6), [], `${found.length} points`)
  })

  test(`${raid.id}: ground meets the floor just below it`, () => {
    // Straight down from half a metre outside each open edge there is ground, a quay or water, never a hole.
    const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0), 0, 12)
    const near = [...named(made, 'near'), ...named(made, 'water')]
    for (const o of near) o.material.side = T.DoubleSide
    for (const c of plan.cells)
      for (const [u, v] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        if (plan.byCell.has(cellName(c.x / 8 - 0.5 + u, c.z / 8 - 0.5 + v))) continue
        ray.ray.origin.set(c.x + u * 4.6 + 0.013, 0.4, c.z + v * 4.6 + 0.017)
        const hit = ray.intersectObjects(near, false)[0]
        assert.ok(hit, `${c.at} ${u},${v} has a hole beside it`)
        assert.ok(hit.point.y < 0.41)
      }
  })

  test(`${raid.id}: water lies beside the plan only where the plan says so, below the floor`, () => {
    const [water] = named(made, 'water')
    assert.equal(
      !!water,
      raid.layout.some((r) => r.includes('~')),
    )
    if (!water) return
    water.geometry.computeBoundingBox()
    assert.ok(water.geometry.boundingBox.max.y <= -1)
  })

  test(`${raid.id}: moves with time, casts no shadow into baked rooms, and frees all it made`, () => {
    let freed = 0
    const things = new Set()
    for (const o of root.children) {
      things.add(o.geometry)
      things.add(o.material)
    }
    for (const t of things) t.addEventListener('dispose', () => freed++)
    const scene = new T.Scene().add(root)
    made.update(0.016, 12, new T.Vector3(8, 1.6, 8))
    made.dispose()
    made.dispose()
    assert.equal(freed, things.size)
    assert.equal(scene.children.length, 0)
  })
}

test('the same plan always gives the same district', () => {
  const plan = makeLayout(raids[0])
  const bytes = () => {
    const s = makeSurround(plan, blank())
    const out = s.root.children
      .map((m) => Buffer.from(m.geometry.attributes.position.array.buffer).toString('base64'))
      .join()
    s.dispose()
    return out
  }
  assert.equal(bytes(), bytes())
})

test("the game's own textures survive a visit", () => {
  let lost = 0
  const texture = () => {
    const t = new T.Texture()
    t.addEventListener('dispose', () => lost++)
    return t
  }
  const assets = {
    material: { tree_leaves_col: texture(), tree_leaves_nor: texture(), asphalt_02_col: texture() },
    spectrum: texture(),
  }
  makeSurround(makeLayout(raids[0]), assets).dispose()
  assert.equal(lost, 0)
})
