/** Skiff, ferry, container freighter and rival corvette. Waterline is y = 0. */
import * as T from 'three'
import { clamp, lerp, random, smooth } from '../util'
import { Kit, bare, box, loft, oval, pipe, plate, rod, steps, turned, type Look, type Part } from './kit'
import type { Style } from './rig'
import { Sheet, type Data, type P3, type Pen, type View } from './sheet'

const GLASS: Data = [0.42, 0.12, 0]
interface Hull {
  L: number
  beam: number
  draught: number
  deck: (z: number) => number
  /** 0..1 fullness at deck and at the waterline by normalised position -1 bow .. 1 stern */
  plan: (q: number) => number
  line: (q: number) => number
  rake: number
  bulwark: (z: number) => number
  chine?: boolean
  n: number
}
function hull(h: Hull) {
  const E = h.L / 2
  const zs = steps(0, 1, h.n).map((t) => -E + h.L * (t < 0.5 ? 2 * t * t * 0.72 + t * 0.28 : 0.5 + (t - 0.5)))
  // The last stations close the stern with a full-height transom.
  zs.splice(-1, 1, E - h.beam * 0.03, E - h.beam * 0.029, E)
  const rings = zs.map((z) => {
    const q = z / E,
      w = (h.beam / 2) * h.plan(q),
      l = (h.beam / 2) * h.line(q),
      y = h.deck(z),
      b = z > E - h.beam * 0.0295 ? 0.01 : h.bulwark(z)
    const t = Math.min(0.16, w * 0.4)
    const pts: [number, number][] = h.chine
      ? [
          [0, -h.draught],
          [l * 0.55, -h.draught * 0.55],
          [l * 0.96, -h.draught * 0.05],
          [lerp(l, w, 0.55), y * 0.3],
          [lerp(l, w, 0.85), y * 0.66],
          [w, y - 0.05],
          [w, y],
          [w - t * 0.7, y],
          [w - t, y - b],
          [0, y - b],
        ]
      : [
          [0, -h.draught],
          [l * 0.6, -h.draught],
          [l * 0.9, -h.draught * 0.72],
          [l, -h.draught * 0.3],
          [l * 1.002, 0],
          [lerp(l, w, 0.42), y * 0.34],
          [lerp(l, w, 0.78), y * 0.7],
          [w, y - 0.02 * y],
          [w, y],
          [w - t, y],
          [w - t, y - b],
          [0, y - b],
        ]
    // The stem leans forward with height; nothing moves aft of a quarter length.
    const lean = h.rake * (1 - smooth(-1, -0.45, q))
    const place = ([x, py]: [number, number]): P3 => [
      x,
      py,
      z - lean * clamp((py + h.draught) / (h.deck(-E) + h.draught)) + lean * 0.5,
    ]
    return [
      ...pts.map(place),
      ...pts
        .slice(1, -1)
        .reverse()
        .map(([x, py]) => place([-x, py])),
    ]
  })
  return loft(rings)
}
/** Prism with a different plan at bottom and top. [half width, front z, rear z] */
function block(y0: number, y1: number, a: [number, number, number], b: [number, number, number], c = 0.25) {
  const ring = (y: number, [w, f, r]: [number, number, number]): P3[] => {
    const k = Math.min(c, w * 0.4)
    return [
      [w - k, y, f],
      [w, y, f + k],
      [w, y, r - k],
      [w - k, y, r],
      [-w + k, y, r],
      [-w, y, r - k],
      [-w, y, f + k],
      [-w + k, y, f],
    ]
  }
  return loft([ring(y0, a), ring(y1, b)])
}
function railing(k: Kit, pts: P3[], h = 1.05, step = 2, look: Look = { c: '#d5d8d6', rough: 0.5 }, r = 0.028) {
  for (const f of [1, 0.55])
    k.add(
      pipe(
        pts.map(([x, y, z]): P3 => [x, y + h * f, z]),
        r,
        3,
      ),
      look,
    )
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i], pts[i + 1]]
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / step))
    for (let j = i ? 1 : 0; j <= n; j++) {
      const t = j / n
      const p: P3 = [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
      k.add(pipe([p, [p[0], p[1] + h, p[2]]], r * 1.1, 3), look)
    }
  }
}
/** Tiles for flat-sided superstructure, picked per face with `fit`. */
function tiles(sheet: Sheet, x: number, y: number, tone: string, lit: string) {
  const tile = (name: string, dx: number, dy: number, w: number, h: number, draw: (p: Pen) => void) => {
    const v: View = { x: x + dx, y: y + dy, w, h, u: [0, 0, 1], v: [1, h / 32, -1], s: 32 }
    sheet.view(name, v, draw)
  }
  const wall = (p: Pen, W: number, H: number) => {
    p.rect(-1, -1, W + 1, H + 1, { c: tone, d: [0.5, 1, 1] })
    p.blotch(26, 0, 0, W, H, [0.1, 1], ['#ffffff', '#5b5046'], 0.08)
    for (let i = 0; i < 22; i++) {
      const u = p.rand() * W,
        v = H * (0.4 + p.rand() * 0.6)
      p.streak([u, v], [u, v - 0.5 - p.rand() * 1.6], 0.03 + p.rand() * 0.06, '#6f4a2c', 0.32)
    }
  }
  const win = (p: Pen, u: number, v: number, w: number, h: number, on: boolean, r = 0.08) => {
    p.rect(u - 0.05, v - 0.05, u + w + 0.05, v + h + 0.05, { c: '#8d918f', d: [0.75, 0.8, 0] }, r)
    p.rect(u, v, u + w, v + h, { c: '#111b20', d: GLASS, e: on ? lit : '#000' }, r)
  }
  // Accommodation: a row of small windows and two doors.
  tile('house', 0, 0, 384, 96, (p) => {
    wall(p, 12, 3)
    p.path(
      [
        [0, 0.08],
        [12, 0.08],
      ],
      { c: '#7d817f', w: 0.12, open: true, d: [0.7, 1, 0] },
    )
    for (let i = 0; i < 9; i++) if (i !== 4) win(p, 0.6 + i * 1.28, 1.35, 0.62, 0.8, p.rand() > 0.35)
    p.rect(5.75, 0.15, 6.55, 2.2, { c: '#a8aca9', d: [0.4, 1, 0] }, 0.1)
    p.rect(5.75, 0.15, 6.55, 2.2, { c: '#5d615f', w: 0.05 }, 0.1)
  })
  // Wheelhouse: a continuous band of tall panes.
  tile('bridge', 0, 96, 384, 96, (p) => {
    wall(p, 12, 3)
    p.rect(0.12, 1.05, 11.88, 2.35, { c: '#6f7371', d: [0.7, 0.8, 0] }, 0.05)
    for (let i = 0; i < 10; i++) win(p, 0.22 + i * 1.17, 1.12, 1.05, 1.16, true, 0.03)
    for (let i = 0; i < 5; i++)
      p.path(
        [
          [0.8 + i * 2.34, 1.12],
          [1.25 + i * 2.34, 1.9],
        ],
        { c: '#050505', w: 0.04, open: true },
      )
  })
  tile('blank', 0, 192, 192, 96, (p) => {
    wall(p, 6, 3)
    p.hatch(0.6, 0.3, 1.5, 2.3, 0.1, 0.3, 0.04)
    p.hatch(3.2, 1.2, 4.6, 2.2, 0.05, 0.25, 0.04)
  })
  tile('roof', 192, 192, 192, 96, (p) => {
    p.rect(-1, -1, 9, 9, { c: '#7d8581', d: [0.5, 1, 1] })
    p.blotch(30, 0, 0, 6, 3, [0.2, 0.9], ['#ffffff', '#3d3a34', '#5d4632'], 0.16)
    for (let i = 1; i < 6; i++)
      p.seam(
        [
          [i, 0],
          [i, 3],
        ],
        0.03,
        0.3,
      )
  })
  // Large saloon windows for the ferry.
  tile('saloon', 0, 288, 384, 96, (p) => {
    wall(p, 12, 3)
    for (let i = 0; i < 6; i++) win(p, 0.25 + i * 1.95, 0.95, 1.72, 1.35, p.rand() > 0.2, 0.16)
    p.path(
      [
        [0, 0.4],
        [12, 0.4],
      ],
      { c: '#1f7f86', w: 0.22, open: true },
    )
  })
}
const weather = (p: Pen, L: number, top: number, n: number) => {
  // Welded plates, scuppers, rust runs and the waterline scum.
  for (let i = 0; i < 40; i++) {
    const z = lerp(-L / 2, L / 2, i / 39)
    p.path(
      [
        [z, -9],
        [z, 40],
      ],
      { c: '#0c0e10', w: L * 0.0007, a: 0.12, open: true, d: [0.4, 1, 1] },
    )
  }
  for (let i = 1; i < 6; i++)
    p.path(
      [
        [-L / 2, (top * i) / 6],
        [L / 2, (top * i) / 6],
      ],
      { c: '#0c0e10', w: L * 0.0006, a: 0.11, open: true, d: [0.42, 1, 1] },
    )
  p.blotch(80, -L / 2, 0, L / 2, top, [L * 0.004, L * 0.03], ['#ffffff', '#2a2420', '#5f4630'], 0.13, 1.6, 0.7)
  for (let i = 0; i < n; i++) {
    const z = lerp(-L / 2, L / 2, p.rand()),
      y = top * (0.35 + 0.65 * p.rand() ** 0.5)
    p.streak(
      [z, y],
      [z, y - top * (0.12 + p.rand() * 0.45)],
      L * (0.0006 + p.rand() * 0.002),
      ['#6b3416', '#4a2814', '#8a5a34'][i % 3],
      0.45,
    )
  }
  p.shade(
    -L,
    0.9,
    L,
    0,
    [
      [0, 'rgba(60,66,48,0)'],
      [1, 'rgba(44,50,34,.7)'],
    ],
    'v',
  )
}
const sides = (
  sheet: Sheet,
  L: number,
  s: number,
  y0: number,
  h: number,
  high: number,
  draw: (p: Pen, right: boolean) => void,
) => {
  for (const [i, n] of ['left', 'right'].entries())
    sheet.view(n, { x: 0, y: y0 + i * h, w: sheet.w, h, u: [2, -L / 2, 1], v: [1, high, -1], s }, (p) =>
      draw(p, i === 1),
    )
}
const deckView = (sheet: Sheet, L: number, s: number, y: number, w: number, draw: (p: Pen) => void) =>
  sheet.view(
    'top',
    { x: 0, y, w: sheet.w, h: Math.floor(w * s), u: [2, -L / 2, 1], v: [0, 0, 1], s, fold: true },
    draw,
  )
