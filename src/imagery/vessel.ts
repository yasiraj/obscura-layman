import * as T from 'three'
import type { Entity } from '../model'
import { Fabricator } from './fabrication'
import { dimensions, hullHalfWidth } from './simulation'

const white = '#e6e1d4',
  offwhite = '#c7c8c2',
  steel = '#7e8180',
  shadow = '#353836',
  black = '#191c21',
  windows = '#233743',
  blue = '#172f50',
  orange = '#de4d1e',
  safety = '#e09e39',
  iron = '#633933'
const sides = [-1, 1] as const

/** Loft matched sections across the waterline. A rounded bilge and forecastle
 * maintain the silhouette at a shallow camera angle and during a roll. */
function hull(f: Fabricator, e: Entity) {
  const { length: L, beam: B, deck: D } = dimensions(e)
  const rescue = e.photo === 'rescue',
    ferry = e.photo === 'ferry'
  const side = (
    { meridian: '#152743', bulk: '#853731', ferry: '#f0eeed', rescue: '#d84c22', tanker: '#1a2631' } as Record<
      string,
      string
    >
  )[e.photo!]
  const below = rescue ? '#272a2d' : ferry ? '#17507d' : '#873427'
  const top = rescue
    ? '#767b74'
    : ferry
      ? '#839197'
      : e.photo === 'tanker'
        ? '#ab5839'
        : e.photo === 'bulk'
          ? '#934f3c'
          : '#6a6f68'
  const edge = ferry ? '#0b4a78' : rescue ? '#202224' : '#989386'
  const deck = (q: number) =>
    D * (1 + 0.19 * Math.max(0, (-q - 0.66) / 0.34) ** 2 + 0.038 * Math.max(0, (q - 0.88) / 0.12))
  const N = 112
  const vertices: number[] = [],
    colors: number[] = [],
    uv: number[] = []
  type V = [number, number, number]
  const surface = (p: V, r: V, u: V, v: V, tint: string, ix: number, iy: number) => {
    const color = new T.Color(tint)
    for (const point of [p, r, v, r, u, v]) {
      vertices.push(...point)
      const light = (0.78 + 0.22 * Math.min(1, Math.max(0.1, point[1] / D) * 1.5)) * (0.98 + f.rand() * 0.035)
      colors.push(color.r * light, color.g * light, color.b * light)
      uv.push((ix + (point === r || point === u ? 1 : 0)) / N, iy + (point === u || point === v ? 1 : 0))
    }
  }
  const ring = (q: number, sign: number): V[] => {
    const z = L * 0.5 * q,
      y = deck(q),
      width = B * 0.5 * hullHalfWidth(q) * sign
    const taper = Math.pow(Math.abs(q), 6)
    return [
      [0, -D * 0.61, z * (1 - taper * 0.092)],
      [width * 0.78, -D * 0.45, z * (1 - taper * 0.072)],
      [width * (1 - 0.19 * taper), 0, z * (1 - taper * 0.043)],
      [width * (1 - 0.162 * taper), D * (rescue ? 0.22 : ferry ? 0.56 : 0.118), z * (1 - taper * 0.035)],
      [width, y - (rescue ? 0.31 : ferry ? 0.38 : 0.18), z],
      [width * 1.002, y, z],
      [0, y, z],
    ]
  }
  for (const sign of sides) {
    for (let i = 0; i < N; i++) {
      const q = (2 * i) / N - 1,
        next = (2 * (i + 1)) / N - 1
      const a = ring(q, sign),
        b = ring(next, sign)
      for (let j = 0; j < a.length - 1; j++) {
        const c = j < 3 ? below : j === 3 ? side : j === 4 ? edge : top
        if (sign === 1) surface(a[j], a[j + 1], b[j + 1], b[j], c, i, j)
        else surface(a[j], b[j], b[j + 1], a[j + 1], c, i, j)
      }
      if (i % 4 === 0) {
        const n = ring((2 * (i + 4)) / N - 1, sign)
        const h = rescue ? 0.73 : 1.09
        f.rail(a[5], n[5], h, rescue ? steel : offwhite, rescue ? 1 : 3)
      }
    }
  }
  const a = ring(1, 1),
    b = ring(1, -1)
  for (let j = 0; j < 5; j++) surface(b[j], a[j], a[j + 1], b[j + 1], j < 3 ? below : side, N, j)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.computeVertexNormals()
  // Weathering is procedural in hull coordinates. The land and vessel textures
  // never slide as the camera moves.
  const mat = new T.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.74,
    metalness: 0.085,
    side: T.DoubleSide,
    vertexColors: true,
    flatShading: false,
  })
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 shipPoint;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nshipPoint=position;')
    shader.fragmentShader =
      'varying vec3 shipPoint;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
    #include <color_fragment>
    vec3 p=shipPoint;
    float streak=sin(p.z*14.1)*sin(p.z*5.2+sin(p.z*11.3));
    float wear=sin(p.x*8.7+p.z*2.6+sin(p.y*3.0))*sin(p.x*4.5+p.z*20.4);
    float plates=step(0.973,fract(p.z*.19))*0.096 + step(0.97,fract(p.y*.57))*0.052;
    diffuseColor.rgb*=vec3(1.0+streak*.029+wear*.045-plates);
    diffuseColor.rgb+=vec3(.056,.023,.008)*pow(max(0.,streak),6.)*.62*smoothstep(0.,6.,p.y);`,
      )
  }
  const mesh = new T.Mesh(geometry, mat)
  mesh.name = 'Hull'
  mesh.castShadow = mesh.receiveShadow = true
  f.root.add(mesh)
  // Raised rim, bitts, winches, chain hawse and anchors.
  for (const k of sides) {
    if (!rescue && !ferry) {
      const q = -0.815
      const x = (k * hullHalfWidth(q) * B) / 2
      f.oval(x, D * 0.824, L * q * 0.5, 0.66, 2.05, 2.6, black)
      f.oval(x * 1.008, D * 0.86, L * q * 0.5, 0.71, 0.95, 1.38, steel)
      f.label(
        e.name.replace(/^MV /, ''),
        k * (B * 0.5 + 0.025),
        D * 0.724,
        -L * 0.225,
        Math.min(16, L * 0.07),
        1.92,
        k === 1 ? 'right' : 'left',
      )
    }
    for (const q of [-0.91, -0.862, -0.81, 0.815, 0.924]) {
      const x = k * hullHalfWidth(q) * B * 0.32,
        y = deck(q),
        z = (q * L) / 2,
        r = rescue ? 0.125 : 0.52
      f.box(x, y + r * 0.22, z, r * 2.3, r * 0.48, r * 3.7, steel)
      for (const t of sides) {
        f.pipe(x, y + r * 0.91, z + t * r, r * 0.62, r * 1.6, shadow)
        f.pipe(x, y + r * 1.77, z + t * r, r * 0.79, r * 0.21, black)
      }
    }
  }
  if (!rescue && !ferry) {
    for (const k of sides) {
      f.box(k * 2.15, deck(-0.861) + 0.5, -0.43 * L, 2.6, 1.17, 3.6, shadow)
      f.box(k * 2.15, deck(-0.861) + 1.28, -0.43 * L, 2.1, 0.39, 3.2, steel)
      f.beam(
        [k * 2.25, deck(-0.86) + 1.24, -0.43 * L],
        [k * 1.51, deck(-0.948) + 0.32, -0.474 * L],
        0.21,
        black,
      )
    }
    f.pipe(0, deck(-0.934) + 5.3, -0.467 * L, 0.215, 10.8, white)
    f.pipe(0, deck(-0.934) + 11.4, -0.467 * L, 0.105, 2.8, black)
    for (let i = 0; i < 3; i++)
      f.box(0, deck(-0.934) + 6.2 + i * 2, -0.467 * L, 3.7 - i * 0.57, 0.14, 0.3, white)
  }
}
function radar(f: Fabricator, y: number, z: number, k: number) {
  const h = 9.2 * k
  for (const a of sides) {
    f.beam([a * 1.46 * k, y, z], [a * 0.35 * k, y + h * 0.91, z], 0.14 * k, white)
    for (let i = 1; i < 8; i++)
      f.beam(
        [a * 1.04 * k * (1 - (i - 1) / 11), y + (h * (i - 1)) / 9, z],
        [-a * 1.04 * k * (1 - i / 11), y + (h * i) / 9, z],
        0.04 * k,
        white,
      )
  }
  for (let i = 0; i < 3; i++) {
    const base = y + h * (0.47 + i * 0.212)
    f.box(0, base, z, (8 - i * 1.5) * k, 0.23 * k, 0.69 * k, white)
    for (const a of sides) f.pipe(a * (3.6 - i * 0.75) * k, base + 0.9 * k, z, 0.046 * k, 1.93 * k, black)
  }
  f.pipe(0, y + h * 0.73, z, 0.15 * k, h * 1.5, white)
  f.pipe(0, y + h * 1.23, z, 0.087 * k, h * 0.56, black)
  f.box(0, y + h, z, 4.6 * k, 0.34 * k, 0.61 * k, offwhite, 'block', [0, 0.61, 0])
  for (const a of sides) {
    f.pipe(a * 3.08 * k, y + h * 0.15, z, 0.21 * k, h * 0.31, steel)
    f.oval(a * 3.08 * k, y + h * 0.36, z, 1.54 * k, 1.64 * k, 1.54 * k, white)
  }
}
function cabin(
  f: Fabricator,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  count: number,
  tint = white,
  glass = windows,
) {
  f.box(x, y + h * 0.49, z, w, h, d, tint)
  f.box(x, y + h, z, w + 0.34, h * 0.078, d + 0.51, offwhite)
  const step = (w - 0.45) / count
  for (const a of sides) {
    for (let i = 0; i < count; i++)
      f.box(
        x + (i + 0.5 - count * 0.5) * step,
        y + h * 0.604,
        z + a * d * 0.502,
        step * 0.874,
        h * 0.42,
        0.09,
        glass,
        'glass',
      )
    const n = Math.max(2, Math.round(d / step))
    for (let i = 0; i < n; i++)
      f.box(
        x + a * w * 0.502,
        y + h * 0.604,
        z + ((i + 0.5 - n * 0.5) * d) / n,
        0.082,
        h * 0.42,
        (d / n) * 0.84,
        glass,
        'glass',
      )
  }
}
function bridge(f: Fabricator, e: Entity) {
  const { length: L, beam: B, deck: D } = dimensions(e)
  const z = L * (e.photo === 'meridian' ? 0.362 : 0.348),
    w = B * 0.69,
    d = Math.min(17, L * 0.093)
  const height = e.photo === 'meridian' ? 20.5 : 15.8
  const floors = Math.round(height / 3.1)
  f.box(0, D + height * 0.5, z, w, height, d, white)
  f.box(0, D + height + 0.29, z, w + 0.81, 0.67, d + 1.87, offwhite)
  for (const a of sides) {
    for (let i = 0; i < floors; i++) {
      const y = D + ((i + 0.63) * height) / floors
      for (let j = 0; j < 7; j++) {
        const x = ((j - 3) * w) / 8
        f.box(x, y, z + a * (d * 0.5 + 0.021), 0.86, 0.88, 0.12, windows, 'glass')
      }
      for (let j = 0; j < 4; j++) f.box(a * w * 0.501, y, z + (j - 1.5) * 3, 0.16, 0.94, 0.88, windows, 'glass')
      f.box(a * (w / 2 - 0.25), y - 1.35, z + 1.2, 2.84, 0.22, d + 2.42, offwhite)
      f.rail(
        [a * (w / 2 + 1.13), y - 1.24, z - d * 0.44],
        [a * (w / 2 + 1.13), y - 1.24, z + d * 0.59],
        0.93,
        white,
        5,
      )
      f.beam(
        [a * (w * 0.5 + 0.31), y - 1.32, z + d * 0.24],
        [a * (w * 0.5 + 0.31), y + height / floors - 1.32, z + d * 0.478],
        0.37,
        steel,
      )
    }
    f.beam(
      [a * (w * 0.5 - 0.1), D + height - 5, z - d * 0.32],
      [a * (B * 0.46), D + height, z - d * 0.32],
      0.29,
      offwhite,
    )
    // Enclosed orange lifeboat, davits and canopy.
    const xx = a * B * 0.427,
      yy = D + 5.9,
      zz = z + 6.7
    f.oval(xx, yy, zz, 3.95, 3.35, 10.6, orange)
    f.oval(xx, yy + 0.95, zz - 0.43, 3.26, 1.96, 6.29, '#e87c32')
    f.box(xx, yy + 1.41, zz - 2.51, 2.64, 0.63, 0.51, windows, 'glass')
    for (const j of sides) {
      f.beam([a * w * 0.5, yy - 3.15, zz + j * 4], [xx, yy + 2.32, zz + j * 4], 0.18, offwhite)
      f.beam([xx, yy + 0.5, zz + j * 4], [xx, yy + 2.32, zz + j * 4], 0.057, black)
    }
  }
  const y = D + height + 0.63
  f.box(0, y + 0.13, z - 2.3, B * 1.035, 0.71, 10.74, white)
  cabin(f, 0, y + 0.49, z - 3.43, w * 1.09, 3.8, 9.72, 15)
  for (const a of sides) {
    const ax = a * (B * 0.511)
    f.rail([ax, y + 0.5, z - 7.5], [ax, y + 0.5, z + 3], 1.08, white, 4)
    f.box(ax * 0.91, y + 1.17, z - 6.24, 2, 1.51, 1.39, white)
    f.box(ax * 0.91, y + 2.03, z - 6.24, 1.78, 0.25, 0.71, windows)
    for (let j = 0; j < 5; j++)
      f.pipe(a * (2.6 + j * 1.91), y + 6.6 + (j % 2), z + 1.1, 0.048, 5.5 + (j % 2) * 2, black)
  }
  radar(f, y + 4.35, z - 3.8, 1.09)
  const stack = z + d * 0.71
  f.box(0, D + height * 0.44, stack, 10.7, height * 0.92, 8.7, white)
  f.box(0, D + height * 0.97, stack, 8.32, height * 0.38, 7.23, blue)
  f.box(0, D + height * 1.027, stack, 8.39, height * 0.07, 7.36, orange)
  f.box(0, D + height * 1.155, stack, 8.36, height * 0.15, 7.29, black)
  for (let i = 0; i < 5; i++) {
    f.pipe((i - 2) * 1.373, D + height * 1.24, stack + (i % 2) * 2 - 0.9, 0.593, 1.96 + (i % 3) * 0.83, black)
    f.pipe(
      (i - 2) * 1.373,
      D + height * 1.24 + 1.03 + (i % 3) * 0.41,
      stack + (i % 2) * 2 - 0.9,
      0.417,
      0.21,
      shadow,
    )
  }
  f.pipe(0, D + 3.39, L * 0.488, 0.108, 6.66, white)
  f.box(0, D + 5.92, L * 0.488 + 1.24, 0.081, 1.48, 2.48, blue)
  f.box(0, D + 5.69, L * 0.488 + 1.24, 0.085, 0.39, 2.49, '#29a5a1')
}

function deckEquipment(f: Fabricator, e: Entity) {
  const { deck: D, beam: B, length: L } = dimensions(e)
  // Exposed afterdeck and machinery access. The high fairlead blocks are
  // paired with low chocks, tugger winches and cable drums on each quarter.
  for (const a of sides) {
    const z = L * 0.436
    for (const j of [0, 1, 2]) {
      const x = a * (2.36 + j * B * 0.114),
        p = z + (j === 1 ? 0.022 : 0) * L
      f.box(x, D + 0.37, p, 2.99, 0.64, 3.9, shadow)
      f.beam([x - 1.21, D + 1.47, p], [x + 1.2, D + 1.47, p], 0.87, '#67665e')
      for (const k of sides) f.beam([x + k * 0.93, D + 1.47, p], [x + k * 1.14, D + 1.47, p], 1.14, offwhite)
      for (let j = -4; j <= 4; j++)
        f.beam([x + 0.176 * j - 0.032, D + 1.47, p], [x + 0.176 * j + 0.035, D + 1.47, p], 0.93, iron)
    }
    f.box(a * B * 0.24, D + 1.039, L * 0.468, 4.53, 2.17, 2.29, offwhite)
    f.box(a * B * 0.24, D + 2.18, L * 0.468, 4.63, 0.247, 2.49, white)
    f.rail([a * B * 0.218, D + 0.2, L * 0.496], [a * B * 0.03, D + 0.2, L * 0.496], 1.21, offwhite, 3)
    for (let j = 0; j < 4; j++) {
      const x = (2.13 + j * 0.34) * a
      f.beam([x, D + 0.82, L * 0.417], [x, D + 0.82, L * 0.454], 0.136, steel)
      f.beam([x, D + 0.82, L * 0.454], [x + a * 1.27, D + 0.82, L * 0.471], 0.136, steel)
    }
    f.pipe(a * B * 0.436, D + 2.04, L * 0.322, 0.394, 4.09, white)
    for (let j = 0; j < 19; j++) {
      const zz = (-0.336 + 0.0344 * j) * L
      const pos = a * B * 0.489
      f.box(pos, D + 0.524, zz, 0.49, 1.18, 0.898, steel)
      f.box(pos, D + 1.18, zz, 0.59, 0.183, 1.013, offwhite)
      f.box(a * B * 0.502, D + 0.45, zz, 0.037, 0.512, 0.484, black)
      if (j % 4 === 0) f.oval(a * B * 0.507, D + 0.683, zz - 2, 0.117, 0.768, 0.768, orange)
    }
    const rail = a * B * 0.347
    f.rail([rail, D + 0.185, L * 0.412], [rail, D + 0.185, L * 0.466], 0.91, offwhite, 6)
    for (let j = 0; j < 3; j++) {
      const b = a * (1.21 + j * 0.57)
      f.beam([b, D * 1.077, -L * 0.396], [b, D * 1.185, -L * 0.469], 0.102, steel)
      f.oval(a * (1.83 + j * 1.2), D * 1.24, -L * 0.417, 1.58, 1.44, 1.72, offwhite)
    }
    f.beam([0, D * 1.163 + 8.17, -0.467 * L], [a * 3.98, D * 1.086, -0.417 * L], 0.031, black)
    f.beam([a * 0.4, D * 1.163 + 9.21, -0.467 * L], [a * 4.48, D * 1.141, -0.463 * L], 0.035, black)
    for (let j = 0; j < 4; j++) {
      const y = D + 1.32 + j * 0.29
      f.beam([a * B * 0.394, y, L * 0.288], [a * B * 0.394, y, L * 0.429], 0.116, offwhite)
    }
  }
}
function cargo(f: Fabricator, e: Entity) {
  const { deck: D, beam: B } = dimensions(e)
  const colors = [
    '#862c22',
    '#aa442d',
    '#a04730',
    '#81362e',
    '#b44b31',
    '#82362a',
    '#b55135',
    '#91533e',
    '#30465e',
    '#2b4569',
    '#2d5377',
    '#273f61',
    '#db9539',
    '#c47936',
    '#b9b4a3',
    '#65584a',
    '#96422b',
    '#19434a',
  ]
  const counts = [3, 4, 4, 5, 4, 5, 4, 4, 5, 5, 4, 4, 4, 5, 5, 4]
  for (let i = 0; i < 16; i++) {
    const z = -107.1 + i * 12.76
    const count = i === 0 ? 8 : i < 3 ? 10 : 12
    f.box(0, D + 0.47, z, count * 2.49 + 0.26, 0.93, 12.38, shadow)
    for (let j = 0; j < count; j++) {
      const x = (j - (count - 1) * 0.5) * 2.494
      const high = Math.max(2, counts[i] - (f.rand() > 0.86 ? 1 : 0) - (f.rand() > 0.93 ? 1 : 0))
      for (let level = 0; level < high; level++) {
        const col = new T.Color(colors[Math.floor(f.rand() * colors.length)])
        col.multiplyScalar((0.94 + f.rand() * 0.22) * (level === high - 1 ? 1.04 : 0.92))
        f.box(x, D + 2.31 + level * 2.627, z, 2.43, 2.584, 12.156, col, 'cargo')
      }
      for (const side of sides)
        if (j === 0 || j === count - 1) {
          f.box(x, D + 1.17 + high * 1.23, z + side * 6.12, 0.096, high * 2.51, 0.1, steel)
        }
    }
    for (const sign of sides) {
      if (i > 1) {
        f.box(sign * (B * 0.47), D + 0.45, z, 0.6, 0.92, 12.4, offwhite)
        for (const a of sides) {
          f.pipe(sign * B * 0.475, D + 1.03, z + 5.37 * a, 0.15, 2.18, offwhite)
        }
      }
    }
  }
  for (let i = 0; i < 2; i++) f.box((i - 0.5) * 9, D + 1.59, 89, 8, 3.2, 4.48, offwhite)
}
function dryBulk(f: Fabricator, e: Entity) {
  const { length: L, beam: B, deck: D } = dimensions(e)
  const step = (L * 0.624) / 5
  for (let i = 0; i < 5; i++) {
    const z = step * (i - 2) - L * 0.064
    f.box(0, D + 0.66, z, B * 0.712, 1.32, step * 0.87, iron)
    f.box(0, D + 1.49, z, B * 0.732, 0.48, step * 0.89, '#99432d')
    for (let j = -4; j <= 4; j++) f.box(j * B * 0.076, D + 1.76, z, 0.132, 0.164, step * 0.87, iron)
    f.box(0, D + 1.75, z, B * 0.732, 0.111, 0.19, shadow)
    if (i === 4) break
    const p = z + step * 0.5
    f.pipe(0, D + 6.24, p, 1.42, 12.64, '#c8aa75')
    f.box(0, D + 14.1, p, 3.88, 4.36, 4.61, '#e0bc83')
    f.box(1.74, D + 14.6, p - 1, 1.4, 2.33, 2.64, white)
    f.box(1.74, D + 14.87, p - 2.31, 1.32, 1.07, 0.11, windows)
    f.pipe(0, D + 17.5, p, 0.39, 6.48, offwhite)
    const dir = i % 2 === 0 ? -1 : 1
    for (const a of sides) {
      f.beam([a * 1.26, D + 14, p], [a * 0.34, D + 11, p + dir * step * 0.827], 0.34, '#efcc8c')
      f.beam([0, D + 20.1, p], [a * 0.34, D + 11, p + dir * step * 0.827], 0.046, black)
    }
  }
}
function tanker(f: Fabricator, e: Entity) {
  const { length: L, beam: B, deck: D } = dimensions(e)
  for (const a of sides) {
    for (let j = 0; j < 4; j++)
      f.beam(
        [a * (1.95 + j * 0.86), D + 1.41, -0.33 * L],
        [a * (1.95 + j * 0.86), D + 1.41, L * 0.28],
        j === 1 ? 0.39 : 0.27,
        j < 2 ? '#bf613a' : '#d9bc8c',
      )
    for (let i = 0; i < 10; i++) {
      const z = (i - 5) * L * 0.063
      f.box(a * B * 0.28, D + 0.37, z, 9.774, 0.76, 4.72, '#904931')
      f.pipe(a * B * 0.269, D + 0.93, z, 1.04, 0.61, white)
      f.pipe(a * B * 0.269, D + 1.33, z, 0.81, 0.23, orange)
      f.beam([a * 2.5, D + 1.78, z], [a * B * 0.376, D + 1.78, z], 0.16, offwhite)
      f.pipe(a * B * 0.38, D + 1.63, z, 0.201, 3.31, iron)
      f.pipe(a * B * 0.38, D + 3.41, z, 0.41, 0.35, safety)
    }
    f.rail([a * 1.15, D + 3.38, -L * 0.36], [a * 1.15, D + 3.38, L * 0.29], 1.07, white, 48)
    f.pipe(a * B * 0.31, D + 7.04, -0.112 * L, 0.43, 14.6, offwhite)
    f.beam([a * B * 0.31, D + 12.87, -0.112 * L], [a * B * 0.37, D + 7.74, -0.213 * L], 0.375, orange)
    f.beam([a * B * 0.31, D + 14.18, -0.112 * L], [a * B * 0.37, D + 7.74, -0.213 * L], 0.07, black)
  }
  f.box(0, D + 3.28, -L * 0.035, 2.42, 0.36, L * 0.65, steel)
  for (let j = -6; j < 6; j++) f.box(0, D + 1.68, j * L * 0.05, 1.61, 3.4, 0.282, offwhite)
}
function ferry(f: Fabricator, e: Entity) {
  const { length: L, beam: B, deck: D } = dimensions(e)
  cabin(f, 0, D, -L * 0.028, B * 0.887, 3.66, L * 0.758, 11)
  f.box(0, D + 3.88, -L * 0.025, B * 0.948, 0.56, L * 0.775, white)
  cabin(f, 0, D + 4.15, -L * 0.079, B * 0.746, 3.3, L * 0.551, 10)
  cabin(f, 0, D + 7.56, -L * 0.231, B * 0.639, 3.08, L * 0.163, 9)
  for (const a of sides) {
    f.rail([a * B * 0.353, D + 7.71, -L * 0.35], [a * B * 0.353, D + 7.71, L * 0.171], 0.91, offwhite, 19)
    for (const i of [-1, 0, 1]) {
      f.oval(a * B * 0.394, D + 4.98, L * (0.122 + i * 0.082), 1.7, 1.52, 5.49, orange)
      f.oval(a * B * 0.394, D + 5.26, L * (0.122 + i * 0.082), 1.32, 1.29, 4.67, white)
    }
    for (let j = 0; j < 10; j++)
      f.pipe(a * B * 0.437, D + 2.16, -L * 0.336 + j * 0.068 * L, 0.12, 3.31, offwhite)
    f.box(a * B * 0.321, D + 9.022, -L * 0.244, 1.83, 1.07, L * 0.116, white)
    f.box(a * B * 0.321, D + 9.834, -L * 0.244, 1.94, 0.67, L * 0.121, windows, 'glass')
  }
  f.box(0, D + 10.79, -L * 0.231, B * 0.697, 0.35, L * 0.178, white)
  radar(f, D + 11.01, -L * 0.196, 0.714)
  for (const a of sides) {
    f.box(a * 3.1, D + 8.77, L * 0.115, 3.71, 4.71, 5.21, '#194879')
    f.box(a * 3.1, D + 11.29, L * 0.115, 3.63, 0.583, 5.26, black)
    f.rail([a * B * 0.413, D + 4.13, -L * 0.38], [a * B * 0.413, D + 4.13, L * 0.337], 1.19, white, 22)
    for (let j = 0; j < 5; j++) f.oval(a * B * 0.4, D + 4.78, L * 0.217 + j * 1.9, 1.07, 1.13, 1.72, offwhite)
    for (let j = 0; j < 8; j++)
      f.box(a * B * 0.453, D + 1.06, -L * 0.292 + j * 0.072 * L, 1.47, 0.23, 1.33, blue)
  }
  for (let j = 0; j < 4; j++) f.box(0, D + 7.59, -0.085 * L + j * 1.97, 7.99, 0.592, 1.32, offwhite)
  f.box(0, D + 1.78, L * 0.431, B * 0.672, 3.81, 1.05, white)
  f.box(0, D + 0.73, L * 0.477, B * 0.595, 0.62, 3.5, blue)
}
function rescue(f: Fabricator, e: Entity) {
  const { length: L, beam: B, deck: D } = dimensions(e)
  f.box(0, D + 0.26, L * 0.237, B * 0.751, 0.57, L * 0.32, '#5b5142')
  cabin(f, 0, D, -L * 0.091, B * 0.706, 2.48, L * 0.383, 6, white)
  f.box(0, D + 2.45, -L * 0.09, B * 0.824, 0.24, L * 0.405, offwhite)
  for (const sign of sides) {
    f.box(sign * B * 0.38, D + 1.11, -0.122 * L, 0.18, 1.98, L * 0.264, white)
    for (let i = 0; i < 4; i++)
      f.oval(sign * B * 0.393, D + 1.47, (-0.205 + i * 0.056) * L, 0.163, 0.552, 0.552, black)
    f.box(sign * B * 0.387, D + 2.54, -0.071 * L, 0.152, 0.29, L * 0.35, orange)
    f.beam([sign * 2.5, D + 0.86, -0.288 * L], [sign * 1.93, D + 2.33, -0.36 * L], 0.115, steel)
    f.rail([sign * B * 0.424, D + 0.03, -L * 0.18], [sign * B * 0.424, D + 0.03, L * 0.162], 0.87, white, 8)
    for (let i = 0; i < 4; i++) f.pipe(sign * B * 0.357, D + 3.58, L * (-0.169 + 0.05 * i), 0.075, 2.24, orange)
  }
  f.box(0, D + 0.428, -0.342 * L, 2.51, 0.87, 1.46, orange)
  f.box(0, D + 1.142, -0.373 * L, 1.62, 0.24, 0.77, black)
  f.pipe(0, D + 1.57, -0.373 * L, 0.29, 1.11, offwhite)
  cabin(f, 0, D + 2.56, -L * 0.096, B * 0.763, 2.24, L * 0.244, 7)
  f.box(0, D + 4.889, -L * 0.096, B * 0.837, 0.218, L * 0.27, orange)
  radar(f, D + 5.01, -0.069 * L, 0.49)
  for (const a of sides) {
    f.pipe(a * B * 0.36, D + 2.07, L * 0.139, 0.401, 4.18, orange)
    f.pipe(a * B * 0.36, D + 4.26, L * 0.139, 0.42, 0.68, black)
    for (let i = 0; i < 9; i++) f.oval(a * B * 0.494, D * 0.664, L * (i - 4) * 0.069, 0.65, 1.14, 1.09, black)
    for (let i = 0; i < 4; i++)
      f.box(a * B * 0.349, D + 3.81, -0.097 * L + (i - 1.5) * 1.039, 0.41, 0.67, 0.8, windows, 'glass')
    f.pipe(a * 2.19, D + 1.27, L * 0.372, 0.19, 2.54, safety)
  }
  f.oval(0, D + 1.13, L * 0.236, 3.44, 1.35, 5.45, orange)
  f.oval(0, D + 1.63, L * 0.236, 2.63, 1.02, 4.17, black)
  f.beam([-2.2, D + 2.55, L * 0.373], [2.2, D + 2.55, L * 0.373], 0.127, safety)
  f.pipe(0, D + 1.719, -0.357 * L, 0.109, 3.32, white)
  f.label(e.name.replace(/[^0-9]/g, ''), 0, D + 5.013, -L * 0.154, 3.16, 1.32, 'top')
}
export function makeVessel(e: Entity) {
  const f = new Fabricator(20478 + Number(e.id.slice(-3)))
  hull(f, e)
  if (e.photo === 'ferry') ferry(f, e)
  else if (e.photo === 'rescue') rescue(f, e)
  else {
    bridge(f, e)
    deckEquipment(f, e)
    if (e.photo === 'meridian') cargo(f, e)
    if (e.photo === 'bulk') dryBulk(f, e)
    if (e.photo === 'tanker') tanker(f, e)
  }
  f.root.name = e.name
  return f.finish()
}
