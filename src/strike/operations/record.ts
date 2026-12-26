/** The sortie record is local to the result screen. It contains coordinates, never video frames. */
import type { Target } from '../contract'
import type { Point } from '../metro/atlas'
import type { Operation } from './briefs'
import type { Convoy } from './convoy'
import type { Defence } from './defence'
import type { Field } from './field'
import type { Gimbal } from './gimbal'
import { beatName, type Failure, type Feedback, type OperationRules } from './rules'

export type TrackKind = 'camera' | 'convoy' | 'rescue' | 'raider' | 'site'
export type Track = Point & { id: string; kind: TrackKind }
export type Sample = { t: number; points: Track[]; step: number; fleet: number; defended: number; zoom: number }
export type Mark = Point & { t: number; title: string; tone: 'note' | 'good' | 'bad' }
export type RecordData = {
  city: string
  extent: number
  count: number
  steps: string[]
  frames: Sample[]
  events: Mark[]
}
export type FlightReplay = RecordData & { chart: HTMLCanvasElement }

/** Interpolate only matching identities. A new contact must not slide in from the previous one. */
export function sample(data: RecordData, time: number): Sample {
  const list = data.frames
  let i = 0,
    end = list.length
  while (i + 1 < end) {
    const mid = (i + end) >> 1
    if (list[mid].t <= time) i = mid
    else end = mid
  }
  const a = list[i],
    b = list[i + 1]
  if (!b || time <= a.t) return a
  const k = (time - a.t) / (b.t - a.t)
  return {
    ...a,
    t: time,
    zoom: a.zoom + (b.zoom - a.zoom) * k,
    points: a.points.map((p) => {
      const q = b.points.find((t) => p.id === t.id)
      return !q ? p : { ...p, x: p.x + (q.x - p.x) * k, z: p.z + (q.z - p.z) * k }
    }),
  }
}
export function makeRecord(
  op: Operation,
  run: OperationRules,
  convoy: Convoy,
  field: Field,
  cam: Gimbal,
  defence: Defence,
) {
  const { state: s } = run
  const frames: Sample[] = [],
    events: Mark[] = []
  const data: RecordData = {
    city: op.city.name,
    extent: op.city.extent,
    count: op.count,
    frames,
    events,
    steps: op.beats.map((b) => ('label' in b ? b.label : beatName(b))),
  }
  let index = 0,
    damage = 0,
    clock = 0,
    lastNote = -2
  let dirty = false
  const event = (title: string, at: Point, tone: Mark['tone'] = 'note') => {
    dirty = true
    events.push({ t: s.time, x: at.x, z: at.z, title, tone })
  }
  const snapshot = () => {
    const points: Track[] = [{ id: 'camera', kind: 'camera', x: cam.aim.x, z: cam.aim.z }]
    const add = (t: Target, kind: TrackKind) => {
      if (t.hp > 0) points.push({ kind, id: t.id, x: t.position.x, z: t.position.z })
    }
    for (const u of convoy.units) add(u.target, 'convoy')
    for (const r of defence.active()) add(r.u.target, 'raider')
    if (field.lift) add(field.lift.target, 'rescue')
    if (field.carrier) add(field.carrier.target, 'rescue')
    if (field.water) {
      add(field.water.boat.target, 'rescue')
      for (const p of field.water.people) add(p.target, 'site')
    }
    for (const p of field.pins) add(p.target, 'site')
    const entry = { t: s.time, points, step: s.index, fleet: s.fleet, defended: s.defended, zoom: cam.zoom }
    if (frames.at(-1)?.t === entry.t) frames.pop()
    frames.push(entry)
    clock = s.time + 0.24
    dirty = false
  }
  function contact(t: Target, reason: 'jam' | 'hit' | 'lost', victim: Target) {
    if (reason === 'lost') event(victim.name + (victim.hp > 0 ? ' damaged' : ' lost'), victim.position, 'bad')
    else event(t.name + (reason === 'jam' ? ' jammed' : ' intercepted'), t.position, 'good')
  }
  function start() {
    event('On station', cam.aim)
    snapshot()
  }
  function log(what: Feedback | undefined) {
    const lead = field.lead()?.position
    const b = op.beats[index]
    const here = field.pins.length ? field.focus().position : (lead ?? cam.aim)
    if (s.dead + s.injured > damage) {
      event('Civilian harm reported', cam.aim, 'bad')
      damage = s.dead + s.injured
    }
    if (what === 'next') {
      const caption =
        b.kind === 'lifeline'
          ? 'All swimmers secured'
          : b.kind === 'winch' || b.kind === 'drop' || b.kind === 'airlift'
            ? b.label + ' delivered'
            : b.kind === 'choice'
              ? s.assist === 'charge'
                ? 'Fast recharge selected'
                : 'Armour fitted'
              : b.kind === 'link'
                ? b.label + ' restored'
                : 'label' in b
                  ? b.label + ' confirmed'
                  : beatName(b) + ' complete'
      event(caption, here, 'good')
      index = s.index
    } else if (what === 'released') event('Float released', cam.aim)
    else if (what === 'saved')
      event(
        'Float reached swimmer ' + ((s.lifeline?.state.pack.hit ?? 0) + 1),
        field.water?.at ?? cam.aim,
        'good',
      )
    else if (what === 'short') event('Float out of reach', field.water?.at ?? cam.aim, 'bad')
    else if (what === 'launch') event('Rescue flight launched', lead ?? cam.aim)
    else if (what === 'wrong') event(b.kind === 'signal' ? 'Wrong light' : 'Wrong beacon', cam.aim, 'bad')
    else if (what === 'miss') event(b.kind === 'drop' ? 'Drop off target' : 'Missed pulse', cam.aim, 'bad')
    else if ((what === 'go' || what === 'stop') && s.time - lastNote >= 1) {
      event(what === 'go' ? 'Convoy moving' : 'Convoy halted', lead ?? cam.aim)
      lastNote = s.time
    }
    if (s.outcome === 'lost') {
      const reasons: Record<Failure, string> = {
        civilians: 'Civilian limit reached',
        convoy: 'Convoy lost',
        time: 'Out of time',
        landmark: 'Landmark lost',
        link: 'Signal lost',
        airlift: 'Rescue drone lost',
      }
      event(s.reason ? reasons[s.reason] : 'Flight interrupted', cam.aim, 'bad')
    }
    if (dirty || s.time >= clock || s.outcome !== 'active') snapshot()
  }
  return { data, start, log, contact, snapshot }
}
