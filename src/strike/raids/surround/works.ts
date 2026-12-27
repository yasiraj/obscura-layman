/** Things that move freight and people: tracks, wagons, coaches, ships, cranes, poles, cars. */
import * as T from 'three'
import { makeCraftModel } from '../../metro/harbourCraft'
import { makeCarShape, STYLES, type Detail } from '../../metro/parked-shape'
import { stuff } from './buildings'
import { Kind, mat, shaded, toned, type Kit, type Mat, type V3 } from './kit'

const { metal, dark, rubber } = stuff
const rust = mat('plate', '#7a5236', 0.9, 0.2)
const steel = mat('flat', '#a7aaa8', 0.32, 0.9)
const glassy = (k: Kit, lit: number, tint = '#8b8574') => {
  const m = mat('flat', tint, 0.06, 0, Kind.glass)
  m.seed = k.rnd()
  m.ao = k.chance(lit) ? 1 : 0
  return m
}
/** Pane with its own middle as the origin of the room behind. */
const lookIn = (k: Kit, m: Mat, x: number, y: number, z: number, w: number, h: number) => {
  const i = k.pos.length / 3
  m = { ...m, rough: Math.min(1, w / 8) }
  for (const [u, v] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ])
    k.vertex([x + (u * w) / 2, y + (v * h) / 2, z], [0, 0, 1], (u * w) / 2, (v * h) / 2 + 0.2, m)
  k.idx.push(i, i + 1, i + 2, i, i + 2, i + 3)
}

const paints = [
  '#c9c9c4',
  '#2f3438',
  '#7b8286',
  '#5a1f1c',
  '#23374f',
  '#8b8d86',
  '#d8d6cd',
  '#3c4a42',
  '#6d5c48',
]
const shapes = new Map<Detail, ReturnType<typeof makeCarShape>>()
/** Parked car, front along -z of its own frame. */
export function car(k: Kit, x: number, z: number, yaw: number, y = 0) {
  k.at(x, y, z, yaw, () => {
    const gap = k.gap()
    const detail: Detail = gap < 13 ? 'near' : gap < 60 ? 'far' : 'tiny'
    let s = shapes.get(detail)
    if (!s) shapes.set(detail, (s = makeCarShape(detail)))
    const row = Math.floor(k.rnd() * STYLES.length) * 2,
      data = s.shapes.image.data as Float32Array,
      n = s.vertices
    const paint = mat('flat', k.pick(paints), 0.24, 0.25)
    const kinds = s.geometry.attributes.kind,
      col = s.geometry.attributes.color,
      c = new T.Color()
    const looks: Mat[] = [
      paint,
      mat('flat', '#14191c', 0.05, 0.1),
      rubber,
      mat('flat', '#9b9e9f', 0.35, 0.8),
      dark,
      mat('flat', '#cfd2cf', 0.12, 0.3),
      mat('flat', '#6b1512', 0.2),
      mat('flat', '#d6d2c0', 0.6),
    ]
    k.graft(
      s.geometry,
      (i) => {
        const kind = Math.round(kinds.getX(i))
        if (kind !== 0) return looks[kind] ?? dark
        const b = c.fromBufferAttribute(col as T.BufferAttribute, i)
        return b.r > 0.9 ? paint : toned(paint, 0.5 + b.r * 0.5)
      },
      (i) => {
        const p = (row * n + i) * 4,
          q = ((row + 1) * n + i) * 4
        return [
          [data[p], data[p + 1], data[p + 2]],
          [data[q], data[q + 1], data[q + 2]],
        ]
      },
    )
    k.quad(
      shaded(mat('flat', '#161616', 0.95), 0.3),
      [-0.82, 0.03, 2],
      [0.82, 0.03, 2],
      [0.82, 0.03, -2],
      [-0.82, 0.03, -2],
    )
  })
}

export function boat(
  k: Kit,
  kind: 'ferry' | 'cruiser' | 'yacht' | 'tug' | 'fisher',
  x: number,
  y: number,
  z: number,
  yaw: number,
  paint: string,
) {
  k.at(x, y, z, yaw, () => {
    const g = makeCraftModel(kind, paint, k.gap() < 32).geometry
    const col = g.attributes.color,
      mark = g.attributes.mark,
      c = new T.Color()
    const known = new Map<string, Mat>()
    k.graft(
      g,
      (i) => {
        const glow = mark.getX(i),
          glass = mark.getZ(i),
          key = `${col.getX(i).toFixed(2)}${col.getY(i).toFixed(2)}${col.getZ(i).toFixed(2)}${glow}${glass}`
        let m = known.get(key)
        if (!m) {
          c.fromBufferAttribute(col as T.BufferAttribute, i)
          m = mat(
            'flat',
            glow > 0 ? '#ffc983' : '#' + c.getHexString(),
            glass ? 0.08 : 0.55,
            0,
            glow > 0 ? Kind.sign : 0,
          )
          if (glow > 0) m = toned(m, 0.5)
          known.set(key, m)
        }
        return m
      },
      undefined,
      // The crew are drawn for the air; from the quay they would be pegs. Their warmth marks them.
      (i) => [0.62, 0.45, 0.8].some((h) => Math.abs(mark.getY(i) - h) < 0.01),
    )
    if (kind === 'tug' || kind === 'fisher') k.lamp(0, 4.2, 0, '#ffe2b4', 0.9, 12, 0.6)
    g.dispose()
  })
}

