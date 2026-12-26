/** One playable city: this folder's land and streets, with the skyline's buildings on the planned lots. */
import * as T from 'three'
import type { Context } from '../contract'
import type { CitySpec, MetroCity } from './atlas'
import { makeBridges } from './bridges'
import { makeObstacles, type ObstacleTest } from './lowFlight'
import { lean, makeGround } from './ground'
import { makeMetroPlan } from './plan'
import { makeSkyline } from './skyline'
import { makeStreets } from './streets'
import { makeVegetation } from './vegetation'
import { makeWaterTraffic } from './waterTraffic'

export function makeMetro(ctx: Context, spec: CitySpec): MetroCity {
  const plan = makeMetroPlan(spec),
    root = new T.Group()
  root.name = spec.name
  root.userData.meridian = spec.id
  // How much of the open sea's blue its water keeps
  root.userData.clarity = { selene: 0.72, caldera: 0.6, narrows: 0.45 }[spec.id as string] ?? 0.3
  const ground = makeGround(ctx, plan),
    streets = makeStreets(ctx, plan),
    bridges = makeBridges(plan),
    trees = makeVegetation(plan, ctx),
    skyline = makeSkyline(ctx, plan),
    // After the streets, whose jetties and moored boats it steers clear of
    harbour = makeWaterTraffic(ctx, plan, streets.root, ground.shore)
  root.userData.street = {
    map: { value: streets.light },
    power: ctx.sky.state.lamps,
    size: { value: plan.extent },
  }
  root.add(ground.root, streets.root, bridges.root, trees.root, skyline.root, harbour.root)
  let gone = false
  let blocked: ObstacleTest | undefined
  return {
    plan,
    root,
    targets: skyline.targets,
    height: plan.height,
    blocked: skyline.blocked,
    roof: skyline.roof,
    wake: skyline.wake,
    rescueClear: harbour.rescueClear,
    obstacle(x, y, z, radius, half) {
      blocked ??= makeObstacles(trees.root, streets.root, bridges.spans)
      return blocked(x, y, z, radius, half)
    },
    shore: ground.shore,
    extent: plan.extent,
    roads: plan.roads,
    walks: plan.walks,
    parked: plan.parked,
    places: plan.places,
    update(dt, seconds, eye) {
      // Set by the game while the picture quality is Low
      const spare = root.userData.lean === true
      lean.value = spare ? 1 : 0
      ground.update(seconds)
      streets.update(eye, spare)
      trees.update(seconds, eye, spare)
      skyline.root.userData.lean = spare
      skyline.update(dt, seconds, eye)
      // A water rescue puts its place here, and the boats keep out of it.
      harbour.update(dt, seconds, eye, spare, root.userData.rescueWater)
    },
    dispose() {
      if (gone) return
      gone = true
      harbour.dispose()
      skyline.dispose()
      trees.dispose()
      bridges.dispose()
      streets.dispose()
      ground.dispose()
      root.clear()
    },
  }
}
