/** Civilian road vehicles. One lofted shell per body style, painted from flat drawings, two draws or fewer. */
import * as T from 'three'
import { clamp, lerp, random, smooth } from '../util'
import {
  Kit,
  bare,
  box,
  deform,
  facing,
  flip,
  loft,
  oval,
  pipe,
  rod,
  steps,
  table,
  turned,
  type Look,
  type Part,
} from './kit'
import type { Rig, State, Style } from './rig'
import { endSkin, signals } from './road-detail'
import { Sheet, type Data, type P2, type P3, type Pen } from './sheet'

const GLASS: Data = [0.42, 0.12, 0]
const TRIM: Data = [0.5, 1, 0]
const PAINT: Data = [0.5, 0.62, 1]
type F = (z: number) => number[]

interface Spec {
  L: number
  H: number
  /** half width by z, centre height by z, shoulder height by z */
  half: F
  top: F
  belt: F
  sill: number
  wheels: [number, number]
  R: number
  tyre: number
  /** half track to the middle of the tyre */
  track: number
  lean: number
  crown: number
  /** cowl, roof start, roof end, rear deck */
  cabin: [number, number, number, number]
  pillars: number[]
  doors: number[]
  /** last z with side glass */
  glassEnd: number
  bed?: [number, number, number]
  cladding?: boolean
  face: (p: Pen, s: Spec) => void
  tail: (p: Pen, s: Spec) => void
  lampY: [number, number]
  tailY: [number, number]
  rim: number
  /** inner end of the headlamps, and the tail lamp on the right: x from, x to */
  head: number
  lamp: [number, number]
  /** false where the tail lamps stay on the tail and do not come round onto the side */
  wrap?: false
  /** what the roof shows to an aircraft */
  roof?: 'sunroof' | 'black' | 'glass' | 'ribbed'
}

/**
 * Side, top, front, rear and wheel pictures packed in one square sheet. `data` scales the height and roughness
 * picture. A `gutter` keeps the middle of the top view clear of the side view above it, or that shows through
 * as a pale seam down roof and bonnet at a distance.
 */
export function blueprint(L: number, H: number, W: number, size = 1024, data = 1, gutter = 0) {
  const s = Math.min((size - 4) / L, (size - 8) / (2 * H + W + gutter))
  const sheet = new Sheet(size, size, data, 0.5)
  const [w, h, t] = [Math.floor(L * s), Math.floor(H * s), Math.floor((W + gutter) * s)]
  const fw = Math.floor(W * 2 * s)
  const views = {
    left: { x: 0, y: 0, w, h, u: [2, -L / 2, 1], v: [1, H, -1], s },
    top: { x: 0, y: h, w, h: t, u: [2, -L / 2, 1], v: [0, -gutter, 1], s, fold: true },
    front: { x: 0, y: h + t, w: fw, h, u: [0, W, -1], v: [1, H, -1], s },
    rear: { x: fw, y: h + t, w: fw, h, u: [0, -W, 1], v: [1, H, -1], s },
  } as const
  const room = size - fw * 2 - 4
  const q = Math.min(256, room, h - 30)
  const wheel = { x: fw * 2 + 2, y: h + t + 2, w: q, h: q, u: [2, -0.5, 1], v: [1, 0.5, -1], s: q } as const
  const add = (name: keyof typeof views | 'wheel', draw: (p: Pen) => void) =>
    sheet.view(name, (name === 'wheel' ? wheel : views[name]) as unknown as import('./sheet').View, draw)
  return { sheet, add }
}

/** Wheel face in a unit square: rim design, wheel nuts, brake dust. */
export function rimArt(kind: number) {
  return (p: Pen) => {
    p.rect(-0.5, -0.5, 0.5, 0.5, { c: '#0d0e0f', d: [0.2, 1, 0] })
    p.disc(0, 0, 0.5, { c: '#b4b7b9', d: [0.8, 0.75, 0] })
    if (kind === 3) {
      // Pressed steel truck wheel with hand holes.
      p.disc(0, 0, 0.45, { c: '#8d9090', d: [0.55, 0.9, 0] })
      for (let i = 0; i < 8; i++)
        p.disc(Math.cos((i / 8) * 6.283) * 0.34, Math.sin((i / 8) * 6.283) * 0.34, 0.055, {
          c: '#0c0d0e',
          d: [0.1, 1, 0],
        })
      p.disc(0, 0, 0.2, { c: '#6e7171', d: [0.85, 1, 0] })
      for (let i = 0; i < 10; i++)
        p.disc(Math.cos((i / 10) * 6.283) * 0.155, Math.sin((i / 10) * 6.283) * 0.155, 0.018, {
          c: '#c4c6c6',
          d: [1, 0.6, 0],
        })
      p.disc(0, 0, 0.09, { c: '#55585a', d: [0.6, 1, 0] })
    } else {
      p.disc(0, 0, 0.5, { c: '#e3e6e8', d: [1, 0.55, 0], w: 0.03 })
      p.disc(0, 0, 0.455, { c: '#08090a', d: [0.1, 1, 0] })
      p.disc(0, 0, 0.3, { c: '#34302e', d: [0.25, 0.8, 0] }) // brake disc
      p.path(
        [
          [0.2, -0.17],
          [0.27, 0],
          [0.2, 0.17],
        ],
        { c: kind === 1 ? '#9a1d16' : '#55595c', w: 0.085, open: true, d: [0.45, 0.7, 0] },
      ) // caliper
      const n = kind === 0 ? 5 : kind === 1 ? 10 : 7
      const w = kind === 0 ? 0.115 : kind === 1 ? 0.045 : 0.075
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283 - 1.57
        for (const [k, c, d] of [
          [1.25, '#6d7072', 0.55],
          [1, '#b9bcbe', 0.9],
        ] as [number, string, number][])
          p.path(
            [
              [Math.cos(a) * 0.05, Math.sin(a) * 0.05],
              [Math.cos(a) * 0.46, Math.sin(a) * 0.46],
            ],
            { c, d: [d, 0.7, 0], w: w * k, open: true },
          )
        if (kind === 0)
          p.path(
            [
              [Math.cos(a) * 0.16, Math.sin(a) * 0.16],
              [Math.cos(a) * 0.4, Math.sin(a) * 0.4],
            ],
            { c: '#7e8183', d: [0.6, 0.8, 0], w: 0.03, open: true },
          )
      }
      p.disc(0, 0, 0.11, { c: '#a9acae', d: [0.8, 0.8, 0] })
      for (let i = 0; i < 5; i++)
        p.disc(Math.cos((i / 5) * 6.283) * 0.075, Math.sin((i / 5) * 6.283) * 0.075, 0.014, {
          c: '#2b2d2e',
          d: [0.3, 1, 0],
        })
      p.disc(0, 0, 0.04, { c: '#33373a', d: [0.9, 0.6, 0] })
    }
    p.blotch(12, -0.4, -0.4, 0.4, 0.4, [0.05, 0.3], ['#2a1d12', '#16120e'], 0.28)
  }
}
/** Tyre with rounded shoulder and tread blocks plus a dished rim, axle along X, outer face at +X. */
export function wheel(
  k: Kit,
  at: P3,
  R: number,
  w: number,
  rim: number,
  part: number,
  inner = false,
  seg = 18,
) {
  const side = at[0] < 0 ? -1 : 1
  const h = w / 2
  const turn: P3 = [0, (side * Math.PI) / 2, 0]
  k.add(
    turned(
      [
        [-h, rim * 0.96],
        [-h * 0.95, R * 0.9],
        [-h * 0.72, R],
        [h * 0.72, R],
        [h * 0.95, R * 0.9],
        [h * 0.86, rim * 0.98],
      ],
      seg,
      0,
      true,
    ),
    { c: '#1a1a1b', rough: 0.93, part, crease: 35 },
    at,
    turn,
  )
  if (inner) return
  k.add(
    turned(
      [
        [-h * 0.4, 0.001],
        [h * 0.34, rim * 0.2],
        [h * 0.42, rim * 0.6],
        [h * 0.84, rim * 0.985],
      ],
      seg,
    ).rotateY(Math.PI / 2),
    { rough: 0.42, metal: 0.55, part, fit: 'wheel', crease: 70 },
    at,
    [0, side > 0 ? 0 : Math.PI, 0],
  )
}

/** Body width by height, from sill (0) to belt (1): a full door and a crisp shoulder. */
const SIDE: [number, number][] = [
  [0, 0.962],
  [0.4, 1],
  [0.62, 0.996],
  [0.7, 0.968],
  [0.9, 0.952],
  [1, 0.925],
]
const sideAt = table(SIDE)

/** A dark lip standing just proud of a wheel arch, so that the wheel sits in a shadowed well. */
function flare(s: Spec, w: number): T.BufferGeometry {
  const Ra = s.R + 0.055
  const rings = steps(0.04, Math.PI - 0.04, 9).map((a) =>
    [
      [Ra - 0.012, -0.022],
      [Ra + 0.008, 0.02],
      [Ra + 0.058, -0.004],
    ].map(([r, out]): P3 => {
      const y = s.R + Math.sin(a) * r,
        z = w + Math.cos(a) * r
      const t = clamp((y - s.sill) / (s.belt(z)[0] - s.sill))
      return [s.half(z)[0] * sideAt(t)[0] + out, y, z]
    }),
  )
  return flip(loft(rings, { open: true, keep: true }))
}