/** Rails, sleepers and ballast along x. */
export function track(k: Kit, a: number, b: number, z: number, y = 0.3, wires = false) {
  const stone = mat('gravel', '#8f8a84', 0.95)
  const n = Math.ceil((b - a) / 12)
  for (let i = 0; i < n; i++) {
    const l = a + ((b - a) * i) / n,
      r = a + ((b - a) * (i + 1)) / n
    k.quad(stone, [l, y, z + 1.6], [r, y, z + 1.6], [r, y, z - 1.6], [l, y, z - 1.6], [0.8, 0.8, 0.8, 0.8])
    k.quad(stone, [l, -0.1, z + 2.4], [r, -0.1, z + 2.4], [r, y, z + 1.6], [l, y, z + 1.6], [0.6, 0.6, 1, 1])
    k.quad(stone, [r, -0.1, z - 2.4], [l, -0.1, z - 2.4], [l, y, z - 1.6], [r, y, z - 1.6], [0.6, 0.6, 1, 1])
  }
  const tie = mat('concrete', '#8a867d', 0.9)
  for (let x = a + 0.3; x < b; x += k.gap(x, z) < 22 ? 0.65 : 3) k.box(tie, x, y - 0.03, z, 0.25, 0.1, 2.5)
  for (const e of [-0.75, 0.75]) {
    k.box(mat('flat', '#5d4636', 0.85, 0.3), (a + b) / 2, y + 0.06, z + e, b - a, 0.13, 0.07)
    k.box(steel, (a + b) / 2, y + 0.19, z + e, b - a, 0.03, 0.075)
  }
  if (wires) {
    const w = mat('flat', '#2c2f30', 0.6, 0.5)
    k.wire(w, [a, y + 5.9, z], [b, y + 5.9, z], 0.02, 0.012, 2)
    for (let x = a; x < b - 1; x += 24) {
      k.wire(w, [x, y + 7.1, z], [Math.min(b, x + 24), y + 7.1, z], 0.75, 0.014, 6)
      for (let i = 1; i < 5; i++) {
        const t = i / 5
        k.rod(w, [x + 24 * t, y + 5.9, z], [x + 24 * t, y + 7.1 - 3 * t * (1 - t), z], 0.007, 0.007, 3)
      }
    }
  }
}
export function catenaryMast(k: Kit, x: number, z: number, reach: number) {
  const m = mat('sheet', '#8f9797', 0.55, 0.5)
  k.box(mat('concrete', '#92908a', 0.9), x, 0, z, 0.7, 0.5, 0.7)
  for (const e of [-0.13, 0.13]) k.box(m, x + e, 0.4, z, 0.05, 8.3, 0.24)
  for (let y = 0.8; y < 8.4; y += 0.7) k.bar(m, [x - 0.13, y, z], [x + 0.13, y + 0.5, z], 0.035)
  const s = Math.sign(reach)
  k.rod(m, [x, 7.9, z], [x, 7.4, z + reach], 0.035, 0.035, 5)
  k.rod(m, [x, 6.3, z], [x, 7.4, z + reach], 0.03, 0.03, 5)
  k.rod(m, [x, 6.3, z], [x, 6.2, z + reach + s * 0.2], 0.025, 0.025, 5)
  k.rod(mat('flat', '#5c3324', 0.3), [x, 6.3, z + s * 0.2], [x, 6.32, z + s * 0.65], 0.075, 0.075, 7)
  k.rod(mat('flat', '#5c3324', 0.3), [x, 7.88, z + s * 0.2], [x, 7.86, z + s * 0.65], 0.075, 0.075, 7)
}

function bogie(k: Kit, x: number, y: number) {
  const fine = k.gap() < 17
  for (const e of [-0.9, 0.9])
    for (const s of [-1, 1]) {
      k.rod(rust, [x + e, y + 0.46, s * 0.68], [x + e, y + 0.46, s * 0.81], 0.46, 0.46, fine ? 14 : 9, true)
      if (fine) k.rod(steel, [x + e, y + 0.46, s * 0.81], [x + e, y + 0.46, s * 0.9], 0.14, 0.12, 8, true)
    }
  for (const s of [-1, 1]) {
    k.box(dark, x, y + 0.42, s * 0.98, 2.5, 0.2, 0.12, '')
    k.box(dark, x, y + 0.3, s * 0.99, 0.7, 0.42, 0.16, '')
    if (fine)
      for (const e of [-0.22, 0, 0.22])
        k.rod(rubber, [x + e, y + 0.34, s * 1.08], [x + e, y + 0.62, s * 1.08], 0.07, 0.07, 6)
  }
}
function chassis(k: Kit, l: number, y: number, m: Mat) {
  bogie(k, -l / 2 + 2.3, y)
  bogie(k, l / 2 - 2.3, y)
  for (const s of [-1, 1]) k.box(m, 0, y + 0.95, s * 1.18, l, 0.26, 0.12, '')
  k.box(dark, 0, y + 0.9, 0, l - 0.2, 0.16, 2.3, '')
  k.box(dark, 0, y + 0.45, 0, 2.2, 0.45, 1.6, '')
  for (const e of [-1, 1])
    for (const s of [-0.87, 0.87]) {
      k.rod(metal, [(e * l) / 2, y + 1.05, s], [e * (l / 2 + 0.5), y + 1.05, s], 0.09, 0.09, 7)
      k.rod(metal, [e * (l / 2 + 0.5), y + 1.05, s], [e * (l / 2 + 0.56), y + 1.05, s], 0.23, 0.23, 12, true)
    }
}
const cargo = ['#7a3b2c', '#3f5a68', '#6a6f4e', '#8f8878', '#4a4f52', '#94633a']
/** One wagon along x with its wheels on the rails at y. */
export function wagon(k: Kit, kind: 'tank' | 'box' | 'hopper' | 'flat', x: number, z: number, y = 0.52) {
  k.at(x, 0, z, 0, () => {
    const l = 13.4,
      paint = mat('sheet', k.pick(cargo), 0.72, 0.1)
    chassis(k, l, y, toned(paint, 0.8))
    const b = y + 1.2
    if (kind === 'tank') {
      const m = mat('flat', k.pick(['#a9aaa4', '#4b4f50', '#8a8d8a']), 0.42, 0.35),
        c = b + 1.42,
        seg = k.gap() < 17 ? 26 : 16
      k.rod(m, [-l / 2 + 0.7, c, 0], [l / 2 - 0.7, c, 0], 1.42, 1.42, seg)
      for (const e of [-1, 1]) {
        const rows: V3[][] = []
        for (let i = 0; i <= 4; i++) {
          const t = (i / 4) * (Math.PI / 2)
          rows.push(
            Array.from({ length: seg + 1 }, (_, j) => {
              const a = (j / seg) * Math.PI * 2 * e
              return [
                e * (l / 2 - 0.7 + Math.sin(t) * 0.45),
                c + Math.cos(a) * 1.42 * Math.cos(t),
                Math.sin(a) * 1.42 * Math.cos(t),
              ] as V3
            }),
          )
        }
        k.skin(m, rows, true)
        k.box(paint, e * (l / 2 - 1.5), b, 0, 0.5, 0.75, 2.4, '')
      }
      for (const e of [-2.6, 0, 2.6]) k.rod(toned(m, 0.8), [e - 0.05, c, 0], [e + 0.05, c, 0], 1.45, 1.45, seg)
      k.rod(m, [0, c + 1.35, 0], [0, c + 1.75, 0], 0.42, 0.42, 14, true)
      k.box(metal, 0, c + 1.5, 0, 4.6, 0.05, 1.1, '')
      for (const s of [-1, 1]) {
        k.bar(metal, [0.5 * s, b - 0.2, 1.55], [0.5 * s, c + 1.5, 1.05], 0.05)
        k.bar(metal, [-2.3, c + 2.3, 0.55 * s], [2.3, c + 2.3, 0.55 * s], 0.04)
        for (const e of [-2.3, 0, 2.3]) k.bar(metal, [e, c + 1.5, 0.55 * s], [e, c + 2.3, 0.55 * s], 0.04)
      }
      k.box(mat('flat', '#c8792c', 0.6), -3.6, c - 0.2, 1.43, 0.7, 0.45, 0.03, '')
    } else if (kind === 'box') {
      const h = 2.75
      k.box(paint, 0, b, 0, l, h, 2.7, '')
      for (let e = -l / 2; e <= l / 2 + 0.01; e += l / 10)
        for (const s of [-1, 1]) k.box(toned(paint, 0.82), e, b, s * 1.38, 0.1, h, 0.07, '')
      const rows: V3[][] = []
      for (let i = 0; i <= 6; i++) {
        const a = Math.PI * (1 - i / 6)
        rows.push([-1, 1].map((e) => [(e * l) / 2, b + h + Math.sin(a) * 0.42, -Math.cos(a) * 1.42] as V3))
      }
      k.skin(mat('sheet', '#777b79', 0.7, 0.2), rows)
      for (const s of [-1, 1]) {
        k.box(toned(paint, 1.12), 0, b + 0.05, s * 1.42, 2.9, h - 0.2, 0.06, '')
        k.box(metal, 0, b + h - 0.12, s * 1.46, 6, 0.06, 0.08, '')
        k.box(metal, 1.1, b + 0.9, s * 1.47, 0.07, 0.8, 0.05, '')
      }
      k.box(mat('flat', '#d8d4c6', 0.8), -l * 0.36, b + 0.4, 1.4, 1, 0.5, 0.02, '')
    } else if (kind === 'hopper') {
      const h = 2.2
      for (const s of [-1, 1]) {
        k.quad(
          paint,
          [-l / 2, b, s * 1.35],
          [l / 2, b, s * 1.35],
          [l / 2, b + h, s * 1.42],
          [-l / 2, b + h, s * 1.42],
        )
        for (let i = 0; i <= 9; i++)
          k.box(toned(paint, 0.8), -l / 2 + (l * i) / 9, b, s * 1.42, 0.12, h, 0.12, '')
        k.box(toned(paint, 0.9), 0, b + h - 0.1, s * 1.44, l + 0.1, 0.16, 0.18, '')
        k.quad(
          paint,
          [(s * l) / 2, b, 1.35 * s],
          [(s * l) / 2, b, -1.35 * s],
          [(s * l) / 2, b + h, -1.4 * s],
          [(s * l) / 2, b + h, 1.4 * s],
        )
      }
      const heap = mat('gravel', k.pick(['#5a5650', '#a19a8c', '#3b3a38']), 0.98)
      const rows: V3[][] = []
      for (let j = 0; j <= 4; j++)
        rows.push(
          Array.from(
            { length: 15 },
            (_, i) =>
              [
                -l / 2 + (l * i) / 14,
                b + h - 0.35 + Math.sin((j / 4) * Math.PI) * (0.5 + 0.22 * Math.sin(i * 1.9)),
                1.36 - (2.72 * j) / 4,
              ] as V3,
          ),
        )
      k.skin(heap, rows)
    } else {
      container(k, -3.2, b, 0, 6.05, 0)
      container(k, 3.2, b, 0, 6.05, 0)
    }
  })
}

