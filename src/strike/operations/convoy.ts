/**
 * The vehicles the player looks after. They follow a lane baked from the route, so they cannot get lost
 * or jitter, and `at()` is exactly where they drive. Also runs the city's traffic and street life.
 */
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import {
  cover,
  untie,
  FEET,
  kerbRoom,
  LANE,
  makeChassis,
  makeVehicle,
  overlaps,
  STRIDE,
  type Vehicle,
  type Walker,
} from '../driving'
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
/** Metres short of a wreck that leave room to swing out round it */
const SWING = 9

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
  /** Metres of the lane ahead that nothing is standing in */
  clear: number
  /** Too close to a wreck to swing round it: how far back it may go now, as a place along the lane */
  back: number | null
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
  options: { seed: number; kind: ConvoyKind; speed: number; count: number; traffic?: number },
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
      clear: Infinity,
      back: null,
      dive: 0,
      diveRate: 0,
      lean: 0,
      leanRate: 0,
    }
  })
  // The route as road nodes; the last point may stop part of the way down a street.
  const { nodes, links } = world.roads
  const path = route.map((p) => nodes.findIndex((n) => Math.hypot(n.x - p.x, n.z - p.z) < 0.5))
  const last = path.length - 1
  if (last > 0 && path[last] < 0 && path[last - 1] >= 0) {
    const a = nodes[path[last - 1]],
      h = Math.atan2(route[last].x - a.x, route[last].z - a.z)
    path[last] =
      links[path[last - 1]].find(
        (j) => Math.abs(angle(Math.atan2(nodes[j].x - a.x, nodes[j].z - a.z) - h)) < 0.02,
      ) ?? -1
  }
  /** Streets where an oncoming car could not get by the widest of the column */
  const narrow = new Set<string>()
  const widest = Math.max(0, ...units.map((u) => u.target.half.x))
  const kerbs = kerbRoom(world.roads, world.parked ?? [])
  /** Metres from a point to the nearest of the baked lane, roughly */
  const clear = (x: number, z: number) => {
    let best = Infinity
    for (let k = 0; k < lane.x.length; k++) best = Math.min(best, (lane.x[k] - x) ** 2 + (lane.z[k] - z) ** 2)
    return Math.sqrt(best)
  }
  for (let i = 1; units.length && i < path.length; i++) {
    const a = path[i - 1],
      b = path[i]
    if (a < 0 || b < 0) continue
    const p = nodes[a],
      q = nodes[b],
      long = Math.hypot(q.x - p.x, q.z - p.z),
      ux = (q.x - p.x) / long,
      uz = (q.z - p.z) / long
    const free = kerbs[b][links[b].indexOf(a)] ?? Infinity
    // Where an oncoming lorry would run, checked against the corners the column really cuts.
    const off = clamp(Math.min(free / 2, free - 1.5), 0.95, LANE)
    // At a junction the turns are dealt with by who goes when.
    const from = links[a].length > 2 ? 9 : 0,
      to = long - (links[b].length > 2 ? 9 : 0)
    for (let d = from; d <= to; d += 3)
      if (clear(p.x + ux * d + uz * off, p.z + uz * d - ux * off) < widest + 1.27 + 0.3) {
        narrow.add(a + '>' + b)
        break
      }
  }
  const alive = (c: Car) => c.unit.target.hp > 0

  /** How far along the lane each node of the route is */
  const marks = path.map((node) => {
    if (node < 0) return -1
    const n = nodes[node]
    let best = 30 ** 2,
      at = -1
    for (let k = 0; k < lane.x.length; k += 2) {
      const d = (lane.x[k] - n.x) ** 2 + (lane.z[k] - n.z) ** 2
      if (d < best) ((best = d), (at = (k / (lane.x.length - 1)) * lane.length))
    }
    return at
  })
  /** The route's streets: which stretch of the lane runs down each, both ways where nobody can pass */
  const along = new Map<string, { from: number; to: number }>()
  for (let i = 1; units.length && i < path.length; i++) {
    const a = path[i - 1],
      b = path[i]
    if (a < 0 || b < 0) continue
    const span = { from: marks[i - 1], to: marks[i] < 0 ? lane.length : marks[i] }
    along.set(a + '>' + b, span)
    if (narrow.has(a + '>' + b)) along.set(b + '>' + a, span)
  }

  // ---- the road the column will need

  /** Half the width of the road kept for it, and metres between the boxes it is made of */
  const longest = Math.max(0, ...units.map((u) => u.target.half.z)) + 0.35
  const kept = widest + 0.2,
    EVERY = 2,
    CELL = 10
  const boxes = units.length ? Math.floor(lane.length / EVERY) + 1 : 0
  const road = new Float64Array(boxes * 3),
    cells = new Map<number, number[]>()
  const cell = (x: number, z: number) => Math.floor(x / CELL) * 8192 + Math.floor(z / CELL)
  for (let i = 0; i < boxes; i++) {
    const p = spot(lane, i * EVERY, 0),
      k = cell(p.x, p.z)
    road.set([p.x, p.z, p.h], i * 3)
    cells.get(k)?.push(i) ?? cells.set(k, [i])
  }
  // At a bend the front and tail of a long truck extend outside the
  // centreline strip. Reserve the swept vehicle, not just its centre.
  const reach = new Float32Array(boxes).fill(EVERY / 2)
  for (let k = 1; k < boxes - 1; k++) {
    const turn = Math.abs(angle(road[(k + 1) * 3 + 2] - road[(k - 1) * 3 + 2]))
    if (turn > 0.018) reach[k] = longest
  }
  const envelope = Math.hypot(kept, longest)
  /** The stretch of lane it needs now: behind the last vehicle to well ahead of the first, and a box round it */
  const need = { from: 1, to: 0, front: 0, pace: speed, west: 0, east: 0, north: 0, south: 0 }
  /** The other side of the road, kept as well while the column has a wreck to get round there */
  let detour: { from: number; to: number; side: number } | null = null
  /** Seconds until the column needs any of the road under this box, looking `until` this far along. */
  function reaches(x: number, z: number, heading: number, wide: number, long: number, until: number) {
    let soonest = Infinity
    const r = Math.hypot(wide, long) + envelope + Math.abs(detour?.side ?? 0)
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++)
        for (const k of cells.get(i * 8192 + j) ?? []) {
          const at = k * EVERY
          if (at < need.from || at > until) continue
          const eta = Math.max(0, at - need.front) / need.pace
          if (eta >= soonest) continue
          const h = road[k * 3 + 2],
            over = detour && at >= detour.from && at <= detour.to ? detour.side : 0
          const on = (side: number) =>
            overlaps(
              x,
              z,
              heading,
              wide,
              long,
              road[k * 3] + Math.cos(h) * side,
              road[k * 3 + 1] + Math.sin(h) * side,
              h,
              kept,
              reach[k],
            )
          if (on(0) || (over && on(over))) soonest = eta
        }
    return soonest
  }
  /** Seconds until the column needs any of the road under this box; Infinity if not just yet. */
  function due(x: number, z: number, heading: number, wide: number, long: number) {
    if (need.to < need.from) return Infinity
    const r = Math.hypot(wide, long) + envelope + Math.abs(detour?.side ?? 0)
    if (x < need.west - r || x > need.east + r || z < need.north - r || z > need.south + r) return Infinity
    return reaches(x, z, heading, wide, long, need.to)
  }
  /** Is this box on road the column has still to come along? */
  const coming = (x: number, z: number, heading: number, wide: number, long: number) =>
    need.to >= need.from && reaches(x, z, heading, wide, long, lane.length) < Infinity
  /** Is the street from one node to the next shut to everyone else for now? */
  function shut(a: number, b: number) {
    const span = along.get(a + '>' + b)
    if (!span || need.to < need.from) return false
    // Route the public away from the escort's lane before they join a long
    // stretch without an exit. Release each block after the tail passes.
    return span.to >= need.from - 5
  }
  /** Seconds the column has been waiting for something in its way */
  const waiting = () => cars.reduce((most, c) => (alive(c) ? Math.max(most, c.stuck) : most), 0)
  function reserve(move: boolean) {
    const column = cars.filter(alive)
    need.from = 1
    need.to = 0
    if (!column.length) return
    const lead = column[0],
      tail = column[column.length - 1]
    need.from = tail.s - tail.unit.target.half.z - 2
    need.front = lead.s + lead.unit.target.half.z
    need.pace = Math.max(lead.speed, speed * 0.85)
    // Standing still it only keeps what it is on top of; so too when stuck, to let a knot ahead untie itself.
    need.to = need.front + (move && !done && waiting() < 12 ? need.pace * 14 : 4)
    need.west = need.north = Infinity
    need.east = need.south = -Infinity
    const end = Math.min(boxes - 1, Math.ceil(need.to / EVERY))
    for (let k = Math.max(0, Math.floor(need.from / EVERY)); k <= end; k++) {
      need.west = Math.min(need.west, road[k * 3])
      need.east = Math.max(need.east, road[k * 3])
      need.north = Math.min(need.north, road[k * 3 + 1])
      need.south = Math.max(need.south, road[k * 3 + 1])
    }
  }

  // Stand the column on its mark first: the civilians are spread round it.
  let time = 0,
    travelled = 0,
    done = false
  cars.forEach((c) => show(c, STEP))
  reserve(true)
  const traffic = makeTraffic(stage, {
    seed: options.seed,
    count: options.traffic,
    route,
    others: cars.map((c) => c.ghost),
    shut: units.length ? shut : undefined,
    due: units.length ? due : undefined,
    kept: units.length ? coming : undefined,
  })
  makeStreetLife(stage, { seed: options.seed, route })
  // People judge their gap from every vehicle on the street, and hear the column before they see it.
  const folk = stage.state.people as {
    mind?(vehicles: Vehicle[]): void
    column?(way: Lane, members: { s: number; ghost: Vehicle }[], speed: number): void
  } | null
  folk?.mind?.(traffic.town.vehicles)
  if (cars.length) folk?.column?.(lane, cars, speed)

  type Block = {
    /** Metres it can still go, where along the lane that is, and how fast the thing is leaving */
    gap: number
    stop: number
    lead: number
    /** Where the thing is along the lane, how long and wide it is that way, and metres right of the lane */
    s: number
    long: number
    side: number
    wide: number
    thing: 'wreck' | 'car' | 'person' | 'walker'
    car?: (typeof traffic.cars)[number]
  }
  type Thing = {
    x: number
    z: number
    h: number
    wide: number
    long: number
    speed: number
    thing: Block['thing']
    car?: Block['car']
    /** Road it has taken: x, z, heading, over and over */
    foot?: Float64Array
    feet: number
    /** A circle round all of it */
    mid: { x: number; z: number; r: number }
  }
  const things: Thing[] = []
  /** Everything that could be met within `reach` metres */
  function around(c: Car, reach: number) {
    things.length = 0
    const here = spot(lane, c.s, c.side),
      far = reach + 40
    const add = (t: Omit<Thing, 'mid'>, mid = { x: t.x, z: t.z, r: Math.hypot(t.wide, t.long) }) => {
      if (Math.abs(mid.x - here.x) < far && Math.abs(mid.z - here.z) < far) things.push({ ...t, mid })
    }
    for (const o of traffic.cars) {
      if (Math.abs(o.x - here.x) > far + 40 || Math.abs(o.z - here.z) > far + 40) continue
      add(
        {
          x: o.x,
          z: o.z,
          h: o.heading,
          wide: o.chassis.wide,
          long: o.chassis.long,
          speed: o.speed,
          thing: o.dead ? 'wreck' : 'car',
          car: o,
          foot: o.foot,
          feet: o.feet,
        },
        { x: o.cover[0], z: o.cover[1], r: o.cover[2] },
      )
    }
    for (const o of cars)
      if (o !== c && !alive(o)) {
        const t = o.unit.target
        add({
          x: t.position.x,
          z: t.position.z,
          h: t.heading,
          wide: t.half.x,
          long: t.half.z,
          speed: o.speed,
          thing: 'wreck',
          feet: 0,
        })
      }
    for (const o of world.parked ?? [])
      add({ x: o.x, z: o.z, h: o.heading, wide: o.wide, long: o.long, speed: 0, thing: 'wreck', feet: 0 })
    for (const p of (stage.state.people?.people ?? []) as Walker[]) {
      if (p.hidden) continue
      const walking = p.clip === 'walk' || p.clip === 'run' || p.clip === 'limp'
      // Waiting on each other for this long, a standing one is steered round.
      const thing = walking || (p.crossing && c.stuck < 10) ? 'walker' : 'person'
      const one = { x: p.x, z: p.z, h: 0, wide: 0.3, long: 0.3, speed: 0, thing, feet: 0 } as const
      add(one)
      // Someone on a crossing: also where they are about to be.
      if (p.crossing && walking)
        for (const t of [0.8, 1.6]) {
          const q = (p.clip === 'run' ? 3.2 : 1.3) * t
          add({ ...one, x: p.x + Math.sin(p.heading) * q, z: p.z + Math.cos(p.heading) * q })
        }
    }
  }
  /** Where across the lane it will be `d` metres on, going round whatever it is going round. */
  function across(c: Car, pass: Car['pass'], d: number) {
    const s = c.s + d,
      long = c.unit.target.half.z
    const goal = pass && s > pass.s - pass.long - long - 16 && s < pass.s + pass.long + long + 3 ? pass.side : 0
    return c.side + clamp(goal - c.side, -0.4 * d, 0.4 * d)
  }
  /** Would its body, stood there, be in this or on road it has taken? */
  function meets(c: Car, p: { x: number; z: number; h: number }, t: Thing) {
    const { x: wide, z: long } = c.unit.target.half
    const w = wide + 0.12,
      l = long + 0.25
    if ((p.x - t.mid.x) ** 2 + (p.z - t.mid.z) ** 2 > (Math.hypot(w, l) + t.mid.r) ** 2) return false
    if (overlaps(p.x, p.z, p.h, w, l, t.x, t.z, t.h, t.wide, t.long)) return true
    for (let i = 0; i < t.feet * 3; i += 3)
      if (overlaps(p.x, p.z, p.h, w, l, t.foot![i], t.foot![i + 1], t.foot![i + 2], t.wide, t.long)) return true
    return false
  }
  /** Is there nothing just behind it? */
  function roomBehind(c: Car) {
    around(c, 12)
    const p = spot(lane, c.s - 0.6, c.side),
      fx = Math.sin(p.h),
      fz = -Math.cos(p.h)
    return !things.some((t) => (t.x - p.x) * fx + (t.z - p.z) * fz < 0 && meets(c, p, t))
  }
  /** The first thing its body would meet on the way it means to go, if any within `reach` metres. */
  function sweep(c: Car, pass: Car['pass'], reach: number): Block | null {
    const here = spot(lane, c.s, c.side)
    for (let d = 1; d <= reach; d += 1) {
      if (c.s + d > lane.length) return null
      const p = spot(lane, c.s + d, across(c, pass, d))
      for (const t of things) {
        if (!meets(c, p, t)) continue
        // Already against it: fine as long as this leads away from it, or it is behind.
        const fx = Math.sin(here.h),
          fz = -Math.cos(here.h)
        if ((t.x - here.x) * fx + (t.z - here.z) * fz < 0) continue
        const q = spot(lane, c.s + d, 0),
          turn = Math.abs(Math.sin(t.h - q.h)),
          keep = Math.sqrt(1 - turn * turn)
        const at = c.s + d + (t.x - p.x) * Math.sin(q.h) - (t.z - p.z) * Math.cos(q.h)
        return {
          gap: d - 1,
          stop: c.s + d - 1,
          lead: Math.max(0, t.speed * Math.cos(t.h - q.h)),
          s: at,
          long: t.long * keep + t.wide * turn,
          side: (t.x - q.x) * Math.cos(q.h) + (t.z - q.z) * Math.sin(q.h),
          wide: t.wide * keep + t.long * turn,
          thing: t.thing,
          car: t.car,
        }
      }
    }
    return null
  }
  /** The civilian car in the way of the last way round that was tried and not found */
  let sitting: NonNullable<Block['car']> | undefined
  /** Is there a clear way past this on one side or the other? Towards the middle of the road first. */
  function wayRound(c: Car, block: Block) {
    const need = c.unit.target.half.x + block.wide + 0.6
    const sides = [block.side - need, block.side + need]
    if (block.side < -1.5) sides.reverse()
    const reach = block.s - c.s + block.long + c.unit.target.half.z + 8
    for (const side of sides) {
      if (side < -7 || side > 2.2) continue
      const pass = { s: block.s, long: block.long, side }
      const hit = sweep(c, pass, reach)
      if (!hit) return pass
      sitting ??= hit.car
    }
    return null
  }

  /** Metres a vehicle has fallen behind its place in the column */
  const lag = (c: Car, ahead: Car) =>
    ahead.s - c.s - ahead.unit.target.half.z - c.unit.target.half.z - 4.5 - c.speed * 0.55
  function step(c: Car, ahead: Car | null, block: Block | null, move: boolean, h: number, limit: number) {
    const long = c.unit.target.half.z
    if (c.back !== null) {
      c.s = Math.max(Math.min(c.s, c.back), c.s - 2 * h)
      c.speed = c.accel = 0
      return
    }
    let top = move ? sample(lane, lane.top, c.s) : 0
    // Falling behind, it may press on a little, subject to the next vehicle keeping up.
    if (ahead) top *= 1 + 0.25 * clamp((lag(c, ahead) - 4) / 10)
    top = Math.min(top, limit)
    // The first stops at the end of the road, the rest behind the one in front.
    let gap = ahead ? ahead.s - c.s - ahead.unit.target.half.z - long - 3.2 - c.speed * 0.55 : lane.length - c.s
    let room = ahead
      ? Math.sqrt(Math.max(0, ahead.speed ** 2 + 2 * 3 * gap))
      : Math.sqrt(Math.max(0, 2 * 1.8 * gap))
    if (ahead && gap < 0) room = Math.max(0, ahead.speed + gap * 0.8)
    if (block) {
      // Short of the paint for people on a crossing, if there is still room to stop there; and well short of
      // a wreck with no way round it yet, to have room to swing out.
      const short = block.thing === 'walker' ? 2 : block.thing === 'wreck' && !c.pass ? SWING : 0.8
      gap = block.gap - (block.gap - short > (c.speed * c.speed) / 8 ? short : 0.8)
      room = Math.min(room, Math.sqrt(Math.max(0, block.lead ** 2 + 2 * 3.5 * gap)))
    }
    if (c.pass) top = Math.min(top, 7)
    top = Math.min(top, room)
    let want = clamp((top - c.speed) * 1.6, -6, 2.2)
    const jerk = !move || top < c.speed - 2 ? 16 : 3.5
    // Easing towards a speed always runs late, so with something ahead it also brakes for the metres left.
    if (block && c.speed > block.lead) {
      const must = (c.speed ** 2 - block.lead ** 2) / (2 * Math.max(0.3, gap))
      if (must > 2.5) want = Math.min(want, -Math.min(8, must))
    }
    c.accel += clamp(want - c.accel, -jerk * h, jerk * h)
    c.speed = Math.max(0, c.speed + c.accel * h)
    if (top === 0 && c.speed < 0.12) c.speed = c.accel = 0
    let next = Math.min(lane.length, c.s + c.speed * h)
    // However hard the stop, nobody drives into the one in front.
    if (ahead) next = Math.min(next, Math.max(c.s, ahead.s - ahead.unit.target.half.z - long - 0.6))
    // Nor, at a crawl, into anything else.
    if (block && c.speed < 4 && next > Math.max(c.s, block.stop)) {
      next = Math.max(c.s, block.stop)
      c.speed = c.accel = 0
    }
    if (next >= lane.length) c.speed = c.accel = 0
    c.s = next
    c.clear = block ? Math.max(0, block.stop - next) : Infinity
    if (c.pass && c.s > c.pass.s + c.pass.long + long + 3) c.pass = null
    // Sideways only as it goes forwards, at the slant the look ahead allowed for.
    const goal = c.pass && c.s > c.pass.s - c.pass.long - long - 16 ? c.pass.side : 0
    const rate = c.speed * 0.4 * h
    c.side += clamp(goal - c.side, -rate, rate)
  }

  function show(c: Car, dt: number, going = false) {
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
    // Halted but about to move, it does not pass for parked: or people would file across it for ever.
    const told = going ? Math.max(c.speed, 0.65) : c.speed
    Object.assign(c.ghost, { x, y, z, heading, speed: told, steer })
    // And it holds the road to where it could stop, so that nobody drives into that. Never past what it is
    // waiting for, which could then not get out of its way.
    const hold = going || c.speed > 0.5 ? (c.speed * c.speed) / 6 + c.speed * 0.4 + 2 : 0
    const long = Math.min(hold, c.clear)
    let k = 0
    for (let ahead = STRIDE; k < FEET && ahead <= long && c.s + ahead <= lane.length; ahead += STRIDE, k++) {
      const p = spot(lane, c.s + ahead, across(c, c.pass, ahead))
      c.ghost.foot.set([p.x, p.z, p.h], k * 3)
    }
    c.ghost.feet = k
    cover(c.ghost)
  }
  /** A wreck rolls on a little and stops. */
  function slide(c: Car, dt: number) {
    const u = c.unit,
      t = u.target
    c.ghost.dead = true
    c.ghost.feet = 0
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
    cover(c.ghost)
  }

  /** Drivers already on the route make for the next exit when the column approaches. */
  function hurry() {
    const lead = cars.find(alive)
    if (!lead) return
    const { x, z, heading } = lead.ghost,
      fx = Math.sin(heading),
      fz = -Math.cos(heading)
    for (const o of traffic.cars) {
      const f = (o.x - x) * fx + (o.z - z) * fz,
        side = (o.z - z) * fx - (o.x - x) * fz
      const ahead =
        f > 0 && f < Math.max(65, speed * 8) && Math.abs(side) < 3 && Math.cos(o.heading - heading) > 0.8
      o.urge = ahead ? speed + 1.5 : 0
    }
  }
  /** Asks one of the queue in its way to back up. */
  function giveRoom(first: (typeof traffic.cars)[number]) {
    const queue: typeof traffic.cars = []
    for (let o: typeof first | undefined = first; o && queue.length < 8 && !queue.includes(o);) {
      queue.push(o)
      const next: object | null = o.blocker
      o = traffic.cars.find((c) => c === next)
    }
    untie(queue, traffic.town)
  }
  /** Civilian cars that had to be taken out of the way */
  let cleared = 0
  const limits = new Float64Array(cars.length)
  function drive(dt: number, move: boolean) {
    const n = Math.max(1, Math.ceil(dt / STEP - 0.05)),
      h = dt / n
    const backing = new Set<Car>()
    let round: typeof detour = null
    const blocks = cars.map((c, i) => {
      c.back = null
      if (!alive(c)) return null
      // Far enough to stop in, and as far as the next place it might have to swerve round.
      const reach = 16 + (c.speed * c.speed) / 5
      around(c, reach)
      const block = sweep(c, c.pass, reach)
      const ahead = cars.slice(0, i).reverse().find(alive)
      // What stands right in the way is passed: a wreck at once, anything else after a moment.
      // Someone walking is only waited for. A car still moving across will soon be gone.
      const standing = block && block.lead < 0.4 && !(block.car && block.car.speed > 0.6)
      if (move && standing && block.gap < 14 && !(ahead && ahead.s < block.s)) c.stuck += dt
      else if (c.speed > 1 || !block) c.stuck = 0
      if (standing && block.thing !== 'walker') {
        const wait = block.thing === 'wreck' ? 0 : block.thing === 'car' ? 0.6 : 1.2
        // Only a way that is clear all along: otherwise it waits.
        if (block.thing === 'wreck' ? block.gap < 30 : c.stuck > wait) {
          sitting = undefined
          const way = wayRound(c, block)
          c.pass = way ?? c.pass
          if (!way && block.thing === 'wreck') {
            // Traffic is told to leave the other side of the road to it.
            const side = block.side - (c.unit.target.half.x + block.wide + 0.6)
            round ??= { from: block.s - block.long - 20, to: block.s + block.long + 12, side }
            // Too close to swing round: it backs off until there is room, as a driver would.
            if (move && block.gap < SWING - 1 && c.speed < 0.2) backing.add(c)
            if (c.stuck > 8 && sitting) giveRoom(sitting)
          }
        }
      }
      // A car that still will not go is taken away, out of sight: it, or whoever it is waiting behind.
      let knot = c.stuck > 6 ? block?.car : undefined
      for (let i = 0; knot && !knot.dead && i < 8; i++) {
        if (traffic.move(knot, c.unit.target.position)) {
          ;((c.stuck = 0), cleared++)
          break
        }
        const next = knot.blocker
        knot = traffic.cars.find((o) => o === next)
      }
      // With all of them in view, one backs out of the way, as drivers do for an escort.
      if (c.stuck > 8 && block?.car) giveRoom(block.car)
      return block
    })
    for (const c of cars)
      if (alive(c) && c.pass)
        round ??= { from: c.pass.s - c.pass.long - 20, to: c.pass.s + c.pass.long + 12, side: c.pass.side }
    detour = round
    // Whoever is right behind one that is backing off backs off too.
    const column = cars.filter(alive)
    column.forEach((c, i) => {
      const next = column[i + 1],
        least = next ? next.s + next.unit.target.half.z + c.unit.target.half.z + 0.6 : 0
      if (!backing.has(c)) return
      if (next && c.s - least < 0.8) backing.add(next)
      if (roomBehind(c)) c.back = least
    })
    for (let k = 0; k < n; k++) {
      // Relay a growing gap up the column. All vehicles ahead of a delayed
      // one ease off together; those behind it are still free to catch up.
      let next: Car | undefined
      let limit = Infinity
      for (let i = cars.length - 1; i >= 0; i--) {
        const c = cars[i]
        if (!alive(c)) continue
        if (next) {
          const space = c.s - next.s - c.unit.target.half.z - next.unit.target.half.z
          limit = Math.min(limit, Math.max(0, next.speed + 0.85 * (25 - space)))
        }
        limits[i] = limit
        next = c
      }
      let ahead: Car | null = null
      cars.forEach((c, i) => {
        if (!alive(c)) return
        const b = blocks[i]
        if (b) b.gap = b.stop - c.s
        step(c, ahead, b, move, h, limits[i])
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

  extras?.update(0, night())

  return {
    units,
    traffic,
    /** Times a civilian car would not clear the way and was taken away */
    get cleared() {
      return cleared
    },
    update(dt: number, move: boolean) {
      if (!(dt > 0)) return
      dt = Math.min(dt, 0.25)
      time += dt
      drive(dt, move)
      // Held up very long, it says it is standing, so that whoever it holds up may walk round.
      const going = move && !done && waiting() < 20
      for (const c of cars) {
        if (alive(c)) show(c, dt, going)
        else (show(c, dt), slide(c, dt))
        if (alive(c)) travelled = Math.max(travelled, c.s - start)
      }
      if (cars.some((c) => alive(c) && c.s >= lane.length - 0.6)) ((done = true), (travelled = length))
      extras?.update(time, night())
      reserve(move)
      const lead = cars.find(alive)
      const focus = lead?.unit.target.position ?? stage.camera?.position ?? at(0)
      if (move && !done) hurry()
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
