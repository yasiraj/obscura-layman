// Parked cars and planted trees: they stay on the ground they had, restore what they borrow, and their shader
// edits still find their places in this version of three.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { makeCarShape, STYLES } from '../src/strike/metro/parked-shape.ts'
import { makeNearCars } from '../src/strike/metro/parked.ts'
import { makeForms } from '../src/strike/metro/foliage.ts'
import { makeVegetation } from '../src/strike/metro/vegetation.ts'

test('every parked silhouette stays on the ground a parked car covers', () => {
  // The game blocks 0.92 by 2.2 metres either way of a parked car. Only the mirrors reach past that.
  for (const [detail, wide, budget] of [
    ['tiny', 0.93, 60],
    ['far', 0.93, 150],
    ['near', 1.06, 1600],
  ]) {
    const { geometry, shapes, vertices, triangles } = makeCarShape(detail),
      data = shapes.image.data
    assert.ok(triangles <= budget, `${detail}: ${triangles} triangles`)
    assert.equal(geometry.index.count, triangles * 3)
    assert.equal(data.length, vertices * STYLES.length * 2 * 4)
    const seen = new Set()
    for (let s = 0; s < STYLES.length; s++) {
      let top = 0,
        sum = 0
      for (let v = 0; v < vertices; v++) {
        const [x, y, z] = data.subarray((s * 2 * vertices + v) * 4, (s * 2 * vertices + v) * 4 + 3),
          normal = data.subarray(((s * 2 + 1) * vertices + v) * 4, ((s * 2 + 1) * vertices + v) * 4 + 3)
        assert.ok(
          Math.abs(x) <= wide && Math.abs(z) <= 2.22 && y >= -0.001 && y <= 1.8,
          `${detail} ${STYLES[s]}: ${x},${y},${z}`,
        )
        assert.ok(Math.abs(Math.hypot(...normal) - 1) < 1e-3, `${detail} ${STYLES[s]}: normal ${normal}`)
        top = Math.max(top, y)
        sum += y + z * 3.1
      }
      seen.add(`${top.toFixed(2)}:${sum.toFixed(1)}`)
    }
    assert.equal(seen.size, STYLES.length, `${detail}: silhouettes differ`)
    geometry.dispose()
    shapes.dispose()
  }
})

/** Parked cars as the streets hand them over: tiles of one plain instanced body. */
function street() {
  const body = new T.BoxGeometry(1.8, 1.2, 4.4),
    solid = new T.MeshStandardMaterial(),
    root = new T.Group(),
    streets = new T.Group(),
    m = new T.Matrix4(),
    q = new T.Quaternion(),
    meshes = [-1, 1].map((half) => {
      const mesh = new T.InstancedMesh(body, solid, 200)
      for (let i = 0; i < 200; i++) {
        m.compose(
          new T.Vector3(half * (4 + (i % 10) * 5), 0.05, (Math.floor(i / 10) - 10) * 7),
          q.setFromAxisAngle(new T.Vector3(0, 1, 0), i * 0.7),
          new T.Vector3(1, 1.05, 0.95),
        )
        mesh.setMatrixAt(i, m)
        mesh.setColorAt(i, new T.Color('#a9adb1'))
      }
      mesh.computeBoundingSphere()
      mesh.name = 'parked'
      streets.add(mesh)
      return mesh
    })
  root.userData.lean = false
  root.add(streets)
  const originals = meshes.map((o) => o.instanceMatrix.array.slice())
  const cars = makeNearCars(meshes)
  streets.add(cars.mesh)
  return { body, solid, root, meshes, originals, cars }
}
const under = (mesh) => mesh.children.filter((o) => o.name === 'parked contact')
const distant = (mesh) => mesh.children.find((o) => o.name === 'parked distant')
/** Every car drawn, however it is drawn, as its place and colour in one line. */
function drawn(meshes, near) {
  const out = []
  for (const mesh of [...meshes, ...meshes.map(distant), near].filter(Boolean))
    for (let i = 0; i < mesh.count; i++)
      out.push(
        [
          ...mesh.instanceMatrix.array.slice(i * 16, i * 16 + 16),
          ...mesh.instanceColor.array.slice(i * 3, i * 3 + 3),
        ].join(),
      )
  return out.sort()
}

