/** One playable city: this folder's land and streets, with the skyline's buildings on the planned lots. */
import * as T from 'three'
import type { Context } from '../contract'
import type { CitySpec, MetroCity } from './atlas'
import { makeBridges } from './bridges'
import { makeGround } from './ground'
import { makeMetroPlan } from './plan'
import { makeSkyline } from './skyline'
import { makeStreets } from './streets'
import { makeVegetation } from './vegetation'

export function makeMetro(ctx: Context, spec: CitySpec): MetroCity {
  const plan = makeMetroPlan(spec),
    root = new T.Group()
  root.name = spec.name
  root.userData.meridian = spec.id
  const ground = makeGround(ctx, plan),
    streets = makeStreets(ctx, plan),
    bridges = makeBridges(plan),
    trees = makeVegetation(plan),
    skyline = makeSkyline(ctx, plan)
  root.userData.street = {
    map: { value: streets.light },
    power: ctx.sky.state.lamps,
    size: { value: plan.extent },
  }
  root.add(ground.root, streets.root, bridges.root, trees.root, skyline.root)
  let gone = false
  return {
    plan,
    root,
    targets: skyline.targets,
    height: plan.height,
    blocked: skyline.blocked,
    roof: skyline.roof,
    wake: skyline.wake,
    shore: ground.shore,
    extent: plan.extent,
    roads: plan.roads,
    walks: plan.walks,
    parked: plan.parked,
    places: plan.places,
    update(dt, seconds, eye) {
      ground.update(seconds)
      streets.update(eye)
      trees.update(seconds, eye)
      skyline.update(dt, seconds, eye)
    },
    dispose() {
      if (gone) return
      gone = true
      skyline.dispose()
      trees.dispose()
      bridges.dispose()
      streets.dispose()
      ground.dispose()
      root.clear()
    },
  }
}
