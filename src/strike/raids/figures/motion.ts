/** Poses a body: feet and hands are aimed at places, joints follow. No objects are made while running. */
import * as T from 'three'
import type { BodyPose } from '../art.ts'
import { clamp, lerp, smooth } from '../../util.ts'
import { bone, boneNames, parent, rest } from './shapes.ts'

const V = T.Vector3,
  Q = T.Quaternion
const COUNT = boneNames.length
export type Carry = 'carbine' | 'sidearm' | 'none'
/** Metres the body should travel in one full stride (2 pi) at a pace, so that planted feet stay put. */
export const strideLength = (pace: number) => reach(pace) / duty(pace)
const reach = (p: number) => lerp(0.46, 0.84, p),
  duty = (p: number) => lerp(0.62, 0.46, p)

const chain = (s: string) => {
  const m = s === 'R' ? 1 : -1,
    b = (n: string) => bone[n + s]
  const line = (from: number, to: number) => rest[to].clone().sub(rest[from])
  const upper = line(b('arm'), b('fore')),
    lower = line(b('fore'), b('hand')),
    thigh = line(b('thigh'), b('shin')),
    shin = line(b('shin'), b('foot'))
  const c = lower.clone().normalize(),
    d = new V(m * 0.7, 0.69, 0).normalize(),
    a = s === 'R' ? d.clone().cross(c) : c.clone().cross(d)
  a.normalize()
  d.copy(s === 'R' ? c.clone().cross(a) : a.clone().cross(c)).normalize()
  const fingers = ['index', 'middle', 'ring', 'little'].map((f) => [0, 1, 2].map((i) => b(f + i)))
  const thumb = [0, 1, 2].map((i) => b('thumb' + i)),
    td = line(thumb[1], thumb[2]).normalize()
  return {
    m,
    clav: b('clav'),
    arm: b('arm'),
    elbow: b('elbow'),
    fore: b('fore'),
    hand: b('hand'),
    thigh: b('thigh'),
    knee: b('knee'),
    shin: b('shin'),
    foot: b('foot'),
    toe: b('toe'),
    eye: b('eye'),
    lid: b('lid'),
    upper,
    lower,
    thighV: thigh,
    shinV: shin,
    L1: upper.length(),
    L2: lower.length(),
    K1: thigh.length(),
    K2: shin.length(),
    armBase: basis(upper, upper.clone().cross(lower)),
    foreBase: basis(lower, upper.clone().cross(lower)),
    thighBase: basis(thigh, new V(-1, 0, 0)),
    shinBase: basis(shin, new V(-1, 0, 0)),
    // hand axes at rest: along the thumb side, back of the hand, fingers
    a,
    d,
    c,
    handBase: basis(c, d),
    fingers,
    thumb,
    bend: a.clone().multiplyScalar(m),
    thumbBend: td.cross(a.clone().multiplyScalar(-0.62).addScaledVector(d, -0.78)).normalize(),
    curl: new Float32Array(16),
    want: new Float32Array(16),
  }
}
type Limb = ReturnType<typeof chain>
const _m = new T.Matrix4(),
  _x = new V(),
  _y = new V(),
  _z = new V()
/** Inverse of the turn whose y runs along `dir` and whose x lies near `side` */
function basis(dir: T.Vector3, side: T.Vector3) {
  return turn(new Q(), dir, side).invert()
}
function turn(out: T.Quaternion, dir: T.Vector3, side: T.Vector3) {
  _y.copy(dir).normalize()
  _x.copy(side).addScaledVector(_y, -side.dot(_y))
  if (_x.lengthSq() < 1e-9) _x.set(1, 0, 0).addScaledVector(_y, -_y.x)
  _x.normalize()
  _z.crossVectors(_x, _y)
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z))
}
const X = new V(1, 0, 0),
  Y = new V(0, 1, 0),
  Zed = new V(0, 0, 1)
const e = new T.Euler(0, 0, 0, 'YXZ')
const euler = (q: T.Quaternion, x: number, y: number, z: number) => q.setFromEuler(e.set(x, y, z))

// Finger curls: index, middle, ring, little (three joints each), thumb (three), spare
const grips = {
  loose: [0.32, 0.42, 0.22, 0.4, 0.5, 0.28, 0.46, 0.55, 0.3, 0.5, 0.55, 0.3, 0.1, 0.18, 0.2, 0],
  open: [-0.12, 0.02, 0, -0.1, 0.03, 0, -0.08, 0.05, 0.02, -0.05, 0.08, 0.02, -0.28, -0.1, -0.05, 0],
  fist: [1.05, 1.25, 0.7, 1.1, 1.3, 0.75, 1.12, 1.3, 0.75, 1.15, 1.25, 0.7, 0.45, 0.5, 0.4, 0],
  trigger: [0.42, 0.62, 0.3, 1.05, 1.3, 0.62, 1.1, 1.32, 0.65, 1.12, 1.3, 0.65, 0.5, 0.45, 0.3, 0],
  frame: [0.12, 0.12, 0.05, 1.05, 1.3, 0.62, 1.1, 1.32, 0.65, 1.12, 1.3, 0.65, 0.5, 0.45, 0.3, 0],
  guard: [0.62, 0.72, 0.42, 0.72, 0.8, 0.48, 0.78, 0.82, 0.5, 0.82, 0.8, 0.5, 0.1, 0.16, 0.16, 0],
  wrap: [0.95, 0.95, 0.5, 1.0, 1.0, 0.5, 1.05, 1.0, 0.5, 1.05, 1.0, 0.5, 0.15, 0.1, 0.1, 0],
}
type Grip = keyof typeof grips

