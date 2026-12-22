import * as T from 'three'
import { loadAssets } from '../../src/strike/assets'
import { makeWeather, type Weather } from '../../src/strike/weather'
import { makeSea } from '../../src/strike/sea'
import { makeStrait } from '../../src/strike/strait'
import { makeEffects } from '../../src/strike/effects'
import { makeCrafts } from '../../src/strike/craft'
import { makePost } from '../../src/strike/post'
const r = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true })
r.setSize(1600, 900); r.shadowMap.enabled = true; r.toneMapping = T.ACESFilmicToneMapping; r.info.autoReset = false
document.body.append(r.domElement)
const scene = new T.Scene()
const cam = new T.PerspectiveCamera(55, 16 / 9, 1, 60000)
const assets = await loadAssets(() => {})
const sky = makeWeather(r, scene, assets)
await sky.set('night')
const t0 = performance.now()
const site = makeStrait({ renderer: r, assets, sky })
const build = performance.now() - t0
scene.add(site.root)
const sea = makeSea(assets, site.shore, site.extent); scene.add(sea.mesh)
const fx = makeEffects({ renderer: r, assets, sky }, site.height); scene.add(fx.root)
const post = makePost(r); post.resize(1600, 900, 'medium')
// Stand-ins for the vehicles that the flight itself places
const make = makeCrafts({ renderer: r, assets, sky }), extras = new T.Group(), crafts: { update(dt: number, s: any): void }[] = []
scene.add(extras)
const put = (name: any, variant: number, x: number, y: number, z: number, h: number) => { const c = make(name, variant); c.root.position.set(x, y, z); c.root.rotation.y = -h; extras.add(c.root); crafts.push(c) }
for (const m of site.movers!) { const i = 0, [a, b] = [m.path[i], m.path[i + 1]], k = m.start ?? 0; put(m.craft, m.variant ?? 0, a[0] + (b[0] - a[0]) * k, 0, a[1] + (b[1] - a[1]) * k, Math.atan2(b[0] - a[0], -(b[1] - a[1]))) }
for (const [n, l] of Object.entries(site.defences)) for (const p of l) put(n.slice(0, -1), 0, p.x, p.y, p.z, Math.PI)
const px = new Uint8Array(4)
const draw = () => { r.info.reset(); post.render(scene, cam, { exposure: r.toneMappingExposure, sensor: 'colour', seconds: 3, damage: 0, g: 1, noise: 0, drops: 0 }); const g = r.getContext(); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px) }
const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
const views: Record<string, [T.Vector3, T.Vector3, number, number]> = {
  arrive: [v(0, 150, 11800), v(0, 60, 8000), 60, 900], stacks: [v(120, 70, 5250), v(-60, 70, 3600), 60, 700], run: [v(0, 70, 1500), v(-120, 40, 0), 55, 800], rig: [v(95, 48, 150), v(0, 34, 0), 55, 200], rig2: [v(-150, 22, 120), v(-5, 34, 0), 55, 200], deck: [v(30, 46, 72), v(-4, 31, 6), 60, 160],
  pens: [v(-420, 45, -130), v(-520, 18, -440), 60, 350], bay: [v(-540, 9, -340), v(-560, 9, -470), 60, 200], penside: [v(-250, 70, -260), v(-540, 15, -470), 55, 350], village: [v(1130, 55, 4900), v(1560, 18, 5060), 55, 350], street: [v(1290, 16, 5010), v(1480, 18, 5050), 60, 250], light: [v(1220, 60, 5890), v(1345, 38, 5700), 60, 250],
  low: [v(-60, 62, 9150), v(120, 60, 7300), 62, 600], gap: [v(170, 58, 6350), v(20, 60, 4700), 62, 600], ship: [v(-820, 110, 3300), v(-960, 10, 2700), 60, 300],
  depot: [v(1010, 100, 580), v(1125, 58, 425), 60, 250], high: [v(-300, 700, 2000), v(0, 0, -200), 60, 1500], top: [v(0, 5200, 4600), v(0, 0, 2600), 60, 2500], home: [v(200, 120, -900), v(-100, 40, 800), 60, 900], cliff: [v(-1100, 60, 3300), v(-1500, 70, 2700), 60, 700], isle: [v(400, 90, 700), v(1250, 60, 0), 60, 800],
}
let was = 'night'
/** weather_view_target:damage:seconds */
;(window as any).shot = async (mode: string) => {
  if (mode === 'leak') return (window as any).leak()
  const [w, at, hit] = mode.split('_')
  if (w !== was) await sky.set((was = w) as Weather)
  fx.clear()
  for (const t of site.targets) t.setDamage(0)
  for (let i = 0; i < 90; i++) site.update(0.05, 0, cam.position)
  const [p, q, fov, wide] = views[at]
  cam.position.copy(p); cam.fov = fov; cam.updateProjectionMatrix(); cam.lookAt(q); cam.updateMatrixWorld()
  let secs = 0.5
  if (hit && hit !== 'tris') { const [id, d, s] = hit.split(':'); for (const t of site.targets) if (id === 'all' || t.id === id) { t.setDamage(+d); if (hit.endsWith('fx')) fx.explode(v(t.position.x, t.position.y - t.half.y * 0.5, t.position.z), 'bomb', 'concrete') } secs = parseFloat(s) }
  for (let i = 0; i < secs * 60; i++) { site.update(1 / 60, i / 60, cam.position); fx.update(1 / 60, cam) }
  for (const c of crafts) c.update(0.1, { throttle: 0.4, damage: 0, lamps: sky.state.lamps.value > 0.1 ? 1 : 0 })
  sky.follow(q, wide); sea.update(12, cam.position, sky)
  draw(); let t = performance.now(); for (let i = 0; i < 6; i++) draw(); const on = (performance.now() - t) / 6
  extras.visible = false; draw(); const { calls, triangles } = r.info.render
  site.root.visible = false; draw(); const c0 = r.info.render.calls, k0 = r.info.render.triangles; t = performance.now(); for (let i = 0; i < 6; i++) draw(); const off = (performance.now() - t) / 6
  site.root.visible = true; extras.visible = true
  const parts: Record<string, number> = {}
  if (hit === 'tris') site.root.traverse((o) => { const m = o as T.InstancedMesh; if (!m.geometry) return; const n = m.name || m.type; parts[n] = (parts[n] ?? 0) + Math.round(((m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3) * (m.count ?? 1)) })
  draw()
  return { parts: hit === 'tris' ? parts : undefined, build: Math.round(build), frame: +on.toFixed(1), without: +off.toFixed(1), calls: calls - c0, tris: triangles - k0 }
}
/** Everything handed back to the graphics card? */
;(window as any).leak = () => { extras.visible = false; const a = { ...r.info.memory }; site.dispose(); draw(); return { a, b: { ...r.info.memory } } }
;(window as any).ready = true
