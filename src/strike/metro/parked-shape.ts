/**
 * Parked car bodies: five silhouettes made of the same triangles, so one instanced draw holds them all. The
 * shape each car takes is looked up in a small texture by the vertex shader. The front looks towards -z, and
 * every silhouette stays inside the ground a parked car covers in the game.
 */
import * as T from 'three'

export const STYLES = ['sedan', 'hatch', 'estate', 'suv', 'mpv'] as const
/** What a vertex is made of. White paint takes the colour of the car. */
export const Kind = { paint: 0, glass: 1, tyre: 2, rim: 3, trim: 4, head: 5, tail: 6, plate: 7 } as const
/** tiny: a few pixels long, seen from the drone. near: the few that fill part of the picture. */
export type Detail = 'tiny' | 'far' | 'near'

type Curve = [number, number][]
type Shape = {
  nose: number
  tail: number
  half: number
  sill: number
  roof: number
  /** Centre line of bonnet and boot, [z, height] from nose to tail */
  deck: Curve
  /** Windscreen foot, roof front, door pillar, roof back, rear window foot */
  cabin: [number, number, number, number, number]
  rails: boolean
}

const SHAPES: Record<(typeof STYLES)[number], Shape> = {
  sedan: {
    nose: -2.18,
    tail: 2.18,
    half: 0.89,
    sill: 0.27,
    roof: 1.45,
    deck: [
      [-2.18, 0.64],
      [-2.0, 0.75],
      [-1.5, 0.84],
      [-0.95, 0.95],
      [1.35, 1.02],
      [1.95, 1.01],
      [2.18, 0.91],
    ],
    cabin: [-0.98, -0.3, 0.36, 0.92, 1.56],
    rails: false,
  },
  hatch: {
    nose: -2.04,
    tail: 2.02,
    half: 0.88,
    sill: 0.27,
    roof: 1.5,
    deck: [
      [-2.04, 0.64],
      [-1.82, 0.78],
      [-0.98, 0.96],
      [1.8, 1.02],
      [2.02, 0.9],
    ],
    cabin: [-0.98, -0.3, 0.42, 1.42, 1.96],
    rails: false,
  },
  estate: {
    nose: -2.18,
    tail: 2.2,
    half: 0.89,
    sill: 0.27,
    roof: 1.5,
    deck: [
      [-2.18, 0.64],
      [-2.0, 0.75],
      [-0.95, 0.95],
      [1.95, 1.02],
      [2.2, 0.92],
    ],
    cabin: [-0.95, -0.28, 0.4, 1.68, 2.12],
    rails: true,
  },
  suv: {
    nose: -2.16,
    tail: 2.14,
    half: 0.91,
    sill: 0.33,
    roof: 1.66,
    deck: [
      [-2.16, 0.76],
      [-1.95, 0.92],
      [-0.95, 1.09],
      [1.9, 1.13],
      [2.14, 0.99],
    ],
    cabin: [-0.96, -0.42, 0.36, 1.62, 2.06],
    rails: true,
  },
  mpv: {
    nose: -2.1,
    tail: 2.16,
    half: 0.9,
    sill: 0.3,
    roof: 1.73,
    deck: [
      [-2.1, 0.72],
      [-1.9, 0.87],
      [-1.45, 1.01],
      [1.9, 1.07],
      [2.16, 0.95],
    ],
    cabin: [-1.45, -0.6, 0.3, 1.86, 2.13],
    rails: false,
  },
}

/** Wheels stand in the same places under every silhouette. */
export const WHEELS = [-1.36, 1.34] as const
export const RADIUS = 0.33
const ARCH = 0.41

type V = [number, number, number]
type Face = { p: [V, V, V]; kind: number; colour: string; group: number }

const COLOURS = {
  [Kind.paint]: '#ffffff',
  [Kind.glass]: '#1c262e',
  [Kind.tyre]: '#111213',
  [Kind.rim]: '#a7abaf',
  [Kind.trim]: '#141517',
  [Kind.head]: '#d3dde2',
  [Kind.tail]: '#7a0f0b',
  [Kind.plate]: '#d9d8cc',
}

