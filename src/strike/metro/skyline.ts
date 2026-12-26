/**
 * The buildings of a Meridian city. Lots are massed in the city's own style, merged per map tile (one
 * draw for the architecture, one for close-up detail), and every one of them can be brought down.
 */
import * as T from 'three'
import type { City, Context, Target } from '../contract'
import { clamp, random } from '../util'
import type { Lot, MetroPlan } from './atlas'
import {
  Face,
  makeFacades,
  makeState,
  themes,
  type Crown,
  type RoofKind,
  type Theme,
  type TowerShape,
} from './facades'
import { landmarks } from './landmarks'
import {
  bareRoofs,
  Mesher,
  oval,
  rect,
  roof,
  rooftop,
  scaled,
  shrub,
  tint,
  turned,
  volumeTop,
  type P,
  type V,
  type Volume,
} from './roofs'
import { FALL, heapHeight, makeRubble, mound, type Wreck } from './rubble'

/** Map tiles per side; each is at most two draw calls. */
export const TILES = 5
const CELL = 64,
  NEAR = 650,
  /** roof plant is still a few pixels across from a drone this far out */
  FAR = 1300

type Body = Wreck & {
  id: number
  c: number
  s: number
  style: Lot['style'] | 'landmark'
  volumes: Volume[]
}

const pick = <A>(list: A[], rnd: () => number) => list[Math.floor(rnd() * list.length)]
const GLASSY: Record<string, number> = {
  lumen: 1,
  axis: 0.55,
  selene: 0.35,
  delta: 0.4,
  narrows: 0.35,
  cedar: 0.3,
  caldera: 0.25,
  saffron: 0.15,
  vesta: 0.15,
  ferrum: 0.15,
}

/** Flat-roof coverings: bitumen, gravel, membrane, old concrete and, by the warm sea, tiles. */
const DECKS = ['#454341', '#5e5a54', '#77736b', '#918c83', '#a8a398', '#6b625a']
const LOCAL: Record<string, string[]> = {
  caldera: ['#9c7058', '#a9957c', '#b5ab99'],
  selene: ['#c4c0b4', '#bbb4a4', '#a87f68'],
  saffron: ['#b29c78', '#a68e6c', '#bfae8c'],
  ferrum: ['#3d3c3b', '#4d4844'],
  lumen: ['#4a4f57', '#3a3e45', '#8d949b'],
}

type Job = {
  m: Mesher
  d: Mesher
  /** plant and panels on the roofs: seen from much farther off than the trimmings in `d` */
  r: Mesher
  deck: V
  city: string
  theme: Theme
  rnd: () => number
  lot: Lot
  wall: V
  wallHex: string
  trim: V
  roofColour: V
  accent: V
  volumes: Volume[]
}

/** A flat-roofed block, with its parapet and plant. */
function block(
  j: Job,
  x: number,
  z: number,
  w: number,
  d: number,
  y0: number,
  y1: number,
  face: number,
  colour = j.wall,
) {
  j.m.paint(colour, face).walls(rect(x, z, w, d), y0, rect(x, z, w, d), y1)
  j.volumes.push(roof(j.m, 'flat', x, z, w, d, y1, 0, j.deck, colour, j.trim))
}
/** A block under the city's kind of roof. */
function roofed(
  j: Job,
  kind: RoofKind,
  x: number,
  z: number,
  w: number,
  d: number,
  y0: number,
  y1: number,
  face: number,
) {
  j.m.paint(j.wall, face).walls(rect(x, z, w, d), y0, rect(x, z, w, d), y1)
  const span = Math.min(w, d),
    rise =
      kind === 'flat'
        ? 0
        : kind === 'dome'
          ? clamp(span * 0.3, 1.5, 7)
          : kind === 'barrel'
            ? clamp(span * 0.28, 1.2, 6)
            : clamp(span * j.theme.rise, 1.2, 9)
  const covering = kind === 'flat' ? j.deck : j.roofColour
  const v = roof(j.m, kind, x, z, w, d, y1, rise, covering, j.wall, j.trim, { m: j.r, rnd: j.rnd })
  j.volumes.push(v)
  if (kind === 'dome') j.volumes.push({ x, z, w, d, top: y1, kind: 'flat', rise: 0 })
  return rise
}
function chimney(j: Job, x: number, z: number, y0: number, y1: number) {
  j.m
    .paint(tint(j.city === 'narrows' || j.city === 'vesta' ? '#8a5446' : '#b59a84'))
    .box(x, z, 0.9, 0.9, y0, y1)
  j.d.paint(tint('#2b2b2b')).box(x, z, 1.1, 1.1, y1, y1 + 0.25)
}
function balcony(j: Job, x: number, z: number, w: number, y: number, out: number) {
  const iron =
    j.city === 'vesta' || j.city === 'narrows' || j.city === 'cedar' ? tint('#5a3c28') : tint('#33363a')
  j.d.paint(j.trim).box(x, z - out / 2, w, out, y - 0.18, y)
  j.d.paint(iron, Face.metal).box(x, z - out + 0.06, w, 0.08, y + 0.95, y + 1.05)
  for (let i = 0; i <= 2; i++)
    j.d.beam(
      [x + (i / 2 - 0.5) * (w - 0.1), y, z - out + 0.06],
      [x + (i / 2 - 0.5) * (w - 0.1), y + 1, z - out + 0.06],
      0.09,
    )
  j.d.paint(iron, Face.metal).box(x, z - out + 0.06, w, 0.04, y + 0.45, y + 0.5)
  if (j.rnd() < 0.5) shrub(j.d, x + (j.rnd() - 0.5) * w * 0.7, y, z - out * 0.6, 0.35, tint('#4f7f3a'))
}
function awning(j: Job, w: number, z: number) {
  const colour = tint(pick(['#b9432f', '#2d6a68', '#d69a2d', '#34557c', '#6a7f3a'], j.rnd))
  j.d.paint(colour).poly([
    [w * 0.36, 2.5, z - 1.4],
    [-w * 0.36, 2.5, z - 1.4],
    [-w * 0.36, 3.1, z],
    [w * 0.36, 3.1, z],
  ])
  j.d.paint(j.trim).box(0, z - 1.4, w * 0.72, 0.08, 2.3, 2.5)
}

