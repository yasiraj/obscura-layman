/**
 * The back seat. A pilot flies; the player works a stabilised sensor pod, names what it sees,
 * and fights with a slewed gun, missiles and laser-guided bombs.
 */
import * as T from 'three'
import { weapons, type Shot } from './combat'
import type { Site, Target } from './contract'
import { fighterPoints } from './craft'
import { attitudeOf, type Aircraft, type Stick } from './flight'
import type { Stage, Tools, Unit } from './stage'
import { angle, clamp } from './util'
import { makeGlass, type Blip, type Glass, type Mark } from './wso-hud'
import { makeRig, rearEye } from './wso-rig'
import { makePilot, type Orders } from './wso-pilot'
import {
  aimPoint,
  gunSolution,
  makeSight,
  masked,
  order,
  sensorNames,
  sensors,
  underReticle,
  zoomNames,
  zooms,
} from './wso-sight'

export type Suspect = { unit: Unit; seen: number; known: boolean; armed: boolean }
export type Station = {
  tools: Tools
  stage: Stage<Site>
  jet: Aircraft
  ammo: Record<'cannon' | 'missile' | 'bomb', number>
  /** Targets the mission asks for, and rival things it does not */
  goals: string[]
  extras: string[]
  suspects: Suspect[]
  reveal(x: Suspect): void
  foes: { unit: Unit; air: Aircraft }[]
  wing: Unit
  own: Unit
  inbound(): Shot[]
  /** Countermeasure state kept by the flight */
  defences(): { flares: number; jam: number; jamming: boolean; hot: boolean }
}

/** Guided bombs steer onto the laser from anywhere in this circle round the aim point, metres */
const basket = { easy: 750, normal: 560, hard: 420 }
/** Longest fall that still counts as a release, seconds */
const LOB = 18
const reach = { gun: 2800, missile: 7400 }
const MISSILE_ARC = 1.9

