/** Road vehicles: what they cost, what they collide as, and what their lamps do. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { Color, Object3D } from 'three'
import { makeCrafts } from '../src/strike/craft.ts'

// The blueprints are painted on a canvas, which Node has not got. Nothing needs to be drawn here.
const anything = () =>
  new Proxy(function () {}, {
    get: (_, key) =>
      key === Symbol.toPrimitive
        ? () => 0
        : key === 'data'
          ? new Uint8ClampedArray(4)
          : key === 'width'
            ? 0
            : anything(),
    apply: () => anything(),
    set: () => true,
  })
const context = () =>
  new Proxy(
    { getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) },
    { get: (t, key) => t[key] ?? anything(), set: (t, key, v) => ((t[key] = v), true) },
  )
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: context }) }

const make = makeCrafts({})
const body = (c) => c.root.getObjectByName('body').geometry
const ground = (c) => c.root.getObjectByName('contact').geometry
const lamps = (c) => {
  const [, head, tail, left, , right] = c.uniforms.uLamp.value
  return { head, tail, left, right }
}
const BRAKING = 14
/** Runs a craft for `steps` frames at 30 a second and notes the lamps after each. */
function drive(c, steps, state) {
  const seen = []
  for (let i = 0; i < steps; i++) {
    c.update(1 / 30, { throttle: 0.4, damage: 0, ...(typeof state === 'function' ? state(i) : state) })
    seen.push(lamps(c))
  }
  return seen
}

// Collision half sizes are game rules: these are the values from before the models were redrawn.
const road = [
  ['car', 0, [0.9544, 0.725, 2.33], 7, 4000],
  ['car', 1, [0.9293, 0.75, 2.04], 7, 4000],
  ['car', 2, [0.9794, 0.845, 2.26], 7, 4200],
  ['van', 0, [1.035, 1.16, 2.71], 7, 4000],
  ['pickup', 0, [0.985, 0.91, 2.64], 7, 4700],
  ['truck', 0, [1.27, 1.72, 4.15], 6, 4900],
]

test('road vehicles keep their bounds, moving parts and two draws', () => {
  for (const [name, variant, half, parts, budget] of road) {
    const c = make(name, variant)
    const label = `${name} ${variant}`
    assert.deepEqual(
      [c.half.x, c.half.y, c.half.z].map((v) => +v.toFixed(4)),
      half,
      label,
    )
    assert.equal(new Set(body(c).attributes.part.array).size, parts, `${label} moving parts`)
    assert.ok(body(c).index.count / 3 < budget, `${label} has ${body(c).index.count / 3} triangles`)
    const meshes = []
    c.root.traverse((o) => o.isMesh && meshes.push(o.name))
    assert.deepEqual(meshes, ['body', 'contact'], label)
    for (const v of body(c).attributes.position.array) assert.ok(Number.isFinite(v), label)
    c.dispose()
  }
})

test('the three car shapes still share their geometry by variant', () => {
  const [a, b, c, d] = [0, 1, 2, 3].map((v) => make('car', v))
  assert.equal(new Set([body(a), body(b), body(c)]).size, 3)
  assert.equal(body(a), body(d))
  assert.notEqual(a.uniforms.uTint.value.getHex(), d.uniforms.uTint.value.getHex())
  for (const x of [a, b, c, d]) x.dispose()
})

test('slowing and standing light the brakes; a parked car shows nothing', () => {
  for (const [name, variant] of road) {
    const c = make(name, variant)
    assert.ok(
      drive(c, 30, { throttle: 0 }).every((l) => l.tail < BRAKING && !l.left && !l.right),
      `${name} parked`,
    )
    assert.ok(
      drive(c, 30, { throttle: 0.4 }).every((l) => l.tail < BRAKING),
      `${name} cruising`,
    )
    const slowing = drive(c, 10, (i) => ({ throttle: 0.4 - i * 0.02 }))
    assert.equal(slowing.at(-1).tail, BRAKING, `${name} slowing`)
    assert.equal(drive(c, 30, { throttle: 0 }).at(-1).tail, BRAKING, `${name} standing`)
    assert.ok(drive(c, 40, { throttle: 0.4 }).at(-1).tail < BRAKING, `${name} moving off`)
    c.dispose()
  }
})

