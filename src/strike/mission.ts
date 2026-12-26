/** The three operations: rules, objectives and scoring. No rendering, no timers of its own. */
import type { Kind } from './contract.ts'
import { stories, type Moment, type Story } from './stories.ts'
import { clamp } from './util.ts'

export type Difficulty = 'easy' | 'normal' | 'hard'
export const tuning = {
  easy: { hold: 0.65, runners: 1.5, raiders: 3, detect: 0.55, enemy: 0.55, harm: 9, strict: false, samGap: 17 },
  normal: { hold: 1, runners: 1, raiders: 5, detect: 1, enemy: 1, harm: 6, strict: true, samGap: 12 },
  hard: { hold: 1.35, runners: 0.8, raiders: 7, detect: 1.5, enemy: 1.45, harm: 4, strict: true, samGap: 7 },
} as const
export type Stage =
  | 'arrive'
  | 'evidence'
  | 'identify'
  | 'clear'
  | 'strike'
  | 'runners'
  | 'raiders'
  | 'assess'
  | 'launch'
  | 'ingress'
  | 'reactor'
  | 'intercept'
  | 'egress'
  | 'won'
  | 'lost'
export type Evidence = 'courier' | 'call' | 'crates'
export const chain = ['Find', 'Fix', 'Track', 'Target', 'Engage', 'Assess'] as const
/** What the drone camera is currently holding steady, in seconds of game time. */
export type Sense = {
  watching: 'square' | 'courier' | 'lookout' | 'loaders' | 'workshop' | null
  sensor: 'colour' | 'infrared' | 'night'
  /** Civilians inside the danger circle at the workshop */
  risk: number
  /** 0 hidden .. 1 fully exposed to radar this frame */
  exposure: number
  /** Distance to the reactor and to the way home, metres */
  toSite: number
  toHome: number
}
export type Order =
  | 'startCourier'
  | 'cordon'
  | 'weaponsFree'
  | 'flee'
  | 'raiders'
  | 'handover'
  | 'sam'
  | 'interceptors'
  | 'homeward'
  | 'won'
  | 'lost'
export type Loss = { id: string; kind: Kind; side: 'civilian' | 'friendly' | 'network' | 'rival' }
/** Below this exposure the radars lose the aircraft. A running jammer stays under it. */
export const unseen = 0.15
export const reactorGoals = ['dome', 'turbine', 'switchyard'] as const

