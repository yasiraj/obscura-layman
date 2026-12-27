/** Fixed-size substeps for the ground campaign. No DOM, GPU, or wall clock. */
import { angle, clamp, lerp, random } from '../util'
import { arsenal, type Raid, raids } from './campaign'
import type { Equipment } from './art'
import { bearing, distance, makeLayout, roomAt, type XYZ, type Point, type Block, type Plan } from './layout'
import { createNavigation } from './navigation'
import {
  castPeople,
  captive,
  chest,
  hostile,
  investigate,
  knee,
  setStatus,
  updatePeople,
  type Difficulty,
  type Person,
} from './people'
import type { Result } from '../hud'

export type Intent = {
  forward: number
  right: number
  yaw: number
  pitch: number
  lean: number
  aim: boolean
  sprint: boolean
  fire: boolean
  tap: boolean
  use: boolean
  crouch: boolean
  torch: boolean
  night: boolean
  switch: boolean
  reload: boolean
  shout: boolean
  stun: boolean
  heal: boolean
  partner: boolean
  map: boolean
}
export const rest: Intent = {
  forward: 0,
  right: 0,
  yaw: 0,
  pitch: 0,
  lean: 0,
  aim: false,
  sprint: false,
  fire: false,
  tap: false,
  use: false,
  crouch: false,
  torch: false,
  night: false,
  switch: false,
  reload: false,
  shout: false,
  stun: false,
  heal: false,
  partner: false,
  map: false,
}
type Interact = {
  kind: 'door' | 'free' | 'arrest' | 'item' | 'revive' | 'leave' | 'blocked'
  id: number
  label: string
  time: number
}
export type Round = Equipment | 'guard' | 'mace'
export type Cue =
  | 'foot'
  | 'door'
  | 'alarm'
  | 'change'
  | 'reload'
  | 'ready'
  | 'dry'
  | 'throw'
  | 'stun'
  | 'switch'
  | 'hiss'
  | 'confirm'
  | 'pain'
  | 'body'
  | 'zip'
  | 'wrap'
  | 'done'
export type RaidEvent =
  | { kind: 'voice'; id: string; from?: number; urgent: boolean }
  | { kind: 'sound'; cue: Cue; at: Point; amount: number }
  | { kind: 'note'; text: string; tone: 'good' | 'warn' | 'bad' }
  | {
      kind: 'fire'
      weapon: Round
      source: number
      from: XYZ
      to: XYZ
      normal: number
      hit: Block | null
      person: boolean
    }
  | { kind: 'burst'; point: XYZ }
  | { kind: 'done'; win: boolean }
