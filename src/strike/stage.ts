/** Everything both flights share: world, weapons, damage, people, radio and the camera frame. */
import * as T from 'three'
import type { Assets } from './assets'
import type { Visible } from './city/view'
import { blastDamage, gap, makeCombat, weapons, type Impact, type Shot } from './combat'
import type { Context, Craft, CraftName, Effects, Kind, MakeCraft, Scenery, Side, Target } from './contract'
import type { Crowd, Actor } from './crowd'
import type { Hud, Mark, Result, Settings } from './hud'
import type { Input } from './input'
import type { Mission } from './mission'
import type { Post, Sensor } from './post'
import { lines } from './script'
import { makeSea } from './sea'
import type { StrikeSound } from './sound'
import type { Story } from './stories'
import type { Townsfolk } from './townsfolk'
import { sway } from './steady'
import { clamp, random } from './util'
import { makeWeather, type Weather } from './weather'

export type Ground = Scenery & {
  height(x: number, z: number): number
  roof?(x: number, z: number): number
  wake?(at: T.Vector3, reach: number): Target[]
  shore: T.Texture
  extent: number
}
export type Tools = {
  renderer: T.WebGLRenderer
  post: Post
  assets: Assets
  hud: Hud
  sound: StrikeSound
  input: Input
  settings: Settings
  mission: Mission
  free: boolean
  /** Where the jet flies */
  map: Story['jet']['map']
  /** Size of the 3D picture against the canvas, for scenes with their own finish */
  scale?: number
}
export type Flight = {
  /** One frame of play */
  update(dt: number): void
  /** The flight is over; the shell decides what follows. */
  done: 'handover' | 'over' | null
  stage: Stage
  suspend?(paused: boolean): void
  debrief?(): Result
  dispose(): void
}
export type Unit = {
  target: Target
  craft: Craft
  state: { throttle: number; damage: number; pitch: number; roll: number; lamps: number }
  lift: number
  place(x: number, y: number, z: number, heading: number): void
}