export function makeMission(
  difficulty: Difficulty,
  start: 'drone' | 'jet' = 'drone',
  free = false,
  story: Story = stories.harbour,
  /** Meridian supplies its own objectives and radio script, but shares the casualty ledger. */
  meridian = false,
) {
  const rule = tuning[difficulty]
  const held: Record<Evidence, number> = { courier: 0, call: 0, crates: 0 }
  const need: Record<Evidence, number> = { courier: 12 * rule.hold, call: 8 * rule.hold, crates: 6 * rule.hold }
  const found = new Set<Evidence>()
  const down = new Set<string>()
  const orders: Order[] = []
  const lines: string[] = []
  const s = {
    stage: (start === 'drone' ? 'arrive' : 'launch') as Stage,
    time: 0,
    since: 0,
    hold: 0,
    step: 0,
    civilianDead: 0,
    civilianHurt: 0,
    friendlyLost: 0,
    shots: 0,
    hits: 0,
    leaked: 0,
    escaped: 0,
    raiders: 0,
    raidersDown: 0,
    fighters: 0,
    defences: 0,
    detection: 0,
    samClock: 3,
    hull: 1,
    reason: '' as '' | 'civilians' | 'crash' | 'shotDown' | 'base',
    runnerClock: 0,
    warned: false,
    cordon: false,
    /** The ship that was searched for has been recognised */
    revealed: !story.search,
  }
  let scolded = -100
  const say = (id: string) => void lines.push(story.lines[id as Moment] ?? id)
  const goals = story.goals.map((g) => g.id)
  function enter(stage: Stage) {
    s.stage = stage
    s.since = 0
    s.hold = 0
    if (stage === 'evidence') (orders.push('startCourier'), say('evidenceBrief'))
    if (stage === 'identify') ((s.step = 2), say('identify'))
    if (stage === 'clear') ((s.step = 3), say('identified'))
    if (stage === 'strike') ((s.step = 4), orders.push('weaponsFree'), say('weaponsFree'))
    if (stage === 'runners') ((s.runnerClock = 95 * rule.runners), orders.push('flee'), say('runners'))
    if (stage === 'raiders') ((s.raiders = rule.raiders), orders.push('raiders'), say('raiders'))
    if (stage === 'assess') ((s.step = 5), say('assess'))
    // After the drone's half, the jet says this itself once the handover has been spoken.
    if (stage === 'launch') ((s.step = 0), start === 'jet' && say('jetBrief'))
    if (stage === 'ingress') ((s.step = 1), say('stayLow'))
    if (stage === 'reactor') ((s.step = 3), say('reactorInSight'))
    if (stage === 'intercept') ((s.step = 4), orders.push('interceptors'), say('interceptors'))
    if (stage === 'egress') ((s.step = 5), orders.push('homeward'), say('homeward'))
    if (stage === 'won') (orders.push('won'), say(result().rating === 'C' ? 'winRough' : 'win'))
    if (stage === 'lost') (orders.push('lost'), say(s.reason === 'civilians' ? 'loseCivilians' : 'lose'))
  }
  const lose = (reason: typeof s.reason) => {
    if (s.stage === 'won' || s.stage === 'lost') return
    s.reason = reason
    enter('lost')
  }
  const drone = () =>
    ['arrive', 'evidence', 'identify', 'clear', 'strike', 'runners', 'raiders', 'assess'].includes(s.stage)
  /** Weapons stay safe until the target has been identified. */
  const safe = () => !free && (s.stage === 'arrive' || s.stage === 'evidence' || s.stage === 'identify')
  const over = () => s.stage === 'won' || s.stage === 'lost'
  const runnersDone = () => (down.has('truck') || s.escaped & 1) && (down.has('skiff') || s.escaped & 2)

  function advance(dt: number, sense: Sense) {
    if (over()) return
    s.time += dt
    s.since += dt
    if (s.stage === 'arrive') {
      s.hold = sense.watching === 'square' ? s.hold + dt : Math.max(0, s.hold - dt)
      if (s.hold > 2.2 * rule.hold) enter('evidence')
    } else if (s.stage === 'evidence') {
      s.step = found.size ? 1 : 0
      const seen: Evidence | null =
        sense.watching === 'courier'
          ? 'courier'
          : sense.watching === 'lookout'
            ? 'call'
            : sense.watching === 'loaders' && sense.sensor === 'infrared'
              ? 'crates'
              : null
      if (seen && !found.has(seen)) {
        held[seen] += dt
        if (held[seen] >= need[seen]) {
          found.add(seen)
          say(seen + 'Found')
          if (found.size === 3) enter('identify')
        }
      }
      // Evidence fades slowly when the camera wanders off.
      for (const k of Object.keys(held) as Evidence[])
        if (k !== seen && !found.has(k)) held[k] = Math.max(0, held[k] - dt * 0.12)
    } else if (s.stage === 'clear') {
      if (sense.risk === 0 && s.since > 3) enter('strike')
      else if (sense.risk > 0 && s.since > 5 && !s.warned) ((s.warned = true), say('civiliansClose'))
    } else if (s.stage === 'runners') {
      s.runnerClock -= dt
      if (s.runnerClock <= 0) {
        if (!down.has('truck')) s.escaped |= 1
        if (!down.has('skiff')) s.escaped |= 2
        say('runnerEscaped')
      }
      if (runnersDone() && s.since > 1.5) enter('raiders')
    } else if (s.stage === 'raiders') {
      if (s.raidersDown + s.leaked >= s.raiders) enter('assess')
    } else if (s.stage === 'assess') {
      s.hold = sense.watching === 'workshop' ? s.hold + dt : s.hold
      if (s.hold > 3.5) (orders.push('handover'), enter('launch'))
    } else if (s.stage === 'launch') {
      if (s.since > 6) enter('ingress')
    } else if (s.stage === 'ingress') {
      if (sense.toSite < 5200) enter('reactor')
    } else if (s.stage === 'egress') {
      if (sense.toHome < 1200) enter('won')
    }
    if (!drone() && !over() && s.stage !== 'launch') {
      const before = s.detection
      const cover = down.has('radar-0') && down.has('radar-1') ? 0 : 1
      s.detection = clamp(
        s.detection +
          (sense.exposure * cover * 0.17 * rule.detect - (sense.exposure * cover < unseen ? 0.12 : 0)) * dt,
      )
      if (before < 0.5 && s.detection >= 0.5) say('radarWarning')
      // Only on Hard do the launchers keep firing at a jet that is going home.
      if (s.detection > 0.62 && (s.stage !== 'egress' || difficulty === 'hard')) {
        s.samClock -= dt
        if (s.samClock <= 0) ((s.samClock = rule.samGap), orders.push('sam'))
      }
    }
  }
  /** The player presses Identify while the camera rests on something. */
  function identify(watching: Sense['watching']) {
    if (s.stage !== 'identify') return false
    if (watching !== 'workshop') return (say('identifyWrong'), false)
    enter('clear')
    return true
  }
  /** Ask the harbour patrol to move people back. */
  function cordon() {
    if (s.cordon || (s.stage !== 'clear' && s.stage !== 'strike')) return false
    s.cordon = true
    orders.push('cordon')
    say('cordon')
    return true
  }
  function destroyed(t: Loss) {
    if (down.has(t.id) || over()) return
    down.add(t.id)
    if (t.side === 'friendly') s.friendlyLost++
    if (meridian) return
    if (
      t.id === 'workshop' &&
      !free &&
      (s.stage === 'arrive' ||
        s.stage === 'strike' ||
        s.stage === 'clear' ||
        s.stage === 'identify' ||
        s.stage === 'evidence')
    ) {
      if (s.stage !== 'strike') say('firedEarly')
      enter('runners')
    }
    if ((t.id === 'truck' || t.id === 'skiff') && s.stage === 'runners') say(t.id + 'Down')
    if (t.id.startsWith('raider')) s.raidersDown++
    if (/^(radar|launcher|gun|corvette|convoy)-/.test(t.id)) {
      s.defences++
      if (t.id.startsWith('radar')) say('radarDown')
      if (t.id.startsWith('corvette')) say('corvetteDown')
    }
    if (t.id.startsWith('interceptor')) {
      s.fighters++
      say('interceptorDown')
      if (s.fighters >= 2 && s.stage === 'intercept') enter('egress')
    }
    if (goals.includes(t.id)) {
      say(t.id + 'Down')
      if (goals.every((g) => down.has(g)) && (s.stage === 'reactor' || s.stage === 'ingress'))
        enter('intercept')
    }
  }
  /** The jet has passed close enough to see what a ship carries. */
  function inspected(armed: boolean) {
    if (over() || s.revealed) return
    s.revealed = armed
    say(armed ? 'cargoFound' : 'cargoClean')
  }
  function leak() {
    if (over()) return
    s.leaked++
    say('baseHit')
  }
  function harm(killed: number, hurt: number) {
    if (over() || killed + hurt === 0) return
    s.civilianDead += killed
    s.civilianHurt += hurt
    if (meridian) return
    // Free play has no orders to break: it goes on, with a word from Overwatch now and then.
    if (free) {
      if (s.time - scolded > 45) ((scolded = s.time), say('civilianHarm'))
      return
    }
    if (rule.strict || s.civilianDead > rule.harm) {
      if (s.civilianDead >= rule.harm) return lose('civilians')
    }
    say('civilianHarm')
  }
  const objectives = () => {
    const o = (text: string, done: boolean, progress = 0) => ({ text, done, progress })
    switch (s.stage) {
      case 'arrive':
        return [o('Move the camera to the harbour square', false, s.hold / (2.2 * rule.hold))]
      case 'evidence':
        return [
          o('Follow the courier in the green vest', found.has('courier'), held.courier / need.courier),
          o('Listen in on the lookout’s phone call', found.has('call'), held.call / need.call),
          o('Watch the crates in infrared', found.has('crates'), held.crates / need.crates),
        ]
      case 'identify':
        return [o('Aim at the boat workshop and confirm its identity', false)]
      case 'clear':
        return [o('Wait for civilians to leave, or call the harbour patrol', false)]
      case 'strike':
        return [o('Destroy the workshop', false)]
      case 'runners':
        return [o('Stop the truck', down.has('truck')), o('Stop the skiff', down.has('skiff'))]
      case 'raiders':
        return [
          o(
            `Protect the base from attack drones (${s.raidersDown}/${s.raiders})`,
            false,
            s.raidersDown / s.raiders,
          ),
        ]
      case 'assess':
        return [o('Inspect the workshop damage', false, s.hold / 3.5)]
      case 'launch':
        return [o('Check the sight in the back seat', false)]
      case 'ingress':
        return [
          o(`Monitor the approach to ${story.jet.place}`, false),
          ...(s.revealed ? [] : [o(story.search!.text, false)]),
          o('Optional: destroy both radars', down.has('radar-0') && down.has('radar-1')),
        ]
      case 'reactor':
        return story.goals.map((g) =>
          g.id === story.search?.goal && !s.revealed ? o(story.search.text, false) : o(g.text, down.has(g.id)),
        )
      case 'intercept':
        return [o(`Defeat the interceptors (${s.fighters}/2)`, false, s.fighters / 2)]
      case 'egress':
        return [o('Cover the pilot on the way home', false)]
      default:
        return []
    }
  }
  function result() {
    const accuracy = s.shots ? clamp(s.hits / s.shots) : 0
    const rows = [
      { label: 'Evidence', points: found.size * 500 },
      {
        label: 'Network stopped',
        points:
          (down.has('workshop') ? 1500 : 0) + (down.has('truck') ? 700 : 0) + (down.has('skiff') ? 700 : 0),
      },
      { label: 'Base defence', points: s.raidersDown * 250 - s.leaked * 300 },
      {
        label: story.id === 'harbour' ? 'Reactor site' : 'Main targets',
        points: goals.filter((g) => down.has(g)).length * 1200 + s.defences * 200,
      },
      { label: 'Air combat', points: s.fighters * 900 },
      { label: 'Accuracy', points: Math.round(accuracy * 1000) },
      { label: 'Civilian harm', points: -(s.civilianDead * 900 + s.civilianHurt * 250) },
      { label: 'Friendly losses', points: -s.friendlyLost * 600 },
    ]
    // A strike flown on its own is judged without the drone's half.
    if (start === 'jet') rows.splice(0, 3)
    const score = Math.max(
      0,
      rows.reduce((a, r) => a + r.points, 0),
    )
    const best = start === 'jet' ? 7200 : 13200
    const f = score / best
    const clean = s.civilianDead === 0
    const rating =
      s.stage === 'lost'
        ? 'F'
        : f > 0.85 && clean
          ? 'S'
          : f > 0.68 && s.civilianDead < 2
            ? 'A'
            : f > 0.45
              ? 'B'
              : 'C'
    return {
      rows,
      score,
      rating,
      accuracy,
      won: s.stage === 'won',
      reason: s.reason,
      civilianDead: s.civilianDead,
      civilianHurt: s.civilianHurt,
      seconds: s.time,
    }
  }
  if (start === 'jet') enter('launch')
  else if (!free && !meridian) say('arrive')
  return {
    full: start === 'drone',
    safe,
    state: s,
    held,
    need,
    found,
    down,
    advance,
    identify,
    cordon,
    destroyed,
    leak,
    harm,
    lose,
    inspected,
    story,
    objectives,
    result,
    drone,
    over,
    /** Things for the game to do since the last call. */
    take: () => ({ orders: orders.splice(0), lines: lines.splice(0) }),
  }
}
export type Mission = ReturnType<typeof makeMission>