const arch = (s: Spec, z: number) => {
  const Ra = s.R + 0.055
  for (const w of s.wheels) {
    const d = Math.abs(z - w)
    if (d < Ra) return Math.max(s.sill, s.R + Math.sqrt(Ra * Ra - d * d) * 1.0)
  }
  return s.sill
}

function shell(s: Spec): T.BufferGeometry {
  const E = s.L / 2
  const zs = new Set<number>()
  const Ra = s.R + 0.055
  for (const w of s.wheels)
    for (let i = 0; i <= 6; i++) zs.add(w - Math.cos((i / 6) * Math.PI) * Ra * (i === 0 || i === 6 ? 1.002 : 1))
  for (const w of s.wheels) (zs.add(w - Ra * 0.998), zs.add(w + Ra * 0.998))
  for (const z of [-E, -E + 0.02, -E + 0.06, -E + 0.14, -E + 0.28, E - 0.02, E - 0.07, E - 0.18, E - 0.34])
    zs.add(z)
  const [a, b, c, d] = s.cabin
  for (const z of [
    a - 0.12,
    a,
    lerp(a, b, 0.33),
    lerp(a, b, 0.68),
    b,
    b + 0.22,
    (b + c) / 2,
    c - 0.2,
    c,
    lerp(c, d, 0.5),
    d,
    d + 0.1,
  ])
    if (z < E - 0.05) zs.add(z)
  if (s.bed) for (const z of [s.bed[0] - 0.005, s.bed[0] + 0.005, s.bed[1] - 0.005, s.bed[1] + 0.005]) zs.add(z)
  const list = [...zs].sort((p, q) => p - q).filter((z, i, l) => !i || z - l[i - 1] > 0.0035)
  const ring = (z: number): P3[] => {
    const W = s.half(z)[0],
      top = s.top(z)[0],
      belt = Math.min(s.belt(z)[0], top - 0.03),
      y0 = Math.min(arch(s, z), belt - 0.05)
    const pts: P3[] = [[W * 0.86, y0 + 0.012, z]]
    // Heights are measured from the sill, so creases run straight over the arches.
    for (const [t, f] of SIDE) {
      const plain = lerp(s.sill, belt, t),
        y = Math.max(y0 + t * 0.03, plain)
      // A point pushed up by an arch takes the width of its new height, or the arch edge turns into a ragged flange.
      pts.push([W * (y > plain + 0.001 ? sideAt(clamp((y - s.sill) / (belt - s.sill)))[0] : f), y, z])
    }
    const xb = W * 0.9
    if (s.bed && z > s.bed[0] && z < s.bed[1]) {
      const fl = s.bed[2]
      pts.push(
        [W * 0.9, belt + 0.02, z],
        [W * 0.84, belt + 0.02, z],
        [W * 0.83, belt - 0.02, z],
        [W * 0.82, fl + 0.02, z],
        [W * 0.55, fl, z],
        [W * 0.3, fl, z],
        [0, fl, z],
      )
    } else {
      const h = top - belt,
        cr = Math.min(s.crown, h * 0.6)
      const xr = xb - Math.max(0, h - cr) * s.lean
      pts.push(
        [lerp(xb, xr, 0.12), belt + (h - cr) * 0.1, z],
        [lerp(xb, xr, 0.55), belt + (h - cr) * 0.55, z],
        [xr, belt + h - cr, z],
        [xr * 0.955, top - cr * 0.62, z],
        [xr * 0.78, top - cr * 0.28, z],
        [xr * 0.42, top - cr * 0.07, z],
        [0, top, z],
      )
    }
    return [
      ...pts,
      ...pts
        .slice(0, -1)
        .reverse()
        .map(([x, y]): P3 => [-x, y, z]),
    ]
  }
  const rings = list.map(ring)
  const close = (r: P3[], out: number) => {
    const ys = r.map((p) => p[1]),
      m = (Math.min(...ys) + Math.max(...ys)) / 2
    return [0.93, 0.5, 0].map((q) =>
      r.map(([x, y, z]): P3 => [x * q, m + (y - m) * (q === 0.93 ? 0.96 : 0.9), z + out * (1.15 - q)]),
    )
  }
  const g = loft([...close(rings[0], -0.02).reverse(), ...rings, ...close(rings[rings.length - 1], 0.02)], {
    open: true,
  })
  // Plan-view curvature of nose and tail.
  return deform(g, ([x, y, z]) => {
    const W = s.half(clamp(z, -E, E))[0]
    const u = Math.abs(x) / W
    const front = 1 - smooth(-E, -E + 0.5, z),
      rear = smooth(E - 0.42, E, z)
    return [x, y, z + (front * 0.2 - rear * 0.12) * u ** 2.6]
  })
}

/**
 * Which drawing each triangle of the shell takes. Going by its own slope alone, neighbours at the nose and round
 * the arches pick different ones, and the paint comes out torn.
 */
const views = (s: Spec) => (n: P3, p: P3) => {
  const [x, y, z] = p,
    E = s.L / 2
  const w = s.half(clamp(z, -E, E))[0],
    belt = s.belt(clamp(z, -E, E))[0]
  const end = z < 0 ? 'front' : 'rear'
  const near = z < -E + 0.42 || z > E - 0.36
  const slope = facing(n)
  if (near && y < s.top(clamp(z, -E, E))[0] - 0.02 && Math.abs(n[1]) < 0.86) {
    if (Math.abs(n[2]) > 0.62 || (Math.abs(n[2]) > 0.2 && Math.abs(x) < w * 0.9)) return end
  }
  if (Math.abs(x) > w * 0.8 && y < belt - 0.015) return x > 0 ? 'right' : 'left'
  return slope
}

function glassSide(s: Spec): P2[] {
  const [a, , , d] = s.cabin
  const low = (z: number) => s.belt(z)[0] + 0.03
  const high = (z: number) => s.top(z)[0] - s.crown - 0.045
  const up: P2[] = [],
    down: P2[] = []
  for (let i = 0; i <= 60; i++) {
    const z = lerp(a, Math.min(d, s.glassEnd), i / 60)
    if (high(z) > low(z) + 0.02) (up.push([z, high(z)]), down.push([z, low(z)]))
  }
  return [...up, ...down.reverse()]
}

