// The first-person hands, without a GPU: geometry is sound, the sight lines up, motion stays finite, nothing leaks.
import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
const { outputFiles } = await build({
  stdin: {
    contents: `export * as T from 'three'; export { makeHands } from './src/strike/raids/hands.ts'; export { makeKit } from './src/strike/raids/hands/kits.ts'`,
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  write: false,
})
const { T, makeHands, makeKit } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
)
const kinds = ['carbine', 'compact', 'sidearm']
const still = {
  weapon: 'carbine',
  time: 1,
  aim: 0,
  pace: 0,
  stride: 0,
  sprint: 0,
  recoil: 0,
  flash: 0,
  reload: -1,
  lower: 0,
  swayX: 0,
  swayY: 0,
  lean: 0,
  torch: false,
  night: false,
}
const hands = makeHands()
const hold = (pose, seconds = 1.5, step = 1 / 60) => {
  for (let t = 0; t < seconds; t += step) hands.update({ ...still, ...pose }, step)
  hands.root.updateMatrixWorld(true)
}
const made = new Map()
const makeKitOnce = (k) => made.get(k) ?? made.set(k, makeKit(k)).get(k)
const part = (name) => hands.root.getObjectByName(name)
const meshes = (all = false) => {
  const out = []
  hands.root.traverse((o) => o.isMesh && (all || o.visible) && out.push(o))
  return out
}
const finite = () => {
  hands.root.updateMatrixWorld(true)
  hands.root.traverse((o) =>
    assert.ok(o.matrixWorld.elements.every(Number.isFinite), `${o.name} moved to nowhere`),
  )
}

test('every shape has finite points, unit normals and complete skinning', () => {
  for (const weapon of kinds) {
    hold({ weapon }, 0.1)
    for (const m of meshes(true)) {
      const { position, normal, skinWeight } = m.geometry.attributes
      assert.ok(position.count > 0, m.name)
      assert.ok(position.array.every(Number.isFinite), `${m.name} has a broken point`)
      if (normal)
        for (let i = 0; i < normal.count; i += 7)
          assert.ok(
            Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 0.02,
            `${m.name} normal ${i}`,
          )
      if (skinWeight)
        for (let i = 0; i < skinWeight.count; i += 5) {
          const sum = skinWeight.getX(i) + skinWeight.getY(i) + skinWeight.getZ(i) + skinWeight.getW(i)
          assert.ok(Math.abs(sum - 1) < 1e-4)
        }
    }
  }
})

test('the sight glass is centred and square to the view when aimed', () => {
  for (const weapon of kinds) {
    hold({ weapon, aim: 1, time: 0 }, 2.5)
    const glass = part('glass'),
      at = glass.getWorldPosition(new T.Vector3()),
      forward = new T.Vector3(0, 0, -1).transformDirection(glass.matrixWorld)
    assert.ok(Math.hypot(at.x, at.y) < 0.0015, `${weapon} glass is off centre: ${at.toArray()}`)
    assert.ok(at.z < -0.1, `${weapon} glass is too close`)
    // The reticle follows this direction; 0.004 rad is about four pixels at 900 lines.
    assert.ok(Math.hypot(forward.x, forward.y) < 0.004, `${weapon} reticle is off centre: ${forward.toArray()}`)
  }
})

test('all kits stay clear of the middle of the view at the hip, and drop away when lowered', () => {
  for (const weapon of kinds) {
    hold({ weapon }, 2)
    const high = part('glass').getWorldPosition(new T.Vector3())
    assert.ok(high.y < -0.03 && high.x > 0.03, `${weapon} blocks the view`)
    hold({ weapon, lower: 1 }, 2)
    assert.ok(part('glass').getWorldPosition(new T.Vector3()).y < high.y - 0.12, `${weapon} does not lower`)
  }
})

test('fingers close round the kit and their bones never run through it', () => {
  const ray = new T.Raycaster(),
    ways = [
      [0.31, 0.83, 0.47],
      [-0.72, 0.29, 0.63],
      [0.53, -0.38, -0.76],
      [-0.44, 0.61, -0.66],
      [0.87, 0.21, -0.45],
    ].map((w) => new T.Vector3(...w).normalize())
  // Net faces crossed on the way out: zero outside, one or more inside any solid.
  // Five rays vote, because a single one can graze the edge two faces share and miscount.
  const inside = (p, solid) =>
    ways.filter((way) => {
      ray.set(p, way)
      return ray.intersectObjects(solid).reduce((n, h) => n + (h.face.normal.dot(way) > 0 ? 1 : -1), 0) > 0
    }).length > 2
  // The vote itself has to work: the middle of the grip is inside, a point beside it is not.
  const grip = [new T.Mesh(makeKitOnce('sidearm').body, new T.MeshBasicMaterial({ side: T.DoubleSide }))]
  assert.ok(
    inside(new T.Vector3(0.001, -0.08, 0.042), grip) && !inside(new T.Vector3(0.05, -0.08, 0.042), grip),
  )
  for (const weapon of kinds) {
    const kit = makeKitOnce(weapon),
      both = new T.MeshBasicMaterial({ side: T.DoubleSide }),
      solid = [kit.body, kit.mag, kit.bolt].map((g) => new T.Mesh(g, both))
    const curl = kit.left.grip.fingers.reduce((s, f) => s + f[1] + f[2] + f[3], 0)
    assert.ok(curl > 3, `${weapon} support hand is not closed: ${curl.toFixed(2)}`)
    hold({ weapon }, 2)
    const back = part('kit').matrixWorld.clone().invert(),
      hits = []
    for (const name of ['left-hand', 'right-hand'])
      part(name)
        .skeleton.bones.slice(2)
        .forEach((b, i) => {
          for (const z of i % 3 === 2 ? [0, -0.009, -0.018] : [0, -0.01]) {
            const p = new T.Vector3(0, 0, z).applyMatrix4(b.matrixWorld).applyMatrix4(back)
            if (inside(p, solid)) hits.push(`${name} digit ${(i / 3) | 0} joint ${i % 3} at ${z}`)
          }
        })
    assert.deepEqual(hits, [], weapon)
  }
})

