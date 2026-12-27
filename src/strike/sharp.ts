/**
 * Picks how sharply the scene is drawn. Sharpness is only given up when that really makes the game faster:
 * battery savers hold pages at 30 pictures a second however little there is to draw.
 */
const STEPS = [1, 0.88, 0.77, 0.67, 0.58, 0.5, 0.43]
/** Frames per measurement, and frames skipped after a change. */
const COUNT = 30
const SETTLE = 8
/** A very slow picture is judged sooner: this many frames once they have taken this long in all. */
const FEW = 9
const LONG = 600
const SMOOTH = 20.5
/** Share of late frames that shows as a regular hitch, and how many steps may be given up to lose it. */
const HITCH = 0.09
const GIVE = 2
const median = (list: number[]) => [...list].sort((a, b) => a - b)[list.length >> 1]

export function makePace(first: number) {
  let least = first
  let at = 0
  let times: number[] = []
  let spent = 0
  let settle = SETTLE
  /** A short test at the lowest sharpness: how slow it was before. */
  let before = 0
  /** Frame time that no drop could improve, so something else sets the pace. */
  let held = 0
  /** Frame time the computer reaches with less to draw. */
  let best = 0
  let climbed = false
  let good = 0
  let wait = 1
  let strained = false
  /** Share of late frames when the first step was given up for them, and a share that no step cures. */
  let hitch = 0
  let incurable = 0

  const lowest = () => {
    let i = 0
    while (i + 1 < STEPS.length && STEPS[i + 1] >= least - 1e-6) i++
    return i
  }
  const go = (i: number) => {
    const changed = i !== at
    at = i
    settle = SETTLE
    good = 0
    return changed
  }
  /** The typical frame is in time, but every so often one is late. Slightly fewer pixels make them all fit. */
  const steady = (late: number) => {
    if (late <= HITCH || late < incurable * 1.5) return null
    if (climbed) {
      climbed = false
      wait = Math.min(240, Math.max(8, wait * 2))
      return go(at + 1)
    }
    hitch ||= late
    if (at < Math.min(GIVE, lowest())) return go(at + 1)
    if (at > GIVE || late < hitch * 0.6) return null
    // Something else causes them, so the sharpness comes back.
    incurable = hitch
    hitch = 0
    return go(0)
  }
  const judge = (now: number, late: number) => {
    if (before) {
      const was = before
      before = 0
      if (now > was * 0.88) {
        held = was
        return go(0)
      }
      held = 0
      best = now
      wait = 1
      strained = now > 28
      return false
    }
    if (now > Math.max(SMOOTH, best * 1.15)) {
      if (climbed) {
        climbed = false
        wait = Math.min(240, Math.max(8, wait * 2))
        return go(at + 1)
      }
      if (held && now < held * 1.25) return false
      if (at === lowest()) {
        best = now
        strained = now > 28
        return false
      }
      if (at > 0) return go(at + 1)
      before = now
      return go(lowest())
    }
    const eased = steady(late)
    if (eased !== null) return eased
    climbed = false
    if (at === 0 || ++good < wait) return false
    climbed = true
    return go(at - 1)
  }

  return {
    /** Share of the wanted sharpness, 1 is full. */
    get scale() {
      return STEPS[at]
    },
    /** True when even the lowest sharpness is too slow, so the effects must go too. */
    get strained() {
      return strained
    },
    reset(floor: number) {
      least = floor
      before = held = best = good = at = hitch = incurable = 0
      wait = 1
      settle = SETTLE
      climbed = strained = false
      times = []
      spent = 0
    },
    /** Call with the time since the last frame. True when `scale` changed. */
    frame(ms: number) {
      // Loading and hidden tabs say nothing about the picture.
      if (ms > 400) {
        times = []
        spent = 0
        settle = SETTLE
        return false
      }
      if (settle > 0) {
        settle--
        return false
      }
      times.push(ms)
      spent += ms
      if (times.length < COUNT && (times.length < FEW || spent < LONG)) return false
      const now = median(times)
      const late = times.filter((t) => t > Math.max(25, now * 1.5)).length / times.length
      times = []
      spent = 0
      return judge(now, late)
    },
  }
}
