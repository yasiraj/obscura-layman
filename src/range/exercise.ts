/** A separate game board. Only the three numbered props below exist here.
 * Range events never refer to map, registry, search or imported objects. */
import type { Entity } from '../model'
import { initialTime, clamp } from '../geo'
import { toKnots, metres } from '../imagery/simulation'
import { replayRates, type ReplayRate } from './review'

export const props = [
  {
    code: 'R-01',
    name: 'Beacon',
    type: 'Stationary pontoon',
    length: 66,
    beam: 22,
    tint: '#ef6921',
    speed: 0,
    yaw: 64,
  },
  {
    code: 'R-02',
    name: 'Skipper',
    type: 'Moving catamaran',
    length: 76,
    beam: 18,
    tint: '#ffc045',
    speed: 6,
    yaw: 111,
  },
  {
    code: 'R-03',
    name: 'Drifter',
    type: 'Floating barge',
    length: 89,
    beam: 27,
    tint: '#ea5548',
    speed: 2.2,
    yaw: 28,
  },
] as const
export type PropId = 0 | 1 | 2
export const burstDuration = 1.9
export const displayDuration = 5.6
export const trackTime = 1.35
const replayLead = 2.3
export const trainingPhases = [
  {
    name: 'Find',
    goal: 'Select one of the three range markers.',
    action: 'Find marker',
    done: 'Marker located',
  },
  {
    name: 'Fix',
    goal: 'Check the ID painted on the uncrewed deck.',
    action: 'Confirm marker',
    done: 'Marker confirmed',
  },
  {
    name: 'Track',
    goal: 'Follow the marker through the survey orbit.',
    action: 'Start track',
    done: 'Track complete',
  },
  {
    name: 'Target',
    goal: 'Enable one virtual pulse for this marker.',
    action: 'Arm simulator',
    done: 'Simulator armed',
  },
  { name: 'Engage', goal: 'Fire a simulated pulse from Skylark 04.', action: 'Fire', done: 'Pulse fired' },
  {
    name: 'Assess',
    goal: 'Review the marker response and save the run.',
    action: 'Save assessment',
    done: 'Assessment saved',
  },
] as const
export type LogEntry = { label: string; at: number }
export type Result = { id: string; prop: PropId; elapsed: number; fired: number; log: LogEntry[] }

export function rangeActor(i: PropId): Entity {
  const p = props[i]
  // Same drawing convention as the imagery renderer, with a local origin.
  // The simulator has no geodetic inputs or connection to a mission object.
  const from = initialTime - 900,
    to = initialTime + 43200,
    theta = (p.yaw * Math.PI) / 180
  const point = (seconds: number): [number, number] => [
    1138 + (Math.sin(theta) * seconds * p.speed) / metres,
    884 - (Math.cos(theta) * seconds * p.speed) / metres,
  ]
  return {
    id: p.code,
    name: p.name,
    kind: 'vessel',
    photo: 'rescue',
    subtitle: p.type,
    color: p.tint,
    point: point(0),
    course: p.yaw,
    status: 'Range marker',
    speed: p.speed * toKnots,
    start: from,
    end: to,
    track: p.speed ? [point(-900), point(43200)] : undefined,
    properties: { Length: p.length + ' m', Beam: p.beam + ' m' },
  }
}

export function elapsedString(seconds: number) {
  const s = Math.max(0, seconds)
  const two = (v: number) => String(Math.floor(v)).padStart(2, '0')
  return two(s / 60) + ':' + two(s % 60) + '.' + (Math.floor(s * 10 + 0.00001) % 10)
}
const storageKey = 'asteria.range.v1.results'
const maxResults = 30
const maxElapsed = 1e6 // seconds; far beyond any session, and keeps the replay slider usable
const same = (a: number, b: number) => Math.abs(a - b) < 0.001
const seconds = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= maxElapsed

/** Rebuild one stored run from known fields only. A run whose log contradicts
 * its own shot time cannot be replayed truthfully, so it is dropped. */
