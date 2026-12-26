/**
 * Shot lists for the Meridian cutscenes. A shot is a camera move around live anchors;
 * clearance and sightlines are planned once, when the shot list is made, so nothing jumps.
 */
import * as T from 'three'
import type { Target } from '../contract'
import type { MetroCity } from '../metro/atlas'
import { random } from '../util'

export type Kind = 'intro' | 'turn' | 'win' | 'loss'
export type ShotName =
  'arrival' | 'landmark' | 'warden' | 'street' | 'subject' | 'retreat' | 'vigil' | 'waterline' | 'hoist'
export type Shot = {
  name: ShotName
  seconds: number
  near: number
  /** Size of the sharp shadow box, metres */
  span: number
  /** Writes eye and look for u in 0..1 and returns the field of view. */
  pose(u: number, eye: T.Vector3, look: T.Vector3): number
  /** Where the Warden flies during this shot */
  craft?(u: number, at: T.Vector3): { heading: number; bank: number }
}
export type Scene = {
  world: MetroCity
  surface(x: number, z: number): number
  focus: T.Vector3
  subject?: Target
  number: number
  seed: number
  kind: Kind
}

const base: Record<Kind, [ShotName, number][][]> = {
  intro: [
    [
      ['arrival', 3.7],
      ['landmark', 3],
      ['warden', 3],
      ['street', 2.8],
    ],
    [
      ['landmark', 3.4],
      ['arrival', 3],
      ['street', 3],
      ['warden', 3.1],
    ],
    [
      ['warden', 3.3],
      ['arrival', 3.2],
      ['landmark', 3],
      ['street', 3],
    ],
  ],
  turn: [
    [
      ['subject', 3],
      ['warden', 2.2],
    ],
    [
      ['street', 2.4],
      ['subject', 2.8],
    ],
    [
      ['subject', 2.8],
      ['retreat', 2.4],
    ],
  ],
  win: [
    [
      ['subject', 3.2],
      ['retreat', 3.8],
    ],
    [
      ['warden', 3],
      ['landmark', 4],
    ],
    [
      ['street', 3],
      ['retreat', 4],
    ],
  ],
  loss: [
    [
      ['subject', 2.8],
      ['vigil', 3.2],
    ],
  ],
}

/** Eases the ends of a move without ever bringing it to a stop. */
export const glide = (u: number) => u * 0.55 + u * u * (3 - 2 * u) * 0.45
const lerp = T.MathUtils.lerp
const around = (out: T.Vector3, c: T.Vector3, angle: number, radius: number, up: number) =>
  out.set(c.x + Math.sin(angle) * radius, c.y + up, c.z + Math.cos(angle) * radius)

const STEPS = 32
/**
 * The height to add along a path so it clears everything under it. The raw need is widened
 * and then averaged over the same window, so the result is smooth and never too low.
 */
export function clearance(need: number[], window = 3): number[] {
  const at = (a: number[], i: number) => a[Math.max(0, Math.min(a.length - 1, i))]
  const wide = need.map((_, i) => {
    let most = 0
    for (let k = -window; k <= window; k++) most = Math.max(most, at(need, i + k))
    return most
  })
  return wide.map((_, i) => {
    let sum = 0
    for (let k = -window; k <= window; k++) sum += at(wide, i + k)
    return sum / (window * 2 + 1)
  })
}

function highest(s: Scene, x: number, z: number, r: number) {
  return Math.max(
    s.surface(x, z),
    s.surface(x + r, z),
    s.surface(x - r, z),
    s.surface(x, z + r),
    s.surface(x, z - r),
    0,
  )
}
/** How much of the view is behind something; the last part, at the subject, does not count. */
export function hidden(s: Pick<Scene, 'surface'>, eye: T.Vector3, look: T.Vector3) {
  let blocked = 0
  for (let i = 1; i <= 14; i++) {
    const k = (i / 14) * 0.72
    if (s.surface(lerp(eye.x, look.x, k), lerp(eye.z, look.z, k)) > lerp(eye.y, look.y, k)) blocked++
  }
  return blocked
}

