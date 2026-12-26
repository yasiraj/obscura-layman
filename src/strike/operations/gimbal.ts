/** A north-up camera that looks straight down. It pans with the hand, or holds on to a tracked subject. */
import * as T from 'three'
import type { Target } from '../contract'
import type { MetroCity } from '../metro/atlas'
import type { Stage } from '../stage'
import { makeHeld } from '../steady'
import { clamp } from '../util'

/** Metres above the sea. It never follows the ground, so passing over a roof cannot move the picture. */
const HEIGHT = 805
/** Tangent of half the unmagnified field of view */
const HALF = Math.tan((Math.PI * 25) / 180)
/** How quickly the camera swings over to something new, per second */
const SWING = 8
const PAN = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']
const hostile = (t: Target | null) => t?.side === 'network'

export function makeGimbal(stage: Stage<MetroCity>, start: T.Vector3) {
  const {
    camera,
    world,
    tools: { input, sound },
    look,
  } = stage
  const edge = world.extent * 0.49
  const aim = start.clone()
  const eye = new T.Vector3(start.x, HEIGHT, start.z)
  const near = makeHeld()
  const push = new T.Vector2()
  const temp = new T.Vector3()
  const ray = new T.Vector3()
  const before = new T.Vector3()
  /** The camera's distance from what it swings towards, the speed of that, and where the goal was */
  const off = new T.Vector3()
  const vel = new T.Vector3()
  const seen = new T.Vector3()
  const pull = new T.Vector3()
  let zoom = 2.4,
    want = zoom,
    manualZoom = false,
    speed = 30,
    release = 0,
    linger = 0,
    nudge = 0
  let target: Target | null = null
  /** A spot being looked at with nothing locked: a blast, or the way back */
  let rest: T.Vector3 | null = null
  /** What was on screen before the first drone was locked */
  let home: { target: Target | null; point: T.Vector3; zoom: number } | null = null
  const ground = (x: number, z: number) => Math.max(0, stage.surface(x, z))
  const current = () => (target && target.hp > 0 ? target : null)
  /** True from a tracked drone's end until the blast has been on screen for its second */
  const holding = () => linger > 0 || (hostile(target) && target!.hp <= 0)
  /** Starts from the picture as it is, so a new goal never makes it jump. */
  function swing(goal: T.Vector3) {
    off.subVectors(aim, goal)
    vel.set(0, 0, 0)
    seen.copy(goal)
  }
  function lock(t: Target | null, magnify?: number) {
    if (t && t !== target) swing(t.position)
    target = t
    manualZoom = false
    rest = null
    linger = release = 0
    push.set(0, 0)
    if (magnify) want = clamp(magnify, 1, 52)
  }
  /** For the flight's own cuts. They never take the camera off a live drone, or off its blast. */
  function focus(t: Target | null, magnify?: number) {
    if (!hostile(t) && (holding() || (hostile(target) && target!.hp > 0))) {
      home = { target: t, point: (t?.position ?? aim).clone(), zoom: magnify ?? want }
      return
    }
    home = null
    lock(t, magnify)
  }
  /** Where something stands on the map is what counts: from straight above, height is depth. */
  function centred(t: Target, radius = 9) {
    return t.hp > 0 && Math.hypot(aim.x - t.position.x, aim.z - t.position.z) < radius
  }
  function closest(list: Target[]) {
    let best: Target | null = null,
      range = Math.max(11, (eye.distanceTo(aim) * 0.08) / zoom)
    ray.copy(aim).sub(eye).normalize()
    for (const t of list) {
      if (t.hp <= 0 || t.kind === 'building' || t.kind === 'infrastructure') continue
      temp.copy(t.position).sub(eye)
      const far = temp.dot(ray)
      if (far <= 0) continue
      const d = temp.addScaledVector(ray, -far).length()
      if (d < range) {
        range = d
        best = t
      }
    }
    return best
  }
  function panTo(point: T.Vector3, magnify = 2.4) {
    home = null
    lock(null, magnify)
    rest = point.clone()
    swing(rest)
    nudge = 0
  }
  function update(
    dt: number,
    primary: Target | null,
    cycle: Target[],
    all: Target[],
    followingShot = false,
    winch = false,
  ) {
    if (target && target.hp <= 0) {
      if (hostile(target)) {
        // Stay on the spot, so the hit can be seen.
        rest = target.position.clone()
        swing(rest)
        linger = 1
        nudge = 0
      }
      target = null
    }
    if (input.hit('KeyV')) {
      look.sensor = look.sensor === 'colour' ? 'infrared' : look.sensor === 'infrared' ? 'night' : 'colour'
      sound.cue('click', 0.5)
    }
    const change = (t: Target | null) => {
      if (!hostile(t)) home = null
      else if (!hostile(target) && !home) home = { target, point: (rest ?? aim).clone(), zoom: want }
      if (t) {
        lock(t, t.id.startsWith('m-raid') ? 17 : t.kind === 'building' ? 3.4 : t.kind === 'drone' ? 11 : 8)
        sound.cue('lock', 0.45)
      } else lock(null)
    }
    const hand = input.look(dt)
    const mouse = Math.hypot(hand.x, hand.y)
    // Only a new press lets go; a key that was already down when the lock was made does not.
    const panned = !winch && input.hit(...PAN)
    const locked = target
    if (target) {
      if (panned) change(null)
      else if (!winch && !hostile(target)) {
        // A drone stays locked whatever the mouse does. Anything else gives way to a long, quick swipe.
        release = Math.max(0, release + mouse - dt * 290)
        if (release > 200) change(null)
      }
    } else if (rest) {
      // The hand takes over at once, but the small knock of a mouse click is not a hand.
      nudge = Math.max(0, nudge + mouse - dt * 90)
      if (panned || nudge > 40) change(null)
    }
    if (!winch && input.hit('KeyG') && primary) change(primary)
    if (!winch && input.hit('KeyT', 'Tab')) {
      if (cycle.length) {
        const i = target ? cycle.indexOf(target) : -1
        const back = input.held('ShiftLeft', 'ShiftRight')
        change(cycle[i < 0 ? 0 : (i + (back ? -1 : 1) + cycle.length) % cycle.length])
      } else if (primary) change(primary)
    }
    if (!winch && input.hit('KeyR')) change(locked ? null : closest(all))
    if (linger > 0 && (linger -= dt) <= 0) {
      linger = 0
      const next = cycle.find((t) => hostile(t) && t.hp > 0)
      if (next) change(next)
      else if (home) {
        const { target: was, point, zoom: z } = home
        home = null
        want = z
        // The vehicle that was being watched may be gone; the flight names the one to watch now.
        const t = !was ? null : was.hp > 0 ? was : primary && !hostile(primary) ? primary : null
        if (t) lock(t)
        else swing((rest = point))
      }
    }
    const travel = input.axis(['KeyX', 'Minus'], ['KeyZ', 'Equal'])
    if (travel || input.state.wheel || input.hit('KeyB')) manualZoom = true
    want = clamp(want * Math.pow(1.22, -input.state.wheel) * Math.pow(3.7, dt * travel), 1, 52)
    if (input.hit('KeyB')) want = want > 2 ? 1.15 : 8
    const goal = target?.position ?? rest
    // Pull back while swinging across town, so the way there can be followed.
    const far = goal ? Math.hypot(off.x, off.z) : 0
    // Open the frame a little for the incoming trail, never changing the point being tracked.
    // A wheel or key zoom always wins. Keep the same framing through the burst.
    const framing = !manualZoom && ((followingShot && hostile(target)) || linger > 0)
    const limit = far > 160 ? 1.5 : framing ? 10.5 : 52
    zoom += (Math.min(want, limit) - zoom) * (1 - Math.exp(-dt * (framing ? 5 : 9)))
    if (goal) {
      // A raider that changes victim moves at a stroke; ease over rather than jumping with it.
      if (dt > 0 && goal.distanceTo(seen) > 8 + 400 * dt) off.add(seen).sub(goal)
      seen.copy(goal)
      // Only the distance to the goal is sprung (critically damped), so a moving subject is never trailed.
      pull.copy(vel).addScaledVector(off, SWING)
      const fade = Math.exp(-SWING * dt)
      off.addScaledVector(pull, dt).multiplyScalar(fade)
      vel.addScaledVector(pull, -SWING * dt).multiplyScalar(fade)
      aim.addVectors(goal, off)
      if (!target && !linger && off.lengthSq() < 0.04) rest = null
    } else {
      const left = input.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight'])
      const down = input.axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown'])
      push.x += (left - push.x) * (1 - Math.exp(-dt * 6))
      push.y += (down - push.y) * (1 - Math.exp(-dt * 6))
      // Metres of ground under one pixel, so the map follows the mouse exactly at any zoom.
      const pixel = (2 * (HEIGHT - aim.y) * HALF) / (zoom * innerHeight)
      // Keys cross the screen in the same time at any zoom.
      const fly = pixel * innerHeight * (input.held('ShiftLeft', 'ShiftRight') ? 1.1 : 0.45) * dt
      const inside = (to: number, was: number) => clamp(to, Math.min(-edge, was), Math.max(edge, was))
      aim.x = inside(aim.x + hand.x * pixel + push.x * fly, aim.x)
      aim.z = inside(aim.z + hand.y * pixel + push.y * fly, aim.z)
      aim.y += (ground(aim.x, aim.z) - aim.y) * (1 - Math.exp(-dt * 9))
    }
    before.copy(eye)
    eye.set(aim.x, HEIGHT, aim.z)
    // The aircraft never hangs still. A panning camera adds a little to engine and readout; a swing is not flight.
    if (dt > 0)
      speed += (Math.min(75, 30 + (before.distanceTo(eye) / dt) * 0.2) - speed) * (1 - Math.exp(-dt * 2.5))
    camera.fov = (2 * Math.atan(HALF / zoom) * 180) / Math.PI
    camera.position.copy(eye)
    camera.near = clamp(near(range() * 0.012), 1.3, 28)
    // Looking straight down with north at the top of the picture
    camera.up.set(0, 0, -1)
    camera.lookAt(eye.x, aim.y, eye.z)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
  const range = () => eye.distanceTo(aim)
  update(0, null, [], [])
  return {
    aim,
    eye,
    focus,
    panTo,
    current,
    centred,
    closest,
    range,
    update,
    get holding() {
      return holding()
    },
    get speed() {
      return speed
    },
    get zoom() {
      return zoom
    },
    /** The picture is always north-up. */
    heading: 0,
  }
}
export type Gimbal = ReturnType<typeof makeGimbal>
