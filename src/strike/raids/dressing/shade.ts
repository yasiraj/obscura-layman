/** Soft corner shadows baked into the vertices of one prop. */
import type { Mesh } from './kit'

const rays: [number, number, number][] = Array.from({ length: 16 }, (_, i) => {
  const y = 1 - ((i + 0.5) / 16) * 2,
    r = Math.sqrt(1 - y * y),
    a = i * 2.399963
  return [Math.cos(a) * r, y, Math.sin(a) * r]
})

export function shadeCorners(m: Mesh, w: number, h: number, d: number) {
  const cell = Math.max(0.02, Math.cbrt((w * h * d) / 26000), Math.max(w, h, d) / 90)
  const nx = Math.ceil(w / cell) + 2,
    ny = Math.ceil(h / cell) + 2,
    nz = Math.ceil(d / cell) + 2
  const full = new Uint8Array(nx * ny * nz)
  const at = (x: number, y: number, z: number) => {
    const i = ((x + w / 2) / cell + 1) | 0,
      j = (y / cell + 1) | 0,
      k = ((z + d / 2) / cell + 1) | 0
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : (k * ny + j) * nx + i
  }
  const p = m.pos
  for (let t = 0; t < m.idx.length; t += 3) {
    let a = m.idx[t] * 3,
      b = m.idx[t + 1] * 3,
      c = m.idx[t + 2] * 3
    const side = (i: number, j: number) => Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1], p[j + 2] - p[i + 2])
    let ab = side(a, b)
    const bc = side(b, c),
      ca = side(c, a)
    // Walk along the longest side and step across, so slivers cost a line and not a square.
    if (bc >= ab && bc >= ca) [a, b, c, ab] = [b, c, a, bc]
    else if (ca >= ab) [a, b, c, ab] = [c, a, b, ca]
    if (ab < 1e-9) continue
    const e = p[c] - p[a],
      f = p[c + 1] - p[a + 1],
      g = p[c + 2] - p[a + 2]
    const ux = p[b] - p[a],
      uy = p[b + 1] - p[a + 1],
      uz = p[b + 2] - p[a + 2]
    const tall = Math.sqrt(Math.max(0, e * e + f * f + g * g - ((e * ux + f * uy + g * uz) / ab) ** 2))
    const rows = Math.ceil(tall / (cell * 0.9)),
      columns = Math.ceil(ab / (cell * 0.9))
    for (let r = 0; r <= rows; r++) {
      const v = rows ? r / rows : 0,
        n = Math.ceil(columns * (1 - v))
      for (let k = 0; k <= n; k++) {
        const u = n ? (k / n) * (1 - v) : 0
        const q = at(p[a] + ux * u + e * v, p[a + 1] + uy * u + f * v, p[a + 2] + uz * u + g * v)
        if (q >= 0) full[q] = 1
      }
    }
  }
  const steps = [1, 2.2, 3.8, 6]
  for (let v = 0; v < m.count; v++) {
    const x = p[v * 3],
      y = p[v * 3 + 1],
      z = p[v * 3 + 2]
    const a = m.nor[v * 3],
      b = m.nor[v * 3 + 1],
      c = m.nor[v * 3 + 2]
    let open = 0,
      all = 0
    for (const r of rays) {
      const f = r[0] * a + r[1] * b + r[2] * c
      if (f < 0.12) continue
      all += f
      let clear = 1
      for (let s = 0; s < steps.length; s++) {
        const l = steps[s] * cell
        const py = y + b * cell * 1.1 + r[1] * l
        // The floor blocks light too, though it also bounces some back.
        if (py < 0) {
          clear = 0.35 + s * 0.12
          break
        }
        const q = at(x + a * cell * 1.1 + r[0] * l, py, z + c * cell * 1.1 + r[2] * l)
        if (q >= 0 && full[q]) {
          clear = s * 0.17
          break
        }
      }
      open += f * clear
    }
    m.tint[v * 4 + 3] = Math.round(255 * Math.max(0.16, Math.min(1, all ? (open / all) * 1.08 : 1)))
  }
}