function paintCar(s: Spec) {
  const W = Math.max(...[-1, 0, 1].map((z) => s.half(z)[0])) + 0.03
  const { sheet, add } = blueprint(s.L + 0.1, s.H + 0.03, W, 1024, 0.5, 0.04)
  const E = s.L / 2
  const seam = (p: Pen, pts: P2[], w = 0.011) => {
    p.path(pts, { c: '#0b0c0d', w, a: 0.85, open: true })
    p.path(pts, { d: [0.38, 0.9, 1], w: w * 1.3, open: true })
  }
  const windscreen = (p: Pen, uv: (z: number, x: number) => P2, ends: [number, number], back: boolean) => {
    const edge = (z: number, pad: number) => {
      const h = s.top(z)[0] - s.belt(z)[0]
      return s.half(z)[0] * 0.9 - Math.max(0, h - s.crown) * s.lean - pad
    }
    const [z0, z1] = ends
    const outline = (pad: number, q: number): P2[] => {
      const a = lerp(z0, z1, q),
        b = lerp(z1, z0, q)
      return [uv(a, -edge(a, pad)), uv(b, -edge(b, pad)), uv(b, edge(b, pad)), uv(a, edge(a, pad))]
    }
    p.path(outline(-0.004, 0), { c: '#a9b0b4', d: [0.62, 0.6, 0] })
    p.path(outline(0.016, 0.012), { c: '#0b0c0d', d: [0.45, 0.8, 0] })
    p.path(outline(0.055, 0.06), { c: back ? '#10171c' : '#131c23', d: GLASS })
    // The upper half of a raked pane shows the sky.
    for (const [from, c] of [
      [0.46, '#34495a'],
      [0.68, '#58758a'],
      [0.84, '#809db0'],
    ] as const) {
      const a = lerp(z0, z1, from),
        b = lerp(z0, z1, 0.94)
      p.path([uv(a, -edge(a, 0.075)), uv(b, -edge(b, 0.075)), uv(b, edge(b, 0.075)), uv(a, edge(a, 0.075))], {
        c,
        d: GLASS,
      })
    }
    if (!back) {
      // Dashboard and seat tops as faint shapes behind the glass.
      const a = lerp(z0, z1, 0.09),
        b = lerp(z0, z1, 0.24)
      p.path([uv(a, -edge(a, 0.09)), uv(b, -edge(b, 0.12)), uv(b, edge(b, 0.12)), uv(a, edge(a, 0.09))], {
        c: '#0b0d0e',
        d: GLASS,
      })
      for (const q of [-1, 1]) {
        const m = lerp(z0, z1, 0.66),
          n = lerp(z0, z1, 0.86)
        p.path([uv(m, q * 0.2), uv(n, q * 0.26), uv(n, q * 0.48), uv(m, q * 0.54)], { c: '#0d1011', d: GLASS })
      }
    } else
      for (let i = 1; i < 7; i++)
        p.path(
          [
            uv(lerp(z0, z1, i / 7), -edge(lerp(z0, z1, i / 7), 0.1)),
            uv(lerp(z0, z1, i / 7), edge(lerp(z0, z1, i / 7), 0.1)),
          ],
          { c: '#2c2a22', w: 0.006, open: true, a: 0.8 },
        )
  }
  add('left', (p) => {
    p.rect(-9, -1, 9, 5, { c: '#fff', d: PAINT })
    if (s.cladding) {
      p.rect(-9, 0, 9, s.sill + 0.12, { c: '#1f2122', d: TRIM })
      for (const w of s.wheels) p.disc(w, s.R, s.R + 0.13, { c: '#1f2122', d: TRIM })
    } else p.rect(-9, 0, 9, s.sill + 0.09, { c: '#181a1b', d: [0.5, 0.75, 0] })
    // Dark inner lip of the arches, with the panel pressed up around it.
    for (const w of s.wheels) {
      p.disc(w, s.R, s.R + 0.125, { c: '#000', a: 0.14, d: [0.66, 0.62, 1] })
      p.disc(w, s.R, s.R + 0.09, { c: '#08090a', d: [0.4, 1, 0] })
    }
    const dlo = glassSide(s)
    const up = dlo.slice(0, dlo.length / 2),
      down = dlo.slice(dlo.length / 2).reverse()
    /** The glass between two shares of its height. */
    const band = (q: number): P2[] => [
      ...up,
      ...down.map(([z, y], i): P2 => [z, lerp(y, up[i][1], q)]).reverse(),
    ]
    p.path(dlo, { c: '#0a0b0c', d: [0.55, 0.7, 0], w: 0.07 })
    p.path(dlo, { c: '#10171d', d: GLASS })
    p.path(band(0.5), { c: '#2c4150', d: GLASS })
    p.path(band(0.76), { c: '#4f6c80', d: GLASS })
    const [from, to] = [up[0][0], up[up.length - 1][0] - 0.5]
    for (const q of [0.3, 0.8]) {
      const z = lerp(from, to, q)
      const at = (dz: number, share: number): P2 => {
        const low = s.belt(z + dz)[0] + 0.03,
          high = s.top(z + dz)[0] - s.crown - 0.045
        return [z + dz, lerp(low, Math.max(low, high), share)]
      }
      p.path([at(0, 0), at(0.13, 0), at(0.47, 1), at(0.34, 1)], { c: '#9db8c9', a: 0.3 })
    }
    // Bright mouldings under and over the side glass.
    p.path(down, { c: '#d5dadd', w: 0.026, open: true, d: [0.75, 0.6, 0] })
    p.path(up, { c: '#8f979c', w: 0.014, open: true, d: [0.65, 0.6, 0] })
    const clipSeat = (z: number) => {
      const y = s.belt(z)[0]
      p.rect(z - 0.09, y + 0.05, z + 0.11, y + 0.24, { c: '#0c0f10', d: GLASS }, 0.05)
      p.rect(z - 0.05, y + 0.25, z + 0.08, y + 0.37, { c: '#0d1011', d: GLASS }, 0.04)
    }
    for (let i = 0; i < s.pillars.length; i++) {
      const z = s.pillars[i]
      if (z + 0.4 < s.glassEnd || i === 0) clipSeat(z - 0.12)
      p.path(
        [
          [z - 0.05, s.belt(z)[0]],
          [z + 0.0, s.top(z)[0] - s.crown - 0.03],
        ],
        { c: '#0a0b0b', d: [0.55, 0.45, 0], w: 0.068, open: true },
      )
    }
    const y0 = s.sill + 0.1
    for (let i = 0; i < s.doors.length - 1; i++) {
      const [a, b] = [s.doors[i], s.doors[i + 1]]
      const hb = (z: number) => s.belt(z)[0] + 0.02
      const under = (z: number) => Math.max(y0, arch(s, z) + 0.06)
      const curve: P2[] = Array.from({ length: 14 }, (_, q) => {
        const z = lerp(a, b, q / 13)
        return [z, under(z)]
      })
      seam(p, [[a, hb(a)], ...curve, [b, hb(b)]])
      const hy = lerp(s.sill, s.belt(b)[0], 0.82)
      p.rect(b - 0.27, hy - 0.024, b - 0.07, hy + 0.022, { c: '#101112', d: [0.25, 1, 0.3], a: 0.85 }, 0.02)
      p.rect(b - 0.265, hy - 0.005, b - 0.075, hy + 0.024, { c: '#e6e6e6', d: [0.85, 0.7, 1] }, 0.014)
    }
    // The shoulder line: a ridge that catches the light, with its own shade below.
    const shoulder = (drop: number): P2[] =>
      Array.from({ length: 12 }, (_, i) => {
        const z = lerp(-E + 0.4, E - 0.3, i / 11)
        return [z, lerp(s.sill, s.belt(z)[0], 0.71) - drop]
      })
    p.path(shoulder(0), { c: '#fff', w: 0.02, a: 0.5, open: true, d: [0.72, 0.62, 1] })
    p.path(shoulder(0.04), { c: '#000', w: 0.045, a: 0.24, open: true, d: [0.42, 0.62, 1] })
    if (!s.bed)
      seam(
        p,
        [
          [s.wheels[1] - 0.02, s.R + s.R + 0.17],
          [s.wheels[1] + 0.16, s.R * 2 + 0.17],
          [s.wheels[1] + 0.16, s.R * 2 + 0.03 + 0.28],
          [s.wheels[1] - 0.02, s.R * 2 + 0.31],
          [s.wheels[1] - 0.02, s.R * 2 + 0.17],
        ],
        0.008,
      )
    if (s.H > 2) {
      // Pressed panels, sliding-door rail and rubbing strip on the load bay.
      for (const [a, b] of [
        [-0.5, 0.62],
        [0.74, 2.5],
      ]) {
        p.rect(a, 1.36, b, 1.98, { c: '#000', a: 0.09, d: [0.4, 0.62, 1] }, 0.08)
        p.rect(a, 1.36, b, 1.98, { c: '#000', a: 0.3, w: 0.012 }, 0.08)
      }
      seam(p, [
        [-0.56, 0.42],
        [-0.56, 2.08],
        [0.68, 2.08],
        [0.68, 0.42],
      ])
      p.path(
        [
          [0.68, 1.24],
          [2.3, 1.24],
        ],
        { c: '#0b0c0d', w: 0.035, open: true, d: [0.2, 1, 0] },
      )
      p.rect(-2.0, 0.62, 2.62, 0.72, { c: '#2a2c2d', d: TRIM }, 0.02)
      p.rect(0.46, 1.1, 0.62, 1.15, { c: '#131415', d: [0.8, 1, 0] })
      for (let i = 0; i < 26; i++) {
        const z = lerp(-1.4, 2.6, p.rand())
        p.streak([z, 2.05], [z, 1.7 - p.rand() * 0.9], 0.02, '#5d5140', 0.22)
      }
    }
    // Bumper joints and wrapped lamps.
    for (const [z, y, wheel] of [
      [-E + 0.34, s.lampY[0] - 0.04, s.wheels[0] - s.R - 0.02],
      [E - 0.34, s.tailY[0] - 0.05, s.wheels[1] + s.R + 0.02],
    ])
      seam(
        p,
        [
          [z, y],
          [wheel, s.R + 0.22],
        ],
        0.007,
      )
    p.path(
      [
        [-E - 0.1, s.lampY[0]],
        [-E - 0.1, s.lampY[1]],
        [-E + 0.5, s.lampY[1] + 0.015],
        [-E + 0.3, s.lampY[0]],
      ],
      { c: '#c9ced1', d: [0.45, 0.16, 0], e: '#c2c6c4' },
    )
    p.path(
      [
        [-E + 0.5, s.lampY[1] + 0.015],
        [-E + 0.3, s.lampY[0]],
        [-E - 0.1, s.lampY[0]],
      ],
      { c: '#15181a', w: 0.014, open: true },
    )
    if (s.wrap !== false)
      p.path(
        [
          [E + 0.1, s.tailY[0]],
          [E + 0.1, s.tailY[1]],
          [E - 0.24, s.tailY[1]],
          [E - 0.18, s.tailY[0]],
        ],
        { c: '#7a0f0d', d: [0.45, 0.3, 0], e: '#5a0705' },
      )
    p.rect(-E - 0.1, s.sill + 0.34, -E + 0.02, s.sill + 0.4, { c: '#d26a1a', d: [0.5, 0.4, 0] })
    // Road film, denser behind the wheels.
    p.shade(
      -9,
      s.sill + 0.42,
      9,
      0,
      [
        [0, 'rgba(74,62,48,0)'],
        [1, 'rgba(58,48,37,.36)'],
      ],
      'v',
    )
    for (const w of s.wheels)
      p.blotch(12, w + s.R * 0.8, 0.2, w + s.R + 0.5, 0.62, [0.08, 0.3], ['#5a4c3c', '#4a3c2e'], 0.13)
  })
  add('top', (p) => {
    p.rect(-9, -2, 9, 2, { c: '#fff', d: PAINT })
    const [a, b, c, d] = s.cabin
    windscreen(p, (z, x) => [z, x], [a, b], false)
    windscreen(p, (z, x) => [z, x], [d, c], true)
    // Bonnet shut lines, wiper trough, boot line, roof joints.
    const h = s.half(a)[0]
    seam(p, [
      [a - 0.02, h * 0.9],
      [-E + 0.3, h * 0.84],
      [-E + 0.16, 0],
    ])
    p.path(
      [
        [a - 0.03, 0],
        [a - 0.03, h * 0.86],
      ],
      { c: '#0d0e0f', w: 0.075, open: true, d: [0.2, 1, 0] },
    )
    p.path(
      [
        [a + 0.01, 0.06],
        [a + 0.09, 0.55],
      ],
      { c: '#08090a', w: 0.018, open: true, d: [0.8, 1, 0] },
    )
    p.path(
      [
        [-E + 0.3, h * 0.5],
        [a - 0.1, h * 0.62],
      ],
      { c: '#000', w: 0.03, a: 0.12, open: true, d: [0.62, 0.62, 1] },
    )
    if (!s.bed && d < E - 0.12)
      seam(p, [
        [d + 0.06, 0],
        [d + 0.06, h * 0.75],
        [E - 0.03, h * 0.8],
      ])
    const xr = s.half(0)[0] * 0.9 - (s.top((b + c) / 2)[0] - s.belt((b + c) / 2)[0] - s.crown) * s.lean
    p.path(
      [
        [b, xr - 0.04],
        [c, xr - 0.04],
      ],
      { c: '#111', w: 0.014, open: true, d: [0.2, 1, 0.3] },
    )
    // Creases along the bonnet.
    p.path(
      [
        [-E + 0.26, h * 0.56],
        [a - 0.08, h * 0.68],
      ],
      { c: '#fff', w: 0.022, a: 0.45, open: true, d: [0.75, 0.62, 1] },
    )
    if (s.roof === 'black') p.rect(b + 0.03, -1, c - 0.03, xr - 0.06, { c: '#0f1113', d: [0.5, 0.6, 0] }, 0.08)
    if (s.roof === 'sunroof' || s.roof === 'glass') {
      const [z0, z1] = [b + 0.14, b + (s.roof === 'glass' ? 1.35 : 0.72)]
      p.rect(z0 - 0.03, -1, z1 + 0.03, xr - 0.14, { c: '#07090a', d: [0.4, 0.8, 0] }, 0.07)
      p.rect(z0, -1, z1, xr - 0.17, { c: '#132029', d: GLASS }, 0.05)
      p.rect(z0 + (z1 - z0) * 0.55, -1, z1 - 0.05, xr - 0.21, { c: '#4c6678', d: GLASS }, 0.04)
    }
    if (s.roof === 'ribbed') {
      for (const x of [0.16, 0.42, 0.66])
        p.path(
          [
            [b + 0.12, x],
            [c - 0.12, x],
          ],
          { c: '#000', a: 0.22, w: 0.05, open: true, d: [0.85, 0.62, 1] },
        )
      // Extractor fan and a hatch.
      p.rect(b + 0.45, -1, b + 1.0, 0.27, { c: '#9a9f9f', d: [0.8, 0.8, 0] }, 0.08)
      p.disc(b + 0.72, 0, 0.17, { c: '#2a2e30', d: [0.3, 0.8, 0] })
      p.rect(c - 1.05, -1, c - 0.45, 0.3, { c: '#40474b', d: [0.75, 0.7, 0] }, 0.06)
    }
    if (s.bed) {
      p.rect(s.bed[0], -1, s.bed[1], 2, { c: '#2a2b2b', d: TRIM })
      for (let i = 0; i < 8; i++)
        p.path(
          [
            [s.bed[0], i * 0.1 + 0.05],
            [s.bed[1], i * 0.1 + 0.05],
          ],
          { c: '#1a1b1b', w: 0.03, open: true, d: [0.8, 1, 0] },
        )
      p.blotch(40, s.bed[0], 0, s.bed[1], 0.85, [0.05, 0.25], ['#6b5d49', '#4a3b2a', '#777'], 0.35)
      p.rect(s.bed[0] - 0.01, s.half(0)[0] * 0.84, s.bed[1], 2, { c: '#1a1c1c', d: TRIM })
    }
    p.blotch(24, -E, 0, E, 0.9, [0.1, 0.4], ['#4c4439', '#ffffff'], 0.08)
  })
  const ends = (front: boolean) => (p: Pen) => {
    p.rect(-3, -1, 3, 5, { c: '#fff', d: PAINT })
    p.rect(-3, 0, 3, s.sill + 0.13, { c: '#17191a', d: TRIM })
    const [a, b, c, d] = s.cabin
    windscreen(p, (z, x) => [x, s.top(z)[0]], front ? [a, b] : [d, c], !front)
    ;(front ? s.face : s.tail)(p, s)
    p.shade(
      -3,
      0.6,
      3,
      0.05,
      [
        [0, 'rgba(70,58,44,0)'],
        [1, 'rgba(58,48,37,.36)'],
      ],
      'v',
    )
  }
  add('front', ends(true))
  add('rear', ends(false))
  return { sheet, add }
}