/** Direction of the road nearest a point, so low shots look along the street. */
function street(world: MetroCity, at: T.Vector3) {
  const roads = world.roads
  let best = -1,
    near = Infinity
  roads?.nodes.forEach((n, i) => {
    const d = (n.x - at.x) ** 2 + (n.z - at.z) ** 2
    if (d < near && roads.links[i]?.length) ((near = d), (best = i))
  })
  if (best < 0) return null
  const a = roads.nodes[best],
    b = roads.nodes[roads.links[best][0]]
  return Math.atan2(b.x - a.x, b.z - a.z)
}

export function makeShots(s: Scene): Shot[] {
  const variants = base[s.kind]
  const rnd = random((s.seed * 31 + s.number * 977 + s.kind.length) >>> 0)
  const list: [ShotName, number][] =
    s.kind === 'win' && s.subject?.id?.startsWith('m-swimmer-')
      ? [
          ['waterline', 3.9],
          ['retreat', 4.3],
        ]
      : s.kind === 'turn' && s.subject?.id?.startsWith('m-winch-pad-')
        ? [
            ['hoist', 4.1],
            ['subject', 3.6],
          ]
        : variants[Math.abs(s.number) % variants.length]
  const focus = s.focus.clone()
  const plaza = s.world.plan?.plaza
  const landmark = plaza ? new T.Vector3(plaza.x, plaza.y, plaza.z) : focus.clone()
  const subject = () => s.subject?.position ?? focus

  return list.map(([name, seconds]) => {
    const turn = rnd() < 0.5 ? -1 : 1
    const start = rnd() * Math.PI * 2
    const road = street(s.world, name === 'subject' ? subject() : focus)
    /** Builds the move for one compass bearing; the best bearing is then chosen. */
    const build = (angle: number): Shot => {
      const make = (near: number, span: number, pose: Shot['pose']): Shot => ({
        name,
        seconds,
        near,
        span,
        pose,
      })
      switch (name) {
        case 'arrival':
          return make(4, 620, (u, eye, look) => {
            const k = glide(u)
            around(eye, focus, angle + turn * k * 0.3, lerp(640, 420, k), lerp(230, 165, k))
            look
              .copy(focus)
              .lerp(landmark, 0.45)
              .setY(focus.y + 25)
            return lerp(46, 42, k)
          })
        case 'landmark':
          return make(3, 330, (u, eye, look) => {
            const k = glide(u)
            around(eye, landmark, angle + turn * k * 0.42, lerp(235, 180, k), lerp(34, 92, k))
            look.copy(landmark).setY(landmark.y + lerp(48, 58, k))
            return 40
          })
        case 'street':
          return make(1, 220, (u, eye, look) => {
            const k = glide(u)
            around(eye, focus, angle, lerp(72, 38, k), lerp(7, 12, k))
            look.copy(focus).setY(focus.y + 3)
            return 38
          })
        case 'waterline':
          return make(0.25, 50, (u, eye, look) => {
            const k = glide(u),
              c = subject()
            around(eye, c, angle + turn * 0.53 * k, lerp(6.2, 8.1, k), lerp(1.9, 3.35, k))
            look.copy(c)
            look.y += 0.33
            return 36
          })
        case 'hoist':
          return make(0.35, 84, (u, eye, look) => {
            const k = glide(u),
              c = subject()
            around(eye, c, angle + turn * 0.49 * k, lerp(17, 11, k), lerp(12, 6, k))
            look.copy(c)
            look.y += lerp(2, 0.5, k)
            return 42
          })
        case 'subject':
          return make(1, 220, (u, eye, look) => {
            const k = glide(u),
              c = subject(),
              size = Math.max(3, s.subject?.half.length() ?? 5)
            around(eye, c, angle + turn * k * 0.34, size * lerp(5.6, 4.4, k) + 8, size * 0.8 + lerp(4, 7, k))
            look.copy(c).setY(c.y + 1.2)
            return 36
          })
        case 'retreat':
          return make(3, 500, (u, eye, look) => {
            const k = glide(u),
              c = subject()
            around(eye, c, angle + turn * k * 0.22, lerp(75, 310, k), lerp(26, 185, k))
            look
              .copy(c)
              .lerp(landmark, k * 0.35)
              .setY(c.y + lerp(4, 22, k))
            return lerp(40, 46, k)
          })
        case 'vigil':
          return make(3, 500, (u, eye, look) => {
            const k = glide(u)
            around(eye, focus, angle + turn * k * 0.08, lerp(330, 370, k), lerp(230, 205, k))
            look.copy(focus)
            return 36
          })
        case 'warden': {
          const height = Math.max(focus.y, highest(s, focus.x, focus.z, 90)) + 120
          // It flies straight past the focus; the camera holds station off one wing.
          const nose = new T.Vector3(Math.sin(angle), 0, Math.cos(angle))
          const side = new T.Vector3(nose.z, 0, -nose.x).multiplyScalar(turn)
          const place = (u: number, at: T.Vector3) =>
            at.set(focus.x, height, focus.z).addScaledVector(nose, (u - 0.5) * seconds * 46)
          const craft = new T.Vector3()
          return {
            ...make(1, 180, (u, eye, look) => {
              const k = glide(u)
              place(u, craft)
              eye
                .copy(craft)
                .addScaledVector(side, lerp(19, 15, k))
                .addScaledVector(nose, lerp(13, -5, k))
              eye.y += lerp(2.6, 6.5, k)
              look.copy(craft).addScaledVector(nose, 1)
              look.y -= 0.6
              return 38
            }),
            craft(u, at) {
              place(u, at)
              // Heading 0 faces -Z and grows clockwise.
              return { heading: Math.atan2(nose.x, -nose.z), bank: turn * 0.09 * Math.sin(u * Math.PI) }
            },
          }
        }
      }
    }
    const low = name === 'street' || name === 'subject' || name === 'waterline' || name === 'hoist'
    const preferred =
      name === 'waterline' ? (s.subject?.heading ?? start) - turn * 0.11 : low && road !== null ? road : start
    const offsets = low && road !== null ? [0.16, Math.PI - 0.16, -0.16, Math.PI + 0.16] : [0]
    for (let i = 1; i < 8; i++) offsets.push((i / 8) * Math.PI * 2)
    const eye = new T.Vector3(),
      look = new T.Vector3()
    let shot = build(preferred + offsets[0]),
      score = Infinity
    for (const offset of offsets) {
      const candidate = build(preferred + offset)
      let cost = 0
      for (const u of [0, 0.5, 1]) {
        candidate.pose(u, eye, look)
        cost += hidden(s, eye, look) * 10 + Math.max(0, highest(s, eye.x, eye.z, 5) - eye.y)
      }
      if (cost < score) ((score = cost), (shot = candidate))
      if (!cost) break
    }
    const room = name === 'waterline' ? 1.5 : low ? 3 : name === 'warden' ? 8 : 16
    const lift = clearance(
      Array.from({ length: STEPS + 1 }, (_, i) => {
        shot.pose(i / STEPS, eye, look)
        return Math.max(0, highest(s, eye.x, eye.z, low ? 3 : 9) + room - eye.y)
      }),
    )
    const pose = shot.pose
    return {
      ...shot,
      pose(u, eye, look) {
        const fov = pose(u, eye, look)
        const x = Math.max(0, Math.min(STEPS, u * STEPS)),
          i = Math.min(STEPS - 1, Math.floor(x))
        eye.y += lerp(lift[i], lift[i + 1], x - i)
        // A last resort for a subject that has driven on since the shot was planned.
        eye.y = Math.max(eye.y, s.surface(eye.x, eye.z) + 1.5, 1.5)
        return fov
      },
    }
  })
}

/** Total running time, long enough to read the words and inside the brief for each kind. */
export function runtime(kind: Kind, text: string) {
  const [least, most] = { intro: [10, 12.8], turn: [4.7, 6.8], win: [6, 8], loss: [5.2, 6.4] }[kind]
  return Math.max(least, Math.min(most, text.length / 17 + (kind === 'intro' ? 4 : kind === 'turn' ? 2.65 : 2)))
}