const boxes = [
  '#8c4a32',
  '#2f5570',
  '#41644f',
  '#b5882f',
  '#6e7275',
  '#a7a69d',
  '#73302b',
  '#33475e',
  '#b8623a',
]
/** Freight container along x; y is its foot. */
export function container(k: Kit, x: number, y: number, z: number, l = 12.19, yaw = 0) {
  k.at(x, y, z, yaw, () => {
    const gap = k.gap()
    const c = k.pick(boxes),
      m = mat('container', c, 0.66, 0.08),
      f = mat('flat', c, 0.6, 0.1),
      h = 2.59,
      w = 2.44
    k.box(m, 0, 0.02, 0, l - 0.05, h - 0.04, w - 0.06, y > 2 ? '' : 'y')
    if (gap > 75) return
    const e = toned(f, 0.86)
    for (const s of [-1, 1]) {
      k.box(e, 0, 0, s * (w / 2 - 0.05), l, 0.16, 0.12, '')
      k.box(e, 0, h - 0.1, s * (w / 2 - 0.05), l, 0.11, 0.12, '')
      for (const q of [-1, 1]) k.box(e, q * (l / 2 - 0.08), 0, s * (w / 2 - 0.07), 0.17, h, 0.16, '')
      if (gap < 45) {
        // A block of lettering and a number, kept abstract
        const ink = mat('flat', '#d6d2c6', 0.75),
          z1 = s * (w / 2 - 0.006)
        let u = -l * 0.3
        for (let i = 0; i < 6; i++) {
          const g = k.range(0.18, 0.34)
          k.box(ink, u, h * 0.52, z1, g * 0.7, 0.42, 0.012, '')
          u += g
        }
        for (let i = 0; i < 9; i++)
          k.box(ink, s * (l / 2 - 0.5 - i * 0.12), h - 0.42, z1, 0.07, 0.11, 0.012, '')
      }
    }
    if (gap < 45)
      for (const q of [-0.85, -0.35, 0.35, 0.85]) {
        k.rod(steel, [l / 2 + 0.02, 0.12, q], [l / 2 + 0.02, h - 0.12, q], 0.022, 0.022, 5)
        k.box(steel, l / 2 + 0.03, 1, q + 0.09, 0.03, 0.05, 0.24, '')
      }
  })
}
/** A block of stacked boxes, long side along x. */
export function boxStacks(k: Kit, x: number, z: number, across: number, deep: number, high: number, yaw = 0) {
  k.at(x, 0, z, yaw, () => {
    k.foot(across * 12.5, deep * 2.6)
    for (let i = 0; i < across; i++)
      for (let j = 0; j < deep; j++) {
        const n = Math.max(1, Math.round(k.range(high * 0.45, high)))
        for (let v = 0; v < n; v++) {
          const px = (i - (across - 1) / 2) * 12.5,
            pz = (j - (deep - 1) / 2) * 2.6
          if (k.chance(0.25))
            for (const e of [-3.07, 3.07]) container(k, px + e, v * 2.6, pz, 6.05, k.chance(0.5) ? 0 : Math.PI)
          else container(k, px + k.range(-0.05, 0.05), v * 2.6, pz, 12.19, k.chance(0.5) ? 0 : Math.PI)
        }
      }
  })
}

