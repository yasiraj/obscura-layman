/** Explosions, fire, smoke, water, trails and rain. Fixed pools; seven draw calls in all. */
import * as T from 'three'
import type { Blast, Context, Effects } from './contract'
import { bakeFlipbook, makeNoise } from './effects/flipbook'
import {
  MARK,
  POINT,
  PUFF,
  STREAK,
  light,
  markLayer,
  puffLayer,
  rainLayer,
  ribbonLayer,
  streakLayer,
} from './effects/layers'
import { clamp, lerp, random, smooth } from './util'

const N = 4096 // puffs
const STREAKS = 1400
const MARKS = 72
const TRAILS = 28
const TRAIL_POINTS = 128
const CHUNKS = 170
const RAIN = 5200
/** Rough radius of the visible blast, metres */
export const blastRadius: Record<Blast, number> = { cannon: 1.3, small: 6, secondary: 12, bomb: 20, fuel: 30 }

/** `ground` is optional: pass a height function so debris and scorch marks follow the land. */
export function makeEffects(ctx: Context, ground?: (x: number, z: number) => number): Effects {
  const { renderer, sky } = ctx
  const rnd = random(4242)
  const span = (a: number, b: number) => a + (b - a) * rnd()
  const root = new T.Group()
  root.name = 'effects'
  const noise = makeNoise()
  const book = bakeFlipbook(renderer, noise)
  const L = light()
  const puffs = puffLayer(N, book.textures, noise, L)
  const streaks = streakLayer(STREAKS)
  const marks = markLayer(MARKS, noise, L)
  const ribbons = ribbonLayer(TRAILS * TRAIL_POINTS, noise, L)
  const rains = rainLayer(RAIN, rnd, L)
  root.add(puffs.mesh, streaks.mesh, marks.mesh, ribbons.mesh, rains.mesh)
  streaks.g.instanceCount = STREAKS
  marks.g.instanceCount = MARKS
  rains.mesh.visible = false

  let now = 0
  const paint = new T.Color()
  const wind = new T.Vector3()
  const eye = new T.Vector3()

  // ---- puffs: structure of arrays, simulated here because smoke has to be depth-sorted anyway
  const f = () => new Float32Array(N)
  const S = {
    x: f(),
    y: f(),
    z: f(),
    vx: f(),
    vy: f(),
    vz: f(),
    age: f(),
    life: f().fill(-1),
    s0: f(),
    s1: f(),
    grow: f(),
    drag: f(),
    lift: f(),
    blow: f(),
    rot: f(),
    spin: f(),
    variant: f(),
    f0: f(),
    f1: f(),
    r: f(),
    g: f(),
    b: f(),
    heat: f(),
    cool: f(),
    alpha: f(),
    rise: f(),
    shade: f(),
    floor: f(),
    soft: f(),
    stretch: f(),
    fade: f(),
  }
  type Draft = Record<keyof typeof S, number>
  const keys = Object.keys(S) as (keyof typeof S)[]
  const blank = Object.fromEntries(keys.map((k) => [k, 0])) as Draft
  const d = { ...blank }
  let cursor = 0
  /** Reset the shared draft; fill it in, then call emit(). */
  function draft(x: number, y: number, z: number) {
    d.x = x
    d.y = y
    d.z = z
    d.vx = d.vy = d.vz = d.age = d.lift = d.heat = d.stretch = 0
    d.life = 1
    d.s0 = 1
    d.s1 = 2
    d.grow = 2
    d.drag = 1
    d.blow = 1
    d.cool = 1
    d.alpha = 1
    d.rise = 0.03
    d.shade = 1
    d.floor = -1e5
    d.soft = 1
    d.rot = rnd() * 6.283
    d.spin = (rnd() - 0.5) * 0.5
    d.variant = (rnd() * 4) | 0
    d.f0 = 0
    d.f1 = 14
    d.r = d.g = d.b = 0.2
    d.fade = 0.55
    return d
  }
  function emit() {
    // Prefer an empty slot close by; otherwise overwrite the oldest.
    let i = cursor
    for (let n = 0; n < 64; n++) {
      const j = (cursor + n) % N
      if (S.life[j] < 0) {
        i = j
        break
      }
    }
    cursor = (i + 1) % N
    for (const k of keys) S[k][i] = d[k]
    return i
  }
  const tint = (r: number, g: number, b: number) => {
    d.r = r
    d.g = g
    d.b = b
  }
  /** Soft additive light ball. */
  function glow(
    x: number,
    y: number,
    z: number,
    size: number,
    life: number,
    power: number,
    r = 1,
    g = 0.7,
    b = 0.4,
  ) {
    draft(x, y, z)
    d.s0 = size * 0.7
    d.s1 = size
    d.grow = 20
    d.life = life
    d.alpha = -power
    d.rise = 0
    d.blow = 0
    d.fade = 0
    tint(r, g, b)
    return emit()
  }

  const BUCKETS = 2048
  const heads = new Int32Array(BUCKETS)
  const next = new Int32Array(N)
  const range = { start: 0, count: 0 }
  function movePuffs(dt: number, camera: T.Camera) {
    heads.fill(-1)
    const v = camera.matrixWorldInverse.elements
    for (let i = 0; i < N; i++) {
      if (S.life[i] < 0) continue
      const age = (S.age[i] += dt)
      if (age < 0) continue
      if (age >= S.life[i]) {
        S.life[i] = -1
        continue
      }
      const k = Math.exp(-S.drag[i] * dt)
      const w = S.blow[i]
      // Wind is weaker close to the surface, which is what bends a smoke column.
      const shear = w * (S.floor[i] > -1e4 ? clamp(0.25 + (S.y[i] - S.floor[i]) / 60, 0.25, 1.5) : 1)
      S.vx[i] = wind.x * shear + (S.vx[i] - wind.x * shear) * k
      S.vz[i] = wind.z * shear + (S.vz[i] - wind.z * shear) * k
      S.vy[i] = S.vy[i] * k + S.lift[i] * dt
      S.x[i] += S.vx[i] * dt
      S.y[i] += S.vy[i] * dt
      S.z[i] += S.vz[i] * dt
      if (S.y[i] < S.floor[i] && S.vy[i] < 0) {
        S.y[i] = S.floor[i]
        S.vy[i] = 0
        S.vx[i] *= 0.6
        S.vz[i] *= 0.6
      }
      S.rot[i] += S.spin[i] * dt * k
      const depth = -(v[2] * S.x[i] + v[6] * S.y[i] + v[10] * S.z[i] + v[14])
      if (depth < -S.s1[i]) continue
      const b = clamp(Math.sqrt(Math.max(depth, 0) / 16000) * BUCKETS, 0, BUCKETS - 1) | 0
      next[i] = heads[b]
      heads[b] = i
    }
    const o = puffs.data
    let n = 0
    for (let b = BUCKETS - 1; b >= 0; b--)
      for (let i = heads[b]; i >= 0; i = next[i]) {
        const t = S.age[i],
          u = t / S.life[i]
        const size =
          S.s0[i] +
          (S.s1[i] - S.s0[i]) * (1 - Math.exp(-S.grow[i] * t)) +
          (S.alpha[i] > 0 ? S.s1[i] * 0.22 * u : 0)
        const near = Math.hypot(S.x[i] - eye.x, S.y[i] - eye.y, S.z[i] - eye.z)
        let a = S.alpha[i]
        if (a < 0) a *= (1 - u) * (1 - u)
        else
          a *=
            (S.rise[i] > 0 ? Math.min(1, t / S.rise[i]) : 1) *
            smooth(size * 0.35, size * 1.3, near) *
            smooth(1, 0.8, u)
        if (a > -0.001 && a < 0.004) continue
        const p = n++ * PUFF
        o[p] = S.x[i]
        o[p + 1] = S.y[i]
        o[p + 2] = S.z[i]
        o[p + 3] = size
        o[p + 4] = S.rot[i]
        o[p + 5] = lerp(S.f0[i], S.f1[i], Math.pow(u, 0.75))
        o[p + 6] = 1 - smooth(S.fade[i], 1, u)
        o[p + 7] = a
        o[p + 8] = S.r[i]
        o[p + 9] = S.g[i]
        o[p + 10] = S.b[i]
        o[p + 11] = S.heat[i] * Math.exp(-Math.pow(t / S.cool[i], 1.5))
        o[p + 12] = S.shade[i]
        o[p + 13] = S.floor[i] - 0.3
        o[p + 14] = S.stretch[i]
        o[p + 15] = S.variant[i]
        const m = Math.hypot(S.vx[i], S.vy[i], S.vz[i]) || 1
        o[p + 16] = S.vx[i] / m
        o[p + 17] = S.vy[i] / m
        o[p + 18] = S.vz[i] / m
        o[p + 19] = S.floor[i] > -1e4 ? Math.min(S.soft[i], size * 0.6) : 0.01
      }
    puffs.g.instanceCount = n
    puffs.mesh.visible = n > 0
    // Same range object every frame, so nothing is allocated.
    puffs.buffer.updateRanges.length = 0
    range.count = n * PUFF
    puffs.buffer.updateRanges.push(range)
    if (n) puffs.buffer.needsUpdate = true
  }

  // ---- streaks
  let streakAt = 0
  let streakEnd = 0
  function streak(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    r: number,
    g: number,
    b: number,
    power: number,
    width: number,
    drag: number,
    gravity: number,
    tail: number,
    delay = 0,
  ) {
    const p = streakAt * STREAK,
      o = streaks.data
    streakAt = (streakAt + 1) % STREAKS
    o[p] = x
    o[p + 1] = y
    o[p + 2] = z
    o[p + 3] = now + delay
    o[p + 4] = vx
    o[p + 5] = vy
    o[p + 6] = vz
    o[p + 7] = life
    o[p + 8] = r
    o[p + 9] = g
    o[p + 10] = b
    o[p + 11] = power
    o[p + 12] = width
    o[p + 13] = drag
    o[p + 14] = gravity
    o[p + 15] = tail
    streaks.buffer.needsUpdate = true
    streakEnd = Math.max(streakEnd, now + delay + life)
  }

  // ---- marks
  let markAt = 0
  let markEnd = 0
  function mark(x: number, y: number, z: number, size: number, life: number, kind: 0 | 1 | 2, strength = 1) {
    const p = markAt * MARK,
      o = marks.data
    markAt = (markAt + 1) % MARKS
    const e = size * 0.5
    const land = ground && kind < 2 && Math.abs(y - ground(x, z)) < 1
    o[p] = x
    o[p + 1] = y
    o[p + 2] = z
    o[p + 3] = size
    o[p + 4] = land ? clamp((ground(x + e, z) - ground(x - e, z)) / size, -1.2, 1.2) : 0
    o[p + 5] = land ? clamp((ground(x, z + e) - ground(x, z - e)) / size, -1.2, 1.2) : 0
    o[p + 6] = rnd() * 6.283
    o[p + 7] = now
    o[p + 8] = life
    o[p + 9] = kind
    o[p + 10] = rnd()
    o[p + 11] = strength
    marks.buffer.needsUpdate = true
    markEnd = Math.max(markEnd, now + life)
  }

  // ---- lights: always in the scene so materials never recompile
  const lamps = [0, 1].map(() => {
    const l = new T.PointLight('#ffb066', 0, 420, 1.7)
    root.add(l)
    return { l, power: 0, age: 9, life: 1 }
  })
  function flash(x: number, y: number, z: number, power: number, life: number) {
    const a =
      lamps[0].power * (1 - lamps[0].age / lamps[0].life) < lamps[1].power * (1 - lamps[1].age / lamps[1].life)
        ? lamps[0]
        : lamps[1]
    a.l.position.set(x, y, z)
    a.power = power
    a.age = 0
    a.life = life
  }

  // ---- tumbling debris
  const stone = new T.IcosahedronGeometry(1, 0)
  {
    const p = stone.attributes.position as T.BufferAttribute
    const r = random(9),
      bump = new Map<string, number>()
    for (let i = 0; i < p.count; i++) {
      const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(2)).join()
      if (!bump.has(k)) bump.set(k, 0.55 + r() * 0.7)
      const m = bump.get(k)!
      p.setXYZ(i, p.getX(i) * m, p.getY(i) * m * 0.5, p.getZ(i) * m * 0.8)
    }
    stone.computeVertexNormals()
  }
  const chunks = new T.InstancedMesh(
    stone,
    new T.MeshStandardMaterial({ color: '#4a443d', roughness: 0.95 }),
    CHUNKS,
  )
  chunks.frustumCulled = false
  chunks.instanceMatrix.setUsage(T.DynamicDrawUsage)
  root.add(chunks)
  const C = {
    p: new Float32Array(CHUNKS * 3),
    v: new Float32Array(CHUNKS * 3),
    r: new Float32Array(CHUNKS * 3),
    age: new Float32Array(CHUNKS),
    life: new Float32Array(CHUNKS).fill(-1),
    size: new Float32Array(CHUNKS),
    floor: new Float32Array(CHUNKS),
    smoke: new Float32Array(CHUNKS),
    due: new Float32Array(CHUNKS),
    sink: new Uint8Array(CHUNKS),
  }
  let chunkAt = 0
  function chunk(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    floor: number,
    smoke: number,
    sink: boolean,
  ) {
    const i = chunkAt
    chunkAt = (chunkAt + 1) % CHUNKS
    C.p.set([x, y, z], i * 3)
    C.v.set([vx, vy, vz], i * 3)
    C.r.set([span(-9, 9), span(-9, 9), span(-9, 9)], i * 3)
    C.age[i] = 0
    C.life[i] = span(6, 9)
    C.size[i] = size
    C.floor[i] = floor
    C.smoke[i] = smoke
    C.due[i] = 0
    C.sink[i] = sink ? 1 : 0
  }
  const mat = new T.Matrix4(),
    quat = new T.Quaternion(),
    euler = new T.Euler(),
    where = new T.Vector3(),
    scale = new T.Vector3()
  const none = new T.Matrix4().makeScale(0, 0, 0)
  function moveChunks(dt: number) {
    let any = false
    for (let i = 0; i < CHUNKS; i++) {
      if (C.life[i] < 0) continue
      any = true
      const a = i * 3
      const age = (C.age[i] += dt)
      if (age > C.life[i]) {
        C.life[i] = -1
        chunks.setMatrixAt(i, none)
        continue
      }
      const k = Math.exp(-0.12 * dt)
      C.v[a] *= k
      C.v[a + 1] = C.v[a + 1] * k - 9.8 * dt
      C.v[a + 2] *= k
      C.p[a] += C.v[a] * dt
      C.p[a + 1] += C.v[a + 1] * dt
      C.p[a + 2] += C.v[a + 2] * dt
      const low = C.sink[i] ? -3 : ground ? ground(C.p[a], C.p[a + 2]) : C.floor[i]
      if (C.p[a + 1] < low) {
        if (C.sink[i]) {
          C.life[i] = -1
          chunks.setMatrixAt(i, none)
          continue
        }
        C.p[a + 1] = low
        C.v[a + 1] *= -0.3
        C.v[a] *= 0.55
        C.v[a + 2] *= 0.55
        C.r[a] *= 0.4
        C.r[a + 1] *= 0.4
        C.r[a + 2] *= 0.4
        if (Math.abs(C.v[a + 1]) < 1) C.v[a + 1] = C.r[a] = C.r[a + 1] = C.r[a + 2] = 0
      }
      const s = C.size[i] * smooth(C.life[i], C.life[i] - 0.8, age)
      // Integrated spin is replaced by a decaying angle, which reads the same and cannot drift.
      const q = 1.2 * (1 - Math.exp(-age / 1.2))
      mat.compose(
        where.fromArray(C.p, a),
        quat.setFromEuler(euler.set(C.r[a] * q + i, C.r[a + 1] * q, C.r[a + 2] * q)),
        scale.setScalar(s),
      )
      chunks.setMatrixAt(i, mat)
      if (C.smoke[i] > 0 && age < C.smoke[i]) {
        C.due[i] -= dt * Math.hypot(C.v[a], C.v[a + 1], C.v[a + 2])
        for (let n = 0; n < 4 && C.due[i] <= 0; n++) {
          C.due[i] += C.size[i] * 1.3
          const g = 1 - age / C.smoke[i]
          draft(
            C.p[a] - C.v[a] * dt * n * 0.25,
            C.p[a + 1] - C.v[a + 1] * dt * n * 0.25,
            C.p[a + 2] - C.v[a + 2] * dt * n * 0.25,
          )
          d.s0 = C.size[i] * 0.9
          d.s1 = C.size[i] * 3.4 * (0.4 + g * 0.6)
          d.life = span(1.1, 2)
          d.drag = 2
          d.alpha = 0.62 * g
          d.f0 = 3
          d.lift = 0.6
          d.heat = age < 0.35 ? 0.8 : 0
          d.cool = 0.12
          tint(0.13, 0.12, 0.11)
          emit()
        }
      }
    }
    chunks.visible = any
    if (any) chunks.instanceMatrix.needsUpdate = true
  }

  // ---- blasts
  const dir = new T.Vector3()
  function hemisphere(low: number) {
    const y = low + (1 - low) * rnd(),
      a = rnd() * 6.283,
      h = Math.sqrt(Math.max(0, 1 - y * y))
    return dir.set(Math.cos(a) * h, y, Math.sin(a) * h)
  }
  /** Outer side facing the sun is bright, the far side sits in the cloud's own shadow. */
  const shadeOf = (x: number, y: number, z: number) =>
    clamp(0.62 + 0.45 * (x * L.sunDir.value.x + y * L.sunDir.value.y + z * L.sunDir.value.z), 0.18, 1)

  function sparks(x: number, y: number, z: number, n: number, speed: number, size: number) {
    for (let i = 0; i < n; i++) {
      const v = hemisphere(-0.05),
        s = speed * (0.35 + rnd() * rnd() * 1.4)
      streak(
        x,
        y,
        z,
        v.x * s,
        v.y * s,
        v.z * s,
        span(0.5, 1.7),
        1,
        span(0.3, 0.55),
        0.06,
        span(2, 6),
        size,
        span(0.7, 1.6),
        9.8,
        0.035,
      )
    }
  }
  function fireball(x: number, y: number, z: number, R: number, floor: number, air: boolean, soot: number) {
    const big = clamp(R / 20, 0.12, 1.6),
      slow = 0.45 + 0.55 * big
    const n = Math.round(14 + 24 * Math.min(1, big))
    for (let i = 0; i < n; i++) {
      const v = hemisphere(air ? -1 : -0.02),
        s = R * span(1.3, 3.3) * (air ? 0.8 : 1)
      draft(x + v.x * R * 0.12, y + v.y * R * 0.12, z + v.z * R * 0.12)
      d.vx = v.x * s
      d.vy = v.y * s * (air ? 1 : 0.95) + (air ? 0 : R * 0.35)
      d.vz = v.z * s
      d.drag = 3.6
      d.lift = R * span(0.35, 0.95)
      d.s0 = R * 0.17
      d.s1 = R * span(0.36, 0.66)
      d.grow = 6
      d.heat = span(1.0, 1.36)
      d.cool = slow * span(0.65, 1.75)
      d.life = slow * span(3.6, 6.6)
      d.floor = floor
      d.soft = R * 0.12
      d.shade = shadeOf(v.x, v.y, v.z)
      d.f0 = span(0, 2)
      d.f1 = 13
      d.spin = span(-0.7, 0.7)
      const k = soot * span(0.8, 1.3)
      tint(k, k * 0.93, k * 0.86)
      d.rise = 0.02
      emit()
    }
    glow(x, y + R * 0.3, z, R * 3.4, 0.09, 16, 1, 0.84, 0.62)
    glow(x, y + R * 0.35, z, R * 3.4, 0.7 * slow, 2.2, 1, 0.42, 0.12)
  }
  /** Smoke that keeps climbing out of the burnt spot. */
  function column(
    x: number,
    y: number,
    z: number,
    R: number,
    n: number,
    over: number,
    floor: number,
    shadeOfGrey: number,
  ) {
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.283,
        r = R * 0.34 * Math.sqrt(rnd()),
        k = i / n
      draft(x + Math.cos(a) * r, y + R * 0.12, z + Math.sin(a) * r)
      d.age = -k * k * over - 0.1
      d.vx = Math.cos(a) * R * 0.14
      d.vz = Math.sin(a) * R * 0.14
      d.vy = R * span(0.9, 1.6) * (1 - k * 0.72)
      d.drag = 0.42
      d.lift = R * 0.1 * (1 - k * 0.8)
      d.s0 = R * lerp(0.2, 0.12, k)
      d.s1 = R * span(0.62, 0.95) * (1 - k * 0.4)
      d.grow = 0.42
      d.life = span(8, 13) * (0.75 + 0.25 * Math.min(1, R / 20))
      d.heat = 0.95 * (1 - k * 1.3)
      d.cool = 0.5
      d.rise = 0.25
      d.f0 = 1
      d.f1 = 13
      d.floor = floor
      d.soft = R * 0.1
      d.fade = 0.45
      d.shade = shadeOf(Math.cos(a) * 0.9, 0.35, Math.sin(a) * 0.9)
      const g = shadeOfGrey * span(0.75, 1.35)
      tint(g, g * 0.94, g * 0.88)
      emit()
    }
  }
  function dust(x: number, y: number, z: number, R: number, concrete: boolean) {
    const c = concrete ? [0.33, 0.29, 0.24] : [0.3, 0.23, 0.16]
    const n = Math.round(24 + 44 * Math.min(1, R / 20))
    for (let i = 0; i < n; i++) {
      const a = ((i + rnd()) / n) * 6.283,
        v = R * span(1.2, 5.2),
        cx = Math.cos(a),
        cz = Math.sin(a)
      draft(x + cx * R * 0.2, y + R * 0.04, z + cz * R * 0.2)
      d.vx = cx * v
      d.vz = cz * v
      d.vy = R * span(0.05, 0.35)
      d.drag = 2.7
      d.s0 = R * 0.12
      d.s1 = R * span(0.3, 0.62)
      d.grow = 2.2
      d.stretch = 1.5
      d.life = span(2.6, 5.5) * (0.5 + 0.5 * Math.min(1, R / 20))
      d.alpha = span(0.22, 0.46)
      d.floor = y
      d.soft = R * 0.2
      d.f0 = span(6, 10)
      d.f1 = 15
      d.fade = 0.12
      d.shade = shadeOf(cx, 0.3, cz)
      d.lift = R * 0.012
      const k = span(0.8, 1.15)
      tint(c[0] * k, c[1] * k, c[2] * k)
      emit()
    }
    // Fingers of thrown soil: each jet is a line of puffs that left at different speeds.
    const jets = Math.round(6 + 14 * Math.min(1, R / 20))
    for (let j = 0; j < jets; j++) {
      const a = rnd() * 6.283,
        up = span(0.5, 0.98),
        h = Math.sqrt(1 - up * up),
        v = R * span(0.9, 3.2),
        thick = span(0.35, 1),
        dim = span(0.2, 0.55)
      for (let i = 0; i < 9; i++) {
        const s = v * (0.3 + 0.7 * (i / 8) + span(-0.03, 0.03))
        draft(x + span(-0.1, 0.1) * R, y, z + span(-0.1, 0.1) * R)
        d.vx = Math.cos(a) * h * s
        d.vy = up * s
        d.vz = Math.sin(a) * h * s
        d.drag = 0.5
        d.lift = -9.8
        d.blow = 0.5
        d.s0 = R * 0.05
        d.s1 = R * lerp(0.2, 0.035, i / 8) * thick
        d.grow = 1.3
        d.life = span(1.1, 2.9)
        d.f0 = span(9, 12)
        d.f1 = 15
        d.alpha = span(0.3, 0.7)
        d.fade = 0.05
        d.rise = 0.3
        d.floor = y
        d.stretch = 3.2
        d.soft = R * 0.05
        const k = dim * span(0.8, 1.2)
        tint(c[0] * k, c[1] * k, c[2] * k)
        emit()
      }
    }
  }
  /** Thin brown-grey air left over the spot, drifting off downwind long after the smoke has risen. */
  function linger(x: number, y: number, z: number, R: number, floor: number) {
    for (let i = 0, n = Math.round(4 + 8 * Math.min(1, R / 20)); i < n; i++) {
      const a = rnd() * 6.283,
        r = R * 1.3 * Math.sqrt(rnd())
      draft(x + Math.cos(a) * r, y + R * span(0.15, 0.9), z + Math.sin(a) * r)
      d.age = -span(0.8, 3)
      d.vx = Math.cos(a) * R * 0.07
      d.vz = Math.sin(a) * R * 0.07
      d.drag = 0.4
      d.blow = 0.45
      d.s0 = R * 0.45
      d.s1 = R * span(0.75, 1.15)
      d.grow = 0.2
      d.life = span(15, 26)
      d.rise = 2.5
      d.f0 = 8
      d.f1 = 14
      d.fade = 0.2
      d.alpha = span(0.2, 0.34)
      d.floor = floor
      d.soft = R * 0.4
      d.shade = shadeOf(Math.cos(a), 0.5, Math.sin(a))
      tint(0.19, 0.17, 0.145)
      emit()
    }
  }
  /** Tall ragged column: a thin core, many separate jets that peel off, a low ring of surge, then mist that hangs and drifts. */
  function splash(x: number, z: number, R: number) {
    const k = Math.min(1, R / 20),
      up = Math.sqrt(R),
      hold = 0.45 + 0.55 * k
    const water = (low: number, high: number) => {
      const c = Math.min(0.92, span(low, high) * (L.sunCol.value.g < 0.6 ? 2 : 1.4))
      tint(c * 0.93, c * 0.985, c)
    }
    const core = Math.round(16 + 22 * k)
    for (let i = 0; i < core; i++) {
      const a = rnd() * 6.283,
        v = up * lerp(3.2, 10.4, (i + rnd()) / core),
        lean = span(0, 0.07)
      draft(x + Math.cos(a) * R * 0.1 * rnd(), 0.2, z + Math.sin(a) * R * 0.1 * rnd())
      d.vx = Math.cos(a) * lean * v
      d.vz = Math.sin(a) * lean * v
      d.vy = v
      d.drag = 0.34
      d.lift = -9.8
      d.blow = 0.3
      d.s0 = R * 0.05
      d.s1 = R * span(0.17, 0.32)
      d.grow = 0.85
      d.life = span(2.6, 4.6) * hold
      d.f0 = span(8, 10)
      d.f1 = 15
      d.fade = 0.02
      d.stretch = 2.6
      d.floor = 0
      d.soft = R * 0.06
      d.alpha = span(0.45, 0.8)
      d.shade = shadeOf(Math.cos(a) * 0.9, -0.1, Math.sin(a) * 0.9)
      water(0.2, 0.5)
      emit()
    }
    // Jets: puffs that left together at different speeds, so each one draws out into a tapering finger.
    const jets = Math.round(7 + 19 * k)
    for (let j = 0; j < jets; j++) {
      const a = rnd() * 6.283,
        lean = 0.05 + 0.5 * rnd() ** 1.4,
        v = up * span(5.4, 11) * (1 - lean * 0.75),
        thick = span(0.4, 1),
        side = shadeOf(Math.cos(a) * 0.9, 0.3, Math.sin(a) * 0.9)
      for (let i = 0; i < 8; i++) {
        const q = i / 7,
          s = v * (0.34 + 0.66 * q + span(-0.05, 0.05))
        draft(x + Math.cos(a) * R * 0.1, 0.2, z + Math.sin(a) * R * 0.1)
        d.vx = Math.cos(a) * lean * s
        d.vz = Math.sin(a) * lean * s
        d.vy = s
        d.drag = 0.4
        d.lift = -9.8
        d.blow = 0.45
        d.s0 = R * 0.025
        d.s1 = R * lerp(0.17, 0.045, q) * thick
        d.grow = 0.9
        d.life = span(1.7, 3.6) * hold
        d.f0 = span(9, 12)
        d.f1 = 15
        d.fade = 0.02
        d.stretch = 3.4
        d.floor = 0
        d.soft = R * 0.04
        d.alpha = span(0.4, 0.85)
        d.shade = side
        water(0.26, 0.62)
        emit()
      }
    }
    // Surge racing out along the surface
    const ring = Math.round(16 + 34 * k)
    for (let i = 0; i < ring; i++) {
      const a = ((i + rnd()) / ring) * 6.283,
        v = R * span(0.9, 2.9)
      draft(x + Math.cos(a) * R * 0.2, 0.25, z + Math.sin(a) * R * 0.2)
      d.vx = Math.cos(a) * v
      d.vz = Math.sin(a) * v
      d.vy = R * span(0.05, 0.3)
      d.drag = 1.8
      d.lift = -1.6
      d.s0 = R * 0.05
      d.s1 = R * span(0.12, 0.27)
      d.grow = 1.5
      d.stretch = 1.7
      d.life = span(1.5, 3.6) * hold
      d.f0 = span(8, 11)
      d.f1 = 15
      d.alpha = span(0.18, 0.42)
      d.floor = 0
      d.soft = R * 0.1
      d.fade = 0.05
      d.shade = shadeOf(Math.cos(a), 0.3, Math.sin(a))
      water(0.3, 0.55)
      emit()
    }
    // Mist left hanging after the water has fallen back
    for (let i = 0, n = Math.round(3 + 11 * k); i < n; i++) {
      const a = rnd() * 6.283,
        h = rnd()
      draft(x + Math.cos(a) * R * 0.25, R * (0.2 + 1.7 * h), z + Math.sin(a) * R * 0.25)
      d.age = -span(0.6, 1.5) * hold
      d.vx = Math.cos(a) * R * 0.09
      d.vz = Math.sin(a) * R * 0.09
      d.vy = R * 0.02
      d.lift = -0.35
      d.drag = 0.5
      d.blow = 0.8
      d.s0 = R * 0.3
      d.s1 = R * span(0.55, 0.95)
      d.grow = 0.5
      d.life = span(4, 7.5) * hold
      d.rise = 1.1
      d.f0 = 9
      d.f1 = 15
      d.fade = 0.1
      d.alpha = span(0.1, 0.22)
      d.floor = 0
      d.soft = R * 0.3
      water(0.42, 0.55)
      emit()
    }
    // Droplets
    const glint = L.skyCol.value.g * 0.8 + L.sunCol.value.g * 0.25
    for (let i = 0, n = Math.round(20 + 70 * k); i < n; i++) {
      const v = hemisphere(0.62),
        s = up * span(4, 10.5)
      streak(
        x,
        0.3,
        z,
        v.x * s,
        v.y * s,
        v.z * s,
        span(1.1, 2.7),
        glint,
        glint,
        glint,
        span(0.12, 0.4),
        0.022 * up,
        0.25,
        9.8,
        0.035,
      )
    }
    mark(x, 0.1, z, R * 1.25, 11, 2, 0.8)
    if (R > 5) mark(x, 0.12, z, R * 2.3, 16, 2, 0.4)
  }

  function explode(at: T.Vector3, type: Blast, surface: 'ground' | 'water' | 'air' | 'concrete') {
    const R = blastRadius[type],
      { x, z } = at
    const air = surface === 'air',
      water = surface === 'water',
      concrete = surface === 'concrete'
    const y = water ? 0 : at.y,
      floor = air ? -1e5 : y
    if (type === 'cannon') {
      if (water) return splash(x, z, 2.2)
      glow(x, y + 0.3, z, 3, 0.07, 14, 1, 0.8, 0.5)
      sparks(x, y + 0.1, z, 7, 16, 0.02)
      if (!air) {
        const c = concrete ? 0.45 : 0.32
        for (let i = 0; i < 7; i++) {
          const v = hemisphere(0.3),
            s = span(3, 11)
          draft(x, y + 0.1, z)
          d.vx = v.x * s
          d.vy = v.y * s
          d.vz = v.z * s
          d.drag = 3
          d.s0 = 0.25
          d.s1 = span(0.9, 1.9)
          d.grow = 3
          d.life = span(0.8, 1.9)
          d.alpha = 0.7
          d.f0 = 2
          d.floor = y
          d.soft = 0.3
          tint(c, c * (concrete ? 0.97 : 0.82), c * (concrete ? 0.93 : 0.62))
          emit()
        }
        mark(x, y + 0.03, z, 0.8, 40, 0, 0.8)
      } else fireball(x, y, z, 1.4, floor, true, 0.1)
      return
    }
    flash(x, y + R * 0.5, z, R * R * (water ? 160 : 420), 0.25 + R * 0.028)
    if (water) {
      glow(x, 2, z, R * 1.6, 0.16, 7, 1, 0.75, 0.5)
      splash(x, z, R)
      sparks(x, 1, z, 14, R * 2.5, 0.05)
      return
    }
    fireball(
      x,
      y + (air ? 0 : R * 0.08),
      z,
      type === 'fuel' ? R : R * 0.92,
      floor,
      air,
      type === 'fuel' ? 0.045 : 0.09,
    )
    sparks(x, y + R * 0.1, z, Math.round(R * 3.6), R * 3.4, 0.03 + R * 0.0032)
    const bits = Math.round(5 + Math.min(R, 20) * 0.95)
    for (let i = 0; i < bits; i++) {
      const v = hemisphere(air ? -0.3 : 0.3),
        s = R * span(0.7, 2.2) + 5
      chunk(
        x,
        y + 0.5,
        z,
        v.x * s,
        v.y * s * 1.1,
        v.z * s,
        span(0.1, 0.36) * Math.sqrt(R / 6) * (rnd() < 0.15 ? 1.9 : 1),
        y,
        i % 3 === 0 ? span(1.1, 2.6) : 0,
        false,
      )
    }
    if (air) {
      column(x, y, z, R * 0.5, 6, 0.4, -1e5, 0.14)
      return
    }
    dust(x, y, z, R, concrete)
    column(
      x,
      y,
      z,
      R,
      type === 'fuel' ? 40 : type === 'small' ? 16 : 40,
      type === 'fuel' ? 12 : type === 'small' ? 5 : 10,
      floor,
      type === 'fuel' ? 0.05 : 0.13,
    )
    linger(x, y, z, R, floor)
    // A wide faint burn with a darker seat in the middle of it.
    mark(x, y + 0.06, z, R * 2.1, 240, 0, 0.75)
    mark(x, y + 0.08, z, R * 0.85, 240, 0)
  }

  // ---- lasting fires
  const fires = Array.from({ length: 24 }, () => ({
    x: 0,
    y: 0,
    z: 0,
    size: 1,
    left: 0,
    age: 0,
    flame: 0,
    smoke: 0,
    id: 0,
  }))
  let fireId = 0
  function burn(at: T.Vector3, size: number, seconds: number) {
    let e = fires[0]
    for (const c of fires) if (c.left < e.left) e = c
    e.x = at.x
    e.y = at.y
    e.z = at.z
    e.size = Math.max(0.3, size)
    e.left = seconds
    e.age = e.flame = e.smoke = 0
    const id = (e.id = ++fireId)
    return () => {
      if (e.id === id) e.left = Math.min(e.left, 0)
    }
  }
  function moveFires(dt: number) {
    for (const e of fires) {
      if (e.left <= 0) continue
      e.left -= dt
      e.age += dt
      const s = e.size,
        power = Math.min(1, e.age / 0.8) * clamp(e.left / 3)
      const far = Math.hypot(e.x - eye.x, e.y - eye.y, e.z - eye.z)
      const detail = clamp(1.25 - far / (900 + s * 120), 0.35, 1)
      e.flame -= dt * 15 * detail
      while (e.flame < 0) {
        e.flame++
        const a = rnd() * 6.283,
          r = s * 0.5 * Math.sqrt(rnd())
        draft(e.x + Math.cos(a) * r, e.y + s * 0.08, e.z + Math.sin(a) * r)
        d.vx = -Math.cos(a) * s * 0.18
        d.vz = -Math.sin(a) * s * 0.18
        d.vy = s * span(0.45, 0.9) + 1.2
        d.drag = 0.7
        d.lift = s * 0.5
        d.blow = 0.7
        d.s0 = s * 0.26
        d.s1 = s * span(0.34, 0.6)
        d.grow = 1.6
        d.life = span(0.8, 1.6)
        d.heat = span(0.85, 1.22) * power
        d.cool = d.life * 0.72
        d.rise = 0.12
        d.f0 = 2
        d.f1 = 12
        d.alpha = 0.85
        d.floor = e.y
        d.soft = s * 0.15
        d.stretch = 1.6
        d.fade = 0.4
        tint(0.06, 0.05, 0.045)
        emit()
        if (rnd() < 0.3)
          streak(
            d.x,
            d.y + s * 0.4,
            d.z,
            wind.x * 0.6 + span(-1, 1) * s * 0.3,
            s * span(0.6, 1.4) + 2,
            wind.z * 0.6 + span(-1, 1) * s * 0.3,
            span(1, 2.4),
            1,
            0.42,
            0.1,
            4 * power,
            0.02 + s * 0.004,
            0.2,
            -1.2,
            0.03,
          )
      }
      e.smoke -= dt * 4.2 * detail
      while (e.smoke < 0) {
        e.smoke++
        const a = rnd() * 6.283,
          r = s * 0.35 * rnd()
        draft(e.x + Math.cos(a) * r, e.y + s * 0.75, e.z + Math.sin(a) * r)
        d.vy = s * span(0.6, 0.95) + 3
        d.vx = wind.x * 0.4 + span(-0.4, 0.4) * s
        d.vz = wind.z * 0.4 + span(-0.4, 0.4) * s
        d.drag = 0.16
        d.lift = 0.25 + s * 0.03
        d.s0 = s * 0.38
        d.s1 = s * span(1.7, 2.7)
        d.grow = 0.17 / Math.sqrt(detail)
        d.life = span(11, 17)
        d.rise = 0.7
        d.f0 = 1
        d.f1 = 13
        d.alpha = span(0.55, 0.92) * power
        d.fade = 0.35
        d.floor = e.y
        d.soft = s * 0.1
        d.heat = 0.75 * power
        d.cool = 0.5
        d.shade = shadeOf(Math.cos(a) * 0.9, 0.2, Math.sin(a) * 0.9)
        const g = span(0.05, 0.095)
        tint(g, g * 0.95, g * 0.91)
        emit()
      }
    }
  }

  // ---- trails
  const slots = Array.from({ length: TRAILS }, () => ({ used: 0, count: 0, live: false }))
  function slot() {
    let best = 0
    for (let i = 1; i < TRAILS; i++)
      if (slots[i].live === slots[best].live ? slots[i].used < slots[best].used : !slots[i].live) best = i
    const s = slots[best]
    s.count = 0
    s.live = true
    s.used = now
    for (let i = 0; i < TRAIL_POINTS; i++) ribbons.data[(best * TRAIL_POINTS + i) * POINT + 5] = -1
    return best
  }
  let ribbonUsed = -1e9
  const write = (
    k: number,
    x: number,
    y: number,
    z: number,
    born: number,
    arc: number,
    kind: number,
    seed: number,
    strength: number,
  ) => {
    const p = (k * TRAIL_POINTS + slots[k].count++) * POINT,
      o = ribbons.data
    o[p] = x
    o[p + 1] = y
    o[p + 2] = z
    o[p + 3] = born
    o[p + 4] = arc
    o[p + 5] = kind
    o[p + 6] = seed
    o[p + 7] = strength
    slots[k].used = ribbonUsed = now
    ribbons.buffer.needsUpdate = true
  }
  function trail(name: 'missile' | 'sam' | 'damage') {
    const kind = name === 'missile' ? 0 : name === 'sam' ? 1 : 2
    const step = [7, 9, 7][kind]
    const last = new T.Vector3()
    const seed = rnd()
    let k = -1,
      arc = 0,
      open = true
    const stamp = generation
    return {
      add(at: T.Vector3) {
        if (!open || stamp !== generation) return
        if (k < 0) {
          k = slot()
          write(k, at.x, at.y, at.z, now, 0, kind, seed, 0)
          last.copy(at)
          return
        }
        const gap = last.distanceTo(at)
        // The newest point rides on the nozzle; a fresh one is laid every few metres.
        const p = (k * TRAIL_POINTS + slots[k].count - 1) * POINT
        if (gap < step || slots[k].count < 2) {
          if (slots[k].count < 2) write(k, at.x, at.y, at.z, now, arc + gap, kind, seed, 1)
          else {
            ribbons.data[p] = at.x
            ribbons.data[p + 1] = at.y
            ribbons.data[p + 2] = at.z
            ribbons.data[p + 3] = now
            ribbons.data[p + 4] = arc + gap
            slots[k].used = ribbonUsed = now
            ribbons.buffer.needsUpdate = true
          }
        } else {
          arc += gap
          ribbons.data[p] = at.x
          ribbons.data[p + 1] = at.y
          ribbons.data[p + 2] = at.z
          ribbons.data[p + 3] = now
          ribbons.data[p + 4] = arc
          if (slots[k].count >= TRAIL_POINTS) {
            // Slot is full: carry its last three points into a fresh one so the ribbon has no gap.
            const from = k
            slots[from].live = false
            k = slot()
            for (let i = 3; i > 0; i--) {
              const q = (from * TRAIL_POINTS + TRAIL_POINTS - i) * POINT,
                o = ribbons.data
              write(k, o[q], o[q + 1], o[q + 2], o[q + 3], o[q + 4], kind, seed, i === 3 ? 0 : o[q + 7])
            }
          }
          write(k, at.x, at.y, at.z, now, arc, kind, seed, 1)
          last.copy(at)
        }
        // Billboards near the nozzle hide the ribbon when it is seen end-on.
        if (kind < 2) {
          glow(at.x, at.y, at.z, kind ? 5 : 3.2, 0.05, 9, 1, 0.72, 0.4)
          draft(at.x, at.y, at.z)
          d.s0 = kind ? 0.9 : 0.5
          d.s1 = kind ? 3.4 : 1.9
          d.grow = 3
          d.life = 1.1
          d.f0 = 3
          d.alpha = 0.55
          d.heat = 1.1
          d.cool = 0.07
          d.fade = 0.1
          tint(0.8, 0.8, 0.79)
          emit()
        } else {
          draft(at.x, at.y, at.z)
          d.s0 = 0.5
          d.s1 = 2.8
          d.grow = 2
          d.life = 1.2
          d.f0 = 2
          d.alpha = 0.7
          d.heat = 1.05
          d.cool = 0.14
          d.fade = 0.2
          tint(0.07, 0.065, 0.06)
          emit()
        }
      },
      end() {
        if (open && k >= 0 && stamp === generation) slots[k].live = false
        open = false
      },
    }
  }

  // ---- flares
  const flares = Array.from({ length: 32 }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, left: 0, due: 0 }))
  let flareAt = 0
  function flare(at: T.Vector3, v: T.Vector3) {
    const e = flares[flareAt]
    flareAt = (flareAt + 1) % flares.length
    e.x = at.x
    e.y = at.y
    e.z = at.z
    e.vx = v.x
    e.vy = v.y
    e.vz = v.z
    e.left = span(3.6, 4.6)
    e.due = 0
  }
  function moveFlares(dt: number) {
    for (const e of flares) {
      if (e.left <= 0) continue
      e.left -= dt
      const k = Math.exp(-0.75 * dt)
      e.vx = wind.x + (e.vx - wind.x) * k
      e.vy = e.vy * k - 7.5 * dt
      e.vz = wind.z + (e.vz - wind.z) * k
      e.x += e.vx * dt
      e.y += e.vy * dt
      e.z += e.vz * dt
      const p = Math.min(1, e.left / 0.7) * span(0.8, 1.15)
      const m = Math.hypot(e.vx, e.vy, e.vz) || 1
      // One-frame streak and glow, redrawn every frame at the burning tip.
      streak(
        e.x - e.vx * 0.02,
        e.y - e.vy * 0.02,
        e.z - e.vz * 0.02,
        e.vx,
        e.vy,
        e.vz,
        Math.max(dt * 1.5, 0.02),
        1,
        0.9,
        0.78,
        30 * p,
        0.32,
        0,
        0,
        Math.min(0.05, 3 / m),
      )
      glow(e.x, e.y, e.z, 7 * p, Math.max(dt * 1.6, 0.02), 9, 1, 0.74, 0.46)
      e.due -= Math.max(m, 12) * dt
      while (e.due < 0) {
        const back = -e.due / m
        e.due += 1.5
        draft(e.x - e.vx * back, e.y - e.vy * back, e.z - e.vz * back)
        d.s0 = 0.35
        d.s1 = span(1.4, 2.4)
        d.grow = 1.1
        d.life = span(2.4, 4.4)
        d.f0 = 3
        d.alpha = 0.5
        d.heat = 0.9
        d.cool = 0.08
        d.fade = 0.15
        tint(0.84, 0.84, 0.84)
        emit()
      }
    }
  }

  function tracer(a: T.Vector3, b: T.Vector3, seconds: number, colour = '#ffb45c') {
    const t = Math.max(seconds, 0.01)
    paint.set(colour)
    const speed = a.distanceTo(b) / t
    streak(
      a.x,
      a.y,
      a.z,
      (b.x - a.x) / t,
      (b.y - a.y) / t,
      (b.z - a.z) / t,
      t,
      paint.r,
      paint.g,
      paint.b,
      16,
      0.075,
      0,
      0,
      clamp(9 / speed, 0.008, 0.06),
    )
  }

  function wound(at: T.Vector3, v: T.Vector3, size: number) {
    const s = clamp(size, 0.15, 1),
      m = Math.hypot(v.x, v.y, v.z) || 1
    const low = ground ? ground(at.x, at.z) : at.y - 1.2
    for (let i = 0; i < 9 + 12 * s; i++) {
      const w = hemisphere(-0.6),
        p = span(1, 4.2) * (0.6 + 0.5 * s)
      draft(at.x, at.y, at.z)
      d.vx = (v.x / m) * p + w.x * 0.9
      d.vy = (v.y / m) * p + w.y * 0.8 + 0.5
      d.vz = (v.z / m) * p + w.z * 0.9
      d.drag = 3
      d.lift = -7
      d.blow = 0.1
      d.s0 = 0.02
      d.s1 = span(0.03, 0.14) * (0.6 + 0.5 * s)
      d.grow = 5
      d.life = span(0.28, 0.6)
      d.f0 = 5
      d.f1 = 15
      d.alpha = 0.9
      d.fade = 0.1
      d.stretch = 1.7
      d.floor = low
      d.soft = 0.05
      tint(0.16, 0.007, 0.007)
      emit()
    }
    mark(at.x + (v.x / m) * 0.5, low + 0.025, at.z + (v.z / m) * 0.5, 0.3 + 0.55 * s, 16, 1)
  }

  // ---- rain
  let wet = 0
  const speedOf = new T.Vector3(),
    fall = new T.Vector3(),
    shift = rains.u.shift.value as T.Vector3
  const base = new T.Vector3()
  let lensWide = 1
  function rain(amount: number, v: T.Vector3) {
    wet = clamp(amount)
    speedOf.copy(v)
  }
  function moveRain(dt: number) {
    rains.mesh.visible = wet > 0.01
    if (!rains.mesh.visible) return
    fall.set(wind.x * 0.8, -9.5, wind.z * 0.8)
    base.addScaledVector(fall, dt)
    // 1820 = 26 * 70, so wrapping never makes either layer of drops jump.
    base.set(base.x % 1820, base.y % 1820, base.z % 1820)
    shift.set((base.x - eye.x) % 1820, (base.y - eye.y) % 1820, (base.z - eye.z) % 1820)
    const s = (rains.u.streak.value as T.Vector3).copy(fall).sub(speedOf)
    const m = s.length()
    // A long lens magnifies each streak, so it is drawn shorter there.
    s.multiplyScalar((clamp(m * 0.045, 0.35, 6) * lensWide) / Math.max(m, 0.1))
    rains.u.amount.value = 0.45 + 0.55 * wet
    rains.g.instanceCount = Math.round(RAIN * wet)
  }

  function relight() {
    const p = sky.state.preset
    L.sunDir.value.copy(sky.state.direction)
    L.sunCol.value.set(p.colour).multiplyScalar(p.power * 0.36)
    L.skyCol.value
      .set(p.fog)
      .multiplyScalar(p.env * (1.7 + p.rain * 1.8))
      .addScalar(sky.state.flash * 0.35)
    const grey = (L.skyCol.value.r + L.skyCol.value.g + L.skyCol.value.b) / 3
    L.skyCol.value.lerp(paint.setRGB(grey, grey, grey), 0.45)
    L.bounce.value.set(p.fog).multiplyScalar(p.env * 0.4)
    // Same heading as the swell in sea.ts.
    wind.set(-0.59, 0, 0.81).multiplyScalar(3.2 + 4.2 * p.wind)
  }

  const setLamp = (a: (typeof lamps)[number], i: number) => {
    const p = a.l.position
    L.lamps.value[i].set(p.x, p.y, p.z, a.l.intensity * 0.02)
  }

  let generation = 0
  function clear() {
    generation++
    S.life.fill(-1)
    C.life.fill(-1)
    for (let i = 0; i < CHUNKS; i++) chunks.setMatrixAt(i, none)
    streaks.data.fill(0)
    marks.data.fill(0)
    ribbons.data.fill(0)
    for (let i = 5; i < ribbons.data.length; i += POINT) ribbons.data[i] = -1
    streaks.buffer.needsUpdate =
      marks.buffer.needsUpdate =
      ribbons.buffer.needsUpdate =
      chunks.instanceMatrix.needsUpdate =
        true
    for (const s of slots) {
      s.live = false
      s.used = 0
      s.count = 0
    }
    for (const e of fires) {
      e.left = 0
      e.id = 0
    }
    for (const e of flares) e.left = 0
    for (const l of lamps) {
      l.power = 0
      l.l.intensity = 0
    }
    cursor = streakAt = markAt = chunkAt = flareAt = 0
    streakEnd = markEnd = ribbonUsed = -1e9
    now = 0
    wet = 0
    puffs.g.instanceCount = 0
    puffs.mesh.visible =
      streaks.mesh.visible =
      marks.mesh.visible =
      ribbons.mesh.visible =
      rains.mesh.visible =
      chunks.visible =
        false
  }
  clear()
  relight()

  return {
    root,
    explode,
    burn,
    tracer,
    trail,
    flare,
    wound,
    rain,
    update(step, camera, lines = renderer.domElement.height) {
      const dt = Math.min(step, 0.1)
      now += dt
      camera.updateMatrixWorld()
      eye.setFromMatrixPosition(camera.matrixWorld)
      relight()
      moveFires(dt)
      moveFlares(dt)
      moveChunks(dt)
      movePuffs(dt, camera)
      lensWide = clamp(1.6 / camera.projectionMatrix.elements[5], 0.04, 1)
      moveRain(dt)
      for (const a of lamps) {
        a.age += dt
        const k = clamp(1 - a.age / a.life)
        a.l.intensity = a.power * k * k * (0.85 + 0.15 * Math.sin(now * 61))
      }
      lamps.forEach(setLamp)
      const pixel = 2 / (camera.projectionMatrix.elements[5] * lines)
      streaks.u.now.value = marks.u.now.value = ribbons.u.now.value = now
      streaks.u.pixel.value = rains.u.pixel.value = pixel * 0.6
      ;(ribbons.u.wind.value as T.Vector3).copy(wind)
      streaks.mesh.visible = now < streakEnd
      marks.mesh.visible = now < markEnd
      ribbons.mesh.visible = now < ribbonUsed + 20
    },
    clear,
    dispose() {
      clear()
      root.removeFromParent()
      for (const m of [puffs.mesh, streaks.mesh, marks.mesh, ribbons.mesh, rains.mesh, chunks]) {
        m.geometry.dispose()
        ;(m.material as T.Material).dispose()
      }
      chunks.dispose()
      for (const l of lamps) l.l.dispose()
      noise.dispose()
      book.dispose()
    },
  }
}
