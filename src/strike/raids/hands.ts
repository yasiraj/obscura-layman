/** First-person hands and kit. Attach `root` to the camera; everything is drawn in code and works offline. */
import * as T from 'three'
import type { Equipment, HandPose, ViewModel } from './art'
import { bend, bones, offset, pose as fold, rest, turns, type Grip } from './hands/bones'
import { makeGloves } from './hands/glove'
import { makeKit, type Hold, type Kit } from './hands/kits'
import { makePaints } from './hands/shade'

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const ease = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t
/** Rises over a..b and falls over c..d. */
const hump = (x: number, a: number, b: number, c: number, d: number) => ease(a, b, x) * (1 - ease(c, d, x))
const nudge = (x: number, at: number, wide: number) => Math.max(0, 1 - Math.abs(x - at) / wide) ** 2

/** A damped spring: keeps weight and overshoot in every change of motion. */
class Spring {
  value = 0
  speed = 0
  constructor(
    private pull: number,
    private drag: number,
  ) {}
  step(to: number, dt: number) {
    for (let left = dt; left > 1e-6; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120)
      this.speed += ((to - this.value) * this.pull - this.speed * this.drag) * h
      this.value += this.speed * h
    }
    return this.value
  }
}
const blend = (a: Grip, b: Grip, t: number, out: Grip) => {
  for (let i = 0; i < 5; i++) out.thumb[i] = mix(a.thumb[i], b.thumb[i], t)
  for (let f = 0; f < 4; f++)
    for (let i = 0; i < 4; i++) out.fingers[f][i] = mix(a.fingers[f][i], b.fingers[f][i], t)
}
const blank = (): Grip => ({
  thumb: [0, 0, 0, 0, 0],
  fingers: [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ],
})

type Arm = { mesh: T.SkinnedMesh; bone: T.Bone[]; turn: T.Quaternion[]; left: boolean; grip: Grip }