export type Ground = ReturnType<typeof makeSimulation>
export type EventSink = (event: RaidEvent) => void
const position = (p: Point, y = 1.5): XYZ => ({ x: p.x, y, z: p.z })
const along = (p: XYZ, az: number, el: number, d: number): XYZ => ({
  x: p.x + Math.sin(az) * Math.cos(el) * d,
  y: p.y + Math.sin(el) * d,
  z: p.z - Math.cos(az) * Math.cos(el) * d,
})
const between = (a: XYZ, b: XYZ, t: number) => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  z: lerp(a.z, b.z, t),
})
/** Closest point of impact on a vertical capsule approximation. */
function bodyHit(p: XYZ, q: XYZ, origin: Point, height: number, width: number) {
  const x = origin.x - p.x,
    z = origin.z - p.z,
    u = q.x - p.x,
    v = q.z - p.z
  const sq = u * u + v * v || 1e-9
  const t = (x * u + z * v) / sq
  const miss = width * width - ((t * u - x) ** 2 + (t * v - z) ** 2)
  if (miss < 0) return 1
  const delta = Math.sqrt(miss / sq)
  const a = (0.04 - p.y) / (q.y - p.y || 1e-9),
    b = (height - p.y) / (q.y - p.y || 1e-9)
  const entry = Math.max(0, t - delta, Math.min(a, b))
  return entry < Math.min(1, t + delta, Math.max(a, b)) ? entry : 1
}
function arm(kind: Equipment) {
  const capacity = arsenal[kind].capacity
  return { kind, ammo: capacity, reserve: capacity * (kind === 'sidearm' ? 3 : 5) }
}
const voiceFor: Partial<Record<Raid['id'], string[]>> = {
  dock: ['captives-venn'],
  surgery: ['captives-sole', 'guards-nurse'],
  refuge: ['guards-keeper', 'captives-mara'],
  estate: ['captives-aide'],
  archive: ['guards-clerk'],
  departures: ['captives-address', 'guards-dispatch'],
  pier: ['guards-pilot'],
  glass: ['captives-master'],
}
export function makeSimulation(
  raid: Raid,
  difficulty: Difficulty = 'normal',
  gear: Equipment = raid.gear,
  send: EventSink = () => {},
  plan: Plan = makeLayout(raid),
) {
  const rand = random(raid.seed * 876 + 103),
    nav = createNavigation(plan)
  const { cast, partner, reserves } = castPeople(plan)
  const kit = [arm(gear === 'sidearm' ? raid.gear : gear), arm('sidearm')]
  const tally = {
    shots: 0,
    hits: 0,
    rescued: 0,
    dead: 0,
    wounded: 0,
    subdued: 0,
    arrests: 0,
    revived: 0,
    playerHit: 0,
  }
  const intel = raid.orders.map(() => false)
  const eye = position(plan.start, 1.63)
  const player = {
    ...plan.start,
    yaw: 0,
    pitch: 0,
    health: 100,
    armor: difficulty === 'easy' ? 80 : difficulty === 'hard' ? 20 : 48,
    stamina: 1,
    tired: false,
    crouched: false,
    crouch: 0,
    sprint: 0,
    aim: 0,
    lean: 0,
    pace: 0,
    stride: 0,
    dx: 0,
    dz: 0,
    torch: false,
    night: false,
    slot: 0,
    stuns: difficulty === 'hard' ? 2 : 3,
    meds: difficulty === 'easy' ? 3 : 2,
    flash: 0,
    pain: 0,
    recoil: 0,
    lift: 0,
    blind: 0,
    lower: 0,
    reload: -1,
    swap: 0,
    healing: 0,
    cooldown: 0,
    hit: 0,
    hurtFrom: 0,
    shout: 0,
    idle: 0,
    hitType: 'none' as 'none' | 'guard' | 'bad' | 'yield',
  }
  // Start with the way ahead in view, not a wall.
  const way = nav.route(player, plan.items[0]).find((p) => distance(player, p) > 2.4)
  if (way) player.yaw = bearing(player, way)
  const state = {
    time: 0,
    alarm: false,
    alarmAt: 0,
    reinforceAt: Infinity,
    holds: false,
    objective: 0,
    bonus: false,
    work: 0,
    station: false,
    holding: false,
    stationProgress: 0,
    interaction: null as Interact | null,
    useId: '',
    lastObjective: 0,
    map: false,
    finished: false,
    win: false,
    reason: '',
    ending: 0,
    grenade: null as null | { pos: XYZ; vel: XYZ; life: number },
    intro: false,
    stage: 0,
    suspicion: 0,
    distraction: 0,
    notice: 0,
    gunLower: 0,
    panic: 0,
  }
  const equipment = () => kit[player.slot]
  const active = () => plan.items[state.objective]
  const evac = () => state.objective === raid.orders.length
  const rally = () => cast.filter((a) => a.status === 'follow' && a.role !== 'partner')
  const target = (): Point => (evac() ? plan.exit : (cast.find((a) => a.order === state.objective) ?? active()))
  const sound = (cue: Cue, at: Point = player, amount = 1) =>
    send({ kind: 'sound', cue, at: { x: at.x, z: at.z }, amount })
  const note = (text: string, tone: 'good' | 'warn' | 'bad' = 'good') => send({ kind: 'note', text, tone })
  let lastSpeech = -5
  function voice(id: string, source?: Person, urgent = false) {
    if (!urgent && state.time < lastSpeech + 2.4) return
    if (source && distance(source, player) > 17 && !urgent) return
    if (source) source.talk = 1.45
    lastSpeech = state.time
    send({ kind: 'voice', id, from: source?.id, urgent })
  }
  const messages: { at: number; id: string; who?: Person; urgent: boolean }[] = []
  const later = (seconds: number, id: string, who?: Person, urgent = false) =>
    messages.push({ at: state.time + seconds, id, who, urgent })
  function noise(p: Point, range: number, amount: number) {
    for (const a of cast) {
      if (!hostile(a)) continue
      const d = distance(a, p)
      if (d > range) continue
      const open = nav.visible(position(p, 1.22), chest(a))
      if (!open && d > range * 0.48) continue
      const interest = amount * (open ? 1 : 0.67)
      if (interest <= 0.26 && a.suspicion > 0.12) continue
      if (a.status === 'patrol' && d < 8 && interest > 0.33) voice('guards-hear', a)
      investigate(a, p, interest, 3 + amount * 3)
    }
  }
  function alarm(source?: Person) {
    if (state.alarm) return
    state.alarm = true
    state.alarmAt = state.time
    state.reinforceAt = Math.min(state.reinforceAt, state.time + 7)
    sound('alarm', source ?? player, 0.62)
    if (source) voice('guards-men', source)
    later(0.92, 'watch-flag', undefined, true)
    for (const a of cast)
      if (a !== source && hostile(a) && distance(a, player) < 18) investigate(a, source ?? player, 0.49, 5)
  }
  function open(index: number, by?: Person) {
    const door = plan.doors[index]
    if (!door || door.locked || door.moving || door.open >= 1) return
    door.moving = true
    sound('door', door)
    if (!by) noise(door, 5, 0.35)
  }
  function finish(win: boolean, reason: string) {
    if (state.finished) return
    state.finished = true
    state.win = win
    state.reason = reason
    state.ending = win ? 2.25 : 2.5
    messages.length = 0
    // Told first, so whatever still waits on the radio is dropped before the last word.
    send({ kind: 'done', win })
    const last = win
      ? raid.id === 'glass'
        ? 'watch-train'
        : state.alarm
          ? 'watch-finish'
          : 'watch-clean'
      : player.health <= 0
        ? 'watch-lost'
        : tally.dead || tally.wounded
          ? 'watch-hold'
          : cast.some((a) => a.role === 'officer' && a.status === 'down')
            ? 'rook-lost'
            : partner.health > 0
              ? 'mace-yield'
              : ''
    if (last) voice(last, undefined, true)
  }
  function next(index: number) {
    if (intel[index] || index < 0 || index >= intel.length) return
    intel[index] = true
    const item = plan.items[index]
    const kind = item.kind
    if (kind === 'power' || kind === 'stop') nav.unlock()
    if (state.objective === index) {
      while (intel[state.objective]) state.objective++
      state.station = false
      state.stationProgress = 0
    }
    state.lastObjective = state.time
    sound('confirm')
    if (evac()) {
      note('Objectives complete  /  Reach the extraction point')
      later(1.25, 'watch-green', undefined, true)
    } else note('Complete  /  ' + item.label)
    if (kind === 'rescue') {
      const line = voiceFor[raid.id]?.[tally.rescued - 1]
      voice(tally.rescued === 1 ? 'rook-free' : 'rook-escort', undefined, true)
      const witness = cast.find((a) => a.order === index)
      if (line) later(2.47, line, witness, true)
    }
    if (kind === 'arrest') {
      voice(raid.id === 'glass' ? 'rook-orin' : 'rook-vale', undefined, true)
      later(
        3.26,
        raid.id === 'glass' ? 'guards-orin' : 'guards-vale',
        cast.find((a) => a.order === index),
        true,
      )
    }
    if (kind === 'power') voice(raid.id === 'pumps' && index === 2 ? 'mace-pumpson' : 'rook-switch')
    if (kind === 'collect')
      voice(raid.id === 'cold' ? 'mace-plate' : raid.id === 'estate' ? 'mace-badge' : 'rook-verify')
    if (kind === 'call' || kind === 'upload') voice('rook-file')
    if (raid.id === 'glass' && kind === 'stop')
      later(
        0.64,
        'captives-final',
        cast.find((a) => a.role === 'hostage'),
        true,
      )
  }
  function surrender(a: Person) {
    if (!hostile(a)) return
    setStatus(a, 'yield')
    a.aim = 0
    a.suspicion = 0
    a.stun = 0
    a.facing = bearing(a, player)
    tally.subdued++
    voice(rand() < 0.5 ? 'guards-surrender' : 'guards-unarmed', a)
  }
  function shout() {
    if (player.shout > 0) return
    player.shout = 1.23
    let nearest = Infinity,
      chosen: Person | undefined
    for (const actor of cast) {
      if (!hostile(actor)) continue
      const d = distance(eye, actor),
        delta = Math.abs(angle(bearing(eye, actor) - player.yaw))
      if (d > 10 || delta > 0.72 || d + delta * 7 >= nearest || !nav.visible(eye, chest(actor))) continue
      chosen = actor
      nearest = d + delta * 7
    }
    voice(['rook-drop', 'rook-surrender', 'rook-stop'][Math.floor(rand() * 3)], undefined, true)
    if (chosen) {
      const a = chosen,
        close = distance(a, player) < 5.1,
        unready = a.status === 'patrol' || (a.status === 'search' && a.suspicion < 0.55)
      a.stress += 0.23 + (close ? 0.27 : 0) + (player.aim > 0.4 ? 0.17 : 0) + (unready ? 0.47 : 0)
      if (a.status === 'stunned' || a.stress >= 0.96 || (close && a.role === 'officer' && a.stress >= 0.62)) {
        surrender(a)
        later(1.1, 'guards-hands', a, true)
      } else {
        investigate(a, player, 0.82, 6)
        note('Still armed  /  Stun or challenge again', 'warn')
      }
    }
    noise(player, 10, 0.64)
  }
  function wound(a: Person, damage: number) {
    a.flinch = 1
    if (a.status === 'yield' || a.status === 'bound' || captive(a) || a.role === 'officer') {
      a.health = 0
      if (captive(a)) tally.dead++
      setStatus(a, 'down')
      finish(
        false,
        captive(a)
          ? 'A civilian was hit. The rescue team has taken over.'
          : a.role === 'officer'
            ? 'The witness was lost. Bring him in alive.'
            : 'A surrendering guard was shot. The operation has been suspended.',
      )
      return
    }
    a.health -= damage
    a.stress += damage / 160
    if (a.health <= 0) {
      a.health = 0
      setStatus(a, 'down')
      a.aim = 0
      if (a === partner) {
        voice('mace-down', a, true)
        note('Mace is down  /  Hold F to help him', 'warn')
      }
    } else if (a !== partner) investigate(a, player, 1, 7)
  }
  function hurt(at: Point) {
    const level = difficulty === 'easy' ? 12 : difficulty === 'hard' ? 32 : 21
    const absorbed = Math.min(player.armor, Math.ceil(level * 0.68))
    player.armor -= absorbed
    player.health = Math.max(0, player.health - level + absorbed)
    player.pain = 1
    player.hurtFrom = bearing(player, at)
    player.lift += 0.014
    player.healing = 0
    tally.playerHit++
    sound('pain')
    if (player.health <= 0) finish(false, 'Rook lost contact with the team. Try a different approach.')
    else if (player.health < 36 && partner.health > 0) voice('mace-care', partner)
  }

  function trace(weapon: Round, from: XYZ, to: XYZ, source?: Person) {
    let nearest = nav.cast(from, to)
    let t = nearest.t,
      hit = nearest.block,
      normal = nearest.normal
    let actor: Person | undefined
    const enemy = source && source !== partner
    for (const a of cast) {
      if (!a.active || a.status === 'down' || a === source) continue
      const h = knee(a) ? 1.24 : 1.79
      const contact = bodyHit(from, to, a, h, 0.295)
      if (contact < t) {
        t = contact
        actor = a
        hit = null
        normal = 0
      }
    }
    const rook = source ? bodyHit(from, to, eye, eye.y + 0.16, 0.276) : 1
    // An ally never fires through the player or a witness, and a guard checks
    // the line of fire for his own team. NPCs cannot fail a rescue for you.
    if (source) {
      if (enemy && actor && actor !== partner && rook >= t) return
      if (
        !enemy &&
        (rook < t || (actor && (!hostile(actor) || actor.role === 'officer' || actor.status === 'stunned')))
      )
        return
      source.flash = 1
      if (rook < t) {
        hurt(source)
        actor = undefined
        normal = 0
        hit = null
        t = rook
      }
    }
    const end = between(from, to, t)
    send({
      kind: 'fire',
      weapon,
      from,
      to: end,
      hit,
      normal,
      person: !!actor || (rook < 1 && rook === t),
      source: source?.id ?? -1,
    })
    if (hit?.finish === 'glass') nav.panes.add(hit)
    if (actor) {
      if (!source && actor === partner) {
        note('Friendly in the way', 'warn')
        return
      }
      if (!source) {
        player.hit = 0.19
        player.hitType = hostile(actor) && actor.role !== 'officer' ? 'guard' : 'bad'
        if (player.hitType === 'guard') tally.hits++
      }
      wound(
        actor,
        actor === partner
          ? difficulty === 'easy'
            ? 12
            : difficulty === 'hard'
              ? 30
              : 20
          : source
            ? 43
            : arsenal[equipment().kind].damage * (end.y > 1.48 ? 1.85 : 1),
      )
      sound('body', end, 0.56)
    }
  }
  function aiFire(a: Person, p: XYZ, accurate: boolean) {
    const muzzle = position(a, 1.46)
    const az = bearing(a, p),
      elevation = Math.atan2(p.y - muzzle.y, distance(a, p))
    const spread = accurate
      ? (rand() - 0.5) * 0.014
      : ((0.4 + rand() * 0.95) / Math.max(1, distance(a, p))) * (rand() > 0.5 ? -1 : 1)
    const aim = along(muzzle, az + spread, elevation + (rand() - 0.5) * 0.014, 64)
    trace(a === partner ? 'mace' : 'guard', muzzle, aim, a)
    if (a.flash === 1) noise(a, 21, 0.74)
  }
  const sight = (range = 80) => along(eye, player.yaw, player.pitch + player.lift, range)
  function reload() {
    const gun = equipment()
    if (
      gun.ammo >= arsenal[gun.kind].capacity ||
      !gun.reserve ||
      player.reload >= 0 ||
      player.swap > 0 ||
      player.healing > 0
    )
      return
    player.reload = 0
    sound('reload')
    if (!gun.ammo && state.alarm) voice('rook-reload')
  }
  function fire() {
    const gun = equipment(),
      stats = arsenal[gun.kind]
    if (
      player.cooldown > 0 ||
      player.reload >= 0 ||
      player.swap > 0 ||
      player.healing > 0 ||
      state.work > 0 ||
      player.sprint > 0.31
    )
      return
    if (!gun.ammo) {
      sound('dry')
      player.cooldown = 0.27
      if (gun.reserve) reload()
      else note(player.slot === 0 ? 'Primary empty  /  2  Sidearm' : 'Sidearm empty  /  1  Primary', 'warn')
      return
    }
    const obstruction = nav.cast(eye, sight(stats.length * 0.6))
    if (obstruction.t < 1 && obstruction.block?.finish !== 'glass') {
      player.cooldown = 0.21
      note('Too close to cover', 'warn')
      return
    }
    gun.ammo--
    player.cooldown = stats.cycle
    tally.shots++
    const spread = (0.002 + (0.012 + player.pace * 0.019) * (1 - player.aim)) * (player.crouched ? 0.77 : 1)
    const dest = along(
      eye,
      player.yaw + (rand() - 0.5) * spread,
      player.pitch + player.lift + (rand() - 0.5) * spread,
      84,
    )
    trace(gun.kind, { ...eye }, dest)
    player.flash = 1
    player.recoil = 1
    player.lift += (gun.kind === 'carbine' ? 0.015 : 0.013) * (player.aim > 0.75 ? 0.64 : 1)
    if (!state.finished) noise(player, stats.noise, 0.96)
  }
  let stunWaits = false
  function stun() {
    if (player.stuns === 0) {
      note('No stuns remaining  /  V  Call for hands', 'warn')
      return
    }
    if (state.grenade || player.healing) return
    // Pressed while changing weapons: it goes as soon as the hands are free.
    if (player.swap > 0) {
      stunWaits = true
      return
    }
    stunWaits = false
    const power = clamp(0.26 + player.pitch, -0.4, 0.94)
    player.stuns--
    player.reload = -1
    player.swap = 0.42
    state.grenade = {
      pos: { ...eye },
      vel: {
        x: Math.sin(player.yaw) * 9.1 * Math.cos(power),
        z: -Math.cos(player.yaw) * 9.1 * Math.cos(power),
        y: 9.1 * Math.sin(power),
      },
      life: 1.25,
    }
    sound('throw')
    voice('rook-head')
  }
  function advanceStun(dt: number) {
    const g = state.grenade
    if (!g) return
    g.vel.y -= dt * 12.2
    const next = { x: g.pos.x + g.vel.x * dt, y: g.pos.y + g.vel.y * dt, z: g.pos.z + g.vel.z * dt }
    const hit = nav.cast(g.pos, next)
    if (hit.t < 1) {
      const axis = Math.abs(hit.normal)
      g.pos = between(g.pos, next, Math.max(0, hit.t - 0.05))
      g.vel.x *= axis === 1 ? -0.43 : 0.69
      g.vel.z *= axis === 3 ? -0.43 : 0.69
      g.vel.y *= axis === 2 ? -0.39 : 0.71
    } else g.pos = next
    if ((g.life -= dt) > 0) return
    state.grenade = null
    const source = { ...g.pos, y: g.pos.y + 0.12 }
    sound('stun', source)
    send({ kind: 'burst', point: source })
    noise(source, 17, 0.82)
    const d = distance(eye, source)
    if (d < 7 && nav.visible(eye, source))
      player.blind = clamp(1 - d / 7) * (0.24 + 0.76 * clamp(Math.cos(bearing(eye, source) - player.yaw)))
    for (const actor of cast) {
      if (!hostile(actor) || distance(actor, source) > 6.6 || !nav.visible(source, chest(actor))) continue
      actor.stress = 1
      actor.aim = 0
      actor.stun = 5.85
      actor.flinch = 1
      setStatus(actor, 'stunned')
    }
  }
  function interaction(): Interact | null {
    let best: Interact | null = null,
      score = Infinity
    function consider(
      p: Point,
      limit: number,
      priority: number,
      action: Interact,
      height = 1.24,
      ignore?: Block,
    ) {
      const gap = distance(player, p)
      if (gap > limit) return
      const yaw = Math.abs(angle(player.yaw - bearing(player, p)))
      if (gap > 0.75 && yaw > 1.28 && action.kind !== 'leave') return
      const weight = gap + Math.min(2, yaw) * 0.61 + priority
      if (weight >= score || !nav.visible(eye, position(p, height), ignore)) return
      best = action
      score = weight
    }
    for (const [i, d] of plan.doors.entries())
      if (d.open < 0.6 && !d.moving) {
        consider(
          d,
          2.3,
          0.12,
          d.locked
            ? { kind: 'blocked', id: i, label: 'Power required', time: 0 }
            : { kind: 'door', id: i, label: 'Open door', time: 0.16 },
          1.24,
          d.panel,
        )
      }
    for (const a of cast) {
      if (!a.active) continue
      if (a === partner && a.status === 'down')
        consider(a, 2.34, -0.45, { kind: 'revive', id: a.id, label: 'Help Mace up', time: 1.92 }, 0.47)
      else if (a.status === 'yield' || a.status === 'stunned')
        consider(a, 2.24, -0.25, {
          kind: 'arrest',
          id: a.id,
          label:
            a.role === 'officer' ? (raid.id === 'glass' ? 'Arrest Orin' : 'Arrest Vale') : 'Restrain guard',
          time: 0.81,
        })
      else if (a.status === 'captive')
        consider(a, 2.24, -0.26, { kind: 'free', id: a.id, label: raid.orders[a.order].task, time: 0.94 }, 1.03)
    }
    for (const item of plan.items) {
      if (
        item.person ||
        (item.kind === 'extra' && state.bonus) ||
        (item.kind !== 'extra' && (state.station || item.index !== state.objective))
      )
        continue
      consider(
        item,
        2.15,
        0,
        {
          kind: 'item',
          id: item.index,
          label: item.label,
          time: item.kind === 'collect' || item.kind === 'extra' ? 0.68 : 1.09,
        },
        item.box.h - 0.12,
        item.box,
      )
    }
    if (evac()) {
      const lagging = rally().filter(
        (a) => distance(a, plan.exit) > 5.6 || !nav.visible(chest(a), position(plan.exit, 1.54)),
      )
      consider(
        plan.exit,
        2.88,
        0,
        lagging.length
          ? { kind: 'blocked', id: 0, label: 'Wait for the survivors', time: 0 }
          : { kind: 'leave', id: 0, label: 'Extract team', time: 1 },
      )
    }
    return best
  }
  function apply(action: Interact) {
    const { kind, id } = action
    switch (kind) {
      case 'door':
        open(id)
        break
      case 'free': {
        const a = cast[id]
        setStatus(a, 'follow')
        tally.rescued++
        sound('zip', a)
        next(a.order)
        break
      }
      case 'arrest': {
        const a = cast[id]
        if (a.status === 'stunned') tally.subdued++
        setStatus(a, 'bound')
        tally.arrests++
        a.stun = 0
        sound('zip', a)
        if (a.order >= 0) next(a.order)
        else {
          voice('rook-ties')
          note('Guard secured')
        }
        break
      }
      case 'revive':
        partner.health = 93
        setStatus(partner, 'follow')
        tally.revived++
        state.holds = false
        voice('mace-up', partner, true)
        sound('wrap')
        break
      case 'item': {
        const item = plan.items[id]
        if (item.kind === 'extra') {
          state.bonus = true
          sound('confirm')
          voice('rook-file')
          note('Evidence secured  /  ' + raid.extra.label)
        } else if (raid.orders[id].hold) {
          state.station = true
          state.stationProgress = 0
          sound('switch')
          noise(item, 13, 0.77)
          state.reinforceAt = Math.min(state.reinforceAt, state.time + 1.66)
          voice('mace-open', partner)
          note('Stay inside the marked area')
        } else next(id)
        break
      }
      case 'leave':
        finish(true, raid.finding)
        break
    }
  }

  function control(i: Intent, dt: number) {
    const gun = equipment()
    if (i.crouch) player.crouched = !player.crouched
    if (i.torch) {
      player.torch = !player.torch
      sound('switch')
    }
    if (i.night) {
      player.night = !player.night
      sound('hiss')
    }
    if (i.partner && partner.health > 0) {
      state.holds = !state.holds
      voice(state.holds ? 'rook-wait' : 'rook-move', undefined, true)
      later(1.5, state.holds ? 'mace-stay' : 'mace-follow', partner, true)
      note(state.holds ? 'Mace  /  Holding position' : 'Mace  /  Following')
    }
    if (i.switch && player.healing <= 0 && player.swap <= 0) {
      player.slot = 1 - player.slot
      player.swap = 0.34
      player.reload = -1
      sound('change')
    }
    if (i.reload) reload()
    if (i.heal && !player.healing && player.meds > 0 && player.health < 100) {
      player.healing = 2.25
      player.reload = -1
      sound('wrap')
    }
    if (player.healing > 0) {
      player.healing = Math.max(0, player.healing - dt)
      if (!player.healing) {
        player.meds--
        player.health = Math.min(100, player.health + 67)
        sound('confirm')
      }
    }
    if (player.reload >= 0) {
      const old = player.reload
      player.reload += dt / arsenal[gun.kind].reload
      if (old < 0.63 && player.reload >= 0.63) sound('ready')
      if (player.reload >= 1) {
        const amount = Math.min(arsenal[gun.kind].capacity - gun.ammo, gun.reserve)
        gun.reserve -= amount
        gun.ammo += amount
        player.reload = -1
      }
    }
    player.swap = Math.max(0, player.swap - dt)
    player.cooldown = Math.max(0, player.cooldown - dt)
    player.flash = Math.max(0, player.flash - dt * 14)
    player.hit = Math.max(0, player.hit - dt)
    player.recoil = Math.max(0, player.recoil - dt * 6.9)
    player.lift *= Math.exp(-dt * 7)
    player.pain = Math.max(0, player.pain - dt * 1.43)
    player.blind = Math.max(0, player.blind - dt * 0.76)
    player.shout = Math.max(0, player.shout - dt)
    player.yaw = angle(player.yaw + i.yaw)
    player.pitch = clamp(player.pitch + i.pitch, -1.36, 1.4)
    const busy = player.reload >= 0 || player.swap > 0 || player.healing > 0 || i.use
    if (player.stamina < 0.03) player.tired = true
    if (player.stamina > 0.38) player.tired = false
    const sprint =
      i.sprint && i.forward > 0 && !i.aim && !player.crouched && !i.fire && !busy && !player.tired && !i.lean
    player.stamina = clamp(player.stamina + dt * (sprint ? -0.142 : 0.085))
    player.sprint = lerp(player.sprint, sprint ? 1 : 0, 1 - Math.exp(-dt * 10))
    player.crouch = lerp(player.crouch, player.crouched ? 1 : 0, 1 - Math.exp(-dt * 14))
    const aim = i.aim && !busy && !sprint && player.lower < 0.66
    player.aim = lerp(player.aim, aim ? 1 : 0, 1 - Math.exp(-dt * arsenal[gun.kind].raise * 2.65))
    const xx = player.x,
      zz = player.z,
      f = Math.sin(player.yaw),
      b = Math.cos(player.yaw)
    const goal =
      (lerp(3.31, 5.74, player.sprint) *
        (1 - player.crouch * 0.55) *
        (1 - player.aim * 0.48) *
        (busy ? 0.65 : 1)) /
      Math.max(1, Math.hypot(i.forward, i.right))
    const k = 1 - Math.exp(-dt * 16)
    player.dx = lerp(player.dx, (i.forward * f + i.right * b) * goal, k)
    player.dz = lerp(player.dz, (i.right * f - i.forward * b) * goal, k)
    nav.move(player, player.dx * dt, player.dz * dt)
    for (const a of cast) {
      if (!a.active || a.status === 'down' || a === partner || a.status === 'follow') continue
      const d = distance(a, player)
      if (d < 0.56 && d > 0)
        nav.move(player, ((player.x - a.x) * (0.56 - d)) / d, ((player.z - a.z) * (0.56 - d)) / d)
    }
    const gone = Math.hypot(player.x - xx, player.z - zz)
    player.pace = lerp(player.pace, clamp(gone / dt / 4.25), k)
    const old = player.stride
    player.stride += (gone * Math.PI) / lerp(0.78, 1.15, player.sprint)
    if (Math.floor(old / Math.PI) < Math.floor(player.stride / Math.PI)) {
      sound('foot', player, player.crouched ? 0.27 : 0.64 + player.sprint * 0.36)
      if (!player.crouched) noise(player, sprint ? 9 : 3, sprint ? 0.45 : 0.15)
    }
    const lean = lerp(player.lean, sprint ? 0 : i.lean, 1 - Math.exp(-dt * 13))
    const check = { x: player.x + b * lean * 0.42, z: player.z + f * lean * 0.42 }
    player.lean = nav.clear(player, check, 0.112) ? lean : 0
    eye.x = player.x + b * player.lean * 0.42
    eye.z = player.z + f * player.lean * 0.42
    eye.y = 1.635 - 0.55 * player.crouch - 0.068 * Math.abs(player.lean)
    const near = nav.cast(eye, sight(arsenal[equipment().kind].length + 0.12))
    state.gunLower = clamp((1 - near.t) * 2.32)
    player.lower = lerp(
      player.lower,
      player.swap > 0.08 || player.healing > 0 || state.work > 0 ? 1 : state.gunLower,
      1 - Math.exp(-dt * 17),
    )
    if (i.stun || (stunWaits && player.swap <= 0)) stun()
    if (i.shout) shout()
    if ((i.tap || (i.fire && equipment().kind !== 'sidearm')) && !i.use) fire()
    state.interaction = interaction()
    const action = state.interaction
    if (i.use && action && action.kind !== 'blocked' && player.reload < 0 && !player.healing) {
      const key = action.kind + action.id
      if (state.useId !== key) {
        state.work = 0
        state.useId = key
      }
      state.work += dt / action.time
      if (state.work >= 1) {
        apply(action)
        state.work = 0
        state.interaction = null
      }
    } else {
      state.work = 0
      state.useId = ''
    }
  }
  function progress(dt: number) {
    if (!state.intro && state.time >= 0.28) {
      state.intro = true
      voice('watch-' + raid.id, undefined, true)
    }
    if (state.station) {
      const obj = raid.orders[state.objective]
      // The circle on the floor is the rule. Only a wall between you and the panel breaks it.
      state.holding =
        distance(player, active()) < 5.4 &&
        plan.byCell.get(roomAt(player))?.code === plan.byCell.get(active().at)?.code
      if (state.holding) {
        state.stationProgress += dt / (obj.hold ?? 1)
        if (state.stationProgress >= 1) next(state.objective)
      }
    }
    if (state.time >= state.reinforceAt) {
      // Reserve actors enter only from an unseen room, never directly in view.
      const free = reserves.find((a) => !a.active && distance(a, player) > 9 && !nav.visible(eye, chest(a)))
      if (free) {
        free.active = true
        investigate(free, player, 0.66, 14)
      }
      state.reinforceAt = reserves.every((r) => r.active) ? Infinity : state.time + (free ? 8 : 3)
    }
    for (let n = messages.length - 1; n >= 0; n--) {
      const m = messages[n]
      if (m.at > state.time) continue
      messages.splice(n, 1)
      if (!m.who || m.who.health > 0) voice(m.id, m.who, m.urgent)
    }
    for (const d of plan.doors)
      if (d.moving) {
        d.open = Math.min(1, d.open + dt * (d.kind === 'shutter' ? 0.89 : 1.85))
        if (d.open >= 1) d.moving = false
      }
    advanceStun(dt)
  }
  const team = {
    nav,
    plan,
    actors: cast,
    time: 0,
    player: eye,
    heading: 0,
    aiming: false,
    difficulty,
    stealth: 1,
    alarm: false,
    halt: false,
    dt: 0,
    rand,
    speak: voice,
    fire: aiFire,
    open,
    raise: alarm,
  }
  function advance(input: Partial<Intent>, seconds: number) {
    if (!(seconds > 0) || !Number.isFinite(seconds)) return
    const frame = { ...rest, ...input }
    if (state.finished) {
      state.ending = Math.max(0, state.ending - seconds)
      return
    }
    if (frame.map) {
      state.map = !state.map
      state.work = 0
    }
    if (state.map) return
    const n = Math.ceil(seconds * 60 - 0.00001)
    const dt = seconds / n
    for (let step = 0; step < n && !state.finished; step++) {
      state.time += dt
      const tick =
        step === 0
          ? frame
          : {
              ...rest,
              forward: frame.forward,
              right: frame.right,
              lean: frame.lean,
              aim: frame.aim,
              sprint: frame.sprint,
              use: frame.use,
              fire: frame.fire,
            }
      control(tick, dt)
      if (state.finished) break
      progress(dt)
      team.time = state.time
      team.dt = dt
      team.heading = player.yaw
      team.aiming = player.aim > 0.32
      team.halt = state.holds
      team.alarm = state.alarm
      const dark = raid.weather === 'night' && !player.torch
      team.stealth = clamp(
        (1 - 0.32 * player.crouch + 0.34 * player.sprint) * (dark ? 0.77 : player.torch ? 1.34 : 1),
        0.5,
        1.45,
      )
      updatePeople(team)
      state.suspicion = 0
      for (const actor of cast)
        if (hostile(actor) && actor.status !== 'stunned')
          state.suspicion = Math.max(state.suspicion, actor.suspicion)
    }
  }
  function result(): Result {
    const index = raids.indexOf(raid),
      win = state.win
    const safe = partner.health > 0 && rally().every((a) => distance(a, plan.exit) < 6)
    const rows = [
      { label: 'Objectives', points: Math.round((intel.filter(Boolean).length / intel.length) * 500) },
      { label: 'Team extracted', points: win && safe ? 145 : 0 },
      { label: 'No alarm', points: win && !state.alarm ? 100 : 0 },
      { label: 'Evidence', points: state.bonus ? 100 : 0 },
      { label: 'Arrests  ×  ' + tally.arrests, points: Math.min(90, tally.arrests * 30) },
      { label: 'Protection', points: win ? Math.max(0, 65 - tally.playerHit * 8) : 0 },
    ]
    const score = rows.reduce((s, r) => s + r.points, 0)
    return {
      won: win,
      reason: state.reason,
      title: win ? raid.name + '  /  Complete' : 'Team withdrawn',
      rating: !win ? 'F' : score >= 895 ? 'S' : score >= 800 ? 'A' : score >= 670 ? 'B' : 'C',
      score,
      accuracy: tally.shots ? tally.hits / tally.shots : 0,
      seconds: state.time,
      rows,
      civilianDead: tally.dead,
      civilianHurt: tally.wounded,
      summary: win
        ? [
            raid.finding,
            state.bonus ? raid.extra.finding : '',
            partner.health <= 0 ? 'Mace was recovered by the relief team.' : '',
          ]
            .filter(Boolean)
            .join(' ')
        : state.reason,
      next: win && index < raids.length - 1 ? 'Next  /  ' + raids[index + 1].name : undefined,
    }
  }
  function labelAt(p: Point) {
    return plan.byCell.get(roomAt(p))?.label ?? raid.outdoors
  }
  return {
    raid,
    plan,
    nav,
    actors: cast,
    partner,
    kit,
    player,
    eye,
    state,
    tally,
    intel,
    difficulty,
    active,
    target,
    rally,
    evac,
    equipment,
    labelAt,
    advance,
    result,
    interaction,
    sight,
  }
}
