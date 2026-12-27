import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { makeFigure, strideLength } from '../src/strike/raids/figures.ts'
import { bone, outfits, rest } from '../src/strike/raids/figures/shapes.ts'

const roles = ['guard', 'officer', 'hostage', 'partner', 'civilian']
const still = {
  time: 2,
  stride: 0,
  pace: 0,
  aim: 0,
  pitch: 0,
  crouch: 0,
  surrender: 0,
  bound: 0,
  down: 0,
  flinch: 0,
  flash: 0,
  talk: 0,
}
const parts = (f) => {
  const skins = []
  f.root.traverse((o) => o.isSkinnedMesh && skins.push(o))
  return { near: skins[0], far: skins[1], bones: skins[0].skeleton.boneMatrices }
}
/** Hold a pose long enough to arrive in it */
const hold = (f, pose, seconds = 1.5) => {
  const p = { ...still, ...pose }
  for (let t = 0; t < seconds; t += 1 / 60) f.update({ ...p, time: p.time + t }, 1 / 60)
}
const at = (m, i, p = rest[i]) =>
  new T.Vector3(p.x, p.y, p.z).applyMatrix4(new T.Matrix4().fromArray(m, i * 16))
const joint = (f, name) => at(parts(f).bones, bone[name])
/** The skinned shape, as the graphics card will draw it */
function cloud(mesh) {
  const g = mesh.geometry,
    m = mesh.skeleton.boneMatrices,
    p = g.attributes.position.array,
    j = g.attributes.skinIndex.array,
    w = g.attributes.skinWeight.array
  const low = new T.Vector3(9, 9, 9),
    high = new T.Vector3(-9, -9, -9),
    v = new T.Vector3()
  for (let i = 0; i < p.length / 3; i++) {
    const a = p[i * 3],
      b = p[i * 3 + 1],
      c = p[i * 3 + 2]
    v.set(0, 0, 0)
    for (let k = i * 4; k < i * 4 + 4; k++) {
      const o = j[k] * 16,
        q = w[k] / 255
      if (q)
        v.set(
          v.x + q * (m[o] * a + m[o + 4] * b + m[o + 8] * c + m[o + 12]),
          v.y + q * (m[o + 1] * a + m[o + 5] * b + m[o + 9] * c + m[o + 13]),
          v.z + q * (m[o + 2] * a + m[o + 6] * b + m[o + 10] * c + m[o + 14]),
        )
    }
    low.min(v)
    high.max(v)
  }
  return new T.Box3(low, high)
}

test('every role stands on the ground at a human height, in two draws, with sound skinning', () => {
  for (const role of roles)
    for (const variant of [0, 1, 2, 3]) {
      const f = makeFigure(role, variant)
      hold(f, {}, 0.1)
      const { near, far } = parts(f)
      for (const mesh of [near, far]) {
        const g = mesh.geometry
        assert.ok(
          g.index.count / 3 < (mesh === near ? 62000 : 13000),
          `${role} ${variant}: ${g.index.count / 3} triangles`,
        )
        for (let i = 0; i < g.attributes.skinWeight.count; i += 7) {
          let sum = 0
          for (let c = 0; c < 4; c++) sum += g.attributes.skinWeight.array[i * 4 + c]
          assert.equal(sum, 255, 'shares add up exactly, or faces tear')
        }
      }
      const box = cloud(near),
        scale = f.root.children[0].scale.x
      assert.ok(box.min.y * scale > -0.02 && box.min.y * scale < 0.03, `${role} ${variant} feet ${box.min.y}`)
      assert.ok(
        box.max.y * scale > 1.66 && box.max.y * scale < 1.88,
        `${role} ${variant} top ${box.max.y * scale}`,
      )
      f.dispose()
    }
})

test('poses stay whole numbers of limbs: no stretched bones, nothing through the floor', () => {
  const poses = [
    {},
    { aim: 1 },
    { aim: 1, pitch: 0.6 },
    { aim: 1, pitch: -0.7 },
    { crouch: 1 },
    { crouch: 1, aim: 1 },
    { surrender: 1 },
    { surrender: 1, crouch: 1 },
    { bound: 1 },
    { bound: 1, crouch: 1 },
    { down: 0.3 },
    { down: 0.6 },
    { down: 1 },
    { flinch: 1 },
    { talk: 1 },
    { pace: 1, stride: 2 },
    { pace: 0.6, crouch: 1, stride: 4 },
  ]
  for (const role of roles)
    for (const variant of [0, 1]) {
      const f = makeFigure(role, variant)
      for (const pose of poses) {
        const label = role + variant + JSON.stringify(pose)
        hold(f, pose, 1)
        const m = parts(f).bones
        assert.ok(m.every(Number.isFinite), label)
        for (const s of 'RL')
          for (const [a, b] of [
            ['arm', 'fore'],
            ['fore', 'hand'],
            ['thigh', 'shin'],
            ['shin', 'foot'],
          ]) {
            const long = joint(f, a + s).distanceTo(joint(f, b + s)),
              want = rest[bone[a + s]].distanceTo(rest[bone[b + s]])
            assert.ok(Math.abs(long - want) < 0.03, `${label} ${a + s} ${long} ${want}`)
          }
        const low = cloud(parts(f).far).min.y
        assert.ok(low > -0.075, `${label} sinks to ${low}`)
      }
      f.dispose()
    }
})

