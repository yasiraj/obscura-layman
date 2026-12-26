/**
 * The vehicles the player looks after. They follow a lane baked from the route, so they cannot get lost
 * or jitter, and `at()` is exactly where they drive. Also runs the city's traffic and street life.
 */
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { kerbRoom, LANE, makeChassis, makeVehicle, type Vehicle } from '../driving'
import type { CraftName } from '../contract'
import type { MetroCity } from '../metro/atlas'
import type { Stage, Unit } from '../stage'
import { angle, canvasTexture, clamp, smooth } from '../util'
import { makeStreetLife } from './streetLife'
import { makeTraffic } from './traffic'

export type ConvoyKind = 'aid' | 'evac' | 'repair' | 'security' | 'courier' | 'none'
type Themed = Exclude<ConvoyKind, 'none'>
const themes: Record<
  Themed,
  { label: string; name: string; paint: string; band: string; beacon: string; fleet: CraftName[] }
> = {
  aid: {
    label: 'MERIDIAN AID',
    name: 'Aid',
    paint: '#e9ebe6',
    band: '#178f7a',
    beacon: '#46ffb0',
    fleet: ['van', 'truck', 'truck', 'van', 'pickup'],
  },
  evac: {
    label: 'EVACUATION',
    name: 'Evacuation',
    paint: '#e8b62c',
    band: '#23303a',
    beacon: '#ffb020',
    fleet: ['van', 'van', 'van', 'van', 'van'],
  },
  repair: {
    label: 'CITY WORKS',
    name: 'Works',
    paint: '#e2701d',
    band: '#f4f1de',
    beacon: '#ffa000',
    fleet: ['pickup', 'truck', 'van', 'pickup', 'truck'],
  },
  security: {
    label: 'COMPACT SECURITY',
    name: 'Security',
    paint: '#1d2a3b',
    band: '#d9e2ea',
    beacon: '#3f7bff',
    fleet: ['car', 'van', 'pickup', 'car', 'car'],
  },
  courier: {
    label: 'PRIORITY COURIER',
    name: 'Courier',
    paint: '#8c2f45',
    band: '#f0d9a0',
    beacon: '#ffd060',
    fleet: ['van', 'car', 'car', 'van', 'car'],
  },
}
const titles: Partial<Record<CraftName, [string, number]>> = {
  car: ['car', 120],
  van: ['van', 150],
  pickup: ['pickup', 140],
  truck: ['lorry', 220],
}
/** Metres between samples of the baked lane */
const DS = 1
const STEP = 1 / 60