function parseResult(value: unknown): Result | null {
  if (!value || typeof value !== 'object') return null
  const v = value as Record<string, unknown>
  const { id, prop, elapsed, fired } = v
  if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id)) return null
  if (prop !== 0 && prop !== 1 && prop !== 2) return null
  if (!seconds(fired) || !seconds(elapsed) || elapsed < fired + burstDuration) return null
  if (!Array.isArray(v.log) || v.log.length > 25) return null
  const log: LogEntry[] = []
  for (const e of v.log) {
    if (!e || typeof e.label !== 'string' || !e.label.trim() || e.label.length > 80) return null
    if (!seconds(e.at) || e.at > elapsed || e.at < (log.at(-1)?.at ?? 0)) return null
    log.push({ label: e.label, at: e.at })
  }
  const once = (label: string, at: number) => {
    const found = log.filter((e) => e.label === label)
    return found.length === 1 && same(found[0].at, at)
  }
  if (!once('Pulse fired', fired) || !once('Marker activated', fired + burstDuration)) return null
  return { id, prop, elapsed, fired, log }
}
export function parseResults(value: unknown): Result[] {
  if (!Array.isArray(value)) return []
  const rows = new Map<string, Result>()
  for (const item of value) {
    const row = parseResult(item)
    // Rows are newest first. A repeated ID keeps only the newest.
    if (row && !rows.has(row.id)) rows.set(row.id, row)
    if (rows.size === maxResults) break
  }
  return [...rows.values()]
}
export function loadResults(): Result[] {
  try {
    return parseResults(JSON.parse(localStorage.getItem(storageKey) ?? '[]'))
  } catch {
    return []
  }
}
export function persistResults(rows: Result[]) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(rows.slice(0, maxResults)))
    return true
  } catch {
    return false
  }
}

export type ExerciseFrame = {
  prop: PropId
  t: number
  phase: number
  fired: number | null
  tracking: number | null
  hit: boolean
  paused: boolean
  inFlight: boolean
  replay: boolean
  /** Replay speed. The live exercise always runs at 1. */
  rate: ReplayRate
  range: [number, number]
  /** The result that was open before a different run was reviewed. */
  origin: { prop: PropId; saved: boolean } | null
  log: LogEntry[]
  done: boolean
  savedId: string | null
}

/** Everything needed to put a finished result back on screen after a review. */
type Held = {
  prop: PropId
  time: number
  phase: number
  frozen: boolean
  fired: number | null
  log: LogEntry[]
  savedId: string | null
}

/** The props use a simple event clock. View changes never re-run actions.
 * An attempt can only be armed after the observation cue completes. */
