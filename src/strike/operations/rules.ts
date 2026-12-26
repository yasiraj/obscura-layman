/** The objective clock advances in simulation time only. No dependency on WebGL, audio or DOM. */
import type { Difficulty } from '../mission'
import type { Sensor } from '../post'
import { clamp } from '../util'
import type { Beat, Operation } from './briefs'
import { makeLifeline, type Lifeline, type SeaControls } from './lifeline.ts'
import { makeWinch, readPattern, type Winch, type WinchInput } from './rescue'

export const optics = { colour: 'Colour', infrared: 'White-hot', night: 'Night' } as const
export const formatTime = (v: number) => {
  const n = Math.max(0, Math.ceil(v))
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0')
}
export function rules(difficulty: Difficulty) {
  return {
    easy: {
      clock: 1.55,
      extra: -1,
      warning: 24,
      scan: 1.45,
      drop: 0.45,
      pulse: 0.38,
      signal: 32,
      loss: 0.5,
      jam: 0.65,
      zoom: 3,
      harm: 4,
    },
    normal: {
      clock: 1,
      extra: 0,
      warning: 17,
      scan: 2.1,
      drop: 0.31,
      pulse: 0.28,
      signal: 21,
      loss: 0.66,
      jam: 0.94,
      zoom: 4,
      harm: 2,
    },
    hard: {
      clock: 0.81,
      extra: 1,
      warning: 13,
      scan: 2.8,
      drop: 0.23,
      pulse: 0.21,
      signal: 15,
      loss: 0.8,
      jam: 1.3,
      zoom: 6,
      harm: 1,
    },
  }[difficulty]
}
export const isMoving = (b: Beat): b is Extract<Beat, { kind: 'watch' | 'drive' }> =>
  b.kind === 'drive' || b.kind === 'watch'
export const incoming = (b: Beat, level: Difficulty) =>
  'raiders' in b && b.raiders ? Math.max(1, b.raiders + rules(level).extra) : 0