export async function makeStage<G extends Ground>(
  tools: Tools,
  weather: Weather,
  build: (ctx: Context) => G,
  crafts: (ctx: Context) => MakeCraft,
  effectsFor: (ctx: Context, ground: (x: number, z: number) => number) => Effects,
) {
  const { renderer, assets, hud, sound, mission, post } = tools
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(50, innerWidth / innerHeight, 2, 60000)
  const sky = makeWeather(renderer, scene, assets)
  await sky.set(weather)
  const ctx: Context = { renderer, assets, sky }
  const world = build(ctx)
  scene.add(world.root)
  let cityLight = world.root.userData.meridian ? sky.cityLighting() : null
  let disposed = false
  async function setWeather(next: Weather) {
    if (disposed || !(await sky.set(next)) || disposed) return false
    if (cityLight) cityLight = sky.cityLighting()
    return true
  }
  const sea = makeSea(assets, world.shore, world.extent, world.root.userData.clarity as number | undefined)
  scene.add(sea.mesh)
  const effects = effectsFor(ctx, world.height)
  scene.add(effects.root)
  const make = crafts(ctx)
  const surface = (x: number, z: number) => Math.max(world.height(x, z), world.roof?.(x, z) ?? -100)
  const combat = makeCombat(surface)
  const targets: Target[] = [...world.targets]
  const units: Unit[] = []
  const rnd = random(99)
  const eyeSpeed = new T.Vector3()
  const eyeBefore = new T.Vector3()
  const streak = new T.Vector3()
  /** Where the camera points without the shake */
  const still = new T.Quaternion()
  const shakePose = new T.Quaternion()
  let shaken = false
  const look = {
    metro: !!cityLight,
    exposure: 1,
    sensor: 'colour' as Sensor,
    seconds: 0,
    damage: 0,
    g: 1,
    noise: 0,
    drops: 0,
  }
  const s = {
    time: 0,
    /** Knocks that die away, and the steady rumble of speed and rough air; both 0..1 */
    shake: 0,
    rumble: 0,
    people: null as Townsfolk | null,
    crowd: null as Crowd | null,
    /** The small monitor can still see a street long after the main camera has left it. */
    escortVisible: null as Visible | null,
    /** Roof crews and other people whose animation has its own timing. */
    crew: [] as Actor[],
    near: 60,
    limit: 900,
    quiet: false,
  }
  let onHit: ((t: Target, amount: number, i: Impact | null) => boolean) | null = null

  // ---- small scheduler in game time, so pausing freezes it
  const queue: { at: number; run(): void }[] = []
  const later = (seconds: number, run: () => void) => void queue.push({ at: s.time + seconds, run })

  const say = (id: string) => void (lines[id] && sound.say(lines[id]))
  const told = new Set<string>()
  /** A helpful line that is spoken at most once per flight. */
  const once = (id: string) => {
    if (told.has(id)) return
    told.add(id)
    say(id)
  }

  function unit(
    craft: CraftName,
    variant: number,
    o: { id: string; name: string; kind: Kind; side: Side; hp: number; aloft?: boolean; nonCombat?: boolean },
  ): Unit {
    const c = make(craft, variant)
    const u: Unit = {
      craft: c,
      lift: o.aloft ? 0 : c.half.y,
      state: { throttle: 0, damage: 0, pitch: 0, roll: 0, lamps: 0 },
      target: {
        id: o.id,
        name: o.name,
        kind: o.kind,
        side: o.side,
        position: new T.Vector3(),
        half: c.half.clone(),
        heading: 0,
        hp: o.hp,
        maxHp: o.hp,
        setDamage: (v) => void (u.state.damage = v),
      },
      place(x, y, z, heading) {
        c.root.position.set(x, y, z)
        c.root.rotation.set(0, -heading, 0)
        u.target.position.set(x, y + u.lift, z)
        u.target.heading = heading
      },
    }
    c.root.name = o.id
    scene.add(c.root)
    units.push(u)
    if (!o.nonCombat) targets.push(u.target)
    return u
  }
  function remove(u: Unit) {
    u.craft.root.removeFromParent()
    u.craft.dispose()
    units.splice(units.indexOf(u), 1)
    const i = targets.indexOf(u.target)
    if (i >= 0) targets.splice(i, 1)
  }

  const boom = (at: T.Vector3, size: number) => {
    const d = at.distanceTo(camera.position)
    later(Math.min(2.4, d / 520), () =>
      sound.cue(d < 700 ? 'blast' : 'blastFar', clamp(size * (1 - d / 9000), 0.12, 1)),
    )
    s.shake = Math.max(s.shake, clamp((size * 260) / Math.max(120, d)) * 0.9)
  }
  const spray = new T.Vector3()
  const spot = new T.Vector3()
  function harmPeople(at: T.Vector3, damage: number, radius: number, from: Side) {
    if (!s.people) return
    let killed = 0,
      hurt = 0
    for (const { person: p, killed: dead } of s.people.hurt(at.x, at.z, damage, radius)) {
      spray.set(p.x - at.x, 1.2, p.z - at.z).normalize()
      effects.wound(spot.set(p.x, p.y + 1.1, p.z), spray, dead ? 1 : 0.45)
      if (p.side !== 'civilian') continue
      if (dead) killed++
      else hurt++
    }
    // Only the player answers for the player's fire.
    if (killed + hurt && from === 'friendly') {
      mission.harm(killed, hurt)
      hud.hit('harm')
    }
    s.people.scare(at.x, at.z, 60 + radius * 5)
  }
  function kill(t: Target, from: Side) {
    const foot = spot.set(t.position.x, Math.max(0, world.height(t.position.x, t.position.z)), t.position.z)
    const air = t.kind === 'aircraft' || t.kind === 'drone'
    const type =
      t.id === 'fuel' || t.id === 'tanks' ? 'fuel' : t.id.startsWith('raider') ? 'small' : 'secondary'
    const wet = world.height(t.position.x, t.position.z) < 0
    // Fire rises fast, so it has to start low in the building to look like it comes out of it.
    const core =
      air || t.half.y < 5 ? t.position : new T.Vector3(t.position.x, (t.position.y + foot.y) / 2, t.position.z)
    effects.explode(core, type, air ? 'air' : wet ? 'water' : 'concrete')
    boom(t.position, type === 'fuel' ? 1.6 : 1)
    if (t.kind === 'vehicle')
      // It rolls on a little way, so the lasting fire starts where the wreck comes to rest.
      later(1.6, () => {
        const { x, z } = t.position
        effects.burn(new T.Vector3(x, Math.max(0, world.height(x, z)), z), 3, 90)
      })
    else if (!air)
      effects.burn(foot, t.kind === 'ship' ? 4 : clamp(Math.max(t.half.x, t.half.z) * 0.5, 5, 16), 260)
    if (type === 'fuel' || t.id === 'workshop') {
      const n = type === 'fuel' ? 5 : 4
      for (let i = 0; i < n; i++)
        later(0.6 + i * 0.75 + rnd() * 0.5, () => {
          spot.set(
            t.position.x + (rnd() - 0.5) * t.half.x * 1.6,
            t.position.y * 0.6,
            t.position.z + (rnd() - 0.5) * t.half.z * 1.6,
          )
          effects.explode(spot, i % 2 ? 'small' : 'secondary', 'concrete')
          boom(spot, 0.7)
        })
      if (type === 'fuel') harmPeople(t.position, 30, 42, from)
    }
    if (t.kind === 'vehicle' || t.kind === 'building') harmPeople(t.position, 12, t.half.length() + 5, from)
    if (from === 'friendly') {
      hud.hit(t.side === 'civilian' ? 'harm' : 'kill')
      hud.kill(t.name, t.side)
      // People may be inside or driving.
      if (t.side === 'civilian')
        t.kind === 'vehicle'
          ? mission.harm(1, 1)
          : t.kind === 'building'
            ? mission.harm(1, 3)
            : t.kind === 'ship' && mission.harm(3, 5)
    }
    mission.destroyed(t)
  }
  function damage(t: Target, amount: number, at: T.Vector3 | undefined, from: Side, i: Impact | null) {
    if (amount <= 0.5 || t.hp <= 0) return
    if (onHit?.(t, amount, i)) return
    t.hp = Math.max(0, t.hp - amount)
    t.setDamage(1 - t.hp / t.maxHp, at)
    if (t.hp === 0) kill(t, from)
    else if (from === 'friendly') hud.hit(t.side === 'civilian' ? 'harm' : 'hit')
  }
  function impact(i: Impact) {
    const w = i.shot.weapon,
      rule = weapons[w],
      from = i.shot.from
    // A target's box is taller than most of its roofs. Bombs go through and burst inside.
    if (w === 'bomb' && i.hit && i.hit.half.y > 6)
      i.at.y = Math.min(i.at.y, i.hit.position.y - i.hit.half.y * 0.45)
    effects.explode(i.at, w === 'cannon' ? 'cannon' : w === 'bomb' ? 'bomb' : 'small', i.surface)
    if (w !== 'cannon') boom(i.at, w === 'bomb' ? 1.4 : 0.8)
    let useful = false
    // Any building can be brought down, but only by hitting it: a blast next door scars it and no more.
    if (world.wake && i.surface !== 'air') targets.push(...world.wake(i.at, rule.radius))
    let struck = i.hit
    if (!struck && world.wake) {
      let near = 4
      for (const t of targets) {
        if (t.kind !== 'building' || t.hp <= 0) continue
        const d = gap(i.at, t)
        if (d < near) ((near = d), (struck = t))
      }
    }
    for (const t of [...targets]) {
      if (t.hp <= 0 || (t.side === from && t !== i.shot.target && t !== struck)) continue
      const d = t === struck ? 0 : gap(i.at, t)
      if (d >= rule.radius) continue
      if (t !== struck && t.id.startsWith('block-')) {
        const most = t.hp - t.maxHp * 0.3
        if (most > 0.5) damage(t, Math.min(most, blastDamage(d, rule) * 0.3), i.at, from, i)
        continue
      }
      if (from === 'friendly' && t.side !== 'civilian') useful = true
      damage(t, (d ? blastDamage(d, rule) : rule.damage) * i.shot.power, i.at, from, i)
    }
    if (from === 'friendly' && useful) mission.state.hits += w === 'cannon' ? 0.1 : 1
    if (i.surface !== 'air')
      harmPeople(
        i.at,
        w === 'cannon' ? 14 : w === 'bomb' ? 40 : 24,
        w === 'cannon' ? 2.6 : w === 'bomb' ? 34 : 15,
        from,
      )
  }

  // ---- visible missiles and bombs
  const shell = new T.CylinderGeometry(0.11, 0.13, 2.6, 8).rotateX(Math.PI / 2)
  const casing = new T.MeshStandardMaterial({ color: '#c9ccca', roughness: 0.5 })
  const flying = new Map<Shot, { mesh: T.Mesh; trail: ReturnType<Effects['trail']> | null }>()
  const ahead = new T.Vector3()
  function showShots() {
    for (const shot of combat.shots) {
      if (shot.weapon === 'cannon') continue
      let f = flying.get(shot)
      if (!f) {
        const mesh = new T.Mesh(shell, casing)
        if (shot.weapon === 'bomb') mesh.scale.set(2, 2, 1.1)
        scene.add(mesh)
        flying.set(
          shot,
          (f = {
            mesh,
            trail:
              shot.weapon === 'missile' ? effects.trail(shot.from === 'friendly' ? 'missile' : 'sam') : null,
          }),
        )
      }
      f.mesh.position.copy(shot.position)
      f.mesh.lookAt(ahead.copy(shot.position).add(shot.velocity))
      f.trail?.add(shot.position)
    }
    for (const [shot, f] of flying)
      if (!shot.alive) {
        f.mesh.removeFromParent()
        f.trail?.end()
        flying.delete(shot)
      }
  }

  // ---- marks on glass
  const p = new T.Vector3(),
    q = new T.Vector3()
  function project(at: T.Vector3) {
    p.copy(at).applyMatrix4(camera.matrixWorldInverse)
    const behind = p.z > -0.01
    const range = Math.max(0.01, Math.abs(p.z))
    q.copy(at).project(camera)
    return {
      x: ((q.x + 1) / 2) * innerWidth,
      y: ((1 - q.y) / 2) * innerHeight,
      behind,
      scale: innerHeight / (2 * Math.tan((camera.fov * Math.PI) / 360) * range),
    }
  }
  const marks: Mark[] = []
  const board = {
    marks,
    count: 0,
    clear: () => void (board.count = 0),
    add(at: T.Vector3, half: { x: number; y: number }, name: string, side: Side, selected = false) {
      const v = project(at)
      if (!selected && (v.behind || v.x < -40 || v.y < -40 || v.x > innerWidth + 40 || v.y > innerHeight + 40))
        return
      const m = (marks[board.count] ??= { x: 0, y: 0, w: 0, h: 0, name: '', distance: 0, side: 'civilian' })
      board.count++
      m.x = v.x
      m.y = v.y
      m.w = Math.max(9, half.x * v.scale)
      m.h = Math.max(9, half.y * v.scale)
      m.name = name
      m.side = side
      m.distance = at.distanceTo(camera.position)
      m.selected = selected
      m.behind = v.behind
    },
  }

  /** Runs the simulation; the flight has already moved its own craft and camera. */
  function advance(dt: number) {
    s.time += dt
    // Shake is only for the picture; the camera must not steer by it.
    if (shaken && camera.quaternion.equals(shakePose)) camera.quaternion.copy(still)
    shaken = false
    for (let i = queue.length - 1; i >= 0; i--) if (queue[i].at <= s.time) queue.splice(i, 1)[0].run()
    combat.advance(dt, targets, impact)
    showShots()
    s.people?.advance(dt, world.height)
    for (const u of units) u.craft.update(dt, u.state)
    const { orders, lines: spoken } = mission.take()
    // The last word of the flight does not wait behind old hints.
    if (orders.some((o) => o === 'won' || o === 'lost') && spoken.length) sound.hush()
    for (const id of spoken) say(id)
    return orders
  }
  /** Draws the frame around the current camera. */
  function draw(dt: number, focus: T.Vector3, span: number, rain = sky.state.preset.rain) {
    const eye = camera.position
    if (dt > 0) eyeSpeed.subVectors(eye, eyeBefore).divideScalar(dt)
    eyeBefore.copy(eye)
    if (eyeSpeed.lengthSq() > 640000) eyeSpeed.set(0, 0, 0)
    if (s.shake > 0.002 || s.rumble > 0.002) {
      still.copy(camera.quaternion)
      shaken = true
      const lens = camera.fov / 50,
        knock = Math.min(1.6, s.shake) * 0.0085 * lens,
        hum = s.rumble * 0.0014 * lens,
        t = s.time
      camera.rotateX(sway(t, 1) * knock + sway(t * 0.45, 4) * hum)
      camera.rotateY(sway(t, 2) * knock + sway(t * 0.4, 5) * hum)
      camera.rotateZ(sway(t * 0.8, 3) * knock * 0.8 + sway(t * 0.3, 6) * hum)
      shakePose.copy(camera.quaternion)
      s.shake *= Math.exp(-dt * 3.4)
    }
    camera.updateMatrixWorld()
    sky.follow(focus, span)
    sky.update(dt)
    sea.update(s.time, eye, sky)
    world.update(dt, s.time, eye)
    // At jet speed the true streaks would fill the sky, so they are held to a storm-wind length.
    effects.rain(rain, streak.copy(eyeSpeed).clampLength(0, 42))
    effects.update(dt, camera, post.height)
    if (s.crowd && s.people) s.crowd.update(s.people.people, eye, s.near, s.limit, s.escortVisible, s.crew)
    if (s.quiet) return
    look.seconds = s.time
    cityLight?.(camera, look.sensor === 'colour')
    const currentSky = sky.state.name
    look.exposure =
      sky.state.preset.exposure *
      (!cityLight
        ? 1
        : look.sensor === 'infrared'
          ? { day: 0.6, dusk: 1.1, night: 5, storm: 1.6 }[currentSky]
          : look.sensor === 'colour'
            ? { day: 0.88, dusk: 0.91, night: 1, storm: 0.97 }[currentSky]
            : // The amplifier turns itself down where there is light
              { day: 0.14, dusk: 0.22, night: 0.75, storm: 0.36 }[currentSky])
    post.render(scene, camera, look)
  }
  function dispose() {
    if (disposed) return
    disposed = true
    for (const f of flying.values()) f.mesh.removeFromParent()
    for (const u of [...units]) remove(u)
    effects.dispose()
    world.dispose()
    sea.mesh.removeFromParent()
    sea.mesh.geometry.dispose()
    ;(sea.mesh.material as T.Material).dispose()
    s.crowd?.dispose()
    shell.dispose()
    casing.dispose()
    sky.dispose()
    renderer.renderLists.dispose()
    scene.clear()
  }
  return {
    tools,
    scene,
    camera,
    sky,
    setWeather,
    world,
    surface,
    sea,
    waterline: (x: number, z: number) => sea.waterline(x, z, s.time, sky.state.preset.wind),
    effects,
    combat,
    targets,
    units,
    state: s,
    look,
    board,
    make,
    unit,
    remove,
    later,
    say,
    once,
    project,
    damage,
    kill,
    boom,
    advance,
    draw,
    dispose,
    random: rnd,
    set onHit(f: typeof onHit) {
      onHit = f
    },
  }
}
export type Stage<G extends Ground = Ground> = Omit<Awaited<ReturnType<typeof makeStage<G>>>, never>