function house(j: Job) {
  const { lot, theme, rnd } = j,
    w = lot.w * 0.94,
    d = lot.d * 0.92,
    h = Math.max(3.2, lot.h)
  const kind = pick(theme.homeRoofs, rnd)
  const wing = w > 9 && d > 9 && rnd() < 0.45
  const main = wing ? d * 0.64 : d
  const rise = roofed(j, kind, 0, wing ? (d - main) / 2 : 0, w, main, -2, h, theme.old)
  if (wing) {
    const side = rnd() < 0.5 ? -1 : 1
    roofed(
      j,
      kind,
      side * w * 0.26,
      -d / 2 + (d - main) / 2 + 0.2,
      w * 0.46,
      d - main + 0.4,
      -2,
      h * 0.72,
      theme.old,
    )
  }
  if (kind === 'gable' || kind === 'hip') {
    if (rnd() < 0.7) chimney(j, w * 0.28, d * 0.12, h, h + rise + 0.8)
  } else if (kind === 'flat') {
    j.d.paint(j.wall).box(w * 0.2, d * 0.15, w * 0.3, main * 0.3, h, h + 2.2)
    if (rnd() < 0.4) rooftop(j.r, j.city, rnd, 0, (d - main) / 2, w - 1, main - 1, h, j.wall, j.accent)
  }
  // porch and step
  const front = -d / 2 + (wing ? d - main : 0)
  j.d.paint(j.roofColour, Face.tiles).poly([
    [1.6, 2.6, front - 1.2],
    [-1.6, 2.6, front - 1.2],
    [-1.6, 3.1, front],
    [1.6, 3.1, front],
  ])
  j.d.paint(j.trim)
  for (const x of [-1.5, 1.5]) j.d.box(x, front - 1.1, 0.14, 0.14, -1, 2.65)
  if (j.city === 'saffron' && rnd() < 0.3) windTower(j, w * 0.25, d * 0.2, h, 4)
  if (j.city === 'selene' && kind === 'flat' && rnd() < 0.5)
    j.m.paint(tint('#1f86a8')).dome(-w * 0.22, 0, 1.8, 1.8, h, 1.6, 10, 3)
  if (j.city === 'caldera' || j.city === 'selene')
    for (let i = 0; i < 3; i++)
      shrub(j.d, (rnd() - 0.5) * w, -0.2, front - 0.5, 0.45, tint(rnd() < 0.5 ? '#6d6a3c' : '#5c7d3a'))
}

function windTower(j: Job, x: number, z: number, y: number, h: number) {
  j.m.paint(j.wall).box(x, z, 2.6, 2.6, y, y + h)
  j.m.paint(tint('#4a2f1c'))
  for (const s of [-0.55, 0.55]) {
    j.m.box(x + s, z, 0.45, 2.7, y + h - 2.2, y + h - 0.4)
    j.m.box(x, z + s, 2.7, 0.45, y + h - 2.2, y + h - 0.4)
  }
  j.m.paint(j.trim).box(x, z, 3, 3, y + h, y + h + 0.4)
  j.volumes.push({ x, z, w: 3, d: 3, top: y + h + 0.4, kind: 'flat', rise: 0 })
}

function townhouse(j: Job) {
  const { lot, theme, rnd, city } = j,
    w = lot.w * 0.96,
    d = lot.d * 0.94,
    h = Math.max(6, lot.h),
    floor = theme.window[2]
  const kind = pick(theme.oldRoofs, rnd)
  const terrace = (city === 'caldera' || city === 'cedar' || city === 'selene') && h > 9 && rnd() < 0.5
  let rise = 0,
    top = h
  if (terrace) {
    const low = h - floor
    block(j, 0, 0, w, d, -2, low, theme.old)
    rise = roofed(j, kind, 0, d * 0.13, w * 0.8, d * 0.68, low, h, theme.old)
    for (let i = 0; i < 4; i++) shrub(j.d, (i / 3 - 0.5) * (w - 2), low + 0.1, -d / 2 + 1, 0.6, tint('#4f7f3a'))
    top = low
  } else rise = roofed(j, kind, 0, 0, w, d, -2, h, theme.old)
  // balconies up the front
  if (rnd() < 0.7)
    for (let y = floor * 1.02; y < top - 2; y += floor * (city === 'vesta' ? 1 : rnd() < 0.5 ? 1 : 2))
      balcony(
        j,
        0,
        -d / 2,
        w * (city === 'vesta' || city === 'delta' ? 0.9 : 0.5),
        y,
        city === 'vesta' ? 1.3 : 1,
      )
  if (rnd() < 0.6) awning(j, w, -d / 2)
  if ((kind === 'gable' || kind === 'mansard') && w > 8 && !terrace) {
    for (let x = -w / 2 + 2.6; x < w / 2 - 2; x += 3.6) {
      const z = -d / 2 + (kind === 'mansard' ? 0.9 : d * 0.18),
        y = h + (kind === 'mansard' ? 0.4 : rise * 0.25)
      j.d.paint(j.wall, Face.plain).box(x, z, 1.5, 1.6, y - 0.4, y + 1.4)
      j.d.paint(tint('#16222e'), Face.glass).box(x, z - 0.82, 0.9, 0.05, y + 0.2, y + 1.1)
      j.d.paint(j.roofColour, Face.tiles).cone(rect(x, z, 1.9, 2), y + 1.4, [x, y + 2.3, z])
    }
  }
  if (kind === 'gable' || kind === 'hip') {
    chimney(j, -w * 0.3, d * 0.15, h, h + rise + 0.7)
    if (rnd() < 0.5) chimney(j, w * 0.3, d * 0.15, h, h + rise + 0.4)
  }
  if (kind === 'flat') {
    // Behind a terrace the top floor is set back, and its roof with it.
    const rw = terrace ? w * 0.8 : w,
      rd = terrace ? d * 0.68 : d,
      rz = terrace ? d * 0.13 : 0
    rooftop(j.r, city, rnd, 0, rz, rw - 1.5, rd - 1.5, h, j.wall, j.accent)
    if (city === 'saffron') {
      // crenels and a wind tower
      j.d.paint(j.trim)
      for (let x = -rw / 2 + 0.6; x < rw / 2; x += 2.8)
        for (const z of [rz - rd / 2 + 0.2, rz + rd / 2 - 0.2]) j.d.box(x, z, 0.8, 0.4, h + 0.9, h + 1.6)
      if (rnd() < 0.55) windTower(j, -w * 0.28, d * 0.2, h, 5 + rnd() * 3)
    }
  }
  // pilasters give stone fronts their depth
  if (theme.wall === 3 || city === 'caldera') {
    j.d.paint(j.trim)
    for (const x of [-w / 2 + 0.25, w / 2 - 0.25]) j.d.box(x, -d / 2, 0.5, 0.35, -1, top)
    j.d.box(0, -d / 2, w, 0.45, floor * 0.98, floor * 1.1)
  }
}