const plateArt = (p: Pen, x: number, y: number, seed: number) => {
  const r = random(seed)
  p.rect(x - 0.27, y - 0.062, x + 0.27, y + 0.062, { c: '#121314', d: [0.4, 1, 0] }, 0.01)
  p.rect(x - 0.255, y - 0.05, x + 0.255, y + 0.05, { c: '#d8d8d0', d: [0.7, 0.7, 0] }, 0.012)
  p.text(
    `${String.fromCharCode(65 + r() * 24)}${String.fromCharCode(65 + r() * 24)} ${100 + Math.floor(r() * 899)}`,
    x,
    y,
    0.085,
    '#1b1c1e',
  )
}
type FaceStyle = {
  grille: [number, number, number]
  mesh: 'bars' | 'comb' | 'slats'
  lamp: [number, number]
  drl: boolean
  low: [number, number, number]
  seed: number
}
const face = (f: FaceStyle) => (p: Pen, s: Spec) => {
  const W = s.half(-s.L / 2 + 0.2)[0]
  const [y0, y1] = s.lampY
  const [gx, g0, g1] = f.grille
  p.path(
    [
      [-gx, g1],
      [gx, g1],
      [gx * 0.86, g0],
      [-gx * 0.86, g0],
    ],
    { c: '#0b0c0d', d: [0.2, 1, 0] },
  )
  p.path(
    [
      [-gx, g1],
      [gx, g1],
      [gx * 0.86, g0],
      [-gx * 0.86, g0],
    ],
    { c: '#cdd2d4', d: [0.85, 0.6, 0], w: 0.034 },
  )
  if (f.mesh === 'comb')
    for (let i = -14; i <= 14; i++)
      if (Math.abs(i * 0.05) < gx * 0.84)
        p.path(
          [
            [i * 0.05, g0 + 0.02],
            [i * 0.05, g1 - 0.02],
          ],
          { c: '#26292a', w: 0.01, open: true, d: [0.7, 0.8, 0] },
        )
  const n = f.mesh === 'bars' ? 3 : 6
  for (let i = 1; i < n; i++) {
    const y = lerp(g0, g1, i / n),
      x = gx * lerp(0.86, 1, i / n) - 0.02
    p.path(
      [
        [-x, y],
        [x, y],
      ],
      {
        c: f.mesh === 'bars' ? '#7f8385' : '#2c2f30',
        w: f.mesh === 'bars' ? 0.024 : 0.013,
        open: true,
        d: [0.75, 0.6, 0],
      },
    )
  }
  p.disc(0, lerp(g0, g1, 0.6), 0.05, { c: '#c4c7c8', d: [1, 0.4, 0] })
  p.disc(0, lerp(g0, g1, 0.6), 0.034, { c: '#33383b', d: [0.8, 0.5, 0] })
  const [lx, ld] = f.lamp
  for (const q of [-1, 1]) {
    const shape: P2[] = [
      [q * lx, y0 + ld],
      [q * (lx + 0.03), y1 - 0.02],
      [q * W * 1.05, y1 + 0.03],
      [q * W * 1.05, y0],
    ]
    p.path(shape, { c: '#c2cbd0', d: [0.7, 0.6, 0], w: 0.042 })
    p.path(shape, { c: '#3b444a', d: [0.4, 0.14, 0], e: '#1a1c1c' })
    p.path(shape, { c: '#0c0d0e', w: 0.016 })
    for (const [m, r] of [
      [0.3, 0.045],
      [0.62, 0.04],
    ]) {
      const x = q * lerp(lx, W, m),
        y = lerp(y0, y1, 0.5)
      p.disc(x, y, r * 1.35, { c: '#1a1d1f', d: [0.3, 0.2, 0] })
      p.disc(x, y, r, { c: '#e8eef0', d: [0.6, 0.12, 0], e: '#ffffff' })
    }
    if (f.drl)
      p.path(
        [
          [q * (lx + 0.02), y0 + ld + 0.012],
          [q * W, y0 + 0.018],
        ],
        { c: '#f0f3f3', w: 0.018, open: true, e: '#e8f0ff' },
      )
    p.disc(q * (W - 0.24), f.low[1] + 0.02, 0.045, { c: '#a9afb2', d: [0.4, 0.15, 0] })
  }
  const [bx, b0, b1] = f.low
  p.path(
    [
      [-bx, b1],
      [bx, b1],
      [bx * 0.9, b0],
      [-bx * 0.9, b0],
    ],
    { c: '#0c0d0e', d: [0.15, 1, 0] },
  )
  for (let i = 1; i < 4; i++)
    p.path(
      [
        [-bx * 0.95, lerp(b0, b1, i / 4)],
        [bx * 0.95, lerp(b0, b1, i / 4)],
      ],
      { c: '#25282a', w: 0.012, open: true, d: [0.7, 1, 0] },
    )
  plateArt(p, 0, (g0 + b1) / 2 + 0.005, f.seed)
  p.path(
    [
      [-W, s.sill + 0.1],
      [W, s.sill + 0.1],
    ],
    { c: '#131415', w: 0.025, open: true, d: [0.3, 1, 0] },
  )
}
type TailStyle = { in: number; bar: boolean; hatch: number; seed: number; low: number }
const rearEnd = (f: TailStyle) => (p: Pen, s: Spec) => {
  const W = s.half(s.L / 2 - 0.1)[0]
  const [y0, y1] = s.tailY
  p.path(
    [
      [-W * 0.92, y0 - 0.03],
      [W * 0.92, y0 - 0.03],
    ],
    { c: '#0b0c0d', w: 0.013, a: 0.85, open: true, d: [0.15, 1, 0.5] },
  )
  for (const q of [-1, 1]) {
    p.rect(q * f.in, y0, q * W * 1.05, y1, { c: '#111314', d: [0.4, 0.4, 0], w: 0.035 }, 0.02)
    p.rect(q * f.in, y0, q * W * 1.05, y1, { c: '#86100d', d: [0.45, 0.28, 0], e: '#6a0a06' }, 0.02)
    p.rect(q * (f.in + 0.03), lerp(y0, y1, 0.3), q * W, lerp(y0, y1, 0.48), { c: '#d9dcdc', d: [0.5, 0.2, 0] })
    p.rect(
      q * (f.in + 0.03),
      lerp(y0, y1, 0.62),
      q * W,
      lerp(y0, y1, 0.86),
      { c: '#a4120e', d: [0.6, 0.2, 0], e: '#5a0705' },
      0.01,
    )
    p.path(
      [
        [q * f.in, y0 - 0.02],
        [q * f.in * 1.0, f.hatch],
      ],
      { c: '#0b0c0d', w: 0.012, a: 0.8, open: true, d: [0.15, 1, 0.5] },
    )
    p.rect(q * (W - 0.32), s.sill + 0.2, q * (W - 0.12), s.sill + 0.24, { c: '#8c0f0c', d: [0.5, 0.3, 0] })
  }
  if (f.bar)
    p.rect(-f.in, lerp(y0, y1, 0.66), f.in, lerp(y0, y1, 0.8), {
      c: '#8b100c',
      d: [0.6, 0.25, 0],
      e: '#7a0a06',
    })
  p.path(
    [
      [-f.in, f.hatch],
      [f.in, f.hatch],
    ],
    { c: '#0b0c0d', w: 0.012, a: 0.8, open: true, d: [0.15, 1, 0.5] },
  )
  // Plate in a dark recess under a bright strip, black valance below.
  p.rect(-0.36, f.low - 0.1, 0.36, f.low + 0.1, { c: '#000', a: 0.28, d: [0.3, 0.8, 1] }, 0.03)
  p.rect(-0.32, f.low + 0.105, 0.32, f.low + 0.135, { c: '#d2d7da', d: [0.85, 0.6, 0] }, 0.012)
  plateArt(p, 0, f.low, f.seed)
  p.rect(-W * 0.8, s.sill, W * 0.8, s.sill + 0.19, { c: '#121314', d: TRIM }, 0.04)
  // A wiper parked on the rear window of the tall backs.
  if (s.tailY[0] > 0.73)
    p.path(
      [
        [-0.04, s.top(s.cabin[3])[0] + 0.07],
        [0.3, s.top(s.cabin[3])[0] + 0.12],
      ],
      { c: '#050606', w: 0.028, open: true, d: [0.8, 1, 0] },
    )
}

