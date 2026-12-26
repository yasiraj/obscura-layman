/** The rescue lifter as built: size, rotors that turn the right way, and room for the cable and the load. */
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { lifterMounts, makeCrafts } from '../src/strike/craft.ts'
import { lifterRotors } from '../src/strike/craft/lifter.ts'

// The livery is painted on a canvas, which Node has not got. Every call may safely do nothing here.
const brush = () =>
  new Proxy(
    {},
    {
      get: (o, k) =>
        k in o ? o[k] : String(k).startsWith('create') ? () => ({ addColorStop() {} }) : () => {},
      set: (o, k, v) => ((o[k] = v), true),
    },
  )
globalThis.document = { createElement: () => ({ getContext: brush }) }

const make = makeCrafts({})
const DISC = 0.66,
  BLADE = 0.74

/** Every corner with its moving part, and every triangle of the airframe that stands still. */
function read(craft) {
  const g = craft.root.getObjectByName('body').geometry
  const at = g.attributes.position,
    part = g.attributes.part.array,
    ix = g.index.array
  const corners = Array.from({ length: at.count }, (_, i) => ({
    p: new T.Vector3().fromBufferAttribute(at, i),
    part: part[i],
  }))
  const still = []
  for (let i = 0; i < ix.length; i += 3)
    if (part[ix[i]] === 0) still.push([ix[i], ix[i + 1], ix[i + 2]].map((k) => corners[k].p))
  return { g, corners, still, triangles: ix.length / 3 }
}
const meshOf = (triangles) => {
  const g = new T.BufferGeometry().setFromPoints(triangles.flat())
  return new T.Mesh(g, new T.MeshBasicMaterial({ side: T.DoubleSide }))
}

test('lifter is a four to five metre machine drawn in two calls on a small budget', () => {
  const craft = make('lifter')
  const meshes = []
  craft.root.traverse((o) => o.isMesh && meshes.push(o.name))
  assert.deepEqual(meshes.sort(), ['body', 'rotor-blur'])
  const { g, triangles } = read(craft)
  for (const k of ['position', 'normal', 'uv'])
    assert.ok(g.attributes[k].array.every(Number.isFinite), k + ' has a hole')
  assert.ok(triangles < 17000, 'triangles ' + triangles)
  assert.ok(g.attributes.position.count < 21000, 'corners ' + g.attributes.position.count)
  const box = new T.Box3().setFromObject(craft.root)
  const size = box.getSize(new T.Vector3())
  assert.ok(size.x > 4.4 && size.x <= 5, 'width ' + size.x)
  assert.ok(size.z > 3.8 && size.z <= 5, 'length ' + size.z)
  assert.ok(box.min.y > -1.3 && box.max.y < 1, 'height ' + box.min.y + ' ' + box.max.y)
  assert.ok(craft.half.x * 2 >= size.x - 0.05 && craft.half.z * 2 >= size.z - 0.05, 'brackets too small')
  craft.dispose()
})

test('rotor discs are clear of each other and of the airframe', () => {
  const craft = make('lifter')
  assert.equal(lifterRotors.length, 6)
  for (const [i, a] of lifterRotors.entries())
    for (const b of lifterRotors.slice(i + 1))
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > BLADE * 2 + 0.1, 'discs overlap')
  const { corners } = read(craft)
  for (const { p, part } of corners) {
    if (part !== 0 || p.y < DISC - 0.022) continue
    for (const r of lifterRotors) {
      const d = Math.hypot(p.x - r.x, p.z - r.z)
      assert.ok(d < 0.14 || d > BLADE, `fixed part in a rotor at ${p.toArray().map((v) => v.toFixed(2))}`)
    }
  }
  craft.dispose()
})

