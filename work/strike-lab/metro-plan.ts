// node work/strike-lab/shoot.mjs metro-plan <out> <city>_<view>[_<weather>] ...
import * as T from 'three'
import { loadAssets } from '../../src/strike/assets'
import { makeSea } from '../../src/strike/sea'
import { makeWeather, type Weather } from '../../src/strike/weather'
import { cities } from '../../src/strike/metro/atlas'
import { makeMetro } from '../../src/strike/metro/world'
const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
r.setSize(1600, 900); r.shadowMap.enabled = true; r.toneMapping = T.ACESFilmicToneMapping
document.body.append(r.domElement)
const assets = await loadAssets(() => {})
const scene = new T.Scene(), sky = makeWeather(r, scene, assets)
await sky.set('day')
const cam = new T.PerspectiveCamera(45, 16 / 9, 2, 60000)
let city: ReturnType<typeof makeMetro> | null = null, sea: ReturnType<typeof makeSea> | null = null, weather = 'day', build = 0
;(window as any).shot = async (mode: string) => {
  if (mode === 'leaks') return (window as any).leaks()
  const [id, view, w = 'day'] = mode.split('_')
  if (w !== weather) { await sky.set(w as Weather); weather = w }
  if (city?.plan.spec.id !== id) {
    if (city) { scene.remove(city.root, sea!.mesh); city.dispose() }
    const t0 = performance.now()
    city = makeMetro({ renderer: r, assets, sky }, cities.find((c) => c.id === id)!)
    build = Math.round(performance.now() - t0)
    scene.add(city.root)
    sea = makeSea(assets, city.shore, city.extent); scene.add(sea.mesh)
  }
  const p = city.plan.plaza, P = city.places, h = city.height
  let eye: number[], at: number[], fov = 45, reach = 600
  if (view === 'map') { eye = [0, city.extent * 1.02, city.extent * 0.55]; at = [0, 0, 80]; reach = 1500 }
  else if (view === 'aerial') { eye = [p.x - 900, 800, p.z + 1200]; at = [p.x, 0, p.z - 100]; reach = 1100 }
  else if (view === 'drone') { eye = [p.x - 260, p.y + 300, p.z + 420]; at = [p.x, p.y, p.z]; fov = 40; reach = 400 }
  else if (view === 'market') { const m = P.market; eye = [m.x - 70, m.y + 90, m.z + 110]; at = [m.x, m.y, m.z]; reach = 150 }
  else if (view === 'street') {
    const i = city.roads.nodes.findIndex((n) => Math.hypot(n.x - P.square.x, n.z - P.square.z) < 1), j = city.roads.links[i][0]
    const a = city.roads.nodes[i], b = city.roads.nodes[j]
    eye = [a.x + 3, h(a.x, a.z) + 4.5, a.z + 3]; at = [b.x, h(b.x, b.z) + 4, b.z]; fov = 62; reach = 90
  } else if (view === 'bridge') {
    const o = city.plan.bridges.slice().sort((a, b) => b.length - a.length)[0]
    if (!o) { eye = [P.pier.x - 120, 110, P.pier.z + 160]; at = [P.pier.x, 0, P.pier.z] }
    else { const x = (o.ax + o.bx) / 2, z = (o.az + o.bz) / 2, nx = -(o.bz - o.az) / o.length, nz = (o.bx - o.ax) / o.length, k = Math.max(160, o.length * 0.8)
      eye = [x + nx * k + (o.bx - o.ax) * 0.3, o.ay + k * 0.34, z + nz * k + (o.bz - o.az) * 0.3]; at = [x, o.ay, z] }
    reach = 300
  } else { eye = [P.pier.x - 90, 70, P.pier.z + 130]; at = [P.pier.x, 2, P.pier.z]; reach = 200 }
  cam.position.set(eye[0], eye[1], eye[2]); cam.fov = fov; cam.updateProjectionMatrix(); cam.lookAt(at[0], at[1], at[2]); cam.updateMatrixWorld()
  sky.follow(new T.Vector3(at[0], 0, at[2]), reach)
  const tick = () => { city!.update(0.02, 3, cam.position); sea!.update(3, cam.position, sky) }
  const gl = r.getContext(), px = new Uint8Array(4)
  const draw = () => { r.render(scene, cam); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px) }
  tick(); draw(); draw()
  const t = performance.now(); for (let i = 0; i < 4; i++) { tick(); draw() }
  return { build, ms: +((performance.now() - t) / 4).toFixed(1), calls: r.info.render.calls, tris: r.info.render.triangles }
}
;/** Build and throw away every city; geometry and texture counts must come back down. */
;(window as any).leaks = () => {
  if (city) { scene.remove(city.root, sea!.mesh); city.dispose(); city = null }
  const count = () => ({ geometries: r.info.memory.geometries, textures: r.info.memory.textures })
  const out: unknown[] = [count()]
  for (const spec of [cities[0], cities[6], cities[0]]) {
    const c = makeMetro({ renderer: r, assets, sky }, spec)
    scene.add(c.root); c.update(0.02, 1, cam.position); r.render(scene, cam); scene.remove(c.root); c.dispose(); c.dispose()
    out.push(count())
  }
  return out
}
;(window as any).ready = true
