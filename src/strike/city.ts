/** Port Amara: an invented tropical island port. Layout in city/plan.ts, looks in the sibling files. */
import * as T from 'three'
import type { City, Context, Target } from './contract'
import { parkedCars } from './driving'
import { clamp, random, smooth } from './util'
import { makeBuildings } from './city/buildings'
import { EXTENT, KERB, QUAY, Style, depth, makePlan } from './city/plan'
import { Kit, craneParts, fuelModel, makeProps } from './city/props'
import { makeShared } from './city/shared'
import { makeStreets } from './city/streets'

const CHUNKS = 90,
  WRECKS = 60,
  FALL = 2.7
const mound = (x: number, z: number) => {
  const r = Math.max(Math.abs(x), Math.abs(z)) * 0.6 + Math.hypot(x, z) * 0.4
  return (
    Math.max(0, 1 - Math.pow(r, 1.7)) * (0.72 + 0.28 * Math.sin(x * 5.3 + 1) * Math.cos(z * 4.7)) +
    0.09 * Math.abs(Math.sin(x * 17 + z * 9)) * smooth(1.05, 0.7, r)
  )
}
function heap() {
  const k = new Kit(),
    n = 20,
    rnd = random(77),
    at = (i: number, j: number) => {
      const x = (i / n) * 2 - 1,
        z = (j / n) * 2 - 1
      return [x, mound(x, z) - 0.02, z]
    }
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const g = 0.17 + rnd() * 0.17,
        c = rnd() < 0.14 ? [0.27, 0.13, 0.08] : [g * 1.06, g, g * 0.9]
      k.tri(at(i, j), at(i, j + 1), at(i + 1, j + 1), c, 9)
      k.tri(at(i, j), at(i + 1, j + 1), at(i + 1, j), c, 9)
    }
  return k.geometry()
}
function shoreTexture() {
  const n = 1024,
    half = 512,
    coarse = new Float32Array(half * half),
    out = new Uint8Array(n * n * 4),
    m = EXTENT / half
  for (let j = 0, i = 0; j < half; j++)
    for (let k = 0; k < half; k++, i++)
      coarse[i] = depth((k + 0.5) * m - EXTENT / 2, (j + 0.5) * m - EXTENT / 2)
  for (let j = 0, i = 0; j < n; j++) {
    const y = clamp((j + 0.5) / 2 - 0.5, 0, half - 1.001),
      b = y | 0,
      fy = y - b
    for (let k = 0; k < n; k++, i += 4) {
      const x = clamp((k + 0.5) / 2 - 0.5, 0, half - 1.001),
        a = x | 0,
        fx = x - a,
        o = b * half + a
      out[i] =
        255 *
        ((coarse[o] * (1 - fx) + coarse[o + 1] * fx) * (1 - fy) +
          (coarse[o + half] * (1 - fx) + coarse[o + half + 1] * fx) * fy)
      out[i + 3] = 255
    }
  }
  const t = new T.DataTexture(out, n, n)
  t.flipY = false
  t.magFilter = t.minFilter = T.LinearFilter
  t.needsUpdate = true
  return t
}

