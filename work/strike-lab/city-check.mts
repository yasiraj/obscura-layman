// Numeric layout check: paths stay on dry land and out of buildings.
import { makePlan, terrain } from '../../src/strike/city/plan'
const t0 = performance.now(); const p = makePlan(); const ms = performance.now() - t0
const check = (n: any, name: string) => {
  let hits = 0, wet = 0, len = 0, links = 0; const bad: any[] = []
  n.links.forEach((l: number[], a: number) => l.forEach((b) => { if (b < a) return; links++
    const A = n.nodes[a], B = n.nodes[b], d = Math.hypot(B.x - A.x, B.z - A.z), s = Math.ceil(d / 0.5); len += d; let h = false
    for (let i = 0; i <= s; i++) { const x = A.x + (B.x - A.x) * i / s, z = A.z + (B.z - A.z) * i / s; if (p.blocked(x, z, name === 'walks' ? 0.3 : 0)) h = true; if (p.height(x, z) < 1) wet++ }
    if (h) { hits++; bad.push([A, B].map((q) => [q.x | 0, q.z | 0])) } }))
  const seen = new Set([0]), st = [0]; while (st.length) for (const b of n.links[st.pop()!]) if (!seen.has(b)) seen.add(b), st.push(b)
  console.log(name, { nodes: n.nodes.length, links, km: +(len / 1000).toFixed(1), blockedLinks: hits, wet, connected: seen.size === n.nodes.length }, JSON.stringify(bad.slice(0, 5)))
}
console.log('plan ms', ms | 0, 'bodies', p.bodies.length, 'targets', p.targets.length + 5, 'patches', p.patches.length)
check(p.walks, 'walks'); check(p.roads, 'roads')
console.log(Object.fromEntries(Object.entries(p.props).map(([k, v]) => [k, v.length / 11])), 'lamps', p.lamps.length, 'wires', p.wires.length / 6)
console.log(p.places)
const f: any = {}; p.bodies.forEach((b) => (f[b.floors] = (f[b.floors] || 0) + 1)); console.log('floors', f)
let o = 0; p.bodies.forEach((a, i) => p.bodies.forEach((b, j) => { if (j > i && a.target !== -2 && b.target !== -2 && Math.hypot(a.x - b.x, a.z - b.z) < Math.min(a.w, a.d, b.w, b.d) * 0.8) o++ })); console.log('overlaps', o)

// Shortest walks between story places
const near = (n: any, q: any) => n.nodes.reduce((b: number, a: any, i: number) => (Math.hypot(a.x - q.x, a.z - q.z) < Math.hypot(n.nodes[b].x - q.x, n.nodes[b].z - q.z) ? i : b), 0)
const route = (n: any, A: any, B: any) => { const s = near(n, A), e = near(n, B), d = n.nodes.map(() => 1e9), open = new Set<number>([s]); d[s] = 0; while (open.size) { let a = -1; for (const i of open) if (a < 0 || d[i] < d[a]) a = i; open.delete(a); for (const b of n.links[a]) { const q = d[a] + Math.hypot(n.nodes[a].x - n.nodes[b].x, n.nodes[a].z - n.nodes[b].z); if (q < d[b]) (d[b] = q), open.add(b) } } return [d[e] | 0, n.nodes[s], n.nodes[e]] }
console.log('market>workshop', route(p.walks, p.places.market, p.places.workshop), 'truck workshop>terminal', route(p.roads, p.places.workshop, p.places.terminal), 'places blocked', Object.entries(p.places).filter(([, v]) => p.blocked(v.x, v.z, 0.5)).map((x) => x[0]))
