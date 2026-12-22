import * as T from 'three'
import { loadAssets } from '../../src/strike/assets'
import { makeWeather, type Weather } from '../../src/strike/weather'
import { makeSea } from '../../src/strike/sea'
import { makeSite } from '../../src/strike/site'
import { makeEffects } from '../../src/strike/effects'
const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, logarithmicDepthBuffer: false })
r.setSize(1600, 900); r.shadowMap.enabled = true; r.toneMapping = T.ACESFilmicToneMapping; r.info.autoReset = false
document.body.append(r.domElement)
const scene = new T.Scene()
const cam = new T.PerspectiveCamera(55, 16 / 9, 1, 60000)
const assets = await loadAssets(() => {})
const sky = makeWeather(r, scene, assets)
await sky.set('day')
const t0 = performance.now()
const site = makeSite({ renderer: r, assets, sky })
const build = performance.now() - t0
scene.add(site.root)
const sea = makeSea(assets, site.shore, site.extent); scene.add(sea.mesh)
const fx = makeEffects({ renderer: r, assets, sky }, site.height); scene.add(fx.root)
const px = new Uint8Array(4)
const draw = () => { r.info.reset(); r.render(scene, cam); const g = r.getContext(); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px) }
const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
const views: Record<string, [T.Vector3, T.Vector3, number, number]> = {
  farm: [v(-500, 60, 10900), v(0, 70, 8600), 55, 500], low: [v(20, 60, 1500), v(0, 55, 0), 50, 700], stacks: [v(150, 60, 4900), v(-20, 60, 2500), 55, 600], high: [v(-300, 600, 1500), v(0, 0, -40), 55, 900],
  top: [v(0, 2600, 700), v(0, 0, 0), 55, 1200], close: [v(60, 40, 60), v(0, 44, -110), 60, 260], yard: [v(330, 45, 120), v(180, 20, -40), 60, 260], bay: [v(-330, 50, 640), v(60, 15, 200), 60, 500],
  towers: [v(-90, 60, 40), v(-215, 60, -130), 65, 300], north: [v(500, 260, -1300), v(0, 20, 0), 55, 900], walk: [v(30, 14, 40), v(0, 40, -110), 65, 200], cliff: [v(-1250, 60, 500), v(-800, 50, 100), 55, 600], tanks: [v(120, 40, 300), v(200, 14, 190), 55, 200],
}
Object.assign(views, { hill: [v(-520, 118, 260), v(-430, 60, 60), 60, 260], plain: [v(-250, 24, 215), v(-40, 14, 40), 60, 300], pump: [v(-60, 26, 520), v(-120, 6, 415), 60, 200], pier: [v(80, 22, 640), v(170, 5, 540), 60, 240], near: [v(20, 60, 420), v(0, 40, -110), 60, 400], hall: [v(20, 40, 60), v(118, 14, -100), 60, 260], ground: [v(-60, 19, 330), v(-10, 30, -60), 60, 300] })
let was = 'day'
/** weather_view_target:damage:seconds */
;(window as any).shot = async (mode: string) => {
  if (mode === 'info') return (window as any).info()
  const [w, at, hit] = mode.split('_')
  if (w !== was) await sky.set((was = w) as Weather)
  fx.clear()
  for (const t of site.targets) t.setDamage(0)
  site.update(0, 0, cam.position)
  const [p, q, fov, wide] = views[at]
  cam.position.copy(p); cam.fov = fov; cam.updateProjectionMatrix(); cam.lookAt(q); cam.updateMatrixWorld()
  let secs = 0.5
  if (hit && hit !== 'time' && hit !== 'tris') { const [id, d, s] = hit.split(':'); secs = +s; for (const t of site.targets) if (id === 'all' || t.id === id) { t.setDamage(+d); if (hit.endsWith('fx')) fx.explode(v(t.position.x, t.position.y - t.half.y, t.position.z), 'bomb', 'concrete') } secs = parseFloat(s) }
  for (let i = 0; i < secs * 60; i++) { site.update(1 / 60, i / 60, cam.position); fx.update(1 / 60, cam) }
  sky.follow(q, wide); sea.update(12, cam.position, sky)
  draw(); const t = performance.now(); for (let i = 0; i < 8; i++) draw(); const on = (performance.now() - t) / 8
  const { calls, triangles } = r.info.render
  site.root.visible = false; draw(); const c0 = r.info.render.calls, k0 = r.info.render.triangles; const t2 = performance.now(); for (let i = 0; i < 8; i++) draw(); const off = (performance.now() - t2) / 8
  site.root.visible = true; draw()
  const parts: Record<string, number> = {}
  if (hit === 'tris') for (const o of site.root.children as T.Mesh[]) parts[o.name || o.type + o.id] = Math.round(((o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3) * ((o as T.InstancedMesh).count ?? (o.geometry as T.InstancedBufferGeometry).instanceCount ?? 1))
  if (hit === 'time') for (const o of site.root.children) { o.visible = false; draw(); const t = performance.now(); for (let i = 0; i < 6; i++) draw(); parts[o.name || o.type + o.id] = +(on - (performance.now() - t) / 6).toFixed(1); o.visible = true }
  draw()
  return { parts, build: Math.round(build), frame: +on.toFixed(1), without: +off.toFixed(1), calls: calls - c0, tris: triangles - k0 }
}
;(window as any).info = () => ({ heightMs200: (() => { const t = performance.now(); let s = 0; for (let i = 0; i < 200000; i++) s += site.height((i * 37) % 2000 - 1000, (i * 53) % 6000 - 1000); return s ? (performance.now() - t) / 1000 : 0 })(), masts: site.masts.length, bladeGap: Math.min(...site.masts.map((m) => { let b = 1e9; for (let i = 0; i + 1 < site.approach.length; i++) for (let k = 0; k <= 100; k++) { const p = site.approach[i].clone().lerp(site.approach[i + 1], k / 100); b = Math.min(b, Math.hypot(p.x - m.x, p.z - m.z)) } return b })), clear: (() => { let worst = [1e9, 0, 0]; for (let i = 0; i + 1 < site.approach.length; i++) for (let k = 0; k <= 200; k++) { const p = site.approach[i].clone().lerp(site.approach[i + 1], k / 200); if (p.z < 1000) continue; for (let a = 0; a < 40; a++) for (let d = 0; d < 200; d += 4) if (d < worst[0] && site.height(p.x + Math.cos(a / 6.4) * d, p.z + Math.sin(a / 6.4) * d) > p.y - 20) worst = [d, Math.round(p.x), Math.round(p.z)] } return worst })(),  targets: site.targets.map((t) => [t.id, ...t.position.toArray().map(Math.round), t.half.toArray(), t.hp]), defences: site.defences, approach: site.approach.map((p) => [p.toArray(), Math.round(site.height(p.x, p.z))]) })
;(window as any).ready = true
