/** Every vehicle in the game. Geometry, textures and shader programs are shared between copies. */
import type { Context, Craft, CraftName, MakeCraft } from './contract'
import { fighter, interceptor } from './craft/jets'
import { quad, raider, warden } from './craft/drones'
import { gun } from './craft/gun'
import { launcher, radar, truck } from './craft/heavy'
import { lifter } from './craft/lifter'
import { Rig, type Style } from './craft/rig'
import { car, paints, scooter } from './craft/road'
import { corvette, ferry, freighter, skiff } from './craft/ships'
export { fighterPoints } from './craft/jets'
export { gunPoints } from './craft/gun'
export { turretPoint } from './craft/heavy'
export { corvetteGun } from './craft/ships'
export { lifterMounts } from './craft/lifter'

type Entry = { key: string; make: () => Style; tint?: string }
const cars = ['sedan', 'hatch', 'suv']
const plain: Partial<Record<CraftName, () => Style>> = {
  fighter,
  interceptor,
  warden,
  quad,
  raider,
  lifter,
  scooter,
  truck,
  launcher,
  radar,
  gun,
  skiff,
  ferry,
  freighter,
  corvette,
}
function pick(name: CraftName, variant: number): Entry {
  const list = paints[name]
  const tint = list?.[variant % list.length]
  if (name === 'car') {
    // Neighbouring variants differ in both shape and colour.
    const kind = cars[variant % cars.length]
    return { key: kind, make: () => car(kind), tint }
  }
  if (name === 'van' || name === 'pickup') return { key: name, make: () => car(name), tint }
  return { key: name, make: plain[name] ?? (() => car('sedan')), tint }
}

export function makeCrafts(ctx: Context): MakeCraft {
  void ctx
  const styles = new Map<string, { style: Style; users: number }>()
  const drop = (key: string) => {
    const s = styles.get(key)
    if (!s || --s.users > 0) return
    styles.delete(key)
    const { body, glass, flame, blur, pieces, skin } = s.style
    for (const g of [body, glass, flame, blur, ...(pieces ?? []).map((p) => p.geometry)]) g?.dispose()
    for (const t of [skin.map, skin.data, skin.glow]) t?.dispose()
  }
  return (name, variant = 0): Craft => {
    const e = pick(name, Math.abs(Math.floor(variant)))
    let s = styles.get(e.key)
    if (!s) styles.set(e.key, (s = { style: e.make(), users: 0 }))
    s.users++
    return new Rig(s.style, () => drop(e.key), e.tint)
  }
}
