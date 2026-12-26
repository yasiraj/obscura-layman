import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { cities } from '../src/strike/metro/atlas.ts'
import { Face, themes } from '../src/strike/metro/facades.ts'
import { makeSkyline, TILES } from '../src/strike/metro/skyline.ts'

const GROUND = 6
/** A grid of lots like the lead's: every style, turned a little, with the middle left clear. */
function synthetic(spec, count = 2400) {
  const styles = ['home', 'old', 'office', 'tower', 'factory', 'home', 'old']
  const size = {
    home: [11, 10, 7],
    old: [16, 14, 14],
    office: [26, 20, 30],
    tower: [30, 30, 95],
    factory: [40, 26, 11],
  }
  const lots = []
  for (let j = 0; lots.length < count; j++)
    for (let i = 0; i < 56 && lots.length < count; i++) {
      const x = (i - 27.5) * 60,
        z = (j - 24) * 60
      if (Math.abs(x) < 110 && Math.abs(z) < 110) continue
      const k = lots.length,
        style = styles[(k * 5 + j) % styles.length],
        [w, d, h] = size[style],
        grow = 0.8 + ((k * 37) % 41) / 100
      lots.push({
        x,
        z,
        y: GROUND,
        w: w * grow,
        d: d * grow,
        h: h * grow,
        heading: ((k % 9) - 4) * 0.3,
        style,
        seed: k * 13 + 7,
      })
    }
  return { spec, lots, plaza: { x: 0, z: 0, y: GROUND }, height: () => GROUND }
}
const context = () => ({ sky: { state: { lamps: { value: 0 }, preset: { rain: 0 } } } })
const meshes = (root) => {
  const out = []
  root.traverse((o) => o.isMesh && out.push(o))
  return out
}
const eye = new T.Vector3(0, 250, 300)

for (const spec of cities)
  test(`${spec.name}: stands on its lots, collides, and comes down`, () => {
    const plan = synthetic(spec),
      started = performance.now(),
      sky = makeSkyline(context(), plan),
      built = performance.now() - started
    const all = meshes(sky.root),
      fixed = all.filter((m) => !m.isInstancedMesh)
    assert.ok(themes[spec.id])
    assert.ok(all.length <= TILES * TILES * 2 + 4, `${all.length} draws`)
    let vertices = 0,
      triangles = 0,
      close = 0
    for (const mesh of fixed) {
      const g = mesh.geometry,
        p = g.getAttribute('position'),
        n = g.getAttribute('normal'),
        paint = g.getAttribute('paint'),
        id = g.getAttribute('aid')
      vertices += p.count
      triangles += g.index.count / 3
      if (/detail/.test(mesh.name)) close += p.count
      const landmark = mesh.name.startsWith('landmark')
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          y = p.getY(i),
          z = p.getZ(i)
        assert.ok(Number.isFinite(x + y + z), `${mesh.name} has a broken vertex`)
        // roof tiles must face the sky, or they shade as the inside of a torn room
        if (Math.round(paint.getW(i) * 255) === Face.tiles)
          assert.ok(n.getY(i) >= -0.01, `${mesh.name} roof faces down`)
        if (landmark) {
          assert.ok(Math.abs(x) <= 70 && Math.abs(z) <= 70, `${spec.landmark} leaves the plaza: ${x} ${z}`)
          continue
        }
        const lot = plan.lots[id.getX(i) - 1],
          c = Math.cos(lot.heading),
          s = Math.sin(lot.heading),
          lx = (x - lot.x) * c + (z - lot.z) * s,
          lz = (z - lot.z) * c - (x - lot.x) * s
        assert.ok(
          Math.abs(lx) <= lot.w / 2 + 2 && Math.abs(lz) <= lot.d / 2 + 2,
          `${lot.style} spills off its lot by ${Math.abs(lx) - lot.w / 2}, ${Math.abs(lz) - lot.d / 2}`,
        )
      }
    }
    assert.equal(sky.targets.length, 1)
    const landmark = sky.targets[0]
    assert.equal(landmark.id, 'landmark')
    assert.equal(landmark.name, spec.landmark)
    assert.equal(landmark.side, 'civilian')
    assert.ok(landmark.half.x <= 70 && landmark.half.z <= 70)

    // every lot is solid where it stands, and open ground is not
    let hollow = 0
    for (const lot of plan.lots) {
      // two-wing offices keep their core at the centre, so the middle is always built
      if (!sky.blocked(lot.x, lot.z)) hollow++
      else assert.ok(sky.roof(lot.x, lot.z) > GROUND + 2)
    }
    assert.equal(hollow, 0, 'lots with nothing to hit at their centre')
    assert.equal(sky.blocked(30, -1500 + 30), false)
    assert.ok(sky.roof(30, -1500 + 30) < 0)

    // waking is once only, with unique block ids
    const lot = plan.lots.find((l) => l.style === 'tower')
    const at = new T.Vector3(lot.x, GROUND + 5, lot.z)
    const first = sky.wake(at, 8)
    assert.ok(first.length >= 1)
    assert.equal(sky.wake(at, 8).length, 0)
    const rest = sky.wake(new T.Vector3(0, GROUND, 0), 6000),
      ids = new Set([...first, ...rest].map((t) => t.id))
    assert.equal(ids.size, plan.lots.length)
    assert.equal(first.length + rest.length, plan.lots.length)
    assert.ok([...ids].every((i) => i.startsWith('block-')))

    // damage, collapse, rubble and reset
    for (const t of [first[0], landmark]) {
      // the highest point over the footprint, on a coarse grid
      const top = () => {
        let best = -100
        for (let i = -20; i <= 20; i++)
          for (let j = -20; j <= 20; j++)
            best = Math.max(
              best,
              sky.roof(t.position.x + (i / 20) * t.half.x * 0.7, t.position.z + (j / 20) * t.half.z * 0.7),
            )
        return best
      }
      const before = top()
      t.hp = t.maxHp / 2
      t.setDamage(0.5, t.position.clone())
      assert.equal(top(), before)
      t.hp = 0
      t.setDamage(1)
      for (let i = 0; i < 100; i++) sky.update(1 / 30, i / 30, eye)
      const after = top()
      // rubble is never higher than nine metres
      assert.ok(after < before && after <= GROUND + 9.5, `${t.id} still stands at ${after}`)
      assert.ok(all.filter((m) => m.isInstancedMesh).every((m) => m.visible && m.count > 0))
      t.setDamage(0)
      assert.equal(top(), before)
    }
    // far detail is put away
    sky.update(1 / 30, 1, new T.Vector3(20000, 300, 0))
    assert.ok(fixed.filter((m) => /^tile \d+ detail/.test(m.name)).every((m) => !m.visible))
    console.log(
      `# ${spec.id}: ${all.length} meshes, ${(vertices / 1e3) | 0}k vertices, ${(triangles / 1e3) | 0}k triangles, ${(close / 1e3) | 0}k of the vertices close-up only, built in ${built | 0} ms`,
    )
    sky.dispose()
  })

test('each city has its own palette and each monument its own shape', () => {
  assert.equal(new Set(Object.values(themes).map((t) => t.walls.join())).size, 10)
  const shapes = cities.map((spec) => {
    const sky = makeSkyline(context(), synthetic(spec, 0))
    return meshes(sky.root)
      .find((m) => m.name === 'landmark')
      .geometry.getAttribute('position').count
  })
  assert.equal(new Set(shapes).size, 10)
})