test('every car is drawn exactly once, where and in the colour it was', () => {
  const { body, solid, meshes, originals, cars } = street(),
    planned = drawn(meshes)
  assert.equal(planned.length, 400)
  cars.update(new T.Vector3(0, 2, 0))
  assert.equal(cars.mesh.count, 32)
  assert.deepEqual(drawn(meshes, cars.mesh), planned)
  for (const o of meshes) {
    assert.notEqual(o.geometry, body)
    assert.notEqual(o.material, solid)
    const [soft] = under(o)
    assert.ok(
      soft.visible && soft.instanceMatrix === o.instanceMatrix && soft.count === o.count && !soft.castShadow,
    )
    assert.equal(distant(o).visible, false, 'none is far away from here')
  }
  // Some near and some far: the far ones move to the simple body, one by one.
  cars.update(new T.Vector3(180, 2, 0))
  assert.equal(cars.mesh.count, 0)
  assert.deepEqual(drawn(meshes, cars.mesh), planned)
  const [left, right] = meshes
  assert.equal(left.count, 0)
  assert.ok(right.count > 0 && distant(right).count > 0)
  assert.equal(right.count + distant(right).count, 200)
  assert.ok(distant(left).geometry.index.count < left.geometry.index.count / 2)
  assert.equal(under(distant(left))[0].count, 200)
  cars.update(new T.Vector3(0, 900, 0))
  assert.equal(cars.mesh.count + meshes[0].count + meshes[1].count, 0)
  assert.deepEqual(drawn(meshes, cars.mesh), planned)
  cars.dispose()
  meshes.forEach((o, k) => {
    assert.equal(o.count, 200)
    assert.deepEqual(o.instanceMatrix.array, originals[k])
    assert.equal(o.children.length, 0)
  })
})

test('the camera decides which cars are drawn in full', () => {
  const { meshes, cars } = street(),
    scene = new T.Scene(),
    camera = new T.PerspectiveCamera(48, 16 / 9, 0.5, 5000)
  camera.position.set(0, 2, 0)
  camera.lookAt(0, 2, -10)
  camera.updateMatrixWorld()
  cars.mesh.onBeforeRender(null, scene, camera)
  cars.update(camera.position)
  assert.ok(cars.mesh.count > 0)
  for (let i = 0; i < cars.mesh.count; i++)
    assert.ok(cars.mesh.instanceMatrix.array[i * 16 + 14] < 15, 'nothing from behind the camera')
  // Cars well behind the camera need no more than the simple body; those ahead keep the better one.
  for (const o of meshes) {
    const far = distant(o)
    assert.ok(far.count > 0)
    for (let i = 0; i < far.count; i++) assert.ok(far.instanceMatrix.array[i * 16 + 14] > 0)
    for (let i = 0; i < o.count; i++) assert.ok(o.instanceMatrix.array[i * 16 + 14] <= 41)
  }
  // From high up through a long lens a car is large in the picture again.
  camera.position.set(0, 805, 0)
  camera.fov = 1.6
  camera.updateProjectionMatrix()
  camera.lookAt(0, 0, -0.01)
  camera.updateMatrixWorld()
  cars.mesh.onBeforeRender(null, scene, camera)
  cars.update(camera.position)
  assert.ok(cars.mesh.count > 0)
  // And through a short one it is not.
  camera.fov = 40
  camera.updateProjectionMatrix()
  cars.mesh.onBeforeRender(null, scene, camera)
  cars.update(camera.position)
  assert.equal(cars.mesh.count, 0)
  assert.equal(meshes.length, 2)
  cars.dispose()
})

test('Low keeps the plain far cars and draws fewer in full', () => {
  const { body, solid, root, meshes, cars } = street(),
    eye = new T.Vector3(0, 2, 0)
  cars.update(eye)
  const fine = cars.mesh.geometry.index.count
  cars.update(new T.Vector3(180, 2, 0))
  root.userData.lean = true
  const planned = drawn(meshes, cars.mesh)
  cars.update(eye)
  assert.equal(cars.mesh.count, 24)
  assert.deepEqual(drawn(meshes, cars.mesh), planned)
  assert.equal(meshes[0].count + meshes[1].count + cars.mesh.count, 400)
  assert.ok(cars.mesh.geometry.index.count < fine / 4)
  assert.ok(cars.mesh.material.isMeshStandardMaterial && !cars.mesh.material.isMeshPhysicalMaterial)
  for (const o of meshes) {
    assert.equal(o.geometry, body)
    assert.equal(o.material, solid)
    assert.equal(under(o)[0].visible, false)
    assert.equal(distant(o).visible, false)
  }
  cars.dispose()
})

test('parked cars give back what they borrowed, once', () => {
  const { body, solid, meshes, cars } = street()
  cars.update(new T.Vector3(0, 2, 0))
  let freed = 0
  for (const g of [meshes[0].geometry, cars.mesh.geometry]) g.addEventListener('dispose', () => freed++)
  cars.dispose()
  cars.dispose()
  assert.equal(freed, 2)
  for (const o of meshes) {
    assert.equal(o.geometry, body)
    assert.equal(o.material, solid)
    assert.equal(under(o).length, 0)
  }
})

/** Runs a material's shader edits on three's own source and returns it. */
function compiled(material, library) {
  const shader = {
    uniforms: {},
    vertexShader: T.ShaderLib[library].vertexShader,
    fragmentShader: T.ShaderLib[library].fragmentShader,
  }
  material.onBeforeCompile(shader)
  return shader
}
const holds = (text, parts) => parts.forEach((part) => assert.ok(text.includes(part), `missing: ${part}`))