const curve = (rows: number[][]) => table(rows)
const cars: Record<string, () => Spec> = {
  sedan: () => ({
    L: 4.66,
    H: 1.45,
    sill: 0.2,
    wheels: [-1.42, 1.4],
    R: 0.325,
    tyre: 0.215,
    track: 0.785,
    lean: 0.36,
    crown: 0.055,
    rim: 0.225,
    half: curve([
      [-2.33, 0.76],
      [-2.1, 0.85],
      [-1.6, 0.9],
      [0.8, 0.905],
      [1.6, 0.885],
      [2.15, 0.82],
      [2.33, 0.75],
    ]),
    top: curve([
      [-2.33, 0.6],
      [-2.3, 0.68],
      [-2.2, 0.75],
      [-1.9, 0.82],
      [-1.1, 0.935],
      [-0.98, 0.97],
      [-0.2, 1.36],
      [0.1, 1.43],
      [0.6, 1.435],
      [1.02, 1.37],
      [1.68, 1.045],
      [1.95, 1.025],
      [2.25, 1.0],
      [2.31, 0.94],
      [2.33, 0.86],
    ]),
    belt: curve([
      [-2.33, 0.54],
      [-2.2, 0.64],
      [-1.9, 0.74],
      [-1.1, 0.86],
      [0.5, 0.91],
      [1.7, 0.95],
      [2.33, 0.86],
    ]),
    cabin: [-1.0, -0.12, 0.98, 1.68],
    pillars: [0.2, 1.1],
    doors: [-0.98, 0.2, 1.12],
    glassEnd: 1.48,
    lampY: [0.6, 0.72],
    tailY: [0.72, 0.89],
    head: 0.46,
    lamp: [0.39, 0.72],
    roof: 'sunroof',
    face: face({
      grille: [0.42, 0.5, 0.7],
      mesh: 'slats',
      lamp: [0.46, 0.02],
      drl: true,
      low: [0.62, 0.27, 0.38],
      seed: 11,
    }),
    tail: rearEnd({ in: 0.36, bar: true, hatch: 0.98, seed: 11, low: 0.58 }),
  }),
  hatch: () => ({
    L: 4.08,
    H: 1.5,
    sill: 0.2,
    wheels: [-1.24, 1.28],
    R: 0.315,
    tyre: 0.2,
    track: 0.76,
    lean: 0.34,
    crown: 0.055,
    rim: 0.215,
    half: curve([
      [-2.04, 0.74],
      [-1.8, 0.83],
      [-1.3, 0.875],
      [0.8, 0.88],
      [1.5, 0.865],
      [1.9, 0.82],
      [2.04, 0.77],
    ]),
    top: curve([
      [-2.04, 0.62],
      [-2.0, 0.71],
      [-1.88, 0.8],
      [-1.6, 0.87],
      [-1.1, 0.95],
      [-0.95, 0.99],
      [-0.2, 1.38],
      [0.1, 1.47],
      [0.7, 1.485],
      [1.4, 1.42],
      [1.62, 1.35],
      [1.93, 0.98],
      [2.0, 0.93],
      [2.04, 0.8],
    ]),
    belt: curve([
      [-2.04, 0.56],
      [-1.9, 0.7],
      [-1.5, 0.8],
      [-0.9, 0.88],
      [0.6, 0.93],
      [1.5, 0.98],
      [1.9, 0.94],
      [2.04, 0.78],
    ]),
    cabin: [-0.98, -0.1, 1.5, 1.92],
    pillars: [0.24, 1.12],
    doors: [-0.9, 0.24, 1.06],
    glassEnd: 1.55,
    lampY: [0.62, 0.78],
    tailY: [0.74, 0.96],
    head: 0.42,
    lamp: [0.55, 0.74],
    roof: 'black',
    face: face({
      grille: [0.36, 0.56, 0.66],
      mesh: 'bars',
      lamp: [0.42, 0.03],
      drl: false,
      low: [0.56, 0.26, 0.42],
      seed: 22,
    }),
    tail: rearEnd({ in: 0.52, bar: false, hatch: 0.5, seed: 22, low: 0.64 }),
  }),
  suv: () => ({
    L: 4.52,
    H: 1.69,
    sill: 0.27,
    wheels: [-1.35, 1.35],
    R: 0.365,
    tyre: 0.235,
    track: 0.8,
    lean: 0.27,
    crown: 0.06,
    rim: 0.245,
    cladding: true,
    half: curve([
      [-2.26, 0.8],
      [-2.05, 0.88],
      [-1.5, 0.925],
      [0.8, 0.93],
      [1.7, 0.92],
      [2.1, 0.87],
      [2.26, 0.82],
    ]),
    top: curve([
      [-2.26, 0.72],
      [-2.23, 0.86],
      [-2.12, 0.97],
      [-1.8, 1.02],
      [-1.15, 1.07],
      [-1.0, 1.11],
      [-0.35, 1.53],
      [-0.05, 1.63],
      [0.6, 1.665],
      [1.6, 1.61],
      [1.85, 1.55],
      [2.14, 1.08],
      [2.21, 1.02],
      [2.26, 0.84],
    ]),
    belt: curve([
      [-2.26, 0.66],
      [-2.15, 0.84],
      [-1.8, 0.93],
      [-1, 1.0],
      [0.6, 1.04],
      [1.7, 1.08],
      [2.12, 1.03],
      [2.26, 0.82],
    ]),
    cabin: [-1.03, -0.25, 1.75, 2.13],
    pillars: [0.18, 1.12],
    doors: [-0.95, 0.18, 1.1],
    glassEnd: 1.78,
    lampY: [0.76, 0.88],
    tailY: [0.82, 1.04],
    head: 0.5,
    lamp: [0.53, 0.77],
    roof: 'glass',
    face: face({
      grille: [0.44, 0.6, 0.86],
      mesh: 'comb',
      lamp: [0.5, 0.02],
      drl: true,
      low: [0.6, 0.33, 0.44],
      seed: 33,
    }),
    tail: rearEnd({ in: 0.5, bar: true, hatch: 0.56, seed: 33, low: 0.72 }),
  }),
  van: () => ({
    L: 5.42,
    H: 2.32,
    sill: 0.25,
    wheels: [-1.68, 1.55],
    R: 0.345,
    tyre: 0.22,
    track: 0.84,
    lean: 0.1,
    crown: 0.09,
    rim: 0.225,
    half: curve([
      [-2.71, 0.82],
      [-2.5, 0.9],
      [-2.0, 0.965],
      [0, 0.985],
      [2.5, 0.98],
      [2.71, 0.965],
    ]),
    top: curve([
      [-2.71, 0.74],
      [-2.68, 0.9],
      [-2.57, 1.02],
      [-2.3, 1.1],
      [-1.95, 1.2],
      [-1.85, 1.25],
      [-1.12, 2.02],
      [-0.85, 2.2],
      [-0.2, 2.27],
      [2.4, 2.26],
      [2.66, 2.18],
      [2.71, 2.06],
    ]),
    belt: curve([
      [-2.71, 0.66],
      [-2.5, 0.94],
      [-2.1, 1.08],
      [-1.6, 1.16],
      [-0.5, 1.2],
      [2.71, 1.2],
    ]),
    cabin: [-1.92, -1.02, 2.69, 2.7],
    pillars: [],
    doors: [-1.75, -0.62],
    glassEnd: -0.72,
    lampY: [0.76, 0.96],
    tailY: [0.95, 1.45],
    head: 0.56,
    lamp: [0.755, 0.845],
    wrap: false,
    roof: 'ribbed',
    face: face({
      grille: [0.5, 0.72, 0.9],
      mesh: 'slats',
      lamp: [0.56, 0.05],
      drl: false,
      low: [0.7, 0.32, 0.5],
      seed: 44,
    }),
    tail: (p, s) => {
      p.path(
        [
          [0, 0.45],
          [0, 2.2],
        ],
        { c: '#0b0c0d', w: 0.018, open: true, d: [0.1, 1, 0.4] },
      )
      p.rect(-0.735, 0.45, 0.735, 2.14, { c: '#0b0c0d', w: 0.014, d: [0.15, 1, 0.4] }, 0.05)
      for (const q of [-1, 1]) {
        p.rect(q * 0.1, 1.4, q * 0.68, 1.95, { c: '#0a0d0f', d: GLASS }, 0.05)
        p.rect(q * 0.1, 1.4, q * 0.68, 1.95, { c: '#0b0b0b', d: [0.6, 1, 0], w: 0.03 }, 0.05)
        // Tall lamps on the corner posts, outside the doors.
        p.rect(
          q * 0.748,
          s.tailY[0],
          q * 0.852,
          s.tailY[1],
          { c: '#8b0f0c', d: [0.55, 0.25, 0], e: '#5a0705' },
          0.02,
        )
        p.rect(q * 0.755, 1.165, q * 0.845, 1.205, { c: '#d8882a', d: [0.55, 0.25, 0] })
        for (const y of [0.7, 1.9]) p.rect(q * 0.66, y, q * 0.735, y + 0.05, { c: '#222', d: [0.9, 1, 0] })
        p.rect(q * 0.04, 1.12, q * 0.2, 1.17, { c: '#141516', d: [0.8, 1, 0] })
      }
      plateArt(p, 0.42, 0.78, 44)
      p.rect(-0.95, 0.27, 0.95, 0.43, { c: '#17191a', d: TRIM }, 0.03)
    },
  }),
  pickup: () => ({
    L: 5.28,
    H: 1.82,
    sill: 0.36,
    wheels: [-1.66, 1.5],
    R: 0.395,
    tyre: 0.255,
    track: 0.8,
    lean: 0.27,
    crown: 0.055,
    rim: 0.245,
    cladding: true,
    half: curve([
      [-2.64, 0.82],
      [-2.4, 0.9],
      [-1.9, 0.935],
      [2.4, 0.935],
      [2.64, 0.92],
    ]),
    top: curve([
      [-2.64, 0.86],
      [-2.61, 0.98],
      [-2.5, 1.07],
      [-2.1, 1.12],
      [-1.35, 1.16],
      [-1.2, 1.2],
      [-0.55, 1.67],
      [-0.3, 1.76],
      [0.3, 1.78],
      [0.62, 1.74],
      [0.7, 1.7],
      [0.82, 1.2],
      [2.64, 1.16],
    ]),
    belt: curve([
      [-2.64, 0.8],
      [-2.5, 0.96],
      [-2.1, 1.04],
      [-1.2, 1.09],
      [0.6, 1.12],
      [0.9, 1.14],
      [2.64, 1.14],
    ]),
    cabin: [-1.22, -0.45, 0.68, 0.82],
    pillars: [-0.12],
    doors: [-1.12, -0.1, 0.66],
    glassEnd: 0.6,
    bed: [0.9, 2.58, 0.74],
    lampY: [0.84, 0.99],
    tailY: [0.72, 1.04],
    head: 0.55,
    lamp: [0.795, 0.87],
    wrap: false,
    face: face({
      grille: [0.5, 0.7, 0.98],
      mesh: 'bars',
      lamp: [0.55, 0.0],
      drl: false,
      low: [0.62, 0.43, 0.54],
      seed: 55,
    }),
    tail: (p, s) => {
      p.rect(-0.78, 0.66, 0.78, 1.13, { c: '#0b0c0d', w: 0.018, d: [0.1, 1, 0.4] }, 0.02)
      p.rect(-0.55, 0.76, 0.55, 1.02, { c: '#000', a: 0.15, d: [0.4, 0.62, 1] }, 0.04)
      p.rect(-0.12, 0.98, 0.12, 1.05, { c: '#111', d: [0.8, 1, 0] }, 0.02)
      for (const q of [-1, 1])
        p.rect(
          q * 0.788,
          s.tailY[0],
          q * 0.878,
          s.tailY[1],
          { c: '#8b0f0c', d: [0.55, 0.25, 0], e: '#5a0705' },
          0.02,
        )
      p.rect(-0.9, 0.44, 0.9, 0.62, { c: '#8f9395', d: [0.9, 0.45, 0] }, 0.03)
      plateArt(p, 0, 0.53, 55)
    },
  }),
}