const letters = (p: Pen, str: string, z: number, y: number, size: number, colour: string, flip: boolean) =>
  p.text(str, z, y, size, colour, flip, 800)
function radarBar(k: Kit, parts: Part[], at: P3, w: number) {
  const i = parts.push({ at, axis: [0, 1, 0], lose: 0.75 })
  k.add(box(0.35, 0.3, 0.35, 0.05), { c: '#c9ccca', rough: 0.5 }, [at[0], at[1] - 0.25, at[2]])
  k.add(box(w, 0.2, 0.16, 0.05), { c: '#e4e6e3', rough: 0.45, part: i }, at)
  return i
}

/** Low open workboat with twin outboards. About 7.4 m. */
export function skiff(): Style {
  const L = 7.4,
    S = 1020 / (L + 1)
  const sheet = new Sheet(1024, 512, 1)
  sides(sheet, L + 1, S, 0, 146, 1.15, (p, right) => {
    p.rect(-9, -2, 9, 3, { c: '#9ba3a1', d: [0.5, 0.8, 0] })
    p.rect(-9, -2, 9, 0.12, { c: '#2b3a40', d: [0.5, 1, 0] })
    p.rect(-9, 0.5, 9, 0.62, { c: '#a35a22' })
    p.blotch(30, -4, 0, 4, 1, [0.05, 0.4], ['#ffffff', '#3a342c', '#6b5a44'], 0.2, 2, 0.7)
    for (let i = 0; i < 40; i++) {
      const z = lerp(-3.7, 3.7, p.rand())
      p.streak([z, 0.85], [z, 0.3 + p.rand() * 0.3], 0.02, '#5b3b22', 0.4)
      if (i < 16)
        p.path(
          [
            [z, 0.2 + p.rand() * 0.5],
            [z + 0.3 + p.rand() * 0.7, 0.2 + p.rand() * 0.5],
          ],
          { c: '#d7dad6', w: 0.008, a: 0.5, open: true },
        )
    }
    letters(p, 'K 318', -1.7, 0.75, 0.24, '#20282b', right)
  })
  deckView(sheet, L + 1, S, 292, 1.4, (p) => {
    p.rect(-9, -1, 9, 3, { c: '#7f8379', d: [0.5, 1, 0] })
    for (let i = 0; i < 9; i++)
      p.path(
        [
          [-4, i * 0.14],
          [4, i * 0.14],
        ],
        { c: '#4f5149', w: 0.012, open: true, d: [0.3, 1, 0] },
      )
    p.blotch(50, -4, 0, 4, 1.2, [0.05, 0.4], ['#2f2b24', '#5d5443', '#a7a695'], 0.3)
  })
  const k = new Kit(sheet)
  const parts: Part[] = []
  const deck = (z: number) => 0.78 + 0.3 * (1 - smooth(-3.7, 0.4, z)) ** 1.6
  k.add(
    hull({
      L,
      beam: 2.35,
      draught: 0.38,
      deck,
      rake: 0.85,
      n: 26,
      chine: true,
      plan: (q) => Math.pow(1 - Math.pow(clamp((-q - 0.05) / 0.95), 2.3), 0.62) * (q > 0 ? 1 - 0.06 * q : 1),
      line: (q) => Math.pow(1 - Math.pow(clamp((-q + 0.05) / 1.05), 1.9), 0.8) * 0.82,
      bulwark: (z) => (z < -2.6 ? 0.1 : z < -2.3 ? lerp(0.1, 0.52, (z + 2.6) / 0.3) : 0.52),
    }),
    { rough: 0.5, view: 'auto', crease: 32 },
  )
  const steel: Look = { c: '#a9adab', rough: 0.35, metal: 0.7 }
  // Rubbing strake, bow rail, console with screen, bench seats.
  const edge = (z: number): P3 => {
    const q = z / 3.7
    const lean = 0.85 * (1 - smooth(-1, -0.45, q))
    return [
      1.175 * Math.pow(1 - Math.pow(clamp((-q - 0.05) / 0.95), 2.3), 0.62) * (q > 0 ? 1 - 0.06 * q : 1),
      deck(z),
      z - lean * 0.98 + lean * 0.5,
    ]
  }
  k.add(pipe(steps(-3.68, 3.68, 18).map(edge), 0.045, 6), { c: '#1c1f20', rough: 0.85, mirror: true })
  k.add(
    pipe(
      [edge(-0.9), edge(-1.6), edge(-2.7), edge(-3.4), edge(-3.68)].map(([x, y, z], i): P3 => [
        x * 0.93,
        y + [0.02, 0.3, 0.36, 0.38, 0.4][i],
        z,
      ]),
      0.018,
      6,
    ),
    { ...steel, mirror: true },
  )
  for (const z of [-1.6, -2.7, -3.4])
    k.add(
      rod(
        [edge(z)[0] * 0.95, edge(z)[1], edge(z)[2]],
        [edge(z)[0] * 0.93, edge(z)[1] + 0.34, edge(z)[2]],
        0.014,
        5,
      ),
      { ...steel, mirror: true },
    )
  k.add(
    loft([
      oval(0, 0, 0, 0.4, 0.26, 0.3, 5, 20),
      oval(0.5, 0, 0, 0.38, 0.24, 0.27, 5, 20),
      oval(0.86, 0, -0.08, 0.34, 0.16, 0.16, 4, 20),
    ]).rotateX(-Math.PI / 2),
    { c: '#8d9592', rough: 0.55 },
    [0, 0.3, 0.3],
  )
  k.add(
    plate(
      [
        [-0.05, 0],
        [0.09, 0.28],
        [0.105, 0.28],
        [-0.02, 0],
      ],
      0.66,
    ),
    { c: '#1a2226', rough: 0.05 },
    [0, 1.14, 0.12],
  )
  k.add(
    pipe(
      [
        [-0.35, 1.1, 0.08],
        [-0.34, 1.43, 0.21],
        [0.34, 1.43, 0.21],
        [0.35, 1.1, 0.08],
      ],
      0.016,
      6,
    ),
    steel,
  )
  k.add(
    pipe(
      steps(0, 6.2832, 14).map((a): P3 => [
        Math.cos(a) * 0.17,
        1.03 + Math.sin(a) * 0.14,
        0.66 + Math.sin(a) * 0.09,
      ]),
      0.013,
      5,
    ),
    { c: '#141414', rough: 0.6 },
  )
  for (const z of [1.35, -1.35]) {
    k.add(box(1.5, 0.08, 0.42, 0.025), { c: '#2c3134', rough: 0.8 }, [0, 0.66, z])
    k.add(bare(1.3, 0.34, 0.34), { c: '#6c716c', rough: 0.7 }, [0, 0.45, z])
  }
  // Outboards tilt on their transom; one is lost when the boat is wrecked.
  for (const q of [-1, 1]) {
    const part = parts.push({
      at: [q * 0.42, 0.7, 3.7],
      axis: [1, 0, 0],
      ...(q > 0 ? { lose: 0.8 } : { bend: [-0.6, 0.3, 0.2] as P3 }),
    })
    k.add(
      loft([
        oval(0, 0, 0, 0.13, 0.18, 0.2, 2.8, 18),
        oval(0.12, 0, 0, 0.165, 0.24, 0.26, 3, 18),
        oval(0.42, 0, 0.02, 0.16, 0.22, 0.25, 2.8, 18),
        oval(0.56, 0, 0.03, 0.09, 0.13, 0.15, 2.4, 18),
      ]).rotateX(-Math.PI / 2),
      { c: '#1d2123', rough: 0.3, part },
      [q * 0.42, 0.72, 3.98],
    )
    k.add(bare(0.02, 0.07, 0.3), { c: '#c9ccca', rough: 0.5, part }, [q * 0.42 + 0.163, 1.05, 3.98])
    k.add(bare(0.02, 0.07, 0.3), { c: '#c9ccca', rough: 0.5, part }, [q * 0.42 - 0.163, 1.05, 3.98])
    k.add(
      plate(
        [
          [-0.12, 0.05],
          [0.14, 0.05],
          [0.12, -1.0],
          [-0.06, -1.0],
        ],
        0.09,
        0.03,
      ),
      { c: '#2a2e30', rough: 0.4, part },
      [q * 0.42, 0.7, 3.98],
    )
    k.add(
      turned(
        [
          [-0.22, 0.02],
          [-0.12, 0.06],
          [0.14, 0.055],
          [0.2, 0.03],
        ],
        10,
      ),
      { c: '#2a2e30', rough: 0.4, part },
      [q * 0.42, -0.34, 4.0],
    )
    k.add(box(0.26, 0.3, 0.12, 0.03), { c: '#34393b', rough: 0.5, metal: 0.4, part }, [q * 0.42, 0.66, 3.76])
  }
  // Fuel drum, jerrycans, coiled rope, net bundle, light pole.
  k.add(
    turned(
      [
        [-0.42, 0.26],
        [-0.41, 0.285],
        [-0.14, 0.285],
        [-0.13, 0.3],
        [-0.11, 0.285],
        [0.13, 0.285],
        [0.14, 0.3],
        [0.16, 0.285],
        [0.41, 0.285],
        [0.42, 0.26],
      ],
      18,
    ),
    { c: '#2f5a78', rough: 0.55 },
    [0.55, 0.69, 2.2],
    [Math.PI / 2, 0, 0],
  )
  for (const [x, z, c] of [
    [-0.5, 2.3, '#a22b1c'],
    [-0.72, 2.35, '#a22b1c'],
    [-0.6, 1.95, '#4d5139'],
  ] as [number, number, string][])
    k.add(box(0.17, 0.42, 0.32, 0.04), { c, rough: 0.55 }, [x, 0.48, z], [0, 0.1, 0])
  for (const r of [0.2, 0.15, 0.1])
    k.add(
      pipe(
        steps(0, 6.2832, 14).map((a): P3 => [Math.cos(a) * r, (0.2 - r) * 0.5, Math.sin(a) * r]),
        0.028,
        5,
      ),
      { c: '#a5946d', rough: 0.95 },
      [0.35, 0.96, -2.9],
    )
  k.add(
    new T.SphereGeometry(0.42, 12, 8),
    { c: '#3f5a4c', rough: 1 },
    [-0.35, 0.45, -1.9],
    [0.2, 0.4, 0],
    [1, 0.55, 1.3],
  )
  k.add(rod([0, 0.95, 0.72], [0, 2.1, 0.76], 0.02, 6), steel)
  k.add(new T.SphereGeometry(0.05, 8, 6), { c: '#fff6e0', rough: 0.2, lamp: 1 }, [0, 2.12, 0.76])
  return {
    body: k.build(),
    skin: sheet.textures(),
    half: [1.25, 1.1, 4.2],
    parts,
    dirt: [0.25, 0, 2, 0.6],
    bump: 1,
    animate(rig, dt, s) {
      rig.clock[0] = (rig.clock[0] + dt) % 1000
      const buzz = Math.sin(rig.clock[0] * 70) * 0.006 * s.throttle
      rig.turn(1, buzz - s.throttle * 0.06)
      rig.turn(2, -buzz - s.throttle * 0.06)
    },
  }
}

