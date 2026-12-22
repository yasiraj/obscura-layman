// Bends, clearance and an autopilot run through the canyon. Bundle with valley-check.mjs.
import * as T from 'three'
import { fly, chase, makeAircraft } from '../../src/strike/flight'
import { valleyPlan } from '../../src/strike/valley/plan'
import { river, halfWidth, centreLine } from '../../src/strike/valley/land'
let t = performance.now()
const { land, approach: points } = valleyPlan()
const approach = points.map((p) => new T.Vector3(p.x, p.y, p.z))
console.log('build ms', Math.round(performance.now() - t), 'tiles', land.tiles.length, 'tris', land.tiles.reduce((s, x) => s + x.n * x.n * 2, 0), 'by size', JSON.stringify(land.tiles.reduce((o: any, x) => ((o[x.size] = (o[x.size] ?? 0) + 1), o), {})))
for (const [name, from, to] of [['canyon', 11500, 2200], ['valley', 2200, 0]] as const) { let r = 1e9, at = 0
for (let z = from; z > to; z -= 20) { const a = river(z - 60), b = river(z), c = river(z + 60), s = (c - a) / 120, k = Math.abs(a + c - 2 * b) / 3600 / (1 + s * s) ** 1.5; if (1 / k < r) (r = 1 / k), (at = z) }
console.log(name, 'least radius', Math.round(r), 'at z', at) }
let floor = [1e9, 0], rims: number[] = [], lane = 1e9, laneAt = 0
for (const [x, z] of centreLine(11300, 2400, 50)) {
  floor = [Math.min(floor[0], halfWidth(z) * 2), Math.max(floor[1], halfWidth(z) * 2)]
  const s = (river(z - 1) - river(z + 1)) / 2, m = Math.hypot(1, s)
  for (const o of [-1, 1]) { let d = 0; while (d < 300 && land.height(x + (o * d) / m, z + (o * d * s) / m) < 90) d += 2; if (d < lane) (lane = d), (laneAt = z); let top = 0; for (let e = 100; e < 420; e += 10) top = Math.max(top, land.height(x + (o * e) / m, z + (o * e * s) / m)); rims.push(top) }
}
rims.sort((a, b) => a - b)
console.log('floor width', floor.map(Math.round), 'rim low/5%/median/high', Math.round(rims[0]), Math.round(rims[(rims.length * 0.05) | 0]), Math.round(rims[rims.length >> 1]), Math.round(rims[rims.length - 1]), 'half gap at 90 m', lane, 'z', laneAt)
for (const speed of [230, 250]) {
  const jet = makeAircraft(new T.Vector3(approach[0].x + 40, 150, 13600), 0.04, speed)
  const stick = { pitch: 0, roll: 0, yaw: 0, throttle: 0, boost: false, brake: false }
  let near = 1e9, nearAt = 0, touched = '', off = 0, i = 0, g = 0
  for (let n = 0; n < 60 * 90 && jet.position.z > 300; n++) {
    while (i < approach.length - 1 && approach[i].distanceTo(jet.position) < 330) i++
    chase(jet, approach[i], 30, stick)
    stick.throttle = jet.speed < speed ? 1 : -1; stick.brake = jet.speed > speed + 12
    fly(jet, stick, 1 / 60)
    const p = jet.position, h = land.height(p.x, p.z)
    if (p.z < 11500) { off = Math.max(off, Math.abs(p.x - river(p.z))); g = Math.max(g, jet.g); let c = p.y - Math.max(0, h); for (let a = 0; a < 16; a++) for (let d = 5; d < Math.min(c, 120); d += 5) if (land.height(p.x + Math.cos(a / 2.55) * d, p.z + Math.sin(a / 2.55) * d) > p.y - 3) { c = d; break } if (c < near) (near = c), (nearAt = Math.round(p.z)) }
    if (p.y < h + 1.4) { touched = `HIT at ${p.toArray().map(Math.round)}`; break }
  }
  console.log(speed, 'm/s:', touched || 'clean', 'end', jet.position.toArray().map(Math.round), 'nearest rock', Math.round(near), 'at z', nearAt, 'most off line', Math.round(off), 'most g', g.toFixed(1), 'ended at', Math.round(jet.speed))
}
{ const t = performance.now(); let s = 0; for (let i = 0; i < 1e6; i++) s += land.height((i * 37) % 9000 - 4500, (i * 53) % 14000 - 2000); console.log('height ns', Math.round(performance.now() - t), s > 0) }
