/** Sable Strait: an invented sea strait with a launch platform, boat pens and a fishing village. No real place is depicted. */
import * as T from 'three'
import type { Context, Site, Target } from './contract'
import { SLOTS, Shape, pieceMaterial } from './site/shape'
import { makeBuilder, type Site as Place } from './strait/build'
import { bake, lamplight, makeGlow, type Lamp } from './strait/glow'
import { makeLand } from './strait/land'
import { buildDepot, buildMast, buildPens, SHADES as PEN_SHADES } from './strait/pens'
import {
  BEACON,
  BEACONS,
  DEPOT,
  LIGHT,
  MAST,
  ROUTE,
  guns,
  launchers,
  movers,
  pads,
  radars,
} from './strait/plan'
import { buildPlatform, FLARE, SHADES } from './strait/platform'
import { EXTENT, PENS, VILLAGE, makeRelief, type Pad } from './strait/relief'
import { buildBeacons, buildLighthouse, buildVillage } from './strait/village'
import { clamp } from './util'

export function makeStrait(ctx: Context): Site {
  const { assets, sky } = ctx
  const root = new T.Group()
  root.name = 'strait'
  const land = makeRelief(pads)
  const list: (Place & { id: string; name: string; kind: Target['kind']; side: Target['side']; hp: number })[] =
    [
      {
        id: 'platform',
        name: 'Missile platform',
        kind: 'infrastructure',
        side: 'rival',
        x: 0,
        y: 0,
        z: 0,
        half: [33, 36, 33],
        hp: 320,
        slot: 1,
      },
      {
        id: 'pens',
        name: 'Boat pens',
        kind: 'building',
        side: 'rival',
        x: PENS.x,
        y: 0,
        z: PENS.z,
        half: [142, 17, 45],
        hp: 300,
        slot: 2,
      },
      {
        id: 'depot',
        name: 'Fuel depot',
        kind: 'infrastructure',
        side: 'rival',
        x: DEPOT.x,
        y: DEPOT.y,
        z: DEPOT.z,
        half: [25, 7, 25],
        hp: 110,
        slot: 3,
      },
      {
        id: 'mastA',
        name: 'Radio station',
        kind: 'building',
        side: 'rival',
        x: MAST.x,
        y: MAST.y,
        z: MAST.z,
        half: [9, 24, 7],
        hp: 90,
        slot: 4,
      },
      {
        id: 'village',
        name: 'Fishing village',
        kind: 'building',
        side: 'civilian',
        x: VILLAGE.x - 60,
        y: 0,
        z: VILLAGE.z,
        half: [150, 24, 225],
        hp: 200,
        slot: 5,
      },
      {
        id: 'lighthouse',
        name: 'Lighthouse',
        kind: 'building',
        side: 'civilian',
        x: LIGHT.x,
        y: LIGHT.y,
        z: LIGHT.z,
        half: [5, 16, 5],
        hp: 100,
        slot: 6,
      },
    ]
  const at = Object.fromEntries(list.map((s) => [s.id, s]))

  // ---- structures, in two groups that can be culled apart
  const lamps: Lamp[] = []
  const kits = [0, 1].map(() => ({ stone: new Shape(), clad: new Shape(), steel: new Shape() }))
  const rival = makeBuilder(kits[0], lamps, 2207),
    civil = makeBuilder(kits[1], lamps, 911)
  buildPlatform(rival, at.platform)
  buildPens(rival, at.pens)
  buildDepot(rival, at.depot)
  buildMast(rival, at.mastA)
  buildVillage(civil, at.village, land.height)
  buildLighthouse(civil, at.lighthouse, LIGHT.y)
  buildBeacons(civil, land.height, land.feet)

  // ---- light volumes
  const near = (x0: number, z0: number, x1: number, z1: number) =>
    lamps.filter((l) => l.at[0] > x0 && l.at[0] < x1 && l.at[2] > z0 && l.at[2] < z1)
  const volumes = [
    bake([-66, -2, -56], [54, 82, 56], [2.6, 2.6], near(-80, -60, 60, 60), SHADES, 1),
    bake(
      [PENS.x - 176, -4, -522],
      [PENS.x + 176, 64, -384],
      [4, 3.4],
      near(PENS.x - 180, -520, PENS.x + 180, -380),
      PEN_SHADES,
      2,
    ),
    bake(
      [DEPOT.x - 50, DEPOT.y - 24, DEPOT.z - 50],
      [DEPOT.x + 50, DEPOT.y + 24, DEPOT.z + 50],
      [5, 4],
      near(DEPOT.x - 40, DEPOT.z - 40, DEPOT.x + 40, DEPOT.z + 40),
      [],
      3,
    ),
    bake(
      [MAST.x - 34, MAST.y - 16, MAST.z - 30],
      [MAST.x + 34, MAST.y + 20, MAST.z + 34],
      [4, 3],
      near(MAST.x - 20, MAST.z - 20, MAST.x + 20, MAST.z + 20),
      [],
      4,
    ),
    bake(
      [VILLAGE.x - 330, -6, VILLAGE.z - 260],
      [VILLAGE.x + 130, 76, VILLAGE.z + 260],
      [6, 4.5],
      near(VILLAGE.x - 330, VILLAGE.z - 260, VILLAGE.x + 130, VILLAGE.z + 260),
      [],
      5,
    ),
    bake(
      [LIGHT.x - 34, LIGHT.y - 14, LIGHT.z - 34],
      [LIGHT.x + 38, LIGHT.y + 40, LIGHT.z + 34],
      [4, 4],
      near(LIGHT.x - 30, LIGHT.z - 30, LIGHT.x + 30, LIGHT.z + 30),
      [],
      6,
    ),
  ]
  const dark = { value: volumes.map(() => 0) }
  const light = lamplight(volumes, dark)

  const clocks = { value: Array.from({ length: SLOTS }, () => new T.Vector4(-1, -1, -1, 0)) }
  const lampLevel = sky.state.lamps
  const use = (name: string, metres: number) => {
    const t = assets.material[name].clone()
    t.repeat.setScalar(1 / metres)
    return t
  }
  const maps = [
    use('concrete_wall_008_col', 9),
    use('concrete_wall_008_nor', 9),
    use('corrugated_iron_02_col', 4),
    use('corrugated_iron_02_nor', 4),
  ]
  const wet = { value: 0 },
    stain = assets.material.grey_plaster_col
  const trash: { dispose(): void }[] = [...maps, ...volumes.map((v) => v.map)]
  const options: ['stone' | 'clad' | 'steel', T.MeshStandardMaterialParameters][] = [
    ['stone', { map: maps[0], normalMap: maps[1], roughness: 0.9 }],
    ['clad', { map: maps[2], normalMap: maps[3], roughness: 0.6, metalness: 0.1 }],
    ['steel', { roughness: 0.5, metalness: 0.2 }],
  ]
  const looks = options.map(([kind, o]) => {
    // A soil level far overhead turns the soil line off; the sea leaves its own marks here.
    const look = pieceMaterial(kind, o, clocks, lampLevel, wet, stain, 1000)
    const first = look.m.onBeforeCompile
    look.m.customProgramCacheKey = () => 'strait-' + kind
    look.m.onBeforeCompile = (s, r) => {
      first.call(look.m, s, r)
      Object.assign(s.uniforms, light.uniforms)
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\n' + light.glsl)
        .replace(
          '#include <lights_physical_fragment>',
          `float tide=vSpot.y+(mid-.27)*9.;float weed=smoothstep(3.2,1.,tide)*step(vSpot.y,7.),damp=smoothstep(8.,2.5,tide)*step(vSpot.y,12.);
diffuseColor.rgb=mix(diffuseColor.rgb*(1.-.4*damp),vec3(.024,.03,.018)*(.4+2.*fine),weed*.92);roughnessFactor=mix(roughnessFactor,.3,max(weed,damp*.7));
if(lamps>0.)totalEmissiveRadiance+=diffuseColor.rgb*(1.-glass)*lamplight(vSpot,inverseTransformDirection(normal,viewMatrix))*lamps*(1.-.75*vBroken);
#include <lights_physical_fragment>`,
        )
    }
    trash.push(look.m, look.depth)
    return look
  })
  kits.forEach((kit, k) =>
    [kit.stone, kit.clad, kit.steel].forEach((s, i) => {
      const g = s.geometry()
      const m = new T.Mesh(g, looks[i].m)
      m.customDepthMaterial = looks[i].depth
      m.castShadow = m.receiveShadow = true
      m.name = ['rival', 'civil'][k] + options[i][0]
      // Falling pieces leave the resting outline.
      g.computeBoundingSphere()
      g.boundingSphere!.radius += 40
      root.add(m)
      trash.push(g)
    }),
  )

  /** direction and strength; only at night */
  const moon = { value: new T.Vector4(0, 1, 0, 0) }
  const ground = makeLand(land, assets, light, lampLevel, moon)
  root.add(ground.root)
  const shore = land.shore()
  const glow = makeGlow(
    lamps,
    { at: [LIGHT.x, LIGHT.y + 27.8, LIGHT.z], slot: 6 },
    { at: FLARE, slot: 1 },
    sky,
    assets.spectrum,
    { map: shore, extent: EXTENT },
  )
  root.add(glow.root)

  type Live = Target & { step(dt: number): void }
  const targets: Live[] = list.map((s) => {
    const c = clocks.value[s.slot]
    let amount = 0
    return {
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
        if (amount < 0.3) c.x = -1
        else if (c.x < 0) c.x = 0
        if (amount < 0.6) c.y = -1
        else if (c.y < 0) c.y = 0
        if (amount < 1) c.z = -1
        else if (c.z < 0) c.z = 0
        if (amount === 0) c.w = 0
      },
      step(dt) {
        if (c.x >= 0) c.x += dt
        if (c.y >= 0) c.y += dt
        if (c.z >= 0) c.z += dt
        c.w += (amount - c.w) * Math.min(1, dt * 1.6)
        // Power fails for good at full damage, and flickers before that.
        const out =
          c.z >= 0
            ? clamp(c.z * 2.5)
            : amount > 0.55 && Math.sin(c.y * 31) * Math.sin(c.y * 7.3) > 0.55
              ? 0.8
              : amount * 0.35
        glow.down[s.slot] = out
        dark.value[s.slot - 1] = out
      },
    }
  })

  const size = new T.Vector2()
  const top = (p: Pad) => new T.Vector3(p.x, p.y + 0.05, p.z)
  return {
    root,
    targets,
    height: land.height,
    shore,
    extent: EXTENT,
    approach: ROUTE.map((p) => new T.Vector3(...p)),
    masts: BEACONS.map(([x, z]) => ({ x, z, r: 1.5, top: BEACON })),
    defences: { launchers: launchers.map(top), radars: radars.map(top), guns: guns.map(top) },
    movers,
    update(dt, seconds, eye) {
      wet.value = ground.rain.value = sky.state.preset.rain
      const { x, y, z } = sky.state.direction
      moon.value.set(x, y, z, sky.state.name === 'night' ? 1 : 0)
      for (const t of targets) t.step(dt)
      glow.update(dt, seconds, ctx.renderer.getDrawingBufferSize(size).y, eye, moon.value.w)
    },
    dispose() {
      root.removeFromParent()
      for (const d of trash) d.dispose()
      ground.dispose()
      glow.dispose()
      shore.dispose()
    },
  }
}
