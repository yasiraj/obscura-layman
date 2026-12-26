import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { makeCombat } from '../src/strike/combat.ts'
import { makeGimbal } from '../src/strike/operations/gimbal.ts'

globalThis.innerHeight = 900
const PAN = ['KeyA', 'ArrowLeft', 'KeyD', 'ArrowRight', 'KeyW', 'ArrowUp', 'KeyS', 'ArrowDown']
/** Only what the camera touches: keys, mouse travel, a lens and a city with tall blocks in it. */
function rig(fps = 60) {
  const pressed = new Set(),
    held = new Set()
  const hand = { x: 0, y: 0 }
  const input = {
    state: { wheel: 0 },
    hit: (...c) => c.some((k) => pressed.has(k)),
    held: (...c) => c.some((k) => held.has(k)),
    axis: (a, b) => (b.some((k) => held.has(k)) ? 1 : 0) - (a.some((k) => held.has(k)) ? 1 : 0),
    look: () => ({ ...hand }),
  }
  const camera = new T.PerspectiveCamera(50, 16 / 9, 2, 60000)
  // A grid of 60 m towers
  const surface = (x, z) => ((Math.floor(x / 40) + Math.floor(z / 40)) % 2 ? 62 : 2)
  const stage = {
    camera,
    world: { extent: 4800 },
    surface,
    look: { sensor: 'colour' },
    tools: { input, sound: { cue() {} } },
  }
  const cam = makeGimbal(stage, new T.Vector3(0, 2, 0))
  const scene = { drones: [], lead: null, others: [] }
  const dt = 1 / fps
  const api = {
    cam,
    camera,
    scene,
    input,
    missile: false,
    dt,
    hand,
    held,
    time: 0,
    tap: (k) => pressed.add(k),
    /** `move` places the subjects for the new time, as the flight does before the camera moves. */
    step(move) {
      api.time += dt
      move?.(api.time)
      const list = scene.drones.filter((d) => d.hp > 0)
      cam.update(dt, scene.lead, list, [...list, ...scene.others], api.missile)
      pressed.clear()
      tilted()
    },
    run(seconds, move) {
      for (let i = 0; i < Math.round(seconds * fps); i++) api.step(move)
    },
  }
  const d = new T.Vector3(),
    up = new T.Vector3()
  /** Every frame: straight down within a tenth of a degree, north at the top, east on the right. */
  function tilted() {
    camera.getWorldDirection(d)
    assert.ok((Math.acos(Math.min(1, -d.y)) * 180) / Math.PI < 0.1, 'tilted ' + d.toArray())
    up.set(0, 1, 0).applyQuaternion(camera.quaternion)
    assert.ok(up.z < -0.9999, 'north is not up: ' + up.toArray())
    up.set(1, 0, 0).applyQuaternion(camera.quaternion)
    assert.ok(up.x > 0.9999, 'east is not right')
    assert.equal(camera.position.y, 805)
    assert.equal(cam.heading, 0)
  }
  return api
}
let serial = 0
const unit = (x, y, z, o = {}) => ({
  id: 'm-raid-' + ++serial,
  kind: 'drone',
  side: 'network',
  hp: 28,
  position: new T.Vector3(x, y, z),
  half: new T.Vector3(1.6, 0.6, 1.6),
  heading: 0,
  ...o,
})
const car = (x, z) => unit(x, 2.7, z, { id: 'car-' + ++serial, kind: 'vehicle', side: 'friendly' })
/** The raiders' own weave, at their pace */
const weave = (d, x0, z0, phase = 1.3) => {
  return (t) => {
    const f = (t % 12) / 12,
      wave = Math.sin(Math.PI * f)
    const side = wave * (Math.sin(phase + f * 10) * 37 + Math.sin(phase * 2) * 64)
    d.position.set(x0 + t * 42 + side * 0.6, 300 - t * 8 + wave * 95, z0 - t * 18 + side * 0.8)
  }
}
/** Pixels between the subject and the middle of a 1600 by 900 picture */
const offCentre = (camera, at) => {
  const p = at.clone().project(camera)
  return Math.hypot(p.x * 800, p.y * 450)
}