/** Passenger and car ferry, 46 m. */
export function ferry(): Style {
  const L = 46,
    S = 2040 / (L + 4)
  const sheet = new Sheet(2048, 1024, 0.5, 0.5)
  sides(sheet, L + 4, S, 0, 168, 4.0, (p, right) => {
    p.rect(-40, -5, 40, 9, { c: '#dfe2df', d: [0.5, 0.8, 0] })
    p.rect(-40, 1.15, 40, 2.05, { c: '#17646b' })
    p.rect(-40, 2.12, 40, 2.24, { c: '#d9822b' })
    p.rect(-40, -5, 40, 0.42, { c: '#5d2320', d: [0.5, 1, 0] })
    weather(p, L + 4, 3.6, 90)
    letters(p, 'LARKSPUR', -13.5, 1.6, 0.78, '#f0f2ef', right)
    for (let i = 0; i < 13; i++) {
      const z = -8 + i * 1.9
      p.disc(z, 2.95, 0.3, { c: '#7f8583', d: [0.7, 0.8, 0] })
      p.disc(z, 2.95, 0.23, { c: '#111b20', d: GLASS, e: i % 3 ? '#b5a084' : '#000' })
    }
  })
  deckView(sheet, L + 4, S, 336, 5.8, (p) => {
    p.rect(-40, -1, 40, 9, { c: '#48605b', d: [0.5, 1, 0] })
    p.blotch(70, -25, 0, 25, 5.8, [0.2, 1.6], ['#2e3532', '#7f8a83', '#5a4634'], 0.22)
    for (let i = 0; i < 3; i++)
      p.path(
        [
          [-20, 1.4 + i * 1.6],
          [-10, 1.4 + i * 1.6],
        ],
        { c: '#d8c65a', w: 0.1, open: true, a: 0.8 },
      )
  })
  tiles(sheet, 0, 592, '#e3e5e1', '#b5a084')
  const k = new Kit(sheet)
  const parts: Part[] = []
  const deck = (z: number) => 3.35 + 1.1 * (1 - smooth(-23, -9, z)) ** 1.6
  const plan = (q: number) =>
    Math.pow(1 - Math.pow(clamp((-q - 0.35) / 0.65), 2.6), 0.6) * (1 - 0.08 * clamp((q - 0.7) / 0.3) ** 2)
  k.add(
    hull({
      L,
      beam: 10.8,
      draught: 1.8,
      deck,
      rake: 2.6,
      n: 40,
      plan,
      line: (q) => Math.pow(1 - Math.pow(clamp((-q - 0.15) / 0.85), 1.9), 0.85) * 0.95,
      bulwark: () => 0.95,
    }),
    { rough: 0.5, view: 'auto', crease: 30 },
  )
  const white: Look = { rough: 0.5 },
    grey: Look = { c: '#8a908d', rough: 0.55, metal: 0.2 }
  const S1: Look = { ...white, fit: ['saloon', 'roof', 'saloon'] }
  k.add(block(2.4, 5.5, [5.0, -8.5, 17.5], [4.95, -7.7, 17.3], 0.5), S1)
  k.add(block(5.5, 8.3, [4.5, -6.6, 11.5], [4.45, -5.8, 11.2], 0.5), S1)
  const upper = parts.push({ at: [0, 8.3, -3], bend: [0.1, 0, 0.08] })
  k.add(block(8.3, 10.9, [3.4, -6.2, -0.8], [3.2, -5.4, -1], 0.35), {
    ...white,
    fit: ['bridge', 'roof', 'bridge'],
    part: upper,
  })
  k.add(block(10.9, 11.05, [3.6, -5.9, -0.6], [3.6, -5.9, -0.6], 0.35), {
    c: '#cfd2cf',
    rough: 0.5,
    part: upper,
  })
  // Deck edges with overhang.
  k.add(block(5.42, 5.56, [5.3, -8.9, 18.2], [5.3, -8.9, 18.2], 0.6), { c: '#cfd3d0', rough: 0.5 })
  k.add(block(8.22, 8.36, [4.85, -7.4, 12.6], [4.85, -7.4, 12.6], 0.6), { c: '#cfd3d0', rough: 0.5 })
  railing(
    k,
    [
      [5.2, 5.56, -5.5],
      [5.2, 5.56, 18],
      [-5.2, 5.56, 18],
      [-5.2, 5.56, -5.5],
    ],
    1.05,
    1.7,
  )
  railing(
    k,
    [
      [4.75, 8.36, -0.4],
      [4.75, 8.36, 12.4],
      [-4.75, 8.36, 12.4],
      [-4.75, 8.36, -0.4],
    ],
    1.05,
    1.7,
  )
  // Benches and an awning on the sun deck.
  for (let i = 0; i < 5; i++)
    for (const x of [-2.6, 0, 2.6])
      k.add(box(1.9, 0.42, 0.5, 0.04), { c: i % 2 ? '#a55e2c' : '#94562a', rough: 0.7 }, [
        x,
        8.6,
        5.2 + i * 1.35,
      ])
  k.add(box(8, 0.08, 5, 0.03), { c: '#2a7a80', rough: 0.85 }, [0, 10.7, 1.9])
  for (const x of [-3.8, 3.8]) for (const z of [0.2, 4.1]) k.add(rod([x, 8.36, z], [x, 10.7, z], 0.05, 6), grey)
  // Twin raked funnels, bow ramp, mast, liferafts, lifebuoys, winches.
  for (const q of [-1, 1]) {
    k.add(
      loft([
        oval(0, 0, 0, 0.62, 1.15, 1.15, 3, 20),
        oval(2.1, 0, 0.35, 0.58, 1.0, 1.0, 3, 20),
        oval(3.0, 0, 0.5, 0.55, 0.9, 0.9, 3, 20),
      ])
        .rotateX(-Math.PI / 2)
        .scale(1, 1, -1),
      { c: '#17646b', rough: 0.5, crease: 50 },
      [q * 3.9, 5.5, 14.6],
    )
    k.add(
      loft([oval(3.0, 0, 0.5, 0.57, 0.93, 0.93, 3, 20), oval(3.5, 0, 0.6, 0.55, 0.88, 0.88, 3, 20)])
        .rotateX(-Math.PI / 2)
        .scale(1, 1, -1),
      { c: '#17191a', rough: 0.7 },
      [q * 3.9, 5.5, 14.6],
    )
    for (const z of [6.5, 8.3])
      k.add(
        turned(
          [
            [-0.65, 0.2],
            [-0.6, 0.33],
            [0.6, 0.33],
            [0.65, 0.2],
          ],
          14,
        ),
        { c: '#e9ebe8', rough: 0.45 },
        [q * 4.4, 8.75, z],
      )
    for (const [y, z] of [
      [6.4, 2],
      [6.4, 8],
      [9.2, -3],
    ])
      k.add(
        pipe(
          steps(0, 6.2832, 12).map((a): P3 => [0, Math.cos(a) * 0.32, Math.sin(a) * 0.32]),
          0.075,
          6,
        ),
        { c: '#d9561c', rough: 0.6 },
        [q * (y > 9 ? 3.38 : 4.56), y, z],
      )
    k.add(
      turned(
        [
          [-0.4, 0.3],
          [0.4, 0.3],
        ],
        12,
      ),
      grey,
      [q * 1.8, 3.4, -16],
      [0, Math.PI / 2, 0],
    )
    for (const z of [-18.5, 21])
      for (const d of [-0.3, 0.3])
        k.add(
          turned(
            [
              [0, 0.16],
              [0.45, 0.15],
              [0.5, 0.2],
              [0.55, 0.18],
            ],
            10,
          ),
          { c: '#2c3032', rough: 0.6 },
          [q * (z < 0 ? 1.6 : 3.9), deck(z) - 0.95, z + d],
          [-Math.PI / 2, 0, 0],
        )
    k.add(box(0.05, 0.3, 0.5, 0.02), { c: q < 0 ? '#ff2a1c' : '#22ff66', rough: 0.3, lamp: 3 }, [
      q * 3.45,
      9.9,
      -4.6,
    ])
    k.add(rod([q * 2.2, 3.9, -21.4], [q * 2.2, 7.1, -20.2], 0.09, 7), grey)
  }
  k.add(box(4.6, 3.6, 0.18, 0.05), { c: '#9aa09d', rough: 0.55 }, [0, 5.5, -21.2], [0.3, 0, 0])
  for (const x of [-1.6, -0.55, 0.55, 1.6])
    k.add(box(0.12, 3.3, 0.16, 0.02), grey, [x, 5.55, -21.36], [0.3, 0, 0])
  k.add(rod([0, 11, -2.2], [0, 15.4, -1.9], 0.13, 8, 0.05), { c: '#dfe2df', rough: 0.5 })
  k.add(box(2.6, 0.08, 0.1, 0.02), { c: '#dfe2df', rough: 0.5 }, [0, 13.3, -2.05])
  const bar = radarBar(k, parts, [0, 12.6, -2.75], 2.2)
  k.add(new T.SphereGeometry(0.42, 14, 10), { c: '#eceeeb', rough: 0.4 }, [-1.8, 11.5, -2])
  for (const y of [14.2, 15.4])
    k.add(new T.SphereGeometry(0.1, 8, 6), { c: '#fff4dc', rough: 0.2, lamp: 1 }, [0, y, -2.05])
  for (const x of [-3.8, 0, 3.8])
    for (const z of [-7.6, 17.6])
      k.add(box(0.35, 0.14, 0.14, 0.03), { c: '#fff0d0', rough: 0.3, lamp: 1 }, [x, 5.3, z])
  return {
    body: k.build(),
    skin: sheet.textures(),
    half: [5.5, 7.8, 24.2],
    parts,
    dirt: [0.13, 0, 0.5, 0.7],
    bump: 0.9,
    animate: (rig, dt) => ((rig.clock[0] = (rig.clock[0] + dt * 2.6) % 6.2831853), rig.turn(bar, rig.clock[0])),
  }
}

