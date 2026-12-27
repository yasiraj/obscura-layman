/** What the air knows about the level: where it is indoors, how bright it is there, and where the sun gets in. */
import * as T from 'three'
import { clamp } from '../../util'
import type { Ground } from '../simulation'
import { bay, type Block, type Plan, type XYZ } from '../layout'
import { fixture } from '../surfaces'

type Tint = [number, number, number]
/** The same sky radiance the room bake uses, so particles sit in the light of the walls behind them. */
export const skies: Record<string, Tint> = {
  night: [0.029, 0.051, 0.095],
  dusk: [0.31, 0.38, 0.55],
  day: [0.56, 0.69, 0.86],
  storm: [0.27, 0.36, 0.45],
}
/** Sun on a white card, linear. */
export const suns: Record<string, Tint> = {
  night: [0.045, 0.062, 0.1],
  dusk: [1.05, 0.5, 0.19],
  day: [1.35, 1.13, 0.83],
  storm: [0, 0, 0],
}
/** Height covered by the light samples, metres. */
export const top = 5.2
const layers = 4,
  per = 4,
  fine = 2
/** Mask values: nothing there, outdoors under a prop, open ground, under a roof. */
export const cover = { none: 0, prop: 64, open: 128, roof: 255 }

export function makeField(game: Ground) {
  const { plan, nav } = game
  const { width, depth, raid } = plan
  const sky = skies[raid.weather],
    sun = suns[raid.weather]
  // Half-metre map of cover. Rain, splashes and dust look themselves up here.
  const mw = (width / bay) * bay * fine,
    mh = (depth / bay) * bay * fine
  const cells = new Uint8Array(mw * mh)
  const paint = (x: number, z: number, w: number, d: number, v: number, only?: number) => {
    const x1 = Math.min(mw, Math.round((x + w / 2) * fine)),
      z1 = Math.min(mh, Math.round((z + d / 2) * fine))
    for (let j = Math.max(0, Math.round((z - d / 2) * fine)); j < z1; j++)
      for (let i = Math.max(0, Math.round((x - w / 2) * fine)); i < x1; i++)
        if (only === undefined || cells[j * mw + i] === only) cells[j * mw + i] = v
  }
  for (const c of plan.cells) paint(c.x, c.z, bay, bay, c.inside ? cover.roof : cover.open)
  for (const b of plan.solid) if (b.finish === 'prop') paint(b.x, b.z, b.w, b.d, cover.prop, cover.open)
  const mask = new T.DataTexture(cells, mw, mh, T.RedFormat)
  mask.unpackAlignment = 1
  mask.needsUpdate = true
  // Room to breathe: 0 at walls and props, 1 two metres clear of them. Mist thins out before it touches anything.
  const space = new Uint8Array(mw * mh)
  for (let j = 0; j < mh; j++)
    for (let i = 0; i < mw; i++) {
      let near = 5
      for (let b = -4; b <= 4; b++)
        for (let a = -4; a <= 4; a++) {
          const v =
            i + a < 0 || j + b < 0 || i + a >= mw || j + b >= mh ? cover.none : cells[(j + b) * mw + i + a]
          if (v === cover.roof || v === cover.prop) near = Math.min(near, Math.hypot(a, b))
        }
      space[j * mw + i] = clamp((near - 1) / 3.5) * 255
    }
  const clear = new T.DataTexture(space, mw, mh, T.RedFormat)
  clear.unpackAlignment = 1
  clear.minFilter = clear.magFilter = T.LinearFilter
  clear.needsUpdate = true

  const nx = (width / bay) * per,
    nz = (depth / bay) * per
  const light = new Uint16Array(nx * nz * layers * 4)
  const lamps = plan.cells.map((c) => ({ ...fixture(c, plan), inside: c.inside })).filter((l) => l.power > 0)
  const windows = plan.apertures
    .filter((a) => a.kind === 'window' || a.kind === 'gate')
    .filter((a) => !!plan.byCell.get(a.from)?.inside !== !!plan.byCell.get(a.to)?.inside)
  const half = T.DataUtils.toHalfFloat
  for (let k = 0; k < layers; k++)
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const p = { x: ((i + 0.5) / per) * bay, y: ((k + 0.5) / layers) * top, z: ((j + 0.5) / per) * bay }
        const room = plan.byCell.get(String.fromCharCode(65 + Math.floor(i / per)) + (Math.floor(j / per) + 1))
        const inside = !!room?.inside && p.y < plan.size
        const c = [0, 1, 2].map((n) => (inside ? 0.012 + sky[n] * 0.07 : sky[n] * 0.8 + sun[n] * 0.2))
        for (const l of lamps) {
          const dx = p.x - l.x,
            dy = l.y - p.y,
            dz = p.z - l.z,
            r2 = dx * dx + dy * dy + dz * dz
          if (l.inside !== inside || r2 > 80) continue
          // Fixtures face down, like the area lights in the bake. A little spills back up.
          const gain = ((l.power / 9.87) * (0.12 + 0.88 * clamp(dy / Math.sqrt(r2)))) / Math.max(0.8, r2)
          if (gain < 0.012 || !nav.visible(l, p)) continue
          for (let n = 0; n < 3; n++) c[n] += l.rgb[n] * gain * 0.6
        }
        if (inside)
          for (const w of windows) {
            const dx = p.x - w.x,
              dz = p.z - w.z,
              r2 = dx * dx + dz * dz
            if (
              r2 > 80 ||
              (w.from !== room!.at && w.to !== room!.at && plan.byCell.get(w.from)?.code !== room!.code)
            )
              continue
            const facing = Math.abs(w.across ? dz : dx) / Math.sqrt(r2 + 0.01)
            const gain = (w.width * w.height * facing) / (3.14 * (r2 + 3))
            for (let n = 0; n < 3; n++) c[n] += (sky[n] + sun[n] * 0.16) * gain
          }
        const at = (k * nz * nx + j * nx + i) * 4
        for (let n = 0; n < 3; n++) light[at + n] = half(Math.min(6, c[n]))
        light[at + 3] = half(1)
      }
  const field = new T.Data3DTexture(light, nx, nz, layers)
  field.format = T.RGBAFormat
  field.type = T.HalfFloatType
  field.minFilter = field.magFilter = T.LinearFilter
  field.unpackAlignment = 1
  field.needsUpdate = true
  return {
    mask,
    clear,
    field,
    sky,
    sun,
    /** Same lookup as the shaders, for tests and for choosing effects. */
    coverAt(x: number, z: number) {
      const i = Math.floor(x * fine),
        j = Math.floor(z * fine)
      return i < 0 || j < 0 || i >= mw || j >= mh ? cover.none : cells[j * mw + i]
    },
    dispose() {
      mask.dispose()
      clear.dispose()
      field.dispose()
    },
  }
}

