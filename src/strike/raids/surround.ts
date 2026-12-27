/**
 * The world past the walls of a raid: streets, yards, water and hills, none of it solid to the player.
 * Built once from the plan, drawn as one mesh per direction, and lit by the scene it is added to.
 */
import * as T from 'three'
import type { Assets } from '../assets'
import { presets } from '../weather'
import type { Plan } from './layout'
import { Kit } from './surround/kit'
import { haloMaterial, leafMaterial, makeStack, solidMaterial, type Shared } from './surround/material'
import { haloMesh, leafMeshes, solidMeshes } from './surround/mesh'
import { districts } from './surround/sites'
import { makeWater, skylinePicture } from './surround/water'

export type Surround = {
  root: T.Group
  update(dt: number, time: number, eye: T.Vector3): void
  dispose(): void
}
/** Daylight in rooms across the way, and how bright walls look from the water. */
const daylight = { day: 0.34, dusk: 0.16, night: 0.012, storm: 0.13 }
const bounce = { day: [0.62, 1.1], dusk: [0.34, 0.75], night: [0.02, 0.05], storm: [0.3, 0.12] }

export function makeSurround(plan: Plan, assets: Pick<Assets, 'material' | 'spectrum'>): Surround {
  const root = new T.Group()
  root.name = 'raid surround'
  const { id, weather, seed } = plan.raid
  const build = districts[id]
  if (!build) return { root, update() {}, dispose: () => void root.removeFromParent() }

  const sky = presets[weather],
    bearing = (sky.sun[0] * Math.PI) / 180,
    up = (sky.sun[1] * Math.PI) / 180
  const sun = new T.Vector3(Math.cos(bearing) * Math.cos(up), Math.sin(up), Math.sin(bearing) * Math.cos(up))
  const snow = id === 'ridge'
  const late = id === 'pier' || id === 'pumps'
  const shared: Shared = {
    uTime: { value: 0 },
    // Storms after dark keep their lamps at full strength.
    uLamps: { value: late ? 1 : sky.lamps },
    uSky: { value: late ? 0.05 : daylight[weather] },
    uWet: { value: weather === 'storm' && !snow ? 1 : id === 'dock' ? 0.35 : 0 },
    uSnow: { value: snow ? 1 : 0 },
  }
  const kit = new Kit(plan.width, plan.depth, seed * 31 + 7)
  kit.clear = (x, y, z, size) =>
    !plan.cells.some((c) => {
      // Leaves always face the viewer, so half their width counts on every side.
      const reach = 4.15 + size * 0.42
      return (
        Math.abs(x - c.x) < reach &&
        Math.abs(z - c.z) < reach &&
        y - size * 0.5 <
          (c.inside ? plan.size + 0.3 : 0.1 + 2.9 * +(Math.abs(x - c.x) < 4 && Math.abs(z - c.z) < 4))
      )
    })
  const sea = build(kit, plan)

  const stack = makeStack(kit.used, assets.material)
  const solid = solidMaterial(stack, shared),
    leaves = leafMaterial(assets.material, shared),
    glow = haloMaterial(shared)
  const owned: { dispose(): void }[] = [stack.col, stack.nor, solid, leaves, glow]
  root.add(...solidMeshes(kit, stack.slot, solid, sun), ...leafMeshes(kit, leaves))
  if (sea) {
    const [ambient, direct] = bounce[late ? 'night' : weather]
    const picture = skylinePicture(kit, sea.eye[0], sea.eye[1], {
      sky: ambient,
      sun: sun.clone().multiplyScalar(direct),
      lamps: shared.uLamps.value,
    })
    const water = makeWater(sea, assets.spectrum, picture, shared)
    owned.push(picture, water.material as T.Material)
    root.add(water)
  }
  if (shared.uLamps.value > 0 && kit.lamps.some((l) => l.halo > 0)) root.add(haloMesh(kit, glow))
  root.updateMatrixWorld(true)

  let gone = false
  return {
    root,
    update(_dt, time) {
      shared.uTime.value = time
    },
    dispose() {
      if (gone) return
      gone = true
      root.removeFromParent()
      for (const m of root.children) (m as T.Mesh).geometry.dispose()
      root.clear()
      for (const o of owned) o.dispose()
    },
  }
}
