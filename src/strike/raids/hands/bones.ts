/** The glove skeleton, written once for the right hand. The left hand is its mirror. */
import * as T from 'three'
import type { Field } from './mold'

/** Curl in radians at the three joints, plus sideways spread at the first. */
export type Digit = [spread: number, a: number, b: number, c: number]
/** Thumb root turn (flex, sweep, roll), then its two joints. */
export type Thumb = [flex: number, sweep: number, roll: number, a: number, b: number]
export type Grip = { thumb: Thumb; fingers: [Digit, Digit, Digit, Digit] }

export const digits = [
  { root: [-0.031, 0.002, -0.09], bone: [0.045, 0.027, 0.02], r: [0.0122, 0.0108, 0.0099, 0.0084], fan: 0.13 },
  {
    root: [-0.0085, 0.005, -0.0945],
    bone: [0.05, 0.031, 0.021],
    r: [0.0124, 0.0111, 0.0101, 0.0086],
    fan: 0.03,
  },
  {
    root: [0.0135, 0.0035, -0.0895],
    bone: [0.046, 0.029, 0.021],
    r: [0.0119, 0.0106, 0.0097, 0.0083],
    fan: -0.08,
  },
  {
    root: [0.0335, -0.001, -0.08],
    bone: [0.036, 0.022, 0.018],
    r: [0.0108, 0.0096, 0.0088, 0.0076],
    fan: -0.21,
  },
] as const
export const thumb = {
  root: [-0.02, -0.009, -0.024],
  bone: [0.044, 0.034, 0.023],
  r: [0.0172, 0.0137, 0.0121, 0.0098],
} as const
export const rest: Grip = {
  thumb: [0, 0, 0, 0.2, 0.3],
  fingers: [
    [0, 0.42, 0.52, 0.3],
    [0, 0.42, 0.52, 0.3],
    [0, 0.42, 0.52, 0.3],
    [0, 0.42, 0.52, 0.3],
  ],
}
/** Thumb frame: -z along the bone, +y the back of the thumb. */
const thumbFrame = (() => {
  const z = new T.Vector3(0.66, 0.24, 0.71).normalize(),
    y = new T.Vector3(-0.75, 0.62, 0.35)
  y.addScaledVector(z, -y.dot(z)).normalize()
  return new T.Quaternion().setFromRotationMatrix(
    new T.Matrix4().makeBasis(new T.Vector3().crossVectors(y, z), y, z),
  )
})()
const e = new T.Euler(),
  q = new T.Quaternion()
/** Bone order: 0 forearm, 1 palm, 2-4 thumb, then three per finger. */
export const bones = 17
/** Writes the local turn of every finger bone (indices 2..16). */
export function bend(grip: Grip, out: T.Quaternion[]) {
  const t = grip.thumb
  out[2].copy(thumbFrame).multiply(q.setFromEuler(e.set(-t[0], t[1], t[2], 'YXZ')))
  out[3].setFromEuler(e.set(-t[3], 0, 0))
  out[4].setFromEuler(e.set(-t[4], 0, 0))
  grip.fingers.forEach((d, f) => {
    out[5 + f * 3].setFromEuler(e.set(-d[1], digits[f].fan + d[0], 0, 'YXZ'))
    out[6 + f * 3].setFromEuler(e.set(-d[2], 0, 0))
    out[7 + f * 3].setFromEuler(e.set(-d[3], 0, 0))
  })
  return out
}
export const turns = () => Array.from({ length: bones }, () => new T.Quaternion())
/** Where bone `i` starts, in its parent. */
export const offset = (i: number): readonly [number, number, number] => {
  if (i < 2) return [0, 0, 0]
  const chain = i < 5 ? thumb : digits[((i - 5) / 3) | 0],
    k = (i - 2) % 3
  return k ? [0, 0, -chain.bone[k - 1]] : (chain.root as readonly [number, number, number])
}
/** Matrices of every bone in palm space. */
export function pose(grip: Grip) {
  const turn = bend(grip, turns()),
    out = Array.from({ length: bones }, () => new T.Matrix4()),
    one = new T.Vector3(1, 1, 1)
  for (let i = 2; i < bones; i++) {
    out[i].compose(new T.Vector3(...offset(i)), turn[i], one)
    if ((i - 2) % 3) out[i].premultiply(out[i - 1])
  }
  return out
}

