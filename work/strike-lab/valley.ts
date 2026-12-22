// node work/strike-lab/shoot.mjs valley <out> dusk_canyon day_factory_factory:1:4 dusk_all_tris dusk_valley_time info
import * as T from 'three'
import { loadAssets } from '../../src/strike/assets'
import { makeWeather, type Weather } from '../../src/strike/weather'
import { makeSea } from '../../src/strike/sea'
import { makeValley } from '../../src/strike/valley'
import { river } from '../../src/strike/valley/land'
const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
r.setSize(1600, 900); r.shadowMap.enabled = true; r.toneMapping = T.ACESFilmicToneMapping; r.info.autoReset = false
document.body.append(r.domElement)
const scene = new T.Scene()
const cam = new T.PerspectiveCamera(55, 16 / 9, 2, 60000)
const assets = await loadAssets(() => {})
const sky = makeWeather(r, scene, assets)
await sky.set('dusk')
const t0 = performance.now()
const site = makeValley({ renderer: r, assets, sky })
const build = performance.now() - t0
scene.add(site.root)
const sea = makeSea(assets, site.shore, site.extent); scene.add(sea.mesh)
const px = new Uint8Array(4)
const draw = () => { r.info.reset(); r.render(scene, cam); const g = r.getContext(); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px) }
const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
const run = (z: number, y = 90, ahead = 500, fov = 60): [T.Vector3, T.Vector3, number, number] => [v(river(z), y, z), v(river(z - ahead), y - 5, z - ahead), fov, 500]
const views: Record<string, [T.Vector3, T.Vector3, number, number]> = {
  coast: [v(-60, 170, 13900), v(river(11500), 130, 11000), 55, 900], mouth: run(11900), c10: run(10000), c8: run(8900), cable: run(8100, 110), c6: run(6300), c5: run(5400, 70), c4: run(4200), c3: run(3000), enter: run(2350, 120, 700), low: run(7000, 25, 400),
  rim: [v(river(6000) - 200, 520, 6900), v(river(5000), 180, 5200), 60, 900], valley: [v(120, 330, 1900), v(-100, 60, -300), 60, 1000], high: [v(400, 1500, 3800), v(0, 0, -400), 55, 1500], top: [v(0, 5200, 1500), v(0, 0, -100), 55, 1500], north: [v(200, 420, -2300), v(0, 60, 300), 60, 1000],
  factory: [v(-440, 75, -190), v(-560, 28, -540), 60, 380], yard: [v(-660, 24, -385), v(-560, 24, -490), 65, 220], bridge: [v(river(700) + 40, 55, 760), v(river(520) - 10, 30, 520), 60, 300], bridge2: [v(-120, 60, 330), v(100, 30, 520), 60, 300], field: [v(560, 95, 110), v(850, 14, -300), 60, 450], hangars: [v(720, 34, -190), v(850, 18, -330), 62, 260],
  stand: [v(-700, 16, -280), v(-575, 30, -520), 50, 300], bank: [v(260, 16, 640), v(60, 22, 520), 50, 260],
  strip: [v(250, 60, 440), v(150, 34, 525), 60, 200], wreck: [v(-470, 50, -350), v(-560, 22, -510), 60, 260], truss: [v(150, 60, 600), v(20, 34, 520), 60, 200],
  village: [v(-780, 75, 1290), v(-980, 14, 1050), 60, 350], street: [v(-880, 26, 1130), v(-1000, 20, 1060), 60, 200], depot: [v(-640, 50, 320), v(-760, 16, 190), 60, 220], tarn: [v(300, 160, -1500), v(560, 30, -2900), 60, 700], launcher: [v(site.defences.launchers[1].x + 60, site.defences.launchers[1].y + 40, 4420), site.defences.launchers[1], 60, 200], portal: [v(site.targets[1].position.x + 900, 75, 680), v(1700, 40, 520), 55, 500],
}
let was = 'dusk'
/** weather_view_target:damage:seconds */
;(window as any).shot = async (mode: string) => {
  if (mode === 'info') return (window as any).info()
  if (mode === 'leak') return (window as any).leak()
  const [w, at, hit] = mode.split('_')
  let bake = 0
  if (w !== was) { await sky.set((was = w) as Weather); const t = performance.now(); site.update(0, 0, cam.position); bake = Math.round(performance.now() - t) }
  for (const t of site.targets) t.setDamage(0)
  const [p, q, fov, wide] = views[at]
  cam.position.copy(p); cam.fov = fov; cam.updateProjectionMatrix(); cam.lookAt(q); cam.updateMatrixWorld()
  let secs = 0.1
  if (hit?.includes(':')) { const [id, d, s] = hit.split(':'); secs = +s; for (const t of site.targets) if (id === 'all' || t.id === id) t.setDamage(+d) }
  for (let i = 0; i < secs * 60; i++) site.update(1 / 60, i / 60, cam.position)
  sky.follow(q, wide); sea.update(12, cam.position, sky)
  draw(); draw(); const t = performance.now(); for (let i = 0; i < 6; i++) draw(); const on = (performance.now() - t) / 6
  const { calls, triangles } = r.info.render
  site.root.visible = false; draw(); const c0 = r.info.render.calls, k0 = r.info.render.triangles; const t2 = performance.now(); for (let i = 0; i < 6; i++) draw(); const off = (performance.now() - t2) / 6
  site.root.visible = true; draw()
  const parts: Record<string, number> = {}
  if (hit === 'tris') site.root.traverse((o) => { const m = o as T.InstancedMesh; if (m.geometry) parts[m.name] = (parts[m.name] ?? 0) + Math.round(((m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3) * (m.count ?? 1)) })
  if (hit === 'time') for (const n of ['land', 'pine', 'stone', 'clad', 'steel']) { const l: T.Object3D[] = []; site.root.traverse((o) => { if (o.name === n) l.push(o) }); const seen = l.map((o) => o.visible); l.forEach((o) => (o.visible = false)); draw(); const t = performance.now(); for (let i = 0; i < 6; i++) draw(); parts[n] = +(on - (performance.now() - t) / 6).toFixed(1); l.forEach((o, i) => (o.visible = seen[i])) }
  draw()
  return { parts, build: Math.round(build), bake, frame: +on.toFixed(1), without: +off.toFixed(1), calls: calls - c0, tris: triangles - k0 }
}
;(window as any).info = () => ({ targets: site.targets.map((t) => [t.id, t.hp, ...t.position.toArray().map(Math.round), 'ground', Math.round(site.height(t.position.x, t.position.z))]), defences: Object.fromEntries(Object.entries(site.defences).map(([k, l]) => [k, l.map((p) => [...p.toArray().map(Math.round), +(site.height(p.x, p.z) - p.y).toFixed(1)])])), masts: site.masts, wetRoads: site.movers!.map((m) => [m.id, Math.min(...m.path.map(([x, z]) => Math.round(site.height(x, z)))), m.path.length]) })
/** Counts what stays on the GPU after the map is thrown away. */
;(window as any).leak = () => {
  const a = { ...r.info.memory }
  for (let i = 0; i < 2; i++) { const s = makeValley({ renderer: r, assets, sky }); scene.add(s.root); s.update(0, 0, cam.position); draw(); s.dispose() }
  draw()
  return { before: a, after: { ...r.info.memory } }
}
;(window as any).ready = true
