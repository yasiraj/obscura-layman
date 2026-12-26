import { operations, type Operation } from './briefs'
import type { Difficulty } from '../mission'

const key = 'obscura-layman:meridian:v1'
const grades = ['S', 'A', 'B', 'C']
type Grade = { rating: string; score: number; difficulty: Difficulty }
type RecordBook = { focus: string; best: Record<string, Grade> }
export function logbook(storage?: Pick<Storage, 'getItem' | 'setItem'>) {
  const data: RecordBook = { focus: operations[0].id, best: {} }
  try {
    const saved = JSON.parse((storage ?? localStorage).getItem(key) ?? '{}')
    if (operations.some((o) => o.id === saved?.focus)) data.focus = saved.focus
    for (const op of operations) {
      const v = saved?.best?.[op.id]
      if (
        v &&
        grades.includes(v.rating) &&
        Number.isSafeInteger(v.score) &&
        v.score >= 0 &&
        ['easy', 'normal', 'hard'].includes(v.difficulty)
      )
        data.best[op.id] = { rating: v.rating, score: v.score, difficulty: v.difficulty }
    }
  } catch {
    /* Private windows keep a session log in memory. */
  }
  function select(id: string) {
    if (!operations.some((o) => o.id === id)) return
    data.focus = id
    try {
      ;(storage ?? localStorage).setItem(key, JSON.stringify(data))
    } catch {
      /* In-memory progress stays current. */
    }
  }
  function complete(op: Operation, g: Grade) {
    if (!grades.includes(g.rating) || !Number.isFinite(g.score)) return
    const prev = data.best[op.id]
    const rank = (r: Grade) => grades.indexOf(r.rating)
    if (!prev || rank(g) < rank(prev) || (rank(g) === rank(prev) && g.score >= prev.score)) data.best[op.id] = g
    const next = operations[op.number] ?? operations.find((t) => !data.best[t.id])
    select(next?.id ?? op.id)
    return next
  }
  return { data, select, complete }
}
export const campaignBook = logbook()