const at = (curve: Curve, z: number) => {
  if (z <= curve[0][0]) return curve[0][1]
  for (let i = 1; i < curve.length; i++)
    if (z <= curve[i][0]) {
      const [a, u] = curve[i - 1],
        [b, v] = curve[i]
      return u + ((v - u) * (z - a)) / (b - a)
    }
  return curve[curve.length - 1][1]
}

function makeFaces(shape: Shape, detail: Detail) {
  const faces: Face[] = []
  const { nose, tail, half, sill, roof, deck, cabin } = shape
  const tri = (a: V, b: V, c: V, kind: number, group: number, colour = COLOURS[kind as 0]) =>
    faces.push({ p: [a, b, c], kind, colour, group })
  /** a b c d round the face, anticlockwise from outside */
  const quad = (a: V, b: V, c: V, d: V, kind: number, group: number, colour?: string) => {
    tri(a, b, c, kind, group, colour)
    tri(a, c, d, kind, group, colour)
  }
  // Nose and tail are drawn in a little at the corners.
  const width = (z: number) => half * (0.8 + 0.2 * Math.sqrt(Math.min(1, Math.min(z - nose, tail - z) / 0.2)))
  const sillAt = (z: number) => {
    // The simplest shape has no wheels, so its sides come nearly to the ground and are painted dark below.
    if (detail === 'tiny') return 0.08
    let y = z <= nose || z >= tail ? sill + 0.06 : sill
    if (detail === 'near')
      for (const w of WHEELS) {
        const d = Math.abs(z - w)
        if (d < ARCH - 0.001) y = Math.max(y, RADIUS + Math.sqrt(ARCH * ARCH - d * d))
      }
    return y
  }
  /** Sill to sill over the top, at one place along the car */
  const section = (z: number): V[] => {
    const w = width(z),
      top = at(deck, z),
      belt = top - 0.07,
      y0 = Math.min(sillAt(z), belt - 0.1)
    const low = Math.max(y0 + 0.03, sill + 0.19),
      shoulder = Math.max(low + 0.03, belt - 0.19),
      line = Math.max(shoulder + 0.03, belt)
    const right: V[] =
      detail === 'near'
        ? [
            [w * 0.9, y0, z],
            [w * 0.985, low, z],
            [w, shoulder, z],
            [w * 0.962, line - 0.01, z],
            [w * 0.86, belt + 0.043, z],
            [w * 0.52, top - 0.008, z],
            [0, top, z],
          ]
        : detail === 'far'
          ? [
              [w * 0.9, y0, z],
              [w, shoulder, z],
              [w * 0.93, belt + 0.012, z],
              [0, top, z],
            ]
          : [
              [w * 0.93, y0, z],
              [w * 0.97, belt, z],
              [0, top, z],
            ]
    return [
      ...right,
      ...right
        .slice(0, -1)
        .reverse()
        .map(([x, y]): V => [-x, y, z]),
    ]
  }
  const stations =
    detail === 'near'
      ? [
          nose,
          nose + 0.06,
          nose + 0.16,
          -1.77,
          -1.7,
          -1.55,
          -1.36,
          -1.17,
          -1.02,
          -0.95,
          -0.4,
          0.2,
          0.8,
          0.93,
          1.0,
          1.15,
          1.34,
          1.53,
          1.68,
          1.75,
          tail - 0.12,
          tail - 0.05,
          tail,
        ]
      : detail === 'far'
        ? [nose, nose + 0.14, -0.95, 1.34, tail - 0.12, tail]
        : [nose, nose + 0.2, tail - 0.18, tail]
  const rings = stations.map(section)
  const last = rings[0].length - 1
  for (let i = 0; i < rings.length - 1; i++)
    for (let j = 0; j < last; j++)
      quad(rings[i][j], rings[i][j + 1], rings[i + 1][j + 1], rings[i + 1][j], Kind.paint, 0)
  // Closed at both ends, through a middle column so the ends can be rounded
  const middle = ([, y, z]: V): V => [0, y, z]
  if (detail !== 'near')
    for (let j = 1; j < last; j++) {
      const a = rings[0],
        z = rings[rings.length - 1]
      tri(a[0], a[j + 1], a[j], Kind.paint, 8)
      tri(z[0], z[j], z[j + 1], Kind.paint, 9)
    }
  for (let j = 0; detail === 'near' && j < last / 2; j++)
    for (const s of [j, last - 1 - j]) {
      const a = rings[0],
        z = rings[rings.length - 1],
        right = s < last / 2
      // Anticlockwise from outside on either half
      if (right) {
        quad(a[j], middle(a[j]), middle(a[j + 1]), a[j + 1], Kind.paint, 8)
        quad(z[j], z[j + 1], middle(z[j + 1]), middle(z[j]), Kind.paint, 9)
      } else {
        quad(a[s], middle(a[s]), middle(a[s + 1]), a[s + 1], Kind.paint, 8)
        quad(z[s], z[s + 1], middle(z[s + 1]), middle(z[s]), Kind.paint, 9)
      }
    }

  // ---- the cabin: windscreen, side windows, roof and rear window
  const [c0, c1, bp, r1, r2] = cabin
  const pane = (z: number, y: number, wide: number): V[] => {
    const belt = at(deck, z) - 0.07,
      yr = Math.max(belt + 0.015, y),
      full: V[] = [
        [half * 0.92, belt, z],
        [wide, yr, z],
        [wide * 0.92, yr + 0.028, z],
        [wide * 0.58, yr + 0.055, z],
        [0, yr + 0.068, z],
      ]
    const right =
      detail === 'near'
        ? full
        : detail === 'far'
          ? [full[0], full[1], full[2], full[4]]
          : [full[0], full[2], full[4]]
    return [
      ...right,
      ...right
        .slice(0, -1)
        .reverse()
        .map(([x, y2]): V => [-x, y2, z]),
    ]
  }
  const high = roof - 0.07
  // Each station with what lies between it and the next: windscreen, window, pillar, window, rear window.
  type Bay = 'screen' | 'window' | 'pillar' | 'rear'
  const panes: [V[], Bay][] =
    detail === 'tiny'
      ? [
          [pane(c0, 0, half * 0.86), 'screen'],
          [pane(c1, high, half * 0.73), 'window'],
          [pane(r1, high - 0.01, half * 0.72), 'rear'],
          [pane(r2, 0, half * 0.83), 'rear'],
        ]
      : [
          [pane(c0, 0, half * 0.86), 'screen'],
          // Up close the screen bows a little and runs into the roof without a corner.
          // In the middle shape the pillar between the doors is painted on the glass, not built.
          ...(detail === 'near'
            ? ([
                [pane((c0 + c1) / 2, (at(deck, c0) + high) / 2 - 0.005, half * 0.79), 'screen'],
                [pane(c1, high - 0.035, half * 0.735), 'window'],
                [pane(c1 + 0.17, high + 0.002, half * 0.735), 'window'],
                [pane(bp - 0.05, high + 0.015, half * 0.745), 'pillar'],
                [pane(bp + 0.05, high + 0.015, half * 0.745), 'window'],
                [pane(r1 - 0.17, high, half * 0.725), 'window'],
                [pane(r1, high - 0.035, half * 0.72), 'rear'],
              ] as [V[], Bay][])
            : ([
                [pane(c1, high, half * 0.73), 'window'],
                [pane(r1, high - 0.01, half * 0.72), 'rear'],
              ] as [V[], Bay][])),
          [pane(r2, 0, half * 0.83), 'rear'],
        ]
  const segments = panes[0][0].length - 1
  for (let i = 0; i < panes.length - 1; i++) {
    const [now, bay] = panes[i],
      next = panes[i + 1][0]
    for (let j = 0; j < segments; j++) {
      const side = j === 0 || j === segments - 1,
        frame = detail !== 'tiny' && (j === 1 || j === segments - 2)
      let kind: number = Kind.paint
      if (side) kind = bay === 'rear' ? Kind.paint : bay === 'pillar' ? Kind.trim : Kind.glass
      else if (!frame && (bay === 'screen' || bay === 'rear')) kind = Kind.glass
      // Glass and paint of the cabin are smoothed together.
      quad(now[j], now[j + 1], next[j + 1], next[j], kind, 1)
    }
  }

  // ---- lamps, grille, plates and bumpers, just proud of the two ends
  const front = (
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    kind: number,
    colour?: string,
    proud = 0.008,
  ) => {
    const z = nose - proud
    quad([x0, y0, z], [x0, y1, z], [x1, y1, z], [x1, y0, z], kind, 3, colour)
  }
  const back = (
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    kind: number,
    colour?: string,
    proud = 0.008,
  ) => {
    const z = tail + proud
    quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], kind, 3, colour)
  }
  const n = at(deck, nose),
    t = at(deck, tail),
    wn = width(nose),
    wt = width(tail)
  for (const s of detail === 'tiny' ? [] : [-1, 1]) {
    const span = (a: number, b: number, w: number) =>
      (s < 0 ? [-b * w, -a * w] : [a * w, b * w]) as [number, number]
    front(...span(0.5, 0.91, wn), n - 0.16, n - 0.06, Kind.head)
    back(...span(0.56, 0.94, wt), t - 0.22, t - 0.04, Kind.tail)
    if (detail === 'near') {
      front(...span(0.46, 0.94, wn), n - 0.19, n - 0.04, Kind.trim, undefined, 0.004)
      back(...span(0.6, 0.78, wt), t - 0.2, t - 0.15, Kind.head, undefined, 0.014)
    }
  }
  /** A piece across the middle, in two halves so that it follows the rounded end */
  const across = (
    end: typeof front,
    x: number,
    y0: number,
    y1: number,
    kind: number,
    colour?: string,
    proud?: number,
  ) => {
    end(-x, 0, y0, y1, kind, colour, proud)
    end(0, x, y0, y1, kind, colour, proud)
  }
  if (detail === 'far') {
    front(-wn * 0.42, wn * 0.42, n - 0.19, n - 0.06, Kind.trim)
    back(-wt * 0.86, wt * 0.86, sill + 0.07, sill + 0.19, Kind.trim)
  }
  if (detail === 'near') {
    across(front, wn * 0.42, n - 0.19, n - 0.06, Kind.trim)
    across(front, 0.25, sill + 0.08, sill + 0.19, Kind.plate, undefined, 0.02)
    across(back, 0.26, t - 0.39, t - 0.27, Kind.plate)
    across(back, wt * 0.86, sill + 0.07, sill + 0.19, Kind.trim)
    across(front, wn * 0.86, sill + 0.06, sill + 0.13, Kind.trim, undefined, 0.012)
    // Bright strips across the grille and under the rear window
    for (const y of [n - 0.155, n - 0.105]) across(front, wn * 0.38, y, y + 0.014, Kind.rim, '#777c80', 0.012)
    across(back, wt * 0.5, t - 0.115, t - 0.095, Kind.rim, undefined, 0.012)
  }

  // ---- the dark wheel wells, so that nothing shows through above the tyres
  if (detail === 'near')
    for (const w of WHEELS) {
      const x = half * 0.74,
        y0 = 0.16,
        a = w - ARCH - 0.02,
        b = w + ARCH + 0.02,
        // As high as the arch, but never through the bonnet or boot.
        y1 = Math.min(RADIUS + ARCH + 0.03, at(deck, w) - 0.09),
        ya = Math.min(y1, at(deck, a) - 0.09),
        yb = Math.min(y1, at(deck, b) - 0.09)
      for (const [p, q, yp, yq] of [
        [a, w, ya, y1],
        [w, b, y1, yb],
      ]) {
        quad([x, y0, p], [x, yp, p], [x, yq, q], [x, y0, q], Kind.trim, 4, '#08090a')
        quad([-x, y0, q], [-x, yq, q], [-x, yp, p], [-x, y0, p], Kind.trim, 4, '#08090a')
      }
      quad([-x, y0, a], [-x, ya, a], [x, ya, a], [x, y0, a], Kind.trim, 4, '#08090a')
      quad([x, y0, b], [x, yb, b], [-x, yb, b], [-x, y0, b], Kind.trim, 4, '#08090a')
    }

  // ---- wheels
  if (detail !== 'tiny')
    for (const z of WHEELS)
      for (const side of [-1, 1]) {
        const outer = side * 0.915,
          inner = side * 0.7
        const point = (x: number, r: number, i: number, of: number): V => {
          const a = (i / of) * Math.PI * 2
          return [x, RADIUS + Math.sin(a) * r, z + Math.cos(a) * r]
        }
        /** Faces the outside of the car */
        const disc = (x: number, r: number, of: number, kind: (i: number) => number, group: number) => {
          const centre: V = [x, RADIUS, z]
          for (let i = 0; i < of; i++) {
            const p = point(x, r, i, of),
              q = point(x, r, i + 1, of),
              k = kind(i)
            side > 0 ? tri(centre, q, p, k, group) : tri(centre, p, q, k, group)
          }
        }
        // The middle shape's rim is painted on the tyre by the shader.
        if (detail === 'far') {
          disc(outer, RADIUS, 6, () => Kind.tyre, 5)
          // The tyre's width, or the wheel would be a stick seen from ahead or astern.
          const [p, q] = side > 0 ? [inner, outer] : [outer, inner]
          const a: V = [p, 0.02, z],
            b: V = [q, 0.02, z],
            c: V = [q, 0.58, z],
            d: V = [p, 0.58, z]
          z > 0 ? quad(a, b, c, d, Kind.tyre, 7) : quad(b, a, d, c, Kind.tyre, 7)
          continue
        }
        const of = 16,
          rim = 0.222
        for (let i = 0; i < of; i++) {
          const a = point(inner, RADIUS, i, of),
            b = point(outer - side * 0.03, RADIUS, i, of),
            c = point(outer - side * 0.03, RADIUS, i + 1, of),
            d = point(inner, RADIUS, i + 1, of),
            // Shoulder and sidewall
            e = point(outer, RADIUS - 0.035, i, of),
            f = point(outer, RADIUS - 0.035, i + 1, of),
            g = point(outer, rim, i, of),
            h = point(outer, rim, i + 1, of)
          const band = (p: V, q: V, r: V, s: V, group: number) =>
            side > 0 ? quad(p, q, r, s, Kind.tyre, group) : quad(s, r, q, p, Kind.tyre, group)
          band(a, b, c, d, 5)
          band(b, e, f, c, 5)
          band(e, g, h, f, 7)
          // The rim's bright lip, standing round the face
          const l = point(outer, rim, i, of),
            m = point(outer, rim, i + 1, of),
            o = point(outer - side * 0.012, rim - 0.028, i, of),
            q = point(outer - side * 0.012, rim - 0.028, i + 1, of)
          side > 0 ? quad(l, o, q, m, Kind.rim, 6) : quad(m, q, o, l, Kind.rim, 6)
        }
        // Five spokes: every third slice is the dark gap's neighbour.
        disc(outer - side * 0.035, rim - 0.026, 15, (i) => (i % 3 === 2 ? Kind.trim : Kind.rim), 6)
        disc(outer - side * 0.02, 0.062, 8, () => Kind.rim, 7)
      }

  // ---- mirrors and roof rails
  const box = (x: V, size: V, kind: number, group: number) => {
    const [a, b, c] = x,
      [w, h, d] = [size[0] / 2, size[1] / 2, size[2] / 2]
    const p = (i: number, j: number, k: number): V => [a + i * w, b + j * h, c + k * d]
    quad(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), kind, group)
    quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1), kind, group)
    quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1), kind, group)
    quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), kind, group)
    quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), kind, group)
    quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1), kind, group)
  }
  if (detail === 'near')
    for (const side of [-1, 1]) {
      const z = c0 + 0.26,
        y = at(deck, z) - 0.02
      box([side * (half + 0.06), y + 0.055, z], [0.15, 0.11, 0.13], Kind.paint, 10)
      box([side * (half - 0.01), y, z], [0.09, 0.035, 0.06], Kind.trim, 11)
      // Door handles
      for (const hz of [0.14, 1.1])
        box([side * (half * 0.985), at(deck, hz) - 0.15, hz], [0.022, 0.028, 0.17], Kind.rim, 11)
      // Roof rails, folded away inside the roof where the silhouette has none
      const rz0 = c1 + 0.16,
        rz1 = r1 - 0.14
      box(
        shape.rails ? [side * half * 0.6, roof + 0.035, (rz0 + rz1) / 2] : [side * half * 0.3, roof - 0.2, 0.3],
        shape.rails ? [0.05, 0.035, rz1 - rz0] : [0, 0, 0],
        Kind.trim,
        12,
      )
    }
  // Seen from above, nose and tail are rounded: the corners are drawn back towards the middle of the car.
  const ease = (a: number, b: number, x: number) => {
    const k = Math.min(1, Math.max(0, (x - a) / (b - a)))
    return k * k * (3 - 2 * k)
  }
  for (const f of faces)
    f.p = f.p.map(([x, y, z]): V => {
      const u = Math.min(1, Math.abs(x) / width(Math.min(tail, Math.max(nose, z)))) ** 2.4
      return [x, y, z + u * (0.15 * (1 - ease(nose, nose + 0.55, z)) - 0.09 * ease(tail - 0.45, tail, z))]
    }) as Face['p']
  return faces
}