/** Closes the fingers onto a solid until they touch it, the way a hand does: base joint first, tip last. */
export function close(hold: T.Matrix4, left: boolean, solid: Field, open: Grip, free: number[] = []): Grip {
  const grip: Grip = { thumb: [...open.thumb], fingers: open.fingers.map((f) => [...f]) as Grip['fingers'] },
    p = new T.Vector3()
  const depth = (f: number, joint: number) => {
    const m = pose(grip)
    let least = 1e9
    for (let j = joint; j < 3; j++)
      for (let k = 1; k <= 4; k++) {
        const t = k / 4,
          c = f < 0 ? thumb : digits[f],
          r = c.r[j] + (c.r[j + 1] - c.r[j]) * t
        p.set(0, 0, -c.bone[j] * t).applyMatrix4(m[(f < 0 ? 2 : 5 + f * 3) + j])
        if (left) p.x *= -1
        least = Math.min(least, solid(p.applyMatrix4(hold)) - r * 0.93)
      }
    return least
  }
  const limit = [1.45, 1.75, 1.15],
    pace = [0.05, 0.06, 0.042]
  for (let f = 0; f < 4; f++) {
    const d = grip.fingers[f]
    if (free.includes(f)) {
      // Laid straight along the side of the shell.
      for (let a = -0.7; a < 0.9; a += 0.04) {
        const old = [...d]
        d.splice(1, 3, a, 0.14, 0.12)
        if (depth(f, 0) < 0) {
          if (a > -0.7) d.splice(1, 3, ...old.slice(1))
          break
        }
      }
      continue
    }
    // Starting inside the shape, straighten until clear before closing.
    while (depth(f, 0) < 0 && d[1] > -0.6) d[1] -= 0.04
    for (let j = 0; j < 3; j++)
      for (let n = 0; n < 60 && d[j + 1] < limit[j]; n++) {
        const old = [...d]
        for (let k = j; k < 3; k++) d[k + 1] = Math.min(limit[k], d[k + 1] + pace[k])
        if (depth(f, j) < 0) {
          for (let k = j; k < 3; k++) d[k + 1] = old[k + 1]
          break
        }
      }
  }
  // The thumb looks for the closest lie that clears the shape, staying near the pose it was asked for.
  if (!free.includes(-1)) {
    const want = [...open.thumb]
    let best = 1e9,
      found = want
    for (let a = -0.5; a < 1.1; a += 0.2)
      for (let b = -0.75; b < 0.8; b += 0.2)
        for (const c of [0.05, 0.35, 0.65]) {
          grip.thumb = [a, b, want[2], c, c * 1.2]
          const d = depth(-1, 0),
            tip = Math.max(0, depth(-1, 2)),
            cost =
              tip * 30 +
              Math.abs(d) * (d < 0 ? 260 : 15) +
              Math.abs(a - want[0]) * 0.55 +
              Math.abs(b - want[1]) * 0.55
          if (cost < best) ((best = cost), (found = [...grip.thumb]))
        }
    grip.thumb = found as Thumb
  }
  return grip
}
/** Distance to a posed hand, for contact shade on the thing it holds. */
export function shadow(hold: T.Matrix4, left: boolean, grip: Grip): Field {
  const m = pose(grip),
    balls: [T.Vector3, number][] = []
  for (let f = -1; f < 4; f++)
    for (let j = 0; j < 3; j++)
      for (let k = 0; k < 4; k++) {
        const c = f < 0 ? thumb : digits[f],
          p = new T.Vector3(0, 0, (-c.bone[j] * k) / 4).applyMatrix4(m[(f < 0 ? 2 : 5 + f * 3) + j])
        if (left) p.x *= -1
        balls.push([p.applyMatrix4(hold), c.r[j]])
      }
  for (let x = -0.03; x < 0.04; x += 0.02)
    for (let z = -0.08; z < 0; z += 0.02) balls.push([new T.Vector3(x, 0, z).applyMatrix4(hold), 0.015])
  return (p) => {
    let d = 1e9
    for (const [b, r] of balls) d = Math.min(d, p.distanceTo(b) - r)
    // Never fully dark: the hand moves away during a reload.
    return Math.max(d, 0.0015)
  }
}
