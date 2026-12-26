/** A north-stabilised camera. The operator can move the orbit independently of a tracked subject. */
import * as T from 'three'
import type { Target } from '../contract'
import type { MetroCity } from '../metro/atlas'
import type { Stage } from '../stage'
import { makeFollower, makeHeld } from '../steady'
import { clamp } from '../util'

export function makeGimbal(stage: Stage<MetroCity>, start: T.Vector3) {
  const {
    camera,
    world,
    tools: { input, sound },
    look,
  } = stage
  const edge = world.extent * 0.49
  const aim = start.clone()
  const eye = new T.Vector3()
  const centre = start.clone()
  const follow = makeFollower(aim)
  const near = makeHeld()
  const push = new T.Vector2()
  const temp = new T.Vector3()
  const ray = new T.Vector3()
  const before = new T.Vector3()
  let age = 0,
    release = 0,
    zoom = 2.4,
    want = zoom,
    speed = 46
  let target: Target | null = null
  const ground = (x: number, z: number) => Math.max(0, stage.surface(x, z))
  const current = () => (target && target.hp > 0 ? target : null)
  function focus(t: Target | null, magnify?: number) {
    if (target !== t) follow.stop()
    target = t
    release = 0
    if (magnify) want = clamp(magnify, 1, 52)
  }
  /** March against the height field rather than a mesh raycast over the whole city. */
  function across(o: T.Vector3, d: T.Vector3) {
    let t = 0
    for (let i = 0; i < 540 && t < 8500; i++) {
      temp.copy(o).addScaledVector(d, t)
      const over = temp.y - ground(temp.x, temp.z)
      if (over < 0.15) break
      const step = Math.max(0.45, (over * 0.76) / Math.max(0.2, -d.y + 0.24))
      t += temp.y < 360 ? Math.min(4.5, step) : Math.min(step, (temp.y - 360) / Math.max(0.1, -d.y) + 1)
    }
    aim.copy(temp)
    if (Math.abs(aim.x) > edge || Math.abs(aim.z) > edge) {
      aim.x = clamp(aim.x, -edge, edge)
      aim.z = clamp(aim.z, -edge, edge)
      aim.y = ground(aim.x, aim.z)
    }
  }
  function centred(t: Target, radius = 9) {
    return t.hp > 0 && aim.distanceToSquared(t.position) < radius * radius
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
  function update(dt: number, primary: Target | null, cycle: Target[], all: Target[]) {
    age += dt
    if (target && target.hp <= 0) focus(null)
    if (input.hit('KeyV')) {
      look.sensor = look.sensor === 'colour' ? 'infrared' : look.sensor === 'infrared' ? 'night' : 'colour'
      sound.cue('click', 0.5)
    }
    const change = (t: Target | null) => {
      if (t) {
        focus(t, t.id.startsWith('m-raid') ? 17 : t.kind === 'building' ? 3.4 : t.kind === 'drone' ? 11 : 8)
        sound.cue('lock', 0.45)
      } else focus(null)
    }
    if (input.hit('KeyG') && primary) change(primary)
    if (input.hit('KeyT', 'Tab')) {
      if (cycle.length) {
        const i = target ? cycle.indexOf(target) : -1
        const back = input.held('ShiftLeft', 'ShiftRight')
        change(cycle[i < 0 ? 0 : (i + (back ? -1 : 1) + cycle.length) % cycle.length])
      } else if (primary) change(primary)
    }
    if (input.hit('KeyR')) change(target ? null : closest(all))
    const hand = input.look(dt)
    const travel = input.axis(['KeyX', 'Minus'], ['KeyZ', 'Equal'])
    want = clamp(want * Math.pow(1.22, -input.state.wheel) * Math.pow(3.7, dt * travel), 1, 52)
    if (input.hit('KeyB')) want = want > 2 ? 1.15 : 8
    const far = target ? target.position.distanceTo(aim) : 0
    zoom += (Math.min(want, far > 160 ? 1.5 : 52) - zoom) * (1 - Math.exp(-dt * 9))
    const left = input.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight'])
    const down = input.axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown'])
    push.x += (left - push.x) * (1 - Math.exp(-dt * 6))
    push.y += (down - push.y) * (1 - Math.exp(-dt * 6))
    const fly = (input.held('ShiftLeft', 'ShiftRight') ? 235 : 100) * dt
    centre.x = clamp(centre.x + fly * push.x, -edge, edge)
    centre.z = clamp(centre.z + fly * push.y, -edge, edge)
    // Do not sweep the horizon through the reticle on a close pass. Heading stays independent of orbit.
    if (target) {
      const cross = target.kind === 'drone' && target.side === 'network'
      const drift = Math.min(1, dt * (cross ? 0.11 : 0.8))
      temp
        .copy(target.position)
        .sub(centre)
        .setY(0)
        .multiplyScalar(drift)
        .clampLength(0, 130 * dt)
      centre.add(temp)
    }
    const phase = age * 0.12 + 0.44
    before.copy(eye)
    eye.set(centre.x + Math.sin(phase) * 216, 775 + Math.sin(0.15 * age) * 5, centre.z + Math.cos(phase) * 216)
    if (dt > 0) speed += (Math.min(245, before.distanceTo(eye) / dt) - speed) * (1 - Math.exp(-dt * 2.5))
    const mouse = Math.hypot(hand.x, hand.y)
    release = Math.max(0, release + mouse - dt * 290)
    if (target && release > 75) focus(null)
    const fov = 2 * Math.atan(Math.tan((Math.PI * 25) / 180) / zoom)
    if (target) follow.update(target.position, dt, 9.5)
    else {
      if (mouse > 0) {
        // Pan in image space. Use the current lens, so one pixel of mouse travel always feels the same.
        camera.position.copy(eye)
        camera.up.set(0, 0, -1)
        camera.lookAt(aim)
        const k = (2 * Math.tan(fov / 2)) / innerHeight
        ray
          .set(hand.x * k, -hand.y * k, -1)
          .normalize()
          .applyQuaternion(camera.quaternion)
        ray.y = Math.min(-0.115, ray.y)
        across(eye, ray.normalize())
      } else if (fly && push.lengthSq() > 0.0002) {
        aim.x = clamp(aim.x + fly * push.x, -edge, edge)
        aim.z = clamp(aim.z + fly * push.y, -edge, edge)
        aim.y += (ground(aim.x, aim.z) - aim.y) * (1 - Math.exp(-dt * 9))
      }
    }
    camera.fov = (fov * 180) / Math.PI
    camera.position.copy(eye)
    camera.near = clamp(near(range() * 0.012), 1.3, 28)
    camera.up.set(0, 0, -1)
    camera.lookAt(aim)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
  const range = () => eye.distanceTo(aim)
  update(0, null, [], [])
  return {
    aim,
    eye,
    focus,
    current,
    centred,
    closest,
    range,
    update,
    get speed() {
      return speed
    },
    get zoom() {
      return zoom
    },
    get heading() {
      return Math.atan2(aim.x - eye.x, eye.z - aim.z)
    },
  }
}
export type Gimbal = ReturnType<typeof makeGimbal>