for (const fps of [30, 60])
  test(`a locked drone survives the hand, the click and the flight of the missile at ${fps} fps`, () => {
    const g = rig(fps)
    const d = unit(500, 300, -300)
    const move = weave(d, 500, -300)
    g.scene.drones.push(d)
    g.scene.lead = car(0, 0)
    g.tap('KeyT')
    g.run(1.6, move)
    assert.equal(g.cam.current(), d)
    let worst = 0
    for (const zoom of [11, 17]) {
      g.tap('KeyT')
      g.cam.focus(d, zoom)
      g.run(1.5, move)
      for (let i = 0; i < fps * 3; i++) {
        // Jitter, then a fire click that drags the mouse well over a hundred pixels
        g.hand.x = i % 2 ? 9 : -7
        g.hand.y = i > fps && i < fps + 10 ? 30 : 0
        g.step(move)
        assert.equal(g.cam.current(), d, 'lock lost')
        assert.ok(g.cam.centred(d, 1))
        worst = Math.max(worst, offCentre(g.camera, d.position))
      }
    }
    assert.ok(worst < 3, 'drifts ' + worst + ' px from the centre')
    // Straight down onto it with the game's own missile rules
    const combat = makeCombat(() => 0)
    const muzzle = g.cam.eye.clone().add(new T.Vector3(0, -2, 14))
    const aim = d.position.clone().sub(muzzle).normalize().multiplyScalar(171)
    combat.fire('missile', 'friendly', muzzle, aim, d, null, { turn: 3.6, top: 515 })
    for (let i = 0; i < fps * 5 && d.hp > 0; i++) {
      g.hand.x = 40
      combat.advance(g.dt, [d], (hit) => hit.hit === d && (d.hp = 0))
      if (d.hp > 0) {
        g.step(move)
        assert.equal(g.cam.current(), d, 'lock lost with the missile in the air')
      }
    }
    assert.equal(d.hp, 0, 'the straight-down shot missed')
  })

test('the blast is held for a second, then the next drone, then back to the convoy without a jump', () => {
  const g = rig()
  const lead = car(-80, 60),
    a = unit(600, 280, -200),
    b = unit(-500, 260, -600)
  g.scene.lead = lead
  g.scene.drones.push(a, b)
  const drive = (t) => (lead.position.x = -80 + t * 12)
  g.tap('KeyG')
  g.run(2, drive)
  g.tap('KeyT')
  g.run(1.5, drive)
  assert.equal(g.cam.current(), a, 'the most urgent drone comes first')
  const blast = a.position.clone()
  a.hp = 0
  g.step(drive)
  assert.equal(g.cam.holding, true)
  // The knock of a click, and a hand that merely rests on the mouse
  g.hand.x = 10
  g.run(0.05, drive)
  g.hand.x = 1
  g.run(0.35, drive)
  g.hand.x = 0
  g.run(0.5, drive)
  assert.ok(Math.hypot(g.cam.aim.x - blast.x, g.cam.aim.z - blast.z) < 0.5, 'left the blast early')
  g.run(0.2, drive)
  assert.equal(g.cam.current(), b)
  g.run(1.5, drive)
  b.hp = 0
  const was = g.cam.aim.clone()
  let jump = 0
  g.run(3, (t) => {
    drive(t)
    jump = Math.max(jump, was.distanceTo(g.cam.aim))
    was.copy(g.cam.aim)
  })
  assert.equal(g.cam.current(), lead)
  assert.ok(g.cam.centred(lead, 1))
  assert.ok(Math.abs(g.cam.zoom - 8) < 0.3, 'the convoy zoom comes back: ' + g.cam.zoom)
  // It moves fast across town, but from where it was, growing and fading with no single leap.
  assert.ok(jump < 60, 'jumped ' + jump + ' m in a frame')
})

test('the flight cannot take the camera off a live drone or off its blast', () => {
  const g = rig()
  const d = unit(400, 300, 0),
    pin = car(-900, 300)
  g.scene.drones.push(d)
  g.tap('KeyT')
  g.run(1.5)
  g.cam.focus(pin, 4)
  g.run(0.2)
  assert.equal(g.cam.current(), d)
  d.hp = 0
  g.cam.focus(pin, 4)
  assert.equal(g.cam.holding, true)
  g.run(0.8)
  assert.ok(Math.abs(g.cam.aim.x - 400) < 1)
  g.run(2)
  assert.equal(g.cam.current(), pin)
  assert.ok(g.cam.centred(pin, 1))
})

test('the hand takes over during the blast', () => {
  for (const act of [(g) => (g.hand.x = 60), (g) => g.tap('KeyW')]) {
    const g = rig()
    const d = unit(400, 300, 0)
    g.scene.lead = car(-900, 0)
    g.scene.drones.push(d, unit(-400, 300, 0))
    g.tap('KeyT')
    g.run(1.5)
    d.hp = 0
    g.run(0.2)
    act(g)
    g.step()
    g.hand.x = 0
    assert.equal(g.cam.holding, false)
    const at = g.cam.aim.clone()
    g.run(2)
    assert.equal(g.cam.current(), null)
    assert.ok(Math.hypot(at.x - g.cam.aim.x, at.z - g.cam.aim.z) < 60, 'was carried off anyway')
  }
})

test('R or a new press of a pan key lets go; a key already held does not', () => {
  for (const key of ['KeyR', ...PAN]) {
    const g = rig()
    const d = unit(300, 300, 100)
    g.scene.drones.push(d)
    g.held.add('KeyD')
    g.run(0.2)
    g.tap('KeyT')
    g.run(1.5)
    assert.equal(g.cam.current(), d, 'a held key let go')
    assert.ok(g.cam.centred(d, 1))
    g.held.clear()
    g.tap(key)
    // R and a pan key in the same frame must not let go and lock straight back on
    if (key !== 'KeyR') g.tap('KeyR')
    g.step()
    assert.equal(g.cam.current(), null, key + ' did not let go')
  }
})

