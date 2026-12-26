/** The street surfaces (see street-surface.ts), lamps with their glow and shine, parked cars, boats and yard gear. */
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Context } from '../contract'
import { random } from '../util'
import { makeNearCars } from './parked'
import { LIFT, Occ, FINE, junctions, type Layout } from './plan'
import { blocks, lamplight } from './ground'
import { lampShine, makeStreetSurfaces } from './street-surface'

const paint = (g: T.BufferGeometry, colour: string) => {
  const flat = g.index ? g.toNonIndexed() : g
  flat.deleteAttribute('uv')
  const c = new T.Color(colour),
    n = flat.getAttribute('position').count
  flat.setAttribute(
    'color',
    new T.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3),
  )
  return flat
}
const cube = (x: number, y: number, z: number, w: number, h: number, d: number, colour: string) =>
  paint(new T.BoxGeometry(w, h, d).translate(x, y, z), colour)
const merge = (list: T.BufferGeometry[]) => {
  const out = mergeGeometries(list)!
  list.forEach((g) => g.dispose())
  return out
}

type Spot = {
  x: number
  y: number
  z: number
  heading: number
  colour?: string
  scale?: [number, number, number]
}

export function makeStreets(ctx: Context, plan: Layout) {
  const root = new T.Group()
  root.name = 'streets'
  const geometries: T.BufferGeometry[] = [],
    materials: T.Material[] = [],
    textures: T.Texture[] = []
  const rnd = random(plan.spec.seed + 404)
  const wet = { value: ctx.sky.state.preset?.rain ?? 0 }
  const { roads, edges } = plan

  // ---- carriageways, kerbs and pavements
  const surfaces = makeStreetSurfaces(ctx, plan, wet)
  materials.push(surfaces.material)
  for (const mesh of surfaces.meshes) {
    geometries.push(mesh.geometry)
    root.add(mesh)
  }
  const { trims } = junctions(roads, edges)
  const { m, bits } = plan.occ,
    half = plan.extent / 2
  const open = (x: number, z: number, block: number) => {
    const i = Math.floor((x + half) / FINE),
      j = Math.floor((z + half) / FINE)
    return i >= 0 && j >= 0 && i < m && j < m && !(bits[j * m + i] & block)
  }

  // ---- instanced furniture, again tiled
  const solid = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.1 })
  materials.push(solid)
  const m4 = new T.Matrix4(),
    q = new T.Quaternion(),
    up = new T.Vector3(0, 1, 0),
    pos = new T.Vector3(),
    size = new T.Vector3(),
    tone = new T.Color()
  const culled: { mesh: T.InstancedMesh; x: number; z: number; far: number }[] = []
  function scatter(
    name: string,
    geometry: T.BufferGeometry,
    material: T.Material,
    spots: Spot[],
    o: { far?: number; shadow?: boolean; order?: number; tile?: number } = {},
  ) {
    geometries.push(geometry)
    const groups = new Map<string, Spot[]>()
    for (const s of spots) {
      const key = `${Math.floor(s.x / (o.tile ?? 800))}:${Math.floor(s.z / (o.tile ?? 800))}`
      const list = groups.get(key)
      list ? list.push(s) : groups.set(key, [s])
    }
    for (const list of groups.values()) {
      const mesh = new T.InstancedMesh(geometry, material, list.length)
      let x = 0,
        z = 0
      list.forEach((s, i) => {
        x += s.x
        z += s.z
        mesh.setMatrixAt(
          i,
          m4.compose(
            pos.set(s.x, s.y, s.z),
            q.setFromAxisAngle(up, -s.heading),
            size.set(...(s.scale ?? [1, 1, 1])),
          ),
        )
        if (s.colour) mesh.setColorAt(i, tone.set(s.colour))
      })
      mesh.computeBoundingSphere()
      mesh.name = name
      mesh.castShadow = o.shadow ?? false
      mesh.receiveShadow = true
      mesh.renderOrder = o.order ?? -12
      root.add(mesh)
      culled.push({ mesh, x: x / list.length, z: z / list.length, far: o.far ?? 1e9 })
    }
  }
  // ---- lamps, benches and bins along the pavements
  const lamps: Spot[] = [],
    pools: Spot[] = [],
    benches: Spot[] = []
  let along = 0
  for (const e of edges) {
    const a = roads.nodes[e.a],
      b = roads.nodes[e.b],
      len = Math.hypot(b.x - a.x, b.z - a.z),
      ux = (b.x - a.x) / len,
      uz = (b.z - a.z) / len
    for (; along < len; along += 38) {
      const s = along,
        side = Math.floor(s / 38 + e.a) & 1 ? 1 : -1,
        off = e.half + 0.75,
        x = a.x + ux * s - uz * off * side,
        z = a.z + uz * s + ux * off * side
      if (e.bridge < 0 && !open(x, z, Occ.lane | Occ.lot)) continue
      const inward = Math.atan2(uz * side, ux * side)
      lamps.push({ x, y: plan.surface(x, z), z, heading: inward })
      const px = x + uz * side * 2.2,
        pz = z - ux * side * 2.2
      // Longer along the street than across it, so neighbouring lamps read as one lit road.
      pools.push({ x: px, y: plan.surface(px, pz) + 0.24, z: pz, heading: inward, scale: [1.9, 1, 0.8] })
      if (e.bridge < 0 && rnd() < 0.22) {
        const back = e.half + 2.9,
          bx = a.x + ux * (s + 4) - uz * back * side,
          bz = a.z + uz * (s + 4) + ux * back * side
        if (open(bx, bz, Occ.lane | Occ.lot))
          benches.push({
            x: bx,
            y: plan.surface(bx, bz) + LIFT,
            z: bz,
            heading: Math.atan2(ux, -uz) + Math.PI / 2,
          })
      }
    }
    along -= len
  }
  const lampHead = new T.MeshStandardMaterial({ color: '#d8d2c4', emissive: '#ffb765', emissiveIntensity: 0 })
  materials.push(lampHead)
  // The arm reaches toward -Z, turned to point over the road.
  scatter(
    'lamps',
    merge([cube(0, 3.6, 0, 0.2, 7.2, 0.2, '#3a4045'), cube(0, 7.1, -0.9, 0.14, 0.14, 1.8, '#3a4045')]),
    solid,
    lamps,
    { far: 1500 },
  )
  scatter('lampHeads', new T.BoxGeometry(0.5, 0.22, 0.85).translate(0, 7.02, -1.75), lampHead, lamps, {
    far: 2600,
  })
  const glow = new Uint8Array(32 * 32 * 4)
  for (let j = 0, i = 0; j < 32; j++)
    for (let k = 0; k < 32; k++, i += 4) {
      const d = Math.hypot(k - 15.5, j - 15.5) / 15.5
      // A soft bell of light that fades out well before the edge of its square.
      glow[i] = glow[i + 1] = glow[i + 2] = 255 * Math.max(0, (Math.exp(-3.2 * d * d) - 0.041) / 0.959)
      glow[i + 3] = 255
    }
  const halo = new T.DataTexture(glow, 32, 32)
  halo.magFilter = halo.minFilter = T.LinearFilter
  halo.needsUpdate = true
  textures.push(halo)
  const pool = new T.MeshBasicMaterial({
    map: halo,
    color: '#ffa550',
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    opacity: 0,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  })
  materials.push(pool)
  scatter('lampGlow', new T.PlaneGeometry(19, 19).rotateX(-Math.PI / 2), pool, pools, { far: 4200, order: 920 })
  const shine = lampShine(plan, lamps)
  materials.push(shine.material)
  textures.push(...shine.textures)
  for (const mesh of shine.meshes) {
    geometries.push(mesh.geometry)
    root.add(mesh)
  }
  scatter(
    'benches',
    merge([
      cube(0, 0.45, 0, 2, 0.12, 0.6, '#8a5f3c'),
      cube(0, 0.85, 0.3, 2, 0.45, 0.1, '#8a5f3c'),
      cube(-0.8, 0.22, 0, 0.1, 0.44, 0.5, '#33383c'),
      cube(0.8, 0.22, 0, 0.1, 0.44, 0.5, '#33383c'),
    ]),
    solid,
    benches,
    { far: 420 },
  )

  // The same lamp light as a map, so people on the pavements stand in it.
  const side = 1024,
    lit = new Uint8Array(side * side * 4)
  for (const s of pools) {
    const cx = ((s.x + half) / plan.extent) * side,
      cz = ((s.z + half) / plan.extent) * side,
      r = (11 / plan.extent) * side
    for (let j = Math.max(0, Math.floor(cz - r)); j <= Math.min(side - 1, cz + r); j++)
      for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(side - 1, cx + r); i++) {
        const d = Math.hypot(i + 0.5 - cx, j + 0.5 - cz) / r
        if (d < 1) lit[(j * side + i) * 4] = Math.max(lit[(j * side + i) * 4], 150 * (1 - d))
      }
    // Green: what falls on the ground, wide enough that one lamp's light runs into the next
    const wide = (27 / plan.extent) * side
    for (let j = Math.max(0, Math.floor(cz - wide)); j <= Math.min(side - 1, cz + wide); j++)
      for (let i = Math.max(0, Math.floor(cx - wide)); i <= Math.min(side - 1, cx + wide); i++) {
        const d = Math.hypot(i + 0.5 - cx, j + 0.5 - cz) / wide,
          o = (j * side + i) * 4 + 1
        if (d < 1) lit[o] = Math.min(255, lit[o] + 190 * (1 - d * d) ** 2)
      }
  }
  const light = new T.DataTexture(lit, side, side)
  light.magFilter = light.minFilter = T.LinearFilter
  light.needsUpdate = true
  textures.push(light)
  lamplight.lampMap.value = light
  lamplight.lampSize.value = plan.extent

  // ---- cars: at the kerb, in the yards and car parks
  // Mostly white, grey, black and silver, as on any real street.
  const paints = [
    ...['#e4e5e3', '#e4e5e3', '#e4e5e3', '#d9dbd8', '#a9adb1', '#a9adb1', '#a9adb1'],
    ...['#6b6f74', '#6b6f74', '#44484d', '#1b1d20', '#1b1d20', '#1b1d20', '#27405f', '#7c2a26', '#9a917f'],
  ]
  const profile = (points: number[][], width: number, colour: string) => {
    const shape = new T.Shape(points.map(([z, y]) => new T.Vector2(z, y)))
    return paint(
      new T.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false })
        .rotateY(-Math.PI / 2)
        .translate(width / 2, 0, 0),
      colour,
    )
  }
  const carBody = merge([
    profile(
      [
        [-2.22, 0.36],
        [2.2, 0.36],
        [2.2, 0.98],
        [-1.05, 0.95],
        [-2.2, 0.72],
      ],
      1.82,
      '#ffffff',
    ),
    profile(
      [
        [-1.1, 0.95],
        [1.72, 0.98],
        [1.15, 1.45],
        [-0.45, 1.45],
      ],
      1.64,
      '#1d252c',
    ),
    paint(new T.PlaneGeometry(1.62, 1.55).rotateX(-Math.PI / 2).translate(0, 1.47, 0.35), '#ffffff'),
    // Sills and wheels as one dark block, and the dark patch every car stands on.
    cube(0, 0.24, 0, 1.86, 0.44, 3.5, '#101012'),
    paint(new T.PlaneGeometry(2.15, 4.65).rotateX(-Math.PI / 2).translate(0.12, 0.035, 0.1), '#17181a'),
  ])
  type Car = { x: number; z: number; heading: number; seed: number }
  const kerb: Car[] = plan.parked.map((c) => ({ x: c.x, z: c.z, heading: c.heading, seed: rnd() }))
  // More along the avenues, between the ones the game already knows.
  const taken = new Set(plan.parked.map((c) => `${Math.floor(c.x / 9)}:${Math.floor(c.z / 9)}`))
  edges.forEach((e, k) => {
    if (e.bridge >= 0 || e.half < 8) return
    const a = roads.nodes[e.a],
      b = roads.nodes[e.b],
      len = Math.hypot(b.x - a.x, b.z - a.z),
      ux = (b.x - a.x) / len,
      uz = (b.z - a.z) / len
    for (const side of [-1, 1])
      for (let s = trims[k][0] + 7; s < len - trims[k][1] - 7; s += 6.2 + rnd() * 9) {
        const off = e.half - 1.25,
          x = a.x + ux * s - uz * off * side,
          z = a.z + uz * s + ux * off * side
        if (rnd() > 0.6 || taken.has(`${Math.floor(x / 9)}:${Math.floor(z / 9)}`)) continue
        kerb.push({ x, z, heading: Math.atan2(ux * side, -uz * side), seed: rnd() })
      }
  })
  const block = blocks(plan)
  const yardCars: Car[] = block.cars.map((c) => ({ x: c.x, z: c.z, heading: c.a, seed: c.seed }))
  // No two cars in one another's place: the first to park keeps the spot.
  const spots = new Map<string, Car[]>()
  const roomFor = (c: Car) => {
    const i = Math.floor(c.x / 6),
      j = Math.floor(c.z / 6)
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const o of spots.get(`${i + a}:${j + b}`) ?? []) {
          // Side by side in a bay is fine, nose to tail needs a car's length.
          const dx = o.x - c.x,
            dz = o.z - c.z,
            along = Math.abs(dx * Math.sin(c.heading) - dz * Math.cos(c.heading)),
            across = Math.abs(dx * Math.cos(c.heading) + dz * Math.sin(c.heading)),
            turned = Math.abs(Math.sin(o.heading - c.heading)) > 0.3
          if (along < 4.9 && across < (turned ? 3.4 : 2.1)) return false
        }
    const k = `${i}:${j}`
    spots.set(k, [...(spots.get(k) ?? []), c])
    return true
  }
  const car = (c: Car): Spot => ({
    x: c.x,
    z: c.z,
    y: plan.surface(c.x, c.z) + LIFT,
    heading: c.heading,
    colour: paints[Math.floor(c.seed * paints.length)],
    scale: [1, 0.92 + ((c.seed * 37) % 1) * 0.2, 0.9 + ((c.seed * 71) % 1) * 0.14],
  })
  scatter('parked', carBody, solid, [...kerb, ...yardCars].filter(roomFor).map(car), { far: 1500, tile: 700 })
  const nearCars = makeNearCars(culled.filter((c) => c.mesh.name === 'parked').map((c) => c.mesh))
  root.add(nearCars.mesh)

  // ---- what stands in the yards
  const pick = (list: string[], seed: number) => list[Math.floor(seed * list.length) % list.length]
  const stand = (i: { x: number; z: number; a: number }): Spot => ({
    x: i.x,
    z: i.z,
    y: plan.ground(i.x, i.z),
    heading: i.a,
  })
  scatter(
    'sheds',
    merge([
      cube(0, 1.05, 0, 2.8, 2.1, 2.3, '#c9c2b4'),
      profile(
        [
          [-1.35, 2.05],
          [1.35, 2.05],
          [0, 2.75],
        ],
        3.05,
        '#6d6660',
      ),
      cube(0.6, 0.9, -1.17, 0.8, 1.7, 0.05, '#4a3f36'),
    ]),
    solid,
    block.sheds.map((i) => ({
      ...stand(i),
      colour: pick(['#ffffff', '#c7a98a', '#9fb09a', '#aab4bd', '#e8d8c0', '#b98d7a'], i.seed),
      scale: [0.8 + i.seed * 0.5, 1, 0.8 + ((i.seed * 13) % 1) * 0.4],
    })),
    { far: 1300, tile: 1100 },
  )
  scatter(
    'fences',
    merge([cube(0, 0.62, 0, 1, 1.15, 0.07, '#ffffff'), cube(0, 1.22, 0, 1, 0.08, 0.14, '#ffffff')]),
    solid,
    block.fences.map((i) => ({
      ...stand(i),
      scale: [i.len!, 1, 1],
      colour: pick(['#6f5a45', '#8a7a66', '#5c5f5b', '#b0a898'], i.seed),
    })),
    { far: 800, tile: 1100 },
  )
  scatter(
    'bins',
    merge([cube(-0.55, 0.6, 0, 0.8, 1.1, 0.75, '#ffffff'), cube(0.4, 0.45, 0.05, 0.7, 0.9, 0.7, '#8d8d8d')]),
    solid,
    block.bins.map((i) => ({
      ...stand(i),
      colour: pick(['#3f6b4a', '#4b5560', '#2e5f86', '#8a8f86', '#a5712f', '#d5d2c8'], i.seed),
      scale: [0.7 + i.seed * 0.7, 0.7 + ((i.seed * 7) % 1) * 0.5, 0.8 + ((i.seed * 3) % 1) * 0.6],
    })),
    { far: 620, tile: 1100 },
  )

  // ---- the plaza's planters and benches
  const planters: Spot[] = [],
    seats: Spot[] = []
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2,
      c = Math.cos(a),
      s = Math.sin(a)
    for (let u = -63; u <= 63; u += 9) {
      const x = plan.plaza.x + u * c - 68 * s,
        z = plan.plaza.z + u * s + 68 * c
      const spot = { x, z, y: plan.ground(x, z), heading: a }
      if (Math.round((u + 63) / 9) % 2) seats.push(spot)
      else planters.push(spot)
    }
  }
  scatter(
    'planters',
    merge([
      cube(0, 0.35, 0, 2.4, 0.7, 2.4, '#a39d90'),
      paint(new T.IcosahedronGeometry(1.15, 0).scale(1, 0.75, 1).translate(0, 1.2, 0), '#41592c'),
    ]),
    solid,
    planters,
    { far: 1300, shadow: true },
  )
  scatter(
    'seats',
    merge([
      cube(0, 0.45, 0, 2.6, 0.12, 0.65, '#77583c'),
      cube(0, 0.2, 0, 2.3, 0.4, 0.4, '#6e6c67'),
      cube(0, 0.8, 0.3, 2.6, 0.4, 0.08, '#77583c'),
    ]),
    solid,
    seats,
    { far: 700 },
  )

  // ---- jetties and moored boats along city waterfronts
  const piers: Spot[] = [],
    boats: Spot[] = []
  const placed: [number, number][] = []
  for (const e of edges) {
    if (e.bridge >= 0) continue
    const a = roads.nodes[e.a]
    if (plan.water(a.x, a.z) > 120 || rnd() > 0.4) continue
    // Walk toward the water from the street.
    const gx = plan.water(a.x + 6, a.z) - plan.water(a.x - 6, a.z),
      gz = plan.water(a.x, a.z + 6) - plan.water(a.x, a.z - 6),
      g = Math.hypot(gx, gz)
    if (g < 4) continue
    const ux = -gx / g,
      uz = -gz / g,
      reach = plan.water(a.x, a.z),
      sx = a.x + ux * reach,
      sz = a.z + uz * reach
    if (Math.abs(sx) > half - 60 || Math.abs(sz) > half - 60 || plan.water(sx + ux * 34, sz + uz * 34) > -20)
      continue
    if (placed.some(([x, z]) => Math.hypot(x - sx, z - sz) < 55)) continue
    if (
      plan.bridges.some((o) => Math.hypot((o.ax + o.bx) / 2 - sx, (o.az + o.bz) / 2 - sz) < o.length / 2 + 30)
    )
      continue
    placed.push([sx, sz])
    const heading = Math.atan2(ux, -uz),
      length = 16 + rnd() * 16
    piers.push({ x: sx + (ux * length) / 2, y: 0, z: sz + (uz * length) / 2, heading, scale: [1, 1, length] })
    for (let s = 8; s < length; s += 9)
      for (const side of [-1, 1])
        if (rnd() < 0.55)
          boats.push({
            x: sx + ux * s - uz * side * 4,
            y: -0.1,
            z: sz + uz * s + ux * side * 4,
            heading: heading + Math.PI / 2 + (rnd() - 0.5) * 0.2,
            colour: rnd() < 0.6 ? '#f1eee6' : paints[Math.floor(rnd() * paints.length)],
          })
  }
  scatter(
    'jetties',
    merge([
      cube(0, 1.35, 0, 3.4, 0.35, 1, '#8d7a60'),
      cube(-1.4, 0, 0.4, 0.4, 3, 0.02, '#4c4033'),
      cube(1.4, 0, -0.4, 0.4, 3, 0.02, '#4c4033'),
    ]),
    solid,
    piers,
    { far: 2500 },
  )
  scatter(
    'boats',
    merge([
      cube(0, 0.45, 0.4, 2.2, 0.8, 5.2, '#ffffff'),
      paint(
        new T.ConeGeometry(1.1, 2, 4)
          .rotateX(-Math.PI / 2)
          .rotateZ(Math.PI / 4)
          .scale(1, 0.5, 1)
          .translate(0, 0.45, -3.2),
        '#ffffff',
      ),
      cube(0, 1.15, 1, 1.5, 0.7, 2, '#b9c4cc'),
    ]),
    solid,
    boats,
    { far: 1600, shadow: true },
  )

  // ---- Ferrum's working yards: container stacks, cranes and tanks
  if (plan.spec.id === 'ferrum') {
    const stacks: Spot[] = [],
      cranes: Spot[] = [],
      tanks: Spot[] = []
    const tones = ['#a4432e', '#2f5d78', '#b98b2c', '#4f6b45', '#8c8f94', '#7a3b56']
    for (const q of plan.yards) {
      const c = Math.cos(q.angle),
        s = Math.sin(q.angle)
      for (let u = -q.w / 2 + 12; u < q.w / 2 - 12; u += 15)
        for (let v = -q.d / 2 + 14; v < q.d / 2 - 8; v += 28) {
          const x = q.x + u * c - v * s,
            z = q.z + u * s + v * c
          if (plan.water(x, z) < 12 || !open(x, z, Occ.road) || rnd() < 0.3) continue
          for (let k = 0, high = 1 + Math.floor(rnd() * 3); k < high; k++)
            stacks.push({
              x,
              y: plan.ground(x, z) + k * 2.65,
              z,
              heading: q.angle,
              colour: tones[Math.floor(rnd() * tones.length)],
            })
        }
    }
    // Cranes stand on the lips of the basins and along the quays.
    for (let x = -700; x < 1700; x += 60)
      for (let z = -420; z < 1000; z += 12) {
        const d = plan.water(x, z)
        if (d < 8 || d > 20 || !open(x, z, Occ.road | Occ.lot) || rnd() > 0.35) continue
        if (cranes.some((o) => Math.hypot(o.x - x, o.z - z) < 75)) continue
        const gx = plan.water(x + 6, z) - plan.water(x - 6, z),
          gz = plan.water(x, z + 6) - plan.water(x, z - 6)
        cranes.push({ x, y: plan.ground(x, z), z, heading: Math.atan2(-gx, gz) })
      }
    for (let i = 0; i < 400 && tanks.length < 40; i++) {
      const x = 700 + rnd() * 1500,
        z = 250 + rnd() * 900 - 600
      if (
        plan.water(x, z) < 30 ||
        !open(x, z, 15) ||
        !open(x + 14, z, 15) ||
        !open(x - 14, z, 15) ||
        !open(x, z + 14, 15)
      )
        continue
      if (tanks.some((o) => Math.hypot(o.x - x, o.z - z) < 34)) continue
      const r = 0.7 + rnd() * 0.6
      tanks.push({ x, y: plan.ground(x, z), z, heading: 0, scale: [r, r, r] })
    }
    scatter('containers', cube(0, 1.3, 0, 12.2, 2.6, 2.5, '#ffffff'), solid, stacks, { shadow: true })
    scatter(
      'cranes',
      merge([
        ...[-7, 7].flatMap((x) => [-6, 6].map((z) => cube(x, 17, z, 1.4, 34, 1.4, '#c56a2c'))),
        cube(0, 34.5, 0, 17, 2.4, 14, '#c56a2c'),
        cube(0, 37, -12, 3, 1.8, 52, '#d9822f'),
        cube(0, 40, 6, 5, 4, 7, '#d9d3c4'),
        cube(0, 46, 0, 1.2, 14, 1.2, '#c56a2c'),
        cube(0, 27, -30, 0.3, 19, 0.3, '#222629'),
      ]),
      solid,
      cranes,
      { shadow: true },
    )
    scatter(
      'tanks',
      merge([
        paint(new T.CylinderGeometry(12, 12, 14, 20).translate(0, 7, 0), '#c9c6bd'),
        paint(
          new T.SphereGeometry(12, 20, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.25, 1).translate(0, 14, 0),
          '#b4ada0',
        ),
      ]),
      solid,
      tanks,
      { shadow: true },
    )
  }

  // ---- market stalls in rows, their canvas faded by the sun
  const canvas = (colour: string, x: number) =>
    profile(
      [
        [-1.45, 2.15],
        [0, 2.75],
        [1.45, 2.15],
        [1.45, 2.05],
        [0, 2.62],
        [-1.45, 2.05],
      ],
      0.64,
      colour,
    ).translate(x, 0, 0)
  scatter(
    'stalls',
    merge([
      ...[-2, -1, 0, 1, 2].map((i) => canvas(i & 1 ? '#c4c1ba' : '#ffffff', i * 0.64)),
      cube(0, 0.55, 0.2, 2.7, 0.9, 1.3, '#6f5a43'),
      cube(-0.6, 1.1, 0.2, 1, 0.2, 1, '#8a6a3c'),
      cube(0.7, 1.1, 0.2, 0.9, 0.2, 1, '#5d6b3a'),
      ...[-1.5, 1.5].flatMap((x) => [-1.3, 1.3].map((z) => cube(x, 1.05, z, 0.08, 2.1, 0.08, '#4d4339'))),
    ]),
    solid,
    block.stalls.map((i) => ({
      ...stand(i),
      colour: pick(['#b4786a', '#c2aa77', '#7d979b', '#d6cfbe', '#d6cfbe', '#9a9c8c', '#8f7f92'], i.seed),
      scale: [
        0.75 + ((i.seed * 17) % 1) * 0.5,
        0.9 + ((i.seed * 5) % 1) * 0.2,
        0.8 + ((i.seed * 29) % 1) * 0.45,
      ],
    })),
    { far: 1300, shadow: true, tile: 1100 },
  )

  return {
    root,
    light,
    update(eye: T.Vector3, spare = false) {
      const lit = ctx.sky.state.lamps.value
      lampHead.emissiveIntensity = lit * 5
      // Pools show only as much as the sky is dark.
      const name = ctx.sky.state.name
      pool.opacity = lit * (name === 'night' ? 0.045 : name === 'storm' ? 0.04 : 0.03)
      lamplight.lampPower.value = lit * (name === 'night' ? 1.5 : name === 'storm' ? 0.8 : 0.5)
      wet.value = ctx.sky.state.preset?.rain ?? 0
      // Lamps mirror only in a wet road.
      // Kerb stones are the last of each road mesh's triangles. Low leaves them to the painted edge.
      for (const { geometry } of surfaces.meshes)
        geometry.setDrawRange(0, spare ? geometry.userData.flat : Infinity)
      shine.material.uniforms.gain.value = lit * wet.value * 3.3
      for (const mesh of shine.meshes) mesh.visible = lit * wet.value > 0.05
      nearCars.update(eye)
      for (const c of culled) {
        c.mesh.visible = Math.hypot(c.x - eye.x, eye.y, c.z - eye.z) < (spare ? c.far * 0.55 : c.far) + 500
        if (c.mesh.name === 'lampGlow') c.mesh.visible &&= lit > 0.05
      }
    },
    dispose() {
      for (const c of culled) c.mesh.dispose()
      nearCars.dispose()
      geometries.forEach((g) => g.dispose())
      materials.forEach((x) => x.dispose())
      textures.forEach((x) => x.dispose())
    },
  }
}
