// The first-person picture without a GPU: what it draws, in which order, and that it leaves the renderer alone.
import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
const { outputFiles } = await build({
  stdin: {
    contents: `export * as T from 'three'; export { makeLens } from './src/strike/raids/lens.ts'; export * as glsl from './src/strike/raids/lens/glsl.ts'`,
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  write: false,
})
const { T, makeLens, glsl } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
)
const still = {
  time: 5,
  dt: 1 / 60,
  quality: 'high',
  scale: 1,
  exposure: 1,
  night: false,
  rain: 0,
  injury: 0,
  flash: 0,
  aim: 0,
  sprint: 0,
  focus: 8,
  reduced: false,
}
/** Records every draw the way the real renderer would be asked for it. */
function fake(width = 1000, height = 600) {
  const size = [width, height]
  const state = {
    target: null,
    face: 0,
    mip: 0,
    port: new T.Vector4(3, 4, 50, 60),
    box: new T.Vector4(1, 2, 30, 40),
    cut: true,
  }
  const r = {
    draws: [],
    live: new Set(),
    compiled: [],
    size,
    toneMapping: T.ACESFilmicToneMapping,
    autoClear: false,
    autoClearColor: false,
    autoClearDepth: false,
    shadowMap: { autoUpdate: true },
    info: { autoReset: true, resets: 0, reset: () => r.info.resets++ },
    compile: (s) => r.compiled.push(s.children[0].material.name),
    getDrawingBufferSize: (v) => v.set(...size),
    getSize: (v) => v.set(...size),
    getRenderTarget: () => state.target,
    getActiveCubeFace: () => state.face,
    getActiveMipmapLevel: () => state.mip,
    setRenderTarget(t, face = 0, mip = 0) {
      Object.assign(state, { target: t, face, mip })
      if (t && !r.live.has(t)) {
        r.live.add(t)
        t.addEventListener('dispose', () => r.live.delete(t))
      }
    },
    getViewport: (v) => v.copy(state.port),
    setViewport: (x, y, w, h) => (x.isVector4 ? state.port.copy(x) : state.port.set(x, y, w, h)),
    getScissor: (v) => v.copy(state.box),
    setScissor: (v) => state.box.copy(v),
    getScissorTest: () => state.cut,
    setScissorTest: (on) => (state.cut = on),
    render(scene) {
      const material = scene.isWorld ? null : scene.children[0].material
      if (scene.fails) throw new Error('scene failed')
      const values = {}
      for (const k in material?.uniforms) {
        const v = material.uniforms[k].value
        values[k] = v?.isTexture ? v : (v?.clone?.() ?? v)
        // A pass must never read the picture it is writing.
        if (v?.isTexture) assert.notEqual(v, state.target?.texture, `${material.name} reads its own target`)
        for (const x of v?.toArray?.() ?? (typeof v === 'number' ? [v] : []))
          assert.ok(Number.isFinite(x), `${material.name}.${k} is ${x}`)
      }
      r.draws.push({
        name: material?.name.replace('lens-', '') ?? 'world',
        target: state.target,
        shadows: r.shadowMap.autoUpdate,
        mapping: r.toneMapping,
        clear: r.autoClear,
        port: state.port.toArray(),
        cut: state.cut,
        values,
      })
    },
  }
  r.state = state
  return r
}
const world = () => Object.assign(new T.Scene(), { isWorld: true })
const eye = new T.PerspectiveCamera(68, 5 / 3, 0.035, 260)
const shoot = (r, lens, frame = {}, scene = world()) => {
  r.draws.length = 0
  lens.render(scene, eye, { ...still, ...frame })
  return r.draws.map((d) => d.name)
}
const drawn = (r, name) => r.draws.find((d) => d.name === name)