test('parked car shaders still find their places', () => {
  const { meshes, cars } = street()
  cars.update(new T.Vector3(0, 2, 0))
  const near = compiled(cars.mesh.material, 'physical')
  holds(near.vertexShader, [
    'carStyle()*2+1',
    'vec3 transformed=texelFetch',
    'if(kind>.5)vColor.rgb',
    'vWorld=(',
  ])
  holds(near.fragmentShader, [
    'int made=',
    'float roughnessFactor=rough',
    'metalnessFactor=metal',
    'material.clearcoat*=gloss',
    'clearcoatRadiance*=',
    'lampPower>.01',
    'Gaps round the doors',
  ])
  const far = compiled(meshes[0].material, 'standard')
  holds(far.fragmentShader, ['Wheel arches', 'lampPower>.01'])
  holds(compiled(cars.mesh.customDepthMaterial, 'depth').vertexShader, [
    'vec3 transformed=texelFetch',
    'int carStyle()',
  ])
  holds(compiled(under(meshes[0])[0].material, 'basic').vertexShader, [
    'uniform vec2 drop',
    'mvPosition.xz+=drop',
  ])
  cars.dispose()
})

test('trees keep their planned places, thin their shadows and free everything', () => {
  const data = []
  for (let i = 0; i < 60; i++)
    data.push((i % 10) * 9 - 40, 0.2, Math.floor(i / 10) * 9 - 20, 1, i % 6, (i * 0.137) % 1)
  const trees = new Float32Array(data),
    planned = trees.slice(),
    map = new T.Texture()
  const plan = { trees, palette: { trees: ['#4c7a30', '#1f4a2c', '#62873a', '#315a32', '#d5854d', '#8f7a35'] } }
  const ctx = {
    assets: { material: { tree_leaves_col: map, tree_leaves_nor: map } },
    sky: { state: { direction: new T.Vector3(0.4, 0.8, 0.3) } },
  }
  const vegetation = makeVegetation(plan, ctx)
  const meshes = vegetation.root.children,
    m = new T.Matrix4(),
    at = new T.Vector3(),
    places = new Set()
  for (const mesh of meshes)
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m)
      at.setFromMatrixPosition(m)
      places.add(`${at.x.toFixed(2)},${at.z.toFixed(2)}`)
    }
  assert.equal(places.size, 60)
  for (let i = 0; i < trees.length; i += 6)
    assert.ok(places.has(`${trees[i].toFixed(2)},${trees[i + 2].toFixed(2)}`))
  assert.deepEqual(trees, planned)
  vegetation.update(2, new T.Vector3(0, 10, 0), false)
  for (const mesh of meshes) {
    const g = mesh.geometry,
      full = g.drawRange.count
    assert.ok(full > 0 && full <= g.index.count)
    mesh.onBeforeShadow(null, mesh, null, null, g)
    assert.ok(g.drawRange.count <= full && g.drawRange.count >= Math.min(full, g.userData.fixed))
    mesh.onAfterShadow(null, mesh, null, null, g)
    assert.equal(g.drawRange.count, full)
  }
  // Low leaves the boughs out, and High puts them back.
  const full = () => {
    vegetation.update(2, new T.Vector3(0, 2, 0), false)
    return meshes.find((o) => o.geometry.userData.boughs)?.geometry
  }
  const crown = full()
  assert.ok(crown, 'a broadleaf crown is close enough to be drawn whole')
  const whole = crown.drawRange.count
  vegetation.update(2, new T.Vector3(0, 2, 0), true)
  assert.equal(crown.drawRange.count, whole - crown.userData.boughs)
  full()
  assert.equal(crown.drawRange.count, whole)
  const leaves = compiled(meshes[0].material, 'lambert'),
    shade = compiled(meshes[0].customDepthMaterial, 'depth')
  holds(leaves.vertexShader, ['treeLively>.5', 'textureLod(lampMap', 'vTone=mix', 'mvPosition.xy+=spray'])
  holds(leaves.fragmentShader, ['mix(vTone', 'indirectDiffuse*=', '*vLamp', 'dotNL = saturate( ( dot'])
  holds(shade.vertexShader, ['treeLively', 'mvPosition.xy+=spray*1.2'])
  assert.ok('lampMap' in leaves.uniforms && 'lampPower' in leaves.uniforms)
  let freed = 0
  for (const mesh of meshes) mesh.material.addEventListener('dispose', () => freed++)
  vegetation.dispose()
  assert.equal(freed, meshes.length)
})

test('only the full broadleaf and blossom crowns draw boughs', () => {
  const forms = makeForms()
  forms.forEach((shapes, species) =>
    shapes.forEach((form) => {
      const [full, ...rest] = form.levels
      if (species === 0 || species === 4) assert.equal(full.userData.boughs, 4 * 18)
      else assert.ok(!full.userData.boughs)
      for (const level of rest) assert.ok(!level.userData.boughs)
      assert.ok(full.attributes.position.count < 65536)
      for (const level of form.levels) assert.ok(level.drawRange.count <= level.index.count)
      form.levels.forEach((g) => g.dispose())
    }),
  )
})
