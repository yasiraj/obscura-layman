/** What the works on every map share: wall textures, the three building materials, and targets that fall apart by the clock. */
import * as T from 'three'
import type { Assets } from '../assets'
import type { Target } from '../contract'
import { clamp } from '../util'
import { SLOTS, pieceMaterial } from './shape'

export type Live = Target & { step(dt: number): void }
type Level = { value: number }

/** One set of falling clocks for each target slot; below 0 means still standing. */
export const makeClocks = () => ({
  value: Array.from({ length: SLOTS }, () => new T.Vector4(-1, -1, -1, 0)),
})
export type Clocks = ReturnType<typeof makeClocks>

/** Concrete and corrugated iron, each as colour and relief. */
export const wallMaps = (assets: Assets) =>
  (
    [
      ['concrete_wall_008_col', 9],
      ['concrete_wall_008_nor', 9],
      ['corrugated_iron_02_col', 4],
      ['corrugated_iron_02_nor', 4],
    ] as const
  ).map(([name, metres]) => {
    const t = assets.material[name].clone()
    t.repeat.setScalar(1 / metres)
    return t
  })

/** Stone, cladding and steel for a map whose soil lies at `floor`. */
export function wallLooks(
  maps: T.Texture[],
  clocks: Clocks,
  lamps: Level,
  wet: Level,
  stain: T.Texture,
  floor: number,
) {
  const look = (kind: 'stone' | 'clad' | 'steel', o: T.MeshStandardMaterialParameters) =>
    pieceMaterial(kind, o, clocks, lamps, wet, stain, floor)
  return [
    look('stone', { map: maps[0], normalMap: maps[1], roughness: 0.92 }),
    look('clad', { map: maps[2], normalMap: maps[3], roughness: 0.55, metalness: 0.15 }),
    look('steel', { roughness: 0.48, metalness: 0.2 }),
  ]
}

type Plot = Pick<Target, 'id' | 'name' | 'kind' | 'side' | 'hp'> & {
  x: number
  y: number
  z: number
  half: [number, number, number]
}
/** Damage starts the clocks that the vertex shader reads. `after` hears the damage once they have moved. */
export function standing(s: Plot, c: T.Vector4, after?: (amount: number) => void): Live {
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
      after?.(amount)
    },
  }
}