export function makeStation(o: Station) {
  const { tools, stage, jet } = o
  const { hud, sound, input, mission, settings, renderer } = tools
  const { camera, combat, effects, targets, state, look: lens, world: site, random: rnd } = stage
  const easy = settings.difficulty === 'easy'
  const sight = makeSight(site.height)
  const pilot = makePilot(site, tools.map === 'valley')
  const glass = makeGlass(renderer.domElement)
  const ps = sight.state
  // Drawn with the player's own aircraft, so it turns with the jet and the head looks round it.
  const rig = makeRig(1)
  o.own.craft.root.add(rig.group)

  let weapon = 2,
    view: 'pod' | 'seat' = 'pod',
    lock = 0,
    burst = 0,
    fov = 40,
    rails = 0
  const ready = [1, 1, 1]
  const identified = new Set<string>()
  const dwell = new Map<string, number>()
  /** What the player told the pilot to attack, by holding it in the sight */
  let wanted: Target | null = null,
    held = 0
  /** Bombs still falling, each following the laser */
  const guided: { shot: Shot; target: Target | null }[] = []
  let talk = '',
    talkUrgent = 0,
    lastPhase = '',
    basketCalled = false,
    warnedMissile = 0,
    painted = false,
    hullWas = 1,
    flak = 0
  const flash = { text: '', left: 0, tone: 'good' as 'good' | 'bad' }
  const alive = new Map<Target, number>()

  const pod = new T.Vector3(),
    aim = new T.Vector3(),
    fall = new T.Vector3(),
    speed = new T.Vector3(),
    muzzle = new T.Vector3(),
    nose = new T.Vector3(),
    v = new T.Vector3(),
    w = new T.Vector3(),
    focus = new T.Vector3(),
    q = new T.Quaternion(),
    basis = new T.Matrix4()
  const zero = new T.Vector3()
  /** Speed of the thing being aimed at, measured between frames */
  const drift = new T.Vector3(),
    driftWas = new T.Vector3()
  let driftOf: Target | null = null
  let point: T.Vector3 | null = null
  let candidate: Target | null = null
  /** Seconds until a bomb released now could reach the aim point; negative once past */
  const bomb = { ready: false, fall: -1, wait: 0, lined: false }
  let cue: Glass['cue'] = { text: '', tone: '' }

  const say = (text: string, urgent = false) => {
    if (talkUrgent > 0 && !urgent) return
    talk = text
    talkUrgent = urgent ? 2.5 : 0
  }
  say('I have the jet. You have the sight and the weapons.')
  sight.look(attitudeOf(jet.attitude).heading, -0.05)

  const foeOf = (t: Target) => o.foes.find((f) => f.unit.target === t)
  const suspectOf = (t: Target) => o.suspects.find((x) => x.unit.target === t && !x.known)
  const isGoal = (t: Target) => o.goals.includes(t.id)
  /** Worth cycling to and locking: an enemy, or a ship that has not been checked */
  const hostile = (t: Target) => t.hp > 0 && t.side === 'rival'
  const contact = (t: Target) => hostile(t) || (t.hp > 0 && !!suspectOf(t))
  const known = (t: Target) => identified.has(t.id) || isGoal(t) || t.kind === 'aircraft'
  const named = (t: Target) => (suspectOf(t) ? 'Unknown freighter' : known(t) ? t.name : 'Contact')

  function cycle(back = false) {
    const list = order(
      targets.filter(
        (t) => contact(t) && !o.extras.includes(t.id) && t.position.distanceTo(jet.position) < 12500,
      ),
      jet.position,
      o.goals,
    )
    if (!list.length) return void hud.toast('No contacts on the scope', 'info', 2)
    const i = ps.tracked ? list.indexOf(ps.tracked) : -1
    const next = i < 0 ? list[0] : list[(i + (back ? list.length - 1 : 1)) % list.length]
    sight.track(next)
    lock = 0
    sound.cue('lock', 0.6)
  }
  function toggleTrack() {
    if (ps.tracked) {
      sight.release()
      return void sound.cue('click', 0.5)
    }
    const t =
      underReticle(
        targets.filter((x) => x !== o.own.target && x !== o.wing.target),
        pod,
        ps.dir,
        sight.fov,
      ) ?? null
    if (!t) return void hud.toast('Nothing to track under the reticle', 'info', 2)
    sight.track(t)
    sound.cue('lock', 0.7)
  }

  /** Looking at something long enough tells what it is. */
  function identify(dt: number) {
    const t = ps.tracked ?? underReticle(targets.filter(contact), pod, ps.dir, sight.fov)
    let progress: Glass['ident'] = null
    for (const x of o.suspects) {
      const q = x.unit.target
      if (x.known || q.hp <= 0) continue
      const d = q.position.distanceTo(jet.position)
      const looked = t === q && !masked(site.height, pod, q.position, q.half.length())
      // A close pass shows the deck to the naked eye.
      const clear = d < 900 || (looked && d < 8500 && (ps.zoom > 0 || d < 1800))
      x.seen = clear ? x.seen + dt : Math.max(0, x.seen - dt * 0.3)
      if (looked && !clear)
        progress = { progress: 0, text: d >= 8500 ? 'TOO FAR TO IDENTIFY' : 'ZOOM IN TO IDENTIFY' }
      else if (looked) progress = { progress: x.seen / 1.6, text: 'IDENTIFYING' }
      if (x.seen > 1.6) {
        o.reveal(x)
        identified.add(q.id)
        say(x.armed ? 'Launchers on deck. That is our ship.' : 'Cargo only. Leave that one, check the next.')
      }
    }
    if (t && !suspectOf(t) && !known(t) && !masked(site.height, pod, t.position, t.half.length())) {
      const seen = (dwell.get(t.id) ?? 0) + dt
      dwell.set(t.id, seen)
      progress = { progress: seen / 0.8, text: 'IDENTIFYING' }
      if (seen > 0.8) {
        identified.add(t.id)
        sound.cue('click', 0.6)
      }
    }
    return progress
  }

  // ---------- weapons ----------
  function measure(t: Target | null, dt: number) {
    if (t !== driftOf) {
      driftOf = t
      drift.set(0, 0, 0)
      if (t) driftWas.copy(t.position)
      return
    }
    if (!t || dt <= 0) return
    const f = foeOf(t)
    if (f) drift.copy(f.air.velocity)
    else drift.lerp(v.copy(t.position).sub(driftWas).divideScalar(dt), 1 - Math.exp(-dt * 6))
    driftWas.copy(t.position)
  }
  const civiliansNear = (at: T.Vector3, radius: number) =>
    targets.some(
      (t) =>
        t.hp > 0 &&
        t.side === 'civilian' &&
        !t.id.startsWith('block-') &&
        Math.hypot(t.position.x - at.x, t.position.z - at.z) < radius + Math.min(t.half.x, t.half.z),
    )
  function predictBomb() {
    muzzle.set(0, -1.3, 0).applyQuaternion(jet.attitude).add(jet.position)
    speed.copy(jet.velocity)
    speed.y -= 6
    bomb.fall = combat.predict(muzzle, speed, fall)
    bomb.ready = bomb.lined = false
    bomb.wait = -1
    if (!point || bomb.fall <= 0) return
    const hx = jet.velocity.x,
      hz = jet.velocity.z,
      ground = Math.hypot(hx, hz) || 1
    const dx = point.x - fall.x,
      dz = point.z - fall.z
    const along = (dx * hx + dz * hz) / ground,
      across = Math.abs(dx * hz - dz * hx) / ground
    const size = basket[settings.difficulty]
    const far = Math.hypot(point.x - jet.position.x, point.z - jet.position.z)
    // In a steep climb the bomb would be lobbed high and hang for half a minute: wait for the pilot to level.
    bomb.ready = Math.hypot(dx, dz) < size && far > 250 && bomb.fall < LOB
    bomb.lined = across < size * 0.9
    bomb.wait = (along - Math.sqrt(Math.max(0, size * size - across * across))) / ground
  }
  function shoot(dt: number) {
    ready[0] = Math.min(1, ready[0] + dt / 0.065)
    ready[1] = Math.min(1, ready[1] + dt / 0.9)
    ready[2] = Math.min(1, ready[2] + dt / 0.7)
    for (let i = 0; i < 3; i++)
      if (input.hit(`Digit${i + 1}`)) ((weapon = i), (lock = 0), sound.cue('click', 0.5))
    if (input.hit('KeyQ')) ((weapon = (weapon + 1) % 3), (lock = 0), sound.cue('click', 0.5))

    const under = underReticle(
      targets.filter((t) => t !== o.own.target && t !== o.wing.target),
      pod,
      ps.dir,
      sight.fov,
    )
    const was = candidate
    candidate = ps.tracked ?? under
    if (candidate !== was) lock = 0
    point = aimPoint(
      sight,
      pod,
      targets.filter((t) => t !== o.own.target && t !== o.wing.target),
      aim,
    )
    measure(candidate, dt)
    nose.set(0, 0, -1).applyQuaternion(jet.attitude)
    predictBomb()
    const trigger = input.state.fire || input.held('Space'),
      press = input.hit('Fire', 'Space')

    if (weapon === 0) {
      lock = 0
      const mount = muzzle
        .set(...fighterPoints.gun)
        .applyQuaternion(jet.attitude)
        .add(jet.position)
      const arc = ps.dir.angleTo(nose) < 1.9
      const d = point ? mount.distanceTo(point) : Infinity
      cue = !arc
        ? { text: 'GUN BLOCKED — BEHIND US', tone: 'bad' }
        : d > reach.gun
          ? { text: 'GUN — OUT OF RANGE', tone: 'warn' }
          : candidate && hostile(candidate)
            ? { text: 'ON TARGET — HOLD FIRE BUTTON', tone: 'ready' }
            : { text: 'GUN READY — HOLD TO FIRE', tone: '' }
      if (!trigger || !arc || ready[0] < 1 || o.ammo.cannon < 1) return
      ready[0] = 0
      o.ammo.cannon--
      burst++
      // A fighter close to the reticle gets full lead, so air gunnery is about tracking it.
      let air: Target | null = candidate?.kind === 'aircraft' ? candidate : null
      if (!air)
        for (const f of o.foes)
          if (f.unit.target.hp > 0 && v.copy(f.air.position).sub(pod).angleTo(ps.dir) < 0.05)
            air = f.unit.target
      const at = air ? air.position : (point ?? w.copy(pod).addScaledVector(ps.dir, 2000))
      const theirs = air ? (foeOf(air)?.air.velocity ?? zero) : candidate ? drift : null
      const solved = gunSolution(mount, jet.velocity, at, theirs, weapons.cannon.speed, 3.9, v)
      speed.copy(solved.dir)
      speed.x += (rnd() - 0.5) * 0.004
      speed.y += (rnd() - 0.5) * 0.004
      speed.normalize().multiplyScalar(weapons.cannon.speed).add(jet.velocity)
      combat.fire('cannon', 'friendly', mount, speed, null, null, { power: air ? 1.3 : 1 })
      if (burst % 2) {
        effects.tracer(
          mount,
          w.copy(mount).addScaledVector(speed, Math.min(1.5, solved.time)),
          Math.min(1.5, solved.time),
          '#ffd9a0',
        )
        sound.cue('cannon', 0.6)
      }
      state.shake = Math.max(state.shake, view === 'seat' ? 0.22 : 0.08)
      mission.state.shots += 0.1
      return
    }

    if (weapon === 1) {
      const t = candidate
      const d = t ? t.position.distanceTo(jet.position) : 0
      const blocked = !!t && masked(site.height, jet.position, t.position, t.half.length())
      const can = !!t && hostile(t) && d < reach.missile && !blocked && o.ammo.missile > 0
      const before = lock
      lock = clamp(lock + (can ? dt * (easy ? 1.7 : 1.25) : -dt * 2.5))
      if (before < 1 && lock >= 1) sound.cue('locked', 0.6)
      else if (lock > 0 && lock < 1 && Math.floor(before * 5) !== Math.floor(lock * 5)) sound.cue('lock', 0.35)
      cue =
        o.ammo.missile < 1
          ? { text: 'NO MISSILES — REARMING SOON', tone: 'bad' }
          : !t
            ? { text: 'PUT THE SIGHT ON A CONTACT', tone: '' }
            : suspectOf(t)
              ? { text: 'IDENTIFY IT FIRST', tone: 'warn' }
              : !hostile(t)
                ? { text: 'NOT HOSTILE — NO LOCK', tone: 'bad' }
                : blocked
                  ? { text: 'MASKED BY GROUND', tone: 'warn' }
                  : d >= reach.missile
                    ? { text: `TOO FAR — ${(d / 1000).toFixed(1)} KM`, tone: 'warn' }
                    : lock < 1
                      ? { text: `LOCKING ${Math.round(lock * 100)}%`, tone: 'warn' }
                      : { text: 'LOCKED — CLICK TO FIRE', tone: 'ready' }
      if (!press || ready[1] < 1) return
      if (o.ammo.missile < 1) return void hud.toast('No missiles left', 'warn')
      if (lock < 1 || !t) return void hud.toast('No lock yet. Hold the sight on the contact', 'warn')
      muzzle
        .set(rails++ % 2 ? 2.6 : -2.6, -0.7, 0.4)
        .applyQuaternion(jet.attitude)
        .add(jet.position)
      speed.copy(jet.velocity).addScaledVector(nose, 40)
      // Off the rail it turns toward the target, and climbs clear of the ground first.
      v.copy(t.position).sub(muzzle).normalize()
      if (nose.angleTo(v) > MISSILE_ARC) speed.copy(v).multiplyScalar(260)
      else speed.addScaledVector(v, 90)
      speed.y += t.kind === 'aircraft' ? 0 : 45
      combat.fire('missile', 'friendly', muzzle, speed, t, null, {
        top: t.kind === 'aircraft' ? 760 : 600,
        turn: t.kind === 'aircraft' ? 2.4 : 2.6,
        power: 1.25,
      })
      sound.cue('launch', 0.9)
      o.ammo.missile--
      ready[1] = 0
      lock = 0
      mission.state.shots++
      return
    }

    lock = 0
    const flying = guided[guided.length - 1]
    const civil = point && civiliansNear(point, 30)
    cue =
      o.ammo.bomb < 1
        ? { text: 'NO BOMBS — REARMING SOON', tone: 'bad' }
        : !point
          ? { text: 'PUT THE SIGHT ON THE GROUND', tone: 'warn' }
          : candidate?.kind === 'aircraft'
            ? { text: 'BOMBS CANNOT HIT AIRCRAFT', tone: 'warn' }
            : civil
              ? { text: 'CIVILIANS IN THE BLAST AREA', tone: 'bad' }
              : bomb.ready
                ? { text: 'IN THE BASKET — CLICK TO DROP', tone: 'ready' }
                : bomb.wait > 0 && bomb.wait < 40
                  ? bomb.lined
                    ? { text: `RELEASE IN ${Math.ceil(bomb.wait)} s`, tone: 'warn' }
                    : { text: 'PILOT IS TURNING IN', tone: '' }
                  : { text: 'WAITING FOR THE NEXT PASS', tone: '' }
    if (flying?.shot.alive && !bomb.ready) {
      const s = flying.shot
      const h = Math.max(0, s.position.y - (s.aim?.y ?? 0))
      const left = (s.velocity.y + Math.sqrt(s.velocity.y ** 2 + 19.6 * h)) / 9.81
      cue = { text: `BOMB AWAY ${Math.max(0, left).toFixed(1)} s — HOLD THE SPOT`, tone: 'hot' }
    }
    if (!press || ready[2] < 1) return
    if (o.ammo.bomb < 1) return void hud.toast('No bombs left', 'warn')
    if (!point) return void hud.toast('Put the sight on the ground first', 'warn')
    if (!bomb.ready)
      return void hud.toast(
        bomb.wait > 0 ? 'Not in the basket yet. The pilot is running in' : 'Too late on this pass',
        'warn',
        2.5,
      )
    predictBomb()
    muzzle.set(0, -1.3, 0).applyQuaternion(jet.attitude).add(jet.position)
    const shot = combat.fire('bomb', 'friendly', muzzle, speed, null, point, { turn: 1.25 })
    guided.push({ shot, target: ps.tracked })
    sound.cue('bombAway', 0.9)
    say('Bomb gone. Keep the spot on it.')
    o.ammo.bomb--
    ready[2] = 0
    state.shake = view === 'seat' ? 0.6 : 0.2
    mission.state.shots++
  }
  /** Every bomb in the air follows the laser, while the laser stays near where it was released at. */
  function steerBombs() {
    for (let i = guided.length - 1; i >= 0; i--) {
      const { shot, target } = guided[i]
      if (!shot.alive) {
        guided.splice(i, 1)
        continue
      }
      if (!shot.aim) continue
      const spot = ps.tracked ?? null
      if (spot && spot.position.distanceTo(shot.aim) < 450) shot.aim.copy(spot.position)
      else if (target && target.hp > 0 && !ps.onGround) shot.aim.copy(target.position)
      else if (point && point.distanceTo(shot.aim) < 450) shot.aim.copy(point)
    }
  }

  // ---------- the pilot ----------
  function attackTarget(): Orders['target'] {
    if (wanted && (!hostile(wanted) || wanted.kind === 'aircraft')) wanted = null
    if (wanted) return wanted
    const left = o.goals
      .map((id) => targets.find((t) => t.id === id && t.hp > 0 && t.side === 'rival'))
      .filter((t): t is Target => !!t)
    // The pilot keeps the run already set up, and otherwise takes the nearest.
    const same = left.find((t) => t.id === pilot.state.target)
    if (same) return same
    left.sort((a, b) => a.position.distanceTo(jet.position) - b.position.distanceTo(jet.position))
    if (left[0]) return left[0]
    const unchecked = o.suspects
      .filter((x) => !x.known && x.unit.target.hp > 0)
      .map((x) => x.unit.target)
      .sort((a, b) => a.position.distanceTo(jet.position) - b.position.distanceTo(jet.position))[0]
    return unchecked ? { id: unchecked.id, name: 'unknown freighter', position: unchecked.position } : null
  }
  const bandits: Orders['bandits'] = []
  const missiles: T.Vector3[] = []
  const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
  function fly(dt: number): Stick {
    const stage_ = mission.state.stage
    // Holding a ground target tells the pilot to go for it.
    const t = ps.tracked
    held = t && hostile(t) && t.kind !== 'aircraft' && t !== wanted ? held + dt : 0
    if (held > 1.2 && t && t.position.distanceTo(jet.position) < 9000) {
      wanted = t
      held = 0
      say(`Copy. Setting up on the ${known(t) ? lower(t.name) : 'contact you are holding'}.`)
    }
    bandits.length = missiles.length = 0
    for (const f of o.foes)
      if (f.unit.target.hp > 0) bandits.push({ position: f.air.position, velocity: f.air.velocity })
    for (const s of o.inbound()) missiles.push(s.position)
    const target = attackTarget()
    const released = guided.some((g) => g.shot.alive)
    const stick = pilot.fly(jet, { stage: stage_, target, bandits, missiles, released }, dt)
    const phase = pilot.state.phase
    const key = phase + (phase === 'run' || phase === 'position' ? pilot.state.target : '')
    if (key !== lastPhase && mission.state.time > 4) {
      lastPhase = key
      basketCalled = false
      const name = target ? lower(target.name) : 'site'
      if (phase === 'run') say(`Running in on the ${name}.`)
      else if (phase === 'position' && pilot.state.passes) say('Going around for another pass.')
      else if (phase === 'fight') say('Bandits. I will keep us in the fight. You shoot them.')
      else if (phase === 'egress') say('That is the job done. Climbing out for home.')
      else if (phase === 'ingress')
        say(
          tools.map === 'valley' ? 'Into the canyon. Sit tight and look ahead.' : 'Staying low on the way in.',
        )
    }
    if (weapon === 2 && bomb.ready && !basketCalled && point && !guided.length) {
      basketCalled = true
      say('You are in the basket. Your release.')
    }
    warnedMissile -= dt
    // Hits with no missile about are the guns: the jammer and the slewed gun are the answer.
    flak -= dt
    const hit = mission.state.hull < hullWas - 0.001
    hullWas = mission.state.hull
    const gunned =
      hit &&
      !missiles.length &&
      targets.some(
        (t) => t.hp > 0 && /^(gun|corvette)-/.test(t.id) && t.position.distanceTo(jet.position) < 2400,
      )
    if (gunned && flak <= 0 && !o.defences().jamming) {
      flak = 9
      say('Flak! Jammer on J spoils their aim, or knock out the guns.', true)
    }
    if (missiles.length && warnedMissile <= 0) {
      warnedMissile = 6
      say('Missile! I am breaking. Flares, press F!', true)
    }
    if (mission.state.detection > 0.55 && !painted && !o.defences().jamming) {
      painted = true
      say('Their radar has us. Jammer on J would help.')
    }
    if (mission.state.detection < 0.2) painted = false
    return stick
  }

  // ---------- eyes and camera ----------
  function place() {
    pod.set(0, -2.2, -3).applyQuaternion(jet.attitude).add(jet.position)
    pod.y = Math.max(pod.y, Math.max(0, site.height(pod.x, pod.z)) + 3)
  }
  function operate(dt: number) {
    place()
    if (input.hit('KeyV')) {
      ps.sensor = (ps.sensor + 1) % sensors.length
      sound.cue('click', 0.5)
    }
    if (input.hit('KeyC')) ((view = view === 'pod' ? 'seat' : 'pod'), sound.cue('click', 0.5))
    if (input.state.wheel) {
      const steps = Math.sign(input.state.wheel)
      // One notch of the wheel, or one swipe, is one optic.
      if (wheelRest <= 0) (sight.zoomBy(-steps), (wheelRest = 0.22))
    }
    wheelRest -= dt
    if (input.hit('KeyZ')) ((ps.zoom = (ps.zoom + 1) % zooms.length), sound.cue('click', 0.5))
    if (input.hit('KeyR', 'KeyT', 'Tab')) cycle(input.held('ShiftLeft', 'ShiftRight'))
    if (input.hit('KeyE')) toggleTrack()
    if (input.hit('KeyX')) {
      // Forget the player's choice: the pilot goes back to the mission's targets.
      wanted = null
      held = 0
      sight.release()
      say('Copy, designation cleared. Back to the mission targets.')
      sound.cue('click', 0.5)
    }
    if (input.hit('KeyG')) {
      const t = attackTarget()
      const found = t && targets.find((x) => x.id === t.id)
      if (found) (sight.track(found), sound.cue('lock', 0.6))
    }
    const mouse = input.look(dt)
    const had = ps.tracked
    sight.update(dt, pod, mouse, view === 'seat' ? 52 : sight.fov)
    if (had && !ps.tracked && had.hp <= 0) lock = 0
    // A contact hidden for long is dropped.
    if (ps.tracked && ps.hidden > 4) sight.release()
  }
  let wheelRest = 0
  function work(dt: number) {
    shoot(dt)
    steerBombs()
    ident = identify(dt)
  }
  let ident: Glass['ident'] = null

  function film(dt: number) {
    place()
    const want = view === 'pod' ? sight.fov : 70
    fov += (want - fov) * (1 - Math.exp(-dt * 9))
    camera.fov = fov
    camera.near = view === 'pod' ? 4 : 2.5
    camera.updateProjectionMatrix()
    if (view === 'pod') {
      camera.position.copy(pod)
      camera.up.set(0, 1, 0)
      camera.lookAt(v.copy(pod).add(ps.dir))
      // The pod is on a stabilised mount: knocks and buffet hardly reach it.
      state.shake *= Math.exp(-dt * 6)
      state.rumble = 0
    } else {
      camera.position.copy(rearEye).applyQuaternion(jet.attitude).add(jet.position)
      basis.lookAt(v.set(0, 0, 0), ps.dir, w.set(0, 1, 0).applyQuaternion(jet.attitude))
      q.setFromRotationMatrix(basis)
      camera.quaternion.slerp(q, 1 - Math.exp(-dt * 16))
      state.rumble += (0.12 - state.rumble) * (1 - Math.exp(-dt * 3))
    }
    rig.group.visible = view === 'seat'
    lens.sensor = view === 'pod' ? sensors[ps.sensor] : 'colour'
    lens.drops = view === 'seat' ? stage.sky.state.preset.rain * 0.45 : 0
    lens.g = 1
  }
  /** Where shadows are sharpest, and how wide that area is */
  function framing() {
    if (point && view === 'pod') {
      focus.copy(point)
      const d = point.distanceTo(pod)
      return { focus, span: clamp(d * Math.tan((fov * Math.PI) / 360) * 1.8, 140, 620) }
    }
    nose.set(0, 0, -1).applyQuaternion(camera.quaternion).setY(0).normalize()
    focus.copy(jet.position).addScaledVector(nose, 240)
    return { focus, span: clamp(260 + jet.position.y * 0.6, 280, 620) }
  }

  // ---------- glass ----------
  const marks: Mark[] = [],
    blips: Blip[] = []
  const centre = { x: 0, y: 0 }
  const data: Glass = {
    view,
    mode: '',
    sensor: 0,
    zoom: '',
    zoomStep: 0,
    fov: 38,
    bearing: 0,
    elevation: 0,
    range: null,
    hold: 'GROUND',
    centre,
    roll: 0,
    marks,
    markCount: 0,
    arrow: null,
    lock: 0,
    ident: null,
    fall: null,
    cue,
    weapons: [
      { name: 'Slewed gun', ammo: 0, ready: 1 },
      { name: 'Missile', ammo: 0, ready: 1 },
      { name: 'Laser bomb', ammo: 0, ready: 1 },
    ],
    weapon: 2,
    flares: 0,
    jammer: { charge: 1, on: false, hot: false },
    hull: 1,
    fuel: 1,
    pilot: { phase: '', say: '', urgent: false, speed: 0, height: 0, heading: 0 },
    blips,
    blipCount: 0,
    look: 0,
    flash,
    missiles: 0,
  }
  const phases = {
    ingress: 'Ingress',
    position: 'Repositioning',
    run: 'Attack run',
    fight: 'Air combat',
    egress: 'Heading home',
  }
  function mark(t: Target, kind: Mark['kind'], label: string) {
    const p = stage.project(t.position)
    const tracked = ps.tracked === t
    if (p.behind || p.x < 0 || p.y < 0 || p.x > innerWidth || p.y > innerHeight) return
    const m = (marks[data.markCount] ??= {
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      label: '',
      detail: '',
      kind,
      tracked,
    })
    data.markCount++
    m.x = p.x
    m.y = p.y
    m.w = Math.max(t.half.x, t.half.z) * p.scale
    m.h = t.half.y * p.scale
    m.kind = kind
    m.tracked = tracked
    const spelled =
      tracked || known(t) || !!suspectOf(t) || Math.hypot(p.x - centre.x, p.y - centre.y) < innerHeight * 0.14
    m.label = spelled ? label.toUpperCase() : ''
    const d = t.position.distanceTo(jet.position)
    m.detail = !spelled
      ? ''
      : `${(d / 1000).toFixed(1)} km${t.hp < t.maxHp ? `  ${Math.round((t.hp / t.maxHp) * 100)}%` : ''}`
  }
  function blip(at: T.Vector3, kind: Blip['kind'], heading: number) {
    const b = (blips[data.blipCount++] ??= { bearing: 0, distance: 0, kind })
    b.bearing = angle(Math.atan2(at.x - jet.position.x, -(at.z - jet.position.z)) - heading)
    b.distance = Math.hypot(at.x - jet.position.x, at.z - jet.position.z)
    b.kind = kind
  }
  const kindOf = (t: Target): Mark['kind'] =>
    suspectOf(t)
      ? 'unknown'
      : t.kind === 'aircraft' && t.side === 'rival'
        ? 'air'
        : isGoal(t)
          ? 'target'
          : t.side === 'rival'
            ? 'threat'
            : t.side === 'friendly'
              ? 'friend'
              : 'civil'
  /** Say so when something the player fired at is destroyed. */
  function tally(dt: number) {
    flash.left -= dt
    for (const t of targets) {
      const was = alive.get(t)
      alive.set(t, t.hp)
      if (was === undefined || was <= 0 || t.hp > 0) continue
      flash.text =
        t.side === 'civilian' ? `CIVILIAN HIT — ${t.name.toUpperCase()}` : `DESTROYED — ${t.name.toUpperCase()}`
      flash.tone = t.side === 'civilian' ? 'bad' : 'good'
      flash.left = 2.4
    }
  }
  function draw(dt: number) {
    talkUrgent -= dt
    tally(dt)
    camera.updateMatrixWorld()
    const now = attitudeOf(jet.attitude)
    data.view = view
    data.sensor = ps.sensor
    data.mode = view === 'pod' ? sensorNames[sensors[ps.sensor]] : 'HELMET SIGHT'
    data.zoom = view === 'pod' ? zoomNames[ps.zoom] : 'EYES'
    data.zoomStep = ps.zoom
    data.fov = view === 'pod' ? zooms[ps.zoom] : 70
    data.bearing = sight.bearing()
    data.elevation = sight.elevation()
    data.range = point ? point.distanceTo(pod) : null
    data.hold = ps.tracked ? (ps.masked ? 'MASKED' : 'TRACK') : ps.onGround ? 'GROUND' : 'SKY'
    const c = stage.project(v.copy(camera.position).addScaledVector(ps.dir, 100))
    centre.x = view === 'pod' ? innerWidth / 2 : c.x
    centre.y = view === 'pod' ? innerHeight / 2 : c.y
    data.roll = now.bank

    data.markCount = 0
    const tracked = ps.tracked
    const title = (t: Target) => (isGoal(t) ? `TGT ${o.goals.indexOf(t.id) + 1} ${t.name}` : named(t))
    if (tracked && tracked.hp > 0) mark(tracked, kindOf(tracked), title(tracked))
    for (const t of targets) {
      if (t.hp <= 0 || t === tracked || t === o.own.target || t.id.startsWith('block-')) continue
      const d = t.position.distanceTo(jet.position)
      if (t === o.wing.target) {
        if (o.wing.craft.root.visible && view === 'seat') mark(t, 'friend', 'Tern 22')
      } else if (suspectOf(t)) mark(t, 'unknown', 'Unknown freighter')
      else if (t.side === 'civilian') {
        if (d < 4500) mark(t, 'civil', 'Civilian')
      } else if (t.side === 'rival') {
        if (d > 11000 || (o.extras.includes(t.id) && d > 4000) || (t.id.startsWith('gun') && d > 4500)) continue
        mark(t, kindOf(t), title(t))
      }
    }

    // Point the way to what matters when it is off the picture.
    data.arrow = null
    const run = attackTarget()
    const toward =
      tracked && tracked.hp > 0
        ? tracked
        : bandits.length
          ? o.foes.find((f) => f.unit.target.hp > 0)?.unit.target
          : run && targets.find((t) => t.id === run.id)
    if (toward) {
      v.copy(toward.position).applyMatrix4(camera.matrixWorldInverse)
      const p = stage.project(toward.position)
      if (p.behind || p.x < 0 || p.y < 0 || p.x > innerWidth || p.y > innerHeight)
        data.arrow = {
          angle: Math.atan2(-v.y, v.x),
          label:
            `${named(toward).toUpperCase()}  ${tracked === toward ? '' : bandits.length ? 'R' : 'G'}`.trim(),
        }
    }

    data.lock = weapon === 1 ? lock : 0
    data.ident = ident
    data.fall = null
    if (weapon === 2 && pilot.state.phase === 'run' && bomb.fall > 0 && o.ammo.bomb > 0) {
      const p = stage.project(fall)
      if (!p.behind && p.x > 0 && p.y > 0 && p.x < innerWidth && p.y < innerHeight)
        data.fall = { x: p.x, y: p.y, ready: bomb.ready }
    }
    data.cue = cue
    data.weapons[0].ammo = o.ammo.cannon
    data.weapons[1].ammo = o.ammo.missile
    data.weapons[2].ammo = o.ammo.bomb
    data.weapons.forEach((x, i) => (x.ready = ready[i]))
    data.weapon = weapon
    const d = o.defences()
    data.flares = d.flares
    data.jammer.charge = d.jam
    data.jammer.on = d.jamming
    data.jammer.hot = d.hot
    data.hull = mission.state.hull
    data.fuel = jet.fuel
    data.pilot.phase = phases[pilot.state.phase]
    data.pilot.say = talk
    data.pilot.urgent = talkUrgent > 0
    data.pilot.speed = jet.speed
    data.pilot.height = jet.position.y - Math.max(0, site.height(jet.position.x, jet.position.z))
    data.pilot.heading = now.heading

    data.blipCount = 0
    const threats = o.inbound()
    for (const t of targets) {
      if (!contact(t) || t.position.distanceTo(jet.position) > 14000) continue
      if (o.extras.includes(t.id) || (t.id.startsWith('gun-') && t.position.distanceTo(jet.position) > 2500))
        continue
      blip(t.position, kindOf(t), now.heading)
    }
    for (const s of threats) blip(s.position, 'missile', now.heading)
    if (run) blip(run.position, 'pilot', now.heading)
    data.look = angle(sight.bearing() - now.heading)
    data.missiles = threats.length
    glass.draw(data, dt)
  }

  hud.hints([
    ['Mouse', 'Aim the sight'],
    ['Wheel or Z', 'Zoom'],
    ['R', 'Next contact'],
    ['E', 'Track'],
    ['G', 'Pilot’s target'],
    ['Click', 'Fire'],
    ['V', 'TV / IR'],
    ['C', 'Look out'],
    ['F / J', 'Flares / jammer'],
  ])

  return {
    pilot,
    sight,
    fly,
    operate,
    work,
    film,
    framing,
    draw,
    get view() {
      return view
    },
    /** 0 gun, 1 missile, 2 bomb */
    get weapon() {
      return weapon
    },
    /** For the lab: what a test player needs to see of the station */
    info: () => ({
      weapon,
      lock,
      view,
      zoom: ps.zoom,
      sensor: sensors[ps.sensor],
      tracked: ps.tracked?.id ?? null,
      wanted: wanted?.id ?? null,
      phase: pilot.state.phase,
      passes: pilot.state.passes,
      basket: bomb.ready,
      wait: bomb.wait,
      falling: guided.length,
      identified: [...identified],
      cue: cue.text,
    }),
    set(x: { weapon?: number; view?: 'pod' | 'seat'; target?: string; zoom?: number; sensor?: number }) {
      if (x.weapon !== undefined) weapon = x.weapon
      if (x.view) view = x.view
      if (x.zoom !== undefined) ps.zoom = x.zoom
      if (x.sensor !== undefined) ps.sensor = x.sensor
      if (x.target !== undefined) {
        const t = targets.find((y) => y.id === x.target)
        if (t) sight.track(t)
        else sight.release()
      }
    },
    dispose() {
      rig.dispose()
      glass.dispose()
    },
  }
}
export type WsoStation = ReturnType<typeof makeStation>
