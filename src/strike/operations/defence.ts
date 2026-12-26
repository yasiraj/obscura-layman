/** The raiders are fictional attack drones. The relief flight can disable them electronically or intercept them. */
import * as T from 'three'
import type { Target } from '../contract'
import type { Stage, Unit } from '../stage'
import type { MetroCity } from '../metro/atlas'
import { clamp, random, smooth } from '../util'
import type { Convoy } from './convoy'
import type { Field } from './field'
import type { Gimbal } from './gimbal'
import { incoming, isMoving, type OperationRules } from './rules'
import type { Beat, Operation } from './briefs'

type Raid = {
  u: Unit
  from: T.Vector3
  victim: Target
  time: number
  duration: number
  phase: number
  jam: number
  alive: boolean
}
export function makeDefence(
  stage: Stage<MetroCity>,
  op: Operation,
  run: OperationRules,
  convoy: Convoy,
  field: Field,
  cam: Gimbal,
) {
  const { sound, hud, input, settings } = stage.tools
  const { state: s, tune } = run
  const rnd = random(op.seed * 3)
  const raids: Raid[] = []
  const v = new T.Vector3(),
    q = new T.Vector3()
  let total = 0,
    released = 0,
    interval = 0,
    first = 0,
    serial = 0,
    jamWait = 0,
    hits = 0,
    misses = 0
  const quiet = () => {
    const b = run.current()
    return b.kind === 'defend' && b.silent
  }
  function reset(b: Beat) {
    total = incoming(b, settings.difficulty)
    released = 0
    first = b.kind === 'defend' ? 1 : 2.8
    const span =
      b.kind === 'defend'
        ? b.seconds
        : b.kind === 'airlift'
          ? 22
          : isMoving(b)
            ? ((b.to - s.previous) * convoy.length) / op.speed
            : 0
    // One direction at a time early on. Later flights overlap the next pair with the last.
    interval =
      total < 2
        ? 0
        : clamp(
            (span - first - 6) / (total - 1),
            quiet() ? 3.5 : settings.difficulty === 'hard' ? 2.8 : 3.7,
            18,
          )
  }
  function launch() {
    const candidates = convoy.units.filter((c) => c.target.hp > 0)
    const victim = field.lift?.target ?? candidates[Math.floor(rnd() * candidates.length)]?.target
    released++
    if (!victim) return
    const phase = rnd() * Math.PI * 2
    const angle = (op.seed % 21) * 1.25 + serial * 2.39 + (rnd() - 0.5) * 0.7
    const duration = (tune.warning + (op.number < 4 ? 3 : 0)) * (0.88 + rnd() * 0.2)
    const radius = duration * (39 + rnd() * 14)
    const from = new T.Vector3(
      victim.position.x + Math.cos(angle) * radius,
      240 + rnd() * 75,
      victim.position.z + Math.sin(angle) * radius,
    )
    from.y = Math.max(from.y, stage.surface(from.x, from.z) + 50)
    const u = stage.unit('raider', serial, {
      id: 'm-raid-' + ++serial,
      name: 'Raider ' + String(serial).padStart(2, '0'),
      kind: 'drone',
      side: 'network',
      hp: 28,
      aloft: true,
    })
    u.place(from.x, from.y, from.z, 0)
    u.state.throttle = 1
    raids.push({ u, from, victim, time: 0, duration, phase, jam: 0, alive: true })
    sound.cue('samWarning', 0.14)
    if (raids.length === 1) {
      if (!quiet()) stage.say(serial === 1 && op.number === 1 ? 'firstWave' : 'droneInbound')
      // The live task line changes as soon as T is pressed. A timed toast would keep asking
      // for T after the pilot has already acquired the contact.
    }
  }
  const active = () => raids.filter((r) => r.alive && r.u.target.hp > 0)
  const remaining = () => total - released + active().length
  const selected = () => raids.find((r) => r.u.target === cam.current() && r.alive)
  function advance(dt: number) {
    jamWait = Math.max(0, jamWait - dt)
    if (released < total && s.hazardTime >= first + released * interval) launch()
    const aimed = selected()
    const jam = input.held('KeyJ')
    if (jam && input.hit('KeyJ') && !aimed) hud.toast('Track a red drone with T before jamming', 'info', 2)
    for (const r of raids) {
      const t = r.u.target
      if (!r.alive || t.hp <= 0) continue
      if (r.victim.hp <= 0) r.victim = field.anchor()
      r.time += dt
      const f = clamp(r.time / r.duration)
      const wave = Math.sin(Math.PI * f)
      const side = wave * (Math.sin(r.phase + f * 10) * 37 + Math.sin(r.phase * 2) * 64)
      v.lerpVectors(r.from, r.victim.position, f)
      const h = Math.atan2(r.victim.position.x - r.from.x, r.from.z - r.victim.position.z)
      v.x += Math.cos(h) * side
      v.z += Math.sin(h) * side
      v.y += Math.sin(f * Math.PI) * 95
      // Approach above the skyline, with a steep final descent rather than cutting through a block.
      v.y = Math.max(v.y, stage.surface(v.x, v.z) + smooth(1, 0.92, f) * 18)
      q.subVectors(v, t.position)
      const angle = q.lengthSq() > 0.000001 ? Math.atan2(q.x, -q.z) : h
      r.u.place(v.x, v.y, v.z, angle)
      r.u.craft.root.rotation.set(
        -0.18 - 0.5 * smooth(0.78, 1, f),
        -angle,
        Math.sin(r.phase + f * 10) * wave * 0.36,
        'YXZ',
      )
      if (jam && aimed === r && jamWait <= 0 && cam.centred(t, 16)) {
        if (r.jam === 0) sound.cue('jam', 0.4)
        r.jam = clamp(r.jam + dt / tune.jam)
        if (r.jam >= 1) {
          r.alive = false
          s.jammed++
          hits++
          t.hp = 0
          stage.effects.explode(t.position, 'cannon', 'air')
          stage.effects.flare(t.position, new T.Vector3(0, -6, 0))
          hud.kill('Signal cut', t.side)
          sound.cue('evidence', 0.5)
          jamWait = quiet() ? 1.35 : s.assist === 'charge' ? 3.1 : 6.8
          continue
        }
      } else r.jam = Math.max(0, r.jam - dt * 0.46)
      if (f >= 1) {
        r.alive = false
        t.hp = 0
        misses++
        const at = r.victim.position
        stage.effects.explode(at, 'small', r.victim.kind === 'drone' ? 'air' : 'ground')
        stage.boom(at, 0.9)
        const damage =
          (settings.difficulty === 'hard' ? 162 : settings.difficulty === 'normal' ? 124 : 86) *
          (s.assist === 'armour' ? 0.53 : 1)
        stage.damage(r.victim, damage, at, 'network', null)
        if (!r.victim.hp && r.victim.kind === 'vehicle') stage.say('lostCar')
        hud.toast(r.victim.name + (r.victim.hp ? ' damaged' : ' lost'), 'bad', 3)
        hud.damage(0.32)
      }
    }
  }
  /** Run after collision resolution, so a drone destroyed this frame counts exactly once. */
  function collect(onContact?: (t: Target, reason: 'hit' | 'jam' | 'lost', victim: Target) => void) {
    for (let i = raids.length - 1; i >= 0; i--) {
      const r = raids[i]
      if (r.u.target.hp > 0) continue
      onContact?.(r.u.target, r.alive ? 'hit' : r.jam >= 1 ? 'jam' : 'lost', r.victim)
      if (r.alive) hits++
      for (const shot of stage.combat.shots) if (shot.target === r.u.target) shot.alive = false
      stage.remove(r.u)
      raids.splice(i, 1)
    }
    const n = { stopped: hits, leaks: misses, wingClear: remaining() === 0 }
    hits = misses = 0
    return n
  }
  return {
    reset,
    advance,
    collect,
    selected,
    active,
    remaining,
    quiet,
    get total() {
      return total
    },
    get jamWait() {
      return jamWait
    },
    get launched() {
      return released
    },
    targets: () =>
      active()
        .sort((a, b) => a.duration - a.time - b.duration + b.time)
        .map((r) => r.u.target),
  }
}
export type Defence = ReturnType<typeof makeDefence>