export function makeMotion(carry: Carry, seed: number, slim: boolean) {
  const matrices = new Float32Array(COUNT * 16)
  const pos = rest.map((r) => r.clone()),
    rot = rest.map(() => new Q())
  const R = chain('R'),
    L = chain('L'),
    sides = [R, L] as const
  const n = (s: string) => bone[s]
  const hips = n('hips'),
    spine = n('spine'),
    chest = n('chest'),
    neck = n('neck'),
    head = n('head'),
    jaw = n('jaw'),
    gun = n('gun'),
    band = n('band')
  const gunPos = new V(0.1, 1.1, -0.25),
    gunRot = new Q(),
    bandPos = new V(),
    bandRot = new Q()
  const sm = { aim: 0, crouch: 0, surrender: 0, bound: 0, down: 0, pace: 0, pitch: 0, flinch: 0, talk: 0 }
  let fresh = true,
    clock = 0,
    dropped = 0,
    landed = false
  const fallPos = new V(),
    fallRot = new Q(),
    world = new T.Matrix4(),
    local = new T.Matrix4(),
    scaleV = new V()
  const ph = (seed * 2.399) % 6.283,
    prone = seed % 2 === 0
  // working space
  const along = new V(),
    across = new V() // facing()'s own, so callers may keep a and b
  const a = new V(),
    b = new V(),
    c = new V(),
    d = new V(),
    u = new V(),
    w = new V(),
    pole = new V(),
    q = new Q(),
    q2 = new Q(),
    q3 = new Q(),
    q4 = new Q()
  const wrist = [new V(), new V()],
    palm = [new Q(), new Q()],
    elbowPole = [new V(), new V()],
    sole = [new V(), new V()],
    soleRot = [new Q(), new Q()],
    kneePole = [new V(), new V()]

  const place = (i: number) => {
    const p = parent[i]
    pos[i].copy(rest[i]).sub(rest[p]).applyQuaternion(rot[p]).add(pos[p])
  }
  /** A hand's turn from where its fingers and its back point */
  const facing = (
    out: T.Quaternion,
    s: Limb,
    fx: number,
    fy: number,
    fz: number,
    bx: number,
    by: number,
    bz: number,
  ) => turn(out, along.set(fx, fy, fz), across.set(bx, by, bz)).multiply(s.handBase)
  function bendLimb(
    from: T.Vector3,
    to: T.Vector3,
    toward: T.Vector3,
    l1: number,
    l2: number,
    first: number,
    second: number,
    half: number,
    base1: T.Quaternion,
    base2: T.Quaternion,
    sign: number,
  ) {
    u.copy(to).sub(from)
    let far = u.length()
    const most = (l1 + l2) * 0.9985
    u.divideScalar(far || 1)
    if (far > most) far = most
    far = Math.max(far, Math.abs(l1 - l2) + 0.03)
    const along = (l1 * l1 - l2 * l2 + far * far) / (2 * far),
      out = Math.sqrt(Math.max(0, l1 * l1 - along * along))
    w.copy(toward).addScaledVector(u, -toward.dot(u))
    if (w.lengthSq() < 1e-8) w.set(0, 0, -1).addScaledVector(u, u.z)
    w.normalize()
    pos[first].copy(from)
    pos[second].copy(from).addScaledVector(u, along).addScaledVector(w, out)
    // the hinge lies across the bend, and is the same for both bones
    c.crossVectors(w, u).multiplyScalar(-sign)
    d.copy(pos[second]).sub(from)
    turn(rot[first], d, c).multiply(base1)
    d.copy(from).addScaledVector(u, far).sub(pos[second])
    turn(rot[second], d, c).multiply(base2)
    pos[half].copy(pos[second])
    rot[half].copy(rot[first]).slerp(rot[second], 0.5)
  }
  const grip = (s: Limb, to: Grip, k: number) => {
    const g = grips[to]
    for (let i = 0; i < 16; i++) s.want[i] = lerp(s.want[i], g[i], k)
  }
  function fingers(s: Limb, ease: number) {
    for (let i = 0; i < 16; i++) s.curl[i] += (s.want[i] - s.curl[i]) * ease
    for (let f = 0; f < 4; f++)
      for (let j = 0; j < 3; j++) {
        const i = s.fingers[f][j]
        place(i)
        rot[i].copy(rot[parent[i]]).multiply(q.setFromAxisAngle(s.bend, s.curl[f * 3 + j]))
      }
    for (let j = 0; j < 3; j++) {
      const i = s.thumb[j]
      place(i)
      rot[i].copy(rot[parent[i]]).multiply(q.setFromAxisAngle(s.thumbBend, s.curl[12 + j] * s.m))
    }
  }

  function update(p: BodyPose, dt: number, root: T.Object3D) {
    dt = clamp(dt, 0, 0.1)
    clock = p.time
    const ease = (rate: number) => (fresh ? 1 : 1 - Math.exp(-rate * dt))
    sm.aim += (clamp(p.aim) - sm.aim) * ease(11)
    sm.crouch += (clamp(p.crouch) - sm.crouch) * ease(8)
    sm.surrender += (clamp(p.surrender) - sm.surrender) * ease(7)
    sm.bound += (clamp(p.bound) - sm.bound) * ease(6)
    sm.down += (clamp(p.down) - sm.down) * ease(14)
    sm.pace += (clamp(p.pace) - sm.pace) * ease(9)
    sm.pitch += (p.pitch - sm.pitch) * ease(14)
    sm.flinch += (clamp(p.flinch) - sm.flinch) * ease(p.flinch > sm.flinch ? 40 : 12)
    sm.talk += (clamp(p.talk) - sm.talk) * ease(12)
    const t = clock + ph,
      down = sm.down,
      up = 1 - smooth(0, 0.4, down)
    const armed = carry !== 'none',
      give = smooth(0, 1, sm.surrender) * up,
      tied = smooth(0, 1, sm.bound) * up,
      free = (1 - give) * (1 - tied) * up
    const aim = armed ? smooth(0, 1, sm.aim) * free : 0,
      fl = sm.flinch * up,
      hurt = fl * Math.sin(t * 31) * 0.25 + fl
    const walk = smooth(0, 0.14, sm.pace) * up,
      pace = sm.pace,
      kneel = sm.crouch * (1 - walk),
      low = sm.crouch
    const captive = !armed,
      breath = Math.sin(t * lerp(1.7, 3.2, Math.max(pace, fl))),
      sway = Math.sin(t * 0.53) * (1 - walk),
      sway2 = Math.sin(t * 0.37 + 1.3) * (1 - walk)
    const cyc = p.stride,
      sinC = Math.sin(cyc),
      run = smooth(0.55, 1, pace) * walk

    // ---- feet on the ground
    const S = reach(pace) * (1 - 0.25 * low),
      D = duty(pace)
    for (let i = 0; i < 2; i++) {
      const s = sides[i],
        v = i === 0 ? cyc : cyc + Math.PI,
        f = v / 6.28318530718 - Math.floor(v / 6.28318530718)
      let z: number,
        y = 0,
        tilt = 0
      if (f < D) {
        const k = f / D
        z = -S / 2 + S * k
        const heel = smooth(0.58, 1, k)
        tilt = 0.3 * (1 - smooth(0, 0.16, k)) * (1 - run) - 0.62 * heel
        y = 0.105 * heel
      } else {
        const k = (f - D) / (1 - D),
          k2 = k * k * (3 - 2 * k)
        z = S / 2 - S * k2
        y = Math.sin(k * Math.PI) * lerp(0.075, 0.2, pace) + 0.105 * (1 - smooth(0, 0.4, k))
        tilt = lerp(-0.62 - 0.4 * run, 0.3 * (1 - run), smooth(0.05, 0.85, k))
      }
      // standing: relaxed, bladed for aiming, or down on one knee
      const stance = armed ? lerp(0.06, 0.15, Math.max(aim, 0.35 * free)) : 0.03,
        wide = lerp(armed ? 0.135 : 0.108, 0.155, aim)
      let sx = wide * s.m,
        sz = i === 0 ? stance : -stance,
        sy = 0,
        st = 0
      if (captive || give > 0.5 || tied > 0.5) {
        sx = lerp(sx, 0.105 * s.m, kneel)
        sz = lerp(sz, 0.17, kneel)
        sy = lerp(sy, -0.012, kneel) + 0.16 * Math.sin(Math.PI * kneel) * (i === 0 ? 1 : 0.3)
        st = lerp(st, -2.5, smooth(0.25, 1, kneel))
      } else {
        sx = lerp(sx, (i === 0 ? 0.13 : 0.15) * s.m, kneel)
        sz = lerp(sz, i === 0 ? 0.33 : -0.27, kneel)
        if (i === 0) {
          st = -0.95 * kneel
          sy = 0.075 * kneel
        }
      }
      sole[i].set(
        lerp(sx, lerp(0.092, 0.07, run) * s.m, walk),
        rest[s.foot].y + lerp(sy, y, walk),
        lerp(sz, z, walk) + rest[s.foot].z - 0.02,
      )
      euler(soleRot[i], lerp(st, tilt, walk), (i === 0 ? -1 : 1) * lerp(armed ? 0.22 : 0.13, 0.05, walk), 0)
      kneePole[i].set(s.m * lerp(0.16, 0.05, walk), 0.12, -1)
    }

    // ---- hips
    const kneeling = captive || give > 0.5 || tied > 0.5
    const standY =
      0.965 -
      lerp(armed ? 0.02 + 0.022 * aim : 0.01, lerp(0.018, 0.052, pace), walk) +
      walk * (0.014 + 0.018 * pace) * Math.cos(cyc * 2 + (run > 0.5 ? 1.9 : 2.6)) -
      fl * 0.035
    const kneelY = kneeling ? 0.335 : 0.475,
      crouchY = lerp(standY, kneelY, smooth(0, 1, kneel)) - 0.235 * low * walk
    const lead = armed ? 0.06 + 0.1 * aim : 0.025
    pos[hips].set(
      sway * 0.012 * (1 - low) + walk * 0.016 * sinC,
      crouchY + breath * 0.0012,
      (kneeling ? 0.13 : 0.03) * kneel - 0.035 * run,
    )
    const blade = armed && !kneeling ? lerp(-0.1, -0.42, aim) * (1 - walk * 0.55) : 0
    euler(
      rot[hips],
      -(
        lerp(0.012, 0.02 + 0.07 * pace, walk) +
        lead * 0.35 +
        0.22 * low * walk -
        (kneeling ? 0.02 : 0.06) * kneel
      ),
      blade * 0.55 + walk * 0.13 * -sinC * lerp(0.7, 1.2, pace) + sway2 * 0.02,
      walk * 0.035 * sinC + sway * 0.018,
    )

    // ---- going down: the knees give, then the body lies on its front or back, without a mark
    const buckle = smooth(0, 0.5, down),
      lie = smooth(0.3, 1, down),
      side = seed % 3 === 0 ? -1 : 1
    if (down > 0.001) {
      euler(q, prone ? -Math.PI / 2 + 0.05 : Math.PI / 2 - 0.05, side * 0.25, side * (prone ? 0.1 : 0.06))
      euler(q2, prone ? -0.35 : 0.22, 0, side * 0.12)
      q2.slerp(q, lie)
      rot[hips].slerp(q2, buckle)
      b.set(
        side * 0.05 * lie,
        lerp(0.47, prone ? 0.155 : 0.135, lie),
        (prone ? -0.02 : 0.1) - (prone ? 0.12 : -0.18) * lie,
      )
      pos[hips].lerp(b, buckle)
      for (let i = 0; i < 2; i++) {
        const s = sides[i],
          bent = (i === 0) === side > 0
        a.set(
          s.m * (bent ? 0.25 : 0.13),
          0.095,
          prone ? pos[hips].z + (bent ? 0.6 : 0.8) : pos[hips].z - (bent ? 0.56 : 0.8),
        )
        if (!prone && bent) a.y = 0.092
        sole[i].lerp(a, lie)
        euler(q, prone ? -2.45 : bent ? 0.05 : 0.95, s.m * (prone ? 0.5 : -0.65), 0)
        soleRot[i].slerp(q, lie)
        a.set(s.m * (prone ? 1 : 0.45), prone ? 0.05 : 1, prone ? -0.5 : -0.1)
        kneePole[i].lerp(a, lie)
      }
    }

    // a tipped foot must not push its toe or heel through the floor
    for (let i = 0; i < 2; i++) {
      a.set(0, -0.09, -0.165).applyQuaternion(soleRot[i])
      b.set(0, -0.09, 0.075).applyQuaternion(soleRot[i])
      c.set(0, -0.01, -0.165).applyQuaternion(soleRot[i])
      const under = sole[i].y + Math.min(a.y, b.y, c.y)
      if (under < 0) sole[i].y -= under * Math.max(1 - walk, lie)
    }

    // ---- trunk and head
    const lean =
      lead +
      0.07 * run +
      0.3 * low * walk +
      kneel * (kneeling ? 0.13 * (1 - give) + 0.02 : 0.24) -
      hurt * 0.2 -
      give * 0.05 +
      (kneeling ? 0.1 * tied * kneel : 0)
    const twist =
      blade * 0.45 + walk * 0.17 * sinC * lerp(0.8, 1.4, pace) * (armed ? 0.5 : 1) + hurt * 0.22 * side
    const flat = 1 - lie,
      tipped = sm.pitch * 0.62 * aim
    rot[spine]
      .copy(rot[hips])
      .multiply(
        euler(q, (-lean * 0.5 + tipped * 0.4) * flat + breath * 0.004, twist * 0.5 * flat, -sway * 0.02 * flat),
      )
    place(spine)
    rot[chest]
      .copy(rot[spine])
      .multiply(
        euler(
          q,
          (-lean * 0.5 + tipped * 0.6) * flat + breath * 0.011 * up,
          twist * 0.5 * flat,
          -sway * 0.012 * flat - walk * 0.03 * sinC,
        ),
      )
    place(chest)
    place(neck)
    // the face looks along the root's forward, wherever the chest is turned
    const nod = -Math.abs(Math.sin(t * 5.1)) * sm.talk * 0.05,
      glance = Math.sin(t * 0.41) * 0.5 + Math.sin(t * 0.23 + 2) * 0.5
    const gazeY = glance * lerp(0.24, 0.02, Math.max(aim, walk * 0.6)) * up * (1 - give * 0.7),
      gazeX =
        sm.pitch * (0.35 + 0.65 * aim) -
        (captive || tied > 0.5 ? 0.16 * kneel * (1 - sm.talk * 0.8) : 0) -
        (carry === 'carbine' ? 0.1 * aim : 0) +
        nod +
        hurt * 0.22 -
        0.05 * tied +
        Math.sin(t * 0.31) * 0.03
    euler(q3, gazeX, gazeY, carry === 'carbine' ? -0.13 * aim : sway2 * 0.03)
    q2.copy(q3).slerp(rot[chest], 0.42)
    if (down > 0) {
      q4.copy(rot[chest]).multiply(euler(q, prone ? 0.1 : 0.06, side * (prone ? 1.05 : 0.5), side * 0.1))
      q2.slerp(q4, buckle)
      q3.slerp(q4, buckle)
    }
    rot[neck].copy(q2)
    place(head)
    rot[head].copy(q3)
    if (carry === 'carbine') {
      pos[head].x += 0.012 * aim
      pos[head].z -= 0.022 * aim
      pos[head].y -= 0.012 * aim
    }

    // ---- shoulders
    for (let i = 0; i < 2; i++) {
      const s = sides[i]
      place(s.clav)
      const lift = give * 0.42 + fl * 0.16 + (0.012 + 0.012 * pace) * breath + aim * 0.05,
        ahead = aim * (i === 0 ? 0.05 : 0.24) - tied * (captive ? -0.12 : 0.22)
      rot[s.clav].copy(rot[chest]).multiply(euler(q, 0, ahead * s.m, lift * s.m))
      place(s.arm)
      if (slim) pos[s.arm].lerp(pos[s.clav], 0.06)
    }

    // ---- where the hands would be with nothing in them
    for (let i = 0; i < 2; i++) {
      const s = sides[i],
        m = s.m,
        swing = walk * (i === 0 ? -1 : 1) * Math.sin(cyc - 0.35 + (Math.PI / 2) * 0) * -1
      // hanging and swinging, measured from the shoulder
      const sw = swing * lerp(0.16, 0.3, pace),
        bent = lerp(0.03, 0.17, run)
      a.set(
        m * (0.04 + 0.02 * low) + (run ? -m * 0.05 * run : 0),
        -0.505 + bent + Math.abs(sw) * 0.12,
        -0.045 - sw - 0.1 * run + 0.02 * sway * m,
      )
      if (kneel > 0 && captive) {
        b.set(-m * 0.075, -0.4, -0.2)
        a.lerp(b, kneel)
      }
      wrist[i].copy(pos[s.arm]).add(a.applyQuaternion(q.copy(rot[chest]).slerp(rot[hips], 0.5)))
      facing(palm[i], s, m * 0.06, -1, -0.16 - sw * 1.4 - 0.7 * run - 0.4 * kneel, m, 0.05, m * 0 - 0.18)
      elbowPole[i].set(m * 0.38, -0.1, 1)
      s.want.set(grips.loose)
      // gestures while talking with free hands
      if (!armed && sm.talk > 0.01 && tied < 0.9) {
        const g = sm.talk * (1 - tied) * (1 - give) * (i === 0 ? 1 : 0.65) * up
        a.set(
          m * (0.17 + 0.05 * Math.sin(t * 2.3 + i)),
          pos[chest].y - 0.07 + 0.05 * Math.sin(t * 3.1 + i * 1.7),
          pos[chest].z - 0.32 - 0.04 * Math.sin(t * 2.7 + i),
        )
        wrist[i].lerp(a, g)
        facing(q, s, -m * 0.25, 0.42 + 0.2 * Math.sin(t * 3.1 + i), -0.9, m * 0.75, -0.5, 0.1)
        palm[i].slerp(q, g)
        grip(s, 'open', g * 0.75)
        a.set(m * 0.5, -1, 0.35)
        elbowPole[i].lerp(a, g)
      }
      if (fl > 0.01 && !armed) {
        const g = Math.min(1, fl * 0.9)
        a.set(m * 0.1, pos[head].y + 0.03, pos[head].z - 0.2)
        wrist[i].lerp(a, g)
        facing(q, s, -m * 0.3, 1, -0.05, m * 0.3, 0.1, -1)
        palm[i].slerp(q, g)
      }
    }

    // ---- the weapon, held against the turned chest
    if (armed) {
      const kick = clamp(p.flash) * 0.016
      if (carry === 'carbine') {
        // at rest: across the body, muzzle low and to the left
        a.set(0.105, -0.15, -0.265)
          .applyQuaternion(q.copy(rot[chest]).slerp(q2.identity(), 0.35))
          .add(pos[chest])
        euler(q, -0.62 - 0.05 * breath * 0.2 + walk * 0.03 * Math.sin(cyc * 2), 0.62 + walk * 0.05 * sinC, 0.16)
        // raised: butt in the shoulder, sight before the eye, turning about the neck as the aim climbs
        b.set(0.052, 0.25 + breath * 0.0016, -0.335 + kick).applyQuaternion(euler(q2, sm.pitch, 0, 0))
        b.x += pos[chest].x
        b.y += pos[chest].y - 0.012
        b.z += pos[chest].z * 1.0 - 0.012
        euler(q2, sm.pitch + Math.sin(t * 1.1) * 0.003 + p.flash * 0.012, Math.sin(t * 0.8) * 0.003, 0)
      } else {
        a.set(0.06, -0.215, -0.31).applyQuaternion(q.copy(rot[chest]).slerp(q2.identity(), 0.4)).add(pos[chest])
        euler(q, -0.95, 0.25, 0)
        b.set(0.018, 0.262 + breath * 0.0016, -0.555 + kick * 1.5).applyQuaternion(euler(q2, sm.pitch, 0, 0))
        b.x += pos[chest].x * 0.8
        b.y += pos[chest].y
        b.z += pos[chest].z
        euler(q2, sm.pitch + p.flash * 0.05, 0, 0)
      }
      // a shallow arc on the way up
      gunPos.copy(a).lerp(b, aim)
      gunPos.z -= Math.sin(aim * Math.PI) * 0.035
      gunRot.copy(q).slerp(q2, aim)
      if (fl > 0) {
        gunPos.y -= 0.05 * hurt
        gunPos.z += 0.03 * hurt
        gunRot.multiply(euler(q, -0.22 * hurt, 0.16 * hurt * side, 0.1 * hurt))
      }
      const hold = free * (1 - smooth(0.02, 0.25, Math.max(sm.surrender, sm.bound, down)))
      for (let i = 0; i < 2; i++) {
        const s = sides[i]
        if (i === 0) {
          facing(q, s, -0.1, -0.24, -1, 1, 0.02, -0.08)
          a.set(0.0, -0.034, 0.01)
          local1(s, 0.004, -0.031, 0.076)
        } else if (carry === 'carbine') {
          facing(q, s, 0.4, 0.3, -0.86, -0.5, -0.8, -0.42)
          a.set(-0.004, 0.026, -0.3)
          local1(s, 0, -0.022, 0.078)
        } else {
          facing(q, s, 0.42, -0.34, -0.86, -0.86, -0.12, -0.44)
          a.set(-0.012, -0.046, -0.026)
          local1(s, 0, -0.036, 0.072)
        }
        // wrist = place on the weapon minus the palm's offset
        q2.copy(gunRot).multiply(q)
        b.copy(palmAt).applyQuaternion(q2)
        a.applyQuaternion(gunRot).add(gunPos).sub(b)
        wrist[i].lerp(a, hold)
        palm[i].slerp(q2, hold)
        grip(s, i === 0 ? (aim > 0.5 ? 'trigger' : 'frame') : carry === 'carbine' ? 'guard' : 'wrap', hold)
        a.set(
          s.m * lerp(0.62, carry === 'sidearm' ? 0.4 : i === 0 ? 0.75 : 0.25, aim),
          -1,
          lerp(0.7, i === 0 ? 0.35 : 0.1, aim),
        )
        elbowPole[i].lerp(a, hold)
      }
      // letting go: it drops beside the feet and stays where it fell
      const lost = Math.max(sm.surrender, sm.bound) > 0.12 || down > 0.12
      if (!lost) {
        dropped = 0
        landed = false
        fallPos.copy(gunPos)
        fallRot.copy(gunRot)
      } else {
        if (fresh) dropped = 1
        dropped = Math.min(1, dropped + dt * 2.3)
        const k = dropped * dropped
        a.set(fallPos.x + 0.3, 0.036, Math.min(fallPos.z, -0.2) - 0.16)
        if (down > 0.12) a.x += 0.22
        b.copy(fallPos).lerp(a, k)
        b.y = lerp(fallPos.y, 0.034, k) + Math.sin((Math.max(0, dropped - 0.72) / 0.28) * Math.PI) * 0.025
        euler(q, 0, 0.85, (-Math.PI / 2) * 0.985)
        gunRot.copy(fallRot).slerp(q, Math.min(1, dropped * 1.25))
        gunPos.copy(b)
        if (dropped >= 1) {
          root.updateWorldMatrix(true, false)
          if (!landed) {
            landed = true
            world.compose(gunPos, gunRot, scaleV.set(1, 1, 1)).premultiply(root.matrixWorld)
          } else {
            local.copy(root.matrixWorld).invert().multiply(world)
            local.decompose(gunPos, gunRot, scaleV)
            if (gunPos.lengthSq() > 9) scaleV.set(0, 0, 0)
          }
        }
      }
    }

    // ---- hands up, hands tied, hands on the floor
    for (let i = 0; i < 2; i++) {
      const s = sides[i],
        m = s.m
      if (give > 0.001) {
        a.set(m * (0.262 + 0.01 * Math.sin(t * 1.9 + i)), 0.435 + 0.008 * Math.sin(t * 2.6 + i * 2), -0.14)
          .applyQuaternion(q.copy(rot[chest]).slerp(q2.identity(), 0.5))
          .add(pos[chest])
        b.copy(a)
        a.set(m * 0.34, pos[chest].y + 0.12, pos[chest].z - 0.34)
        // out and round, then up
        wrist[i].lerp(a, Math.sin(give * Math.PI) * 0.6).lerp(b, smooth(0.25, 1, give))
        facing(q, s, m * 0.1, 1, -0.06, m * 0.16, 0.05, 1)
        palm[i].slerp(q, smooth(0.1, 0.9, give))
        grip(s, 'open', give)
        a.set(m * 1, -0.75, 0.05)
        elbowPole[i].lerp(a, give)
      }
      if (tied > 0.001) {
        if (captive) {
          a.set(m * 0.034, -0.235, -0.285)
          facing(q, s, -m * 0.1, -0.42, -1, m, 0.42, -0.2)
          b.set(m * 0.9, -0.7, 0.45)
        } else {
          a.set(m * 0.036, -0.205, 0.19)
          facing(q, s, -m * 0.05, -1, 0.16, m * 0.62, 0.1, 0.8)
          b.set(m * 0.75, -0.1, 1)
        }
        a.applyQuaternion(rot[chest]).add(pos[chest])
        q.premultiply(q2.copy(rot[chest]))
        if (!captive) {
          c.set(m * 0.3, 0.95 + pos[hips].y - 0.965, pos[chest].z + 0.02)
          wrist[i].lerp(c, Math.sin(Math.min(1, tied * 1.1) * Math.PI) * 0.8)
        }
        wrist[i].lerp(a, smooth(0.2, 1, tied))
        palm[i].slerp(q, smooth(0.2, 1, tied))
        grip(s, 'loose', tied)
        elbowPole[i].lerp(b, tied)
      }
      if (down > 0.001) {
        const out = (i === 0) === side > 0
        if (prone) {
          a.set(m * (out ? 0.36 : 0.4), 0.052, pos[chest].z - (out ? 0.42 : -0.16))
          facing(q, s, -m * 0.35, -0.05, out ? -1 : 0.9, m * 0.05, 1, 0)
          b.set(m, 0.12, out ? 0.6 : -0.4)
        } else {
          a.set(m * (out ? 0.6 : 0.36), 0.045, pos[chest].z + (out ? -0.02 : -0.34))
          facing(q, s, m * (out ? 1 : 0.45), -0.04, out ? 0.1 : -1, 0, -1, 0)
          b.set(m, 0.05, 0.4)
        }
        const reachOut = smooth(0.15, 0.85, down)
        wrist[i].lerp(a, reachOut)
        wrist[i].y = Math.max(wrist[i].y, 0.045)
        palm[i].slerp(q, reachOut)
        grip(s, 'loose', buckle)
        elbowPole[i].lerp(b, reachOut)
      }
    }

    // ---- limbs
    for (let i = 0; i < 2; i++) {
      const s = sides[i]
      pole.copy(elbowPole[i])
      bendLimb(pos[s.arm], wrist[i], pole, s.L1, s.L2, s.arm, s.fore, s.elbow, s.armBase, s.foreBase, -1)
      place(s.hand)
      rot[s.hand].copy(palm[i])
      // the forearm takes half the twist of the wrist
      d.copy(s.lower).normalize()
      q.copy(rot[s.fore]).invert().multiply(palm[i])
      const k = q.x * d.x + q.y * d.y + q.z * d.z
      let tw = 2 * Math.atan2(k, q.w)
      if (tw > Math.PI) tw -= 2 * Math.PI
      else if (tw < -Math.PI) tw += 2 * Math.PI
      rot[s.fore].multiply(q.setFromAxisAngle(d, clamp(tw, -2.2, 2.2) * 0.5))
      rot[s.elbow].copy(rot[s.arm]).slerp(rot[s.fore], 0.5)
      fingers(s, ease(16))
      place(s.thigh)
      bendLimb(
        pos[s.thigh],
        sole[i],
        kneePole[i],
        s.K1,
        s.K2,
        s.thigh,
        s.shin,
        s.knee,
        s.thighBase,
        s.shinBase,
        -1,
      )
      place(s.foot)
      rot[s.foot].copy(soleRot[i])
      place(s.toe)
      const roll =
        walk * clamp((sole[i].y - rest[s.foot].y) * 6, 0, 0.6) * (sole[i].z > 0 ? 1 : 0) +
        (i === 0 && !kneeling ? 0.85 * kneel : 0)
      rot[s.toe].copy(rot[s.foot]).multiply(q.setFromAxisAngle(X, roll * up))
    }

    // ---- face
    const wink = (t * 0.27 + Math.sin(t * 0.11) * 0.6) % 1,
      blink = Math.max(1 - Math.abs(wink - 0.5) / 0.035, 1 - Math.abs(wink - 0.86) / 0.032, 0),
      shut = Math.max(blink, smooth(0.35, 0.8, down))
    const dart = Math.sin(Math.floor(t * 1.4) * 12.9898) * (1 - aim),
      dart2 = Math.sin(Math.floor(t * 1.4) * 78.233) * (1 - aim),
      wide = Math.max(give, fl) * 0.16
    place(jaw)
    const say =
      sm.talk * (0.35 + 0.65 * Math.abs(Math.sin(t * 9.3) * Math.sin(t * 5.7 + 1))) * 0.11 +
      (fl + give * 0.25) * 0.07 +
      lie * 0.04
    rot[jaw].copy(rot[head]).multiply(q.setFromAxisAngle(X, 0.026 - say))
    for (let i = 0; i < 2; i++) {
      const s = sides[i]
      place(s.eye)
      rot[s.eye].copy(rot[head]).multiply(euler(q, dart2 * 0.05 * up, dart * 0.1 * up, 0))
      place(s.lid)
      rot[s.lid]
        .copy(rot[head])
        .multiply(q.setFromAxisAngle(X, -(shut * 0.68 + (0.09 - wide) * (1 - shut)) + dart2 * 0.03))
    }

    for (let i = 0; i < COUNT - 2; i++) write(i, pos[i], rot[i], 1)
    write(gun, gunPos, gunRot, armed && !(landed && scaleV.x === 0) ? 1 : 0)
    if (tied > 0.35) {
      bandPos.copy(pos[R.hand]).add(pos[L.hand]).multiplyScalar(0.5)
      a.copy(pos[R.hand]).sub(pos[L.hand])
      b.copy(R.lower)
        .applyQuaternion(rot[R.fore])
        .normalize()
        .add(c.copy(L.lower).applyQuaternion(rot[L.fore]).normalize())
        .normalize()
      _z.copy(b)
      _x.copy(a).addScaledVector(_z, -a.dot(_z)).normalize()
      _y.crossVectors(_z, _x)
      bandRot.setFromRotationMatrix(_m.makeBasis(_x, _y, _z))
      bandPos.addScaledVector(b, -0.012)
    }
    write(band, bandPos, bandRot, tied > 0.35 ? 1 : 0)
    fresh = false
  }
  const palmAt = new V()
  function local1(s: Limb, x: number, y: number, z: number) {
    palmAt.set(0, 0, 0).addScaledVector(s.a, x).addScaledVector(s.d, y).addScaledVector(s.c, z)
  }
  /** Turn about the joint's resting place, then carry it to its new one */
  function write(i: number, p: T.Vector3, r: T.Quaternion, size: number) {
    const o = i * 16,
      { x, y, z, w: k } = r,
      x2 = x + x,
      y2 = y + y,
      z2 = z + z,
      xx = x * x2,
      xy = x * y2,
      xz = x * z2,
      yy = y * y2,
      yz = y * z2,
      zz = z * z2,
      wx = k * x2,
      wy = k * y2,
      wz = k * z2,
      m = matrices,
      h = rest[i]
    m[o] = (1 - yy - zz) * size
    m[o + 1] = (xy + wz) * size
    m[o + 2] = (xz - wy) * size
    m[o + 4] = (xy - wz) * size
    m[o + 5] = (1 - xx - zz) * size
    m[o + 6] = (yz + wx) * size
    m[o + 8] = (xz + wy) * size
    m[o + 9] = (yz - wx) * size
    m[o + 10] = (1 - xx - yy) * size
    m[o + 12] = p.x - m[o] * h.x - m[o + 4] * h.y - m[o + 8] * h.z
    m[o + 13] = p.y - m[o + 1] * h.x - m[o + 5] * h.y - m[o + 9] * h.z
    m[o + 14] = p.z - m[o + 2] * h.x - m[o + 6] * h.y - m[o + 10] * h.z
    m[o + 15] = 1
  }
  void Y
  void Zed
  return { matrices, pos, rot, gunPos, gunRot, update }
}
export type Motion = ReturnType<typeof makeMotion>