function office(j: Job) {
  const { lot, theme, rnd, city } = j,
    w = lot.w * 0.95,
    d = lot.d * 0.93,
    h = Math.max(9, lot.h),
    floor = theme.window[2]
  const face = city === 'lumen' || rnd() < 0.35 ? Face.ribbon : theme.old
  const kind: RoofKind =
    city === 'axis'
      ? pick(['mansard', 'flat'], rnd)
      : city === 'narrows' || city === 'vesta'
        ? pick(['gable', 'flat', 'hip'], rnd)
        : (city === 'selene' || city === 'delta') && rnd() < 0.35
          ? 'barrel'
          : 'flat'
  const shape = Math.floor(rnd() * 3),
    base = floor * 2
  if (shape === 0 || h < base + floor * 2) {
    if (kind === 'flat') block(j, 0, 0, w, d, -2, h, face)
    else roofed(j, kind, 0, 0, w, d, -2, h, face)
    if (kind === 'flat') rooftop(j.r, city, rnd, 0, 0, w - 1.6, d - 1.6, h, j.wall, j.accent)
  } else if (shape === 1) {
    block(j, 0, 0, w, d, -2, base, theme.old)
    const iw = w * 0.78,
      id = d * 0.72
    if (kind === 'flat') {
      block(j, 0, d * 0.08, iw, id, base, h, face)
      rooftop(j.r, city, rnd, 0, d * 0.08, iw - 1.4, id - 1.4, h, j.wall, j.accent)
    } else roofed(j, kind, 0, d * 0.08, iw, id, base, h, face)
    for (let i = 0; i < 4; i++)
      shrub(
        j.d,
        (i / 3 - 0.5) * (w - 2.4),
        base,
        -d / 2 + 1.1,
        0.7,
        tint(city === 'ferrum' ? '#56603a' : '#4a7a3c'),
      )
  } else {
    // two wings and a taller core
    block(j, -w * 0.27, 0, w * 0.46, d, -2, h * 0.82, face)
    block(j, w * 0.27, 0, w * 0.46, d, -2, h * 0.82, face)
    block(j, 0, d * 0.05, w * 0.1, d * 0.8, -2, h, Face.glass, tint(pick(theme.glass, rnd)))
    for (const x of [-w * 0.27, w * 0.27])
      rooftop(j.r, city, rnd, x, 0, w * 0.4, d - 1.6, h * 0.82, j.wall, j.accent)
  }
  awning(j, w, -d / 2)
  // vertical fins or ledges
  j.d.paint(j.trim, Face.plain)
  if (rnd() < 0.5) {
    const top = shape === 0 ? h : base
    for (let x = -w / 2; x <= w / 2 + 0.01; x += w / Math.max(2, Math.round(w / 5)))
      j.d.box(x, -d / 2 - 0.12, 0.28, 0.35, floor, top)
  } else if (shape === 0) for (let y = floor; y < h; y += floor) j.d.box(0, -d / 2 - 0.3, w, 0.6, y - 0.12, y)
}

/** Whether a point lies on a convex roof. */
function within(pts: P[], x: number, z: number) {
  let turn = 0
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length],
      side = (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])
    if (Math.abs(side) < 0.01) continue
    if (turn && side > 0 !== turn > 0) return false
    turn = side
  }
  return true
}

