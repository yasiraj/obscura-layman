import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import * as T from 'three'

// Node cannot load a stylesheet; the bundler does.
registerHooks({
  load: (url, context, next) =>
    url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, context),
})
const { makeDirector, pages, spokenRuntime } = await import('../src/strike/operations/director.ts')
const { makeShots, clearance, runtime } = await import('../src/strike/operations/shots.ts')

test('every voiced scene leaves room for the radio gate and the end of the recording', async () => {
  const { lines } = await import('../src/strike/script.ts')
  const { default: timings } = await import('../src/strike/assets/voice/timings.json', {
    with: { type: 'json' },
  })
  assert.deepEqual(Object.keys(timings).sort(), Object.keys(lines).sort())
  let count = 0
  for (const [id, { text }] of Object.entries(lines)) {
    const kind = id.split('-').at(-1)
    if (!id.includes('-') || !['intro', 'turn', 'win'].includes(kind)) continue
    count++
    for (const opening of [0, 0.22, 0.39]) {
      const seconds = spokenRuntime(kind, text, opening, id)
      const available = seconds * (kind === 'intro' ? 1 - opening : 1)
      assert.ok(available >= timings[id] / 1000 + 0.77, id + ' loses its ending')
    }
  }
  assert.ok(count >= 120)
})
function element() {
  const node = {
    children: [],
    style: {},
    dataset: {},
    hidden: false,
    textContent: '',
    classList: { add() {}, remove() {}, toggle() {} },
    setAttribute() {},
    appendChild(child) {
      child.parent = node
      node.children.push(child)
    },
    remove() {
      node.parent.children.splice(node.parent.children.indexOf(node), 1)
    },
  }
  node.ownerDocument = { createElement: element }
  return node
}
/** A grid of towers, so every shot has something to clear. */
const surface = (x, z) => (Math.abs(x % 80) < 25 && Math.abs(z % 80) < 25 ? 90 : 0)
const world = {
  roads: {
    nodes: [
      { x: 40, z: 0 },
      { x: 40, z: 200 },
    ],
    links: [[1], [0]],
  },
  plan: { plaza: { x: 200, y: 0, z: -200 }, spec: { name: 'Lumen', region: 'Eastern Seaboard' } },
}
const info = {
  title: 'Night Ferry',
  number: 7,
  seed: 3301,
  intro: 'A convoy has left the terminal. Stay with it and confirm who is driving before anyone moves.',
  ending: 'The convoy is secure. The city never knew.',
  callsign: 'Lead',
}
const focus = new T.Vector3(40, 0, 40)

function rig() {
  const host = element()
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(58, 1.6, 2.5, 9000)
  camera.position.set(1, 2, 3)
  camera.rotation.set(0.1, 0.2, 0.3)
  let drawn = 0,
    disposed = 0
  const stage = {
    camera,
    scene,
    world,
    surface,
    state: { shake: 0.4, rumble: 0.2 },
    tools: { renderer: { domElement: { parentElement: host } }, sound: { cue() {} } },
    make: () => ({ root: new T.Group(), update() {}, dispose: () => void disposed++ }),
    draw: () => void drawn++,
  }
  return { host, scene, camera, stage, counts: () => ({ drawn, disposed }) }
}
const same = (c) => [c.position.toArray(), c.quaternion.toArray(), c.fov, c.near, c.far]

test('every cutscene runs to its brief, draws each frame and puts the camera back', () => {
  const brief = { intro: [9, 13], turn: [4, 6], win: [5, 8], loss: [5, 8] }
  for (const [kind, [least, most]] of Object.entries(brief))
    for (let number = 1; number <= 3; number++) {
      const r = rig()
      const d = makeDirector(r.stage, { ...info, number })
      const before = same(r.camera)
      d.play(kind, focus)
      let frames = 0
      while (d.update(1 / 60, false)) {
        assert.ok(r.camera.position.y >= surface(r.camera.position.x, r.camera.position.z), `${kind} clips`)
        assert.ok(++frames < 2000)
      }
      assert.ok(frames / 60 >= least - 0.1 && frames / 60 <= most, `${kind} ran ${frames / 60}s`)
      assert.equal(r.counts().drawn, frames)
      assert.equal(d.active, false)
      assert.deepEqual(same(r.camera), before)
      assert.equal(r.stage.state.shake, 0.4)
      assert.equal(r.scene.children.length, 0, 'the cinematic Warden stays behind')
      d.dispose()
      assert.equal(r.host.children.length, 0)
    }
})
test('skip waits out the triggering press; replay and dispose leave nothing behind', () => {
  const r = rig()
  const d = makeDirector(r.stage, info)
  const before = same(r.camera)
  d.play('intro', focus)
  assert.equal(d.update(0.1, true), true)
  d.play('turn', focus, undefined, 'Hold.')
  for (let i = 0; i < 5; i++) d.update(0.1, false)
  assert.equal(d.update(0.016, true), false)
  assert.deepEqual(same(r.camera), before)
  assert.equal(r.host.children[0].hidden, true)
  d.play('intro', focus)
  d.dispose()
  assert.deepEqual(same(r.camera), before)
  assert.equal(r.scene.children.length, 0)
  assert.equal(r.host.children.length, 0)
})
test('camera moves have no jumps inside a shot, and follow a live subject', () => {
  const eye = new T.Vector3(),
    look = new T.Vector3(),
    last = new T.Vector3()
  const subject = { position: new T.Vector3(40, 1, 40), half: new T.Vector3(2, 1.5, 4) }
  for (const kind of ['intro', 'turn', 'win', 'loss'])
    for (let number = 0; number < 30; number++)
      for (const shot of makeShots({ world, surface, focus, subject, number, seed: 9, kind })) {
        for (let i = 0; i <= 200; i++) {
          shot.pose(i / 200, eye, look)
          assert.ok(Number.isFinite(eye.x + eye.y + eye.z))
          if (i) assert.ok(eye.distanceTo(last) < 14, `${kind} ${shot.name} jumps ${eye.distanceTo(last)}`)
          last.copy(eye)
        }
        if (shot.name === 'subject') {
          shot.pose(0.5, eye, look)
          subject.position.x += 30
          shot.pose(0.5, eye, look)
          assert.equal(look.x, subject.position.x)
          subject.position.x -= 30
        }
      }
})
test('clearance is never short, and captions keep every word', () => {
  const need = [0, 0, 0, 0, 0, 40, 0, 0, 90, 0, 0, 0, 0, 0, 0, 0]
  clearance(need).forEach((v, i) => assert.ok(v >= need[i] - 1e-9))
  assert.equal(pages(info.intro).join(' '), info.intro)
  assert.equal(pages(info.intro).length, 2)
  assert.ok(runtime('intro', 'x'.repeat(900)) <= 13)
})