export type CarShape = {
  geometry: T.BufferGeometry
  /** One row of places and one of normals for every silhouette */
  shapes: T.DataTexture
  vertices: number
  triangles: number
}

export function makeCarShape(detail: Detail): CarShape {
  const styles = STYLES.map((s) => makeFaces(SHAPES[s], detail))
  const count = styles[0].length
  const point = (p: V) => `${p[0].toFixed(4)},${p[1].toFixed(4)},${p[2].toFixed(4)}`
  // Smooth where neighbouring faces of one part meet at a gentle angle, sharp elsewhere.
  const normals = styles.map((faces) => {
    const flat = faces.map(({ p: [a, b, c] }) => {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
        v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
      return new T.Vector3(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
    })
    const unit = flat.map((n) => n.clone().normalize())
    const touching = new Map<string, number[]>()
    faces.forEach((f, i) =>
      f.p.forEach((p) => {
        const key = `${f.group}:${point(p)}`
        const list = touching.get(key)
        list ? list.push(i) : touching.set(key, [i])
      }),
    )
    const sum = new T.Vector3()
    return faces.map((f, i) =>
      f.p.map((p) => {
        sum.set(0, 0, 0)
        for (const j of touching.get(`${f.group}:${point(p)}`)!)
          if (unit[i].dot(unit[j]) > 0.62) sum.add(flat[j])
        if (sum.lengthSq() < 1e-12) sum.set(0, 1, 0)
        return sum.normalize().toArray() as V
      }),
    )
  })
  // Corners that are alike under every silhouette are stored once.
  const found = new Map<string, number>(),
    corners: [number, number][] = [],
    index: number[] = []
  for (let i = 0; i < count; i++)
    for (let k = 0; k < 3; k++) {
      let key = `${styles[0][i].kind}${styles[0][i].colour}`
      for (let s = 0; s < styles.length; s++) {
        const n = normals[s][i][k]
        key += `|${point(styles[s][i].p[k])},${n[0].toFixed(2)},${n[1].toFixed(2)},${n[2].toFixed(2)}`
      }
      let v = found.get(key)
      if (v === undefined) {
        found.set(key, (v = corners.length))
        corners.push([i, k])
      }
      index.push(v)
    }
  const n = corners.length,
    rows = STYLES.length * 2,
    data = new Float32Array(n * rows * 4),
    position = new Float32Array(n * 3),
    normal = new Float32Array(n * 3),
    colour = new Float32Array(n * 3),
    kind = new Float32Array(n),
    tone = new T.Color(),
    box = new T.Box3(),
    p = new T.Vector3()
  corners.forEach(([i, k], v) => {
    for (let s = 0; s < styles.length; s++) {
      data.set(styles[s][i].p[k], (s * 2 * n + v) * 4)
      data.set(normals[s][i][k], ((s * 2 + 1) * n + v) * 4)
      box.expandByPoint(p.set(...styles[s][i].p[k]))
    }
    const face = styles[0][i]
    position.set(face.p[k], v * 3)
    normal.set(normals[0][i][k], v * 3)
    tone.set(face.colour).toArray(colour, v * 3)
    kind[v] = face.kind
  })
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(position, 3))
  geometry.setAttribute('normal', new T.BufferAttribute(normal, 3))
  geometry.setAttribute('color', new T.BufferAttribute(colour, 3))
  geometry.setAttribute('kind', new T.BufferAttribute(kind, 1))
  geometry.setIndex(index)
  geometry.boundingBox = box
  geometry.boundingSphere = box.getBoundingSphere(new T.Sphere())
  const shapes = new T.DataTexture(data, n, rows, T.RGBAFormat, T.FloatType)
  shapes.needsUpdate = true
  return { geometry, shapes, vertices: n, triangles: count }
}