function crownOf(j: Job, crown: Crown, pts: P[], x: number, z: number, w: number, d: number, y: number) {
  const { m, rnd, city } = j,
    r = Math.min(w, d) / 2
  m.paint(j.deck, Face.deck).deck(pts, y)
  m.paint(j.trim)
  for (let i = 0; i < pts.length; i++)
    m.beam(
      [pts[i][0], y + 0.2, pts[i][1]],
      [pts[(i + 1) % pts.length][0], y + 0.2, pts[(i + 1) % pts.length][1]],
      0.6,
    )
  if (crown === 'spire') {
    m.paint(j.wall).cyl(x, z, r * 0.45, y, y + 5, 8)
    m.paint(j.roofColour, Face.metal).cone(oval(x, z, r * 0.5, r * 0.5, 8), y + 5, [x, y + 5 + r * 1.4, z])
    m.paint(tint('#d8dde0'), Face.metal).beam([x, y + 4 + r * 1.4, z], [x, y + 14 + r * 1.6, z], 0.45, 0.06)
    m.paint(j.accent, Face.lamp).box(x, z, 0.8, 0.8, y + 5 + r * 1.4, y + 6 + r * 1.4)
  } else if (crown === 'dome') {
    m.paint(j.wall, Face.arched).cyl(x, z, r * 0.66, y, y + 3, 12)
    m.paint(j.roofColour, Face.metal).dome(x, z, r * 0.7, r * 0.7, y + 3, r * 0.65, 12, 4)
    m.paint(tint('#d9ab45'), Face.metal).beam([x, y + 3 + r * 0.6, z], [x, y + 7 + r * 0.65, z], 0.35, 0.05)
  } else if (crown === 'pyramid') {
    m.paint(j.roofColour, Face.tiles).cone(pts, y, [x, y + r * 1.1, z])
    m.paint(j.accent, Face.lamp).box(x, z, 0.6, 0.6, y + r * 1.05, y + r * 1.05 + 0.8)
  } else if (crown === 'gable') {
    roof(m, 'gable', x, z, w * 0.96, d * 0.96, y, r * 0.8, j.roofColour, j.wall, j.trim)
  } else if (crown === 'wind') {
    for (const s of [-1, 1]) windTower(j, x + s * w * 0.22, z, y, 6 + rnd() * 3)
    m.paint(tint('#1f7a7c')).dome(x, z, r * 0.3, r * 0.3, y, r * 0.35, 10, 3)
  } else if (crown === 'garden') {
    for (let i = 0; i < 9; i++)
      shrub(
        j.d,
        x + (rnd() - 0.5) * w * 0.75,
        y,
        z + (rnd() - 0.5) * d * 0.75,
        0.7 + rnd(),
        tint(pick(['#3f7a35', '#5d8a43', '#2f5f38'], rnd)),
      )
    m.paint(j.wall).box(x, z, w * 0.3, d * 0.3, y, y + 3.2)
    m.paint(j.trim).box(x, z, w * 0.46, d * 0.46, y + 3.2, y + 3.6)
  } else if (crown === 'led') {
    m.paint(tint('#c8d4de'), Face.metal)
    for (const p of pts)
      m.beam([p[0], y, p[1]], [x + (p[0] - x) * 0.82, y + 7, z + (p[1] - z) * 0.82], 0.55, 0.3)
    m.paint(j.accent, Face.lamp)
    const top = scaled(pts, 0.82, x, z)
    for (let i = 0; i < top.length; i++) {
      const a = top[i],
        b = top[(i + 1) % top.length]
      m.beam([a[0], y + 7, a[1]], [b[0], y + 7, b[1]], 0.5)
      m.beam(
        [pts[i][0], y - 1.2, pts[i][1]],
        [pts[(i + 1) % pts.length][0], y - 1.2, pts[(i + 1) % pts.length][1]],
        0.4,
      )
    }
    m.paint(tint('#4a5464')).box(x, z, w * 0.35, d * 0.35, y, y + 4)
  } else {
    // Round, cut and turned tops are smaller than their own rectangle: plant stays off the missing corners.
    const holds = (k: number) =>
      [-1, 1].every((a) => [-1, 1].every((b) => within(pts, x + (a * w * k) / 2, z + (b * d * k) / 2)))
    let k = 1
    while (k > 0.4 && !holds(k)) k -= 0.05
    rooftop(j.r, city, rnd, x, z, w * k - 2, d * k - 2, y, j.wall, j.accent)
  }
}

