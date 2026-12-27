/** Best ratings for False Passage, and the mission the menu opens on. */
import type { Difficulty } from '../mission'
import { raids, type Raid } from './campaign'

const key = 'obscura-layman:passage:v1'
const grades = ['S', 'A', 'B', 'C']
export type Grade = { rating: string; score: number; difficulty: Difficulty }
export function raidLog(storage?: Pick<Storage, 'getItem' | 'setItem'>) {
  const data = { focus: raids[0].id as string, best: {} as Record<string, Grade> }
  const known = (id: string) => raids.some((r) => r.id === id)
  const fair = (g: Grade) =>
    !!g &&
    grades.includes(g.rating) &&
    Number.isSafeInteger(g.score) &&
    g.score >= 0 &&
    ['easy', 'normal', 'hard'].includes(g.difficulty)
  try {
    const kept = JSON.parse((storage ?? localStorage).getItem(key) ?? '{}')
    if (known(kept?.focus)) data.focus = kept.focus
    for (const id of Object.keys(kept?.best ?? {}))
      if (known(id) && fair(kept.best[id])) {
        const { rating, score, difficulty } = kept.best[id]
        data.best[id] = { rating, score, difficulty }
      }
  } catch {
    // Private windows may refuse storage; progress then lasts for the visit.
  }
  const save = () => {
    try {
      ;(storage ?? localStorage).setItem(key, JSON.stringify(data))
    } catch {
      // As above.
    }
  }
  return {
    data,
    select(id: string) {
      if (!known(id)) return
      data.focus = id
      save()
    },
    /** Keeps the better result and moves the menu on. Returns the mission that follows. */
    complete(raid: Raid, grade: Grade): Raid | undefined {
      if (!known(raid.id) || !fair(grade)) return
      const old = data.best[raid.id]
      const rank = (g: Grade) => grades.indexOf(g.rating)
      if (!old || rank(grade) < rank(old) || (rank(grade) === rank(old) && grade.score > old.score))
        data.best[raid.id] = grade
      const next = raids[raids.indexOf(raid) + 1]
      data.focus = next?.id ?? raid.id
      save()
      return next
    },
  }
}
export const passage = raidLog()