/** Feeder container ship, 146 m. */
export function freighter(): Style {
  const L = 146,
    S = 2040 / (L + 8)
  const sheet = new Sheet(2048, 1024, 1, 0.5)
  sides(sheet, L + 8, S, 0, 212, 11.5, (p, right) => {
    p.rect(-90, -9, 90, 20, { c: '#1f3a4a', d: [0.5, 0.9, 0] })
    p.rect(-90, -9, 90, 1.3, { c: '#7a2b21', d: [0.5, 1, 0] })
    p.rect(-90, 1.3, 90, 1.6, { c: '#d5d6d0' })
    weather(p, L + 8, 9.5, 210)
    letters(p, 'ORRIN VALE', -46, 6.6, 2.5, '#e3e5e1', right)
    letters(p, 'PELAGIC LOOP', 8, 5.2, 3.9, 'rgba(226,229,225,.82)', right)
    for (let i = 0; i < 7; i++) p.text(String(8 - i), -66.5, 0.2 + i * 0.75, 0.6, '#e3e5e1', right)
    p.disc(2, 2.6, 0.55, { c: '#e3e5e1', w: 0.14 })
  })
  deckView(sheet, L + 8, S, 424, 12, (p) => {
    p.rect(-90, -1, 90, 15, { c: '#6d3d30', d: [0.5, 1, 0] })
    p.blotch(110, -75, 0, 75, 12, [0.5, 4], ['#3c2a22', '#8f5b46', '#77736c'], 0.25)
  })
  tiles(sheet, 0, 592, '#d9dbd5', '#b59e80')
  // Containers: corrugated side, door end, roof. White art takes the vertex colour.
  const tile = (
    name: string,
    x: number,
    y: number,
    w: number,
    h: number,
    u: number,
    draw: (p: Pen, W: number, H: number) => void,
  ) =>
    sheet.view(name, { x, y, w, h, u: [0, 0, 1], v: [1, h / (w / u), -1], s: w / u }, (p) =>
      draw(p, u, (h * u) / w),
    )
  for (let n = 0; n < 3; n++)
    tile('cs' + n, 400 + n * 384, 592, 380, 160, 6.06, (p, W, H) => {
      p.rect(-1, -1, 9, 9, { c: '#f2f2f0', d: [0.5, 1, 0] })
      for (let i = 0; i < 26; i++)
        p.rect(0.18 + i * 0.22, 0.16, 0.28 + i * 0.22, H - 0.14, { c: '#b3b3b0', d: [0.15, 1, 0] })
      p.rect(0, H - 0.13, W, H, { c: '#dcdcd8', d: [0.8, 1, 0] })
      p.rect(0, 0, W, 0.16, { c: '#c4c4c0', d: [0.8, 1, 0] })
      for (const x of [0, W - 0.14]) p.rect(x, 0, x + 0.14, H, { c: '#cfcfcb', d: [0.9, 1, 0] })
      if (n === 0) letters(p, 'HOLLIN', 3.0, H * 0.58, 0.85, 'rgba(255,255,255,.95)', false)
      if (n === 1)
        p.path(
          [
            [1.2, 0.7],
            [2, 1.9],
            [2.8, 0.7],
          ],
          { c: '#ffffff', w: 0.24, open: true },
        )
      p.blotch(20, 0, 0, W, H, [0.1, 0.8], ['#4b3a2c', '#8d8578'], 0.2)
      for (let i = 0; i < 26; i++) {
        const x = p.rand() * W
        p.streak([x, H - 0.1], [x, H - 0.4 - p.rand() * 1.6], 0.03 + p.rand() * 0.06, '#5a3016', 0.45)
      }
    })
  tile('ce', 400, 756, 160, 160, 2.44, (p, W, H) => {
    p.rect(-1, -1, 9, 9, { c: '#eeeeec', d: [0.5, 1, 0] })
    p.rect(0.05, 0.1, W - 0.05, H - 0.1, { c: '#8f8f8c', w: 0.08, d: [0.8, 1, 0] })
    p.path(
      [
        [W / 2, 0],
        [W / 2, H],
      ],
      { c: '#333', w: 0.05, open: true, d: [0.1, 1, 0] },
    )
    for (const x of [0.35, 0.95, 1.5, 2.1])
      p.path(
        [
          [x, 0.12],
          [x, H - 0.12],
        ],
        { c: '#a9aaa8', w: 0.055, open: true, d: [1, 0.7, 0] },
      )
    p.blotch(14, 0, 0, W, H, [0.1, 0.6], ['#5a4030'], 0.3)
  })
  tile('ct', 566, 756, 380, 160, 6.06, (p, W, H) => {
    p.rect(-1, -1, 9, 9, { c: '#d2d2ce', d: [0.5, 1, 0] })
    for (let i = 0; i < 26; i++)
      p.rect(0.18 + i * 0.22, 0.1, 0.28 + i * 0.22, H - 0.1, { c: '#b9b9b5', d: [0.3, 1, 0] })
    p.blotch(30, 0, 0, W, H, [0.1, 0.9], ['#4b3a2c', '#8d8578', '#ffffff'], 0.24)
  })
  const k = new Kit(sheet)
  const parts: Part[] = []
  const deck = (z: number) => 8.4 + 2.3 * (1 - smooth(-73, -50, z)) + 0.5 * smooth(60, 73, z)
  const plan = (q: number) =>
    Math.pow(1 - Math.pow(clamp((-q - 0.62) / 0.38), 2.4), 0.62) * (1 - 0.14 * clamp((q - 0.78) / 0.22) ** 2)
  const B = 22.6
  k.add(
    hull({
      L,
      beam: B,
      draught: 4,
      deck,
      rake: 6.5,
      n: 54,
      plan,
      line: (q) =>
        Math.pow(1 - Math.pow(clamp((-q - 0.45) / 0.55), 1.8), 0.9) * (1 - 0.4 * clamp((q - 0.72) / 0.28) ** 2),
      bulwark: (z) => (z < -52 ? 1.2 : 0.7),
    }),
    { rough: 0.62, view: 'auto', crease: 30 },
  )
  k.add(
    turned(
      [
        [-5, 0.05],
        [-4.4, 1.1],
        [-2.5, 1.7],
        [3, 1.6],
      ],
      14,
    ),
    { c: '#7a2b21', rough: 0.7 },
    [0, -2, -70],
  )
  // Containers on hatch covers. Fixed seed, so every freighter is loaded the same way.
  const rand = random(318)
  const tones = [
    '#8c2f22',
    '#1f4f6d',
    '#a8642a',
    '#5b6063',
    '#2f6650',
    '#b8b6ab',
    '#6d2434',
    '#24364f',
    '#b08a2a',
    '#3f7f8a',
  ]
  const cw = 2.5,
    ch = 2.6
  // Two stacks go over the side when the ship is badly hurt.
  const lost = parts.push({ at: [8, 10, -10], lose: 0.72 })
  const tipped = parts.push({ at: [-8, 9.5, 12], bend: [0.05, 0.1, 0.3], shift: [-1.6, -0.6, 0] })
  for (let bay = 0; bay < 7; bay++) {
    const z = -44 + bay * 13.1
    const wide = bay === 0 ? 6 : 8
    k.add(box(wide * cw + 0.6, 1.15, 12.5, 0.08), { c: '#5c3a30', rough: 0.8 }, [0, 8.25, z])
    for (const x of [-1, 1])
      k.add(bare(0.35, 6.2, 0.35), { c: '#5c3a30', rough: 0.8 }, [x * (B / 2 - 0.6), 10.6, z - 6.5])
    for (const half of [0, 1])
      for (let row = 0; row < wide; row++) {
        const h = Math.max(1, Math.min(4, Math.round(2.6 + Math.sin(bay * 1.7) * 0.9 + (rand() - 0.5) * 1.5)))
        for (let lv = 0; lv < h; lv++) {
          const x = (row - (wide - 1) / 2) * cw
          const tag = bay === 2 && x > 6 ? lost : bay === 4 && x < -6 && lv > 0 ? tipped : 0
          k.add(
            bare(2.44, 2.56, 6.06),
            {
              c: tones[Math.floor(rand() * tones.length)],
              rough: 0.68,
              fit: ['cs' + Math.floor(rand() * 3), 'ct', 'ce'],
              part: tag,
            },
            [x, 8.85 + ch / 2 + lv * ch, z + (half ? 3.1 : -3.1)],
          )
        }
      }
  }
  // Accommodation block aft.
  const house: Look = { rough: 0.55, fit: ['house', 'roof', 'house'] }
  const tiers = 6
  for (let i = 0; i < tiers; i++) {
    const y = 8.2 + i * 2.7,
      w = 9.4 - i * 0.35
    k.add(block(y, y + 2.55, [w, 48.5, 60], [w, 48.5, 60], 0.3), house)
    k.add(block(y + 2.55, y + 2.72, [w + 0.7, 47.9, 60.9], [w + 0.7, 47.9, 60.9], 0.3), {
      c: '#c9ccc6',
      rough: 0.55,
    })
    if (i)
      for (const q of [-1, 1])
        railing(
          k,
          [
            [q * (w + 0.9), y + 0.02, 48.2],
            [q * (w + 0.9), y + 0.02, 60.7],
          ],
          1.05,
          3.1,
          undefined,
          0.045,
        )
  }
  const top = 8.2 + tiers * 2.7
  const bridge = parts.push({ at: [0, top, 53], bend: [0.06, 0, -0.09] })
  k.add(block(top, top + 2.9, [8.2, 47.8, 55], [8.4, 47.3, 55], 0.3), {
    rough: 0.5,
    fit: ['bridge', 'roof', 'bridge'],
    part: bridge,
  })
  k.add(box(B + 0.6, 1.1, 2.6, 0.06), { c: '#d9dbd5', rough: 0.55, part: bridge }, [0, top + 0.5, 49.5])
  k.add(block(top + 2.9, top + 3.1, [8.9, 46.9, 55.6], [8.9, 46.9, 55.6], 0.3), {
    c: '#c9ccc6',
    rough: 0.5,
    part: bridge,
  })
  // Funnel, masts, radar, cranes, lifeboat, deck gear.
  k.add(
    loft([oval(0, 0, 0, 2.3, 3.0, 2.8, 4, 24), oval(9, 0, 0.5, 2.1, 2.7, 2.6, 4, 24)])
      .rotateX(-Math.PI / 2)
      .scale(1, 1, -1),
    { c: '#1f3a4a', rough: 0.55 },
    [0, 13, 64],
  )
  k.add(
    loft([oval(5, 0, 0.25, 2.24, 2.92, 2.76, 4, 24), oval(7.2, 0, 0.38, 2.19, 2.86, 2.71, 4, 24)])
      .rotateX(-Math.PI / 2)
      .scale(1, 1, -1),
    { c: '#d07a2a', rough: 0.55 },
    [0, 13, 64],
  )
  for (const [x, z] of [
    [-0.8, 63],
    [0.8, 63],
    [0, 64.6],
  ])
    k.add(
      turned(
        [
          [0, 0.45],
          [2, 0.45],
          [2.05, 0.35],
        ],
        12,
      ),
      { c: '#171717', rough: 0.8 },
      [x, 21.8, z],
      [-Math.PI / 2, 0, 0],
    )
  k.add(box(12, 5, 9.5, 0.1), { rough: 0.6, fit: ['blank', 'roof', 'blank'] }, [0, 10.7, 65])
  k.add(rod([0, top + 3, 51], [0, top + 10.5, 51], 0.32, 8, 0.14), { c: '#d9dbd5', rough: 0.5, part: bridge })
  k.add(box(6, 0.18, 0.3, 0.04), { c: '#d9dbd5', rough: 0.5, part: bridge }, [0, top + 7.4, 51])
  const bar = radarBar(k, parts, [0, top + 6.4, 49.9], 4.2)
  for (const x of [-5.5, 5.5])
    k.add(new T.SphereGeometry(0.8, 14, 10), { c: '#ecedea', rough: 0.4, part: bridge }, [x, top + 4, 52])
  k.add(rod([0, 10.5, -65], [0, 22, -65], 0.36, 9, 0.16), { c: '#d9a63a', rough: 0.55 })
  for (const y of [14, 18]) k.add(box(2.4, 0.16, 0.3, 0.04), { c: '#d9a63a', rough: 0.55 }, [0, y, -65])
  for (const [y, z] of [
    [22, -65],
    [top + 10.6, 51],
  ])
    k.add(new T.SphereGeometry(0.28, 8, 6), { c: '#fff4dc', rough: 0.2, lamp: 1 }, [0, y, z])
  for (const q of [-1, 1]) {
    k.add(box(0.12, 0.7, 1, 0.03), { c: q < 0 ? '#ff2a1c' : '#22ff66', rough: 0.3, lamp: 3 }, [
      q * (B / 2 + 0.35),
      top + 0.7,
      49.5,
    ])
    k.add(
      loft([
        oval(-3.4, 0, 0, 0.3, 0.4, 0.4, 2.2, 14),
        oval(-2.6, 0, 0, 1.2, 1.3, 1.1, 2.6, 14),
        oval(2.4, 0, 0, 1.2, 1.3, 1.1, 2.6, 14),
        oval(3.3, 0, 0, 0.4, 0.6, 0.6, 2.4, 14),
      ]),
      { c: '#d2561d', rough: 0.45 },
      [q * 10.6, 14.6, 55],
    )
    for (const z of [52.8, 57.2])
      k.add(
        pipe(
          [
            [q * 9.3, 11, z],
            [q * 9.6, 17.4, z],
            [q * 11, 17.6, z],
          ],
          0.16,
          6,
        ),
        { c: '#c9ccc6', rough: 0.55 },
      )
    railing(
      k,
      [
        [q * (B / 2 - 0.15), 8.4, -40],
        [q * (B / 2 - 0.15), 8.4, 58],
      ],
      1.1,
      3.6,
      { c: '#a9aca6', rough: 0.6 },
      0.05,
    )
    k.add(
      turned(
        [
          [-1.1, 0.75],
          [-0.95, 0.75],
          [-0.94, 0.5],
          [0.94, 0.5],
          [0.95, 0.75],
          [1.1, 0.75],
        ],
        16,
      ),
      { c: '#4f5552', rough: 0.6, metal: 0.3 },
      [q * 3.4, 10.4, -60],
      [0, Math.PI / 2, 0],
    )
    for (const z of [-62, -57, 69])
      for (const d of [-0.7, 0.7])
        k.add(
          turned(
            [
              [0, 0.38],
              [0.95, 0.36],
              [1.0, 0.48],
              [1.12, 0.44],
            ],
            10,
          ),
          { c: '#2c3032', rough: 0.6 },
          [q * (z < 0 ? 6.2 : 8), deck(z) - (z < -52 ? 1.2 : 0.7), z + d],
          [-Math.PI / 2, 0, 0],
        )
    // Anchor in its recess.
    k.add(box(0.5, 2.6, 0.5, 0.08), { c: '#23272a', rough: 0.7 }, [q * 6.6, 6, -66.5], [0, 0, q * -0.28])
    k.add(box(0.5, 0.6, 2.4, 0.1), { c: '#23272a', rough: 0.7 }, [q * 6.3, 4.8, -66.3], [0, 0, q * -0.28])
  }
  return {
    body: k.build(),
    skin: sheet.textures(),
    half: [B / 2 + 0.5, 18, 76.5],
    parts,
    dirt: [0.16, 0, 0.16, 0.85],
    bump: 0.8,
    animate: (rig, dt) => ((rig.clock[0] = (rig.clock[0] + dt * 1.8) % 6.2831853), rig.turn(bar, rig.clock[0])),
  }
}