type Lane = {
  x: Float64Array
  z: Float64Array
  /** Fastest sensible speed for the bend */
  top: Float64Array
  length: number
}
/** Resamples the route, rounds its corners and moves it into the right-hand lane. */
function bake(world: MetroCity, route: T.Vector3[], speed: number): Lane {
  const along = [0]
  for (let i = 1; i < route.length; i++)
    along.push(along[i - 1] + Math.hypot(route[i].x - route[i - 1].x, route[i].z - route[i - 1].z))
  const total = along[along.length - 1] ?? 0
  const n = Math.max(2, Math.ceil(total / DS) + 1),
    step = total / (n - 1)
  let x = new Float64Array(n),
    z = new Float64Array(n),
    offset = new Float64Array(n).fill(LANE)
  // How far from the middle each street allows, with its parked cars.
  const roads = world.roads,
    kerbs = kerbRoom(roads, world.parked ?? [])
  const room = route.slice(1).map((b, i) => {
    const a = route[i]
    const from = roads.nodes.findIndex((p) => Math.hypot(p.x - a.x, p.z - a.z) < 0.5)
    const h = Math.atan2(b.x - a.x, b.z - a.z)
    const k = (roads.links[from] ?? []).findIndex(
      (j) => Math.abs(angle(Math.atan2(roads.nodes[j].x - a.x, roads.nodes[j].z - a.z) - h)) < 0.02,
    )
    const free = kerbs[from]?.[k] ?? Infinity
    return clamp(Math.min(free / 2, free - 1.5), 0.95, LANE)
  })
  for (let i = 0, k = 0; i < n; i++) {
    const s = i * step
    while (k < route.length - 2 && s > along[k + 1]) k++
    const a = route[k] ?? new T.Vector3(),
      b = route[k + 1] ?? a
    const f = clamp((s - along[k]) / Math.max(1e-6, (along[k + 1] ?? 0) - along[k]))
    x[i] = a.x + (b.x - a.x) * f
    z[i] = a.z + (b.z - a.z) * f
    offset[i] = room[k] ?? LANE
  }
  /** Moving average; the window shrinks at the ends so they stay put. */
  const blur = (v: Float64Array, half: number) => {
    const sum = new Float64Array(n + 1)
    for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + v[i]
    return v.map((_, i) => {
      const w = Math.min(half, i, n - 1 - i)
      return (sum[i + w + 1] - sum[i - w]) / (2 * w + 1)
    })
  }
  const half = Math.round(8 / Math.max(0.2, step))
  x = blur(blur(x, half), half)
  z = blur(blur(z, half), half)
  offset = blur(offset, half * 2)
  const lx = new Float64Array(n),
    lz = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1),
      b = Math.min(n - 1, i + 1)
    const h = Math.atan2(x[b] - x[a], z[a] - z[b])
    lx[i] = x[i] + Math.cos(h) * offset[i]
    lz[i] = z[i] + Math.sin(h) * offset[i]
  }
  // Even spacing again, since the offset stretches and squeezes corners.
  const run = [0]
  for (let i = 1; i < n; i++) run.push(run[i - 1] + Math.hypot(lx[i] - lx[i - 1], lz[i] - lz[i - 1]))
  const length = run[n - 1],
    m = Math.max(2, Math.ceil(length / DS) + 1)
  const out: Lane = { x: new Float64Array(m), z: new Float64Array(m), top: new Float64Array(m), length }
  for (let i = 0, k = 0; i < m; i++) {
    const s = (i / (m - 1)) * length
    while (k < n - 2 && s > run[k + 1]) k++
    const f = clamp((s - run[k]) / Math.max(1e-6, run[k + 1] - run[k]))
    out.x[i] = lx[k] + (lx[k + 1] - lx[k]) * f
    out.z[i] = lz[k] + (lz[k + 1] - lz[k]) * f
  }
  const reach = Math.round(4 / DS)
  for (let i = 0; i < m; i++) {
    const a = Math.max(0, i - reach),
      b = Math.min(m - 1, i + reach)
    const turn = Math.abs(
      angle(
        Math.atan2(out.x[b] - out.x[i], out.z[i] - out.z[b]) -
          Math.atan2(out.x[i] - out.x[a], out.z[a] - out.z[i]),
      ),
    )
    const k = i === a || i === b ? 0 : turn / (((b - a) * length) / (m - 1) / 2)
    out.top[i] = k > 0.002 ? clamp(Math.sqrt(2.6 / k), 3.5, speed) : speed
  }
  // Brake before the bend, not in it.
  for (let i = m - 2; i >= 0; i--)
    out.top[i] = Math.min(out.top[i], Math.sqrt(out.top[i + 1] ** 2 + (2 * 1.8 * length) / (m - 1)))
  return out
}
const sample = (lane: Lane, v: Float64Array, s: number) => {
  const f = clamp(s / Math.max(1e-6, lane.length)) * (v.length - 1)
  const i = Math.min(v.length - 2, Math.floor(f))
  return v[i] + (v[i + 1] - v[i]) * (f - i)
}
/** A point `side` metres right of the lane. */
function spot(lane: Lane, s: number, side: number) {
  const a = clamp(s - 1, 0, Math.max(0, lane.length - 2)),
    h = Math.atan2(
      sample(lane, lane.x, a + 2) - sample(lane, lane.x, a),
      sample(lane, lane.z, a) - sample(lane, lane.z, a + 2),
    )
  return {
    x: sample(lane, lane.x, s) + Math.cos(h) * side,
    z: sample(lane, lane.z, s) + Math.sin(h) * side,
    h,
  }
}