test('the scene is drawn once and first, alone updates shadows, and the canvas is drawn once and last', () => {
  for (const quality of ['low', 'medium', 'high'])
    for (const extra of [{}, { aim: 1, rain: 1, night: true, injury: 1, flash: 1, sprint: 1 }]) {
      const r = fake()
      const lens = makeLens(r)
      for (let i = 0; i < 2; i++) {
        const names = shoot(r, lens, { quality, ...extra })
        assert.equal(names.filter((n) => n === 'world').length, 1)
        assert.equal(names[0], 'world')
        assert.deepEqual(
          r.draws.map((d) => d.shadows),
          names.map((_, j) => j === 0),
        )
        assert.deepEqual(
          r.draws.map((d) => d.target === null),
          names.map((_, j) => j === names.length - 1),
        )
        assert.ok(r.draws.every((d) => d.mapping === T.NoToneMapping))
        assert.ok(r.draws[0].clear)
        assert.deepEqual(r.draws.at(-1).port, [0, 0, 1000, 600])
        assert.equal(r.draws.at(-1).cut, false)
      }
      lens.dispose()
    }
})

test('the renderer is left as it was found, also when the scene fails to draw', () => {
  const r = fake()
  const lens = makeLens(r)
  const own = new T.WebGLRenderTarget(8, 8)
  const seen = () => [
    r.state.target,
    r.state.face,
    r.state.mip,
    r.state.port.toArray(),
    r.state.box.toArray(),
    r.state.cut,
    r.toneMapping,
    r.autoClear,
    r.autoClearColor,
    r.autoClearDepth,
    r.shadowMap.autoUpdate,
    r.info.autoReset,
  ]
  for (const shadows of [true, false]) {
    r.setRenderTarget(own, 2, 1)
    r.shadowMap.autoUpdate = shadows
    const before = seen()
    shoot(r, lens)
    assert.deepEqual(seen(), before)
    assert.throws(() => shoot(r, lens, {}, Object.assign(world(), { fails: true })), /scene failed/)
    assert.deepEqual(seen(), before)
  }
})

test('each tier does only its own work', () => {
  const r = fake()
  const lens = makeLens(r)
  const settled = (frame) => (shoot(r, lens, frame), shoot(r, lens, frame))
  const low = settled({ quality: 'low', aim: 1 })
  for (const n of ['shade', 'soften', 'near', 'water', 'finish']) assert.ok(!low.includes(n), `low runs ${n}`)
  assert.equal(drawn(r, 'world').target.samples, 0)
  assert.equal(drawn(r, 'world').target.depthTexture, null)
  assert.equal(r.draws.at(-1).name, 'edges')
  const high = settled({})
  for (const n of ['near', 'water']) assert.ok(!high.includes(n), `${n} runs with nothing to show`)
  for (const n of ['shade', 'soften', 'edges', 'finish']) assert.ok(high.includes(n))
  assert.ok(settled({ aim: 1 }).includes('near'))
  assert.ok(!settled({ aim: 1, night: true, dt: 0.1 }).includes('water'))
  assert.ok(settled({ rain: 0.5 }).includes('water'))
  const { samples } = drawn(r, 'world').target
  settled({ quality: 'medium' })
  assert.ok(samples > drawn(r, 'world').target.samples && drawn(r, 'world').target.samples > 0)
})

test('every pass has run after the first frame, so nothing compiles in the middle of play', () => {
  const r = fake()
  const lens = makeLens(r)
  const first = new Set(shoot(r, lens))
  for (const n of r.compiled) assert.ok(first.has(n.replace('lens-', '')), `${n} waits`)
})

test('size follows the canvas and scale; small changes of scale keep the targets', () => {
  const r = fake()
  const lens = makeLens(r)
  const size = (frame) => (
    shoot(r, lens, frame),
    [drawn(r, 'world').target.width, drawn(r, 'world').target.height]
  )
  assert.deepEqual(size({ scale: 1 }), [1000, 600])
  assert.deepEqual(size({ scale: 0.55 }), [550, 330])
  assert.deepEqual(size({ scale: 0.1 }), [550, 330])
  assert.deepEqual(size({ scale: 4 }), [1000, 600])
  size({ scale: 0.8 })
  const kept = drawn(r, 'world').target
  size({ scale: 0.815 })
  assert.equal(drawn(r, 'world').target, kept)
  r.size[0] = 1167
  r.size[1] = 501
  assert.deepEqual(size({}), [1167, 501])
  r.size[1] = 0
  assert.deepEqual(shoot(r, lens), [])
})