test('aim, surrender, restraint and rescue can be told apart by where the hands are', () => {
  const g = makeFigure('guard', 0)
  hold(g, { aim: 1 })
  const muzzle = () => at(parts(g).bones, bone.gun, new T.Vector3(0, 0.055, -0.58)),
    grip = () => at(parts(g).bones, bone.gun, new T.Vector3())
  let line = muzzle().sub(grip()).normalize()
  assert.ok(line.z < -0.99, 'level aim points along -Z')
  assert.ok(
    joint(g, 'handR').distanceTo(grip()) < 0.13 &&
      joint(g, 'handL').distanceTo(at(parts(g).bones, bone.gun, new T.Vector3(0, 0.03, -0.3))) < 0.14,
    'both hands on the weapon',
  )
  hold(g, { aim: 1, pitch: 0.4 })
  line = muzzle()
    .sub(at(parts(g).bones, bone.gun, new T.Vector3(0, 0.055, 0)))
    .normalize()
  assert.ok(Math.abs(Math.asin(line.y) - 0.4) < 0.03, 'pitch up is positive')
  hold(g, { surrender: 1 })
  for (const h of ['handR', 'handL']) assert.ok(joint(g, h).y > 1.6, 'hands above the shoulders')
  assert.ok(grip().y < 0.1, 'weapon on the floor')
  hold(g, { bound: 1 })
  assert.ok(
    joint(g, 'handR').distanceTo(joint(g, 'handL')) < 0.11 && joint(g, 'handR').z > 0.1,
    'wrists together behind the back',
  )
  g.dispose()
  const h = makeFigure('hostage', 0)
  hold(h, { bound: 1, crouch: 1 })
  assert.ok(joint(h, 'head').y < 1.15 && joint(h, 'handR').distanceTo(joint(h, 'handL')) < 0.11)
  hold(h, {})
  assert.ok(
    joint(h, 'head').y > 1.5 && joint(h, 'handR').distanceTo(joint(h, 'handL')) > 0.35,
    'freed: standing, hands apart',
  )
  h.dispose()
})

test('a dropped weapon stays where it fell', () => {
  const g = makeFigure('guard', 1),
    spot = () =>
      at(parts(g).bones, bone.gun, new T.Vector3())
        .multiplyScalar(g.root.children[0].scale.x)
        .applyMatrix4(g.root.matrixWorld)
  g.root.position.set(4, 0, -3)
  hold(g, { surrender: 1 })
  g.root.updateMatrixWorld(true)
  const before = spot()
  g.root.position.x += 0.8
  g.root.rotation.y = 1
  hold(g, { surrender: 1 }, 0.1)
  g.root.updateMatrixWorld(true)
  assert.ok(before.distanceTo(spot()) < 0.01)
  g.dispose()
})

test('planted feet do not slide when the body travels strideLength per turn of the stride', () => {
  for (const pace of [0.3, 0.7, 1]) {
    const f = makeFigure('civilian', 0),
      scale = f.root.children[0].scale.x
    let phase = 0,
      moved = 0,
      worst = 0,
      last = null
    for (let i = 0; i < 240; i++) {
      phase += 0.05
      moved += (0.05 / (Math.PI * 2)) * strideLength(pace)
      f.update({ ...still, pace, stride: phase, time: i / 60 }, 1 / 60)
      const a = joint(f, 'footR'),
        z = a.z - moved
      const planted = a.y < rest[bone.footR].y + 0.004
      if (i > 60 && planted && last !== null) worst = Math.max(worst, Math.abs(z - last) * scale)
      last = planted ? z : null
    }
    assert.ok(worst < 0.004, `pace ${pace}: ${worst} m a frame`)
    f.dispose()
  }
})

test('the root is left alone, people differ, and disposal frees shared parts', () => {
  assert.equal(outfits(), 0)
  const a = makeFigure('guard', 0),
    b = makeFigure('guard', 0),
    c = makeFigure('civilian', 1)
  a.root.position.set(3, 1, 2)
  a.root.rotation.y = 0.7
  a.root.visible = false
  hold(a, { aim: 1, flash: 1 }, 0.1)
  assert.deepEqual([a.root.position.toArray(), a.root.rotation.y, a.root.visible], [[3, 1, 2], 0.7, false])
  assert.equal(parts(a).near.geometry, parts(b).near.geometry, 'same outfit, same geometry')
  assert.notEqual(parts(a).near.geometry, parts(c).near.geometry)
  let freed = 0
  parts(a).near.geometry.addEventListener('dispose', () => freed++)
  a.dispose()
  a.dispose()
  assert.equal(freed, 0)
  b.dispose()
  assert.equal(freed, 1)
  c.dispose()
  assert.equal(outfits(), 0)
  a.update(still, 0.016)
})