const blocked = (blocks: readonly Block[], p: XYZ, d: T.Vector3, far: number) => {
  for (const b of blocks) {
    const ax = (b.x - b.w / 2 - p.x) / (d.x || 1e-9),
      bx = (b.x + b.w / 2 - p.x) / (d.x || 1e-9),
      ay = (b.y - p.y) / (d.y || 1e-9),
      by = (b.y + b.h - p.y) / (d.y || 1e-9),
      az = (b.z - b.d / 2 - p.z) / (d.z || 1e-9),
      bz = (b.z + b.d / 2 - p.z) / (d.z || 1e-9)
    const near = Math.max(0, Math.min(ax, bx), Math.min(ay, by), Math.min(az, bz))
    if (near < Math.min(far, Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz))) return true
  }
  return false
}

export type Shaft = {
  at: T.Vector3
  /** Half the width, half the height and the whole length of the beam. */
  u: T.Vector3
  v: T.Vector3
  s: T.Vector3
  /** The room, as x0 z0 x1 z1. Light stops at its walls. */
  room: [number, number, number, number]
  power: number
  /** How fast the edges blur, 0 to 1. */
  soft: number
  door: number
}
/**
 * Beams through the outside openings that the sun really reaches. Other buildings and the perimeter cast shade.
 * A storm has no sun, so its windows get a short, soft glow instead.
 */
export function findShafts(plan: Plan, sun: T.Vector3): Shaft[] {
  const out: Shaft[] = []
  const storm = plan.raid.weather === 'storm'
  const walls = plan.shell.filter((b) => b.y >= 0 && b.finish !== 'glass' && b.finish !== 'rail')
  if (!storm && sun.y < 0.02) return out
  for (const a of plan.apertures) {
    const from = plan.byCell.get(a.from)!,
      to = plan.byCell.get(a.to)
    if (!!from.inside === !!to?.inside) continue
    const room = from.inside ? from : to!
    const n = new T.Vector3(a.across ? 0 : Math.sign(room.x - a.x), 0, a.across ? Math.sign(room.z - a.z) : 0)
    const way = storm ? n.clone().setY(-0.75).normalize() : sun.clone().negate()
    const enter = way.dot(n)
    if (enter < 0.08) continue
    let low = a.base,
      high = a.base + a.height,
      share = 1
    if (!storm) {
      const rows = 6,
        columns = [-0.38, 0, 0.38]
      let first = -1,
        last = -1,
        lit = 0
      for (let r = 0; r < rows; r++) {
        const y = a.base + ((r + 0.5) / rows) * a.height
        const n1 = columns.filter((c) => {
          const o = c * a.width
          const p = { x: a.x - n.x * 0.16 + (a.across ? o : 0), y, z: a.z - n.z * 0.16 + (a.across ? 0 : o) }
          return !blocked(walls, p, sun, 70)
        }).length
        if (n1 < 2) continue
        if (first < 0) first = r
        last = r
        lit += n1
      }
      if (first < 0) continue
      low = a.base + (first / rows) * a.height
      high = a.base + ((last + 1) / rows) * a.height
      share = lit / ((last - first + 1) * columns.length)
    }
    let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity]
    for (const c of plan.cells)
      if (c.inside && c.code === room.code) {
        x0 = Math.min(x0, c.x - bay / 2 + 0.13)
        z0 = Math.min(z0, c.z - bay / 2 + 0.13)
        x1 = Math.max(x1, c.x + bay / 2 - 0.13)
        z1 = Math.max(z1, c.z + bay / 2 - 0.13)
      }
    const long = storm ? 3.6 : Math.min(17, high / Math.max(0.05, -way.y))
    const door = plan.doors.findIndex((d) => d.x === a.x && d.z === a.z)
    out.push({
      at: new T.Vector3(a.x, (low + high) / 2, a.z),
      u: new T.Vector3(a.across ? (a.width / 2) * 0.98 : 0, 0, a.across ? 0 : (a.width / 2) * 0.98),
      v: new T.Vector3(0, (high - low) / 2, 0),
      s: way.multiplyScalar(long),
      room: [x0, z0, x1, z1],
      power: share * Math.min(1, enter * 1.8) * (storm ? 0.55 : 1),
      soft: storm ? 0.85 : 0.26,
      door,
    })
  }
  return out
}
