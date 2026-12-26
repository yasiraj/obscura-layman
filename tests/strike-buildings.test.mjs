import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { cities } from '../src/strike/metro/atlas.ts'
import { BACK, Face, FRONT, makeFacades, makeState, themes } from '../src/strike/metro/facades.ts'
import { signHead } from '../src/strike/metro/building-fabric.ts'
import { halves, Mesher, rect, rooftop } from '../src/strike/metro/roofs.ts'
import { random } from '../src/strike/util.ts'

const WHITE = [1, 1, 1]
const code = (g, i) => g.attributes.paint.array[i * 4 + 3]
const normal = (g, i) => new T.Vector3().fromBufferAttribute(g.attributes.normal, i)
const point = (g, i) => new T.Vector3().fromBufferAttribute(g.attributes.position, i)
const corners = (g) => Array.from({ length: g.attributes.position.count }, (_, i) => i)

test('wall coordinates survive as 16-bit floats', () => {
  const values = [0, 1, -1.5, 0.25, 0.1, 3.14, 12.345, 137.2, 511.9, -481, 2047.5, 1e-7]
  const out = halves(Float32Array.from(values), values.length)
  values.forEach((v, i) => {
    const back = T.DataUtils.fromHalfFloat(out[i])
    assert.ok(Math.abs(back - v) <= Math.abs(v) / 2000 + 6e-5, `${v} came back as ${back}`)
  })
})

test('the index grows, joins and is let go with the corners, leaving the bounds behind', () => {
  const a = new Mesher(),
    b = new Mesher()
  a.frame(0, 0, 0, 0, 1).paint(WHITE)
  for (let i = 0; i < 400; i++) a.box(i * 3, 0, 2, 2, 0, 2)
  b.frame(0, 0, 40, 0, 2).paint(WHITE).box(0, 0, 2, 2, 0, 9)
  const first = a.vertices
  a.append(b)
  const g = a.geometry()
  assert.equal(g.index.count, 401 * 5 * 6)
  assert.ok(g.index.count > 1536, 'the first index buffer was outgrown')
  assert.ok(Array.from(g.index.array).every((i) => i < a.vertices))
  assert.equal(g.index.array[400 * 5 * 6], first, 'appended triangles point at appended corners')
  assert.ok(g.attributes.info instanceof T.Float16BufferAttribute)
  const top = g.boundingBox.max.y
  for (const attribute of [...Object.values(g.attributes), g.index]) {
    attribute.onUploadCallback()
    assert.equal(attribute.array.length, 0)
  }
  assert.equal(g.boundingBox.max.y, top)
  assert.ok(g.boundingSphere.radius > 500)
})

test('a windowed wall knows the street from the back, whichever way the building stands', () => {
  for (const heading of [0, 0.7, -2.4]) {
    const m = new Mesher()
    m.frame(30, 2, -10, heading, 1)
      .paint(WHITE, Face.arched)
      .walls(rect(0, 0, 10, 8), 0, rect(0, 0, 10, 8), 9)
    const g = m.geometry()
    for (const i of corners(g)) {
      const n = normal(g, i),
        // back into the building's own space
        z = -n.x * Math.sin(heading) + n.z * Math.cos(heading)
      assert.equal(code(g, i), Face.arched + (z < -0.9 ? FRONT : z > 0.9 ? BACK : 0))
    }
  }
  const round = new Mesher()
  round
    .frame(0, 0, 0, 0, 1)
    .paint(WHITE, Face.punched)
    .walls(rect(0, 0, 10, 8), 0, rect(0, 0, 10, 8), 9, true)
  const g = round.geometry()
  assert.ok(corners(g).every((i) => code(g, i) === Face.punched))
})

