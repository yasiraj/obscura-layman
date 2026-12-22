/** Ships and lorries that follow the paths a map describes. */
import type { Mover } from './contract'
import type { Stage, Unit } from './stage'
import { angle, clamp } from './util'

export type Moving = { unit: Unit; plan: Mover; at: number; way: number; speed: number; sunk: number }
export function makeMovers(stage: Pick<Stage, 'unit' | 'world'>, plans: Mover[]) {
  const ground = (x: number, z: number) => Math.max(0, stage.world.height(x, z))
  const legs = plans.map((p) =>
    p.path.slice(1).map(([x, z], i) => Math.hypot(x - p.path[i][0], z - p.path[i][1])),
  )
  const all: Moving[] = plans.map((plan, i) => {
    const unit = stage.unit(plan.craft, plan.variant ?? i, {
      id: plan.id,
      name: plan.name,
      kind: plan.kind,
      side: plan.side,
      hp: plan.hp,
    })
    unit.state.lamps = 1
    return {
      unit,
      plan,
      at: (plan.start ?? 0) * legs[i].reduce((a, b) => a + b, 0),
      way: 1,
      speed: plan.speed,
      sunk: 0,
    }
  })
  function move(m: Moving, k: number, dt: number) {
    const { unit: u, plan } = m
    const afloat = plan.kind === 'ship'
    if (u.target.hp <= 0) {
      m.speed = Math.max(0, m.speed - dt * (afloat ? 0.6 : 9))
      if (afloat) m.sunk = Math.min(1, m.sunk + dt / 45)
    }
    m.at += m.speed * m.way * dt
    const total = legs[k].reduce((a, b) => a + b, 0)
    if (m.at >= total || m.at <= 0) {
      m.at = clamp(m.at, 0, total)
      if (plan.back) m.way = m.at > 0 ? -1 : 1
      else m.speed = 0
    }
    let leg = 0,
      along = m.at
    while (leg < legs[k].length - 1 && along > legs[k][leg]) along -= legs[k][leg++]
    const a = plan.path[leg],
      b = plan.path[leg + 1]
    const f = legs[k][leg] ? along / legs[k][leg] : 0
    const x = a[0] + (b[0] - a[0]) * f,
      z = a[1] + (b[1] - a[1]) * f
    const want = Math.atan2((b[0] - a[0]) * m.way, -(b[1] - a[1]) * m.way)
    // Ships take half a minute to turn; a lorry follows the road.
    const h =
      dt === 0
        ? want
        : u.target.heading +
          clamp(angle(want - u.target.heading), -dt * (afloat ? 0.12 : 1.6), dt * (afloat ? 0.12 : 1.6))
    u.place(x, afloat ? -m.sunk * m.sunk * u.target.half.y * 1.7 : ground(x, z), z, h)
    if (m.sunk) u.craft.root.rotation.z = m.sunk * 0.42
    u.state.throttle = plan.speed ? m.speed / plan.speed : 0
  }
  all.forEach((m, i) => move(m, i, 0))
  return { all, update: (dt: number) => all.forEach((m, i) => move(m, i, dt)) }
}
