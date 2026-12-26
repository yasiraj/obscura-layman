/** Physical locations and moving relief equipment seen through the sensor. */
import * as T from 'three'
import { lifterMounts } from '../craft/lifter'
import type { Target } from '../contract'
import type { MetroCity } from '../metro/atlas'
import type { Stage, Unit } from '../stage'
import { canvasTexture, clamp, random, smooth } from '../util'
import type { Beat, Operation } from './briefs'
import { makeDeck } from './landingDeck'
import { supplies } from './rescueGear'
import { makeWaterRescue, type WaterRescue } from './waterRescue'
import { lampPhase } from './rescue'
import type { Convoy } from './convoy'
import type { OperationRules } from './rules'

type Pin = { target: Target; code: string; correct: boolean; object: T.Group; lamp?: T.Group }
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
  const up = new T.Vector3(0, 1, 0)
  const sling = new T.Group()
  const load = new T.Group()
  const cable = new T.Mesh(rope, ink)
  const hook = new T.Vector3(),
    wireDelta = new T.Vector3()
  const haloMap = canvasTexture(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 1, 32, 32, 32)
    g.addColorStop(0, '#fff')
    g.addColorStop(0.16, '#ffffffe6')
    g.addColorStop(0.36, '#ffca6894')
    g.addColorStop(1, '#ffe8ad00')
    c.fillStyle = g
    c.fillRect(0, 0, 64, 64)
  })
  const halo = new T.SpriteMaterial({
    map: haloMap,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
  })
  const beacon = new T.MeshBasicMaterial({ color: new T.Color(5, 3.8, 1.6) })
  const landing = new T.RingGeometry(0.92, 1, 56).rotateX(-Math.PI / 2)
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
  const goods = supplies()
  const casing = new T.MeshStandardMaterial({ vertexColors: true, emissive: 0x120900, roughness: 0.74 })
  const crate = (parent: T.Object3D) => {
    const part = new T.Mesh(goods, casing)
    part.castShadow = part.receiveShadow = true
    parent.add(part)
  }
  crate(load)
  load.scale.setScalar(0.82)
  sling.add(load, cable)
  sling.visible = false
  root.add(sling)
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
  let deck: ReturnType<typeof makeDeck> | null = null
  let pins: Pin[] = []
  let lift: Unit | null = null
  let carrier: Unit | null = null
  let water: WaterRescue | null = null
  let platform: T.Vector3 | null = null
  let platformAt = -1
  const sector = new T.Vector3()
  let travel = 0,
    duration = 0,
    drift = 0
  const source = new T.Vector3(),
    destination = new T.Vector3()
  const lead = () => convoy.units.find((u) => u.target.hp > 0)?.target
  const focus = () =>
    water?.people[s.lifeline?.state.selected ?? 0].target ??
    pins.find((p) => p.correct)?.target ??
    lead() ??
    landmark
  const anchor = () => water?.boat.target ?? lift?.target ?? lead() ?? landmark
  /** Take the roof closest to a call. Only pick occupied lots, with real roof heights. */
  function rooftop(f: number, avoid: T.Vector3[] = [], flat = false): T.Vector3 {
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
      if (flat) {
        let room = true
        for (const x of [-4, 0, 4])
          for (const z of [-4, 0, 4]) if (Math.abs(world.roof(lot.x + x, lot.z + z) - y) > 0.35) room = false
        if (!room) continue
      }
      best = dist
      result.set(lot.x, y + 0.4, lot.z)
    }
    return flat && best === Infinity ? rooftop(f, avoid) : result
  }
  function pin(point: T.Vector3, label: string, code: string, correct: boolean) {
    const object = new T.Group()
    root.add(object)
    object.position.copy(point)
    const b = run.current()
    const rescue = b.kind === 'locate' || b.kind === 'signal' || b.kind === 'winch'
    let lamp: T.Group | undefined
    if (rescue) {
      // The deck, lamps and waiting crew are physical scene objects, visible in both cameras.
      makeBox(object, ink, 0, -0.16, 0, 8.6, 0.36, 8.6)
      deck ??= makeDeck()
      deck.attach(object, b.kind === 'winch')
      for (const sign of [-1, 1]) {
        makeBox(object, gold, sign * 4, 0.04, 0, 0.1, 0.01, 8.1)
        makeBox(object, gold, 0, 0.04, sign * 4, 8.1, 0.01, 0.1)
        for (const z of [-3.94, 3.94]) makeBox(object, beacon, sign * 3.94, 0.14, z, 0.15, 0.18, 0.15)
      }
      for (const sign of [-1, 1]) {
        const x = sign * 0.9,
          z = -3.45
        stage.state.crew.push({
          model: (op.seed + stage.state.crew.length) % 11,
          x: point.x + x,
          y: point.y + 0.02,
          z: point.z + z,
          heading: -sign * 0.68,
          clip: sign > 0 ? 'phone' : 'talk',
          phase: 0.38,
          scale: 1,
          wound: 0,
          heat: 1,
        })
      }
      const circle = new T.Mesh(landing, pad)
      circle.scale.setScalar(s.winch?.state.radius ?? 2.6)
      circle.position.y = 0.065
      object.add(circle)
      if (b.kind !== 'winch') {
        makeBox(object, gold, 0, 0.28, 0, 0.72, 0.56, 0.66)
        makeBox(object, ink, 0, 1, 0, 0.09, 1.45, 0.09)
        lamp = new T.Group()
        object.add(lamp)
        makeBox(lamp, beacon, 0, 1.85, 0, 0.42, 0.36, 0.42)
        const glow = new T.Sprite(halo)
        glow.scale.set(6, 6, 1)
        glow.position.y = 2.14
        lamp.add(glow)
      }
    } else {
      const circle = new T.Mesh(ring, pad)
      circle.position.y = 0.3
      object.add(circle)
      makeBox(object, ink, 0, 0.5, 0, 1.95, 1, 1.5)
      makeBox(object, gold, 0, 1.06, 0, 2, 0.17, 1.56)
      makeBox(object, ink, 0, 2.42, 0, 0.15, 3, 0.15)
      makeBox(object, flash, 0, 4.1, 0, 0.5, 0.72, 0.5)
      for (const x of [-1, 1]) makeBox(object, cloth, x * 1.3, 1, 0, 0.38, 1.85, 0.4)
    }
    const t: Target = {
      id: (b.kind === 'winch' ? 'm-winch-pad-' : 'm-pin-') + s.index + '-' + pins.length,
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
    pins.push({ target: t, object, code, correct, lamp })
  }
  function clear() {
    stage.state.crew.length = 0
    if (water) {
      water.dispose()
      water = null
    }
    if (carrier) {
      carrier.target.hp = 0
      stage.remove(carrier)
      carrier = null
    }
    sling.visible = false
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
  }
  function reset(b: Beat) {
    clear()
    if (!('at' in b)) return
    if (b.kind === 'lifeline') {
      water = makeWaterRescue(stage, s.lifeline!, convoy.at(b.at), s.index)
      return
    }
    const spot =
      b.at === 'landmark'
        ? new T.Vector3(world.plan.plaza.x, world.plan.plaza.y, world.plan.plaza.z)
        : b.kind === 'winch' && platformAt === b.at && platform
          ? platform.clone()
          : rooftop(b.at, [], b.kind === 'signal' || b.kind === 'locate' || b.kind === 'winch')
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
    if (b.kind === 'locate' || b.kind === 'signal' || b.kind === 'winch') {
      platform = spot.clone()
      platformAt = b.at
      const rnd = random(op.seed + s.index + Math.round(1e4 * b.at))
      if (b.kind === 'locate') {
        const turn = rnd() * Math.PI * 2
        const distance = 190 + rnd() * 140
        const size = world.extent * 0.46
        sector.set(
          clamp(spot.x + Math.cos(turn) * distance, -size, size),
          spot.y,
          clamp(spot.z + Math.sin(turn) * distance, -size, size),
        )
        if (sector.distanceTo(spot) < 130) sector.lerpVectors(spot, landmark.position, 0.25)
        pin(spot, b.label, '', true)
      } else if (b.kind === 'signal') {
        // The first training light is deliberately a decoy. Teach changing roofs before confirming.
        const roll = rnd()
        const correct =
          op.id === 'dispatch-caldera' && !s.onCall ? 1 + Math.floor(roll * 2) : Math.floor(roll * 3)
        const used = [spot]
        for (let j = 0; j < 3; j++) {
          const right = j === correct
          const p = right
            ? spot
            : rooftop(
                clamp(
                  b.at + (used.length === 1 ? (b.at > 0.53 ? -0.16 : 0.17) : b.at > 0.48 ? 0.21 : -0.18),
                  0.05,
                  0.95,
                ),
                used,
                true,
              )
          if (!right) used.push(p)
          let code = b.pattern
          if (!right) {
            const i = (j + op.number) % code.length
            code = code.slice(0, i) + (code[i] === '.' ? '-' : '.') + code.slice(i + 1)
          }
          pin(p, 'Light ' + String.fromCharCode(65 + j), code, right)
        }
      } else {
        pin(spot, b.label, '', true)
        carrier = stage.unit('lifter', 1, {
          id: 'm-winch-' + s.index,
          name: 'Rescue lifter',
          kind: 'drone',
          side: 'friendly',
          hp: 190,
          aloft: true,
        })
        carrier.state.throttle = carrier.state.lamps = 1
        sling.visible = true
        rig()
      }
    } else if (b.kind === 'search') {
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
    lift = stage.unit('lifter', 1, {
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
    cargo.scale.setScalar(lifterMounts.cargo.scale)
    cargo.position.y = lifterMounts.cargo.y
    crate(cargo)
    lift.craft.root.add(cargo)
  }
  function rig() {
    const w = s.winch?.state
    if (!w || !platform || !carrier) return
    const at = platform
    deck?.update(w)
    const raise = w.planted ? Math.min(1, w.hold * 1.4) : 0
    carrier.place(at.x + w.anchorX, at.y + 16 + raise * 2, at.z + w.anchorZ, -0.42)
    carrier.craft.root.rotation.x = w.vz * 0.038
    carrier.craft.root.rotation.z = -w.vx * 0.038
    load.position.set(at.x + w.x, at.y + 0.57 + w.height, at.z + w.z)
    hook.copy(load.position)
    hook.y += 0.5 + raise * 12
    cable.position.lerpVectors(hook, carrier.target.position, 0.5)
    wireDelta.subVectors(carrier.target.position, hook)
    cable.scale.set(1.55, wireDelta.length(), 1.55)
    cable.quaternion.setFromUnitVectors(up, wireDelta.normalize())
  }
  function update(dt: number) {
    const time = stage.state.time
    water?.show(dt)
    for (const actor of stage.state.crew) actor.phase += dt
    for (const p of pins)
      if (p.lamp) p.lamp.visible = p.code ? lampPhase(p.code, s.since) >= 0 : time % 1.4 < 0.2
    rig()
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
    clear,
    update,
    rig,
    sector,
    load,
    get carrier() {
      return water?.carrier ?? carrier
    },
    get water() {
      return water
    },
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
      clear()
      deck?.dispose()
      for (const m of [
        ink,
        cloth,
        flash,
        pad,
        gold,
        box,
        ring,
        rope,
        dome,
        panels,
        haloMap,
        halo,
        landing,
        beacon,
        goods,
        casing,
      ])
        m.dispose()
      root.removeFromParent()
    },
  }
}
export type Field = ReturnType<typeof makeField>
