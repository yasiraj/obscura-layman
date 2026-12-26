/** Separate free-play inventory, with a smaller, rechargeable defence rack on rescue flights. */
import * as T from 'three'
import { weapons, type Weapon } from '../combat'
import type { Target } from '../contract'
import type { MetroCity } from '../metro/atlas'
import type { Stage } from '../stage'
import { clamp } from '../util'
import type { Gimbal } from './gimbal'
import type { Defence } from './defence'
import type { OperationRules } from './rules'

export function makePayload(stage: Stage<MetroCity>, cam: Gimbal, defence: Defence, run: OperationRules) {
  const {
    combat,
    tools: { input, sound, hud, mission, free, settings },
  } = stage
  const arms: Weapon[] = free ? ['cannon', 'missile', 'bomb'] : ['cannon', 'missile']
  const ammo = [free ? 600 : 300, free ? 24 : settings.difficulty === 'hard' ? 6 : 9, free ? 10 : 0]
  const stock = [...ammo]
  const ready = [1, 1, 1]
  const back = [0, 0, 0]
  let weapon = 1,
    lock = 0,
    previous: Target | null = null
  const muzzle = new T.Vector3(),
    velocity = new T.Vector3(),
    last = new T.Vector3(),
    trackVelocity = new T.Vector3()
  const active = () => (free && !run.state.onCall) || (!defence.quiet() && defence.active().length > 0)
  const inFlight = () => {
    const t = cam.current()
    return t && combat.shots.find((s) => s.alive && s.weapon === 'missile' && s.target === t)
  }
  function update(dt: number) {
    const cycle = (weapon + 1) % arms.length
    for (let i = 0; i < arms.length; i++) {
      if (
        run.current().kind !== 'choice' &&
        (input.hit('Digit' + (i + 1)) || (input.hit('KeyQ') && i === cycle))
      ) {
        weapon = i
        sound.cue('click', 0.45)
      }
      const boost = run.state.assist === 'charge' ? 1.65 : 1
      ready[i] = clamp(ready[i] + (dt * boost) / [0.092, 2.1, 4][i])
      if (ammo[i] === stock[i]) back[i] = 0
      else if ((back[i] += dt * boost) > (i === 1 ? 8 : 15)) {
        ammo[i] = Math.min(stock[i], ammo[i] + (i === 0 ? 60 : 1))
        back[i] = 0
      }
    }
    const t = cam.current()
    if (t !== previous) {
      previous = t
      lock = 0
      trackVelocity.set(0, 0, 0)
      if (t) last.copy(t.position)
    } else if (t && dt > 0) {
      trackVelocity.lerp(velocity.subVectors(t.position, last).divideScalar(dt), 1 - Math.exp(-10 * dt))
      last.copy(t.position)
    }
    const hostile = t?.side === 'network' && cam.centred(t, 12)
    const permitted = active() && (free || hostile)
    const old = lock
    lock = permitted ? (weapon === 0 ? 1 : clamp(lock + dt * (run.state.assist === 'charge' ? 2 : 1.28))) : 0
    if (old < 1 && lock === 1 && weapon !== 0) sound.cue('locked', 0.38)
    const press = input.hit('Space', 'Fire')
    if (!press && !(weapon === 0 && (input.held('Space') || input.state.fire))) return
    if (!permitted) {
      if (press && !run.state.winch && !run.state.lifeline)
        hud.toast(
          defence.quiet()
            ? 'Weapons safe  ·  Hold J to jam'
            : active()
              ? 'Select an incoming drone with T'
              : 'Weapons safe during relief work',
          'info',
          2,
        )
      return
    }
    if (ready[weapon] < 1 || ammo[weapon] === 0 || lock < 1) {
      if (press) hud.toast(lock < 1 ? 'Wait for the lock ring' : 'Rack recharging', 'info', 1.4)
      return
    }
    const w = arms[weapon]
    ready[weapon] = 0
    ammo[weapon]--
    muzzle.copy(cam.eye)
    muzzle.y -= 2
    // A little south of the lens, so the shot does not fly straight down the line of sight and hide the target.
    muzzle.z += 14
    const goal = t?.position ?? cam.aim
    const range = muzzle.distanceTo(goal)
    velocity.subVectors(goal, muzzle)
    if (w === 'cannon') {
      const time = range / weapons.cannon.speed
      if (t) velocity.addScaledVector(trackVelocity, time)
      velocity.y += 1.962 * time * time
      velocity.normalize().multiplyScalar(weapons.cannon.speed)
      stage.effects.tracer(muzzle, muzzle.clone().addScaledVector(velocity, time), time, '#ffd689')
    } else velocity.normalize().multiplyScalar(w === 'bomb' ? 75 : 171)
    combat.fire(
      w,
      'friendly',
      muzzle,
      velocity,
      w === 'cannon' ? null : t,
      t || w === 'cannon' ? null : goal,
      w === 'missile' ? { turn: 3.6, top: 515 } : {},
    )
    sound.cue(w === 'bomb' ? 'bombAway' : w === 'missile' ? 'launch' : 'cannon', w === 'cannon' ? 0.4 : 0.86)
    stage.state.shake = w === 'cannon' ? 0.14 : 0.37
    mission.state.shots += w === 'cannon' ? 0.1 : 1
    if (w !== 'cannon') lock = 0.24
  }
  const list = arms.map((w) => ({ name: weapons[w].name, ammo: 0, ready: 1 }))
  function display() {
    const w = arms[weapon]
    const tracked = inFlight()
    const shot = tracked ?? combat.shots.find((s) => s.weapon !== 'cannon' && s.alive)
    const here = cam.aim
    const d = shot?.position.distanceTo(shot.target?.position ?? shot.aim ?? here) ?? 0
    const impact = shot ? d / Math.max(1, shot.velocity.length()) : -1
    const risk = weapons[w].danger
    const civilians =
      active() &&
      (free || cam.current()?.side === 'network') &&
      here.y - stage.world.height(here.x, here.z) < risk
        ? (stage.state.people?.count(here.x, here.z, risk) ?? 0)
        : -1
    list.forEach((v, i) => {
      v.ammo = ammo[i]
      v.ready = ammo[i] ? ready[i] : back[i] / (i === 1 ? 8 : 15)
    })
    return {
      weapon,
      lock,
      weapons: list,
      impact,
      trackingShot: !!tracked,
      civilians,
      blastRadius: risk,
      risk: civilians > 0 ? ('danger' as const) : ('clear' as const),
      laser: lock >= 1,
    }
  }
  return {
    update,
    display,
    active,
    inFlight,
    ready: () => ready[weapon] >= 1 && ammo[weapon] > 0,
    get lock() {
      return lock
    },
    get weapon() {
      return weapon
    },
    ammo,
  }
}
export type Payload = ReturnType<typeof makePayload>