test('changing size or tier frees the old targets, and dispose frees everything', () => {
  const r = fake()
  const lens = makeLens(r)
  const counts = {}
  for (let i = 0; i < 3; i++)
    for (const quality of ['low', 'medium', 'high'])
      for (const scale of [1, 0.7]) {
        shoot(r, lens, { quality, scale, aim: 1, rain: 1 })
        counts[quality] ??= r.live.size
        assert.equal(r.live.size, counts[quality])
      }
  lens.dispose()
  lens.dispose()
  assert.equal(r.live.size, 0)
  assert.deepEqual(shoot(r, lens), [])
})

test('reduced motion holds grain, water and streaks still', () => {
  const r = fake()
  const lens = makeLens(r)
  const run = (time, reduced) => {
    shoot(r, lens, { time, reduced, rain: 1, sprint: 1 })
    return ['water', 'tone', 'finish'].map((n) => drawn(r, n).values)
  }
  run(1, true)
  const [a, b] = [run(2, true), run(9, true)]
  assert.equal(a[0].time, b[0].time)
  assert.equal(a[1].frame, b[1].frame)
  assert.equal(a[2].frame, b[2].frame)
  assert.equal(b[1].sprint, 0)
  assert.equal(b[1].still, true)
  const [c, d] = [run(2, false), run(9, false)]
  assert.notEqual(c[0].time, d[0].time)
  assert.notEqual(c[2].frame, d[2].frame)
})

test('night vision fades in over a third of a second, whatever the frame rate, and starts worn when loaded so', () => {
  for (const dt of [1 / 30, 1 / 60, 1 / 144]) {
    const r = fake()
    const lens = makeLens(r)
    const night = (on, seconds) => {
      for (let t = 0; t < seconds; t += dt) shoot(r, lens, { night: on, dt })
      return drawn(r, 'tone').values.night
    }
    assert.equal(night(true, dt / 2), 1)
    assert.equal(night(false, 0.5), 0)
    const half = night(true, 0.16)
    assert.ok(half > 0.3 && half < 0.7, `${half} at ${dt}`)
    assert.equal(night(true, 0.3), 1)
  }
})

test('broken input never reaches the shaders', () => {
  const r = fake()
  const lens = makeLens(r)
  for (const x of [NaN, Infinity, -Infinity, undefined, -5, 1e9]) {
    const frame = {}
    for (const k of ['time', 'dt', 'scale', 'exposure', 'rain', 'injury', 'flash', 'aim', 'sprint', 'focus'])
      frame[k] = x
    shoot(r, lens, frame)
    const { values } = drawn(r, 'tone')
    for (const k of ['rain', 'injury', 'flash', 'aim', 'sprint']) assert.ok(values[k] >= 0 && values[k] <= 1)
    assert.ok(values.exposure > 0 && values.exposure <= 16)
  }
  shoot(r, lens)
  assert.equal(drawn(r, 'tone').values.exposure, 1)
})

test('fog and the camera reach the shade, and every uniform a shader names is supplied', () => {
  const r = fake()
  const lens = makeLens(r)
  shoot(r, lens, {}, Object.assign(world(), { fog: new T.FogExp2(0, 0.03) }))
  assert.equal(drawn(r, 'tone').values.fog.x, 0.03)
  shoot(r, lens, {}, Object.assign(world(), { fog: new T.Fog(0, 5, 50) }))
  assert.deepEqual(drawn(r, 'tone').values.fog.toArray(), [0, 5, 50, 0])
  assert.ok(Math.abs(drawn(r, 'shade').values.focal - 600 / 2 / Math.tan((34 * Math.PI) / 180)) < 0.01)
  shoot(r, makeLens(r), { rain: 1, aim: 1 })
  for (const d of r.draws.slice(1)) {
    const code = glsl[d.name] + (d.name === 'tone' ? glsl.coverLit : glsl.cover)
    for (const [, names] of code.matchAll(/uniform (?:highp )?\w+ ([\w,]+);/g))
      for (const n of names.split(',')) assert.ok(n in d.values, `${d.name} lacks ${n}`)
  }
})