function tower(j: Job) {
  const { lot, theme, rnd, city, m } = j,
    w = lot.w * 0.94,
    d = lot.d * 0.92,
    h = Math.max(16, lot.h),
    base = Math.min(h * 0.25, theme.window[2] * 2)
  const glass = rnd() < GLASSY[city],
    face = glass ? Face.glass : theme.old,
    colour = glass ? tint(pick(theme.glass, rnd)) : j.wall
  const shape: TowerShape = pick(theme.towers, rnd),
    crown = pick(theme.crowns, rnd)
  // podium with shopfronts
  block(j, 0, 0, w, d, -2, base, theme.old)
  awning(j, w, -d / 2)
  const tw = w * 0.82,
    td = d * 0.82,
    side = Math.min(tw, td)
  let top: P[],
    cw = tw,
    cd = td
  const solid = (pts: P[], y0: number, y1: number, to = pts, round = false) => {
    m.paint(colour, face).walls(pts, y0, to, y1, round)
    m.paint(j.trim)
    for (let i = 0; i < to.length && !round; i++)
      m.beam([pts[i][0], y0, pts[i][1]], [to[i][0], y1, to[i][1]], 0.45)
  }
  const tier = (ww: number, dd: number, y: number, round = false) =>
    j.volumes.push({ x: 0, z: 0, w: ww, d: dd, top: y, kind: round ? 'round' : 'flat', rise: 0 })
  if (shape === 'setback' || shape === 'terrace') {
    let y = base
    const steps = [1, 0.8, 0.6],
      share = [0.5, 0.3, 0.2]
    for (let i = 0; i < 3; i++) {
      const ww = tw * steps[i],
        dd = td * steps[i],
        y1 = y + (h - base) * share[i]
      solid(rect(0, 0, ww, dd), y, y1)
      if (i < 2) {
        m.paint(j.deck, Face.deck).deck(rect(0, 0, ww, dd), y1)
        rooftop(j.r, city, rnd, 0, dd * 0.4, ww * 0.9, dd * 0.18, y1, j.wall, j.accent)
        m.paint(j.trim)
          .box(0, -dd / 2, ww + 0.6, 0.5, y1 - 0.2, y1 + 0.7)
          .box(0, dd / 2, ww + 0.6, 0.5, y1 - 0.2, y1 + 0.7)
        if (shape === 'terrace')
          for (let k = 0; k < 7; k++) {
            const x = (rnd() - 0.5) * ww,
              z = (k % 2 ? -1 : 1) * dd * 0.43
            shrub(j.d, x, y1, z, 0.8 + rnd() * 0.6, tint(pick(['#3f7a35', '#5d8a43', '#6d9a3c'], rnd)))
          }
      }
      tier(ww, dd, y1)
      y = y1
      cw = ww
      cd = dd
    }
    top = rect(0, 0, cw, cd)
  } else if (shape === 'taper') {
    top = rect(0, 0, tw * 0.66, td * 0.66)
    solid(rect(0, 0, tw, td), base, h, top)
    for (const k of [0.34, 0.67, 1])
      tier(tw * (1 - 0.34 * (k - 0.33)), td * (1 - 0.34 * (k - 0.33)), base + (h - base) * k)
    cw = tw * 0.66
    cd = td * 0.66
  } else if (shape === 'round') {
    const pts = oval(0, 0, tw / 2, td / 2, 16)
    solid(pts, base, h, pts, true)
    m.paint(j.trim)
    for (let y = base; y < h; y += theme.window[2] * (city === 'selene' || city === 'caldera' ? 1 : 4))
      m.walls(scaled(pts, 1.05), y - 0.25, scaled(pts, 1.05), y, true).deck(scaled(pts, 1.05), y)
    top = pts
    tier(tw, td, h, true)
  } else if (shape === 'oct') {
    const a = tw / 2,
      b = td / 2,
      k = side * 0.24
    top = [
      [a, -b + k],
      [a - k, -b],
      [-a + k, -b],
      [-a, -b + k],
      [-a, b - k],
      [-a + k, b],
      [a - k, b],
      [a, b - k],
    ]
    solid(top, base, h)
    tier(tw, td - k, h)
    tier(tw - k, td, h)
  } else if (shape === 'slab') {
    const dd = td * 0.66
    top = rect(0, 0, tw, dd)
    solid(top, base, h)
    m.paint(j.trim)
    for (let x = -tw / 2; x <= tw / 2 + 0.1; x += tw / 4)
      m.box(x, -dd / 2 - 0.2, 0.5, 0.7, base, h + 2).box(x, dd / 2 + 0.2, 0.5, 0.7, base, h + 2)
    tier(tw, dd, h)
    cd = dd
  } else {
    const s = side * 0.8,
      n = 8,
      spin = (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.6)
    let below = rect(0, 0, s, s)
    for (let i = 0; i < n; i++) {
      const next = turned(rect(0, 0, s, s), (spin * (i + 1)) / n)
      solid(below, base + ((h - base) * i) / n, base + ((h - base) * (i + 1)) / n, next)
      below = next
    }
    top = below
    tier(s * 1.15, s * 1.15, h, true)
    cw = cd = s * 0.9
  }
  if (city === 'lumen' && rnd() < 0.7) {
    // light drawn up two corners
    m.paint(tint(pick(['#37d9ff', '#b36bff', '#ff5fa2', '#5affc8'], rnd)), Face.lamp)
    if (shape === 'round' || shape === 'slab' || shape === 'oct')
      for (const i of [0, Math.floor(top.length / 2)])
        m.beam([top[i][0], base, top[i][1]], [top[i][0], h, top[i][1]], 0.5)
    else
      for (let i = 0; i < top.length; i++)
        m.beam(
          [top[i][0], h - 0.9, top[i][1]],
          [top[(i + 1) % top.length][0], h - 0.9, top[(i + 1) % top.length][1]],
          0.6,
        )
  }
  crownOf(j, crown, top, 0, 0, cw, cd, h)
  if (crown === 'pyramid' || crown === 'gable' || crown === 'dome')
    j.volumes.push({
      x: 0,
      z: 0,
      w: cw * 0.8,
      d: cd * 0.8,
      top: h,
      kind: 'cone',
      rise: Math.min(cw, cd) * 0.45,
    })
}