/** Lamps, rolling, and braking pitch are all driven here. */
export const roll =
  (radius: number, list: number[], parts: Part[] = [], front = 2) =>
  (rig: Rig, dt: number, s: State) => {
    // Throttle 1 means 25 m/s for road vehicles.
    rig.clock[0] = (rig.clock[0] + (dt * s.throttle * 25) / radius) % 6.2831853
    // `roll` is the steering angle, right positive. Spin and steering together are one turn about a tilted axle.
    const steer = Math.max(-0.5, Math.min(0.5, s.roll ?? 0)) / 2,
      spin = -rig.clock[0] / 2
    const x = Math.cos(steer) * Math.sin(spin),
      y = -Math.sin(steer) * Math.cos(spin),
      z = Math.sin(steer) * Math.sin(spin)
    const size = Math.hypot(x, y, z)
    list.forEach((id, i) => {
      const axis = parts[id - 1]?.axis
      if (!axis || i >= front) return rig.turn(id, -rig.clock[0])
      // The rig reads the axis right after this, so copies may share it.
      if (size > 1e-6) ((axis[0] = x / size), (axis[1] = y / size), (axis[2] = z / size))
      rig.turn(id, 2 * Math.atan2(size, Math.cos(steer) * Math.cos(spin)))
    })
  }

const AMBER = '#d99a45',
  RED = '#96100c'

/** Lamp lenses laid on the nose and tail: these light up, brake and signal. */
function lamps(k: Kit, s: Spec, nose: ReturnType<typeof endSkin>, rear: ReturnType<typeof endSkin>) {
  const W = s.half(-s.L / 2 + 0.2)[0],
    mid = (s.lampY[0] + s.lampY[1]) / 2
  const [x0, x1] = s.lamp,
    [y0, y1] = s.tailY,
    split = lerp(x0, x1, 0.55)
  for (const q of [-1, 1]) {
    const lay = (g: T.BufferGeometry, look: Look) => k.add(g, look, [0, 0, 0], [0, 0, 0], [q, 1, 1])
    const signal = q > 0 ? 5 : 3
    for (const m of [0.3, 0.62]) {
      const x = lerp(s.head, W, m)
      lay(nose(x - 0.045, x + 0.045, mid - 0.028, mid + 0.028, 1, 1), { c: '#e4ecef', rough: 0.12, lamp: 1 })
    }
    lay(nose(s.head + 0.02, W - 0.1, s.lampY[0] + 0.004, s.lampY[0] + 0.03, 3, 1), {
      c: '#eef2f4',
      rough: 0.2,
      lamp: 1,
    })
    lay(nose(W - 0.075, W - 0.02, s.lampY[0] + 0.045, s.lampY[0] + 0.085, 1, 1), {
      c: AMBER,
      rough: 0.12,
      lamp: signal,
    })
    lay(rear(x0, x1, lerp(y0, y1, 0.52), lerp(y0, y1, 0.9), 3, 2), { c: RED, rough: 0.16, lamp: 2 })
    lay(rear(x0, split, lerp(y0, y1, 0.14), lerp(y0, y1, 0.42), 2, 1), { c: '#8a0e0a', rough: 0.2, lamp: 2 })
    lay(rear(split, x1, lerp(y0, y1, 0.14), lerp(y0, y1, 0.42), 2, 1), { c: AMBER, rough: 0.2, lamp: signal })
  }
}

