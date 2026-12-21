import type { Entity, Kind, MissionEvent } from '../model'

/** Simulated clock: seconds since 08:00 UTC on 18 Jun 2026. */
export const T_MIN = 0
export const T_MAX = 21600
export const SPAN = T_MAX - T_MIN
export const BASE_HOUR = 8
export const DAY_LABEL = '18 JUN 2026'

export type Severity = MissionEvent['severity']
export const SEVERITIES: Severity[] = ['critical', 'warning', 'info', 'success']

export const KIND_ORDER: Kind[] = ['vessel', 'aircraft', 'station', 'port', 'organization', 'report', 'zone']

export const clampTime = (t: number): number => Math.min(T_MAX, Math.max(T_MIN, t))

const pad = (n: number): string => (n < 10 ? `0${n}` : String(n))

/** 3720 -> "09:02:00Z" (seconds optional). */
export function formatClock(t: number, seconds = true): string {
  const s = Math.max(0, Math.round(t))
  const h = BASE_HOUR + Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return seconds ? `${pad(h)}:${pad(m)}:${pad(sec)}Z` : `${pad(h)}:${pad(m)}Z`
}

/** Relative offset to the playhead, e.g. "−12m", "+1h 05m", "now". */
export function formatRelative(delta: number): string {
  const a = Math.abs(delta)
  if (a < 30) return 'now'
  const sign = delta < 0 ? '−' : '+'
  if (a < 3600) return `${sign}${Math.round(a / 60)}m`
  const h = Math.floor(a / 3600)
  const m = Math.round((a % 3600) / 60)
  return `${sign}${h}h ${pad(m === 60 ? 59 : m)}m`
}

export interface Tick {
  t: number
  major: boolean
  label: string | null
}

const TICK_STEPS = [60, 120, 300, 600, 900, 1800, 3600, 7200]

/** Axis ticks for a track of `width` px spanning the whole exercise. */
export function buildTicks(width: number): Tick[] {
  const pxPerSec = width / SPAN
  const step = TICK_STEPS.find((s) => s * pxPerSec >= 64) ?? 7200
  const minorCandidates = TICK_STEPS.filter((s) => s < step && step % s === 0 && s * pxPerSec >= 12)
  const minor = minorCandidates.length ? minorCandidates[minorCandidates.length - 1] : step
  const ticks: Tick[] = []
  for (let t = T_MIN; t <= T_MAX; t += minor) {
    const major = t % step === 0
    ticks.push({ t, major, label: major ? formatClock(t, false) : null })
  }
  return ticks
}

/** Index of the first element whose `at` is > t (events must be sorted). */
export function upperBound(sorted: readonly MissionEvent[], t: number): number {
  let lo = 0
  let hi = sorted.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (sorted[mid].at <= t) lo = mid + 1
    else hi = mid
  }
  return lo
}

export function sortEvents(events: readonly MissionEvent[]): MissionEvent[] {
  return [...events].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))
}

export interface Filters {
  query: string
  severities: ReadonlySet<Severity>
  kind: Kind | 'all'
  onlyEntity: string | null
}

export function filterEvents(
  sorted: readonly MissionEvent[],
  byId: ReadonlyMap<string, Entity>,
  f: Filters,
): MissionEvent[] {
  const q = f.query.trim().toLowerCase()
  const terms = q ? q.split(/\s+/) : []
  return sorted.filter((ev) => {
    if (f.severities.size && !f.severities.has(ev.severity)) return false
    if (f.onlyEntity && ev.entityId !== f.onlyEntity) return false
    const ent = byId.get(ev.entityId)
    if (f.kind !== 'all' && ent?.kind !== f.kind) return false
    if (terms.length) {
      const hay = `${ev.title} ${ev.detail} ${ent?.name ?? ''} ${ent?.subtitle ?? ''} ${ev.id}`.toLowerCase()
      for (const term of terms) if (!hay.includes(term)) return false
    }
    return true
  })
}

export interface Lane {
  id: string
  entity: Entity | null
  events: MissionEvent[]
  /** Activity span in seconds, for the faint lane bar. */
  from: number
  to: number
}

export interface LaneGroup {
  kind: Kind | 'unlinked'
  lanes: Lane[]
  events: MissionEvent[]
}

/** Groups filtered events into entity lanes, ordered by kind then first event. */
export function buildGroups(filtered: readonly MissionEvent[], byId: ReadonlyMap<string, Entity>): LaneGroup[] {
  const lanes = new Map<string, Lane>()
  for (const ev of filtered) {
    let lane = lanes.get(ev.entityId)
    if (!lane) {
      const entity = byId.get(ev.entityId) ?? null
      lane = { id: ev.entityId, entity, events: [], from: ev.at, to: ev.at }
      lanes.set(ev.entityId, lane)
    }
    lane.events.push(ev)
    if (ev.at < lane.from) lane.from = ev.at
    if (ev.at > lane.to) lane.to = ev.at
  }
  for (const lane of lanes.values()) {
    const e = lane.entity
    if (e && typeof e.start === 'number' && typeof e.end === 'number' && e.end > e.start) {
      lane.from = Math.min(lane.from, clampTime(e.start))
      lane.to = Math.max(lane.to, clampTime(e.end))
    }
  }
  const groups = new Map<LaneGroup['kind'], LaneGroup>()
  for (const lane of lanes.values()) {
    const kind = lane.entity?.kind ?? 'unlinked'
    let g = groups.get(kind)
    if (!g) {
      g = { kind, lanes: [], events: [] }
      groups.set(kind, g)
    }
    g.lanes.push(lane)
    for (const ev of lane.events) g.events.push(ev)
  }
  const order = (k: LaneGroup['kind']): number => (k === 'unlinked' ? 99 : KIND_ORDER.indexOf(k))
  const out = [...groups.values()].sort((a, b) => order(a.kind) - order(b.kind))
  for (const g of out) {
    g.lanes.sort((a, b) => a.events[0].at - b.events[0].at || a.id.localeCompare(b.id))
    g.events.sort((a, b) => a.at - b.at)
  }
  return out
}

export interface Bin {
  from: number
  counts: Record<Severity, number>
  total: number
}

export function buildBins(filtered: readonly MissionEvent[], size: number): { bins: Bin[]; max: number } {
  const n = Math.ceil(SPAN / size)
  const bins: Bin[] = Array.from({ length: n }, (_, i) => ({
    from: T_MIN + i * size,
    counts: { critical: 0, warning: 0, info: 0, success: 0 },
    total: 0,
  }))
  for (const ev of filtered) {
    const i = Math.min(n - 1, Math.max(0, Math.floor((ev.at - T_MIN) / size)))
    bins[i].counts[ev.severity] += 1
    bins[i].total += 1
  }
  let max = 0
  for (const b of bins) if (b.total > max) max = b.total
  return { bins, max }
}

/**
 * Inline label widths (px) for markers in one lane: each label may run until
 * the next marker. Returns 0 where there is no room.
 */
export function labelRoom(events: readonly MissionEvent[], width: number): number[] {
  const pxPerSec = width / SPAN
  return events.map((ev, i) => {
    const next = i + 1 < events.length ? events[i + 1].at : T_MAX + 3600
    const room = (next - ev.at) * pxPerSec - 22
    const capped = Math.min(room, 220, (T_MAX - ev.at) * pxPerSec - 14)
    return capped >= 48 ? Math.floor(capped) : 0
  })
}

export const pct = (t: number): string => `${(((t - T_MIN) / SPAN) * 100).toFixed(4)}%`
