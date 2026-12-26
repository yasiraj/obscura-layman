/** People on the pavements: along the drive, around the named places and across the rest of the city. */
import type { MetroCity } from '../metro/atlas'
import type { Stage } from '../stage'
import { makeTownsfolk } from '../townsfolk'
import { random } from '../util'

type Spot = { x: number; z: number }

/** Fills `stage.state.people` unless the flight has done so already. The stage moves and draws them. */
export function makeStreetLife(stage: Stage<MetroCity>, o: { seed: number; route: Spot[] }) {
  if (stage.state.people) return stage.state.people
  const world = stage.world,
    walks = world.walks
  const assets = stage.tools?.assets
  if (!assets?.crowd || !walks.nodes.length) return null
  const rnd = random(o.seed + 41)
  const open = walks.nodes
    .map((_, i) => i)
    .filter((i) => {
      const n = walks.nodes[i]
      return walks.links[i]?.length && world.height(n.x, n.z) > 0.5 && !world.blocked(n.x, n.z)
    })
  if (!open.length) return null
  const crowd = assets.crowd(300)
  stage.scene.add(crowd.root)
  const folk = makeTownsfolk(walks, crowd.stride, o.seed, (x, z) => world.blocked(x, z))
  stage.state.crowd = crowd
  stage.state.people = folk

  const within = (p: Spot, r: number) =>
    open.filter((i) => Math.hypot(walks.nodes[i].x - p.x, walks.nodes[i].z - p.z) < r)
  const any = (list: number[]) => walks.nodes[list[Math.floor(rnd() * list.length)]]
  const model = () => Math.floor(rnd() * 11)
  const beside = open.filter((i) =>
    o.route.some((p) => Math.hypot(walks.nodes[i].x - p.x, walks.nodes[i].z - p.z) < 70),
  )
  const stroll = (list: number[], n: number) => {
    if (!list.length) return
    for (let i = 0; i < n; i++) {
      const at = any(list)
      folk.add('civilian', 'stroll', model(), { x: at.x, z: at.z })
    }
  }
  stroll(beside, 120)
  stroll(open, 70)
  // Small groups standing and talking, at the places and along the way.
  const hubs = [...Object.values(world.places ?? {}), ...o.route.filter((_, i) => i % 3 === 1)]
  for (let g = 0; g < 22 && hubs.length; g++) {
    const list = within(hubs[g % hubs.length], 60)
    if (!list.length) continue
    const c = any(list),
      size = 2 + Math.floor(rnd() * 2)
    for (let k = 0; k < size; k++) {
      const a = (k / size) * 6.283 + rnd() * 0.5
      const x = c.x + Math.sin(a) * 0.75,
        z = c.z + Math.cos(a) * 0.75
      if (world.blocked(x, z)) continue
      const p = folk.add('civilian', !k && rnd() < 0.3 ? 'phone' : 'chat', model(), { x, z })
      p.heading = a + Math.PI
    }
  }
  return folk
}