type Car = {
  unit: Unit
  /** Seen by the civilians' physics, so that they stop for it */
  ghost: Vehicle
  s: number
  speed: number
  accel: number
  side: number
  /** Passing something: where it is along the lane, how long it is and which way round */
  pass: { s: number; long: number; side: number } | null
  stuck: number
  /** Seconds left of squeezing through, when nothing else has worked */
  squeeze: number
  dive: number
  diveRate: number
  lean: number
  leanRate: number
}

/** Stripes, signs, roof numbers, beacons and headlight pools, pressed onto whatever the body's shape is. */
function dress(units: Unit[], kind: Themed) {
  const theme = themes[kind]
  const made: (T.BufferGeometry | T.Material | T.Texture)[] = []
  const meshes: T.Object3D[] = []
  const keep = <X extends T.BufferGeometry | T.Material | T.Texture>(x: X) => (made.push(x), x)
  /** Paint and film on the bodywork: always just in front of the panel it lies on */
  const film = (map: T.Texture | null, extra: T.MeshStandardMaterialParameters = {}) =>
    keep(
      new T.MeshStandardMaterial({
        roughness: 0.42,
        map,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        ...extra,
      }),
    )
  const drawn = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) =>
    typeof document === 'undefined' ? null : keep(canvasTexture(w, h, draw))
  const band = film(null, { color: theme.band, vertexColors: true })
  const dark = keep(new T.MeshStandardMaterial({ color: '#20242a', roughness: 0.6, metalness: 0.4 }))
  const lamps = [0, 1].map(() =>
    keep(new T.MeshStandardMaterial({ color: theme.beacon, emissive: theme.beacon, roughness: 0.18 })),
  )
  const letters = (c: CanvasRenderingContext2D, text: string, ink: string, x: number, y: number, w: number) => {
    c.fillStyle = ink
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(text, x, y, w)
  }
  const board = drawn(1024, 192, (c) => {
    c.fillStyle = theme.band
    c.fillRect(0, 0, 1024, 192)
    c.font = '700 92px system-ui, sans-serif'
    letters(c, theme.label, theme.paint, 512, 100, 960)
  })
  const sign = board ? film(board) : null
  /** Call sign on the roof, the way relief convoys mark themselves for aircraft */
  const roofs = units.map((_, i) => {
    const map = drawn(256, 256, (c) => {
      c.fillStyle = theme.band
      c.fillRect(0, 0, 256, 256)
      c.fillStyle = theme.paint
      c.fillRect(14, 14, 228, 228)
      c.font = '800 176px system-ui, sans-serif'
      letters(c, String(i + 1), theme.band, 128, 140, 200)
    })
    return map ? film(map) : null
  })
  const block = keep(new T.BoxGeometry(1, 1, 1))
  const dome = keep(new RoundedBoxGeometry(1, 1, 1, 3, 0.32))
  // Light on the road, black (so invisible) towards every edge.
  const beam = keep(new T.PlaneGeometry(1, 1, 10, 12).rotateX(-Math.PI / 2))
  const at = beam.attributes.position,
    shade: number[] = []
  for (let i = 0; i < at.count; i++) {
    const across = at.getX(i) * 2,
      far = 0.5 - at.getZ(i)
    const lit = (1 - across * across) ** 2 * smooth(0, 0.2, far) * (1 - far) ** 1.5
    shade.push(lit, lit * 0.93, lit * 0.75)
    at.setXYZ(i, across * (1 + far * 2.4), 0, -far * 16)
  }
  beam.setAttribute('color', new T.Float32BufferAttribute(shade, 3))
  const glow = keep(
    new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.3,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  )
  const pools: T.Mesh[] = []
  const ray = new T.Raycaster()
  for (const u of units) {
    const root = u.craft.root,
      h = u.target.half
    ;(u.craft as { uniforms?: { uTint: { value: T.Color } } }).uniforms?.uTint.value.set(theme.paint)
    root.updateMatrixWorld(true)
    const body = root.getObjectByName('body') ?? root
    /** First surface of the body from a point in its own frame */
    const touch = (from: T.Vector3, to: T.Vector3) => {
      ray.set(root.localToWorld(from.clone()), to.clone().transformDirection(root.matrixWorld))
      const hit = ray.intersectObject(body, true)[0]
      return hit ? root.worldToLocal(hit.point.clone()) : null
    }
    const hang = (g: T.BufferGeometry, m: T.Material) => {
      const mesh = new T.Mesh(g, m)
      mesh.name = 'livery'
      root.add(mesh)
      meshes.push(mesh)
      return mesh
    }
    const add = (g: T.BufferGeometry, m: T.Material, size: number[], at: number[]) => {
      const mesh = hang(g, m)
      mesh.scale.set(size[0], size[1], size[2])
      mesh.position.set(at[0], at[1], at[2])
    }
    /** A patch `w` by `t` laid over the panels: every corner lands on the body, mirrors and handles skipped. */
    const wrap = (
      m: T.Material,
      centre: T.Vector3,
      right: T.Vector3,
      up: T.Vector3,
      w: number,
      t: number,
      nx: number,
      ny: number,
    ) => {
      const out = right.clone().cross(up)
      const depth: (number | null)[] = [],
        flat: T.Vector3[] = []
      for (let j = 0; j <= ny; j++)
        for (let i = 0; i <= nx; i++) {
          const p = centre
            .clone()
            .addScaledVector(right, (i / nx - 0.5) * w)
            .addScaledVector(up, (j / ny - 0.5) * t)
          flat.push(p)
          const hit = touch(p.clone().addScaledVector(out, 3), out.clone().negate())
          depth.push(hit ? hit.sub(p).dot(out) : null)
        }
      const known = depth.filter((q) => q !== null).sort((a, b) => a - b)
      const usual = known[known.length >> 1] ?? 0
      const pos: number[] = [],
        uv: number[] = [],
        shade: number[] = [],
        index: number[] = []
      flat.forEach((p, k) => {
        const d = depth[k]
        p.addScaledVector(out, (d === null || Math.abs(d - usual) > 0.22 ? usual : d) + 0.012)
        pos.push(p.x, p.y, p.z)
        const i = k % (nx + 1),
          j = Math.floor(k / (nx + 1))
        uv.push(i / nx, j / ny)
        // Road dirt on the lower edge
        const c = 0.8 + 0.2 * (j / ny) - 0.07 * ((i * 7 + units.indexOf(u) * 3) % 3)
        shade.push(c, c, c)
        if (i < nx && j < ny) index.push(k, k + 1, k + nx + 2, k, k + nx + 2, k + nx + 1)
      })
      const g = keep(new T.BufferGeometry())
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
      g.setAttribute('color', new T.Float32BufferAttribute(shade, 3))
      g.setIndex(index)
      g.computeVertexNormals()
      hang(g, m)
    }
    const y = h.y * 0.82,
      upward = new T.Vector3(0, 1, 0)
    const boxy = theme.fleet[units.indexOf(u)] === 'truck' || theme.fleet[units.indexOf(u)] === 'van'
    for (const side of [-1, 1]) {
      const right = new T.Vector3(0, 0, -side)
      wrap(band, new T.Vector3(side * h.x, y, 0), right, upward, h.z * 1.72, h.y * 0.15, 28, 2)
      if (sign && boxy) {
        const w = h.z * 0.98
        wrap(sign, new T.Vector3(side * h.x, y + h.y * 0.36, h.z * 0.26), right, upward, w, w * 0.1875, 16, 3)
      }
    }
    const roof = (z: number) => touch(new T.Vector3(0, h.y * 2 + 3, z), new T.Vector3(0, -1, 0))?.y ?? h.y * 2
    const front = roof(-h.z * 0.16)
    // Low light bar: two clear domes on a black foot
    add(block, dark, [h.x * 1.1, 0.05, 0.2], [0, front + 0.03, -h.z * 0.16])
    for (const side of [-1, 1])
      add(
        dome,
        lamps[side < 0 ? 0 : 1],
        [h.x * 0.5, 0.11, 0.24],
        [side * h.x * 0.29, front + 0.105, -h.z * 0.16],
      )
    const tag = roofs[units.indexOf(u)]
    if (tag) {
      const w = Math.min(h.x * 1.25, h.z * 0.6)
      wrap(
        tag,
        new T.Vector3(0, h.y * 2, h.z * 0.42),
        new T.Vector3(1, 0, 0),
        new T.Vector3(0, 0, -1),
        w,
        w,
        10,
        10,
      )
    }
    const pool = new T.Mesh(beam, glow)
    pool.position.set(0, 0.07, -h.z)
    pool.name = 'headlights'
    root.add(pool)
    meshes.push(pool)
    pools.push(pool)
  }
  return {
    update(time: number, night: boolean) {
      lamps.forEach((m, i) => {
        const beat = (time * 1.7 + i * 0.5) % 1
        m.emissiveIntensity = beat < 0.12 || (beat > 0.2 && beat < 0.32) ? 5 : 0.15
      })
      for (const p of pools) p.visible = night && p.parent !== null && !p.parent.userData.wreck
    },
    dispose() {
      for (const m of meshes) m.removeFromParent()
      for (const x of made) x.dispose()
    },
  }
}