export function car(kind: string): Style {
  const s = cars[kind]()
  const { sheet, add } = paintCar(s)
  add('wheel', rimArt(kind === 'van' ? 3 : kind === 'sedan' ? 1 : kind === 'hatch' ? 0 : 2))
  const k = new Kit(sheet)
  const paint: Look = { rough: 0.33, metal: 0.26, tint: true, view: views(s), crease: 34 }
  const E = s.L / 2
  const body = shell(s)
  const nose = endSkin(body, -1, E - 0.55),
    rear = endSkin(body, 1, E - 0.55)
  k.add(body, paint)
  lamps(k, s, nose, rear)
  // Dark core seen through the arches and beneath.
  const roof = s.bed ? s.bed[2] - 0.02 : s.belt(0)[0] - 0.14
  const [c0, c1] = [s.wheels[0] - s.R - 0.05, s.wheels[1] + s.R + 0.05]
  k.add(bare(s.track * 2 - s.tyre - 0.06, roof - s.sill + 0.03, c1 - c0), { c: '#0b0b0c', rough: 0.95 }, [
    0,
    (roof + s.sill - 0.03) / 2,
    (c0 + c1) / 2,
  ])
  const parts: Part[] = []
  s.wheels.forEach((z, i) =>
    [-1, 1].forEach((q) => {
      const at: P3 = [q * s.track, s.R, z]
      const n = parts.push({
        at,
        axis: [1, 0, 0],
        ...(i === 0 && q === 1
          ? { shift: [0.12, -0.02, 0.05], bend: [0, 0.5, 0.35] }
          : i === 1 && q === -1
            ? { lose: 0.9 }
            : {}),
      })
      wheel(k, at, s.R, s.tyre, s.rim, n, false, 18)
    }),
  )
  if (s.cladding || kind === 'van')
    for (const w of s.wheels) k.add(flare(s, w), { c: '#141617', rough: 0.72, mirror: true, crease: 50 })
  // Door mirrors.
  const mz = s.cabin[0] + (kind === 'van' ? 0.3 : 0.24),
    my = s.belt(mz)[0]
  const mx = s.half(mz)[0]
  const tall = kind === 'van' || kind === 'pickup' ? 0.24 : 0.14
  const mirrors = {
    part: parts.push({ at: [mx, my, mz], lose: 0.7 }),
    partR: parts.push({ at: [-mx, my, mz], bend: [0.4, 0, 0.9] }),
  }
  k.add(
    box(0.19, tall, 0.12, 0.035),
    { rough: 0.36, metal: 0.18, tint: true, mirror: true, ...mirrors },
    [mx + 0.06, my + tall / 2 + 0.03, mz],
    [0, 0.15, 0],
  )
  k.add(
    bare(0.15, tall - 0.04, 0.01),
    { c: '#4e5a62', rough: 0.05, metal: 0.6, mirror: true, ...mirrors },
    [mx + 0.06, my + tall / 2 + 0.03, mz + 0.062],
    [0, 0.15, 0],
  )
  k.add(rod([mx - 0.1, my + 0.01, mz], [mx + 0.05, my + 0.06, mz], 0.022, 5), {
    c: '#141516',
    rough: 0.7,
    mirror: true,
    ...mirrors,
  })
  // A turn signal on the outer face of each mirror.
  for (const q of [-1, 1])
    k.add(
      bare(0.014, 0.034, 0.1),
      { c: AMBER, rough: 0.2, lamp: q > 0 ? 5 : 3, part: q > 0 ? mirrors.part : mirrors.partR },
      [q * (mx + 0.162), my + tall / 2 + 0.045, mz - 0.012],
      [0, q * 0.15, 0],
    )
  // The brake lamp up by the roof or on the boot lid, dark until the foot goes down.
  if (kind === 'van') k.add(rear(-0.13, 0.13, 2.13, 2.17), { c: '#8a0e0a', rough: 0.2, lamp: 2 })
  else {
    const z = kind === 'sedan' ? E - 0.13 : kind === 'pickup' ? s.cabin[2] + 0.02 : s.cabin[2] + 0.06
    k.add(box(0.24, 0.024, 0.03, 0.006), { c: '#8a0e0a', rough: 0.2, lamp: 2 }, [0, s.top(z)[0] + 0.01, z])
  }
  if (kind === 'pickup')
    // Side steps.
    k.add(box(0.17, 0.045, 1.9, 0.015), { c: '#26292b', rough: 0.55, metal: 0.4, mirror: true }, [
      s.half(0)[0] - 0.04,
      s.sill - 0.035,
      (s.wheels[0] + s.wheels[1]) / 2,
    ])
  // Exhaust, tow points, aerial, roof furniture.
  if (kind !== 'van')
    k.add(
      turned(
        [
          [0, 0.032],
          [0.13, 0.034],
          [0.12, 0.022],
        ],
        8,
      ),
      { c: '#9a9c9d', rough: 0.35, metal: 0.8 },
      [-0.52, s.sill + 0.02, E - 0.13],
    )
  if (kind === 'suv') {
    for (const x of [-0.62, 0.62])
      k.add(
        pipe(
          [
            [x, 1.53, 0],
            [x, 1.61, 0.12],
            [x, 1.62, 1.4],
            [x, 1.52, 1.56],
          ],
          0.017,
          5,
        ),
        { c: '#a9acae', rough: 0.35, metal: 0.7 },
      )
  }
  if (kind === 'sedan' || kind === 'hatch' || kind === 'suv')
    k.add(
      box(0.05, 0.05, 0.14, 0.02),
      { rough: 0.36, metal: 0.18, tint: true },
      [0, s.top(s.cabin[2] - 0.2)[0] + 0.008, s.cabin[2] - 0.2],
      [0.2, 0, 0],
    )
  if (kind === 'pickup') {
    // Roll hoop and load.
    k.add(
      pipe(
        [
          [-0.74, 1.15, 1.0],
          [-0.66, 1.62, 1.02],
          [0.66, 1.62, 1.02],
          [0.74, 1.15, 1.0],
        ],
        0.032,
        7,
      ),
      { c: '#121314', rough: 0.45, metal: 0.4 },
    )
    k.add(bare(0.55, 0.34, 0.42), { c: '#5d4a33', rough: 0.9 }, [-0.35, 0.92, 1.4])
    k.add(box(0.5, 0.26, 0.5, 0.05), { c: '#2d4a3e', rough: 0.8 }, [0.3, 0.88, 1.45], [0, 0.3, 0])
    k.add(
      turned(
        [
          [-0.12, 0.3],
          [-0.1, 0.36],
          [0.1, 0.36],
          [0.12, 0.3],
        ],
        10,
      ),
      { c: '#181818', rough: 0.95 },
      [0.1, 0.87, 2.1],
      [Math.PI / 2, 0, 0],
    )
  }
  if (kind === 'van')
    for (const z of [-0.2, 0.8, 1.8])
      k.add(box(1.5, 0.035, 0.05, 0.01), { c: '#8b8e90', rough: 0.4, metal: 0.7 }, [0, 2.272, z])
  return {
    body: k.build(),
    skin: sheet.textures(),
    half: [s.half(0)[0] + 0.05, s.H / 2, E],
    parts,
    ground: true,
    road: true,
    // Road film is painted on. The shader's own dust would also turn the tyres tan.
    dirt: [0.09, 0, 1.7, 0.95],
    bump: 0.8,
    animate: signals(roll(s.R, [1, 2, 3, 4], parts)),
  }
}
export const paints: Record<string, string[]> = {
  car: ['#b9bcbd', '#1c2126', '#7f1d1a', '#e4e3dd', '#27405e', '#5a5e60', '#6d6a5b', '#0f3b36', '#a9672a'],
  van: ['#e2e1db', '#c9cac6', '#3d5c74', '#d8c7a0', '#6e2a22', '#2c2f31'],
  pickup: ['#c9c4b4', '#5c1e19', '#31424d', '#e0dfd9', '#4b5140', '#1c1e1f'],
  scooter: ['#8e1f1b', '#1e3a52', '#d9d6cc', '#1b1d1e', '#c08a1f'],
  truck: ['#e0ddd2', '#2f5674', '#8b2c22', '#c58a2b', '#4f6b52'],
}

