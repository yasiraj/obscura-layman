/** Tarn Valley: an invented mountain valley behind a river canyon, with a hidden drone works. No real place is depicted. */
import * as T from 'three'
import type { Context, Mover, Site, Target } from './contract'
import { SLOTS, Shape, pieceMaterial } from './site/shape'
import { clamp } from './util'
import { growth } from './valley/growth'
import { FLOOR } from './valley/land'
import { valleyPlan } from './valley/plan'
import { EXTENT, groundMaterial, groundMeshes, paintings, shoreMap } from './valley/soil'
import { makeRiver } from './valley/water'
import { buildWorks, spots } from './valley/works'

export function makeValley(ctx: Context): Site {
  const { assets, sky } = ctx
  const root = new T.Group()
  root.name = 'valley'
  const plan = valleyPlan(),
    { land } = plan
  const kit = { stone: new Shape(), clad: new Shape(), steel: new Shape() },
    rim = new Shape()
  const { pools, masts } = buildWorks(kit, rim, plan)
  const maps = paintings(plan, pools)
  const shared = { rain: { value: 0 }, lamps: sky.state.lamps, seconds: { value: 0 } }

  // ---- ground
  const soil = groundMaterial(assets, maps, shared)
  const ground = groundMeshes(land, soil)
  root.add(...ground.meshes)
  const water = makeRiver(ctx, land)
  root.add(water.root)
  const plants = growth(assets, plan, shared, maps.ways)
  root.add(plants.root)

  // ---- buildings: three meshes made of loose pieces
  const clocks = { value: Array.from({ length: SLOTS }, () => new T.Vector4(-1, -1, -1, 0)) }
  const use = (name: string, metres: number) => {
    const t = assets.material[name].clone()
    t.repeat.setScalar(1 / metres)
    return t
  }
  const cloth = [
    use('concrete_wall_008_col', 9),
    use('concrete_wall_008_nor', 9),
    use('corrugated_iron_02_col', 4),
    use('corrugated_iron_02_nor', 4),
  ]
  const stain = assets.material.grey_plaster_col
  const looks = [
    pieceMaterial(
      'stone',
      { map: cloth[0], normalMap: cloth[1], roughness: 0.92 },
      clocks,
      shared.lamps,
      shared.rain,
      stain,
      FLOOR,
    ),
    pieceMaterial(
      'clad',
      { map: cloth[2], normalMap: cloth[3], roughness: 0.55, metalness: 0.15 },
      clocks,
      shared.lamps,
      shared.rain,
      stain,
      FLOOR,
    ),
    pieceMaterial(
      'steel',
      { roughness: 0.48, metalness: 0.2 },
      clocks,
      shared.lamps,
      shared.rain,
      stain,
      FLOOR,
    ),
  ]
  const disposables: { dispose(): void }[] = [soil, maps.ways, maps.life, plants, water, ground, ...cloth]
  ;[kit.stone, kit.clad, kit.steel, rim].forEach((s, n) => {
    const g = s.geometry(),
      i = Math.min(n, 2)
    const m = new T.Mesh(g, looks[i].m)
    m.customDepthMaterial = looks[i].depth
    m.castShadow = m.receiveShadow = true
    m.name = ['stone', 'clad', 'steel'][i]
    m.renderOrder = -14
    root.add(m)
    disposables.push(g)
  })
  for (const l of looks) disposables.push(l.m, l.depth)

  const targets = spots.map((s, i) => {
    const c = clocks.value[i + 1]
    let amount = 0
    const t: Target & { step(dt: number): void } = {
      id: s.id,
      name: s.name,
      kind: s.kind,
      side: s.side,
      heading: 0,
      hp: s.hp,
      maxHp: s.hp,
      position: new T.Vector3(s.x, s.y + s.half[1], s.z),
      half: new T.Vector3(...s.half),
      setDamage(v) {
        amount = clamp(v)
        // Repairing (a restarted mission) puts every piece back at once.
        c.x = amount < 0.3 ? -1 : Math.max(0, c.x)
        c.y = amount < 0.6 ? -1 : Math.max(0, c.y)
        c.z = amount < 1 ? -1 : Math.max(0, c.z)
        if (amount === 0) c.w = 0
      },
      step(dt) {
        if (c.x >= 0) c.x += dt
        if (c.y >= 0) c.y += dt
        if (c.z >= 0) c.z += dt
        c.w += (amount - c.w) * Math.min(1, dt * 1.6)
      },
    }
    return t
  })

  const { rivalRoad, villageRoad } = plan.roads
  const movers: Mover[] = [
    ...[0.06, 0.1, 0.14, 0.18].map((start, i): Mover => ({
      id: `convoy-${i}`,
      name: 'Supply lorry',
      craft: 'truck',
      variant: i % 2,
      kind: 'vehicle',
      side: 'rival',
      hp: 60,
      speed: 12,
      path: rivalRoad,
      start,
      back: true,
    })),
    ...[0.12, 0.62].map((start, i): Mover => ({
      id: `car-${i}`,
      name: 'Civilian car',
      craft: 'car',
      variant: i,
      kind: 'vehicle',
      side: 'civilian',
      hp: 25,
      speed: 11,
      path: villageRoad,
      start,
      back: true,
    })),
  ]
  const sun = new T.Vector3()
  const settle = () => {
    // Mountain shadows are baked, and baked again only when the weather moves the sun.
    if (sun.distanceToSquared(sky.state.direction) < 1e-6) return
    sun.copy(sky.state.direction)
    ground.shine(sun)
    plants.shine(sun)
    water.shine(sun)
  }
  settle()
  const shore = shoreMap()
  const top = (p: { x: number; y: number; z: number }) => new T.Vector3(p.x, p.y + 0.08, p.z)
  return {
    root,
    targets,
    height: land.height,
    shore,
    extent: EXTENT,
    approach: plan.approach.map((p) => new T.Vector3(p.x, p.y, p.z)),
    masts,
    defences: { launchers: plan.launchers.map(top), radars: plan.radars.map(top), guns: plan.guns.map(top) },
    movers,
    update(dt, seconds, eye) {
      settle()
      shared.rain.value = sky.state.preset.rain
      shared.seconds.value = seconds
      for (const t of targets) t.step(dt)
      plants.update(eye)
      ground.update(eye)
      water.update(seconds)
    },
    dispose() {
      root.removeFromParent()
      for (const d of disposables) d.dispose()
      shore.dispose()
    },
  }
}