export function makeCity(ctx: Context): City {
  const plan = makePlan(),
    shared = makeShared(ctx, plan),
    root = new T.Group()
  root.name = 'Port Amara'
  root.userData.street = { map: shared.uniforms.cityMap, power: ctx.sky.state.lamps, size: { value: EXTENT } }
  const streets = makeStreets(ctx, plan, shared),
    buildings = makeBuildings(ctx, plan, shared),
    props = makeProps(ctx, plan, shared),
    shore = shoreTexture()
  root.add(streets.root, buildings.root, props.root)
  // Nearest layers first, all before the sea (-10): hidden ground, water and streets are then never shaded.
  for (const o of buildings.root.children) o.renderOrder = -14
  for (const o of props.root.children)
    if (o instanceof T.Mesh) o.renderOrder = /tree|palm/.test(o.name) ? -11 : -13
  for (const o of streets.root.children) {
    o.renderOrder = -12
    o.onBeforeRender = (renderer, _scene, camera) => props.learn(renderer, camera)
  }

  const m4 = new T.Matrix4(),
    q = new T.Quaternion(),
    q2 = new T.Quaternion(),
    e = new T.Euler(),
    pos = new T.Vector3(),
    size = new T.Vector3(),
    tone = new T.Color(),
    zero = new T.Matrix4().makeScale(0, 0, 0)
  const fixed = (geometry: T.BufferGeometry, n: number, name: string) => {
    const mesh = new T.InstancedMesh(geometry, props.solidFor(1e5), n)
    mesh.name = name
    mesh.frustumCulled = false
    mesh.castShadow = mesh.receiveShadow = true
    mesh.renderOrder = -13
    mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    root.add(mesh)
    return mesh
  }
  // Every wreck keeps its heap; loose debris moves from the oldest wreck to the newest.
  const heaps = fixed(heap(), plan.bodies.length, 'rubble'),
    chunks = fixed(new Kit().box(0, -0.5, 0, 1, 1, 1, [1, 1, 1], 1).geometry(), WRECKS * CHUNKS, 'debris')
  heaps.visible = chunks.visible = false
  heaps.count = chunks.count = 0

  const targets: Target[] = [],
    animate: ((dt: number) => void)[] = []
  let wrecks = 0
  const touch = (a: T.InstancedBufferAttribute, first: number, n: number) => {
    a.addUpdateRange(first * a.itemSize, n * a.itemSize)
    a.needsUpdate = true
  }
  // Small roof houses belong to the building under them.
  const under = new Map<number, number>(),
    above = new Map<number, number[]>()
  plan.bodies.forEach((o, i) => {
    if (o.target !== -2) return
    let best = -1
    plan.bodies.forEach((b, j) => {
      if (b.target === -2 || Math.abs(b.y + b.h - o.y) > 0.6) return
      const d = Math.hypot(b.x - o.x, b.z - o.z)
      if (
        d < Math.hypot(b.w, b.d) / 2 &&
        (best < 0 || d < Math.hypot(plan.bodies[best].x - o.x, plan.bodies[best].z - o.z))
      )
        best = j
    })
    if (best < 0) return
    under.set(i, best)
    above.get(best)?.push(i) ?? above.set(best, [i])
  })
  /** Targets by building; ordinary ones are added when something first hits them. */
  const ofBody = new Map<number, Target>()
  const structure = (
    body: number,
    k: number,
    t: { id: string; name: string; side: Target['side'] },
  ): Target => {
    const b = plan.bodies[body],
      c = Math.cos(b.heading),
      s = Math.sin(b.heading),
      rnd = random(500 + k)
    const hit = new T.Vector3(b.w * 0.2, b.h * 0.8, -b.d * 0.35),
      lean = [(rnd() - 0.5) * 0.35, (rnd() - 0.5) * 0.35]
    const high = clamp(b.h * 0.24, 1.6, 6),
      rx = b.w * 0.6,
      rz = b.d * 0.62
    let shown = 0,
      falling = -1,
      slot = -1,
      /** Which wreck in order this is, for its share of the loose debris */
      turn = -1
    const pieces = Array.from({ length: CHUNKS }, (_, i) => {
      const x = (rnd() * 2 - 1) * 1.12,
        z = (rnd() * 2 - 1) * 1.12,
        slab = rnd() < 0.45,
        big = i < 16
      const w = big ? 1.6 + rnd() * 3.2 : 0.35 + rnd() * 1.1,
        d = big ? 1.2 + rnd() * 2 : 0.3 + rnd() * 0.8,
        h = slab ? 0.22 : 0.18 + rnd() * 0.5,
        g = 0.22 + rnd() * 0.22
      return {
        x,
        z,
        from: rnd(),
        late: rnd() * 0.5,
        sx: w,
        sy: h,
        sz: d,
        a: (rnd() - 0.5) * (big ? 1.1 : 2.4),
        b: rnd() * 6.3,
        c: (rnd() - 0.5) * (big ? 1.1 : 2.4),
        colour:
          rnd() < 0.36
            ? b.colour.map((v) => v * (0.45 + rnd() * 0.3))
            : rnd() < 0.12
              ? [0.26, 0.12, 0.07]
              : [g, g * 0.96, g * 0.88],
      }
    })
    const layRubble = (time: number) => {
      const rise = smooth(0.35, FALL, time)
      heaps.setMatrixAt(
        slot,
        m4.compose(
          pos.set(b.x, b.y - 0.05, b.z),
          q.setFromEuler(e.set(0, -b.heading, 0)),
          size.set(rx, Math.max(0.001, high * rise), rz),
        ),
      )
      touch(heaps.instanceMatrix, slot, 1)
      if (wrecks - turn > WRECKS) return
      const first = (turn % WRECKS) * CHUNKS
      pieces.forEach((p, i) => {
        const go = clamp((time - p.late) / (FALL - 0.4)),
          out = 1 - (1 - go) ** 2,
          ex = p.x * rx,
          ez = p.z * rz
        const end = mound(p.x, p.z) * high + p.sy * 0.3,
          start = b.h * (0.25 + 0.75 * p.from),
          y = Math.max(end, start - 0.5 * 11 * Math.max(0, time - p.late) ** 2)
        const lx = ex * (0.55 + 0.45 * out),
          lz = ez * (0.55 + 0.45 * out),
          spin = (1 - out) * 4
        const show = time > p.late * 0.6 ? 1 : 0
        chunks.setMatrixAt(
          first + i,
          m4.compose(
            pos.set(b.x + lx * c - lz * s, b.y + y, b.z + lx * s + lz * c),
            q.setFromEuler(e.set(p.a + spin, p.b, p.c + spin)),
            size.set(p.sx * show, p.sy * show, p.sz * show),
          ),
        )
      })
      touch(chunks.instanceMatrix, first, CHUNKS)
    }
    const support = (x: number, y: number, z: number) => {
      if (falling >= 0) return false
      if (shown < 0.24) return true
      const dx = x - b.x,
        dz = z - b.z,
        lx = dx * c + dz * s,
        lz = dz * c - dx * s,
        a = smooth(0.24, 0.92, shown),
        S = Math.max(b.w, b.d)
      // Mirrors miss() in the building shader, a little early so nothing is left hanging.
      const top =
        b.h +
        2.8 -
        a * (b.h * 0.78 + 2.8) * smooth(1, 0.2, Math.hypot(lx - hit.x, lz - hit.z) / S / (0.3 + 0.95 * a))
      return y - b.y < top - 1.6 * a - (y > b.y + b.h - 0.3 ? 2.4 : 0)
    }
    const push = () =>
      buildings.set(k, shown, hit.x, hit.y, hit.z, falling < 0 ? 0 : clamp(falling / FALL), lean[0], lean[1])
    const reset = () => {
      falling = -1
      if (slot >= 0) {
        heaps.setMatrixAt(slot, zero)
        touch(heaps.instanceMatrix, slot, 1)
        if (wrecks - turn > WRECKS) return
        const first = (turn % WRECKS) * CHUNKS
        for (let i = 0; i < CHUNKS; i++) chunks.setMatrixAt(first + i, zero)
        touch(chunks.instanceMatrix, first, CHUNKS)
      }
    }
    const strength = Math.round(60 + (b.w * b.d * b.h) / 60)
    const target: Target = {
      ...t,
      kind: 'building',
      position: new T.Vector3(b.x, b.y + b.h / 2, b.z),
      half: new T.Vector3(b.w / 2, b.h / 2, b.d / 2),
      heading: b.heading,
      hp: Math.min(260, strength),
      maxHp: Math.min(260, strength),
      setDamage(amount, at) {
        amount = clamp(amount)
        if (amount === shown && !at) return
        if (at && falling < 0) {
          const dx = at.x - b.x,
            dz = at.z - b.z
          hit.set(
            clamp(dx * c + dz * s, -b.w / 2, b.w / 2),
            clamp(at.y - b.y, b.h * 0.3, b.h),
            clamp(dz * c - dx * s, -b.d / 2, b.d / 2),
          )
        }
        if (amount < 1 && falling >= 0) reset()
        shown = amount
        if (amount >= 1 && falling < 0) {
          falling = 0
          if (slot < 0) slot = heaps.count++
          turn = wrecks++
          chunks.count = Math.min(wrecks, WRECKS) * CHUNKS
          heaps.visible = chunks.visible = true
          const first = (turn % WRECKS) * CHUNKS
          pieces.forEach((p, i) =>
            chunks.setColorAt(first + i, tone.setRGB(p.colour[0], p.colour[1], p.colour[2])),
          )
          touch(chunks.instanceColor!, first, CHUNKS)
          layRubble(0)
        }
        push()
        props.strip(body, support)
        for (const i of above.get(body) ?? []) {
          const o = plan.bodies[i]
          if (!support(o.x, o.y, o.z)) (buildings.hide(o), props.strip(i, () => false))
        }
      },
    }
    ofBody.set(body, target)
    animate.push((dt) => {
      if (falling < 0 || falling >= FALL) return
      falling = Math.min(FALL, falling + dt)
      layRubble(falling)
      push()
    })
    return target
  }
  plan.targets.forEach((t, k) =>
    targets.push(
      structure(t.body, k, {
        id: ['workshop', 'safehouse'].includes(t.role) ? t.role : t.name.toLowerCase().replaceAll(' ', '-'),
        name: t.name,
        side:
          t.role === 'workshop' || t.role === 'safehouse'
            ? 'network'
            : t.role === 'base'
              ? 'friendly'
              : 'civilian',
      }),
    ),
  )

  // ---- quay cranes ----
  const frames = fixed(craneParts.frame().geometry(), plan.cranes.length, 'crane'),
    booms = fixed(craneParts.boom().geometry(), plan.cranes.length, 'crane boom')
  const paint = [
      [0.66, 0.68, 0.68],
      [0.08, 0.22, 0.4],
      [0.66, 0.68, 0.68],
      [0.08, 0.22, 0.4],
    ],
    hinge = new T.Vector3(),
    foot = new T.Matrix4(),
    part = new T.Matrix4()
  plan.cranes.forEach(([x, z], k) => {
    let shown = 0,
      fall = -1
    const pose = () => {
      const f = fall < 0 ? 0 : clamp(fall / 3),
        drop = f * f,
        a = shown < 0.4 ? 0 : (shown - 0.4) * 0.07 + drop * 1.36
      // Topples over its waterside rail into the dock
      foot
        .makeTranslation(x - 8.5, QUAY + KERB - drop * 3.2, z)
        .multiply(part.makeRotationZ(a))
        .multiply(part.makeRotationX(drop * 0.12 * (k % 2 ? 1 : -1)))
        .multiply(part.makeTranslation(8.5, 0, 0))
      frames.setMatrixAt(k, foot)
      hinge.set(-9.2, 34.2, 0)
      foot
        .multiply(part.makeTranslation(hinge.x, hinge.y, hinge.z))
        .multiply(part.makeRotationZ(smooth(0.35, 0.75, shown) * 0.62 - drop * 0.75))
      booms.setMatrixAt(k, foot)
      const t = 1 - 0.82 * smooth(0, 0.85, shown)
      for (const mesh of [frames, booms])
        (mesh.setColorAt(
          k,
          tone.setRGB(paint[k][0] * t + 0.02, paint[k][1] * t + 0.018, paint[k][2] * t + 0.016),
        ),
          (mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true))
    }
    pose()
    targets.push({
      id: `crane-${k + 1}`,
      name: `Quay crane ${k + 1}`,
      kind: 'infrastructure',
      side: 'civilian',
      position: new T.Vector3(x, QUAY + 20, z),
      half: new T.Vector3(10, 20, 10),
      heading: 0,
      hp: 160,
      maxHp: 160,
      setDamage(amount) {
        amount = clamp(amount)
        if (amount === shown) return
        shown = amount
        if (amount < 1) fall = -1
        else if (fall < 0) fall = 0
        pose()
      },
    })
    animate.push((dt) => {
      if (fall < 0 || fall >= 3) return
      fall = Math.min(3, fall + dt)
      pose()
    })
  })

  // ---- fuel store ----
  const tanks = fixed(fuelModel(), plan.fuel.length, 'fuel tanks')
  {
    let shown = 0,
      fall = -1
    const pose = () => {
      const f = fall < 0 ? 0 : clamp(fall / 1.6),
        c = smooth(0, 1, f)
      plan.fuel.forEach(([x, z, s], i) => {
        const tilt = c * (0.1 + 0.07 * i),
          t = 1 - 0.9 * smooth(0, 0.8, shown * (0.7 + 0.15 * i))
        tanks.setMatrixAt(
          i,
          m4.compose(
            pos.set(x, QUAY + KERB - c * 0.4, z),
            q.setFromEuler(e.set(i % 2 ? tilt : -tilt * 0.5, i * 1.7, 0)).multiply(q2.identity()),
            size.set(
              s * (1 + c * 0.1),
              s * (1 - c * (0.55 + 0.09 * i)) * (1 - 0.06 * smooth(0.4, 0.9, shown)),
              s * (1 - c * 0.12),
            ),
          ),
        )
        tanks.setColorAt(i, tone.setRGB(t + 0.02, t + 0.018, t + 0.016))
      })
      tanks.instanceMatrix.needsUpdate = tanks.instanceColor!.needsUpdate = true
    }
    pose()
    targets.push({
      id: 'fuel',
      name: 'Fuel store',
      kind: 'infrastructure',
      side: 'civilian',
      position: new T.Vector3(454.5, QUAY + 5.4, 448),
      half: new T.Vector3(16.5, 5.4, 16.5),
      heading: 0,
      hp: 90,
      maxHp: 90,
      setDamage(amount) {
        amount = clamp(amount)
        if (amount === shown) return
        shown = amount
        if (amount < 1) fall = -1
        else if (fall < 0) fall = 0
        pose()
      },
    })
    animate.push((dt) => {
      if (fall < 0 || fall >= 1.6) return
      fall += dt
      pose()
    })
  }

  const v = (p: { x: number; y: number; z: number }) => new T.Vector3(p.x, p.y, p.z),
    P = plan.places
  return {
    root,
    targets,
    shore,
    extent: EXTENT,
    walks: plan.walks,
    roads: plan.roads,
    parked: parkedCars(plan.props),
    height: plan.height,
    blocked: (x, z) => plan.blocked(x, z),
    roof(x, z) {
      const i = plan.above(x, z)
      if (i < 0) return -100
      const base = under.get(i) ?? i,
        b = plan.bodies[base],
        t = ofBody.get(base)
      return t && t.hp <= 0 ? b.y + 1.5 : plan.bodies[i].y + plan.bodies[i].h
    },
    wake(at, reach) {
      const fresh: Target[] = []
      plan.bodies.forEach((b, i) => {
        if (b.target === -2 || ofBody.has(i)) return
        const dx = at.x - b.x,
          dz = at.z - b.z,
          c = Math.cos(b.heading),
          s = Math.sin(b.heading)
        const gap = Math.hypot(
          Math.max(0, Math.abs(dx * c + dz * s) - b.w / 2),
          Math.max(0, Math.abs(dz * c - dx * s) - b.d / 2),
          Math.max(0, at.y - b.y - b.h - Math.abs(b.pitch) - 4),
        )
        if (gap >= reach) return
        const name =
          b.style === Style.shed
            ? 'Warehouse'
            : b.style === Style.office || b.style === Style.glass
              ? 'Office block'
              : b.floors > 3
                ? 'Apartment block'
                : 'House'
        fresh.push(structure(i, buildings.adopt(b), { id: `block-${i}`, name, side: 'civilian' }))
      })
      return fresh
    },
    places: {
      square: v(P.square),
      market: v(P.market),
      workshop: v(P.workshop),
      safehouse: v(P.safehouse),
      pier: v(P.pier),
      terminal: v(P.terminal),
      base: v(P.base),
    },
    update(dt, seconds, eye) {
      shared.uniforms.citySeconds.value = seconds
      shared.uniforms.cityWet.value = ctx.sky.state.preset.rain
      const sun = ctx.sky.state
      shared.uniforms.cityBounce.value
        .set(sun.preset.colour)
        .multiplyScalar(sun.preset.power * Math.max(0.1, sun.direction.y) * 0.32)
      for (let i = 0; i < animate.length; i++) animate[i](dt)
      props.update(eye)
    },
    dispose() {
      streets.dispose()
      buildings.dispose()
      props.dispose()
      shared.dispose()
      shore.dispose()
      for (const mesh of [heaps, chunks, frames, booms, tanks])
        (mesh.geometry.dispose(), (mesh.material as T.Material).dispose(), mesh.dispose())
    },
  }
}