/** Rival corvette, 84 m: slab-sided, enclosed mast, one gun forward and a close-in mount aft. */
export const corvetteGun = { at: [0, 6.0, -24.5] as P3, muzzle: [0, 1.55, -5.6] as P3 }
export function corvette(): Style {
  const L = 84,
    S = 2040 / (L + 6)
  const sheet = new Sheet(2048, 1024, 1, 0.5)
  const grey = '#626c70'
  sides(sheet, L + 6, S, 0, 210, 7.6, (p, right) => {
    p.rect(-60, -6, 60, 12, { c: grey, d: [0.5, 1, 0] })
    p.rect(-60, -6, 60, 0.55, { c: '#22292c', d: [0.5, 1, 0] })
    weather(p, L + 6, 6, 130)
    letters(p, 'C58', -27.5, 3.2, 2.5, '#b8792a', right)
    p.rival(-21.5, 3.1, 0.95)
    for (const z of [-12, -3, 8, 17, 26]) p.hatch(z, 2.1, z + 2.6, 3.9, 0.15, 0.4, 0.05)
    p.shade(
      18,
      6,
      44,
      0,
      [
        [0, 'rgba(25,22,20,0)'],
        [0.6, 'rgba(25,22,20,.3)'],
        [1, 'rgba(25,22,20,0)'],
      ],
      'u',
    )
  })
  deckView(sheet, L + 6, S, 420, 6.6, (p) => {
    p.rect(-60, -1, 60, 9, { c: '#464e51', d: [0.52, 1, 0] })
    p.blotch(80, -42, 0, 42, 6, [0.3, 2.4], ['#2b2f31', '#6f7678', '#4a3a2e'], 0.22)
    // Flight deck markings aft.
    p.rect(24.2, 0, 41, 5.0, { c: '#c9ccc8', w: 0.16 })
    p.disc(32.6, 0, 3.6, { c: '#c9ccc8', w: 0.2 })
    p.path(
      [
        [25, 0],
        [40.4, 0],
      ],
      { c: '#c9ccc8', w: 0.24, open: true },
    )
    p.path(
      [
        [31.2, 0],
        [31.2, 1.0],
        [34, 1.0],
      ],
      { c: '#c9ccc8', w: 0.24, open: true },
    )
    // Vertical launch cells.
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 2; j++)
        p.hatch(-19.4 + i * 1.25, 0.2 + j * 1.15, -18.4 + i * 1.25, 1.2 + j * 1.15, 0.08, 0.25, 0.06)
  })
  tiles(sheet, 0, 592, '#6b7579', '#ffb765')
  sheet.view('ports', { x: 400, y: 592, w: 512, h: 128, u: [0, 0, 1], v: [1, 4, -1], s: 32 }, (p) => {
    // Clean radar-shaped plating with doors, intakes and recessed panels.
    p.rect(-1, -1, 20, 9, { c: grey, d: [0.5, 1, 0] })
    p.blotch(40, 0, 0, 16, 4, [0.2, 1.4], ['#ffffff', '#2a2f31', '#5f4630'], 0.1)
    for (let i = 1; i < 8; i++)
      p.path(
        [
          [i * 2, 0],
          [i * 2, 4],
        ],
        { c: '#15191b', w: 0.03, a: 0.35, open: true, d: [0.35, 1, 0] },
      )
    for (const x of [1.0, 9.2]) p.hatch(x, 0.2, x + 0.95, 2.3, 0.14, 0, 0.06)
    p.rect(4.4, 1.6, 7.4, 3.1, { c: '#1d2224', d: [0.15, 1, 0] })
    for (let i = 0; i < 8; i++)
      p.path(
        [
          [4.45, 1.7 + i * 0.19],
          [7.35, 1.7 + i * 0.19],
        ],
        { c: '#555e61', w: 0.09, open: true, d: [0.7, 1, 0] },
      )
    p.hatch(11.6, 1.2, 14.6, 3.2, 0.12, 0.35, 0.05)
    for (let i = 0; i < 44; i++) {
      const x = p.rand() * 16
      p.streak([x, 4], [x, 3 - p.rand() * 2.4], 0.05, ['#6b3a1a', '#2f2b28'][i % 2], 0.35)
    }
  })
  sheet.view('wheelhouse', { x: 400, y: 724, w: 512, h: 128, u: [0, 0, 1], v: [1, 4, -1], s: 32 }, (p) => {
    p.rect(-1, -1, 20, 9, { c: grey, d: [0.5, 1, 0] })
    p.blotch(24, 0, 0, 16, 4, [0.2, 1.2], ['#ffffff', '#2a2f31'], 0.1)
    p.rect(0.3, 2.0, 15.7, 3.2, { c: '#30383b', d: [0.35, 1, 0] }, 0.05)
    for (let i = 0; i < 10; i++)
      p.rect(0.42 + i * 1.53, 2.12, 1.78 + i * 1.53, 3.08, { c: '#0f171b', d: GLASS, e: '#7a5a30' }, 0.05)
  })
  const k = new Kit(sheet)
  const parts: Part[] = []
  const deck = (z: number) => 5 + 2.2 * (1 - smooth(-42, -14, z)) ** 1.5 - 1.0 * smooth(20, 23.5, z)
  const plan = (q: number) =>
    Math.pow(1 - Math.pow(clamp((-q - 0.02) / 0.98), 2.1), 0.72) * (1 - 0.12 * clamp((q - 0.6) / 0.4) ** 2)
  k.add(
    hull({
      L,
      beam: 12.2,
      draught: 3.2,
      deck,
      rake: 6,
      n: 56,
      plan,
      line: (q) => Math.pow(1 - Math.pow(clamp((-q + 0.12) / 1.12), 1.7), 0.95) * 0.88,
      bulwark: (z) => (z < -29 ? 0.8 : 0.06),
    }),
    { rough: 0.6, metal: 0.05, view: 'auto', crease: 28 },
  )
  const steel: Look = { c: '#5c666a', rough: 0.58, metal: 0.1 },
    plates: Look = { rough: 0.58, metal: 0.05, fit: ['ports', 'roof', 'ports'] },
    dark: Look = { c: '#22272a', rough: 0.6 }
  // Superstructure walls all lean inward by the same angle.
  k.add(block(4.9, 9.3, [5.4, -15.5, 7], [4.7, -12.8, 6.4], 0.7), plates)
  k.add(block(9.3, 12.3, [4.7, -12.8, -3.5], [4.0, -10.8, -4], 0.7), {
    rough: 0.55,
    metal: 0.05,
    fit: ['wheelhouse', 'roof', 'wheelhouse'],
  })
  k.add(block(4.9, 9.9, [5.1, 9.5, 23], [4.3, 10.2, 22.3], 0.6), plates)
  const mast = parts.push({ at: [0, 12.3, -5], bend: [0.12, 0, 0.55], shift: [0, -0.8, 0] })
  k.add(block(9.2, 19.5, [2.6, -8.8, -2.2], [1.1, -6.6, -4.2], 0.5), {
    rough: 0.55,
    fit: ['blank', 'roof', 'blank'],
    part: mast,
  })
  // Flat array faces on the mast, collars, yard, whip antennas, dome.
  for (const q of [-1, 1]) {
    k.add(
      box(0.14, 2.4, 2.3, 0.05),
      { c: '#3e474b', rough: 0.4, part: mast },
      [q * 1.97, 15.3, -5.45],
      [0, 0, q * 0.145],
    )
    k.add(rod([q * 0.6, 17.6, -5.2], [q * 4.1, 18.3, -5.2], 0.12, 7, 0.06), { ...steel, part: mast })
    for (const x of [2.2, 3.4])
      k.add(rod([q * x, 17.9, -5.2], [q * x, 20.4, -5.2], 0.035, 5), { ...dark, part: mast })
    k.add(rod([q * 4.2, 9.3, 5.2], [q * 5.2, 17.5, 6.4], 0.06, 5, 0.02), dark)
  }
  k.add(box(2.3, 2.4, 0.14, 0.05), { c: '#3e474b', rough: 0.4, part: mast }, [0, 15.3, -7.85], [0.22, 0, 0])
  k.add(
    turned(
      [
        [0, 0.9],
        [0.35, 1.0],
        [0.6, 0.95],
      ],
      20,
    ),
    { ...steel, part: mast },
    [0, 19.4, -5.4],
    [-Math.PI / 2, 0, 0],
  )
  k.add(new T.SphereGeometry(1.0, 20, 14), { c: '#8c9698', rough: 0.45, part: mast }, [0, 20.7, -5.4])
  k.add(rod([0, 21.6, -5.4], [0, 25, -5.4], 0.05, 5), { ...dark, part: mast })
  const bar = radarBar(k, parts, [0, 13.2, -11], 3.2)
  // Funnel block with twin uptakes, canister launchers athwartships, boat bay.
  k.add(block(9.9, 13.6, [2.6, 11.5, 17.5], [1.9, 12.6, 16.9], 0.5), {
    rough: 0.6,
    fit: ['blank', 'roof', 'blank'],
  })
  k.add(block(13.6, 14.3, [1.8, 12.8, 16.7], [1.7, 13, 16.6], 0.5), { c: '#121415', rough: 0.85 })
  for (const q of [-1, 1])
    for (const [i, j] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]) {
      const g = loft([
        oval(-2.6, 0, 0, 0.46, 0.46, 0.46, 5, 16),
        oval(-2.55, 0, 0, 0.5, 0.5, 0.5, 5, 16),
        oval(2.55, 0, 0, 0.5, 0.5, 0.5, 5, 16),
        oval(2.6, 0, 0, 0.46, 0.46, 0.46, 5, 16),
      ])
      k.add(
        g,
        { c: '#545e62', rough: 0.55, crease: 35 },
        [q * (0.4 + i * 0.2), 6.6 + j * 1.05 + 0.4, 7.55 + i * 1.1 + (q > 0 ? 0 : 0)],
        [0, (q * Math.PI) / 2, 0.0],
      )
    }
  k.add(box(9.4, 1.2, 2.3, 0.06), steel, [0, 5.6, 8.2])
  for (const q of [-1, 1]) {
    k.add(
      loft([
        oval(-2.9, 0, 0.3, 0.2, 0.15, 0.2, 2.2, 12),
        oval(-2, 0, 0.1, 0.85, 0.35, 0.45, 2.4, 12),
        oval(2.6, 0, 0, 0.95, 0.35, 0.5, 2.6, 12),
      ]),
      { c: '#2b3134', rough: 0.75 },
      [q * 3.9, 10.6, 19],
    )
    k.add(
      pipe(
        [
          [q * 3.3, 9.9, 18],
          [q * 3.4, 12.6, 18],
          [q * 4.7, 12.8, 18],
        ],
        0.12,
        6,
      ),
      steel,
    )
    railing(
      k,
      [
        [q * 5.35, 4.98, 7.4],
        [q * 5.35, 4.98, 9.6],
      ],
      1,
      1.1,
      steel,
      0.03,
    )
    railing(
      k,
      steps(-28.5, -14, 5).map((z): P3 => [q * (6.1 * plan(z / 42) - 0.15), deck(z) - 0.06, z]),
      1,
      1.8,
      steel,
      0.03,
    )
    railing(
      k,
      steps(23.6, 41, 4).map((z): P3 => [q * (6.1 * plan(z / 42) - 0.12), deck(z) - 0.06, z]),
      0.8,
      1.8,
      steel,
      0.03,
    )
    k.add(box(0.06, 0.4, 0.6, 0.02), { c: q < 0 ? '#ff2a1c' : '#22ff66', rough: 0.3, lamp: 3 }, [
      q * 4.45,
      11,
      -8,
    ])
    for (const z of [-34, -31, 38.5])
      for (const d of [-0.35, 0.35])
        k.add(
          turned(
            [
              [0, 0.17],
              [0.42, 0.16],
              [0.46, 0.22],
              [0.52, 0.2],
            ],
            8,
          ),
          dark,
          [q * (z < 0 ? 2.1 : 4.6), deck(z) - (z < -29 ? 0.8 : 0.06), z + d],
          [-Math.PI / 2, 0, 0],
        )
    k.add(
      turned(
        [
          [-0.3, 0.45],
          [0.3, 0.45],
        ],
        14,
      ),
      dark,
      [q * 1.1, 6.3, -33],
      [0, Math.PI / 2, 0],
    )
  }
  // Hangar door and close-in mount on the hangar roof.
  k.add(box(5.6, 3.7, 0.12, 0.03), { c: '#4a5357', rough: 0.6 }, [0, 6.9, 22.85], [0.14, 0, 0])
  for (let i = 0; i < 6; i++) k.add(box(5.5, 0.07, 0.08, 0.01), dark, [0, 5.4 + i * 0.6, 23.02 - i * 0.084])
  k.add(
    turned(
      [
        [0, 0.9],
        [0.5, 0.85],
        [0.6, 0.6],
      ],
      18,
    ),
    steel,
    [0, 9.9, 19.8],
    [-Math.PI / 2, 0, 0],
  )
  k.add(block(10.4, 11.9, [0.62, 19.1, 20.5], [0.5, 19.3, 20.3], 0.12), steel)
  k.add(new T.SphereGeometry(0.42, 14, 10), { c: '#98a1a3', rough: 0.45 }, [0, 12.15, 19.8])
  for (let i = 0; i < 6; i++)
    k.add(
      rod(
        [Math.cos(i * 1.047) * 0.11, 11.1 + Math.sin(i * 1.047) * 0.11, 19.3],
        [Math.cos(i * 1.047) * 0.11, 11.35 + Math.sin(i * 1.047) * 0.11, 17.6],
        0.035,
        6,
      ),
      { c: '#2a2c2d', rough: 0.4, metal: 0.7 },
    )
  k.add(new T.SphereGeometry(0.14, 8, 6), { c: '#fff4dc', rough: 0.2, lamp: 1, part: mast }, [0, 25.05, -5.4])
  // Main gun: faceted gunhouse as its own object, turned with object.rotation.y.
  k.add(
    turned(
      [
        [0, 1.75],
        [0.35, 1.7],
      ],
      26,
    ),
    steel,
    [0, 5.85, -24.5],
    [-Math.PI / 2, 0, 0],
  )
  const g = new Kit(sheet)
  g.add(block(0.2, 2.5, [1.5, -1.9, 1.9], [0.7, -0.5, 1.4], 0.35), steel)
  g.add(box(0.5, 0.6, 0.9, 0.08), dark, [0, 1.5, -1.55], [0.1, 0, 0])
  g.add(
    turned(
      [
        [-5.6, 0.1],
        [-5.6, 0.14],
        [-5.35, 0.14],
        [-5.33, 0.105],
        [-3.4, 0.12],
        [-3.38, 0.2],
        [-1.6, 0.24],
      ],
      14,
    ),
    { c: '#4b5457', rough: 0.45, metal: 0.45 },
    [0, 1.55, 0],
  )
  g.add(
    turned(
      [
        [-5.602, 0.001],
        [-5.601, 0.1],
      ],
      12,
    ),
    { c: '#040404', rough: 1 },
    [0, 1.55, 0],
  )
  g.add(
    turned(
      [
        [0, 0.3],
        [0.25, 0.28],
        [0.3, 0.15],
      ],
      12,
    ),
    steel,
    [0.35, 2.45, 0.6],
    [-Math.PI / 2, 0, 0],
  )
  return {
    body: k.build(),
    skin: sheet.textures(),
    half: [6.2, 12.6, 45],
    parts,
    pieces: [{ name: 'gun', geometry: g.build(), at: corvetteGun.at }],
    dirt: [0.16, 0, 0.3, 0.7],
    bump: 0.9,
    animate(rig, dt, s) {
      rig.clock[0] = (rig.clock[0] + dt * 2.2) % 6.2831853
      rig.turn(bar, rig.clock[0])
      rig.piece.gun.rotation.x = s.damage > 0.7 ? -0.07 : 0
    },
  }
}