export class Exercise {
  prop: PropId = 0
  private time = 0
  private stamp = 0
  private frozen = false
  private phase = 0
  private savedId: string | null = null
  private tracking: number | null = null
  private fired: number | null = null
  private log: LogEntry[] = []
  private replaying = false
  private replayStart = 0
  private replayEnd = 0
  private shotStart = 0
  private rate: ReplayRate = 1
  /** Result open when the review began, and the saved run being reviewed (if different). */
  private origin: Held | null = null
  private reviewed: Held | null = null
  constructor(private now = () => performance.now() / 1000) {
    this.stamp = now()
  }
  private add(label: string, at = this.time) {
    this.log = [...this.log, { label, at }]
  }
  tick() {
    const n = this.now()
    if (!this.frozen) this.time += Math.max(0, n - this.stamp) * (this.replaying ? this.rate : 1)
    this.stamp = n
    if (this.replaying) {
      if (this.time >= this.replayEnd) {
        this.time = this.replayEnd
        this.frozen = true
      }
    } else {
      if (this.tracking !== null && this.time >= this.tracking + trackTime) {
        this.add('Track complete', this.tracking + trackTime)
        this.tracking = null
        this.phase = 3
      }
      if (this.fired !== null && this.phase === 4 && this.time >= this.fired + burstDuration) {
        this.add('Marker activated', this.fired + burstDuration)
        this.phase = 5
      }
    }
    return this.snapshot()
  }
  snapshot(): ExerciseFrame {
    const hit = this.fired !== null && this.time >= this.fired + burstDuration
    return {
      prop: this.prop,
      t: this.time,
      phase: this.phase,
      tracking: this.tracking,
      fired: this.fired,
      inFlight: this.fired !== null && this.time >= this.fired && !hit,
      hit,
      paused: this.frozen,
      replay: this.replaying,
      rate: this.replaying ? this.rate : 1,
      origin:
        this.replaying && this.origin && this.reviewed
          ? { prop: this.origin.prop, saved: this.origin.phase === 6 }
          : null,
      range: [this.replayStart, this.replayEnd],
      log: this.log,
      done: this.phase === 6,
      savedId: this.savedId,
    }
  }
  choose(i: PropId) {
    if (![0, 1, 2].includes(i)) return
    this.time = 0
    this.stamp = this.now()
    this.prop = i
    this.phase = 0
    this.log = []
    this.savedId = null
    this.tracking = this.fired = null
    this.frozen = false
    this.replaying = false
    this.replayStart = 0
    this.replayEnd = 0
    this.shotStart = 0
    this.rate = 1
    this.origin = this.reviewed = null
  }
  private hold(): Held {
    return {
      prop: this.prop,
      time: this.time,
      phase: this.phase,
      frozen: this.frozen,
      fired: this.fired,
      log: this.log,
      savedId: this.savedId,
    }
  }
  private restore(v: Held) {
    this.choose(v.prop)
    this.time = v.time
    this.phase = v.phase
    this.frozen = v.frozen
    this.fired = v.fired
    this.log = v.log
    this.savedId = v.savedId
  }
  advance(expected: number): Result | null {
    this.tick()
    if (
      this.replaying ||
      this.phase !== expected ||
      this.phase >= 6 ||
      this.tracking !== null ||
      (this.phase === 4 && this.fired !== null)
    )
      return null
    if (this.phase === 2) {
      this.tracking = this.time
      this.frozen = false
      this.add('Tracking started')
      return null
    }
    if (this.phase === 4) {
      this.fired = this.time
      this.frozen = false
      this.add('Pulse fired')
      return null
    }
    this.add(trainingPhases[this.phase].done)
    this.phase++
    if (this.phase === 6 && this.fired !== null) {
      this.frozen = true
      this.savedId = Date.now().toString(36)
      return { id: this.savedId, elapsed: this.time, prop: this.prop, fired: this.fired, log: this.log.slice() }
    }
    return null
  }
  abort() {
    this.tick()
    if (this.replaying || this.phase === 0 || this.phase >= 5) return false
    this.phase = 0
    this.tracking = null
    this.fired = null
    this.log = [{ label: 'Run aborted · cleared', at: this.time }]
    return true
  }
  toggle() {
    this.tick()
    if (this.phase === 6 && !this.replaying) return
    if (this.replaying && this.time >= this.replayEnd) this.time = this.shotStart
    this.frozen = !this.frozen
  }
  /** Review the open result, or a saved run. Switching runs during a review keeps
   * the first result (which may still be unsaved) as the place to return to. */
  replay(result?: Result) {
    this.tick()
    // A live run has to finish or be aborted before anything else can be reviewed.
    if (!this.replaying && this.phase > 0 && this.phase < 5) return
    const origin = this.replaying ? this.origin : this.phase >= 5 ? this.hold() : null
    const rate = this.rate
    if (result) {
      const saved: Held = { ...result, time: result.elapsed, phase: 6, frozen: true, savedId: result.id }
      this.restore(saved)
      this.reviewed = saved
    }
    if (this.fired === null) return
    this.origin = origin
    this.rate = rate
    this.shotStart = Math.max(0, this.fired - replayLead)
    this.replayStart = Math.min(this.shotStart, this.log[0]?.at ?? Infinity)
    this.replayEnd = Math.max(this.fired + displayDuration, this.log.at(-1)?.at ?? 0)
    this.time = this.shotStart
    this.replaying = true
    this.stamp = this.now()
    this.frozen = false
  }
  setRate(rate: ReplayRate) {
    this.tick()
    if (this.replaying && replayRates.includes(rate)) this.rate = rate
  }
  scrub(t: number) {
    if (!this.replaying || !Number.isFinite(t)) return
    this.time = clamp(t, this.replayStart, this.replayEnd)
    this.frozen = true
    this.stamp = this.now()
  }
  exitReplay() {
    const back = this.origin ?? this.reviewed
    if (this.replaying && back) this.restore(back)
  }
}