/** Diesel for the yard, along x, cab to the right. */
export function loco(k: Kit, x: number, z: number, y = 0.52, paint = '#a8572a') {
  k.at(x, 0, z, 0, () => {
    const l = 15,
      m = mat('flat', paint, 0.38, 0.12),
      trim = mat('flat', '#d3cbb4', 0.45),
      b = y + 1.2
    chassis(k, l, y, dark)
    k.box(m, -2.4, b, 0, 9.4, 2.05, 1.7, '')
    k.box(toned(m, 0.8), -2.4, b + 2.05, 0, 9, 0.16, 1.3, '')
    k.box(trim, -2.4, b + 1.05, 0, 9.42, 0.24, 1.72, 'Yy')
    for (let i = 0; i < 8; i++)
      for (const s of [-1, 1]) {
        const u = -6.4 + i * 1.1
        k.box(toned(m, 0.72), u, b + 0.2, s * 0.86, 0.95, 0.75, 0.04, '')
        for (let j = 0; j < 5; j++) k.box(dark, u, b + 1.42 + j * 0.1, s * 0.865, 0.8, 0.045, 0.03, '')
      }
    k.box(m, 4.4, b, 0, 3.4, 2.75, 2.75, '')
    k.box(toned(m, 0.62), 4.4, b + 2.75, 0, 3.8, 0.14, 2.95, '')
    k.box(m, 6.8, b, 0, 1.3, 1.5, 2.3, '')
    for (const s of [-1, 1])
      k.at(4.4, 0, 0, s > 0 ? 0 : Math.PI, () => {
        lookIn(k, glassy(k, 0.5), -0.75, b + 2, 1.39, 1.1, 0.9)
        lookIn(k, glassy(k, 0.5), 0.75, b + 2, 1.39, 1.1, 0.9)
        for (const e of [-1.35, -0.12, 0.12, 1.35]) k.box(dark, e, b + 1.5, 1.39, 0.06, 1, 0.04, '')
      })
    k.at(4.4, 0, 0, Math.PI / 2, () => {
      for (const e of [-0.62, 0.62]) lookIn(k, glassy(k, 0.5), e, b + 2.12, 1.715, 1, 0.75)
    })
    for (const e of [-1, 1])
      for (const s of [-0.7, 0.7]) {
        const u = e > 0 ? 7.46 : -7.12
        k.rod(
          mat('flat', '#fff0cf', 0.2, 0, Kind.sign),
          [u, b + 0.9, s],
          [u + e * 0.05, b + 0.9, s],
          0.13,
          0.13,
          12,
          true,
        )
      }
    for (const s of [-1, 1]) {
      const r = s * 1.42
      k.bar(trim, [-7.2, b + 1, r], [2.6, b + 1, r], 0.05)
      for (let u = -7.2; u < 2.7; u += 1.63) k.bar(trim, [u, b - 0.05, r], [u, b + 1, r], 0.045)
      k.box(metal, -2.4, b - 0.06, s * 1.15, 9.6, 0.06, 0.62, '')
    }
    k.rod(dark, [-3.6, b + 2.1, 0], [-3.6, b + 2.7, 0], 0.22, 0.22, 10, true)
  })
}

/** Main-line carriage along x: rounded sides, a window to each bay, end doors. */
export function coach(
  k: Kit,
  x: number,
  z: number,
  y: number,
  o: { paint: string; band: string; lit: number; front?: number },
) {
  k.at(x, 0, z, 0, () => {
    const l = 22,
      m = mat('flat', o.paint, 0.3, 0.12),
      band = mat('flat', o.band, 0.32, 0.1),
      b = y + 0.95
    chassis(k, l, y, dark)
    const wide = 1.42,
      n = 9,
      step = (l - 3.4) / n
    for (const s of [0, Math.PI])
      k.at(0, 0, 0, s, () => {
        const side = (u: number, r: number, lo: number, hi: number, mm: Mat, off = 0) =>
          k.quad(mm, [u, lo, wide + off], [r, lo, wide + off], [r, hi, wide + off], [u, hi, wide + off])
        // Tumblehome below, then solebar to waist, windows and cant rail
        k.quad(
          m,
          [-l / 2, b, wide - 0.14],
          [l / 2, b, wide - 0.14],
          [l / 2, b + 0.45, wide],
          [-l / 2, b + 0.45, wide],
        )
        side(-l / 2, l / 2, b + 0.45, b + 1.05, m)
        side(-l / 2, l / 2, b + 0.62, b + 0.74, toned(band, 1.2), 0.004)
        side(-l / 2, l / 2, b + 2.02, b + 2.42, m)
        let u = -l / 2
        for (let i = 0; i < n; i++) {
          const c = -l / 2 + 1.7 + step * (i + 0.5),
            w = step - 0.5
          side(u, c - w / 2, b + 1.05, b + 2.02, band)
          u = c + w / 2
          const g = glassy(k, o.lit, k.pick(['#a08a62', '#8d8370', '#94754f']))
          lookIn(k, g, c, b + 1.535, wide - 0.05, w, 0.97)
          const t = b + 1.05,
            h = b + 2.02,
            f = mat('flat', '#a5a8a6', 0.35, 0.7)
          k.quad(
            f,
            [c - w / 2, t, wide],
            [c - w / 2, t, wide - 0.05],
            [c - w / 2, h, wide - 0.05],
            [c - w / 2, h, wide],
          )
          k.quad(
            f,
            [c + w / 2, t, wide - 0.05],
            [c + w / 2, t, wide],
            [c + w / 2, h, wide],
            [c + w / 2, h, wide - 0.05],
          )
          k.box(f, c, t - 0.02, wide - 0.01, w, 0.035, 0.06, '')
          k.box(f, c, h - 0.32, wide - 0.03, w, 0.03, 0.04, '')
          if (o.lit > 0.5 && i % 3 === 1) k.lamp(c, b + 1.5, wide + 0.8, '#ffd9a0', 0.32, 7, 0)
        }
        side(u, l / 2, b + 1.05, b + 2.02, band)
        for (const e of [-1, 1]) {
          const d = e * (l / 2 - 0.95)
          k.box(toned(m, 0.86), d, b + 0.08, wide + 0.012, 0.92, 2.22, 0.03, 'z')
          lookIn(k, glassy(k, o.lit), d, b + 1.55, wide + 0.03, 0.5, 0.85)
          k.box(steel, d - 0.55, b + 0.8, wide + 0.05, 0.035, 0.9, 0.035, '')
          k.box(metal, d, b - 0.32, wide - 0.02, 0.9, 0.05, 0.3, '')
        }
        k.at(l / 2, 0, 0, Math.PI / 2, () => {
          k.quad(m, [-wide, b, 0], [wide, b, 0], [wide, b + 2.42, 0], [-wide, b + 2.42, 0])
          k.box(rubber, 0, b + 0.05, 0.12, 1.1, 2.1, 0.24, '')
          if (o.front === (s ? -1 : 1)) {
            for (const e of [-0.95, 0.95]) {
              lookIn(k, glassy(k, 0.6), e * 0.78, b + 1.75, 0.03, 0.95, 0.8)
              k.rod(
                mat('flat', '#fff1d2', 0.2, 0, Kind.sign),
                [e, b + 0.6, 0],
                [e, b + 0.6, 0.05],
                0.15,
                0.15,
                12,
                true,
              )
              k.lamp(e, b + 0.6, 0.4, '#fff0d0', 0.6, 12, 0.7)
            }
          }
        })
      })
    const rows: V3[][] = []
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * (1 - i / 10)
      rows.push(
        [-1, 1].map((e) => [(e * l) / 2, b + 2.42 + Math.sin(a) ** 0.8 * 0.62, -Math.cos(a) * wide] as V3),
      )
    }
    k.skin(mat('flat', '#6d7272', 0.55, 0.2), rows)
    for (const u of [-6, 0.5, 6.5]) k.box(mat('sheet', '#7f8583', 0.6, 0.2), u, b + 2.95, 0, 2.6, 0.22, 1.3, '')
  })
}