function works(j: Job) {
  const { lot, rnd, city, m } = j,
    w = lot.w * 0.95,
    d = lot.d * 0.93,
    h = clamp(lot.h, 5, 40)
  const side = rnd() < 0.5 ? -1 : 1,
    yard = w > 16 && rnd() < 0.6,
    bw = yard ? w * 0.74 : w,
    x = yard ? (-side * (w - bw)) / 2 : 0
  const kind = rnd()
  const face = city === 'ferrum' && rnd() < 0.5 ? Face.arched : Face.works
  m.paint(j.wall, face).walls(rect(x, 0, bw, d), -2, rect(x, 0, bw, d), h)
  const metal = tint(pick(['#6c7072', '#7a4a34', '#8f9a98', '#4a5058'], rnd))
  if (kind < 0.35) {
    const teeth = Math.max(2, Math.round(bw / 7)),
      step = bw / teeth,
      rise = 2.6
    for (let i = 0; i < teeth; i++) {
      const a = x - bw / 2 + i * step,
        b = a + step
      m.paint(metal, Face.works).poly([
        [a, h, d / 2],
        [b, h + rise, d / 2],
        [b, h + rise, -d / 2],
        [a, h, -d / 2],
      ])
      m.paint(tint('#3f6a7a'), Face.glass).poly(
        [
          [b, h, -d / 2],
          [b, h, d / 2],
          [b, h + rise, d / 2],
          [b, h + rise, -d / 2],
        ].reverse() as V[],
      )
      m.paint(j.wall)
      m.poly([
        [b, h, -d / 2],
        [a, h, -d / 2],
        [b, h + rise, -d / 2],
      ])
      m.poly([
        [a, h, d / 2],
        [b, h, d / 2],
        [b, h + rise, d / 2],
      ])
    }
    j.volumes.push({ x, z: 0, w: bw, d, top: h, kind: 'saw', rise, teeth })
  } else if (kind < 0.75) {
    const k = kind < 0.55 ? 'barrel' : 'gable',
      rise = Math.min(bw, d) * (k === 'barrel' ? 0.26 : 0.2)
    j.volumes.push(roof(m, k, x, 0, bw, d, h, rise, metal, j.wall, j.trim))
    j.d.paint(tint('#c9ced0'), Face.metal)
    const long = bw >= d
    for (let i = -2; i <= 2; i++) {
      const px = long ? x + i * bw * 0.18 : x,
        pz = long ? 0 : i * d * 0.18
      j.d.cyl(px, pz, 0.6, h + rise - 0.3, h + rise + 0.7, 8)
    }
  } else {
    j.volumes.push(roof(m, 'flat', x, 0, bw, d, h, 0, tint('#55544f'), j.wall, j.trim))
    rooftop(j.r, city, rnd, x, 0, bw - 1.5, d - 1.5, h, j.wall, j.accent)
    j.d.paint(metal, Face.metal)
    for (const z of [-d * 0.2, d * 0.15])
      j.d.beam([x - bw * 0.45, h + 1.3, z], [x + bw * 0.45, h + 1.3, z], 0.7)
  }
  if (yard) {
    const yx = (side * (w - (w - bw))) / 2,
      r = Math.min((w - bw) * 0.45, 4)
    if (rnd() < 0.5) {
      const top = h + 8 + rnd() * 16
      m.paint(tint(pick(['#8f4a34', '#b5ada0', '#6d6f72'], rnd))).cyl(
        yx,
        d * 0.25,
        r * 0.55,
        -1,
        top,
        10,
        r * 0.38,
      )
      m.paint(tint('#e8e2d4')).cyl(yx, d * 0.25, r * 0.48, top - 3, top - 2, 10)
      m.paint(tint('#222426')).cyl(yx, d * 0.25, r * 0.45, top, top + 0.8, 10)
      m.paint(tint('#ff3b30'), Face.lamp).box(yx, d * 0.25, 0.5, 0.5, top + 0.8, top + 1.3)
      j.volumes.push({ x: yx, z: d * 0.25, w: r * 1.1, d: r * 1.1, top, kind: 'round', rise: 0 })
    }
    const tall = 4 + rnd() * 5
    m.paint(metal, Face.metal)
      .cyl(yx, -d * 0.22, r, -1, tall, 12)
      .dome(yx, -d * 0.22, r, r, tall, r * 0.45, 12, 2)
    j.volumes.push({ x: yx, z: -d * 0.22, w: r * 2, d: r * 2, top: tall, kind: 'dome', rise: r * 0.45 })
    j.d.paint(tint('#8a8f90'), Face.metal).beam([yx, 3, -d * 0.22], [x, 3, -d * 0.22], 0.45)
  }
}

const NAMES = { tower: 'Tower', office: 'Office block', old: 'Townhouse', home: 'House', factory: 'Works' }

