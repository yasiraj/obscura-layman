/** Pure helpers for stepping through a recorded log. Nothing here can change a run. */
import type { LogEntry } from './exercise'

export const replayRates = [1, 0.5, 0.25] as const
export type ReplayRate = (typeof replayRates)[number]

/** Index of the latest event at or before t, or -1 ahead of the first one. */
export function eventIndexAt(log: readonly LogEntry[], t: number) {
  let found = -1
  log.forEach((e, i) => {
    if (e.at <= t) found = i
  })
  return found
}
/** Closest event strictly before (-1) or after (1) t. Simultaneous events count as one stop. */
export function neighbourEvent(log: readonly LogEntry[], t: number, direction: -1 | 1) {
  return direction < 0 ? log.filter((e) => e.at < t).at(-1) : log.find((e) => e.at > t)
}