test('the boards over shop doors are painted as cloth, and nothing else is', () => {
  const board = (z, high) => [
    [3, 2.5, z - 1.4],
    [-3, 2.5, z - 1.4],
    [-3, high, z],
    [3, high, z],
  ]
  const m = new Mesher()
  m.frame(0, 0, 0, 0, 1).paint(WHITE).poly(board(0, 3.1)).poly(board(5, 3.6))
  const g = m.geometry()
  assert.deepEqual(
    corners(g).map((i) => code(g, i)),
    [...Array(4).fill(Face.cloth), ...Array(4).fill(Face.plain)],
  )
})

test('a dome is lit as one smooth surface, and a metal one stays metal', () => {
  const m = new Mesher()
  m.frame(5, 1, 5, 0.9, 1).paint(WHITE).dome(2, -1, 6, 4, 10, 3, 12, 4)
  const plated = m.vertices
  m.paint(WHITE, Face.metal).dome(40, 0, 3, 3, 10, 3, 10, 3)
  const g = m.geometry(),
    centre = new T.Vector3(5 + 2 * Math.cos(0.9) + Math.sin(0.9), 11, 5 + 2 * Math.sin(0.9) - Math.cos(0.9))
  for (let i = 0; i < plated; i++) {
    const out = point(g, i).sub(centre),
      n = normal(g, i)
    assert.ok(Math.abs(n.length() - 1) < 0.02)
    assert.ok(n.dot(out.normalize()) > 0.45, 'normals lean outward')
    assert.equal(code(g, i) & 31, Face.shell)
  }
  for (let i = plated; i < m.vertices; i++) assert.equal(code(g, i), Face.metal)
})

test('whatever is stood on a roof stays on that roof', () => {
  for (const { id } of cities)
    for (let seed = 1; seed <= 40; seed++) {
      const w = 5 + (seed % 9) * 2.3,
        d = 4 + (seed % 7) * 2.1,
        m = new Mesher()
      m.frame(0, 0, 0, 0, 1)
      rooftop(m, id, random(seed * 977), 0, 0, w, d, 10, WHITE, WHITE)
      const g = m.geometry()
      for (const i of corners(g)) {
        const p = point(g, i)
        assert.ok(
          Math.abs(p.x) <= w / 2 + 0.05 && Math.abs(p.z) <= d / 2 + 0.05,
          `${id} ${seed}: ${p.x.toFixed(2)},${p.z.toFixed(2)} is off a ${w}x${d} roof`,
        )
        assert.ok(p.y >= 10 - 0.01, `${id} ${seed}: sunk to ${p.y}`)
      }
    }
})

test('every city assembles its building shaders, with no holes left in them', () => {
  for (const { id } of cities) {
    const theme = themes[id]
    assert.equal(theme.life.length, 4)
    assert.equal(theme.finish.length, 2)
    assert.ok([...theme.life, ...theme.finish].every((v) => v >= 0 && v <= 1))
    assert.ok(theme.finish[0] + theme.finish[1] <= 1)
    const facades = makeFacades(theme, { value: 0 }, makeState(4).texture)
    for (const material of [facades.material, facades.far, facades.depth]) {
      const lib = material === facades.depth ? T.ShaderLib.depth : T.ShaderLib.standard,
        shader = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader }
      material.onBeforeCompile(shader)
      const source = shader.fragmentShader
      assert.doesNotMatch(source, /\$\{|\bundefined\b|\bNaN\b|\[object/)
      assert.equal(source.split('{').length, source.split('}').length, 'braces pair up')
    }
    assert.ok(facades.depth.polygonOffset, 'the shadow map is set back, or lit walls stripe')
    facades.dispose()
  }
})

test('the sign painter’s tables are the length they say', () => {
  const tables = [...signHead.matchAll(/const int (\w+)\[(\d+)\]=int\[(\d+)\]\(([^)]*)\)/g)]
  assert.equal(tables.length, 3)
  for (const [, name, a, b, values] of tables) {
    assert.equal(a, b, name)
    assert.equal(values.split(',').length, Number(a), name)
  }
})