test('turning at junction speed blinks the lamp on that side only', () => {
  for (const [roll, on, off] of [
    [0.35, 'right', 'left'],
    [-0.35, 'left', 'right'],
  ]) {
    const c = make('car', 0)
    const seen = drive(c, 60, { throttle: 0.3, roll })
    assert.ok(
      seen.some((l) => l[on] > 0),
      `${on} never lit`,
    )
    assert.ok(
      seen.some((l) => l[on] === 0),
      `${on} never dark`,
    )
    assert.ok(seen.every((l) => l[off] === 0))
    // Wheel straight again: the signal cancels itself.
    assert.ok(
      drive(c, 90, { throttle: 0.3, roll: 0 })
        .slice(45)
        .every((l) => !l.left && !l.right),
    )
    // A fast bend is not a turning.
    assert.ok(drive(c, 60, { throttle: 1, roll }).every((l) => !l.left && !l.right))
    c.dispose()
  }
})

test('a wreck shows no brake lamps or signals', () => {
  const c = make('van', 0)
  drive(c, 20, { throttle: 0.4 })
  const seen = drive(c, 30, { throttle: 0, roll: 0.35, damage: 1 })
  assert.ok(seen.every((l) => l.tail < BRAKING && !l.left && !l.right))
  c.dispose()
})

test('lamps light the road at night, once, and not from a wreck', () => {
  const reach = (c) => {
    ground(c).computeBoundingBox()
    const { min, max } = ground(c).boundingBox
    return { ahead: -min.z, behind: max.z }
  }
  const c = make('car', 0)
  const day = ground(c)
  const half = c.half.z
  assert.ok(reach(c).ahead < half * 1.5)
  drive(c, 2, { lamps: 1 })
  assert.ok(reach(c).ahead > half + 6, 'headlamp pool')
  assert.ok(reach(c).behind > half + 1, 'tail glow')
  drive(c, 2, { lamps: 1, damage: 1 })
  assert.equal(ground(c), day, 'wreck')
  drive(c, 2, { lamps: 0 })
  assert.equal(ground(c), day)
  c.dispose()

  // The convoy brings its own headlamp pool, so only the tail glow is added under it.
  const led = make('van', 0)
  const pool = new Object3D()
  pool.name = 'headlights'
  led.root.add(pool)
  drive(led, 2, { lamps: 1 })
  assert.ok(reach(led).ahead < led.half.z * 1.5, 'no second pool')
  assert.ok(reach(led).behind > led.half.z + 1)
  led.dispose()
})

test('the light on the road fades out under a bright sky, even with the lamps on', () => {
  const c = make('van', 0)
  const mesh = c.root.getObjectByName('contact')
  const shader = { uniforms: {}, fragmentShader: '#include <common>\n#include <fog_fragment>' }
  mesh.material.onBeforeCompile(shader)
  assert.ok(shader.fragmentShader.includes('*=uDark'))
  // The haze colours of the day, dusk, storm and night skies.
  const [day, dusk, storm, night] = ['#a9c3d8', '#a39397', '#6d7a83', '#2f4152'].map((colour) => {
    mesh.onBeforeRender(null, { fog: { color: new Color(colour) } })
    return shader.uniforms.uDark.value
  })
  assert.equal(day, 0)
  assert.ok(dusk > 0.2 && dusk < 0.8, `dusk ${dusk}`)
  assert.equal(storm, 1)
  assert.equal(night, 1)
  c.dispose()
})

test('other craft keep their plain contact shadow', () => {
  const c = make('launcher', 0)
  const before = ground(c)
  drive(c, 2, { lamps: 1 })
  assert.equal(ground(c), before)
  assert.notEqual(c.root.getObjectByName('contact').scale.x, 1)
  c.dispose()
})

// Channel 4 is jet heat in the shared paint shader: anything on it glows orange.
test('no road vehicle lamp is wired to the jet heat channel', () => {
  for (const [name, variant] of road) {
    const c = make(name, variant)
    const surf = body(c).attributes.surf
    const channels = new Set(Array.from({ length: surf.count }, (_, i) => surf.getZ(i)))
    assert.ok(!channels.has(4), name)
    for (const lamp of [1, 2, 3, 5]) assert.ok(channels.has(lamp), `${name} lamp ${lamp}`)
    c.dispose()
  }
})