test('neighbouring rotors counter-rotate, never seem to run backwards, and are pitched to lift', () => {
  const craft = make('lifter')
  const { corners } = read(craft)
  const angle = (i) => {
    const m = craft.uniforms.uPart.value[i + 1],
      r = lifterRotors[i]
    const hub = new T.Vector3(r.x, DISC, r.z)
    const tip = hub
      .clone()
      .add(new T.Vector3(1, 0, 0))
      .applyMatrix4(m)
      .sub(hub.clone().applyMatrix4(m))
    return Math.atan2(-tip.z, tip.x)
  }
  const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
  for (const dt of [1 / 60, 1 / 30])
    for (let frame = 0; frame < 40; frame++) {
      const before = lifterRotors.map((_, i) => angle(i))
      craft.update(dt, { throttle: 1, damage: 0 })
      for (const [i, r] of lifterRotors.entries()) {
        const step = turn(before[i], angle(i))
        assert.equal(Math.sign(step), r.spin, 'wrong way round')
        assert.ok(Math.abs(step) < Math.PI / 2, 'strobes backwards')
      }
    }
  for (const [i, r] of lifterRotors.entries()) {
    assert.notEqual(r.spin, lifterRotors[(i + 1) % 6].spin)
    // At rest the blades lie along X, so motion at a corner is along Z.
    let pitch = 0
    for (const { p, part } of corners) {
      const out = p.x - r.x
      if (part !== i + 1 || Math.abs(out) < 0.25) continue
      pitch += -r.spin * Math.sign(out) * (p.z - r.z) * (p.y - DISC)
    }
    assert.ok(pitch > 0, 'rotor ' + i + ' pushes air upwards')
  }
  craft.dispose()
})

test('the hoist cable leaves the airframe cleanly and the bay shows the load from above', () => {
  const craft = make('lifter')
  assert.deepEqual(lifterMounts.hoist, [0, 0, 0])
  const frame = meshOf(read(craft).still)
  const ray = new T.Raycaster()
  ray.far = 2.5
  // The cable may lean a little from the drum, in any direction.
  for (const lean of [0, 0.07, 0.14, 0.21])
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4
      const way = new T.Vector3(Math.sin(lean) * Math.cos(a), -Math.cos(lean), Math.sin(lean) * Math.sin(a))
      ray.set(way.clone().multiplyScalar(0.12), way)
      assert.equal(ray.intersectObject(frame).length, 0, 'cable fouls the frame, lean ' + lean)
    }
  // Straight down on to a 1.35 x 1.15 m crate hanging in the middle.
  ray.far = 20
  let seen = 0,
    all = 0
  for (let x = -0.66; x <= 0.67; x += 0.06)
    for (let z = -0.56; z <= 0.57; z += 0.06, all++) {
      ray.set(new T.Vector3(x, 5, z), new T.Vector3(0, -1, 0))
      if (!ray.intersectObject(frame).length) seen++
    }
  assert.ok(seen / all > 0.75, 'only ' + Math.round((100 * seen) / all) + '% of the load shows')
  craft.dispose()
})

test('a carried crate fits between the skids, under the release jaws', () => {
  const craft = make('lifter')
  const { y, scale } = lifterMounts.cargo
  const size = new T.Vector3(1.65, 1.29, 1.45).multiplyScalar(scale)
  const load = new T.Box3().setFromCenterAndSize(new T.Vector3(0, y, 0), size)
  const { still, corners } = read(craft)
  const triangle = new T.Triangle()
  for (const [a, b, c] of still)
    assert.ok(!load.intersectsTriangle(triangle.set(a, b, c)), 'crate cuts the airframe')
  assert.ok(load.max.y <= lifterMounts.hook[1], 'crate is above the jaws')
  assert.ok(load.min.y >= Math.min(...corners.map((c) => c.p.y)), 'crate hangs below the skids')
  craft.dispose()
})

test('beacons flash with the lamps, and a wreck loses its rotors', () => {
  const craft = make('lifter')
  const levels = (lamps) => {
    const seen = new Set()
    for (let i = 0; i < 80; i++) {
      craft.update(1 / 60, { throttle: 0.8, damage: 0, lamps })
      seen.add(craft.uniforms.uLamp.value[5])
    }
    return [...seen].sort((a, b) => a - b)
  }
  assert.deepEqual(levels(0), [0])
  assert.equal(levels(1).length, 2)
  const blur = craft.root.getObjectByName('rotor-blur')
  assert.ok(blur.visible)
  craft.update(1 / 60, { throttle: 0.8, damage: 1 })
  assert.ok(!blur.visible)
  for (let i = 1; i <= 6; i++) assert.equal(craft.uniforms.uPart.value[i].determinant(), 0)
  craft.dispose()
})