test('a reload carries the magazine out with the hand and brings it home', () => {
  for (const weapon of kinds) {
    hold({ weapon }, 1.5)
    const palm = part('left-hand').skeleton.bones[1]
    let far = 0,
      gap = 0,
      last = null,
      jump = 0
    for (let r = 0; r <= 1; r += 1 / 150) {
      hands.update({ ...still, weapon, reload: r }, 1 / 60)
      const mag = part('mag')
      far = Math.max(far, mag.position.length())
      const now = palm.position.clone()
      if (last) jump = Math.max(jump, now.distanceTo(last))
      last = now
      if (r > 0.21 && r < 0.6) {
        const inGun = now
          .clone()
          .sub(part('kit').parent.position)
          .applyQuaternion(part('kit').parent.quaternion.clone().invert())
        const local = inGun.sub(mag.position).applyQuaternion(mag.quaternion.clone().invert())
        const home = makeKitOnce(weapon).onMag.at
        gap = Math.max(gap, local.distanceTo(home))
      }
      finite()
    }
    assert.ok(far > 0.15, `${weapon} magazine never leaves`)
    assert.ok(gap < 0.002, `${weapon} hand slips on the magazine by ${gap}`)
    assert.ok(jump < 0.045, `${weapon} hand jumps ${jump.toFixed(3)} m in one step`)
    hold({ weapon }, 0.3)
    assert.ok(part('mag').position.length() < 1e-6, `${weapon} magazine is not seated`)
  }
})

test('a shot kicks back, shows its flash and settles again', () => {
  for (const weapon of kinds) {
    hold({ weapon }, 2)
    const gun = part('kit').parent,
      home = gun.position.clone()
    assert.equal(part('flash').visible, false)
    let back = 0
    for (let i = 0; i < 6; i++) {
      hands.update({ ...still, weapon, recoil: 1 - i / 6, flash: i ? 0 : 1 }, 1 / 60)
      if (!i) assert.equal(part('flash').visible, true)
      back = Math.max(back, gun.position.z - home.z)
    }
    assert.ok(back > 0.006, `${weapon} kick ${back}`)
    hold({ weapon }, 2)
    assert.ok(gun.position.distanceTo(home) < 0.0005)
  }
})

test('motion agrees at 20, 60 and 144 steps a second and survives bad input', () => {
  const ends = [20, 60, 144].map((rate) => {
    hold({}, 2)
    for (let i = 0; i < rate / 2; i++) hands.update({ ...still, sprint: 1, pace: 1, swayX: 0.8 }, 1 / rate)
    return part('kit').parent.position.clone()
  })
  assert.ok(ends[0].distanceTo(ends[1]) < 0.004 && ends[2].distanceTo(ends[1]) < 0.004)
  for (const dt of [0, 5, -1, NaN]) {
    hands.update({ ...still, swayX: 40, swayY: -40, recoil: 9, lean: 5 }, dt)
    finite()
  }
})

test('the whole model stays within its draw budget', () => {
  for (const weapon of kinds) {
    hold({ weapon, flash: 1 }, 0.2)
    const list = meshes()
    assert.ok(list.length <= 10, `${list.length} draws`)
    const faces = list.reduce(
      (s, m) => s + (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3,
      0,
    )
    assert.ok(faces < 150000, `${weapon} ${faces} triangles`)
  }
})

test('dispose releases every shape, material and texture once', () => {
  const seen = new Map(),
    watch = (o) => {
      if (seen.has(o)) return
      seen.set(o, 0)
      o.addEventListener('dispose', () => seen.set(o, seen.get(o) + 1))
    }
  for (const weapon of kinds) {
    hold({ weapon }, 0.05)
    for (const m of meshes(true)) {
      watch(m.geometry)
      watch(m.material)
      if (m.material.map) watch(m.material.map)
    }
  }
  const camera = new T.Group()
  camera.add(hands.root)
  hands.dispose()
  hands.dispose()
  assert.equal(camera.children.length, 0)
  assert.ok(seen.size > 12)
  for (const [o, n] of seen) assert.equal(n, 1, `${o.type ?? o.constructor.name} was released ${n} times`)
})