/** Bus or coach along -z, like the cars. */
export function bus(k: Kit, x: number, z: number, yaw: number, paint: string, lit = 0.2) {
  k.at(x, 0, z, yaw + Math.PI / 2, () => {
    const l = 12,
      h = 3.35,
      w = 1.26,
      m = mat('flat', paint, 0.28, 0.1),
      b = 0.36
    k.foot(l, 2.5)
    k.quad(shaded(dark, 0.3), [-5.6, 0.03, 1.1], [5.6, 0.03, 1.1], [5.6, 0.03, -1.1], [-5.6, 0.03, -1.1])
    for (const s of [0, Math.PI])
      k.at(0, 0, 0, s, () => {
        const f = s ? -1 : 1
        k.quad(m, [-l / 2, b, w], [l / 2, b, w], [l / 2, 1.42, w], [-l / 2, 1.42, w])
        k.quad(
          m,
          [-l / 2, 2.72, w],
          [l / 2, 2.72, w],
          [l / 2, h - 0.12, w - 0.02],
          [-l / 2, h - 0.12, w - 0.02],
        )
        k.box(mat('flat', '#c9c4b4', 0.4), 0, 0.9, w + 0.004, l, 0.13, 0.012, 'z')
        for (let i = 0; i < 7; i++) {
          lookIn(k, glassy(k, lit, '#7d8078'), -l / 2 + 0.9 + (i + 0.5) * 1.49, 2.07, w - 0.02, 1.42, 1.3)
          k.box(dark, -l / 2 + 0.9 + i * 1.49, 1.42, w - 0.01, 0.07, 1.3, 0.03, '')
        }
        for (const e of [-l / 2 + 0.45, l / 2 - 0.35])
          k.quad(m, [e - 0.45, 1.42, w], [e + 0.45, 1.42, w], [e + 0.45, 2.72, w], [e - 0.45, 2.72, w])
        for (const e of [-3.7 * f, 3.3 * f]) {
          k.rod(rubber, [e, 0.5, w - 0.28], [e, 0.5, w + 0.01], 0.5, 0.5, 18, true)
          k.rod(metal, [e, 0.5, w + 0.01], [e, 0.5, w + 0.03], 0.27, 0.22, 12, true)
        }
      })
    k.box(toned(m, 0.95), 0, h - 0.13, 0, l, 0.13, 2.48, '')
    k.box(mat('flat', '#b9bab4', 0.5), -1.2, h, 0, 2.6, 0.24, 1.7)
    // Front: windscreen, blind and lights
    k.at(-l / 2, 0, 0, -Math.PI / 2, () => {
      k.quad(m, [-w, b, 0], [w, b, 0], [w, 1.15, 0.05], [-w, 1.15, 0.05])
      k.quad(m, [-w, 2.85, 0], [w, 2.85, 0], [w, h - 0.05, -0.05], [-w, h - 0.05, -0.05])
      lookIn(k, glassy(k, lit), 0, 2, 0.02, w * 2 - 0.12, 1.7)
      k.box(dark, 0, 2.83, 0.03, 1.9, 0.32, 0.05, '')
      k.box(mat('flat', '#e8963a', 0.5, 0, Kind.sign), 0, 2.91, 0.058, 1.2, 0.14, 0.01, '')
      for (const e of [-0.9, 0.9]) {
        k.box(mat('flat', '#dfe3e0', 0.1, 0.2), e, 0.66, 0.05, 0.38, 0.2, 0.04, '')
        k.bar(dark, [e * 1.38, 2.6, 0], [e * 1.55, 2.45, 0.35], 0.05)
        k.box(dark, e * 1.58, 1.95, 0.36, 0.2, 0.5, 0.1, '')
      }
    })
    k.at(l / 2, 0, 0, Math.PI / 2, () => {
      k.quad(m, [-w, b, 0], [w, b, 0], [w, h - 0.05, 0], [-w, h - 0.05, 0])
      k.box(mat('flat', '#1b2022', 0.1), 0, 2, 0.01, 1.9, 0.9, 0.02, '')
      for (const e of [-1.05, 1.05]) k.box(mat('flat', '#8c1d17', 0.2), e, 0.8, 0.02, 0.18, 0.5, 0.03, '')
      k.box(dark, 0, 0.75, 0.01, 1.4, 0.65, 0.02, '')
    })
  })
}

