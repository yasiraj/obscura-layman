/** What keeps the picture calm: even time steps, a hand and a camera with weight, and shake without noise. */
import type * as T from 'three'

/** Frames arrive unevenly and browsers round their clocks. The mean of the last few keeps motion even and loses no time. */
export function makeClock(count = 6) {
  const list: number[] = []
  return {
    reset: () => void (list.length = 0),
    /** Milliseconds since the last frame in, seconds to simulate out. */
    tick(ms: number) {
      list.push(Math.min(50, Math.max(0, ms)))
      if (list.length > count) list.shift()
      return list.reduce((a, b) => a + b, 0) / list.length / 1000
    },
  }
}

/** Mouse travel is paid out over a few hundredths of a second, so uneven reports do not show. None of it is lost. */
export function makeHand(rate = 30) {
  const left = { x: 0, y: 0 },
    out = { x: 0, y: 0 }
  return {
    reset: () => void (left.x = left.y = out.x = out.y = 0),
    take(x: number, y: number, dt: number) {
      const k = 1 - Math.exp(-dt * rate)
      for (const i of ['x', 'y'] as const) {
        left[i] += i === 'x' ? x : y
        out[i] = Math.abs(left[i]) < 0.05 ? left[i] : left[i] * k
        left[i] -= out[i]
      }
      return out
    },
  }
}

/**
 * Follows a point the way a motor-driven camera does: it starts and stops softly, but does not
 * trail behind something that moves at an even speed. Exact for any frame time.
 */
export function makeFollower(at: T.Vector3) {
  const speed = at.clone().set(0, 0, 0),
    before = at.clone(),
    off = at.clone(),
    drift = at.clone(),
    pull = at.clone()
  let on = false
  return {
    stop: () => void (on = false),
    /** Moves `at` towards the goal. `rate` is how quickly it catches up, per second. */
    update(goal: T.Vector3, dt: number, rate = 9) {
      if (dt <= 0) return
      if (!on) {
        on = true
        before.copy(goal)
        speed.set(0, 0, 0)
      }
      // The goal is taken to move evenly during the frame. Seen from it, this is a critically damped spring.
      drift.subVectors(goal, before).divideScalar(dt)
      off.subVectors(at, before)
      speed.sub(drift)
      pull.copy(speed).addScaledVector(off, rate)
      const fade = Math.exp(-rate * dt)
      at.copy(goal).addScaledVector(off.addScaledVector(pull, dt), fade)
      speed
        .addScaledVector(pull, -rate * dt)
        .multiplyScalar(fade)
        .add(drift)
      before.copy(goal)
    },
  }
}

/** Smooth wandering between -1 and 1, slow enough to look like movement at 30 pictures a second. */
export const sway = (t: number, seed: number) =>
  Math.sin(t * 31 + seed) * 0.5 +
  Math.sin(t * 19.3 + seed * 2.7) * 0.32 +
  Math.sin(t * 43.7 + seed * 5.1) * 0.18

/** Keeps a value that others are fitted to until the wanted one is clearly different, so nothing shimmers. */
export function makeHeld(room = 1.12, slack = 0.66) {
  let held = 0
  return (wanted: number) => {
    if (wanted > held || wanted < held * slack) held = wanted * room
    return held
  }
}
