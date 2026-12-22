import * as T from 'three'
import { loadAssets } from '../../src/strike/assets'
import { makeCity } from '../../src/strike/city'
import { makeSea } from '../../src/strike/sea'
import { makeWeather, type Weather } from '../../src/strike/weather'
import type { Actor } from '../../src/strike/crowd'
const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
r.setSize(1600, 900); r.shadowMap.enabled = true; r.toneMapping = T.ACESFilmicToneMapping
document.body.append(r.domElement)
const assets = await loadAssets(() => {})
const scene = new T.Scene(), sky = makeWeather(r, scene, assets)
await sky.set('day')
const t0 = performance.now()
const city = makeCity({ renderer: r, assets, sky }); const build = Math.round(performance.now() - t0)
scene.add(city.root)
const sea = makeSea(assets, city.shore, city.extent); scene.add(sea.mesh)
const crowd = assets.crowd(); scene.add(crowd.root)
// Walkers near the square, market and harbour
const near = city.walks.nodes.map((n, i) => ({ i, d: Math.hypot(n.x + 60, n.z - 190) })).sort((a, b) => a.d - b.d).slice(0, 170)
const people: Actor[] = Array.from({ length: 150 }, (_, k) => {
  const a = near[(k * 7) % near.length].i, b = city.walks.links[a][k % city.walks.links[a].length], A = city.walks.nodes[a], B = city.walks.nodes[b], t = ((k * 0.618) % 1), side = ((k % 5) - 2) * 0.22
  const l = Math.hypot(B.x - A.x, B.z - A.z) || 1, x = A.x + (B.x - A.x) * t - ((B.z - A.z) / l) * side, z = A.z + (B.z - A.z) * t + ((B.x - A.x) / l) * side
  return { model: k % 13, x, y: city.height(x, z), z, heading: Math.atan2(B.x - A.x, -(B.z - A.z)), clip: (['walk', 'walk', 'walk', 'talk', 'phone'] as const)[k % 5], phase: k * 0.37, scale: 1, wound: 0, heat: 1 }
})
const cam = new T.PerspectiveCamera(45, 16 / 9, 0.5, 30000)
type View = [Weather, number[], number[], number, number]
const views: Record<string, View> = {
  island: ['day', [-900, 820, 1150], [0, 0, 20], 45, 900],
  drone: ['day', [-330, 330, 560], [-30, 0, 150], 38, 420],
  north: ['day', [330, 260, -480], [40, 0, -60], 40, 420],
  down: ['day', [-60, 520, 200], [-60, 0, 170], 34, 260],
  zoom: ['day', [-300, 210, 420], [-30, 6, 170], 16, 130],
  harbour: ['day', [-60, 60, 430], [190, 8, 300], 48, 260],
  terminal: ['day', [90, 120, 560], [300, 5, 350], 45, 260],
  yard: ['day', [-190, 32, 440], [-262, 4, 385], 45, 90],
  beach: ['day', [-560, 60, 480], [-430, 0, 230], 50, 260],
  street: ['day', [-172, 4.7, 121], [-100, 6.5, 119], 62, 70],
  corner: ['day', [-39.5, 4.6, 114], [-60, 8, 60], 62, 70],
  avenue: ['day', [-101, 4.6, 226], [30, 6, 231], 62, 80],
  plaza: ['day', [-33, 4.6, 214], [4, 5.5, 170], 62, 70],
  suburb: ['day', [-300, 60, -60], [-420, 5, -200], 50, 200],
  dusk: ['dusk', [-330, 260, 560], [0, 0, 170], 42, 420],
  night: ['night', [-300, 230, 480], [0, 0, 150], 42, 420],
  nightstreet: ['night', [-172, 4.7, 121], [-100, 6.5, 119], 62, 70],
  storm: ['storm', [-330, 280, 560], [-10, 0, 150], 42, 420],
  stormstreet: ['storm', [-39.5, 4.6, 114], [-60, 8, 60], 62, 70],
  base: ['day', [430, 130, -90], [520, 0, -235], 45, 200],
}
let weather: Weather = 'day', clock = 0
async function view(v: View) {
  if (v[0] !== weather) { await sky.set(v[0]); weather = v[0] }
  cam.position.set(v[1][0], v[1][1], v[1][2]); cam.fov = v[3]; cam.updateProjectionMatrix(); cam.lookAt(v[2][0], v[2][1], v[2][2]); cam.updateMatrixWorld()
  sky.follow(new T.Vector3(v[2][0], 0, v[2][2]), v[4])
}
const tick = (dt: number) => { clock += dt; city.update(dt, clock, cam.position); sea.update(clock, cam.position, sky.state === undefined ? sky : sky) ; crowd.update(people, cam.position) }
const gl = r.getContext(), pixel = new Uint8Array(4)
const draw = () => { r.render(scene, cam); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel) }
;(window as any).city = city
;(window as any).shot = async (mode: string) => {
  const [name, arg] = mode.split('_')
  if (name === 'dispose') { const before = { ...r.info.memory }; scene.remove(city.root); city.dispose(); return { before, after: { ...r.info.memory } } }
  for (const t of city.targets) t.setDamage(0)
  if (name === 'damage' || name === 'crash' || name === 'closedamage') {
    // One street of targets at rising damage; "crash" freezes a collapse partway
    const list = city.targets.filter((t) => t.kind === 'building' && t.half.y > 6 && t.half.y < 16 && t.position.z < 235 && t.position.x < 160).slice(0, 24), eye = new T.Vector3(-150, 90, 330)
    const levels = [0.15, 0.35, 0.55, 0.8, 1]
    await view(['day', name === 'closedamage' ? [-60, 40, 300] : [eye.x, eye.y, eye.z], [-60, 5, 200], name === 'closedamage' ? 40 : 42, 150])
    tick(0.02)
    const sorted = list.sort((a, b) => b.position.z - a.position.z)
    sorted.forEach((t, i) => t.setDamage(levels[i % 5], new T.Vector3(t.position.x - t.half.x * 0.4, t.position.y + t.half.y * 0.7, t.position.z + t.half.z)))
    const until = name === 'crash' ? +(arg ?? 1.2) : 4
    for (let t = 0; t < until; t += 1 / 30) tick(1 / 30)
  } else if (name === 'one') {
    // one_<target id>_<amount>_<seconds>
    const [, id, amount, seconds] = mode.split('_'), t = city.targets.find((q) => q.id === id)!, f = [Math.sin(t.heading), -Math.cos(t.heading)], g = Math.max(t.half.x, t.half.y, t.half.z), k = t.half.y > 5 ? 3 : 2.6
    await view(['day', [t.position.x + f[0] * g * k - f[1] * g * 1.6, t.position.y + g * 2.6, t.position.z + f[1] * g * k + f[0] * g * 1.6], [t.position.x, t.position.y - t.half.y * 0.2, t.position.z], 42, 90]); tick(0.02)
    t.setDamage(+amount, new T.Vector3(t.position.x + f[0] * t.half.z - f[1] * t.half.x * 0.4, t.position.y + t.half.y * 0.4, t.position.z + f[1] * t.half.z + f[0] * t.half.x * 0.4))
    for (let q = 0; q < +seconds; q += 1 / 30) tick(1 / 30)
  } else if (name === 'portdamage') {
    await view(['day', [40, 60, 470], [240, 8, 370], 50, 220]); tick(0.02)
    city.targets.forEach((t) => { if (t.id === 'crane-1') t.setDamage(0.6); if (t.id === 'crane-2' || t.id === 'fuel' || t.id === 'warehouse-2') t.setDamage(1); if (t.id === 'crane-3') t.setDamage(1) })
    for (let t = 0; t < 5; t += 1 / 30) tick(1 / 30)
  } else { if (!views[name]) throw new Error('no view ' + name); await view(views[name]); tick(0.02) }
  draw(); tick(0.02); draw()
  const t = performance.now(); for (let i = 0; i < 5; i++) { tick(0.001); draw() }
  const ms = (performance.now() - t) / 5, all = { calls: r.info.render.calls, tris: r.info.render.triangles }
  crowd.root.visible = false; r.shadowMap.enabled = false; r.shadowMap.autoUpdate = false; draw(); const only = { calls: r.info.render.calls, tris: r.info.render.triangles }
  crowd.root.visible = true; r.shadowMap.enabled = true; r.shadowMap.autoUpdate = true; draw()
  if (mode === 'street' || mode === 'island') { const l: string[] = []; city.root.traverse((o) => { if (o instanceof T.Mesh) { const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3, k = o instanceof T.InstancedMesh ? o.count : g instanceof T.InstancedBufferGeometry ? g.instanceCount : 1; if (n * k > 25000 && o.visible) l.push(`${o.name || 'mesh'}:${n}x${k}=${Math.round((n * k) / 1000)}k`) } }); console.warn(l.join(' ')) }
  return { build, ms: +ms.toFixed(1), all, noShadowNoCrowd: only, textures: r.info.memory.textures }
}
;(window as any).list = () => city.targets.map((t) => `${t.id}@${t.position.x | 0},${t.position.z | 0} h${t.half.y * 2 | 0} f${Math.round(t.heading * 57)}`).join(' ')
console.warn((window as any).list())
;(window as any).ready = true