/** Step-through scooter with a simple seated rider. */
export function scooter(): Style {
  const { sheet, add } = blueprint(2, 1.7, 0.5, 512)
  add('wheel', rimArt(0))
  const k = new Kit(sheet)
  const paint: Look = { rough: 0.28, metal: 0.1, tint: true },
    dark: Look = { c: '#151617', rough: 0.75 },
    steel: Look = { c: '#9b9ea0', rough: 0.35, metal: 0.8 }
  const R = 0.235
  const parts: Part[] = [
    { at: [0, R, -0.63], axis: [1, 0, 0], lose: 0.92 },
    { at: [0, R, 0.6], axis: [1, 0, 0] },
    { at: [0, 0.6, 0.1], lose: 0.7 },
  ]
  for (const [i, z] of [-0.63, 0.6].entries()) {
    const at: P3 = [0, R, z]
    k.add(
      turned(
        [
          [-0.055, 0.15],
          [-0.052, R - 0.025],
          [-0.025, R],
          [0.025, R],
          [0.052, R - 0.025],
          [0.055, 0.15],
        ],
        16,
      ),
      { c: '#1a1a1b', rough: 0.93, part: i + 1 },
      at,
      [0, Math.PI / 2, 0],
    )
    for (const q of [0, Math.PI])
      k.add(
        turned(
          [
            [0, 0.001],
            [0.035, 0.05],
            [0.045, 0.155],
          ],
          16,
        ).rotateY(Math.PI / 2),
        { rough: 0.4, metal: 0.55, fit: 'wheel', part: i + 1, crease: 70 },
        at,
        [0, q, 0],
      )
  }
  // Leg shield, floor, rear bodywork as lofted panels.
  k.add(
    loft([
      oval(0, 0, 0, 0.13, 0.03, 0.05, 2.6, 16),
      oval(0.18, 0, -0.01, 0.19, 0.045, 0.05, 3, 16),
      oval(0.42, 0, -0.005, 0.2, 0.05, 0.05, 3, 16),
      oval(0.62, 0, 0.01, 0.12, 0.05, 0.05, 2.6, 16),
      oval(0.68, 0, 0.02, 0.07, 0.03, 0.03, 2.4, 16),
    ]).rotateX(-Math.PI / 2 + 0.2),
    paint,
    [0, 0.3, -0.34],
  )
  k.add(box(0.36, 0.07, 0.5, 0.03), dark, [0, 0.3, -0.12])
  k.add(
    loft([
      oval(0.08, 0, 0.42, 0.13, 0.12, 0.12, 2.8, 16),
      oval(0.25, 0, 0.5, 0.17, 0.17, 0.18, 2.6, 16),
      oval(0.5, 0, 0.55, 0.18, 0.16, 0.18, 2.4, 16),
      oval(0.8, 0, 0.6, 0.13, 0.1, 0.12, 2.2, 16),
      oval(0.93, 0, 0.62, 0.06, 0.04, 0.05, 2, 16),
    ]),
    paint,
  )
  k.add(
    loft([
      oval(0.02, 0, 0.71, 0.09, 0.03, 0.04, 2.6, 16),
      oval(0.18, 0, 0.73, 0.14, 0.05, 0.05, 2.8, 16),
      oval(0.5, 0, 0.745, 0.15, 0.05, 0.05, 2.8, 16),
      oval(0.78, 0, 0.765, 0.1, 0.045, 0.05, 2.4, 16),
    ]),
    { c: '#17181a', rough: 0.7 },
  )
  // Front mudguard, forks, engine case, exhaust.
  k.add(
    loft(
      [-0.5, 0, 0.6, 1.2, 1.7, 2.1].map((a) => {
        const c = Math.cos(a) * (R + 0.035),
          y = Math.sin(a) * (R + 0.035)
        return [
          [-0.075, 0],
          [-0.065, 0.018],
          [0, 0.034],
          [0.065, 0.018],
          [0.075, 0],
        ].map(([x, u]): P3 => [x, R + y * (1 + u * 2), -0.63 + c * (1 + u * 2)])
      }),
      { open: true },
    ),
    paint,
  )
  k.add(rod([0.075, R, -0.63], [0.05, 0.66, -0.45], 0.018, 7), { ...steel, mirror: true })
  k.add(box(0.13, 0.16, 0.44, 0.03), { c: '#5d5f60', rough: 0.55, metal: 0.5 }, [-0.13, 0.27, 0.45])
  k.add(
    turned(
      [
        [0, 0.02],
        [0.03, 0.05],
        [0.4, 0.055],
        [0.44, 0.03],
      ],
      12,
    ),
    { c: '#4a4b4c', rough: 0.45, metal: 0.7 },
    [0.14, 0.27, 0.42],
    [-0.12, 0, 0],
  )
  // Handlebar pod, lamps, mirrors, plate.
  k.add(
    loft([
      oval(-0.47, 0, 0.98, 0.06, 0.05, 0.06, 2.2, 16),
      oval(-0.41, 0, 0.99, 0.12, 0.08, 0.09, 2.4, 16),
      oval(-0.31, 0, 1.0, 0.1, 0.06, 0.07, 2.4, 16),
    ]),
    paint,
  )
  k.add(
    turned(
      [
        [-0.015, 0.001],
        [-0.01, 0.04],
        [0.02, 0.055],
      ],
      14,
    ),
    { c: '#e9eef0', rough: 0.1, lamp: 1 },
    [0, 0.98, -0.47],
  )
  k.add(
    pipe(
      [
        [0.04, 1.0, -0.36],
        [0.2, 1.03, -0.33],
        [0.32, 1.02, -0.25],
      ],
      0.013,
      6,
    ),
    { ...steel, mirror: true },
  )
  k.add(rod([0.22, 1.03, -0.315], [0.34, 1.018, -0.235], 0.019, 7), { ...dark, mirror: true })
  k.add(rod([0.2, 1.03, -0.33], [0.27, 1.19, -0.33], 0.006, 5), { ...dark, mirror: true })
  k.add(
    turned(
      [
        [-0.012, 0.03],
        [0, 0.055],
        [0.008, 0.055],
      ],
      12,
    ),
    { ...dark, mirror: true },
    [0.28, 1.2, -0.33],
  )
  k.add(box(0.13, 0.05, 0.03, 0.012), { c: '#a4120e', rough: 0.2, lamp: 2 }, [0, 0.62, 0.935])
  k.add(box(0.17, 0.12, 0.01, 0.003), { c: '#d8d8d0', rough: 0.5 }, [0, 0.45, 0.93], [0.25, 0, 0])
  // Rider: seated, jacket, jeans, open-face helmet. Falls off with heavy damage.
  const jacket: Look = { c: '#3d434a', rough: 0.88, part: 3 },
    jean: Look = { c: '#2b3a50', rough: 0.92, part: 3 },
    skinTone: Look = { c: '#a9795a', rough: 0.6, part: 3 }
  k.add(
    loft([
      oval(0, 0, 0, 0.165, 0.12, 0.12, 2.3, 16),
      oval(0.16, 0, 0, 0.155, 0.11, 0.1, 2.3, 16),
      oval(0.36, 0, 0, 0.195, 0.115, 0.1, 2.3, 16),
      oval(0.48, 0, 0, 0.18, 0.085, 0.08, 2.2, 16),
      oval(0.55, 0, 0, 0.07, 0.06, 0.06, 2, 16),
    ]).rotateX(-Math.PI / 2),
    jacket,
    [0, 0.78, 0.26],
    [-0.1, 0, 0],
  )
  k.add(
    pipe(
      [
        [0.18, 1.25, 0.2],
        [0.25, 1.05, 0.08],
        [0.27, 1.05, -0.22],
      ],
      0.05,
      8,
      true,
    ),
    { ...jacket, mirror: true, partR: 3 },
  )
  k.add(new T.SphereGeometry(0.045, 8, 6), { ...skinTone, mirror: true, partR: 3 }, [0.275, 1.05, -0.26])
  k.add(
    pipe(
      [
        [0.09, 0.82, 0.3],
        [0.13, 0.86, 0.05],
        [0.14, 0.74, -0.14],
        [0.12, 0.42, -0.14],
      ],
      0.075,
      8,
      true,
    ),
    { ...jean, mirror: true, partR: 3 },
  )
  k.add(
    box(0.09, 0.08, 0.26, 0.03),
    { c: '#1a1a1a', rough: 0.7, mirror: true, part: 3, partR: 3 },
    [0.12, 0.37, -0.19],
  )
  k.add(new T.SphereGeometry(0.095, 12, 8), skinTone, [0, 1.42, 0.155], [0, 0, 0], [0.88, 1.15, 0.95])
  k.add(
    new T.SphereGeometry(0.135, 16, 9, 0, 6.2832, 0, 1.75),
    { c: '#c9c9c4', rough: 0.25, part: 3 },
    [0, 1.455, 0.18],
    [0.28, 0, 0],
  )
  k.add(
    new T.SphereGeometry(0.137, 14, 6, Math.PI * 1.15, Math.PI * 0.7, 1.15, 0.6),
    { c: '#0c0f11', rough: 0.05, part: 3 },
    [0, 1.455, 0.165],
  )
  return {
    body: k.build(),
    skin: sheet.textures(),
    half: [0.36, 0.8, 0.95],
    parts,
    ground: true,
    dirt: [0.15, 0.3, 4, 0.8],
    animate: roll(R, [1, 2], parts, 1),
  }
}
