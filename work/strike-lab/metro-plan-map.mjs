// Top-down plan maps and stats: node --import tsx work/strike-lab/metro-plan-map.mjs <outdir> [ids]
import { writeFileSync, mkdirSync } from 'node:fs'
import { deflateSync, crc32 } from 'node:zlib'
import { cities } from '../../src/strike/metro/atlas.ts'
import { makeMetroPlan } from '../../src/strike/metro/plan.ts'
const out = process.argv[2] ?? '/tmp/metro-maps'
const only = process.argv[3]?.split(',')
mkdirSync(out, { recursive: true })
const png = (w, h, rgb) => {
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3)
  const chunk = (t, d) => {
    const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), c = Buffer.alloc(4)
    l.writeUInt32BE(d.length); c.writeUInt32BE(crc32(b))
    return Buffer.concat([l, b, c])
  }
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
for (const spec of cities) {
  if (only && !only.includes(spec.id)) continue
  const t0 = Date.now()
  const p = makeMetroPlan(spec)
  const ms = Date.now() - t0
  const S = 900, E = p.extent, img = Buffer.alloc(S * S * 3)
  const set = (x, z, c) => {
    const i = Math.floor(((x + E / 2) / E) * S), j = Math.floor(((z + E / 2) / E) * S)
    if (i >= 0 && j >= 0 && i < S && j < S) img.set(c, (j * S + i) * 3)
  }
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = ((i + 0.5) / S) * E - E / 2, z = ((j + 0.5) / S) * E - E / 2, h = p.ground(x, z)
    const s = Math.max(0.5, Math.min(1.35, 1 + (p.ground(x - 12, z - 12) - h) * -0.03))
    img.set(h < 0 ? [50, 90, 140] : [120, 140, 90].map((v) => Math.min(255, (v + h * 0.35) * s)), (j * S + i) * 3)
  }
  const line = (a, b, c, w) => {
    const L = Math.hypot(b.x - a.x, b.z - a.z), k = E / S
    for (let s = 0; s <= L; s += k / 2) for (let o = -w; o <= w; o += k) set(a.x + ((b.x - a.x) * s) / L - ((b.z - a.z) / L) * o, a.z + ((b.z - a.z) * s) / L + ((b.x - a.x) / L) * o, c)
  }
  for (const l of p.lots) {
    const c = Math.cos(l.heading), s = Math.sin(l.heading)
    for (let u = -l.w / 2; u <= l.w / 2; u += 2.5) for (let v = -l.d / 2; v <= l.d / 2; v += 2.5)
      set(l.x + u * c - v * s, l.z + u * s + v * c, l.style === 'tower' ? [40, 40, 60] : l.style === 'factory' ? [150, 80, 60] : l.style === 'office' ? [190, 190, 200] : [225, 200, 170])
  }
  for (const e of p.edges) line(p.roads.nodes[e.a], p.roads.nodes[e.b], e.bridge >= 0 ? [255, 180, 0] : [45, 45, 45], e.half * 0.8)
  for (let i = 0; i < p.trees.length; i += 6) set(p.trees[i], p.trees[i + 2], [30, 80, 30])
  for (const v of Object.values(p.places)) for (let u = -14; u < 14; u += 3) for (let w = -14; w < 14; w += 3) set(v.x + u, v.z + w, [255, 0, 200])
  writeFileSync(`${out}/${spec.id}.png`, png(S, S, img))
  let len = 0
  for (const e of p.edges) len += Math.hypot(p.roads.nodes[e.a].x - p.roads.nodes[e.b].x, p.roads.nodes[e.a].z - p.roads.nodes[e.b].z)
  console.log(spec.id, 'ms', ms, 'lots', p.lots.length, 'towers', p.lots.filter((l) => l.style === 'tower').length, 'nodes', p.roads.nodes.length, 'km', (len / 1000).toFixed(1), 'bridges', p.bridges.length, 'trees', p.trees.length / 6, 'parked', p.parked.length)
}
