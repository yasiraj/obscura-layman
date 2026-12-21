import * as T from 'three'
import { Fabricator } from '../imagery/fabrication'
import { props, type PropId } from './exercise'

const dark = '#222d37',
  white = '#f2eee5',
  gray = '#69757b',
  black = '#121920',
  metal = '#9ca6a9',
  signals = '#fac450'
const sides = [-1, 1]

function float(f: Fabricator, x: number, z: number, w: number, len: number, color: string) {
  f.box(x, -0.32, z, w, 2.38, len, black)
  f.box(x, 0.81, z, w * 1.018, 0.85, len + 0.1, color)
  f.box(x, 1.26, z, w * 1.046, 0.27, len + 0.2, dark)
  for (const end of sides) {
    f.oval(x, -0.28, z + end * len * 0.49, w, 2.48, w * 1.04, black)
    f.oval(x, 0.63, z + end * len * 0.49, w * 1.005, 1.27, w, color)
  }
  for (let i = 0; i < 13; i++) {
    const p = z + ((i - 6) * len) / 14
    f.box(x, 0.45, p, w * 1.058, 2.03, 0.18, dark)
  }
}
function tower(f: Fabricator, x: number, y: number, z: number, h: number, color: string) {
  f.box(x, y + 0.68, z, 2.3, 1.39, 2.7, gray)
  f.pipe(x, y + h * 0.5, z, 0.322, h, color)
  for (let i = 0; i < 4; i++) f.pipe(x, y + h * (0.19 + i * 0.195), z, 0.328, h * 0.094, white)
  for (const side of sides) {
    f.beam([x + side * 0.96, y + 0.87, z], [x, y + h * 0.76, z], 0.061, metal)
    f.beam([x, y + h * 0.67, z], [x, y + 0.83, z + side * 1.16], 0.067, white)
  }
  f.box(x, y + h * 0.83, z, 2.68, 0.17, 0.42, black)
  f.pipe(x, y + h, z, 0.45, 0.34, black)
  f.oval(x, y + h + 0.53, z, 0.73, 1.24, 0.73, '#fff7ac')
  f.pipe(x, y + h + 1.82, z, 0.044, 1.46, gray)
}
function pad(f: Fabricator, y: number, r: number, primary: string) {
  f.pipe(0, y + 0.079, 0, r * 1.03, 0.16, black)
  const colors = [white, primary, white, primary, white, primary]
  for (let i = 0; i < 6; i++) {
    const mat = new T.MeshStandardMaterial({ color: colors[i], roughness: 0.69, metalness: 0.05 })
    const ring = new T.Mesh(new T.CylinderGeometry(r * (1 - i / 6), r * (1 - i / 6), 0.05, 72), mat)
    ring.position.set(0, y + 0.172 + i * 0.021, 0)
    ring.receiveShadow = true
    f.root.add(ring)
  }
  for (const a of sides) {
    f.box(a * r * 0.96, y + 0.31, 0, r * 0.27, 0.06, 0.34, dark)
    f.box(0, y + 0.31, r * 0.96 * a, 0.34, 0.06, r * 0.27, dark)
  }
}
export function makeProp(id: PropId) {
  const item = props[id],
    f = new Fabricator(id + 5032)
  const L = item.length,
    B = item.beam,
    c = item.tint
  const y = 2.45
  const pontoon = id === 0,
    cat = id === 1
  if (!cat) {
    f.box(0, 0.72, 0, B * 0.835, 2.84, L * 0.94, dark)
    f.box(0, 1.36, 0, B * 0.889, 1.3, L * 0.959, c)
  }
  for (const a of sides) {
    float(f, a * B * (cat ? 0.368 : 0.421), 0, B * (cat ? 0.25 : 0.144), L * (cat ? 0.934 : 0.938), c)
    if (cat) {
      for (let i = 0; i < 10; i++) {
        f.box(a * B * 0.354, 2.14, (i - 4.5) * L * 0.088, B * 0.235, 1.2, L * 0.056, c)
      }
    }
  }
  f.box(0, 1.83, 0, B * 0.9, 0.97, L * (cat ? 0.757 : 0.936), gray)
  f.box(0, 2.284, 0, B * 0.92, 0.32, L * (cat ? 0.769 : 0.95), c)
  f.box(0, y - 0.039, 0, B * 0.777, 0.114, L * (cat ? 0.716 : 0.934), '#41494b')
  // Survey markings and modular decking. All three props are unmanned.
  const extent = L * (cat ? 0.359 : 0.454)
  for (let j = -14; j <= 14; j++) {
    f.box(0, y + 0.037, (j / 15) * extent, B * 0.785, 0.06, 0.066, black)
  }
  for (const a of sides) {
    f.box(a * B * 0.386, y + 0.096, 0, 0.184, 0.13, extent * 2, white)
    f.box(a * B * 0.424, y + 0.101, 0, 0.16, 0.16, extent * 2, black)
    for (let i = -13; i <= 13; i++) {
      f.box(B * 0.337 * a, y + 0.108, (i * extent) / 14, 0.343, 0.104, 0.177, white)
      f.box(B * 0.443 * a, y + 0.105, (i * extent) / 14, 0.543, 0.115, 1.57, i % 2 === 0 ? black : white)
    }
    for (let j = 0; j < 17; j++) {
      const z = ((j - 8) * extent) / 8.5
      f.oval(a * B * 0.486, y - 0.55, z, 0.916, 1.44, 1.16, dark)
      if (j % 3 === 0) f.oval(a * B * 0.486, y - 0.53, z, 0.95, 0.235, 1.18, signals)
      if (j % 2 === 0) {
        f.pipe(a * B * 0.404, y + 0.387, z, 0.163, 0.681, white)
        f.pipe(a * B * 0.404, y + 0.796, z, 0.19, 0.21, c)
      }
    }
    for (const b of sides) {
      const z = extent * b * 0.936
      f.box(a * B * 0.328, y + 0.336, z, 1.97, 0.694, 2.83, metal)
      f.pipe(a * B * 0.328, y + 0.92, z, 0.449, 0.593, black)
      f.pipe(a * B * 0.328, y + 1.27, z, 0.529, 0.156, white)
      const x = a * B * 0.397
      f.rail([x, y + 0.11, z * 0.83], [x, y + 0.11, z * 0.323], 1.025, metal, 7)
    }
  }
  for (const b of sides) {
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 12; i++) {
        f.box(
          (i - 5.5) * B * 0.058,
          y + 0.132,
          (0.72 + j * 0.052) * extent * b,
          B * 0.058,
          0.14,
          extent * 0.052,
          (j + i) % 2 ? white : black,
        )
      }
  }
  pad(f, y, B * 0.314, c)
  f.label(item.code, 0, y + 0.18, -extent * 0.481, B * 0.594, B * 0.172, 'top')
  f.label('ASTERIA', 0, y + 0.18, extent * 0.497, B * 0.59, B * 0.124, 'top')
  if (pontoon) {
    for (const a of sides) {
      tower(f, a * B * 0.308, y, extent * 0.82, 6.99, c)
      f.box(a * B * 0.264, y + 0.56, -extent * 0.813, 3.16, 1.04, 3.45, c)
      f.box(a * B * 0.264, y + 1.16, -extent * 0.813, 3, 0.27, 3.2, dark)
      for (let j = 0; j < 3; j++)
        f.pipe(a * B * 0.263, y + 1.416, (-0.84 + j * 0.03) * extent, 0.096, 0.31, white)
    }
    f.box(0, y + 1.2, extent * 0.819, B * 0.49, 0.64, 0.94, metal)
    for (let j = -4; j <= 4; j++) f.box(j * 1.07, y + 0.46, extent * 0.84, 0.711, 0.88, 1.43, j % 2 ? white : c)
  } else if (cat) {
    tower(f, 0, y, extent * 0.829, 5.16, c)
    for (const a of sides) {
      f.box(a * B * 0.274, y + 1.412, extent * 0.826, 2.96, 2.58, 4.91, dark)
      f.box(a * B * 0.274, y + 2.808, extent * 0.826, 3.11, 0.534, 5.11, c)
      f.box(a * B * 0.274, y + 0.4, -extent * 0.81, 3, 0.67, 3.78, white, 'block', [0.14, 0, 0])
      f.oval(a * B * 0.358, 1.82, extent * 1.1, 2.65, 2.47, 6.41, gray)
    }
  } else {
    for (const a of sides) {
      for (let j = 0; j < 4; j++) {
        const x = a * (j * 2.33 + 1.47)
        f.box(x, y + 1.44, extent * 0.864, 2.24, 2.88, 6.46, j % 2 ? white : c)
        for (let k = -6; k <= 6; k++) f.box(x, y + 2.914, extent * 0.864 + k * 0.471, 2.24, 0.12, 0.13, gray)
      }
      tower(f, a * B * 0.3, y, -extent * 0.868, 7, c)
    }
  }
  f.root.name = item.code + ' · training marker'
  return f.finish()
}
