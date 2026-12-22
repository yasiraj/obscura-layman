/** Warden 3 over Port Amara: watch, gather evidence, identify, strike, chase and defend. */
import * as T from 'three'
import { makeCity } from './city'
import { makeResupply, weapons, type Weapon } from './combat'
import type { City, Target } from './contract'
import { makeCrafts } from './craft'
import { makeEffects } from './effects'
import type { DroneView, MapPoint } from './hud'
import type { Sense } from './mission'
import { makeStage, type Flight, type Tools, type Unit } from './stage'
import { makeTownsfolk, type Person } from './townsfolk'
import { angle, clamp, findPath, lerp, smooth } from './util'
import type { Weather } from './weather'

const WIDE = (50 * Math.PI) / 180
const arms: Weapon[] = ['cannon', 'missile', 'bomb']
const DOWN = new T.Vector3(0, -1, 0)
/** Nothing in the city is taller, so rays need no fine steps above this. */
const TALL = 85

export async function makePatrol(
  tools: Tools,
  weather: Weather,
  progress: (f: number) => void,
): Promise<Flight & { debug: object }> {
  const { hud, sound, input, mission, free, settings, assets } = tools
  const stage = await makeStage<City>(tools, weather, makeCity, makeCrafts, makeEffects)
  progress(0.6)
  const { scene, camera, world: city, targets, combat, effects, state, board, look: lens, random: rnd } = stage
  const easy = settings.difficulty === 'easy',
    hard = settings.difficulty === 'hard'
  const shop = targets.find((t) => t.id === 'workshop')!
  const P = city.places

  // ---- people
  const crowd = assets.crowd(260)
  scene.add(crowd.root)
  const CORDON = 52
  const closed = (x: number, z: number) =>
    city.blocked(x, z) ||
    (mission.state.cordon && Math.hypot(x - shop.position.x, z - shop.position.z) < CORDON)
  const folk = makeTownsfolk(city.walks, crowd.stride, 21, closed)
  state.people = folk
  state.crowd = crowd
  const civil = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
  const anyone = () => civil[Math.floor(rnd() * civil.length)]
  const busy = [P.square, P.market, P.terminal, P.pier, P.workshop]
  /** A free spot beside a footpath, clear of fountains and walls. */
  const around = (p: T.Vector3, r: number) => {
    const near = city.walks.nodes.filter((n) => Math.hypot(n.x - p.x, n.z - p.z) < r)
    for (let i = 0; i < 30 && near.length; i++) {
      const n = near[Math.floor(rnd() * near.length)]
      const x = n.x + (rnd() - 0.5) * 3.4,
        z = n.z + (rnd() - 0.5) * 3.4
      if (!city.blocked(x, z) && city.height(x, z) > 1) return { x, z }
    }
    const n = city.walks.nodes[folk.nearest(p.x, p.z)]
    return { x: n.x, z: n.z }
  }
  const nearHub = city.walks.nodes
    .map((_, i) => i)
    .filter((i) => busy.some((b) => Math.hypot(city.walks.nodes[i].x - b.x, city.walks.nodes[i].z - b.z) < 125))
  for (let i = 0; i < 148; i++) {
    const n = city.walks.nodes[nearHub[Math.floor(rnd() * nearHub.length)]]
    folk.add('civilian', 'stroll', anyone(), { x: n.x + rnd() - 0.5, z: n.z + rnd() - 0.5 })
  }
  // Pairs and small groups that stand and talk.
  for (let i = 0; i < 17; i++) {
    const c = around(i % 3 ? P.market : P.square, 42)
    const size = 2 + Math.floor(rnd() * 2.4)
    for (let k = 0; k < size; k++) {
      const a = (k / size) * 6.283 + rnd() * 0.5
      const p = folk.add('civilian', k ? 'chat' : rnd() < 0.3 ? 'phone' : 'chat', anyone(), {
        x: c.x + Math.sin(a) * 0.75,
        z: c.z + Math.cos(a) * 0.75,
      })
      p.heading = a + Math.PI
    }
  }
  for (let i = 0; i < 9; i++) folk.add('civilian', 'work', 12, around(P.terminal, 60))
  for (let i = 0; i < 9; i++) folk.add('friendly', i % 2 ? 'guard' : 'stroll', 13 + (i % 2), around(P.base, 45))
  // The cell. They dress like anyone else.
  const stop = (p: T.Vector3) => folk.nearest(p.x, p.z)
  const run = [
    ...folk.route(stop(P.market), stop(P.square)),
    ...folk.route(stop(P.square), stop(P.workshop)).slice(1),
  ]
  const courier = folk.add('network', 'courier', 11, undefined, run)
  const lookout = folk.add('network', 'lookout', 4, around(P.square, 26))
  // Two of them carry crates between the workshop door and the quay.
  const W = city.walks
  const spots = [
    [-249.5, 383],
    [-232, 380],
    [-249.5, 403],
    [-231.5, 405],
  ].map(([x, z]) => W.nodes.push({ x, z }) - 1)
  spots.forEach((n, i) => (W.links[n] = [spots[i ^ 1]]))
  const loaders = [
    folk.add('network', 'loader', 12, undefined, [spots[0], spots[1]]),
    folk.add('network', 'loader', 5, undefined, [spots[3], spots[2]]),
  ]
  const cell = [
    courier,
    lookout,
    ...loaders,
    folk.add('network', 'guard', 2, around(P.workshop, 14)),
    folk.add('network', 'guard', 0, around(P.safehouse, 12)),
  ]
  const heat = new T.MeshStandardMaterial({
    color: '#6d5436',
    roughness: 0.85,
    emissive: '#ffd9a8',
    emissiveIntensity: 0,
  })
  const box = new T.BoxGeometry(0.72, 0.42, 0.5)
  const crates = loaders.map(() => {
    const m = new T.Mesh(box, heat)
    m.castShadow = true
    scene.add(m)
    return m
  })

  // ---- traffic
  type Car = {
    unit: Unit
    from: number
    to: number
    along: number
    speed: number
    pace: number
    scared: number
  }
  const roads = city.roads
  const cars: Car[] = []
  const wheels = ['car', 'car', 'car', 'van', 'pickup', 'car', 'truck', 'car'] as const
  const lively = roads.nodes
    .map((_, i) => i)
    .filter((i) => roads.links[i].length > 0 && Math.hypot(roads.nodes[i].x + 20, roads.nodes[i].z - 120) < 520)
  for (let i = 0; i < 24; i++) {
    const from = lively[Math.floor(rnd() * lively.length)],
      to = roads.links[from][Math.floor(rnd() * roads.links[from].length)]
    const name = wheels[i % wheels.length]
    const unit = stage.unit(name, i * 3 + 1, {
      id: `traffic-${i}`,
      name: name === 'car' ? 'Car' : name === 'van' ? 'Van' : name === 'pickup' ? 'Pickup' : 'Lorry',
      kind: 'vehicle',
      side: 'civilian',
      hp: 45,
    })
    cars.push({ unit, from, to, along: rnd() * 0.8, speed: 0, pace: 6.5 + rnd() * 4, scared: 0 })
  }
  function drive(c: Car, dt: number, choose: (here: number, last: number) => number) {
    const a = roads.nodes[c.from],
      b = roads.nodes[c.to]
    const length = Math.max(1, Math.hypot(b.x - a.x, b.z - a.z))
    const ux = (b.x - a.x) / length,
      uz = (b.z - a.z) / length
    const u = c.unit
    let want = c.scared > 0 ? 0 : c.pace
    c.scared = Math.max(0, c.scared - dt)
    const here = u.target.position
    const h = u.target.heading,
      fx = Math.sin(h),
      fz = -Math.cos(h)
    for (const o of cars) {
      if (o === c) continue
      const dx = o.unit.target.position.x - here.x,
        dz = o.unit.target.position.z - here.z
      const f = dx * fx + dz * fz
      if (f > 0 && f < 13 && Math.abs(dx * fz - dz * fx) < 1.9 && Math.cos(o.unit.target.heading - h) > -0.2)
        want = Math.min(want, Math.max(0, f - 6.5))
    }
    for (const p of folk.people) {
      const dx = p.x - here.x
      if (dx > 11 || dx < -11) continue
      const dz = p.z - here.z,
        f = dx * fx + dz * fz
      if (f > 1 && f < 9.5 && Math.abs(dx * fz - dz * fx) < 1.6 && p.mood !== 'down') want = 0
    }
    if (u.target.hp <= 0) want = 0
    c.speed += clamp(want - c.speed, -dt * 11, dt * 3.4)
    c.along += (c.speed * dt) / length
    if (c.along >= 1) {
      const next = choose(c.to, c.from)
      c.from = c.to
      c.to = next
      c.along = 0
      if (c.from === c.to) return
    }
    const lane = 2.4
    const x = lerp(a.x, b.x, c.along) - uz * lane,
      z = lerp(a.z, b.z, c.along) + ux * lane
    const px = u.craft.root.position.x,
      pz = u.craft.root.position.z
    const ease = dt === 0 ? 1 : 1 - Math.exp(-dt * 3.2)
    const heading = dt === 0 ? Math.atan2(ux, -uz) : h + angle(Math.atan2(ux, -uz) - h) * ease
    // Cut corners smoothly instead of jumping between lanes.
    const nx = dt === 0 ? x : px + (x - px) * Math.min(1, ease * 2.4),
      nz = dt === 0 ? z : pz + (z - pz) * Math.min(1, ease * 2.4)
    u.place(nx, city.height(nx, nz), nz, heading)
    u.state.throttle = c.speed / 14
    u.state.lamps = stage.sky.state.lamps.value > 0.3 ? 1 : 0
  }
  const wander = (here: number, last: number) => {
    const all = roads.links[here],
      on = all.filter((i) => i !== last)
    const pool = on.length ? on : all
    return pool[Math.floor(rnd() * pool.length)]
  }
  for (const c of cars) drive(c, 0, wander)
  const nearRoad = (x: number, z: number) => {
    let best = 0,
      d = Infinity
    roads.nodes.forEach((n, i) => {
      const q = Math.hypot(n.x - x, n.z - z)
      if (q < d && roads.links[i].length) ((d = q), (best = i))
    })
    return best
  }

  // ---- the two that run
  const gate = nearRoad(P.workshop.x, P.workshop.z)
  const exits = roads.nodes
    .map((n, i) => ({ i, d: Math.hypot(n.x - P.workshop.x, n.z - P.workshop.z) }))
    .filter((e) => roads.links[e.i].length && e.d > 620 && roads.nodes[e.i].x < 100)
  exits.sort((a, b) => a.d - b.d)
  const flightPath = findPath(roads, gate, (exits[0] ?? { i: lively[0] }).i)
  const truck: Car = {
    unit: stage.unit('truck', 2, { id: 'truck', name: 'Lorry', kind: 'vehicle', side: 'network', hp: 100 }),
    from: gate,
    to: flightPath[1] ?? gate,
    along: 0,
    speed: 0,
    pace: 0,
    scared: 0,
  }
  drive(truck, 0, wander)
  const skiff = stage.unit('skiff', 0, { id: 'skiff', name: 'Skiff', kind: 'ship', side: 'network', hp: 60 })
  skiff.place(-222, 0, 392, Math.PI)
  const wake = [
    new T.Vector3(-196, 0, 440),
    new T.Vector3(-172, 0, 600),
    new T.Vector3(-230, 0, 820),
    new T.Vector3(-900, 0, 1800),
    new T.Vector3(-3000, 0, 4000),
  ]
  const boat = { on: false, leg: 0, speed: 0 }

  // ---- other shipping
  const harbour: { u: Unit; vx: number; vz: number }[] = []
  const ship = (name: 'ferry' | 'freighter', label: string, x: number, z: number, h: number, speed: number) => {
    const u = stage.unit(name, 0, {
      id: name,
      name: label,
      kind: 'ship',
      side: 'civilian',
      hp: name === 'ferry' ? 160 : 420,
    })
    u.place(x, 0, z, h)
    u.state.throttle = speed > 0 ? 0.6 : 0
    harbour.push({ u, vx: Math.sin(h) * speed, vz: -Math.cos(h) * speed })
  }
  ship('freighter', 'Freighter Halden Star', 690, 1120, 5.6, 2.4)
  ship('ferry', 'Harbour ferry', -520, 1010, 1.2, 5.5)

  // ---- raiders
  type Raider = { unit: Unit; delay: number; from: T.Vector3; way: number; phase: number }
  const raiders: Raider[] = []
  let wave = 0
  function launch(count: number) {
    wave++
    let best = 0,
      most = -1
    for (let b = 0; b < 16; b++) {
      let n = 0
      for (let d = 150; d < 1500; d += 50)
        if (
          city.height(P.base.x + Math.sin((b / 16) * 6.283) * d, P.base.z - Math.cos((b / 16) * 6.283) * d) < 0
        )
          n++
      if (n > most) ((most = n), (best = (b / 16) * 6.283))
    }
    for (let i = 0; i < count; i++) {
      const b = best + (rnd() - 0.5) * 0.7
      const from = new T.Vector3(P.base.x + Math.sin(b) * 2500, 32 + rnd() * 22, P.base.z - Math.cos(b) * 2500)
      const u = stage.unit('raider', i, {
        id: `raider-${wave}-${i}`,
        name: 'Attack drone',
        kind: 'drone',
        side: 'network',
        hp: 26,
        aloft: true,
      })
      u.state.throttle = 1
      u.craft.root.visible = false
      u.target.position.copy(from)
      raiders.push({ unit: u, delay: i * (hard ? 3.6 : 5), from, way: 0, phase: rnd() * 9 })
    }
  }

  // ---- the player's aircraft and camera
  const drone = { x: P.square.x - 40, z: P.square.z + 40, angle: 0.6, radius: 440, height: 690, speed: 46 }
  const eye = new T.Vector3()
  const dir = new T.Vector3()
  const aim = new T.Vector3(P.market.x + 60, 3, P.market.z - 90)
  const push = new T.Vector2()
  let zoom = 2.2,
    zoomTo = 2.2,
    steady = 0,
    lock = 0,
    weapon = 1,
    range = 1000,
    breaking = 0,
    burst = 0,
    slowed = 0
  let track: Target | Person | null = null
  const ammo: Record<Weapon, number> = {
    cannon: easy ? 480 : 360,
    missile: free ? 24 : easy ? 12 : 9,
    bomb: free ? 8 : 3,
  }
  const ready: Record<Weapon, number> = { cannon: 1, missile: 1, bomb: 1 }
  const resupply = makeResupply(ammo)
  function rearm(dt: number) {
    const news = resupply(
      dt,
      combat.shots.some((s) => s.from === 'friendly' && s.weapon !== 'cannon' && s.alive),
    )
    if (news === 'empty') hud.toast('Out of missiles and bombs. More in 20 seconds', 'warn', 5)
    if (news === 'filled') hud.toast('Rearmed with half a load', 'good', 4)
  }
  const chart = drawChart()
  const isPerson = (t: Target | Person | null): t is Person => !!t && 'duty' in t
  const spot = new T.Vector3()
  const where = (t: Target | Person) => (isPerson(t) ? spot.set(t.x, t.y + 1, t.z) : spot.copy(t.position))
  const alive = (t: Target | Person) => (isPerson(t) ? t.mood !== 'down' : t.hp > 0)

  function place(dt: number) {
    drone.angle += (drone.speed / drone.radius) * dt
    const f = Math.atan2(dir.x, -dir.z)
    const sx = input.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']),
      sy = input.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp'])
    push.x += (sx - push.x) * Math.min(1, dt * 2)
    push.y += (sy - push.y) * Math.min(1, dt * 2)
    const v = 62 * dt
    // Drift after whatever is being tracked.
    if (track) ((drone.x += (aim.x - drone.x) * dt * 0.05), (drone.z += (aim.z - drone.z) * dt * 0.05))
    drone.x = clamp(drone.x + (Math.sin(f) * push.y + Math.cos(f) * push.x) * v, -900, 900)
    drone.z = clamp(drone.z + (-Math.cos(f) * push.y + Math.sin(f) * push.x) * v, -900, 900)
    eye.set(
      drone.x + Math.cos(drone.angle) * drone.radius,
      drone.height + Math.sin(state.time * 0.13) * 6,
      drone.z + Math.sin(drone.angle) * drone.radius,
    )
  }
  /** First ground or water point along a ray. */
  function cast(o: T.Vector3, d: T.Vector3, out: T.Vector3) {
    let t = 0
    for (let i = 0; i < 260 && t < 7000; i++) {
      out.copy(o).addScaledVector(d, t)
      const over = out.y - Math.max(0, stage.surface(out.x, out.z))
      if (over < 0.35) break
      const go = Math.max(0.6, (over * 0.8) / Math.max(0.2, 0.3 - d.y))
      t += out.y < TALL ? Math.min(3.5, go) : Math.min(go, (out.y - TALL) / Math.max(0.05, -d.y) + 1)
    }
    return out
  }
  /** Is there a clear line from the drone to a point near the ground? */
  const line = new T.Vector3()
  function visible(x: number, y: number, z: number) {
    line.set(eye.x - x, eye.y - y, eye.z - z)
    const step = 3 / line.length()
    for (let f = step; y + line.y * f < TALL; f += step)
      if (stage.surface(x + line.x * f, z + line.z * f) > y + line.y * f) return false
    return true
  }
  function pick(): Target | Person | null {
    const cone = Math.max(0.012, (camera.fov * Math.PI) / 180 / 9)
    let best: Target | Person | null = null,
      score = cone
    for (const t of targets) {
      if (
        t.hp <= 0 ||
        (t.id.startsWith('raider') && !raiders.some((r) => r.unit.target === t && r.unit.craft.root.visible))
      )
        continue
      if (t.kind === 'building' || t.kind === 'infrastructure') continue
      const a = where(t).sub(eye).normalize().angleTo(dir) - (t.kind === 'drone' ? 0.02 : 0)
      if (a < score) ((score = a), (best = t))
    }
    if (zoom > 5)
      for (const p of folk.people) {
        if (p.mood === 'down') continue
        const a = where(p).sub(eye).normalize().angleTo(dir) + 0.0006
        if (a < score) ((score = a), (best = p))
      }
    return best
  }
  function steer(dt: number) {
    const m = input.look(dt)
    if (input.state.wheel) zoomTo = clamp(zoomTo * Math.pow(1.22, -input.state.wheel), 1, 48)
    zoomTo = clamp(zoomTo * Math.pow(3.2, dt * input.axis(['KeyX', 'Minus'], ['KeyZ', 'Equal'])), 1, 48)
    zoom += (zoomTo - zoom) * (1 - Math.exp(-dt * 9))
    const fov = 2 * Math.atan(Math.tan(WIDE / 2) / zoom)
    camera.fov = (fov * 180) / Math.PI
    if (input.hit('KeyR')) {
      track = track ? null : pick()
      if (track) sound.cue('lock', 0.7)
      breaking = 0
    }
    const move = Math.hypot(m.x, m.y)
    breaking = Math.max(0, breaking + move - dt * 420)
    if (track && (breaking > 190 || !alive(track))) {
      if (!alive(track)) aim.copy(where(track))
      track = null
    }
    if (track) aim.copy(where(track))
    dir.copy(aim).sub(eye).normalize()
    if (!track && move > 0) {
      const k = (fov / innerHeight) * 0.95
      const yaw = Math.atan2(dir.x, -dir.z) + m.x * k
      const pitch = clamp(Math.asin(dir.y) - m.y * k, -1.54, -0.07)
      dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))
      cast(eye, dir, aim)
    }
    steady = clamp(steady + (move * fov * 0.9 > 0.6 * dt * 60 * fov ? -dt * 2.2 : dt * 1.1))
    range = eye.distanceTo(aim)
    camera.position.copy(eye)
    camera.near = clamp(range * 0.02, 2, 60)
    camera.up.set(0, 1, 0)
    camera.lookAt(aim)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }

  const muzzle = new T.Vector3(),
    speed = new T.Vector3(),
    lead = new T.Vector3()
  const carrier = new T.Vector3()
  function shoot(dt: number) {
    arms.forEach((w, i) => {
      ready[w] = Math.min(
        1,
        ready[w] + dt / (w === 'cannon' ? weapons.cannon.reload : w === 'missile' ? 2.2 : 4),
      )
      if (input.hit(`Digit${i + 1}`)) ((weapon = i), sound.cue('click', 0.5))
    })
    if (input.hit('KeyQ')) ((weapon = (weapon + 1) % 3), sound.cue('click', 0.5))
    const w = arms[weapon]
    const was = lock
    lock = w === 'cannon' ? 1 : clamp(lock + dt * (track ? 0.9 : steady > 0.4 ? 0.65 : -1.4))
    if (was < 1 && lock >= 1 && w !== 'cannon') sound.cue('locked', 0.5)
    carrier.set(-Math.sin(drone.angle), 0, Math.cos(drone.angle)).multiplyScalar(drone.speed)
    muzzle.copy(eye).addScaledVector(DOWN, 2.4)
    if (w === 'cannon') {
      if (!(input.state.fire || input.held('Space')) || ready.cannon < 1 || ammo.cannon < 1) return
      ready.cannon = 0
      ammo.cannon--
      burst++
      const time = range / weapons.cannon.speed
      lead.copy(aim)
      if (track && !isPerson(track)) {
        const r = raiders.find((x) => x.unit.target === track)
        if (r) lead.addScaledVector(heading(r), time)
        else if (track === truck.unit.target)
          lead.add(
            speed.set(Math.sin(track.heading), 0, -Math.cos(track.heading)).multiplyScalar(truck.speed * time),
          )
        else if (track === skiff.target)
          lead.add(
            speed.set(Math.sin(track.heading), 0, -Math.cos(track.heading)).multiplyScalar(boat.speed * time),
          )
      }
      // Hold over for the fall of the shell.
      lead.y += 0.5 * 9.81 * 0.4 * time * time
      const wide = range * 0.0016
      lead.x += (rnd() - 0.5) * wide * 2
      lead.y += (rnd() - 0.5) * wide * 2
      lead.z += (rnd() - 0.5) * wide * 2
      speed.copy(lead).sub(muzzle).normalize()
      const d = speed.clone()
      combat.fire('cannon', 'friendly', muzzle, speed.multiplyScalar(weapons.cannon.speed), null, null)
      if (burst % 2) effects.tracer(muzzle, lead.copy(muzzle).addScaledVector(d, range), time, '#ffd9a0')
      if (burst % 2) sound.cue('cannon', 0.55)
      state.shake = Math.max(state.shake, 0.25)
      mission.state.shots += 0.1
      return
    }
    if (!input.hit('Fire', 'Space') || ready[w] < 1) return
    if (ammo[w] < 1) return void hud.toast(`No ${weapons[w].name.toLowerCase()}s left`, 'warn')
    if (lock < 1) return void hud.toast('Hold steady for a lock', 'warn')
    ready[w] = 0
    ammo[w]--
    lock = 0.3
    mission.state.shots++
    speed
      .copy(aim)
      .sub(muzzle)
      .normalize()
      .multiplyScalar(w === 'bomb' ? 70 : 90)
      .add(carrier)
    const shot = combat.fire(w, 'friendly', muzzle, speed, null, aim)
    guided.push({ shot, target: track && !isPerson(track) ? track : null })
    sound.cue(w === 'bomb' ? 'bombAway' : 'launch', 0.9)
    state.shake = 0.5
    if (!free) stage.once('release')
  }
  const guided: { shot: ReturnType<typeof combat.fire>; target: Target | null }[] = []
  const toBase = new T.Vector3()
  function heading(r: Raider) {
    return toBase.set(P.base.x, 8, P.base.z).sub(r.from).normalize().multiplyScalar(61)
  }

  // ---- the enemy
  let fled = false
  function flee() {
    if (fled) return
    fled = true
    truck.pace = hard ? 17 : easy ? 11.5 : 14.5
    boat.on = true
    stage.once('enemyPanic')
    for (const p of cell) if (p.mood !== 'down') folk.scare(p.x, p.z, 2, 60)
  }
  let angry = 0
  function enemy(dt: number) {
    if (truck.pace > 0 && truck.unit.target.hp > 0)
      drive(truck, dt, (here) => {
        const i = flightPath.indexOf(here)
        return i < 0 || i + 1 >= flightPath.length ? wander(here, truck.from) : flightPath[i + 1]
      })
    else truck.unit.state.throttle = 0
    if (boat.on && skiff.target.hp > 0) {
      boat.speed += ((hard ? 15 : easy ? 8.5 : 11.5) - boat.speed) * Math.min(1, dt * 0.35)
      const goal = wake[Math.min(boat.leg, wake.length - 1)],
        at = skiff.craft.root.position
      const want = Math.atan2(goal.x - at.x, -(goal.z - at.z))
      const h = skiff.target.heading + clamp(angle(want - skiff.target.heading), -dt * 0.9, dt * 0.9)
      skiff.place(
        at.x + Math.sin(h) * boat.speed * dt,
        Math.sin(state.time * 2.3) * 0.16,
        at.z - Math.cos(h) * boat.speed * dt,
        h,
      )
      skiff.craft.root.rotation.x = 0.05 + Math.sin(state.time * 2.9) * 0.03
      skiff.state.throttle = boat.speed / 14
      if (Math.hypot(goal.x - at.x, goal.z - at.z) < 40) boat.leg++
    } else if (skiff.target.hp <= 0)
      skiff.craft.root.position.y = Math.max(-2.6, skiff.craft.root.position.y - dt * 0.12)
    for (const h of harbour) {
      const p = h.u.craft.root.position
      if (h.u.target.hp <= 0) {
        p.y = Math.max(-7, p.y - dt * 0.25)
        h.u.craft.root.rotation.z = Math.min(0.35, h.u.craft.root.rotation.z + dt * 0.012)
      } else h.u.place(p.x + h.vx * dt, 0, p.z + h.vz * dt, h.u.target.heading)
    }
    for (const r of raiders) {
      const u = r.unit,
        root = u.craft.root
      if (u.target.hp <= 0) {
        if (root.visible && !(r.phase < 0)) ((r.phase = -1), (root.visible = false))
        continue
      }
      if ((r.delay -= dt) > 0) continue
      root.visible = true
      const v = heading(r)
      r.way += 61 * dt
      spot.copy(r.from).addScaledVector(v, r.way / 61)
      const side =
        Math.sin(state.time * 1.1 + r.phase) * 14 * smooth(0, 400, r.way) * smooth(0, 300, 2500 - r.way)
      spot.x += (-v.z / 61) * side
      spot.z += (v.x / 61) * side
      spot.y = Math.max(spot.y, city.height(spot.x, spot.z) + 14)
      u.place(spot.x, spot.y, spot.z, Math.atan2(v.x, -v.z))
      root.rotation.z = Math.cos(state.time * 1.1 + r.phase) * 0.3
      if (spot.distanceTo(toBase.set(P.base.x, spot.y, P.base.z)) < 22) {
        u.target.hp = 0
        root.visible = false
        r.phase = -1
        effects.explode(spot, 'secondary', 'concrete')
        effects.burn(spot.setY(city.height(spot.x, spot.z)), 5, 200)
        stage.boom(spot, 1)
        mission.leak()
        for (const t of targets)
          if (t.side === 'friendly' && t.hp > 0 && t.position.distanceTo(spot) < 75)
            stage.damage(t, 70, spot, 'network', null)
      }
    }
    // Rifle fire at the sound of the drone. It cannot reach, but it shows where they are.
    if (mission.state.stage === 'runners' || (free && fled)) {
      angry -= dt
      const g = cell[4]
      if (angry <= 0 && g.mood !== 'down') {
        angry = 0.16 + (rnd() < 0.2 ? 2.4 : 0)
        spot.set(g.x, g.y + 1.5, g.z)
        lead.copy(eye).sub(spot).normalize()
        lead.x += (rnd() - 0.5) * 0.09
        lead.y += (rnd() - 0.5) * 0.09
        effects.tracer(spot, lead.multiplyScalar(620).add(spot).clone(), 0.9, '#7dff9a')
      }
    }
  }

  // ---- senses, for the mission rules
  const sense: Sense = { watching: null, sensor: 'colour', risk: 0, exposure: 0, toSite: 1e9, toHome: 1e9 }
  let hidden = false
  const flat = (p: { x: number; z: number }, x: number, z: number) => Math.hypot(p.x - x, p.z - z)
  function watch() {
    const tall = 2 * range * Math.tan((camera.fov * Math.PI) / 360)
    const close = tall < 150
    const on = (p: Person) => p.mood !== 'down' && close && (track === p || flat(p, aim.x, aim.z) < 7)
    const st = mission.state.stage
    sense.watching = null
    const who = track && isPerson(track) ? track : null
    hidden = !!who && !visible(who.x, who.y + 1.2, who.z)
    if (hidden && st === 'evidence') return
    if (st === 'arrive') {
      if (flat(P.square, aim.x, aim.z) < 48) sense.watching = 'square'
    } else if (st === 'evidence') {
      if (on(courier) && !mission.found.has('courier')) sense.watching = 'courier'
      else if (on(lookout) && !mission.found.has('call')) sense.watching = 'lookout'
      else if (loaders.some(on) || (close && flat(P.workshop, aim.x, aim.z) < 12)) sense.watching = 'loaders'
      else if (on(courier)) sense.watching = 'courier'
      else if (on(lookout)) sense.watching = 'lookout'
    }
    if (!sense.watching && flat(shop.position, aim.x, aim.z) < Math.max(shop.half.x, shop.half.z) + 6)
      sense.watching = 'workshop'
    sense.sensor = lens.sensor
    sense.risk = folk.count(shop.position.x, shop.position.z, shop.half.x + weapons.missile.danger * 0.8)
  }

  // ---- hints and radio help
  function coach() {
    const st = mission.state.stage
    if (st === 'arrive' && mission.state.since > 9) stage.once('tutorialZoom')
    if (st === 'evidence') {
      if (mission.state.since > 7) stage.once('courierHint')
      if (mission.found.has('courier')) stage.once('callHint')
      if (mission.found.has('courier') && mission.found.has('call')) stage.once('cratesHint')
      if (sense.watching === 'loaders' && lens.sensor !== 'infrared') stage.once('tutorialSensor')
    }
    if (st === 'strike') stage.once('weaponHint')
  }
  function hints() {
    const st = mission.state.stage
    const base: [string, string][] = [
      ['Wheel', 'Zoom'],
      ['R', track ? 'Stop tracking' : 'Track'],
    ]
    if (st === 'evidence') base.push(['V', 'Sensor'])
    if (st === 'identify') base.push(['E', 'Confirm identity'])
    if ((st === 'clear' || st === 'strike') && !mission.state.cordon) base.push(['C', 'Call harbour patrol'])
    if (st === 'strike' || st === 'runners' || st === 'raiders' || free)
      base.push(['Click', 'Fire'], ['1–3', 'Weapon'])
    if (st === 'raiders' && !free) base.push(['T', 'Next drone'])
    return base
  }

  // ---- what the operator sees
  const points: MapPoint[] = []
  const map: DroneView['map'] = {
    x: 0,
    z: 0,
    range: 620,
    heading: 0,
    fov: 1,
    aim,
    points,
    count: 0,
    chart,
    extent: 2000,
  }
  const list = arms.map((w) => ({
    name: w === 'cannon' ? 'Cannon' : w === 'missile' ? 'Small missile' : 'Guided bomb',
    ammo: 0,
    ready: 1,
  }))
  const evidence = [
    { name: 'Courier route', detail: 'Green vest, near the market', progress: 0 },
    { name: 'Phone call', detail: 'Caller near the square', progress: 0 },
    { name: 'Crates', detail: 'Boat workshop, in infrared', progress: 0 },
  ]
  const view: DroneView = {
    sensor: 'colour',
    zoom: 1,
    altitude: 0,
    speed: 0,
    heading: 0,
    range: 0,
    laser: true,
    weapons: list,
    weapon: 1,
    lock: 0,
    impact: -1,
    civilians: -1,
    blastRadius: 0,
    risk: 'clear',
    evidence,
    chain: 0,
    hold: null,
    marks: board.marks,
    markCount: 0,
    map,
  }
  const point = (x: number, z: number, side: MapPoint['side'], label?: string, selected = false) => {
    const p = (points[map.count++] ??= { x: 0, z: 0, side })
    p.x = x
    p.z = z
    p.side = side
    p.label = label
    p.selected = selected
  }
  const person = { x: 0.45, y: 0.95 }
  function show(dt: number) {
    const m = mission,
      st = m.state.stage
    board.clear()
    map.count = 0
    const known = (k: 'courier' | 'call' | 'crates') => m.found.has(k) || free
    const early = st === 'arrive' || st === 'evidence' || st === 'identify'
    if (st === 'arrive' && !free)
      (point(P.square.x, P.square.z, 'friendly', 'Square', true),
        board.add(spot.copy(P.square).setY(5), { x: 14, y: 9 }, 'Harbour square', 'friendly', true))
    if (!early || free)
      (point(shop.position.x, shop.position.z, 'network', 'Workshop'),
        shop.hp > 0 &&
          board.add(
            shop.position,
            { x: shop.half.x, y: shop.half.y },
            shop.name,
            'network',
            st === 'strike' || st === 'clear',
          ))
    else if (st === 'identify')
      (point(shop.position.x, shop.position.z, 'civilian', 'Boat repair'),
        board.add(shop.position, { x: shop.half.x, y: shop.half.y }, shop.name, 'civilian', !hard))
    if (st === 'assess')
      board.add(shop.position, { x: shop.half.x, y: shop.half.y }, 'Inspect the damage', 'network', true)
    if (st === 'evidence') {
      const tag = (p: Person, key: 'courier' | 'call' | 'crates', name: string) => {
        if (p.mood === 'down') return
        if (known(key) || !hard) point(p.x, p.z, known(key) ? 'network' : 'civilian', known(key) ? name : '?')
        if (known(key) || easy || range < 1400)
          board.add(
            spot.set(p.x, p.y + 0.95, p.z),
            person,
            known(key) ? name : 'Unknown person',
            known(key) ? 'network' : 'civilian',
            track === p,
          )
      }
      tag(courier, 'courier', 'Courier')
      tag(lookout, 'call', 'Lookout')
      tag(loaders[0], 'crates', 'Loader')
      tag(loaders[1], 'crates', 'Loader')
    } else if (!early)
      for (const p of cell)
        if (p.mood !== 'down')
          board.add(spot.set(p.x, p.y + 0.95, p.z), person, 'Suspect', 'network', track === p)
    if (fled || free) {
      if (truck.unit.target.hp > 0)
        (point(truck.unit.target.position.x, truck.unit.target.position.z, 'network', 'Lorry'),
          board.add(
            truck.unit.target.position,
            { x: 3.4, y: 1.8 },
            'Lorry',
            'network',
            track === truck.unit.target,
          ))
      if (skiff.target.hp > 0)
        (point(skiff.target.position.x, skiff.target.position.z, 'network', 'Skiff'),
          board.add(skiff.target.position, { x: 3, y: 1.4 }, 'Skiff', 'network', track === skiff.target))
    }
    for (const r of raiders)
      if (r.unit.target.hp > 0 && r.unit.craft.root.visible)
        (point(r.unit.target.position.x, r.unit.target.position.z, 'network', '', true),
          board.add(
            r.unit.target.position,
            { x: 1.6, y: 1 },
            'Attack drone',
            'network',
            track === r.unit.target,
          ))
    if (st === 'raiders') point(P.base.x, P.base.z, 'friendly', 'Base')
    if (track && isPerson(track) && !cell.includes(track))
      board.add(where(track), person, track.side === 'friendly' ? 'Soldier' : 'Person', track.side, true)
    else if (track && !isPerson(track) && track.side === 'civilian')
      board.add(track.position, { x: track.half.x, y: track.half.y }, track.name, 'civilian', true)
    const w = arms[weapon],
      rule = weapons[w]
    view.sensor = lens.sensor
    view.zoom = zoom
    view.altitude = eye.y
    view.speed = drone.speed
    view.heading = Math.atan2(dir.x, -dir.z)
    view.range = range
    view.weapon = weapon
    list.forEach((x, i) => ((x.ammo = ammo[arms[i]]), (x.ready = ready[arms[i]])))
    view.lock = lock
    const flying = guided.find((g) => g.shot.alive)
    view.impact = !flying
      ? -1
      : flying.shot.position.distanceTo(aim) / Math.max(90, flying.shot.velocity.length() * 1.25)
    const armed = free || !early
    view.blastRadius = rule.danger
    view.civilians =
      armed && w !== 'cannon'
        ? folk.count(aim.x, aim.z, rule.danger)
        : armed
          ? folk.count(aim.x, aim.z, rule.danger)
          : -1
    view.risk =
      view.civilians > 0 ? 'danger' : folk.count(aim.x, aim.z, rule.danger * 1.6) ? 'caution' : 'clear'
    ;(['courier', 'call', 'crates'] as const).forEach(
      (k, i) => (evidence[i].progress = m.found.has(k) ? 1 : m.held[k] / m.need[k]),
    )
    view.evidence = free ? none : evidence
    view.chain = free ? -1 : m.state.step
    const w2 = sense.watching
    const reading =
      hidden && st === 'evidence'
        ? ['Out of sight', 0]
        : st === 'arrive' && w2 === 'square'
          ? ['Surveying', m.objectives()[0].progress]
          : st === 'evidence' && w2 === 'courier' && !m.found.has('courier')
            ? ['Following', evidence[0].progress]
            : st === 'evidence' && w2 === 'lookout' && !m.found.has('call')
              ? ['Listening', evidence[1].progress]
              : st === 'evidence' && w2 === 'loaders' && !m.found.has('crates')
                ? [lens.sensor === 'infrared' ? 'Reading heat' : 'Switch to infrared (V)', evidence[2].progress]
                : st === 'assess' && w2 === 'workshop'
                  ? ['Assessing', m.objectives()[0].progress]
                  : null
    view.hold = reading ? { text: reading[0] as string, progress: reading[1] as number } : null
    view.markCount = board.count
    map.x = drone.x
    map.z = drone.z
    map.range = 640
    map.heading = view.heading
    map.fov = clamp((camera.fov * Math.PI) / 180, 0.12, 1)
    hud.objectives(free ? goals : m.objectives())
    hud.hints(hints())
    hud.drone(view, dt)
  }
  const none: typeof evidence = []
  const goals = [{ text: 'Free flight: watch, practise and strike', done: false, progress: 0 }]

  /** North-up picture of the island for the small map. */
  function drawChart() {
    const n = 768
    const eyeUp = new T.OrthographicCamera(-1000, 1000, 1000, -1000, 10, 3000)
    eyeUp.position.set(0, 1500, 0)
    eyeUp.up.set(0, 0, -1)
    eyeUp.lookAt(0, 0, 0)
    eyeUp.updateMatrixWorld()
    const { renderer } = tools
    const rt = new T.WebGLRenderTarget(n, n)
    const fog = scene.fog
    scene.fog = null
    renderer.setRenderTarget(rt)
    renderer.clear()
    renderer.render(scene, eyeUp)
    const px = new Uint8Array(n * n * 4)
    renderer.readRenderTargetPixels(rt, 0, 0, n, n, px)
    renderer.setRenderTarget(null)
    scene.fog = fog
    rt.dispose()
    const c = document.createElement('canvas')
    c.width = c.height = n
    const g = c.getContext('2d')!,
      d = g.createImageData(n, n)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const a = ((n - 1 - y) * n + x) * 4,
          b = (y * n + x) * 4
        const l = Math.pow((px[a] * 0.3 + px[a + 1] * 0.55 + px[a + 2] * 0.15) / 255, 0.55)
        const land = city.height((x / n - 0.5) * 2000, (y / n - 0.5) * 2000) > 0
        d.data[b] = land ? 40 + l * 120 : 9
        d.data[b + 1] = land ? 50 + l * 125 : 26
        d.data[b + 2] = land ? 62 + l * 130 : 44
        d.data[b + 3] = 255
      }
    g.putImageData(d, 0, 0)
    return c
  }

  hud.mission(free ? 'Port Amara' : 'Operation Glass Harbour', 'Warden 3')
  hud.show('drone')
  sound.ambience('city')
  sound.music('watch')
  place(0)
  steer(0)
  progress(1)

  const flight: Flight & { debug: object } = {
    stage,
    done: null,
    debug: {
      stage,
      mission,
      folk,
      cell,
      courier,
      lookout,
      loaders,
      truck,
      skiff,
      raiders,
      shop,
      aim,
      drone,
      cars,
      set: (o: {
        zoom?: number
        at?: { x: number; y?: number; z: number }
        weapon?: number
        sensor?: typeof lens.sensor
        track?: Target | Person | null
      }) => {
        if (o.zoom) zoom = zoomTo = o.zoom
        if (o.at) aim.set(o.at.x, o.at.y ?? Math.max(0, city.height(o.at.x, o.at.z)), o.at.z)
        if (o.weapon !== undefined) weapon = o.weapon
        if (o.sensor) lens.sensor = o.sensor
        if (o.track !== undefined) track = o.track
      },
    },
    update(real) {
      // A short slow-motion beat when the workshop goes.
      slowed = Math.max(0, slowed - real)
      const dt = real * (slowed > 0 ? lerp(1, 0.4, smooth(0, 0.5, slowed)) : 1)
      place(dt)
      if (input.hit('KeyV')) {
        lens.sensor = lens.sensor === 'colour' ? 'infrared' : lens.sensor === 'infrared' ? 'night' : 'colour'
        sound.cue('click', 0.6)
      }
      if (input.hit('KeyT')) {
        const up = raiders
          .filter((r) => r.unit.target.hp > 0 && r.unit.craft.root.visible)
          .map((r) => r.unit.target)
        const all = up.length ? up : [truck.unit.target, skiff.target].filter((t) => t.hp > 0 && (fled || free))
        if (all.length)
          ((track = all[(all.indexOf(track as Target) + 1) % all.length]),
            sound.cue('lock', 0.7),
            (zoomTo = clamp((2 * eye.distanceTo(where(track!)) * Math.tan(WIDE / 2)) / 85, 2, 30)))
      }
      steer(dt)
      if (!mission.safe()) (shoot(dt), rearm(dt))
      else if (input.hit('Fire', 'Space')) hud.toast('Weapons are safe until the target is identified', 'warn')
      if (input.hit('KeyE') && !free) {
        if (mission.state.stage === 'evidence') stage.say('evidenceMissing')
        else if (mission.identify(sense.watching)) sound.cue('evidence')
      }
      if (input.hit('KeyC') && !free && mission.cordon())
        folk.scare(shop.position.x, shop.position.z, CORDON + 22, 26)
      for (const g of guided)
        if (g.shot.alive && g.shot.aim) g.shot.aim.copy(g.target && g.target.hp > 0 ? g.target.position : aim)
      for (let i = guided.length - 1; i >= 0; i--) if (!guided[i].shot.alive) guided.splice(i, 1)
      for (const c of cars) drive(c, dt, wander)
      enemy(dt)
      watch()
      const before = mission.found.size
      if (!free) mission.advance(dt, sense)
      if (mission.found.size > before) sound.cue('evidence')
      coach()
      loaders.forEach((p, i) => {
        const c = crates[i]
        c.visible = p.mood === 'calm' && p.wait <= 0 && (p.step > 0 || p.phase % 60 < 40)
        c.position.set(p.x + Math.sin(p.heading) * 0.42, p.y + 1.05, p.z + Math.cos(p.heading) * 0.42)
        c.rotation.y = p.heading
      })
      heat.emissiveIntensity = lens.sensor === 'infrared' ? 5 : 0
      crowd.infra.value = lens.sensor === 'infrared' ? 1 : 0
      lens.noise = lens.sensor === 'colour' ? 0.004 : 0.02
      for (const order of stage.advance(dt)) {
        if (order === 'flee') {
          slowed = 1.6
          stage.later(1.2, () => stage.say('workshopDown'))
          stage.later(2.5, flee)
          sound.music('hunt')
        }
        if (order === 'raiders') (launch(mission.state.raiders), sound.music('strike'), (weapon = 0))
        if (order === 'handover') flight.done = 'handover'
        if (order === 'won' || order === 'lost') flight.done = 'over'
      }
      if (free) {
        if (!fled && shop.hp <= 0) flee()
        if (!raiders.some((r) => r.unit.target.hp > 0) && state.time > 45 + wave * 75)
          (launch(3 + wave), stage.say('raiders'))
      }
      if (mission.state.stage === 'assess') sound.music('watch')
      state.near = clamp(zoom * 45, 60, 1600)
      state.limit = clamp(zoom * 420, 700, 5000)
      sound.engine('drone', 0.5, drone.speed)
      stage.draw(real, aim, clamp(range * Math.tan((camera.fov * Math.PI) / 360) * 1.7, 28, 620))
      show(real)
    },
    dispose() {
      box.dispose()
      heat.dispose()
      stage.dispose()
    },
  }
  return flight
}
