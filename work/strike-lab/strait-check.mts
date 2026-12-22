// npx tsx work/strike-lab/strait-check.mts [map.ppm]: mover paths stay on open water, defences stand on level land.
import { writeFileSync } from 'node:fs'
import { PENS, STACKS, makeRelief } from '../../src/strike/strait/relief'
import * as plan from '../../src/strike/strait/plan'
const t0 = performance.now(); const land = makeRelief(plan.pads); const t1 = performance.now(); let bad = 0
const no = (s: string) => { bad++; console.log('BAD', s) }
land.shore(); console.log('build ms', (t1 - t0) | 0, 'shore ms', (performance.now() - t1) | 0)
let t = performance.now(), s = 0; for (let i = 0; i < 200000; i++) s += land.height((i * 37) % 3000 - 1500, (i * 53) % 9000 - 1000); console.log('height ns', (((performance.now() - t) / 200000) * 1e6) | 0)
const need: Record<string, [number, number]> = { freighter: [250, 77], corvette: [70, 46], ferry: [50, 25], skiff: [25, 6] }
const seg = (p: [number, number][]) => { const o: [number, number][] = []; for (let i = 0; i + 1 < p.length; i++) { const d = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]); for (let k = 0; k <= d; k += 10) o.push([p[i][0] + ((p[i + 1][0] - p[i][0]) * k) / d, p[i][1] + ((p[i + 1][1] - p[i][1]) * k) / d]) } return o }
const tracks = plan.movers.map((m) => ({ m, p: seg(m.path) }))
for (const { m, p } of tracks) {
  let c = 1e9, at = [0, 0], rig = 1e9, wet = -1e9
  for (const q of p) { const d = land.clear(...q); if (d < c) (c = d), (at = q); rig = Math.min(rig, Math.max(Math.abs(q[0]) - 36, Math.abs(q[1]) - 36)); for (let a = 0; a < 16; a++) wet = Math.max(wet, land.height(q[0] + Math.cos(a / 2.55) * need[m.craft][1], q[1] + Math.sin(a / 2.55) * need[m.craft][1])) }
  console.log(m.id, 'rock', c | 0, 'at', at.map(Math.round).join(), 'platform', rig | 0, 'seabed', wet.toFixed(1), 'length', p.length * 10)
  let dry = 1e9; for (const q of p) for (let r = 10; r <= 400 && r < dry; r += 10) for (let a = 0; a < 48; a++) if (land.height(q[0] + Math.cos(a / 7.64) * r, q[1] + Math.sin(a / 7.64) * r) > -0.4) { dry = r; break }
  console.log('   measured to rock', dry)
  if (dry < need[m.craft][0] || wet > -2 || rig < 150) no(m.id)
  for (const b of plan.BEACONS) for (const q of p) if (Math.hypot(q[0] - b[0], q[1] - b[1]) < need[m.craft][1] + 15) { no(m.id + ' beacon ' + b); break }
}
for (let i = 0; i < tracks.length; i++) for (let j = i + 1; j < tracks.length; j++) { let d = 1e9; for (const a of tracks[i].p) for (const b of tracks[j].p) d = Math.min(d, Math.hypot(a[0] - b[0], a[1] - b[1])); if (d < need[tracks[i].m.craft][1] + need[tracks[j].m.craft][1] + 30) no(tracks[i].m.id + ' x ' + tracks[j].m.id + ' ' + (d | 0)) }
for (const { m, p } of tracks) if (m.craft === 'freighter') { let top = -99, mast = 1e9; for (let i = 0; i + 1 < p.length; i++) { const dx = p[i + 1][0] - p[i][0], dz = p[i + 1][1] - p[i][1], l = Math.hypot(dx, dz) || 1; for (const s of [-1, 1]) for (let o = 60; o <= 260; o += 10) for (let a = -400; a <= 400; a += 100) { const x = p[i][0] - (dz / l) * s * o + (dx / l) * a, z = p[i][1] + (dx / l) * s * o + (dz / l) * a; top = Math.max(top, land.height(x, z)); for (const b of plan.BEACONS) mast = Math.min(mast, Math.hypot(x - b[0], z - b[1])) } } console.log(m.id, 'fly-past 60-260 m to either side: highest ground', top.toFixed(0)); if (top > 0) no(m.id + ' fly-past') }
for (const b of plan.BEACONS) { let d = 1e9; for (const q of seg(plan.ROUTE.map((r) => [r[0], r[2]]))) d = Math.min(d, Math.hypot(q[0] - b[0], q[1] - b[1])); if (d < 70 || land.clear(...b) < 25) no('beacon ' + b + ' route ' + (d | 0) + ' rock ' + (land.clear(...b) | 0)) }
for (const [n, l] of Object.entries({ launchers: plan.launchers, radars: plan.radars, guns: plan.guns, depot: [plan.DEPOT], mast: [plan.MAST], light: [plan.LIGHT] })) for (const p of l) { let lo = 1e9, hi = -1e9; for (let a = 0; a < 24; a++) for (const k of [0.3, 0.7, 1]) { const y = land.height(p.x + Math.cos(a / 3.82) * p.r * k, p.z + Math.sin(a / 3.82) * p.r * k); lo = Math.min(lo, y); hi = Math.max(hi, y) } console.log(n, p.x, p.z, 'y', p.y.toFixed(1), 'spread', (hi - lo).toFixed(2)); if (hi - lo > 0.3 || lo < 4) no(n) }
{ let worst = 1e9, at = ''; for (let i = 0; i + 1 < plan.ROUTE.length; i++) for (let k = 0; k < 100; k++) { const [a, b] = [plan.ROUTE[i], plan.ROUTE[i + 1]], x = a[0] + ((b[0] - a[0]) * k) / 100, y = a[1] + ((b[1] - a[1]) * k) / 100, z = a[2] + ((b[2] - a[2]) * k) / 100; for (let d = 0; d < 200; d += 5) if (d < worst) for (let q = 0; q < 24; q++) if (land.height(x + Math.cos(q / 3.82) * d, z + Math.sin(q / 3.82) * d) > y - 15) { worst = d; at = `${x | 0},${z | 0}` } } console.log('route side clearance', worst, 'at', at); if (worst < 30) no('route') }
for (const x of [PENS.x - 120, PENS.x, PENS.x + 120]) console.log('pens front', land.height(x, -400).toFixed(1), 'behind', land.height(x, -520).toFixed(1), land.height(x, -560).toFixed(1))
if (process.argv[2]) {
  const S = 12, w = Math.ceil(6300 / S), h = Math.ceil(12400 / S), o = Buffer.alloc(w * h * 3)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = -3150 + i * S, z = -2800 + j * S, y = land.height(x, z), y2 = land.height(x + S, z), v = y < 0 ? [20, 50, 90] : [70 + y / 2 + (y - y2) * 6, 80 + y / 2 + (y - y2) * 6, 60 + y / 2 + (y - y2) * 6]; o.set(v.map((c) => Math.max(0, Math.min(255, c))), (j * w + i) * 3) }
  const dot = (x: number, z: number, c: number[], r = 1) => { for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const i = Math.round((x + 3150) / S) + a, j = Math.round((z + 2800) / S) + b; if (i >= 0 && j >= 0 && i < w && j < h) o.set(c, (j * w + i) * 3) } }
  for (const { m, p } of tracks) for (const q of p) dot(q[0], q[1], m.side === 'rival' ? [255, 60, 60] : [255, 220, 60], 0)
  for (const p of plan.pads) dot(p.x, p.z, [255, 90, 220], 2); for (const p of seg(plan.ROUTE.slice(2).map((r) => [r[0], r[2]]))) dot(...p, [90, 255, 200], 0); for (let a = -36; a < 37; a += 12) for (let b = -36; b < 37; b += 12) dot(a, b, [255, 255, 255])
  writeFileSync(process.argv[2], Buffer.concat([Buffer.from(`P6 ${w} ${h} 255\n`), o]))
}
let area = 0; for (const y of land.h) if (y > 0) area++; console.log('land km2', ((area * 49) / 1e6).toFixed(1), 'stacks', STACKS.length, bad ? bad + ' PROBLEMS' : 'all good'); process.exit(bad ? 1 : 0)