/** Lorry and its box along -z. */
export function lorry(k: Kit, x: number, z: number, yaw: number, paint: string) {
  k.at(x, 0, z, yaw + Math.PI / 2, () => {
    k.foot(14, 2.5)
    container(k, 2, 1.32, 0, 12.19, Math.PI)
    k.box(dark, 2, 0.98, 0, 12.4, 0.3, 1.1, '')
    const m = mat('flat', paint, 0.35, 0.1)
    k.box(m, -6, 0.75, 0, 2.2, 2.2, 2.42, '')
    k.quad(m, [-7.1, 2.95, 1.21], [-4.9, 2.95, 1.21], [-4.9, 3.75, 1.1], [-6.5, 3.75, 1.1])
    k.quad(m, [-4.9, 2.95, -1.21], [-7.1, 2.95, -1.21], [-6.5, 3.75, -1.1], [-4.9, 3.75, -1.1])
    k.quad(m, [-7.1, 2.95, -1.21], [-7.1, 2.95, 1.21], [-6.5, 3.75, 1.1], [-6.5, 3.75, -1.1])
    k.quad(m, [-6.5, 3.75, 1.1], [-4.9, 3.75, 1.1], [-4.9, 3.75, -1.1], [-6.5, 3.75, -1.1])
    k.at(-7.1, 0, 0, -Math.PI / 2, () => {
      lookIn(k, glassy(k, 0), 0, 2.35, 0.012, 2.2, 0.95)
      k.box(dark, 0, 0.95, 0.01, 1.7, 0.7, 0.03, '')
      for (const e of [-0.95, 0.95]) k.box(mat('flat', '#e6e8e2', 0.1, 0.2), e, 0.85, 0.02, 0.4, 0.24, 0.04, '')
    })
    for (const s of [0, Math.PI])
      k.at(0, 0, 0, s, () => {
        const f = s ? -1 : 1
        lookIn(k, glassy(k, 0), -6.25 * f, 2.35, 1.222, 1, 0.8)
        for (const e of [-6.2, -3.4, 4.4, 5.7, 7]) {
          k.rod(rubber, [e * f, 0.5, 0.92], [e * f, 0.5, 1.22], 0.5, 0.5, 16, true)
          k.rod(metal, [e * f, 0.5, 1.22], [e * f, 0.5, 1.24], 0.26, 0.2, 10, true)
        }
      })
  })
}

/** Coaster with its side to +z, along x. Waterline at y. */
export function ship(
  k: Kit,
  x: number,
  z: number,
  y: number,
  l: number,
  hull: string,
  load: 'boxes' | 'bulk',
  yaw = 0,
) {
  k.at(x, y, z, yaw, () => {
    const w = l * 0.075,
      top = l * 0.055 + 1.2,
      m = mat('plate', hull, 0.7, 0.08),
      red = mat('plate', '#7c382c', 0.85),
      white = mat('sheet', '#cfccc0', 0.6),
      deck = mat('plate', '#6b5140', 0.85)
    const half = (t: number, v: number) => {
      // t runs stern to bow, v from keel to rail
      const bow = Math.max(0, (t - 0.8) / 0.2),
        aft = Math.max(0, (0.1 - t) / 0.1)
      return w * (1 - bow ** (1.7 + v * 1.4)) * (1 - aft * aft * (0.62 - v * 0.42))
    }
    const N = 26,
      sheer = (t: number) => top + Math.max(0, t - 0.78) ** 1.4 * l * 0.13
    const at = (t: number, v: number, s: number): V3 => {
      const rake = Math.max(0, (t - 0.8) / 0.2) * v * l * 0.03
      return [-l / 2 + t * l + rake, -1.5 + (sheer(t) + 1.5) * v, s * half(t, v)]
    }
    for (const s of [1, -1]) {
      const strip = (lo: number, hi: number, mm: Mat, n = 3) => {
        const rows: V3[][] = []
        for (let j = 0; j <= n; j++)
          rows.push(Array.from({ length: N + 1 }, (_, i) => at(i / N, lo + ((hi - lo) * j) / n, s)))
        k.skin(mm, rows, s < 0)
      }
      strip(0, 0.34, red, 1)
      strip(0.34, 1, m, 4)
      for (let i = 0; i < N; i++) k.bar(toned(m, 0.7), at(i / N, 1, s), at((i + 1) / N, 1, s), 0.12, 0.2)
    }
    const rows = [1, -1].map((s) =>
      Array.from({ length: N + 1 }, (_, i) => {
        const p = at(i / N, 1, s)
        p[1] -= 0.7
        return p
      }),
    )
    k.skin(deck, rows)
    const d = top - 0.7
    // Hatches, or boxes on deck
    if (load === 'boxes')
      for (let i = 0; i < Math.floor((l * 0.62) / 12.6); i++)
        for (let j = -1; j <= 1; j++)
          for (let v = 0; v < 1 + Math.floor(k.range(1, 3.4)); v++)
            if (Math.abs(j) * 2.5 + 1.2 < w)
              container(k, -l * 0.2 + i * 12.6 + 6, d + 0.8 + v * 2.6, j * 2.5, 12.19, 0)
    for (let i = 0; i < 4; i++)
      k.box(mat('plate', '#80664f', 0.8), -l * 0.17 + i * l * 0.155, d, 0, l * 0.135, 1.1, w * 1.35)
    if (load === 'bulk')
      for (let i = 0; i < 2; i++) {
        const u = -l * 0.1 + i * l * 0.31
        const c = mat('flat', '#c49a3a', 0.55, 0.1)
        k.rod(c, [u, d, 0], [u, d + 8, 0], 0.7, 0.6, 12)
        k.box(c, u, d + 7, 0, 2, 1.8, 2, '')
        k.bar(c, [u, d + 8.4, 0], [u + l * 0.15, d + 11, 0], 0.6)
        k.wire(dark, [u, d + 9.5, 0], [u + l * 0.15, d + 11, 0], 0, 0.04, 1)
        k.wire(dark, [u + l * 0.15, d + 11, 0], [u + l * 0.15, d + 3, 0], 0, 0.03, 1)
      }
    // House aft: decks of real windows
    const h = -l * 0.385,
      hw = w * 1.62,
      hd = l * 0.13
    for (let f = 0; f < 4; f++) {
      const shrink = 1 - f * 0.06,
        fy = d + f * 2.6
      k.box(white, h, fy, 0, hd * shrink, 2.5, hw * shrink, '')
      k.box(toned(white, 0.8), h, fy + 2.5, 0, hd * shrink + 0.9, 0.1, hw * shrink + 0.9, '')
      for (const s of [0, 1, 2, 3])
        k.at(h, 0, 0, (s * Math.PI) / 2, () => {
          const a = s % 2 ? hw * shrink : hd * shrink,
            o = (s % 2 ? hd * shrink : hw * shrink) / 2 + 0.02
          const n = Math.floor(a / (f === 3 ? 1.1 : 1.8))
          for (let i = 0; i < n; i++)
            lookIn(
              k,
              glassy(k, f === 3 ? 0.4 : 0.55),
              -a / 2 + (a * (i + 0.5)) / n,
              fy + 1.45,
              o,
              f === 3 ? 0.95 : 0.6,
              f === 3 ? 1 : 0.7,
            )
          if (k.gap() < 60) {
            k.bar(white, [-a / 2 - 0.4, fy + 3.6, o + 0.4], [a / 2 + 0.4, fy + 3.6, o + 0.4], 0.05)
            for (let i = 0; i <= n; i++)
              k.bar(
                white,
                [-a / 2 - 0.4 + ((a + 0.8) * i) / n, fy + 2.6, o + 0.4],
                [-a / 2 - 0.4 + ((a + 0.8) * i) / n, fy + 3.6, o + 0.4],
                0.04,
              )
          }
        })
      k.lamp(h + hd / 2 + 0.6, fy + 2.2, hw / 2 + 0.3, '#ffdfae', 0.8, 14, 0.55)
    }
    const f = d + 10.4
    k.box(mat('flat', hull, 0.6), h - hd * 0.36, f, 0, 2.2, 3.2, 1.9, '')
    k.box(dark, h - hd * 0.36, f + 3.2, 0, 2.3, 0.5, 2, '')
    k.rod(white, [h, f, 0], [h, f + 5.5, 0], 0.18, 0.1, 7)
    k.bar(white, [h, f + 3.8, -1.5], [h, f + 3.8, 1.5], 0.14)
    k.bar(white, [h, f + 2.6, -0.9], [h, f + 2.6, 0.9], 0.25)
    k.lamp(h, f + 5.7, 0, '#fff1d8', 0.6, 10, 0.8)
    k.rod(white, [l * 0.44, top, 0], [l * 0.44, top + 6, 0], 0.16, 0.08, 6)
    k.lamp(l * 0.44, top + 6, 0, '#fff1d8', 0.6, 10, 0.7)
    // Anchor pocket and draught marks near the bow
    for (const s of [-1, 1])
      for (let i = 0; i < 8; i++)
        k.box(
          mat('flat', '#d8d4c8', 0.8),
          l * 0.33,
          -0.2 + i * 0.5,
          s * (half(0.83, 0.5) + 0.06),
          0.22,
          0.2,
          0.08,
          '',
        )
  })
}