export function makeSkyline(
  ctx: Context,
  plan: MetroPlan,
): Pick<City, 'root' | 'targets' | 'update' | 'dispose' | 'wake' | 'roof' | 'blocked'> {
  const city = plan.spec.id,
    theme = themes[city],
    extent = plan.spec.extent
  const state = makeState(plan.lots.length + 1),
    facades = makeFacades(theme, ctx.sky.state.lamps, state.texture, ctx.assets?.material),
    rubble = makeRubble(plan.lots.length + 1)
  const root = new T.Group()
  root.name = `${plan.spec.name} skyline`
  root.add(rubble.root)
  bareRoofs()

  const bodies: Body[] = []
  // Each tile takes the light program while a metre of it covers only a few pixels, judged as it is drawn.
  const middle = new T.Vector3(),
    size = new T.Vector2()
  function judge(
    this: T.Mesh,
    renderer: T.WebGLRenderer,
    _scene: T.Scene,
    camera: T.Camera,
    geometry: T.BufferGeometry,
  ) {
    const lens = camera as T.PerspectiveCamera
    if (!lens.isPerspectiveCamera) return
    const sphere = geometry.boundingSphere!,
      off = Math.max(1, middle.copy(sphere.center).distanceTo(lens.position) - sphere.radius * 0.5),
      // metres across one pixel
      pixel = (2 * off * Math.tan((lens.fov * Math.PI) / 360)) / renderer.getDrawingBufferSize(size).y
    const light = pixel > (root.userData.lean ? 0.3 : 1) * (this.material === facades.far ? 0.2 : 0.23)
    this.material = light ? facades.far : facades.material
  }
  const mesh = (m: Mesher, name: string, shadows: boolean) => {
    const o = new T.Mesh(m.geometry(), facades.material)
    o.name = name
    o.customDepthMaterial = facades.depth
    o.castShadow = shadows
    o.receiveShadow = true
    o.renderOrder = -14
    if (name.startsWith('tile')) {
      o.onBeforeRender = judge
      // Both programs are used, and so built, by the first picture, which is drawn behind the loading screen.
      if (root.children.length % 2) o.material = facades.far
    }
    root.add(o)
    return o
  }
  const finish = (b: Omit<Body, 'h' | 'c' | 's'>, extra: number) => {
    let h = extra
    for (const v of b.volumes) h = Math.max(h, v.top + v.rise)
    const body: Body = { ...b, h, c: Math.cos(b.heading), s: Math.sin(b.heading) }
    state.init(body.id, body.y, h + 6, random(body.seed)() * Math.PI * 2)
    bodies[body.id] = body
    return body
  }

  // ---- the monument
  {
    const { x, y, z } = plan.plaza,
      m = new Mesher().frame(x, y, z, 0, 0),
      d = new Mesher().frame(x, y, z, 0, 0)
    const volumes = landmarks[city](m, d, random(plan.spec.seed))
    mesh(m, 'landmark', true)
    mesh(d, 'landmark detail', true)
    let wide = 0,
      deep = 0
    for (const v of volumes) {
      wide = Math.max(wide, Math.abs(v.x) * 2 + v.w)
      deep = Math.max(deep, Math.abs(v.z) * 2 + v.d)
    }
    finish(
      {
        id: 0,
        x,
        y,
        z,
        w: wide,
        d: deep,
        heading: 0,
        seed: plan.spec.seed,
        colour: theme.walls[0],
        style: 'landmark',
        volumes,
      },
      8,
    )
  }

  // ---- every lot, gathered into tiles
  const tiles = Array.from({ length: TILES * TILES }, () => ({
    lots: [] as number[],
    detail: null as T.Mesh | null,
    /** indices that are roof plant; the rest is only drawn close up */
    roofs: 0,
    box: new T.Box3(),
  }))
  const tileOf = (v: number) => clamp(Math.floor((v / extent + 0.5) * TILES), 0, TILES - 1)
  plan.lots.forEach((lot, i) => tiles[tileOf(lot.z) * TILES + tileOf(lot.x)].lots.push(i))
  const at = new T.Vector3()
  const decks = [...DECKS, ...(LOCAL[city] ?? []), ...(LOCAL[city] ?? [])]
  // One tile is built at a time, so the same room serves them all: architecture, trimmings and roof plant.
  const walls = new Mesher(),
    trim = new Mesher(),
    plant = new Mesher()
  const build = (i: number, tile: (typeof tiles)[number]) => {
    const lot = plan.lots[i],
      id = i + 1,
      rnd = random(lot.seed * 31 + i),
      lift = theme.stilts && lot.style === 'home' ? 1.8 : 0,
      wallHex = pick(theme.walls, rnd)
    const job: Job = {
      m: walls.frame(lot.x, lot.y + lift, lot.z, lot.heading, id),
      d: trim.frame(lot.x, lot.y + lift, lot.z, lot.heading, id),
      r: plant.frame(lot.x, lot.y + lift, lot.z, lot.heading, id),
      deck: tint(pick(decks, rnd), 0.86 + rnd() * 0.26),
      city,
      theme,
      rnd,
      lot,
      wallHex,
      wall: tint(wallHex, 0.86 + rnd() * 0.24),
      trim: tint(theme.trim, 0.9),
      roofColour: tint(pick(theme.roofs, rnd), 0.85 + rnd() * 0.3),
      accent: tint(theme.accent),
      volumes: [],
    }
    if (lot.style === 'home') house(job)
    else if (lot.style === 'old') townhouse(job)
    else if (lot.style === 'office') office(job)
    else if (lot.style === 'tower') tower(job)
    else works(job)
    if (lift) {
      job.m.paint(tint('#6e5238'))
      for (let px = -1; px <= 1; px++)
        for (const pz of [-1, 1]) job.m.box(px * lot.w * 0.42, pz * lot.d * 0.4, 0.45, 0.45, -lift - 2, -2)
      // the deck and what is under it
      job.m.box(0, 0, lot.w * 0.98, lot.d * 0.96, -2.2, -1.85)
      job.m.paint(job.wall).box(0, 0, lot.w * 0.6, lot.d * 0.6, -lift - 1, -2)
      for (const v of job.volumes) v.top += lift
    }
    const body = finish(
      {
        id,
        x: lot.x,
        y: lot.y,
        z: lot.z,
        w: lot.w,
        d: lot.d,
        heading: lot.heading,
        seed: id * 977 + lot.seed,
        colour: wallHex,
        style: lot.style,
        volumes: job.volumes,
      },
      lot.h,
    )
    const r = Math.hypot(lot.w, lot.d) / 2
    tile.box.expandByPoint(at.set(lot.x - r, lot.y, lot.z - r))
    tile.box.expandByPoint(at.set(lot.x + r, lot.y + body.h, lot.z + r))
  }
  tiles.forEach((tile, i) => {
    walls.reset()
    trim.reset()
    plant.reset()
    for (const k of tile.lots) build(k, tile)
    if (!walls.vertices) return
    mesh(walls, `tile ${i}`, true)
    tile.roofs = plant.indices
    plant.append(trim)
    if (plant.vertices) tile.detail = mesh(plant, `tile ${i} detail`, false)
  })

  // ---- a grid to find buildings by place
  const grid = new Map<number, Body[]>()
  const key = (i: number, j: number) => (i + 512) * 1024 + j + 512
  for (const b of bodies) {
    const r = Math.hypot(b.w, b.d) / 2
    for (let i = Math.floor((b.x - r) / CELL); i <= Math.floor((b.x + r) / CELL); i++)
      for (let j = Math.floor((b.z - r) / CELL); j <= Math.floor((b.z + r) / CELL); j++) {
        const k = key(i, j),
          list = grid.get(k)
        if (list) list.push(b)
        else grid.set(k, [b])
      }
  }

  // ---- damage
  const ofBody = new Map<number, Target>(),
    fallen = new Set<number>(),
    falling: ((dt: number) => boolean)[] = []
  function structure(b: Body, t: { id: string; name: string }, hp: number): Target {
    const hit = new T.Vector3(b.w * 0.2, b.h * 0.75, -b.d * 0.45)
    let shown = 0,
      time = -1,
      wreck: ReturnType<typeof rubble.wreck> | null = null,
      queued = false
    const push = () =>
      state.set(
        b.id,
        shown,
        b.x + hit.x * b.c - hit.z * b.s,
        b.y + hit.y,
        b.z + hit.x * b.s + hit.z * b.c,
        time < 0 ? 0 : clamp(time / FALL),
      )
    const animate = (dt: number) => {
      if (time < 0 || time >= FALL) return ((queued = false), false)
      time = Math.min(FALL, time + dt)
      wreck!.lay(time)
      push()
      return time < FALL || ((queued = false), false)
    }
    const target: Target = {
      ...t,
      kind: 'building',
      side: 'civilian',
      position: new T.Vector3(b.x, b.y + b.h / 2, b.z),
      half: new T.Vector3(b.w / 2, b.h / 2, b.d / 2),
      heading: b.heading,
      hp,
      maxHp: hp,
      setDamage(amount, where) {
        amount = clamp(amount)
        if (amount === shown && !where) return
        if (where && time < 0) {
          const dx = where.x - b.x,
            dz = where.z - b.z
          hit.set(
            clamp(dx * b.c + dz * b.s, -b.w / 2, b.w / 2),
            clamp(where.y - b.y, Math.min(3, b.h * 0.3), b.h),
            clamp(dz * b.c - dx * b.s, -b.d / 2, b.d / 2),
          )
        }
        shown = amount
        if (amount < 1 && time >= 0) {
          time = -1
          fallen.delete(b.id)
          wreck!.clear()
        }
        if (amount >= 1 && time < 0) {
          time = 0
          fallen.add(b.id)
          wreck ??= rubble.wreck(b)
          wreck.lay(0)
          if (!queued) falling.push(animate)
          queued = true
        }
        push()
      },
    }
    ofBody.set(b.id, target)
    return target
  }
  const targets = [structure(bodies[0], { id: 'landmark', name: plan.spec.landmark }, 560)]

  /** Height above ground level of building b at a point in its own space, or null off its footprint. */
  function surface(b: Body, x: number, z: number) {
    const dx = x - b.x,
      dz = z - b.z,
      lx = dx * b.c + dz * b.s,
      lz = dz * b.c - dx * b.s
    let best: number | null = null
    for (let i = 0; i < b.volumes.length; i++) {
      const top = volumeTop(b.volumes[i], lx, lz)
      if (top !== null && (best === null || top > best)) best = top
    }
    if (best !== null && fallen.has(b.id)) return mound(lx / (b.w * 0.62), lz / (b.d * 0.62)) * heapHeight(b.h)
    return best
  }
  const here = (x: number, z: number) => grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)))

  return {
    root,
    targets,
    blocked(x, z) {
      const list = here(x, z)
      if (list) for (let i = 0; i < list.length; i++) if (surface(list[i], x, z) !== null) return true
      return false
    },
    roof(x, z) {
      let best = -100
      const list = here(x, z)
      if (list)
        for (let i = 0; i < list.length; i++) {
          const top = surface(list[i], x, z)
          if (top !== null) best = Math.max(best, list[i].y + top)
        }
      return best
    },
    wake(where, reach) {
      const fresh: Target[] = []
      for (let i = Math.floor((where.x - reach) / CELL); i <= Math.floor((where.x + reach) / CELL); i++)
        for (let j = Math.floor((where.z - reach) / CELL); j <= Math.floor((where.z + reach) / CELL); j++)
          for (const b of grid.get(key(i, j)) ?? []) {
            if (ofBody.has(b.id)) continue
            const dx = where.x - b.x,
              dz = where.z - b.z,
              lx = dx * b.c + dz * b.s,
              lz = dz * b.c - dx * b.s
            const near = b.volumes.some(
              (v) =>
                Math.hypot(
                  Math.max(0, Math.abs(lx - v.x) - v.w / 2),
                  Math.max(0, Math.abs(lz - v.z) - v.d / 2),
                  Math.max(0, where.y - b.y - v.top - v.rise - 4),
                ) < reach,
            )
            if (!near) continue
            fresh.push(
              structure(
                b,
                { id: `block-${b.id}`, name: NAMES[b.style as Lot['style']] },
                Math.min(260, Math.round(60 + (b.w * b.d * b.h) / 60)),
              ),
            )
          }
      return fresh
    },
    update(dt, seconds, eye) {
      facades.uniforms.citySeconds.value = seconds
      facades.uniforms.cityWet.value = ctx.sky.state.preset.rain
      for (let i = falling.length - 1; i >= 0; i--)
        if (!falling[i](dt)) {
          falling[i] = falling[falling.length - 1]
          falling.pop()
        }
      const share = root.userData.lean ? 0.55 : 1
      for (let i = 0; i < tiles.length; i++) {
        const { detail, box, roofs } = tiles[i]
        if (!detail) continue
        const off = box.distanceToPoint(eye) / share,
          close = detail.geometry.drawRange.count === Infinity
        detail.visible = off < (detail.visible ? FAR + 150 : FAR)
        detail.geometry.drawRange.count = off < (close ? NEAR + 100 : NEAR) ? Infinity : roofs
      }
    },
    dispose() {
      for (const o of root.children)
        if (o instanceof T.Mesh && !(o instanceof T.InstancedMesh)) o.geometry.dispose()
      facades.dispose()
      rubble.dispose()
      state.texture.dispose()
      root.clear()
    },
  }
}