export function budget(op: Operation, level: Difficulty, length = op.metres) {
  // Cover cornering, a fresh departure at each stop, a few missed scans, and a final wave.
  const drive = op.count ? length / Math.min(10.5, op.speed * 0.77) : 0
  let overhead = 32
  for (const b of op.beats) {
    switch (b.kind) {
      case 'defend':
        overhead += b.seconds + 10
        break
      case 'watch':
      case 'drive':
        overhead += 13
        break
      case 'airlift':
        overhead += 39 + 3 * incoming(b, level)
        break
      case 'choice':
        overhead += 10
        break
      case 'inspect':
        overhead += 20
        break
      case 'locate':
        overhead += 46
        break
      case 'lifeline':
        overhead += 30 + b.count * 27
        break
      case 'winch':
        overhead += 36
        break
      case 'signal':
      case 'search':
        overhead += 32
        break
      case 'link':
        overhead += 12 + b.pulses * 4
        break
      case 'drop':
        overhead += 24
        break
    }
  }
  return Math.ceil(((drive + overhead) * rules(level).clock) / 5) * 5
}
export const beatName = (b: Beat) => {
  switch (b.kind) {
    case 'drive':
      return 'Convoy escort'
    case 'watch':
      return 'Moving watch'
    case 'defend':
      return b.silent ? 'Silent defence' : 'Hold the line'
    case 'link':
      return 'Signal repair'
    case 'drop':
      return 'Precision drop'
    case 'inspect':
      return 'Survey'
    case 'locate':
      return 'Radio search'
    case 'signal':
      return 'Light signal'
    case 'lifeline':
      return 'Water rescue'
    case 'winch':
      return 'Cargo winch'
    case 'search':
      return 'Beacon search'
    case 'choice':
      return 'Power allocation'
    case 'airlift':
      return 'Air escort'
  }
}
export function brief(b: Beat) {
  switch (b.kind) {
    case 'drive':
      return 'Order the convoy forward with C. Track incoming drones with T and fire once locked.'
    case 'watch':
      return 'Keep the lead vehicle in view with ' + optics[b.sensor] + '. Use G to return after an intercept.'
    case 'defend':
      return b.silent
        ? 'Use T to track and hold J to jam. Weapons are safe near the hazard.'
        : 'Stop the incoming drones before they reach the convoy.'
    case 'link':
      return 'Point at the repeater and tap E as the signal crosses the centre band.'
    case 'drop':
      return 'Track the drop zone and time the release for the crosswind.'
    case 'inspect':
      return 'Select ' + optics[b.sensor] + ' and scan ' + b.label + ' with E.'
    case 'locate':
      return (
        'Pan along the radio bearing. When you find the roof, switch to ' +
        optics[b.sensor] +
        ' and hold E to scan.'
      )
    case 'signal':
      return (
        'Match the flashes to the call. Look for ' +
        readPattern(b.pattern) +
        '. Use T to check another light and hold E to confirm.'
      )
    case 'lifeline':
      return 'Fly with WASD. Put the projected splash inside a swimmer’s circle and press E to release a float.'
    case 'winch':
      return 'Steer the load with WASD or the arrow keys. Hold E to lower it onto the marked pad.'
    case 'search':
      return 'Check the beacons with ' + optics[b.sensor] + '. Confirm the one marked ' + b.code + '.'
    case 'choice':
      return 'Choose extra armour or faster equipment recharge for the rest of the flight.'
    case 'airlift':
      return 'Launch the rescue drone, then keep its flight path clear.'
  }
}
export type Failure = 'convoy' | 'civilians' | 'time' | 'link' | 'airlift' | 'landmark'
export const failures: Record<Failure, string> = {
  convoy:
    'Too few convoy vehicles survived. Use T to acquire the next incoming drone and G to return to the road.',
  civilians:
    'The flight was recalled after civilian losses. Use the jammer when aircraft pass close to the street.',
  time: 'The rescue window closed. You can send the convoy ahead with C while you cover the road.',
  link: 'Contact with the convoy was lost. Return to the lead with G and check your sensor after each intercept.',
  airlift:
    'The rescue drone was lost. Engage the closest threats first and use the jammer if a drone slips through.',
  landmark: 'The city landmark was destroyed. Keep fire away from protected sites.',
}
/** Flights without a convoy get advice that fits them. */
export const failureText = (why: Failure, op: Pick<Operation, 'count'>) =>
  why === 'time' && !op.count
    ? 'The rescue window closed. Use T to jump to the next contact, and stay on it until the task is done.'
    : failures[why]
export interface Observation {
  distance: number
  vehicles: number
  dead: number
  injured: number
  landmark: boolean
  liftAlive: boolean
  delivered: boolean
  wingClear: boolean
  /** True on a completed shot or jam. A leak is counted separately. */
  stopped: number
  leaks: number
  sensor: Sensor
  zoom: number
  /** Camera sees the subject under the reticle. In a search this includes decoys. */
  aligned: boolean
  correct: boolean
  /** Prevent a partial scan of one roof from counting on a different one. */
  pin?: string
}
export interface Action {
  sea?: SeaControls
  steer?: WinchInput
  command: boolean
  press: boolean
  hold: boolean
  select: 0 | 1 | 2
}
export type Feedback =
  | 'next'
  | 'wrong'
  | 'good'
  | 'miss'
  | 'go'
  | 'stop'
  | 'launch'
  | 'drop'
  | 'off'
  | 'armour'
  | 'charge'
  | 'released'
  | 'saved'
  | 'short'
