/** What a surface throws back when it is hit. */
import type { Block, Finish, Plan } from '../layout'
import { roomAt, type XYZ } from '../layout'
import { marks } from './pictures'
import type { V3 } from './pool'

export type Look = {
  kind: 'stone' | 'metal' | 'wood' | 'earth' | 'snow' | 'cloth' | 'leaf' | 'glass'
  /** Colour under the paint, linear. */
  core: V3
  dust: number
  chips: number
  sparks: number
  /** Splinters are long, chips are not. */
  long: number
  mark: number | null
  wet?: boolean
}
const stone = (core: V3, dust: number, chips = 9): Look => ({
  kind: 'stone',
  core,
  dust,
  chips,
  sparks: 0,
  long: 1,
  mark: marks.stone,
})
const metal = (core: V3, mark = true): Look => ({
  kind: 'metal',
  core,
  dust: 0.22,
  chips: 2,
  sparks: 9,
  long: 1,
  mark: mark ? marks.metal : null,
})
const wood = (core: V3, mark = true): Look => ({
  kind: 'wood',
  core,
  dust: 0.5,
  chips: 9,
  sparks: 0,
  long: 5,
  mark: mark ? marks.wood : null,
})
const loose = (kind: Look['kind'], core: V3, dust: number, chips: number, mark = false): Look => ({
  kind,
  core,
  dust,
  chips,
  sparks: 0,
  long: 1.2,
  mark: mark ? marks.soft : null,
})

const shell: Record<Finish, Look> = {
  asphalt: { ...stone([0.17, 0.165, 0.16], 0.6), sparks: 2 },
  slab: stone([0.42, 0.4, 0.37], 0.9),
  tile: { ...stone([0.55, 0.53, 0.5], 0.7, 12) },
  stone: stone([0.5, 0.48, 0.45], 1),
  plaster: stone([0.72, 0.69, 0.64], 1.15, 11),
  roof: stone([0.45, 0.43, 0.4], 0.9),
  soil: loose('earth', [0.13, 0.085, 0.05], 0.8, 11, true),
  snow: loose('snow', [0.85, 0.89, 0.95], 1.1, 9, true),
  oak: wood([0.5, 0.31, 0.15]),
  steel: metal([0.55, 0.56, 0.57]),
  siding: metal([0.55, 0.56, 0.57]),
  rail: metal([0.5, 0.5, 0.5], false),
  terminal: metal([0.4, 0.42, 0.44], false),
  door: metal([0.5, 0.51, 0.52]),
  file: { ...wood([0.62, 0.57, 0.48], false), long: 2 },
  glass: { kind: 'glass', core: [0.7, 0.9, 0.84], dust: 0.15, chips: 0, sparks: 0, long: 1, mark: null },
  prop: metal([0.4, 0.4, 0.4], false),
}
/** Only props with flat sides that fill their box can carry a mark; on the rest it would hang in the air. */
const props: Partial<Record<string, Look>> = {
  crate: wood([0.52, 0.36, 0.19]),
  pallet: wood([0.5, 0.35, 0.19], false),
  desk: wood([0.46, 0.33, 0.2], false),
  table: wood([0.46, 0.33, 0.2], false),
  shelves: { ...wood([0.7, 0.66, 0.57], false), long: 2 },
  locker: metal([0.52, 0.54, 0.56]),
  barrier: stone([0.5, 0.48, 0.45], 0.9),
  sofa: loose('cloth', [0.62, 0.59, 0.53], 0.45, 5),
  bed: loose('cloth', [0.72, 0.72, 0.7], 0.45, 5),
  luggage: loose('cloth', [0.3, 0.29, 0.28], 0.4, 4),
  plant: loose('leaf', [0.09, 0.17, 0.045], 0.12, 7),
  planter: loose('leaf', [0.09, 0.17, 0.045], 0.3, 7),
}
props.barrier!.mark = null
const timber = ['refuge', 'estate', 'archive', 'glass']

export function lookAt(plan: Plan, hit: Block | null, point: XYZ, normal: number): Look | null {
  if (!hit) {
    if (normal === -2) return shell.roof
    const room = normal === 2 ? plan.byCell.get(roomAt(point)) : undefined
    if (!room) return null
    const wet = !room.inside && plan.raid.weather === 'storm' && room.floor === 'asphalt'
    return { ...shell[room.floor], wet }
  }
  if (hit.finish === 'prop') {
    const prop = plan.props[hit.slot!]
    // Every fourth crate is a sheet-metal transit case.
    if (prop?.kind === 'crate' && prop.variant % 4 === 1) return props.locker!
    return props[prop?.kind] ?? shell.prop
  }
  if (hit.finish === 'door' && plan.doors[hit.slot!]?.kind === 'door' && timber.includes(plan.raid.id))
    return shell.oak
  return shell[hit.finish]
}
