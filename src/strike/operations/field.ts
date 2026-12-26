/** Physical locations and moving relief equipment seen through the sensor. */
import * as T from 'three'
import type { Target } from '../contract'
import type { MetroCity } from '../metro/atlas'
import type { Stage, Unit } from '../stage'
import { clamp, random, smooth } from '../util'
import type { Beat, Operation } from './briefs'
import type { Convoy } from './convoy'
import type { OperationRules } from './rules'

type Pin = { target: Target; code: string; correct: boolean; object: T.Group }
const tags = ['A8', 'R3', 'E6', 'P8', 'G7', 'B2', 'J5', 'D4', 'Q9']
export function makeField(stage: Stage<MetroCity>, op: Operation, convoy: Convoy, run: OperationRules) {
  const { world, scene } = stage
  const { state: s } = run
  const landmark = world.targets.find((t) => t.id === 'landmark')!
  const root = new T.Group()
  root.name = 'Meridian relief equipment'
  scene.add(root)
  const gold = new T.MeshStandardMaterial({ color: 0xffb438, emissive: 0x7c3305, roughness: 0.65 })
  const ink = new T.MeshStandardMaterial({ color: 0x1b2a35, metalness: 0.46, roughness: 0.48 })
  const cloth = new T.MeshStandardMaterial({ color: 0xdcded3, roughness: 0.9, side: T.DoubleSide })
  const flash = new T.MeshBasicMaterial({ color: 0xffd177, toneMapped: false })
  const pad = new T.MeshBasicMaterial({
    color: 0xf1bd52,
    transparent: true,
    opacity: 0.79,
    side: T.DoubleSide,
    depthWrite: false,
  })
  const box = new T.BoxGeometry()
  const ring = new T.RingGeometry(5.6, 6.1, 64).rotateX(-Math.PI / 2)
  const dome = new T.SphereGeometry(3.9, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2.6)
  const rope = new T.CylinderGeometry(0.025, 0.025, 1, 4)
  const panels = new T.SphereGeometry(3.92, 3, 8, 0, Math.PI / 6, 0, Math.PI / 2.6)
  const makeBox = (
    parent: T.Object3D,
    m: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) => {
    const piece = new T.Mesh(box, m)
    piece.scale.set(w, h, d)
    piece.position.set(x, y, z)
    piece.castShadow = true
    parent.add(piece)
    return piece
  }
  const crate = (parent: T.Object3D) => {
    makeBox(parent, gold, 0, 0, 0, 1.65, 1.24, 1.4)
    for (const x of [-0.55, 0.55]) makeBox(parent, ink, x, 0, 0, 0.13, 1.29, 1.45)
    makeBox(parent, cloth, 0, 0, 0.706, 0.6, 0.6, 0.024)
    makeBox(parent, ink, 0, 0, 0.73, 0.14, 0.4, 0.025)
    makeBox(parent, ink, 0, 0, 0.73, 0.4, 0.14, 0.025)
  }
  const drop = new T.Group(),
    sail = new T.Group()
  root.add(drop)
  drop.add(sail)
  crate(drop)
  sail.position.y = 6.2
  sail.add(new T.Mesh(dome, cloth))
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3
    const stripe = new T.Mesh(panels, gold)
    stripe.rotation.y = a
    sail.add(stripe)
    const wire = new T.Mesh(rope, ink)
    const top = new T.Vector3(3.65 * Math.cos(a), 7.25, 3.65 * Math.sin(a))
    wire.scale.y = top.length()
    wire.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), top.clone().normalize())
    wire.position.copy(top).multiplyScalar(0.5)
    wire.position.y -= 6.2
    sail.add(wire)
  }
  drop.visible = false
  let pins: Pin[] = []
  let lift: Unit | null = null
  let travel = 0,
    duration = 0,
    drift = 0
  const source = new T.Vector3(),
    destination = new T.Vector3()
  const lead = () => convoy.units.find((u) => u.target.hp > 0)?.target
  const focus = () => pins.find((p) => p.correct)?.target ?? lead() ?? landmark
  const anchor = () => lift?.target ?? lead() ?? landmark
  /** Take the roof closest to a call. Only pick occupied lots, with real roof heights. */
  function rooftop(f: number, avoid: T.Vector3[] = []) {
    const v = convoy.at(f)
    let best = Infinity
    const result = v.clone()
    for (const lot of world.plan.lots) {
      const dx = lot.x - v.x,
        dz = lot.z - v.z
      const dist = dx * dx + dz * dz
      if (
        dist >= best ||
        Math.min(lot.w, lot.d) < 10 ||
        avoid.some((a) => (a.x - lot.x) ** 2 + (a.z - lot.z) ** 2 < 90 ** 2)
      )
        continue
      const y = world.roof(lot.x, lot.z)
      if (y < lot.y + 1 || y > lot.y + 180) continue
      best = dist
      result.set(lot.x, y + 0.4, lot.z)
    }
    return result
  }
  function pin(point: T.Vector3, label: string, code: string, correct: boolean) {
    const object = new T.Group()
    root.add(object)
    object.position.copy(point)
    const circle = new T.Mesh(ring, pad)
    circle.position.y = 0.3
    object.add(circle)
    makeBox(object, ink, 0, 0.5, 0, 1.95, 1, 1.5)
    makeBox(object, gold, 0, 1.06, 0, 2, 0.17, 1.56)
    makeBox(object, ink, 0, 2.42, 0, 0.15, 3, 0.15)
    makeBox(object, flash, 0, 4.1, 0, 0.5, 0.72, 0.5)
    for (const x of [-1, 1]) makeBox(object, cloth, x * 1.3, 1, 0, 0.38, 1.85, 0.4)
    const t: Target = {
      id: 'm-pin-' + s.index + '-' + pins.length,
      name: label,
      position: point.clone().add(new T.Vector3(0, 2, 0)),
      half: new T.Vector3(3, 2, 3),
      heading: 0,
      hp: 1,
      maxHp: 1,
      kind: 'infrastructure',
      side: 'friendly',
      setDamage() {},
    }
    pins.push({ target: t, object, code, correct })
  }
  function reset(b: Beat) {
    for (const p of pins) {
      p.target.hp = 0
      p.object.removeFromParent()
    }
    pins = []
    if (lift) {
      lift.target.hp = 0
      stage.remove(lift)
      lift = null
    }
    travel = duration = 0
    drop.visible = false
    if (!('at' in b)) return
    const spot =
      b.at === 'landmark'
        ? new T.Vector3(world.plan.plaza.x, world.plan.plaza.y, world.plan.plaza.z)
        : rooftop(b.at)
    if (b.at === 'landmark') {
      // The centre of a stadium or arch can be open. Use an actual point on the monument.
      let high = spot.y
      for (let i = -5; i <= 5; i++)
        for (let j = -5; j <= 5; j++) {
          const x = world.plan.plaza.x + i * 7,
            z = world.plan.plaza.z + j * 7
          const h = world.roof(x, z)
          if (h > high) {
            high = h
            spot.set(x, h + 0.3, z)
          }
        }
    }
    if (b.kind === 'search') {
      const rnd = random(op.seed + s.index)
      const place = Math.floor(rnd() * 3)
      let a = 0
      const taken = [spot]
      for (let j = 0; j < 3; j++) {
        const right = place === j
        const point = right
          ? spot
          : rooftop(clamp(b.at + (a++ === 0 ? (b.at > 0.6 ? -0.31 : 0.31) : b.at > 0.4 ? -0.21 : 0.57)), taken)
        if (!right) taken.push(point)
        const code = right ? b.code : tags[(j + s.index + op.number) % tags.length]
        pin(point, 'Beacon ' + (j + 1), code === b.code && !right ? 'K8' : code, right)
      }
    } else pin(spot, b.label, '', true)
  }
  function launch() {
    const b = run.current()
    if (b.kind !== 'airlift') return
    const from = lead()?.position ?? convoy.at(b.at < 0.5 ? 0.9 : 0.05)
    source.copy(from)
    destination.copy(focus().position)
    if (source.distanceTo(destination) < 320) source.copy(convoy.at(b.at < 0.5 ? 0.95 : 0.06))
    source.y = Math.max(source.y, stage.surface(source.x, source.z)) + 26
    destination.y += 4
    duration = clamp(source.distanceTo(destination) / 33, 26, 54)
    lift = stage.unit('quad', 1, {
      id: 'm-lift-' + s.index,
      kind: 'drone',
      side: 'friendly',
      name: 'Rescue drone',
      hp: 190,
      aloft: true,
    })
    lift.place(source.x, source.y, source.z, 0)
    lift.state.throttle = 1
    lift.state.lamps = 1
    const cargo = new T.Group()
    cargo.scale.setScalar(0.5)
    cargo.position.y = -0.76
    crate(cargo)
    lift.craft.root.add(cargo)
  }
  function update(dt: number) {
    const time = stage.state.time
    flash.color.setScalar(1 + 4 * Math.max(0, Math.cos(time * 6)) ** 10)
    pad.opacity = 0.7 + 0.21 * Math.sin(time * 3)
    if (drop.visible) {
      const f = 1 - s.packageTime / 3.5
      const at = focus().position
      drop.position.set(
        at.x + drift * f + Math.sin(f * 5) * 0.7,
        at.y + 100 * (1 - f) + 0.6,
        at.z + Math.sin(f * Math.PI) * 5,
      )
      drop.rotation.y = f * 0.95
      sail.rotation.z = Math.sin(f * 8) * 0.09
      sail.visible = f < 0.99
    }
    if (lift && lift.target.hp > 0) {
      travel = Math.min(duration, travel + dt)
      const f = travel / duration,
        p = lift.craft.root.position
      const t = smooth(0.05, 0.94, f)
      p.lerpVectors(source, destination, t)
      const peak = Math.max(240, source.y + 70, destination.y + 90)
      p.y = Math.max(stage.surface(p.x, p.z) + 4, p.y + (peak - p.y) * smooth(0, 0.18, f) * smooth(1, 0.8, f))
      const h = Math.atan2(destination.x - source.x, source.z - destination.z)
      lift.place(p.x, p.y + Math.sin(time * 2) * 0.18, p.z, h)
      lift.craft.root.rotation.x = -0.14 * Math.sin(Math.PI * f)
      lift.craft.root.rotation.z = 0.06 * Math.sin(time * 0.88)
    }
  }
  return {
    reset,
    update,
    lead,
    focus,
    anchor,
    launch,
    landmark,
    get pins() {
      return pins
    },
    get lift() {
      return lift
    },
    get progress() {
      return duration === 0 ? 0 : travel / duration
    },
    release(offset: number) {
      drift = offset * 18
      drop.visible = true
      update(0)
    },
    dispose() {
      for (const m of [ink, cloth, flash, pad, gold, box, ring, rope, dome, panels]) m.dispose()
      root.removeFromParent()
    },
  }
}
export type Field = ReturnType<typeof makeField>