export function makeRules(op: Operation, difficulty: Difficulty, roadLength: number) {
  const tune = rules(difficulty)
  const total = budget(op, difficulty, roadLength)
  const minimum = Math.ceil(op.count * tune.loss)
  const state = {
    index: 0,
    time: 0,
    left: total,
    since: 0,
    signal: tune.signal,
    hold: 0,
    pulses: 0,
    misses: 0,
    moving: false,
    launched: false,
    packageTime: 0,
    assist: null as 'armour' | 'charge' | null,
    jammed: 0,
    defended: 0,
    leaks: 0,
    previous: 0,
    outcome: 'active' as 'active' | 'won' | 'lost',
    reason: null as Failure | null,
    fleet: op.count,
    dead: 0,
    injured: 0,
    travel: 0,
    visible: 0,
    hazardTime: 0,
    lifeline: null as Lifeline | null,
    rescued: 0,
    winch: null as Winch | null,
    onCall: false,
    pin: '',
  }
  const s = state
  const fresh = { ...state }
  let plan = op.beats
  const current = () => plan[s.index]
  const prepare = () => {
    const b = current()
    s.lifeline =
      b.kind === 'lifeline'
        ? makeLifeline(op.seed + s.index + Math.round(b.at * 1e4), b.count, b.wind, difficulty)
        : null
    s.winch = b.kind === 'winch' ? makeWinch(op.seed + s.index, b.wind, difficulty) : null
    s.pin = ''
  }
  prepare()
  // Dropping a Free Play call clears only its own clock, equipment and counters.
  function call(beats: Beat[] | null) {
    plan = beats ?? op.beats
    Object.assign(s, fresh, { onCall: !!beats, left: beats ? budget({ ...op, beats }, difficulty, 0) : total })
    cool = 0
    prepare()
  }
  const lose = (reason: Failure) => {
    s.outcome = 'lost'
    s.reason = reason
    s.moving = false
    return undefined
  }
  const next = (): Feedback => {
    s.moving = false
    if (s.index === plan.length - 1) {
      s.outcome = 'won'
      return 'next'
    }
    s.index++
    s.since = s.hold = s.pulses = s.packageTime = s.visible = s.hazardTime = 0
    s.previous = s.travel
    s.signal = tune.signal
    s.launched = false
    prepare()
    return 'next'
  }
  // A moving indicator crosses a fixed band. The wind also drives the physical payload.
  const meter = () => {
    const b = current()
    const angle =
      s.since * (b.kind === 'drop' ? 1.05 + b.wind * 0.17 : 1.8 + op.number * 0.014) + (op.seed % 9) * 0.62
    const offset = Math.sin(angle)
    const width = b.kind === 'drop' ? tune.drop : tune.pulse
    return { offset, width, inZone: Math.abs(offset) <= width }
  }
  let cool = 0
  function advance(dt: number, o: Observation, a: Action): Feedback | undefined {
    if (s.outcome !== 'active' || dt <= 0) return
    const b = current()
    s.time += dt
    s.since += dt
    s.left = Math.max(0, s.left - dt)
    s.travel = o.distance
    s.fleet = o.vehicles
    s.dead = o.dead
    s.injured = o.injured
    s.defended += o.stopped
    s.leaks += o.leaks
    cool = Math.max(0, cool - dt)
    if (o.dead >= tune.harm) return lose('civilians')
    if (o.vehicles < minimum) return lose('convoy')
    if (!o.landmark) return lose('landmark')
    if (s.left <= 0) return lose('time')
    const pin = o.pin ?? ''
    if (pin !== s.pin && (b.kind === 'search' || b.kind === 'signal')) {
      s.hold = s.visible = 0
      s.pin = pin
    }
    const clear = o.aligned && o.zoom >= tune.zoom && (!('sensor' in b) || b.sensor === o.sensor)
    s.visible = clear ? s.visible + dt : 0
    if (b.kind === 'choice') {
      if (!a.select) return
      s.assist = a.select === 1 ? 'armour' : 'charge'
      return next()
    }
    if (isMoving(b)) {
      const reached = o.distance >= b.to - 0.00001
      if (reached) s.moving = false
      if (a.command && !reached) {
        s.moving = !s.moving
        if (s.moving) s.launched = true
      }
      if (s.launched) s.hazardTime += dt
      if (b.kind === 'watch' && s.launched) {
        s.signal = clamp(s.signal + dt * (clear ? 2.6 : -1), 0, tune.signal)
        if (s.signal <= 0) return lose('link')
        s.hold = clear ? Math.min(3, s.hold + dt) : Math.max(0, s.hold - dt * 0.55)
      }
      if (s.launched && reached && o.wingClear && (b.kind === 'drive' || s.hold >= 2.5)) return next()
      // A driver can still coast across the checkpoint when the previous leg ends.
      if (!s.launched && reached) s.launched = true
      if (a.command && !reached) return s.moving ? 'go' : 'stop'
      return
    }
    if (b.kind === 'defend') {
      s.hazardTime += dt
      if (s.since >= b.seconds && o.wingClear) return next()
      return
    }
    if (b.kind === 'airlift') {
      if (s.launched) {
        s.hazardTime += dt
        if (!o.liftAlive) return lose('airlift')
        if (o.delivered && o.wingClear) return next()
      } else if (a.press) {
        if (!o.aligned) return 'off'
        s.launched = true
        return 'launch'
      }
      return
    }
    if (b.kind === 'lifeline') {
      const flight = s.lifeline!
      const event = flight.update(dt, a.sea ?? { x: 0, z: 0, release: a.press })
      if (event === 'saved') s.rescued++
      if (event === 'short') s.misses++
      if (flight.state.hold >= 4.1) return next()
      return event
    }
    if (b.kind === 'winch') {
      const w = s.winch!
      w.update(dt, a.steer ?? { x: 0, z: 0, lower: a.hold })
      s.hold = 1 - w.state.height / 12
      if (w.state.planted && w.state.hold >= 0.95) return next()
      return
    }
    if (b.kind === 'inspect' || b.kind === 'search' || b.kind === 'locate' || b.kind === 'signal') {
      s.hold = clamp(s.hold + dt * (clear && a.hold ? 1 : -0.75), 0, tune.scan)
      if (a.press && !clear) return 'off'
      if (s.hold >= tune.scan) {
        if (b.kind === 'inspect' || b.kind === 'locate' || o.correct) return next()
        s.misses++
        s.left = Math.max(0, s.left - 6)
        s.hold = 0
        return 'wrong'
      }
      return
    }
    if (b.kind === 'drop' && s.packageTime > 0) {
      s.packageTime = Math.max(0, s.packageTime - dt)
      if (s.packageTime === 0 && s.launched) return next()
      return
    }
    if (!a.press || cool > 0) return
    if (!o.aligned) return 'off'
    cool = 0.38
    const good = meter().inZone
    if (!good) s.misses++
    if (b.kind === 'drop') {
      s.packageTime = 3.5
      s.launched = good
      return good ? 'drop' : 'miss'
    }
    if (!good) {
      s.left = Math.max(0, s.left - 2)
      return 'miss'
    }
    if (++s.pulses >= b.pulses) return next()
    return 'good'
  }

  function result(shots: number, hits: number) {
    const won = s.outcome === 'won'
    const accuracy = shots ? clamp(hits / shots) : 0
    const completed = won ? op.beats.length : s.index
    const rows = [
      { label: 'Objectives', points: completed * 900 },
      { label: 'Drones stopped', points: s.defended * 240 },
      { label: 'Swimmers secured', points: s.rescued * 360 },
      { label: 'Safe arrivals', points: won ? s.fleet * 360 : 0 },
      { label: 'Time remaining', points: won ? Math.round((s.left / total) * 1800) : 0 },
      { label: 'Missed checks', points: -s.misses * 160 },
      { label: 'Impacts and losses', points: -s.leaks * 280 - (op.count - s.fleet) * 480 },
      { label: 'Civilian harm', points: -s.dead * 1400 - s.injured * 360 },
    ].filter((row) => row.points !== 0 || row.label === 'Objectives')
    const score = Math.max(
      0,
      rows.reduce((n, r) => n + r.points, 0),
    )
    const flawless = s.dead + s.injured + s.misses + s.leaks === 0 && s.fleet === op.count
    const rating = !won
      ? 'F'
      : flawless && s.left > total * 0.12
        ? 'S'
        : !s.dead && s.misses + s.leaks <= 2 && !s.injured
          ? 'A'
          : !s.dead && s.fleet >= minimum
            ? 'B'
            : 'C'
    return {
      won,
      rating,
      score,
      rows,
      accuracy,
      defended: s.defended,
      reason: s.reason ?? '',
      seconds: s.time,
      civilianDead: s.dead,
      civilianHurt: s.injured,
      title: won ? op.name + ' complete' : op.name + ' interrupted',
      summary: s.reason ? failureText(s.reason, op) : op.ending,
    }
  }
  return { state, current, advance, meter, result, total, minimum, tune, call, count: () => plan.length }
}
export type OperationRules = ReturnType<typeof makeRules>