export function makeConvoy(
  stage: Stage<MetroCity>,
  route: T.Vector3[],
  options: { seed: number; kind: ConvoyKind; speed: number; count: number },
) {
  const world = stage.world
  const speed = clamp(options.speed || 10, 3, 22)
  const lane = bake(world, route, speed)
  const theme = options.kind === 'none' ? null : themes[options.kind]
  const count = theme && route.length > 1 ? Math.round(clamp(options.count, 0, 5)) : 0
  const ground = (x: number, z: number) => Math.max(0, world.height(x, z))

  const units: Unit[] = []
  for (let i = 0; i < count; i++) {
    const craft = theme!.fleet[i]
    const [title, hp] = titles[craft]!
    units.push(
      // Variant 2 of the car is the tall one.
      stage.unit(craft, craft === 'car' ? 2 : i, {
        id: `convoy-car-${i}`,
        name: `${theme!.name} ${title} ${i + 1}`,
        kind: 'vehicle',
        side: 'friendly',
        hp,
      }),
    )
  }
  const extras = units.length ? dress(units, options.kind as Themed) : null
  const behind = [0]
  for (let i = 1; i < units.length; i++)
    behind.push(behind[i - 1] + units[i - 1].target.half.z + units[i].target.half.z + 4.5)
  /** Where the first vehicle starts, so that the whole line begins on the road */
  const start = Math.min(behind[behind.length - 1] + (units[0]?.target.half.z ?? 0), lane.length * 0.5)
  const length = lane.length - start
  const cars: Car[] = units.map((unit, i) => {
    const ghost = makeVehicle(makeChassis(unit.target.half), speed)
    ghost.from = ghost.to = -2
    return {
      unit,
      ghost,
      s: Math.max(0, start - behind[i]),
      speed: 0,
      accel: 0,
      side: 0,
      pass: null,
      stuck: 0,
      squeeze: 0,
      dive: 0,
      diveRate: 0,
      lean: 0,
      leanRate: 0,
    }
  })
  const traffic = makeTraffic(stage, { seed: options.seed, route, others: cars.map((c) => c.ghost) })
  makeStreetLife(stage, { seed: options.seed, route })

  /** Junctions on the way, and how far along the lane each is */
  const crossings = world.roads.nodes.flatMap((n, node) => {
    if ((world.roads.links[node]?.length ?? 0) < 3) return []
    let best = 14 ** 2,
      at = -1
    for (let i = 0; i < lane.x.length; i += 2) {
      const d = (lane.x[i] - n.x) ** 2 + (lane.z[i] - n.z) ** 2
      if (d < best) ((best = d), (at = (i / (lane.x.length - 1)) * lane.length))
    }
    return at < 0 ? [] : [{ node, s: at }]
  })
  const alive = (c: Car) => c.unit.target.hp > 0

  type Block = {
    gap: number
    lead: number
    s: number
    long: number
    side: number
    wide: number
    thing: 'wreck' | 'car' | 'person'
  }
  /** The nearest thing standing or moving slowly in the lane ahead */
  function lookAhead(c: Car): Block | null {
    const { x: wide, z: long } = c.unit.target.half
    const reach = 16 + (c.speed * c.speed) / 5
    const here = spot(lane, c.s, c.side)
    let best: Block | null = null
    const consider = (x: number, z: number, w: number, l: number, v: number, thing: Block['thing']) => {
      const span = reach + long + l
      if ((x - here.x) ** 2 + (z - here.z) ** 2 > span * span) return
      for (let d = 0.5; d <= span; d += 1.5) {
        const s = c.s + d
        if (s > lane.length) return
        const px = sample(lane, lane.x, s),
          pz = sample(lane, lane.z, s)
        if ((px - x) ** 2 + (pz - z) ** 2 > 36) continue
        const p = spot(lane, s, 0)
        const off = (x - p.x) * Math.cos(p.h) + (z - p.z) * Math.sin(p.h)
        const lateral = off - c.side
        if (Math.abs(lateral) > wide + w + 0.2) return
        const at = s + (x - p.x) * Math.sin(p.h) - (z - p.z) * Math.cos(p.h)
        const gap = at - c.s - long - l
        // Already alongside is not in front.
        if (at - c.s < 1 || (best && gap >= best.gap)) return
        best = { gap, lead: Math.max(0, v), s: at, long: l, side: off, wide: w, thing }
        return
      }
    }
    for (const o of traffic.cars) {
      // Turned across the lane, its length is what is in the way.
      const sin = Math.abs(Math.sin(o.heading - here.h)),
        cos = Math.abs(Math.cos(o.heading - here.h))
      const w = o.chassis.wide * cos + o.chassis.long * sin,
        l = o.chassis.long * cos + o.chassis.wide * sin
      const v = o.speed * Math.cos(o.heading - here.h),
        kind = o.dead ? 'wreck' : 'car'
      consider(o.x, o.z, w, l, v, kind)
      // Crossing or turning: also where it is about to be.
      if (sin > 0.35 && o.speed > 0.5)
        for (const t of [0.7, 1.4])
          consider(
            o.x + Math.sin(o.heading) * o.speed * t,
            o.z - Math.cos(o.heading) * o.speed * t,
            w,
            l,
            v,
            kind,
          )
    }
    for (const o of cars)
      if (o !== c && !alive(o)) {
        const t = o.unit.target
        consider(t.position.x, t.position.z, t.half.x, t.half.z, o.speed, 'wreck')
      }
    for (const p of stage.state.people?.people ?? [])
      if (!p.hidden && p.mood !== 'down') consider(p.x, p.z, 0.3, 0.3, 0, 'person')
    return best
  }

  function step(c: Car, ahead: Car | null, block: Block | null, move: boolean, h: number) {
    const long = c.unit.target.half.z
    let top = move ? sample(lane, lane.top, c.s) : 0
    // The first stops at the end of the road, the rest behind the one in front.
    let gap = ahead ? ahead.s - c.s - ahead.unit.target.half.z - long - 3.2 - c.speed * 0.55 : lane.length - c.s
    let room = ahead
      ? Math.sqrt(Math.max(0, ahead.speed ** 2 + 2 * 3 * gap))
      : Math.sqrt(Math.max(0, 2 * 1.8 * gap))
    if (ahead && gap < 0) room = Math.max(0, ahead.speed + gap * 0.8)
    if (block) {
      gap = block.gap - 1.6
      room = Math.min(room, Math.sqrt(Math.max(0, block.lead ** 2 + 2 * 3.5 * gap)))
    }
    if (c.pass) top = Math.min(top, 4.5)
    top = Math.min(top, room)
    const jerk = !move || top < c.speed - 2 ? 16 : 3.5
    const want = clamp((top - c.speed) * 1.6, -6, 2.2)
    c.accel += clamp(want - c.accel, -jerk * h, jerk * h)
    c.speed = Math.max(0, c.speed + c.accel * h)
    if (top === 0 && c.speed < 0.12) c.speed = c.accel = 0
    let next = Math.min(lane.length, c.s + c.speed * h)
    // However hard the stop, nobody drives into the one in front.
    if (ahead) next = Math.min(next, Math.max(c.s, ahead.s - ahead.unit.target.half.z - long - 0.6))
    if (next >= lane.length) c.speed = c.accel = 0
    c.s = next
    if (c.pass && c.s > c.pass.s + c.pass.long + long + 3) c.pass = null
    const goal = c.pass && c.s > c.pass.s - c.pass.long - long - 16 ? c.pass.side : 0
    const rate = (c.speed * 0.4 + (c.pass ? 0.35 : 0)) * h
    c.side += clamp(goal - c.side, -rate, rate)
  }

  let time = 0,
    travelled = 0,
    done = false

  function show(c: Car, dt: number) {
    const u = c.unit,
      chassis = c.ghost.chassis
    if (!alive(c)) {
      u.craft.root.userData.wreck = true
      return
    }
    const axle = chassis.base / 2
    const front = spot(lane, Math.min(lane.length, c.s + axle), c.side),
      back = spot(lane, Math.max(0, c.s - axle), c.side),
      mid = spot(lane, c.s, c.side)
    const short = Math.hypot(front.x - back.x, front.z - back.z) < 0.5
    const heading = short ? mid.h : Math.atan2(front.x - back.x, back.z - front.z)
    const x = (front.x + back.x) / 2,
      z = (front.z + back.z) / 2
    const hf = ground(front.x, front.z),
      hb = ground(back.x, back.z)
    const steer = clamp(Math.atan(angle(front.h - back.h)), -chassis.steer, chassis.steer)
    // Springs: the nose dips under the brakes and the body leans out of a bend.
    const w = chassis.spring,
      d = 2 * chassis.damping * w,
      push = (c.speed * c.speed * Math.tan(steer)) / chassis.base
    const n = Math.max(1, Math.ceil(dt / STEP - 0.05)),
      h = dt / n
    for (let i = 0; i < n; i++) {
      c.diveRate += ((c.accel * chassis.dive - c.dive) * w * w - c.diveRate * d) * h
      c.dive += c.diveRate * h
      c.leanRate += ((push * chassis.lean - c.lean) * w * w - c.leanRate * d) * h
      c.lean += c.leanRate * h
    }
    const y = (hf + hb) / 2
    u.place(x, y, z, heading)
    u.craft.root.rotation.set(Math.atan((hf - hb) / chassis.base) + c.dive, -heading, c.lean, 'YXZ')
    u.state.throttle = c.speed / 25
    u.state.roll = steer
    u.state.lamps = 1
    Object.assign(c.ghost, { x, y, z, heading, speed: c.speed, steer })
  }
  /** A wreck rolls on a little and stops. */
  function slide(c: Car, dt: number) {
    const u = c.unit,
      t = u.target
    c.ghost.dead = true
    c.ghost.claim = -1
    u.state.throttle = 0
    u.state.lamps = 0
    if (c.speed > 0) {
      c.speed = Math.max(0, c.speed - 8 * dt)
      c.s = Math.min(lane.length, c.s + c.speed * dt)
      const p = spot(lane, c.s, c.side)
      const heading = t.heading + Math.min(1, c.speed / 5) * 0.4 * dt
      u.place(p.x, ground(p.x, p.z), p.z, heading)
    }
    Object.assign(c.ghost, { x: t.position.x, z: t.position.z, heading: t.heading, speed: c.speed })
  }

  /** Cross traffic waits while the line comes through. */
  function claim(c: Car, move: boolean) {
    const g = c.ghost
    const next = crossings.find((j) => c.s > j.s - (move ? 65 : 8) && c.s < j.s + 12)
    g.claim = next && alive(c) ? next.node : -1
    g.claimFrom = g.claimTo = -2
  }

  function drive(dt: number, move: boolean) {
    const n = Math.max(1, Math.ceil(dt / STEP - 0.05)),
      h = dt / n
    const blocks = cars.map((c, i) => {
      if (!alive(c)) return null
      const block = c.squeeze > 0 ? null : lookAhead(c)
      c.squeeze -= dt
      const ahead = cars.slice(0, i).reverse().find(alive)
      // What stands right in the way is passed: a wreck at once, anything else after a wait.
      const standing = block && block.lead < 0.4
      if (move && standing && c.speed < 0.6 && block.gap < 9 && !(ahead && ahead.s < block.s)) c.stuck += dt
      else if (c.speed > 1 || !block) c.stuck = 0
      if (standing && !c.pass && (block.thing === 'wreck' || c.stuck > 3.5)) {
        const need = c.unit.target.half.x + block.wide + 0.6
        // Round it towards the middle of the road.
        c.pass = { s: block.s, long: block.long, side: block.side - need }
      }
      if (c.stuck > 10) ((c.squeeze = 5), (c.stuck = 0))
      // Already steering round it
      return block && c.pass && Math.abs(c.side - block.side) > c.unit.target.half.x + block.wide ? null : block
    })
    for (let k = 0; k < n; k++) {
      let ahead: Car | null = null
      cars.forEach((c, i) => {
        if (!alive(c)) return
        const b = blocks[i]
        if (b) b.gap = b.s - c.s - c.unit.target.half.z - b.long
        step(c, ahead, b, move, h)
        ahead = c
      })
    }
  }

  function at(fraction: number) {
    const s = start + clamp(fraction) * length
    const x = sample(lane, lane.x, s),
      z = sample(lane, lane.z, s)
    return new T.Vector3(x, ground(x, z), z)
  }
  const night = () => (stage.sky?.state.lamps.value ?? 0) > 0.3

  cars.forEach((c) => show(c, STEP))
  extras?.update(0, night())

  return {
    units,
    update(dt: number, move: boolean) {
      if (!(dt > 0)) return
      dt = Math.min(dt, 0.25)
      time += dt
      drive(dt, move)
      for (const c of cars) {
        if (alive(c)) show(c, dt)
        else (show(c, dt), slide(c, dt))
        claim(c, move)
        if (alive(c)) travelled = Math.max(travelled, c.s - start)
      }
      if (cars.some((c) => alive(c) && c.s >= lane.length - 0.6)) ((done = true), (travelled = length))
      extras?.update(time, night())
      const lead = cars.find(alive)
      const focus = lead?.unit.target.position ?? stage.camera?.position ?? at(0)
      traffic.update(dt, focus)
    },
    get progress() {
      return length > 0 ? clamp(travelled / length) : 0
    },
    get distance() {
      return clamp(travelled, 0, Math.max(0, length))
    },
    get length() {
      return Math.max(0, length)
    },
    get arrived() {
      return done
    },
    at,
    dispose() {
      extras?.dispose()
    },
  }
}
export type Convoy = ReturnType<typeof makeConvoy>