export function makeHands(): ViewModel {
  const root = new T.Group(),
    gun = new T.Group(),
    moving = new T.Group(),
    paints = makePaints(),
    kits = new Map<Equipment, Kit>(),
    empty = new T.BufferGeometry()
  root.name = 'raid-hands'
  const part = (material: T.Material, order: number, parent: T.Object3D, name: string) => {
    const m = new T.Mesh(empty, material)
    m.name = name
    m.frustumCulled = false
    m.renderOrder = order
    m.receiveShadow = material === paints.kit
    parent.add(m)
    return m
  }
  const body = part(paints.kit, 0, gun, 'kit'),
    mag = part(paints.kit, 0, gun, 'mag'),
    slide = part(paints.kit, 0, moving, 'slide'),
    decals = part(paints.label, 1, gun, 'marks'),
    glass = part(paints.glass, 3, gun, 'glass'),
    burst = part(paints.burst, 4, gun, 'flash'),
    muzzle = new T.Object3D(),
    torch = new T.Object3D()
  muzzle.name = 'muzzle'
  torch.name = 'torch'
  gun.add(moving, muzzle, torch)
  root.add(gun)
  const panes = { flat: new T.PlaneGeometry(1, 1), round: new T.CircleGeometry(0.5, 40) }
  burst.geometry = flashShape()

  // Both gloves share one sculpt; the left is mirrored.
  const [right, left] = makeGloves()
  const rig = (g: typeof right, isLeft: boolean): Arm => {
    const bone = Array.from({ length: bones }, () => new T.Bone()),
      bind = fold(rest),
      flip = new T.Matrix4().makeScale(-1, 1, 1)
    bone.forEach((b, i) => {
      if (i > 1) {
        const [x, y, z] = offset(i)
        b.position.set(isLeft ? -x : x, y, z)
      }
      ;(i < 2 ? root : (i - 2) % 3 ? bone[i - 1] : bone[1]).add(b)
      if (isLeft) bind[i].premultiply(flip).multiply(flip)
      bind[i].invert()
    })
    const mesh = new T.SkinnedMesh(g.hand, paints.glove)
    mesh.name = isLeft ? 'left-hand' : 'right-hand'
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    mesh.bind(new T.Skeleton(bone, bind), new T.Matrix4())
    const label = new T.Mesh(g.marks, paints.label)
    label.frustumCulled = false
    label.renderOrder = 1
    bone[0].add(label)
    root.add(mesh)
    return { mesh, bone, turn: turns(), left: isLeft, grip: blank() }
  }
  const R = rig(right, false),
    L = rig(left, true)

  let current: Equipment | null = null,
    kit!: Kit,
    drawn = 0,
    tired = 0,
    seed = 0,
    wasFlash = 0
  const swayX = new Spring(150, 15),
    swayY = new Spring(150, 15),
    rollX = new Spring(90, 9),
    pace = new Spring(70, 14),
    aim = new Spring(420, 38),
    sprint = new Spring(120, 19),
    lower = new Spring(150, 21),
    kick = new Spring(900, 34),
    lift = new Spring(260, 17)
  // Everything is built up front so that changing kit never stalls a frame.
  for (const k of ['carbine', 'compact', 'sidearm'] as const) kits.set(k, makeKit(k))
  const wear = (k: Equipment) => {
    current = k
    kit = kits.get(k)!
    body.geometry = kit.body
    mag.geometry = kit.mag
    slide.geometry = kit.bolt
    decals.geometry = kit.decals
    ;(k === 'sidearm' ? moving : gun).add(decals, glass)
    glass.geometry = kit.glass.round ? panes.round : panes.flat
    glass.scale.set(kit.glass.w, kit.glass.h, 1)
    glass.position.set(...kit.glass.at)
    paints.glass.uniforms.style.value = kit.glass.style
    muzzle.position.copy(kit.muzzle)
    burst.position.copy(kit.muzzle)
    torch.position.copy(kit.torch)
  }
  wear('carbine')

  const at = new T.Vector3(),
    e = new T.Euler(),
    v = new T.Vector3(),
    x = new T.Vector3(),
    y = new T.Vector3(),
    z = new T.Vector3(),
    m = new T.Matrix4(),
    offAt = new T.Vector3(),
    offTurn = new T.Quaternion(),
    holdAt = new T.Vector3(),
    holdTurn = new T.Quaternion(),
    elbow = new T.Vector3(),
    axis = new T.Vector3(),
    spin = new T.Quaternion()
  /** Puts a hand at a hold in kit space and points the forearm at the elbow. */
  const seat = (arm: Arm, p: T.Vector3, q: T.Quaternion, elbowAt: T.Vector3) => {
    const palm = arm.bone[1],
      fore = arm.bone[0]
    palm.position.copy(p).applyQuaternion(gun.quaternion).add(gun.position)
    palm.quaternion.copy(gun.quaternion).multiply(q)
    fore.position.copy(palm.position)
    z.copy(elbowAt).sub(fore.position).normalize()
    // The wrist only bends so far; the elbow gives way first.
    v.set(0, 0, 1).applyQuaternion(palm.quaternion)
    const angle = v.angleTo(z)
    if (angle > 0.95) z.lerp(v, 1 - 0.95 / angle).normalize()
    y.set(0, 1, 0).applyQuaternion(palm.quaternion)
    y.addScaledVector(z, -y.dot(z)).normalize()
    x.crossVectors(y, z)
    // Forearms roll a little so the watch and name tape face the player (the camera is the origin).
    v.copy(fore.position).addScaledVector(z, 0.1).negate()
    const facing = Math.atan2(v.dot(y), v.dot(x)) - (arm.left ? -0.08 : 3.0),
      roll = clamp(Math.atan2(Math.sin(facing), Math.cos(facing)) * 0.85, -0.75, 0.75)
    fore.quaternion
      .setFromRotationMatrix(m.makeBasis(x, y, z))
      .multiply(spin.setFromAxisAngle(axis.set(0, 0, 1), roll))
    bend(arm.grip, arm.turn)
    for (let i = 2; i < bones; i++) {
      const t = arm.turn[i]
      if (arm.left) t.set(t.x, -t.y, -t.z, t.w)
      arm.bone[i].quaternion.copy(t)
    }
  }
  const go = (a: Hold, b: Hold, t: number, grip: Grip) => {
    holdAt.lerpVectors(a.at, b.at, t)
    holdTurn.slerpQuaternions(a.turn, b.turn, t)
    blend(a.grip, b.grip, t, grip)
  }

  function update(p: HandPose, rawDt: number) {
    const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0, 0, 0.1)
    if (p.weapon !== current) {
      wear(p.weapon)
      drawn = Math.max(drawn, 1)
    }
    drawn = Math.max(0, drawn - dt * 2.6)
    const r = p.reload >= 0 ? clamp(p.reload) : -1,
      busy = r < 0 ? 0 : hump(r, 0, 0.12, 0.86, 1),
      A = aim.step(clamp(p.aim) * (1 - busy * 0.85), dt),
      S = clamp(sprint.step(clamp(p.sprint) * (1 - busy), dt), -0.1, 1.1),
      low = lower.step(Math.max(clamp(p.lower), drawn * drawn), dt),
      go_ = pace.step(clamp(p.pace), dt),
      steady = 1 - clamp(A) * 0.86,
      heavy = kit.weight
    tired = clamp(tired + dt * (p.sprint > 0.4 ? 0.14 : -0.09))
    const sx = swayX.step(clamp(p.swayX, -1, 1), dt),
      sy = swayY.step(clamp(p.swayY, -1, 1), dt),
      lean = rollX.step(clamp(p.lean, -1, 1), dt)
    // Two springs: a hard shove back, then a slower climb and settle.
    const shove = kick.step(clamp(p.recoil), dt),
      climb = lift.step(clamp(p.recoil), dt)
    const breath = Math.sin(p.time * (1.35 + tired * 2.4)) * (0.0011 + tired * 0.0024),
      drift = Math.sin(p.time * 0.63 + 1) * 0.0009,
      step = Math.sin(p.stride),
      beat = Math.sin(p.stride * 2 + 0.5),
      bob = go_ * mix(1, 0.1, clamp(A)) * (1 + S * 1.7)

    // Kit placement: hip, then sight line, then the things that pull it away.
    const hip = kit.hip,
      a = clamp(A, 0, 1.02),
      sight = kit.glass.at[1]
    at.set(mix(hip.at[0], 0, a), mix(hip.at[1], -sight, a), mix(hip.at[2], -kit.eye - kit.glass.at[2], a))
    at.y -= Math.sin(clamp(a) * Math.PI) * 0.012
    let rx = mix(hip.rot[0], 0, a),
      ry = mix(hip.rot[1], 0, a),
      rz = mix(hip.rot[2], 0, a) - Math.sin(clamp(a) * Math.PI) * 0.09
    at.x += step * 0.0062 * bob - sx * 0.013 * steady + lean * 0.006 * steady
    at.y += -Math.abs(beat) * 0.0052 * bob + (breath + drift) * mix(1, 0.16, a) + sy * 0.009 * steady
    at.z += beat * 0.003 * bob
    rx += beat * 0.008 * bob - sy * 0.05 * mix(1, 0.07, a) + breath * 1.4 * mix(1, 0.05, a)
    ry += step * 0.011 * bob - sx * 0.075 * mix(1, 0.07, a) + drift * mix(1, 0.1, a)
    rz += step * 0.018 * bob - sx * 0.09 * mix(1, 0.2, a) - lean * 0.1 * mix(1, 0.35, a)
    // Sprint: kit swings in across the chest and rocks with the stride.
    at.x += S * (-0.012 + step * 0.012)
    at.y += S * (-0.022 - Math.abs(step) * 0.012)
    at.z += S * 0.035
    rx += S * (-0.2 + beat * 0.03)
    ry += S * (0.62 + step * 0.05) * mix(0.55, 1, heavy)
    rz += S * (-0.3 + step * 0.06)
    // Wall ahead, or hands wanted elsewhere: muzzle dips, kit drops and tucks in.
    at.x += low * 0.03
    at.y -= low * 0.1 + low * low * 0.09
    at.z += low * 0.07
    rx -= low * 0.62
    ry += low * 0.34
    rz -= low * 0.2
    const punch = mix(1, 0.42, a)
    at.z += shove * mix(0.02, 0.03, heavy) * punch
    at.y += climb * 0.0045 * punch
    rx += climb * mix(0.13, 0.045, heavy) * mix(1, 0.3, a) + shove * 0.012 * punch
    rz += Math.sin(seed * 5.1) * climb * 0.02 * punch
    ry += Math.sin(seed * 3.7) * climb * 0.009 * punch

    // Reload: tip the kit, strip the magazine, bring a fresh one, seat it, work the slide, settle.
    const pistol = p.weapon === 'sidearm'
    let away = 0,
      pull = 0
    offAt.set(0, 0, 0)
    e.set(0, 0, 0)
    if (r >= 0) {
      const tip = hump(r, 0.02, 0.17, 0.6, 0.74),
        turnOver = hump(r, 0.62, 0.74, 0.86, 0.98)
      at.x -= tip * 0.028 + turnOver * 0.012
      at.y += tip * (pistol ? 0.03 : 0.046) + turnOver * 0.02
      at.z += tip * 0.012
      rx += tip * (pistol ? 0.3 : 0.2) + turnOver * 0.06
      ry += tip * 0.1
      rz += tip * (pistol ? -0.42 : -0.46) + turnOver * 0.26
      const bump = nudge(r, 0.615, 0.035) - nudge(r, 0.225, 0.03) * 0.6
      at.y += bump * 0.011
      rx += bump * 0.035
      away = hump(r, 0.2, 0.37, 0.42, 0.6)
      // Out along the well first, then away toward the belt.
      const out = hump(r, 0.2, 0.285, 0.52, 0.61),
        swing = hump(r, 0.26, 0.38, 0.41, 0.55)
      const lean_ = pistol ? 0.23 : 0.06
      offAt.set(-swing * 0.075, -out * 0.095 - swing * 0.17, out * 0.095 * lean_ + swing * 0.085)
      e.set(swing * 0.35, swing * 0.25, -swing * 0.5)
      pull = hump(r, 0.755, 0.82, 0.835, 0.86)
      rx += pull * 0.03
      at.z += pull * 0.008
    }
    offTurn.setFromEuler(e)
    gun.position.copy(at)
    gun.quaternion.setFromEuler(e.set(rx, ry, rz, 'YXZ'))
    mag.quaternion.copy(offTurn)
    // Swing about the magazine itself, not the kit origin.
    const pivot = kit.onMag.at
    mag.position.copy(pivot).applyQuaternion(offTurn).negate().add(pivot).add(offAt)
    moving.position.z = Math.max(pull, clamp(shove * 1.25) * (1 - a * 0.1)) * kit.travel

    // Right hand stays on the grip; the trigger finger follows the shot.
    blend(kit.right.grip, kit.right.grip, 0, R.grip)
    const squeeze = clamp(p.recoil * 1.6),
      // Finger rests along the shell until the sight is up or a shot is on its way.
      press = Math.max(ease(0.55, 0.95, A) * 0.72, squeeze)
    const f = R.grip.fingers[0]
    f[1] += press * 0.2
    f[2] += press * 0.72 + squeeze * 0.12
    f[3] += press * 0.42 + squeeze * 0.1
    elbow.set(mix(0.21, 0.17, a), mix(-0.33, -0.27, a) - S * 0.05, 0.06 + S * 0.03)
    seat(R, kit.right.at, kit.right.turn, elbow)

    // Left hand walks between its holds.
    if (r < 0) go(kit.left, kit.left, 0, L.grip)
    else if (r < 0.62) {
      go(kit.left, kit.onMag, ease(0.05, 0.19, r), L.grip)
      if (r > 0.12) {
        const k = ease(0.17, 0.2, r)
        v.copy(holdAt).sub(pivot).applyQuaternion(offTurn).add(pivot).add(offAt)
        holdAt.lerp(v, k)
        holdTurn.premultiply(offTurn)
      }
      // Reach round the kit, not through it.
      const arc = hump(r, 0.05, 0.11, 0.12, 0.19)
      holdAt.x -= arc * 0.045
      holdAt.y -= arc * 0.03
    } else if (r < 0.86) {
      go(kit.onMag, kit.onBolt, ease(0.64, 0.75, r), L.grip)
      const arc = hump(r, 0.63, 0.69, 0.7, 0.77)
      holdAt.x -= arc * 0.05
      holdAt.z += pull * kit.travel
      const off = ease(0.835, 0.86, r)
      holdAt.x -= off * 0.012
      holdAt.z += off * 0.012
    } else {
      go(kit.onBolt, kit.left, ease(0.86, 0.98, r), L.grip)
      const arc = hump(r, 0.86, 0.91, 0.92, 0.99),
        off = 1 - ease(0.86, 0.9, r)
      holdAt.x -= arc * 0.05 + off * 0.012
      holdAt.y -= arc * 0.02
      holdAt.z += off * 0.012
    }
    elbow.set(mix(-0.19, -0.15, a) - away * 0.02, mix(-0.34, -0.3, a) - away * 0.08, 0.02 + low * 0.04)
    seat(L, holdAt, holdTurn, elbow)

    // Light and glass.
    if (p.flash > wasFlash + 0.05) seed = (seed + 1.618) % 97
    wasFlash = p.flash
    const f0 = clamp(p.flash)
    burst.visible = f0 > 0.01
    burst.rotation.z = seed * 2.4
    burst.scale.setScalar(
      (p.weapon === 'compact' ? 0.3 : 0.62) *
        mix(0.7, 1, heavy) *
        (0.75 + f0 * 0.35 + Math.sin(seed * 9) * 0.1),
    )
    paints.burst.uniforms.seed.value = seed
    paints.shared.flash.value = f0
    paints.shared.flashAt.value.copy(kit.muzzle).applyQuaternion(gun.quaternion).add(gun.position)
    paints.shared.torch.value = p.torch ? 1 : 0
    paints.shared.led.value = p.night ? 0.7 : 1
    paints.glass.uniforms.night.value = p.night ? 1 : 0
    paints.glass.uniforms.power.value = p.night ? 0.55 : 1
  }
  let gone = false
  return {
    root,
    update,
    dispose() {
      if (gone) return
      gone = true
      root.removeFromParent()
      for (const k of kits.values()) for (const g of [k.body, k.mag, k.bolt, k.decals]) g.dispose()
      for (const g of [
        right.hand,
        right.marks,
        left.hand,
        left.marks,
        panes.flat,
        panes.round,
        burst.geometry,
        empty,
      ])
        g.dispose()
      R.mesh.skeleton.dispose()
      L.mesh.skeleton.dispose()
      paints.dispose()
    },
  }
}
/** One star facing the player and two crossed tongues along the bore. */
function flashShape() {
  const p: number[] = [],
    uv: number[] = [],
    side: number[] = []
  const quad = (c: [number, number, number][], s: number) => {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      p.push(...c[i])
      uv.push(i === 1 || i === 2 ? 1 : 0, i > 1 ? 1 : 0)
      side.push(s)
    }
  }
  const w = 0.105
  quad(
    [
      [-w, -w, 0],
      [w, -w, 0],
      [w, w, 0],
      [-w, w, 0],
    ],
    0,
  )
  quad(
    [
      [-0.055, 0, 0.01],
      [-0.055, 0, -0.25],
      [0.055, 0, -0.25],
      [0.055, 0, 0.01],
    ],
    1,
  )
  quad(
    [
      [0, -0.055, 0.01],
      [0, -0.055, -0.25],
      [0, 0.055, -0.25],
      [0, 0.055, 0.01],
    ],
    1,
  )
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setAttribute('side', new T.Float32BufferAttribute(side, 1))
  return g
}
