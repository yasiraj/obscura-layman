/**
 * Tern 21: in low, past the defences, onto the targets and home. The map and the story decide where.
 * In a mission the player is the weapons officer (wso.ts) and a pilot flies; free flight is flown by hand.
 */
import * as T from 'three'
import { makeResupply, weapons, type Shot, type Weapon } from './combat'
import type { Site, Target } from './contract'
import { fighterPoints, makeCrafts } from './craft'
import { makeEffects } from './effects'
import {
  airspeed,
  attitudeOf,
  chase,
  fly,
  groundAhead,
  keepToRoute,
  makeAircraft,
  type Aircraft,
  type Stick,
} from './flight'
import type { JetView, Threat } from './hud'
import { tuning, unseen, type Sense } from './mission'
import { maps, places } from './maps'
import { makeMovers } from './movers'
import { makeStage, type Flight, type Tools, type Unit } from './stage'
import { angle, clamp, lerp, smooth } from './util'
import { makeStation } from './wso'
import type { Weather } from './weather'

const arms: Weapon[] = ['cannon', 'missile', 'bomb']
const Y = new T.Vector3(0, 1, 0)
const OWN = 1
const HOME = 13600

export async function makeSortie(
  tools: Tools,
  weather: Weather,
  progress: (f: number) => void,
): Promise<Flight & { debug: object }> {
  const { hud, sound, input, mission, free, settings, renderer, map } = tools
  const story = mission.story
  const place = places[map]
  const stage = await makeStage<Site>(tools, weather, maps[map], makeCrafts, makeEffects)
  progress(0.7)
  const { scene, camera, world: site, targets, combat, effects, state, board, look: lens, random: rnd } = stage
  const rule = tuning[settings.difficulty]
  const easy = settings.difficulty === 'easy',
    hard = settings.difficulty === 'hard'

  /** In missions the player sits in the back seat. */
  const wso = !free

  // ---- the player
  const jet = makeAircraft(new T.Vector3(site.approach[0].x + 40, 150, HOME), 0.04, 235)
  jet.throttle = 0.72
  const own = stage.unit('fighter', 0, {
    id: 'player',
    name: 'Tern 21',
    kind: 'aircraft',
    side: 'friendly',
    hp: 100,
    aloft: true,
  })
  own.craft.root.rotation.order = 'YXZ'
  const wing = stage.unit('fighter', 1, {
    id: 'wing',
    name: 'Tern 22',
    kind: 'aircraft',
    side: 'friendly',
    hp: 100,
    aloft: true,
  })
  const stick: Stick = { pitch: 0, roll: 0, yaw: 0, throttle: 0, boost: false, brake: false }
  const aim = { yaw: 0.04, pitch: 0.02 }
  const goal = new T.Vector3()
  const nose = new T.Vector3(0, 0, -1),
    aimDir = new T.Vector3(0, 0, -1),
    camDir = new T.Vector3(0, 0, -1)
  const FLARES = wso ? 36 : 30
  const ammo: Record<Weapon, number> = {
    cannon: wso ? 600 : 480,
    missile: free ? 16 : easy ? 14 : 12,
    bomb: free ? 16 : easy ? 12 : 10,
  }
  const full = { ...ammo }
  const ready: Record<Weapon, number> = { cannon: 1, missile: 1, bomb: 1 }
  const resupply = makeResupply(ammo, 20, wso)
  function rearm(dt: number) {
    const news = resupply(
      dt,
      combat.shots.some((s) => s.from === 'friendly' && s.weapon !== 'cannon' && s.alive),
    )
    if (news === 'empty')
      hud.toast(
        wso ? 'That weapon is empty. More in 20 seconds' : 'Out of missiles and bombs. More in 20 seconds',
        'warn',
        5,
      )
    if (news === 'filled') hud.toast('Rearmed with half a load', 'good', 4)
  }
  let weapon = 1,
    cockpit = false,
    lock = 0,
    flares = FLARES,
    flareClock = 0,
    jam = 1,
    jamming = false,
    hot = false,
    burst = 0,
    dead = 0,
    smoke: ReturnType<typeof effects.trail> | null = null,
    alarm = 0,
    exposure = 0
  let goalTarget: Target | null = null
  let floor = 0
  /** Cut-away view of a bomb arriving on one of the three main targets */
  let cut: { time: number; hit: number; target: Target; side: T.Vector3 } | null = null
  let manual = 0

  // ---- defences
  const guard: Unit[] = []
  const setOut = (name: 'launcher' | 'radar' | 'gun', label: string, spots: T.Vector3[], hp: number) =>
    spots.forEach((p, i) => {
      const u = stage.unit(name, i, { id: `${name}-${i}`, name: label, kind: 'vehicle', side: 'rival', hp })
      u.place(p.x, p.y, p.z, Math.atan2(p.x * 0.3, -1) + Math.PI)
      u.state.lamps = 1
      guard.push(u)
    })
  setOut('launcher', 'Missile launcher', site.defences.launchers, 70)
  setOut('radar', 'Search radar', site.defences.radars, 60)
  setOut('gun', 'Anti-aircraft gun', site.defences.guns, 50)
  const launchers = guard.filter((g) => g.target.id.startsWith('launcher')),
    radars = guard.filter((g) => g.target.id.startsWith('radar')),
    guns = guard.filter((g) => g.target.id.startsWith('gun'))
  const traffic = makeMovers(stage, site.movers ?? [])
  for (const m of traffic.all)
    if (m.plan.craft === 'corvette') (launchers.push(m.unit), guns.push(m.unit), radars.push(m.unit))

  // ---- ships that look alike until the jet passes close
  const suspects =
    !free && story.search
      ? traffic.all
          .filter((m) => m.plan.id.startsWith(story.search!.prefix))
          .map((m) => ({ unit: m.unit, seen: 0, known: false, armed: false }))
      : []
  if (suspects.length) suspects[Math.floor(Math.random() * suspects.length)].armed = true
  function reveal(x: (typeof suspects)[number]) {
    if (x.known) return
    x.known = true
    const t = x.unit.target
    if (x.armed) ((t.id = story.search!.goal), (t.side = 'rival'), (t.name = 'Armed freighter'))
    else t.name = 'Merchant ship'
    mission.inspected(x.armed)
    sound.cue('evidence')
    hud.toast(
      x.armed ? 'Launchers on deck. This is the one' : 'Ordinary cargo. Leave this ship alone',
      x.armed ? 'warn' : 'good',
      5,
    )
  }
  function inspect(dt: number) {
    // The weapons officer identifies ships through the sensor pod instead.
    if (wso || mission.state.revealed || dead) return
    for (const x of suspects) {
      if (x.known || x.unit.target.hp <= 0) continue
      const d = v.copy(x.unit.target.position).sub(jet.position).length()
      const looking = d < 480 || (d < 1500 && v.angleTo(camDir) < 0.6)
      x.seen = looking ? x.seen + dt : Math.max(0, x.seen - dt * 0.3)
      if (x.seen > 1.1) reveal(x)
    }
  }

  // ---- interceptors
  type Foe = {
    unit: Unit
    air: Aircraft
    stick: Stick
    reload: number
    cannon: number
    weave: number
    trail: ReturnType<typeof effects.trail> | null
    fall: number
  }
  const foes: Foe[] = []
  let flights = 0
  function scramble() {
    flights++
    for (let i = 0; i < 2; i++) {
      const h = attitudeOf(jet.attitude).heading + Math.PI * 0.85 + i * 0.5
      const p = new T.Vector3(
        jet.position.x + Math.sin(h) * 5200,
        900 + i * 260,
        jet.position.z - Math.cos(h) * 5200,
      )
      const toward = Math.atan2(jet.position.x - p.x, -(jet.position.z - p.z))
      const unit = stage.unit('interceptor', i, {
        id: free ? `interceptor-${flights}-${i}` : `interceptor-${i}`,
        name: 'Interceptor',
        kind: 'aircraft',
        side: 'rival',
        hp: easy ? 70 : hard ? 130 : 100,
        aloft: true,
      })
      foes.push({
        unit,
        air: makeAircraft(p, toward, 290),
        stick: { pitch: 0, roll: 0, yaw: 0, throttle: 0, boost: false, brake: false },
        reload: 7 + i * 5,
        cannon: 0,
        weave: i * 3,
        trail: null,
        fall: 0,
      })
    }
  }

  // ---- helpers
  const v = new T.Vector3(),
    w = new T.Vector3(),
    u = new T.Vector3(),
    q = new T.Quaternion()
  const floorAt = (p: T.Vector3, d: T.Vector3, toward?: T.Vector3) =>
    groundAhead(site.height, p, d, map === 'valley' ? toward : undefined)
  const hurtJet = (amount: number, from: T.Vector3 | null) => {
    if (dead || cut) return
    const s = mission.state
    s.hull = clamp(s.hull - amount * rule.enemy)
    if (from) v.copy(from).sub(jet.position)
    hud.damage(
      clamp(amount * 2, 0.25, 1),
      from ? angle(Math.atan2(v.x, -v.z) - attitudeOf(jet.attitude).heading) : undefined,
    )
    state.shake = 1.6
    if (s.hull < 0.6) stage.once('damaged')
    if (s.hull < 0.6 && !smoke) smoke = effects.trail('damage')
    if (s.hull <= 0) crash('shotDown')
  }
  function crash(reason: 'crash' | 'shotDown') {
    if (dead || cut || mission.over()) return
    dead = 0.001
    effects.explode(
      jet.position,
      'fuel',
      jet.position.y < 25 ? (site.height(jet.position.x, jet.position.z) > 0 ? 'ground' : 'water') : 'air',
    )
    stage.boom(jet.position, 1.6)
    own.craft.root.visible = false
    smoke?.end()
    smoke = null
    cockpit = false
    if (free) stage.later(3.2, respawn)
    else mission.lose(reason)
  }
  function respawn() {
    dead = 0
    jet.position.set(0, 260, 5200)
    jet.attitude.identity()
    jet.velocity.set(0, 0, -250)
    jet.speed = 250
    jet.fuel = 1
    mission.state.hull = 1
    Object.assign(ammo, full)
    flares = FLARES
    aim.yaw = aim.pitch = 0
    own.craft.root.visible = true
    camera.position.copy(jet.position).add(v.set(0, 5, 20))
  }
  stage.onHit = (t, amount, i) => {
    if (t === own.target) {
      hurtJet(i?.shot.weapon === 'missile' ? 0.23 : amount / 500, i?.at ?? null)
      return true
    }
    if (t === wing.target) return true
    const x = i?.shot.from === 'friendly' && suspects.find((s) => s.unit.target === t && !s.known)
    // Firing on an unchecked ship settles what it was, the hard way.
    if (x) (stage.say('firedEarly'), reveal(x))
    return false
  }

  // ---- flying
  /** Free flight: the player's mouse and keys move the stick. */
  function byHand(dt: number) {
    // During the strike camera, and after the end, the autopilot has the jet.
    const auto = !!cut || mission.over()
    const m = auto ? { x: 0, y: 0 } : input.look(dt)
    const k = 0.00135
    const roll = auto ? 0 : input.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']),
      pull = auto ? 0 : input.axis(['ArrowUp'], ['ArrowDown'])
    if (auto) ((manual = 0), (aim.pitch = Math.max(aim.pitch, 0.1)))
    aim.yaw += m.x * k * (camera.fov / 60)
    aim.pitch = clamp(aim.pitch - m.y * k * (camera.fov / 60), -1.35, 1.35)
    const now = attitudeOf(jet.attitude)
    if (roll || pull) manual = 0.5
    else manual = Math.max(0, manual - dt)
    aimDir.set(
      Math.sin(aim.yaw) * Math.cos(aim.pitch),
      Math.sin(aim.pitch),
      -Math.cos(aim.yaw) * Math.cos(aim.pitch),
    )
    nose.set(0, 0, -1).applyQuaternion(jet.attitude)
    // The aim point may lead the nose, but never run right round behind it.
    if (nose.angleTo(aimDir) > 1.9) {
      aimDir.lerp(nose, 0.06).normalize()
      aim.yaw = Math.atan2(aimDir.x, -aimDir.z)
      aim.pitch = Math.asin(clamp(aimDir.y, -1, 1))
    }
    if (map === 'valley' && !hard && !auto && jet.position.z > 2100)
      keepToRoute(jet, aimDir, site.approach, easy ? 0.75 : 0.45)
    // The ground is read at a few points only, so its height comes in steps. Rise to it fast, sink from it slowly.
    const land = floorAt(jet.position, jet.velocity, aimDir)
    floor += (land - floor) * (1 - Math.exp(-dt * (land > floor ? 9 : 1.6)))
    if (manual > 0) {
      stick.roll = roll
      stick.pitch = pull || (roll ? 0.22 : 0)
      stick.yaw = 0
      aim.yaw = now.heading
      aim.pitch = clamp(now.pitch, -1.3, 1.3)
    } else {
      goal.copy(jet.position).addScaledVector(aimDir, 2600)
      chase(jet, goal, hard && !auto ? -400 : floor + (easy ? 26 : 13), stick, map === 'valley')
    }
    stick.throttle = input.axis(['KeyS'], ['KeyW'])
    stick.boost = input.held('ShiftLeft', 'ShiftRight', 'KeyE')
    stick.brake = input.held('KeyS') && jet.throttle < 0.3
  }
  function pilot(dt: number) {
    const auto = !!cut || mission.over()
    if (station) Object.assign(stick, station.fly(dt))
    else byHand(dt)
    const land = floorAt(jet.position, jet.velocity, aimDir)
    const over = jet.position.y - land
    // Storm air pushes the jet about.
    const rough = stage.sky.state.preset.wind > 1.6 ? 1 : 0.25
    stick.roll += Math.sin(state.time * 1.7) * Math.sin(state.time * 2.9) * 0.05 * rough
    stick.pitch += Math.sin(state.time * 2.3) * Math.sin(state.time * 1.3) * 0.028 * rough
    fly(jet, stick, dt)
    const r = own.craft.root
    r.position.copy(jet.position)
    r.quaternion.copy(jet.attitude)
    own.target.position.copy(jet.position)
    own.target.hp = 100
    own.state.throttle = lerp(jet.throttle * 0.72, 1, jet.boost)
    own.state.damage = (1 - mission.state.hull) * 0.55
    own.state.pitch = stick.pitch
    own.state.roll = stick.roll
    own.state.lamps = weather === 'day' ? 0 : 0.6
    // Ground, sea and towers
    const p = jet.position
    // The pilot manages the fuel, and never flies the crew into the ground.
    if (station) jet.fuel = Math.max(jet.fuel, 0.16)
    if (auto || station) p.y = Math.max(p.y, Math.max(0, site.height(p.x, p.z)) + 12)
    if (p.y < Math.max(0.8, site.height(p.x, p.z) + 1.4)) crash('crash')
    if (station) return
    for (const mast of site.masts)
      if (p.y < mast.top && Math.hypot(p.x - mast.x, p.z - mast.z) < mast.r + 5) crash('crash')
    for (const t of site.targets) {
      if (t.hp <= 0 || open.includes(t.id) || Math.abs(p.y - t.position.y) > t.half.y - 2) continue
      if (Math.abs(p.x - t.position.x) < t.half.x * 0.8 && Math.abs(p.z - t.position.z) < t.half.z * 0.8)
        crash('crash')
    }
    if (over < 90 && jet.velocity.y < -over * 0.55 && (alarm -= dt) <= 0) ((alarm = 2.6), stage.say('pullUp'))
  }
  /** Lattice or raised targets that the jet may pass through or under. */
  const open = ['switchyard', 'bridge', 'village']
  const pullUp = () =>
    jet.position.y - site.height(jet.position.x, jet.position.z) < 110 && jet.velocity.y < -28

  // ---- targeting
  const main = story.goals.map((g) => g.id)
  const extra = site.targets.filter((t) => t.side === 'rival' && !main.includes(t.id)).map((t) => t.id)
  const valid = (t: Target) => t.hp > 0 && t.side === 'rival' && (free || !extra.includes(t.id))
  function choose() {
    let best: Target | null = null,
      score = Infinity
    for (const t of targets) {
      if (!valid(t)) continue
      v.copy(t.position).sub(jet.position)
      const d = v.length()
      if (d > 11000) continue
      const a = v.normalize().angleTo(aimDir)
      const s = a * 2.2 + d / 16000 - (main.includes(t.id) ? 0.12 : 0) - (t.kind === 'aircraft' ? 0.3 : 0)
      if (s < score) ((score = s), (best = t))
    }
    return best
  }
  function cycle() {
    const near = targets.filter((t) => valid(t) && t.position.distanceTo(jet.position) < 12000)
    near.sort(
      (a, b) =>
        v.copy(a.position).sub(jet.position).angleTo(aimDir) -
        w.copy(b.position).sub(jet.position).angleTo(aimDir),
    )
    if (near.length) goalTarget = near[(near.indexOf(goalTarget!) + 1) % near.length]
    lock = 0
    sound.cue('lock', 0.6)
  }
  const muzzle = new T.Vector3(),
    speed = new T.Vector3(),
    fall = new T.Vector3()
  let fallTime = -1
  const mine: { shot: Shot; target: Target | null }[] = []
  function shoot(dt: number) {
    arms.forEach((a, i) => {
      ready[a] = Math.min(1, ready[a] + dt / (a === 'cannon' ? 0.06 : a === 'missile' ? 1.1 : 0.7))
      if (input.hit(`Digit${i + 1}`)) ((weapon = i), (lock = 0), sound.cue('click', 0.5))
    })
    if (input.hit('KeyQ')) ((weapon = (weapon + 1) % 3), (lock = 0), sound.cue('click', 0.5))
    if (input.hit('KeyR', 'KeyT', 'Tab')) cycle()
    if (!goalTarget || !valid(goalTarget)) ((goalTarget = choose()), (lock = 0))
    const a = arms[weapon]
    let off = 9,
      far = 0
    if (goalTarget) {
      v.copy(goalTarget.position).sub(jet.position)
      far = v.length()
      off = v.angleTo(nose)
    }
    fallTime =
      a === 'bomb' ? combat.predict(jet.position, speed.copy(jet.velocity).setY(jet.velocity.y - 6), fall) : -1
    if (a === 'missile') {
      const was = lock
      lock = clamp(lock + (goalTarget && off < 0.42 && far < 6800 ? dt * (easy ? 1.3 : 0.85) : -dt * 2))
      if (was < 1 && lock >= 1) sound.cue('locked', 0.6)
      else if (lock > 0 && lock < 1 && Math.floor(was * 5) !== Math.floor(lock * 5)) sound.cue('lock', 0.35)
    } else if (a === 'bomb')
      lock =
        goalTarget && fallTime > 0
          ? clamp(1.25 - Math.hypot(fall.x - goalTarget.position.x, fall.z - goalTarget.position.z) / 420)
          : 0
    else lock = 0
    const trigger = input.state.fire || input.held('Space')
    if (a === 'cannon') {
      if (!trigger || ready.cannon < 1 || ammo.cannon < 1) return
      ready.cannon = 0
      ammo.cannon--
      burst++
      muzzle
        .set(...fighterPoints.gun)
        .applyQuaternion(jet.attitude)
        .add(jet.position)
      speed.copy(nose)
      // A light pull toward the true lead, so gunnery is fun with a mouse.
      if (goalTarget && off < 0.09 && far < 2600) {
        lead(goalTarget, far / 900, w)
          .sub(muzzle)
          .normalize()
        speed.lerp(w, easy ? 0.92 : hard ? 0.45 : 0.75)
      }
      speed.x += (rnd() - 0.5) * 0.005
      speed.y += (rnd() - 0.5) * 0.005
      speed.normalize().multiplyScalar(weapons.cannon.speed).add(jet.velocity)
      combat.fire('cannon', 'friendly', muzzle, speed, null, null)
      if (burst % 2)
        (effects.tracer(muzzle, w.copy(muzzle).addScaledVector(speed, 1.5), 1.5, '#ffd9a0'),
          sound.cue('cannon', 0.6))
      state.shake = Math.max(state.shake, 0.22)
      mission.state.shots += 0.1
      return
    }
    if (!input.hit('Fire', 'Space') || ready[a] < 1) return
    if (ammo[a] < 1) return void hud.toast(a === 'bomb' ? 'No bombs left' : 'No missiles left', 'warn')
    if (a === 'missile') {
      if (lock < 1 || !goalTarget) return void hud.toast('No lock. Keep the target near the nose', 'warn')
      muzzle
        .set(burst++ % 2 ? 2.6 : -2.6, -0.7, 0.4)
        .applyQuaternion(jet.attitude)
        .add(jet.position)
      const air = goalTarget.kind === 'aircraft'
      combat.fire(
        'missile',
        'friendly',
        muzzle,
        speed.copy(jet.velocity).addScaledVector(nose, 40),
        goalTarget,
        null,
        { top: air ? 690 : 560, turn: air ? 1.5 : 1.9, power: air ? 1 : 1.15 },
      )
      sound.cue('launch', 0.9)
    } else {
      muzzle.set(0, -1.3, 0).applyQuaternion(jet.attitude).add(jet.position)
      speed.copy(jet.velocity)
      speed.y -= 6
      let at: T.Vector3 = fall
      // Guidance corrects a near miss; a release far from the target stays a miss.
      if (
        goalTarget &&
        goalTarget.kind !== 'aircraft' &&
        Math.hypot(fall.x - goalTarget.position.x, fall.z - goalTarget.position.z) <
          (easy ? 420 : hard ? 170 : 290)
      )
        at = v.copy(goalTarget.position)
      const shot = combat.fire('bomb', 'friendly', muzzle, speed, null, at)
      mine.push({ shot, target: at === fall ? null : goalTarget })
      sound.cue('bombAway', 0.9)
      state.shake = 0.6
    }
    ready[a] = 0
    ammo[a]--
    lock = 0
    mission.state.shots++
  }
  function lead(t: Target, seconds: number, out: T.Vector3) {
    out.copy(t.position)
    const f = foes.find((x) => x.unit.target === t)
    if (f) out.addScaledVector(f.air.velocity, seconds).addScaledVector(jet.velocity, -seconds)
    return out
  }

  // ---- the player's defences
  const inbound = () =>
    combat.shots.filter((s) => s.from === 'rival' && s.weapon === 'missile' && s.alive && !s.blind)
  function protect(dt: number) {
    flareClock = Math.max(0, flareClock - dt)
    if (input.hit('KeyF') && flareClock <= 0) {
      if (flares < 1) hud.toast('No flares left', 'warn')
      else {
        const n = Math.min(3, flares)
        flares -= n
        flareClock = 1.1
        for (let i = 0; i < n * 2; i++)
          stage.later(i * 0.09, () => {
            if (dead) return
            v.set((i % 2 ? 1 : -1) * (9 + rnd() * 8), -14 - rnd() * 6, 4)
              .applyQuaternion(jet.attitude)
              .addScaledVector(jet.velocity, 0.62)
            effects.flare(jet.position, v)
          })
        sound.cue('flare', 0.8)
        let fooled = false
        for (const s of inbound())
          if (s.position.distanceTo(jet.position) < 3400 && rnd() < (easy ? 0.95 : hard ? 0.6 : 0.8))
            s.blind = fooled = true
        if (fooled) stage.later(0.8, () => stage.once('samEvaded'))
      }
    }
    if (input.hit('KeyJ')) {
      if (jamming) jamming = false
      else if (hot) hud.toast('Jammer is cooling', 'warn')
      else ((jamming = true), sound.cue('jam', 0.7), stage.once('jammerOn'))
    }
    jam = clamp(jam + (jamming ? -dt / (easy ? 26 : 17) : dt / 22))
    if (jam <= 0) ((jamming = false), (hot = true), stage.once('jammerHot'))
    if (hot && jam > 0.35) hot = false
    if (jamming)
      for (const s of inbound())
        if (s.position.distanceTo(jet.position) > 1500 && rnd() < dt * 0.22) s.blind = true
  }

  // ---- enemy fire
  function sam() {
    const from = launchers.filter((l) => l.target.hp > 0 && l.target.position.distanceTo(jet.position) < 9500)
    if (!from.length || dead) return
    from.sort((a, b) => a.target.position.distanceTo(jet.position) - b.target.position.distanceTo(jet.position))
    const l = from[0]
    v.copy(l.target.position).setY(l.target.position.y + 3)
    w.copy(jet.position).sub(v).normalize().multiplyScalar(60)
    w.y += 70
    combat.fire('missile', 'rival', v, w, own.target, null, { top: 560, turn: hard ? 0.8 : easy ? 0.42 : 0.6 })
    effects.explode(v, 'cannon', 'ground')
    sound.cue('samWarning')
    stage.say('missile')
    stage.once('samLaunch')
  }
  let gunClock = 0
  function defend(dt: number) {
    gunClock -= dt
    if (gunClock <= 0 && !dead) {
      gunClock = 0.075
      for (const g of guns) {
        if (g.target.hp <= 0) continue
        const d = g.target.position.distanceTo(jet.position)
        if (d > 2500) continue
        v.copy(g.target.position).setY(g.target.position.y + 1.4)
        const time = d / 760
        w.copy(jet.position).addScaledVector(jet.velocity, time * (0.86 + rnd() * 0.2))
        const wild = d * (jamming ? 0.075 : 0.042) * (easy ? 1.5 : 1)
        w.x += (rnd() - 0.5) * wild
        w.y += (rnd() - 0.5) * wild
        w.z += (rnd() - 0.5) * wild
        u.copy(w).sub(v)
        const face = Math.atan2(u.x, -u.z)
        g.state.roll = angle(face - g.target.heading)
        g.state.pitch = clamp(Math.atan2(u.y, Math.hypot(u.x, u.z)), 0, 1.4)
        if (rnd() < 0.42) {
          effects.tracer(v, w, time, '#9dffb0')
          // One round in many finds the jet when the aim is good.
          if (wild < 90 && rnd() < 0.018 * rule.enemy) stage.later(time, () => hurtJet(0.05, g.target.position))
        }
      }
    }
    for (const l of launchers) {
      if (l.target.hp <= 0) continue
      const turret = l.craft.root.getObjectByName('turret')
      if (turret)
        turret.rotation.y = -angle(
          Math.atan2(jet.position.x - l.target.position.x, -(jet.position.z - l.target.position.z)) -
            l.target.heading,
        )
    }
    for (const f of foes) hunt(f, dt)
  }
  function hunt(f: Foe, dt: number) {
    const a = f.air,
      t = f.unit.target,
      root = f.unit.craft.root
    if (t.hp <= 0) {
      if (!root.visible) return
      f.fall += dt
      f.trail ??= effects.trail('damage')
      f.unit.state.damage = 1
      a.velocity.y -= 9.8 * dt
      a.position.addScaledVector(a.velocity, dt)
      a.attitude.multiply(q.setFromAxisAngle(v.set(0.15, 0.1, 1).normalize(), dt * 3.4))
      root.position.copy(a.position)
      root.quaternion.copy(a.attitude)
      f.trail.add(a.position)
      if (a.position.y < Math.max(0, site.height(a.position.x, a.position.z)) || f.fall > 12) {
        effects.explode(a.position, 'fuel', site.height(a.position.x, a.position.z) > 0 ? 'ground' : 'water')
        stage.boom(a.position, 1)
        root.visible = false
        f.trail.end()
      }
      return
    }
    f.weave += dt
    v.copy(jet.position).sub(a.position)
    const d = v.length()
    nose.set(0, 0, -1).applyQuaternion(a.attitude)
    const off = v.angleTo(nose)
    // Behind the player: hunt. Chased: break hard across.
    const chased = d < 2300 && w.copy(v).negate().angleTo(aimDir) < 0.35 && off > 1.6
    goal.copy(jet.position).addScaledVector(jet.velocity, clamp(d / 520, 0, 3.5))
    if (chased || dead) {
      const side = Math.sin(f.weave * 0.55 + f.unit.target.id.length) > 0 ? 1 : -1
      goal.copy(a.position).addScaledVector(nose, 900)
      goal.x += nose.z * -1500 * side
      goal.z += nose.x * 1500 * side
      goal.y += Math.sin(f.weave * 0.8) * 700
    } else if (d < 480) goal.y += 600
    chase(a, goal, floorAt(a.position, a.velocity) + 90, f.stick)
    if (!hard) f.stick.pitch *= easy ? 0.55 : 0.74
    a.throttle = d > 2600 ? 1 : 0.72
    a.fuel = 1
    f.stick.boost = d > 4200
    fly(a, f.stick, dt)
    root.position.copy(a.position)
    root.quaternion.copy(a.attitude)
    t.position.copy(a.position)
    f.unit.state.throttle = lerp(a.throttle, 1, a.boost)
    f.unit.state.pitch = f.stick.pitch
    f.unit.state.roll = f.stick.roll
    f.reload -= dt
    f.cannon -= dt
    if (dead) return
    if (f.reload <= 0 && off < 0.3 && d > 900 && d < 4300) {
      f.reload = (easy ? 19 : hard ? 9 : 13) + rnd() * 5
      combat.fire(
        'missile',
        'rival',
        a.position,
        w.copy(a.velocity).addScaledVector(nose, 30),
        own.target,
        null,
        { top: 600, turn: hard ? 0.85 : easy ? 0.45 : 0.62 },
      )
      sound.cue('samWarning')
      stage.say('missile')
    }
    if (f.cannon <= 0 && off < 0.06 && d < 1000) {
      f.cannon = 0.09
      w.copy(nose)
      w.x += (rnd() - 0.5) * 0.03
      w.y += (rnd() - 0.5) * 0.03
      combat.fire('cannon', 'rival', a.position, w.multiplyScalar(620).add(a.velocity), null, null)
      effects.tracer(a.position, u.copy(a.position).addScaledVector(w, 1.1), 1.1, '#9dffb0')
    }
  }

  // ---- company and weather
  function escort(dt: number) {
    const r = wing.craft.root
    if (!r.visible) return
    const leaving = smooth(26, 40, state.time)
    v.set(-27 - leaving * 420, 3 + leaving * 300, -13 + leaving * 260)
    q.setFromAxisAngle(Y, -attitudeOf(jet.attitude).heading)
    w.copy(jet.position).add(v.applyQuaternion(q))
    w.y = Math.max(w.y + Math.sin(state.time * 0.9) * 0.8, 12)
    if (state.time < 0.1) r.position.copy(w)
    // It flies along with the player and drifts into place, instead of being towed far behind.
    r.position.addScaledVector(jet.velocity, dt).lerp(w, 1 - Math.exp(-dt * 1.7))
    r.quaternion.slerp(
      q.multiply(
        new T.Quaternion().setFromAxisAngle(
          v.set(0, 0, 1),
          leaving > 0 && leaving < 1 ? 0.9 : attitudeOf(jet.attitude).bank * -0.7,
        ),
      ),
      1 - Math.exp(-dt * 2),
    )
    wing.state.throttle = 0.6 + leaving * 0.4
    wing.target.position.copy(r.position)
    if (state.time > 40) r.visible = false
  }
  let bolt = 6
  function storm(dt: number) {
    if (stage.sky.state.preset.rain < 0.5) return
    if ((bolt -= dt) > 0) return
    bolt = 7 + rnd() * 15
    const near = rnd()
    stage.sky.state.flash = 0.5 + near * 0.9
    stage.later(0.12, () => (stage.sky.state.flash = 0.35 + near * 0.6))
    stage.later(1 + (1 - near) * 4, () => sound.cue('blastFar', 0.25 + near * 0.35))
  }

  // ---- camera
  const eye = new T.Vector3(),
    upward = new T.Vector3()
  const turn = new T.Quaternion(),
    basis = new T.Matrix4()
  /** Where a camera on the ground sees the target best: beside the bomb's path if the land allows, else the clearest side. */
  function viewpoint(t: Target, path: T.Vector3) {
    const reach = t.half.length() * 1.7 + 95
    const side = new T.Vector3(),
      best = new T.Vector3()
    let least = Infinity
    for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) {
      const a = Math.atan2(-path.x, path.z) + 0.46 + (turn * Math.PI) / 4
      side.set(-Math.cos(a) * reach * 1.118, 0, -Math.sin(a) * reach * 1.118)
      const ground = Math.max(0, site.height(t.position.x + side.x, t.position.z + side.z))
      side.y = Math.max(ground + 24, t.position.y * 0.55 + 16) - t.position.y
      let hidden = Math.abs(turn) * 1.5 + ground * 0.08
      // Long buildings look best from their long side.
      if (t.heading === 0 && Math.max(t.half.x, t.half.z) > 1.8 * Math.min(t.half.x, t.half.z))
        hidden += (24 * Math.abs(t.half.x > t.half.z ? side.x : side.z)) / reach
      for (let k = 0.3; k < 1; k += 0.07) {
        const over =
          site.height(t.position.x + side.x * k, t.position.z + side.z * k) - (t.position.y + side.y * k)
        if (over > -4) hidden += over + 10
      }
      if (hidden < least) ((least = hidden), best.copy(side))
    }
    return best
  }
  function watchStrike(real: number) {
    // In the back seat the sensor pod is the view of the strike.
    if (wso) return
    if (!cut) {
      const b = mine.find(
        (m) =>
          m.target &&
          main.includes(m.target.id) &&
          m.target.hp > 0 &&
          m.shot.alive &&
          m.shot.position.distanceTo(m.target.position) < m.shot.velocity.length() * 0.95,
      )
      if (!b || dead) return
      v.copy(b.shot.velocity).setY(0).normalize()
      cut = { time: 0, hit: -1, target: b.target!, side: viewpoint(b.target!, v) }
      // The autopilot holds the jet level and climbing meanwhile.
      aim.pitch = Math.max(aim.pitch, 0.07)
      hud.show('none')
      return
    }
    cut.time += real
    if (cut.hit < 0 && (cut.target.hp <= 0 || cut.time > 1.6)) cut.hit = cut.time
    const skip = cut.time > 0.5 && input.hit('Fire', 'Space', 'KeyC')
    if (skip || dead || (cut.hit >= 0 && cut.time - cut.hit > 3.1)) {
      cut = null
      hud.show('jet')
    }
  }
  function film(dt: number) {
    if (cut) {
      const drift = 1 + cut.time * 0.018
      camera.position.copy(cut.target.position).addScaledVector(cut.side, drift)
      camera.up.copy(Y)
      camera.fov = 44
      camera.lookAt(v.copy(cut.target.position).setY(cut.target.position.y + 8))
      return
    }
    const bank = attitudeOf(jet.attitude).bank
    if (dead) {
      dead += dt
      eye.copy(jet.position).add(v.set(Math.sin(dead * 0.2) * 90, 34, Math.cos(dead * 0.2) * 90))
      eye.y = Math.max(eye.y, site.height(eye.x, eye.z) + 12, 12)
      camera.position.lerp(eye, 1 - Math.exp(-dt * 1.4))
      camera.up.copy(Y)
      camera.lookAt(jet.position)
      return
    }
    nose.set(0, 0, -1).applyQuaternion(jet.attitude)
    const fast = smooth(airspeed.cruise, airspeed.boost, jet.speed)
    const wide = lerp(cockpit ? 68 : 58, cockpit ? 80 : 74, fast)
    camera.fov += (wide - camera.fov) * (1 - Math.exp(-dt * 2.4))
    if (cockpit) {
      turn.copy(jet.attitude)
      // The head turns a little toward the aim point.
      basis.lookAt(v.set(0, 0, 0), aimDir, upward.set(0, 1, 0).applyQuaternion(jet.attitude))
      q.setFromRotationMatrix(basis)
      turn.slerp(q, 0.42)
      camera.quaternion.slerp(turn, 1 - Math.exp(-dt * 14))
      camera.position
        .set(...fighterPoints.eye)
        .applyQuaternion(jet.attitude)
        .add(jet.position)
    } else {
      camDir.copy(manual > 0 ? nose : aimDir)
      if (input.held('KeyB')) camDir.negate()
      upward.set(Math.sin(bank) * 0.22, 1, 0).applyAxisAngle(Y, -aim.yaw)
      basis.lookAt(v.set(0, 0, 0), camDir, upward)
      q.setFromRotationMatrix(basis)
      camera.quaternion.slerp(q, 1 - Math.exp(-dt * (manual > 0 ? 5 : 11)))
      v.set(0, 0, 1).applyQuaternion(camera.quaternion)
      eye.copy(jet.position).addScaledVector(v, 25 + fast * 8 - jet.g * 0.25)
      eye.addScaledVector(w.set(0, 1, 0).applyQuaternion(camera.quaternion), 8.2)
      eye.y = Math.max(eye.y, site.height(eye.x, eye.z) + 3, 2.4)
      camera.position.copy(eye)
    }
    // Speed, low flight and buffet shake the picture.
    const low = 1 - smooth(20, 130, jet.position.y - Math.max(0, site.height(jet.position.x, jet.position.z)))
    const rough = fast * 0.35 + low * 0.3 + clamp((jet.g - 5) / 4) * 0.8
    state.rumble += (rough - state.rumble) * (1 - Math.exp(-dt * 3))
  }

  // ---- senses for the mission rules
  const sense: Sense = { watching: null, sensor: 'colour', risk: 0, exposure: 0, toSite: 1e9, toHome: 1e9 }
  function feel(dt: number) {
    const p = jet.position
    const over = p.y - Math.max(0, site.height(p.x, p.z))
    let near = Infinity
    for (const r of radars) if (r.target.hp > 0) near = Math.min(near, r.target.position.distanceTo(p))
    const limit = easy ? 95 : hard ? 55 : 70
    // High ground on both sides hides the jet, however far below it the river is.
    const across = Math.max(1, Math.hypot(jet.velocity.x, jet.velocity.z))
    const wall = (side: number) => {
      let top = 0
      for (const d of [120, 200, 280, 360])
        top = Math.max(
          top,
          site.height(p.x - (jet.velocity.z / across) * d * side, p.z + (jet.velocity.x / across) * d * side),
        )
      return top
    }
    const open = smooth(-15, 60, p.y - Math.min(wall(1), wall(-1)))
    exposure = smooth(limit, limit * 2.4, over) * open * (1 - smooth(9500, 12500, near)) * (jamming ? 0.12 : 1)
    sense.exposure = dead ? 0 : exposure
    sense.toSite = Math.hypot(p.x, p.z)
    sense.toHome = Math.abs(p.z - (HOME - 900)) < 1100 || p.z > HOME - 900 ? 0 : HOME - 900 - p.z
    if (!free) mission.advance(dt, sense)
    else {
      // Free flight keeps the radar and missile rules alive without a story.
      const s = mission.state
      s.detection = clamp(s.detection + (exposure * 0.17 * rule.detect - (exposure < unseen ? 0.12 : 0)) * dt)
      if (s.detection > 0.62 && (s.samClock -= dt) <= 0) ((s.samClock = rule.samGap), sam())
      if (!foes.some((f) => f.unit.target.hp > 0) && state.time > 40 + flights * 70)
        (scramble(), stage.say('interceptors'))
    }
  }
  function coach() {
    const st = mission.state.stage
    if (free) return
    if (state.time > 9) stage.once('wingman')
    if (st === 'ingress') {
      if (map === 'korvane' && jet.position.z < 11600) stage.once('windFarm')
      if (map === 'korvane' && jet.position.z < 5600) stage.once('seaStacks')
      if (map === 'strait' && jet.position.z < 9500) stage.once('lanternScout')
      if (map === 'valley' && jet.position.z < 11200) stage.once('shadowBends')
      // Height is the pilot's business in the back seat.
      if (!station && exposure > 0.6 && mission.state.since > 14) stage.once('tooHigh')
    }
    if (st === 'reactor') {
      if (map === 'korvane' && mission.state.since > 3) stage.once('siteEmpty')
      if (map === 'strait' && sense.toSite < 4600) stage.once('corvetteWarn')
      if (map === 'valley' && sense.toSite < 2800) stage.once('convoyHint')
      if (sense.toSite < 3600) stage.once('launcherHint')
      if (station ? station.weapon === 2 && sense.toSite < 4200 : arms[weapon] === 'bomb')
        stage.once('bombHint')
    }
    if (st === 'intercept') stage.once('enemyReact')
    if (jet.fuel < 0.22) stage.once('fuelLow')
  }

  // ---- glass
  const list = [
    { name: 'Cannon', ammo: 0, ready: 1 },
    { name: 'Missile', ammo: 0, ready: 1 },
    { name: 'Guided bomb', ammo: 0, ready: 1 },
  ]
  const threats: Threat[] = []
  const view: JetView = {
    pitch: 0,
    roll: 0,
    heading: 0,
    speed: 0,
    altitude: 0,
    radarAltitude: 0,
    floor: 30,
    verticalSpeed: 0,
    g: 1,
    throttle: 0,
    fov: 1,
    nose: null,
    path: null,
    target: null,
    bomb: null,
    gun: null,
    weapons: list,
    weapon: 1,
    flares: 0,
    jammer: { charge: 1, on: false, hot: false },
    threats,
    threatCount: 0,
    fuel: 1,
    bingo: 0.2,
    damage: 0,
    waypoint: null,
    pullUp: false,
    marks: board.marks,
    markCount: 0,
    chain: 0,
  }
  const targetView = { x: 0, y: 0, behind: false, name: '', distance: 0, lock: 0, inRange: false }
  const bombView = { x: 0, y: 0, time: 0, valid: false },
    noseView = { x: 0, y: 0 },
    pathView = { x: 0, y: 0 },
    way = { name: '', distance: 0, bearing: 0 }
  const threat = (p: T.Vector3, heading: number, kind: Threat['kind'], tracking: boolean) => {
    const t = (threats[view.threatCount++] ??= { bearing: 0, distance: 0, kind, tracking })
    t.bearing = angle(Math.atan2(p.x - jet.position.x, -(p.z - jet.position.z)) - heading)
    t.distance = clamp(p.distanceTo(jet.position) / 10000)
    t.kind = kind
    t.tracking = tracking
  }
  const seat = { x: 6, y: 3 }
  /** The unchecked ship closest to the jet, while the armed one is still unknown. */
  const nextSuspect = () => {
    if (mission.state.revealed) return null
    let best: (typeof suspects)[number] | null = null,
      d = Infinity
    for (const x of suspects) {
      const q = x.unit.target.position.distanceTo(jet.position)
      if (!x.known && x.unit.target.hp > 0 && q < d) ((best = x), (d = q))
    }
    return best
  }
  function show(dt: number) {
    const now = attitudeOf(jet.attitude)
    const st = mission.state.stage
    if (station) {
      station.draw(dt)
      // The shared overlay still runs its objectives, radio, alarms and messages.
      view.markCount = 0
      view.target = view.bomb = view.gun = view.path = view.nose = view.waypoint = null
      view.chain = mission.state.step
      view.threatCount = 0
      for (const m of inbound()) threat(m.position, now.heading, 'missile', true)
      view.damage = 1 - mission.state.hull
      hud.objectives(mission.objectives())
      hud.jet(view, dt)
      return
    }
    camera.updateMatrixWorld()
    board.clear()
    const picked = arms[weapon]
    for (const t of targets) {
      if (!valid(t) || t === goalTarget) continue
      const d = t.position.distanceTo(jet.position)
      if (d > 9000 || (t.id.startsWith('interceptor') && d > 12000)) continue
      if (extra.includes(t.id) && d > 3000) continue
      if (t.id.startsWith('gun') && d > 2600) continue
      board.add(t.position, { x: Math.max(t.half.x, t.half.z), y: t.half.y }, t.name, 'rival')
    }
    for (const x of suspects)
      if (!x.known && x.unit.target.hp > 0 && x.unit.target.position.distanceTo(jet.position) < 9000)
        board.add(
          x.unit.target.position,
          { x: x.unit.target.half.z, y: x.unit.target.half.y },
          'Unknown freighter',
          'civilian',
          x === nextSuspect(),
        )
    if (wing.craft.root.visible) board.add(wing.craft.root.position, seat, 'Tern 22', 'friendly')
    view.markCount = board.count
    view.pitch = now.pitch
    view.roll = now.bank
    view.heading = now.heading
    view.speed = jet.speed
    view.altitude = jet.position.y
    view.radarAltitude = jet.position.y - Math.max(0, site.height(jet.position.x, jet.position.z))
    view.verticalSpeed = jet.velocity.y
    view.g = jet.g
    view.throttle = jet.throttle + jet.boost * 0.2
    view.fov = (camera.fov * Math.PI) / 180
    nose.set(0, 0, -1).applyQuaternion(jet.attitude)
    const n = stage.project(v.copy(jet.position).addScaledVector(nose, 3000))
    noseView.x = n.x
    noseView.y = n.y
    view.nose = n.behind ? null : noseView
    const f = stage.project(v.copy(jet.position).addScaledVector(w.copy(jet.velocity).normalize(), 3000))
    pathView.x = f.x
    pathView.y = f.y
    view.path = f.behind ? null : pathView
    view.gun = picked === 'cannon' ? view.nose : null
    view.target = null
    if (goalTarget && !dead) {
      const p = stage.project(goalTarget.position)
      const d = goalTarget.position.distanceTo(jet.position)
      targetView.x = p.x
      targetView.y = p.y
      targetView.behind = p.behind
      targetView.name = goalTarget.name
      targetView.distance = d
      targetView.lock = lock
      targetView.inRange = picked === 'missile' ? d < 6800 : picked === 'bomb' ? lock > 0.55 : d < 1500
      view.target = targetView
    }
    view.bomb = null
    if (picked === 'bomb' && fallTime > 0) {
      const p = stage.project(fall)
      if (!p.behind) {
        bombView.x = p.x
        bombView.y = p.y
        bombView.time = fallTime
        bombView.valid = lock > 0.55
        view.bomb = bombView
      }
    }
    list.forEach((x, i) => ((x.ammo = ammo[arms[i]]), (x.ready = ready[arms[i]])))
    view.weapon = weapon
    view.flares = flares
    view.jammer.charge = jam
    view.jammer.on = jamming
    view.jammer.hot = hot
    view.threatCount = 0
    for (const r of radars) if (r.target.hp > 0) threat(r.target.position, now.heading, 'radar', exposure > 0.3)
    for (const l of launchers)
      if (l.target.hp > 0) threat(l.target.position, now.heading, 'sam', mission.state.detection > 0.62)
    for (const x of foes) if (x.unit.target.hp > 0) threat(x.air.position, now.heading, 'air', true)
    for (const m of combat.shots)
      if (m.from === 'rival' && m.weapon === 'missile' && !m.blind)
        threat(m.position, now.heading, 'missile', true)
    view.fuel = jet.fuel
    view.damage = 1 - mission.state.hull
    view.pullUp = !dead && pullUp()
    const home = st === 'egress'
    const z = home ? HOME : -60
    const check = home ? null : nextSuspect()
    const to = check ? w.copy(check.unit.target.position) : w.set(0, 0, z)
    // In the canyon the marker leads round the next bend, not through the mountain.
    const bend =
      map === 'valley' && !free && !home && jet.position.z > 2200
        ? site.approach.find((p) => p.z < jet.position.z - 700)
        : null
    way.name = home ? 'Home' : check ? 'Unknown freighter' : place
    way.distance = Math.hypot(jet.position.x - to.x, jet.position.z - to.z)
    if (bend) to.copy(bend)
    way.bearing = angle(Math.atan2(to.x - jet.position.x, jet.position.z - to.z) - now.heading)
    view.waypoint = way
    view.chain = free ? -1 : mission.state.step
    hud.objectives(free ? goals : mission.objectives())
    hud.hints(st === 'launch' || st === 'ingress' ? early : late)
    hud.jet(view, dt)
  }
  const goals = [{ text: 'Free flight: strike the site, fight the interceptors', done: false, progress: 0 }]
  const early: [string, string][] = [
    ['Mouse', 'Steer'],
    ['W / S', 'Throttle'],
    ['Shift or E', 'Afterburner'],
    ['J', 'Jammer'],
    ['C', 'Cockpit'],
  ]
  const late: [string, string][] = [
    ['1–3', 'Weapon'],
    ['Click', 'Fire'],
    ['R', 'Next target'],
    ['F', 'Flares'],
    ['J', 'Jammer'],
  ]

  // The cockpit is drawn in a second pass with its own depth, so the horizon does not flicker.
  own.craft.root.traverse((o) => o.layers.set(OWN))
  scene.traverse((o) => (o as T.Light).isLight && o.layers.enable(OWN))
  tools.post.overlay = (eyeCam) => {
    if (!own.craft.root.visible || cut || station?.view === 'pod') return
    const c = eyeCam as T.PerspectiveCamera
    const near = c.near,
      far = c.far
    c.near = cockpit || station ? 0.04 : 1
    c.far = 400
    c.layers.set(OWN)
    c.updateProjectionMatrix()
    const shadows = renderer.shadowMap.autoUpdate
    renderer.shadowMap.autoUpdate = false
    renderer.clearDepth()
    renderer.render(scene, c)
    renderer.shadowMap.autoUpdate = shadows
    c.near = near
    c.far = far
    c.layers.set(0)
    c.updateProjectionMatrix()
  }

  const station = wso
    ? makeStation({
        tools,
        stage,
        jet,
        ammo,
        goals: main,
        extras: extra,
        suspects,
        reveal,
        foes,
        wing,
        own,
        inbound,
        defences: () => ({ flares, jam, jamming, hot }),
      })
    : null

  hud.mission(free ? place : story.name, 'Tern 21')
  hud.show('jet')
  sound.ambience(weather === 'storm' ? 'storm' : 'sea')
  sound.music('calm')
  if (mission.full && !free) stage.say('jetBrief')
  // After the briefing, the pilot's own word on who does what.
  if (station) stage.later(0.5, () => stage.say('backseat'))
  camera.position.copy(jet.position).add(v.set(0, 5, 24))
  camera.near = 2.5
  progress(1)
  const focus = new T.Vector3()

  const flight: Flight & { debug: object } = {
    stage,
    done: null,
    debug: {
      stage,
      mission,
      jet,
      aim,
      foes,
      guard,
      site,
      ammo,
      traffic,
      suspects,
      station,
      set: (o: { weapon?: number; cockpit?: boolean; target?: string }) => {
        if (station) return station.set(o)
        if (o.weapon !== undefined && o.weapon !== weapon) ((weapon = o.weapon), (lock = 0))
        if (o.cockpit !== undefined) cockpit = o.cockpit
        if (o.target) goalTarget = targets.find((t) => t.id === o.target) ?? null
      },
      info: () => ({
        lock,
        exposure,
        flares,
        jam,
        jamming,
        dead,
        goal: goalTarget?.id,
        inbound: inbound().length,
        cut: !!cut,
        ...station?.info(),
      }),
    },
    update(real) {
      // The press that skips the camera must not also fire or change view.
      const filmed = !!cut
      watchStrike(real)
      const mineNow = !cut && !filmed
      const dt = cut ? real * (cut.hit >= 0 ? 0.5 : 0.8) : real
      if (input.hit('KeyC') && mineNow && !station) cockpit = !cockpit
      if (!dead) {
        pilot(dt)
        nose.set(0, 0, -1).applyQuaternion(jet.attitude)
        if (station) (station.operate(dt), station.work(dt))
        else if (mineNow) shoot(dt)
        if (mineNow) protect(dt)
        rearm(dt)
        if (smoke)
          smoke.add(
            v
              .set(...fighterPoints.nozzles[0])
              .applyQuaternion(jet.attitude)
              .add(jet.position),
          )
      }
      defend(dt)
      escort(dt)
      traffic.update(dt)
      inspect(dt)
      storm(dt)
      feel(dt)
      coach()
      for (const order of stage.advance(dt)) {
        if (order === 'sam') sam()
        if (order === 'interceptors') (scramble(), sound.music('strike'))
        if (order === 'homeward') sound.music('calm')
        if (order === 'won' || order === 'lost') {
          flight.done = 'over'
          for (const s of combat.shots) if (s.from === 'rival') s.alive = false
        }
      }
      for (let i = mine.length - 1; i >= 0; i--)
        if (!mine[i].shot.alive) mine.splice(i, 1)
        else if (mine[i].target && mine[i].shot.aim) mine[i].shot.aim!.copy(mine[i].target!.position)
      const st = mission.state.stage
      if (st === 'ingress') sound.music('hunt')
      if (st === 'reactor') sound.music('strike')
      if (station && !dead) station.film(real)
      else film(real)
      if (station && dead) {
        // The crash is watched through an ordinary lens, whatever the pod was set to.
        lens.sensor = 'colour'
        camera.fov = 58
        camera.updateProjectionMatrix()
      }
      lens.damage = clamp((0.45 - mission.state.hull) * 1.8)
      lens.g = dead || cut ? 1 : jet.g
      if (!station)
        lens.drops = cockpit ? stage.sky.state.preset.rain * 0.8 : stage.sky.state.preset.rain * 0.16
      sound.engine(dead ? 'none' : 'jet', lerp(jet.throttle * 0.75, 1, jet.boost), jet.speed)
      const h = jet.position.y
      nose.set(0, 0, -1).applyQuaternion(camera.quaternion).setY(0).normalize()
      focus.copy(jet.position).addScaledVector(nose, 240)
      if (cut) focus.copy(cut.target.position)
      const framed = station && !dead ? station.framing() : null
      stage.draw(
        dt,
        framed?.focus ?? focus,
        framed?.span ?? clamp(260 + h * 0.6, 280, 620),
        stage.sky.state.preset.rain * (station?.view === 'pod' ? 0.12 : 0.4),
      )
      if (!cut) show(dt)
    },
    dispose() {
      station?.dispose()
      tools.post.overlay = null
      stage.dispose()
    },
  }
  return flight
}
