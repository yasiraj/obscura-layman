/** The harbour crew, rescue launch, swimmers and self-inflating aid packs. */
import * as T from 'three'
import type { Target } from '../contract'
import type { Actor } from '../crowd'
import type { MetroCity, Point } from '../metro/atlas'
import type { Stage } from '../stage'
import { jacket, buoy } from './rescueGear'
import { clamp, smooth } from '../util'
import { findHarbour, releaseHeight, type Lifeline } from './lifeline'

export function makeWaterRescue(stage: Stage<MetroCity>, flight: Lifeline, from: Point, id: number) {
  const { state: s } = flight
  const site = findHarbour(stage.world.plan, from, stage.world.rescueClear)
  stage.world.root.userData.rescueWater = site
  const group = new T.Group()
  group.name = 'Harbour rescue'
  stage.scene.add(group)
  const carrier = stage.unit('lifter', 1, {
    id: 'm-rescue-' + id,
    name: 'Rescue lifter',
    kind: 'drone',
    side: 'friendly',
    hp: 190,
    aloft: true,
  })
  carrier.state.throttle = carrier.state.lamps = 1
  const boat = stage.unit('skiff', 1, {
    id: 'm-launch-' + id,
    name: 'Harbour launch',
    kind: 'ship',
    side: 'friendly',
    hp: 230,
  })
  boat.state.lamps = 1
  const ember = new T.MeshStandardMaterial({ color: 0xff561a, roughness: 0.57, emissive: 0x570c00 })
  const tape = new T.MeshStandardMaterial({ color: 0xfffeea, roughness: 0.34, emissive: 0x413826 })
  const button = new T.MeshBasicMaterial({ color: new T.Color(9, 5.8, 1.8) })
  const strap = new T.MeshStandardMaterial({ color: 0x14232a, roughness: 0.85 })
  const vest = jacket(),
    inflated = buoy()
  const coated = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.69, emissive: 0x1b0a00 })
  const cube = new T.BoxGeometry()
  const flash = new T.SphereGeometry(0.065, 8, 5)
  const foam = new T.RingGeometry(0.94, 1.03, 42).rotateX(-Math.PI / 2)
  const ripple = new T.MeshBasicMaterial({
    color: 0xe9ffff,
    opacity: 0.39,
    transparent: true,
    depthWrite: false,
  })

  function ring() {
    const r = new T.Mesh(inflated, coated)
    r.castShadow = r.receiveShadow = true
    group.add(r)
    return r
  }
  function box(g: T.Object3D, m: T.Material, x: number, y: number, z: number, w: number, h: number, d: number) {
    const o = new T.Mesh(cube, m)
    o.position.set(x, y, z)
    o.scale.set(w, h, d)
    o.castShadow = true
    g.add(o)
  }
  const parcel = new T.Group()
  box(parcel, ember, 0, 0, 0, 0.77, 0.42, 0.51)
  for (const x of [-0.23, 0.23]) box(parcel, strap, x, 0, 0, 0.076, 0.44, 0.54)
  box(parcel, tape, 0, 0.218, 0, 0.37, 0.014, 0.3)
  group.add(parcel)
  // Miniature strobes remain visible from the side during a bank.
  const callout = new T.Mesh(flash, button)
  callout.position.set(0, 2.4, 0.2)
  boat.craft.root.add(callout)
  const waiting = ring()
  const splash = new T.Mesh(foam, ripple)
  group.add(splash)
  function crew(model: number): Actor {
    const a: Actor = {
      model,
      x: site.x,
      y: 0,
      z: site.z,
      heading: 0,
      clip: 'talk',
      phase: model * 0.839,
      scale: 1,
      wound: 0,
      heat: 1,
    }
    stage.state.crew.push(a)
    return a
  }
  const helm = crew(2),
    watch = crew(5)
  helm.clip = 'idle'
  const people = s.people.map((p, i) => {
    const person = crew((i * 3 + id) % 11)
    const life = new T.Mesh(vest, coated)
    life.castShadow = true
    const light = new T.Mesh(flash, button)
    light.position.set(0.151, 0.207, 0.08)
    light.scale.setScalar(0.5)
    life.add(light)
    const foamLine = new T.Mesh(foam, ripple)
    foamLine.position.y = -0.085
    life.add(foamLine)
    group.add(life)
    const target: Target = {
      position: new T.Vector3(),
      heading: 0,
      half: new T.Vector3(0.4, 0.36, 0.4),
      id: 'm-swimmer-' + id + '-' + i,
      name: 'Swimmer ' + p.number,
      kind: 'infrastructure',
      side: 'civilian',
      maxHp: 1,
      hp: 1,
      setDamage() {},
    }
    return { person, life, light, foamLine, target, aid: ring() }
  })
  // Start clear of the flight path so the boat does not obscure the drone from above.
  const launch = new T.Vector3(site.x - 16 * Math.cos(s.heading), 0, site.z - 16 * Math.sin(s.heading))
  const pip = new T.Vector3(),
    at = new T.Vector3(),
    focus = new T.Vector3()
  let heading = Math.atan2(s.people[0].x, -s.people[0].z)
  let last = -10
  const beam = new T.Vector2(site.x, site.z)
  const sight = new T.Vector3()
  const plane = stage.waterline
  function show(dt: number) {
    const t = stage.state.time
    const pack = s.pack
    const x = site.x + s.x,
      z = site.z + s.z
    const heave = Math.sin(t * 2.51) * 0.1
    carrier.place(x, releaseHeight + 0.65 + heave, z, s.heading)
    const drone = carrier.craft.root
    const cs = Math.cos(s.heading),
      sn = Math.sin(s.heading)
    drone.rotation.order = 'YXZ'
    drone.rotation.x = -(sn * s.vx - cs * s.vz) * 0.018
    drone.rotation.z = -(cs * s.vx + sn * s.vz) * 0.023
    pip.set(site.x + s.aimX, 0, site.z + s.aimZ)
    pip.y = plane(pip.x, pip.z)
    parcel.visible = pack.active || s.ready
    if (pack.active) {
      parcel.position.set(site.x + pack.x, pack.y - 0.28, site.z + pack.z)
      parcel.rotation.set(0.9 * pack.age, s.heading, pack.age * 1.4)
    } else {
      parcel.position.set(x, releaseHeight - 0.16 + heave, z)
      parcel.rotation.set(0, -s.heading, 0)
    }
    const since = s.time - pack.splash
    splash.visible = since < 1.1
    waiting.visible = pack.hit === -1 && since < 1.9
    at.set(site.x + pack.x, 0, site.z + pack.z)
    at.y = plane(at.x, at.z) + 0.06
    if (last !== pack.splash) {
      stage.effects.explode(at, 'cannon', 'water')
      last = pack.splash
    }
    if (splash.visible) {
      splash.position.copy(at)
      splash.scale.setScalar(0.18 + since * 2.25)
    }
    if (waiting.visible) {
      waiting.position.copy(at)
      waiting.scale.setScalar(Math.max(0.07, smooth(0, 0.27, since) * smooth(1.9, 1.45, since)))
    }
    for (let i = 0; i < people.length; i++) {
      const { person, life, foamLine, light, target, aid } = people[i],
        p = s.people[i]
      const px = site.x + p.x,
        pz = site.z + p.z,
        level = plane(px, pz)
      const bob = Math.sin(t * 2.7 + p.phase) * 0.055
      const turn = p.phase + 0.41 * Math.sin(t * 0.55)
      life.position.set(px, level + 0.169 + bob, pz)
      life.rotation.set(bob, turn, bob * 0.68)
      foamLine.scale.setScalar(0.65 + Math.sin(t * 2.7 + p.phase) * 0.25)
      light.visible = !p.safe && (t + p.phase) % 1.28 < 0.21
      target.heading = turn
      target.position.set(px, level + 0.24, pz)
      person.x = px
      person.y = level - 1.192 + bob
      person.z = pz
      person.heading = turn
      aid.visible = p.safe
      if (p.safe) {
        const duration = s.time - p.securedAt
        const k = pack.hit === i ? 1 - smooth(0, 1.25, duration) : 0
        aid.position.set(px + (at.x - px) * k, level + 0.09 + bob, pz + (at.z - pz) * k)
        aid.position.y += k * (at.y - level)
        aid.scale.setScalar(0.19 + 0.81 * smooth(0, 0.24, duration))
        aid.rotation.set(0.09 * Math.cos(t + p.phase), turn, bob)
      }
    }
    // Approach a secured swimmer and idle abeam, outside the exclusion area
    // around everyone in the water. Keep the bow clear of the flotation ring.
    const first = people.findIndex((_, i) => s.people[i].safe)
    const goal = people[first < 0 ? s.selected : first].target.position
    const dx = goal.x - launch.x,
      dz = goal.z - launch.z
    const turn = Math.atan2(dx, -dz) - heading
    heading += clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -dt * 0.8, dt * 0.8)
    let speed = first < 0 ? 0 : clamp((Math.hypot(dx, dz) - 6) * 0.58, 0, 4.2)
    const ux = Math.sin(heading),
      uz = -Math.cos(heading)
    for (const { target } of people) {
      const d = target.position
      if ((d.x - launch.x) * ux + (d.z - launch.z) * uz > 0)
        speed = Math.min(speed, Math.max(0, (launch.distanceTo(d) - 5.7) * 0.7))
    }
    launch.x += speed * ux * dt
    launch.z += speed * uz * dt
    launch.y = plane(launch.x, launch.z)
    boat.place(launch.x, launch.y, launch.z, heading)
    boat.state.throttle = 0.2 + speed * 0.16
    boat.craft.root.rotation.order = 'YXZ'
    boat.craft.root.rotation.x =
      (plane(launch.x + ux * 2, launch.z + uz * 2) - plane(launch.x - ux * 2, launch.z - uz * 2)) * 0.25
    boat.craft.root.rotation.z =
      (plane(launch.x - uz, launch.z + ux) - plane(launch.x + uz, launch.z - ux)) * 0.5
    callout.visible = t % 1 < 0.12 || (t + 0.18) % 1 < 0.12
    helm.x = launch.x - ux * 0.83
    helm.z = launch.z - uz * 0.83
    helm.y = launch.y + 0.33
    helm.heading = Math.PI - heading
    watch.x = launch.x + ux * 1.83
    watch.z = launch.z + uz * 1.83
    watch.y = launch.y + 0.38
    watch.heading = Math.PI - heading
    stage.sea.launch.set(launch.x, launch.z, ux, uz)
    stage.sea.boatSpeed.value = speed / 4.2
    const selected = people[s.selected].target.position
    // As the pilot approaches someone, the light picks them up before the
    // package goes. It follows the package to splashdown, then returns.
    sight.copy(selected)
    if (pack.active) sight.copy(parcel.position)
    else if (since < 1.65) sight.copy(at)
    const blend = 1 - Math.exp(-dt * (pack.active ? 14 : 5))
    if (!s.time) focus.copy(sight)
    else focus.lerp(sight, blend)
    const reach = Math.min(1, 8.5 / Math.max(0.05, Math.hypot(focus.x - x, focus.z - z)))
    beam.x += (x + (focus.x - x) * reach - beam.x) * blend
    beam.y += (z + (focus.z - z) * reach - beam.y) * blend
    stage.sea.rescueLight.set(x, z, beam.x, beam.y)
  }
  show(0)
  function dispose() {
    if (stage.world.root.userData.rescueWater === site) delete stage.world.root.userData.rescueWater
    stage.sea.boatSpeed.value = -1
    for (const u of [carrier, boat]) {
      u.target.hp = 0
      stage.remove(u)
    }
    group.removeFromParent()
    for (const o of [ember, tape, button, strap, vest, inflated, coated, cube, flash, foam, ripple]) o.dispose()
  }
  return { site, carrier, boat, people, pip, focus, at, parcel, show, dispose }
}
export type WaterRescue = ReturnType<typeof makeWaterRescue>
