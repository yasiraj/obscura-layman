import * as T from 'three'
import { loadAssets } from '../../src/strike/assets'
import { makeWeather, type Weather } from '../../src/strike/weather'
import { makeSea } from '../../src/strike/sea'
import { makeEffects } from '../../src/strike/effects'
const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
r.setSize(1600, 900); r.shadowMap.enabled = true; r.toneMapping = T.ACESFilmicToneMapping
document.body.append(r.domElement)
const scene = new T.Scene()
const cam = new T.PerspectiveCamera(50, 16 / 9, 0.5, 60000)
const assets = await loadAssets(() => {})
const sky = makeWeather(r, scene, assets)
await sky.set('day')
const px = new Uint8Array(256 * 256 * 4)
for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const i = (y * 256 + x) * 4; const X = (x / 255 - 0.5) * 2000, Z = (y / 255 - 0.5) * 2000; const d = Math.max(Math.abs(X), Math.abs(Z + 200)) - 300; px[i] = Math.min(255, Math.max(0, (d / 90) * 255)); px[i + 3] = 255 }
const shore = new T.DataTexture(px, 256, 256); shore.magFilter = shore.minFilter = T.LinearFilter; shore.needsUpdate = true
const sea = makeSea(assets, shore, 2000); scene.add(sea.mesh)
const tex = (n: string, k: number) => { const t = assets.material[n].clone(); t.repeat.set(k, k); t.needsUpdate = true; return t }
const land = new T.Mesh(new T.BoxGeometry(600, 40, 600), new T.MeshStandardMaterial({ map: tex('aerial_grass_rock_col', 12), normalMap: tex('aerial_grass_rock_nor', 12), roughness: 1 }))
land.position.set(0, -20, -200); land.receiveShadow = true; scene.add(land)
for (const [x, z, h] of [[-70, -60, 14], [80, -90, 22], [40, -170, 12]]) { const b = new T.Mesh(new T.BoxGeometry(24, h, 18), new T.MeshStandardMaterial({ map: tex('concrete_wall_008_col', 2), roughness: 0.9 })); b.position.set(x, h / 2, z); b.castShadow = b.receiveShadow = true; scene.add(b) }
const t0 = performance.now()
const fx = makeEffects({ renderer: r, assets, sky }); scene.add(fx.root)
r.getContext().finish()
const build = performance.now() - t0
let time = 0
const px4 = new Uint8Array(4)
const draw = () => { r.render(scene, cam); const g = r.getContext(); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px4) }
const run = (s: number, each?: (t: number, dt: number) => void) => { const n = Math.round(s * 60); let c = 0; for (let i = 0; i < n; i++) { each?.(i / 60, 1 / 60); const t = performance.now(); fx.update(1 / 60, cam); c = Math.max(c, performance.now() - t); time += 1 / 60 } return c }
const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
let was = 'day'
/** weather_scene_time, e.g. day_bomb_0.3 */
;(window as any).shot = async (mode: string) => {
  const [w, what, at] = mode.split('_'), s = Number(at ?? 1)
  if (w !== was) await sky.set((was = w) as Weather)
  fx.clear(); time = 0; let cpu = 0
  const view = (p: T.Vector3, q: T.Vector3, fov = 50) => { cam.position.copy(p); cam.fov = fov; cam.updateProjectionMatrix(); cam.lookAt(q); cam.updateMatrixWorld(); sea.update(5 + s, cam.position, sky); sky.follow(v(0, 0, -60), 220) }
  view(v(30, 14, 120), v(0, 24, -40))
  const O = v(0, 0, -40)
  if (what === 'bomb') { fx.explode(O, 'bomb', 'ground'); cpu = run(s) }
  if (what === 'small') { view(v(12, 5, 20), v(0, 5, -40)); fx.explode(O, 'small', 'concrete'); fx.explode(v(-14, 0, -30), 'cannon', 'ground'); cpu = run(s) }
  if (what === 'far') { view(v(0, 60, 600), v(0, 40, -40), 40); fx.explode(O, 'bomb', 'ground'); fx.explode(v(90, 0, -80), 'fuel', 'ground'); fx.burn(v(-90, 0, -60), 8, 60); cpu = run(s) }
  if (what === 'three') { fx.explode(O, 'bomb', 'ground'); fx.explode(v(-60, 0, -60), 'bomb', 'concrete'); fx.explode(v(55, 0, -70), 'bomb', 'ground'); cpu = run(s) }
  if (what === 'water') { view(v(40, 14, 330), v(0, 30, 170)); fx.explode(v(0, 0, 180), 'bomb', 'water'); fx.explode(v(60, 0, 200), 'cannon', 'water'); cpu = run(s) }
  if (what === 'air') { view(v(0, 60, 120), v(0, 70, 0)); fx.explode(v(0, 72, 0), 'secondary', 'air'); for (let i = 0; i < 12; i++) fx.tracer(v(-60, 20, 40), v(60, 90 + i * 2, -200), 1 + i * 0.12); cpu = run(s) }
  if (what === 'inside') { view(v(0, 12, -15), v(0, 10, -80)); fx.explode(O, 'fuel', 'ground'); fx.burn(O, 10, 60); cpu = run(s) }
  if (what === 'burn') { fx.burn(O, 6, 90); cpu = run(s) }
  if (what === 'trails') {
    view(v(0, 60, 400), v(0, 130, 0), 60)
    const a = fx.trail('sam'), b = fx.trail('missile'), c = fx.trail('damage')
    const p = v(0, 0, 0)
    cpu = run(s, (t, dt) => {
      const k = t * 1
      a.add(p.set(-200 + 90 * k + 20 * Math.sin(k * 3), 4 + 70 * k, -100 - 40 * k)); b.add(p.set(260 - 200 * k, 90 + 10 * Math.sin(k * 2), 120 - 120 * k)); c.add(p.set(-250 + 120 * k, 160 - 14 * k, 60 - 30 * k))
      if (Math.floor(t * 5) !== Math.floor((t - dt) * 5) && t < 2) { fx.flare(v(40 + t * 90, 190, 40), v(120, -5 + 20 * Math.sin(t * 9), 20 * Math.cos(t * 7))) }
    })
  }
  if (what === 'wound') { view(v(1.2, 1.7, 4), v(0.2, 0.8, 0)); fx.wound(v(0, 1.2, 0), v(1, 0.1, 0), 0.8); cpu = run(s) }
  if (what === 'rain') { const jet = s > 0; view(v(0, 60, 500), v(0, 40, 0)); const V = v(0, 0, jet ? -230 : 0); cpu = run(0.5, () => fx.rain(1, V)) }
  draw(); const t = performance.now(); for (let i = 0; i < 8; i++) draw()
  const on = (performance.now() - t) / 8; const calls = r.info.render.calls, tris = r.info.render.triangles
  fx.root.visible = false; draw(); const t2 = performance.now(); for (let i = 0; i < 8; i++) draw(); const off = (performance.now() - t2) / 8; const base = r.info.render.calls
  fx.root.visible = true; draw()
  return { build: Math.round(build), frame: +on.toFixed(1), without: +off.toFixed(1), cpu: +cpu.toFixed(2), calls: calls - base, tris }
}
;(window as any).ready = true