/** Ship-to-shore crane; the boom reaches along +z over the water. */
export function quayCrane(k: Kit, x: number, z: number, yaw: number, paint = '#b9552f', up = false, base = 0) {
  k.at(x, base, z, yaw, () => {
    const m = mat('sheet', paint, 0.6, 0.12),
      g = 7.5,
      s = 8.5,
      h = 24
    for (const e of [-1, 1]) {
      for (const q of [-1, 1]) {
        k.bar(m, [e * s, 1.5, q * g], [e * s, h, q * g * 0.85], 1, 1)
        k.box(dark, e * s, 0, q * g, 3.6, 1.1, 0.9, '')
        for (const w of [-1.2, -0.4, 0.4, 1.2])
          k.rod(rust, [e * s + w, 0.35, q * g - 0.3], [e * s + w, 0.35, q * g + 0.3], 0.35, 0.35, 10, true)
      }
      k.bar(m, [e * s, 11, -g], [e * s, 11, g], 0.9, 1.1)
      k.bar(m, [e * s, 11.5, -g], [e * s, h, g * 0.85], 0.5)
      k.bar(m, [e * s, h, -g], [e * s, h, g], 0.9)
      k.bar(m, [e * s, h, g * 0.7], [e * 1.6, h + 13, g * 0.45], 0.6)
      k.bar(m, [e * s, h, -g * 0.8], [e * 1.6, h + 13, g * 0.45], 0.45)
    }
    for (const q of [-1, 1]) {
      k.bar(m, [-s, 2.4, q * g], [s, 2.4, q * g], 0.8)
      k.bar(m, [-s, h, q * g * 0.85], [s, h, q * g * 0.85], 1)
    }
    k.bar(m, [-1.6, h + 13, g * 0.45], [1.6, h + 13, g * 0.45], 0.5)
    const boom = (from: number, to: number, lift: number) => {
      const n = Math.round(Math.abs(to - from) / 3.4)
      const p = (i: number, e: number, v: number): V3 => {
        const t = from + ((to - from) * i) / n
        return [e * 1.6, h + 0.6 + v + Math.max(0, t - g) * lift, lift ? g + (t - g) * 0.42 : t]
      }
      for (const e of [-1, 1])
        for (let i = 0; i < n; i++) {
          k.bar(m, p(i, e, 0), p(i + 1, e, 0), 0.32, 0.5)
          k.bar(m, p(i, e, 2), p(i + 1, e, 2), 0.24)
          k.bar(m, p(i, e, i % 2 ? 0 : 2), p(i + 1, e, i % 2 ? 2 : 0), 0.15)
          if (e > 0) k.bar(m, p(i, -1, 2), p(i + (i % 2 ? 0 : 1), 1, 2), 0.13)
        }
    }
    boom(-g - 11, g, 0)
    boom(g, g + 34, up ? 0.92 : 0)
    if (!up)
      for (const e of [-1.6, 1.6]) {
        k.wire(metal, [e, h + 13, g * 0.45], [e, h + 2.6, g + 30], 0, 0.09, 1)
        k.wire(metal, [e, h + 13, g * 0.45], [e, h + 2.6, g + 16], 0, 0.09, 1)
        k.wire(metal, [e, h + 13, g * 0.45], [e, h + 2.6, -g - 9], 0, 0.09, 1)
      }
    k.box(mat('sheet', '#c4c1b4', 0.6), 0, h + 0.8, -g - 5, 4.6, 3.2, 6.5, '')
    if (!up) {
      k.box(mat('sheet', '#c4c1b4', 0.6), 2.8, h - 2.2, g + 9, 1.8, 2.2, 2.4, '')
      for (const e of [-1, 1])
        for (const q of [-1, 1]) k.wire(dark, [e, h, g + 12 + q], [e, 14, g + 12 + q], 0, 0.03, 1)
      k.box(mat('flat', '#c69a35', 0.6), 0, 13.6, g + 12, 6, 0.4, 2.3, '')
    }
    for (const q of [-1, 0, 1]) k.lamp(q * 6, h - 1.2, g * 0.8, '#fff0d4', 2.6, 34, 1.1)
    k.box(mat('flat', '#ff3420', 0.5, 0, Kind.beacon), 0, h + 13.3, g * 0.45, 0.5, 0.5, 0.5, '')
  })
}