test('anything that is not hostile also gives way to a long swipe, not to a nudge', () => {
  const g = rig()
  g.scene.lead = car(0, 0)
  g.tap('KeyG')
  g.run(1)
  g.hand.x = 30
  g.run(0.1)
  assert.equal(g.cam.current(), g.scene.lead)
  g.run(0.3)
  assert.equal(g.cam.current(), null)
})

test('one pixel of mouse is one pixel of ground at any zoom, and keys slow down when zoomed in', () => {
  const keys = []
  for (const zoom of [2, 14]) {
    const g = rig()
    g.cam.focus(null, zoom)
    g.run(2)
    const mark = new T.Vector3(g.cam.aim.x, g.cam.aim.y, g.cam.aim.z)
    g.hand.x = 120
    g.hand.y = -50
    g.step()
    g.hand.x = g.hand.y = 0
    g.camera.updateMatrixWorld()
    const p = mark.clone().project(g.camera)
    assert.ok(Math.abs(p.x * 800 + 120) < 1.5 && Math.abs(p.y * 450 + 50) < 1.5, `${p.x * 800} ${p.y * 450}`)
    const from = g.cam.aim.x
    g.held.add('KeyD')
    g.run(2)
    keys.push(g.cam.aim.x - from)
  }
  assert.ok(Math.abs(keys[0] / keys[1] - 7) < 0.3, keys.join(' '))
})

test('the map edge holds the free camera, and roofs passing under it do not move the picture', () => {
  const g = rig()
  g.held.add('KeyD')
  g.held.add('ShiftLeft')
  g.cam.focus(null, 1)
  let last = g.cam.aim.x
  for (let i = 0; i < 1200; i++) {
    g.step()
    assert.equal(g.camera.position.y, 805)
    assert.ok(g.cam.aim.x >= last - 1e-9)
    last = g.cam.aim.x
  }
  assert.equal(last, 4800 * 0.49)
})

test('the same travel and the same swing at 30 and 60 frames a second', () => {
  const end = (fps) => {
    const g = rig(fps)
    g.held.add('KeyS')
    g.run(2)
    g.held.clear()
    g.run(1)
    const panned = g.cam.aim.z
    const d = unit(700, 300, 0)
    g.scene.drones.push(d)
    g.tap('KeyT')
    g.run(0.5, weave(d, 700, 0))
    return [panned, g.cam.aim.x - d.position.x, g.cam.zoom]
  }
  const a = end(30),
    b = end(60)
  assert.ok(Math.abs(a[0] - b[0]) < a[0] * 0.04, a[0] + ' ' + b[0])
  assert.ok(Math.abs(a[1] - b[1]) < 8, a[1] + ' ' + b[1])
  assert.ok(Math.abs(a[2] - b[2]) < 0.4, a[2] + ' ' + b[2])
})

test('a missile already in the air still finds its drone after the player switches to another', () => {
  const g = rig()
  const a = unit(300, 300, 0),
    b = unit(-300, 300, 0)
  g.scene.drones.push(a, b)
  g.tap('KeyT')
  g.run(1.5)
  const combat = makeCombat(() => 0)
  const muzzle = g.cam.eye.clone().add(new T.Vector3(0, -2, 14))
  combat.fire('missile', 'friendly', muzzle, new T.Vector3(0, -171, 0), a, null, { turn: 3.6, top: 515 })
  g.tap('KeyT')
  for (let i = 0; i < 240 && a.hp > 0; i++) {
    g.step()
    combat.advance(g.dt, [a, b], (hit) => hit.hit && (hit.hit.hp = 0))
  }
  assert.deepEqual([a.hp, b.hp, g.cam.current()], [0, 28, b])
})

test('a tracked shot opens the frame while keeping the aircraft centred and respects a hand zoom', () => {
  const g = rig()
  const d = unit(-260, 150, 180)
  g.scene.drones.push(d)
  g.tap('KeyT')
  g.run(2)
  assert.ok(Math.abs(g.cam.zoom - 17) < 0.01)
  g.missile = true
  g.run(1, () => {
    d.position.z -= 0.5
  })
  assert.ok(g.cam.zoom > 10.49 && g.cam.zoom < 10.6)
  assert.equal(g.cam.current(), d)
  assert.ok(g.cam.aim.distanceTo(d.position) < 0.01)
  g.input.state.wheel = -1
  g.step()
  g.input.state.wheel = 0
  g.run(1)
  assert.ok(g.cam.zoom > 20)
  d.hp = 0
  g.run(0.7)
  assert.ok(g.cam.holding)
  assert.ok(g.cam.zoom > 20)
})
