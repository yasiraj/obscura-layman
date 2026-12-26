import { operations, type Operation } from './briefs'
import { dispatches, readShift, isDaily } from './dispatch'
import type { Difficulty } from '../mission'

const meridian = 'obscura-layman:meridian:v1'
const grades = ['S', 'A', 'B', 'C']
type Grade = { rating: string; score: number; difficulty: Difficulty }
type RecordBook = { focus: string; best: Record<string, Grade> }
export function logbook(storage?: Pick<Storage, 'getItem' | 'setItem'>, dispatch = false) {
  const list = dispatch ? dispatches : operations
  const key = dispatch ? 'obscura-layman:dispatch:v1' : meridian
  const data: RecordBook = { focus: list[0].id, best: {} }
  const caseId = (id: string) => list.some((o) => o.id === id)
  const valid = (id: string) => caseId(id) || (dispatch && (isDaily(id) || !!readShift(id)))
  try {
    const saved = JSON.parse((storage ?? localStorage).getItem(key) ?? '{}')
    if (caseId(saved?.focus)) data.focus = saved.focus
    for (const id of Object.keys(saved?.best ?? {})) {
      if (!valid(id)) continue
      const v = saved.best[id]
      if (
        v &&
        grades.includes(v.rating) &&
        Number.isSafeInteger(v.score) &&
        v.score >= 0 &&
        ['easy', 'normal', 'hard'].includes(v.difficulty)
      )
        data.best[id] = { rating: v.rating, score: v.score, difficulty: v.difficulty }
    }
  } catch {
    /* Private windows keep a session log in memory. */
  }
  function select(id: string) {
    if (!caseId(id)) return
    data.focus = id
    try {
      ;(storage ?? localStorage).setItem(key, JSON.stringify(data))
    } catch {
      /* In-memory progress stays current. */
    }
  }
  function complete(op: Operation, g: Grade) {
    if (!valid(op.id) || !grades.includes(g.rating) || !Number.isSafeInteger(g.score) || g.score < 0) return
    const prev = data.best[op.id]
    const rank = (r: Grade) => grades.indexOf(r.rating)
    if (!prev || rank(g) < rank(prev) || (rank(g) === rank(prev) && g.score >= prev.score)) data.best[op.id] = g
    // A day's challenge and custom runs have their own best score. They never move story progress.
    if (!caseId(op.id)) {
      const extras = Object.keys(data.best).filter((id) => !caseId(id))
      for (const id of extras.slice(0, Math.max(0, extras.length - 64))) delete data.best[id]
      select(data.focus)
      return
    }
    const next = list[op.number] ?? list.find((t) => !data.best[t.id])
    select(next?.id ?? op.id)
    return next
  }
  return { data, select, complete }
}
export const campaignBook = logbook()
export const dispatchBook = logbook(undefined, true)
export const bookFor = (mode: string) => (mode === 'dispatch' ? dispatchBook : campaignBook)
