/** People on the pavements: thickest along the drive and by the named places, and wherever the action has got to. */
import * as T from 'three'
import type { MetroCity } from '../metro/atlas'
import type { Stage } from '../stage'
import { makeTownsfolk, type Person } from '../townsfolk'
import { random } from '../util'

type Spot = { x: number; z: number }

/** How many are about, by picture quality. Fewer come out at night or in a storm. */
const CROWD = { low: 240, medium: 340, high: 430 }
/** Further than this from the action, and out of the picture, a walker is moved closer again. */
const FAR = 380

/** Fills `stage.state.people` unless the flight has done so already. The stage moves and draws them. */
export function makeStreetLife(stage: Stage<MetroCity>, o: { seed: number; route: Spot[] }) {
  if (stage.state.people) return stage.state.people
  const world = stage.world,
    walks = world.walks
  const assets = stage.tools?.assets
  if (!assets?.crowd || !walks.nodes.length) return null
  const rnd = random(o.seed + 41)
  const dry = walks.nodes.map(
    (n, i) => !!walks.links[i]?.length && world.height(n.x, n.z) > 0.5 && !world.blocked(n.x, n.z),
  )
  const open = walks.nodes.map((_, i) => i).filter((i) => dry[i])
  if (!open.length) return null
  // Instances are per body, so this holds far more than one body's share of the crowd.
  const crowd = assets.crowd(128)
  stage.scene.add(crowd.root)
  const folk = makeTownsfolk(walks, crowd.stride, o.seed, (x, z) => world.blocked(x, z))
  folk.still(world.parked ?? [])
  stage.state.crowd = crowd
  stage.state.people = folk

  const near = (i: number, p: Spot, r: number) =>
    Math.abs(walks.nodes[i].x - p.x) < r &&
    Math.abs(walks.nodes[i].z - p.z) < r &&
    Math.hypot(walks.nodes[i].x - p.x, walks.nodes[i].z - p.z) < r
  const within = (p: Spot, r: number) => open.filter((i) => near(i, p, r))
  const pick = (list: number[]) => list[Math.floor(rnd() * list.length)]
  const model = () => Math.floor(rnd() * 11)
  const sky = stage.sky?.state
  const storm = (sky?.preset?.rain ?? 0) > 0.3,
    night = (sky?.lamps?.value ?? 0) > 0.7
  const quality = stage.tools.post?.quality ?? stage.tools.settings?.quality ?? 'medium'
  const total = Math.round(CROWD[quality] * (storm ? 0.6 : night ? 0.65 : 1))

  const walkers: Person[] = []
  /** Someone on the way, `share` of the way from one of these nodes to a neighbour */
  const set = (p: Person, from: number, returning = false) => {
    const ways = walks.links[from].filter((i) => dry[i])
    const to = ways.length ? pick(ways) : from
    const share = rnd() * 0.9
    if (returning) {
      // The walker may be halfway down a long block. Hiding just the corner can put them on screen.
      const a = walks.nodes[from],
        b = walks.nodes[to]
      const f = walks.crossings?.has(`${from}>${to}`) ? 0 : share
      const x = a.x + (b.x - a.x) * f,
        z = a.z + (b.z - a.z) * f
      if (seen(x, z) || world.blocked(x, z) || world.height(x, z) < 0.5) return
    }
    folk.place(p, from, to, share)
  }
  const stroll = (list: number[], n: number) => {
    if (!list.length) return
    for (let i = 0; i < n; i++) {
      const p = folk.add('civilian', 'stroll', model(), walks.nodes[list[0]])
      set(p, pick(list))
      walkers.push(p)
    }
  }
  const beside = open.filter((i) => o.route.some((p) => near(i, p, 70)))
  const places = Object.values(world.places ?? {})
  // The named places along the way are where the shops and stalls are.
  const busy = open.filter((i) => places.some((p) => near(i, p, 90) && o.route.some((q) => near(i, q, 160))))
  stroll(beside, Math.round(total * 0.6))
  stroll(busy.length ? busy : beside, Math.round(total * 0.14))
  stroll(open, Math.round(total * 0.16))
  // Small groups standing and talking, at the places and along the way.
  const hubs = [...places, ...o.route.filter((_, i) => i % 3 === 1)]
  for (let g = 0; g < Math.round(total / 25) && hubs.length; g++) {
    const list = within(hubs[g % hubs.length], 60)
    if (!list.length) continue
    const c = walks.nodes[pick(list)],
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

  // ---- those left far behind come back, out of sight, where the camera has got to
  const eye = new T.Vector3(),
    look = new T.Vector3(),
    focus = { x: 0, z: 0 },
    bounds = new T.Sphere(),
    frustum = new T.Frustum(),
    matrix = new T.Matrix4()
  const seen = (x: number, z: number) => {
    bounds.center.set(x, world.height(x, z) + 1, z)
    bounds.radius = 16
    return frustum.intersectsSphere(bounds) || stage.state.escortVisible?.(x, bounds.center.y, z, 16)
  }
  let ring: number[] = [],
    ringAt: Spot = { x: Infinity, z: 0 },
    turn = 0,
    wait = 0
  function gather() {
    const camera = stage.camera
    if (!camera?.getWorldDirection) return
    camera.getWorldPosition(eye)
    camera.getWorldDirection(look)
    // Where the middle of the picture meets the ground, or a way ahead when it looks at the sky.
    const reach = look.y < -0.05 ? Math.min(1500, -eye.y / look.y) : 300
    focus.x = eye.x + look.x * reach
    focus.z = eye.z + look.z * reach
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    for (let n = 0; n < 40 && walkers.length; n++) {
      const p = walkers[turn++ % walkers.length]
      if (p.mood !== 'calm' || p.crossing || Math.hypot(p.x - focus.x, p.z - focus.z) < FAR || seen(p.x, p.z))
        continue
      if (Math.hypot(ringAt.x - focus.x, ringAt.z - focus.z) > 60) {
        ringAt = { x: focus.x, z: focus.z }
        ring = open.filter((i) => near(i, ringAt, 300) && !near(i, ringAt, 90))
      }
      if (!ring.length) return
      set(p, pick(ring), true)
    }
  }
  const advance = folk.advance
  folk.advance = (dt, height) => {
    if ((wait += dt) > 0.25) ((wait = 0), gather())
    advance(dt, height)
  }
  return folk
}