export function streetLamp(k: Kit, x: number, z: number, yaw: number, h = 7, tint = '#ffb566', power = 1.5) {
  k.at(x, 0, z, yaw, () => {
    const m = mat('flat', '#3e4646', 0.5, 0.5)
    k.rod(m, [0, 0, 0], [0, 0.9, 0], 0.11, 0.09, 8)
    k.rod(m, [0, 0.9, 0], [0, h - 0.4, 0], 0.07, 0.05, 8)
    k.rod(m, [0, h - 0.4, 0], [0, h, 0.5], 0.045, 0.04, 6)
    k.rod(m, [0, h, 0.5], [0, h + 0.08, 1.3], 0.04, 0.04, 6)
    k.box(m, 0, h + 0.04, 1.6, 0.26, 0.11, 0.7, '')
    k.box(mat('flat', tint, 0.4, 0, Kind.lamp), 0, h + 0.015, 1.62, 0.19, 0.03, 0.52, '')
    k.lamp(0, h - 0.05, 1.62, tint, power, 19, 0.75)
  })
}
/** Tall yard light with a crown of floods. */
export function floodMast(k: Kit, x: number, z: number, yaw: number, h = 18, tint = '#ffe3b8') {
  k.at(x, 0, z, yaw, () => {
    const m = mat('sheet', '#8b9191', 0.5, 0.5)
    k.box(mat('concrete', '#8c8a84', 0.9), 0, 0, 0, 1.1, 0.4, 1.1)
    k.rod(m, [0, 0.4, 0], [0, h, 0], 0.24, 0.11, 10)
    k.bar(m, [-1.7, h, 0], [1.7, h, 0], 0.14)
    k.bar(m, [-1.7, h - 0.8, 0], [1.7, h - 0.8, 0], 0.1)
    for (let i = 0; i < 4; i++) {
      const u = -1.4 + i * 0.93
      k.at(
        u,
        h - 0.3,
        0.2,
        0,
        () => {
          k.box(dark, 0, 0, 0, 0.55, 0.42, 0.22, '')
          k.quad(
            mat('flat', tint, 0.3, 0, Kind.lamp),
            [-0.24, 0.03, 0.115],
            [0.24, 0.03, 0.115],
            [0.24, 0.39, 0.115],
            [-0.24, 0.39, 0.115],
          )
        },
        0.7,
      )
    }
    k.lamp(0, h - 0.3, 0.8, tint, 7, 42, 1.7)
  })
}
/** Timber pole with crossarm; returns where its wires sit. */
export function pole(k: Kit, x: number, z: number, h = 8.5, yaw = 0): V3[] {
  const out: V3[] = []
  k.at(x, 0, z, yaw, () => {
    k.rod(mat('boards', '#9a8a78', 0.95), [0, 0, 0], [0, h, 0], 0.15, 0.11, 8, true)
    k.box(mat('boards', '#8b7c6a', 0.95), 0, h - 0.7, 0.13, 2.1, 0.13, 0.1, '')
    for (const e of [-0.95, -0.4, 0.4, 0.95]) {
      k.rod(mat('flat', '#54342a', 0.25), [e, h - 0.57, 0.13], [e, h - 0.36, 0.13], 0.045, 0.03, 6)
      out.push(k.world(e, h - 0.36, 0.13))
    }
  })
  return out
}
export function poleLine(k: Kit, at: [number, number][], h = 8.5) {
  const old = k.frame
  let last: V3[] | null = null
  at.forEach(([x, z], i) => {
    const [a, b] = [at[Math.max(0, i - 1)], at[Math.min(at.length - 1, i + 1)]]
    const now = pole(k, x, z, h, Math.atan2(b[0] - a[0], b[1] - a[1]))
    k.frame = new T.Matrix4()
    if (last) now.forEach((p, j) => k.wire(mat('flat', '#202324', 0.7), last![j], p, 0.55, 0.011, 7))
    k.frame = old
    last = now
  })
}
/** Lattice mast or pylon, square in plan. */
export function lattice(
  k: Kit,
  m: Mat,
  x: number,
  y: number,
  z: number,
  h: number,
  w0: number,
  w1: number,
  n: number,
  t = 0.12,
) {
  const p = (i: number, q: number): V3 => {
    const f = i / n,
      r = (w0 + (w1 - w0) * f) / 2
    return [x + (q === 0 || q === 3 ? -r : r), y + h * f, z + (q < 2 ? -r : r)]
  }
  for (let i = 0; i < n; i++)
    for (let q = 0; q < 4; q++) {
      k.bar(m, p(i, q), p(i + 1, q), t)
      k.bar(m, p(i, q), p(i + 1, (q + 1) % 4), t * 0.6)
      k.bar(m, p(i, (q + 1) % 4), p(i + 1, q), t * 0.6)
      k.bar(m, p(i + 1, q), p(i + 1, (q + 1) % 4), t * 0.6)
    }
}
export function pylon(k: Kit, x: number, z: number, yaw: number, h = 28): V3[] {
  const out: V3[] = []
  k.at(x, 0, z, yaw, () => {
    const m = mat('sheet', '#7d8586', 0.55, 0.5)
    lattice(k, m, 0, 0, 0, h, 5, 1.1, 8, 0.16)
    for (const [y, r] of [
      [h * 0.66, 5],
      [h * 0.8, 4],
      [h * 0.93, 3],
    ])
      for (const s of [-1, 1]) {
        k.bar(m, [0, y, 0], [s * r, y + 0.3, 0], 0.16)
        k.bar(m, [0, y + 1.5, 0], [s * r, y + 0.3, 0], 0.12)
        k.rod(mat('flat', '#4e5a58', 0.2), [s * r, y + 0.3, 0], [s * r, y - 1.3, 0], 0.1, 0.1, 6)
        out.push(k.world(s * r, y - 1.3, 0))
      }
  })
  return out
}

/** Quay face below the coping, with fenders, ladders, bollards. Runs along x and looks to +z; `low` is the water. */
export function quay(k: Kit, a: number, b: number, z: number, low: number, fenders = true) {
  const wall = mat('ashlar', '#8a857b', 0.92),
    lip = mat('concrete', '#96948b', 0.9),
    weed = mat('soil', '#4a5440', 0.8)
  k.quad(wall, [a, low + 0.55, z], [b, low + 0.55, z], [b, -0.28, z], [a, -0.28, z], [0.7, 0.7, 1, 1])
  k.quad(
    weed,
    [a, low - 1, z + 0.02],
    [b, low - 1, z + 0.02],
    [b, low + 0.55, z + 0.02],
    [a, low + 0.55, z + 0.02],
  )
  k.box(lip, (a + b) / 2, -0.3, z + 0.03, b - a, 0.27, 0.42, 'z')
  if (!fenders) return
  for (let x = a + 1.4; x < b - 0.6; x += 3.4) {
    k.rod(rubber, [x, low + 0.1, z + 0.17], [x, -0.42, z + 0.17], 0.17, 0.17, 8)
    k.wire(rust, [x - 0.4, -0.3, z + 0.1], [x + 0.4, -0.3, z + 0.1], 0.25, 0.018, 4)
  }
  const l = (a + b) / 2 + 0.6
  for (const e of [-0.22, 0.22]) k.bar(rust, [l + e, low - 0.4, z + 0.12], [l + e, -0.05, z + 0.12], 0.05)
  for (let y = low; y < -0.1; y += 0.3) k.bar(rust, [l - 0.22, y, z + 0.12], [l + 0.22, y, z + 0.12], 0.035)
}
